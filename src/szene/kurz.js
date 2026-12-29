// Shorthand: one sentence instead of many brackets. Saves the LLM about half the tokens, expanded to the full form afterwards.
import { VERLAEUFE, saat, zufall } from '../engine/dynamik.js'
import { MASSE } from './formen.js'

const GAENGE = ['stand', 'walk', 'jog', 'run', 'sit', 'lie', 'crouch', 'gesture', 'fall']
const ZAHL = /^-?(\d+(\.\d+)?|\.\d+)$/, ding = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const teile = (s) => s.split('|').map((x) => x.trim()).filter(Boolean), wert = (w) => ZAHL.test(w) ? Number(w) : w

/** Named postures, angles like "gelenke". _l and _r are mirror images, only _l is given here. */
const HALTUNG_L = {
  ausweichen: { torsoZ: -24, torsoY: -25, headY: 22, shoulderLX: 70, shoulderLZ: -35, elbowL: -50, shoulderRX: 20, shoulderRZ: 55, elbowR: -60 },
  stolpern: { torsoZ: -12, torsoX: -22, shoulderLX: 95, elbowL: -70, shoulderRX: 40, shoulderRZ: 40, elbowR: -50 },
  hand_boden: { torsoX: -62, headX: 48, shoulderRX: 85, elbowR: -6, shoulderLX: -35, shoulderLZ: -30, elbowL: -40 },
  hochdruecken: { torsoX: -34, headX: 22, shoulderRX: -20, elbowR: -80 },
  lehnen: { torsoZ: 9, headZ: -6, shoulderLX: 6, elbowL: -95, shoulderRX: 4, elbowR: -20 }
}
const HALTUNG = {
  lenker: { torsoX: -22, shoulderLX: 62, shoulderRX: 62, elbowL: -18, elbowR: -18 },
  ducken: { torsoX: -48, headX: 26, shoulderLX: 75, shoulderRX: 75, elbowL: -100, elbowR: -100 },
  greifen_vorn: { torsoX: -16, shoulderLX: 78, shoulderRX: 78, elbowL: -12, elbowR: -12 },
  sitzen_vorgebeugt: { torsoX: -30, headX: 14, shoulderLX: 38, shoulderRX: 38, elbowL: -70, elbowR: -70 },
  schreck: { torsoX: 16, shoulderLX: 55, shoulderRX: 70, elbowL: -70, elbowR: -60 },
  vorgebeugt: { torsoX: -12 }
}
/** The angles above apply when standing. When sitting, the hands would end up below the handlebar, between the knees. */
const IM_SITZEN = { lenker: { torsoX: -15, shoulderLX: 35, shoulderRX: 35, shoulderLZ: -4, shoulderRZ: -4, elbowL: -100, elbowR: -100 } }
const haltung = (n, sitzt) => ({ ...(sitzt && IM_SITZEN[n] || HALTUNGEN[n]) })
const spiegle = (g) => Object.fromEntries(Object.entries(g).map(([k, w]) => /[LR][XZ]?$/.test(k) ? [k.replace(/[LR](?=[XZ]?$)/, (s) => s === 'L' ? 'R' : 'L'), /Z$/.test(k) ? -w : w] : [k, /[YZ]$/.test(k) ? -w : w]))
export const HALTUNGEN = { ...HALTUNG, ...Object.fromEntries(Object.entries(HALTUNG_L).flatMap(([n, g]) => [[n, g], [n + '_l', g], [n + '_r', spiegle(g)]])) }

/** Which hand rests on the ground in this posture? Angles alone do not reach that far, the grabbing does the last bit (buehne.js, griffe). */
export const bodenHand = (g) => { const ist = (n) => !!g && Object.entries(HALTUNGEN[n]).every(([k, w]) => g[k] === w); return ist('hand_boden_l') ? 'Right' : ist('hand_boden_r') ? 'Left' : null }

/** "0 -5.6 -7 run durch | 0.85 -1.2 -6.6 | knall+0.2 0 0.4 -5 blick 90 ruckartig": time, then x z or x y z, after that free: gait, verlauf, durch, halten 0.5, blick, kippen, rollen, groesse, ueber x z. The gait stays in force until a new one comes. */
export function wegSatz(text, fehler, wo) {
  let geht = null // whoever runs keeps running until something else is written
  return teile(text).map((s) => {
    const [t, ...w] = s.split(/\s+/), p = { t: wert(t) }, n = []; let pose = null
    while (w.length && ZAHL.test(w[0]) && n.length < 3) n.push(Number(w.shift()))
    if (n.length === 1) fehler.push(`${wo} "${s}": x z or x y z expected after the time`)
    if (n.length > 1) p.ort = n.length === 2 ? [n[0], 0, n[1]] : n
    while (w.length) {
      const k = w.shift()
      if (GAENGE.includes(k)) p.gang = k
      else if (VERLAEUFE.includes(k)) p.verlauf = k
      else if (Object.hasOwn(HALTUNGEN, k)) pose = k
      else if (k === 'durch') p.durch = true
      else if (['halten', 'blick', 'kippen', 'rollen', 'groesse'].includes(k) && ZAHL.test(w[0] ?? '')) p[k] = Number(w.shift())
      else if (k === 'ueber' && ZAHL.test(w[0] ?? '') && ZAHL.test(w[1] ?? '')) (p.ueber ??= []).push([Number(w.shift()), p.ort?.[1] ?? 0, Number(w.shift())])
      else fehler.push(`${wo} "${s}": "${k}" is unknown (gait, curve, durch, halten, blick, kippen, rollen, groesse, ueber x z, pose: ${Object.keys(HALTUNGEN).join(', ')})`)
    }
    if (pose) p.gelenke = haltung(pose, p.gang === 'sit')
    if (['walk', 'jog', 'run'].includes(p.gang)) geht = p.gang
    else if (geht && !p.gang) p.gang = geht
    return p
  })
}
/** "0 rad | 1.9 2 1.4 -6 | 2.6 kamera | 3 -": time and target, - lets go. Without a time it applies from the start. */
const schautSatz = (text) => teile(text).map((s, i) => { const w = s.split(/\s+/), t = w.length > 1 || i ? wert(w.shift()) : 0; return { t, ziel: w.length === 3 ? w.map(Number) : w[0] === '-' ? null : w[0] } })
/** "..1.6 she runs | 1.6..treffer she dodges | los.. she runs on": time range and text. Without a range the text always applies. */
export const handlungSatz = (text) => teile(text).map((s) => {
  const m = /^(\S*?)\.\.(\S*)\s+(.*)$/.exec(s)
  return m ? { text: m[3], ...(m[1] ? { von: wert(m[1]) } : {}), ...(m[2] ? { bis: wert(m[2]) } : {}) } : { text: s }
})

/** "schwarm": "26 bersten treffer tempo 3.4 nach .7 .6 .6": count, kind, for bersten the point in time, then speed and direction, each of them may be missing. */
function schwarmSatz(satz, fehler, wo) {
  const m = satz.trim().match(/^(\d+)\s+([a-z]+)(?:\s+(?!tempo\b|nach\b)([\w.+-]+))?(?:\s+tempo\s+([\d.]+))?(?:\s+nach\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+))?$/)
  if (!m) { fehler.push(`${wo}: "${satz}" not understood. Pattern: "26 bersten treffer tempo 3.4 nach .7 .6 .6"`); return undefined }
  const [, n, art, start, tempo, ...nach] = m
  return { art, anzahl: +n, ...(start ? { start: isNaN(start) ? start : +start } : {}), ...(tempo ? { tempo: +tempo } : {}), ...(nach[0] ? { richtung: nach.map(Number) } : {}) }
}
/** "stapel": [3, 2]: one thing "kiste" becomes kiste1 to kiste3 on top of each other, next to them kiste4 and kiste5, slightly offset. People may run into it. */
function stapele(objekte, fehler) {
  if (!Object.values(objekte).some((o) => ding(o) && o.stapel !== undefined)) return objekte
  const leute = Object.keys(objekte).filter((k) => /^person\./.test(objekte[k]?.form)), namen = {}, aus = {}
  for (const [id, o] of Object.entries(objekte)) {
    if (!ding(o) || o.stapel === undefined) { aus[id] = o; continue }
    const { stapel, ...rest } = o, m = MASSE[o.form], hoch = Array.isArray(stapel) ? stapel : [stapel]
    if (!m || !Array.isArray(o.ort) || !hoch.length || !hoch.every((n) => Number.isInteger(n) && n >= 1 && n <= 12) || hoch.reduce((a, b) => a + b, 0) > 40) { fehler.push(`objekte.${id}.stapel: list of heights like [3, 2], at most 40 in total, plus "ort"`); aus[id] = rest; continue }
    const g = typeof o.groesse === 'number' ? o.groesse : 1, w = (o.blick ?? 0) * Math.PI / 180, r = saat(0, id); let nr = 0
    namen[id] = []
    hoch.forEach((n, spalte) => { for (let k = 0; k < n; k++) {
      const z = (i) => zufall(r, 5 * nr + i) - 0.5, x = spalte * (m[1] * g + 0.09), neu = id + ++nr; namen[id].push(neu)
      aus[neu] = { physik: { masse: 4 }, ...rest, ort: [o.ort[0] + x * Math.cos(w) + 0.05 * z(1), o.ort[1] + k * m[0] * g, o.ort[2] - x * Math.sin(w) + 0.05 * z(2)].map((v) => Math.round(v * 1000) / 1000), blick: Math.round((o.blick ?? 0) + 30 * z(3)), erlaubt_kontakt: [...new Set([...(o.erlaubt_kontakt ?? []), ...leute])] }
    } })
  }
  for (const [id, o] of Object.entries(aus)) if (Array.isArray(o?.erlaubt_kontakt) && o.erlaubt_kontakt.some((x) => namen[x])) aus[id] = { ...o, erlaubt_kontakt: o.erlaubt_kontakt.flatMap((x) => namen[x] ?? [x]) }
  return aus
}
/** Write out the stacks of a whole film before action and camera look for their names. */
export function stapeleFilm(roh, fehler) {
  const eins = (x) => ding(x) && ding(x.objekte) ? { ...x, objekte: stapele(x.objekte, fehler) } : x
  return { ...roh, ...(roh.welt ? { welt: eins(roh.welt) } : {}), ...(ding(roh.szenen) ? { szenen: Object.fromEntries(Object.entries(roh.szenen).map(([k, s]) => [k, eins(s)])) } : {}), ...(Array.isArray(roh.einstellungen) ? { einstellungen: roh.einstellungen.map(eins) } : {}) }
}

/** Write out objects with sentences in "weg", "schaut", "schwarm" or "text" (stands for "tags", with ! at the end: "muss"). */
export function entfalte(roh, fehler) {
  if (!ding(roh?.objekte)) return roh
  const eins = (id, o) => {
    if (!ding(o) || !['weg', 'schaut', 'text', 'gelenke', 'schwarm'].some((k) => typeof o[k] === 'string')) return o
    const { text, ...aus } = o, sitzt = o.pose === 'sit' || (o.pose === undefined && o.ort === undefined && /^vehicle\./.test(roh.objekte[o.an]?.form ?? '')) // without both, format.js puts them at the wheel
    if (typeof o.gelenke === 'string') { if (Object.hasOwn(HALTUNGEN, o.gelenke)) aus.gelenke = haltung(o.gelenke, sitzt); else fehler.push(`objekte.${id}.gelenke: "${o.gelenke}" is unknown (${Object.keys(HALTUNGEN).join(', ')})`) }
    if (typeof o.schwarm === 'string') aus.schwarm = schwarmSatz(o.schwarm, fehler, `objekte.${id}.schwarm`)
    if (typeof o.weg === 'string') aus.weg = wegSatz(o.weg, fehler, `objekte.${id}.weg`)
    if (typeof o.schaut === 'string' && /[\s|]/.test(o.schaut.trim())) aus.schaut = schautSatz(o.schaut)
    if (typeof text === 'string') aus.tags = [{ text: text.replace(/\s*!$/, ''), ...(/!$/.test(text) ? { muss: true } : {}) }, ...(aus.tags ?? [])]
    return aus
  }
  return { ...roh, objekte: Object.fromEntries(Object.entries(stapele(roh.objekte, fehler)).map(([id, o]) => [id, eins(id, o)])) }
}
