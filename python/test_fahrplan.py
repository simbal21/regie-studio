"""Assignment per stage without a model: cut of the run, light as a hint, storing, view in fahrplan.py."""

import contextlib
import gzip
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

import bearbeiten
import fahrplan
import kern
import kette
import lauf as laeufe
import licht

N, H, B = 17, 64, 96
GRUND = ["umwelt", "oberflaeche", "menschen"]
SPAET = ("rolling wall of dust", "orange flash", "deep explosion", "dust settles on her")  # the base does not learn of it
FRUEH = ("quiet yard", "she flinches", "thin smoke")


def lege(ordner, frueh=True, alt=False):
    """Small run as from the engine: dust ("fest") and flash come late, the thin smoke already belongs to the base. alt: a run from before the plan."""
    ordner = Path(ordner)
    grau = lambda wert: np.full((N, H, B, 3), wert, np.uint8)
    for name, wert in (("tiefe", 200), ("tiefe-ohne", 40), ("rohfarbe", 220), ("rohfarbe-ohne", 90)):
        kern.schreibe_video(ordner / f"{name}.mp4", grau(wert), 24)
    masken, effekte, hell = np.zeros((N, H, B), np.uint8), np.zeros((N, H, B), np.uint8), grau(0)
    masken[:, 16:48, 8:40] = 1
    zip_ = lambda name, x: (ordner / name).write_bytes(gzip.compress(x.tobytes()))
    zip_("masken-ohne.u8.gz", masken)
    masken[8:, :, 32:64], effekte[8:, :, 32:64] = 2, 1  # the dust is in front of the woman
    effekte[:, :16] |= 2
    zip_("masken.u8.gz", masken)
    zip_("effekte.u8.gz", effekte)
    hell[8:12, :, 48:] = (200, 120, 40)
    kern.schreibe_video(ordner / "licht.mkv", hell, 24)
    tief = np.zeros((N, H, B // 2), "<u2")  # half size, the nearest surface at the top, the farthest at the bottom
    tief[8:, : H // 2, 16:32], tief[8:, H // 2 :, 16:32] = 65535, 13107
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray16le", "-s", f"{B // 2}x{H}", "-r", "24", "-i", "-", "-c:v", "ffv1", str(ordner / "effekt-staub.mkv")], input=tief.tobytes(), check=True)

    def effekt(id, bit, art, text, stufen, start, dauer, **mehr):
        return {"id": id, "bit": bit, "art": art, "stufen": stufen, "start": start, "anstieg": 0, "halten": dauer, "abklingen": 0, "stuecke": [{"text": text, "von": start, "bis": start + dauer}], **mehr}

    zeile = lambda text, art, stufen: {"text": text, "art": art, "von": 0, "bis": 0.7, "stufen": stufen}
    a = {"fps": 24, "seed": 1, "bilder": N, "groesse": [B, H], "masken": "masken.u8.gz", "effektmasken": "effekte.u8.gz", "licht": {"datei": "licht.mkv", "max": 4, "gamma": 2.2},
         "ohne": {"tiefe": "tiefe-ohne.mp4", "masken": "masken-ohne.u8.gz", "rohfarbe": "rohfarbe-ohne.mp4"}, "global": "a yard", "voll": "a yard. a rolling wall of dust", "plan": [{"was": "deep explosion"}], "details": {},
         "objekte": [{"id": "frau", "nummer": 1, "genau": "gefuehrt", "person": True, "look": "a woman", "zeitlich": [zeile("she flinches", "handlung", GRUND), zeile("dust settles on her", "look", ["effekte"])]}],
         "ablauf": [zeile("quiet yard", "handlung", GRUND), zeile("a deep explosion", "ton", ["ton"])],
         "effekte": [effekt("staub", 0, "fest", "a rolling wall of dust", ["effekte"], 8 / 24, 8 / 24, form="kugel", tiefe="effekt-staub.mkv"), effekt("blitz", 2, "licht", "an orange flash", ["effekte"], 8 / 24, 3 / 24)],
         "fahrplan": 1}
    if frueh:
        a["effekte"].append(effekt("rauch", 1, "huelle", "thin smoke", GRUND, 0, 16 / 24, form="saeule"))
    if alt:
        del a["fahrplan"], a["ohne"]
    (ordner / "auftrag.json").write_text(json.dumps(a))
    return laeufe.oeffne(ordner)


class Ordner(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.ordner = Path(t.name)


class Zuschnitt(Ordner):
    def test_grundlage_sieht_nichts_spaeteres(self):
        l = lege(self.ordner)
        u, o, e = (l.fuer(s) for s in ("umwelt", "oberflaeche", "effekte"))
        self.assertTrue(u.masken is o.masken and u.tiefe is o.tiefe, "the base stages share one picture")
        self.assertEqual((set(np.unique(u.masken)), u.auftrag["masken"]), ({0, 1}, "masken-ohne.u8.gz"))
        self.assertLess(u.tiefe.max(), 60)
        self.assertEqual((u.datei("rohfarbe").name, u.datei("tiefe").name, u.datei("rohfarbe-scharf")), ("rohfarbe-ohne.mp4", "tiefe-ohne.mp4", None))
        self.assertTrue(u.farbe.max() < 110 and u.scharf.max() < 110)
        self.assertTrue(e.masken is l.masken and e.tiefe is l.tiefe, "the effect stage sees everything")
        self.assertEqual(e.datei("rohfarbe").name, "rohfarbe.mp4")

    def test_effekte_und_was_fehlt(self):
        l = lege(self.ordner)
        u, e = l.fuer("umwelt"), l.fuer("effekte")
        self.assertEqual([np.bitwise_or.reduce(x.effekte, None) for x in (l, u, e)], [0b111, 0b010, 0b101])
        self.assertEqual((u.fehlt, e.fehlt, l.fehlt), (["staub", "blitz"], ["rauch"], []))
        np.testing.assert_array_equal(u.im_video, l.effekte & 0b010)
        self.assertIs(l.im_video, l.effekte)
        self.assertTrue(u.fuer("umwelt") is u and u.fuer("effekte") is e, "from a cut you can get back to everything")

    def test_malt_die_grundlage_keinen_effekt(self):
        u = lege(self.ordner, frueh=False).fuer("umwelt")
        self.assertIsNone(u.effekte)
        self.assertFalse(u.im_video.any())

    def test_alter_lauf_bleibt_ganz(self):
        l = lege(self.ordner, alt=True)
        self.assertIs(l.fuer("umwelt"), l)
        self.assertEqual((l.datei("rohfarbe").name, l.fehlt, np.bitwise_or.reduce(l.effekte, None)), ("rohfarbe.mp4", [], 0b011))
        self.assertIs(l.im_video, l.effekte)

    def test_anderer_spaeter_effekt_laesst_das_video_stehen(self):
        l, n = lege(self.ordner), lege(self.ordner)
        n.auftrag["effekte"][0]["stuecke"][0]["text"], n.effekte[:] = "a wall of black smoke", n.effekte & 0b110
        gruende = lambda stufe: bearbeiten.unterschied(l.fuer(stufe).vier, n.fuer(stufe).vier)[1]
        self.assertEqual((gruende("umwelt"), gruende("effekte")), ([], ["effects"]))

    def test_die_akte_sagt_wie_ein_video_entstand(self):
        l, v = lege(self.ordner), self.ordner / "video-x.mp4"
        self.assertIs(laeufe.sicht(l, v), l)
        v.with_suffix(".json").write_text(json.dumps({"sicht": "umwelt"}))
        self.assertIs(laeufe.sicht(l, v), l.fuer("umwelt"))


class Licht(Ordner):
    def felder(self, feld, bild=(47, 48), **mehr):
        """Two lights one after the other on one map. On the left just below a tenth of the base light, on the right just above."""
        x = np.zeros((N, 8, 16, 3), np.uint8)
        x[..., :8, 0], x[..., 8:, 0] = bild
        kern.schreibe_video(self.ordner / "licht.mkv", x, 24)
        zeit = lambda start, *z: dict(zip(("start", "anstieg", "halten", "abklingen"), (t / 24 for t in (start, *z))))
        a = {"fps": 24, "licht": {"datei": "licht.mkv", "max": 4, "gamma": 2.2}, "effekte": [{"id": "a", "bit": 1, "art": "licht", **zeit(0, 0, 4, 0)}, {"id": "b", "bit": 7, "art": "licht", **zeit(8, 2, 2, 2)}, {"id": "c", "bit": 0, "art": "huelle"}], "fahrplan": 1}
        return licht.felder(self.ordner, a | mehr, feld)

    def test_jedes_licht_in_seiner_zeit_ab_der_schwelle(self):
        f = self.felder(None)
        self.assertEqual((f.dtype, f.shape), (np.uint8, (N, 8, 16)))
        self.assertFalse(f[..., :8].any())
        self.assertEqual(f[:, 0, 8].tolist(), [2] * 5 + [0] * 3 + [128] * 7 + [0] * 2)
        self.assertFalse(self.felder(None, (0, 0)).any(), "black is never lit")

    def test_langes_licht_braucht_kaum_speicher(self):
        import tracemalloc

        x = np.full((N, 256, 384, 3), 90, np.uint8)
        kern.schreibe_video(self.ordner / "licht.mkv", x, 24)
        a = {"fps": 24, "licht": {"datei": "licht.mkv", "max": 4, "gamma": 2.2}, "effekte": [{"id": "a", "bit": 3, "art": "licht", "start": 0, "anstieg": 0, "halten": 9, "abklingen": 0}], "fahrplan": 1}
        with mock.patch.object(licht, "kern", mock.Mock(wraps=kern, lies_video=lambda *_: (x, 24))):
            tracemalloc.start()
            f = licht.felder(self.ordner, a, None)
            spitze = tracemalloc.get_traced_memory()[1]
            tracemalloc.stop()
        self.assertTrue((f == 8).all())
        self.assertLess(spitze, 6 * f.nbytes, "bool << int would give eight bytes per pixel")

    def test_formen_bleiben_stehen(self):
        e = np.ones((N, 8, 16), np.uint8)
        f = self.felder(e)
        self.assertEqual((f[0, 0, 0], f[0, 0, 8], f[9, 0, 8]), (1, 3, 129))
        self.assertTrue((e == 1).all(), "the engine's own bit field stays as it is")

    def test_ohne_fahrplan_unveraendert(self):
        e = np.ones((N, 8, 16), np.uint8)
        self.assertIs(self.felder(e, fahrplan=None), e)
        self.assertIsNone(self.felder(None, fahrplan=None))
        self.assertIsNone(self.felder(None, effekte=[]))

    def test_lichtpass_nur_fuer_aeltere_laeufe(self):
        self.assertEqual([licht.an(a) for a in ({"licht": {"max": 4}}, {"licht": {"max": 4}, "fahrplan": 1}, {}, {"fahrplan": 1})], [True, False, False, False])


class Ablegen(Ordner):
    def ablegen(self, l):
        aus = io.StringIO()
        with contextlib.redirect_stdout(aus):
            v = laeufe.ablegen(l, "x", np.full((N, H, B, 3), 90, np.uint8), {"art": "ganz"})
        return kern.lies_video(v)[0], json.loads(v.with_suffix(".json").read_text()), aus.getvalue(), (self.ordner / "ohne-licht-x.mp4").exists()

    def test_neuer_lauf_ohne_lichtpass_nennt_was_fehlt(self):
        l = lege(self.ordner)
        bild, akte, sagt, davor = self.ablegen(l.fuer("umwelt"))
        self.assertLess(np.abs(bild.astype(int) - 90).max(), 6)
        self.assertEqual((akte["sicht"], akte["fehlt"], davor), ("umwelt", ["staub", "blitz"], False))
        self.assertIn("not in the video yet: staub, blitz.", sagt)
        bild, akte, sagt, davor = self.ablegen(l)  # one model for everything
        self.assertLess(np.abs(bild.astype(int) - 90).max(), 6)
        self.assertEqual(("sicht" in akte, "fehlt" in akte, "NOTE" in sagt, davor), (False, False, False, False))

    def test_alter_lauf_behaelt_seinen_lichtpass(self):
        bild, akte, sagt, davor = self.ablegen(lege(self.ordner, alt=True))
        self.assertGreater(bild[9, 32, 80].mean(), 115)
        self.assertLess(np.abs(bild[2].astype(int) - 90).max(), 6)
        self.assertEqual(("sicht" in akte, "NOTE" in sagt, davor), (False, False, True))


class Ansicht(Ordner):
    """python/fahrplan.py: what is shown there went into the model exactly so."""

    def eingaben(self, l, profil):
        return {name: fahrplan.eingabe(l, profil, name, einst) for name, einst in kette.PROFILE[profil]}

    def test_texte_je_stufe(self):
        l, alles = lege(self.ordner), lambda t: " ".join([t.kopf, *(s for s, _ in t.stuecke)])
        for profil in ("schnell", "wan"):
            for name, (bilder, _, text) in self.eingaben(l, profil).items():
                self.assertEqual([[t in alles(text) for t in x] for x in (FRUEH, SPAET)], [[True] * 3, [False] * 4], (profil, name))
                self.assertLess(bilder.max(), 110, "image without dust")
        self.assertLess(self.eingaben(l, "schnell")["umwelt"][1].max(), 60, "depth without dust")
        with mock.patch.object(kette, "im_format", lambda *_: (192, 128)):  # the small run fits no format exactly
            bilder, tiefe, text = self.eingaben(l, "ltx")["umwelt"]
        self.assertEqual([[t in alles(text) for t in x] for x in (FRUEH, SPAET)], [[True] * 3, [False] * 4])
        self.assertTrue(bilder is None and tiefe.max() < 60, "from noise, depth without dust")

    def test_lange_einstellung_ganz(self):
        """The model computes over 4 s in sections, the view still shows all frames and texts."""
        l, n = lege(self.ordner), 121
        u = l.fuer("umwelt")
        u.auftrag["bilder"], u.masken, u.tiefe, u.effekte = n, *(np.repeat(x[:1], n, 0) for x in (u.masken, u.tiefe, u.effekte))
        u.auftrag["ablauf"].append({"text": "a door slams", "art": "handlung", "von": 4.5, "bis": 5, "stufen": GRUND})
        kern.schreibe_video(self.ordner / "rohfarbe-ohne.mp4", np.full((n, H, B, 3), 90, np.uint8), 24)
        bilder, tiefe, text = fahrplan.eingabe(l, "schnell", "umwelt", {"breite": 192, "takt": "voll"})
        self.assertEqual((len(bilder), len(tiefe)), (n, n))
        self.assertIn("a door slams.", [t for t, _ in text.stuecke])

    def test_tiefe_eines_effekts(self):
        l = lege(self.ordner)
        staub, blitz, _ = l.auftrag["effekte"]
        vorn, hinten = l.effekttiefe(staub)
        self.assertEqual((vorn.shape, vorn[7].max(), vorn[9, 0, 20], vorn[9, 0, 0]), ((N, H // 2, B // 2), 0, 1, 0))
        self.assertAlmostEqual(float(hinten[9, 0, 20]), 0.2, places=4)
        self.assertIsNone(l.effekttiefe(blitz))

    def test_bericht_und_bogen(self):
        from PIL import Image

        lege(self.ordner)
        aus = io.StringIO()
        with mock.patch.object(sys, "argv", ["fahrplan.py", str(self.ordner), "--profil", "schnell"]), contextlib.redirect_stdout(aus):
            fahrplan.main()
        stufen, spaeter = aus.getvalue().split("\nEffects:", 1)
        self.assertEqual(stufen.count("Learns nothing of: staub, blitz"), 2)
        self.assertTrue(all(t not in stufen for t in SPAET) and all(t in spaeter for t in SPAET), aus.getvalue())
        self.assertIn("rohfarbe-ohne.mp4, depth: tiefe-ohne.mp4, outlines: masken-ohne.u8.gz", stufen)
        self.assertIn("licht.mkv, only as a hint", spaeter)
        with Image.open(self.ordner / "fahrplan.png") as b:
            self.assertEqual(b.size, (5 * 384, 4 * (256 + 26)), "image and depth of the first stage, depth of the dust, hint for the light")


if __name__ == "__main__":
    unittest.main()
