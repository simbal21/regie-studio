// One action, many angles (src/szene/szenen.js): windows on one clock, shorthand, cut findings.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { baueFilm } from '../src/film/film.js'
import { gerechnet } from '../src/szene/szenen.js'
import { lade } from '../src/szene/format.js'
import { ARTEN, GROESSEN, VERLAEUFE, WINKEL, kameraSatz } from '../src/szene/fahrten.js'
import { entfalte, handlungSatz } from '../src/szene/kurz.js'
import { budget, schnittBefunde, traege, wirbel } from '../src/pruefung/schnittpruefung.js'

const grund = (mehr = {}, einstellungen = ['1.5 vorweg frau halbnah | Los', '3 stand frau+tor total', 'ende heran frau.kopf nah']) => ({ name: 'probe', groesse: [1152, 640], welt: { stil: 'film', ort: 'street', objekte: { tor: { form: 'prim.cube', ort: [0, 0, -6] } } },
  szenen: { a: { sekunden: 5, momente: { knall: 2 }, objekte: { frau: { form: 'person.woman', weg: [{ t: 0, ort: [0, 0, 0], gang: 'run' }, { t: 5, ort: [0, 0, 20] }], tags: [{ text: 'she', von: 1, bis: 4 }] } }, ...mehr } }, einstellungen })
const film = (...a) => baueFilm(grund(...a)).einstellungen
const falsch = (roh, muster) => assert.throws(() => baueFilm(roh), (e) => { assert.match(e.liste.join('\n'), muster); return true })

test('lines become windows on one clock', () => {
  const e = film()
  assert.deepEqual(e.map((x) => x.uhr && [x.uhr.von, x.uhr.bis]), [[0, 1.5], [1.5, 3], [3, 5]])
  assert.equal(e[0].absicht, 'Los')
  for (const x of e) {
    const { szene, fehler } = lade(x.szene, { formen: new Set(['person.woman', 'prim.cube']) }); assert.deepEqual(fehler, [])
    assert.equal(szene.bilder, gerechnet(Math.round((x.uhr.bis - x.uhr.von) * 24)))
  }
  assert.equal(e[0].bis, 1.5)
})
test('at most one block more is computed than is seen, and enough for every transition', () => {
  assert.deepEqual([1, 24, 25, 26, 38, 118].map(gerechnet), [25, 25, 25, 33, 41, 121])
  for (let n = 1; n < 480; n++) { const m = gerechnet(n); assert.ok(m >= n && (m - 1) % 8 === 0 && m >= 25 && (m === 25 || m - n < 8), n + ' ' + m) }
  // verschmelzen takes at most 25 frames from each side (raender in python/nachher.py), dissolves lie within what can be seen
  assert.match(readFileSync(new URL('../python/nachher.py', import.meta.url), 'utf8'), /min\(25, [^]*min\(24, /)
  const [, b] = film({}, ['0.5 stand frau', { bis: 1.2, kamera: 'stand tor', uebergang: { art: 'blende', dauer: 0.4 } }]); assert.deepEqual([b.uebergang.bilder, Math.round(b.bis * 24), lade(b.szene).szene.bilder], [10, 17, 25])
})
test('scene names become folder names: no path to the outside', () => {
  for (const n of ['../weg', '/../../opfer', 'A', '', 'a b', 'x'.repeat(49)]) falsch({ ...grund(), szenen: { [n]: grund().szenen.a } }, /a-z, 0-9, - and _ only/)
  assert.equal(baueFilm({ ...grund(), szenen: { 'hof-2_a': grund().szenen.a } }).einstellungen[0].uhr.szene, 'hof-2_a')
})
test('moments, von..bis, tempo', () => {
  const [a, b] = film({}, ['0.5..knall stand frau', { szene: 'a', bis: 3, tempo: 0.5, kamera: 'umkreisen frau 40°' }])
  assert.deepEqual([a.uhr.von, a.uhr.bis, b.uhr.von], [0.5, 2, 2])
  assert.equal(b.bis, 2) // 1 s of action at half speed
  falsch(grund({}, ['9 stand frau']), /does not fit/)
  falsch(grund({}, ['2 stand niemand']), /niemand/)
})
test('whip pan and occlusion sit in the cameras', () => {
  const e = film({}, ['1.5 stand frau', { bis: 3, uebergang: { art: 'reissschwenk', grad: 60 }, kamera: 'stand tor' }, { uebergang: { art: 'verdeckung', hinter: 'tor' }, kamera: 'stand frau' }])
  assert.deepEqual(e[0].szene.kamera.raus, { grad: 60, sekunden: 0.2, ende: 1.5 }); assert.deepEqual(e[1].szene.kamera.rein, { grad: 60, sekunden: 0.2 })
  assert.ok(e[1].szene.kamera.fahrten.some((f) => f.art === 'verhuellen')); assert.equal(e[2].szene.kamera.fahrten[0].art, 'enthuellen')
})
test('camera as a sentence', () => {
  const fehler = [], ist = (n) => ['frau', 'tor', 'frau.kopf'].includes(n)
  const k = kameraSatz('Vorweg frau.kopf halbnah>nah tief 24mm -30° hand 0.5 dann 0.4s reißschwenk nach tor dann stand 40%', ist, fehler)
  assert.deepEqual(fehler, [])
  assert.deepEqual(k, { halterung: 'handheld', staerke: 0.5, fahrten: [{ art: 'vorweg', motiv: 'frau.kopf', groesse: ['halbnah', 'nah'], winkel: 'tief', mm: 24, seite: -30 }, { dauer: 0.4, art: 'reissschwenk', nach: 'tor' }, { art: 'stand', groesse: 0.4 }] })
  kameraSatz('stand frau quer', ist, fehler); assert.match(fehler[0], /quer/)
})
test('camera.md: names every move, size, height and curve, the example sentences hold', () => {
  const s = readFileSync(new URL('../skills/regie/references/camera.md', import.meta.url), 'utf8'), zitate = [...s.replace(/```[^]*?```/g, '').matchAll(/`([^`]+)`/g)].map((m) => m[1])
  for (const w of [...ARTEN, ...GROESSEN, ...WINKEL, ...VERLAEUFE]) assert.ok(zitate.some((z) => z.split(/[\s>]/).includes(w)), w)
  const saetze = zitate.map((z) => z.replace(/^"([\d.]+ )?|( \|.*)?"$/g, '')).filter((z) => !/[{":<]/.test(z) && z.includes(' ') && ARTEN.includes(z.split(' ')[0])), fehler = []
  assert.ok(saetze.length >= 3)
  for (const z of saetze) kameraSatz(z, (m) => /^(nurse(\.kopf)?|man|door|lamp|x)$/.test(m), fehler)
  assert.deepEqual(fehler, [])
})
test('budget names sluggish shots with the calculation', () => {
  const bild = (kamera, tempo) => ({ budget: { kamera, eigen: [tempo, 0.1], figuren: [tempo, 0.1], dinge: [0, 0], hinten: [0, 0] } }), sagt = (b, r) => { const l = []; traege({ objekte: { frau: { form: 'person.woman' } } }, b, r, { fluss: { breite: 4 } }, (...x) => l.push(x)); return l }
  assert.equal(sagt(budget([bild(0.01, 0.02), bild(0.01, 0.03)]), 'treibend').length, 1)
  assert.match(sagt(budget([bild(0.01, 0.02)]), 'treibend')[0][3], /m\/s/)
  assert.match(sagt(budget([bild(3, 3)]), 'treibend').at(-1)[1], /unlesbar/)
  assert.equal(sagt(budget([{ budget: { ...bild(0.3, 0.3).budget, eigen: [0.5, 0.4] } }]), 'treibend').length, 0)
  const s = { dauer: 4, objekte: {}, effekte: { staub: { art: 'fest', start: 1, anstieg: 0, halten: 2, abklingen: 0 }, blitz: { art: 'licht', start: 0, anstieg: 0, halten: 4, abklingen: 0 } } }, staub = wirbel(s, [1, 2, 3].map((t) => ({ t, effekte: { staub: 0.4, blitz: 5 } }))); assert.ok(Math.abs(staub - 0.2) < 1e-9)
  const still = (effekte) => { const l = []; traege(s, budget([bild(0, 0)]), 'erzaehlend', null, (...x) => l.push(x), effekte); return l.length }; assert.equal(still(0), 1); assert.equal(still(staub), 0, 'dust and smoke move the frame')
})
test('cut findings: jump, running direction, too long', () => {
  const x = (id, bis, hoch, seite, lauf) => ({ id, fps: 24, von: 0, bis, rhythmus: 'treibend', uhr: { szene: 'a' }, uebergang: { art: 'schnitt' }, ansicht: { motiv: 'frau', lage: [0, bis / 2, bis].map((t) => ({ t, hoch, seite })), lauf: Array(Math.ceil(bis * 24)).fill(lauf) } })
  assert.match(schnittBefunde([x('a', 1, 1, 10, 2), x('b', 1, 1.1, 20, 2)]).join(), /springt/)
  assert.match(schnittBefunde([x('a', 1, 1, 10, 2), x('b', 1, 2, -20, -2)]).join(), /laufrichtung/)
  assert.match(schnittBefunde([x('a', 3, 1, 10, 2)]).join(), /zu-lang/)
  assert.deepEqual(schnittBefunde([x('a', 1, 1, 10, 2), x('b', 1, 2, 50, 2)]), [])
})

test('nur-weit: a film with people that never goes close', () => {
  const x = (id, hoch, mehr = {}, mal = {}, gemeint = []) => ({ id, fps: 24, von: 0, bis: 1.5, rhythmus: 'treibend', uhr: { szene: 'a' }, uebergang: { art: 'blende' }, ansicht: { motiv: 'frau', mensch: true, lage: [0, 0.75, 1.5].map((t) => ({ t, hoch, seite: 0 })), nah: [0, 0.75, 1.5].map((t) => ({ t, mal: { [mehr.motiv ?? 'frau']: hoch / (mehr.mensch === false ? 0.5 : 1.4), ...mal } })), lauf: Array(36).fill(0), ...mehr }, gemeint }), sagt = (...l) => /nur-weit/.test(schnittBefunde(l).join())
  assert.match(schnittBefunde([x('a', 0.4), x('b', 0.9), x('c', 0.7)]).join(), /nur-weit \[film\] "frau" fills at most 90 % of frame height in all 3 shots/)
  assert.ok(!sagt(x('a', 0.4), x('b', 1.6), x('c', 0.7)), 'one close shot is enough')
  assert.ok(!sagt(x('a', 0.4), x('b', 0.6, { motiv: 'brief', mensch: false }), x('c', 0.7)), 'also the thing itself')
  assert.ok(sagt(x('a', 0.4), x('b', 1.3), x('c', 0.7)), 'up to the knee is not close yet')
  assert.ok(!sagt(x('a', 0.4), x('b', 0.4, {}, { brief: 1.2 }, ['brief']), x('c', 0.7)), 'the letter big in the frame, the woman still behind')
  assert.ok(sagt(x('a', 0.4), x('b', 0.4, {}, { auto: 1.2 }), x('c', 0.7)), 'what only happens to be big does not count')
  assert.ok(!sagt(x('a', 0.4), x('b', 0.9)), 'two shots are not a film yet')
  assert.ok(!sagt(...['a', 'b', 'c'].map((id) => x(id, 0.3, { mensch: false }))), 'landscape and cars may stay wide')
})
test('kuerzen cuts a finished shot without making it a different one', () => {
  const zeilen = (mehr) => [{ bis: 1.5, kamera: 'stand frau', ...mehr }, { bis: 3, kamera: 'stand tor', uebergang: { art: 'reissschwenk' } }]
  const [a, b] = film({}, zeilen()), [c, d] = film({}, zeilen({ kuerzen: [0.2, 0.3] }))
  assert.deepEqual([c.von, +c.bis.toFixed(4)], [0.2, 1.2]); assert.deepEqual(c.szene, a.szene); assert.deepEqual([d.szene, d.uhr, d.von, d.bis], [b.szene, b.uhr, b.von, b.bis])
  const [v] = film({}, zeilen({ kuerzen: [0.2, 0] })), [h] = film({}, zeilen({ kuerzen: [0, 0.3] })); assert.deepEqual([v.von, v.bis, h.von, +h.bis.toFixed(4)], [0.2, a.bis, a.von, 1.2], 'the other side stays as it was')
  falsch(grund({}, zeilen({ kuerzen: [0.8, 0.6] })), /kuerzen: too little is left of 1.50 s/)
  for (const k of [0.3, [0.1], [-0.1, 0], ['a', 0]]) falsch(grund({}, zeilen({ kuerzen: k })), /kuerzen: \[seconds at the start/)
  falsch({ name: 'x', einstellungen: [{ id: 'a', sekunden: 2, kuerzen: [0, 0.2] }] }, /kuerzen: only with "szenen"/)
})

test('shorthand: paths, looks, text, action', () => {
  const fehler = [], { objekte: { a } } = entfalte({ objekte: { a: { weg: '0 -5.6 -7 run durch | knall+0.2 0 0.4 -5 blick 90 ruckartig | 3 rollen 40 ueber 1 2', schaut: '0 rad | 1.9 2 1.4 -6 | 3 -', text: 'the courier !' } } }, fehler)
  assert.deepEqual(fehler, [])
  assert.deepEqual(a.weg, [{ t: 0, ort: [-5.6, 0, -7], gang: 'run', durch: true }, { t: 'knall+0.2', ort: [0, 0.4, -5], blick: 90, verlauf: 'ruckartig', gang: 'run' }, { t: 3, rollen: 40, ueber: [[1, 0, 2]], gang: 'run' }])
  assert.deepEqual(a.schaut, [{ t: 0, ziel: 'rad' }, { t: 1.9, ziel: [2, 1.4, -6] }, { t: 3, ziel: null }])
  assert.deepEqual(a.tags, [{ text: 'the courier', muss: true }])
  assert.deepEqual(handlungSatz('..1.6 she runs | 1.6..knall she dodges | 2.. on | always'), [{ text: 'she runs', bis: 1.6 }, { text: 'she dodges', von: 1.6, bis: 'knall' }, { text: 'on', von: 2 }, { text: 'always' }])
  entfalte({ objekte: { a: { weg: '0 1 2 huepft' } } }, fehler); assert.match(fehler[0], /huepft/)
})