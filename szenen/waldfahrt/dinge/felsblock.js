// Mossy boulder with sharp breaks: the edges show how fast it passes by.
export const mass = [2.82, 2.85, 5.75]
export const werte = { saat: 1 }

export function baue({ THREE, teil, werte, zufall, verschmelze }) {
  const brocken = (rx, ry, rz, x, y, z, k) => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), n = 1 + 0.16 * Math.sin(a * 3.7 + k) * Math.sin(b * 4.3 - k) + 0.11 * Math.sin(c * 7.1 + a * 5 + k) + 0.06 * Math.sin(b * 13 + c * 11)
      p.setXYZ(i, Math.max(-0.88, Math.min(0.88, a * n)) * rx + x, Math.max(-0.75, b * n) * ry + y, c * n * rz + z) }
    g.computeVertexNormals(); return g }
  const k = werte.saat
  teil('stein', verschmelze([brocken(1.6, 1.5, 2.3, 0, 1.15, 0, k), brocken(1, 0.8, 1.1, 0.5, 0.6, 1.6, k + 2), brocken(0.8, 0.6, 0.9, -0.7, 0.45, -1.9, k + 4)]), { farbe: '#77736a', rauheit: 0.95, kantig: true })
  const moos = []
  for (let i = 0; i < 70; i++) { const a = zufall(0, 6.28), r = zufall(0, 0.85); moos.push(new THREE.DodecahedronGeometry(zufall(0.1, 0.24), 0).scale(1, 0.4, 1).translate(Math.cos(a) * r * 1.4, 1.15 + 1.5 * Math.sqrt(1 - r * r) * 0.95, Math.sin(a) * r * 2)) }
  teil('moos', verschmelze(moos), { farbe: '#46542c', rauheit: 1, kantig: true })
}
