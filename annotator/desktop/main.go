// OVO desktop entry point. build.py assembles only the public assets in a temporary build tree.
package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed web/*
var assets embed.FS

const appID = "OVO-Annotator/1.3.3"
const defaultPort = 38765

type server struct {
	host    string
	active  atomic.Int32
	touched atomic.Int64
	busy    atomic.Bool
}

func sendJSON(w http.ResponseWriter, status int, obj any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(obj)
}

func (s *server) touch() { s.touched.Store(time.Now().Unix()) }

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Host != s.host {
		http.Error(w, "Forbidden", 403)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
	if r.Method == http.MethodPost && r.URL.Path == "/api/predict" {
		if r.Header.Get("Origin") != "http://"+s.host || strings.TrimSpace(strings.SplitN(r.Header.Get("Content-Type"), ";", 2)[0]) != "application/json" {
			http.Error(w, "Forbidden", 403)
			return
		}
		s.active.Add(1)
		defer func() { s.touch(); s.active.Add(-1) }()
		s.predict(w, r)
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Method not allowed", 405)
		return
	}
	switch r.URL.Path {
	case "/api/config":
		s.touch()
		sendJSON(w, 200, map[string]any{
			"desktop": appID, "predictionProgress": true, "astraMaxFrames": astraMaxFrames,
			"prompts":  object{"astra": settings.Profiles["astra"].Rules, "astra-assistant": settings.Profiles["astra-assistant"].Rules},
			"provider": provider(), "model": settings.Model, "samples": []string{"gpu", "gopro", "printer", "coffee"},
		})
		return
	case "/api/hold":
		if r.Method != "GET" || r.Header.Get("Accept") != "text/event-stream" {
			http.Error(w, "Event stream required", 400)
			return
		}
		s.active.Add(1)
		defer func() { s.touch(); s.active.Add(-1) }()
		w.Header().Set("Content-Type", "text/event-stream")
		ticker := time.NewTicker(20 * time.Second)
		defer ticker.Stop()
		for {
			if _, err := io.WriteString(w, ": ovo\n\n"); err != nil {
				return
			}
			if http.NewResponseController(w).Flush() != nil {
				return
			}
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
			}
		}
	}
	file := strings.TrimPrefix(r.URL.Path, "/")
	switch file {
	case "":
		file = "index.html"
	case "media/gpu":
		file = "gpu.mp4"
	case "media/gopro":
		file = "gopro.mp4"
	case "media/printer":
		file = "printer.mp4"
	case "media/coffee":
		file = "coffee.mp4"
	default:
		if path.Base(file) != file || path.Ext(file) == ".mp4" {
			http.NotFound(w, r)
			return
		}
	}
	contentType := map[string]string{
		".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".html": "text/html; charset=utf-8",
		".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".mp4": "video/mp4",
	}[path.Ext(file)]
	if contentType == "" {
		http.NotFound(w, r)
		return
	}
	f, err := assets.Open("web/" + file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", contentType)
	http.ServeContent(w, r, file, time.Time{}, f.(io.ReadSeeker))
}

func openBrowser(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("/usr/bin/open", url)
	case "windows":
		cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	default:
		if _, err := exec.LookPath("xdg-open"); err == nil {
			cmd = exec.Command("xdg-open", url)
		} else {
			cmd = exec.Command("gio", "open", url)
		}
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}

func alreadyRunning(addr string) bool {
	client := &http.Client{Timeout: time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Get("http://" + addr + "/api/config")
	if err != nil {
		return false
	}
	defer res.Body.Close()
	var config struct{ Desktop string }
	return res.StatusCode == 200 && json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&config) == nil && config.Desktop == appID
}

func start() error {
	port := flag.Int("port", defaultPort, "本地端口")
	noOpen := flag.Bool("no-open", false, "手动打开浏览器，保持服务运行")
	flag.Parse()
	if err := json.NewDecoder(bytes.NewReader(modelJSON)).Decode(&settings); err != nil {
		return err
	}
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	ln, err := net.Listen("tcp4", addr)
	if err != nil {
		if !*noOpen && alreadyRunning(addr) {
			return openBrowser("http://" + addr + "/")
		}
		return fmt.Errorf("本地端口 %d 被占用。可先使用离线网页版。", *port)
	}
	defer ln.Close()
	app := &server{host: ln.Addr().String()}
	app.touch()
	web := &http.Server{Handler: app, ReadHeaderTimeout: 8 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16384}
	url := "http://" + app.host + "/"
	fmt.Println(url)
	if !*noOpen {
		if openBrowser(url) != nil {
			return fmt.Errorf("请用浏览器打开压缩包中的离线网页版。")
		}
		go func() {
			for range time.Tick(10 * time.Second) {
				if app.active.Load() == 0 && time.Now().Unix()-app.touched.Load() > 90 {
					ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
					web.Shutdown(ctx)
					cancel()
					return
				}
			}
		}()
	}
	if err = web.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func main() {
	if err := start(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		showError(err.Error())
		os.Exit(1)
	}
}
