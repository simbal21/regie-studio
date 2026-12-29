"""What real footage is measured by: sharpness, motion blur, noise, tonal values, halos. No model, seconds per clip.

Usage: echtheit.py <video> [...] [--lauf folder] [--json]

Without --lauf the motion comes from the video itself. linse.py uses the same measures to add only what is missing.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

import fluss

LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def sonde(video):
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=width,height,r_frame_rate,nb_read_packets", "-of", "json", str(video)], check=True, capture_output=True, text=True).stdout)["streams"][0]
    z, n = s["r_frame_rate"].split("/")
    return s["width"], s["height"], int(z) / int(n), int(s["nb_read_packets"])


def bilder(video, b, h):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    try:
        while len(roh := p.stdout.read(b * h * 3)) == b * h * 3:
            yield np.frombuffer(roh, np.uint8).reshape(h, b, 3)
    finally:
        p.kill()
        p.stdout.close()
        p.wait()


def hol(a, x, y):
    """Bilinear at any positions, edge repeated. a (h, w) or (h, w, k)."""
    h, b = a.shape[:2]
    x, y = np.clip(x, 0, b - 1.001), np.clip(y, 0, h - 1.001)
    i, j = x.astype(np.int32), y.astype(np.int32)
    f, g = (x - i).astype(np.float32), (y - j).astype(np.float32)
    if a.ndim == 3:
        f, g = f[..., None], g[..., None]
    return (a[j, i] * (1 - f) + a[j, i + 1] * f) * (1 - g) + (a[j + 1, i] * (1 - f) + a[j + 1, i + 1] * f) * g


def breiten(y, px, py, rx, ry, weit=28):
    """Width of edges in pixels along (rx, ry): height of the rise divided by its largest slope. A hard edge has about 1."""
    t = np.arange(-weit, weit + 1, dtype=np.float32)
    p = hol(y, px[:, None] + rx[:, None] * t, py[:, None] + ry[:, None] * t)
    d = np.diff(p, axis=1)
    m = weit  # slope between centre and neighbour
    richtung = np.sign(d[:, m - 1] + d[:, m])
    d = d * richtung[:, None]
    gleich = d > 0.25 * np.maximum(d[:, m - 2 : m + 2].max(1), 0.3)[:, None] * 0.2
    rechts = np.cumprod(gleich[:, m:], 1)
    links = np.cumprod(gleich[:, m - 1 :: -1], 1)
    hub = (d[:, m:] * rechts).sum(1) + (d[:, m - 1 :: -1] * links).sum(1)
    spitze = np.maximum((d[:, m:] * rechts).max(1), (d[:, m - 1 :: -1] * links).max(1))
    return hub / np.maximum(spitze, 1e-3), hub


def kanten(y, zufall, anzahl=4000, schwelle=3.0):
    """Random points on the ridges of the gradient: position and direction across the edge."""
    gy, gx = np.gradient(y)
    g = np.hypot(gx, gy)
    g[:3] = g[-3:] = 0
    g[:, :3] = g[:, -3:] = 0
    ix, iy = np.rint(gx / np.maximum(g, 1e-6)).astype(int), np.rint(gy / np.maximum(g, 1e-6)).astype(int)
    j, i = np.nonzero(g > schwelle)
    if len(j) > 40000:
        w = zufall.choice(len(j), 40000, replace=False)
        j, i = j[w], i[w]
    kamm = (g[j, i] >= g[j + iy[j, i], i + ix[j, i]]) & (g[j, i] >= g[j - iy[j, i], i - ix[j, i]])
    j, i = j[kamm], i[kamm]
    if len(j) > anzahl:
        w = zufall.choice(len(j), anzahl, replace=False)
        j, i = j[w], i[w]
    return i.astype(np.float32), j.astype(np.float32), gx[j, i] / g[j, i], gy[j, i] / g[j, i]


def weich(a, r):
    """Mean over the square 2r+1, edge repeated."""
    for achse in (0, 1):
        n = a.shape[achse]
        s = np.cumsum(np.pad(a, [(r + 1, r) if i == achse else (0, 0) for i in range(2)], "edge"), achse, dtype=np.float64)
        a = (np.take(s, range(2 * r + 1, n + 2 * r + 1), achse) - np.take(s, range(n), achse)) / (2 * r + 1)
    return a.astype(np.float32)


def rauschen(y, davor):
    """Per tile without texture: (brightness, spread of the finest variation). Stills have no noise, check first whether it changes."""
    h, b = (x // 16 * 16 for x in y.shape)
    lap = (y[1:-1, 1:-1] * 4 - 2 * (y[:-2, 1:-1] + y[2:, 1:-1] + y[1:-1, :-2] + y[1:-1, 2:]) + y[:-2, :-2] + y[2:, 2:] + y[:-2, 2:] + y[2:, :-2]) / 6
    lap = np.pad(lap, 1)
    k = lambda a: a[:h, :b].reshape(h // 16, 16, b // 16, 16).transpose(0, 2, 1, 3).reshape(-1, 256)
    grob = k(y)
    zeichnung = grob.reshape(-1, 4, 4, 4, 4).mean((2, 4)).reshape(len(grob), -1).std(1)
    sigma = 1.4826 * np.median(np.abs(k(lap)), 1)
    neu = 1.4826 * np.median(np.abs(k(y - davor)), 1) / 2**0.5 if davor is not None else sigma * np.nan
    ruhig = zeichnung <= np.quantile(zeichnung, 0.15)
    return grob.mean(1)[ruhig], sigma[ruhig], neu[ruhig]


def spektrum(y):
    """Power per octave at frame width 1: from 1/4 of the Nyquist frequency to Nyquist."""
    n = min(y.shape)
    q = y[(y.shape[0] - n) // 2 :, (y.shape[1] - n) // 2 :][:n, :n]
    f = np.abs(np.fft.rfft2((q - q.mean()) * np.outer(np.hanning(n), np.hanning(n)))) ** 2
    r = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n)[None])
    return [float(f[(r >= a) & (r < z)].mean()) for a, z in ((0.03, 0.06), (0.06, 0.12), (0.12, 0.25), (0.25, 0.5))]


def miss(video, lauf=None, jedes=6):
    """All measures of a clip. Lengths apply to 1152 pixels of width."""
    b, h, fps, n = sonde(video)
    zufall, je = np.random.default_rng(1), b / 1152
    motor = fluss.engine(lauf) if lauf else None
    wege = fluss.je_bild(video, b, h, n)
    ruhig, bewegt, rau, ton, spek = [], [], [], [], []
    davor = None
    for i, f in enumerate(bilder(video, b, h)):
        v = next(wege, None)
        x = f.astype(np.float32)
        y = x @ LUMA
        if i % jedes == 0:
            if motor is not None and len(motor) == n:
                v = motor[i]
            px, py, rx, ry = kanten(y, zufall)
            if len(px) > 100:
                w, hub = breiten(y, px, py, rx, ry)
                if v is None:
                    v = np.zeros((2, 2, 2), np.float32)
                q = hol(v, px / b * v.shape[1] - 0.5, py / h * v.shape[0] - 0.5) * b
                tempo, laengs = np.hypot(*q.T), np.abs(q[:, 0] * rx + q[:, 1] * ry)
                gut = hub > 12
                steht = gut & (laengs < 1.5 * je)
                ruhig.append(np.stack([w[steht] / je, px[steht] / b, py[steht] / h], 1))
                laeuft = gut & (tempo > 3 * je) & (laengs > 0.9 * tempo)
                bewegt.append(np.stack([tempo[laeuft] / je, w[laeuft] / je], 1))
            rau.append(np.stack(rauschen(y, davor), 1))
            klein = y[: h // 8 * 8, : b // 8 * 8].reshape(h // 8, 8, b // 8, 8).mean((1, 3))
            fein, grob = klein - weich(klein, 4), klein - weich(klein, 24)
            c = x.max(2) - x.min(2)
            ton.append([*np.percentile(y, [0.5, 5, 25, 50, 75, 95, 99.5]), (y > 250).mean() * 100, fein.std() / max(1, klein.std()), np.median(np.abs(fein)) / max(1, np.median(np.abs(grob))), (c / np.maximum(x.max(2), 8)).mean()])
            spek.append(spektrum(y))
        davor = y
    r, z, s, t = np.concatenate(ruhig) if ruhig else np.zeros((0, 3)), np.concatenate(bewegt) if bewegt else np.zeros((0, 2)), np.concatenate(rau), np.mean(ton, 0)
    aus = {"video": str(video), "groesse": [b, h], "fps": fps, "bilder": n}
    if len(r) > 200:
        mitte = np.hypot(r[:, 1] - 0.5, (r[:, 2] - 0.5) * h / b)
        aus["kante_px"] = [round(float(q), 2) for q in np.percentile(r[:, 0], [10, 50, 90])]
        aus["kante_rand_zu_mitte"] = round(float(np.median(r[mitte > 0.42, 0]) / np.median(r[mitte < 0.25, 0])), 2) if (mitte > 0.42).sum() > 50 and (mitte < 0.25).sum() > 50 else None
    if len(z) > 200:  # shutter: how much of the path is in the picture as blur
        grund = float(np.median(r[:, 0])) if len(r) > 200 else 2.0
        stufen = []
        for a, e in ((3, 8), (8, 16), (16, 32), (32, 80)):
            q = z[(z[:, 0] >= a) & (z[:, 0] < e)]
            if len(q) > 80:
                w = float(np.median(q[:, 1]))
                stufen.append([round(float(np.median(q[:, 0])), 1), round(w, 2), round(360 * max(0, w * w - grund * grund) ** 0.5 / float(np.median(q[:, 0])))])
        aus["bewegung"] = stufen  # [path px per frame, width px, equals shutter in degrees]
    aus["rauschen"] = [[a, round(float(np.median(s[(s[:, 0] >= a) & (s[:, 0] < e), 1])), 2), round(float(np.nanmedian(s[(s[:, 0] >= a) & (s[:, 0] < e), 2])), 2)] for a, e in ((0, 24), (24, 64), (64, 128), (128, 200), (200, 256)) if ((s[:, 0] >= a) & (s[:, 0] < e)).sum() > 30]
    aus["ton"] = dict(zip(("p0.5", "p5", "p25", "p50", "p75", "p95", "p99.5", "weiss_prozent", "oertlicher_kontrast", "oertlich_zu_grob", "farbigkeit"), (round(float(q), 3) for q in t)))
    sp = np.log10(np.mean(spek, 0))
    aus["spektrum_je_oktave"] = [round(float(q), 2) for q in np.diff(sp)]
    return aus


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", nargs="+", type=Path)
    a.add_argument("--lauf")
    a.add_argument("--json", action="store_true")
    a = a.parse_args()
    for v in a.video:
        m = miss(v, a.lauf)
        print(json.dumps(m, ensure_ascii=False) if a.json else "\n".join(f"{k:22} {w}" for k, w in m.items()) + "\n")


if __name__ == "__main__":
    main()
