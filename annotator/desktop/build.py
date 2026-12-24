"""Build a self-contained browser edition and native launchers from allowlisted project files."""

import argparse
import base64
import hashlib
import json
import os
import plistlib
import shutil
import struct
import subprocess
import tempfile
import zipfile
from pathlib import Path

from annotator import inference
from annotator.__main__ import HERE, HOLO, MEDIA

SOURCE = HERE / "desktop"
STATIC = HERE / "static"
OUTPUT = HERE.parent / "dist"
VERSION = "1.3.3"
FILES = (
    "app.mjs",
    "prediction.mjs",
    "guide-editor.mjs",
    "guidance.mjs",
    "case-files.mjs",
    "progress.mjs",
    "requirements.mjs",
    "audit.mjs",
    "audit-records.mjs",
    "dataset.mjs",
    "astra-format.mjs",
    "astra-panel.mjs",
    "visual-track.mjs",
    "behavior.mjs",
    "diagram.mjs",
    "dependency-edit.mjs",
    "graph-tools.mjs",
    "graph-geometry.mjs",
    "graph-canvas.mjs",
    "node-tools.mjs",
    "stage-layout.mjs",
    "live-tree.mjs",
    "cases.mjs",
    "records.mjs",
    "review.mjs",
    "online.mjs",
    "core.mjs",
    "media.mjs",
    "storage.mjs",
    "side.mjs",
    "editor-state.mjs",
    "ui.mjs",
    "style.css",
    "index.html",
    "logo.svg",
    "trial-gpu.json",
    "trial-gopro.json",
)


def run(*args, cwd=None, env=None):
    subprocess.run(args, check=True, cwd=cwd, env=env)


def b64(data):
    return base64.b64encode(data).decode("ascii")


def portable_html():
    # Resolve the same ES modules via a local import map. No build dependency on npm.
    text = (STATIC / "index.html").read_text(encoding="utf-8")
    text = text.replace(
        '"logo.svg"',
        '"data:image/svg+xml;base64,' + b64((STATIC / "logo.svg").read_bytes()) + '"',
    )
    text = text.replace(
        '<link rel="stylesheet" href="style.css" />',
        "<style>" + (STATIC / "style.css").read_text(encoding="utf-8") + "</style>",
    )
    csp = "default-src 'none'; media-src blob:; img-src data: blob:; connect-src 'none'; style-src 'unsafe-inline'; script-src data: 'unsafe-inline'"
    text = text.replace(
        "<head>",
        '<head>\n<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    )
    imports = {}
    for name in FILES:
        if name.endswith(".mjs"):
            code = (
                (STATIC / name)
                .read_text(encoding="utf-8")
                .replace("from './", "from 'ovo/")
            )
            imports["ovo/" + name] = "data:text/javascript;base64," + b64(code.encode())
    payload = {
        "config": {
            "offline": True,
            "astraMaxFrames": inference.ASTRA_MAX_FRAMES,
            "prompts": {k: v["rules"] for k, v in inference.PROFILES.items()},
            "samples": list(MEDIA),
        },
        "trials": {
            i: json.loads((STATIC / f"trial-{i}.json").read_text(encoding="utf-8"))
            for i in ("gpu", "gopro")
        },
        "media": {i: b64(file.read_bytes()) for i, file in MEDIA.items()},
    }
    data = json.dumps(payload, ensure_ascii=False).replace("<", r"\u003c")
    embedded = (
        '<script type="importmap">' + json.dumps({"imports": imports}) + "</script>\n"
        "<script>globalThis.ovoPortable=" + data + ";</script>\n"
        '<script type="module">import "ovo/app.mjs";</script>'
    )
    result = text.replace('<script type="module" src="app.mjs"></script>', embedded)
    if '<script type="importmap">' not in result or 'href="style.css"' in result:
        raise ValueError("HTML template has changed")
    return result


def icons(temp):
    folder = temp / "OVO.iconset"
    folder.mkdir()
    for size in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            name = f"icon_{size}x{size}" + ("@2x" if scale == 2 else "") + ".png"
            px = str(size * scale)
            subprocess.run(
                [
                    "sips",
                    "-s",
                    "format",
                    "png",
                    "-z",
                    px,
                    px,
                    STATIC / "logo.svg",
                    "--out",
                    folder / name,
                ],
                check=True,
                stdout=subprocess.DEVNULL,
            )
    run("iconutil", "-c", "icns", folder, "-o", temp / "OVO.icns")
    sizes = [16, 32, 128, 256]
    images = [(folder / f"icon_{n}x{n}.png").read_bytes() for n in sizes]
    offset = 6 + 16 * len(sizes)
    ico = bytearray(struct.pack("<HHH", 0, 1, len(sizes)))
    for n, data in zip(sizes, images):
        ico.extend(
            struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(data), offset)
        )
        offset += len(data)
    (temp / "OVO.ico").write_bytes(ico + b"".join(images))


def stage(temp):
    src = temp / "src"
    web = src / "web"
    web.mkdir(parents=True)
    for name in FILES:
        shutil.copyfile(STATIC / name, web / name)
    for name, file in MEDIA.items():
        raw = file.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if name in ("gpu", "gopro"):
            expected = json.loads(
                (web / f"trial-{name}.json").read_text(encoding="utf-8")
            )["mediaSHA256"]
        else:
            expected = (
                digest
                if digest in (web / "cases.mjs").read_text(encoding="utf-8")
                else ""
            )
        if digest != expected:
            raise ValueError(f"Sample mismatch: {name}")
        (web / f"{name}.mp4").write_bytes(raw)
    (src / "model.json").write_text(
        json.dumps(
            {
                "model": inference.MODEL,
                "rules": inference.RULES,
                "schema": inference.SCHEMA,
                "profiles": inference.PROFILES,
            }
        )
    )
    for file in [SOURCE / "go.mod", *SOURCE.glob("*.go")]:
        shutil.copyfile(file, src / file.name)
    return src


def compile_all(temp, release):
    src = stage(temp)
    env = dict(os.environ, CGO_ENABLED="0", GOWORK="off", GOTOOLCHAIN="local")
    icons(temp)
    if shutil.which("rsrc"):
        run(
            "rsrc",
            "-ico",
            temp / "OVO.ico",
            "-arch",
            "amd64",
            "-o",
            src / "icon_windows_amd64.syso",
            cwd=src,
        )
    run("go", "test", "-trimpath", "./...", cwd=src, env=env)
    run("go", "vet", "./...", cwd=src, env=env)

    def build(system, arch, target):
        print(system, arch, flush=True)
        target.parent.mkdir(exist_ok=True, parents=True)
        flags = "-s -w -buildid="
        if system == "windows":
            flags += " -H=windowsgui"
        run(
            "go",
            "build",
            "-trimpath",
            "-buildvcs=false",
            "-ldflags",
            flags,
            "-o",
            target,
            ".",
            cwd=src,
            env=dict(env, GOOS=system, GOARCH=arch),
        )

    app = release / "Mac/OVO.app"
    mac = app / "Contents/MacOS"
    resources = app / "Contents/Resources"
    resources.mkdir(parents=True)
    mac.mkdir()
    shutil.copyfile(temp / "OVO.icns", resources / "OVO.icns")
    info = {
        "CFBundleName": "OVO",
        "CFBundleDisplayName": "OVO 视频标注台",
        "CFBundlePackageType": "APPL",
        "CFBundleIdentifier": "local.ovo.videoannotator",
        "CFBundleExecutable": "OVO",
        "CFBundleIconFile": "OVO",
        "CFBundleShortVersionString": VERSION,
        "CFBundleVersion": "11",
        "LSMinimumSystemVersion": "13.0",
        "LSUIElement": True,
        "NSHighResolutionCapable": True,
    }
    (app / "Contents/Info.plist").write_bytes(plistlib.dumps(info))
    for arch in ("amd64", "arm64"):
        build("darwin", arch, temp / arch)
    run("lipo", "-create", temp / "amd64", temp / "arm64", "-output", mac / "OVO")
    run("codesign", "--force", "--sign", "-", "--timestamp=none", app)
    run("codesign", "--verify", "--strict", "--all-architectures", app)
    build("windows", "amd64", release / "Windows/OVO.exe")
    build("linux", "amd64", release / "Linux/OVO-x86_64")
    build("linux", "arm64", release / "Linux/OVO-arm64")
    go = Path(subprocess.check_output(["go", "env", "GOROOT"], text=True).strip())
    shutil.copyfile(go / "LICENSE", release / "Licenses/Go.txt")


def archive(release, filename):
    target = OUTPUT / filename
    with zipfile.ZipFile(
        target.with_suffix(".tmp"),
        "w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=5,
    ) as z:
        for p in sorted(release.rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(release.parent))
    with zipfile.ZipFile(target.with_suffix(".tmp")) as z:
        if z.testzip() is not None:
            raise ValueError("ZIP CRC error")
    target.with_suffix(".tmp").replace(target)
    print(
        target, target.stat().st_size, hashlib.sha256(target.read_bytes()).hexdigest()
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html-only", action="store_true")
    args = parser.parse_args()
    OUTPUT.mkdir(exist_ok=True)
    html = OUTPUT / "OVO-Offline.html"
    html.write_text(portable_html(), encoding="utf8")
    if args.html_only:
        return
    with tempfile.TemporaryDirectory(prefix="ovo-build-") as t:
        temp = Path(t)
        release = temp / f"OVO-{VERSION}"
        (release / "Licenses").mkdir(parents=True)
        shutil.copyfile(
            HOLO / "CDLA-Permissive-2.0.txt",
            release / "Licenses/CDLA-Permissive-2.0.txt",
        )
        shutil.copyfile(html, release / html.name)
        manual = OUTPUT / "使用手册" / f"OVO-{VERSION}-视频标注台使用手册.pdf"
        if not manual.is_file():
            manual = OUTPUT / "使用手册" / "OVO-1.0-视频标注台使用手册.pdf"
        for name in (
            "数据标注快速指南.md", "Astra-数据集标注指南.md",
            "annotation-workspace.png", "phase-tree.png", "phase-graph.png", "step-or.png", "delete-guidance.png",
        ):
            shutil.copyfile(HERE / "docs" / name, release / name)
        if manual.is_file():
            shutil.copyfile(manual, release / manual.name)
        adapter = release / "在线评测"
        adapter.mkdir()
        for name in ("online.py", "online-guide.md"):
            shutil.copyfile(SOURCE / name, adapter / name)
        (release / "使用说明.txt").write_text(
            (SOURCE / "instructions.txt").read_text(encoding="utf-8"),
            encoding="utf-8-sig",
        )
        compile_all(temp, release)
        archive(release, f"OVO-{VERSION}-Windows-Mac-Linux.zip")


if __name__ == "__main__":
    main()
