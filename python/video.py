"""Turns a run of the engine into video, locally: LTX in one pass from depth, outlines and texts. --profil ltx takes LTX-2.3, --profil ltx25 LTX-2.5, without it VORGABE in kette.py applies. Other profiles there are slots for several models in a row.

Usage: .venv-video/bin/python python/video.py ausgabe/<name>/<kennung> [--entwurf] [--seed 2] [--profil wan]

--entwurf computes only the first, small part. With several stages --bis stops after a given one, the full run with the same seed reuses what is there.
"""

import argparse
import os
import tempfile
import time
from pathlib import Path

import bearbeiten
import kern
import kette
import lauf as laeufe
import regionen


def groesse(auftrag, entwurf):
    b, h = auftrag["groesse"]
    if entwurf:
        b, h = b // 2, h // 2
    if b % 64 or h % 64:
        raise SystemExit(f"{b}x{h} must be divisible by 64" + (", for the draft the full size therefore by 128" if entwurf else ""))
    return b, h


def takt_wahl(l, wunsch="auto"):
    """Calm shots need only every second frame from the model. The time saved goes into resolution."""
    if wunsch != "auto":
        return wunsch
    if (len(l.masken) - 1) % 16:  # half does not divide evenly, the end would be padded
        return "voll"
    fluss = l.auftrag.get("fluss")
    from zwischenbilder import HOECHSTENS, HOECHSTENS_KAMERA

    # A camera move shifts the whole picture together and tolerates more than a fast arm. The engine does not measure effects
    ruhig = fluss and 2 * fluss["motiv"] <= HOECHSTENS and 2 * fluss["kamera"] <= HOECHSTENS_KAMERA
    return "halb" if ruhig and not l.auftrag.get("effekte") else "voll"


def einstellung(k, l, *, seed, entwurf=False, takt="auto", breite=None, tiefe=1.0):
    """Compute one shot. Returns the frames at full frame rate and what was chosen for it."""
    b0, h0 = l.auftrag["groesse"]
    faktor = (breite or max(b0, h0)) / max(b0, h0)
    b, h = (max(256, round(x * faktor / 128) * 128) for x in (b0, h0))
    if b * h0 != h * b0:  # masks and depth require exactly the same aspect ratio
        if breite and not entwurf:
            raise SystemExit(f"--breite {breite}: {b0}x{h0} does not come out at that, both edges must stay divisible by 128")
        b, h = groesse(l.auftrag, entwurf)
    takt, n = takt_wahl(l, takt), len(l.masken)
    jedes = 2 if takt == "halb" else 1
    s = kette.verlaengert(n, 8 * jedes)[::jedes]
    a = dict(l.auftrag, fps=l.auftrag["fps"] / jedes, bilder=len(s))
    teil = lambda x: None if x is None else x[s]
    bilder = bearbeiten.ganz(k, regionen.fuers_video(a, False), l.masken[s], teil(l.tiefe), groesse=(b, h), seed=seed, streng=teil(l.streng), effekte=teil(l.effekte), tiefe_staerke=tiefe, ab="entwurf" if entwurf else "neu")
    if takt == "halb":
        from zwischenbilder import verdoppeln

        bilder = verdoppeln(bilder, a["fps"])[:n]
    return bilder, {"seed": seed, "takt": takt, "tiefe": tiefe}


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("lauf", type=Path)
    a.add_argument("--seed", type=int)
    a.add_argument("--profil", choices=["auto", *kette.PROFILE, "allein"], default="auto", help="ltx: LTX-2.3 from noise. ltx25: the same with LTX-2.5. auto: the default of the two. schnell, voll and wan are slots and need a run with --farbvideo. allein: LTX with own width, own frame step or weaker depth")
    a.add_argument("--entwurf", action="store_true", help="smaller, for a quick try")
    a.add_argument("--bis", metavar="STAGE", help="stop the chain after this stage, e.g. umwelt. That way all shots of a film first go through one model, then all through the next")
    a.add_argument("--takt", choices=["auto", "halb", "voll"], default="auto", help="halb: the model computes every second frame, the rest is filled in. Only for calm shots")
    a.add_argument("--breite", type=int, help="longer edge, else the scene's")
    a.add_argument("--tiefe", type=float, default=1.0, help="strength of the 3D guidance, 0 to 1")
    a = a.parse_args()
    los, l = time.time(), laeufe.oeffne(a.lauf)
    seed = a.seed if a.seed is not None else l.auftrag["seed"]
    profil, eigen = a.profil, a.breite or a.takt != "auto" or a.tiefe != 1
    fassung = kette.gewaehlt(profil)
    if eigen and profil not in ("auto", "allein") and not kette.aus_rauschen(profil):
        raise SystemExit(f"--breite, --takt and --tiefe have no effect in profile {profil}: leave out --profil")
    if a.breite and a.entwurf:
        raise SystemExit("--entwurf always computes at half size, leave out --breite")
    if eigen:
        profil = "allein"
    elif profil == "auto":
        profil = kette.VORGABE
    if profil != "allein":
        if a.entwurf:
            profil = kette.ENTWURF.get(profil, profil)
        entwurf = profil in kette.ENTWURF.values()  # is computed completely, the other profiles stop after the first stage for a draft
        bis = kette.PROFILE[profil][0][0] if a.entwurf and not entwurf else a.bis
        kette.pruefe_bis(profil, bis)
        zwischen = a.bis if a.bis != kette.PROFILE[profil][-1][0] else None  # after the last stage it is the finished video
        bilder, _, akten = kette.rechne(kette.Werk(), l, profil, seed, bis=bis)
        ton = kette.ton(l, profil, seed)
        laeufe.ablegen(kette.zu_sehen(l, profil, bis), f"s{seed}-{bilder.shape[2]}x{bilder.shape[1]}" + ("" if profil in ("ltx", "entwurf") else f"-{profil}"), bilder, {"art": "entwurf" if a.entwurf or entwurf else zwischen or "ganz", "seed": seed, "profil": profil, "stufen": akten, "modell": " > ".join(x["modell"] for x in akten)}, ton if ton.is_file() else None, los)
        return
    if a.bis:
        raise SystemExit(f"--bis {a.bis} applies only to the chain, not with --profil allein, --breite, --takt or --tiefe")
    l = l.fuer("umwelt")  # as in the chain: without noises and without effects that a stage of its own paints
    k = kern.Kern(fassung)
    k.mit_ton = len(l.masken) <= bearbeiten.FENSTER  # sound does not fit together across several sections
    bilder, info = einstellung(k, l, seed=seed, entwurf=a.entwurf, takt=a.takt, breite=384 if a.entwurf else a.breite, tiefe=a.tiefe)
    with tempfile.TemporaryDirectory() as t:
        wav = os.path.join(t, "ton.wav")
        ton = wav if k.mit_ton and k.ton_datei(wav, len(bilder) / l.auftrag["fps"]) else None
        name = "" if fassung == "ltx" else f"-{fassung}"
        laeufe.ablegen(l, f"s{seed}-{bilder.shape[2]}x{bilder.shape[1]}{name}-allein", bilder, {"art": "entwurf" if a.entwurf else "ganz", "profil": fassung, **info, "modell": kern.LTX[fassung]["name"]}, ton, los)


if __name__ == "__main__":
    main()
