// How findings are condensed for reading (src/pruefung/meldungen.js) and how effort is judged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fasse, filmKurz } from '../src/pruefung/meldungen.js'
import { aufwand, aufwandZeilen, gesteckt, verlangt } from '../src/pruefung/aufwand.js'
import { befunde } from '../src/pruefung/pruefung.js'
import { traege } from '../src/pruefung/schnittpruefung.js'
import { lade } from '../src/szene/format.js'
import { fuelle, versteh } from '../src/szene/fuellung.js'
import { ladeDinge } from '../src/szene/formen.js'

const b = (stufe, art, wo, text) => ({ stufe, art, wo, text })
test('same cause becomes one line, errors come first, invisible ones are only counted', () => {
  const teile = Array.from({ length: 9 }, (_, i) => ({ id: 's' + (i + 1), befunde: [b('warnung', 'tempo', 'kurierin', `Wegabschnitt 1: 2.${i} m/s ist zu schnell`), ...Array.from({ length: 10 }, (_, k) => b('hinweis', 'unsichtbar', 'x' + k, 'nie zu sehen'))] }))
  teile[4].befunde.push(b('fehler', 'kamera-steckt', 'bus', '0.2 s: Kamera im Objekt'))
  const r = fasse(teile)
  assert.equal(r.zeilen.length, 2); assert.match(r.zeilen[0], /^ERROR kamera-steckt \[bus\] s5/); assert.match(r.zeilen[1], /s1 s2 s3 s4 s5 s6 and 3 more/); assert.equal(r.leise.unsichtbar, 90)
})
test('errors are never cut away', () => {
  const r = fasse([{ id: 's1', befunde: Array.from({ length: 30 }, (_, i) => b('fehler', 'aufbau', 'd' + i, 'kaputt ' + 'abcdefghijklmnopqrstuvwxyzäöüß'[i])) }], { hoechstens: 5 })
  assert.equal(r.zeilen.length, 30)
})
test('who drives the body is always listed, even with many notes, and takes no one else\'s place', () => {
  const andere = Array.from({ length: 20 }, (_, i) => b('hinweis', 'starr', 'd' + i, 'steht ' + 'abcdefghijklmnopqrst'[i])), wer = [b('hinweis', 'bewegung', 'kurierin', 'exakt ("gelenke"): kein Kimodo')]
  const r = fasse([{ id: 's1', befunde: [...wer, ...andere] }]); assert.equal(r.zeilen.filter((z) => /starr/.test(z)).length, 14); assert.match(r.zeilen.at(-1), /^NOTE bewegung \[kurierin\] s1: exakt/); assert.equal(r.leise.bewegung, undefined)
})
const m = (bild, hoch) => Array(10).fill({ bild, hoch })
test('effort: large and boxy asks for more, small or foliage does not', () => {
  assert.equal(verlangt({ form: 'prim.cube', tags: [] }, m(0.0001, 0.01)).soll, 0)
  assert.equal(verlangt({ form: 'prop.crate', tags: [] }, m(0.12, 0.45)).soll, 2)
  assert.ok(verlangt({ form: 'nature.tree', tags: [{ text: 'old tree' }] }, m(0.3, 0.9)).soll <= 1)
  const szene = { objekte: { kiste1: { form: 'prop.crate', tags: [] }, kiste2: { form: 'prop.crate', tags: [] }, schild: { form: 'prop.sign', details: ['a', 'b', 'c'], tags: [] }, held: { form: 'person.woman', besetzung: 'slim woman, 28', tags: [] } } }
  const z = aufwandZeilen([{ id: 's1', aufwand: aufwand(szene, Array(10).fill({ objekte: { kiste1: { bild: 0.12, hoch: 0.45 }, kiste2: { bild: 0.1, hoch: 0.4 }, schild: { bild: 0.0009, hoch: 0.03 }, held: { bild: 0.2, hoch: 0.8 } } })) }])
  assert.equal(z.length, 2); assert.match(z[0], /more shape pays off here: kiste \(s1/); assert.doesNotMatch(z[0], /held|kiste2/); assert.match(z[1], /schild/)
})
test('film summary: one page, small in one shot does not matter if large in another', () => {
  const t = (id, hoch, befunde) => ({ id, ordner: '/o/' + id, hinweise: ['kulisse [haus] 3 Teile'], bericht: { befunde, aufwand: [{ id: 'rad', form: 'ding.rad', ist: 2.5, soll: 2, hoch, wert: hoch, muehe: 0 }] } })
  const z = filmKurz([t('s1', 0.5, []), t('s2', 0.02, [b('warnung', 'klein', 'rad', 'füllt 0.2 %')])])
  assert.match(z[0], /^2 shots: 0 errors, 0 warnings/); assert.ok(z.some((x) => /Only counted.*kulisse 2/.test(x))); assert.ok(!z.some((x) => /^WARNING klein/.test(x)))
  assert.ok(!z.some((x) => /Not in the video/.test(x))); const mit = t('s3', 0.5, []); mit.bericht.fehlt = ['staub', 'blitz']; assert.match(filmKurz([t('s1', 0.5, []), mit]).find((x) => /Not in the video/.test(x)), /^NOTE .*: s3: staub, blitz$/)
})

/** Findings without a stage: hand-made measurements, per object more or less than the default. */
const pruefe = (objekte, werte = {}, { kameras = [], lauf = {}, kamera = { schluessel: [{ ort: [0, 1, 5], ziel: [0, 1, 0] }] } } = {}) => {
  const { szene, fehler } = lade({ name: 't', sekunden: 2, objekte, absicht_leer: true, kamera }); assert.deepEqual(fehler, [])
  const messungen = [0, 1, 2].map((t) => ({ t, kamera: { ort: [0, 1, 5] }, beruehrt: [], traegt: [], kameraIn: [], objekte: Object.fromEntries(Object.keys(objekte).map((id) => [id, { bild: 0.1, frei: 1, imBild: 1, unten: 0, hoehe: 0, grund: 0, kopf: 0, ...werte[id] }])) }))
  return befunde(szene, messungen, { tempo: [], achse: [] }, kameras, [], { fluss: { kamera: 0, motiv: 0 }, reihe: [], ...lauf })
}
const arten = (l) => l.map((x) => x.art)
test('kamera-tempo: riding along with the car is not fast, racing past something standing is', () => {
  const o = { auto: { form: 'vehicle.sedan', weg: [{ t: 0, ort: [0, 0, 30] }, { t: 2, ort: [0, 0, -30] }] } }, kameras = Array.from({ length: 49 }, (_, i) => ({ t: i / 24, ort: [0, 1, 6 - i * 30 / 24], pan: 0, tilt: 0 }))
  const reihe = (v) => Array.from({ length: 48 }, (_, i) => ({ motivweg: [0, i < 47 ? v / 24 : 0] })) // like flussreihe(): the last step is missing
  assert.ok(!arten(pruefe(o, {}, { kameras, lauf: { reihe: reihe(-30) } })).includes('kamera-tempo'))
  assert.match(pruefe(o, {}, { kameras, lauf: { reihe: reihe(0) } }).find((x) => x.art === 'kamera-tempo').text, /^30\.0 m\/s/)
  assert.ok(!arten(pruefe(o, {}, { kameras: kameras.map((k) => ({ ...k, ort: [0, 1, 6] })), lauf: { reihe: reihe(-30) } })).includes('kamera-tempo'), 'standing camera, fast car')
})
test('versinkt: the nodding of a driving truck does not count, a path too low does', () => {
  const lkw = (y) => ({ lkw: { form: 'vehicle.truck', weg: [{ t: 0, ort: [0, y, 9] }, { t: 2, ort: [0, y, -9] }] } })
  assert.ok(!arten(pruefe(lkw(0), { lkw: { unten: -0.12 } })).includes('versinkt'))
  assert.ok(arten(pruefe(lkw(-0.3), { lkw: { unten: -0.4, hoehe: -0.3 } })).includes('versinkt'))
  assert.ok(arten(pruefe({ kiste: { form: 'prop.crate' } }, { kiste: { unten: -0.12 } })).includes('versinkt'))
})
test('greift-nicht: from 12 cm, the largest remainder counts, silent without measurements', () => {
  const o = { becher: { form: 'prop.mug' } }, g = (griffe) => pruefe(o, {}, { lauf: griffe ? { griffe } : {} }).filter((x) => x.art === 'greift-nicht')
  assert.deepEqual(g(), []); assert.deepEqual(g([{ id: 'becher', t: 1, rest: 0.1 }, { id: 'becher', t: 1.2 }]), [])
  const [b, ...mehr] = g([{ id: 'becher', t: 0.5, rest: 0.2 }, { id: 'becher', t: 1, rest: 0.31 }])
  assert.equal(mehr.length, 0); assert.equal(b.stufe, 'warnung'); assert.match(b.text, /^1\.00 s.*0\.31 m/)
})
test('achsensprung: only when the camera crosses the line, not when someone walks through the frame', () => {
  const person = (weg) => ({ form: 'person.man', weg: weg.map((ort, i) => ({ t: 2 * i, ort })) }), achse = [{ fromMark: 1, toMark: 2 }]
  const da = (objekte, orte) => { const { szene } = lade({ name: 't', sekunden: 2, objekte, absicht_leer: true, kamera: { schluessel: orte.map((ort, i) => ({ t: 2 * i, ort, ziel: [0, 1, 0] })) } }); return arten(befunde(szene, [], { tempo: [], achse }, [])).includes('achsensprung') }
  assert.ok(da({ a: person([[-1, 0, 0]]), b: person([[1, 0, 0]]) }, [[0, 1, 4], [0, 1, -4]]))
  assert.ok(!da({ a: person([[0, 0, 0]]), b: person([[2, 0, 2], [-2, 0, 2]]) }, [[0, 1, 5], [0, 1, 5.2]]))
})
test('advice names only what reaches the video: no details, no foliage', () => {
  const l = [], leer = { flaeche: 0 }; traege({ objekte: {} }, { summe: 0.3, mitte: 0.3, eigen: leer, figuren: leer, dinge: leer, hinten: leer }, 'treibend', null, (...x) => l.push(x))
  assert.match(l[0][3], /passers-by, traffic, cloth in the wind.*camera/); assert.doesNotMatch(l[0][3], /leaves/)
  assert.equal(gesteckt({ form: 'prop.crate', details: ['a'], tags: [{ bilder: ['x.png'] }] }), 1)
  const z = [0.25, 0.55].map((hoch) => aufwandZeilen([{ id: 's', aufwand: aufwand({ objekte: { kiste: { form: 'prop.crate', tags: [] } } }, Array(9).fill({ objekte: { kiste: { bild: 0.1, hoch } } })) }])[0])
  assert.match(z[0], /prop\.crate\): set piece \("kulisse"\)$/); assert.match(z[1], /kulisse eigen/); assert.doesNotMatch(z.join(), /[Dd]etails|image as/)
})
test('EFFORT names a model only if there is one, and no set piece for moving things', () => {
  ladeDinge({ obstkiste: { en: ['slatted wooden crate'], mass: [0.6, 0.3, 0.4] }, kunststoffkiste: { en: ['plastic crate'], mass: [0.6, 0.3, 0.4] }, wanduhr: { en: ['wall clock'], mass: [0.4, 0.4, 0.1] }, kiosk: { en: ['dog kennel'], mass: [1, 1, 1] } })
  const rat = (form, text, mehr = {}) => aufwandZeilen([{ id: 's', aufwand: aufwand({ objekte: { x: { form, tags: text ? [{ art: 'look', text }] : [], ...mehr } } }, Array(9).fill({ objekte: { x: { bild: 0.2, hoch: 0.5 } } })) }])[0]
  assert.match(rat('animal.dog', 'a brown dog running'), /nothing more exact available/); assert.doesNotMatch(rat('animal.dog', 'a brown dog running'), /ding\.|ulisse/)
  assert.match(rat('prim.cylinder', 'round white wall clock'), /"ding\.wanduhr"/); assert.match(rat('prop.crate'), /"ding\.(obst|kunststoff)kiste"/); assert.match(rat('prop.crate', 'wooden crate full of bread'), /"ding\.obstkiste"/)
  assert.match(rat('prim.cube', 'black baking tray', { an: 'mann' }), /nothing more exact available/); assert.match(rat('prim.cube', 'glowing oven opening'), /build from parts/)
})
test('intent: birds fly, a bird\'s-eye view does not', () => {
  for (const t of ['park with birds', 'Markt, Vögel am Himmel', 'ein Vogel über dem Platz']) assert.equal(versteh(t).mit.voegel, 6, t)
  for (const t of ["market, bird's-eye view", 'Markt aus der Vogelperspektive']) assert.equal(versteh(t).mit.voegel, undefined, t)
  assert.equal(fuelle({}, { text: 'park with birds' }).welt.objekte.voegel.form, 'animal.bird')
})

test('lang-schnell: a distant car on 1 % of the area does not make the shot fast', () => {
  const mann = { mann: { form: 'person.man', tags: [{ text: 'a man' }] } }, bild = (hinten, vorn) => ({ kamera: 0, motiv: 0.03, vorn: 0, kameraweg: [0, 0], motivweg: [0, 0], budget: { eigen: [0.03, hinten + vorn], hinten: [0.03, hinten] } })
  const hat = (hinten, vorn) => { const { szene } = lade({ name: 't', sekunden: 4, objekte: mann, absicht_leer: true, kamera: { schluessel: [{ ort: [0, 1, 5], ziel: [0, 1, 0] }] } }), messungen = [0, 2, 4].map((t) => ({ t, beruehrt: [], traegt: [], kameraIn: [], objekte: { mann: { bild: 0.1, frei: 1, imBild: 1, unten: 0, hoehe: 0, grund: 0, kopf: 0.1, hoch: 0.8, seite: 0 } } }))
    return arten(befunde(szene, messungen, { tempo: [], achse: [] }, [], [], { fluss: { kamera: 0, motiv: 35 }, reihe: Array.from({ length: 96 }, () => bild(hinten, vorn)) })).includes('lang-schnell') }
  assert.equal(hat(0.014, 0), false); assert.equal(hat(0.2, 0), true); assert.equal(hat(0, 0.02), true, 'someone runs small through the frame')
})
test('tempo: names the time, a step into another pose does not count', () => {
  const { szene } = lade({ name: 't', sekunden: 4, objekte: { mann: { form: 'person.man', weg: '0 0 0 run | 1 0 5 | 2 0 5.4 greifen_vorn | 4 0 7 run' } }, absicht_leer: true, kamera: { schluessel: [{ ort: [0, 1, 5], ziel: [0, 1, 0] }] } })
  const messungen = [{ t: 0, beruehrt: [], traegt: [], kameraIn: [], objekte: { mann: { bild: 0.1, frei: 1, imBild: 1, unten: 0, hoehe: 0, grund: 0, kopf: 0 } } }], tempo = [1, 2].map((abschnitt) => ({ id: 'mann', abschnitt, gang: 'run', art: 'tooSlow', ist: [0, 0.4, 0.8][abschnitt] }))
  const l = befunde(szene, messungen, { tempo, achse: [] }, [], [], { fluss: { kamera: 0, motiv: 0 }, reihe: [] }).filter((x) => x.art === 'tempo')
  assert.equal(l.length, 1); assert.match(l[0].text, /^path from 2\.00 to 4\.00 s: 0\.80 m\/s is too slow/)
})
test('FILLED: the choice of places is not cut off, a hole in the wall comes before small stuff', () => {
  const lang = 'backstube (geraten aus "bakery"; stimmt es nicht: ' + 'ort | '.repeat(60) + 'raumstation), 9 m breit'
  assert.ok(filmKurz([], { gefuellt: [lang] }).some((z) => z.includes('raumstation')))
  const r = fasse([{ id: 's1', befunde: [b('warnung', 'klein', 'x', 'winzig'), b('warnung', 'loch', 'wand', '3 Wandstücke fehlen')] }])
  assert.match(r.zeilen[0], /loch/)
})
test('unsichtbar and muss-tag: name what stands in front, and "film blickwinkel"', () => {
  const o = { azubi: { form: 'person.man', ort: [0, 0, -2], tags: [{ text: 'the apprentice', muss: true }] }, ofen: { kulisse: 'eigen', ort: [0, 0, 1], mass: [2.4, 2.3, 1], teile: [{ teil: { name: 'ofen', text: 'steel oven', formen: [['quader', 0, 0, 0, 2.4, 2.3, 0.9]] } }] }, kiste: { form: 'prop.crate', ort: [3, 0, 1] } }
  const l = (azubi, mehr) => pruefe({ ...o, ...mehr }, { azubi }), text = (l, art) => l.find((x) => x.art === art)?.text ?? ''
  for (const [art, w] of [['unsichtbar', { bild: 0, frei: 0 }], ['muss-tag', { bild: 0.001, frei: 0.1 }]]) { const [z] = fasse([{ id: 's1', befunde: l(w).filter((x) => x.art === art) }]).zeilen; assert.match(z, /behind "ofen"\. "film blickwinkel" shows free camera spots$/); assert.doesNotMatch(z, /kiste/) }
  assert.match(text(l({ bild: 0, frei: 0 }, { ofen: { form: 'vehicle.van', ort: [0, 0, 1], blick: 90 } }), 'unsichtbar'), /behind "ofen"/)
  assert.doesNotMatch(text(l({ bild: 0, frei: 0 }, { ofen: { ...o.ofen, ort: [4, 0, 1] } }), 'unsichtbar'), /behind/)
  // Nothing stands in front of what is outside the frame, even if something lies on the line to it
  for (const art of ['unsichtbar', 'muss-tag']) { const z = text(l({ bild: 0, frei: 0, imBild: 0, fern: 7 }), art); assert.match(z, /mostly outside the frame/); assert.doesNotMatch(z, /behind/) }
  assert.doesNotMatch(text(l({ bild: 0, frei: 0, imBild: 0, fern: null }), 'unsichtbar'), /outside/, 'not there yet is not outside')
  assert.match(text(l({ bild: 0, frei: 0, imBild: 0, fern: 7 }, { azubi: { ...o.azubi, tags: [{ text: 'the apprentice' }] } }), 'unsichtbar'), /simply left out/)
})
test('zusammen: "a+b" warns if one is missing or cropped, even without "muss"', () => {
  const o = { frau: { form: 'person.woman', ort: [-1, 0, 0] }, hund: { form: 'animal.dog', ort: [1, 0, 0] } }, l = (werte, kamera = 'stand frau+hund halbtotal') => pruefe(o, werte, { kamera }).filter((x) => x.art === 'zusammen').map((x) => `${x.wo}: ${x.text}`)
  assert.deepEqual(l({}), []); assert.match(l({ hund: { bild: 0, imBild: 0 } })[0], /^hund: 0\.00–2\.00 s: missing from frame.*frau\+hund/); assert.match(l({ hund: { imBild: 0.4 } })[0], /^hund: .*cropped/); assert.match(l({ frau: { anschnitt: { hoch: 0.1, fehlt: 0.6 } } })[0], /^frau: .*cropped/)
  assert.deepEqual(l({ hund: { imBild: 0.4 } }, 'stand frau+hund nah'), [], 'nah may be cropped'); assert.deepEqual(l({ hund: { bild: 0, imBild: 0 } }, 'stand frau halbtotal'), [])
})