// Spruces: crooked trunk with root flare, dead stubs, above them hanging layers of boughs with jagged edges.
// baeume: [x, z, y, radius, height, art, random]. art 1 by the road (green starts high), 0 stand, 2 back (green to the ground), 3 young.
export const mass = [139.85, 31.72, 370.46]
export const werte = { fein: 1, baeume: [[-3, 0, 0, 0.28, 20, 1, 0.3], [0, -1, 0, 0.2, 18, 0, 0.7], [4, 0, 0, 0.24, 17, 2, 0.5], [7, 1, 0, 0.1, 5, 3, 0.2]] }

export function baue({ THREE, teil, werte }) {
  const stamm = [], nadel = [], fein = werte.fein
  const neu = (P, a, b, c) => P.push(...a, ...b, ...c)
  for (const [x, z, y, r, h, art, w, frei = 0] of werte.baeume) {
    let n = Math.floor(w * 9973) + 7
    const z1 = () => (n = (n * 16807) % 2147483647) / 2147483647, zw = (a, b) => a + (b - a) * z1()
    const lx = zw(-0.022, 0.022) * h, lz = zw(-0.022, 0.022) * h, bx = zw(-0.18, 0.18), bz = zw(-0.18, 0.18)
    const achse = f => [x + lx * f + bx * Math.sin(Math.PI * f * 1.5), y + h * f, z + lz * f + bz * Math.sin(Math.PI * f * 1.3)]
    const seiten = fein ? 8 : 6, stufen = fein ? [[0, 1.7], [0.35 / h, 1.12], [1.6 / h, 1], [0.45, 0.68], [1, 0.08]] : [[0, 1.5], [1.2 / h, 1], [1, 0.08]]
    const ringe = stufen.map(([f, k]) => { const [cx, cy, cz] = achse(f); return Array.from({ length: seiten }, (_, i) => { const a = i / seiten * 6.2832, rr = r * k * (f === 0 ? 1 + 0.25 * Math.sin(i * 2.6 + w * 9) : 1); return [cx + Math.cos(a) * rr, cy, cz + Math.sin(a) * rr] }) })
    for (let k = 0; k + 1 < ringe.length; k++) for (let i = 0; i < seiten; i++) { const j = (i + 1) % seiten; neu(stamm, ringe[k][i], ringe[k + 1][i], ringe[k][j]); neu(stamm, ringe[k][j], ringe[k + 1][i], ringe[k + 1][j]) }
    const ab = Math.max(frei, art === 3 ? 0.3 : art === 2 ? zw(1.4, 2.2) : art === 1 ? zw(5.5, 8) : zw(3.5, 6))
    // dead branch stubs
    if (art === 1 || art === 0) for (let i = 0; i < (fein ? 8 : 3); i++) {
      const hoehe = zw(1.5, Math.max(2, Math.min(ab, 8) + 0.5)), [cx, cy, cz] = achse(hoehe / h), a = zw(0, 6.28), l = zw(0.25, 0.9), d = r * 0.22
      const tip = [cx + Math.cos(a) * (r + l), cy + zw(-0.3, 0.1), cz + Math.sin(a) * (r + l)], u = [cx + Math.cos(a) * r * 0.7, cy + d, cz + Math.sin(a) * r * 0.7]
      const l1 = [u[0] - Math.sin(a) * d, cy - d, u[2] + Math.cos(a) * d], l2 = [u[0] + Math.sin(a) * d, cy - d, u[2] - Math.cos(a) * d]
      neu(stamm, u, l1, tip); neu(stamm, l1, l2, tip); neu(stamm, l2, u, tip)
    }
    const schritt = art === 3 ? 0.5 : fein ? 1.05 : 1.45, breit = art === 3 ? h * 0.24 : art === 2 ? 2.5 : 2.3
    for (let q = ab; q < h - 0.3; q += schritt * zw(0.85, 1.15)) {
      const u = (q - ab) / (h - ab), [cx, cy, cz] = achse(q / h), dreh = zw(0, 6.28), anz = 5
      for (let i = 0; i < anz; i++) {
        const a = dreh + i / anz * 6.2832 + zw(-0.3, 0.3), L = (breit * (1 - u) + 0.35) * zw(0.7, 1.15), c = Math.cos(a), s = Math.sin(a)
        const p = (vor, quer, tief) => [cx + c * vor - s * quer, Math.max(y + 0.1, cy + tief), cz + s * vor + c * quer]
        const fuss = p(r * 0.4, 0, 0.25), spitze = p(L, zw(-0.1, 0.1) * L, -L * zw(0.25, 0.5)), mitte = p(L * 0.55, 0, -L * 0.1)
        const li = p(L * 0.55, L * 0.42, -L * zw(0.35, 0.55)), re = p(L * 0.55, -L * 0.42, -L * zw(0.35, 0.55))
        if (fein) { const zl = p(L * 0.8, L * 0.1, -L * 0.22), zr = p(L * 0.8, -L * 0.1, -L * 0.22)
          neu(nadel, fuss, li, mitte); neu(nadel, fuss, mitte, re); neu(nadel, mitte, li, zl); neu(nadel, mitte, zl, spitze); neu(nadel, mitte, spitze, zr); neu(nadel, mitte, zr, re) }
        else { neu(nadel, fuss, li, spitze); neu(nadel, fuss, spitze, re) }
      }
    }
  }
  const netz = (P, name, farbe) => { if (!P.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); teil(name, g, { farbe, rauheit: 0.9, beidseitig: true, kantig: true }) }
  teil('fuss', new THREE.BoxGeometry(0.004, 0.004, 0.004), '#333333', { ort: [0, 0.002, 0] })
  netz(stamm, 'staemme', '#4a3b2e'); netz(nadel, 'gruen', '#26361f')
}
