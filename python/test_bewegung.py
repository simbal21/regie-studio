"""bewegung.py without a model, with artificial motions: .venv/bin/python -m unittest python/test_bewegung.py"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    from scipy.spatial.transform import Rotation
    import bewegung as b
except ImportError as e:  # the video environment has no scipy
    raise unittest.SkipTest(f"bewegung needs the environment .venv: {e}")

NAMEN = ["Hips", "Spine1", "Chest", "Neck1", "Head", "HeadEnd", "Jaw", "LeftArm", "LeftHand", "LeftHandIndex1", "RightArm", "RightHand",
         "LeftLeg", "LeftShin", "LeftFoot", "LeftToeBase", "LeftToeEnd", "RightLeg", "RightShin", "RightFoot", "RightToeBase", "RightToeEnd"]
ELTERN = [-1, 0, 1, 2, 3, 4, 4, 2, 7, 8, 2, 10, 0, 12, 13, 14, 15, 0, 17, 18, 19, 20]
RUHE = [[0, 0, 0], [0, .1, 0], [0, .3, 0], [0, .5, 0], [0, .6, 0], [0, .75, 0], [0, .58, .08], [.2, .45, 0], [.7, .45, 0], [.75, .45, 0],
        [-.2, .45, 0], [-.7, .45, 0], [.1, -.08, 0], [.1, -.5, .02], [.1, -.92, 0], [.1, -.985, .13], [.1, -1.0, .2],
        [-.1, -.08, 0], [-.1, -.5, .02], [-.1, -.92, 0], [-.1, -.985, .13], [-.1, -1.0, .2]]
SK = b.Skelett(NAMEN, ELTERN, RUHE)
EINS = np.array([0, 0, 0, 1.0])


def ruhig(n):
    return np.tile(EINS, (n, len(NAMEN), 1))


def gang(n, tempo=1.2, gleiten=0.0, fps=30):
    """Artificial gait towards +z: standing feet stay (plus sliding m/s), swinging feet in an arc, legs by IK."""
    t = np.arange(n) / fps
    wurzel = np.stack([0 * t, np.full(n, SK.ruhe[0, 1] - 0.04), tempo * t], 1)
    q = ruhig(n)
    pos = SK.orte(q, wurzel)
    dauer, stand = 1.1, 0.6
    for versatz, namen in ((0.0, b.BEINE[0]), (0.5, b.BEINE[1])):
        ob, unter, fuss, zeh = (SK.i(x) for x in namen)
        for k in range(n):
            phase = t[k] / dauer + versatz
            nr, p = np.floor(phase), phase % 1
            auf = (nr - versatz) * dauer * tempo + stand * dauer * tempo / 2
            if p < stand:
                z, y = auf + gleiten * p * dauer, 0.0
            else:
                u = (p - stand) / (1 - stand)
                z, y = auf + gleiten * stand * dauer * (1 - u) + dauer * tempo * u * u * (3 - 2 * u), 0.12 * np.sin(np.pi * u)
            ziel = np.array([pos[k, fuss, 0], SK.ruhe[fuss, 1] + y, z - 0.1])
            b.bein(q[k], pos[k, ob], pos[k, unter], pos[k, fuss], ziel, (ob, unter), 1.0)
    return b.stetig(q), wurzel


class Grundlagen(unittest.TestCase):
    def test_quaternionen(self):
        rng = np.random.default_rng(1)
        a, c = Rotation.random(20, rng), Rotation.random(20, rng)
        v = rng.normal(size=(20, 3))
        np.testing.assert_allclose(b.drehe(a.as_quat(), v), a.apply(v), atol=1e-12)
        np.testing.assert_allclose(b.drehe(b.mal(a.as_quat(), c.as_quat()), v), (a * c).apply(v), atol=1e-12)
        halb = b.slerp(EINS, b.um_y(np.pi / 2), 0.5)
        np.testing.assert_allclose(halb, b.um_y(np.pi / 4), atol=1e-12)
        np.testing.assert_allclose(b.slerp(EINS, -b.um_y(0.4), 1.0), b.um_y(0.4), atol=1e-12)  # short way despite the sign

    def test_skelett(self):
        np.testing.assert_allclose(SK.orte(ruhig(1), SK.ruhe[:1])[0], SK.ruhe, atol=1e-12)
        self.assertAlmostEqual(SK.ruhe[:, 1].min(), 0)
        q = Rotation.random(len(NAMEN) * 5, np.random.default_rng(2)).as_quat().reshape(5, len(NAMEN), 4)
        pos = SK.orte(q, np.zeros((5, 3)), g=0.7)
        for j, e in enumerate(ELTERN):
            if e >= 0:
                np.testing.assert_allclose(np.linalg.norm(pos[:, j] - pos[:, e], axis=1), 0.7 * np.linalg.norm(SK.ruhe[j] - SK.ruhe[e]))

    def test_sparsam(self):
        da, klein = SK.sparsam()
        self.assertIn("HeadEnd", klein.namen)
        self.assertIn("LeftToeBase", klein.namen)
        for weg in ("Jaw", "LeftHandIndex1", "LeftToeEnd"):
            self.assertNotIn(weg, klein.namen)
        for i, e in enumerate(klein.eltern):
            if e >= 0:
                self.assertEqual(klein.namen[e], NAMEN[ELTERN[da[i]]])

    def test_zeitlich(self):
        winkel = np.arange(60) / 30 * 2.0
        q = b.um_y(winkel)[:, None]
        q[30:] *= -1  # sign jump from the model
        neu = b.zeitlich(b.stetig(q), np.arange(47) / 24 * 30, True)
        np.testing.assert_allclose(neu[:, 0], b.um_y(np.arange(47) / 24 * 2.0), atol=1e-4)
        self.assertTrue((np.sum(neu[1:] * neu[:-1], -1) > 0).all())


class Datei(unittest.TestCase):
    def test_vorwaertskinematik_aus_der_datei(self):
        q, wurzel = gang(90)
        g = 0.8
        aq, ah = b.fertig(SK, q, wurzel, g, np.array([2.0, -3.0]), np.linspace(0, 0.3, 72), np.arange(72) * 30 / 24, 24)
        d = json.loads(json.dumps(b.datei_daten(SK, aq, ah, g, 24, "x", 1)))
        namen, eltern = d["namen"], d["eltern"]
        ruhe, dreh, soll = np.array(d["ruhe"]["positionen"]), np.array(d["drehungen"]), np.array(d["positionen"])
        self.assertEqual(dreh.shape, (72, len(namen), 4))
        ist = b.Skelett(namen, eltern, ruhe).orte(dreh, soll[:, eltern.index(-1)], d["groesse"])
        self.assertLess(np.linalg.norm(ist - soll, axis=-1).max(), 0.01)
        np.testing.assert_allclose(d["ruhe"]["drehungen"], [EINS] * len(namen))
        self.assertTrue((np.sum(dreh[1:] * dreh[:-1], -1) > 0).all())
        self.assertIn("kimodo", d["bezug"])


class Fuesse(unittest.TestCase):
    def test_standfuss_haelt(self):
        q, wurzel = gang(150, gleiten=0.15)
        boden = np.zeros(150)
        vorher = b.rutschen(SK.orte(q, wurzel), NAMEN, teil="ToeBase")
        neu, steht = b.fuesse_festhalten(SK, q, wurzel, 1.0, boden, 30)
        pos = SK.orte(neu, wurzel)
        nachher = b.rutschen(pos, NAMEN, teil="ToeBase")
        self.assertGreater(vorher, 12)
        self.assertLess(nachher, vorher / 3)
        self.assertGreater(steht.mean(), 0.3)
        # the knee does not snap: its acceleration stays in the range of the original
        knie = SK.i("LeftShin")
        a = lambda p: np.linalg.norm(np.diff(p[:, knie], 2, axis=0), axis=1).max()
        self.assertLess(a(pos), 1.5 * a(SK.orte(q, wurzel)))
        self.assertGreater(pos[:, :, 1].min(), -0.02)

    def test_bahn_ohne_knicke(self):
        h = np.stack([np.zeros(150), np.ones(150), np.arange(150) * 0.05], 1)
        np.testing.assert_allclose(b.ruhige_bahn(h), h, atol=1e-9)  # what is uniform stays so, also at the ends
        krumm = h.copy()
        krumm[15::15, 0] += 0.02
        knick = lambda x: np.abs(np.diff(x[:, 0], 2)).max()
        self.assertLess(knick(b.ruhige_bahn(krumm)), knick(krumm) / 5)
        self.assertEqual(b.ruhige_bahn(h[:1]).shape, (1, 3))

    def test_ohne_kontakt_unveraendert(self):
        q, wurzel = gang(60)
        hoch = wurzel + [0, 1.0, 0]
        neu, steht = b.fuesse_festhalten(SK, q, hoch, 1.0, np.zeros(60), 30)
        self.assertFalse(steht.any())
        np.testing.assert_allclose(neu, q, atol=1e-9)

    def test_nichts_unter_dem_boden(self):
        q, wurzel = gang(60)
        tief = wurzel - [0, 0.05, 0]
        neu, _ = b.fuesse_festhalten(SK, q, tief, 1.0, np.zeros(60), 30)
        zeh = [SK.i("LeftToeBase"), SK.i("RightToeBase")]
        self.assertGreater(SK.orte(neu, tief)[:, zeh, 1].min(), SK.ruhe[zeh[0], 1] - 0.015)


class Puppe:
    """Stand-in for Kimodo: follows the target path and takes over the given poses."""

    def __init__(self, fehler=0.01):
        self.rufe, self.fehler, self.hebt = [], fehler, set()

    def generate(self, text, duration, steps, seed, heading, constraints):
        n = round(duration * 30)
        self.rufe.append((text, n, constraints, heading))
        bahn = next(c for c in constraints if c["type"] == "root2d")
        xz = np.stack([np.interp(np.arange(n), [0, *bahn["frame_indices"]], np.r_[0, np.array(bahn["smooth_root_2d"])[:, k]]) for k in (0, 1)], 1)
        q = ruhig(n)
        hueft = np.stack([xz[:, 0], np.full(n, SK.ruhe[0, 1]), xz[:, 1]], 1)
        for c in constraints:
            if c["type"] == "fullbody":
                lokal = Rotation.from_rotvec(np.reshape(c["local_joints_rot"], (-1, 3))).as_quat().reshape(-1, len(NAMEN), 4)
                glob = lokal.copy()
                for j, e in enumerate(ELTERN[1:], 1):
                    glob[:, j] = b.mal(glob[:, e], lokal[:, j])
                q[c["frame_indices"]] = glob
                hueft[c["frame_indices"]] = np.array(c["root_positions"]) + [self.fehler, 0, 0]  # never quite exact
        if seed in self.hebt:  # this attempt plays the action: left arm up in the middle
            q[n // 3 : 2 * n // 3, [NAMEN.index("LeftArm"), NAMEN.index("LeftHand")]] = Rotation.from_euler("z", 80, degrees=True).as_quat()
        m = np.stack([Rotation.from_quat(x).as_matrix() for x in q])
        return {"global_rot_mats": m, "root_positions": hueft, "smooth_root_pos": np.stack([hueft[:, 0], hueft[:, 1] * 0, hueft[:, 2]], 1)}


class Lang(unittest.TestCase):
    def test_stuecke(self):
        t = np.arange(800) / 30
        v = np.where((t > 7) & (t < 8), 0.0, 1.5)  # pause at 7 to 8 s
        soll = np.stack([0 * t, np.cumsum(v) / 30], 1)
        teile = b.stuecke(soll)
        self.assertEqual(teile[0][0], 0)
        self.assertEqual(teile[-1][1], 800)
        for (a, e), (c, _) in zip(teile, teile[1:]):
            self.assertEqual(e - c, b.UEBERLAPPUNG)
        self.assertTrue(all(60 <= e - a <= b.HOECHSTENS for a, e in teile), teile)
        self.assertTrue(7 * 30 < teile[0][1] - b.UEBERLAPPUNG // 2 < 8 * 30, teile)  # crossfade lies in the pause
        self.assertEqual(b.stuecke(soll[:230]), [(0, 230)])
        rennen = np.stack([0 * t[:180], np.arange(180) / 30 * 4.5], 1)  # 27 m in 6 s: Kimodo would stop at 15 m
        teile = b.stuecke(rennen)
        self.assertGreater(len(teile), 2)
        for a, e in teile:
            self.assertLess(np.linalg.norm(rennen[e - 1] - rennen[a]), b.REICHWEITE + 1)

    def test_keine_kaputten_stuecke(self):
        for tempo in (0.0, 1.5, 4.5, 6.5, 9.0, 12.0):
            for n in (*range(2, 200), *range(200, 1000, 7), 299, 300, 301, 329, 330, 331):
                teile = b.stuecke(np.stack([0 * np.arange(n), np.arange(n) / 30 * tempo], 1))
                self.assertEqual((teile[0][0], teile[-1][1]), (0, n))
                for i, (a, e) in enumerate(teile):
                    self.assertTrue(e <= n and e - a <= b.HOECHSTENS and (not i or e - a > b.UEBERLAPPUNG), (tempo, n, teile))

    def test_schleife_behaelt_den_blick_im_halt(self):
        z = np.r_[-np.arange(60) * 0.1, np.full(30, -5.9), -5.9 - np.arange(1, 31) * 0.1]
        q, _ = b.ablaufen(np.tile(EINS, (31, 3, 1)), np.tile([0, 1.0, 0], (31, 1)), 1.4, np.stack([0 * z, z], 1), 1.0)
        np.testing.assert_allclose(np.abs(q[:, 0, 1]), 1, atol=1e-6)  # always 180 degrees, also while halting

    def test_nahtlos(self):
        n = 700
        soll = np.stack([0.5 * np.sin(np.arange(n) / 100), np.arange(n) / 30 * 1.2], 1)
        puppe = Puppe()
        (q, h, bahn), seed, texte, naehte = b.erzeuge(puppe, SK, lambda a, e: f"{a}-{e}", soll, list(range(0, n, 15)), 0.0, [0, 1])
        self.assertEqual((len(q), len(h), len(bahn)), (n, n, n))
        self.assertGreaterEqual(len(naehte), 2)
        self.assertLess(np.abs(h[:, [0, 2]] - soll).max(), 0.1)
        pos = SK.orte(q, h)
        self.assertLess(b.naht(pos, naehte)[0], 1.5)  # speed at the seam as elsewhere
        self.assertLess(np.abs(np.diff(pos, 2, axis=0)).max(), 0.012)  # no jump: the doll is 1 cm off at each seam
        # each following piece gets 30 whole poses, starting at the origin, and no contradicting path constraint on them
        folge = [c for _, _, c, _ in puppe.rufe if c[0]["type"] == "fullbody"]
        self.assertEqual(len(folge), 2 * len(naehte))
        self.assertEqual(len(folge[0][0]["frame_indices"]), b.UEBERLAPPUNG)
        np.testing.assert_allclose(folge[0][0]["smooth_root_2d"][0], [0, 0], atol=1e-9)
        self.assertGreaterEqual(min(folge[0][1]["frame_indices"]), b.UEBERLAPPUNG)


def pose(t, ganz=True, haende=("Left", "Right"), hoch=80, ort=(0.0, 0.0)):
    """A set pose as the engine sends it: left arm up, hips at rest height, legs as in the skeleton."""
    dreh = {n: EINS.tolist() for n in NAMEN}
    dreh["LeftArm"] = dreh["LeftHand"] = Rotation.from_euler("z", hoch, degrees=True).as_quat().tolist()
    bein = np.linalg.norm(SK.ruhe[13] - SK.ruhe[12]) + np.linalg.norm(SK.ruhe[14] - SK.ruhe[13])
    return {"t": t, "ganz": ganz, "haende": list(haende), "huefte": [ort[0], float(SK.ruhe[0, 1]), ort[1]], "bein": float(bein), "dreh": dreh}


class Posen(unittest.TestCase):
    def weg(self, posen, n=400, tempo=0.0, hoehe=None):
        x = np.arange(n) / 30 * tempo
        return {"hoehe": hoehe or float(SK.ruhe[SK.i("Head"), 1]) + 0.2, "gaenge": ["stand", "stand"], "steht": True, "punkte": [0, 1, 2],
                "lage": [[a, 0, 0, np.pi] for a in x], "posen": posen}

    def test_umrechnung(self):
        w = self.weg([pose(1.0), pose(2.0, ganz=False, haende=["Right"]), pose(3.0, ganz=False, haende=[])])
        v = b.vorbereiten(w, hoehe_normal=w["hoehe"])
        p, r = b.haltungen(SK, w, v)  # while walking without a placed arm there is no fixed point
        self.assertEqual((p["bild"], p["art"], r["bild"], r["art"]), (30, ["fullbody"], 60, ["right-hand"]))
        np.testing.assert_allclose(p["h"], SK.ruhe[0], atol=1e-9)
        self.assertEqual(r["gelenke"], [SK.i("RightHand")])
        np.testing.assert_allclose(b.daneben(SK, SK.orte(p["q"][None], p["h"][None])[0], p), 0, atol=1e-9)
        gross = {**self.weg([{**pose(1.0), "huefte": [0, 2 * float(SK.ruhe[0, 1]), 0], "bein": 2 * pose(1.0)["bein"]}]), "hoehe": 2 * w["hoehe"]}
        np.testing.assert_allclose(b.haltungen(SK, gross, b.vorbereiten(gross, hoehe_normal=w["hoehe"]))[0]["h"], SK.ruhe[0], atol=1e-9)

    def test_feste_punkte_kommen_an(self):
        zeilen, puppe = [], Puppe()
        posen = [pose(1.0), pose(12.0, hoch=-60)]  # the second one lies beyond the seam
        d = b.figur(puppe, SK, "anna", self.weg(posen), {"form": "person.woman"}, seeds=[0], melde=zeilen.append)
        ruf = [c for _, _, cs, _ in puppe.rufe for c in cs if c["type"] == "fullbody" and len(c["frame_indices"]) == 1]
        self.assertEqual(len(ruf), 2)
        self.assertEqual(ruf[0]["frame_indices"], [30])
        self.assertLess(ruf[1]["frame_indices"][0], b.HOECHSTENS)
        for (t, w) in ((1.0, 80), (12.0, -60)):
            q = d["drehungen"][round(t * 24)][d["namen"].index("LeftArm")]
            self.assertGreater(Rotation.from_quat(q).as_euler("zyx", degrees=True)[0] / w, 0.3)  # a single frame, the rest gets smoothed
        self.assertEqual(sum("pose at" in z for z in zeilen), 2)
        self.assertTrue(all("pose=" in z for z in zeilen if "seed=" in z))
        self.assertEqual(d["text"], "A person stands and looks around.")  # two poses in the same spot are a standing still

    def test_wer_die_haltung_weit_verfehlt_bleibt_wie_gesetzt(self):
        class Daneben(Puppe):  # runs half a metre beside the path, like Kimodo in a fast sprint
            def generate(self, *a, **k):
                aus = super().generate(*a, **k)
                return {**aus, "root_positions": aus["root_positions"] + [0.5, 0, 0]}

        for locker, bleibt in ((False, True), (True, False)):  # if it misses only the hanging arm it set itself, that does not count
            zeilen = []
            d = b.figur(Daneben(), SK, "anna", self.weg([{**pose(1.0), "locker": locker}]), {"form": "person.woman"}, seeds=[0], melde=zeilen.append)
            self.assertEqual((d is None, any("stays" in z for z in zeilen)), (bleibt, bleibt))

    def test_naeher_an_der_pose_gewinnt(self):
        w = self.weg([pose(2.0, hoch=0)], n=150)
        v = b.auftrag(SK, "anna", w)
        puppe = Puppe()
        puppe.hebt = {0}  # raises the arm exactly where it should hang
        for taten in ((), [(30, 90)]):  # even if the wrong arm played the action more clearly
            self.assertEqual(b.erzeuge(puppe, SK, v["sag"], v["soll"], v["ids"], v["blick"], [0, 1], posen=v["posen"], taten=taten)[1], 1)

    def test_naht_liegt_nicht_vor_einer_pose(self):
        still = np.zeros((700, 2))
        self.assertEqual(b.stuecke(still)[0], (0, 300))
        for posen in ([300], [310, 575], [150, 299, 301]):
            for _, e in b.stuecke(still, posen=posen)[:-1]:
                self.assertFalse([p for p in posen if 0 <= p - e < 20], (posen, e))
        jede = b.stuecke(still, posen=range(0, 700, 30))  # constant pose: a point every second, still valid pieces
        self.assertTrue(all(60 <= e - a <= b.HOECHSTENS for a, e in jede), jede)

    def test_pose_zwischen_zwei_bildern_bleibt_auf_dem_weg(self):
        w = self.weg([pose(1.25, ganz=False, ort=(1.25 * 5, 0))], tempo=5.0, n=100)
        v = b.vorbereiten(w, hoehe_normal=w["hoehe"])
        p, = b.haltungen(SK, w, v)
        np.testing.assert_allclose(p["h"][[0, 2]], v["soll"][p["bild"]], atol=1e-6)

    def test_naht_meidet_eine_pose_auch_im_lauf(self):
        x = np.concatenate([np.arange(290) * 0.15, np.full(410, 289 * 0.15)])  # walks, stops shortly before frame 300
        soll = np.stack([x, np.zeros(700)], 1)
        for _, e in b.stuecke(soll, reichweite=1e9, posen=[302])[:-1]:
            self.assertFalse(0 <= 302 - e < 15, e)

    def test_wer_hockt_steht_nicht_noch_herum(self):
        n = 180
        w = {**self.weg([pose(3.0)], n=n), "gaenge": ["crouch", "hocke"], "steht": False, "punkte": [0, 2, 6]}
        w["lage"] = [[*p[:0], min(i / 30, 2) * 1.5, *p[1:]] for i, p in enumerate(w["lage"])]
        self.assertEqual(b.auftrag(SK, "a", w)["sag"](0, n), "A person walks crouched, then crouches in place.")

    def test_hand_faehrt_nicht_durch_den_kopf(self):
        kopf, arm = b.kopfgrenze(SK, []), SK.i("RightHand")
        self.assertTrue((kopf == b.KOPF_FREI).all())
        self.assertTrue((b.kopfgrenze(SK, [], {"tags": [{"art": "handlung", "text": "she wipes her face"}]}) == 0).all())
        self.assertTrue((b.kopfgrenze(SK, [], {"tags": [{"text": "she wipes her face", "von": 1, "bis": 2}]}) == 0).all())
        self.assertTrue((b.kopfgrenze(SK, [], {"tags": [{"art": "handlung", "text": "he turns his head to the door and waves"}]}) == b.KOPF_FREI).all())
        q, h = ruhig(6), np.tile(SK.ruhe[0], (6, 1))
        pos = SK.orte(q, h)
        self.assertEqual(b.im_kopf(SK, pos, kopf), [])
        mitte = (pos[3, SK.i("Head")] + pos[3, SK.i("HeadEnd")]) / 2
        pos[3, arm] = mitte + [0.05, 0, 0]
        (t, seite, d), = b.im_kopf(SK, pos, kopf)
        self.assertEqual((round(t * 30), seite), (3, "Right"))
        self.assertLess(d, b.KOPF_FREI)

    def test_hand_am_kopf_bekommt_einmal_einen_weg_vorbei(self):
        class Wischt(Puppe):  # moves the left hand through the head at 1 s, unless a point is set there
            def generate(self, *a, constraints, **k):
                r = super().generate(*a, constraints=constraints, **k)
                r["frei"] = any(c["type"] == "left-hand" for c in constraints)
                return r
        w = self.weg([pose(0.0, hoch=0), pose(2.0, hoch=0)], n=70)
        w["zwischen"] = [pose(1.0, hoch=0)]
        echt, wische = b.aus_clip, []

        def aus_clip(r):
            q, h, x = echt(r)
            wische.append(not r["frei"])
            return q, h, x
        weg, b.aus_clip = b.handweg, aus_clip  # the stand-in only pretends that the hand is in the head

        def nah(sk, pos):
            d = np.full((len(pos), 2), 0.4)
            if len(pos) > 1 and wische and wische[-1]:
                d[len(pos) // 2, 0] = 0.05
            return d
        b.handweg = nah
        zeilen = []
        try:
            b.figur(Wischt(), SK, "m", w, seeds=[0], melde=zeilen.append)
        finally:
            b.handweg, b.aus_clip = weg, echt
        self.assertEqual(wische, [True, False])
        self.assertTrue([z for z in zeilen if "recomputed with a pose" in z], zeilen)
        self.assertFalse([z for z in zeilen if "NOTE" in z], zeilen)

    def test_beide_haende_zugleich_am_kopf(self):
        w = {**self.weg([pose(0.0, hoch=0), pose(2.0, hoch=0)], n=70), "zwischen": [pose(1.0, hoch=0)]}
        v = b.vorbereiten(w, hoehe_normal=w["hoehe"])
        v["posen"] = b.haltungen(SK, w, v)
        dazu = b.vorbei(SK, w, v, [(0.97, "Left", 0.05), (1.03, "Right", 0.05)], b.kopfgrenze(SK, []))
        self.assertEqual([p["art"] for p in dazu], [["left-hand"], ["right-hand"]])

    def test_freier_versuch_gewinnt_gegen_weiteren_ausschlag(self):
        soll, sag = np.zeros((60, 2)), lambda a, e: "A person waves."
        puppe, echt = Puppe(), b.handweg
        puppe.hebt = {0}  # attempt 0 swings out wide, but with the hand just inside the head
        b.handweg = lambda sk, pos: np.full((len(pos), 2), 0.13 if np.ptp(pos[:, SK.i("LeftHand"), 1]) > 0.1 else 0.4)
        try:
            waehle = lambda frei: b.erzeuge(puppe, SK, sag, soll, [0, 59], np.pi, [0, 1], taten=[(0, 60)], frei=frei)[1]
            self.assertEqual((waehle(None), waehle(np.full(2, b.KOPF_FREI))), (0, 1))
        finally:
            b.handweg = echt

    def test_satz_im_stand(self):
        w = {**self.weg([pose(1.0)]), "gaenge": ["hocke"], "steht": False, "punkte": [0, 5]}
        self.assertEqual(b.auftrag(SK, "a", w)["sag"](0, 150), "A person crouches in place.")


class Wahl(unittest.TestCase):
    def test_mit_handlung_gewinnt_wer_ausholt(self):
        soll = np.stack([np.zeros(150), np.arange(150) / 30], 1)
        puppe = Puppe()
        puppe.hebt = {1}
        rufe = lambda **k: b.erzeuge(puppe, SK, lambda a, e: "x", soll, list(range(0, 150, 15)), 0.0, [0, 1], **k)[1]
        self.assertEqual(rufe(), 0)
        self.assertEqual(rufe(taten=[(40, 120)]), 1)


class Bedingung(unittest.TestCase):
    def test_kimodo_nimmt_die_posen(self):
        ordner = b.WURZEL / "modelle" / "kimodo"
        try:
            from kimodo_mlx.constraints import prepare
            from kimodo_mlx.skeleton import Soma

            soma = Soma(ordner)
        except Exception as e:
            self.skipTest(f"Kimodo files are missing: {e}")
        sk = b.Skelett(soma.full.names, soma.full.parents, soma.full.rest)
        q = np.tile(b.um_y(np.pi / 3), (30, 77, 1))
        hueft = np.stack([np.zeros(30), np.full(30, 0.98), np.arange(30) / 60], 1)
        c = b.bedingung(sk, q, hueft, hueft[:, [0, 2]])
        stat = lambda n: (np.zeros(n, "f"), np.ones(n, "f"))
        modell = type("M", (), {"dim": 369, "stats": {"global_root": stat(5), "body": stat(364)}})
        (maske, wert), _ = prepare(soma, modell, 90, [c, {"type": "root2d", "frame_indices": [30, 89], "smooth_root_2d": [[0, .5], [0, 2]]}])
        richtung = b.kurs(sk, q[0], hueft[0])  # the same calculation as Kimodo's, from the hip joints
        self.assertAlmostEqual(float(wert[0, 3]), np.cos(richtung), 4)
        self.assertAlmostEqual(richtung, np.pi / 3, 2)
        self.assertEqual(int(maske[0].sum()), 2 + 1 + 2 + 3 * 30)
        # set poses: exactly at their frame, hands alone leave the legs free, and the path may be at the same frame
        ganz = b.bedingung(sk, q[:1], hueft[:1], hueft[:1, [0, 2]], [40])
        hand = b.bedingung(sk, q[:1], hueft[:1], hueft[:1, [0, 2]], [60], "left-hand")
        (maske, wert), _ = prepare(soma, modell, 90, [{"type": "root2d", "frame_indices": [0, 40, 60], "smooth_root_2d": [[0, 0]] * 3}, ganz, hand])
        self.assertEqual([int(maske[i].sum()) for i in (0, 30, 40, 60)], [2, 0, 2 + 1 + 2 + 3 * 30, 2 + 1 + 2 + 2 * 3 + 6])


class Text(unittest.TestCase):
    def test_phrase(self):
        self.assertEqual(b.phrase("the old woman slowly bends down and picks up a coin"), "slowly bends down and picks up a coin")
        self.assertEqual(b.phrase("waving at the baker, carrying a box"), "waves at the baker and carries a box")
        self.assertEqual(b.phrase("she is running"), "runs")
        self.assertIsNone(b.phrase("rain starts"))
        self.assertIsNone(b.phrase("a red coat"))

    def test_wer(self):
        objekte = {"kiste": {"an": "anna.handR", "tags": [{"text": "a wooden crate"}]}}
        self.assertEqual(b.wer("anna", {"form": "person.elderly"}, objekte), "An old person carrying a crate")
        alt = {"k": {"an": "anna", "teil": "hand_l", "tags": [{"text": "a bag"}]}}
        self.assertEqual(b.wer("anna", {"form": "person.woman"}, alt), "A person carrying a bag")
        self.assertEqual(b.wer("ben", {"form": "person.child", "tags": [{"text": "a tired boy"}]}, objekte), "A tired child")
        self.assertEqual(b.wer("ben", {"form": "person.man", "tags": [{"text": "a man in an old brick-red coat"}]}, {}), "A person")
        self.assertEqual(b.wer("eva", {"form": "person.woman", "tags": [{"text": "the woman"}, {"text": "she stops in front of the old man and the child", "art": "handlung"}]}, {}), "A person")
        self.assertEqual(b.wer("eva", {"form": "person.woman", "tags": [{"text": "an old woman"}]}, {}), "An old person")

    def test_satz(self):
        self.assertEqual(b.satz(["walk", "walk"], True), "A person stands and looks around, then walks at a steady pace.")
        taten = b.handlungen({"tags": [{"text": "waves at a friend", "art": "handlung", "von": "gruss", "bis": "gruss+1"},
                                       {"text": "a green coat"}, {"text": "shouts", "art": "ton"}]}, {"gruss": 1.0})
        self.assertEqual(taten, [(1.0, 2.0, "waves at a friend")])
        self.assertEqual(b.satz(["walk"], False, "A child", [0, 4], taten), "A child walks at a steady pace and waves at a friend.")
        self.assertEqual(b.satz(["walk"], False, "A child", [0, 4], taten, 5, 9), "A child stands and looks around.")
        self.assertEqual(b.satz(["walk"], True, "A person", [2, 16], [], 9, 16), "A person walks at a steady pace.")  # the initial state belongs in the first piece
        halt = [(1.5, 4.0, b.GANG["stand"]), (1.5, 4.0, "jumps and waves")]  # someone who does something while standing
        self.assertEqual(b.satz(["walk"], False, "A child", [0, 5], halt), "A child walks at a steady pace, then stops and jumps and waves.")

    def test_maschine_bleibt_still_nicht_stehen(self):
        self.assertNotIn("still", " ".join(b.GANG.values()))


class Szene(unittest.TestCase):
    def test_szene_wird_skelett_und_nichts_wird_ueberschrieben(self):
        with tempfile.TemporaryDirectory() as ordner:
            pfad = Path(ordner) / "probe.json"
            szene = {"name": "probe", "objekte": {"a": {"form": "person.man", "weg": [{"t": 0}, {"t": 12}], "tags": []},
                                                  "b": {"form": "person.man", "weg": [{"t": 0}, {"t": 12}], "bewegung": "fertig.json"}}}
            pfad.write_text(json.dumps(szene))
            n = 362
            lage = np.stack([0 * np.arange(n), 0 * np.arange(n), -np.arange(n) / 30 * 1.0, 0 * np.arange(n)], 1)
            weg = {"a": {"hoehe": 1.92, "gaenge": ["walk"], "steht": False, "punkte": [0, 12], "lage": lage.tolist()}}
            weg["b"] = weg["a"]
            alt, b.engine_wege = b.engine_wege, lambda p: {"fps": 24, "bilder": 289, "wege": weg}
            try:
                neu = b.szene_natuerlich(pfad, versuche=1, melde=lambda z: None, modell=(Puppe(fehler=0), SK))
            finally:
                b.engine_wege = alt
            self.assertEqual(neu.name, "probe-natuerlich.json")
            self.assertEqual(json.loads(pfad.read_text()), szene)
            o = json.loads(neu.read_text())["objekte"]["a"]
            self.assertEqual(json.loads(neu.read_text())["objekte"]["b"], szene["objekte"]["b"])  # what was made by hand stays
            d = json.loads((Path(ordner) / o["bewegung"]).read_text())
            self.assertEqual((o["form"], o["weg"], len(d["positionen"]), len(d["drehungen"])), ("person.man", szene["objekte"]["a"]["weg"], 289, 289))
            self.assertTrue(d["naehte"])
            huefte = np.array(d["positionen"])[:, 0]
            self.assertAlmostEqual(float(huefte[-1, 2]), -12.0, delta=0.3)


if __name__ == "__main__":
    unittest.main()
