// "details": the contract in scene, film and auftrag.json, plus the finding "kahl" (bare).
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lade, auftrag, EBENEN } from '../src/szene/format.js'
import { baueFilm } from '../src/film/film.js'
import { FORMEN, oeffne, mitBuehne, pruefe } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-details-'))
after(() => rmSync(ordner, { recursive: true, force: true }))
const kamera = { schluessel: [{ ort: [0, 1.5, 6], ziel: [0, 1, 0], mm: 28 }] }
const mann = (mehr = {}) => ({ form: 'person.man', tags: [{ text: 'a man' }], ...mehr })
const szene = (mehr = {}, objekte = { mann: mann() }) => ({ name: 'd', sekunden: 1, groesse: [384, 256], objekte, kamera, ...mehr })
const leer = Object.fromEntries(EBENEN.map((k) => [k, []]))
const film = (welt, shot = {}) => baueFilm({ name: 'f', welt: { objekte: { mann: mann({ details: ['wool scarf'] }) }, kamera, sekunden: 1, ...welt }, einstellungen: [{ id: 'a', ...shot }] })

test('auftrag.json: always six keys and one list per object', () => {
  const a = auftrag(lade(szene(), { formen: FORMEN }).szene)
  assert.deepEqual(a.details, leer); assert.deepEqual(a.objekte[0].details, [])
  const b = auftrag(lade(szene({ details: { leben: ['pigeons'] } }, { mann: mann({ details: ['canvas bag'] }) }), { formen: FORMEN }).szene)
  assert.deepEqual(b.details, { ...leer, leben: ['pigeons'] }); assert.deepEqual(b.objekte[0].details, ['canvas bag'])
  assert.doesNotMatch(b.voll, /pigeons|canvas/)
})
test('wrong shapes are errors', () => {
  for (const x of [{ details: [] }, { details: null }, { details: { oben: ['x'] } }, { details: { vorn: 'x' } }, { details: { vorn: [''] } }, { details: { vorn: { ersetzt: true } } }, { absicht_leer: 'ja' }])
    assert.equal(lade(szene(x), { formen: FORMEN }).szene, null, JSON.stringify(x))
  assert.equal(lade(szene({}, { mann: mann({ details: 'hat' }) }), { formen: FORMEN }).szene, null)
})
test('film: a layer extends or replaces the world, the world stays untouched', () => {
  const welt = { details: { vorn: ['railing'], hinten: ['posters'], luft: ['dust'] } }
  const f = film(welt, { details: { vorn: ['wet leaves', 'railing'], hinten: { ersetzt: true, texte: ['brick wall'] }, luft: { ersetzt: true } } })
  assert.deepEqual(f.einstellungen[0].szene.details, { vorn: ['railing', 'wet leaves'], hinten: ['brick wall'], luft: [] })
  assert.deepEqual(welt.details, { vorn: ['railing'], hinten: ['posters'], luft: ['dust'] })
  assert.deepEqual(film(welt).einstellungen[0].szene.details, welt.details)
  assert.equal(film({}).einstellungen[0].szene.details, undefined)
  assert.deepEqual(film({}, { details: { boden: ['litter'] } }).einstellungen[0].szene.details, { boden: ['litter'] })
})
test('film: a wrong replacement is named', () => {
  for (const x of [{ ersetzt: false, texte: ['x'] }, { ersetzt: true, liste: ['x'] }, { texte: ['x'] }, { ersetzt: true, texte: 'x' }])
    assert.throws(() => film({}, { details: { vorn: x } }), /details\.vorn/, JSON.stringify(x))
})

let nr = 0
const lauf = async (s) => { const p = join(ordner, `s${nr++}.json`); writeFileSync(p, JSON.stringify(s)); return oeffne(p) }
const kahl = async (s) => { const o = await lauf(s); return (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde.filter((b) => b.art === 'kahl') }

test('id: changed details are a changed description', async () => {
  const k = async (s) => (await lauf(s)).kennung, a = await k(szene({ details: { vorn: ['a'] } }))
  assert.notEqual(a, await k(szene({ details: { vorn: ['b'] } })))
  assert.notEqual(a, await k(szene({ details: { vorn: ['a'] } }, { mann: mann({ details: ['hat'] }) })))
})
test('kahl: note with numbers, silent with intent and in a full scene', async () => {
  const [b, ...mehr] = await kahl(szene())
  assert.equal(mehr.length, 0); assert.equal(b.stufe, 'hinweis')
  for (const x of [/front 0 shapes/, /\d+ % of the frame/, /nothing cropped/, /life in the background/, /Suggestion:.*"fuellung": one line/, /ding\.\*/]) assert.match(b.text, x)
  assert.match((await kahl(szene({ ort: 'old kitchen at night' })))[0].text, /"fuellung": "old kitchen at night"/)
  assert.deepEqual(await kahl(szene({ absicht_leer: true })), [])
  const drei = ['one', 'two', 'three'], texte = Object.fromEntries(EBENEN.map((k) => [k, drei]))
  assert.match((await kahl(szene({ details: texte }, { mann: mann({ details: drei }) })))[0].text, /back 0 shapes/, 'texts do not fill a frame')
  assert.doesNotMatch(b.text, /details/)
  const voll = szene({}, {
    mann: mann(), kiste: { form: 'prop.crate', ort: [1, 0, 0] },
    vorn: { form: 'prim.cube', ort: [-1.3, 0, 3.2], groesse: 1.2 },
    wand: { form: 'prim.cube', ort: [0, 0, -12], groesse: 14 }, tonne: { form: 'prop.barrel', ort: [-2, 0, -4.4] },
    leute: { form: 'person.man', ort: [1.5, 0, -4.4], schwarm: { art: 'passanten', anzahl: 3, raum: [3, 0, 1.5] }, tags: [{ text: 'passers-by' }] }
  })
  assert.deepEqual(await kahl(voll), [])
})

const befundeVon = async (s) => { const o = await lauf(s); return (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde }
const klein = async (dinge, extra = {}) => (await befundeVon(szene(extra, { mann: mann(), ...dinge }))).filter((b) => ['kleinleben', 'tempo'].includes(b.art) || (b.art === 'klein' && b.wo !== 'mann'))
test('kleinleben: warns when no animal and no leaves are in the frame, silent with intent', async () => {
  const [b, ...mehr] = await klein({})
  assert.deepEqual(mehr, []); assert.equal(b.stufe, 'warnung'); assert.equal(b.wo, 'szene'); assert.match(b.text, /scheu.*treiben.*dressing\.md.*absicht_leer/)
  assert.deepEqual(await klein({}, { absicht_leer: true }), [])
})
test('kleinleben: what is seen counts. Close to the lens is enough; far, hidden or only a moment is not', async () => {
  const { ort: [x, y, z] } = szene().kamera.schluessel[0], quer = (weit, seite = 0.5, hoch = y) => [{ t: 0, ort: [x - seite, hoch - 0.1, z - weit], durch: true }, { t: 1, ort: [x + seite, hoch + 0.1, z - weit], durch: true }]
  const vogel = (weit, bis = 1, von = 0, weg = quer(weit)) => ({ form: 'animal.bird', tags: [{ text: 'grey pigeon' }], von, bis, weg })
  assert.deepEqual(await klein({ taube: vogel(1.6) }), [], 'close')
  assert.deepEqual(await klein({ taube: vogel(4.4) }), [], 'big enough for "kleinleben", then no "klein" either')
  assert.ok(!(await klein({ taube: vogel(9, 1, 0, quer(9, 8)) })).some((b) => b.art === 'tempo'), '16 m/s is flying, not walking too fast')
  assert.deepEqual(await klein({ hund: { form: 'animal.dog', ort: [0.2, 0, 4.9], blick: 90, tags: [{ text: 'brown dog' }] } }, { kamera: { schluessel: [{ ort: [0, 0.55, 6], ziel: [0, 0.75, 0], mm: 35 }] } }), [], 'the feet may be below the frame edge')
  const sieben = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ['taube' + i, vogel(3.2, 1, 0, [{ t: 0, ort: [x - 1.4 + 0.4 * i, y - 0.3 + 0.1 * (i % 3), z - 3.2], durch: true }, { t: 1, ort: [x - 0.9 + 0.4 * i, y - 0.1 + 0.1 * (i % 3), z - 3.2], durch: true }])]))
  assert.deepEqual(await klein(sieben), [], 'seven birds built one by one are a flock')
  const winzig = { form: 'animal.bird', groesse: 0.35, ort: [x, 0, z - 4], schwarm: { art: 'gruppe', anzahl: 50, raum: [3, 0, 2] }, tags: [{ text: 'tiny birds' }] }, wand = { form: 'prim.cube', ort: [x, y - 1, z - 1], groesse: [3, 2, 0.1] }
  for (const [was, dinge, text] of [['fern', { taube: vogel(14) }, /too small to be noticed/], ['kurz', { taube: vogel(1.6, 0.6, 0.4) }, /only for a moment/], ['verdeckt', { taube: vogel(1.6), wand }, /no small animal/], ['viele Winzige', { taube: winzig }, /too small to be noticed/]]) {
    const l = await klein(dinge), b = l.find((q) => q.art === 'kleinleben')
    assert.match(b?.text ?? '', text, was); assert.ok(!l.some((q) => q.art === 'klein' && q.wo === 'taube'), 'not the same twice')
  }
})
test('kleinleben: silent indoors and with big faces. Main figure and filling are not dropped', async () => {
  const { ort: [x, y, z] } = szene().kamera.schluessel[0], nah = { schluessel: [{ ort: [0, 1.6, 0.9], ziel: [0, 1.6, 0], mm: 50 }] }
  assert.deepEqual(await klein({}, { ort: 'small kitchen, morning' }), [], 'kitchen')
  assert.deepEqual((await befundeVon(szene({ kamera: nah }, { mann: mann({ blick: 180 }) }))).filter((b) => b.art === 'kleinleben'), [], 'face')
  const fern = { form: 'animal.dog', ort: [x, 0, z - 13], tags: [{ text: 'brown dog', muss: true }] }
  assert.ok((await befundeVon(szene({}, { hund: fern }))).some((b) => b.art === 'klein' && b.wo === 'hund'), 'the main figure still gets "klein"')
  const o = await lauf(szene({}, { mann: mann(), taube: { form: 'animal.bird', ort: [x + 1.5, 0, z - 8], tags: [{ text: 'grey pigeon' }] } })); o.szene.objekte.taube.gefuellt = true
  const b = (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde.find((q) => q.art === 'kleinleben')
  assert.equal(b?.wo, 'szene'); assert.match(b.text, /"taube" from the filling/)
})
test('a bird on a soft path also flies exactly on the frames, not only between them', async () => {
  const { ort: [x, y, z] } = szene().kamera.schluessel[0], o = await lauf(szene({}, { taube: { form: 'animal.bird', tags: [{ text: 'grey pigeon' }], weg: [{ t: 0, ort: [x - 0.5, y, z - 1.6], durch: true }, { t: 1, ort: [x + 0.5, y, z - 1.6], durch: true }] } }))
  const flaechen = await mitBuehne(o, (seite) => seite.evaluate((fps) => [6, 8, 10, 12, 14, 16].map((i) => window.regie.messe(i / fps).objekte.taube.bild), o.szene.fps))
  assert.ok(Math.min(...flaechen) > 0 && Math.max(...flaechen) / Math.min(...flaechen) > 1.4, 'the wings flap: ' + flaechen)
})