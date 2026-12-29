"""The inserted job and waiting for a quiet fan in the background process, without a model."""

import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
import dienst
import leise
import speicher


class Modell:
    """Can be weakly referenced, object() cannot."""


class Beiseite(unittest.TestCase):
    def setUp(self):
        try:
            import mlx.core as mx
        except ImportError:
            self.skipTest("only in .venv-video")
        mx.random.seed(1)
        self.werk = w = dienst.Videowerk.__new__(dienst.Videowerk)
        w.k, w.w, w.anfang = None, Modell(), {}
        self.addCleanup(setattr, speicher, "weiche", speicher.weiche)
        self.meine = speicher.weiche = lambda: None

    def schiebe_ein(self):
        with self.werk.beiseite():
            speicher.weiche = lambda: self.werk.lass("wan")
            speicher.weiche()

    def test_benutztes_modell_bleibt_nach_der_vorschau_geladen(self):
        benutzt = self.werk.w
        self.schiebe_ein()
        self.assertIs(self.werk.w, benutzt)
        self.assertIs(speicher.weiche, self.meine, "the interrupted one lets go of its own counterpart again")

    def test_unbenutztes_ist_wirklich_weg(self):
        self.schiebe_ein()
        self.assertIsNone(self.werk.w)


class ZweiFassungen(unittest.TestCase):
    """LTX-2.3 and 2.5 in the same background process: never both loaded, neither swaps its texts."""

    def setUp(self):
        import kette

        class Kern:
            def __init__(self, fassung):
                self.fassung, self.pipe, self.texte, self.mit_ton = fassung, None, {}, False

        self.werk = w = dienst.Videowerk.__new__(dienst.Videowerk)
        w.k, w.w, w.anfang, w.texte, w.kette, w.klasse = None, None, {}, {}, kette, Kern
        self.addCleanup(setattr, speicher, "weiche", speicher.weiche)

    def test_ein_kern_je_fassung_und_nie_zwei(self):
        alt = self.werk.hol()
        alt.texte["a"] = 1
        self.assertIs(self.werk.hol(), alt)
        neu = self.werk.hol("ltx25")
        self.assertEqual((neu.fassung, neu.texte, self.werk.k), ("ltx25", {}, neu))
        self.werk.lass("ltx")
        self.assertIs(self.werk.k, neu, "the other one was meant")
        self.werk.lass("ltx25")
        self.assertIsNone(self.werk.k)
        self.assertEqual(self.werk.hol().texte, {"a": 1}, "encoded texts stay per version")

    def test_eilige_vorschau_mit_anderem_ltx_wartet(self):
        auftrag = lambda *mehr, skript="video.py": {"skript": skript, "argumente": ["x", *mehr]}
        self.assertTrue(self.werk.passt(auftrag("--profil", "ltx25")), "none is loaded yet")
        for hier, dort in (("ltx", "ltx25"), ("ltx25", "ltx")):
            self.werk.hol(hier)
            self.assertTrue(self.werk.passt(auftrag("--entwurf", "--profil", hier)))
            self.assertFalse(self.werk.passt(auftrag("--profil", dort, "--entwurf")))
            self.assertTrue(self.werk.passt(auftrag(skript="nachher.py")), "the light pass needs no model")
        vorgabe = self.werk.kette.VORGABE
        self.werk.hol(vorgabe)
        self.assertTrue(self.werk.passt(auftrag("--entwurf")), "without it the default applies")
        self.werk.hol("ltx" if vorgabe == "ltx25" else "ltx25")
        self.assertFalse(self.werk.passt(auftrag("--entwurf")))


class Leise(unittest.TestCase):
    """REGIE_LEISE=1 waits between two jobs until the fan is quiet. The worker is mocked."""

    def setUp(self):
        ort = tempfile.TemporaryDirectory()
        self.addCleanup(ort.cleanup)
        self.v = v = dienst.Verteiler(Path(ort.name), 0)
        v.arbeiter = mock.Mock(art="video", stempel=dienst.stempel())
        self.mac(3200)
        for p in (mock.patch.object(leise, "lies", lambda: self.werte), mock.patch.dict(os.environ, {"REGIE_LEISE": "1"}), mock.patch("builtins.print")):
            p.start()
            self.addCleanup(p.stop)

    def mac(self, umin, thermal="nominal"):
        self.werte = {"umin": umin if umin == "unknown" else [umin, 0], "watt": 50.0, "thermal": thermal}

    def auftrag(self, name, rang=50):
        dienst.schreibe(self.v.auf(name + ".auftrag.json"), {"modell": "video", "skript": "video.py", "argumente": [], "rang": rang, "erstellt": time.time() * 1000 - 1000})

    def rechnet(self):
        self.v.takt()
        return [a["id"] for a in self.v.laeuft]

    def fertig(self, name):
        self.v.post.put((self.v.arbeiter, {"fertig": name, "code": 0, "fremd": 0, "gewartet": 0, "sekunden": 1, "laden": 0, "laerm": {"proben": 1}}))
        self.v.takt()

    def stand(self):
        return dienst.lies(self.v.auf("stand.json"))

    def nach_einem(self):
        """a is computed, b is queued."""
        self.auftrag("a")
        self.assertEqual(self.rechnet(), ["a"], "nothing to wait for before the first one")
        self.auftrag("b")
        self.assertEqual(self.rechnet(), ["a"])
        self.fertig("a")

    def test_wartet_bis_der_luefter_leise_ist(self):
        self.nach_einem()
        self.assertEqual(self.rechnet(), [])
        self.assertIn("3200 rpm", self.stand()["wartet"])
        self.assertEqual(json.loads(self.v.auf("a.ergebnis.json").read_text())["laerm"], {"proben": 1})
        dienst.schreibe(self.v.auf("dienst.json"), {"pid": 1})
        self.assertRegex(dienst.steuere("stand", self.v.ordner), "waiting for .*3200 rpm, limit 2000.*at most 5 min")
        self.mac(2400)
        self.assertEqual(self.rechnet(), [])
        self.assertIn("3200 rpm", self.stand()["wartet"], "one message per pause, not one per reading")
        self.mac(1900)
        self.assertEqual(self.rechnet(), ["b"])
        self.assertIsNone(self.v.wartet)

    def test_wartet_auch_auf_abkuehlung_aber_nicht_auf_unbekanntes(self):
        self.mac(0, "serious")
        self.nach_einem()
        self.assertEqual(self.rechnet(), [])
        self.mac("unknown", "unknown")
        self.assertEqual(self.rechnet(), ["b"])

    def test_wartet_nicht_ewig(self):
        self.nach_einem()
        self.assertEqual(self.rechnet(), [])
        self.v.laut_seit -= leise.GEDULD
        self.assertEqual(self.rechnet(), ["b"])
        self.v.takt()
        self.assertRegex(self.stand()["hinweis"], "waited 5 min.*3200 rpm")

    def test_eilige_vorschau_wartet_nicht(self):
        self.nach_einem()
        self.assertEqual(self.rechnet(), [])
        self.auftrag("eilig", dienst.VORRANG)
        self.assertEqual(self.rechnet(), ["eilig"])

    def test_zurueckgezogen_waehrend_der_pause(self):
        self.nach_einem()
        self.assertEqual(self.rechnet(), [])
        self.v.auf("b.auftrag.json").unlink()
        self.assertEqual(self.rechnet(), [])
        self.assertIsNone(self.stand()["wartet"])

    def test_ohne_schalter_wie_bisher_nur_ab_serious_eine_meldung(self):
        del os.environ["REGIE_LEISE"]
        self.nach_einem()
        self.v.takt()
        self.assertEqual([a["id"] for a in self.v.laeuft], ["b"])
        self.assertIsNone(self.stand()["hinweis"], "loud alone is not reported")
        self.mac(5700, "serious")
        self.auftrag("c")
        self.fertig("b")
        self.v.takt()
        self.assertEqual([a["id"] for a in self.v.laeuft], ["c"])
        self.assertIn("serious", self.stand()["hinweis"])


if __name__ == "__main__":
    unittest.main()
