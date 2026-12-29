// Coloured pass: cloth, colour, sky and wetness from the texts, exposure over time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Box3, Vector3 } from 'three'
import { auslauf, deute, umgebung } from '../src/engine/rohfarbe.js'
import { mitBuehne, oeffne, vorrat } from '../src/engine/lauf.js'

test('material and colour: first word wins, only whole word starts, colour words muted', () => {
  const s = (t) => deute(t).stoff
  assert.equal(s('old brick house front'), 'ziegel'); assert.equal(s('a green wooden bench'), 'holz'); assert.equal(s('worn plaster facade with brick patches'), 'putz')
  assert.notEqual(s('a narrow street'), 'gras') // "street" is not "tree"
  assert.equal(s('oranges rolling'), 'glatt'); assert.ok(deute('oranges rolling').farbwort)
  const [r, g, b] = deute('a red car').farbe; assert.ok(r > 2 * g && r < 12 * g && b > 0.01)
  assert.ok(deute('a dark green door').farbe[1] < deute('a green door').farbe[1])
  assert.equal(deute('').farbe, null)
})

test('environment: time of day, ground, wetness, set light only at night and indoors', () => {
  const u = (ort, stil = '', mehr = {}) => umgebung({ ort, stil, ...mehr })
  assert.deepEqual([u('narrow alley at night, wet cobblestones').zeit, u('narrow alley at night, wet cobblestones').boden.stoff], ['nacht', 'kopfstein'])
  assert.ok(u('alley after rain').nass > u('alley, wet ground').nass); assert.equal(u('dry street').nass, 0)
  assert.equal(u('a small kitchen').himmel, 'innen'); assert.ok(u('a small kitchen').setz); assert.equal(u('city square', 'sunny afternoon').setz, null)
  assert.equal(u('a street', '', { licht: { zeit: 'abend' } }).zeit, 'abend')
  assert.equal(u('a forest clearing, sunny').himmel, 'natur'); assert.equal(u('a motorway at night').himmel, 'nachtland'); assert.equal(u('a motorway at night').boden.stoff, 'asphalt')
})

test('image: coloured, repeatable, moving things blurred and still ones sharp', async () => {
  const o = mkdtempSync(join(tmpdir(), 'regie-farbe-')), p = join(o, 's.json')
  const wand = (id, ort, text) => ({ form: 'prim.cube', ort, tags: [{ text }], ...(id === 'schnell' ? { weg: [{ t: 0, ort: [-10, 1.4, -1] }, { t: 1, ort: [10, 1.4, -1], verlauf: 'gleich' }] } : {}) })
  writeFileSync(p, JSON.stringify({ name: 'farbe', sekunden: 1, groesse: [384, 256], ort: 'city square, asphalt, sunny afternoon', objekte: { rot: wand('rot', [-1.6, 0, 0], 'a red plastic box'), schnell: wand('schnell', [-2, 1.4, -1], 'a white plastic box'), wand: { form: 'prim.cube', groesse: [14, 8, 0.4], ort: [0, 0, -3], tags: [{ text: 'a dark grey plastic wall' }] } }, kamera: { schluessel: [{ ort: [0, 1.5, 7], ziel: [0, 1, 0], mm: 28 }] } }))
  try {
    const s = await oeffne(p)
    const r = await mitBuehne(s, async (seite) => {
      await seite.evaluate((v) => window.regie.ladeVorrat(v), await vorrat(s.szene))
      return seite.evaluate(() => {
        const durch = () => JSON.stringify(window.regie.bild(0.3, ['clay', 'tiefe', 'masken'])), vorher = durch()
        const B = 384, H = 256, bild = (t, w) => Uint8Array.from(atob(window.regie.rohfarbe(t, w)), (c) => c.charCodeAt(0)), a = bild(0.5, { teile: 8 }), b = bild(0.5, { teile: 8 }), scharf = bild(0.5, { teile: 1, scharf: true })
        // measure red: pixels where red clearly dominates; steepest edge per frame, horizontally
        let rot = 0, summe = 0; for (let i = 0; i < a.length; i += 4) { if (a[i] > 1.6 * a[i + 1] && a[i] > 70) rot++; summe += a[i + 1] }
        const hub = (x) => { let m = 0; for (let y = Math.round(H * 0.6); y < H * 0.72; y++) for (let i = B / 2 - 60; i < B / 2 + 60; i++) { const k = 4 * (y * B + i); m = Math.max(m, Math.abs(x[k + 1] - x[k - 3])) } return m }
        return { rein: durch() === vorher, gleich: a.every((x, i) => x === b[i]), rot, mittel: summe / (B * H), weich: hub(a), hart: hub(scharf) }
      })
    })
    assert.ok(r.rein, 'clay, depth and masks are unchanged afterwards'); assert.ok(r.gleich, 'twice the same frame'); assert.ok(r.rot > 400, 'red crate: ' + r.rot); assert.ok(r.mittel > 40 && r.mittel < 200, 'brightness ' + r.mittel); assert.ok(r.weich < 0.7 * r.hart, `motion blurred: ${r.weich} against ${r.hart}`)
  } finally { rmSync(o, { recursive: true, force: true }) }
})

test('between houses the ground stays opaque to behind the last house, the evening sky shows no water on streets', () => {
  const haus = { umriss: new Box3(new Vector3(-10, 0, 70), new Vector3(10, 9, 74)) }, B = (...dinge) => ({ dinge, szene: { dauer: 1 }, kamera: { position: new Vector3() } }), [ab, bis] = auslauf(B(haus), () => {})
  assert.ok(ab > 74 && bis > ab + 20, ab + ' to ' + bis); assert.ok(auslauf(B({ umriss: new Box3(new Vector3(-9, 0, 5), new Vector3(9, 9, 6)) }), () => {})[0] >= 60)
  assert.ok(auslauf(B(haus, { verfolgt: true, wurzel: { position: new Vector3(0, 0, 90) } }), () => {})[0] > 90, 'also under the bus driving out'); assert.deepEqual([auslauf(B(), () => {}), auslauf(B(haus), () => {}, { natur: true })], [[14, 36], [14, 36]])
  const [blick] = JSON.parse(readFileSync(new URL('../vorrat/himmel/himmel.json', import.meta.url))).himmel.find((h) => h.name === 'abend').blick; assert.ok(blick > 0.36 && blick < 0.7, 'abend: from 0 to 0.34 and from 0.87 there is the river Spree, view ' + blick)
})

const farbig = (wer, mehr = {}) => ({ name: 'folge', sekunden: 1, groesse: [384, 256], ort: 'city square, asphalt, overcast afternoon', absicht_leer: true, objekte: { wer: { form: 'person.man', besetzung: wer, blick: 180, tags: [{ text: 'a man' }] } }, kamera: { schluessel: [{ ort: [0, 1.45, 1.6], ziel: [0, 1.4, 0], mm: 40 }] }, ...mehr })
const mitFarbe = async (roh, ts, wahl) => { // checksums of coloured frames, one after another on the same page
  const o = mkdtempSync(join(tmpdir(), 'regie-farbe-')), p = join(o, 's.json'); writeFileSync(p, JSON.stringify(roh))
  try { const s = await oeffne(p); return await mitBuehne(s, async (seite) => { await seite.evaluate((v) => window.regie.ladeVorrat(v), await vorrat(s.szene)); return seite.evaluate(([ts, wer]) => { const vorher = window.gewesen ?? ''; window.gewesen = vorher + wer; return { vorher, bilder: ts.map((t) => { const [z, teile] = [t].flat(); return window.regie.rohfarbe(z, { teile: teile ?? 6 }) }), wege: ts.map((t) => window.regie.bild([t].flat()[0], ['bewegung']).bewegung) } }, [ts, roh.objekte.wer.besetzung]) }, wahl) } finally { rmSync(o, { recursive: true, force: true }) }
}
test('in colour a shot looks the same after another as alone: material and face', async () => {
  const erste = farbig('tall man, 34, bald, grey tank top, black trousers'), zweite = farbig('man, 30, short black hair, grey t-shirt, blue jeans'); await mitFarbe(erste, [0.5], { frisch: true })
  const danach = await mitFarbe(zweite, [0.5]), allein = await mitFarbe(zweite, [0.5], { frisch: true }); assert.ok(danach.vorher.includes('tank top') && !allein.vorher); assert.ok(danach.bilder[0] === allein.bilder[0], 'the shot before bleeds into it'); assert.ok(danach.wege[0] === allein.wege[0], 'the motion too')
})
test('a frame does not depend on which was computed before, even when a passer-by is just entering', async () => {
  const s = farbig('man, 30, short black hair, grey t-shirt, blue jeans', { sekunden: 2, kamera: { staerke: 0, schluessel: [{ ort: [0, 1.5, 7], ziel: [0, 1.2, 3], mm: 85 }] } }); s.objekte.leute = { form: 'person.woman', ort: [0, 0, 3], schwarm: { art: 'passanten', anzahl: 30, raum: [16, 0, 3] }, tags: [{ text: 'passers-by' }] }
  const { bilder: b } = await mitFarbe(s, [0, 2 / 24, 3 / 24, 2, 2 / 24, 2, 3 / 24]); assert.ok(b[1] === b[4] && b[2] === b[6], 'whoever is not yet in the frame counts with their old pose') // that also cost three times as many sub-exposures
})
test('hair in the puddle reflection has its own pattern, not that of the frame before', async () => {
  const s = farbig('woman, 30, long brown hair, grey sweater, blue jeans', { ort: 'city square, asphalt, overcast, puddles after rain', kamera: { staerke: 0, schluessel: [{ ort: [0, 0.5, 3.2], ziel: [0, -0.6, 0.6], mm: 26 }] } }), { bilder: b } = await mitFarbe(s, [[0.5, 4], [0.5, 12], [0.5, 4]]); assert.ok(b[0] === b[2])
})
test('a crowd of which nobody enters the frame does not hold up the colour', async () => {
  const s = farbig('man, 30, short black hair, grey t-shirt, blue jeans'); s.objekte.leute = { form: 'person.woman', ort: [0, 0, 40], schwarm: { art: 'passanten', anzahl: 4, raum: [6, 0, 2] }, tags: [{ text: 'passers-by' }] }
  assert.ok((await mitFarbe(s, [0.5])).bilder[0].length > 1000)
})
test('light effect: not in the colour, it is added after the video model', async () => {
  const s = (effekte) => farbig('man, 30, short black hair, grey t-shirt, blue jeans', { effekte }), blitz = { blitz: { art: 'licht', ort: [0.5, 2, 1], start: 0, anstieg: 0.1, halten: 1, abklingen: 0.1, farbe: '#ffd9a0', staerke: 6, radius: [0.2, 12] } }
  const [ohne, mit] = [await mitFarbe(s(undefined), [0.5]), await mitFarbe(s(blitz), [0.5])]; assert.ok(ohne.bilder[0] === mit.bilder[0])
})
test('new sky: the large material tables are not loaded again, the frame is as the first time', async () => {
  const o = mkdtempSync(join(tmpdir(), 'regie-farbe-')), p = join(o, 's.json'); writeFileSync(p, JSON.stringify({ name: 'himmel', sekunden: 1, groesse: [192, 128], ort: 'city square, asphalt', objekte: { k: { form: 'prim.cube', tags: [{ text: 'a red plastic box' }] } }, kamera: { schluessel: [{ ort: [0, 1.5, 5], ziel: [0, 1, 0], mm: 28 }] } }))
  try {
    const s = await oeffne(p), [tag, abend] = [await vorrat({ ...s.szene, licht: undefined, stil: 'sunny afternoon' }), await vorrat({ ...s.szene, licht: undefined, stil: 'evening' })]
    const r = await mitBuehne(s, (seite) => seite.evaluate(async ([tag, abend]) => {
      const alt = window.createImageBitmap, zahl = []; let n = 0; window.createImageBitmap = (...x) => { n++; return alt(...x) }
      try { for (const v of [tag, abend, tag]) { n = 0; await window.regie.ladeVorrat(v); zahl.push(n) } } finally { window.createImageBitmap = alt }
      return zahl
    }, [tag, abend]), { frisch: true })
    assert.deepEqual(r, [3, 1, 1])
  } finally { rmSync(o, { recursive: true, force: true }) }
})