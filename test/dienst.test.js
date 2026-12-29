// python/dienst.py with stand-in models (test/ersatzkern.py): order, priority, pausing, hard end, film and MCP.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, readdirSync, utimesSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import * as dienst from '../src/film/dienst.js'
import { gibFrei, halter, nimm } from '../src/film/sperre.js'
import { LTX, VORGABE } from '../src/pruefung/kosten.js'
import { oeffneFilm, rendereFilm, zeitbericht, miss } from '../src/film/film.js'

const WURZEL = fileURLToPath(new URL('..', import.meta.url)), PY = join(WURZEL, '.venv-video/bin/python')
const ohne = !existsSync(PY) ? 'environments missing' : false
const ohneBewegung = ohne || (existsSync(join(WURZEL, '.venv/bin/python')) ? false : 'environment for motion missing')
const schlaf = (ms) => new Promise((ja) => setTimeout(ja, ms))
async function bis(was, tu, s = 30) { for (let i = 0; i < s * 20; i++) { const x = await tu(); if (x) return x; await schlaf(50) } assert.fail('kam nie: ' + was) }
const prozesse = (dir) => execFileSync('ps', ['-axww', '-o', 'pid=,command=']).toString().split('\n').filter((z) => z.includes(dir) && /python|ffmpeg/i.test(z))
const kinder = (pid) => { try { return execFileSync('pgrep', ['-P', String(pid)]).toString().trim().split('\n').filter(Boolean).map(Number) } catch { return [] } }
const lebt = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

/** Own folder with a film of four short shots, two of them at the same place. */
function probe({ dauer = 0.15, einstellungen, mehr = {}, umwelt = {}, durchgefallen = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'regie-dienst-')), sperre = join(dir, 'video.lock'), pfad = join(dir, 'film.json')
  const env = { ...umwelt, REGIE_DIENST: '1', REGIE_ERSATZ: join(WURZEL, 'test/ersatzkern.py'), REGIE_ERSATZ_LOG: join(dir, 'log.jsonl'), REGIE_ERSATZ_DAUER: String(dauer), REGIE_SPERRE: sperre, REGIE_ORDNER: dir }
  const roh = {
    name: 'probe', groesse: [256, 256],
    welt: { sekunden: 1, stil: 'film still', ort: 'a square', objekte: { kiste: { form: 'prim.cube', tags: [{ text: 'a crate' }] } }, kamera: { schluessel: [{ ort: [0, 1.3, 4], ziel: [0, 0.5, 0] }] } },
    einstellungen: einstellungen ?? [{ id: 'a' }, { id: 'b', sekunden: 1.3 }, { id: 'c', ort: 'a kitchen' }], profil: 'schnell', ...mehr
  }
  const schreibe = () => writeFileSync(pfad, JSON.stringify(roh))
  schreibe()
  // The stand-in video is a test pattern and would fail every real acceptance check, so there would always be a second take
  // failed: pattern for videos with wrong people, so "b-.*-s1-" only fails in the first take
  env.REGIE_ABNAHME_PYTHON = join(dir, 'pruefer.js'); writeFileSync(env.REGIE_ABNAHME_PYTHON, `#!/usr/bin/env node
const fs = require('node:fs'), video = process.argv[4], fremd = ${JSON.stringify(durchgefallen)}.filter((m) => new RegExp(m).test(video))
fs.appendFileSync(${JSON.stringify(join(dir, 'pruefungen.txt'))}, video + '\\n')
fs.writeFileSync(process.argv[6], JSON.stringify({ bestanden: !fremd.length, befunde: fremd.map(() => ({ art: 'mensch_zuviel', schwere: 3, von: 0, bis: 1, ort: null, text: 'Fremder' })), zahlen: {} })); process.exit(fremd.length ? 4 : 0)
`, { mode: 0o755 })
  const pruefungen = () => existsSync(join(dir, 'pruefungen.txt')) ? readFileSync(join(dir, 'pruefungen.txt'), 'utf8').trim().split('\n') : []
  const log = () => existsSync(env.REGIE_ERSATZ_LOG) ? readFileSync(env.REGIE_ERSATZ_LOG, 'utf8').trim().split('\n').map((z) => JSON.parse(z)) : []
  /** "film <was>" as its own process, the way a person starts it. */
  const ruf = (was, ...schalter) => {
    const kind = spawn(process.execPath, [join(WURZEL, 'src/cli.js'), 'film', was, pfad, ...schalter], { env: { ...process.env, ...env, REGIE_VIDEO_PYTHON: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
    const x = { kind, aus: '', ende: new Promise((ja) => kind.on('close', (code, signal) => ja(code ?? signal))) }
    for (const s of [kind.stdout, kind.stderr]) s.setEncoding('utf8').on('data', (d) => { x.aus += d })
    return x
  }
  const alles = (...schalter) => ruf('alles', ...schalter)
  const weg = async () => { const d = await dienst.lebender(sperre); if (d) try { process.kill(d.pid, 'SIGTERM') } catch {} ; await schlaf(300); rmSync(dir, { recursive: true, force: true }) }
  return { dir, sperre, roh, schreibe, log, pruefungen, ruf, alles, env, weg, ordner: join(dir, 'ausgabe/probe') }
}

test('Time report: loading counts once, acceptance runs alongside, gaps make it incomplete', () => {
  const z = [{ name: 'rendern', sekunden: 5 }, { name: 'video', sekunden: 100, laden: 20 }, { name: 'video', sekunden: 50, vorhanden: true }, { name: 'abnahme', sekunden: 30 }, { name: 'schnitt', sekunden: 10 }]
  const b = zeitbericht(z, 10, 140)
  assert.equal(b.zusammen, 185)
  assert.equal(b.je_30_s, (5 + 150 + 10) * 3 + 20)
  assert.ok(b.vollstaendig && b.text.some((t) => /video 2x 150 s \(1 from earlier runs\)/.test(t)) && b.text.some((t) => /in parallel: abnahme/.test(t)))
  const c = zeitbericht([...z, { name: 'gross', vorhanden: true }], 10, 1)
  assert.ok(!c.vollstaendig && c.text.some((t) => /incomplete/.test(t)))
})

const folge = (e) => e.map((x) => x.was === 'stufe' ? 'umwelt' : x.was === 'oberflaeche' ? x.was : null).filter((x, i, alle) => x && x !== alle.slice(0, i).findLast(Boolean))
const geladen = (e) => e.filter((x) => x.was === 'laden').map((x) => x.modell)

test('Film through the chain: first all through the environment stage, then all through the surface stage, each model and each text model once', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ dauer: 1, mehr: { look: 'vergilbt' }, umwelt: { REGIE_RECHNER_GB: '48' } }), stand = join(p.ordner, 'film-stand.mp4'), fertigeUmwelt = () => p.log().filter((x) => x.was === 'ergebnis').length
  try {
    const l = p.alles()
    await bis('erste Umwelt', () => { assert.ok(!existsSync(join(p.ordner, '.stand')) || fertigeUmwelt() === 3, 'no intermediate cut before the environment stage ends'); return fertigeUmwelt() === 3 })
    await bis('Zwischenstand', () => existsSync(stand)); assert.equal(miss(stand, 24).bilder, 25 + 33 + 25)
    assert.equal(await l.ende, 0, l.aus)
    assert.equal(l.aus.match(/Film so far/g).length, 1); assert.ok(!existsSync(stand) && !readdirSync(p.ordner).includes('.stand'))
    const e = p.log(), erste = e.findIndex((x) => x.was === 'stufe')
    assert.deepEqual(folge(e), ['umwelt', 'oberflaeche']); assert.deepEqual(geladen(e), ['video', 'wan'])
    assert.deepEqual(e.find((x) => x.was === 'laden' && x.modell === 'wan').daneben, ['video'], 'from 40 GB on both stay loaded')
    for (const was of ['stufe', 'oberflaeche']) assert.deepEqual([...new Set(e.filter((x) => x.was === was).map((x) => x.lauf.match(/probe-(\w)/)[1]))], ['a', 'b', 'c'])
    // Two places and a crate: three texts per model, all before the first computing and also for the second stage
    assert.deepEqual(e.slice(0, erste).filter((x) => x.was === 'textmodell').map((x) => x.modell).sort(), ['video', 'wan'])
    assert.equal(e.filter((x) => x.was.startsWith('text')).length, e.slice(0, erste).filter((x) => x.was.startsWith('text')).length)
    const z = JSON.parse(readFileSync(join(p.ordner, 'zeiten.json'))), anzahl = (n) => z.schritte.find((s) => s.name === n)?.anzahl
    assert.deepEqual([anzahl('rendern'), anzahl('umwelt'), anzahl('video'), anzahl('abnahme')], [3, 3, 3, 3]); assert.ok(z.vollstaendig && z.laden > 0)
    assert.deepEqual(p.pruefungen().map((v) => v.match(/-s1-(\d+)x/)[1]), ['256', '256', '256'], 'only the finished video is checked')
    assert.deepEqual(prozesse(p.dir), []); assert.equal(existsSync(p.sperre), false)

    const m = p.alles(); assert.equal(await m.ende, 0, m.aus)
    assert.match(m.aus, /umwelt 3x [\d.]+ s \(3 from earlier runs\)/); assert.doesNotMatch(m.aus, /Film so far/)
    const w = p.alles('--entwurf'); assert.equal(await w.ende, 0, w.aus)
    assert.equal(p.log().length, e.length, 'recutting and draft compute nothing any more')
    assert.equal(p.pruefungen().filter((v) => v.includes('256x256')).length, 3, 'what was checked is not measured again')
  } finally { await p.weg() }
})

test('Default: one LTX pass from noise, small first, then full, without colour video and without a second model', { skip: ohne, timeout: 120000 }, async () => {
  const JE = { ltx23: ['video', 'video-s1-256x256.mp4'], ltx25: ['video25', 'video-s1-256x256-ltx25.mp4'] }, [modell, name] = JE[VORGABE], anderes = Object.keys(LTX).find((x) => x !== VORGABE)
  const p = probe({ mehr: { profil: undefined } })
  try {
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    const e = p.log(), lauf = readdirSync(join(p.dir, 'ausgabe/probe-a')).map((n) => join(p.dir, 'ausgabe/probe-a', n)).find((o) => existsSync(join(o, 'auftrag.json')))
    assert.deepEqual(geladen(e), [modell]); assert.deepEqual(e.filter((x) => x.was === 'stufe').map((x) => x.groesse[0]), [128, 256, 128, 256, 128, 256])
    assert.equal(existsSync(join(lauf, 'rohfarbe.mp4')), false); assert.ok(readdirSync(lauf).includes(name), readdirSync(lauf).join())
    const m = p.alles(); assert.equal(await m.ende, 0, m.aus); assert.equal(p.log().length, e.length, 'the second call computes nothing')
    // The other LTX alongside: the same way into the same run folders, no old result is lost
    const film = () => JSON.parse(readFileSync(join(p.ordner, 'schnittliste.json'))).teile.map((t) => t.datei.match(/video-.*/)[0]), alt = film(), r = p.alles('--profil', anderes); assert.equal(await r.ende, 0, r.aus)
    const n = p.log().slice(e.length); assert.deepEqual(geladen(n), [JE[anderes][0]]); assert.deepEqual(n.filter((x) => x.was === 'stufe').map((x) => x.groesse[0]), [128, 256, 128, 256, 128, 256])
    assert.deepEqual(film(), Array(3).fill(JE[anderes][1])); assert.equal(existsSync(join(lauf, 'rohfarbe.mp4')), false)
    const z = p.alles(); assert.equal(await z.ende, 0, z.aus); assert.equal(p.log().length, e.length + n.length, 'back to the default, nothing is computed again'); assert.deepEqual(film(), alt)
  } finally { await p.weg() }
})

test('Small machine: never two models in memory, the second try comes at the end, all together and only once', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ mehr: { neuwurf: true }, umwelt: { REGIE_RECHNER_GB: '16' }, durchgefallen: ['probe-a/.*-s1-', 'probe-c/', 'probe-c/.*-s1001-'] })
  try {
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    const e = p.log(), film = JSON.parse(readFileSync(join(p.ordner, 'schnittliste.json'))).teile.map((t) => t.datei)
    assert.deepEqual(folge(e), ['umwelt', 'oberflaeche', 'umwelt', 'oberflaeche']); assert.deepEqual(geladen(e), ['video', 'wan', 'video', 'wan'])
    assert.deepEqual(e.flatMap((x) => x.daneben ?? []), [])
    assert.equal(e.filter((x) => x.was === 'textmodell' && x.modell === 'video').length, 1, 'the texts survive the switch')
    assert.deepEqual(e.filter((x) => x.was === 'oberflaeche').map((x) => x.lauf.match(/probe-(\w)/)[1] + x.seed), ['a1', 'b1', 'c1', 'a1001', 'c1001'])
    assert.match(film[0], /-s1001-/); assert.match(film[1], /-s1-/); assert.match(film[2], /-s1-/, 'the second is worse, the first stays')
    assert.equal(p.pruefungen().length, 5)
  } finally { await p.weg() }
})

test('If a test reaches a real model after all, it fails instead of loading it', { skip: ohne, timeout: 60000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }] })
  try {
    p.env.REGIE_ERSATZ = join(p.dir, 'halb.py') // forgets to replace Wan
    writeFileSync(p.env.REGIE_ERSATZ, `import sys\nsys.path.insert(0, ${JSON.stringify(join(WURZEL, 'test'))})\nimport ersatzkern, wan\necht = wan.Wan\ndef setze(d):\n    ersatzkern.setze(d)\n    wan.Wan = echt\n`)
    const l = p.alles(); assert.notEqual(await l.ende, 0, l.aus)
    assert.match(l.aus, /image part Wan: (models are disabled|tests do not load real models)|video model Wan is missing/)
  } finally { await p.weg() }
})

test('Draft with follow-up: first all videos, then double size, the model loaded once', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ mehr: { look: 'vergilbt' } })
  try {
    const l = p.alles('--entwurf', '--gross')
    assert.equal(await l.ende, 0, l.aus); assert.doesNotMatch(l.aus, /Film so far/, 'a draft ends after the environment stage, there is no intermediate cut')
    const e = p.log(), art = e.filter((x) => x.was === 'stufe').map((x) => x.skript)
    assert.deepEqual(art.filter((x, i) => x !== art[i - 1]), ['video.py', 'nachher.py'])
    assert.deepEqual(geladen(e), ['video'])
    assert.deepEqual([...new Set(e.filter((x) => x.was === 'stufe').map((x) => x.lauf.match(/probe-(\w)/)[1]))], ['a', 'b', 'c'])
    const erstes = e.findIndex((x) => x.was === 'stufe')
    assert.equal(e.slice(0, erstes).filter((x) => x.was === 'text').length, 2) // a and b have the same text
    assert.equal(e.slice(0, erstes).filter((x) => x.was === 'textmodell').length, 1)
    assert.ok(!existsSync(join(p.ordner, 'film-stand.mp4')) && !existsSync(p.sperre) && !readdirSync(p.ordner).includes('.stand'))
    const z = JSON.parse(readFileSync(join(p.ordner, 'zeiten.json')))
    assert.ok(z.vollstaendig && z.schritte.find((s) => s.name === 'gross').anzahl === 3 && z.laden > 0, JSON.stringify(z))
    assert.deepEqual(prozesse(p.dir), [])
    const n = p.log().length, m = p.alles('--entwurf', '--gross')
    assert.equal(await m.ende, 0, m.aus)
    assert.equal(p.log().length, n) // recut without a model
    assert.match(m.aus, /gross 3x [\d.]+ s \(3 from earlier runs\)/)
    p.roh.welt.objekte.kiste.ort = [0.3, 0, 0]; p.schreibe() // new run, bit-identical stand-in video: the large version is in the old folder and does not count here
    const o = p.alles('--entwurf', '--gross'); assert.equal(await o.ende, 0, o.aus); assert.doesNotMatch(o.aus, /failed/)
  } finally { await p.weg() }
})

test('One failure does not hold up the others, even if the compute process dies', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a', seed: 14 }, { id: 'b', seed: 13 }, { id: 'c', sekunden: 1.3 }] })
  try {
    const l = p.alles()
    assert.equal(await l.ende, 2)
    assert.match(l.aus, /\[a\] umwelt: video\.py exited with 9/); assert.match(l.aus, /\[b\] umwelt: video\.py exited with 70[^]*model broken/)
    assert.match(l.aus, /^\[c\] video: [\d.]+ s$/m)
    assert.equal(new Set(p.log().filter((x) => x.was === 'textmodell' || x.was === 'stufe').map((x) => x.pid)).size > 1, true)
    assert.deepEqual(prozesse(p.dir), []); assert.equal(existsSync(p.sperre), false)
    p.roh.einstellungen[0].seed = 1; p.roh.einstellungen[1].seed = 2; p.schreibe()
    const m = p.alles(); assert.equal(await m.ende, 0, m.aus)
    assert.match(m.aus, /\[c\] video: already there/)
  } finally { await p.weg() }
})

/** Service without a film in front: rendered shots and one long-running process. tu(d, ordner, p) */
async function mitDienst(p, tu) {
  Object.assign(process.env, p.env)
  try {
    const f = await oeffneFilm(join(p.dir, 'film.json'), { wurzel: p.dir }); await rendereFilm(f)
    const d = await dienst.eigenerDienst(p.sperre), ordner = f.einstellungen.map((e) => e.ordner)
    await tu({ ...d, video: (i, ...schalter) => d.rechne({ modell: 'video', skript: 'video.py', rang: 50, argumente: [ordner[i], ...(p.roh.profil ? ['--profil', p.roh.profil] : []), ...schalter], ordner: ordner[i], lauf: f.einstellungen[i].id }) }, ordner)
    await d.schliesse(); assert.deepEqual(prozesse(p.dir), [])
  } finally { for (const k of Object.keys(p.env)) delete process.env[k]; await p.weg() }
}

test('Emergency brake and lack of room stop everything instead of reloading for the next shot', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }, { id: 'c', ort: 'a kitchen' }] })
  await mitDienst(p, async (d) => {
    for (const [seed, grund, art] of [[15, /^Memory was full\. Close other programs/, 'Notbremse'], [16, /^video model LTX needs about 14 GB, 5 GB are free/, 'Platzmangel']]) {
      const n = p.log().length, r = await Promise.all([d.video(0, '--seed', String(seed)), d.video(1), d.video(2)])
      assert.deepEqual(r.map((x) => [x.code, x.angehalten]), Array(3).fill([75, true]), art + JSON.stringify(r))
      for (const x of r) { assert.match(x.grund, grund); assert.equal(x.zeilen.filter((z) => z === x.grund).length, 1) }
      await schlaf(800)
      assert.equal(new Set(p.log().slice(n).map((x) => x.pid)).size, 1, art + ': no second worker'); assert.equal(p.log().slice(n).filter((x) => x.was === 'ergebnis').length, 0)
      assert.equal(JSON.parse(readFileSync(join(dienst.schlange(p.sperre), 'stand.json'))).modell, null, 'memory is free')
    }
    const r = await d.video(1); assert.equal(r.code, 0, r.zeilen.join('\n')) // a new job starts again
  })
})

test('Fan speed, watts and heat stand in the record per stage, a read error stops nothing', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ dauer: 0.5, einstellungen: [{ id: 'a' }] }), taub = join(p.dir, 'taub')
  p.env.REGIE_ERSATZ = join(p.dir, 'ohr.py')
  writeFileSync(p.env.REGIE_ERSATZ, `import os, sys
sys.path.insert(0, ${JSON.stringify(join(WURZEL, 'test'))})
import ersatzkern
def setze(d):
    ersatzkern.setze(d)
    def lies():
        if os.path.exists(${JSON.stringify(taub)}):
            raise ValueError
        return {"umin": [1500, 1800], "watt": 50.0, "thermal": "fair"}
    d.leise.lies, d.ohr.alle = lies, 0.05
`)
  await mitDienst(p, async (d, [a]) => {
    const akte = (datei) => JSON.parse(readFileSync(join(a, datei))), klang = (x) => [x.umin, x.watt, x.thermal], soll = [{ mittel: 1800, hoechst: 1800 }, { mittel: 'unknown', hoechst: 50 }, 'fair']
    const r = await d.video(0, '--seed', '1'); assert.equal(r.code, 0, r.zeilen.join('\n'))
    assert.deepEqual(klang(r.laerm), soll); assert.ok(r.laerm.proben > 5, JSON.stringify(r.laerm))
    for (const s of ['1-umwelt', '2-oberflaeche']) { const x = akte(`kette/schnell-s1/${s}.json`).laerm; assert.deepEqual(klang(x), soll); assert.ok(x.proben > 3 && x.proben < r.laerm.proben) }
    assert.deepEqual(akte(readdirSync(a).find((n) => /^video-s1-.*json$/.test(n))).stufen.map((x) => klang(x.laerm)), [soll, soll])
    const n = p.log().length, nochmal = await d.video(0, '--seed', '1'); assert.equal(nochmal.code, 0)
    assert.ok(!p.log().slice(n).some((x) => /stufe|oberflaeche/.test(x.was)), 'the extended record stays valid')
    const allein = await d.video(0, '--seed', '1', '--profil', 'allein'); assert.equal(allein.code, 0, allein.zeilen.join('\n'))
    assert.deepEqual(klang(akte(readdirSync(a).find((x) => /^video-s1-.*json$/.test(x) && !akte(x).stufen)).laerm), soll, 'without a chain it stands in the record of the video')
    writeFileSync(taub, '')
    const t = await d.video(0, '--seed', '2'); assert.equal(t.code, 0, t.zeilen.join('\n')); assert.equal(t.laerm, null)
  })
})

test('Waited for the fan in vain or too hot: the note of the background process also shows in the film and in the status', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b' }] }), py = p.env.REGIE_DIENST_PYTHON = join(p.dir, 'py')
  writeFileSync(py, `#!/bin/sh
exec "${PY}" -c 'import os, sys; sys.argv = sys.argv[1:]; sys.path.insert(0, os.path.dirname(sys.argv[0])); import dienst, leise; leise.GEDULD = 1; leise.lies = lambda: {"umin": [3000], "watt": 50.0, "thermal": os.environ["PROBE_WARM"]}; dienst.main()' "$@"
`, { mode: 0o755 })
  try {
    Object.assign(p.env, { REGIE_LEISE: '1', PROBE_WARM: 'nominal' })
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    assert.match(l.aus, /^WAITING for a quiet fan \(3000 rpm, limit 2000\)/m); assert.match(l.aus, /^NOTE waited \d+ min for a quiet fan .*continuing anyway$/m)
    Object.assign(p.env, { REGIE_LEISE: '', PROBE_WARM: 'serious' }); p.roh.welt.objekte.kiste.ort = [0.3, 0, 0]; p.schreibe()
    const m = p.alles(); await bis('note in the status', async () => /^NOTE The Mac is very hot/m.test(await dienst.standText(p.sperre)))
    assert.equal(await m.ende, 0, m.aus); assert.doesNotMatch(m.aus, /WAITING/); assert.equal(m.aus.match(/^NOTE The Mac is very hot \(thermalState serious\)/gm)?.length, 1, 'once, not per job')
  } finally { await p.weg() }
})

test('If there is not enough room, the other own model makes way first, also before the text model. Only then the answer is no', { skip: ohne, timeout: 240000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'c', ort: 'a kitchen' }], mehr: { groesse: [1152, 640] }, umwelt: { REGIE_ERSATZ_VOLL: '1', REGIE_RECHNER_GB: '48', REGIE_ERSATZ_PLATZ: '10' } })
  await mitDienst(p, async (d, [a]) => {
    for (const i of [0, 1]) { const r = await d.video(i); assert.equal(r.code, 0, r.zeilen.join('\n')) }
    const e = p.log(); assert.deepEqual(geladen(e), ['video', 'wan', 'video', 'wan'], 'both had to run once'); assert.equal(new Set(e.map((x) => x.pid)).size, 1)
    assert.deepEqual(e.filter((x) => x.was === 'platz').map((x) => [x.wofuer.replace('video model ', ''), x.daneben.length]), [['LTX', 0], ['text model LTX', 0], ['Wan', 1], ['LTX', 1], ['text model LTX', 0], ['Wan', 1]])
    const v = await d.rechne({ modell: 'video', skript: 'nachher.py', rang: 20, argumente: ['verschmelzen', a, a, join(p.dir, 'mitte.mp4'), '--bis-a', '23', '--von-b', '1'], ordner: a })
    assert.deepEqual([v.code, v.angehalten], [75, true]); assert.match(v.grund, /^video model LTX needs about 23 GB, 7 GB are free\. /, 'Wan is gone, the 3 GB of LTX are already deducted')
  })
})

test('If an urgent preview lacks room, only it ends: in the middle of a job and before one', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ dauer: 1, einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }] })
  await mitDienst(p, async (d, ordner) => {
    const lauf = (i, rang, seed) => d.rechne({ modell: 'video', skript: 'video.py', argumente: [ordner[i], '--seed', String(seed), '--profil', 'ltx'], ordner: ordner[i], rang }), voll = (r) => { assert.deepEqual([r.code, r.angehalten], [75, true]); assert.match(r.grund, /^video model LTX needs about 14 GB/); assert.equal(r.zeilen.filter((z) => z === r.grund).length, 1) }
    const film = [lauf(0, 50, 3), lauf(1, 50, 4)]
    await bis('Stufe', () => p.log().some((x) => x.was === 'stufe'))
    voll(await lauf(1, 100, 16))
    for (const r of await Promise.all(film)) assert.equal(r.code, 0, r.zeilen.join('\n'))
    assert.deepEqual(p.log().filter((x) => x.was === 'ergebnis').map((x) => x.seed), [3, 4]); assert.equal(new Set(p.log().map((x) => x.pid)).size, 1, 'the same worker continues')
    const [eilig, danach] = await Promise.all([lauf(1, 100, 16), lauf(0, 50, 5)]); voll(eilig); assert.equal(danach.code, 0, danach.zeilen.join('\n'))
  })
})

test('If the emergency brake pulls during a film, it stops, names the reason and resumes there on the next call', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3, seed: 15 }, { id: 'c', ort: 'a kitchen' }] })
  try {
    const l = p.alles(); assert.equal(await l.ende, 2, l.aus)
    assert.match(l.aus, /Stopped: Memory was full\. Close other programs/); assert.deepEqual(geladen(p.log()), ['video'], 'no second load')
    assert.deepEqual(prozesse(p.dir), []); assert.equal(existsSync(p.sperre), false)
    p.roh.einstellungen[1].seed = 2; p.schreibe()
    const m = p.alles(); assert.equal(await m.ende, 0, m.aus); assert.match(m.aus, /\[a\] umwelt: already there/)
  } finally { await p.weg() }
})

test('A text that is too long only affects its shot, and the reason is given', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', ort: 'ZULANG' }, { id: 'c', ort: 'a kitchen' }] })
  await mitDienst(p, async (d) => {
    const [a, b, c] = await Promise.all([d.video(0), d.video(1), d.video(2)])
    assert.deepEqual([a.code, b.code, c.code], [0, 70, 0], JSON.stringify([a, b, c])); assert.match(b.zeilen.join('\n'), /exceeds the encoder max length/)
  })
})

test('Waiting for a foreign model: the status names the holder, the time does not count as compute time', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }] }), riegel = join(p.dir, 'riegel')
  p.env.REGIE_ERSATZ = join(p.dir, 'riegel.py'); p.env.REGIE_RIEGEL = riegel // only the lock is real, nothing is loaded
  writeFileSync(p.env.REGIE_ERSATZ, `import sys\nsys.path.insert(0, ${JSON.stringify(join(WURZEL, 'test'))})\nimport ersatzkern, speicher\ndef setze(d):\n    ersatzkern.setze(d)\n    import kern\n    kern.Kern._belege = lambda self, gb, wofuer, *_: speicher._riegel or speicher._nimm_riegel(wofuer)\n`)
  const fremd = spawn(PY, ['-c', 'import fcntl, os, sys, time\nf = open(sys.argv[1], "w"); fcntl.flock(f, fcntl.LOCK_EX); f.write(f"Foreign video, PID {os.getpid()}"); f.flush(); print("hat", flush=True); time.sleep(60)', riegel], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ja) => fremd.stdout.once('data', ja))
  try {
    await mitDienst(p, async (d) => {
      const stand = () => { try { return JSON.parse(readFileSync(join(dienst.schlange(p.sperre), 'stand.json'))).wartet } catch { return undefined } }, r = d.video(0)
      assert.equal(await bis('wartet', stand), 'Foreign video, PID ' + fremd.pid)
      assert.match(execFileSync(PY, [join(WURZEL, 'python/dienst.py'), 'stand', dienst.schlange(p.sperre)]).toString(), /already computing: Foreign video, PID/)
      await schlaf(5000); fremd.kill('SIGKILL')
      const x = await r; assert.equal(x.code, 0, x.zeilen.join('\n')); assert.equal(stand(), null)
      assert.ok(x.gewartet >= 5 && x.sekunden + x.laden < x.gewartet + 3 && x.sekunden < 4, JSON.stringify(x))
    })
  } finally { fremd.kill('SIGKILL') }
})

test('Real sizes, landscape and upright, with sound: every stage gets what it asks for, before a large decode the second model makes way', { skip: ohne, timeout: 240000 }, async () => {
  for (const [b, h] of [[1152, 640], [640, 1152]]) {
    const p = probe({ einstellungen: [{ id: 'a' }], mehr: { groesse: [b, h] }, umwelt: { REGIE_ERSATZ_VOLL: '1', REGIE_RECHNER_GB: '48' } })
    await mitDienst(p, async (d, [ordner]) => {
      const r = await d.video(0); assert.equal(r.code, 0, r.zeilen.join('\n'))
      const e = p.log(), hol = (was) => e.filter((x) => x.was === was)
      assert.deepEqual(hol('stufe').map((x) => x.groesse), [[b / 2, h / 2]]); assert.deepEqual(hol('oberflaeche').map((x) => [x.bilder, ...x.groesse]), [[25, b, h]])
      const video = join(ordner, readdirSync(ordner).find((n) => /^video-.*\.mp4$/.test(n))), m = miss(video, 24); assert.deepEqual([m.bilder, m.ton, ...m.groesse], [25, true, b, h])
      if (b < h) return
      const klein = hol('platz').find((x) => x.wofuer === 'video model LTX'), n = e.length, ziel = join(p.dir, 'mitte.mp4')
      const v = await d.rechne({ modell: 'video', skript: 'nachher.py', rang: 20, argumente: ['verschmelzen', ordner, ordner, ziel, '--bis-a', '23', '--von-b', '1'], ordner })
      assert.equal(v.code, 0, v.zeilen.join('\n')); assert.equal(miss(ziel, 24).bilder, 32)
      const gross = p.log().slice(n).find((x) => x.was === 'platz' && x.wofuer === 'video model LTX')
      assert.ok(gross.gb > 2 * klein.gb, JSON.stringify([klein, gross])); assert.deepEqual(gross.daneben, [], 'Wan is still in memory')
    })
  }
})

const gehend = (mehr = {}) => ({ objekte: { mann: { form: 'person.man', weg: [{ t: 0, ort: [-0.8, 0, 0] }, { t: 1, ort: [0, 0, 0] }], tags: [{ text: 'a man' }] } }, ...mehr })

test('The motion model comes first, loaded once for all shots, also before the videos', { skip: ohneBewegung, timeout: 90000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a', ...gehend() }, { id: 'b' }, { id: 'c', ...gehend({ sekunden: 1.3 }) }] })
  try {
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    const e = p.log(); assert.deepEqual(geladen(e), ['bewegung', 'video', 'wan']); assert.equal(e.filter((x) => x.was === 'bewegung').length, 2)
    assert.match(l.aus, /\[c\] bewegung: [\d.]+ s/); assert.ok(e.findLastIndex((x) => x.was === 'bewegung') < e.findIndex((x) => x.was === 'stufe'), 'otherwise it waits forever for the video model, speicher.py lets only one process load')
    const m = p.alles(); assert.equal(await m.ende, 0, m.aus); assert.equal(p.log().length, e.length)
  } finally { await p.weg() }
})

/** Two actions on their own clock, three shots. */
const handlungen = (dauer) => {
  const eine = (z, mehr) => ({ sekunden: 4, objekte: { mann: { form: 'person.man', weg: [{ t: 0, ort: [-2, 0, z] }, { t: 4, ort: [2.25, 0, z] }], tags: [{ text: 'a man' }] } }, ...mehr })
  return probe({ dauer, einstellungen: [{ szene: 'eins', von: 1, bis: 2 }, { bis: 3.2 }, { szene: 'zwei', von: 1, bis: 2 }], mehr: { szenen: { eins: eine(-0.5), zwei: eine(-0.52) } } })
}

test('Motion per action: "alles" and "bewegen" load the model once, in the same queue, finished work stays', { skip: ohneBewegung, timeout: 120000 }, async () => {
  const p = handlungen(0.15), rechnet = () => p.log().filter((x) => x.was === 'bewegung').length
  try {
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    assert.deepEqual(geladen(p.log()), ['bewegung', 'video', 'wan']); assert.equal(rechnet(), 2)
    assert.match(l.aus, /^\[eins\] bewegung: [\d.]+ s \(mann\)$/m); assert.doesNotMatch(l.aus, /^\[s\d\] bewegung/m, 'not again per shot')
    const zeiten = () => JSON.parse(readFileSync(join(p.ordner, 'zeiten.json'))), z = zeiten(), b = (z) => z.schritte.find((s) => s.name === 'bewegung')
    assert.ok(z.vollstaendig && b(z).anzahl === 2 && b(z).sekunden > 0)
    assert.ok(!readdirSync(join(p.ordner, 'bewegung')).some((n) => n.startsWith('.neu-'))); assert.equal(existsSync(p.sperre), false)
    const n = p.log().length, m = p.alles(); assert.equal(await m.ende, 0, m.aus)
    assert.equal(p.log().length, n); assert.ok(zeiten().vollstaendig && b(zeiten()).vorhanden === 2)

    p.roh.szenen.eins.objekte.mann.weg[1].ort[0] = 2.2; Object.assign(p.roh.szenen.zwei, { seed: 14 }); p.roh.szenen.zwei.objekte.mann.weg[1].ort[0] = 2.2; p.schreibe()
    const k = p.ruf('bewegen'); assert.equal(await k.ende, 2); assert.match(k.aus, /ERROR \[zwei\] bewegung: bewegung\.py exited with 70[^]*motion model broken/); assert.match(k.aus, /^\[eins\] bewegung: /m)
    assert.deepEqual(prozesse(p.dir), []); assert.equal(existsSync(p.sperre), false)
    p.roh.szenen.zwei.seed = 2; p.schreibe()
    const vor = rechnet(), meine = await nimm(p.sperre), s = p.ruf('bewegen'); assert.equal(await s.ende, 2); assert.match(s.aus, /A video is already running/); await gibFrei(p.sperre, meine)
    const e = p.ruf('bewegen'); assert.equal(await e.ende, 0, e.aus); assert.equal(rechnet(), vor + 1); assert.match(e.aus, /\[eins\] motion already there/)
    assert.equal(geladen(p.log()).filter((x) => x === 'video').length, 1, '"bewegen" does not touch the video model')
  } finally { await p.weg() }
})

test('Models switched off: "alles" and "bewegen" say so at once, nothing starts', { skip: ohneBewegung, timeout: 60000 }, async () => {
  const p = handlungen(0.15)
  try {
    delete p.env.REGIE_ERSATZ; p.env.REGIE_MODELLE = 'aus' // without stand-in models the switch applies
    for (const was of ['alles', 'bewegen']) {
      const los = Date.now(), l = p.ruf(was); assert.equal(await l.ende, 2, l.aus)
      assert.match(l.aus, /The models are switched off/); assert.doesNotMatch(l.aus, /check:/); assert.ok(Date.now() - los < 10000)
    }
    assert.deepEqual(p.log(), []); assert.equal(existsSync(p.sperre), false); assert.equal(existsSync(dienst.schlange(p.sperre)), false)
  } finally { await p.weg() }
})

test('Abort in every stage: nothing is left behind, the next call resumes there', { skip: ohneBewegung, timeout: 240000 }, async () => {
  const p = handlungen(0.8), im = (muster) => readdirSync(p.dir, { recursive: true }).some((d) => muster.test(d)), seit = (was) => { const n = p.log().filter((x) => x.was === was).length; return () => p.log().filter((x) => x.was === was).length > n }
  const stufen = { bewegung: seit, check: () => () => /^\[s\d\] check/m.test(l.aus), rendern: () => () => im(/\.bau-/), stufe: seit, oberflaeche: seit, abnahme: () => () => /\] abnahme: /.test(l.aus), schnitt: () => () => im(/probe\/\.(look|schnitt)-/) }
  let l
  try {
    for (const [was, wann] of Object.entries(stufen)) {
      const da = wann(was); l = p.alles()
      await bis(was, () => { assert.equal(l.kind.exitCode, null, was + ' never came: ' + l.aus); return da() })
      l.kind.kill('SIGTERM'); await l.ende
      await bis('all gone after ' + was, () => !prozesse(p.dir).length, 10)
      assert.equal(await halter(p.sperre), null, was)
    }
    const reste = readdirSync(p.ordner).filter((d) => /^\.(look|schnitt|schrift)-/.test(d)); assert.ok(reste.length)
    for (const d of reste) utimesSync(join(p.ordner, d), new Date(0), new Date(Date.now() - 72e5))
    const n = p.log().length; l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    assert.deepEqual(readdirSync(p.ordner).filter((d) => reste.includes(d)), [], 'the cut clears old temporary files')
    assert.equal(p.log().length, n, 'after an abort in the cut no model computes any more')
    for (const was of ['umwelt', 'video']) assert.equal(l.aus.match(new RegExp(`\\] ${was}: already there`, 'g')).length, 3, l.aus)
    const je = (was) => p.log().filter((x) => x.was === was).length
    assert.ok(je('bewegung') <= 3 && je('stufe') <= 4 * 2 && je('oberflaeche') <= 5, JSON.stringify([je('bewegung'), je('stufe'), je('oberflaeche')]))
  } finally { await p.weg() }
})

test('If preparation fails, no video is computed and nothing is left behind', { skip: ohneBewegung, timeout: 60000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }, { id: 'c', ...gehend({ seed: 13 }) }] })
  try {
    const l = p.alles(); assert.equal(await l.ende, 2, l.aus); assert.match(l.aus, /kaputt/)
    assert.deepEqual(prozesse(p.dir), []); assert.equal(existsSync(p.sperre), false)
    assert.deepEqual(geladen(p.log()), ['bewegung'])
  } finally { await p.weg() }
})

test('stopp and hard abort: nothing is left behind, afterwards it goes on', { skip: ohne, timeout: 180000 }, async () => {
  const p = probe({ dauer: 1 })
  const rechnetVideo = () => p.log().filter((x) => x.was === 'stufe').length
  try {
    const a = p.alles()
    await bis('Rechnen', () => rechnetVideo() >= 1)
    assert.match(await dienst.steuere(p.sperre, 'stopp'), /Shutting down/)
    assert.equal(await a.ende, 2); assert.match(a.aus, /Stopped\. Finished work stays/)
    assert.deepEqual(prozesse(p.dir), []); assert.equal(await halter(p.sperre), null)

    const b = p.alles(), vor = rechnetVideo()
    await bis('a gemerkt', () => existsSync(join(p.ordner, 'stand-a.json')) && /"umwelt:/.test(readFileSync(join(p.ordner, 'stand-a.json'), 'utf8'))) // a is done, b is running
    assert.ok(rechnetVideo() >= vor + 1)
    const d = await dienst.lebender(p.sperre), [arbeiter] = kinder(d.pid)
    assert.ok(arbeiter)
    b.kind.kill('SIGKILL'); await b.ende
    await bis('Dauerprozess weg', () => !lebt(d.pid) && !lebt(arbeiter), 5)

    const c = p.alles(), da = rechnetVideo()
    await bis('Rechnen', () => rechnetVideo() >= da + 1)
    const d2 = await dienst.lebender(p.sperre), [arbeiter2] = kinder(d2.pid)
    process.kill(d2.pid, 'SIGKILL') // only the dispatcher dies
    await bis('Arbeiter weg', () => !lebt(arbeiter2), 5)
    assert.equal(await c.ende, 2); assert.match(c.aus, /background process is gone/)

    const e = p.alles(); assert.equal(await e.ende, 0, e.aus)
    assert.match(e.aus, /\[a\] umwelt: already there/); assert.match(e.aus, /^\[a\] video: [\d.]+ s$/m)
  } finally { await p.weg() }
})

test('Pause stops in the middle of computing and does not count as compute time, a hard kill meanwhile leaves nothing behind either', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ dauer: 3, einstellungen: [{ id: 'a' }] })
  Object.assign(process.env, p.env)
  const kopf = { modell: 'video', skript: 'video.py', rang: 50 }
  try {
    const f = await oeffneFilm(join(p.dir, 'film.json'), { wurzel: p.dir }); await rendereFilm(f)
    const ordner = f.einstellungen[0].ordner, d = await dienst.eigenerDienst(p.sperre)
    const fertig = d.rechne({ ...kopf, argumente: [ordner, '--profil', 'schnell', '--entwurf'], ordner })
    const erste = (await bis('Stufe', () => p.log().find((x) => x.was === 'stufe'))).t
    await dienst.steuere(p.sperre, 'pause'); await schlaf(4000)
    assert.equal(p.log().filter((x) => x.was === 'ergebnis').length, 0)
    assert.match(await dienst.standText(p.sperre), /paused/)
    await dienst.steuere(p.sperre, 'weiter')
    const r = await fertig, e = p.log().find((x) => x.was === 'ergebnis')
    assert.equal(r.code, 0, r.zeilen.join('\n')); assert.ok(e.t - erste > 5)
    assert.ok(r.sekunden > 2.5 && r.sekunden < 6.4, 'compute time ' + r.sekunden) // with the pause it would be at least 6.5

    d.rechne({ ...kopf, argumente: [ordner, '--profil', 'schnell'], ordner }) // the first stage is already done, only the second one computes here
    await bis('Oberfläche', () => p.log().some((x) => x.was === 'oberflaeche'))
    assert.equal(p.log().filter((x) => x.was === 'stufe').length, 1)
    const [arbeiter] = kinder(d.pid)
    await dienst.steuere(p.sperre, 'pause')
    await bis('steht', () => execFileSync('ps', ['-o', 'state=', '-p', String(arbeiter)]).toString().startsWith('T'), 5)
    process.kill(d.pid, 'SIGKILL')
    await bis('angehaltener Arbeiter weg', () => !lebt(arbeiter), 5)
  } finally { for (const k of Object.keys(p.env)) delete process.env[k]; await p.weg() }
})

test('A preview gets its turn in the middle of a long job and does not change it', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ dauer: 1, einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }] })
  Object.assign(process.env, p.env)
  try {
    const f = await oeffneFilm(join(p.dir, 'film.json'), { wurzel: p.dir }); await rendereFilm(f)
    const [a, b] = f.einstellungen.map((e) => e.ordner), d = await dienst.eigenerDienst(p.sperre), kopf = { modell: 'video', skript: 'video.py' }
    const lauf = (ordner, rang, seed) => d.rechne({ ...kopf, argumente: [ordner, '--seed', String(seed), '--profil', 'ltx'], ordner, rang }) // computes in two stages, the preview may run in between
    await lauf(a, 50, 3)
    const soll = p.log().findLast((x) => x.was === 'ergebnis').wert, n = p.log().length
    rmSync(join(a, 'kette'), { recursive: true }) // otherwise the second run would take over the finished stages
    const los = Date.now(), lang = lauf(a, 50, 3).then((r) => ({ ...r, uhr: (Date.now() - los) / 1000 })), danach = lauf(b, 50, 4)
    await bis('Stufe', () => p.log().slice(n).some((x) => x.was === 'stufe'))
    const eilig = lauf(b, 100, 7), erste = await Promise.race([lang.then(() => 'lang'), eilig.then(() => 'eilig')])
    assert.equal(erste, 'eilig')
    const alle = await Promise.all([lang, eilig, danach]), [l, e] = alle
    for (const r of alle) assert.equal(r.code, 0, r.zeilen.join('\n'))
    const neu = p.log().slice(n)
    assert.deepEqual(neu.filter((x) => x.was === 'ergebnis').map((x) => x.seed), [7, 3, 4])
    assert.equal(neu.find((x) => x.was === 'ergebnis' && x.seed === 3).wert, soll, 'same randomness despite interruption')
    assert.ok(!neu.some((x) => x.was === 'VERMISCHT' || x.was === 'laden'))
    assert.ok(l.sekunden <= l.uhr - e.sekunden + 0.2 && e.sekunden >= 2, `${l.sekunden} ${e.sekunden} ${l.uhr}`) // each only its own time
    assert.equal(await d.schliesse(), null)
    assert.deepEqual(prozesse(p.dir), [])
  } finally { for (const k of Object.keys(p.env)) delete process.env[k]; await p.weg() }
})

test('Two LTX in the same background process: never both in memory, an urgent preview with the other one waits until the job is done', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }] })
  await mitDienst(p, async (d, [a, b]) => {
    const lauf = (ordner, rang, seed, profil, ...mehr) => d.rechne({ modell: 'video', skript: 'video.py', argumente: [ordner, '--seed', String(seed), '--profil', profil, ...mehr], ordner, rang })
    const lang = lauf(a, 50, 3, 'ltx'); await bis('Stufe', () => p.log().some((x) => x.was === 'stufe'))
    const alle = await Promise.all([lang, lauf(b, 100, 7, 'ltx25', '--entwurf')]); for (const r of alle) assert.equal(r.code, 0, r.zeilen.join('\n'))
    const dritte = await lauf(b, 50, 4, 'ltx'); assert.equal(dritte.code, 0, dritte.zeilen.join('\n'))
    const e = p.log(); assert.deepEqual(e.filter((x) => x.was === 'ergebnis').map((x) => x.seed), [3, 7, 4]); assert.deepEqual(geladen(e), ['video', 'video25', 'video'])
    assert.deepEqual(e.flatMap((x) => x.daneben ?? []), [])
  })
})

test('Two videos with LTX-2.5 wait behind LTX-2.3: neither swaps models early, and if its text model does not fit, only they fail', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe({ einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }], umwelt: { REGIE_RECHNER_GB: '48', REGIE_ERSATZ_PLATZ: '15' } })
  await mitDienst(p, async (d, [a, b]) => {
    const lauf = (skript, ordner, rang, ...argumente) => d.rechne({ modell: 'video', skript, argumente, ordner, rang }), neu = () => [lauf('video.py', a, 40, a, '--seed', '5', '--profil', 'ltx25'), lauf('video.py', b, 39, b, '--seed', '6', '--profil', 'ltx25')]
    const r = await Promise.all([lauf('video.py', a, 50, a, '--seed', '3', '--profil', 'ltx'), lauf('video.py', b, 49, b, '--seed', '4', '--profil', 'ltx'), ...neu()])
    assert.deepEqual(r.map((x) => x.code), [0, 0, 75, 75], JSON.stringify(r.map((x) => x.grund))); assert.match(r[2].grund, /text model LTX needs about 16 GB/)
    const n = await Promise.all([lauf('nachher.py', a, 55, 'objekt', a, 'kiste', '--seed', '7'), ...neu()]); assert.deepEqual(n.map((x) => x.code), [0, 75, 75], 'Changing stays with the LTX of its video')
    assert.ok(!geladen(p.log()).includes('video25'))
  })
})

test('When a film ends, the background process keeps computing for others and holds the lock that long', { skip: ohne, timeout: 60000 }, async () => {
  const p = probe({ dauer: 1.5, einstellungen: [{ id: 'a' }] })
  try {
    const l = p.alles(), erg = join(p.dir, 'fremd.json')
    const ordner = (await bis('Stufe', () => p.log().find((x) => x.was === 'stufe'))).lauf
    await dienst.reiheEin(p.sperre, { modell: 'video', skript: 'video.py', argumente: [ordner, '--seed', '5'], rang: 10, ordner, lauf: 'fremd', ergebnis: erg })
    await bis('Übergabe', async () => (await halter(p.sperre))?.lauf === 'background process')
    assert.equal(await l.ende, 0, l.aus)
    await bis('fremder fertig', () => existsSync(erg)); assert.equal(JSON.parse(readFileSync(erg)).code, 0)
    await bis('Sperre frei', async () => !await halter(p.sperre), 8)
    assert.deepEqual(prozesse(p.dir), [])
  } finally { await p.weg() }
})

test('Nonsense in the queue is rejected and holds up nothing', { skip: ohne, timeout: 60000 }, async () => {
  const p = probe()
  Object.assign(process.env, p.env)
  try {
    const o = dienst.schlange(p.sperre), gut = { modell: 'video', skript: 'video.py', argumente: ['/gibt/es/nicht'] }
    mkdirSync(o, { recursive: true })
    const faelle = ['{kaputt', '[1]', 'null', '7', { ...gut, skript: '../boese.py' }, { ...gut, skript: 'bewegung.py' }, { ...gut, argumente: [1] }, { ...gut, rang: 'hoch' }, { ...gut, log: 3 }, { ...gut, log: '/gibt/es/nicht/x.log' }]
    faelle.forEach((x, i) => writeFileSync(join(o, i + '.auftrag.json'), typeof x === 'string' ? x : JSON.stringify(x)))
    writeFileSync(join(o, 'echt.auftrag.json'), JSON.stringify(gut))
    const kind = await dienst.starteDienst(p.sperre)
    await bis('Ende', () => kind.exitCode !== null)
    assert.equal(kind.exitCode, 0)
    const code = (n) => JSON.parse(readFileSync(join(o, n + '.ergebnis.json'))).code
    assert.deepEqual(faelle.map((_, i) => code(i)), faelle.map(() => 2)); assert.equal(code('echt'), 70)
  } finally { for (const k of Object.keys(p.env)) delete process.env[k]; await p.weg() }
})

test('Looks side by side are bit-identical to python/finish.py --film', { skip: ohne }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'regie-look-')), ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]).toString(), clips = ['testsrc', 'color=c=orange', 'mandelbrot']
  try {
    clips.forEach((q, i) => ff('-f', 'lavfi', '-i', q + (q.includes('=') ? ':' : '=') + 's=256x192:r=24', '-frames:v', '12', '-pix_fmt', 'yuv420p', join(dir, i + '.mp4')))
    const summen = (n, ...befehl) => {
      writeFileSync(join(dir, n + '.json'), JSON.stringify({ clips: clips.map((_, i) => ({ video: join(dir, i + '.mp4'), ziel: join(dir, n + i + '.mkv'), look: { name: 'vergilbt' } })) }))
      execFileSync(PY, [join(WURZEL, 'python', befehl[0]), befehl[1], join(dir, n + '.json')])
      return clips.map((_, i) => ff('-i', join(dir, n + i + '.mkv'), '-map', '0:v', '-f', 'md5', '-'))
    }
    assert.deepEqual(summen('p', 'dienst.py', '--look'), summen('s', 'finish.py', '--film'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/** An MCP server on trial: ruf(werkzeug, args) gives {fehler, text}, fertig(id) waits for the run. */
function mcp(p) {
  const s = spawn(process.execPath, [join(WURZEL, 'src/mcp.js')], { env: { ...process.env, ...p.env, REGIE_VIDEO_PYTHON: '' }, stdio: ['pipe', 'pipe', 'ignore'] }), warten = new Map(); let n = 0
  createInterface({ input: s.stdout }).on('line', (z) => { const m = JSON.parse(z); warten.get(m.id)?.(m) })
  const ruf = (name, args) => new Promise((ja) => { const id = ++n; warten.set(id, (m) => ja({ fehler: !!m.result.isError, text: m.result.content[0].text })); s.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n') })
  const fertig = (id) => bis(id + ' fertig', async () => { const r = await ruf('lauf', { id }); return /: (running|waiting)/.test(r.text) ? null : r }, 60)
  return { s, ruf, fertig }
}

test('changed by hand over MCP, with the real nachher.py: "film alles" computes nothing again and takes it into the cut', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe(), { s, ruf, fertig } = mcp(p), teile = () => JSON.parse(readFileSync(join(p.ordner, 'schnittliste.json'))).teile.map((t) => t.datei.split('/').slice(-3))
  try {
    const l = p.alles(); assert.equal(await l.ende, 0, l.aus)
    const vorher = teile(), id = (i) => vorher[i].slice(0, 2).join('/')
    for (const args of [{ was: 'objekt', lauf: id(0), objekte: ['kiste'], seed: 5 }, { was: 'zeit', lauf: id(1), von: 0.2, bis: 0.8, seed: 6 }]) {
      const r = await ruf('aendern', args); assert.ok(!r.fehler, r.text); assert.match((await fertig(args.lauf)).text, /video: done/)
    }
    const n = p.log().length, m = p.alles(); assert.equal(await m.ende, 0, m.aus)
    assert.equal(p.log().length, n, 'nothing computed')
    assert.deepEqual(teile().map((t, i) => t[2] === vorher[i][2]), [false, false, true]); assert.match(teile()[0][2], /-kiste5\.mp4$/); assert.match(teile()[1][2], /-t5-196\.mp4$/)
    assert.equal(m.aus.match(/\] edited by hand, kept: /g).length, 2)
  } finally { s.stdin.end(); s.kill(); await p.weg() }
})

test('MCP: jobs queue up, the model stays warm, a film takes over the GPU', { skip: ohne, timeout: 240000 }, async () => {
  const p = probe({ dauer: 4 }), { s, ruf, fertig } = mcp(p) // longer than the second scene needs to render
  const lauf = (r) => { assert.ok(!r.fehler, r.text); return r.text.match(/run (\S+\/\w{10})/)[1] }
  const szene = (name, sekunden) => ({ name, sekunden, groesse: [256, 256], objekte: p.roh.welt.objekte, kamera: p.roh.welt.kamera })
  try {
    for (const [name, sek] of [['eins', 1], ['zwei', 1.3]]) assert.ok(!(await ruf('pruefe', { name, szene: szene(name, sek) })).fehler)
    const a = lauf(await ruf('rendere', { name: 'eins', stufe: 'video' })), b = lauf(await ruf('rendere', { name: 'zwei', stufe: 'video' }))
    assert.match((await ruf('rendere', { name: 'zwei', stufe: 'entwurf' })).text, /already being computed/)
    assert.match((await ruf('rendere', { name: 'zwei', stufe: 'vorschau' })).text, /wait with "lauf"/)
    assert.match((await ruf('lauf', { id: b })).text, /video: waiting, 1 ahead/)
    assert.match((await fertig(a)).text, /video: done/); assert.match((await fertig(b)).text, /video: done/)
    const warm = await dienst.lebender(p.sperre); assert.ok(warm, 'stays warm')
    lauf(await ruf('aendern', { was: 'objekt', lauf: a, objekte: ['kiste'], seed: 13 }))
    const k = await fertig(a); assert.match(k.text, /video: failed[^]*model broken/)
    assert.equal((await dienst.lebender(p.sperre)).pid, warm.pid)

    const film = JSON.parse(JSON.stringify(p.roh))
    const start = await ruf('film', { name: 'probe', was: 'alles', film }); assert.ok(!start.fehler, start.text)
    assert.ok(!lebt(warm.pid), 'the warm background process made room')
    await bis('Film rechnet', async () => /running for \d+ s: probe \[/.test((await ruf('film', { name: 'probe', was: 'stand' })).text), 60)
    await bis('Videos', () => p.log().filter((x) => x.was === 'stufe' && x.lauf?.includes('probe-')).length, 60)
    const c = lauf(await ruf('rendere', { name: 'zwei', stufe: 'entwurf' }))
    assert.match((await fertig(c)).text, /video: done/)
    assert.match((await ruf('film', { name: 'probe', was: 'stand' })).text, /alles: running/, 'the preview was done before the film')
    assert.match((await ruf('film', { name: 'probe', was: 'pause' })).text, /Paused/)
    assert.match((await ruf('film', { name: 'probe', was: 'weiter' })).text, /Resumed/)
    assert.match((await ruf('film', { name: 'probe', was: 'stopp' })).text, /Stopping/)
    await bis('alles weg', () => !prozesse(p.dir).length, 10)
    assert.match((await ruf('film', { name: 'probe', was: 'stand' })).text, /interrupted \("alles" again/)
    await ruf('film', { name: 'probe', was: 'alles' })
    const ende = await bis('Film fertig', async () => { const r = await ruf('film', { name: 'probe', was: 'stand' }); return /alles: running/.test(r.text) ? null : r }, 90)
    assert.match(ende.text, /alles: done[^]*TIME total/)
  } finally { s.stdin.end(); s.kill(); await p.weg() }
})
