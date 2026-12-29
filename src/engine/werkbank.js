// Builds and checks free-written things (code.js). Browser only: foreign code runs here, hence a separate page, no network, no unseeded randomness, no clock.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { saat, welle, zufall } from './dynamik.js'
import { MASSE } from '../szene/formen.js'

const GRENZE = { netze: 300, dreiecke: 400000 }, RAD = Math.PI / 180, ZAEH = 250, KOPF = 2 // ZAEH: ms per frame for stelle(t). KOPF: lines new Function puts before the text
const wuerfle = Math.random
class Ding extends Error {}
const sage = (wo, text) => { throw new Ding(wo + ': ' + text) }

/** What a browser has but this place does not: calling it says what applies instead. */
const GESPERRT = { ...Object.fromEntries(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'importScripts', 'navigator', 'indexedDB', 'caches'].map((n) => [n, 'no network'])),
  ...Object.fromEntries(['Date', 'performance', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'queueMicrotask', 'requestIdleCallback'].map((n) => [n, 'no clock, time is t in stelle(t)'])),
  ...Object.fromEntries(['window', 'document', 'self', 'globalThis', 'parent', 'top', 'frames', 'crypto', 'localStorage', 'sessionStorage', 'location', 'history', 'postMessage', 'alert', 'process', 'require', 'Function'].map((n) => [n, 'does not exist here'])) }
const sperre = (name, grund) => { const nein = () => { throw new Error(name + ': ' + grund) }; return new Proxy(function () {}, { get: nein, set: nein, apply: nein, construct: nein, has: nein }) }
const RECHNEN = Object.freeze({ ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((n) => [n, Math[n]])), random: () => Math.random() }) // own copy: whoever rewrites Math does not alter the engine
const NAMEN = [...Object.keys(GESPERRT), 'Math', 'console'], WERTE = NAMEN.map((n) => n === 'Math' ? RECHNEN : n === 'console' ? null : sperre(n, GESPERRT[n]))
const alsText = (x) => { try { return typeof x === 'string' ? x : JSON.stringify(x, (_, y) => typeof y === 'number' ? Math.round(y * 1e4) / 1e4 : y) ?? String(x) } catch { return String(x) } }
/** console.log in a thing's code: the first five lines go into the result, otherwise nobody would see them. */
const konsole = (sagt) => { let n = 0; const log = (...x) => { if (n++ < 5) sagt?.(x.map(alsText).join(' ').slice(0, 200)) }; return Object.freeze({ log, info: log, warn: log, error: log, debug: log }) }
let gemeldet = 0
/** Sign of life for lauf.js, at most one per second: a page that is computing cannot answer, but can output something. */
export const lebt = () => { const t = performance.now(); if (t - gemeldet > 1000) { gemeldet = t; console.debug('regie-lebt') } }
/** Three.js switches that apply to the whole engine. */
const SCHALTER = [['ColorManagement.enabled', () => THREE.ColorManagement.enabled, (x) => { THREE.ColorManagement.enabled = x }], ['ColorManagement.workingColorSpace', () => THREE.ColorManagement.workingColorSpace, (x) => { THREE.ColorManagement.workingColorSpace = x }],
  ['Object3D.DEFAULT_UP', () => THREE.Object3D.DEFAULT_UP.toArray().join(), (x) => THREE.Object3D.DEFAULT_UP.fromArray(x.split(',').map(Number))], ...['DEFAULT_MATRIX_AUTO_UPDATE', 'DEFAULT_MATRIX_WORLD_AUTO_UPDATE'].map((n) => ['Object3D.' + n, () => THREE.Object3D[n], (x) => { THREE.Object3D[n] = x }])].map(([name, lies, setze]) => ({ name, lies, setze, soll: lies() }))
function schalter(wo) { const x = SCHALTER.filter((s) => s.lies() !== s.soll); for (const s of x) s.setze(s.soll); if (x.length) sage(wo, 'THREE.' + x[0].name + ' must not be changed, it applies to the whole engine') }

/** Line in the author's text, from the error's stack. */
const zeile = (e, wo) => { const m = new RegExp(wo.replace(/[.\/]/g, '\\$&') + ':(\\d+)').exec(e?.stack ?? ''); return m ? ' line ' + (m[1] - KOPF) : '' }
const alsFehler = (e, wo) => e instanceof Ding ? e : new Ding(wo + zeile(e, wo) + ': ' + String(e?.message ?? e).split('\n')[0])

/** Text → module. The lines stay where they are, so that messages are correct. */
function modul(text, wo, aus, sagt) {
  const ohne = text.replace(/^export\s+default\s+/m, (m) => 'const standard__ = '.padEnd(m.length)).replace(/^export\s+/gm, (m) => ' '.repeat(m.length))
  try { return new Function(...NAMEN, '"use strict"; ' + ohne + '\n;return {' + aus.map((n) => n + ': typeof ' + n + " === 'undefined' ? undefined : " + n).join(', ') + '}\n//# sourceURL=' + wo)(...WERTE.map((x) => x ?? konsole(sagt))) } catch (e) { throw alsFehler(e, wo) }
}
/** Randomness only with a seed, also the one in Three.js. Afterwards the old one applies again. */
function mitZufall(s, tu) { let n = 0; // the engine's Math, RECHNEN.random asks it
  Math.random = () => zufall(s, n++); try { return tu() } finally { Math.random = wuerfle } }

const farbe = (f, wo) => { const c = new THREE.Color(); if (typeof f === 'string' && /^#[0-9a-f]{6}$/i.test(f)) return c.set(f); if (Array.isArray(f) && f.length === 3) return c.setRGB(...f); sage(wo, 'farbe "' + f + '": "#rrggbb"') }
/** Material in words instead of a shader. aus: "rusty steel", "oak wood" … applies the engine's patterns, the color stays as set. */
function stoffHelfer(wo) {
  const FELDER = ['farbe', 'rauheit', 'metall', 'leuchtet', 'staerke', 'glas', 'beidseitig', 'kantig', 'aus']
  return (o = {}) => {
    if (typeof o === 'string') o = { farbe: o }
    for (const k of Object.keys(o)) if (!FELDER.includes(k)) sage(wo, 'stoff: "' + k + '" does not exist (' + FELDER.join(', ') + ')')
    const m = new THREE.MeshStandardMaterial({ color: farbe(o.farbe ?? '#8c8c8c', wo), roughness: o.rauheit ?? 0.7, metalness: o.metall ?? 0, side: o.beidseitig ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!o.kantig })
    if (o.glas) Object.assign(m, { transparent: true, opacity: Math.min(0.5, typeof o.glas === 'number' ? o.glas : 0.3), roughness: o.rauheit ?? 0.05 })
    if (o.leuchtet) { m.emissive = farbe(o.leuchtet, wo); m.emissiveIntensity = o.staerke ?? 4; m.userData.lampe = o.leuchtet }
    if (o.aus) m.userData.aus = String(o.aus)
    m.userData.genau = true
    return m
  }
}
function pruefeStoff(m, wo) {
  if (!m?.isMaterial) sage(wo, 'not a material. stoff({ farbe: "#a33a2c", rauheit: 0.6 }) or THREE.MeshStandardMaterial')
  if (m.isShaderMaterial || Object.hasOwn(m, 'onBeforeCompile')) sage(wo, 'custom shaders are not supported: depth, masks and motion would not see them. Use geometry and stoff()')
  if (m.isMeshStandardMaterial) { m.userData.genau = true; return m }
  if (ERSATZ.has(m)) return ERSATZ.get(m)
  const n = new THREE.MeshStandardMaterial({ map: m.map ?? null, side: m.side, transparent: m.transparent, opacity: m.opacity, emissiveIntensity: m.emissiveIntensity ?? 1, roughness: 0.7, flatShading: !!m.flatShading })
  // the same color value, not a copy: what the author changes on their material in stelle also arrives on the replacement
  if (m.color) n.color = m.color; else n.color.set(0x8c8c8c)
  if (m.isMeshBasicMaterial) n.emissive = m.color; else if (m.emissive) n.emissive = m.emissive
  for (const k of ['opacity', 'emissiveIntensity']) Object.defineProperty(m, k, { get: () => n[k], set: (x) => { n[k] = x } })
  n.userData.genau = true; ERSATZ.set(m, n); return n
}
const ERSATZ = new WeakMap() // the author's material → the one the engine computes with
/** Fully faded out means gone, also from mask, depth and shadow. Via the layer instead of visible: what hangs on it stays. */
const TRAEGT = new WeakMap(), durchsichtig = (x) => x.transparent && x.opacity < 0.02
const blende = (x) => { for (const o of TRAEGT.get(x) ?? []) o.layers.mask = [o.userData.stoff].flat().every(durchsichtig) ? 0 : 1 }
/** What stelle(t) may change on a material: color, glow, opacity. As eight numbers. */
const liesStoff = (x) => [...x.color.toArray(), ...x.emissive.toArray(), x.emissiveIntensity, x.opacity]
const setzeStoff = (x, w) => { x.color.fromArray(w); x.emissive.fromArray(w, 3); x.emissiveIntensity = w[6]; x.opacity = w[7] }
const restStoff = (x) => [x.roughness, x.metalness, x.side, x.transparent, x.visible, x.wireframe, x.flatShading, x.alphaTest, ...['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap'].map((k) => x[k] && [x[k].uuid, ...x[k].offset, ...x[k].repeat, x[k].rotation])].join()
/** State of all materials that a free thing changes in stelle(t), for saving per frame and restoring. */
export const farbStand = (dinge) => dinge.flatMap((d) => d.gebaut?.intern?.bunt ?? []).map((x) => [x, liesStoff(x)])
export const farbSetze = (stand) => { for (const [x, w] of stand) { setzeStoff(x, w); blende(x) } }
function pruefeForm(g, wo) {
  const p = g.attributes?.position
  if (!p?.count) sage(wo, 'the geometry has no points')
  if (Object.keys(g.morphAttributes ?? {}).length) sage(wo, 'morph targets are not supported, use verforme(teil, …) in stelle')
  if (!(p.array instanceof Float32Array) || p.isInterleavedBufferAttribute) g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 3 * p.count }, (_, i) => p.getComponent(Math.floor(i / 3), i % 3)), 3))
  if (!g.attributes.position.array.every(Number.isFinite)) sage(wo, 'a point is not a number')
  if (!g.index) g.setIndex([...Array(p.count).keys()])
  if (!g.attributes.normal) g.computeVertexNormals()
}
/** Many identical pieces become one mesh: they cannot be moved individually anyway. */
function loese(m, wo) {
  if (m.instanceColor) sage(wo, 'per-instance colours are not supported on InstancedMesh, use two meshes with one stoff each')
  const l = new THREE.Matrix4(), n = new THREE.Mesh(mergeGeometries(Array.from({ length: m.count }, (_, i) => { m.getMatrixAt(i, l); return m.geometry.clone().applyMatrix4(l) })), m.material)
  n.name = m.name; n.position.copy(m.position); n.quaternion.copy(m.quaternion); n.scale.copy(m.scale); m.parent.add(n); for (const k of [...m.children]) n.add(k); m.removeFromParent(); return n
}
const runde = (x) => Math.round(x * 100) / 100

/**
 * A thing from its text: {group, height, teile, stelle(t, umfeld), hinweise, zahlen}. Throws with file and line.
 * Before every stelle(t) everything is in rest position. So no frame depends on the previous one, even if someone writes "+=".
 */
export function baueCode({ name, text, mass, griffe = {} }, { saat: s = saat(1, name), werte: eigene } = {}) {
  const wo = 'dinge/' + name + '.js', group = new THREE.Group(), teile = {}, hinweise = []
  const m = mitZufall(s, () => modul(text, wo, ['baue', 'stelle', 'werte'], (z) => hinweise.push({ art: 'notiz', text: wo + ' says: ' + z }))); let n = 0; schalter(wo)
  for (const k of Object.keys(eigene ?? {})) if (!Object.hasOwn(m.werte ?? {}, k)) sage(wo, 'werte.' + k + ' does not exist (' + (Object.keys(m.werte ?? {}).join(', ') || 'the file has no "export const werte"') + ')')
  const werte = Object.freeze({ ...m.werte, ...eigene }), stoff = stoffHelfer(wo)
  const greife = new Proxy(teile, { get: (t, k) => typeof k !== 'string' || Object.hasOwn(t, k) ? t[k] : sage(wo, 'teil "' + k + '" does not exist (' + Object.keys(t).join(', ') + ')') })
  const melde = (o, k) => { if (!/^[a-z][a-z0-9_]{0,31}$/.test(k)) sage(wo, 'teil "' + k + '": name a-z, 0-9 and _ only'); if (Object.hasOwn(teile, k)) sage(wo, 'teil "' + k + '" already exists'); o.name = k; teile[k] = o }
  /** teil(name, shape or object or null, stoff, { an, ort, dreh in degrees, groesse }): null is a joint that other things hang on. */
  const teil = (k, was, st, { an, ort = [0, 0, 0], dreh = [0, 0, 0], groesse = 1, ...rest } = {}) => {
    if (Object.keys(rest).length) sage(wo, 'teil "' + k + '": "' + Object.keys(rest)[0] + '" does not exist (an, ort, dreh, groesse)')
    const o = was?.isBufferGeometry ? new THREE.Mesh(was, st === undefined ? stoff() : st?.isMaterial || Array.isArray(st) ? st : stoff(st)) : was?.isObject3D ? was : was === null || was === undefined ? new THREE.Group() : sage(wo, 'teil "' + k + '": geometry (THREE.…Geometry), object or null')
    melde(o, k); o.position.set(...ort); o.rotation.set(...dreh.map((x) => x * RAD)); if (Array.isArray(groesse)) o.scale.set(...groesse); else o.scale.setScalar(groesse)
    ;(an === undefined ? group : greife[an]).add(o); return o
  }
  const helfer = { THREE: DREI, teil, stoff, werte, verschmelze: (l) => mergeGeometries(l.map((g) => { const x = g.index ? g.toNonIndexed() : g.clone(); for (const a of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(a)) x.deleteAttribute(a); return x })) ?? sage(wo, 'verschmelze: the geometries do not match (normals and uv on all or none)'),
    zufall: (a = 0, b) => { const x = zufall(s ^ 0x51ed, n++); return b === undefined ? x * (a || 1) : a + x * (b - a) }, welle: (x, k = 0) => welle(s + 977 * k, x) }
  try { const r = mitZufall(s, () => m.baue(helfer)); if (typeof r?.then === 'function') sage(wo, 'baue must not be async'); if (r?.isObject3D && r !== group && !r.parent) group.add(r) } catch (e) { throw alsFehler(e, wo) } finally { schalter(wo) }

  // What the engine's passes cannot do is converted here or rejected with a reason
  const netze = [], knoten = []; let dreiecke = 0
  group.traverse((o) => { if (o.isInstancedMesh) netze.push(o) }); for (const o of netze.splice(0)) { const neu = loese(o, wo); if (teile[o.name] === o) teile[o.name] = neu }
  group.traverse((o) => {
    const w = wo + (o.name ? ', teil "' + o.name + '"' : '')
    if (o.isSkinnedMesh || o.isBone) sage(w, 'bones are not supported: build limbs as separate parts and rotate them in stelle, soft things with verforme')
    if (o.isLine || o.isPoints || o.isSprite) sage(w, o.type + ' is not supported, meshes only: draw lines as thin cylinders or TubeGeometry')
    if (o.isLight || o.isCamera) sage(w, o.type + ' belongs in the scene ("licht", "kamera"). Lamps: stoff({ leuchtet: "#ffc88a" })')
    if (!o.matrixAutoUpdate) sage(w, 'matrixAutoUpdate stays on: set position, rotation and scale instead of matrix')
    if (o.name && !Object.hasOwn(teile, o.name) && /^[a-z][a-z0-9_]{0,31}$/.test(o.name)) teile[o.name] = o
    if (!o.isMesh) return
    pruefeForm(o.geometry, w); o.material = Array.isArray(o.material) ? o.material.map((x) => pruefeStoff(x, w)) : pruefeStoff(o.material, w)
    const lampe = [o.material].flat().find((x) => x.userData.lampe); o.geometry.computeBoundingSphere()
    o.castShadow = o.receiveShadow = true; o.userData = { stoff: o.material, biegt: null, ...(lampe ? { leuchtet: [{ ort: o.geometry.boundingSphere.center.toArray(), farbe: lampe.userData.lampe, groesse: Math.min(0.25, o.geometry.boundingSphere.radius) }] } : {}) }
    netze.push(o); dreiecke += o.geometry.index.count / 3
  })
  if (!netze.length) sage(wo, 'baue built nothing: teil("rumpf", new THREE.BoxGeometry(1, 1, 1), stoff("#888888"))')
  if (netze.length > GRENZE.netze) sage(wo, netze.length + ' meshes, at most ' + GRENZE.netze + '. Merge what does not move on its own with verschmelze([geometries])')
  if (dreiecke > GRENZE.dreiecke) sage(wo, dreiecke + ' triangles, at most ' + GRENZE.dreiecke)
  if (Object.keys(m).length && m.stelle !== undefined && typeof m.stelle !== 'function') sage(wo, 'stelle must be a function')

  for (const [k, p] of Object.entries(griffe)) if (!Object.hasOwn(teile, k)) teil(k, null, null, { ort: p }) // a grip without its own part is a fixed point
  // rest position
  group.traverse((o) => { if (o !== group) knoten.push({ o, p: o.position.clone(), q: o.quaternion.clone(), g: o.scale.clone(), da: o.visible, name: o.name }) })
  if (knoten.some((k) => ![...k.p, ...k.q, ...k.g].every(Number.isFinite))) sage(wo, 'a position is not a number')
  const stoffe = [...new Set(netze.flatMap((o) => o.material))].map((x) => ({ x, ruhe: liesStoff(x), rest: restStoff(x) }))
  for (const { x } of stoffe) { TRAEGT.set(x, netze.filter((o) => [o.userData.stoff].flat().includes(x))); blende(x) }
  const weich = new Map() // mesh → points at rest. All of them while checking, afterwards only what actually deforms
  const merke = (o) => { if (!weich.has(o)) weich.set(o, o.geometry.attributes.position.array.slice()); return weich.get(o) }
  const verforme = (k, tu) => {
    const o = typeof k === 'string' ? greife[k] : k; if (!o?.isMesh) sage(wo, 'verforme: "' + k + '" is not a mesh')
    const ruhe = merke(o), p = o.geometry.attributes.position.array
    for (let i = 0; i < p.length; i += 3) { const r = tu(ruhe[i], ruhe[i + 1], ruhe[i + 2], i / 3); if (!Array.isArray(r) || r.length !== 3) sage(wo, 'verforme: the function must return [x, y, z]'); p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2] }
  }
  const ruhelage = () => { for (const k of knoten) { k.o.position.copy(k.p); k.o.quaternion.copy(k.q); k.o.scale.copy(k.g); k.o.visible = k.da } for (const [o, p] of weich) o.geometry.attributes.position.array.set(p); for (const { x, ruhe } of stoffe) setzeStoff(x, ruhe) }
  const verbot = () => { throw new Error('do not build anything new or roll dice in stelle: both flicker. Building belongs in baue, restlessness comes from welle(t * 2)') }
  const intern = { knoten, netze, weich, merke, ruhelage, stoffe, bunt: [], probe: false, dauer: 0 }
  const heisst = (o) => 'teil "' + (o.name || '(unnamed)') + '"'
  const stelle = m.stelle && ((t, umfeld = {}) => {
    const los = performance.now(); ruhelage(); Math.random = verbot // Three.js rolls a random number for every new shape, that one shows up here too
    // The author computes from the foot point of their thing and with their own materials, even if it stands elsewhere in the scene and is drawn grey: otherwise lookAt and getWorldPosition would miss
    const { parent } = group, lage = [group.position.clone(), group.quaternion.clone(), group.scale.clone()], traegt = netze.map((o) => o.material)
    group.parent = null; group.position.set(0, 0, 0); group.quaternion.identity(); group.scale.set(1, 1, 1); netze.forEach((o) => { o.material = o.userData.stoff }); group.updateMatrixWorld(true)
    try {
      m.stelle(t, { THREE: DREI, teile: greife, werte, welle: helfer.welle, verforme, weit: 0, tempo: 0, ...umfeld })
      for (const o of netze) if (o.material !== o.userData.stoff) sage(wo, heisst(o) + ' gets another material in stelle. Change colour and glow on the material (teile.x.material.color, .emissive, .emissiveIntensity, .opacity) or build two parts and toggle visible')
      for (const { x, rest } of stoffe) if (restStoff(x) !== rest) sage(wo, heisst(netze.find((o) => [o.material].flat().includes(x))) + ': on the material only color, emissive, emissiveIntensity and opacity take effect in stelle, anything else would not reach the film')
      for (const { o } of knoten) if (!o.matrixAutoUpdate) sage(wo, heisst(o) + ': matrixAutoUpdate stays on, set position, rotation and scale instead of matrix')
    } catch (e) { throw alsFehler(e, wo) } finally {
      Math.random = wuerfle; netze.forEach((o, i) => { o.material = traegt[i] }); group.parent = parent; group.position.copy(lage[0]); group.quaternion.copy(lage[1]); group.scale.copy(lage[2]); schalter(wo); lebt(); intern.dauer += performance.now() - los
    }
    for (const { x } of stoffe) blende(x)
    if (!intern.probe) for (const o of weich.keys()) { const g = o.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere() }
  })
  group.updateMatrixWorld(true) // grips apply in rest position: from there the scene computes what hangs on them
  for (const [k, p] of Object.entries(griffe)) {
    const da = teile[k].getWorldPosition(new THREE.Vector3()).toArray(); if (Math.hypot(...da.map((x, i) => x - p[i])) > 0.05) hinweise.push({ art: 'griff', text: wo + ': griffe.' + k + ' says [' + p.join(', ') + '], teil "' + k + '" sits at [' + da.map(runde).join(', ') + ']' })
  }
  const griffDreh = Object.fromEntries(Object.keys(teile).map((k) => [k, teile[k].getWorldQuaternion(new THREE.Quaternion()).invert()])) // A lying cylinder as a saddle is already rotated at rest: what hangs on it should not notice any of that
  // What is measured is what actually stands there at 0 s: a cloth often gets its shape only in stelle
  stelle?.(0)
  group.updateMatrixWorld(true)
  const kasten = new THREE.Box3(), ecke = new THREE.Vector3(); for (const o of netze) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) kasten.expandByPoint(ecke.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)) }
  const ist = kasten.getSize(new THREE.Vector3()).toArray(), mitte = kasten.getCenter(new THREE.Vector3())
  const weg = (x, i, k) => Math.abs(x - mass[i]) > Math.max(0.03 * Math.max(...ist), k * Math.max(x, mass[i]))
  if (ist.some((x, i) => weg(x, i, 0.08))) hinweise.push({ schwer: ist.some((x, i) => weg(x, i, 0.3)), art: 'mass', text: wo + ': mass says ' + mass.join(' × ') + ' m, built is ' + ist.map(runde).join(' × ') + ' m. Enter: export const mass = [' + ist.map(runde).join(', ') + ']' })
  if (Math.abs(kasten.min.y) > 0.03) hinweise.push({ art: 'fuss', text: wo + ': the bottom edge is at y = ' + runde(kasten.min.y) + ', it belongs at 0' })
  if (Math.hypot(mitte.x, mitte.z) > 0.25 * Math.max(ist[0], ist[2])) hinweise.push({ art: 'mitte', text: wo + ': the centre is at x = ' + runde(mitte.x) + ', z = ' + runde(mitte.z) + ' instead of above 0. Camera and distances are measured from 0' })
  return { group, height: ist[1], mass, teile, griffDreh, stelle, hinweise, wo, zahlen: { mass: ist.map(runde), teile: Object.keys(teile), netze: netze.length, dreiecke }, intern }
}

/** State of all parts as numbers: equal means bit-identical. */
const abdruck = ({ knoten, weich, stoffe }) => { const a = []; for (const { o } of knoten) a.push(...o.position, ...o.quaternion, ...o.scale, +o.visible); for (const o of weich.keys()) { const p = o.geometry.attributes.position.array; let h = 0; for (let i = 0; i < p.length; i++) h = (Math.imul(h, 31) + Math.round(p[i] * 1e6)) | 0; a.push(h) } for (const { x } of stoffe) a.push(...liesStoff(x)); return a }
/**
 * Plays the motion through all frame times: no number may be missing, no mesh may be added, every frame must be correct on its own. umfeld(t) as in the film.
 * Afterwards the engine knows what deforms (points per frame) and what rotates too fast.
 */
export function pruefeLauf(d, zeiten, umfeld = () => ({})) {
  if (!d.stelle) return
  const { knoten, netze, weich, merke } = d.intern, n = zeiten.length, zeit = (i) => zeiten[i], hin = [], q = new THREE.Quaternion(), weite = new THREE.Box3(), eins = new THREE.Box3(), hin1 = new THREE.Matrix4(); let vor = null, rufe = 0; d.intern.dauer = 0, schnell = null, regt = false
  d.intern.probe = true // nobody needs normals and bounds during the playthrough
  try { spiele() } finally { d.intern.probe = false }
  // A cloth hangs flat at rest and blows into the depth: the measure from the motion is correct too
  const m = d.hinweise.findIndex((h) => h.art === 'mass'), voll = m < 0 ? null : weite.getSize(new THREE.Vector3()).toArray()
  if (voll && d.mass.every((x, i) => x > d.zahlen.mass[i] * 0.92 - 0.03 * Math.max(...voll) && x < voll[i] * 1.08 + 0.03 * Math.max(...voll))) d.hinweise.splice(m, 1)
  if (schnell) d.hinweise.push({ art: 'dreht-schnell', text: d.wo + ': teil "' + (knoten[schnell.k].name || '?') + '" turns ' + Math.round(schnell.w) + ' degrees per frame (around ' + runde(schnell.t) + ' s), from 30 it shrinks in the motion blur. Build propellers as a disc' })
  if (!regt) d.hinweise.push({ art: 'steht', text: d.wo + ': stelle(t) moves nothing' })
  d.zahlen.bewegt = [...new Set(knoten.filter((k, j) => hin.some((a) => { for (let c = 11 * j; c < 11 * j + 11; c++) if (a[c] !== hin[0][c]) return true; return false })).map((k) => k.name || '(unnamed)'))]; d.zahlen.verformt = [...weich.keys()].map((o) => o.name || '(unnamed)')
  // Which materials change: the colored version updates them per frame (rohfarbe.js). voll: the brightest a lamp ever burns
  const { stoffe } = d.intern, ab = hin[0].length - 8 * stoffe.length, bunt = stoffe.filter((s, j) => hin.some((a) => s.ruhe.some((r, c) => a[ab + 8 * j + c] !== r)))
  for (const s of bunt) { const w = hin.map((a) => a.slice(ab + 8 * stoffe.indexOf(s), ab + 8 * stoffe.indexOf(s) + 8)); s.x.userData.bunt = true; s.x.userData.voll = Math.max(...w.map((x) => x[6])) || 1; if (w.some((x) => x[7] < 1)) { s.x.transparent = true; s.rest = restStoff(s.x) } }
  d.intern.bunt = bunt.map((s) => s.x); if (bunt.length) d.zahlen.faerbt = [...new Set(netze.filter((o) => [o.userData.stoff].flat().some((x) => x.userData.bunt)).map((o) => o.name || '(unnamed)'))]
  for (const o of weich.keys()) { o.userData.verformt = o.userData.regt = true; o.frustumCulled = false }
  d.stelle(zeit(0), umfeld(zeit(0)))
  function spiele() {
    netze.forEach(merke); const anders = new Set() // first: what deforms at all? The rest needs no per-point comparison
    const eile = () => { if (++rufe >= 5 && d.intern.dauer / rufe > ZAEH) sage(d.wo, 'stelle(t) takes ' + runde(d.intern.dauer / rufe / 1000) + ' s per frame, at most ' + ZAEH / 1000 + '. Compute heavy things once in baue, only move in stelle, deform fewer points') }
    for (let j = 0; j < 24; j++) { const t = zeit(Math.round((n - 1) * j / 23)); d.stelle(t, umfeld(t)); eile(); for (const o of netze) if (!anders.has(o)) { const p = o.geometry.attributes.position.array, r = weich.get(o); if (p.some((x, k) => x !== r[k])) anders.add(o) }
      d.group.updateMatrixWorld(true); hin1.copy(d.group.matrixWorld).invert(); for (const o of netze) weite.union(eins.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrixWorld).applyMatrix4(hin1)) }
    d.intern.ruhelage(); for (const o of netze) if (!anders.has(o)) weich.delete(o)
    for (let i = 0; i < n; i++) {
      const t = zeit(i); d.stelle(t, umfeld(t)); eile()
      let z = 0; d.group.traverse((o) => { if (o.isMesh) z++ }); if (z !== netze.length) sage(d.wo, 'stelle(' + runde(t) + ') added or removed meshes. Create everything in baue, only toggle visible in stelle')
      const a = abdruck(d.intern); if (!a.every(Number.isFinite) || netze.some((o) => weich.has(o) && !o.geometry.attributes.position.array.every(Number.isFinite))) sage(d.wo, 'stelle(' + runde(t) + ') gives no number')
      hin.push(a); regt ||= i > 0 && a.some((x, k) => x !== hin[0][k])
      const jetzt = knoten.map(({ o }) => o.quaternion.clone())
      if (vor) jetzt.forEach((x, k) => { const w = q.copy(vor[k]).angleTo(x) / RAD; if (w > 30 && !(schnell?.w > w)) schnell = { w, k, t } })
      vor = jetzt
    }
    for (const i of [n - 1, Math.floor(n / 2), 0, Math.floor(n / 3)]) { // different order, same images
      d.stelle(zeit(i), umfeld(zeit(i))); const a = abdruck(d.intern), k = a.findIndex((x, j) => x !== hin[i][j])
      if (k >= 0) sage(d.wo, 'stelle(' + runde(zeit(i)) + ') depends on which frame came before' + (k < 11 * knoten.length && knoten[Math.floor(k / 11)].name ? ' (teil "' + knoten[Math.floor(k / 11)].name + '")' : '') + '. Compute everything from t, do not count up in variables')
    }
  }
}

/** Three.js with the additions you constantly need for things, and without what would silently do nothing here. */
const DREI = Object.freeze({ ...THREE, ...Object.fromEntries(Object.keys(THREE).filter((n) => /Loader$/.test(n)).map((n) => [n, sperre('THREE.' + n, 'loads nothing, there is no network and no files. Pattern: stoff({ farbe, aus: "oak wood" }) or THREE.DataTexture')])),
  ...Object.fromEntries(Object.keys(THREE).filter((n) => /^Audio|Renderer$|^(Video|Canvas)Texture$/.test(n)).map((n) => [n, sperre('THREE.' + n, 'does not exist here')])), RoundedBoxGeometry, ConvexGeometry })

/** Scene or film as a program: returns the same data that would otherwise be written as JSON. */
export function daten(text, wo, seed = 1) {
  const s = saat(seed, wo); let n = 0
  const m = mitZufall(s, () => modul(text, wo, ['standard__'])).standard__
  if (m === undefined) sage(wo, '"export default ({ mass, zufall }) => ({ … })" is missing')
  const mass = (form) => { const x = MASSE[form]; if (!x) sage(wo, 'mass("' + form + '"): this shape does not exist'); return [x[1], x[0], x[2]] }
  let r; try { r = typeof m === 'function' ? mitZufall(s, () => m({ mass, zufall: (a = 0, b) => { const x = zufall(s ^ 0x51ed, n++); return b === undefined ? x * (a || 1) : a + x * (b - a) }, welle: (x, k = 0) => welle(s + 977 * k, x) })) : m } catch (e) { throw alsFehler(e, wo) }
  if (typeof r !== 'object' || r === null || Array.isArray(r) || typeof r.then === 'function') sage(wo, 'the program must return an object, as it would otherwise stand in JSON')
  return JSON.stringify(r, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) sage(wo, 'field "' + k + '" is not a number'); if (typeof x === 'function') sage(wo, 'field "' + k + '" is a function, data only'); return typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x }, 2)
}
