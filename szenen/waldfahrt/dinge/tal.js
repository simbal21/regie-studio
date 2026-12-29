// Wide valley: two mountain ridges with a jagged forest edge, low hills in front. Outline only. mitte/dreh: where the car arrives and where it is heading.
export const mass = [476.34, 61.78, 256.64]
export const werte = { mitte: [0, 0], dreh: 0 }

export function baue({ THREE, teil, werte, zufall }) {
  const [mx, mz] = werte.mitte
  const ruecken = (name, R, h, wellen, zacke, farbe, tief) => {
    const P = [], n = 260
    const kamm = i => { const f = -1.15 + 2.3 * i / n, a = werte.dreh - f, mulde = 0.45 + 0.55 * Math.min(1, Math.abs(f) / 0.6), rr = R * (1 + 0.06 * Math.sin(f * 7 + R))
      return [mx - Math.sin(a) * rr, Math.max(2, h * mulde * (1 + wellen[0] * Math.sin(f * 5.3 + R) + wellen[1] * Math.sin(f * 13.7 + h))), mz - Math.cos(a) * rr, a] }
    for (let i = 0; i < n; i++) {
      const [x, y, z, a] = kamm(i), [u, v, w] = kamm(i + 1), ix = Math.sin(a) * tief, iz = Math.cos(a) * tief
      P.push(x + ix, 0, z + iz, u + ix, 0, w + iz, x, y, z, u + ix, 0, w + iz, u, v, w, x, y, z)
      for (let k = 0; k < 3; k++) { const t = (k + zufall(0.2, 0.8)) / 3, px = x + (u - x) * t, py = y + (v - y) * t, pz = z + (w - z) * t, b = R * 0.006, s = zacke * zufall(0.5, 1.4)
        P.push(px - Math.cos(a) * b, py - 0.5, pz + Math.sin(a) * b, px + Math.cos(a) * b, py - 0.5, pz - Math.sin(a) * b, px, py + s, pz) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); teil(name, g, { farbe, beidseitig: true, rauheit: 1 })
  }
  ruecken('huegel', 120, 6, [0.3, 0.2], 3.5, '#3d4a35', 30)
  ruecken('nah', 185, 17, [0.25, 0.14], 3.5, '#50605a', 45)
  ruecken('fern', 265, 46, [0.22, 0.1], 2.5, '#8a96a2', 40)
}
