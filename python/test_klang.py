"""klang.py without a model: measuring, building and placing sounds."""
import contextlib
import io
import tempfile
import unittest
from pathlib import Path

import numpy as np

try:
    import klang as K
except ImportError:  # scipy is missing in this environment
    K = None
try:
    import ton_hoertest as T
except ImportError:  # the listening test is not in the package, or soundfile is missing
    T = None


@unittest.skipUnless(K, "scipy is missing")
class Klang(unittest.TestCase):
    def test_lautheit_wie_in_der_norm(self):
        t = np.arange(4 * K.RATE) / K.RATE
        sinus = 10 ** (-23 / 20) * np.sin(2 * np.pi * 997 * t)
        self.assertAlmostEqual(K.lautheit(np.stack([sinus, sinus], 1)), -23, delta=0.1)

    def test_anschlag_auch_hinter_rauschen(self):
        z = np.random.default_rng(1)
        x = 0.003 * z.standard_normal(3 * K.RATE)
        x[int(1.2 * K.RATE) :] += np.exp(-np.arange(int(1.8 * K.RATE)) / 9000) * z.standard_normal(int(1.8 * K.RATE))
        for punkt in K.anschlag(x):
            self.assertAlmostEqual(punkt, 1.2, delta=0.002)

    def test_weicher_anlauf_zaehlt_ab_der_lauten_stelle(self):
        t = np.arange(2 * K.RATE) / K.RATE
        x = np.sin(2 * np.pi * 300 * t) * np.interp(t, [0, 0.5, 0.7, 2], [0, 0, 1, 1])
        los, laut = K.anschlag(x)
        self.assertLess(los, 0.52)
        self.assertAlmostEqual(laut, 0.5 + 0.2 * 10 ** (-10 / 20), delta=0.01)

    def test_hall_bleibt_unter_dem_klang(self):
        x = K.baue_knall(1)[:, 0]
        hall = K.hof(x, 1, unter_db=-12)
        kraft = lambda y: (K.k_filter(y) ** 2).sum() / y.shape[1]
        self.assertAlmostEqual(10 * np.log10(kraft(hall) / kraft(x[:, None])), -12, delta=0.1)

    def test_gebauter_knall_beginnt_wo_er_soll_und_wiederholt_sich_genau(self):
        for seed in range(1, 5):
            x = K.baue_knall(seed)
            self.assertAlmostEqual(K.anschlag(x)[1], 0.02, delta=0.003)
            np.testing.assert_array_equal(x, K.baue_knall(seed))

    def test_schritte_und_stoesse_sitzen_auf_der_sekunde(self):
        z = np.random.default_rng(3)
        bau = [lambda b=b: K.baue_schritt(z, b) for b in K.BOEDEN] + [lambda s=s, g=g: K.baue_stoss(z, s, g) for s in K.STOFFE for g in (0.3, 1, 2)] + [lambda: K.baue_tuch(z)]
        for b in bau:
            s = K.Spur(1)
            s.klang(b(), 0.5)
            self.assertAlmostEqual(K.anschlag(s.vorn)[1], 0.5, delta=0.004)
        with self.assertRaises(ValueError):
            K.baue_stoss(z, "gummi")

    def test_was_vorbeifaehrt_ist_in_diesem_moment_am_lautesten(self):
        t = np.arange(6 * K.RATE) / K.RATE - 3
        for i, (nah, tempo) in enumerate([(3, 14), (4, 5), (1.5, 4)]):
            auto = K._band(np.random.default_rng(i), len(t), 60, 900) * nah / np.hypot(nah, tempo * t)
            s = K.Spur(12)
            s.alle([{"t": 6, "grad": 0, "meter": 3, "art": "vorbei", "wer": "auto"}], lambda z: auto)
            self.assertAlmostEqual(K.gipfel(s.vorn), 6, delta=0.06)
            self.assertAlmostEqual(np.average(np.arange(12 * K.RATE) / K.RATE, weights=(s.vorn[:, 0] ** 4)), 6, delta=0.2)
            s = K.Spur(12)
            s.klang(auto, 6)
            self.assertGreater(K.gipfel(s.vorn), 6.3)  # without schwillt=True only the moment from which it is loud sits right
        self.assertEqual(K.gipfel(np.zeros(100)), 0)
        zwei = K._band(np.random.default_rng(1), len(t), 60, 900) * (3 / np.hypot(3, 14 * (t + 1)) + 0.8 * 3 / np.hypot(3, 14 * (t - 0.5)))
        self.assertAlmostEqual(K.gipfel(zwei), 2, delta=0.06)  # the louder of the two, not the middle between them

    def test_seite_und_abstand(self):
        def pegel(grad, meter):
            s = K.Spur(1)
            s.klang(K.baue_stoss(np.random.default_rng(1), "holz"), 0.3, grad, meter)
            return np.sqrt((s.vorn**2).mean(0))
        links, rechts = pegel(-60, 3)
        self.assertGreater(links, 2 * rechts)
        np.testing.assert_allclose(pegel(180, 3), pegel(0, 3), rtol=1e-6)  # right behind us: centre
        self.assertGreater(pegel(0, 2).sum(), 1.8 * pegel(0, 12).sum())
        np.testing.assert_allclose(pegel(0, 0), pegel(0, 3), rtol=1e-6)  # 0 m: everywhere in the picture, without a distance of its own

    def test_der_wichtigste_klang_bleibt_der_lauteste(self):
        s = K.Spur(4)
        s.bett(K.baue_grund(1, 4), laut=0.35)
        for t in (0.5, 1.1, 1.7, 3.3):
            s.klang(K.baue_schritt(s.z), t, name="schritt")
        s.klang(K.baue_stoss(s.z, "stein"), 2.5, laut=3, name="lead")
        fertig = s.fertig("hof")
        bei = lambda t: K.stoss_db(fertig[int((t - 0.01) * K.RATE) : int((t + 0.1) * K.RATE)])
        self.assertGreater(bei(2.5) - np.mean([bei(t) for t in (0.5, 1.1, 1.7)]), 12)  # the limiter used to take 10 dB from it
        with tempfile.TemporaryDirectory() as o, contextlib.redirect_stdout(io.StringIO()) as aus:
            K.schreibe(Path(o) / "x.wav", fertig, s)
            leer = K.Spur(2)
            leer.klang(K.baue_schritt(leer.z), 5, name="past the end")
            K.schreibe(Path(o) / "leer.wav", leer.fertig(), leer)
        self.assertRegex(aus.getvalue(), r'at -16 LUFS the loudest sound loses \d+ dB. With "lautheit": -2\d in the film')

    def test_spur_aus_der_tonliste(self):
        toene = {"sekunden": 3, "ereignisse": [
            {"t": 0.5, "art": "schritt", "wer": "frau", "grad": 0, "meter": 3, "wucht": 0.8},
            {"t": 1.1, "art": "schritt", "wer": "mann", "grad": 20, "meter": 5},
            {"t": 2.0, "art": "stoss", "wer": "kiste", "grad": -20, "meter": 4, "wucht": 3}]}
        self.assertEqual([e["t"] for e in K.finde(toene, "schritt")], [0.5, 1.1])
        self.assertEqual(len(K.finde(toene, "schritt", "mann")), 1)
        with contextlib.redirect_stdout(io.StringIO()) as aus:
            self.assertEqual(K.finde(toene, "stoss", "kist"), [])
        self.assertIn("no stoss kist. The list has: schritt frau, schritt mann, stoss kiste", aus.getvalue())
        def spur(bett):
            s = K.Spur(3)
            s.bett(K.baue_wind(1, 3), laut=bett)
            s.alle(K.finde(toene, "schritt"), K.baue_schritt)
            s.alle(K.finde(toene, "stoss"), K.baue_stoss)
            return s
        leise, laut = spur(0.03), spur(4)
        self.assertEqual(leise.fertig("hof").shape, (3 * K.RATE, 2))
        self.assertLess(K.wahre_spitze(laut.fertig("hof")), -1.7)
        self.assertGreater(min(db for *_, db in leise.ragt()), 6)
        self.assertLess(max(db for *_, db in laut.ragt()[:2]), 3)
        self.assertEqual([(name, zeit) for name, zeit, _ in leise.ragt()], [("schritt frau", 0.5), ("schritt mann", 1.1), ("stoss kiste", 2.0)])
        with tempfile.TemporaryDirectory() as o, contextlib.redirect_stdout(io.StringIO()) as aus:
            K.schreibe(Path(o) / "neu" / "x.wav", laut.fertig("hof"), laut)
            self.assertEqual(K.wavfile.read(Path(o) / "neu" / "x.wav")[1].shape, (3 * K.RATE, 2))
        self.assertRegex(aus.getvalue(), r"3\.00 s, .* LUFS[\s\S]*schritt frau: 1 times, -\d+ dB, gets lost: 1 at 0\.50 s[\s\S]*stoss kiste: 1 times, 0 dB[\s\S]*bed: ")

    def test_schwankendes_bett_allein_zaehlt_nicht_als_hoerbar(self):
        s = K.Spur(6)
        s.bett(K.baue_wind(1, 6), laut=2)
        for i in range(20):
            s.klang(K.baue_schritt(s.z), 0.3 + i * 0.27, laut=0.02)
        s.klang(K.baue_schritt(s.z), 0.001)  # at the edge of the track
        werte = [db for *_, db in s.ragt()]
        self.assertIsNone(werte[-1])
        self.assertLess(max(werte[:-1]), 1)

    def test_bausteine_passen_ohne_nachregeln_zusammen(self):
        z, im_mittel = np.random.default_rng(1), lambda bau: np.mean([K.stoss_db(bau()) for _ in range(6)])
        for stoff in K.STOFFE:
            self.assertAlmostEqual(im_mittel(lambda: K.baue_stoss(z, stoff)), -14, delta=0.1)
            self.assertLess(im_mittel(lambda: K.baue_stoss(z, stoff, 0.3)), -15)
        for boden in K.BOEDEN:
            self.assertTrue(-27 < im_mittel(lambda: K.baue_schritt(z, boden)) < -20)
        self.assertLess(K.lautheit(K.baue_zimmer(1, 3)), -26)

    def test_bett_macht_platz_und_kurzes_laesst_sich_blenden(self):
        s = K.Spur(4)
        s.bett(K.baue_wind(1, 3), 1, [(1, 1), (2.5, 1), (3, 0.1)], 0, 0)
        teil = lambda a, b: s.unter[int(a * K.RATE) : int(b * K.RATE)].std()
        self.assertEqual(teil(0, 0.99), 0)
        self.assertGreater(teil(1.2, 2.4), 6 * teil(3.1, 3.9))
        self.assertEqual(len(K.blende(np.ones((100, 1)), 0.3, 0.3)), 100)

    def test_wind_folgt_dem_verlauf_und_raeume_klingen_verschieden(self):
        w = K.baue_wind(2, 4, [(0, 0.1), (2, 1), (4, 0.1)])
        self.assertGreater(w[int(1.8 * K.RATE) : int(2.2 * K.RATE)].std(), 3 * w[: int(0.3 * K.RATE)].std())
        nach = {}
        for raum in K.RAEUME:
            s = K.Spur(2)
            s.klang(K.baue_stoss(np.random.default_rng(1), "holz"), 0.3)
            nach[raum] = s.fertig(raum)[int(0.9 * K.RATE) : int(1.4 * K.RATE)].std()
        self.assertEqual(max(nach, key=nach.get), "halle")
        self.assertGreater(nach["halle"], 5 * nach["zimmer"])

    def test_setzen_auf_die_probe_genau_und_am_rand_abgeschnitten(self):
        spur, ton = np.zeros((1000, 1)), np.ones((100, 1))
        K.setze(spur, ton, 500 / K.RATE)
        K.setze(spur, ton, -50 / K.RATE)
        K.setze(spur, ton, 950 / K.RATE)
        self.assertEqual([int(spur[a:b].sum()) for a, b in ((0, 50), (50, 500), (500, 600), (600, 950), (950, 1000))], [50, 0, 100, 0, 50])

    def test_begrenzer_haelt_die_grenze_und_laesst_leises_in_ruhe(self):
        z = np.random.default_rng(2)
        x = 0.1 * z.standard_normal((K.RATE, 2))
        x[20000:20200] *= 25
        y = K.begrenze(x, -1.5)
        self.assertLess(K.wahre_spitze(y), -1.2)
        np.testing.assert_allclose(y[:15000], x[:15000])

    @unittest.skipUnless(T, "no listening test included or soundfile is missing")
    def test_zweiter_knall_faellt_auf_langes_rollen_nicht(self):
        for seed in range(1, 5):
            x = K.baue_knall(seed)
            doppelt = np.zeros((len(x) + K.RATE, 1))
            K.setze(doppelt, x, 0)
            K.setze(doppelt, 0.7 * x, 1)
            self.assertIsNone(T.taugt("treffer", x))
            self.assertEqual(T.taugt("treffer", doppelt), "second bang")


if __name__ == "__main__":
    unittest.main()
