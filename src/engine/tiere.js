// Animals (animal.bird, .dog, .cat): closed skin from cross sections, moved on the CPU over a small skeleton. Front -z, feet at y = 0.
import * as THREE from 'three'
import { zufall } from './dynamik.js'

const TAU = Math.PI * 2, klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), glatt = (x) => { x = klemm(x); return x * x * (3 - 2 * x) }, misch = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u)
const dreh = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rest = (x) => x - Math.floor(x)

/** Collects skin, feather surfaces and eyes. b: [bone, second bone, share of the first]. */
function sammler() {
  const P = [], C = [], J = [], W = [], I = []
  const punkt = (p, c, b) => { P.push(...p); C.push(...c); J.push(b[0], b[1] ?? b[0]); W.push(b[2] ?? 1); return P.length / 3 - 1 }
  const vierecke = (a, b, zu) => { for (let k = 0; k + (zu ? 0 : 1) < a.length; k++) { const l = (k + 1) % a.length; I.push(a[k], a[l], b[k], a[l], b[l], b[k]) } }
  /** Cross sections [{p, r: [across, up], b, f: color or (sin of the angle: 1 top, -1 bottom; point) => color}]. oben sets where "up" points. */
  const rohr = (schnitte, n = 10, oben = [0, 1, 0]) => {
    const ringe = schnitte.map((s, i) => {
      const t = V(...schnitte[Math.min(i + 1, schnitte.length - 1)].p).sub(V(...schnitte[Math.max(i - 1, 0)].p)).normalize(), quer = V(...oben).cross(t).normalize(), hoch = t.clone().cross(quer)
      return Array.from({ length: n }, (_, k) => {
        const a = k / n * TAU, c = Math.cos(a) * s.r[0], h = Math.sin(a) * s.r[1], p = [s.p[0] + quer.x * c + hoch.x * h, s.p[1] + quer.y * c + hoch.y * h, s.p[2] + quer.z * c + hoch.z * h]
        return punkt(p, typeof s.f === 'function' ? s.f(Math.sin(a), p) : s.f, s.b)
      })
    })
    for (let i = 0; i + 1 < ringe.length; i++) vierecke(ringe[i], ringe[i + 1], true)
  }
  /** Flat feather surface: columns [{vorn, hinten, b}], f(u from front 0 to back 1, column) => color. */
  const blatt = (spalten, f, dicke, n = 8) => {
    for (const s of [1, -1]) {
      const reihen = spalten.map((q, j) => Array.from({ length: n + 1 }, (_, i) => { const p = misch(q.vorn, q.hinten, i / n); p[1] += s * dicke * Math.sin(Math.PI * klemm(0.08 + 0.92 * i / n)); return punkt(p, f(i / n, j), q.b) }))
      for (let j = 0; j + 1 < reihen.length; j++) vierecke(reihen[j], reihen[j + 1], false)
    }
  }
  const kugel = (p, r, f, b) => { const g = new THREE.IcosahedronGeometry(r, 0).attributes.position, von = P.length / 3; for (let i = 0; i < g.count; i++) punkt([p[0] + g.getX(i), p[1] + g.getY(i), p[2] + g.getZ(i)], f, b); for (let i = 0; i < g.count; i++) I.push(von + i) }
  return { P, C, J, W, I, rohr, blatt, kugel }
}

/** Mesh including skeleton. knochen: [[parent, pivot]], parents before children. haltung(input, matrix) => {bone: {q, v, s}}. */
function tier(s, knochen, hoehe, haltung) {
  const ruhe = new Float32Array(s.P), geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(ruhe.slice(), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(s.C), 3)); geo.setIndex(s.I); geo.computeVertexNormals()
  const ruheN = geo.attributes.normal.array.slice(), netz = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x8a8a92, side: THREE.DoubleSide }))
  netz.castShadow = netz.receiveShadow = true
  Object.assign(netz.userData, { regt: true, verformt: true, stoff: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }) })
  const M = knochen.map(() => new THREE.Matrix4()), T = new THREE.Matrix4(), eins = V(1, 1, 1), null0 = V(), still = new THREE.Quaternion()
  /** Matrix of a bone from the pose, its parents must already be set. */
  const matrix = (i, l) => { const [e, p] = knochen[i]; M[i].compose(V(...p).add(l?.v ?? null0), l?.q ?? still, l?.s ?? eins).multiply(T.makeTranslation(-p[0], -p[1], -p[2])); if (e >= 0) M[i].premultiply(M[e]); return M[i] }
  const stelle = (eingabe) => {
    const lagen = haltung(eingabe, matrix); knochen.forEach((_, i) => matrix(i, lagen[i]))
    const P = geo.attributes.position.array, N = geo.attributes.normal.array
    for (let i = 0, v = 0; i < P.length; i += 3, v++) {
      const a = M[s.J[2 * v]].elements, b = M[s.J[2 * v + 1]].elements, w = s.W[v], u = 1 - w, x = ruhe[i], y = ruhe[i + 1], z = ruhe[i + 2], nx = ruheN[i], ny = ruheN[i + 1], nz = ruheN[i + 2]
      for (let k = 0; k < 3; k++) {
        const m0 = w * a[k] + u * b[k], m1 = w * a[k + 4] + u * b[k + 4], m2 = w * a[k + 8] + u * b[k + 8]
        P[i + k] = m0 * x + m1 * y + m2 * z + w * a[k + 12] + u * b[k + 12]; N[i + k] = m0 * nx + m1 * ny + m2 * nz
      }
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true
  }
  stelle({}); geo.computeBoundingBox() // measures and contact count at rest
  geo.boundingSphere = new THREE.Sphere(V(0, hoehe / 2, 0), 4 * hoehe)
  const group = new THREE.Group(); group.add(netz)
  return { group, height: hoehe, animate: stelle, setTint() {} }
}

// ---------- Birds ----------

const VOEGEL = {
  taube: { mass: 1, rumpf: [0.25, 0.28, 0.34], bauch: [0.3, 0.32, 0.37], kopf: [0.12, 0.15, 0.2], hals: [[0.05, 0.22, 0.14], [0.24, 0.07, 0.26]], fluegel: [0.42, 0.46, 0.52], binde: [0.03, 0.035, 0.045], schwinge: [0.09, 0.1, 0.13], schwanz: [0.24, 0.27, 0.33], schnabel: [0.05, 0.045, 0.045], fuss: [0.55, 0.05, 0.035], auge: [0.55, 0.14, 0.01] },
  moewe: { mass: 1.35, rumpf: [0.78, 0.78, 0.76], bauch: [0.82, 0.82, 0.8], kopf: [0.82, 0.82, 0.8], hals: [[0.82, 0.82, 0.8], [0.8, 0.8, 0.78]], fluegel: [0.33, 0.37, 0.43], binde: [0.33, 0.37, 0.43], schwinge: [0.015, 0.015, 0.018], schwanz: [0.8, 0.8, 0.78], schnabel: [0.75, 0.45, 0.02], fuss: [0.65, 0.3, 0.25], auge: [0.02, 0.015, 0.01] },
  spatz: { mass: 0.68, rumpf: [0.19, 0.09, 0.035], bauch: [0.38, 0.3, 0.2], kopf: [0.16, 0.08, 0.04], hals: [[0.04, 0.025, 0.018], [0.36, 0.28, 0.19]], fluegel: [0.17, 0.08, 0.03], binde: [0.55, 0.45, 0.3], schwinge: [0.06, 0.035, 0.02], schwanz: [0.11, 0.06, 0.03], schnabel: [0.06, 0.04, 0.03], fuss: [0.35, 0.17, 0.1], auge: [0.01, 0.008, 0.006] }
}
// bones: 0 torso, 1 neck, 2 head, 3 tail, then per side arm, hand, leg, foot
const vogelKnochen = [[-1, [0, 0.08, 0.01]], [0, [0, 0.1, -0.05]], [1, [0, 0.145, -0.075]], [0, [0, 0.075, 0.065]],
  ...[-1, 1].flatMap((x, i) => [[0, [0.032 * x, 0.112, -0.02]], [4 + 4 * i, [0.15 * x, 0.112, -0.02]], [0, [0.022 * x, 0.055, 0]], [6 + 4 * i, [0.022 * x, 0.012, 0.002]]])]
/** Folded wing: span toward the back, trailing edge downward. */
const ANGELEGT = [-1, 1].map((x) => dreh(0, -0.2 * x, -0.22 * x).multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, x), V(-x, 0, 0), V(0, -1, 0)))))

function vogel(art, saat) {
  const A = VOEGEL[art], k = A.mass, hell = 0.85 + 0.3 * zufall(saat, 3), c = (f) => f.map((x) => x * hell), s = sammler(), at = (x, y, z) => [x * k, y * k, z * k]
  const ring = (z, y, rx, ry, b, f) => ({ p: at(0, y, z), r: [rx * k, ry * k], b, f })
  const leib = (oben) => oben > -0.15 ? c(A.rumpf) : c(A.bauch)
  s.rohr([[0.092, 0.07, 0.001, 0.001], [0.072, 0.072, 0.022, 0.022], [0.04, 0.078, 0.037, 0.038], [0.005, 0.083, 0.047, 0.047], [-0.03, 0.09, 0.046, 0.048], [-0.055, 0.098, 0.036, 0.039], [-0.07, 0.106, 0.019, 0.021], [-0.077, 0.109, 0.001, 0.001]].map(([z, y, rx, ry]) => ring(z, y, rx, ry, [0], leib)), 14)
  const schimmer = (i) => (oben, p) => misch(A.hals[0], A.hals[1], klemm(0.5 + 0.7 * Math.sin(p[1] / k * 160 + p[0] / k * 120 + i)))
  s.rohr([ring(-0.04, 0.092, 0.031, 0.031, [0], c(A.rumpf)), ring(-0.055, 0.11, 0.025, 0.025, [0, 1, 0.4], schimmer(0)), ring(-0.067, 0.128, 0.02, 0.02, [1], schimmer(1)), ring(-0.076, 0.145, 0.019, 0.019, [1, 2, 0.4], c(A.kopf))], 12)
  s.rohr([[-0.058, 0.152, 0.001, 0.001], [-0.066, 0.153, 0.017, 0.018], [-0.08, 0.155, 0.023, 0.023], [-0.094, 0.153, 0.019, 0.019], [-0.103, 0.15, 0.01, 0.01]].map(([z, y, rx, ry]) => ring(z, y, rx, ry, [2], c(A.kopf))), 12)
  s.rohr([ring(-0.1, 0.15, 0.008, 0.008, [2], [0.6, 0.55, 0.5]), ring(-0.11, 0.149, 0.0055, 0.006, [2], A.schnabel), ring(-0.126, 0.146, 0.0028, 0.003, [2], A.schnabel), ring(-0.133, 0.143, 0.0004, 0.0004, [2], A.schnabel)], 8)
  for (const x of [-1, 1]) s.kugel(at(0.0205 * x, 0.158, -0.088), 0.0048 * k, A.auge, [2])
  s.blatt([-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) => ({ vorn: at(0.018 * u, 0.082, 0.055), hinten: at(0.038 * u, 0.06 - 0.004 * u * u, 0.158 - 0.01 * u * u), b: [3] })), (u) => u > 0.72 && art === 'taube' ? c(A.binde) : c(A.schwanz), 0.003 * k)
  ;[-1, 1].forEach((x, i) => {
    const arm = 4 + 4 * i, hand = arm + 1
    const spalte = (sx, zv, zh, b) => ({ vorn: at(sx * x, 0.112, zv), hinten: at(sx * x, 0.112, zh), b })
    // secondaries with two bars diagonally across the wing, the coverts in front of them
    const armSpalten = Array.from({ length: 13 }, (_, j) => spalte(0.03 + 0.01 * j, -0.045 - 0.007 * Math.sin(Math.PI * j / 12), 0.06 + 0.008 * Math.sin(Math.PI * j / 12) - 0.002 * (j % 2), j < 12 ? [arm] : [arm, hand, 0.5]))
    s.blatt(armSpalten, (u, j) => { const q = 0.01 * j - 0.045 * u, binde = u > 0.3 && (Math.abs(q - 0.022) < 0.0095 || Math.abs(q - 0.057) < 0.0095); return binde ? c(A.binde) : u > 0.95 ? c(A.schwinge) : c(A.fluegel) }, 0.005 * k)
    s.blatt([spalte(0.15, -0.046, 0.058, [arm, hand, 0.5]), spalte(0.175, -0.041, 0.062, [hand]), spalte(0.195, -0.035, 0.054, [hand]), spalte(0.215, -0.029, 0.056, [hand]), spalte(0.235, -0.022, 0.047, [hand]), spalte(0.255, -0.015, 0.048, [hand]), spalte(0.275, -0.006, 0.038, [hand]), spalte(0.31, 0.022, 0.036, [hand])],
      (u, j) => u > 0.6 || j > 5 ? c(A.schwinge) : c(A.fluegel), 0.003 * k)
    const bein = arm + 2, fuss = arm + 3, glied = (p, r, b) => ({ p: at(...p), r: [r * k, r * k], b, f: A.fuss })
    s.rohr([glied([0.022 * x, 0.058, 0], 0.008, [bein]), glied([0.022 * x, 0.035, 0.001], 0.0046, [bein]), glied([0.022 * x, 0.012, 0.002], 0.0042, [bein, fuss, 0.5]), glied([0.022 * x, 0.004, 0.001], 0.004, [fuss])], 6, [0, 0, 1])
    for (const [dx, dz] of [[-0.014, -0.022], [0, -0.028], [0.014, -0.022], [0, 0.017]]) s.rohr([glied([0.022 * x, 0.005, 0], 0.0036, [fuss]), glied([0.022 * x + dx * 0.6, 0.0035, dz * 0.6], 0.003, [fuss]), glied([0.022 * x + dx, 0.001, dz], 0.0005, [fuss])], 5)
  })
  return tier(s, vogelKnochen.map(([e, p]) => [e, at(...p)]), 0.18 * k, ({ gait, speed = 0, distance = 0, time = 0, fliegt = gait === 'fly' || speed > 1.5, nick, gleit = 0 }) => {
    const l = {}, w = TAU * 6.3 * time + saat % 7, takt = time * 0.45 + saat % 13
    nick ??= speed <= 0.03 && rest(takt) < 0.3 && zufall(saat, Math.floor(takt)) < 0.5 ? Math.abs(Math.sin(rest(takt) / 0.3 * TAU)) : 0 // without a setting it pecks now and then
    if (fliegt) {
      const schlag = (1 - gleit) * Math.sin(w), spitze = (1 - gleit) * Math.sin(w - 1.1), heben = (1 - gleit) * Math.max(0, Math.cos(w))
      l[0] = { q: dreh(0.08), v: V(0, -0.012 * k * schlag, 0) }; l[1] = { q: dreh(-0.55) }; l[2] = { q: dreh(0.45) }; l[3] = { q: dreh(0.05 * schlag), s: V(1.4, 1, 1) }
      ;[-1, 1].forEach((x, i) => { l[4 + 4 * i] = { q: dreh(0, 0, x * (0.15 + 0.85 * schlag)) }; l[5 + 4 * i] = { q: dreh(0, -x * 0.55 * heben, x * (0.05 + 0.5 * spitze)) }; l[6 + 4 * i] = { q: dreh(-1.45) } })
      return l
    }
    const geht = speed > 0.03, p = distance / (0.085 * k), q = rest(2 * p), ruck = geht ? (q < 0.7 ? q / 0.7 - 0.5 : 0.5 - glatt((q - 0.7) / 0.3)) * 0.026 * k : 0
    const schau = geht || nick > 0.1 ? 0 : 0.7 * Math.sin(Math.floor(time * 1.6 + saat % 5) * 2.4) // jerkily, the way birds look
    l[0] = { q: dreh(-0.45 * nick, 0, geht ? 0.07 * Math.sin(TAU * p) : 0) }; l[1] = { q: dreh(-1.05 * nick), v: V(0, 0, 0.5 * ruck) }; l[2] = { q: dreh(0.15 * nick, schau, 0), v: V(0, 0, 0.5 * ruck) }
    ;[-1, 1].forEach((x, i) => {
      const a = TAU * p + (x > 0 ? Math.PI : 0), schwung = geht ? 0.55 * Math.sin(a) : 0
      l[4 + 4 * i] = { q: ANGELEGT[i], s: V(0.56, 1, 0.62), v: V(0.015 * x * k, -0.019 * k, 0) }
      l[6 + 4 * i] = { q: dreh(schwung + 0.45 * nick), v: V(0, geht ? 0.008 * k * Math.max(0, Math.cos(a)) : 0, 0) }; l[7 + 4 * i] = { q: dreh(-schwung) }
    })
    return l
  })
}

// ---------- Dog and cat ----------

/** Measures in meters. achse from rump to nose: [z, y, across, up, bone 0 torso to 3 head]; beine: shoulder, elbow, joint, toe as [y, z, thickness]; schwanz: [y, z, thickness]. */
const HUND = {
  hoehe: 0.72, x: 0.085, hals: [0.47, -0.22], kopfPunkt: [0.605, -0.35], augen: [0.052, 0.666, -0.478, 0.013],
  achse: [[0.34, 0.47, 0.004, 0.004, 0], [0.31, 0.47, 0.08, 0.092, 0], [0.24, 0.465, 0.115, 0.128, 0], [0.13, 0.455, 0.108, 0.12, 0.2], [0.02, 0.448, 0.12, 0.138, 0.5], [-0.09, 0.435, 0.135, 0.168, 0.9], [-0.18, 0.445, 0.132, 0.168, 1],
    [-0.255, 0.48, 0.11, 0.135, 1.2], [-0.3, 0.54, 0.082, 0.096, 1.8], [-0.335, 0.6, 0.07, 0.078, 2.2], [-0.375, 0.638, 0.084, 0.086, 2.8], [-0.415, 0.643, 0.09, 0.087, 3], [-0.455, 0.64, 0.08, 0.075, 3], [-0.49, 0.62, 0.064, 0.058, 3], [-0.535, 0.61, 0.056, 0.054, 3], [-0.578, 0.604, 0.05, 0.047, 3], [-0.603, 0.603, 0.038, 0.036, 3], [-0.618, 0.602, 0.002, 0.002, 3]],
  vorn: [[0.44, -0.2, 0.068], [0.27, -0.165, 0.045], [0.085, -0.2, 0.031], [0.028, -0.235, 0.04]], hinten: [[0.47, 0.22, 0.09], [0.29, 0.165, 0.052], [0.125, 0.275, 0.03], [0.028, 0.245, 0.04]],
  schwanz: [[0.5, 0.31, 0.048], [0.545, 0.42, 0.042], [0.575, 0.53, 0.032], [0.6, 0.63, 0.006]], trab: 1.5, galopp: 3.6, ohr: [0.12, 0.09]
}
const KATZE = {
  hoehe: 0.33, x: 0.042, hals: [0.225, -0.1], kopfPunkt: [0.275, -0.165], augen: [0.024, 0.298, -0.239, 0.0085],
  achse: [[0.155, 0.225, 0.002, 0.002, 0], [0.14, 0.224, 0.044, 0.048, 0], [0.105, 0.222, 0.062, 0.07, 0], [0.05, 0.215, 0.057, 0.064, 0.2], [0, 0.212, 0.061, 0.069, 0.5], [-0.05, 0.21, 0.065, 0.075, 0.9], [-0.092, 0.216, 0.061, 0.07, 1],
    [-0.122, 0.232, 0.048, 0.056, 1.3], [-0.14, 0.257, 0.038, 0.042, 1.8], [-0.153, 0.278, 0.041, 0.041, 2.4], [-0.17, 0.294, 0.056, 0.052, 2.9], [-0.195, 0.297, 0.064, 0.056, 3], [-0.218, 0.292, 0.058, 0.05, 3], [-0.236, 0.281, 0.037, 0.031, 3], [-0.247, 0.276, 0.021, 0.017, 3], [-0.253, 0.275, 0.002, 0.002, 3]],
  vorn: [[0.215, -0.095, 0.032], [0.125, -0.076, 0.021], [0.038, -0.097, 0.015], [0.015, -0.115, 0.019]], hinten: [[0.228, 0.105, 0.045], [0.14, 0.072, 0.027], [0.062, 0.135, 0.015], [0.015, 0.118, 0.019]],
  schwanz: [[0.235, 0.14, 0.023], [0.245, 0.22, 0.02], [0.275, 0.3, 0.019], [0.33, 0.36, 0.01]], trab: 1.2, galopp: 2.6, ohr: [0.14, 0.11]
}
// bones: 0 torso, 1 chest, 2 neck, 3 head, 4 5 ears, 6 7 8 tail, then legs front left, right, back left, right: upper, lower, paw
function knochenVon(M) {
  const p = (y, z, x = 0) => [x, y, z], K = [[-1, p(M.achse[2][1], M.hinten[0][1])], [0, p(M.achse[4][1], 0)], [1, p(...M.hals)], [2, p(...M.kopfPunkt)]]
  for (const x of [-1, 1]) K.push([3, p(M.kopfPunkt[0] + M.ohr[0] * M.hoehe, M.kopfPunkt[1] - 0.05 * M.hoehe, x * M.ohr[1] * M.hoehe)])
  M.schwanz.slice(0, 3).forEach(([y, z], i) => K.push([i ? 5 + i : 0, p(y, z)]))
  for (const [bein, eltern] of [[M.vorn, 1], [M.hinten, 0]]) for (const x of [-1, 1]) { const n = K.length; bein.slice(0, 3).forEach(([y, z], i) => K.push([i ? n + i - 1 : eltern, p(y, z, x * M.x)])) }
  return K
}
const FELL = [['black|schwarz', [0.026, 0.022, 0.019]], ['white|wei(ß|ss)', [0.72, 0.68, 0.6]], ['golden|retriever', [0.48, 0.25, 0.07]], ['brown|braun|chocolate', [0.14, 0.062, 0.026]], ['gr[ea]y|grau', [0.17, 0.17, 0.18]], ['ginger|orange|red|rot', [0.5, 0.17, 0.025]], ['cream|beige|tan\\b|blond', [0.62, 0.46, 0.26]]]
const MUSTER = [['spotted|dalmatian|gefleckt|piebald', 'flecken'], ['shepherd|schäfer|rottweiler|black and tan', 'sattel'], ['tabby|striped|getigert', 'streifen'], ['tuxedo|white (chest|paws|socks)', 'latz'], ['calico|tricolou?r', 'dreifarbig']]
const WURF = {
  hund: [[[0.48, 0.25, 0.07], 'latz'], [[0.14, 0.062, 0.026], 'latz'], [[0.018, 0.015, 0.013], 'latz'], [[0.62, 0.46, 0.26], 'voll'], [[0.72, 0.68, 0.6], 'flecken'], [[0.45, 0.22, 0.07], 'sattel']],
  katze: [[[0.2, 0.17, 0.13], 'streifen'], [[0.5, 0.19, 0.03], 'streifen'], [[0.018, 0.015, 0.013], 'voll'], [[0.018, 0.015, 0.013], 'latz'], [[0.72, 0.68, 0.6], 'voll'], [[0.72, 0.68, 0.6], 'dreifarbig']]
}
/** Soft grid noise in space, 0 to 1. */
function rauschen(saat, x, y, z) {
  const h = (i, j, k) => zufall(saat, i * 57 + j * 131 + k * 17), i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = glatt(x - i), v = glatt(y - j), w = glatt(z - k), m = (a, b, t) => a + (b - a) * t
  return m(m(m(h(i, j, k), h(i + 1, j, k), u), m(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), m(m(h(i, j, k + 1), h(i + 1, j, k + 1), u), m(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w)
}
/** Fur: (body part) => (sin up, point) => color. Color and pattern from the text, otherwise per seed. */
function fell(art, saat, text, M, vorgabe) {
  const wurf = WURF[art][Math.floor(zufall(saat, 7) * WURF[art].length)], farbe = vorgabe || FELL.find(([w]) => new RegExp('\\b(' + w + ')').test(text))?.[1], muster = MUSTER.find(([w]) => new RegExp(w).test(text))?.[1] ?? (farbe ? (zufall(saat, 8) < 0.4 ? 'latz' : 'voll') : wurf[1])
  // "black and tan": tan with a black saddle, not black with black
  const grund = (muster === 'sattel' && !vorgabe ? [0.42, 0.2, 0.06] : farbe ?? wurf[0]).map((x) => x * (0.85 + 0.3 * zufall(saat, 9))), weiss = [0.75, 0.71, 0.63], dunkel = grund.map((x) => x * 0.22), h = M.hoehe
  return (teil) => (oben, p) => {
    const n = (f, s) => rauschen(saat + s, p[0] * f / h, p[1] * f / h, p[2] * f / h)
    let c = grund.map((x) => x * (0.86 + 0.28 * n(22, 1)) * (oben > 0.5 ? 0.85 : oben < -0.5 ? 1.15 : 1))
    if (teil === 'ohr') c = c.map((x) => x * 0.7)
    if (muster === 'latz' && (p[1] < 0.12 * h || (teil === 'rumpf' && oben < -0.2 && p[2] < 0) || (teil === 'hals' && oben < -0.2) || (teil === 'kopf' && oben < -0.3))) c = weiss
    if (muster === 'sattel') c = (teil === 'rumpf' && oben > 0) || teil === 'schwanz' || teil === 'ohr' || (teil === 'kopf' && p[2] < -0.72 * h) ? [0.022, 0.018, 0.015] : c
    if (muster === 'streifen' && Math.sin(p[2] / h * 55 + 2.5 * n(7, 2) + (teil === 'bein' || teil === 'kopf' ? p[1] / h * 55 : 0)) > 0.35 && (oben > -0.6 || teil === 'bein')) c = dunkel
    if (muster === 'flecken' && n(9, 3) > 0.62) c = farbe ? dunkel : [0.09, 0.045, 0.022]
    if (muster === 'dreifarbig') c = n(6, 4) > 0.56 ? [0.5, 0.19, 0.03] : n(6, 5) > 0.58 ? [0.018, 0.015, 0.013] : weiss
    return c
  }
}

const GANG = { schritt: { weit: 1.5, stand: 0.65, hoch: 0.14, ab: [0.25, 0.75, 0, 0.5] }, trab: { weit: 2.2, stand: 0.5, hoch: 0.2, ab: [0, 0.5, 0.5, 0] }, galopp: { weit: 3.2, stand: 0.36, hoch: 0.28, ab: [0.5, 0.62, 0, 0.12] } }

function vierbeiner(art, saat, text, farbe) {
  const M = art === 'hund' ? HUND : KATZE, s = sammler(), f = fell(art, saat, text, M, farbe), h = M.hoehe, K = knochenVon(M), katze = art === 'katze'
  const stehohr = katze || /shepherd|schäfer|husky|terrier|corgi/.test(text) || (!/retriever|labrador|spaniel|beagle|hound|dackel|dachshund/.test(text) && zufall(saat, 11) < 0.45)
  /** Intermediate cross sections, smooth through the given ones: round outline, and stripes and spots have enough points. */
  const fein = (reihe, n) => reihe.slice(1).flatMap((b, i) => Array.from({ length: n + (i === reihe.length - 2) }, (_, j) => {
    const a = reihe[i], v = reihe[Math.max(0, i - 1)], w = reihe[Math.min(reihe.length - 1, i + 2)], u = j / n
    return a.map((x, k) => { const y = x + 0.5 * u * (b[k] - v[k] + u * (2 * v[k] - 5 * x + 4 * b[k] - w[k] + u * (3 * (x - b[k]) + w[k] - v[k]))); return k < 2 ? y : Math.max(0.001, y) })
  }))
  // torso, neck and head in one piece, otherwise the seams show
  s.rohr(fein(M.achse, 3).map(([z, y, rx, ry, k]) => { const q = klemm(k, 0, 3), i = Math.floor(q); return { p: [0, y, z], r: [rx, ry], b: [i, Math.min(3, i + 1), 1 - (q - i)], f: f(q < 1.5 ? 'rumpf' : q < 2.6 ? 'hals' : 'kopf') } }), 16)
  const [nz, ny] = M.achse.at(-2)
  s.kugel([0, ny + (katze ? 0.006 : 0.014), nz - (katze ? 0.001 : 0.004)], katze ? 0.0085 : 0.026, katze ? [0.45, 0.16, 0.15] : [0.012, 0.01, 0.009], [3])
  const [ax, ay, az, ar] = M.augen
  for (const x of [-1, 1]) s.kugel([ax * x, ay, az], ar, katze ? [0.3, 0.33, 0.02] : [0.02, 0.01, 0.005], [3])
  if (katze) for (const x of [-1, 1]) s.kugel([(ax + 0.0012) * x, ay, az - ar * 0.75], ar * 0.45, [0.005, 0.005, 0.004], [3])
  ;[-1, 1].forEach((x, i) => {
    const [ox, oy, oz] = K[4 + i][1], punkt = (dx, dy, dz, rx, ry) => ({ p: [ox + x * dx * h, oy + dy * h, oz + dz * h], r: [rx * h, ry * h], b: [4 + i], f: f('ohr') })
    if (stehohr) s.rohr([punkt(-0.01, -0.03, 0, 0.07, 0.028), punkt(0.014, 0.055, 0.004, 0.048, 0.015), punkt(0.034, katze ? 0.15 : 0.115, 0.008, 0.002, 0.002)], 8, [0, 0, 1])
    else s.rohr([punkt(-0.02, -0.005, 0.004, 0.022, 0.045), punkt(0.03, -0.022, 0.01, 0.018, 0.078), punkt(0.045, -0.1, 0.004, 0.015, 0.064), punkt(0.043, -0.17, -0.004, 0.004, 0.012)], 8, [0, 0, 1]) // hanging: flat against the head
  })
  s.rohr(M.schwanz.map(([y, z, r], i) => ({ p: [0, y, z], r: [r, r], b: [[0, 6, 0.3], [6, 7, 0.5], [7, 8, 0.5], [8]][i], f: f('schwanz') })), 8)
  ;[M.vorn, M.vorn, M.hinten, M.hinten].forEach((bein, i) => {
    const x = (i % 2 ? 1 : -1) * M.x, [a, b, c] = [9 + 3 * i, 10 + 3 * i, 11 + 3 * i], [s0, e, g, z] = bein, hinten = i > 1
    const ring = (p, r, k, breit = 1, ry = r) => ({ p: [x * (p[0] > 0.6 * e[0] + 0.4 * s0[0] ? 0.72 : 1), p[0], p[1]], r: [r * breit, ry], b: k, f: f('bein') }), zwischen = (u, v, t) => misch(u, v, t)
    s.rohr([ring([s0[0] + 0.05 * h, s0[1]], s0[2] * 0.2, [a], 0.6), ring(s0, s0[2], [a], 0.56, s0[2] * (hinten ? 1.3 : 1.05)), ring(zwischen(s0, e, 0.55), (s0[2] + e[2]) * 0.5, [a], 0.8, (s0[2] + e[2]) * (hinten ? 0.65 : 0.52)), ring(e, e[2], [a, b, 0.5]), ring(zwischen(e, g, 0.5), (e[2] + g[2]) * 0.46, [b]), ring(g, g[2], [b, c, 0.5]), ring(zwischen(g, z, 0.6), z[2] * 0.82, [c]), ring([z[0], z[1]], z[2], [c], 1.15, z[0]), ring([z[0] * 0.7, z[1] - 1.1 * z[2]], 0.002, [c])], 9, [0, 0, -1])
  })

  // two limbs to one target: angle 0 points down, larger toward the back
  const winkel = (a, b) => Math.atan2(b[1] - a[1], -(b[0] - a[0])), lang = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), inv = new THREE.Matrix4()
  const bein = h * (katze ? 0.66 : 0.62)
  return tier(s, K, h, ({ gait = 'stand', speed = 0, distance = 0, time = 0 }, matrix) => {
    const ruht = gait === 'sit' ? 'sitzt' : gait === 'lie' || gait === 'fall' ? 'liegt' : null
    const gang = ruht ? null : speed < 0.08 ? null : gait === 'run' || speed > M.galopp ? 'galopp' : speed > M.trab ? 'trab' : 'schritt', G = gang && GANG[gang]
    const p = G ? distance / (G.weit * bein) : 0, l = {}, w = (n, fr) => Math.sin(time * fr + (saat % 97) + n * 2.1)
    const bob = !G ? 0 : gang === 'galopp' ? 0.07 * bein * Math.sin(TAU * p) : (gang === 'trab' ? 0.03 : 0.012) * bein * Math.sin(2 * TAU * p)
    const kippen = gang === 'galopp' ? 0.1 * Math.sin(TAU * p + 1.2) : ruht === 'sitzt' ? 0.5 : 0, senken = ruht === 'sitzt' ? -0.5 * bein : ruht === 'liegt' ? 0.004 - Math.min(...M.achse.map((r) => r[1] - r[3])) : 0, brust = gang === 'galopp' ? -0.08 * Math.sin(TAU * p) : 0
    l[0] = { q: dreh(kippen), v: V(0, bob + senken, 0) }; l[1] = { q: dreh(brust) }
    const schnuppert = !G && !ruht && !katze && time ? glatt((w(1, 0.45) - 0.55) / 0.3) : 0
    l[2] = { q: dreh(-kippen * 0.75 - 1.0 * schnuppert - (gang === 'galopp' ? 0.25 : 0), G ? 0 : 0.25 * w(2, 0.7)) }
    l[3] = { q: dreh(0.45 * schnuppert - (G ? bob * 1.5 / h : 0) + (G ? 0 : 0.06 * w(3, 1.3)), G ? 0 : 0.35 * w(4, 0.55) * (1 - schnuppert), 0) }
    for (const i of [0, 1]) l[4 + i] = { q: dreh((gang === 'galopp' ? 0.5 : 0) + Math.max(0, w(5 + i, 3.1) - 0.93) * 4, 0, 0) }
    const wedeln = katze ? 0.35 : G ? 0.25 : 0.55, takt = katze ? 2.1 : 15
    l[6] = { q: dreh(ruht ? 0.45 - kippen : katze ? (G ? -0.95 : 0.25) : -0.2, wedeln * w(7, takt) * 0.6, 0) }
    l[7] = { q: dreh(katze && G ? -0.25 : 0.08, wedeln * w(7 - 0.4, takt) * 0.6, 0) }; l[8] = { q: dreh(katze ? -0.35 : 0, wedeln * w(7 - 0.8, takt) * 0.6, 0) }
    const M0 = matrix(0, l[0]), M1 = matrix(1, l[1])
    ;[M.vorn, M.vorn, M.hinten, M.hinten].forEach((B, i) => {
      const [s0, e, g, z] = B, hinten = i > 1, x = (i % 2 ? 1 : -1) * M.x
      let zz = z[1], zy = 0, roll = 0, flach = false
      if (G) {
        const u = rest(p + G.ab[i]), weit = G.weit * bein * G.stand
        if (u < G.stand) zz += weit * (u / G.stand - 0.5)
        else { const t = (u - G.stand) / (1 - G.stand); zz += weit * (0.5 - glatt(t)); zy = G.hoch * bein * Math.sin(Math.PI * t); roll = 0.9 * Math.sin(Math.PI * t) }
      } else if (ruht === 'sitzt' && hinten) { zz -= 0.3 * bein; flach = true } else if (ruht === 'liegt') { zz += hinten ? -0.3 * bein : -0.8 * bein; flach = true }
      // the target is the lowest joint. The paw stays as at rest, lies flat forward when resting and bends back during the swing
      const drall = flach ? winkel(g, z) + 1.5 : -roll * (hinten ? 0.6 : 1), c = Math.cos(drall), sn = Math.sin(drall), dy = g[0] - z[0], dz = g[1] - z[1]
      const ziel = V(x, z[0] + zy + dy * c - dz * sn, zz + dy * sn + dz * c).applyMatrix4(inv.copy(hinten ? M0 : M1).invert())
      const a = lang(s0, e), b = lang(e, g), t = [ziel.y, ziel.z], d = klemm(lang(s0, t), Math.abs(a - b) + 0.002, a + b - 0.002), seite = hinten ? -1 : 1
      const oben = winkel(s0, t) + seite * Math.acos(klemm((a * a + d * d - b * b) / (2 * a * d), -1, 1)), knie = [s0[0] - a * Math.cos(oben), s0[1] + a * Math.sin(oben)], unten = winkel(knie, t)
      const fo = winkel(s0, e) - oben, fu = winkel(e, g) - unten
      l[9 + 3 * i] = { q: dreh(fo) }; l[10 + 3 * i] = { q: dreh(fu - fo) }; l[11 + 3 * i] = { q: dreh(drall - fu - kippen - (hinten ? 0 : brust)) }
    })
    return l
  })
}

// ---------- Hooks for buehne.js ----------

export const istTier = (form) => /^animal\.(bird|dog|cat)$/.test(form)
/** Like buildAsset: {group, height, animate}. text: description from the tags (bird species, fur color), farbe: fixed fur color [r, g, b], saat: distinguishes animals of the same species. */
export function baueTier(form, { saat = 1, text = '', farbe } = {}) {
  const t = text.toLowerCase()
  if (form === 'animal.bird') return vogel(/gull|möwe|moewe/.test(t) ? 'moewe' : /sparrow|spatz|sperling|finch/.test(t) ? 'spatz' : 'taube', saat >>> 0)
  return vierbeiner(form === 'animal.cat' ? 'katze' : 'hund', saat >>> 0, t, farbe)
}
