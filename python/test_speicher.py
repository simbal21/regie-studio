"""The lock in front of the models: only ever one process, even if whoever started it dies. Loads no model."""

import contextlib
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import speicher

HALTEN = "import speicher, sys, time; speicher.AUS = speicher.Path('/gibtesnicht'); speicher.belege(0.1, sys.argv[1]); print('hat', flush=True); time.sleep(float(sys.argv[2]))"


class Riegel(unittest.TestCase):
    def setUp(self):
        self.ort = tempfile.TemporaryDirectory()
        self.addCleanup(self.ort.cleanup)
        self.umgebung = {k: w for k, w in os.environ.items() if k not in ("REGIE_MODELLE", "REGIE_ERSATZ", "NODE_TEST_CONTEXT")} | {"REGIE_RIEGEL": str(Path(self.ort.name) / "riegel")}

    def starte(self, name, dauer, **mehr):
        p = subprocess.Popen([sys.executable, "-c", HALTEN, name, str(dauer)], cwd=HIER, env=self.umgebung | mehr, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.addCleanup(lambda: (p.kill(), p.wait(), p.stdout.close(), p.stderr.close()))
        return p

    def test_zweiter_wartet_und_nennt_den_ersten(self):
        a = self.starte("Erstes", 60)
        self.assertEqual(a.stdout.readline(), "hat\n")
        b = self.starte("Zweites", 0)
        self.assertIn(f"already computing: Erstes, PID {a.pid}", b.stdout.readline())
        a.kill()
        self.assertEqual(b.stdout.readline(), "hat\n")

    def test_wartet_nicht_ewig(self):
        a = self.starte("Erstes", 60)
        self.assertEqual(a.stdout.readline(), "hat\n")
        b = subprocess.Popen([sys.executable, "-c", "import speicher; speicher.WARTEN = 1; speicher.wartet_auf = lambda h: print('auf', h, flush=True); " + HALTEN, "Zweites", "0"], cwd=HIER, env=self.umgebung, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        aus, fehler = b.communicate(timeout=20)
        self.assertEqual(b.returncode, speicher.VOLL)
        self.assertIn(f"still computing: Erstes, PID {a.pid}", fehler)
        self.assertEqual([z for z in aus.splitlines() if z.startswith("auf")], [f"auf Erstes, PID {a.pid}", "auf None"])

    def test_notbremse_nimmt_kindprozesse_mit(self):
        """A helper in a child process can hold a model itself. It was orphaned processes that filled up memory."""
        p = subprocess.Popen([sys.executable, "-c", "import speicher, subprocess, time; speicher.AUS = speicher.Path('/gibtesnicht'); k = subprocess.Popen(['/bin/sh', '-c', 'sleep 60 & echo $!; wait']); speicher.zu_eng = lambda *_: True; speicher.belege(0.1, 'Mutter'); time.sleep(30)"],
                             cwd=HIER, env=self.umgebung, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        aus, fehler = p.communicate(timeout=20)  # only returns once the children have closed their output too
        self.assertEqual(p.returncode, speicher.VOLL)
        self.assertIn("Emergency brake", fehler)
        with self.assertRaises(ProcessLookupError):
            os.kill(int(aus), 0)

    def test_verwaister_prozess_haelt_den_riegel(self):
        """The wrapper is ended, the model keeps computing."""
        huelle = subprocess.Popen(["/bin/sh", "-c", '"$0" -c "$1" Waise 60 & echo $!; wait', sys.executable, HALTEN], cwd=HIER, env=self.umgebung, stdout=subprocess.PIPE, text=True)
        self.addCleanup(huelle.stdout.close)
        waise = int(huelle.stdout.readline())
        try:
            self.assertEqual(huelle.stdout.readline(), "hat\n")
            huelle.kill()
            huelle.wait()
            b = self.starte("Neues", 0)
            self.assertIn("Waise", b.stdout.readline())
            time.sleep(0.3)
            self.assertIsNone(b.poll())
        finally:
            os.kill(waise, signal.SIGKILL)
        self.assertEqual(b.stdout.readline(), "hat\n")

    def test_abgeschaltet(self):
        p = self.starte("Modell", 0, REGIE_MODELLE="aus")
        self.assertNotEqual(p.wait(20), 0)
        self.assertIn("disabled", p.stderr.read())

    def test_tests_laden_nie_ein_echtes_modell(self):
        """Tests once loaded the real model, several times at once."""
        for name in ("NODE_TEST_CONTEXT", "REGIE_ERSATZ"):
            p = self.starte("Modell", 0, **{name: "x"})
            self.assertNotEqual(p.wait(20), 0)
            self.assertIn("tests do not load real models", p.stderr.read())
        with mock.patch.object(speicher, "AUS", Path("/gibtesnicht")), mock.patch.dict(os.environ, {"REGIE_MODELLE": "", "NODE_TEST_CONTEXT": "x"}), self.assertRaises(SystemExit):
            speicher.belege(1, "Modell")

    def test_zu_wenig_platz_sagt_es_statt_auszulagern(self):
        with mock.patch.object(speicher, "verboten", lambda: None), mock.patch.object(speicher, "_riegel", object()), mock.patch.object(speicher, "verfuegbar", lambda: 5.0), mock.patch.object(speicher.time, "sleep"):
            with self.assertRaises(SystemExit) as x:
                speicher.belege(14, "Videomodell")
        self.assertIn("needs about 14 GB, 5 GB are free", str(x.exception))
        self.assertEqual(x.exception.code, speicher.VOLL)

    @contextlib.contextmanager
    def rechner(self, **werte):
        with mock.patch.multiple(speicher, verboten=lambda: None, _riegel=object(), rat=lambda: "", **{n: lambda w=w: w for n, w in ({"ausgelagert": 0.0, "druck": 1} | werte).items()}), mock.patch.object(speicher.time, "sleep"), mock.patch.dict(os.environ, {"REGIE_RECHNER_GB": "24"}):
            yield

    def test_offener_browser_verhindert_nicht_jeden_lauf(self):
        with self.rechner(verfuegbar=12.5):
            vorher = speicher.gewartet
            speicher.belege(14, "Modell")
            self.assertEqual(speicher.gewartet, vorher)
        with self.rechner(verfuegbar=12.5, druck=2), self.assertRaises(speicher.KeinPlatz):
            speicher.belege(14, "Modell")
        with self.rechner(verfuegbar=20, ausgelagert=13), self.assertRaisesRegex(speicher.KeinPlatz, "13 GB are already swapped out to disk"):
            speicher.belege(2, "Modell")

    def test_eigenes_modell_weicht_vor_der_ablehnung(self):
        haelt = {"wan": 5.3, "netz": 3.0}
        los = lambda name: lambda: haelt.pop(name, None)
        with self.rechner(), mock.patch.object(speicher, "weiche", los("wan")), mock.patch.object(speicher, "hergebbar", lambda: 15 - sum(haelt.values())), mock.patch.object(speicher, "verfuegbar", lambda: 15 - sum(haelt.values())):
            speicher.belege(6, "LTX", los("netz"))
            self.assertEqual(set(haelt), {"wan", "netz"}, "it fits, nothing has to go")
            vorher = speicher.gewartet
            speicher.belege(12, "LTX", los("netz"))
            self.assertEqual((set(haelt), speicher.gewartet), ({"netz"}, vorher), "only as much as needed, without waiting")
            speicher.belege(14, "Text", los("netz"))
            self.assertEqual(haelt, {})
            with self.assertRaisesRegex(speicher.KeinPlatz, "needs about 16 GB, 15 GB are free"):
                speicher.belege(16, "LTX")

    @unittest.skipUnless(sys.platform == "darwin", "macOS only")
    def test_belegter_speicher_anderer_programme_zaehlt_nicht_als_frei(self):
        seiten = lambda *n: sum(speicher._sysctl(x, speicher.ctypes.c_uint64).value for x in n) * os.sysconf("SC_PAGE_SIZE") / 2**30
        frei, belegt = speicher.verfuegbar(), seiten(b"vm.page_pageable_internal_count", b"vm.page_wired_count") - seiten(b"vm.page_purgeable_count")
        self.assertGreater(frei, 0)
        self.assertLess(frei, os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30 - belegt + 1)

    def test_meldung_nennt_die_groessten_programme(self):
        zeilen = f"1 3000000 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n2 4000000 /Applications/Google Chrome.app/Contents/Frameworks/x/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper\n3 9000000 /System/Library/WindowServer\n4 200000 /Applications/Klein.app/Contents/MacOS/Klein\n{os.getpid()} 9000000 /usr/local/python\n"
        with mock.patch.object(speicher.subprocess, "run", return_value=mock.Mock(stdout=zeilen)):
            self.assertEqual(speicher.rat(), "Close other programs, using the most: Google Chrome (7 GB)")
        with mock.patch.object(speicher.subprocess, "run", side_effect=OSError):
            self.assertEqual(speicher.rat(), "Close other programs")

    def wache(self, danach):
        """Process stood still for 60 s, in that time other programs swapped out 20 GB. danach: runs in the round after waking up."""
        uhr, runden = [0.0], []

        class Ende(Exception):
            pass

        def schlafe(_):
            uhr[0] += 60 if not runden else 1
            runden.append(1)
            if len(runden) == 2:
                danach()
            if len(runden) > 6:
                raise Ende

        with mock.patch.multiple(speicher, _anfang=0.0, _kritisch=None, ausgelagert=lambda: 20.0, druck=lambda: 1, nachkommen=lambda _: []), mock.patch.object(speicher.time, "sleep", schlafe), mock.patch.object(speicher.time, "monotonic", lambda: uhr[0]), \
                mock.patch.object(speicher.os, "_exit", side_effect=Ende("Notbremse")), mock.patch.object(speicher.os, "write"), mock.patch.dict(os.environ, {"REGIE_RECHNER_GB": "48"}):
            with self.assertRaises(Ende) as x:
                speicher._wache()
        return str(x.exception), len(runden)

    def test_nach_einer_pause_zieht_die_notbremse_nicht_sofort(self):
        self.assertEqual(self.wache(speicher.neu_ansetzen), ("", 7))
        self.assertEqual(self.wache(lambda: None), ("Notbremse", 2), "without a pause it stays armed")

    def test_notbremse(self):
        with mock.patch.dict(os.environ, {"REGIE_RECHNER_GB": "48"}):
            self.assertFalse(speicher.zu_eng(1, 0, 0))
            self.assertFalse(speicher.zu_eng(4, 2, 1), "short pressure while loading is normal")
            self.assertTrue(speicher.zu_eng(4, 2, 6))
            self.assertTrue(speicher.zu_eng(2, 20, 0), "runs into swap")

    def test_jeder_lader_fragt_vorher(self):
        """Whoever loads a model without calling belege() gets around the protection."""
        for datei, stelle in {"kern.py": "ICLoraPipeline(", "vergleich.py": "ICLoraPipeline(", "wan.py": "mlx_dit.safetensors", "bewegung.py": "Pipeline(text_encoder"}.items():
            if datei == "vergleich.py" and not (HIER / datei).exists():
                continue  # measurement program, lives only in the repo
            text = (HIER / datei).read_text()
            self.assertIn("speicher.belege(", text[: text.index(stelle)], datei)
        text = (HIER / "augen.py").read_text()  # only the main switch: the acceptance check deliberately runs alongside the video model
        self.assertIn("speicher.verboten()", text[: text.index("MLModel.modelWith")])

    def test_abnahme_achtet_auf_den_hauptschalter(self):
        try:
            import augen
        except ImportError:
            self.skipTest("only in .venv-video")
        with mock.patch.dict(os.environ, {"REGIE_MODELLE": "aus"}), self.assertRaisesRegex(SystemExit, "acceptance check: models are disabled"):
            augen.Augen()


class Bedarf(unittest.TestCase):
    """How much an LTX job needs, computed without a model."""

    def setUp(self):
        try:
            import kern
            import ltx_core_mlx  # noqa: F401
        except ImportError:
            self.skipTest("only in .venv-video")
        self.gefragt = gefragt = []

        class Kern(kern.Kern):
            def __init__(self):
                self.pipe = mock.Mock(dit=None)

            def _belege(self, gb, wofuer, *_):
                gefragt.append((round(gb, 1), wofuer))

            def _text(self, _):
                raise InterruptedError

        self.k, self.Text = Kern(), kern.Text
        for p in (mock.patch.dict(os.environ, {"REGIE_RECHNER_GB": "48", "REGIE_NACHLESEN": "1"}), mock.patch.object(speicher, "weiche", lambda: gefragt.append("andere los"))):
            p.start()
            self.addCleanup(p.stop)

    def test_waechst_mit_der_groesse(self):
        self.assertAlmostEqual(self.k.bedarf(49, 512, 768) - speicher.RESERVE, 14.8, delta=1)  # measured 15.9 GB at 10^9 bytes
        klein, gross = self.k.bedarf(97, 320, 576, 97), self.k.bedarf(97, 640, 1152)
        self.assertTrue(12 < klein < 16 and 20 < gross < 30, (klein, gross))
        self.assertLess(self.k.bedarf(25, 320, 576, 25), 8)
        self.k.pipe.dit = object()
        self.assertAlmostEqual(self.k.bedarf(97, 320, 576, 97), klein - 3)

    def test_wer_zugelassen_ist_bekommt_keine_raeumlichen_kacheln(self):
        from ltx_core_mlx.model.video_vae.video_vae import _compute_decode_tiling

        for b, h in ((576, 320), (768, 512), (1152, 640), (640, 1152)):
            for n in (25, 49, 97):
                frei, haelt = self.k.bedarf(n, h, b), 2 if h * b > 600 * 1024 else 3
                kacheln = _compute_decode_tiling((1, 128, (n - 1) // 8 + 1, h // 32, b // 32), budget_bytes=speicher.dekodieren(haelt, frei - haelt) * 2**30)
                self.assertIsNone(kacheln and kacheln.spatial_config, (b, h, n, frei))
        with mock.patch.dict(os.environ, {"REGIE_RECHNER_GB": "24"}):
            self.assertLess(self.k.bedarf(97, 640, 1152), 15, "without spatial tiles it never fits here, then do not ask for more either")

    def test_text_darf_auch_das_eigene_netz_verdraengen(self):
        gefragt = []
        self.k._belege, self.k.texte = lambda *a: gefragt.append(a), {}
        with mock.patch.object(speicher, "texte_kodieren", lambda _, texte: texte):
            self.k.vorbereiten([self.Text("a")])
        self.assertEqual(gefragt, [(8.4, "text model LTX", self.k.entlade)])
        self.k.fassung, self.k.texte = "ltx25", {}
        with mock.patch.object(speicher, "texte_kodieren", lambda _, texte: texte):
            self.k.vorbereiten([self.Text("a")])
        self.assertEqual(gefragt[1], (16.4, "text model LTX", self.k.entlade), "the text model of LTX-2.5 is twice as large")
        self.k.pipe.dit = object()
        self.k.entlade()
        self.assertEqual((self.k.pipe.dit, self.k.pipe._loaded), (None, False))

    def test_jeder_auftrag_fragt_vor_dem_ersten_modell(self):
        rechne = lambda b, h: self.k.rechne(text=self.Text(""), tiefe=np.zeros((25, h, b), np.uint8), groesse=(b, h), fps=24, seed=1)
        for g in ((576, 320), (1152, 640)):
            with self.assertRaises(InterruptedError):
                rechne(*g)
        klein, *gross = self.gefragt
        self.assertEqual(gross[0], "andere los", "Wan gives way before the room is counted")
        self.assertGreater(gross[1][0], 2 * klein[0])

    def test_budget_aus_dem_echten_stand(self):
        self.assertEqual(speicher.dekodieren(), 34)
        self.assertEqual(speicher.dekodieren(5.3, 100), 29)
        self.assertEqual(speicher.dekodieren(5.3, 20), 18)
        self.assertEqual(speicher.dekodieren(0, 3), 6)


if __name__ == "__main__":
    unittest.main()
