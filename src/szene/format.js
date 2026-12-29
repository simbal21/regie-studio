// Scene format: validate, resolve times, fill in defaults. Runs in Node and in the browser.
import { WEIT, WOLKIG, ende, steht, stuecke, weit } from './effekte.js'
import { GRIFFE, GROESSE, MASSE, aehnliche } from './formen.js'
import { KAMERAFELDER, ZIELTEILE, pruefeFahrten, pruefeRand, fahrtSchluessel, gemeinsam, kameraSatz, koerperOrte, kurzform, teilZiel } from './fahrten.js'
import { FELDER as LEBENSFELDER, MENGEN, pruefeDampf, pruefeMenge, pruefePfuetzen, pruefeScheu, pruefeWind } from '../engine/leben.js'
import { FELDER as DYNAMIK, TEILE, anTrennen, dichterWeg, filmzeit, pruefeDynamik, pruefeLeben, pruefeStoesse, pruefeTempo, pruefeVerlauf } from '../engine/dynamik.js'
import { pruefeLicht, satz } from './sonne.js'
import { KULISSENFELDER, pruefeKulisse } from '../engine/kulisse.js'
import { fuelleSzene } from './fuellung.js'
import { LAENGSTENS, pruefeFenster, schneideZu } from './fenster.js'
import { entfalte } from './kurz.js'
import { nurGebautes } from './ohneform.js'
import { GRUND, PLANFELDER, effektStufen, liesStufe, planImFenster, pruefePlan, textStufen, verteile } from './fahrplan.js'
export const GENAU = ['exakt', 'gefuehrt', 'frei']
export const FUEHRUNG = ['exakt', 'glaetten', 'posen', 'erzeugen']
export const ARTEN = ['look', 'handlung', 'ton']
export const EFFEKTE = ['huelle', 'fest', 'licht']
export const EFFEKTFORMEN = ['kugel', 'kegel', 'strahl', 'ring', 'saeule', 'quader']
export const EBENEN = ['vorn', 'mitte', 'hinten', 'boden', 'luft', 'leben']
const ID = /^[a-z][a-z0-9_]{0,31}$/
const zahl = (x) => typeof x === 'number' && Number.isFinite(x)
const punkt = (p) => Array.isArray(p) && p.length === 3 && p.every(zahl)

// Unknown fields are almost always typos by the LLM, hence an error instead of silently ignoring them.
const FELDER = {
  szene: ['name', 'sekunden', 'fps', 'groesse', 'stil', 'ort', 'momente', 'objekte', 'kamera', 'seed', 'ablauf', 'effekte', 'leben', 'tempo', 'stoesse', 'licht', 'details', 'absicht_leer', 'absicht_lang', 'fenster', 'wind', 'pfuetzen', 'dampf', 'code', 'plan'],
  details: EBENEN,
  objekt: ['form', 'genau', 'farbe', 'ort', 'blick', 'groesse', 'weg', 'gelenke', 'pose', 'fuehrung', 'an', 'auf', 'bewegung', 'tags', 'erlaubt_kontakt', 'leben', 'schaut', 'teil', 'physik', 'schwarm', 'kippen', 'rollen', 'von', 'bis', 'haar', 'haarfarbe', 'besetzung', 'details', 'scheu', 'gefuellt', 'werte', ...KULISSENFELDER],
  weg: ['t', 'ort', 'gang', 'halten', 'blick', 'gelenke', 'ueber', 'verlauf', 'durch', 'kippen', 'rollen', 'groesse'],
  tag: ['text', 'art', 'muss', 'bilder', 'von', 'bis', 'stufe'],
  plan: PLANFELDER,
  kamera: ['halterung', 'staerke', 'folgt', 'schluessel', 'fahrten', ...KAMERAFELDER],
  schluessel: ['t', 'ort', 'ziel', 'mm', 'halten', 'rollen', 'verlauf', 'durch'],
  ablauf: ['text', 'art', 'von', 'bis', 'stufe'],
  effekt: ['art', 'text', 'form', 'ort', 'radius', 'richtung', 'laenge', 'an', 'start', 'anstieg', 'halten', 'abklingen', 'verlauf', 'farbe', 'staerke', 'flackern', 'glatt', 'stufe', 'tiefe', 'leuchtet'],
  verlauf: ['anstieg', 'halten', 'abklingen'],
  ...LEBENSFELDER,
  ...DYNAMIK
}
const NUR_LICHT = ['staerke', 'flackern'], NUR_FORM = ['form', 'richtung', 'laenge', 'glatt', 'tiefe', 'leuchtet']
export const GAENGE = ['stand', 'walk', 'jog', 'run', 'sit', 'lie', 'crouch', 'gesture', 'fall']
export const GELENKE = ['shoulderLX', 'shoulderRX', 'shoulderLZ', 'shoulderRZ', 'elbowL', 'elbowR', 'hipLX', 'hipRX', 'hipLZ', 'hipRZ', 'kneeL', 'kneeR', 'torsoX', 'torsoY', 'torsoZ', 'headX', 'headY', 'headZ']
/** Driver's seat: whoever hangs on a car without "ort" sits there. */
const SITZ = { 'vehicle.sedan': [-0.38, 0.1, -0.25], 'vehicle.suv': [-0.4, 0.35, -0.4], 'vehicle.pickup': [-0.4, 0.22, -1], 'vehicle.van': [-0.45, 0.6, -1.7] }
const HAARE = ['keins', 'kurz', 'schulterlang'] // as in kopf.js, which needs Three.js
const RUHE = ['sit', 'lie', 'crouch', 'gesture', 'fall']
export const HALTERUNGEN = ['sticks', 'dolly', 'steadicam', 'handheld', 'crane', 'drone']

/** Time value: number, "moment" or "moment+0.5" / "moment-0.5". */
export function zeitLeser(momente, fehler) {
  const fertig = new Map(), offen = new Set()
  const lies = (x, wo) => {
    if (zahl(x)) return x
    const m = typeof x === 'string' && x.match(/^([a-z][a-z0-9_]*)\s*(?:([+-])\s*(\d+(?:\.\d+)?))?$/)
    if (!m) { fehler.push(`${wo}: time "${x}" not readable (number or "moment+0.5")`); return 0 }
    return moment(m[1], wo) + (m[2] ? (m[2] === '+' ? 1 : -1) * Number(m[3]) : 0)
  }
  const moment = (name, wo) => {
    if (fertig.has(name)) return fertig.get(name)
    if (!Object.hasOwn(momente, name)) { fehler.push(`${wo}: moment "${name}" does not exist`); return 0 }
    if (offen.has(name)) { fehler.push(`momente.${name}: refers to itself in a circle`); return 0 }
    offen.add(name)
    const t = lies(momente[name], `momente.${name}`)
    offen.delete(name); fertig.set(name, t)
    return t
  }
  return lies
}

/** Returns {szene, fehler, hinweise}. With errors szene is null. */
/** schwarm "verkehr" / "passanten" and "scheu": checked and resolved, otherwise null. */
function pruefeMengen(o, wo, fehler) {
  const s = typeof o.schwarm === 'object' && o.schwarm ? o.schwarm : null
  if (o.scheu === undefined) return MENGEN.includes(s?.art) ? pruefeMenge(s, wo, fehler, String(o.form)) : null
  pruefeScheu(o, wo, fehler)
  const n = s?.anzahl ?? 1, ws = wo + '.schwarm'
  for (const k of Object.keys(s ?? {})) if (!['art', 'anzahl', 'raum', 'streuung'].includes(k)) fehler.push(ws + '.' + k + ': not with "scheu"')
  if (s?.art !== undefined && s.art !== 'gruppe') fehler.push(ws + '.art: leave out with "scheu"')
  if (!(Number.isInteger(n) && n >= 1 && n <= 60)) fehler.push(ws + '.anzahl: whole number 1 to 60')
  if (s?.raum !== undefined && !(Array.isArray(s.raum) && s.raum.length === 3 && s.raum.every((x) => Number.isFinite(x) && x >= 0 && x <= 100))) fehler.push(ws + '.raum: [width, height, depth] in meters')
  return { ...s, art: 'scheu', anzahl: n }
}

export function lade(roh, { formen, bewegungen } = {}) {
  const fehler = [], hinweise = []
  if (typeof roh !== 'object' || roh === null || Array.isArray(roh)) return { szene: null, fehler: ['scene is not an object'], hinweise }
  roh = fuelleSzene(roh, fehler, hinweise)
  roh = entfalte(roh, fehler)
  const felder = (o, art, wo) => {
    if (typeof o !== 'object' || o === null || Array.isArray(o)) { fehler.push(`${wo}: must be an object`); return false }
    for (const k of Object.keys(o)) if (!FELDER[art].includes(k)) fehler.push(`${wo}: field "${k}" unknown (allowed: ${FELDER[art].join(', ')})`)
    return true
  }
  felder(roh, 'szene', 'szene')
  const nurZahl = (o, namen, wo, min = -Infinity) => { for (const n of namen) if (o[n] !== undefined && !(zahl(o[n]) && o[n] >= min)) fehler.push(`${wo}.${n}: number${min === 0 ? ' from 0' : ''} expected`) }
  const gelenke = (g, wo) => {
    if (g === undefined) return
    if (typeof g !== 'object' || g === null || Array.isArray(g)) return void fehler.push(`${wo}: must be an object`)
    for (const [k, w] of Object.entries(g)) if (!GELENKE.includes(k) || !zahl(w)) fehler.push(`${wo}.${k}: joint unknown or not a number (allowed: ${GELENKE.join(', ')})`)
  }
  /** Furnishings: list of short texts, always passed on as a list. */
  const texte = (x, wo) => {
    if (x === undefined) return []
    if (Array.isArray(x) && x.every((t) => typeof t === 'string' && t.trim())) return [...x]
    fehler.push(`${wo}: list of short English texts`)
    return []
  }
  const rohDetails = roh.details !== undefined && felder(roh.details, 'details', 'details') ? roh.details : {}
  const details = Object.fromEntries(EBENEN.map((k) => [k, texte(rohDetails[k], `details.${k}`)]))
  for (const k of ['absicht_leer', 'absicht_lang']) if (roh[k] !== undefined && typeof roh[k] !== 'boolean') fehler.push(k + ': true or false')
  for (const k of ['stil', 'ort']) if (roh[k] !== undefined && typeof roh[k] !== 'string') fehler.push(`${k}: must be text`)
  if (roh.seed !== undefined && !(Number.isInteger(roh.seed) && roh.seed >= 0)) fehler.push('seed: whole number from 0')
  if (typeof roh.name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(roh.name)) fehler.push('name: a-z, 0-9 and -, at most 64 characters')
  if (!zahl(roh.sekunden) || roh.sekunden <= 0 || roh.sekunden > (roh.fenster ? LAENGSTENS : 20)) fehler.push(`sekunden: number above 0 to ${roh.fenster ? LAENGSTENS : 20}`)
  const fps = roh.fps ?? 24
  if (!Number.isInteger(fps) || fps < 8 || fps > 60) fehler.push('fps: whole number 8 to 60')
  const groesse = roh.groesse ?? [...GROESSE]
  if (!Array.isArray(groesse) || groesse.length !== 2 || !groesse.every((n) => Number.isInteger(n) && n >= 128 && n <= 2048 && n % 64 === 0)) fehler.push('groesse: [width, height], each 128 to 2048 and divisible by 64')
  const momente = roh.momente ?? {}
  const zeit = zeitLeser(typeof momente === 'object' && momente ? momente : {}, fehler)
  // Video models require 8k+1 frames. Better to shorten/round than to crop by surprise later.
  let bilder = Math.max(1, Math.round((roh.sekunden * fps) / 8)) * 8 + 1
  let dauer = (bilder - 1) / fps
  // With "tempo" action time counts from here on, only at the end it is converted to film time
  let raffung = fehler.length ? null : pruefeTempo(roh.tempo, { fehler, felder, zeit, sekunden: roh.sekunden, fps, fenster: roh.fenster })
  if (roh.fenster !== undefined && !fehler.length) raffung = pruefeFenster(roh.fenster, { fehler, zeit, sekunden: roh.sekunden, fps }, raffung)
  if (raffung?.von !== undefined) { bilder = raffung.bilder; dauer = raffung.handlung }
  else if (raffung) { bilder = raffung.bilder; dauer = raffung.handlung; hinweise.push(`tempo: ${roh.sekunden} s of action become ${raffung.film.toFixed(2)} s of film (${bilder} frames)`) }
  else if (zahl(roh.sekunden) && Math.abs(dauer - roh.sekunden) > 0.02) hinweise.push(`duration rounded to ${dauer.toFixed(2)} s (${bilder} frames)`)
  // Whoever plans up to the requested length means the end, even if rounding cuts off a few frames
  const inZeit = (x, wo) => { const t = zeit(x, wo); if (t > dauer && t <= roh.sekunden + 1e-6) return dauer; if (t < -1e-9 || t > dauer + 1e-6) fehler.push(`${wo}: ${t.toFixed(2)} s is outside 0 to ${dauer.toFixed(2)} s`); return t }
  for (const k of Object.keys(momente)) inZeit(k, `momente.${k}`)

  pruefeLeben(roh, 'szene', fehler)
  const leben = zahl(roh.leben) ? roh.leben : 1, licht = pruefeLicht(roh.licht, fehler)
  const stoesse = pruefeStoesse(roh.stoesse, { fehler, felder, inZeit })
  if (roh.wind !== undefined) pruefeWind(roh.wind, { fehler, felder })
  const pfuetzen = pruefePfuetzen(roh.pfuetzen, { fehler, felder }), dampf = pruefeDampf(roh.dampf, { fehler, felder, inZeit })
  const objekte = {}
  let rohObjekte = roh.objekte ?? {}
  if (typeof rohObjekte === 'object' && rohObjekte && !Array.isArray(rohObjekte)) {
    for (const [id, o] of Object.entries(rohObjekte)) if (o?.teil !== undefined && typeof o.an === 'string' && o.an.includes('.')) fehler.push(`objekte.${id}: "an": "${o.an}" already names the body part, leave out "teil"`)
    const liste = Object.entries(rohObjekte), eigen = liste.some(([, o]) => o?.kulisse !== undefined && o.gefuellt) ? liste.filter(([, o]) => o?.kulisse !== undefined && !o.gefuellt) : [] // own set pieces come first: what the filling places next to them gives way
    rohObjekte = Object.fromEntries([...eigen, ...liste.filter((x) => !eigen.includes(x))].map(([id, o]) => [id, o?.kulisse === undefined ? anTrennen(o) : alsForm(o, `objekte.${id}`, fehler)]))
    for (const [id, o] of Object.entries(rohObjekte)) rohObjekte[id] = sitztAuf(o, rohObjekte)
  }
  if (typeof rohObjekte !== 'object' || rohObjekte === null || Array.isArray(rohObjekte) || !Object.keys(rohObjekte).length) fehler.push('objekte: at least one object required')
  else {
    if (Object.keys(rohObjekte).length > 200) fehler.push('objekte: at most 200')
    for (const [id, o] of Object.entries(rohObjekte)) {
      const wo = `objekte.${id}`
      if (!ID.test(id) || id === 'boden') fehler.push(`${wo}: name a-z, 0-9, _ only (not "boden")`)
      if (!felder(o, 'objekt', wo)) continue
      if (o.kulisse === undefined) for (const k of [...KULISSENFELDER, ...(o.form === 'kulisse' ? ['form'] : [])]) if (o[k] !== undefined) fehler.push(k === 'form' ? `${wo}: instead of "form": "kulisse" write "kulisse": "fassade", ...` : `${wo}.${k}: only together with "kulisse"`)
      for (const k of ['an', 'auf']) if (rohObjekte[o[k]]?.kulisse !== undefined) fehler.push(`${wo}.${k}: "${o[k]}" is a set piece ("kulisse"), nothing can go on or onto it. Set the height with "ort"`)
      if (typeof o.form !== 'string') fehler.push(`${wo}.form: missing`)
      else if (o.form !== 'skelett' && o.form !== 'kulisse' && formen && !formen.has(o.form)) { const a = aehnliche(o.form); fehler.push(`${wo}.form: "${o.form}" does not exist${a.length ? '. Similar: ' + a.join(', ') : ''}`) }
      const frei = typeof o.form === 'string' && o.form.startsWith('code.')
      if (o.werte !== undefined && (!frei || typeof o.werte !== 'object' || !o.werte || Array.isArray(o.werte))) fehler.push(`${wo}.werte: only for "code.*", an object like {"tempo": 0.5} for "export const werte" in the file`)
      if (frei && o.farbe !== undefined) fehler.push(`${wo}.farbe: for "code.*" the colour is in the file, change it per object via "werte"`)
      if (o.form === 'skelett' && typeof o.bewegung !== 'string') fehler.push(`${wo}: form "skelett" needs "bewegung" (file)`)
      if (o.bewegung !== undefined && o.form !== 'skelett' && (typeof o.bewegung !== 'string' || !/^person\./.test(o.form) || o.schwarm)) fehler.push(`${wo}.bewegung: file, only with form "skelett" or a single "person.*" ("weg" stays for camera and cut)`)
      if (o.form === 'skelett') for (const k of ['ort', 'blick', 'groesse', 'weg', 'an', 'auf', 'pose', 'gelenke', 'kippen', 'rollen']) if (o[k] !== undefined) fehler.push(`${wo}.${k}: not with "skelett", position and path are in the motion file`)
      nurZahl(o, ['blick', 'kippen', 'rollen'], wo); gelenke(o.gelenke, wo + '.gelenke')
      if (o.pose !== undefined && !GAENGE.includes(o.pose)) fehler.push(`${wo}.pose: ${GAENGE.join(' | ')}`)
      if (o.fuehrung !== undefined && !(FUEHRUNG.includes(o.fuehrung) && /^person\./.test(o.form) && !o.schwarm)) fehler.push(`${wo}.fuehrung: ${FUEHRUNG.join(' | ')}, only for a single "person.*"`)
      else if (o.bewegung !== undefined && ['exakt', 'glaetten'].includes(o.fuehrung)) fehler.push(`${wo}.fuehrung: "${o.fuehrung}" does not work together with "bewegung", there the file already drives the body`)
      if (o.erlaubt_kontakt !== undefined && !(Array.isArray(o.erlaubt_kontakt) && o.erlaubt_kontakt.every((x) => typeof x === 'string' && Object.hasOwn(rohObjekte, x)))) fehler.push(`${wo}.erlaubt_kontakt: list of existing objects`)
      const genau = o.genau ?? 'gefuehrt'
      if (!GENAU.includes(genau)) fehler.push(`${wo}.genau: ${GENAU.join(' | ')}`)
      if (o.farbe !== undefined && !/^#[0-9a-f]{6}$/i.test(o.farbe)) fehler.push(`${wo}.farbe: "#rrggbb"`)
      if (o.ort !== undefined && !punkt(o.ort)) fehler.push(`${wo}.ort: [x, y, z] in meters`)
      if (o.an !== undefined && (o.an === id || !Object.hasOwn(rohObjekte, o.an))) fehler.push(`${wo}.an: object "${o.an}" does not exist`)
      if (o.auf !== undefined && (o.auf === id || !Object.hasOwn(rohObjekte, o.auf) || o.an !== undefined)) fehler.push(`${wo}.auf: name another object, not together with "an"`)
      const masse = (g, wg) => { if (g !== undefined && !(zahl(g) && g > 0) && !(punkt(g) && g.every((x) => x > 0))) fehler.push(`${wg}.groesse: number above 0 or [width, height, depth] as factors`) }
      masse(o.groesse, wo)
      if (o.haar !== undefined && !HAARE.includes(o.haar)) fehler.push(`${wo}.haar: ${HAARE.join(' | ')}`)
      if (o.haarfarbe !== undefined && !(typeof o.haarfarbe === 'string' && /^#[0-9a-f]{6}$/i.test(o.haarfarbe))) fehler.push(`${wo}.haarfarbe: "#rrggbb"`)
      if ((o.haar ?? o.haarfarbe) !== undefined && !mensch(o)) fehler.push(`${wo}: "haar" and "haarfarbe" only for people`)
      const da = { von: o.von === undefined ? 0 : inZeit(o.von, wo + '.von'), bis: o.bis === undefined ? dauer : inZeit(o.bis, wo + '.bis') }
      if (da.bis <= da.von) fehler.push(`${wo}: "bis" must come after "von"`)
      let weg = []
      if (o.weg !== undefined && !Array.isArray(o.weg)) fehler.push(`${wo}.weg: must be a list`)
      for (const [i, w] of (Array.isArray(o.weg) ? o.weg : []).entries()) {
        const ww = `${wo}.weg[${i}]`
        if (!felder(w, 'weg', ww)) continue
        if (w.ort !== undefined && !punkt(w.ort)) fehler.push(`${ww}.ort: [x, y, z] in meters`)
        nurZahl(w, ['halten'], ww, 0); nurZahl(w, ['blick', 'kippen', 'rollen'], ww); masse(w.groesse, ww); gelenke(w.gelenke, ww + '.gelenke')
        if (w.ueber !== undefined && !(Array.isArray(w.ueber) && w.ueber.every(punkt))) fehler.push(`${ww}.ueber: list of [x, y, z]`)
        pruefeVerlauf(w, ww, fehler)
        if (w.gang !== undefined && !GAENGE.includes(w.gang)) fehler.push(`${ww}.gang: ${GAENGE.join(' | ')}`)
        const t = inZeit(w.t, `${ww}.t`)
        if (weg.length && t <= weg.at(-1).t) fehler.push(`${ww}.t: must come after the previous point`)
        weg.push({ halten: 0, ...w, t })
      }
      // If it hangs and no point names a position, it stays on the carrier and only tips, turns or grows there
      const amTraeger = o.an !== undefined && weg.length > 0 && weg.every((w) => w.ort === undefined)
      if (o.an !== undefined && !amTraeger && weg.some((w) => w.ort === undefined)) fehler.push(`${wo}.weg: "ort" on all points (leaves the carrier) or on none (stays on it)`)
      if (o.schwarm !== undefined) for (const k of ['kippen', 'rollen']) if (o[k] !== undefined || weg.some((w) => w[k] !== undefined)) fehler.push(`${wo}.${k}: not with "schwarm"`)
      const start = o.ort ?? weg[0]?.ort ?? [0, 0, 0]
      weg.forEach((w, i) => { w.ort ??= weg[i - 1]?.ort ?? start })
      // Without "gang": whoever sits or lies stays that way until the path really moves them
      const fest = (i) => [...(Array.isArray(weg[i].ueber) ? weg[i].ueber : []), weg[i].ort].every((p) => punkt(p) && punkt(weg[i - 1].ort) && Math.hypot(...p.map((x, k) => x - weg[i - 1].ort[k])) < 0.02)
      weg.forEach((w, i) => { w.gang ??= i === 0 ? o.pose ?? (weg.length > 1 && fest(1) && RUHE.includes(weg[1].gang) ? weg[1].gang : 'walk') : fest(i) && RUHE.includes(weg[i - 1].gang) ? weg[i - 1].gang : 'walk' })
      const tags = []
      if (o.tags !== undefined && !Array.isArray(o.tags)) fehler.push(`${wo}.tags: must be a list`)
      for (const [i, g] of (Array.isArray(o.tags) ? o.tags : []).entries()) {
        const wg = `${wo}.tags[${i}]`
        if (!felder(g, 'tag', wg)) continue
        const art = g.art ?? 'look'
        if (!ARTEN.includes(art)) fehler.push(`${wg}.art: ${ARTEN.join(' | ')}`)
        if (typeof g.text !== 'string' || !g.text.trim()) fehler.push(`${wg}.text: missing`)
        liesStufe(g.stufe, wg, fehler, textStufen(art))
        if (g.bilder !== undefined && !(Array.isArray(g.bilder) && g.bilder.every((b) => typeof b === 'string'))) fehler.push(`${wg}.bilder: list of file paths`)
        let von = inZeit(g.von ?? 0, `${wg}.von`), bis = inZeit(g.bis ?? dauer, `${wg}.bis`)
        if (bis <= von) fehler.push(`${wg}: "bis" must come after "von"`)
        else if (bis <= da.von || von >= da.bis) fehler.push(`${wg}: applies only while the object is not there (${da.von.toFixed(2)} to ${da.bis.toFixed(2)} s)`)
        von = Math.max(von, da.von); bis = Math.min(bis, da.bis)
        tags.push({ muss: false, bilder: [], ...g, art, von, bis, ganz: von <= da.von + 1e-6 && bis >= da.bis - 1e-6 })
      }
      if (!tags.some((g) => g.art === 'look') && genau !== 'exakt' && o.form !== 'kulisse' && !o.besetzung) hinweise.push(`${wo}: no "text", the video model guesses the look`)
      // Traffic, passers-by and shy animals are crowds from leben.js, the rest of "schwarm" stays in dynamik.js
      const menge = pruefeMengen(o, wo, fehler), neu = pruefeDynamik(menge ? { ...o, schwarm: { art: 'gruppe', anzahl: 1 } } : o, wo, { fehler, hinweise, felder, inZeit, objekte: rohObjekte, leben })
      if (menge) neu.schwarm = menge
      // with "an" and an own path, "ort" is relative to the carrier until the first waypoint
      const sitz = o.an !== undefined && o.ort === undefined && o.teil === undefined && mensch(o) && SITZ[rohObjekte[o.an]?.form]
      const { von, bis, kippen, rollen, ...rest } = sitz ? { pose: 'sit', gelenke: { kneeL: -50, kneeR: -50 }, fuehrung: fuehrung(o), ...o, ort: sitz } : o, dreifach = (g) => punkt(g) ? g : [g, g, g], [gx, gy, gz] = dreifach(o.groesse ?? 1)
      objekte[id] = { ...rest, blickGesetzt: o.blick !== undefined, genau, details: texte(o.details, `${wo}.details`), ort: rest.ort ?? (o.an ? [0, 0, 0] : weg[0]?.ort ?? [0, 0, 0]), blick: o.blick ?? 0, groesse: gy, weg, tags, ...neu }
      if (o.teil !== undefined && o.ort === undefined) objekte[id].griff = true // the stage finds the position on the body part
      if (gx !== gy || gz !== gy) objekte[id].achsen = [gx / gy, 1, gz / gy]
      if (da.von > 1e-6) objekte[id].von = da.von
      if (da.bis < dauer - 1e-6) objekte[id].bis = da.bis
      if (!fehler.length && (kippen || rollen || amTraeger || weg.some((w) => w.kippen !== undefined || w.rollen !== undefined || w.groesse !== undefined))) {
        const W = [], ks = weg.length ? weg : [{ t: 0, halten: 0 }]; const b0 = o.blick ?? 0; let k = kippen ?? 0, r = rollen ?? 0, g = [gx, gy, gz], b = b0
        for (const w of ks) { k = w.kippen ?? k; r = w.rollen ?? r; if (w.groesse !== undefined) g = dreifach(w.groesse); if (amTraeger) b = w.blick ?? b; W.push([k, r, ...g, b - b0]) }
        objekte[id].neige = { ks: ks.map(({ t, halten, verlauf, durch }) => ({ t, halten, verlauf: verlauf ?? 'fliessend', ...(durch ? { durch } : {}) })), W }
      }
      if (amTraeger) objekte[id].weg = weg = []
      if (!fehler.length && weg.length > 1) Object.assign(objekte[id], { marken: weg, ...dichterWeg(objekte[id], dauer, (l) => o.form.startsWith('person.') ? Math.min(0.5, 0.35 * l) : 0.35 * l) })
    }
    for (const id of Object.keys(objekte)) { // chains of "an" and "auf" in a circle
      const halt = (x) => objekte[x]?.an ?? objekte[x]?.auf, gesehen = new Set([id]); let k = halt(id)
      while (k && objekte[k]) { if (gesehen.has(k)) { fehler.push(`objekte.${id}: "an"/"auf" refers to itself in a circle`); break } gesehen.add(k); k = halt(k) }
      if (objekte[id].auf) for (let k = objekte[id].auf, n = 0; k && objekte[k] && n < 200; k = halt(k), n++) if (objekte[k].weg.length || objekte[k].form === 'skelett') { fehler.push(`objekte.${id}.auf: "${k}" moves, use "an" for that`); break }
    }
  }
  const ablauf = []
  if (roh.ablauf !== undefined && !Array.isArray(roh.ablauf)) fehler.push('ablauf: must be a list')
  if (roh.ablauf?.length > 40) fehler.push('ablauf: at most 40')
  for (const [i, a] of (Array.isArray(roh.ablauf) ? roh.ablauf : []).entries()) {
    const wa = `ablauf[${i}]`
    if (!felder(a, 'ablauf', wa)) continue
    const art = a.art ?? 'handlung'
    if (!ARTEN.includes(art)) fehler.push(`${wa}.art: ${ARTEN.join(' | ')}`)
    if (typeof a.text !== 'string' || !a.text.trim()) fehler.push(`${wa}.text: missing`)
    const von = inZeit(a.von ?? 0, `${wa}.von`), bis = inZeit(a.bis ?? dauer, `${wa}.bis`)
    if (bis <= von) fehler.push(`${wa}: "bis" must come after "von"`)
    liesStufe(a.stufe, wa, fehler, textStufen(art))
    ablauf.push({ text: a.text, art, von, bis, ...(a.stufe !== undefined ? { stufe: a.stufe } : {}) })
  }
  const effekte = {}
  const rohEffekte = roh.effekte ?? {}
  if (typeof rohEffekte !== 'object' || Array.isArray(rohEffekte)) fehler.push('effekte: must be an object')
  else {
    if (Object.keys(rohEffekte).length > 8) fehler.push('effekte: at most 8')
    for (const [id, roher] of Object.entries(rohEffekte)) {
      const wo = `effekte.${id}`, { teil, ...e } = anTrennen(roher) ?? {}
      if (!ID.test(id)) fehler.push(`${wo}: name a-z, 0-9, _ only`)
      if (!felder(roher, 'effekt', wo)) continue
      const griffe = GRIFFE[rohObjekte?.[e.an]?.form]
      if (teil !== undefined && !(griffe ? Object.hasOwn(griffe, teil) : TEILE.includes(teil) && Object.hasOwn(rohObjekte ?? {}, e.an) && mensch(rohObjekte[e.an]))) fehler.push(`${wo}.an: "${roher.an}" does not exist (${griffe ? 'griffe in the file: ' + (Object.keys(griffe).join(', ') || 'none') : 'a person with .handL .handR .kopf .rumpf .ruecken'})`)
      const n = fehler.length, bereich = (k, von, bis) => { if (e[k] !== undefined && !(zahl(e[k]) && e[k] >= von && e[k] <= bis)) fehler.push(`${wo}.${k}: number ${von} to ${bis}`) }
      const nah = (p) => punkt(p) && p.every((x) => Math.abs(x) <= 1000)
      if (!EFFEKTE.includes(e.art)) { fehler.push(`${wo}.art: ${EFFEKTE.join(' | ')}`); continue }
      const licht = e.art === 'licht', ueberall = !licht && weit(e), lang = ['kegel', 'strahl', 'saeule'].includes(e.form)
      for (const k of licht ? NUR_FORM : NUR_LICHT) if (e[k] !== undefined) fehler.push(`${wo}.${k}: ${licht ? 'not' : 'only'} with art "licht"`)
      if (!(licht && e.text === undefined) && (typeof e.text !== 'string' || !e.text.trim())) fehler.push(`${wo}.text: missing`)
      if (!licht && !ueberall && !EFFEKTFORMEN.includes(e.form)) fehler.push(`${wo}.form: ${[...EFFEKTFORMEN, ...WEIT].join(' | ')}`)
      if (ueberall && e.art !== 'huelle') fehler.push(`${wo}.form: "${e.form}" has no solid surface, only with art "huelle"`)
      for (const k of ueberall ? ['ort', 'radius', 'richtung', 'laenge', 'an'] : []) if (e[k] !== undefined) fehler.push(`${wo}.${k}: does not exist for "${e.form}", the effect has no place`)
      if (e.form === 'schicht' ? !(Array.isArray(e.tiefe) && e.tiefe.length === 2 && e.tiefe.every(zahl) && e.tiefe[0] >= 0 && e.tiefe[0] < e.tiefe[1]) : !licht && e.tiefe !== undefined) fehler.push(`${wo}.tiefe: ${e.form === 'schicht' ? '[from, to] in meters in front of the camera, rising' : 'only with form "schicht"'}`)
      if (e.an !== undefined && (typeof e.an !== 'string' || !Object.hasOwn(rohObjekte ?? {}, e.an))) fehler.push(`${wo}.an: object "${e.an}" does not exist`)
      if (!ueberall && !(e.ort === undefined && e.an !== undefined) && !nah(e.ort)) fehler.push(`${wo}.ort: [x, y, z] in meters`)
      if (e.richtung !== undefined && !(nah(e.richtung) && Math.hypot(...e.richtung) > 1e-6)) fehler.push(`${wo}.richtung: [x, y, z], not zero`)
      const r = e.radius
      if (!ueberall && !(Array.isArray(r) && r.length === 2 && r.every(zahl) && r[0] >= 0 && r[1] >= 0.01 && r[1] <= 200 && (licht ? r[0] < r[1] : r[0] <= r[1]))) fehler.push(`${wo}.radius: ${licht ? '[source size, range]' : '[at start, full]'} in meters, rising, at most 200`)
      if (lang && !(zahl(e.laenge) && e.laenge > 0 && e.laenge <= 200)) fehler.push(`${wo}.laenge: number above 0 to 200, required for "${e.form}"`)
      if (!licht && !lang && e.laenge !== undefined) fehler.push(`${wo}.laenge: only for kegel, strahl, saeule`)
      for (const k of ['anstieg', 'halten', 'abklingen']) bereich(k, 0, 20)
      if (!['anstieg', 'halten', 'abklingen'].some((k) => e[k] > 0)) fehler.push(`${wo}: needs anstieg, halten or abklingen above 0 s`)
      bereich('staerke', 0.01, 20); bereich('flackern', 0, 1)
      if (e.farbe !== undefined && !/^#[0-9a-f]{6}$/i.test(e.farbe)) fehler.push(`${wo}.farbe: "#rrggbb"`)
      if (!licht && e.glatt !== undefined && !(typeof e.glatt === 'boolean' && e.art === 'fest' && WOLKIG.includes(e.form))) fehler.push(`${wo}.glatt: true or false, only with art "fest" and ${WOLKIG.join(', ')}`)
      if (!licht && e.leuchtet !== undefined && typeof e.leuchtet !== 'boolean') fehler.push(`${wo}.leuchtet: true or false`)
      if (e.verlauf !== undefined && felder(e.verlauf, 'verlauf', wo + '.verlauf')) for (const [k, t] of Object.entries(e.verlauf)) {
        if (typeof t !== 'string' || !t.trim()) fehler.push(`${wo}.verlauf.${k}: text required`)
        else if (!(e[k] > 0)) fehler.push(`${wo}.verlauf.${k}: never applies, ${k} lasts 0 s`)
      }
      const stufe = liesStufe(e.stufe, wo, fehler, ['umwelt', 'effekte'])
      const start = inZeit(e.start ?? 0, `${wo}.start`)
      if (start >= dauer) fehler.push(`${wo}.start: must come before the end`)
      if (fehler.length > n) continue
      const f = { anstieg: 0, halten: 0, abklingen: 0, ort: [0, 0, 0], ...(ueberall ? { radius: [1, 1] } : {}), ...(licht ? { farbe: '#ffffff', staerke: 1, flackern: 0 } : { richtung: [0, 1, 0], laenge: 1, verlauf: {} }), ...e, ...(teil ? { teil } : {}), id, start, seed: roh.seed ?? 1, stufen: effektStufen(stufe) }
      if (ende(f) > dauer + 1e-6) hinweise.push(`${wo}: runs until ${ende(f).toFixed(2)} s and is cut off at the end at ${dauer.toFixed(2)} s`)
      effekte[id] = { ...f, bisSchluss: ende(f) >= dauer - 1e-6 }
      if (e.art === 'fest' && !steht(effekte[id], Math.ceil((start - 1e-6) * fps) / fps)) fehler.push(`${wo}: the shape is in no frame. "fest" only stands during anstieg and halten, together at least ${(1 / fps).toFixed(3)} s. Without a shape: art "huelle"`)
    }
  }
  let plan = pruefePlan(roh.plan, { fehler, felder, inZeit, objekte: rohObjekte, effekte })
  if (!fehler.length) verteile({ ablauf, objekte, effekte })
  const kamera = { halterung: 'sticks', staerke: 0.4, schluessel: [] }
  if (roh.kamera === undefined) fehler.push('kamera: missing')
  else if (typeof roh.kamera === 'string' ? (roh = { ...roh, kamera: kameraSatz(roh.kamera, (m) => Object.hasOwn(objekte, m) || !!teilZiel(m, objekte), fehler) }) : felder(roh.kamera, 'kamera', 'kamera')) {
    if (roh.kamera.art !== undefined) roh = { ...roh, kamera: kurzform(roh.kamera, fehler) }
    Object.assign(kamera, roh.kamera, { schluessel: [] })
    if (!HALTERUNGEN.includes(kamera.halterung)) fehler.push(`kamera.halterung: ${HALTERUNGEN.join(' | ')}`)
    if (kamera.folgt !== undefined && !Object.hasOwn(objekte, kamera.folgt)) fehler.push(`kamera.folgt: object "${kamera.folgt}" does not exist`)
    else if (kamera.folgt !== undefined && objekte[kamera.folgt].an) fehler.push(`kamera.folgt: "${kamera.folgt}" hangs on "${objekte[kamera.folgt].an}", use the carrier or set ziel`)
    nurZahl(roh.kamera, ['staerke'], 'kamera', 0)
    delete kamera.fahrten
    const fahrt = roh.kamera.fahrten !== undefined
    if (fahrt && (roh.kamera.schluessel !== undefined || kamera.folgt !== undefined)) fehler.push('kamera.fahrten: not together with "schluessel" or "folgt"')
    const ks = Array.isArray(roh.kamera.schluessel) && !fahrt ? roh.kamera.schluessel : []
    if (!ks.length && !fahrt) fehler.push('kamera.schluessel: at least one required (or "fahrten")')
    for (const [i, k] of ks.entries()) {
      const wk = `kamera.schluessel[${i}]`
      if (!felder(k, 'schluessel', wk)) continue
      nurZahl(k, ['halten'], wk, 0); nurZahl(k, ['rollen'], wk); pruefeVerlauf(k, wk, fehler)
      if (!punkt(k.ort)) fehler.push(`${wk}.ort: [x, y, z] in meters`)
      if (!punkt(k.ziel) && !Object.hasOwn(objekte, k.ziel ?? '') && !teilZiel(k.ziel, objekte) && kamera.folgt === undefined) fehler.push(`${wk}.ziel: [x, y, z], object name or for people "name.${ZIELTEILE.join('", "name.')}", for "code.*" a grip ("griffe")`)
      if (k.mm !== undefined && !(zahl(k.mm) && k.mm >= 8 && k.mm <= 300)) fehler.push(`${wk}.mm: 8 to 300`)
      const t = inZeit(k.t ?? 0, `${wk}.t`)
      if (kamera.schluessel.length && t <= kamera.schluessel.at(-1).t) fehler.push(`${wk}.t: must come after the previous key`)
      kamera.schluessel.push({ mm: 35, halten: 0, rollen: 0, ...k, t })
    }
  }
  if (kamera.schluessel.length > 1) { kamera.glatt = true; kamera.schluessel = kamera.schluessel.map((k) => ({ verlauf: 'fliessend', ...k })) }
  // translate blocks only once objects and paths are surely right
  let fahrt = null
  if (!fehler.length && roh.kamera.fahrten !== undefined) {
    const liste = pruefeFahrten(structuredClone(roh.kamera.fahrten), { objekte, dauer: raffung?.bis ?? dauer, ab: raffung?.von ?? 0, zeit: inZeit, spiel: Math.max(0, roh.sekunden - dauer) }, fehler)
    if (liste && !fehler.length) {
      const ziele = liste.flatMap((f) => [f.motiv, f.nach]).flat(), rahmen = { dauer: raffung?.bis ?? dauer, ab: raffung?.von ?? 0, fps, groesse, koerper: { halterung: kamera.halterung, staerke: kamera.staerke } }
      Object.assign(kamera, { grenzen: liste.map((f) => f.t1), pov: liste.filter((f) => f.art === 'pov').map((f) => ({ id: f.motiv, von: f.t0, bis: f.t1 })), zusammen: gemeinsam(liste), schluessel: fahrtSchluessel(liste, { objekte, ...rahmen }, hinweise, bewegungen && koerperOrte(bewegungen)).map((k) => ({ halten: 0, ...k })) })
      if (ziele.some((z) => teilZiel(z, objekte))) fahrt = { liste, ...rahmen } // only the stage knows hands and heads, it computes this once more with them
      kamera.absicht = [...ziele.filter((z) => teilZiel(z, objekte)), ...liste.map((f) => f.ueber).filter(Boolean)]
      for (const id of new Set(ziele)) if (Object.hasOwn(objekte, id ?? '') && objekte[id].physik?.art === 'koerper') hinweise.push(`kamera.fahrten: "${id}" moves by physics, the move only knows start position and path. For the flight use "schluessel" with "ziel": "${id}"`)
    }
  } else if (!fehler.length) kamera.absicht = kamera.schluessel.map((k) => k.ziel).filter((z) => teilZiel(z, objekte))
  if (fehler.length) return { szene: null, fehler, hinweise }
  const szene = { name: roh.name, stil: roh.stil ?? '', ort: roh.ort ?? '', seed: roh.seed ?? 1, fps, groesse, bilder, dauer, objekte, ablauf, effekte, kamera, details }
  if (Object.values(objekte).some((o) => o.gefuellt)) { const { ort, ungebaut } = nurGebautes(szene); if (ungebaut.length) Object.assign(szene, { ort, ungebaut }) }
  for (const k of ['absicht_leer', 'absicht_lang']) if (roh[k]) szene[k] = true
  if (leben > 0) szene.leben = leben
  if (licht) szene.licht = licht
  if (fahrt) szene.fahrt = fahrt
  if (stoesse.length) szene.stoesse = stoesse
  if (roh.wind !== undefined) szene.wind = roh.wind
  if (pfuetzen.length) szene.pfuetzen = pfuetzen
  if (dampf.length) szene.dampf = dampf
  if (raffung) { // Texts and effects apply in the finished film, paths and camera stay in action time
    const fenster = raffung.von !== undefined, film = (t) => fenster ? filmzeit(raffung.kurve, t) : Math.min(raffung.film, filmzeit(raffung.kurve, t))
    Object.assign(szene, { dauer: raffung.film, handlung: dauer, zeitkurve: raffung.kurve })
    for (const g of [...ablauf, ...kamera.pov ?? [], ...kamera.zusammen ?? [], ...Object.values(objekte).flatMap((o) => o.tags)]) { g.von = film(g.von); g.bis = film(g.bis) }
    for (const e of Object.values(effekte)) {
      const { start, anstieg, halten, abklingen } = e, z = [start, start + anstieg, start + anstieg + halten, ende(e)].map((t) => filmzeit(raffung.kurve, t))
      Object.assign(e, { handlung: { start, anstieg, halten, abklingen }, start: z[0], anstieg: z[1] - z[0], halten: z[2] - z[1], abklingen: z[3] - z[2] })
    }
    plan = plan.map((p) => ({ ...p, handlung: p.wann, wann: film(p.wann) }))
    if (fenster) { szene.fenster = [raffung.von, raffung.bis]; schneideZu(szene, raffung.film); plan = planImFenster(plan, raffung.film, effekte) }
  }
  if (plan.length) szene.plan = plan
  return { szene, fehler, hinweise }
}

/** "kulisse" instead of "form": the fields checked, "look" as a look tag. Moving, hanging and scaling do not work. */
const NUR_KULISSE = ['ort', 'blick', 'tags', 'details', 'genau', 'erlaubt_kontakt', 'von', 'bis', 'gefuellt', ...KULISSENFELDER]
function alsForm(o, wo, fehler) {
  for (const k of Object.keys(o)) if (!NUR_KULISSE.includes(k)) fehler.push(`${wo}.${k}: not with "kulisse" (allowed: ${NUR_KULISSE.join(', ')})`)
  const mehr = pruefeKulisse(o, wo, fehler), { look, mass, ohne, dazu, teile, dichte, seed, tags, ort, blick, details, genau, erlaubt_kontakt, von, bis, gefuellt } = o
  return { form: 'kulisse', ...mehr, ...(typeof look === 'string' && look.trim() ? { tags: [{ text: look }, ...(Array.isArray(tags) ? tags : [])] } : tags !== undefined ? { tags } : {}), ...Object.fromEntries(Object.entries({ ort, blick, details, genau, erlaubt_kontakt, von, bis, gefuellt }).filter(([, w]) => w !== undefined)) }
}

const LEHNE = /chair|bench|bank|couch|sofa|stuhl|sessel/i // the top edge is the backrest, one sits at about 45 cm
/** "auf" with "pose": "sit" means: sits on it. "sit" already brings the seat height along (measured about 26 % of the dimension), otherwise the figure would float above the bench. */
function sitztAuf(o, alle) {
  const u = Object.hasOwn(alle, o?.auf ?? '') ? alle[o.auf] : null
  if (!u || u === o || o.pose !== 'sit' || !o.form?.startsWith?.('person.') || !MASSE[u.form] || o.weg || o.an || u.weg || u.an || u.auf || (o.ort !== undefined && !punkt(o.ort)) || (u.ort !== undefined && !punkt(u.ort))) return o
  const mal = (x) => { const g = Array.isArray(x.groesse) ? x.groesse[1] : x.groesse; return zahl(g) ? g : 1 }
  const { auf, ...rest } = o, [ux, uy, uz] = u.ort ?? [0, 0, 0], [x, y, z] = o.ort ?? [ux, 0, uz], sitz = (LEHNE.test(u.form) ? Math.min(0.45, MASSE[u.form][0]) : MASSE[u.form][0]) * mal(u)
  return { ...rest, ort: [x, +(uy + y + Math.max(0, sitz - 0.26 * MASSE[o.form][0] * mal(o))).toFixed(3), z], blick: o.blick ?? u.blick ?? 0, erlaubt_kontakt: [...new Set([...(Array.isArray(o.erlaubt_kontakt) ? o.erlaubt_kontakt : []), auf])] }
}
export const mensch = (o) => o?.form === 'skelett' || !!o?.form?.startsWith?.('person.')
/** Really walks or runs, instead of only changing posture or gaze while standing. */
export const geht = (o) => { const w = o.marken ?? o.weg; if (!mensch(o) || !Array.isArray(w)) return false
  let da = o.ort, weit = 0 // also raw, as the LLM writes it: a waypoint without a position is the same spot, the first one the figure's position
  for (const [i, { ort, ueber }] of w.entries()) for (const p of [...(i ? ueber ?? [] : []), ort]) if (Array.isArray(p)) { if (i && Array.isArray(da)) weit += Math.hypot(...p.map((x, k) => x - da[k])); da = p }
  return weit > 0.3 }
const gesetzt = (g) => !!g && Object.keys(g).length > 0
/** Has the LLM set postures, on the figure or on a waypoint? */
const hatPosen = (o) => gesetzt(o.gelenke) || !!(o.marken ?? o.weg)?.some?.((w) => gesetzt(w.gelenke))
/** Is the whole figure tipped? lade() turns that into "neige", raw data still has the fields. */
const kippt = (o) => !!(o.neige || o.kippen || o.rollen) || !!(o.marken ?? o.weg)?.some?.((w) => w.kippen !== undefined || w.rollen !== undefined || w.groesse !== undefined)
/** Can natural motion take over this figure at all? Not one who already has it, starts sitting, hangs or flies. */
const frei = (o) => !!o.form?.startsWith?.('person.') && !o.bewegung && !o.an && !o.auf && !o.physik && !o.schwarm && !kippt(o) && !['sit', 'lie', 'fall'].includes((o.marken ?? o.weg)?.[0]?.gang ?? o.pose)
/** Who drives the body. Default: walkers with set poses get them as fixed points ("posen"), standers with them or "genau": "exakt" stay exactly so. "pose" and gait do not count. */
export const fuehrung = (o) => o.fuehrung ?? (o.bewegung ? 'erzeugen' : o.genau === 'exakt' ? 'exakt' : !hatPosen(o) ? 'erzeugen' : frei(o) && geht(o) ? 'posen' : 'exakt')
/** Who natural motion (python/bewegung.py) takes over. "erzeugen" only walkers, "posen" also standing: set poses are fixed points, the model fills in between. */
export const natuerlich = (o) => frei(o) && ({ erzeugen: geht(o), posen: hatPosen(o) || geht(o) })[fuehrung(o)] === true

/** One sentence per walking figure for "pruefe": who drives the body and why. Standers only with "posen". */
export const fuehrungZeilen = (objekte) => Object.entries(objekte).filter(([, o]) => (geht(o) || o.fuehrung === 'posen') && !o.schwarm && o.form !== 'skelett').map(([id, o]) => {
  const am = (o.marken ?? o.weg).filter((w) => gesetzt(w.gelenke)).map((w) => w.t.toFixed(2)), haltung = [...(gesetzt(o.gelenke) ? ['"gelenke"'] : []), ...(am.length ? [`pose on the path at ${am.slice(0, 3).join(', ')}${am.length > 3 ? ' …' : ''} s`] : [])].join(' and ')
  const f = fuehrung(o), warum = o.fuehrung ? '"fuehrung" set' : haltung || (o.genau === 'exakt' ? '"genau": "exakt"' : 'nothing set'), verdeckt = !haltung ? '' : f === 'posen' ? `, ${haltung} are fixed points in it` : `, ${haltung} is then not visible`
  return `bewegung [${id}] ` + (o.bewegung ? `motion file drives the body${verdeckt}` : f === 'posen' && natuerlich(o) ? `posen (${warum}): in the film Kimodo fills the motion between the poses, except with "natuerlich": false${verdeckt}` : ['exakt', 'glaetten'].includes(f) ? `${f} (${warum}): no Kimodo, the set angles apply${f === 'exakt' ? '' : ', lightly smoothed in between'}` : natuerlich(o) ? `erzeugen (${warum}): in the film Kimodo drives the body, except with "natuerlich": false${verdeckt}` : `simple gait (${warum}): ${f === 'posen' && !hatPosen(o) && !geht(o) ? 'whoever stands needs at least one pose ("gelenke") for "posen"' : 'Kimodo does not take over anyone who hangs, tips or starts sitting'}`)
})

/** Prompts from the tags: one global, plus one per object with a time window. Object names stay out. pans: view angle of the camera, for left and right in the lighting sentence. */
export function auftrag(szene, sicht = {}, pans = [], kulissen = {}) {
  const immer = (g) => g.art === 'look' && g.ganz && GRUND.every((n) => g.stufen.includes(n))
  const objekte = Object.entries(szene.objekte).map(([id, o], i) => ({
    id, nummer: i + 1, genau: o.genau, ...(mensch(o) ? { person: true, sicht: sicht[id] ?? null } : {}),
    look: [...o.tags.filter(immer).map((g) => g.text), kulissen[id]].filter(Boolean).join(', '),
    bilder: o.tags.flatMap((g) => g.bilder),
    details: o.details,
    ...(o.besetzung ? { besetzung: o.besetzung } : {}), // verbatim into the prompt: shape and text of the figure from one line
    zeitlich: o.tags.filter((g) => !immer(g)).map(({ text, art, von, bis, muss, stufen }) => ({ text, art, von, bis, muss, stufen })),
    muss: o.tags.filter((g) => g.muss).map((g) => g.text)
  }))
  const looks = objekte.filter((o) => o.look).map((o) => o.look)
  const effekte = Object.values(szene.effekte).map((e, bit) => ({ id: e.id, bit, art: e.art, stufen: e.stufen, ...(e.form ? { form: e.form } : {}), ...(e.tiefe ? { tiefe_m: e.tiefe } : {}), ...(e.art !== 'licht' && e.farbe ? { farbe: e.farbe } : {}), ...(e.leuchtet ? { leuchtet: true } : {}), start: e.start, anstieg: e.anstieg, halten: e.halten, abklingen: e.abklingen, stuecke: stuecke(e, szene.dauer) }))
  const zeitlich = [...szene.ablauf, ...objekte.flatMap((o) => o.zeitlich), ...effekte.flatMap((e) => e.stuecke)].sort((a, b) => a.von - b.von)
  const global = [szene.stil, szene.ort, satz(szene.licht, pans)].filter(Boolean).join('. ')
  return { global, voll: [global, ...looks, ...zeitlich.map((z) => z.text)].filter(Boolean).join('. '), objekte, ablauf: szene.ablauf.map(({ stufe, ...g }) => g), effekte, details: szene.details,
    fahrplan: 1, ...(szene.plan ? { plan: szene.plan } : {}) } // "fahrplan": every text and every effect carries its "stufen", python/regionen.py assigns by them
}
