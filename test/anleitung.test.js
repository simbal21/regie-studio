// Guides for the LLM: what they show as JSON must load, and they must stay short.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { lade } from '../src/szene/format.js'
import { FORMEN } from '../src/engine/lauf.js'
import { PROFILE, baueFilm } from '../src/film/film.js'
import { LEBEN, ORTE } from '../src/szene/fuellung.js'
import { HALTUNGEN } from '../src/szene/kurz.js'
import { KULISSEN } from '../src/engine/kulisse.js'
import { kameraSatz } from '../src/szene/fahrten.js'
import { lies as besetze } from '../src/szene/besetzung.js'

const ORDNER = fileURLToPath(new URL('../skills/regie', import.meta.url)), lies = (n) => readFileSync(join(ORDNER, n), 'utf8')
const BEISPIELE = fileURLToPath(new URL('../szenen/beispiele', import.meta.url)), worte = (t) => [...t.matchAll(/`([^`]+)`/g)].map((m) => m[1])
const laedt = (film, wo) => { for (const e of film.einstellungen) assert.deepEqual(lade(e.szene, { formen: FORMEN }).fehler ?? [], [], `${wo} ${e.id}`) }
const kamera = { schluessel: [{ ort: [0, 1.5, 6], ziel: [0, 1, 0], mm: 28 }] }

test('SKILL.md: short enough to always be read in full, the example loads, every guide is linked', () => {
  const s = lies('SKILL.md')
  assert.ok(s.length < 8100, `${s.length} characters`)
  const film = baueFilm(JSON.parse(s.match(/```json\n([^]*?)```/)[1])) // the first thing an LLM sees: a whole film in short form
  assert.ok(film.einstellungen.length >= 2 && film.gefuellt.length === 1)
  laedt(film, 'SKILL.md')
  for (const n of readdirSync(join(ORDNER, 'references'))) assert.ok(s.includes(n), n)
})

test('actions.md: every recipe loads', () => {
  const rezepte = [...lies('references/actions.md').matchAll(/^### (.*)\n[^]*?(?=^#|$(?![^]))/gm)].flatMap(([t, name]) => [...t.matchAll(/```json\n([^]*?)```/g)].map((m) => [name, JSON.parse(`{${m[1]}}`)]))
  assert.ok(rezepte.length >= 5)
  for (const [name, { stoesse, ...objekte }] of rezepte) {
    for (const [, kontakt] of JSON.stringify(objekte).matchAll(/"erlaubt_kontakt":\["(\w+)"/g)) objekte[kontakt] ??= { form: 'person.man' }
    const { fehler } = lade({ name: 'x', sekunden: 4, objekte, kamera, ...(stoesse ? { stoesse } : {}) }, { formen: FORMEN })
    assert.deepEqual(fehler ?? [], [], name)
  }
})

test('dressing.md: the small life examples load', () => {
  const objekte = JSON.parse(lies('references/dressing.md').match(/```json\n([^]*?)```/)[1])
  assert.deepEqual(lade({ name: 'x', sekunden: 3, objekte, kamera }, { formen: FORMEN }).fehler ?? [], [])
})

test('places.md: every place of the engine is mentioned', () => {
  const p = lies('references/places.md'), orte = [...FORMEN].filter((f) => f.startsWith('env.'))
  assert.ok(orte.length > 20)
  for (const f of orte) assert.ok(new RegExp(`\\b${f.slice(4)}\\b`).test(p), f)
})

test('SKILL.md: every camera word, shape and command really exists', () => {
  const s = lies('SKILL.md'), satz = s.match(/^Moves:[^]*?$/m)[0], fehler = []
  for (const w of worte(satz)) for (const t of w.split(' ').length > 3 || /^(vorn|tief) /.test(w) ? w.split(' ') : [w]) kameraSatz(t, (m) => m === 'x', fehler)
  assert.deepEqual(fehler, [])
  const cli = readFileSync(new URL('../src/cli.js', import.meta.url), 'utf8'), mcp = readFileSync(new URL('../src/mcp.js', import.meta.url), 'utf8')
  for (const b of ['pruefe', 'brett', 'alles', 'formen']) assert.ok(s.includes('`' + b + '`') && cli.includes(b) && mcp.includes(b), b)
  for (const f of ['stand', 'aendern', 'aenderung', 'anleitung']) assert.ok(s.includes('`' + f + '`') && mcp.includes(f), f)
  for (const z of ['EFFORT', 'traege']) assert.ok(s.includes(z) && ['aufwand', 'schnittpruefung'].some((d) => readFileSync(new URL(`../src/pruefung/${d}.js`, import.meta.url), 'utf8').includes(z)), z)
  assert.ok(!/"?details"?:/.test(s), 'no details')
})

test('format.md: names every field, place, pose and set piece, the examples load', () => {
  const s = lies('references/format.md'), alle = new Set(worte(s).flatMap((w) => w.split(/[^\w]+/)))
  const erlaubt = (roh, wo) => lade(roh, { formen: FORMEN }).fehler.find((f) => f.startsWith(wo + ':') && f.includes('unknown (allowed')).match(/allowed: (.*?)\)/)[1].split(', ')
  const intern = ['gefuellt', 'fenster', 'folgt'] // only written by the code itself
  const roh = (mehr, o) => ({ name: 'x', sekunden: 4, objekte: { a: { form: 'prop.box', ...o } }, kamera, ...mehr })
  for (const k of [...erlaubt(roh({ zzz: 1 }), 'szene'), ...erlaubt(roh({}, { zzz: 1 }), 'objekte.a')]) assert.ok(intern.includes(k) || alle.has(k), k)
  for (const k of [...Object.keys(ORTE), ...Object.keys(LEBEN), ...KULISSEN]) assert.ok(alle.has(k), k)
  for (const k of Object.keys(HALTUNGEN)) assert.ok(alle.has(k.replace(/_[lr]$/, '')), k)
  const bloecke = [...s.matchAll(/```json\n([^]*?)```/g)]
  assert.ok(bloecke.length)
  for (const [, b] of bloecke) assert.deepEqual(lade({ ...roh(), objekte: JSON.parse(`{${b}}`) }, { formen: FORMEN }).fehler ?? [], [], b)
})

test('example films in short form: load, place recognised, each under 700 tokens', () => {
  const orte = []
  for (const n of ['kueche', 'autobahn', 'wald', 'raumstation']) {
    const text = readFileSync(join(BEISPIELE, `film-${n}.json`), 'utf8'), film = baueFilm(JSON.parse(text))
    assert.ok(text.length < 1700, `${n}: ${text.length} characters`) // measured about 2.6 characters per token
    assert.equal(film.gefuellt.length, 1, n); orte.push(film.gefuellt[0].split(',')[0])
    laedt(film, n)
  }
  assert.deepEqual(orte, ['kueche', 'autobahn', 'wald', 'raumstation'])
})

test('format.md: "besetzung" names words the body really understands, and what hangs by its handle', () => {
  const s = lies('references/format.md'), mit = (x) => JSON.stringify(besetze('slim woman, 28, brown hair, ' + x, 'person.woman')), ohne = mit('white shirt')
  for (const w of ['bun', 'braids', 'ponytail', 'bob', 'tights', 'overalls', 'dress', 'tracksuit']) { assert.ok(s.includes('`' + w + '`'), w); assert.notEqual(mit('red ' + w), ohne, w) }
  assert.match(s, /toolbox, bucket, suitcase, bag and basket hang from their handle/)
  assert.match(s, /placed first/); assert.match(lies('SKILL.md'), /place it built/)
})
test('editing.md: profile, limits of morph and scene names as in the code', () => {
  const e = lies('references/editing.md'), [, vor, nach] = /const RAND = \[(\d+), (\d+)\]/.exec(readFileSync(new URL('../src/film/film.js', import.meta.url), 'utf8'))
  assert.ok(e.includes(`${vor} frames before the cut and ${nach} after`))
  for (const p of Object.keys(PROFILE)) assert.ok(e.includes(`"profil": "${p}"`) || e.includes(`\`${p}\``), p)
  assert.match(e, /`"profil": "ltx25"` in the film or `--profil ltx25` for one run/)
  const film = (szene, mehr = {}) => baueFilm({ name: 'x', szenen: { [szene]: { sekunden: 4, objekte: { nurse: { form: 'person.woman', text: 'the nurse!' }, van: { form: 'vehicle.van', text: 'a van', ort: [3, 0, 0] } } } }, einstellungen: ['2 stand nurse halbnah', { bis: 4, kamera: 'stand van halbtotal', ...mehr }] })
  assert.match(e, /Scene names: a-z, 0-9, `-` and `_`, at most 48/); film('a_b-' + '1'.repeat(44)); for (const n of ['a'.repeat(49), 'Küche']) assert.throws(() => film(n), /at most 48/)
  assert.match(e, /for a shot without them `"ohne": \["nurse"\]`/); assert.deepEqual(film('a', { ohne: ['nurse'] }).einstellungen.map((x) => 'nurse' in x.szene.objekte), [true, false])
})
