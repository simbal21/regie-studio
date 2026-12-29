"""Chain without a model: crop, colour, regions at the fine time step, reuse of finished stages."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import ausschnitt
import kern
import kette
import regionen


def laeufer(n=17, H=320, B=576):
    m = np.zeros((n, H, B), bool)
    for i in range(n):
        m[i, 80:240, 60 + 20 * i : 110 + 20 * i] = True
    return m


class Ausschnitte(unittest.TestCase):
    def test_fenster_folgt_der_figur_ganz(self):
        m = laeufer()
        f = ausschnitt.bahn(m)
        for maske, (x, y, b, h) in zip(m, f):
            yy, xx = np.where(maske)
            self.assertTrue(x <= xx.min() and xx.max() < x + b and y <= yy.min() and yy.max() < y + h)
        self.assertIsNone(ausschnitt.bahn(np.zeros((17, 64, 64), bool)))

    def test_hin_und_zurueck_laesst_das_bild_stehen(self):
        m = laeufer()
        x = np.linspace(0, 6, 576)
        bild = np.repeat(np.rint(127 + 90 * np.sin(x[None, :, None] + np.arange(320)[:, None, None] / 40)).astype(np.uint8), 3, -1)
        bilder = np.stack([bild] * 17)
        f = ausschnitt.bahn(m)
        zurueck = ausschnitt.hinein(bilder, ausschnitt.heraus(bilder, f, (512, 512)), f, m)
        self.assertLess(np.abs(zurueck.astype(int) - bilder).mean(), 1)
        gruen = ausschnitt.hinein(bilder, np.zeros((17, 512, 512, 3), np.uint8), f, m)
        self.assertLess(gruen[8, 160, 60 + 20 * 8 + 25].max(), 5)
        np.testing.assert_array_equal(gruen[8, :, 500:], bilder[8, :, 500:])

    def test_kein_harter_rand_wo_die_figur_aus_dem_fenster_ragt(self):
        f = np.tile([100.0, 0, 200, 200], (3, 1))
        aus = ausschnitt.hinein(np.full((3, 200, 400, 3), 200, np.uint8), np.zeros((3, 320, 320, 3), np.uint8), f, np.ones((3, 200, 400), bool))
        self.assertLess(np.abs(np.diff(aus[1, 100, :, 0].astype(int))).max(), 15)
        self.assertEqual(aus[1, 0, 200, 0], 0)


class Farbe(unittest.TestCase):
    def test_stich_geht_struktur_bleibt(self):
        rng = np.random.default_rng(1)
        vorlage = np.full((5, 320, 576, 3), 100, np.uint8)
        muster = rng.integers(-20, 20, (5, 320, 576, 1))
        bunt = np.clip(vorlage + muster + [40, 0, -30], 0, 255).astype(np.uint8)
        aus = kern.farbe_halten(bunt, vorlage)
        self.assertLess(np.abs(aus.reshape(-1, 3).mean(0) - 100).max(), 1.5)
        self.assertGreater(np.corrcoef(aus[0, ..., 0].ravel().astype(float), muster[0, ..., 0].ravel())[0, 1], 0.98)


class Regionen(unittest.TestCase):
    def test_wan_takt(self):
        m = np.zeros((17, 64, 64), int)
        m[9:13, :32, :32] = 1
        d = regionen.deckung(m == 1, 5, 2, 2)
        self.assertEqual(d[:, 0, 0].tolist(), [0, 0, 0, 1, 0])
        self.assertEqual(regionen.zeitfenster(0.4, 0.5, 5, 24, 4).tolist(), [0, 0, 0, 1, 0])

    def test_text_ohne_malersprache_mit_besetzung(self):
        a = {"global": "photorealistic film still, rainy street", "details": {"vorn": ["bag"]}, "objekte": [{"look": "the courier.", "besetzung": "slim woman, 28", "details": ["keys"]}]}
        t = regionen.fuers_video(a, True)
        self.assertNotIn("still", t["global"])
        self.assertIn("rainy street", t["global"])
        self.assertEqual((t["objekte"][0]["look"], t["objekte"][0]["details"], t["details"]), ("the courier, slim woman, 28", [], {}))
        self.assertEqual(regionen.fuers_video(a, False)["details"], a["details"])
        self.assertEqual(regionen.fuers_video(a, False)["global"], a["global"])


class TextFuerWan(unittest.TestCase):
    """Wan reads 512 tokens. What goes beyond was silently dropped, and the main figure stood at the back."""

    def szene(self):
        ding = lambda nr, look, **m: {"id": f"o{nr}", "nummer": nr, "genau": "gefuehrt", "look": look, "zeitlich": [], **m}
        haeuser = [ding(i, f"house {i} " + "old plaster " * 8) for i in range(1, 39)]
        bus, frau = ding(39, "red city bus"), ding(40, "the courier in a red jacket", person=True, zeitlich=[{"text": "she sprints off", "art": "handlung", "von": 0, "bis": 1}, {"text": "loud steps", "art": "ton", "von": 0, "bis": 1}])
        flasche = ding(41, "green bottle", genau="exakt")
        m = np.zeros((5, 64, 96), np.uint8)
        for i in range(1, 39):
            m[:, :48, 2 * i : 2 * i + 2] = i
        m[:, 48:, :48], m[:, 48:, 48:56], m[:, 48:, 60:64] = 39, 40, 41
        return {"global": "a street", "fps": 24, "objekte": [*haeuser, bus, frau, flasche], "ablauf": [{"text": "rain sets in", "art": "handlung", "von": 0, "bis": 1}, {"text": "a deep explosion", "art": "ton", "von": 0, "bis": 1}]}, m

    def test_menschen_zuerst_haeuser_zuletzt_ohne_ton(self):
        a, m = self.szene()
        kopf, stuecke = regionen.text_aus(regionen.fuer_oberflaeche(a), m, geordnet=True)
        texte = [t for t, _ in stuecke]
        self.assertEqual(texte[:5], ["the courier in a red jacket.", "green bottle.", "she sprints off.", "rain sets in.", "red city bus."])
        self.assertTrue(all(t.startswith("house") for t in texte[5:]))
        self.assertNotIn("explosion", kopf + " ".join(texte))
        self.assertNotIn("steps", kopf + " ".join(texte))
        kopf, stuecke = regionen.text_aus(regionen.fuers_video(a, True), m)
        self.assertEqual([t for t, _ in stuecke][:3], ["rain sets in.", "a deep explosion.", f"house 1 {'old plaster ' * 8}".strip() + "."], "the first model also makes sound and keeps everything")
        self.assertIn("loud steps", kopf)

    def test_bei_40_objekten_bleibt_die_hauptfigur_ganz(self):
        import contextlib
        import io

        import wan

        a, m = self.szene()
        gesehen = {}

        def lang(video, text, plan, **k):
            gesehen["text"] = text(np.arange(5))
            return video

        l = SimpleNamespace(auftrag=dict(a, groesse=[96, 64]), masken=m, farbe=None, figuren=None, stufe=None, effekte=None)
        with mock.patch.object(kette, "im_format", lambda *_: (96, 64)):
            kette.oberflaeche(SimpleNamespace(nur=lambda _: None, wan=SimpleNamespace(lang=lang)), l, np.zeros((5, 64, 96, 3), np.uint8), 24, 1, 96, [0.45, 0.0], farbe=0)
        w, text = wan.Wan(), gesehen["text"]
        w._netz = SimpleNamespace(text=lambda t: t)
        with mock.patch.object(wan, "texte_kodieren", lambda texte, laenge=512: [np.full((len(t.split()), 1), i) for i, t in enumerate(texte)]), contextlib.redirect_stdout(io.StringIO()) as aus:
            token, bereiche = w.text(text)
        self.assertLessEqual(len(token), 512)
        for i, ((t, _), (von, bis)) in enumerate(zip(text.stuecke, bereiche, strict=True), 1):
            self.assertIn(bis - von, (0, len(t.split())), "all or nothing")
            self.assertTrue((token[von:bis] == i).all())
            if not t.startswith("house"):
                self.assertGreater(bis, von, t)
        self.assertIn("text too long", aus.getvalue())
        self.assertIn("house", aus.getvalue())


class Verschmelzen(unittest.TestCase):
    def test_kein_randbild_wird_neu_erfunden(self):
        import nachher

        self.assertEqual((nachher.raender(41, 41), nachher.raender(24, 23)), ((25, 24), (17, 16)))
        for davor, danach in ((41, 41), (24, 41), (17, 16)):
            for mitte in (24, 40, 48):
                v, h = nachher.raender(davor, danach)
                frei = np.zeros((v + mitte + h, 64, 64), bool)
                frei[v:-h] = True
                self.assertEqual((len(frei) - 1) % 8, 0)
                felder = kern.latente_freigabe(frei, (len(frei) - 1) // 8 + 1, 2, 2)[:, 0, 0]
                bilder = np.concatenate([felder[:1], np.repeat(felder[1:], 8)])
                self.assertEqual((bilder[:v].max(), bilder[-h:].max(), bilder[v:-h].min()), (0, 0, 1))
        for zu_kurz in ((16, 40), (40, 15), (0, 40)):
            with self.assertRaisesRegex(SystemExit, "Not enough frames"):
                nachher.raender(*zu_kurz)

    def test_setzt_am_sichtbaren_schnitt_an(self):
        """The film shows A only up to --bis-a and B from --von-b. The frame number is in the brightness."""
        import nachher

        a = np.broadcast_to(np.arange(41, dtype=np.uint8)[:, None, None, None], (41, 64, 64, 3))
        b, gerechnet, geschrieben = a + 100, {}, []
        l = SimpleNamespace(ordner=Path("."), auftrag={"fps": 24, "global": "x"})

        class Kern:
            def __init__(self, fassung):
                gerechnet["fassung"] = fassung

            def rechne(self, **k):
                gerechnet.update(k)
                return k["quelle"]

        def lauf(*schalter):
            videos = iter([a, b])
            with mock.patch.object(nachher.laeufe, "oeffne", lambda _: l), mock.patch.object(nachher, "video_von", lambda *_: (Path("video-x.mp4"), None, next(videos))), \
                    mock.patch.object(kern, "Kern", Kern), mock.patch.object(kern, "schreibe_video", lambda _, x, *__: geschrieben.append(x)), mock.patch.object(sys, "argv", ["nachher.py", "verschmelzen", "a", "b", "z.mp4", *schalter]):
                nachher.main()
            q = gerechnet["quelle"][:, 0, 0, 0]
            fest = q[~gerechnet["frei"][:, 0, 0]].tolist()
            return fest, len(geschrieben[-1])

        self.assertEqual(lauf("--bis-a", "36", "--von-b", "5"), ([*range(11, 36), *range(105, 129)], 32))
        self.assertEqual(lauf(), ([*range(16, 41), *range(100, 124)], 32))
        self.assertEqual(gerechnet["fassung"], "ltx")
        with mock.patch.object(nachher.laeufe, "akte_von", lambda _: {"profil": "ltx25"}):
            lauf()
        self.assertEqual(gerechnet["fassung"], "ltx25", "editing uses the LTX the video comes from")


class Start(unittest.TestCase):
    def umwelt(self, farbe, **einst):
        """What the first stage passes to bearbeiten.ganz."""
        gesehen = {}

        def ganz(k, auftrag, masken, tiefe, **mehr):
            gesehen.update(mehr)
            return np.zeros((len(masken), 8, 8, 3), np.uint8)

        class Lauf(SimpleNamespace):
            @property
            def farbe(self):
                gesehen["gelesen"] = True
                return farbe

        a = {"global": "a yard", "fps": 24, "groesse": [768, 512], "objekte": []}
        l = Lauf(ordner=Path("x"), auftrag=a, masken=np.zeros((17, 64, 96), np.uint8), tiefe=None, streng=None, effekte=None, figuren=None)
        with mock.patch.object(kette.bearbeiten, "ganz", ganz):
            kette.umwelt(SimpleNamespace(nur=lambda _: None, ltx=SimpleNamespace(), ton=None), l, None, 24, 1, takt="voll", **einst)
        return gesehen

    def test_aus_rauschen_ohne_das_farbvideo(self):
        g = self.umwelt(np.zeros((17, 64, 96, 3), np.uint8), ab="neu")
        self.assertNotIn("gelesen", g)
        self.assertEqual((g["ab"], g["vorlage"], g["groesse"]), ("neu", None, (768, 512)))
        self.assertEqual(self.umwelt(None, ab="neu", anteil=0.5)["groesse"], (384, 256))

    def test_eigene_breite_rechnet_denselben_text(self):
        """video.py --breite, --takt and --tiefe bypass the chain."""
        import video

        gesehen = {}
        ganz = lambda k, auftrag, masken, tiefe, **mehr: gesehen.update(auftrag=auftrag, **mehr) or np.zeros((len(masken), 8, 8, 3), np.uint8)
        a = {"global": "a yard", "fps": 24, "groesse": [768, 512], "bilder": 17, "objekte": []}
        l = SimpleNamespace(auftrag=a, masken=np.zeros((17, 64, 96), np.uint8), tiefe=None, streng=None, effekte=None)
        with mock.patch.object(video.bearbeiten, "ganz", ganz):
            video.einstellung(None, l, seed=1, takt="voll", breite=1152)
            self.assertEqual((gesehen["ab"], gesehen["groesse"], gesehen["auftrag"]), ("neu", (1152, 768), regionen.fuers_video(a, False)))
            with self.assertRaisesRegex(SystemExit, "--breite 1024"):
                video.einstellung(None, l, seed=1, takt="voll", breite=1024)
            l.auftrag, l.masken = dict(a, bilder=41), np.zeros((41, 64, 96), np.uint8)
            with mock.patch("zwischenbilder.verdoppeln", lambda bilder, fps: np.repeat(bilder, 2, 0)[:-1]):
                bilder, _ = video.einstellung(None, l, seed=1, takt="halb", breite=1152)
        self.assertEqual((len(bilder), gesehen["auftrag"]["bilder"], gesehen["auftrag"]["fps"]), (41, 25, 12), "the model needs 8k + 1 frames, what remains is the length of the scene")

    def test_nach_der_letzten_stufe_ist_es_das_fertige_video(self):
        import video

        for profil, bis, art in (("ltx", "umwelt", "ganz"), ("schnell", "umwelt", "umwelt"), ("schnell", "oberflaeche", "ganz")):
            with mock.patch.object(sys, "argv", ["video.py", "x", "--profil", profil, "--bis", bis]), mock.patch.object(video.laeufe, "oeffne", return_value=SimpleNamespace(auftrag={"seed": 1}, ordner=Path("x"))), mock.patch.object(video.kette, "Werk"), \
                    mock.patch.object(video.kette, "rechne", return_value=(np.zeros((1, 8, 8, 3)), 24, [])), mock.patch.object(video.kette, "zu_sehen"), mock.patch.object(video.laeufe, "ablegen") as ablage:
                video.main()
            self.assertEqual(ablage.call_args.args[3]["art"], art, (profil, bis))
        with mock.patch.object(sys, "argv", ["video.py", "x", "--profil", "schnell", "--breite", "384"]), mock.patch.object(video.laeufe, "oeffne", return_value=SimpleNamespace(auftrag={"seed": 1})), self.assertRaisesRegex(SystemExit, "leave out --profil"):
            video.main()

    def test_neues_ltx_geht_denselben_weg(self):
        """ltx25 is ltx with other weights: same text, same depth, same draft, same switches."""
        import video

        for alt, neu in (("ltx", "ltx25"), ("entwurf", "entwurf25")):
            (stufe, a), (gleich, b) = kette.PROFILE[alt][0], kette.PROFILE[neu][0]
            self.assertEqual((gleich, b), (stufe, a | {"modell": "ltx25"}))
        self.assertEqual({p: (kette.fassung(p), kette.aus_rauschen(p)) for p in (None, "allein", *kette.PROFILE)}, {
            None: ("ltx", True), "allein": ("ltx", False), "ltx": ("ltx", True), "entwurf": ("ltx", True), "ltx25": ("ltx25", True), "entwurf25": ("ltx25", True), "schnell": ("ltx", False), "voll": ("ltx", False), "wan": ("ltx", False)})
        self.assertEqual(kette.wer("umwelt", {}), (kern.LTX["ltx"]["name"], kern.LTX["ltx"]["lizenz"]), "stands in two places, film.js reads the lines of STUFEN")
        self.assertIn("2.5", kette.wer("umwelt", {"modell": "ltx25"})[0])

        gerechnet, kerne = [], []
        l = SimpleNamespace(auftrag={"seed": 1, "fps": 24}, ordner=Path("x"), masken=np.zeros((17, 8, 8), np.uint8), fuer=lambda _: l)
        def ruf(*schalter):
            with mock.patch.object(sys, "argv", ["video.py", "x", *schalter]), mock.patch.object(video.laeufe, "oeffne", return_value=l), mock.patch.object(video.kette, "Werk"), mock.patch.object(video.kette, "zu_sehen"), \
                    mock.patch.object(video.kette, "rechne", side_effect=lambda w, l, profil, *a, **k: gerechnet.append(profil) or (np.zeros((1, 8, 8, 3)), 24, [])), \
                    mock.patch.object(kern, "Kern", side_effect=lambda f: kerne.append(f) or mock.Mock(ton_datei=lambda *_: False)), mock.patch.object(video, "einstellung", return_value=(np.zeros((1, 8, 8, 3)), {"tiefe": 0.5})), mock.patch.object(video.laeufe, "ablegen") as ablage:
                video.main()
            return ablage.call_args.args[1], {k: w for k, w in ablage.call_args.args[3].items() if k in ("art", "profil")}
        self.assertEqual(ruf("--profil", "ltx"), ("s1-8x8", {"art": "ganz", "profil": "ltx"}))
        self.assertEqual(ruf("--profil", "ltx25"), ("s1-8x8-ltx25", {"art": "ganz", "profil": "ltx25"}))
        self.assertEqual(ruf("--profil", "ltx", "--entwurf"), ("s1-8x8", {"art": "entwurf", "profil": "entwurf"}))
        self.assertEqual(ruf("--profil", "ltx25", "--entwurf"), ("s1-8x8-entwurf25", {"art": "entwurf", "profil": "entwurf25"}))
        self.assertEqual((gerechnet, kerne), (["ltx", "ltx25", "entwurf", "entwurf25"], []))
        self.assertEqual(ruf("--profil", "ltx", "--tiefe", "0.5"), ("s1-8x8-allein", {"art": "ganz", "profil": "ltx"}))
        self.assertEqual(ruf("--profil", "ltx25", "--tiefe", "0.5"), ("s1-8x8-ltx25-allein", {"art": "ganz", "profil": "ltx25"}))
        self.assertEqual((len(gerechnet), kerne), (4, ["ltx", "ltx25"]))
        for gilt in ("ltx", "ltx25"):  # without a value the default, also with its own depth
            with mock.patch.object(kette, "VORGABE", gilt):
                for schalter in ((), ("--entwurf",), ("--tiefe", "0.5")):
                    self.assertEqual(ruf(*schalter), ruf("--profil", gilt, *schalter))
                self.assertEqual({kette.gewaehlt(x) for x in (None, "auto", "allein", gilt)}, {gilt})
                self.assertEqual((kette.gewaehlt("ltx"), kette.gewaehlt("entwurf25"), kette.gewaehlt("schnell")), ("ltx", "ltx25", "ltx"))

    def test_was_genau_bleibt_passt_auf_jede_rechengroesse(self):
        """768x512 computed at 576x384: the mask of the exact things comes at the size of the scene."""
        try:
            import mlx.core as mx
        except ImportError:
            self.skipTest("mlx is missing")
        gesehen, k = {}, object.__new__(kern.Kern)
        k.pipe = mock.Mock()
        with mock.patch.multiple(kern.Kern, platz=lambda *_: None, _text=lambda *_: None, _modell=lambda _: None, bilder=lambda _, x: x, _stufe=lambda _, start, *a, **mehr: gesehen.update(mehr) or start):
            k.rechne(text=SimpleNamespace(stuecke=[]), tiefe=np.zeros((9, 512, 768), np.uint8), groesse=(576, 384), fps=24, seed=1, ab="schnell", zwei_stufen=False, streng=np.ones((9, 512, 768), bool))
        self.assertEqual(gesehen["streng"].shape, (9, 384, 576))

    def test_halbes_tempo_nur_wenn_die_ergaenzten_bilder_halten(self):
        """After the one pass nobody paints over the in-between frames any more, with the slots someone does."""
        l = lambda motiv: SimpleNamespace(auftrag={"fluss": {"motiv": motiv, "kamera": 5}})
        self.assertEqual([kette.ruhig(l(m), g) for m, g in ((5, kette.ENDE), (20, kette.ENDE), (20, kette.RUHIG))], [True, False, True])
        from zwischenbilder import HOECHSTENS, HOECHSTENS_KAMERA

        self.assertEqual(kette.ENDE, {"motiv": HOECHSTENS / 2, "kamera": HOECHSTENS_KAMERA / 2})

    def test_vom_farbvideo_ohne_farbvideo_bricht_ab(self):
        with self.assertRaisesRegex(SystemExit, "--farbvideo"):
            self.umwelt(None, ab="vorlage")


class Laenge(unittest.TestCase):
    def test_ueberhang_laeuft_zurueck(self):
        self.assertEqual(kette.verlaengert(41, 16)[::2].tolist()[-6:], [38, 40, 38, 36, 34, 32])
        self.assertEqual(len(kette.verlaengert(97, 16)), 97)

    def test_kuerzeste_einstellung(self):
        """25 frames (computed in src/szene/szenen.js): at full and half rate 8k+1 for the first model, 4k+1 for the second."""
        voll, halb = kette.verlaengert(25, 8), kette.verlaengert(25, 16)[::2]
        self.assertEqual((len(voll), len(halb)), (25, 17))
        self.assertEqual((len(halb) - 1) % 8, 0)
        self.assertEqual(halb.tolist()[-4:], [22, 20, 18, 16])
        self.assertGreaterEqual(2 * len(halb) - 1, 25, "none is missing after the in-between frames")
        self.assertEqual((25 - 1) % 4, 0)


class Stuecke(unittest.TestCase):
    def test_deckt_alles_mit_wenigen_stuecken(self):
        import wan

        self.assertEqual(wan.stuecke(41, 57, 5), [(0, 41)])
        self.assertEqual(wan.stuecke(97, 57, 5), [(0, 53), (44, 97)])
        for n in range(1, 400, 4):
            s = wan.stuecke(n, 57, 5)
            self.assertEqual((s[0][0], s[-1][1]), (0, n))
            self.assertTrue(all((z - a) % 4 == 1 and z - a <= 57 for a, z in s))
            self.assertTrue(all(z - a >= 5 for (_, z), (a, _) in zip(s, s[1:])))


ZAEHLER = SimpleNamespace(reset_peak_memory=lambda: None, get_peak_memory=lambda: 0)
OHNE_MLX = {"mlx": SimpleNamespace(core=ZAEHLER), "mlx.core": ZAEHLER}  # the chain itself asks mlx only for the memory


class Stufen(unittest.TestCase):
    @mock.patch.dict(sys.modules, OHNE_MLX)
    def test_uebernimmt_nur_gleiches(self):
        with tempfile.TemporaryDirectory() as t:
            ordner, rief = Path(t), []
            (ordner / "auftrag.json").write_text("{}")
            l = SimpleNamespace(ordner=ordner, auftrag={"seed": 1, "fps": 24}, fuer=lambda stufe: SimpleNamespace(stufe=stufe, effekte=None))

            def stufe(name):
                def f(werk, l, video, fps, seed, **e):
                    self.assertEqual(l.stufe, name, "every stage gets its cut")
                    rief.append(name)
                    return np.zeros((5, 64, 64, 3), np.uint8), fps

                return f

            stufen = {"a": (stufe("a"), "m", "frei", 1), "b": (stufe("b"), "m", "frei", 1)}
            with mock.patch.object(kette, "STUFEN", stufen), mock.patch.object(kette, "PROFILE", {"p": [("a", {"x": 1}), ("b", {"y": 1})]}):
                rechne = lambda **k: kette.rechne(SimpleNamespace(), l, "p", sag=lambda *_: None, **k)
                self.assertEqual(len(rechne()[2]), 2)
                rechne()
                self.assertEqual(rief, ["a", "b"])
                kette.PROFILE["p"][1][1]["y"] = 2
                rechne()
                self.assertEqual(rief, ["a", "b", "b"])
                kette.PROFILE["p"][0][1]["x"] = 2
                rechne()
                self.assertEqual(rief, ["a", "b", "b", "a", "b"])
                self.assertEqual(json.loads((ordner / "kette/p-s1/1-a.json").read_text())["lizenz"], "frei")
                self.assertTrue(all(alt for *_, alt in kette.schritte(l, "p", 1)))
                self.assertEqual([n for n, *_ in kette.schritte(l, "p", 1, "a")], ["a"])
                rechne(neu="b")
                self.assertEqual(rief[5:], ["b"], "only the named stage anew")
                rechne(neu=True)
                self.assertEqual(rief[6:], ["a", "b"])
                kaputt = {**stufen, "b": (mock.Mock(side_effect=RuntimeError), "m", "frei", 1)}
                with mock.patch.object(kette, "STUFEN", kaputt), self.assertRaises(RuntimeError):
                    rechne(neu="b")
                self.assertEqual([bool(alt) for *_, alt in kette.schritte(l, "p", 1)], [True, False], "an abort leaves no half state valid")
                rechne()
                with mock.patch.object(kette, "STUFEN", {**stufen, "b": (*stufen["b"][:3], 2)}):
                    self.assertEqual([bool(alt) for *_, alt in kette.schritte(l, "p", 1)], [True, False], "a stage that computes differently reuses no old result")

    @mock.patch.dict(sys.modules, OHNE_MLX)
    def test_zwischenstand_ohne_verlust_alte_mp4_gelten_weiter(self):
        with tempfile.TemporaryDirectory() as t:
            ordner, rauschen, bekam = Path(t), np.random.default_rng(1).integers(0, 256, (5, 64, 64, 3), np.uint8), []
            (ordner / "auftrag.json").write_text("{}")
            l = SimpleNamespace(ordner=ordner, auftrag={"seed": 1, "fps": 24})
            l.fuer = lambda _: l
            erste, zweite = mock.Mock(return_value=(rauschen, 24)), mock.Mock(side_effect=lambda w, l, video, fps, seed: bekam.append(video) or (video, fps))
            with mock.patch.object(kette, "STUFEN", {"a": (erste, "m", "frei", 1), "b": (zweite, "m", "frei", 1)}), mock.patch.object(kette, "PROFILE", {"p": [("a", {}), ("b", {})]}):
                rechne = lambda **k: kette.rechne(SimpleNamespace(), l, "p", sag=lambda *_: None, **k)
                rechne()
                rechne(neu="b")
                np.testing.assert_array_equal(bekam[1], rauschen, "read from the folder like freshly computed")
                self.assertEqual({p.name for p in (ordner / "kette/p-s1").glob("*.m*")}, {"1-a.mkv", "1-a.mp4", "2-b.mkv", "2-b.mp4"})
                for i in ("1-a", "2-b"):
                    (ordner / f"kette/p-s1/{i}.mkv").unlink()
                self.assertTrue(all(alt for *_, alt in kette.schritte(l, "p", 1)), "an earlier state only has the .mp4")
                self.assertEqual((rechne()[0].shape, erste.call_count, zweite.call_count), (rauschen.shape, 1, 2))
                (ordner / "kette/p-s1/2-b.mp4").unlink()
                self.assertEqual([bool(alt) for *_, alt in kette.schritte(l, "p", 1)], [True, False])

    def test_mkv_ist_bitgleich(self):
        x = np.random.default_rng(2).integers(0, 256, (9, 64, 96, 3), np.uint8)
        with tempfile.TemporaryDirectory() as t:
            for endung, gleich in ((".mkv", True), (".mp4", False)):
                kern.schreibe_video(Path(t) / f"x{endung}", x, 12)
                y, fps = kern.lies_video(Path(t) / f"x{endung}")
                self.assertEqual((y.shape, fps, np.array_equal(x, y)), (x.shape, 12, gleich), endung)

    def test_fassung_steht_wo_film_js_sie_liest(self):
        import re

        zeilen = re.findall(r'^ {4}"(\w+)": \(.*?, (\d+)\),', (Path(kette.__file__)).read_text(), re.M)
        self.assertEqual({n: int(f) for n, f in zeilen}, {n: s[-1] for n, s in kette.STUFEN.items()})

    def test_umwelt_beginnt_ohne_den_ton_des_vorigen_laufs(self):
        ltx, gesehen = SimpleNamespace(ton="alt", mit_ton=False), []
        l = SimpleNamespace(masken=np.zeros((17, 64, 64), np.uint8), farbe=np.zeros((17, 64, 64, 3), np.uint8), tiefe=None, streng=None, effekte=None,
                            auftrag={"fps": 24, "groesse": [64, 64], "global": "x", "objekte": [], "fluss": None})
        with mock.patch.object(kette.bearbeiten, "ganz", lambda k, *_, **__: gesehen.append(k.ton) or l.farbe):
            kette.umwelt(SimpleNamespace(ltx=ltx, ton=None, nur=lambda _: None), l, None, 24, 1, 64)
        self.assertEqual(gesehen, [None])

    def test_mehrere_laeufe_erst_alle_durch_die_erste_stufe(self):
        rief = []
        with mock.patch.object(kette, "rechne", lambda w, l, p, s, bis, neu: rief.append((l, bis, neu))), mock.patch.object(kette.laeufe, "oeffne", lambda x: x.name):
            for argumente in ([], ["--neu", "--bis", "umwelt"]):
                with mock.patch.object(sys, "argv", ["kette.py", "x", "y", "--profil", "schnell", *argumente]):
                    kette.main()
        self.assertEqual(rief, [("x", "umwelt", False), ("y", "umwelt", False), ("x", "oberflaeche", False), ("y", "oberflaeche", False), ("x", "umwelt", "umwelt"), ("y", "umwelt", "umwelt")])


    def test_stufe_die_es_im_profil_nicht_gibt_faellt_vor_dem_rechnen_auf(self):
        kette.pruefe_bis("voll", "effekte")
        kette.pruefe_bis("wan", None)
        for profil, bis in (("wan", "umwelt"), ("schnell", "effekte")):
            with self.assertRaisesRegex(SystemExit, f"--bis {bis}: profile {profil} only has"):
                kette.pruefe_bis(profil, bis)

    @mock.patch.dict(sys.modules, OHNE_MLX)
    def test_effekte_zaehlen_nur_in_laeufen_mit_fahrplan(self):
        with tempfile.TemporaryDirectory() as t:
            ordner = Path(t)
            (ordner / "auftrag.json").write_text("{}")
            (ordner / "effekt-staub.mkv").write_bytes(b"1")
            def kennungen(**auftrag):
                l = SimpleNamespace(ordner=ordner, auftrag={"seed": 1, "fps": 24, **auftrag}, fuer=lambda stufe: l)
                return [k for _, _, k, _, _ in kette.schritte(l, "ltx", 1)]
            gemalt = {"effekte": [{"stufen": ["umwelt"]}]}
            alt, neu = kennungen(), kennungen(**gemalt)
            (ordner / "effekt-staub.mkv").write_bytes(b"2")
            self.assertEqual(kennungen(), alt, "an older state of ltx still counts")
            self.assertNotEqual(kennungen(**gemalt), neu)


class Speicher(unittest.TestCase):
    def test_unter_40_gb_nie_zwei_modelle(self):
        for gb, bleibt in (("16", {"wan"}), ("48", {"ltx", "wan"})):
            w = kette.Werk()
            w.__dict__.update(ltx=1, wan=2)
            with mock.patch.dict(kette.speicher.os.environ, {"REGIE_RECHNER_GB": gb}):
                w.nur("wan")
            self.assertEqual({n for n in w.__dict__ if n in ("ltx", "wan")}, bleibt)
            kette.speicher.weiche()
            self.assertEqual({n for n in w.__dict__ if n in ("ltx", "wan")}, {"wan"}, "without room the other one gives way on large machines too")


    def test_nie_zwei_fassungen_von_ltx(self):
        for jetzt, weg in (("ltx", "ltx25"), ("ltx25", "ltx")):
            w = kette.Werk()
            w.__dict__.update(ltx=1, ltx25=2, wan=3)
            with mock.patch.dict(kette.speicher.os.environ, {"REGIE_RECHNER_GB": "48"}):
                w.nur(jetzt)
            self.assertEqual({jetzt, "wan"}, set(w.__dict__), f"{weg} gives way at once on large machines too")
            kette.speicher.weiche()
            self.assertEqual({jetzt}, set(w.__dict__))


class Herkunft(unittest.TestCase):
    """A post-processed draft counted as a finished video and came into the film at half size."""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.ordner = Path(t.name)

    def lege(self, name, alter, **akte):
        import os

        v = self.ordner / f"video-{name}.mp4"
        v.touch()
        v.with_suffix(".json").write_text(json.dumps(akte))
        os.utime(v, (1e9 - alter, 1e9 - alter))
        return v

    def test_fertiges_geht_vor(self):
        entwurf = self.lege("klein", 0, art="entwurf")
        self.assertEqual(kette.laeufe.neuestes(self.ordner), entwurf)
        ganz = self.lege("ganz", 60, art="ganz")
        self.lege("klein-gesicht", 0, art="gesicht", vorlaeufig="entwurf")
        self.assertEqual(kette.laeufe.neuestes(self.ordner), ganz)

    def test_nachbearbeitung_erbt_entwurf_und_profil(self):
        import nachher

        gelegt = []
        for v in (self.lege("a", 0, art="entwurf", profil="wan"), self.lege("b", 0, art="licht", vorlaeufig="umwelt"), self.lege("c", 0, art="ganz")):
            with mock.patch.object(nachher.laeufe, "oeffne", lambda _: SimpleNamespace(ordner=self.ordner, auftrag={})), mock.patch.object(nachher.kern, "lies_video", lambda _: (np.zeros((1, 2, 2, 3)), 24)), \
                    mock.patch.object(nachher.laeufe, "ablegen", lambda l, name, bilder, akte, *_: gelegt.append(akte)), mock.patch.object(sys, "argv", ["nachher.py", "licht", "x", "--video", str(v)]):
                nachher.main()
        self.assertEqual([(a.get("vorlaeufig"), a.get("profil")) for a in gelegt], [("entwurf", "wan"), ("umwelt", None), (None, None)])


if __name__ == "__main__":
    unittest.main()
