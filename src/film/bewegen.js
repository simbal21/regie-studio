// Natural motion once per action, not per shot: Kimodo computes every walking figure of a scene over the whole clock, all cameras see the same one.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { RANG } from './dienst.js'
import { fuehrung, lade, natuerlich } from '../szene/format.js'
import { baueFilm, modelleAus, werkbank, wirf, zugleich } from './film.js'
import { entfalte } from '../szene/kurz.js'
import { liesCode } from '../szene/code.js'
import { CODE, kenneCode } from '../szene/formen.js'
import { FORMEN, SzenenFehler, WURZEL, liesRoh } from '../engine/lauf.js'

/** What defines the posed figure, including where it looks and what it holds. */
const gestellt = (id, szene) => { const { fuehrung: _, tags: __, besetzung: ___, ...o } = szene.objekte[id], ziele = [o.schaut ?? []].flat().map((x) => x?.ziel ?? x).filter((x) => typeof x === 'string').map((x) => x.split('.')[0])
  return JSON.stringify([fuehrung(szene.objekte[id]), o.form, o.weg, o.ort, o.blick, o.pose, o.gelenke, o.groesse, o.kippen, o.rollen, o.schaut, o.leben, szene.momente, Object.entries(szene.objekte).filter(([k, x]) => ziele.includes(k) || x.an === id).map(([k, x]) => [k, x.form, x.ort, x.weg, x.an, x.teil, x.groesse, x.von, x.bis])]) }
/** Does the scene's motion also apply to this shot's character? A shot may lead it differently or, if poses are fixed points, place it differently, then it does not. */
const passt = (id, e, h) => { const o = e.objekte[id], s = h.gestellt.objekte[id]; return ['erzeugen', 'posen'].includes(fuehrung(o)) && (![fuehrung(o), fuehrung(s)].includes('posen') || gestellt(id, e) === gestellt(id, h.gestellt)) }
/** The scene does not know the shot's camera. The engine turns the head toward it during playback, in the fixed points it stays free. */
const ohneKamera = (schaut) => Array.isArray(schaut) ? schaut.map((x) => x?.ziel === 'kamera' ? { ...x, ziel: null } : x) : schaut === 'kamera' ? undefined : schaut
/** Per scene: the whole action without camera, who walks in it, and where its motion lies. The key depends only on what determines the motion. Who walks is decided by the same rule as in the engine. */
export function handlungen(roh, ordner) {
  if (!roh.szenen) return {}
  return Object.fromEntries(Object.keys(roh.szenen).map((name) => { // a window holds at most 20 s, bewegung.py still reads the paths over the whole clock
    const [e] = baueFilm({ ...roh, einstellungen: [{ id: 'ganz', szene: name, von: 0, bis: Math.min(roh.szenen[name].sekunden, 20), kamera: { schluessel: [{ t: 0, ort: [0, 3, 12], ziel: [0, 1, 0], mm: 24 }] } }] }).einstellungen
    const szene = entfalte(e.szene, []), ganz = lade(structuredClone(e.szene), { formen: FORMEN, bewegungen: {} }).szene
    const leute = Object.keys(szene.objekte).filter((id) => ganz ? !!ganz.objekte[id] && natuerlich(ganz.objekte[id]) : /^person\./.test(szene.objekte[id].form) && szene.objekte[id].weg?.length > 1) // if it does not load them, bewegung.py names the reason
    const lage = Object.entries(szene.objekte).map(([id, { form, ort, weg, an, auf, teil, groesse, von, bis }]) => [id, form, ort, weg, an, auf, teil, groesse, von, bis]) // where someone looks and what they reach for
    const kern = leute.map((id) => { const { weg, groesse, tags, form, ort, blick, pose, gelenke, schaut, leben: regung } = szene.objekte[id], posen = fuehrung(ganz?.objekte[id] ?? szene.objekte[id]) === 'posen'; return [id, form, weg, groesse, (tags ?? []).filter((t) => t.art === 'handlung'), ...(posen ? [{ ort, blick, pose, gelenke, schaut, regung, lage, leben: szene.leben, stoesse: szene.stoesse, seed: szene.seed }] : [])] }) // only with poses does the motion also depend on the set figure
    const gestellt = structuredClone(szene); if (!szene.objekte.kamera) for (const id of leute) if (fuehrung(szene.objekte[id]) === 'posen') szene.objekte[id].schaut = ohneKamera(szene.objekte[id].schaut)
    return [name, { szene, gestellt, leute, ordner: join(ordner, 'bewegung', name + '-' + createHash('sha256').update(JSON.stringify([kern, szene.momente, szene.sekunden])).digest('hex').slice(0, 10)) }]
  }))
}

/** Puts finished motions into the shots (before opening). Whoever got none (.ohne.json) stays as set in every shot, else "alles" would recompute it per shot and differently at every cut. */
export function setzeBewegungen(roh, einstellungen, ordner, basis) {
  if (!einstellungen.some((e) => e.uhr && e.natuerlich)) return
  const h = handlungen(roh, ordner)
  for (const e of einstellungen) for (const id of (e.uhr && e.natuerlich && h[e.uhr.szene]?.leute) || []) {
    const { ordner: wo } = h[e.uhr.szene], datei = join(wo, id + '.json'), o = e.szene.objekte?.[id]
    if (o && !existsSync(datei) && ohneBewegung(wo).includes(id) && passt(id, entfalte(e.szene, []), h[e.uhr.szene])) o.fuehrung = 'exakt'
    if (o && existsSync(datei) && passt(id, entfalte(e.szene, []), h[e.uhr.szene])) Object.assign(o, fuehrung(entfalte(e.szene, []).objekte[id]) === 'posen' ? { fuehrung: 'posen' } : {}, { bewegung: relative(basis, datei) }) // a shot may set the same character exactly. "posen" is often stated nowhere, and with the file alone "erzeugen" would apply
  }
}

const ohneBewegung = (ordner) => { try { return JSON.parse(readFileSync(join(ordner, '.ohne.json'), 'utf8')) } catch { return [] } }

/** Writes the action as its own scene to ordner: finished motions come along, tag images are not needed for motion. orte: as in oeffne() in lauf.js. */
export async function schreibeHandlung(szene, basis, ordner, orte = []) {
  const s = JSON.parse(JSON.stringify(szene)); let n = 0
  for (const o of Object.values(s.objekte)) {
    if (typeof o.bewegung === 'string') { // same limit as datei() in lauf.js: only relative paths within project or film folder
      const voll = resolve(basis, o.bewegung), innen = (w) => { const r = relative(w, voll); return r && !r.startsWith('..') && !isAbsolute(r) }
      if (isAbsolute(o.bewegung) || ![basis, WURZEL, ...orte].some(innen)) throw new Error(`bewegung "${o.bewegung}" is outside the project`)
      await copyFile(voll, join(ordner, `fertig-${n}.json`)); o.bewegung = `fertig-${n++}.json`
    }
    if (o.form?.startsWith('code.') && CODE[o.form.slice(5)]) (s.code ??= {})[o.form.slice(5)] = CODE[o.form.slice(5)].text // the copy no longer lies next to dinge/
    for (const t of [o.tags ?? []].flat()) if (t && typeof t === 'object') delete t.bilder
  }
  const datei = join(ordner, s.name + '.json')
  await writeFile(datei, JSON.stringify(s)); return datei
}

const lies = (pfad, sonst) => readFile(pfad, 'utf8').then(JSON.parse).catch(() => sonst)

/**
 * Computes what is missing for every scene where a shot wants natural motion, all through the same background process as "film alles": the model loads once, same lock.
 * bank: external workbench, stays open. zeiten: for zeitbericht in film.js. Returns true if there are new motions: then reopen the film.
 */
export async function bewege(pfad, { melde = () => {}, versuche = 3, wurzel = WURZEL, bank, zeiten = [], ...wahl } = {}) {
  const { roh } = await liesRoh(pfad), offen = []
  if (!roh.szenen) return false
  kenneCode(await liesCode(roh, dirname(resolve(pfad)), FORMEN, []))
  const ordner = join(wurzel, 'ausgabe', roh.name), gerechnet = baueFilm(roh).einstellungen.filter((e) => e.uhr && e.natuerlich && e.video === undefined), gewollt = new Set(gerechnet.map((e) => e.uhr.szene))
  const frei = (name, id, h) => gerechnet.some((e) => { const s = e.uhr.szene === name && entfalte(e.szene, []); return s && s.objekte[id] && passt(id, s, h) }) // if every shot sets it exactly, nobody needs it
  for (const [name, h] of Object.entries(handlungen(roh, ordner))) {
    if (!gewollt.has(name)) { melde(`[${name}] no shot wants natural motion`); continue }
    const ohne = await lies(join(h.ordner, '.ohne.json'), []), leute = h.leute.filter((id) => frei(name, id, h)), fehlt = leute.filter((id) => !ohne.includes(id) && !existsSync(join(h.ordner, id + '.json')))
    if (fehlt.length) { offen.push({ name, h, fehlt, ohne }); continue }
    if (leute.length) zeiten.push({ id: name, name: 'bewegung', vorhanden: true, ...await lies(join(h.ordner, '.zeit.json'), {}) })
    melde(`[${name}] ${leute.length ? 'motion already there' : 'no figure needs natural motion'}`)
  }
  if (!offen.length) return false
  if (modelleAus()) throw new SzenenFehler(['The models are switched off (modelle/.aus or REGIE_MODELLE=aus), natural motion is still missing: ' + offen.map((o) => `${o.name} (${o.fehlt.join(', ')})`).join(', ')])
  const gpu = bank ?? werkbank({ name: roh.name, ordner }, { ...wahl, melde }), schief = [], dach = join(ordner, 'bewegung')
  try {
    await gpu.belege() // only with the lock is the temporary folder ours
    await zugleich(offen, async ({ name, h, fehlt, ohne }, i) => {
      const tmp = join(dach, '.neu-' + name), z = {}
      if (dirname(tmp) !== dach) throw new Error('temp folder is not inside ' + dach) // it gets deleted
      try {
        await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true }); await mkdir(h.ordner, { recursive: true })
        const datei = await schreibeHandlung(h.szene, dirname(resolve(pfad)), tmp, [join(wurzel, 'ausgabe')])
        const zeilen = await gpu.rechne('bewegung.py', [datei, '--versuche', String(versuche)], `[${name}] bewegung`, RANG.bewegung - i / 1000, tmp, z)
        zeilen.filter((t) => /seed|stays|sliding|pose|through the head/.test(t)).forEach((t) => melde(`[${name}] ${t}`))
        for (const id of fehlt) await rename(join(tmp, 'bewegungen', `${h.szene.name}-${id}.json`), join(h.ordner, id + '.json')).catch(() => { ohne.push(id); melde(`NOTE [${name}] ${id}: no natural motion came out, the simple gait stays`) })
        if (ohne.length) await writeFile(join(h.ordner, '.ohne.json'), JSON.stringify(ohne)) // otherwise every call computes the same scene again
        await writeFile(join(h.ordner, '.zeit.json'), JSON.stringify({ sekunden: +z.sekunden.toFixed(1) }))
        zeiten.push({ id: name, name: 'bewegung', ...z })
        melde(`[${name}] bewegung: ${z.sekunden.toFixed(1)} s (${fehlt.join(', ')})`)
      } catch (x) { if (!(x instanceof SzenenFehler)) throw x; if (x.angehalten) wirf([x]); schief.push(x) } finally { await rm(tmp, { recursive: true, force: true }) }
    }, undefined, gpu.parallel ? offen.length : 1)
    wirf(schief)
  } finally { if (!bank) await gpu.gibFrei() }
  return true
}
