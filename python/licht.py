"""Light pass: computes the engine's light frame-exactly onto a finished video. No model needed, seconds instead of minutes.

Switched off for all runs with a plan: a model paints the light, because the engine knows neither folds nor skin nor concrete. Its light map (licht.mkv) only shows the
model roughly where it falls, as region and time window of its text (felder). Older runs keep their light pass."""

import subprocess
from pathlib import Path

import numpy as np

import kern


def an(auftrag):
    return bool(auftrag.get("licht")) and not auftrag.get("fahrplan")


def felder(ordner, auftrag, effekte, ab=0.1):
    """Enters the lights into the bit field of the effects: where and when a light adds at least ab times as much as the base light, its text applies. effekte: (n, h, w) or None."""
    lichter = [e for e in auftrag.get("effekte", []) if e["art"] == "licht"]
    if not lichter or not auftrag.get("fahrplan") or not auftrag.get("licht"):
        return effekte
    karte = auftrag["licht"]
    hell = kern.lies_video(Path(ordner) / karte["datei"])[0].max(-1) >= max(1, 255 * (ab / karte["max"]) ** (1 / karte["gamma"]))
    aus = np.zeros(hell.shape, np.uint8) if effekte is None else effekte.copy()
    zeit = np.arange(len(hell)) / auftrag["fps"]
    for e in lichter:  # one map for all lights together, the times separate them
        da = (zeit >= e["start"] - 1e-6) & (zeit <= e["start"] + e["anstieg"] + e["halten"] + e["abklingen"] + 1e-6)
        aus[da] |= hell[da].astype(np.uint8) << e["bit"]
    return aus


def lies_pass(ordner, licht, n, h, b):
    x, y = kern.lies_video(Path(ordner) / licht["datei"])
    if len(x) != n:
        raise ValueError(f"Light pass has {len(x)} frames, the video {n}")
    return np.stack([kern.skaliere(f[None], h, b)[0] for f in x]) if x.shape[1:3] != (h, b) else x


def glaetten(pass_, wolke):
    """The hard shape of a solid effect is only a helper shape. Its light is blurred strongly, the rest lightly."""
    from PIL import Image, ImageFilter

    aus = pass_.copy()
    r = max(1.0, pass_.shape[1] / 340)
    for i, f in enumerate(pass_):
        if not f.any():
            continue
        x = Image.fromarray(f)
        aus[i] = np.asarray(x.filter(ImageFilter.GaussianBlur(r)))
        if wolke is not None and wolke[i].any():
            grob = np.asarray(x.filter(ImageFilter.GaussianBlur(16 * r)), np.float32)
            d = np.asarray(Image.fromarray((wolke[i] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(8 * r)), np.float32)[..., None] / 255
            aus[i] = aus[i] * (1 - d) + grob * d
    return aus


def auflegen(bilder, pass_, licht, staerke=1.0):
    """E is the light on a neutral surface. It multiplies the light already there, so things keep their colour."""
    tafel = licht["max"] * (np.arange(256, dtype=np.float32) / 255) ** licht["gamma"] * staerke
    lin = (np.arange(256, dtype=np.float32) / 255) ** 2.2
    aus = np.empty_like(bilder)
    for i, f in enumerate(bilder):
        if not pass_[i].any():
            aus[i] = f
            continue
        alt, e = lin[f], tafel[pass_[i]]
        luft = 1 - alt  # added light only fills what is missing up to white: burns out softly and leaves unlit areas the same
        x = alt + luft * (1 - np.exp(-(alt + 0.04) * e / np.maximum(luft, 1e-3)))  # 0.04 also brightens black surfaces
        aus[i] = np.where(e > 0, np.clip(x ** (1 / 2.2) * 255 + 0.5, 0, 255), f)
    return aus


def ton_uebernehmen(quelle, ziel):
    """Replaces nothing in the picture, only brings in the audio track from the source."""
    zwischen = Path(ziel).with_suffix(".ton.mp4")
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(ziel), "-i", str(quelle), "-map", "0:v", "-map", "1:a?", "-c", "copy", str(zwischen)], capture_output=True)
    if r.returncode == 0:
        zwischen.replace(ziel)
    else:
        zwischen.unlink(missing_ok=True)
