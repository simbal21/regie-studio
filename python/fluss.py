"""Motion in the finished video: path of every pixel per frame, from VideoToolbox (Mac, costs almost no GPU) and, where it fits better, from the engine."""

import functools
import hashlib
import json
import os
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np

WURZEL = Path(__file__).resolve().parent.parent
QUELLE = WURZEL / "werkzeuge" / "fluss.swift"
ORT = WURZEL / "modelle" / "werkzeuge"


@functools.cache
def programm():
    """Path or None: without VideoToolbox only the engine's motion applies."""
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        return None
    ziel = ORT / f"fluss-{hashlib.sha256(QUELLE.read_bytes()).hexdigest()[:10]}"
    if ziel.exists():
        return ziel
    if not shutil.which("swiftc") or subprocess.run(["xcode-select", "-p"], capture_output=True).returncode:
        return None
    ORT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ORT) as tmp:
        if subprocess.run(["swiftc", "-O", "-parse-as-library", str(QUELLE), "-o", f"{tmp}/fluss"], capture_output=True).returncode:
            return None
        os.replace(f"{tmp}/fluss", ziel)
    for alt in ORT.glob("fluss-*"):
        if alt != ziel:
            alt.unlink(missing_ok=True)
    return ziel


def paare(video, b, h):
    """Per frame pair (forward, back), shape (H, W, 2), in frame widths per frame. Reads the video itself, runs alongside."""
    prog = programm()
    if prog is None:
        return
    lesen = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    p = subprocess.Popen([str(prog), str(b), str(h)], stdin=lesen.stdout, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    lesen.stdout.close()
    try:
        kopf = p.stdout.read(8)
        if len(kopf) < 8:
            return
        B, H = (int(x) for x in np.frombuffer(kopf, np.int32))
        n = B * H * 4
        while len(roh := p.stdout.read(2 * n)) == 2 * n:
            f = np.frombuffer(roh, np.float16).reshape(2, H, B, 2).astype(np.float32)
            f *= np.array([1 / B, h / (H * b)], np.float32)  # the flow counts in grid points
            yield np.nan_to_num(f)
    finally:
        for x in (p, lesen):
            x.kill()
            x.wait()
        p.stdout.close()


def je_bild(video, b, h, n):
    """Per frame the path around its middle: mean of the path to the next and from the previous frame."""
    davor, i = None, 0
    for vor, zurueck in paare(video, b, h):
        yield vor if davor is None else (vor - davor) / 2
        davor, i = zurueck, i + 1
    if davor is not None and i < n:
        yield -davor


def engine(ordner):
    """Path from the engine (src/engine/optik.js), shape (n, H, W, 2), in frame widths per frame. None without this pass."""
    d = Path(ordner) / "bewegung.mkv"
    if not d.exists():
        return None
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", str(d)], check=True, capture_output=True, text=True).stdout)["streams"][0]
    b, h = s["width"], s["height"] // 2
    roh = subprocess.run(["ffmpeg", "-v", "error", "-i", str(d), "-f", "rawvideo", "-pix_fmt", "gray16le", "-"], check=True, capture_output=True).stdout
    x = np.frombuffer(roh, "<u2").reshape(-1, 2, h, b)
    return (x.transpose(0, 2, 3, 1).astype(np.float32) - 32768) / 32767
