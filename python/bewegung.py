"""Turns a figure's path into natural motion (Kimodo, local).

Usage: .venv/bin/python python/bewegung.py szenen/kreuzung.json
Writes a copy <name>-natuerlich.json in which every walking person.* gets a motion file ("bewegung"); figure
and "weg" stay, existing files too. Path, speed and initial heading come from the engine (regie wege), only the
body motion comes from the model.

A motion here is always (q, root): global rotations [frame, joint, xyzw] and the position of the hips.
Points come from these by forward kinematics, so bones keep their length when converted.
"""

import argparse
import json
import re
import subprocess
import time
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.signal import savgol_filter
from scipy.spatial.transform import Rotation

import speicher

WURZEL = Path(__file__).resolve().parent.parent
FPS = 30
HOECHSTTEMPO = 6.0  # m/s, only above this is it computed time-compressed: time-compressed looks like fast forward
VORLAUF = 45  # run-up frames before the first visible frame, at speed at most 3 m far
HOECHSTENS = 300  # frames per piece, Kimodo's limit
UEBERLAPPUNG = 30  # frames a piece is given by the previous one and into which it is crossfaded
REICHWEITE = 12.0  # m from the origin of a piece: from about 15 m on Kimodo stops
SPIELRAUM = 15  # this much worse (cm/s sliding + cm deviation) the attempt that plays the action more clearly may be
FEIN = ("Thumb", "Index", "Middle", "Ring", "Pinky", "Jaw", "Eye", "ToeEnd")  # 24 joints remain
BEZUG = ("kimodo-soma-tpose: rotation [0,0,0,1] = rest pose (T-pose, facing +z, y up, floor y=0, unit size). "
         "SOMA-X joint frame = rotation * t_pose_world__v0.2.0[joint]")
BEINE = (("LeftLeg", "LeftShin", "LeftFoot", "LeftToeBase"), ("RightLeg", "RightShin", "RightFoot", "RightToeBase"))
GANG = {"walk": "walks at a steady pace", "jog": "jogs", "run": "runs", "crouch": "walks crouched", "hocke": "crouches in place", "stand": "stands and looks around",
        "sit": "sits down", "lie": "lies down", "gesture": "gestures with one hand", "fall": "falls to the ground"}
STEHEND = {"stand", "gesture", "sit", "lie", "hocke"}
# body verbs, base form: third person form. Only they turn a day into a motion.
VERBEN = {w.rstrip("*"): w.rstrip("*") + ("es" if w.endswith("*") else "s") for w in (
    "walk run jog sprint stroll march* tiptoe sneak limp stagger stumble trip fall sit kneel crouch* squat bend reach* pick put lift hold "
    "wave point turn look glance jump hop leap throw catch* push* pull dance clap nod shake lean kick punch* climb open close drink eat "
    "stretch* shrug salute duck dodge flinch* cheer hug wipe scratch* check raise lower stop rush* crawl spin swerve brake freeze "
    "search* dig sweep knock press* grab drop shield cover").split()}
VERBEN.update(carry="carries", hurry="hurries")
TRAEGT = {"box": "a box", "crate": "a crate", "parcel": "a parcel", "package": "a package", "suitcase": "a suitcase", "bag": "a bag",
          "basket": "a basket", "bucket": "a bucket", "groceries": "a bag"}


class Skelett:
    """Names, parents and rest pose. All rotations [0,0,0,1] give the rest pose."""

    def __init__(self, namen, eltern, ruhe):
        self.namen, self.eltern = list(namen), [int(e) for e in eltern]
        self.ruhe = np.asarray(ruhe, float) - [0, np.asarray(ruhe, float)[:, 1].min(), 0]  # floor at 0

    def i(self, name):
        return self.namen.index(name)

    def orte(self, q, wurzel, g=1.0):
        aus = np.empty((len(q), len(self.namen), 3))
        aus[:, 0] = wurzel
        for j, e in enumerate(self.eltern[1:], 1):
            aus[:, j] = aus[:, e] + drehe(q[:, e], (self.ruhe[j] - self.ruhe[e]) * g)
        return aus

    def sparsam(self):
        """Drop fingers, jaw, eyes, relink parents: (indices, skeleton)."""
        da = [i for i, x in enumerate(self.namen) if not any(w in x for w in FEIN)]
        eltern = []
        for i in da:
            e = self.eltern[i]
            while e >= 0 and e not in da:
                e = self.eltern[e]
            eltern.append(da.index(e) if e >= 0 else -1)
        klein = Skelett([self.namen[i] for i in da], eltern, self.ruhe[da])
        klein.ruhe = self.ruhe[da]
        return da, klein


# ---------- Quaternions [x, y, z, w] ----------

def mal(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def gegen(q):
    return q * [-1, -1, -1, 1]


def drehe(q, v):
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def um_y(w):
    w = np.asarray(w, float)
    return np.stack([0 * w, np.sin(w / 2), 0 * w, np.cos(w / 2)], -1)


def zwischen(a, b):
    """Shortest rotation from direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    q = np.array([*np.cross(a, b), 1 + a @ b])
    return q / np.linalg.norm(q)


def stetig(q):
    """Align signs over time (q and -q rotate the same)."""
    q = np.array(q, float)
    kipp = np.where(np.sum(q[1:] * q[:-1], -1) < 0, -1, 1)
    q[1:] *= np.cumprod(kipp, 0)[..., None]
    return q


def slerp(a, b, t):
    d = np.sum(a * b, -1, keepdims=True)
    b, d = np.where(d < 0, -b, b), np.clip(np.abs(d), 0, 1)
    w = np.arccos(d)
    s = np.sin(w)
    nah = s < 1e-6
    s = np.where(nah, 1, s)
    ka, kb = np.where(nah, 1 - t, np.sin((1 - t) * w) / s), np.where(nah, t, np.sin(t * w) / s)
    aus = ka * a + kb * b
    return aus / np.linalg.norm(aus, axis=-1, keepdims=True)


def aus_matrix(m):
    return stetig(Rotation.from_matrix(np.asarray(m, float).reshape(-1, 3, 3)).as_quat().reshape(*m.shape[:-2], 4))


def zeitlich(werte, stelle, drehung=False):
    """Values at fractional frame numbers, cubic. Rotations as a spline on the quaternion sphere: like slerp, without a kink in speed."""
    stelle = np.clip(stelle, 0, len(werte) - 1)
    aus = CubicSpline(np.arange(len(werte)), werte, axis=0)(stelle) if len(werte) > 1 else np.repeat(werte, len(stelle), 0)
    return stetig(aus / np.linalg.norm(aus, axis=-1, keepdims=True)) if drehung else aus


def weich(n):
    x = (np.arange(n) + 1) / (n + 1)
    return x * x * (3 - 2 * x)


# ---------- Measures ----------

def rutschen(pos, namen, fps=FPS, teil="Foot"):
    """cm/s of the standing foot, as in src/pruefung/masse.js: lower foot, at most 3.5 cm above the floor of the next 0.4 s."""
    l, r = (pos[:, namen.index(s + teil)] for s in ("Left", "Right"))
    tief, weit = np.minimum(l[:, 1], r[:, 1]), max(1, round(0.4 * fps))
    werte = []
    for i in range(1, len(l)):
        f = l if l[i, 1] + l[i - 1, 1] <= r[i, 1] + r[i - 1, 1] else r
        if max(f[i, 1], f[i - 1, 1]) <= tief[max(0, i - weit) : i + weit + 1].min() + 0.035:
            werte.append(np.hypot(*(f[i] - f[i - 1])[[0, 2]]) * fps * 100)
    return float(np.mean(werte)) if werte else 0.0


def ruck(bahn, fps):
    """(median, 98th percentile) of the third derivative in m/s³, as in src/pruefung/masse.js."""
    w = np.sort(np.linalg.norm(np.diff(bahn, 3, axis=0), axis=-1)) * fps**3
    return (float(w[len(w) // 2]), float(w[int(len(w) * 0.98)])) if len(w) else (0.0, 0.0)


def naht(pos, stellen, breite=UEBERLAPPUNG):
    """Largest speed and largest acceleration (mean over joints) in the crossfades, divided by the 95th percentile of the rest."""
    aus = []
    for ordnung in (1, 2):
        w = np.linalg.norm(np.diff(pos, ordnung, axis=0), axis=-1).mean(1)
        drin = np.zeros(len(w), bool)
        for a in stellen:
            drin[max(0, a - ordnung) : a + breite] = True
        aus.append(float(w[drin].max() / np.percentile(w[~drin], 95)) if drin.any() and (~drin).any() else 0.0)
    return aus


# ---------- Text ----------

def stamm(wort):
    for k in (wort, wort[:-1], wort[:-2], wort[:-3], wort[:-3] + "e", wort[:-4], wort[:-3] + "y"):
        if k in VERBEN and wort in (k, VERBEN[k], k + "ing", k[:-1] + "ing", k + k[-1] + "ing", k + "ed", k + "d"):
            return k


def phrase(text):
    """From a tag, the clauses with a body verb, in Kimodo's style ("bends down and picks up a coin"). Else None."""
    aus = []
    for satzteil in re.split(r"[;.:,]|\bthen\b|\bwhile\b|\band\b", text.lower()):
        worte = re.findall(r"[a-z'-]+", satzteil)
        for i, w in enumerate(worte):
            k = stamm(w)
            if k:
                davor = [worte[i - 1]] if i and worte[i - 1].endswith("ly") else []
                aus.append(" ".join([*davor, VERBEN[k], *worte[i + 1 : i + 7]]))
                break
    return " and ".join(aus[:3]) or None


def zeit(wert, momente, sonst):
    """Number, "name", "name+0.5" or "name-0.5"."""
    for _ in range(9):
        if isinstance(wert, (int, float)):
            return float(wert)
        m = re.fullmatch(r"\s*([A-Za-z_]\w*)\s*(?:([+-])\s*([\d.]+))?\s*", str(wert))
        if not m or m[1] not in momente:
            return sonst
        plus = float(m[3]) * (-1 if m[2] == "-" else 1) if m[2] else 0
        wert = zeit(momente[m[1]], momente, sonst) + plus
    return sonst


def handlungen(o, momente):
    """(from, to, phrase) of the tags that describe something temporal with the body."""
    aus = []
    for g in o.get("tags", []):
        art = g.get("art", "look")
        p = phrase(g.get("text", "")) if art == "handlung" or (art == "look" and ("von" in g or "bis" in g)) else None
        if p:
            aus.append((zeit(g.get("von"), momente, 0.0), zeit(g.get("bis"), momente, 1e9), p))
    return sorted(aus)


def pausen(xz, fps=FPS, ab=1.0):
    """(from, to, "steht") for every stop along the way: the engine's gaits do not name it."""
    steht = np.linalg.norm(np.gradient(xz, axis=0), axis=1) * fps < 0.15
    return [(a / fps, e / fps, GANG["stand"]) for a, e in abschnitte(steht) if (e - a) / fps >= ab and a > 0]


def wer(name, o, objekte):
    """Subject with what colours the gait: age, tiredness, load."""
    o = o or {}
    worte = " ".join([g.get("text", "") for g in o.get("tags", [])] + list(o.get("details", []))).lower()
    selbst = " ".join([g.get("text", "") for g in o.get("tags", []) if g.get("art", "look") == "look"] + list(o.get("details", []))).lower()  # actions also name others: "she stops in front of the old man"
    form = o.get("form", "")
    kind = form == "person.child" or re.search(r"\b(child|kid|toddler|little (boy|girl))\b", selbst)
    alt = form == "person.elderly" or re.search(r"\b(old (man|woman|person|lady)|elderly|aged|frail|grandm\w+|grandpa|grandfather)\b", selbst)
    muede = re.search(r"\b(tired|exhausted|weary|worn[- ]out|sleepy)\b", worte)
    subjekt = " ".join(["A"] + ["tired"] * bool(muede) + (["child"] if kind else ["old", "person"] if alt else ["person"]))
    subjekt = subjekt.replace("A old", "An old")
    last = None
    for p in (objekte or {}).values():
        if str(p.get("an", "")).startswith(name + ".hand") or (p.get("an") == name and str(p.get("teil", "")).startswith("hand")):
            ding = " ".join(g.get("text", "") for g in p.get("tags", [])).lower()
            last = next((v for k, v in TRAEGT.items() if re.search(rf"\b{k}\b", ding)), "something in one hand")
    if not last:
        m = re.search(r"\b(?:carr\w+|holds|holding)\b[^,;.]*?\b(" + "|".join(TRAEGT) + r")\b", worte)
        last = TRAEGT[m[1]] if m else None
    return subjekt + (f" carrying {last}" if last else "")


def satz(gaenge, steht, subjekt="A person", punkte=(), taten=(), von=0.0, bis=1e9):
    """What happens between von and bis, in order and in one sentence."""
    zeiten = list(punkte) if len(punkte) == len(gaenge) + 1 else [i * 1e-3 for i in range(len(gaenge) + 1)]
    folge = []  # (start, phrase, standing while doing it)
    if steht and von <= 0:
        folge.append((-1.0, GANG["stand"], True))
    for i, g in enumerate(gaenge):
        if not punkte or (zeiten[i + 1] > von and zeiten[i] < bis):
            folge.append((zeiten[i], GANG[g], g in STEHEND))
    halte = [(x, y) for x, y, s in taten if s == GANG["stand"]]
    for a, b, p in taten:
        if b <= von or a >= bis:
            continue
        if p == GANG["stand"]:  # whoever does something while standing does not also look around
            if not any(q != p and a - 0.5 <= c < b for c, _, q in taten):
                folge.append((a, p, True))
            continue
        halt = next((h for h in halte if h[0] - 0.5 <= a < h[1]), None)
        if halt:
            halte.remove(halt)
            if not re.match(r"(\w+ly )?(stops|sits|lies|kneels|falls|freezes)\b", p):
                p = "stops and " + p
        folge.append((a, p, True if halt else None))
    teile, geht, zuletzt = [], False, None
    for _, p, steht_dabei in sorted(folge, key=lambda x: x[0]):
        if p == zuletzt:
            continue
        teile.append(p if not teile else (" and " if steht_dabei is None and geht else ", then ") + p)
        geht, zuletzt = geht if steht_dabei is None else not steht_dabei, p
    return f"{subjekt} " + ("".join(teile) or GANG["stand"]) + "."


# ---------- Model ----------

def lade_modell():
    speicher.belege(5, "Bewegungsmodell")
    from kimodo_mlx import Pipeline

    pipe = Pipeline(text_encoder="qwen", models_dir=str(WURZEL / "modelle" / "kimodo"))
    return pipe, Skelett(pipe.soma.full.names, pipe.soma.full.parents, pipe.soma.full.rest)


def aus_clip(clip):
    """What we need from the model: q, hips, smoothed path."""
    return (aus_matrix(np.asarray(clip["global_rot_mats"])), np.array(clip["root_positions"], float),
            np.array(clip["smooth_root_pos"], float)[:, [0, 2]])


def stuecke(soll, laenge=HOECHSTENS, ueb=UEBERLAPPUNG, reichweite=REICHWEITE, posen=()):
    """(start, end) per piece, limited in time and distance. The seams lie where the figure is calmest, and not just before a
    set pose (frame numbers): the old piece does not know it, the new one would have no time to get there."""
    n = len(soll)
    weit = lambda a: np.linalg.norm(soll[a:] - soll[a], axis=1)
    v = np.gradient(soll, axis=0) * FPS
    tempo = np.linalg.norm(v, axis=1)
    unruhe = tempo + 0.3 * np.abs(np.gradient(tempo)) * FPS + 0.3 * np.linalg.norm(np.gradient(v, axis=0), axis=1) * FPS
    aus, a = [], 0
    while n - a > laenge or (n - a >= 3 * ueb and weit(a).max() > reichweite):  # do not split short remainders any further
        knapp = lambda k: max((20 * (1 - (p - k) / ueb) for p in posen if 0 <= p - k < ueb), default=0.0)
        fern = np.flatnonzero(weit(a) > reichweite)
        bis = min(laenge, fern[0] if len(fern) else laenge)
        hi = max(min(a + bis, n - ueb), a + 2 * ueb)
        lo = max(a + bis * 2 // 3, a + ueb + 15)
        e = max(range(min(lo, hi), hi + 1), key=lambda k: (-round(float(unruhe[k - ueb : k].mean()) + knapp(k), 1), k))
        aus.append((a, e))
        a = e - ueb
    return [*aus, (a, n)]


def bedingung(skelett, q, hueften, bahn, bilder=None, art="fullbody"):
    """Poses as constraints: without "bilder" the first frames (from the previous piece), else exactly there. art: fullbody, left-hand, right-hand."""
    eltern = np.array(skelett.eltern)
    lokal = q.copy()
    lokal[:, 1:] = mal(gegen(q[:, eltern[1:]]), q[:, 1:])
    return {"type": art, "frame_indices": list(range(len(q)) if bilder is None else bilder), "root_positions": hueften.tolist(), "smooth_root_2d": bahn.tolist(),
            "local_joints_rot": Rotation.from_quat(lokal.reshape(-1, 4)).as_rotvec().reshape(len(q), -1, 3).tolist()}


def haltungen(skelett, w, v):
    """Poses set in the engine as fixed points in the model: {t, bild, q, h, art, gelenke}. The engine's body has the same bones and
    the same zero rotation as Kimodo, only size, leg length and origin differ. h: hips in unit size from the start of the path."""
    laenge = lambda *n: sum(np.linalg.norm(skelett.ruhe[skelett.i(a)] - skelett.ruhe[skelett.i(b)]) for a, b in zip(n, n[1:]))
    alle, bein, aus = skelett.sparsam()[0], laenge("LeftLeg", "LeftShin", "LeftFoot"), {}
    for p in w.get("posen", []):
        art = ["fullbody"] if p["ganz"] else [s.lower() + "-hand" for s in p["haende"]]
        bild = min(int(round(p["t"] * FPS * v["raffung"])) + v["vor"], len(v["soll"]) - 1)
        if not art or bild in aus:
            continue
        x, y, z = p["huefte"]
        weg = [np.interp(p["t"] * FPS, np.arange(len(v["urlage"])), v["urlage"][:, k]) for k in range(3)]
        neben = np.array([(x - weg[0]) / v["g"], (y - weg[1]) * bein / p["bein"], (z - weg[2]) / v["g"]])  # hips against the path at the same instant
        aus[bild] = {"t": p["t"], "bild": bild, "locker": p.get("locker", False), "q": np.array([p["dreh"][n] for n in skelett.namen], float), "art": art,
                     "neben": neben, "h": neben + [v["soll"][bild, 0], 0, v["soll"][bild, 1]],
                     "gelenke": alle if p["ganz"] else [skelett.i(s + "Hand") for s in p["haende"]]}
    return [aus[b] for b in sorted(aus)]


def daneben(skelett, pos, p, g=1.0, weg=None):
    """cm per held joint between the motion (points of one frame) and the set pose. weg: position of the figure in this frame, else p["h"] applies."""
    soll = skelett.orte(p["q"][None], (p["h"] if weg is None else p["neben"] * g + weg)[None], g)[0]
    return np.linalg.norm(pos - soll, axis=-1)[p["gelenke"]] * 100


VERFEHLT = 30  # cm on average off a set pose, at the place in the scene: from here on the figure grabs or falls next to what the LLM has built. Mostly it strays from the path (own choice: successful scenes were up to 18, the sprint with stumbling above 45)
KOPF_FREI = 0.17  # m between palm and middle of the head, in unit size. Below this the hand is inside the head
NUR_KOPF = re.compile(r"\b(turn|shak|nod|tilt|lower|rais|lift|bow|cock|clos|open|roll|mov|narrow|drop|hang)\w*\s+((his|her|their|its|the|a)\s+)?(head|face|eyes?|mouth|lips|chin)\b", re.I)  # the head does this alone, without a hand
AM_KOPF = re.compile(r"\b(head|face|hair|forehead|eyes?|ears?|nose|mouth|lips?|cheeks?|chin|hat|cap|helmet|glasses|phone|drink\w*|eat\w*|sips?|smok\w*|kiss\w*|salut\w*|yawn\w*|cough\w*)\b", re.I)


def handweg(skelett, pos):
    """m from each palm (left, right) to the middle of the head, per frame."""
    kopf = pos[:, [skelett.i("Head"), skelett.i("HeadEnd")]].mean(1)
    aus = []
    for s in ("Left", "Right"):
        hand, arm = pos[:, skelett.i(s + "Hand")], pos[:, skelett.eltern[skelett.i(s + "Hand")]]
        vor = hand - arm
        aus.append(np.linalg.norm(hand + 0.08 * vor / np.maximum(np.linalg.norm(vor, axis=1, keepdims=True), 1e-6) - kopf, axis=1))
    return np.stack(aus, 1)


def kopfgrenze(skelett, posen, o=None, momente=None):
    """How close each hand may come to the head: not into it at all, unless the LLM puts it there itself or the action wants it."""
    taten = [tat for _, _, tat in handlungen(o or {}, momente or {})] + [g.get("text", "") for g in (o or {}).get("tags", []) if g.get("art") == "handlung"]
    if any(AM_KOPF.search(NUR_KOPF.sub("", tat)) for tat in taten):
        return np.zeros(2)
    nah = [handweg(skelett, skelett.orte(p["q"][None], p["h"][None]))[0] - 0.02 for p in posen]
    return np.min([np.full(2, KOPF_FREI), *nah], axis=0)


def im_kopf(skelett, pos, grenze, fps=FPS):
    """[(second, side, m to the middle of the head)] for each time a hand goes through the head, at the deepest point."""
    d = handweg(skelett, pos)
    return sorted((float((a + int(d[a:e, k].argmin())) / fps), s, float(d[a:e, k].min())) for k, s in enumerate(("Left", "Right")) for a, e in abschnitte(d[:, k] < grenze[k]))


def vorbei(skelett, w, v, treffer, grenze):
    """Fixed points that lead a hand past the head: there it takes the way the engine takes between the same poses, if that is clear."""
    aus = []
    for t, seite, _ in treffer:
        k = ("Left", "Right").index(seite)
        dort = [p["bild"] for p in [*v["posen"], *aus] if {"fullbody", f"{seite.lower()}-hand"} & set(p["art"])]  # what the other hand does does not interfere
        nah = haltungen(skelett, {"posen": [{**p, "ganz": False, "haende": [seite]} for p in w.get("zwischen", []) if abs(p["t"] - t) < 0.4]}, v)
        nah = [p for p in nah if handweg(skelett, skelett.orte(p["q"][None], p["h"][None]))[0, k] > grenze[k] + 0.05 and all(abs(p["bild"] - x) > 3 for x in dort)]
        if nah:
            aus.append(min(nah, key=lambda p: abs(p["t"] - t)))
    return aus


def kurs(skelett, q, hueften):
    """Heading from the hip joints, 0 = +z."""
    p = skelett.orte(q[None], hueften[None])[0]
    d = p[skelett.i("RightLeg")] - p[skelett.i("LeftLeg")]
    return float(np.arctan2(d[2], -d[0]))


def verbinde(alt, neu, ueb):
    """Appends neu to alt, the first ueb frames of neu lie on the last of alt and are crossfaded."""
    w = weich(ueb)
    q = np.concatenate([alt[0][:-ueb], slerp(alt[0][-ueb:], neu[0][:ueb], w[:, None, None]), neu[0][ueb:]])
    rest = [np.concatenate([a[:-ueb], a[-ueb:] * (1 - w[:, None]) + b[:ueb] * w[:, None], b[ueb:]]) for a, b in zip(alt[1:], neu[1:])]
    return (stetig(q), *rest)


def ausschlag(skelett, pos):
    """How far hands, head and hips reach in height (m): shows whether an action really happens."""
    return float(np.ptp(pos[:, [skelett.i(n) for n in ("LeftHand", "RightHand", "Head", "Hips")], 1], axis=0).sum())


def erzeuge(pipe, skelett, text, soll, ids, blick, seeds, schritte=50, melde=None, posen=(), taten=(), frei=None):
    """Motion of any length. soll: [frame, xz] from 0 in unit size, ids: frames with a path target,
    text(a, b): sentence for frames a to b. posen: fixed points from haltungen(). taten: [(from, to)] in frames. Per piece the seed with the best score wins,
    with an action the one among the nearly equal ones that reaches furthest. frei: the hands stay that far from the head, see kopfgrenze(). Returns: (q, hips, path), seed, texts, seams."""
    teile, ganz, texte, naehte, seed_je = stuecke(soll, posen=[p["bild"] for p in posen]), None, [], [], []
    for a, e in teile:
        n, t = e - a, text(a, e)
        texte.append(t)
        if ganz is None:
            ursprung, start, vorgabe, richtung = np.zeros(2), 0, [], blick
        else:
            ursprung, start = ganz[2][a].copy(), UEBERLAPPUNG
            ab = np.array([ursprung[0], 0, ursprung[1]])
            vorgabe = [bedingung(skelett, ganz[0][a:], ganz[1][a:] - ab, ganz[2][a:] - ursprung)]
            richtung = kurs(skelett, ganz[0][a], ganz[1][a])
        hier = sorted({i - a for i in ids if a + start <= i < e} | {n - 1})
        bedingungen = [*vorgabe, {"type": "root2d", "frame_indices": hier, "smooth_root_2d": (soll[a:e] - ursprung)[hier].tolist()}]
        fest = [p for p in posen if a + start <= p["bild"] < e]
        for art in ("fullbody", "left-hand", "right-hand"):
            da = [p for p in fest if art in p["art"]]
            if da:
                bilder = [p["bild"] for p in da]
                bedingungen.append(bedingung(skelett, np.stack([p["q"] for p in da]), np.stack([p["h"] for p in da]) - [ursprung[0], 0, ursprung[1]],
                                             soll[bilder] - ursprung, [b - a for b in bilder], art))
        fenster = [(max(x - a, 0), min(y - a, n)) for x, y in taten if min(y, e) - max(x, a) >= FPS // 2]
        kandidaten = []
        for seed in seeds:
            beginn = time.time()
            q, h, b = aus_clip(pipe.generate(t, duration=n / FPS, steps=schritte, seed=seed, heading=richtung,
                                             constraints=bedingungen))
            h[:, [0, 2]] += ursprung
            b = b + ursprung
            pos = skelett.orte(q, h)
            abw = float(np.linalg.norm(b - soll[a:e], axis=1).max() * 100)
            gleitet = rutschen(pos, skelett.namen)
            wert = gleitet + abw
            haltung = max((float(daneben(skelett, pos[p["bild"] - a], p).max()) for p in fest), default=0.0)
            kopf = 0.0 if frei is None else float(np.clip(frei - handweg(skelett, pos), 0, None).max() * 100)
            wert += SPIELRAUM + 3 * kopf if kopf else 0  # a free attempt also wins when the other one swings further
            wert += haltung  # the worst joint counts: in the average a completely wrong arm would get lost
            sprung = 0.0
            if ganz is not None:
                sprung = float(np.linalg.norm(pos[:start] - skelett.orte(ganz[0][a:], ganz[1][a:]), axis=-1).mean() * 100)
                wert += 3 * sprung
            if melde:
                melde(f"seed={seed} sliding={gleitet:.1f} cm/s deviation={abw:.1f} cm"
                      + (f" seam={sprung:.1f} cm" if ganz is not None else "") + (f" pose={haltung:.1f} cm" if fest else "") + (f" hand in head={kopf:.1f} cm" if kopf else "") + f" time={time.time() - beginn:.1f} s")
            kandidaten.append((wert, sum(ausschlag(skelett, pos[x:y]) for x, y in fenster), seed, (q, h, b)))
        grenze = min(k[0] for k in kandidaten) + SPIELRAUM
        bestes = max((k for k in kandidaten if k[0] <= grenze), key=lambda k: k[1]) if fenster else min(kandidaten, key=lambda k: k[0])
        bestes = (bestes[0], *bestes[2:])
        seed_je.append(bestes[1])
        if ganz is None:
            ganz = bestes[2]
        else:
            naehte.append(a)
            ganz = verbinde(ganz, bestes[2], UEBERLAPPUNG)
    return ganz, seed_je[0], texte, naehte


# ---------- Loop for long, uniform paths ----------

def zyklus(pipe, skelett, gang, tempo, seeds, schritte):
    """A clean run cycle in unit size: relative to the path, facing +z, plus the distance per cycle."""
    n, bestes = int(min(4.0, 9.0 / tempo) * FPS), None
    soll = np.stack([np.zeros(n), np.arange(n) / FPS * tempo], 1)
    for seed in seeds:
        q, h, bahn = aus_clip(pipe.generate("A person " + GANG[gang] + (" forward at full speed." if gang == "run" else " forward."),
                                            duration=n / FPS, steps=schritte, seed=seed, heading=0.0,
                                            constraints=[{"type": "root2d", "frame_indices": list(range(0, n, 10)), "smooth_root_2d": soll[::10].tolist()}]))
        if bahn[-1, 1] - bahn[0, 1] < 0.6 * soll[-1, 1]:
            continue
        h[:, [0, 2]] -= bahn
        rel = skelett.orte(q, h)
        ab = n // 3
        for p in range(14, min(45, n - ab - 8)):
            for a in range(ab, n - p - 6, 2):
                fehler = np.linalg.norm(rel[a : a + 6] - rel[a + p : a + p + 6], axis=-1).mean()
                strecke = np.linalg.norm(bahn[a + p] - bahn[a])
                hub = np.ptp(rel[a : a + p, skelett.i("LeftFoot"), 2])  # a real cycle moves the foot forward and back once
                if hub > 0.3 and strecke > 0.3 and (bestes is None or fehler < bestes[0]):
                    bestes = (fehler, seed, q[a : a + p + 1].copy(), h[a : a + p + 1].copy(), strecke)
    if bestes is None:
        return None
    fehler, seed, q, h, strecke = bestes
    anteil = np.linspace(0, 1, len(q))[:, None, None]  # spread the rest of the seam evenly
    rest = mal(q[0], gegen(q[-1]))
    q = stetig(mal(slerp(np.array([0, 0, 0, 1.0]), rest[None], anteil), q))
    h = h - anteil[:, 0] * (h[-1] - h[0])
    q[-1], h[-1] = q[0], h[0]
    return fehler, seed, q, h, strecke


def ablaufen(q, h, strecke, xz, g):
    """The cycle follows the distance covered, not the clock. xz in metres per frame, returns: motion in unit size from xz[0]."""
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(xz, axis=0), axis=1))]) / g
    phase = (s / strecke) % 1 * (len(q) - 1)
    pose = CubicSpline(np.arange(len(q)), q, axis=0, bc_type="periodic")(phase)
    hueft = CubicSpline(np.arange(len(h)), h, axis=0, bc_type="periodic")(phase)
    richtung = np.gradient(xz, axis=0)
    geht = np.flatnonzero(np.linalg.norm(richtung, axis=1) > 1e-4)
    if len(geht):  # at a halt the gaze stays where it last went
        richtung = richtung[geht[np.maximum(np.searchsorted(geht, np.arange(len(xz)), "right") - 1, 0)]]
    dreh = um_y(np.unwrap(np.arctan2(richtung[:, 0], richtung[:, 1])))
    aus = drehe(dreh, hueft)
    aus[:, [0, 2]] += (xz - xz[0]) / g
    return stetig(mal(dreh[:, None], pose / np.linalg.norm(pose, axis=-1, keepdims=True))), aus


# ---------- Post-processing ----------

def glaetten(werte, drehung=False, fenster=5):
    """Takes out jitter from frame to frame, peaks and momentum stay (Savitzky-Golay, no lag)."""
    if len(werte) < fenster:
        return werte
    aus = savgol_filter(werte, fenster, 2, axis=0, mode="interp")
    return stetig(aus / np.linalg.norm(aus, axis=-1, keepdims=True)) if drehung else aus


def kontakte(hoehe, tempo, lauf=0.0):
    """Is the foot planted? Height in m above its rest height, speed in m/s, lauf: speed of the body, with it the stance may slide more
    (a swinging foot is twice as fast as the body). With hysteresis, short gaps closed, short islands removed."""
    lauf = np.broadcast_to(lauf, len(hoehe))
    an, aus = False, np.zeros(len(hoehe), bool)
    for t in range(len(hoehe)):
        h, v = (0.06, max(1.2, 0.35 * lauf[t])) if an else (0.035, max(0.6, 0.22 * lauf[t]))
        an = bool(hoehe[t] < h and tempo[t] < v)
        aus[t] = an
    for a, e in abschnitte(~aus):
        if e - a <= 2 and a and e < len(aus):
            aus[a:e] = True
    for a, e in abschnitte(aus):
        if e - a < 3:
            aus[a:e] = False
    return aus


def abschnitte(maske):
    g = np.flatnonzero(np.diff(np.r_[False, maske, False].astype(np.int8)))
    return list(zip(g[::2].tolist(), g[1::2].tolist()))


def ausblenden(kern, werte, rampe):
    """werte applies in the sections of kern. Softly in and out before and after, short gaps passed through."""
    aus = np.where(kern[:, None], werte, 0.0)
    teile = abschnitte(kern)
    for (_, e), (a, _) in zip(teile, teile[1:]):
        if a - e <= 2 * rampe:
            aus[e:a] = aus[e - 1] + (aus[a] - aus[e - 1]) * weich(a - e)[:, None]
    for a, e in teile:
        davor = aus[max(0, a - rampe) : a]
        if a and not davor.any():
            davor[:] = aus[a] * weich(len(davor))[:, None]
        danach = aus[e : e + rampe]
        if len(danach) and not danach.any():
            danach[:] = aus[e - 1] * weich(len(danach))[::-1][:, None]
    return aus


def fuesse_festhalten(skelett, q, wurzel, g, boden, fps):
    """Really hold planted feet: balls in place, hip-knee-foot by two-bone IK, foot orientation stays. Nothing below the floor.
    If the feet stand above or below the floor on average, the whole body moves with them (wurzel is changed): a stretched leg
    visibly buckles at just 1 cm of height.
    Returns: (q, contacts [frame, 2])."""
    q = q.copy()
    pos = skelett.orte(q, wurzel, g)
    rampe, alle = max(2, round(0.2 * fps)), []
    lauf = np.linalg.norm(np.gradient(wurzel[:, [0, 2]], axis=0), axis=1) * fps / g if len(q) > 1 else np.zeros(len(q))
    beine = [[skelett.i(n) for n in namen] for namen in BEINE]
    tempo = [np.linalg.norm(np.gradient(pos[:, b[3]], axis=0)[:, [0, 2]], axis=1) * fps / g for b in beine]
    steh = [kontakte((pos[:, b[3], 1] - boden - skelett.ruhe[b[3], 1] * g) / g, v, lauf) for b, v in zip(beine, tempo)]
    ueber = np.concatenate([(boden + skelett.ruhe[b[3], 1] * g - pos[:, b[3], 1])[k] for b, k in zip(beine, steh)])
    if len(ueber):
        hub = float(np.clip(np.median(ueber), -0.03 * g, 0.03 * g))
        wurzel[:, 1] += hub
        pos[:, :, 1] += hub
    for (ob, unter, fuss, zeh), v, steht in zip(beine, tempo, steh):
        ballen, sohle = pos[:, zeh], skelett.ruhe[zeh, 1] * g
        ziel = np.zeros((len(q), 3))
        for a, e in abschnitte(steht):
            gewicht = 1 / (v[a:e] + 0.05) ** 2
            platz = gewicht @ ballen[a:e][:, [0, 2]] / gewicht.sum()
            d = platz - ballen[a:e][:, [0, 2]]
            # never tug far: what lies more than 8 cm from its place is already roll-off or swing
            steht[a:e] &= np.linalg.norm(d, axis=1) < 0.08 * g
            ziel[a:e, 0], ziel[a:e, 2] = d[:, 0], d[:, 1]
            ziel[a:e, 1] = np.clip(boden[a:e] + sohle - ballen[a:e, 1], -0.015 * g, 0.05 * g)
        alle.append(steht)
        ziel = gaussian_filter1d(ausblenden(steht, ziel, rampe), fps / 30, axis=0, mode="nearest")  # no jolt on touchdown
        ziel[:, 1] += np.maximum(0, boden + sohle - 0.005 - ballen[:, 1] - ziel[:, 1])  # not in the floor, also during the swing
        for t in np.flatnonzero(np.abs(ziel).max(1) > 1e-5):
            bein(q[t], pos[t, ob], pos[t, unter], pos[t, fuss], pos[t, fuss] + ziel[t], (ob, unter), g)
    return stetig(q), np.stack(alle, 1)


def bein(q, hueft, knie, knoechel, ziel, gelenke, g):
    """Two-bone IK in the previous knee plane. The extension eases out, the knee does not snap through."""
    a, b = np.linalg.norm(knie - hueft), np.linalg.norm(knoechel - knie)
    hin = ziel - hueft
    weit, war = np.linalg.norm(hin), np.linalg.norm(knoechel - hueft)
    achse = hin / weit
    ab, grenze = max(war, a + b - 0.02 * g), max(war, 0.9995 * (a + b))
    if weit > ab:
        weit = ab + (grenze - ab) * (1 - np.exp(-(weit - ab) / max(grenze - ab, 1e-9)))
    weit = max(weit, abs(a - b) + 1e-4)
    alt = (knoechel - hueft) / war
    knick = (knie - hueft) - alt * ((knie - hueft) @ alt)
    if np.linalg.norm(knick) < 1e-3 * g:  # stretched leg: knee to the front
        knick = drehe(q[0], np.array([0, 0, 1.0]))
    knick = drehe(zwischen(alt, achse), knick)
    knick -= achse * (knick @ achse)
    entlang = (weit**2 + a**2 - b**2) / (2 * weit)
    neu = hueft + achse * entlang + knick / np.linalg.norm(knick) * np.sqrt(max(0.0, a * a - entlang**2))
    ob, unter = gelenke
    q[ob] = mal(zwischen(knie - hueft, neu - hueft), q[ob])
    q[unter] = mal(zwischen(knoechel - knie, hueft + achse * weit - neu), q[unter])


def ruhige_bahn(hueften, sigma=1.5):
    """Kimodo kinks the path at every support frame (every 0.5 s). Low-pass the hips horizontally, without lag and without pulling the ends."""
    rand = min(len(hueften) - 1, 6)
    x = np.pad(hueften[:, [0, 2]], ((rand, rand), (0, 0)), mode="reflect", reflect_type="odd")
    aus = hueften.copy()
    aus[:, [0, 2]] = gaussian_filter1d(x, sigma, axis=0)[rand : len(x) - rand]
    return aus


def fertig(skelett, q, hueften, g, anfang, boden, stelle, fps, fest=True):
    """From the model (unit size, 30 frames/s) to the world: smooth, onto the engine's frames, scale, hold the feet."""
    q = zeitlich(glaetten(q, True), stelle, True)
    wurzel = zeitlich(ruhige_bahn(glaetten(hueften)), stelle) * g
    wurzel[:, [0, 2]] += anfang
    wurzel[:, 1] += boden
    if fest:
        q, _ = fuesse_festhalten(skelett, q, wurzel, g, boden, fps)
    return q, wurzel


def datei_daten(skelett, q, wurzel, g, fps, text, seed):
    """Content of the motion file: 24 joints, points and global rotations."""
    da, klein = skelett.sparsam()
    pos = klein.orte(q[:, da], wurzel, g)
    return {"quelle": "kimodo-soma-rp-v1.2", "text": text, "seed": seed, "fps": fps, "groesse": round(float(g), 4), "bezug": BEZUG,
            "namen": klein.namen, "eltern": klein.eltern,
            "ruhe": {"positionen": np.round(klein.ruhe, 4).tolist(), "drehungen": [[0, 0, 0, 1]] * len(da)},
            "positionen": np.round(pos, 4).tolist(), "drehungen": np.round(q[:, da], 4).tolist()}


def schreibe(pfad, daten):
    pfad.parent.mkdir(parents=True, exist_ok=True)
    pfad.write_text(json.dumps(daten, separators=(",", ":"), ensure_ascii=False))
    return pfad


# ---------- Figure and scene ----------

def engine_wege(szene_pfad):
    los = subprocess.run(["node", str(WURZEL / "src" / "cli.js"), "wege", str(szene_pfad)], capture_output=True, text=True)
    if los.returncode:
        raise SystemExit(los.stderr or los.stdout)
    return json.loads(los.stdout)


def vorbereiten(w, hoechsttempo=HOECHSTTEMPO, hoehe_normal=1.75):
    """From the engine's path, the input for the model: size, time compression, run-up, target path in unit size."""
    lage = np.array(w["lage"], float)
    echt = len(lage)
    schnell = np.linalg.norm(np.diff(lage[:, [0, 2]], axis=0), axis=1) * FPS / (w["hoehe"] / 1.7)
    raffung = float(np.clip(np.percentile(schnell, 75) / hoechsttempo, 1, 1.6)) if len(schnell) else 1.0
    if raffung > 1.02:  # faster than the model can run: compute slower, play faster, that raises the step rate as in a sprint
        n = int(round((echt - 1) * raffung)) + 1
        stelle = np.linspace(0, echt - 1, n)
        lage[:, 3] = np.unwrap(lage[:, 3])
        lage = np.stack([np.interp(stelle, np.arange(echt), lage[:, k]) for k in range(lage.shape[1])], 1)
    else:
        raffung = 1.0
    n = len(lage)
    g = w["hoehe"] / hoehe_normal  # children and tall people: compute in unit size, then scale
    tempo = (lage[min(5, n - 1), [0, 2]] - lage[0, [0, 2]]) * FPS / min(5, n - 1) if n > 1 else np.zeros(2)
    vor = int(min(VORLAUF, max(20, 3.0 / np.linalg.norm(tempo) * FPS))) if np.linalg.norm(tempo) > 0.5 else 0
    if vor:  # Kimodo starts from standing. Compute the run-up too and cut it off afterwards, else every shot starts from a standstill
        zurueck = np.repeat(lage[:1], vor, 0)
        s = np.arange(vor, 0, -1) / FPS
        zurueck[:, [0, 2]] -= np.outer(np.maximum(s - 0.3, 0) + np.minimum(s, 0.3), tempo)
        lage, n = np.concatenate([zurueck, lage]), n + vor
    anfang = lage[0, [0, 2]]  # Kimodo starts at the origin
    punkte = [vor / FPS + p * raffung for p in w["punkte"]]
    ids = sorted({min(n - 1, round(t * FPS)) for t in [*np.arange(0, n / FPS, 0.5), *punkte]} | {0, n - 1})
    return {"g": g, "raffung": (n - vor - 1) / max(echt - 1, 1), "vor": vor, "anfang": anfang, "soll": (lage[:, [0, 2]] - anfang) / g,
            "ids": ids, "blick": float(np.arctan2(-np.sin(lage[0, 3]), -np.cos(lage[0, 3]))), "urlage": np.array(w["lage"], float)}


def auftrag(skelett, name, w, o=None, objekte=None, momente=None, bilder=None, fps=24, text=None, hoechsttempo=HOECHSTTEMPO):
    """Everything fixed before the model: input from the path, the engine's frames, floor and the sentence per piece."""
    v = vorbereiten(w, hoechsttempo, float(skelett.ruhe[skelett.i("Head"), 1]) + 0.2)
    vor, raffung, urlage = v["vor"], v["raffung"], v["urlage"]
    bilder = bilder or int((len(urlage) - 2) / FPS * fps) + 1
    zeiten = np.arange(bilder) / fps
    taten, subjekt = sorted(handlungen(o or {}, momente or {}) + pausen(urlage[:, [0, 2]])), wer(name, o, objekte)

    gaenge, punkte = w["gaenge"], w["punkte"]
    if "posen" in w:  # several poses at the same place are one single stop
        da = [i for i, g in enumerate(gaenge) if not i or g != gaenge[i - 1]]
        gaenge, punkte = [gaenge[i] for i in da], [punkte[i] for i in da] + punkte[-1:]
        anders = [(a, e) for g, a, e in zip(gaenge, punkte, punkte[1:]) if g in STEHEND - {"stand"}]  # whoever crouches or points there does not stand around once more
        taten = [x for x in taten if x[2] != GANG["stand"] or not any(a - 0.1 <= (x[0] + x[1]) / 2 <= e + 0.1 for a, e in anders)]

    def sag(a, e):
        if text:
            return text
        return satz(gaenge, w["steht"], subjekt, punkte, taten, (a - vor) / FPS / raffung, (e - vor) / FPS / raffung)

    ende = len(v["soll"])
    bild = lambda t: int(np.clip(t * FPS * raffung + vor, 0, ende))
    return {**v, "zeiten": zeiten, "sag": sag, "posen": haltungen(skelett, w, v),
            "taten": [(bild(x), bild(y)) for x, y, _ in handlungen(o or {}, momente or {})],
            "stelle": np.minimum(zeiten * FPS, len(urlage) - 1) * raffung + vor,  # frame in the model per frame of the engine
            "boden": np.interp(zeiten * FPS, np.arange(len(urlage)), urlage[:, 1])}


def figur(pipe, skelett, name, w, o=None, objekte=None, momente=None, bilder=None, fps=24, seeds=range(3), schritte=50,
          melde=lambda z: None, text=None, hoechsttempo=HOECHSTTEMPO):
    """A walking figure of the engine as motion: data for the motion file. w is its entry from "regie wege"."""
    v = auftrag(skelett, name, w, o, objekte, momente, bilder, fps, text, hoechsttempo)
    g, vor, raffung, urlage, zeiten, boden = v["g"], v["vor"], v["raffung"], v["urlage"], v["zeiten"], v["boden"]
    bilder = len(zeiten)
    grenze = kopfgrenze(skelett, v["posen"], o, momente) if v["posen"] else None

    def rechne(posen, frei=None):
        (q, h, _), *rest = erzeuge(pipe, skelett, v["sag"], v["soll"], v["ids"], v["blick"], seeds, schritte, lambda z: melde(f"{name} {z}"), posen, v["taten"], frei)
        aq, ah = fertig(skelett, q, h, g, v["anfang"], boden, v["stelle"], fps)
        pos = skelett.orte(aq, ah, g)
        return aq, ah, pos, rest, [] if grenze is None else im_kopf(skelett, pos / g, grenze, fps)

    aq, ah, pos, (seed, texte, naehte), treffer = rechne(v["posen"])
    if treffer:  # only now does the head count too: else an attempt that avoids it and is otherwise worse would win instead of the best one with a clear path
        dazu = vorbei(skelett, w, v, treffer, grenze)
        zweiter = rechne(sorted([*v["posen"], *dazu], key=lambda p: p["bild"]), grenze)
        if len(zweiter[-1]) < len(treffer):
            aq, ah, pos, (seed, texte, naehte), treffer = zweiter
            melde(f"{name} hand went through the head, recomputed" + (f" with a pose from the engine at {', '.join(f'{p["t"]:.2f}' for p in dazu)} s" if dazu else ""))
    for t, seite, d in treffer:
        melde(f"{name} NOTE {'left' if seite == 'Left' else 'right'} hand goes through the head at {t:.1f} s ({d * 100:.0f} cm to the middle): set a pose there that leads it past")
    soll = np.stack([np.interp(zeiten * FPS, np.arange(len(urlage)), urlage[:, k]) for k in (0, 2)], 1)
    abw = float(np.linalg.norm(ah[:, [0, 2]] - soll, axis=1).max() * 100)
    guete = rutschen(pos, skelett.namen, fps) + abw
    gaenge = set(w["gaenge"])
    durchweg = not w["steht"] and not v["taten"] and not v["posen"] and not pausen(urlage[:, [0, 2]], ab=0.3)  # the loop can only walk, at a halt it would stand motionless
    if guete > 60 and len(gaenge) == 1 and gaenge <= {"walk", "jog", "run"} and durchweg:  # Kimodo cannot do long paths in one go
        mitte = float(np.median(np.linalg.norm(np.diff(urlage[:, [0, 2]], axis=0), axis=1))) * FPS / g
        r = zyklus(pipe, skelett, next(iter(gaenge)), float(np.clip(mitte, 0.8, 3.4)), seeds, schritte)
        if r:
            xz = np.stack([np.interp(zeiten * FPS, np.arange(len(urlage)), urlage[:, k]) for k in (0, 2)], 1)
            lq, lh = ablaufen(r[2], r[3], r[4], xz, g)
            lq, lh = fertig(skelett, lq, lh, g, xz[0], boden, np.arange(bilder), fps)
            rutscht = rutschen(skelett.orte(lq, lh, g), skelett.namen, fps)
            melde(f"{name} loop seed={r[1]} sliding={rutscht:.1f} cm/s seam={r[0] * 100:.1f} cm")
            if rutscht < guete:
                aq, ah, seed, naehte = lq, lh, r[1], []
    weit = 0.0
    for p in v["posen"]:  # what is left of the set pose at the end
        i = min(round(p["t"] * fps), bilder - 1)
        d = daneben(skelett, pos[i], p, g, np.array([soll[i, 0], boden[i], soll[i, 1]]))
        melde(f"{name} pose at {p['t']:.2f} s: off by {d.mean():.1f} cm on average, {skelett.namen[p['gelenke'][int(d.argmax())]]} {d.max():.1f} cm")
        if not p.get("locker"):
            weit = max(weit, float(d.mean()))
    if weit > VERFEHLT:
        melde(f"{name} pose missed by {weit:.0f} cm, path by up to {abw:.0f} cm: the figure stays as it is set")
        return None
    frei = sum(not p["ganz"] and not p["haende"] for p in w.get("posen", []))
    if frei:
        melde(f"{name} {frei} pose(s) without a fixed point: while walking only set arms or legs hold")
    daten = datei_daten(skelett, aq, ah, g, fps, " ".join(dict.fromkeys(texte)), seed)
    if naehte:
        daten["naehte"] = [max(0, round((a - vor) / FPS / raffung * fps)) for a in naehte]
    return daten


def szene_natuerlich(szene_pfad, versuche=3, schritte=50, melde=print, modell=None):
    """Writes the motion files and <name>-natuerlich.json next to the scene, returns its path."""
    szene_pfad = Path(szene_pfad)
    engine = engine_wege(szene_pfad)
    szene = json.loads(szene_pfad.read_text())
    objekte = json.loads(json.dumps(szene["objekte"]))
    pipe = None
    for name, w in engine["wege"].items():
        o = szene["objekte"][name]
        if "an" in o or "auf" in o:
            melde(f"{name}: attached to another object, stays simply animated")
            continue
        if o.get("bewegung"):
            melde(f"{name}: already has a motion, it stays")
            continue
        if pipe is None:
            pipe, skelett = modell or lade_modell()
        daten = figur(pipe, skelett, name, w, objekte[name], objekte, szene.get("momente"), engine["bilder"], engine["fps"],
                      range(versuche), schritte, melde)
        if daten is None:
            continue
        datei = schreibe(szene_pfad.parent / "bewegungen" / f"{szene['name']}-{name}.json", daten)
        if "posen" in w:
            o["fuehrung"] = "posen"  # chosen on its own it is written nowhere, and with the file "erzeugen" would otherwise apply
        o["bewegung"] = f"bewegungen/{datei.name}"  # figure, size and path stay, the engine plays the file on the body
    szene["name"] += "-natuerlich"
    neu = szene_pfad.with_name(szene["name"] + ".json")
    neu.write_text(json.dumps(szene, indent=1, ensure_ascii=False) + "\n")
    return neu


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("szene", type=Path)
    a.add_argument("--versuche", type=int, default=3, help="seeds per figure, the best one wins")
    a.add_argument("--schritte", type=int, default=50)
    a = a.parse_args()
    print(szene_natuerlich(a.szene, a.versuche, a.schritte, lambda z: print(z, flush=True)))


if __name__ == "__main__":
    main()
