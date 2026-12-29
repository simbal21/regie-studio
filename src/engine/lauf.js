// Loads a scene file, starts the headless browser and runs the check or the render.
import { readFile, writeFile, mkdir, mkdtemp, rename, rm, realpath, readdir, open, stat } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { freemem, homedir, totalmem } from 'node:os'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { basename, dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { lade, auftrag, fuehrungZeilen, geht, natuerlich, mensch } from '../szene/format.js'
import { istProgramm, liesCode, liesDatei, liesDing, syntax, texte } from '../szene/code.js'
import { AUTOS, CODE, DINGE, MASSE, formenListe, kenneCode, kleinzeug, ladeDinge, sucheFormen } from '../szene/formen.js'
import { baue, dingeVon, kulissenSaat } from './kulisse.js'
import { kosten } from '../pruefung/kosten.js'
import { fahrplanZeilen, fehltNoch, spaet } from '../szene/fahrplan.js'
import { ende, lichtMax, linear } from '../szene/effekte.js'
import { befunde } from '../pruefung/pruefung.js'
import { rutschen, ruck, starre } from '../pruefung/masse.js'
import { ansicht, budget, traege, wirbel } from '../pruefung/schnittpruefung.js'
import { TEILER } from './optik.js'
import { umgebung } from './rohfarbe.js'
import { aufwand } from '../pruefung/aufwand.js'
import { lies as besetze } from '../szene/besetzung.js'
import { FRISUREN, KLEIDUNG } from './koerper.js'

export const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export const FORMEN = new Set(Object.keys(MASSE))
export { formenListe }
const sha = (...x) => { const h = createHash('sha256'); x.forEach((y) => h.update(y)); return h.digest('hex') }

export class SzenenFehler extends Error { constructor(liste) { super(liste.join('\n')); this.liste = liste } }

/** Files only from the scene folder or the project: an LLM writes scenes. orte: further allowed folders. */
async function datei(basis, pfad, wo, orte = []) {
  if (isAbsolute(pfad)) throw new SzenenFehler([`${wo}: relative paths only`])
  const voll = await realpath(resolve(basis, pfad)).catch(() => { throw new SzenenFehler([`${wo}: file "${pfad}" is missing`]) })
  const innen = (await Promise.all([basis, WURZEL, ...orte].map((o) => realpath(o).catch(() => null)))).filter(Boolean).some((o) => { const r = relative(o, voll); return r && !r.startsWith('..') && !isAbsolute(r) })
  if (!innen) throw new SzenenFehler([`${wo}: "${pfad}" is outside the project`])
  return readFile(voll)
}

export function pruefeBewegung(b, wo) {
  const zahl = Number.isFinite, n = b?.namen?.length
  if (!n || b.eltern?.length !== n || !zahl(b.fps) || b.fps <= 0 || !b.positionen?.length) throw new SzenenFehler([`${wo}: needs fps, namen, eltern, positionen`])
  if (b.eltern.some((e, i) => !Number.isInteger(e) || e >= n || e === i)) throw new SzenenFehler([`${wo}: eltern invalid`])
  if (b.positionen.some((p) => p.length !== n || p.some((q) => q.length !== 3 || !q.every(zahl)))) throw new SzenenFehler([`${wo}: positionen incomplete or not a number`])
}

/** Scene or film as data: from JSON or from a program returning it. The program never runs here, only in the browser without network. Returns {roh, text}, text always JSON. */
export async function liesRoh(pfad) {
  const text = await liesDatei(pfad).catch((e) => { throw new SzenenFehler([e.message]) }), wo = basename(pfad)
  if (!istProgramm(pfad)) try { return { roh: JSON.parse(text), text } } catch (e) { if (e instanceof SyntaxError) throw new SzenenFehler(['not valid JSON: ' + e.message]); throw e }
  await syntax(text, wo).catch((e) => { throw new SzenenFehler([e.message]) })
  const da = Object.fromEntries((await Promise.all([...new Set([...text.matchAll(/code\.([a-z][a-z0-9_]*)/g)].map((m) => m[1]))].map(async (n) => { const p = join(dirname(resolve(pfad)), 'dinge', n + '.js'); return existsSync(p) ? [n, await liesDatei(p).then((t) => liesDing(n, t)).catch((e) => { throw new SzenenFehler([e.message]) })] : null }))).filter(Boolean)) // so that mass("code.kran") is correct
  const json = await mitSeite((_, s) => imKaefig(s, s.nackt.evaluate(([t, w, l, c]) => window.regie.daten(t, w, l, c), [text, wo, DINGE, da]), wo + ': the program', FRIST()), { code: sha(text) })
  return { roh: JSON.parse(json), text: json }
}

/** orte: folders from which "bewegung" may also come. A film puts them into ausgabe/, and with REGIE_ORDNER that lies outside the project. */
export async function oeffne(pfad, { orte, umbenennbar } = {}) {
  let { roh, text } = await liesRoh(pfad)
  const vorab = {}, neben = dirname(resolve(pfad)), kaputt = [], frei = await liesCode(roh, neben, FORMEN, kaputt), mitCode = Object.keys(frei).length > 0
  if (kaputt.length) throw new SzenenFehler(kaputt)
  if (mitCode) text = JSON.stringify({ ...roh, code: texte(frei) }, null, 1) + '\n' // a finished run carries its things with it, and changed code is a different run
  // camera building blocks follow the body, not the desired path
  for (const [id, o] of Object.entries(roh?.objekte ?? {})) if (typeof o?.bewegung === 'string') try { const b = JSON.parse(await datei(neben, o.bewegung, id, orte)); pruefeBewegung(b, id); vorab[id] = b } catch { /* below with a message */ }
  kenneCode(frei) // immediately before checking: another film in the same process may have things with the same name
  const { szene, fehler, hinweise } = lade(roh, { formen: FORMEN, bewegungen: vorab })
  if (!szene) throw new SzenenFehler(fehler)
  if (mitCode) szene.code = frei
  const bewegungen = {}, inhalt = [text], basis = dirname(resolve(pfad))
  for (const [id, o] of Object.entries(szene.objekte)) {
    if (o.bewegung) {
      const d = await datei(basis, o.bewegung, `objekte.${id}.bewegung`, orte); inhalt.push(d)
      try { bewegungen[id] = JSON.parse(d) } catch { throw new SzenenFehler([`objekte.${id}.bewegung: not valid JSON`]) }
      pruefeBewegung(bewegungen[id], `objekte.${id}.bewegung`)
    }
    for (const g of o.tags) for (const b of g.bilder) inhalt.push(await datei(basis, b, `objekte.${id}.tags`))
    if (o.kulisse) inhalt.push(JSON.stringify(baue(o, kulissenSaat(szene.seed, id, o)))) // new models in the stock change what stands there
  }
  if (Object.values(szene.objekte).some(mensch) && existsSync(join(VORRAT, 'koerper.json'))) inhalt.push(process.env.REGIE_PUPPEN ? 'puppen' : await readFile(join(VORRAT, 'koerper.bin.gz')))
  for (const n of dingNamen(szene)) inhalt.push(JSON.stringify([n, DINGE[n]]), await readFile(join(DINGORDNER, n + '.glb')))
  // the code counts too: the same scene with a changed engine is a different run
  inhalt.push(await maschine())
  return { szene, bewegungen, hinweise: [...hinweise, ...fuehrungZeilen(szene.objekte)], text, kennung: sha(...inhalt).slice(0, 10),
    ...(umbenennbar ? { kennungAls: (name) => sha(JSON.stringify({ ...JSON.parse(text), name }, null, 1) + '\n', ...inhalt.slice(1)).slice(0, 10) } : {}) } // the same scene under another name, see findeAkten in src/film/film.js
}

const BAU = { bundle: true, write: false, logLevel: 'error', alias: { '@engine': join(WURZEL, 'vendor/blockout/engine') } }
let stand
/** Checksum over everything that determines picture and job: every file that stage and format really load, plus the version of Three.js. New files count automatically. */
async function maschine() {
  stand ??= build({ ...BAU, entryPoints: [join(WURZEL, 'src/engine/buehne.js'), join(WURZEL, 'src/szene/format.js')], outdir: WURZEL, format: 'esm', external: ['three', 'three/*'], metafile: true, absWorkingDir: WURZEL }).then(async ({ metafile }) => {
    const dateien = Object.keys(metafile.inputs).sort()
    return sha(await readFile(join(WURZEL, 'node_modules/three/package.json')), ...await Promise.all(dateien.map((d) => readFile(join(WURZEL, d)))))
  })
  return stand
}
let paket
/** The sound list belongs to the stage but does not count toward the ID: see tonliste.js. */
const MIT_TON = { name: 'tonliste', setup: (b) => b.onLoad({ filter: /[\\/]src[\\/]engine[\\/]buehne\.js$/ }, async ({ path }) => ({ contents: (await Promise.all([path, join(WURZEL, 'src/engine/tonliste.js')].map((p) => readFile(p, 'utf8')))).join('\n'), loader: 'js' })) }
async function buendel() {
  paket ??= build({ ...BAU, entryPoints: [join(WURZEL, 'src/engine/buehne.js')], format: 'iife', plugins: [MIT_TON] }).then((r) => r.outputFiles[0].text)
  return paket
}

/** Takes the newest already installed browser instead of downloading a new one for every Playwright version. */
async function browserPfad() {
  if (process.env.REGIE_BROWSER) return process.env.REGIE_BROWSER
  if (existsSync(chromium.executablePath())) return undefined
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const da = (await readdir(cache).catch(() => [])).filter((n) => n.startsWith('chromium_headless_shell-')).sort((a, b) => b.split('-')[1] - a.split('-')[1])
  for (const n of da) { const p = join(cache, n, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'); if (existsSync(p)) return p }
  throw new Error('No browser found. Run once: npx playwright-core install chromium-headless-shell')
}

/** Browser and pages stay open between two calls and keep bodies, models, textures and compiled programs: each shot only builds its scene. When everything is idle the browser closes, and it never keeps the process alive. */
const warte = (ms) => new Promise((ja) => setTimeout(ja, ms)), RUHE = 3000, ALT = 40, haeuser = new Map() // map → {browser, griffe, frei: pages, belegt, warten, uhr, offen, seiten, behalte}
/** Free memory in GB, calculated like verfuegbar() in python/speicher.py: if models are loaded in it right now, it stays at one page. */
export async function speicher() {
  const { stdout } = await programm('sysctl', ['-n', 'hw.pagesize', 'vm.page_free_count', 'vm.page_pageable_external_count', 'vm.page_purgeable_count']).catch(() => ({ stdout: '' })), [seite, ...seiten] = stdout.trim().split(/\s+/).map(Number)
  return (seiten.length === 3 ? Math.min(totalmem(), seite * seiten.reduce((a, b) => a + b)) : freemem()) / 2 ** 30
}
function hausFuer(art) {
  if (haeuser.has(art)) return haeuser.get(art)
  const [karte, kaefig] = art.split('+')
  const h = { frei: [], belegt: 0, rechnen: 0, offen: 0, warten: [], griffe: [] }, weg = () => { if (haeuser.get(art) === h) haeuser.delete(art) }
  h.browser = (async () => {
    const frei = await speicher(); h.seiten = Math.max(1, Math.min(4, Math.floor(frei / 8))); h.behalte = Math.min(20, Math.floor(frei / 2)) // a page needs about 3 GB, a built scene 0.3. More than four pages hardly compute any faster
    const executablePath = await browserPfad(), browser = await chromium.launch({ executablePath, chromiumSandbox: !!kaefig, args: [...(karte === 'metal' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), ...(kaefig ? OHNE_NETZ : [])] })
    const kind = (process._getActiveHandles?.() ?? []).findLast((x) => x.spawnfile === (executablePath ?? chromium.executablePath())); if (kind) h.griffe = [kind, ...kind.stdio.filter(Boolean)]
    browser.on('disconnected', weg); return browser
  })()
  h.browser.catch(weg); haeuser.set(art, h); return h
}
const schliesse = async (karte) => { const h = haeuser.get(karte); if (!h || h.belegt) return; haeuser.delete(karte); clearTimeout(h.uhr); for (const g of h.griffe) g.ref?.(); await (await h.browser).close() }
process.on('beforeExit', () => { for (const k of haeuser.keys()) schliesse(k) })

/** Freely written code runs in its own sandboxed browser, without network, and a page only sees the code of one scene. */
const KAEFIG = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; img-src blob: data:; connect-src blob: data:; worker-src \'none\'"><canvas></canvas>'
/** offline and CSP leave two ways open (preloading, WebRTC). With a proxy that does not exist, nothing gets out there either. */
const OHNE_NETZ = ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
const FRIST = () => 1000 * Number(process.env.REGIE_FRIST ?? 20), DING_GB = () => Number(process.env.REGIE_DING_GB ?? Math.min(8, totalmem() / 2 ** 30 / 3))
/** Memory of the heaviest process under this browser, in GB. */
async function schwerster(pid) {
  if (!pid) return 0
  const { stdout } = await programm('ps', ['-axo', 'pid=,ppid=,rss=']).catch(() => ({ stdout: '' })), alle = stdout.trim().split('\n').map((z) => z.trim().split(/\s+/).map(Number)), sippe = new Set([pid]); let max = 0
  for (let n = 0; n !== sippe.size;) { n = sippe.size; for (const [p, von] of alle) if (sippe.has(von)) sippe.add(p) }
  for (const [p, , kb] of alle) if (sippe.has(p)) max = Math.max(max, kb / 2 ** 20)
  return max
}
/** Every call to a page with free code goes through here. If it does not stop or eats up the memory, the only remedy is to kill the browser: a loop cannot be halted from outside.
 *  frist: how long it may take in total. If not given, i.e. when rendering: how long it may stay silent, the stage reports with every frame (lebt() in werkbank.js) and resets the clock, at most half an hour per call. */
async function imKaefig(s, rechnet, wer = s.wer ?? 'The code in dinge/', frist) {
  const h = s.haus, fest = !!frist, los = Date.now(), laengstens = 90 * FRIST(); frist ??= 9 * FRIST(); let uhr, nein, selbst = false; const zu = new Promise((_, x) => { nein = x })
  const ende = (grund) => { selbst = true; h.grund ??= grund; for (const [art, x] of [...haeuser]) if (x === h) haeuser.delete(art); clearTimeout(h.uhr); h.griffe[0]?.kill?.('SIGKILL'); nein(new SzenenFehler([grund])) }
  const stell = () => { if (Date.now() - los > laengstens) return; clearTimeout(uhr); uhr = setTimeout(() => ende(`${wer} does not stop after ${frist / 1000} s (endless loop or far too many points)`), frist) }
  const waage = setInterval(async () => { if (await schwerster(h.griffe[0]?.pid) > DING_GB()) ende(`${wer} needs more than ${Math.round(DING_GB())} GB of memory (a growing list or far too many points)`) }, 400)
  if (!fest) s.wachen.add(stell)
  stell(); rechnet.catch(() => {})
  try { return await Promise.race([rechnet, zu]) } catch (e) {
    const m = /(?:SZENE |Error: (?=dinge\/))(.*)/.exec(e.message)
    if (m) throw new SzenenFehler([m[1]])
    if (h.grund) throw new SzenenFehler([selbst ? h.grund : `The browser was closed because of another run (${h.grund}). This one is fine: call it again`])
    if (/crashed/i.test(e.message)) throw new SzenenFehler([wer + ' crashed the browser, usually out of memory: fewer points, no growing lists'])
    throw e
  } finally { clearTimeout(uhr); clearInterval(waage); s.wachen.delete(stell) }
}
/** The page as the rest of the engine sees it: no evaluate gets past the cage. */
const bewacht = (s) => new Proxy(s.nackt, { get: (z, k) => k === 'evaluate' ? (...x) => imKaefig(s, z.evaluate(...x)) : typeof z[k] === 'function' ? z[k].bind(z) : z[k] })

/** A page without network and without a local server. karte: 'metal' (fast) or 'software'. marke: preferably the page that has already built this scene. frisch: a page that has not seen anything yet. code: checksum of the freely written code, then in the cage. */
async function mitSeite(tu, { karte = process.env.REGIE_KARTE ?? 'metal', marke, frisch, code } = {}) {
  if (code) karte += '+code'
  const h = hausFuer(karte); clearTimeout(h.uhr); if (!h.belegt++) for (const g of h.griffe) g.ref?.()
  let s, dran = false
  try {
    const browser = await h.browser
    if (h.rechnen < h.seiten) h.rechnen++; else await new Promise((ja) => h.warten.push(ja)) // whoever is done passes on their place
    dran = true
    if (!frisch && !code) s = h.frei.splice(h.frei.findIndex((x) => x.bauten.has(marke)), 1)[0] // otherwise the last used one
    if (!frisch && code) { const i = h.frei.findIndex((x) => x.bauten.has(marke)), j = i < 0 ? h.frei.findIndex((x) => x.code === code) : i; if (j >= 0) s = h.frei.splice(j, 1)[0]; else if (h.frei.length) await h.frei.shift().seite.close() }
    if (!s) {
      s = { nackt: code ? await (await browser.newContext({ offline: true, serviceWorkers: 'block' })).newPage() : await browser.newPage(), code, wachen: new Set(), pannen: [], bilder: new Set(), dinge: new Set(), dateien: new Map(), bauten: new Map(), haus: h }; s.seite = code ? bewacht(s) : s.nackt; h.offen++
      if (code) s.nackt.on('console', (m) => { if (m.text() === 'regie-lebt') for (const w of s.wachen) w() })
      s.seite.on('close', () => h.offen--)
      s.seite.on('pageerror', (e) => s.pannen.push(e.message)); s.seite.on('download', (d) => s.dateien.set(d.suggestedFilename(), d))
      if (code) await s.seite.route('**/*', (r) => r.abort())
      await s.seite.setContent(code ? KAEFIG : '<!doctype html><canvas></canvas>'); await s.seite.addScriptTag({ content: await buendel() })
    }
    const r = await tu(s.seite, s)
    if (s.pannen.length) throw new Error('Error on the stage: ' + s.pannen[0])
    await s.seite.evaluate(() => document.fonts.clear())
    if (s.bauten.size < ALT) h.frei.push(s); else await s.seite.close()
    return r
  } catch (e) { await s?.seite.close().catch(() => {}); throw e } finally { // after an error the page is worthless
    if (dran && h.warten.length) h.warten.shift()(); else if (dran) h.rechnen--
    if (!--h.belegt) { for (const g of h.griffe) g.unref?.(); h.uhr = setTimeout(() => schliesse(karte), h.griffe.length ? RUHE : 300); if (h.griffe.length) h.uhr.unref() }
  }
}
/** Brings bodies with images onto the page, as far as they are missing, and says whether the scene gets real humans. REGIE_PUPPEN=1 shows the old capsule puppets. */
const VORRAT = join(WURZEL, 'vorrat/koerper')
async function bringeKoerper(s, szene) {
  if (process.env.REGIE_PUPPEN || !Object.values(szene.objekte).some(mensch) || !existsSync(join(VORRAT, 'koerper.json'))) return false
  const kopf = JSON.parse(await readFile(join(VORRAT, 'koerper.json'), 'utf8')), noetig = new Set(), teil = (n) => { for (const b of [kopf.teile[n]?.farbe, kopf.teile[n]?.normal]) if (b) noetig.add(b) }
  for (const n of ['eyebrow001', 'eyelashes01', 'teethbase']) teil(n)
  for (const o of Object.values(szene.objekte)) if (mensch(o) && !o.schwarm) { // only what the casting wears, for crowds everything
    const b = besetze(o.besetzung ?? o.tags.find((g) => g.art === 'look')?.text ?? '', o.form); noetig.add(b.haut + '.webp').add(`auge-${b.auge}.webp`)
    for (const k of b.kleidung) teil(KLEIDUNG[k.teil ?? k] ?? k.teil ?? k); for (const h of [b.haar, o.haar]) if (h) teil(FRISUREN[h] ?? h)
  }
  const menge = Object.values(szene.objekte).some((o) => mensch(o) && o.schwarm), bild = (await readdir(join(VORRAT, 'bilder'))).filter((n) => (menge || noetig.has(n)) && !s.bilder.has(n))
  if (s.koerper && !bild.length) return true
  await s.seite.evaluate((v) => window.regie.vorrat(v), { kopf: s.koerper ? null : kopf, daten: s.koerper ? '' : (await readFile(join(VORRAT, 'koerper.bin.gz'))).toString('base64'), bilder: Object.fromEntries(await Promise.all(bild.map(async (n) => [n, (await readFile(join(VORRAT, 'bilder', n))).toString('base64')]))) })
  s.koerper = true; for (const n of bild) s.bilder.add(n)
  return true
}
/** Put the scene on the stage. If a free page has already built it, it is reused. */
export function mitBuehne({ szene, bewegungen }, tu, wahl) {
  const marke = sha(JSON.stringify([szene, bewegungen, !!process.env.REGIE_PUPPEN])), code = szene.code && sha(JSON.stringify(szene.code))
  return mitSeite(async (seite, s) => {
    if (code) s.wer = Object.keys(szene.code).map((n) => `dinge/${n}.js`).join(' or ')
    if (!s.bauten.has(marke) || !await seite.evaluate((m) => window.regie.stelltHin(m), marke)) {
      const koerper = await bringeKoerper(s, szene), namen = dingNamen(szene), u = umgebung(szene)
      await bringeDinge(s, namen, koerper, u.innen || ['abend', 'daemmerung', 'nacht'].includes(u.zeit))
      if (code && !s.probe) { // each thing alone first: that way a hang has a name
        for (const d of Object.values(szene.code)) await imKaefig(s, s.nackt.evaluate(([d, zeiten]) => window.regie.probe(d, zeiten), [d, [0, szene.dauer / 2, szene.dauer]]), `dinge/${d.name}.js`, FRIST())
        s.probe = true
      }
      const baut = seite.evaluate(([a, b, m, n]) => window.regie.baue(a, b, m, n), [szene, bewegungen, marke, Math.ceil(s.haus.behalte / s.haus.offen)])
      s.bauten.set(marke, await baut.catch((e) => { const m = /SZENE (.*)/.exec(e.message); throw m ? new SzenenFehler([m[1]]) : e }))
    }
    return tu(seite, structuredClone(s.bauten.get(marke)), s)
  }, { ...wahl, marke, code })
}

/** Models from vorrat/dinge that this scene really places. Without stock, kulisse.js builds with basic shapes. */
const DINGORDNER = join(WURZEL, 'vorrat/dinge')
if (existsSync(join(DINGORDNER, 'dinge.json'))) ladeDinge(Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(DINGORDNER, 'dinge.json'), 'utf8'))).filter(([n]) => existsSync(join(DINGORDNER, n + '.glb')))))
for (const n of Object.keys(DINGE)) FORMEN.add('ding.' + n)
const ausFormen = (formen) => formen.flatMap((x) => x.startsWith('ding.') ? [x.slice(5)] : (AUTOS[x] ?? []).filter((n) => DINGE[n]))
const dingNamen = (szene) => [...new Set([...ausFormen(Object.values(szene.objekte).map((o) => o.form)), ...Object.values(szene.objekte).flatMap((o) => (kleinzeug(o) ?? []).map(([n]) => n)), ...dingeVon(szene)])].sort()
/** Brings the models onto the page, as far as they are missing. The scene may only use its own, even if more from earlier ones are there. */
async function bringeDinge(s, namen, koerper = false, an) {
  const neu = namen.filter((n) => !s.dinge.has(n)), daten = Object.fromEntries(await Promise.all(neu.map(async (n) => [n, (await readFile(join(DINGORDNER, n + '.glb'))).toString('base64')])))
  await s.seite.evaluate(async ([v, k, namen]) => { await window.regie.dinge(v); window.regie.nutze(k, namen) }, [{ liste: DINGE, daten, an }, koerper, namen])
  for (const n of neu) s.dinge.add(n)
}

/** Overview image of the shapes as PNG, at most 40: nobody reads more. */
export async function formenBild(suche = '') {
  const da = sucheFormen(suche)
  if (!da.length || da.length > 40) throw new SzenenFehler([da.length ? `"${suche}" matches ${da.length} shapes, at most 40. Search narrower, e.g. "furniture", "vehicle", "table"` : `No shape contains "${suche}"`])
  return Buffer.from((await mitSeite(async (seite, s) => { await bringeDinge(s, [...new Set(ausFormen(da))]); return seite.evaluate((ids) => window.regie.formenBild(ids), da) })).png, 'base64')
}

/** A freely written thing alone: built, checked, from six sides and over time. pfad: its file. Returns {png, zahlen, hinweise}. */
export async function dingAnsicht(pfad, { sekunden = 4, werte } = {}) {
  const name = basename(pfad).replace(/\.m?js$/, ''), d = await liesDatei(pfad).then((t) => liesDing(name, t)).catch((e) => { throw new SzenenFehler([e.message]) })
  const b = await mitSeite((_, s) => imKaefig(s, s.nackt.evaluate(([d, w]) => window.regie.dingBild(d, w), [d, { sekunden, werte }]), `dinge/${name}.js`, 3 * FRIST()), { code: sha(d.text) }), png = Buffer.from(String(b.png), 'base64')
  if (png.subarray(1, 4).toString() !== 'PNG') throw new SzenenFehler([`dinge/${name}.js: no image was produced`]) // the page belongs to the foreign code, only an image is written
  return { ...b, name, png }
}

const GEPRUEFT = new Map() // "film alles" first checks all shots and then renders them: the same scene is not measured again
export async function pruefe(s, seite, bau) {
  const wort = sha(s.kennung ?? '', s.rhythmus ?? '', (s.sichtbar ?? []).join(), JSON.stringify([s.szene, s.bewegungen, bau]))
  if (!GEPRUEFT.has(wort)) { if (GEPRUEFT.size > 60) GEPRUEFT.clear(); GEPRUEFT.set(wort, await miss(s, seite, bau)) }
  return structuredClone(GEPRUEFT.get(wort))
}
async function miss(s, seite, bau) {
  // grid of at most 0.25 s, plus every muss window separately so that no short moment slips through
  const n = Math.min(s.szene.bilder, Math.max(25, Math.ceil(s.szene.dauer * 4) + 1)), gitter = (a, b, k) => Array.from({ length: k }, (_, i) => a + (b - a) * i / (k - 1))
  // measured on whole frames: they are on the stage anyway, and in between nobody sees anything. Only a window without a single frame keeps its times
  const { fps, bilder } = s.szene, amBild = (von, bis, k) => { const a = Math.ceil(von * fps - 1e-6), z = Math.min(bilder - 1, Math.floor(bis * fps + 1e-6)); return gitter(von, bis, k).map((t) => a > z ? t : Math.min(z, Math.max(a, Math.round(t * fps))) / fps) }
  const ts = [...new Set([...amBild(0, s.szene.dauer, n), ...Object.values(s.szene.objekte).flatMap((o) => o.tags.filter((g) => g.muss)).flatMap((g) => amBild(g.von, g.bis, 5))])].sort((a, b) => a - b)
  // effects are often shorter than the grid: measure real frames in the window, at most 24 per effect
  const nr = new Set()
  for (const e of Object.values(s.szene.effekte)) {
    const a = Math.ceil(e.start * s.szene.fps - 1e-4), z = Math.min(s.szene.bilder - 1, Math.floor(ende(e) * s.szene.fps + 1e-4)), k = Math.min(24, z - a + 1)
    for (let i = 0; i < k; i++) nr.add(Math.round(a + (k > 1 ? (z - a) * i / (k - 1) : 0)))
  }
  const wer = Object.entries(s.szene.objekte).filter(([, o]) => o.form === 'skelett' || geht(o)).map(([id]) => id)
  const { messungen, wirkung, kameras, punkte, tiefe_m, ...lauf } = await seite.evaluate((x) => window.regie.pruefung(x), { zeiten: ts, effekte: [...nr].sort((a, b) => a - b).map((i) => i / s.szene.fps), wer })
  kenneCode(s.szene.code)
  const liste = befunde(s.szene, messungen, bau, kameras, wirkung, { ...lauf, rhythmus: s.rhythmus, sichtbar: s.sichtbar }), bewegung = {}, rhythmus = s.rhythmus ?? 'erzaehlend', haushalt = budget(lauf.reihe)
  traege(s.szene, haushalt, rhythmus, messungen[messungen.length >> 1], (stufe, art, wo, text) => liste.push({ stufe, art, wo, text }), wirbel(s.szene, wirkung))
  for (const g of lauf.griffe) if (g.statt) liste.push({ stufe: 'hinweis', art: 'bewegung', wo: g.wer, text: g.fest ? `hand on the grip of "${g.id}", that drives the arm instead of "gelenke"` : `${g.t.toFixed(2)} s: the hand ${g.id === g.wer ? 'goes to the head' : `reaches for "${g.id}"`}, shortly before and after the reach drives the arm instead of "gelenke"` })
  for (const [id, p] of Object.entries(punkte)) {
    const bahn = (k) => p.map((x) => x[k]).filter(Boolean)
    if (!bahn('fussL').length || !bahn('fussR').length) continue
    const r = rutschen(bahn('fussL'), bahn('fussR'), s.szene.fps, bahn('huefte'), bahn('ballenL').length === p.length ? [bahn('ballenL'), bahn('ballenR')] : null)
    bewegung[id] = { rutschen_cm_s: +r.mittel.toFixed(1), rutschen_median: +r.median.toFixed(1), ruck_kopf: +ruck(bahn('kopf'), s.szene.fps).median.toFixed(1), ruck_kopf_spitze: +ruck(bahn('kopf'), s.szene.fps).spitze.toFixed(1), starr_s: +starre(Object.keys(p[0]).map(bahn), s.szene.fps).toFixed(2) }
    const hu = bahn('huefte'), eil = hu.length > 1 ? Math.hypot(hu.at(-1)[0] - hu[0][0], hu.at(-1)[2] - hu[0][2]) / s.szene.dauer : 0 // when running only the median counts: touchdown and push-off drive the mean up
    if (r.median > (eil > 2.5 ? 20 : 12) && r.mittel > 25) liste.push({ stufe: 'warnung', art: 'rutscht', wo: id, text: `standing foot slides ${r.mittel.toFixed(0)} cm/s on average` })
  }
  return { befunde: liste, fahrplan: fahrplanZeilen(s.szene), fehlt: fehltNoch(s.szene), aufwand: aufwand(s.szene, messungen), bewegung, budget: haushalt && { rhythmus, ...haushalt }, ansicht: ansicht(s.szene, messungen, lauf.reihe, kameras), fluss: lauf.fluss, kosten: kosten(s.szene, lauf.fluss), tiefe_m }
}

const programm = promisify(execFile), packe = promisify(gzip), ffmpeg = (a) => programm('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...a], { maxBuffer: 1 << 28 })

/** Walkers without natural motion: the simple gait looks stiff in the video. */
export function gangHinweis(szene) {
  const wer = Object.entries(szene.objekte).filter(([, o]) => natuerlich(o)).map(([id]) => id)
  return wer.length ? [`${wer.join(', ')}: only the simple gait, it looks stiff in the video. Before the video: .venv/bin/python python/bewegung.py <szene.json> writes <name>-natuerlich.json`] : []
}

/** Renders into its own subfolder and swaps only at the end: simultaneous runs do not disturb each other, an abort leaves the old state in place. */
export async function rendere(s, ziel, wahl) {
  await mkdir(ziel, { recursive: true })
  for (const n of await readdir(ziel)) if (n.startsWith('.bau-') && Date.now() - (await stat(join(ziel, n)).catch(() => ({ mtimeMs: Infinity }))).mtimeMs > 36e5) await rm(join(ziel, n), { recursive: true, force: true }) // leftovers of killed runs
  const bau = await mkdtemp(join(ziel, '.bau-'))
  try {
    const bericht = await rendereNach(s, bau, wahl), neu = await readdir(bau)
    for (const n of await readdir(ziel)) if (/^rohfarbe.*\.mp4$/.test(n) && !neu.includes(n)) await rm(join(ziel, n), { force: true }) // an old color video no longer matches the new job
    for (const n of neu.sort((a, b) => (a === 'auftrag.json') - (b === 'auftrag.json'))) await rename(join(bau, n), join(ziel, n)) // auftrag.json last: only then does the run count as finished
    return bericht
  } finally { await rm(bau, { recursive: true, force: true }) }
}

/** Materials and sky for the colored rough version, only what this shot needs. */
export async function vorrat(szene) {
  const o = join(WURZEL, 'vorrat'), b64 = async (p) => (await readFile(join(o, p))).toString('base64'), json = async (p) => JSON.parse(await readFile(join(o, p), 'utf8')), name = umgebung(szene).himmel
  return { stoffe: { kopf: await json('stoffe/stoffe.json'), farbe: await b64('stoffe/farbe.jpg'), flaeche: await b64('stoffe/flaeche.jpg') }, himmel: { kopf: await json('himmel/himmel.json'), name, licht: await b64(`himmel/${name}.rgbe`), bild: await b64(`himmel/${name}.jpg`) } }
}

/** Fetches a file that stueck() in buehne.js has stored. If it does not arrive, it is requested again: the browser lets no more than ten per second through. */
async function hole(s, paket) {
  const name = paket + '.roh'
  for (let i = 1; !s.dateien.has(name); i++) { if (i > 1000) throw new Error('frames do not come out of the browser'); if (i % 50 === 0) await s.seite.evaluate((n) => window.regie.gib(n), paket); await warte(10) }
  const d = s.dateien.get(name), roh = await readFile(await d.path()); s.dateien.delete(name)
  await Promise.all([d.delete(), s.seite.evaluate((n) => window.regie.erhalten(n), paket)]); return roh
}
/** Color per number for masken.mp4 so that a human can read the mask: 256 BGRA entries, as ffmpeg expects them after every pal8 frame. */
const palette = (n) => Buffer.from(Array.from({ length: 256 }, (_, i) => {
  const [y, u, v] = i ? [70 + 150 * Math.min(i, n) / n, 100 * Math.sin(i * 2.4), 100 * Math.cos(i * 2.4)] : [16, 0, 0], l = 1.164 * (y - 16)
  return [...[l + 2.017 * u, l - 0.392 * u - 0.813 * v, l + 1.596 * v].map((x) => Math.max(0, Math.min(255, Math.round(x)))), 255]
}).flat())

const PAKET = 2e8; let nummer = 0 // bytes per file from the browser, never more than that in memory there at once
async function rendereNach(s, ordner, { paesse = ['clay', 'tiefe', 'masken', 'effekte', 'licht', 'bewegung'], karte, farbe = { teile: 4, viel: 12 }, farbvideo = false } = {}) { // 4 partial exposures, indistinguishable from 36 after the video model; fast frames up to 12, otherwise ghost edges
  const { bilder, fps, dauer, groesse: [w, h] } = s.szene, wahl = karte ? { karte } : {}, [bw, bh] = [w, h].map((x) => Math.round(x / TEILER))
  const effekte = Object.values(s.szene.effekte), leuchtet = effekte.filter((e) => e.art === 'licht').map((e) => ({ ...e, linear: linear(e.farbe) }))
  if (farbvideo) paesse = [...paesse, 'rohfarbe'] // only the slots schnell, voll and leicht need the colored 3D video
  paesse = paesse.filter((p) => p === 'licht' ? leuchtet.length : p !== 'effekte' || effekte.length > leuchtet.length)
  // what only a later stage paints: the base gets every frame also without these shapes, and every effect except light its own depth
  const formen = effekte.filter((e) => e.art !== 'licht'), ohne = formen.some((e) => e.art === 'fest' && spaet(e)) ? paesse.filter((p) => /^(tiefe|masken|rohfarbe)/.test(p)) : [], tief = paesse.includes('effekte') ? formen.map((e) => 'effekt-' + e.id) : []
  paesse = [...paesse, ...ohne.map((p) => p + '-ohne'), ...tief]
  const licht = paesse.includes('licht') ? { datei: 'licht.mkv', max: +(lichtMax(leuchtet, bilder, fps) || 1).toPrecision(6), gamma: 2.2 } : null
  // raw frames per pass in one file, each at its place: computed from the last to the first
  const laenge = { clay: 4 * w * h, normalen: 4 * w * h, tiefe: w * h, masken: w * h, effekte: w * h, licht: 3 * w * h, bewegung: 4 * bw * bh, rohfarbe: 4 * w * h, 'rohfarbe-scharf': 4 * w * h }
  for (const p of ohne) laenge[p + '-ohne'] = laenge[p]
  for (const p of tief) laenge[p] = 4 * bw * bh
  const roh = {}, summen = Array.from({ length: bilder }, () => ({})), gelenke = [], optik = []
  const lege = async (bytes, plan) => { let ab = 0; for (const [p, i] of plan) { const d = bytes.subarray(ab, ab += laenge[p]); if (!/^(bewegung|rohfarbe)/.test(p)) summen[i][p] = sha(d); await roh[p].write(d, 0, d.length, i * d.length) } }
  let sicht, pans, kulissen, erg
  const x264 = ['-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'], genau = ['-c:v', 'ffv1', '-level', '3', '-fflags', '+bitexact', '-flags:v', '+bitexact'], bt709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
  const film = (name, format, mehr, ziel = name + '.mp4', masse = [w, h]) => ffmpeg(['-f', 'rawvideo', '-pix_fmt', format, '-s', masse.join('x'), '-framerate', String(fps), '-i', join(ordner, name + '.roh'), ...mehr, join(ordner, ziel)])
  const alles = async (p) => { const d = Buffer.alloc(bilder * laenge[p]); await roh[p].read(d, 0, d.length, 0); return d }
  try {
    for (const p of paesse) { roh[p] = await open(join(ordner, p + '.roh'), 'w+'); await roh[p].truncate(bilder * laenge[p]) } // frames without a light effect stay black
    erg = await mitBuehne(s, async (seite, bau, hier) => {
      const p = await pruefe(s, seite, bau), mal = { max: licht?.max, gamma: licht?.gamma, farbe: { rohfarbe: farbe, 'rohfarbe-scharf': { scharf: true, teile: 6 } }, bereich: p.tiefe_m }
      ;[sicht, kulissen, pans] = await seite.evaluate((d) => [window.regie.sicht(0), window.regie.kulissen([0, d / 2, d]), window.regie.kameras(Array.from({ length: 9 }, (_, i) => d * i / 8)).map((k) => k.pan)], dauer)
      if (paesse.some((p) => p.startsWith('rohfarbe')) && await seite.evaluate(() => window.regie.himmel) !== umgebung(s.szene).himmel) await seite.evaluate((v) => window.regie.ladeVorrat(v), await vorrat(s.szene))
      const viele = Math.max(4, Math.floor(PAKET / paesse.reduce((s, p) => s + laenge[p], 0))), holt = []
      for (let los = bilder; los > 0; los -= viele) { // the next packet is computed while the previous one goes to disk
        const paket = 'p' + nummer++, x = await seite.evaluate((x) => window.regie.stueck(...x), [paket, [Math.max(0, los - viele), los], [0, bilder], paesse, mal])
        for (const [i, g] of x.gelenke) gelenke[i] = g
        for (const [i, o] of x.optik) optik[i] = o
        await holt.at(-1); holt.push(hole(hier, paket).then((d) => lege(d, x.plan))); holt.at(-1).catch(() => {}) // reported below
      }
      await Promise.all(holt)
      await writeFile(join(ordner, 'bogen.png'), Buffer.from(await seite.evaluate((z) => window.regie.bogen(z), Array.from({ length: 6 }, (_, i) => dauer * i / 5)), 'base64'))
      return { ...p, ...(bau.kulissen ? { kulissen: bau.kulissen } : {}), karte: await seite.evaluate(() => window.regie.karte()) }
    }, wahl)
    await Promise.all(paesse.map(async (p) => { // travel per pixel and light sources are for python/linse.py, see optik.js
      if (p === 'clay' || p === 'normalen') await film(p, 'rgba', ['-vf', 'vflip', ...x264])
      else if (p === 'tiefe' || p === 'tiefe-ohne') await film(p, 'gray', x264)
      else if (p === 'masken-ohne') await writeFile(join(ordner, p + '.u8.gz'), await packe(await alles(p)))
      else if (tief.includes(p)) await film(p, 'gray16le', genau, p + '.mkv', [bw, 2 * bh])
      else if (p === 'masken') {
        const d = await alles(p), farben = palette(Math.max(1, Object.keys(s.szene.objekte).length + effekte.filter((e) => e.art === 'fest').length)), bunt = await open(join(ordner, 'bunt.roh'), 'w')
        const zip = packe(d).then((x) => writeFile(join(ordner, 'masken.u8.gz'), x)); await bunt.writev(Array.from({ length: bilder }, (_, i) => [d.subarray(i * w * h, (i + 1) * w * h), farben]).flat()); await bunt.close()
        await Promise.all([zip, film('bunt', 'pal8', x264, 'masken.mp4')])
      } else if (p === 'effekte') await writeFile(join(ordner, 'effekte.u8.gz'), await packe(await alles(p)))
      else if (p === 'licht') await film(p, 'rgb24', ['-pix_fmt', 'bgr0', ...genau], licht.datei)
      else if (p === 'bewegung') await Promise.all([film(p, 'gray16le', genau, 'bewegung.mkv', [bw, 2 * bh]), writeFile(join(ordner, 'optik.json'), JSON.stringify(optik) + '\n')])
      else await film(p, 'rgba', ['-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv', ...bt709, ...x264])
    }))
  } finally { await Promise.all(Object.values(roh).map((f) => f.close())) }
  for (const n of await readdir(ordner)) if (n.endsWith('.roh')) await rm(join(ordner, n))
  const leute = [...new Set(gelenke.flatMap((g) => Object.keys(g)))] // joints in the picture for python/abnahme.py
  if (leute.length) await writeFile(join(ordner, 'gelenke.json'), JSON.stringify({ objekte: Object.fromEntries(leute.map((id) => { const namen = Object.keys(gelenke.find((g) => g[id])[id]); return [id, { namen, bilder: gelenke.map((g) => namen.map((n) => g[id]?.[n] ?? [0, 0, 0])) }] })) }) + '\n')
  delete erg.ansicht // only for the cut, see film.js
  const bericht = { name: s.szene.name, kennung: s.kennung, bildsumme: sha(JSON.stringify(summen)), bilder: s.szene.bilder, fps: s.szene.fps, groesse: s.szene.groesse, hinweise: [...s.hinweise, ...gangHinweis(s.szene)], ...erg }
  await writeFile(join(ordner, 'szene.json'), s.text)
  await writeFile(join(ordner, 'bericht.json'), JSON.stringify(bericht, null, 2) + '\n')
  const plan = auftrag(s.szene, sicht, pans, kulissen); for (const e of plan.effekte) if (tief.includes('effekt-' + e.id)) e.tiefe = `effekt-${e.id}.mkv`
  const dateien = { tiefe: 'tiefe-ohne.mp4', masken: 'masken-ohne.u8.gz', rohfarbe: 'rohfarbe-ohne.mp4', 'rohfarbe-scharf': 'rohfarbe-scharf-ohne.mp4' }
  await writeFile(join(ordner, 'auftrag.json'), JSON.stringify({ name: s.szene.name, seed: s.szene.seed, fps: s.szene.fps, bilder: s.szene.bilder, groesse: s.szene.groesse, masken: 'masken.u8.gz', ...(leute.length ? { gelenke: 'gelenke.json' } : {}), fluss: bericht.fluss, ...(paesse.includes('effekte') ? { effektmasken: 'effekte.u8.gz' } : {}), ...(licht ? { licht } : {}), ...(tief.length && erg.tiefe_m ? { tiefe_m: erg.tiefe_m } : {}), ...(ohne.length ? { ohne: Object.fromEntries(ohne.map((p) => [p, dateien[p]])) } : {}), ...plan }, null, 2) + '\n')
  return bericht
}
