// What moves in set pieces: washing, flags, curtains, plants and hanging lamps. Motion from leben.js, only the meshes here.
import * as THREE from 'three'
import { biege, biegsamAn, flattern } from './leben.js'
import { saat, welle } from './dynamik.js'

const SPALTEN = 14, ZEILEN = 10, WEIT = 20 // m, farther away the stirring of foliage would be smaller than a pixel
/** Cut: is the cell at (u, v), both 0 to 1, inside the fabric? */
const SCHNITT = {
  tuch: () => true,
  hemd: (u, v) => { const a = Math.abs(u - 0.5); return v < 0.3 ? !(v < 0.1 && a < 0.13) : a < 0.33 },
  hose: (u, v) => { const a = Math.abs(u - 0.5); return a < 0.36 && (v < 0.3 || a > 0.05) }
}
const MUSTER = [() => 1, (u) => (Math.floor(u * 7) % 2 ? 0.45 : 1), (u, v) => (Math.floor(v * 5) % 2 ? 0.5 : 1), (u, v) => (v > 0.8 ? 0.4 : 1)]

/** All fabric of a set piece as one mesh, or null. teile: from kulisse.js, with "tuch". */
export function tuchNetz(teile, seed) {
  const tuecher = teile.flatMap((t, teil) => (t.tuch ?? []).map((x) => ({ ...x, teil }))); if (!tuecher.length) return null
  const ort = [], farbe = [], teil = [], index = [], c = new THREE.Color(), stuecke = []
  for (const [nr, x] of tuecher.entries()) {
    const ab = ort.length / 3, innen = SCHNITT[x.schnitt] ?? SCHNITT.tuch, uv = []
    c.set(x.farbe)
    for (let j = 0; j <= ZEILEN; j++) for (let i = 0; i <= SPALTEN; i++) {
      const u0 = i / SPALTEN, v = j / ZEILEN, u = x.schnitt === 'wimpel' ? 0.5 + (u0 - 0.5) * (1 - v) : u0, m = (MUSTER[x.muster] ?? MUSTER[0])(u0, v)
      uv.push([u * x.b, v * x.h]); ort.push(0, 0, 0); farbe.push(c.r * m, c.g * m, c.b * m); teil.push(x.teil)
      if (i < SPALTEN && j < ZEILEN && innen((i + 0.5) / SPALTEN, (j + 0.5) / ZEILEN)) { const a = ab + j * (SPALTEN + 1) + i, b = a + SPALTEN + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
    }
    stuecke.push({ ...x, ab, uv, saat: saat(seed, 'tuch' + nr) })
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ort), 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(farbe), 3)); geo.setIndex(index); geo.computeVertexNormals()
  const netz = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  netz.castShadow = netz.receiveShadow = true; netz.frustumCulled = false
  Object.assign(netz.userData, { teil: new Uint16Array(teil), regt: true, verformt: true, tuecher: stuecke, stoff: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92 }) })
  return netz
}

/** biege for a whole instance: angle per point computed once, after that only multiplication. Trees have tens of thousands of points. */
function laub(x, [ax, az, zittern, zweig], t, ruhe, a) {
  if (!x.fest) {
    x.fest = new Float32Array(10 * x.n)
    for (let i = 0, j = 3 * x.ab; i < x.n; i++, j += 3) { const [w, z, o, ast, p] = biegsamAn(ruhe[j] - x.fuss[0], ruhe[j + 1] - x.fuss[1], ruhe[j + 2] - x.fuss[2], Math.max(x.hoehe, 0.05)); x.fest.set([w, z, Math.sin(o), Math.cos(o), Math.sin(1.3 * o), Math.cos(1.3 * o), Math.sin(0.7 * o), Math.cos(0.7 * o), ast * Math.sin(p), ast * Math.cos(p)], 10 * i) }
  }
  const F = x.fest, s1 = Math.sin(20 * t), c1 = Math.cos(20 * t), s2 = Math.sin(23 * t), c2 = Math.cos(23 * t), s3 = Math.sin(17 * t), c3 = Math.cos(17 * t), s4 = zweig * Math.sin(5.6 * t), c4 = zweig * Math.cos(5.6 * t)
  for (let i = 0, k = 0, j = 3 * x.ab; i < x.n; i++, k += 10, j += 3) { const w = F[k], z = zittern * F[k + 1], s = s4 * F[k + 9] + c4 * F[k + 8]; a[j] = ruhe[j] + ax * w + z * (s1 * F[k + 3] + c1 * F[k + 2]) + 0.6 * s; a[j + 1] = ruhe[j + 1] + 0.6 * z * (s2 * F[k + 5] + c2 * F[k + 4]) + s; a[j + 2] = ruhe[j + 2] + az * w + z * (s3 * F[k + 7] + c3 * F[k + 6]) + 0.4 * s }
}

const rest = (x, b) => ((x % b) + b) % b, sanft = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }
/** Leaves and paper in the wind: slide across the ground, lift off in gusts, tumble while doing so and otherwise stay lying. weg: from windweg(). Returns {ort, q, fein}. */
export function wirble(o, teil, t, mitte, weg) {
  const { raum: [bx, by, bz] } = o.schwarm, { z, platz } = teil, [sx, sz, kraft] = weg(t), leicht = 0.35 + 0.5 * z(4), w = (n, f) => welle(teil.r + n * 7919, t * f + 50 * teil.phase)
  const x = rest(platz[0] + bx / 2 + sx * leicht + 0.3 * w(1, 0.7), bx || 1), y = rest(platz[2] + bz / 2 + sz * leicht + 0.3 * w(2, 0.6), bz || 1)
  const hub = Math.min(1, Math.max(0, 0.5 + 0.9 * w(3, 0.55) - 0.55 * z(5))) ** 2 * Math.min(1, kraft), rand = (p, b) => (b ? sanft(Math.min(p, b - p) / Math.min(0.5, 0.1 * b)) : 1)
  const lauf = Math.hypot(sx, sz) * leicht, dreh = lauf * (1.5 + 3 * z(6)) + 6 * hub, achse = Math.atan2(sx, sz) + (z(7) - 0.5) * 1.4, liegt = 0.25 + 0.75 * sanft(hub * 5 + 0.6 * kraft - 0.3)
  return { ort: [mitte[0] + x - bx / 2, mitte[1] + 0.012 + by * hub, mitte[2] + y - bz / 2], achse: [Math.cos(achse), 0, -Math.sin(achse)], winkel: dreh * liegt, gier: 6.283 * z(8), fein: Math.min(rand(x, bx), rand(y, bz)) }
}
/** Distance [x, z] the wind has travelled up to t, plus its strength now. luft: t → [x, z] m/s as with the laundry. eigen: [x, z] m/s if the scene names direction and speed, then the wind only gives the gusts. */
export function windweg(luft, dauer, eigen) {
  const n = Math.ceil((dauer + 2) * 30), tab = new Float64Array(3 * (n + 1)); let mittel = 0
  for (let i = 0; i <= n; i++) mittel += Math.hypot(...luft(i / 30 - 1)) / (n + 1)
  for (let i = 0, x = 0, y = 0; i <= n; i++) { const [a, b] = luft(i / 30 - 1), v = Math.hypot(a, b), boe = mittel > 0.3 ? v / mittel : 1, [p, q] = eigen ? [eigen[0] * boe, eigen[1] * boe] : [a, b]; x += p / 30; y += q / 30; tab.set([x, y, Math.hypot(p, q) / 3], 3 * i) }
  return (t) => { const u = Math.min(n - 1e-6, Math.max(0, (t + 1) * 30)), i = Math.floor(u), f = u - i; return [0, 1, 2].map((k) => tab[3 * i + k] * (1 - f) + tab[3 * i + 3 + k] * f) }
}

/** Prepares the meshes of a set piece. luftBei: position in the world → (t → [x, z] in m/s). Returns a function (t, camera position) that poses everything. */
export function regsam(netze, wurzel, luftBei) {
  wurzel.updateMatrixWorld(true)
  const kurs = new THREE.Euler().setFromRotationMatrix(wurzel.matrixWorld, 'YXZ').y, c = Math.cos(kurs), s = Math.sin(kurs), welt = (p) => new THREE.Vector3(...p).applyMatrix4(wurzel.matrixWorld), tun = []
  for (const netz of netze) {
    const g = netz.geometry, P = g.attributes.position, a = P.array
    if (netz.userData.tuecher) {
      const alle = netz.userData.tuecher.map((x) => { const w = welt([x.x, x.y - x.h / 2, x.z]).toArray(); return { ...x, wind: luftBei(w), grad: (x.ry + kurs) * 180 / Math.PI + 180 } })
      tun.push((t) => {
        for (const x of alle) {
          const f = flattern(x.art, x.saat, x.wind, t, { breite: x.b, hoehe: x.h, kurs: x.grad }), cr = Math.cos(x.ry), sr = Math.sin(x.ry)
          let j = 3 * x.ab
          for (const [u, v] of x.uv) { const [du, dv, dn] = f(u, v), q = u - x.b / 2 + du; a[j++] = x.x + cr * q + sr * dn; a[j++] = x.y - v - dv; a[j++] = x.z - sr * q + cr * dn }
        }
        P.needsUpdate = true; g.computeVertexNormals()
      })
    } else if (netz.userData.biegt && netz.userData.stuecke) {
      const ruhe = a.slice(), alle = netz.userData.stuecke.map((x, i) => { const w = welt(x.fuss), luft = luftBei([w.x, w.y + 0.7 * x.hoehe, w.z]); return { ...x, w, saat: saat(x.teil + 1, 'pflanze' + i), still: true, wind: (u) => { const [wx, wz] = luft(u); return [wx * c - wz * s, wx * s + wz * c] } } })
      netz.userData.regt = netz.userData.verformt = true; netz.frustumCulled = false // deformed: rohfarbe keeps the points per neighbouring frame
      tun.push((t, auge) => {
        let neu = false
        for (const x of alle) {
          if (x.w.distanceTo(auge) > WEIT + x.hoehe) { if (!x.still) { a.set(ruhe.subarray(3 * x.ab, 3 * (x.ab + x.n)), 3 * x.ab); x.still = neu = true } continue }
          const f = biege(netz.userData.biegt, x.saat, x.wind, t, { hoehe: x.hoehe }), [fx, fy, fz] = x.fuss
          if (f.werte) laub(x, f.werte, t, ruhe, a)
          else for (let j = 3 * x.ab, e = j + 3 * x.n; j < e; j += 3) { const d = f(ruhe[j] - fx, ruhe[j + 1] - fy, ruhe[j + 2] - fz); a[j] = ruhe[j] + d[0]; a[j + 1] = ruhe[j + 1] + d[1]; a[j + 2] = ruhe[j + 2] + d[2] }
          x.still = false; neu = true
        }
        if (neu) P.needsUpdate = true
      })
    }
  }
  return tun.length ? (t, auge) => tun.forEach((f) => f(t, auge)) : null
}
