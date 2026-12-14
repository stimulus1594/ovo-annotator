package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestNoPartialOutput(t *testing.T) {
	req := httptest.NewRequest("POST", "/api/predict", nil)
	w := httptest.NewRecorder()
	streamPrediction(w, req, func(ctx context.Context, p *progress) (object, error) {
		p.update("writing", 3)
		return object{"ok": true}, nil
	})
	if w.Header().Get("Content-Type") != "application/x-ndjson" || !w.Flushed {
		t.Fatal("response did not stream")
	}
	lines := strings.Split(strings.TrimSpace(w.Body.String()), "\n")
	if len(lines) != 2 {
		t.Fatal(w.Body.String())
	}
	var first, last object
	if json.Unmarshal([]byte(lines[0]), &first) != nil || first["progress"] == nil || first["result"] != nil {
		t.Fatal(lines[0])
	}
	if json.Unmarshal([]byte(lines[1]), &last) != nil || last["result"] == nil {
		t.Fatal(lines[1])
	}
}
func TestNoProgressDeadline(t *testing.T) {
	now := time.Now()
	p := &progress{start: now.Add(-idlePrediction - time.Minute), last: now.Add(-idlePrediction)}
	if _, expired := p.snapshot(); !expired {
		t.Fatal("stalled request should expire")
	}
	p.update("writing", 23)
	info, expired := p.snapshot()
	if expired || info["chars"] != 23 {
		t.Fatal("active job expired or count lost")
	}
}
func TestCancelWorkWhenTabDisconnects(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	req := httptest.NewRequest("POST", "/api/predict", nil).WithContext(ctx)
	w := httptest.NewRecorder()
	streamPrediction(w, req, func(c context.Context, p *progress) (object, error) {
		cancel()
		<-c.Done()
		return nil, c.Err()
	})
	if strings.Contains(w.Body.String(), "\"result\"") {
		t.Fatal("cancelled job saved")
	}
}
