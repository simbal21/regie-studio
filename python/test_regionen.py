"""regionen.py without a model: masks, weights and crops. All Python tests: python -m unittest discover -s python"""

import unittest

import numpy as np

import regionen as r


class Regionen(unittest.TestCase):
    def setUp(self):
        self.m = np.zeros((17, 64, 96), np.uint8)  # 3 latent steps, 2x3 cells
        self.m[:, :32, :32] = 1
        self.m[:, 32:, 64:] = 2

    def test_deckung_trifft_felder(self):
        d = r.deckung(self.m == 1, 3, 2, 3)
        self.assertEqual(d.shape, (3, 2, 3))
        self.assertTrue((d[:, 0, 0] == 1).all())
        self.assertEqual(d.sum(), 3)

    def test_zeitliche_zuordnung(self):
        m = np.zeros((17, 64, 96), bool)
        m[9] = True  # first frame of the third step
        self.assertEqual(r.deckung(m, 3, 2, 3).max(axis=(1, 2)).tolist(), [0, 0, 1])

    def test_abzug_nur_ausserhalb(self):
        d = r.deckung(self.m == 1, 3, 2, 3)
        a = r.abzug([(4, 7, d)], 3, 2, 3, 20, 10, staerke=8)
        self.assertEqual(a[0, 4:7].tolist(), [0, 0, 0])
        self.assertEqual(a[1, 4:7].tolist(), [-8, -8, -8])
        self.assertEqual(np.abs(a[:, :4]).sum() + np.abs(a[:, 7:]).sum(), 0)  # global text free
        self.assertEqual(np.abs(a[18:]).sum(), 0)  # appended reference cells free

    def test_objekte_trennen(self):
        s = [(0, 2, r.deckung(self.m == 1, 3, 2, 3)), (2, 4, r.deckung(self.m == 2, 3, 2, 3))]
        a = r.abzug(s, 3, 2, 3, 18, 6)
        self.assertEqual((a[0, 0], a[0, 2]), (0, -8))
        self.assertEqual((a[5, 0], a[5, 2]), (-8, 0))

    def test_falsche_eingaben(self):
        with self.assertRaises(ValueError):
            r.deckung(self.m == 1, 4, 2, 3)
        with self.assertRaises(ValueError):
            r.abzug([(3, 12, None)], 3, 2, 3, 18, 10)
        with self.assertRaises(ValueError):
            r.abzug([(3, 6, None), (5, 8, None)], 3, 2, 3, 18, 10)

    def test_zeitfenster(self):
        f = r.zeitfenster(1.0, 2.0, 13, 24)
        self.assertEqual((f[0], f[-1]), (0, 0))
        self.assertGreater(f.sum(), 2)
        self.assertEqual(r.zeitfenster(1.01, 1.02, 13, 24).sum() >= 1, True)

    def test_anderes_seitenverhaeltnis_wird_abgelehnt(self):
        with self.assertRaises(ValueError):
            r.auf_groesse(self.m, 64, 64)
        self.assertEqual(r.auf_groesse(self.m, 32, 48).shape, (17, 32, 48))

    def test_rechteck_umschliesst(self):
        m = np.zeros((1, 64, 64), np.uint8)
        m[0, 5, 5] = m[0, 20, 40] = 3
        self.assertEqual(r.rechtecke(m, 3).sum(), 16 * 36)

    def test_ort_in_worten(self):
        m = np.zeros((9, 64, 96), np.uint8)
        for i in range(9):
            m[i, 10:40, 5 + i * 8 : 25 + i * 8] = 1
        a = {"global": "g", "objekte": [{"id": "a", "nummer": 1, "look": "a red ball", "zeitlich": []}]}
        self.assertEqual(r.mit_ort(a, m), "g. a red ball starts on the far left side of the frame, then is on the far right side.")
        self.assertIn("then is on the far right side, then on the far left side.", r.mit_ort(a, np.concatenate([m, m[::-1]])))
        self.assertEqual(r.mit_ort(a, m[4:5]), "g. a red ball in the center of the frame.")

    def test_fuer_stufe_nennt_nichts_spaeteres(self):
        zeile = lambda text, *stufen: {"text": text, "art": "handlung", "von": 0, "bis": 1, "stufen": list(stufen)}
        a = {"global": "a yard", "voll": "a yard. dust. a flash", "plan": [{"was": "dust"}], "ablauf": [zeile("quiet", "umwelt", "oberflaeche"), zeile("dust", "effekte"), zeile("boom", "ton")],
             "objekte": [{"id": "a", "nummer": 1, "look": "a woman", "zeitlich": [zeile("ducks", "umwelt"), zeile("dust on her", "effekte")]}], "effekte": [zeile("dust", "effekte"), zeile("haze", "umwelt", "effekte")]}
        nennt = lambda x: [[z["text"] for z in l] for l in (x["ablauf"], x["objekte"][0]["zeitlich"], x["effekte"])]
        for stufe, soll in (("umwelt", [["quiet"], ["ducks"], ["haze"]]), ("oberflaeche", [["quiet"], [], []]), ("effekte", [["dust"], ["dust on her"], ["dust", "haze"]]), ("ton", [["boom"], [], []])):
            s = r.fuer_stufe(a | {"fahrplan": 1}, stufe)
            self.assertEqual(nennt(s), soll, stufe)
            self.assertEqual((s["global"], s["objekte"][0]["look"], "voll" in s, "plan" in s), ("a yard", "a woman", False, False))
        self.assertNotIn("dust", str(r.fuer_stufe(a | {"fahrplan": 1}, "umwelt")))
        self.assertEqual(len(a["ablauf"]), 3, "the whole job stays")
        self.assertIs(r.fuer_stufe(a, "umwelt"), a)

    def test_tausch_nur_aussehen(self):
        o = lambda i, n, l: {"id": i, "nummer": n, "look": l, "zeitlich": [{"art": "handlung", "text": "x" + i, "von": 0, "bis": 1}]}
        _, s = r.bausteine({"global": "g", "objekte": [o("a", 1, "rot"), o("b", 2, "blau")]}, ("a", "b"))
        self.assertEqual(s, [("blau.", 1, None), ("rot.", 2, None), ("xa.", 1, (0, 1)), ("xb.", 2, (0, 1))])


if __name__ == "__main__":
    unittest.main()
