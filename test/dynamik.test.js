// Paths, time curve, life, swarms, physics (src/engine/dynamik.js) and how they work together with the stage.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as d from '../src/engine/dynamik.js'
import { lade, auftrag } from '../src/szene/format.js'
import { bahnen } from '../src/szene/fahrten.js'
import { oeffne, mitBuehne, pruefe, rendere } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-dynamik-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
const tags = [{ text: 'a thing' }], nah = (a, b, s = 1e-6, wo = '') => assert.ok(Math.abs(a - b) <= s, wo + ' ' + a + ' instead of ' + b)
const szene = (objekte, mehr = {}) => ({ name: 'probe', sekunden: 2, groesse: [384, 256], objekte, kamera: { schluessel: [{ ort: [0, 1.5, 7], ziel: [0, 1, 0], mm: 28 }] }, ...mehr })
const ok = (roh) => { const r = lade(roh); assert.deepEqual(r.fehler, []); return r.szene }
let nr = 0
const auf = async (roh) => { const p = join(ordner, 's' + nr++ + '.json'); writeFileSync(p, JSON.stringify(roh)); return oeffne(p) }
const buehne = async (roh, tu, x) => mitBuehne(await auf(roh), (s) => s.evaluate(tu, x))
const lagen = (roh, ts) => buehne(roh, (ts) => ts.map((t) => window.regie.lage(t)), ts)
const befunde = async (roh) => { const o = await auf(roh); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).befunde }
const person = (mehr = {}) => ({ form: 'person.man', tags, ...mehr }), k = (t, mehr = {}) => ({ t, halten: 0, verlauf: 'fliessend', ...mehr })

// ---------- Speed profiles ----------
test('every curve starts and ends exactly on the points', () => {
  for (const verlauf of d.VERLAEUFE) for (const [t, soll] of [[0, 0], [1, 2]]) nah(d.bahn([k(0), k(1, { verlauf })], [[0], [2]], t)[0], soll, 1e-6, verlauf)
})
test('ausholen goes back first, ueberschwingen overshoots and returns, gleich is even', () => {
  const reihe = (verlauf) => Array.from({ length: 101 }, (_, i) => d.bahn([k(0), k(1, { verlauf })], [[0], [1]], i / 100)[0])
  assert.ok(Math.min(...reihe('ausholen')) < -0.04); assert.ok(Math.max(...reihe('ueberschwingen')) > 1.05 && Math.max(...reihe('ueberschwingen')) < 1.12)
  nah(reihe('gleich')[37], 0.37); assert.ok(reihe('anziehend')[50] < 0.3 && reihe('bremsend')[50] > 0.7)
})
test('fliessend: on time at every point, no kink, no stop in between, rest at start and end', () => {
  const ks = [k(0), k(1), k(2.5), k(4)], W = [[0, 0], [3, 0], [3, 4], [0, 5]], v = (t) => { const a = d.bahn(ks, W, t - 1e-4), b = d.bahn(ks, W, t + 1e-4); return a.map((x, i) => (b[i] - x) / 2e-4) }
  ks.forEach((q, i) => d.bahn(ks, W, q.t).forEach((x, j) => nah(x, W[i][j], 1e-6)))
  for (const t of [1, 2.5]) { assert.ok(Math.hypot(...v(t)) > 0.8, 'keeps going'); const a = v(t - 1e-3), b = v(t + 1e-3); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1, 'no kink') }
  assert.ok(Math.hypot(...v(0.001)) < 0.1 && Math.hypot(...v(3.999)) < 0.1)
})
test('durch: already moving at the start, continues after the last point; halten separates', () => {
  const ks = [k(0.5, { durch: true }), k(1.5, { durch: true })], x = (t) => d.bahn(ks, [[0], [2]], t)[0]
  nah(x(0), -1); nah(x(1), 1); nah(x(2), 3)
  const h = [k(0), k(1, { halten: 1 }), k(3)], y = (t) => d.bahn(h, [[0], [1], [2]], t)[0]
  nah(y(1), 1); nah(y(1.9), 1); assert.ok(y(2.5) > 1.3)
})
test('fast to slow does not overshoot the target', () => {
  const ks = [k(0), k(1), k(3)]; for (let t = 0; t <= 3; t += 0.01) assert.ok(d.bahn(ks, [[0], [10], [10.1]], t)[0] < 10.16)
})

// ---------- Time curve ----------
test('time curve: invertible, continuous, correct length', () => {
  const z = d.zeitkurve([{ von: 1, bis: 2, faktor: 0.25, rampe: 0 }, { von: 2, bis: 4, faktor: 4, rampe: 0.2 }]); let alt = -1
  for (let h = 0; h < 6; h += 0.0137) { const f = d.filmzeit(z, h); assert.ok(f > alt); alt = f; nah(d.handlungszeit(z, f), h, 1e-9) }
  nah(d.filmzeit(z, 2), 5, 0.02)
})
test('tempo: the film gets longer, texts and effects move along, paths stay in action time', () => {
  const s = ok(szene({ a: person({ weg: [{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [2, 0, 0] }], tags: [...tags, { text: 'he jumps', art: 'handlung', von: 'knall', bis: 1.5 }] }) }, { momente: { knall: 1 }, tempo: [{ von: 'knall', bis: 1.5, faktor: 0.25, rampe: 0 }], ablauf: [{ text: 'after', von: 1.5 }], effekte: { b: { art: 'licht', ort: [0, 1, 0], radius: [0.1, 5], start: 'knall', halten: 0.5 } } }))
  nah(s.dauer, 3.6667, 0.001); assert.equal((s.bilder - 1) % 8, 0); assert.equal(s.objekte.a.weg.at(-1).t, 2)
  const a = auftrag(s); nah(a.objekte[0].zeitlich[0].von, 1); nah(a.objekte[0].zeitlich[0].bis, 3); nah(a.ablauf[0].von, 3); nah(a.ablauf[0].bis, s.dauer)
  assert.equal(a.objekte[0].look, 'a thing'); nah(s.effekte.b.start, 1); nah(s.effekte.b.halten, 2)
})
test('tempo on the stage: in the slow part the figure walks four times slower', async () => {
  const w = [{ t: 0, ort: [-2, 0, 0], durch: true }, { t: 2, ort: [2, 0, 0], durch: true }]
  const l = (await lagen(szene({ a: person({ weg: w }) }, { tempo: [{ von: 0.5, bis: 1.5, faktor: 0.25, rampe: 0 }] }), [0.1, 0.3, 1, 2])).map((x) => x.a.ort[0])
  nah((l[1] - l[0]) / 0.2, 2, 0.02); nah(l[3] - l[2], 0.5, 0.02)
})
test('time compression: the motion stage gets the whole action', async () => {
  const o = await auf(szene({ a: person({ weg: [{ t: 0, ort: [0, 0, 0] }, { t: 4, ort: [4, 0, 0] }] }) }, { sekunden: 4, tempo: [{ faktor: 4, rampe: 0 }] }))
  nah(o.szene.dauer, 1, 0.34); assert.ok(o.szene.handlung >= 4 - 1e-9)
  const w = await mitBuehne(o, (s) => s.evaluate(() => window.regie.wege(30, 121))); nah(w.a.lage.at(-1)[0], 4, 0.01)
})

// ---------- Default ----------
test('leben is on when nothing is stated; 0 turns it off', async () => {
  const roh = szene({ a: person({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 1, ort: [0, 0, 0] }] }), b: { form: 'prop.hat', an: 'a.kopf', tags } }, { sekunden: 1, kamera: { halterung: 'handheld', schluessel: [{ t: 0, ort: [0, 1.5, 6], ziel: 'a' }, { t: 1, ort: [1, 1.5, 6], ziel: 'b' }] } })
  assert.equal(ok(roh).leben, 1); assert.ok(!('leben' in ok({ ...roh, leben: 0 })))
  const [a, b, c] = [await rendere(await auf(roh), join(ordner, 'ohne')), await rendere(await auf({ ...roh, leben: 1 }), join(ordner, 'eins')), await rendere(await auf({ ...roh, leben: 0 }), join(ordner, 'null'))]
  assert.equal(a.bildsumme, b.bildsumme); assert.notEqual(a.bildsumme, c.bildsumme)
})
test('leben 0: nobody stirs while standing, the poses are still right', async () => {
  const p = await buehne(szene({ a: person({ blick: -90, pose: 'sit' }), b: person({ ort: [2, 0, 0] }) }, { leben: 0 }), () => [0, 1.7].map((t) => ['a', 'b'].map((id) => window.regie.punkte(id, t))))
  assert.deepEqual(p[0], p[1]); assert.ok(p[0][0].fussL[0] > p[0][0].huefte[0] + 0.2, 'sits forward')
})

// ---------- Life ----------
test('leben: the head moves while standing, feet stay, every figure differs', async () => {
  const p = await buehne(szene({ a: person({ ort: [-1, 0, 0] }), b: person({ ort: [1, 0, 0] }) }, { leben: 1, sekunden: 4 }), () => Array.from({ length: 97 }, (_, i) => ['a', 'b'].map((id) => window.regie.punkte(id, i / 24))))
  const spanne = (j, q, a) => { const x = p.map((r) => r[j][q][a]); return Math.max(...x) - Math.min(...x) }
  for (const j of [0, 1]) { assert.ok(spanne(j, 'kopf', 0) > 0.02, 'head ' + spanne(j, 'kopf', 0)); for (const f of ['fussL', 'fussR']) { assert.ok(spanne(j, f, 0) < 0.02, f); assert.ok(spanne(j, f, 1) < 0.02, f + ' does not lift off') } }
  assert.ok(p.some((r) => Math.abs((r[0].kopf[0] + 1) - (r[1].kopf[0] - 1)) > 0.015), 'not in lockstep')
})
test('leben: whoever arrives does not stay mid-step', async () => {
  const w = { a: person({ weg: [{ t: 0, ort: [-1.4, 0, 0] }, { t: 1.2, ort: [0.1, 0, 0] }] }) }, weit = (leben) => buehne(szene(w, { leben }), () => { const p = window.regie.punkte('a', 2); return Math.abs(p.fussL[0] - p.fussR[0]) })
  for (const leben of [0, 1]) assert.ok(await weit(leben) < 0.1, String(leben))
})
test('leben: seated people sit in view direction', async () => {
  const p = await buehne(szene({ a: person({ blick: -90, pose: 'sit' }) }, { leben: 1 }), () => window.regie.punkte('a', 1))
  assert.ok(p.fussL[0] > p.huefte[0] + 0.2, JSON.stringify(p))
})
test('schaut: the nose points at the target, follows it and stays within neck range', async () => {
  const s = (schaut, blick = 180) => buehne(szene({ a: person({ blick, schaut }), z: { form: 'prim.cube', groesse: 0.3, weg: [{ t: 0, ort: [-3, 1.6, 3] }, { t: 2, ort: [3, 1.6, 3] }], tags } }), () => [0, 2].map((t) => window.regie.sicht(t).a.blick))
  const [a, b] = await s('z'); assert.ok(a < -30 && b > 30, a + ' ' + b)
  const [c] = await s('kamera'); assert.ok(Math.abs(c) < 6, String(c))
  const [h] = await s('kamera', 0); assert.ok(Math.abs(h) > 60, 'no owl neck ' + h)
})
test('path with leben: rotation spreads out, also on a U-turn', async () => {
  const w = await buehne(szene({ a: person({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 1, ort: [1, 0, 0] }, { t: 2, ort: [-1, 0, 0] }] }) }, { leben: 1 }), () => window.regie.wege(30, 61))
  const g = w.a.lage.map((l) => l[3]); assert.ok(Math.max(...g.slice(1).map((x, i) => Math.abs(Math.atan2(Math.sin(x - g[i]), Math.cos(x - g[i]))))) < 0.5)
  assert.equal(w.a.punkte.length, 3, 'the motion stage sees the points of the scene')
})
test('camera blocks see the same path as the stage', async () => {
  const s = szene({ a: person({ weg: [{ t: 0, ort: [-2, 0, 0], durch: true }, { t: 1, ort: [0, 0, 1] }, { t: 2, ort: [2, 0, 0], verlauf: 'bremsend' }] }) }, { leben: 1, kamera: { fahrten: [{ art: 'begleiten', motiv: 'a', groesse: 'halbtotal' }] } })
  const ts = [0, 0.2, 0.7, 1.2, 1.8, 2], f = bahnen(ok(s))('a'), l = await lagen(s, ts)
  ts.forEach((t, i) => { nah(f(t).x, l[i].a.ort[0], 1e-3); nah(f(t).z, l[i].a.ort[2], 1e-3) })
})

// ---------- Attaching ----------
const T = Array.from({ length: 49 }, (_, i) => i / 24)
function skelett(name, grad, tempo, ganz) { // shoulders swing when walking. ganz: all joints, then it is a real body instead of the simple figure
  const w = grad * Math.PI / 180, vorn = [-Math.sin(w), -Math.cos(w)], teile = [['Hips', -1, 0, 1], ['Neck', 0, 0, 1.5], ['Head', 1, 0, 1.6], ['LeftArm', 1, -0.2, 1.45], ['RightArm', 1, 0.2, 1.45], ['LeftHand', 3, -0.25, 0.9], ['RightHand', 4, 0.25, 0.9], ['LeftFoot', 0, -0.1, 0.05], ['RightFoot', 0, 0.1, 0.05], ...(ganz ? [['LeftForeArm', 3, -0.23, 1.17], ['RightForeArm', 4, 0.23, 1.17], ['LeftLeg', 0, -0.1, 0.93], ['RightLeg', 0, 0.1, 0.93], ['LeftShin', 0, -0.1, 0.5], ['RightShin', 0, 0.1, 0.5]] : [])]; if (ganz) teile[1][0] = 'Neck1'
  const positionen = T.map((t) => { const g = w + 0.15 * Math.sin(t * Math.PI * 2), r = [Math.cos(g), -Math.sin(g)]; return teile.map(([, , s, y]) => [vorn[0] * tempo * t + r[0] * s, y, vorn[1] * tempo * t + r[1] * s]) })
  writeFileSync(join(ordner, name), JSON.stringify({ fps: 24, namen: teile.map((x) => x[0]), eltern: teile.map((x) => x[1]), positionen }))
  return { form: 'skelett', bewegung: name, tags }
}
test('things hung on a skeleton sit the right way round, walking and standing, in every direction', async () => {
  for (const ganz of [false, true]) for (const tempo of [1.2, 0]) for (const grad of ganz ? [90, 37] : [0, 90, -90, 180, 37]) {
    const vorn = { form: 'prim.cube', groesse: 0.1, an: 'm', ort: [0, 1, -1], tags }, rechts = { ...vorn, ort: [1, 1, 0] }, w = grad * Math.PI / 180
    for (const { v, r } of await lagen(szene({ m: skelett('s' + grad + '-' + tempo + ganz + '.json', grad, tempo, ganz), v: vorn, r: rechts }), [0.4, 1, 1.6])) {
      const m = [(v.ort[0] + Math.sin(w)), (v.ort[2] + Math.cos(w))] // calculated back, the hip must come out
      const huefte = (t) => [-Math.sin(w) * tempo * t, -Math.cos(w) * tempo * t]
      assert.ok([0.4, 1, 1.6].some((t) => Math.hypot(m[0] - huefte(t)[0], m[1] - huefte(t)[1]) < 0.06), 'front ' + grad + ' ' + tempo + ' ' + v.ort)
      nah((r.ort[0] - m[0]) * Math.cos(w) - (r.ort[2] - m[1]) * Math.sin(w), 1, 0.08, 'rechts ' + grad)
      nah(Math.cos(v.dreh - w), 1, 0.01, 'Drehung')
    }
  }
})
test('teil: hat stays on the head, cup in the hand, with shape and skeleton', async () => {
  for (const ganz of [false, true]) {
  const roh = szene({ a: person({ blick: 180, pose: 'gesture', schaut: [{ t: 0, ziel: [5, 1.6, 0] }, { t: 1, ziel: [-5, 1.6, 0] }] }), s: skelett('hand' + ganz + '.json', 0, 1, ganz), h: { form: 'prim.cube', groesse: 0.1, an: 'a', teil: 'kopf', ort: [0, 0.2, 0], tags }, t: { form: 'prim.cube', groesse: 0.1, an: 's', teil: 'hand_r', ort: [0, 0, 0], tags } })
  const l = await buehne(roh, () => [0, 0.7, 1.3, 2].map((t) => { const p = window.regie.punkte('a', t).kopf, q = window.regie.punkte('s', t), x = window.regie.lage(t); return [x.h.ort.map((v, i) => v - p[i]), x.t.ort, q.handR] }))
  for (const [ab, tasse, hand] of l) { nah(Math.hypot(...ab), 0.2, 1e-3); assert.ok(ab[1] > 0.18); tasse.forEach((x, i) => nah(x, hand[i], 1e-6)) }
  }
})

// ---------- Physics ----------
const wuerfel = (h) => [-h, h].flatMap((x) => [-h, h].flatMap((y) => [-h, h].map((z) => [x, y, z])))
const kiste = (m, mehr = {}) => ({ punkte: wuerfel(0.25), halb: [0.25, 0.25, 0.25], rund: 0, masse: 20, prall: 0.3, reibung: 0.5, paar: true, ruht: true, vor: () => ({ m, q: [0, 0, 0, 1] }), ...mehr })
test('fall: free fall is right, then the crate lies flat and rests', () => {
  const [t] = d.simuliere({ koerper: [kiste([0, 3, 0], { ruht: false, drall: [2, 1, 0.5] })], dauer: 4 })
  nah(t[60][1], 3 - 9.81 * 0.125, 0.03); nah(t.at(-1)[1], 0.25, 0.01); assert.deepEqual(t.at(-1), t.at(-40))
  assert.ok(t.every((p) => p.every(Number.isFinite) && p[1] > 0.2), 'never in the floor')
})
test('throw with ziel and dauer arrives, also on a moving object', async () => {
  const roh = szene({ b: { form: 'prop.ball', ort: [-2, 1.2, 0], physik: { start: 0.2, ziel: 'z', dauer: 0.8 }, tags }, z: { form: 'prim.cube', groesse: 0.4, weg: [{ t: 0, ort: [0, 0, 1] }, { t: 2, ort: [3, 0, 1] }], tags } })
  const [l] = await lagen(roh, [0.95]), v = l.b.ort.map((x, i) => x - l.z.ort[i]); assert.ok(Math.hypot(...v) < 0.6, String(v))
  roh.objekte.b.physik = { ziel: [1, 0.8, 2], dauer: 1.2 }; const [m] = await lagen(roh, [1.2]); [1, 0.69, 2].forEach((x, i) => nah(m.b.ort[i], x, 0.03))
})
test('the stack stands until the car comes; crates do not intersect afterwards', async () => {
  const o = { auto: { form: 'vehicle.sedan', weg: [{ t: 0, ort: [-9, 0, 0], durch: true }, { t: 2, ort: [1, 0, 0], durch: true }], tags } }
  for (let i = 0; i < 6; i++) o['k' + i] = { form: 'prop.crate', groesse: 0.6, ort: [(i % 3) * 0.52 - 1, i > 2 ? 0.487 : 0, 0], physik: {}, tags }
  const [a, b, c] = await lagen(szene(o), [0, 0.9, 2])
  for (let i = 0; i < 6; i++) { assert.deepEqual(a['k' + i].ort.map((x) => x.toFixed(3)), b['k' + i].ort.map((x) => x.toFixed(3))); assert.ok(Math.hypot(...c['k' + i].ort.map((x, j) => x - a['k' + i].ort[j])) > 0.5, 'k' + i + ' knocked away') }
  assert.deepEqual((await befunde(szene(o, { kamera: { schluessel: [{ ort: [1, 2, 9], ziel: [1, 0.5, 0], mm: 24 }] } }))).filter((x) => /durchdringt|versinkt/.test(x.art)).map((x) => x.text), [])
})
test('a ball rolls out, bounces off the wall, stays on the table', async () => {
  const roh = szene({ ball: { form: 'prop.ball', ort: [-2, 0, 0], physik: { stoss: [5, 0, 0] }, tags }, wand: { form: 'prim.wall', ort: [1, 0, 0], blick: 90, tags }, tisch: { form: 'furniture.diningTable', ort: [0, 0, -3], tags }, kiste: { form: 'prop.crate', groesse: 0.3, ort: [0, 1.4, -3], physik: {}, tags } }, { sekunden: 4 })
  const l = await lagen(roh, Array.from({ length: 33 }, (_, i) => i / 8)), x = l.map((q) => q.ball.ort[0])
  assert.ok(Math.max(...x) < 1 && Math.max(...x) > 0.5 && x.at(-1) < 0.5, String(x)); nah(l.at(-1).kiste.ort[1], 0.76, 0.03)
})
test('stoesse: crates fly away from the source, distant ones do not, the camera jerks and settles', async () => {
  const kisten = (z) => ({ form: 'prop.crate', groesse: 0.5, ort: [1.5, 0, z], physik: {}, tags })
  const roh = szene({ k: kisten(0), fern: kisten(-40) }, { sekunden: 4, stoesse: [{ t: 1, ort: [0, 0, 0] }] })
  const [a, b] = await lagen(roh, [0.9, 1.4]); nah(a.k.ort[0], 1.5); assert.ok(b.k.ort[0] > 2 && b.k.ort[1] > 0.3); assert.deepEqual(a.fern.ort, b.fern.ort)
  const w = await buehne(roh, () => [0.5, 1.03, 1.1, 1.15, 3.9].map((t) => window.regie.kameras([t])[0].tilt)); assert.ok(Math.max(...w.slice(1, 4).map((x) => Math.abs(x - w[0]))) > 0.002); nah(w[4], w[0], 1e-4)
})
test('pendulum: period is right, the bag only swings when the figure moves', () => {
  const tab = d.pendel({ laenge: 1, winkel: 8, richtung: 90, daempfung: 0 }, () => [0, 2, 0], [], 4), nullen = tab.map((x) => x[0]).flatMap((x, i, a) => i && a[i - 1] < 0 !== x < 0 ? [i / 120] : [])
  nah(nullen[2] - nullen[0], 2 * Math.PI * Math.sqrt(1 / 9.81), 0.03)
  assert.ok(d.pendel({ laenge: 0.4 }, () => [0, 1, 0], [], 1).every((x) => x[0] === 0 && x[1] === 0)); assert.ok(d.pendel({ laenge: 0.4 }, (t) => [2 * Math.max(0, t) ** 2, 1, 0], [], 1).some((x) => x[0] < -0.1), 'lags behind')
})

// ---------- Swarms ----------
test('swarm: every kind is in the frame, same across two runs, independent of order', async () => {
  for (const [art, form] of [['bersten', 'prim.cube'], ['treiben', 'prim.cube'], ['gruppe', 'person.woman'], ['kreisen', 'animal.bird']]) {
    const roh = szene({ s: { form, ort: [0, 1, 0], groesse: form === 'prim.cube' ? 0.2 : 1, schwarm: { art, anzahl: 12, raum: [4, 2, 3] }, tags } })
    const summe = () => buehne(roh, () => { const f = (t) => window.regie.bild(t, ['masken']).masken, a = [0.3, 1, 1.7].map(f), b = [1.7, 1, 0.3].map(f).reverse(); return [a.join() === b.join(), a[0] !== a[1], window.regie.messe(1).objekte.s.bild, a.join().length, a[1]] })
    const x = await summe(), y = await summe(); assert.ok(x[0] && x[1] && x[2] > 0.001, art + ' ' + x.slice(0, 3)); assert.deepEqual(x, y)
  }
})
test('gruppe with "an" or "auf": without raum as big as the carrier, too wide is a note', () => {
  const s = (o, t) => { const r = lade(szene({ blech: { form: 'prim.cube', groesse: [0.8, 0.05, 0.5], tags }, brot: { form: 'prop.cup', schwarm: { art: 'gruppe', anzahl: 8 }, tags, ...o }, ...t })); assert.deepEqual(r.fehler, []); return r }
  for (const o of [{ an: 'blech', ort: [0, 0.05, 0] }, { auf: 'blech' }]) { const { szene: z, hinweise } = s(o), [b, h, t] = z.objekte.brot.schwarm.raum; assert.ok(b > 0.5 && b < 0.8 && h === 0 && t > 0.3 && t < 0.5, String([b, h, t])); assert.ok(!hinweise.some((x) => /float/.test(x)))
    for (const teil of d.schwarmTeile('brot', z.objekte.brot, 1)) assert.ok(Math.abs(teil.platz[0]) < 0.37 && Math.abs(teil.platz[2]) < 0.22, String(teil.platz)) }
  assert.ok(s({ auf: 'blech', blick: 90 }).szene.objekte.brot.schwarm.raum[2] > 0.5, 'across the carrier')
  assert.ok(s({ an: 'blech', schwarm: { art: 'gruppe', anzahl: 8, raum: [3, 0, 2] } }).hinweise.some((x) => /float/.test(x))); assert.deepEqual(s({}).szene.objekte.brot.schwarm.raum, [6, 0, 4])
})
test('a group on the tray in the hands stays on the tray, even when the carrier walks and turns', async () => {
  const roh = szene({ mann: person({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 1, ort: [0.5, 0, 0] }, { t: 2, ort: [0.5, 0, 1.5] }] }), blech: { form: 'prim.cube', groesse: [0.8, 0.05, 0.5], an: 'mann', teil: 'rumpf', ort: [0, -0.2, -0.45], tags }, brot: { form: 'prop.cup', an: 'blech', ort: [0.1, 0.05, 0], schwarm: { art: 'gruppe', anzahl: 8 }, tags } })
  for (const l of await lagen(roh, [0.2, 0.9, 1.3, 1.9])) { assert.ok(Math.abs(Math.hypot(...l.brot.ort.map((x, i) => x - l.blech.ort[i])) - Math.hypot(0.1, 0.05)) < 0.002, JSON.stringify(l)); nah(Math.cos(l.brot.dreh - l.blech.dreh), 1, 1e-6) }
})
test('a swarm of one part stands exactly like the single thing', async () => {
  const wagen = (mehr) => szene({ w: { form: 'vehicle.pickup', ort: [0.5, 0, -2], blick: 70, tags, ...mehr } }), maske = (r) => buehne(r, () => window.regie.bild(0.5, ['masken']))
  const [a, b] = [await maske(wagen({ schwarm: { art: 'gruppe', anzahl: 1, raum: [0, 0, 0], streuung: 0 } })), await maske(wagen({}))].map((x) => Buffer.from(x.masken, 'base64')), n = b.reduce((s, x) => s + (x > 0), 0)
  assert.ok(n > 500 && b.reduce((s, x, i) => s + (x !== a[i]), 0) < 0.01 * n)
})
test('the standing foot holds, also without leben, at another frame rate, size and in slow motion', async () => {
  const lauf = (mehr, form = 'person.man', groesse = 1) => ({ ...szene({ a: { form, groesse, ort: [-2, 0, -2], weg: [{ t: 0, ort: [-2, 0, -2], durch: true }, { t: 2.9, ort: [2, 0, -2], durch: true }], tags } }), sekunden: 3, ...mehr })
  const rutscht = async (r) => { const o = await auf(r); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).bewegung.a.rutschen_cm_s }
  for (const r of [lauf({}), lauf({ leben: 0 }), lauf({ leben: 1, fps: 30 }), lauf({ leben: 1 }, 'person.child'), lauf({ leben: 1 }, 'person.woman', 1.2), lauf({ leben: 1, tempo: [{ von: 1, bis: 2, faktor: 0.5 }] })]) { const w = await rutscht(r); assert.ok(w < 30, String(w)) }
})
test('the standing foot of real bodies holds: walking under 7 cm/s, running under 20', async () => {
  const s = (form, tempo, gang) => szene({ a: { form, weg: [{ t: 0, ort: [-tempo * 1.5, 0, -3], durch: true }, { t: 3, ort: [tempo * 1.5, 0, -3], gang, durch: true }], tags } }, { sekunden: 3 })
  for (const [form, tempo, gang, grenze] of [['person.man', 1.38, 'walk', 7], ['person.woman', 1.38, 'walk', 7], ['person.child', 1, 'walk', 7], ['person.man', 4.67, 'run', 20]]) {
    const o = await auf(s(form, tempo, gang)), [b, koerper] = await mitBuehne(o, async (p, bau) => [await pruefe(o, p, bau), await p.evaluate(() => Object.keys(window.regie.skelett('a', 0)).length)])
    assert.ok(koerper > 20, 'real body'); assert.ok(b.bewegung.a.rutschen_cm_s < grenze, [form, gang, b.bewegung.a.rutschen_cm_s].join(' '))
  }
})
test('a swarm creates no false findings and does not spoil the motion stage', async () => {
  const roh = szene({ leute: person({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }], schwarm: { art: 'gruppe', anzahl: 8 } }), laub: { form: 'prim.cube', groesse: 0.2, schwarm: { art: 'treiben', anzahl: 60 }, tags } })
  assert.deepEqual((await befunde(roh)).filter((x) => !/klein|starr|kahl/.test(x.art)), []); assert.deepEqual(await buehne(roh, () => window.regie.wege(30, 61)), {})
})

// ---------- Finding ----------
test('starr: puppets and a still camera are reported with numbers, motion and short scenes are not', async () => {
  const s = (o = {}, mehr = {}) => szene({ a: person({ ort: [0, 0, 3], blick: 180, ...o }) }, { sekunden: 4, ...mehr }), da = async (x) => (await befunde(x)).find((b) => b.art === 'starr')
  const b = await da(s({}, { leben: 0 })); assert.match(b.text, /0\.00–4\.00 s: almost nothing moves in frame\. Camera 0\.0 %, subject 0\.\d %.*"leben" is switched off.*move the camera about \d\.\d m in 4\.0 s/)
  const fahrt = { kamera: { schluessel: [{ t: 0, ort: [0, 1.5, 7], ziel: [0, 1, 0], mm: 28 }, { t: 4, ort: [2, 1.5, 6], ziel: [0, 1, 0], mm: 28 }] } }
  assert.match((await da(s({}, { ...fahrt, leben: 0 }))).text, /camera moves, but the figures stand like dolls/); assert.equal(await da(s({}, { ...fahrt, leben: 1 })), undefined)
  assert.equal(await da(s({ pose: 'gesture' }, { leben: 1.5 })), undefined); assert.equal(await da(s({}, { sekunden: 1.3, leben: 0 })), undefined)
  const rauch = { rauch: { art: 'huelle', text: 'smoke', form: 'bild', halten: 2.5 } } // an effect in front does not turn the figure into a moving one
  assert.match((await da(s({}, { sekunden: 2.5, leben: 0, effekte: rauch }))).text, /the figures stand like dolls/)
})
test('frame motion matches the calculation, camera and subject separately', async () => {
  // cube at 5 m distance, 1 m/s sideways, 28 mm: image width there 5 * 24.89 / 28 m
  const s = (o, kamera) => szene({ k: { form: 'prim.cube', ...o, tags } }, { kamera: { schluessel: kamera }, sekunden: 2 }), f = (x) => buehne(x, () => window.regie.messe(1).fluss)
  const m = await f(s({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }].map((w) => ({ ...w, durch: true })) }, [{ ort: [0, 0.5, 5.5], ziel: [0, 0.5, 0], mm: 28 }]))
  nah(m.motiv, 28 / (5 * 24.89), 0.025); nah(m.kamera, 0, 1e-5)
  const c = await f(s({ ort: [0, 0, 0] }, [{ t: 0, ort: [-1, 0.5, 5.5], ziel: [-1, 0.5, 0], mm: 28, durch: true }, { t: 2, ort: [1, 0.5, 5.5], ziel: [1, 0.5, 0], mm: 28, durch: true }]))
  nah(c.motiv, 0, 1e-5); assert.ok(c.kamera > 0.1 && c.kamera < 0.5, String(c.kamera))
})

test('fluss: 95th percentile in pixels per frame at width 1152, in bericht.json and auftrag.json', async () => {
  const soll = 28 / (5 * 24.89) / 24 * 1152 // 1 m/s sideways at 5 m distance, 28 mm
  const fest = [{ ort: [0, 0.5, 5.5], ziel: [0, 0.5, 0], mm: 28 }], quer = [[0, -1], [2, 1]].map(([t, x]) => ({ t, ort: [x, 8, 5.5], ziel: [x, 8, 0], mm: 28, durch: true })) // high enough that no floor is in the frame
  const s = (o, schluessel, mehr) => szene({ k: { form: 'prim.cube', ...o, tags } }, { leben: 0, kamera: { schluessel }, ...mehr }), f = (x) => buehne(x, () => window.regie.fluss()), weg = (a, b, von = 0, bis = 2) => [{ t: von, ort: a, ...(von ? {} : { durch: true }) }, { t: bis, ort: b, ...(von ? { verlauf: 'gleich' } : { durch: true }) }]
  assert.deepEqual(await f(s({ ort: [0, 0, 0] }, fest)), { kamera: 0, motiv: 0 })
  const m = await f(s({ weg: weg([-1, 0, 0], [1, 0, 0]) }, fest)); nah(m.motiv, soll, 0.4); assert.equal(m.kamera, 0)
  const c = await f(s({ groesse: [60, 20, 1] }, quer)); nah(c.kamera, soll, 0.4); assert.equal(c.motiv, 0) // wall fills the frame
  const kurz = await f(s({ weg: weg([-0.5, 0, 0], [0.5, 0, 0], 1, 1.25) }, fest)); assert.ok(kurz.motiv > 3 * soll, 'a short fast motion counts: ' + kurz.motiv)
  const fern = await f(s({ weg: weg([-6, 0, -60], [6, 0, -60]), groesse: 0.5 }, fest)); assert.equal(fern.motiv, 0, 'a point far away does not count')
  const [klein, zeitlupe] = [await f(s({ weg: weg([-1, 0, 0], [1, 0, 0]) }, fest, { groesse: [1152, 768], fps: 12 })), await f(s({ weg: weg([-1, 0, 0], [1, 0, 0]) }, fest, { tempo: [{ faktor: 0.5, rampe: 0 }] }))]
  nah(klein.motiv, 2 * soll, 0.8, 'halbe Bildrate'); nah(zeitlupe.motiv, soll / 2, 0.4, 'Zeitlupe')
  const z = join(ordner, 'fluss'), b = await rendere(await auf(s({ weg: weg([-1, 0, 0], [1, 0, 0]) }, fest)), z), lies = (n) => JSON.parse(readFileSync(join(z, n), 'utf8')).fluss
  assert.deepEqual(b.fluss, m); assert.deepEqual(lies('bericht.json'), m); assert.deepEqual(lies('auftrag.json'), m)
})

// ---------- Inputs ----------
test('wrong input is named', () => {
  const f = (o, mehr) => lade(szene({ a: person(o), b: { form: 'prop.crate', tags } }, mehr)).fehler.join(' | ')
  for (const [o, mehr, muster] of [
    [{ schaut: 'nix' }, {}, /schaut/], [{ schaut: [{ t: 1, ziel: 'b' }, { t: 0.5, ziel: 'b' }] }, {}, /rise/], [{ leben: 9 }, {}, /leben/], [{}, { leben: 'ja' }, /leben/], [{ teil: 'kopf' }, {}, /teil.*person/], [{ an: 'b', teil: 'kopf' }, {}, /teil.*person/],
    [{ physik: { art: 'x' } }, {}, /koerper \| pendel/], [{ physik: { laenge: 1 } }, {}, /laenge: only with art "pendel"/], [{ physik: { ziel: 'b' } }, {}, /belong together/], [{ physik: {}, an: 'b' }, {}, /start: required/], [{ physik: { stoss: [1, 2] } }, {}, /stoss/], [{ physik: {}, schwarm: { art: 'gruppe' } }, {}, /not with/],
    [{ schwarm: { art: 'x' } }, {}, /bersten \| treiben/], [{ schwarm: { art: 'gruppe', anzahl: 999 } }, {}, /1 to 60/], [{ schwarm: { art: 'gruppe', tempo: 2 } }, {}, /via "weg"/], [{ schwarm: { art: 'treiben', richtung: [0, 0, 0] } }, {}, /richtung/],
    [{ weg: [{ t: 0, ort: [0, 0, 0], verlauf: 'x' }] }, {}, /fliessend \| gleich/], [{ weg: [{ t: 0, ort: [0, 0, 0], durch: 1 }] }, {}, /durch/],
    [{}, { tempo: [{ von: 0, bis: 1 }] }, /faktor: missing/], [{}, { tempo: [{ von: 1, bis: 0.5, faktor: 2 }] }, /"von" before "bis"/], [{}, { tempo: [{ von: 0, bis: 1, faktor: 2 }, { von: 0.5, bis: 2, faktor: 2 }] }, /overlap/], [{}, { tempo: [{ faktor: 0.05 }] }, /at most 20/], [{}, { tempo: 3 }, /list/],
    [{}, { stoesse: [{ ort: [0, 0, 0] }] }, /t: missing/], [{}, { stoesse: {} }, /list/], [{}, { stoesse: [{ t: 9 }] }, /outside/]
  ]) assert.match(f(o, mehr), muster)
})
test('randomly damaged fields: never a crash', () => {
  let s = 7; const z = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (s >>> 0) / 4294967296 }, muell = [null, 'x', -1, 1e9, [], {}, [1, 2, 3], NaN, true, [null], { t: 1 }, 'b', 0.5]
  const voll = () => szene({ a: person({ leben: 1, schaut: [{ t: 0, ziel: 'b' }], weg: [{ t: 0, ort: [0, 0, 0], durch: true }, { t: 1, ort: [1, 0, 0], verlauf: 'ausholen', ueber: [[0, 0, 1]] }] }), b: { form: 'prop.ball', an: 'a', teil: 'kopf', physik: { start: 1, stoss: [1, 1, 1] }, tags }, c: { form: 'prim.cube', schwarm: { art: 'bersten', anzahl: 5 }, tags } }, { leben: 1, tempo: [{ von: 0, bis: 1, faktor: 0.5 }], stoesse: [{ t: 1, ort: [0, 0, 0] }] })
  const pfade = (o, p = []) => typeof o === 'object' && o ? Object.keys(o).flatMap((q) => [[...p, q], ...pfade(o[q], [...p, q])]) : []
  for (let i = 0; i < 3000; i++) { const roh = voll(), alle = pfade(roh), p = alle[Math.floor(z() * alle.length)]; let o = roh; for (const q of p.slice(0, -1)) o = o[q]; o[p.at(-1)] = structuredClone(muell[Math.floor(z() * muell.length)]); const r = lade(roh); assert.ok(r.szene || r.fehler.length, p.join('.')) }
})