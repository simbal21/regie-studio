// Add-ons on the car (origin as there: bottom centre, front -z): roof spoiler, two swinging mud flaps, a whip antenna that keeps bobbing.
export const mass = [1.63, 2, 3.9]
export const werte = { ab: 8.3, auf: 8.9 }

export function baue({ THREE, teil, stoff, verschmelze }) {
  const schwarz = { farbe: '#2a2a2e', rauheit: 0.5 }
  teil('fuss', new THREE.BoxGeometry(0.004, 0.004, 0.004), schwarz, { ort: [0, 0.002, 0] })
  for (const z of [-1.95, 1.95]) teil('fuss' + (z < 0 ? 'v' : 'h'), new THREE.BoxGeometry(0.004, 0.004, 0.004), schwarz, { ort: [0, 0.002, z * 0.999] })
  const fluegel = new THREE.BoxGeometry(1.22, 0.035, 0.34).rotateX(0.05).translate(0, 1.485, 1.6)
  const stege = [-0.5, 0.5].map(x => new THREE.BoxGeometry(0.05, 0.1, 0.16).translate(x, 1.435, 1.52))
  const wangen = [-0.62, 0.62].map(x => new THREE.BoxGeometry(0.025, 0.09, 0.36).translate(x, 1.475, 1.6))
  teil('spoiler', verschmelze([fluegel, ...stege, ...wangen]), schwarz)
  for (const [name, x] of [['lappen_l', -0.73], ['lappen_r', 0.73]]) {
    teil(name, null, null, { ort: [x, 0.33, 1.6] })
    teil(name + '_tuch', new THREE.BoxGeometry(0.17, 0.2, 0.015).translate(0, -0.1, 0), schwarz, { an: name })
  }
  teil('rute', new THREE.CylinderGeometry(0.006, 0.012, 0.5, 5, 8).translate(0, 0.25, 0), schwarz, { ort: [0, 1.5, 0.75] })
}

export function stelle(t, { teile, werte, welle, verforme }) {
  const luft = t > werte.ab && t < werte.auf ? Math.sin(Math.PI * (t - werte.ab) / (werte.auf - werte.ab)) : 0, nach = t - werte.auf, stoss = nach > 0 ? Math.exp(-nach / 0.25) * Math.sin(nach * 17) : 0
  for (const [name, k] of [['lappen_l', 0], ['lappen_r', 3]]) teile[name].rotation.x = -0.16 - 0.18 * welle(t * 4 + k) - 0.6 * luft + 0.4 * stoss
  verforme('rute', (x, y, z) => { const u = (y / 0.5) ** 2; return [x + u * 0.035 * welle(t * 3 + 1), y, z + u * (0.17 + 0.05 * welle(t * 5) - 0.1 * luft + 0.2 * stoss)] })
}
