"""Background process: keeps a model loaded and works off jobs from a folder instead of reloading everything for every shot.

Usage:
  dienst.py <schlange> [--leerlauf 120]            dispatcher. Ends when nothing is left to do
  dienst.py stand|pause|weiter|stopp [<schlange>]  control by hand
  dienst.py --look auftrag.json                    looks of a film, several clips at once

Job: <id>.auftrag.json {id, modell: "bewegung" or "video", skript, argumente, rang, erstellt, ...}, answer: <id>.ergebnis.json.
The dispatcher loads nothing itself. It starts a worker for motion or videos, never two at once: they do not fit side by side, and speicher.py would make the second one wait.
If memory is not enough or the emergency brake pulls, all open jobs end with code 75 and "angehalten": the next one would run into the same situation. If only an urgent preview lacks room, only it ends.
The worker calls main() of bewegung.py, video.py and nachher.py, only the models are already in memory. The scripts know nothing about it.
REGIE_LEISE=1 waits at most 5 min between two jobs until the fan drops below REGIE_LEISE_UMIN (default 2000) and the Mac is no longer hot. Never in the middle of computing. It is always measured, see leise.py.
Chain profiles (kette.py) with several stages need two video models. Below 40 GB only one is ever in memory, so first all shots go through the first, then all through the second.
"""

import argparse
import contextlib
import copy
import fcntl
import functools
import importlib
import json
import os
import queue
import runpy
import signal
import subprocess
import sys
import threading
import time
import traceback
import types
import weakref
from pathlib import Path

import leise
import speicher

HIER = Path(__file__).resolve().parent
WURZEL = HIER.parent
SKRIPTE = {"bewegung": {"bewegung.py"}, "video": {"video.py", "nachher.py"}}
VORRANG = 100  # from this rank on a job gets its turn between two compute steps of a long one
GRENZE_GB = float(os.environ.get("REGIE_SPEICHER_GB", "30"))  # if more stays occupied after a job, the worker restarts
KAPUTT = 70


def lies(pfad):
    try:
        x = json.loads(Path(pfad).read_text())
    except (OSError, ValueError):
        return None
    return x if isinstance(x, dict) else None


def schreibe(pfad, x, **wie):
    """In one go, never half readable."""
    neu = Path(f"{pfad}.{os.getpid()}.neu")
    neu.write_text(json.dumps(x, ensure_ascii=False, **wie))
    neu.replace(pfad)


# ---------- Worker: exactly one model ----------

stillstand = 0.0  # seconds this process was suspended, reported by the dispatcher
ohr = leise.Ohr()  # fan, watts and heat while computing, each job with its own list


def uhr():
    return speicher.uhr() - stillstand


@contextlib.contextmanager
def umleiten(pfad):
    """Everything that script and subprocesses write goes into the job's log."""
    def spuele():
        sys.stdout.flush()
        sys.stderr.flush()

    spuele()
    alt = os.dup(1), os.dup(2)
    with open(pfad, "ab") as d:
        os.dup2(d.fileno(), 1)
        os.dup2(d.fileno(), 2)
    try:
        yield
    finally:
        spuele()
        for i, a in enumerate(alt):
            os.dup2(a, i + 1)
            os.close(a)


@contextlib.contextmanager
def befehlszeile(argumente):
    alt, sys.argv = sys.argv, argumente
    try:
        yield
    finally:
        sys.argv = alt


def rufe(skript, argumente):
    """main() of a script as from the command line, returns the exit code. Only KeinPlatz passes through."""
    try:
        with befehlszeile([str(HIER / skript), *argumente]):
            importlib.import_module(skript.removesuffix(".py")).main()
    except speicher.KeinPlatz:
        raise
    except SystemExit as x:
        if x.code is None or isinstance(x.code, int):
            return x.code or 0
        print(x.code, file=sys.stderr)
        return 1
    except Exception:
        traceback.print_exc()
        return KAPUTT
    return 0


class Genug(Exception):
    pass


class Stellvertreter:
    """Stands in place of the core in a dry run: remembers the texts, computes nothing."""

    def __init__(self):
        self.mit_ton, self.ton, self.gesehen = False, None, []

    def rechne(self, *, text, groesse, tiefe=None, quelle=None, **_):
        import numpy as np

        self.gesehen.append(text)
        return np.zeros((len(tiefe if quelle is None else quelle), groesse[1], groesse[0], 3), np.uint8)

    def ton_datei(self, *_):
        return False


class Videowerk:
    TEXTE = 64  # this many encoded texts stay in memory, about 12 MB each

    def __init__(self, zwischendurch):
        import kern
        import kette
        import lauf
        import wan

        werk = self

        class Dauerkern(kern.Kern):
            def _stufe(self, *a, **k):
                zwischendurch()
                return super()._stufe(*a, **k)

            def _modell(self):
                los, leer = uhr(), getattr(getattr(self, "pipe", None), "dit", 0) is None
                r = super()._modell()
                if leer:
                    werk.laden += uhr() - los
                return r

        class Dauerwan(wan.Wan):
            @property
            def netz(self):
                los, leer = uhr(), self._netz is None
                r = super().netz
                if leer:
                    werk.laden += uhr() - los
                return r

            def veredle(self, *a, **k):
                if kette.beide_passen():  # else the urgent preview gets its turn right after this job, its model does not fit alongside
                    zwischendurch()
                return super().veredle(*a, **k)

        class Dauerwerk(kette.Werk):
            """One per job, the models behind it stay for the whole film."""

            ltx = functools.cached_property(lambda _: werk.hol())
            ltx25 = functools.cached_property(lambda _: werk.hol("ltx25"))
            wan = functools.cached_property(lambda _: werk.hol_wan())
            laerm = functools.cached_property(lambda _: {})  # per stage, see leise.zusammen

            def lass(self, name):
                super().lass(name)
                werk.lass(name)

        def gemessen(name, f):
            def stufe(w, *a, **k):
                ab, r = len(ohr.werte), f(w, *a, **k)
                w.laerm[name] = ohr.seit(ab)
                return r

            return stufe

        def rechne(w, *a, **k):
            """The chain writes its records itself, the noise of each stage is added afterwards."""
            video, fps, akten = still(w, *a, **k)
            for x in akten:
                if x["stufe"] in w.laerm:
                    x["laerm"] = w.laerm[x["stufe"]]
                    with contextlib.suppress(OSError, StopIteration):
                        schreibe(next(w.ton.parent.glob(f"*-{x['stufe']}.json")), x, indent=1)
            return video, fps, akten

        still, ablegen = kette.rechne, lauf.ablegen
        kette.STUFEN = {n: (gemessen(n, f), *rest) for n, (f, *rest) in kette.STUFEN.items()}
        kette.rechne = rechne
        lauf.ablegen = lambda l, name, bilder, akte, *a, **k: ablegen(l, name, bilder, akte if "stufen" in akte else akte | {"laerm": ohr.seit()}, *a, **k)
        self.kern, self.kette, self.laeufe, self.wan, self.klasse, self.klasse_wan = kern, kette, lauf, wan, Dauerkern, Dauerwan
        self.k, self.w, self.texte, self.anfang, self.laden, self.gesammelt = None, None, {}, {}, 0.0, set()
        kern.Kern, kette.Werk = self.hol, Dauerwerk

    def lass(self, name):
        if name == "wan":
            self.w = None
        elif self.k and self.k.fassung == name:
            self.k = None

    def hol_wan(self):
        self.w = self.w or self.klasse_wan()
        return self.w

    def fassung(self, a):
        """Which LTX a job for video.py needs."""
        profil = dict(zip(a["argumente"], a["argumente"][1:])).get("--profil")
        return self.kette.gewaehlt(profil)

    def passt(self, a):
        """May this urgent job go in the middle? Not with another LTX, that does not fit alongside. Of nachher.py only the light pass is urgent, it needs no model."""
        return self.k is None or a["skript"] != "video.py" or self.fassung(a) == self.k.fassung

    def hol(self, fassung="ltx"):
        """The same core for all, except for model and texts like freshly created."""
        if self.k is not None and self.k.fassung != fassung:
            self.k = None
        if self.k is None:
            if not self.kette.beide_passen():  # nachher.py fetches the core without asking the chain
                self.lass("wan")
            self.k = self.klasse(fassung)
            self.k.texte = self.texte.setdefault(fassung, {})  # survive when the model has to make way
            self.anfang = {n: copy.copy(w) for n, w in vars(self.k).items() if n not in ("pipe", "texte")}
        for n, w in self.anfang.items():
            setattr(self.k, n, copy.copy(w))
        speicher.weiche = lambda: self.lass("wan")
        return self.k

    def vorbereiten(self, bald):
        """All texts of the waiting videos for both video models in one go, then each text model loads once per film. The first job is the one computing now."""
        wer = lambda a: (*a["argumente"][:1], "--entwurf" in a["argumente"], self.fassung(a))  # another seed or the second stage needs the same texts
        if not bald or bald[0]["skript"] != "video.py":  # nachher.py takes the LTX of its video, which is not listed here. Collect the videos behind it when the first one gets its turn
            return
        fassung = self.fassung(bald[0])  # texts for another LTX only when it is its turn: its text model may not fit, and the loaded net would have to go
        bald = list({wer(a): a for a in bald if a["skript"] == "video.py" and self.fassung(a) == fassung and wer(a) not in self.gesammelt}.values())
        if len(bald) < 2:
            return
        import bearbeiten
        import numpy as np

        probe, ganz, fuer_wan = Stellvertreter(), bearbeiten.ganz, []

        def genug(*_, **__):
            raise Genug

        def nur_texte(*a, **k):
            ganz(*a, **k)
            raise Genug

        class Probewan(self.wan.Wan):
            def veredle(self, bilder, text, *_, **__):
                fuer_wan.append(text)
                return bilder[:, :1, :1]

            def lang(self, *a, **k):
                super().lang(*a, **k)
                raise Genug

        def kette_texte(werk, l, profil, seed, bis=None, **_):
            """Every open stage on its own up to its model. Only a draft really stops after the first."""
            for name, einst, *_, alt in self.kette.schritte(l, profil, seed, bis if "--entwurf" in sys.argv else None):
                if name == "effekte":  # paints every effect on its own and needs the finished frame for that
                    continue
                with contextlib.suppress(Genug):
                    alt or self.kette.STUFEN[name][0](werk, l.fuer(name), None, l.auftrag["fps"], seed, **einst)
            raise Genug

        def leer(datei):
            """Colours do not matter here, only the shape. The light map is bright, else the text of the lights would be missing."""
            a = lies(Path(datei).parent / "auftrag.json")
            return np.broadcast_to(np.uint8(255 if Path(datei).name == "licht.mkv" else 0), (a["bilder"], *a["groesse"][::-1], 3)), a["fps"]

        statt = [(self.kern, "Kern", lambda *_: probe), (bearbeiten, "ganz", nur_texte), (self.kern, "schreibe_video", genug), (self.laeufe, "ablegen", genug), (self.kette, "rechne", kette_texte),
                 (self.kette, "Werk", lambda: types.SimpleNamespace(ltx=probe, ltx25=probe, wan=Probewan(), nur=lambda _: None, ton=None, laerm={})),
                 (self.kern, "lies_video", leer), (self.kern, "skaliere", lambda x, h, b: np.broadcast_to(x[:, :1, :1], (len(x), h, b, *x.shape[3:])))]
        echt, los = [getattr(m, n) for m, n, _ in statt], uhr()
        try:
            for m, n, w in statt:
                setattr(m, n, w)
            for a in bald:
                self.gesammelt.add(wer(a))
                with contextlib.suppress(Exception, SystemExit), open(os.devnull, "w") as weg, contextlib.redirect_stdout(weg):
                    with befehlszeile([str(HIER / "video.py"), *a["argumente"]]):  # if the trial run fails, the real one reports it later
                        importlib.import_module("video").main()
        finally:
            for (m, n, _), w in zip(statt, echt):
                setattr(m, n, w)
        if fuer_wan:
            self.wan.texte_kodieren([t for x in fuer_wan for t in ([x] if isinstance(x, str) else [x.kopf, *(s for s, _ in x.stuecke)])])  # are on disk afterwards
        if probe.gesehen:
            self.hol(fassung).vorbereiten(probe.gesehen[: self.TEXTE])
        print(f"texts encoded ahead, {len(probe.gesehen)} for LTX, {len(fuer_wan)} for Wan: {uhr() - los:.1f} s", flush=True)
        self.laden += uhr() - los  # occurs once per film, like the loading

    @contextlib.contextmanager
    def beiseite(self):
        """For an inserted job: keep the state of the interrupted one, the randomness too, else it would look different afterwards."""
        import mlx.core as mx

        k, w, weiche, (hoch, tief) = self.k, self.w and weakref.ref(self.w), speicher.weiche, mx.random.state[0].tolist()
        zustand = {n: getattr(k, n) for n in self.anfang} if k else {}
        try:
            yield
        finally:
            self.k, self.w, speicher.weiche = k or self.k, self.w or (w and w()), weiche  # if Wan had to make way, it only lives on if the interrupted job uses it
            for n, w in zustand.items():
                setattr(k, n, w)
            mx.random.seed(hoch << 32 | tief)  # sets exactly this state, the list itself cannot be written to

    def raeume(self, eingeschoben):
        if eingeschoben:
            return
        if self.k:
            for texte in self.texte.values():
                for n in list(texte)[: -self.TEXTE]:
                    del texte[n]
            self.hol(self.k.fassung)  # let go of sound and other things from the last run
        speicher.weiche = lambda: [self.lass(n) for n in (*self.kern.LTX, "wan")]  # nobody needs any of them until the next job


class Bewegungswerk:
    """The motion model loads once per film instead of for every shot."""

    def __init__(self, _):
        import bewegung

        self.laden, laden = 0.0, bewegung.lade_modell

        @functools.cache
        def einmal():
            los, r = uhr(), laden()
            self.laden += uhr() - los
            return r

        bewegung.lade_modell = einmal

    def vorbereiten(self, bald):
        pass

    def raeume(self, eingeschoben):
        pass


def arbeiter(art):
    raus = os.fdopen(os.dup(1), "w")
    os.dup2(2, 1)
    post, geweckt = queue.Queue(), threading.Event()

    def aufgewacht(*_):  # set the clock first, then carry on computing
        geweckt.wait(1)
        geweckt.clear()

    signal.signal(signal.SIGCONT, aufgewacht)
    sag = lambda **x: print(json.dumps(x), file=raus, flush=True)
    speicher.wartet_auf = lambda halter: sag(wartet=halter)

    def hoere():
        global stillstand
        for z in sys.stdin:
            x = json.loads(z)
            if "pause" in x:
                stillstand += x["pause"]
                speicher.neu_ansetzen()  # here and not in aufgewacht(): that only gets its turn once the running compute step is done
                geweckt.set()
            else:
                post.put(x)
        os._exit(0)  # dispatcher finished or dead: end at once, even in the middle of computing

    def erledige(a, eingeschoben=False):
        mx = sys.modules.get("mlx.core")
        if mx and not eingeschoben:
            mx.reset_peak_memory()
        los, vorher, laden, werk.laden, gewartet, grund = uhr(), fremd, werk.laden, 0.0, speicher.gewartet, None
        davor, ohr.werte = ohr.werte, []
        with umleiten(a["log"]):
            try:
                try:
                    werk.vorbereiten(a.get("bald", []))
                except speicher.KeinPlatz:
                    raise
                except (Exception, SystemExit) as x:  # a single text that is too long must not hold up the others
                    print(f"encoding texts ahead failed, each job fetches them itself later: {type(x).__name__}: {x}", flush=True)
                code = rufe(a["skript"], a["argumente"])
            except speicher.KeinPlatz as x:
                code, grund = speicher.VOLL, str(x)
        werk.raeume(eingeschoben)
        zahlen, mx = {}, sys.modules.get("mlx.core")
        if mx:
            zahlen = {"spitze_gb": round(mx.get_peak_memory() / 1e9, 1)}
            mx.clear_cache()
            zahlen["gb"] = round(mx.get_active_memory() / 1e9, 1)
        sag(fertig=a["id"], code=code, grund=grund, sekunden=uhr() - los - (fremd - vorher), fremd=fremd - vorher, laden=werk.laden, gewartet=speicher.gewartet - gewartet, laerm=ohr.seit(), **zahlen)
        werk.laden, ohr.werte = laden, davor

    def zwischendurch():
        """Between two compute steps: let an urgent preview go first."""
        nonlocal fremd
        while not post.empty() and werk.passt(post.queue[0]):  # else it gets its turn right after this job
            a, los = post.get(), uhr()
            with werk.beiseite():
                erledige(a, eingeschoben=True)
            fremd += uhr() - los

    threading.Thread(target=hoere, daemon=True).start()
    fremd = 0.0
    ersatz = os.environ.get("REGIE_ERSATZ")  # tests: module with setze(dienst), mimics models
    if ersatz:
        runpy.run_path(ersatz)["setze"](sys.modules[__name__])
    werk = {"bewegung": Bewegungswerk, "video": Videowerk}[art](zwischendurch)
    ohr.start()
    while True:
        erledige(post.get())


# ---------- Dispatcher ----------

def stempel():
    return max(p.stat().st_mtime for p in HIER.glob("*.py") if not p.name.startswith("test_"))


class Arbeiter:
    def __init__(self, art, ordner, post):
        python = (os.environ.get("REGIE_PYTHON") or WURZEL / ".venv/bin/python") if art == "bewegung" else sys.executable
        self.art, self.stempel = art, stempel()
        with open(ordner / "dienst.log", "ab") as log:
            # own group so that suspending and ending also hit ffmpeg; same session so that macOS never leaves it behind suspended
            self.p = subprocess.Popen([str(python), str(HIER / "dienst.py"), "--arbeiter", art], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, cwd=WURZEL, text=True, process_group=0)

        def hoere():
            for z in self.p.stdout:
                post.put((self, json.loads(z)))
            post.put((self, None))

        threading.Thread(target=hoere, daemon=True).start()

    def sende(self, x):
        with contextlib.suppress(OSError):  # dead: hoere reports that
            self.p.stdin.write(json.dumps(x) + "\n")
            self.p.stdin.flush()

    def signal(self, s):
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(self.p.pid, s)

    def beende(self, hart=False):
        """Returns only when memory is free."""
        if not hart:
            with contextlib.suppress(OSError):
                self.p.stdin.close()
            with contextlib.suppress(subprocess.TimeoutExpired):
                self.p.wait(15)
        self.signal(signal.SIGKILL)
        self.p.wait()


class Verteiler:
    def __init__(self, ordner, leerlauf):
        self.ordner, self.leerlauf, self.post = ordner, leerlauf, queue.Queue()
        self.arbeiter, self.laeuft, self.gelesen, self.stand = None, [], {}, None
        self.frei, self.eng, self.geduld_ab, self.pause_seit, self.pausiert = time.time(), None, 0.0, None, 0.0
        self.halt = self.verwaist = False
        self.wartet = None  # "name, PID" of the process whose model the worker is waiting for, between two jobs also the fan
        self.gerechnet, self.laut_seit, self.hinweis = False, None, None

    def auf(self, name):
        return self.ordner / name

    def laufe(self):
        def hoere():
            while os.read(0, 4096):
                pass
            self.verwaist = True  # whoever started the service is finished or dead

        def stopp(*_):
            self.halt = True

        for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(s, stopp)
        self.kehre_aus()
        self.melde_an()
        threading.Thread(target=hoere, daemon=True).start()
        try:
            while self.takt():
                pass
        finally:
            self.beende(hart=True)
            for n in ("dienst.json", "stand.json", "pause", "stopp", "ende"):
                self.auf(n).unlink(missing_ok=True)

    def melde_an(self):
        schreibe(self.auf("dienst.json"), {"pid": os.getpid(), "merkmal": str(self.ordner), "start": round(time.time() * 1000)})

    def kehre_aus(self):
        """Leftovers of a predecessor that was killed hard. Jobs without an owner (MCP) stay valid for one more hour."""
        for n in ("pause", "stopp", "ende", "stand.json"):
            self.auf(n).unlink(missing_ok=True)
        for p in self.ordner.iterdir():
            if p.name.endswith((".auftrag.json", ".ergebnis.json", ".log", ".neu")) and p.name != "dienst.log":
                if time.time() - p.stat().st_mtime > 3600 or (p.name.endswith(".auftrag.json") and (lies(p) or {}).get("besitzer")):
                    p.unlink(missing_ok=True)

    def auftraege(self):
        namen = {p.name for p in self.ordner.glob("*.auftrag.json")}
        for n in namen - self.gelesen.keys():
            a = {"rang": 0, "erstellt": time.time() * 1000} | (lies(self.auf(n)) or {}) | {"id": n.removesuffix(".auftrag.json")}
            art = lambda typ, *namen: all(isinstance(a.get(k), typ) for k in namen)
            if (art(str, "modell", "skript") and a["skript"] in SKRIPTE.get(a["modell"], ()) and art(list, "argumente") and all(isinstance(x, str) for x in a["argumente"])
                    and art((int, float), "rang", "erstellt") and art((str, type(None)), "log", "ergebnis", "ordner", "lauf")):
                self.gelesen[n] = a
            else:
                self.ergebnis(a, 2, zeilen=["invalid job"])
        self.gelesen = {n: a for n, a in self.gelesen.items() if n in namen}
        return list(self.gelesen.values())

    def takt(self):
        with contextlib.suppress(queue.Empty):
            x = self.post.get(timeout=0.15)
            while True:
                self.empfange(*x)
                x = self.post.get_nowait()
        offen = self.auftraege()
        if self.halt or self.auf("stopp").exists():
            self.beende(hart=True)
            for a in offen:
                self.ergebnis(a, "angehalten")
            return False
        if self.verwaist and (weg := [a for a in offen if a.get("besitzer")]):
            for a in weg:
                self.auf(a["id"] + ".auftrag.json").unlink(missing_ok=True)
            offen = self.auftraege()
        da = {a["id"] for a in offen}
        if self.laeuft and self.laeuft[0]["id"] not in da:  # withdrawn
            self.beende(hart=True)
        laufend = {a["id"] for a in self.laeuft}
        warten = sorted((a for a in offen if a["id"] not in laufend), key=lambda a: (-a["rang"], not self.arbeiter or a["modell"] != self.arbeiter.art, a["erstellt"]))
        if self.laut_seit and not warten:  # withdrawn
            self.laut_seit = self.wartet = None
        pause = self.auf("pause").exists()
        self.halte(pause)
        self.schreibe_stand(warten, pause)
        if self.laeuft or warten:
            self.frei = time.time()
        elif self.verwaist and (time.time() - self.frei >= self.leerlauf or self.auf("ende").exists()):
            self.auf("dienst.json").unlink(missing_ok=True)
            if not any(self.ordner.glob("*.auftrag.json")):
                return False
            self.melde_an()  # one more just arrived
        if pause:
            return True
        if warten and not self.laeuft:
            if (not self.arbeiter or self.arbeiter.art != warten[0]["modell"]) and time.time() - max(a["erstellt"] for a in warten) / 1000 < 0.3:
                return True  # more are just arriving here, then the order is right and all texts are included
            if not self.verschnaufe(warten[0]):
                self.beginne(warten[0], warten)
        elif len(self.laeuft) == 1 and self.laeuft[0]["rang"] < VORRANG and self.arbeiter.art == "video":
            eilig = next((a for a in warten if a["rang"] >= VORRANG and a["modell"] == "video"), None)
            if eilig:
                self.sende(eilig)
        return True

    def halte(self, pause):
        """Pause stops computing at once, also in the middle of a step. If nothing is computing, memory is freed."""
        if pause and self.pause_seit is None:
            self.pause_seit = time.time()
            if self.laeuft:
                self.arbeiter.signal(signal.SIGSTOP)
            else:
                self.beende()
        elif not pause and self.pause_seit is not None:
            pause = time.time() - self.pause_seit
            self.pausiert, self.pause_seit = self.pausiert + pause, None
            if self.arbeiter:
                self.arbeiter.sende({"pause": pause})  # is ready when it wakes up
                self.arbeiter.signal(signal.SIGCONT)

    def verschnaufe(self, a):
        """True: do not start yet. With REGIE_LEISE=1 it waits between two jobs until the fan is quiet and the Mac has cooled down. An urgent preview does not wait, someone is sitting in front of it."""
        w, hinweis = leise.lies(), None
        if (laut := leise.zu_laut(w)) and self.gerechnet and a["rang"] < VORRANG and os.environ.get("REGIE_LEISE") == "1":
            self.laut_seit = self.laut_seit or time.time()
            if time.time() - self.laut_seit < leise.GEDULD:
                self.wartet = self.wartet or f"{laut}, at most {leise.GEDULD // 60} min"
                return True
            hinweis = f"waited {leise.GEDULD // 60} min for {laut}, continuing anyway"
        elif w["thermal"] in leise.ZUSTAENDE[2:]:
            hinweis = f"The Mac is very hot (thermalState {w['thermal']}), it computes more slowly and the fan runs at full. With REGIE_LEISE=1 it cools down between two jobs"
        if hinweis and hinweis != self.hinweis:
            print(hinweis, flush=True)  # ends up in dienst.log
        if self.laut_seit:
            self.laut_seit = self.wartet = None
        self.gerechnet, self.hinweis = False, hinweis
        return False

    def beginne(self, a, warten):
        if self.arbeiter and (self.arbeiter.art != a["modell"] or self.arbeiter.stempel != stempel()):
            self.beende()
        if not self.arbeiter and time.time() > self.geduld_ab and "REGIE_ERSATZ" not in os.environ and speicher.druck() >= 4:  # wait up to 30 s for other programs before loading
            self.eng = self.eng or time.time()
            if time.time() - self.eng < 30:
                return time.sleep(0.5)
            self.geduld_ab = time.time() + 600  # did not help, so not again before every load
        self.eng = None
        if not self.arbeiter:
            self.arbeiter = Arbeiter(a["modell"], self.ordner, self.post)
        self.sende(a, [{k: x[k] for k in ("id", "skript", "argumente")} for x in warten if x["modell"] == a["modell"]][:48])

    def sende(self, a, bald=()):
        a |= {"los": time.time(), "pausiert": self.pausiert, "protokoll": a.get("log") or str(self.auf(a["id"] + ".log"))}
        try:
            Path(a["protokoll"]).write_bytes(b"")
        except OSError as x:  # run folder gone in the meantime
            return self.ergebnis(a, 2, zeilen=[str(x)])
        self.laeuft.append(a)
        self.gerechnet = True
        self.arbeiter.sende({"id": a["id"], "skript": a["skript"], "argumente": a["argumente"], "log": a["protokoll"], "bald": list(bald)})

    def empfange(self, von, x):
        if von is not self.arbeiter:
            return
        if x is None:
            code, self.arbeiter, self.wartet = von.p.wait(), None, None
            if code in (speicher.VOLL, -signal.SIGKILL):  # -9: macOS cleans up by itself when memory runs short
                self.laeuft = []
                return self.halte_an("Memory was full. " + speicher.rat(), self.auftraege())
            if self.laeuft:  # an interrupted job gets its turn once more
                self.ergebnis(self.laeuft[-1], code or 1, zeilen=[*self.ende_von(self.laeuft[-1]), f"compute process ended with {code}"])
            self.laeuft = []
            return
        if "wartet" in x:
            self.wartet = x["wartet"]
            return
        a = next((a for a in self.laeuft if a["id"] == x["fertig"]), None)
        if a is None:
            return
        if x["code"] == speicher.VOLL:
            eilig = a["rang"] >= VORRANG
            if eilig:
                self.laeuft.remove(a)
            if not eilig or not self.laeuft:
                self.beende()  # hands over whatever it still holds
            return self.halte_an(x.get("grund") or speicher.rat(), [a] if eilig else self.auftraege())
        self.laeuft.remove(a)
        ganz = time.time() - a["los"] - (self.pausiert - a["pausiert"]) - x["fremd"] - x["gewartet"]
        rechnen = x["sekunden"] - x["laden"]
        self.ergebnis(a, x["code"], gewartet=round(a["los"] - a["erstellt"] / 1000 + x["gewartet"], 1), sekunden=round(max(0, rechnen), 1), laden=round(max(0, ganz - rechnen), 1), gb=x.get("gb"), spitze_gb=x.get("spitze_gb"), laerm=x.get("laerm"))
        if not self.laeuft and (x["code"] == KAPUTT or (x.get("gb") or 0) > GRENZE_GB):
            self.beende()

    def halte_an(self, grund, wen):
        """No room: these jobs end with the same sentence. If that is all open ones, only a new one starts a worker again."""
        for a in wen:
            self.ergebnis(a, speicher.VOLL, angehalten=True, grund=grund, zeilen=[*(z for z in self.ende_von(a) if z != grund), grund])

    def ende_von(self, a):
        try:
            return [z for z in Path(a["protokoll"]).read_bytes()[-4000:].decode(errors="replace").replace("\r", "\n").split("\n") if z.strip()]
        except (OSError, KeyError):
            return []

    def ergebnis(self, a, code, **mehr):
        datei = self.auf(a["id"] + ".auftrag.json")
        if datei.exists():
            gewartet = round(a.get("los", time.time()) - a["erstellt"] / 1000, 1)
            with contextlib.suppress(OSError):
                schreibe(a.get("ergebnis") or self.auf(a["id"] + ".ergebnis.json"), {"id": a["id"], "start": a.get("start"), "code": code, "zeilen": self.ende_von(a), "gewartet": gewartet} | mehr)
            datei.unlink(missing_ok=True)
        self.gelesen.pop(datei.name, None)
        if code == 0 and not a.get("log"):
            Path(a["protokoll"]).unlink(missing_ok=True)

    def beende(self, hart=False):
        if self.arbeiter:
            self.arbeiter.beende(hart)
        self.arbeiter, self.laeuft, self.wartet = None, [], None

    def schreibe_stand(self, warten, pause):
        kurz = lambda a: {k: a.get(k) for k in ("id", "lauf", "skript", "ordner", "los")}
        neu = {"pid": os.getpid(), "modell": self.arbeiter and self.arbeiter.art, "pause": pause, "laeuft": [kurz(a) for a in self.laeuft], "schlange": [kurz(a) for a in warten], "wartet": self.wartet, "hinweis": self.hinweis}
        if neu != self.stand:
            self.stand = neu
            schreibe(self.auf("stand.json"), neu)


# ---------- Looks side by side ----------

def look(auftrag):
    """Same result as finish.film, only several clips at once."""
    from concurrent.futures import ProcessPoolExecutor

    import finish

    a = lies(auftrag)
    try:
        with ProcessPoolExecutor(min(len(a["clips"]), 5)) as p:
            finish.film(a, p.map)
    except (finish.Fehler, ValueError, OSError, subprocess.CalledProcessError) as x:
        raise SystemExit(f"finish: {x}")


# ---------- By hand ----------

def steuere(was, ordner):
    d, s = lies(ordner / "dienst.json"), lies(ordner / "stand.json") or {}
    if not d:
        return "No background process is running"
    if was in ("pause", "stopp"):
        (ordner / was).touch()
        return "Paused, continue with: dienst.py weiter" if was == "pause" else "Stopping. Finished work stays"
    if was == "weiter":
        (ordner / "pause").unlink(missing_ok=True)
        return "Resumed"
    zeile = lambda a: f"{a['skript']} {a['lauf'] or a['id']}"
    return "\n".join([f"Model: {s.get('modell') or 'none loaded'}" + (", paused" if s.get("pause") else ""),
                      *([("waiting, already computing: " if s.get("laeuft") else "waiting for ") + s["wartet"]] if s.get("wartet") else []),
                      *([f"NOTE {s['hinweis']}"] if s.get("hinweis") else []),
                      *(f"running for {time.time() - a['los']:.0f} s: {zeile(a)}" for a in s.get("laeuft", [])), *(f"waiting: {zeile(a)}" for a in s.get("schlange", []))])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("was", nargs="?", help="job folder, or stand, pause, weiter, stopp")
    a.add_argument("ordner", nargs="?", type=Path, default=WURZEL / "ausgabe/video.lock.schlange")
    a.add_argument("--leerlauf", type=float, default=0, help="seconds to stay loaded without a job")
    a.add_argument("--look", help=argparse.SUPPRESS)
    a.add_argument("--arbeiter", choices=list(SKRIPTE), help=argparse.SUPPRESS)
    a = a.parse_args()
    if a.arbeiter:
        return arbeiter(a.arbeiter)
    if a.look:
        return look(a.look)
    if a.was in ("stand", "pause", "weiter", "stopp"):
        return print(steuere(a.was, a.ordner))
    if not a.was:
        raise SystemExit("Job folder is missing")
    ordner = Path(a.was)
    ordner.mkdir(parents=True, exist_ok=True)
    riegel = open(ordner / "dienst.riegel", "w")
    for rest in range(200, -1, -1):  # a predecessor that is just ending may finish
        try:
            fcntl.flock(riegel, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if not rest:
                raise SystemExit("A background process is already running here")
            time.sleep(0.1)
    Verteiler(ordner, a.leerlauf).laufe()


if __name__ == "__main__":
    main()
