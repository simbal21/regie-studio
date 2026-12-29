#!/usr/bin/env node
// MCP server over stdio, JSON-RPC line by line, no dependencies.
// Tools: anleitung, formen, ding, pruefe, rendere, lauf, aendern, looks, bereit, film.
import { readFile, writeFile, mkdir, readdir, lstat, realpath, stat, open, rm } from 'node:fs/promises'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawn, execFileSync, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { basename, join, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { ersetze, gibFrei, halter, lebt, waisenText, nimm as nimmSperre } from './film/sperre.js'
import * as dienst from './film/dienst.js'
import { einDurchgang, filmKosten, kostenText, verlangt } from './pruefung/kosten.js'
import { budgetText } from './pruefung/schnittpruefung.js'
import { filmKurz, WORT } from './pruefung/meldungen.js'
import { zeile } from './szene/szenen.js'
import { verbinde } from './bereit.js'

console.log = console.info = console.error // stdout belongs to the protocol alone
try { verbinde() } catch (e) { console.error('data folder: ' + e.message) }

const WURZEL = resolve(fileURLToPath(import.meta.url), '../..')
const ORDNER = resolve(process.env.REGIE_ORDNER || WURZEL) // szenen/ and ausgabe/ are here
const SPERRE = process.env.REGIE_SPERRE || join(WURZEL, 'ausgabe', 'video.lock') // one GPU, one video
const { version: VERSION } = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8'))
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/
const LAUF = /^[a-z0-9][a-z0-9-]{0,63}\/[0-9a-f]{10}$/

const ANLEITUNG = `regie: you direct in short JSON and build what matters yourself as free Three.js code. A local dresser fills the rest of the world, the engine films it as grey shapes with depth and outlines, a local video model paints the footage from that and from your texts.
You decide who, where, when, what for. One line of intent ("fuellung") gives houses or rooms, props, passers-by, traffic, wind, light. Spend your words where the camera looks: people, what they hold, hit or look at. A thing no ready shape matches, or one that has to do something, write as code: tool "ding", guide "code".

Before the first film read the guide once: tool "anleitung" (short, with an example to start from; also ${join(WURZEL, 'skills/regie/SKILL.md')}).

Think before you build, five sentences: what happens and why, what everybody present wants and does, what each cause sets moving and when, what we see first and last, where the camera stands and why.

Flow, also for a single shot: tool "film" with "pruefe" and your "film" until "0 errors", mend with "aenderung" (merge patch, lists are replaced whole) -> watch it move: "rendere", then "lauf" with "zeiten" every half second, six at a time, all of every shot, and rebuild what looks dead -> "brett" (storyboard for the human, before any video) -> "alles" (the whole film, minutes, in the background) -> "stand". Something missing on this machine: "bereit".
Afterwards without computing the film again: "aendern" (one object, a stretch of time, faces), "film" "schnitt" (order, length, sound, lettering, look).
Single scenes: "pruefe" -> "rendere" entwurf or video -> "lauf".

Smallest film:
{"name":"rain","welt":{"fuellung":"narrow old town lane after rain, evening"},"szenen":{"lane":{"sekunden":4,"objekte":{"girl":{"form":"person.woman","text":"the girl!","besetzung":"slim woman, 24, short black hair, yellow raincoat, blue jeans, white sneakers","weg":"0 0.5 -9 run durch | 4 -0.4 9 durch"}}}},"einstellungen":["2 vorweg girl halbtotal>halbnah 35mm hand 0.4","4 verfolgen girl halbtotal 35mm hand 0.3"]}

Rules: meters, seconds, degrees; y up, floor 0, "blick" 0 faces -z. Field names are German, texts English. Numbers decide place, time, motion and camera; text says how a thing that is there LOOKS, colour included, because the model never sees your colours. What has no shape is painted somewhere at random: give it a shape or leave it out. Only smoke, dust, fire, spray get no body: an effect with region, time and text (guide "effects"). No camera words, no ids, no lettering in texts. Every shot: "at first ..., then ...". Real action fills a quarter of the picture with motion; slow and careful looks fake.`

class Meldung extends Error {}
const nein = (text) => { throw new Meldung(text) }
const text = (t) => ({ type: 'text', text: t })
/** Keep image responses small: longest side at most 1024, as JPEG. */
const bild = async (pfad) => {
  try {
    const jpg = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', pfad, '-vf', "scale='min(1024,iw)':'min(1024,ih)':force_original_aspect_ratio=decrease", '-frames:v', '1', '-q:v', '4', '-f', 'mjpeg', '-'], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] })
    return { type: 'image', mimeType: 'image/jpeg', data: jpg.toString('base64') }
  } catch { return { type: 'image', mimeType: 'image/png', data: (await readFile(pfad)).toString('base64') } }
}
const istObjekt = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const lies = async (pfad) => { try { return JSON.parse(await readFile(pfad, 'utf8')) } catch { return null } }

let kern
const engine = async () => (kern ??= await Promise.all([import('./engine/lauf.js'), import('./film/film.js')]).then(([a, b]) => ({ ...a, ...b })).catch((e) => nein('engine does not load (run "npm install" once in ' + WURZEL + '?): ' + e.message)))

/** Folder under ORDNER, created and without a link to the outside. */
async function innen(...teile) {
  await mkdir(ORDNER, { recursive: true })
  let p = await realpath(ORDNER)
  for (const t of teile) {
    p = join(p, t)
    await mkdir(p).catch((e) => { if (e.code !== 'EEXIST') throw e })
    if ((await lstat(p)).isSymbolicLink()) nein(`${p} is a link, that is not allowed`)
  }
  return p
}
/** The scene or film: <name>.js if it exists as a program, otherwise <name>.json. */
async function szenenPfad(name, ordner = ['szenen'], arten = ['.js', '.json']) {
  const o = await innen(...ordner); let p
  for (const art of arten) {
    p = join(o, name + art); const s = await lstat(p).catch(() => null)
    if (s && !s.isFile()) nein(`${ordner.join('/')}/${name}${art} is not a regular file`)
    if (s) break
  }
  return p
}
const legeWeg = async (alt, ablage, art) => writeFile(join(await innen('ausgabe', ablage, 'vorher'), createHash('sha256').update(alt).digest('hex').slice(0, 10) + art), alt)
/** Writes code: whole or as exact replacements. The old version stays in ausgabe/<ablage>/vorher. */
async function speichereCode(pfad, wo, ablage, code, ersetzungen) {
  const alt = await readFile(pfad, 'utf8').catch(() => null)
  if (ersetzungen && alt === null) nein(`${wo} does not exist yet, send it whole first`)
  let neu = code ?? alt
  for (const { alt: a, neu: n } of ersetzungen ?? []) {
    if (typeof a !== 'string' || typeof n !== 'string' || !a) nein('ersetze: list of {"alt": "…", "neu": "…"}')
    const mal = neu.split(a).length - 1
    if (mal !== 1) nein(`ersetze: "${a.slice(0, 80)}" ${mal ? 'occurs ' + mal + ' times in' : 'not found in'} ${wo}, exactly once needed`)
    neu = neu.replace(a, () => n)
  }
  if (neu === null || neu === alt) return
  if (alt !== null) await legeWeg(alt, ablage, '.js')
  await ersetze(pfad, neu)
}
/** Save a scene or film: as data, as a change to it or as a program. Only one of the two files stays valid. */
async function speichereSzene(datei, name, ablage, ganz, aenderung, programm) {
  if (!programm?.trim()) programm = undefined // models like to send empty fields along
  if (programm !== undefined && (ganz || aenderung)) nein('Either "programm" or data, not both')
  const da = await szenenPfad(datei)
  if (aenderung && da.endsWith('.js')) nein(`szenen/${datei}.js is a program: send "programm" again in full or edit the file`)
  if (programm === undefined && !ganz) return speichere(da, `szenen/${datei}.json`, name, ablage, undefined, aenderung)
  const art = ganz ? '.json' : '.js', pfad = await szenenPfad(datei, ['szenen'], [art])
  if (ganz) await speichere(pfad, `szenen/${datei}.json`, name, ablage, ganz); else await speichereCode(pfad, `szenen/${datei}.js`, ablage, programm)
  if (da !== pfad && existsSync(da)) { // Switching between data and program: the old one goes only once the new one can be read
    const e = await engine(), film = datei !== name
    await (film ? e.oeffneFilm(pfad, { wurzel: await innen() }).then((f) => f.name) : e.oeffne(pfad).then((s) => s.szene.name)).then((n) => { if (n !== name) throw new Error(`name in the file ("${String(n).slice(0, 80)}") and in the call ("${name}") must be the same`) })
      .catch(async (e) => { await rm(pfad, { force: true }); nein(`${e.message}\nNot saved, szenen/${basename(da)} stays in effect`) })
    await legeWeg(await readFile(da, 'utf8'), ablage, da.endsWith('.js') ? '.js' : '.json'); await rm(da)
  }
}
const deute = (alt, wo) => { try { return JSON.parse(alt) } catch { nein(`${wo} is not valid JSON, please send it again in full`) } }
/** Saves `ganz` or the change to what exists. The old version stays in ausgabe/<ablage>/vorher. */
async function speichere(pfad, wo, name, ablage, ganz, aenderung) {
  if (!ganz && !aenderung) return
  const alt = await readFile(pfad, 'utf8').catch(() => null)
  if (aenderung && alt === null) nein(`${wo} does not exist yet, send it whole first`)
  const neu = aenderung ? mische(deute(alt, wo), aenderung) : ganz
  if (neu.name !== undefined && neu.name !== name) nein(`name in the file ("${String(neu.name).slice(0, 80)}") and in the call ("${name}") must be the same`)
  const inhalt = JSON.stringify({ name, ...neu }, null, 1) + '\n'
  if (inhalt.length > 1_000_000) nein('file is larger than 1 MB')
  if (alt !== null && alt !== inhalt) await writeFile(join(await innen('ausgabe', ablage, 'vorher'), createHash('sha256').update(alt).digest('hex').slice(0, 10) + '.json'), alt)
  await ersetze(pfad, inhalt)
}

/** JSON merge patch: objects merge, arrays replace, null deletes. */
function mische(alt, neu, tiefe = 0) {
  if (tiefe > 20) nein('aenderung: nested too deeply')
  if (!istObjekt(neu)) return neu
  const aus = istObjekt(alt) ? { ...alt } : {}
  for (const [k, w] of Object.entries(neu)) {
    if (['__proto__', 'constructor', 'prototype'].includes(k)) nein(`aenderung: key "${k}" not allowed`)
    if (w === null) delete aus[k]
    else aus[k] = mische(Object.hasOwn(aus, k) ? aus[k] : undefined, w, tiefe + 1)
  }
  return aus
}

const bericht = (b) => [
  ...(b.hinweise ?? []).map((h) => 'NOTE ' + h),
  ...b.befunde.map((x) => `${WORT[x.stufe]} ${x.art} [${x.wo}] ${x.text}`),
  ...Object.entries(b.bewegung ?? {}).map(([id, m]) => `MOTION [${id}] ` + Object.entries(m).map(([k, v]) => k + '=' + v).join(' ')),
  ...(b.fahrplan ?? []),
  ...(b.budget ? [budgetText(b.budget, b.budget.rhythmus)] : []),
  ...(b.kosten ? [kostenText(b.kosten)] : []),
  `${fehlerZahl(b)} errors, ${b.befunde.filter((x) => x.stufe === 'warnung').length} warnings`
].join('\n')
const fehlerZahl = (b) => b.befunde.filter((x) => x.stufe === 'fehler').length

async function oeffne(name) {
  const e = await engine(), pfad = await szenenPfad(name)
  if (!existsSync(pfad)) nein(`szenen/${name}.json does not exist, call pruefe with "szene" first`)
  const s = await e.oeffne(pfad)
  if (s.szene.name !== name) nein(`szenen/${basename(pfad)} has name "${s.szene.name}", both must be the same`)
  return { e, s, id: `${name}/${s.kennung}`, ordner: await innen('ausgabe', name, s.kennung) }
}

// ---------- Video in the background ----------

const LEERLAUF = 120 // seconds a background process stays loaded without a job: the next change then starts at once

/** Is this run folder computing or waiting right now? Then nobody may rewrite it. */
const rechnet = async (ordner) => (await halter(SPERRE))?.ordner === ordner || (await dienst.lebender(SPERRE) !== null && (await dienst.auftraege(SPERRE)).some((a) => a.ordner === ordner))

/**
 * Holds the lock while `tu` runs. After that it belongs to the video process, on an error it is released.
 * einreihen: if a background process is already running, the job goes into its queue without a lock.
 */
async function mitSperre(ordner, tu, { einreihen = false } = {}) {
  await mkdir(resolve(SPERRE, '..'), { recursive: true })
  if (einreihen && dienst.gewollt() && await dienst.lebender(SPERRE)) {
    if (await rechnet(ordner)) nein('this run is already being computed, wait with "lauf"')
    return tu()
  }
  const nehme = () => nimmSperre(SPERRE, { ordner }), meine = await nehme() ?? (await dienst.raeume(SPERRE) ? await nehme() : null)
  if (!meine) { const a = await halter(SPERRE); if (a?.waise) nein(waisenText(a)); nein(`a video is already running (${a?.lauf ?? a?.ordner ?? 'another server'}). Only one at a time, status via "lauf".`) }
  try { return await tu() } catch (f) { await gibFrei(SPERRE, meine); throw f }
}

function videoProgramm() {
  const programm = process.env.REGIE_VIDEO_PYTHON || join(WURZEL, '.venv-video/bin/python')
  if (!existsSync(programm)) nein('video stage not set up: ' + programm + ' missing (werkzeuge/umgebungen.sh, werkzeuge/modelle-laden.sh)')
  return programm
}
/** The main switch, checked before rendering or starting a process. */
async function modelleAn() {
  if ((await engine()).modelleAus()) nein('the models are switched off (modelle/.aus or REGIE_MODELLE=aus), nothing was started. Switching them on is up to the user')
}
/** ordner: where the result goes. It must be among the arguments, the process is recognised by it. */
async function starte(skript, argumente, id, ordner, rang = dienst.RANG.video) {
  if (dienst.gewollt()) return reiheEin(skript, argumente, id, ordner, rang)
  const start = Date.now(), log = await open(join(ordner, 'video.log'), 'w')
  let kind
  try {
    kind = spawn(videoProgramm(), [join(WURZEL, 'python', skript), ...argumente], { cwd: WURZEL, detached: true, stdio: ['ignore', log.fd, log.fd] })
    await new Promise((ja, fehl) => { kind.once('spawn', ja); kind.once('error', fehl) })
    kind.on('exit', (code, signal) => {
      try {
        const grund = dienst.speicherVoll(code, signal, readFileSync(join(ordner, 'video.log'), 'utf8').split(/[\r\n]+/).filter((z) => z.trim()))
        writeFileSync(join(ordner, 'mcp-ende.json'), JSON.stringify({ start, code, signal, ...(grund ? { angehalten: true, grund } : {}) }))
      } catch {}
    })
    const akte = JSON.stringify({ pid: kind.pid, merkmal: ordner, ordner, lauf: id, start })
    await ersetze(join(ordner, 'mcp-video.json'), akte)
    await ersetze(SPERRE, akte)
    kind.unref()
  } catch (e) {
    if (kind?.pid) try { process.kill(-kind.pid, 'SIGKILL') } catch {} // never a video that nobody knows about
    throw e
  } finally { await log.close() }
}

/** Job for the background process. If none is running it is started and gets the lock. */
async function reiheEin(skript, argumente, id, ordner, rang) {
  const start = Date.now()
  let meine
  await Promise.all(['mcp-ende.json', 'video.log'].map((n) => rm(join(ordner, n), { force: true })))
  const auftrag = await dienst.reiheEin(SPERRE, { modell: 'video', skript, argumente, rang, ordner, lauf: id, start, log: join(ordner, 'video.log'), ergebnis: join(ordner, 'mcp-ende.json') })
  try {
    await ersetze(join(ordner, 'mcp-video.json'), JSON.stringify({ auftrag, ordner, lauf: id, start }))
    // If the background process has just ended, we still lack the lock
    for (let i = 0; ; i++) {
      if (await dienst.lebender(SPERRE)) return
      const h = await halter(SPERRE)
      if (h?.pid === process.pid || (meine = await nimmSperre(SPERRE, { ordner }))) break
      if (i > 50) nein(`a video is already running (${h?.lauf ?? h?.ordner ?? 'another server'}). Call again later`)
      await new Promise((ja) => setTimeout(ja, 100))
    }
    const kind = await dienst.starteDienst(SPERRE, { leerlauf: LEERLAUF })
    await ersetze(SPERRE, JSON.stringify({ pid: kind.pid, merkmal: dienst.schlange(SPERRE), ordner: dienst.schlange(SPERRE), lauf: 'background process' }))
  } catch (e) { await dienst.ziehZurueck(SPERRE, auftrag); if (meine) await gibFrei(SPERRE, meine); throw e }
}
const mitSeed = (seed) => seed === undefined ? [] : ['--seed', String(seed)]

/**
 * Renders the engine side and starts the video if the scene is free of errors.
 * film: the film, if it is one of its shots.
 */
async function video(e, s, id, ordner, stufe, seed, film) {
  const entwurf = stufe === 'entwurf'
  if (entwurf && e.ohneLtx(film?.profil)) nein(`the profile "${film.profil}" computes in one stage, only "video" works`)
  if ((entwurf || einDurchgang(film?.profil)) && s.szene.groesse.some((x) => x % 128)) nein(`LTX first computes at half size, so groesse must be divisible by 128, it is ${s.szene.groesse.join(' x ')}. The default is 768 x 512`)
  await modelleAn()
  return mitSperre(ordner, async () => {
    let b = await e.rendere(s, ordner, { farbvideo: !einDurchgang(film?.profil) || existsSync(join(ordner, 'rohfarbe.mp4')) }) // if one is there, a running slot may need it right now
    if (film) b = e.mildere(s.szene, b) // in a film, something invisible without "muss" is not an error
    if (fehlerZahl(b)) nein(bericht(b) + '\nNo video: fix all errors first.')
    await starte('video.py', [ordner, ...mitSeed(seed), ...(entwurf ? ['--entwurf'] : []), '--profil', e.PROFILE[verlangt(film?.profil)]], id, ordner, entwurf ? dienst.RANG.vorschau : undefined)
    return `${bericht(b)}\n${entwurf ? 'draft' : 'video'} started, run ${id}. Takes minutes, check with "lauf".`
  }, { einreihen: true })
}

/** "film alles" as its own process: it outlives the server and holds the lock while it runs. */
async function alles(f, pfad, schalter) {
  videoProgramm()
  const aus = (await engine()).modelleAus()
  return mitSperre(f.ordner, async () => {
    const start = Date.now(), log = await open(join(f.ordner, 'alles.log'), 'w')
    let kind
    try {
      const argumente = [join(WURZEL, 'src/cli.js'), 'film', 'alles', pfad, ...Object.keys(schalter).filter((k) => schalter[k]).map((k) => '--' + k)]
      kind = spawn(process.execPath, argumente, { cwd: WURZEL, detached: true, stdio: ['ignore', log.fd, log.fd], env: { ...process.env, REGIE_ORDNER: ORDNER, REGIE_SPERRE_GEHALTEN: '1' } })
      await new Promise((ja, fehl) => { kind.once('spawn', ja); kind.once('error', fehl) })
      const akte = JSON.stringify({ pid: kind.pid, merkmal: pfad, ordner: f.ordner, lauf: 'film ' + f.name, start })
      await ersetze(join(f.ordner, 'mcp-alles.json'), akte)
      await ersetze(SPERRE, akte)
      kind.unref()
    } catch (e) {
      if (kind?.pid) try { process.kill(-kind.pid, 'SIGKILL') } catch {}
      throw e
    } finally { await log.close() }
    return `alles started for film ${f.name}. Takes minutes per shot, check with film was "stand".${aus ? ' The models are switched off (modelle/.aus or REGIE_MODELLE=aus): if a video is still missing, the run will stop again right away.' : ''}`
  })
}

async function allesStand(ordner) {
  const a = await lies(join(ordner, 'mcp-alles.json'))
  if (!a) return '"alles" has not been started here yet'
  const laeuft = lebt(a) // ask before reading the log, otherwise a run that is just finishing counts as aborted
  const log = (await readFile(join(ordner, 'alles.log'), 'utf8').catch(() => '')).trim()
  const rest = laeuft ? null : await halter(SPERRE)
  const status = rest?.waise && rest.lauf === a.lauf ? 'interrupted. ' + waisenText(rest) : laeuft ? `running for ${Math.round((Date.now() - a.start) / 1000)} s` : /^DONE /m.test(log) ? 'done' : `interrupted ("alles" again resumes)`
  const bisher = join(ordner, 'film-stand.mp4'), reihe = await dienst.standText(SPERRE)
  return `alles: ${status}\nfolder: ${ordner}\n${existsSync(bisher) ? `film so far: ${bisher}\n` : ''}${reihe && reihe + '\n'}${log.split('\n').slice(-25).join('\n').slice(-3000)}`
}

/** What became of the last video start of this run. */
async function videoStand(ordner) {
  const a = await lies(join(ordner, 'mcp-video.json'))
  if (!a) return { status: 'no video started' }
  if (lebt(a)) return { status: 'running', sekunden: Math.round((Date.now() - a.start) / 1000) }
  const reihe = a.auftrag && await dienst.lebender(SPERRE) ? await dienst.auftraege(SPERRE) : [], platz = reihe.findIndex((x) => x.id === a.auftrag)
  if (platz >= 0) return reihe[platz].seit ? { status: 'running', sekunden: Math.round((Date.now() - reihe[platz].seit) / 1000) } : { status: `waiting, ${platz} ahead` }
  for (const n of (await readdir(ordner)).filter((n) => /^video-.*\.json$/.test(n))) {
    if ((await stat(join(ordner, n))).mtimeMs < a.start - 50) continue
    const k = await lies(join(ordner, n))
    if (typeof k?.video === 'string' && /^[\w.-]+\.mp4$/.test(k.video) && existsSync(join(ordner, k.video))) return { status: 'done', video: join(ordner, k.video), akte: k }
  }
  const ende = await lies(join(ordner, 'mcp-ende.json'))
  if (ende?.start === a.start && ende.angehalten) return { status: `stopped${ende.grund ? ': ' + ende.grund.replace(/\.$/, '') : ''}. Finished work stays, the same call resumes` }
  const log = (await readFile(join(ordner, 'video.log'), 'utf8').catch(() => '')).trim().split(/[\r\n]+/).slice(-12).join('\n').slice(-1500)
  return { status: 'failed', code: ende?.start === a.start ? (ende.code ?? ende.signal) : null, log: ende?.start === a.start && ende.zeilen?.length ? ende.zeilen.slice(-12).join('\n').slice(-1500) : log }
}

/** Six frames (or the requested times) of a video as one grid. */
async function raster(video, ziel, fps, bilder, zeiten) {
  const nummern = [...new Set((zeiten ?? Array.from({ length: 6 }, (_, i) => (bilder - 1) / fps * i / 5)).map((t) => Math.min(bilder - 1, Math.round(t * fps))))].sort((a, b) => a - b)
  const spalten = Math.min(3, nummern.length)
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-vf', `select='${nummern.map((n) => `eq(n,${n})`).join('+')}',scale=384:-2,tile=${spalten}x${Math.ceil(nummern.length / spalten)}`, '-frames:v', '1', ziel], { stdio: ['ignore', 'ignore', 'pipe'] })
  return nummern.map((n) => +(n / fps).toFixed(2))
}

// ---------- Tools ----------

const seedFeld = { type: 'integer', minimum: 0, maximum: 2147483647 }
const laufFeld = { type: 'string', pattern: LAUF.source }
/** Which fields belong to which change: [required, allowed]. Behind them are the commands of python/nachher.py. */
const AENDERN = { aendern: [['neu'], ['seed']], objekt: [['objekte'], ['seed']], zeit: [['von', 'bis'], ['seed']], gesicht: [[], ['objekte', 'seed']], gross: [[], ['objekte', 'seed']], licht: [[], []] }
async function fertigerLauf(id) {
  const [name, kennung] = id.split('/')
  if (!existsSync(join(ORDNER, 'ausgabe', name, kennung))) nein(`run ${id} does not exist`)
  const ordner = await innen('ausgabe', name, kennung), auftrag = await lies(join(ordner, 'auftrag.json'))
  if (!Array.isArray(auftrag?.objekte)) nein(`run ${id} is not rendered, use rendere with stufe "vorschau" first`)
  return { ordner, auftrag }
}
/** Guides by name, also for an LLM without file access: SKILL.md, references/*.md, small examples. */
const SEITEN = new Map([['skill', 'skills/regie/SKILL.md'], ['beispiele', 'szenen/beispiele/README.md'], ['film-kurier', 'szenen/film-kurier.json'],
  ...[['skills/regie/references', '.md'], ['szenen/beispiele', '.json'], ['szenen/beispiele', '.js'], ['szenen/beispiele/dinge', '.js']].flatMap(([o, art]) => readdirSync(join(WURZEL, o)).filter((n) => n.endsWith(art)).sort().map((n) => [n.slice(0, -art.length), `${o}/${n}`]))].filter(([, p]) => existsSync(join(WURZEL, p))))
const LANG = 20000 // characters, above that only the head comes without "teil"

/** Section under the first matching heading: exact, otherwise as part of the word. */
function abschnitt(inhalt, teil) {
  const zeilen = inhalt.split('\n'), koepfe = []
  let zaun = false
  zeilen.forEach((z, i) => { if (z.startsWith('```')) zaun = !zaun; const m = !zaun && /^(#{1,4}) (.+)/.exec(z); if (m) koepfe.push({ i, tief: m[1].length, name: m[2].replace(/^\d+\. /, '') }) })
  const such = teil?.toLowerCase(), k = such && (koepfe.find((k) => k.name.toLowerCase() === such) ?? koepfe.find((k) => k.name.toLowerCase().includes(such)))
  return { namen: koepfe.slice(1).map((k) => k.name), text: k && zeilen.slice(k.i, koepfe.find((x) => x.i > k.i && x.tief <= k.tief)?.i).join('\n').trim() }
}
/** A film as example: the world or one shot, without "teil" only what each shot is about. */
function ausFilm(inhalt, teil) {
  const f = JSON.parse(inhalt), e = (f.einstellungen ?? []).map((x, i) => typeof x === 'string' ? zeile(x, i) : { id: 's' + (i + 1), ...x }), alle = new Map([['welt', f.welt], ...Object.entries(f.szenen ?? {}), ...e.map((x) => [x.id, x])].filter(([, x]) => x))
  return { namen: [...alle.keys()], text: alle.has(teil) && JSON.stringify(alle.get(teil)), kopf: e.map((x) => `${x.id}${x.sekunden ? `, ${x.sekunden} s` : ''}: ${x.absicht ?? ''}`).join('\n') }
}
const nameFeld = { type: 'string', pattern: NAME.source, description: 'Scene name, file szenen/<name>.json' }
/** title and readOnly become the MCP annotations. Tools without readOnly write files, but destroy nothing: old versions are kept, results are added. */
const WERKZEUGE = {
  anleitung: {
    title: 'Read guides', readOnly: true,
    description: 'Guides by name. Without "name": the main guide and all names. "teil": one section by heading, e.g. "places" + "alley".',
    felder: { name: { type: 'string', maxLength: 40 }, teil: { type: 'string', maxLength: 60 } },
    async tu({ name, teil }) {
      if (name === undefined && teil !== undefined) nein('"teil" needs "name"')
      const da = [...SEITEN.keys()].join(', '), pfad = SEITEN.get((name ?? 'skill').toLowerCase().replace(/^references\/|\.(md|json)$/g, ''))
      if (!pfad) nein(`guide "${name}" does not exist (available: ${da})`)
      const inhalt = await readFile(join(WURZEL, pfad), 'utf8'), a = pfad.endsWith('.js') ? { namen: [] } : pfad.endsWith('.md') ? abschnitt(inhalt, teil) : ausFilm(inhalt, teil)
      if (teil !== undefined) return [text(a.text || nein(`section "${teil}" does not exist in "${name}" (available: ${a.namen.join(', ') || 'none'})`))]
      if (name === undefined) return [text(`${inhalt}\nTool "anleitung", names: ${da}`)]
      const ende = inhalt.indexOf('\n### ')
      if (inhalt.length <= LANG || (!a.kopf && ende < 0)) return [text(inhalt)]
      return [text(`${a.kopf ?? inhalt.slice(0, ende)}\n\nCut here. Sections with "teil": ${a.namen.join(', ')}`)]
    }
  },
  formen: {
    title: 'List shapes', readOnly: true,
    description: 'Shape names for "form". With "suche" (e.g. "person", "tree") also width × height × depth in meters. "bild": picture of up to 40 matches.',
    felder: { suche: { type: 'string', maxLength: 40 }, bild: { type: 'boolean' } },
    async tu({ suche = '', bild: mitBild }) {
      const e = await engine(), da = e.formenListe(suche)
      return [text(da || `no shape contains "${suche}". Calling without "suche" shows all.`), ...(da && mitBild ? [{ type: 'image', data: (await e.formenBild(suche)).toString('base64'), mimeType: 'image/png' }] : [])]
    }
  },
  ding: {
    title: 'Build own 3D thing',
    description: 'Your own 3D thing as Three.js code, used as "form": "code.<name>". "code" saves szenen/dinge/<name>.js, "ersetze" edits it, neither re-checks. Builds, tests the motion, answers with sizes, parts, faults with line, and six views plus the motion over time. Guide first: "code".',
    felder: { name: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,31}$' }, code: { type: 'string', maxLength: 120000 }, ersetze: { type: 'array', items: { type: 'object' }, minItems: 1, maxItems: 40 }, werte: { type: 'object' }, sekunden: { type: 'number', minimum: 0.5, maximum: 20 } },
    pflicht: ['name'],
    async tu({ name, code, ersetze: ersetzungen, werte, sekunden }) {
      if (code && ersetzungen) nein('Either "code" or "ersetze", not both')
      const e = await engine(), pfad = await szenenPfad(name, ['szenen', 'dinge'], ['.js']), ziel = join(await innen('ausgabe', 'dinge'), name + '.png')
      if (code || ersetzungen) await speichereCode(pfad, `dinge/${name}.js`, 'dinge', code, ersetzungen)
      const b = await e.dingAnsicht(pfad, { sekunden, werte })
      await ersetze(ziel, b.png) // replaces it instead of writing through a link
      return [text((await import('./pruefung/meldungen.js')).dingZeilen(b).join('\n')), await bild(ziel)]
    }
  },
  pruefe: {
    title: 'Save and check scene',
    description: 'Save and check a scene: findings in numbers, no model. "szene" creates/replaces, "programm": the same as JS, "aenderung" edits (JSON merge patch: objects merge, arrays replace, null deletes), only "name" re-checks. "bild": overview (once, at 0 errors). "kamera": camera keys, one every n s.',
    felder: { name: nameFeld, szene: { type: 'object' }, aenderung: { type: 'object' }, programm: { type: 'string', maxLength: 120000 }, bild: { type: 'boolean' }, kamera: { type: 'number', minimum: 0, maximum: 20 } },
    pflicht: ['name'],
    async tu({ name, szene, aenderung, programm, bild: mitBild, kamera }) {
      if (szene && aenderung) nein('Either "szene" or "aenderung", not both')
      await speichereSzene(name, name, name, szene, aenderung, programm)
      const { e, s, id, ordner } = await oeffne(name), aktiv = await rechnet(ordner)
      const b = await e.mitBuehne(s, async (seite, bau) => {
        const p = await e.pruefe(s, seite, bau)
        if (mitBild && !aktiv) await ersetze(join(ordner, 'bogen.png'), Buffer.from(await seite.evaluate((z) => window.regie.bogen(z), Array.from({ length: 6 }, (_, i) => s.szene.dauer * i / 5)), 'base64'))
        return p
      })
      return [text([...s.hinweise.map((h) => 'NOTE ' + h), bericht(b), ...(kamera === undefined ? [] : ['CAMERA ' + (await import('./szene/fahrten.js')).alsText(s.szene.kamera, kamera)]), 'run ' + id].join('\n')), ...(mitBild && existsSync(join(ordner, 'bogen.png')) ? [await bild(join(ordner, 'bogen.png'))] : [])]
    }
  },
  rendere: {
    title: 'Render scene',
    description: 'Render a checked scene. "vorschau": engine film, depth, masks. In the background, refused while there are errors: "entwurf" (half size, first part of the same pass; groesse divisible by 128), "video" (one LTX pass). Poll with "lauf".',
    felder: { name: nameFeld, stufe: { type: 'string', enum: ['vorschau', 'entwurf', 'video'] }, seed: seedFeld },
    pflicht: ['name', 'stufe'],
    async tu({ name, stufe, seed }) {
      const { e, s, id, ordner } = await oeffne(name)
      if (stufe === 'vorschau') {
        if (await rechnet(ordner)) nein('the video is being computed for this run, wait with "lauf"')
        return [text(bericht(await e.rendere(s, ordner)) + '\nrun ' + id)]
      }
      return [text(await video(e, s, id, ordner, stufe, seed))]
    }
  },
  lauf: {
    title: 'Run status',
    description: 'Status of a run ("name/hash") and one image: video frames or clay. "zeiten": seconds to show.',
    felder: { id: laufFeld, zeiten: { type: 'array', items: { type: 'number', minimum: 0, maximum: 3600 }, minItems: 1, maxItems: 6 } },
    pflicht: ['id'],
    async tu({ id, zeiten }) {
      const [name, kennung] = id.split('/')
      if (!existsSync(join(ORDNER, 'ausgabe', name, kennung))) nein(`run ${id} does not exist`)
      const ordner = await innen('ausgabe', name, kennung), v = await videoStand(ordner), b = await lies(join(ordner, 'bericht.json'))
      const zeilen = [`run ${id}`, 'video: ' + v.status + (v.sekunden !== undefined ? ` for ${v.sekunden} s` : ''), 'folder: ' + ordner]
      if (b?.befunde) zeilen.push(bericht(b))
      if (v.status === 'done') zeilen.push('file: ' + v.video, `computed: ${v.akte.sekunden_gesamt ?? '?'} s`, ...(await readFile(join(ordner, 'video.log'), 'utf8').catch(() => '')).split(/[\r\n]+/).filter((z) => /^(Changed:|NOTE )/.test(z)))
      if (v.status === 'failed') zeilen.push('end: ' + (v.code ?? 'unknown'), v.log || '(video.log is empty)')
      const quelle = v.status === 'done' ? v.video : join(ordner, 'clay.mp4'), inhalt = []
      let png = join(ordner, 'bogen.png')
      if (v.status === 'done' || zeiten) {
        if (!b || !existsSync(quelle)) zeilen.push('No frames: run rendere first')
        else try {
          png = join(ordner, 'bogen-lauf.png')
          zeilen.push((v.status === 'done' ? 'frames from the video at s: ' : 'frames from the clay scene at s: ') + (await raster(quelle, png, b.fps, b.bilder, zeiten)).join(' '))
        } catch (f) { zeilen.push('frames failed: ' + String(f.stderr || f.message).slice(0, 300)); png = join(ordner, 'bogen.png') }
      }
      if (existsSync(png)) inhalt.push(await bild(png))
      return [text(zeilen.join('\n')), ...inhalt]
    }
  },
  aendern: {
    title: 'Partly recompute video',
    description: 'Partly recompute a finished video, other pixels stay. Poll with "lauf". "was": "aendern" (scene edited: "lauf" = old run, "neu" = run after rendere vorschau), "objekt" (re-roll one), "zeit" (re-roll "von".."bis"), "gesicht" (sharper faces), "gross" (upscale), "licht" (light pass again, old runs only).',
    felder: { was: { type: 'string', enum: Object.keys(AENDERN) }, lauf: laufFeld, neu: laufFeld, objekte: { type: 'array', items: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,31}$' }, minItems: 1, maxItems: 20 }, von: { type: 'number', minimum: 0, maximum: 20 }, bis: { type: 'number', minimum: 0, maximum: 20 }, seed: seedFeld, video: { type: 'string', pattern: '^video-[\\w-][\\w.-]{0,150}\\.mp4$' } },
    pflicht: ['was', 'lauf'],
    async tu({ was, lauf, video: datei, ...rest }) {
      const [noetig, erlaubt] = AENDERN[was]
      for (const k of noetig) if (rest[k] === undefined) nein(`"${was}" needs "${k}"`)
      for (const k of Object.keys(rest)) if (![...noetig, ...erlaubt].includes(k)) nein(`"${k}" does not apply to "${was}"`)
      const { ordner, auftrag } = await fertigerLauf(lauf), { neu, objekte = [], von, bis, seed } = rest
      if (datei ? !existsSync(join(ordner, datei)) : !(await readdir(ordner)).some((n) => /^video-.*\.mp4$/.test(n))) nein(`${datei ? `"${datei}" does not exist in ${lauf}` : `no video yet in ${lauf}, use rendere with stufe "video" first`}`)
      const ids = auftrag.objekte.map((o) => o.id)
      for (const o of objekte) if (!ids.includes(o)) nein(`object "${o}" does not exist in ${lauf} (available: ${ids.join(', ')})`)
      if (was === 'objekt' && objekte.length !== 1) nein('"objekt" computes exactly one object')
      if (was === 'zeit' && !(von < bis && bis <= (auftrag.bilder - 1) / auftrag.fps + 1e-6)) nein(`"von" must be before "bis", both in 0 to ${((auftrag.bilder - 1) / auftrag.fps).toFixed(2)} s`)
      if (was === 'gesicht' && !objekte.length && !auftrag.objekte.some((o) => o.person)) nein('no person in the run, name "objekte"')
      if (was === 'licht' && (!auftrag.licht || auftrag.fahrplan)) nein(auftrag.licht ? 'the engine light pass no longer exists for this run: a model paints the light of the effects' : 'this run has no light effect')
      if (was !== 'licht') {
        const e = await engine(), quelle = datei ? join(ordner, datei) : await e.neuestes(ordner, '*'), profil = e.profilVon((await lies(quelle.replace(/\.mp4$/, '.json')))?.profil)
        if (e.ohneLtx(profil)) nein(`this video was made in the profile "${profil}" without LTX, "${was}" needs LTX. Change the shot and compute it again instead`)
      }
      let id = lauf, ziel = ordner
      if (was === 'aendern') {
        if (neu === lauf) nein('"neu" is the same run, nothing has changed')
        ziel = (await fertigerLauf(neu)).ordner; id = neu
        const b = await lies(join(ziel, 'bericht.json'))
        if (!b?.befunde || fehlerZahl(b)) nein(`${b?.befunde ? bericht(b) + '\n' : ''}the new run has errors, fix them first`)
      }
      const teile = { aendern: [ziel], objekt: objekte, zeit: [String(von), String(bis)], gesicht: objekte, gross: [], licht: [] }[was]
      const argumente = [was, ordner, ...teile, ...mitSeed(seed), ...(datei ? ['--video', datei] : []), ...(was === 'gross' && objekte.length ? ['--nur', ...objekte] : [])]
      if (was !== 'licht') await modelleAn() // the old light pass computes without a model
      videoProgramm()
      await mitSperre(ziel, () => starte('nachher.py', argumente, id, ziel, dienst.RANG[{ licht: 'vorschau', gross: 'gross' }[was] ?? 'aendern']), { einreihen: true })
      return [text(`${was} started, run ${id}. Check with "lauf".`)]
    }
  },
  looks: {
    title: 'Grade video',
    description: 'Colour grade and grain on a finished video, no model. Without "lauf": list of looks. With "lauf": one image with all looks. Plus "look": apply. "werte": e.g. {"staerke": 0.7, "korn": 0.4}, guide "looks". In films use the field "look".',
    felder: { lauf: laufFeld, look: { type: 'string', pattern: '^[a-z0-9-]{1,40}$' }, werte: { type: 'object' } },
    async tu({ lauf, look, werte }) {
      if (!lauf) {
        if (look || werte) nein('"look" and "werte" need "lauf"')
        return [text(await finish(['--liste']))]
      }
      if (werte && !look) nein('"werte" need "look"')
      const mehr = Object.entries(werte ?? {}).map(([k, w]) => {
        if (!LOOKWERTE.includes(k) || !(Number.isFinite(w) || (typeof w === 'string' && /^[#\w.:,]{1,80}$/.test(w)))) nein(`werte.${k.slice(0, 40)}: allowed are ${LOOKWERTE.join(', ')}`)
        return `--${k}=${w}`
      })
      const [name, kennung] = lauf.split('/')
      if (!existsSync(join(ORDNER, 'ausgabe', name, kennung))) nein(`run ${lauf} does not exist`)
      const e = await engine(), ordner = await innen('ausgabe', name, kennung), film = await e.neuestes(ordner, '*')
      if (!film) nein(`no video yet in ${lauf}, use rendere with stufe "video" first`)
      if (!look) {
        const ziel = join(ordner, 'looks.png')
        await finish([film, '--bogen', '-o', ziel, '--lauf', ordner])
        return [text('All looks on one image. Apply with "look".'), await bild(ziel)]
      }
      const ziel = join(ordner, `look-${look}.mp4`), png = join(ordner, 'bogen-look.png')
      await finish([film, '--look', look, '--lauf', ordner, '-o', ziel, ...mehr])
      const n = e.miss(ziel, 24).bilder
      await raster(ziel, png, 24, n, [0, (n - 1) / 48, (n - 1) / 24])
      return [text('file: ' + ziel), await bild(png)]
    }
  },
  bereit: {
    title: 'Check setup', readOnly: true,
    description: 'What is missing on this machine and the next command.',
    felder: {},
    async tu() {
      const b = await import('./bereit.js')
      return [text(b.alsText(await b.pruefe()))]
    }
  },
  film: {
    title: 'Direct a film',
    description: 'World once, scenes on one clock, shots as lines. "film" saves, "aenderung" patches, "programm" saves it as JS (guide "code"). "was": "pruefe" (findings), "brett" (storyboard: html for the human, overview for you), "notizen" (sort their pasted feedback "text"), "alles" (the whole film in the background, resumable; "entwurf": true = half size, first part of the same pass), "stand", "pause", "weiter", "stopp" (finished steps stay), "schnitt" (film.mp4 from finished shots), "rendere" (engine films only). With "einstellung": "kamera", "entwurf", "video"; they jump the queue of "alles".',
    felder: { name: { ...nameFeld, pattern: '^[a-z0-9][a-z0-9-]{0,47}$', description: 'Film name, file szenen/film-<name>.json' }, was: { type: 'string', enum: ['pruefe', 'rendere', 'brett', 'notizen', 'kamera', 'entwurf', 'video', 'schnitt', 'alles', 'stand', 'pause', 'weiter', 'stopp'] }, text: { type: 'string', maxLength: 20000 }, entwurf: { type: 'boolean' }, gesicht: { type: 'boolean' }, gross: { type: 'boolean' }, film: { type: 'object' }, aenderung: { type: 'object' }, programm: { type: 'string', maxLength: 120000 }, einstellung: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,31}$' }, seed: seedFeld, ausfuehrlich: { type: 'boolean' } },
    pflicht: ['name', 'was'],
    async tu({ name, was, film, aenderung, programm, einstellung, seed, text: notizen, ausfuehrlich, ...schalter }) {
      if ((was === 'notizen') !== (notizen !== undefined)) nein(was === 'notizen' ? '"notizen" needs "text"' : '"text" only applies to "notizen"')
      if (was !== 'alles' && Object.keys(schalter).length) nein('"entwurf", "gesicht", "gross" only apply to "alles"')
      if (['stand', 'pause', 'weiter', 'stopp'].includes(was)) {
        if (film || aenderung || programm !== undefined || einstellung !== undefined || seed !== undefined) nein(`"${was}" needs only "name"`)
        if (was === 'stopp') {
          const a = await lies(join(ORDNER, 'ausgabe', name, 'mcp-alles.json'))
          if (lebt(a)) { process.kill(a.pid, 'SIGTERM'); return [text('Stopping. Finished work stays, "alles" resumes from there')] } // its background process ends with it
        }
        if (was !== 'stand') return [text(await dienst.steuere(SPERRE, was))]
        return [text(await allesStand(await innen('ausgabe', name)))]
      }
      const einzeln = ['video', 'entwurf', 'kamera'].includes(was)
      if (film && aenderung) nein('Either "film" or "aenderung", not both')
      if (einzeln !== (einstellung !== undefined)) nein(einzeln ? `"${was}" needs "einstellung"` : `"einstellung" does not apply to "${was}"`)
      if (seed !== undefined && (!einzeln || was === 'kamera')) nein('"seed" only applies to "video" and "entwurf"')
      const datei = 'film-' + name; await speichereSzene(datei, name, name, film, aenderung, programm)
      const pfad = await szenenPfad(datei), wo = 'szenen/' + basename(pfad)
      if (!existsSync(pfad)) nein(`${wo} does not exist, send "film" first`)
      const e = await engine(), f = await e.oeffneFilm(pfad, { wurzel: await innen() })
      if (f.name !== name) nein(`${wo} has name "${f.name}", both must be the same`)
      f.ordner = await innen('ausgabe', name)
      const id = (x) => `${x.lauf.szene.name}/${x.lauf.kennung}`
      for (const x of f.einstellungen) x.ordner = await innen('ausgabe', x.lauf.szene.name, x.lauf.kennung)
      if (was === 'alles') return [text(await alles(f, pfad, schalter))]
      if (was === 'brett') {
        const b = await (await import('./film/brett.js')).brett(f)
        return [text([...b.hinweise.map((h) => 'NOTE ' + h), ...b.befunde.map((x) => `${WORT[x.stufe]} ${x.einstellung} ${x.art} [${x.wo}] ${x.text}`), `${b.sekunden.toFixed(1)} s film, about ${Math.round(b.rechnen / 60)} min of video still to compute`, 'file for the human: ' + b.ziel].join('\n')), await bild(b.bild)]
      }
      if (was === 'notizen') return [text(e.rueckmeldungText(e.liesRueckmeldung(notizen, f)))]
      if (was === 'schnitt') {
        const { plan, ziel } = await e.schneideFilm(f)
        return [text([...plan.hinweise.map((h) => 'NOTE ' + h), ...plan.teile.map((t) => `${t.start_s.toFixed(2)} s ${t.id} ${t.uebergang.art} ${t.bilder} frames`), `${plan.bilder} frames, ${plan.sekunden} s`, 'file: ' + ziel].join('\n'))]
      }
      if (einzeln) {
        const x = f.einstellungen.find((x) => x.id === einstellung)
        if (!x) nein(`shot "${einstellung}" does not exist (available: ${f.einstellungen.map((x) => x.id).join(', ')})`)
        if (was === 'kamera') return [text((await import('./szene/fahrten.js')).alsText(x.lauf.szene.kamera, 0.5))]
        const r = await e.rechenlauf(f, x), nr = `${r.lauf.szene.name}/${r.lauf.kennung}` // the same run as in "alles", so with natural motion if it is already computed
        return [text(await video(e, r.lauf, nr, await innen('ausgabe', r.lauf.szene.name, r.lauf.kennung), was, seed, f))]
      }
      const zeilen = [], aktiv = await halter(SPERRE)
      if (was === 'rendere' && (aktiv?.ordner === f.ordner || f.einstellungen.some((x) => x.ordner === aktiv?.ordner))) nein(`the video is being computed for ${aktiv.lauf ?? aktiv.ordner}, wait with "lauf"`)
      const teile = [], dazu = (x, b) => { if (x.video === undefined) teile.push({ id: x.id, ...x.lauf.szene, von: x.von, bis: x.bis, gekuerzt: x.uhr?.gekuerzt, kosten: b.kosten }); return [bericht(b), 'run ' + id(x)] }
      if (was === 'pruefe' && !ausfuehrlich) {
        const je = []; await e.pruefeFilm(f, (x, b) => { je.push({ id: x.id, ordner: x.ordner, hinweise: x.lauf.hinweise, bericht: b }); dazu(x, b) })
        return [text(filmKurz(je, { gefuellt: f.gefuellt, hinweise: await e.achsenHinweise(f), kosten: filmKosten(teile, f.profil), profil: f.profil }).join('\n'))]
      }
      if (was === 'pruefe') await e.pruefeFilm(f, (x, b) => zeilen.push(`== ${x.id}`, ...x.lauf.hinweise.map((h) => 'NOTE ' + h), ...dazu(x, b)))
      else await e.rendereFilm(f, (x, b, neu) => zeilen.push(`== ${x.id} ${neu ? 'rendered' : 'unchanged'}`, ...dazu(x, b)))
      return [text([...zeilen, ...[filmKosten(teile, f.profil)].filter(Boolean), ...(await e.achsenHinweise(f)).map((h) => 'NOTE ' + h)].join('\n'))]
    }
  }
}

const LOOKWERTE = ['staerke', 'korn', 'halation', 'bloom', 'rand', 'kurve', 'haut', 'schaerfe', 'entflimmern', 'bewegung', 'unschaerfe', 'dunst', 'balken', 'tonwert', 'linse', 'material', 'angleich', 'pruefung', 'fokus', 'dunstfarbe']
/** python/finish.py: computes without a model, so it needs no lock. */
const finish = (argumente) => new Promise((ja, fehl) => execFile(videoProgramm(), [join(WURZEL, 'python/finish.py'), ...argumente], { cwd: WURZEL, maxBuffer: 1 << 24, timeout: 600000 },
  (e, aus, err) => e ? fehl(new Meldung('finish: ' + (String(err).trim().split('\n').slice(-6).join('\n') || e.message).slice(-1200))) : ja(aus.trim())))

const schema = (w) => ({ type: 'object', properties: w.felder, required: w.pflicht ?? [], additionalProperties: false })

/** Checks inputs against the schema, as far as needed here. */
function eingaben(werkzeug, a) {
  if (a === undefined) a = {}
  if (!istObjekt(a)) nein('arguments must be an object')
  for (const k of werkzeug.pflicht ?? []) if (a[k] === undefined) nein(`"${k}" missing`)
  const passt = (w, f) => {
    if (f.type === 'string') return typeof w === 'string' && w.length <= (f.maxLength ?? 200) && (!f.pattern || new RegExp(f.pattern).test(w)) && (!f.enum || f.enum.includes(w))
    if (f.type === 'boolean') return typeof w === 'boolean'
    if (f.type === 'object') return istObjekt(w)
    if (f.type === 'array') return Array.isArray(w) && w.length >= f.minItems && w.length <= f.maxItems && w.every((x) => passt(x, f.items))
    return (f.type === 'integer' ? Number.isInteger(w) : Number.isFinite(w)) && w >= f.minimum && w <= f.maximum
  }
  for (const [k, w] of Object.entries(a)) {
    if (!Object.hasOwn(werkzeug.felder, k)) nein(`field "${k.slice(0, 40)}" unknown (allowed: ${Object.keys(werkzeug.felder).join(', ')})`)
    const f = werkzeug.felder[k]
    if (!passt(w, f)) nein(`"${k}" invalid, expected: ${f.enum?.join(' | ') ?? f.pattern ?? f.type}`)
  }
  return a
}

// ---------- Protocol ----------

const sende = (x) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...x }) + '\n')
const irrtum = (id, code, message) => sende({ id, error: { code, message } })
let reihe = Promise.resolve() // tools one after another: they write into the same folders

async function rufe(id, name, args) {
  try {
    const w = WERKZEUGE[name]
    sende({ id, result: { content: await w.tu(eingaben(w, args)) } })
  } catch (e) {
    const t = e.liste ? e.liste.map((x) => 'ERROR ' + x).join('\n') : e instanceof Meldung ? e.message : 'unexpected error: ' + e.message
    if (!e.liste && !(e instanceof Meldung)) console.error(e.stack)
    sende({ id, result: { content: [text(t)], isError: true } })
  }
}

function nimm(zeile) {
  if (!zeile.trim()) return
  let m
  try { m = JSON.parse(zeile) } catch { return irrtum(null, -32700, 'Parse error') }
  if (!istObjekt(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
    if (istObjekt(m) && ('result' in m || 'error' in m)) return
    return irrtum(null, -32600, 'Invalid Request')
  }
  const { id, method, params } = m
  if (id === undefined) return // notifications need no response
  if (method === 'initialize') return sende({ id, result: { protocolVersion: /^\d{4}-\d\d-\d\d$/.test(params?.protocolVersion) ? params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'regie', version: VERSION }, instructions: ANLEITUNG } })
  if (method === 'ping') return sende({ id, result: {} })
  if (method === 'tools/list') return sende({ id, result: { tools: Object.entries(WERKZEUGE).map(([name, w]) => ({ name, description: w.description, inputSchema: schema(w), annotations: { title: w.title, readOnlyHint: !!w.readOnly, destructiveHint: false, openWorldHint: false } })) } })
  if (method === 'tools/call') {
    if (!Object.hasOwn(WERKZEUGE, params?.name)) return irrtum(id, -32602, 'unknown tool')
    reihe = reihe.then(() => rufe(id, params.name, params.arguments))
    return
  }
  irrtum(id, -32601, 'Method not found')
}

for (const [s, code] of [['SIGTERM', 143], ['SIGHUP', 129]]) process.on(s, () => process.exit(code)) // as in cli.js: Playwright catches both, the server would be left standing with an open browser
createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', nimm)
