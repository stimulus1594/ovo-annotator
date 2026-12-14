package main

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"
)

const maxPrediction = 20 * time.Minute
const idlePrediction = 450 * time.Second
const timeoutMessage = "预标超时，原稿已保留。请先选 15–30 秒试标，或检查模型连接。"

// Only stage, duration and character count can be reported before final validation.
type progress struct {
	mu          sync.Mutex
	start, last time.Time
	phase       string
	chars       int
}

func (p *progress) update(phase string, chars int) {
	if p == nil {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.phase = phase
	p.last = time.Now()
	p.chars += chars
}
func (p *progress) snapshot() (object, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	idle := time.Since(p.last)
	return object{"phase": p.phase, "chars": p.chars, "idle": int(idle.Seconds()), "elapsed": int(time.Since(p.start).Seconds()), "max": int(maxPrediction.Seconds()), "idleMax": int(idlePrediction.Seconds())}, idle >= idlePrediction
}

type predictFunc func(context.Context, *progress) (object, error)

func streamPrediction(w http.ResponseWriter, r *http.Request, run predictFunc) {
	ctx, cancel := context.WithTimeout(r.Context(), maxPrediction)
	defer cancel()
	w.Header().Set("Content-Type", "application/x-ndjson")
	output := json.NewEncoder(w)
	flush := http.NewResponseController(w)
	send := func(packet object) bool { return output.Encode(packet) == nil && flush.Flush() == nil }
	p := &progress{phase: "validate", last: time.Now(), start: time.Now()}
	initial, _ := p.snapshot()
	if !send(object{"progress": initial}) {
		return
	}
	type result struct {
		data object
		err  error
	}
	done := make(chan result, 1)
	go func() { data, err := run(ctx, p); done <- result{data, err} }()
	tick := time.NewTicker(1500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case res := <-done:
			if ctx.Err() == context.DeadlineExceeded {
				send(object{"error": timeoutMessage})
				return
			}
			if res.err != nil {
				send(object{"error": res.err.Error()})
				return
			}
			send(object{"result": res.data})
			return
		case <-tick.C:
			info, expired := p.snapshot()
			if expired {
				cancel()
				send(object{"error": timeoutMessage})
				<-done
				return
			}
			if !send(object{"progress": info}) {
				cancel()
				<-done
				return
			}
		case <-ctx.Done():
			if ctx.Err() == context.DeadlineExceeded {
				send(object{"error": timeoutMessage})
			}
			<-done
			return
		}
	}
}
