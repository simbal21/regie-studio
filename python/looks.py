"""Looks: own formulas, as 33-point .cube in looks/. A look is colour (LUT) plus base values of the effects.

Usage: .venv-video/bin/python python/looks.py        writes looks/<name>.cube anew
"""

from pathlib import Path

import numpy as np

ORT = Path(__file__).resolve().parent.parent / "looks"
N = 33
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)

# colour: kontrast (S around mid grey), schulter (soft highlights), schwarz/weiss (end points), satt, wb (white balance),
# schatten/lichter (colour cast), grau (black and white, channel weights), zwei (pull colours to two poles)
# effects: korn, halation, bloom, rand (light falloff), schaerfe
FARBE = dict(kontrast=0.0, schulter=0.0, schwarz=0.0, weiss=1.0, satt=1.0, wb=(1, 1, 1), schatten=(0, 0, 0), lichter=(0, 0, 0), grau=None, zwei=0.0, gamma=1.0)
EFFEKTE = dict(korn=0.25, halation=0.1, bloom=0.05, rand=0.12, schaerfe=0.0)
# What something like this would be shot with if the direction says nothing (words: linse.py)
MATERIAL = {"vergilbt": dict(linse="klassisch", material="super8"), "verblasst": dict(linse="klassisch", material="16mm"), "hart-entsaettigt": dict(material="16mm"), "schwarzweiss-hart": dict(linse="klassisch", material="16mm"), "schwarzweiss-weich": dict(material="35mm"),
            "neonnacht": dict(linse="anamorph"), "tuerkis-bernstein": dict(linse="anamorph", material="35mm"), "goldene-stunde": dict(material="35mm"), "pastell": dict(linse="klassisch", material="35mm")}

LOOKS = {
    "natuerlich": ("barely visible: soft highlights, a little grain. Default", dict(kontrast=0.08, schulter=0.12, schwarz=0.008, satt=0.97), {}),
    "goldene-stunde": ("warm, soft, low sun. Memory, romance", dict(kontrast=0.1, schulter=0.5, satt=1.05, wb=(1.07, 1.0, 0.88), lichter=(0.045, 0.015, -0.03), schatten=(0.012, 0, -0.008)), dict(halation=0.25, bloom=0.15)),
    "kuehler-morgen": ("clear and cool, sober. Departure, office, winter", dict(kontrast=0.06, schulter=0.3, schwarz=0.015, satt=0.86, wb=(0.93, 1.0, 1.08), schatten=(-0.008, 0.004, 0.022)), dict(halation=0.05)),
    "tuerkis-bernstein": ("warm skin against cool shadows. Cinema tension, action", dict(kontrast=0.22, schulter=0.45, satt=1.04, zwei=0.55, schatten=(-0.025, 0.008, 0.03), lichter=(0.03, 0.008, -0.025)), dict(rand=0.2)),
    "hart-entsaettigt": ("hard contrast, little colour. War, pressure, danger", dict(kontrast=0.45, schulter=0.2, satt=0.45, gamma=1.02), dict(korn=0.5, halation=0.05, schaerfe=0.45, rand=0.22)),
    "verblasst": ("lifted blacks, matte colours. Flashback, indie", dict(kontrast=-0.05, schulter=0.55, schwarz=0.075, weiss=0.95, satt=0.78, schatten=(0.0, 0.008, 0.015), lichter=(0.015, 0.008, -0.01)), dict(korn=0.4)),
    "vergilbt": ("old film stock: yellowish, soft, grainy. The past", dict(kontrast=0.04, schulter=0.6, schwarz=0.055, weiss=0.93, satt=0.66, wb=(1.08, 1.01, 0.82), schatten=(0.022, 0.006, -0.015)), dict(korn=0.6, halation=0.35, bloom=0.2, rand=0.3, schaerfe=0.0)),
    "leuchtend": ("rich and fresh. Advertising, summer, children", dict(kontrast=0.18, schulter=0.35, satt=1.25, gamma=0.96), dict(korn=0.1, halation=0.05, rand=0.06, schaerfe=0.35)),
    "pastell": ("bright, delicate, little contrast. Lightness, dream", dict(kontrast=-0.12, schulter=0.7, schwarz=0.06, satt=0.82, gamma=0.86, lichter=(0.012, 0.0, 0.012), schatten=(0.0, 0.01, 0.02)), dict(korn=0.15, bloom=0.4, halation=0.2, rand=0.0, schaerfe=0.0)),
    "blaue-nacht": ("dark and blue, warm lamps stay. Day for night", dict(kontrast=0.15, schulter=0.3, satt=0.72, gamma=1.35, wb=(0.82, 0.93, 1.14), schatten=(-0.01, 0.004, 0.035)), dict(korn=0.35, halation=0.3, bloom=0.2, rand=0.25)),
    "fahl-gruen": ("sickly greenish, muted. Unease, thriller", dict(kontrast=0.16, schulter=0.3, schwarz=0.012, satt=0.68, wb=(0.96, 1.035, 0.92), schatten=(-0.012, 0.018, 0.0)), dict(korn=0.35, rand=0.22)),
    "neonnacht": ("magenta and cyan, glowing lights. Big city at night", dict(kontrast=0.25, schulter=0.4, satt=1.18, gamma=1.08, schatten=(0.015, -0.012, 0.05), lichter=(0.035, -0.012, 0.025)), dict(halation=0.55, bloom=0.4, rand=0.2)),
    "schwarzweiss-weich": ("gentle grey, open shadows. Portrait, stillness", dict(kontrast=0.08, schulter=0.5, schwarz=0.025, grau=(0.3, 0.55, 0.15)), dict(korn=0.35, bloom=0.1)),
    "schwarzweiss-hart": ("deep black, harsh lights, coarse. Crime, reportage", dict(kontrast=0.5, schulter=0.15, grau=(0.45, 0.45, 0.1), gamma=1.04), dict(korn=0.65, halation=0.15, rand=0.28, schaerfe=0.4)),
}


def glatt(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hautgewicht(c):
    """0..1: how much a colour looks like skin (orange range, medium saturation, not too dark)."""
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    hi, lo = c.max(-1), c.min(-1)
    d = np.maximum(hi - lo, 1e-6)
    ton = np.where((r >= g) & (g >= b), 60 * (g - b) / d, np.where((r >= b) & (b > g), -60 * (b - g) / d, 180))
    s = d / np.maximum(hi, 1e-6)
    return glatt(-12, 8, ton) * (1 - glatt(35, 52, ton)) * glatt(0.1, 0.22, s) * (1 - glatt(0.68, 0.85, s)) * glatt(0.12, 0.3, hi)


def farbe(c, p, haut=0.6):
    """c (..., 3) in 0..1 -> same shape."""
    p = FARBE | p
    x = np.clip(c * np.array(p["wb"], np.float32), 0, 1) ** p["gamma"]
    y = (x @ LUMA)[..., None]
    if p["grau"]:
        x = y = (x @ np.array(p["grau"], np.float32))[..., None] * np.ones(3, np.float32)
        y = y[..., :1]
    if p["zwei"]:  # pull midtones towards orange or teal
        farbig = x - y
        pol = np.where(farbig[..., :1] >= farbig[..., 2:], np.array([0.62, -0.1, -0.78], np.float32), np.array([-0.62, 0.1, 0.55], np.float32))
        staerke = np.linalg.norm(farbig, axis=-1, keepdims=True) / np.linalg.norm(pol, axis=-1, keepdims=True)
        x = x + p["zwei"] * (pol * staerke - farbig)
    y = (x @ LUMA)[..., None]
    x = y + (x - y) * p["satt"]
    x = np.clip(x, 0, 1)
    k = p["kontrast"]  # S curve with fixed end points; negative flattens
    x = x + k * (x * x * (3 - 2 * x) - x)
    s = p["schulter"]  # highlights roll off softly from 0.7 instead of ending hard
    if s:
        ueber = np.maximum(x - 0.7, 0)
        x = x - s * ueber * ueber / 0.9
    y = np.clip(x @ LUMA, 0, 1)[..., None]
    x = x + np.array(p["schatten"], np.float32) * (1 - y) ** 2 * np.minimum(y * 8, 1) + np.array(p["lichter"], np.float32) * y ** 2
    x = p["schwarz"] + np.clip(x, 0, 1) * (p["weiss"] - p["schwarz"])
    if haut and not p["grau"]:  # brightness of the look, colourfulness of the skin closer to the original
        w = (haut * hautgewicht(c))[..., None]
        yx, yc = (x @ LUMA)[..., None], (c @ LUMA)[..., None]
        x = x * (1 - w) + (yx + (c - yc)) * w
    return np.clip(x, 0, 1).astype(np.float32)


def raster(n=N):
    """(n, n, n, 3), red runs fastest, as in .cube and Pillow."""
    a = np.linspace(0, 1, n, dtype=np.float32)
    b, g, r = np.meshgrid(a, a, a, indexing="ij")
    return np.stack([r, g, b], -1)


def tafel(name, haut=0.6):
    return farbe(raster(), LOOKS[name][1], haut)


def schreibe_cube(pfad, t, titel):
    n = t.shape[0]
    zeilen = [f'TITLE "{titel}"', f"LUT_3D_SIZE {n}"] + ["%.6f %.6f %.6f" % tuple(v) for v in t.reshape(-1, 3)]
    Path(pfad).write_text("\n".join(zeilen) + "\n")


def lies_cube(pfad):
    n, werte = None, []
    for z in Path(pfad).read_text().splitlines():
        z = z.strip()
        if z.startswith("LUT_3D_SIZE"):
            n = int(z.split()[1])
        elif z and (z[0].isdigit() or z[0] in "-."):
            werte.append([float(v) for v in z.split()])
    if not n or not 2 <= n <= 65 or len(werte) != n ** 3:
        raise ValueError(f"{pfad}: not a 3D LUT (.cube) with 2 to 65 points")
    return np.clip(np.array(werte, np.float32), 0, 1).reshape(n, n, n, 3)


def main():
    ORT.mkdir(exist_ok=True)
    for name in LOOKS:
        schreibe_cube(ORT / f"{name}.cube", tafel(name), name)
    print(f"{len(LOOKS)} LUTs in {ORT}")


if __name__ == "__main__":
    main()
