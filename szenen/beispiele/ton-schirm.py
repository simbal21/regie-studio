"""Sound for film-schirm.js, built without a model.

Usage:
node src/cli.js film toene szenen/beispiele/film-schirm.js
.venv/bin/python szenen/beispiele/ton-schirm.py ausgabe/schirm/toene.json ausgabe/schirm/ton/schirm.wav

Steps, landings, catch and handover come from the sound list. Only what the list cannot know is written by hand here: gust, awnings, people.
Then enter in film-schirm.js itself: oton: 0, ton: [{ datei: '<target.wav>', art: 'geraeusch' }] and run film schnitt. No video model runs for this.
Do not use a copy of the scene under another file name: it gets other keys and does not find the computed videos.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "python"))
import klang as k

STAENDE = [(-10.4, 45), (-9.9, -45), (-6.1, 45), (-5.6, -45), (-1.8, 50), (-1.3, -50), (2.5, 50), (3.0, -50)]  # z and direction in degrees


def baue(toene, seed=7):
    dauer, s = toene["sekunden"], k.Spur(toene["sekunden"], seed)
    los, nochmal = k.finde(toene, "los", "schirm")[0]["t"], 9.95
    # Under everything: air, distant people and the gust. It swells until the umbrella tears away, and tugs once more at the end
    s.bett(k.baue_grund(seed, dauer), laut=0.35)
    s.bett(k.baue_gemurmel(seed, dauer))
    s.bett(k.baue_wind(seed, dauer, [(0, 0.05), (1, 0.12), (los, 1), (3.3, 0.75), (5, 0.35), (7.5, 0.2), (9.7, 0.15), (nochmal + 0.1, 0.45), (dauer, 0.2)]))
    for tiefe, grad in STAENDE:  # the gust travels forward at 7 m/s, each awning answers when it gets there
        for i in range(6):
            s.klang(k.baue_tuch(s.z), 1.1 + (tiefe + 12) / 7 + i * 0.21 + s.z.uniform(-0.05, 0.05), grad, laut=0.8 * 0.8**i, name="awning")
    s.alle(k.finde(toene, "schritt"), lambda z: k.baue_schritt(z, "nass"))
    s.klang(k.baue_tuch(s.z), los, 5, laut=3, name="tear-off")  # the sound everything leads up to
    for i in range(7):
        s.klang(k.baue_tuch(s.z), los + 0.13 + i * 0.11 + s.z.uniform(-0.02, 0.02), 10, laut=0.82**i, name="flutter")
    s.alle(k.finde(toene, "stoss", "ausreisser") + k.finde(toene, "griff"), lambda z: k.baue_stoss(z, "tuch"))
    for i in range(3):
        s.klang(k.baue_tuch(s.z), nochmal + i * 0.14, -10, laut=0.9 * 0.8**i, name="gust at the end")
    return s


if __name__ == "__main__":
    toene = json.loads(Path(sys.argv[1]).read_text())
    s = baue(toene)
    k.schreibe(sys.argv[2], s.fertig("hof"), s)
