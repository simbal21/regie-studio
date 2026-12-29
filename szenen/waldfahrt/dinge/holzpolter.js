// A stack of felled logs, along the road, with posts.
export const mass = [2.55, 2.65, 2.57]
export const werte = { lang: 3.4 }

export function baue({ THREE, teil, werte, zufall, verschmelze }) {
  const rinde = [], stirn = [], pfosten = []
  for (let reihe = 0; reihe < 7; reihe++) {
    const y = 0.24 + reihe * 0.35, n = reihe < 6 ? 5 : 4
    for (let i = 0; i < n; i++) {
      const r = zufall(0.18, 0.23), x = -0.8 + i * 0.4 + (reihe % 2 ? 0.14 : -0.06), l = werte.lang * zufall(0.94, 1.03), v = zufall(-0.06, 0.06)
      rinde.push(new THREE.CylinderGeometry(r, r * 1.04, l, 10, 1, true).rotateX(Math.PI / 2).translate(x, y, v))
      for (const e of [-1, 1]) stirn.push(new THREE.CircleGeometry(r * 0.98, 10).rotateY(e < 0 ? Math.PI : 0).translate(x, y, v + e * l / 2))
    }
  }
  for (const x of [-1.06, 1.08]) for (let z = -werte.lang / 2 + 0.3; z < werte.lang / 2; z += 1.1) { const h = zufall(2.3, 2.7); pfosten.push(new THREE.CylinderGeometry(0.06, 0.09, h, 7).translate(x, h / 2, z)) }
  // branch stubs and loose bark on the outer sides
  for (let i = 0; i < 90; i++) pfosten.push(new THREE.ConeGeometry(zufall(0.03, 0.07), zufall(0.15, 0.4), 4).rotateZ(Math.PI / 2 * (i % 2 ? 1 : -1) + zufall(-0.6, 0.6)).translate((i % 2 ? -1 : 1) * 1.08, zufall(0.3, 2.4), zufall(-0.48, 0.48) * werte.lang))
  teil('staemme', verschmelze(rinde), { farbe: '#4d3a29', rauheit: 0.95 })
  teil('stirn', verschmelze(stirn), { farbe: '#c3a074', rauheit: 0.8 })
  teil('pfosten', verschmelze(pfosten), { farbe: '#3d3025', rauheit: 0.9 })
}
