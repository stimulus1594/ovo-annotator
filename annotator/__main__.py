"""Local video annotator. Run from the repository root with python3 -m annotator."""

import argparse
import json
import re
import select
import socket
import threading
import time
from http.client import HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from . import inference
from .prediction_progress import HEARTBEAT, TIMEOUT_MESSAGE, Progress

HERE = Path(__file__).resolve().parent
HOLO = HERE.parent / "benchmarks/holoassist"
MEDIA = {
    "gpu": HOLO / "qwen-live/input.mp4",
    "gopro": HOLO / "streaming/source-excerpt.mp4",
    "printer": HERE / "cases/printer.mp4",
    "coffee": HERE / "cases/coffee.mp4",
}
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
    ".svg": "image/svg+xml",
}


def byte_range(spec, size):
    """Return inclusive [first, last], including suffix and open-ended video seeks."""
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", spec)
    if not match or not any(match.groups()):
        raise ValueError
    a, b = match.groups()
    first = int(a) if a else max(0, size - int(b))
    last = min(int(b), size - 1) if a and b else size - 1
    if not 0 <= first <= last:
        raise ValueError
    return first, last


class Handler(BaseHTTPRequestHandler):
    @property
    def hosts(self):
        return {
            f"{host}:{self.server.server_port}" for host in ("127.0.0.1", "localhost")
        }

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data: blob:; "
            "media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
        )
        super().end_headers()

    def send_json(self, data, status=200):
        raw = json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", TYPES[".json"])
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if self.headers.get("Host") not in self.hosts:
            return self.send_error(403)
        path = urlsplit(self.path).path
        if path == "/api/config":
            return self.send_json(
                {
                    "model": inference.MODEL,
                    "predictionProgress": True,
                    "astraMaxFrames": inference.ASTRA_MAX_FRAMES,
                    "prompts": {k: v["rules"] for k, v in inference.PROFILES.items()},
                    "provider": inference.provider(),
                    "samples": [k for k, p in MEDIA.items() if p.is_file()],
                }
            )
        if path.startswith("/media/"):
            file = MEDIA.get(path[7:])
            mime = "video/mp4"
        else:
            name = path[1:] or "index.html"
            if not re.fullmatch(r"[a-zA-Z0-9_-]+\.[a-z]+", name):
                return self.send_error(404)
            file = HERE / "static" / name
            mime = TYPES.get(file.suffix)
        if not file or not mime or not file.is_file():
            return self.send_error(404)
        size = file.stat().st_size
        a, b = 0, size - 1
        if "Range" in self.headers:
            try:
                a, b = byte_range(self.headers["Range"], size)
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        else:
            self.send_response(200)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(b - a + 1))
        self.end_headers()
        if self.command == "HEAD":
            return
        with file.open("rb") as f:
            f.seek(a)
            try:
                remaining = b - a + 1
                while remaining > 0:
                    chunk = f.read(min(remaining, 1024 * 128))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def do_POST(self):
        host = self.headers.get("Host")
        if (
            host not in self.hosts
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get_content_type() != "application/json"
        ):
            return self.send_error(403)
        if self.path != "/api/predict":
            return self.send_error(404)
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 < n <= 48 * 1024 * 1024:
                return self.send_json({"error": "抽帧包过大，请缩短时段"}, 413)
            request = json.loads(self.rfile.read(n))
            if self.headers.get("Accept") == "application/x-ndjson":
                return self.stream_prediction(request)
            result = inference.predict(request)
        except (
            ValueError,
            TypeError,
            KeyError,
            IndexError,
            AttributeError,
            StopIteration,
            OverflowError,
        ):
            return self.send_json({"error": "抽帧或模型输出格式不符，未改动标注"}, 400)
        except RuntimeError as e:
            return self.send_json({"error": str(e)}, 502)
        except OSError:
            return self.send_json({"error": "模型连接失败，检查网络及登录后重试"}, 502)
        self.send_json(result)

    def stream_prediction(self, request):
        """Send a local heartbeat so a stalled model and a disconnected browser are observable."""
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        progress = Progress()
        finished = threading.Event()
        response = {}

        def send(record):
            raw = json.dumps(record, ensure_ascii=False, allow_nan=False).encode("utf8")
            self.wfile.write(raw + b"\n")
            self.wfile.flush()

        def worker():
            try:
                response["result"] = inference.predict(request, progress)
            except RuntimeError as exc:
                response["error"] = str(exc)
            except TimeoutError:
                response["error"] = TIMEOUT_MESSAGE
            except (OSError, HTTPException) as exc:
                response["error"] = (
                    TIMEOUT_MESSAGE
                    if isinstance(exc, socket.timeout)
                    else "模型连接中断，请检查网络和登录状态"
                )
            except (
                ValueError,
                TypeError,
                KeyError,
                IndexError,
                AttributeError,
                StopIteration,
                OverflowError,
            ):
                response["error"] = "抽帧、音频或模型输出格式不符，未改动原稿"
            finally:
                if not response:
                    response["error"] = "本地预标服务发生异常，未改动原稿"
                finished.set()

        try:
            send({"progress": progress.snapshot()})
            threading.Thread(target=worker, daemon=True).start()
            last_ping = time.monotonic()
            while not finished.wait(min(HEARTBEAT, 0.15)):
                readable, _, _ = select.select([self.connection], [], [], 0)
                if readable and not self.connection.recv(1, socket.MSG_PEEK):
                    progress.cancel()
                    return
                if time.monotonic() - last_ping < HEARTBEAT:
                    continue
                last_ping = time.monotonic()
                if progress.expired():
                    progress.cancel(TIMEOUT_MESSAGE)
                    send({"error": TIMEOUT_MESSAGE})
                    return
                send({"progress": progress.snapshot()})
            if progress.stopped:
                send({"error": progress.stopped})
            else:
                try:
                    send(response)
                except (ValueError, TypeError):
                    send({"error": "模型返回内容无法解析，请缩短选段再试"})
        except OSError:
            progress.cancel()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(
            f"OVO 视频标注台  http://127.0.0.1:{server.server_port}  ·  "
            f"{inference.provider() or '本地手标'}",
            flush=True,
        )
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
