// Ferns, grass tufts, blueberry, stones, twigs along the road, pebbles on the road.
export const mass = [70.43, 5.99, 325.76]
export const werte = { frei: [], bahn: [], linie: [[0, 30, 2, 0], [0, 28, 2, 0], [0, 26, 2, 0], [0, 24, 2, 0], [0, 22, 2, 0], [0, 20, 2, 0], [0, 18, 2, 0], [0, 16, 2, 0]] }
// Terrain from the centre line (every 2 m from s = -40): nearest point, then cross profile. As in the program.
const st = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) }
const quer = (q, s) => {
  const a = Math.abs(q), wald = 1 - st((s - 172) / 14), B = 0.75 + 0.35 * Math.sin(s / 23 + (q > 0 ? 1.3 : 4.1))
  return -0.06 * Math.exp(-(((a - 0.75) / 0.17) ** 2)) + 0.04 * (1 - st((a - 0.15) / 0.3)) - 0.25 * st(1 - Math.abs(a - 3) / 0.55) * wald + B * st((a - 3.4) / 2.6) * wald
    + st((a - 6) / 3) * (0.25 * Math.sin(s / 1.25 + q * 0.5) + 0.15 * Math.sin(q / 1.1 - s / 1.6)) - (1 - wald) * st((a - 7) / 30) * 3
}
const an = (L, s) => { const f = Math.max(0, Math.min(L.length - 1.001, (s + 40) / 2)), i = Math.floor(f), u = f - i; return L[i].map((v, k) => v + (L[i + 1][k] - v) * u) }
const punktBei = (L, s, q) => { const [x, z, y, th] = an(L, s); return [x + Math.cos(th) * q, Math.max(0.03, y + quer(q, s)), z - Math.sin(th) * q] }

export function baue({ THREE, teil, werte, zufall }) {
  const L = werte.linie, ende = Math.min(300, -40 + 2 * (L.length - 1)), start = Math.max(-30, -40)
  const gruen = [], gras = [], stein = [], holz = []
  teil('fuss', new THREE.BoxGeometry(0.004, 0.004, 0.004), '#333333', { ort: [0, 0.002, 0] })
  const neu = (P, a, b, c) => P.push(...a, ...b, ...c)
  const nahBahn = (x, z) => werte.bahn.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 2.2)
  const imFrei = (x, z) => werte.frei.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r * 0.5)
  const klotz = (P, p, r, flach) => { const g = new THREE.DodecahedronGeometry(1, 0).toNonIndexed().attributes.position.array, a = zufall(0, 6.28), c = Math.cos(a), s = Math.sin(a)
    for (let i = 0; i < g.length; i += 3) P.push(p[0] + (g[i] * c - g[i + 2] * s) * r, p[1] + g[i + 1] * r * flach, p[2] + (g[i] * s + g[i + 2] * c) * r * 1.3) }
  const buesche = (p, h, n, breit) => { for (let i = 0; i < n; i++) { const a = zufall(0, 6.28), c = Math.cos(a), s = Math.sin(a), w = zufall(0.02, breit), l = zufall(0.4, 1) * h
    neu(gras, [p[0] - s * 0.012, p[1], p[2] + c * 0.012], [p[0] + s * 0.012, p[1], p[2] - c * 0.012], [p[0] + c * w, p[1] + l, p[2] + s * w]) } }
  const farn = (p, h) => { const n = 7, d = zufall(0, 6.28)
    for (let i = 0; i < n; i++) { const a = d + i / n * 6.28 + zufall(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), l = h * zufall(1, 1.5), br = l * 0.16
      const pkt = (v, q, y) => [p[0] + c * v - s * q, p[1] + y, p[2] + s * v + c * q]
      const fu = pkt(0.03, 0, 0.05), m1 = pkt(l * 0.45, br, h * 0.85), m2 = pkt(l * 0.45, -br, h * 0.85), m = pkt(l * 0.5, 0, h * 0.95), sp = pkt(l, 0, h * 0.45)
      neu(gruen, fu, m1, m); neu(gruen, fu, m, m2); neu(gruen, m, m1, sp); neu(gruen, m, sp, m2) } }
  // dense between 2.4 and 9, thinner up to 16
  for (let s = start; s < ende; s += 1) for (const seite of [-1, 1]) for (let k = 0; k < 10; k++) {
    const q = seite * (k < 7 ? zufall(2.35, 9) : zufall(9, 16)), si = s + zufall(0, 1), p = punktBei(L, si, q), x = zufall(0, 1)
    if (imFrei(p[0], p[2])) continue
    const flach = nahBahn(p[0], p[2])
    p[1] -= 0.04
    if (si > 172 || Math.abs(q) < 2.9) buesche(p, flach ? 0.2 : zufall(0.15, 0.4), 9, 0.2)
    else if (x < 0.45) farn(p, flach ? 0.2 : zufall(0.28, 0.65))
    else if (x < 0.65) buesche(p, flach ? 0.25 : zufall(0.25, 0.55), 10, 0.25)
    else if (x < 0.88) klotz(gruen, [p[0], p[1] + 0.08, p[2]], zufall(0.16, flach ? 0.22 : 0.42), 0.6)
    else if (x < 0.95) klotz(stein, p, zufall(0.1, 0.3), 0.6)
    else { const a = zufall(0, 6.28), l = zufall(0.4, 1.2), g = new THREE.CylinderGeometry(0.02, 0.05, l, 4).rotateZ(1.5).rotateY(a).translate(p[0], p[1] + 0.12, p[2]).toNonIndexed(); holz.push(...g.attributes.position.array) }
  }
  // pebbles and short grass on the road: the speed is read from them
  for (let s = start; s < ende; s += 0.45) {
    klotz(stein, punktBei(L, s, zufall(-2.3, 2.3)), zufall(0.03, 0.08), 0.55)
    klotz(stein, punktBei(L, s + 0.2, (zufall(0, 1) < 0.5 ? -1 : 1) * zufall(1.3, 2.4)), zufall(0.04, 0.11), 0.55)
    if (zufall(0, 1) < 0.7) buesche(punktBei(L, s, zufall(-0.3, 0.3)), zufall(0.07, 0.15), 6, 0.08)
  }
  // out in the valley a pasture fence on both sides: pale posts passing by
  for (let s = 177; s < ende; s += 3.6) for (const q of [-3.7, 3.7]) { const p = punktBei(L, s, q), g = new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6).translate(p[0], p[1] + 0.5, p[2]).toNonIndexed(); holz.push(...g.attributes.position.array)
    const n = punktBei(L, s + 3.6, q)
    for (const h of [0.55, 0.9]) { const a = new THREE.Vector3(p[0], p[1] + h, p[2]), d = new THREE.Vector3(n[0], n[1] + h, n[2]).sub(a), r = new THREE.CylinderGeometry(0.022, 0.022, d.length(), 3, 1, true)
      r.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); a.addScaledVector(d, 0.5); r.translate(a.x, a.y, a.z); holz.push(...r.toNonIndexed().attributes.position.array) } }
  const netz = (P, name, farbe) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); teil(name, g, { farbe, rauheit: 0.9, beidseitig: true, kantig: true }) }
  netz(gruen, 'farn', '#4c6a2c'); netz(gras, 'gras', '#8a8f4a'); netz(stein, 'steine', '#8b867c'); netz(holz, 'zweige', '#5a4632')
}
