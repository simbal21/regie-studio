// Runs in the headless browser: builds the scene and returns frames and measurements per point in time.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import { ShotEvaluator } from '@engine/evaluate'
import { horizontalFov } from '@engine/camera'
import { easedProgress } from '@engine/easing'
import { GAITS, checkSpeed } from '@engine/gaits'
import { entityHeight, assetSpec } from '@engine/assets'
import { buildAsset } from '../../vendor/blockout/builders'
import { nachBlockout, kameraMarken } from '../szene/blockout.js'
import { kopfteile, kugel as kopfkugel } from './kopf.js'
import { RING, beule, ende, innen, kraft, linear, phase, radius, saat, steht, weit, wolkig } from '../szene/effekte.js'
import { spaet } from '../szene/fahrplan.js'
import * as dyn from './dynamik.js'
import * as kul from './kulisse.js'
import * as ding from './dinge.js'
import { regsam, tuchNetz, windweg, wirble } from './regung.js'
import { AUTOS, CODE, DINGE, GRIFFE, MASSE, kenneCode, kleinzeug, ladeDinge } from '../szene/formen.js'
import { baueCode, daten, farbSetze, farbStand, lebt, pruefeLauf } from './werkbank.js'
import { SENSOR, fahrtSchluessel, koerperOrte, nahRuhe } from '../szene/fahrten.js'
import { Koerper } from '../szene/kamerakoerper.js'
import { vornHinten } from '../szene/formen.js'
import { zurSonne } from '../szene/sonne.js'
import { fuehrung, geht, mensch, natuerlich } from '../szene/format.js'
import { bodenHand } from '../szene/kurz.js'
import { TEILER, lichter, packe, weg } from './optik.js'
import { deute, ladeVorrat, rohfarbe, umgebung } from './rohfarbe.js'
import * as lb from './leib.js'
import * as leben from './leben.js'
import { baueTier, istTier } from './tiere.js'

let B = null // the current stage
let maler = null // one renderer per page, also across many scenes: programs and textures stay warm
const ziele = new Set() // what this scene drew on, also rohfarbe.js
let vorrat = { koerper: true, dinge: null } // what THIS scene may use: the page also has what earlier ones needed
const bereit = () => vorrat.koerper && lb.bereit(), hatDing = (name) => (!vorrat.dinge || vorrat.dinge.has(name)) && ding.hatDing(name)

const tiefeMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { nah: { value: 1 }, fern: { value: 30 }, roh: { value: 0 } },
  vertexShader: 'varying float z;\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\nz = -mvPosition.z;\n}',
  // Reciprocal of the distance, near = white: this is what the depth maps look like that the control models are trained with.
  fragmentShader: 'uniform float nah, fern, roh; varying float z;\nvoid main() {\nfloat d = clamp((1.0/z - 1.0/fern) / (1.0/nah - 1.0/fern), 0.0, 1.0);\ngl_FragColor = roh > 0.5 ? vec4(z, 0., 0., 1.) : vec4(vec3(d), 1.0);\n}'
})
const normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })

const dicke = (n) => /hips|pelvis|spine|chest/i.test(n) ? 0.135 : /neck/i.test(n) ? 0.058 : /head/i.test(n) ? 0.09
  : /thigh|upleg|leg$/i.test(n) ? 0.088 : /shin|calf/i.test(n) ? 0.062 : /foot|toe/i.test(n) ? 0.04 : /thumb|index|middle|ring|pinky|jaw|eye/i.test(n) ? 0.011
  : /hand/i.test(n) ? 0.04 : 0.054

function baueSkelett(b, haar) {
  const g = b.groesse ?? 1
  const group = new THREE.Group(), stab = new THREE.CylinderGeometry(1, 1, 1, 14), kugel = new THREE.SphereGeometry(1, 14, 10)
  const teil = (form) => { const m = new THREE.Mesh(form, new THREE.MeshLambertMaterial({ color: 0x8a8a92 })); m.castShadow = m.receiveShadow = true; group.add(m); return m }
  const knochen = b.namen.map((n, i) => b.eltern[i] < 0 ? null : { i, p: b.eltern[i], r: g * Math.min(dicke(n), dicke(b.namen[b.eltern[i]])), stab: teil(stab), kugel: teil(kugel) }).filter(Boolean)
  const kopf = b.namen.findIndex((n) => /^head$/i.test(n)), schaedel = kopf >= 0 ? teil(kopfkugel(1)) : null
  schaedel?.scale.set(0.095 * g, 0.125 * g, 0.11 * g)
  // ribcage between the shoulders, otherwise the figure looks like a stick figure in the depth map
  const [sl, sr, hu] = [/^left_?arm$/i, /^right_?arm$/i, /^hips$/i].map((r) => b.namen.findIndex((n) => r.test(n)))
  const brust = sl >= 0 && sr >= 0 && hu >= 0 ? teil(kugel) : null, L = new THREE.Vector3(), R = new THREE.Vector3(), basis = new THREE.Matrix4()
  const hoch = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3()
  const teile = schaedel && kopfteile(schaedel.scale.toArray(), schaedel.material, haar)
  if (teile) { group.add(teile.gruppe); schaedel.userData.haut = true }
  for (const k of knochen) if (k.i === kopf) k.stab.userData.haut = k.kugel.userData.haut = true // neck
  const hals = b.eltern[kopf], dreh = new THREE.Quaternion(), rechts = new THREE.Vector3(), auf = new THREE.Vector3()
  /** The file has only points: the front follows from shoulders and neck, without shoulders from the walking direction (`richtung`). */
  const drehung = (t, richtung) => {
    if (hals >= 0) { gelenk(t, hals, a); auf.copy(gelenk(t, kopf, c)).sub(a).normalize() } else auf.copy(hoch)
    if (sl >= 0 && sr >= 0) { gelenk(t, sl, a); rechts.copy(gelenk(t, sr, c)).sub(a) } else { const k = richtung(); rechts.set(-Math.cos(k), 0, Math.sin(k)) }
    rechts.addScaledVector(auf, -rechts.dot(auf))
    if (rechts.lengthSq() < 1e-8 || auf.lengthSq() < 0.5) return dreh.identity()
    rechts.normalize()
    return dreh.setFromRotationMatrix(basis.makeBasis(rechts, auf, c.crossVectors(rechts, auf)))
  }
  let schub = null // {schub: [x, z], hocke}: head dodges, feet stay
  const gelenk = (t, i, ziel) => {
    const f = Math.min(Math.max(0, t * b.fps), b.positionen.length - 1), f0 = Math.floor(f), f1 = Math.min(f0 + 1, b.positionen.length - 1)
    ziel.fromArray(b.positionen[f0][i]).lerp(d.fromArray(b.positionen[f1][i]), f - f0)
    if (schub) { const h = Math.max(0, ziel.y / 1.6); ziel.x += schub.schub[0] * h * h; ziel.z += schub.schub[1] * h * h; ziel.y -= 0.2 * schub.hocke * Math.min(1, h * 1.5) }
    return ziel
  }
  /** Rotation of the shoulders around the vertical axis, zero without shoulders. */
  const schultern = (t) => {
    if (sl < 0 || sr < 0) return null
    const alt = schub; let x = 0, z = 0; schub = null
    for (let i = -4; i <= 4; i++) { gelenk(t + i * 0.1, sl, a); gelenk(t + i * 0.1, sr, c); x += c.x - a.x; z += c.z - a.z } // averaged over one step, they swing while walking
    schub = alt
    return Math.hypot(x, z) > 1e-3 ? Math.atan2(-z, x) : null
  }
  const koerperteil = (name, t) => {
    if (name === 'kopf') return schaedel && { ort: schaedel.position.clone(), dreh: teile.gruppe.quaternion.clone() }
    if (name === 'rumpf') return brust && { ort: brust.position.clone(), dreh: brust.quaternion.clone() }
    if (name === 'ruecken') return brust && { ort: new THREE.Vector3(0, 0.06 * g, 0.12 * g).applyQuaternion(brust.quaternion).add(brust.position), dreh: brust.quaternion.clone() }
    const i = b.namen.findIndex((n) => (name === 'hand_l' ? /^left_?(hand|wrist)$/i : /^right_?(hand|wrist)$/i).test(n))
    if (i < 0) return null
    const ort = gelenk(t, i, new THREE.Vector3()), arm = ort.clone().sub(gelenk(t, b.eltern[i], a)).normalize()
    return { ort, dreh: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), arm).multiply(new THREE.Quaternion().setFromAxisAngle(hoch, schultern(t) ?? 0)) }
  }
  const stelle = (t, richtung, mehr = {}) => {
    schub = mehr.schub ?? null
    for (const k of knochen) {
      gelenk(t, k.p, a); gelenk(t, k.i, c)
      const len = a.distanceTo(c)
      k.stab.visible = len > 1e-4
      k.stab.position.copy(a).add(c).multiplyScalar(0.5)
      k.stab.scale.set(k.r, Math.max(len, 1e-4), k.r)
      if (len > 1e-4) k.stab.quaternion.setFromUnitVectors(hoch, d.copy(c).sub(a).divideScalar(len))
      k.kugel.position.copy(c); k.kugel.scale.setScalar(k.r)
    }
    if (brust) {
      gelenk(t, sl, L); gelenk(t, sr, R); gelenk(t, hu, a); c.copy(L).add(R).multiplyScalar(0.5)
      const quer = R.clone().sub(L), breit = quer.length(), auf = c.clone().sub(a), lang = auf.length(); quer.normalize()
      const vorn = quer.clone().cross(auf).normalize(); auf.copy(vorn).cross(quer)
      brust.quaternion.setFromRotationMatrix(basis.makeBasis(quer, auf, vorn))
      brust.position.copy(a).lerp(c, 0.68); brust.scale.set(breit / 2 + 0.02 * g, lang * 0.5, 0.135 * g)
    }
    if (schaedel) {
      gelenk(t, kopf, a); schaedel.position.copy(a).y += 0.09 * g
      teile.gruppe.position.copy(schaedel.position); const q = drehung(t, richtung)
      if (mehr.blick) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(mehr.blick[2], mehr.blick[0] + mehr.blick[1], 0, 'YXZ')))
      teile.forme(q)
    }
  }
  return { group, stelle, gelenk, schaedel, teile, koerperteil, schultern, height: 1.75 }
}

/** Neutral white surface for the light pass. The numeric value is directly the illumination, linear.
 *  From a quarter of the range on it decreases with the square of the distance, at the source it is exactly `staerke`. */
function lichtFlaeche(streut) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), C = THREE.ShaderChunk
  m.onBeforeCompile = (s) => {
    const tausche = (q, alt, neu) => { if (!q.includes(alt)) throw new Error('light pass: Three.js has changed'); return q.replace(alt, () => neu) }
    const abfall = tausche(C.lights_pars_begin, 'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );', 'float distanceFalloff = PI / (1.0 + pow2(4.0 * lightDistance / cutoffDistance));')
    // decay carries the size of the source: what lies inside it (lampshade, bulb) glows regardless of its tilt
    const quelle = tausche(abfall, 'light.visible = ( light.color != vec3( 0.0 ) );', 'light.visible = true; if (lightDistance < pointLight.decay) light.direction = vec3(0.0);')
    // dust scatters in all directions, a smooth sphere would be black outside with light in its middle
    const flaeche = tausche(C.lights_lambert_pars_fragment, 'saturate( dot( geometryNormal, directLight.direction ) )', streut ? '1.0' : 'dot(directLight.direction, directLight.direction) < 0.5 ? 1.0 : saturate(dot(geometryNormal, directLight.direction))')
    s.fragmentShader = tausche(tausche(s.fragmentShader, '#include <lights_pars_begin>', quelle), '#include <lights_lambert_pars_fragment>', flaeche)
  }
  m.customProgramCacheKey = () => 'licht' + streut
  return m
}

function baueEffekte(szene, scene) {
  const hoch = new THREE.Vector3(0, 1, 0), grau = new THREE.MeshLambertMaterial({ color: 0x9a9a9a, side: THREE.DoubleSide })
  const form = {
    kugel: () => new THREE.SphereGeometry(1, 64, 40), quader: () => new THREE.BoxGeometry(2, 2, 2),
    ring: () => new THREE.TorusGeometry(1 - RING, RING, 24, 96).rotateX(Math.PI / 2),
    kegel: () => new THREE.CylinderGeometry(1, 0, 1, 64).translate(0, 0.5, 0), saeule: () => new THREE.CylinderGeometry(1, 1, 1, 64).translate(0, 0.5, 0)
  }
  // fine mesh with subdivisions in the cap too, so that the surface can bulge
  const lathe = (unten, seite) => new THREE.LatheGeometry([...unten, ...Array.from({ length: 49 }, (_, i) => new THREE.Vector2(seite(i / 48), i / 48)), ...Array.from({ length: 12 }, (_, i) => new THREE.Vector2(1 - (i + 1) / 12, 1))], 128)
  const fein = { kugel: () => new THREE.SphereGeometry(1, 128, 80), saeule: () => lathe([new THREE.Vector2(0, 0)], () => 1), kegel: () => lathe([], (y) => y) }
  let nummer = Object.keys(szene.objekte).length
  return Object.values(szene.effekte).map((e, bit) => {
    if (e.art === 'licht') {
      const lampe = new THREE.PointLight(0xffffff, 0, e.radius[1], e.radius[0])
      lampe.castShadow = true; lampe.shadow.mapSize.set(1024, 1024); lampe.shadow.bias = -0.002; lampe.shadow.normalBias = 0.03
      lampe.shadow.camera.near = Math.max(0.05, e.radius[0]) // what lies inside the source casts no shadow
      lampe.visible = false; scene.add(lampe)
      return { e, bit, lampe, linear: linear(e.farbe) }
    }
    const wolke = wolkig(e), netz = new THREE.Mesh((wolke ? fein[e.form] : weit(e) ? () => new THREE.PlaneGeometry(2, 2) : form[e.form] ?? form.saeule)(), grau)
    netz.frustumCulled = !wolke; netz.visible = false; netz.castShadow = netz.receiveShadow = e.art === 'fest'
    // if the camera is inside the solid effect, a small sphere around it closes off the whole picture
    const nebel = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), grau); nebel.visible = false
    scene.add(netz, nebel)
    const d = { e, bit, netz, nebel, soll: [false, false], spaet: spaet(e), glatt: wolke && netz.geometry.attributes.position.array.slice(), saat: saat(e), dreh: new THREE.Quaternion().setFromUnitVectors(hoch, new THREE.Vector3(...(e.richtung)).normalize()) }
    if (e.art === 'fest') { d.nr = ++nummer; d.zahl = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }); d.zahl.color.setRGB(d.nr / 255, 0, 0, THREE.LinearSRGBColorSpace) }
    return d
  })
}

/** Cars are solid boxes at the core. If someone sits in one, the cabin gets a roof, pillars and glass. [box, fixed base in m, open share from the front] */
const KABINE = { 'vehicle.sedan': [1, 0, 1], 'vehicle.suv': [1, 0.16, 1], 'vehicle.pickup': [1, 0.35, 1], 'vehicle.van': [0, 1, 0.34] }
function oeffneKabine(gruppe, [nr, sockel, vorn]) {
  const kasten = gruppe.children[nr], { width: b, height: h, depth: t } = kasten.geometry.parameters, dach = 0.05, saeule = 0.06, tief = t * vorn, z0 = kasten.position.z - t / 2 + tief / 2, unten = kasten.position.y - h / 2
  const teil = (x, y, z, wx, wy, wz, material = kasten.material) => { const m = new THREE.Mesh(new THREE.BoxGeometry(wx, wy, wz), material); m.position.set(x, unten + y, z0 + z); m.castShadow = m.receiveShadow = true; gruppe.add(m) }
  gruppe.remove(kasten)
  const fenster = h - sockel - dach
  if (sockel) teil(0, sockel / 2, 0, b, sockel, tief)
  teil(0, h - dach / 2, 0, b, dach, tief)
  for (const x of [-1, 1]) for (const z of [-1, 1]) teil(x * (b - saeule) / 2, sockel + fenster / 2, z * (tief - saeule) / 2, saeule, fenster, saeule)
  if (vorn < 1) teil(0, h / 2, t / 2, b, h, t - tief)
  teil(0, sockel + fenster / 2, 0, b - 0.02, fenster, tief - 0.02, new THREE.MeshStandardMaterial({ color: 0xbbbbbb, transparent: true, opacity: 0.15, depthWrite: false }))
}

const SCHATTEN = { weit: 20, punkte: 4096 }
/** The shadow only applies around a centre: it travels with the camera, in whole shadow pixels, otherwise the edges flicker. */
function stelleSonne() {
  const { sonne, richtung } = B.sonne, k = B.kamera, vorn = new THREE.Vector3(-Math.sin(k.rotation.y), 0, -Math.cos(k.rotation.y)), m = new THREE.Vector3(k.position.x, 0, k.position.z).addScaledVector(vorn, 10)
  const quer = new THREE.Vector3(0, 1, 0).cross(richtung); if (quer.lengthSq() < 1e-6) quer.set(1, 0, 0)
  quer.normalize(); const auf = richtung.clone().cross(quer), feld = 2 * SCHATTEN.weit / SCHATTEN.punkte
  for (const u of [quer, auf]) { const x = m.dot(u); m.addScaledVector(u, Math.round(x / feld) * feld - x) }
  sonne.target.position.copy(m); sonne.position.copy(m).addScaledVector(richtung, 60)
}

function zeichner(w, h) {
  if (!maler) { maler = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); maler.debug.checkShaderErrors = false; const setze = maler.setRenderTarget; maler.setRenderTarget = (z, ...mehr) => { if (z) ziele.add(z); setze.call(maler, z, ...mehr) }
    const male = maler.render; maler.render = (...x) => { maler.info.render.frame++; male.apply(maler, x) } } // Three.js remembers per mesh in which frame it was uploaded, and only counts on in the middle of the frame: after a frame with shadows it would otherwise consider the points in the next one fresh
  const r = maler
  r.setPixelRatio(1); r.setRenderTarget(null); r.setSize(w, h, false); r.setClearColor(0x000000, 1); r.autoClear = true
  Object.assign(r.shadowMap, { enabled: true, autoUpdate: true, needsUpdate: false, type: THREE.PCFSoftShadowMap })
  return r
}
const buehnen = new Map() // mark → stage. "film alles" first checks everything and then renders: each shot is built only once
/** Frees the graphics memory of the stage. Not the materials: the compiled programs hang on them, the next scene needs the same ones. */
function raeume() {
  if (!B) return
  B.scene.traverse((m) => { for (const x of [m.material ?? []].flat()) if (x.userData?.genau) x.map?.dispose(); if (m.geometry) { m.geometry.dispose(); for (const k of ['nach', 'punkteVor', 'punkteNach']) m.geometry.deleteAttribute(k); delete m.userData.ids } if (m.isLight || m.isInstancedMesh || m.isBatchedMesh) m.dispose() })
  for (const z of ziele) z.dispose()
  for (const m of [...B.scene.children]) if (B.eigen && !B.eigen.has(m)) B.scene.remove(m) // lights from rohfarbe.js
  ziele.clear(); B.gehalten.clear(); B.wegbild = B = null
}
/** Brings back an earlier stage if it is still there. */
function stelltHin(marke) {
  if (B?.marke === marke) return true
  const da = buehnen.get(marke); if (!da) return false
  raeume(); B = { ...da, steht: NaN, leicht: NaN }; buehnen.delete(marke); buehnen.set(marke, B); zeichner(B.w, B.h); return true // new object: rohfarbe.js keeps its lights per stage
}
function baue(szene, bewegungen) {
  raeume(); kenneCode(szene.code)
  const [w, h] = szene.groesse, renderer = zeichner(w, h)
  const { hoehe: steil, richtung, staerke: hell, weich, farbe } = szene.licht ?? { hoehe: 54.5, richtung: -143, staerke: 1, weich: 0, farbe: '#ffffff' }
  const scene = new THREE.Scene(), himmel = new THREE.Color(0xc9c9c9).multiplyScalar(0.35 + 0.65 * Math.min(1, hell))
  scene.background = himmel
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.6 * (0.3 + 0.7 * hell) * (1 + 0.5 * weich)))
  // colour only half: the clay stays almost neutral, the text says the rest
  const sonne = new THREE.DirectionalLight(new THREE.Color(0xffffff).lerp(new THREE.Color(farbe), 0.5), 2 * hell * (1 - 0.85 * weich))
  sonne.castShadow = weich < 0.8; sonne.shadow.mapSize.set(SCHATTEN.punkte, SCHATTEN.punkte); sonne.shadow.bias = -0.0005; sonne.shadow.normalBias = 0.03
  Object.assign(sonne.shadow.camera, { left: -SCHATTEN.weit, right: SCHATTEN.weit, top: SCHATTEN.weit, bottom: -SCHATTEN.weit, near: 0.5, far: 120 })
  scene.add(sonne, sonne.target)
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x9a9a9a }))
  boden.rotation.x = -Math.PI / 2; boden.position.y = -0.002; boden.receiveShadow = true
  scene.add(boden)
  if (bereit()) for (const o of Object.values(szene.objekte)) if (o.form.startsWith('person.') && !o.schwarm) lb.messe(o, assetSpec(o.form).height)
  const dinge = Object.entries(szene.objekte).map(([id, o], i) => {
    const besetzt = !o.schwarm && Object.values(szene.objekte).some((x) => x.an === id && mensch(x)), auto = o.schwarm ? null : fahrzeug(o, dyn.saat(szene.seed, id), besetzt)
    const skelett = o.form === 'skelett', gebaut = o.kulisse ? { group: new THREE.Group() } : skelett ? baueSkelett(bewegungen[id], o.haar) : o.schwarm ? baueSchwarm(id, o, szene.seed, szene.handlung ?? szene.dauer) : o.form === 'prop.backpack' && bereit() ? lb.rucksack(forme(o.form).group, o.tags.map((g) => g.text).join(' ')) : o.form === 'prop.hat' && bereit() ? lb.hut(o.tags.map((g) => g.text).join(' ')) : auto ?? forme(o.form, o, dyn.saat(szene.seed, id))
    if (KABINE[o.form] && besetzt && !auto) oeffneKabine(gebaut.group, KABINE[o.form])
    // position and heading, inside it tilt, inside that size
    const wurzel = new THREE.Group(), neige = new THREE.Group(), skal = new THREE.Group()
    wurzel.rotation.order = 'YXZ'; wurzel.add(neige); neige.add(skal); skal.add(gebaut.group); scene.add(wurzel)
    if (!o.schwarm && !skelett) skal.scale.fromArray(o.achsen ?? [1, 1, 1]).multiplyScalar(o.groesse)
    const meshes = [], glas = [], person = o.form.startsWith('person.')
    wurzel.traverse((m) => {
      if (m.isSprite || m.isLight) { m.visible = false; return }
      if (!m.isMesh || m.userData.zusatz) return
      meshes.push(m)
      if ([m.material].flat().every((x) => x.transparent && x.opacity <= 0.5)) { glas.push(m); m.castShadow = false }
      m.userData.echt ??= m.material // the raw version (rohfarbe.js) needs the colour of the kit
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
      for (const mat of [m.material].flat()) if (mat.color) { // neutral grey, otherwise colours bleed into the video
        // "farbe" is the clothing. Head and neck stay neutral, otherwise the video model paints a hood in this colour
        if (o.farbe && !(m.userData.haut || (person && /^(Sphere|Cylinder)Geometry$/.test(m.geometry.type)))) mat.color.set(o.farbe).multiplyScalar(0.9)
        else { const l = 0.3 * mat.color.r + 0.59 * mat.color.g + 0.11 * mat.color.b; mat.color.setRGB(l, l, l) }
        mat.emissive?.setScalar(0)
      }
    })
    const nummer = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, side: THREE.DoubleSide }); nummer.color.setRGB((i + 1) / 255, 0, 0, THREE.LinearSRGBColorSpace)
    wurzel.updateMatrixWorld(true)
    const kasten = skelett ? null : new THREE.Box3().setFromObject(wurzel), grund = o.kulisse ? 0 : kasten?.min.y ?? 0 // some shapes reach below zero by nature
    const form = o.neige && huelle(wurzel, meshes, skal.scale)
    // Only after grund: nose and hair count for picture and mask, not for measurements and contact
    let kopf = null
    if (skelett && gebaut.schaedel) {
      kopf = { netz: gebaut.schaedel, teile: gebaut.teile.gruppe }
      gebaut.teile.faerbe(gebaut.schaedel.material, o.haarfarbe); meshes.push(...gebaut.teile.meshes)
    } else if (o.schwarm) {
      for (const k of gebaut.teile) if (k.kopfNetz) { const r = k.kopfNetz.geometry.parameters.radius; k.kopfNetz.geometry = kopfkugel(r); const teile = kopfteile([r, r, r], k.kopfNetz.material, o.haar); teile.faerbe(k.kopfNetz.material, o.haarfarbe); k.kopfNetz.add(teile.gruppe); meshes.push(...teile.meshes) }
    } else if (o.form.startsWith('person.')) {
      const netz = meshes.find((m) => m.geometry.type === 'SphereGeometry'), r = netz.geometry.parameters.radius
      netz.geometry = kopfkugel(r)
      const teile = kopfteile([r, r, r], netz.material, o.haar); teile.faerbe(netz.material, o.haarfarbe)
      netz.add(teile.gruppe); meshes.push(...teile.meshes)
      kopf = { netz, teile: teile.gruppe }
    }
    // glass is not in depth and masks: what is behind it should be visible. If everything consists of it, it stays
    return { id, o, skelett, gebaut, wurzel, neige, skal, form, kasten, meshes, glas: glas.length < meshes.length ? glas : [], nummer, grund, kopf, normal: meshes.map((m) => m.material), verfolgt: skelett || o.weg.length > 0 }
  })
  for (const d of dinge) { stelleNeige(d, 0); if (d.o.griff) d.o.ort = GRIFFE[szene.objekte[d.o.an]?.form] ? amGriff(d) : griff(d) }
  const roheObjekte = szene.fahrt && structuredClone(szene.objekte)
  stelleAuf(szene, dinge)
  const doc = nachBlockout(szene.handlung ? { ...szene, dauer: szene.handlung } : szene, bewegungen)
  let ev = new ShotEvaluator(doc.scene, doc.shot)
  const hoehe = (id) => { const e = doc.scene.entities.find((x) => x.id === id); return szene.objekte[id].kulisse ? szene.objekte[id].mass[1] : szene.objekte[id].form === 'skelett' ? 1.7 : /^(ding|code)\./.test(szene.objekte[id].form) ? MASSE[szene.objekte[id].form][0] * szene.objekte[id].groesse : entityHeight(e.assetId, e.transform.scale, e.params) }
  const lage = (id, t) => { const p = ev.evaluate(t).entities.find((e) => e.entityId === id).position; return { x: p.x, y: p.y + hoehe(id) * 0.6, z: p.z } }
  doc.shot.camera.marks = kameraMarken(szene, lage)
  ev = new ShotEvaluator(doc.scene, doc.shot)
  const kamera = new THREE.PerspectiveCamera(50, w / h, 0.05, 900)
  const schwarz = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
  const tiefeAn = (o) => (o.an ? 1 + tiefeAn(szene.objekte[o.an]) : 0)
  dinge.forEach((d) => { d.an = d.o.ort })
  const effekte = baueEffekte(szene, scene)
  B = { bewegungen, effekte, formen: effekte.filter((d) => d.netz), feste: effekte.filter((d) => d.nr), spaete: effekte.filter((d) => d.nr && d.spaet), versteckt: new Set(), ohneSpaete, lichter: effekte.filter((d) => d.lampe), weiss: lichtFlaeche(false), staub: lichtFlaeche(true),
    huellMat: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), reihe: [...dinge].sort((a, b) => tiefeAn(a.o) - tiefeAn(b.o)), rauschen: new Koerper(szene.kamera.halterung, szene.seed, szene.name), lage, szene, w, h, renderer, scene, himmel, boden, doc, ev, dinge, kamera, schwarz, verdeckt: new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, side: THREE.DoubleSide }), bodenMat: boden.material, ziele: new Map(), gehalten: new Map(),
    sonne: { sonne, richtung: new THREE.Vector3(...zurSonne({ hoehe: steil, richtung })) }, glas: dinge.flatMap((d) => d.glas), teilorte: new Map(), roheObjekte,
    dauer: szene.handlung ?? szene.dauer, stoesse: szene.stoesse ?? [], nach: new Map(dinge.map((d) => [d.id, d])), hoehe }
  // without a value light wind, none indoors (leben.js)
  B.wind = leben.windFeld(szene.wind ?? (drinnen(szene) ? 0 : undefined), szene.seed)
  B.beweger = dinge.filter((d) => d.verfolgt && !d.o.an && !d.o.schwarm && /^(skelett$|person\.|animal\.|vehicle\.)/.test(d.o.form)).map(beweger)
  belebe(); const frei = spieleCode()
  return { ...baueKulissen(), ...(frei.length ? { frei } : {}) }
}
/** What a freely written thing knows about its path: distance travelled in metres and speed, so that wheels roll. */
const umfeld = (d, t) => { if (!d.verfolgt && !d.o.an) return {}; const s = stand(d.id, t); return { weit: s.weit / d.o.groesse, tempo: s.tempo } }
/** Play freely written things once over all frames before any of it is shown. Returns {id, art, text}. */
function spieleCode() {
  const aus = [], { bilder, fps } = B.szene, zeiten = Array.from({ length: Math.min(bilder, 1801) }, (_, i, n = Math.min(bilder, 1801)) => zeitAn(Math.round(i * (bilder - 1) / Math.max(1, n - 1)) / fps))
  for (const d of B.dinge) for (const g of d.o.schwarm ? d.gebaut.teile.map((x) => x.gebaut) : [d.gebaut]) if (g.code) {
    if (d.o.schwarm) { if (g.stelle && !aus.some((x) => x.id === d.id && x.art === 'schwarm')) aus.push({ id: d.id, art: 'schwarm', text: 'in a swarm ("schwarm") every piece stays in its rest pose, stelle(t) only applies to single things' }) }
    else if (zeiten.length > 1) pruefeLauf(g, zeiten, (t) => umfeld(d, t))
    for (const h of g.hinweise) if (!aus.some((x) => x.id === d.id && x.text === h.text)) aus.push({ id: d.id, ...h })
  }
  for (const d of B.dinge) for (const teil of d.leib?.kreuz ?? []) aus.push({ id: d.id, art: 'griff', text: `${teil}_l is right of ${teil}_r, so "${d.id}" crosses the ${teil === 'hand' ? 'arms' : 'legs'}. Left and right are from the person\'s view: facing -z, left is -x; with "blick": 180 left is +x` })
  return aus
}
/** Errors in the author's code go out as scene errors, with file and line, without a stack trace. */
function mitDatei(tu) { try { return tu() } catch (e) { throw /^dinge\//.test(e.message) ? new Error('SZENE ' + e.message.replace(/\n/g, ' ')) : e } }

const INNEN_ORT = /^env\.(\w*Interior|planeCabin|store|office|warehouse|nightclub|restaurant|hospitalRoom|classroom|gym|courtroom|bar|postOffice|supermarket|movieTheater|indoorMall|hotelLobby|hotelRoom|diner|coffeeShop|policeStation|church|schoolHallway|airportTerminal|casino)$/
const drinnen = (szene) => umgebung(szene).innen || Object.values(szene.objekte).some((o) => INNEN_ORT.test(o.form))
/** A path as a table at 60 Hz from -6 s, filled on first request: cloth, leaves and passers-by ask for the same paths hundreds of thousands of times. */
function tabelle(bahn) {
  const zeilen = [], zeile = (i) => zeilen[i] === undefined ? (zeilen[i] = bahn(i / 60 - 6)) : zeilen[i]
  return (t) => { const x = Math.max(0, (t + 6) * 60), i = Math.floor(x), u = x - i, a = zeile(i); if (!a || u < 1e-6) return a; const b = zeile(i + 1); return b && [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u] }
}
/** Whoever drags air along in passing: {id, groesse: [width, height, length], bahn: t → foot point or null} for leben.fahrtwind. */
function beweger(d) {
  const m = MASSE[d.o.form], g = d.o.groesse ?? 1
  const groesse = d.o.form.startsWith('vehicle.') && m ? [m[1] * g, m[0] * g, m[2] * g] : [0.5, d.skelett ? 1.75 : B.hoehe(d.id), 0.35]
  return { id: d.id, groesse, kurs: (t) => stand(d.id, Math.max(0, t)).kurs ?? 0, bahn: tabelle((t) => {
    if (t >= 0) return daIst(d, t) ? stand(d.id, t).ort : null
    const a = stand(d.id, 0).ort, b = stand(d.id, 0.1).ort; return a.map((x, k) => x + (b[k] - x) * t / 0.1) // whoever is already driving at 0 came from somewhere
  }) }
}
/** Air [x, z] at a place: wind and whatever is passing by. ohne: the one asking. */
function luft(ort, t, ohne) {
  const w = leben.windBei(B.wind, ort, t), f = leben.fahrtwind(B.beweger.filter((b) => b.id !== ohne), ort, t)
  return [w[0] + f[0], w[1] + f[1]]
}

/** Air at a fixed place as a function of time. Only those count who ever come closer to it than 5 m. */
function luftBei(ort) {
  const nah = B.beweger.filter((b) => { for (let t = 0; t <= B.dauer; t += 0.1) { const p = b.bahn(t); if (p && Math.hypot(p[0] - ort[0], p[2] - ort[2]) < 5) return true } return false })
  return (t) => { const w = leben.windBei(B.wind, ort, t), f = leben.fahrtwind(nah, ort, t); return [w[0] + f[0], w[1] + f[1]] }
}

/** Vehicle as a model with paint from "farbe" or the colour word in the text, otherwise as the seed rolls it. null without stock. */
function fahrzeug(o, saat, offen) {
  const da = (AUTOS[o.form] ?? []).filter(hatDing); if (!da.length) return null
  const t = deute(o.tags.filter((g) => g.art === 'look').map((g) => g.text).join(' ')), c = o.farbe && new THREE.Color(o.farbe)
  return ding.baueAuto(da[Math.floor(dyn.zufall(saat, 1) * (offen ? 1 : da.length))], { farbe: c ? [c.r, c.g, c.b] : t.farbwort && !o.schwarm ? t.farbe : undefined, wurf: dyn.zufall(saat, 2), offen })
}
/** Shape from the building kit or a finished model "ding.<name>". What hangs from the ceiling stands like every other shape with its bottom edge at zero. */
function forme(id, o, saat) {
  if (istTier(id)) return baueTier(id, { saat, text: o?.tags.map((g) => g.text).join(' '), farbe: o?.farbe && new THREE.Color(o.farbe).toArray() })
  if (id.startsWith('code.')) return { ...baueCode(CODE[id.slice(5)], { saat, werte: o?.werte }), code: true }
  if (!id.startsWith('ding.')) return buildAsset(id)
  const g = ding.baueDing(id.slice(5)); if (DINGE[id.slice(5)].platz === 'decke') for (const m of g.group.children) m.position.y += MASSE[id][0]
  return g
}

// ---------- Sets (kulisse.js) ----------

const EINHEIT = {}
/** Basic shape as triangles in size 1; the ring has its own dimensions per diameter and thickness. */
function grundform([art, , , , w, , d]) {
  const key = art === 'r' ? `r ${w} ${d}` : art
  return EINHEIT[key] ??= ((g) => g.index ? g.toNonIndexed() : g)(art === 'q' ? new THREE.BoxGeometry(1, 1, 1) : art === 'z' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 12) : art === 'k' ? new THREE.ConeGeometry(0.5, 1, 12) : art === 'e' ? new THREE.CylinderGeometry(0.5, 0.34, 1, 14)
    : art === 'o' ? new THREE.IcosahedronGeometry(0.5, 1) : new THREE.TorusGeometry(Math.max(0.001, (w - d) / 2), d / 2, 6, 20))
}
/** All parts in few meshes: one for the basic shapes, one per material of the models. Every vertex knows its part. */
function kulissenNetz(teile, saat) {
  const alle = teile.flatMap((t, i) => t.formen.map((f) => [f, i])), istDing = ([f]) => f[0] === 'd' && hatDing(f[10]), modelle = alle.filter(istDing), formen = alle.filter((x) => !istDing(x)), n = formen.reduce((s, [f]) => s + grundform(f).attributes.position.count, 0)
  const ort = new Float32Array(3 * n), normal = new Float32Array(3 * n), farbe = new Float32Array(3 * n), teil = new Uint16Array(n)
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3()
  let j = 0
  const stuecke = [] // [first vertex, count, part, shape] for rohfarbe.js
  for (const [f, i] of formen) {
    const [art, x, y, z, w, h, d, rx, ry, rz] = f, g = grundform(f), P = g.attributes.position, N = g.attributes.normal
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), art === 'r' ? s.set(1, 1, 1) : s.set(w, h, d)); nm.getNormalMatrix(m)
    // grey slightly scattered, otherwise part and wall merge in the clay
    const grau = teile[i].grau ?? 0.3 + 0.45 * dyn.zufall(saat, i)
    stuecke.push([j, P.count, i, f])
    for (let k = 0; k < P.count; k++, j++) {
      v.fromBufferAttribute(P, k).applyMatrix4(m).toArray(ort, 3 * j); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize().toArray(normal, 3 * j)
      farbe.fill(grau, 3 * j, 3 * j + 3); teil[j] = i
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(ort, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); geo.setAttribute('color', new THREE.BufferAttribute(farbe, 3))
  const netz = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  netz.castShadow = teile[0]?.name !== 'zimmerdecke'; netz.receiveShadow = true // ceilings let the room light through
  netz.userData.teil = teil; netz.userData.formen = stuecke
  const halb = new THREE.Matrix4().makeRotationY(Math.PI) // sets face +z, things face -z
  return [...(n ? [netz] : []), ...ding.dingeNetz(modelle.map(([[, x, y, z, w, h, d, rx, ry, rz, name], i]) => {
    const [b, hoch, tief] = DINGE[name].mass, matrix = new THREE.Matrix4().compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(w / b, h / hoch, d / tief)).multiply(halb).multiply(new THREE.Matrix4().setPosition(ding.mitte(name).negate()))
    const hell = 0.82 + 0.3 * dyn.zufall(saat, i), warm = 0.05 * (dyn.zufall(saat, i + 5e5) - 0.5)
    return { name, matrix, teil: i, ton: [hell * (1 + warm), hell, hell * (1 - warm)] }
  })).children]
}

/** What figures, things and camera need over the whole shot: occupied boxes, sight lines, camera positions (world). */
function freiraum() {
  const sz = B.szene, kaestenAlle = new Map(), strahlen = [], kamera = [], n = Math.min(120, Math.ceil(sz.dauer / 0.15) + 1)
  const merke = (b, luft) => { if (b.isEmpty() || b.max.y < 0.25) return; b.expandByVector(new THREE.Vector3(luft, 0, luft)); kaestenAlle.set([...b.min.toArray(), ...b.max.toArray()].map((x) => Math.round(x * 20)).join(), b) }
  for (let i = 0; i < n; i++) {
    stelle(sz.dauer * i / Math.max(1, n - 1), true)
    const k = B.kamera, ziele = []
    kamera.push(k.position.clone())
    for (const d of B.dinge) {
      if (d.o.kulisse || !d.wurzel.visible) continue
      if (d.o.schwarm) { if (d.o.schwarm.art === 'gruppe' || LEBEN.has(d.o.schwarm.art)) for (const t of d.gebaut.teile) merke(new THREE.Box3().setFromObject(t.huelle), 0.15); continue }
      if (d.o.form.startsWith('env.')) { if (!i) for (const x of kaesten(d)) merke(x.welt, 0); continue }
      const b = kaesten(d).reduce((a, x) => a.union(x.welt), new THREE.Box3())
      if (b.isEmpty()) continue
      if (d.o.form !== 'prim.wall' && (d.skelett || d.o.form.startsWith('person.') || d.o.tags.length || d.o.genau === 'exakt')) {
        const c = b.getCenter(new THREE.Vector3()), g = b.getSize(new THREE.Vector3()), p = c.clone().project(k)
        if (p.z < 1 && Math.abs(p.x) < 1.3 && Math.abs(p.y) < 1.3) {
          const quer = new THREE.Vector3(1, 0, 0).applyQuaternion(k.quaternion), halb = 0.4 * (Math.abs(quer.x) * g.x + Math.abs(quer.y) * g.y + Math.abs(quer.z) * g.z) // as wide as the camera sees it: a bus from behind is not a bus from the side
          quer.multiplyScalar(halb)
          const wer = d.skelett || d.o.form.startsWith('person.') || d.o.genau === 'exakt' || d.o.tags.some((g) => g.muss) ? d.id : false
          for (const z of [c, c.clone().setY(b.max.y - 0.1), c.clone().add(quer), c.clone().sub(quer), ...(g.y > 0.6 ? [c.clone().setY(b.min.y + 0.3)] : [])]) ziele.push([z, wer])
        }
      }
      merke(b, d.verfolgt ? 0.15 : 0.01)
    }
    // without a figure in frame, the view axis counts up to just before the target
    const s = sz.kamera.schluessel.findLast((s) => s.t <= zeitAn(sz.dauer * i / Math.max(1, n - 1)) + 1e-6) ?? sz.kamera.schluessel[0]
    if (!ziele.length && Array.isArray(s?.ziel)) { const z = new THREE.Vector3(...s.ziel), l = z.distanceTo(k.position); if (l > 0.8) ziele.push([k.position.clone().lerp(z, (l - 0.6) / l), 'blick']) }
    for (const [z, wer] of ziele) strahlen.push([k.position.clone(), z, wer])
  }
  return { kaesten: [...kaestenAlle.values()], strahlen, kamera }
}

function baueKulissen() {
  const wer = B.dinge.filter((d) => d.o.kulisse), bericht = {}
  if (!wer.length) return { kulissen: bericht }
  const platz = freiraum(), steht = [] // parts of other sets already placed (world)
  for (const d of wer) {
    const saat = kul.kulissenSaat(B.szene.seed, d.id, d.o), teile = kul.baue(d.o, saat)
    d.wurzel.updateMatrixWorld(true)
    const welt = d.wurzel.matrixWorld, hinein = welt.clone().invert(), lokal = (p) => p.clone().applyMatrix4(hinein).toArray(), alsKasten = (b) => ({ min: b.min.toArray(), max: b.max.toArray() })
    const weg = kul.raeume(teile, { kaesten: platz.kaesten.map((b) => alsKasten(b.clone().applyMatrix4(hinein))), strahlen: platz.strahlen.map(([a, b, wer]) => [lokal(a), lokal(b), wer]), kamera: platz.kamera.map(lokal) })
    const andere = steht.map((b) => alsKasten(b.clone().applyMatrix4(hinein)))
    teile.forEach((t, i) => { weg[i] ??= (t.auf !== null && weg[t.auf]) || (t.box.max[1] >= 0.2 && !t.wandstueck && !t.oeffnung && !['quer', 'decke'].includes(d.o.kulisse) && andere.some((b) => kul.schneidet(t.box, b, 0.03)) ? 'kulisse' : null) })
    const da = teile.filter((_, i) => !weg[i])
    const zaehle = {}; for (const w of weg) if (w) zaehle[w] = (zaehle[w] ?? 0) + 1
    bericht[d.id] = { teile: teile.length, weg: zaehle }; const w = teile.findIndex((t) => t.wandstueck && t.name !== 'zimmerdecke'); if (w >= 0 && /kamera|sicht/.test(weg[w])) bericht[d.id].haus = weg[w] // the whole wall is missing
    d.teile = da.map((t) => ({ en: t.en, welt: new THREE.Box3(new THREE.Vector3(...t.box.min), new THREE.Vector3(...t.box.max)).applyMatrix4(welt) }))
    steht.push(...d.teile.map((t) => t.welt))
    if (!da.length) continue
    const netze = [...kulissenNetz(da, saat), tuchNetz(da, saat)].filter(Boolean)
    for (const netz of netze) { d.gebaut.group.add(netz); d.meshes.push(netz); d.normal.push(netz.material) }
    d.regt = regsam(netze, d.wurzel, luftBei) // laundry, leaves, hanging lamps
    d.umriss = d.teile.reduce((b, t) => b.union(t.welt), new THREE.Box3()).expandByScalar(0.5)
    d.wurzel.updateMatrixWorld(true)
  }
  return { kulissen: bericht }
}

/** Pixels per part of every set, with occlusion: every part gets its own colour for one pass. */
function kulissenSicht(w, h) {
  const wer = B.dinge.filter((d) => d.teile?.length), aus = new Map()
  if (!wer.length) return aus
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), vorher = []
  let ab = 1
  for (const d of wer) {
    for (const netz of d.meshes) {
      const teil = netz.userData.teil
      if (!netz.userData.ids || netz.userData.ab !== ab) {
        const f = new Float32Array(3 * teil.length)
        teil.forEach((t, j) => { const n = ab + t; f[3 * j] = (n % 256) / 255; f[3 * j + 1] = (n >> 8) / 255 })
        Object.assign(netz.userData, { ids: new THREE.BufferAttribute(f, 3), ab })
      }
      vorher.push([netz, netz.geometry.attributes.color]); netz.geometry.setAttribute('color', netz.userData.ids)
    }
    ab += d.teile.length
  }
  B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.boden.material = B.schwarz
  const roh = ohneFeste(() => mitFlaechen((d) => d.teile?.length ? mat : B.schwarz, () => B.schwarz, () => lies(w, h)))
  B.boden.material = B.bodenMat; B.scene.background = B.himmel
  for (const [netz, farbe] of vorher) netz.geometry.setAttribute('color', farbe)
  const zahl = new Int32Array(ab)
  for (let i = 0; i < roh.length; i += 4) { const n = roh[i] + 256 * roh[i + 1]; if (n < ab) zahl[n]++ }
  ab = 1
  for (const d of wer) { aus.set(d, zahl.slice(ab, ab + d.teile.length)); ab += d.teile.length }
  return aus
}
/** Visible parts of a set for "kahl": distance and whether the frame edge cuts them. */
function sichtbareTeile(d, punkte) {
  const v = new THREE.Vector3()
  return d.teile.flatMap(({ welt }, i) => {
    if (!(punkte?.[i] >= 3)) return []
    let an = false
    for (let e = 0; e < 8 && !an; e++) { v.set(e & 1 ? welt.max.x : welt.min.x, e & 2 ? welt.max.y : welt.min.y, e & 4 ? welt.max.z : welt.min.z).project(B.kamera); an = Math.abs(v.x) > 1 || Math.abs(v.y) > 1 }
    return [{ fern: welt.distanceToPoint(B.kamera.position), an }]
  })
}

/** Tip and roll around the own centre, then raised so that the lowest point stays at the height of "ort": this way a bottle lies, and a car rolls over the ground.
 *  In the hand it turns around the grip. */
function stelleNeige(d, t) {
  if (!d.o.neige) return
  const [kippen, rollen, x, y, z, blick] = dyn.neigung(d.o.neige, t), g = d.skal.scale.set(...[x, y, z].map((q) => Math.max(q, 0.001))), q = d.neige.quaternion.setFromEuler(new THREE.Euler(-kippen * RAD, blick * RAD, -rollen * RAD, 'YXZ'))
  if (d.o.teil) return
  const { mitte, halb, punkte } = d.form, c = new THREE.Vector3(...mitte).multiply(g), p = c.clone().applyQuaternion(q), v = new THREE.Vector3(); let tief = Infinity
  for (const e of punkte) tief = Math.min(tief, v.fromArray(e).multiply(g).applyQuaternion(q).y)
  d.neige.position.set(c.x - p.x, (mitte[1] - halb[1]) * g.y - tief - p.y, c.z - p.z)
}
const heisst = (form) => form.startsWith('ding.') ? DINGE[form.slice(5)].en[0] : form.startsWith('code.') ? form.slice(5) : form, STAB = /sword|baseballBat|umbrella|torch|squirtGun/
/** What hangs by the grip or the rim instead of standing on the hand. A basic shape is what its text says. */
const haengtAn = (o) => /briefcase|suitcase|lantern|shoppingCart|chandelier|bucket|\bbasket\b|toolbox|(?<!cement )\bbag\b|backpack|jerrycan/.test(o.form.startsWith('prim.') ? o.tags.filter((g) => g.art === 'look').map((g) => g.text).join(' ').toLowerCase() : heisst(o.form))
/** The handle: centre of the top 1.5 cm in the thing's space and its length across. rand: a basket without a handle is held by the rim. */
function henkel(d) {
  return d.henkel ??= (() => {
    const b = new THREE.Box3(), v = new THREE.Vector3(), { max } = d.kasten, hin = d.wurzel.matrixWorld.clone().invert(), k = d.o.groesse
    for (const m of d.meshes) if (!m.userData.zusatz && !m.isInstancedMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(hin).y > max.y - 0.015 * k) b.expandByPoint(v) }
    const m = b.getCenter(new THREE.Vector3()), g = b.getSize(new THREE.Vector3()), rand = Math.min(g.x, g.z) > 0.12 * k && /basket/.test(heisst(d.o.form)); return { x: m.x, z: m.z, quer: g.x > 0.06 * k && g.x > 1.5 * g.z, rand }
  })()
}
/** Without "ort" on the body part: the hand grasps stems and cups at the bottom, suitcases, buckets and bags hang by the grip, the hat sits on top, the backpack lies against the back. */
function griff(d) {
  const { min, max } = d.kasten, hoch = max.y - min.y
  if (d.gebaut?.radius && /^hand/.test(d.o.teil)) return [(d.o.teil === 'hand_l' ? -0.86 : 0.86) * d.gebaut.radius, 0, 0] // by the brim
  if (d.o.teil === 'kopf') return [0, 0.075 - min.y, 0]
  if (d.o.teil === 'ruecken') return [0, -(min.y + max.y) / 2, -min.z]
  if (d.o.teil === 'rumpf') return [0, 0, 0]
  if (haengtAn(d.o) && /^hand/.test(d.o.teil)) { // a grip lies in the fist and runs in the walking direction, otherwise the suitcase would hit the leg
    const h = henkel(d); if (h.rand) return [(d.o.teil === 'hand_l' ? -0.93 : 0.93) * max.x, 0.02 - max.y, 0]
    if (h.quer && !d.o.blickGesetzt) d.o.blick = 90
    return new THREE.Vector3(-h.x, 0.02 - max.y, -h.z).applyAxisAngle(HOCH, d.o.blick * RAD).toArray()
  }
  return haengtAn(d.o) || d.o.physik?.art === 'pendel' ? [0, 0.02 - max.y, 0] : [0, -min.y - Math.min(hoch / 2, 0.12), 0]
}
/** At the grip of a freely written thing: buckets, bags and swinging things hang below it, everything else stands on it. */
const amGriff = (d) => [0, haengtAn(d.o) || d.o.physik?.art === 'pendel' ? 0.02 - d.kasten.max.y : -d.kasten.min.y - (d.o.pose === 'sit' && MASSE[d.o.form] ? 0.26 * MASSE[d.o.form][0] * ([d.o.groesse].flat()[1] ?? d.o.groesse ?? 1) : 0), 0] // whoever sits, sits with the buttocks on the grip, same measure as with "auf"

/** "auf": find the surface below the point, so nobody has to guess table heights. */
function stelleAuf(szene, dinge) {
  const fertig = new Set(), strahl = new THREE.Raycaster(), runter = new THREE.Vector3(0, -1, 0), von = new THREE.Vector3()
  const setze = (id) => {
    if (fertig.has(id)) return; fertig.add(id)
    const o = szene.objekte[id], d = dinge.find((x) => x.id === id)
    if (o.auf) {
      setze(o.auf)
      const u = dinge.find((x) => x.id === o.auf)
      const hoch = ([x, y, z]) => {
        von.set(x, 500, z); strahl.set(von, runter)
        const h = strahl.intersectObjects(u.meshes.filter((m) => !m.userData.zusatz), false)[0]
        if (!h) throw new Error(`SZENE objekte.${id}.auf: at x=${x}, z=${z} there is no "${o.auf}" underneath`)
        return [x, h.point.y + 0.001 - Math.min(0, d.grund) + y, z]
      }
      o.weg.forEach((w) => { w.ort = hoch(w.ort); if (w.ueber) w.ueber = w.ueber.map(hoch) }); o.ort = o.weg[0]?.ort ?? hoch(o.ort)
    }
    d.wurzel.position.fromArray(o.ort); d.wurzel.rotation.y = o.blick * Math.PI / 180
    if (o.an) { // position relative to the carrier
      setze(o.an)
      const u = dinge.find((x) => x.id === o.an).wurzel
      d.wurzel.position.applyAxisAngle(HOCH, u.rotation.y).add(u.position); d.wurzel.rotation.y += u.rotation.y
    }
    d.wurzel.updateMatrixWorld(true)
  }
  dinge.forEach((d) => setze(d.id))
}

const frei = (d, t) => d.spur && t >= d.start // physics has taken over
/** Is the object on stage at action time t ("von", "bis")? Attached things go with their carrier. */
const daIst = (d, t) => t >= (d.o.von ?? -1) - 1e-6 && t < (d.o.bis ?? Infinity) - 1e-6 && (!haengt(d, t) || daIst(B.nach.get(d.o.an), t))
const haengt = (d, t) => d.o.an && !(d.o.weg.length && t >= d.o.weg[0].t) && !frei(d, t)
/** Target point of an object. Attached things are where stelle() put them, not where the core assumes them. */
function sichtbar(id, t) {
  if (id.includes('.')) return new THREE.Vector3(...teilOrt(id, t))
  const p = new THREE.Vector3().copy(B.lage(id, t)), d = B.dinge.find((x) => x.id === id)
  if (!haengt(d, t)) return p
  const kern = B.ev.evaluate(t).entities.find((e) => e.entityId === id).position
  return p.sub(new THREE.Vector3(kern.x, kern.y, kern.z)).add(d.wurzel.position)
}

/** Places on the posed body: feet, hands, head, hips, torso. */
function glieder(d, t) {
  const aus = {}, v = new THREE.Vector3(), setze = (k, p) => { if (p) aus[k] = p.toArray() }
  if (d.o.schwarm) return aus
  if (d.leib?.haltung) return lb.glieder(d.leib)
  d.wurzel.updateWorldMatrix(true, true)
  if (d.gebaut?.code) { for (const k of Object.keys(GRIFFE[d.o.form])) setze(k, d.gebaut.teile[k].getWorldPosition(v)); return aus }
  if (d.skelett) {
    const b = d.gebaut, n = B.bewegungen[d.id].namen
    for (const [k, r] of Object.entries({ fussL: /^left_?(toebase|toe|foot|ball)$/i, fussR: /^right_?(toebase|toe|foot|ball)$/i, handL: /^left_?(hand|wrist)$/i, handR: /^right_?(hand|wrist)$/i, kopf: /^head$/i, huefte: /^(hips|pelvis|root)$/i })) { const i = n.findIndex((x) => r.test(x)); if (i >= 0) setze(k, b.gelenk(t, i, v).applyMatrix4(d.wurzel.matrixWorld)) }
    return aus
  }
  if (!d.koerper) return aus
  d.meshes.filter((m) => m.geometry.type === 'BoxGeometry').slice(1).forEach((m, i) => setze(i ? 'fussR' : 'fussL', m.getWorldPosition(v)))
  for (const [k, q] of [['kopf', 'kopf'], ['handL', 'hand_l'], ['handR', 'hand_r'], ['rumpf', 'rumpf']]) { const { knoten, mitte } = d.koerper.teile[q]; setze(k, knoten.localToWorld(v.copy(mitte))) }
  setze('huefte', d.meshes[0].getWorldPosition(v))
  return aus
}
/** Body part as camera target, smoothed over half a second: otherwise the image shakes with every step. */
function teilOrt(name, t, fein) {
  if (!B.teilorte.has(name)) {
    const [id, teil] = name.split('.'), d = B.nach.get(id), n = Math.ceil(B.dauer * 24) + 1, roh = Array.from({ length: n }, (_, i) => {
      const q = Math.min(i / 24, B.dauer); stelleNur(d, q)
      const g = glieder(d, q), mitte = g.fussL && g.fussR && g.fussL.map((x, k) => (x + g.fussR[k]) / 2)
      const p = teil === 'gesicht' ? g.kopf : teil === 'hand' ? g.handR ?? g.handL : teil === 'fuss' ? mitte : teil === 'rumpf' ? g.rumpf ?? g.huefte?.map((x, k) => k === 1 ? x + 0.35 : x) : g[teil]
      if (!p) throw new Error(`SZENE kamera: "${name}" does not exist on this motion`)
      return p
    })
    B.teilorte.set(name + '!', roh); B.teilorte.set(name, roh.map((_, i) => { let s = [0, 0, 0], g = 0; for (let k = -6; k <= 6; k++) { const p = roh[Math.min(Math.max(i + k, 0), n - 1)], w = 7 - Math.abs(k); s = s.map((x, j) => x + w * p[j]); g += w } return s.map((x) => x / g) }))
  }
  return dyn.lies(B.teilorte.get(fein ? name + '!' : name), t * 24)
}

/** Camera view: blend target points, not angles. Otherwise the subject slips away between two keys. */
function blick(t, ort) {
  const ks = B.szene.kamera.schluessel
  if (B.szene.kamera.folgt) return null
  const punkt = (s) => Array.isArray(s.ziel) ? new THREE.Vector3(...s.ziel) : sichtbar(s.ziel, t)
  let i = ks.findLastIndex((s) => t >= s.t); if (i < 0) i = 0
  const glatt = B.szene.kamera.glatt, p = glatt ? new THREE.Vector3(...dyn.bahn(ks, ks.map((s) => punkt(s).toArray()), t)) : punkt(ks[i]), n = ks[i + 1], fein = !glatt && zwischen(ks, (s) => punkt(s).toArray(), t)
  if (fein) p.set(...fein)
  else if (!glatt && n && t > ks[i].t) {
    const ab = Math.min(ks[i].t + ks[i].halten, Math.max(ks[i].t, n.t - 0.1)), u = Math.min(1, Math.max(0, (t - ab) / Math.max(n.t - ab, 1e-3)))
    p.lerp(punkt(n), easedProgress(u, i === 0 ? 0.3 : 0, i + 1 === ks.length - 1 ? 0.3 : 0))
  }
  const r = schwankt(t), dx = p.x - ort.x + r.dx, dy = p.y - ort.y + r.dy, dz = p.z - ort.z + r.dz
  return { pan: Math.atan2(-dx, -dz) + r.dpan, tilt: Math.atan2(dy, Math.max(Math.hypot(dx, dz), 1e-4)) + r.dtilt }
}

/** Direction averaged over a short window, so corners in the path do not become jumps. */
function kurs(id, t) {
  const { kurse } = B.szene.objekte[id]
  return kurse ? dyn.drehung(kurse, t) : B.ev.evaluate(t).entities.find((e) => e.entityId === id).heading
}

/** Walking direction of a skeleton. If it stands, the nearest real movement counts, not the swaying of the hips. */
function kursSkelett(d, t, steht = d.o.blick * Math.PI / 180) {
  const ende = B.dauer, ort = (q) => B.ev.evaluate(Math.min(Math.max(q, 0), ende)).entities.find((e) => e.entityId === d.id).position
  for (let ab = 0; ab <= ende; ab += 0.1) for (const q of [t - ab, t + ab]) {
    if (q < 0 || q > ende) continue
    const a = ort(q - 0.25), b = ort(q + 0.25)
    if (Math.hypot(b.x - a.x, b.z - a.z) > 0.1) return Math.atan2(b.x - a.x, b.z - a.z)
  }
  return steht
}

// ---------- Dynamics (dynamik.js) ----------

const RAD = Math.PI / 180
const zeitAn = (film) => B.szene.zeitkurve ? dyn.handlungszeit(B.szene.zeitkurve, film) : film
const summe = (a, b) => { for (const [k, w] of Object.entries(b)) a[k] = (a[k] ?? 0) + w; return a }
const quat = (q) => new THREE.Quaternion(...q)

/** Joints of a person.* shape, in fixed order as in the building kit. */
function knoten(gebaut) {
  const wurzel = gebaut.group.children[0], becken = wurzel.children[0], [, rumpf, hl, hr] = becken.children, [brust, kopf, sl, sr] = rumpf.children, [el, er] = [sl.children[1], sr.children[1]]
  const hand = (e) => ({ knoten: e, mitte: new THREE.Vector3(0, 2 * e.children[0].position.y, 0) })
  return { wurzel, bein: becken.position.y, alle: [wurzel, rumpf, kopf, sl, sr, el, er, hl, hr, hl.children[1], hr.children[1]],
    teile: { kopf: { knoten: kopf, mitte: kopf.children[1].position }, rumpf: { knoten: rumpf, mitte: brust.position }, ruecken: { knoten: rumpf, mitte: new THREE.Vector3(0, 1.1 * brust.position.y, brust.geometry.parameters.radius) }, hand_l: hand(el), hand_r: hand(er) } }
}
/** "schwarm" kinds from leben.js; the rest is in dynamik.js. */
const LEBEN = new Set(['verkehr', 'passanten', 'scheu'])
function baueSchwarm(id, o, seed, dauer) {
  const mengen = LEBEN.has(o.schwarm.art) ? leben.lebenTeile(id, o, seed, { dauer }) : dyn.schwarmTeile(id, o, seed) // obstacles and paths only arrive in bevoelkere()
  const klein = kleinzeug(o)?.filter(([n]) => hatDing(n)), group = new THREE.Group(), teile = mengen.map((teil, i) => {
    const [name, mass] = klein?.[i % klein.length] ?? [], gebaut = name ? forme('ding.' + name) : fahrzeug(o, dyn.saat(seed, id + '/' + i)) ?? forme(o.form, o, dyn.saat(seed, id + '/' + i)), huelle = new THREE.Group(); huelle.add(gebaut.group); huelle.rotation.order = 'YXZ'; group.add(huelle)
    const mensch = o.form.startsWith('person.'); let kopfNetz = null
    if (mensch) gebaut.group.traverse((m) => { if (m.geometry?.type === 'SphereGeometry') kopfNetz ??= m })
    return { teil, gebaut, huelle, kopfNetz, koerper: mensch ? knoten(gebaut) : null, klein: mass && mass * (0.8 + 0.4 * teil.z(9)) }
  })
  return { group, teile }
}

/** Speed from the path around t. The core reports 0 at every waypoint, and a dense path has one at every frame. */
function eile(id, t) {
  const weit = (q) => B.ev.evaluate(q).entities.find((x) => x.entityId === id).distanceTravelled, a = Math.max(t - 0.02, 0), b = Math.min(t + 0.02, B.dauer)
  return (weit(b) - weit(a)) / Math.max(b - a, 1e-6)
}
/** Speed of an animal. Exactly on a waypoint Blockout reports 0, and a soft path has one at every frame: the bird would stand in the air, the dog would slide. */
const schnell = (d, e, t) => d.verfolgt && istTier(d.o.form) ? eile(d.id, t) : e.speed
/** In the air a bird flaps its wings even when slow, on the fence it sits. */
const fliegend = (d, e, t) => { const v = schnell(d, e, t); return { fliegt: v > 1.5 || (v > 0.05 && e.position.y > 0.5) } }
/** State of an object at action time, without moving the stage. Body parts only roughly. */
const UNGEFAEHR = { kopf: [0, 1.6, 0], rumpf: [0, 1.15, 0], ruecken: [0, 1.2, 0.18], hand_l: [-0.22, 1, -0.3], hand_r: [0.22, 1, -0.3] }
function stand(id, t) {
  t = Math.min(Math.max(t, 0), B.dauer)
  const d = B.nach.get(id), e = B.ev.evaluate(t).entities.find((x) => x.entityId === id)
  if (d.o.scheu && d.gebaut.teile.length === 1) { const l = leben.lebenLage(d.gebaut.teile[0].teil, t); return { ort: l.ort, kurs: l.kurs, weit: l.weit, tempo: l.tempo, gang: l.gang } } // one looks after an animal
  if (haengt(d, t)) {
    const u = stand(d.o.an, t), c = Math.cos(u.kurs), s = Math.sin(u.kurs), [x, y, z] = d.o.teil ? d.an.map((q, i) => q + (GRIFFE[B.szene.objekte[d.o.an].form]?.[d.o.teil] ?? UNGEFAEHR[d.o.teil])[i] * B.szene.objekte[d.o.an].groesse) : d.an
    return { ...u, ort: [u.ort[0] + x * c + z * s, u.ort[1] + y, u.ort[2] - x * s + z * c], kurs: u.kurs + d.o.blick * RAD }
  }
  return { ort: [e.position.x, e.position.y, e.position.z], kurs: d.skelett ? drehungSkelett(d, t) : d.verfolgt ? kurs(id, t) : e.heading, weit: e.distanceTravelled, get tempo() { return d.verfolgt ? eile(id, t) : e.speed }, gang: e.gait } // only on request: the speed needs two more points in time
}
/** Point someone looks or aims at: the head for people, otherwise the centre. */
function zielPunkt(z, t) {
  if (Array.isArray(z)) return z
  if (z === 'kamera' && !B.nach.has(z)) { const p = kameraLage(B.ev.evaluate(t), t).position; return [p.x, p.y, p.z] }
  if (z.includes('.')) { const [id, teil] = z.split('.'), u = B.nach.get(id); stelleNur(u, t); return koerperteil(u, teil, t).ort.toArray() } // grip of an own thing: "kran.haken"
  const { form, pose } = B.szene.objekte[z], [x, y, w] = stand(z, t).ort, mensch = form === 'skelett' || form.startsWith('person.')
  return [x, y + B.hoehe(z) * (mensch ? (pose === 'sit' ? 0.7 : 0.93) : 0.6), w]
}

/** Core with the physics paths. Remembers points in time, because tables and rotations ask it often. */
function mitSpuren(ev) {
  const merk = new Map()
  return { lineCrossings: () => ev.lineCrossings(), vergiss: () => merk.clear(), evaluate(t) {
    let s = merk.get(t); if (s) return s
    s = ev.evaluate(t)
    for (const e of s.entities) { const d = B.nach.get(e.entityId); if (frei(d, t)) { const { m } = dyn.koerperLage(d.spur, t); Object.assign(e, { position: { x: m[0], y: m[1] - B.hoehe(d.id) * 0.6, z: m[2] }, speed: 0 }) } }
    if (merk.size > 5000) merk.clear()
    merk.set(t, s); return s
  } }
}

/** After setup: compute tables for physics, pendulum, gazes and camera. */
function belebe() {
  const sz = B.szene, { dinge } = B
  B.ev = mitSpuren(B.ev)
  B.lage = (id, t) => { // a shy animal runs away, the path is in leben.js, not in the core
    const flieht = B.szene.objekte[id].scheu !== undefined && B.nach.get(id).gebaut.teile.length === 1
    const p = flieht ? new THREE.Vector3(...stand(id, t).ort) : B.ev.evaluate(t).entities.find((e) => e.entityId === id).position
    return { x: p.x, y: p.y + B.hoehe(id) * 0.6, z: p.z }
  }
  for (const d of dinge) {
    const { o } = d, mensch = o.form.startsWith('person.') && !o.schwarm
    d.saat = dyn.saat(sz.seed, d.id); if (mensch) d.koerper = knoten(d.gebaut)
    d.lebt = !d.skelett && !o.schwarm && !o.kulisse && (mensch || o.leben > 0)
  }
  for (const d of dinge) if (/^hand/.test(d.o.teil)) { // whoever holds something raises the forearm; with a suitcase it hangs
    const u = B.nach.get(d.o.an), seite = d.o.teil === 'hand_l' ? 'L' : 'R', eigen = [u.o.gelenke, ...(u.o.marken ?? u.o.weg).map((w) => w.gelenke)].some((g) => g && Object.keys(g).some((k) => k === 'elbow' + seite || k.startsWith('shoulder' + seite)))
    if (u.koerper && !eigen) (u.haelt ??= []).push({ d, seite, haengt: haengtAn(d.o) || d.o.physik?.art === 'pendel' })
  }
  rechnePhysik()
  for (const d of dinge) if (d.o.physik?.art === 'pendel') {
    const p = { laenge: 0.5, ...d.o.physik }, bei = (t) => { t = Math.min(Math.max(t, 0), B.dauer); if (!d.o.teil) return stand(d.id, t).ort; stelleNur(d, t); return d.wurzel.position.toArray() }
    const tab = dyn.pendel(p, (t) => { const [x, y, z] = bei(t); return [x, y + p.laenge, z] }, B.stoesse, B.dauer)
    d.pendel = { tab, laenge: p.laenge }
  }
  for (const d of dinge) if (d.o.schaut && !d.o.schwarm) {
    const soll = (t) => blickWinkel(d.o.schaut, stand(d.id, t), B.hoehe(d.id) * (d.o.pose === 'sit' ? 0.7 : 0.93), t)
    const kopf = dyn.folge((t) => { const [k, , n] = soll(t); return [k, n] }, B.dauer, 11, 0), rumpf = dyn.folge((t) => [soll(t)[1]], B.dauer, 6, 0) // head first, torso later
    d.blick = (t) => [kopf(t)[0], rumpf(t)[0], kopf(t)[1]]
  }
  if (bereit()) for (const d of dinge) if (mensch(d.o) && !d.o.schwarm && (!B.bewegungen[d.id] || lb.vollstaendig(B.bewegungen[d.id]))) verkoerpere(d)
  if (bereit()) for (const d of dinge) if (d.o.an && d.o.teil && d.o.von !== undefined) { const y = zwilling(d, d.o.von, 'bis'); if (y && !y.o.physik) { stelleNur(y, d.o.von - 1e-3); d.vorher = { ort: y.wurzel.position.clone(), dreh: y.wurzel.quaternion.clone() } } }
  if (sz.fahrt) { // moves toward hands and heads: only now is it fixed where they are
    const { liste, ...mehr } = sz.fahrt, amKoerper = koerperOrte(B.bewegungen)
    sz.kamera.schluessel = fahrtSchluessel(liste, { ...mehr, objekte: B.roheObjekte }, [], (id, t, teil, fein) => teil ? teilOrt(`${id}.${teil}`, t, fein) : amKoerper(id, t)).map((k) => ({ halten: 0, ...k }))
    B.doc.shot.camera.marks = kameraMarken(sz, B.lage); B.ev = mitSpuren(new ShotEvaluator(B.doc.scene, B.doc.shot))
  }
  for (const k of sz.kamera.schluessel) if (typeof k.ziel === 'string' && k.ziel.includes('.')) teilOrt(k.ziel, 0) // in advance, because it moves the figure
  bevoelkere()
  if (sz.kamera.schluessel.some((k) => typeof k.ziel === 'string' && sz.objekte[k.ziel]?.scheu !== undefined)) { // only now is it fixed where the animal runs
    B.doc.shot.camera.marks = kameraMarken(sz, B.lage); B.ev = mitSpuren(new ShotEvaluator(B.doc.scene, B.doc.shot))
  }
  if (bereit()) for (const d of dinge) if (d.o.schwarm && d.o.form.startsWith('person.')) besetzeMenge(d)
  if (sz.pfuetzen || sz.dampf) baueWetter()
  B.biegsam = biegsame()
  const f = sz.kamera.folgt
  if (f && sz.leben > 0) B.folge = dyn.folge((t) => { const p = stand(f, t).ort; return [p[0], p[1] + B.hoehe(f) * 0.8, p[2]] }, B.dauer, 7) // like a person at the camera: overshoots briefly on a sudden stop
}
/** Real bodies for people in the background: those nearest to the camera, the rest stays a mannequin and is small in frame anyway. */
const STATISTEN = 18
function besetzeMenge(d) {
  const { o } = d, teile = d.gebaut.teile.filter((k) => k.koerper && !k.weg), fern = new Map(teile.map((k) => [k, Infinity]))
  for (const x of [0, 0.25, 0.5, 0.75, 1]) { const t = x * B.dauer; stelleSchwarm(d, t); const c = kameraLage(B.ev.evaluate(t), t).position; for (const k of teile) { const p = k.huelle.getWorldPosition(new THREE.Vector3()); fern.set(k, Math.min(fern.get(k), Math.hypot(p.x - c.x, p.z - c.z))) } }
  let nah = [...teile].sort((a, b) => fern.get(a) - fern.get(b)).slice(0, STATISTEN); const look = o.tags.map((g) => g.text).join(' '), nur = /\b(women|girls)\b/.test(look) ? 'woman' : /\b(men|boys)\b/.test(look) ? 'man' : null, h = assetSpec(o.form).height, weg = new Set()
  const gesehen = new Set(); for (let i = 0; i <= Math.ceil(B.szene.dauer * 12) && gesehen.size < nah.length; i++) { stelle(Math.min(i / 12, B.szene.dauer), true); const da = blickfeld(3); for (const k of nah) if (!gesehen.has(k) && k.huelle.visible && da(k.huelle)) gesehen.add(k) }
  for (const k of nah) {
    k.huelle.traverse((m) => { m.layers.set(31); weg.add(m) }); if (!gesehen.has(k)) continue // never in frame, not even its shadow
    const s = dyn.saat(B.szene.seed, `${d.id}/${teile.indexOf(k)}`); k.leib = lb.statist(k, o, d.id, s, o.besetzung ?? lb.statistenZeile(s, look, nur), h * k.huelle.scale.y, B.scene)
  }
  nah = nah.filter((k) => k.leib); d.puppe = d.meshes; d.statisten = nah; d.meshes = [...d.meshes.filter((m) => !weg.has(m)), ...nah.flatMap((k) => k.leib.meshes)]; d.normal = d.meshes.map((m) => m.material)
}
/** Real body over the mannequin: it stays as a scaffold and for measurements and contact, only the body is drawn. */
function verkoerpere(d) {
  d.puppe = d.meshes; d.wurzel.traverse((m) => m.layers.set(31))
  d.traegt = B.dinge.some((x) => x.o.an === d.id && x.o.teil === 'ruecken' && x.o.form === 'prop.backpack')
  const l = d.leib = lb.ziehAn(d, B.scene), b = B.bewegungen[d.id]
  l.datei = !!b; l.fuehrung = fuehrung(d.o); l.gesetzt = (d.o.marken ?? d.o.weg).filter((w) => w.gelenke).map((w) => [w.t, w.t + (w.halten ?? 0)]); d.meshes = l.meshes; d.normal = l.meshes.map((m) => m.material)
  if (d.o.pose === 'sit' && KABINE[B.szene.objekte[d.o.an]?.form]) { // the driver's seat is matched to the mannequin, which is taller when sitting: eyes at its height, otherwise they disappear behind the door, but not through the roof
    stelleNur(d, 0); d.wurzel.updateWorldMatrix(true, true); const [puppe, selbst] = lb.augenhoehen(d)
    d.an = [d.an[0], d.an[1] + dyn.klemm(Math.min(puppe, stand(d.o.an, 0).ort[1] + B.hoehe(d.o.an) - 0.18) - selbst, -0.3, 0.3), d.an[2]]
  }
  l.selbst = !!b || ['hand_l', 'hand_r', 'fuss_l', 'fuss_r'].some((teil) => gefuehrt(d, teil)) // the mannequin then stands elsewhere, measuring is done on the body
  l.haelt = ['hand_l', 'hand_r'].map((teil) => B.dinge.filter((x) => x.o.an === d.id && x.o.teil === teil))
  const tritt = ['fuss_l', 'fuss_r'].map((teil) => gefuehrt(d, teil))
  lb.tabelle(l, B.dauer, b ? (t) => lb.ausDatei(l.k, b, t * b.fps) : (t) => {
    stelleNur(d, t); d.wurzel.updateWorldMatrix(true, true); const h = { ...lb.ausPuppe(d), beine: d.gesetzt?.(t)[1]?.[11] }
    if (tritt[0] && tritt[1]) { h.pedal = tritt.map((f) => f(t)); h.boden = Math.min(h.boden, stand(d.o.an, t).ort[1]); h.beine = undefined } // the feet follow the pedals, set leg angles step back
    return h
  }, (t) => { const z = augenZiel(d, t, l.fuehrung !== 'erzeugen'); return z && [z, d.o.schaut ? 0.9 : 0.7] }, griffe(d))
  d.kopf = { netz: l.kopfNetz, teile: l.kopfNetz }
}
/** The same thing before or after a change: it ends here where it begins there. */
const zwilling = (x, zeit, feld) => B.dinge.find((y) => y !== x && y.o.form === x.o.form && Math.abs((y.o[feld] ?? -9) - zeit) < 0.06)
/** An own thing with the grips hand_l, hand_r, fuss_l, fuss_r leads the hands and feet of whoever hangs on it: handlebars and pedals, oars, ladder. */
const gefuehrt = (d, teil) => { const u = d.o.an && B.nach.get(d.o.an); return u?.gebaut?.code && Object.hasOwn(GRIFFE[u.o.form] ?? {}, teil) ? (t) => { stelleNur(u, t); return koerperteil(u, teil, t).ort.toArray() } : null }
/** When does which hand have to go where? Written nowhere, follows from the times: pick up, put down, hand over, put on. */
function griffe(d) {
  const aus = []
  for (const [i, seite] of ['Left', 'Right'].entries()) { const teil = ['hand_l', 'hand_r'][i], bei = gefuehrt(d, teil); if (bei && !B.dinge.some((x) => x.o.an === d.id && x.o.teil === teil)) { aus.push({ seite, t: 0, bis: B.dauer, bei, mit: d.o.an, fest: true }); (d.leib.fasst ??= [])[i] = true } }
  for (const teil of ['hand', 'fuss']) { const [l, r] = ['_l', '_r'].map((x) => gefuehrt(d, teil + x)?.(0)); if (l && r) { stelleNur(d, 0); if (new THREE.Vector3(...r).sub(new THREE.Vector3(...l)).dot(new THREE.Vector3(1, 0, 0).applyQuaternion(d.wurzel.quaternion)) < -0.05) (d.leib.kreuz ??= []).push(teil) } }
  for (const x of B.dinge) if (x.o.an === d.id && /^hand/.test(x.o.teil ?? '')) for (const [zeit, feld] of [[x.o.von, 'bis'], [x.o.bis, 'von']]) {
    const y = zeit === undefined || (x.o.physik && feld === 'von') ? null : zwilling(x, zeit, feld), seite = x.o.teil === 'hand_l' ? 'Left' : 'Right'; if (!y || y.o.physik) continue
    if (y.o.an === d.id) { if (y.o.teil === 'kopf') aus.push({ seite, t: zeit }); continue }
    const ich = stand(d.id, zeit).ort, u = y.o.an && B.nach.get(y.o.an)
    if (u && mensch(u.o)) { const er = stand(u.id, zeit).ort, l = Math.hypot(er[0] - ich[0], er[2] - ich[2]) || 1, h = 0.62 * Math.min(B.hoehe(d.id), B.hoehe(u.id)); aus.push({ seite, t: zeit, mit: y.id, ort: [0, 1, 2].map((c) => c === 1 ? (ich[1] + er[1]) / 2 + h : (ich[c] + er[c]) / 2 - 0.1 * (er[c] - ich[c]) / l) }); continue }
    stelleNur(y, zeit); const { x: a, y: b, z: c } = y.wurzel.position, { min, max } = y.kasten, l = Math.hypot(ich[0] - a, ich[2] - c) || 1, halb = Math.min(max.x - min.x, max.z - min.z) / 2, haengt = haengtAn(y.o) && henkel(y), rand = y.gebaut?.radius ? 0.86 * halb : haengt?.rand ? 0.93 * halb : halb > 0.06 && !haengt ? halb : 0, m = haengt && !haengt.rand ? new THREE.Vector3(haengt.x, 0, haengt.z).applyQuaternion(y.wurzel.quaternion) : { x: 0, z: 0 }
    aus.push({ seite, t: zeit, mit: y.id, ort: [a + m.x + rand * (ich[0] - a) / l, b + (haengt ? max.y : y.gebaut?.radius ? 0.03 : (min.y + max.y) / 2), c + m.z + rand * (ich[2] - c) / l] })
  }
  // "hand_boden": the hand sinks along beside the body, lies flat from the point in time on and stays there until the pose ends. Down and up goes between the neighbouring points, otherwise it eats up the pose before
  const ks = d.o.marken ?? d.o.weg, lang = (z) => dyn.klemm(z, 0.2, 0.55), stuetzen = ks.some((k) => k.gelenke) ? ks.map((k, i) => { const vor = ks[i - 1], nach = ks[i + 1], bis = nach ? k.t + (k.halten ?? 0) : B.dauer; return [bodenHand(k.gelenke), k.t, bis, lang(vor ? k.t - vor.t - (vor.halten ?? 0) : 9), lang(nach ? nach.t - bis : 9)] }) : [[bodenHand(d.o.gelenke), 0, B.dauer]]
  if (!B.bewegungen[d.id]) for (const [seite, t, bis, vor, nach] of stuetzen) if (seite) {
    const p = (z) => new THREE.Vector3(...stand(d.id, z).ort), kurs = stand(d.id, t).kurs, m = B.hoehe(d.id) / 1.8, dort = new THREE.Vector3((seite === 'Left' ? -0.17 : 0.17) * m, 0, -0.4 * m).applyAxisAngle(HOCH, kurs)
    aus.push({ seite, t, bis, vor, nach, hand: lb.flacheHand(seite, kurs), bei: (z) => p(z < t ? z : t).add(z > bis + 0.06 ? p(z).sub(p(bis + 0.06)) : NULL).add(dort).toArray() })
  }
  return aus
}
/** Where someone looks: "schaut", otherwise the nearest person in front of them, otherwise straight ahead instead of at the floor. nurGesetzt: only "schaut". */
function augenZiel(d, t, nurGesetzt) {
  const z = d.o.schaut?.findLast?.((x) => t >= x.t - 1e-9)?.ziel; if (z !== undefined && z !== null) return zielPunkt(z, t); if (nurGesetzt) return null
  const a = stand(d.id, t), b = stand(d.id, Math.min(t + 0.2, B.dauer)), c = stand(d.id, Math.max(0, t - 0.2)), v = [b.ort[0] - c.ort[0], b.ort[2] - c.ort[2]], eil = Math.hypot(...v) / 0.4, vorn = eil > 0.3 ? v.map((x) => x / eil / 0.4) : [-Math.sin(a.kurs ?? d.wurzel.rotation.y), -Math.cos(a.kurs ?? d.wurzel.rotation.y)]
  let nah = null, weit = eil > 2.5 ? 0 : 3.5
  for (const e of B.dinge) if (e !== d && mensch(e.o) && !e.o.schwarm && daIst(e, t)) { const p = stand(e.id, t).ort, x = p[0] - a.ort[0], y = p[2] - a.ort[2], w = Math.hypot(x, y); if (w > 0.3 && w < weit && (x * vorn[0] + y * vorn[1]) / w > 0.1) { weit = w; nah = e } }
  return nah ? zielPunkt(nah.id, t) : eil > 0.6 ? [a.ort[0] + vorn[0] * 9, a.ort[1] + B.hoehe(d.id) * 0.88, a.ort[2] + vorn[1] * 9] : null
}
function verkoerpert(d, t, film) {
  const { o } = d, v = lb.eile(d.leib, t), [x, y, z] = stand(d.id, t).ort
  for (const h of d.hutung ??= B.dinge.filter((x) => x.o.an === d.id && x.o.teil === 'kopf' && x.gebaut?.sitz)) lb.unterHut(d.leib, h.gebaut.sitz, daIst(h, t))
  lb.stelleLeib(d.leib, t, { wind: luft([x, y + 1.5, z], t, d.id), ziel: augenZiel(d, t), greif: d.leib.haelt.map((h, i) => d.leib.fasst?.[i] || h.some((x) => haengt(x, t) && daIst(x, t)) ? 0.8 : v > 3 ? 0.45 : 0), ...lb.miene(o, film), tempo: v })
}
/** [head, torso, nod] toward the target that currently applies. */
function blickWinkel(schaut, s, hoch, t) {
  const z = schaut.findLast((x) => t >= x.t - 1e-9)?.ziel
  if (z === undefined || z === null) return [0, 0, 0]
  const p = zielPunkt(z, t), dx = p[0] - s.ort[0], dy = p[1] - s.ort[1] - hoch, dz = p[2] - s.ort[2], w = dyn.klemm(dyn.kurz(Math.atan2(-dx, -dz) - s.kurs), -1.8, 1.8), rumpf = dyn.klemm(w * 0.3, -0.5, 0.5)
  return [dyn.klemm(w - rumpf, -1.25, 1.25), rumpf, dyn.klemm(Math.atan2(dy, Math.hypot(dx, dz)), -0.7, 0.7)]
}

/** Pose only one object together with its carriers. */
function stelleNur(d, t) {
  B.steht = B.leicht = NaN
  const lage = new Map(B.ev.evaluate(t).entities.map((e) => [e.entityId, e])), kette = [d]
  while (kette[0].o.an) kette.unshift(B.nach.get(kette[0].o.an))
  for (const x of kette) { stelleDing(x, lage, t); haenge(x, lage, t); if (x.leib?.haltung) lb.stelleKnochen(x.leib, t) }
}
/** Hull of an object in its own axes: centre, half dimensions and the outermost points in 140 directions. */
function huelle(wurzel, meshes, groesse = new THREE.Vector3(1, 1, 1)) {
  wurzel.updateMatrixWorld(true)
  const nach = new THREE.Matrix4().compose(wurzel.position, wurzel.quaternion, groesse).invert(), v = new THREE.Vector3(), punkte = [], kasten = new THREE.Box3()
  for (const m of meshes) { if (m.userData.zusatz || m.isInstancedMesh) continue; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(nach); kasten.expandByPoint(v); punkte.push(v.toArray()) } }
  const mitte = kasten.getCenter(new THREE.Vector3()).toArray(), halb = kasten.getSize(new THREE.Vector3()).multiplyScalar(0.5).toArray().map((x) => Math.max(x, 0.004)), aussen = new Set()
  const richtungen = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1], ...Array.from({ length: 132 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 132, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)] })]
  for (const r of richtungen) { let i0 = 0, m = -Infinity; punkte.forEach((p, i) => { const x = p[0] * r[0] + p[1] * r[1] + p[2] * r[2]; if (x > m + 1e-6) { m = x; i0 = i } }); aussen.add(i0) }
  const aeussere = [...aussen].map((i) => punkte[i].map((x, k) => x - mitte[k])), weit = Math.max(...aeussere.map((p) => Math.hypot(...p)))
  return { mitte, halb, punkte: aeussere, rund: weit < 1.1 * Math.min(...halb) ? weit : 0 }
}
function rechnePhysik() {
  const { dinge } = B, wirft = dinge.filter((d) => d.o.physik?.art === 'koerper'), berstet = dinge.filter((d) => d.o.schwarm?.art === 'bersten')
  if (!wirft.length && !berstet.length) return
  const bewegt = (d) => d.skelett || d.o.weg.length > 1 || (d.o.weg.length > 0 && !!d.o.an) || (!!d.o.an && bewegt(B.nach.get(d.o.an))), koerper = [], boxen = [], fahrend = []
  const masse = (h) => 1600 * h.halb[0] * h.halb[1] * h.halb[2] + 0.02
  for (const d of dinge) {
    if (d.o.physik || d.o.schwarm) continue
    if (d.skelett || d.koerper || bewegt(d) || d.o.von !== undefined || d.o.bis !== undefined) {
      const h = d.skelett ? { mitte: [0, 0.87, 0], halb: [0.22, 0.87, 0.17] } : huelle(d.wurzel, d.meshes)
      fahrend.push({ m: h.mitte, h: h.halb, lage: (t) => daIst(d, t) ? stand(d.id, t) : { ort: [0, -1e4, 0], kurs: 0 } })
    } else for (const { obb } of kaesten(d)) {
      const e = obb.rotation.elements, h = obb.halfSize.toArray(); if (Math.min(...h) < 0.004) continue
      boxen.push({ m: obb.center.toArray(), h, R: [e[0], e[3], e[6], e[1], e[4], e[7], e[2], e[5], e[8]] })
    }
  }
  const plus = (a, b) => a.map((x, i) => x + b[i])
  for (const d of wirft) {
    const { physik: p, teil } = d.o, hoch = [0, 1, 0]
    d.start = p.start ?? 0; stelleNeige(d, d.start)
    const h = huelle(d.wurzel, d.meshes); d.mitte = h.mitte
    let vor = (t) => { const s = stand(d.id, t), q = dyn.qAchse(hoch, s.kurs); return { m: plus(s.ort, dyn.qDreh(q, h.mitte)), q } }
    if (teil) {
      let alt = null
      const tab = Array.from({ length: Math.ceil(d.start * 120) + 2 }, (_, i) => { stelleNur(d, i / 120); let q = d.wurzel.quaternion.toArray(); if (alt && q.reduce((s, x, k) => s + x * alt[k], 0) < 0) q = q.map((x) => -x); alt = q; return [...plus(d.wurzel.position.toArray(), dyn.qDreh(q, h.mitte)), ...q] })
      vor = (t) => dyn.koerperLage(tab, Math.min(t, d.start))
    } else if (!bewegt(d)) { const fest = vor(0); vor = () => fest }
    const unten = Math.min(...h.punkte.map((q) => q[1])), m0 = vor(0).m
    // is it already lying on something? Then it sleeps until someone bumps it
    const ruht = m0[1] + unten < 0.02 || !!d.o.auf || dinge.some((x) => x !== d && !x.o.schwarm && kaesten(x).some(({ welt }) => m0[0] > welt.min.x && m0[0] < welt.max.x && m0[2] > welt.min.z && m0[2] < welt.max.z && Math.abs(welt.max.y - m0[1] - unten) < 0.02))
    d.index = koerper.push({ ...h, vor, ruht, start: p.start, stoss: p.stoss, drall: p.drall?.map((x) => x * RAD), ziel: p.ziel === undefined ? undefined : (t) => zielPunkt(p.ziel, t), dauer: p.dauer, masse: p.masse ?? masse(h), prall: p.prall ?? (h.rund ? 0.6 : 0.3), reibung: p.reibung ?? 0.55, paar: true }) - 1
  }
  for (const d of berstet) {
    const s = d.o.schwarm, erstes = d.gebaut.teile[0], netze = []; erstes.huelle.traverse((m) => { if (m.isMesh) netze.push(m) })
    const roh = huelle(d.wurzel, netze), quelle = stand(d.id, s.start).ort
    for (const k of d.gebaut.teile) {
      const g = d.o.groesse * k.teil.groesse, skal = (p) => p.map((x) => x * g), q = dyn.qAchse([k.teil.z(20) - 0.5, k.teil.z(21) - 0.5, k.teil.z(22) - 0.5], 6 * k.teil.z(23)), m = plus(quelle, k.teil.platz); m[1] += g * Math.max(...roh.halb)
      const h = { halb: skal(roh.halb), punkte: roh.punkte.slice(0, 14).map(skal), rund: roh.rund * g }
      Object.assign(k, { mitte: skal(roh.mitte), groesse: g }); k.index = koerper.push({ ...h, ...dyn.splitter(s, k.teil), vor: () => ({ m, q }), start: s.start, masse: masse(h), prall: 0.3, reibung: 0.6, paar: false }) - 1
    }
  }
  const tab = dyn.simuliere({ koerper, boxen, fahrend, stoesse: B.stoesse, dauer: B.dauer, seed: B.szene.seed })
  for (const d of wirft) d.spur = tab[d.index]
  for (const d of berstet) for (const k of d.gebaut.teile) k.spur = tab[k.index]
  B.ev.vergiss()
}
/** Physics and pendulum set the full rotation. */
function schwinge(d, t) {
  const w = d.wurzel
  if (frei(d, t)) { const { m, q } = dyn.koerperLage(d.spur, t); w.quaternion.set(...q); w.position.set(...m).sub(new THREE.Vector3(...d.mitte).applyQuaternion(w.quaternion)); return }
  const q = quat(dyn.pendelDrehung(dyn.lies(d.pendel.tab, t * 120))), l = d.pendel.laenge
  w.position.add(new THREE.Vector3(0, l, 0)).add(new THREE.Vector3(0, -l, 0).applyQuaternion(q)); w.quaternion.premultiply(q)
}
/** Position of a body part on the posed person: {ort, dreh}, null if the motion does not have it. */
function koerperteil(u, teil, t) {
  if (u.leib?.haltung) return lb.anLeib(u.leib, teil)
  if (u.gebaut?.code) { const x = u.gebaut.teile[teil]; x.updateWorldMatrix(true, false); return { ort: x.getWorldPosition(new THREE.Vector3()), dreh: x.getWorldQuaternion(new THREE.Quaternion()).multiply(u.gebaut.griffDreh[teil]) } }
  if (u.skelett) return u.gebaut.koerperteil(teil, t)
  const { knoten, mitte } = u.koerper.teile[teil]; u.wurzel.updateWorldMatrix(true, true)
  return { ort: knoten.localToWorld(mitte.clone()), dreh: knoten.getWorldQuaternion(new THREE.Quaternion()) }
}
/** Attached to head, torso, back or hand. On head and torso their axes apply. In the hand the wrist keeps things upright, the body only gives the direction,
 *  stems sit in the fist and point across the forearm. "ort" from the centre of the body part. */
function anTeil(d, lage, t) {
  if (!d.o.teil) return false
  const u = B.nach.get(d.o.an), r = koerperteil(u, d.o.teil, t); if (!r) return false
  if (/^hand/.test(d.o.teil)) {
    if (d.gebaut?.radius && d.o.griff && u.leib?.haltung) { // hat: brim in the fingers, it hangs more downward than forward, otherwise it covers the face while running. Crown outward
      const v = d.o.teil === 'hand_l' ? -1 : 1, x = new THREE.Vector3(0, -0.35, 0).applyQuaternion(r.dreh).add(new THREE.Vector3(0, -0.8, 0)).normalize(), y = new THREE.Vector3(v, 0, 0).applyQuaternion(r.dreh); y.addScaledVector(x, -y.dot(x)).normalize(); x.multiplyScalar(v)
      r.dreh.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)))
    }
    else if (STAB.test(heisst(d.o.form))) r.dreh.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2))
    else r.dreh.setFromAxisAngle(HOCH, u.skelett ? drehungSkelett(u, t) : new THREE.Euler().setFromQuaternion(u.koerper.teile.rumpf.knoten.getWorldQuaternion(r.dreh), 'YXZ').y)
  }
  if (d.o.teil === 'kopf' && d.gebaut?.sitz && d.o.griff && u.leib?.haltung) d.wurzel.position.copy(lb.amKopf(u.leib, d.gebaut.sitz)) // sits on the skull, not on the mannequin's ball
  else d.wurzel.position.fromArray(d.an).applyQuaternion(r.dreh).add(r.ort)
  d.wurzel.quaternion.copy(r.dreh).multiply(new THREE.Quaternion().setFromAxisAngle(HOCH, d.o.blick * RAD))
  const kopfhut = d.gebaut?.sitz && /^hand/.test(d.o.teil) && u.leib?.haltung && d.o.bis !== undefined && d.o.bis - t < 0.45 && (d.aufKopf ??= [B.dinge.find((y) => y.o.an === d.o.an && y.o.teil === 'kopf' && y.o.form === d.o.form && Math.abs((y.o.von ?? -9) - d.o.bis) < 0.06)])[0]
  if (kopfhut) { const u1 = dyn.klemm(1 - (d.o.bis - t) / 0.45), w = u1 * u1 * (3 - 2 * u1), auf = lb.anLeib(u.leib, 'kopf').dreh; d.wurzel.position.lerp(lb.amKopf(u.leib, d.gebaut.sitz).add(new THREE.Vector3(0, 0.16 * (1 - w), 0)), w); d.wurzel.quaternion.slerp(auf, w) } // onto the head: from above, not past the front of the face
  const s = d.vorher && t - d.o.von < 0.3 ? dyn.klemm((t - d.o.von) / 0.3) : 1
  if (s < 1) { const u = s * s * (3 - 2 * s); d.wurzel.position.lerpVectors(d.vorher.ort, d.wurzel.position, u); d.wurzel.quaternion.copy(d.vorher.dreh.clone().slerp(d.wurzel.quaternion, u)) } // from the old position into the hand, no jump
  return true
}

const RUHE = ['sit', 'lie', 'crouch', 'gesture', 'fall'], LIEGT = new Set(['sit', 'lie', 'fall'])
const GELENKE = ['', 'torso', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'hipL', 'hipR', 'kneeL', 'kneeR'] // same order as "alle" in knoten()
/** Set joints when nothing is generated, otherwise null. t → [name → share of the waypoint 0 to 1, per joint from "alle" and at the end the hips, how firmly it stands]. "sanft" is the curve with which dynamik.js blends the angles between two points. */
function gesetzte({ o }) {
  const ks = (o.marken ?? o.weg).map(({ t, halten = 0, gelenke = {} }) => ({ t, halten, verlauf: 'sanft', gelenke })), namen = [...new Set([o.gelenke ?? {}, ...ks.map((k) => k.gelenke)].flatMap((g) => Object.keys(g)))]
  if (fuehrung(o) === 'erzeugen' || !namen.length) return null
  const W = ks.map((k) => namen.map((n) => n in k.gelenke ? 1 : 0))
  return (t) => {
    const w = ks.length ? dyn.bahn(ks, W, t) : [], fest = GELENKE.map((g) => Math.max(0, ...namen.map((n, i) => n.replace(/[XYZ]$/, '') === g ? n in (o.gelenke ?? {}) ? 1 : w[i] : 0)))
    return [Object.fromEntries(namen.map((n, i) => [n, w[i] ?? 0])), [...fest, Math.max(...fest.slice(7))]]
  }
}
/** Pose of a person: gaits merge softly into one another, whoever stands does not freeze mid-step. Plus small movements, gaze and shocks. */
function stelleKoerper(gebaut, k, { form, saat, leben, t, bei, phase: fest, tempo, weit, mass, schub = 0, kurve = 0, ort, kurs, blick, gelenke = {}, haelt = [], gesetzt }) {
  const anteil = new Map(), z = B.stoesse.length ? dyn.zucken(B.stoesse, t, ort, kurs) : { g: {}, hocke: 0 }, dreh = k.alle.map(() => [0, 0, 0]), lage = [0, 0, 0]
  const n = LIEGT.has(bei(t - 0.5)) || LIEGT.has(bei(t + 0.5)) ? 12 : 4 // standing up and sitting down take one second, a change while walking half as long
  for (let i = -n; i <= n; i++) { const g = bei(t + i * (n > 4 ? 0.0417 : 0.055)); anteil.set(g, (anteil.get(g) ?? 0) + (n + 1 - Math.abs(i)) / (n + 1) ** 2) }
  for (const [gang, w] of anteil) {
    const phase = gang === 'crouch' ? fest : (weit / mass / dyn.doppelschritt(gang, k.bein) % 1 + 1) % 1
    const r = dyn.regung(saat, t, leben, { gang, phase, tempo, schub, kurve, alt: form === 'person.elderly', bein: k.bein }), aufrecht = !['sit', 'lie', 'fall'].includes(gang), h = aufrecht ? z.hocke : 0
    if (blick) { r.g.headY = 0.25 * r.g.headY - r.g.torsoY; r.g.headX *= 0.4 } // whoever looks at something keeps the head on it
    const [headY, torsoY, headX] = blick ?? [0, 0, 0], o = summe(summe(summe({ ...gelenke }, r.g), z.g), { headY, torsoY, headX, hipLX: h, hipRX: h, kneeL: 2 * h, kneeR: 2 * h })
    gebaut.animate({ gait: gang, phase, speed: tempo, distance: weit, time: leben > 0 ? t + 60 * dyn.zufall(saat, 0) : 0, overrides: o })
    const steht = (r, h) => { const p = k.wurzel.position; return [...k.alle.map((g) => [g.rotation.x, g.rotation.y, g.rotation.z]), [p.x + r.dx, p.y + r.dy - k.bein * (1 - Math.cos(h)), p.z]] }, ist = steht(r, h)
    if (gesetzt) { // what is set counts from the calm pose: no step, no small movement and no shock shifts it
      const ruhe = LIEGT.has(gang) || gang === 'crouch' ? gang : 'stand', still = dyn.regung(saat, t, 0, { gang: ruhe, alt: form === 'person.elderly', bein: k.bein })
      gebaut.animate({ gait: ruhe, phase: 0, speed: 0, distance: 0, time: 0, overrides: summe(summe({ ...gelenke }, still.g), { headY, headX }) })
      steht(still, 0).forEach((soll, i) => soll.forEach((x, j) => { ist[i][j] += (gesetzt[i] ?? 0) * (x - ist[i][j]) }))
    }
    ist.forEach((x, i) => { const ziel = dreh[i] ?? lage; for (let j = 0; j < 3; j++) ziel[j] += w * x[j] })
  }
  for (const { seite, haengt, w } of haelt) { // some swing remains, otherwise the arm looks splinted
    const arm = seite === 'L' ? 3 : 4, stellung = haengt ? [[0.03, 0, 0], [0.12, 0, 0]] : [[0.3, 0, 0], [1.25, 0, 0]]
    for (const [i, soll] of [[arm, stellung[0]], [arm + 2, stellung[1]]]) dreh[i] = dreh[i].map((x, j) => x + (soll[j] - x) * w * (haengt ? 0.7 : 0.9))
  }
  if (anteil.size > 1 && !anteil.has('lie') && !anteil.has('fall')) { // between two poses the foot would otherwise stick in the floor
    const s = k.bein / 0.8366, tief = [7, 8].map((i) => { const h = dreh[i][0], a = h + dreh[i + 2][0]; return k.bein * (1 - 0.52 * Math.cos(h) - 0.48 * Math.cos(a)) + Math.min(0.16 * s * Math.sin(a), -0.06 * s * Math.sin(a)) })
    lage[1] = Math.max(lage[1], -Math.min(...tief))
  }
  k.alle.forEach((g, i) => g.rotation.set(...dreh[i])); k.wurzel.position.set(...lage)
}
/** Acceleration (m/s²) and rotation (rad/s) from the path. */
function trieb(id, t) { // averaged over a triangular window, the speed of the path segments jumps
  let schub = 0, kurve = 0, tempo = 0
  for (let i = -3; i <= 3; i++) {
    const q = t + i * 0.08, a = stand(id, q - 0.2), b = stand(id, q + 0.2), g = (4 - Math.abs(i)) / 16
    schub += g * ((b.tempo ?? 0) - (a.tempo ?? 0)) / 0.4; kurve += g * dyn.kurz(b.kurs - a.kurs) / 0.4; tempo += g * (stand(id, q).tempo ?? 0)
  }
  return { schub, kurve, tempo }
}
const PFLANZE = /^prop\.(tree|bush|balloon|hammock|cloud)$/, FLIEGT = /^[a-z]+\.(bird|plane|helicopter)$/, ZWEIRAD = /motorcycle|bicycle/
function stelleLebendig(d, e, t) {
  const { o, id } = d, leben = o.leben ?? 0, gelenke = {}
  const [amPunkt, gesetzt] = (d.gesetzt ??= gesetzte(d) ?? (() => [{}]))(t)
  for (const [k, w] of Object.entries(o.gelenke ?? {})) gelenke[k] = w * RAD * (1 - (amPunkt[k] ?? 0)) // at the waypoint its angle applies, not the sum
  summe(gelenke, e.joints ?? {})
  const bei = (q) => {
    q = Math.min(Math.max(q, 0), B.dauer); if (!d.verfolgt || haengt(d, q)) return o.pose ?? 'stand'
    const v = eile(id, q) / Math.max(o.groesse, 0.2), g = dyn.gangBei(o.marken ?? o.weg, q, v <= 0.15)
    return v <= 0.15 ? RUHE.includes(g) ? g : 'stand' : GAITS[g].travels ? g : v > 3.4 ? 'run' : v > 2.1 ? 'jog' : 'walk'
  }
  const g = bei(t), schritt = GAITS[g].strideLength * Math.max(o.groesse, 0.2) || GAITS.walk.strideLength * Math.max(o.groesse, 0.2), phase = GAITS[g].strideLength || leben > 0 ? (e.distanceTravelled / schritt) % 1 : 0, tempo = d.verfolgt ? eile(id, t) : 0, r = d.verfolgt ? trieb(id, t) : { schub: 0, kurve: 0 }
  if (d.koerper) return stelleKoerper(d.gebaut, d.koerper, { form: o.form, saat: d.saat, leben, t, bei, phase, tempo, weit: e.distanceTravelled, mass: Math.max(o.groesse, 0.2), ...r, ort: [e.position.x, e.position.y + 1, e.position.z], kurs: d.wurzel.rotation.y, blick: d.blick?.(t), gelenke, gesetzt, haelt: d.haelt?.map(({ d: x, ...h }) => ({ ...h, w: [-2, -1, 0, 1, 2].filter((i) => haengt(x, t + i * 0.08) && daIst(x, t + i * 0.08)).length / 5 })) })
  d.gebaut.animate?.({ gait: g, phase, speed: schnell(d, e, t), distance: e.distanceTravelled, time: t + 60 * dyn.zufall(d.saat, 0), overrides: gelenke, ...fliegend(d, e, t) })
  const w = dyn.welle, k = Math.min(leben, 2)
  if (PFLANZE.test(o.form)) { // gusts move through the frame, every plant responds a bit differently
    const b = 0.5 + 0.5 * w(B.szene.seed, t * 0.4 - e.position.x * 0.06), f = o.form === 'prop.tree' ? 0.028 : 0.05
    d.wurzel.rotation.x = k * f * (0.5 * b * w(d.saat, t * 1.1) + 0.3 * w(d.saat + 1, t * 0.5)); d.wurzel.rotation.z = -k * f * (0.6 * b + 0.5 * b * w(d.saat + 2, t * 1.4))
  } else if (d.verfolgt) { // vehicles pitch and roll, aircraft and two-wheelers lean into the curve
    const quer = tempo * r.kurve / 9.81, legt = FLIEGT.test(o.form) || ZWEIRAD.test(o.form)
    if (legt) d.wurzel.rotation.z = k * dyn.klemm(Math.atan(quer), -0.9, 0.9); else if (o.form.startsWith('vehicle.')) { d.wurzel.rotation.z = -k * dyn.klemm(quer * 0.06, -0.03, 0.03); d.wurzel.rotation.x = k * dyn.klemm(r.schub * 0.004, -0.018, 0.018) }
  }
}
function regungSkelett(d, t) {
  if (!B.stoesse.length && !d.blick) return undefined
  const s = B.stoesse.length ? B.ev.evaluate(t).entities.find((e) => e.entityId === d.id).position : null
  return { blick: d.blick?.(t), schub: s && dyn.zucken(B.stoesse, t, [s.x, 1, s.z], 0) }
}
function stelleSchwarm(d, t) {
  if (LEBEN.has(d.o.schwarm.art)) return stelleLeben(d, t)
  const { o } = d, fest = o.schwarm.art === 'gruppe' && haengt(d, t), steht = { ort: [0, 0, 0], kurs: 0, weit: 0, tempo: 0, gang: 'stand' }, m = fest ? steht.ort : stand(d.id, t).ort, pfad = fest ? () => steht : (q) => stand(d.id, q), fliegt = /bird/.test(o.form) // fixed: in the carrier's axes, haenge() places the group on them
  d.wurzel.position.fromArray(m); d.wurzel.rotation.set(0, 0, 0) // the parts rotate themselves
  for (const k of d.gebaut.teile) {
    const { huelle: h, teil } = k, g = o.groesse * teil.groesse
    if (k.klein) { // leaves and paper: the same air as for the laundry
      const s = o.schwarm, u = s.richtung && new THREE.Vector3(...s.richtung).normalize(); d.windweg ??= windweg(luftBei(m), B.dauer, u && [u.x * s.tempo, u.z * s.tempo])
      const l = wirble(o, teil, t, m, d.windweg); h.visible = l.fein > 0.01; h.scale.setScalar(k.klein * Math.max(l.fein, 0.01)); h.position.set(...l.ort).sub(d.wurzel.position)
      h.quaternion.setFromAxisAngle(new THREE.Vector3(...l.achse), l.winkel).multiply(new THREE.Quaternion().setFromAxisAngle(HOCH, l.gier)); continue
    }
    if (k.spur) {
      h.visible = t >= o.schwarm.start; if (!h.visible) continue
      const { m: p, q } = dyn.koerperLage(k.spur, t); h.quaternion.set(...q); h.position.set(...p).sub(new THREE.Vector3(...k.mitte).applyQuaternion(h.quaternion)).sub(d.wurzel.position); h.scale.setScalar(k.groesse); continue
    }
    const l = dyn.schwarmLage(o, teil, t, pfad)
    h.visible = l.fein > 0.01; h.scale.setScalar(g * Math.max(l.fein, 0.01)); h.quaternion.set(...l.q); h.position.set(...l.ort).sub(d.wurzel.position)
    const schritt = GAITS.walk.strideLength * Math.max(g, 0.2)
    if (!k.koerper) { k.gebaut.animate?.({ gait: l.tempo > 0.1 ? 'walk' : 'stand', phase: (l.weit / schritt) % 1, speed: l.tempo, distance: l.weit, time: (fliegt ? teil.takt : 1) * t + 60 * teil.phase, fliegt: fliegt && (o.schwarm.art !== 'gruppe' || l.ort[1] > 0.5) }); continue }
    const gang = (q) => { const s = pfad(q); return s.tempo > 0.15 ? s.gang : o.pose ?? (RUHE.includes(s.gang) ? s.gang : 'stand') }, gj = GAITS[gang(t)].strideLength || GAITS.walk.strideLength
    stelleKoerper(k.gebaut, k.koerper, { form: o.form, saat: teil.r, leben: o.leben ?? 0, t, bei: gang, phase: ((l.weit / gj / Math.max(g, 0.2)) % 1 + 1) % 1, tempo: l.tempo, weit: l.weit, mass: Math.max(g, 0.2), ort: [l.ort[0], l.ort[1] + 1, l.ort[2]], kurs: l.kurs, blick: o.schaut && blickWinkel(o.schaut, l, 1.6 * g, t) })
  }
}

/** Traffic, passers-by, shy animals (leben.js). The parts rotate and place themselves, the root stays at "ort". */
function stelleLeben(d, t) {
  const { o } = d
  d.wurzel.position.fromArray(o.ort); d.wurzel.rotation.set(0, 0, 0)
  for (const k of d.gebaut.teile) {
    const { huelle: h, teil } = k, g = o.groesse * teil.groesse, l = leben.lebenLage(teil, t)
    h.visible = l.fein > 0.01 && !k.weg; h.scale.setScalar(g); h.quaternion.set(...l.q); h.position.set(...l.ort).sub(d.wurzel.position); if (k.weg) continue
    if (k.koerper) {
      const nah = [-2, -1, 0, 1, 2].map((i) => leben.lebenLage(teil, t + i * 0.12).haltung), ist = (x) => nah.filter((y) => y === x).length / 5, w = (n, f) => dyn.welle(teil.r + n, t * f)
      const telefon = ist('telefon'), fenster = ist('schaufenster'), schaut = ist('schaut'), redet = ist('redet')
      const blick = telefon + fenster + schaut + redet > 0 ? [fenster * 0.3 * w(1, 0.5) + schaut * 0.8 * w(2, 0.7) + redet * 0.15 * w(3, 1.7), 0, -0.45 * telefon + redet * 0.07 * w(4, 3)] : undefined
      stelleKoerper(k.gebaut, k.koerper, { form: o.form, saat: teil.r, leben: o.leben ?? 1, t, bei: (q) => leben.lebenLage(teil, q).gang, tempo: l.tempo, weit: l.weit, mass: Math.max(g, 0.2), ort: [l.ort[0], l.ort[1] + 1, l.ort[2]], kurs: l.kurs, blick, haelt: telefon ? [{ seite: 'R', haengt: false, w: telefon }] : [] })
      continue
    }
    const fliegt = l.gang === 'fly'
    k.gebaut.animate?.({ gait: l.gang === 'run' ? 'run' : l.gang === 'walk' || fliegt ? 'walk' : 'stand', phase: (l.weit / Math.max(0.1, 1.2 * MASSE[o.form][0] * g)) % 1, speed: l.tempo / g, distance: l.weit / g, time: t * (teil.takt ?? 1) + 60 * (teil.phase ?? 0), nick: l.nick ?? 0, fliegt })
  }
}
/** What stands on the ground and never moves, as an obstacle for leben.js. */
function festeHindernisse() {
  const aus = []
  for (const d of B.dinge) {
    const { o } = d
    if (o.schwarm || o.kulisse || d.verfolgt || o.an || o.physik) continue
    if (o.form.startsWith('person.')) { aus.push({ ort: o.ort, radius: 0.4 }); continue }
    stelleNur(d, 0); d.wurzel.updateMatrixWorld(true)
    for (const { obb, welt } of kaesten(d)) if (welt.max.y > 0.3 && welt.min.y < 1.2 && Math.min(obb.halfSize.x, obb.halfSize.z) < 3) { // floors and whole rooms do not count
      const e = obb.rotation.elements
      aus.push({ ort: [obb.center.x, obb.center.z], halb: [obb.halfSize.x, obb.halfSize.z], kurs: Math.atan2(e[6], e[0]) / RAD })
    }
  }
  return aus
}
/** A vehicle is longer than wide: a row of circles lengthwise. */
function kreise({ groesse: [b, , l], bahn, kurs }) {
  if (l < 1.5) return [{ radius: 0.45, bahn }]
  const radius = b / 2 + 0.1, n = Math.max(2, Math.ceil(l / radius / 1.5))
  return Array.from({ length: n }, (_, i) => { const s = (l - b) * (i / (n - 1) - 0.5); return { radius, bahn: (t) => { const p = bahn(t); if (!p) return null; const [x, z] = leben.vorwaerts(kurs(t)); return [p[0] + x * s, p[1], p[2] + z * s] } } })
}
/** Now obstacles, paths and camera are fixed: traffic first, then passers-by, then animals, each crowd avoids the earlier ones. */
/** As on set: extras that disturb in this shot walk out of frame. bahn(t) → place or null. Whoever only flits past briefly stays. */
function imWeg() {
  const HZ = 12, n = Math.max(2, Math.ceil(B.dauer * HZ) + 1), weit = SENSOR / 2, haupt = B.dinge.filter((d) => !d.o.schwarm && !d.o.kulisse && !d.o.an && (d.skelett || d.o.form.startsWith('person.') || d.o.tags.some((g) => g.muss)))
  const bilder = Array.from({ length: n }, (_, i) => {
    const t = Math.min(B.dauer, i / HZ), k = kameraLage(B.ev.evaluate(t), t), p = [k.position.x, k.position.z], vorn = [-Math.sin(k.pan), -Math.cos(k.pan)], feld = Math.cos(Math.atan(1.15 * weit / k.focalLength))
    const sieht = ([x, z]) => { const a = x - p[0], b = z - p[1], w = Math.hypot(a, b); return w < 0.4 || (a * vorn[0] + b * vorn[1]) / w > feld }
    return { t, p, hoch: k.position.y, sieht, haupt: haupt.map((d) => { const o = stand(d.id, t).ort; return [o[0], o[2]] }) }
  })
  /** Distance to the segment a–b and where on it, 0 to 1. */
  const strecke = ([x, z], a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1e-9, u = ((x - a[0]) * dx + (z - a[1]) * dz) / l, k = Math.min(1, Math.max(0, u)); return [Math.hypot(x - a[0] - k * dx, z - a[1] - k * dz), u] }
  return (bahn) => {
    let verdeckt = 0, zwischen = 0
    for (const { t, p, hoch, sieht, haupt: h } of bilder) {
      const o = bahn(t); if (!o) continue
      const q = [o[0], o[2]], imBild = sieht(q)
      if (imBild && hoch < 2.6 && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5) return true
      if (imBild && hoch < 3.5 && h.some((z) => { if (!sieht(z)) return false; const [ab, u] = strecke(q, p, z); return ab < 0.6 && u > 0 && u < 0.97 })) { if (++verdeckt > 0.3 * HZ) return true }
      if (h.some((a, i) => h.slice(i + 1).some((b) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 5) return false; const [ab, u] = strecke(q, a, b); return ab < 2.4 && u > -0.1 && u < 1.1 }))) { if (++zwischen > 0.3 * HZ) return true }
    }
    return false
  }
}
function bevoelkere() {
  const mengen = B.dinge.filter((d) => LEBEN.has(d.o.schwarm?.art))
  if (!mengen.length) return
  let stoerer = null
  const rang = { verkehr: 0, passanten: 1, scheu: 2 }, fest = festeHindernisse(), bewegt = B.beweger.flatMap(kreise)
  const kamera = { radius: 0.4, bahn: (t) => { const q = dyn.klemm(t, 0, B.dauer), p = kameraLage(B.ev.evaluate(q), q).position; return p.y < 2.2 ? [p.x, 0, p.z] : null } } // nobody walks through the lens
  for (const d of mengen.sort((a, b) => rang[a.o.schwarm.art] - rang[b.o.schwarm.art])) {
    const { art, raum } = d.o.schwarm, weit = 3 + Math.hypot(raum?.[0] ?? 12, raum?.[2] ?? 4) / 2
    const nah = fest.filter((h) => Math.hypot(h.ort[0] - d.o.ort[0], h.ort[h.ort.length - 1] - d.o.ort[2]) < weit + Math.max(...(h.halb ?? [h.radius])))
    const hindernisse = art === 'verkehr' ? [...bewegt, kamera, ...fest.filter((h) => h.radius)] : [...nah, ...bewegt, kamera] // traffic avoids nobody, it stays away
    const teile = leben.lebenTeile(d.id, d.o, B.szene.seed, { dauer: B.dauer, hindernisse, beweger: [...bewegt, kamera] })
    d.gebaut.teile.forEach((k, i) => { k.teil = teile[i] })
    if (art === 'scheu') continue
    if (art === 'passanten') { const stoert = (stoerer ??= imWeg()); for (const k of d.gebaut.teile) k.weg = stoert((t) => { const l = leben.lebenLage(k.teil, t); return l.fein > 0.5 ? l.ort : null }) }
    for (const { teil, gebaut, weg } of d.gebaut.teile) {
      if (weg) continue
      const lage = (t) => leben.lebenLage(teil, t), bahn = tabelle((t) => { const l = lage(t); return l.fein > 0.5 ? l.ort : null })
      if (art === 'passanten') { bewegt.push({ radius: 0.3, bahn }); continue }
      const [h, b, l] = MASSE[d.o.form], g = d.o.groesse * teil.groesse, wagen = { id: d.id, groesse: [b * g, h * g, l * g], bahn, kurs: (t) => lage(t).kurs }
      B.beweger.push(wagen); bewegt.push(...kreise(wagen))
    }
  }
}

// ---------- Puddles, splashes, steam (leben.js) ----------

/** When feet and wheels hit a puddle. Figures are posed for this, passers-by estimated from their step. */
function trittListe() {
  const pf = B.szene.pfuetzen, nah = (p) => pf.some((q) => Math.hypot(p[0] - q.ort[0], p[2] - q.ort[2]) < Math.max(...[q.radius].flat()) + 1.5)
  const n = Math.ceil(B.dauer * 24) + 1, zeiten = Array.from({ length: n }, (_, i) => Math.min(B.dauer, i / 24)), tab = (orte) => (t) => dyn.lies(orte, t * 24), fuesse = []
  const raeder = (ort, kurs, [b, , l]) => { // four contact points
    for (const vor of [-0.32, 0.32]) for (const seite of [-0.42, 0.42]) fuesse.push({ art: 'rad', bahn: tab(zeiten.map((t) => { const p = ort(t), [x, z] = leben.vorwaerts(kurs(t)); return [p[0] + x * vor * l - z * seite * b, p[1], p[2] + z * vor * l + x * seite * b] })) })
  }
  for (const d of B.dinge) {
    if (d.o.kulisse || d.o.an || d.o.schwarm || !d.verfolgt || !zeiten.some((t) => nah(stand(d.id, t).ort))) continue
    if (d.o.form.startsWith('vehicle.')) { const b = B.beweger.find((x) => x.id === d.id); if (b) raeder((t) => stand(d.id, t).ort, b.kurs, b.groesse); continue }
    if (!(d.skelett || d.o.form.startsWith('person.'))) continue
    const g = zeiten.map((t) => { stelleNur(d, t); d.wurzel.updateWorldMatrix(true, true); return glieder(d, t) })
    for (const k of ['fussL', 'fussR']) if (g[0][k]) fuesse.push({ art: 'fuss', bahn: tab(g.map((x) => x[k])) })
  }
  for (const d of B.dinge) if (LEBEN.has(d.o.schwarm?.art) && d.o.schwarm.art !== 'scheu') for (const { teil } of d.gebaut.teile) {
    const lagen = zeiten.map((t) => leben.lebenLage(teil, t)); if (!lagen.some((l) => l.fein > 0.5 && nah(l.ort))) continue
    if (d.o.schwarm.art === 'verkehr') { const [h, b, l] = MASSE[d.o.form], g = d.o.groesse * teil.groesse; raeder((t) => leben.lebenLage(teil, t).ort, (t) => leben.lebenLage(teil, t).kurs, [b * g, h * g, l * g]); continue }
    for (const seite of [-1, 1]) fuesse.push({ art: 'fuss', bahn: tab(lagen.map((l) => { const [x, z] = leben.vorwaerts(l.kurs); return [l.ort[0] - z * seite * 0.1, l.ort[1] + 0.12 * Math.max(0, seite * Math.sin(Math.PI * 2 * l.weit / 1.4)), l.ort[2] + x * seite * 0.1] })) })
  }
  return leben.tritte(fuesse, pf, B.dauer)
}
const TROPFEN = 600
/** Soft spot with a bit of cloudiness, for steam. */
function wolke() {
  const n = 64, px = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1, voll = 0.75 + 0.25 * Math.sin(7 * dx + 3 * Math.sin(5 * dy)) * Math.sin(6 * dy + 2 * dx)
    px.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - dx * dx - dy * dy) ** 2 * voll)], (y * n + x) * 4)
  }
  const bild = new THREE.DataTexture(px, n, n); bild.needsUpdate = true
  return bild
}
/** Puddles as a fine mesh (for the rings), drops and puffs of steam. All of it counts like glass: not in depth and masks. */
function baueWetter() {
  const { szene, scene } = B, neu = (netz) => { netz.userData.zusatz = true; netz.frustumCulled = false; scene.add(netz); B.glas.push(netz); return netz }
  const nass = new THREE.MeshStandardMaterial({ color: 0x6e6e6e, roughness: 0.08, side: THREE.DoubleSide })
  const halbe = (p) => Array.isArray(p.radius) ? p.radius : [p.radius, p.radius], fein = Math.max(0.03, Math.sqrt((szene.pfuetzen ?? []).reduce((q, p) => q + 6.25 * halbe(p)[0] * halbe(p)[1], 0) / 40000)) // all together at most about 40 000 points
  const lachen = (szene.pfuetzen ?? []).map((p, nr) => {
    const [a, b] = halbe(p)
    const geo = new THREE.PlaneGeometry(2.5 * a, 2.5 * b, Math.ceil(2.5 * a / fein), Math.ceil(2.5 * b / fein)).rotateX(-Math.PI / 2), ort = geo.attributes.position, alle = geo.index.array, drin = []
    const rand = (w) => 1 + 0.12 * Math.sin(2 * w + nr * 2.1) + 0.08 * Math.sin(3 * w + p.ort[0] * 1.7) + 0.05 * Math.sin(5 * w + p.ort[2] * 0.9) // no compass circle
    for (let i = 0; i < alle.length; i += 3) {
      const d = [alle[i], alle[i + 1], alle[i + 2]], x = d.reduce((s, j) => s + ort.getX(j), 0) / 3 / a, z = d.reduce((s, j) => s + ort.getZ(j), 0) / 3 / b
      if (Math.hypot(x, z) <= rand(Math.atan2(z, x))) drin.push(...d)
    }
    geo.setIndex(drin); geo.rotateY((p.kurs ?? 0) * RAD).translate(p.ort[0], p.ort[1] + 0.008, p.ort[2])
    const netz = neu(new THREE.Mesh(geo, nass)); netz.receiveShadow = true; netz.userData.verformt = true // this is how rohfarbe records the rings per frame
    return netz
  })
  const tropfen = lachen.length ? neu(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }), TROPFEN)) : null
  const fleck = szene.dampf ? wolke() : null
  const dampf = (szene.dampf ?? []).map((q, i) => ({ q, saat: dyn.saat(szene.seed, 'dampf' + i), ballen: Array.from({ length: 20 }, (_, j) => neu(new THREE.Sprite(new THREE.SpriteMaterial({ map: fleck, color: new THREE.Color().setScalar(0.75), rotation: 2.4 * j, transparent: true, depthWrite: false })))) }))
  const tritte = lachen.length ? trittListe() : []
  B.wetter = { tropfen, dampf, tritte, lachen: lachen.map((netz, i) => { // every puddle computes only the steps near it
    const p = szene.pfuetzen[i], weit = 1.4 * Math.max(...halbe(p)) + 1
    return { netz, p, nah: tritte.filter((e) => Math.hypot(e.ort[0] - p.ort[0], e.ort[2] - p.ort[2]) < weit), y: netz.geometry.attributes.position.getY(0) }
  }) }
}
function stelleWetter(t) {
  const w = B.wetter; if (!w) return
  for (const l of w.lachen) {
    const unruhig = l.nah.some((e) => t >= e.t && t - e.t < 1.8)
    if (!unruhig && !l.bewegt) continue // do not recompute smooth water
    const welle = leben.ringe(l.nah, t, l.p), a = l.netz.geometry.attributes.position
    for (let i = 0; i < a.count; i++) a.setY(i, l.y + welle(a.getX(i), a.getZ(i)))
    a.needsUpdate = true; l.netz.geometry.computeVertexNormals(); l.bewegt = unruhig
  }
  if (w.tropfen) {
    const teile = leben.spritzer(w.tritte, t, B.szene.seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), hoch = new THREE.Vector3(0, 1, 0)
    w.tropfen.count = Math.min(TROPFEN, teile.length)
    for (let i = 0; i < w.tropfen.count; i++) { // stretched in flight direction
      const d = teile[i]; v.fromArray(d.tempo); const eil = v.length(); q.setFromUnitVectors(hoch, v.normalize())
      w.tropfen.setMatrixAt(i, m.compose(v.fromArray(d.ort), q, new THREE.Vector3(1.6 * d.radius, 1.6 * d.radius * (1 + eil * 0.6), 1.6 * d.radius)))
    }
    w.tropfen.instanceMatrix.needsUpdate = true
  }
  for (const { q, saat, ballen } of w.dampf) {
    const lage = leben.dampf(saat, q, B.wind, t)
    ballen.forEach((netz, i) => {
      const b = lage[i]; netz.visible = !!b && b.dichte > 0.01; if (!netz.visible) return
      const [x, z] = leben.fahrtwind(B.beweger, b.ort, t) // vehicles driving past drag the steam along
      netz.position.set(b.ort[0] + 0.25 * x, Math.max(b.ort[1], q.ort[1] + 1.2 * b.radius), b.ort[2] + 0.25 * z); netz.scale.setScalar(2.8 * b.radius); netz.material.opacity = 0.35 * b.dichte // height: not into the floor, otherwise there is a hard edge
    })
  }
}

/** Single plants and lamps from vorrat/dinge bend in the wind. The shape otherwise belongs to all copies, hence an own one. */
function biegsame() {
  const aus = []
  if (B.wind) for (const d of B.dinge) {
    if (!d.o.form.startsWith('ding.') || d.o.schwarm || d.o.kulisse) continue
    const teile = [], ganz = new THREE.Box3()
    d.wurzel.traverse((m) => { if (m.isMesh && m.userData.biegt) teile.push(m) })
    for (const m of teile) {
      m.geometry = m.geometry.clone()
      const p = m.geometry.attributes.position, ruhe = new Float32Array(3 * p.count) // the models are partly nested and stored as integers, fine shifting would not work in that
      for (let i = 0; i < p.count; i++) ruhe.set([p.getX(i), p.getY(i), p.getZ(i)], 3 * i)
      m.geometry.setAttribute('position', new THREE.BufferAttribute(ruhe.slice(), 3)); m.geometry.computeBoundingBox(); ganz.union(m.geometry.boundingBox)
      m.userData.regt = m.userData.verformt = true; aus.push({ d, m, ruhe, ganz, saat: dyn.saat(B.szene.seed, d.id) }) // one height for all meshes of a thing, otherwise it falls apart
    }
  }
  return aus
}
function stelleBiegsame(t) {
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3()
  for (const { d, m, ruhe, ganz, saat } of B.biegsam ?? []) {
    if (!d.wurzel.visible) continue
    const unten = ganz.min.y, oben = ganz.max.y // ceiling lamps hang below y = 0, plants stand on it
    m.updateWorldMatrix(true, false); m.matrixWorld.decompose(p, q, s); q.invert()
    const hoch = (oben - unten) * s.y, wind = (u) => { const [x, z] = luft([p.x, p.y + unten * s.y + 0.7 * hoch, p.z], u, d.id); v.set(x, 0, z).applyQuaternion(q); return [v.x, v.z] }
    const f = leben.biege(m.userData.biegt, saat, wind, t, { hoehe: hoch }), ort = m.geometry.attributes.position, a = ort.array
    for (let i = 0; i < a.length; i += 3) { const [dx, dy, dz] = f(ruhe[i] * s.x, (ruhe[i + 1] - unten) * s.y, ruhe[i + 2] * s.z); a[i] = ruhe[i] + dx / s.x; a[i + 1] = ruhe[i + 1] + dy / s.y; a[i + 2] = ruhe[i + 2] + dz / s.z }
    ort.needsUpdate = true
  }
}

/** What the body behind the camera is doing right now (kamerakoerper.js). */
function schwankt(t) {
  const k = B.szene.kamera, ks = k.schluessel
  if (!B.rauschen.schritte) B.rauschen.laufe(Array.from({ length: Math.ceil((ks.at(-1).t - ks[0].t) * 24) + 1 }, (_, i) => {
    const q = ks[0].t + i / 24, n = Math.max(0, ks.findLastIndex((s) => s.t <= q + 1e-9)), a = ks[n], b = ks[n + 1]
    return b ? a.ort.map((x, j) => x + (b.ort[j] - x) * (q - a.t) / (b.t - a.t)) : a.ort
  }), 1 / 24, ks[0].t)
  const q = ks.findLast((q) => q.t <= t) ?? ks[0]
  return B.rauschen.offsetAt(t, k.staerke * nahRuhe(q), q.mm)
}
/** Whip at the edge of the shot, degrees to the right: the cut lies in the middle of the motion. */
function rand(film) {
  const { rein, raus } = B.szene.kamera, aus = (r) => { const s = r.sekunden ?? 0.25, u = (film - (r.ende ?? B.szene.dauer) + s) / s; return u > 0 ? r.grad * Math.min(u, 1.2) ** 2.4 : 0 }
  const ein = (r) => { const u = film / (r.sekunden ?? 0.25); return u < 1 ? -r.grad * (1 - u) ** 2.4 : 0 }
  return (rein ? ein(rein) : 0) + (raus ? aus(raus) : 0)
}

/** Camera building blocks deliver one key per frame. In between (shutter time, slow motion) go softly over the neighbours instead of in straight lines, otherwise the blur kinks. null: keys are further apart. */
function zwischen(ks, wert, t) {
  if (ks.length < 4 || ks[1].t - ks[0].t > 1.5 / B.szene.fps || ks[ks.length >> 1].t - ks[(ks.length >> 1) - 1].t > 1.5 / B.szene.fps) return null
  const i = Math.max(0, Math.min(ks.length - 2, ks.findLastIndex((s) => s.t <= t + 1e-9))), u = Math.max(0, Math.min(1, (t - ks[i].t) / (ks[i + 1].t - ks[i].t)))
  const [a, b, c, d] = [Math.max(0, i - 1), i, i + 1, Math.min(ks.length - 1, i + 2)].map((j) => wert(ks[j]))
  return b.map((_, j) => b[j] + 0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + u * (3 * (b[j] - c[j]) + d[j] - a[j]))))
}

/** Camera at action time: smooth through all keys, with a trailing gaze for "folgt". Without both, unchanged from the core. */
function kameraLage(s, t) {
  const c = s.camera, k = B.szene.kamera, ks = k.schluessel, f = k.folgt && B.nach.get(k.folgt)
  const r = schwankt(t), aus = { ...c, position: { x: c.position.x + r.dx, y: Math.max(0.05, c.position.y + r.dy), z: c.position.z + r.dz }, roll: c.roll + r.droll }
  const fein = !k.glatt && zwischen(ks, (q) => [...q.ort, q.mm, q.rollen], t)
  if (fein) Object.assign(aus, { position: { x: fein[0] + r.dx, y: Math.max(0.05, fein[1] + r.dy), z: fein[2] + r.dz }, focalLength: dyn.klemm(fein[3], 8, 300), roll: fein[4] * RAD + r.droll })
  if (!k.glatt && !B.folge && !f?.spur) return aus
  if (k.glatt) {
    const [x, y, z] = dyn.bahn(ks, ks.map((q) => q.ort), t), [mm, rollen] = dyn.bahn(ks, ks.map((q) => [q.mm, q.rollen]), t)
    Object.assign(aus, { position: { x: x + r.dx, y: Math.max(0.05, y + r.dy), z: z + r.dz }, focalLength: dyn.klemm(mm, 8, 300), roll: rollen * RAD + r.droll })
  }
  if (f) { // noise of the mount shakes, as in the core, only after aiming
    const p = stand(f.id, t).ort, [x, y, z] = B.folge ? B.folge(t) : [p[0], p[1] + B.hoehe(f.id) * 0.8, p[2]], dx = x - aus.position.x + r.dx, dy = y - aus.position.y + r.dy, dz = z - aus.position.z + r.dz
    aus.pan = Math.atan2(-dx, -dz) + r.dpan; aus.tilt = Math.atan2(dy, Math.max(Math.hypot(dx, dz), 1e-4)) + r.dtilt
  }
  return aus
}

/** Speed per path segment against the gait, computed on the points of the scene instead of the dense ones. */
const wegTempo = (szene) => Object.entries(szene.objekte).filter(([, o]) => o.marken && /^(person|animal)\./.test(o.form)).flatMap(([id, o]) => o.marken.slice(1).flatMap((m, i) => {
  const a = o.marken[i], ab = Math.min(a.t + a.halten, Math.max(a.t, m.t - 0.1)), p = o.weg.filter((w) => w.t >= ab - 1e-6 && w.t <= m.t + 1e-6), l = p.slice(1).reduce((s, w, j) => s + Math.hypot(...w.ort.map((x, k) => x - p[j].ort[k])), 0)
  const v = checkSpeed(m.gang, l / (m.t - ab), assetSpec(o.form).speedScale)
  return l < 0.05 || v.ok ? [] : [{ id, abschnitt: i, gang: m.gang, ist: v.impliedSpeed, art: v.kind }]
}))

const flussMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { dort: { value: new THREE.Matrix4() }, kamera: { value: new THREE.Matrix4() }, ding: { value: 0 }, frei: { value: 0 }, hoch: { value: 1 } },
  vertexShader: 'attribute vec3 nach; uniform float frei; uniform mat4 dort, kamera; varying vec4 hier, fahrt, eigen; varying float z;\nvoid main() {\nvec4 p = vec4(position, 1.0), q = frei > 0.5 ? vec4(nach, 1.0) : p;\n#ifdef USE_INSTANCING\np = instanceMatrix * p; q = instanceMatrix * q;\n#endif\nmat4 sicht = projectionMatrix * viewMatrix; hier = sicht * modelMatrix * p; fahrt = kamera * modelMatrix * p; eigen = sicht * dort * q; z = -(viewMatrix * modelMatrix * p).z; gl_Position = hier;\n}',
  fragmentShader: 'uniform float ding, hoch; varying vec4 hier, fahrt, eigen; varying float z;\nfloat weg(vec4 b) { return b.w > 0.01 ? length((b.xy / b.w - hier.xy / hier.w) * vec2(0.5, 0.5 * hoch)) : 0.0; }\nvoid main() { gl_FragColor = vec4(weg(fahrt), weg(eigen), z, ding); }'
})
const zuSehen = (m) => { for (; m; m = m.parent) if (!m.visible) return false; return true }
/** Path of every pixel up to the next frame, in frame widths, computed from depth and position of every mesh: [from the camera, from itself, distance, 1 person or animal / 0.95 thing / 0.5 floor / 0 empty] */
function wegBild(film) {
  const w = 96, h = Math.max(16, Math.round(96 * B.h / B.w)), dt = 1 / B.szene.fps, ab = Math.max(0, Math.min(film, B.szene.dauer - dt)), dort = new Map(), figur = new Set(), frei = new Set(), k = B.kamera
  if (Math.abs(B.wegbild?.ab - ab) < 1e-7) { stelle(ab); return B.wegbild }
  stelle(ab + dt)
  for (const d of B.dinge) for (const m of d.meshes) {
    if (/^(skelett$|person\.|animal\.)/.test(d.o.form)) figur.add(m)
    if (!zuSehen(m)) { dort.set(m, null); continue } // gone in the next frame: its points are from who knows when, it counts as still
    dort.set(m, m.matrixWorld.clone())
    if (d.leib || d.statisten || m.userData.regt) { // skin (including that of the extras), cloth and leaves are deformed on the CPU: pass along the points of the next frame
      const g = m.geometry, p = g.attributes.position.array; if (!g.attributes.nach) g.setAttribute('nach', new THREE.BufferAttribute(new Float32Array(p.length), 3).setUsage(THREE.DynamicDrawUsage))
      g.attributes.nach.array.set(p); g.attributes.nach.needsUpdate = true; frei.add(m)
    }
  }
  flussMat.uniforms.kamera.value.multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse); flussMat.uniforms.hoch.value = B.h / B.w
  stelle(ab)
  const netze = [B.boden, ...dort.keys()]
  for (const m of netze) m.onBeforeRender = (_r, _s, _k, _g, mat) => { if (mat !== flussMat) return; mat.uniforms.dort.value.copy(dort.get(m) ?? m.matrixWorld); mat.uniforms.frei.value = frei.has(m) ? 1 : 0; mat.uniforms.ding.value = figur.has(m) ? 1 : dort.has(m) ? 0.95 : 0.5; mat.uniformsNeedUpdate = true }
  const roh = ohneFeste(() => { B.renderer.setClearAlpha(0); return mitMaterial(flussMat, () => { B.renderer.setClearColor(0x000000, 0); return lies(w, h, THREE.FloatType) }) })
  B.renderer.setClearColor(0x000000, 1); for (const m of netze) m.onBeforeRender = () => {}
  return B.wegbild = { roh, w, h, dt, ab }
}
const REGT = 0.003 // frame widths per second, below this a point stands still
/** Image motion in frame widths per second:
 *  kamera: mean over all surfaces, motiv: mean of the moving surface (at least 2 % of the frame), flaeche: its share, tiefe: mean distance, breite: frame width there in metres, vorn: share closer than half the distance. */
function bildbewegung(film) {
  const { roh, w, h, dt } = wegBild(film), k = B.kamera
  let kamera = 0, motiv = 0, flaeche = 0, n = 0; const z = []
  for (let i = 0; i < roh.length; i += 4) { if (!roh[i + 3]) continue; n++; z.push(roh[i + 2]); kamera += roh[i]; const v = roh[i + 1] / dt; if (roh[i + 3] > 0.9 && v > REGT) { motiv += v; flaeche++ } }
  z.sort((a, b) => a - b); const tiefe = z[z.length >> 1] ?? 0
  return { kamera: n ? kamera / n / dt : 0, motiv: motiv / Math.max(flaeche, 0.02 * w * h), flaeche: flaeche / (w * h), tiefe, vorn: z.filter((x) => x < tiefe / 2).length / (w * h), breite: 2 * tiefe * Math.tan(k.fov * Math.PI / 360) * B.w / B.h }
}

/** For choosing the frame rate: pixels per frame at 1152 width, per frame the 95th percentile of the area, of that the 95th over all frames.
 *  This way a fast arm and a short pan count too. As in bildbewegung, only what moves counts for the subject, and at least 2 % of the frame. */
const p95 = (l, n = l.length) => [...l].sort((a, b) => a - b)[Math.ceil(0.95 * n) - 1 - (n - l.length)] ?? 0 // n beyond the length: the rest stands still
const fluss = (reihe = flussreihe()) => Object.fromEntries(['kamera', 'motiv'].map((k) => [k, +(p95(reihe.map((x) => x[k])) * 1152).toFixed(2)]))
const SICHTBAR = 0.02 // frame widths per second: the same threshold as in the measurement on real film (schnittpruefung.js)
/** Who moves how much, in frame widths per second: [mean of the moving surface, its share of the frame] for figures, things and everything beyond 1.5 times the distance of the main figure. kamera: mean over the frame. */
function verteilt(roh, w, h, dt, fern) {
  const s = { figuren: [0, 0], dinge: [0, 0], hinten: [0, 0], eigen: [0, 0] }, dazu = (k, v) => { s[k][0] += v; s[k][1]++ }; let kamera = 0, n = 0
  for (let i = 0; i < roh.length; i += 4) {
    if (!roh[i + 3]) continue
    kamera += roh[i] / dt; n++
    const v = roh[i + 1] / dt; if (roh[i + 3] < 0.9 || v < SICHTBAR) continue
    dazu('eigen', v); dazu(roh[i + 2] > 1.5 * fern ? 'hinten' : roh[i + 3] > 0.97 ? 'figuren' : 'dinge', v)
  }
  return { kamera: n ? kamera / n : 0, ...Object.fromEntries(Object.entries(s).map(([k, [v, m]]) => [k, [v / Math.max(m, 0.02 * w * h), m / (w * h)]])) }
}
/** Per frame: kamera and motiv as above in frame widths, plus for cuts: pull of the camera through the frame [x, y], step of the main figure in the world [x, z] in metres, share of the frame closer than half the distance to the main figure. */
function flussreihe(nebenbei) {
  const { fps, bilder } = B.szene, k = B.kamera, haupt = hauptdinge()[0], aus = [], orte = []
  for (let i = bilder - 2; i >= 0; i--) { // from the end: the next frame is then already posed
    nebenbei?.(i + 1)
    const { roh, w, h, dt } = wegBild(i / fps), kamera = [], motiv = [], z = []
    for (let j = 0; j < roh.length; j += 4) if (roh[j + 3]) { kamera.push(roh[j]); if (roh[j + 3] > 0.9) { z.push(roh[j + 2]); if (roh[j + 1] > REGT * dt) motiv.push(roh[j + 1]) } }
    const da = haupt?.wurzel.visible ? haupt.kopf ? kopfMasse(haupt).v : new THREE.Box3().setFromObject(haupt.wurzel).getCenter(new THREE.Vector3()) : null
    const weit = da ? -da.clone().applyMatrix4(k.matrixWorldInverse).z : 0, fern = weit > 0.3 ? weit : 5
    orte[i] = da
    const m = new THREE.Vector3(0, 0, -fern).applyMatrix4(k.matrixWorld).applyMatrix4(flussMat.uniforms.kamera.value)
    aus[i] = { budget: verteilt(roh, w, h, dt, fern), kamera: p95(kamera), motiv: p95(motiv, Math.max(motiv.length, Math.round(0.02 * w * h))), kameraweg: [m.x / 2, m.y / 2 * B.h / B.w], motivweg: [0, 0], vorn: z.filter((x) => x < fern / 2).length / (w * h) }
    if (orte[i + 1] && da) aus[i].motivweg = [orte[i + 1].x - da.x, orte[i + 1].z - da.z]
  }
  nebenbei?.(0)
  return aus
}
/** Does grasping lead an arm whose joints are set? The half second before and after counts too, that is how long hin() in leib.js pulls. */
const fuehrtArm = (d, g) => !g.hand && [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].some((k) => d.gesetzt?.(Math.max(0, g.t + k / 10))[1]?.some((w, i) => w > 0.1 && [3, 5].includes(i - (g.seite === 'Left' ? 0 : 1))))
/** How far the hand stays from the target when grasping: [{id: thing or, where there is none, the person, wer, t: film time, rest: m, statt: grasping leads an arm whose joints are set}]. Only grips that lie in this shot. */
const griffReste = () => B.dinge.flatMap((d) => [...(d.leib?.griffe ?? []).filter((g) => g.rest !== undefined), ...(d.leib?.tritte ?? []).filter((g) => g.rest).map((g) => ({ ...g, mit: d.o.an, fest: true, fuss: true }))].map((g) => ({ id: g.mit ?? d.id, wer: d.id, ...(g.fest ? { fest: true } : {}), ...(g.fuss ? { fuss: true } : {}), t: B.szene.zeitkurve ? dyn.filmzeit(B.szene.zeitkurve, g.t) : g.t, rest: g.rest, ...(fuehrtArm(d, g) ? { statt: true } : {}) }))).filter((g) => g.t > -1e-6 && g.t < B.szene.dauer + 1e-6)
/** All measurements of the check in one pass from the last frame to the first, so each is posed only once. zeiten: for messe(), effekte: for messeEffekte(), in s. wer: walkers whose limbs are needed. */
function pruefung({ zeiten, effekte, wer }) {
  const { fps } = B.szene, aus = { kameras: [], punkte: Object.fromEntries(wer.map((id) => [id, []])), messungen: [], wirkung: [] }, offen = [...zeiten], wirkt = [...effekte], tief = tiefenproben(), proben = []
  aus.reihe = flussreihe((i) => {
    aus.kameras[i] = kameraBei(i / fps); for (const id of wer) aus.punkte[id][i] = punkte(id, i / fps)
    if (tief.has(i)) proben.push(probeTiefe(i))
    const ab = i ? (i - 0.5) / fps : -1
    while (wirkt.at(-1) > ab) aus.wirkung.unshift(messeEffekte(wirkt.pop()))
    while (offen.at(-1) > ab) aus.messungen.unshift(messe(offen.pop()))
  })
  return { ...aus, griffe: griffReste(), fluss: fluss(aus.reihe), tiefe_m: tiefenbereich(proben) }
}
/** Things with "muss", otherwise people with tags. */
function hauptdinge() {
  const da = B.dinge.filter((d) => !d.o.schwarm && d.o.tags.length)
  return [da.filter((d) => d.o.tags.some((g) => g.muss && g.art !== 'ton')), da.filter((d) => d.kopf)].find((l) => l.length) ?? []
}

/** Rotation of a skeleton, 0 faces -z as for all shapes: shoulders, otherwise walking direction, otherwise 0. */
function drehungSkelett(d, t) {
  const s = d.gebaut.schultern(t); if (s !== null) return s
  const k = kursSkelett(d, t, null); return k === null ? 0 : k + Math.PI
}

/** From which side does the camera look at the thing? Degrees, 0 from the front, 90 from the right. */
function seiteVon(d, t) {
  const w = (d.skelett ? drehungSkelett(d, t) : d.wurzel.rotation.y) + Math.PI - Math.atan2(B.kamera.position.x - d.wurzel.position.x, B.kamera.position.z - d.wurzel.position.z)
  return Math.round(Math.atan2(Math.sin(w), Math.cos(w)) / RAD)
}

/** Place and full rotation on which attached things hang: they tip and roll along. */
function traeger(u, lage, t) {
  const e = lage.get(u.id), kursAls = (w) => new THREE.Quaternion().setFromAxisAngle(HOCH, w)
  if (u.skelett) return { ort: new THREE.Vector3(e.position.x, e.position.y, e.position.z), dreh: kursAls(drehungSkelett(u, t)) }
  if (u.o.schwarm) return { ort: new THREE.Vector3(...stand(u.id, t).ort), dreh: kursAls(stand(u.id, t).kurs) }
  u.neige.updateWorldMatrix(true, false)
  return { ort: new THREE.Vector3().setFromMatrixPosition(u.neige.matrixWorld), dreh: u.neige.getWorldQuaternion(new THREE.Quaternion()) }
}

const HOCH = new THREE.Vector3(0, 1, 0), NULL = new THREE.Vector3()
function stelleEffekte(lage, zeit, film) {
  // the near plane cuts away what lies in front of it: if it lies entirely inside the shape, every pixel starts inside it
  const { near, fov, aspect, position, quaternion } = B.kamera, y = near * Math.tan(fov * Math.PI / 360), x = y * aspect
  const ebene = [[0, 0], [-x, -y], [x, -y], [-x, y], [x, y]].map(([a, b]) => new THREE.Vector3(a, b, -near).applyQuaternion(quaternion).add(position))
  for (const d of B.effekte) {
    const t = d.lampe ? film : zeit, e = d.lampe || !d.e.handlung ? d.e : { ...d.e, ...d.e.handlung }, p = phase(e, t), ort = new THREE.Vector3(...e.ort), dreh = new THREE.Quaternion()
    if (e.an) {
      const x = B.nach.get(e.an), u = traeger(x, lage, t), p = e.teil && koerperteil(x, e.teil, t)
      ort.applyQuaternion(u.dreh).add(p ? p.ort : u.ort); dreh.copy(u.dreh)
    }
    if (d.lampe) { d.lampe.position.copy(ort); d.kraft = kraft(e, t); continue }
    const r = radius(e, t), l = e.laenge * r / e.radius[1] // the shape grows as a whole
    d.da = p !== null && r > 1e-3
    if (weit(e)) { // without a place: a pane across in front of the camera, where the layer begins. What is closer lies in front of it
      const ab = e.tiefe?.[0] ?? 0, z = Math.max(ab, 1.01 * near), h = 1.05 * z * Math.tan(fov * Math.PI / 360)
      d.netz.position.set(0, 0, -z).applyQuaternion(quaternion).add(position); d.netz.quaternion.copy(quaternion); d.netz.scale.set(h * aspect, h, 1); d.kameraIn = d.da && ab <= near; d.anschnitt = false; continue
    }
    d.netz.position.copy(ort); d.netz.quaternion.copy(dreh).multiply(d.dreh)
    const lang = ['kegel', 'strahl', 'saeule'].includes(e.form) ? l : r, wolke = d.glatt && { t, saat: d.saat }
    if (!wolke) d.netz.scale.set(r, lang, r)
    else if (d.da) {
      const a = d.netz.geometry.attributes.position, g = d.glatt
      for (let i = 0; i < a.count; i++) a.setXYZ(i, ...beule(e.form, [g[3 * i] * r, g[3 * i + 1] * lang, g[3 * i + 2] * r], r, l, wolke))
      a.needsUpdate = true; d.netz.geometry.computeVertexNormals()
    }
    const zurueck = d.netz.quaternion.clone().invert(), drin = (p) => innen(e.form, p.clone().sub(ort).applyQuaternion(zurueck).toArray(), r, l, wolke)
    d.kameraIn = d.da && (drin(position) || ebene.every(drin)); d.anschnitt = d.da && ebene.some(drin)
    d.nebel.position.copy(position); d.nebel.scale.setScalar(1.2 * Math.hypot(near, x, y)) // must also lie behind the near plane in the frame corners
    const fest = d.da && steht(e, t)
    d.soll = [fest && !d.kameraIn, fest && d.kameraIn]; zeige(d)
  }
}
const zeige = (d) => { const da = !B.versteckt.has(d); d.netz.visible = da && d.soll[0]; d.nebel.visible = da && d.soll[1] }
/** Computes without these fixed effects, even if posing is redone in the process. */
function ohne(liste, tu) {
  const neu = liste.filter((d) => !B.versteckt.has(d))
  for (const d of neu) { B.versteckt.add(d); zeige(d) }
  try { return tu() } finally { for (const d of neu) { B.versteckt.delete(d); zeige(d) } }
}
/** For instance to measure what they cover. */
const ohneFeste = (tu) => ohne(B.feste, tu)
/** This is how the base sees it: without everything that only a later stage paints (fahrplan.js). Applies to colour, depth, outlines and light. */
const ohneSpaete = (tu) => ohne(B.spaete, tu)
/** Is there, at this point in time, something by shape that is only painted later? Otherwise both versions are equal. */
const spaetDa = (film) => { const t = zeitAn(film); return B.spaete.some(({ e: x }) => { const e = x.handlung ? { ...x, ...x.handlung } : x; return steht(e, t) && radius(e, t) > 1e-3 }) }

function stelleDing(d, lage, t) {
  {
    if (d.skelett) { d.gebaut.stelle(t, () => kursSkelett(d, t, Math.PI), regungSkelett(d, t)); return }
    if (d.o.schwarm) return stelleSchwarm(d, t)
    const e = lage.get(d.id)
    d.wurzel.position.set(e.position.x, e.position.y, e.position.z)
    d.wurzel.rotation.set(0, d.verfolgt ? kurs(d.id, t) : e.heading, 0)
    stelleNeige(d, d.spur ? Math.min(t, d.start) : t)
    if (d.gebaut.code) d.gebaut.stelle?.(t, umfeld(d, t))
    if (d.lebt) return stelleLebendig(d, e, t)
    const gang = !d.verfolgt && d.o.pose ? d.o.pose : e.gait
    const o = {}
    for (const [k, w] of Object.entries(d.o.gelenke ?? {})) o[k] = w * Math.PI / 180
    for (const [k, w] of Object.entries(e.joints ?? {})) o[k] = (o[k] ?? 0) + w
    const schritt = GAITS[gang].strideLength * Math.max(d.o.groesse, 0.2)
    d.gebaut.animate?.({ gait: gang, phase: schritt > 0 ? (e.distanceTravelled / schritt) % 1 : 0, speed: schnell(d, e, t), distance: e.distanceTravelled, time: t, overrides: o, ...fliegend(d, e, t) })
  }
}
/** Attached things sit firmly on the visible carrier, also in curves. After that pendulum and physics. */
function haenge(d, lage, t) {
  if (d.o.schwarm && !['gruppe', 'treiben', 'kreisen'].includes(d.o.schwarm.art)) return
  if (haengt(d, t) && !anTeil(d, lage, t)) {
    const { ort, dreh } = traeger(B.nach.get(d.o.an), lage, t)
    d.wurzel.position.fromArray(d.an).applyQuaternion(dreh).add(ort); d.wurzel.quaternion.copy(dreh).multiply(new THREE.Quaternion().setFromAxisAngle(HOCH, d.o.blick * RAD))
  }
  if (d.o.schwarm && d.o.schwarm.art !== 'gruppe') d.wurzel.rotation.set(0, 0, 0) // what flies or drifts goes along but does not tip
  if (d.pendel || frei(d, t)) schwinge(d, t)
}
/** Checks whether someone including their shadow can be in frame. Whoever stands off to the side is not posed: in a street that is every second one. */
function blickfeld(luft = 2) {
  if (B.lichter.length) return () => true // an explosion casts shadows into the frame from everywhere
  const k = B.kamera, ebenen = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse)).planes, { x, y, z } = B.sonne.richtung, l = 2 / Math.max(y, 0.08), p = new THREE.Vector3(), q = new THREE.Vector3()
  return (o) => {
    if (o.isBox3) return ebenen.every((e) => { let weit = -Infinity; for (let i = 0; i < 16; i++) weit = Math.max(weit, e.distanceToPoint(p.set(i & 1 ? o.max.x : o.min.x, i & 2 ? o.max.y : o.min.y, i & 4 ? o.max.z : o.min.z).addScaledVector(q.set(-x, -y, -z), i & 8 ? Math.max(0, p.y) / Math.max(y, 0.08) : 0))); return weit > -luft })
    o.updateWorldMatrix(true, false); p.setFromMatrixPosition(o.matrixWorld); q.set(p.x - x * l, p.y, p.z - z * l); p.y += 0.9; return ebenen.every((e) => Math.max(e.distanceToPoint(p), e.distanceToPoint(q)) > -luft)
  } // margin in m for body, sky light and lamps
}
/** Poses everything at a point in time. If it is already there, it costs nothing. leicht: without skin, cloth, leaves, water and effects. That is enough for camera, places and joints, and it costs a fraction. */
function stelle(film, leicht = false) {
  if (Math.abs(film - B.steht) < 1e-7 || (leicht && Math.abs(film - B.leicht) < 1e-7)) return
  B.steht = B.leicht = NaN; lebt()
  const t = zeitAn(film), s = B.ev.evaluate(t), lage = new Map(s.entities.map((e) => [e.entityId, e]))
  for (const d of B.dinge) stelleDing(d, lage, t)
  for (const d of B.reihe) { haenge(d, lage, t); if (d.leib) leicht ? lb.stelleKnochen(d.leib, t) : verkoerpert(d, t, film) }
  for (const d of B.dinge) { d.wurzel.visible = daIst(d, t); if (d.leib) d.leib.gruppe.visible = d.wurzel.visible; }
  const c = kameraLage(s, t), k = B.kamera
  k.position.set(c.position.x, c.position.y, c.position.z)
  const z = blick(t, c.position) ?? c
  z.pan -= rand(film) * RAD
  k.rotation.set(z.tilt, z.pan, c.roll, 'YXZ')
  if (B.stoesse.length) { const r = dyn.kameraStoss(B.stoesse, t, [c.position.x, c.position.y, c.position.z], B.szene.seed); k.position.add(new THREE.Vector3(r.dx, r.dy, r.dz)); k.position.y = Math.max(0.05, k.position.y); k.rotation.set(z.tilt + r.dtilt, z.pan + r.dpan, c.roll + r.droll, 'YXZ') }
  k.fov = 2 * Math.atan(Math.tan(horizontalFov('super35', c.focalLength) / 2) / (B.w / B.h)) * 180 / Math.PI
  k.updateProjectionMatrix()
  k.updateMatrixWorld(true)
  const nah = blickfeld(); for (const d of B.dinge) for (const x of d.statisten ?? []) if ((x.leib.gruppe.visible = d.wurzel.visible && x.huelle.visible && nah(x.huelle)) && !leicht) lb.stelleStatist(x.leib, t)
  if (!leicht) { stelleEffekte(lage, t, film); stelleWetter(t); stelleBiegsame(t); for (const d of B.dinge) if (d.regt && (!d.umriss || nah(d.umriss))) d.regt(t, k.position); stelleSonne() }
  B.scene.updateMatrixWorld(true); k.updateMatrixWorld(true)
  if (![...k.matrixWorld.elements, ...B.dinge.flatMap((d) => d.wurzel.matrixWorld.elements)].every(Number.isFinite)) throw new Error('position is not a number at ' + film + ' s')
  B.leicht = film; if (!leicht) B.steht = film
}

function ziel(w, h, typ, samples = 0) {
  const key = [w, h, typ, samples].join()
  if (!B.ziele.has(key)) B.ziele.set(key, new THREE.WebGLRenderTarget(w, h, { type: typ, samples, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace }))
  return B.ziele.get(key)
}
const kippe = (roh, w, h, k = 1) => { // row 0 upward, k channels
  const aus = new roh.constructor(w * h * k)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < k; c++) aus[(y * w + x) * k + c] = roh[((h - 1 - y) * w + x) * 4 + c]
  return aus
}
/** Numbers, depth and paths know no light: the shadow map stays as it is. */
function ohneSchatten(tu) { const s = B.renderer.shadowMap; s.autoUpdate = false; try { return tu() } finally { s.autoUpdate = true } }
function lies(w, h, typ = THREE.UnsignedByteType) {
  const rt = ziel(w, h, typ), aus = typ === THREE.FloatType ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4)
  B.renderer.setRenderTarget(rt); B.renderer.clear(); ohneSchatten(() => B.renderer.render(B.scene, B.kamera))
  B.renderer.readRenderTargetPixels(rt, 0, 0, w, h, aus); B.renderer.setRenderTarget(null)
  return aus
}
/** One number per pixel: 0 background or floor, otherwise number of the object, followed by the fixed effects. Row 0 at the top. */
function nummern(w, h) {
  B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.boden.material = B.schwarz
  const aus = mitFlaechen((d) => d.nummer, (d) => d.zahl, () => kippe(lies(w, h), w, h))
  B.boden.material = B.bodenMat; B.scene.background = B.himmel
  return aus
}
/** Pixels that each of these things would have without all others: {index: count}. All in one tiled image, because reading back is what costs, not drawing. */
function alleine(liste, w, h) {
  const aus = {}, je = Math.max(1, Math.floor(4096 / w)), sicht = B.dinge.map((d) => d.wurzel.visible)
  B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.boden.visible = false
  ohneFeste(() => mitFlaechen((d) => d.nummer, (d) => d.zahl, () => {
    for (let ab = 0; ab < liste.length; ab += 128) {
      const teil = liste.slice(ab, ab + 128), rt = ziel(w * Math.min(je, 128), h * Math.ceil(128 / je), THREE.UnsignedByteType)
      rt.scissorTest = true
      teil.forEach((i, n) => {
        B.dinge.forEach((d, j) => { d.wurzel.visible = j === i && sicht[j] })
        const x = (n % je) * w, y = Math.floor(n / je) * h; rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h)
        B.renderer.setRenderTarget(rt); B.renderer.clear(); ohneSchatten(() => B.renderer.render(B.scene, B.kamera))
      })
      const breite = rt.width, hoch = h * Math.ceil(teil.length / je), roh = new Uint8Array(breite * hoch * 4)
      B.renderer.readRenderTargetPixels(rt, 0, 0, breite, hoch, roh); B.renderer.setRenderTarget(null)
      teil.forEach((i, n) => { const x0 = (n % je) * w, y0 = Math.floor(n / je) * h; let s = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (roh[(y * breite + x) * 4] === i + 1) s++; aus[i] = s })
    }
  }))
  B.dinge.forEach((d, j) => { d.wurzel.visible = sicht[j] }); B.boden.visible = true; B.scene.background = B.himmel
  return aus
}
/** Glass counts neither in depth nor in masks. */
function ohneGlas(tu) {
  const sicht = B.glas.map((m) => m.visible); B.glas.forEach((m) => { m.visible = false })
  try { return tu() } finally { B.glas.forEach((m, i) => { m.visible = sicht[i] }) }
}
function mitFlaechen(ding, fest, tu) {
  const vorher = B.feste.map((d) => d.netz.material)
  for (const d of B.dinge) for (const m of d.meshes) m.material = ding(d)
  for (const d of B.feste) d.netz.material = d.nebel.material = fest(d)
  try { return ohneGlas(tu) } finally {
    for (const d of B.dinge) d.meshes.forEach((m, i) => { m.material = d.normal[i] })
    B.feste.forEach((d, i) => { d.netz.material = d.nebel.material = vorher[i] })
  }
}
/** Bit field: bit i means effect i (huelle, fixed) is in front of the objects here. `nr`: number mask of the same frame at the same size. */
function bitfeld(w, h, nr) {
  const aus = new Uint8Array(w * h)
  if (B.spaete.some((d) => d.netz.visible || d.nebel.visible) && B.formen.some((d) => d.da && !d.spaet)) { // what the base paints also applies where something later stands in front of it
    const alle = B.formen; try { B.formen = alle.filter((d) => !d.spaet); ohneSpaete(() => bitfeld(w, h)).forEach((x, i) => { aus[i] |= x }); B.formen = alle.filter((d) => d.spaet); bitfeld(w, h, nr).forEach((x, i) => { aus[i] |= x }) } finally { B.formen = alle }
    return aus
  }
  for (const d of B.formen) {
    if (!d.da) continue
    const bit = 1 << d.bit, fest = d.netz.visible || d.nebel.visible
    if (fest) { nr ??= nummern(w, h); for (let i = 0; i < aus.length; i++) if (nr[i] === d.nr) aus[i] |= bit; continue }
    if (d.kameraIn) { for (let i = 0; i < aus.length; i++) aus[i] |= bit; continue }
    const alt = d.netz.material
    B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.boden.material = B.schwarz; d.netz.visible = true
    const m = mitFlaechen(() => B.verdeckt, () => B.verdeckt, () => { d.netz.material = B.huellMat; return kippe(lies(w, h), w, h) })
    d.netz.visible = false; d.netz.material = alt; B.boden.material = B.bodenMat; B.scene.background = B.himmel
    for (let i = 0; i < aus.length; i++) if (m[i] > 127) aus[i] |= bit
  }
  return aus
}
/** Own depth of an effect, as if nothing else were there: at the top its nearest surface, below that its farthest. 16 bit, 1 far to 65535 near within the depth range of the scene, 0 = it is not here.
 *  Also applies to "huelle" and in the phase abklingen, so whenever the effect stage needs it. null if it is currently not there. */
function effektTiefe(d, w, h) {
  if (!d.da) return null
  const aus = new Uint16Array(2 * w * h), [nah, fern] = B.bereich, [ab, bis] = d.e.tiefe ?? [0, Infinity], wert = (z) => 1 + Math.round(65534 * Math.min(1, Math.max(0, (1 / z - 1 / fern) / (1 / nah - 1 / fern)))), ferne = B.renderer.state.buffers.depth, k = B.kamera, ebenen = k.layers.mask, sicht = d.netz.visible, drin = d.kameraIn
  if (weit(d.e)) { aus.fill(drin ? 65535 : wert(ab), 0, w * h); aus.fill(wert(bis), w * h); return new Uint8Array(aus.buffer) }
  d.netz.layers.enable(1); d.netz.visible = true; k.layers.set(1); tiefeMat.uniforms.roh.value = 1
  let vorn, hinten
  try {
    vorn = mitMaterial(tiefeMat, () => kippe(lies(w, h, THREE.FloatType), w, h))
    ferne.setClear(0); tiefeMat.depthFunc = THREE.GreaterDepth
    hinten = mitMaterial(tiefeMat, () => kippe(lies(w, h, THREE.FloatType), w, h))
  } finally { ferne.setClear(1); tiefeMat.depthFunc = THREE.LessEqualDepth; tiefeMat.uniforms.roh.value = 0; k.layers.mask = ebenen; d.netz.layers.disable(1); d.netz.visible = sicht }
  for (let i = 0; i < w * h; i++) {
    if (!(hinten[i] > 0)) continue
    // the view hits a closed shape twice. Only once means: the near plane is inside it, the effect starts in front of the lens
    aus[i] = drin || (d.anschnitt && hinten[i] - vorn[i] < 1e-4) ? 65535 : wert(vorn[i]); aus[w * h + i] = wert(hinten[i])
  }
  return new Uint8Array(aus.buffer)
}
/** Illumination by the light effects on a neutral surface, linear, floating point. null if none is currently lit. */
function licht(w, h) {
  const an = B.lichter.filter((d) => d.kraft > 0)
  if (!an.length) return null
  const rt = ziel(w, h, THREE.HalfFloatType, 4), roh = new Uint16Array(w * h * 4), hell = [], schatten = B.feste.map((d) => d.netz.castShadow)
  B.scene.traverse((x) => { if (x.isLight && x.visible) hell.push(x) })
  hell.forEach((x) => { x.visible = false }); B.feste.forEach((d) => { d.netz.castShadow = false })
  for (const d of an) { d.lampe.visible = true; d.lampe.intensity = 1; d.lampe.color.setRGB(...d.linear.map((x) => x * d.kraft * d.e.staerke), THREE.LinearSRGBColorSpace) }
  B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.boden.material = B.weiss
  mitFlaechen(() => B.weiss, () => B.staub, () => {
    B.renderer.setRenderTarget(rt); B.renderer.clear(); B.renderer.render(B.scene, B.kamera)
    B.renderer.readRenderTargetPixels(rt, 0, 0, w, h, roh); B.renderer.setRenderTarget(null)
  })
  B.boden.material = B.bodenMat; B.scene.background = B.himmel
  an.forEach((d) => { d.lampe.visible = false }); hell.forEach((x) => { x.visible = true }); B.feste.forEach((d, i) => { d.netz.castShadow = schatten[i] })
  return Float32Array.from(roh, (x) => THREE.DataUtils.fromHalfFloat(x))
}
/** Lays the light effects onto a finished image, same calculation as python/licht.py. */
function beleuchte(g, x, y, w, h) {
  const e = licht(w, h)
  if (!e) return
  const b = g.getImageData(x, y, w, h), d = b.data
  for (let i = 0; i < d.length; i++) {
    const E = i % 4 < 3 ? e[(h - 1 - Math.floor(i / 4 / w)) * w * 4 + i % (4 * w)] : 0
    if (!(E > 0)) continue
    const alt = (d[i] / 255) ** 2.2, luft = 1 - alt
    d[i] = 255 * (alt + luft * (1 - Math.exp(-(alt + 0.04) * E / Math.max(luft, 1e-3)))) ** (1 / 2.2)
  }
  g.putImageData(b, x, y)
}
function mitMaterial(mat, tu) {
  B.scene.background = null; B.renderer.setClearColor(0x000000, 1); B.scene.overrideMaterial = mat
  try { return ohneGlas(tu) } finally { B.scene.overrideMaterial = null; B.scene.background = B.himmel }
}
const b64 = (u8) => { if (u8.toBase64) return u8.toBase64(); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s) }
/** The image of the canvas as RGBA, row 0 at the bottom. */
const leinwand = () => { const g = B.renderer.getContext(), x = new Uint8Array(B.w * B.h * 4); g.readPixels(0, 0, B.w, B.h, g.RGBA, g.UNSIGNED_BYTE, x); return x }
const png = () => B.renderer.domElement.toDataURL('image/png').slice(22)

const GELENKTIEFE = [192, 128]
/** Per person the joints in frame: [x, y (share, origin top left), 1 free to see | 0 hidden or outside]. For the acceptance check of the video. */
function gelenke(t) {
  stelle(t); tiefeMat.uniforms.roh.value = 1
  const [w, h] = GELENKTIEFE, z = kippe(ohneFeste(() => mitMaterial(tiefeMat, () => lies(w, h, THREE.FloatType))), w, h), aus = {}, v = new THREE.Vector3(); tiefeMat.uniforms.roh.value = 0
  for (const d of B.dinge) if (d.leib && d.leib.gruppe.visible) aus[d.id] = Object.fromEntries(Object.entries(lb.gelenkOrte(d.leib)).map(([n, p]) => {
    const fern = -v.set(...p).applyMatrix4(B.kamera.matrixWorldInverse).z; v.set(...p).project(B.kamera)
    const x = (v.x + 1) / 2, y = (1 - v.y) / 2, drin = fern > 0.05 && x >= 0 && x < 1 && y >= 0 && y < 1, davor = drin ? z[Math.floor(y * h) * w + Math.floor(x * w)] : 0
    return [n, [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4, drin && (davor === 0 || davor > fern - 0.17) ? 1 : 0]]
  }))
  return aus
}
/** The depth range applies to the whole shot, otherwise the map flickers. */
const tiefenproben = () => new Set(Array.from({ length: 13 }, (_, i) => Math.round((B.szene.bilder - 1) * i / 12)))
function probeTiefe(nr) {
  stelle(nr / B.szene.fps); tiefeMat.uniforms.roh.value = 1
  // fixed effects do not count: a new effect should not change the depth outside its shape
  const z = ohneFeste(() => mitMaterial(tiefeMat, () => lies(192, 128, THREE.FloatType))); tiefeMat.uniforms.roh.value = 0
  let nah = Infinity, fern = 0; for (let j = 0; j < z.length; j += 4) if (z[j] > 0) { nah = Math.min(nah, z[j]); fern = Math.max(fern, z[j]) }
  return [nah, fern]
}
/** [near, far] in m. proben: what pruefung() has already measured, otherwise it is posed here. */
function tiefenbereich(proben) {
  if (B.bereich) return B.bereich
  proben ??= [...tiefenproben()].reverse().map(probeTiefe)
  const n = Math.min(...proben.map((x) => x[0])), nah = Number.isFinite(n) ? n : 1
  return B.bereich = [nah, Math.max(nah + 0.5, Math.min(Math.max(...proben.map((x) => x[1])) || 30, 80))]
}

function kaesten(d) {
  if (d.o.schwarm || d.o.kulisse || !d.wurzel.visible) return [] // sets clear away by themselves whatever would intersect
  if (d.leib?.selbst) return lb.kapseln(d.leib).map(({ mitte, halb, achse }) => { // motion file or grips lead the body, the mannequin then stands elsewhere
    const dreh = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(HOCH, achse)), obb = new OBB(mitte, halb, new THREE.Matrix3().setFromMatrix4(dreh))
    return { welt: new THREE.Box3(halb.clone().negate(), halb.clone()).applyMatrix4(dreh.setPosition(mitte)), obb, instanz: false, modell: null }
  })
  return (d.puppe ?? d.meshes).filter((m) => m.visible && !m.userData.zusatz).map((m) => {
    m.geometry.boundingBox ?? m.geometry.computeBoundingBox()
    const welt = new THREE.Box3().copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)
    const obb = new OBB().fromBox3(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)
    m.geometry.boundingBox.getCenter(obb.center).applyMatrix4(m.matrixWorld) // Three.js only moves the centre instead of rotating it along
    return { welt, obb, instanz: !!m.isInstancedMesh, modell: /^(ding|code)\./.test(d.o.form) ? m : null }
  }).filter((k) => !k.instanz)
}
/** Exactly over the vertices: the box around a rotated wheel would otherwise seem to reach into the floor. */
function tiefster(d, welt) {
  if (welt.isEmpty()) return 0
  if (welt.min.y > -0.05 && welt.min.y < 0.05) return welt.min.y
  let y = Infinity; const v = new THREE.Vector3()
  if (d.leib?.selbst) { const k = d.leib.k; for (const n of ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Hips', 'Head']) y = Math.min(y, k.gelenkOrt(n)[1] - ({ ToeBase: 0.02, Foot: 0.075, Hand: 0.03, Hips: 0.1, Head: 0.02 }[n.replace(/Left|Right/, '')]) * k.mass); return y }
  for (const m of d.puppe ?? d.meshes) { if (!m.visible || m.isInstancedMesh || m.userData.zusatz) continue
    const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) y = Math.min(y, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).y) }
  return Number.isFinite(y) ? y : 0
}
const enger = (o, r) => { const k = o.clone(); k.halfSize.subScalar(r).max(new THREE.Vector3(0.001, 0.001, 0.001)); return k }
/** A finished model is a mesh with seat, hollows and gaps: only when a triangle reaches into the box do the two intersect. */
function ragt({ modell }, { center, halfSize, rotation }) {
  if (!modell) return true
  const hin = new THREE.Matrix4().setFromMatrix3(rotation).setPosition(center).invert().multiply(modell.matrixWorld), raum = new THREE.Box3(halfSize.clone().negate(), halfSize), grob = raum.clone().applyMatrix4(hin.clone().invert())
  const { index, attributes: { position } } = modell.geometry, d = new THREE.Triangle(), ecken = [d.a, d.b, d.c], b = new THREE.Box3()
  for (let i = 0; i < index.count; i += 3) {
    ecken.forEach((e, k) => e.fromBufferAttribute(position, index.getX(i + k)))
    if (!grob.intersectsBox(b.setFromPoints(ecken))) continue // cheap, in the model's space
    for (const e of ecken) e.applyMatrix4(hin)
    if (raum.intersectsTriangle(d)) return true
  }
  return false
}

/** Centre of the head in the world, its height in metres and its distance along the view axis. */
function kopfMasse(d) {
  const m = d.kopf.netz
  m.geometry.boundingBox ?? m.geometry.computeBoundingBox()
  const k = new THREE.Box3().copy(m.geometry.boundingBox), v = k.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld)
  const hoch = k.getSize(new THREE.Vector3()).y * new THREE.Vector3().setFromMatrixScale(m.matrixWorld).y
  return { v, hoch, fern: -v.clone().applyMatrix4(B.kamera.matrixWorldInverse).z }
}

/** Height of the head relative to the frame height, null without a head in frame. */
function kopfhoehe(d) {
  if (!d.kopf) return null
  const { v, hoch, fern } = kopfMasse(d)
  v.project(B.kamera)
  return fern > 0.05 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? hoch / (2 * fern * Math.tan(B.kamera.fov * Math.PI / 360)) : null
}

/** How much of the head is missing from the frame (0..1)? null if the body leaves the frame sideways or is barely there. */
function kopfAnschnitt(d, anteil) {
  if (!d.kopf || anteil < 0.01) return null
  const { v, hoch, fern } = kopfMasse(d); if (!(fern > 0.05)) return null
  const k = hoch / (2 * fern * Math.tan(B.kamera.fov * Math.PI / 360)), p = v.clone().project(B.kamera), leib = (d.puppe ?? d.meshes)[0].getWorldPosition(new THREE.Vector3()).lerp(v, 0.4).project(B.kamera)
  if (Math.abs(leib.x) > 0.9) return null
  const drin = (m, h) => Math.max(0, Math.min(1, m + h) - Math.max(-1, m - h)) / (2 * h)
  return { hoch: k, fehlt: 1 - drin(p.y, k) * drin(p.x, 0.8 * k / B.kamera.aspect) }
}

/** Per person for auftrag.json: where they look, where the head sits, how far the body reaches into the frame. null without a pixel. */
function sicht(t) {
  const w = 384, h = Math.max(32, Math.round(384 * B.h / B.w))
  stelle(t)
  const da = new Set(nummern(w, h)), aus = {}
  B.dinge.forEach((d, i) => {
    if (!d.skelett && !d.o.form.startsWith('person.')) return
    aus[d.id] = null
    if (!d.kopf || !da.has(i + 1)) return
    const fuesse = punkte(d.id, t), { v: kopf, hoch, fern } = kopfMasse(d), k = B.kamera
    if (!(fern > 0.05)) return
    const halb = Math.tan(k.fov * Math.PI / 360), rund = (x) => Math.round(x * 1000) / 1000 + 0
    // angle to the sight line camera → head, in the horizontal
    const vorn = new THREE.Vector3(0, 0, -1).transformDirection(d.kopf.teile.matrixWorld)
    let x = k.position.x - kopf.x, z = k.position.z - kopf.z
    if (Math.hypot(x, z) < 1e-6) { x = Math.sin(k.rotation.y); z = Math.cos(k.rotation.y) }
    const blick = Math.round(Math.atan2(vorn.x * z - vorn.z * x, vorn.x * x + vorn.z * z) * 180 / Math.PI)
    const fuss = fuesse.fussL && fuesse.fussR ? new THREE.Vector3(...fuesse.fussL).add(new THREE.Vector3(...fuesse.fussR)).multiplyScalar(0.5) : new THREE.Vector3(kopf.x, d.wurzel.position.y, kopf.z)
    const scheitel = kopf.clone().sub(fuss).setLength(hoch / 2).add(kopf), p = new THREE.Vector3()
    let bis = 0
    for (let n = 0; n <= 100; n++) { // lowest point of the axis crown → feet that is still within the crop
      p.copy(scheitel).lerp(fuss, n / 100)
      const tief = -p.clone().applyMatrix4(k.matrixWorldInverse).z
      p.project(k)
      if (tief > 0.05 && Math.abs(p.y) <= 1 && Math.abs(p.x) <= 1 + 0.25 / (tief * halb * k.aspect)) bis = n / 100
    }
    const bild = kopf.clone().project(k)
    aus[d.id] = { blick: blick === -180 ? 180 : blick + 0, kopf: [rund((bild.x + 1) / 2), rund((1 - bild.y) / 2), rund(hoch / (2 * fern * halb))], bis }
  })
  return aus
}

/** Share of the frame per shape, greatest illumination over all lights. */
function messeEffekte(t) {
  stelle(t)
  const w = 384, h = Math.max(32, Math.round(384 * B.h / B.w)), aus = {}
  if (B.formen.some((d) => d.da)) { const m = bitfeld(w, h); for (const d of B.formen) if (d.da) aus[d.e.id] = m.reduce((s, x) => s + (x >> d.bit & 1), 0) / m.length }
  for (const d of B.lichter) { // every light on its own, otherwise a bright one hides a useless one
    if (!(d.kraft > 0)) continue
    const alle = B.lichter; B.lichter = [d]
    const e = licht(w, h); B.lichter = alle
    let max = 0; for (let i = 0; i < e.length; i++) if (i % 4 < 3) max = Math.max(max, e[i])
    aus[d.e.id] = max
  }
  return { t, effekte: aus, kameraIn: B.feste.filter((d) => d.nebel.visible).map((d) => d.e.id) }
}

function messe(t) {
  const fluss = bildbewegung(t)
  stelle(t)
  const w = 192, h = Math.max(32, Math.round(192 * B.h / B.w)), alle = nummern(w, h), zahl = new Array(B.dinge.length + B.feste.length + 1).fill(0)
  for (const n of alle) zahl[n]++
  const feste = B.feste.filter((d) => d.netz.visible || d.nebel.visible), frei = feste.length ? ohneFeste(() => nummern(w, h)) : alle, allePixel = B.dinge.map(() => 0), weg = B.dinge.map(() => ({}))
  if (feste.length) frei.forEach((n, i) => { if (!n) return; allePixel[n - 1]++; if (alle[i] !== n) { const e = feste.find((d) => d.nr === alle[i])?.e.id; if (e) weg[n - 1][e] = (weg[n - 1][e] ?? 0) + 1 } })
  const k = B.dinge.map((d) => kaesten(d)), ecke = new THREE.Vector3(), objekte = {}, teile = kulissenSicht(w, h)
  const traeger = k.map((x, i) => B.dinge[i].teile?.map(({ welt }) => ({ welt })) ?? x) // on a set something may stand
  const solo = alleine(B.dinge.flatMap((d, i) => d.wurzel.visible && (d.o.tags.length || d.o.genau === 'exakt') ? [i] : []), w, h) // rendered alone: how much would be visible without occlusion
  B.dinge.forEach((d, i) => {
    const allein = d.o.tags.length || d.o.genau === 'exakt' ? solo[i] ?? 0 : null
    const welt = k[i].reduce((b, x) => b.union(x.welt), new THREE.Box3())
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, hinten = 0
    for (let e = 0; e < 8 && !welt.isEmpty(); e++) {
      ecke.set(e & 1 ? welt.max.x : welt.min.x, e & 2 ? welt.max.y : welt.min.y, e & 4 ? welt.max.z : welt.min.z)
      if (ecke.clone().applyMatrix4(B.kamera.matrixWorldInverse).z > -0.05) hinten++
      ecke.project(B.kamera); x0 = Math.min(x0, ecke.x); x1 = Math.max(x1, ecke.x); y0 = Math.min(y0, ecke.y); y1 = Math.max(y1, ecke.y)
    }
    const innen = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) * Math.max(0, Math.min(1, y1) - Math.max(-1, y0)), ganz = (x1 - x0) * (y1 - y0)
    objekte[d.id] = {
      bild: zahl[i + 1] / alle.length, frei: allein === null ? null : allein ? zahl[i + 1] / allein : 0,
      imBild: d.o.schwarm ? null : hinten === 8 ? 0 : hinten ? null : ganz > 0 ? innen / ganz : 0, // behind the camera is also not in frame
      fern: welt.isEmpty() ? null : welt.distanceToPoint(B.kamera.position), unten: tiefster(d, welt), hoehe: d.wurzel.position.y, grund: d.grund, kopf: kopfhoehe(d), anschnitt: kopfAnschnitt(d, zahl[i + 1] / alle.length),
      hoch: hinten || welt.isEmpty() ? null : (y1 - y0) / 2, einzel: groesstes(d), seite: seiteVon(d, t), // height as share of the frame height, camera side as "seite" in fahrten.js
      verdeckt: Object.fromEntries(Object.entries(weg[i]).map(([e, n]) => [e, n / allePixel[i]])) // share that a fixed effect takes away
    }
    if (d.teile) Object.assign(objekte[d.id], { fern: d.teile.length ? Math.min(...d.teile.map((t) => t.welt.distanceToPoint(B.kamera.position))) : null, teile: sichtbareTeile(d, teile.get(d)) })
  })
  const beruehrt = [], traegt = new Set(), cam = B.kamera.position, kameraIn = []
  B.dinge.forEach((a, i) => {
    if (k[i].some((x) => enger(x.obb, -0.08).containsPoint(cam) && ragt(x, new OBB(cam, new THREE.Vector3(0.08, 0.08, 0.08))))) kameraIn.push(a.id)
    B.dinge.forEach((b, j) => {
      if (i === j || b.o.an === a.id) return // attached things do not carry their carrier
      const boden = (d, x, auf) => d.o.form.startsWith('env.') && x.welt.max.y <= objekte[auf.id].unten + 0.25 // floor slab of a set: one stands on it
      for (const x of k[i]) for (const y of traeger[j]) if (!traegt.has(a.id) && x.welt.min.y - 0.06 < y.welt.max.y && x.welt.max.y > y.welt.min.y && x.welt.min.x < y.welt.max.x && x.welt.max.x > y.welt.min.x && x.welt.min.z < y.welt.max.z && x.welt.max.z > y.welt.min.z) traegt.add(a.id)
      const steht = a.o.auf === b.id || b.o.auf === a.id ? 0.05 : 0.02 // on a curved seat nothing lies completely flat
      for (const x of k[i]) for (const y of k[j]) {
        if (j > i && x.welt.intersectsBox(y.welt) && !boden(a, x, b) && !boden(b, y, a) && enger(x.obb, 0.02).intersectsOBB(enger(y.obb, 0.02)) && ragt(x, enger(y.obb, steht)) && ragt(y, enger(x.obb, steht))) { beruehrt.push([a.id, b.id]); return }
      }
    })
  })
  for (const g of griffReste()) if (objekte[g.id] && Math.abs(g.t - t) < 0.3) objekte[g.id].griffRest = Math.max(objekte[g.id].griffRest ?? 0, g.rest)
  const r = B.kamera.rotation
  return { t, fluss, objekte, beruehrt, traegt: [...traegt], kameraIn, kamera: { ort: cam.toArray(), pan: r.y, tilt: r.x, fov: B.kamera.fov } }
}

/** Length of the largest piece in frame as share of the frame height, for a swarm one of the many: whether a bird can be recognised is not told by the area of all together. Animals measured on the mesh, so in flight the wingspan counts. Large own things: undefined. */
function groesstes(d) {
  const { form, schwarm, groesse } = d.o, tier = istTier(form), fest = MASSE[form] && Math.max(...MASSE[form].slice(0, 3))
  if (!d.wurzel.visible || (!tier && !fest) || !(tier || schwarm || (form.startsWith('code.') && fest * groesse < 1.5))) return undefined
  const p = new THREE.Vector3(), hoch = 2 * Math.tan(B.kamera.fov * Math.PI / 360), netzlang = (g) => { const b = new THREE.Box3(); g.traverse((m) => { if (m.isMesh) b.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position)) }); return Math.max(...b.getSize(new THREE.Vector3()).toArray()) }
  return Math.max(0, ...(schwarm ? d.gebaut.teile.filter((k) => k.huelle.visible).map((k) => [k.huelle, k.gebaut.group, k.huelle.scale.y]) : [[d.wurzel, d.gebaut.group, groesse]]).map(([h, g, mal]) => {
    const lang = (tier ? netzlang(g) : fest) * mal, fern = -p.setFromMatrixPosition(h.matrixWorld).applyMatrix4(B.kamera.matrixWorldInverse).z; p.applyMatrix4(B.kamera.projectionMatrix)
    return fern > 0.05 && (!schwarm || (Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1)) ? lang / (hoch * fern) : 0 // "bild" alone already says whether it can be seen: the feet may be below the frame edge
  }))
}

/** Report a crossing of the axis only when the camera changes, not when the figures walk past each other. */
function achsen() {
  const p = B.doc.scene.entities.filter((e) => e.assetId.startsWith('person.')).slice(0, 2).map((e) => e.id), ks = B.szene.kamera.schluessel
  const richtung = (t) => { const [a, b] = p.map((id) => B.lage(id, t)); return [b.x - a.x, b.z - a.z] }
  if (p.some((id) => B.szene.objekte[id]?.schwarm)) return [] // for a crowd there is no axis
  return B.ev.lineCrossings().filter((x) => { const u = richtung(ks[x.fromMark - 1].t), v = richtung(ks[x.toMark - 1].t); return u[0] * v[0] + u[1] * v[1] > 0 })
}

const kameraBei = (t) => { stelle(t, true); const r = B.kamera.rotation; return { t, ort: B.kamera.position.toArray(), pan: r.y, tilt: r.x, roll: r.z, mm: SENSOR / (2 * Math.tan(B.kamera.fov * RAD / 2) * B.w / B.h), riss: Math.abs(rand(t)) > 0.5 } }
/** World points of feet, hands, head, hips: basis for the motion measures. */
const punkte = (id, t) => { stelle(t, true); return glieder(B.nach.get(id.split('.')[0]), zeitAn(t)) }
/** Overview image for the LLM: every shape from the front at an angle, with dimensions. The arrow on the floor shows where it faces at blick 0, one square is 1 m. */
function formenBild(ids, spalten = Math.min(6, Math.ceil(Math.sqrt(ids.length * 1.3)))) {
  const w = 210, h = 170, fuss = 28, c = document.createElement('canvas'), g = c.getContext('2d')
  c.width = w * spalten; c.height = (h + fuss) * Math.ceil(ids.length / spalten)
  raeume(); const renderer = zeichner(w * 2, h * 2)
  const masse = {}, kamera = new THREE.PerspectiveCamera(28, w / h, 0.01, 2000), kasten = new THREE.Box3(), mitte = new THREE.Vector3(), weit = new THREE.Vector3()
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle'
  ids.forEach((id, i) => {
    const scene = new THREE.Scene(), sonne = new THREE.DirectionalLight(0xffffff, 2.2), { group } = forme(id); scene.background = new THREE.Color(0xd4d4d4)
    group.traverse((m) => { if (m.isSprite || m.isLight) m.visible = false; for (const mat of [m.material ?? []].flat()) if (mat.color) { const l = 0.3 * mat.color.r + 0.59 * mat.color.g + 0.11 * mat.color.b; mat.color.setRGB(l, l, l) } })
    if (id.startsWith('ding.')) group.traverse((m) => { if (m.isMesh) m.material = m.userData.stoff }) // finished models show what they look like
    scene.add(group); scene.updateMatrixWorld(true); kasten.makeEmpty(); group.traverse((m) => { if (m.isMesh) kasten.expandByObject(m) })
    kasten.getCenter(mitte); kasten.getSize(weit); masse[id] = [weit.x, weit.y, weit.z, mitte.x, kasten.min.y, mitte.z]
    const r = weit.length() / 2, offen = id.startsWith('env.'), ab = r / Math.sin(14 * RAD) * (offen ? 0.92 : 1.02), feld = Math.ceil(r * 1.5) + 1
    scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.5), sonne); sonne.position.set(-3, 6, -5)
    const gitter = new THREE.GridHelper(2 * feld, 2 * feld, 0x999999, 0xb4b4b4); gitter.position.y = Math.min(0, kasten.min.y) - 0.002; if (r > 0.25) scene.add(gitter)
    scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(mitte.x, gitter.position.y + 0.01 * r, kasten.min.z), r * 0.55, 0xd02020, r * 0.22, r * 0.16))
    kamera.position.set(-0.55, offen ? 0.95 : 0.5, -0.8).normalize().multiplyScalar(ab).add(mitte); kamera.near = ab / 100; kamera.far = ab * 10; kamera.lookAt(mitte); kamera.updateProjectionMatrix()
    renderer.render(scene, kamera)
    const x = (i % spalten) * w, y = Math.floor(i / spalten) * (h + fuss); g.drawImage(renderer.domElement, x, y, w, h)
    g.fillStyle = '#000'; g.font = 'bold 12px sans-serif'; g.fillText(id, x + 4, y + h + 8); g.font = '11px sans-serif'; g.fillText(weit.toArray().map((v) => +v.toFixed(2)).join(' × ') + ' m' + (vornHinten(id) ? ', front at the back' : ''), x + 4, y + h + 21)
    g.strokeStyle = '#888'; g.strokeRect(x + 0.5, y + 0.5, w, h + fuss)
  })
  return { png: c.toDataURL('image/png').slice(22), masse }
}

/** Positions, deformed points, camera and lights of whole frames. The path per pixel needs both neighbours, yet every frame is posed only once. */
function halte(nr) {
  if (B.gehalten.has(nr)) return B.gehalten.get(nr)
  stelle(nr / B.szene.fps)
  const { matrixWorld, projectionMatrix, fov } = B.kamera, x = { netze: new Map(), sicht: [], kamera: matrixWorld.clone(), bild: projectionMatrix.clone(), fov, lichter: B.lichter.map((d) => [d, d.kraft, d.lampe.position.clone()]), farben: farbStand(B.dinge) }
  B.scene.traverse((m) => { x.sicht.push([m, m.visible]) }); B.scene.traverseVisible((m) => { if (m.isMesh || m.isBone) x.netze.set(m, { m: m.matrixWorld.clone(), p: m.userData.verformt ? m.geometry.attributes.position.array.slice() : null }) })
  for (const n of B.gehalten.keys()) if (Math.abs(n - nr) > 2) B.gehalten.delete(n)
  B.gehalten.set(nr, x); return x
}
const mische = (ziel, a, b, c, x, y, z) => { for (let i = 0; i < ziel.length; i++) ziel[i] = x * a[i] + y * b[i] + z * c[i] }
/** The same for point lists, own function: mixed array types slow it down to a tenth. */
function mischePunkte(ziel, a, b, c, x, y, z) { for (let i = 0; i < ziel.length; i++) ziel[i] = x * a[i] + y * b[i] + z * c[i] }
const zeichneWeg = (mat, w, h) => ohneFeste(() => mitMaterial(mat, () => { B.renderer.setClearColor(0x000000, 0); return lies(w, h, THREE.FloatType) }))
/** Path and light sources of a frame (optik.js) from held frames: a curve through this one and its two neighbours, at the edge through the last three. Afterwards the stage is posed nowhere. */
function wegAus(nr) {
  const n = B.szene.bilder - 1, t = nr / B.szene.fps, k = B.kamera, lage = new THREE.Matrix4(), mitte = n < 2 ? nr : Math.min(n - 1, Math.max(1, nr)), [a, b, c] = [-1, 0, 1].map((o) => halte(n < 2 ? nr : mitte + o)), hier = halte(nr)
  B.steht = B.leicht = NaN
  const stelle = (z) => {
    const u = z * B.szene.fps - mitte, x = u * (u - 1) / 2, y = 1 - u * u, w = u * (u + 1) / 2
    for (const [m, h] of hier.netze) {
      const [p, q, r] = [a, b, c].map((s) => s.netze.get(m) ?? h); mische(m.matrixWorld.elements, p.m.elements, q.m.elements, r.m.elements, x, y, w)
      if (h.p) { const g = m.geometry.attributes.position; mischePunkte(g.array, p.p, q.p, r.p, x, y, w); g.needsUpdate = true }
    }
    mische(lage.elements, a.kamera.elements, b.kamera.elements, c.kamera.elements, x, y, w); lage.decompose(k.position, k.quaternion, k.scale); k.scale.set(1, 1, 1); k.fov = hier.fov
    mische(k.projectionMatrix.elements, a.bild.elements, b.bild.elements, c.bild.elements, x, y, w); k.projectionMatrixInverse.copy(k.projectionMatrix).invert(); k.updateMatrixWorld(true)
  }
  for (const [m, da] of hier.sicht) m.visible = da
  for (const [d, kraft, ort] of hier.lichter) { d.kraft = kraft; d.lampe.position.copy(ort) }
  farbSetze(hier.farben); B.scene.matrixWorldAutoUpdate = false
  try { const x = weg(B, t, { stelle, rendere: zeichneWeg }); return { bewegung: packe(x), optik: lichter(B, x) } } finally { B.scene.matrixWorldAutoUpdate = true; B.renderer.setClearColor(0x000000, 1) }
}

const farbbild = (t, wahl) => { const x = rohfarbe(B, t, stelle, wahl); B.steht = B.leicht = NaN; return x }
/** Passes of a frame, each as bytes. nimm: how clay and normals come off the canvas. */
function bild(t, paesse, max = 1, gamma = 2.2, nimm) {
  if (paesse.some((p) => /^(tiefe|effekt-)/.test(p))) tiefenbereich()
  stelle(t); const aus = {}, [w, h] = [B.w, B.h]
  if (paesse.includes('clay')) { B.renderer.render(B.scene, B.kamera); aus.clay = nimm() }
  if (paesse.includes('normalen')) mitMaterial(normalMat, () => { B.renderer.render(B.scene, B.kamera); aus.normalen = nimm() })
  if (paesse.includes('tiefe')) {
    [tiefeMat.uniforms.nah.value, tiefeMat.uniforms.fern.value] = B.bereich
    aus.tiefe = mitMaterial(tiefeMat, () => kippe(lies(w, h), w, h))
  }
  for (const p of paesse) if (p.startsWith('effekt-')) { const x = effektTiefe(B.formen.find((d) => 'effekt-' + d.e.id === p), ...[w, h].map((n) => Math.round(n / TEILER))); if (x) aus[p] = x }
  const nr = paesse.includes('masken') && nummern(w, h)
  if (nr) aus.masken = nr
  if (paesse.includes('effekte')) aus.effekte = bitfeld(w, h, nr || undefined)
  if (paesse.includes('bewegung')) {
    const x = weg(B, t, { stelle, rendere: zeichneWeg })
    B.renderer.setClearColor(0x000000, 1); aus.bewegung = packe(x); aus.optik = lichter(B, x)
  }
  if (paesse.includes('licht')) { const e = licht(w, h); if (e) aus.licht = kippe(new Uint8Array(e.map((x) => Math.round(255 * Math.min(1, x / max) ** (1 / gamma)))), w, h, 3) }
  // the same without later effects. If none is there right now, they are the same bytes
  const grund = paesse.filter((p) => p.endsWith('-ohne')).map((p) => p.slice(0, -5))
  if (grund.length) { const x = spaetDa(t) ? ohneSpaete(() => bild(t, grund, max, gamma, nimm)) : aus; for (const p of grund) if (x[p]) aus[p + '-ohne'] = x[p] }
  return aus
}

/** Set poses as fixed points for the motion stage: per action point in time all rotations on the fully posed body, T-pose is the zero rotation as in Kimodo.
 *  A pose holds as long as with "exakt": over "halten", at the last waypoint until the end, "gelenke" on the figure throughout, at the first already from 0, each with one point per second.
 *  A waypoint without angles is also an instruction: whoever stands there lets the arms hang until "halten" is over. Otherwise the model would raise them too early.
 *  ganz: with both feet on the floor or with set legs the whole body applies. Whoever lifts a foot on the spot, for instance when turning round, holds both hands, whoever walks only the set ones. The steps remain the model's business. Hips without shoe sole, Kimodo stands barefoot. */
function posenVon(d) {
  const { o } = d, steht = (t) => eile(d.id, t) < 0.3, rund = (x) => Math.round(x * 1e5) / 1e5, hat = (g) => !!g && Object.keys(g).length > 0, w = o.marken ?? o.weg, zeiten = []
  const dazu = (t) => { t = t < B.dauer + 1e-6 ? Math.min(t, B.dauer) : t; if (t <= B.dauer && zeiten.every((z) => Math.abs(z - t) > 0.02)) zeiten.push(t) }, spanne = (a, b) => { const n = Math.max(0, Math.ceil(b - a - 0.3)); for (let i = 0; i <= n; i++) dazu(a + (n ? (b - a) * i / n : 0)) }
  if (hat(o.gelenke) || w.some((p) => hat(p.gelenke))) w.forEach(({ t, halten = 0, gelenke }, i) => {
    if (hat(gelenke)) spanne(i ? t : 0, i === w.length - 1 ? Math.max(B.dauer, t) : t + halten); else if (steht(t)) { dazu(t); if (halten > 0.3) dazu(t + halten) }
  })
  if (hat(o.gelenke)) for (let t = 0; t < B.dauer; t++) if (zeiten.every((z) => Math.abs(z - t) > 0.4)) zeiten.push(t)
  // whoever briefly raises the arm while walking gets one point with a hanging arm 0.6 s before and after. Without them the model keeps both hands up the whole time
  const locker = new Map(), eigens = new Set(), arm = (g, s) => Object.keys(g ?? {}).some((n) => /^(shoulder|elbow)/.test(n) && n.match(/[LR]/)[0] === s[0])
  for (const s of ['Left', 'Right']) if (!arm(o.gelenke, s)) {
    const oben = [] // [from, to]: two points in a row with a set arm are a held gesture
    w.forEach((p, i) => { if (!arm(p.gelenke, s)) return; const e = i === w.length - 1 ? B.dauer : p.t + (p.halten ?? 0); if (i && arm(w[i - 1].gelenke, s)) oben.at(-1)[1] = e; else oben.push([p.t, e]) })
    for (const t of oben.flatMap(([a, e]) => [a - 0.6, e + 0.6]).map((t) => Math.round(t * 1e4) / 1e4)) if (t > 0 && t <= B.dauer && !steht(t) && d.gesetzt(t)[1][11] < 0.5 && oben.every(([a, e]) => t < a - 0.55 || t > e + 0.55)) {
      const da = zeiten.find((x) => Math.abs(x - t) <= 0.02), z = da ?? t; if (da === undefined) { zeiten.push(t); eigens.add(t) } locker.set(z, [...locker.get(z) ?? [], s])
    }
  }
  const haengend = (s, t) => (locker.get(t) ?? []).flatMap((seite) => { // rest position is the T-pose: arm down, forearm slightly forward, bent when running
    const q = (...x) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...x)), brust = new THREE.Quaternion(...s.Chest.dreh), ab = q(0, 0, seite === 'Left' ? -1.36 : 1.36)
    const ober = brust.clone().multiply(ab), unter = brust.clone().multiply(q(eile(d.id, t) > 2.1 * (o.groesse ?? 1) ? -1.4 : -0.25, 0, 0)).multiply(ab), wie = { Shoulder: brust, Arm: ober }
    return Object.keys(s).filter((n) => n.startsWith(seite) && /^(Shoulder|Arm|ForeArm|Hand)/.test(n.slice(seite.length))).map((n) => [n, (wie[n.slice(seite.length)] ?? unter).toArray().map(rund)])
  })
  const haltung = (t) => {
    stelle(B.szene.zeitkurve ? dyn.filmzeit(B.szene.zeitkurve, t) : t) // the stage is posed in film time
    const s = lb.alle(d.leib), fest = d.gesetzt(t)[1], weit = (a, b) => Math.hypot(...s[a].ort.map((x, c) => x - s[b].ort[c])), still = steht(t)
    return { t, ...(eigens.has(t) ? { locker: true } : {}), ganz: (still && Math.abs(s.LeftFoot.ort[1] - s.RightFoot.ort[1]) < 0.03) || fest[11] > 0.5, haende: ['Left', 'Right'].filter((seite, i) => still || locker.get(t)?.includes(seite) || Math.max(fest[3 + i], fest[5 + i]) > 0.5),
      huefte: s.Hips.ort.map((x, c) => rund(c === 1 ? x - d.leib.k.sohle : x)), bein: rund(weit('LeftLeg', 'LeftShin') + weit('LeftShin', 'LeftFoot')), dreh: Object.fromEntries([...Object.entries(s).map(([n, { dreh }]) => [n, dreh.map(rund)]), ...haengend(s, t)]) }
  }
  zeiten.sort((a, b) => a - b)
  const zwischen = zeiten.slice(1).flatMap((b, i) => { const a = zeiten[i]; return b - a > 0.3 && b - a < 3 ? [0.25, 0.5, 0.75].map((u) => a + (b - a) * u) : [] })
  return { posen: zeiten.map(haltung), zwischen: zwischen.map(haltung) } // between: this is how the engine would get from pose to pose, a stock for the motion stage
}
/** What happens between the waypoints, in words for the motion stage. With "posen" someone may also just stand there: whoever hardly moves from the spot does not walk, and whoever squats on the spot does not walk crouched. */
function gangarten(d) {
  const w = d.o.marken ?? d.o.weg; if (fuehrung(d.o) !== 'posen') return { punkte: w.map((p) => p.t), gaenge: w.slice(1).map((p) => p.gang), steht: w[0].halten > 0.3 || w[0].t > 0.3 }
  const weit = (t) => B.ev.evaluate(t).entities.find((e) => e.entityId === d.id).distanceTravelled, amPlatz = (g) => g === 'crouch' ? 'hocke' : RUHE.includes(g) ? g : 'stand', n = w.length - 1
  if (n < 1) return { punkte: [0, B.dauer], gaenge: [amPlatz(w[0]?.gang ?? d.o.pose)], steht: false }
  const m = w.slice(1).map((p, i) => weit(p.t) - weit(w[i].t)), kurz = (i) => m[i] < 0.3 && m[i] < 0.3 * (w[i + 1].t - w[i].t)
  const ruht = (i) => m[i] < 0.05 * (w[i + 1].t - w[i].t), rueckt = (i) => i >= 0 && i < n && kurz(i) && !ruht(i)
  const platz = (i) => { if (ruht(i)) return true; if (!kurz(i)) return false; let a = i, b = i + 1; while (rueckt(a - 1)) a--; while (rueckt(b)) b++ // densely set points together are one path. Whoever only sways or shifts while doing so is standing
    return w.slice(a, b + 1).every((p) => Math.hypot(...p.ort.map((x, k) => x - w[a].ort[k])) < 0.3) }
  const akte = [], akt = (t, g) => { while (akte.at(-1)?.[0] > t - 0.01) akte.pop(); if (akte.at(-1)?.[1] !== g) akte.push([t, g]) } // if "halten" reaches to the next point, no section remains in between
  for (let i = 0; i < n; i++) {
    const { t, halten = 0, gang, durch } = w[i], p = w[i + 1], hier = amPlatz(gang), los = t + halten, ab = i ? t : 0
    if (platz(i)) { akt(ab, hier); akt((Math.min(los, p.t) + p.t) / 2, amPlatz(p.gang)) }
    else if (los < p.t && (i ? halten > 0.3 && hier !== 'stand' : los > 0.3 && !durch)) { akt(ab, hier); akt(los, p.gang) } // bewegung.py finds ordinary stops from the path
    else akt(ab, p.gang)
  }
  const ende = amPlatz(w[n].gang), bleibt = ende !== 'stand' && B.dauer - w[n].t > 0.3; if (bleibt) akt(w[n].t, ende); else while (akte.length > 1 && akte.at(-1)[0] > w[n].t - 0.01) akte.pop()
  return { punkte: [...akte.map(([t]) => t), bleibt ? B.dauer : w[n].t], gaenge: akte.map(([, g]) => g), steht: false }
}
const pakete = new Map() // number → address of the file, until lauf.js has it
/** A freely written thing alone, in its colours: four sides, top, at an angle next to a person, plus the motion over time. */
function dingBild(d, { sekunden = 4, werte } = {}) {
  raeume(); kenneCode({ [d.name]: d })
  const g = baueCode(d, { saat: dyn.saat(1, d.name), werte }), fps = 24, zeiten = Array.from({ length: Math.round(sekunden * fps) + 1 }, (_, i) => i / fps)
  pruefeLauf(g, zeiten, (t) => ({ weit: 2 * t, tempo: 2 }))
  const w = 300, h = 260, fuss = 20, reihen = g.stelle ? 2 : 1, c = document.createElement('canvas'), z = c.getContext('2d'); c.width = 3 * w; c.height = (h + fuss) * 2 * reihen
  const renderer = zeichner(w * 2, h * 2), scene = new THREE.Scene(), kasten = new THREE.Box3(), mitte = new THREE.Vector3(), weit = new THREE.Vector3(), kamera = new THREE.PerspectiveCamera(28, w / h, 0.01, 4000)
  scene.background = new THREE.Color(0xd4d4d4); scene.add(g.group, new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.5)); const sonne = new THREE.DirectionalLight(0xffffff, 2.3); scene.add(sonne)
  { const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45; p.dispose() } // metal reflects, otherwise it would be black here
  for (const t of g.stelle ? Array.from({ length: 13 }, (_, i) => sekunden * i / 12) : [0]) { g.stelle?.(t, { weit: 2 * t, tempo: 2 }); scene.updateMatrixWorld(true); kasten.expandByObject(g.group, true) }
  kasten.getCenter(mitte); kasten.getSize(weit); const r = Math.max(0.02, weit.length() / 2), feld = Math.ceil(r * 1.5) + 1
  const gitter = new THREE.GridHelper(2 * feld, 2 * feld, 0x999999, 0xb4b4b4); gitter.position.y = Math.min(0, kasten.min.y) - 0.002; if (r > 0.25 && r < 60) scene.add(gitter)
  const mensch = buildAsset('person.man').group; mensch.traverse((m) => { if (m.isMesh) m.material = new THREE.MeshLambertMaterial({ color: 0x9aa4b0 }); if (m.isSprite) m.visible = false }); mensch.position.set(kasten.max.x + 0.5, 0, kasten.min.z); mensch.visible = false; scene.add(mensch) // stands to the left of it in the first frame, never in front
  const ecken = (k) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? k.max.x : k.min.x, i & 2 ? k.max.y : k.min.y, i & 4 ? k.max.z : k.min.z)), dabei = kasten.clone().union(new THREE.Box3().setFromObject(mensch))
  z.fillStyle = '#fff'; z.fillRect(0, 0, c.width, c.height); z.textBaseline = 'middle'
  const blick = (nr, name, richtung, t = 0, mass) => {
    g.stelle?.(t, { weit: 2 * t, tempo: 2 }); mensch.visible = !!mass && r > 0.3; const rahmen = mensch.visible ? dabei : kasten, ziel = rahmen.getCenter(new THREE.Vector3()), hin = new THREE.Vector3(...richtung).normalize()
    kamera.up.set(0, 1, 0); if (richtung[1] > 5) kamera.up.set(0, 0, -1)
    const rechts = kamera.up.clone().cross(hin).normalize(), hoch = hin.clone().cross(rechts), tan = Math.tan(14 * RAD) // so close that every corner is just still in frame
    const ab = 1.06 * Math.max(0.05, ...ecken(rahmen).map((e) => { e.sub(ziel); return e.dot(hin) + Math.max(Math.abs(e.dot(rechts)) / (tan * w / h), Math.abs(e.dot(hoch)) / tan) }))
    kamera.position.copy(hin).multiplyScalar(ab).add(ziel); kamera.near = ab / 200; kamera.far = ab * 10; kamera.lookAt(ziel); kamera.updateProjectionMatrix(); sonne.position.copy(kamera.position).sub(ziel).add(new THREE.Vector3(-ab * 0.5, ab * 0.8, 0)); sonne.target.position.copy(ziel); sonne.target.updateMatrixWorld()
    scene.updateMatrixWorld(true); renderer.render(scene, kamera)
    const x = (nr % 3) * w, y = Math.floor(nr / 3) * (h + fuss); z.drawImage(renderer.domElement, x, y, w, h); if (nr < 6) for (const k of Object.keys(d.griffe ?? {})) { // grips are seen nowhere else
      const p = g.teile[k].getWorldPosition(new THREE.Vector3()).project(kamera), a = x + (p.x + 1) / 2 * w, b = y + (1 - p.y) / 2 * h
      z.strokeStyle = '#e0218a'; z.lineWidth = 1.5; z.beginPath(); z.arc(a, b, 4, 0, 7); z.stroke(); if (nr === 1 || nr === 2) { z.font = '11px sans-serif'; z.fillStyle = '#e0218a'; z.fillText(k, Math.min(a + 6, x + w - z.measureText(k).width - 3), b) } }
    z.lineWidth = 1; z.fillStyle = '#000'; z.font = '12px sans-serif'; z.fillText(name, x + 5, y + h + 10); z.strokeStyle = '#888'; z.strokeRect(x + 0.5, y + 0.5, w, h + fuss)
  }
  blick(0, 'front angle, person 1.9 m', [-0.7, 0.45, -1], 0, true); blick(1, 'front (-z)', [0, 0.05, -1]); blick(2, 'right (+x)', [1, 0.05, 0]); blick(3, 'back', [0, 0.05, 1]); blick(4, 'left', [-1, 0.05, 0]); blick(5, 'top, front is up', [0, 10, 0.001])
  if (g.stelle) for (let i = 0; i < 6; i++) { const t = sekunden * i / 5; blick(6 + i, 't = ' + t.toFixed(1) + ' s', [-0.7, 0.45, -1], t) }
  const aus = { png: c.toDataURL('image/png').slice(22), zahlen: g.zahlen, hinweise: g.hinweise }
  scene.environment.dispose(); scene.traverse((m) => { m.geometry?.dispose() }); return aus
}

window.regie = {
  formenBild,
  dingBild: (...x) => mitDatei(() => dingBild(...x)),
  /** Builds a thing alone and poses it a few times, so that a hang gets a name. */
  probe: (d, zeiten) => mitDatei(() => { const g = baueCode(d, { saat: 1 }); for (const t of zeiten) g.stelle?.(t, {}) }),
  /** Program → data as JSON. liste: models from the stock, frei: things next to the file, both only for mass(). */
  daten: (text, wo, liste, frei) => { ladeDinge(liste); kenneCode(frei); try { return daten(text, wo) } catch (e) { throw new Error('SZENE ' + e.message.replace(/\n/g, ' ')) } },
  /** marke: name of this setup, stelltHin(marke) brings it back. behalte: how many stages stay in memory. */
  stelltHin,
  baue(szene, bewegungen, marke, behalte = 0) {
    const k = mitDatei(() => baue(szene, bewegungen)); Object.assign(B, { steht: NaN, leicht: NaN, eigen: new Set(B.scene.children) })
    if (marke) { B.marke = marke; buehnen.set(marke, B) }
    while (buehnen.size > behalte) buehnen.delete(buehnen.keys().next().value)
    return { tempo: wegTempo(szene), achse: achsen(), ...k }
  },
  /** Short English text per set from what is actually in the camera at the given times. */
  kulissen(ts) {
    const w = 384, h = Math.max(32, Math.round(384 * B.h / B.w)), max = new Map()
    for (const t of ts) {
      stelle(t)
      for (const [d, z] of kulissenSicht(w, h)) { const m = max.get(d) ?? z; z.forEach((n, i) => { m[i] = Math.max(m[i], n) }); max.set(d, m) }
    }
    return Object.fromEntries([...max].map(([d, m]) => [d.id, kul.beschreibe(d.teile.flatMap((t, i) => m[i] >= 25 ? [{ en: t.en, punkte: m[i] }] : []))]))
  },
  pruefung, messe, messeEffekte, punkte, sicht, fluss, flussreihe, gelenke,
  /** Bodies and models. The page keeps them over many scenes, daten only with what is still missing. nutze: what the next scene may have of it. */
  vorrat: lb.vorrat, dinge: ({ liste, daten, an }) => { ladeDinge(liste); ding.schalte(an); return ding.vorrat(daten) }, nutze(koerper, dinge) { vorrat = { koerper, dinge: dinge && new Set(dinge) } },
  /** All joints of a body in world dimensions, for tests: {name: {ort, dreh}}. */
  skelett: (id, t) => { stelle(t); return lb.alle(B.nach.get(id).leib) },
  lage(t) { stelle(t, true); return Object.fromEntries(B.dinge.map((d) => [d.id, { ort: d.wurzel.position.toArray(), dreh: d.wurzel.rotation.y, hoch: new THREE.Vector3(0, 1, 0).applyQuaternion(d.wurzel.quaternion).toArray() }])) },
  kameras: (ts) => ts.map(kameraBei),
  /** Paths of all walking figures for the motion stage: one source, no second reimplementation in Python. */
  wege: (fps, n) => Object.fromEntries(B.dinge.filter((d) => natuerlich(d.o) && (d.leib || geht(d.o))).map((d) => {
    const hoehe = assetSpec(d.o.form).height * d.o.groesse
    return [d.id, { hoehe, ...gangarten(d), ...(fuehrung(d.o) === 'posen' && d.leib ? posenVon(d) : {}), lage: Array.from({ length: n }, (_, i) => { const p = B.ev.evaluate(i / fps).entities.find((e) => e.entityId === d.id).position; return [p.x, p.y, p.z, kurs(d.id, i / fps)] }) }]
  })),
  ladeVorrat: async (v) => { await ladeVorrat(v); window.regie.himmel = v.himmel.name },
  /** Coloured image as RGBA, row 0 at the bottom. */
  rohfarbe: (t, wahl) => b64(farbbild(t, wahl)),
  bild: (t, paesse, max, gamma) => Object.fromEntries(Object.entries(bild(t, paesse, max, gamma, png)).map(([k, x]) => [k, x instanceof Uint8Array ? b64(x) : x])),
  /** Computes the frames [ab, los) of the piece [von, bis) with all passes, from the last to the first: then each is posed only once. Path and colour need both neighbours, so they only come with the frame before.
   *  The frames go out as one file (plan: [[pass, number], …] in their order), reading text from the page takes ten times as long. Clay and colour as RGBA, row 0 at the bottom. */
  stueck(paket, [ab, los], [von, bis], paesse, { max, gamma, farbe, bereich }) {
    const { fps, bilder } = B.szene, farbig = ['rohfarbe', 'rohfarbe-scharf', 'rohfarbe-ohne', 'rohfarbe-scharf-ohne', 'bewegung'].filter((p) => paesse.includes(p)), stehend = paesse.filter((p) => !farbig.includes(p)), plan = [], daten = [], optik = [], gelenk = []
    const lege = (nr, x) => { for (const p of paesse) if (x[p]) { plan.push([p, nr]); daten.push(x[p]) } }
    const weiter = (nr) => { // the colour first: it needs the same three frames, the previous one is posed right now
      if (nr > 0) halte(nr - 1)
      const x = {}; for (const p of farbig) if (p === 'bewegung') { x[p] = wegAus(nr); optik.push([nr, x[p].optik]); x[p] = x[p].bewegung } else {
        const ganz = p.replace(/-ohne$/, ''); x[p] = p === ganz ? farbbild(nr / fps, farbe[p]) : spaetDa(nr / fps) ? ohneSpaete(() => farbbild(nr / fps, farbe[ganz])) : x[ganz]
      }
      lege(nr, x)
    }
    B.bereich ??= bereich
    for (let i = los - 1; i >= ab; i--) {
      if (farbig.length && i === bis - 1 && bis < bilder) halte(bis)
      lege(i, bild(i / fps, stehend, max, gamma, leinwand)); gelenk.push([i, gelenke(i / fps)])
      if (farbig.length) { halte(i); if (i + 1 < bis) weiter(i + 1); if (i === von) weiter(i) }
    }
    pakete.set(paket, URL.createObjectURL(new Blob(daten))); window.regie.gib(paket)
    return { plan, optik, gelenke: gelenk }
  },
  gib: (n) => Object.assign(document.createElement('a'), { href: pakete.get(n), download: n + '.roh' }).click(),
  erhalten: (n) => { URL.revokeObjectURL(pakete.get(n)); pakete.delete(n) },
  /** Clay with motion blur over the exposure `offen` (s), as JPEG. For the animatic. */
  verwischt(t, offen, n) {
    const c = B.wisch ??= Object.assign(document.createElement('canvas'), { width: B.w, height: B.h }), g = c.getContext('2d')
    for (let i = 0; i < n; i++) {
      stelle(Math.max(0, Math.min(B.szene.dauer, t + offen * ((i + 0.5) / n - 0.5)))); B.renderer.render(B.scene, B.kamera)
      g.globalAlpha = 1 / (i + 1); g.drawImage(B.renderer.domElement, 0, 0)
    }
    return c.toDataURL('image/jpeg', 0.92).split(',')[1]
  },
  /** Overview for the LLM: grid of clay images with time and object names. Invisible effects are dotted, for each effect its peak is added. */
  bogen(zeiten, spalten = 3) {
    for (const { e } of B.effekte) { const t = Math.min(e.start + e.anstieg + e.halten * 0.9, ende(e), B.szene.dauer); if (!zeiten.some((z) => Math.abs(z - t) < (e.art === 'licht' ? 0.02 : 0.15))) zeiten = [...zeiten, t].sort((a, b) => a - b) }
    const bw = 384, bh = Math.round(384 * B.h / B.w), c = document.createElement('canvas'), g = c.getContext('2d')
    c.width = bw * spalten; c.height = bh * Math.ceil(zeiten.length / spalten)
    zeiten.forEach((t, i) => {
      const x = (i % spalten) * bw, y = Math.floor(i / spalten) * bh
      stelle(t); B.renderer.render(B.scene, B.kamera); g.drawImage(B.renderer.domElement, x, y, bw, bh); beleuchte(g, x, y, bw, bh)
      const mw = 96, mh = Math.round(96 * B.h / B.w), m = nummern(mw, mh), namen = [...B.dinge.map((d) => d.id), ...B.feste.map((d) => d.e.id)], s = namen.map(() => [0, 0, 0])
      m.forEach((n, j) => { if (n) { const q = s[n - 1]; q[0] += j % mw; q[1] += Math.floor(j / mw); q[2]++ } })
      const offen = B.formen.filter((d) => d.da && !d.netz.visible && !d.nebel.visible)
      if (offen.length) { // what counts only as text
        const bits = bitfeld(mw, mh, m)
        for (const d of offen) {
          const q = [0, 0, 0]; g.fillStyle = `hsl(${d.bit * 47} 90% 45%)`
          bits.forEach((b, j) => { if (!(b >> d.bit & 1)) return; const px = j % mw, py = Math.floor(j / mw); q[0] += px; q[1] += py; q[2]++; if ((px + d.bit) % 3 === 0 && py % 3 === 0) g.fillRect(x + px * bw / mw, y + py * bh / mh, 2, 2) })
          namen.push(d.e.id); s.push(q)
        }
      }
      const hell = B.lichter.filter((d) => d.kraft > 0).map((d) => ' ' + d.e.id + ' ' + Math.round(d.kraft * 100) + ' %').join('')
      g.font = '11px sans-serif'; g.textBaseline = 'middle'
      namen.forEach((id, j) => { const q = s[j]; if (q[2] < 6) return
        const lx = x + (q[0] / q[2]) * bw / mw, ly = y + (q[1] / q[2]) * bh / mh, tw = g.measureText(id).width + 6
        g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(lx - tw / 2, ly - 8, tw, 16); g.fillStyle = '#fff'; g.fillText(id, lx - tw / 2 + 3, ly) })
      const zeit = t.toFixed(2) + ' s' + hell
      g.fillStyle = '#000'; g.fillRect(x, y, hell ? g.measureText(zeit).width + 8 : 52, 16); g.fillStyle = '#ff0'; g.fillText(zeit, x + 4, y + 8)
      g.strokeStyle = '#000'; g.strokeRect(x, y, bw, bh)
    })
    return c.toDataURL('image/png').slice(22)
  },
  karte: () => B.renderer.getContext().getParameter(B.renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 7937)
}
