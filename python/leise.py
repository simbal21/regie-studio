"""How loud, how warm, how much power? Reads power mode, fan speed, total power and thermalState, without admin rights and without a prompt. Never changes anything.

Usage:
  leise.py                                 prints one line, measures for 30 s
  leise.py --mitschrift <file> --alle 5    appends JSON lines until it is stopped

Fan speed and power come from the SMC, a private interface. What cannot be read is called "unknown", never 0. 0 rpm means: the fan really is off.
For quietness the fan speed counts. thermalState comes too late: even at thermal pressure "heavy" macOS still says "fair", only at "trapping" "serious" (table in Foundation, macOS 27.2).
"""

import argparse
import contextlib
import ctypes as c
import functools
import json
import math
import os
import re
import signal
import struct
import subprocess
import sys
import threading
import time

UNBEKANNT = "unknown"
MODI = {0: "Automatic", 1: "Low Power", 2: "High Power"}  # powermode according to Apple's pmset.m
ZUSTAENDE = ("nominal", "fair", "serious", "critical")
GRENZE = int(os.environ.get("REGIE_LEISE_UMIN") or 2000)  # rpm, below this the fan counts as quiet
GEDULD = 300  # seconds the service waits at most for quiet between two jobs
FENSTER = 30  # seconds, below this the average power says nothing: it jumps to a multiple even when idle
ALLE = 5


class Info(c.Structure):
    _fields_ = [("groesse", c.c_uint32), ("art", c.c_uint32), ("attr", c.c_uint8)]


class Daten(c.Structure):
    _fields_ = [("key", c.c_uint32), ("vers", c.c_uint8 * 6), ("plimit", c.c_uint8 * 16), ("info", Info), ("result", c.c_uint8), ("status", c.c_uint8), ("data8", c.c_uint8), ("data32", c.c_uint32), ("bytes", c.c_uint8 * 32)]


class Smc:
    """Read only: 9 asks for type and size of a value, 5 reads it."""

    def __init__(self):
        self.io, lib, self.v = c.CDLL("/System/Library/Frameworks/IOKit.framework/IOKit"), c.CDLL(None), c.c_uint()
        for name, art, arten in (("IOServiceMatching", c.c_void_p, [c.c_char_p]), ("IOServiceGetMatchingService", c.c_uint, [c.c_uint, c.c_void_p]), ("IOServiceOpen", c.c_int, [c.c_uint, c.c_uint, c.c_uint, c.POINTER(c.c_uint)]),
                                 ("IOConnectCallStructMethod", c.c_int, [c.c_uint, c.c_uint, c.c_void_p, c.c_size_t, c.c_void_p, c.POINTER(c.c_size_t)])):
            f = getattr(self.io, name)
            f.restype, f.argtypes = art, arten
        dienst = self.io.IOServiceGetMatchingService(0, self.io.IOServiceMatching(b"AppleSMC"))
        if self.io.IOServiceOpen(dienst, c.c_uint(lib.mach_task_self()).value, 0, c.byref(self.v)):
            raise OSError("SMC not readable")

    def ruf(self, name, was, groesse=0):
        d, a, n = Daten(key=struct.unpack(">I", name.encode())[0], data8=was), Daten(), c.c_size_t(c.sizeof(Daten))
        d.info.groesse = groesse
        if self.io.IOConnectCallStructMethod(self.v, 2, c.byref(d), c.sizeof(d), c.byref(a), c.byref(n)) or a.result:
            raise KeyError(name)
        return a

    def __call__(self, name):
        """None if this Mac does not have the value."""
        try:
            info = self.ruf(name, 9).info
            roh = bytes(self.ruf(name, 5, info.groesse).bytes[: info.groesse])
        except KeyError:
            return None
        art = struct.pack(">I", info.art)
        w = struct.unpack("<f", roh)[0] if art == b"flt " else int.from_bytes(roh, "big") if art.startswith(b"ui") else None
        return w if w is not None and math.isfinite(w) else None


_smc = functools.cache(Smc)


def luefter():
    """rpm per fan, empty on a Mac without one."""
    n = _smc()("FNum")
    return None if n is None else [UNBEKANNT if (w := _smc()(f"F{i}Ac")) is None else round(w) for i in range(n)]


def leistung():
    """Watts of the whole machine at this moment."""
    w = _smc()("PSTR")
    return round(w, 1) if w and w > 0 else None


@functools.cache
def _objc():
    c.CDLL("/System/Library/Frameworks/Foundation.framework/Foundation")
    o = c.CDLL("/usr/lib/libobjc.A.dylib")
    for f in (o.objc_getClass, o.sel_registerName):
        f.restype, f.argtypes = c.c_void_p, [c.c_char_p]
    return o, lambda art, wer, was: c.CFUNCTYPE(art, c.c_void_p, c.c_void_p)(("objc_msgSend", o))(wer, o.sel_registerName(was))


def thermal():
    """ProcessInfo.thermalState, updates even without a run loop."""
    o, frag = _objc()
    return dict(enumerate(ZUSTAENDE)).get(frag(c.c_long, frag(c.c_void_p, o.objc_getClass(b"NSProcessInfo"), b"processInfo"), b"thermalState"))


def versuche(f):
    try:
        w = f()
    except Exception:  # private interfaces: what is missing shows up differently depending on macOS
        return UNBEKANNT
    return UNBEKANNT if w is None else w


def lies():
    """The moment, about 0.5 ms."""
    return {"umin": versuche(luefter), "watt": versuche(leistung), "thermal": versuche(thermal)}


def strom():
    """The set power mode per source and the one currently in effect."""
    def frag(*was):
        with contextlib.suppress(OSError, subprocess.SubprocessError):
            return subprocess.run(["/usr/bin/pmset", "-g", *was], capture_output=True, text=True, timeout=5).stdout
        return ""

    modus = lambda text: int(m[1]) if (m := re.search(r"\s(?:low)?powermode\s+(\d+)", text)) else UNBEKANNT
    teile, quelle = re.split(r"^(Battery|AC) Power:$", frag("custom"), flags=re.M), re.search(r"'(Battery|AC) Power'", frag("batt"))
    fest = {n: modus(t) for n, t in zip(teile[1::2], teile[2::2])}
    return {"jetzt": modus(frag()), "quelle": {"AC": "netzteil", "Battery": "akku"}[quelle[1]] if quelle else UNBEKANNT, "netzteil": fest.get("AC", UNBEKANNT), "akku": fest.get("Battery", UNBEKANNT)}


def lautester(w):
    return max((u for u in w["umin"] if u != UNBEKANNT), default=UNBEKANNT) if isinstance(w["umin"], list) else UNBEKANNT


def zu_laut(w):
    """What to wait for before the next job, else None. Unknown values never hold it up."""
    if w["thermal"] in ZUSTAENDE[2:]:
        return f"cooling down (thermalState {w['thermal']})"
    u = lautester(w)
    return None if u == UNBEKANNT or u < GRENZE else f"a quiet fan ({u} rpm, limit {GRENZE})"


def zusammen(werte):
    """Mean and maximum from pairs (time, lies()), with two fans the faster one counts."""
    def eins(zahlen, reicht=True):
        z = [x for x in zahlen if x != UNBEKANNT]
        return {"mittel": round(sum(z) / len(z), 1) if z and reicht else UNBEKANNT, "hoechst": max(z, default=UNBEKANNT)}

    zustand = [ZUSTAENDE.index(w["thermal"]) for _, w in werte if w["thermal"] != UNBEKANNT]
    return {"umin": eins(lautester(w) for _, w in werte), "watt": eins((w["watt"] for _, w in werte), werte and werte[-1][0] - werte[0][0] >= FENSTER),
            "thermal": ZUSTAENDE[max(zustand)] if zustand else UNBEKANNT, "proben": len(werte)}


class Ohr(threading.Thread):
    """Reads alongside while computing. An error here must never stop a job."""

    def __init__(self, alle=ALLE):
        super().__init__(daemon=True)
        self.alle, self.werte = alle, []

    def nimm(self):
        self.werte.append((time.monotonic(), lies()))

    def run(self):
        while True:
            with contextlib.suppress(Exception):
                self.nimm()
            time.sleep(self.alle)

    def seit(self, ab=0):
        """Summed up what there was since reading number ab, plus a fresh one: so even a short stage has a value. None on an error."""
        with contextlib.suppress(Exception):
            self.nimm()
            return zusammen(self.werte[ab:])


def zeile(s, werte):
    w, z = werte[-1][1], zusammen(werte)["watt"]
    modus = lambda m: m if m == UNBEKANNT else MODI.get(m, f"{UNBEKANNT} ({m})")
    andere = {"akku": f"on battery, on power adapter: {modus(s['netzteil'])}", "netzteil": f"on power adapter, on battery: {modus(s['akku'])}"}.get(s["quelle"])
    drehzahl = "fan unknown" if w["umin"] == UNBEKANNT else "fan " + " and ".join(map(str, w["umin"])) + " rpm" if w["umin"] else "no fan"
    watt = "power unknown" if UNBEKANNT in z.values() else f"{z['mittel']} W on average over {werte[-1][0] - werte[0][0]:.0f} s, at most {z['hoechst']}"
    return " · ".join([f"power mode {modus(s['jetzt'])}" + (f" ({andere})" if andere else ""), drehzahl, watt, f"thermalState {w['thermal']}"])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--mitschrift", metavar="FILE", help="append JSON lines until stopped")
    a.add_argument("--alle", type=float, default=ALLE, help="seconds between two lines, at least 1")
    a = (p := a).parse_args()
    if a.alle < 1:
        p.error("--alle: at least 1")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    ohr = Ohr(1)  # the power jumps, so read more often than write
    ohr.start()
    with contextlib.suppress(KeyboardInterrupt):
        if not a.mitschrift:
            time.sleep(FENSTER + 1)
            ohr.nimm()
            return print(zeile(strom(), ohr.werte))
        with open(a.mitschrift, "a") as d:
            while True:
                time.sleep(a.alle)
                ohr.nimm()  # after Ctrl-Z and fg all the others are too old
                while ohr.werte[0][0] < time.monotonic() - max(FENSTER, a.alle) - 2:
                    ohr.werte.pop(0)
                s, w, z = strom(), ohr.werte[-1][1], zusammen(ohr.werte)["watt"]
                print(json.dumps({"zeit": time.strftime("%Y-%m-%dT%H:%M:%S"), "strommodus": s["jetzt"], "quelle": s["quelle"], "umin": w["umin"], "watt": z["mittel"], "watt_hoechst": z["hoechst"], "thermal": w["thermal"]}), file=d, flush=True)


if __name__ == "__main__":
    main()
