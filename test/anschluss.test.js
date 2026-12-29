// Short form "handlung", feedback from the storyboard, new film fields on the board, orphans after a hard stop, new MCP paths.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { baueFilm, oeffneFilm, liesRueckmeldung, rueckmeldungText } from '../src/film/film.js'
import { brett } from '../src/film/brett.js'
import { nimm, gibFrei, halter, kindAkte } from '../src/film/sperre.js'

const WURZEL = fileURLToPath(new URL('..', import.meta.url))
const ordner = mkdtempSync(join(tmpdir(), 'regie-anschluss-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
const kamera = { schluessel: [{ t: 0, ort: [0, 1.5, 4], ziel: [0, 1, 0], mm: 35 }] }
const film = () => ({
  name: 'an', groesse: [256, 192],
  welt: { stil: 'film still', ort: 'hall', objekte: { frau: { form: 'person.woman', tags: [{ text: 'a woman in red' }] } } },
  einstellungen: [{ id: 'eins', sekunden: 2, handlung: { frau: 'she turns' }, kamera }, { id: 'zwei', sekunden: 1, handlung: { frau: [{ text: 'she nods', von: 0.2, bis: 0.6 }] }, kamera }]
})
const oeffne = async (v) => { const p = join(ordner, 'film.json'); writeFileSync(p, JSON.stringify(v)); return oeffneFilm(p, { wurzel: ordner }) }

test('handlung appends to the tags, errors are named', async () => {
  const [a, b] = baueFilm(film()).einstellungen
  assert.deepEqual(a.szene.objekte.frau.tags, [{ text: 'a woman in red' }, { text: 'she turns', art: 'handlung' }])
  assert.deepEqual(b.szene.objekte.frau.tags[1], { text: 'she nods', von: 0.2, bis: 0.6, art: 'handlung' })
  const f = await oeffne(film())
  assert.equal(f.einstellungen[1].lauf.szene.objekte.frau.tags.length, 2)
  for (const [handlung, muster] of [[{ mann: 'x' }, /"mann" does not exist/], [{ __x: 1 }, /does not exist/], [{ frau: '' }, /text or/], [{ frau: [] }, /text or/], [{ frau: { text: 'x', art: 'look' } }, /text or/], [{ frau: 3 }, /text or/], ['she', /object name/]]) {
    const v = film(); v.einstellungen[0].handlung = handlung
    assert.throws(() => baueFilm(v), muster, JSON.stringify(handlung))
  }
  const w = film(); w.welt.handlung = { frau: 'x' }
  assert.throws(() => baueFilm(w), /on the shot/)
})

test('feedback: both languages, nothing is silently lost', () => {
  const f = baueFilm(film())
  const r = liesRueckmeldung('> Rückmeldung zum Film "an" (Zeiten …)\r\neins: ändern\n- eins @ 1.2 s: näher: ran\neins @ 0,4 s (zu früherem Stand): alt\nzwei: good\ngesamt: wärmer\ndrei: gut\nfrei getippt', f)
  assert.deepEqual(r.einstellungen.map((e) => [e.id, e.urteil, e.notizen.length]), [['eins', 'aendern', 2], ['zwei', 'gut', 0]])
  assert.deepEqual(r.einstellungen[0].notizen[1], { t: 0.4, text: 'alt', frueher: true })
  assert.deepEqual(r.unklar, ['drei: gut', 'frei getippt'])
  assert.match(rueckmeldungText(r), /== eins: change\n1\.2 s: näher: ran[^]*== overall\nwärmer[^]*unassigned/)
  assert.match(liesRueckmeldung('Feedback on film "other"', f).unklar[0], /"other"/)
  assert.match(rueckmeldungText(liesRueckmeldung('', f)), /No feedback/)
})

test('board knows sound list, lettering, end card, speed, look', async () => {
  const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a])
  ff('-f', 'lavfi', '-i', 'sine=d=3', join(ordner, 'musik.wav'))
  const v = film()
  Object.assign(v, { ton: ['musik.wav', { datei: 'fehlt.wav' }], look: 'vergilbt', schrift: [{ text: 'Titel', bis: 1 }], endkarte: { sekunden: 1, schrift: [{ text: 'Ende <b>' }] } })
  v.einstellungen[0].geschwindigkeit = 0.5
  v.einstellungen[0].schrift = [{ text: 'Zeile', von: 3 }] // only still inside the shot at half speed
  const b = await brett(await oeffne(v)), s = readFileSync(b.ziel, 'utf8'), d = JSON.parse(/id="daten">(.*?)<\/script>/.exec(s)[1])
  assert.ok(Math.abs(b.sekunden - (4.0833 + 1.0417 + 1 - 0.5)) < 0.3, String(b.sekunden))
  assert.equal(d.teile.length, 3)
  assert.equal(d.teile[2].name, 'End card')
  assert.ok(d.teile[0].kurve.length === Math.round(d.teile[0].sekunden * 24) && d.teile[0].kurve.at(-1) <= 2.05)
  assert.equal(d.schrift.length, 3)
  assert.equal(d.schrift.find((x) => Math.abs(x.los - 3) < 1e-6) !== undefined, true)
  for (const muster of ['Look</h3><p>vergilbt', 'music: musik.wav', '0.5×', 'id="m"', 'id="c2"']) assert.ok(s.includes(muster), muster)
  assert.ok(!s.includes('Ende <b>'))
  assert.ok(b.hinweise.some((x) => x.includes('fehlt.wav')))
  assert.equal((s.match(/<section class="karte" data-i/g) ?? []).length, 2)
})

test('orphan: if the child of a dead holder lives, the lock stays held', async () => {
  const sperre = join(ordner, 'video.lock')
  const kind = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)', 'regie-probe-kind'], { stdio: 'ignore' })
  try {
    await new Promise((ja) => kind.once('spawn', ja))
    writeFileSync(sperre, JSON.stringify({ pid: 999999, merkmal: 'tot' }))
    writeFileSync(kindAkte(sperre), JSON.stringify({ pid: kind.pid, merkmal: 'fremder befehl', lauf: 'x' }))
    assert.equal(await halter(sperre), null, 'a foreign process with the same number does not count')
    writeFileSync(kindAkte(sperre), JSON.stringify({ pid: kind.pid, merkmal: 'regie-probe-kind', lauf: 'film x' }))
    assert.equal((await halter(sperre)).waise, true)
    assert.equal(await nimm(sperre), null)
    rmSync(sperre)
    assert.equal(await nimm(sperre), null, 'even without a lock file')
    const weg = new Promise((ja) => kind.once('exit', ja)); kind.kill(); await weg
    const meine = await nimm(sperre); assert.ok(meine); await gibFrei(sperre, meine)
  } finally { kind.kill() }
})

test('film alles killed hard: the next start finds the Python child', async () => {
  const ersatz = join(ordner, 'lange.js'), sperre = join(ordner, 'hart.lock')
  writeFileSync(ersatz, `#!/usr/bin/env node\nif (process.argv[2].endsWith('video.py')) setTimeout(() => {}, 60000)\n`); chmodSync(ersatz, 0o755)
  const v = film(); v.name = 'hart'; v.einstellungen.length = 1
  const pfad = join(ordner, 'hart.json'); writeFileSync(pfad, JSON.stringify(v))
  const lauf = spawn(process.execPath, [join(WURZEL, 'src/cli.js'), 'film', 'alles', pfad], { env: { ...process.env, REGIE_ORDNER: ordner, REGIE_SPERRE: sperre, REGIE_VIDEO_PYTHON: ersatz }, stdio: 'ignore' })
  let waise
  try {
    for (let i = 0; i < 300 && !existsSync(kindAkte(sperre)); i++) await new Promise((ja) => setTimeout(ja, 200))
    const weg = new Promise((ja) => lauf.once('exit', ja)); lauf.kill('SIGKILL'); await weg
    waise = await halter(sperre)
    assert.equal(waise?.waise, true)
    assert.match(waise.merkmal, /python\/video\.py /)
    assert.equal(await nimm(sperre), null)
  } finally { lauf.kill('SIGKILL'); if (waise?.waise) process.kill(waise.pid, 'SIGKILL') }
})

test('MCP: looks, bereit, camera, notes', { timeout: 120000 }, async () => {
  const eigen = mkdtempSync(join(tmpdir(), 'regie-mcp2-')), ersatz = join(eigen, 'ersatz.js'), echt = join(WURZEL, '.venv-video/bin/python')
  // video.py is faked, finish.py runs for real (no model)
  writeFileSync(ersatz, `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process')
const [skript, ...rest] = process.argv.slice(2), ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a])
if (skript.endsWith('finish.py')) { try { process.stdout.write(execFileSync(${JSON.stringify(echt)}, [skript, ...rest])) } catch (e) { process.stderr.write(e.stderr); process.exit(1) } }
else {
  fs.appendFileSync(path.join(path.dirname(__filename), 'gestartet.txt'), path.basename(skript) + ' ' + rest.join(' ') + '\\n')
  ff('-f', 'lavfi', '-i', 'testsrc=size=256x128:rate=24', '-frames:v', '25', '-pix_fmt', 'yuv420p', path.join(rest[0], 'video-s1.mp4'))
  fs.writeFileSync(path.join(rest[0], 'video-s1.json'), JSON.stringify({ video: 'video-s1.mp4' }))
}
`); chmodSync(ersatz, 0o755)
  const p = spawn(process.execPath, [join(WURZEL, 'src/mcp.js')], { env: { ...process.env, REGIE_ORDNER: eigen, REGIE_SPERRE: join(eigen, 'v.lock'), REGIE_VIDEO_PYTHON: ersatz }, stdio: ['pipe', 'pipe', 'ignore'] })
  const warten = new Map(); let n = 0
  createInterface({ input: p.stdout }).on('line', (z) => { const m = JSON.parse(z); warten.get(m.id)?.(m) })
  const ruf = (name, args) => new Promise((ja) => { const id = ++n; warten.set(id, (m) => ja({ fehler: !!m.result.isError, text: m.result.content[0].text, bilder: m.result.content.filter((c) => c.type === 'image') })); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n') })
  const fertig = async (id) => { for (let i = 0; i < 100; i++) { const r = await ruf('lauf', { id }); if (!r.text.includes(': running')) return r; await new Promise((ja) => setTimeout(ja, 100)) } assert.fail('runs forever') }
  const gestartet = () => readFileSync(join(eigen, 'gestartet.txt'), 'utf8').trim().split('\n')
  try {
    const szene = { name: 'k', sekunden: 1, groesse: [256, 128], stil: 'film still', ort: 'studio', objekte: { kiste: { form: 'prim.cube', tags: [{ text: 'a crate', muss: true }] } }, kamera }
    const a = await ruf('pruefe', { name: 'k', szene, kamera: 0 })
    assert.match(a.text, /CAMERA [^]*"ort"/, a.text)
    const id = a.text.match(/run (k\/\w{10})/)[1]
    assert.match((await ruf('looks', { lauf: id })).text, /no video yet/)
    const s = await ruf('rendere', { name: 'k', stufe: 'video' }); assert.ok(!s.fehler, s.text)
    const b = await fertig(id)
    assert.match(b.text, /video: done/, b.text); assert.equal(b.bilder[0].mimeType, 'image/jpeg')
    assert.match(gestartet().at(-1), /^video\.py \S+( --profil \w+)?$/)
    const jpg = join(eigen, 'klein.jpg'); writeFileSync(jpg, Buffer.from(b.bilder[0].data, 'base64'))
    assert.equal(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', jpg]).toString().trim(), '1024')
    if (existsSync(echt)) {
      assert.match((await ruf('looks', {})).text, /vergilbt/)
      const bogen = await ruf('looks', { lauf: id }); assert.ok(!bogen.fehler, bogen.text); assert.equal(bogen.bilder.length, 1)
      const l = await ruf('looks', { lauf: id, look: 'vergilbt', werte: { staerke: 0.5, tonwert: 0.5, linse: 'klassisch', material: '35mm' } }); assert.ok(!l.fehler, l.text); assert.match(l.text, /look-vergilbt\.mp4/); assert.equal(l.bilder.length, 1)
      assert.match((await ruf('looks', { lauf: id, look: 'gibtsnicht' })).text, /finish:/)
      assert.match((await ruf('looks', { lauf: id, look: 'vergilbt', werte: { ziel: '/tmp/x' } })).text, /allowed are/)
      assert.match((await ruf('looks', { look: 'vergilbt' })).text, /need "lauf"/)
    }
    assert.match((await ruf('bereit', {})).text, /engine/)
    const f = film()
    const t = await ruf('film', { name: 'an', was: 'notizen', film: f, text: 'eins @ 0.5 s: näher' }); assert.match(t.text, /== eins\n0\.5 s: näher/, t.text)
    assert.match((await ruf('film', { name: 'an', was: 'notizen' })).text, /needs "text"/)
    assert.match((await ruf('film', { name: 'an', was: 'kamera', einstellung: 'zwei' })).text, /"ort"/)
  } finally { p.stdin.end(); p.kill(); rmSync(eigen, { recursive: true, force: true }) }
})
