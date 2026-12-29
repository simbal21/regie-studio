"""Without GPU. With REGIE_GPU=1 also against VideoToolbox."""

import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

import zwischenbilder as zb

B, H = 192, 128


def tafel(seed, h=H + 60, b=B + 200):
    z = np.random.default_rng(seed)
    return np.asarray(Image.fromarray(z.integers(0, 256, (h // 12, b // 12, 3), np.uint8)).resize((b, h), Image.BICUBIC))


def schwenk(n, seed=1, je=4, h=H, b=B):
    t = tafel(seed, h + 60, b + je * n + 20)
    return np.stack([t[20 : 20 + h, je * i : je * i + b] for i in range(n)])


def psnr(a, b):
    return 10 * np.log10(255**2 / max(1e-9, ((a.astype(float) - b) ** 2).mean()))


def ffmpeg(*a, **k):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, a)], check=True, **k)


def lies(video):
    s = zb.sonde(video)
    return np.stack(list(zb.bilder(video, s["width"], s["height"])))


# speaks the protocol of zwischenbilder.swift, returns the average per pair
ERSATZ = """#!{py}
import sys
import numpy as np
b, h, f = map(int, sys.argv[1:])
alt = None
while k := sys.stdin.buffer.read(1):
    x = np.frombuffer(sys.stdin.buffer.read(b * h * 3), np.uint8).astype(int)
    if alt is not None and k == b"\\0":
        for _ in range(f - 1):
            sys.stdout.buffer.write(((alt + x) // 2).astype(np.uint8).tobytes())
    alt = x
"""


class Zwischenbilder(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.o = Path(t.name)

    def prog(self, wert):
        p = mock.patch.object(zb, "programm", lambda: wert)
        p.start()
        self.addCleanup(p.stop)

    def ersatz(self, text=ERSATZ):
        p = self.o / "ersatz"
        p.write_text(text.format(py=sys.executable))
        p.chmod(0o755)
        self.prog((p, None))

    def video(self, bilder, name="ein.mkv", rate="12", ton=False, *mehr):
        n, h, b, _ = bilder.shape
        dazu = ["-f", "lavfi", "-i", f"sine=duration={n / 12}", "-c:a", "aac"] if ton else []
        kodierer = mehr or ("-c:v", "ffv1", "-pix_fmt", "bgr0")
        ffmpeg("-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", rate, "-i", "-", *dazu, *kodierer, self.o / name, input=bilder.tobytes())
        return self.o / name

    def test_ffmpeg_trifft_die_mitte_und_laesst_die_alten(self):
        ganz = schwenk(17)
        for faktor in (2, 4):
            y = zb.vervielfachen(ganz[::faktor], faktor, ffmpeg=True)
            self.assertEqual(y.shape, ganz.shape)
            np.testing.assert_array_equal(y[::faktor], ganz[::faktor])
            innen = slice(None), slice(24, -24), slice(24, -24)  # at the edge something new comes into the picture
            for i in range(17):
                self.assertGreater(psnr(y[innen][i], ganz[innen][i]), 28, (faktor, i))

    def test_verdoppeln_haelt_die_schnittstelle(self):
        self.ersatz()
        x = schwenk(5)
        y = zb.verdoppeln(x, 12)
        self.assertEqual((y.shape, y.dtype), ((9, H, B, 3), np.uint8))
        np.testing.assert_array_equal(y[::2], x)
        np.testing.assert_array_equal(y[1], (x[0].astype(int) + x[1]) // 2)
        for n in (1, 2):
            self.assertEqual(len(zb.verdoppeln(x[:n], 12)), 2 * n - 1)

    def test_ueber_einen_schnitt_wird_nie_gemischt(self):
        x = np.concatenate([schwenk(5), schwenk(1, 2), schwenk(4, 3)])
        self.assertEqual(zb.schnitte([zb.klein(b) for b in x]), {5, 6})
        self.ersatz()
        for ohne in (True, False):
            for faktor in (2, 4):
                y = zb.vervielfachen(x, faktor, ffmpeg=ohne)
                self.assertEqual(len(y), faktor * 9 + 1)
                np.testing.assert_array_equal(y[::faktor], x)
                for i in (5, 6):
                    for k in range(1, faktor):
                        z = y[(i - 1) * faktor + k]
                        self.assertTrue((z == x[i - 1]).all() or (z == x[i]).all(), (ohne, faktor, i, k))

    def test_bewegung_und_blitz_sind_kein_schnitt(self):
        dunkel = (schwenk(8) * 0.3).astype(np.uint8)
        blitz = dunkel.copy()
        blitz[4] = np.clip(blitz[4].astype(int) + 60, 0, 255)
        for x in (schwenk(8, je=12), dunkel, np.zeros((4, H, B, 3), np.uint8), np.repeat(schwenk(1), 4, 0)):
            self.assertEqual(zb.schnitte([zb.klein(b) for b in x]), set())
        self.assertLessEqual(zb.schnitte([zb.klein(b) for b in blitz]), {4, 5})  # if at all, then only there

    def test_rueckfall_mit_hinweis(self):
        x, kaputt = schwenk(4), "#!{py}\nimport sys\nsys.exit('geht nicht')\n"
        for vorbereiten, wort in ((lambda: self.prog((None, "swiftc is missing")), "swiftc is missing"), (lambda: self.ersatz(kaputt), "geht nicht"), (lambda: self.ersatz("#!{py}\n"), "instead of")):
            vorbereiten()
            with redirect_stderr(io.StringIO()) as aus:
                y = zb.verdoppeln(x, 12)
            self.assertIn(wort, aus.getvalue())
            self.assertEqual(len(y), 7)
            np.testing.assert_array_equal(y[::2], x)

    def test_ohne_entwicklerwerkzeuge_wird_swiftc_nie_gerufen(self):
        gerufen = []

        def lauf(befehl, **_):
            gerufen.append(befehl[0])
            return subprocess.CompletedProcess(befehl, 2)

        with mock.patch.object(zb, "ORT", self.o), mock.patch.object(zb.platform, "system", lambda: "Darwin"), mock.patch.object(zb.platform, "machine", lambda: "arm64"), \
                mock.patch.object(zb.shutil, "which", lambda _: "/usr/bin/swiftc"), mock.patch.object(zb.subprocess, "run", lauf):
            self.assertEqual(zb.programm.__wrapped__()[0], None)
        self.assertEqual(gerufen, ["xcode-select"])
        with mock.patch.object(zb.platform, "system", lambda: "Linux"):
            self.assertIn("only exists on Macs", zb.programm.__wrapped__()[1])

    def test_datei_ueber_bloecke_mit_ton(self):
        self.ersatz()
        x = np.concatenate([schwenk(6), schwenk(5, 2)])
        ein = self.video(x, ton=True)
        with mock.patch.object(zb, "BLOCK", 4):
            r = zb.rechne(ein, self.o / "aus.mkv")
        self.assertEqual((r["bilder"], r["fps"], r["schnitte"]), ([11, 21], 24, [6]))
        y = lies(self.o / "aus.mkv")
        self.assertEqual(len(y), 21)
        self.assertLessEqual(int(np.abs(y[::2].astype(int) - x).max()), 1)
        np.testing.assert_array_equal(y[11], y[10])
        ton = lambda v: subprocess.run(["ffmpeg", "-v", "error", "-i", str(v), "-map", "0:a", "-c", "copy", "-f", "md5", "-"], capture_output=True, text=True, check=True).stdout
        self.assertEqual(ton(ein), ton(self.o / "aus.mkv"))

    def test_mp4_behaelt_farbe_und_farbangaben(self):
        self.ersatz()
        flaechen = np.zeros((4, H, B, 3), np.uint8)
        for i, f in enumerate([(200, 40, 40), (40, 180, 60), (40, 60, 200), (190, 150, 120)]):
            flaechen[:, :, i * 48 : (i + 1) * 48] = f
        angaben = ("-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709")
        for name, vf, dazu in (("ohne.mp4", [], []), ("709.mp4", ["-vf", "scale=out_color_matrix=bt709"], angaben)):
            ein = self.video(flaechen, name, "12", False, *vf, "-c:v", "libx264", "-crf", "4", "-pix_fmt", "yuv420p", *dazu)
            zb.rechne(ein, self.o / f"aus-{name}")
            a, y = lies(ein), lies(self.o / f"aus-{name}")
            mitte = [24, 72, 120, 168]
            self.assertLessEqual(int(np.abs(y[0][64, mitte].astype(int) - a[0][64, mitte]).max()), 1, name)
            self.assertEqual(zb.sonde(self.o / f"aus-{name}").get("color_space"), zb.sonde(ein).get("color_space"))

    def test_fehler_statt_unsinn(self):
        self.ersatz()
        for x in (np.zeros((2, 8, 8, 3)), np.zeros((0, 8, 8, 3), np.uint8), np.zeros((8, 8, 3), np.uint8)):
            with self.assertRaises(zb.Fehler):
                zb.verdoppeln(x, 12)
        ein = self.video(schwenk(3))
        with self.assertRaises(zb.Fehler):
            zb.rechne(ein, ein)
        (self.o / "text.mp4").write_text("not a readable video")
        with self.assertRaises(zb.Fehler):
            zb.rechne(self.o / "text.mp4", self.o / "aus.mp4")
        with mock.patch.object(zb, "vervielfachen", side_effect=zb.Fehler("x")), self.assertRaises(zb.Fehler):
            zb.rechne(ein, self.o / "aus.mp4")
        self.assertEqual(list(self.o.glob(".*teil*")) + list(self.o.glob("aus*")), [])

    def test_kommandozeile(self):
        ein = self.video(schwenk(3), "video-s1.mkv")
        r = subprocess.run([sys.executable, zb.__file__, str(ein), "--ffmpeg"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(json.loads(r.stdout)["ziel"], str(self.o / "video-s1-24.mp4"))
        self.assertEqual(len(lies(self.o / "video-s1-24.mp4")), 5)

    @unittest.skipUnless(os.environ.get("REGIE_GPU"), "REGIE_GPU=1 also computes with VideoToolbox")
    def test_videotoolbox(self):
        prog, warum = zb.programm.__wrapped__()
        self.assertIsNotNone(prog, warum)
        for b, h in ((B, H), (H, B), (101, 77)):  # landscape, portrait, odd
            ganz = schwenk(9, h=h, b=b)
            for faktor in (2, 4):
                y = zb.mit_videotoolbox(prog, ganz[::faktor], faktor, set())
                for i in range(len(y)):
                    for k in range(faktor - 1):
                        self.assertGreater(psnr(y[i, k, 16:-16, 24:-24], ganz[i * faktor + k + 1, 16:-16, 24:-24]), 28, (b, h, faktor, i, k))
        grau = np.repeat(np.arange(256, dtype=np.uint8).repeat(3)[None, :, None], 256, 0).repeat(3, 2)
        y = zb.mit_videotoolbox(prog, np.stack([grau] * 2), 2, set())[0, 0]
        self.assertLessEqual(int(np.abs(y[8:-8, 8:-8].astype(int) - grau[8:-8, 8:-8]).max()), 1)


if __name__ == "__main__":
    unittest.main()
