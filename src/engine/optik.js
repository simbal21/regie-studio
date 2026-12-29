// For the stage after the video (python/linse.py): path of every pixel during the exposure and where the light sources sit in the frame.
import * as THREE from 'three'
import { linear } from '../szene/effekte.js'

const HALB = 0.25 // images before and after the center: 180 degree shutter
const RAD = Math.PI / 180
export const TEILER = 2 // the motion path is at half image size

const wegMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { vor: { value: new THREE.Matrix4() }, nach: { value: new THREE.Matrix4() }, dingVor: { value: new THREE.Matrix4() }, dingNach: { value: new THREE.Matrix4() }, knochenVor: { value: null }, knochenNach: { value: null }, frei: { value: 0 }, hoch: { value: 1 } },
  // The mesh itself stands at the current frame. Bones or points before and after it are added separately
  vertexShader: `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
attribute vec3 punkteVor, punkteNach; uniform float frei;
uniform mat4 vor, nach, dingVor, dingNach; varying vec4 a, b; varying float z;
#ifdef USE_SKINNING
uniform highp sampler2D knochenVor, knochenNach;
mat4 knochen(highp sampler2D s, float i) { int n = textureSize(s, 0).x, j = int(i) * 4, x = j % n, y = j / n; return mat4(texelFetch(s, ivec2(x, y), 0), texelFetch(s, ivec2(x + 1, y), 0), texelFetch(s, ivec2(x + 2, y), 0), texelFetch(s, ivec2(x + 3, y), 0)); }
vec4 haut(highp sampler2D s, vec4 p) { p = bindMatrix * p; return bindMatrixInverse * (knochen(s, skinIndex.x) * p * skinWeight.x + knochen(s, skinIndex.y) * p * skinWeight.y + knochen(s, skinIndex.z) * p * skinWeight.z + knochen(s, skinIndex.w) * p * skinWeight.w); }
#endif
void main() {
#include <skinbase_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
vec4 p = vec4(transformed, 1.0);
#include <skinning_vertex>
#ifdef USE_SKINNING
a = vor * dingVor * haut(knochenVor, p); b = nach * dingNach * haut(knochenNach, p);
#else
#ifdef USE_INSTANCING
p = instanceMatrix * p;
#endif
a = vor * dingVor * (frei > 0.5 ? vec4(punkteVor, 1.0) : p); b = nach * dingNach * (frei > 0.5 ? vec4(punkteNach, 1.0) : p);
#endif
#include <project_vertex>
z = -mvPosition.z;
}`,
  fragmentShader: 'uniform float hoch; varying vec4 a, b; varying float z;\nvoid main() { vec2 v = a.w > 0.01 && b.w > 0.01 ? (b.xy / b.w - a.xy / a.w) * vec2(0.5, -0.5 * hoch) : vec2(0.0); gl_FragColor = vec4(v, z, 1.0); }'
})

/** Pose of all meshes and of the camera at this time. */
function merke(B, t, stelle) {
  stelle(t)
  const k = B.kamera, netze = new Map()
  for (const d of B.dinge) for (const m of d.meshes) {
    const s = m.isSkinnedMesh && m.skeleton
    if (s) { s.update(); if (!s.boneTexture) s.computeBoneTexture() }
    netze.set(m, { lage: m.matrixWorld.clone(), punkte: m.userData.verformt && m.geometry.attributes.position.array.slice(), knochen: s && new THREE.DataTexture(s.boneMatrices.slice(), s.boneTexture.image.width, s.boneTexture.image.height, THREE.RGBAFormat, THREE.FloatType) })
  }
  for (const { knochen } of netze.values()) if (knochen) knochen.needsUpdate = true
  return { sicht: new THREE.Matrix4().multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse), netze }
}

/** Motion path in image widths per frame (dx to the right, dy down) and distance, row 0 at the top. Afterwards the stage is at t.
 *  werkzeug: stelle(t), rendere(material, w, h) -> Float32Array rgba, row 0 at the bottom */
export function weg(B, t, { stelle, rendere }) {
  const w = Math.round(B.w / TEILER), h = Math.round(B.h / TEILER), dt = 1 / B.szene.fps, von = Math.max(0, t - HALB * dt), bis = Math.max(von + 1e-4, Math.min(B.szene.dauer, t + HALB * dt)), je = dt / (bis - von)
  const vor = merke(B, von, stelle), nach = merke(B, bis, stelle), u = wegMat.uniforms
  stelle(t)
  u.vor.value.copy(vor.sicht); u.nach.value.copy(nach.sicht); u.hoch.value = B.h / B.w
  const netze = [B.boden, ...vor.netze.keys()]
  for (const [m, a] of vor.netze) if (a.punkte) for (const [k, x] of [['punkteVor', a], ['punkteNach', nach.netze.get(m)]]) { const g = m.geometry; if (g.attributes[k]) { g.attributes[k].array.set(x.punkte); g.attributes[k].needsUpdate = true } else g.setAttribute(k, new THREE.BufferAttribute(x.punkte, 3)) }
  for (const m of netze) m.onBeforeRender = (_r, _s, _k, _g, mat) => {
    if (mat !== wegMat) return
    const a = vor.netze.get(m), b = nach.netze.get(m)
    u.dingVor.value.copy(a?.lage ?? m.matrixWorld); u.dingNach.value.copy(b?.lage ?? m.matrixWorld); u.knochenVor.value = a?.knochen || null; u.knochenNach.value = b?.knochen || null
    u.frei.value = a?.punkte ? 1 : 0; mat.uniformsNeedUpdate = true
  }
  let roh
  try { roh = rendere(wegMat, w, h) } finally {
    for (const m of netze) m.onBeforeRender = () => {}
    for (const x of [vor, nach]) for (const { knochen } of x.netze.values()) if (knochen) knochen.dispose()
  }
  const dx = new Float32Array(w * h), dy = new Float32Array(w * h), z = new Float32Array(w * h)
  // sky: infinitely far away, it only moves with the camera rotation
  const k = B.kamera, p = new THREE.Vector4(), a = new THREE.Vector4(), hy = Math.tan(k.fov * RAD / 2), hx = hy * k.aspect
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((h - 1 - y) * w + x) * 4, j = y * w + x
    if (roh[i + 3]) { dx[j] = roh[i] * je; dy[j] = roh[i + 1] * je; z[j] = roh[i + 2]; continue }
    p.set((2 * (x + 0.5) / w - 1) * hx, (1 - 2 * (y + 0.5) / h) * hy, -1, 0).applyMatrix4(k.matrixWorld); a.copy(p).applyMatrix4(vor.sicht); p.applyMatrix4(nach.sicht)
    if (a.w > 0.01 && p.w > 0.01) { dx[j] = 0.5 * (p.x / p.w - a.x / a.w) * je; dy[j] = -0.5 * B.h / B.w * (p.y / p.w - a.y / a.w) * je }
  }
  return { w, h, dx, dy, z }
}

/** 16 bit per axis, first all dx, then all dy: 32768 = no motion, ±32767 = one image width. */
export function packe({ dx, dy }) {
  const aus = new Uint16Array(2 * dx.length), f = (x) => 32768 + Math.round(32767 * Math.min(1, Math.max(-1, x)))
  for (let i = 0; i < dx.length; i++) { aus[i] = f(dx[i]); aus[dx.length + i] = f(dy[i]) }
  return new Uint8Array(aus.buffer)
}

/** Color of a lamp in this frame, linear. Free things may make them blink in stelle(t) (werkbank.js). null: off or invisible. */
export function glut(m, farbe) {
  for (let x = m; x; x = x.parent) if (!x.visible) return null
  const s = [m.userData.stoff].flat().find((x) => x?.userData?.bunt && x.userData.lampe); if (!s) return linear(farbe)
  if (s.transparent && s.opacity < 0.02) return null
  const c = s.emissive.toArray().map((x) => x * s.emissiveIntensity / s.userData.voll); return Math.max(...c) > 1e-3 ? c : null
}
/** Everything currently glowing: [id, art, position or direction, size in m, linear color times strength]. Meshes announce themselves with userData.leuchtet: "#farbe" or [{ort, farbe, groesse}] in the mesh's space. */
function quellen(B) {
  const aus = [], l = B.szene.licht
  if (l && l.weich < 0.8) aus.push(['sonne', l.zeit === 'nacht' ? 'mond' : 'sonne', B.sonne.richtung, 0, linear(l.farbe).map((x) => x * l.staerke)])
  for (const d of B.lichter) if (d.kraft > 0) aus.push([d.e.id, 'effekt', d.lampe.position, d.e.radius[0], d.linear.map((x) => x * d.kraft * d.e.staerke)])
  for (const d of B.dinge) if (d.wurzel.visible) d.meshes.forEach((m, i) => {
    const was = m.userData.leuchtet
    if (!was || !m.visible) return
    if (typeof was !== 'string') return was.forEach((q, j) => { const f = glut(m, q.farbe); if (f) aus.push([`${d.id}.${i}.${j}`, 'lampe', new THREE.Vector3(...q.ort).applyMatrix4(m.matrixWorld), q.groesse ?? 0.1, f]) })
    m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere()
    const { center, radius } = m.geometry.boundingSphere
    aus.push([`${d.id}.${i}`, 'lampe', center.clone().applyMatrix4(m.matrixWorld), radius * m.matrixWorld.getMaxScaleOnAxis(), linear(was)])
  })
  return aus
}

const rund = (x, n = 1e4) => Math.round(x * n) / n + 0
/** Focal length and light sources of this frame. Position as a fraction of width and height from the top left, also outside the frame. sicht 0..1: how much of it the engine does not occlude, null outside. */
export function lichter(B, { w, h, z }) {
  const k = B.kamera, hy = Math.tan(k.fov * RAD / 2), hx = hy * k.aspect, aus = {}, p = new THREE.Vector3()
  for (const [id, art, ort, groesse, farbe] of quellen(B)) {
    const fern = art === 'sonne' || art === 'mond'
    if (fern) p.copy(ort).transformDirection(k.matrixWorldInverse); else p.copy(ort).applyMatrix4(k.matrixWorldInverse)
    if (p.z > -1e-3) continue // behind the camera
    const x = 0.5 + 0.5 * p.x / -p.z / hx, y = 0.5 - 0.5 * p.y / -p.z / hy, r = fern ? 0.0047 / (2 * hx) : groesse / -p.z / (2 * hx), nah = -p.z - groesse - 0.2
    if (Math.abs(x - 0.5) > 1.5 || Math.abs(y - 0.5) > 1.5) continue
    let frei = 0, n = 0
    const rp = Math.max(1, Math.min(12, r * w)), schritt = Math.max(1, rp / 4)
    for (let v = -rp; v <= rp; v += schritt) for (let u = -rp; u <= rp; u += schritt) {
      const a = Math.round(x * w + u), b = Math.round(y * h + v)
      if (u * u + v * v > rp * rp * 1.01 || a < 0 || b < 0 || a >= w || b >= h) continue
      const d = z[b * w + a]; n++; if (!d || (!fern && d > nah)) frei++
    }
    aus[id] = { art, ort: [rund(x), rund(y)], r: rund(r, 1e5), sicht: n ? rund(frei / n, 100) : null, ...(fern ? {} : { fern: rund(-p.z, 100) }), farbe: farbe.map((f) => rund(f, 1e3)) }
  }
  return { mm: rund(24.89 / (2 * hx), 100), lichter: aus }
}
