"""Memory: what stays in the machine, what is re-read while computing, who may load at all? One place for all stages and machine sizes.

Before every load comes belege(), with what is really added. Only one process ever computes, even if whoever started it ended long ago:
five orphaned model processes once sat in memory at the same time (134 of 48 GB), swap filled up, macOS crashed.

Measured on M4 Pro, 48 GB, 49 frames 768x512: everything in memory 38.7 GB peak, 84 s. Re-reading 15.9 GB, 78 s, picture equivalent.
REGIE_RECHNER_GB=16 computes as if the machine had only that much. REGIE_NACHLESEN=0 or 1 forces one side.
REGIE_MODELLE=aus or a file modelle/.aus forbids all loading, tests must never load.
"""

import contextlib
import ctypes
import fcntl
import gc
import os
import re
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

AUS = Path(__file__).resolve().parent.parent / "modelle/.aus"
RIEGEL = os.environ.get("REGIE_RIEGEL") or f"/tmp/regie-modell-{os.getuid()}.riegel"
GEDULD = 5  # this many seconds of critical memory pressure in a row, then the emergency brake applies
WARTEN = 120  # this many seconds for another model process, after that rather report than stand still
RESERVE = 2  # GB that stay free while decoding
MINDESTENS = 6  # GB that decoding always gets
VOLL = 75  # exit code on lack of space and emergency brake: the next job would fail the same way, whoever distributes the jobs stops
_riegel, _anfang, _kritisch = None, 0.0, None
gewartet = 0.0  # seconds this process waited for a lock or for space, not computing time


class KeinPlatz(SystemExit):
    def __init__(self, text):
        super().__init__(text)
        self.code = VOLL
        print(text, file=sys.stderr, flush=True)


def wartet_auf(halter):
    """dienst.py hooks in here. halter: "name, PID", None means carry on."""


def weiche():
    """Lets go of other own models that nobody is using. kette.py and dienst.py hook in here."""


def gesamt():
    """Memory in GB."""
    fest = os.environ.get("REGIE_RECHNER_GB")
    return float(fest) if fest else os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30


def _sysctl(name, art=ctypes.c_int):
    """Without a subprocess: under memory pressure macOS starts none. None outside macOS."""
    if sys.platform != "darwin":
        return None
    wert = art()
    n = ctypes.c_size_t(ctypes.sizeof(wert))
    return wert if ctypes.CDLL(None).sysctlbyname(name, ctypes.byref(wert), ctypes.byref(n), None, 0) == 0 else None


class _Auslagerung(ctypes.Structure):
    _fields_ = [("ganz", ctypes.c_uint64), ("frei", ctypes.c_uint64), ("belegt", ctypes.c_uint64), ("seite", ctypes.c_uint32), ("geheim", ctypes.c_bool)]


def verfuegbar():
    """GB that macOS can hand out without swapping: free, file-backed and purgeable pages, else None.
    kern.memorystatus_level is no good for this, it counts memory held by other programs."""
    seiten = [_sysctl(n, ctypes.c_uint64) for n in (b"vm.page_free_count", b"vm.page_pageable_external_count", b"vm.page_purgeable_count")]
    return None if any(s is None for s in seiten) else min(gesamt(), sum(s.value for s in seiten) * os.sysconf("SC_PAGE_SIZE") / 2**30)


def druck():
    """Memory pressure of the Mac: 1 normal, 2 raised, 4 critical."""
    w = _sysctl(b"kern.memorystatus_vm_pressure_level")
    return 1 if w is None else w.value


def hergebbar():
    """verfuegbar() and, as long as there is no memory pressure, a tenth of the machine: that much macOS compresses from idle programs without swapping."""
    platz = verfuegbar()
    return None if platz is None else platz + (gesamt() * 0.1 if druck() < 2 else 0)


def rat():
    """What to close, with the largest open programs."""
    summe = {}
    with contextlib.suppress(OSError, subprocess.SubprocessError, ValueError):
        for z in subprocess.run(["ps", "-axo", "pid=,rss=,comm="], capture_output=True, text=True, timeout=5).stdout.splitlines():
            pid, kb, wer = z.split(None, 2)
            m = re.search(r"/([^/]+)\.app/", wer)
            name = "Safari" if "WebKit.WebContent" in wer else m[1] if m else None if wer.startswith(("/System/", "/usr/")) else Path(wer).name
            if name and int(pid) != os.getpid():
                summe[name] = summe.get(name, 0) + int(kb) / 2**20
    gross = [f"{n} ({gb:.0f} GB)" for n, gb in sorted(summe.items(), key=lambda x: -x[1])[:3] if gb >= 1]
    return "Close other programs" + (f", using the most: {', '.join(gross)}" if gross else "")


def ausgelagert():
    w = _sysctl(b"vm.swapusage", _Auslagerung)
    return 0.0 if w is None else w.belegt / 2**30


def verboten():
    """Why no model may load right now, else None. Tests once loaded the real model, several times at once."""
    if os.environ.get("REGIE_MODELLE") == "aus":
        return "models are disabled (REGIE_MODELLE=aus)"
    if AUS.exists():
        return f"models are disabled, enable again with: rm {AUS}"
    haupt = getattr(getattr(sys.modules.get("__main__"), "__spec__", None), "name", "") or ""
    if "REGIE_ERSATZ" in os.environ or "NODE_TEST_CONTEXT" in os.environ or haupt.startswith("unittest"):
        return "tests do not load real models"
    return None


def uhr():
    """For measuring compute time: stands still while this process waits."""
    return time.time() - gewartet


def _warte():
    global gewartet
    time.sleep(1)
    gewartet += 1  # counted instead of timed: a pause of the process does not belong to it


def _nimm_riegel(wofuer):
    global _riegel
    griff, halter = os.fdopen(os.open(RIEGEL, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600), "r+"), None
    for rest in range(WARTEN, -1, -1):
        try:
            fcntl.flock(griff, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            griff.seek(0)
            wer = griff.read().strip() or "another process"
            if wer != halter:
                halter = wer
                print(f"{wofuer} is waiting, already computing: {halter}", flush=True)
                wartet_auf(halter)
            if not rest:
                griff.close()
                wartet_auf(None)
                raise KeinPlatz(f"{wofuer} waited {WARTEN} s, still computing: {halter}. Wait or end that process") from None
            _warte()
    if halter:
        wartet_auf(None)
    griff.seek(0)
    griff.truncate()
    griff.write(f"{wofuer}, PID {os.getpid()}\n")
    griff.flush()
    _riegel = griff
    neu_ansetzen()
    threading.Thread(target=_wache, daemon=True).start()


def belege(gb, wofuer, *weichen):
    """Before every load. gb: what is added now, not what is already there. Waits until no other process holds a model any more (held until process end) and checks the room."""
    if grund := verboten():
        raise SystemExit(f"{wofuer}: {grund}")
    if _riegel is None:
        _nimm_riegel(wofuer)
    if os.environ.get("REGIE_SPEICHER_EGAL") != "1":
        brauche(gb, wofuer, *weichen)


def brauche(gb, wofuer, *weichen):
    """The room alone, without the lock. If it is missing, own things go first: the other models, then what is in weichen. Only if that is not enough either, it is KeinPlatz."""
    def fehlt():
        if mx := sys.modules.get("mlx.core"):
            mx.clear_cache()  # otherwise own memory, released long ago, counts as occupied
        if (weg := ausgelagert()) > gesamt() / 2:
            return f"does not load, {weg:.0f} GB are already swapped out to disk"
        platz = hergebbar()
        return None if platz is None or platz >= gb else f"needs about {gb:.0f} GB, {verfuegbar():.0f} GB are free"

    for los in (weiche, *weichen):
        if not fehlt():
            return
        los()
        gc.collect()
    for rest in range(30, -1, -1):  # a model that has just ended gives back its memory only bit by bit
        if not (grund := fehlt()):
            return
        if rest:
            _warte()
    raise KeinPlatz(f"{wofuer} {grund}. {rat()}")


def zu_eng(druck, mehr, seit):
    """Pull the emergency brake? druck: 4 is critical. mehr: GB swapped out since loading. seit: seconds of critical pressure in a row."""
    return (druck >= 4 and seit >= GEDULD) or mehr > gesamt() * 0.35


def neu_ansetzen():
    """On loading and after a pause: what other programs have swapped out up to here is not on our account."""
    global _anfang, _kritisch
    _anfang, _kritisch = ausgelagert(), None


def nachkommen(pid):
    """Child processes including their children. Asked without a subprocess, see _sysctl."""
    puffer = (ctypes.c_int * 512)()
    if sys.platform == "darwin":
        ctypes.CDLL(None).proc_listchildpids(pid, puffer, ctypes.sizeof(puffer))
    kinder = [p for p in puffer if p > 0]
    return kinder + [n for k in kinder for n in nachkommen(k)]


def _wache():
    global _kritisch
    spaet = False
    while True:
        los = time.monotonic()
        time.sleep(1)
        spaet = not spaet and time.monotonic() - los > 3
        if spaet:  # was suspended: one round of time for neu_ansetzen(). Only one, because a choking machine is late too
            continue
        d = druck()
        _kritisch = (_kritisch or time.monotonic()) if d >= 4 else None
        if zu_eng(d, ausgelagert() - _anfang, time.monotonic() - _kritisch if _kritisch else 0):
            try:
                os.write(2, "Emergency brake: memory is full, the computation was ended so that the machine does not crash\n".encode())
                for p in nachkommen(os.getpid()):  # a helper in a child process can hold a model itself
                    with contextlib.suppress(OSError):
                        os.kill(p, signal.SIGKILL)
            finally:
                os._exit(VOLL)


def nachlesen():
    """Read blocks of the video model from disk while computing instead of holding all. Up to 64 GB the default: else video and refinement model do not fit side by side."""
    fest = os.environ.get("REGIE_NACHLESEN")
    return fest == "1" if fest else gesamt() < 64


def dekodieren(belegt=0.0, frei=None):
    """Budget in GB for decoding. Below it splits in time, the frames stay equally good. belegt: what this process already holds. frei: what the machine still gives now."""
    g = gesamt()
    budget = (g * 0.72 if g >= 32 else g - 6) - belegt
    return max(MINDESTENS, int(budget if frei is None else min(budget, frei - RESERVE)))


def texte_kodieren(pipe, auftraege):
    """First all texts through Gemma, then all through the connector: never both in memory at once.

    auftraege: list (head, pieces). Returns per text (prompt, ranges, values), as Kern._text stores it.
    """
    import mlx.core as mx
    from ltx_core_mlx.conditioning.prompt_relay import map_token_ranges
    from ltx_core_mlx.utils.memory import aggressive_cleanup

    teil, laenge = pipe.prompt_encoder, int(os.environ.get("LTX2_GEMMA_MAX_LENGTH", "1024"))
    fertig = []
    for ab in range(0, len(auftraege), 6):  # intermediate state per text about 0.4 GB
        teil._text_encoder, teil._feature_extractor = None, False  # False: counts as loaded
        teil.load()
        stand = []
        for kopf, stuecke in auftraege[ab : ab + 6]:
            prompt, bereiche = map_token_ranges(teil._text_encoder._tokenizer, kopf, stuecke, laenge) if stuecke else (kopf, [])
            schichten, maske = teil._text_encoder.encode_all_layers(prompt, max_length=laenge)
            schichten = [s.astype(mx.bfloat16) for s in schichten] if isinstance(schichten, (list, tuple)) else schichten.astype(mx.bfloat16)
            mx.eval(schichten, maske)
            stand.append((prompt, bereiche, schichten, maske))
        teil._text_encoder, teil._feature_extractor = False, None
        aggressive_cleanup()
        teil.load()
        while stand:
            prompt, bereiche, schichten, maske = stand.pop(0)
            werte = teil._feature_extractor(schichten, attention_mask=maske)
            mx.eval(*werte)
            fertig.append((prompt, bereiche, werte))
            del schichten
        teil.free()
    return fertig
