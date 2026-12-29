// Harbour crane: the tower stands, the jib swings, the trolley travels, the rope with the hook trails behind.
export const mass = [2.9, 9.6, 8.5]
export const griffe = { haken: [0, 3.2, -5] }
export const werte = { tempo: 9, seil: 4.6 } // degrees per second, metres

export function baue({ THREE, teil, stoff, werte, verschmelze }) {
  const gelb = stoff({ farbe: '#c98a1e', rauheit: 0.55, aus: 'painted metal' }), dunkel = stoff({ farbe: '#2b2d30', rauheit: 0.5, metall: 0.6 })
  const stab = (a, b, r) => { // rod from a to b
    const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r, r, u.distanceTo(v), 8)
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize())).translate(...u.add(v).multiplyScalar(0.5).toArray())
  }
  const fachwerk = (laenge, b) => { // upright lattice, bottom at 0
    const l = [], e = [[-b, -b], [b, -b], [b, b], [-b, b]], n = Math.round(laenge / (2 * b))
    e.forEach(([x, z], i) => {
      l.push(stab([x, 0, z], [x, laenge, z], 0.06)); const [p, q] = e[(i + 1) % 4]
      for (let k = 0; k < n; k++) l.push(stab([x, k * laenge / n, z], [p, (k + 1) * laenge / n, q], 0.03), stab([x, (k + 1) * laenge / n, z], [p, (k + 1) * laenge / n, q], 0.03))
    })
    return verschmelze(l)
  }
  teil('fuss', new THREE.BoxGeometry(2.9, 0.5, 2.9), { farbe: '#6d6a64', rauheit: 0.9, aus: 'concrete' }, { ort: [0, 0.25, 0] })
  teil('turm', fachwerk(7.2, 0.5), gelb, { ort: [0, 0.5, 0] })
  teil('dreh', null, null, { ort: [0, 7.7, 0] })
  teil('kabine', new THREE.RoundedBoxGeometry(1.1, 1.3, 1.2, 3, 0.08), { farbe: '#b9b3a4', rauheit: 0.5 }, { an: 'dreh', ort: [0.95, 0.55, -0.4] })
  teil('scheibe', new THREE.BoxGeometry(0.9, 0.6, 0.04), { farbe: '#0d1418', rauheit: 0.05, metall: 0.2 }, { an: 'kabine', ort: [0, 0.2, -0.61] })
  teil('ausleger', fachwerk(7.6, 0.35).rotateX(-Math.PI / 2), gelb, { an: 'dreh', ort: [0, 0.6, 1.8] })
  teil('mast', stab([0, 0.2, 0], [0, 1.9, 0], 0.09), dunkel, { an: 'dreh' })
  teil('abspannung', verschmelze([stab([0, 1.88, 0], [0, 0.95, -5.2], 0.025), stab([0, 1.88, 0], [0, 0.95, 1.7], 0.025)]), dunkel, { an: 'dreh' })
  teil('gewicht', new THREE.BoxGeometry(1.3, 0.9, 0.8), { farbe: '#7a7770', rauheit: 0.95, aus: 'concrete' }, { an: 'dreh', ort: [0, 0.3, 2.2] })
  teil('katze', new THREE.BoxGeometry(0.6, 0.25, 0.6), dunkel, { an: 'dreh', ort: [0, 0.1, -5] })
  teil('pendel', null, null, { an: 'katze' })
  teil('seil', new THREE.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, -0.5, 0), dunkel, { an: 'pendel', groesse: [1, werte.seil, 1] })
  teil('haken', new THREE.TorusGeometry(0.16, 0.045, 10, 24, Math.PI * 1.5).rotateZ(Math.PI * 0.75), dunkel, { an: 'pendel', ort: [0, -werte.seil, 0] })
}

export function stelle(t, { teile, werte, welle }) {
  teile.dreh.rotation.y = werte.tempo * t * Math.PI / 180
  teile.katze.position.z = -5 + 1.2 * Math.sin(t * 0.5)
  teile.pendel.rotation.set(0.05 * Math.sin(t * 1.5) + 0.02 * welle(t), 0, 0.04 * Math.sin(t * 1.4 + 1))
}
