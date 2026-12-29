// Forest floor (teil 0) or meadow beyond the forest edge (teil 1): height grid of 1.5 m along the whole route, outer edges down to the ground.
export const mass = [246, 5.62, 298.5]
export const werte = { teil: 0, linie: [[0, 30, 2, 0], [0, 28, 2, 0], [0, 26, 2, 0], [0, 24, 2, 0], [0, 22, 2, 0], [0, 20, 2, 0], [0, 18, 2, 0], [0, 16, 2, 0]] }
// Terrain from the centre line (every 2 m from s = -40): nearest point, then cross profile. As in the program.
const st = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }
const quer = (q, s) => {
  const a = Math.abs(q), wald = 1 - st((s - 172) / 14), B = 0.75 + 0.35 * Math.sin(s / 23 + (q > 0 ? 1.3 : 4.1))
  return -0.06 * Math.exp(-(((a - 0.75) / 0.17) ** 2)) + 0.04 * (1 - st((a - 0.15) / 0.3)) - 0.25 * st(1 - Math.abs(a - 3) / 0.55) * wald + B * st((a - 3.4) / 2.6) * wald
    + st((a - 6) / 3) * (0.25 * Math.sin(s / 1.25 + q * 0.5) + 0.15 * Math.sin(q / 1.1 - s / 1.6)) - (1 - wald) * st((a - 7) / 30) * 3
}
const an = (L, s) => { const f = Math.max(0, Math.min(L.length - 1.001, (s + 40) / 2)), i = Math.floor(f), u = f - i; return L[i].map((v, k) => v + (L[i + 1][k] - v) * u) }
const punktBei = (L, s, q) => { const [x, z, y, th] = an(L, s); return [x + Math.cos(th) * q, Math.max(0.03, y + quer(q, s)), z - Math.sin(th) * q] }

export function baue({ THREE, teil, werte }) {
  const L = werte.linie, W = werte.teil, R = 1.5, P = [], I = [], ecke = new Map(), zellen = new Map()
  const naechst = (x, z) => { let best = 1e9, j = 0; for (let i = 0; i < L.length; i++) { const d = (L[i][0] - x) ** 2 + (L[i][1] - z) ** 2; if (d < best) { best = d; j = i } } const th = L[j][3], dx = x - L[j][0], dz = z - L[j][1]; return { s: -40 + 2 * j - Math.sin(th) * dx - Math.cos(th) * dz, q: dx * Math.cos(th) - dz * Math.sin(th), j } }
  const xs = L.map(p => p[0]), zs = L.map(p => p[1]), rand = q => 169 + 5 * Math.sin(q * 0.55 + 1) + 2.5 * Math.sin(q * 1.7)
  const weit = W ? 110 : 45, x0 = Math.floor((Math.min(...xs) - weit) / R), x1 = Math.ceil((Math.max(...xs) + weit) / R), z0 = Math.floor((Math.min(...zs) - weit) / R), z1 = Math.ceil((Math.max(...zs) + weit) / R)
  const hoch = (x, z) => { const k = x + ',' + z; let e = ecke.get(k); if (!e) { const { s, q, j } = naechst(x * R, z * R), y = Math.max(0.03, L[j][2] + quer(q, s) - (Math.abs(q) < 4.7 ? 0.35 : 0.03)); e = { y, s, q }; ecke.set(k, e) } return e }
  // pre-sort cells roughly: twice as large far from the road
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) {
    const mx = (x + 0.5) * R, mz = (z + 0.5) * R
    let nah = 1e9; for (let i = 0; i < L.length; i += 4) { const d = (L[i][0] - mx) ** 2 + (L[i][1] - mz) ** 2; if (d < nah) nah = d }
    if (nah > (weit + 6) ** 2) continue
    const { s, q } = naechst(mx, mz), wiese = s > rand(q)
    if (W ? wiese && (Math.abs(q) < 110) : !wiese && Math.abs(q) < 40) zellen.set(x + ',' + z, [x, z])
  }
  const idx = new Map(), v = (x, y, z) => { const k = x + ',' + y + ',' + z; let i = idx.get(k); if (i === undefined) { i = P.length / 3; P.push(x, y, z); idx.set(k, i) } return i }
  for (const [x, z] of zellen.values()) {
    const e = (a, b) => v(a * R, hoch(a, b).y, b * R)
    const a = e(x, z), b = e(x + 1, z), c = e(x + 1, z + 1), d = e(x, z + 1)
    I.push(a, d, b, b, d, c)
    for (const [dx, dz, p, q] of [[-1, 0, [x, z], [x, z + 1]], [1, 0, [x + 1, z + 1], [x + 1, z]], [0, -1, [x + 1, z], [x, z]], [0, 1, [x, z + 1], [x + 1, z + 1]]]) {
      if (zellen.has((x + dx) + ',' + (z + dz))) continue
      const s1 = e(...p), s2 = e(...q), u1 = v(p[0] * R, 0, p[1] * R), u2 = v(q[0] * R, 0, q[1] * R)
      I.push(s1, s2, u1, s2, u2, u1)
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals()
  teil('grund', g, { farbe: W ? '#8d9058' : '#3f4a2c', rauheit: 1, beidseitig: true })
}
