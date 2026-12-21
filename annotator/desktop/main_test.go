package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPackagedSamples(t *testing.T) {
	if err := json.Unmarshal(modelJSON, &settings); err != nil || settings.Model != "gpt-6.3-astra" {
		t.Fatal("model configuration mismatch")
	}
	s := &server{host: "127.0.0.1:38765"}
	config := httptest.NewRecorder()
	s.ServeHTTP(config, httptest.NewRequest("GET", "http://"+s.host+"/api/config", nil))
	var options struct{ AstraMaxFrames int }
	if json.Unmarshal(config.Body.Bytes(), &options) != nil || options.AstraMaxFrames != 600 {
		t.Fatal("missing or incorrect Astra frame limit")
	}
	for _, path := range []string{"gpu", "gopro", "printer", "coffee"} {
		req := httptest.NewRequest("GET", "http://"+s.host+"/media/"+path, nil)
		req.Header.Set("Range", "bytes=4-7")
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if w.Code != 206 || w.Body.String() != "ftyp" || w.Header().Get("Content-Type") != "video/mp4" {
			t.Fatal(path, w.Code)
		}
	}
	for _, path := range []string{"/", "/logo.svg", "/app.mjs", "/core.mjs", "/trial-gpu.json", "/trial-gopro.json"} {
		req := httptest.NewRequest("GET", "http://"+s.host+path, nil)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if w.Code != 200 || w.Body.Len() < 50 {
			t.Fatal(path, w.Code)
		}
	}
}

func TestLocalOnly(t *testing.T) {
	s := &server{host: "127.0.0.1:38765"}
	for _, c := range []struct {
		route  string
		status int
	}{
		{"http://example.org/api/config", 403}, {"http://" + s.host + "/../model.json", 404},
		{"http://" + s.host + "/model.json", 404}, {"http://" + s.host + "/main.go", 404},
	} {
		w := httptest.NewRecorder()
		s.ServeHTTP(w, httptest.NewRequest(http.MethodGet, c.route, nil))
		if w.Code != c.status {
			t.Fatalf("%s returned %d", c.route, w.Code)
		}
	}
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "http://"+s.host+"/api/predict", bytes.NewBufferString("{}"))
	req.Header.Set("Origin", "https://example.org")
	req.Header.Set("Content-Type", "application/json")
	s.ServeHTTP(w, req)
	if w.Code != 403 {
		t.Fatal("unexpected cross-site request")
	}
}

func TestFrameEnvelope(t *testing.T) {
	f := frame{Time: 1, URL: "data:image/jpeg;base64,/9j/AAH/2Q=="}
	req := input{Goal: "测试", Start: 0, End: 5, Frames: []frame{f}}
	prompt, err := req.prompt()
	if err != nil || !strings.Contains(prompt, "image_times_s") || strings.Contains(prompt, f.URL) {
		t.Fatal("prompt does not match model contract")
	}
	req.Frames = append(req.Frames, f)
	if _, err = req.prompt(); err == nil {
		t.Fatal("duplicate times")
	}
	req.Frames = []frame{{Time: 0, URL: "https://example.org/picture"}}
	if _, err = req.prompt(); err == nil {
		t.Fatal("external data accepted")
	}
}

func TestCueResult(t *testing.T) {
	e := `{"kind":"error","id":"e","start":1,"end":2,"until":2.8,"label":"动作","cue":"point","x":0.2,"y":0.3,"reviewed":true}`
	rows, err := normalize(`{"events":[`+e+`]}`, 0, 3)
	if err != nil || len(rows) != 1 || rows[0]["reviewed"] != false || rows[0]["cue"] == nil {
		t.Fatal("expected one unreviewed cue")
	}
	for _, bad := range []string{`{"events":[` + e + "," + e + `]}`, `{"events":[{"kind":"fine","start":-1}]}`, `{"events":null}`} {
		if _, err := normalize(bad, 0, 3); err == nil {
			t.Fatal("invalid response accepted")
		}
	}
}

func TestAstraSamplingLimits(t *testing.T) {
	const jpeg = "data:image/jpeg;base64,/9j/AAH/2Q=="
	req := input{Profile: "astra", End: 600}
	for i := 0; i < 600; i++ {
		req.Frames = append(req.Frames, frame{Time: float64(i), URL: jpeg})
	}
	for _, n := range []int{1, 96, 97, 192, 300, 600} {
		slice := req
		slice.Frames = req.Frames[:n]
		msg, err := slice.prompt()
		var data struct {
			Times []float64 `json:"image_times_s"`
		}
		if err != nil || json.Unmarshal([]byte(msg), &data) != nil || len(data.Times) != n || data.Times[n-1] != float64(n-1) {
			t.Fatalf("invalid Astra input with %d frames: %v", n, err)
		}
	}
	req.Frames = append(req.Frames, frame{Time: 599.5, URL: jpeg})
	if _, err := req.prompt(); err == nil {
		t.Fatal("accepted 601 frames")
	}
	req.Goal, req.Profile, req.End, req.Frames = "check", "", 60, req.Frames[:61]
	if _, err := req.prompt(); err == nil {
		t.Fatal("ordinary video limit changed")
	}
}
