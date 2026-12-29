// Market stall with fruit: the awning blows in the wind, a lamp swings. `boe`: second in which a gust arrives.
export const mass = [2.6, 2.57, 1.7]
export const griffe = { ablage: [0, 0.95, -0.1], lampe: [0.7, 1.75, -0.5] }
export const werte = { wind: 1, streifen: '#a8322a', boe: 0 }

export function baue({ THREE, teil, stoff, werte, zufall, verschmelze }) {
  const holz = stoff({ farbe: '#6b4a2c', aus: 'wood' }), hell = stoff({ farbe: '#9a7448', aus: 'wood' })
  const balken = (b, h, t, x, y, z) => new THREE.BoxGeometry(b, h, t).translate(x, y, z)
  teil('gestell', verschmelze([[-1.2, -0.75], [1.2, -0.75], [-1.2, 0.75], [1.2, 0.75]].map(([x, z]) => balken(0.08, z < 0 ? 2.1 : 2.55, 0.08, x, z < 0 ? 1.05 : 1.275, z))
    .concat(balken(2.5, 0.07, 0.07, 0, 2.1, -0.75), balken(2.5, 0.07, 0.07, 0, 2.5, 0.75))), holz)
  teil('theke', verschmelze([balken(2.5, 0.05, 0.8, 0, 0.9, -0.35), ...Array.from({ length: 9 }, (_, i) => balken(0.26, 0.85, 0.03, -1.12 + i * 0.28, 0.44, -0.73))]), hell)
  // crates tilted towards the customer, one kind each
  const sorten = [['#b3261e', 0.045], ['#d9861c', 0.05], ['#5f8a2c', 0.045], ['#e0b52a', 0.055]]
  sorten.forEach(([farbe, r], k) => {
    const x = -0.9 + k * 0.6, kiste = teil('kiste' + k, null, null, { ort: [x, 0.95, -0.35], dreh: [-14, 0, 0] })
    teil('rand' + k, verschmelze([balken(0.54, 0.02, 0.6, 0, 0.01, 0), balken(0.54, 0.12, 0.02, 0, 0.06, -0.3), balken(0.54, 0.12, 0.02, 0, 0.06, 0.3), balken(0.02, 0.12, 0.6, -0.27, 0.06, 0), balken(0.02, 0.12, 0.6, 0.27, 0.06, 0)]), hell, { an: 'kiste' + k })
    const obst = []
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) obst.push(new THREE.SphereGeometry(r * zufall(0.9, 1.1), 12, 8).translate(-0.21 + i * 0.105 + zufall(-0.01, 0.01), 0.07 + zufall(0.05), -0.23 + j * 0.115))
    teil('obst' + k, verschmelze(obst), { farbe, rauheit: 0.4 }, { an: 'kiste' + k })
  })
  // awning: eight strips, two colours, a valance in front
  for (const [name, farbe, ab] of [['tuch_a', werte.streifen, 0], ['tuch_b', '#e6dfd0', 1]]) {
    const bahnen = []
    for (let i = ab; i < 8; i += 2) bahnen.push(new THREE.PlaneGeometry(0.325, 1, 4, 24).translate(-1.1375 + i * 0.325, -0.5, 0))
    teil(name, verschmelze(bahnen), { farbe, beidseitig: true, rauheit: 0.9 })
  }
  teil('schnur', null, null, { ort: [0.7, 2.18, -0.5] })
  teil('kabel', new THREE.CylinderGeometry(0.008, 0.008, 0.35, 6).translate(0, -0.175, 0), '#1c1c1c', { an: 'schnur' })
  teil('schirm', new THREE.ConeGeometry(0.16, 0.12, 24, 1, true), { farbe: '#2f4a3c', beidseitig: true, rauheit: 0.4 }, { an: 'schnur', ort: [0, -0.38, 0] })
  teil('lampe', new THREE.SphereGeometry(0.05, 16, 12), { farbe: '#fff1d0', leuchtet: '#ffc88a' }, { an: 'schnur', ort: [0, -0.43, 0] })
}

export function stelle(t, { teile, werte, welle, verforme }) {
  // With a gust: almost still before, then a strong push that dies down over about four seconds
  const seit = t - werte.boe, stoss = !werte.boe ? 1 : seit < 0 ? 0.3 : 0.3 + Math.min(1, seit / 0.35) * (0.4 + 1.5 * Math.exp(-seit / 2.2))
  const boe = werte.wind * stoss * (0.6 + 0.4 * welle(t * 0.7))
  // v runs from 0 (back top) to 1 (front), the last 18 % hang down as a valance and flutter
  const tuch = (x, y) => {
    const v = -y, dach = Math.min(v / 0.82, 1), rest = Math.max(0, v - 0.82) / 0.18
    const bauch = Math.sin(dach * Math.PI) * (-0.05 + 0.035 * boe * Math.sin(3.1 * t + 2 * x)), flattern = rest * boe * (0.07 * Math.sin(7 * t + 5 * x) + 0.03 * welle(6 * t + 3 * x))
    return [x, 2.55 - 0.42 * dach - 0.24 * rest + bauch, 0.8 - 1.7 * dach + flattern]
  }
  verforme('tuch_a', tuch); verforme('tuch_b', tuch)
  teile.schnur.rotation.set(0.1 * boe * Math.sin(2.6 * t), 0, 0.14 * boe * Math.sin(2.2 * t + 1))
}
