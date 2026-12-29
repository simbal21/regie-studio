"""Choose crops, recompute, insert seamlessly. Basis for editing, sharpening and upscaling."""

import numpy as np

import kern
import regionen


def kaesten(frei, rand=48, raster=64, kleinste=256):
    """Crop of fixed size that follows the released area. Returns (x per frame, y per frame, width, height)."""
    n, h, b = frei.shape
    da = np.where(frei.any((1, 2)))[0]
    if not da.size:
        raise ValueError("Nothing released")
    grenzen = np.array([[np.flatnonzero(frei[i].any(0))[[0, -1]], np.flatnonzero(frei[i].any(1))[[0, -1]]] for i in da], float)  # (k, 2, 2)
    grenzen[..., 1] += 1

    def bahn(achse, ganz):
        a, z = (np.interp(np.arange(n), da, grenzen[:, achse, s]) for s in (0, 1))
        f = np.exp(-0.5 * (np.arange(-12, 13) / 4) ** 2)
        mitte = np.convolve(np.pad((a + z) / 2, 12, "edge"), f / f.sum(), "valid")
        halb = np.maximum(z - mitte, mitte - a).max() + rand
        laenge = min(ganz // raster * raster, max(kleinste, int(-(-2 * halb // raster) * raster)))
        return np.clip(np.rint(mitte - laenge / 2), 0, ganz - laenge).astype(int), laenge

    (x, w), (y, hh) = bahn(0, b), bahn(1, h)
    return x, y, w, hh


def schneide(bilder, k):
    x, y, b, h = k
    return np.stack([f[j : j + h, i : i + b] for f, i, j in zip(bilder, x, y, strict=True)])


def zeitraum(frei, umfeld=8):
    """Frames from..to (without to), 8k+1 long, with some unchanged surroundings on both sides."""
    n = len(frei)
    da = np.where(frei.any((1, 2)))[0]
    a, z = max(0, da[0] - umfeld), min(n, da[-1] + 1 + umfeld)
    laenge = min(n, -(-(z - a - 1) // 8) * 8 + 1)
    a = max(0, min(a, n - laenge))
    return int(a), int(a + laenge)


def teil(k, alt, masken, auftrag, tiefe, frei, *, ab="neu", zoom=1, seed=1, rand=48, saum=6, nur=None, text=None, tiefe_staerke=1.0, umfeld=8, effekte=None, streng=None):
    """Computes only what is true in frei (n, h, w) and inserts it into alt. Outside the seam every pixel stays the same."""
    auftrag = dict(auftrag, objekte=[{**o, "look": ", ".join(t for t in (o["look"], o.get("besetzung")) if t)} for o in auftrag["objekte"]])  # as in computing the whole thing (regionen.fuers_video), else the clothing is missing
    v, z = zeitraum(frei, umfeld)
    ks = kaesten(frei[v:z], rand)
    hol = lambda a: schneide(a[v:z], ks)
    stueck, frei_hier = hol(alt), hol(frei)
    kopf, stuecke = text or regionen.text_aus(auftrag, hol(regionen.auf_groesse(masken, *alt.shape[1:3])), v, nur, None if effekte is None else hol(regionen.auf_groesse(effekte, *alt.shape[1:3])))
    b, h = ks[2:]
    breit = kern.weite(frei_hier, 16)  # latent cells are 32 pixels wide, a bit of room avoids hard edges
    quelle = kern.radiere(stueck, breit) if ab == "neu" else stueck  # else the old content bleeds over through the neighbouring cells
    neu = k.rechne(text=kern.Text(kopf, stuecke), tiefe=None if tiefe is None else hol(kern.skaliere(tiefe, *alt.shape[1:3])), groesse=(b * zoom, h * zoom), fps=auftrag["fps"], seed=seed,
                   quelle=quelle, frei=breit, ab=ab, tiefe_staerke=tiefe_staerke, streng=None if streng is None else hol(regionen.auf_groesse(streng, *alt.shape[1:3])))
    neu = kern.farbe_angleichen(kern.skaliere(neu, h, b), stueck, ~kern.weite(breit, 32))
    fertig = kern.einsetzen(stueck, neu, kern.weich(breit, saum) * kern.weite(breit, 3 * saum))
    aus = alt.copy()
    for i, f in enumerate(fertig):
        aus[v + i, ks[1][i] : ks[1][i] + h, ks[0][i] : ks[0][i] + b] = f
    return aus, {"bilder": [v, z], "groesse": [b, h], "zoom": zoom, "anteil": round(b * h * (z - v) / alt[..., 0].size, 3)}


FENSTER, UEBER = 97, 25  # frames per compute pass, of these the ones taken over from the end of the previous one


def abschnitte(n, fenster=FENSTER, ueber=UEBER):
    """Splits n frames into passes with overlap. Each is 8k+1 long."""
    if n <= fenster:
        return [(0, n)]
    aus, ende = [(0, fenster)], fenster
    while ende < n:
        a = ende - ueber
        z = min(n, a + fenster)
        aus.append((a, z))
        ende = z
    if aus[-1][1] - aus[-1][0] < 65 and len(aus) > 1:  # short end: reach further back instead of a tiny remainder
        a = max(0, n - 65)
        aus[-1] = (a, n) if a < aus[-2][1] - ueber else aus[-1]
    return aus


def ganz(k, auftrag, masken, tiefe, *, groesse, seed, streng=None, effekte=None, tiefe_staerke=1.0, ab="neu", bild=None, vorlage=None, treu=None, zwei_stufen=None):
    """Computes a whole shot. Long ones are continued in sections, the end of the previous one stays fixed.

    vorlage: coloured engine video as start (n, h, w, 3), then ab="vorlage". treu: pixel mask where it applies more strictly.
    bild: fixed first frame.
    """
    b, h = groesse
    fps, aus = auftrag["fps"], None
    vorlage = None if vorlage is None else kern.skaliere(vorlage, h, b)
    for i, (a, z) in enumerate(abschnitte(len(masken))):
        m = masken[a:z]
        text = kern.Text(*regionen.text_aus(auftrag, m, a, effekte=None if effekte is None else effekte[a:z]))
        quelle = frei = None
        if aus is not None:
            fest = len(aus) - a
            quelle = np.concatenate([aus[a:], np.repeat(aus[-1:], z - len(aus), 0) if vorlage is None else vorlage[len(aus) : z]])
            frei = np.ones((z - a, h, b), bool)
            frei[:fest] = False
        elif vorlage is not None:
            quelle = vorlage[a:z]
        elif bild is not None:  # the first latent cell stands for exactly one frame and can therefore be held fixed
            quelle = np.repeat(bild[None], z - a, 0)
            frei = np.ones((z - a, h, b), bool)
            frei[0] = False
        neu = k.rechne(text=text, tiefe=None if tiefe is None else tiefe[a:z], groesse=groesse, fps=fps, seed=seed + i, quelle=quelle, frei=frei,
                       streng=None if streng is None else streng[a:z], tiefe_staerke=tiefe_staerke, ab=ab, treu=None if treu is None else treu[a:z], zwei_stufen=zwei_stufen)
        if aus is not None:
            neu = kern.farbe_angleichen(neu, quelle, ~frei)
        aus = neu if aus is None else np.concatenate([aus, neu[len(aus) - a :]])
    return aus


def kacheln(laenge, hoechstens=896, ueber=128, raster=64):
    """Starts and size of overlapping tiles along an edge."""
    n = max(1, -(-(laenge - ueber) // (hoechstens - ueber)))
    g = min(laenge, -(-(laenge + (n - 1) * ueber) // n // raster) * raster) if n > 1 else laenge
    return [round(i * (laenge - g) / max(1, n - 1)) for i in range(n)], g


def hochskalieren(k, bilder, auftrag, masken, tiefe, *, ab="stark", seed=1, nur=None, effekte=None, streng=None, tiefe_staerke=1.0):
    """Double size with new details. nur: objects that get refined, the rest is only upscaled."""
    n, h, b = bilder.shape[0], bilder.shape[1] * 2, bilder.shape[2] * 2
    k.platz(n, h, b, n / 4)
    k.pipe.load()
    gross = k._hoch(k.latente(bilder, h // 64, b // 64))
    m, t = regionen.auf_groesse(masken, h, b), None if tiefe is None else kern.skaliere(tiefe, h, b)
    e = None if effekte is None else regionen.auf_groesse(effekte, h, b)
    ziel = None
    if nur:
        ids = {o["id"]: o["nummer"] for o in auftrag["objekte"]}
        ziel = kern.weite(np.isin(m, [ids[x] for x in nur]), 24)
    (xs, kb), (ys, kh) = kacheln(b), kacheln(h)
    xs, ys = ([round(x / 64) * 64 for x in a] for a in (xs, ys))
    orte = [(a, z, y, x) for a, z in abschnitte(n) for y in ys for x in xs if ziel is None or ziel[a:z, y : y + kh, x : x + kb].any()]
    texte = [kern.Text(*regionen.text_aus(auftrag, m[r], r[0].start, effekte=None if e is None else e[r])) for r in ((slice(a, z), slice(y, y + kh), slice(x, x + kb)) for a, z, y, x in orte)]
    felder = [(a // 8, (z - 1) // 8 + 1, y // 32, (y + kh) // 32, x // 32, (x + kb) // 32) for a, z, y, x in orte]
    grob = k.bilder(gross) if ziel is not None else None
    s = None if streng is None else regionen.auf_groesse(streng, h, b)
    je = lambda q: [None if q is None else q[a:z, y : y + kh, x : x + kb] for a, z, y, x in orte]
    fein = k.bilder(k.kacheln_mischen(gross, felder, kern.AB[ab], text_je=texte, tiefe_je=je(t), streng_je=je(s), fps=auftrag["fps"], seed=seed, tiefe_staerke=tiefe_staerke))
    return (fein if ziel is None else kern.einsetzen(grob, fein, kern.weich(ziel, 12))), len(orte)


def koepfe(masken, nummer):
    """Head region of an upright figure from its mask: top seventh, a little margin."""
    aus = np.zeros(masken.shape, bool)
    for i, bild in enumerate(masken == nummer):
        ys, xs = np.where(bild)
        if ys.size < 60:
            continue
        oben, hoch = ys.min(), ys.max() - ys.min()
        kopf = xs[ys < oben + hoch * 0.15]
        r = max(3, round(hoch * 0.03))
        aus[i, max(0, oben - r) : round(oben + hoch * 0.17), max(0, kopf.min() - r) : kopf.max() + r] = True
    return aus


def ohne_fahrplan(auftrag, effekte):
    """A new run as the engine used to write it: without the assignment to stages and without the lights the light pass added back then. That way it can be compared with an old one."""
    if not auftrag.get("fahrplan"):
        return auftrag, effekte
    ohne = lambda l, *weg: [{k: v for k, v in x.items() if k not in ("stufen", *weg)} for x in l]
    formen = [e for e in auftrag.get("effekte", []) if e["art"] != "licht"]
    if effekte is not None:
        effekte = effekte & sum(1 << e["bit"] for e in formen)
    return dict(auftrag, fahrplan=None, ablauf=ohne(auftrag.get("ablauf", [])), effekte=ohne(formen, "tiefe"), objekte=[dict(o, zeitlich=ohne(o["zeitlich"])) for o in auftrag["objekte"]]), effekte if formen else None


def unterschied(alt, neu, farben=(None, None), gesetzt=({}, {})):
    """What changed between two runs. alt, neu: (job, masks, depth, effects). farben: both raw versions, gesetzt: what is only in the scene (lauf.py). Returns (frei, gruende), or (None, gruende) if everything has to be redone."""
    (aa, am, at, ae), (na, nm, nt, ne) = alt, neu
    ausstattung = lambda a: {k: t for k, t in (a.get("details") or {}).items() if t}
    if bool(aa.get("fahrplan")) != bool(na.get("fahrplan")):
        (aa, ae), (na, ne) = ohne_fahrplan(aa, ae), ohne_fahrplan(na, ne)
    if (aa["bilder"], aa["groesse"], aa["fps"]) != (na["bilder"], na["groesse"], na["fps"]):
        return None, ["length, size or frame rate"]
    if aa["global"] != na["global"] or aa.get("ablauf", []) != na.get("ablauf", []):
        return None, ["style, place or sequence"]
    if ausstattung(aa) != ausstattung(na):
        return None, ["set dressing (the scene's details)"]
    anders_gesetzt = lambda i: all(gesetzt) and gesetzt[0].get(i) != gesetzt[1].get(i)
    if anders_gesetzt(None):
        return None, ["puddles or steam"]
    frei, gruende = np.zeros(am.shape, bool), []
    ao, no = ({o["id"]: o for o in x["objekte"]} for x in (aa, na))
    texte = lambda o, *mehr: [o["look"], [z for z in o["zeitlich"] if z["art"] != "ton"], o["genau"], *(o.get(k) or None for k in ("besetzung", "details", *mehr))]
    halb, weg = lambda x: x[:, ::2, ::2], None
    if farben[0] is not None and farben[1] is not None:
        weg = halb(farben[1]).astype(np.int16) - halb(farben[0])
        if (grund := halb((am == 0) & (nm == 0))).any():
            weg -= np.median(weg[grund], 0).astype(np.int16)  # the exposure follows the main figure, a different shirt shifts everything a little with it

    def umgefaerbt(hier):  # measured: without a change at most 2.3 % of the area above 10, a different shirt 46 %, a new shadow on it 24 %
        return weg is not None and hier.sum() > 50 and (np.abs(weg[hier]).max(1) > 10).mean() > 0.05

    for i in {**ao, **no}:
        a, n = am == ao[i]["nummer"] if i in ao else np.zeros(am.shape, bool), nm == no[i]["nummer"] if i in no else np.zeros(am.shape, bool)
        if i not in ao or i not in no or texte(ao[i], "bilder") != texte(no[i], "bilder"):
            frei |= a | n
            gruende.append(f"{i}: " + ("new" if i not in ao else "removed" if i not in no else "description" if texte(ao[i]) != texte(no[i]) else "reference image"))
        elif anders_gesetzt(i) or umgefaerbt(halb(a) & ~(a != n).any((1, 2), keepdims=True)):  # only frames with the same outline, else the motion would count as colour. A different hair colour is just 4.8 % in a wide shot, the scene names that one
            frei |= a | n
            gruende.append(f"{i}: colour")
        elif (a != n).mean() > 1e-4:
            anders = (a != n).any((1, 2))
            frei[anders] |= (a | n)[anders]
            gruende.append(f"{i}: position or shape")
    ohne = lambda x: [{k: v for k, v in e.items() if k != "bit"} for e in x.get("effekte", []) if e["art"] != "licht" or x.get("fahrplan")]  # light counts as soon as a model paints it
    if ohne(aa) != ohne(na) or (ae is None) != (ne is None) or (ae is not None and not np.array_equal(ae, ne)):
        for e in (ae, ne):
            if e is not None:
                frei |= e > 0
        gruende.append("effects")
    rest = np.abs(at.astype(int) - nt.astype(int)) > 6
    rest &= ~frei
    if rest.mean() > 0.02:
        return None, [*gruende, "camera or background"]
    return frei, gruende
