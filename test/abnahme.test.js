// Acceptance check in the flow: a stand-in program instead of the model, python/test_abnahme.py tests the measurement itself.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'regie-abnahme-')), ersatz = join(dir, 'ersatz.js'), video = join(dir, 'video-s1.mp4')
writeFileSync(ersatz, `#!/usr/bin/env node
const fs = require('node:fs'), [, , , ordner, video, , akte] = process.argv
fs.appendFileSync(ordner + '/rufe.txt', 'x')
if (video.includes('kaputt')) { console.error('Modell fehlt'); process.exit(1) }
const b = video.includes('s1') ? [{ art: 'mensch_zuviel', schwere: 3, von: 0, bis: 1.24, ort: [0, 0, 0.5, 1], text: 'Fremder' }] : []
fs.writeFileSync(akte, JSON.stringify({ bestanden: !b.length, befunde: b, zahlen: {} }))
process.exit(b.length ? 4 : 0)
`); chmodSync(ersatz, 0o755)
process.env.REGIE_ABNAHME_PYTHON = ersatz
const { abnahmeDa, alsZeilen, lohntNeu, nimmAb, note } = await import('../src/pruefung/abnahme.js')
test.after(() => rmSync(dir, { recursive: true, force: true }))

test('the result sits next to the video and is measured again only for a new video', async () => {
  const rufe = () => readFileSync(join(dir, 'rufe.txt'), 'utf8').length
  writeFileSync(video, '')
  const [a] = await Promise.all([nimmAb(dir, video), nimmAb(dir, video)])
  assert.equal(rufe(), 1)
  assert.deepEqual([a.bestanden, lohntNeu(a), a.bogen], [false, true, video.replace('.mp4', '-abnahme.png')])
  assert.deepEqual(alsZeilen(a, '[x]').slice(0, 2), ['acceptance check [x]: failed', '  REDO 0.0-1.2 s Fremder (25 % from left, 50 % from top)'])
  utimesSync(video, new Date(), new Date(Date.now() + 5000))
  await nimmAb(dir, video)
  assert.equal(rufe(), 2)
})

test('a measurement error does not hold up the next one', async () => {
  for (const n of ['video-kaputt.mp4', 'video-s2.mp4']) writeFileSync(join(dir, n), '')
  const [a, b] = await Promise.allSettled(['video-kaputt.mp4', 'video-s2.mp4'].map((n) => nimmAb(dir, join(dir, n))))
  assert.match(a.reason.message, /Modell fehlt/)
  assert.equal(b.value.bestanden, true)
})

test('only what another seed can fix is rerolled', () => {
  const mit = (...b) => ({ befunde: b.map(([art, schwere]) => ({ art, schwere })) })
  assert.deepEqual([['tempo', 3], ['wie_render', 3], ['glied_aufgeloest', 2], ['hand_zuviel', 3]].map((b) => lohntNeu(mit(b))), [false, false, false, true])
  assert.ok(note(mit(['ding_zuviel', 3])) > note(mit(['ding_zuviel', 2], ['tempo', 2])))
  assert.equal(abnahmeDa(), true)
})
