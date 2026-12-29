// Nose and hair. Without them the head is a ball and the models cannot see where someone is looking.
// The hair has no rim: it fades into the head in thickness and colour. A dark cap with an edge gets painted as a hat.
import * as THREE from 'three'

const RUND = 128, REIHEN = 28, GRAD = Math.PI / 180
export const HAARE = ['keins', 'kurz', 'schulterlang']
const stufe = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }

/** Smooth sphere for the head: on the coarse one from the core the hairline shows as jags. */
export const kugel = (radius) => new THREE.SphereGeometry(radius, 48, 32)

/** Sits on a head with the semi-axes `radien`. Front is -z of the group.
 *  `forme(dreh)` rotates the group and fits everything to the surface, which does not rotate with it. `faerbe(haut, farbe)` takes the finished material of the head. */
export function kopfteile(radien, haut, haar = 'kurz') {
  const [a, b, c] = radien, r = (a + b + c) / 3, lang = r * 0.34, form = new THREE.BufferGeometry(), ecken = new Float32Array((REIHEN + 1) * RUND * 3), farben = new Float32Array(ecken.length), flaechen = []
  for (let j = 0; j < REIHEN; j++) for (let i = 0; i < RUND; i++) {
    const p = j * RUND + i, n = j * RUND + (i + 1) % RUND // closed all around, otherwise a seam remains at the back
    flaechen.push(p, p + RUND, n, n, p + RUND, n + RUND)
  }
  form.setAttribute('position', new THREE.BufferAttribute(ecken, 3)); form.setAttribute('color', new THREE.BufferAttribute(farben, 3)); form.setIndex(flaechen)
  const schopf = new THREE.Mesh(form, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), nase = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, lang * 1.25, 12), haut)
  const gruppe = new THREE.Group(), meshes = haar === 'keins' ? [nase] : [schopf, nase]; gruppe.add(...meshes)
  for (const m of meshes) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.zusatz = true }
  const d = new THREE.Vector3(), w = new THREE.Vector3(), hoch = new THREE.Vector3(0, 1, 0)
  const rand = (v) => 1 / Math.hypot((w.copy(v).applyQuaternion(gruppe.quaternion)).x / a, w.y / b, w.z / c) // distance to the surface
  /** Strand i: from the crown over the head to `ende`, long hair falls `fall` deep from there. phi 0 is at the back. */
  const straehnen = Array.from({ length: RUND }, (_, i) => {
    const phi = 2 * Math.PI * i / RUND, vorn = Math.abs(Math.PI - phi) / GRAD, seite = haar === 'schulterlang' ? stufe((vorn - 48) / 24) : 0
    // short: high forehead, temple to just in front of the ear, arc around the ear, low into the neck. A straight line all around would be a beanie again
    const kurz = 47 + 56 * stufe((vorn - 34) / 40) - 17 * Math.exp(-(((vorn - 102) / 13) ** 2)) + 47 * stufe((vorn - 108) / 40)
    const welle = 0.014 * (Math.sin(9 * phi + 1) + Math.sin(17 * phi) + 0.7 * Math.sin(26 * phi + 2)) // strands
    return { phi, seite, ende: (kurz + (92 - kurz) * seite) * GRAD, fall: 1.6 * r * seite, dick: (0.115 + 0.045 * seite) * (1 + 0.35 * Math.cos(phi)), oben: 0.13 + 0.03 * seite, welle }
  })
  /** How much hair instead of skin, 0 at the hairline: the thickness tapers off slowly, the color faster. */
  const dichte = (u, s, weit) => { const x = stufe((1 - u) / weit); return x + (1 - x) * s.seite }
  const forme = (dreh) => {
    gruppe.quaternion.copy(dreh)
    if (haar !== 'keins') {
      let n = 0
      for (let j = 0; j <= REIHEN; j++) for (const s of straehnen) {
        const bogen = s.ende * r, weg = j / REIHEN * (bogen + s.fall), th = Math.min(weg / r, s.ende), tief = Math.max(0, weg - bogen), unten = s.fall ? tief / s.fall : 0
        d.set(Math.sin(th) * Math.sin(s.phi), Math.cos(th), Math.sin(th) * Math.cos(s.phi))
        d.multiplyScalar(rand(d) + r * ((s.oben + (s.dick - s.oben) * stufe(th) + s.welle * stufe(th * 1.5)) * dichte(j / REIHEN, s, 0.75) - 0.008 * (1 - s.seite) * stufe(j / REIHEN * 5 - 4)))
        const eng = 1 + 0.08 * Math.sin(Math.PI * unten) - 0.12 * unten ** 3
        d.x *= eng; d.z *= eng; d.y -= tief; d.toArray(ecken, 3 * n++)
      }
      form.attributes.position.needsUpdate = true; form.computeVertexNormals()
    }
    d.set(0, -0.12, -1).normalize()
    nase.quaternion.setFromUnitVectors(hoch, d)
    nase.position.copy(d).multiplyScalar(rand(d) + lang * 0.375)
  }
  const faerbe = (material, farbe) => {
    nase.material = material
    const kopf = material.color, ziel = farbe ? new THREE.Color(farbe).multiplyScalar(0.9) : kopf.clone().multiplyScalar(0.74)
    let n = 0
    for (let j = 0; j <= REIHEN; j++) for (const s of straehnen) d.set(kopf.r, kopf.g, kopf.b).lerp(w.set(ziel.r, ziel.g, ziel.b), dichte(j / REIHEN, s, 0.28)).toArray(farben, 3 * n++)
    form.attributes.color.needsUpdate = true
  }
  forme(new THREE.Quaternion()); faerbe(haut)
  return { gruppe, meshes, forme, faerbe }
}
