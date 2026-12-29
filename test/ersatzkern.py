"""Stand-in models for the tests of python/dienst.py. Core and Wan are the real ones, only net, image part and text model compute nothing and check their inputs. The motion model has the same interface. Runs via REGIE_ERSATZ.
Seeds with a fixed effect: 13 error, 14 process dies, 15 emergency brake, 16 not enough room. REGIE_ERSATZ_VOLL=1 computes at the real sizes.
REGIE_ERSATZ_PLATZ=15: that many GB would be free without models. Then the real speicher.brauche() decides, also with no.

What is not replaced stays locked: with REGIE_ERSATZ speicher.belege() refuses every real model, the job fails and the test turns red.
"""

import functools
import json
import os
import sys
import time
import weakref
from pathlib import Path

MODELLE = Path(__file__).resolve().parent.parent / "modelle"

DAUER = float(os.environ.get("REGIE_ERSATZ_DAUER", "0.2"))
PLATZ = float(os.environ.get("REGIE_ERSATZ_PLATZ", "0"))
HAELT = {"video": 3, "video25": 3, "wan": 5.3}  # GB, assumed: this much is taken by a loaded model between two jobs


def melde(was, **mehr):
    with open(os.environ["REGIE_ERSATZ_LOG"], "a") as f:
        f.write(json.dumps({"was": was, "pid": os.getpid(), "t": round(time.time(), 3), "skript": os.path.basename(sys.argv[0]), "lauf": next((a for a in sys.argv[1:] if os.path.isdir(a)), None), **mehr}) + "\n")


class Gewichte:
    """Stands for the weights of a model in memory."""


lebend = weakref.WeakValueDictionary()


def lade(modell, art=Gewichte):
    """daneben: what is still in memory at this moment."""
    melde("laden", modell=modell, daneben=sorted(set(lebend) - {modell}))
    time.sleep(DAUER)
    lebend[modell] = g = art()
    return g


def brauche(modell, gb, wofuer, *weichen):
    """The room question of the two video models. Measured by what counts as loaded here, the rest is the real code."""
    import speicher

    melde("platz", modell=modell, gb=round(gb, 1), wofuer=wofuer, daneben=sorted(set(lebend) - {modell}))
    if PLATZ:
        speicher.hergebbar = speicher.verfuegbar = lambda: PLATZ - sum(HAELT[m] for m in set(lebend))
        speicher.ausgelagert, speicher._warte = lambda: 0.0, lambda: None
        speicher.brauche(gb, wofuer, *weichen)


def bewegung():
    """Copies the scene and gives every walker the same ready-made gait. seed 13: the copy is unusable, only the film notices. seed 14: crashes."""
    from pathlib import Path

    import bewegung

    def szene_natuerlich(pfad, *_, **__):
        bewegung.lade_modell()
        melde("bewegung")
        time.sleep(DAUER)
        szene = json.loads(Path(pfad).read_text())
        if szene.get("seed") == 14:
            raise RuntimeError("motion model broken")
        gang = (Path(__file__).resolve().parent.parent / "szenen/bewegungen/kreuzung-mann.json").read_text()
        for name, o in szene["objekte"].items():
            if len(o.get("weg") or []) > 1:
                bewegung.schreibe(Path(pfad).parent / "bewegungen" / f"{szene['name']}-{name}.json", json.loads(gang))
        neu = Path(pfad).with_name(Path(pfad).stem + "-natuerlich.json")
        neu.write_text(json.dumps(szene | ({"kaputt": 1} if szene.get("seed") == 13 else {})))
        return neu

    bewegung.lade_modell, bewegung.szene_natuerlich = lambda: lade("bewegung"), szene_natuerlich


def zaehler(pfad):
    """Number of tokens as with the real model, so that overlong texts show up here too. Without its file one token per word or sign: the tests then need no download."""
    from tokenizers import Tokenizer, models, pre_tokenizers

    if (MODELLE / pfad).is_file():
        t = Tokenizer.from_file(str(MODELLE / pfad))
    else:
        t = Tokenizer(models.WordLevel({"[UNK]": 0}, unk_token="[UNK]"))
        t.pre_tokenizer = pre_tokenizers.Whitespace()
    t.no_padding()
    t.no_truncation()
    return t


def setze(dienst):
    if "bewegung" in sys.argv:
        return bewegung()
    import mlx.core as mx

    mx.set_default_device(mx.cpu)  # the GPU belongs to real runs
    import kette

    if os.environ.get("REGIE_ERSATZ_VOLL") != "1":  # tiny, otherwise tests compute on images for minutes
        for (_, einst), breite in zip(kette.PROFILE["schnell"] + kette.PROFILE["ltx"] + kette.PROFILE["ltx25"], (128, 256, 256, 256), strict=True):
            einst["breite"] = breite
        kette.PROFILE["ltx"][0][1]["zwei"] = kette.PROFILE["ltx25"][0][1]["zwei"] = True  # otherwise the core computes something this small in one piece
    ltx_ersatz()
    wan_ersatz()


def ltx_ersatz():
    """Net, image part, text model and the room question are mocked. Flow, checks, stages and masks are computed by the real core."""
    import wave

    import kern
    import mlx.core as mx
    import numpy as np
    import regionen
    import speicher
    from ltx_core_mlx.conditioning.prompt_relay import map_token_ranges

    class Token:
        eos_token_id = 1
        echt = functools.cached_property(lambda _: zaehler("gemma-3-12b-4bit/tokenizer.json"))  # also for LTX-2.5, whose counter is missing without a login

        def encode(self, text):
            return self.echt.encode(text).ids

    token = Token()

    def texte_kodieren(pipe, auftraege):
        melde("textmodell", modell="video")
        aus = []
        for kopf, stuecke in auftraege:
            melde("text", modell="video")
            if "ZULANG" in kopf:
                raise ValueError("Prompt Relay combined prompt exceeds the encoder max length (1024)")
            prompt, bereiche = map_token_ranges(token, kopf, stuecke, 1024) if stuecke else (kopf, [])
            aus.append((prompt, bereiche, (mx.zeros((1, 1024, 8)), mx.zeros((1, 1024, 8)))))
        return aus

    class Textteil:
        def free(self):
            pass

    class Pipe:
        dit, prompt_encoder = None, Textteil()

        def __init__(self, name):
            self.name = name

        def load(self):
            if self.dit is None:
                self.dit = lade(self.name)

    class Kern(kern.Kern):
        def __init__(self, fassung="ltx"):
            self.fassung, self.pipe, self.texte, self.mit_ton, self.ton = fassung, Pipe({"ltx": "video", "ltx25": "video25"}[fassung]), {}, False, None

        def _belege(self, *a):
            brauche(self.pipe.name, *a)

        def _modell(self):
            self.pipe.load()

        def latente(self, b, H, W):
            assert (len(b) - 1) % 8 == 0 and b.shape[1] * W == b.shape[2] * H, (b.shape, H, W)
            return mx.zeros((1, 128, (len(b) - 1) // 8 + 1, H, W), dtype=mx.bfloat16)

        def _stufe(self, start, frei, H, W, plan, tiefe, tiefe_staerke, text, abzug, fps, seed, streng, merke=None, mit_ton=True):
            melde("stufe", modell="video", groesse=[W * 32, H * 32], bilder=(start.shape[2] - 1) * 8 + 1)
            self._modell()
            F = start.shape[2]
            assert start.shape == (1, 128, F, H, W) and frei.shape == (F, H, W), (start.shape, frei.shape)
            felder = F * H * W
            if tiefe is not None:
                assert H % 2 == W % 2 == 0 and self.latente(tiefe, H // 2, W // 2).shape[2] == F, (tiefe.shape, F, H, W)
                felder += F * (H // 2) * (W // 2)
            if streng is not None:
                assert regionen.lockern(streng, F, H // 2, W // 2).shape == (F, H // 2, W // 2)
            _, bereiche, (video_text, _) = text
            if abzug:
                regionen.abzug([(a, z, g(F, H, W) if g else None) for (a, z), g in zip(bereiche, abzug, strict=True)], F, H, W, felder, video_text.shape[1])
            for _ in range(10):
                time.sleep(DAUER / 10)
            return start

        def _hoch(self, x):
            return mx.zeros((*x.shape[:3], x.shape[3] * 2, x.shape[4] * 2), dtype=mx.bfloat16)

        def bilder(self, x):
            _, _, F, H, W = x.shape
            return np.full(((F - 1) * 8 + 1, H * 32, W * 32, 3), 90, np.uint8)

        def rechne(self, *, seed, **k):
            if seed == 13:
                raise RuntimeError("model broken")
            if seed == 14:
                os._exit(9)
            if seed == 15:
                os._exit(75)  # like the emergency brake
            if seed == 16:
                raise speicher.KeinPlatz("video model LTX needs about 14 GB, 5 GB are free. Close other programs")
            mx.random.seed(seed)
            self.ton = marke = object()
            ton = self.mit_ton
            aus = super().rechne(seed=seed, **k)
            if self.ton is not marke or self.mit_ton != ton:
                melde("VERMISCHT")
            wert = int(mx.random.randint(0, 255, (1,)).item())
            melde("ergebnis", seed=seed, wert=wert)
            return np.full_like(aus, wert)

        def ton_datei(self, ziel, sekunden):
            if self.ton is None:
                return False
            t = np.arange(round(48000 * sekunden)) / 48000
            with wave.open(str(ziel), "wb") as w:
                w.setparams((2, 2, 48000, 0, "NONE", None))
                w.writeframes(np.repeat((3000 * np.sin(2 * np.pi * 220 * t)).astype("<i2"), 2).tobytes())
            return True

    kern.Kern, speicher.texte_kodieren = Kern, texte_kodieren


def wan_ersatz():
    """Net, image part and text model are mocked. Shortening text, masks, splitting pieces and crossfading are computed by the real code."""
    import mlx.core as mx
    import numpy as np
    import wan

    lager, echt = {}, functools.cache(lambda: zaehler("fastmetal-5b/tokenizer/tokenizer.json"))

    def texte_kodieren(texte, laenge=512):
        fehlt = [t for t in dict.fromkeys(texte) if t not in lager]
        if fehlt:
            melde("textmodell", modell="wan")
        for t in fehlt:
            melde("text", modell="wan")
            lager[t] = np.zeros((min(laenge, len(echt().encode(t).ids)), 8), np.float16)
        return [lager[t] for t in texte]

    class Netz(Gewichte):
        drehung = staticmethod(lambda F, H, W, zeit=1.0: None)

        def text(self, t):
            assert len(t) <= 512, f"{len(t)} Token"
            return mx.zeros((512, 8))

        def __call__(self, x, sigma, text, dreh, abzug=None):
            F, H, W, _ = x.shape
            assert text.shape == (512, 8) and (abzug is None or abzug.shape == (F * H * W // 4, 512))
            for _ in range(10):
                time.sleep(DAUER / 10)
            return mx.zeros(x.shape)

    class Vae:
        def kodiere(self, b):
            assert len(b) % 4 == 1 and b.shape[1] % 32 == b.shape[2] % 32 == 0, b.shape
            return mx.zeros(((len(b) - 1) // 4 + 1, b.shape[1] // 16, b.shape[2] // 16, 48))

        def dekodiere(self, x):
            return np.full(((x.shape[0] - 1) * 4 + 1, x.shape[1] * 16, x.shape[2] * 16, 3), 110, np.uint8)

    class Wan(wan.Wan):
        vae = Vae()

        def veredle(self, bilder, text, *a, seed=1, **k):
            melde("oberflaeche", modell="wan", seed=seed, bilder=len(bilder), groesse=list(k["groesse"]))
            return np.full_like(super().veredle(bilder, text, *a, seed=seed, **k), seed * 7 % 255)

    def netz():
        brauche("wan", 7, "video model Wan")
        return lade("wan", Netz)

    wan.Netz, wan.texte_kodieren, wan.Wan = netz, texte_kodieren, Wan
