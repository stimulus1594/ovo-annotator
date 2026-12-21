package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const astraMaxFrames = 600

//go:embed model.json
var modelJSON []byte

type profile struct {
	Rules  string
	Schema json.RawMessage
}

var settings struct {
	Profiles     map[string]profile
	Model, Rules string
	Schema       json.RawMessage
}

type object = map[string]any
type frame struct {
	Time float64 `json:"time"`
	URL  string  `json:"url"`
}
type input struct {
	Goal           string
	Start, End     float64
	Frames         []frame
	Profile, Audio string
}

func codexPath() string {
	for _, name := range []string{"codex", "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex", "/opt/homebrew/bin/codex", "/usr/local/bin/codex"} {
		if file, err := exec.LookPath(name); err == nil && filepath.IsAbs(file) {
			return file
		}
	}
	return ""
}

func provider() string {
	if os.Getenv("OPENAI_API_KEY") != "" {
		return "Responses API"
	}
	if codexPath() != "" {
		return "Codex CLI"
	}
	return ""
}

func (in input) prompt() (string, error) {
	invalid := errors.New("请检查目标、抽帧格式、时段与帧数")
	seconds, limit := 60.001, 60
	assistant := in.Profile == "astra-assistant"
	if in.Profile != "" {
		if in.Profile != "astra" && !assistant {
			return "", invalid
		}
		seconds, limit = 600.001, astraMaxFrames
	}
	if assistant && (in.Audio == "" || len(in.Frames) > 0 || in.Goal != "") {
		return "", invalid
	}
	if in.Audio != "" {
		const tag = "data:audio/wav;base64,"
		if in.Profile == "" || !strings.HasPrefix(in.Audio, tag) || len(in.Audio) > 26000000 {
			return "", invalid
		}
		wav, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(in.Audio, tag))
		if err != nil || len(wav) < 46 || string(wav[:4]) != "RIFF" || string(wav[8:16]) != "WAVEfmt " || !bytes.Equal(wav[20:28], []byte{1, 0, 1, 0, 128, 62, 0, 0}) || !bytes.Equal(wav[32:40], []byte{2, 0, 16, 0, 100, 97, 116, 97}) || math.Abs(float64(len(wav)-44)-(in.End-in.Start)*32000) > 2 {
			return "", invalid
		}
	}
	if in.Start < 0 || in.End <= in.Start || in.End-in.Start > seconds || !assistant && len(in.Frames) == 0 || len(in.Frames) > limit || in.Profile == "" && strings.TrimSpace(in.Goal) == "" || utf8.RuneCountInString(in.Goal) > 300 {
		return "", invalid
	}
	times := []float64{}
	const prefix = "data:image/jpeg;base64,"
	for i, f := range in.Frames {
		if f.Time < in.Start || f.Time > in.End || i > 0 && f.Time <= times[i-1] || !strings.HasPrefix(f.URL, prefix) || len(f.URL) > 500000 {
			return "", invalid
		}
		raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(f.URL, prefix))
		if err != nil || !bytes.HasPrefix(raw, []byte{255, 216, 255}) || !bytes.HasSuffix(raw, []byte{255, 217}) {
			return "", invalid
		}
		times = append(times, f.Time)
	}
	packet := object{"goal": in.Goal, "start": in.Start, "end": in.End, "image_times_s": times}
	if in.Profile != "" {
		packet["audio_role"] = nil
		if assistant {
			packet["audio_role"] = "豆包"
		} else if in.Audio != "" {
			packet["audio_role"] = "用户"
		}
	}
	data, _ := json.Marshal(packet)
	return string(data), nil
}

func (s *server) predict(w http.ResponseWriter, r *http.Request) {
	var in input
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 48<<20))
	if err != nil || json.Unmarshal(body, &in) != nil {
		sendJSON(w, 400, object{"error": "图片包太大或无效"})
		return
	}
	prompt, err := in.prompt()
	if err != nil {
		sendJSON(w, 400, object{"error": err.Error()})
		return
	}
	mode := provider()
	if mode == "" {
		sendJSON(w, 503, object{"error": "本机未配置可用服务"})
		return
	}
	if !s.busy.CompareAndSwap(false, true) {
		sendJSON(w, 409, object{"error": "已有预标任务，请稍后再试"})
		return
	}
	defer s.busy.Store(false)
	run := func(ctx context.Context, p *progress) (object, error) {
		return runPrediction(ctx, in, mode, prompt, p)
	}
	if r.Header.Get("Accept") == "application/x-ndjson" {
		streamPrediction(w, r, run)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), idlePrediction)
	defer cancel()
	reply, err := run(ctx, nil)
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			err = errors.New(timeoutMessage)
		}
		sendJSON(w, 502, object{"error": err.Error()})
		return
	}
	sendJSON(w, 200, reply)
}

func runPrediction(ctx context.Context, in input, mode, prompt string, p *progress) (object, error) {
	var err error
	started := time.Now()
	spec := profile{settings.Rules, settings.Schema}
	if in.Profile != "" {
		spec = settings.Profiles[in.Profile]
	}
	var raw string
	if mode == "Responses API" {
		p.update("api", 0)
		raw, err = responses(ctx, prompt, in.Frames, spec, in.Audio)
	} else {
		p.update("connect", 0)
		raw, err = codex(ctx, prompt, in.Frames, spec, in.Audio, p)
	}
	if err != nil {
		return nil, err
	}
	p.update("check", 0)
	reply := object{"goal": in.Goal, "start": in.Start, "end": in.End, "provider": mode, "model": settings.Model, "frameCount": len(in.Frames), "seconds": math.Round(time.Since(started).Seconds()*100) / 100}
	if in.Profile != "" {
		var data object
		if json.Unmarshal([]byte(raw), &data) != nil || data["dialogue"] == nil {
			return nil, errFormat
		}
		reply["astra"] = data
		reply["profile"] = in.Profile
	} else {
		rows, err := normalize(raw, in.Start, in.End)
		if err != nil {
			return nil, err
		}
		reply["events"] = rows
	}
	return reply, nil
}

var errModel = errors.New("未获得指定模型的完整结果，请检查网络、额度和账号权限")
var errFormat = errors.New("预标内容格式有误，当前稿件保持不变")

func responses(ctx context.Context, prompt string, frames []frame, spec profile, audio string) (string, error) {
	content := []object{{"type": "input_text", "text": prompt}}
	for _, f := range frames {
		content = append(content, object{"type": "input_image", "image_url": f.URL})
	}
	if audio != "" {
		content = append(content, object{"type": "input_audio", "audio_url": audio})
	}
	body, _ := json.Marshal(object{"model": settings.Model, "instructions": spec.Rules, "store": false,
		"input": []object{{"role": "user", "content": content}},
		"text":  object{"format": object{"type": "json_schema", "name": "video_events", "strict": true, "schema": spec.Schema}}})
	req, err := http.NewRequestWithContext(ctx, "POST", "https://api.openai.com/v1/responses", bytes.NewReader(body))
	if err != nil {
		return "", errModel
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+os.Getenv("OPENAI_API_KEY"))
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	result, err := client.Do(req)
	if err != nil {
		return "", errModel
	}
	defer result.Body.Close()
	if result.StatusCode != 200 {
		return "", fmt.Errorf("OpenAI HTTP %d，请检查账号与额度", result.StatusCode)
	}
	var reply struct {
		Model, Status string
		Output        []struct{ Content []struct{ Type, Text string } }
	}
	if json.NewDecoder(io.LimitReader(result.Body, 8<<20)).Decode(&reply) != nil || !strings.HasPrefix(reply.Model, settings.Model) || reply.Status != "completed" {
		return "", errModel
	}
	for _, item := range reply.Output {
		for _, c := range item.Content {
			if c.Type == "output_text" {
				return c.Text, nil
			}
		}
	}
	return "", errModel
}

// One isolated prediction, matching the ephemeral, tool-free schema in inference.py.
func codex(ctx context.Context, prompt string, frames []frame, spec profile, audio string, report *progress) (string, error) {
	folder, err := os.MkdirTemp("", "ovo-model-")
	if err != nil {
		return "", errModel
	}
	defer os.RemoveAll(folder)
	args := []string{"app-server", "--stdio"}
	for _, f := range []string{"multi_agent", "shell_tool", "apps", "computer_use", "browser_use"} {
		args = append(args, "--disable", f)
	}
	cmd := exec.CommandContext(ctx, codexPath(), args...)
	prepareCLI(cmd)
	cmd.Dir = folder
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return "", errModel
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "", errModel
	}
	if cmd.Start() != nil {
		return "", errModel
	}
	defer func() { stdin.Close(); cmd.Process.Kill(); cmd.Wait() }()
	enc, dec := json.NewEncoder(stdin), json.NewDecoder(stdout)
	type packet struct {
		ID     int
		Error  json.RawMessage
		Result struct {
			Model  string
			Thread struct{ ID string }
		}
		Method string
		Params struct {
			Delta     any
			WillRetry bool
			Item      struct{ Type, Text string }
			Turn      struct{ Status string }
		}
	}
	var p packet
	request := func(id int, method string, params object) bool {
		msg := object{"method": method, "params": params}
		if id != 0 {
			msg["id"] = id
		}
		if enc.Encode(msg) != nil {
			return false
		}
		if id == 0 {
			return true
		}
		for {
			p = packet{}
			if dec.Decode(&p) != nil || p.Method == "model/rerouted" {
				return false
			}
			if p.ID == id {
				return len(p.Error) == 0
			}
		}
	}
	if !request(1, "initialize", object{"clientInfo": object{"name": "ovo_labels", "version": "1.0"}, "capabilities": object{"experimentalApi": true}}) || !request(0, "initialized", object{}) {
		return "", errModel
	}
	if !request(2, "thread/start", object{"model": settings.Model, "ephemeral": true, "allowProviderModelFallback": false,
		"baseInstructions": spec.Rules, "approvalPolicy": "never", "sandbox": "read-only", "dynamicTools": []any{}, "environments": []any{},
		"useSearchMcp": false, "config": object{"web_search": "disabled", "mcp_servers": object{}}}) || p.Result.Model != settings.Model {
		return "", errModel
	}
	inputs := []object{{"type": "text", "text": prompt}}
	for _, f := range frames {
		inputs = append(inputs, object{"type": "image", "url": f.URL})
	}
	if audio != "" {
		inputs = append(inputs, object{"type": "audio", "url": audio})
	}
	report.update("submit", 0)
	if !request(3, "turn/start", object{"threadId": p.Result.Thread.ID, "input": inputs, "effort": "medium", "environments": []any{}, "outputSchema": spec.Schema}) {
		return "", errModel
	}
	var prediction string
	for {
		p = packet{}
		if dec.Decode(&p) != nil {
			return "", errModel
		}
		switch p.Method {
		case "turn/started":
			report.update("running", 0)
		case "item/agentMessage/delta":
			if delta, ok := p.Params.Delta.(string); ok {
				report.update("writing", utf8.RuneCountInString(delta))
			}
		case "error":
			if !p.Params.WillRetry {
				return "", errModel
			}
			report.update("retrying", 0)
		case "model/rerouted":
			return "", errModel
		case "item/started", "item/completed":
			switch p.Params.Item.Type {
			case "userMessage":
			case "reasoning":
				report.update("running", 0)
			case "agentMessage":
				report.update("writing", 0)
				if p.Method == "item/completed" {
					prediction = p.Params.Item.Text
				}
			default:
				return "", errModel
			}
		case "turn/completed":
			if p.Params.Turn.Status == "completed" && prediction != "" {
				return prediction, nil
			}
			return "", errModel
		}
	}
}

var validID = regexp.MustCompile(`^[\pL\pN_-]{1,60}$`)

func normalize(raw string, start, end float64) ([]object, error) {
	var data struct {
		Events []struct {
			ID, Kind, Parent, Label, Evidence, Category, Correction, Cue string
			Start, End, Until, X, Y, X2, Y2                              float64
		}
	}
	if json.Unmarshal([]byte(raw), &data) != nil || data.Events == nil || len(data.Events) > 250 {
		return nil, errFormat
	}
	rows := []object{}
	seen := map[string]bool{}
	for _, e := range data.Events {
		if !validID.MatchString(e.ID) || seen[e.ID] || strings.TrimSpace(e.Label) == "" ||
			(e.Kind != "fine" && e.Kind != "coarse" && e.Kind != "error") ||
			e.Start < start || e.End > end || e.Start >= e.End {
			return nil, errFormat
		}
		seen[e.ID] = true
		row := object{"id": e.ID, "kind": e.Kind, "parent": e.Parent, "start": e.Start, "end": e.End, "label": e.Label, "evidence": e.Evidence, "source": settings.Model, "reviewed": false}
		if e.Kind == "error" {
			row["category"] = e.Category
			row["correction"] = e.Correction
			row["until"] = math.Max(e.End, math.Min(end, e.Until))
			good := func(x, y float64) bool { return x >= 0 && y >= 0 && x <= 1 && y <= 1 }
			if good(e.X, e.Y) && (e.Cue == "point" || e.Cue == "arrow" && good(e.X2, e.Y2) && math.Hypot(e.X-e.X2, e.Y-e.Y2) > .001 || e.Cue == "box" && good(e.X2, e.Y2) && e.X2 > e.X && e.Y2 > e.Y) {
				row["cue"] = object{"type": e.Cue, "x": e.X, "y": e.Y, "x2": e.X2, "y2": e.Y2}
			}
		}
		rows = append(rows, row)
	}
	return rows, nil
}
