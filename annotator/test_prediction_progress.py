"""Use an isolated HTTP server; no account, network provider or real media required."""

import json
import threading
import time
import unittest
import urllib.request
from unittest.mock import Mock, patch

from . import inference
from .__main__ import Handler, ThreadingHTTPServer
from .prediction_progress import IDLE_SECONDS, MAX_SECONDS, TIMEOUT_MESSAGE, Progress


class TestPredictionProgress(unittest.TestCase):
    def test_only_stage_and_character_count_are_forwarded(self):
        progress = Progress()
        progress.record({"method": "turn/started"})
        self.assertEqual(progress.snapshot()["phase"], "running")
        progress.record(
            {"method": "item/agentMessage/delta", "params": {"delta": "内部文字"}}
        )
        progress.record(
            {"method": "item/agentMessage/delta", "params": {"delta": "abc"}}
        )
        info = progress.snapshot()
        self.assertEqual(info["phase"], "writing")
        self.assertEqual(info["chars"], 7)
        self.assertNotIn("内部文字", str(info))
        progress.record({"method": "error", "params": {"willRetry": True}})
        self.assertEqual(progress.snapshot()["phase"], "retrying")

    def test_active_stream_outlives_idle_budget_but_has_upper_bound(self):
        with patch("time.monotonic", return_value=0) as clock:
            progress = Progress()
            clock.return_value = IDLE_SECONDS - 1
            progress.update("writing", 2)
            clock.return_value = IDLE_SECONDS + 1
            self.assertFalse(progress.expired())
            clock.return_value = 2 * IDLE_SECONDS
            self.assertTrue(progress.expired())
            clock.return_value = MAX_SECONDS - 1
            progress.update("writing", 4)
            clock.return_value = MAX_SECONDS
            self.assertTrue(progress.expired())

    def test_cancel_before_or_after_process_start(self):
        for early in (True, False):
            progress = Progress()
            proc = Mock()
            proc.poll.return_value = None
            if early:
                progress.cancel()
                with self.assertRaises(RuntimeError):
                    progress.bind(proc)
            else:
                progress.bind(proc)
                progress.cancel()
            proc.kill.assert_called_once()
            with self.assertRaises(RuntimeError):
                progress.update("running")

    def stream(self, fake):
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(
                target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True
            )
            thread.start()
            origin = f"http://127.0.0.1:{server.server_port}"
            req = urllib.request.Request(
                origin + "/api/predict",
                data=b"{}",
                headers={
                    "Origin": origin,
                    "Content-Type": "application/json",
                    "Accept": "application/x-ndjson",
                },
            )
            try:
                with (
                    patch.object(inference, "predict", side_effect=fake),
                    patch("annotator.__main__.HEARTBEAT", 0.01),
                    urllib.request.urlopen(req, timeout=3) as r,
                ):
                    self.assertEqual(
                        r.headers.get_content_type(), "application/x-ndjson"
                    )
                    return [json.loads(line) for line in r]
            finally:
                server.shutdown()
                thread.join()

    def test_heartbeat_and_final_result(self):
        def generate(req, progress):
            progress.update("writing", 9)
            time.sleep(0.07)
            return {"events": []}

        packets = self.stream(generate)
        self.assertEqual(packets[0]["progress"]["phase"], "validate")
        self.assertTrue(any(p.get("progress", {}).get("chars") == 9 for p in packets))
        self.assertEqual(packets[-1], {"result": {"events": []}})
        self.assertEqual(sum("result" in p for p in packets), 1)

    def test_stalled_job_exits_without_a_partial_result(self):
        proc = Mock()
        proc.poll.return_value = None
        stopped = threading.Event()
        proc.kill.side_effect = stopped.set

        def stall(req, progress):
            progress.bind(proc)
            progress.last -= IDLE_SECONDS + 1
            stopped.wait(timeout=1)
            return {"events": ["never save me"]}

        packets = self.stream(stall)
        self.assertEqual(packets[-1], {"error": TIMEOUT_MESSAGE})
        self.assertNotIn("never save me", str(packets))
        proc.kill.assert_called_once()

    def test_service_error_reaches_client_without_recording_output(self):
        def fail(req, progress):
            raise RuntimeError("已有预标任务运行中")

        packet = self.stream(fail)[-1]
        self.assertEqual(packet, {"error": "已有预标任务运行中"})
