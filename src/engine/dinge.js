// Ready models from vorrat/dinge (list: vorrat/dinge/dinge.json, sources: vorrat/QUELLEN.md): load, place, group. Browser only.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DINGE } from '../szene/formen.js'

const V = new Map() // name → [{geo, stoff}], points already in the thing's space
/** daten: {name: GLB as base64}. What is already there is not read again. */
export async function vorrat(daten) {
  for (const [name, b64] of Object.entries(daten)) {
    if (V.has(name)) continue
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, ''), netze = []
    scene.updateMatrixWorld(true)
    scene.traverse((m) => {
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()])
      let k = m; while (k && !/^rad_/.test(k.name)) k = k.parent
      netze.push({ geo, stoff: m.material, rad: k && { name: k.name, nabe: k.getWorldPosition(new THREE.Vector3()) } })
    })
    V.set(name, netze)
  }
}
export const hatDing = (name) => V.has(name)
/** Centre of the thing in its own space: foot at y = 0, on the wall the back at z = 0, on the ceiling the suspension at y = 0. */
export const mitte = (name) => { const { mass: [, h, t], platz } = DINGE[name]; return new THREE.Vector3(0, platz === 'decke' ? -h / 2 : h / 2, platz === 'wand' ? -t / 2 : 0) }
let AN = false
/** Are the lamps on? At night, at dusk and in rooms. */
export const schalte = (an) => { AN = an }
const lampe = (name, stoff) => AN && DINGE[name].leuchtet?.includes(stoff.name)
/** Own material per mesh, glows when the lamp is on. */
function stoffVon(name, stoff) {
  if (!lampe(name, stoff)) return stoff
  const s = stoff.clone(); s.emissive = new THREE.Color(DINGE[name].licht ?? '#ffc88a'); s.emissiveMap = null; s.emissiveIntensity = 8; return s
}
/** Light source for optik.js and rohfarbe.js, one per lamp: only the first named mesh reports. */
function quelle(name, stoff, geo, matrix) {
  if (!lampe(name, stoff) || DINGE[name].leuchtet[0] !== stoff.name) return []
  geo.boundingSphere ?? geo.computeBoundingSphere()
  const { center, radius } = geo.boundingSphere, ort = center.clone(); if (matrix) ort.applyMatrix4(matrix)
  return [{ ort: ort.toArray(), farbe: DINGE[name].licht ?? '#ffc88a', groesse: Math.min(0.25, radius) }]
}
const merke = (m, stoff, leuchtet, biegt) => Object.assign(m.userData, { stoff, biegt: biegt ?? null, ...(leuchtet.length ? { leuchtet } : {}) })
const grau = (mehr) => new THREE.MeshLambertMaterial({ color: 0x8c8c8c, side: THREE.DoubleSide, ...mehr })

/** A single thing as a group, as buildAsset delivers it. */
export function baueDing(name) {
  const group = new THREE.Group()
  for (const { geo, stoff } of V.get(name)) { const m = new THREE.Mesh(geo, grau()); m.castShadow = m.receiveShadow = true; merke(m, stoffVon(name, stoff), quelle(name, stoff, geo), DINGE[name].biegt); group.add(m) }
  return { group, height: DINGE[name].mass[1] }
}
const LACK = [[0.62, 0.62, 0.6], [0.62, 0.62, 0.6], [0.015, 0.015, 0.017], [0.015, 0.015, 0.017], [0.1, 0.105, 0.11], [0.1, 0.105, 0.11], [0.36, 0.37, 0.38], [0.02, 0.04, 0.1], [0.26, 0.02, 0.02], [0.03, 0.07, 0.05], [0.33, 0.28, 0.2]]
/** A vehicle, wheels as groups around their hub: animate rolls them over the distance driven. farbe: [r, g, b] linear, otherwise wurf (0 to 1) rolls a common paint, utility vehicles mostly light. offen: windows see-through, because someone sits inside. */
export function baueAuto(name, { farbe, wurf = 0, offen } = {}) {
  const group = new THREE.Group(), raeder = new Map(), lack = farbe ?? (/lieferwagen|lkw|bus/.test(name) && wurf < 0.6 ? LACK[0] : LACK[Math.floor(wurf * 997) % LACK.length])
  for (const { geo, stoff, rad } of V.get(name)) {
    const l = 0.3 * stoff.color.r + 0.59 * stoff.color.g + 0.11 * stoff.color.b, m = new THREE.Mesh(geo, grau()); m.material.color.setScalar(0.12 + 0.5 * Math.min(1, l)); m.castShadow = m.receiveShadow = true
    let eigen = stoffVon(name, stoff)
    if (stoff.name === 'lack') { eigen = stoff.clone(); eigen.color.setRGB(...lack) } else if (stoff.name === 'licht_hinten' && AN) { eigen.emissive.set('#ff1a0a'); eigen.emissiveIntensity = 3 }
    if (offen && stoff.name === 'glas') m.material = new THREE.MeshStandardMaterial({ color: 0xbbbbbb, transparent: true, opacity: 0.15, depthWrite: false })
    else merke(m, eigen, quelle(name, stoff, geo), null)
    if (rad) { if (!raeder.has(rad.name)) { const g = new THREE.Group(); g.position.copy(rad.nabe); raeder.set(rad.name, g); group.add(g) } m.position.copy(rad.nabe).negate(); raeder.get(rad.name).add(m) } else group.add(m)
  }
  return { group, height: DINGE[name].mass[1], animate: ({ distance = 0 }) => { for (const g of raeder.values()) g.rotation.x = -distance / g.position.y } }
}
/** Many resting things, one mesh per material. stuecke: [{name, matrix, teil, ton}]. teil: number, stored per vertex in userData.teil. ton: [r, g, b] tints slightly so that none is like another. */
export function dingeNetz(stuecke) {
  const je = new Map(), group = new THREE.Group()
  for (const s of stuecke) for (const x of V.get(s.name)) (je.get(x.stoff) ?? je.set(x.stoff, []).get(x.stoff)).push({ ...s, geo: x.geo })
  for (const [stoff, liste] of je) {
    const n = liste.reduce((q, x) => q + x.geo.attributes.position.count, 0), k = liste.reduce((q, x) => q + x.geo.index.count, 0)
    const ort = new Float32Array(3 * n), normal = new Float32Array(3 * n), uv = new Float32Array(2 * n), farbe = new Float32Array(3 * n), index = new Uint32Array(k), teile = new Uint16Array(n), v = new THREE.Vector3(), nm = new THREE.Matrix3()
    let j = 0, i = 0
    const stuecke_ = [] // per copy {ab, n, teil, fuss, hoehe} for regung.js
    for (const { name, geo, matrix, teil = 0, ton = [1, 1, 1] } of liste) {
      const hoehe = DINGE[name].mass[1] * matrix.getMaxScaleOnAxis(); stuecke_.push({ ab: j, n: geo.attributes.position.count, teil, hoehe, fuss: new THREE.Vector3(0, DINGE[name].platz === 'decke' ? -DINGE[name].mass[1] : 0, 0).applyMatrix4(matrix).toArray() })
      const { position: P, normal: N, uv: U } = geo.attributes; nm.getNormalMatrix(matrix)
      for (let a = 0; a < geo.index.count; a++) index[i++] = geo.index.getX(a) + j
      for (let a = 0; a < P.count; a++, j++) {
        v.fromBufferAttribute(P, a).applyMatrix4(matrix).toArray(ort, 3 * j); v.fromBufferAttribute(N, a).applyMatrix3(nm).normalize().toArray(normal, 3 * j)
        if (U) { uv[2 * j] = U.getX(a); uv[2 * j + 1] = U.getY(a) }
        farbe.set(ton, 3 * j); teile[j] = teil
      }
    }
    const geo = new THREE.BufferGeometry()
    for (const [name, werte, g] of [['position', ort, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', farbe, 3]]) geo.setAttribute(name, new THREE.BufferAttribute(werte, g))
    geo.setIndex(new THREE.BufferAttribute(index, 1))
    const eigen = stoffVon(liste[0].name, stoff).clone(); eigen.vertexColors = true
    const netz = new THREE.Mesh(geo, grau({ vertexColors: true }))
    netz.castShadow = netz.receiveShadow = true; netz.userData.teil = teile
    merke(netz, eigen, liste.flatMap((x) => quelle(x.name, stoff, x.geo, x.matrix)), DINGE[liste[0].name].biegt); netz.userData.stuecke = stuecke_; group.add(netz)
  }
  return group
}
