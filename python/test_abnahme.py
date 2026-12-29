"""python/abnahme.py on artificial videos: what it must find and what it must leave alone."""
import gzip
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np

import kern
from abnahme import Abnahme, davor, enge, gebiete, spuren, strecken, text, umriss, weite, zusammen


class Blind:
    """Sees depth that sits in the red channel, and people it is told about."""

    def __init__(self, leute=()):
        self.leute, self.nr = leute, -1

    def bild(self, x):
        self.nr += 1
        return {"tiefe": x[..., 0].astype(np.float32) / 255, "leute": [k for von, bis, k in self.leute if von <= self.nr <= bis], "koerper": [], "haende": [], "gesichter": []}

    def etiketten(self, x):
        return {"adult": 1.0}

    def fluesse(self, bilder):
        for _ in bilder[1:]:
            yield np.zeros((16, 24, 2), np.float32)


def lauf(ordner, extra=None, n=25, h=128, b=192):
    """Empty stage with one built box. extra(bilder) changes only the video."""
    ordner = Path(ordner)
    tiefe = np.repeat(np.linspace(30, 120, h)[:, None], b, 1)
    masken = np.zeros((n, h, b), np.uint8)
    masken[:, 50:100, 20:50] = 1
    bild = np.repeat(tiefe[None], n, 0)
    bild[masken == 1] = 220
    bild = np.repeat(bild[..., None], 3, -1).astype(np.uint8)
    kern.schreibe_video(ordner / "tiefe.mp4", bild, 24)
    video = bild + np.random.default_rng(0).integers(0, 12, bild.shape, np.uint8)
    if extra:
        extra(video)
    kern.schreibe_video(ordner / "video-s1.mp4", video, 24)
    (ordner / "video-s1.json").write_text(json.dumps({"profil": "schnell"}))  # only slots start from the colour video, only they are compared with it
    (ordner / "masken.u8.gz").write_bytes(gzip.compress(masken.tobytes()))
    kern.schreibe_video(ordner / "clay.mp4", bild, 24)
    # an arm across the box, so that "where each limb is" is known
    namen = ["hals", "fuss_l", "fuss_r", "ellbogen_l", "ellbogen_r", "hand_l", "hand_r", "knie_l", "knie_r"]
    orte = [[0.2, 0.2], [0.2, 0.75], [0.2, 0.75], [0.13, 0.5], [0.13, 0.5], [0.23, 0.6], [0.23, 0.6], [0.2, 0.6], [0.2, 0.6]]
    (ordner / "gelenke.json").write_text(json.dumps({"objekte": {"kiste": {"namen": namen, "bilder": [[[*p, 0] for p in orte]] * n}}}))
    (ordner / "auftrag.json").write_text(json.dumps({"fps": 24, "bilder": n, "groesse": [b, h], "masken": "masken.u8.gz", "objekte": [{"id": "kiste", "nummer": 1, "genau": "gefuehrt"}]}))
    return ordner, ordner / "video-s1.mp4"


class Rechnen(unittest.TestCase):
    def test_flaechen(self):
        m = np.zeros((20, 30), bool)
        m[2:6, 3:9] = m[10:12, 20:22] = True
        a, b = gebiete(m)
        self.assertEqual((a.sum(), b.sum()), (24, 4))
        self.assertEqual(umriss(a), [3 / 30, 2 / 20, 6 / 30, 4 / 20])
        self.assertEqual(weite(b, 1).sum(), 12)
        self.assertEqual(enge(a, 1).sum(), 8)

    def test_boden_steht_nicht_davor(self):
        x = np.repeat(np.linspace(0, 1, 40)[:, None], 60, 1)
        self.assertLess(davor(x, 27).max(), 1e-6)
        x[10:20, 30:36] += 0.5
        self.assertAlmostEqual(davor(x, 27)[15, 33], 0.5)

    def test_zeit(self):
        self.assertEqual(strecken(np.array([1, 1, 0, 1, 0, 0, 1]), 1), [[0, 3], [6, 6]])
        k = [0.1, 0.1, 0.2, 0.2]
        self.assertEqual([sorted(s) for s in spuren([[(k, 1)], [], [([0.12, 0.1, 0.2, 0.2], 1), ([0.7, 0.7, 0.1, 0.1], 1)]])], [[0, 2], [2]])

    def test_eine_ursache_eine_meldung(self):
        b = lambda art, von, bis, **m: {"art": art, "schwere": 3, "von": von, "bis": bis, "ort": None, "text": art, **m}
        aus = zusammen([b("mensch_fehlt", 0, 2, objekt="a"), b("tempo", 0, 4, objekt="a"), b("tempo", 0, 4, objekt="b"), b("steht", 1, 1), b("steht", 1.1, 1.1)])
        self.assertEqual([(x["art"], x["bis"]) for x in aus], [("mensch_fehlt", 2), ("tempo", 4), ("steht", 1.1)])


class Laeufe(unittest.TestCase):
    def pruefe(self, extra=None, leute=()):
        with tempfile.TemporaryDirectory() as d:
            e = Abnahme(*lauf(d, extra), Blind(leute)).alles()
        return e, {b["art"]: b for b in e["befunde"]}

    def test_sauber(self):
        e, arten = self.pruefe()
        self.assertTrue(e["bestanden"], text(e))
        self.assertEqual(arten, {})
        self.assertGreater(e["zahlen"]["form_da"]["kiste"], 0.8)

    def test_erfundenes_ding(self):
        def dazu(v):
            v[8:, 60:110, 110:140] = 235

        e, arten = self.pruefe(dazu)
        self.assertIn("ding_zuviel", arten, text(e))
        self.assertAlmostEqual(arten["ding_zuviel"]["von"], 8 / 24, delta=0.1)
        self.assertAlmostEqual(arten["ding_zuviel"]["ort"][0], 110 / 192, delta=0.03)

    def test_was_noch_niemand_gemalt_hat_verdeckt_nichts(self):
        """The engine's dust only comes in the effect stage. Until then it excuses nothing the video shows in its place."""
        def dazu(v):
            v[8:, 60:110, 110:140] = 235

        with tempfile.TemporaryDirectory() as d:
            ordner, video = lauf(d, dazu)
            for name in ("tiefe{}.mp4", "masken{}.u8.gz"):
                shutil.copy(ordner / name.format(""), ordner / name.format("-ohne"))
            staub = np.zeros((25, 128, 192), np.uint8)
            staub[:, :, 80:] = 1
            kern.schreibe_video(ordner / "tiefe.mp4", np.repeat(staub[..., None] * 200, 3, -1), 24)
            (ordner / "effekte.u8.gz").write_bytes(gzip.compress(staub.tobytes()))
            a = json.loads((ordner / "auftrag.json").read_text())
            a |= {"fahrplan": 1, "ablauf": [], "objekte": [o | {"zeitlich": []} for o in a["objekte"]], "effektmasken": "effekte.u8.gz", "effekte": [{"id": "staub", "bit": 0, "art": "fest", "stufen": ["effekte"]}], "ohne": {"tiefe": "tiefe-ohne.mp4", "masken": "masken-ohne.u8.gz"}}
            (ordner / "auftrag.json").write_text(json.dumps(a))
            for akte, gefunden in (({}, False), ({"sicht": "umwelt"}, True)):
                video.with_suffix(".json").write_text(json.dumps(akte))
                e = Abnahme(ordner, video, Blind()).alles()
                self.assertEqual("ding_zuviel" in [b["art"] for b in e["befunde"]], gefunden, text(e))

    def mit_fahrplan(self, ordner, effekte, feld):
        """The same run with a plan: feld is the bit field of the effects, their shape is only in the version for later stages."""
        for name in ("tiefe{}.mp4", "masken{}.u8.gz"):
            shutil.copy(ordner / name.format(""), ordner / name.format("-ohne"))
        (ordner / "effekte.u8.gz").write_bytes(gzip.compress(feld.tobytes()))
        a = json.loads((ordner / "auftrag.json").read_text())
        a |= {"fahrplan": 1, "ablauf": [], "objekte": [o | {"zeitlich": []} for o in a["objekte"]], "effektmasken": "effekte.u8.gz", "effekte": effekte, "ohne": {"tiefe": "tiefe-ohne.mp4", "masken": "masken-ohne.u8.gz", "rohfarbe": "rohfarbe-ohne.mp4"}}
        (ordner / "auftrag.json").write_text(json.dumps(a))

    def test_licht_verdeckt_nichts(self):
        def weg(v):
            v[:, 50:100, 20:50] = v[:, 50:100, 60:90]

        for art, gefunden in (("huelle", False), ("licht", True)):
            with tempfile.TemporaryDirectory() as d:
                ordner, video = lauf(d, weg)
                self.mit_fahrplan(ordner, [{"id": "x", "bit": 0, "art": art, "stufen": ["umwelt"]}], np.ones((25, 128, 192), np.uint8))
                e = Abnahme(ordner, video, Blind()).alles()
                self.assertEqual("ding_fehlt" in [b["art"] for b in e["befunde"]], gefunden, (art, text(e)))

    def test_die_welt_wird_ohne_spaetes_verglichen(self):
        """The engine's dust only comes later. A video without it still shows the right world."""
        with tempfile.TemporaryDirectory() as d:
            ordner, video = lauf(d)
            muster = np.repeat(np.random.default_rng(3).integers(0, 2, (1, 32, 48, 1)) * 235, 3, -1).repeat(4, 1).repeat(4, 2).repeat(25, 0).astype(np.uint8)
            for datei in (video, ordner / "rohfarbe-ohne.mp4"):
                kern.schreibe_video(datei, muster, 24)
            kern.schreibe_video(ordner / "rohfarbe.mp4", np.full_like(muster, 200), 24)
            self.mit_fahrplan(ordner, [{"id": "staub", "bit": 0, "art": "fest", "stufen": ["effekte"]}], np.ones((25, 128, 192), np.uint8))
            video.with_suffix(".json").write_text(json.dumps({"sicht": "umwelt", "profil": "schnell"}))
            e = Abnahme(ordner, video, Blind())
            e.welt()
            self.assertGreater(e.zahlen["welt_gleich"], 0.8)

    def test_geplantes_licht_im_gesicht(self):
        """A flash from the plan may brighten a face, without a plan the same picture is an error."""
        def hell(v):
            v[:, 8:40, 20:56] = np.minimum(v[:, 8:40, 20:56].astype(int) * 3, 255)

        for effekte, gefunden in (([], True), ([{"id": "blitz", "bit": 0, "art": "licht", "stufen": ["umwelt"]}], False)):
            with tempfile.TemporaryDirectory() as d:
                ordner, video = lauf(d, hell)
                g = json.loads((ordner / "gelenke.json").read_text())
                o = g["objekte"]["kiste"]
                o["namen"].append("nase")
                o["bilder"] = [[[0.2, 0.35, 0], *b[1:], [0.2, 0.2, 0]] for b in o["bilder"]]  # neck, …, nose
                (ordner / "gelenke.json").write_text(json.dumps(g))
                shutil.copy(ordner / "clay.mp4", ordner / "rohfarbe-ohne.mp4")
                self.mit_fahrplan(ordner, effekte, np.ones((25, 128, 192), np.uint8))
                video.with_suffix(".json").write_text(json.dumps({"sicht": "umwelt", "profil": "schnell"}))
                e = Abnahme(ordner, video, Blind())
                e.gesichter()
                self.assertEqual("gesicht_licht" in [b["art"] for b in e.befunde], gefunden, (e.zahlen, e.befunde))
                if not gefunden:
                    e = Abnahme(ordner, video, Blind())
                    e.auftrag = {k: v for k, v in e.auftrag.items() if k != "fahrplan"}
                    e.gesichter()
                    self.assertIn("gesicht_licht", [b["art"] for b in e.befunde], "the exception does not apply to older runs")

    def test_gebautes_ding_fehlt(self):
        def weg(v):
            v[:, 50:100, 20:50] = v[:, 50:100, 60:90]

        self.assertIn("ding_fehlt", self.pruefe(weg)[1])

    def test_glied_zerfaellt(self):
        def fleck(v):
            v[10:13, 60:85, 28:48] = [40, 200, 60]

        e, arten = self.pruefe(fleck)
        self.assertEqual(arten["glied_aufgeloest"]["schwere"], 2, text(e))
        self.assertAlmostEqual(arten["glied_aufgeloest"]["von"], 10 / 24, delta=0.05)

    def test_fremder_mensch(self):
        e, arten = self.pruefe(leute=[(3, 9, [0.6, 0.2, 0.15, 0.6, 0.9])])
        self.assertFalse(e["bestanden"])
        self.assertIn("appears in the middle of the frame", arten["mensch_zuviel"]["text"])


if __name__ == "__main__":
    unittest.main()
