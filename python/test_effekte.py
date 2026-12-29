"""Stage for effects without a model: time windows, start frame, density, laying on by depth, light and the way through the chain."""

import contextlib
import io
import unittest
from types import SimpleNamespace

import numpy as np

import effekte as fx
import fahrplan
import kern
import kette
import licht
from test_fahrplan import B, H, N, Ordner, lege

BEREICH, LAGE = [2.0, 80.0], {"max": 4.0, "gamma": 2.2}
nah = lambda m: (1 / m - 1 / BEREICH[1]) / (1 / BEREICH[0] - 1 / BEREICH[1])  # metres -> depth map


def effekt(**mehr):
    return {"id": "rauch", "bit": 0, "art": "huelle", "form": "kugel", "stufen": ["effekte"], "start": 1.0, "anstieg": 0.5, "halten": 0.5, "abklingen": 1.0, "stuecke": [], **mehr}


class Falsch:
    """Stands for the model: paints a solid area on the right over an empty background and remembers what it got."""

    ton = mit_ton = None

    def __init__(self, male=None):
        self.rufe, self.male = [], male

    def rechne(self, *, text, quelle, tiefe, **rest):
        self.rufe.append({"text": text, "quelle": quelle, "tiefe": tiefe, **rest})
        return self.male(self) if self.male else quelle


class Zeit(unittest.TestCase):
    def test_fenster_deckt_den_effekt_mit_8k_plus_1_bildern(self):
        for start, n in ((1.0, 97), (0.0, 97), (3.8, 97), (1.0, 193)):
            e = effekt(start=start)
            nr = fx.zeitfenster([e], n, 24)
            self.assertEqual((len(nr) - 1) % 8, 0)
            self.assertTrue(nr.min() >= 0 and nr.max() < n)
            soll = {i for i in range(n) if start - 1 / 24 - 1e-6 <= i / 24 <= fx.ende(e) + 1e-6}
            self.assertLessEqual(soll, set(nr.tolist()), f"from {start} s")
        self.assertLess(len(fx.zeitfenster([effekt()], 193, 24)), 65, "only the time span, not the whole clip")

    def test_kurzer_clip_laeuft_zurueck(self):
        nr = fx.zeitfenster([effekt(start=0.1)], 12, 24)
        self.assertEqual((len(nr), nr[:12].tolist(), nr[12:].tolist()), (17, list(range(12)), [10, 9, 8, 7, 6]))

    def test_zu_sehen_vom_start_bis_zum_ende(self):
        zeit = np.arange(97) / 24
        s = fx.sichtbar(effekt(), zeit, 4.0)
        self.assertEqual((s[:24].max(), s[30], s[-1]), (0, 1, 0))
        self.assertGreater(s[24], 0)
        s = fx.sichtbar(effekt(abklingen=2.0), zeit, 4.0)
        self.assertEqual((s[48], round(float(s[72]), 2), s[-1]), (1, 0.5, 0), "fades over its whole decay, even if the clip ends then")
        self.assertEqual(fx.sichtbar(effekt(halten=2.5, abklingen=0), zeit, 4.0)[-1], 1, "what lasts to the cut is not faded out before it")

    def test_was_schon_da_ist_blendet_nicht_ein(self):
        zeit = np.arange(97) / 24
        self.assertEqual(fx.sichtbar(effekt(start=0, anstieg=0, halten=4), zeit, 4.0)[:3].tolist(), [1, 1, 1], "rain that is already falling does not start after the cut")
        self.assertEqual(fx.fuelle(effekt(start=0), zeit)[0], 1)
        ohne_ort = effekt(form="schicht", start=0, anstieg=2, halten=2)
        self.assertAlmostEqual(float(fx.sichtbar(ohne_ort, zeit, 4.0)[24]), 0.5, 2, "the model knows nothing of its rise")
        self.assertEqual(fx.sichtbar(effekt(start=0, anstieg=2, halten=2), zeit, 4.0)[24], 1, "what has a place grows in the model's picture")
        for e in (effekt(anstieg=0.04, halten=0.06, abklingen=0), effekt(anstieg=0, halten=0.05, abklingen=0), effekt(anstieg=0.04, halten=0, abklingen=0)):
            s = fx.sichtbar(e, zeit, 4.0)
            self.assertEqual((s.max(), s[:24].max(), s[27:].max()), (1, 0, 0), "a spark too is fully there once")


class Vorlage(unittest.TestCase):
    def test_grund_nach_helligkeit(self):
        hell, dunkel, feuer = effekt(), effekt(farbe="#181818"), effekt(farbe="#201000", leuchtet=True)
        self.assertEqual([fx.ist_dunkel(e) for e in (hell, dunkel, feuer)], [False, True, False])
        vorn, hinten = np.zeros((9, 40, 64), np.float32), np.zeros((9, 40, 64), np.float32)
        vorn[:, 10:30, 20:44], hinten[:, 10:30, 20:44] = nah(4), nah(8)
        for e, leer in ((hell, 0), (dunkel, 255)):
            x = fx.startbild(e, vorn, hinten, BEREICH, np.ones(9), 1)
            self.assertTrue((x[:, 0] == leer).all(), "outside the shape there is nothing")
            self.assertGreater(np.abs(x[:, 15:25, 26:38].astype(int) - leer).mean(), 50)
        np.testing.assert_array_equal(fx.startbild(hell, vorn, hinten, BEREICH, np.ones(9), 1), fx.startbild(hell, vorn, hinten, BEREICH, np.ones(9), 1))

    def test_tiefe_nur_von_der_form(self):
        vorn = np.zeros((9, 40, 64), np.float32)
        vorn[:, 10:30, 20:44] = np.linspace(nah(8), nah(4), 24)
        t = fx.steuertiefe(effekt(), vorn)
        self.assertTrue((t[:, 0] == 0).all() and t[0, 20, 40] > t[0, 20, 24] > 30)
        self.assertIsNone(fx.steuertiefe(effekt(form="schicht"), vorn), "a layer has no shape that the model could hit")

    def test_texte_auf_der_uhr_des_ausschnitts(self):
        e = effekt(stuecke=[{"text": "a", "von": 1.0, "bis": 2.0}, {"text": "b", "von": 2.0, "bis": 3.0}])
        a = fx.auftrag_fuer(e, 24, fx.zeitfenster([e], 97, 24))
        self.assertAlmostEqual(a["ablauf"][0]["von"], 1 / 24)
        self.assertAlmostEqual(a["ablauf"][1]["bis"], 2 + 1 / 24)
        self.assertEqual((a["objekte"], a["effekte"]), ([], []))


class Dichte(unittest.TestCase):
    def test_leer_dicht_und_schatten(self):
        for dunkel in (False, True):
            x, huelle = np.zeros((9, 80, 128), np.float32), np.zeros((9, 80, 128), np.float32)
            huelle[:, 10:70, 30:100] = 1
            x[:, 15:65, 35:95], x[:, 38:42, 62:66] = 0.8, 0.05  # small dark spot in the middle of the dense part
            bild = np.repeat(np.rint(255 * (1 - x if dunkel else x))[..., None], 3, -1).astype(np.uint8)
            d, rein = fx.dichte(bild, dunkel, huelle)
            self.assertLess(d[:, :8, :8].max(), 0.01)
            self.assertGreater(d[:, 30, 50].min(), 0.97)
            if dunkel:
                self.assertLess(d[:, 40, 64].max(), 0.2, "bright in black smoke is the empty background, a gap")
            else:
                self.assertGreater(d[:, 40, 64].min(), 0.8, "a shadow in the smoke is not a hole")
                self.assertGreater(rein[:, 40, 64].min(), 0.8, "and its colour is real")
            self.assertLess(rein[:, :8, :8].max(), 0.01)

    def test_fester_effekt_deckt_auch_im_schatten(self):
        x, huelle = np.zeros((9, 80, 128, 3), np.uint8), np.ones((9, 80, 128), np.float32)
        huelle[:, :, :10] = 0
        x[:, 15:65, 30:100], x[:, 15:65, 50:80] = 200, 50  # in the middle the dust is in shadow
        (locker, _), (fest, rein), (duenn, _) = (fx.dichte(x, False, huelle, f) for f in (0.0, 1.0, np.linspace(1, 0, 9)))
        self.assertGreater(fest[4, 40, 65], 0.95)
        self.assertLess(locker[4, 40, 65], fest[4, 40, 65] - 0.1)
        self.assertGreater(rein[4, 40, 65], 0.95, "the shadow keeps its texture")
        self.assertLess(fest[4, 40, 112:].max(), 0.05, "next to the dust there is nothing")
        self.assertLess(duenn[8, 40, 65], duenn[0, 40, 65] - 0.15, "while decaying it gets thin")
        e = effekt(art="fest")
        self.assertEqual(fx.festigkeit(e, np.array([1.6, 3.0])).tolist(), [1, 0])
        wachsend = effekt(art="fest", start=1.0, anstieg=0.8, halten=0.2, abklingen=1.0)
        self.assertEqual(fx.festigkeit(wachsend, np.array([0.9, 1.2, 1.9])).tolist(), [0, 1, 1], "dense as soon as it stands, as in the engine")
        self.assertEqual(fx.festigkeit(effekt(), np.array([1.6])).tolist(), [0])


class Auflegen(unittest.TestCase):
    """On the left something at 3 m, on the right a wall at 20 m, the smoke stands between 5 and 8 m, below a thing in the middle of it."""

    def setUp(self):
        self.h, self.b = 80, 128
        self.tiefe = np.full((self.h, self.b), nah(20), np.float32)
        self.tiefe[:, :40], self.tiefe[60:, 40:] = nah(3), nah(6.5)
        self.bild = np.full((self.h, self.b, 3), 60, np.uint8)
        self.bild[:, :40], self.bild[60:, 40:] = 120, 90
        self.form = fx.raum(np.full((self.h, self.b), nah(5), np.float32), np.full((self.h, self.b), nah(8), np.float32))
        self.ebene, self.dicht = np.full((self.h, self.b, 3), 200 / 255, np.float32), np.full((self.h, self.b), 0.99, np.float32)

    def lege(self, e=None, staerke=1.0):
        return fx.lege(self.bild, self.ebene, self.dicht, e or effekt(), self.form, self.tiefe, BEREICH, staerke)

    def test_davor_dahinter_mitten_drin(self):
        x = self.lege()
        np.testing.assert_array_equal(x[:, :34], self.bild[:, :34])
        self.assertGreater(x[20:40, 60:].min(), 190, "the wall behind is hidden")
        self.assertTrue((x[70, 60:] > 100).all() and (x[70, 60:] < 199).all(), "what stands in the smoke is half hidden")

    def test_festes_verdeckt_was_in_ihm_steht(self):
        x = fx.lege(self.bild, self.ebene, self.dicht, effekt(art="fest"), self.form, self.tiefe, BEREICH, 1.0, 1.0)
        self.assertGreater(x[70, 60:].min(), 190, "a thing in the middle of a solid cloud does not show through")
        np.testing.assert_array_equal(x[:, :34], self.bild[:, :34])

    def test_daneben_gemaltes_bleibt_vorn(self):
        """The engine sees the thing on the left up to column 40, it is painted up to 46."""
        x, bild = np.ones((80, 128), np.float32), np.full((80, 128, 3), 60, np.uint8)
        x[:, :40], bild[:, :46] = 0, (150, 90, 70)
        y = fx.zuordnen(x, bild, 8)
        self.assertLess(y[40, :46].max(), 0.1, "still belongs to the thing")
        self.assertGreater(y[40, 47:].min(), 0.9)
        bild[:, :46] = 60
        self.assertLess(fx.zuordnen(x, bild, 8)[40, 40], 0.5, "same colour on both sides: in doubt the front")
        eben = np.full((80, 128), 0.4, np.float32)
        self.assertIs(fx.zuordnen(eben, bild, 8), eben)

    def test_schmale_hand_bleibt_vorn(self):
        """A hand is so narrow that each of its points is near the outline, and almost as bright as the floor behind it."""
        x, bild = np.ones((80, 128), np.float32), np.full((80, 128, 3), (170, 165, 160), np.uint8)
        x[30:42, 50:80], bild[30:42, 50:80] = 0, (190, 160, 145)
        self.assertLess(fx.zuordnen(x, bild, 8)[32:40, 53:77].max(), 0.2)

    def test_ohne_staerke_bleibt_jedes_pixel(self):
        self.assertIs(self.lege(staerke=0.0), self.bild)

    def test_leuchtendes_macht_nur_heller(self):
        self.ebene[:] = 40 / 255
        self.assertTrue((self.lege(effekt(leuchtet=True)).astype(int) >= self.bild).all())
        self.assertLess(self.lege()[30, 100, 0], 60, "dark dust does hide it")

    def test_weicher_auslauf_statt_kante(self):
        vorn, hinten = np.zeros((80, 128), np.float32), np.zeros((80, 128), np.float32)
        vorn[20:60, 40:90], hinten[20:60, 40:90] = nah(5), nah(8)
        huelle, v, _ = fx.raum(vorn, hinten)
        self.assertTrue(huelle[40, 65] > 0.99 and huelle[0, 0] < 0.01)
        self.assertLess(np.abs(np.diff(huelle[40])).max(), 0.2)
        self.assertAlmostEqual(float(v[40, 38]), nah(5), 3, "the depth reaches beyond the outline")

    def test_belichtet_und_getoent_wie_die_szene(self):
        ebene, rein = np.full((9, 80, 128, 3), 180, np.uint8), np.ones((9, 80, 128), np.float32)
        ebene[..., 0] = 220  # pink cast
        tag, nacht = (np.full((9, 80, 128, 3), w, np.uint8) for w in (220, 40))
        x = fx.stoff(ebene, rein, effekt(farbe="#aaaaaa"), tag)
        self.assertLess(np.ptp(x[4, 40, 64]), 0.02, "the hue comes from farbe")
        self.assertAlmostEqual(float(x.mean()), 0xAA / 255, 1)
        self.assertLess(fx.stoff(ebene, rein, effekt(farbe="#aaaaaa"), nacht).mean(), x.mean() * 0.4)
        schwarz = fx.stoff(np.full((9, 80, 128, 3), 5, np.uint8), rein, effekt(farbe="#1c1a19"), tag)
        self.assertGreater(schwarz.mean(), 20 / 255, "black smoke gets daylight too")
        for farbe, gemalt in (("#1c1a19", 60), ("#aaaaaa", 180)):
            x = fx.stoff(np.full((9, 80, 128, 3), gemalt, np.uint8), rein, effekt(farbe=farbe), np.full((9, 80, 128, 3), 25, np.uint8))
            self.assertLess(x.mean(), 26 / 255, "at night no smoke stands brighter than the scene")

    def test_kein_saum_vom_leeren_grund(self):
        for breit in (6, 20, 60):
            dicht = np.clip((np.arange(128) - 40) / breit, 0, 1)[None, None] * np.ones((9, 80, 1))
            for e, grund, eigen in ((effekt(farbe="#aaaaaa"), 0, 170), (effekt(farbe="#1c1c1c"), 255, 28)):
                ebene = np.rint(grund * (1 - dicht) + eigen * dicht)[..., None].repeat(3, -1).astype(np.uint8)
                d, rein = fx.dichte(ebene, fx.ist_dunkel(e), np.ones((9, 80, 128), np.float32))
                x = fx.stoff(ebene, rein, e, np.full((9, 80, 128, 3), 220, np.uint8))[4, 40]
                rand = (d[4, 40] > 0.1) & (d[4, 40] < 0.9)
                self.assertTrue(rand.any())
                self.assertLess(np.abs(x[rand] - x[110]).max(), 0.12, "same colour at the edge as inside")

    def test_kein_heller_fleck_im_schwarzen_rauch(self):
        y, x = np.mgrid[0:80, 0:128]
        for kugeln in (((64, 0, 30),), ((40, 40, 22), (86, 40, 22))):  # at the top edge of the picture, and two with a narrow gap
            da = np.max([np.clip((r - np.hypot(x - cx, y - cy)) / 3, 0, 1) for cx, cy, r in kugeln], 0)
            ebene = np.rint(255 * (1 - da) + 28 * da)[None, ..., None].repeat(9, 0).repeat(3, -1).astype(np.uint8)
            e, nacht = effekt(farbe="#1c1c1c"), np.full((9, 80, 128, 3), 28, np.uint8)
            d, rein = fx.dichte(ebene, True, np.ones((9, 80, 128), np.float32))
            bild = fx.lege(nacht[4], fx.stoff(ebene, rein, e, nacht)[4], d[4], e, fx.raum(np.full((80, 128), nah(5), np.float32), np.full((80, 128), nah(8), np.float32)), np.full((80, 128), nah(20), np.float32), BEREICH, 1.0)
            self.assertLessEqual(int(bild.max()), 29)

    def test_durch_festes_sieht_man_auch_im_schatten_nicht(self):
        """A large black patch in the middle of the dust is a shadow. What is open towards the edge stays empty."""
        y, x = np.mgrid[0:160, 0:288]
        ebene = np.where((np.hypot(x - 144, y - 80) < 70) & (np.hypot(x - 150, y - 70) > 22), 170, 0)[None, ..., None].repeat(9, 0).repeat(3, -1).astype(np.uint8)
        d, _ = fx.dichte(ebene, False, np.ones((9, 160, 288), np.float32), np.ones(9))
        self.assertGreater(d[4, 50:90, 130:170].min(), 0.95)
        self.assertLess(d[4, 80, :50].max(), 0.05)
        ring, form = np.hypot(x - 144, y - 80), np.zeros((9, 160, 288), bool)
        form[:] = (ring < 76) & (ring > 24)
        ebene = np.where((ring < 74) & (ring > 26), 170, 0)[None, ..., None].repeat(9, 0).repeat(3, -1).astype(np.uint8)
        d, _ = fx.dichte(ebene, False, np.ones((9, 160, 288), np.float32), np.ones(9), form)
        self.assertLess(d[4, 78:82, 142:146].max(), 0.1, "a ring keeps its opening")

    def test_wandernder_schatten_springt_nicht(self):
        """A shadow wanders from the dust to the edge. From frame to frame the area changes little, even when it reaches the edge."""
        y, x = np.mgrid[0:160, 0:288]
        ebene = np.stack([np.where((np.hypot(x - 144, y - 80) < 72) & (np.hypot(x - 144 - 5 * i, y - 80) > 20), 170, 0) for i in range(17)])[..., None].repeat(3, -1).astype(np.uint8)
        d, _ = fx.dichte(ebene, False, np.ones((17, 160, 288), np.float32), np.ones(17), np.repeat((np.hypot(x - 144, y - 80) < 76)[None], 17, 0))
        self.assertLess(np.abs(np.diff(d.sum((1, 2)))).max(), 700, "no whole area flips at once")
        self.assertGreater(d[0, 80, 144], 0.95)

    def test_gefuelltes_bekommt_die_farbe_von_ringsum(self):
        y, x = np.mgrid[0:160, 0:288]
        ebene = np.where((np.hypot(x - 144, y - 80) < 74) & (np.hypot(x - 144, y - 80) > 20), 170, 0)[None, ..., None].repeat(9, 0).repeat(3, -1).astype(np.uint8)
        d, rein = fx.dichte(ebene, False, np.ones((9, 160, 288), np.float32), np.ones(9))
        farbe = fx.stoff(ebene, rein, effekt(farbe="#aaaaaa"), np.full((9, 160, 288, 3), 220, np.uint8))[4]
        self.assertGreater(farbe[60:100, 124:164].min(), 0.6 * farbe[80, 100].min(), "no black patch, not at the transition either")

    def test_nachts_leuchtet_kein_ballen(self):
        eigen = np.where((np.arange(288) // 12) % 2, 8, 110)
        ebene = np.broadcast_to(eigen[None, None, :, None], (9, 160, 288, 3)).astype(np.uint8)
        x = fx.stoff(ebene, np.ones((9, 160, 288), np.float32), effekt(farbe="#1c1a19"), np.full((9, 160, 288, 3), 25, np.uint8))
        self.assertLess(x.max(), 30 / 255, "not brighter than the scene")

    def test_flamme_im_rauch_behaelt_ihre_farbe(self):
        ebene = np.full((9, 160, 288, 3), 30, np.uint8)
        ebene[:, 60:80, 100:140] = 230, 120, 20
        x = fx.stoff(ebene, np.ones((9, 160, 288), np.float32), effekt(farbe="#1c1a19"), np.full((9, 160, 288, 3), 220, np.uint8))[4, 70, 120]
        self.assertGreater(x[0] - x[2], 0.4)

    def test_schwarzer_rauch_behaelt_seine_ballen(self):
        y, x = np.mgrid[0:160, 0:288]
        da = np.clip((80 - np.hypot(x - 144, y - 80)) / 3, 0, 1)
        eigen = np.where((x // 12 + y // 12) % 2, 8, 70)  # dark folds, grey clumps
        ebene = np.rint(255 * (1 - da) + eigen * da)[None, ..., None].repeat(9, 0).repeat(3, -1).astype(np.uint8)
        ebene[..., 2] = np.minimum(ebene[..., 2].astype(int) + 12, 255)  # violet cast
        e = effekt(farbe="#1c1a19")
        d, rein = fx.dichte(ebene, True, np.ones((9, 160, 288), np.float32))
        farbe = fx.stoff(ebene, rein, e, np.full((9, 160, 288, 3), 220, np.uint8))[4, 60:100, 110:180]
        self.assertGreater(d[4, 60:100, 110:180].min(), 0.95)
        self.assertGreater(np.ptp(farbe @ fx.GRAU), 0.12, "not flat")
        self.assertLess(np.median(farbe[..., 2] - farbe[..., 0]), 0.03, "the hue comes from the scene")

    def test_verweht_in_schwaden(self):
        y, x = np.mgrid[0:80, 0:144]
        rein = np.clip((36 - np.hypot(x - 72, y - 40)) / 10, 0, 1).astype(np.float32)
        wolke = fx.wolkenfeld(1, 80, 144, 7)[0]
        da = [fx.verwehen(rein, rein, g, wolke) for g in (1.0, 0.75, 0.5, 0.25, 0.0)]
        self.assertIs(type(da[0]), np.ndarray)
        np.testing.assert_allclose(da[0], rein, atol=1e-6)
        self.assertEqual(float(da[4].max()), 0)
        for mehr, weniger in zip(da, da[1:]):
            self.assertTrue((weniger <= mehr + 1e-6).all(), "only gets thinner")
        rand = lambda d: float(d[40, 101] / rein[40, 101])
        self.assertGreater(float(da[2][40, 72]), rand(da[2]) + 0.3, "the edge goes first, the middle last")
        voll = np.ones((80, 144), np.float32)
        halb = fx.verwehen(voll, voll, 0.5, wolke)
        self.assertAlmostEqual(float(halb.mean()), 0.5, delta=0.12)
        self.assertGreater(float(halb.std()), 0.2, "even uniform things become wisps")

    def test_auch_kleines_und_schmales_ist_ganz_da(self):
        y, x = np.mgrid[0:160, 0:288]
        for da in ([np.hypot(x - 144, y - 80) < r for r in (3, 6, 12, 30)] + [(abs(x - 144) < r) & (y > 30) for r in (2, 4, 8)]):
            huelle, _, _ = fx.raum(np.where(da, nah(5), 0).astype(np.float32), np.where(da, nah(6), 0).astype(np.float32))
            self.assertGreater(huelle[80, 144], 0.99)
            self.assertLess(huelle[80, 40], 0.01)

    def test_bild_liegt_vor_allem(self):
        self.form = fx.raum(np.ones((self.h, self.b), np.float32), np.full((self.h, self.b), 1 / 65535, np.float32))
        x = self.lege(effekt(form="bild"))
        self.assertGreater(x.min(), 190, "also in front of what is 3 m away")
        self.assertLess(self.lege(effekt(form="schicht"))[:, :34].max(), 150, "a layer, in contrast, has its depth")


class Abgleich(unittest.TestCase):
    def test_zieht_einen_gemalten_blitz_nicht_ab(self):
        vorlage, bilder = np.full((49, 36, 64, 3), 100, np.uint8), np.full((49, 36, 64, 3), 80, np.uint8)
        bilder[20:26] = 160
        e = {"start": 20 / 24, "anstieg": 0, "halten": 6 / 24, "abklingen": 0}
        l = SimpleNamespace(auftrag={"fps": 24, "effekte": [e], "fahrplan": 1})
        frei = kette.gemalt(l, np.arange(49))
        self.assertTrue(frei[20:26].all() and not frei[:14].any() and not frei[33:].any())
        ohne, mit = kern.licht_halten(bilder, vorlage), kern.licht_halten(bilder, vorlage, frei=frei)
        self.assertGreater(mit[22].mean() - mit[5].mean(), 75)
        self.assertLess(ohne[22].mean() - ohne[5].mean(), 65)
        self.assertAlmostEqual(mit[5].mean(), 96, delta=2)
        del l.auftrag["fahrplan"]
        self.assertFalse(kette.gemalt(l, np.arange(49)).any(), "older runs compute as before")

    def test_ein_feuer_die_ganze_zeit_bleibt(self):
        vorlage, bilder = np.full((49, 36, 64, 3), 80, np.uint8), np.full((49, 36, 64, 3), 115, np.uint8)
        alle = np.ones(49, bool)
        self.assertLess(kern.licht_halten(bilder, vorlage)[30].mean(), 90)
        for frei in (alle, np.arange(49) > 1):
            soll = 115 if frei.all() else 86  # without the effect it was too bright, that still holds afterwards
            self.assertAlmostEqual(kern.licht_halten(bilder, vorlage, frei=frei)[30].mean(), soll, delta=3)
        self.assertGreater(kern.licht_halten(bilder - 80, vorlage, frei=alle)[30].mean(), 60, "too dark is still brightened")

    def test_wan_zieht_das_licht_eines_effekts_nicht_ab(self):
        """The engine's raw colour never shows light from effects. In a flash it must bring back neither the picture nor the skin."""
        n, h, b = 25, 96, 160
        roh, maske = np.full((n, h, b, 3), 90, np.uint8), np.zeros((n, h, b), np.uint8)
        maske[:, 20:90, 60:100] = 1
        gemalt = roh + np.uint8(10)  # a bit too bright everywhere, that should go
        gemalt[10:14] += np.array([60, 40, 10], np.uint8)
        frei = np.zeros(n, bool)
        frei[9:15] = True
        for ohne, mit in ((kern.farbe_halten(gemalt, roh), kern.farbe_halten(gemalt, roh, frei=frei)), (kern.farbe_je_figur(gemalt, roh, maske, [1]), kern.farbe_je_figur(gemalt, roh, maske, [1], frei=frei))):
            haut = lambda x, i: x[i, 40:70, 72:88].mean((0, 1))
            self.assertLess((haut(ohne, 12) - haut(ohne, 2))[0], 50, "that way light was lost")
            np.testing.assert_allclose(haut(mit, 12) - haut(mit, 2), [60, 40, 10], atol=3)
            self.assertLess(haut(mit, 2).mean(), 99, "the rest still follows the reference")
            np.testing.assert_array_equal(mit[2], ohne[2])


class Schein(unittest.TestCase):
    def test_nur_das_licht_kommt_mit(self):
        zufall = np.random.default_rng(0)
        alt = np.repeat(zufall.integers(60, 120, (17, 128, 192, 1)), 3, -1).astype(np.uint8)
        neu = np.repeat(zufall.integers(60, 120, (17, 64, 96, 1)), 3, -1).astype(np.uint8)  # completely different structure
        neu[5:9, :, 48:] = np.clip(neu[5:9, :, 48:] * np.array([1.8, 1.5, 1.2]), 0, 255)
        karte, echt = np.zeros((17, 64, 96), np.float32), np.zeros((17, 64, 96), np.float32)
        karte[1:9, :, 48:] = 1
        echt[6:9, :, 48:] = (np.array([1, 0.5, 0.2]) ** (1 / 2.2))[:, None, None]  # the model was too early, the scene says frame 6 to 8
        aus, spitze = fx.nur_licht(alt, neu, echt, karte, LAGE)
        self.assertGreater(spitze, 0.3)
        for i in (*range(6), *range(9, 17)):
            np.testing.assert_array_equal(aus[i], alt[i])
        np.testing.assert_array_equal(aus[6, :, :70], alt[6, :, :70])
        r = aus[6, 20:100, 130:].astype(float) / alt[6, 20:100, 130:]
        self.assertGreater(r[..., 0].mean(), 1.2)
        self.assertGreater(r[..., 0].mean(), r[..., 2].mean() + 0.1, "the colour of the light comes along")
        self.assertGreater(np.corrcoef(aus[6, 20:100, 130:, 0].ravel(), alt[6, 20:100, 130:, 0].ravel())[0, 1], 0.95, "the structure stays the old one")
        self.assertGreater(r.mean(), (aus[8, 20:100, 130:].astype(float) / alt[8, 20:100, 130:]).mean())

    def test_kurzes_licht_brennt_in_ganzen_gruppen(self):
        pass_, je = np.zeros((33, 8, 8, 3), np.uint8), np.zeros((2, 33))
        je[0, 2:6], je[1, 16:18] = (0.2, 1, 0.5, 0.1), 1
        pass_[2:6, :4] = (100 * je[0, 2:6] ** (1 / 2.2))[:, None, None, None]
        pass_[16:18, 4:] = 80
        karte, an = fx.stehend(pass_, je, 2.2)
        self.assertEqual([np.flatnonzero(x).tolist() for x in an], [list(range(1, 9)), list(range(9, 25))], "the model groups 1 to 8, 9 to 16 and so on")
        self.assertLessEqual(np.ptp(karte[1:9, 0]), 2)
        self.assertAlmostEqual(int(karte[1, 0, 0, 0]), 100, delta=2)
        self.assertTrue((karte[9:25, 7] == 80).all(), "the second flash too")
        self.assertEqual((karte[0].max(), karte[25:].max()), (0, 0))
        self.assertFalse(fx.stehend(pass_, np.zeros((2, 33)), 2.2)[1].any())

    def test_langes_licht_bleibt_bei_bewegter_kamera_an_seinem_ort(self):
        je = np.clip(1 - np.arange(41) / 40, 0, 1)[None]
        pass_ = np.zeros((41, 8, 100, 3), np.uint8)
        for i in range(41):
            pass_[i, :, 90 - 2 * i : 100 - 2 * i] = round(200 * float(je[0, i]) ** (1 / 2.2))
        karte, _ = fx.stehend(pass_, je, 2.2)
        for i in (0, 10, 20, 30, 35):
            self.assertEqual(int(np.flatnonzero(karte[i, 0, :, 0] > 100)[0]), 90 - 2 * i)
            self.assertAlmostEqual(int(karte[i].max()), 200, delta=3)

    def ideal(self, je, orte, staerken):
        """A model that returns exactly the lit start frame: gain per frame at every place."""
        y, x = np.mgrid[0:64, 0:96]
        e = sum(s * np.asarray(k)[:, None, None] * np.exp(-((x - o) ** 2 + (y - 32) ** 2) / 300) for k, o, s in zip(je, orte, staerken))
        pass_ = np.rint(255 * np.clip(e / LAGE["max"], 0, 1) ** (1 / LAGE["gamma"]))[..., None].repeat(3, -1).astype(np.uint8)
        karte, an = fx.stehend(pass_, je, LAGE["gamma"])
        alt = np.full((len(e), 64, 96, 3), 90, np.uint8)
        aus, _ = fx.nur_licht(alt, licht.auflegen(alt, karte, LAGE), pass_.max(-1) / np.float32(255), karte.max(-1) / np.float32(255), LAGE, an.any(0))
        return [aus[:, 30:34, o - 2 : o + 2].mean((1, 2, 3)) - 90 for o in orte]

    def test_jedes_licht_behaelt_seine_staerke_und_seinen_takt(self):
        zeit = np.arange(49)
        blitz, lampe = np.where(zeit >= 25, np.exp(-(zeit - 25) / 3.0), 0), np.ones(49)
        (allein,), (daneben, ort) = self.ideal([blitz], [70], [4]), self.ideal([lampe, blitz], [20, 70], [0.4, 4])
        self.assertGreater(allein[25], 60)
        self.assertAlmostEqual(ort[25], allein[25], delta=8, msg="the flash stands out next to a lamp too")
        self.assertLess(ort[31], ort[25] * 0.5)
        self.assertLess(np.ptp(daneben), 4, "and the lamp keeps burning steadily")
        flackern = 1 - 0.6 * np.abs(np.sin(zeit * 0.38))
        (feuer,) = self.ideal([np.ones(49) * flackern], [48], [2])
        self.assertGreater(np.corrcoef(feuer, flackern)[0, 1], 0.95)
        self.assertGreater(feuer.max(), feuer.min() * 1.7)

    def test_malt_das_modell_kein_licht_bleibt_das_bild(self):
        alt, eins = np.full((17, 64, 96, 3), 90, np.uint8), np.ones((17, 64, 96), np.float32)
        aus, spitze = fx.nur_licht(alt, alt, eins, eins, LAGE)
        self.assertEqual(spitze, 0)
        np.testing.assert_array_equal(aus, alt)


class Stufe(Ordner):
    def rechne(self, l, modell, video):
        with contextlib.redirect_stdout(io.StringIO()):
            return kette.effekte(SimpleNamespace(ltx=modell, nur=lambda _: None, ton=None), l.fuer("effekte"), video, 24, 1, breite=192)[0]

    def test_ohne_spaete_effekte_bleibt_das_video(self):
        l = lege(self.ordner)
        l.auftrag["effekte"] = [e for e in l.auftrag["effekte"] if "effekte" not in e["stufen"]]
        video, modell = np.full((N, H, B, 3), 90, np.uint8), Falsch()
        self.assertIs(self.rechne(l, modell, video), video)
        self.assertEqual(modell.rufe, [])

    def test_was_die_grundlage_malt_kommt_nicht_doppelt(self):
        l = lege(self.ordner)
        for e in l.auftrag["effekte"]:
            e["stufen"] = ["umwelt", "oberflaeche", "menschen", "effekte"]
        video, modell = np.full((N, H, B, 3), 90, np.uint8), Falsch()
        self.assertIs(self.rechne(l, modell, video), video)

    def test_neue_ebenen_der_engine_gelten(self):
        def vergleich(l):
            """Per profile and stage: does the key stay when the engine recomputes a layer?"""
            kennung = lambda: {p: [k for _, _, k, _, _ in kette.schritte(l, p, 1)] for p in ("schnell", "voll", "ltx")}
            vorher, p = kennung(), self.ordner / "effekt-staub.mkv"
            p.write_bytes(p.read_bytes() + b"x")
            return {p: [a == b for a, b in zip(vorher[p], k)] for p, k in kennung().items()}

        self.assertEqual(vergleich(lege(self.ordner, frueh=False)), {"schnell": [True, True], "voll": [True, True, False], "ltx": [True]}, "only the effect stage computes anew")
        self.assertEqual(vergleich(lege(self.ordner)), {"schnell": [False, False], "voll": [False, False, False], "ltx": [False]}, "if the base paints an effect, it computes anew too")

    def test_jeder_effekt_einzeln_und_der_rest_bleibt(self):
        l = lege(self.ordner)
        l.auftrag["tiefe_m"] = BEREICH
        video = np.full((N, H, B, 3), 90, np.uint8)
        staub = lambda m: m.rufe[0]["quelle"] if len(m.rufe) == 1 else np.where(m.rufe[1]["tiefe"][..., None] > 30, 200, 0).repeat(3, -1).astype(np.uint8)
        modell = Falsch(staub)
        aus = self.rechne(l, modell, video)
        texte = [" ".join([r["text"].kopf, *(t for t, _ in r["text"].stuecke)]) for r in modell.rufe]
        self.assertEqual(len(texte), 2, "first the light onto the picture, then the dust on its own")
        self.assertTrue("orange flash" in texte[0] and "a woman" in texte[0] and "dust" not in texte[0])
        self.assertTrue("olling wall of dust, filmed against a solid pure black background" in texte[1] and "woman" not in texte[1])
        self.assertLess(modell.rufe[1]["tiefe"][:, :, :20].max(), 30, "nothing is prescribed next to the dust")
        np.testing.assert_array_equal(aus[:8], video[:8])
        self.assertGreater(np.abs(aus[12, :, 40:56].astype(int) - 90).mean(), 5)

    def test_gemaltes_neu_auflegen_ohne_modell(self):
        l, video, groesse = lege(self.ordner), np.full((N, H, B, 3), 90, np.uint8), (192, 128)
        l.auftrag["tiefe_m"] = BEREICH
        rechne = lambda modell, **wo: fx.male_alle(modell, l.fuer("effekte"), fx.schein(modell, l.fuer("effekte"), video, 24, 1, groesse, "mittel", 1.0, **wo)[0], 24, 1, groesse, "neu", 0.6, **wo)[0]
        erst = rechne(SimpleNamespace(ltx=Falsch(), nur=lambda _: None), ablage=self.ordner)
        wieder = rechne(None, fertig=self.ordner)
        self.assertGreater(np.abs(erst.astype(int) - video).max(), 20)
        self.assertLess(np.abs(erst.astype(int) - wieder).mean(), 2, "the same picture up to the losses of the mp4")
        (self.ordner / "ebene-staub.mp4").unlink()
        with self.assertRaisesRegex(SystemExit, "ebene-staub.mp4 is missing"):
            rechne(None, fertig=self.ordner)

    def test_falsche_laenge_faellt_auf(self):
        with self.assertRaises(SystemExit):
            self.rechne(lege(self.ordner), Falsch(), np.zeros((N - 1, H, B, 3), np.uint8))

    def test_was_danach_zu_sehen_ist(self):
        l = lege(self.ordner)
        self.assertIs(kette.zu_sehen(l, "voll"), l)
        for profil, bis in (("voll", "oberflaeche"), ("schnell", None)):
            self.assertIs(kette.zu_sehen(l, profil, bis), l.fuer("umwelt"))

    def test_ansicht_zeigt_den_eingang_je_effekt(self):
        l = lege(self.ordner)
        l.auftrag["tiefe_m"] = BEREICH
        zeilen, reihen = fahrplan.zeilen(l, "voll")
        self.assertIn("effect staub: depth", [n for n, _ in reihen])
        self.assertTrue(any("empty and fixed" in z for z in zeilen), "what the model does not get, the view does not show")
        self.assertTrue(any("pure black background" in z for z in zeilen))
        self.assertTrue(any("profile voll" in z for z in fahrplan.zeilen(l, "schnell")[0]), "the fast profile does not paint them")


if __name__ == "__main__":
    unittest.main()
