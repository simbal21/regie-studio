// Film file: the world once, per shot only what differs. Also cut list, assembly and the full "alles" pipeline.
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir, stat, rename, realpath, copyFile, utimes, open } from 'node:fs/promises'
import { existsSync, createReadStream, writeFileSync, rmSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { setPriority } from 'node:os'
import { dirname, join, resolve, relative, isAbsolute, basename, extname } from 'node:path'
import { EBENEN, mensch, natuerlich } from '../szene/format.js'
import { handlungSatz, stapeleFilm } from '../szene/kurz.js'
import { fuelleFilm } from '../szene/fuellung.js'
import { loeseSzenen, verbinde } from '../szene/szenen.js'
import { fehltNoch, planOhne } from '../szene/fahrplan.js'
import { RHYTHMEN, schnittBefunde } from '../pruefung/schnittpruefung.js'
import { liesCode } from '../szene/code.js'
import { GROESSE, kenneCode } from '../szene/formen.js'
import { FORMEN, liesRoh, oeffne, mitBuehne, pruefe, rendere, SzenenFehler, WURZEL } from '../engine/lauf.js'
import { nimm, gibFrei, halter, ersetze, kindAkte, waisenText } from './sperre.js'
import { eigenerDienst, gewollt, raeume, RANG, speicherVoll } from './dienst.js'
import { einDurchgang, LTX, verlangt, VORGABE } from '../pruefung/kosten.js'
import { modellFehlt } from '../bereit.js'
import { abnahmeDa, alsZeilen, lohntNeu, nimmAb, note } from '../pruefung/abnahme.js'
import { liesTon, legeSpur, mischung, pegel } from './ton.js'
import { liesSchrift, liesEndkarte, rastere } from './schrift.js'

export const UEBERGAENGE = ['schnitt', 'blende', 'schwarz', 'verschmelzen', 'licht', 'reissschwenk', 'verdeckung']
const FILM = ['name', 'fps', 'groesse', 'welt', 'einstellungen', 'ton', 'natuerlich', 'sprache', 'look', 'schrift', 'endkarte', 'lautheit', 'oton', 'szenen', 'rhythmus', 'profil', 'neuwurf']
const NUR_FILM = ['name', 'fps', 'groesse', 'sprache', 'profil', 'neuwurf']
/**
 * "profil" in the film or on the switch: name of the profile in python/kette.py. Without it LTX in one pass.
 * ltx23 and ltx25 name the version themselves, without it VORGABE in kosten.js applies. The others are slots for other or several models in a row, they start from the coloured 3D video. leicht: only the small model, without LTX.
 */
export const PROFILE = { ltx23: 'ltx', ltx25: 'ltx25', leicht: 'wan', schnell: 'schnell', voll: 'voll' }
export const ohneLtx = (profil) => profil === 'leicht'
export const profilVon = (x) => x === undefined || Object.hasOwn(PROFILE, x) ? x : Object.keys(PROFILE).find((k) => PROFILE[k] === x) ?? null
const SCHNITT = ['id', 'ohne', 'uebergang', 'von', 'bis', 'video', 'natuerlich', 'absicht', 'look', 'schrift', 'ton', 'geschwindigkeit', 'oton', 'handlung', 'rhythmus', 'uhr'] // not part of the scene (exception: handlung becomes tags below)
const ding = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const zahl = (x) => typeof x === 'number' && Number.isFinite(x)

/** Deep merge: objects field by field, lists and values are replaced. */
export function fuehre(welt, neu) {
  if (!ding(welt) || !ding(neu)) return structuredClone(neu === undefined ? welt : neu)
  return Object.fromEntries([...new Set([...Object.keys(welt), ...Object.keys(neu)])].map((k) => // fromEntries: "__proto__" also stays a normal field
    [k, fuehre(Object.hasOwn(welt, k) ? welt[k] : undefined, Object.hasOwn(neu, k) ? neu[k] : undefined)]))
}

/** "details" of a shot: per level a list adds to the world, {"ersetzt": true, "texte": [...]} replaces it. The scene check reports errors in the structure. */
function fuehreDetails(welt, neu, wo, fehler) {
  if (neu === undefined) return welt
  if (!ding(neu) || (welt !== undefined && !ding(welt))) return neu
  const aus = { ...welt }
  for (const [k, x] of Object.entries(neu)) {
    if (!EBENEN.includes(k)) aus[k] = x
    else if (ding(x)) {
      const texte = x.texte ?? []
      if (x.ersetzt !== true || !Array.isArray(texte) || Object.keys(x).some((n) => n !== 'ersetzt' && n !== 'texte')) fehler.push(`${wo}.details.${k}: list (adds to the world) or {"ersetzt": true, "texte": [...]}`)
      else aus[k] = texte
    } else aus[k] = Array.isArray(x) && Array.isArray(aus[k] ?? []) ? [...new Set([...aus[k] ?? [], ...x])] : x
  }
  return aus
}

/** "look": name or {name, values} (skills/regie/references/looks.md). python/finish.py checks the value ranges. */
function liesLook(x, wo, fehler) {
  if (x === undefined) return undefined
  const l = typeof x === 'string' ? { name: x } : x
  if (!ding(l) || (l.name !== undefined && typeof l.name !== 'string')) fehler.push(`${wo}: name or {name, values}`)
  else if (l.name !== undefined && l.name !== 'ohne' && !(/^[a-z0-9-]+$/.test(l.name) && existsSync(join(WURZEL, 'looks', l.name + '.cube')))) fehler.push(`${wo}: look "${l.name}" does not exist (python/finish.py --liste, "ohne" = none)`)
  else return l
}

/** "handlung": {"frau": "she turns" | {text, von, bis, muss} | list of these}. Appends to the object's tags instead of replacing them. */
function haengeHandlung(szene, x, wo, fehler) {
  if (x === undefined) return
  if (!ding(x)) return void fehler.push(`${wo}: {object name: text or {text, von, bis}}`)
  for (const [name, wert] of Object.entries(x)) {
    const o = ding(szene.objekte) && Object.hasOwn(szene.objekte, name) ? szene.objekte[name] : undefined
    if (!ding(o)) { fehler.push(`${wo}: object "${name}" does not exist in this shot`); continue }
    const neu = (Array.isArray(wert) ? wert : [wert]).flatMap((g) => typeof g === 'string' ? handlungSatz(g) : [g])
    if (!neu.length || !neu.every((g) => ding(g) && typeof g.text === 'string' && g.text.trim() && Object.keys(g).every((k) => ['text', 'von', 'bis', 'muss'].includes(k)))) fehler.push(`${wo}.${name}: text or {text, von, bis, muss}`)
    else if (o.tags === undefined || Array.isArray(o.tags)) o.tags = [...o.tags ?? [], ...neu.map((g) => ({ ...g, art: 'handlung' }))] // otherwise the scene check reports "tags"
  }
}

const tempoWert = (x) => zahl(x) && x >= 0.25 && x <= 4

/** "geschwindigkeit": factor or ramp [{t, faktor}], t in seconds of the shot like von/bis. 1 = as computed. */
function liesTempo(x, wo, fehler) {
  if (x === undefined || x === 1) return undefined
  if (tempoWert(x)) return [{ t: 0, faktor: x }]
  const gut = Array.isArray(x) && x.length && x.every((p, i) => ding(p) && Object.keys(p).every((k) => k === 't' || k === 'faktor') && zahl(p.t) && p.t >= 0 && tempoWert(p.faktor) && (!i || p.t > x[i - 1].t))
  if (gut) return x
  fehler.push(`${wo}.geschwindigkeit: 0.25 to 4 or [{"t": seconds, "faktor": 0.25 to 4}] with increasing t`)
}

/** Which source frame (relative to von, fractional) each frame of the result shows. */
export function zeitplan(tempo, von, bis, fps) {
  const bei = (s) => {
    const i = tempo.findIndex((p) => p.t > s)
    if (i === 0) return tempo[0].faktor
    if (i < 0) return tempo.at(-1).faktor
    const a = tempo[i - 1], b = tempo[i]
    return a.faktor + (b.faktor - a.faktor) * (s - a.t) / (b.t - a.t)
  }
  // output time = sum of ds / speed, in fine steps
  const fein = 40, raus = [0]
  for (let i = 0; i < (bis - von) * fein; i++) raus.push(raus[i] + 1 / fein / fps / bei((von + (i + 0.5) / fein) / fps))
  const n = Math.max(2, Math.round(raus.at(-1) * fps)), aus = []
  for (let k = 0, i = 0; k < n; k++) {
    const t = k / fps
    while (i < raus.length - 2 && raus[i + 1] <= t) i++
    aus.push((i + (t - raus[i]) / (raus[i + 1] - raus[i])) / fein)
  }
  return aus
}

/** Length in the film in frames, after trimming and speed. */
export const laenge = (e, von, bis, fps) => e.tempo ? zeitplan(e.tempo, von, bis, fps).length : bis - von

/** Checks the structure of the film file and builds the full, not yet checked scene of each shot. */
export function baueFilm(roh) {
  const fehler = []
  if (!ding(roh)) throw new SzenenFehler(['Film is not an object'])
  for (const k of Object.keys(roh)) if (!FILM.includes(k)) fehler.push(`field "${k}" unknown (allowed: ${FILM.join(', ')})`)
  if (typeof roh.name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(roh.name)) fehler.push('name: only a-z, 0-9 and -, at most 48 characters')
  const fps = roh.fps ?? 24, groesse = roh.groesse ?? [...GROESSE]
  if (!Number.isInteger(fps) || fps < 8 || fps > 60) fehler.push('fps: integer 8 to 60')
  if (!Array.isArray(groesse) || groesse.length !== 2 || !groesse.every((n) => Number.isInteger(n) && n >= 128 && n <= 2048 && n % 64 === 0)) fehler.push('groesse: [width, height], each 128 to 2048 and divisible by 64')
  liesTon(roh.ton, 'ton', fehler, 'musik')
  const schrift = liesSchrift(roh.schrift, 'schrift', fehler), endkarte = liesEndkarte(roh.endkarte, fps, fehler)
  if (roh.lautheit !== undefined && roh.lautheit !== false && !(zahl(roh.lautheit) && roh.lautheit >= -30 && roh.lautheit <= -8)) fehler.push('lautheit: LUFS from -30 to -8, false = do not normalise')
  if (roh.oton !== undefined && !(zahl(roh.oton) && roh.oton >= 0 && roh.oton <= 4)) fehler.push('oton: 0 to 4 (sound of the videos themselves)')
  if (roh.natuerlich !== undefined && typeof roh.natuerlich !== 'boolean') fehler.push('natuerlich: true or false')
  if (roh.neuwurf !== undefined && typeof roh.neuwurf !== 'boolean') fehler.push('neuwurf: true or false')
  if (roh.sprache !== undefined && !['de', 'en'].includes(roh.sprache)) fehler.push('sprache: de or en')
  if (roh.profil !== undefined && !Object.hasOwn(PROFILE, roh.profil)) fehler.push(`profil: ${Object.keys(PROFILE).join(' | ')}, if omitted ${LTX[VORGABE]} in one pass`)
  let welt = roh.welt ?? {}
  if (!ding(welt)) fehler.push('welt: must be an object')
  else for (const k of [...NUR_FILM, ...SCHNITT]) if (Object.hasOwn(welt, k)) fehler.push(`welt.${k}: belongs ${NUR_FILM.includes(k) ? 'on the film' : 'on the shot'}`)
  if (!Array.isArray(roh.einstellungen) || !roh.einstellungen.length) fehler.push('einstellungen: list with at least one')
  if (fehler.length) throw new SzenenFehler(fehler)

  const gefuellt = []
  roh = fuelleFilm(stapeleFilm(roh, fehler), fuehre, fehler, gefuellt); welt = roh.welt ?? {}
  if (fehler.length) throw new SzenenFehler(fehler)
  roh = loeseSzenen(roh, fuehre, fehler)
  if (roh.szenen === undefined && !fehler.length && !roh.einstellungen.some((e) => e?.uhr)) roh = { ...roh, einstellungen: verbinde(roh.einstellungen, fps, fehler) }
  if (roh.rhythmus !== undefined && !Object.hasOwn(RHYTHMEN, roh.rhythmus)) fehler.push(`rhythmus: ${Object.keys(RHYTHMEN).join(' | ')}`)
  if (fehler.length) throw new SzenenFehler(fehler)

  const filmLook = liesLook(roh.look, 'look', fehler)
  if (fehler.length) throw new SzenenFehler(fehler)

  const ids = new Set(), namen = new Set([welt, ...roh.einstellungen].flatMap((x) => ding(x?.objekte) ? Object.keys(x.objekte) : []))
  const einstellungen = roh.einstellungen.map((e, i) => {
    if (!ding(e)) { fehler.push(`einstellungen[${i}]: must be an object`); return null }
    const id = e.id, wo = `einstellungen[${typeof id === 'string' ? id : i}]`
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(id)) fehler.push(`${wo}.id: only a-z, 0-9 and -, at most 32 characters`)
    else if (ids.has(id)) fehler.push(`${wo}.id: duplicate`)
    else if (`${roh.name}-${id}`.length > 64) fehler.push(`${wo}.id: film name and id together at most 63 characters, got ${roh.name.length + id.length}`)
    ids.add(id)
    for (const k of NUR_FILM) if (Object.hasOwn(e, k)) fehler.push(`${wo}.${k}: applies only to the whole film`)
    for (const k of ['von', 'bis']) if (e[k] !== undefined && !(zahl(e[k]) && e[k] >= 0)) fehler.push(`${wo}.${k}: seconds from 0`)
    if (e.video !== undefined && typeof e.video !== 'string') fehler.push(`${wo}.video: file path`)
    if (e.natuerlich !== undefined && typeof e.natuerlich !== 'boolean') fehler.push(`${wo}.natuerlich: true or false`)
    if (e.absicht !== undefined && typeof e.absicht !== 'string') fehler.push(`${wo}.absicht: text`)
    const u = e.uebergang ?? { art: 'schnitt' }
    let uebergang = { art: 'schnitt', bilder: 0 }
    if (!ding(u) || !UEBERGAENGE.includes(u.art) || Object.keys(u).some((k) => !['art', 'dauer', ...{ licht: ['farbe'], reissschwenk: ['grad'], verdeckung: ['hinter'] }[u.art] ?? []].includes(k))) fehler.push(`${wo}.uebergang: {art: ${UEBERGAENGE.join(' | ')}, dauer}`)
    else if (u.art === 'reissschwenk' || u.art === 'verdeckung') uebergang = { art: 'schnitt', bilder: 0, durch: u.art } // already in the cameras (szenen.js)
    else {
      const mitDauer = ['blende', 'schwarz', 'licht'].includes(u.art), bilder = mitDauer ? Math.round((u.dauer ?? (u.art === 'licht' ? 0.25 : 0.5)) * fps) : 0
      if (u.farbe !== undefined && !/^#[0-9a-f]{6}$/i.test(u.farbe)) fehler.push(`${wo}.uebergang.farbe: "#rrggbb"`)
      if (!mitDauer && u.dauer !== undefined) fehler.push(`${wo}.uebergang.dauer: only for blende, schwarz and licht`)
      if (mitDauer && !(zahl(u.dauer ?? 0.5) && bilder >= 2)) fehler.push(`${wo}.uebergang.dauer: seconds, at least 2 frames`)
      if (i === 0 && (u.art === 'blende' || u.art === 'verschmelzen')) fehler.push(`${wo}.uebergang: there is nothing before the first shot, only schnitt, schwarz or licht`)
      uebergang = { art: u.art, bilder, ...(u.art === 'licht' ? { farbe: u.farbe ?? '#fff1d6' } : {}) }
    }
    const eigen = liesLook(e.look, `${wo}.look`, fehler), zusammen = { name: 'natuerlich', ...filmLook, ...eigen } // without a value the unobtrusive lens, "ohne" = none
    const look = zusammen?.name === 'ohne' ? undefined : zusammen
    const tempo = liesTempo(e.geschwindigkeit, wo, fehler), ton = liesTon(e.ton, `${wo}.ton`, fehler), texte = liesSchrift(e.schrift, `${wo}.schrift`, fehler)
    if (e.oton !== undefined && !(zahl(e.oton) && e.oton >= 0 && e.oton <= 4)) fehler.push(`${wo}.oton: 0 to 4`)
    const szene = fuehre(welt, Object.fromEntries(Object.entries(e).filter(([k]) => !SCHNITT.includes(k))))
    if (e.ohne !== undefined) {
      if (!Array.isArray(e.ohne) || !e.ohne.every((x) => typeof x === 'string')) fehler.push(`${wo}.ohne: list of object names`)
      else {
        const da = ding(szene.objekte) ? szene.objekte : {}
        for (const x of e.ohne) if (!Object.hasOwn(da, x)) fehler.push(`${wo}.ohne: object "${x}" does not exist`)
        szene.objekte = Object.fromEntries(Object.entries(da).filter(([k]) => !e.ohne.includes(k)))
        const mit = ding(szene.effekte) ? Object.keys(szene.effekte).filter((k) => e.ohne.includes(String(szene.effekte[k]?.an).split('.')[0])) : [] // what depends on the missing thing is missing with it
        if (mit.length) szene.effekte = Object.fromEntries(Object.entries(szene.effekte).filter(([k]) => !mit.includes(k)))
        for (const o of Object.values(szene.objekte)) if (Array.isArray(o?.erlaubt_kontakt)) o.erlaubt_kontakt = o.erlaubt_kontakt.filter((x) => !e.ohne.includes(x))
        if (Array.isArray(szene.plan)) szene.plan = planOhne(szene.plan, e.ohne, mit, Object.keys(szene.objekte))
      }
    }
    // What exists only in other shots may be named as contact. Typos are left to the scene check.
    if (ding(szene.objekte)) for (const o of Object.values(szene.objekte)) if (Array.isArray(o?.erlaubt_kontakt)) o.erlaubt_kontakt = o.erlaubt_kontakt.filter((x) => Object.hasOwn(szene.objekte, x) || !namen.has(x))
    haengeHandlung(szene, ding(e.handlung) && Array.isArray(e.ohne) ? Object.fromEntries(Object.entries(e.handlung).filter(([k]) => !e.ohne.includes(k))) : e.handlung, `${wo}.handlung`, fehler)
    const details = fuehreDetails(welt.details, e.details, wo, fehler)
    if (details !== undefined) szene.details = details
    if (e.rhythmus !== undefined && !Object.hasOwn(RHYTHMEN, e.rhythmus)) fehler.push(`${wo}.rhythmus: ${Object.keys(RHYTHMEN).join(' | ')}`)
    return { id, uhr: e.uhr, rhythmus: e.rhythmus ?? roh.rhythmus ?? 'erzaehlend', szene: { ...szene, name: `${roh.name}-${id}`, fps, groesse }, uebergang, von: e.von, bis: e.bis, video: e.video, natuerlich: e.natuerlich ?? roh.natuerlich ?? true,
      absicht: e.absicht, look, tempo, ton, schrift: texte, oton: e.oton ?? roh.oton ?? 1 }
  })
  if (fehler.length) throw new SzenenFehler(fehler)
  return { name: roh.name, fps, groesse, ton: roh.ton, sprache: roh.sprache ?? 'en', schrift, endkarte, lautheit: roh.lautheit ?? -16, einstellungen, ...(roh.profil ? { profil: roh.profil } : {}), ...(roh.neuwurf ? { neuwurf: true } : {}), ...(gefuellt.length ? { gefuellt } : {}) }
}

const tags = (szene) => Object.entries(ding(szene?.objekte) ? szene.objekte : {}).flatMap(([id, o]) => (Array.isArray(o?.tags) ? o.tags : []).map((g, i) => [id, i, g]))

/**
 * Reference images are resolved from the project folder, failing that from the film file.
 * lauf.js looks for them from the scene file, so the paths are rewritten. A missing image does not stop the film.
 */
function bilderPfade(szene, basis, hinweise) {
  const s = structuredClone(szene)
  for (const [id, , g] of tags(s)) {
    if (!Array.isArray(g?.bilder)) continue
    g.bilder = g.bilder.flatMap((p) => {
      if (typeof p !== 'string' || isAbsolute(p)) return [p] // lauf.js refuses
      const da = [WURZEL, basis].map((o) => resolve(o, p)).find(existsSync)
      if (!da) hinweise.push(`objekte.${id}: reference image "${p}" is missing, continuing without it`)
      return da ? [relative(basis, da)] : []
    })
  }
  return s
}

/** Name of a shot in ausgabe/: usually its id. */
export const akte = (e) => e.akte ?? e.id

/**
 * A finished video belongs to the content of its shot, not to its number: if one is inserted, deleted or moved before it, "s2" is suddenly "s3".
 * So every shot without a result of its own searches under the other names of this film. If it is found there, it keeps the old name in ausgabe/, and whoever is new gets a free one.
 * A name stands for only one shot. If two contents lay under it one after the other and both occur again, one is computed anew.
 */
async function findeAkten(film, ausgabe) {
  const E = film.einstellungen, vorn = film.name + '-', ordner = join(ausgabe, film.name), lies = (o) => readdir(o).catch(() => []), ids = new Set(E.map((e) => e.id))
  const fertig = new Map(), angefangen = new Map() // name -> identifiers for which there is a video, or only draft and motion
  const merke = (ganz, x, kennung) => { const da = ganz ? fertig : angefangen; if (kennung) da.set(x, (da.get(x) ?? new Set()).add(kennung)) }
  for (const n of await lies(ordner)) {
    const x = /^stand-(.+)\.json$/.exec(n)?.[1], s = x && await liesStand({ ordner }, { id: x })
    if (!s) continue
    merke(typeof s.video === 'string' && !await vorlaeufig(join(ausgabe, s.lauf ?? '', s.video)), x, s.quelle)
    for (const [k, w] of Object.entries(s.schritte ?? {})) merke(k.startsWith('video:') && !w?.eingaben?.entwurf, x, w?.eingaben?.lauf)
  }
  for (const n of await lies(ausgabe)) {
    const x = n.slice(vorn.length)
    if (!n.startsWith(vorn) || !(fertig.has(x) || angefangen.has(x) || ids.has(x) || /^s\d+(-\d+)?$/.test(x))) continue // "hof-alt-s1" belongs to the film "hof-alt", not "hof"
    for (const k of await lies(join(ausgabe, n))) for (const d of await lies(join(ausgabe, n, k))) if (/^video-.*\.mp4$/.test(d)) merke(!await vorlaeufig(join(ausgabe, n, k, d)), x, k)
  }
  const von = new Map(), aus = new Map(), als = new Map(E.map((e) => [e, { [e.id]: e.lauf.kennung }]))
  const hat = (da, e, x) => !!da.get(x)?.has(als.get(e)[x] ??= e.lauf.kennungAls(vorn + x)), gib = (e, x) => { von.set(x, e); aus.set(e, x); return true }
  const frei = (da, e) => [e.id, ...da.keys()].some((x) => !von.has(x) && hat(da, e, x) && gib(e, x))
  // If no name is free, another one gives way if it is also finished elsewhere
  const nimm = (e, gesehen = new Set()) => frei(fertig, e) || [...fertig.keys()].some((x) => !gesehen.has(x) && hat(fertig, e, x) && gesehen.add(x) && nimm(von.get(x), gesehen) && gib(e, x))
  const reihe = [...E].sort((a, b) => (a.video !== undefined) - (b.video !== undefined))
  for (const e of reihe) if (hat(fertig, e, e.id)) gib(e, e.id)
  for (const e of reihe) if (!aus.has(e)) nimm(e)
  for (const e of reihe) if (!aus.has(e)) frei(angefangen, e)
  for (const e of E) if (!aus.has(e)) {
    let x = e.id, n = 1
    while (von.has(x) || (x !== e.id && (ids.has(x) || fertig.has(x) || angefangen.has(x)))) x = `${e.id.slice(0, 60 - film.name.length)}-${++n}`
    gib(e, x)
  }
  // Identical shots take their names in a fixed order. Otherwise they swap as soon as one more name is finished, and a video changed by hand moves along
  for (const g of Map.groupBy(E.filter((e) => e.video === undefined), (e) => e.lauf.kennungAls(vorn)).values()) {
    const namen = g.map((e) => aus.get(e)).sort(); g.forEach((e, i) => aus.set(e, namen[i]))
  }
  return aus
}

/** Loads the file and checks each shot with the same rules as a single scene. */
export async function oeffneFilm(pfad, { wurzel = WURZEL } = {}) {
  const { roh, text } = await liesRoh(pfad), basis = dirname(resolve(pfad)), kaputt = []
  kenneCode(await liesCode(roh, basis, FORMEN, kaputt))
  if (kaputt.length) throw new SzenenFehler(kaputt)
  const film = baueFilm(roh), fehler = []
  if (roh.szenen) (await import('./bewegen.js')).setzeBewegungen(roh, film.einstellungen, join(wurzel, 'ausgabe', film.name), basis)
  const oeffneEine = async (e) => {
    // next to the film file, so that relative paths (bewegung, bilder) work as for a scene
    const tmp = join(basis, `.film-${process.pid}-${e.id}.json`)
    try {
      const hinweise = []
      await writeFile(tmp, JSON.stringify(bilderPfade(e.szene, basis, hinweise), null, 1) + '\n')
      e.lauf = await oeffne(tmp, { orte: [join(wurzel, 'ausgabe')], umbenennbar: true })
      e.lauf.rhythmus = e.rhythmus
      e.lauf.sichtbar = [e.von ?? 0, e.bis ?? e.lauf.szene.dauer] // after it and before it the film shows nothing more
      e.lauf.hinweise.push(...hinweise)
      // in auftrag.json from the project folder again
      for (const [id, i] of tags(e.lauf.szene)) { const g = e.lauf.szene.objekte[id].tags[i]; g.bilder = g.bilder.map((p) => relative(WURZEL, resolve(basis, p))) }
      e.ordner = join(wurzel, 'ausgabe', e.lauf.szene.name, e.lauf.kennung)
    } catch (x) {
      if (!(x instanceof SzenenFehler)) throw x
      fehler.push(...x.liste.map((t) => `[${e.id}] ${t}`))
    } finally { await rm(tmp, { force: true }) }
  }
  for (const e of film.einstellungen) await oeffneEine(e)
  if (fehler.length) throw new SzenenFehler(fehler)
  for (const [e, name] of await findeAkten(film, join(wurzel, 'ausgabe'))) if (name !== e.id) { e.akte = name; e.szene = { ...e.szene, name: `${film.name}-${name}` }; await oeffneEine(e) }
  for (const e of film.einstellungen) delete e.lauf?.kennungAls // otherwise keeps all models in memory
  if (fehler.length) throw new SzenenFehler(fehler)
  return { ...film, basis, ordner: join(wurzel, 'ausgabe', film.name), datei: hash(text) }
}

const fertig = (ordner, farbvideo) => ['auftrag.json', 'bericht.json', 'tiefe.mp4', 'clay.mp4', ...(farbvideo ? ['rohfarbe.mp4'] : [])].every((d) => existsSync(join(ordner, d))) // auftrag.json is created last

/** Without "muss" and not exact: what is not in frame is simply missing there. In a film that is no error. */
export function mildere(szene, b) {
  const egal = (o) => o && o.genau !== 'exakt' && !o.tags.some((g) => g.muss)
  return { ...b, befunde: b.befunde.map((x) => x.art === 'unsichtbar' && x.stufe === 'fehler' && egal(szene.objekte[x.wo]) ? { ...x, stufe: 'hinweis', text: x.text + ' (no "muss": left out in this shot)' } : x) }
}

const fehlbericht = (liste, art) => ({ befunde: liste.map((t) => ({ stufe: 'fehler', art, wo: t.wo, text: t.text })), bewegung: {}, hinweise: [] })

/**
 * Runs tu for all of them, at most n at once: four compute in the browser (src/engine/lauf.js limits by free memory), next to them someone is already encoding or loading.
 * dann(x, ergebnis) is called in list order, as soon as all before it are done. If something throws, nothing new starts, and only when everything running has stopped is the error passed on.
 */
export async function zugleich(liste, tu, dann = () => {}, n = 6) {
  const aus = [], da = []
  let los = 0, raus = 0, schief
  await Promise.all(Array.from({ length: Math.min(n, liste.length) }, async () => {
    while (los < liste.length && !schief) {
      const i = los++
      try {
        aus[i] = await tu(liste[i], i); da[i] = true
        while (da[raus] && !schief) dann(liste[raus], aus[raus++])
      } catch (x) { schief ??= { x } }
    }
  }))
  if (schief) throw schief.x
  return aus
}

/** Clock for simultaneous things: if k run at once, each is charged one k-th. So the sum stays the time that really passed. */
export function geteilteUhr() {
  const laeuft = new Set()
  let zuletzt
  const stelle = () => { const t = Date.now(); for (const z of laeuft) z.sekunden += (t - zuletzt) / 1000 / laeuft.size; zuletzt = t }
  return async (tu) => {
    const z = { sekunden: 0 }
    stelle(); laeuft.add(z)
    try { return [await tu(), z] } finally { stelle(); laeuft.delete(z) }
  }
}

/** Renders only shots without a finished run of the same id. */
export async function rendereFilm(f, melde = () => {}, { farbvideo = false } = {}) {
  const farbe = farbvideo || !einDurchgang(f.profil)
  return zugleich(f.einstellungen, async (e) => {
    const neu = !fertig(e.ordner, farbe)
    try {
      const b = mildere(e.lauf.szene, neu ? await rendere(e.lauf, e.ordner, { farbvideo: farbe }) : await bericht(e.ordner))
      if (neu) await writeFile(join(e.ordner, 'bericht.json'), JSON.stringify(b, null, 2) + '\n')
      return { id: e.id, neu, bericht: b }
    } catch (x) {
      if (!(x instanceof SzenenFehler)) throw x
      return { id: e.id, neu, bericht: fehlbericht(x.liste.map((text) => ({ wo: e.id, text })), 'aufbau') }
    }
  }, (e, r) => melde(e, r.bericht, r.neu))
}

/** Measures a shot: findings, overview image and, in the same go, what the hints about the whole film need. zeiten: see kanten. */
async function pruefeEine(e, zeiten = []) {
  const s = e.lauf
  await mkdir(e.ordner, { recursive: true })
  try {
    return mildere(s.szene, await mitBuehne(s, async (seite, bau) => {
      const p = await pruefe(s, seite, bau)
      await writeFile(join(e.ordner, 'bogen.png'), Buffer.from(await seite.evaluate((z) => window.regie.bogen(z), Array.from({ length: 6 }, (_, i) => s.szene.dauer * i / 5)), 'base64'))
      e.ansicht = p.ansicht
      await merkeLeute(e, zeiten, seite)
      return p
    }))
  } catch (x) {
    if (!(x instanceof SzenenFehler)) throw x // the other shots are checked anyway
    return fehlbericht(x.liste.map((text) => ({ wo: e.id, text })), 'aufbau')
  }
}

export async function pruefeFilm(f, melde = () => {}) {
  const schnitt = await schnittFehler(f), ks = kanten(f)
  await zugleich(f.einstellungen, (e) => pruefeEine(e, zeitenAn(ks, e)), (e, b) => {
    const eigene = schnitt.filter((x) => x.id === e.id || (e === f.einstellungen[0] && x.id === null)).map((x) => ({ wo: x.id ?? 'film', text: x.text }))
    melde(e, { ...b, befunde: [...fehlbericht(eigene, 'schnitt').befunde, ...b.befunde] })
  })
}

/** Measure on the stage. If the shot cannot be built, the finding already says so, a hint is dropped. */
const nachmessen = (e, tu) => mitBuehne(e.lauf, tu).catch((x) => { if (!(x instanceof SzenenFehler)) throw x })

const leute = (szene) => Object.keys(szene.objekte).filter((id) => mensch(szene.objekte[id]))
/** Visible people at time t: position of the head in the world and horizontally in the frame (-1 left, 1 right). */
async function menschen({ szene }, seite, t) {
  const m = await seite.evaluate((t) => window.regie.messe(t), t), aus = {}
  const { ort, pan, fov } = m.kamera, halb = Math.tan(fov * Math.PI / 360) * szene.groesse[0] / szene.groesse[1]
  for (const id of leute(szene).filter((id) => m.objekte[id].bild > 0.002)) {
    const k = (await seite.evaluate(([id, t]) => window.regie.punkte(id, t), [id, t])).kopf
    if (!k) return {}
    const dx = k[0] - ort[0], dz = k[2] - ort[2], vorn = -dx * Math.sin(pan) - dz * Math.cos(pan)
    aus[id] = { welt: [k[0], k[2]], bild: vorn > 0.1 ? (dx * Math.cos(pan) - dz * Math.sin(pan)) / vorn / halb : null }
  }
  return aus
}
/** e.leute: time -> people in frame. */
async function merkeLeute(e, zeiten, seite) {
  e.leute ??= new Map()
  for (const t of zeiten) if (!e.leute.has(t)) e.leute.set(t, await menschen(e.lauf, seite, t))
}

/** Hard cuts where the 180-degree rule applies: a up to time ta, then b from tb. With fewer than two people or a rolled camera it does not apply. */
function kanten(f) {
  const bild = (e, t, ersatz) => Math.min(t === undefined ? ersatz : Math.round(t * f.fps), e.lauf.szene.bilder - 1)
  return f.einstellungen.slice(1).map((b, i) => ({ a: f.einstellungen[i], b })).filter(({ a, b }) => b.uebergang.art === 'schnitt' && [a, b].every((e) => leute(e.lauf.szene).length > 1 && !e.lauf.szene.kamera.schluessel.some((k) => Math.abs(k.rollen) > 30))).map(({ a, b }) => {
    const letztes = a.bis === undefined ? a.lauf.szene.bilder - 1 : bild(a, a.bis, 0) - 1
    return { a, b, ta: Math.max(0, letztes) / f.fps, tb: bild(b, b.von, 0) / f.fps }
  })
}
const zeitenAn = (ks, e) => ks.flatMap((k) => k.a === e ? [k.ta] : k.b === e ? [k.tb] : [])

/** 180-degree rule: only a hard cut, exactly the same two people both times, sides in the frame clearly swapped. */
export function sprung(vorher, nachher) {
  const ids = Object.keys(vorher).sort()
  if (ids.length !== 2 || Object.keys(nachher).sort().join() !== ids.join()) return null
  const [a, b] = ids, seite = (m) => m[a].bild === null || m[b].bild === null || Math.abs(m[a].bild - m[b].bild) < 0.15 ? 0 : Math.sign(m[b].bild - m[a].bild)
  const richtung = (m) => [m[b].welt[0] - m[a].welt[0], m[b].welt[1] - m[a].welt[1]], u = richtung(vorher), v = richtung(nachher)
  // If the figures swapped places themselves, it is not a camera error
  return seite(vorher) * seite(nachher) < 0 && u[0] * v[0] + u[1] * v[1] > 0 ? ids : null
}

/** What the camera of a shot points at, as written in the film. */
const gemeint = (k) => typeof k === 'string' ? k.split(/[\s>.]+/) : [k?.folgt, ...[k ?? [], k?.fahrten ?? [], k?.schluessel ?? []].flat().flatMap((x) => [x?.motiv, x?.nach, x?.ziel].flat())].filter((x) => typeof x === 'string').map((x) => x.split('.')[0])

export async function achsenHinweise(f) {
  const aus = [], ks = kanten(f), offen = (e) => zeitenAn(ks, e).filter((t) => !e.leute?.has(t)) // after pruefeFilm nothing is left open
  await zugleich(f.einstellungen.filter((e) => offen(e).length), (e) => nachmessen(e, (seite) => merkeLeute(e, offen(e), seite)))
  for (const { a, b, ta, tb } of ks) {
    const paar = sprung(a.leute?.get(ta) ?? {}, b.leute?.get(tb) ?? {})
    if (paar) aus.push(`Line cross ${a.id} -> ${b.id}: ${paar.join(' and ')} swap left and right in frame (180-degree rule)`)
  }
  return [...aus, ...schnittBefunde(f.einstellungen.filter((e) => e.ansicht !== undefined).map((e) => ({ id: e.id, fps: f.fps, von: e.von ?? 0, bis: e.bis ?? e.lauf.szene.dauer, rhythmus: e.rhythmus, uhr: e.uhr, uebergang: e.uebergang, ansicht: e.ansicht, gemeint: gemeint(e.szene.kamera) })))]
}

/** Only files from the film's folder or from the project: films are written by an LLM. */
export async function erlaubt(f, pfad, wo, zuerst = []) {
  if (isAbsolute(pfad)) throw new SzenenFehler([`${wo}: only relative paths`])
  const da = [...zuerst, f.basis].map((o) => resolve(o, pfad)).find(existsSync)
  if (!da) throw new SzenenFehler([`${wo}: file "${pfad}" is missing`])
  const voll = await realpath(da), orte = await Promise.all([f.basis, WURZEL, ...[...zuerst, ...(f.ordner ? [dirname(f.ordner)] : [])].filter(existsSync)].map((o) => realpath(o))) // also the film's output: in a second working folder it is a link
  if (!orte.some((o) => { const r = relative(o, voll); return r && !r.startsWith('..') && !isAbsolute(r) })) throw new SzenenFehler([`${wo}: "${pfad}" is outside the project`])
  return voll
}

const akteVon = (video) => readFile(video.replace(/\.mp4$/, '.json'), 'utf8').then(JSON.parse).catch(() => null)
/** Draft or intermediate stage according to the record file next to it, also if post-processed (herkunft() in python/lauf.py)? */
export const vorlaeufig = async (video) => { const a = await akteVon(video); return !!a?.vorlaeufig || ['entwurf', 'umwelt'].includes(a?.art) }
/** Profile according to the record file, as the film names it, a draft under the name of the full pass. undefined: the record does not say, the video counts for either LTX. */
const profilAus = (a) => ({ entwurf: 'ltx23', entwurf25: 'ltx25' })[a?.profil] ?? profilVon(a?.profil) ?? a?.profil
/** Profile this video comes from, if the film asks for another. */
export async function anderesProfil(f, video) { const aus = profilAus(await akteVon(video)); return aus === verlangt(f.profil) ? undefined : aus }
/** Name of the LTX this video comes from, if the film asks for another. */
export async function anderesLtx(f, video) {
  const aus = await anderesProfil(f, video)
  return aus !== undefined && einDurchgang(aus) && einDurchgang(f.profil) ? LTX[aus] : undefined
}
/** All videos of a run, newest first. Drafts and intermediate stages come after everything finished. */
async function videosVon(ordner) {
  const namen = (await readdir(ordner).catch(() => [])).filter((n) => /^video-.*\.mp4$/.test(n))
  const liste = await Promise.all(namen.map(async (n) => ({ zeit: (await stat(join(ordner, n))).mtimeMs, datei: join(ordner, n), halb: await vorlaeufig(join(ordner, n)), aus: profilAus(await akteVon(join(ordner, n))) })))
  return liste.sort((a, b) => a.halb - b.halb || b.zeit - a.zeit || b.datei.localeCompare(a.datei))
}
/** The newest video of a run that fits the profile: leicht always counts, another slot only if asked for, the other LTX only if there is nothing else (anderesLtx names it), '*' takes any. A draft or an intermediate stage only if there is nothing finished. Several profiles: each of them fits. */
export async function neuestes(ordner, profil, ...auch) {
  const alle = await videosVon(ordner), passt = [undefined, 'leicht', ...[profil, ...auch].map((p) => verlangt(p))]
  const bestes = (l) => l.find((v) => profil === '*' || passt.includes(v.aus)) ?? l.find((v) => einDurchgang(v.aus))
  // A draft of one LTX does not displace anything finished from the other. In a slot its intermediate stage counts more than a foreign video
  return ((einDurchgang(profil) && bestes(alle.filter((v) => !v.halb))) || bestes(alle))?.datei
}

const VON_HAND = ['aendern', 'objekt', 'zeit', 'gesicht', 'gross'] // "art" from python/nachher.py. licht keeps the art of the video it lies on
/**
 * The newest finished video that "alles" did not compute, provided it was changed on purpose (nachher.py) or has its own seed. It holds in the film until the scene changes: then the run folder has a different name.
 * profil: what the film asks for, or a list whose first entry it asks for and which all count.
 * {datei, name, grund}: if none matches what the film asks for now, it is the newest, and grund says why not. Back to the computed version: delete the file or use the field "video".
 */
async function handgeaendert(ordner, stand, { seed, profil }) {
  let fremd
  const will = [profil].flat().map((p) => verlangt(p)), wer = (p) => einDurchgang(p) ? LTX[p] : `profile "${p}"`
  for (const { datei, halb, aus } of await videosVon(ordner)) {
    if (halb) break
    const rel = relative(join(ordner, '../..'), datei), w = Object.values(stand.schritte ?? {}).find((w) => w.datei === rel)
    if (w && w.hash === await dateiHash(datei)) continue
    const a = await akteVon(datei), name = basename(datei), passt = will.includes(aus) || (aus === undefined && will.some(einDurchgang))
    if (!VON_HAND.includes(a?.art) && !(a?.art === 'ganz' && (a.seed !== seed || !passt))) break
    if (passt) return { datei, name }
    fremd ??= { datei, name, wie: VON_HAND.includes(a.art) ? 'edited by hand' : 'computed separately', grund: `computed ${aus === undefined ? 'with LTX' : einDurchgang(aus) ? 'with ' + LTX[aus] : `in profile "${aus}"`}, required is ${wer(will[0])}` }
  }
  return fremd
}
const zaehltNicht = (f, e, h) => `[${e.id}] ${h.wie}, does not count here: ${h.name} (${h.grund}). To use it anyway: "video": "${relative(f.basis, h.datei)}"`

function programm(name, args) {
  try { return execFileSync(name, args, { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }).toString() } catch (e) {
    throw new SzenenFehler([`${name}: ${e.stderr?.toString().trim().split('\n').slice(-3).join(' | ') || e.message}`])
  }
}
const ffmpeg = (a) => programm('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...a])

/** {bilder (converted to fps), ton, groesse} of a clip. */
export function miss(datei, fps) {
  const { streams } = JSON.parse(programm('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,nb_read_packets,r_frame_rate,width,height', '-of', 'json', datei]))
  const v = streams.find((s) => s.codec_type === 'video')
  if (!v) throw new SzenenFehler([`${datei}: no video in it`])
  const [z, n] = v.r_frame_rate.split('/').map(Number)
  return { bilder: Math.round(Number(v.nb_read_packets) * fps / (z / n)), ton: streams.some((s) => s.codec_type === 'audio'), groesse: [v.width, v.height] }
}

/** Frame-accurate cut list. Times in the film are in frames and seconds. */
export async function schnittliste(f) {
  const fehler = [], hinweise = [], teile = []
  for (const [i, e] of f.einstellungen.entries()) {
    try {
      let video
      if (e.video !== undefined) video = await erlaubt(f, e.video, 'video', [e.ordner])
      else {
        // "alles" computes with natural motion in a different run folder, it is in the shot's state record
        const s = await liesStand(f, e)
        const gilt = s.quelle !== undefined && s.quelle === e.lauf?.kennung && s.natuerlich === e.natuerlich
        // What counts is what "alles" last computed with, and what has since been made individually in the profile the film asks for. The newest counts, "alles" redates its choice
        const profile = gilt ? [f.profil, s.profil] : [f.profil]
        const hand = await handgeaendert(gilt ? join(f.ordner, '..', s.lauf) : e.ordner, s, { seed: e.lauf?.szene.seed, profil: profile })
        if (hand && !hand.grund && (!gilt || s.hand === undefined)) video = hand.datei // if "hand" is in the state record, "alles" has already chosen and redated the chosen one: then the newest counts
        video ??= (gilt ? await neuestes(join(f.ordner, '..', s.lauf), ...profile) : undefined) ?? await neuestes(e.ordner, ...profile)
        if (hand && !hand.grund && video === hand.datei) hinweise.push(`[${e.id}] edited by hand, kept: ${hand.name}`)
        else if (hand?.grund && video !== hand.datei && hand.name !== s.hand) hinweise.push(zaehltNicht(f, e, hand))
        if (video && await vorlaeufig(video)) hinweise.push(`[${e.id}] only a draft (${basename(video)}), "alles" computes the finished video`)
        const aus = video && await anderesProfil(f, video), wer = (p) => einDurchgang(p) ? LTX[p] : `profile "${p}"`
        if (aus) hinweise.push(`[${e.id}] computed ${einDurchgang(aus) ? 'with ' + LTX[aus] : `in profile "${aus}"`}, the film requires ${wer(verlangt(f.profil))}: "alles" takes the required one and computes what is missing. To keep it: "profil": "${aus}" on the film`)
      }
      if (!video) throw new SzenenFehler([`no video-*.mp4 in ${e.ordner} (run film rendere first, then python/video.py, or set field "video")`])
      if (e.uebergang.art === 'verschmelzen') {
        const davor = f.einstellungen[i - 1].id, datei = uebergangDatei(f, f.einstellungen[i - 1], e)
        if (!existsSync(datei)) throw new SzenenFehler([`verschmelzen: ${datei} is missing. The video model computes the middle between "${davor}" and "${e.id}", this cut does not. Put the file there or choose another art`])
        const m = miss(datei, f.fps), ist = await dateiHash(datei), alt = Object.entries((await liesStand(f, e)).schritte ?? {}).find(([k, w]) => k.startsWith('verschmelzen:') && w.hash === ist)?.[1]
        if (alt && String(alt.eingaben.schnitt ?? '') !== String(raender(f, f.einstellungen[i - 1], e))) hinweise.push(`[${e.id}] the cut has moved, the morphed middle no longer fits it. "alles" recomputes it with the video model`)
        const look = e.look && { ...e.look, unschaerfe: 0, dunst: 0, fokus: null } // there is no depth for the invented middle
        teile.push({ id: `${davor}-${e.id}`, datei, ton: m.ton, von: 0, bis: m.bilder, uebergang: { art: 'schnitt', bilder: 0 }, look, gehoert: e.id })
      }
      const m = miss(video, f.fps), von = Math.round((e.von ?? 0) * f.fps), bis = e.bis === undefined ? m.bilder : Math.round(e.bis * f.fps)
      if (bis > m.bilder || von >= bis) throw new SzenenFehler([`von/bis: frames ${von} to ${bis} do not fit, the video has ${m.bilder}`])
      if (m.bilder !== e.lauf?.szene.bilder && e.lauf) hinweise.push(`[${e.id}] video has ${m.bilder} frames, the scene ${e.lauf.szene.bilder}`)
      teile.push({ id: e.id, datei: video, ton: m.ton, oton: e.oton, groesse: m.groesse, von, bis, tempo: e.tempo, laenge: laenge(e, von, bis, f.fps), uebergang: e.uebergang.art === 'verschmelzen' ? { art: 'schnitt', bilder: 0 } : e.uebergang, look: e.look })
      if (Array.isArray(e.tempo) && e.tempo.length > 1 && m.ton) hinweise.push(`[${e.id}] speed ramp: the sound of the video stays muted here`)
    } catch (x) {
      if (!(x instanceof SzenenFehler)) throw x
      fehler.push(...x.liste.map((t) => `[${e.id}] ${t}`))
    }
  }
  if (fehler.length) throw new SzenenFehler(fehler)
  if (f.endkarte) teile.push(karte(f))
  return { ...plane(teile, f.fps), hinweise }
}

export const karte = (f) => ({ id: '_endkarte', endkarte: true, ton: false, von: 0, bis: f.endkarte.bilder, uebergang: f.endkarte.uebergang })

/** Places each part in the film. blende overlaps, schwarz is split over both sides without saving time. */
export function plane(teile, fps) {
  const fehler = []
  let ende = 0
  const liste = teile.map((t, i) => {
    const bilder = t.laenge ?? t.bis - t.von, { art, bilder: d } = t.uebergang
    const start = ende - (art === 'blende' ? d : 0)
    ende = start + bilder
    const rein = art === 'blende' ? d : art === 'schwarz' ? (i ? Math.floor(d / 2) : d) : art === 'licht' ? (i ? Math.ceil(d * 0.65) : d) : 0
    const n = teile[i + 1]?.uebergang, raus = n?.art === 'blende' ? n.bilder : n?.art === 'schwarz' ? Math.ceil(n.bilder / 2) : n?.art === 'licht' ? Math.floor(n.bilder * 0.35) : 0
    if (rein + raus > bilder) fehler.push(`[${t.id}] too short: ${bilder} frames, the transitions need ${rein + raus}`)
    return { ...t, bilder, start, start_s: +(start / fps).toFixed(4), rein, raus }
  })
  if (fehler.length) throw new SzenenFehler(fehler)
  return { fps, bilder: ende, sekunden: +(ende / fps).toFixed(4), teile: liste }
}

const RATE = 48000

/**
 * Assembles the plan into one video. Each piece is made separately and losslessly, encoding happens only at the end:
 * so memory use stays the same for films of any length.
 */
export async function zusammensetzen(plan, { groesse: [w, h], ziel, spuren = [], lautheit = -16, schrift = [] }) {
  const { fps } = plan, proben = (n) => Math.round(n * RATE / fps)
  await mkdir(dirname(ziel), { recursive: true })
  const tmp = await mkdtemp(join(dirname(ziel), '.schnitt-')), stuecke = []
  try {
    // source i, frames a..b (without b): picture [vi], sound [ai], missing sound becomes silence
    const quelle = (t, i, a, b) => {
      const n = proben(b - a), stumm = `anullsrc=r=${RATE}:cl=stereo`
      return `[${i}:v:0]setpts=PTS-STARTPTS,fps=${fps},tpad=stop_mode=clone:stop=2,trim=start_frame=${a}:end_frame=${b},setpts=N/(${fps}*TB),scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,settb=1/${fps}[v${i}];` +
        (t.ton ? `[${i}:a:0]aresample=${RATE},aformat=channel_layouts=stereo,volume=${t.oton ?? 1},apad,atrim=start_sample=${proben(a)}:end_sample=${proben(a) + n},asetpts=N/SR/TB[a${i}]` : `${stumm},atrim=end_sample=${n}[a${i}]`)
    }
    const stueck = (eingaben, graph) => {
      const datei = join(tmp, stuecke.length + '.nut')
      ffmpeg([...eingaben.flatMap((d) => ['-i', d]), '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-c:v', 'ffv1', '-c:a', 'pcm_s16le', datei])
      stuecke.push(datei)
    }
    for (const [i, t] of plan.teile.entries()) {
      const vor = plan.teile[i - 1], nach = plan.teile[i + 1]
      const blendeRein = t.uebergang.art === 'blende' ? t.rein : 0, blendeRaus = nach?.uebergang.art === 'blende' ? t.raus : 0
      if (blendeRein) {
        const d = blendeRein, s = (d / fps).toFixed(6)
        stueck([vor.datei, t.datei], `${quelle(vor, 0, vor.bis - d, vor.bis)};${quelle(t, 1, t.von, t.von + d)};[v0][v1]xfade=transition=fade:duration=${s}:offset=0,trim=end_frame=${d},format=yuv420p[v];` +
          `[a0]afade=t=out:ns=${proben(d)}[x];[a1]afade=t=in:ns=${proben(d)}[y];[x][y]amix=inputs=2:normalize=0,atrim=end_sample=${proben(d)}[a]`)
      }
      const a = t.von + blendeRein, b = t.bis - blendeRaus, n = b - a
      if (n <= 0) continue
      const auf = blendeRein ? 0 : t.rein, ab = blendeRaus ? 0 : t.raus, v = [], s = []
      // A coloured fade computes in RGB: without format at the end the piece would no longer match the others, and all frames after it would be wrong
      // black also dims the sound, light only the picture: it gets bright in colour, not grey
      const hell = (u) => u?.art === 'licht' ? `:c=0x${u.farbe.slice(1)}` : ''
      if (auf) { v.push(`fade=t=in:s=0:n=${auf}${hell(t.uebergang)}`); if (!hell(t.uebergang)) s.push(`afade=t=in:ns=${proben(auf)}`) }
      if (ab) { v.push(`fade=t=out:s=${n - ab}:n=${ab}${hell(nach?.uebergang)}`); if (!hell(nach?.uebergang)) s.push(`afade=t=out:ss=${proben(n - ab)}:ns=${proben(ab)}`) }
      stueck([t.datei], `${quelle(t, 0, a, b)};[v0]${[...v, 'format=yuv420p'].join()}[v];[a0]${s.join() || 'anull'}[a]`)
    }
    const liste = join(tmp, 'liste.txt'), neu = join(tmp, 'film.mp4'), roh = join(tmp, 'roh.wav'), misch = join(tmp, 'ton.wav')
    await writeFile(liste, stuecke.map((d) => `file '${d.slice(tmp.length + 1)}'\n`).join(''))
    const kette = ['-f', 'concat', '-safe', '0', '-i', liste]
    ffmpeg([...kette, '-vn', '-af', 'asetpts=N/SR/TB', '-c:a', 'pcm_f32le', roh])
    ffmpeg([...mischung(roh, spuren, proben(plan.bilder)), misch])
    // lettering is laid over everything only here, also over fades
    const graph = [`[0:v]setpts=N/(${fps}*TB),settb=1/${fps}[v0]`]
    for (const [i, s] of schrift.entries()) {
      const filter = ['format=rgba', ...(s.ein ? [`fade=t=in:s=0:n=${s.ein}:alpha=1`] : []), ...(s.aus ? [`fade=t=out:s=${s.bilder - s.aus}:n=${s.aus}:alpha=1`] : []), `settb=1/${fps}`, `setpts=N+${s.start}`]
      graph.push(`[${i + 2}:v]${filter.join()}[s${i}]`, `[v${i}][s${i}]overlay=eof_action=pass[v${i + 1}]`)
    }
    graph.push(`[v${schrift.length}]format=yuv420p[v]`, `[1:a]${pegel(misch, lautheit, plan.bilder / fps)}[a]`)
    ffmpeg([...kette, '-i', misch, ...schrift.flatMap((s) => ['-loop', '1', '-framerate', String(fps), '-t', (s.bilder / fps).toFixed(6), '-i', s.datei]), '-filter_complex', graph.join(';'),
      '-map', '[v]', '-map', '[a]', '-r', String(fps), '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', String(RATE), '-b:a', '192k', '-movflags', '+faststart', neu])
    await rename(neu, ziel)
  } finally { await rm(tmp, { recursive: true, force: true }) }
  return ziel
}

/** Last stage before assembly: look per clip into a lossless intermediate file. The videos themselves stay. */
async function mitLook(f, plan, dann) {
  if (!plan.teile.some((t) => t.look)) return dann(plan)
  const tmp = await mkdtemp(join(f.ordner, '.look-'))
  try {
    const teile = plan.teile.map((t, i) => t.look ? { ...t, datei: join(tmp, i + '.mkv') } : t)
    const gruppe = (id) => { const e = f.einstellungen.find((e) => e.id === id); if (!e) return; const { ort, licht } = (e.uhr ? null : e.lauf?.szene) ?? e.szene; return JSON.stringify([e.uhr?.szene ?? e.szene.stil ?? id, licht, ort]) } // only shots at the same place in the same light get the same colour
    const clips = plan.teile.flatMap((t, i) => t.look ? [{ video: resolve(t.datei), ziel: teile[i].datei, look: t.look, gruppe: gruppe(t.gehoert ?? t.id) }] : [])
    await writeFile(join(tmp, 'auftrag.json'), JSON.stringify({ clips }))
    await python('video', ...gewollt() ? ['dienst.py', ['--look', join(tmp, 'auftrag.json')]] : ['finish.py', ['--film', join(tmp, 'auftrag.json')]], 'look') // dienst.py: the same, several clips at once
    return await dann({ ...plan, teile })
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

/** Image, sound and lettering files: from the film's folder, otherwise from the project. */
export const suche = (f, pfad, wo) => erlaubt(f, pfad, wo, existsSync(resolve(f.basis, pfad)) ? [] : [WURZEL])

const tonLaenge = (datei) => {
  const [art, dauer] = programm('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'default=nw=1:nk=1', datei]).trim().split('\n')
  return art === 'audio' ? Number(dauer) || Infinity : null
}

export const uebergangDatei = (f, a, e) => join(f.ordner, `uebergang-${akte(a)}-${akte(e)}.mp4`)
/** The middle starts where the cut really separates the two. */
const raender = (f, a, e) => [['--bis-a', a.bis], ['--von-b', e.von]].flatMap(([k, s]) => s === undefined ? [] : [k, String(Math.round(s * f.fps))])
/** Is there a transition there that "alles" did not compute? It stays and counts. */
async function eigenerUebergang(f, a, e) {
  const datei = uebergangDatei(f, a, e)
  if (!existsSync(datei)) return false
  const ist = await dateiHash(datei)
  return !Object.entries((await liesStand(f, e)).schritte ?? {}).some(([k, w]) => k.startsWith('verschmelzen:') && w.hash === ist)
}
const RAND = [17, 16] // this many frames "verschmelzen" in python/nachher.py needs before the cut and after it

/**
 * What can be checked at the cut without computing: files, von/bis, transitions, times of sound and lettering.
 * [{id (null = whole film), text}], all at once.
 */
export async function schnittFehler(f, { nurDateien = false } = {}) {
  const aus = [], ton = liesTon(f.ton, 'ton', [], 'musik'), film = f.einstellungen.map((e) => [e.id, e])
  const versuche = async (id, tu) => { try { await tu() } catch (x) { if (!(x instanceof SzenenFehler)) throw x; aus.push(...x.liste.map((text) => ({ id, text }))) } }
  const pruefeTon = (id, s) => versuche(id, async () => {
    if (tonLaenge(await suche(f, s.datei, s.wo)) === null) throw new SzenenFehler([`${s.wo}: "${s.datei}" has no audio track`])
  })
  const dateien = async (id, liste) => {
    for (const s of liste) for (const p of [s.bild, s.schriftdatei]) if (p !== undefined) await versuche(id, () => suche(f, p, s.wo))
  }
  for (const s of ton) await pruefeTon(null, s)
  await dateien(null, [...f.schrift ?? [], ...f.endkarte?.schrift ?? []])
  if (f.endkarte?.bild !== undefined) await versuche(null, () => suche(f, f.endkarte.bild, 'endkarte.bild'))
  const teile = []
  for (const [i, [id, e]] of film.entries()) {
    for (const s of e.ton ?? []) await pruefeTon(id, s)
    await dateien(id, e.schrift ?? [])
    // python/finish.py only notices at the cut, when all videos are computed
    if (e.look?.unschaerfe > 0 && e.video === undefined) for (const x of [e.look.fokus].flat()) {
      const auf = ding(x) ? x.auf : x
      if (typeof auf === 'string' && e.lauf && !Object.hasOwn(e.lauf.szene.objekte, auf)) aus.push({ id, text: `look.fokus: object "${auf}" does not exist in this shot (available: ${Object.keys(e.lauf.szene.objekte).join(', ')})` })
    }
    if (!nurDateien) await versuche(id, async () => {
      const n = e.video === undefined ? e.lauf.szene.bilder : miss(await erlaubt(f, e.video, 'video', [e.ordner]), f.fps).bilder
      const von = Math.round((e.von ?? 0) * f.fps), bis = e.bis === undefined ? n : Math.round(e.bis * f.fps)
      if (bis > n || von >= bis) throw new SzenenFehler([`von/bis: frames ${von} to ${bis} do not fit, the shot has ${n}`])
      const lang = laenge(e, von, bis, f.fps), sek = lang / f.fps
      teile.push({ id, von: 0, bis: lang, uebergang: e.uebergang.art === 'verschmelzen' ? { art: 'schnitt', bilder: 0 } : e.uebergang })
      for (const s of [...e.schrift ?? [], ...e.ton ?? []]) if (s.von >= sek) throw new SzenenFehler([`${s.wo}.von: ${s.von} s is past the end of the shot (${sek.toFixed(2)} s)`])
    })
    if (!nurDateien && i && e.uebergang.art === 'verschmelzen') await versuche(id, async () => {
      const a = film[i - 1][1], fremd = [a, e].find((x) => x.video !== undefined), nein = (t) => { throw new SzenenFehler([`uebergang verschmelzen: ${t}. Use "blende" instead`]) }
      if (await eigenerUebergang(f, a, e)) return
      if (fremd) nein(`"${fremd.id}" has its own "video", the middle can only be computed between two computed shots`)
      if (ohneLtx(f.profil)) nein(`profile "${f.profil}" has no model for this`)
      const davor = a.bis === undefined ? a.lauf.szene.bilder : Math.round(a.bis * f.fps), danach = e.lauf.szene.bilder - Math.round((e.von ?? 0) * f.fps)
      if (davor < RAND[0] || danach < RAND[1]) nein(`needs ${RAND[0]} frames before the cut and ${RAND[1]} after it, there are ${davor} and ${danach}`)
    })
  }
  if (!nurDateien && teile.length === film.length) await versuche(null, async () => {
    const plan = plane(f.endkarte ? [...teile, karte(f)] : teile, f.fps), sek = plan.sekunden
    for (const s of [...f.schrift ?? [], ...ton]) if (s.von >= sek) aus.push({ id: null, text: `${s.wo}.von: ${s.von} s is past the end of the film (${sek} s)` })
    for (const s of f.endkarte?.schrift ?? []) if ((s.von ?? 0) >= f.endkarte.bilder / f.fps) aus.push({ id: null, text: `${s.wo}.von: is past the end of the end card` })
  })
  // plane names the shot at the front of the message
  return aus.map((x) => { const m = x.id === null && /^\[([a-z0-9-]+)\] (.*)/.exec(x.text); return m ? { id: m[1], text: m[2] } : { id: x.id, text: x.text.replace(/^einstellungen\[[a-z0-9-]+\]\./, '') } })
}

const alsFehler = (liste) => new SzenenFehler(liste.map((x) => x.id === null ? x.text : `[${x.id}] ${x.text}`))

/** All sound tracks on film time. With `fehlt` an unreadable track is reported and skipped (storyboard). */
export async function tonPlan(f, plan, fehlt) {
  const filmEnde = plan.bilder / f.fps, ganz = { start: 0, ende: filmEnde }
  const wo = [...liesTon(f.ton, 'ton', [], 'musik').map((s) => [s, ganz]), ...f.einstellungen.flatMap((e) => {
    const t = plan.teile.find((t) => t.id === e.id)
    return (e.ton ?? []).map((s) => [s, { start: t.start / f.fps, ende: (t.start + t.bilder) / f.fps }])
  })]
  const aus = []
  for (const [s, abschnitt] of wo) {
    try {
      const datei = await suche(f, s.datei, s.wo), spur = legeSpur({ ...s, datei }, abschnitt, filmEnde, tonLaenge(datei))
      if (spur) aus.push(spur)
      else plan.hinweise.push(`${s.wo}: nothing to hear (ab or times past the end of the file)`)
    } catch (x) { if (!fehlt || !(x instanceof SzenenFehler)) throw x; fehlt(x) }
  }
  return aus
}

/** Each lettering with start and length in frames, plus its rasterised image. */
export async function schriftPlan(f, plan, groesse, tmp, fehlt) {
  const liste = [], fuege = (s, anfang, ende, wem = null) => {
    const start = anfang + Math.round((s.von ?? 0) * f.fps), bilder = Math.min(s.bis === undefined ? ende : anfang + Math.round(s.bis * f.fps), plan.bilder) - start
    if (bilder < 1) return plan.hinweise.push(`${s.wo}: not visible (times past the end)`)
    const blende = (x) => Math.min(Math.round(x * f.fps), Math.floor(bilder / 2))
    liste.push({ s, wem, start, bilder, ein: blende(s.ein), aus: blende(s.aus) })
  }
  const k = plan.teile.find((t) => t.endkarte)
  for (const e of f.einstellungen) {
    const t = plan.teile.find((t) => t.id === e.id)
    for (const s of e.schrift ?? []) fuege(s, t.start, t.start + t.bilder, e.id)
  }
  for (const s of f.schrift ?? []) fuege(s, 0, k?.start ?? plan.bilder)
  for (const s of f.endkarte?.schrift ?? []) fuege(s, k.start, plan.bilder, '_endkarte')
  const finde = async (p, wo) => {
    if (p === undefined) return undefined
    try { return await suche(f, p, wo) } catch (x) { if (!fehlt || !(x instanceof SzenenFehler)) throw x; fehlt(x); return null }
  }
  const blaetter = [], da = []
  for (const x of liste) {
    const datei = await finde(x.s.bild ?? x.s.schriftdatei, x.s.wo)
    if (datei !== null) { blaetter.push({ ...x.s, datei }); da.push(x) }
  }
  if (f.endkarte) blaetter.push({ wo: 'endkarte', karte: f.endkarte.farbe, datei: await finde(f.endkarte.bild, 'endkarte.bild') ?? undefined })
  const png = await rastere(f.einstellungen[0].lauf, blaetter, groesse, tmp)
  return { schrift: da.map(({ s, ...zeit }, i) => ({ ...zeit, text: s.text ?? s.bild, datei: png[i] })), grund: f.endkarte && png.at(-1) }
}

/** Slow motion and fast motion at the cut. Only when slowing down does ffmpeg invent in-between frames. */
async function mitTempo(f, plan, dann) {
  if (!plan.teile.some((t) => t.tempo)) return dann(plan)
  const tmp = await mkdtemp(join(f.ordner, '.tempo-')), { fps } = plan
  try {
    const teile = []
    for (const [i, t] of plan.teile.entries()) {
      if (!t.tempo) { teile.push(t); continue }
      const quelle = zeitplan(t.tempo, t.von, t.bis, fps), n = t.bis - t.von, [b, h] = t.groesse
      // in-between frames: as many as the slowest spot needs
      const k = Math.ceil(1 / Math.min(1, ...t.tempo.map((p) => p.faktor)) - 1e-6), roh = join(tmp, i + '.yuv'), neu = join(tmp, i + '.neu.yuv'), datei = join(tmp, i + '.mkv')
      const zwischen = k > 1 ? `,tpad=stop_mode=clone:stop=4,minterpolate=fps=${fps * k}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,tpad=stop_mode=clone:stop=${4 * k},trim=end_frame=${n * k}` : ''
      ffmpeg(['-i', t.datei, '-vf', `setpts=PTS-STARTPTS,fps=${fps},tpad=stop_mode=clone:stop=2,trim=start_frame=${t.von}:end_frame=${t.bis},setpts=N/(${fps}*TB),format=yuv420p${zwischen}`, '-an', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', roh])
      const eines = b * h + 2 * Math.ceil(b / 2) * Math.ceil(h / 2), puffer = Buffer.alloc(eines), ein = await open(roh), aus = await open(neu, 'w')
      try {
        const da = Math.floor((await ein.stat()).size / eines)
        for (const q of quelle) {
          await ein.read(puffer, 0, eines, eines * Math.max(0, Math.min(da - 1, Math.round(q * k))))
          await aus.write(puffer)
        }
      } finally { await ein.close(); await aus.close() }
      const ton = t.ton && t.tempo.length === 1
      // atempo cannot go below 0.5 in one step
      const v = t.tempo[0].faktor, atempo = v < 0.5 ? `atempo=0.5,atempo=${v * 2}` : `atempo=${v}`
      ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${b}x${h}`, '-framerate', String(fps), '-i', neu,
        ...(ton ? ['-i', t.datei] : []), '-map', '0:v', ...(ton ? ['-map', '1:a:0', '-af', `atrim=start=${t.von / fps}:end=${t.bis / fps},asetpts=N/SR/TB,${atempo},apad,atrim=end=${quelle.length / fps}`, '-c:a', 'pcm_s16le'] : []), '-c:v', 'ffv1', datei])
      await Promise.all([rm(roh), rm(neu)])
      teile.push({ ...t, datei, ton, von: 0, bis: quelle.length, tempo: undefined })
    }
    return await dann({ ...plan, teile })
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

/** Write the cut list and assemble the film. */
export async function schneideFilm(f, { datei = 'film.mp4' } = {}) {
  for (const n of await readdir(f.ordner).catch(() => [])) if (/^\.(schnitt|look|tempo|schrift)-/.test(n) && Date.now() - (await stat(join(f.ordner, n)).catch(() => ({ mtimeMs: Infinity }))).mtimeMs > 36e5) await rm(join(f.ordner, n), { recursive: true, force: true }) // leftovers of killed runs, lossless and large
  const fehlt = await schnittFehler(f, { nurDateien: true }) // schnittliste checks von/bis and lengths on the real videos
  if (fehlt.length) throw alsFehler(fehlt)
  const plan = await schnittliste(f), ziel = join(f.ordner, datei)
  await mkdir(f.ordner, { recursive: true })
  await writeFile(join(f.ordner, 'schnittliste.json'), JSON.stringify(plan, null, 2) + '\n')
  // If all clips are larger than the film (nachher.py gross), the resolution is kept
  const clips = plan.teile.filter((t) => t.groesse).map((t) => t.groesse)
  const groesse = clips.every(([b, h]) => b > f.groesse[0] && h > f.groesse[1]) ? clips.reduce((a, b) => b[0] < a[0] ? b : a) : f.groesse
  const spuren = await tonPlan(f, plan), tmp = await mkdtemp(join(f.ordner, '.schrift-'))
  try {
    const { schrift, grund } = await schriftPlan(f, plan, groesse, tmp)
    let fertigerPlan = plan
    if (grund) {
      const clip = join(tmp, 'endkarte.mkv')
      ffmpeg(['-loop', '1', '-framerate', String(f.fps), '-i', grund, '-frames:v', String(f.endkarte.bilder), '-pix_fmt', 'yuv420p', '-c:v', 'ffv1', clip])
      fertigerPlan = { ...plan, teile: plan.teile.map((t) => t.endkarte ? { ...t, datei: clip } : t) }
    }
    await mitLook(f, fertigerPlan, (p) => mitTempo(f, p, (q) => zusammensetzen(q, { groesse, ziel, spuren, lautheit: f.lautheit, schrift })))
  } finally { await rm(tmp, { recursive: true, force: true }) }
  const ist = miss(ziel, f.fps).bilder
  if (ist !== plan.bilder) throw new SzenenFehler([`${ziel}: ${ist} frames instead of ${plan.bilder}`])
  return { plan, ziel }
}

// ---------- Feedback from the storyboard ----------

/** Reads the copied note block (brett.js), German or English. What does not fit goes to `unklar`, nothing is silently lost. */
export function liesRueckmeldung(text, f) {
  const je = new Map(f.einstellungen.map((e) => [e.id, { id: e.id, urteil: null, notizen: [] }])), gesamt = [], unklar = []
  for (const roh of String(text).normalize('NFC').split(/\r?\n/)) {
    const z = roh.replace(/^[\s>*•-]+/, '').trim()
    if (!z) continue
    let m
    if ((m = /^(?:Rückmeldung zum Film|Feedback on film) "([^"]*)"/.exec(z))) { if (m[1] !== f.name) unklar.push(`block belongs to film "${m[1]}", not to "${f.name}"`) }
    else if ((m = /^([a-z0-9-]+) @ (\d+(?:[.,]\d+)?) s( \([^)]*\))?: (.*)$/.exec(z)) && je.has(m[1])) je.get(m[1]).notizen.push({ t: Number(m[2].replace(',', '.')), text: m[4], frueher: !!m[3] })
    else if ((m = /^([a-z0-9-]+): (gut|ändern|good|change)$/i.exec(z)) && je.has(m[1])) je.get(m[1]).urteil = /^(gut|good)$/i.test(m[2]) ? 'gut' : 'aendern'
    else if ((m = /^(?:gesamt|overall): (.*)$/i.exec(z))) gesamt.push(m[1])
    else unklar.push(z)
  }
  return { einstellungen: [...je.values()].filter((e) => e.urteil || e.notizen.length), gesamt, unklar }
}

export function rueckmeldungText(r) {
  const zeilen = r.einstellungen.flatMap((e) => [`== ${e.id}${e.urteil ? ': ' + (e.urteil === 'gut' ? 'good' : 'change') : ''}`, ...e.notizen.map((n) => `${n.t.toFixed(1)} s${n.frueher ? ' (earlier version)' : ''}: ${n.text}`)])
  if (r.gesamt.length) zeilen.push('== overall', ...r.gesamt)
  if (r.unklar.length) zeilen.push('== unassigned', ...r.unklar)
  return zeilen.join('\n') || 'No feedback in this text'
}

// ---------- alles: up to film.mp4, can be resumed at any time ----------

/** A state record without "profil" counts as LTX-2.3. */
export const liesStand = async (f, e) => { try { return { profil: 'ltx23', ...JSON.parse(await readFile(join(f.ordner, `stand-${akte(e)}.json`), 'utf8')) } } catch { return {} } }
const schreibeStand = (f, e, s) => ersetze(join(f.ordner, `stand-${akte(e)}.json`), JSON.stringify(s, null, 1) + '\n')
const hash = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16)
async function dateiHash(pfad) {
  const h = createHash('sha256')
  for await (const d of createReadStream(pfad)) h.update(d)
  return h.digest('hex').slice(0, 16)
}

/** .venv for the motion, .venv-video for everything with image and video model. Tests put in stand-in programs. */
const PYTHON = {
  bewegung: () => process.env.REGIE_PYTHON || join(WURZEL, '.venv/bin/python'),
  video: () => process.env.REGIE_VIDEO_PYTHON || join(WURZEL, '.venv-video/bin/python')
}

/** Nothing is broken, it just cannot go on right now. */
const angehalten = (wo, grund) => Object.assign(new SzenenFehler([`${wo}: stopped${grund ? ', ' + grund : ''}`]), { angehalten: true, grund })

let waechter // while this process holds the lock: {sperre, lauf}. If a child outlives it, the next start sees it
/** Runs python/<skript> and returns the last output lines. */
function python(art, skript, argumente, wo) {
  return new Promise((ja, nein) => {
    let ende = ''
    const voll = [join(WURZEL, 'python', skript), ...argumente]
    const kind = spawn(PYTHON[art](), voll, { cwd: WURZEL, stdio: ['ignore', 'pipe', 'pipe'] })
    const akte = waechter && kind.pid ? kindAkte(waechter.sperre) : null
    if (akte) writeFileSync(akte, JSON.stringify({ pid: kind.pid, merkmal: voll.join(' '), ordner: argumente.find((a) => isAbsolute(a) && existsSync(a)), lauf: waechter.lauf }))
    kind.on('close', () => { if (akte) rmSync(akte, { force: true }) })
    for (const s of [kind.stdout, kind.stderr]) s.setEncoding('utf8').on('data', (d) => { ende = (ende + d).slice(-4000) })
    const zeilen = () => ende.split(/[\r\n]+/).filter((z) => z.trim())
    kind.on('error', (e) => nein(new SzenenFehler([`${wo}: ${e.message}`])))
    kind.on('close', (code, signal) => { const voll = speicherVoll(code, signal, zeilen()); code === 0 ? ja(zeilen()) : nein(voll ? angehalten(wo, voll) : new SzenenFehler([`${wo}: ${skript} exited with ${code ?? signal}`, ...zeilen().slice(-8).map((z) => '  ' + z.slice(0, 300))])) })
  })
}

/** video.py and nachher.py name their result in a JSON line at the end. */
function ergebnis(zeilen, ordner, wo) {
  for (const z of zeilen.toReversed()) {
    let k
    try { k = JSON.parse(z) } catch { continue }
    if (typeof k?.video === 'string' && basename(k.video) === k.video && existsSync(join(ordner, k.video))) return join(ordner, k.video)
  }
  throw new SzenenFehler([`${wo}: no result reported`, ...zeilen.slice(-8).map((z) => '  ' + z.slice(0, 300))])
}

const hatGang = (szene) => Object.values(szene.objekte).some(natuerlich)

/** The scene as files in its own folder, bewegung.py writes the natural version next to them there. */
async function fuerBewegung(f, e, dir) {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const szene = JSON.parse(e.lauf.text)
  let n = 0
  const mit = async (p) => { const name = `anhang-${n++}${extname(p)}`; await copyFile(resolve(f.basis, p), join(dir, name)); return name }
  for (const o of Object.values(szene.objekte)) if (o.bewegung) o.bewegung = await mit(o.bewegung)
  for (const [, , g] of tags(szene)) if (g.bilder) g.bilder = await Promise.all(g.bilder.map(mit))
  const pfad = join(dir, szene.name + '.json')
  await writeFile(pfad, JSON.stringify(szene, null, 1) + '\n')
  return pfad
}

/** The main switch from python/speicher.py. The stand-in programs and stand-in models of the tests load nothing. */
export const modelleAus = () => !process.env.REGIE_ERSATZ && !process.env.REGIE_VIDEO_PYTHON && (process.env.REGIE_MODELLE === 'aus' || existsSync(join(WURZEL, 'modelle/.aus')))

/** What can be said before computing: cut, sound, lettering, size, programs, main switch. */
async function vorab(f, { entwurf, gesicht, gross }) {
  const fehler = []
  if (entwurf && !einDurchgang(f.profil) && f.groesse.some((x) => x % 128)) fehler.push(`--entwurf computes at half size, so groesse must be divisible by 128, is ${f.groesse.join(' x ')}`)
  fehler.push(...alsFehler(await schnittFehler(f)).liste)
  const noetig = f.einstellungen.filter((e) => e.video === undefined)
  if (ohneLtx(f.profil)) {
    const zuviel = [entwurf && 'entwurf', gesicht && 'gesicht', gross && 'gross'].filter(Boolean)
    if (zuviel.length) fehler.push(`Profile "${f.profil}" uses one small model in one stage, so these do not exist: ${zuviel.join(', ')}`)
  }
  if (noetig.length && !existsSync(PYTHON.video())) fehler.push(`Video stage not set up: ${PYTHON.video()} is missing. For what to do run: node src/cli.js bereit`)
  if (noetig.some((e) => e.natuerlich && hatGang(e.lauf.szene)) && !existsSync(PYTHON.bewegung())) fehler.push(`${PYTHON.bewegung()} is missing (or "natuerlich": false)`)
  // LTX alone first computes at half size: both edges divisible by 128. The slots, following im_format in python/kette.py, compute at 576 and 1152 long edge, both divisible by 64. Stand-in programs know neither
  if (!process.env.REGIE_VIDEO_PYTHON && noetig.length) {
    if (einDurchgang(f.profil) && f.groesse.some((x) => x % 128)) fehler.push(`groesse: ${f.groesse.join(' x ')} does not work, both edges must be divisible by 128. Default is [768, 512], portrait [512, 768], wider [896, 512] or [1152, 640]`)
    if (!einDurchgang(f.profil) && f.groesse.some((x) => x * 576 / Math.max(...f.groesse) % 64)) fehler.push(`groesse: ${f.groesse.join(' x ')} does not divide cleanly at 576 and 1152. [1152, 640] fits, portrait [640, 1152]`)
  }
  const echt = !process.env.REGIE_ERSATZ && !process.env.REGIE_VIDEO_PYTHON, will = verlangt(f.profil)
  const zu = modelleAus() ? 'The models are switched off (modelle/.aus or REGIE_MODELLE=aus)' : echt && modellFehlt({ leicht: ['video-wan'], schnell: ['video-ltx23', 'video-wan'], voll: ['video-ltx23', 'video-wan'] }[will] ?? ['video-' + will])
  if (zu) {
    const offen = [], zuvor = []
    for (const e of noetig) {
      const s = await liesStand(f, e), da = s.quelle === e.lauf.kennung && (entwurf || typeof s.video !== 'string' || !await vorlaeufig(join(f.ordner, '..', s.lauf, s.video))) // a draft does not replace a finished video
      if (da && s.profil === will) continue
      const { lauf, ordner } = await rechenlauf(f, e)
      // Already computed once in this profile, since then in another
      if (Object.entries(s.schritte ?? {}).some(([k, { eingaben: x, datei }]) => k.startsWith('video:') && x?.lauf === lauf.kennung && x.seed === lauf.szene.seed && x.entwurf === entwurf && (x.profil ?? 'ltx23') === will && existsSync(join(f.ordner, '..', datei)))) continue
      const bewegt = !e.natuerlich || !hatGang(e.lauf.szene) || ordner !== e.ordner, hand = !entwurf && bewegt && await handgeaendert(ordner, s, { seed: e.lauf.szene.seed, profil: f.profil })
      if (hand && !hand.grund) continue
      offen.push(e.id)
      if (!f.profil && da && Object.hasOwn(LTX, s.profil)) zuvor.push([e.id, s.profil])
    }
    if (offen.length) fehler.push(`${zu}, would need computing: ${offen.join(', ')}${zuvor.length ? `. Done with ${LTX[zuvor[0][1]]}: ${zuvor.map((x) => x[0]).join(', ')}, to keep them: "profil": "${zuvor[0][1]}" on the film` : ''}`)
  }
  if (fehler.length) throw new SzenenFehler(fehler)
  const gewuenscht = f.einstellungen.flatMap((e) => e.look ?? [])
  if (gewuenscht.length) await python('video', 'finish.py', ['--pruefe', JSON.stringify(gewuenscht)], 'look') // typos before computing
}

const schlimm = (e, b) => mildere(e.lauf.szene, b).befunde.filter((x) => x.stufe === 'fehler').map((x) => `[${e.id}] ${x.art} [${x.wo}] ${x.text}`)
const bericht = async (ordner) => JSON.parse(await readFile(join(ordner, 'bericht.json'), 'utf8'))

/** Errors of several shots at once, without swallowing unrelated ones. */
export function wirf(schief) {
  if (!schief.length) return
  const fremd = schief.find((x) => !(x instanceof SzenenFehler))
  if (fremd) throw fremd
  const halt = schief.filter((x) => x.angehalten), grund = halt.find((x) => x.grund)?.grund.replace(/\.$/, '')
  if (halt.length) throw Object.assign(new SzenenFehler([`Stopped${grund ? ': ' + grund : ''}. Finished work stays, the same command resumes there`]), { angehalten: true, grund })
  throw new SzenenFehler([...new Set(schief.flatMap((x) => x.liste))])
}

const NEBENHER = ['abnahme'] // measures on the Neural Engine while the GPU keeps computing
/**
 * What a film costs in time, scaled to 30 s. zeiten: [{name, sekunden, laden?, vorhanden?}], vorhanden = from an earlier run.
 * Loading models counts once, everything else grows with the length. The acceptance check runs next to the GPU and is not counted.
 */
export function zeitbericht(zeiten, film_s, wanduhr) {
  const summe = (l, k = 'sekunden') => +l.reduce((s, z) => s + (z[k] ?? 0), 0).toFixed(1)
  const schritte = [...new Set(zeiten.map((z) => z.name))].map((name) => {
    const l = zeiten.filter((z) => z.name === name)
    return { name, nebenher: NEBENHER.includes(name), anzahl: l.length, sekunden: summe(l), vorhanden: l.filter((z) => z.vorhanden).length, ohne_messwert: l.filter((z) => z.sekunden === undefined).length }
  })
  const zaehlt = schritte.filter((s) => !s.nebenher), laden = summe(zeiten, 'laden'), zusammen = +(summe(zaehlt) + laden).toFixed(1)
  const b = { film_s, schritte, laden, zusammen, je_30_s: Math.round(summe(zaehlt) * 30 / film_s + laden), wanduhr: +wanduhr.toFixed(1), vollstaendig: zaehlt.every((s) => !s.ohne_messwert) }
  const zeile = (s) => `${s.name} ${s.anzahl}x ${s.sekunden} s${s.vorhanden ? ` (${s.vorhanden} from earlier runs)` : ''}${s.ohne_messwert ? `, ${s.ohne_messwert} without a measurement` : ''}`
  const text = [...zaehlt.map(zeile), `loading models ${laden} s`,
    `total ${zusammen} s for ${film_s.toFixed(1)} s of film, per 30 s ${(b.je_30_s / 60).toFixed(1)} min${b.vollstaendig ? '' : ' (incomplete)'}`,
    ...(schritte.length > zaehlt.length ? ['in parallel: ' + schritte.filter((s) => !zaehlt.includes(s)).map(zeile).join(', ')] : []), `this run ${b.wanduhr} s on the clock`]
  return { ...b, text }
}

/**
 * Version numbers of the stages of a profile from python/kette.py: if the way a stage computes changes, its old result no longer counts. If they are missing, only the input counts.
 * Read as text: starting Python costs seconds.
 */
export function fassungen(quelle, profil) {
  const teil = (name) => new RegExp(`^${name} = \\{\\n([^]*?)^\\}`, 'm').exec(quelle)?.[1] ?? '', stufen = [...(teil('PROFILE').split('\n').find((z) => z.startsWith(`    "${profil}": `)) ?? '').matchAll(/\("(\w+)", \{/g)].map((x) => x[1])
  return Object.fromEntries([...teil('STUFEN').matchAll(/^ {4}"(\w+)": \(.*, (\d+)\),$/gm)].filter(([, name]) => stufen.includes(name)).map(([, name, nr]) => [name, Number(nr)]))
}

/** film-stand.mp4: what is finished as video, the rest as the grey engine version, without look. A process of its own, never holds up the computing. */
function standSchneider(f, melde) {
  const dir = join(f.ordner, '.stand'), ziel = join(f.ordner, 'film-stand.mp4')
  let kind, noch, laeuft, genannt = false
  const schneide = async () => {
    while (noch) {
      const film = { ...f, ordner: dir, einstellungen: noch }
      noch = undefined
      await rm(dir, { recursive: true, force: true })
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, 'film.json'), JSON.stringify(film))
      kind = spawn(process.execPath, [join(WURZEL, 'src/film/zwischenschnitt.js'), join(dir, 'film.json'), ziel], { stdio: ['ignore', 'ignore', 'pipe'], detached: true })
      try { setPriority(kind.pid, 10) } catch {} // feeding the GPU comes first
      let klage = ''
      kind.stderr.setEncoding('utf8').on('data', (d) => { klage = (klage + d).slice(-600) })
      const [code, signal] = await new Promise((ja) => { kind.on('error', (e) => ja([e.message])); kind.on('close', (...x) => ja(x)) })
      if (code && !signal) melde('NOTE film-stand.mp4 failed: ' + (klage.split('\n').find((x) => /Error|ERROR/.test(x)) ?? klage.trim().split('\n').at(-1)).trim())
      else if (!signal && !genannt) { genannt = true; melde('Film so far: ' + ziel) }
    }
    laeuft = undefined
  }
  return {
    neu(einstellungen) { noch = einstellungen; laeuft ??= schneide() },
    async ende(fertig) {
      noch = undefined
      if (laeuft) try { process.kill(-kind.pid, 'SIGKILL') } catch {}
      await laeuft
      await rm(dir, { recursive: true, force: true })
      if (fertig) await rm(ziel, { force: true })
    }
  }
}

/**
 * GPU work of a film. The lock is taken only with the first real computation: one GPU, one video. A pure re-cut does not need it.
 * parallel: with a background process (python/dienst.py), otherwise one process per step.
 */
export function werkbank(f, { sperre, gehalten = false, melde } = {}) {
  let meine, belegt, dienst, zu = false
  const parallel = !!sperre && gewollt()
  const belege = () => belegt ??= (async () => {
    if (sperre && !gehalten) {
      await mkdir(dirname(sperre), { recursive: true })
      const nehme = () => nimm(sperre, { ordner: f.ordner, lauf: 'film ' + f.name })
      meine = await nehme() ?? (await raeume(sperre) ? await nehme() : null)
      if (!meine) { const a = await halter(sperre); throw new SzenenFehler([a?.waise ? waisenText(a) : `A video is already running (${a?.lauf ?? a?.ordner ?? 'another process'}), call again later`]) }
    }
    if (sperre) waechter = { sperre, lauf: 'film ' + f.name }
  })()
  return {
    parallel, belege,
    async gibFrei() {
      zu = true // what still arrives after an abort must not start a new background process
      const d = await dienst?.catch(() => null), weiter = await d?.schliesse() // if it is still computing for others, it keeps the lock
      dienst = waechter = undefined
      if (weiter) await ersetze(sperre, JSON.stringify(weiter))
      else if (meine) await gibFrei(sperre, meine)
      meine = undefined
    },
    /** A step with a model. Returns the last lines of the output, z receives compute and load time. */
    async rechne(skript, argumente, wo, rang, ordner, z = {}) {
      await belege()
      if (zu) throw new SzenenFehler([`${wo}: interrupted`])
      if (!parallel) { const t = Date.now(), r = await python(skript === 'bewegung.py' ? 'bewegung' : 'video', skript, argumente, wo); z.sekunden = (Date.now() - t) / 1000; return r }
      const d = await (dienst ??= eigenerDienst(sperre, melde))
      const r = await d.rechne({ modell: skript === 'bewegung.py' ? 'bewegung' : 'video', skript, argumente, rang, ordner, lauf: `${f.name} ${wo}` })
      Object.assign(z, { sekunden: r.sekunden, laden: r.laden })
      if (r.angehalten || r.code === 'angehalten') throw angehalten(wo, r.grund)
      if (r.code === 0) return r.zeilen
      throw new SzenenFehler([`${wo}: ${skript} exited with ${r.code}`, ...r.zeilen.slice(-8).map((x) => '  ' + x.slice(0, 300))])
    }
  }
}

/** The run the video of a shot is made from: after "alles" the one with natural motion. */
export async function rechenlauf(f, e) {
  const wurzel = join(f.ordner, '..'), s = await liesStand(f, e)
  const w = e.natuerlich && hatGang(e.lauf.szene) ? Object.entries(s.schritte ?? {}).find(([k, w]) => k.startsWith('bewegung:') && w.eingaben?.lauf === e.lauf.kennung)?.[1] : undefined
  const lauf = w && existsSync(join(wurzel, w.datei)) ? await oeffne(join(wurzel, w.datei)) : e.lauf
  return { lauf, ordner: lauf === e.lauf ? e.ordner : join(wurzel, lauf.szene.name, lauf.kennung) }
}

/**
 * Check, natural motion, render, video in one LTX pass, acceptance check, follow-up pass, transitions, cut.
 * Per shot stand-<Name>.json (akte) records which inputs led to which file. Only new things are computed.
 * If a profile has several stages and the background process (python/dienst.py) is running, all shots first go through the first one: each model loads once per film,
 * on small machines there is never more than one in memory, and after the first stage the whole film can already be seen (film-stand.mp4). Acceptance check and interim cut run alongside.
 * profil: a name from PROFILE or from kette.py, takes precedence over "profil" in the film. "leicht", "schnell" and "voll" are slots and start from the coloured 3D video.
 * neuwurf: true on the film recomputes what fails the acceptance check. Without it the check only reports, because its thresholds are not calibrated.
 * vorher(gpu, zeiten): computes on the same workbench what has to be there before everything else (bewegen.js), and returns the newly opened film or nothing.
 */
export async function allesFilm(f, { sperre, gehalten, ...wahl } = {}, melde = () => {}) {
  const gpu = werkbank(f, { sperre, gehalten, melde })
  try { return await rechneFilm(f, gpu, wahl, melde) } finally { await gpu.gibFrei() }
}
async function rechneFilm(f, gpu, { entwurf = false, gesicht = false, gross = false, profil, vorher } = {}, melde) {
  const waehle = (f) => ({ ...f, profil: profilVon(profil) ?? f.profil }), wahl = { entwurf, gesicht, gross }
  if (profilVon(profil) === null) throw new SzenenFehler([`profile "${profil}" does not exist (${[...new Set(Object.entries(PROFILE).flat())].join(', ')})`])
  f = waehle(f)
  await mkdir(f.ordner, { recursive: true })
  const wurzel = join(f.ordner, '..'), staende = new Map(), zeiten = [], anfang = Date.now(), { parallel, belege, rechne } = gpu
  /** Measures a step. If it writes its compute time into z, that counts, otherwise the clock. */
  const uhr = async (id, name, tu, z = {}) => {
    const t = Date.now(), r = await tu(z)
    z.sekunden ??= (Date.now() - t) / 1000
    notiere(id, name, z)
    return r
  }
  const notiere = (id, name, z) => {
    zeiten.push({ id, name, sekunden: z.sekunden, laden: z.laden })
    melde(`${id ? `[${id}] ` : ''}${name}: ${z.sekunden.toFixed(1)} s`)
  }
  const teile = geteilteUhr() // for the engine: it checks and renders several shots at once

  // First everything that is certain within a second, then measure all: on an error no video is computed
  await vorab(f, wahl)
  const neu = await vorher?.(gpu, zeiten)
  if (neu) { // opened anew, someone may have changed the file in the meantime
    if (neu.datei !== f.datei) melde('NOTE the film file changed during motion, computing the new version')
    f = waehle(neu)
    await vorab(f, wahl)
  }
  const fehler = []
  await zugleich(f.einstellungen, (e) => teile(() => fertig(e.ordner, !einDurchgang(f.profil)) ? bericht(e.ordner) : pruefeEine(e)), (e, [b, z]) => {
    for (const h of e.lauf.hinweise) melde(`NOTE [${e.id}] ${h}`)
    notiere(e.id, 'check', z)
    fehler.push(...schlimm(e, b))
  })
  if (fehler.length) throw new SzenenFehler(fehler)

  /** Returns the file for these inputs, computed only if it does not exist (any more). */
  const schritt = async (e, name, eingaben, tu) => {
    const s = staende.get(e.id), k = `${name}:${hash(JSON.stringify(eingaben))}`, alt = s.schritte[k]
    if (alt && existsSync(join(wurzel, alt.datei)) && await dateiHash(join(wurzel, alt.datei)) === alt.hash) {
      zeiten.push({ id: e.id, name, sekunden: alt.sekunden, vorhanden: true })
      melde(`[${e.id}] ${name}: already there, skipped`)
      return join(wurzel, alt.datei)
    }
    await belege()
    const z = {}, datei = await uhr(e.id, name, tu, z), rel = relative(wurzel, datei)
    for (const [x, w] of Object.entries(s.schritte)) if (w.datei === rel) delete s.schritte[x] // overwritten
    s.schritte[k] = { eingaben, datei: rel, hash: await dateiHash(datei), sekunden: +z.sekunden.toFixed(1) }
    await schreibeStand(f, e, s)
    return datei
  }

  const zuRechnen = f.einstellungen.filter((e) => e.video === undefined)
  if (zuRechnen.length && !process.env.REGIE_VIDEO_PYTHON && !abnahmeDa()) melde('NOTE no acceptance check: the small depth model for it is missing, "bereit" names the command')
  let schneider
  try {
    // Everything cheap for all shots before the first video is computed
    const laeufe = [], bewegt = new Map()
    for (const e of f.einstellungen) staende.set(e.id, { schritte: {}, ...await liesStand(f, e) })
    const zuvor = f.profil ? [] : zuRechnen.filter((e) => { const s = staende.get(e.id); return s.quelle === e.lauf.kennung && s.profil !== VORGABE && Object.hasOwn(LTX, s.profil) })
    if (zuvor.length) melde(`NOTE last computed with ${LTX[staende.get(zuvor[0].id).profil]}: ${zuvor.map((e) => e.id).join(', ')}. The default is now ${LTX[VORGABE]}. To keep it: "profil": "${staende.get(zuvor[0].id).profil}" on the film`)
    const bewege = (e) => schritt(e, 'bewegung', { lauf: e.lauf.kennung }, async (z) => {
      const dir = join(f.ordner, `bewegung-${akte(e)}-${e.lauf.kennung}`), pfad = await fuerBewegung(f, e, dir), aus = pfad.replace(/\.json$/, '-natuerlich.json')
      await rechne('bewegung.py', [pfad], `[${e.id}] bewegung`, RANG.bewegung - f.einstellungen.indexOf(e) / 1000, dir, z)
      if (!existsSync(aus)) throw new SzenenFehler([`[${e.id}] bewegung: ${aus} is missing`])
      const neu = join(dir, 'natuerlich.json')
      const roh = JSON.parse(await readFile(aus, 'utf8'))
      const { halterung, staerke, schluessel } = e.lauf.szene.kamera
      if (roh.kamera?.fahrten) roh.kamera = { halterung, staerke, schluessel } // fully computed: the paths can no longer be read from the skeleton
      await writeFile(neu, JSON.stringify({ ...roh, name: e.lauf.szene.name }, null, 1) + '\n') // the name stays, otherwise up to 75 characters
      return neu
    })
    const geht = (e) => e.natuerlich && hatGang(e.lauf.szene)
    // All motions right at the start. With a background process the model loads once, and alongside the engine is already rendering. Without it one after another
    for (const e of zuRechnen.filter(geht)) { const p = bewege(e); p.catch(() => {}); bewegt.set(e, p); if (!parallel) await p.catch(() => {}) }
    const rendereEine = async (e) => {
      const s = staende.get(e.id)
      let lauf = e.lauf, ordner = e.ordner, neu
      if (geht(e)) {
        lauf = await oeffne(await bewegt.get(e))
        for (const k of ['pov', 'absicht', 'zusammen']) if (e.lauf.szene.kamera[k]) lauf.szene.kamera[k] = e.lauf.szene.kamera[k] // for the check, there is no such field
        for (const [id, i] of tags(lauf.szene)) lauf.szene.objekte[id].tags[i].bilder = e.lauf.szene.objekte[id].tags[i].bilder
        ordner = join(wurzel, lauf.szene.name, lauf.kennung)
      }
      if (!fertig(ordner, !einDurchgang(f.profil))) {
        [, neu] = await teile(() => rendere(lauf, ordner, { farbvideo: !einDurchgang(f.profil) }))
        s.rendern = { lauf: lauf.kennung, sekunden: +neu.sekunden.toFixed(1) }
        await schreibeStand(f, e, s)
      }
      const klage = schlimm(e, await bericht(ordner))
      if (klage.length && ordner !== e.ordner) klage.push(`[${e.id}] only with natural motion: change the path or set "natuerlich": false`)
      return { l: { e, lauf, ordner }, neu, klage }
    }
    // If one fails, the others finish rendering: that stays and is skipped next time
    const schief = []
    await zugleich(f.einstellungen, (e) => e.video !== undefined ? null : rendereEine(e).catch((x) => { if (x.angehalten || !(x instanceof SzenenFehler)) wirf([x]); return { x } }), (e, r) => {
      if (!r) return melde(`[${e.id}] own video "${e.video}", nothing to compute`)
      if (r.x) return schief.push(r.x)
      const alt = staende.get(e.id).rendern
      if (r.neu) notiere(e.id, 'rendern', r.neu)
      else {
        zeiten.push({ id: e.id, name: 'rendern', sekunden: alt?.lauf === r.l.lauf.kennung ? alt.sekunden : undefined, vorhanden: true })
        melde(`[${e.id}] rendern: already there, skipped`)
      }
      if (r.klage.length) return schief.push(new SzenenFehler(r.klage))
      laeufe.push(r.l)
    })
    wirf(schief)

    for (const { e } of laeufe) if (f.profil !== 'voll' && fehltNoch(e.lauf.szene).length) melde(`NOTE [${e.id}] missing in the video because "stufe": "effekte" is set: ${fehltNoch(e.lauf.szene).join(', ')}. Without it the one pass paints them too`)
    const videos = new Map()
    if (parallel) schneider = standSchneider(f, melde)
    let umweltNeu = false
    /** If a profile computes in one stage: after every new shot, as long as others are missing. Otherwise once, when all are through the environment stage. Each interim cut assembles the whole film and keeps half the CPU busy, shortly before the finished cut it would be wasted. */
    const zeigeStand = () => schneider?.neu(f.einstellungen.map((e) => {
      const l = laeufe.find((x) => x.e === e), v = videos.get(e.id), art = e.uebergang.art === 'verschmelzen' ? { uebergang: { art: 'schnitt', bilder: 0 } } : {}
      return { ...e, ...art, look: undefined, ...(l ? { lauf: l.lauf, ordner: l.ordner, video: v ? basename(v.video) : 'clay.mp4' } : {}) }
    }))

    const merke = ({ e, lauf, ordner }, video) => videos.set(e.id, { video, ordner, lauf })
    const fassung = Object.entries(fassungen(await readFile(join(WURZEL, 'python/kette.py'), 'utf8'), PROFILE[verlangt(f.profil)]))
    const nummern = (gilt) => { const l = fassung.filter(([k]) => gilt(k)); return l.length ? { fassung: Object.fromEntries(l) } : {} }
    const mitProfil = ['--profil', PROFILE[verlangt(f.profil)]], profilFeld = verlangt(f.profil) === 'ltx23' ? {} : { profil: verlangt(f.profil) } // without the field means LTX-2.3 in the state records
    const merkeSchritt = (l, name, eingaben) => { if (eingaben.seed === l.lauf.szene.seed) (l.schritte ??= []).push([name, eingaben]); return [name, eingaben] }
    /** A job for video.py. Same kind: in the order of the film */
    const rechneVideo = (l, seed, name, eingaben, schalter, rang) => schritt(l.e, ...merkeSchritt(l, name, { lauf: l.lauf.kennung, seed, ...eingaben }), async (z) => {
      if (name === 'umwelt' || (name === 'video' && fassung.length === 1)) umweltNeu = true
      return ergebnis(await rechne('video.py', [l.ordner, '--seed', String(seed), ...schalter], `[${l.e.id}] ${name}`, RANG[rang] - laeufe.indexOf(l) / 1000, l.ordner, z), l.ordner, `[${l.e.id}] ${name}`)
    })
    /**
     * Video, follow-up pass and acceptance check for all at once. The background process orders by rank: with several stages first all through the environment, then all through the surface.
     * wurf 1: the same with another seed. Returns [{l, video, a}], whatever fails is in schief: one error does not stop the others.
     */
    const runde = async (liste, wurf, schief) => {
      const offen = { umwelt: new Set(liste), video: new Set(entwurf ? [] : liste) }
      const durch = (l, ...stufen) => { const weg = stufen.filter((s) => offen[s].delete(l)); if (offen.video.size && umweltNeu && !wurf && (fassung.length === 1 ? weg.length : weg.includes('umwelt') && !offen.umwelt.size)) zeigeStand() }
      const r = await Promise.allSettled(liste.map((l) => rechneEine(l, wurf, liste.length > 1, durch).finally(() => durch(l, 'umwelt', 'video'))))
      schief.push(...r.flatMap((x) => x.status === 'rejected' ? [x.reason] : []))
      if (schief.some((x) => x.angehalten)) wirf(schief)
      return r.flatMap((x) => x.status === 'fulfilled' ? [x.value] : [])
    }
    const rechneEine = async (l, wurf, mehrere, durch) => {
      const { e, lauf, ordner } = l, wo = `[${e.id}]`, seed = lauf.szene.seed + 1000 * wurf, stufen = parallel && mehrere && fassung.length > 1 // if the profile has several stages, all shots first go through the first one
      const zeige = (video) => { if (!wurf) merke(l, video); return video } // a second try only counts if it is better
      const hand = wurf || entwurf ? undefined : l.hand = await handgeaendert(ordner, staende.get(e.id), { seed, profil: f.profil }), gilt = hand && !hand.grund, hat = (x) => gilt && x.test(hand.name)
      let video
      if (hand) melde(gilt ? `${wo} edited by hand, kept: ${hand.name}` : 'NOTE ' + zaehltNicht(f, e, hand))
      else if (!wurf && !entwurf && ordner !== e.ordner) {
        const h = await handgeaendert(e.ordner, staende.get(e.id), { seed, profil: f.profil })
        if (h) melde(`NOTE ${wo} edited by hand, does not count here: ${h.name} (belongs to the run without natural motion). To use it anyway: "natuerlich": false`)
      }
      if (gilt) video = zeige(hand.datei)
      else if (stufen) {
        video = zeige(await rechneVideo(l, seed, 'umwelt', nummern((k) => k === 'umwelt'), [...(entwurf ? ['--entwurf'] : ['--bis', 'umwelt']), ...mitProfil], 'umwelt'))
        durch(l, 'umwelt')
        if (!entwurf) video = zeige(await rechneVideo(l, seed, 'video', { aus: await dateiHash(video), ...nummern((k) => k !== 'umwelt') }, mitProfil, 'video'))
      } else video = zeige(await rechneVideo(l, seed, 'video', { entwurf, ...profilFeld, ...nummern(() => true) }, [...(entwurf ? ['--entwurf'] : []), ...mitProfil], ohneLtx(f.profil) ? 'video' : 'umwelt'))
      durch(l, 'umwelt', 'video')
      const nach = async (was) => zeige(await schritt(e, ...merkeSchritt(l, was, { lauf: lauf.kennung, aus: await dateiHash(video), seed }), async (z) =>
        ergebnis(await rechne('nachher.py', [was, ordner, '--seed', String(seed), '--video', video], `${wo} ${was}`, RANG[was] - laeufe.indexOf(l) / 1000, ordner, z), ordner, `${wo} ${was}`)))
      // What was rolled anew after the face step needs it again, the double size stays
      if (gesicht && !hat(/-gesicht(-x2)?\.mp4$/) && Object.values(lauf.szene.objekte).some(mensch)) video = await nach('gesicht')
      if (gross && !hat(/-x2[-.]/)) video = await nach('gross')
      const a = abnahmeDa() ? await uhr(e.id, 'abnahme', () => nimmAb(ordner, video)).catch((x) => melde(`NOTE ${wo} ${x.message}`)) : undefined
      if (a) alsZeilen(a, wo + (wurf ? ' second take' : '')).forEach((z) => melde(z))
      return { l, video, a }
    }
    /** Does every step of the first try already have the same one with the second seed? Then the comparison costs nothing, and a finished film keeps its choice. */
    const gewuerfelt = (l) => {
      const alle = Object.entries(staende.get(l.e.id).schritte), gleich = (x) => JSON.stringify({ ...x, seed: 0, aus: 0 })
      return l.schritte.every(([name, x]) => alle.some(([k, w]) => k.startsWith(name + ':') && w.eingaben.seed === x.seed + 1000 && gleich(w.eingaben) === gleich(x) && existsSync(join(wurzel, w.datei))))
    }
    /** If a shot fails the acceptance check, there is on request ("neuwurf") exactly one second try, and the better one stays. It comes after all first ones: otherwise the models would keep switching. */
    const durchgang = async (liste) => {
      const schief = [], klage = [], gut = await runde(liste, 0, schief), durch = entwurf ? [] : gut.filter((x) => x.a && lohntNeu(x.a) && !(x.l.hand && !x.l.hand.grund)), neu = durch.filter((x) => f.neuwurf || gewuerfelt(x.l))
      for (const x of durch) if (!neu.includes(x)) melde(`NOTE [${x.l.e.id}] no second take, the acceptance check only reports. To reroll: "neuwurf": true on the film or another "seed" on this shot`)
      for (const { l } of neu) melde(`[${l.e.id}] a second take with another seed, the better one stays`)
      if (neu.length) for (const b of await runde(neu.map((x) => x.l), 1, klage)) if (b.a && note(b.a) < note(neu.find((x) => x.l === b.l).a)) merke(b.l, b.video)
      if (klage.some((x) => !(x instanceof SzenenFehler))) wirf(klage)
      for (const x of klage) melde(`NOTE the first take stays, the second failed: ${x.liste.slice(0, 3).join(' | ')}`)
      wirf(schief)
    }
    if (parallel) await durchgang(laeufe)
    else for (const l of laeufe) await durchgang([l])

    // The cut takes exactly these files. Redated so that "film schnitt" and verschmelzen also find them as the newest
    for (const e of f.einstellungen) {
      const v = videos.get(e.id), s = staende.get(e.id)
      if (!v) continue
      const jetzt = Date.now(), akte = v.video.replace(/\.mp4$/, '-abnahme.json')
      await utimes(v.video, new Date(jetzt), new Date(jetzt))
      if (existsSync(akte)) await utimes(akte, new Date(jetzt), new Date(jetzt + 5)) // otherwise the acceptance check measures everything anew next time
      Object.assign(s, { quelle: e.lauf.kennung, natuerlich: e.natuerlich, profil: verlangt(f.profil), lauf: relative(wurzel, v.ordner), video: basename(v.video), ...(entwurf ? {} : { hand: laeufe.find((l) => l.e === e)?.hand?.name ?? null }) })
      await schreibeStand(f, e, s)
      Object.assign(e, { lauf: v.lauf, ordner: v.ordner, video: basename(v.video) })
    }

    for (const [i, e] of f.einstellungen.entries()) {
      if (e.uebergang.art !== 'verschmelzen') continue
      const a = f.einstellungen[i - 1], wo = `[${e.id}] verschmelzen`, ziel = uebergangDatei(f, a, e)
      if (await eigenerUebergang(f, a, e)) { melde(`NOTE ${wo}: ${ziel} is not from "alles" and stays`); continue }
      const [va, vb] = await Promise.all([a, e].map((x) => x.video === undefined ? neuestes(x.ordner, f.profil) : erlaubt(f, x.video, 'video', [x.ordner])))
      if (!va || !vb || dirname(vb) !== await realpath(e.ordner)) throw new SzenenFehler([`${wo}: needs both videos, the second in its run folder`])
      const schnitt = raender(f, a, e)
      await schritt(e, 'verschmelzen', { a: await dateiHash(va), b: await dateiHash(vb), ...(schnitt.length ? { schnitt } : {}) }, async (z) => {
        const neu = ziel.replace(/\.mp4$/, '.neu.mp4') // an abort leaves no half transition behind
        await rechne('nachher.py', ['verschmelzen', a.ordner, e.ordner, neu, '--video', va, '--video-b', vb, ...schnitt, '--seed', String(e.lauf.szene.seed)], wo, RANG.verschmelzen, e.ordner, z)
        if (!existsSync(neu)) throw new SzenenFehler([`${wo}: ${neu} is missing`])
        await rename(neu, ziel)
        return ziel
      })
    }
    await gpu.gibFrei() // from here on only the CPU computes
    await schneider?.ende(true)
    const erg = await uhr(null, 'schnitt', () => schneideFilm(f, { datei: entwurf ? 'film-entwurf.mp4' : 'film.mp4' }))
    const { text, ...zahlen } = zeitbericht(zeiten, erg.plan.sekunden, (Date.now() - anfang) / 1000)
    await ersetze(join(f.ordner, 'zeiten.json'), JSON.stringify(zahlen, null, 1) + '\n')
    for (const z of text) melde('TIME ' + z)
    return erg
  } finally { await schneider?.ende() }
}
