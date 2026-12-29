// The MCP server (src/mcp.js) over stdio, with a stand-in for the video processes, and the lock file.
import test from 'node:test'
import { PROFILE } from '../src/film/film.js'
import { VORGABE } from '../src/pruefung/kosten.js'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm, chmod, mkdir, symlink, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { nimm, gibFrei, halter } from '../src/film/sperre.js'
import { baueFilm } from '../src/film/film.js'
import { lade } from '../src/szene/format.js'
import { FORMEN } from '../src/engine/lauf.js'

const SERVER = fileURLToPath(new URL('../src/mcp.js', import.meta.url))

// Stand-in for python/video.py and python/nachher.py: waits, writes a real small video with its record, or fails.
const ERSATZ = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process')
const [skript, ...rest] = process.argv.slice(2)
if (skript.endsWith('finish.py') || rest[0] === '--look') { // check or apply a look: just pass through here
  const plan = rest[0] === '--pruefe' ? null : JSON.parse(fs.readFileSync(rest[1])); for (const c of plan?.clips ?? []) fs.copyFileSync(c.video, c.ziel)
  process.exit(0)
}
const nachher = skript.endsWith('nachher.py'), ordner = rest[!nachher ? 0 : rest[0] === 'aendern' ? 2 : 1], name = nachher ? 'video-nachher' : 'video-C-s1'
fs.appendFileSync(path.join(path.dirname(__filename), 'gestartet.txt'), rest.join(' ') + '\\n')
const i = rest.indexOf('--seed'), seed = i < 0 ? 1 : Number(rest[i + 1])
setTimeout(() => {
  if (seed === 13) { console.error('model broken'); process.exit(3) }
  if (seed === 16) { console.error('Video model LTX needs about 14 GB, 5 GB free. Close other programs'); process.exit(75) }
  if (seed === 17) process.kill(process.pid, 'SIGKILL')
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=192x128:rate=24', '-frames:v', '49', '-pix_fmt', 'yuv420p', path.join(ordner, name + '.mp4')])
  fs.writeFileSync(path.join(ordner, name + '.json'), JSON.stringify({ video: name + '.mp4', sekunden_gesamt: 1, args: [skript, ...rest], ...(rest.includes('--profil') ? { profil: rest[rest.indexOf('--profil') + 1] } : {}) }))
  if (rest[0] === 'aendern') console.log('Changed: kiste: colour\\nNOTE the model does not see "farbe"')
  console.log(JSON.stringify({ video: name + '.mp4' }))
}, 2500)
`

const szene = (name) => ({
  name, sekunden: 2, stil: 'photorealistic film still', ort: 'empty studio',
  objekte: { kiste: { form: 'prim.cube', tags: [{ text: 'a wooden crate', muss: true }] } },
  kamera: { schluessel: [{ t: 0, ort: [0, 1.2, 4], ziel: [0, 0.5, 0], mm: 35 }] }
})

async function server(env = {}, ordner) {
  ordner ??= await mkdtemp(join(tmpdir(), 'regie-mcp-'))
  const ersatz = join(ordner, 'ersatz.js'); await writeFile(ersatz, ERSATZ); await chmod(ersatz, 0o755)
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, REGIE_ORDNER: ordner, REGIE_SPERRE: join(ordner, 'video.lock'), REGIE_VIDEO_PYTHON: ersatz, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  p.stderr.resume()
  const warten = new Map(), frei = []
  createInterface({ input: p.stdout }).on('line', (z) => { const m = JSON.parse(z); (warten.get(m.id) ?? ((x) => frei.push(x)))(m) })
  let n = 0
  const rpc = (method, params) => new Promise((ja) => { const id = ++n; warten.set(id, ja); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
  const ruf = async (name, args) => { const r = (await rpc('tools/call', { name, arguments: args })).result; return { fehler: !!r.isError, text: r.content[0].text, bilder: r.content.filter((c) => c.type === 'image') } }
  const ende = async () => { p.stdin.end(); p.kill(); await rm(ordner, { recursive: true, force: true }) }
  return { p, ordner, rpc, ruf, frei, ende }
}

const bis = async (ruf, id, status) => {
  for (let i = 0; i < 60; i++) {
    const r = await ruf('lauf', { id })
    if (!r.text.includes('video: running')) { assert.match(r.text, new RegExp('video: ' + status)); return r }
    await new Promise((ja) => setTimeout(ja, 200))
  }
  assert.fail('video did not finish')
}

test('protocol: initialize, tools/list, error cases', async () => {
  const s = await server()
  try {
    const i = await s.rpc('initialize', { protocolVersion: '2025-06-18' })
    assert.equal(i.result.serverInfo.name, 'regie')
    assert.equal(i.result.serverInfo.version, JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version)
    assert.ok(i.result.instructions.length < 4096)
    const kleinster = baueFilm(JSON.parse(i.result.instructions.match(/^\{.*\}$/m)[0])) // whoever reads only this writes something that loads
    assert.equal(kleinster.gefuellt.length, 1)
    for (const e of kleinster.einstellungen) assert.deepEqual(lade(e.szene, { formen: FORMEN }).fehler ?? [], [], e.id)
    s.p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    const l = await s.rpc('tools/list')
    assert.deepEqual(l.result.tools.map((t) => t.name), ['anleitung', 'formen', 'ding', 'pruefe', 'rendere', 'lauf', 'aendern', 'looks', 'bereit', 'film'])
    assert.ok(JSON.stringify(l.result.tools.map(({ annotations, ...t }) => t)).length < 6900, 'tool list stays under about 2100 tokens') // annotations are for the client, not for the model
    assert.equal((await s.rpc('gibt/es/nicht')).error.code, -32601)
    assert.equal((await s.rpc('tools/call', { name: '__proto__' })).error.code, -32602)
    s.p.stdin.write('kein json\n[1,2]\nnull\n')
    await s.rpc('ping')
    assert.deepEqual(s.frei.map((m) => m.error.code), [-32700, -32600, -32600])
    assert.match((await s.ruf('formen', { suche: 'person' })).text, /person\.man/)
  } finally { await s.ende() }
})

test('tools/list: every tool has MCP annotations, read-only only for tools that write nothing', async () => {
  const s = await server()
  try {
    const { tools } = (await s.rpc('tools/list')).result
    for (const t of tools) { assert.ok(t.annotations.title, t.name); assert.equal(t.annotations.destructiveHint, false, t.name); assert.equal(t.annotations.openWorldHint, false, t.name); assert.equal(typeof t.annotations.readOnlyHint, 'boolean', t.name) }
    assert.deepEqual(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name), ['anleitung', 'formen', 'bereit'])
  } finally { await s.ende() }
})

test('inputs are checked strictly, nothing lands outside', async () => {
  const s = await server()
  try {
    for (const name of ['../x', 'a/b', 'A', '', 'x'.repeat(65), 5]) assert.ok((await s.ruf('pruefe', { name, szene: szene('x') })).fehler, String(name))
    for (const id of ['../../etc/passwd', 'x/../../..', 'x/0123456789/..', 'x']) assert.ok((await s.ruf('lauf', { id })).fehler, id)
    assert.match((await s.ruf('pruefe', { name: 'a', pfad: '/etc' })).text, /unknown/)
    assert.match((await s.ruf('pruefe', { name: 'a', szene: szene('b') })).text, /must be the same/)
    assert.match((await s.ruf('rendere', { name: 'a', stufe: 'kino' })).text, /invalid/)
    assert.match((await s.ruf('rendere', { name: 'a', stufe: 'video', seed: -1 })).text, /invalid/)
    const bewegt = szene('a'); bewegt.objekte.kiste = { form: 'skelett', bewegung: '../../../../etc/hosts' }
    assert.match((await s.ruf('pruefe', { name: 'a', szene: bewegt })).text, /ERROR .*(outside|missing)/)
    await symlink('/etc/hosts', join(s.ordner, 'szenen', 'weg.json'))
    assert.match((await s.ruf('pruefe', { name: 'weg', szene: szene('weg') })).text, /regular file/)
    assert.equal(existsSync(join(s.ordner, 'x.json')), false)
  } finally { await s.ende() }
})

test('pruefe saves, changes by patch and keeps the old version', async () => {
  const s = await server()
  try {
    const a = await s.ruf('pruefe', { name: 'kiste', szene: szene('kiste') })
    assert.match(a.text, /0 errors/); assert.equal(a.bilder.length, 0)
    const b = await s.ruf('pruefe', { name: 'kiste', aenderung: { objekte: { kiste: { ort: [50, 0, 0] } } }, bild: true })
    assert.match(b.text, /ERROR unsichtbar \[kiste\]/); assert.equal(b.bilder.length, 1)
    assert.equal((await readdir(join(s.ordner, 'ausgabe/kiste/vorher'))).length, 1)
    assert.match((await s.ruf('pruefe', { name: 'kiste', aenderung: JSON.parse('{"__proto__":{"a":1}}') })).text, /not allowed/)
    assert.match((await s.ruf('pruefe', { name: 'kiste', aenderung: { kamera: null } })).text, /ERROR kamera: (is )?missing/)
    const v = await s.ruf('rendere', { name: 'kiste', stufe: 'video' })
    assert.ok(v.fehler); assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
  } finally { await s.ende() }
})

test('ding and programm: save code, change it precisely, use it in the scene, the old version stays', async () => {
  const s = await server(), code = "export const mass = [1, 1, 1]\nexport function baue({ THREE, teil }) {\n  teil('kasten', new THREE.BoxGeometry(1, 1, 1), '#aa3322', { ort: [0, 0.5, 0] })\n}\n"
  try {
    const a = await s.ruf('ding', { name: 'wuerfel', code }); assert.equal(a.fehler, false, a.text); assert.match(a.text, /1 × 1 × 1 m/); assert.equal(a.bilder.length, 1)
    assert.match((await s.ruf('ding', { name: 'wuerfel', ersetze: [{ alt: 'gibtsnicht', neu: 'x' }] })).text, /not found in/)
    assert.match((await s.ruf('ding', { name: 'wuerfel', ersetze: [{ alt: 'BoxGeometry(1, 1, 1)', neu: 'BoxGeometry(1, kaputt, 1)' }] })).text, /dinge\/wuerfel\.js line 3: kaputt/)
    const b = await s.ruf('ding', { name: 'wuerfel', ersetze: [{ alt: 'kaputt', neu: '1' }] }); assert.equal(b.fehler, false, b.text)
    assert.ok((await readdir(join(s.ordner, 'ausgabe/dinge/vorher'))).length >= 1)
    for (const name of ['../x', 'a/b', 'A', '']) assert.ok((await s.ruf('ding', { name, code })).fehler, name)
    const sz = szene('kiste'); sz.objekte.kiste = { form: 'code.wuerfel', text: 'a red cube' }
    assert.match((await s.ruf('pruefe', { name: 'kiste', szene: sz })).text, /0 errors/)
    const p = await s.ruf('pruefe', { name: 'kiste', programm: 'export default () => (' + JSON.stringify(sz) + ')' }); assert.match(p.text, /0 errors/)
    assert.deepEqual((await readdir(join(s.ordner, 'szenen'))).filter((n) => n.startsWith('kiste')), ['kiste.js'])
    assert.match((await s.ruf('pruefe', { name: 'kiste', aenderung: { sekunden: 1 } })).text, /is a program/)
    assert.match((await s.ruf('pruefe', { name: 'kiste', szene: sz })).text, /0 errors/)
    const da = async () => (await readdir(join(s.ordner, 'szenen'))).filter((n) => n.startsWith('kiste')); assert.deepEqual(await da(), ['kiste.json'])
    assert.match((await s.ruf('pruefe', { name: 'kiste', programm: '' })).text, /0 errors/); assert.deepEqual(await da(), ['kiste.json'])
    assert.match((await s.ruf('pruefe', { name: 'kiste', programm: 'export default () => gibtsnicht' })).text, /gibtsnicht[^]*Not saved, szenen\/kiste\.json stays in effect/); assert.deepEqual(await da(), ['kiste.json'])
    for (const [falsch, sagt] of [[{ name: 'kiste', sekunden: 1 }, /objekte[^]*stays in effect/], [{ ...sz, name: 'anders' }, /must be the same[^]*stays in effect/]]) { assert.match((await s.ruf('pruefe', { name: 'kiste', programm: 'export default () => (' + JSON.stringify(falsch) + ')' })).text, sagt); assert.deepEqual(await da(), ['kiste.json']) }
    await rm(join(s.ordner, 'ausgabe/dinge/wuerfel.png')); await symlink(join(s.ordner, 'opfer.txt'), join(s.ordner, 'ausgabe/dinge/wuerfel.png')); await writeFile(join(s.ordner, 'opfer.txt'), 'bleibt')
    assert.equal((await s.ruf('ding', { name: 'wuerfel' })).fehler, false); assert.equal(await readFile(join(s.ordner, 'opfer.txt'), 'utf8'), 'bleibt')
  } finally { await s.ende() }
})

test('SIGTERM ends the server even while the engine is open', { timeout: 60000 }, async () => {
  const s = await server()
  try {
    const p = await s.ruf('pruefe', { name: 'eins', szene: szene('eins') }); assert.equal(p.fehler, false, p.text)
    const zu = new Promise((ja) => s.p.on('close', (code) => ja(code))), los = Date.now(); s.p.kill()
    assert.equal(await Promise.race([zu, new Promise((ja) => setTimeout(() => ja('still running'), 8000).unref())]), 143); assert.ok(Date.now() - los < 5000)
  } finally { s.p.kill('SIGKILL'); await s.ende() }
})

test('video: starts in the background, only one at a time, done and failed', async () => {
  const s = await server()
  try {
    await s.ruf('pruefe', { name: 'kiste', szene: szene('kiste') })
    await s.ruf('pruefe', { name: 'zwei', szene: szene('zwei') })
    const v = await s.ruf('rendere', { name: 'kiste', stufe: 'video', seed: 7 })
    assert.equal(v.fehler, false, v.text)
    const id = v.text.match(/run (kiste\/[0-9a-f]{10})/)[1]
    assert.match((await s.ruf('rendere', { name: 'zwei', stufe: 'video' })).text, /Only one at a time/)
    assert.match((await s.ruf('rendere', { name: 'kiste', stufe: 'vorschau' })).text, /is being computed/)
    const f = await bis(s.ruf, id, 'done')
    assert.equal(f.bilder.length, 1); assert.match(f.text, /frames from the video/)
    const akte = JSON.parse(await readFile(join(s.ordner, 'ausgabe', id, 'video-C-s1.json'), 'utf8'))
    assert.match(akte.args[0], /python\/video\.py$/); assert.deepEqual(akte.args.slice(2), ['--seed', '7', '--profil', PROFILE[VORGABE]])
    assert.match((await s.ruf('lauf', { id, zeiten: [0, 1] })).text, /at s: 0 1/)
    const k = await s.ruf('rendere', { name: 'zwei', stufe: 'video', seed: 13 })
    const g = await bis(s.ruf, k.text.match(/run (zwei\/[0-9a-f]{10})/)[1], 'failed')
    assert.match(g.text, /model broken/)
  } finally { await s.ende() }
})

test('if the video program is missing, no lock is left behind', async () => {
  const s = await server({ REGIE_VIDEO_PYTHON: '/gibt/es/nicht' })
  try {
    await s.ruf('pruefe', { name: 'kiste', szene: szene('kiste') })
    assert.match((await s.ruf('rendere', { name: 'kiste', stufe: 'video' })).text, /not set up/)
    assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
  } finally { await s.ende() }
})

test('models switched off: video says so before rendering, "alles" right in the answer', async () => {
  const s = await server({ REGIE_VIDEO_PYTHON: '', REGIE_ERSATZ: '', REGIE_MODELLE: 'aus' })
  try {
    await s.ruf('pruefe', { name: 'kiste', szene: szene('kiste') })
    const v = await s.ruf('rendere', { name: 'kiste', stufe: 'video' })
    assert.ok(v.fehler); assert.match(v.text, /switched off/); assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
    assert.deepEqual((await readdir(join(s.ordner, 'ausgabe', 'kiste')).catch(() => [])).filter((n) => existsSync(join(s.ordner, 'ausgabe', 'kiste', n, 'tiefe.mp4'))), [], 'nothing rendered')
    if (!existsSync(new URL('../.venv-video/bin/python', import.meta.url))) return // "alles" checks the video stage first
    const a = await s.ruf('film', { name: 'kette', was: 'alles', film: { name: 'kette', welt: { objekte: szene('x').objekte, kamera: szene('x').kamera }, einstellungen: [{ id: 'a', sekunden: 2 }] } })
    assert.equal(a.fehler, false, a.text); assert.match(a.text, /switched off/)
    for (let i = 0; i < 100 && existsSync(join(s.ordner, 'video.lock')); i++) await new Promise((ja) => setTimeout(ja, 100))
  } finally { await s.ende() }
})

test('draft: only with a divisible size, otherwise a clear refusal without a lock', async () => {
  const s = await server()
  try {
    await s.ruf('pruefe', { name: 'krumm', szene: { ...szene('krumm'), groesse: [448, 256] } })
    const k = await s.ruf('rendere', { name: 'krumm', stufe: 'entwurf' })
    assert.ok(k.fehler); assert.match(k.text, /divisible by 128/); assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
    await s.ruf('pruefe', { name: 'kiste', szene: { ...szene('kiste'), groesse: [384, 256] } })
    const v = await s.ruf('rendere', { name: 'kiste', stufe: 'entwurf', seed: 3 }), id = v.text.match(/run (kiste\/[0-9a-f]{10})/)[1]
    await bis(s.ruf, id, 'done')
    assert.deepEqual(JSON.parse(await readFile(join(s.ordner, 'ausgabe', id, 'video-C-s1.json'), 'utf8')).args.slice(2), ['--seed', '3', '--entwurf', '--profil', PROFILE[VORGABE]])
  } finally { await s.ende() }
})

test('aendern: every command with the right arguments, nonsense is refused beforehand', async () => {
  const s = await server()
  try {
    const mann = { ...szene('mann'), sekunden: 1, groesse: [192, 128] }; mann.objekte.mann = { form: 'person.man', tags: [{ text: 'a man' }] }
    mann.effekte = { l: { art: 'licht', ort: [0, 3, 2], radius: [0.1, 8], halten: 1 } }
    await s.ruf('pruefe', { name: 'mann', szene: mann })
    const alt = (await s.ruf('rendere', { name: 'mann', stufe: 'vorschau' })).text.match(/run (mann\/\w{10})/)[1], ordner = join(s.ordner, 'ausgabe', alt)
    assert.match((await s.ruf('aendern', { was: 'gross', lauf: alt })).text, /no video yet/)
    await writeFile(join(ordner, 'video-s1.mp4'), 'x')
    const ungerendert = (await s.ruf('pruefe', { name: 'mann', aenderung: { objekte: { kiste: { groesse: 1.2 } } } })).text.match(/run (mann\/\w{10})/)[1]
    for (const [a, muster] of [
      [{ was: 'aendern' }, /needs "neu"/], [{ was: 'aendern', neu: alt }, /same run/], [{ was: 'aendern', neu: ungerendert }, /not rendered/],
      [{ was: 'objekt' }, /needs "objekte"/], [{ was: 'objekt', objekte: ['hund'] }, /"hund" does not exist/], [{ was: 'objekt', objekte: ['mann', 'kiste'] }, /exactly one/], [{ was: 'objekt', objekte: ['--video'] }, /invalid/],
      [{ was: 'zeit', von: 0.5, bis: 0.5 }, /before "bis"/], [{ was: 'zeit', von: 0, bis: 9 }, /0 to 1\.00 s/], [{ was: 'zeit', von: 0 }, /needs "bis"/],
      [{ was: 'licht', seed: 3 }, /does not apply/], [{ was: 'licht' }, /a model paints the light of the effects/], [{ was: 'gross', von: 1 }, /does not apply/], [{ was: 'verschmelzen' }, /invalid/], [{ was: 'gross', video: 'video-../../x.mp4' }, /invalid/], [{ was: 'gross', video: 'video-fehlt.mp4' }, /"video-fehlt.mp4" does not exist/]
    ]) { const r = await s.ruf('aendern', { lauf: alt, ...a }); assert.ok(r.fehler, JSON.stringify(a)); assert.match(r.text, muster) }
    assert.equal(existsSync(join(s.ordner, 'video.lock')), false); assert.equal(existsSync(join(s.ordner, 'gestartet.txt')), false)
    const neu = (await s.ruf('rendere', { name: 'mann', stufe: 'vorschau' })).text.match(/run (mann\/\w{10})/)[1]
    const { fahrplan, ...frueher } = JSON.parse(await readFile(join(ordner, 'auftrag.json'), 'utf8')); assert.equal(fahrplan, 1); await writeFile(join(ordner, 'auftrag.json'), JSON.stringify(frueher)) // older runs still have the light pass
    for (const [a, args, ziel = alt] of [
      [{ was: 'aendern', neu, seed: 2 }, ['ALT', 'NEU', '--seed', '2'], neu], [{ was: 'zeit', von: 0.25, bis: 0.75, video: 'video-s1.mp4' }, ['ALT', '0.25', '0.75', '--video', 'video-s1.mp4']],
      [{ was: 'gross', objekte: ['mann', 'kiste'], seed: 5 }, ['ALT', '--seed', '5', '--nur', 'mann', 'kiste']], [{ was: 'gesicht' }, ['ALT']], [{ was: 'licht' }, ['ALT']], [{ was: 'objekt', objekte: ['mann'] }, ['ALT', 'mann']]
    ]) {
      const r = await s.ruf('aendern', { lauf: alt, ...a }); assert.ok(!r.fehler, r.text)
      assert.ok(r.text.includes('run ' + ziel)); const f = await bis(s.ruf, ziel, 'done'); assert.equal(/^Changed: kiste: colour\nNOTE the model does not see "farbe"$/m.test(f.text), a.was === 'aendern', f.text)
      const echt = JSON.parse(await readFile(f.text.match(/file: (.*)\.mp4/)[1] + '.json', 'utf8')).args
      assert.match(echt[0], /python\/nachher\.py$/)
      assert.deepEqual(echt.slice(1).map((x) => x.endsWith(alt) ? 'ALT' : x.endsWith(neu) ? 'NEU' : x), [a.was, ...args])
    }
  } finally { await s.ende() }
})

test('film: save, check, render, video per shot, cut', async () => {
  const s = await server()
  try {
    const { name, sekunden, objekte, kamera, ...rest } = szene('x')
    const film = { name: 'paar', groesse: [256, 128], welt: { ...rest, objekte }, einstellungen: [{ id: 'eins', sekunden: 1, kamera }, { id: 'zwei', sekunden: 1, kamera: { schluessel: [{ ...kamera.schluessel[0], mm: 50 }] } }] }
    assert.match((await s.ruf('film', { name: 'paar', was: 'pruefe' })).text, /does not exist/)
    assert.match((await s.ruf('film', { name: '../x', was: 'pruefe' })).text, /invalid/)
    assert.match((await s.ruf('film', { name: 'anders', was: 'pruefe', film })).text, /the same/)
    const p = await s.ruf('film', { name: 'paar', was: 'pruefe', film }); assert.ok(!p.fehler, p.text); assert.match(p.text, /^2 shots: 0 errors[^]*eins zwei/)
    const g = await s.ruf('film', { name: 'paar', was: 'pruefe', aenderung: { einstellungen: [{ ...film.einstellungen[0], von: 0.25, bis: 0.75 }, film.einstellungen[1]] } }); assert.match(g.text, /COST film: about .* for 1\.5 s /, 'the cost counts what the cut shows'); await s.ruf('film', { name: 'paar', was: 'pruefe', film })
    assert.match((await s.ruf('film', { name: 'paar', was: 'schnitt' })).text, /no video-/)
    const r = await s.ruf('film', { name: 'paar', was: 'rendere' }); assert.equal(r.text.match(/rendered/g).length, 2)
    const n = await s.ruf('film', { name: 'paar', was: 'rendere', aenderung: { welt: { objekte: { kiste: { blick: 20 } } } } }); assert.equal(n.text.match(/rendered/g).length, 2)
    assert.equal((await s.ruf('film', { name: 'paar', was: 'rendere' })).text.match(/unchanged/g).length, 2)
    assert.match((await s.ruf('film', { name: 'paar', was: 'video' })).text, /needs "einstellung"/); assert.match((await s.ruf('film', { name: 'paar', was: 'video', einstellung: 'drei' })).text, /available: eins, zwei/)
    for (const x of await readdir(join(s.ordner, 'ausgabe/paar-eins'))) await writeFile(join(s.ordner, 'ausgabe/paar-eins', x, 'rohfarbe.mp4'), 'alt') // rendered by "film alles --profil schnell", which still needs it
    for (const einstellung of ['eins', 'zwei']) {
      const v = await s.ruf('film', { name: 'paar', was: 'video', einstellung }); assert.ok(!v.fehler, v.text)
      const id = v.text.match(/run (paar-\w+\/\w{10})/)[1], farbe = join(s.ordner, 'ausgabe', id, 'rohfarbe.mp4'); await bis(s.ruf, id, 'done')
      if (einstellung === 'eins') assert.ok((await readFile(farbe)).length > 100, 'the colour video is new and not gone'); else assert.equal(existsSync(farbe), false)
    }
    const f = await s.ruf('film', { name: 'paar', was: 'schnitt' }); assert.ok(!f.fehler, f.text); assert.ok(existsSync(join(s.ordner, 'ausgabe/paar/film.mp4')))
  } finally { await s.ende() }
})

test('film with profile ltx25: one pass without colour video, draft and changes work, the size must be divisible by 128', async () => {
  const s = await server(), { objekte, kamera } = szene('x'), ruf = (x) => s.ruf('film', { name: 'neu', ...x })
  try {
    const film = { name: 'neu', profil: 'ltx25', groesse: [256, 256], welt: { sekunden: 1, objekte, kamera }, einstellungen: [{ id: 'a' }] }
    assert.match((await ruf({ was: 'pruefe', film })).text, /COST film: .*profile ltx25, video/)
    const v = await ruf({ was: 'video', einstellung: 'a' }); assert.ok(!v.fehler, v.text)
    const id = v.text.match(/run (neu-a\/\w{10})/)[1]; await bis(s.ruf, id, 'done')
    assert.deepEqual(JSON.parse(await readFile(join(s.ordner, 'ausgabe', id, 'video-C-s1.json'), 'utf8')).args.slice(-2), ['--profil', 'ltx25']); assert.equal(existsSync(join(s.ordner, 'ausgabe', id, 'rohfarbe.mp4')), false)
    const e = await ruf({ was: 'entwurf', einstellung: 'a' }); assert.ok(!e.fehler, e.text); await bis(s.ruf, id, 'done')
    const o = await s.ruf('aendern', { was: 'objekt', lauf: id, objekte: ['kiste'] }); assert.ok(!o.fehler, o.text); await bis(s.ruf, id, 'done')
    await ruf({ was: 'pruefe', film: { ...film, groesse: [256, 192] } }); assert.match((await ruf({ was: 'video', einstellung: 'a' })).text, /divisible by 128.*256 x 192/)
  } finally { await s.ende() }
})

test('film with profile leicht: the video computes without LTX, what needs LTX is refused beforehand', async () => {
  const s = await server(), { objekte, kamera } = szene('x'), ruf = (x) => s.ruf('film', { name: 'leicht', ...x })
  try {
    const film = { name: 'leicht', profil: 'leicht', groesse: [256, 256], welt: { sekunden: 1, objekte, kamera }, einstellungen: [{ id: 'a' }] }
    assert.match((await ruf({ was: 'pruefe', film })).text, /COST film: .*profile leicht, video/)
    assert.match((await ruf({ was: 'entwurf', einstellung: 'a' })).text, /profile "leicht"/); assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
    const v = await ruf({ was: 'video', einstellung: 'a' }); assert.ok(!v.fehler, v.text)
    const id = v.text.match(/run (leicht-a\/\w{10})/)[1]; await bis(s.ruf, id, 'done')
    assert.deepEqual(JSON.parse(await readFile(join(s.ordner, 'ausgabe', id, 'video-C-s1.json'), 'utf8')).args.slice(-2), ['--profil', 'wan'])
    for (const [was, mehr] of [['objekt', { objekte: ['kiste'] }], ['zeit', { von: 0, bis: 0.5 }], ['gross', {}]]) { const r = await s.ruf('aendern', { was, lauf: id, ...mehr }); assert.ok(r.fehler, was); assert.match(r.text, /profile "leicht" without LTX, "\w+" needs LTX/) }
    assert.equal((await readFile(join(s.ordner, 'gestartet.txt'), 'utf8')).trim().split('\n').length, 1, 'nothing started')
    // this is how the background process leaves it when memory runs out
    const ordner = join(s.ordner, 'ausgabe', id), start = Date.now() + 1000
    await writeFile(join(ordner, 'mcp-video.json'), JSON.stringify({ auftrag: 'x', ordner, start })); await writeFile(join(ordner, 'mcp-ende.json'), JSON.stringify({ start, code: 75, angehalten: true, grund: 'Memory was full.' }))
    assert.match((await s.ruf('lauf', { id })).text, /video: stopped: Memory was full\. Finished work stays/)
  } finally { await s.ende() }
})

test('without a background process: when memory runs out the video is stopped, not failed', async () => {
  const s = await server()
  try {
    await s.ruf('pruefe', { name: 'voll', szene: szene('voll') })
    for (const [seed, status] of [[16, 'stopped: Video model LTX needs about 14 GB, 5 GB free\\. Close other programs\\. Finished work stays'], [17, 'stopped: Ran out of memory\\. Finished work stays'], [13, 'failed']]) {
      const r = await s.ruf('rendere', { name: 'voll', stufe: 'video', seed }); assert.ok(!r.fehler, r.text)
      await bis(s.ruf, r.text.match(/run (voll\/\w{10})/)[1], status)
    }
  } finally { await s.ende() }
})

test('two servers with an orphaned lock: exactly one video starts', async () => {
  const a = await server(), b = await server({}, a.ordner)
  try {
    await a.ruf('pruefe', { name: 'eins', szene: szene('eins') }); await a.ruf('pruefe', { name: 'zwei', szene: szene('zwei') })
    for (let runde = 1; runde <= 3; runde++) {
      await writeFile(join(a.ordner, 'video.lock'), JSON.stringify({ pid: 999999, ordner: '/weg', runde }))
      const r = await Promise.all([a.ruf('rendere', { name: 'eins', stufe: 'video' }), b.ruf('rendere', { name: 'zwei', stufe: 'video' })])
      assert.equal(r.filter((x) => !x.fehler).length, 1, r.map((x) => x.text).join('\n---\n')); assert.match(r.find((x) => x.fehler).text, /Only one at a time/)
      const [wer, i] = r[0].fehler ? [b, 1] : [a, 0]
      await bis(wer.ruf, r[i].text.match(/run (\w+\/\w{10})/)[1], 'done')
      assert.equal((await readFile(join(a.ordner, 'gestartet.txt'), 'utf8')).trim().split('\n').length, runde)
    }
    assert.deepEqual((await readdir(a.ordner)).filter((n) => n.startsWith('video.lock.')), [])
  } finally { b.p.kill(); await a.ende() }
})

test('if the process cannot be recorded, it does not keep running unnoticed', async () => {
  const s = await server()
  try {
    await s.ruf('pruefe', { name: 'kiste', szene: szene('kiste') })
    const id = (await s.ruf('rendere', { name: 'kiste', stufe: 'vorschau' })).text.match(/run (kiste\/\w{10})/)[1]
    await mkdir(join(s.ordner, 'ausgabe', id, 'mcp-video.json', 'x'), { recursive: true }) // a folder cannot be replaced
    assert.ok((await s.ruf('rendere', { name: 'kiste', stufe: 'video' })).fehler)
    await new Promise((ja) => setTimeout(ja, 300))
    assert.equal(execFileSync('ps', ['-axww', '-o', 'command=']).toString().split('\n').filter((z) => z.includes(s.ordner) && z.includes('video.py')).length, 0)
    assert.equal(existsSync(join(s.ordner, 'video.lock')), false)
  } finally { await s.ende() }
})

test('lock: many processes on an orphaned one, exactly one wins per round', async () => {
  const ordner = await mkdtemp(join(tmpdir(), 'regie-sperre-')), pfad = join(ordner, 's.lock')
  const kind = join(ordner, 'k.mjs')
  await writeFile(kind, `import { nimm } from ${JSON.stringify(new URL('../src/film/sperre.js', import.meta.url).href)}
while (Date.now() < Number(process.argv[3])) {}
console.log(await nimm(process.argv[2]) ? 'ja' : 'nein'); setTimeout(() => {}, 1500)`)
  try {
    for (let runde = 0; runde < 4; runde++) {
      await writeFile(pfad, runde % 2 ? '{kaputt' : JSON.stringify({ pid: 999999, merkmal: 'x', runde }))
      const los = Date.now() + 500
      const aus = await Promise.all(Array.from({ length: 8 }, () => new Promise((ja) => { const p = spawn(process.execPath, [kind, pfad, String(los)]); let t = ''; p.stdout.on('data', (d) => { t += d }); p.on('close', () => ja(t.trim())) })))
      assert.equal(aus.filter((x) => x === 'ja').length, 1, aus.join())
    }
    await rm(pfad)
    const meine = await nimm(pfad, { ordner: 'x' }); assert.equal((await halter(pfad)).ordner, 'x'); assert.equal(await nimm(pfad), null)
    await gibFrei(pfad, 'fremd'); assert.ok(existsSync(pfad)); await gibFrei(pfad, meine); assert.deepEqual((await readdir(ordner)).sort(), ['k.mjs'])
  } finally { await rm(ordner, { recursive: true, force: true }) }
})

test('film alles runs in the background, holds the lock and reports its status', async () => {
  const s = await server()
  try {
    const eine = (id) => ({ id, sekunden: 2 })
    const film = { name: 'kette', welt: { objekte: szene('x').objekte, kamera: szene('x').kamera }, einstellungen: [eine('a'), eine('b')] }
    assert.match((await s.ruf('film', { name: 'kette', was: 'stand' })).text, /not been started here yet/)
    assert.match((await s.ruf('film', { name: 'kette', was: 'rendere', film, gross: true })).text, /only apply to "alles"/)
    const start = await s.ruf('film', { name: 'kette', was: 'alles', film })
    assert.equal(start.fehler, false, start.text)
    assert.match((await s.ruf('film', { name: 'kette', was: 'alles' })).text, /a video is already running \(film kette\)/)
    const warte = async () => {
      for (let i = 0; i < 900; i++) { // without a GPU rendering takes minutes
        const r = await s.ruf('film', { name: 'kette', was: 'stand' })
        if (!r.text.includes('alles: running')) return r.text
        await new Promise((ja) => setTimeout(ja, 200))
      }
      assert.fail('alles did not finish')
    }
    const t = await warte()
    assert.match(t, /alles: done/)
    assert.match(t, /\[b\] video: [\d.]+ s/)
    assert.ok(existsSync(join(s.ordner, 'ausgabe', 'kette', 'film.mp4')))
    await s.ruf('film', { name: 'kette', was: 'alles' })
    assert.match(await warte(), /\[a\] video: already there, skipped/)
    assert.equal((await readFile(join(s.ordner, 'gestartet.txt'), 'utf8')).trim().split('\n').length, 2)
  } finally { await s.ende() }
})

test('anleitung: files by name, sections, nothing outside', async () => {
  const s = await server()
  try {
    const a = (x) => s.ruf('anleitung', x), alle = (await a({})).text
    assert.match(alle, /^---\nname: regie[^]*names: .*places/)
    for (const name of ['actions', 'dressing', 'places', 'storyboard', 'camera', 'references/format.md', 'wucht', 'film-kurier']) assert.ok(!(await a({ name })).fehler, name)
    const kurz = (await a({ name: 'places' })).text; assert.ok(kurz.length < 12000); assert.match(kurz, /Sections with "teil": .*alley/)
    assert.ok(!(await a({ name: 'format' })).text.includes('Cut here'), 'printed in full is not called cut')
    assert.match((await a({ name: 'places', teil: 'alley' })).text, /^### alley\n/)
    assert.match((await a({ name: 'actions', teil: 'stumble' })).text, /^### Stumble/)
    assert.equal(JSON.parse((await a({ name: 'film-kurier', teil: 's2' })).text).id, 's2'); assert.ok(JSON.parse((await a({ name: 'film-kurier', teil: 'ecke' })).text).objekte, 'a scene of the film')
    for (const x of [{ name: '../../AGENTS' }, { name: '/etc/passwd' }, { name: '__proto__' }, { teil: 'x' }, { name: 'places', teil: 'mars' }, { name: 'film-kurier', teil: '__proto__' }, { name: 'camera', teil: '' }]) assert.ok((await a(x)).fehler, JSON.stringify(x))
  } finally { await s.ende() }
})
