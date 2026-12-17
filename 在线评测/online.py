"""Prefix-only evaluation adapter. Dependencies for replay: av and Pillow (Python 3.10+)."""

import argparse
import base64
import hashlib
import io
import json
import subprocess
import tempfile
import time
from pathlib import Path


def grid(duration, interval):
    if not 0.1 <= interval <= 10 or not 0 < duration <= 30000 * interval:
        raise ValueError("采样间隔应在 0.1 到 10 秒之间，最多 30000 拍")
    return [
        int(i * interval * 1000 + 0.50000001) / 1000
        for i in range(int((duration + 0.000001) / interval) + 1)
    ]


def visible(config, t, jpeg, pts):
    """Whitelisted fields only. No duration, recording name, event boundaries or answer keys."""
    if pts is not None and pts > t:
        raise ValueError("画面未到采样时刻")
    packet = {"time": t, "goal": config["goal"], "jpeg": jpeg, "frameTime": pts}
    if config["mode"] == "given":
        plans = [p for p in config["versions"] if p["at"] <= t]
        if plans:
            plan = plans[-1]
            packet["plan"] = {
                "stages": [
                    {key: e[key] for key in ("id", "label", "criterion")} for e in plan["stages"]
                ],
                "steps": [
                    {
                        key: e[key]
                        for key in ("id", "label", "criterion", "parent", "optional", "gates")
                    }
                    for e in plan["steps"]
                ],
            }
    if config["history"]:
        packet["dialogue"] = [
            {k: row[k] for k in ("end", "role", "text")}
            for row in config["dialogue"]
            if row["end"] <= t
        ]
    return packet


def sample(config, path):
    import av

    with av.open(str(path)) as stream:
        frames = iter(stream.decode(video=0))
        future = next(frames, None)
        latest = None
        for t in grid(config["duration"], config["interval"]):
            while future is not None and future.time <= t:
                latest = future
                future = next(frames, None)
            pts, jpeg = None, None
            if latest is not None:
                image = latest.to_image()
                image.thumbnail((640, 640))
                data = io.BytesIO()
                image.save(data, format="JPEG", quality=84)
                jpeg = base64.b64encode(data.getvalue()).decode("ascii")
                pts = latest.time
            yield visible(config, t, jpeg, pts)


def respond(process, packet):
    if process is None:
        return {
            k: [] for k in ("completed", "active", "current", "ready", "invalid", "observations")
        }
    process.stdin.write(json.dumps(packet, ensure_ascii=False) + "\n")
    process.stdin.flush()
    answer = process.stdout.readline(4 * 1024 * 1024)
    if not answer.endswith("\n"):
        raise ValueError("适配器未返回完整的一行 JSON")
    obj = json.loads(answer)
    if not isinstance(obj, dict) or not all(
        isinstance(obj.get(k), list) for k in ("completed", "active", "current", "ready", "invalid")
    ):
        raise ValueError("适配器返回的状态集合缺失")
    return {
        k: obj[k]
        for k in (
            "completed",
            "completedSteps",
            "active",
            "current",
            "ready",
            "invalid",
            "observations",
            "plan",
            "prompt",
        )
        if k in obj
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("config", type=Path)
    ap.add_argument("video", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--realtime", action="store_true", help="按 1 倍速释放画面")
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--silent", action="store_true", help="静默基线，不调用模型")
    group.add_argument(
        "--adapter", nargs=argparse.REMAINDER, help="外部模型适配器命令和参数，置于末尾"
    )
    a = ap.parse_args()
    cfg = json.loads(a.config.read_text(encoding="utf-8-sig"))
    if (
        cfg["schema"] != "ovo-job-v1"
        or cfg["mode"] not in ("generate", "given")
        or type(cfg["history"]) is not bool
    ):
        ap.error("配置格式不符")
    if a.output.exists():
        ap.error("请指定新的输出文件")
    if not a.silent and not a.adapter:
        ap.error("请提供本地适配器命令")
    digest = hashlib.sha256()
    with a.video.open("rb") as f:
        for data in iter(lambda: f.read(1 << 20), b""):
            digest.update(data)
    if digest.hexdigest() != cfg["sha256"]:
        ap.error("配置与视频哈希不匹配")
    trace = {k: cfg[k] for k in ("mode", "history", "interval", "sha256")}
    trace.update(
        schema="ovo-online-v1",
        frames=[],
        source="silent" if a.silent else "adapter",
        realtime=a.realtime,
    )
    with tempfile.TemporaryDirectory(prefix="ovo-adapter-") as wd:
        process = None
        if a.adapter:
            process = subprocess.Popen(
                a.adapter,
                cwd=wd,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                bufsize=1,
            )
        try:
            started = None
            for packet in sample(cfg, a.video):
                if started is None:
                    started = time.monotonic()
                t = packet["time"]
                if a.realtime:
                    time.sleep(max(0, started + t - time.monotonic()))
                begin = time.monotonic()
                item = respond(process, packet)
                item.update(
                    time=t,
                    frameTime=packet["frameTime"],
                    latency=round(time.monotonic() - begin, 4),
                )
                trace["frames"].append(item)
        finally:
            if process:
                process.stdin.close()
                try:
                    process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
    with a.output.open("x", encoding="utf-8") as f:
        json.dump(trace, f, ensure_ascii=False)
    print(f"{len(trace['frames'])} 拍  {a.output}")


if __name__ == "__main__":
    main()
