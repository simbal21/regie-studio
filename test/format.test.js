// The scene format (src/szene/format.js): validation, times, defaults.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lade, auftrag, natuerlich } from '../src/szene/format.js'
import { lichtText } from '../src/szene/effekte.js'
import { GRUND, STUFEN } from '../src/szene/fahrplan.js'
import { baueFilm } from '../src/film/film.js'
import { FORMEN } from '../src/engine/lauf.js'
import { ORTE, fuelleSzene, versteh } from '../src/szene/fuellung.js'

const gut = () => JSON.parse(readFileSync(new URL('../szenen/kreuzung.json', import.meta.url)))
const mit = (aendern) => { const s = gut(); aendern(s); return lade(s, { formen: FORMEN }) }
const scheitert = (aendern, muster) => { const r = mit(aendern); assert.equal(r.szene, null); assert.match(r.fehler.join('\n'), muster) }

test('good scene: moments resolved, frame count 8k+1', () => {
  const { szene, fehler } = mit(() => {})
  assert.deepEqual(fehler, [])
  assert.equal(szene.bilder % 8, 1)
  assert.equal(szene.objekte.mann.tags[1].von, 1.5)
})
test('without a size, scene and film use the same default', () => {
  const { szene } = mit((s) => { delete s.groesse }); assert.deepEqual(szene.groesse, [768, 512])
  assert.deepEqual(baueFilm({ name: 'x', welt: { objekte: { k: { form: 'prim.cube' } } }, einstellungen: [{ id: 'a', sekunden: 1 }] }).groesse, szene.groesse)
})
test('natural motion is only needed by those who have none yet', () => {
  const geht = { form: 'person.man', weg: [{ t: 0, ort: [0, 0, 0], gang: 'walk' }, { t: 2, ort: [2, 0, 0], gang: 'walk' }] }
  assert.equal(natuerlich(geht), true); assert.equal(natuerlich({ ...geht, bewegung: 'gang.json' }), false)
})
test('a typo in a field is reported instead of ignored', () => scheitert((s) => { s.objekte.mann.farb = '#fff' }, /"farb" unknown/))
test('invented shape', () => scheitert((s) => { s.objekte.mann.form = 'person.ritter' }, /does not exist/))
test('moment missing', () => scheitert((s) => { s.objekte.mann.tags[1].von = 'kuss' }, /moment "kuss"/))
test('moments in a circle', () => scheitert((s) => { s.momente = { a: 'b', b: 'a', treffen: 2 } }, /in a circle/))
test('time outside', () => scheitert((s) => { s.objekte.mann.weg[1].t = 9 }, /outside/))
test('times up to the requested length are valid, even when cut to 8k+1 frames', () => {
  const s = { name: 'kurz', sekunden: 2.4, momente: { ende: 2.4 }, objekte: { m: { form: 'person.man', weg: [{ t: 0, ort: [0, 0, 0] }, { t: 2.4, ort: [2, 0, 0] }], tags: [{ text: 'a man', bis: 'ende' }] } }, kamera: { schluessel: [{ t: 0, ort: [0, 1, 5], ziel: 'm' }, { t: 2.4, ort: [0, 1, 4], ziel: 'm' }] } }
  const { szene, fehler } = lade(s, { formen: FORMEN })
  assert.deepEqual(fehler, [])
  assert.equal(szene.dauer, 56 / 24)
  for (const t of [szene.objekte.m.weg.at(-1).t, szene.objekte.m.tags[0].bis, szene.kamera.schluessel[1].t]) assert.equal(t, szene.dauer)
  assert.deepEqual(lade({ ...s, kamera: { fahrten: [{ art: 'stand', motiv: 'm', dauer: 2.4 }] } }, { formen: FORMEN }).fehler, [])
  s.objekte.m.tags[0].bis = 2.5
  assert.match(lade(s, { formen: FORMEN }).fehler.join(), /outside/)
})
test('path going backwards in time', () => scheitert((s) => { s.objekte.mann.weg.reverse() }, /after the previous/))
test('NaN and text as a place', () => scheitert((s) => { s.objekte.bank.ort = [0, 'x', null] }, /ort/))
test('an in a circle', () => scheitert((s) => { s.objekte.mann.an = 'frau'; s.objekte.frau.an = 'mann' }, /in a circle/))
test('on itself', () => scheitert((s) => { s.objekte.bank.auf = 'bank' }, /auf/))
test('size not divisible by 64', () => scheitert((s) => { s.groesse = [1280, 720] }, /64/))
test('camera missing', () => scheitert((s) => { delete s.kamera }, /kamera: missing/))
test('prototype names do not fake an object', () => scheitert((s) => { s.kamera.schluessel[0].ziel = 'constructor' }, /ziel/))
test('broken basic shapes do not crash', () => {
  for (const x of [null, 1, 'x', [], {}, { name: 'a', sekunden: 4, objekte: { a: null }, kamera: [] }, { name: 'a', sekunden: 4, momente: null, objekte: { a: { form: 'prop.box', weg: {}, tags: 'x' } }, kamera: { schluessel: [null] } }])
    assert.ok(lade(x, { formen: FORMEN }).fehler.length)
})
test('randomly damaged scenes: always an error list or a valid scene, never a crash', () => {
  let z = 7; const zufall = () => (z = (z * 16807) % 2147483647) / 2147483647
  const muell = [null, -1, 1e9, '', 'x', [], {}, true, [1, 2], 'treffen+x']
  for (let i = 0; i < 3000; i++) {
    const s = gut(); let o = s
    for (let tiefe = 0; tiefe < 6; tiefe++) {
      const k = Object.keys(o); if (!k.length) break
      const w = k[Math.floor(zufall() * k.length)]
      if (zufall() < 0.35 || typeof o[w] !== 'object' || o[w] === null) { o[w] = muell[Math.floor(zufall() * muell.length)]; break }
      o = o[w]
    }
    const r = lade(s, { formen: FORMEN })
    assert.equal(r.szene === null, r.fehler.length > 0)
  }
})
test('the job names no internal object names', () => {
  const a = auftrag(mit(() => {}).szene)
  assert.doesNotMatch(a.voll, /mann|laterne|treffen/)
  assert.equal(a.objekte[1].nummer, 2)
})

for (const [name, aendern, muster] of [
  ['invented pose', (s) => { s.objekte.bank.pose = 'sitzen' }, /pose/],
  ['ueber not a point', (s) => { s.objekte.mann.weg[1].ueber = [[0, 0]] }, /ueber/],
  ['halten as text', (s) => { s.objekte.mann.weg[0].halten = 'treffen' }, /halten/],
  ['invented joint', (s) => { s.objekte.mann.gelenke = { knie: 3 } }, /knie/],
  ['joint as text', (s) => { s.objekte.mann.gelenke = { elbowR: 'hoch' } }, /elbowR/],
  ['blick as text', (s) => { s.objekte.bank.blick = 'links' }, /blick/],
  ['staerke as text', (s) => { s.kamera.staerke = 'viel' }, /staerke/],
  ['rollen as text', (s) => { s.kamera.schluessel[0].rollen = 'x' }, /rollen/],
  ['erlaubt_kontakt unknown', (s) => { s.objekte.mann.erlaubt_kontakt = ['niemand'] }, /erlaubt_kontakt/],
  ['skeleton with its own placement', (s) => { s.objekte.mann = { form: 'skelett', bewegung: 'x.json', ort: [3, 0, 0] } }, /not with "skelett"/],
  ['auf a moving carrier', (s) => { s.objekte.bank.auf = 'mann' }, /moves/]
]) test(name, () => scheitert(aendern, muster))

test('job: every object with accuracy, times stay on the look', () => {
  const a = auftrag(mit((s) => { delete s.objekte.bank.tags; s.objekte.mann.tags.push({ text: 'soaked in rain', von: 2, bis: 4 }) }).szene)
  assert.equal(a.objekte.length, 4)
  assert.equal(a.objekte[3].genau, 'gefuehrt')
  assert.ok(a.objekte[0].zeitlich.some((z) => z.text === 'soaked in rain' && z.von === 2))
  assert.doesNotMatch(a.objekte[0].look, /soaked/)
})

const boom = (mehr = {}) => ({ art: 'fest', text: 'dust', form: 'kugel', ort: [0, 0, -4], radius: [0.3, 5], start: 'treffen', anstieg: 0.5, halten: 0.5, abklingen: 0.5, ...mehr })
const blitz = (mehr = {}) => ({ art: 'licht', ort: [0, 3, -4], radius: [0.2, 12], start: 'treffen', halten: 0.1, ...mehr })
const weit = (mehr = {}) => ({ art: 'huelle', text: 'haze', form: 'bild', start: 'treffen', halten: 1, ...mehr })
for (const [name, effekte, muster] of [
  ['effect: typo', { a: boom({ radus: 1 }) }, /"radus" unknown/],
  ['effect: invented kind', { a: boom({ art: 'feuer' }) }, /art: huelle \| fest \| licht/],
  ['effect: invented shape', { a: boom({ form: 'ball' }) }, /form: kugel/],
  ['effect: without text', { a: boom({ text: ' ' }) }, /text: missing/],
  ['effect: empty text on light', { a: blitz({ text: ' ' }) }, /text: missing/],
  ['effect: shape on light', { a: blitz({ form: 'kugel' }) }, /form: not with art "licht"/],
  ['effect: profile on light for a phase without duration', { a: blitz({ text: 'flash', verlauf: { abklingen: 'glow' } }) }, /never applies/],
  ['effect: stage paints no effects', { a: boom({ stufe: 'ton' }) }, /stufe: umwelt \| effekte/],
  ['effect: image without text', { a: weit({ text: undefined }) }, /text: missing/],
  ['effect: image is never solid', { a: weit({ art: 'fest' }) }, /no solid surface/],
  ['effect: image has no place', { a: weit({ ort: [0, 0, 0] }) }, /ort: does not exist for "bild"/],
  ['effect: image has no radius', { a: weit({ radius: [1, 2] }) }, /radius: does not exist for "bild"/],
  ['effect: image has no carrier', { a: weit({ an: 'mann' }) }, /an: does not exist for "bild"/],
  ['effect: image without depth', { a: weit({ tiefe: [2, 8] }) }, /tiefe: only with form "schicht"/],
  ['effect: layer without depth', { a: weit({ form: 'schicht' }) }, /tiefe: \[from, to\]/],
  ['effect: layer from back to front', { a: weit({ form: 'schicht', tiefe: [8, 2] }) }, /tiefe: \[from, to\]/],
  ['effect: layer behind the camera', { a: weit({ form: 'schicht', tiefe: [-1, 2] }) }, /tiefe: \[from, to\]/],
  ['effect: depth on the sphere', { a: boom({ tiefe: [1, 2] }) }, /tiefe: only with form "schicht"/],
  ['effect: strength on the region', { a: boom({ art: 'huelle', staerke: 3 }) }, /staerke: only with art "licht"/],
  ['effect: cone without length', { a: boom({ form: 'kegel' }) }, /laenge/],
  ['effect: length on the sphere', { a: boom({ laenge: 2 }) }, /laenge: only for/],
  ['effect: radius shrinks', { a: boom({ radius: [5, 1] }) }, /radius/],
  ['effect: radius huge', { a: boom({ radius: [0, 1e9] }) }, /radius/],
  ['effect: direction zero', { a: boom({ richtung: [0, 0, 0] }) }, /richtung/],
  ['effect: without duration', { a: boom({ anstieg: 0, halten: 0, abklingen: 0 }) }, /above 0 s/],
  ['effect: duration negative', { a: boom({ halten: -1 }) }, /halten: number 0 to 20/],
  ['effect: moment missing', { a: boom({ start: 'knall' }) }, /moment "knall"/],
  ['effect: start at the end', { a: boom({ start: 4 }) }, /before the end/],
  ['effect: carrier missing', { a: boom({ an: 'constructor' }) }, /an: object/],
  ['effect: without place', { a: boom({ ort: undefined }) }, /ort/],
  ['effect: profile for unknown phase', { a: boom({ verlauf: { ende: 'x' } }) }, /"ende" unknown/],
  ['effect: profile for a phase without duration', { a: boom({ halten: 0, verlauf: { halten: 'x' } }) }, /never applies/],
  ['effect: flicker above 1', { a: blitz({ flackern: 2 }) }, /flackern/],
  ['effect: colour', { a: blitz({ farbe: 'rot' }) }, /farbe/],
  ['effect: colour of the smoke', { a: boom({ farbe: 'schwarz' }) }, /farbe: "#rrggbb"/],
  ['effect: leuchtet is not a text', { a: boom({ leuchtet: 'ja' }) }, /leuchtet: true or false/],
  ['effect: leuchtet on light', { a: blitz({ leuchtet: true }) }, /leuchtet: not with art "licht"/],
  ['effect: solid only with decay', { a: boom({ anstieg: 0, halten: 0, abklingen: 1 }) }, /is in no frame/],
  ['effect: solid between two frames', { a: boom({ start: 1.01, anstieg: 0.02, halten: 0, abklingen: 1 }) }, /is in no frame/],
  ['effect: glatt is not a text', { a: boom({ glatt: 'ja' }) }, /glatt/],
  ['effect: glatt on a region', { a: boom({ art: 'huelle', glatt: true }) }, /glatt/],
  ['effect: glatt on light', { a: blitz({ glatt: true }) }, /glatt/],
  ['effects: nine', Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['e' + i, boom()])), /at most 8/],
  ['effects: list', [boom()], /must be an object/]
]) test(name, () => scheitert((s) => { s.effekte = effekte }, muster))
for (const [name, ablauf, muster] of [
  ['sequence: no text', [{ von: 1 }], /ablauf\[0\].text/],
  ['sequence: backwards', [{ text: 'x', von: 2, bis: 1 }], /after "von"/],
  ['sequence: typo', [{ text: 'x', ab: 1 }], /"ab" unknown/],
  ['sequence: object instead of list', { text: 'x' }, /list/],
  ['sequence: invented stage', [{ text: 'x', stufe: 'licht' }], /ablauf\[0\]\.stufe: umwelt \| oberflaeche \| menschen \| effekte,/],
  ['sequence: sound does not hear the surface', [{ text: 'x', art: 'ton', stufe: 'oberflaeche' }], /stufe: umwelt \| ton,/]
]) test(name, () => scheitert((s) => { s.ablauf = ablauf }, muster))

test('job: sequence and effects with resolved times, also in full', () => {
  const { szene, hinweise } = mit((s) => {
    s.ablauf = [{ text: 'rain sets in', von: 'treffen+0.5' }]
    s.effekte = { rauch: boom({ art: 'huelle', text: 'smoke', verlauf: { abklingen: 'thin haze' } }), blitz: blitz(), funken: boom({ text: 'sparks', an: 'mann', ort: undefined, start: 3.5, farbe: '#ffb060', leuchtet: true }) }
  })
  const a = auftrag(szene)
  assert.deepEqual(a.ablauf, [{ text: 'rain sets in', art: 'handlung', von: 2.5, bis: 4, stufen: GRUND }])
  assert.deepEqual(a.effekte, [
    { id: 'rauch', bit: 0, art: 'huelle', stufen: GRUND, form: 'kugel', start: 2, anstieg: 0.5, halten: 0.5, abklingen: 0.5, stuecke: [{ text: 'smoke', von: 2, bis: 3 }, { text: 'thin haze', von: 3, bis: 3.5 }] },
    { id: 'blitz', bit: 1, art: 'licht', stufen: GRUND, start: 2, anstieg: 0, halten: 0.1, abklingen: 0, stuecke: [{ text: lichtText({ anstieg: 0, halten: 0.1 }), von: 2, bis: 2.1 }] },
    { id: 'funken', bit: 2, art: 'fest', stufen: GRUND, form: 'kugel', farbe: '#ffb060', leuchtet: true, start: 3.5, anstieg: 0.5, halten: 0.5, abklingen: 0.5, stuecke: [{ text: 'sparks', von: 3.5, bis: 4 }] }
  ]); assert.equal(a.fahrplan, 1)
  assert.match(a.voll, /smoke.*rain sets in.*thin haze.*sparks/)
  assert.match(hinweise.join(), /funken.*cut off/)
})
test('solid: a single frame is enough, glatt is allowed, a shell may only fade out', () => {
  const r = mit((s) => { s.effekte = { a: boom({ start: 1, anstieg: 0.01, halten: 0, abklingen: 1 }), b: boom({ glatt: true }), c: boom({ art: 'huelle', anstieg: 0, halten: 0 }) } })
  assert.deepEqual(r.fehler, [])
})
test('image and layer: without place and radius, depth is in the job. Light with its own text and course', () => {
  const { szene, fehler } = mit((s) => {
    s.effekte = { regen: weit({ stufe: 'umwelt' }), dunst: weit({ form: 'schicht', tiefe: [0, 30] }), blitz: blitz({ text: 'an orange flash lights her face', abklingen: 0.5, verlauf: { abklingen: 'a dying glow' }, stufe: ['effekte'] }) }
  })
  assert.deepEqual(fehler, [])
  const [regen, dunst, licht] = auftrag(szene).effekte
  assert.deepEqual([regen.form, regen.tiefe_m, regen.stufen], ['bild', undefined, STUFEN.slice(0, 3)]); assert.deepEqual([dunst.form, dunst.tiefe_m, dunst.stufen], ['schicht', [0, 30], STUFEN.slice(0, 3)])
  assert.deepEqual(licht.stuecke, [{ text: 'an orange flash lights her face', von: 2, bis: 2.1 }, { text: 'a dying glow', von: 2.1, bis: 2.6 }])
})
test('job: person for people and skeletons, not otherwise', () => {
  const { szene } = mit((s) => { s.objekte.geist = { form: 'skelett', bewegung: 'x.json' } })
  const wer = auftrag(szene).objekte.filter((o) => o.person === true).map((o) => o.id)
  assert.deepEqual(wer.sort(), ['frau', 'geist', 'mann']); assert.ok(auftrag(szene).objekte.some((o) => !('person' in o)))
})
test('randomly damaged effects: never a crash, never invalid numbers', () => {
  let z = 11; const zufall = () => (z = (z * 16807) % 2147483647) / 2147483647
  const muell = [null, -1, 1e9, '', 'x', [], {}, true, [1, 2], 'treffen+x', NaN, 'treffen+0.5', 0]
  for (let i = 0; i < 4000; i++) {
    const s = gut(); s.effekte = { a: boom({ verlauf: { halten: 'x' }, richtung: [0, 1, 1] }), b: blitz({ flackern: 0.3 }), c: weit({ form: 'schicht', tiefe: [2, 9], stufe: ['umwelt', 'effekte'] }) }; s.ablauf = [{ text: 'x', von: 1, stufe: 'effekte' }]
    s.plan = [{ was: 'x', wann: 'treffen', quelle: 'mann', effekte: ['a'], reaktion: ['frau'], dahinter: [], danach: 'bleibt' }]
    const wo = zufall(); let o = wo < 0.2 ? s.ablauf : wo < 0.4 ? s.plan : s.effekte
    for (let tiefe = 0; tiefe < 4; tiefe++) {
      const k = Object.keys(o), w = k[Math.floor(zufall() * k.length)]
      if ((tiefe && zufall() < 0.6) || typeof o[w] !== 'object' || o[w] === null) { o[w] = muell[Math.floor(zufall() * muell.length)]; break }
      o = o[w]
    }
    const r = lade(s, { formen: FORMEN })
    assert.equal(r.szene === null, r.fehler.length > 0)
    if (r.szene) for (const e of auftrag(r.szene).effekte) for (const t of e.stuecke) assert.ok(t.bis > t.von && t.bis <= r.szene.dauer && t.text.trim())
  }
})

const gefuellt = (fuellung, objekte = { a: { form: 'person.man', weg: '0 0 -4 walk | 4 0 4' } }, fehler = []) => { const s = fuelleSzene({ name: 'f', sekunden: 4, fuellung, objekte, kamera: 'stand a total' }, fehler); assert.deepEqual(fehler, []); return s }
test('filling: if the style says overcast, "morning" in the place makes no sunshine', () => {
  const licht = (text, stil, eigen) => fuelleSzene({ name: 'f', sekunden: 4, stil, fuellung: text, objekte: {}, ...(eigen ? { licht: eigen } : {}) }, []).licht
  assert.deepEqual(licht('old town square on market morning', 'soft overcast light'), { zeit: 'bedeckt' })
  assert.deepEqual(licht('old town square on market morning', '35mm film footage'), { zeit: 'morgen' })
  assert.deepEqual(licht('old town square at night', 'overcast sky'), { zeit: 'nacht' })
  assert.equal(licht('old town square on market morning', 'soft overcast light', 'abend'), 'abend')
})
test('filling: leaves, paper, steam and animals never appear by themselves, only on request', () => {
  for (const ort of Object.keys(ORTE)) {
    const s = gefuellt({ text: 'afternoon', ort }), t = JSON.stringify(s)
    assert.equal(s.dampf, undefined, ort)
    assert.doesNotMatch(t, /animal\.|"laub"[^\]]*"treiben"|paper blowing|newspaper/, ort)
    for (const [id, o] of Object.entries(s.objekte)) if (['fassade', 'gehweg', 'natur'].includes(o.kulisse)) assert.ok(['laub', 'papier'].every((x) => o.ohne?.includes(x)), ort + ' ' + id)
    assert.deepEqual(lade(s, { formen: FORMEN }).fehler ?? [], [], ort)
  }
  assert.ok(gefuellt('old lane with steam from the grates').dampf?.length)
  assert.ok(Object.values(gefuellt('dirty poor back alley').objekte).filter((o) => o.kulisse === 'fassade').every((o) => !o.ohne?.includes('papier')))
  assert.match(JSON.stringify(gefuellt('market square with pigeons').objekte), /animal\.bird/)
})
test('filling: whoever drives, drives in a lane, not on the median strip', () => {
  const s = gefuellt('four lane motorway at night', { a: { form: 'vehicle.sedan', text: 'taxi', weg: '0 0 30 durch | 4 0 -80 durch' } })
  const daneben = Object.entries(s.objekte).filter(([id]) => /^(planke|strich|spur)/.test(id)).map(([, o]) => Math.abs(o.ort[0]))
  assert.ok(daneben.length > 8 && Math.min(...daneben) > 1.5, daneben.join()) // half a lane: guard rails, road markings and oncoming traffic
})
test('filling: own things win, a single field changes only that, an unknown place names the choices', () => {
  const id = Object.keys(gefuellt('narrow old town lane').objekte).find((k) => k.startsWith('haus_l')), mensch = { form: 'person.man', weg: '0 0 -4 walk | 4 0 4' }
  const s = gefuellt('narrow old town lane', { a: mensch, [id]: { look: 'burnt-out brick house' } })
  assert.equal(s.objekte[id].kulisse, 'fassade'); assert.equal(s.objekte[id].look, 'burnt-out brick house'); assert.deepEqual(s.objekte.a, mensch)
  const fehler = []; fuelleSzene({ name: 'f', sekunden: 4, fuellung: 'somewhere nice', objekte: { a: mensch } }, fehler)
  assert.match(fehler.join(), /no place recognised.*gasse.*raumstation/)
  assert.deepEqual(Object.keys(gefuellt({ text: 'hospital corridor at night', ort: 'labor' }).objekte).includes('a'), true)
})

const ortVon = (text) => versteh(text).ort
test('filling: the place word beats the trade, guessing only without a place word', () => {
  const soll = { 'wet bakery back yard before dawn': 'hof', 'courtyard behind the bakery': 'hof', 'restaurant kitchen at night': 'kueche', 'in front of a cafe, evening': 'strasse', 'Backstube um vier Uhr früh': 'backstube', 'industrial bakery at night': 'backstube', 'flower market in the morning': 'markt', 'old workshop': 'werkstatt', 'narrow old town lane with a fruit stall': 'gasse', 'small harbour street after rain': 'hafen' }
  for (const [text, ort] of Object.entries(soll)) assert.equal(ortVon(text), ort, text)
  const tresen = { 'a bartender behind the bar of an old pub at night': 'bar', 'old man behind the shop counter': 'laden', 'hinter der bar einer alten kneipe': 'bar', 'guests in front of the bar, dim pub': 'bar', 'a barista in front of the coffee machine': 'bar', 'hinter dem cafétresen': 'bar' }
  for (const [text, ort] of Object.entries({ ...tresen, 'behind the restaurant at night': 'hof', 'in front of the shop window': 'strasse', 'in front of a bar at night, neon': 'strasse', 'outside the bar': 'strasse' })) assert.equal(ortVon(text), ort, text)
  assert.equal(versteh('wet bakery back yard before dawn').geraten, null)
  assert.equal(versteh('industrial bakery at night').geraten, 'bakery')
})
const kurzfilm = (fuellung, objekte = {}, welt = {}) => ({ name: 'f', welt: { fuellung, ...welt }, szenen: { a: { sekunden: 4, objekte: { mann: { form: 'person.man', besetzung: 'slim man, 30, brown hair, grey coat, blue jeans, black shoes', weg: '0 0 2 walk | 4 0 -2 walk' }, ...objekte } } }, einstellungen: ['ende stand mann halbtotal 35mm'] })
const erste = (film) => { const { szene, fehler, hinweise } = lade(baueFilm(film).einstellungen[0].szene, { formen: FORMEN }); assert.deepEqual(fehler, []); return { szene, hinweise } }
test('filling: a guessed place appears in FILLED with all choices, a named one does not', () => {
  const [g] = baueFilm(kurzfilm('industrial bakery at night')).gefuellt; assert.match(g, /^backstube \(guessed from "bakery"/)
  for (const o of Object.keys(ORTE)) assert.ok(g.includes(o), o)
  assert.doesNotMatch(baueFilm(kurzfilm('bakery back yard at night')).gefuellt[0], /guessed/)
})
test('filling: own set pieces come first, same name replaces, "mit" applies everywhere', () => {
  const ofen = { kulisse: 'eigen', ort: [2, 0, -1], teile: [{ teil: { name: 'ofen', text: 'brick oven', formen: [['quader', 0, 0, 0, 1.4, 1.8, 1]] } }] }
  const o = erste(kurzfilm('industrial bakery at night', { ofen, wand_b: { form: 'prim.wall', ort: [0, 0, -6], text: 'glass wall' } })).szene.objekte, ids = Object.keys(o), kits = ids.filter((id) => o[id].kulisse)
  assert.equal(kits[0], 'ofen'); assert.ok(kits.length > 3)
  assert.equal(o.wand_b.form, 'prim.wall'); assert.ok(!o.wand_b.gefuellt)
  const mit = baueFilm(kurzfilm({ text: 'narrow old town lane', mit: ['werkbank', 'marktstand'] })).gefuellt[0]
  for (const g of ['werkbank', 'marktstand']) assert.match(mit, new RegExp(g))
})
test('filling: a scene with its own line does not also get the houses of the world', () => {
  const film = kurzfilm('narrow old town lane'); film.szenen.b = { ...film.szenen.a, fuellung: 'family kitchen in the morning' }; film.einstellungen = ['4 stand mann halbtotal 35mm', { szene: 'b', bis: 4, kamera: 'stand mann halbtotal 35mm' }]
  const [a, b] = baueFilm(film).einstellungen.map((e) => Object.keys(e.szene.objekte))
  assert.ok(a.some((id) => id.startsWith('haus_'))); assert.ok(b.includes('wand_a')); assert.deepEqual(b.filter((id) => /^haus_|^ende_/.test(id)), [])
})
test('filling: what the line names and nobody builds does not reach the video model', () => {
  const { szene } = erste(kurzfilm('narrow old town lane, a grand piano, a bathtub, evening'))
  assert.deepEqual(szene.ungebaut, ['bathtub']); assert.doesNotMatch(szene.ort, /bathtub/); assert.match(szene.ort, /old town lane.*evening/)
})
test('filling: if a main vehicle drives out, the end of the street is open', () => {
  const o = erste(kurzfilm('narrow old town street', { bus: { form: 'vehicle.bus', text: 'a red bus', weg: '0 1.4 2 | 4 1.4 26 durch' } })).szene.objekte
  assert.ok(o.muendung_b1 && o.muendung_b2); assert.ok(!o.querverkehr_b, 'no cross traffic in front of the bus')
  for (const [id, q] of Object.entries(o)) if (/^(ende|muendung)_b/.test(id)) assert.ok(Math.abs(q.ort[0] - 1.4) > (q.blick % 180 ? 1.3 : q.mass[0] / 2) || q.ort[2] > 40, id)
})
test('with "besetzung" no "text" is missing', () => {
  assert.deepEqual(erste(kurzfilm('narrow old town lane')).hinweise.filter((h) => /guesses the look/.test(h)), [])
})