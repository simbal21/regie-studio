"""finish.py, looks and lens without a model: look values, colour matching and writing the result."""
import gzip
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

import finish
import linse
import looks

N, B, H = 24, 192, 128


def schreibe(ziel, bilder, ton=False):
    n, h, b, _ = bilder.shape
    dazu = ["-f", "lavfi", "-i", "sine=duration=1", "-shortest", "-c:a", "aac"] if ton else []
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", "24", "-i", "-", *dazu, "-c:v", "ffv1", "-pix_fmt", "bgr0", str(ziel)], input=bilder.tobytes(), check=True)


def lies(video):
    b, h = finish.sonde(video)[:2]
    return np.stack(list(finish.bilder(video, b, h)))


class Finish(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.o = Path(self.tmp.name)
        rng = np.random.default_rng(3)
        self.roh = np.repeat(rng.integers(60, 190, (1, H, B, 3), np.uint8), N, 0)
        self.video = self.o / "video-s1.mkv"
        schreibe(self.video, self.roh)

    def lauf(self):
        """A near figure on the left (2 m), the distance on the right (20 m)."""
        nah, fern = 2.0, 20.0
        tiefe = np.zeros((N, H, B, 3), np.uint8)
        tiefe[:, :, : B // 2] = 255
        schreibe(self.o / "tiefe.mkv", tiefe)
        masken = np.zeros((N, H, B), np.uint8)
        masken[:, 30:100, 20:70] = 1
        (self.o / "masken.u8.gz").write_bytes(gzip.compress(masken.tobytes()))
        auftrag = {"bilder": N, "groesse": [B, H], "masken": "masken.u8.gz", "objekte": [{"id": "mann", "nummer": 1, "person": True}]}
        (self.o / "auftrag.json").write_text(json.dumps(auftrag))
        (self.o / "bericht.json").write_text(json.dumps({"tiefe_m": [nah, fern]}))

    def rechne(self, name="aus.mkv", **look):
        r = finish.rechne(self.video, self.o / name, finish.einstellungen(look))
        return lies(self.o / name), r

    def test_cubes_passen_zu_den_formeln(self):
        self.assertGreaterEqual(len(looks.LOOKS), 12)
        for name in looks.LOOKS:
            np.testing.assert_allclose(looks.lies_cube(looks.ORT / f"{name}.cube"), looks.tafel(name), atol=1e-5, err_msg=f"{name}: run python/looks.py again")

    def test_looks_sind_verschieden_und_haut_bleibt_naeher(self):
        t = [looks.tafel(n) for n in looks.LOOKS]
        abstand = min(np.abs(a - b).mean() for i, a in enumerate(t) for b in t[i + 1 :])
        self.assertGreater(abstand, 0.008)
        haut = np.array([0.76, 0.55, 0.44], np.float32)
        p = looks.LOOKS["fahl-gruen"][1]
        farbton = lambda x: (x - x @ looks.LUMA)
        self.assertLess(np.abs(farbton(looks.farbe(haut, p, 0.8)) - farbton(haut)).sum(), np.abs(farbton(looks.farbe(haut, p, 0)) - farbton(haut)).sum())

    def test_ungemalter_staub_macht_nichts_unscharf(self):
        self.lauf()
        ohne = {"tiefe": "tiefe-ohne.mp4", "masken": "masken-ohne.u8.gz"}
        for name in ohne.values():
            (self.o / name).touch()
        (self.o / "auftrag.json").write_text(json.dumps(json.loads((self.o / "auftrag.json").read_text()) | {"ohne": ohne}))
        namen = lambda *video: [p.name for l in [finish.Lauf(self.o, B, H, N, *video)] for p in (l.tiefe, l.masken)]
        self.assertEqual((namen(), namen(self.video)), (["tiefe.mkv", "masken.u8.gz"],) * 2)
        self.video.with_suffix(".json").write_text(json.dumps({"sicht": "umwelt"}))
        self.assertEqual(namen(self.video), list(ohne.values()))

    def test_alles_aus_laesst_das_bild(self):
        aus, _ = self.rechne(staerke=0, entflimmern=0)
        self.assertLessEqual(int(np.abs(aus.astype(int) - self.roh).max()), 1)

    def test_korn_wechselt_je_bild_und_ist_wiederholbar(self):
        a, _ = self.rechne(korn=1)
        b, _ = self.rechne("b.mkv", korn=1)
        np.testing.assert_array_equal(a, b)
        self.assertGreater(np.abs(a[0].astype(int) - a[1]).mean(), 1)

    def test_entflimmern_glaettet_zittern_und_laesst_blitze(self):
        x = np.full((N, H, B, 3), 100, np.uint8)
        x[1::2] = 104
        x[12] = 230
        schreibe(self.video, x)
        aus, _ = self.rechne(staerke=0, entflimmern=1)
        mittel = aus.mean((1, 2, 3))
        self.assertLess(np.abs(np.diff(mittel[2:10])).max(), 1.5)
        self.assertGreater(mittel[12], 228)

    def test_balken_und_ton(self):
        schreibe(self.video, self.roh, ton=True)
        aus, r = self.rechne(balken=2.39)
        rand = round((H - B / 2.39) / 2)
        self.assertEqual(int(aus[:, :rand].max()), 0)
        self.assertGreater(int(aus[:, rand].max()), 0)
        self.assertEqual(r["bilder"], len(aus))
        self.assertIn("audio", subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(self.o / "aus.mkv")], capture_output=True, text=True).stdout)

    def test_tiefenunschaerfe_und_schaerfenfahrt(self):
        self.lauf()
        schaerfe = lambda f, s: np.abs(np.diff(f[10:-10, s].astype(float), axis=1)).mean()
        links, rechts = slice(10, B // 2 - 10), slice(B // 2 + 10, B - 10)
        aus, _ = self.rechne(staerke=0, unschaerfe=2, pruefung=0, fokus=[{"t": 0, "auf": "mann"}, {"t": 0.1, "auf": 20}])
        self.assertGreater(schaerfe(aus[0], links), 2 * schaerfe(aus[0], rechts))
        self.assertGreater(schaerfe(aus[-1], rechts), 2 * schaerfe(aus[-1], links))

    def test_tiefe_die_nicht_passt_wird_gemeldet_und_abgeschwaecht(self):
        self.lauf()  # the video is noise and has nothing to do with the depth edge
        _, r = self.rechne(unschaerfe=2)
        self.assertLess(r["passung_tiefe"], 0.3)

    def test_fehler_statt_unsinn(self):
        for look in ({"name": "quatsch"}, {"korn": 9}, {"korn": True}, {"korm": 1}, {"balken": 0.5}, {"fokus": []}, {"fokus": -1}, {"dunstfarbe": "rot"}, {"linse": "quatsch"}, {"material": 3}):
            with self.assertRaises(finish.Fehler, msg=look):
                finish.einstellungen(look)
        with self.assertRaises(finish.Fehler):
            self.rechne(unschaerfe=1)  # not a run
        self.lauf()
        with self.assertRaises(finish.Fehler):
            self.rechne(unschaerfe=1, fokus="niemand")
        with self.assertRaises(finish.Fehler):
            finish.rechne(self.video, self.video, finish.einstellungen({}))
        self.assertFalse(list(self.o.glob(".*teil*")), "Reste")

    def test_fenster_liefert_jedes_bild_einmal(self):
        for n in (1, 2, 5, 9, 30):
            aus = [(w[k], w[0] + w[-1] == 2 * w[k]) for w, k in finish.fenster(range(n), 4)]
            self.assertEqual(aus, [(i, True) for i in range(n)])

    def test_versatz_findet_die_kamerabewegung(self):
        a = np.random.default_rng(1).random((64, 96)).astype(np.float32)
        np.testing.assert_allclose(finish.versatz(a, np.roll(a, (2, -5), (0, 1))), [-5, 2], atol=0.3)

    def test_film_gleicht_farben_an(self):
        schreibe(self.o / "hell.mkv", np.clip(self.roh.astype(int) + 30, 0, 255).astype(np.uint8))
        look = {"staerke": 0, "angleich": 1}
        finish.film({"clips": [{"video": str(self.video), "ziel": str(self.o / "a.mkv"), "look": look}, {"video": str(self.o / "hell.mkv"), "ziel": str(self.o / "b.mkv"), "look": look}]})
        mitte = lambda n: lies(self.o / n).mean()
        self.assertTrue(8 < abs(mitte("a.mkv") - mitte("b.mkv")) < 0.6 * abs(mitte("hell.mkv") - self.roh.mean()), "brightness meets halfway, no more")

    def strasse(self, name, stich=(0, 0, 0), hell=1.0, rot=0.0):
        """Grey paving with light and dark, plus a colour cast and on request a large red area. Returns the file."""
        rng = np.random.default_rng(5)
        grau = np.clip(rng.normal(0.42, 0.13, (H, B, 1)), 0.03, 0.97) * np.ones(3)
        grau[: H // 6] = 0.95
        grau[-H // 8 :] = 0.03
        x = np.clip(grau * hell + np.array(stich), 0, 1)
        if rot:
            x[H // 4 : H * 3 // 4, : round(B * rot)] = (0.75, 0.08, 0.1)
        schreibe(self.o / name, np.repeat((x * 255).astype(np.uint8)[None], N, 0))
        return str(self.o / name)

    def angeglichen(self, *videos, gruppen=None, **look):
        clips = [{"video": v, "ziel": str(self.o / f"{i}-aus.mkv"), "look": {"name": "natuerlich", "staerke": 0, **look}, "gruppe": (gruppen or "a" * len(videos))[i]} for i, v in enumerate(videos)]
        finish.film({"clips": clips})
        return [lies(c["ziel"])[0].astype(float) for c in clips]

    def test_angleich_nimmt_den_farbstich_und_die_helligkeit(self):
        a, b, c = self.strasse("a.mkv", (-0.03, 0, 0.05)), self.strasse("b.mkv", hell=0.8), self.strasse("c.mkv", (0.05, 0, -0.03))
        stich = lambda x: (x[H // 3 : H * 2 // 3, B // 2 :, 2] - x[H // 3 : H * 2 // 3, B // 2 :, 0]).mean()
        vorher, nachher = self.angeglichen(a, b, c, angleich=0), self.angeglichen(a, b, c, angleich=0.8)
        self.assertGreater(stich(vorher[0]) - stich(vorher[2]), 35)
        self.assertLess(abs(stich(nachher[0]) - stich(nachher[2])), 12)
        spanne = lambda l: np.ptp([np.median(x @ looks.LUMA) for x in l])
        self.assertLess(spanne(nachher), spanne(vorher))

    def test_roter_schirm_ist_kein_rotstich(self):
        ohne, mit = self.strasse("a.mkv"), self.strasse("b.mkv", rot=0.35)
        vorher, nachher = self.angeglichen(ohne, mit, angleich=0), self.angeglichen(ohne, mit, angleich=1)
        for v, n in zip(vorher, nachher):
            weg = (v - n)[H // 3 : H * 2 // 3, B // 2 :].mean((0, 1))
            self.assertLess(np.ptp(weg), 2)  # it may get brighter or darker, not more colourful

    def test_nur_derselbe_ort_wird_angeglichen_und_tafeln_nie(self):
        blau, warm = self.strasse("a.mkv", (-0.03, 0, 0.05)), self.strasse("b.mkv", (0.05, 0, -0.03))
        schreibe(self.o / "weiss.mkv", np.full((N, H, B, 3), 250, np.uint8))
        clips, werte = [blau, warm, str(self.o / "weiss.mkv")], finish.einstellungen({})
        stats = [finish.statistik(v, werte) for v in clips]
        self.assertIsNone(stats[2])
        farben = lambda gruppen: finish.farben([{"gruppe": g} for g in gruppen], [werte] * 3, stats)
        self.assertEqual(farben("abb"), [None] * 3)
        self.assertEqual([f is None for f in farben("aaa")], [False, False, True])

    def test_ohne_graue_flaechen_bleibt_der_stich(self):
        self.assertEqual(finish.angleich_werte(np.array([0.1, -0.1, 0.4, 0.0, 0.5]), np.array([0, 0, 0.4]), 1)[:2], (0, 0))

    def test_matte_farben_geben_den_stich_nicht_vor(self):
        strasse = self.strasse("a.mkv")
        for name, farbe in (("ziegel.mkv", (0.55, 0.42, 0.36)), ("holz.mkv", (0.55, 0.46, 0.38)), ("nahes-gesicht.mkv", (0.8, 0.67, 0.61))):
            a, b = [x[H // 3 : H * 2 // 3].mean((0, 1)) for x in self.angeglichen(strasse, self.flaeche(name, farbe), angleich=1)]
            self.assertLess(np.ptp(a), 3, name)
            self.assertGreater(np.ptp(b), 0.5 * np.ptp(farbe) * 255, name)  # and keep most of their own colour

    def flaeche(self, name, farbe, streifen=0.0):
        """Almost the whole picture in one colour, bright and dark, plus a strip of real grey on the left."""
        rng = np.random.default_rng(6)
        x = np.array(farbe) * rng.uniform(0.7, 1.15, (H, B, 1))
        x[: H // 8] = 0.95
        x[-H // 8 :] = 0.03
        if streifen:
            x[H // 8 : -H // 8, : round(B * streifen)] = rng.uniform(0.2, 0.5, (H - 2 * (H // 8), round(B * streifen), 1))
        schreibe(self.o / name, np.repeat((np.clip(x, 0, 1) * 255).astype(np.uint8)[None], N, 0))
        return str(self.o / name)

    def test_ein_wald_oder_ein_gesicht_faerbt_die_strasse_daneben_nicht(self):
        strasse = self.strasse("a.mkv")
        for name, farbe, streifen in (("wald.mkv", (0.12, 0.34, 0.1), 0), ("wand.mkv", (0.6, 0.14, 0.1), 0), ("haut.mkv", (0.8, 0.67, 0.61), 0.3)):
            nachher = self.angeglichen(strasse, self.flaeche(name, farbe, streifen), angleich=1)[0][H // 3 : H * 2 // 3].mean((0, 1))
            self.assertLess(np.ptp(nachher), 3, name)

    def test_schatten_kippen_nicht_in_die_gegenfarbe(self):
        grau = np.linspace(0.05, 0.6, 200)[:, None]
        for wb in ((0.92, 1, 1.12), (1.1, 1, 0.86)):
            x = (grau * np.array(wb)).astype(np.float32)
            y = finish.angleichen(x, (*(-(x[108, [2, 0]] - x[108] @ looks.LUMA)), 1.0))  # take away exactly what is too much at mid grey
            stich = lambda a: a[:, 2] - a[:, 0]
            self.assertLess(np.abs(stich(y)).max(), 0.45 * np.abs(stich(x)).max())
            self.assertTrue((stich(y)[:100] * stich(x)[:100] > -1e-4).all())

    def test_tonwerte_ziehen_flaues_auf_und_lassen_gutes(self):
        flau = [np.linspace(25, 150, 3000).astype(np.uint8).reshape(-1, 1, 1).repeat(3, 2)]
        s, w, _ = linse.tonwerte(flau)
        self.assertGreater(s, 0.05)
        self.assertLess(w, 0.8)
        voll = [np.linspace(2, 252, 3000).astype(np.uint8).reshape(-1, 1, 1).repeat(3, 2)]
        s, w, g = linse.tonwerte(voll)
        self.assertLess(s, 0.02)
        self.assertEqual(w, 1)
        self.assertEqual(linse.tonwerte([np.full((40, 40, 3), v, np.uint8) for v in (128, 129)]), (0.0, 1.0, 1.0))  # fade, chart
        self.assertAlmostEqual(g, 1, delta=0.08)

    def test_schein_kommt_aus_der_lampe_und_geht_mit_ihr(self):
        dunkel = np.full((160, 288, 3), 25, np.uint8)
        lampe = dunkel.copy()
        lampe[36:44, 60:68] = 255
        gross = dunkel.copy()
        gross[:, :140] = 235  # bright sky: large, not a lamp
        for name in ("neutral", "klassisch", "anamorph"):
            s = linse.Stufe(288, 160, looks.tafel("natuerlich"), name, "digital", korn=0)
            a, b, c = (s(x).astype(int) for x in (dunkel, lampe, gross))
            nah, spiegel = (slice(24, 32), slice(60, 68)), (slice(95, 150), slice(180, 260))
            self.assertGreater((b - a)[nah].mean(), 4, name)
            self.assertGreater((b - a)[spiegel].max(), 0, name)
            self.assertLess((c - a)[20:140, 200:260].mean(), 12, name)  # a bright sky brightens only slightly
        streif = linse.Stufe(288, 160, looks.tafel("natuerlich"), "anamorph", "digital", korn=0)(lampe).astype(int) - linse.Stufe(288, 160, looks.tafel("natuerlich"), "anamorph", "digital", korn=0)(dunkel)
        self.assertGreater(streif[38:42, 100:120].mean(), 2 * streif[70:74, 100:120].mean())

    def test_material_koernt_verschieden_stark(self):
        grau = np.full((160, 288, 3), 120, np.uint8)
        r = [linse.Stufe(288, 160, looks.tafel("natuerlich"), "sauber", m)(grau).std() for m in linse.FILME]
        self.assertEqual(r, sorted(r))
        self.assertLess(r[0], 2)

    def test_ergebnis_heisst_nie_video(self):
        r = subprocess.run([__import__("sys").executable, finish.__file__, str(self.video), "--look", "pastell"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(Path(json.loads(r.stdout)["ziel"]).name.startswith("look-pastell-"))


if __name__ == "__main__":
    unittest.main()
