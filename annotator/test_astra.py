"""No network or real user data. Check the inference boundary as well as the client."""

import base64
import io
import json
import os
import unittest
import wave
from unittest.mock import patch

from . import inference
from .test_annotator import payload


def silence():
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setframerate(16000)
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.writeframes(bytes(3 * 32000))
    return "data:audio/wav;base64," + base64.b64encode(out.getvalue()).decode()


class TestAstraInference(unittest.TestCase):
    @patch.dict(os.environ, {"OPENAI_API_KEY": "dummy"})
    def test_reference_does_not_name_the_dataset_or_send_unsolicited_fields(self):
        req = dict(
            payload(), profile="astra", audio=silence(), path="private", labels="answer"
        )
        reply = {
            "model": inference.MODEL,
            "status": "completed",
            "output": [
                {"content": [{"type": "output_text", "text": '{"dialogue":[]}'}]}
            ],
        }
        with patch.object(inference.urllib.request, "urlopen") as send:
            send.return_value.__enter__.return_value.read.return_value = json.dumps(
                reply
            ).encode()
            result = inference.predict(req)
            data = json.loads(send.call_args.args[0].data)
        self.assertEqual(result["profile"], "astra")
        self.assertNotIn("private", str(data))
        self.assertNotIn("answer", str(data))
        self.assertNotIn("D:\\", data["instructions"])
        self.assertIn("独立标注理想指导", data["instructions"])
        self.assertEqual(data["instructions"], inference.PROFILES["astra"]["rules"])
        self.assertIn("steps[].action", data["instructions"])
        self.assertIn("events[].observation", data["instructions"])
        self.assertIn("动作方向用文字或语音", data["instructions"])
        schema = data["text"]["format"]["schema"]
        modes = schema["properties"]["guidance"]["items"]["properties"]["modalities"]
        self.assertEqual(modes["items"]["enum"], ["语音", "文字", "点", "框"])
        self.assertIn("visual_track", schema["properties"]["guidance"]["items"]["required"])
        content = data["input"][0]["content"]
        self.assertEqual(
            [c["type"] for c in content], ["input_text", "input_image", "input_audio"]
        )
        self.assertEqual(json.loads(content[0]["text"])["audio_role"], "用户")
        self.assertEqual(content[-1]["audio_url"], req["audio"])

    def test_action_language_is_shared_only_by_video_profiles(self):
        for rules in (inference.RULES, inference.PROFILES["astra"]["rules"]):
            self.assertEqual(rules.count(inference.STEP_LANGUAGE), 1)
            for phrase in ("动词＋对象", "更换电池", "打开电池盖", "取出电池", "合入对应步骤", "对齐纸张"):
                self.assertIn(phrase, rules)
        self.assertNotIn("steps[].action", inference.RULES)
        self.assertNotIn("HoloAssist", inference.PROFILES["astra-assistant"]["rules"])

    def test_teacher_channel_is_audio_only_and_selected_slice_only(self):
        req = dict(
            payload(), profile="astra-assistant", audio=silence(), goal="", frames=[]
        )
        text, frames = inference.prepare(req)
        self.assertEqual(json.loads(text)["audio_role"], "豆包")
        self.assertEqual(frames, [])
        for change in [
            {"frames": payload()["frames"]},
            {"goal": "secret"},
            {"end": 1},
            {"audio": ""},
            {"audio": "https://example.org"},
        ]:
            with self.assertRaises(ValueError):
                inference.prepare(dict(req, **change))

    def test_large_video_envelope_is_opt_in(self):
        req = dict(payload(), end=579)
        with self.assertRaises(ValueError):
            inference.prepare(req)
        text, _ = inference.prepare(dict(req, profile="astra"))
        self.assertIsNone(json.loads(text)["audio_role"])
        with self.assertRaises(ValueError):
            inference.prepare(dict(req, profile="astra", end=601))

    def test_dense_sampling_is_limited_to_astra_video(self):
        jpeg = payload()["frames"][0]["url"]
        frames = [{"time": i, "url": jpeg} for i in range(600)]
        req = dict(payload(), profile="astra", end=600, frames=frames)
        for count in [1, 96, 97, 192, 300, 600]:
            with self.subTest(count=count):
                text, images = inference.prepare(dict(req, frames=frames[:count]))
                self.assertEqual(len(images), count)
                self.assertEqual(json.loads(text)["image_times_s"], list(range(count)))
        with self.assertRaises(ValueError):
            inference.prepare(dict(req, frames=frames + [{"time": 599.5, "url": jpeg}]))
        with self.assertRaises(ValueError):
            inference.prepare(dict(req, profile="", end=60, frames=frames[:61]))
        with self.assertRaises(ValueError):
            inference.prepare(dict(req, profile="astra-assistant", goal="", audio=silence()))
