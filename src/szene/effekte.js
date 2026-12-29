// Course and shape of effects. Pure functions without Three.js so they stay testable. Times in seconds.
export const PHASEN = ['anstieg', 'halten', 'abklingen']
const EPS = 1e-6
/** Local (EFFEKTFORMEN) or without a place: "bild" lies in front of everything, "schicht" in a depth range, e.g. haze from 8 m. */
export const WEIT = ['bild', 'schicht']
export const weit = (e) => WEIT.includes(e.form)
export const RING = 0.12 // thickness of the ring relative to the radius

export const ende = (e) => e.start + e.anstieg + e.halten + e.abklingen

/** Phase at time t or null. `bisSchluss`: the effect lasts until the end of the clip, the last frame is part of it. */
export function phase(e, t) {
  if (t < e.start - EPS) return null
  let z = e.start, letzte = null
  for (const p of PHASEN) {
    if (e[p] <= 0) continue
    z += e[p]; letzte = p
    if (t < z - EPS) return p
  }
  return e.bisSchluss && t <= z + EPS ? letzte : null
}

const misch = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296 }
/** Own number per effect from seed and name. */
export function saat(e) {
  let h = (e.seed ?? 1) | 0
  for (const c of e.id ?? '') h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h
}
/** Jitter 0..1 with about 12 changes per second, fixed by the seed. */
function zittern(e, t) {
  const h = saat(e), x = t * 12, n = Math.floor(x), f = x - n
  return misch(h + n * 7919) * (1 - f) + misch(h + (n + 1) * 7919) * f
}

/** How strongly the effect acts, 0..1: rises evenly, holds, falls off fast at first and then slowly. */
export function kraft(e, t) {
  const p = phase(e, t)
  if (!p) return 0
  const k = p === 'anstieg' ? (t - e.start) / e.anstieg : p === 'halten' ? 1 : (1 - (t - e.start - e.anstieg - e.halten) / e.abklingen) ** 2
  return Math.min(1, Math.max(0, k)) * (e.flackern ? 1 - e.flackern * zittern(e, t) : 1)
}

/** Radius in meters: grows over rise and hold, starting fast, and stays afterwards. */
export function radius(e, t) {
  const [a, b] = e.radius, dauer = e.anstieg + e.halten
  const u = dauer > 0 ? Math.min(1, Math.max(0, (t - e.start) / dauer)) : 1
  return a + (b - a) * (1 - (1 - u) ** 3)
}

/** Is the shape of a solid effect currently in depth and masks? */
export const steht = (e, t) => e.art === 'fest' && ['anstieg', 'halten'].includes(phase(e, t))

/** Is p inside the shape? p in the effect's space (y along the direction), r radius, l length. wolke: {t, saat} for a cloudy surface. */
export function innen(form, [x, y, z], r, l, wolke = null) {
  if (wolke) {
    if (form !== 'kugel' && y <= 0) return false
    const o = oberflaeche(form, [x, y, z], r, l)
    return !o || o.weit < o.ab * dehnung(form, o, r, l, wolke)
  }
  const quer = Math.hypot(x, z)
  if (form === 'kugel') return Math.hypot(x, y, z) < r
  if (form === 'quader') return Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < r
  if (form === 'ring') return Math.hypot(quer - r * (1 - RING), y) < r * RING
  return y > 0 && y < l && quer < (form === 'kegel' ? r * y / l : r)
}

// ---------- Cloudy surface: the video model paints a smooth dome in the depth as a smooth dome ----------

const WOLKE = 0.18 // largest displacement relative to the radius
export const WOLKIG = ['kugel', 'saeule', 'kegel']
export const wolkig = (e) => e.art === 'fest' && !e.glatt && WOLKIG.includes(e.form)

/** Seen from the axis: height of the axis point, direction, distance of p and of the smooth surface. The shape stays flat at the bottom. */
function oberflaeche(form, [x, y, z], r, l) {
  const kern = form === 'kugel' ? 0 : Math.min(Math.max(y, 0), l - Math.min(r, l / 2))
  const weit = Math.hypot(x, y - kern, z)
  if (weit < 1e-9) return null
  const u = [x / weit, (y - kern) / weit, z / weit], quer = Math.hypot(u[0], u[2])
  if (form === 'kugel') return { kern, u, weit, ab: r }
  const schraeg = form === 'kegel' ? quer - r / l * u[1] : quer, seite = schraeg > 1e-9 ? (form === 'kegel' ? r * kern / l : r) / schraeg : Infinity
  return { kern, u, weit, ab: Math.min(seite, u[1] > 1e-9 ? (l - kern) / u[1] : Infinity) }
}
function dehnung(form, { kern, u, ab }, r, l, { t, saat }) {
  const hub = WOLKE * Math.min(r, ab, form === 'kugel' ? r : l / 2)
  return ab > 1e-9 ? 1 + hub / ab * wolken([u[0] * ab / r, (kern + u[1] * ab) / r, u[2] * ab / r], t, saat) : 1
}
/** Pushes a point of the smooth shape onto the cloudy surface. */
export function beule(form, p, r, l, wolke) {
  const o = oberflaeche(form, p, r, l)
  if (!o) return p
  const k = o.weit * dehnung(form, o, r, l, wolke)
  return [o.u[0] * k, o.kern + o.u[1] * k, o.u[2] * k]
}
/** Billows with sharp furrows between them, -1..1, drifting slowly. p in radii. */
function wolken([x, y, z], t, saat) {
  const ball = (f, s) => Math.abs(2 * rauschen(s, x * f, y * f, z * f, t * 0.2 * f + 0.37 * x + 0.51 * y + 0.43 * z) - 1) // w at an angle to the position, otherwise everything pulses in step
  return 1 - 2 * Math.exp(-3 * (0.65 * ball(2.2, saat) + 0.35 * ball(4.7, saat + 101)))
}
/** Value noise in four dimensions, 0..1. */
function rauschen(s, ...p) {
  const g = p.map(Math.floor), f = p.map((x, i) => { const d = x - g[i]; return d * d * (3 - 2 * d) })
  let summe = 0
  for (let e = 0; e < 16; e++) {
    let h = s, w = 1
    for (let i = 0; i < 4; i++) { const b = e >> i & 1; h = Math.imul(h ^ (g[i] + b), 16777619) + 0x9e3779b9 | 0; w *= b ? f[i] : 1 - f[i] }
    if (w) summe += w * misch(h)
  }
  return summe
}

/** For a light without its own text. Better if the scene itself says where it comes from and what it falls on. */
export const lichtText = (e) => e.anstieg + e.halten < 0.6 ? 'a sudden bright flash of light hits the scene' : 'light glows on the people and surfaces around it'
/** Texts per phase with resolved times. Identical texts in a row are one piece, whatever would lie after the clip is dropped. */
export function stuecke(e, dauer) {
  const aus = []; let z = e.start
  for (const p of PHASEN) {
    const von = z, bis = Math.min(dauer, z += e[p]), text = e.verlauf?.[p] ?? e.text ?? lichtText(e)
    if (bis - von <= EPS) continue
    if (aus.length && aus.at(-1).text === text) aus.at(-1).bis = bis
    else aus.push({ text, von, bis })
  }
  return aus
}

/** Upper limit of the lighting over all frames, simultaneous lights added. farbe is linear [r, g, b] here. */
export function lichtMax(lichter, bilder, fps) {
  let max = 0
  for (let i = 0; i < bilder; i++) for (const k of [0, 1, 2]) max = Math.max(max, lichter.reduce((s, e) => s + kraft(e, i / fps) * e.staerke * e.linear[k], 0))
  return max
}
export const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
