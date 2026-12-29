"""Lens and film: what glass and film stock do with light. On the GPU, a few milliseconds per frame, no model.

Measures first, adds only what is missing: generated video reaches only 150 to 185 of 255 in brightness, filmed material 240 to 255 (echtheit.py). Motion
and depth blur it already brings along, they are not added again. Flares and glow come from the light in the picture itself: if someone steps
in front of the lamp, they are gone. finish.py calls Stufe(...), meaning of the words: skills/regie/references/looks.md
"""

import mlx.core as mx
import numpy as np

LUMA = mx.array([0.2126, 0.7152, 0.0722])
# schein: soft scattered light, reflex: lens flares, streif: horizontal light streak, saum: colour fringe at the edge (share of the width), woelbung: barrel > 0, rand: light falloff, weich: blur at the edge
LINSEN = {
    "neutral": dict(schein=0.5, reflex=0.25, streif=0.0, saum=0.0005, woelbung=0.012, rand=0.16, weich=0.35),
    "klassisch": dict(schein=1.3, reflex=0.5, streif=0.0, saum=0.0014, woelbung=0.02, rand=0.32, weich=1.0),
    "anamorph": dict(schein=0.7, reflex=0.35, streif=0.45, saum=0.0011, woelbung=0.03, rand=0.24, weich=0.7),
    "sauber": dict(schein=0.0, reflex=0.0, streif=0.0, saum=0.0, woelbung=0.0, rand=0.0, weich=0.0),
}
# korn: strength, fein: grain size in pixels at 1152 width, hof: reddish halo in the material, wackeln: picture weave in per mille of the width, schatten: noise more in the darks (sensor) instead of the midtones (film)
FILME = {
    "digital": dict(korn=0.45, fein=1.0, hof=0.15, wackeln=0.0, schatten=1.0),
    "35mm": dict(korn=0.9, fein=1.3, hof=1.0, wackeln=0.15, schatten=0.2),
    "16mm": dict(korn=2.2, fein=1.9, hof=1.5, wackeln=0.5, schatten=0.1),
    "super8": dict(korn=3.6, fein=2.8, hof=2.0, wackeln=1.4, schatten=0.0),
}
WEISS, SCHWARZ = 0.95, 0.02  # target for 99.5 and 0.5 percent, from filmed material

PUNKT = """
template <typename T> inline float3 nimm(T a, int b, int h, int x, int y) { int i = 3 * (clamp(y, 0, h - 1) * b + clamp(x, 0, b - 1)); return float3(a[i], a[i + 1], a[i + 2]); }
template <typename T> inline float3 glatt(T a, int b, int h, float2 u) { float2 p = u * float2(b, h) - 0.5, f = fract(p); int2 i = int2(floor(p)); return mix(mix(nimm(a, b, h, i.x, i.y), nimm(a, b, h, i.x + 1, i.y), f.x), mix(nimm(a, b, h, i.x, i.y + 1), nimm(a, b, h, i.x + 1, i.y + 1), f.x), f.y); }
inline float4 cr(float t) { return float4(t * (-0.5 + t * (1.0 - 0.5 * t)), 1.0 + t * t * (-2.5 + 1.5 * t), t * (0.5 + t * (2.0 - 1.5 * t)), t * t * (-0.5 + 0.5 * t)); }
template <typename T> inline float3 scharf(T a, int b, int h, float2 u) { float2 p = u * float2(b, h) - 0.5, f = fract(p); int2 i = int2(floor(p)); float4 wx = cr(f.x), wy = cr(f.y); float3 s = 0, lo = 1e9, hi = 0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { float3 q = nimm(a, b, h, i.x + x - 1, i.y + y - 1); s += q * wx[x] * wy[y]; if (x % 3 && y % 3) { lo = min(lo, q); hi = max(hi, q); } }
  return clamp(s, lo, hi); }
"""
# glow at a quarter of the size: scattered light from coarse levels, lens flares as images of the lights mirrored at the centre and smeared into discs
SCHEIN = mx.fast.metal_kernel(name="schein", input_names=["e2", "e3", "e4", "e5", "e6", "strich", "schmutz", "p"], output_names=["aus"], header=PUNKT, source="""
int b = e2_shape[1], h = e2_shape[0]; uint2 g = thread_position_in_grid.xy; float2 u = (float2(g) + 0.5) / float2(b, h), m = u - 0.5; float a = float(b) / h;
float3 hof = 0.6 * glatt(e2, b, h, u) + 0.4 * glatt(e3, e3_shape[1], e3_shape[0], u);
float3 weit = 0.10 * glatt(e3, e3_shape[1], e3_shape[0], u) + 0.09 * glatt(e4, e4_shape[1], e4_shape[0], u) + 0.08 * glatt(e5, e5_shape[1], e5_shape[0], u) + 0.09 * glatt(e6, e6_shape[1], e6_shape[0], u);
float3 s = weit * p[0] * (0.7 + 0.6 * schmutz[g.y * b + g.x]) + hof * float3(1.0, 0.30, 0.08) * 0.16 * p[1];
if (p[2] > 0) {
  const float lage[6] = {-0.38, -0.72, -1.25, -1.9, 0.42, 0.7}, gross[6] = {0.012, 0.03, 0.018, 0.055, 0.02, 0.009}, kraft[6] = {1.0, 0.42, 0.8, 0.2, 0.5, 1.0};
  const float3 ton[6] = {float3(0.5, 0.9, 1.0), float3(1.0, 0.72, 0.4), float3(0.55, 1.0, 0.66), float3(0.85, 0.5, 1.0), float3(1.0, 0.8, 0.55), float3(0.6, 0.75, 1.0)};
  for (int k = 0; k < 6; k++) { float3 f = 0;
    for (int i = 0; i < 18; i++) { float w = 2.39996 * i, r = sqrt((i + 0.5) / 18.0) * gross[k] / abs(lage[k]); float2 q = 0.5 + m / lage[k] + r * float2(cos(w), sin(w) * a); if (all(q > 0) && all(q < 1)) f += glatt(e3, e3_shape[1], e3_shape[0], q); }
    s += f / 18.0 * ton[k] * kraft[k] * 0.05 * p[2]; } }
if (p[3] > 0) s += glatt(strich, strich_shape[1], strich_shape[0], u) * float3(0.25, 0.55, 1.0) * 0.5 * p[3];
int i = 3 * (g.y * b + g.x); aus[i] = s.x; aus[i + 1] = s.y; aus[i + 2] = s.z;
""")
# glass and material: distortion, colour fringe and edge blur, plus glow, light falloff, soft shoulder, colour table, grain
BILD = mx.fast.metal_kernel(name="bild", input_names=["ein", "schein", "tafel", "rausch", "p"], output_names=["aus"], header=PUNKT, source="""
int b = ein_shape[1], h = ein_shape[0], n = tafel_shape[0], rb = rausch_shape[1], rh = rausch_shape[0]; uint2 g = thread_position_in_grid.xy; float2 u = (float2(g) + 0.5) / float2(b, h), m = u - 0.5; float a = float(b) / h;
float2 q = float2(m.x, m.y / a); float r2 = dot(q, q) / (0.25 + 0.25 / (a * a)); // 0 Mitte, 1 Ecke
float2 v = 0.5 + m * (1.0 + p[0] * (r2 - 1.0)) + float2(p[6], p[7]); float2 saum = m * r2 * p[1] * 2.0;
float3 x = float3(scharf(ein, b, h, v + saum).x, scharf(ein, b, h, v).y, scharf(ein, b, h, v - saum).z);
float w = p[3] * smoothstep(0.35, 1.1, r2) * b / 1152.0; if (w > 0.05) { float3 s = 0; for (int i = 0; i < 8; i++) { float k = 0.785398 * i; s += glatt(ein, b, h, v + 1.3 * w * float2(cos(k) / b, sin(k) / h)); } x = mix(x, s / 8.0, min(1.0, w)); }
x = (x + glatt(schein, schein_shape[1], schein_shape[0], u)) * (1.0 - p[2] * 0.75 * smoothstep(0.12, 1.25, r2));
{ float3 t = max(x - 0.75, 0.0) / 0.25; x = mix(x, min(x, 0.75) + 0.25 * t / pow(1.0 + pow(t, 5.0), 0.2), p[10]); } // shoulder: skin and sky roll off softly towards white
x = pow(clamp(x, 0.0, 1.0), 1.0 / 2.2);
float3 t = x * (n - 1); int3 i0 = min(int3(t), n - 2); float3 f = t - float3(i0), c = 0;
for (int k = 0; k < 8; k++) { int3 e = int3(k & 1, (k >> 1) & 1, k >> 2); float3 z = select(1.0 - f, f, bool3(e)); int j = 3 * (((i0.z + e.z) * n + i0.y + e.y) * n + i0.x + e.x); c += z.x * z.y * z.z * float3(tafel[j], tafel[j + 1], tafel[j + 2]); }
float y = dot(c, float3(0.2126, 0.7152, 0.0722)), dichte = mix(0.35 + 0.65 * 4.0 * y * (1.0 - y), 1.25 - 0.95 * sqrt(max(y, 0.0)), p[5]); int j = 3 * (((g.y + int(p[9])) % rh) * rb + (g.x + int(p[8])) % rb);
float3 k = float3(rausch[j], rausch[j + 1], rausch[j + 2]); c += p[4] * dichte * mix(float3(k.x), k, 0.25); // grain, mostly in brightness
int o = 3 * (g.y * b + g.x); for (int z = 0; z < 3; z++) aus[o + z] = uchar(clamp(c[z] * 255.0 + 0.5, 0.0, 255.0));
""")


def halb(x):
    """Half size by averaging, the edge is repeated."""
    h, b = x.shape[:2]
    x = mx.pad(x, ((0, h % 2), (0, b % 2), (0, 0)), mode="edge")
    return 0.25 * (x[::2, ::2] + x[1::2, ::2] + x[::2, 1::2] + x[1::2, 1::2])


def weich(x, kern=(1, 4, 6, 4, 1)):
    k = mx.array(kern, mx.float32) / sum(kern)
    r = len(kern) // 2
    for achse in (0, 1):
        q = mx.pad(x, [(r, r) if a == achse else (0, 0) for a in range(3)], mode="edge")
        n = x.shape[achse]
        x = sum(k[i] * (q[i : i + n] if achse == 0 else q[:, i : i + n]) for i in range(len(kern)))
    return x


def gross(x, h, b):
    """Stretch to (h, w), linear between the points."""
    for achse, n in ((0, h), (1, b)):
        p = mx.clip((mx.arange(n) + 0.5) * x.shape[achse] / n - 0.5, 0, x.shape[achse] - 1)
        i = p.astype(mx.int32)
        f = (p - i).reshape([-1 if a == achse else 1 for a in range(x.ndim)])
        x = mx.take(x, i, achse) * (1 - f) + mx.take(x, mx.minimum(i + 1, x.shape[achse] - 1), achse) * f
    return x


def glatt(a, z, x):
    t = mx.clip((x - a) / (z - a), 0, 1)
    return t * t * (3 - 2 * t)


def tonwerte(proben, staerke=1.0):
    """(black, white, gamma) from small frames of a clip. Pulls the ends to where filmed material has them, by at most 0.7 stops. A shot without bright light stays muted."""
    y = np.concatenate([((p.astype(np.float32) / 255 if p.dtype == np.uint8 else p) @ np.array([0.2126, 0.7152, 0.0722], np.float32)).reshape(-1) for p in proben])
    s, mitte, w = np.percentile(y, [0.5, 50, 99.5])
    staerke *= float(np.clip((w - s - 0.1) / 0.25, 0, 1))  # a fade or a smooth area has no tonal values that could be stretched
    weiss = min(1.0, max(w / WEISS, 0.76 if w > 0.5 else 0.8)) if w < WEISS else 1.0
    schwarz = float(np.clip((s - SCHWARZ * weiss) / (1 - SCHWARZ), 0, 0.09))
    schwarz, weiss = schwarz * staerke, 1 - (1 - weiss) * staerke
    neu = np.clip((mitte - schwarz) / (weiss - schwarz), 0.01, 0.99)
    gamma = float(np.clip(np.log(min(0.9, mitte * (1 + 0.3 * (1 - weiss)))) / np.log(neu), 0.85, 1.3)) if mitte > 0.02 else 1.0  # the middle stays where it was, a little brighter in flat clips
    return float(schwarz), float(weiss), 1 - (1 - gamma) * staerke


class Stufe:
    """One clip. tafel (n, n, n, 3) with blue first, ton from tonwerte(), werte: lens and film, plus halation, bloom, korn, rand as factors."""

    def __init__(self, b, h, tafel, linse="neutral", film="digital", ton=(0.0, 1.0, 1.0), korn=1.0, hof=1.0, schein=1.0, rand=1.0, staerke=1.0, seed=1):
        self.l, self.f, self.ton, self.b, self.h, self.staerke = LINSEN[linse], FILME[film], ton, b, h, min(1.0, staerke)
        self.korn, self.hof, self.schein, self.rand = korn, hof, schein, rand
        self.tafel = mx.array(np.asarray(tafel, np.float32))
        self.zufall = np.random.default_rng([seed, 7])
        g = max(1.0, self.f["fein"] * b / 1152)  # grain larger than one pixel: draw it coarse and stretch
        z = mx.random.normal((round(h * 1.25 / g), round(b * 1.25 / g), 3), key=mx.random.key(seed))
        z = gross(z, round(h * 1.25), round(b * 1.25)) if g > 1.05 else z
        self.rausch = (z - z.mean()) / z.std()
        flecken = sum(gross(mx.random.normal((3 * 2**k, 5 * 2**k, 1), key=mx.random.key(seed + k)), -(-h // 4), -(-b // 4)) / 1.5**k for k in range(5))
        self.schmutz = glatt(-1.0, 2.2, flecken / flecken.std())[..., 0]  # fingerprint and dust: visible only in the scattered light
        mx.eval(self.rausch, self.schmutz)

    def __call__(self, bild, farbe=None):
        """uint8 or 0..1 (h, w, 3) -> uint8. farbe: (3x3, 3) colour matching before."""
        x = mx.array(bild)
        x = x.astype(mx.float32) / 255 if x.dtype == mx.uint8 else x
        if farbe is not None:
            x = x @ mx.array(farbe[0].astype(np.float32)).T + mx.array(farbe[1].astype(np.float32))
        s, w, gamma = self.ton
        x = mx.clip((x - s) / (w - s), 0, 1) ** (gamma * 2.2)  # from here on light instead of numbers
        l = self.l
        k2 = halb(halb(x))
        y2 = k2 @ LUMA
        umgebung = weich(halb(halb(halb(k2))))
        um = umgebung @ LUMA
        # Small bright spots are lamps and glints: their true light is far above white. A bright sky is large and stays as it is
        spitze = k2.max(-1)
        farbig = (spitze - k2.min(-1)) / mx.maximum(spitze, 1e-3)  # skin is bright, but never as white as the core of a lamp
        lampe = glatt(0.6, 0.95, y2) * glatt(2.0, 7.0, y2 / (gross(um[..., None], *y2.shape)[..., 0] + 0.03)) * (1 - glatt(0.3, 0.5, farbig))
        e = k2 * (lampe * 9 + 0.35 * glatt(0.75, 1.0, y2))[..., None]
        e2 = weich(e)
        e3 = weich(halb(e2)); e4 = weich(halb(e3)); e5 = weich(halb(e4)); e6 = weich(halb(e5))
        strich = e3
        if l["streif"]:
            q = mx.pad(e * lampe[..., None], ((0, 0), (288, 288), (0, 0)))
            strich = 0
            for n, weite in enumerate((1, 2, 4, 8, 16, 32, 64)):  # sum of ever wider bells: long, thin, bright inside, fading out outside
                q = sum(mx.roll(q, weite * i, 1) * g for i, g in ((-1, 0.25), (0, 0.5), (1, 0.25)))
                strich = strich + q * 0.6 * 0.8**n
            strich = strich[:, 288:-288]
        p = mx.array([l["schein"] * self.schein, self.f["hof"] * self.hof, l["reflex"] * self.schein, l["streif"] * self.schein], mx.float32)
        schein = SCHEIN(inputs=[e2, e3, e4, e5, e6, strich, self.schmutz, p], output_shapes=[e2.shape], output_dtypes=[mx.float32], grid=(e2.shape[1], e2.shape[0], 1), threadgroup=(16, 16, 1))[0]
        wx, wy = map(float, self.zufall.normal(0, self.f["wackeln"] / 1000, 2))
        ox, oy = (int(self.zufall.integers(0, n)) for n in (self.rausch.shape[1], self.rausch.shape[0]))
        k = self.staerke
        p = mx.array([l["woelbung"] * k, l["saum"] * k, l["rand"] * self.rand, l["weich"] * k, self.f["korn"] * self.korn * 0.008, self.f["schatten"], wx * k, wy * k * self.b / self.h, ox, oy, k], mx.float32)
        aus = BILD(inputs=[x, schein, self.tafel, self.rausch, p], output_shapes=[x.shape], output_dtypes=[mx.uint8], grid=(self.b, self.h, 1), threadgroup=(16, 16, 1))[0]
        return np.array(aus)
