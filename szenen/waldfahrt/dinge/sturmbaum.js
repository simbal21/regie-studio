// Fallen spruce slanting across the road: on the left the torn-up root plate, on the right wedged in the trees. Local x = across the road.
export const mass = [15.02, 7.86, 3.82]
export const werte = { y: 2 }

export function baue({ THREE, teil, werte, zufall, verschmelze }) {
  const Y = werte.y, A = new THREE.Vector3(-6, Y + 1.9, 0), B = new THREE.Vector3(7.4, Y + 3.9, -1.1), holz = [], trieb = []
  const stab = (a, b, r1, r2, n = 7) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r1, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); const m = a.clone().add(b).multiplyScalar(0.5); return g.translate(m.x, m.y, m.z) }
  const bei = u => A.clone().lerp(B, u).add(new THREE.Vector3(0, 0.12 * Math.sin(Math.PI * u), 0))
  for (let i = 0; i < 6; i++) holz.push(stab(bei(i / 6), bei((i + 1) / 6), 0.52 - i * 0.05, 0.52 - (i + 1) * 0.05, 11))
  // Torn bark, beard lichen and dry twigs hanging from the trunk
  for (let i = 0; i < 150; i++) { const u = zufall(0.04, 0.96), p = bei(u), mitte = Math.abs(p.x) < 2.4, l = mitte ? zufall(0.1, 0.3) : zufall(0.25, 1.1), r = 0.5 - u * 0.3
    trieb.push(new THREE.ConeGeometry(zufall(0.02, 0.06), l, 4, 1, true).rotateX(Math.PI).rotateZ(zufall(-0.4, 0.4)).translate(p.x, p.y - r * 0.8 - l / 2, p.z + zufall(-r, r) * 0.7))
    holz.push(new THREE.DodecahedronGeometry(zufall(0.05, 0.13), 0).translate(p.x + zufall(-0.3, 0.3), p.y + Math.sin(i * 2.4) * r, p.z + Math.cos(i * 2.4) * r)) }
  // branch stubs: short above the road, longer elsewhere, dry twigs hang
  for (let i = 0; i < 56; i++) {
    const u = zufall(0.06, 0.98), p = bei(u), ueber = Math.abs(p.x) < 2.8, a = zufall(-0.6, 3.7), l = ueber && Math.sin(a) < 0.2 ? zufall(0.15, 0.32) : zufall(0.5, 1.6)
    const e = p.clone().add(new THREE.Vector3(zufall(-0.4, 0.4), Math.sin(a) * l, Math.cos(a) * l))
    holz.push(stab(p, e, 0.055, 0.012, 4))
    if (!ueber && u > 0.5) for (let k = 0; k < 4; k++) { const q = p.clone().lerp(e, zufall(0.3, 1)); trieb.push(new THREE.ConeGeometry(zufall(0.15, 0.32), zufall(0.5, 1), 4, 1, true).translate(q.x, q.y - 0.3, q.z)) }
  }
  const teller = new THREE.CylinderGeometry(1.3, 1.15, 0.55, 14, 1).rotateZ(Math.PI / 2 - 0.18), pos = teller.attributes.position
  for (let i = 0; i < pos.count; i++) { const k = 1 + 0.22 * Math.sin(pos.getY(i) * 7.3 + pos.getZ(i) * 5.1); pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k) }
  teller.computeVertexNormals(); teller.translate(-6.25, Y + 1.55, 0)
  const erde = [teller]
  for (let i = 0; i < 60; i++) { const a = zufall(0, 6.28), r = zufall(0.1, 1.25); erde.push(new THREE.DodecahedronGeometry(zufall(0.07, 0.22), 0).translate(-6.25 + zufall(0.15, 0.4), Y + 1.55 + Math.sin(a) * r, Math.cos(a) * r)) }
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.28 + zufall(-0.2, 0.2), r = zufall(1.3, 2), m = new THREE.Vector3(-6.3, Y + 1.55 + Math.sin(a) * r * 0.55, Math.cos(a) * r * 0.55), e = new THREE.Vector3(-6.3 + zufall(-0.5, 0.4), Math.max(0.05, Y + 1.55 + Math.sin(a) * r), Math.cos(a) * r); holz.push(stab(new THREE.Vector3(-6.2, Y + 1.55, 0), m, 0.16, 0.08, 5), stab(m, e, 0.08, 0.015, 5)) }
  for (let i = 0; i < 26; i++) erde.push(new THREE.DodecahedronGeometry(zufall(0.2, 0.5), 0).scale(1, 0.5, 1).translate(-6.6 + zufall(-1, 1), Y + 0.35, zufall(-1.4, 1.4)))
  teil('fuss', new THREE.BoxGeometry(0.004, 0.004, 0.004), '#333333', { ort: [0, 0.002, 0] })
  teil('stamm', verschmelze(holz.map(g => g.index ? g.toNonIndexed() : g)), { farbe: '#a08a70', rauheit: 0.9, kantig: true })
  teil('erde', verschmelze(erde), { farbe: '#3a2c1f', rauheit: 1, kantig: true })
  teil('triebe', verschmelze(trieb), { farbe: '#3a4a2a', beidseitig: true, kantig: true })
}
