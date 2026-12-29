// "film alles" with the background process: the profile leicht loads no LTX, and waiting or stopping is explained.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as dienst from '../src/film/dienst.js'
import { WURZEL } from '../src/engine/lauf.js'

const PY = join(WURZEL, '.venv-video/bin/python'), ohne = existsSync(PY) ? false : 'environment missing'

function probe(mehr = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'regie-ablauf-')), pfad = join(dir, 'film.json'), sperre = join(dir, 'video.lock')
  const env = { ...process.env, REGIE_DIENST: '1', REGIE_ERSATZ: join(dir, 'ersatz.py'), REGIE_ERSATZ_LOG: join(dir, 'log.jsonl'), REGIE_ERSATZ_DAUER: '0.1', REGIE_SPERRE: sperre, REGIE_ORDNER: dir, REGIE_VIDEO_PYTHON: '', REGIE_ABNAHME_PYTHON: join(dir, 'pruefer.js') }
  writeFileSync(env.REGIE_ERSATZ, `import sys\nsys.path.insert(0, ${JSON.stringify(join(WURZEL, 'test'))})\nimport ersatzkern\ndef setze(d):\n    ersatzkern.setze(d)\n    import kette\n    kette.PROFILE["wan"][0][1]["breite"] = 256\n`)
  writeFileSync(env.REGIE_ABNAHME_PYTHON, '#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.argv[6], JSON.stringify({ bestanden: true, befunde: [], zahlen: {} }))\n', { mode: 0o755 })
  writeFileSync(pfad, JSON.stringify({ name: 'probe', groesse: [256, 256], welt: { sekunden: 1, objekte: { kiste: { form: 'prim.cube', tags: [{ text: 'a crate' }] } }, kamera: { schluessel: [{ ort: [0, 1.3, 4], ziel: [0, 0.5, 0] }] } }, einstellungen: [{ id: 'a' }, { id: 'b', sekunden: 1.3 }], profil: 'schnell', ...mehr }))
  const alles = (...schalter) => {
    const kind = spawn(process.execPath, [join(WURZEL, 'src/cli.js'), 'film', 'alles', pfad, ...schalter], { env, stdio: ['ignore', 'pipe', 'pipe'] }), x = { aus: '', ende: new Promise((ja) => kind.on('close', ja)) }
    for (const s of [kind.stdout, kind.stderr]) s.setEncoding('utf8').on('data', (d) => { x.aus += d })
    return x
  }
  const log = () => existsSync(env.REGIE_ERSATZ_LOG) ? readFileSync(env.REGIE_ERSATZ_LOG, 'utf8').trim().split('\n').map((z) => JSON.parse(z)) : []
  return { dir, sperre, env, alles, log, ende: () => rmSync(dir, { recursive: true, force: true }) }
}

test('Profile leicht: the whole film with the small model, LTX and its text model never load', { skip: ohne, timeout: 120000 }, async () => {
  const p = probe()
  try {
    const l = p.alles('--profil', 'wan'); assert.equal(await l.ende, 0, l.aus)
    assert.deepEqual([...new Set(p.log().map((x) => x.modell))], ['wan']); assert.equal(p.log().filter((x) => x.was === 'oberflaeche').length, 2)
    assert.match(l.aus, /^\[a\] video: /m); assert.doesNotMatch(l.aus, /umwelt/)
    const n = p.log().length, m = p.alles('--profil', 'leicht'); assert.equal(await m.ende, 0, m.aus); assert.equal(p.log().length, n)
    for (const falsch of [['--profil', 'ltx2'], ['--profil']]) { const x = p.alles(...falsch); assert.equal(await x.ende, 1); assert.match(x.aus, /--profil leicht/) }
  } finally { p.ende() }
})

test('if the background process waits for a foreign model or stops, the film says why', { skip: ohne, timeout: 240000 }, async () => {
  const p = probe()
  try {
    p.env.REGIE_DIENST_PYTHON = join(p.dir, 'dienst.js')
    writeFileSync(p.env.REGIE_DIENST_PYTHON, `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path'), ordner = process.argv[3], lege = (n, x) => { fs.writeFileSync(path.join(ordner, 'neu'), JSON.stringify(x)); fs.renameSync(path.join(ordner, 'neu'), path.join(ordner, n)) }
lege('stand.json', { laeuft: [], schlange: [], wartet: 'Foreign video, PID 4711' }); lege('dienst.json', { pid: process.pid, merkmal: ordner })
process.stdin.resume().on('end', () => process.exit())
setTimeout(() => lege('stand.json', { laeuft: [], schlange: [], wartet: null }), 2500)
setInterval(() => { for (const n of fs.readdirSync(ordner).filter((n) => n.endsWith('.auftrag.json'))) { lege(n.replace('.auftrag.', '.ergebnis.'), { code: 75, angehalten: true, grund: 'Memory was full. Close other programs', zeilen: [] }); fs.rmSync(path.join(ordner, n)) } }, 4000)
`, { mode: 0o755 })
    const l = p.alles(); let stand = ''
    for (let i = 0; i < 2400 && !/waiting for/.test(stand); i++) { stand = await dienst.standText(p.sperre); await new Promise((ja) => setTimeout(ja, 50)) }
    assert.match(stand, /^waiting for Foreign video, PID 4711$/m)
    assert.equal(await l.ende, 2, l.aus)
    assert.equal(l.aus.match(/WAITING for Foreign video, PID 4711/g)?.length, 1, l.aus); assert.match(l.aus, /no longer waiting/)
    assert.match(l.aus, /Stopped: Memory was full\. Close other programs\. Finished work stays, the same command resumes there/)
  } finally { p.ende() }
})