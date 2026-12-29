// Connects the stage to the real bodies: the puppet of the kit or a Kimodo skeleton gives the pose, the body follows it.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { ausPunkten, baueKoerper, finger, lidschlag, lies, greife, mienen, qInv, qMisch, qRahmen, stelleBeine, streckung } from './koerper.js'
import { lies as besetze, statist as statistenZeile } from '../szene/besetzung.js'
export { statistenZeile }
import { klemm, qAchse, qDreh, qMal, welle, zufall } from './dynamik.js'

let V = null
const BILDER = new Map(), RAD = Math.PI / 180, TAKT = 60, UM = [0, 1, 0, 0]
const roh64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
/** Load stock into the page: {kopf, daten (gzip, base64), bilder: {name: base64}}. */
export async function vorrat({ kopf, daten, bilder }) {
  V ??= lies(kopf, await new Response(new Blob([roh64(daten)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  await Promise.all(Object.entries(bilder).map(async ([n, b]) => BILDER.set(n, await createImageBitmap(new Blob([roh64(b)], { type: 'image/webp' })))))
}
export const bereit = () => !!V

// ---------- Materials ----------
const textur = (quelle, farbig = true) => { const t = new THREE.Texture(quelle); t.flipY = !(quelle instanceof ImageBitmap); if (quelle instanceof ImageBitmap) { const c = Object.assign(document.createElement('canvas'), { width: quelle.width, height: quelle.height }); c.getContext('2d').drawImage(quelle, 0, 0); t.image = c; t.flipY = true } t.colorSpace = farbig ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t }
/** Only the pattern of the material without its color: brightness divided by its soft surroundings. */
function zeichnung(bild, von = 0.45, bis = 1.35) { // tight limits: prints and stripes vanish, folds remain
  const w = bild.width, h = bild.height, mach = (a, b) => Object.assign(document.createElement('canvas'), { width: a, height: b }), c = mach(w, h), g = c.getContext('2d', { willReadFrequently: true }), k = mach(24, 24), u = mach(w, h), ug = u.getContext('2d', { willReadFrequently: true })
  g.drawImage(bild, 0, 0); k.getContext('2d').drawImage(bild, 0, 0, 24, 24); ug.imageSmoothingQuality = 'high'; ug.drawImage(k, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h), e = ug.getImageData(0, 0, w, h).data, l = (a, i) => 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]
  for (let i = 0; i < d.data.length; i += 4) { const x = klemm((l(d.data, i) + 12) / (l(e, i) + 12), von, bis) * 188; d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.min(255, x) }
  g.putImageData(d, 0, 0); return c
}
/** Images that persist across all scenes of the page. Everything the result depends on belongs in the key, otherwise the order of the shots decides. */
const SPEICHER = new Map(), einmal = (k, tu) => { if (!SPEICHER.has(k)) SPEICHER.set(k, tu()); return SPEICHER.get(k) }

/** Color of an image at one spot, for separating jacket and shirt. */
const leser = (name) => { const b = BILDER.get(name); return b && einmal('l' + name, () => { const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, 128, 128); const d = g.getImageData(0, 0, 128, 128).data, wo = (u, v) => 4 * (Math.min(127, Math.max(0, Math.floor((1 - v) * 128))) * 128 + Math.min(127, Math.max(0, Math.floor(u * 128)))); return Object.assign((u, v) => { const i = wo(u, v); return [d[i], d[i + 1], d[i + 2]] }, { dicht: (u, v) => d[wo(u, v) + 3] / 255 }) }) }

// ---------- Dressing ----------
const HAUTTON = 0x9c9c9c
const zeile = (o) => o.besetzung ?? o.tags.find((g) => g.art === 'look')?.text ?? ''
/** Before building: the puppet gets the height of the person, so that steps, camera and measures match them. */
export function messe(o, puppe) { if (o.leibHoehe) return; o.leibHoehe = besetze(zeile(o), o.form).hoehe * o.groesse; o.groesse = o.leibHoehe / puppe }
/** d: thing of the stage, the body hangs on the scene and computes in world measures. */
export function ziehAn(d, scene) {
  const { o, id } = d, b = besetze(zeile(o), o.form), s = d.saat
  const k = baueKoerper(V, { wer: b.wer, bau: b.bau, staerke: b.staerke, hoehe: o.leibHoehe ?? b.hoehe, gurte: !!d.traegt, kleidung: b.kleidung, haar: b.fehlt.includes('hair style') ? o.haar ?? b.haar : b.haar, saat: s, haut: b.haut, auge: b.auge, bart: b.bart, zoneFarbe: leser, haarDicht: (n) => leser(n)?.dicht })
  k.breit = b.bau === 'dick' ? 1 : b.bau === 'stark' ? 0.6 : 0
  const gruppe = new THREE.Group(), farbig = !!(o.besetzung || o.farbe); gruppe.matrixAutoUpdate = false; scene.add(gruppe)
  const f = { ...b.farben, ...(o.farbe && b.fehlt.some((x) => x.startsWith('top')) ? { oben: o.farbe } : {}) } // the line wins over "farbe"
  const meshes = [], muster = /strip|print|logo|pattern|plaid|check/.test(zeile(o)) || b.kleidung.includes('anzug'), hemd = /shirt|sweater|pullover|jumper|\btee\b/.test(zeile(o))
  for (const m of k.netze) {
    const side = m.art === 'haut' || m.art === 'auge' ? THREE.FrontSide : THREE.DoubleSide // skin one-sided: otherwise it casts jagged shadows on itself at the chin
    const g = new THREE.BufferGeometry(), stoff = new THREE.MeshStandardMaterial({ roughness: 0.85, side }), clay = new THREE.MeshLambertMaterial({ color: HAUTTON, side })
    g.setAttribute('position', new THREE.BufferAttribute(m.aus, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(m.ausN, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setIndex(new THREE.BufferAttribute(m.dreiecke, 1))
    const bild = BILDER.get(m.bilder?.farbe), normal = BILDER.get(m.bilder?.normal)
    if (m.art === 'kleid' || m.art === 'schuh' || m.art === 'hut') {
      const c = new Float32Array(3 * m.n), x = new THREE.Color()
      for (let i = 0; i < m.n; i++) { const zone = m.zone?.[i]; x.set(f[m.art === 'hut' ? 'kopf' : zone] ?? '#777777'); if (!farbig) { const l = 0.3 * x.r + 0.59 * x.g + 0.11 * x.b; x.setRGB(l, l, l) } x.toArray(c, 3 * i) }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); stoff.vertexColors = clay.vertexColors = true; clay.color.set(0xffffff)
      const grenzen = muster ? [0.45, 1.35] : /casualsuit0[1246]/.test(m.name) && hemd ? [0.96, 1.015] : [0.88, 1.04]; if (bild) stoff.map = einmal(['z', m.bilder.farbe, ...grenzen].join(), () => textur(zeichnung(bild, ...grenzen))) // the key names everything the image depends on: it persists across many scenes
      stoff.color.setScalar(1.25)
    } else if (m.art === 'haar') {
      const hf = o.haarfarbe ?? b.haarfarbe; clay.color.set(farbig ? hf : '#5a5a5a')
      if (bild) { stoff.map = einmal('h' + m.bilder.farbe, () => textur(zeichnung(bild))); stoff.alphaHash = true; stoff.transparent = false } // strands as cutout, not transparent: otherwise they are missing in the depth
      stoff.color.set(hf).multiplyScalar(1.35); stoff.roughness = 0.75; stoff.envMapIntensity = 0.55 // otherwise the sky lies on dark hair like a grey veil
      if (m.ton) { const c = new Float32Array(3 * m.n); for (let i = 0; i < m.n; i++) c.fill(m.ton[i], 3 * i, 3 * i + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); stoff.vertexColors = true }
      clay.map = null; if (bild) { clay.alphaMap = null; clay.map = einmal('ha' + m.bilder.farbe, () => textur(alphaBild(bild))); clay.alphaTest = 0.35 }
    } else if (bild) { stoff.map = einmal('b' + m.bilder.farbe, () => textur(m.art === 'haut' ? hautbild(bild) : bild)); if (m.art === 'haut') { stoff.roughnessMap = einmal('hr', () => textur(poren(), false)); stoff.bumpMap = stoff.roughnessMap; stoff.bumpScale = 0.2 } if (['braue', 'wimper'].includes(m.art)) { stoff.transparent = true; stoff.depthWrite = false; if (m.art === 'wimper') stoff.color.set(0x1c130e); else { stoff.color.set(o.haarfarbe ?? b.haarfarbe).multiplyScalar(0.8).lerp(new THREE.Color(b.herkunft === 'african' ? 0x2a1a12 : 0x8a5a42), 0.15); const l = Math.max(stoff.color.r, stoff.color.g, stoff.color.b); if (l > 0.22) stoff.color.multiplyScalar(0.22 / l) } } /* Skin shows through, and even white brows are grey in the image */ else { stoff.roughness = m.art === 'auge' ? 0.12 : 0.85; if (m.art === 'auge') stoff.color.setScalar(0.72) } }
    if (m.art === 'haut') { // hair and beard over the skin, plus redness on cheeks, nose and ears, blotchy instead of painted on
      const c = new Float32Array(4 * m.n), haut = b.herkunft === 'african' ? [0.16, 0.08, 0.05] : [0.5, 0.27, 0.18], hf = new THREE.Color(o.haarfarbe ?? b.haarfarbe), x = new THREE.Color(); hf.setRGB(hf.r / haut[0], hf.g / haut[1], hf.b / haut[2]) // the skin map lies underneath, so factor it out
      const hell = Math.max(hf.r, hf.g, hf.b); if (hell > 1.3) hf.multiplyScalar(1.3 / hell) // white hair blows out otherwise
      const rot = b.herkunft === 'african' ? [1.05, 0.93, 0.92] : [1.03, 0.8, 0.79], grund = b.haut === 'haut-old-african-female' ? [0.92, 1.35, 1.6] : [1, 1, 1] // this map is too red
      for (let i = 0; i < m.n; i++) x.setRGB(...grund.map((g, j) => g * (1 + (m.roete?.[i] ?? 0) * (rot[j] - 1)))).lerp(hf, klemm((hell > 0.8 ? 0.25 : 0.92) * (m.schopf?.[i] ?? 0))).toArray(c, 4 * i)
      for (let i = 0; i < m.n; i++) c[4 * i + 3] = m.hell[i] // fourth value: how much light arrives there, see rohfarbe.js
      g.setAttribute('color', new THREE.BufferAttribute(c, 4)); stoff.vertexColors = true // not in clay: no skin map lies underneath there
      if (m.bart) { g.setAttribute('bart', new THREE.BufferAttribute(m.bart.map((w) => w * klemm(0.6 + 0.5 * b.bart)), 1)); stoff.userData.bart = hf.toArray() }
    }
    if (m.art === 'zahn') { // It is dark in the mouth cavity, and darker toward the back: without this the teeth glow like metal in the sky light
      const c = new Float32Array(4 * m.n); let vorn = -9, kante = 9; for (let i = 0; i < m.n; i++) if (!m.fleisch[i]) { vorn = Math.max(vorn, m.ort[3 * i + 2]); if (!m.unten[i]) kante = Math.min(kante, m.ort[3 * i + 1]) }
      for (let i = 0; i < m.n; i++) { const w = (0.2 + 0.5 * klemm(1 - (vorn - m.ort[3 * i + 2]) / 0.02)) * (m.unten[i] ? 0.45 : 1 - 0.45 * klemm((m.ort[3 * i + 1] - kante) / 0.006)); (m.fleisch[i] ? [0.35, 0.09, 0.07] : [1, 0.92, 0.8]).forEach((f, j) => { c[4 * i + j] = f * w }); c[4 * i + 3] = m.fleisch[i] ? 0.5 : 1 } // at the top in the shadow of the lip, hardly any sky light falls into the cavity
      stoff.map = null // the map paints dark edges and holes on every tooth
      g.setAttribute('color', new THREE.BufferAttribute(c, 4)); stoff.vertexColors = clay.vertexColors = true; stoff.envMapIntensity = 0.15; stoff.roughness = 0.6
    }
    if (m.art === 'auge') { g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: 4 * m.n }, (_, i) => i % 4 < 3 ? 1 : Math.max(0.5, m.hell[i >> 2])), 4)); stoff.vertexColors = true }
    if (m.art === 'gurt') { stoff.color.set(0x1c1d20); clay.color.set(0x2a2b2e) }
    if (m.art === 'auge') clay.color.set('#4a4a4a'); if (m.art === 'braue' || m.art === 'wimper') clay.color.set('#444444')
    if (normal) stoff.normalMap = einmal('n' + m.bilder.normal, () => textur(normal, false))
    const netz = new THREE.Mesh(g, clay); netz.castShadow = m.name !== 'straehnen'; netz.receiveShadow = true; netz.frustumCulled = false // otherwise fine hairs would cast dots on the forehead
    Object.assign(netz.userData, { stoff, art: { kleid: 'stoff', braue: 'haar', wimper: 'haar', hut: 'stoff', zahn: 'zahn' }[m.art] ?? m.art, verformt: true, zusatz: ['haar', 'braue', 'wimper'].includes(m.art), fein: ['braue', 'wimper', 'zahn'].includes(m.art) })
    gruppe.add(netz); meshes.push(netz)
  }
  const kopfNetz = new THREE.Mesh(new THREE.SphereGeometry(0.118 * k.mass, 12, 8)); kopfNetz.layers.set(31); gruppe.add(kopfNetz)
  return { k, b, gruppe, meshes, s, id, kopfNetz }
}
/** Soft noise as an image, stufen: [tiles, strength]. */
function rauschbild(g, stufen, saat) {
  let z = saat; const zufallszahl = () => (z = (z * 48271) % 2147483647) / 2147483647
  for (const [n, a] of stufen) { const k = Object.assign(document.createElement('canvas'), { width: n, height: n }), h = k.getContext('2d'), d = h.createImageData(n, n); for (let i = 0; i < d.data.length; i += 4) { const v = zufallszahl(), rot = zufallszahl(); d.data[i] = 128 + 127 * (v - 0.5) * 2 + 40 * rot; d.data[i + 1] = 128 + 127 * (v - 0.5) * 2; d.data[i + 2] = d.data[i + 1]; d.data[i + 3] = 255 } h.putImageData(d, 0, 0); g.globalAlpha = a; g.imageSmoothingQuality = 'high'; g.drawImage(k, 0, 0, g.canvas.width, g.canvas.height) }
  g.globalAlpha = 1
}
/** Skin map with blotches and variation at the sizes a camera still sees: the source is smooth as wax there. */
function hautbild(bild) { const c = Object.assign(document.createElement('canvas'), { width: bild.width, height: bild.height }), g = c.getContext('2d'); g.drawImage(bild, 0, 0); g.globalCompositeOperation = 'soft-light'; rauschbild(g, [[90, 0.1], [240, 0.15], [620, 0.24]], 7); return c }
/** Roughness and pores in one image. */
function poren() { const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), g = c.getContext('2d'); g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, 1024, 1024); rauschbild(g, [[60, 0.3], [300, 0.22], [1024, 0.2]], 11); return c }
function alphaBild(bild) { const c = Object.assign(document.createElement('canvas'), { width: bild.width, height: bild.height }), g = c.getContext('2d'); g.drawImage(bild, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c }

// ---------- Pose from puppet or skeleton ----------
const z90 = (v) => qAchse([0, 0, 1], v * 90 * RAD), ARM = { Left: qMal(z90(1), UM), Right: qMal(z90(-1), UM) }
const wq = new THREE.Quaternion(), wp = new THREE.Vector3(), quat = (o) => o.getWorldQuaternion(wq).toArray()
/** Pose from the joints of the building kit puppet as it is currently set. */
export function ausPuppe(d) {
  const { k } = d.leib, [wurzel, rumpf, kopf, sl, sr, el, er, hl, hr, kl, kr] = d.koerper.alle, nr = V.nr, dreh = Array(k.J).fill(null), boden = d.wurzel.getWorldPosition(wp).y
  const qh = qMal(quat(wurzel), UM), qb = qMal(quat(rumpf), UM), qk = qMal(quat(kopf), UM)
  dreh[nr.Hips] = qh; dreh[nr.Spine1] = qMisch(qh, qb, 0.35); dreh[nr.Spine2] = qMisch(qh, qb, 0.7); dreh[nr.Chest] = qb; dreh[nr.Neck1] = qMisch(qb, qk, 0.4); dreh[nr.Neck2] = qMisch(qb, qk, 0.7); dreh[nr.Head] = qk
  for (const [seite, v, a, u, b, s] of [['Left', 1, sl, el, hl, kl], ['Right', -1, sr, er, hr, kr]]) {
    const ab = qAchse([0, 0, 1], -v * (8 + 7 * klemm(k.breit ?? 0)) * RAD) // real shoulders are wider, the arm hangs past the body
    dreh[nr[seite + 'Arm']] = qMal(qMal(quat(a), ab), ARM[seite]); dreh[nr[seite + 'ForeArm']] = qMal(qMal(quat(u), qAchse([0, 0, 1], -v * 1 * RAD)), ARM[seite]); dreh[nr[seite + 'Hand']] = qMal(dreh[nr[seite + 'ForeArm']], qAchse([0, 0, 1], -v * 8 * RAD))
    dreh[nr[seite + 'Shoulder']] = qMal(qMisch(qb, qMal(qMal(quat(a), ab), UM), 0.12), [0, 0, 0, 1])
    dreh[nr[seite + 'Leg']] = qMal(quat(b), UM); dreh[nr[seite + 'Shin']] = qMal(quat(s), UM)
  }
  hl.getWorldPosition(wp); wp.lerp(hr.getWorldPosition(new THREE.Vector3()), 0.5) // hip height, "wurzel" sits between the feet
  const h = k.gelenk[3 * nr.LeftLeg + 1], r = h / Math.max(0.2, d.koerper.bein * d.skal.scale.y), mitte = qDreh(qh, [0, k.versatz[nr.LeftLeg][1], k.versatz[nr.LeftLeg][2]])
  const ort = [wp.x - mitte[0], boden + (wp.y - boden) * r - mitte[1], wp.z - mitte[2]]
  const tritt = [kl, kr].map((x) => { const [a, , b] = x.children.find((m) => m.geometry?.type === 'BoxGeometry').getWorldPosition(wp).toArray(); return [a, r * Math.max(0, x.localToWorld(wp.set(0, -0.48 * d.koerper.bein, 0)).y - boden), b] }) // the puppet's lower leg reaches down to the sole
  return { dreh, wurzel: ort, boden, liegt: false, tritt }
}
/** Are the joints in the file enough for a whole person? Otherwise the simple figure stays. */
export const vollstaendig = (b) => ['Hips', 'Neck1', 'Head', ...['Left', 'Right'].flatMap((s) => ['Arm', 'ForeArm', 'Hand', 'Leg', 'Shin', 'Foot'].map((x) => s + x))].every((n) => b.namen.includes(n))
/** Pose from a motion file at frame f (fractional allowed). */
export function ausDatei(k, b, f) {
  const n = b.positionen.length, i = klemm(Math.floor(f), 0, n - 1), j = Math.min(i + 1, n - 1), u = klemm(f - i), P = (x) => b.positionen[i][x].map((a, c) => a + (b.positionen[j][x][c] - a) * u), nr = V.nr, idx = b.nrV ??= Object.fromEntries(b.namen.map((x, y) => [x, y])), hu = P(idx.Hips)
  let dreh
  if (b.drehungen) { dreh = Array(k.J).fill(null); b.namen.forEach((x, y) => { if (nr[x] !== undefined) dreh[nr[x]] = qMisch(b.drehungen[i][y], b.drehungen[j][y], u) }) } else dreh = ausPunkten(V, (x) => idx[x] === undefined ? null : P(idx[x]))
  const bein = b.beinV ??= (() => { const p = b.positionen[0], l = (x, y) => Math.hypot(...p[idx[x]].map((a, c) => a - p[idx[y]][c])); return l('LeftLeg', 'LeftShin') + l('LeftShin', 'LeftFoot') })()
  const r = k.bein / bein, tief = b.tiefV ??= ['Left', 'Right'].map((s) => idx[s + 'Foot'] === undefined || idx[s + 'ToeBase'] === undefined ? null : (() => { // standing height of the ankle: lowest ball of the foot plus rest position. The lowest ankle would be a squat, then every step would float
    const F = idx[s + 'Foot'], Z = idx[s + 'ToeBase'], ruhe = b.ruhe?.positionen, l = b.positionen.map((p) => p[Z][1]).sort((x, y) => x - y)
    return ruhe ? l[Math.floor(l.length * 0.05)] + ruhe[F][1] - ruhe[Z][1] : Math.min(...b.positionen.map((p) => p[F][1])) })())
  const tritt = tief.every((y) => y !== null) ? ['Left', 'Right'].map((s, i) => { const a = P(idx[s + 'Foot']), z = P(idx[s + 'ToeBase']); return [(a[0] + z[0]) / 2, r * Math.max(0, a[1] - tief[i]), (a[2] + z[2]) / 2] }) : undefined // feet stand where they stood in the recording, even if the legs are a different length
  return { dreh, wurzel: [hu[0], hu[1] * r, hu[2]], boden: 0, tritt }
}

/** Momentum: what moves swings a bit further than recorded, and with speed comes a forward lean. Rest stays rest. */
function betone(T, mass = 1) { // recorded motion already has its momentum, it only needs a touch
  const nr = V.nr, n = T.length, W = 24, kette = [['Chest', 'Hips', 0.3], ['LeftArm', 'Chest', 0.45], ['RightArm', 'Chest', 0.45]], lokal = (h, a, b) => qMal(qInv(h.dreh[nr[b]]), h.dreh[nr[a]])
  if (kette.some(([a, b]) => !T[0].dreh[nr[a]] || !T[0].dreh[nr[b]])) return
  const tempo = T.map((_, i) => { const u = Math.max(0, i - 6), v = Math.min(n - 1, i + 6), a = T[u].wurzel, b = T[v].wurzel; return Math.hypot(b[0] - a[0], b[2] - a[2]) * TAKT / Math.max(1, v - u) })
  const neu = T.map((h, i) => { // average over a good half second, the deviation from it gets bigger
    const kraft = klemm((tempo[i] - 0.8) / 2.2), aus = new Map(); if (kraft < 0.01) return aus
    for (const [a, b, f] of kette) { const q = lokal(h, a, b), m = [0, 0, 0, 0]; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j += 2) { const p = lokal(T[j], a, b), s = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1; for (let c = 0; c < 4; c++) m[c] += s * p[c] }
      const l = Math.hypot(...m), g = m.map((x) => x / l), e = qMal(qInv(g), q), w = 2 * Math.acos(klemm(Math.abs(e[3]), 0, 1)), s = Math.hypot(e[0], e[1], e[2]); aus.set(a, s < 1e-4 ? q : qMal(g, qAchse([e[0], e[1], e[2]].map((x) => x / s * (e[3] < 0 ? -1 : 1)), w * (1 + mass * f * kraft)))) }
    aus.set('vor', qAchse(qDreh(h.dreh[nr.Hips], [1, 0, 0]), 7 * mass * RAD * klemm((tempo[i] - 2.2) / 3))); return aus
  })
  T.forEach((h, i) => { const x = neu[i]; if (!x.size) return
    const alt = [...h.dreh], fuer = (a, b) => qMal(h.dreh[nr[b]], x.get(a)), mit = (namen, von) => { const d = qMal(h.dreh[nr[von]], qInv(alt[nr[von]])); for (const m of namen) if (alt[nr[m]]) h.dreh[nr[m]] = qMal(d, alt[nr[m]]) }
    h.dreh[nr.Chest] = qMal(x.get('vor'), fuer('Chest', 'Hips')); for (const [m, u] of [['Spine1', 0.35], ['Spine2', 0.7]]) if (alt[nr[m]]) h.dreh[nr[m]] = qMisch(h.dreh[nr.Hips], h.dreh[nr.Chest], u)
    mit(['LeftShoulder', 'RightShoulder'], 'Chest')
    for (const s of ['Left', 'Right']) { h.dreh[nr[s + 'Arm']] = fuer(s + 'Arm', 'Chest'); mit([s + 'ForeArm', s + 'Hand'], s + 'Arm') } // neck and head stay aimed at their target
  })
}
/** Average lightly, a good 0.1 s to each side. Foot targets, legs and hip height stay, otherwise the standing leg does not reach and the foot slides. At set poses (time spans in seconds) the averaging fades to zero over 0.3 s: there the angle is right. */
function glaette(T, gesetzt = [], W = 7) {
  const alt = T.map((h) => ({ dreh: h.dreh, wurzel: h.wurzel })), n = T.length, beine = BEINE.map((x) => V.nr[x])
  T.forEach((h, i) => {
    const t = i / TAKT, u = klemm(Math.min(...gesetzt.map(([a, b]) => Math.max(a - t, t - b) - 1 / TAKT)) / 0.3), kraft = u * u * (3 - 2 * u), r = Math.min(W, i, n - 1 - i); if (kraft < 1e-3 || !r) return
    const g = Array.from({ length: 2 * r + 1 }, (_, j) => kraft * (r + 1 - Math.abs(j - r)) / (r + 1) ** 2 + (j === r ? 1 - kraft : 0)), summe = (q, wert) => q.map((_, c) => g.reduce((s, w, j) => s + w * wert(alt[i + j - r], c), 0))
    h.wurzel = summe(h.wurzel, (a, c) => a.wurzel[c]).map((x, c) => c === 1 ? h.wurzel[1] : x)
    h.dreh = h.dreh.map((q, x) => { if (!q || beine.includes(x)) return q; const m = summe(q, ({ dreh: { [x]: p } }, c) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -p[c] : p[c]), l = Math.hypot(...m); return m.map((y) => y / l) })
  })
}
/** Head to the target: ziel(t) → [point, strength] | null. A person's gaze stays calm and level, the body works underneath: smooth the direction in the world, take out almost all roll, the neck shares the turn. nurZiel: without a target the head stays as set, and its tilt always does. */
function wende(T, k, ziel, M, nurZiel) {
  const nr = V.nr, n = T.length, um = (v) => [Math.atan2(v[0], v[2]), Math.atan2(v[1], Math.hypot(v[0], v[2]))], norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
  if (!T[0].dreh[nr.Head] || !T[0].dreh[nr.Chest]) return
  const da = T.map(() => 1), eben = nurZiel ? 0 : 0.88, roh = T.map((h, i) => {
    const von = qDreh(h.dreh[nr.Head], [0, 0, 1]), z = ziel(i / TAKT); if (!z) { if (nurZiel) da[i] = 0; return von }
    k.gelenke(h, M); const kopf = k.gelenkOrt('Head'), brust = h.dreh[nr.Chest], [a, b] = um(qDreh(qInv(brust), z[0].map((x, j) => x - kopf[j] - (j === 1 ? 0.07 : 0)))); if (Math.abs(a) > 2.2) return von
    const c = klemm(a, -1.15, 1.15), d = klemm(b, -0.75, 0.85), hin = qDreh(brust, [Math.sin(c) * Math.cos(d), Math.sin(d), Math.cos(c) * Math.cos(d)]); return norm(von.map((x, j) => x + z[1] * (hin[j] - x)))
  })
  T.forEach((h, i) => {
    const s = [0, 0, 0]; let kraft = 0; for (let j = -14; j <= 14; j++) { const w = 15 - Math.abs(j), x = klemm(i + j, 0, n - 1), r = roh[x]; kraft += w * da[x] / 225; for (let c = 0; c < 3; c++) s[c] += w * r[c] }
    if (!kraft) return
    const alt = h.dreh[nr.Head], auf = qDreh(alt, [0, 1, 0]), vor = norm(norm(s).map((x, c) => 0.88 * x + 0.12 * qDreh(alt, [0, 0, 1])[c])), steht = klemm((qDreh(h.dreh[nr.Chest], [0, 1, 0])[1] - 0.25) / 0.3) * klemm((0.97 - Math.abs(vor[1])) / 0.15) // when lying and falling the head rolls along
    const oben = norm([auf[0] * (1 - eben * steht), auf[1] + (1 - auf[1]) * eben * steht, auf[2] * (1 - eben * steht)]), neu = qRahmen([0, 0, 1], [0, 1, 0], vor, oben), q = qMal(neu, qInv(alt))
    for (const [x, f] of [['Neck1', 0.25], ['Neck2', 0.55], ['Head', 1]]) if (h.dreh[nr[x]]) h.dreh[nr[x]] = qMal(qMisch([0, 0, 0, 1], q, f * kraft), h.dreh[nr[x]])
  })
}
/** Feet: flat on the ground, on lift-off the heel tips along. Returns how far the body has to be raised so that nothing is stuck in the ground. */
function fuesse(leib, h, M) {
  const { k } = leib, nr = V.nr, sohle = [3 * nr.LeftFoot, 3 * nr.RightFoot].map((j) => k.gelenk[j + 1] + k.sohle), zeh = k.gelenk[3 * nr.LeftToeBase + 1] + k.sohle
  let tief = 0
  for (const [i, seite] of ['Left', 'Right'].entries()) {
    if (h.dreh[nr[seite + 'Foot']] && leib.datei) continue
    k.gelenke(h, M); const y = k.ort[3 * nr[seite + 'Foot'] + 1] - h.boden - sohle[i], shin = h.dreh[nr[seite + 'Shin']], v = qDreh(shin, [1, 0, 0]), kurs = Math.atan2(-v[2], v[0]), flach = qAchse([0, 1, 0], kurs), w = klemm(y / (0.13 * k.mass)), s = w * w * (3 - 2 * w)
    h.dreh[nr[seite + 'Foot']] = qMisch(flach, qMal(shin, qAchse([1, 0, 0], 14 * RAD * s)), s)
  }
  k.gelenke(h, M)
  for (const [i, seite] of ['Left', 'Right'].entries()) tief = Math.max(tief, h.boden + sohle[i] - 0.006 - k.ort[3 * nr[seite + 'Foot'] + 1], h.boden + zeh - 0.006 - k.ort[3 * nr[seite + 'ToeBase'] + 1])
  for (const x of ['LeftHand', 'RightHand', 'LeftShin', 'RightShin', 'Hips', 'Head']) tief = Math.max(tief, h.boden + ({ Hips: 0.11, Head: 0.02 }[x] ?? 0.045) * k.mass - k.ort[3 * nr[x] + 1])
  return tief
}
const BEINE = ['LeftLeg', 'LeftShin', 'RightLeg', 'RightShin']
/** Legs and feet in alternation: the foot tilts with the leg, and the leg reaches to the foot. h.beine: 0 to 1, how firmly the leg angles are set, then they stay. */
function setzeAuf(leib, h, M) {
  const soll = h.beine && BEINE.map((x) => [V.nr[x], h.dreh[V.nr[x]]])
  if (h.tritt || h.pedal) for (let i = 0; i < 2; i++) { stelleBeine(leib.k, h, M); if (soll) for (const [x, q] of soll) h.dreh[x] = qMisch(h.dreh[x], q, h.beine); fuesse(leib, h, M) }
  return fuesse(leib, h, M)
}
/** Grabbing: a good half second to get there (or "vor"), there briefly or until "bis", then back into the motion ("nach"). */
const hin = (g, t) => { const u = klemm(t < g.t ? 1 - (g.t - 0.04 - t) / (g.vor ?? 0.55) : 1 - (t - (g.bis ?? g.t) - 0.06) / (g.nach ?? 0.5)); return u * u * (3 - 2 * u) }
/** Rotation of a hand lying flat on the ground, fingers in viewing direction (kurs as with all shapes, 0 looks toward -z). */
export const flacheHand = (seite, kurs) => qAchse([0, 1, 0], seite === 'Left' ? Math.atan2(Math.cos(kurs), -Math.sin(kurs)) : Math.atan2(-Math.cos(kurs), Math.sin(kurs)))
/** All poses once in advance: after that every point in time is available at once, including past ones for the follow-through. */
export function tabelle(leib, dauer, nimm, ziel, griffe = []) {
  const n = Math.ceil(dauer * TAKT) + 2, T = Array.from({ length: n }, (_, i) => nimm(Math.min(i / TAKT, dauer))), { k } = leib, nr = V.nr, M = new Float32Array(12 * k.J)
  const gesetzt = ['exakt', 'glaetten', 'posen'].includes(leib.fuehrung) // what is set is not emphasized
  if (!gesetzt) betone(T, leib.datei ? 0.35 : 1); else if (leib.fuehrung === 'glaetten') glaette(T, leib.gesetzt)
  const zumKopf = (g, h, t) => { if (g.bei) return g.bei(t); if (g.ort) return g.ort; k.gelenke(h, M); const v = qDreh(h.dreh[nr.Head], [g.seite === 'Left' ? 0.13 : -0.13, 0.15, 0.03]); return k.gelenkOrt('Head').map((x, c) => x + k.mass * v[c]) }
  const reiche = (nurArm) => { for (const g of griffe) g.rest = undefined; for (const g of griffe) T.forEach((h, i) => { const w = hin(g, i / TAKT); if (w > 0) { const rest = greife(k, h, M, g.seite, zumKopf(g, h, i / TAKT), w, nurArm || !(g.ort || g.bei), g.hand); if (i / TAKT > g.t - 0.02 && i / TAKT < (g.bis ?? g.t) + 0.02) g.rest = Math.max(g.rest ?? 0, rest) } }) } // rest: how far the hand stays from the target, in m
  if (T[0].tritt) { const hoch = T.map((h) => (1 - (h.beine ?? 0)) * streckung(k, h, M)); T.forEach((h, i) => { for (let j = -5; j <= 5; j++) h.wurzel[1] += (6 - Math.abs(j)) / 36 * hoch[klemm(i + j, 0, n - 1)] }) }
  reiche(false); if (ziel) wende(T, k, ziel, M, gesetzt) // fit the legs first, otherwise this would lift the squat again
  const hub = T.map((h) => setzeAuf(leib, h, M))
  T.forEach((h, i) => { let s = 0, g = 0; for (let j = -6; j <= 6; j++) { const w = 7 - Math.abs(j); s += w * Math.max(...hub.slice(Math.max(0, i + j - 2), Math.max(1, i + j + 3))); g += w } if (s > 1e-4) h.wurzel[1] += s / g })
  reiche(true); leib.griffe = griffe; leib.tabelle = T
  leib.tritte = [0, 1].map((i) => T.reduce((s, h, j) => (h.fern?.[i] ?? 0) > s.rest ? { t: j / TAKT, rest: h.fern[i] } : s, { t: 0, rest: 0 }))
  const v0 = T[0].wurzel.map((x, c) => (T[Math.min(6, n - 1)].wurzel[c] - x) * TAKT / Math.min(6, n - 1)), v1 = T[n - 1].wurzel.map((x, c) => (x - T[Math.max(0, n - 7)].wurzel[c]) * TAKT / 6)
  leib.haltung = (t) => {
    const f = t * TAKT, i = klemm(Math.floor(f), 0, n - 1), j = Math.min(i + 1, n - 1), u = klemm(f - i), a = T[i], b = T[j], vor = t < 0 ? t : t > (n - 1) / TAKT ? t - (n - 1) / TAKT : 0, v = t < 0 ? v0 : v1
    return { dreh: a.dreh.map((q, x) => q && b.dreh[x] ? qMisch(q, b.dreh[x], u) : q), lokal: leib.lokal, wurzel: a.wurzel.map((x, c) => x + (b.wurzel[c] - x) * u + (c === 1 ? 0 : vor * v[c])) }
  }
}

/** Body at time t: fingers, gaze, lids, expression. x: {ziel: [x, y, z] | null, greif: [l, r], miene, spricht, tempo, wind} */
export function stelleLeib(leib, t, x = {}) {
  const { k, s } = leib, nr = V.nr
  const [fl, fr] = ['Left', 'Right'].map((seite) => Math.max(0, ...(leib.griffe ?? []).filter((g) => g.hand && g.seite === seite).map((g) => hin(g, t)))) // on the ground the hand lies open
  leib.lokal = { ...finger(V, 'Left', (x.greif?.[0] ?? 0) * (1 - fl), fl, s, t), ...finger(V, 'Right', (x.greif?.[1] ?? 0) * (1 - fr), fr, s + 9, t) }
  const h = leib.haltung(t), kopf = h.dreh[nr.Head]
  // eyes jump ahead of the head and hold, otherwise they wander in small jumps
  let gier = 0, nick = 0
  if (x.ziel) { k.gelenke(h, k.welt); const o = k.gelenkOrt('LeftEye'), r = k.gelenkOrt('RightEye'), v = qDreh([-kopf[0], -kopf[1], -kopf[2], kopf[3]], [0, 1, 2].map((c) => x.ziel[c] - (o[c] + r[c]) / 2)); gier = klemm(Math.atan2(v[0], Math.max(0.05, v[2])), -0.6, 0.6); nick = klemm(Math.atan2(-v[1], Math.hypot(v[0], v[2])), -0.35, 0.35) }
  const takt = 0.9 + 0.8 * zufall(s, 3), n = Math.floor(t * takt + zufall(s, 4)), weit = x.ziel ? 0.035 : 0.22; gier += weit * (zufall(s, 300 + n) * 2 - 1); nick += 0.5 * weit * (zufall(s, 700 + n) * 2 - 1)
  const hoch = klemm(-nick * 2.2), runter = klemm(nick * 2.2) // lids move with the gaze
  const auge = qMal(qAchse([0, 1, 0], gier), qAchse([1, 0, 0], nick)); leib.lokal[nr.LeftEye] = auge; leib.lokal[nr.RightEye] = auge
  const lid = lidschlag(s, t), m = { ...(typeof x.miene === 'string' ? mienen(x.miene) : x.miene) }, rege = (q, w) => { m[q] = klemm((m[q] ?? 0) + w) }; rege('eyeLookUpL', hoch); rege('eyeLookDownL', runter)
  if (!((m.eyeWideL ?? 0) > 0.1)) { rege('eyeBlinkL', 0.06); rege('eyeSquintL', 0.06) } // when relaxed the lid covers the edge of the iris, otherwise they stare
  rege('eyeBlinkL', lid * (1 - 0.3 * (m.eyeSquintL ?? 0)) + klemm(nick * 0.9, 0, 0.3)); rege('browInnerUp', 0.12 * klemm(welle(s + 5, t * 0.5))); rege('mouthSmileL', 0.08 * klemm(welle(s + 6, t * 0.3))); rege('jawOpen', 0.05 * klemm(welle(s + 7, t * 0.8)))
  if ((x.tempo ?? 0) > 2) { const a = klemm((x.tempo - 2) / 2.5); for (const [r, w] of [['browDownL', 0.35], ['eyeSquintL', 0.2], ['noseSneerL', 0.18], ['mouthStretchL', 0.22], ['cheekSquintL', 0.2]]) rege(r, a * w * (0.75 + 0.25 * welle(s + 31, t * 2))) } // running is strenuous
  if ((x.tempo ?? 0) > 2.5) m.jawOpen = Math.max(m.jawOpen, klemm((x.tempo - 2) / 8, 0, 0.3) * (0.6 + 0.4 * Math.sin(t * 13))) // not on top of it: when out of breath the mouth is already open
  if (x.spricht) { const w = (q, a) => klemm(0.5 + 0.7 * welle(s + q, t * a)); rege('jawOpen', 0.24 * w(20, 7.5)); rege('mouthFunnel', 0.28 * w(21, 5) * w(22, 3)); rege('mouthStretchL', 0.14 * w(23, 4.3)); rege('mouthUpperUpL', 0.08 * w(24, 6)) }
  k.stelle((q) => leib.haltung(q), t, { miene: m, wind: x.wind })
  setzeKopf(leib)
  for (const g of leib.meshes) { g.geometry.attributes.position.needsUpdate = true; g.geometry.attributes.normal.needsUpdate = true }
}

function setzeKopf(leib) { const { ort, dreh } = anLeib(leib, 'kopf'); leib.kopfNetz.position.copy(ort); leib.kopfNetz.quaternion.copy(dreh); leib.kopfNetz.updateMatrixWorld(true) }
/** Only the skeleton, without skin: for camera targets and attachments. */
export function stelleKnochen(leib, t) { leib.k.q = leib.k.gelenke(leib.haltung(t), leib.k.welt); setzeKopf(leib) }
/** Eye height of the set puppet (center of the head sphere) and of the person in the same pose. */
export function augenhoehen(d) {
  const { k } = d.leib; k.gelenke(ausPuppe(d), k.welt); let kugel; d.koerper.alle[2].traverse((m) => { if (m.geometry?.type === 'SphereGeometry') kugel ??= m })
  return [kugel.getWorldPosition(wp).y, k.gelenkOrt('LeftEye')[1]]
}
/** Speed of the hip in m/s. */
export const eile = (leib, t) => { const a = leib.haltung(t - 0.15).wurzel, b = leib.haltung(t + 0.15).wurzel; return Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.3 }
/** Measurement points for checking and camera. */
export function glieder(leib) {
  const { k } = leib, o = (n) => k.gelenkOrt(n), mitte = (a, b) => a.map((x, i) => (x + b[i]) / 2), aus = { huefte: o('Hips'), fussL: mitte(o('LeftFoot'), o('LeftToeBase')), fussR: mitte(o('RightFoot'), o('RightToeBase')), ballenL: o('LeftToeBase'), ballenR: o('RightToeBase') }
  for (const [n, t] of [['kopf', 'kopf'], ['rumpf', 'rumpf'], ['handL', 'hand_l'], ['handR', 'hand_r'], ['augen', 'augen'], ['mund', 'mund']]) aus[n] = anLeib(leib, t).ort.toArray()
  return aus
}
const DEUTET = [[/laugh|giggl|grin/, 'lachen'], [/smil|happy|joy|greet/, 'laecheln'], [/startl|shock|surpris|scream|gasp|flinch|dodg|scared|fright|panic/, 'schreck'], [/strain|struggl|effort|push|pull|lift|sprint|stumbl|fight|climb/, 'anstrengung'], [/angry|furious|snarl|yell/, 'wut'], [/sad|cry|tear|weep|grie/, 'trauer'], [/worr|anxious|nervous|concern/, 'sorge'], [/focus|concentrat|frown|read|stud|inspect/, 'konzentriert'], [/pant|breath|exhaust|runs?\b|running/, 'ausser_atem']]
/** Expression and speaking from the action texts, faded softly in and out. t: film time like the times of the tags, not the scene clock. */
export function miene(o, t) {
  const m = {}, da = (von, bis) => (von > 1e-3 ? klemm((t - von) / 0.18) : 1) * klemm((bis + 0.35 - t) / 0.35); let spricht = false // what is already running at the cut does not start with a blank face
  for (const g of o.tags) if (g.art === 'handlung') { const k = da(g.von, g.bis), n = k > 0 && DEUTET.find(([r]) => r.test(g.text.toLowerCase()))?.[1]; if (n) for (const [r, w] of Object.entries(mienen(n, k))) m[r] = Math.max(m[r] ?? 0, w); if (k > 0.5 && /speak|talk|says|shout|call|sing|whisper|yell/.test(g.text)) spricht = true }
  return { miene: m, spricht }
}

/** Extra: pose only for now, without follow-through and expressions, but many of them. teil: part of the swarm with its own puppet. */
export function statist(teil, o, id, saat, zeile, hoehe, scene) {
  const l = ziehAn({ o: { ...o, besetzung: zeile, farbe: undefined, haar: undefined, haarfarbe: undefined, leibHoehe: hoehe }, id, saat }, scene)
  l.M = new Float32Array(12 * l.k.J); for (const m of l.k.netze) m.lose = null
  l.ding = { leib: l, koerper: teil.koerper, wurzel: teil.huelle, skal: teil.huelle }; return l
}
export function stelleStatist(l, t) {
  const h = ausPuppe(l.ding); h.wurzel[1] += streckung(l.k, h, l.M); h.wurzel[1] += setzeAuf(l, h, l.M); h.lokal = { ...finger(V, 'Left', 0, 0, l.s, t), ...finger(V, 'Right', 0, 0, l.s + 9, t) }
  l.k.stelle(() => h, t, { miene: { eyeBlinkL: lidschlag(l.s, t) } })
  for (const g of l.meshes) { g.geometry.attributes.position.needsUpdate = true; g.geometry.attributes.normal.needsUpdate = true }
}
let hutForm = null
/** Felt hat instead of cylinder: flat brim, clear crown with crease and band. The fit comes from the hat in the clothing stock. sitz: center of the brim from the head joint, radius: half the brim. */
export function hut(text = '') {
  hutForm ??= (() => {
    const m = baueKoerper(V, { wer: 'mann', kleidung: ['hut'], haar: 'keins', hoehe: 1.8 }), n = m.netze.find((x) => x.art === 'hut'), min = [9, 9, 9], max = [-9, -9, -9]
    for (let i = 0; i < n.ort.length; i++) { min[i % 3] = Math.min(min[i % 3], n.ort[i]); max[i % 3] = Math.max(max[i % 3], n.ort[i]) }
    const kopf = [0, 1, 2].map((c) => m.gelenk[3 * V.nr.Head + c])
    // profile from outside to inside: [share at brim 1 .. crown 0, height], radii of the crown 9 x 11 cm, of the brim 5.5 cm more
    const PROFIL = [[1, 0.004], [1, 0.009], [0.6, 0.004], [0.2, 0.003], [0.02, 0.006], [0, 0.012], [-0.03, 0.04], [-0.06, 0.075], [-0.12, 0.1], [-0.24, 0.112], [-0.5, 0.113], [-1, 0.11]], S = 48, P = [], tri = [], band = []
    for (const [u, y] of PROFIL) for (let j = 0; j < S; j++) {
      const a = 2 * Math.PI * j / S, c = Math.cos(a), s = Math.sin(a), rx = 0.092, rz = 0.112, f = u >= 0 ? 1 : 1 + u; let x = c * (rx * f + (u > 0 ? 0.056 * u : 0)), z = s * (rz * f + (u > 0 ? 0.056 * u : 0)), h = y
      if (u > 0.5) h += 0.012 * c * c - 0.008 * Math.max(0, -s) // brim: slightly up at the sides, pulled down at the front
      if (y > 0.06) { const v = Math.max(0, -z / 0.1) * (y - 0.06) / 0.05; x *= 1 - 0.3 * Math.min(1, v); h -= 0.024 * Math.exp(-((x / 0.026) ** 2)) * (y > 0.095 ? 1 : 0) } // dented at the front, lengthwise crease
      P.push(x, h, z); band.push(u <= 0.02 && y < 0.045 && y > 0.005 ? 1 : 0)
    }
    for (let i = 1; i < PROFIL.length; i++) for (let j = 0; j < S; j++) { const a = (i - 1) * S + j, b = (i - 1) * S + (j + 1) % S; tri.push(a, a + S, b, b, a + S, b + S) }
    return { P: Float32Array.from(P), band, tri, sitz: [0, min[1] - kopf[1] - 0.007, -((min[2] + max[2]) / 2 - kopf[2])], radius: 0.148 }
  })()
  const { P, tri, radius, band, sitz } = hutForm, g = new THREE.BufferGeometry(), c = new Float32Array(P.length), wort = /black|white|gr[ae]y|brown|beige|tan|navy|green|red|blue|cream|charcoal/.test(text), f = new THREE.Color(wort ? besetze('x, ' + text.replace(/ with .*| band.*/, '').replace(/felt|hat|cap/g, 'jacket'), 'person.man').farben.oben : 0x2c2624), l = Math.max(f.r, f.g, f.b), b = f.clone().multiplyScalar(l < 0.06 ? 2.6 : 0.22)
  band.forEach((w, i) => (w ? b : f).toArray(c, 3 * i))
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(tri); g.computeVertexNormals()
  const n = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: f, side: THREE.DoubleSide })), gruppe = new THREE.Group(); n.userData.stoff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }); n.castShadow = n.receiveShadow = true; gruppe.add(n)
  return { group: gruppe, sitz, radius }
}
/** Backpack instead of block: round fabric body, lid, side pockets, reflective strip, handle. vorlage: group from the building kit, gives size and position. */
export function rucksack(vorlage, text = '') {
  vorlage.updateWorldMatrix(true, true); const box = new THREE.Box3().setFromObject(vorlage), g = box.getSize(new THREE.Vector3()), m = box.getCenter(new THREE.Vector3()), gruppe = new THREE.Group(), eckig = /square|box|courier|delivery|cube/.test(text), r = Math.min(...g.toArray()) * (eckig ? 0.12 : 0.3)
  const farbe = new THREE.Color(besetze('x, ' + text.replace(/backpack|rucksack|bag/g, 'jacket'), 'person.man').farben.oben), dunkel = farbe.clone().multiplyScalar(0.35), teil = (geo, f, x, y, z, rau = 0.8) => { const n = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: f })); n.userData.stoff = new THREE.MeshStandardMaterial({ color: f, roughness: rau }); n.position.set(m.x + x * g.x, m.y + y * g.y, m.z + z * g.z); n.castShadow = n.receiveShadow = true; gruppe.add(n); return n }
  const rund = (b, h, t, rr) => new RoundedBoxGeometry(b * g.x, h * g.y, t * g.z, 4, rr)
  teil(rund(0.96, 0.88, 0.86, r), farbe, 0, -0.05, 0.05); teil(rund(1, 0.2, 0.92, r * 0.7), farbe, 0, 0.38, 0.05); teil(rund(0.8, 0.86, 0.12, r * 0.3), dunkel, 0, -0.02, -0.43)
  teil(rund(0.7, 0.42, 0.1, r * 0.35), farbe.clone().multiplyScalar(0.85), 0, -0.2, 0.47); teil(rund(0.94, 0.055, 0.03, 0.004), new THREE.Color(0xd9dcd8), 0, 0.12, 0.485, 0.25); teil(rund(0.7, 0.012, 0.03, 0.002), dunkel, 0, -0.03, 0.515)
  for (const s of [-1, 1]) teil(rund(0.07, 0.4, 0.5, r * 0.3), dunkel, 0.49 * s, -0.24, 0.05)
  const griff = teil(new THREE.TorusGeometry(0.1 * g.x, 0.011, 6, 14, Math.PI), dunkel, 0, 0.47, -0.36); griff.scale.y = 0.6
  return { group: gruppe }
}
const GLIEDER = [['Hips', 'Chest', 0.15], ['Chest', 'Neck1', 0.16], ['Neck2', 'Head', 0.06], ...['Left', 'Right'].flatMap((s) => [[s + 'Arm', s + 'ForeArm', 0.05], [s + 'ForeArm', s + 'Hand', 0.04], [s + 'Leg', s + 'Shin', 0.08], [s + 'Shin', s + 'Foot', 0.055], [s + 'Foot', s + 'ToeBase', 0.04]])]
/** Body as rotated boxes around the bones, for contact and ground checks: [{mitte, halb, achse}]. */
export function kapseln(leib) {
  const o = (n) => new THREE.Vector3(...leib.k.gelenkOrt(n)), m = leib.k.mass, kopf = anLeib(leib, 'kopf').ort
  return [...GLIEDER.map(([a, b, r]) => { const x = o(a), y = o(b), l = x.distanceTo(y); return { mitte: x.clone().add(y).multiplyScalar(0.5), halb: new THREE.Vector3(r * m, l / 2, r * m), achse: y.sub(x).normalize() } }), { mitte: kopf, halb: new THREE.Vector3(0.075, 0.11, 0.09).multiplyScalar(m), achse: new THREE.Vector3(0, 1, 0) }]
}
/** Hair under the hat: above the brim tight to the skull, below it as it was. an: on the head right now? */
export function unterHut(leib, sitz, an) {
  const { k } = leib, j = 3 * V.nr.Head, m = k.mass, rand = k.gelenk[j + 1] + sitz[1] * m, mx = k.gelenk[j], mz = k.gelenk[j + 2] + 0.012 * m
  for (const n of k.netze) if (n.art === 'haar') {
    if (!n.unterHut) { n.offen = n.ort; const P = n.unterHut = n.ort.slice(); for (let i = 0; i < P.length; i += 3) { const u = klemm((P[i + 1] - rand + 0.004 * m) / (0.02 * m)); if (!u) continue; const x = P[i] - mx, z = P[i + 2] - mz, l = Math.hypot(x / 0.068, z / 0.086) / m, f = l > 1 ? 1 + u * (1 / l - 1) : 1; P[i] = mx + x * f; P[i + 2] = mz + z * f; P[i + 1] = Math.min(P[i + 1], rand + 0.06 * m) } }
    n.ort = an ? n.unterHut : n.offen
  }
}
/** Point on the head in thing axes (front -z) from the head joint, for hats. */
export const amKopf = (leib, [x, y, z]) => new THREE.Vector3(...leib.k.gelenkOrt('Head')).add(new THREE.Vector3(...qDreh(leib.k.q[V.nr.Head], [-x * leib.k.mass, y * leib.k.mass, -z * leib.k.mass])))
/** Places and axes on the body, axes as with the puppet (front -z). */
export function anLeib(leib, teil) {
  const { k } = leib, nr = V.nr, o = (n) => new THREE.Vector3(...k.gelenkOrt(n)), q = (n) => qMal(k.q[nr[n]], UM), m = k.mass
  const mit = (n, v) => o(n).add(new THREE.Vector3(...qDreh(k.q[nr[n]], v)))
  if (teil === 'kopf') return { ort: mit('Head', [0, 0.1 * m, 0.02]), dreh: new THREE.Quaternion(...q('Head')) }
  if (teil === 'augen') return { ort: o('LeftEye').add(o('RightEye')).multiplyScalar(0.5), dreh: new THREE.Quaternion(...q('Head')) }
  if (teil === 'mund') return { ort: mit('Head', [0, 0.02 * m, 0.1 * m]), dreh: new THREE.Quaternion(...q('Head')) }
  if (teil === 'rumpf') return { ort: mit('Chest', [0, 0.02, 0]), dreh: new THREE.Quaternion(...q('Chest')) }
  if (teil === 'ruecken') { const r = k.ruecklage(); return { ort: new THREE.Vector3(...r.ort), dreh: new THREE.Quaternion(...qMal(r.dreh, UM)) } }
  const seite = teil === 'hand_l' ? 'Left' : 'Right', a = ARM[seite]
  return { ort: o(seite + 'Hand').lerp(o(seite + 'HandMiddle2'), 0.85).add(new THREE.Vector3(...qDreh(k.q[nr[seite + 'Hand']], [0, -0.02, 0]))), dreh: new THREE.Quaternion(...qMal(k.q[nr[seite + 'Hand']], [-a[0], -a[1], -a[2], a[3]])) }
}
export const HAUPTGELENKE = { nase: 'nase', hals: 'Neck1', schulter_l: 'LeftArm', schulter_r: 'RightArm', ellbogen_l: 'LeftForeArm', ellbogen_r: 'RightForeArm', hand_l: 'LeftHand', hand_r: 'RightHand', huefte_l: 'LeftLeg', huefte_r: 'RightLeg', knie_l: 'LeftShin', knie_r: 'RightShin', fuss_l: 'LeftFoot', fuss_r: 'RightFoot', finger_l: 'LeftHandMiddleEnd', finger_r: 'RightHandMiddleEnd' }
export const alle = (leib) => Object.fromEntries(V.knochen.map((n, j) => [n, { ort: leib.k.gelenkOrt(n), dreh: leib.k.q[j] }]))
/** World positions of the joints for the acceptance check. */
export const gelenkOrte = (leib) => Object.fromEntries(Object.entries(HAUPTGELENKE).map(([n, j]) => [n, j === 'nase' ? anLeib(leib, 'augen').ort.addScaledVector(new THREE.Vector3(...qDreh(leib.k.q[V.nr.Head], [0, -0.035, 0.03])), 1).toArray() : leib.k.gelenkOrt(j)]))
