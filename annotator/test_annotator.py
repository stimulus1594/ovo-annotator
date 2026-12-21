"""Offline checks. No model requests or access to the user's account."""

import base64
import hashlib
import json
import os
import threading
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

from . import inference as ai
from .__main__ import HERE, MEDIA, Handler, ThreadingHTTPServer, byte_range


def payload():
    jpeg = base64.b64encode(b"\xff\xd8\xfftest\xff\xd9").decode()
    return {
        "start": 0,
        "end": 3,
        "goal": "测试",
        "frames": [{"time": 0, "url": "data:image/jpeg;base64," + jpeg}],
    }


def candidate():
    e = {key: 0 if spec == ai.NUM else "" for key, spec in ai.EVENT["properties"].items()}
    e.update(
        kind="error",
        id="e1",
        end=1,
        label="盖板",
        category="方向",
        cue="point",
        x=0.2,
        y=0.5,
        until=3,
    )
    return e


class TestPrediction(unittest.TestCase):
    def test_model_input_is_only_frames_and_objective(self):
        req = dict(payload(), labels="secret", author="private", audio="hidden")
        prompt, images = ai.prepare(req)
        self.assertEqual(set(json.loads(prompt)), {"goal", "start", "end", "image_times_s"})
        self.assertEqual(len(images), 1)
        for change in [
            {"end": 62},
            {"frames": []},
            {"frames": req["frames"] * 2},
            {"frames": [{"time": 0, "url": "https://example.com"}]},
        ]:
            with self.assertRaises(ValueError):
                ai.prepare(dict(req, **change))

    @patch.dict(os.environ, {"OPENAI_API_KEY": "dummy"})
    def test_response_requires_exact_model_and_unreviewed_output(self):
        with patch.object(ai.urllib.request, "urlopen") as send:
            model = {
                "model": ai.MODEL,
                "status": "completed",
                "output": [
                    {
                        "content": [
                            {"type": "output_text", "text": json.dumps({"events": [candidate()]})}
                        ]
                    }
                ],
            }
            stream = send.return_value.__enter__.return_value
            stream.read.return_value = json.dumps(model).encode()
            result = ai.predict(payload())
            self.assertFalse(result["events"][0]["reviewed"])
            self.assertEqual(result["events"][0]["cue"]["x"], 0.2)
            body = json.loads(send.call_args.args[0].data)
            self.assertEqual(body["model"], "gpt-6.3-astra")
            self.assertEqual(body["instructions"], ai.RULES)
            self.assertIn("label 只填可复用的动作短名", body["instructions"])
            self.assertTrue(body["text"]["format"]["strict"])
            self.assertFalse(body["store"])
            stream.read.return_value = json.dumps(dict(model, model="other")).encode()
            with self.assertRaises(RuntimeError):
                ai.predict(payload())
            self.assertFalse(ai.lock.locked())

    def test_validation(self):
        for rows in [
            [candidate()] * 2,
            [dict(candidate(), start=-1)],
            [dict(candidate(), x=float("nan"))],
            [dict(candidate(), kind="bogus")],
        ]:
            with self.assertRaises(ValueError):
                ai.normalize(rows, 0, 3)
        self.assertNotIn("cue", ai.normalize([dict(candidate(), x=1.5)], 0, 3)[0])


class TestServer(unittest.TestCase):
    def test_range(self):
        self.assertEqual(byte_range("bytes=3-9", 6), (3, 5))
        self.assertEqual(byte_range("bytes=-2", 6), (4, 5))
        self.assertEqual(byte_range("bytes=3-", 6), (3, 5))
        for bad in ["bytes=6-", "bytes=-", "bytes=5-3", "bytes=0-2,4-5"]:
            with self.assertRaises(ValueError):
                byte_range(bad, 6)

    def test_sample_provenance(self):
        for name, path in MEDIA.items():
            if name in ("printer", "coffee"):
                continue
            if not path.exists():
                self.skipTest("HoloAssist samples not installed")
            receipt = json.loads((HERE / "static" / f"trial-{name}.json").read_text())
            self.assertEqual(receipt["mediaSHA256"], hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(receipt["frameCount"], len(receipt["times"]))
            self.assertEqual(receipt["times"], sorted(set(receipt["times"])))

    def test_localhost_http_routes(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            t = threading.Thread(target=server.serve_forever, daemon=True)
            t.start()
            url = f"http://127.0.0.1:{server.server_port}"
            try:
                with urllib.request.urlopen(
                    urllib.request.Request(url + "/index.html", headers={"Range": "bytes=0-2"})
                ) as result:
                    self.assertEqual(result.status, 206)
                    self.assertEqual(result.read(), (HERE / "static/index.html").read_bytes()[:3])
                with urllib.request.urlopen(url + "/api/config") as config:
                    self.assertEqual(json.load(config)["astraMaxFrames"], 600)
                for path, method, status in [
                    ("/../README.md", "GET", 404),
                    ("/api/predict", "POST", 403),
                ]:
                    with self.assertRaises(urllib.error.HTTPError) as e:
                        urllib.request.urlopen(urllib.request.Request(url + path, method=method))
                    self.assertEqual(e.exception.code, status)
                with patch.object(ai, "predict", return_value={"events": []}) as predict:
                    req = urllib.request.Request(
                        url + "/api/predict",
                        data=b"{}",
                        headers={"Origin": url, "Content-Type": "application/json"},
                    )
                    with urllib.request.urlopen(req) as result:
                        self.assertEqual(json.load(result), {"events": []})
                    predict.assert_called_once_with({})
            finally:
                server.shutdown()
                t.join()
