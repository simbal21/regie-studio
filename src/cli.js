#!/usr/bin/env node
// Command line of regie: check and render scenes and films, list shapes, build own things.
// Usage: node src/cli.js <command> <file.json>   (without arguments: help)
import { writeFile, mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { LTX, VORGABE } from './pruefung/kosten.js' // without packages, so it also works before "npm install"
// "bereit" must also run before "npm install", that is why everything else is loaded only after it
const lade = async (m) => process.argv[2] === 'bereit' ? {} : import(m).catch(async (e) => {
  const klar = (await import('./bereit.js')).klartext(e)
  if (!klar) throw e
  console.error(klar); process.exit(1)
})
const { dingZeilen, WORT } = await lade('./pruefung/meldungen.js')
const { alsText } = await lade('./szene/fahrten.js')
const { filmKosten, kostenText } = await lade('./pruefung/kosten.js')
const { budgetText } = await lade('./pruefung/schnittpruefung.js')
const { oeffne, mitBuehne, pruefe, rendere, SzenenFehler, WURZEL, formenListe, formenBild, dingAnsicht } = await lade('./engine/lauf.js')
const { oeffneFilm, pruefeFilm, rendereFilm, schneideFilm, allesFilm, achsenHinweise, liesRueckmeldung, rueckmeldungText, profilVon } = await lade('./film/film.js')

const HILFE = `regie <command> <scene.json>
  bereit    what is still missing on this machine, with the next command (stages: engine video bewegung, optional video-ltx23, video-ltx25, video-wan)
  pruefe    findings in numbers, estimated compute time and an overview image, about 3 seconds
  rendere   plus clay, depth, masks, job and report in ausgabe/<name>/<hash>/
            --farbvideo (also with film rendere) only for the slots schnell, voll, leicht: also renders the coloured 3D video
  wege      positions of the walking figures at 30 frames/s as JSON, for python/bewegung.py
  kamera    print camera moves as finished keys, for further editing (second number: only every n seconds)
  formen    all available shapes, with a search word including width × height × depth. --bild <search> shows them as an image
  ding      build a thing you wrote (dinge/<name>.js), check it and show it from all sides: ding <file.js> [seconds] ['{"tempo": 1}']

regie film <command> <film.json>
  pruefe    the whole film on one page: most important first, where more shape pays and where one sentence is enough.
            --ausfuehrlich shows every shot with all notes
  rendere   every shot like rendere, only those without a finished run of the same hash
  brett     storyboard before the video: brett.html to view and answer, brett.png as overview
  bewegen   natural motion of everyone walking, once per action (GPU, about 1 min per figure)
  animatic  the whole film grey and moving, cut together: animatic.mp4, seconds per shot
  toene     sound list: when steps, hits, grips, pass-bys and effects are heard in the film, with side and distance. Seconds, no model
  blickwinkel  camera suggestions for a shot or a stretch of time, measured, as finished lines: film blickwinkel <film.json> <id|from..to> [subject]
  notizen   print a note block copied from the storyboard, per shot (file after it, else standard input)
  schnitt   cut list and film.mp4 from the finished videos into ausgabe/<name>/
  abnahme   check finished videos against the engine: wrong limbs, invented people and things, jumps, speed
  alles     up to film.mp4: check, natural motion, engine, one LTX pass, acceptance check, light and lens,
            cut. Resumable. Switches: --entwurf (half size, first part of the same pass),
            --gesicht, --gross (upscale, only for very large output),
            --profil ltx23|ltx25 (the one pass with LTX-2.3 or LTX-2.5, default ${LTX[VORGABE]}),
            --profil leicht|schnell|voll (slots for other or several models from the coloured 3D video. leicht or wan:
            only the small model, without LTX). Both also as "profil" in the film`
const zeige = (b) => {
  for (const x of b.befunde) console.log(`${WORT[x.stufe]} ${x.art} [${x.wo}] ${x.text}`)
  for (const [id, m] of Object.entries(b.bewegung)) console.log(`MOTION [${id}] ` + Object.entries(m).map(([k, v]) => k + '=' + v).join(' '))
  for (const z of b.fahrplan ?? []) console.log(z)
  if (b.budget) console.log(budgetText(b.budget, b.budget.rhythmus))
  if (b.kosten) console.log(kostenText(b.kosten))
  const [f, w] = ['fehler', 'warnung'].map((s) => b.befunde.filter((x) => x.stufe === s).length)
  console.log(`${f} errors, ${w} warnings`)
  return f ? 2 : 0
}
/** The folder holding ausgabe/. If the film lies in a szenen/ outside regie, it is the folder next to it, as with the plugin over MCP: otherwise one does not find what the other computed. */
function heim(pfad) {
  if (process.env.REGIE_ORDNER) return resolve(process.env.REGIE_ORDNER)
  const ordner = dirname(resolve(pfad)) + '/', i = ordner.lastIndexOf('/szenen/')
  return i > 0 && !ordner.startsWith(WURZEL + '/') ? ordner.slice(0, i) : WURZEL
}
async function film(was, pfad, schalter, rest, profil) {
  const wurzel = heim(pfad)
  const f = await oeffneFilm(pfad, { wurzel })
  let code = 0
  const kopf = (e, zusatz = '', hinweise = e.lauf.hinweise) => { console.log(`== ${e.id}${zusatz}`); hinweise.forEach((h) => console.log('NOTE ' + h)) }
  if (was === 'notizen') {
    const quelle = process.argv.slice(2).filter((x) => !x.startsWith('--'))[3]
    console.log(rueckmeldungText(liesRueckmeldung(readFileSync(quelle ?? 0, 'utf8'), f)))
    return 0
  }
  if (was === 'brett') {
    const b = await (await import('./film/brett.js')).brett(f)
    b.hinweise.forEach((h) => console.log('NOTE ' + h))
    for (const x of b.befunde) console.log(`${WORT[x.stufe]} ${x.einstellung} ${x.art} [${x.wo}] ${x.text}`)
    console.log(`${b.sekunden.toFixed(1)} s film, about ${Math.round(b.rechnen / 60)} min of video still to compute\n${b.ziel}\n${b.bild}`)
    return 0
  }
  if (was === 'blickwinkel') {
    const { blickwinkel, satzZeile } = await import('./szene/blickwinkel.js'), b = await blickwinkel(pfad, rest[0], rest[1], { wurzel })
    console.log(`"${b.motiv}" ${b.von} to ${b.bis} s, best of ${b.alle}:\n${b.beste.map(satzZeile).join('\n')}\n${b.bild}`)
    return 0
  }
  if (was === 'animatic') {
    const { plan, ziel } = await (await import('./film/animatic.js')).animatic(f, (z) => console.log(z))
    plan.hinweise.forEach((h) => console.log('NOTE ' + h))
    for (const t of plan.teile) console.log(`${t.start_s.toFixed(2)} s  ${t.id}  ${t.uebergang.art}  ${(t.bilder / f.fps).toFixed(2)} s`)
    console.log(`${plan.sekunden} s\n${ziel}`)
    return 0
  }
  if (was === 'toene') {
    const m = await import('./film/toene.js'), b = await m.toene(f)
    b.hinweise.forEach((h) => console.log('NOTE ' + h)); m.toeneZeilen(b).forEach((z) => console.log(z)); console.log(b.ziel)
    return 0
  }
  const gpu = { sperre: process.env.REGIE_SPERRE || join(WURZEL, 'ausgabe', 'video.lock'), gehalten: !!process.env.REGIE_SPERRE_GEHALTEN }, melde = (zeile) => console.log(zeile)
  const bewege = async (wahl) => (await import('./film/bewegen.js')).bewege(pfad, { melde, wurzel, ...wahl })
  if (was === 'bewegen') { await bewege(gpu); return 0 }
  if (was === 'abnahme') {
    const { abnahmeDa, alsZeilen, nimmAb } = await import('./pruefung/abnahme.js'), { liesStand, neuestes, rechenlauf } = await import('./film/film.js')
    if (!abnahmeDa()) throw new SzenenFehler(['depth model for the acceptance check is missing, "bereit" names the command'])
    for (const e of f.einstellungen) {
      if (e.video !== undefined) { console.log(`[${e.id}] own video, not checked`); continue }
      const ordner = (await rechenlauf(f, e)).ordner, { profil = f.profil } = await liesStand(f, e), video = await neuestes(ordner, f.profil, profil).catch(() => null)
      if (!video) { console.log(`[${e.id}] no video yet`); continue }
      const a = await nimmAb(ordner, video)
      alsZeilen(a, `[${e.id}]`).forEach((z) => console.log(z))
      if (!a.bestanden) code = 2
    }
    return code
  }
  if (was === 'schnitt' || was === 'alles') {
    const { plan, ziel } = was === 'schnitt' ? await schneideFilm(f) : await allesFilm(f, { ...Object.fromEntries(schalter.map((x) => [x.slice(2), true])), profil, ...gpu, vorher: async (bank, zeiten) => await bewege({ bank, zeiten }) && oeffneFilm(pfad, { wurzel }) }, melde)
    plan.hinweise.forEach((h) => console.log('NOTE ' + h))
    for (const t of plan.teile) console.log(`${t.start_s.toFixed(2)} s  ${t.id}  ${t.uebergang.art}  ${t.bilder} frames`)
    console.log(`${plan.bilder} frames, ${plan.sekunden} s\n${ziel}`)
    if (was === 'alles') console.log('DONE ' + ziel)
    return 0
  }
  const teile = [], dazu = (e, b) => { code = zeige(b) || code; console.log(e.ordner); if (e.video === undefined) teile.push({ id: e.id, ...e.lauf.szene, von: e.von, bis: e.bis, gekuerzt: e.uhr?.gekuerzt, kosten: b.kosten }) }
  if (was === 'pruefe' && !schalter.includes('--ausfuehrlich')) {
    const { filmKurz } = await import('./pruefung/meldungen.js'), je = []; await pruefeFilm(f, (e, b) => { je.push({ id: e.id, ordner: e.ordner, hinweise: e.lauf.hinweise, bericht: b }); if (e.video === undefined) teile.push({ id: e.id, ...e.lauf.szene, von: e.von, bis: e.bis, gekuerzt: e.uhr?.gekuerzt, kosten: b.kosten }) })
    filmKurz(je, { gefuellt: f.gefuellt, hinweise: await achsenHinweise(f), kosten: filmKosten(teile, f.profil), profil: f.profil }).forEach((z) => console.log(z))
    return je.some((t) => t.bericht.befunde.some((b) => b.stufe === 'fehler')) ? 2 : code
  }
  if (was === 'pruefe') await pruefeFilm(f, (e, b) => { kopf(e); dazu(e, b) })
  else await rendereFilm(f, (e, b, neu) => { kopf(e, neu ? ' rendered' : ' unchanged', b.hinweise); dazu(e, b) }, { farbvideo: schalter.includes('--farbvideo') })
  const k = filmKosten(teile, f.profil); if (k) console.log(k)
  for (const h of await achsenHinweise(f)) console.log('NOTE ' + h)
  return code
}
for (const [s, code] of [['SIGTERM', 143], ['SIGHUP', 129]]) process.on(s, () => process.exit(code)) // Playwright catches both as long as a browser is open: without this the film would keep running after "stopp"
const argumente = process.argv.slice(2), nr = argumente.indexOf('--profil'), profil = nr < 0 ? undefined : argumente.splice(nr, 2)[1] ?? '', schalter = argumente.filter((x) => x.startsWith('--'))
const [befehl, pfad, filmPfad, ...rest] = argumente.filter((x) => !x.startsWith('--'))
try {
  if (befehl === 'bereit') process.exitCode = await (await import('./bereit.js')).befehl(argumente.slice(1))
  else if (befehl === 'film') {
    if (!['pruefe', 'rendere', 'brett', 'animatic', 'toene', 'bewegen', 'blickwinkel', 'notizen', 'abnahme', 'schnitt', 'alles'].includes(pfad) || !filmPfad || (nr >= 0 && (pfad !== 'alles' || !profilVon(profil))) || schalter.some((x) => !({ alles: ['--entwurf', '--gesicht', '--gross'], rendere: ['--farbvideo'], pruefe: ['--ausfuehrlich'] }[pfad] ?? []).includes(x))) { console.log(HILFE); process.exitCode = 1 }
    else {
      try { (await import('./bereit.js')).verbinde() } catch (e) { console.error('data folder: ' + e.message) } // REGIE_DATEN also applies without a previous "bereit"
      process.exitCode = await film(pfad, filmPfad, schalter, rest, profil)
    }
  } else if (befehl === 'formen' && schalter.includes('--bild')) {
    const ziel = join(WURZEL, 'ausgabe', 'formen', (pfad ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png'), b = await formenBild(pfad)
    await mkdir(join(WURZEL, 'ausgabe', 'formen'), { recursive: true }); await writeFile(ziel, b); console.log(ziel)
  } else if (befehl === 'formen') console.log(formenListe(pfad) || `no shape contains "${pfad}"`)
  else if (befehl === 'ding' && pfad) {
    const b = await dingAnsicht(pfad, { ...(filmPfad ? { sekunden: Number(filmPfad) } : {}), ...(rest[0] ? { werte: JSON.parse(rest[0]) } : {}) }), ordner = join(WURZEL, 'ausgabe', 'dinge')
    await mkdir(ordner, { recursive: true }); await writeFile(join(ordner, b.name + '.png'), b.png)
    dingZeilen(b).forEach((z) => console.log(z)); console.log(join(ordner, b.name + '.png'))
    if (b.hinweise.some((h) => h.schwer)) process.exitCode = 2
  } else if (!['pruefe', 'rendere', 'wege', 'kamera'].includes(befehl) || !pfad) { console.log(HILFE); process.exitCode = 1 }
  else if (befehl === 'kamera') console.log(alsText((await oeffne(pfad)).szene.kamera, Number(filmPfad ?? 0)))
  else if (befehl === 'wege') {
    const s = await oeffne(pfad), { handlung, dauer, fps } = s.szene, bilder = Math.ceil((handlung ?? dauer) * 30) + 2 // only the stage does slow motion
    console.log(JSON.stringify({ fps, bilder: handlung ? Math.ceil(handlung * fps) + 2 : s.szene.bilder, wege: await mitBuehne(s, (seite) => seite.evaluate((n) => window.regie.wege(30, n), bilder)) }))
  } else {
    const s = await oeffne(pfad), ordner = join(WURZEL, 'ausgabe', s.szene.name, s.kennung)
    if (befehl === 'pruefe') {
      s.hinweise.forEach((h) => console.log('NOTE ' + h))
      await mkdir(ordner, { recursive: true })
      process.exitCode = zeige(await mitBuehne(s, async (seite, bau) => {
        const p = await pruefe(s, seite, bau)
        await writeFile(join(ordner, 'bogen.png'), Buffer.from(await seite.evaluate((z) => window.regie.bogen(z), Array.from({ length: 6 }, (_, i) => s.szene.dauer * i / 5)), 'base64'))
        return p
      }))
    } else {
      const b = await rendere(s, ordner, { farbvideo: schalter.includes('--farbvideo') })
      b.hinweise.forEach((h) => console.log('NOTE ' + h)); process.exitCode = zeige(b)
    }
    console.log(ordner)
  }
} catch (e) {
  if (e instanceof SzenenFehler) { e.liste.forEach((x) => console.error('ERROR ' + x)); process.exitCode = 2 } else process.exitCode = 1
  const klar = (await import('./bereit.js')).klartext(e)
  if (klar) console.error(klar)
  else if (!(e instanceof SzenenFehler)) throw e
}