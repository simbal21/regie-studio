"""Tracking crop per figure: compute large where a person is small in the frame, and blend it back softly.

A face of 50 pixels has not even three cells in the video model and falls apart. In the crop it has several times that.
"""

import numpy as np

import kern


def _glatt(x, breite):
    """Gaussian over time, edges held."""
    r = max(1, int(3 * breite))
    g = np.exp(-(np.arange(-r, r + 1) ** 2) / (2 * breite**2))
    return np.convolve(np.pad(x, r, "edge"), g / g.sum(), "valid")


def bahn(maske, verhaeltnis=1.0, luft=1.35, mindest=160):
    """Window per frame (x, y, w, h) around a figure, steadily guided. maske: (n, h, w). None if it is seen too rarely."""
    n, H, B = maske.shape
    da, kasten = np.zeros(n, bool), np.zeros((n, 4))
    for i, m in enumerate(maske):
        y, x = np.where(m.any(1))[0], np.where(m.any(0))[0]
        if m.sum() > 60:
            da[i], kasten[i] = True, (x[0], y[0], x[-1] + 1, y[-1] + 1)
    if da.sum() < max(3, n // 8):
        return None
    t = np.arange(n)
    x0, y0, x1, y1 = (np.interp(t, t[da], kasten[da, k]) for k in range(4))
    hoehe = np.maximum(np.maximum(y1 - y0, (x1 - x0) / verhaeltnis) * luft, mindest)
    r = 3  # first the largest of the neighbourhood, then smooth: that way no arm sticks out
    hoehe = _glatt(np.array([hoehe[max(0, i - r) : i + r + 1].max() for i in t]), 3)
    hoehe = np.minimum(hoehe, min(H, B / verhaeltnis))
    mx, my, b = _glatt((x0 + x1) / 2, 1.5), _glatt((y0 + y1) / 2, 1.5), hoehe * verhaeltnis
    return np.stack([np.clip(mx - b / 2, 0, B - b), np.clip(my - hoehe / 2, 0, H - hoehe), b, hoehe], 1)


def kopf(gelenke, H, B, weite=5.0):
    """Window around head and shoulders from the engine's joints, plus the mask (n, H, W) to blend back in. gelenke: one object from gelenke.json."""
    nr = {k: i for i, k in enumerate(gelenke["namen"])}
    p = np.array([[g[:3] for g in b] for b in gelenke["bilder"]], np.float64) * (B, H, 1)
    ab = lambda a, b: np.hypot(*(p[:, nr[a], :2] - p[:, nr[b], :2]).T)
    huefte = (p[:, nr["huefte_l"], :2] + p[:, nr["huefte_r"], :2]) / 2
    mass = np.max([ab("nase", "hals"), 0.7 * ab("schulter_l", "schulter_r"), 0.42 * np.hypot(*(p[:, nr["hals"], :2] - huefte).T)], 0)  # head size, also when it tilts
    da = (p[:, nr["nase"], 2] > 0) & (mass < H)
    if da.sum() < max(3, len(p) // 8):
        return None
    t = np.arange(len(p))
    mass, x, y = (np.interp(t, t[da], w[da]) for w in (mass, p[:, nr["nase"], 0], p[:, nr["nase"], 1]))
    seite = np.minimum(_glatt(mass * weite, 3), min(H, B))
    x, y = _glatt(x, 1), _glatt(y, 1)
    f = np.stack([np.clip(x - seite / 2, 0, B - seite), np.clip(y - seite * 0.45, 0, H - seite), seite, seite], 1)
    yy, xx = np.mgrid[:H, :B]
    return f, np.stack([(np.hypot(xx - x[i], yy - y[i]) < 1.7 * mass[i]) & da[i] for i in t])


def heraus(bilder, fenster, groesse):
    """Cuts out the window per frame and resizes it to groesse (width, height)."""
    from PIL import Image

    art = Image.Resampling.LANCZOS if bilder.ndim == 4 else Image.Resampling.BILINEAR
    return np.stack([np.asarray(Image.fromarray(f).resize(groesse, art, box=(x, y, x + b, y + h))) for f, (x, y, b, h) in zip(bilder, fenster, strict=True)])


def _saum(laenge, von, weite, anteil=0.1):
    """1 inside the window, softly to 0 towards its edge. At the frame border it stays 1."""
    p, breit = np.arange(laenge) + 0.5, weite * anteil
    links = np.clip((p - von - 1) / breit, 0, 1) if von > 1 else (p > von).astype(float)
    rechts = np.clip((von + weite - 1 - p) / breit, 0, 1) if von + weite < laenge - 1 else (p < von + weite).astype(float)
    return links * rechts


def hinein(bilder, teil, fenster, maske, weich=6, rand=10):
    """Blends the computed crop back, only on the figure and with a soft edge. maske: (n, h, w) at frame size."""
    from PIL import Image, ImageFilter

    aus, (_, H, B) = bilder.copy(), maske.shape
    frei = kern.weite(maske, rand)
    for i, (x, y, b, h) in enumerate(fenster):
        if not maske[i].any():
            continue
        t = Image.fromarray(teil[i])
        lage = (t.width / b, 0, -x * t.width / b, 0, t.height / h, -y * t.height / h)
        if t.width > b:  # smooth first when downscaling, else it flickers
            t = t.resize((max(1, round(b)), max(1, round(h))), Image.Resampling.LANCZOS)
            lage = (t.width / b, 0, -x * t.width / b, 0, t.height / h, -y * t.height / h)
        bild = np.asarray(t.transform((B, H), Image.Transform.AFFINE, lage, Image.Resampling.BICUBIC), np.float32)
        g = np.asarray(Image.fromarray((frei[i] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(weich)), np.float32) / 255
        g = (g * _saum(H, y, h)[:, None] * _saum(B, x, b)[None])[..., None]
        aus[i] = np.rint(aus[i] * (1 - g) + bild * g).astype(np.uint8)
    return aus
