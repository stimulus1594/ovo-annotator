"""One request's progress metadata, without frames, prompts, speech or generated text."""

import socket
import threading
import time
from contextlib import suppress

MAX_SECONDS = 1200
IDLE_SECONDS = 450
HEARTBEAT = 1.5
TIMEOUT_MESSAGE = "预标超时，原稿已保留。请先选 15–30 秒试标，或检查模型连接。"


class Progress:
    def __init__(self):
        self._lock = threading.Lock()
        self.started = self.last = time.monotonic()
        self.phase = "validate"
        self.chars = 0
        self.proc = None
        self.transport = None
        self.stopped = None

    def update(self, phase, count=0):
        with self._lock:
            if self.stopped:
                raise RuntimeError(self.stopped)
            self.phase = phase
            self.chars += count
            self.last = time.monotonic()

    def record(self, event):
        method = event.get("method")
        params = event.get("params") or {}
        if method == "item/agentMessage/delta":
            self.update("writing", len(params.get("delta") or ""))
        elif method == "turn/started":
            self.update("running")
        elif method == "item/started":
            kind = params.get("item", {}).get("type")
            if kind == "reasoning":
                self.update("running")
            elif kind == "agentMessage":
                self.update("writing")
        elif method == "error" and params.get("willRetry"):
            self.update("retrying")

    def bind(self, proc):
        with self._lock:
            self.proc = proc
            if proc and self.stopped:
                proc.kill()
                raise RuntimeError(self.stopped)

    def bind_socket(self, transport):
        with self._lock:
            if transport and self.stopped:
                transport.close()
                raise RuntimeError(self.stopped)
            self.transport = transport

    def cancel(self, reason="预标已取消"):
        with self._lock:
            self.stopped = self.stopped or reason
            if self.proc and self.proc.poll() is None:
                self.proc.kill()
            if self.transport:
                with suppress(OSError):
                    self.transport.shutdown(socket.SHUT_RDWR)

    def snapshot(self):
        with self._lock:
            now = time.monotonic()
            return {
                "phase": self.phase,
                "chars": self.chars,
                "elapsed": int(now - self.started),
                "idle": int(now - self.last),
                "max": MAX_SECONDS,
                "idleMax": IDLE_SECONDS,
            }

    def expired(self):
        info = self.snapshot()
        return info["elapsed"] >= MAX_SECONDS or info["idle"] >= IDLE_SECONDS
