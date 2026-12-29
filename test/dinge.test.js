// "form": "ding.<name>": ready models from vorrat/dinge everywhere shapes are allowed.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DINGE, MASSE, aehnliche, sucheFormen } from '../src/szene/formen.js'
import { lade } from '../src/szene/format.js'
import { alsText, groesse, luecken, quellen } from '../werkzeuge/quellen.mjs'
import { FORMEN, formenBild, formenListe, mitBuehne, oeffne, pruefe } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-dinge-')), ohne = !FORMEN.has('ding.kiste') && 'vorrat/dinge missing'
after(() => rmSync(ordner, { recursive: true, force: true }))
const ding = (form, mehr = {}) => ({ form, tags: [{ text: 'x' }], ...mehr })
const szene = (objekte, mehr = {}) => ({ name: 'd', sekunden: 1, seed: 3, groesse: [384, 256], objekte, kamera: { schluessel: [{ t: 0, ort: [0, 1.6, 7], ziel: [0, 0.8, 0], mm: 28 }] }, ...mehr })
const auf = async (s) => { const p = join(ordner, 's.json'); writeFileSync(p, JSON.stringify(s)); return oeffne(p) }
const arten = async (s) => { const o = await auf(s); return (await mitBuehne(o, async (seite, bau) => (await pruefe(o, seite, bau)).befunde)).map((b) => b.art + ':' + b.wo) }

test('search: name, English name, keyword and umlaut, several words narrow down', { skip: ohne }, () => {
  assert.deepEqual(MASSE['ding.kiste'], [DINGE.kiste.mass[1], DINGE.kiste.mass[0], DINGE.kiste.mass[2]])
  for (const wort of ['ding.obstkiste', 'wooden crate', 'markt crate']) assert.ok(sucheFormen(wort).includes('ding.obstkiste'), wort)
  assert.deepEqual(sucheFormen('crate').filter((n) => /ding\.kiste/.test(n)), [], 'the dark chests read like suitcases, searching "crate" gets the slatted crate')
  assert.ok(sucheFormen('Straße').includes('ding.laterne')); assert.ok(sucheFormen('gasse').length > sucheFormen('gasse street lamp').length)
  assert.match(formenListe('ding.laterne'), /^ding\.laterne [\d.]+ × 3\.\d+ × [\d.]+, cast iron street lamp$/m)
  assert.match(formenListe(), /"ding\.<name>": .*\bkiste\b/)
})
test('wrong name: the error names what might be meant', { skip: ohne }, () => {
  assert.equal(aehnliche('ding.latern')[0], 'ding.laterne'); assert.ok(aehnliche('ding.mülltonne').includes('ding.tonne')); assert.deepEqual(aehnliche('ding.qqqq'), []); assert.deepEqual(aehnliche(''), [])
  assert.match(lade(szene({ a: ding('ding.kist') }), { formen: FORMEN }).fehler.join(), /objekte\.a\.form: "ding\.kist" does not exist\. Similar: ding\.kiste/)
  assert.ok(aehnliche('x'.repeat(1e5)).length === 0)
})
test('assets: every file with source, author, free licence, under 80 MB, and QUELLEN.md is current', { skip: ohne }, () => {
  assert.deepEqual(luecken(), [])
  assert.deepEqual([...new Set(quellen().map((e) => e.lizenz))].filter((l) => !['CC0-1.0', 'own work', 'MIT and CC0-1.0', 'Apache-2.0, data CC0-1.0', 'Apache-2.0'].includes(l)), [], 'only CC0 and own work, otherwise justify here and in THIRD_PARTY.md')
  assert.ok(groesse() < 80e6, (groesse() / 1e6).toFixed(1) + ' MB')
  assert.equal(readFileSync(new URL('../vorrat/QUELLEN.md', import.meta.url), 'utf8'), alsText(), 'rewrite with: node werkzeuge/quellen.mjs')
  const l = quellen(); assert.ok(luecken([{ ...l[0], lizenz: undefined }, ...l.slice(1)]).length === 1 && luecken(l.slice(1)).length === 1) // really does report
})
test('id: counts the models used, not the whole asset set', { skip: ohne }, async () => {
  const s = szene({ a: ding('ding.kiste') }), k = async () => (await auf(s)).kennung, vorher = await k(), { kiste, tonne } = DINGE
  try {
    DINGE.tonne = { ...tonne, en: ['other', 'others'] }; assert.equal(await k(), vorher)
    DINGE.kiste = { ...kiste, en: ['other', 'others'] }; assert.notEqual(await k(), vorher)
  } finally { Object.assign(DINGE, { kiste, tonne }) }
  assert.equal(await k(), vorher)
})
test('swarm: models with many triangles at most 60', { skip: ohne }, () => {
  const f = (form) => lade(szene({ a: ding(form, { schwarm: { art: 'gruppe', anzahl: 80, raum: [5, 0, 5] } }) }), { formen: FORMEN }).fehler.join()
  assert.match(f('ding.' + Object.keys(DINGE).find((n) => DINGE[n].dreiecke > 1000)), /1 to 60/); assert.equal(f('ding.' + Object.keys(DINGE).find((n) => DINGE[n].dreiecke < 1000)), '')
})
test('stage: path, auf, an, physics, size, swarm; clay stays grey', { skip: ohne }, async () => {
  const s = await auf(szene({
    kiste: ding('ding.kiste', { ort: [0, 0, 0], groesse: 2 }), karton: ding('ding.karton', { auf: 'kiste', ort: [0, 0, 0] }), faehrt: ding('ding.tonne', { weg: [{ t: 0, ort: [-2, 0, 0] }, { t: 1, ort: [-1.4, 0, 0] }] }),
    faellt: ding('ding.muellsack', { ort: [2, 1.5, 0], physik: { art: 'koerper' } }), viele: ding('ding.fass', { ort: [0, 0, -3], schwarm: { art: 'gruppe', anzahl: 5, raum: [5, 0, 1] } }),
    mann: ding('person.man', { ort: [1, 0, 1] }), traegt: ding('ding.karton', { an: 'mann', teil: 'hand_r', groesse: 0.6 }), laterne: ding('ding.laterne', { ort: [-3, 0, -1] })
  }))
  await mitBuehne(s, async (seite, bau) => {
    const [a, b] = await seite.evaluate(() => [0, 1].map((t) => window.regie.messe(t))), h = DINGE.kiste.mass[1] * 2
    assert.ok(Math.abs(a.objekte.karton.unten - h) < 0.05, 'lies on the crate: ' + a.objekte.karton.unten); assert.ok(a.objekte.faellt.unten > 1.3 && b.objekte.faellt.unten < 0.1)
    for (const id of ['kiste', 'faehrt', 'viele', 'laterne']) assert.ok(a.objekte[id].bild > 0, id)
    assert.ok(b.objekte.traegt.unten > 0.5)
    const p = (await pruefe(s, seite, bau)).befunde.filter((x) => /durchdringt|schwebt|versinkt|steckt/.test(x.art)); assert.deepEqual(p, [])
    const clay = await seite.evaluate(async () => { const im = new Image(); im.src = 'data:image/png;base64,' + window.regie.bild(0, ['clay']).clay; await im.decode(); const g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0); return [...g.getImageData(150, 100, 80, 60).data] })
    for (let i = 0; i < clay.length; i += 4) assert.ok(Math.max(clay[i], clay[i + 1], clay[i + 2]) - Math.min(clay[i], clay[i + 1], clay[i + 2]) < 12)
  })
  const bild = await formenBild('ding.kiste'); assert.ok(bild.length > 5000)
})
test('contact on real triangles: free inside the open bin, not in the wall, the same when rotated and scaled', { skip: ohne }, async () => {
  const ball = (ort) => ding('prop.ball', { ort, groesse: 0.8 }), r = DINGE.tonne.mass[2] / 2
  assert.ok(!(await arten(szene({ t: ding('ding.tonne'), b: ball([0, 0.35, 0]) }))).includes('durchdringt:t + b'))
  assert.ok((await arten(szene({ t: ding('ding.tonne'), b: ball([0, 0.35, r]) }))).includes('durchdringt:t + b'))
  // bench rotated by 90 degrees and twice as large: the block sticks into the backrest at the top, not in front of it above the seat
  const bank = ding('ding.bank_stadt', { blick: 90, groesse: 2 }), klotz = (x) => ding('prim.cube', { groesse: 0.3, ort: [x, 1.4, 0.2] })
  assert.ok((await arten(szene({ t: bank, b: klotz(0.6) }))).includes('durchdringt:t + b')); assert.ok(!(await arten(szene({ t: bank, b: klotz(0) }))).includes('durchdringt:t + b'))
})
test('what belongs on a wall or ceiling may hang, a crate in the air may not', { skip: ohne }, async () => {
  const an = (platz) => 'ding.' + Object.keys(DINGE).find((n) => DINGE[n].platz === platz), a = await arten(szene({ w: ding(an('wand'), { ort: [-1, 1.2, 0] }), d: ding(an('decke'), { ort: [0, 1.5, 0] }), k: ding('ding.kiste', { ort: [1, 1, 0] }) }))
  assert.deepEqual(a.filter((x) => x.startsWith('schwebt')), ['schwebt:k'])
})
test('box, bucket, suitcase and basket hang from the hand instead of standing on it; the handle runs in walking direction', { skip: ohne }, async () => {
  const an = (form, mehr) => ding(form, { an: 'mann', teil: 'hand_r', ...mehr }), formen = ['ding.werkzeugkasten', 'ding.holzeimer', 'ding.koffer', 'ding.korb', 'ding.kanister']
  for (const form of formen) await mitBuehne(await auf(szene({ mann: ding('person.man', { besetzung: 'man, 40, short grey hair, navy jacket, blue jeans', blick: 180 }), last: an(form) })), async (seite) => {
    const { hand, unten, dreh } = await seite.evaluate(() => ({ hand: window.regie.punkte('mann', 0.5).handR[1], unten: window.regie.messe(0.5).objekte.last.unten, dreh: window.regie.lage(0.5).last.dreh })), h = DINGE[form.slice(5)].mass[1]
    assert.ok(Math.abs(hand + 0.02 - h - unten) < 0.03, form + ': hand ' + hand + ', bottom edge ' + unten + ', height ' + h); if (/kasten|koffer/.test(form)) assert.ok(Math.abs(Math.cos(dreh)) < 0.3, form + ' across: ' + dreh)
  })
  for (const groesse of [1, 0.75, 0.5]) await mitBuehne(await auf(szene({ mann: ding('person.man', { blick: 180 }), last: an('prop.suitcase', { groesse }) })), async (seite) => { const { dreh } = (await seite.evaluate(() => window.regie.lage(0.5))).last; assert.ok(Math.abs(Math.cos(dreh)) < 0.3, 'small suitcase ' + groesse + ' across: ' + dreh) })
})