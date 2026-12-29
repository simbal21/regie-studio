// The camera has a body: weight, breath, steps, a hand that follows. Pure functions, run in Node and in the browser.
import { saat, zufall } from '../engine/dynamik.js'

const TAU = 2 * Math.PI, RAD = Math.PI / 180
const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, u) => a + (b - a) * u
const glatt = (u) => { u = klemm(u); return u * u * (3 - 2 * u) }

/** Per mount, everything at "staerke" 1. dreh: sway of the view in degrees (RMS), weg: of the position in m. f0 and beta: above f0 Hz the power falls with f^-beta,
 *  this is how a person sways: much that is slow, little that is fast. atem, tritt, zittern: share of breathing, own steps and muscle tremor.
 *  handheld matches 25 real handheld cameras (median): power falls with 1/f^3.8, below 1 Hz 92 %, 3 to 8 Hz 0.5 %.
 *  ort, blick: natural frequency in rad/s with which camera and view follow what is wanted, daempfung below 1 overshoots briefly, vorhalt 1 follows without lag. */
export const KOERPER = {
  sticks: { dreh: 0, weg: 0, atem: 0, tritt: 0, zittern: 0, ort: 0, blick: 11, daempfung: 0.95, vorhalt: 0.92 },
  dolly: { dreh: 0.05, weg: 0.004, f0: 0.3, beta: 2.6, atem: 0, tritt: 0, zittern: 0.3, ort: 7, blick: 9, daempfung: 1, vorhalt: 0.95 },
  crane: { dreh: 0.08, weg: 0.015, f0: 0.18, beta: 3.2, atem: 0, tritt: 0, zittern: 0, ort: 5, blick: 7, daempfung: 0.8, vorhalt: 0.95 },
  steadicam: { dreh: 0.35, weg: 0.03, f0: 0.22, beta: 3, atem: 0.35, tritt: 0.15, zittern: 0, ort: 6, blick: 6.5, daempfung: 0.8, vorhalt: 0.9 },
  handheld: { dreh: 1.25, weg: 0.035, f0: 0.4, beta: 3, atem: 1, tritt: 1, zittern: 0.35, ort: 8, blick: 8, daempfung: 0.75, vorhalt: 0.85 },
  drone: { dreh: 0.25, weg: 0.05, f0: 0.15, beta: 3, atem: 0, tritt: 0, zittern: 0, ort: 4, blick: 5, daempfung: 0.9, vorhalt: 0.95 }
}

/** Sway from 22 oscillations whose power falls off as in a person. RMS 1. */
function schwanken(s, f0, beta) {
  const n = 22, teile = Array.from({ length: n }, (_, i) => { const f = 0.06 * (7 / 0.06) ** ((i + 0.6 * zufall(s, i)) / (n - 1)); return { f, a: Math.sqrt(f / (1 + (f / f0) ** beta)), p: TAU * zufall(s, 100 + i) } })
  const eff = Math.sqrt(teile.reduce((x, k) => x + k.a * k.a / 2, 0))
  return (t) => teile.reduce((x, k) => x + k.a * Math.sin(TAU * k.f * t + k.p), 0) / eff
}

/** Replaces the core's noise, same interface. laufe(): camera positions [[x, y, z]] spaced takt apart from time ab, from them come the steps of whoever carries it. */
export class Koerper {
  constructor(halterung, seed, name = '') {
    this.k = KOERPER[halterung] ?? KOERPER.sticks
    this.s = saat(seed, 'kamera' + name)
    this.w = this.k.dreh ? Array.from({ length: 6 }, (_, i) => schwanken(saat(this.s, 'k' + i), this.k.f0, this.k.beta)) : null
  }
  laufe(weg, takt, ab = 0) {
    this.takt = takt; this.ab = ab; this.schritte = []
    let phase = zufall(this.s, 7), stark = null
    for (let i = 0; i < weg.length; i++) {
      const j0 = Math.max(0, i - 6), j1 = Math.min(weg.length - 1, i + 6), a = weg[j0], b = weg[j1], v = Math.hypot(b[0] - a[0], b[2] - a[2]) / Math.max((j1 - j0) * takt, 1e-6)
      const soll = v > 9 ? 0 : glatt(v - 0.25) * (1 + 0.5 * klemm((v - 1.5) / 2.5)) // nobody runs faster with a camera, that is a vehicle
      stark = stark === null ? soll : mix(stark, soll, 0.15)
      this.schritte.push([phase, stark])
      phase += takt * klemm(1.45 + 0.35 * v, 1.5, 2.9)
    }
    return this
  }
  offsetAt(t, staerke, mm = 35) {
    const { k, w } = this
    if (!w || !(staerke > 0)) return { dx: 0, dy: 0, dz: 0, dpan: 0, dtilt: 0, droll: 0 }
    const tele = klemm((35 / mm) ** 0.55, 0.4, 1.4), r = k.dreh * RAD * staerke * tele, p = k.weg * staerke
    const aus = { dx: w[0](t) * p, dy: w[1](t) * p * 0.55, dz: w[2](t) * p * 0.7, dpan: w[3](t) * r, dtilt: w[4](t) * r * 0.8, droll: w[5](t) * r * 0.45 }
    if (k.atem) { // about 16 breaths per minute, never quite the same
      const a = TAU * (0.27 * t + 0.12 * Math.sin(0.41 * t) + zufall(this.s, 3)), z = k.atem * Math.sqrt(staerke)
      aus.dy += 0.004 * z * (Math.sin(a) + 0.25 * Math.sin(2 * a + 0.6)); aus.dtilt += 0.09 * RAD * z * tele * Math.sin(a + 0.5)
    }
    if (k.zittern) { const z = 0.02 * RAD * k.zittern * staerke * tele; aus.dpan += z * Math.sin(TAU * 8.7 * t + 3 * Math.sin(1.7 * t)); aus.dtilt += z * Math.sin(TAU * 9.6 * t + 2 * Math.sin(2.3 * t)) }
    if (k.tritt && this.schritte?.length) {
      const i = klemm((t - this.ab) / this.takt, 0, this.schritte.length - 1), n = Math.floor(i), a = this.schritte[n], b = this.schritte[Math.min(this.schritte.length - 1, n + 1)]
      const ph = TAU * mix(a[0], b[0], i - n), g = mix(a[1], b[1], i - n) * k.tritt * staerke
      if (g > 1e-4) { // each step pushes down, every second one swings to the other side
        aus.dy += g * (0.03 * Math.cos(ph) + 0.011 * Math.cos(2 * ph + 0.7)); aus.dx += g * 0.022 * Math.sin(ph / 2)
        aus.dtilt += g * RAD * (0.42 * Math.sin(ph + 0.4) + 0.2 * Math.sin(2 * ph)); aus.dpan += g * RAD * 0.35 * Math.sin(ph / 2 + 0.9); aus.droll += g * RAD * 0.5 * Math.sin(ph / 2)
      }
    }
    return aus
  }
}

/** Pulls a wanted camera path through mass and reaction. reihe: per frame [x, y, z, pan, tilt, ...], pan without jumps. Starts already in motion. */
export function traege(reihe, fps, halterung) {
  const k = KOERPER[halterung]
  if (!k || reihe.length < 3) return reihe
  const fein = 10, h = 1 / fps / fein, aus = reihe.map((v) => [...v])
  const spur = (c, w) => {
    if (!w) return
    let x = reihe[0][c], v = (reihe[1][c] - reihe[0][c]) * fps
    for (let i = 1; i < reihe.length; i++) {
      const a = reihe[i - 1][c], b = reihe[i][c], vs = (b - a) * fps, voll = c > 2 ? klemm((Math.abs(vs) - 0.5) / 1.2) : 0 // a wanted whip arrives, only the tracking lags
      const wo = w * mix(1, 1.8, voll), vor = mix(k.vorhalt, 1, voll)
      for (let j = 1; j <= fein; j++) { v += (wo * wo * (a + (b - a) * j / fein - x) + 2 * k.daempfung * wo * (vor * vs - v)) * h; x += v * h }
      aus[i][c] = x
    }
  }
  for (const c of [0, 1, 2]) spur(c, k.ort)
  for (const c of [3, 4]) spur(c, k.blick)
  return aus
}
