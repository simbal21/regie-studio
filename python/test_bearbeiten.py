"""bearbeiten.py and nachher.py without a model: what changed between two runs and what gets recomputed."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

import bearbeiten as b
import kern
import licht
import nachher
import regionen


def lauf(masken, look=("rot", "blau"), tiefe=None, effekte=None, **mehr):
    n, h, w = masken.shape
    o = [{"id": i, "nummer": k + 1, "look": l, "genau": "gefuehrt", "zeitlich": []} for k, (i, l) in enumerate(zip("xy", look))]
    return {"bilder": n, "groesse": [w, h], "fps": 24, "global": "g", "ablauf": [], "effekte": [], "objekte": o, **mehr}, masken, np.full(masken.shape, 50, np.uint8) if tiefe is None else tiefe, effekte


class Bearbeiten(unittest.TestCase):
    def setUp(self):
        self.m = np.zeros((17, 128, 256), np.uint8)
        for i in range(17):
            self.m[i, 40:90, 20 + 8 * i : 44 + 8 * i] = 1
        self.m[:, 20:60, 200:230] = 2

    def test_abschnitte(self):
        for n in range(9, 1000, 8):
            t = b.abschnitte(n)
            self.assertEqual((t[0][0], t[-1][1]), (0, n))
            for a, z in t:
                self.assertEqual((z - a - 1) % 8, 0)
                self.assertEqual(a % 8, 0)
                self.assertLessEqual(z - a, b.FENSTER)
            for (_, z), (a, _) in zip(t, t[1:]):
                self.assertGreaterEqual(z - a, b.UEBER)

    def test_kacheln(self):
        for l in range(64, 4097, 64):
            an, g = b.kacheln(l)
            self.assertEqual((an[0], an[-1] + g, g % 64), (0, l, 0))
            for x, y in zip(an, an[1:]):
                self.assertGreaterEqual(x + g - y, 128)

    def test_kaesten_folgen_und_enthalten(self):
        f = self.m == 1
        x, y, w, h = b.kaesten(f, rand=8, kleinste=64)
        self.assertLess(w, 200)
        self.assertGreater(x[-1], x[0])
        self.assertEqual(b.schneide(f, (x, y, w, h)).sum(), f.sum())

    def test_aussen_bitgleich(self):
        alt = np.random.default_rng(0).integers(0, 256, (17, 128, 256, 3), np.uint8)

        class Falsch:
            def rechne(self, *, groesse, quelle, **_):
                return np.zeros((len(quelle), groesse[1], groesse[0], 3), np.uint8)

        a, m, t, _ = lauf(self.m)
        neu, info = b.teil(Falsch(), alt, m, a, t, m == 1, rand=8)
        weit = kern.weite(m == 1, 60)
        self.assertTrue(np.array_equal(neu[~weit], alt[~weit]))
        self.assertLess(neu[m == 1].mean(), 40)

    def test_unterschied(self):
        a = lauf(self.m)
        self.assertFalse(b.unterschied(a, lauf(self.m))[0].any())
        frei, grund = b.unterschied(a, lauf(self.m, ("rot", "gruen")))
        self.assertTrue(np.array_equal(frei, self.m == 2), grund)
        m = self.m.copy()
        m[m == 2] = 0
        m[:, 70:110, 200:230] = 2
        frei, _ = b.unterschied(a, lauf(m))
        self.assertTrue(np.array_equal(frei, (self.m == 2) | (m == 2)))
        self.assertIsNone(b.unterschied(a, lauf(self.m, **{"global": "nacht"}))[0])
        frei, grund = b.unterschied(a, lauf(self.m, details={"hinten": ["a yellow door"], "vorn": []}))
        self.assertIsNone(frei)
        self.assertIn("set dressing", grund[0])
        self.assertFalse(b.unterschied(a, lauf(self.m, details={"vorn": []}))[0].any())
        self.assertIsNone(b.unterschied(a, lauf(self.m, tiefe=np.full(m.shape, 90, np.uint8)))[0])
        nur_licht = lauf(self.m, effekte=None)
        nur_licht[0]["effekte"] = [{"id": "l", "bit": 0, "art": "licht", "stuecke": []}]
        self.assertFalse(b.unterschied(a, nur_licht)[0].any())

    def test_licht_zaehlt_sobald_es_ein_modell_malt(self):
        hell = np.zeros(self.m.shape, np.uint8)
        hell[4:9, :, 128:] = 1
        for mehr, grund in (({"fahrplan": 1}, ["effects"]), ({}, [])):
            alt, neu = (lauf(self.m, effekte=hell, **mehr) for _ in range(2))
            for l, text in ((alt, "an orange flash"), (neu, "a blue flash")):
                l[0]["effekte"] = [{"id": "l", "bit": 0, "art": "licht", "stuecke": [{"text": text, "von": 0.2, "bis": 0.4}]}]
            frei, gruende = b.unterschied(alt, neu)
            self.assertEqual(gruende, grund)
            self.assertTrue(np.array_equal(frei, hell > 0) if grund else not frei.any(), "only where it falls is computed anew")
            self.assertEqual(b.unterschied(alt, alt)[1], [])

    def test_alter_lauf_gegen_denselben_neu_gerenderten(self):
        """New runs also write the assignment per stage and list lights. That alone is not a change."""
        rauch = np.zeros(self.m.shape, np.uint8)
        rauch[4:9, 90:120, 128:] = 1
        def einer(look, neu):
            mit = {"stufen": ["umwelt"]} if neu else {}
            zeile = lambda text: {"text": text, "art": "handlung", "von": 0, "bis": 1, **mit}
            e = [{"id": "r", "bit": 0, "art": "huelle", "stuecke": [], **mit, **({"tiefe": "effekt-r.mkv"} if neu else {})}]
            l = lauf(self.m, look, effekte=rauch | 2 * neu, ablauf=[zeile("wind")], **({"fahrplan": 1} if neu else {}))
            l[0]["effekte"] = e + [{"id": "l", "bit": 1, "art": "licht", "stuecke": [], **mit}] * neu
            l[0]["objekte"][0]["zeitlich"] = [zeile("winkt")]
            return l
        self.assertEqual(b.unterschied(einer(("rot", "blau"), False), einer(("rot", "blau"), True))[1], [])
        frei, gruende = b.unterschied(einer(("rot", "blau"), False), einer(("rot", "gruen"), True))
        self.assertEqual(gruende, ["y: description"])
        self.assertTrue(np.array_equal(frei, self.m == 2))

    def test_unterschied_sieht_kleidung_bild_und_farbe(self):
        a = lauf(self.m)
        for feld, alt, neu in (("besetzung", "white shirt", "red shirt"), ("bilder", ["a.png"], ["b.png"]), ("details", ["dent"], ["rust"])):
            x, y = lauf(self.m), lauf(self.m)
            x[0]["objekte"][1][feld], y[0]["objekte"][1][feld] = alt, neu
            self.assertFalse(b.unterschied(x, x)[0].any())
            for von, nach in ((x, y), (a, y)):
                frei, grund = b.unterschied(von, nach)
                self.assertTrue(np.array_equal(frei, self.m == 2), feld)
                self.assertEqual(grund, ["y: reference image" if feld == "bilder" else "y: description"])
        # colour is only in the raw version. Everything moves along a little because the exposure follows the shot
        grau = np.random.default_rng(2).integers(97, 104, (*self.m.shape, 3), np.uint8)
        rot = grau + np.uint8(4)
        self.assertEqual(b.unterschied(a, lauf(self.m), (grau, rot))[1], [])
        rot[self.m == 2] = (180, 90, 90)
        frei, grund = b.unterschied(a, lauf(self.m), (grau, rot))
        self.assertTrue(np.array_equal(frei, self.m == 2))
        self.assertEqual(grund, ["y: colour"])
        self.assertEqual(b.unterschied(a, lauf(self.m), (None, rot))[1], [])  # old run without a raw version
        # blond instead of brown hair: measured in the wide shot 4.8 % of the figure, on the picture alone it would slip through. The scene names it
        haar = grau.copy()
        haar[:, 20:22, 200:230] = 200
        self.assertEqual(b.unterschied(a, lauf(self.m), (grau, haar))[1], [])
        self.assertEqual(b.unterschied(a, lauf(self.m), (grau, haar), ({"x": [None], "y": ["#4a3424"]}, {"x": [None], "y": ["#d8b060"]}))[1], ["y: colour"])
        self.assertEqual(b.unterschied(a, lauf(self.m), (grau, grau), ({}, {"x": [None], "y": ["#d8b060"]}))[1], [])  # old run without szene.json
        # A puddle lies on no object and has no depth, on the ground the colour is not compared
        self.assertEqual(b.unterschied(a, lauf(self.m), (grau, grau), ({None: [None, None]}, {None: [[1], None]})), (None, ["puddles or steam"]))
        # whoever moves differently only in part of the frames is only recomputed there
        m, bewegt = self.m.copy(), grau.copy()
        m[12:, 58:62, 200:230], bewegt[12:, 20:62, 200:230] = 2, 200
        frei, grund = b.unterschied(a, lauf(m), (grau, bewegt))
        self.assertEqual((grund, frei[:12].any(), frei[12:].any()), (["y: position or shape"], False, True))

    def test_teil_nennt_die_kleidung(self):
        a, m, t, _ = lauf(self.m)
        a["objekte"][0]["besetzung"], gesagt = "red shirt", []

        class Falsch:
            def rechne(self, *, text, groesse, quelle, **_):
                gesagt.extend(s for s, _ in text.stuecke)
                return np.zeros((len(quelle), groesse[1], groesse[0], 3), np.uint8)

        b.teil(Falsch(), np.zeros((17, 128, 256, 3), np.uint8), m, a, t, m == 1, rand=8)
        self.assertIn("rot, red shirt.", gesagt)

    def test_effekttext_nur_in_form_und_zeit(self):
        e = np.zeros(self.m.shape, np.uint8)
        e[:, 64:, :64] = 1 << 3
        a = lauf(self.m)[0] | {"effekte": [{"id": "r", "bit": 3, "art": "huelle", "stuecke": [{"text": "smoke", "von": 0.4, "bis": 0.7}]}], "ablauf": [{"text": "rain", "art": "handlung", "von": 0, "bis": 0.7}]}
        _, st = regionen.text_aus(a, self.m, effekte=e)
        st = dict(st)
        g = st["smoke."](3, 4, 8)
        self.assertEqual(g[0].sum(), 0)
        self.assertEqual((g[2, 2:, :2].min(), g[2, :2].max(), g[2, :, 2:].max()), (1, 0, 0))
        self.assertEqual(st["rain."](3, 4, 8).shape, (3, 4, 8))

    def test_licht(self):
        v = np.random.default_rng(1).integers(0, 256, (2, 8, 8, 3), np.uint8)
        p = np.zeros_like(v)
        p[1, :4] = 255
        aus = licht.auflegen(v, p, {"max": 4, "gamma": 2.2})
        self.assertTrue(np.array_equal(aus[0], v[0]) and np.array_equal(aus[1, 4:], v[1, 4:]))
        self.assertTrue((aus[1, :4] >= v[1, :4]).all() and aus[1, :4].mean() > v[1, :4].mean())

    def test_licht_behaelt_art_und_startwert(self):
        """film alles sees from the record what was changed by hand. New light under the same name must not delete that."""
        with tempfile.TemporaryDirectory() as ort:
            v, abgelegt = Path(ort) / "video-s1-mann5.mp4", []
            v.with_suffix(".json").write_text(json.dumps({"art": "objekt", "seed": 5, "aus": "video-s1.mp4", "profil": "schnell"}))
            l = nachher.laeufe.Lauf(Path(ort), {}, None, None, None)
            with mock.patch.object(sys, "argv", ["nachher.py", "licht", ort]), mock.patch.object(nachher.laeufe, "oeffne", return_value=l), mock.patch.object(nachher, "video_von", return_value=(v, v, None)), \
                    mock.patch.object(nachher.laeufe, "ablegen", side_effect=lambda l, name, bilder, akte, *_: abgelegt.append((name, akte))):
                nachher.main()
                l.auftrag["fahrplan"] = 1
                with self.assertRaisesRegex(SystemExit, "a model paints"):
                    nachher.main()
            self.assertEqual(len(abgelegt), 1, "only older runs have a light pass")
            self.assertEqual(abgelegt[0][0], "s1-mann5")
            self.assertEqual({k: abgelegt[0][1][k] for k in ("art", "seed", "profil")}, {"art": "objekt", "seed": 5, "profil": "schnell"})

    def test_aendern_sagt_was_das_modell_nicht_sieht(self):
        """New colour or new reference image: computing goes by text and depth. Without the note the result would look like success."""
        for grund, sagt in (("y: colour", True), ("y: reference image", True), ("y: description", False)):
            l, aus = mock.Mock(masken=self.m, farbe=None), io.StringIO()
            with mock.patch.object(sys, "argv", ["nachher.py", "aendern", "a", "b"]), mock.patch.object(nachher.laeufe, "oeffne", return_value=l), mock.patch.object(nachher.kern, "Kern"), contextlib.redirect_stdout(aus), \
                    mock.patch.object(nachher, "video_von", return_value=(Path("video-s1.mp4"), None, np.zeros((*self.m.shape, 3), np.uint8))), mock.patch.object(nachher.laeufe, "ablegen"), \
                    mock.patch.object(nachher.bearbeiten, "unterschied", return_value=(self.m == 2, [grund])), mock.patch.object(nachher.bearbeiten, "teil", return_value=(None, {})):
                nachher.main()
            self.assertEqual("does not see \"farbe\" and reference images" in aus.getvalue(), sagt, grund)

    def test_falsche_angaben_enden_mit_einem_satz(self):
        l = nachher.laeufe.Lauf(Path("x"), {"fps": 24, "objekte": [{"id": "mann", "nummer": 1}]}, self.m, None, None)
        for args, sagt in ((["objekt", "a"], "an object"), (["zeit", "a", "1"], "from and to"), (["aendern", "a"], "the new run"), (["zeit", "a", "5", "6"], "not inside the video, it lasts 0.7 s"), (["gross", "a", "--nur", "baum"], "Available: mann")):
            aus = io.StringIO()
            with mock.patch.object(sys, "argv", ["nachher.py", *args]), mock.patch.object(nachher.laeufe, "oeffne", return_value=l), mock.patch.object(nachher.laeufe, "sicht", side_effect=lambda l, _: l), mock.patch.object(nachher.kern, "Kern"), \
                    mock.patch.object(nachher, "video_von", return_value=(Path("video-s1.mp4"), None, np.zeros((*self.m.shape, 3), np.uint8))), mock.patch.object(nachher.laeufe, "herkunft", return_value={}), \
                    contextlib.redirect_stderr(aus), self.assertRaises(SystemExit) as ende:
                nachher.main()
            self.assertIn(sagt, aus.getvalue() + str(ende.exception), args)

    def test_gesetzt_steht_nur_in_der_szene(self):
        with tempfile.TemporaryDirectory() as ort:
            l = nachher.laeufe.Lauf(Path(ort), {}, None, None, None)
            self.assertEqual(l.gesetzt, {})
            for alt in ({"objekte": [{"id": "mann", "farbe": "#888888"}]}, {"fuellung": "narrow lane"}):
                (Path(ort) / "szene.json").write_text(json.dumps(alt))
                self.assertEqual(l.gesetzt, {})
            (Path(ort) / "szene.json").write_text(json.dumps({"dampf": [1], "objekte": {"mann": {"form": "person.man", "haarfarbe": "#d8b060"}, "kiste": {"farbe": "#888888"}}}))
            self.assertEqual(l.gesetzt, {None: [None, [1]], "mann": [None, "#d8b060"], "kiste": ["#888888", None]})

    def test_kopf(self):
        k = b.koepfe(self.m, 1)
        self.assertTrue(k[0, 41, 30] and not k[0, 60, 30])


if __name__ == "__main__":
    unittest.main()
