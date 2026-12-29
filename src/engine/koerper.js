// Real humans instead of capsule dolls: bodies with skin, fingers, face, clothes and hair, deformed on the CPU.
// Pure math without Three.js. Data: vorrat/koerper. Model space: y up, facing +z, the T pose is the zero rotation.
import { klemm, qAchse, qDreh, qMal, welle, zufall } from './dynamik.js'

const GRAD = Math.PI / 180
const TYP = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, float32: Float32Array }
/** Short names for clothing and hairstyles. Several parts may be worn together. */
export const KLEIDUNG = {
  jacke: 'malecasualsuit05', hemd: 'malecasualsuit03', pullover: 'malecasualsuit02', tshirt: 'malecasualsuit06', arbeitshemd: 'malecasualsuit01', anzug: 'maleelegantsuit01', latzhose: 'maleworksuit01',
  shirt: 'femalecasualsuit01', bluse: 'femaleelegantsuit01', shorts: 'femalecasualsuit02', rock: 'femaleelegantsuit01', sport: 'femalesportsuit01',
  turnschuhe: 'shoes06', laufschuhe: 'shoes05', wanderschuhe: 'shoes02', halbschuhe: 'shoes01', lederschuhe: 'shoes03', hut: 'fedora01'
}
export const FRISUREN = { kurz: 'short02', kurz_glatt: 'short04', scheitel: 'short01', pilz: 'short03', bob: 'bob02', schulterlang: 'long01', lang: 'long01', pferdeschwanz: 'ponytail01', dutt: 'ponytail01', zopf: 'braid01', afro: 'afro01' }
export const BAU = ['normal', 'duenn', 'dick', 'stark', 'alt', 'kind']
/** Expressions made of single movements (ARKit names), "L" at the end stands for both sides. */
export const MIENEN = {
  neutral: {}, laecheln: { mouthSmileL: 0.7, cheekSquintL: 0.5, eyeSquintL: 0.25 }, lachen: { mouthSmileL: 0.85, jawOpen: 0.22, cheekSquintL: 0.8, eyeSquintL: 0.45 },
  schreck: { browInnerUp: 0.9, browOuterUpL: 0.8, eyeWideL: 0.9, jawOpen: 0.5, mouthStretchL: 0.3 }, anstrengung: { browDownL: 0.8, eyeSquintL: 0.6, mouthStretchL: 0.5, jawOpen: 0.22, noseSneerL: 0.4 },
  wut: { browDownL: 1, eyeSquintL: 0.4, noseSneerL: 0.6, mouthPressL: 0.6, jawForward: 0.3 }, trauer: { browInnerUp: 0.8, mouthFrownL: 0.7, mouthShrugLower: 0.4 },
  sorge: { browInnerUp: 0.7, browDownL: 0.2, mouthPressL: 0.4 }, konzentriert: { browDownL: 0.45, eyeSquintL: 0.3, mouthPressL: 0.35 }, ausser_atem: { jawOpen: 0.32, browInnerUp: 0.25, mouthFunnel: 0.15 }
}

/** Read the stock: kopf is koerper.json, puffer the unpacked content of koerper.bin.gz. */
export function lies(kopf, puffer) {
  const feld = (name) => { const f = kopf.felder[name]; if (!f) return null; const [typ, ab, n, mass] = f, a = new TYP[typ](puffer, ab, n); return mass ? Float32Array.from(a, (x) => x * mass) : a }
  const speicher = new Map()
  return { kopf, knochen: kopf.knochen, eltern: kopf.eltern, nr: Object.fromEntries(kopf.knochen.map((n, i) => [n, i])), feld: (n) => { if (!speicher.has(n)) speicher.set(n, feld(n)); return speicher.get(n) } }
}

// ---------- Rotations ----------
export const qInv = ([x, y, z, w]) => [-x, -y, -z, w]
export const qMisch = (a, b, u) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x * (1 - u) + s * b[i] * u), l = Math.hypot(...q) || 1; return q.map((x) => x / l) }
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const eins = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }, punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** Rotation from two directions: a is put exactly onto A, b as close as possible onto B. */
export function qRahmen(a, b, A, B) {
  const basis = (x, y) => { const e = eins(x), z = eins(kreuz(e, y)); return [e, kreuz(z, e), z] }, P = basis(a, b), Q = basis(A, B), m = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(Q[0][i] * P[0][j] + Q[1][i] * P[1][j] + Q[2][i] * P[2][j])
  const t = m[0] + m[4] + m[8]
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4] } else {
    const i = m[0] > m[4] && m[0] > m[8] ? 0 : m[4] > m[8] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + m[4 * i] - m[4 * j] - m[4 * k]) * 2
    q = [0, 0, 0, (m[3 * k + j] - m[3 * j + k]) / s]; q[i] = s / 4; q[j] = (m[3 * j + i] + m[3 * i + j]) / s; q[k] = (m[3 * k + i] + m[3 * i + k]) / s
  }
  const l = Math.hypot(...q); return q.map((x) => x / l)
}

// ---------- Blend and dress the body ----------

/** Shares of the baked bodies from sex and build. */
function anteile(wer, bau, staerke) {
  if (bau === 'kind' || wer === 'kind') return { kind: 1 }
  const g = wer === 'frau' ? 'frau' : 'mann'
  return bau === 'normal' ? { [g]: 1 } : { [g]: 1 - staerke, [g + '_' + bau]: staerke }
}
const normalen = (P, tri, n) => {
  const N = new Float32Array(3 * n)
  for (let i = 0; i < tri.length; i += 3) {
    const a = 3 * tri[i], b = 3 * tri[i + 1], c = 3 * tri[i + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const k of [a, b, c]) { N[k] += x; N[k + 1] += y; N[k + 2] += z }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l }
  return N
}

/** Connected pieces of a mesh: returns for each point the representative of its piece. */
function stuecke(m) {
  const vater = new Int32Array(m.n).map((_, i) => i), wurzel = (i) => { while (vater[i] !== i) i = vater[i] = vater[vater[i]]; return i }, gleich = new Map()
  m.quelle.forEach((q, i) => { if (gleich.has(q)) vater[wurzel(i)] = wurzel(gleich.get(q)); else gleich.set(q, i) })
  for (let i = 0; i < m.dreiecke.length; i += 3) { vater[wurzel(m.dreiecke[i + 1])] = wurzel(m.dreiecke[i]); vater[wurzel(m.dreiecke[i + 2])] = wurzel(m.dreiecke[i]) }
  return wurzel
}
/** Each tooth belongs entirely to the upper or the lower row: if split, the jaw pulls it into a long rod when opening. unten: moves with the jaw, fleisch: gums.
 *  The upper row reaches a little below the lip, and its normals follow the arch so that it is a calm surface in the picture. */
function reihen(m, mass) {
  const wurzel = stuecke(m), je = new Map(), O = m.ort, N = m.normal
  for (let i = 0; i < m.n; i++) { O[3 * i + 2] -= 0.007 * mass; const w = wurzel(i), z = je.get(w) ?? { n: 0, y: 0, x: 0, z: 0 }; z.n++; z.x += O[3 * i]; z.y += O[3 * i + 1]; z.z += O[3 * i + 2]; je.set(w, z) } // behind the lips
  const zahn = [...je.values()].filter((z) => z.n < 200); for (const z of zahn) { z.x /= z.n; z.y /= z.n; z.z /= z.n }
  const my = zahn.reduce((a, z) => a + z.y, 0) / zahn.length, mz = zahn.reduce((a, z) => a + z.z, 0) / zahn.length, steigt = zahn.reduce((a, z) => a + (z.z - mz) * (z.y - my), 0) / zahn.reduce((a, z) => a + (z.z - mz) ** 2, 0) // the biting surface rises toward the back
  const tief = (p) => p.y < my + steigt * (p.z - mz) ? 1 : 0; for (const z of zahn) z.unten = tief(z)
  m.unten = new Float32Array(m.n); m.fleisch = new Uint8Array(m.n)
  for (let i = 0; i < m.n; i++) {
    const [x, y, z] = [0, 1, 2].map((c) => O[3 * i + c]), s = je.get(wurzel(i))
    if (s.n >= 200) { m.fleisch[i] = 1; m.unten[i] = tief({ y, z }); continue }
    m.unten[i] = s.unten; O[3 * i] += 0.14 * (x - s.x) /* close gaps */; O[3 * i + 1] -= (s.unten ? 0.002 + 0.005 * klemm(Math.abs(x) / (0.018 * mass)) : 0.0045 + 0.0015 * klemm(Math.abs(x) / (0.015 * mass))) * mass
    const b = eins([x, 0, 0.7 * (z - mz + 0.012 * mass)]); eins([0, 1, 2].map((c) => 0.2 * N[3 * i + c] + 0.8 * b[c])).forEach((v, c) => { N[3 * i + c] = v })
  }
  // back wall of the mouth cavity: the head is open at the back, otherwise you see through the mouth to the backpack. Top at the palate, bottom at the jaw
  const n = m.n, R = 3, S = 11, P = [], hinten = mz - 0.014 * mass
  for (let r = 0; r < R; r++) for (let j = 0; j < S; j++) { const a = (j / (S - 1) - 0.5) * Math.PI; P.push([[0.03, 0.03, 0.02][r] * mass * Math.sin(a), my + [0.018, 0, -0.022][r] * mass, hinten + 0.01 * mass * (1 - Math.cos(a))]) }
  const lang = (A, f) => { const B = new A.constructor(A.length / n * (n + P.length)); B.set(A); f(B, A.length); return B }, viele = (A, k) => lang(A, (B, ab) => { for (let i = ab; i < B.length; i++) B[i] = A[i % k] })
  Object.assign(m, { ort: lang(O, (B, ab) => B.set(P.flat(), ab)), normal: lang(N, (B, ab) => { for (let i = ab; i < B.length; i += 3) B[i + 2] = 1 }), uv: viele(m.uv, 2), knochen: viele(m.knochen, 4), gewicht: viele(m.gewicht, 4), quelle: lang(m.quelle, (B, ab) => { for (let i = ab; i < B.length; i++) B[i] = 60000 + i - ab }),
    unten: lang(m.unten, (B, ab) => P.forEach((_, i) => { B[ab + i] = Math.floor(i / S) / (R - 1) })), fleisch: lang(m.fleisch, (B, ab) => B.fill(1, ab)), aus: new Float32Array(3 * (n + P.length)), ausN: new Float32Array(3 * (n + P.length)), n: n + P.length })
  const tri = [...m.dreiecke]; for (let r = 1; r < R; r++) for (let j = 1; j < S; j++) { const a = n + r * S + j; tri.push(a - 1, a, a - S, a - 1, a - S, a - S - 1) }
  m.dreiecke = Uint32Array.from(tri); m.ruheOrt = m.ort.slice()
}

/** Connected pieces of a clothing mesh by position: hose, oben, innen (what peeks out under the jacket), schuh.
 *  farbe(u, v) → [r, g, b] reads the image: a piece in the color of the sleeves belongs to the jacket, one in another color to the shirt underneath. */
function zonen(m, huefte, s, name, farbe) {
  const wurzel = stuecke(m), stueck = new Map()
  for (let i = 0; i < m.n; i++) { const w = wurzel(i), k = stueck.get(w) ?? { u: 9, o: -9, x: 0, f: [0, 0, 0], n: 0 }, y = m.ort[3 * i + 1]; k.u = Math.min(k.u, y); k.o = Math.max(k.o, y); k.x = Math.max(k.x, Math.abs(m.ort[3 * i])); if (farbe) { farbe(m.uv[2 * i], m.uv[2 * i + 1]).forEach((c, j) => { k.f[j] += c }) } k.n++; stueck.set(w, k) }
  const oben = [...stueck.values()].filter((k) => k.u > huefte - 0.35 * s).sort((a, b) => b.x - a.x)[0], ton = (k) => k.f.map((c) => c / k.n)
  for (const k of stueck.values()) {
    const fern = farbe && oben ? Math.hypot(...ton(k).map((c, j) => c - ton(oben)[j])) : 0
    k.zone = m.art === 'schuh' ? k.u > 0.05 * s ? 'innen' : 'schuh' : k.o < huefte + 0.2 * s && k.u < huefte - 0.1 * s ? 'hose' : /worksuit/.test(name) ? k.u < huefte ? 'hose' : 'innen' : fern > 16 && k.x < 0.75 * oben.x ? 'innen' : 'oben'
  }
  return Array.from({ length: m.n }, (_, i) => stueck.get(wurzel(i)).zone)
}

/** Two pieces on top of each other: whatever of the inner one lies under the outer one is dropped, and at the edge it steps back behind it. Otherwise the T-shirt pokes through the dungarees. unten: below this nothing of the inner one remains on the torso. */
function darunter(innen, aussen, mass, unten = -9) {
  const zelle = 0.01 * mass, raster = new Set(), q = (v) => Math.floor(v / zelle), key = (x, y, z) => ((x + 512) * 1024 + y) * 1024 + z + 512, { dreiecke: D, ort: O } = aussen, { ort: P, normal: N } = innen
  for (let i = 0; i < D.length; i += 3) { const [a, b, c] = [3 * D[i], 3 * D[i + 1], 3 * D[i + 2]], n = Math.ceil(2 * Math.max(Math.hypot(O[a] - O[b], O[a + 1] - O[b + 1], O[a + 2] - O[b + 2]), Math.hypot(O[a] - O[c], O[a + 1] - O[c + 1], O[a + 2] - O[c + 2])) / zelle) + 1; for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) raster.add(key(...[0, 1, 2].map((k) => q(O[a + k] + s / n * (O[b + k] - O[a + k]) + t / n * (O[c + k] - O[a + k]))))) }
  const lage = Float32Array.from({ length: innen.n }, (_, i) => { for (let s = 0; s < 25; s++) for (const v of s ? [s / 4, -s / 4] : [0]) if (raster.has(key(...[0, 1, 2].map((k) => q(P[3 * i + k] + v * zelle * N[3 * i + k]))))) return v * zelle; return NaN }) // how far the outer one lies in front, negative: behind
  let zu = [], z = []; const Q = innen.quelle, frei = [], fest = [], I = innen.dreiecke // per point before splitting: otherwise every seam gapes
  Q.forEach((p, i) => { fest[p] = P[3 * i + 1] < unten && Math.abs(P[3 * i]) < 0.28 * mass; if (fest[p]) lage[i] ||= 0; frei[p] = Number.isNaN(lage[i]); zu[p] = !frei[p]; z[p] = Math.max(z[p] ?? 0, 0.012 * mass - (lage[i] || (frei[p] ? 1 : 0))) })
  for (let r = 0; r < 3; r++) { // close holes in the middle of the covering: there the view only slipped past a fold
    const n = [], g = [], t = []; for (let i = 0; i < I.length; i += 3) { const d = [Q[I[i]], Q[I[i + 1]], Q[I[i + 2]]]; for (const p of d) for (const o of d) if (o !== p) { n[p] = (n[p] ?? 0) + 1; if (zu[o]) { g[p] = (g[p] ?? 0) + 1; t[p] = Math.max(t[p] ?? 0, z[o]) } } }
    for (const p in g) if (!zu[p] && g[p] >= 0.6 * n[p]) { zu[p] = true; frei[p] = false; z[p] = t[p] }
  }
  for (let r = 0; r < 4; r++) { // the edge slides back softly, and two rows below it stay: otherwise you see skin under a strap
    const nz = z.slice(), nu = zu.slice()
    for (let i = 0; i < I.length; i += 3) { const d = [Q[I[i]], Q[I[i + 1]], Q[I[i + 2]]], m = 0.7 * Math.max(...d.map((p) => z[p])), offen = d.some((p) => !zu[p]); for (const p of d) { if (frei[p]) nz[p] = Math.max(nz[p], m); if (offen && r < 2 && !fest[p]) nu[p] = false } }
    z = nz; zu = nu
  }
  innen.dreiecke = I.filter((_, i, d) => ![0, 1, 2].every((c) => zu[Q[d[i - i % 3 + c]]]))
  for (let i = 0; i < innen.n; i++) for (let c = 0; c < 3; c++) P[3 * i + c] -= z[Q[i]] * N[3 * i + c]
}

/** Skin points that a list treats as covered but that have no fabric over them on the outside: without them the arm is missing under short sleeves. */
function unbedeckt(stoff, punkte, P, haut, mass) {
  const N = normalen(P, haut, P.length / 3)
  const zelle = 0.016 * mass, raster = new Set(), key = (x, y, z) => ((x + 512) * 1024 + y) * 1024 + z + 512, q = (v) => Math.floor(v / zelle)
  for (const { dreiecke: D, ort: O } of stoff) for (let i = 0; i < D.length; i += 3) for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.33, 0.33, 0.34]]) raster.add(key(...[0, 1, 2].map((k) => q(a * O[3 * D[i] + k] + b * O[3 * D[i + 1] + k] + c * O[3 * D[i + 2] + k]))))
  const liegt = (p) => { for (let s = -0.5; s < 8; s++) { const [a, b, c] = [0, 1, 2].map((k) => q(P[3 * p + k] + s * zelle * N[3 * p + k])); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (raster.has(key(a + x, b + y, c + z))) return true } return false }
  const frei = new Set([...punkte].filter((p) => !liegt(p)))
  for (let i = 0; i < 2; i++) { const neu = []; for (let j = 0; j < haut.length; j += 3) { const e = [haut[j], haut[j + 1], haut[j + 2]]; if (e.some((p) => frei.has(p))) neu.push(...e) } for (const p of neu) if (punkte.has(p)) frei.add(p) } // two rows below the hem
  return frei
}

/** How much light reaches the head, 0..1 per point of skin and eyes: lid rim, mouth slit, nostrils and ears lie deep, finer than any shadow map.
 *  Computed once per body build and kept across all scenes, therefore on the body without own face, height and clothing: otherwise the picture would depend on who came first. teile: skin and eyes as {n, quelle, dreiecke, ort, normal}, unten: height of the neck. */
function hoehlen(teile, unten) {
  const Z = 0.0015, raster = new Set(), key = (x, y, z) => ((x + 512) * 2048 + (y & 2047)) * 1024 + z + 512, q = (v) => Math.floor(v / Z)
  for (const { ort: O, dreiecke: D } of teile) for (let i = 0; i < D.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * D[i + k]); if (O[a + 1] < unten) continue
    const u = [0, 1, 2].map((k) => O[b + k] - O[a + k]), v = [0, 1, 2].map((k) => O[c + k] - O[a + k]), n = Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v)) / Z)
    for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) raster.add(key(q(O[a] + (s * u[0] + t * v[0]) / n), q(O[a + 1] + (s * u[1] + t * v[1]) / n), q(O[a + 2] + (s * u[2] + t * v[2]) / n)))
  }
  const R = Array.from({ length: 24 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 24), a = 2.39996 * i; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)] }), W = [2.5, 4, 5.5, 7.5, 10, 13, 17]
  const werte = teile.map((m) => { const je = new Map(); for (let i = 0; i < m.n; i++) {
    if (je.has(m.quelle[i]) || m.ort[3 * i + 1] < unten) continue
    const n = [m.normal[3 * i], m.normal[3 * i + 1], m.normal[3 * i + 2]], x = eins(kreuz(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), y = kreuz(n, x); let frei = 0
    for (const [a, b, c] of R) { const d = [0, 1, 2].map((k) => a * x[k] + b * y[k] + c * n[k]); let zu = 0; for (const w of W) if (raster.has(key(...[0, 1, 2].map((k) => q(m.ort[3 * i + k] + Z * (n[k] + w * d[k])))))) { zu = 1 - 0.5 * w / 17; break } frei += 1 - zu }
    je.set(m.quelle[i], Math.min(1, 1.15 * frei / 24) ** 1.3)
  } return je })
  return werte
}

/** Loose strands at the hairline: thin ribbons that fall from the roots over temple and cheek and follow the wind a little. */
function straehnen(netze, netz, haar, mitte, auge, kopf, mass, s, zahl = 12, flaum = 150) {
  const fest = haar.dicht ? (i) => haar.dicht[i] > 0.5 : () => true // at the rim of the cap the map is transparent: nothing grows there, otherwise tufts stand loose on the forehead
  const P = [], tri = [], lose = [], N = 7, R = [0.081, 0.128, 0.104].map((x) => x * mass), winkel = Array.from({ length: haar.n }, (_, i) => Math.atan2(haar.ort[3 * i] - mitte[0], haar.ort[3 * i + 2] - mitte[2]))
  for (let j = 0; j < zahl; j++) {
    const z = (q) => zufall(s, 900 + 17 * j + q), seite = z(0) < 0.5 ? -1 : 1, a = seite * (0.85 + 0.75 * z(1))
    let ansatz = -1; for (let i = 0; i < haar.n; i++) if (fest(i) && Math.abs(winkel[i] - a) < 0.12 && haar.ort[3 * i + 1] > auge + 0.02 * mass && (ansatz < 0 || haar.ort[3 * i + 1] < haar.ort[3 * ansatz + 1])) ansatz = i
    if (ansatz < 0) continue
    const lang = (0.04 + 0.09 * z(2) ** 2) * mass, breit = (0.0011 + 0.0009 * z(3)) * mass, p = [0, 1, 2].map((c) => haar.ort[3 * ansatz + c]), d = [0.5 * Math.sin(a), 0.5 - z(4), 0.6 * Math.cos(a)], ab = P.length / 3
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), l = Math.hypot(...d) || 1, w = breit * (1 - 0.6 * u); for (const v of [-1, 1]) P.push(p[0] + v * w * Math.cos(a), p[1], p[2] - v * w * Math.sin(a)); lose.push(...Array(2).fill(0.25 * u ** 1.4))
      if (i < N - 1) { const e = ab + 2 * i; tri.push(e, e + 1, e + 2, e + 1, e + 3, e + 2) }
      for (let c = 0; c < 3; c++) { p[c] += lang / (N - 1) * d[c] / l; d[c] += 0.45 * ([seite * (0.25 + 0.5 * z(5)), -1.5, 0.3 * (z(6) - 0.5)][c] - d[c]) }
      const r = Math.hypot(...[0, 1, 2].map((c) => (p[c] - mitte[c] + (c === 1 ? 0.02 * mass : 0)) / R[c])); if (r < 1.05) for (const c of [0, 2]) p[c] = mitte[c] + (p[c] - mitte[c]) * 1.05 / r
    }
  }
  // tied-back hair: ribbons from the hairline over the head to the knot, each with its own shade and height. A smooth cap reads as a doll
  const ton = Array(P.length / 3).fill(1)
  if (/ponytail/.test(haar.name)) {
    const O = Array.from({ length: haar.n }, (_, i) => [0, 1, 2].map((c) => haar.ort[3 * i + c] - mitte[c])).filter((v) => Math.hypot(...v) < 0.15 * mass && v[1] > auge - mitte[1] - 0.05 * mass), L = O.map((v) => Math.hypot(...v)), E = O.map(eins)
    const radius = (e) => { let s1 = 0, g1 = 0; for (let i = 0; i < E.length; i++) { const w = Math.max(0, punkt(E[i], e) - 0.985); if (w) { s1 += w * w * L[i]; g1 += w * w } } return g1 ? s1 / g1 : 0.1 * mass }
    const knoten = eins(O.reduce((b, v) => Math.abs(v[0]) < 0.02 * mass && v[2] < b[2] ? v : b, [0, 0, 0])), N2 = 11
    for (let j = 0; j < 420; j++) {
      const z = (q) => zufall(s, 9000 + 11 * j + q), a = 4.4 * (z(0) - 0.5); let start = null, tief = 9
      for (const e of E) if (Math.abs(Math.atan2(e[0], e[2]) - a) < 0.09 && e[1] < tief && e[1] > -0.35) { tief = e[1]; start = e }
      if (!start) continue; if (z(1) < 0.4) start = eins([start[0] * (1 - 0.6 * z(2)), start[1] + 0.9 * z(2), start[2] * (1 - 0.6 * z(2))])
      const w0 = Math.acos(klemm(punkt(start, knoten), -1, 1)), hebt = (0.0006 + 0.0016 * z(3) ** 2) * mass, breit = (0.0011 + 0.0016 * z(4)) * mass, bogen = 0.16 * (z(5) - 0.5), hell = 0.62 + 0.75 * z(6), ab = P.length / 3, weg = []
      for (let i = 0; i < N2; i++) { const u = 0.04 + 0.1 * z(7) + (0.96 - 0.1 * z(7)) * i / (N2 - 1), f = Math.sin((1 - u) * w0) / Math.sin(w0), h = Math.sin(u * w0) / Math.sin(w0), e = eins(start.map((x, c) => x * f + knoten[c] * h + (c === 1 ? 0.22 * Math.sin(Math.PI * u) * (1 - Math.abs(start[0])) : c === 0 ? bogen * Math.sin(Math.PI * u) : 0))); weg.push([e, radius(e) + hebt * Math.sin(Math.PI * Math.min(1, 0.12 + u))]) }
      const Q = weg.map(([e, r]) => e.map((x, c) => mitte[c] + r * x))
      Q.forEach((p, i) => { const quer = eins(kreuz(minus(Q[Math.min(N2 - 1, i + 1)], Q[Math.max(0, i - 1)]), weg[i][0])), b = breit * Math.sin(Math.PI * (0.03 + 0.85 * i / (N2 - 1))); for (const v of [-1, 1]) { P.push(...p.map((x, c) => x + v * b * quer[c])); lose.push(0); ton.push(hell) } if (i) { const e = ab + 2 * (i - 1); tri.push(e, e + 1, e + 2, e + 1, e + 3, e + 2) } })
    }
  }
  // fuzz: short hairs at the hairline and sticking out on the head, they break up the hard edge
  for (let j = 0; j < flaum; j++) {
    const z = (q) => zufall(s, 5000 + 13 * j + q), oben = j % 7 === 0, a = 3 * (z(0) - 0.5) * (oben ? 2 : 1); let ansatz = -1
    if (oben) { const i = Math.floor(z(1) * haar.n); if (fest(i) && haar.ort[3 * i + 1] > auge + 0.05 * mass) ansatz = i } else for (let i = 0; i < haar.n; i++) if (fest(i) && Math.abs(winkel[i] - a) < 0.1 && haar.ort[3 * i + 1] > auge + 0.015 * mass && (ansatz < 0 || haar.ort[3 * i + 1] < haar.ort[3 * ansatz + 1])) ansatz = i
    if (ansatz < 0) continue
    let neben = ansatz; if (!oben) { const da = []; for (let i = 0; i < haar.n; i++) if (fest(i) && Math.abs(winkel[i] - a) < 0.22 && Math.abs(haar.ort[3 * i + 1] - haar.ort[3 * ansatz + 1]) < 0.014 * mass) da.push(i); neben = da[Math.floor(z(7) * da.length)] ?? ansatz } // spread between two points, otherwise twenty hairs grow out of one
    const p = [0, 1, 2].map((c) => haar.ort[3 * ansatz + c] + z(8) * (haar.ort[3 * neben + c] - haar.ort[3 * ansatz + c]) - (c === 1 && !oben ? 0.003 * mass * z(2) : 0)), aus = eins(p.map((x, c) => x - mitte[c])), lang = (oben ? 0.008 + 0.022 * z(3) : 0.012 + 0.03 * z(3)) * mass, d = oben ? [aus[0] * 0.5 + 0.5 * (z(4) - 0.5), aus[1] * 0.5 + 0.2, aus[2] * 0.5 - 0.7] : [aus[0] * 0.35 + 0.7 * (z(4) - 0.5), 0.75 + 0.4 * z(5), aus[2] * 0.3], ab = P.length / 3, breit = (0.0004 + 0.0004 * z(6)) * mass
    for (let i = 0; i < 4; i++) {
      const u = i / 3, l = Math.hypot(...d) || 1; for (const v of [-1, 1]) P.push(p[0] + v * breit * (1 - 0.8 * u) * Math.cos(a), p[1] + v * breit * 0.4, p[2] - v * breit * (1 - 0.8 * u) * Math.sin(a)); lose.push(0.35 * u, 0.35 * u); ton.push(1.5, 1.5)
      if (i < 3) { const e = ab + 2 * i; tri.push(e, e + 1, e + 2, e + 1, e + 3, e + 2) }
      for (let c = 0; c < 3; c++) { p[c] += lang / 3 * d[c] / l; d[c] += 0.5 * ([aus[0] * 0.2, oben ? 0 : 0.45, -0.9][c] - d[c]) }
    }
  }
  const n = P.length / 3, k = new Uint8Array(4 * n), g = new Float32Array(4 * n); if (!n) return; for (let i = 0; i < n; i++) { k[4 * i] = kopf; g[4 * i] = 1 }
  netz('straehnen', 'haar', Float32Array.from(P), Uint32Array.from({ length: n }, (_, i) => i), new Float32Array(2 * n).fill(0.5), Uint32Array.from(tri), k, g, { bilder: {} }); netze.at(-1).lose = Float32Array.from(lose); while (ton.length < n) ton.push(1); netze.at(-1).ton = ton
}

/** Bun: the ponytail winds around its base, in just under two turns inward and outward. P is modified. */
function dreheDutt(P, dreiecke, quelle, mitte, mass) {
  const vater = Int32Array.from({ length: P.length / 3 }, (_, i) => i), wurzel = (i) => { while (vater[i] !== i) i = vater[i] = vater[vater[i]]; return i }, vorn = new Map(), schweif = []
  for (let i = 0; i < dreiecke.length; i += 3) for (const c of [1, 2]) vater[wurzel(quelle[dreiecke[i + c]])] = wurzel(quelle[dreiecke[i]])
  for (let i = 0; i < vater.length; i++) vorn.set(wurzel(i), Math.max(vorn.get(wurzel(i)) ?? -9, P[3 * i + 2])) // the cap reaches forward, the tail does not
  for (let i = 0; i < vater.length; i++) if (vorn.get(wurzel(i)) < mitte[2] - 0.05 * mass) schweif.push(i)
  else if (P[3 * i + 2] < mitte[2]) { const v = minus([P[3 * i], P[3 * i + 1], P[3 * i + 2]], mitte), l = 0.004 * mass * klemm((mitte[2] - P[3 * i + 2]) / (0.05 * mass)) / Math.hypot(...v); for (let c = 0; c < 3; c++) P[3 * i + c] += l * v[c] } // under the tail the cap was too tight, the skull showed through
  const hoch = schweif.map((i) => P[3 * i + 1]), oben = hoch.reduce((a, y) => Math.max(a, y), -9), unten = hoch.reduce((a, y) => Math.min(a, y), 9), N = 12, bahn = Array.from({ length: N + 1 }, () => [0, 0, 0])
  for (const i of schweif) { const b = bahn[Math.round((oben - P[3 * i + 1]) / (oben - unten) * N)]; b[0] += P[3 * i]; b[1] += P[3 * i + 2]; b[2]++ }
  const an = [bahn[0][0] / bahn[0][2], oben - 0.012 * mass, bahn[0][1] / bahn[0][2]], a = eins(minus(an, mitte)), e = eins(kreuz(a, [0, 1, 0])), f = kreuz(e, a)
  for (const i of schweif) {
    const u = (oben - P[3 * i + 1]) / (oben - unten), k = Math.min(N - 1, Math.floor(u * N)), v = u * N - k, m = [0, 1].map((c) => bahn[k][c] / bahn[k][2] * (1 - v) + bahn[k + 1][c] / bahn[k + 1][2] * v), q = [P[3 * i] - m[0], P[3 * i + 2] - m[1]], l = Math.hypot(...q), z = l > 1e-6 ? 0.019 * mass * Math.tanh(l / (0.016 * mass)) / l : 0
    const w = 2 * Math.PI * 1.75 * u, r = mass * (0.027 - 0.02 * u) + z * q[0], h = mass * (0.004 + 0.02 * u) + z * q[1]
    for (let c = 0; c < 3; c++) P[3 * i + c] = an[c] + h * a[c] + r * (Math.cos(w) * e[c] + Math.sin(w) * f[c])
  }
}

/** Builds a human. wer: mann | frau | kind, bau: BAU, hoehe in meters, kleidung: names, haar: hairstyle, saat: own face. */
export function baueKoerper(V, { wer = 'mann', bau = 'normal', staerke = 0.8, hoehe, kleidung = [], haar = 'kurz', saat: s = 1, haut = 'haut-young-caucasian-male', auge = 'brown', bart = 0, gurte = false, zoneFarbe, haarDicht } = {}) {
  const { nr } = V, J = V.knochen.length, mix = Object.entries(anteile(wer, bau, staerke)).filter(([, w]) => w > 0)
  const roh = new Float32Array(V.feld('mann.punkte').length), gelenk = new Float32Array(3 * J), ruhe = Array.from({ length: J }, () => [0, 0, 0, 0])
  let gross = 0, sohle = 0
  for (const [k, w] of mix) {
    const p = V.feld(k + '.punkte'), g = V.feld(k + '.gelenke'), r = V.feld(k + '.ruhe'), m = V.kopf.koerper[k]
    for (let i = 0; i < roh.length; i++) roh[i] += w * p[i]
    for (let i = 0; i < gelenk.length; i++) gelenk[i] += w * g[i]
    for (let j = 0; j < J; j++) { const f = r[4 * j] * ruhe[j][0] + r[4 * j + 1] * ruhe[j][1] + r[4 * j + 2] * ruhe[j][2] + r[4 * j + 3] * ruhe[j][3] < 0 ? -w : w; for (let c = 0; c < 4; c++) ruhe[j][c] += f * r[4 * j + c] }
    gross += w * m.hoehe; sohle += w * m.sohle
  }
  for (const q of ruhe) { const l = Math.hypot(...q); for (let c = 0; c < 4; c++) q[c] /= l }
  if (bau !== 'kind') { // the average affects both equally: head a bit farther away from the other sex
    const a = V.feld(wer + '.punkte'), b = V.feld((wer === 'frau' ? 'mann' : 'frau') + '.punkte'), hals = gelenk[3 * nr.Neck2 + 1], kinn = gelenk[3 * nr.Head + 1] + 0.02, mitte = [0, 0, 0], kopf = []; let n = 0
    for (let i = 0; i < roh.length; i += 3) { const w = klemm((roh[i + 1] - hals) / (kinn - hals)); if (w > 0) { kopf.push([i, w]); if (w === 1) { n++; for (let c = 0; c < 3; c++) mitte[c] += a[i + c] - b[i + c] } } }
    for (const [i, w] of kopf) for (let c = 0; c < 3; c++) roh[i + c] += (wer === 'frau' ? 0.75 : 0.15) * w * (a[i + c] - b[i + c] - mitte[c] / n)
  }
  const bauart = [wer, bau, staerke].join(), glatt = (V.licht ??= new Map()).has(bauart) ? null : roh.slice(), hals = gelenk[3 * nr.Neck1 + 1]
  const gid = V.feld('gesicht.punkte'), gv = V.feld('gesicht.versatz') // own face: two templates blended so that no two people look alike
  for (const [k, w] of [[0, 0.5], [1, 0.35]]) { const f = Math.floor(zufall(s, 70 + k) * V.kopf.gesichter), ab = 3 * f * gid.length, u = w * (wer === 'frau' ? 0.65 : 1) * (zufall(s, 72 + k) < 0.5 ? -1 : 1); gid.forEach((p, i) => { for (let c = 0; c < 3; c++) roh[3 * p + c] += u * gv[ab + 3 * i + c] }) }
  const mass = (hoehe ?? gross) / gross
  for (let i = 0; i < roh.length; i++) roh[i] = (roh[i] - (i % 3 === 1 ? sohle : 0)) * mass
  for (let i = 0; i < gelenk.length; i++) gelenk[i] = (gelenk[i] - (i % 3 === 1 ? sohle : 0)) * mass

  // an entry may be limited to zones: {teil: 'rock', zonen: ['hose']} wears only the skirt of the costume
  const wk = V.feld('gewichte.knochen'), wa = V.feld('gewichte.anteil'), nur = kleidung.reduce((m, k) => { const n = KLEIDUNG[k.teil ?? k] ?? k.teil ?? k, z = k.zonen, v = m.get(n); return m.set(n, v === undefined ? z ?? null : null) }, new Map()), teile = [...nur.keys()], frisur = haar === 'keins' ? null : FRISUREN[haar] ?? haar
  const verdeckt = new Set(teile.flatMap((k) => { const z = nur.get(k), w = [...(V.feld(k + '.weg') ?? [])], y = gelenk[3 * nr.Hips + 1]; return !z ? w : w.filter((p) => z.includes('hose') ? roh[3 * p + 1] < y + 0.05 * mass : roh[3 * p + 1] > y - 0.02 * mass) })), netze = [], kopf = nr.Head
  if (teile.some((k) => /malecasualsuit0[1235]|elegantsuit01/.test(k) && (nur.get(k)?.includes('oben') ?? true))) { // long sleeves cover the whole arm, the clothing's list leaves gaps
    const bis = Math.abs(gelenk[3 * nr.LeftHand]) - 0.05 * mass; for (let p = 0; p < roh.length / 3; p++) { const x = Math.abs(roh[3 * p]); if (x > 0.115 * mass && x < bis && roh[3 * p + 1] > gelenk[3 * nr.Chest + 1]) verdeckt.add(p) }
  }
  const netz = (name, art, P, quelle, uv, dreiecke, knochen, gewicht, mehr = {}) => {
    const n = quelle.length, ort = new Float32Array(3 * n), k = new Uint8Array(4 * n), g = new Float32Array(4 * n), N0 = normalen(P, Uint32Array.from(dreiecke, (i) => quelle[i]), P.length / 3), normal = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) { const q = quelle[i]; for (let c = 0; c < 3; c++) { ort[3 * i + c] = P[3 * q + c]; normal[3 * i + c] = N0[3 * q + c] } for (let c = 0; c < 4; c++) { k[4 * i + c] = knochen[4 * q + c]; g[4 * i + c] = gewicht[4 * q + c] } }
    netze.push({ name, art, n, ort, normal, uv, dreiecke, knochen: k, gewicht: g, quelle, lose: null, aus: new Float32Array(3 * n), ausN: new Float32Array(3 * n), ...mehr })
  }
  const passe = (name, B, R = roh, s = mass) => { // clothing sits on three support points of the skin each. R: body at size s, on which it is measured
    const s3 = V.feld(name + '.stuetzen'), a = V.feld(name + '.anteile'), v = V.feld(name + '.versatz'), n = s3.length / 3, P = new Float32Array(3 * n), mz = V.kopf.teile[name].mass.map(([p, q, r], c) => q ? Math.abs(R[3 * p + c] - R[3 * q + c]) / r : 0.1 * s)
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) P[3 * i + c] = a[3 * i] * B[3 * s3[3 * i] + c] + a[3 * i + 1] * B[3 * s3[3 * i + 1] + c] + a[3 * i + 2] * B[3 * s3[3 * i + 2] + c] + v[3 * i + c] * mz[c]
    return P
  }
  for (const name of [...teile, frisur, 'auge', 'teethbase', 'eyebrow001', 'eyelashes01'].filter((k) => k && V.kopf.teile[k])) {
    const t = V.kopf.teile[name], s3 = V.feld(name + '.stuetzen'), a = V.feld(name + '.anteile'), n = s3.length / 3, k = new Uint8Array(4 * n), g = new Float32Array(4 * n), fest = ['haar', 'hut', 'braue', 'wimper'].includes(t.art)
    for (let i = 0; i < n; i++) {
      if (fest) { k[4 * i] = kopf; g[4 * i] = 1; continue }
      const sum = new Map()
      for (let c = 0; c < 3; c++) { const w = Math.max(0, a[3 * i + c]), p = s3[3 * i + c]; if (w) for (let b = 0; b < 4; b++) sum.set(wk[4 * p + b], (sum.get(wk[4 * p + b]) ?? 0) + w * wa[4 * p + b]) }
      const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), ges = best.reduce((x, y) => x + y[1], 0) || 1
      best.forEach(([b, w], c) => { k[4 * i + c] = b; g[4 * i + c] = w / ges })
    }
    const punkte = passe(name, roh)
    if (t.art === 'haar' && haar === 'dutt') dreheDutt(punkte, V.feld(name + '.dreiecke'), V.feld(name + '.quelle'), [0, 1, 2].map((c) => gelenk[3 * kopf + c] + (c === 1 ? 0.09 * mass : 0)), mass)
    if (t.art === 'haar') { // volume in strands instead of a smooth cap, the hairline at forehead and temple wanders
      const y0 = gelenk[3 * nr.LeftEye + 1], x0 = gelenk[3 * kopf], z0 = gelenk[3 * kopf + 2] + 0.012 * mass, m0 = y0 + 0.01 * mass
      for (let i = 0; i < punkte.length; i += 3) {
        const x = (punkte[i] - x0) / mass, y = (punkte[i + 1] - m0) / mass, z = (punkte[i + 2] - z0) / mass, r = Math.hypot(x, y, z) || 1, hoch = klemm((y + 0.01) / 0.05) * klemm((0.17 - r) / 0.03); if (!hoch) continue
        const welle1 = 0.5 + 0.5 * Math.sin(60 * x + 14 * z + s), a = hoch * mass * (0.004 + 0.0022 * welle1), stirn = klemm((z - 0.03) / 0.05)
        punkte[i] += a * x / r; punkte[i + 1] += a * y / r + stirn * hoch * mass * 0.005 * Math.sin(150 * x + 3 * s) ; punkte[i + 2] += a * z / r * (1 - 0.6 * stirn)
      }
    }
    netz(name, t.art, punkte, V.feld(name + '.quelle'), V.feld(name + '.uv'), V.feld(name + '.dreiecke'), k, g, { bilder: { farbe: t.art === 'auge' ? `auge-${auge}.webp` : t.farbe, normal: t.normal }, neu: ['braue', 'wimper'].includes(t.art) ? (B) => passe(name, B) : null })
    const m = netze.at(-1)
    const dicht = t.art === 'haar' && haarDicht?.(t.farbe); if (dicht) m.dicht = Float32Array.from({ length: m.n }, (_, i) => dicht(m.uv[2 * i], m.uv[2 * i + 1])) // 0 transparent, 1 full hair
    if (['kleid', 'schuh'].includes(t.art)) { m.zone = zonen(m, gelenk[3 * nr.Hips + 1], mass, name, zoneFarbe?.(t.farbe)); const z = nur.get(name); if (t.art === 'schuh' && !teile.some((k) => /femalecasualsuit02|femaleelegantsuit01/.test(k) && (nur.get(k)?.includes('hose') ?? true))) m.dreiecke = m.dreiecke.filter((_, i) => [0, 1, 2].some((c) => m.ort[3 * m.dreiecke[i - i % 3 + c] + 1] < 0.115 * mass)) /* no socks under long trousers, they poke through */; if (z) m.dreiecke = m.dreiecke.filter((_, i) => z.includes(m.zone[m.dreiecke[i - i % 3]]))
      if (name === KLEIDUNG.jacke) { for (let i = 0; i < m.n; i++) if (m.zone[i] === 'innen') for (let c = 0; c < 3; c++) m.ort[3 * i + c] -= 0.006 * mass * m.normal[3 * i + c] // of the shirt underneath only what the open collar shows remains, otherwise it pokes through at the shoulder
        const oben = gelenk[3 * nr.Neck1 + 1] - 0.03 * mass, mitte = gelenk[3 * nr.Chest + 2], zu = (i) => m.zone[i] === 'innen' && (Math.abs(m.ort[3 * i]) > 0.095 * mass || (m.ort[3 * i + 1] < oben && m.ort[3 * i + 2] < mitte))
        m.dreiecke = m.dreiecke.filter((_, i) => { const d = i - i % 3; return !(zu(m.dreiecke[d]) && zu(m.dreiecke[d + 1]) && zu(m.dreiecke[d + 2])) })
      } }
    if (t.art === 'wimper') { const y = gelenk[3 * nr.LeftEye + 1]; m.dreiecke = m.dreiecke.filter((_, i) => { const d = i - i % 3; return (m.ort[3 * m.dreiecke[d] + 1] + m.ort[3 * m.dreiecke[d + 1] + 1] + m.ort[3 * m.dreiecke[d + 2] + 1]) / 3 > y - 0.001 * mass }) } // otherwise lower lashes lie like a grid over the eye
    if (t.art === 'auge') for (let i = 0; i < m.n; i++) m.ort[3 * i + 2] -= 0.0014 * mass // otherwise the white pokes through at the corner of the eye
    if (t.art === 'zahn') reihen(m, mass)
  }
  const latz = netze.find((m) => m.name === KLEIDUNG.latzhose), dazu = latz && netze.filter((m) => m.art === 'kleid' && m !== latz)
  for (const m of dazu ?? []) if (m.name === KLEIDUNG.jacke) darunter(latz, m, mass); else darunter(m, latz, mass, gelenk[3 * nr.Hips + 1] + 0.07 * mass)
  { // skin, without what clothing covers. Built last so that it knows where fabric really lies, and still the first mesh
    const stoff = netze.filter((m) => m.art === 'kleid' || m.art === 'schuh'), hoehen = (z) => stoff.flatMap((m) => { const y = []; if (m.art === 'kleid') for (const i of m.dreiecke) if ((m.zone[i] === 'hose') === z) y.push(m.ort[3 * i + 1]); return y }), saum = hoehen(false).reduce((a, y) => Math.min(a, y), 9), bund = hoehen(true).reduce((a, y) => Math.max(a, y), 0)
    for (const p of unbedeckt(stoff, verdeckt, roh, Uint32Array.from(V.feld('haut.dreiecke'), (i) => V.feld('haut.quelle')[i]), mass)) verdeckt.delete(p)
    if ([...nur.values()].some((z) => z) && Math.abs(saum - bund) < 0.06 * mass) for (const p of [...verdeckt]) if (Math.abs(roh[3 * p + 1] - (saum + bund) / 2) < 0.05 * mass && Math.abs(roh[3 * p]) < 0.2 * mass) verdeckt.delete(p) // between hem and waistband there is skin, not a hole
    const q = V.feld('haut.quelle'), alle = V.feld('haut.dreiecke'), tri = []
    for (let i = 0; i < alle.length; i += 3) if (![0, 1, 2].every((c) => verdeckt.has(q[alle[i + c]]))) tri.push(alle[i], alle[i + 1], alle[i + 2])
    // islands under the fabric are dropped, and at the edge of collar and cuffs the skin steps back a little: otherwise it pokes through
    const vater = new Map(), wurzel = (i) => { let r = i; while ((vater.get(r) ?? r) !== r) r = vater.get(r); vater.set(i, r); return r }, zahl = new Map()
    for (let i = 0; i < tri.length; i += 3) { const a = wurzel(q[tri[i]]); for (const c of [1, 2]) vater.set(wurzel(q[tri[i + c]]), a) }
    for (let i = 0; i < tri.length; i += 3) { const w = wurzel(q[tri[i]]); zahl.set(w, (zahl.get(w) ?? 0) + 1) }
    const rest = tri.filter((_, i) => zahl.get(wurzel(q[tri[i - i % 3]])) > 150), P = roh.slice(), rand = new Map([...verdeckt].map((p) => [p, 1])), N0 = normalen(roh, Uint32Array.from(alle, (i) => q[i]), roh.length / 3)
    for (const f of [0.99, 0.45]) { const neu = []; for (let i = 0; i < alle.length; i += 3) { const e = [0, 1, 2].map((c) => q[alle[i + c]]); if (e.some((p) => rand.has(p))) for (const p of e) if (!rand.has(p)) neu.push(p) } for (const p of neu) rand.set(p, f) }
    for (const [p, f] of rand) for (let c = 0; c < 3; c++) P[3 * p + c] -= 0.012 * mass * f * N0[3 * p + c]
    netz('haut', 'haut', P, q, V.feld('haut.uv'), Uint32Array.from(rest), wk, Float32Array.from(wa, (x, i) => { const j = i & ~3; return x / (wa[j] + wa[j + 1] + wa[j + 2] + wa[j + 3]) }) /* sum exactly 1: rounded to 255 up to 1 % is missing, which pulls the skin toward the world origin, jagged at the chin and more so the farther out */, { bilder: { farbe: haut + '.webp' } }); netze.unshift(netze.pop())
  }
  // how freely does a point hang? Hair by the distance from the skull, the hem around the hips
  const kz = [gelenk[3 * kopf], gelenk[3 * kopf + 1] + 0.09 * mass, gelenk[3 * kopf + 2] + 0.01], huefte = gelenk[3 * nr.Hips + 1]
  if (frisur && netze.some((m) => m.name === frisur)) straehnen(netze, netz, netze.find((m) => m.name === frisur), kz, gelenk[3 * nr.LeftEye + 1], kopf, mass, s, /long|bob/.test(frisur) ? 12 : 0, /afro|ponytail/.test(frisur) ? 0 : 150) // tied back, everything lies close: single strands read as wires in close-ups
  for (const m of netze) {
    if (m.art === 'haar' && !m.lose) { // the fringe ends as an arc above the eyes, otherwise an eye is missing in close-ups
      const e = [0, 1, 2].map((c) => (gelenk[3 * nr.LeftEye + c] + gelenk[3 * nr.RightEye + c]) / 2)
      for (let i = 0; i < m.n; i++) { const x = m.ort[3 * i], y = m.ort[3 * i + 1], z = m.ort[3 * i + 2]; if (z < e[2] - 0.045 * mass) continue; const bogen = e[1] + mass * (0.03 + 0.006 * Math.sin(x * 900) - 34 * Math.max(0, Math.abs(x) / mass - 0.04) ** 1.5); if (y < bogen) m.ort[3 * i + 1] = bogen + 0.12 * (y - bogen) }
    }
    if (m.art === 'haar' && !m.lose) m.lose = Float32Array.from({ length: m.n }, (_, i) => klemm((Math.hypot(m.ort[3 * i] - kz[0], m.ort[3 * i + 1] - kz[1], m.ort[3 * i + 2] - kz[2]) - 0.135 * mass) / (0.3 * mass)))
    if (m.art === 'kleid') m.lose = Float32Array.from({ length: m.n }, (_, i) => (m.ort[3 * i + 2] > 0.02 ? 0.3 : 0.2) * klemm(1 - Math.abs(m.ort[3 * i + 1] - huefte + 0.06) / 0.2))
  }
  // depth of the back over the clothing, the backpack rests against it. Straps run as a band over shoulder and chest back under the arm
  const huelle = netze.filter((m) => m.art === 'kleid' || m.art === 'haut'), brust = [0, 1, 2].map((c) => gelenk[3 * nr.Chest + c]); let ruecken = 0.1 * mass
  for (const m of huelle) for (let i = 0; i < m.n; i++) if (Math.abs(m.ort[3 * i]) < 0.12 * mass && Math.abs(m.ort[3 * i + 1] - brust[1] + 0.02 * mass) < 0.12 * mass) ruecken = Math.max(ruecken, brust[2] - m.ort[3 * i + 2])
  for (const m of netze) if (m.art === 'haar') for (let i = 0; i < m.n; i++) { const y = m.ort[3 * i + 1], w = klemm((gelenk[3 * nr.Neck1 + 1] - y) / (0.12 * mass)), grenze = brust[2] - ruecken - 0.025 * mass; if (w > 0 && m.ort[3 * i + 2] < grenze) m.ort[3 * i + 2] += w * 0.75 * (grenze - m.ort[3 * i + 2]) } // long hair lies against the back
  if (gurte) { // band from the backpack over the shoulder, down the chest and under the arm back to its side: both ends lie behind
    const flaechen = [], ecke = (m, i) => [m.ort[3 * i], m.ort[3 * i + 1], m.ort[3 * i + 2]], rumpf = (m, i) => { const x = Math.abs(m.ort[3 * i]), y = m.ort[3 * i + 1] - brust[1]; return x < 0.24 * mass && y > -0.36 * mass && y < 0.3 * mass && !/ForeArm|Hand|(Left|Right)Arm/.test(V.knochen[m.knochen[4 * i]]) }
    for (const m of huelle) for (let i = 0; i < m.dreiecke.length; i += 3) { const e = [0, 1, 2].map((c) => m.dreiecke[i + c]); if (e.every((j) => rumpf(m, j))) { const [a, b, c] = e.map((j) => ecke(m, j)); flaechen.push({ m, e, a, u: minus(b, a), v: minus(c, a) }) } }
    /** Outermost spot of the clothing on the ray o + l·d, with the weights of its three corners. */
    const treffer = (o, d) => {
      let best = null
      for (const f of flaechen) { const p = kreuz(d, f.v), det = punkt(f.u, p); if (Math.abs(det) < 1e-12) continue; const s = minus(o, f.a), u = punkt(s, p) / det; if (u < 0 || u > 1) continue; const q = kreuz(s, f.u), v = punkt(d, q) / det, l = punkt(f.v, q) / det; if (v >= 0 && u + v <= 1 && l > (best?.l ?? 0)) best = { l, f, w: [1 - u - v, u, v] } }
      return best
    }
    const P = [], tri = [], k = [], g = [], mitte = [brust[1] + 0.02 * mass, brust[2] + 0.01 * mass], N = [22, 18]
    for (const seite of [-1, 1]) {
      const linie = []
      for (const teil of [0, 1]) for (let j = teil; j < N[teil]; j++) { // first over the shoulder in the plane x = 9.5 cm, then horizontally around the rib cage
        const u = j / (N[teil] - 1), a = teil ? (0.21 + 0.67 * u) * Math.PI : (-0.6 + 1.22 * u) * Math.PI, d = teil ? [seite * Math.sin(a), 0, Math.cos(a)] : [0, Math.cos(a), Math.sin(a)], o = teil ? [0, mitte[0] - (0.05 + 0.17 * u * (2 - u)) * mass, mitte[1]] : [seite * 0.095 * mass, ...mitte], t = treffer(o, d)
        const rand = Math.max(...[-1, 1].map((s) => treffer(o.map((x, c) => x + (c === teil ? s * 0.015 * mass : 0)), d)?.l ?? 0)) // counts too, otherwise it dips under the collar
        if (t) linie.push({ o, d, t, l: Math.max(t.l, Math.min(t.l + 0.012 * mass, rand)) })
      }
      if (linie.length < 12) continue
      for (let r = 0; r < 6; r++) linie.map((x, j) => Math.max(x.l0 ??= x.l, (linie[Math.max(0, j - 1)].l + 2 * x.l + linie[Math.min(linie.length - 1, j + 1)].l) / 4)).forEach((l, j) => { linie[j].l = l }) // under tension it bridges folds and flaps
      const ab = P.length / 3, rund = (B) => B.map((p, j) => Math.abs(j - N[0]) > 4 ? p : p.map((x, c) => (B[j - 1][c] + 2 * x + B[j + 1][c]) / 4)), bahn = (h) => rund(rund(rund(linie.map(({ o, d, l }) => o.map((x, c) => x + (l + h * mass) * d[c]))))), innen = bahn(0.002), aussen = bahn(0.008), z = brust[2] - ruecken
      linie.forEach(({ t: { f, w } }, j) => {
        const nach = Math.min(linie.length - 1, j + 1), vor = Math.max(0, j - 1), quer = eins(kreuz(minus(innen[nach], innen[vor]), minus(aussen[j], innen[j]))), ende = klemm((j - linie.length + 4) / 3), breit = 0.019 - 0.008 * klemm((j - 20) / 6), je = new Map()
        for (const p of [innen[j], aussen[j]]) p[2] += ende * Math.min(0, z - p[2]) // the last piece runs up to the backpack
        f.e.forEach((i, c) => { for (let n = 0; n < 4; n++) je.set(f.m.knochen[4 * i + n], (je.get(f.m.knochen[4 * i + n]) ?? 0) + w[c] * f.m.gewicht[4 * i + n]) })
        const vier = [...je].sort((x, y) => y[1] - x[1]).slice(0, 4), summe = vier.reduce((s, [, x]) => s + x, 0)
        for (const [p, s] of [[innen[j], -1], [aussen[j], -1], [aussen[j], 1], [innen[j], 1]]) { for (let c = 0; c < 3; c++) P.push(p[c] + s * breit * mass * quer[c]); for (let n = 0; n < 4; n++) { k.push(vier[n]?.[0] ?? 0); g.push((vier[n]?.[1] ?? 0) / summe) } }
        if (j) for (let n = 0; n < 4; n++) { const e = ab + 4 * j - 4 + n, e2 = ab + 4 * j - 4 + (n + 1) % 4; tri.push(e, e2, e + 4, e2, e2 + 4, e + 4) }
      })
    }
    const n = P.length / 3; netz('gurte', 'gurt', Float32Array.from(P), Uint32Array.from({ length: n }, (_, i) => i), new Float32Array(2 * n).fill(0.5), Uint32Array.from(tri), Uint8Array.from(k), Float32Array.from(g), { bilder: {} })
  }
  { // redness: cheeks, nose, ears, chin. Places from eyes and teeth, strength per person
    const h = netze[0], w = h.roete = new Float32Array(h.n), e = [0, 1, 2].map((c) => gelenk[3 * nr.LeftEye + c]), z = netze.find((m) => m.art === 'zahn'), mund = z ? z.ort.reduce((a, v, i) => i % 3 === 1 ? a + v / z.n : a, 0) : e[1] - 0.065 * mass, kraft = 0.45 + 0.4 * zufall(s, 88), ex = Math.abs(e[0]), hoch = e[1] - mund
    const orte = [[1.45 * ex, mund + 0.52 * hoch, e[2] - 0.005 * mass, 0.022, 0.9], [0, mund + 0.45 * hoch, e[2] + 0.035 * mass, 0.013, 1], [0.078 * mass, e[1] - 0.012 * mass, e[2] - 0.085 * mass, 0.026, 1], [0, mund - 0.45 * hoch, e[2] + 0.015 * mass, 0.012, 0.4]]
    for (let i = 0; i < h.n; i++) { if (h.ort[3 * i + 1] < mund - 0.08 * mass) continue; const x = Math.abs(h.ort[3 * i] - gelenk[3 * kopf]), y = h.ort[3 * i + 1], t = h.ort[3 * i + 2]; for (const [a, b, c, r, f] of orte) w[i] += kraft * f * Math.exp(-((x - a) ** 2 + (y - b) ** 2 + 0.5 * (t - c) ** 2) / (r * mass) ** 2) }
  }
  const schopf = netze.find((m) => m.art === 'haar' && m.name !== 'straehnen')
  if (schopf) { // scalp under the hair in hair color, otherwise it flashes red at the parting
    const h = netze[0], zelle = 0.012 * mass, raster = new Map(), key = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791, unten = gelenk[3 * kopf + 1] + 0.03 * mass, w = h.schopf = new Float32Array(h.n), q = (v) => Math.floor(v / zelle)
    for (let i = 0; i < schopf.n; i++) { const p = [0, 1, 2].map((c) => schopf.ort[3 * i + c]), s = key(...p.map(q)); if (!raster.has(s)) raster.set(s, []); raster.get(s).push([...p, schopf.dicht?.[i] ?? 1]) } // transparent parts do not count, otherwise there are blotches on forehead and temples
    for (let i = 0; i < h.n; i++) {
      const p = [0, 1, 2].map((c) => h.ort[3 * i + c] + 0.006 * mass * h.normal[3 * i + c]); if (h.ort[3 * i + 1] < unten) continue
      const [a, b, c] = p.map(q); let nah = 0
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const o of raster.get(key(a + x, b + y, c + z)) ?? []) if (Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < 0.014 * mass) nah += o[3]
      w[i] = klemm((nah - 1) / 4) * (h.ort[3 * i + 2] > gelenk[3 * kopf + 2] ? klemm((h.ort[3 * i + 1] - gelenk[3 * nr.LeftEye + 1]) / (0.03 * mass)) : 1) // in front of the ears only above the eyes, otherwise there are blotches on the cheek
    }
  }
  if (bart) { // beard: cheeks, chin and upper lip a bit fuller, leib.js colors by the weight
    const m = netze[0], z = netze.find((x) => x.art === 'zahn'), mund = [0, 1, 2].map((c) => { let u = 9, o = -9; for (let i = 0; i < z.n; i++) { u = Math.min(u, z.ort[3 * i + c]); o = Math.max(o, z.ort[3 * i + c]) } return c === 2 ? o : (u + o) / 2 }), w = m.bart = new Float32Array(m.n)
    for (let i = 0; i < m.n; i++) {
      const x = Math.abs(m.ort[3 * i] - mund[0]) / mass, y = (m.ort[3 * i + 1] - mund[1]) / mass, t = (mund[2] - m.ort[3 * i + 2]) / mass; if (y < -0.085 || y > 0.06 || t > 0.1 || x > 0.085) continue
      const lippe = Math.hypot(x / 0.031, (y + 0.001) / 0.0125), oben = 0.021 + 0.4 * Math.max(0, x - 0.04); w[i] = klemm((oben - y) / 0.008) * klemm((lippe - 1) / 0.25) * klemm((y + 0.085) / 0.02) * klemm((0.1 - t) / 0.02)
      const h = bart * w[i] * mass * 0.004; for (let c = 0; c < 3; c++) m.ort[3 * i + c] += h * m.normal[3 * i + c]
    }
  }
  if (glatt) {
    const teil = (name, P) => { const quelle = V.feld(name + '.quelle'), dreiecke = V.feld(name + '.dreiecke'), n = quelle.length, N = normalen(P, Uint32Array.from(dreiecke, (i) => quelle[i]), P.length / 3), je = (A) => { const aus = new Float32Array(3 * n); quelle.forEach((q, i) => { for (let c = 0; c < 3; c++) aus[3 * i + c] = A[3 * q + c] }); return aus }; return { n, quelle, dreiecke, ort: je(P), normal: je(N) } }, auge = teil('auge', passe('auge', glatt, glatt, 1))
    for (let i = 2; i < auge.ort.length; i += 3) auge.ort[i] -= 0.0014 // as above
    V.licht.set(bauart, hoehlen([teil('haut', glatt), auge], hals + 0.02))
  }
  for (const [m, werte] of [[netze[0], V.licht.get(bauart)[0]], [netze.find((x) => x.art === 'auge'), V.licht.get(bauart)[1]]]) if (m) m.hell = Float32Array.from(m.quelle, (q) => werte.get(q) ?? 1)
  return new Mensch(V, { ruecken, netze, gelenk, ruhe, roh, mass, hoehe: gross * mass, passt: netze.filter((m) => m.neu), saat: s })
}

const TAKT = 1 / 30, NACH = 14
/** Response of a damped oscillator to the last frames, sum 1. */
const ANTWORT = (() => { const f = 2.1, d = 0.32, w = 2 * Math.PI * f, h = Array.from({ length: NACH }, (_, i) => { const t = (i + 0.5) * TAKT; return Math.exp(-d * w * t) * Math.sin(w * Math.sqrt(1 - d * d) * t) }), s = h.reduce((a, b) => a + b, 0); return h.map((x) => x / s) })()

class Mensch {
  constructor(V, x) {
    Object.assign(this, x); this.V = V; const J = this.J = V.knochen.length
    this.welt = new Float32Array(12 * J); this.traege = new Float32Array(12 * J); this.ort = new Float32Array(3 * J)
    this.rid = V.feld('regung.punkte'); this.rv = V.feld('regung.versatz'); this.letzte = null
    this.versatz = [] // bones in T-pose relative to the parent
    for (let j = 0; j < J; j++) { const p = V.eltern[j]; this.versatz.push(p < 0 ? [0, 0, 0] : qDreh(x.ruhe[p], [0, 1, 2].map((c) => x.gelenk[3 * j + c] - x.gelenk[3 * p + c]))) }
    this.sohle = Math.max(0, -Math.min(0, ...x.netze.filter((m) => m.art === 'schuh').map((m) => m.ort.reduce((a, v, i) => i % 3 === 1 ? Math.min(a, v) : a, 0)))) // thickness of the shoe sole under the foot
    this.bein = Math.hypot(...this.versatz[V.nr.LeftShin]) + Math.hypot(...this.versatz[V.nr.LeftFoot]); this.huefte = x.gelenk[3 * V.nr.Hips + 1]
    const stelle = new Map(), haut = x.netze[0]; haut.quelle.forEach((q, i) => { if (!stelle.has(q)) stelle.set(q, []); stelle.get(q).push(i) })
    this.gesicht = [...this.rid].map((p) => stelle.get(p) ?? []); this.hautRuhe = haut.ort.slice()
  }
  /** Forward pass through the skeleton. h: {dreh: [global rotation per bone, null inherits], lokal: {bone: rotation in parent}, wurzel: position of the hip, dehnung: {bone: factor}} */
  gelenke(h, M, ort = this.ort) {
    const { eltern } = this.V, q = []
    for (let j = 0; j < this.J; j++) {
      const p = eltern[j]; q[j] = h.dreh[j] ?? (p < 0 ? [0, 0, 0, 1] : q[p])
      if (h.lokal?.[j]) q[j] = qMal(q[p], h.lokal[j])
      let x, y, z
      if (p < 0 || j === 1) [x, y, z] = h.wurzel
      else { const f = h.dehnung?.[j] ?? 1, v = qDreh(q[p], this.versatz[j]); x = ort[3 * p] + f * v[0]; y = ort[3 * p + 1] + f * v[1]; z = ort[3 * p + 2] + f * v[2] }
      ort[3 * j] = x; ort[3 * j + 1] = y; ort[3 * j + 2] = z
      const [a, b, c, d] = qMal(q[j], this.ruhe[j]), gx = this.gelenk[3 * j], gy = this.gelenk[3 * j + 1], gz = this.gelenk[3 * j + 2], o = 12 * j
      const m0 = 1 - 2 * (b * b + c * c), m1 = 2 * (a * b - c * d), m2 = 2 * (a * c + b * d), m4 = 2 * (a * b + c * d), m5 = 1 - 2 * (a * a + c * c), m6 = 2 * (b * c - a * d), m8 = 2 * (a * c - b * d), m9 = 2 * (b * c + a * d), m10 = 1 - 2 * (a * a + b * b)
      M[o] = m0; M[o + 1] = m1; M[o + 2] = m2; M[o + 3] = x - m0 * gx - m1 * gy - m2 * gz; M[o + 4] = m4; M[o + 5] = m5; M[o + 6] = m6; M[o + 7] = y - m4 * gx - m5 * gy - m6 * gz; M[o + 8] = m8; M[o + 9] = m9; M[o + 10] = m10; M[o + 11] = z - m8 * gx - m9 * gy - m10 * gz
    }
    return q
  }
  /** haltung(t) → h as in gelenke. miene: {movement: 0..1}, wind: [x, z] in m/s, luft: strength of the airflow. */
  stelle(haltung, t, { miene = {}, wind = null, luft = 1 } = {}) {
    const M = this.welt, S = this.traege, q = this.q = this.gelenke(haltung(t), M)
    if (this.netze.some((m) => m.lose)) { // swing against the moving center of the body, otherwise the hair would lag behind at constant speed
      const K = this.puffer ??= new Float32Array(12 * this.J), o = this.pufferOrt ??= new Float32Array(3 * this.J), v0 = haltung(t - 0.2).wurzel, v1 = haltung(t + 0.2).wurzel, v = v0.map((x, c) => (v1[c] - x) / 0.4)
      S.fill(0)
      for (let i = 0; i < NACH; i++) { const dt = (i + 0.5) * TAKT; this.gelenke(haltung(t - dt), K, o); for (let k = 0; k < S.length; k++) S[k] += ANTWORT[i] * (K[k] + (k % 4 === 3 ? v[(k % 12 - 3) / 4] * dt : 0)) }
      const zug = [0, 1, 2].map((c) => (c === 1 ? 0 : wind?.[c / 2] ?? 0) - luft * v[c]), l = Math.hypot(...zug)
      this.zug = zug.map((x) => l > 0.2 ? x * 0.17 * l / (l * l + 45) : 0) // air pushes loose things backward: barely when walking, strongly when sprinting, at most 17 cm at the tip
    }
    this.regt(miene)
    for (const m of this.netze) {
      const { ort: P, normal: N, knochen: k, gewicht: g, aus: A, ausN: B, lose } = m, z = this.zug
      for (let i = 0, a = 0, b = 0; i < m.n; i++, a += 3, b += 4) {
        const x = P[a], y = P[a + 1], w = P[a + 2], nx = N[a], ny = N[a + 1], nz = N[a + 2]
        let X = 0, Y = 0, Z = 0, U = 0, W = 0, Q = 0
        for (let c = 0; c < 4; c++) {
          const e = g[b + c]; if (e === 0) continue
          const o = 12 * k[b + c]
          X += e * (M[o] * x + M[o + 1] * y + M[o + 2] * w + M[o + 3]); Y += e * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * w + M[o + 7]); Z += e * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * w + M[o + 11])
          U += e * (M[o] * nx + M[o + 1] * ny + M[o + 2] * nz); W += e * (M[o + 4] * nx + M[o + 5] * ny + M[o + 6] * nz); Q += e * (M[o + 8] * nx + M[o + 9] * ny + M[o + 10] * nz)
        }
        if (lose && lose[i] > 0) {
          const l = lose[i]; let sx = 0, sy = 0, sz = 0
          for (let c = 0; c < 4; c++) { const e = g[b + c]; if (e === 0) continue; const o = 12 * k[b + c]; sx += e * (S[o] * x + S[o + 1] * y + S[o + 2] * w + S[o + 3]); sy += e * (S[o + 4] * x + S[o + 5] * y + S[o + 6] * w + S[o + 7]); sz += e * (S[o + 8] * x + S[o + 9] * y + S[o + 10] * w + S[o + 11]) }
          X += l * (sx - X) + l * l * z[0]; Z += l * (sz - Z) + l * l * z[2]
          Y += l * (sy - Y) + l * l * (Math.hypot(z[0], z[2]) * 0.45 + 0.02 * welle(this.saat + 11, t * 5 - y * 9))
        }
        A[a] = X; A[a + 1] = Y; A[a + 2] = Z; B[a] = U; B[a + 1] = W; B[a + 2] = Q
      }
    }
    return q
  }
  /** Apply movements to the rest pose of the face. */
  regt(r) {
    const alle = {}, namen = this.V.kopf.regungen
    for (const [k, w] of Object.entries(r)) if (w > 0.002) for (const n of k.endsWith('L') ? [k.slice(0, -1) + 'Left', k.slice(0, -1) + 'Right'] : [k]) if (namen.includes(n)) alle[n] = w
    const zu = 0.14 * klemm(1 - (alle.jawOpen ?? 0) / 0.12); if (zu > 0.002) alle.mouthClose = Math.max(alle.mouthClose ?? 0, zu) // at rest the lips lie on each other, the template leaves a slit
    const key = Object.entries(alle).map(([k, w]) => k + w.toFixed(3)).join(); if (key === this.letzte) return
    this.letzte = key
    const n = this.rid.length, d = new Float32Array(3 * n), haut = this.netze[0].ort
    for (const [k, w] of Object.entries(alle)) { const ab = 3 * n * namen.indexOf(k); for (let i = 0; i < 3 * n; i++) d[i] += w * this.mass * this.rv[ab + i] }
    haut.set(this.hautRuhe)
    this.gesicht.forEach((liste, i) => { for (const p of liste) for (let c = 0; c < 3; c++) haut[3 * p + c] += d[3 * i + c] })
    const B = this.roh.slice(); this.rid.forEach((p, i) => { for (let c = 0; c < 3; c++) B[3 * p + c] += d[3 * i + c] })
    for (const m of this.netze) if (m.unten) { const w = klemm((alle.jawOpen ?? 0) + 0.25 * (alle.mouthLowerDownLeft ?? 0)); for (let i = 0; i < m.n; i++) { m.ort[3 * i + 1] = m.ruheOrt[3 * i + 1] - 0.036 * m.unten[i] * w * this.mass; m.ort[3 * i + 2] = m.ruheOrt[3 * i + 2] - (0.008 * m.unten[i] * w + 0.007 * klemm(1 - w / 0.1)) * this.mass } } // farther back when the mouth is closed, otherwise a white line stands between the lips
    for (const m of this.passt) { const P = m.neu(B); m.quelle.forEach((q, i) => { for (let c = 0; c < 3; c++) m.ort[3 * i + c] = P[3 * q + c] }) }
  }
  /** Where a backpack rests: it leans on the line from the shoulders to the lower back and not on the chest alone, otherwise it hangs free in the air at the bottom when bending. → {ort, dreh}, axes of the body */
  ruecklage() {
    const { nr } = this.V, m = this.mass, c = 3 * nr.Chest, G = this.gelenk, an = (j, y) => { const o = 12 * nr[j], p = [G[c], G[c + 1] + y * m, G[c + 2] - this.ruecken]; return [0, 1, 2].map((r) => this.welt[o + 4 * r] * p[0] + this.welt[o + 4 * r + 1] * p[1] + this.welt[o + 4 * r + 2] * p[2] + this.welt[o + 4 * r + 3]) }
    const oben = an('Chest', 0.1), unten = an('Spine1', -0.24), dreh = qRahmen([0, 1, 0], [1, 0, 0], minus(oben, unten), qDreh(this.q[nr.Chest], [1, 0, 0])), zurueck = qDreh(dreh, [0, 0, -1])
    const buckel = Math.max(0, ...[an('Chest', -0.05), an('Spine2', -0.14)].map((p) => 0.6 * punkt(minus(p, oben), zurueck))) // the rounded back pushes it out, the padding gives way
    return { ort: qDreh(dreh, [0, -0.15 * m, -buckel]).map((x, i) => x + oben[i]), dreh }
  }
  gelenkOrt(name) { const j = 3 * this.V.nr[name]; return [this.ort[j], this.ort[j + 1], this.ort[j + 2]] }
}

// ---------- Posture ----------

/** Fingers, rotations in the parent: loosely bent, greif 0..1 closes the fist, spreiz 0..1 opens it. */
export function finger(V, seite, greif = 0, spreiz = 0, s = 1, t = 0) {
  const aus = {}, v = seite === 'Left' ? 1 : -1
  ;['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, i) => {
    const locker = 27 + 6 * i + 4 * welle(s + i, t * 0.7), zu = [72, 88, 55], fach = (1.5 - i) * (3 - 10 * spreiz)
    for (const [g, a] of [[2, 1], [3, 1.25], [4, 0.7]]) {
      const b = qAchse([0, 0, 1], -v * (locker * a * (1 - spreiz) * (1 - greif) + zu[g - 2] * greif) * GRAD)
      aus[V.nr[`${seite}Hand${f}${g}`]] = g === 2 ? qMal(qAchse([0, 1, 0], v * fach * GRAD), b) : b
    }
  })
  const d = 6 * (1 - greif) + 24 * greif - 10 * spreiz // the thumb bends toward the fingers and lies against the index finger when gripping
  aus[V.nr[seite + 'HandThumb1']] = qMal(qAchse([0, 1, 0], -v * (10 + 10 * greif) * GRAD), qAchse([1, 0, 0], (78 * greif - 22 * spreiz) * GRAD))
  for (const g of [2, 3]) aus[V.nr[seite + 'HandThumb' + g]] = qAchse([0, 1, 0], v * d * GRAD)
  return aus
}

/** Target of a foot: where the puppet's foot stands. h.tritt: [x, height of the ankle above the stance, z] per foot. kraft 0 when sitting and lying, no foot carries weight then. */
function fussziel(k, h, i) {
  const { nr } = k.V, seite = ['Left', 'Right'][i], [H, K, A] = ['Leg', 'Shin', 'Foot'].map((x) => k.gelenkOrt(seite + x)), fuss = 3 * nr[seite + 'Foot'], zeh = nr[seite + 'ToeBase'], [x, y, z] = h.tritt[i], v = qDreh(h.dreh[nr.Hips], [0, 0, 1])
  const halb = qDreh(h.dreh[nr[seite + 'Foot']] ?? qAchse([0, 1, 0], Math.atan2(v[0], v[2])), k.versatz[zeh])
  if (h.pedal) return { seite, H, K, A, kraft: 1, ziel: h.pedal[i].map((p, c) => c === 1 ? p + k.gelenk[fuss + 1] + k.sohle : p - 0.8 * halb[c]) } // the ball of the foot stands on the step
  return { seite, H, K, A, kraft: klemm(((H[1] - A[1]) / k.bein - 0.5) / 0.2), ziel: [x - halb[0] / 2, h.boden + k.gelenk[fuss + 1] + k.sohle + y, z - halb[2] / 2] }
}
/** How much higher the hip must be so that the standing leg stays as straight as before with the puppet's shorter step. */
export function streckung(k, h, M) {
  if (h.pedal) return 0
  k.gelenke(h, M); let s = 0, g = 0
  for (const i of [0, 1]) { const { H, A, ziel, kraft } = fussziel(k, h, i), w = kraft * klemm(1 - h.tritt[i][1] / (0.08 * k.mass)); s += w * (Math.sqrt(Math.max(0, Math.hypot(...minus(A, H)) ** 2 - (ziel[0] - H[0]) ** 2 - (ziel[2] - H[2]) ** 2)) - H[1] + ziel[1]); g += w }
  return g > 0 ? klemm(s / Math.max(g, 1), -0.06 * k.mass, 0.06 * k.mass) : 0
}
/** Feet to where the puppet's feet stand: the human's legs have a different length, with the same angles every step would reach too far and the standing foot would slide or float. */
export function stelleBeine(k, h, M) {
  const { nr } = k.V, zwischen = (gegen, a, b) => Math.acos(klemm((a * a + b * b - gegen * gegen) / (2 * a * b), -1, 1))
  for (const i of [0, 1]) {
    k.gelenke(h, M); const { seite, H, K, A, kraft, ziel } = fussziel(k, h, i); if (!kraft) continue
    const alt = minus(A, H), neu = minus(A.map((v, c) => v + kraft * (ziel[c] - v)), H), a = Math.hypot(...minus(K, H)), b = Math.hypot(...minus(A, K)), l = Math.hypot(...alt), m = Math.min(Math.hypot(...neu), 0.9995 * (a + b)), e = eins(alt), f = eins(neu); if (h.pedal) (h.fern ??= [0, 0])[i] = Math.max(0, Math.hypot(...neu) - a - b) // how far the leg falls short
    const um = kreuz(e, f), s = Math.hypot(...um), q = s < 1e-6 ? [0, 0, 0, 1] : qAchse(um, Math.atan2(s, punkt(e, f))), quer = kreuz(e, minus(K, H)), innen = qDreh(h.dreh[nr[seite + 'Leg']], [-1, 0, 0]), n = qDreh(q, punkt(quer, innen) > 0.02 * a ? eins(quer) : innen)
    for (const [x, w] of [['Leg', zwischen(b, a, m) - zwischen(b, a, l)], ['Shin', zwischen(a, b, l) - zwischen(a, b, m)]]) h.dreh[nr[seite + x]] = qMal(qAchse(n, w), qMal(q, h.dreh[nr[seite + x]]))
  }
}

const zwischenQ = (a, b) => { const e = eins(a), f = eins(b), um = kreuz(e, f), s = Math.hypot(...um); return s < 1e-6 ? [0, 0, 0, 1] : qAchse(um.map((x) => x / s), Math.atan2(s, punkt(e, f))) }
const BEUGT = { Hips: 0.45, Spine1: 0.65, Spine2: 0.85, Chest: 1, Neck1: 0.95, Neck2: 0.85, Head: 0.75 }, ARME = ['Shoulder', 'Arm', 'ForeArm', 'Hand']
/** Hand to the point: pelvis and torso bend toward the target, the shoulder turns forward, for a low target the knees go along, then the arm reaches. h is modified, the result is the remainder in meters. nurArm: torso and hip stay. w: 0..1. flach: fixed rotation of the hand when it rests on the floor */
export function greife(k, h, M, seite, ziel, w, nurArm = false, flach = null) {
  const { nr } = k.V, A = nr[seite + 'Arm'], U = nr[seite + 'ForeArm'], H = nr[seite + 'Hand'], ort = (j) => [k.ort[3 * j], k.ort[3 * j + 1], k.ort[3 * j + 2]]
  if (!h.dreh[A] || !h.dreh[U] || w < 1e-3) return 0
  const lage = () => { k.gelenke(h, M); const s = ort(A), e = ort(U), g = ort(H), m = ort(nr[seite + 'HandMiddle2']), palme = g.map((x, c) => x + 0.85 * (m[c] - x)); return { s, e, g, palme } }
  ziel = [ziel[0], Math.max(ziel[1], (h.boden ?? 0) + (flach ? 0.02 : 0.05) * k.mass), ziel[2]] // the fingers grip around flat things, the palm stays above
  let l = lage(); const a = Math.hypot(...minus(l.e, l.s)), b = Math.hypot(...minus(l.g, l.e)), hand = Math.hypot(...minus(l.palme, l.g)), weit = () => Math.hypot(...minus(ziel, l.s)) - 0.96 * (a + b) - 0.7 * hand
  if (!nurArm && weit() > 0) {
    const andere = seite === 'Left' ? 'Right' : 'Left', teile = [...Object.entries(BEUGT), ...ARME.map((n) => [seite + n, 1]), ...ARME.map((n, i) => [andere + n, i ? 0.35 : 1])].filter(([n]) => h.dreh[nr[n]]).map(([n, f]) => [nr[n], f, h.dreh[nr[n]]]), w0 = [...h.wurzel]
    const p = ort(nr.Hips), fuss = Math.min(ort(nr.LeftFoot)[1], ort(nr.RightFoot)[1]), steht = klemm(((p[1] - fuss) / k.bein - 0.5) / 0.2), vorn = qDreh(h.dreh[nr.Chest], [0, 0, 1]), hin = eins([ziel[0] - p[0] + 0.15 * vorn[0], 0, ziel[2] - p[2] + 0.15 * vorn[2]])
    const gerade = punkt(hin, eins([vorn[0], 0, vorn[2]])), tief = steht * klemm(1.4 + 2 * gerade) * klemm((0.8 - (ziel[1] - h.wurzel[1] + k.huefte) / k.mass) / 0.5)
    const grenze = Math.min(0.95 + 0.6 * gerade, Math.atan2(Math.hypot(ziel[0] - p[0], ziel[2] - p[2]), ziel[1] - p[1])) // far forward, little to the side, hardly backward, never beyond the target
    for (let i = 1; i <= 34 && weit() > 0; i++) { // at the end only the knee still bends
      const v = i / 25, u = Math.min(1, v), beuge = qAchse([hin[2], 0, -hin[0]], grenze * u), s = minus(l.s, ort(nr.Hips)), dreh = klemm(Math.atan2(s[2] * hin[0] - s[0] * hin[2], s[0] * hin[0] + s[2] * hin[2]), -0.5, 0.5)
      for (const [j, f, q] of teile) h.dreh[j] = qMal(qMisch([0, 0, 0, 1], beuge, f), qMal(qAchse([0, 1, 0], dreh * u * f), q))
      h.wurzel = w0.map((x, c) => x - k.mass * (c === 1 ? 0.05 * steht * u + 0.48 * tief * v : 0.15 * steht * hin[c] * u)) // the pelvis moves back, otherwise it would topple forward
      l = lage()
    }
    const f = k.gelenkOrt(andere + 'Hand'), frei = (h.boden ?? 0) + 0.22 * k.mass; if (f[1] < frei) { greife(k, h, M, andere, [f[0], frei, f[2]], 1, true); l = lage() } // the free hand does not dip into the floor
    if (w < 1) { for (const [j, , q] of teile) h.dreh[j] = qMisch(q, h.dreh[j], w); h.wurzel = w0.map((x, c) => x + w * (h.wurzel[c] - x)); l = lage() }
  }
  const alt = [A, U, H].map((j) => h.dreh[j]); if (flach && h.dreh[H]) { h.dreh[H] = flach; l = lage() }
  for (let i = 0; i < 3; i++) {
    const soll = minus(ziel, minus(l.palme, l.g)), zum = minus(soll, l.s), f = eins(zum), m = klemm(Math.hypot(...zum), Math.abs(a - b) + 0.02, 0.995 * (a + b)), quer = (v) => { const p = punkt(v, f); return v.map((x, c) => x - p * f[c]) }
    const aussen = qDreh(h.dreh[nr.Chest], [seite === 'Left' ? 0.5 : -0.5, -0.8, -0.35]), pol = eins(eins(quer(minus(l.e, l.s))).map((x, c) => x + 0.7 * quer(aussen)[c])), cos = klemm((a * a + m * m - b * b) / (2 * a * m), -1, 1), sin = Math.sqrt(1 - cos * cos)
    const e = l.s.map((x, c) => x + a * (cos * f[c] + sin * pol[c])), g = l.s.map((x, c) => x + m * f[c]), q1 = zwischenQ(minus(l.e, l.s), minus(e, l.s)), q2 = zwischenQ(minus(l.g, l.e), minus(g, e))
    h.dreh[A] = qMal(q1, h.dreh[A]); h.dreh[U] = qMal(q2, h.dreh[U]); if (h.dreh[H]) h.dreh[H] = flach ?? qMal(q2, h.dreh[H]); l = lage()
  }
  const rest = Math.hypot(...minus(ziel, l.palme)); if (w < 1) [A, U, H].forEach((j, i) => { if (alt[i]) h.dreh[j] = qMisch(alt[i], h.dreh[j], w) })
  return rest
}

/** Rotations from joint points, for motions that only have positions. p(name) → [x, y, z] or null. */
export function ausPunkten(V, p) {
  const dreh = Array(V.knochen.length).fill(null), setze = (n, q) => { dreh[V.nr[n]] = q }
  const hu = p('Hips'), la = p('LeftArm'), ra = p('RightArm'), kopf = p('Head'), hals = p('Neck1') ?? kopf, brust = p('Chest') ?? hu
  const qh = qRahmen([1, 0, 0], [0, 1, 0], minus(p('LeftLeg'), p('RightLeg')), minus(p('Spine2') ?? hals, hu)), qb = qRahmen([0, 1, 0], [1, 0, 0], minus(hals, brust), minus(la, ra))
  setze('Hips', qh); setze('Spine1', qMisch(qh, qb, 0.35)); setze('Spine2', qMisch(qh, qb, 0.7)); setze('Chest', qb)
  const qk = p('kopfdrehung') ?? qRahmen([0, 1, 0.02], [1, 0, 0], p('HeadEnd') ? minus(p('HeadEnd'), kopf) : minus(kopf, hals), minus(la, ra))
  setze('Neck1', qMisch(qb, qk, 0.4)); setze('Neck2', qMisch(qb, qk, 0.7)); setze('Head', qk)
  for (const [seite, v] of [['Left', 1], ['Right', -1]]) {
    const glied = (a, b, c, R, f, vorn) => { // the joint in the middle fixes the rotation around the long axis, when straight "vorn" applies
      const o = eins(minus(p(b), p(a))), u = eins(minus(p(c), p(b))), beug = kreuz(o, u), l = Math.hypot(...beug), n = eins(kreuz(o, vorn)), m = klemm((l - 0.08) / 0.25), q = l > 0.02 ? eins(beug) : n
      const h = eins(n.map((x, i) => x * (1 - m) + q[i] * m * (punkt(q, n) < -0.5 && l < 0.5 ? -1 : 1))), H = kreuz(R, f)
      return [qRahmen(R, H, o, h), qRahmen(R, H, u, h)]
    }
    const [oa, ua] = glied(seite + 'Arm', seite + 'ForeArm', seite + 'Hand', [v, 0, 0], [0, 0, 1], qDreh(qb, [0, 0, 1])), [ob, ub] = glied(seite + 'Leg', seite + 'Shin', seite + 'Foot', [0, -1, 0], [0, 0, -1], qDreh(qh, [0, 0, -1]))
    setze(seite + 'Shoulder', qb); setze(seite + 'Arm', oa); setze(seite + 'ForeArm', ua); setze(seite + 'Hand', ua); setze(seite + 'Leg', ob); setze(seite + 'Shin', ub)
    const zeh = p(seite + 'ToeBase'); setze(seite + 'Foot', zeh ? qRahmen([0, -0.36, 0.93], [1, 0, 0], minus(zeh, p(seite + 'Foot')), qDreh(ub, [1, 0, 0])) : ub)
  }
  return dreh
}

/** Blink 0..1: every 2 to 6 seconds, sometimes double, each with its own rhythm. */
export function lidschlag(s, t) {
  for (let a = -3 * zufall(s, 90), n = 0; a < t + 1 && n < 400; n++) {
    a += 1.6 + 4.6 * zufall(s, 100 + n) ** 1.5
    for (const q of zufall(s, 600 + n) < 0.15 ? [a, a + 0.32] : [a]) { const d = t - q; if (d > 0 && d < 0.26) return d < 0.08 ? d / 0.08 : d < 0.11 ? 1 : 1 - (d - 0.11) / 0.15 }
  }
  return 0
}
export const mienen = (name, k = 1) => Object.fromEntries(Object.entries(MIENEN[name] ?? {}).map(([r, w]) => [r, w * k]))
