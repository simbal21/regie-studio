// Life in the world: wind, airstream, fluttering, traffic, passers-by, shy animals, puddles, steam.
// Pure functions without Three.js, fixed by time and seed. Time = action time in seconds.
// Angles in scene fields in degrees like "blick" (0 faces -z), "kurs" in results in radians.
import { klemm, kurz, lies, saat, splitter, welle, zufall } from './dynamik.js'
import { MASSE } from '../szene/formen.js'

const RAD = Math.PI / 180, TAU = Math.PI * 2, G = 9.81
const glatt = (u) => { u = klemm(u); return u * u * u * (u * (6 * u - 15) + 10) }
const mix = (a, b, s) => a + (b - a) * s
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x), istPunkt = (p) => Array.isArray(p) && p.length === 3 && p.every(istZahl)
const rest = (x, m) => ((x % m) + m) % m
/** Horizontal direction [x, z] for a heading, and back. */
export const vorwaerts = (k) => [-Math.sin(k), -Math.cos(k)]
export const kursVon = (x, z) => Math.atan2(-x, -z)
const hochachse = (k) => [0, Math.sin(k / 2), 0, Math.cos(k / 2)]

// ---------- Wind ----------

/** Wind in m/s at "staerke" 1. */
export const WIND_MS = 3.5
/** Scene field "wind" (number or {staerke, richtung, boeen}) to the field that windBei needs. Without a value, a light gusty wind (about 1.5 to 3 m/s) across the picture. */
export function windFeld(roh, seed = 1) {
  const w = typeof roh === 'number' ? { staerke: roh } : roh ?? {}, s = saat(seed, 'wind')
  return { staerke: w.staerke ?? 0.6, richtung: w.richtung ?? Math.round((zufall(s, 1) < 0.5 ? 90 : -90) + (zufall(s, 2) - 0.5) * 60), boeen: w.boeen ?? 0.45, saat: s }
}
/** Smooth noise over two axes, -1..1. */
function feld(s, x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = glatt(x - i), v = glatt(y - j), h = (a, b) => zufall(s, a * 7919 + b * 104729)
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v) * 2 - 1
}
/** Air movement [x, z] in m/s at a place at time t. The gusts travel with the wind: downwind the same one arrives later. */
export function windBei(w, ort, t) {
  if (!(w?.staerke > 0)) return [0, 0]
  const x = ort[0], z = ort[ort.length - 1], k = w.richtung * RAD, [dx, dz] = vorwaerts(k), v0 = WIND_MS * w.staerke
  const lauf = (x * dx + z * dz) / Math.max(2.5, v0), a = t - lauf, q = x * dz - z * dx // a: when this air was at the origin
  const boe = klemm(1.6 * (0.65 * feld(w.saat, a / 2.1, q / 6) + 0.35 * feld(w.saat + 1, (t - 0.65 * lauf) / 0.73 + 5.3, q / 2.6 + 0.7)), -1, 1) // the small eddies are faster, the gust changes shape
  const v = v0 * (1 + (0.12 + 0.88 * w.boeen) * boe * (boe > 0 ? 1.2 : 0.8))
  const [ex, ez] = vorwaerts(k + (0.1 + 0.4 * w.boeen) * feld(w.saat + 2, a / 1.6 + 2.1, q / 4))
  return [ex * v, ez * v]
}

// ---------- Airflow ----------

const spuren = new WeakMap(), TEILSTUECKE = 24
function nachlauf(bw, t) { // remember the last track: many points ask for the same frame
  const alt = spuren.get(bw); if (alt?.t === t) return alt
  const l = bw.groesse[2], tau = klemm(0.25 + 0.2 * Math.sqrt(l), 0.3, 1.2), dt = 3 * tau / TEILSTUECKE
  const neu = { t, tau, dt, p: Array.from({ length: TEILSTUECKE + 1 }, (_, i) => bw.bahn(t - i * dt)) }
  spuren.set(bw, neu); return neu
}
/** Air [x, z] that a mover displaces and drags along at a place. beweger: {bahn: t → [x, y, z] (foot point) or null, groesse: [width, height, length]}, or a list of these. */
export function fahrtwind(beweger, ort, t) {
  if (Array.isArray(beweger)) return beweger.reduce((s, b) => { const v = fahrtwind(b, ort, t); return [s[0] + v[0], s[1] + v[1]] }, [0, 0])
  const [b, h, l] = beweger.groesse, R = 0.5 * Math.sqrt(b * h) + 0.2, c = klemm(0.3 + 0.15 * Math.sqrt(b * h), 0.3, 0.9), { p, tau, dt } = nachlauf(beweger, t)
  let sx = 0, sz = 0, staerkste = 0, stossX = 0, stossZ = 0
  for (let i = 0; i < TEILSTUECKE; i++) {
    const a = p[i], e = p[i + 1]; if (!a || !e) continue
    const vx = (a[0] - e[0]) / dt, vz = (a[2] - e[2]) / dt, v = Math.hypot(vx, vz); if (v < 0.05) continue
    const fx = vx / v, fz = vz / v, mx = (a[0] + e[0]) / 2, mz = (a[2] + e[2]) / 2, halb = l / 2 + v * dt / 2
    const laengs = klemm((ort[0] - mx) * fx + (ort[2] - mz) * fz, -halb, halb), nx = ort[0] - mx - fx * laengs, nz = ort[2] - mz - fz * laengs, quer = Math.hypot(nx, nz)
    const d = Math.hypot(Math.max(0, quer - b / 2), Math.max(0, a[1] - ort[1], ort[1] - a[1] - h)), nah = 1 / (1 + (d / R) ** 2) ** 2, alter = (i + 0.5) * dt
    const g = nah * Math.exp(-alter / tau) * (0.4 + 0.6 * (1 - Math.exp(-alter / 0.12)))
    sx += g * vx; sz += g * vz; staerkste = Math.max(staerkste, g * v)
    if (i === 0 && quer > 1e-6) { const druck = 0.4 * c * v * nah * klemm(quer / 0.3); stossX = nx / quer * druck; stossZ = nz / quer * druck }
  }
  const n = Math.hypot(sx, sz), x = (n > 1e-9 ? sx / n * c * staerkste : 0) + stossX, z = (n > 1e-9 ? sz / n * c * staerkste : 0) + stossZ, k = Math.min(1, 20 / (Math.hypot(x, z) || 1))
  return [x * k, z * k]
}
/** Wind that someone feels through their own movement, for hair and coat: windBei(...) plus this. */
export function gegenwind(bahnVon, t) { const a = bahnVon(t - 0.05), b = bahnVon(t + 0.05); return [(a[0] - b[0]) / 0.1, (a[2] - b[2]) / 0.1] }

// ---------- Fluttering: cloth, flag, foliage, hanging things ----------

// b, h: usual dimensions · w0: wind in m/s that deflects by 45° · d: damping · f: natural frequency in Hz (without: pendulum from h) · c: speed of the waves in m/s · rip: ripples in m
const SCHWUNG = {
  waesche: { b: 0.9, h: 0.7, w0: 5, d: 0.16, c: 2.2, rip: 0.045 },
  vorhang: { b: 1.2, h: 2.2, w0: 6, d: 0.3, c: 2.5, rip: 0.035 },
  volant: { b: 2.5, h: 0.2, w0: 4.5, d: 0.18, c: 1.5, rip: 0.022 },
  plakat: { b: 0.7, h: 1, w0: 6, d: 0.25, f: 1.8, c: 2.5, rip: 0 },
  fahne: { b: 0.9, h: 1.4, w0: 3.5, d: 0.35, f: 0.8, c: 3, rip: 0.11 },
  zweig: { b: 0.6, h: 0.9, w0: 9, d: 0.12, f: 1.1, c: 4, rip: 0.012 },
  laub: { b: 0.4, h: 0.3, w0: 6, d: 0.12, f: 1.7, c: 3, rip: 0.022 },
  lampe: { b: 0.3, h: 0.6, w0: 11, d: 0.035, rip: 0 },
  schild: { b: 0.8, h: 0.5, w0: 8, d: 0.07, rip: 0 },
  kabel: { b: 6, h: 0, w0: 9, d: 0.08, rip: 0 },
  haar: { b: 0.2, h: 0.25, w0: 4.5, d: 0.25, f: 1.6, c: 2, rip: 0.012 },
  mantel: { b: 0.5, h: 0.6, w0: 7, d: 0.3, c: 2.5, rip: 0.025 }
}
export const SCHWINGARTEN = Object.keys(SCHWUNG)
const TAKT = 60, VORLAUF = 5, tabellen = new WeakMap()
const durchhang = (b) => klemm(0.035 * b, 0.03, 0.6)

/** Deflection over time as a table at 60 Hz from -5 s, sluggish and swinging on. Grows only toward the end, earlier values stay. */
function schwingung(art, s, wind, kurs, b, h) {
  const je = tabellen.get(wind) ?? tabellen.set(wind, new Map()).get(wind), name = [art, s, kurs, b, h].join()
  let tab = je.get(name); if (tab) return tab
  const a = SCHWUNG[art], om = a.f ? TAU * a.f : art === 'kabel' ? Math.min(9, Math.sqrt(G / (0.8 * durchhang(b)))) : art === 'lampe' ? Math.sqrt(G / h) : Math.min(14, Math.sqrt(1.5 * G / h))
  const [vx, vz] = vorwaerts(kurs * RAD), fahne = art === 'fahne', zeilen = []
  let n = 0, nv = 0, u = 0, uv = 0, phase = 40 * zufall(s, 3), dreh = 0, drehv = 0, haeng = Math.PI / 2, haengv = 0, lift = 0, liftv = 0
  const feder = (x, v, soll, w, d) => { v += (w * w * (soll - x) - 2 * d * w * v) / TAKT; return [x + v / TAKT, v] }
  const zeile = (i) => {
    const t = i / TAKT - VORLAUF, [wx, wz] = wind(t), tempo = Math.hypot(wx, wz)
    // cloth: n = forward out of the surface, u = along the edge. Flag: n = across, u = in rest direction
    const wn = fahne ? wz * vx - wx * vz : wx * vx + wz * vz, wu = fahne ? wx * vx + wz * vz : wx * vz - wz * vx
    const soll = (q, m) => Math.atan(q * Math.abs(q) / (a.w0 * a.w0)) + 0.015 * welle(s + m, t * 1.3);
    [n, nv] = feder(n, nv, soll(wn, 11), om, a.d); [u, uv] = feder(u, uv, soll(wu, 12), om * 1.13, a.d)
    if (fahne) {
      if (tempo > 0.3) [dreh, drehv] = feder(dreh, drehv, dreh + kurz(Math.atan2(wn, wu) - dreh), 4, 0.7)
      else [dreh, drehv] = feder(dreh, drehv, dreh, 4, 0.7);
      [haeng, haengv] = feder(haeng, haengv, Math.atan2(a.w0 * a.w0, tempo * tempo), 5, a.d)
    }
    if (art === 'plakat') [lift, liftv] = feder(lift, liftv, klemm(0.15 + (tempo / a.w0) ** 2, 0, 1.4), om, a.d)
    phase += klemm(0.5 + (fahne ? 0.35 : 0.22) * tempo, 0, fahne ? 3.6 : 2.6) / TAKT
    zeilen.push([n, u, tempo, phase, dreh, haeng, lift, wu])
  }
  tab = { bei: (t) => { const x = (klemm(t, -VORLAUF, 120) + VORLAUF) * TAKT; while (zeilen.length <= Math.ceil(x) + 1) zeile(zeilen.length); return lies(zeilen, x) } }
  je.set(name, tab); return tab
}
/** Deformation of a surface at time t: (u, v) → [du, dv, dn] in meters, for offsetting the vertices.
 *  u runs along the fixed edge (0..breite, to the right seen from the front), v away from it (0..hoehe, downward for cloth), n points forward.
 *  fahne: edge = mast, u downward, v horizontal in direction "kurs", n across. kabel: dv contains the sag.
 *  wind: t → [x, z] in m/s, reuse the same function per object (the table depends on it). kurs: where the front faces, degrees, 180 = +z. */
export function flattern(art, s, wind, t, { breite, hoehe, kurs = 180 } = {}) {
  const a = SCHWUNG[art]; if (!a) throw new Error('flattern: ' + SCHWINGARTEN.join(' | '))
  const b = Math.max(breite ?? a.b, 0.01), h = art === 'kabel' ? 0 : Math.max(hoehe ?? a.h, 0.02), tab = schwingung(art, s, wind, kurs, b, h), jetzt = tab.bei(t)
  const kraft = (m) => klemm(m[2] / 4, 0.06, 1.6), seite = 0.22 * klemm(jetzt[7] / 3, -1, 1) // the gust runs along the edge: later, u by u
  return (u, v) => {
    const q = klemm(u / b), p = h ? klemm(v / h) : 0
    if (art === 'lampe') return [v * Math.sin(jetzt[1]), v * (Math.cos(jetzt[0]) * Math.cos(jetzt[1]) - 1), v * Math.sin(jetzt[0])]
    if (art === 'schild') return [0, v * (Math.cos(jetzt[0]) - 1), v * Math.sin(jetzt[0])]
    if (art === 'kabel') { const bauch = 4 * q * (1 - q), d = durchhang(b); return [0, d * bauch * Math.cos(jetzt[0]), d * (bauch * Math.sin(jetzt[0]) + 0.18 * Math.sin(TAU * q) * welle(s + 1, jetzt[3]))] }
    if (art === 'plakat') { // one corner is loose and only folds forward
      const links = zufall(s, 1) < 0.5, unten = zufall(s, 2) < 0.75, R = 0.5 * Math.min(b, h), d = (Math.abs(u - (links ? 0 : b)) + Math.abs(v - (unten ? h : 0))) * Math.SQRT1_2, weit = Math.max(0, R - d) // straight kink across the corner
      if (!weit) return [0, 0, 0]
      const th = klemm(jetzt[6] + 0.35 * kraft(jetzt) * welle(s + 7, jetzt[3] * 1.6 - d * 5), 0, 1.9) * Math.sqrt(weit / R), ein = weit * (1 - Math.cos(th)) * Math.SQRT1_2
      return [links ? ein : -ein, unten ? -ein : ein, weit * Math.sin(th)]
    }
    if (art === 'fahne') {
      const m = tab.bei(t - v / a.c), A = Math.min(a.rip, 0.09 * h) * klemm(m[2] / 4, 0.12, 1.3) * p, cd = Math.cos(m[5])
      return [v * Math.sin(m[5]) + 0.35 * A * welle(s + 2, m[3] * 0.8 - v / (0.5 * h) + u * 1.3), v * (cd * Math.cos(m[4]) - 1), v * cd * Math.sin(m[4]) + A * welle(s + 1, m[3] - v / (0.33 * h) + u * 0.9)]
    }
    const m = tab.bei(t - v / a.c - (u - b / 2) * seite)
    if (art === 'zweig' || art === 'laub') { // cantilever: more on the outside, each shoot a bit different, leaves tremble
      const eigen = 0.75 + 0.5 * welle(s + 8, u * 1.9 + v * 0.7), zitter = a.rip * kraft(m) * p
      const dn = v * p * 0.45 * Math.sin(m[0]) * eigen + zitter * welle(s + 1, m[3] * 1.5 + u * 9.7 + v * 7.1), du = v * p * 0.45 * Math.sin(m[1]) * eigen + 0.7 * zitter * welle(s + 2, m[3] * 1.3 + u * 6.3 - v * 8.9)
      return [du, -(dn * dn + du * du) / (2 * Math.max(v, 0.1)), dn]
    }
    const tief = 0.35 + 0.425 * p, eigen = art === 'volant' ? 1 + 0.3 * welle(s + 6, u / 0.55 + m[3] * 0.4) : art === 'haar' ? 1 + 0.35 * welle(s + 9, u * 18) : 1 // more at the bottom than at the top
    const th = klemm(m[0] * tief * eigen, -1.45, 1.45), phi = klemm(m[1] * tief, -1.2, 1.2), fest = art === 'waesche' ? 1 - (1 - p) * (1 - Math.sin(Math.PI * q)) : 1
    let du = fest * 0.6 * v * Math.sin(phi), dv = fest * v * (Math.cos(th) * Math.cos(phi) - 1)
    let dn = fest * (v * Math.sin(th) + a.rip * p ** 1.2 * kraft(m) * welle(s + 1, m[3] * 1.4 - v / 0.28 + u / 0.45))
    if (art === 'waesche') { // two clips: the edge between them sags and sways, the middle billows
      const leine = 0.05 * b * Math.sin(Math.PI * q) * (1 - p)
      dv += leine * Math.cos(jetzt[0]); dn += leine * Math.sin(jetzt[0]) + 0.14 * h * Math.sin(m[0]) * Math.sin(Math.PI * q) * Math.sin(Math.PI * 0.85 * p)
    } else if (art === 'vorhang') dn += 0.035 * Math.sqrt(p) * Math.sin(TAU * (u / 0.3 + 0.35 * welle(s + 4, u * 1.7))) * (1 + 0.3 * welle(s + 5, m[3] * 0.5 + u))
    return [du, dv, dn]
  }
}

// ---------- Traffic ----------

export const MENGEN = ['verkehr', 'passanten']
const FAHRT = { bicycle: 4.5, motorcycle: 11, bus: 8, truck: 8, tank: 4, train: 16 }
const DT = 1 / 30

/** Polyline with rounded corners (up to 6 m before and after the point), with arc length. Outside it continues straight. */
function strecke(punkte) {
  const lang = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), zu = (a, b, s) => a.map((x, k) => mix(x, b[k], s)), dicht = [punkte[0]]
  for (let i = 1; i < punkte.length - 1; i++) {
    const p = punkte[i], vor = punkte[i - 1], nach = punkte[i + 1], a = lang(vor, p), b = lang(p, nach), r = Math.min(6, a / 2, b / 2)
    const von = zu(p, vor, r / (a || 1)), bis = zu(p, nach, r / (b || 1))
    for (let j = 0; j <= 16; j++) dicht.push(zu(zu(von, p, j / 16), zu(p, bis, j / 16), j / 16))
  }
  dicht.push(punkte.at(-1))
  const T = [0]; for (let i = 1; i < dicht.length; i++) T.push(T[i - 1] + lang(dicht[i - 1], dicht[i]))
  const L = Math.max(T.at(-1), 0.1)
  const ort = (s) => { let i = 0, j = T.length - 1; while (j - i > 1) { const k = (i + j) >> 1; if (T[k] <= s) i = k; else j = k } return zu(dicht[i], dicht[j], (s - T[i]) / (T[j] - T[i] || 1)) }
  return { L, ort, kurs: (s) => { const a = ort(s - 0.6), b = ort(s + 0.6); return kursVon(b[0] - a[0], b[2] - a[2]) } }
}
/** Vehicles or bikes on a line: {anzahl, tempo, linie?} in o.schwarm. Without linie a straight line through ort in direction blick, 60 m or the largest value from raum.
 *  Ring traffic, visible only on the line: its ends belong outside the picture. anzahl = roughly how many are on it at once, the list is longer.
 *  Everyone keeps distance (IDM), nobody overtakes. At driving speed about L / (length + 2 + 0.4 · tempo) fit on the line, anzahl shows no more. */
export function verkehrTeile(id, o, seed, { dauer = 10, linie, hindernisse = [] } = {}) {
  const s = o.schwarm, h = saat(seed, id), art = o.form.split('.')[1], rad = art === 'bicycle', tempo = s.tempo ?? FAHRT[art] ?? 9
  const [rx, rz] = vorwaerts((o.blick ?? 0) * RAD), halb = Math.max(s.raum?.[0] ?? 0, s.raum?.[2] ?? 0, 0) / 2 || 30, ort = o.ort ?? [0, 0, 0]
  const weg = strecke(s.linie ?? linie ?? [[ort[0] - rx * halb, ort[1], ort[2] - rz * halb], [ort[0] + rx * halb, ort[1], ort[2] + rz * halb]])
  const zugleich = s.anzahl ?? Math.min(4, Math.max(1, Math.floor(weg.L / ((MASSE[o.form]?.[2] ?? 4.5) + 2 + 0.4 * tempo))))
  const rand = weg.L + Math.max(20, 0.25 * weg.L), n = Math.max(1, Math.min(60, Math.round(zugleich * rand / weg.L))), dicht = klemm((weg.L / zugleich - (MASSE[o.form]?.[2] ?? 4.5) - 2) / (1.7 * tempo), 0.4, 1.3) // following time by density: in dense traffic one drives closer
  const wagen = Array.from({ length: n }, (_, i) => {
    const r = saat(h, i), z = (k) => zufall(r, k), groesse = (o.groesse ?? 1) * (1 + (s.streuung ?? 0.04) * (2 * z(1) - 1))
    return { r, z, groesse, lang: (MASSE[o.form]?.[2] ?? 4.5) * groesse, v0: tempo * (0.9 + 0.2 * z(2)), T: dicht * (0.7 + 0.6 * z(3)), a: rad ? 0.8 + 0.6 * z(4) : 1.3 + 1.3 * z(4), b: rad ? 2 : 2.2 + z(5), s0: rad ? 0.7 + 0.8 * z(6) : 1.2 + 2 * z(6), tab: [] }
  })
  const eng = wagen.reduce((q, w) => q + w.lang + w.s0 + 1, 0), P = Math.max(rand, eng * 1.3)
  const anteil = wagen.map((w) => 0.15 - Math.log(1 - 0.98 * w.z(7))), summe = anteil.reduce((q, x) => q + x, 0) // irregular gaps
  let x = zufall(h, 99) * P
  const lage = wagen.map((w, i) => { const p = x; x += w.lang + w.s0 + 1 + (P - eng) * anteil[i] / summe; return { s: p, v: w.v0 * 0.9, a: 0 } })
  const ab = -6, schritte = Math.ceil((dauer + 1 - ab) / DT)
  for (let k = 0; k <= schritte; k++) {
    const t = ab + k * DT
    lage.forEach((l, i) => wagen[i].tab.push([l.s, l.v, l.a]))
    for (let i = 0; i < n; i++) {
      const w = wagen[i], l = lage[i], v = (i + 1) % n, vor = lage[v]
      const will = w.v0 * (1 + 0.15 * welle(w.r + 1, t * 0.23)) * (1 - 0.6 * glatt((welle(w.r + 5, t * 0.19) - 0.6) / 0.25)) // sometimes one brakes, those behind too
      let zug = 1 - (l.v / will) ** 4
      if (n > 1) {
        const luecke = vor.s + (v <= i ? P : 0) - l.s - (w.lang + wagen[v].lang) / 2, soll = w.s0 + Math.max(0, l.v * w.T + l.v * (l.v - vor.v) / (2 * Math.sqrt(w.a * w.b)))
        zug -= (soll / Math.max(luecke, 0.1)) ** 2
      }
      l.a = klemm(w.a * zug, -8, w.a)
    }
    for (const l of lage) { const v = Math.max(0, l.v + l.a * DT); l.s += (l.v + v) / 2 * DT; l.v = v }
    for (let r = 0; r < 2; r++) for (let i = n - 1; n > 1 && i >= 0; i--) { // never through the one in front
      const v = (i + 1) % n, grenze = lage[v].s + (v <= i ? P : 0) - (wagen[i].lang + wagen[v].lang) / 2 - 0.3
      if (lage[i].s > grenze) { lage[i].s = grenze; lage[i].v = Math.min(lage[i].v, lage[v].v) }
    }
  }
  const welt = { weg, P, ab, rad }
  const teile = wagen.map((w) => ({ art: 'verkehr', r: w.r, z: w.z, groesse: w.groesse, lang: w.lang, phase: w.z(8), takt: 1, tab: w.tab, welt }))
  // where a main figure or the camera is, nobody drives through: this car stays away
  const halb2 = (MASSE[o.form]?.[1] ?? 1.8) / 2
  for (const k of teile) for (let t = 0; t <= dauer && !k.aus && hindernisse.length; t += 0.1) {
    const l = verkehrLage(k, t); if (!l.fein) continue
    const [fx, fz] = vorwaerts(l.kurs)
    k.aus = hindernisse.some((h) => {
      const p = h.bahn ? h.bahn(t) : h.ort && [h.ort[0], 0, h.ort.at(-1)]; if (!p) return false
      const dx = p[0] - l.ort[0], dz = p[2] - l.ort[2]
      return Math.abs(dx * fx + dz * fz) < k.lang / 2 + h.radius + 0.6 && Math.abs(dz * fx - dx * fz) < halb2 * k.groesse + h.radius + 0.1
    })
  }
  return teile
}
export function verkehrLage(teil, t) {
  const { weg, P, ab, rad } = teil.welt, [s, v, a] = lies(teil.tab, (t - ab) / DT), m = rest(s, P), kurs0 = weg.kurs(m), [fx, fz] = vorwaerts(kurs0)
  const breit = rad ? 0.18 : 0.1, seit = (x) => breit * welle(teil.r + 3, x / (rad ? 5 : 14)) + (rad ? 0.25 : 0.1) * (teil.z(9) * 2 - 1), q = seit(s), p = weg.ort(m)
  const kurs = kurs0 - Math.atan((seit(s + 0.5) - seit(s - 0.5))) // swerve: the nose points where it is going
  return { ort: [p[0] - fz * q, p[1], p[2] + fx * q], kurs, q: hochachse(kurs), fein: !teil.aus && m <= weg.L ? 1 : 0, tempo: v, weit: s, gang: v > 0.1 ? 'drive' : 'stand', haltung: a < -1 ? 'bremst' : null }
}

// ---------- Passers-by ----------

const HALTUNGEN = [null, 'telefon', 'schaufenster', 'schaut', 'redet']
const ENG = 1.2, FLINK = 2.8 // narrowest path (m) · above this a mover is a vehicle (m/s)
const passen = (flaeche) => Math.max(1, Math.floor(flaeche)) // one person per m²
const [OHNE, TELEFON, FENSTER, SCHAUT, REDET] = [0, 1, 2, 3, 4]

/** Obstacle as (x, z, t) → {d: distance to the surface, nx, nz: outward, mx, mz: center}. {ort, radius} · {ort, halb: [x, z], kurs} · {bahn, radius} moving. */
function hindernis(h) {
  if (h.halb) {
    const k = (h.kurs ?? 0) * RAD, c = Math.cos(k), s = Math.sin(k), mx = h.ort[0], mz = h.ort[h.ort.length - 1], [a, b] = h.halb
    return (x, z) => {
      const dx = x - mx, dz = z - mz, u = dx * c - dz * s, v = dx * s + dz * c, au = Math.abs(u) - a, av = Math.abs(v) - b
      let nu, nv, d
      if (au > 0 || av > 0) { const eu = Math.max(au, 0) * Math.sign(u), ev = Math.max(av, 0) * Math.sign(v); d = Math.hypot(eu, ev); nu = eu / d; nv = ev / d }
      else if (au > av) { d = au; nu = Math.sign(u) || 1; nv = 0 } else { d = av; nu = 0; nv = Math.sign(v) || 1 }
      return { d, nx: nu * c + nv * s, nz: -nu * s + nv * c, mx, mz }
    }
  }
  const radius = h.radius ?? 0.4, merk = new Map() // everyone in the swarm asks for the same time, the track is computed only once
  const bahn = h.bahn && ((t) => { let p = merk.get(t); if (p === undefined) merk.set(t, (p = h.bahn(t))); return p })
  return (x, z, t) => {
    const p = bahn ? bahn(t) : h.ort; if (!p) return null
    const mx = p[0], mz = p[p.length - 1], d = Math.hypot(x - mx, z - mz), vor = bahn?.(t + 0.1) ?? p
    return { d: d - radius, nx: d > 1e-6 ? (x - mx) / d : 1, nz: d > 1e-6 ? (z - mz) / d : 0, mx, mz, vx: (vor[0] - mx) / 0.1, vz: (vor[vor.length - 1] - mz) / 0.1, radius }
  }
}

/** Passers-by: {anzahl, raum: [width, 0, depth]} around o.ort, rotated by o.blick. Shop windows lie at the -z edge of the space.
 *  Long space (one side 1.6 times the other): stream in both directions, out at the ends and newly in at the other (fein 0 in between), the ends belong outside the picture.
 *  Otherwise a square: own destinations in it. hindernisse: fixed things and movers (main figure, cars, camera), see hindernis. */
export function passantenTeile(id, o, seed, { dauer = 10, hindernisse = [] } = {}) {
  const s = o.schwarm, h = saat(seed, id), [bx, , bz] = s.raum ?? [12, 0, 4], W = Math.max(bx, ENG) / 2, D = Math.max(bz, ENG) / 2, n = Math.min(s.anzahl ?? 8, passen(4 * W * D))
  const ort = o.ort ?? [0, 0, 0], dreh = (o.blick ?? 0) * RAD, c = Math.cos(dreh), si = Math.sin(dreh), welt = (a, b) => [ort[0] + a * c + b * si, ort[2] - a * si + b * c], lokal = (x, z) => [(x - ort[0]) * c - (z - ort[2]) * si, (x - ort[0]) * si + (z - ort[2]) * c]
  const fest = hindernisse.filter((x) => !x.bahn).map(hindernis), beweger = hindernisse.filter((x) => x.bahn).map(hindernis), alles = [...fest, ...beweger], laengs = W > 1.6 * D ? 0 : D > 1.6 * W ? 1 : -1, fenster = dreh // heading to the -z edge
  const frei = (x, z, r, t = 0) => alles.every((f) => !(f(x, z, t)?.d < r + 0.1))
  const person = Array.from({ length: n }, (_, i) => { const r = saat(h, i), z = (k) => zufall(r, k); return { r, z, groesse: (o.groesse ?? 1) * (1 + (s.streuung ?? 0.07) * (2 * z(1) - 1)), takt: 0.88 + 0.24 * z(2), phase: z(3) } })
  const eng = laengs >= 0 && 2 * (laengs ? W : D) < 1.6, einbahn = zufall(h, 98) < 0.5 ? -1 : 1 // narrow path: all in one direction, no pairs
  const paare = n >= 4 && !eng && (laengs < 0 || 2 * (laengs ? W : D) >= 2.4) ? Math.max(1, Math.round(n * 0.14)) : 0, rennt = n >= 5 && !eng ? 2 * paare : -1, einheiten = []
  for (let i = 0; i < n;) {
    const zwei = i < 2 * paare, leute = zwei ? [person[i], person[i + 1]] : [person[i]], p = leute[0], lauf = i === rennt
    einheiten.push({ leute, lauf, zwei, r0: p.r, wuerfe: 100, R: (zwei ? 0.62 : 0.27) * p.groesse, v0: lauf ? 2.8 + 0.7 * p.z(4) : zwei ? 0.9 + 0.35 * p.z(4) : 0.9 + 0.8 * p.z(4), liest: !zwei && !lauf && p.z(5) < 0.12 })
    i += leute.length
  }
  const w = (e) => zufall(e.r0, e.wuerfe++) // own random sequence per unit
  const LANG = laengs ? D : W, BREIT = laengs ? W : D, imRaum = (l, q) => laengs ? welt(q, l) : welt(l, q) // l along, q across
  const neuesZiel = (e) => {
    for (let k = 0; k < 20; k++) {
      const q = laengs >= 0 ? imRaum(e.ende * (LANG + 4), (w(e) * 2 - 1) * BREIT * 0.85) : welt((w(e) * 2 - 1) * W, (w(e) * 2 - 1) * D)
      if (laengs >= 0 || (frei(q[0], q[1], e.R) && (k > 10 || Math.hypot(q[0] - e.x, q[1] - e.z) > 0.7 * Math.min(W, D)))) { e.ziel = q; break }
    }
    e.ziel ??= [e.x, e.z]; e.best = Infinity; e.ohne = 0
  }
  const laengsVon = (e) => lokal(e.x, e.z)[laengs]
  const passt = (e, m, rx, rz) => { // is there still room in the space on this side of the mover?
    if (laengs < 0) return true
    const quer = 1 - laengs, q = lokal(m.mx, m.mz)[quer], dir = lokal(ort[0] + rx, ort[2] + rz)[quer]
    return Math.abs(q + Math.sign(dir) * (e.R + m.radius)) <= BREIT - e.R * 0.6
  }
  const halte = (e, art) => {
    e.halt = art; e.wartet = art === TELEFON ? 2 + 4 * w(e) : art === SCHAUT ? 1 + 2 * w(e) : 2 + 3.5 * w(e)
    e.blickt = art === FENSTER ? fenster + (w(e) - 0.5) * 0.5 : art === SCHAUT ? e.kurs + (w(e) - 0.5) * 2.4 : e.kurs + (w(e) - 0.5) * 0.6
  }
  const belegt = []
  for (const e of einheiten) {
    let q = null
    const steht = !e.lauf && w(e) < 0.18 // some are already standing, on a path at the edge so that the others can get past
    for (let k = 0; k < 40; k++) {
      const p = steht && laengs >= 0 && BREIT < 1.5 ? imRaum((w(e) * 2 - 1) * LANG, (w(e) < 0.5 ? -1 : 1) * Math.max(0, BREIT - 0.6 * e.R)) : welt((w(e) * 2 - 1) * W, (w(e) * 2 - 1) * D); q ??= p
      if (frei(p[0], p[1], e.R) && belegt.every((b) => Math.hypot(p[0] - b.x, p[1] - b.z) > e.R + b.R + 0.3)) { q = p; break }
    }
    Object.assign(e, { seit: 0, seiten: {}, fest: 0, x: q[0], z: q[1], vx: 0, vz: 0, weit: 0, wartet: 0, halt: OHNE, geht: true, zu: 0, tab: [], ende: eng ? einbahn : w(e) < 0.5 ? -1 : 1 })
    neuesZiel(e)
    const d = Math.hypot(e.ziel[0] - e.x, e.ziel[1] - e.z) || 1
    e.kurs = kursVon(e.ziel[0] - e.x, e.ziel[1] - e.z); e.vx = (e.ziel[0] - e.x) / d * e.v0; e.vz = (e.ziel[1] - e.z) / d * e.v0
    if (steht) { halte(e, e.zwei ? REDET : w(e) < 0.6 ? TELEFON : SCHAUT); e.wartet *= w(e); e.vx = e.vz = 0; e.geht = false }
    belegt.push(e)
  }
  const ab = -12, schritte = Math.ceil((dauer + 1 - ab) / DT)
  for (let k = 0; k <= schritte; k++) {
    const t = ab + k * DT
    const alt = einheiten.map((e) => ({ x: e.x, z: e.z, vx: e.vx, vz: e.vz }))
    for (let i = 0; i < einheiten.length; i++) {
      const e = einheiten[i], ich = alt[i]
      let wx = 0, wz = 0
      e.will = [0, 0]
      if (e.wartet > 0) { e.wartet -= DT; if (e.wartet <= 0) { e.halt = OHNE; if (!e.zurueck) neuesZiel(e) } }
      else {
        const zx = e.ziel[0] - e.x, zz = e.ziel[1] - e.z, d = Math.hypot(zx, zz), fx = zx / (d || 1), fz = zz / (d || 1), rx = -fz, rz = fx // r: to the right of the walking direction
        const tempo = e.v0 * (e.liest ? 0.72 : 1) * (1 + 0.08 * welle(e.r0 + 2, t * 0.3)) * (e.zurueck ? klemm(d / 0.8, 0.25, 1) : 1), schlendert = 0.16 * welle(e.r0 + 3, t * 0.45)
        let seit = 0, brems = 1
        for (let j = 0; j < einheiten.length; j++) { // dodge: where is the other one when we are closest?
          if (j === i) continue
          const a = alt[j], px = a.x - ich.x, pz = a.z - ich.z; if (Math.abs(px) > 6 || Math.abs(pz) > 6) continue
          const ux = a.vx - ich.vx, uz = a.vz - ich.vz, uu = ux * ux + uz * uz, tau = uu > 1e-4 ? klemm(-(px * ux + pz * uz) / uu, 0, 3.5) : 0
          const cx = px + ux * tau, cz = pz + uz * tau, dc = Math.hypot(cx, cz), R = e.R + einheiten[j].R + 0.25
          if (dc >= R || px * fx + pz * fz < -0.2) continue
          const eilig = (1 - tau / 4) * (1 - dc / R), s = cx * rx + cz * rz > 0.08 ? -1 : 1 // when head-on: both to the right
          const platz = passt(e, { mx: a.x, mz: a.z, radius: einheiten[j].R }, s * rx, s * rz) // past on the other side at the edge of the path
          seit += (platz ? s : -s) * eilig * 2.4
          if (tau < 0.9 && dc < 0.7 * R && px * fx + pz * fz > 0) brems = Math.min(brems, 0.3 + tau * 0.7)
        }
        beweger.forEach((f, j) => { // main figure, camera: make way early and clearly
          const m = f(e.x, e.z, t); if (!m || Math.hypot(m.vx, m.vz) > FLINK) return
          const px = m.mx - e.x, pz = m.mz - e.z, ux = m.vx - ich.vx, uz = m.vz - ich.vz, uu = ux * ux + uz * uz, tau = uu > 1e-4 ? klemm(-(px * ux + pz * uz) / uu, 0, 3.5) : 0
          const cx = px + ux * tau, cz = pz + uz * tau, dc = Math.hypot(cx, cz), R = e.R + m.radius + 0.45
          const vorne = klemm((px * fx + pz * fz + 0.8) / 0.8), eilt = klemm(Math.sqrt(uu) / 0.8) // walking side by side: no dodging
          if (dc >= R || !vorne) return void delete e.seiten[j]
          if (!e.seiten[j]) { const s = cx * rx + cz * rz > 0.08 ? -1 : 1; e.seiten[j] = passt(e, m, s * rx, s * rz) ? s : -s } // decided once, then stick to it
          seit += e.seiten[j] * (1 - tau / 4.5) * (1 - 0.6 * dc / R) * vorne * eilt * 2.6
        })
        for (const f of fest) for (const vor of [0.35, 0.9, 1.7]) {
          const qx = e.x + fx * tempo * vor, qz = e.z + fz * tempo * vor, o2 = f(qx, qz, t + vor); if (!o2 || o2.d >= e.R + 0.25) continue
          const eilig = (1 - vor / 2.4) * klemm((e.R + 0.25 - o2.d) / (e.R + 0.25)), mitte = (o2.mx - e.x) * rx + (o2.mz - e.z) * rz
          e.um ??= mitte > 0.05 ? -1 : 1 // decide on one side once, otherwise one jitters in front of it
          seit += e.um * eilig * 2.2; break
        }
        if (fest.every((f) => !(f(e.x + fx * tempo, e.z + fz * tempo, t + 1)?.d < e.R + 0.5))) e.um = undefined
        seit = e.seit += (klemm(seit + schlendert, -1.4, 1.4) - e.seit) * 0.16 // soft: nobody twitches from frame to frame
        wx = fx * tempo * brems + rx * seit * tempo * 0.75; wz = fz * tempo * brems + rz * seit * tempo * 0.75
        const l = Math.hypot(wx, wz), m = tempo * 1.1; if (l > m) { wx *= m / l; wz *= m / l }
        // arrived, stuck or stopping
        e.ohne = d < e.best - 0.15 ? (e.best = d, 0) : e.ohne + DT
        if (d < (e.zurueck ? 0.2 : 0.7)) {
          if (e.zurueck) { e.zurueck = false; halte(e, FENSTER) } else { neuesZiel(e); if (!e.lauf && laengs < 0 && w(e) < 0.35) halte(e, e.zwei ? REDET : w(e) < 0.5 ? TELEFON : SCHAUT) }
        } else if (e.ohne > 2.5) { e.zurueck = false; if (++e.fest > 1) { e.ende = -e.ende; e.fest = 0 } neuesZiel(e) }
        else if (!e.lauf && !e.zurueck && w(e) < DT / 14 && (laengs < 0 || (Math.abs(laengsVon(e)) < LANG && (BREIT >= 1.5 || Math.abs(lokal(e.x, e.z)[1 - laengs]) > 0.4 * BREIT)))) { // now and then, on a narrow path not in the middle of it
          const art = w(e), [a, b] = lokal(e.x, e.z), q = welt(a, -D + e.R + 0.1)
          if (art < 0.4 && Math.abs(a) < W && b + D < 2.5 && frei(q[0], q[1], e.R)) { e.zurueck = true; e.ziel = q; e.best = Infinity; e.ohne = 0 }
          else halte(e, e.zwei ? REDET : art < 0.75 ? TELEFON : SCHAUT)
        }
      }
      e.flieht = false
      for (const f of beweger) { // vehicle: sideways out of its lane, in time, at a jog if necessary
        const m = f(e.x, e.z, t), tempo = m ? Math.hypot(m.vx, m.vz) : 0; if (tempo <= FLINK) continue
        const ux = m.vx / tempo, uz = m.vz / tempo, voraus = (e.x - m.mx) * ux + (e.z - m.mz) * uz, quer = (e.z - m.mz) * ux - (e.x - m.mx) * uz
        const fehlt = e.R + m.radius + 0.4 - Math.abs(quer), zeit = (voraus - m.radius - e.R) / tempo
        if (fehlt <= -1.2 || voraus < -(m.radius + e.R) || zeit > 4) continue
        const s = quer < 0 ? -1 : 1, nx = -uz * s, nz = ux * s // away from the lane
        if (fehlt <= 0) { const hin = Math.min(0, wx * nx + wz * nz); wx -= hin * nx; wz -= hin * nz; continue } // don't walk into it after all
        const v = klemm(fehlt / Math.max(zeit - 0.3, 0.25), 0.8, 3.4)
        wx = nx * v; wz = nz * v; e.flieht = true; e.wartet = 0; e.halt = OHNE; e.zurueck = false
      }
      e.will = [wx, wz]
      const dx = wx - e.vx, dz = wz - e.vz, l = Math.hypot(dx, dz), m = (e.flieht ? 9 : e.lauf ? 4 : 2.2) * DT, f = l > m ? m / l : 1
      e.vx += dx * f; e.vz += dz * f; e.x += e.vx * DT; e.z += e.vz * DT
    }
    for (let r = 0; r < 6; r++) { // nobody is stuck inside another one or inside a thing
      for (let i = 0; i < einheiten.length; i++) for (let j = i + 1; j < einheiten.length; j++) {
        const a = einheiten[i], b = einheiten[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), R = a.R + b.R
        if (d >= R) continue
        const ga = a.wartet > 0 ? 0.2 : 1, gb = b.wartet > 0 ? 0.2 : 1, x = d > 1e-6 ? dx / d : 1, z = d > 1e-6 ? dz / d : 0, q = (R - d) / (ga + gb)
        a.x -= x * q * ga; a.z -= z * q * ga; b.x += x * q * gb; b.z += z * q * gb
      }
      for (const e of einheiten) { // nobody walks sideways out of the space, such as from the sidewalk onto the street
        if (e.flieht || beweger.some((f) => f(e.x, e.z, t + DT)?.d < e.R + 0.4)) continue // except to make way
        const l = lokal(e.x, e.z), g = [W, D].map((m, k) => k === laengs ? Infinity : Math.max(0, m - e.R))
        if (Math.abs(l[0]) <= g[0] && Math.abs(l[1]) <= g[1]) continue
        const [x, z] = welt(klemm(l[0], -g[0], g[0]), klemm(l[1], -g[1], g[1])), d = Math.hypot(x - e.x, z - e.z), s = Math.min(1, 0.3 * DT / (d || 1)) // whoever is outside walks back instead of jumping
        e.x += (x - e.x) * s; e.z += (z - e.z) * s
      }
      for (const e of einheiten) for (const f of alles) {
        const q = f(e.x, e.z, t + DT); if (!q || q.d >= e.R) continue
        let { nx, nz } = q; const v = Math.hypot(q.vx ?? 0, q.vz ?? 0)
        if (v > 0.2) { // to the side, not pushed ahead
          const px = -q.vz / v, pz = q.vx / v, quer = nx * px + nz * pz
          let s = quer < 0 ? -1 : 1; if (Math.abs(quer) < 0.5 && !passt(e, q, s * px, s * pz)) s = -s
          nx += px * s * 1.2; nz += pz * s * 1.2; const l = Math.hypot(nx, nz); nx /= l; nz /= l
        }
        const weit = (e.R - q.d) / Math.max(0.5, nx * q.nx + nz * q.nz)
        e.x += nx * weit; e.z += nz * weit
      }
    }
    einheiten.forEach((e, i) => {
      const weg = Math.hypot(e.x - alt[i].x, e.z - alt[i].z), hoechst = Math.max(e.flieht ? 4.5 : 3, 1.25 * e.v0) * DT
      if (weg > hoechst) { e.x = alt[i].x + (e.x - alt[i].x) * hoechst / weg; e.z = alt[i].z + (e.z - alt[i].z) * hoechst / weg } // never displaced, even if there is no room
      const sx = (e.x - alt[i].x) / DT, sz = (e.z - alt[i].z) / DT, v = Math.hypot(sx, sz)
      const nach = [mix(e.vx, sx, 0.5), mix(e.vz, sz, 0.5)], zuviel = Math.min(1, (e.flieht ? 3.6 : 1.25 * e.v0) / (Math.hypot(...nach) || 1)) // a shove does not fling anyone away
      e.vx = nach[0] * zuviel; e.vz = nach[1] * zuviel; e.weit += v * DT
      e.geht = e.geht ? v > 0.1 : v > 0.25
      const [ax, az] = e.will, mit = e.vx * ax + e.vz * az > 0 // whoever is pushed or dodging does not turn around
      const vg = Math.hypot(e.vx, e.vz), ziel = e.wartet > 0 ? e.blickt : vg > 0.2 && mit ? kursVon(e.vx + ax, e.vz + az) : Math.hypot(ax, az) > 0.3 ? kursVon(ax, az) : e.kurs, hoechstens = (e.wartet > 0 ? 2 : e.zwei ? 2.2 : 4) * DT
      e.kurs += klemm(kurz(ziel - e.kurs) * (e.wartet > 0 ? 0.12 : 0.2), -hoechstens, hoechstens)
      e.achse ??= e.kurs; if (e.geht && e.wartet <= 0) e.achse += klemm(kurz(2 * (e.kurs - e.achse)) / 2, -2.5 * DT, 2.5 * DT) // the side-by-side order does not flip when turning around, and not at all while standing
      e.zu += klemm((e.wartet > 0 && e.halt === REDET ? 1 : 0) - e.zu, -DT * 1.5, DT * 1.5)
      let sprung = 0
      if (laengs >= 0 && laengsVon(e) * e.ende > LANG + 1) { // newly in on the other side as soon as there is room
        for (let k = 0; k < 6; k++) {
          const q = imRaum(-e.ende * (LANG + 1), (w(e) * 2 - 1) * BREIT * 0.85)
          if (!frei(q[0], q[1], e.R, t) || einheiten.some((b) => b !== e && Math.hypot(q[0] - b.x, q[1] - b.z) < e.R + b.R + 1)) continue
          e.x = q[0]; e.z = q[1]; sprung = 1; neuesZiel(e); break
        }
      }
      const da = laengs < 0 || Math.abs(laengsVon(e)) <= LANG ? 1 : 0
      e.tab.push([e.x, e.z, e.kurs, e.zu, e.achse, da, sprung, e.wartet > 0 ? e.halt : e.liest ? TELEFON : OHNE])
    })
  }
  for (const e of einheiten) { // smooth the track slightly, not across the jump at re-entry
    const roh = e.tab.map((z) => [z[0], z[1]])
    e.tab.forEach((z, i) => {
      let x = 0, y = 0, g = 0
      for (let j = -3; j <= 3; j++) { const k = i + j, w = 4 - Math.abs(j); if (roh[k] && Math.abs(roh[k][0] - roh[i][0]) + Math.abs(roh[k][1] - roh[i][1]) < 1.5) { x += w * roh[k][0]; y += w * roh[k][1]; g += w } }
      if (!g) return
      z[0] = x / g; z[1] = y / g
    })
  }
  return einheiten.flatMap((e) => e.leute.map((p, k) => { const seite = e.zwei ? (k ? 1 : -1) : 0; return { art: 'passanten', ...p, seite, rennt: e.lauf, tab: eigeneBahn(e.tab, p.r, seite, ab + DT), welt: { ab: ab + DT, y: ort[1] } } }))
}
/** From the unit's track the person's: place in the pair, heading, steps from their own path. Nobody walks backward or slides while standing. */
function eigeneBahn(tab, r, seite, ab) {
  const orte = tab.map(([px, pz, , , achse], i) => { const [fx, fz] = vorwaerts(achse), q = seite * 0.33, vor = seite * 0.07 * welle(r + 4, (ab + i * DT) * 0.35); return [px - fz * q + fx * vor, pz + fx * q + fz * vor] })
  const sprung = (i) => tab[i][6], schritt = (i) => i > 0 && !sprung(i) ? Math.hypot(orte[i][0] - orte[i - 1][0], orte[i][1] - orte[i - 1][1]) : 0
  let weit = 0, geht = false, rueck = false, kurs = null, v = 0
  return tab.map(([, , kurs0, zu, achse, da, neu, halt], i) => {
    const s = schritt(i); weit += s; if (!neu && i > 0) v = s / DT
    geht = v > (geht ? 0.06 : 0.1)
    let a = i, b = i
    for (let j = 0; j < 4; j++) { if (a > 0 && !sprung(a)) a--; if (b < tab.length - 1 && !sprung(b + 1)) b++ }
    const dx = orte[b][0] - orte[a][0], dz = orte[b][1] - orte[a][1], tempo = Math.hypot(dx, dz) / Math.max((b - a) * DT, DT)
    const rechts = seite * klemm(3 * Math.cos(achse - kurs0), -1, 1) // after turning around the right one walks on the left, turning is toward the partner
    let soll = kurs0 + rechts * 1.2 * zu + 0.06 * welle(r + 5, (ab + i * DT) * 0.5)
    rueck = tempo > 0.25 && Math.abs(kurz(kursVon(dx, dz) - soll)) > (rueck ? 1.4 : 1.9)
    if (rueck) soll = kursVon(dx, dz)
    kurs = kurs === null || neu ? soll : kurs + klemm(kurz(soll - kurs), -5 * DT, 5 * DT)
    return [orte[i][0], orte[i][1], kurs, weit, v, da, neu, geht ? 1 : 0, halt]
  })
}
export function passantenLage(teil, t) {
  const { tab, welt: { ab, y } } = teil, x = klemm((t - ab) / DT, 0, tab.length - 1), nah = tab[Math.round(x)], sprung = tab[Math.ceil(x)][6]
  const [px, pz, kurs, weit, tempo] = sprung ? nah : lies(tab, x), [da, , geht, halt] = nah.slice(5)
  const gang = !geht ? 'stand' : tempo > 2.4 ? 'run' : tempo > 2 ? 'jog' : 'walk'
  return { ort: [px, y, pz], kurs, q: hochachse(kurs), fein: da, tempo, weit: weit + 3 * teil.phase, gang, haltung: HALTUNGEN[halt] ?? (teil.rennt ? 'rennt' : null) }
}

// ---------- Shy animals ----------

const ABSTAND = { vogel: 0.25, katze: 0.4, hund: 0.7 }, WENDE = { vogel: 12, katze: 6, hund: 6 } // m · rad/s
const ZUSTAND = [null, 'pickt', 'schaut', 'schreck', 'fliegt', 'landet', 'flieht', 'bellt', 'sitzt']
const [RUHIG, PICKT, SIEHT, SCHRECK, FLIEGT, LANDET, FLIEHT, BELLT, SITZT] = ZUSTAND.keys()

/** Pigeons, cat, dog with "scheu": radius in m. One animal (ort) or a flock (schwarm.anzahl, raum). beweger: [{bahn: t → [x, y, z], radius}]. */
export function scheuTeile(id, o, seed, { dauer = 10, beweger = [] } = {}) {
  const h = saat(seed, id), n = o.schwarm?.anzahl ?? 1, seite = Math.max(1, Math.sqrt(0.5 * n)), [bx, , bz] = o.schwarm?.raum ?? [seite, 0, seite], ort = o.ort ?? [0, 0, 0], boden = ort[1]
  const art = o.form === 'animal.bird' ? 'vogel' : o.form === 'animal.cat' ? 'katze' : 'hund'
  const tiere = []
  for (let i = 0; i < n; i++) {
    const r = saat(h, i), z = (k) => zufall(r, k)
    let x = ort[0], zz = ort[2], weit = -1
    for (let k = 0; n > 1 && k < 30; k++) { // spread out, not on top of each other
      const px = ort[0] + (z(10 + 2 * k) - 0.5) * bx, pz = ort[2] + (z(11 + 2 * k) - 0.5) * bz, ab = Math.min(9, ...tiere.map((q) => Math.hypot(px - q.x, pz - q.z0)))
      if (ab > weit) { weit = ab; x = px; zz = pz }
    }
    tiere.push({ r, z, wuerfe: 100, x, z0: zz, hx: x, hz: zz, y: boden, kurs: n > 1 ? TAU * z(4) : (o.blick ?? 0) * RAD, weit: 0, tempo: 0, code: art === 'katze' ? SITZT : RUHIG, bis: 0, tun: null, frei: 0, groesse: (o.groesse ?? 1) * (1 + 0.08 * (2 * z(1) - 1)), takt: 0.88 + 0.24 * z(2), phase: z(3), tab: [] })
  }
  const w = (a) => zufall(a.r, a.wuerfe++)
  const bei = (b, t) => b.bahn ? b.bahn(t) : b.ort
  const gefahr = (a, t, radius) => { // the next mover that comes closer
    let beste = null
    for (const b of beweger) {
      const p = bei(b, t), q = bei(b, t - 0.1) ?? p; if (!p) continue
      const d = Math.hypot(a.x - p[0], a.z0 - p[2]) - (b.radius ?? 0.3), naeher = (Math.hypot(a.x - q[0], a.z0 - q[2]) - (b.radius ?? 0.3) - d) / 0.1
      if (d < radius && (naeher > 0.15 || d < 0.3) && (!beste || d < beste.d)) beste = { d, p, vx: (p[0] - q[0]) / 0.1, vz: (p[2] - q[2]) / 0.1 }
    }
    return beste
  }
  const wohin = (a, t, g, weg, dauerT) => { // away from the danger, sideways out of its path, each a little differently
    let x = a.x - g.p[0], z = a.z0 - g.p[2]; const l = Math.hypot(x, z) || 1; x /= l; z /= l
    const ab = Math.atan2(z, x) + (w(a) - 0.5) * 1.2 // first away, then out of the path
    const v = Math.hypot(g.vx, g.vz); if (v > 0.3) { const s = x * -g.vz + z * g.vx > 0 ? 1 : -1; x += -g.vz / v * s * 1.8; z += g.vx / v * s * 1.8 }
    const grund = Math.atan2(z, x) + (w(a) - 0.5) * 1.6
    let beste = null, weit = -Infinity
    for (const dreh of [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2]) {
      const px = a.x + Math.cos(grund + dreh) * weg, pz = a.z0 + Math.sin(grund + dreh) * weg
      let sicher = 9
      for (const b of beweger) for (const s of [0.5, 1, 1.6, 3]) { const p = bei(b, t + s * dauerT); if (p) sicher = Math.min(sicher, Math.hypot(px - p[0], pz - p[2])) }
      const eng = Math.min(0.5, ...tiere.filter((q) => q !== a).map((q) => { const [x2, z2] = q.tun ? [q.tun.x, q.tun.z] : [q.x, q.z0]; return Math.hypot(px - x2, pz - z2) }))
      const wert = Math.min(sicher, 4) + 2 * eng - 0.25 * Math.abs(dreh)
      if (wert > weit) { weit = wert; beste = [px, pz] }
    }
    const bogen = weg * 0.55 // flying and running start away from the danger and then curve toward the goal
    return [...beste, a.x + Math.cos(ab) * bogen, a.z0 + Math.sin(ab) * bogen]
  }
  const ruhe = (a, t) => { // peck, patter in short jerks, look around
    const k = w(a); a.schritt = null
    if (art === 'katze') {
      if (k < 0.7) { a.code = k < 0.45 ? SITZT : SIEHT; a.bis = t + 1 + 3 * w(a); if (a.code === SIEHT) a.soll = a.kurs + (w(a) - 0.5) * 1.4; return }
    } else if (k < 0.35) { a.code = PICKT; a.bis = t + 0.3 + 0.8 * w(a); return }
    else if (k < 0.55) { a.code = SIEHT; a.bis = t + 0.25 + 0.9 * w(a); a.soll = a.kurs + (w(a) - 0.5) * 1.8; return }
    const heim = Math.hypot(a.x - a.hx, a.z0 - a.hz) > 0.8, lang = art === 'vogel' ? 0.04 + 0.1 * w(a) : 0.25 + 0.7 * w(a), zeit = art === 'vogel' ? 0.1 + 0.12 * w(a) : lang / (art === 'katze' ? 0.45 : 0.9)
    const dreh = heim ? kurz(kursVon(a.hx - a.x, a.hz - a.z0) - a.kurs) : (w(a) - 0.5) * 1.5, [fx, fz] = vorwaerts(a.kurs + dreh)
    const x = a.x + fx * lang, z = a.z0 + fz * lang, frei = tiere.every((q) => q === a || Math.hypot(x - (q.schritt?.x ?? q.x), z - (q.schritt?.z ?? q.z0)) > ABSTAND[art]), los = t + Math.abs(dreh) / WENDE[art] // turn first, then walk
    a.soll = a.kurs + dreh; a.code = RUHIG
    if (frei) a.schritt = { t0: los, zeit, x0: a.x, z0: a.z0, x, z }
    a.bis = los + zeit + (art === 'vogel' ? 0.05 + 0.3 * w(a) * w(a) : 0.1)
  }
  const ab = -5, schritte = Math.ceil((dauer + 1 - ab) / DT), radius = o.scheu ?? 0
  for (const a of tiere) a.bis = ab + w(a) * 1.5
  for (let k = 0; k <= schritte; k++) {
    const t = ab + k * DT
    for (const a of tiere) {
      const vorher = [a.x, a.y, a.z0]
      let fluegel = 0, nick = 0
      if (!a.tun && a.code !== SCHRECK && t >= Math.max(0, a.frei)) {
        const g = gefahr(a, t, radius)
        if (g) { a.code = SCHRECK; a.bis = t + 0.1 + 0.3 * w(a) - DT; a.schritt = null }
      }
      if (a.code === SCHRECK && !a.tun && t >= a.bis) { // go now
        const g = gefahr(a, t, Infinity) ?? beweger.map((b) => ({ p: bei(b, t), vx: 0, vz: 0 })).find((q) => q.p) ?? { p: [a.x - 1, 0, a.z0], vx: 0, vz: 0 }
        const weg = art === 'vogel' ? 3 + 5 * w(a) : art === 'katze' ? 3 + 3 * w(a) : 1.5 + 1.5 * w(a), zeit = art === 'vogel' ? 1.1 + 0.18 * weg + 0.5 * w(a) : weg / (art === 'katze' ? 3.8 : 2.2) + 0.25
        const [x, z, bx2, bz2] = wohin(a, t, g, weg, zeit)
        a.tun = { t0: t, zeit, x0: a.x, z0: a.z0, x, z, mx: bx2, mz: bz2, hoch: 0.9 + 1.8 * w(a) }
        a.soll = a.schritt = undefined
        if (art === 'vogel') for (const q of tiere) if (q !== a && !q.tun && q.code !== SCHRECK && Math.hypot(q.x - a.x, q.z0 - a.z0) < 1.3) { q.code = SCHRECK; q.bis = t + 0.05 + 0.2 * w(q); q.schritt = null } // one takes the others with it
      }
      if (a.tun) {
        const f = a.tun, u = klemm((t - f.t0) / f.zeit), s = art === 'vogel' ? u * u * (3 - 2 * u) : glatt(u * 0.9 + 0.1 * u * u)
        const vx = a.x, vz = a.z0
        a.x = mix(mix(f.x0, f.mx, s), mix(f.mx, f.x, s), s); a.z0 = mix(mix(f.z0, f.mz, s), mix(f.mz, f.z, s), s)
        if (Math.hypot(a.x - vx, a.z0 - vz) > 0.002) a.kurs += klemm(kurz(kursVon(a.x - vx, a.z0 - vz) - a.kurs), -9 * DT, 9 * DT)
        if (art === 'vogel') {
          a.y = boden + f.hoch * Math.sin(Math.PI * u) ** 1.4 + 0.05 * Math.sin(TAU * 3.1 * (t - f.t0)) * Math.sin(Math.PI * u)
          a.code = u > 0.78 ? LANDET : FLIEGT
          fluegel = u < 0.6 || u > 0.85 ? Math.sin(TAU * (6 * (t - f.t0) + a.phase)) * klemm((1 - u) * 6) : 0.35 // first flap, glide, brake
        } else { a.code = FLIEHT }
        if (u >= 1) { a.tun = null; a.y = boden; a.hx = a.x; a.hz = a.z0; a.frei = t + 0.4; a.code = SIEHT; a.bis = t + (art === 'vogel' ? 0.3 + w(a) : 1.5 + 2 * w(a)); a.sieht = art !== 'vogel'; a.schritt = null; a.soll = undefined }
      } else if (a.code !== SCHRECK) {
        if (t >= a.bis) { a.sieht = false; ruhe(a, t) }
        if (a.soll !== undefined) a.kurs += klemm(a.soll - a.kurs, -WENDE[art] * DT, WENDE[art] * DT)
        if (a.schritt) { const q = a.schritt, u = klemm((t - q.t0) / q.zeit); a.x = mix(q.x0, q.x, glatt(u)); a.z0 = mix(q.z0, q.z, glatt(u)) }
        if (a.sieht && beweger.length) { // cat and dog turn around to face the danger
          const p = bei(beweger[0], t); if (p) a.kurs += klemm(kurz(kursVon(p[0] - a.x, p[2] - a.z0) - a.kurs), -3 * DT, 3 * DT)
          if (art === 'hund' && p && Math.hypot(a.x - p[0], a.z0 - p[2]) < 2 * radius) a.code = BELLT
        }
        if (a.code === PICKT) nick = klemm(0.5 + 1.3 * welle(a.r + 6, t * 4.5))
      }
      Object.assign(a, { vorher, fluegel, nick })
    }
    for (const a of tiere) for (const q of tiere) { // on the ground none stands inside another
      if (q === a || a.tun || q.tun) continue
      const dx = a.x - q.x, dz = a.z0 - q.z0, d = Math.hypot(dx, dz); if (d >= ABSTAND[art]) continue
      const s = Math.min((ABSTAND[art] - d) / 2, 0.25 * DT), x = d > 1e-6 ? dx / d : Math.cos(TAU * a.phase), z = d > 1e-6 ? dz / d : Math.sin(TAU * a.phase)
      for (const [tier, v] of [[a, s], [q, -s]]) { tier.x += x * v; tier.z0 += z * v; tier.hx += x * v; tier.hz += z * v; const g = tier.schritt; if (g) { g.x0 += x * v; g.x += x * v; g.z0 += z * v; g.z += z * v } }
    }
    for (const a of tiere) {
      const v = Math.hypot(a.x - a.vorher[0], a.z0 - a.vorher[2]) / DT
      let { nick } = a
      a.weit += v * DT
      if (art === 'vogel' && a.code === RUHIG && v > 0.05) nick = 0.35 * Math.abs(Math.sin(a.weit / 0.07 * Math.PI))
      a.tab.push([a.x, a.y, a.z0, a.kurs, a.weit, v, a.fluegel, nick, a.code])
    }
  }
  return tiere.map((a) => ({ art: 'scheu', r: a.r, z: a.z, groesse: a.groesse, takt: a.takt, phase: a.phase, tab: a.tab, welt: { ab: ab + DT, boden } }))
}
export function scheuLage(teil, t) {
  const { tab, welt: { ab, boden } } = teil, i = (t - ab) / DT, [x, y, z, kurs, weit, tempo, fluegel, nick] = lies(tab, i), code = tab[klemm(Math.round(i), 0, tab.length - 1)][8]
  const gang = y > boden + 0.02 ? 'fly' : tempo > 1.8 ? 'run' : tempo > 0.05 ? 'walk' : code === SITZT ? 'sit' : 'stand'
  return { ort: [x, y, z], kurs, q: hochachse(kurs), fein: 1, tempo, weit, gang, haltung: ZUSTAND[code], fluegel, nick }
}

/** Parts and pose per species, in the style of schwarmTeile/schwarmLage. */
export const lebenTeile = (id, o, seed, umgebung) => o.scheu ? scheuTeile(id, o, seed, umgebung) : o.schwarm.art === 'verkehr' ? verkehrTeile(id, o, seed, umgebung) : passantenTeile(id, o, seed, umgebung)
export const lebenLage = (teil, t) => ({ verkehr: verkehrLage, passanten: passantenLage, scheu: scheuLage })[teil.art](teil, t)

// ---------- Puddles ----------

const radien = (p) => Array.isArray(p.radius) ? p.radius : [p.radius, p.radius]
/** How far inside from the edge: 1 center, 0 edge, below that outside. */
function innen(p, x, z) {
  const k = (p.kurs ?? 0) * RAD, dx = x - p.ort[0], dz = z - p.ort[p.ort.length - 1], [a, b] = radien(p)
  return 1 - Math.hypot((dx * Math.cos(k) - dz * Math.sin(k)) / a, (dx * Math.sin(k) + dz * Math.cos(k)) / b)
}
export const inPfuetze = (flaeche, x, z) => [flaeche].flat().find((p) => innen(p, x, z) > 0) ?? null

/** When a foot or wheel hits a puddle: [{t, ort, wucht, richtung: [vx, vz]}]. fuesse: [{bahn: t → [x, y, z], art: 'fuss' | 'rad'}] */
export function tritte(fuesse, flaeche, dauer) {
  const liste = [], h = 1 / 60, n = Math.floor(dauer / h) + 1
  for (const fuss of fuesse) {
    const p = Array.from({ length: n }, (_, i) => fuss.bahn(i * h)), tempo = (i) => { const a = p[Math.max(0, i - 2)], b = p[Math.min(n - 1, i + 2)], d = (Math.min(n - 1, i + 2) - Math.max(0, i - 2)) * h || h; return [(b[0] - a[0]) / d, (b[2] - a[2]) / d] }
    let oben = false, naechster = 0
    for (let i = 0; i < n; i++) {
      const wo = inPfuetze(flaeche, p[i][0], p[i][2]), [vx, vz] = tempo(i), v = Math.hypot(vx, vz), treffer = (wucht) => liste.push({ t: i * h, ort: [p[i][0], wo.ort.length > 2 ? wo.ort[1] : 0, p[i][2]], wucht: klemm(wucht, 0.15, 2), richtung: [vx, vz] })
      if (fuss.art === 'rad') { // splashes as long as it rolls through
        if (!wo) naechster = 0; else if (v > 0.5 && i * h >= naechster) { treffer(v / 6 * (naechster ? 0.7 : 1.2)); naechster = i * h + Math.max(0.1, 0.5 / v) }
        continue
      }
      let grund = p[i][1]; for (let j = Math.max(0, i - 36); j <= Math.min(n - 1, i + 36); j++) grund = Math.min(grund, p[j][1])
      if (p[i][1] > grund + 0.05) oben = true
      else if (oben && p[i][1] <= grund + 0.025) { oben = false; if (wo) treffer(0.35 + 0.5 * Math.max(0, p[Math.max(0, i - 3)][1] - p[i][1]) / (3 * h) + 0.15 * v) }
    }
  }
  return liste.sort((a, b) => a.t - b.t)
}
/** Drops at time t: [{ort, radius, tempo: [x, y, z]}]. They fly off as a crown, with some momentum forward. */
export function spritzer(liste, t, seed = 1) {
  const aus = [], grund = saat(seed, 'spritzer')
  for (const e of liste) {
    const alter = t - e.t; if (!(alter >= 0 && alter < 1)) continue
    const r0 = saat(grund, e.t.toFixed(3) + ':' + e.ort[0].toFixed(2) + ':' + e.ort[2].toFixed(2)), n = Math.round(6 + 10 * e.wucht)
    for (let d = 0; d < n; d++) {
      const r = saat(r0, d), z = (k) => zufall(r, k), groesse = 0.5 + 1.1 * z(1), { stoss } = splitter({ tempo: 0.7 + 1.1 * e.wucht }, { z, groesse })
      const v = [stoss[0] + 0.35 * e.richtung[0], stoss[1], stoss[2] + 0.35 * e.richtung[1]], y = v[1] * alter - G / 2 * alter * alter
      if (y < 0 || alter === 0) continue
      aus.push({ ort: [e.ort[0] + v[0] * alter, e.ort[1] + y, e.ort[2] + v[2] * alter], radius: 0.005 * groesse * Math.sqrt(e.wucht), tempo: [v[0], v[1] - G * alter, v[2]] })
    }
  }
  return aus
}
/** Wave rings at time t: (x, z) → height in m above the surface. With flaeche only in the puddles. */
export function ringe(liste, t, flaeche) {
  const da = liste.filter((e) => t >= e.t && t - e.t < 1.8)
  return (x, z) => {
    let rand = 1
    if (flaeche) { rand = klemm(Math.max(...[flaeche].flat().map((p) => innen(p, x, z))) / 0.1); if (!rand) return 0 }
    let h = 0
    for (const e of da) {
      const a = t - e.t, dx = x - e.ort[0], dz = z - e.ort[2], aus = 0.13 + 0.45 * a, innen2 = Math.max(0, 0.45 * a - 0.56), r2 = dx * dx + dz * dz
      if (r2 > aus * aus || r2 < innen2 * innen2) continue // outside the ring the water is smooth
      const r = Math.sqrt(r2), q = r - 0.04 - 0.45 * a, huelle = q > 0 ? Math.exp(-((q / 0.03) ** 2)) : Math.exp(q / 0.16)
      h += 0.012 * e.wucht * glatt(a / 0.1) * Math.exp(-2.2 * a) * huelle * Math.cos(TAU * q / 0.09) / Math.sqrt(1 + 10 * r)
    }
    return h * rand
  }
}

// ---------- Bending ----------

/**
 * Wind in plants and hanging lamps: (x, y, z) → [dx, dy, dz] in m, foot at y = 0.
 * art "laub" bends from the foot and trembles at the outside, "lampe" swings around its mount at the top.
 * wind: t → [x, z] in m/s, in the same axes as the points.
 */
export function biege(art, seed, wind, t, { hoehe = 1 } = {}) { // .werte on the return value: [ax, az, zittern] for large meshes, see regung.js
  const h = Math.max(hoehe, 0.05), [wx, wz] = wind(t - 0.15), v = Math.hypot(wx, wz), ux = v ? wx / v : 1, uz = v ? wz / v : 0
  const r = saat(seed, 'biege'), ph = TAU * zufall(r, 1), ph2 = TAU * zufall(r, 2)
  if (art === 'lampe') {
    const f = Math.sqrt(G / (0.8 * h)) / TAU, weit = Math.min(0.12, 0.003 * v * v)
    const laengs = weit * (1 + 0.6 * Math.sin(TAU * f * t + ph)), quer = 0.4 * weit * Math.sin(TAU * f * 0.93 * t + ph2), ax = ux * laengs - uz * quer, az = uz * laengs + ux * quer
    return (x, y, z) => { const tief = Math.max(0, h - y); return [ax * tief, (ax * ax + az * az) * tief / 2, az * tief] }
  }
  const f = 0.9 / Math.sqrt(h) + 0.25, aus = Math.min(0.1, 0.004 * v * v) * h ** 0.7, zittern = Math.min(0.012, 0.002 * v), zweig = Math.min(0.09, 0.012 * v) // branches of large trees bob on their own
  const laengs = aus * (1 + 0.45 * Math.sin(TAU * f * t + ph)), quer = 0.25 * aus * Math.sin(TAU * f * 0.8 * t + ph2), ax = ux * laengs - uz * quer, az = uz * laengs + ux * quer
  return Object.assign((x, y, z) => {
    const [w, a, o, ast, p] = biegsamAn(x, y, z, h), aussen = zittern * a, s = zweig * ast * Math.sin(5.6 * t + p)
    return [ax * w + aussen * Math.sin(20 * t + o) + 0.6 * s, aussen * 0.6 * Math.sin(23 * t + o * 1.3) + s, az * w + aussen * Math.sin(17 * t + o * 0.7) + 0.4 * s]
  }, { werte: [ax, az, zittern, zweig] })
}
/** What a point in the foliage gets from the bending: [share of the bending, share of the trembling, phase, share of the bobbing of the branches (only above 3 m height), phase for it]. */
export function biegsamAn(x, y, z, h) {
  const hoch = klemm(y / h) // trunk or pot at the bottom stays still; neighbours swing almost alike, otherwise the leaf tears
  return [klemm((hoch - 0.25) / 0.75) ** 2, klemm(2 * hoch - 0.7) * klemm(Math.hypot(x, z) / (0.2 * h)), 9 * x + 13 * y + 11 * z, h > 3 ? klemm((Math.hypot(x, z) - 0.3) / (0.2 * h)) : 0, 2.1 * y + 1.3 * x + 0.9 * z]
}

// ---------- Steam and dust ----------

const LEBT = 3
/** 6 to 20 soft puffs [{ort, radius, dichte}], always the same number, each slot is born again (at dichte 0).
 *  quelle: {ort, menge 0.2..2, breite, von, bis}. wind: from windFeld, a function (ort, t) → [x, z] or nothing. */
export function dampf(s, quelle, wind, t) {
  const menge = quelle.menge ?? 1, breite = quelle.breite ?? 0.3, n = klemm(Math.round(6 + 7 * menge), 6, 20), luft = typeof wind === 'function' ? wind : (p, q) => windBei(wind, p, q)
  return Array.from({ length: n }, (_, k) => {
    const stand = t / LEBT - (k + 0.7 * (zufall(s, k) - 0.5)) / n, j = Math.floor(stand), alter = (stand - j) * LEBT, geboren = t - alter, r = (s + k * 7919 + j * 104729) | 0, z = (i) => zufall(r, i)
    const steig = 0.5 + 0.35 * z(1), hoch = (a) => steig * a * (1 - 0.09 * a), ab = [quelle.ort[0] + (z(2) - 0.5) * breite, quelle.ort[1], quelle.ort[2] + (z(3) - 0.5) * breite]
    let x = ab[0], zz = ab[2]
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * alter / 6, [vx, vz] = luft([x, ab[1] + hoch(a), zz], geboren + a), g = 0.45 * (1 - Math.exp(-a / 0.6)) * alter / 6; x += vx * g; zz += vz * g }
    const riss = 0.05 + 0.13 * alter ** 1.3, schub = klemm(0.65 + 0.8 * welle(s + 1, geboren * 1.3), 0.25, 1.2) // puffs out unevenly
    const ort = [x + riss * welle(r + 4, alter * 1.7), ab[1] + hoch(alter) + 0.4 * riss * welle(r + 5, alter * 1.4), zz + riss * welle(r + 6, alter * 1.6)]
    const da = geboren >= (quelle.von ?? -Infinity) && geboren < (quelle.bis ?? Infinity)
    const loch = 1 - 0.4 * klemm(welle(r + 7, alter * 2.3)) * glatt(alter)
    return { ort, radius: breite * (0.3 + 0.35 * z(8)) + 0.2 * alter ** 0.8, dichte: da ? klemm(0.8 * schub * menge ** 0.3) * glatt(alter / 0.45) * (1 - alter / LEBT) ** 1.5 * loch : 0 }
  })
}

// ---------- Check fields ----------

export const FELDER = { wind: ['staerke', 'richtung', 'boeen'], pfuetze: ['ort', 'radius', 'kurs'], dampf: ['ort', 'menge', 'breite', 'von', 'bis'] }
export const MENGEN_FELDER = ['art', 'anzahl', 'raum', 'tempo', 'streuung', 'linie']
const einfach = (o, art, wo, fehler = []) => { if (typeof o !== 'object' || o === null || Array.isArray(o)) { fehler.push(wo + ': must be an object'); return false } return true }
const bereich = (o, wo, fehler) => (k, von, bis) => { if (o[k] !== undefined && !(istZahl(o[k]) && o[k] >= von && o[k] <= bis)) fehler.push(wo + '.' + k + ': number ' + von + ' to ' + bis) }

/** Validate the scene field "wind". Returns the field for windBei. */
export function pruefeWind(roh, { fehler, felder = einfach, seed = 1 }) {
  if (roh === undefined) return windFeld(undefined, seed)
  if (typeof roh === 'number') { if (!(roh >= 0 && roh <= 2)) fehler.push('wind: number 0 to 2 or {staerke, richtung, boeen}'); return windFeld(klemm(roh, 0, 2), seed) }
  if (!felder(roh, 'wind', 'wind', fehler)) return windFeld(undefined, seed)
  const zahl = bereich(roh, 'wind', fehler); zahl('staerke', 0, 2); zahl('richtung', -360, 360); zahl('boeen', 0, 1)
  return windFeld(roh, seed)
}
/** "scheu" on an animal. */
export function pruefeScheu(o, wo, fehler) {
  if (o.scheu === undefined) return {}
  if (!/^animal\.(bird|cat|dog)$/.test(o.form)) fehler.push(wo + '.scheu: only with animal.bird, animal.cat, animal.dog')
  bereich(o, wo, fehler)('scheu', 0.2, 20)
  if (o.weg !== undefined) fehler.push(wo + '.scheu: not together with "weg"')
  if (o.an !== undefined || o.auf !== undefined) fehler.push(wo + '.scheu: not together with "an" or "auf", "ort" sets the height')
  return { scheu: o.scheu }
}
/** "schwarm" with art verkehr or passanten. */
export function pruefeMenge(s, wo, fehler, form = '') {
  const ws = wo + '.schwarm', zahl = bereich(s, ws, fehler), autos = s.art === 'verkehr', viel = autos ? 30 : 60, n = s.anzahl ?? (autos ? 4 : 8)
  if (!MENGEN.includes(s.art)) fehler.push(ws + '.art: ' + MENGEN.join(' | '))
  if (autos ? !/^vehicle\./.test(form) : !/^person\./.test(form)) fehler.push(ws + ': ' + s.art + ' only with ' + (autos ? 'vehicle.*' : 'person.*'))
  for (const k of Object.keys(s)) if (!MENGEN_FELDER.includes(k)) fehler.push(ws + '.' + k + ': unknown')
  if (!(Number.isInteger(n) && n >= 1 && n <= viel)) fehler.push(ws + '.anzahl: whole number 1 to ' + viel)
  if (s.raum !== undefined && !(istPunkt(s.raum) && s.raum.every((x) => x >= 0 && x <= 500))) fehler.push(ws + '.raum: [width, height, depth] in meters from 0')
  if (s.linie !== undefined && !(autos && Array.isArray(s.linie) && s.linie.length >= 2 && s.linie.length <= 20 && s.linie.every(istPunkt))) fehler.push(ws + '.linie: with verkehr, 2 to 20 points [x, y, z]')
  if (s.tempo !== undefined && !autos) fehler.push(ws + '.tempo: only with verkehr, passers-by each have their own')
  zahl('tempo', 0.5, 40); zahl('streuung', 0, 0.3)
  const raum = s.raum ?? (autos ? [0, 0, 60] : [12, 0, 4]), punkte = Array.isArray(s.linie) && s.linie.every(istPunkt) ? s.linie : null
  if (!autos && istPunkt(raum)) {
    if (Math.min(raum[0], raum[2]) < ENG) fehler.push(ws + '.raum: passers-by need at least ' + ENG + ' m width and depth')
    else if (n <= viel && n > passen(raum[0] * raum[2])) fehler.push(ws + '.anzahl: this space fits at most ' + passen(raum[0] * raum[2]) + ' people')
  }
  if (autos && punkte && punkte.some((p, i) => i > 0 && i < punkte.length - 1 && Math.abs(kurz(kursVon(punkte[i + 1][0] - p[0], punkte[i + 1][2] - p[2]) - kursVon(p[0] - punkte[i - 1][0], p[2] - punkte[i - 1][2]))) > 2.1)) fehler.push(ws + '.linie: no turn above 120 degrees, oncoming traffic is its own swarm ("schwarm")')
  const L = punkte ? punkte.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - punkte[i][0], p[2] - punkte[i][2]), 0) : istPunkt(raum) ? Math.max(raum[0], raum[2]) || 60 : 60
  if (autos && L < 10) fehler.push(ws + (punkte ? '.linie' : '.raum') + ': the route needs at least 10 m, here ' + Math.round(L))
  else if (autos && n <= viel && s.anzahl !== undefined) {
    const platz = Math.max(1, Math.floor(L / ((MASSE[form]?.[2] ?? 4.5) + 2 + 0.4 * (s.tempo ?? FAHRT[form.split('.')[1]] ?? 9))))
    if (n > platz) fehler.push(ws + '.anzahl: on ' + Math.round(L) + ' m at this speed at most ' + platz)
  }
  return { ...s, anzahl: n, raum }
}
/** Scene field "pfuetzen": [{ort, radius (m or [x, z]), kurs}] */
export function pruefePfuetzen(roh, { fehler, felder = einfach }) {
  if (roh === undefined) return []
  if (!Array.isArray(roh) || roh.length > 12) { fehler.push('pfuetzen: list of at most 12'); return [] }
  return roh.filter((p, i) => {
    const wo = 'pfuetzen[' + i + ']', n = fehler.length
    if (!felder(p, 'pfuetze', wo, fehler)) return false
    if (!istPunkt(p.ort)) fehler.push(wo + '.ort: [x, y, z] in meters')
    if (!(istZahl(p.radius) ? p.radius > 0.05 && p.radius <= 10 : Array.isArray(p.radius) && p.radius.length === 2 && p.radius.every((x) => istZahl(x) && x > 0.05 && x <= 10))) fehler.push(wo + '.radius: meters or [x, z], 0.05 to 10')
    bereich(p, wo, fehler)('kurs', -360, 360)
    return fehler.length === n
  })
}
/** Scene field "dampf": [{ort, menge, breite, von, bis}] */
export function pruefeDampf(roh, { fehler, felder = einfach, inZeit = (x) => x }) {
  if (roh === undefined) return []
  if (!Array.isArray(roh) || roh.length > 8) { fehler.push('dampf: list of at most 8'); return [] }
  return roh.map((q, i) => {
    const wo = 'dampf[' + i + ']'
    if (!felder(q, 'dampf', wo, fehler)) return null
    if (!istPunkt(q.ort)) fehler.push(wo + '.ort: [x, y, z] in meters')
    const zahl = bereich(q, wo, fehler); zahl('menge', 0.2, 2); zahl('breite', 0.05, 3)
    return { ...q, ...(q.von !== undefined ? { von: inZeit(q.von, wo + '.von') } : {}), ...(q.bis !== undefined ? { bis: inZeit(q.bis, wo + '.bis') } : {}) }
  }).filter(Boolean)
}
