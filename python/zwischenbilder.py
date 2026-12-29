"""Turns 12 frames per second into 24 (or 48). The video model then computes only every second frame.

Usage: zwischenbilder.py <video> [--faktor 2|4] [-o target] [--ffmpeg]

n frames become 2n-1 (at factor 4: 4n-3), the old ones stay, the sound too. Nothing is ever mixed across a cut,
there the neighbouring frame stays once longer. Target .mkv is lossless, else H.264.
Computes on the Mac with VideoToolbox (werkzeuge/zwischenbilder.swift, built on first use), else with ffmpeg.
"""

import argparse
import contextlib
import functools
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import numpy as np
from PIL import Image

WURZEL = Path(__file__).resolve().parent.parent
QUELLE = WURZEL / "werkzeuge" / "zwischenbilder.swift"
ORT = WURZEL / "modelle" / "werkzeuge"
# pixels per computed frame at 1152 pixels width, up to that the in-between frames are clean. Compared is the 95th percentile of the moving
# area (src/engine/buehne.js, fluss). Feet and hands are about twice as fast there, from about 24 pixels on they tear
HOECHSTENS = 12
HOECHSTENS_KAMERA = 40  # pure camera motion, the whole picture shifts together
BLOCK = 48  # this many frames in memory at once


class Fehler(Exception):
    pass


# ---------- Cuts ----------


def klein(bild):
    """Grey, long side 72 points."""
    h, b = bild.shape[:2]
    m = 72 / max(h, b)
    return np.asarray(Image.fromarray(bild).convert("L").resize((max(8, round(b * m)), max(8, round(h * m))), Image.BOX), np.float32)


def kasten(a, r):
    for achse in (0, 1):
        n = a.shape[achse]
        s = np.cumsum(np.pad(a, [(r + 1, r) if i == achse else (0, 0) for i in range(2)], "edge"), achse)
        a = (np.take(s, range(2 * r + 1, n + 2 * r + 1), achse) - np.take(s, range(n), achse)) / (2 * r + 1)
    return a


def rest(a, b, weite=6):
    """What of a cannot be found again in b, not even shifted: (grey values, share of contrast)."""
    h, w = a.shape
    rand, bestes = np.pad(b, weite, "edge"), np.full((h, w), np.inf, np.float32)
    for y in range(-weite, weite + 1):
        for x in range(-weite, weite + 1):
            if x * x + y * y <= weite * weite:
                bestes = np.minimum(bestes, kasten(np.abs(a - rand[weite + y : weite + y + h, weite + x : weite + x + w]), 1) + 0.3 * (x * x + y * y) ** 0.5)
    kontrast = min(float(np.abs(k - kasten(k, 3)).mean()) for k in (a, b)) + 1
    return float(bestes.mean()), float(bestes.mean()) / kontrast


def schnitte(kleine):
    """Numbers of the frames before which there is a cut. Fast motion is hard to find again everywhere, a cut only in one place."""
    werte = [rest(a, b) for a, b in zip(kleine, kleine[1:])]
    aus = set()
    for i, (r, anteil) in enumerate(werte):
        umfeld = [w[0] for w in werte[max(0, i - 3) : i] + werte[i + 1 : i + 4]]
        if r > 5.5 and anteil > 0.45 and r > 1.5 * (np.median(umfeld) if umfeld else 0):
            aus.add(i + 1)
    return aus


# ---------- Computing ----------


@functools.cache
def programm():
    """(path, None) or (None, why not)."""
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        return None, "VideoToolbox only exists on Macs with an Apple chip"
    ziel = ORT / f"zwischenbilder-{hashlib.sha256(QUELLE.read_bytes()).hexdigest()[:10]}"
    if ziel.exists():
        return ziel, None
    # without the developer tools swiftc is only a placeholder that opens a window. xcode-select -p asks quietly
    if not shutil.which("swiftc") or subprocess.run(["xcode-select", "-p"], capture_output=True).returncode:
        return None, "swiftc is missing (xcode-select --install)"
    try:
        ORT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ORT) as tmp:
            p = subprocess.run(["swiftc", "-O", "-parse-as-library", str(QUELLE), "-o", f"{tmp}/zwischenbilder"], capture_output=True, text=True)
            if p.returncode:
                return None, "swiftc fails: " + next((z for z in p.stderr.splitlines() if "error:" in z), "no message")
            os.replace(f"{tmp}/zwischenbilder", ziel)
    except OSError as x:
        return None, str(x)
    for alt in ORT.glob("zwischenbilder-*"):
        if alt != ziel:
            alt.unlink(missing_ok=True)
    return ziel, None


def leite(befehl, teile, groesse, grenze):
    """Writes teile into the command and reads exactly groesse bytes back. After grenze seconds it is over."""
    p = subprocess.Popen(befehl, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    wecker = threading.Timer(grenze, p.kill)
    wecker.start()

    def fuettern():
        with contextlib.suppress(OSError), p.stdin:  # if the program stops before that, the reason is in stderr
            for t in teile:
                p.stdin.write(t)

    meldung = []
    faeden = [threading.Thread(target=fuettern, daemon=True), threading.Thread(target=lambda: meldung.append(p.stderr.read()), daemon=True)]
    for f in faeden:
        f.start()
    aus = p.stdout.read()
    for f in faeden:
        f.join()
    wecker.cancel()
    p.stdout.close()
    p.stderr.close()
    if p.wait() or len(aus) != groesse:
        raise Fehler(f"{Path(befehl[0]).name}: {b''.join(meldung).decode(errors='replace').strip()[-300:] or f'{len(aus)} instead of {groesse} bytes'}")
    return np.frombuffer(aus, np.uint8)


def mit_videotoolbox(prog, bilder, faktor, neu):
    n, h, b, _ = bilder.shape
    teile = (x for i in range(n) for x in (bytes([i in neu]), bilder[i].tobytes()))
    paare = n - 1 - len(neu)
    return leite([str(prog), str(b), str(h), str(faktor)], teile, paare * (faktor - 1) * h * b * 3, 120 + 5 * n).reshape(paare, faktor - 1, h, b, 3)


def mit_ffmpeg(bilder, faktor, neu):
    n, h, b, _ = bilder.shape
    grenzen, aus = [0, *sorted(neu), n], []
    for a, z in zip(grenzen, grenzen[1:]):
        if z - a < 2:
            continue
        # two frames doubled at the front, three at the back: otherwise minterpolate cuts off the start and the end
        stueck = [bilder[min(max(i, a), z - 1)] for i in range(a - 2, z + 3)]
        m = len(stueck)
        filter_ = f"minterpolate=fps={12 * faktor}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none"
        roh = subprocess.run(["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", "12", "-i", "-", "-vf", filter_, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             input=b"".join(x.tobytes() for x in stueck), capture_output=True)
        y = np.frombuffer(roh.stdout, np.uint8)
        if roh.returncode or len(y) < ((m - 2) * faktor) * h * b * 3:
            raise Fehler(f"ffmpeg minterpolate: {roh.stderr.decode(errors='replace').strip()[:200] or 'too few frames'}")
        y = y.reshape(-1, h, b, 3)[2 * faktor :]
        aus += [y[i * faktor + 1 : (i + 1) * faktor] for i in range(z - a - 1)]
    return np.stack(aus) if aus else np.zeros((0, faktor - 1, h, b, 3), np.uint8)


def vervielfachen(bilder, faktor=2, neu=None, ffmpeg=False):
    """uint8 (n, h, w, 3) -> (faktor * (n - 1) + 1, h, w, 3). neu: frames before which there is a cut, else searched for."""
    bilder = np.asarray(bilder)
    if bilder.dtype != np.uint8 or bilder.ndim != 4 or bilder.shape[3] != 3 or not len(bilder):
        raise Fehler(f"frames as uint8 (n, h, w, 3), got {bilder.dtype} {bilder.shape}")
    n = len(bilder)
    aus = np.empty((faktor * (n - 1) + 1, *bilder.shape[1:]), np.uint8)
    aus[::faktor] = bilder
    if n == 1:
        return aus
    neu = schnitte([klein(x) for x in bilder]) if neu is None else neu
    zwischen, prog, warum = None, *((None, None) if ffmpeg else programm())
    if prog:
        try:
            zwischen = mit_videotoolbox(prog, bilder, faktor, neu)
        except Fehler as x:
            warum = str(x)
    if zwischen is None:
        if warum:
            print(f"Note: in-between frames with ffmpeg, worse on fast motion. {warum}", file=sys.stderr)
        zwischen = mit_ffmpeg(bilder, faktor, neu)
    fertig = iter(zwischen)
    for i in range(1, n):
        for k in range(1, faktor):
            aus[(i - 1) * faktor + k] = bilder[i - 1 if 2 * k <= faktor else i]
        if i not in neu:
            aus[(i - 1) * faktor + 1 : i * faktor] = next(fertig)
    return aus


def verdoppeln(bilder, fps):
    """uint8 (n, h, w, 3) -> (2n-1, h, w, 3). The old frames stand unchanged at the even positions. fps is the old frame rate, the result does not depend on it."""
    return vervielfachen(bilder)


# ---------- Files ----------


def sonde(video):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,color_space,color_transfer,color_primaries,color_range", "-of", "json", str(video)], capture_output=True, text=True)
    try:
        s = json.loads(p.stdout)["streams"][0]
        z, n = (int(x) for x in s["r_frame_rate"].split("/"))
        z / n
        return s | {"rate": (z, n)}
    except (KeyError, IndexError, ValueError, ZeroDivisionError):
        raise Fehler(f"{video}: not a readable video")


def bilder(video, b, h):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-map", "0:v:0", "-sws_flags", "accurate_rnd+full_chroma_int", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    try:
        while len(roh := p.stdout.read(b * h * 3)) == b * h * 3:
            yield np.frombuffer(roh, np.uint8).reshape(h, b, 3)
    finally:
        p.kill()
        p.stdout.close()
        p.wait()


def rechne(video, ziel, faktor=2, ffmpeg=False):
    video, ziel = Path(video), Path(ziel)
    if ziel.resolve() == video.resolve():
        raise Fehler("Target and source are the same file")
    s = sonde(video)
    b, h, (z, n) = s["width"], s["height"], s["rate"]
    neu = schnitte([klein(x) for x in bilder(video, b, h)])
    # colour tags of the source remain in force, without them ffmpeg's default stays for both directions
    farbe = [x for k, o in (("color_space", "-colorspace"), ("color_transfer", "-color_trc"), ("color_primaries", "-color_primaries")) if s.get(k, "unknown") not in ("unknown", "gbr", "reserved") for x in (o, s[k])]
    matrix = f":out_color_matrix={s['color_space']}" if "-colorspace" in farbe else ""
    if ziel.suffix == ".mkv":
        kodierer = ["-c:v", "ffv1", "-level", "3", "-pix_fmt", "bgr0"]
    else:
        kodierer = ["-vf", f"crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=flags=accurate_rnd+full_chroma_int{matrix}", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", *farbe, "-movflags", "+faststart"]
    ziel.parent.mkdir(parents=True, exist_ok=True)
    teil = ziel.with_name(f".{ziel.stem}.teil{ziel.suffix}")
    aus = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", f"{z * faktor}/{n}", "-i", "-", "-i", str(video),
                            "-map", "0:v", "-map", "1:a?", "-c:a", "copy", *kodierer, str(teil)], stdin=subprocess.PIPE)
    alt = fertig = 0
    try:
        block = []

        def weiter(letzter):
            nonlocal alt, fertig
            y = vervielfachen(np.stack(block), faktor, {i - alt for i in neu if alt < i < alt + len(block)}, ffmpeg)
            y = y if letzter else y[:-1]  # the last frame starts the next block
            for x in y:
                aus.stdin.write(x.tobytes())
            fertig += len(y)
            alt += len(block) - 1
            del block[:-1]

        for x in bilder(video, b, h):
            if len(block) == BLOCK:
                weiter(False)
            block.append(x)
        if not block:
            raise Fehler(f"{video}: no frames")
        gelesen = alt + len(block)
        weiter(True)
        aus.stdin.close()
        if aus.wait():
            raise Fehler(f"{ziel}: writing failed")
        teil.replace(ziel)
    finally:
        if aus.poll() is None:
            aus.kill()
            aus.wait()
        with contextlib.suppress(OSError):
            aus.stdin.close()
        teil.unlink(missing_ok=True)
    return {"ziel": str(ziel), "bilder": [gelesen, fertig], "fps": round(z * faktor / n, 3), "schnitte": sorted(neu)}


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", type=Path)
    a.add_argument("--faktor", type=int, choices=(2, 4), default=2)
    a.add_argument("-o", "--ziel", type=Path, help="else <name>-<frame rate>.mp4 next to it")
    a.add_argument("--ffmpeg", action="store_true", help="without VideoToolbox")
    a = a.parse_args()
    los = time.time()
    try:
        z, n = sonde(a.video)["rate"]
        ziel = a.ziel or a.video.with_name(f"{a.video.stem}-{round(z * a.faktor / n)}.mp4")
        print(json.dumps(rechne(a.video, ziel, a.faktor, a.ffmpeg) | {"sekunden": round(time.time() - los, 1)}, ensure_ascii=False))
    except (Fehler, OSError) as x:
        raise SystemExit(f"zwischenbilder: {x}")


if __name__ == "__main__":
    main()
