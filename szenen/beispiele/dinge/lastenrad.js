// Cargo bike: wheels and crank turn with the distance ridden, the handlebar steers a little.
// The grips hand_* and fuss_* guide hands and feet: whoever sits at "rad.sattel" steers and pedals.
export const mass = [0.76, 1.16, 2.45]
export const griffe = { ladung: [0, 0.32, -0.55], sattel: [0, 1, 0.55], hand_l: [-0.36, 1.12, 0.37], hand_r: [0.36, 1.12, 0.37], fuss_l: [-0.14, 0.14, 0.42], fuss_r: [0.14, 0.48, 0.42] }
export const werte = { farbe: '#1f5a4a' }

export function baue({ THREE, teil, stoff, werte, verschmelze }) {
  const lack = stoff({ farbe: werte.farbe, rauheit: 0.35, metall: 0.2 }), schwarz = stoff({ farbe: '#17181a', rauheit: 0.8 }), chrom = stoff({ farbe: '#b8bcc0', rauheit: 0.25, metall: 0.9 })
  const rohr = (r, ...p) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.1), 12 * (p.length - 1), r, 10)
  const rad = (r) => [new THREE.TorusGeometry(r - 0.025, 0.025, 10, 48).rotateY(Math.PI / 2), verschmelze([new THREE.TorusGeometry(r - 0.055, 0.01, 8, 48).rotateY(Math.PI / 2), new THREE.CylinderGeometry(0.03, 0.03, 0.09, 16).rotateZ(Math.PI / 2),
    ...Array.from({ length: 18 }, (_, i) => new THREE.CylinderGeometry(0.0022, 0.0022, r - 0.06, 5).translate(0, (r - 0.06) / 2, 0).rotateZ(i % 2 ? 0.07 : -0.07).rotateX(i * Math.PI / 9))])]
  teil('rahmen', verschmelze([rohr(0.022, [0, 0.33, 0.9], [0, 0.3, 0.45], [0, 0.24, -0.05], [0, 0.24, -0.9]), rohr(0.022, [0, 0.3, 0.45], [0, 0.95, 0.56]), rohr(0.02, [0, 0.8, 0.54], [0, 0.72, 0.12], [0, 0.24, -0.05]), rohr(0.014, [0, 0.8, 0.54], [0.05, 0.33, 0.9]), rohr(0.014, [0, 0.8, 0.54], [-0.05, 0.33, 0.9]), rohr(0.02, [0, 0.24, 0.06], [0, 0.98, 0.16])]), lack)
  teil('sattel', new THREE.RoundedBoxGeometry(0.17, 0.06, 0.27, 4, 0.028), { farbe: '#3a2417', rauheit: 0.5 }, { ort: [0, 0.98, 0.57], dreh: [-4, 0, 0] })
  const [r1, s1] = rad(0.33), [r2, s2] = rad(0.25)
  teil('hinten', null, null, { ort: [0, 0.33, 0.9] }); teil('reifen_h', r1, schwarz, { an: 'hinten' }); teil('felge_h', s1, chrom, { an: 'hinten' })
  teil('gabel', null, null, { ort: [0, 0.25, -0.97] }); teil('vorn', null, null, { an: 'gabel' }); teil('reifen_v', r2, schwarz, { an: 'vorn' }); teil('felge_v', s2, chrom, { an: 'vorn' })
  teil('holme', verschmelze([rohr(0.013, [0.055, 0, 0], [0.055, 0.32, 0.03]), rohr(0.013, [-0.055, 0, 0], [-0.055, 0.32, 0.03]), rohr(0.015, [-0.055, 0.32, 0.03], [0.055, 0.32, 0.03])]), lack, { an: 'gabel' })
  // box in front, open at the top
  const brett = (b, h, t, x, y, z, k = 0) => new THREE.BoxGeometry(b, h, t).rotateX(k).translate(x, y, z)
  teil('kiste', verschmelze([brett(0.56, 0.02, 0.72, 0, 0.28, -0.42), brett(0.56, 0.42, 0.018, 0, 0.49, -0.77, 0.08), brett(0.56, 0.42, 0.018, 0, 0.49, -0.07, -0.08), brett(0.018, 0.42, 0.74, -0.28, 0.49, -0.42), brett(0.018, 0.42, 0.74, 0.28, 0.49, -0.42)]), { farbe: '#a07a4a', aus: 'wood' })
  teil('lenker', null, null, { ort: [0, 0.98, 0.16] })
  teil('stange', verschmelze([rohr(0.013, [-0.36, 0.14, 0.2], [-0.3, 0.15, 0.06], [0, 0.1, 0], [0.3, 0.15, 0.06], [0.36, 0.14, 0.2]), rohr(0.014, [0, 0, 0], [0, 0.1, 0])]), chrom, { an: 'lenker' })
  teil('griffe_gummi', verschmelze([-0.36, 0.36].map((x) => new THREE.CapsuleGeometry(0.018, 0.08, 4, 10).rotateX(Math.PI / 2).translate(x, 0.14, 0.21))), schwarz, { an: 'lenker' })
  teil('kurbel', null, null, { ort: [0, 0.3, 0.42] })
  teil('pedale', verschmelze([new THREE.TorusGeometry(0.09, 0.008, 8, 32).rotateY(Math.PI / 2).translate(0.04, 0, 0), brett(0.02, 0.17, 0.02, 0.08, 0.085, 0), brett(0.02, 0.17, 0.02, -0.08, -0.085, 0), brett(0.1, 0.02, 0.07, 0.14, 0.17, 0), brett(0.1, 0.02, 0.07, -0.14, -0.17, 0)]), schwarz, { an: 'kurbel' })
  for (const [k, v] of [['l', -1], ['r', 1]]) { teil('hand_' + k, null, null, { an: 'lenker', ort: [0.36 * v, 0.14, 0.21] }); teil('fuss_' + k, null, null, { an: 'kurbel', ort: [0.14 * v, 0.17 * v + 0.01, 0] }) }
}

export function stelle(t, { teile, weit, tempo, welle }) {
  teile.hinten.rotation.x = -weit / 0.33; teile.vorn.rotation.x = -weit / 0.25; teile.kurbel.rotation.x = -weit / 0.33 / 2.4
  const lenkt = Math.min(1, tempo) * 0.05 * welle(t * 1.3); teile.gabel.rotation.y = lenkt; teile.lenker.rotation.y = lenkt
}
