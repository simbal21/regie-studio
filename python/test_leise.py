"""Reading fan, power, heat and power mode. All mocked, except the last two."""

import contextlib
import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import leise

CUSTOM = "Battery Power:\n standby              1\n powermode            0\nAC Power:\n powermode            2\n womp                 1\n"


def pmset(custom=CUSTOM, jetzt=" powermode            0\n", quelle="Now drawing from 'Battery Power'\n"):
    aus = {"custom": custom, "batt": quelle}
    return mock.patch.object(leise.subprocess, "run", lambda befehl, **_: mock.Mock(stdout=aus.get(befehl[-1], jetzt)))


def smc(**werte):
    return mock.patch.object(leise, "_smc", lambda: werte.get)


class Lesen(unittest.TestCase):
    def test_fehlendes_heisst_unbekannt_und_nie_null(self):
        with mock.patch.object(leise, "_smc", side_effect=OSError), mock.patch.object(leise, "thermal", side_effect=OSError):
            self.assertEqual(leise.lies(), dict.fromkeys(("umin", "watt", "thermal"), "unknown"))
        with smc(FNum=2, F0Ac=1451.6):
            self.assertEqual(leise.lies()["umin"], [1452, "unknown"])
            self.assertEqual(leise.lies()["watt"], "unknown")
        with smc(FNum=2, F0Ac=0.0, F1Ac=0.0, PSTR=0.0):
            w = leise.lies()
            self.assertEqual((w["umin"], w["watt"]), ([0, 0], "unknown"), "a fan may stand still, a running Mac without power is a read error")

    def test_strommodus_je_quelle_und_was_gerade_gilt(self):
        with pmset():
            self.assertEqual(leise.strom(), {"jetzt": 0, "quelle": "akku", "netzteil": 2, "akku": 0})
        with pmset("AC Power:\n lowpowermode         1\n", " lowpowermode         1\n", "Now drawing from 'AC Power'\n"):  # older Macs, without a battery
            self.assertEqual(leise.strom(), {"jetzt": 1, "quelle": "netzteil", "netzteil": 1, "akku": "unknown"})
        with mock.patch.object(leise.subprocess, "run", side_effect=OSError):
            self.assertEqual(set(leise.strom().values()), {"unknown"})

    def test_leistung_gilt_erst_ueber_30_sekunden(self):
        lesung = lambda t, umin, watt, thermal="nominal": (t, {"umin": umin, "watt": watt, "thermal": thermal})
        kurz = [lesung(0, [1400, 1500], 40.0), lesung(20, [1600, 1500], 60.0, "fair")]
        self.assertEqual(leise.zusammen(kurz), {"umin": {"mittel": 1550, "hoechst": 1600}, "watt": {"mittel": "unknown", "hoechst": 60.0}, "thermal": "fair", "proben": 2})
        self.assertEqual(leise.zusammen([*kurz, lesung(31, "unknown", "unknown", "unknown")])["watt"], {"mittel": 50.0, "hoechst": 60.0})
        nichts = {"mittel": "unknown", "hoechst": "unknown"}
        self.assertEqual(leise.zusammen([]), {"umin": nichts, "watt": nichts, "thermal": "unknown", "proben": 0})

    def test_worauf_zu_warten_ist(self):
        laut = lambda umin, thermal="nominal": leise.zu_laut({"umin": umin, "watt": 50.0, "thermal": thermal})
        self.assertIsNone(laut([1999, 0]))
        self.assertIn("2000 rpm", laut([0, 2000]))
        self.assertIsNone(laut([1400, 1400], "fair"))
        self.assertIn("serious", laut([1400, 1400], "serious"))
        self.assertIsNone(laut("unknown", "unknown"), "what nobody can read holds nothing up")

    def test_ein_lesefehler_stoppt_das_ohr_nicht(self):
        ohr, n = leise.Ohr(0.01), []

        def mal_so():
            n.append(1)
            if len(n) < 3:
                raise ValueError
            return {"umin": [1500], "watt": 50.0, "thermal": "nominal"}

        with mock.patch.object(leise, "lies", mal_so):
            self.assertIsNone(ohr.seit())
            ohr.start()
            for _ in range(200):
                if ohr.werte:
                    break
                time.sleep(0.01)
            self.assertEqual(ohr.seit()["umin"]["hoechst"], 1500)
            time.sleep(0.05)  # after that the thread reads the real values again

    def test_eine_zeile(self):
        werte = [(0, {"umin": [1452, 1390], "watt": 48.0, "thermal": "fair"}), (31, {"umin": [1452, 1390], "watt": 51.0, "thermal": "fair"})]
        z = leise.zeile({"jetzt": 0, "quelle": "akku", "netzteil": 2, "akku": 0}, werte)
        self.assertEqual(z, "power mode Automatic (on battery, on power adapter: High Power) · fan 1452 and 1390 rpm · 49.5 W on average over 31 s, at most 51.0 · thermalState fair")
        z = leise.zeile(dict.fromkeys(("jetzt", "quelle", "netzteil", "akku"), "unknown"), [(0, dict.fromkeys(("umin", "watt", "thermal"), "unknown"))])
        self.assertEqual(z.count("unknown"), 4)
        self.assertNotIn("0 rpm", z)

    @unittest.skipUnless(sys.platform == "darwin", "macOS only")
    def test_der_echte_mac_antwortet(self):
        w = leise.lies()
        self.assertIn(w["thermal"], leise.ZUSTAENDE)
        self.assertTrue(w["umin"] == "unknown" or all(u == "unknown" or 0 <= u < 10000 for u in w["umin"]), w)
        self.assertTrue(w["watt"] == "unknown" or 0 < w["watt"] < 400, w)

    @unittest.skipUnless(sys.platform == "darwin", "macOS only")
    def test_mitschrift_bis_zum_abbruch(self):
        with tempfile.TemporaryDirectory() as ort:
            datei = Path(ort) / "m.jsonl"
            p = subprocess.Popen([sys.executable, str(HIER / "leise.py"), "--mitschrift", str(datei), "--alle", "1"], stderr=subprocess.PIPE, text=True)
            with contextlib.suppress(subprocess.TimeoutExpired):
                p.wait(4)
            p.send_signal(leise.signal.SIGTERM)
            self.assertEqual((p.wait(5), p.stderr.read()), (0, ""))
            p.stderr.close()
            zeilen = [json.loads(z) for z in datei.read_text().splitlines()]
        self.assertGreaterEqual(len(zeilen), 2)
        self.assertEqual(set(zeilen[0]), {"zeit", "strommodus", "quelle", "umin", "watt", "watt_hoechst", "thermal"})
        self.assertEqual(zeilen[0]["watt"], "unknown", "not yet 30 s")

    def test_mitschrift_laeuft_nach_dem_anhalten_weiter(self):
        """Ctrl-Z and fg: all readings are older than the window."""
        alt, ohr = {"umin": [1400], "watt": 40.0, "thermal": "nominal"}, leise.Ohr()
        ohr.werte, ohr.start = [(time.monotonic() - 60, alt)], lambda: None
        with tempfile.TemporaryDirectory() as ort, mock.patch.object(leise, "Ohr", lambda _: ohr), mock.patch.object(leise, "lies", lambda: alt | {"umin": [1500]}), mock.patch.object(leise.signal, "signal"), \
                mock.patch.object(leise, "strom", side_effect=[{"jetzt": 0, "quelle": "akku"}, KeyboardInterrupt]), mock.patch.object(sys, "argv", ["leise.py", "--mitschrift", ort + "/m.jsonl", "--alle", "1"]):
            leise.main()
            zeilen = [json.loads(z) for z in (Path(ort) / "m.jsonl").read_text().splitlines()]
        self.assertEqual([(z["umin"], z["watt"]) for z in zeilen], [([1500], "unknown")])


if __name__ == "__main__":
    unittest.main()
