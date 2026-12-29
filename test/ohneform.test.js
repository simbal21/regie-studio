// Texts that name things without a shape (src/szene/ohneform.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { nurGebautes, ohneform } from '../src/szene/ohneform.js'
import { baueFilm } from '../src/film/film.js'
import { befunde } from '../src/pruefung/pruefung.js'
import { lade } from '../src/szene/format.js'
import { FORMEN } from '../src/engine/lauf.js'

const o = (form, look, mehr = {}) => ({ form, tags: look ? [{ art: 'look', text: look }] : [], details: [], ...mehr })
const szene = (objekte, mehr = {}) => ({ objekte, ort: '', stil: '', seed: 1, details: {}, ablauf: [], effekte: {}, ...mehr })
const da = (x) => ohneform(x).map((b) => `${b.stufe} ${b.wo} ${b.text.split(' in ')[0]}`)

test('the documented cases are reported', () => {
  assert.deepEqual(da(szene({ wand: o('prim.wall', 'a brick wall with doorways') })), ['warnung wand "doorways"'])
  assert.deepEqual(da(szene({ k: o('prop.crate') }, { ort: 'narrow alley, hanging laundry, stacked crates' })), ['hinweis ort "laundry"'])
  assert.deepEqual(da(szene({ m: o('person.man', 'a man holding a paper bag, a lanyard around his neck') })), ['warnung m "bag", "lanyard"'])
  assert.deepEqual(da(szene({ rad: o('vehicle.bicycle') }, { details: { mitte: ['a folding table over the bike'] } })), ['hinweis details "table"'])
})

test('exempt: the object itself, clothing, body, traces, material, word parts, dresser', () => {
  const objekte = {
    a: o('prim.wall', 'a grimy station wall with cracks, moss and rain stains', { details: ['a pale rectangle where a picture used to hang', 'a chipped door frame'] }),
    b: o('person.woman', 'a young woman in a rust jacket and black boots, damp hair, hands in her pockets, a thin wedding ring'),
    c: o('prim.cylinder', 'a bare light bulb'),
    d: o('prim.cube', 'a paper bakery bag'),
    f: o('prim.wall', 'brick front with many windows', { gefuellt: true })
  }
  assert.deepEqual(da(szene(objekte, { ort: 'stone floor, wet cobblestones, trampled leaves, without a fence', details: { vorn: ['bag straps crossing the frame', 'a wall clock shadow', 'soft window light'] } })), [])
})

test('present through shape, thing, set piece part, swarm and effect', () => {
  const objekte = {
    haus: o('kulisse', 'house front', { kulisse: 'fassade', mass: [10, 6, 1.1], dichte: 0.7 }),
    bank: o('ding.bank_stadt'), lampe: o('prop.streetlightSingle'),
    tauben: o('animal.bird', 'grey pigeons', { schwarm: { art: 'gruppe' } })
  }
  const effekte = { e: { text: 'billowing smoke around a burning car' }, staub: { text: 'a rolling wall of dust' } }
  assert.deepEqual(da(szene(objekte, { effekte, ort: 'yard, low brick walls behind a sofa' })), ['hinweis ort "sofa"'])
  assert.deepEqual(da(szene(objekte, { effekte, details: { hinten: ['doors and windows', 'a bench under an old lamp', 'two pigeons beside the car'] } })), [])
})

test('hook in the check: look is a warning, ort a note', async () => {
  const { szene: s, fehler } = lade({ name: 't', sekunden: 1, kamera: { schluessel: [{ ort: [0, 1, 5], ziel: [0, 1, 0] }] }, ort: 'yard, hanging laundry', objekte: { wand: { form: 'prim.wall', tags: [{ text: 'a brick wall with doorways' }] } } }, { formen: FORMEN })
  assert.deepEqual(fehler, [])
  const b = (await befunde(s, [], { tempo: [], achse: [] }, [])).filter((x) => x.art === 'ohne-form')
  assert.deepEqual(b.map((x) => [x.stufe, x.wo]), [['warnung', 'wand'], ['hinweis', 'ort']])
})

test('examples: no word without a shape and no "details", an LLM learns from them', () => {
  const S = new URL('../szenen/', import.meta.url), namen = [...readdirSync(new URL('beispiele/', S)).filter((n) => n.endsWith('.json')).map((n) => 'beispiele/' + n), 'film-kurier.json', 'film-platz.json']
  for (const n of namen) {
    const text = readFileSync(new URL(n, S), 'utf8'), roh = JSON.parse(text)
    assert.ok(!text.includes('"details"'), n)
    const szenen = roh.einstellungen ? baueFilm(roh).einstellungen.map((e) => e.szene) : [roh]
    for (const s of szenen) { const l = lade(s, { formen: FORMEN }); assert.deepEqual(l.fehler ?? [], [], n); assert.deepEqual(da(l.szene), [], n) }
  }
})

test('filling line: unbuilt things drop out of the location, the first piece and built things stay, a note names them', () => {
  const s = szene({ k: o('prop.crate', '', { gefuellt: true }) }, { ort: 'wet back yard before dawn, one sodium light, stacked crates and dumpsters with a sofa, heavy rain' })
  const { ort, ungebaut } = nurGebautes(s)
  assert.equal(ort, 'wet back yard before dawn, one sodium light, stacked crates, heavy rain'); assert.deepEqual(ungebaut, ['dumpsters', 'sofa'])
  assert.deepEqual(ohneform({ ...s, ort, ungebaut }).map((b) => [b.stufe, b.wo]), [['hinweis', 'fuellung']])
  assert.deepEqual(nurGebautes({ ...s, ort: 'yard, heavy rain' }), { ort: 'yard, heavy rain', ungebaut: [] })
})