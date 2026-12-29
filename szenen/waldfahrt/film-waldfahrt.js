// Forest ride: a yellow hatchback races through a narrow spruce forest, the drone behind it, at the end a jump over a crest into the light. 11 s, one flight, two hidden cuts.
// Computed EXACTLY: road, path and attitude of the car (drift, roll, pitch, jump), drone path with banking, trunks along the path, fallen tree, log stacks and boulder as occluders.
// ROUGH, a model paints it later: branches, undergrowth, valley and mountains, dust and gravel (text with place and time only), bodies of the two onlookers, paint, light and surfaces.
// One source for everything: centre line s, sideways q (+ right), speed v(t). The things in dinge/ get their sizes and places from here.
// blick: 0 = -z, + = left. Direction of travel (-sin, -cos), right (cos, -sin).
// Nothing comes closer to the lens than about 1.5 m: the depth map is scaled by the nearest thing, a grazing trunk would make everything behind it dark.
// The camera is a single function kamera(t), each shot cuts its keys out of it.
export default ({ zufall }) => {
  const RAD = Math.PI / 180, klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, u) => a + (b - a) * u
  const st = u => { u = klemm(u); return u * u * (3 - 2 * u) }, r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000
  /** Smooth through [[t, value], …]: Hermite with slopes from the neighbours, without overshoot at turning points. */
  const glatt = ks => t => {
    const n = ks.length; if (t <= ks[0][0]) return ks[0][1]; if (t >= ks[n - 1][0]) return ks[n - 1][1]
    let i = 0; while (ks[i + 1][0] < t) i++
    const m = j => { if (j <= 0 || j >= n - 1) return 0; const a = (ks[j][1] - ks[j - 1][1]) / (ks[j][0] - ks[j - 1][0]), b = (ks[j + 1][1] - ks[j][1]) / (ks[j + 1][0] - ks[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b) }
    const [t0, a] = ks[i], [t1, b] = ks[i + 1], h = t1 - t0, u = (t - t0) / h
    return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * h * m(i) + (-2 * u ** 3 + 3 * u * u) * b + (u ** 3 - u * u) * h * m(i + 1)
  }

  // ---------- Road ----------
  const KURVEN = [[22, 47, -1 / 38], [52, 72, 1 / 120], [90, 120, 1 / 34], [126, 142, -1 / 70], [150, 165, 1 / 90], [185, 235, -1 / 80], [240, 290, 1 / 60]]
  const KUPPE = 0.09 // slope before and after the crest
  const kappa = s => KURVEN.reduce((k, [a, b, w]) => k + w * st((s - a) / 8) * st((b - s) / 8), 0)
  const grund = s => 2 + 0.4 * Math.sin(s / 17) + 0.012 * Math.min(Math.max(s, 0), 150)
  const steigung = s => { const g = (grund(s + 0.05) - grund(s - 0.05)) / 0.1
    return s < 156 ? g : s < 168 ? mix(g, KUPPE, st((s - 156) / 11)) : s < 178 ? mix(-KUPPE, -0.05, st((s - 170) / 8)) : mix(-0.05, 0, st((s - 226) / 10)) }
  const S0 = -40, DS = 0.5, linie = []
  { let x = 0, z = 40, th = 0, y = grund(S0)
    for (let i = 0; i <= 740; i++) {
      const s = S0 + i * DS; linie.push([x, z, y, th])
      const m = s + DS / 2; th += kappa(m) * DS; x -= Math.sin(th) * DS; z -= Math.cos(th) * DS; y = s + DS <= 156 ? grund(s + DS) : y + steigung(m) * DS
    } }
  const an = s => { const f = klemm((s - S0) / DS, 0, linie.length - 1.001), i = Math.floor(f), u = f - i, a = linie[i], b = linie[i + 1]; return a.map((v, k) => mix(v, b[k], u)) }
  const welt = (s, q) => { const [x, z, y, th] = an(s); return [x + Math.cos(th) * q, y, z - Math.sin(th) * q] }
  /** Cross profile: ruts, grass strip, ditch, embankment, forest floor, meadow from 172. The same function is in the ground things. */
  const quer = (q, s) => {
    const a = Math.abs(q), wald = 1 - st((s - 172) / 14), B = 0.75 + 0.35 * Math.sin(s / 23 + (q > 0 ? 1.3 : 4.1))
    return -0.06 * Math.exp(-(((a - 0.75) / 0.17) ** 2)) + 0.04 * (1 - st((a - 0.15) / 0.3)) - 0.25 * st(1 - Math.abs(a - 3) / 0.55) * wald + B * st((a - 3.4) / 2.6) * wald
      + st((a - 6) / 3) * (0.25 * Math.sin(s / 1.25 + q * 0.5) + 0.15 * Math.sin(q / 1.1 - s / 1.6)) - (1 - wald) * st((a - 7) / 30) * 3
  }
  const boden = (s, q) => Math.max(0.03, an(s)[2] + quer(q, s))

  // ---------- Ride ----------
  const v = glatt([[0, 18.5], [1.1, 16.5], [1.9, 17.5], [3.2, 20], [3.9, 19.5], [4.6, 16.5], [5.4, 16], [6.2, 19], [7.1, 20.5], [8.3, 21.5], [9.3, 20.5], [11, 18]])
  const DT = 1 / 240, strecke = [14]
  for (let i = 1; i <= 240 * 12; i++) strecke.push(strecke[i - 1] + v((i - 0.5) * DT) * DT)
  const sW = t => { if (t < 0) return 14 + v(0) * t; const f = klemm(t / DT, 0, strecke.length - 1.001), i = Math.floor(f); return mix(strecke[i], strecke[i + 1], f - i) }
  const qW = glatt([[0, -0.3], [0.5, -0.75], [1.35, 0.8], [2.2, -0.5], [2.9, 0.1], [3.8, 0.4], [4.3, -0.5], [4.8, 0.1], [5.25, 1.05], [5.9, 0.6], [6.8, 0.1], [7.8, -0.25], [8.9, 0.1], [9.6, 0.4], [11, -0.2]])
  const beta = glatt([[0, 0], [0.6, 0], [1.3, -13], [1.65, -11], [2.2, 2.5], [2.6, 0], [3.7, 0], [4.1, -6], [4.75, 23], [5.2, 27], [5.65, 19], [6.1, -9], [6.5, 3], [6.95, 0], [8.85, 0], [9.1, 5], [9.38, -5], [9.62, 3], [9.9, 0], [10.45, -13], [11, -10]])
  let tAb = 8; while (sW(tAb) < 168) tAb += DT
  // ballistic arc from the edge until it meets the ground again
  const vh = v(tAb), vy = vh * KUPPE, y0 = an(168)[2], flug = t => y0 + vy * (t - tAb) - 4.6 * (t - tAb) ** 2 - an(sW(t))[2]
  let tAuf = tAb + 0.1; while (flug(tAuf) > 0) tAuf += DT
  /** Spring with slight overshoot: follows the wanted value, about 0.15 s behind. */
  const feder = (f, w, d) => { const a = []; let x = f(0), u = 0; for (let i = 0; i <= 240 * 12; i++) { const soll = f(i * DT); u += (w * w * (soll - x) - 2 * d * w * u) * DT; x += u * DT; a.push(x) } return t => a[Math.round(klemm(t, 0, 11.5) / DT)] }
  const wanken = feder(t => klemm(v(t) ** 2 * kappa(sW(t)) * 0.7, -6.5, 6.5), 12, 0.42)
  const bremst = feder(t => { const a = (v(t + 0.05) - v(t - 0.05)) / 0.1; return a < 0 ? Math.min(3.2, -a * 0.9) : -Math.min(2, a * 0.8) }, 11, 0.42)
  const ruetteln = (t, k) => (Math.sin(6.2832 * 3.3 * t + k) + 0.7 * Math.sin(6.2832 * 4.6 * t + 2.7 * k) + 0.5 * Math.sin(6.2832 * 2.6 * t + 5 * k)) / 1.7
  // potholes: short knock, two after-swings
  const LOCH = [0.35, 1.8, 2.95, 4.05, 5.6, 6.45, 7.5, 10.1], schlag = t => LOCH.reduce((a, l) => { const x = t - l; return x > 0 && x < 1 ? a + Math.exp(-x / 0.2) * Math.sin(x * 15) : a }, 0)
  const wagenLage = t => {
    const s = sW(t), q = qW(t), [x, y, z] = welt(s, q), th = an(s)[3], luft = t > tAb && t < tAuf, nach = t - tAuf
    let hoch = 0, nick = -Math.atan(steigung(s)) / RAD
    if (luft) { hoch = flug(t); nick = mix(-Math.atan(KUPPE) / RAD, 5.5, st((t - tAb) / (tAuf - tAb) * 1.2)) }
    else if (nach >= 0) { const k = st(nach / 0.2); hoch = -0.12 * Math.exp(-nach / 0.3) * Math.sin(Math.min(nach, 1) * 14); nick = mix(5.5, nick, k) + 5.5 * Math.exp(-nach / 0.32) * Math.sin(nach * 13) }
    else if (t > tAb - 0.25) nick = -Math.atan(steigung(Math.min(s, 167.9))) / RAD
    const g = luft ? 0 : 1
    return { ort: [r3(x), r3(y - 0.035 + hoch + g * (0.02 * ruetteln(t, 1) + 0.035 * schlag(t))), r3(z)], blick: r2(th / RAD + beta(t)), kippen: r2(nick + bremst(t) + g * (0.7 * ruetteln(t, 2) + 1.7 * schlag(t))), rollen: r2((luft ? 0.3 : 1) * wanken(t) + g * (0.8 * ruetteln(t, 4) + 0.9 * schlag(t + 0.03))), s, q, hoch }
  }
  const weg = []
  for (let i = 0; i <= 132; i++) { const { ort, blick, kippen, rollen } = wagenLage(i / 12); weg.push({ t: i === 132 ? 11 : r3(i / 12), ort, blick, kippen, rollen, durch: true }) }

  // ---------- Drone ----------
  const TAB = [[0, -7, -0.6, 1.5], [1.2, -6, 0.5, 1.1], [2.2, -5.4, 0.2, 1.5], [2.8, -5.6, 0.6, 1.15], [3.2, -5.2, 3.2, 1.5], [3.5, -4.6, 6.6, 1.6], [3.85, -4.2, 7, 1.7], [4.3, -5.2, 4.2, 2.4], [4.7, -5.7, 2.2, 2.7], [5.2, -5.6, 1, 2.4], [5.6, -5, 0.9, 1.6], [6.1, -4.5, 2.6, 1.25], [6.6, -4.1, 5.8, 1.25], [7.1, -3.8, 7.3, 1.3], [7.6, -5.4, 3.8, 1.25], [8.2, -5.6, 0.4, 1], [8.75, -5.8, -0.3, 1.05], [9.4, -7, 0, 2.6], [10.2, -10, 0.8, 5.2], [11, -15, 1.5, 8]]
  const spur = k => { const f = glatt(TAB.map(z => [z[0], z[k]])); return t => { let a = 0, g = 0; for (let i = -4; i <= 4; i++) { const w = Math.exp(-i * i / 6); a += w * f(t + i * 0.03); g += w } return a / g } }
  const dsK = spur(1), qK = spur(2), hK = spur(3)
  const mm = glatt([[0, 20], [3.1, 20], [4.1, 21], [5.4, 21], [6.4, 24], [7.7, 21], [11, 20]])
  const kamOrt = t => { const s = sW(t) + dsK(t), q = qK(t), [x, , z] = welt(s, q); return [x, Math.max(an(s)[2] + hK(t), boden(s, q) + 1), z] }
  const kamZiel = t => {
    const tz = t - 0.12, fern = st((t - 9.8) / 1.2), vor = 2.5 * st((t - 3.9) / 0.3) * (1 - st((t - 5.2) / 0.5)), s = sW(tz) + 1.5 + vor + 13 * fern, q = mix(qW(tz), 0, fern) + 1.7 * st((t - 4) / 0.4) * (1 - st((t - 5) / 0.5)), [x, y, z] = welt(s, q)
    return [x, mix(y, an(sW(tz))[2], fern) + 0.72 + 0.2 * Math.max(0, wagenLage(tz).hoch), z]
  }
  // banking from its own lateral acceleration, inwards like an FPV flyer
  const quere = t => { const h = 0.12, a = kamOrt(t - h), b = kamOrt(t), c = kamOrt(t + h), z = kamZiel(t), fx = z[0] - b[0], fz = z[2] - b[2], l = Math.hypot(fx, fz); return (-(a[0] - 2 * b[0] + c[0]) * fz + (a[2] - 2 * b[2] + c[2]) * fx) / h / h / l }
  const lage = t => { let a = 0, g = 0; for (let i = -8; i <= 8; i++) { const w = Math.exp(-i * i / 24); a += w * quere(klemm(t + i * 0.06, 0.12, 11)); g += w } return klemm(Math.atan(a / g / 9.81) / RAD * 0.8, -13, 13) }
  const kamera = t => ({ t: r3(t), ort: kamOrt(t).map(r3), ziel: kamZiel(t).map(r3), mm: r2(mm(t)), rollen: r2(ROLLEN * lage(t)) })
  const ROLLEN = -1 // checked on the picture: rollen + tilts the camera to the left
  const schluessel = (von, bis) => { const a = Math.max(0, von - 0.15), b = Math.min(11, bis + 0.15), n = Math.ceil((b - a) * 12); return { halterung: 'drone', staerke: 0.6, schluessel: Array.from({ length: n + 1 }, (_, i) => kamera(a + (b - a) * i / n)) } }

  // ---------- Occluders, people, zones ----------
  const POLTER = [[76.6, 2.4], [79.1, 2.4]].map(([s, l]) => { const q = 4.1, [x, , z] = welt(s, q); return { x, z, l, y: boden(s, 3.9) - 0.1, th: an(s)[3], l, b: 2, h: 2.45, s, q } })
  const FELS = { s: 139.2, q: 3.85 }; const felsOrt = welt(FELS.s, FELS.q); felsOrt[1] = boden(FELS.s, FELS.q) - 0.12
  const FELS2 = { s: 137.4, q: 4.3 }; const fels2Ort = welt(FELS2.s, FELS2.q); fels2Ort[1] = boden(FELS2.s, FELS2.q) + 0.2
  const LEUTE = [[105, 4], [107.5, 4.4]] // outside the left bend, exactly where the car slides to
  const mann = (s, q) => { const [x, , z] = welt(s, q); return [r2(x), r2(boden(s, q) - 0.02), r2(z)] }
  const frei = [] // [x, z, radius]: nothing large grows there
  const sperre = (s, q, r) => { const [x, , z] = welt(s, q); frei.push([x, z, r]) }
  for (let s = 74; s <= 81; s += 1.2) sperre(s, 4.6, 1.6)
  for (let s = 136; s <= 142; s += 1) sperre(s, 3.9, 2)
  for (const s of [104.5, 106, 107.5, 109]) { sperre(s, 4.6, 1); sperre(s, 5.6, 1) }
  sperre(58, 6, 1.8)

  // ---------- Forest ----------
  // Light lanes: every 7 m of road the ray to the sun stays free of branches. The trunks stay and cast stripes, so the light flickers over car and road
  const SONNE = 34, ZUR = [-Math.sin(20 * RAD), -Math.cos(20 * RAD)], schneisen = []
  for (let s = -12; s < 170; s += 5.6) schneisen.push(welt(s + zufall(-1, 1), zufall(-0.8, 0.8)))
  const astAb = (x, z, y) => schneisen.reduce((ab, [px, py, pz]) => { const dx = x - px, dz = z - pz, u = dx * ZUR[0] + dz * ZUR[1]
    return u > 0 && u < 34 && Math.abs(dx * ZUR[1] - dz * ZUR[0]) < 2.7 ? Math.max(ab, py + u * Math.tan(SONNE * RAD) + 1.8 - y) : ab }, 0)
  const bahn = [], sicht = []
  for (let t = 0; t <= 11; t += 1 / 30) { const k = kamOrt(t); bahn.push([k[0], k[2]]); if (t > 3.2 && t < 7.7) { const w = wagenLage(t).ort; sicht.push([k[0], k[2], w[0], w[2]]) } if (t > 4 && t < 5.5) for (const [s, q] of LEUTE) { const [x, , z] = welt(s, q); sicht.push([k[0], k[2], x, z]) } }
  const naechst = (x, z) => { let best = 1e9, j = 0; for (let i = 0; i < linie.length; i += 4) { const d = (linie[i][0] - x) ** 2 + (linie[i][1] - z) ** 2; if (d < best) { best = d; j = i } } const [lx, lz, , th] = linie[j]; return { s: S0 + j * DS, q: (x - lx) * Math.cos(th) - (z - lz) * Math.sin(th) } }
  const anBahn = (x, z, r) => bahn.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < r * r)
  const imBlick = (x, z, r) => sicht.some(([a, b, c, d]) => { const dx = c - a, dz = d - b, u = klemm(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 0.93); return (a + dx * u - x) ** 2 + (b + dz * u - z) ** 2 < r * r })
  const nah = [], fern = [], staemme = []
  const rand = q => 171 + 4 * Math.sin(q * 0.55 + 1) + 2.5 * Math.sin(q * 1.7)
  const pflanze = (liste, x, z, s, q, r, h, mehr) => { const y = Math.max(0, boden(s, q) - 0.15); liste.push([x, z, y, r, h, mehr, zufall(0, 1), mehr === 3 ? 0 : r2(astAb(x, z, y))]); staemme.push([x, z, r]) }
  const platz = (x, z, d) => !frei.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r) && !staemme.some(([a, b, r]) => Math.abs(a - x) < d && Math.abs(b - z) < d && (a - x) ** 2 + (b - z) ** 2 < d * d)
  const imStrahl = (x, z, r) => schneisen.some(([px, , pz]) => { const dx = x - px, dz = z - pz, u = dx * ZUR[0] + dz * ZUR[1]; return u > 0 && u < 34 && Math.abs(dx * ZUR[1] - dz * ZUR[0]) < r + 0.65 })
  // First the hand-picked ones: they make the speed. By the road, in shots 1 and 3 one at the frame edge every 0.3 s
  const HAND = [[10, -3.1], [16, 2.9], [22, -3], [27, 3.1], [31.5, -2.9], [36, 3], [41, -3.2], [45.5, 2.8], [50, -2.9], [54, 3.2], [61.5, -3], [65, 3.1], [68, -2.8], [74, -3], [80, -3.3], [88, -2.9], [92, -3], [96, -3.2], [100, -2.9], [104, -3.1], [108, -2.9], [115, -3.3], [122, -2.9], [128, 3], [132, -2.8], [144, -2.9], [147.5, 2.9], [151, -3.1], [155, 2.8], [158.5, -2.9], [161.5, 3.1], [164, -3.4]]
  for (const [s, q] of HAND) { const [x, , z] = welt(s, q), r = zufall(0.2, 0.32); if (!anBahn(x, z, 1.5 + r)) pflanze(nah, x, z, s, q, r, zufall(17, 23), 1) }
  // Shot 2: thick trunks between camera and car, plus some close behind and in front of the lens
  for (const [t, anteil] of [[4.3, 0.45], [4.75, 0.3], [5.15, 0.5], [5.6, 0.35], [6.05, 0.45], [6.55, 0.3]]) {
    const k = kamOrt(t), w = wagenLage(t).ort, x = mix(k[0], w[0], anteil), z = mix(k[2], w[2], anteil), { s, q } = naechst(x, z)
    if (Math.abs(q) > 2.7 && !anBahn(x, z, 1.7) && platz(x, z, 1)) pflanze(nah, x, z, s, q, zufall(0.24, 0.33), zufall(18, 23), 1)
  }
  for (const [t, seit] of [[3.95, 1.3], [4.5, -1.2], [4.95, 1.1], [5.4, -1.4], [5.85, 1.2], [6.35, 1.4]]) {
    const k = kamOrt(t), s0 = sW(t) + dsK(t), q = qK(t) + seit, [x, , z] = welt(s0, q)
    if (Math.abs(q) > 3 && !anBahn(x, z, 1.7) && platz(x, z, 1) && !imBlick(x, z, 0.5)) pflanze(nah, x, z, s0, q, zufall(0.18, 0.3), zufall(17, 22), 1)
  }
  // Then chance: 1 per 9 m² near, 1 per 14 m² further out
  for (const [a, b, z0, liste] of [[3.6, 12, 3, nah], [12, 33, 3.75, fern]]) for (let s = -26; s < 180; s += z0) for (let q0 = a; q0 < b; q0 += z0) for (const seite of [-1, 1]) {
    const si = s + zufall(0, z0), qi = seite * (q0 + zufall(0, z0)), [x, , z] = welt(si, qi), echt = naechst(x, z), r = zufall(0.14, 0.34)
    if (Math.abs(echt.q) < Math.max(3.6, a * 0.8) || echt.s > rand(echt.q) || si > rand(qi)) continue
    if (!platz(x, z, 1.5) || anBahn(x, z, 1.5 + r) || imBlick(x, z, r + 0.7) || imStrahl(x, z, r)) continue
    pflanze(liste, x, z, echt.s, echt.q, r, zufall(16, 24), Math.abs(echt.q) > 14 ? 2 : Math.abs(echt.q) < 6 ? 1 : 0)
  }
  // At the forest edge dense up to the edge, outside single young spruces close to the road: something passes by in the bright part too
  for (let s = 148; s < 170; s += 2.6) for (const seite of [-1, 1]) { const q = seite * zufall(3.7, 8), [x, , z] = welt(s, q); if (platz(x, z, 1.2) && !anBahn(x, z, 1.7)) pflanze(nah, x, z, s, q, zufall(0.16, 0.3), zufall(15, 22), 0) }
  for (let s = 180, i = 0; s < 262; s += 8.5, i++) { const q = (i % 2 ? 1 : -1) * zufall(4.5, 9), [x, , z] = welt(s, q); if (!anBahn(x, z, 2)) pflanze(fern, x, z, s, q, zufall(0.05, 0.1), zufall(1.8, 4.5), 3) }
  // young spruces at the forest edge, distant patches of forest out in the valley
  for (let i = 0; i < 40; i++) { const q = (i % 2 ? 1 : -1) * zufall(4, 26), s = rand(q) + zufall(-1, 9), [x, , z] = welt(s, q); if (platz(x, z, 1.5) && !anBahn(x, z, 3)) pflanze(fern, x, z, s, q, zufall(0.06, 0.12), zufall(2.5, 7), 3) }
  for (const [s0, q0, n] of [[215, -55, 60], [235, 48, 70], [300, -30, 70], [320, 45, 50], [180, -48, 50], [185, 55, 50]]) for (let i = 0; i < n; i++) {
    const s = s0 + zufall(-18, 18), q = q0 + zufall(-9, 9), [x, , z] = welt(s, q); if (Math.abs(naechst(x, z).q) > 25) pflanze(fern, x, z, s, q, 0.25, zufall(9, 18), 3)
  }

  // ---------- Things into the world ----------
  const MITTE = [-30, -105], rel = (x, z) => [r2(x - MITTE[0]), r2(z - MITTE[1])]
  // each world thing about its own centre (offset to the common one), so the engine computes correctly
  const um = (dx, dz) => {
    const m = [MITTE[0] + dx, MITTE[1] + dz], rel = (x, z) => [r2(x - m[0]), r2(z - m[1])], L = []
    for (let i = 0; i < linie.length; i += 4) { const [x, z, y, th] = linie[i]; L.push([...rel(x, z), r3(y), r3(th)]) }
    return { ort: [r2(m[0]), 0, r2(m[1])], rel, L, liste: l => l.map(([x, z, y, r, h, art, w, ab]) => [...rel(x, z), r2(y), r2(r), r2(h), art, r2(w), ab]) }
  }
  const alles = ['wagen']
  const ding = (form, ort, text, werte) => ({ form: 'code.' + form, ort, text, werte, erlaubt_kontakt: alles })
  const G = um(0, 0), W = um(42, 59.25), Wi = um(28.5, -173.25), N = um(42.37, 35.89), T = um(25.36, -240.08)
  const sturm = () => { const [x, y, z] = welt(58, 0); return { x, y, z, th: an(58)[3] } }, sb = sturm()
  const objekte = {
    wagen: { form: 'vehicle.sedan', text: 'mustard yellow small hatchback, dusty glossy paint, reflections sliding over the glass, red tail lights, muddy wheels!', weg },
    anbau: { form: 'code.anbauteile', an: 'wagen', ort: [0, 0, 0], text: 'small black roof spoiler, black mud flaps, short whip antenna', werte: { ab: r2(tAb), auf: r2(tAuf) }, erlaubt_kontakt: ['wagen'] },
    strasse: ding('strasse', G.ort, 'rutted gravel forest road, grass strip in the middle, damp ruts reflecting the light', { linie: G.L }),
    waldboden: ding('waldboden', W.ort, 'mossy forest floor with brown spruce needles', { linie: W.L, teil: 0 }),
    wiese: ding('wiese', Wi.ort, 'short pale meadow grass', { linie: Wi.L, teil: 1 }),
    stamm_nah: ding('fichten', N.ort, 'tall dark spruce trunks with rough bark and dead stubs, hanging needle boughs', { baeume: N.liste(nah), fein: 1 }),
    stamm_fern: ding('fichten_fern', G.ort, 'dense dark spruce forest', { baeume: G.liste(fern), fein: 0 }),
    unterholz: ding('unterholz', G.ort, 'ferns, grass tufts, blueberry shrubs, stones and fallen twigs', { linie: G.L, frei: frei.map(([x, z, r]) => [...G.rel(x, z), r]), bahn: bahn.filter((_, i) => i % 6 === 0).map(([x, z]) => G.rel(x, z)) }),
    sturmbaum: { form: 'code.sturmbaum', ort: [r2(sb.x), 0, r2(sb.z)], blick: r2(sb.th / RAD + 180), text: 'fallen spruce leaning across the road, torn up roots with clods of earth', werte: { y: r2(sb.y) }, erlaubt_kontakt: alles },
    fels: { form: 'code.felsblock', ort: felsOrt.map(r2), blick: r2(an(FELS.s)[3] / RAD), text: 'big mossy boulder', werte: { saat: 1 }, erlaubt_kontakt: ['wagen'] },
    fels_b: { form: 'code.felsblock', ort: fels2Ort.map(r2), blick: r2(an(FELS2.s)[3] / RAD + 50), groesse: 0.6, text: 'mossy boulder', werte: { saat: 5 }, erlaubt_kontakt: ['wagen', 'fels'] },
    ...Object.fromEntries(POLTER.map((p, i) => ['holz' + (i + 1), { form: 'code.holzpolter', ort: [r2(p.x), r2(p.y), r2(p.z)], blick: r2(p.th / RAD), text: 'stacked felled spruce logs, pale sawn ends', werte: { lang: p.l }, erlaubt_kontakt: ['wagen'] }])),
    tal: ding('tal', T.ort, 'wide valley with hazy forested mountain ridges far away', { mitte: T.rel(welt(200, 0)[0], welt(200, 0)[2]), dreh: r2(an(200)[3]) }),
    zuschauer: { form: 'person.man', text: 'a man in a rain jacket', besetzung: 'man, 44, short grey hair, dark blue rain jacket, black trousers, brown boots', schaut: '0 wagen',
      weg: [{ t: 0, ort: mann(105, 3.9), gang: 'stand', blick: r2(an(105)[3] / RAD + 160) }, { t: 4.2, ort: mann(105, 3.9), blick: r2(an(105)[3] / RAD + 160) }, { t: 4.95, ort: mann(105.7, 5.2), gang: 'walk', blick: r2(an(105)[3] / RAD + 120) }, { t: 6.5, ort: mann(105.7, 5.2), gang: 'stand', blick: r2(an(105)[3] / RAD + 40) }] },
    zuschauerin: { form: 'person.woman', text: 'a woman in a parka', besetzung: 'woman, 29, blond ponytail, grey-green parka, blue jeans, black boots', schaut: '0 wagen',
      weg: [{ t: 0, ort: mann(107.5, 4.3), gang: 'stand', blick: r2(an(107.5)[3] / RAD + 165) }, { t: 4.35, ort: mann(107.5, 4.3), blick: r2(an(107.5)[3] / RAD + 165) }, { t: 5.05, ort: mann(108.3, 5.4), gang: 'walk', blick: r2(an(107.5)[3] / RAD + 130) }, { t: 6.8, ort: mann(108.3, 5.4), gang: 'stand', blick: r2(an(107.5)[3] / RAD + 60) }] }
  }

  // ---------- Small life ----------
  // A few animals per shot with a cause and a second. They fly along with the drone for a while: whatever just sits by the road is gone after 0.2 s at 18 m/s
  /** Point in front of the lens: vor m ahead, seit to the right, hoch upwards. */
  const vorLinse = (t, vor, seit, hoch) => { const k = kamOrt(t), z = kamZiel(t), l = Math.hypot(z[0] - k[0], z[2] - k[2]), f = [(z[0] - k[0]) / l, (z[2] - k[2]) / l]; return [k[0] + f[0] * vor - f[1] * seit, k[1] + hoch + (z[1] - k[1]) / l * vor, k[2] + f[1] * vor + f[0] * seit] }
  /** A flock. start: null = comes from behind over the drone, else it sits there on the ground and takes off at second los. bahn(t, z) → [ahead, right, up] in front of the lens, z: four fixed random numbers per bird. */
  const schar = (name, text, anzahl, { start, los, bis, bahn, farbe, gross = 1 }) => {
    for (let i = 0; i < anzahl; i++) {
      let best = null
      for (let k = 0; k < 14; k++) { // of several throws the one that comes too close to no trunk
        const z = [zufall(0, 1), zufall(0, 1), zufall(0, 1), (i + 0.5) / anzahl], t0 = los + 0.35 * zufall(0, 1), sitz = start && mann(zufall(...start.s), zufall(...start.q)), blick = zufall(-180, 180), w = []
        const lage = t => { const p = vorLinse(t, ...bahn(t, z)), u = sitz ? st((t - t0) / 0.9) : 1; return sitz ? p.map((x, j) => mix(sitz[j], x, j === 1 ? st((t - t0) / 0.6) : u)) : p }
        for (let t = t0; t < Math.min(bis, 11); t += 1 / 12) {
          const [p, q, r] = [t - 0.08, t, t + 0.08].map(lage), [ax, az, bx, bz] = [q[0] - p[0], q[2] - p[2], r[0] - q[0], r[2] - q[2]], lang = Math.hypot(bx, bz) + 1e-6
          w.push({ t: r3(t), ort: q.map(r3), kippen: r2(klemm(Math.atan2(r[1] - p[1], 2 * lang) / RAD * 0.8, -25, 40)), rollen: r2(klemm((ax * bz - az * bx) / lang / 0.0064 * 2.2, -40, 40)), durch: true })
        }
        const eng = w.reduce((n, { ort: [x, , z] }) => n + staemme.filter(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r + 0.25) ** 2).length, 0)
        if (!best || eng < best.eng) best = { eng, w: sitz ? [{ t: 0, ort: sitz.map(r3), blick: r2(blick) }, { t: r3(t0 - 0.02), ort: sitz.map(r3), blick: r2(blick) }, ...w] : w, t0 }
        if (!eng) break
      }
      objekte[name + (i + 1)] = { form: 'animal.bird', text, farbe, groesse: r2(gross * zufall(0.95, 1.12)), weg: best.w, ...(start ? {} : { von: r3(best.t0) }), bis: Math.min(11, bis) }
    }
  }
  const seite = z => z[3] < 0.5 ? -1 : 1, reihe = z => (z[3] * 2) % 1 // left or right, and which one there: so no bird sits inside another
  // 1: wood pigeons by the road, the car startles them, they race left and right beside the drone and pull up before the fallen tree
  schar('taube', 'a wood pigeon flying, wings spread, pale grey with white bars', 8, { start: { s: [34, 39], q: [-2.4, 2.4] }, los: 0.7, bis: 2.75, gross: 1.3, farbe: '#c9cdd6',
    bahn: (t, z) => [1.9 + 1.7 * z[0] + 0.35 * Math.sin(t * 2 + 6 * z[1]), seite(z) * (0.6 + 1.05 * reihe(z)) + 0.2 * Math.sin(t * 3 + 6 * z[2]), 0.1 + 0.85 * z[2] + 0.1 * Math.sin(t * 5 + 6 * z[0]) + 5 * st((t - 2 - 0.35 * z[1]) / 0.75)] })
  // 2: the onlookers' dog jumps back with them. Then finches out of the ferns, close past the drone
  const hund = (t, s, q, blick, gang, durch) => ({ t, ort: mann(s, q), blick: r2(an(s)[3] / RAD + blick), ...(gang ? { gang } : {}), ...(durch ? { durch } : {}) })
  objekte.hund = { form: 'animal.dog', text: 'a pale brown hunting dog with floppy ears', farbe: '#d2bfa2', weg: [hund(0, 103.4, 3.2, 150, 'stand'), hund(4.35, 103.4, 3.2, 150), hund(4.95, 104.1, 5.3, -70, 'run'), hund(5.4, 104.3, 5.7, 60, 'walk'), hund(11, 104.3, 5.7, 60, 'stand')] }
  schar('fink', 'a small brown finch flying, wings spread, pale belly', 10, { start: { s: [113, 118], q: [2.6, 4.6] }, los: 5.05, bis: 6.75, gross: 0.95, farbe: '#c8b08e',
    bahn: (t, z) => [1.7 + 1.5 * z[0] + 0.3 * Math.sin(t * 3 + 6 * z[1]), seite(z) * (0.35 + 1.1 * reihe(z)) + 0.2 * Math.sin(t * 6 + 6 * z[2]), -0.25 + 1 * z[2] + 0.14 * Math.sin(t * 9 + 6 * z[0]) + 3.5 * st((t - 6.05 - 0.35 * z[1]) / 0.7)] })
  // 3: crows break out of the forest edge with the car, over the drone, and head into the valley against the sun
  schar('kraehe', 'a black crow flying, wings spread, glossy feathers', 9, { start: null, los: 9.05, bis: 11.2, gross: 1.5, farbe: '#17171b',
    bahn: (t, z) => { const u = Math.max(0, t - 9.05 - 0.35 * z[0]); return [0.6 + 3.4 * st(u / 0.8) + 1.9 * Math.max(0, u - 0.6) * (0.5 + 0.9 * z[1]), seite(z) * (1 + 1.3 * reihe(z)) * (1 + 0.45 * u) - 0.3 * u, 1.5 - 0.9 * st(u / 0.7) + 0.9 * z[2] + 0.9 * u * z[1] + 0.12 * Math.sin(t * 4 + 6 * z[2])] } })

  // the world may touch itself: ground, forest and occluders stand inside each other
  for (const [id, o] of Object.entries(objekte)) if (!/^(wagen|anbau|zuschauer)/.test(id)) o.erlaubt_kontakt = Object.keys(objekte).filter(x => x !== id)

  // ---------- Dust ----------
  const [kx, ky, kz] = welt(104, 2.6), [lx, ly, lz] = welt(wagenLage(tAuf).s, 0)
  const effekte = {
    staub: { art: 'huelle', form: 'kegel', an: 'wagen', ort: [0, 0.15, 1.9], richtung: [0, 0.12, 1], laenge: 4.5, radius: [0.3, 0.9], start: 0, anstieg: 0.1, halten: 10.9, text: 'thin pale dust and small stones thrown up by the rear wheels, low over the road' },
    kies: { art: 'huelle', form: 'kugel', ort: [r2(kx), r2(ky + 0.4), r2(kz)], radius: [0.4, 1.6], start: 4.75, anstieg: 0.3, halten: 0.6, abklingen: 0.4, text: 'a spray of gravel and dust flung off the outside of the bend' },
    fahne: { art: 'huelle', form: 'kegel', an: 'wagen', ort: [0, 0.3, 2], richtung: [0, 0.1, 1], laenge: 12, radius: [0.5, 2], start: r2(tAuf), anstieg: 0.3, halten: r2(10.7 - tAuf), text: 'a long pale dust trail glowing in the low sun' }
  }

  return {
    name: 'waldfahrt', rhythmus: 'treibend',
    welt: { wind: 0.6, licht: { zeit: 'abend', richtung: 20, hoehe: SONNE }, stil: '35mm film footage, low late-afternoon sun, deep forest shade, strong contrast, natural motion blur, fine grain' },
    szenen: { fahrt: {
      sekunden: 11, ort: 'narrow gravel road through a dense old spruce forest', objekte, effekte,
      ablauf: [{ text: 'shafts of low sunlight between the trunks flicker over the car and the road', art: 'look', von: 0, bis: 8.2 }, { text: 'the forest opens onto a wide hazy valley, blinding low sun straight ahead', art: 'handlung', von: 8.3, bis: 11 }],
      handlung: {
        wagen: '0.8..2.2 the car slides its tail out through the right bend | 2.4..3.4 it ducks under the fallen trunk | 4.2..6.6 it swings sideways through the left bend, gravel flying | 8.3..' + r2(tAuf) + ' it takes off over the crest, all four wheels in the air | ' + r2(tAuf) + '..9.9 it lands and bounces on its springs | 9.9.. it slides wide through the next bend, away into the light',
        zuschauer: '2..4.2 he leans forward to see the car coming | 4.2..5 he stumbles back two quick steps, an arm up against the gravel | 5.. he turns his head after the car',
        zuschauerin: '2..4.35 she stands and watches the car coming | 4.35..5.1 she jumps back quickly | 5.1.. she looks after the car'
      }
    } },
    einstellungen: [
      { bis: 3.7, absicht: 'After it through the narrow forest, under the fallen tree, behind the log stack.', kamera: schluessel(0, 3.7) },
      { bis: 7.1, absicht: 'It goes sideways and slides towards two people at the roadside, they step back, the drone whizzes past them and behind the boulder.', kamera: schluessel(3.7, 7.1) },
      { bis: 11, absicht: 'Jump over the crest, out of the forest into the wide valley.', kamera: schluessel(7.1, 11) }
    ]
  }
}
