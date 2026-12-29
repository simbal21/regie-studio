// "kulisse": kits (pure data), format, clearing space, and once through the stage.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KULISSEN, TEILNAMEN, baue, beschreibe, kasten, pruefeKulisse, raeume, schneidet } from '../src/engine/kulisse.js'
import { saat, zufall } from '../src/engine/dynamik.js'
import { lade, auftrag } from '../src/szene/format.js'
import { baueFilm } from '../src/film/film.js'
import { FORMEN, oeffne, rendere, mitBuehne, pruefe } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-kulisse-'))
after(() => rmSync(ordner, { recursive: true, force: true }))
const satz = (o, seed = 1) => { const f = [], k = pruefeKulisse(o, 'k', f); assert.deepEqual(f, []); return { k, teile: baue(k, seed) } }
const kamera = { schluessel: [{ ort: [0, 1.6, 6], ziel: [0, 1.2, 0], mm: 28 }] }
const szene = (objekte, mehr = {}) => ({ name: 'k', sekunden: 1, groesse: [384, 256], objekte, kamera, ...mehr })
const laden = (objekte) => lade(szene(objekte), { formen: FORMEN })

/** Pairs that are inside each other without being carrier and carried. Soft things (rug, herbs) may lie under and between others. Awning and shop sign sit on the frame of the opening. */
function stecken(teile) {
  const traegt = (a, b) => { for (let q = b; q !== null; q = teile[q].auf) if (q === a) return true; return false }
  return teile.flatMap((t, i) => teile.slice(i + 1).flatMap((u, n) => {
    const j = i + 1 + n, an = [t.name, u.name], mitte = (b) => b.min.map((v, k) => (v + b.max[k]) / 2)
    if (t.name === u.name && /^(frucht_rund|apfel|zitrone|zwiebel)$/.test(t.name) && t.auf !== null && t.auf === u.auf) { const a = mitte(t.box), b = mitte(u.box); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.85 * (t.box.max[1] - t.box.min[1] + u.box.max[1] - u.box.min[1]) / 2 ? [an.join(' in ')] : [] } // spheres: distance of the centres instead of boxes
    if (t.weich || u.weich || t.wandstueck || u.wandstueck || traegt(i, j) || traegt(j, i) || (an.some((x) => x === 'markise' || x === 'ladenschild') && an.some((x) => x === 'laden' || x === 'tuer'))) return []
    return schneidet(t.box, u.box) ? [an.join(' in ')] : []
  }))
}

test('every kit: same seed bit-identical, another differs, nothing floats, nothing intersects', () => {
  for (const kulisse of KULISSEN.filter((n) => n !== 'eigen')) for (const seed of [1, 2, 3, 4, 5]) {
    const { k, teile } = satz({ kulisse, dichte: 1 }, seed), wo = kulisse + ' ' + seed
    assert.equal(JSON.stringify(teile), JSON.stringify(baue(k, seed)), wo)
    assert.notEqual(JSON.stringify(teile), JSON.stringify(baue(k, seed + 100)), wo)
    assert.ok(teile.length >= (kulisse === 'decke' ? 2 : 4), wo + ': ' + teile.length)
    assert.deepEqual(stecken(teile), [], wo)
    assert.ok(teile.every((t) => t.formen.every((f) => !/^kiste(_offen)?$/.test(f[10]))), wo + ': dark chest instead of a slatted crate')
    for (const t of teile) {
      assert.ok(t.formen.flat().slice(0).every((x) => typeof x === 'string' || Number.isFinite(x)), wo)
      if (t.fest) continue
      assert.ok(t.auf !== null || t.box.min[1] < 0.02, `${wo}: ${t.name} floats at ${t.box.min[1]}`)
      if (t.auf !== null) assert.ok(schneidet(t.box, { min: teile[t.auf].box.min.map((x) => x - 0.06), max: teile[t.auf].box.max.map((x) => x + 0.06) }, 0), `${wo}: ${t.name} does not touch its carrier`)
    }
    assert.ok(teile.every((t, i) => t.auf === null || t.auf < i), wo + ': carrier before what it carries')
  }
})
test('dichte, ohne, dazu and mass take effect', () => {
  const zahl = (o) => satz({ kulisse: 'gehweg', ...o }).teile
  assert.ok(zahl({ dichte: 1 }).length > zahl({ dichte: 0.3 }).length)
  assert.ok(zahl({ dichte: 0 }).every((t) => t.name === 'bordstein'))
  assert.ok(!zahl({ ohne: ['bordstein', 'fahrrad'], dichte: 1 }).some((t) => t.name === 'bordstein' || t.name === 'fahrrad'))
  assert.ok(zahl({ dazu: ['bank'], dichte: 1 }).some((t) => t.name === 'bank'))
  for (const o of [{ mass: [0.2, 0.2, 0.2] }, { mass: [60, 8, 10], dichte: 1 }, { mass: [1, 2, 0.3] }]) for (const kulisse of KULISSEN) {
    const { teile } = satz({ kulisse, ...o })
    assert.deepEqual(stecken(teile), [], kulisse + JSON.stringify(o))
  }
  assert.ok(!satz({ kulisse: 'fassade', ohne: ['fenster', 'markise', 'tuer'], dichte: 1 }).teile.some((t) => ['fenster', 'markise', 'tuer'].includes(t.name)))
})
test('own parts and rules', () => {
  const tonne = { name: 'oeltonne', text: 'oil drums', formen: [['zylinder', 0, 0, 0, 0.6, 0.9, 0.6], ['ring', 0, 0.9, 0, 0.6, 0.6, 0.05, 90, 0, 0]] }
  const { teile } = satz({ kulisse: 'eigen', teile: [{ teil: tonne, regel: 'stapel', anzahl: 4 }, { teil: 'kiste', regel: 'reihe', abstand: 0.8, z: [0.9, 0.9] }] })
  assert.ok(teile.filter((t) => t.name === 'oeltonne').length >= 4)
  assert.deepEqual(teile.find((t) => t.name === 'oeltonne').en, ['oil drums', 'oil drums'])
  assert.deepEqual(stecken(teile), [])
  assert.ok(teile.every((t) => t.auf !== null || Math.abs(t.box.min[1]) < 0.02))
})
test('clearing: view, path and camera, carried things move along', () => {
  const t = (x, y, auf = null, z = 0) => ({ auf, box: kasten([['q', x, y, z, 0.4, 0.4, 0.4, 0, 0, 0]]) })
  const teile = [t(0, 0.2), t(0, 0.6, 0), t(2, 0.2), t(4, 0.2), t(6, 0.05)]
  teile[4].box.max[1] = 0.1
  assert.deepEqual(raeume(teile, { strahlen: [[[0, 0.2, 3], [0, 0.2, -3]]], kaesten: [{ min: [1.9, 0, -1], max: [2.1, 2, 1] }, { min: [5.9, 0, -1], max: [6.1, 2, 1] }], kamera: [[4, 0.3, 0.3]] }), ['sicht', 'sicht', 'weg', 'kamera', null])
})
test('text: at most twelve words, largest first, counted', () => {
  const s = (a, b, punkte) => ({ en: [a, b], punkte })
  assert.equal(beschreibe([s('bin', 'bins', 10), s('awning', 'awnings', 500), s('bicycle', 'bicycles', 90), s('bicycle', 'bicycles', 90), s('litter', 'litter', 1), s('litter', 'litter', 1), { en: null, punkte: 999 }]), 'awning, two bicycles, bin, litter')
  const viel = beschreibe(TEILNAMEN.map((n, i) => s('very long ' + n, 'very long ' + n, i)))
  assert.ok(viel.split(/\s+/).length <= 12, viel)
})
test('format: one object, look as tag, nonsense is an error', () => {
  const { szene: s, fehler } = laden({ h: { kulisse: 'fassade', ort: [0, 0, -4], look: 'brick house' } })
  assert.deepEqual(fehler, [])
  assert.equal(s.objekte.h.form, 'kulisse')
  assert.equal(auftrag(s, {}, [], { h: 'door, two windows' }).objekte[0].look, 'brick house, door, two windows')
  assert.equal(auftrag(s).objekte[0].look, 'brick house')
  for (const o of [{ kulisse: 'burg' }, { kulisse: 'gehweg', mass: [1, 1] }, { kulisse: 'gehweg', mass: [60, 3, 60] }, { kulisse: 'gehweg', dichte: 2 }, { kulisse: 'gehweg', seed: -1 }, { kulisse: 'gehweg', weg: [] }, { kulisse: 'gehweg', form: 'prim.cube' },
    { kulisse: 'gehweg', groesse: 2 }, { kulisse: 'gehweg', ohne: ['drache'] }, { kulisse: 'gehweg', dazu: ['bild'] }, { kulisse: 'gehweg', teile: [{ teil: 'bild', regel: 'wand' }] }, { kulisse: 'eigen', teile: [{ teil: { name: 'x', formen: [['wuerfel', 0, 0, 0, 1, 1, 1]] } }] },
    { kulisse: 'eigen', teile: [null] }, { kulisse: 'eigen', teile: 'kiste' }, { form: 'kulisse' }, { form: 'prim.cube', dichte: 0.5 }, { kulisse: null }, { kulisse: '__proto__' }])
    assert.equal(laden({ h: o }).szene, null, JSON.stringify(o))
  assert.match(laden({ h: { kulisse: 'markt' }, tasse: { form: 'prop.cup', auf: 'h' } }).fehler.join(), /is a set piece/)
})
test('film: a set piece in the world applies in every shot', () => {
  const f = baueFilm({ name: 'f', welt: { objekte: { h: { kulisse: 'fassade', ort: [0, 0, -4] } }, kamera, sekunden: 1 }, einstellungen: [{ id: 'a' }, { id: 'b', objekte: { h: { dichte: 0.2 } } }] })
  assert.equal(f.einstellungen[0].szene.objekte.h.kulisse, 'fassade')
  assert.equal(f.einstellungen[1].szene.objekte.h.dichte, 0.2)
})

let nr = 0
const lauf = async (s) => { const p = join(ordner, `s${nr++}.json`); writeFileSync(p, JSON.stringify(s)); return oeffne(p) }
const mann = { form: 'person.man', tags: [{ text: 'a man' }], weg: [{ t: 0, ort: [-2, 0, 0] }, { t: 1, ort: [-1, 0, 0] }] }

test('stage: path and view stay clear, one number, text from what is visible, twice the same frame', async () => {
  // The pavement is in the middle of the action: whatever disturbs the figure or the view has to go
  const s = await lauf(szene({ mann, weg: { kulisse: 'gehweg', mass: [8, 2.5, 3], dichte: 1, look: 'clutter' }, haus: { kulisse: 'fassade', ort: [0, 0, -4] } }))
  const ziel = join(ordner, 'a'), b = await rendere(s, ziel, { paesse: ['clay', 'masken'] })
  assert.ok(b.kulissen.weg.weg.weg > 0 && b.kulissen.weg.weg.sicht > 0, JSON.stringify(b.kulissen))
  assert.ok(b.befunde.some((x) => x.art === 'kulisse' && x.wo === 'weg'))
  assert.ok(!b.befunde.some((x) => ['durchdringt', 'kamera-steckt', 'schwebt', 'versinkt'].includes(x.art)), JSON.stringify(b.befunde))
  const a = JSON.parse(readFileSync(join(ziel, 'auftrag.json'))), h = a.objekte.find((o) => o.id === 'haus')
  assert.equal(h.nummer, 3); assert.ok(h.look.split(/[ ,]+/).filter(Boolean).length <= 12 && /window|door|shop/.test(h.look), h.look)
  assert.match(a.objekte.find((o) => o.id === 'weg').look, /^clutter, /)
  assert.equal((await rendere(s, join(ordner, 'b'), { paesse: ['clay', 'masken'] })).bildsumme, b.bildsumme)
})
test('stage: kahl counts set piece shapes and suggests a line that loads', async () => {
  const befunde = async (objekte) => { const o = await lauf(szene(objekte)); return (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde }
  const kahl = (await befunde({ mann })).find((x) => x.art === 'kahl')
  const zeilen = JSON.parse('{' + kahl.text.match(/"objekte": (.*)\. Empty on purpose/)[1] + '}')
  assert.ok(Object.keys(zeilen).length >= 2, kahl.text)
  assert.deepEqual(laden({ mann, ...zeilen }).fehler, [])
  const danach = (await befunde({ mann, ...zeilen })).find((x) => x.art === 'kahl')
  assert.doesNotMatch(danach?.text ?? '', /back 0 shapes|middle 0 shapes/)
})
test('stage: the camera aims at the set piece, follows it, von/bis, empty set piece', async () => {
  const o = await lauf(szene({ mann, h: { kulisse: 'regalwand', ort: [0, 0, -3], von: 0.5 }, leer: { kulisse: 'eigen' } }, { kamera: { schluessel: [{ ort: [0, 1.6, 5], ziel: 'h', mm: 30 }] } }))
  const b = (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde
  assert.ok(b.some((x) => x.wo === 'leer' && x.art === 'kulisse' && x.stufe === 'warnung'))
})

test('an own part without a rule stands exactly once where it is, however small "mass" is', () => {
  const teil = { name: 'ofen', text: 'brick oven', formen: [['quader', 0.2, 0, 0, 2, 2.4, 1.6]] }
  for (const mehr of [{}, { mass: [3, 2.2, 1.2] }, { mass: [1, 1, 1], dichte: 0.1 }]) for (const seed of [1, 2, 3]) {
    const { teile } = satz({ kulisse: 'eigen', teile: [{ teil }], ...mehr }, seed)
    assert.equal(teile.length, 1); assert.deepEqual([...teile[0].box.min, ...teile[0].box.max].map((x) => +x.toFixed(3)), [-0.8, 0, -0.8, 1.2, 2.4, 0.8])
  }
})
test('clearing: own things only yield to the lens, a wall only to whoever walks through', () => {
  const kasten = (min, max) => ({ min, max }), wand = { name: 'wand', auf: null, wandstueck: true, box: kasten([-2, 0, -0.4], [2, 3, 0]) }, ofen = { name: 'ofen', auf: null, bestellt: true, box: kasten([-1, 0, 1], [1, 2, 2]) }
  const mensch = (z) => kasten([-0.3, 0, z - 0.3], [0.3, 1.8, z + 0.3]), weg = (kaesten, mehr = {}) => raeume([wand, ofen], { kaesten, ...mehr })
  assert.deepEqual(weg([mensch(1.5)], { strahlen: [[[0, 1, 5], [0, 1, -5]]] }), ['sicht', null])
  assert.deepEqual(weg([mensch(0.2)]), [null, null], 'brushes the wall')
  assert.deepEqual(weg([mensch(-0.3)]), ['wand', null], 'walks through')
  assert.deepEqual(weg([kasten([-0.4, 0, -0.6], [0.4, 0.8, 0.2])]), [null, null], 'a crate flies into it')
  assert.deepEqual(weg([], { kamera: [[0, 1, 1.5]] }), [null, 'kamera'])
})
test('stage: if an own set piece disappears entirely, that is an error with reason and name', async () => {
  const teile = [{ teil: { name: 'ofen', text: 'brick oven', formen: [['quader', 0, 0, 0, 2, 2, 2]] } }], ofen = (x, z) => ({ kulisse: 'eigen', ort: [x, 0, z], teile })
  const befund = async (objekte) => { const s = await lauf(szene(objekte)); return (await mitBuehne(s, (seite, bau) => pruefe(s, seite, bau))).befunde.filter((b) => ['kulisse', 'durchdringt'].includes(b.art)) }
  const [k] = await befund({ mann, ofen: ofen(0, 6) }); assert.equal(k.stufe, 'fehler'); assert.equal(k.wo, 'ofen'); assert.match(k.text, /camera is inside it/)
  const quer = await befund({ mann, ofen: ofen(-1.5, 0) }); assert.ok(quer.some((b) => b.art === 'durchdringt' && b.wo === 'mann + ofen'), JSON.stringify(quer)); assert.ok(!quer.some((b) => b.stufe === 'fehler'))
})

/** Wall pieces with nothing underneath. A passage is allowed: at most two fields, with a wall down to the floor on the left and right. */
function haengt(teile, weg) {
  const wand = teile.flatMap((t, i) => t.wandstueck && t.name !== 'zimmerdecke' ? [{ ...t.box, da: !weg[i] }] : []), am = (w, x) => w.min[0] < x - 0.01 && w.max[0] > x + 0.01, mitte = (w) => (w.min[0] + w.max[0]) / 2
  const bis = (x, y) => wand.filter((w) => am(w, x) && w.max[1] <= y + 0.02).every((w) => w.da) && wand.some((w) => am(w, x))
  return wand.filter((w) => {
    if (!w.da || w.min[1] < 0.05 || bis(mitte(w), w.min[1])) return false
    let [a, b] = [w.min[0], w.max[0]], felder = 1
    for (const s of [-1, 1]) for (;;) { const x = s < 0 ? a - 0.05 : b + 0.05, n = wand.find((q) => am(q, x)); if (!n) return true; if (bis(x, w.min[1])) break; felder++; if (s < 0) a = n.min[0]; else b = n.max[0] }
    return felder > 2
  }).length
}
test('houses stand whole or not at all: no floating upper floor, every kit, seeds 1 to 60', () => {
  let gebrochen = 0, ganz = 0, gesichtet = 0
  for (const kulisse of KULISSEN.filter((n) => n !== 'eigen')) for (let seed = 1; seed <= 60; seed++) {
    const { k, teile } = satz({ kulisse, ...(kulisse === 'fassade' ? { mass: [8 + seed % 13, 5 + seed % 11, 1.6] } : {}) }, seed); if (!teile.some((t) => t.wandstueck && t.name !== 'zimmerdecke')) continue
    const [W, H, T] = k.mass, z = (n) => zufall(saat(seed, kulisse), n), x = (z(1) - 0.5) * W, breit = 0.3 + 3 * z(2), quer = { min: [x - breit, 0, -1.5], max: [x + breit, 1.2 + 2.5 * z(3), 1] }, blick = Array.from({ length: 12 }, (_, i) => [[(z(4) - 0.5) * W, 1.6, T + 3], [(z(10 + i) - 0.5) * W, 1, i % 3 ? T : -4]])
    const wand = (weg) => teile.flatMap((t, i) => t.wandstueck && t.name !== 'zimmerdecke' ? [weg[i]] : []), wo = kulisse + ' ' + seed
    for (const lage of [{ strahlen: blick }, { kaesten: [quer] }, { kaesten: [quer], strahlen: blick }, { kamera: [[x, 1.5, 0.2]] }, { kamera: [[x, 1.5, 0.9], [x, 1.5, -0.8]] }]) {
      const weg = raeume(teile, lage), w = wand(weg); assert.equal(haengt(teile, weg), 0, wo + ' ' + Object.keys(lage))
      assert.ok(new Set(w.filter((g) => g !== 'wand' && g !== null)).size === 0 || w.every((g) => g === w[0]), wo + ': only one piece is missing for the view or the camera')
      for (const [i, t] of teile.entries()) if (t.oeffnung && weg[i] && weg[i] !== 'wand') assert.ok(weg[t.auf], wo + ': hole instead of a window')
      gebrochen += w.includes('wand'); ganz += w[0] === 'kamera'; gesichtet += lage.strahlen && w[0] === null ? 1 : 0
    }
  }
  assert.ok(gebrochen > 60 && ganz > 60 && gesichtet > 60, [gebrochen, ganz, gesichtet].join())
})
test('a wall yields to the view only as a whole, and only if it mostly hides a figure', () => {
  const { teile } = satz({ kulisse: 'fassade', mass: [12, 9, 1.6] }), wand = (strahlen) => new Set(raeume(teile, { strahlen }).filter((_, i) => teile[i].wandstueck)), frei = [[0, 1.6, 6], [0, 1, 3], 'frau'], zu = [[0, 1.6, 6], [2, 1, -3], 'frau']
  assert.deepEqual([...wand([frei, frei, zu])], [null]); assert.deepEqual([...wand([frei, zu, zu])], ['sicht'])
  assert.deepEqual([...wand([frei, [zu[0], zu[1], false], [zu[0], zu[1], false]])], [null], 'accessories do not count'); assert.deepEqual([...wand([[zu[0], zu[1], false]])], ['sicht'], 'unless nobody else is there')
})
test('stage: a bus drives off between houses, the houses stay', async () => {
  const haus = (x, blick) => ({ kulisse: 'fassade', ort: [x, 0, -14], blick, mass: [12, 8, 0.6], dichte: 0 }), s = await lauf(szene({ bus: { form: 'vehicle.bus', tags: [{ text: 'red bus' }], weg: [{ t: 0, ort: [0, 0, -9], durch: true }, { t: 1, ort: [0, 0, -20], durch: true }] }, l: haus(-3.4, 90), r: haus(3.4, -90) }))
  const { kulissen } = await mitBuehne(s, (_, bau) => bau); assert.deepEqual([kulissen.l.weg, kulissen.r.weg], [{}, {}])
})