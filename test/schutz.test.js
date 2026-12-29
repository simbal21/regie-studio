// Honestly measured memory, and camera suggestions for films outside the project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { speicher, WURZEL } from '../src/engine/lauf.js'
import { blickwinkel } from '../src/szene/blickwinkel.js'

const dir = mkdtempSync(join(tmpdir(), 'regie-schutz-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))

test('free memory counts as in python/speicher.py: free, file-backed and purgeable, not what macOS reports as pressure', async () => {
  const pfad = process.env.PATH, G = 2 ** 30 / 16384
  writeFileSync(join(dir, 'sysctl'), `#!/bin/sh
for n in "$@"; do case $n in hw.pagesize) echo 16384;; vm.page_free_count) echo ${2 * G};; vm.page_pageable_external_count) echo ${3 * G};; vm.page_purgeable_count) echo ${G};; kern.memorystatus_level) echo 90;; esac; done
`, { mode: 0o755 })
  try { process.env.PATH = dir + delimiter + pfad; assert.equal(await speicher(), 6) } finally { process.env.PATH = pfad }
})

test('blickwinkel: relative motions are resolved from the film, writes only under REGIE_ORDNER', { timeout: 120000 }, async () => {
  const film = join(dir, 'film.json'), alt = process.env.REGIE_ORDNER
  copyFileSync(join(WURZEL, 'szenen/bewegungen/kreuzung-mann.json'), join(dir, 'gang.json'))
  writeFileSync(film, JSON.stringify({ name: 'blickprobe', groesse: [256, 256], natuerlich: false, welt: { sekunden: 1, objekte: { mann: { form: 'person.man', bewegung: 'gang.json', tags: [{ text: 'a man', muss: true }] } }, kamera: { schluessel: [{ ort: [0, 1.5, 6], ziel: [0, 1, 0] }] } }, einstellungen: [{ id: 'a' }] }))
  try {
    process.env.REGIE_ORDNER = dir
    const b = await blickwinkel(film, 'a')
    assert.equal(b.motiv, 'mann'); assert.ok(b.beste.length > 1, JSON.stringify(b)); assert.equal(b.bild, join(dir, 'ausgabe/blickprobe/blickwinkel/bogen.jpg')); assert.ok(existsSync(b.bild))
    assert.ok(!existsSync(join(WURZEL, 'ausgabe/blickprobe'))); assert.deepEqual(readdirSync(dir).filter((n) => n.startsWith('.')), [], 'nothing is left behind')
  } finally { if (alt === undefined) delete process.env.REGIE_ORDNER; else process.env.REGIE_ORDNER = alt }
})
