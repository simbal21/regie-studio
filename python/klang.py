"""Build sounds, measure them and place them at the time of an event. Only numpy and scipy, no model.

Measured are the onset (when a sound audibly starts) and loudness (BS.1770, K-weighted). Built are bang, debris, steps,
knocks, cloth, wind, murmur and room tone from noise, oscillation and seeded randomness. All sounds are arrays of shape (samples, channels)
at 48 kHz. A whole audio track for a film: Spur, its times are read by finde() from toene.json (film toene).
"""

import json
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import minimum_filter1d

RATE = 48000
FILM_LUFS = -16  # default of "lautheit" in the film


def db(x):
    return 20 * np.log10(np.maximum(np.abs(x), 1e-12))


# --- measure ---------------------------------------------------------------

def anschlag(ton, fenster=0.002):
    """Two times in seconds: from when the sound audibly starts and from when it is really loud (10 dB below the peak).

    The loud point belongs on the picture. With a hard bang the two coincide, with a soft run-up they do not.

    The start is searched backwards from the loud point, to 30 dB below the peak. If it is noisier before that,
    12 dB above that noise count.
    """
    x = ton.mean(1) if ton.ndim > 1 else ton
    n = int(fenster * RATE)
    pegel = db(np.sqrt(np.convolve(x**2, np.ones(n) / n, "same")))
    spitze = pegel.max()
    grenze = max(spitze - 30, min(np.percentile(pegel, 5) + 12, spitze - 12))
    laut = int(np.argmax(pegel > spitze - 10))
    leise = np.flatnonzero(pegel[:laut] <= grenze)
    return (leise[-1] + 1 if len(leise) else 0) / RATE, laut / RATE


def gipfel(ton):
    """Second around which a swelling sound is loudest: pass-by, hiss, gust. anschlag() would only find the moment from which it is loud enough, which is up to 2 s earlier.

    The middle of the loudest spot, not the loudest frame: noise varies by itself. With two loud spots only the louder one counts.
    """
    x = ton.mean(1) if ton.ndim > 1 else ton
    kraft = signal.fftconvolve(x**2, np.hanning(int(0.3 * RATE)), "same")
    i = int(kraft.argmax())
    if kraft[i] <= 0:
        return 0.0
    leise = np.r_[-1, np.flatnonzero(kraft <= kraft[i] / 2), len(x)]
    j = int(np.searchsorted(leise, i))
    stelle = np.arange(leise[j - 1] + 1, leise[j])
    return float(np.average(stelle, weights=kraft[stelle])) / RATE


def k_filter(ton):
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1, -1.99004745483398, 0.99007225036621]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, ton, axis=0), axis=0)


def _bloecke(ton):
    p = np.cumsum(np.vstack([np.zeros((1, ton.shape[1])), k_filter(ton) ** 2]), axis=0)
    lang, schritt = int(0.4 * RATE), int(0.1 * RATE)
    los = np.arange(0, max(len(ton) - lang, 0) + 1, schritt)
    return ((p[np.minimum(los + lang, len(ton))] - p[los]) / lang).sum(1)


def lautheit(ton):
    """Loudness over the whole sound in LUFS, with both gates of the standard."""
    z = _bloecke(ton)
    lufs = lambda v: -0.691 + 10 * np.log10(np.maximum(v, 1e-15))
    laut = z[lufs(z) > -70]
    if not len(laut):
        return -np.inf
    return float(lufs(laut[lufs(laut) > lufs(laut.mean()) - 10].mean()))


def lautheit_spitze(ton):
    """Loudest 0.4 seconds in LUFS."""
    return float(-0.691 + 10 * np.log10(max(_bloecke(ton).max(), 1e-15)))


def stoss_db(ton):
    """Loudest 60 ms, K-weighted: that is how loud a short sound seems. Mono counts as from the centre."""
    x = np.stack([ton, ton], 1) if ton.ndim == 1 else np.repeat(ton, 2, 1) if ton.shape[1] == 1 else ton
    n = int(0.06 * RATE)
    kraft = (k_filter(np.pad(x, ((n, n), (0, 0)))) ** 2).sum(1)
    return float(10 * np.log10(signal.fftconvolve(kraft, np.ones(n) / n, "valid").max() + 1e-12) - 0.691)


def wahre_spitze(ton):
    return float(db(signal.resample_poly(ton, 4, 1, axis=0)).max())


# --- place ---------------------------------------------------------------

def blende(ton, ein=0.0, aus=0.0):
    ton = ton.copy()
    e, a = (min(int(x * RATE), len(ton)) for x in (ein, aus))
    if e:
        ton[:e] *= np.sin(np.linspace(0, np.pi / 2, e))[:, None] ** 2
    if a:
        ton[-a:] *= np.cos(np.linspace(0, np.pi / 2, a))[:, None] ** 2
    return ton


def setze(spur, ton, zeit):
    """Puts the sound into the track so that its first sample is at zeit. What lies outside is dropped."""
    i = round(zeit * RATE)
    a, b = max(i, 0), min(i + len(ton), len(spur))
    if b > a:
        spur[a:b] += ton[a - i : b - i]


def seite(mono, grad, breite=60):
    """A sound from a direction: 0 degrees centre, positive right. Equal power, at ±breite fully outside."""
    w = (np.clip(grad / breite, -1, 1) + 1) * np.pi / 4
    return np.stack([mono * np.cos(w), mono * np.sin(w)], 1) * np.sqrt(2)


def hof(mono, seed, dauer=1.1, unter_db=-12, nachhall=0.28):
    """Open yard: a few early reflections from walls, then a quiet reverb that grows darker. Stereo, the reverb share only. nachhall: decay time in s, small in a room, large in a hall.

    The reverb is always the same distance below the sound itself, else every source would sound mostly of this yard.
    """
    z = np.random.default_rng(seed)
    n = int(dauer * RATE)
    t = np.arange(n) / RATE
    aus = []
    for _ in range(2):
        h = np.zeros(n)
        for ms in (23, 41, 58, 87, 132):
            h[int((ms + z.uniform(-4, 4)) * RATE / 1000)] += z.choice([-1, 1]) * 0.6 * np.exp(-ms / 90)
        tief = signal.sosfilt(signal.butter(2, 900, "low", fs=RATE, output="sos"), z.standard_normal(n)) * np.exp(-t / nachhall)
        hoch = signal.sosfilt(signal.butter(2, (900, 5000), "band", fs=RATE, output="sos"), z.standard_normal(n)) * np.exp(-t / (0.46 * nachhall))
        h += 0.012 * (1 - np.exp(-t / 0.02)) * (tief * 2 + hoch)
        aus.append(signal.fftconvolve(mono, h)[: len(mono) + n])
    hall = np.stack(aus, 1)
    staerke = lambda x: np.sqrt((k_filter(x) ** 2).sum() / x.shape[1])
    return hall * 10 ** (unter_db / 20) * staerke(mono[:, None]) / (staerke(hall) + 1e-12)


def begrenze(ton, grenze_db=-1.5, vor=0.003, nach=0.06):
    """Look-ahead limiter: lowers only where the peak would be above the limit, instead of clipping it."""
    g = 10 ** (grenze_db / 20)
    hoch = np.abs(signal.resample_poly(ton, 4, 1, axis=0)).max(1)
    spitze = hoch[: len(hoch) // 4 * 4].reshape(-1, 4).max(1)
    soll = np.minimum(1, g / np.maximum(spitze, 1e-9))
    v, n = int(vor * RATE), np.exp(-1 / (nach * RATE))
    soll = minimum_filter1d(soll, 2 * v + 1)
    halt, s = np.empty_like(soll), 1.0
    for i, w in enumerate(soll):
        s = min(w, 1 - (1 - s) * n)  # quieter at once, slowly back
        halt[i] = s
    glatt = np.convolve(np.pad(halt, (v, v), "edge"), np.hanning(2 * v + 1) / np.hanning(2 * v + 1).sum(), "valid")
    return ton * np.minimum(glatt, 1)[:, None]


# --- build ----------------------------------------------------------------

def _band(z, n, von, bis, ordnung=2):
    x = z.standard_normal(n)
    if von:
        x = signal.sosfilt(signal.butter(ordnung, von, "high", fs=RATE, output="sos"), x)
    if bis:
        x = signal.sosfilt(signal.butter(ordnung, bis, "low", fs=RATE, output="sos"), x)
    return x / (np.std(x) + 1e-12)


def _langsam(z, n, hertz):
    """Irregular ups and downs around 0, spread 1."""
    k = max(int(n / RATE * hertz * 4) + 8, 8)
    s = signal.sosfiltfilt(signal.butter(2, 0.25, "low", output="sos"), z.standard_normal(k + 16))[8:-8]
    x = np.interp(np.linspace(0, len(s) - 1, n), np.arange(len(s)), s)
    return (x - x.mean()) / (x.std() + 1e-12)


def baue_knall(seed, dauer=4.0):
    """Explosion: pressure thud, noise in bands (bright fades fast, dark slowly), rolling tail, briefly clattering sheet metal."""
    z = np.random.default_rng(1000 + seed)
    n = int(dauer * RATE)
    t = np.arange(n) / RATE
    x = np.zeros(n)
    # pressure wave after Friedlander: steep rise, short overpressure, longer underpressure
    td = z.uniform(0.006, 0.011)
    x += 3.2 * (1 - t / td) * np.exp(-1.1 * t / td)
    # (from, to, level, fast decay, slow decay, share slow)
    # level and decay matched against four real recordings (FSD50K 251759, 162265, 182797, 268556)
    baender = [(24, 70, 0.95, 0.15, 0.80, 0.40), (60, 160, 1.45, 0.13, 0.62, 0.40), (150, 400, 1.35, 0.11, 0.48, 0.30), (380, 1000, 1.05, 0.10, 0.40, 0.22), (950, 2500, 0.80, 0.095, 0.30, 0.16), (2400, 6000, 0.52, 0.080, 0.22, 0.09), (5500, 14000, 0.30, 0.055, 0.14, 0.05)]
    for von, bis, pegel, schnell, lang, rest in baender:
        s, l = schnell * z.uniform(0.8, 1.25), lang * z.uniform(0.85, 1.2)
        huelle = (1 - np.exp(-t / 0.0008)) * ((1 - rest) * np.exp(-t / s) + rest * np.exp(-t / l))
        rollen = np.exp(0.45 * _langsam(z, n, 9) * np.minimum(t / 0.15, 1))
        x += pegel * _band(z, n, von, bis) * huelle * rollen
    # second, duller surge of the fire
    for _ in range(z.integers(2, 4)):
        t0, b = z.uniform(0.07, 0.55), z.uniform(0.05, 0.14)
        x += z.uniform(0.25, 0.5) * np.exp(-t0) * _band(z, n, 35, 420) * np.exp(-0.5 * ((t - t0) / b) ** 2)
    # sheet metal of the barrel: damped, inharmonic vibrations
    for f in np.sort(z.uniform(140, 2600, 14)):
        x += 0.09 * z.uniform(0.3, 1) * np.sin(2 * np.pi * f * t + z.uniform(0, 6.28)) * np.exp(-t / z.uniform(0.04, 0.22)) * np.minimum(t / 0.002, 1)
    x = np.tanh(0.9 * x) / 0.9  # overdriving of the air and the microphone, keeps the impact dense
    x = signal.sosfilt(signal.butter(2, 24, "high", fs=RATE, output="sos"), x)
    return blende(np.concatenate([np.zeros(int(0.02 * RATE)), x])[:, None], aus=0.6)


def _stein(z, groesse):
    n = int(0.12 * RATE)
    t = np.arange(n) / RATE
    f0 = 900 / groesse
    x = _band(z, n, f0 * 0.6, min(f0 * 7, 16000), 1) * np.exp(-t / (0.004 + 0.008 * groesse))
    for m in (1, 1.83, 2.71, 3.9):
        x += 0.8 * np.sin(2 * np.pi * f0 * m * z.uniform(0.93, 1.07) * t + z.uniform(0, 6)) * np.exp(-t / (0.012 * groesse / m**0.5))
    return x * np.minimum(t / 0.0003, 1)


def _blech(z, groesse):
    n = int(0.5 * RATE)
    t = np.arange(n) / RATE
    f0 = 620 / groesse
    x = 0.7 * _band(z, n, 1500, 12000, 1) * np.exp(-t / 0.004)
    for m in np.cumprod(z.uniform(1.12, 1.5, 9)):
        x += z.uniform(0.2, 0.7) * np.sin(2 * np.pi * f0 * m * t + z.uniform(0, 6)) * np.exp(-t / (z.uniform(0.03, 0.14) * groesse))
    return x * np.minimum(t / 0.0003, 1)


def faelle(seed, dauer=1.9, stueck=34):
    """When debris hits the ground: dense at first, then rarer, each piece bounces a few more times, smaller. List (second, strength, which piece)."""
    z = np.random.default_rng(2000 + seed)
    los = np.sort(np.concatenate([[0.0], np.minimum(z.gamma(1.5, 0.30, stueck), dauer * 0.93)]))
    aus = []
    for i, t in enumerate(los):
        staerke, pause = (z.lognormal(-0.9, 0.7) if i else 0.8), z.uniform(0.05, 0.16)
        while staerke > 0.04 and t < dauer:
            aus.append((float(t), float(min(staerke, 1.6)), i))
            t += pause * z.uniform(0.8, 1.2)
            pause, staerke = pause * z.uniform(0.55, 0.8), staerke * z.uniform(0.25, 0.55)
    return aus


def baue_truemmer(seed, dauer=2.6):
    z = np.random.default_rng(3000 + seed)
    x = np.zeros((int(dauer * RATE), 1))
    art = {}
    for t, staerke, i in faelle(seed):
        if i not in art:
            art[i] = (_blech if z.random() < 0.22 else _stein, float(np.clip(z.lognormal(-0.35, 0.45), 0.3, 1.8)))
        bau, groesse = art[i]
        k = bau(z, groesse)
        setze(x, (staerke * groesse**0.7 * k / (np.abs(k).max() + 1e-9))[:, None], t + 0.01)
    n = len(x)
    t = np.arange(n) / RATE
    x[:, 0] += 0.030 * _band(z, n, 1200, 7000) * np.exp(-0.5 * ((t - 0.35) / 0.35) ** 2)  # fine gravel coming down
    return blende(x, aus=0.3)


def baue_grund(seed, dauer=4.0):
    """Quiet yard in the evening: light wind with gusts, very distant traffic. Two independent sides with a common share."""
    z = np.random.default_rng(4000 + seed)
    n = int(dauer * RATE)
    gemein = [z.standard_normal(n) for _ in range(2)]
    boe = np.exp(0.35 * _langsam(z, n, 0.5))
    seiten = []
    for _ in range(2):
        w = 0.6 * gemein[0] + 0.8 * z.standard_normal(n)
        wind = signal.sosfilt(signal.butter(1, (110, 520), "band", fs=RATE, output="sos"), w)
        laub = signal.sosfilt(signal.butter(1, (1800, 6500), "band", fs=RATE, output="sos"), 0.3 * gemein[1] + 0.95 * z.standard_normal(n))
        fern = signal.sosfilt(signal.butter(2, (45, 170), "band", fs=RATE, output="sos"), 0.8 * gemein[1] + 0.6 * z.standard_normal(n))
        seiten.append(wind / wind.std() * boe + 0.10 * laub / laub.std() * boe**2 * np.exp(0.25 * _langsam(z, n, 5)) + 0.9 * fern / fern.std())
    return np.stack(seiten, 1) * 0.05


def baue_zimmer(seed, dauer, brummen=0.3):
    """Quiet room: dull air, plus fridge or ventilation. brummen: 0 to 1."""
    z, n = np.random.default_rng(7000 + seed), int(dauer * RATE)
    t = np.arange(n) / RATE
    netz = sum(a * np.sin(2 * np.pi * f * t + f) for f, a in ((100, 1), (150, 0.35), (200, 0.4), (300, 0.12))) * (1 + 0.1 * _langsam(z, n, 0.4))
    return 0.012 * (np.stack([_band(z, n, 60, 420, 1) + 0.12 * _band(z, n, 1000, 5000, 1) for _ in range(2)], 1) + brummen * netz[:, None])


def _auf(x, pegel):
    """Brings a short sound to a level, measured as the ear rates it."""
    return x * 10 ** ((pegel - stoss_db(x)) / 20)


def _stoss(z, von, bis, an, ab, dauer=0.3):
    """Noise in a band that is there within an seconds and fades within ab seconds."""
    n = int(dauer * RATE)
    t = np.arange(n) / RATE
    return _band(z, n, von, bis) * (1 - np.exp(-t / an)) * np.exp(-t / ab)


# per ground heel, body, scatter: (level, from Hz, to Hz, rise s, decay s)
BOEDEN = {
    "stein": [(0.9, 300, 2300, 0.0007, 0.016), (0.7, 60, 180, 0.002, 0.035)],
    "nass": [(0.9, 300, 2300, 0.0007, 0.016), (0.7, 60, 180, 0.002, 0.035), (0.22, 3500, 9000, 0.006, 0.045)],
    "holz": [(0.8, 200, 1300, 0.001, 0.02), (1.1, 80, 260, 0.002, 0.07)],
    "kies": [(0.4, 300, 1800, 0.002, 0.02), (0.5, 60, 180, 0.002, 0.03), (0.6, 1500, 9000, 0.008, 0.06)],
    "weich": [(0.25, 150, 900, 0.004, 0.03), (0.7, 50, 160, 0.003, 0.045), (0.16, 2500, 8000, 0.015, 0.06)],
}
STOFFE = ("tuch", "holz", "metall", "stein", "weich")


def baue_schritt(z, boden="stein"):
    """One step. z: random generator, so none sounds like another. boden: see BOEDEN, weich = grass, carpet, snow."""
    return _auf(sum(p * z.uniform(0.85, 1.15) * _stoss(z, von, bis, an, ab, 0.25) for p, von, bis, an, ab in BOEDEN[boden]), (-25 if boden == "weich" else -22) + z.uniform(-1.5, 1.5))


def baue_tuch(z):
    """A cloth, a tarp, a jacket flapping in the wind: dull thud with some rattling."""
    return _auf(_stoss(z, 60, 420, 0.006, 0.07) + 0.45 * _stoss(z, 500, 2600, 0.003, 0.03), -17)


def baue_stoss(z, stoff="holz", groesse=1.0):
    """Something bumps or falls. groesse: 1 like a crate, 0.3 like a cup, 2 like a cupboard: bigger sounds deeper, longer and a bit louder."""
    n = int(0.4 * RATE)
    t = np.arange(n) / RATE
    if stoff == "metall":
        x = _blech(z, groesse)
    elif stoff == "stein":
        x = _stein(z, groesse)
    elif stoff == "tuch":  # fabric on thin struts: umbrella, tent
        streben = sum(z.uniform(0.3, 1) * np.sin(2 * np.pi * f * t) * np.exp(-t / z.uniform(0.012, 0.04)) for f in z.uniform(1500, 4800, 6))
        x = _stoss(z, 110, 620, 0.002, 0.045, 0.4) + 0.35 * _stoss(z, 900, 3800, 0.001, 0.02, 0.4) + 0.22 * streben
    elif stoff == "weich":
        x = _stoss(z, 45, 260 / groesse**0.5, 0.004, 0.06 * groesse**0.5)
    elif stoff == "holz":
        x = 0.6 * _stoss(z, 250 / groesse, 3000, 0.0006, 0.012, 0.4)
        for f in 190 / groesse * np.cumprod(z.uniform(1.2, 1.7, 5)):  # natural vibrations of the board, strongly damped
            x += z.uniform(0.3, 0.8) * np.sin(2 * np.pi * f * t + z.uniform(0, 6)) * np.exp(-t / (z.uniform(0.02, 0.05) * groesse**0.5)) * np.minimum(t / 0.0006, 1)
    else:
        raise ValueError(f"stoff: {', '.join(STOFFE)}")
    return _auf(x, -14 + 4 * np.log10(groesse))


def baue_wind(seed, dauer, verlauf=1.0):
    """Wind, stereo. verlauf: strength as a number or [(second, strength), …], that way a gust swells and fades. 1 = strong gust, 0.1 = breeze."""
    z, n = np.random.default_rng(5000 + seed), int(dauer * RATE)
    punkte = verlauf if isinstance(verlauf, list) else [(0, verlauf)]
    stark = np.interp(np.arange(n) / RATE, *zip(*punkte))
    return np.stack([0.085 * stark * _band(z, n, 160, 950, 1) * np.exp(0.3 * _langsam(z, n, 3)) + 0.012 * stark * _band(z, n, 2800, 9000, 1) * np.exp(0.5 * _langsam(z, n, 6)) for _ in range(2)], 1)


def baue_gemurmel(seed, dauer, zahl=12):
    """Distant murmur, stereo: voices without words, syllables at about 4 per second, dull through distance."""
    z, n = np.random.default_rng(6000 + seed), int(dauer * RATE)
    aus = np.zeros((n, 2))
    for _ in range(zahl):
        ton = z.uniform(95, 230) * np.exp(0.10 * _langsam(z, n, 1.6))
        quelle = 2 * ((np.cumsum(ton) / RATE) % 1) - 1
        silben = np.clip(_langsam(z, n, 4.2), 0, 2) * np.clip(_langsam(z, n, 0.45) + 0.4, 0, 1.5)
        x = sum(g * signal.sosfilt(signal.butter(2, (f * 0.85, f * 1.15), "band", fs=RATE, output="sos"), quelle) for f, g in ((z.uniform(380, 650), 1.0), (z.uniform(1000, 1700), 0.45)))
        aus += seite(x * silben / (x.std() + 1e-9), z.uniform(-55, 55)) * z.uniform(0.4, 1)
    return 0.022 * aus / (aus.std() + 1e-9)


# --- one track for the film -------------------------------------------------

LUFT = 3  # this many dB the limiter may take from the loudest sound, one hardly hears that
RAEUME = {"frei": (0.12, -24), "hof": (0.28, -13), "zimmer": (0.10, -12), "halle": (0.8, -9)}  # reverb in s, level below the sound in dB


def finde(toene, art, wer=None):
    """Events from toene.json (path or already read): art schritt, stoss, griff, los, vorbei, effekt. wer: the name exactly as in the list."""
    t = toene if isinstance(toene, dict) else json.loads(Path(toene).read_text())
    da = [e for e in t["ereignisse"] if e["art"] == art and wer in (None, e["wer"])]
    if not da:
        print(f"finde: no {art}{f' {wer}' if wer else ''}. The list has: {', '.join(sorted({e['art'] + ' ' + e['wer'] for e in t['ereignisse']})) or 'no events'}")
    return da


class Spur:
    """The sound across the whole film, not per shot: what runs on under the cuts holds them together."""

    def __init__(self, sekunden, seed=1):
        n = round(sekunden * RATE)
        self.z, self.seed, self.teile = np.random.default_rng(seed), seed, []
        self.vorn, self.unter, self.send = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 1))

    def klang(self, ton, zeit, grad=0, meter=3, laut=1.0, name="manual", schwillt=False):
        """Puts the loud point of a sound on the second, with schwillt=True the loudest spot: for everything that comes and goes. grad: right positive. laut: 2 = 6 dB more. Further away sounds quieter, duller and more reverberant, 3 m is the middle, 0 m means everywhere (tremor, effect across the whole frame)."""
        x = ton.mean(1) if ton.ndim > 1 else ton
        nah = (3 / max(meter or 3, 1)) ** 0.7
        if meter > 6:
            x = signal.sosfilt(signal.butter(1, max(1200, 16000 * (6 / meter)), "low", fs=RATE, output="sos"), x)
        los = zeit - (gipfel(x) if schwillt else anschlag(x)[1])
        trocken = seite(laut * nah * x, np.degrees(np.sin(np.radians(grad))))  # what is behind the camera comes from its side
        setze(self.vorn, trocken, los)
        setze(self.send, (laut * nah**0.5 * x)[:, None], los)
        self.teile.append((name, zeit, los, trocken))

    def alle(self, ereignisse, bau, laut=1.0):
        """One sound per event from finde(): bau(z) builds it, z is the track's randomness. Time, side, distance and force are in the event. What passes by is loudest at that moment."""
        for e in ereignisse:
            w = e.get("wucht", 1.5) / (0.8 if e["art"] == "schritt" else 1.5)
            self.klang(bau(self.z), e["t"], e["grad"], e["meter"], laut * float(np.clip(w**0.5, 0.6, 1.6)), f"{e['art']} {e['wer']}", schwillt=e["art"] == "vorbei")

    def bett(self, ton, zeit=0.0, laut=1.0, ein=0.3, aus=0.3):
        """What runs on: air, wind, people, rain. Without reverb and direction. laut: number or curve [(second in the film, number), …], so it makes room before the important sound."""
        x = ton if ton.ndim > 1 else np.stack([ton, ton], 1)
        if not np.isscalar(laut):
            laut = np.interp(zeit + np.arange(len(x)) / RATE, *zip(*laut))[:, None]
        setze(self.unter, blende(laut * x, ein, aus), zeit)

    def fertig(self, raum="hof", grenze_db=-2):
        nachhall, unter_db = RAEUME[raum]
        n = len(self.vorn)
        hall = hof(self.send[:, 0], self.seed, max(0.3, 4 * nachhall), unter_db, nachhall)[:n] if self.send.any() else 0
        ganz = blende(self.vorn + self.unter + hall, 0.02, 0.2)
        # First everything quieter together, then limit: otherwise only the most important sound would lose, and up to 10 dB. The cut sets the loudness anyway
        return begrenze(ganz * min(1, 10 ** ((grenze_db + LUFT - wahre_spitze(ganz)) / 20)), grenze_db)

    def ragt(self):
        """Per placed sound (name, second, dB): how far its first 60 ms are above everything else sounding there, in the clearest of four bands. Below 3 it gets lost."""
        n, vor, aus = int(0.06 * RATE), int(0.005 * RATE), [[] for _ in self.teile]
        for band in ((60, 250), (250, 1000), (1000, 3500), (3500, 10000)):
            sos = signal.butter(2, band, "band", fs=RATE, output="sos")
            ganz = signal.sosfilt(sos, self.vorn + self.unter, axis=0)
            for liste, (_, zeit, los, x) in zip(aus, self.teile):
                i = round(zeit * RATE) - vor
                if i < 0 or i + n + vor > len(ganz):
                    continue
                allein = np.zeros((n + vor, 2))
                ab = i - round(los * RATE)
                roh = signal.sosfilt(sos, np.pad(x, ((0, n + vor), (0, 0))), axis=0)[max(ab, 0) : ab + n + vor]
                allein[max(-ab, 0) : max(-ab, 0) + len(roh)] = roh
                mit = ganz[i : i + n + vor]
                liste.append(10 * float(np.log10((mit**2).mean() + 1e-12) - np.log10(((mit - allein) ** 2).mean() + 1e-12)))
        return [(name, zeit, max(l) if l else None) for l, (name, zeit, *_) in zip(aus, self.teile)]


def schreibe(ziel, ton, spur=None):
    """WAV at 48 kHz and a line with the numbers. With spur also per source how loud it is against the loudest and, if it has a name, when it gets lost: who cannot hear has to measure."""
    ziel = Path(ziel)
    ziel.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(ziel, RATE, (np.clip(ton, -1, 1) * 32767).astype(np.int16))
    print(ziel, f"{len(ton) / RATE:.2f} s, {lautheit(ton):.1f} LUFS, peak {wahre_spitze(ton):.1f} dB")
    if not spur or not spur.teile:
        return
    laut, weg = {}, {}
    for (name, zeit, ragt), (*_, x) in zip(spur.ragt(), spur.teile):
        laut.setdefault(name, []).append(stoss_db(x))
        if ragt is not None and ragt < 3 and name != "manual":
            weg.setdefault(name, []).append(f"{zeit:.2f}")
    ganz = max(map(max, laut.values()))
    for name, l in laut.items():
        print(f"  {name}: {len(l)} times, {np.median(l) - ganz:.0f} dB" + (f", loudest {max(l) - ganz:.0f}" if max(l) - np.median(l) > 2 else "") + (f", gets lost: {len(weg[name])} at {' '.join(weg[name][:9])}{' …' if len(weg[name]) > 9 else ''} s" if name in weg else ""))
    if spur.unter.any():
        print(f"  bed: {lautheit(spur.unter) - ganz:.0f} dB")
    # The cut raises the film to its loudness and limits there. A quiet film with one loud moment loses exactly that moment in the process
    zuviel = FILM_LUFS - lautheit(ton) + wahre_spitze(ton) + 1.5
    if np.isfinite(zuviel) and zuviel > LUFT + 0.5:
        ziel = max(-23, round(FILM_LUFS - zuviel + LUFT))  # no film should be quieter than television
        print(f'  In the film at {FILM_LUFS} LUFS the loudest sound loses {zuviel:.0f} dB. With "lautheit": {ziel} in the film it is only {zuviel + ziel - FILM_LUFS:.0f}')
