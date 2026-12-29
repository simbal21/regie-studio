// What brings scenes to life: soft paths, time curve, small motions, shocks, swarms ("schwarm"), simple physics.
// Pure functions without Three.js, fixed by time and seed. Times are action time in seconds, angles radians.
import { DINGE, GRIFFE, MASSE } from '../szene/formen.js'

const RAD = Math.PI / 180, TAU = Math.PI * 2, G = 9.81
export const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const glatt = (u) => { u = klemm(u); return u * u * u * (u * (6 * u - 15) + 10) }
const mix = (a, b, s) => a + (b - a) * s
const plus = (a, b, s = 1) => a.map((x, i) => x + b[i] * s), minus = (a, b) => a.map((x, i) => x - b[i])
const laenge = (v) => Math.hypot(...v)
export const kurz = (w) => Math.atan2(Math.sin(w), Math.cos(w))

// ---------- Randomness, fixed from seed and name ----------

const misch = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296 }
export function saat(seed, name) {
  let h = Math.imul(seed | 0, 0x9e3779b9)
  for (const c of String(name)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h
}
/** n-th random number 0..1 for a seed. */
export const zufall = (s, n) => misch(Math.imul(s ^ (n * 0x9e3779b1 | 0), 0x85ebca6b))
/** Soft noise -1..1, one change per unit. */
export function welle(s, x) { const n = Math.floor(x); return mix(zufall(s, n), zufall(s, n + 1), glatt(x - n)) * 2 - 1 }

// ---------- Easings and paths ----------

const KURVE = {
  gleich: (u) => u, sanft: glatt, anziehend: (u) => u ** 2.5, bremsend: (u) => 1 - (1 - u) ** 2.5, ruckartig: (u) => glatt((u - 0.15) / 0.35),
  ausholen: (u) => glatt((u - 0.2) / 0.8) - 0.07 * Math.sin(Math.PI * klemm(u / 0.45)) ** 2, // first back a bit
  ueberschwingen: (u) => (1 - Math.exp(-8 * u) * (Math.cos(10 * u) + 0.8 * Math.sin(10 * u))) / 1.000427 // 8 % beyond, then settle
}
export const VERLAEUFE = ['fliessend', ...Object.keys(KURVE)]
const verlauf = (art, u) => { // outside 0..1 continue with the speed of the end
  const f = KURVE[art], h = 1e-4
  return u < 0 ? f(h) / h * u : u > 1 ? f(1) + (f(1) - f(1 - h)) / h * (u - 1) : f(u)
}

/** Smooth curve through the points P at the times T, straight on outside. */
function kurve(T, P, x) {
  const n = T.length
  if (n === 1) return P[0]
  const d = (i) => minus(P[i + 1], P[i]).map((q) => q / (T[i + 1] - T[i]))
  const hoechstens = (v, m) => { const l = laenge(v); return l > m ? v.map((q) => q * m / l) : v }
  const innen = (i) => { // speed at the point, slowed by the slower neighbour, otherwise the curve shoots out
    const a = d(i - 1), b = d(i), h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i]
    return hoechstens(a.map((q, j) => (q * h1 + b[j] * h0) / (h0 + h1)), 2 * Math.min(laenge(a), laenge(b)))
  }
  const tempo = (i) => {
    if (n === 2) return d(0)
    if (i > 0 && i < n - 1) return innen(i)
    const s = d(i ? n - 2 : 0), m = innen(i ? n - 2 : 1)
    return hoechstens(s.map((q, j) => (3 * q - m[j]) / 2), 2 * laenge(s))
  }
  if (x <= T[0]) return plus(P[0], tempo(0), x - T[0])
  if (x >= T[n - 1]) return plus(P[n - 1], tempo(n - 1), x - T[n - 1])
  let i = 0; while (x > T[i + 1]) i++
  const h = T[i + 1] - T[i], u = (x - T[i]) / h, a = tempo(i), b = tempo(i + 1), u2 = u * u, u3 = u2 * u
  return P[i].map((p, j) => (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * h * a[j] + (3 * u2 - 2 * u3) * P[i + 1][j] + (u3 - u2) * h * b[j])
}

/** Departure at point i, as in the core: holding ends at the latest 0.1 s before the next point. */
const abfahrt = (ks, i) => i < ks.length - 1 ? Math.min(ks[i].t + ks[i].halten, Math.max(ks[i].t, ks[i + 1].t - 0.1)) : Infinity
const rampeStandard = (dauer) => 0.35 * dauer

/** Which curve applies at time t, and at which position x? "fliessend" runs through the intermediate points without stopping. */
function strecke(ks, W, t, rampe) {
  const n = ks.length, ruht = (i) => ({ T: [0], P: [W[i]], x: 0, ruht: i })
  if (n === 1) return ruht(0)
  const offen = (i) => ks[i].durch && !ks[i].halten
  let i = ks.findIndex((k) => t < k.t)
  if (i === 0) { if (!offen(0)) return ruht(0); i = 1 } else if (i < 0) { if (!offen(n - 1)) return ruht(n - 1); i = n - 1 } else if (t < abfahrt(ks, i - 1)) return ruht(i - 1)
  const teil = (j) => { // points between j-1 and j, intermediate points distributed by path length
    const a = abfahrt(ks, j - 1), P = [W[j - 1], ...(ks[j].ueber ?? []), W[j]], l = [0]
    for (let k = 1; k < P.length; k++) l.push(l[k - 1] + Math.max(1e-6, laenge(minus(P[k], P[k - 1]))))
    return { T: l.map((q) => a + (ks[j].t - a) * q / l.at(-1)), P }
  }
  if (ks[i].verlauf !== 'fliessend') { const s = teil(i), a = s.T[0], l = s.T.at(-1) - a; return { ...s, x: a + l * verlauf(ks[i].verlauf, (t - a) / l) } }
  let von = i, bis = i
  while (von > 1 && ks[von - 1].verlauf === 'fliessend' && !ks[von - 1].halten) von--
  while (bis < n - 1 && ks[bis + 1].verlauf === 'fliessend' && !ks[bis].halten) bis++
  const T = [], P = []
  for (let j = von; j <= bis; j++) { const s = teil(j), k = j > von ? 1 : 0; T.push(...s.T.slice(k)); P.push(...s.P.slice(k)) }
  // starting and stopping: time ramps up, after that all points are on time again
  const eins = von === bis ? 0.5 : 1, L = (j) => ks[j].t - abfahrt(ks, j - 1), z = T.at(-1)
  const r0 = von === 1 && offen(0) ? 0 : Math.min(rampe(L(von)), L(von) * eins), r1 = bis === n - 1 && offen(n - 1) ? 0 : Math.min(rampe(L(bis)), L(bis) * eins)
  const weich = (y, r) => r > 0 && y < r ? y * y * (2 * r - y) / (r * r) : y
  let x = T[0] + weich(t - T[0], r0)
  if (r1 > 0 && z - t < r1) x = z - weich(z - t, r1)
  return { T, P, x }
}
/** Value at time t on a path. ks: [{t, halten, verlauf, durch, ueber}], W: one list of numbers per point. */
export function bahn(ks, W, t, rampe = rampeStandard) { const s = strecke(ks, W, t, rampe); return kurve(s.T, s.P, s.x) }

const lebendig = (form) => /^(person|animal)\./.test(form)
const LENKT = /^vehicle\.|^prop\.(helicopter|shoppingCart|lawnmower)|wheelchair/, STARR = /^(env|furniture)\.|^prim\.wall/ // a sliding door does not turn into the direction of travel
/** Angle in degrees closest to `alt`. Values beyond ±180 and whole turns apply literally: 0 → 360 turns once around. */
export const winkelZu = (alt, neu, altRoh = kurz(alt * RAD) / RAD) => Math.abs(neu) > 180 || Math.abs(neu - altRoh) >= 360 ? alt + neu - altRoh : Math.abs(alt - neu) <= 180 ? neu : neu + 360 * Math.round((alt - neu) / 360)

/** Path as dense points: core, camera building blocks and motion stage thus see the same path.
 *  Returns {weg, kurse, fahrt}. kurse: [[t, angle]] continuous, fahrt the same without drift.
 *  People and animals turn to "blick" when standing, things on the way: drift, skidding, turntable. What does not steer and has its own "blick" keeps it. */
export function dichterWeg(o, dauer, rampe) {
  const ks = o.weg.map((w) => ({ verlauf: 'fliessend', ...w })), W = ks.map((k) => k.ort), n = ks.length, weg = [], kurse = [], lebt = lebendig(o.form)
  const ruht = (i) => [...(ks[i].ueber ?? []), W[i]].every((p) => laenge(minus(p, W[i - 1])) < 0.02), faehrt = ks.some((_, i) => i && !ruht(i))
  const richtung = (t) => { const s = strecke(ks, W, t, rampe), h = 1e-3, v = minus(kurve(s.T, s.P, s.x + h), kurve(s.T, s.P, s.x - h)); return s.ruht === undefined && Math.hypot(v[0], v[2]) > 2e-5 ? Math.atan2(-v[0], -v[2]) : null }
  const setze = (t, i, mehr = {}) => { const { ueber, verlauf, durch, blick, gelenke, kippen, rollen, groesse, ...k } = ks[i]; weg.push({ ...k, t, ort: bahn(ks, W, t, rampe), halten: 0, ...mehr }) }
  const jetzt = () => kurse.at(-1)?.[1], dreh = (t, w) => { if (w !== null && w !== undefined) kurse.push([t, w]) }, nahe = (w) => w === null || !kurse.length ? w : jetzt() + kurz(w - jetzt())
  const raster = (a, b, tu, von = 1) => { const m = Math.max(1, Math.round((b - a) * 24)); for (let j = von; j <= m; j++) tu(j === m ? b : a + (b - a) * j / m) }
  const fahre = (a, b, i, von) => {
    const g0 = ks[i - 1]?.gelenke, g1 = ks[i].gelenke, los = abfahrt(ks, i - 1)
    raster(a, b, (t) => {
      const u = glatt((t - los) / (ks[i].t - los))
      setze(t, i, { ...(t < ks[i].t && !ruht(i) && ['stand', 'sit', 'lie', 'gesture', 'fall'].includes(ks[i].gang) ? { gang: 'walk' } : {}), ...(g0 || g1 ? { gelenke: Object.fromEntries([...new Set([...Object.keys(g0 ?? {}), ...Object.keys(g1 ?? {})])].map((k) => [k, mix(g0?.[k] ?? 0, g1?.[k] ?? 0, u)])) } : {}) })
      dreh(t, nahe(richtung(t === b ? t - 1e-3 : t)))
    }, von)
  }
  const steht = ks[0].halten > 0 || ks[0].t > 0 || (n > 1 && ruht(1)), erst = ks[0].blick ?? ((o.blickGesetzt && steht) || !faehrt ? o.blick : undefined)
  if (ks[0].durch && ks[0].t > 0) fahre(0, ks[0].t, 1, 0)
  else { setze(ks[0].t, 0, { gelenke: ks[0].gelenke }); if (erst !== undefined && lebt) dreh(0, erst * RAD) }
  for (let i = 1; i < n; i++) {
    const ab = abfahrt(ks, i - 1), b = lebt ? i > 1 ? ks[i - 1].blick : erst : undefined
    if (ab > ks[i - 1].t) {
      setze(ab, i - 1, { gelenke: ks[i - 1].gelenke })
      if (b !== undefined) { const w = nahe(b * RAD); if (!kurse.length || Math.abs(w - jetzt()) > 1e-6) dreh(ks[i - 1].t, w); dreh(ab, w) }
      else if (kurse.length) dreh(Math.max(ks[i - 1].t, ab - 0.4), jetzt()) // whoever waits turns only shortly before setting off
    }
    fahre(ab, ks[i].t, i, 1)
    if (!lebt || !ruht(i) || !kurse.length) continue
    if (ks[i].blick === undefined) { dreh(ks[i].t, jetzt()); continue }
    const von = jetzt() / RAD, k = [{ t: ab, halten: 0 }, { t: ks[i].t, halten: 0, verlauf: ks[i].verlauf }], ziel = winkelZu(von, ks[i].blick, ks[i - 1].blick)
    dreh(ab, von * RAD); raster(ab, ks[i].t, (t) => dreh(t, bahn(k, [[von], [ziel]], t)[0] * RAD))
  }
  const z = ks[n - 1]
  if (z.durch && !z.halten && z.t < dauer) fahre(z.t, dauer, n - 1, 1)
  else if (z.blick !== undefined && lebt && !ruht(n - 1)) { const w = nahe(z.blick * RAD); dreh(z.t, w); dreh(dauer, w) }
  if (!kurse.length) kurse.push([0, (erst ?? o.blick) * RAD])
  const haelt = !faehrt || (!LENKT.test(o.form) && (o.blickGesetzt || STARR.test(o.form)))
  if (lebt || !(haelt || erst !== undefined || ks.some((k) => k.blick !== undefined))) { weg[0].blick = kurse[0][1] / RAD; return { weg, kurse } }
  // things: angle at every point, in between by "verlauf". What steers counts from the direction of travel
  const winkel = []
  ks.forEach((k, i) => {
    const b = i ? k.blick : erst ?? (haelt ? o.blick : undefined), vor = winkel.at(-1)
    if (haelt) return winkel.push(b === undefined ? vor : i ? winkelZu(vor, b, ks[i - 1].blick ?? undefined) : b)
    const fahrt = kurz(drehung(kurse, i ? k.t : abfahrt(ks, 0), 0.02)) / RAD, voll = 360 * Math.round((vor ?? 0) / 360)
    winkel.push(b === undefined ? voll : Math.abs(b) > 180 ? b - fahrt : winkelZu(voll, kurz((b - fahrt) * RAD) / RAD, 0))
  })
  const ohne = ks.map(({ ueber, ...k }) => k), neu = Array.from({ length: Math.ceil(dauer * 24) + 1 }, (_, i) => {
    const t = Math.min(i / 24, dauer)
    return [t, (haelt ? 0 : drehung(kurse, t, 0.02)) + bahn(ohne, winkel.map((x) => [x]), t, rampe)[0] * RAD]
  })
  weg[0].blick = neu[0][1] / RAD
  return { weg, kurse: neu, ...(faehrt ? { fahrt: kurse } : {}) }
}
/** Tilt and size at time t: [kippen, rollen, size x, y, z, blick]. n: {ks, W} from format.js. */
export const neigung = (n, t) => n.ks.length > 1 ? bahn(n.ks, n.W, t) : n.W[0]
const LIEGT = ['sit', 'lie', 'fall']
/** Which gait applies? On the way that of the next point, when standing the new pose is finished at its time.
 *  steht: speed almost zero. Before setting off from sitting, one stands up in time. */
export function gangBei(ks, t, steht) {
  const n = ks.length, ruht = (j) => !ks[j].ueber && laenge(minus(ks[j].ort, ks[j - 1].ort)) < 0.02
  let i = ks.findIndex((k) => t < k.t); if (i < 0) i = n
  if (i === 0) return ks[ks[0].durch && n > 1 ? 1 : 0].gang
  const ab = abfahrt(ks, i - 1), faehrt = i < n && t >= ab && !ruht(i)
  if (faehrt && !(steht && t < (ab + ks[i].t) / 2)) return ks[i].gang
  const g = i < n && t >= ab && !faehrt && t >= ks[i].t - 0.5 ? ks[i].gang : ks[i - 1].gang
  if (!LIEGT.includes(g)) return g
  let j = i; while (j < n && ruht(j)) j++
  const los = j < n ? abfahrt(ks, j - 1) : Infinity
  return t > los - 0.5 && los - ks[0].t > 0.5 ? 'stand' : g
}
/** Rotation from kurse, spread over 0.6 s: nobody turns on the spot within one frame. */
export function drehung(kurse, t, fenster = 0.3) {
  const bei = (q) => {
    if (q <= kurse[0][0]) return kurse[0][1]
    const i = kurse.findIndex((k) => k[0] > q)
    if (i < 0) return kurse.at(-1)[1]
    const [a, b] = [kurse[i - 1], kurse[i]]
    return mix(a[1], b[1], (q - a[0]) / (b[0] - a[0]))
  }
  let s = 0, g = 0
  for (let i = -4; i <= 4; i++) { const w = 5 - Math.abs(i); s += w * bei(t + i * fenster / 4); g += w }
  return s / g
}

/** Trailing quantity as a table: follows soll(t) as on a spring, with vorhalt 1 without lag during uniform motion. */
export function folge(soll, dauer, w, vorhalt = 1, takt = 120) {
  const n = Math.ceil(dauer * takt) + 2, aus = [], h = 1 / takt
  let x = soll(0), v = minus(soll(h), x).map((q) => vorhalt * q / h), alt = x
  for (let i = 0; i < n; i++) {
    const z = soll(i * h)
    for (let j = 0; j < x.length; j++) {
      const vz = vorhalt * (i ? (z[j] - alt[j]) / h : v[j])
      v[j] += (w * w * (z[j] - x[j]) + 2 * w * (vz - v[j])) * h
    }
    x = i ? plus(x, v, h) : x; alt = z; aus.push(x)
  }
  return (t) => lies(aus, t * takt)
}
/** Intermediate value from a uniform table of number lists. */
export function lies(tab, x) { const i = klemm(Math.floor(x), 0, tab.length - 1), k = Math.min(i + 1, tab.length - 1), u = klemm(x - i); return tab[i].map((a, j) => a + (tab[k][j] - a) * u) }

// ---------- Time curve: slow motion and speed-up ----------

/** Knots [{h, p, f}]: action time, seconds of film per second of action, film time. In between p changes uniformly. */
export function zeitkurve(liste) {
  const k = [{ h: 0, p: 1, f: 0 }], setze = (h, p) => { const a = k.at(-1); k.push({ h, p, f: a.f + (a.p + p) / 2 * (h - a.h) }) } // same time twice: jump without a ramp
  for (const { von, bis, faktor, rampe } of liste) {
    const r = Math.min(rampe, (bis - von) / 2), anfang = k.at(-1).h >= von - 1e-9 ? k.at(-1).p : 1
    setze(von, anfang); setze(von + r, 1 / faktor); setze(bis - r, 1 / faktor); setze(bis, 1)
  }
  return k
}
/** Action time → film time and back, exactly invertible. */
export function filmzeit(k, h) {
  let i = k.length - 1; while (i > 0 && k[i].h > h) i--
  const a = k[i], b = k[i + 1], d = h - a.h
  return b ? a.f + a.p * d + (b.p - a.p) * d * d / (2 * (b.h - a.h)) : a.f + a.p * d
}
export function handlungszeit(k, f) {
  let i = k.length - 1; while (i > 0 && k[i].f > f) i--
  const a = k[i], b = k[i + 1], d = f - a.f
  if (!b) return a.h + d / a.p
  const q = (b.p - a.p) / (b.h - a.h)
  return a.h + 2 * d / (a.p + Math.sqrt(Math.max(0, a.p * a.p + 2 * q * d)))
}

// ---------- Small movements of the body ----------

/** Share on the ground, hip height and its bobbing (in leg lengths), height of the swinging foot. Length = distance per stride pair with a 0.8366 m leg, as in gaits.ts. */
const GANG = { walk: { laenge: 1.45, boden: 0.6, hoehe: 0.988, wipp: 0.008, heb: 0.12 }, jog: { laenge: 2, boden: 0.4, hoehe: 0.945, wipp: -0.02, heb: 0.3 }, run: { laenge: 3.6, boden: 0.26, hoehe: 0.93, wipp: -0.03, heb: 0.5 } }
const BEIN = 0.8366, OBEN = 0.52, UNTEN = 0.48
export const doppelschritt = (gang, bein) => (GANG[gang] ?? GANG.walk).laenge * bein / BEIN
/** Hip and knee such that the standing foot moves backward exactly as fast as the body forward: it stands. */
function schreite(gang, phase) {
  const { laenge: l, boden, hoehe, wipp, heb } = GANG[gang], weg = l / BEIN * boden, vorn = 0.42 * weg, h = hoehe + wipp * Math.cos(2 * TAU * (phase - 0.25 - 0.42 * boden))
  const bein = (q) => {
    q = (q % 1 + 1) % 1
    const u = (q - boden) / (1 - boden), x = u < 0 ? vorn - weg * q / boden : vorn - weg + weg * (u - Math.sin(TAU * u) / TAU * 0.9), hoch = u < 0 ? 0 : heb * Math.sin(Math.PI * u ** 0.75), lang = Math.sqrt(0.999 - x * x)
    const ecke = (a, b, c) => Math.acos(klemm((a * a + b * b - c * c) / (2 * a * b), -1, 1))
    let huefte, knie, tief = 0
    for (let i = 0; i < 4; i++) { // the foot has no joint of its own: lift so far that neither ball nor heel sticks in the floor
      const y = Math.min(h - Math.max(hoch, tief), lang), r = Math.max(Math.hypot(x, y), 0.3)
      huefte = Math.atan2(x, y) + ecke(OBEN, r, UNTEN); knie = Math.PI - ecke(OBEN, UNTEN, r)
      const a = huefte - knie; tief = a < 0 ? -0.11 * Math.sin(a) : 0.07 * Math.sin(a)
    }
    return { huefte, knie }
  }
  return { l: bein(phase - 0.25), r: bein(phase + 0.25), h }
}

/** Additions to the joints (signs as for the joints of the shapes: arm and leg X +forward, Z -outward, knee +bend, elbow -bend, torso and head X +back) and offset of the hips in metres.
 *  Every body has its own speed and own phase from its seed, otherwise a group breathes in step. */
export function regung(s, t, k, { gang, phase = 0, tempo = 0, schub = 0, kurve = 0, alt = false, bein = 0.84 }) {
  const w = (n, f) => welle(s + n * 7919, t * f + 37 * zufall(s, n)), eigen = (n) => zufall(s, 40 + n) * 2 - 1
  const atem = Math.sin(TAU * (t * (0.24 + 0.05 * eigen(0)) + zufall(s, 1))), g = {}, plusG = (o) => { for (const [q, x] of Object.entries(o)) g[q] = (g[q] ?? 0) + x }
  let dx = 0, dy = 0
  if (alt) plusG({ torsoX: -0.36 }) // the shape leans backward instead of forward
  if (gang === 'lie' || gang === 'fall') { plusG({ torsoX: 0.012 * atem * k, headY: 0.06 * w(2, 0.3) * k }); return { g, dx, dy } }
  plusG({ torsoX: (0.014 * atem + 0.02 * w(3, 0.35)) * k, torsoY: 0.08 * w(4, 0.35) * k, headY: 0.22 * w(5, 0.55) * k, headX: 0.08 * w(6, 0.6) * k, shoulderLZ: -(0.05 + 0.014 * atem) * k, shoulderRZ: -(0.05 + 0.014 * atem) * k })
  if (gang === 'walk' || gang === 'jog' || gang === 'run') {
    const schwung = Math.sin(TAU * phase), arm = 0.2 * eigen(1), hoch = gang === 'walk' ? 0.65 : gang === 'jog' ? 1.4 : 1.7
    dx = 0.022 * Math.cos(TAU * phase) * k
    const b = schreite(gang, phase), weit = { walk: 0.5, jog: 0.8, run: 1.1 }[gang], wippt = { walk: 0.02, jog: 0.04, run: 0.06 }[gang] // what the shape already does itself
    dy = (b.h - 1) * bein - Math.abs(schwung) * wippt
    plusG({ hipLX: b.l.huefte - schwung * weit, hipRX: b.r.huefte + schwung * weit, kneeL: b.l.knie - Math.max(0, -schwung) * 0.8, kneeR: b.r.knie - Math.max(0, schwung) * 0.8, hipLZ: -dx / bein, hipRZ: dx / bein })
    plusG({
      torsoY: 0.11 * schwung * k, headY: -0.09 * schwung * k, torsoX: -(gang === 'run' ? 0.15 : 0) - klemm(0.035 * tempo + 0.05 * schub, -0.2, 0.3) * k,
      torsoZ: klemm(-kurve * tempo * 0.09, -0.3, 0.3) * k, headX: klemm(0.02 * tempo, 0, 0.1) * k,
      shoulderLX: -schwung * arm * k, shoulderRX: schwung * arm * k, elbowL: -hoch - 0.18 * schwung * k, elbowR: -hoch + 0.18 * schwung * k
    })
  } else if (gang === 'sit') {
    plusG({ hipLX: Math.PI, hipRX: Math.PI, kneeL: Math.PI, kneeR: Math.PI }) // the shape sits with the legs to the back
    plusG({ torsoX: -0.05 * k, torsoZ: 0.05 * w(7, 0.2) * k, shoulderLX: 0.35 * k, shoulderRX: 0.35 * k, elbowL: -0.75 * k, elbowR: -0.75 * k })
  } else { // stand, gesture, crouch: weight shifts from leg to leg, the feet stay put
    const last = klemm(1.7 * w(8, 0.4), -1, 1) * (gang === 'crouch' ? 0.4 : 1), frei = 0.24 * k
    dx = 0.055 * last * k
    plusG({ hipLZ: -dx / bein, hipRZ: dx / bein, torsoZ: -0.025 * last * k, headZ: 0.03 * last * k })
    if (gang === 'crouch') { plusG({ torsoX: -0.55, headX: 0.25 }); dy = 0.11 * bein } // the shape leans backward and sticks into the floor
    else plusG({ kneeL: frei * klemm(last), hipLX: frei / 2 * klemm(last), kneeR: frei * klemm(-last), hipRX: frei / 2 * klemm(-last) })
    plusG({ shoulderLX: 0.08 * w(9, 0.45) * k, shoulderRX: 0.08 * w(10, 0.45) * k, elbowL: -(0.18 + 0.12 * w(11, 0.45)) * k, elbowR: -(0.18 + 0.12 * w(12, 0.45)) * k })
    if (gang === 'gesture') { // talking with the hands instead of waving backward
      const h = (n) => 0.5 + 0.5 * w(n, 1.3)
      plusG({ shoulderRX: 2.3 + 0.45 + 0.35 * h(13), elbowR: -0.4 - 0.9 - 0.6 * h(14), shoulderLX: 0.2 + 0.35 * h(15), elbowL: -0.5 - 0.7 * h(16) })
    }
  }
  return { g, dx, dy }
}

// ---------- Shocks: bang, impact, heavy step ----------

/** Effect 0..staerke at point p and direction away from the source. Without ort equally strong everywhere. */
export function wucht(s, p) {
  if (!s.ort) return { k: s.staerke, weg: null, spaet: 0 }
  const d = minus(p, s.ort), l = laenge(d)
  return { k: s.staerke * klemm(1 - l / s.reichweite) ** 1.5, weg: d.map((x) => x / Math.max(l, 1e-6)), spaet: l / 340 }
}
/** Camera: one jolt away from the source, then quickly fading shake. */
export function kameraStoss(stoesse, t, ort, seed) {
  const aus = { dx: 0, dy: 0, dz: 0, dpan: 0, dtilt: 0, droll: 0 }
  for (const [i, s] of stoesse.entries()) {
    const { k, weg, spaet } = wucht(s, ort), d = t - s.t - spaet
    if (d <= 0 || d > 3 || !(k > 0)) continue
    const h = saat(seed, 'stoss' + i), ruck = d / 0.07 * Math.exp(1 - d / 0.07), aus1 = k * (1 - Math.exp(-d * 50)) * Math.exp(-d * 3.6), w = (n, f) => welle(h + n * 7919, t * f)
    aus.dx += 0.05 * ruck * k * (weg?.[0] ?? 0) + 0.03 * aus1 * w(1, 14); aus.dz += 0.05 * ruck * k * (weg?.[2] ?? 0) + 0.03 * aus1 * w(2, 14); aus.dy += 0.04 * aus1 * w(3, 16)
    aus.dpan += 0.012 * aus1 * w(4, 14); aus.dtilt += 0.012 * aus1 * w(5, 17) + 0.006 * ruck * k; aus.droll += 0.015 * aus1 * w(6, 12)
  }
  return aus
}
/** People flinch away after a short reaction time and slowly straighten up. kurs: facing direction of the body. */
export function zucken(stoesse, t, p, kurs) {
  const g = {}, schub = [0, 0]; let hocke = 0
  for (const s of stoesse) {
    const { k, weg, spaet } = wucht(s, p), d = t - s.t - spaet - 0.07
    if (d <= 0 || !(k > 0)) continue
    const a = Math.min(1.4, k) * (d < 0.14 ? glatt(d / 0.14) : Math.exp(-(d - 0.14) * 1.7) * (1 + 0.12 * Math.sin((d - 0.14) * 9)))
    const c = Math.cos(kurs), z = Math.sin(kurs), rechts = weg ? weg[0] * c - weg[2] * z : 0, zurueck = weg ? weg[0] * z + weg[2] * c : 0
    const setze = (q, x) => { g[q] = (g[q] ?? 0) + a * x }
    setze('torsoX', 0.3 * zurueck - 0.12); setze('torsoZ', 0.28 * rechts); setze('headX', -0.22); setze('headZ', 0.12 * rechts)
    for (const q of ['L', 'R']) { setze('shoulder' + q + 'X', 0.6); setze('elbow' + q, -1.2); setze('shoulder' + q + 'Z', -0.2) }
    hocke += 0.3 * a; if (weg) { schub[0] += 0.3 * a * weg[0]; schub[1] += 0.3 * a * weg[2] }
  }
  return { g, hocke: Math.min(hocke, 0.6), schub }
}

// ---------- Rotations as quaternion [x, y, z, w] ----------

export const qMal = ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g]
export const qAchse = ([x, y, z], w) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(w / 2) / l; return [x * s, y * s, z * s, Math.cos(w / 2)] }
export const qDreh = ([x, y, z, w], [a, b, c]) => {
  const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a)
  return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]
}
const qNorm = (q) => { const l = Math.hypot(...q); return q.map((x) => x / l) }
const zurueck = ([x, y, z, w]) => [-x, -y, -z, w]
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// ---------- Physics: throw, fall, impact, rolling, tipping ----------

const matrix = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
const mal = (R, [x, y, z]) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z]
const malT = (R, [x, y, z]) => [R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z]
const SCHRITT = 1 / 480
/** Centres of faces and edges: otherwise two equally sized crates wall to wall touch with no corner at all. */
const flaechen = ([a, b, c]) => [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((p) => [1, 2].includes(p.filter(Boolean).length)).map(([x, y, z]) => [x * a, y * b, z * c])

/** Rigid bodies against floor, fixed boxes, moving things and each other.
 *  koerper: {punkte (hull around the centre), rund (radius or 0), halb, vor(t) → {m, q}, start, stoss, drall, ziel, dauer, masse, prall, reibung, paar, ruht}
 *  boxen: {m, h, R} fixed. fahrend: {m, h, lage(t) → {ort, kurs}} with m relative. Returns per body a table [x, y, z, qx, qy, qz, qw] at 120 Hz. */
export function simuliere({ koerper, boxen = [], fahrend = [], stoesse = [], dauer, seed = 1 }) {
  const n = Math.ceil(dauer * 120) + 2, H = SCHRITT, tab = koerper.map(() => [])
  const alle = koerper.map((o, i) => {
    const halb = o.halb, d2 = halb.map((x) => x * x), p = o.vor(0)
    return { ...o, i, m: p.m, q: p.q, v: [0, 0, 0], w: [0, 0, 0], im: 1 / o.masse, ii: [3 / o.masse / (d2[1] + d2[2]), 3 / o.masse / (d2[0] + d2[2]), 3 / o.masse / (d2[0] + d2[1])], weit: o.rund || Math.max(...o.punkte.map(laenge)), dicht: o.rund ? [] : flaechen(halb), wach: false, los: false, still: 0, gestossen: new Set() }
  })
  const kaesten = boxen.map((b) => ({ ...b, a: [0, 1, 2].map((k) => Math.abs(b.R[3 * k]) * b.h[0] + Math.abs(b.R[3 * k + 1]) * b.h[1] + Math.abs(b.R[3 * k + 2]) * b.h[2]) }))
  const nahe = (b, k) => Math.abs(b.m[0] - k.m[0]) < k.a[0] + b.weit && Math.abs(b.m[1] - k.m[1]) < k.a[1] + b.weit && Math.abs(b.m[2] - k.m[2]) < k.a[2] + b.weit
  const drehe = (b, x) => mal(b.R, malT(b.R, x).map((y, k) => y * b.ii[k])) // inertia in world axes
  const tempoBei = (b, r) => plus(b.v, kreuz(b.w, r))
  /** Contacts of body a with a box: points inside it or the sphere against it. */
  const gegen = (a, k, wv, raus) => {
    const teste = (p, innenRadius) => {
      const l = malT(k.R, minus(p, k.m)), ab = l.map((x, j) => k.h[j] - Math.abs(x))
      if (innenRadius && ab.some((x) => x < 0)) { // center of the sphere outside
        const c = l.map((x, j) => klemm(x, -k.h[j], k.h[j])), d = minus(l, c), w = laenge(d)
        if (w < innenRadius && w > 1e-9) raus(mal(k.R, d.map((x) => x / w)), innenRadius - w, plus(k.m, mal(k.R, c)))
        return
      }
      if (ab.some((x) => x <= 0)) return
      let bestes = null
      for (let j = 0; j < 3; j++) {
        const e = [0, 0, 0]; e[j] = Math.sign(l[j]) || 1
        const no = mal(k.R, e), rel = punkt(minus(tempoBei(a, minus(p, a.m)), wv(p)), no)
        if (rel < 0.5 && (!bestes || ab[j] < bestes.tiefe)) bestes = { no, tiefe: ab[j] }
      }
      if (bestes) raus(bestes.no, bestes.tiefe + (innenRadius || 0), p)
    }
    if (a.rund) teste(a.m, a.rund); else { for (const p of a.welt) teste(p, 0); for (const p of a.mehr) teste(p, 0) }
  }
  const wecke = (b) => { if (b.wach) return; b.wach = true; b.still = 0; for (const c of alle) if (c !== b && c.los && !c.wach && c.paar && b.paar && laenge(minus(c.m, b.m)) < c.weit + b.weit + 0.02) wecke(c) }
  for (let s = 0; s <= (n - 1) * 4; s++) {
    const t = s * H
    for (const b of alle) {
      if (!b.los && t >= (b.start ?? 0) - 1e-9) {
        const p = b.vor(t), q = b.vor(Math.max(0, t - 0.02)), h = Math.min(0.02, t)
        b.los = b.neu = true; b.m = p.m; b.q = p.q; b.v = h > 0 ? minus(p.m, q.m).map((x) => x / h) : [0, 0, 0]
        if (b.stoss) b.v = plus(b.v, b.stoss)
        if (b.ziel) { const z = b.ziel(t + b.dauer); b.v = minus(z, b.m).map((x) => x / b.dauer); b.v[1] += G * b.dauer / 2; b.genau = true }
        b.w = b.drall ?? [0, 0, 0]
        if (!b.paar) stoesse.forEach((x, i) => { if (Math.abs(x.t - t) < 0.1) b.gestossen.add(i) }) // shards already have their momentum
        b.wach = !b.ruht || b.start !== undefined || !!b.stoss || !!b.ziel || !!b.drall
      }
      if (!b.los) { const p = b.vor(t); b.m = p.m; b.q = p.q }
      for (const [i, x] of stoesse.entries()) {
        if (b.gestossen.has(i) || t < x.t) continue
        const { k, weg, spaet } = wucht(x, b.m); if (t < x.t + spaet) continue
        b.gestossen.add(i); if (!b.los || !weg || !(k > 0.02)) continue
        const r = saat(seed, 'k' + b.i + i), dv = k * 7 * klemm(Math.sqrt(0.45 / b.weit), 0.3, 1.6), dir = [weg[0], Math.max(weg[1], 0) + 0.55, weg[2]]
        wecke(b); b.v = plus(b.v, dir, dv); b.w = plus(b.w, [zufall(r, 1) - 0.5, zufall(r, 2) - 0.5, zufall(r, 3) - 0.5], Math.min(14, 1.6 * dv / b.weit))
      }
    }
    const reg = alle.filter((b) => b.los && b.wach)
    for (const b of reg) {
      b.v[1] -= G * H; if (b.beruehrt) b.genau = false
      const luft = b.genau ? 1 : 1 - 0.015 * laenge(b.v) * H // an aimed throw should arrive
      b.v = b.v.map((x) => x * luft); b.m = plus(b.m, b.v, H)
      const [x, y, z] = b.w; b.q = qNorm(plus(b.q, qMal([x, y, z, 0], b.q), H / 2))
    }
    for (const b of alle) if (b.los && (b.wach || b.paar)) { b.R = matrix(b.q); if (!b.welt || b.wach) { b.welt = b.punkte.map((p) => plus(b.m, mal(b.R, p))); b.mehr = b.dicht.map((p) => plus(b.m, mal(b.R, p))) } }
    const fahr = fahrend.map((f) => {
      const p = f.lage(t), v = f.lage(Math.max(0, t - 0.02)), h = Math.min(0.02, t) || 1, c = Math.cos(p.kurs), z = Math.sin(p.kurs), R = [c, 0, z, 0, 1, 0, -z, 0, c]
      const m = plus(p.ort, mal(R, f.m)), dw = kurz(p.kurs - v.kurs) / h, dv = minus(p.ort, v.ort).map((x) => x / h)
      return { m, h: f.h, R, a: [0, 1, 2].map((k) => Math.abs(R[3 * k]) * f.h[0] + Math.abs(R[3 * k + 1]) * f.h[1] + Math.abs(R[3 * k + 2]) * f.h[2]), wv: (x) => plus(dv, [dw * (x[2] - p.ort[2]), 0, -dw * (x[0] - p.ort[0])]) }
    })
    for (const b of alle) if (b.neu) { // whatever it already touches at release (hand, shelf) does not stop it
      b.neu = false; b.meide = new Set(); b.R ??= matrix(b.q); b.welt ??= b.punkte.map((p) => plus(b.m, mal(b.R, p))); b.mehr ??= []
      const pruefe = (k, i, wv) => { if (nahe(b, k)) gegen(b, k, wv, (no, tiefe) => { if (tiefe > 0.03) b.meide.add(i) }) }
      kaesten.forEach((k, i) => pruefe(k, i, () => b.v)); fahr.forEach((k, i) => pruefe(k, -1 - i, () => b.v))
    }
    if (fahr.length) for (const b of alle) if (b.los && !b.wach) for (const [i, k] of fahr.entries()) if (!b.meide.has(-1 - i) && nahe(b, k)) { let da = false; gegen(b, k, k.wv, () => { da = true }); if (da) wecke(b) }
    const kontakte = []
    for (const a of reg) {
      a.beruehrt = false
      const dazu = (b, wv) => (no, tiefe, p) => {
        const ra = minus(p, a.m), rb = b && minus(p, b.m), rel = punkt(minus(tempoBei(a, ra), b ? tempoBei(b, rb) : wv(p)), no)
        if (b && !b.wach && rel < -0.35) wecke(b)
        const t1 = Math.abs(no[1]) < 0.9 ? qNorm3(kreuz(no, [0, 1, 0])) : [1, 0, 0], t2 = kreuz(no, t1), mit = b?.wach ? b : null
        const steif = (e) => { const x = kreuz(ra, e), y = mit && kreuz(rb, e); return 1 / (a.im + punkt(kreuz(drehe(a, x), ra), e) + (mit ? mit.im + punkt(kreuz(drehe(mit, y), rb), e) : 0)) }
        kontakte.push({ a, b: mit, ra, rb, no, t1, t2, tiefe, k: [steif(no), steif(t1), steif(t2)], l: [0, 0, 0], wv: b && !mit ? () => [0, 0, 0] : wv, p, mu: b ? Math.sqrt(a.reibung * b.reibung) : a.reibung, soll: rel < -0.6 ? -rel * a.prall : 0 })
        a.beruehrt = true
      }
      const still = () => [0, 0, 0]
      if (a.m[1] < a.weit) { if (a.rund) dazu(null, still)([0, 1, 0], a.rund - a.m[1], [a.m[0], 0, a.m[2]]); else for (const p of a.welt) if (p[1] < 0) dazu(null, still)([0, 1, 0], -p[1], p) }
      for (const [i, k] of kaesten.entries()) if (!a.meide.has(i) && nahe(a, k)) gegen(a, k, still, dazu(null, still))
      for (const [i, k] of fahr.entries()) if (!a.meide.has(-1 - i) && nahe(a, k)) gegen(a, k, k.wv, dazu(null, k.wv))
      if (a.paar) for (const b of alle) {
        if (b === a || !b.paar || !b.los || laenge(minus(a.m, b.m)) > a.weit + b.weit) continue
        gegen(a, { m: b.m, h: b.halb, R: b.R }, (p) => tempoBei(b, minus(p, b.m)), dazu(b))
        if (!b.wach) gegen(b, { m: a.m, h: a.halb, R: a.R }, (p) => tempoBei(a, minus(p, a.m)), (no, tiefe, p) => dazu(b)(no.map((x) => -x), tiefe, p))
      }
    }
    const stosse = (c, e, j) => { c.a.v = plus(c.a.v, e, j * c.a.im); c.a.w = plus(c.a.w, drehe(c.a, kreuz(c.ra, e)), j); if (c.b) { c.b.v = plus(c.b.v, e, -j * c.b.im); c.b.w = plus(c.b.w, drehe(c.b, kreuz(c.rb, e)), -j) } }
    for (let r = 0; r < 8; r++) for (const c of kontakte) {
      const rel = () => minus(tempoBei(c.a, c.ra), c.b ? tempoBei(c.b, c.rb) : c.wv(c.p))
      const alt = c.l[0]; c.l[0] = Math.max(0, alt + (c.soll - punkt(rel(), c.no)) * c.k[0]); stosse(c, c.no, c.l[0] - alt)
      for (const [j, e] of [[1, c.t1], [2, c.t2]]) { const g = c.mu * c.l[0], x = c.l[j]; c.l[j] = klemm(x - punkt(rel(), e) * c.k[j], -g, g); stosse(c, e, c.l[j] - x) }
    }
    // push overlaps apart, several times, so that even a row in front of a car finds room
    for (const b of alle) b.ab = [0, 0, 0]
    for (let r = 0; r < 6; r++) for (const c of kontakte) {
      const rest = c.tiefe - 0.001 - punkt(minus(c.a.ab, c.b ? c.b.ab : [0, 0, 0]), c.no); if (rest <= 0) continue
      const z = 0.35 * rest, g = c.b ? c.a.im / (c.a.im + c.b.im) : 1
      c.a.ab = plus(c.a.ab, c.no, z * g); if (c.b) c.b.ab = plus(c.b.ab, c.no, -z * (1 - g))
    }
    for (const b of alle) b.m = plus(b.m, b.ab)
    for (const c of kontakte) if (c.tiefe > 0.015) { c.a.still = 0; if (c.b) c.b.still = 0 }
    for (const b of reg) {
      if (!b.beruehrt) { b.still = 0; continue }
      b.w = b.w.map((x) => x * (1 - (b.rund ? 0.5 : 2.5) * H))
      b.still = punkt(b.v, b.v) + punkt(b.w, b.w) * b.weit * b.weit < 0.004 ? b.still + H : 0
      if (b.still > 0.25) { b.wach = false; b.v = [0, 0, 0]; b.w = [0, 0, 0] }
    }
    if (s % 4 === 0) for (const b of alle) tab[b.i].push([...b.m, ...b.q])
  }
  return tab
}
const qNorm3 = (v) => { const l = laenge(v) || 1; return v.map((x) => x / l) }
/** Intermediate pose from a body's table. */
export function koerperLage(tab, t) { const p = lies(tab, t * 120); return { m: p.slice(0, 3), q: qNorm(p.slice(3)) } }

/** Pendulum on a suspension point that may move: hanging lamp, swing, bag on a walking figure.
 *  Returns a table [tilt x, tilt z] at 120 Hz. */
export function pendel({ laenge: l, winkel = 0, richtung = 0, daempfung = 0.15, start = 0 }, haken, stoesse, dauer) {
  const n = Math.ceil(dauer * 120) + 2, h = 1 / 480, aus = [], a = [-Math.sin(richtung * RAD), -Math.cos(richtung * RAD)].map((x) => x * winkel * RAD), v = [0, 0], c = 0.1 + 4 * daempfung, war = new Set()
  const P = Array.from({ length: n + 8 }, (_, i) => haken((i - 4) / 120)), zug = (i) => minus(plus(P[i + 8], P[i]), P[i + 4].map((x) => 2 * x)).map((x) => x / (4 / 120) ** 2) // over 0.07 s, otherwise every step jerks the pendulum
  for (let i = 0; i < n; i++) {
    aus.push([...a])
    const t = i / 120, b = zug(Math.min(i, n - 1))
    for (const [j, s] of stoesse.entries()) { const w = wucht(s, P[i + 4]); if (!war.has(j) && t >= s.t + w.spaet) { war.add(j); if (w.weg) { v[0] += w.weg[0] * w.k * 2 / Math.max(l, 0.3); v[1] += w.weg[2] * w.k * 2 / Math.max(l, 0.3) } } }
    if (t < start) continue
    for (let r = 0; r < 4; r++) for (const [j, k] of [[0, 0], [1, 2]]) {
      v[j] += (-(G + b[1]) / l * Math.sin(a[j]) - c * v[j] - b[k] / l * Math.cos(a[j])) * h
      a[j] = klemm(a[j] + v[j] * h, -1.4, 1.4); if (Math.abs(a[j]) === 1.4) v[j] = 0
    }
  }
  return aus
}
/** Rotation that brings "down" into the pendulum direction. */
export function pendelDrehung([x, z]) { const d = qNorm3([Math.sin(x), -Math.cos(x) * Math.cos(z), Math.sin(z)]), achse = kreuz([0, -1, 0], d), s = laenge(achse); return s < 1e-9 ? [0, 0, 0, 1] : qAchse(achse, Math.atan2(s, -d[1])) }

// ---------- Swarms: many identical things from one line ----------

export const SCHWAERME = ['bersten', 'treiben', 'gruppe', 'kreisen']
const lebt = (form) => /^(person|animal)\./.test(form)

/** Fixed data per part: size, place, its own rhythm. */
export function schwarmTeile(id, o, seed) {
  const s = o.schwarm, h = saat(seed, id), [bx, by, bz] = s.raum, streu = s.streuung ?? (lebt(o.form) ? 0.07 : 0.4), da = []
  for (let i = 0; i < s.anzahl; i++) {
    const r = saat(h, i), z = (n) => zufall(r, n)
    // spaced places: of twelve proposals take the one farthest from the others
    let platz = null, weit = -1
    for (let k = 0; k < (s.art === 'gruppe' ? (o.an || o.auf ? 60 : 12) : 1); k++) { // space is tight on a tray
      const p = [(z(10 + 3 * k) - 0.5) * bx, s.art === 'gruppe' && !/bird/.test(o.form) && by === 0 ? 0 : (z(11 + 3 * k) - (s.art === 'gruppe' ? 0.5 : 0)) * by, (z(12 + 3 * k) - 0.5) * bz]
      const ab = Math.min(Infinity, ...da.map((d) => laenge(minus(p, d.platz)))); if (ab > weit) { weit = ab; platz = p }
    }
    da.push({ r, z, platz, groesse: 1 + streu * (2 * z(1) - 1), takt: 0.88 + 0.24 * z(2), phase: z(3) })
  }
  return da
}
/** Start velocity and spin of a shard: cone around the direction, the small ones fly farther. */
export function splitter(s, teil) {
  const u = qNorm3(s.richtung ?? [0, 1, 0]), quer = Math.abs(u[1]) < 0.9 ? qNorm3(kreuz(u, [0, 1, 0])) : [1, 0, 0], q2 = kreuz(u, quer)
  const kegel = Math.acos(1 - teil.z(4) * (1 - Math.cos((s.richtung ? 35 : 75) * RAD))), w = TAU * teil.z(5), v = s.tempo * (0.45 + 0.75 * teil.z(6)) / Math.sqrt(teil.groesse)
  return { stoss: plus(plus(u.map((x) => x * Math.cos(kegel) * v), quer, Math.sin(kegel) * Math.cos(w) * v), q2, Math.sin(kegel) * Math.sin(w) * v), drall: [7, 8, 9].map((n) => (teil.z(n) - 0.5) * 26) }
}
/** Pose of a part without physics: {ort, q, fein (size 0..1), kurs, weit (distance covered), tempo}. pfad(t) → {ort, kurs, weit}. */
export function schwarmLage(o, teil, t, pfad) {
  const s = o.schwarm, { r, z, platz, takt, phase } = teil, w = (n, f) => welle(r + n * 7919, t * f + 50 * phase)
  if (s.art === 'treiben') { // runs endlessly through the space, small at the borders so that nothing pops in
    const u = qNorm3(s.richtung ?? [0, -1, 0]), v = s.tempo * takt * (0.7 + 0.6 * z(4)), hub = Math.min(0.35, 0.25 * s.tempo), mitte = pfad(t).ort
    let fein = 1
    const p = s.raum.map((b, k) => {
      const unten = k === 1 ? 0 : -b / 2, x = platz[k] - unten + u[k] * v * (t - s.start) + hub * w(k + 1, 0.8 * takt)
      if (b < 1e-6) return 0
      const y = ((x % b) + b) % b; fein = Math.min(fein, glatt(Math.min(y, b - y) / (0.06 * b))); return y + unten
    })
    return { ort: plus(mitte, p), q: qMal(qAchse([z(5) - 0.5, z(6) - 0.5, z(7) - 0.5], TAU * phase + t * (1 + 5 * z(8)) * Math.min(1.5, 0.5 + s.tempo * 0.3)), qAchse([0, 1, 0], TAU * z(9))), fein, kurs: 0, weit: 0, tempo: v }
  }
  if (s.art === 'kreisen') {
    const sinn = z(4) < 0.85 ? 1 : -1, R = 0.55 + 0.45 * Math.sqrt(z(5)), rx = s.raum[0] / 2 * R, rz = s.raum[2] / 2 * R, bogen = Math.max(0.2, (rx + rz) / 2), a = TAU * phase + sinn * s.tempo * takt / bogen * t + 0.25 * w(1, 0.3)
    const m = pfad(t).ort, ort = [m[0] + rx * Math.cos(a), m[1] + s.raum[1] * klemm(z(6) + 0.18 * w(2, 0.35)), m[2] + rz * Math.sin(a)], kurs = Math.atan2(sinn * rx * Math.sin(a), -sinn * rz * Math.cos(a))
    const neigung = klemm(s.tempo * s.tempo / (G * bogen), 0, 0.9) * sinn
    return { ort, q: qMal(qAchse([0, 1, 0], kurs), qAchse([0, 0, 1], lebt(o.form) && !/bird/.test(o.form) ? 0 : -neigung)), fein: 1, kurs, weit: s.tempo * takt * t, tempo: s.tempo }
  }
  // group: each in its own place, with its own delay on the same path
  const verzug = (z(4) - 0.5) * 0.7, p = pfad(t - verzug), geht = p.tempo > 0.1, fliegt = /^[a-z]+\.(bird|plane|cloud|balloon)$/.test(o.form), eigen = fliegt ? 0.12 : geht ? 0.05 : 0
  const c = Math.cos(p.kurs), si = Math.sin(p.kurs), [x, y, k] = platz.map((q, j) => q + s.raum[j] * eigen * w(j + 1, 0.35))
  const kurs = p.kurs + (lebt(o.form) ? (geht ? 0.1 * w(4, 0.3) : (z(5) - 0.5) * 0.9 + 0.12 * w(4, 0.2)) : /^pr/.test(o.form) && !geht ? TAU * z(6) : 0)
  return { ort: [p.ort[0] + x * c + k * si, p.ort[1] + y, p.ort[2] - x * si + k * c], q: qAchse([0, 1, 0], kurs), fein: 1, kurs, weit: p.weit * takt + 3 * phase, tempo: p.tempo }
}

// ---------- Check fields ----------

export const FELDER = {
  tempo: ['von', 'bis', 'faktor', 'rampe'], stoss: ['t', 'ort', 'staerke', 'reichweite'], schaut: ['t', 'ziel'],
  physik: ['art', 'start', 'stoss', 'drall', 'ziel', 'dauer', 'prall', 'reibung', 'masse', 'laenge', 'winkel', 'richtung', 'daempfung'],
  schwarm: ['art', 'anzahl', 'raum', 'tempo', 'richtung', 'start', 'streuung']
}
export const TEILE = ['kopf', 'rumpf', 'ruecken', 'hand_l', 'hand_r']
/** "an": "frau.handR" is the short form of an + teil. */
export const anTrennen = (o) => { if (typeof o?.an !== 'string' || !o.an.includes('.')) return o; const [an, teil] = o.an.split('.'); return { ...o, an, teil: { handL: 'hand_l', handR: 'hand_r' }[teil] ?? teil } }
const NUR = { koerper: ['stoss', 'drall', 'ziel', 'dauer', 'prall', 'reibung', 'masse'], pendel: ['laenge', 'winkel', 'richtung', 'daempfung'] }
const VORGABE = { bersten: { raum: [0.4, 0.4, 0.4], tempo: 7 }, treiben: { raum: [12, 5, 12], tempo: 1 }, gruppe: { raum: [6, 0, 4] }, kreisen: { raum: [8, 2, 8], tempo: 4 } }
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x), istPunkt = (p) => Array.isArray(p) && p.length === 3 && p.every(istZahl)
const bereich = (o, wo, fehler) => (k, von, bis) => { if (o[k] !== undefined && !(istZahl(o[k]) && o[k] >= von && o[k] <= bis)) fehler.push(wo + '.' + k + ': number ' + von + ' to ' + bis) }
export const pruefeLeben = (o, wo, fehler) => bereich(o, wo, fehler)('leben', 0, 2)
export function pruefeVerlauf(k, wo, fehler) {
  if (k.verlauf !== undefined && !VERLAEUFE.includes(k.verlauf)) fehler.push(wo + '.verlauf: ' + VERLAEUFE.join(' | '))
  if (k.durch !== undefined && typeof k.durch !== 'boolean') fehler.push(wo + '.durch: true or false')
}

/** Surface of the carrier in the group's axes, without the margin a part needs itself: that way eight loaves sit on the tray and not in the air beside it. */
function flaeche(o, u) {
  const zahl = (x, sonst) => istZahl(x) ? Math.abs(x) : sonst, mal = (x, i) => zahl(Array.isArray(x.groesse) ? x.groesse[i] : x.groesse, 1)
  if (o.teil || /^person\.|^skelett$/.test(u.form)) return [0.25, 0, 0.25]
  const [b, t] = [1, 2].map((i) => (MASSE[u.form]?.[i] ?? 0.6) * mal(u, i === 1 ? 0 : 2)), quer = o.auf && Math.abs(Math.sin((zahl(u.blick, 0) - zahl(o.blick, 0)) * RAD)) > 0.7
  return (quer ? [t, 0, b] : [b, 0, t]).map((x, i) => i === 1 ? 0 : Math.max(0, 0.96 * x - (MASSE[o.form]?.[i === 0 ? 1 : 2] ?? 0) * mal(o, i)))
}
/** Check and resolve the new fields of an object. h: {fehler, hinweise, felder, inZeit, objekte (raw), leben (of the scene)} */
export function pruefeDynamik(o, wo, { fehler, hinweise, felder, inZeit, objekte, leben }) {
  const aus = {}, person = typeof o.form === 'string' && o.form.startsWith('person.'), skelett = o.form === 'skelett', da = (x) => typeof x === 'string' && Object.hasOwn(objekte, x)
  pruefeLeben(o, wo, fehler)
  const lebt = o.leben ?? (o.schwarm ? leben || 1 : leben)
  if (lebt > 0) aus.leben = lebt
  if (o.teil !== undefined) {
    const u = objekte[o.an]?.form, griffe = GRIFFE[u]
    if (griffe) { if (!Object.hasOwn(griffe, o.teil)) fehler.push(wo + '.an: "' + o.an + '.' + o.teil + '" does not exist, griffe in the file: ' + (Object.keys(griffe).join(', ') || 'none')) }
    else if (!TEILE.includes(o.teil)) fehler.push(wo + '.teil: ' + TEILE.join(' | '))
    if (!(griffe || u === 'skelett' || u?.startsWith?.('person.')) || objekte[o.an].schwarm) fehler.push(wo + '.teil: only together with "an" on a person')
  } else if (da(o.an) && objekte[o.an].form?.startsWith?.('person.') && (objekte[o.an].leben ?? leben) > 0 && o.ort?.[1] > 0.5) hinweise.push(wo + ': hangs rigidly on "' + o.an + '" and does not follow head and hands. Better "an": "' + o.an + '.handR" (handL, kopf, ruecken, rumpf)')
  if (o.schaut !== undefined) {
    const ziel = (z, w) => { const [id, griff, mehr] = typeof z === 'string' ? z.split('.') : []; if (!(z === 'kamera' || da(z) || istPunkt(z) || (griff && mehr === undefined && da(id) && Object.hasOwn(GRIFFE[objekte[id].form] ?? {}, griff)) || (z === null && w.endsWith('.ziel')))) fehler.push(w + ': object, [x, y, z] or "kamera"') }
    if (!person && !skelett) fehler.push(wo + '.schaut: only for people')
    if (Array.isArray(o.schaut) && !istPunkt(o.schaut)) {
      aus.schaut = o.schaut.map((s, i) => { const w = wo + '.schaut[' + i + ']'; if (!felder(s, 'schaut', w)) return {}; ziel(s.ziel, w + '.ziel'); return { t: inZeit(s.t ?? 0, w + '.t'), ziel: s.ziel } })
      if (aus.schaut.some((s, i) => i && !(s.t > aus.schaut[i - 1].t))) fehler.push(wo + '.schaut: times must rise')
    } else { ziel(o.schaut, wo + '.schaut'); aus.schaut = [{ t: 0, ziel: o.schaut }] }
  }
  if (o.physik !== undefined && felder(o.physik, 'physik', wo + '.physik')) {
    const p = o.physik, wp = wo + '.physik', art = p.art ?? 'koerper', zahl = bereich(p, wp, fehler)
    if (skelett || o.schwarm !== undefined || /^env\./.test(o.form)) fehler.push(wp + ': not with skelett, schwarm and env.*')
    if (!NUR[art]) fehler.push(wp + '.art: koerper | pendel')
    else for (const [a, ks] of Object.entries(NUR)) if (a !== art) for (const k of ks) if (p[k] !== undefined) fehler.push(wp + '.' + k + ': only with art "' + a + '"')
    for (const k of ['stoss', 'drall']) if (p[k] !== undefined && !istPunkt(p[k])) fehler.push(wp + '.' + k + ': [x, y, z] in ' + (k === 'stoss' ? 'meters' : 'degrees') + ' per second')
    if (p.stoss && istPunkt(p.stoss) && laenge(p.stoss) > 100) fehler.push(wp + '.stoss: at most 100 m/s')
    if (p.ziel !== undefined && !(da(p.ziel) || istPunkt(p.ziel))) fehler.push(wp + '.ziel: object or [x, y, z]')
    if ((p.ziel === undefined) !== (p.dauer === undefined)) fehler.push(wp + ': "ziel" and "dauer" belong together (where to, in how many seconds)')
    if (p.ziel !== undefined && p.stoss !== undefined) fehler.push(wp + ': "ziel" or "stoss", not both')
    zahl('dauer', 0.1, 10); zahl('prall', 0, 0.95); zahl('reibung', 0, 2); zahl('masse', 0.01, 1e5); zahl('laenge', 0.05, 50); zahl('winkel', 0, 80); zahl('richtung', -360, 360); zahl('daempfung', 0, 1)
    if (art === 'koerper' && p.start === undefined && (o.an !== undefined || o.weg?.length > 1)) fehler.push(wp + '.start: required when the object is carried before or has a path')
    aus.physik = { ...p, art, ...(p.start !== undefined ? { start: inZeit(p.start, wp + '.start') } : {}) }
  }
  if (o.schwarm !== undefined && felder(o.schwarm, 'schwarm', wo + '.schwarm')) {
    const s = o.schwarm, ws = wo + '.schwarm', zahl = bereich(s, ws, fehler), viel = /^(person|animal|vehicle|furniture|code)\./.test(o.form) || DINGE[o.form?.slice?.(5)]?.dreiecke > 1000 ? 60 : 300, n = s.anzahl ?? 20
    if (skelett || /^env\./.test(o.form)) fehler.push(ws + ': not with skelett and env.*')
    if (!SCHWAERME.includes(s.art)) fehler.push(ws + '.art: ' + SCHWAERME.join(' | '))
    if (!(Number.isInteger(n) && n >= 1 && n <= viel)) fehler.push(ws + '.anzahl: whole number 1 to ' + viel)
    if (s.raum !== undefined && !(istPunkt(s.raum) && s.raum.every((x) => x >= 0 && x <= 500))) fehler.push(ws + '.raum: [width, height, depth] in meters from 0')
    if (s.richtung !== undefined && !(istPunkt(s.richtung) && laenge(s.richtung) > 1e-6)) fehler.push(ws + '.richtung: [x, y, z], not zero')
    if (s.richtung !== undefined && !['bersten', 'treiben'].includes(s.art)) fehler.push(ws + '.richtung: only with bersten and treiben')
    if (s.start !== undefined && s.art !== 'bersten') fehler.push(ws + '.start: only with bersten')
    if (s.tempo !== undefined && s.art === 'gruppe') fehler.push(ws + '.tempo: a gruppe moves via "weg"')
    zahl('tempo', 0, 60); zahl('streuung', 0, 0.9)
    const u = s.art === 'gruppe' && !(o.weg?.length > 1) && [o.an, o.auf].filter(da).map((x) => objekte[x])[0], platz = u && !u.schwarm && !u.kulisse && typeof u.form === 'string' && typeof o.form === 'string' ? flaeche(o, u) : null
    if (platz && istPunkt(s.raum) && !/bird|plane|cloud|balloon/.test(o.form) && [0, 2].some((i) => s.raum[i] > platz[i] + 0.3)) hinweise.push(`${ws}.raum: wider than "${o.an ?? o.auf}", parts float beside it. Without "raum" the group stays on the carrier`)
    if (platz && s.raum === undefined && platz[0] < 0.05 && platz[2] < 0.05 && s.anzahl > 1) hinweise.push(`${ws}: "${o.an ?? o.auf}" is too small for ${s.anzahl} parts, they intersect: use smaller ones, fewer, or set "raum"`)
    aus.schwarm = { ...VORGABE[s.art], ...(platz ? { raum: platz } : {}), ...s, anzahl: n, start: s.start === undefined ? 0 : inZeit(s.start, ws + '.start') }
  }
  return aus
}
export function pruefeStoesse(roh, { fehler, felder, inZeit }) {
  if (roh === undefined) return []
  if (!Array.isArray(roh) || roh.length > 8) { fehler.push('stoesse: list of at most 8'); return [] }
  return roh.map((s, i) => {
    const w = 'stoesse[' + i + ']'
    if (!felder(s, 'stoss', w)) return null
    if (s.ort !== undefined && !istPunkt(s.ort)) fehler.push(w + '.ort: [x, y, z] in meters')
    const zahl = bereich(s, w, fehler); zahl('staerke', 0.02, 3); zahl('reichweite', 0.5, 200)
    if (s.t === undefined) fehler.push(w + '.t: missing')
    return { staerke: 1, reichweite: 15, ...s, t: inZeit(s.t ?? 0, w + '.t') }
  })
}
/** Time curve of the scene: null or {kurve, bilder, film, handlung}. Given in action time; the film gets longer or shorter. */
export function pruefeTempo(roh, { fehler, felder, zeit, sekunden, fps, fenster }) {
  if (roh === undefined) return null
  if (!Array.isArray(roh) || !roh.length || roh.length > 8) { fehler.push('tempo: list of 1 to 8 sections'); return null }
  const n = fehler.length, liste = roh.map((s, i) => {
    const w = 'tempo[' + i + ']'
    if (!felder(s, 'tempo', w)) return null
    const zahl = bereich(s, w, fehler), von = zeit(s.von ?? 0, w + '.von'), bis = zeit(s.bis ?? sekunden, w + '.bis')
    if (s.faktor === undefined) fehler.push(w + '.faktor: missing (0.25 = four times slower, 3 = three times faster)')
    zahl('faktor', 0.05, 10); zahl('rampe', 0, 5)
    if (!(von >= 0 && bis > von && bis <= sekunden + 1e-6)) fehler.push(w + ': "von" before "bis", both within 0 to ' + sekunden + ' s')
    return { von, bis, faktor: s.faktor, rampe: s.rampe ?? Math.min(0.15, (bis - von) / 4) }
  })
  if (fehler.length > n) return null
  if (liste.some((s, i) => i && s.von < liste[i - 1].bis - 1e-9)) { fehler.push('tempo: sections in order, without overlap'); return null }
  const kurve = zeitkurve(liste), bilder = Math.max(1, Math.ceil((filmzeit(kurve, sekunden) * fps - 0.01) / 8)) * 8 + 1, film = (bilder - 1) / fps
  if (film > 20.4 && !fenster) { fehler.push('tempo: the film would be ' + film.toFixed(1) + ' s long, at most 20. Shorten the section or bring faktor closer to 1'); return null }
  return { kurve, bilder, film, handlung: handlungszeit(kurve, film) }
}
