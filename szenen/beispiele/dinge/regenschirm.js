// Open umbrella. Until `los` somebody holds it by the handle (its foot), then it sails to the ground from `hoehe`, rolls and hops on its rim until somebody sets it upright at `fang`.
// The path in the scene stays on the ground, the thing makes the height itself: that way it never dips into anything.
export const mass = [1.04, 1.04, 1.04]
export const griffe = { griff: [0, 0.06, 0] }
export const werte = { farbe: '#b3171b', boe: 98, zug: 1, los: 99, fang: 999, hoehe: 0 }

const R = 0.52, RAND = 0.74, SPITZE = 1, RIPPEN = 8, TAU = Math.PI * 2
const weich = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

export function baue({ THREE, teil, werte, verschmelze }) {
  teil('gier', null, null, { ort: [0, RAND, 0] }); teil('roll', null, null, { an: 'gier' }); teil('kipp', null, null, { an: 'roll' })
  // canopy: domed, drawn in between the ribs
  const netz = new THREE.RingGeometry(0.02, 1, 64, 10), p = netz.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getY(i), v = Math.hypot(x, z), a = Math.atan2(z, x), zwischen = Math.abs(Math.sin(a * RIPPEN / 2))
    const r = R * v * (1 - 0.07 * zwischen * v * v)
    p.setXYZ(i, r * Math.cos(a), (SPITZE - RAND) * (1 - v ** 1.9) - 0.025 * zwischen * v, r * Math.sin(a))
  }
  netz.computeVertexNormals()
  teil('tuch', netz, { farbe: werte.farbe, beidseitig: true, rauheit: 0.55 }, { an: 'kipp' })
  const stab = (r, l, y) => new THREE.CylinderGeometry(r, r, l, 10).translate(0, y, 0)
  teil('stock', verschmelze([stab(0.008, 0.98, 0.51 - RAND), stab(0.006, 0.06, SPITZE - RAND + 0.02)]), { farbe: '#3a3b3d', metall: 0.7, rauheit: 0.35 }, { an: 'kipp' })
  const haken = new THREE.CatmullRomCurve3([[0, 0.14, 0], [0, 0.04, 0], [0.012, 0.008, 0], [0.045, -0.004, 0], [0.075, 0.012, 0], [0.082, 0.045, 0]].map(q => new THREE.Vector3(q[0], q[1] - RAND, q[2])))
  teil('knauf', new THREE.TubeGeometry(haken, 24, 0.014, 10), { farbe: '#4a2f1b', aus: 'wood' }, { an: 'kipp' })
  const streben = []
  for (let k = 0; k < RIPPEN; k++) {
    const a = k / RIPPEN * TAU, von = new THREE.Vector3(0, 0, 0), bis = new THREE.Vector3(R * 0.62 * Math.cos(a), 0.13, R * 0.62 * Math.sin(a))
    streben.push(new THREE.TubeGeometry(new THREE.LineCurve3(von, bis), 1, 0.004, 6))
  }
  teil('streben', verschmelze(streben), { farbe: '#8d9093', metall: 0.7, rauheit: 0.35 }, { an: 'kipp' })
}

export function stelle(t, { teile, werte, weit, welle, verforme }) {
  const frei = weich((t - werte.los) / 0.7) * (1 - weich((t - werte.fang - 0.2) / 0.5)), ruck = werte.zug * weich((t - werte.boe) / 0.3) * (1 - frei) // the gust pulls before it tears free
  const h = werte.hoehe, ab = Math.max(0, t - werte.los), flug = h && t >= werte.los - 1e-6 ? Math.max(0, h + 1.6 * ab - 4.6 * ab * ab) : 0
  // rolls a bit on its rim, hops, rolls on: about every 0.8 s, each jump a different height
  const s = Math.max(0, ab - (h ? (1.6 + Math.sqrt(2.56 + 18.4 * h)) / 9.2 : 0)) / 0.8, n = Math.floor(s), luft = Math.max(0, (s - n - 0.45) / 0.55), sprung = 4 * luft * (1 - luft) * (0.2 + 0.1 * welle(n * 3.7, 2))
  // caught: the handle moves into the hand, then the canopy swings up in front of the catcher, not through his head
  const fest = weich((t - werte.fang) / 0.25), dreh = frei * 0.75 * welle(t * 0.9 + 3) + Math.PI / 2 * fest, quer = fest * (RAND - griffe.griff[1]) * Math.sin(Math.PI / 2 * frei)
  const hoch = RAND * (1 - frei) + R * 0.97 * frei + flug + frei * sprung, amGriff = griffe.griff[1] + (RAND - griffe.griff[1]) * Math.cos(Math.PI / 2 * frei)
  teile.gier.position.set(quer * Math.cos(dreh), hoch + (amGriff - hoch) * fest, -quer * Math.sin(dreh))
  teile.gier.rotation.y = dreh
  teile.roll.rotation.x = -frei * weit / R
  teile.kipp.rotation.z = -Math.PI / 2 * frei + frei * 0.3 * welle(t * 1.3)
  const neigung = -0.1 - ruck * (0.35 + 0.12 * Math.sin(17 * t)), arm = (RAND - griffe.griff[1]) * (1 - frei)
  teile.kipp.rotation.x = neigung
  teile.kipp.position.set(0, arm * (Math.cos(neigung) - 1), arm * Math.sin(neigung)) // while held it tips about the hand, not about the middle
  const wind = 0.25 + ruck + 0.7 * frei
  verforme('tuch', (x, y, z) => {
    const v = Math.hypot(x, z) / R, a = Math.atan2(z, x), geknickt = frei * Math.exp(-(((a - 0.8) / 0.35) ** 2)) * v ** 4
    return [x, y + v * v * wind * 0.022 * Math.sin(13 * t + 3 * a) + 0.16 * geknickt, z]
  })
}
