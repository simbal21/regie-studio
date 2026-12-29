// Gravel road with two ruts, grass strip and ditch, falls to the ground at the edge.
export const mass = [47.89, 4.92, 359.08]
export const werte = { linie: [[0, 30, 2, 0], [0, 28, 2, 0], [0, 26, 2, 0], [0, 24, 2, 0], [0, 22, 2, 0], [0, 20, 2, 0], [0, 18, 2, 0], [0, 16, 2, 0]] }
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
  const L = werte.linie, ende = -40 + 2 * (L.length - 1), P = [], I = [], quers = []
  for (let q = -5; q <= 5.001; q += 0.25) quers.push(q)
  const nq = quers.length + 2, ns = Math.ceil((ende + 40) / 0.6)
  for (let i = 0; i <= ns; i++) {
    const s = -40 + (ende + 40) * i / ns, links = punktBei(L, s, -5), rechts = punktBei(L, s, 5)
    P.push(links[0], 0, links[2])
    for (const q of quers) { const p = punktBei(L, s, q), korn = Math.abs(q) < 2.3 ? 0.012 * Math.sin(s * 7.1 + q * 13) * Math.sin(s * 3.3 - q * 5) : 0; P.push(p[0], p[1] + korn, p[2]) }
    P.push(rechts[0], 0, rechts[2])
  }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nq - 1; j++) { const a = i * nq + j, b = a + nq; I.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals()
  teil('weg', g, { farbe: '#8a7a66', rauheit: 0.6, beidseitig: true })
}
