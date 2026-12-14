"""Recreate either PTS-based 60-frame input. The web UI itself needs no PyAV."""

import argparse
import base64
import hashlib
import io
import json
from pathlib import Path

from . import inference
from .__main__ import MEDIA

GOALS = {"gpu": "检查机箱内的显卡与卡扣。", "gopro": "更换 GoPro 的电池。"}


def prepare(clip):
    import av

    frames = []
    with av.open(str(MEDIA[clip])) as video:
        for frame in video.decode(video=0):
            if frame.time < len(frames) * 0.5:
                continue
            image = frame.to_image()
            image.thumbnail((512, 512))
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=80)
            frames.append(
                {
                    "time": round(frame.time, 3),
                    "url": "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode(),
                }
            )
            if len(frames) == 60:
                break
    if len(frames) != 60:
        raise ValueError("需要完整的 30 秒样片")
    return {"goal": GOALS[clip], "frames": frames, "start": 0, "end": 30}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clip", choices=sorted(GOALS))
    parser.add_argument("--output", type=Path, help="指定新文件时才会向 GPT-6.3 发起一次请求")
    opts = parser.parse_args()
    request = prepare(opts.clip)
    prompt, _ = inference.prepare(request)
    print(prompt)
    if not opts.output:
        return
    if opts.output.exists():
        parser.error("请指定尚不存在的输出文件")
    result = inference.predict(request)
    result["mediaSHA256"] = hashlib.sha256(MEDIA[opts.clip].read_bytes()).hexdigest()
    result["times"] = [f["time"] for f in request["frames"]]
    with opts.output.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
