// Who drives a figure's body: "fuehrung" exakt, glaetten, posen or erzeugen. Engine only, no model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fuehrung, lade, natuerlich } from '../src/szene/format.js'
import { HALTUNGEN, entfalte } from '../src/szene/kurz.js'
import { ruck, rutschen } from '../src/pruefung/masse.js'
import { FORMEN, mitBuehne, oeffne, pruefe } from '../src/engine/lauf.js'
import { qInv, qMisch } from '../src/engine/koerper.js'
import { qDreh, qMal } from '../src/engine/dynamik.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-fuehrung-')), RAD = Math.PI / 180; let nr = 0
test.after(() => rmSync(ordner, { recursive: true, force: true }))
const szene = (objekte, mehr = {}) => ({ name: 'probe', sekunden: 2, groesse: [256, 256], objekte, kamera: { schluessel: [{ ort: [0, 1.5, 9], ziel: [0, 1, 0], mm: 24 }] }, ...mehr })
const mann = (mehr = {}) => ({ form: 'person.man', besetzung: 'man, 30, short black hair, navy jacket, blue jeans', ...mehr })
const auf = async (roh) => { const p = join(ordner, 's' + nr++ + '.json'); writeFileSync(p, JSON.stringify(roh)); return oeffne(p) }
const buehne = async (roh, tu, x) => mitBuehne(await auf(roh), (s) => s.evaluate(tu, x))
/** Rotations of torso, head, arms and legs against the joint above, at any time. */
const PAARE = [['Chest', 'Hips'], ['Head', 'Chest'], ['LeftArm', 'Chest'], ['RightArm', 'Chest'], ['LeftForeArm', 'LeftArm'], ['RightForeArm', 'RightArm'], ['LeftLeg', 'Hips'], ['RightLeg', 'Hips'], ['LeftShin', 'LeftLeg'], ['RightShin', 'RightLeg']]
const haltung = async (roh, ts, id = 'm') => (await buehne(roh, ([id, ts]) => ts.map((t) => window.regie.skelett(id, t)), [id, ts])).map((s) => Object.fromEntries(PAARE.map(([a, b]) => [a, qMal(qInv(s[b].dreh), s[a].dreh)])))
const winkel = (q) => 2 * Math.acos(Math.min(1, Math.abs(q[3]))) / RAD, abstand = (a, b) => winkel(qMal(qInv(a), b))
const gleich = (ist, soll, grad, wo) => { for (const k of Object.keys(soll)) assert.ok(abstand(ist[k], soll[k]) < grad, wo + ' ' + k + ' deviates by ' + abstand(ist[k], soll[k]).toFixed(1) + ' degrees') }
/** The same angles standing, without life: this is how they are meant. */
const gemeint = async (gelenke) => (await haltung(szene({ m: mann({ gelenke, fuehrung: 'exakt' }) }, { leben: 0 }), [1]))[0]

test('who drives: set poses are fixed points while walking and exact when standing, else the gait is generated', () => {
  const weg = (mehr = {}) => [{ t: 0, ort: [0, 0, 0] }, { t: 1, ort: [1, 0, 0], ...mehr }, { t: 2, ort: [2, 0, 0] }], g = { elbowR: -90 }
  const art = (o) => { const { szene: s, fehler } = lade(szene({ m: mann({ weg: weg(), ...o }) }), { formen: FORMEN }); assert.deepEqual(fehler, []); assert.equal(natuerlich(s.objekte.m), ['erzeugen', 'posen'].includes(fuehrung(s.objekte.m)), JSON.stringify(o)); return fuehrung(s.objekte.m) }
  for (const o of [{}, { pose: 'walk' }, { pose: 'stand' }, { gelenke: {} }, { genau: 'gefuehrt' }, { weg: '0 0 0 jog | 2 4 0 run' }, { schaut: 'kamera' }, { gelenke: g, fuehrung: 'erzeugen' }]) assert.equal(art(o), 'erzeugen', JSON.stringify(o))
  for (const o of [{ gelenke: g }, { gelenke: 'lenker' }, { weg: weg({ gelenke: g }) }, { weg: '0 0 0 jog | 1 2 0 stolpern_l | 2 4 0' }]) { assert.equal(art(o), 'posen', JSON.stringify(o)); assert.equal(art({ ...o, fuehrung: 'exakt' }), 'exakt'); assert.equal(art({ ...o, genau: 'exakt' }), 'exakt') }
  for (const o of [{ ort: [0, 0, 0], weg: '0 stand | 3 3 0 stolpern_l' }, { ort: [1, 0, 0], gelenke: g, weg: [{ t: 0 }, { t: 2, ort: [3, 0, 0] }] }, { gelenke: g, weg: [{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [0, 0, 0], ueber: [[1.5, 0, 0], [1.5, 0, 1.5]] }] }, { gelenke: g, kippen: 25, weg: '0 0 0 | 2 3 0' }]) { // raw and loaded give the same answer, else the film computes something else than it inserts
    const s = szene({ m: mann(o) }, { sekunden: 4 }), da = lade(s, { formen: FORMEN }); assert.deepEqual(da.fehler, []); assert.equal(fuehrung(entfalte(s, []).objekte.m), fuehrung(da.szene.objekte.m), JSON.stringify(o)); assert.equal(fuehrung(da.szene.objekte.m), o.kippen ? 'exakt' : 'posen', JSON.stringify(o)) }
  for (const o of [{ genau: 'exakt' }, { fuehrung: 'exakt' }, { gelenke: g, weg: undefined }, { gelenke: g, weg: [{ t: 0, ort: [0, 0, 0] }, { t: 1, gelenke: g }] }, { gelenke: g, weg: '0 0 0 sit | 2 3 0' }]) assert.equal(art(o), 'exakt', JSON.stringify(o))
  assert.equal(art({ fuehrung: 'glaetten' }), 'glaetten'); assert.equal(art({ gelenke: g, fuehrung: 'glaetten' }), 'glaetten')
  const fahrer = lade(szene({ a: { form: 'vehicle.sedan', tags: [{ text: 'a car' }] }, m: mann({ an: 'a' }) }), { formen: FORMEN }).szene.objekte.m; assert.ok(fahrer.gelenke); assert.equal(fuehrung(fahrer), 'erzeugen', 'nobody set the knees at the wheel')
  for (const [o, m] of [[mann({ fuehrung: 'genau' }), /fuehrung: exakt \| glaetten \| posen \| erzeugen/], [{ form: 'prim.cube', fuehrung: 'exakt' }, /fuehrung/], [mann({ fuehrung: 'exakt', schwarm: { art: 'gruppe', anzahl: 3 } }), /fuehrung/], [mann({ fuehrung: 'exakt', bewegung: 'x.json' }), /fuehrung.*"bewegung"/]]) assert.match(lade(szene({ m: o }), { formen: FORMEN }).fehler.join('\n'), m)
})

test('posen: the model may fill in as soon as a pose is set, standing only on explicit request', () => {
  const g = { elbowR: -90 }, da = (o) => { const { szene: s, fehler } = lade(szene({ m: mann(o) }), { formen: FORMEN }); assert.deepEqual(fehler, []); return natuerlich(s.objekte.m) }, steht = [{ t: 0, ort: [0, 0, 0] }, { t: 1, gelenke: g }]
  for (const o of [{ weg: steht }, { gelenke: g }, { weg: '0 0 0 | 2 3 0' }, { weg: '0 0 0 jog | 1 2 0 stolpern_l | 2 4 0' }]) assert.equal(da({ ...o, fuehrung: 'posen' }), true, JSON.stringify(o))
  for (const o of [{}, { weg: '0 0 0 sit | 2 3 0', gelenke: g }, { pose: 'sit', gelenke: g }]) assert.equal(da({ ...o, fuehrung: 'posen' }), false, JSON.stringify(o))
  assert.equal(da({ weg: steht }), false, 'unset, what is set stays exact when standing')
})
test('posen: the engine passes each pose on as written, steps stay free, and without a motion file it looks like exakt', async () => {
  const g = { shoulderRX: 150, elbowR: -20 }, roh = (fuehrung) => szene({ m: mann({ fuehrung, blick: 90, weg: [{ t: 0, ort: [-2, 0, 0], gang: 'stand' }, { t: 0.6, gang: 'stand', gelenke: g }, { t: 1.6, ort: [-0.4, 0, 0], gang: 'walk', gelenke: g, durch: true }, { t: 2.2, ort: [0.6, 0, 0], gang: 'walk', durch: true }] }) }, { sekunden: 2.2 })
  const [w, da] = await buehne(roh('posen'), () => [window.regie.wege(30, 68).m, [0, 0.6, 1.6].map((t) => window.regie.skelett('m', t))])
  assert.deepEqual(w.posen.map((p) => [p.t, p.ganz, p.haende]), [[0, true, ['Left', 'Right']], [0.6, true, ['Left', 'Right']], [1.6, false, ['Right']], [2.2, false, ['Right']]]); assert.deepEqual(w.gaenge, ['stand', 'walk'])
  for (const [i, p] of w.posen.slice(0, 3).entries()) for (const [n, s] of Object.entries(da[i])) assert.ok(p.dreh[n].every((x, c) => Math.abs(x - s.dreh[c]) < 1e-5), n + ' at ' + p.t)
  assert.ok(w.posen[0].huefte[1] < da[0].Hips.ort[1] && w.posen[0].huefte[1] > da[0].Hips.ort[1] - 0.05, 'without shoe sole'); assert.ok(w.posen[0].bein > 0.6)
  const [a, b] = [await haltung(roh('exakt'), [0.3, 0.6, 1.1]), await haltung(roh('posen'), [0.3, 0.6, 1.1])]; assert.deepEqual(b, a)
  const { m } = await buehne(szene({ m: mann({ fuehrung: 'posen', gelenke: g }) }), () => window.regie.wege(30, 62)); assert.deepEqual(m.posen.map((p) => p.t), [0, 1]); assert.deepEqual([m.gaenge, m.steht], [['stand'], false]); assert.deepEqual(m.zwischen.map((p) => p.t), [0.25, 0.5, 0.75])
  assert.equal((await buehne(roh('exakt'), () => window.regie.wege(30, 68))).m, undefined)
})
test('posen: slow motion shifts no pose, the last holds to the end, a lap is not standing, and who crouches does not walk', async () => {
  const wege = async (o, mehr) => (await buehne(szene({ m: mann({ fuehrung: 'posen', ...o }) }, { sekunden: 4, ...mehr }), () => window.regie.wege(30, 122))).m, hoch = { shoulderRX: 150 }
  const weg = [{ t: 0, ort: [0, 0, 0] }, { t: 2, gelenke: hoch }, { t: 3 }], [a, b] = [await wege({ weg }), await wege({ weg }, { tempo: [{ von: 0.5, bis: 3.5, faktor: 0.5 }] })]
  assert.deepEqual(a.posen.map((p) => p.t), [0, 2, 3]); assert.deepEqual(b.posen.map((p) => p.t), [0, 2, 3])
  for (const [i, p] of a.posen.entries()) for (const n of ['RightArm', 'Chest', 'LeftArm']) assert.ok(abstand(p.dreh[n], b.posen[i].dreh[n]) < 3, n + ' at ' + p.t)
  assert.ok(abstand(a.posen[0].dreh.RightArm, a.posen[1].dreh.RightArm) > 90)
  assert.deepEqual((await wege({ weg: [{ t: 0, ort: [0, 0, 0] }, { t: 1, gelenke: hoch }] })).posen.map((p) => p.t), [0, 1, 2, 3, 4])
  const runde = await wege({ weg: [{ t: 0, ort: [0, 0, 0] }, { t: 4, ort: [0, 0, 0], ueber: [[1.5, 0, 0], [1.5, 0, 1.5]], gelenke: hoch }] }); assert.ok(runde.gaenge.includes('walk') && !runde.steht, JSON.stringify([runde.gaenge, runde.steht]))
  const zeiten = async (weg) => (await wege({ weg })).posen.map((p) => p.t) // who arrives or leaves briskly also stands afterwards and before
  assert.deepEqual(await zeiten([{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [2.5, 0, 0], verlauf: 'gleich', gelenke: hoch }]), [1.4, 2, 3, 4]); assert.deepEqual(await zeiten([{ t: 1.2, ort: [0, 0, 0], gelenke: hoch }, { t: 4, ort: [3, 0, 0], verlauf: 'gleich' }]), [0, 1.2, 1.8])
  const dicht = await wege({ weg: Array.from({ length: 9 }, (_, i) => ({ t: i / 2, ort: [i * 0.12, 0, 0], ...(i === 8 ? { gelenke: hoch } : {}) })) }); assert.deepEqual([...new Set(dicht.gaenge)], ['walk'])
  const wartet = await wege({ weg: [{ t: 0, ort: [0, 0, 0], gang: 'crouch', halten: 1.5, gelenke: hoch }, { t: 4, ort: [3, 0, 0], gang: 'walk' }] }); assert.deepEqual([wartet.gaenge, wartet.punkte, wartet.steht], [['hocke', 'walk'], [0, 1.5, 4], false])
  const hockt = await wege({ pose: 'crouch', gelenke: hoch }); assert.deepEqual([hockt.gaenge, hockt.steht], [['hocke'], false])
})

test('posen: who briefly raises an arm while walking lets it hang before and after, else the model keeps both hands up all along', async () => {
  const g = { shoulderRX: 20, shoulderRZ: 50, elbowR: -145 }, geht = (...oben) => [0, 1.3, 3, 4.5, 6].map((t, i) => ({ t, ort: [0, 0, 1.5 * t], gang: 'walk', durch: true, ...(oben.includes(i) ? { gelenke: g } : {}) }))
  const lies = async (o, sekunden = 6) => (await buehne(szene({ m: mann({ blick: 180, ...o }) }, { sekunden }), (n) => window.regie.wege(30, n), sekunden * 30 + 2)).m.posen, zeiten = (posen) => posen.map((p) => +p.t.toFixed(2))
  const p = await lies({ weg: geht(1, 2) }); assert.deepEqual(zeiten(p), [0.7, 1.3, 3, 3.6], 'two points in a row are one gesture, the arm stays up between')
  for (const x of p) assert.deepEqual([x.ganz, x.haende], [false, ['Right']], 'the other arm stays free')
  const runter = (x, n) => qDreh(x.dreh[n], [-1, 0, 0])[1] // at rest the right arm points to -x
  for (const i of [0, 3]) { assert.ok(runter(p[i], 'RightArm') < -0.95, 'upper arm hangs'); assert.ok(runter(p[i], 'RightForeArm') < -0.9, 'forearm hangs'); assert.ok(qDreh(p[i].dreh.RightForeArm, [-1, 0, 0])[2] > 0.1, 'slightly forward, i.e. in walking direction +z') }
  assert.ok(runter(p[1], 'RightForeArm') > 0.3, 'in the gesture it points up')
  assert.deepEqual(zeiten(await lies({ weg: geht(1), gelenke: { elbowR: -95 } })).filter((t) => t === 0.7 || t === 1.9), [], 'who carries something does not drop the arm')
  assert.deepEqual(zeiten(await lies({ weg: geht(1).map((x) => x.gelenke ? { ...x, gelenke: { headX: -15 } } : x) })), [1.3], 'a nod pulls no arm')
  const links = { shoulderLX: 20, shoulderLZ: 50, elbowL: -145 }, wechsel = await lies({ weg: [[0], [1.3, links], [2, links], [2.6, g], [4.5], [6]].map(([t, gelenke]) => ({ t, ort: [0, 0, 1.5 * t], gang: 'walk', durch: true, ...(gelenke ? { gelenke } : {}) })) })
  assert.deepEqual(wechsel.map((x) => [+x.t.toFixed(2), x.locker === true]), [[0.7, true], [1.3, false], [2, false], [2.6, false], [3.2, true]], 'only added points are called locker, none appears twice')
})
test('posen: the sentence to the model names what the poses show: swaying is not walking, crouching stays crouching, and the last fixed point sits at the end', async () => {
  const wege = async (weg, sekunden = 4) => (await buehne(szene({ m: mann({ fuehrung: 'posen', weg }) }, { sekunden }), (n) => window.regie.wege(30, n), sekunden * 30 + 2)).m, g = { shoulderRX: 150 }, akte = ({ punkte, gaenge }) => [gaenge, punkte]
  for (const [t, sekunden] of [[1.3, 4], [0.8, 4], [1.8, 5]]) assert.equal((await wege([{ t: 0, ort: [0, 0, 0] }, { t, gelenke: g }], sekunden)).posen.at(-1).t, sekunden)
  const schwankt = await wege(Array.from({ length: 9 }, (_, i) => ({ t: i / 2, ort: [i % 2 * 0.06, 0, 0], gelenke: g }))); assert.deepEqual([...new Set(schwankt.gaenge)], ['stand'])
  const rueckt = await wege([0, 1.5, 2, 3.5, 4, 5.5, 6, 7.5, 8].map((t, i) => ({ t, ort: [Math.ceil(i / 2) * 0.1 * (i > 4 ? 0.5 : 1), 0, 0], gelenke: g })), 8); assert.deepEqual([...new Set(rueckt.gaenge)], ['stand'])
  for (const [wo, weg] of Object.entries({ punkt: [{ t: 0, ort: [0, 0, 0], gang: 'crouch', gelenke: g }, { t: 2, ort: [0, 0, 0], gang: 'stand' }, { t: 4, ort: [3, 0, 0], gang: 'walk' }], halten: [{ t: 0, ort: [0, 0, 0], gang: 'crouch', halten: 2, gelenke: g }, { t: 2, ort: [0, 0, 0], gang: 'stand' }, { t: 4, ort: [3, 0, 0], gang: 'walk' }] })) { const w = await wege(weg); assert.deepEqual(akte(w), wo === 'halten' ? [['hocke', 'walk'], [0, 2, 4]] : [['hocke', 'stand', 'walk'], [0, 1, 2, 4]], wo) }
  assert.deepEqual(akte(await wege([{ t: 0, ort: [0, 0, 0], gang: 'crouch', halten: 3, gelenke: g }, { t: 2, ort: [0, 0, 0], gang: 'stand' }])), [['hocke'], [0, 2]])
  const punkte = (n, ab, x) => Array.from({ length: n + 1 }, (_, i) => ({ t: ab + i, ort: [x * i, 0, 0], gelenke: g })), schleicht = await wege([...punkte(4, 0, 0.25), { t: 14, ort: [1, 0, 0] }], 14), spaeter = await wege([{ t: 0, ort: [0, 0, 0] }, ...punkte(4, 8, 0.25)], 14)
  assert.equal(schleicht.gaenge[0], 'walk', 'long standing afterwards does not turn the walk into standing'); assert.deepEqual(spaeter.gaenge, ['stand', 'walk'])
  const danach = await wege([{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [2, 0, 0], gang: 'walk' }, { t: 3, ort: [2, 0, 0], gang: 'crouch', gelenke: g }], 8); assert.equal(danach.gaenge.at(-1), 'hocke'); assert.equal(danach.punkte.at(-1), 8)
  const weiter = await wege([{ t: 0, ort: [0, 0, 0] }, { t: 1.5, ort: [1.5, 0, 0], gang: 'crouch', halten: 1, gelenke: g }, { t: 4, ort: [4, 0, 0], gang: 'walk' }]); assert.deepEqual(akte(weiter), [['crouch', 'hocke', 'walk'], [0, 1.5, 2.5, 4]])
  const los = await wege([{ t: 0.6, ort: [0, 0, 0], durch: true, gelenke: g }, { t: 4, ort: [3, 0, 0], gang: 'walk' }]); assert.deepEqual(los.gaenge, ['walk'])
  for (const w of [schwankt, rueckt, danach, weiter, los, schleicht, spaeter]) { assert.equal(w.punkte.length, w.gaenge.length + 1); assert.ok(w.punkte.every((t, i) => !i || t > w.punkte[i - 1]), JSON.stringify(w.punkte)) }
})

test('exakt: the set angles arrive at the path point, walking and at 5 m/s, head tilt too', async () => {
  const gelenke = { torsoX: -20, headZ: 25, shoulderLX: 80, elbowL: -70, shoulderRX: 40, shoulderRZ: 30, elbowR: -100, hipLX: 40, kneeL: 70, hipRX: -10, kneeR: 20 }, soll = await gemeint(gelenke)
  assert.ok(Math.abs(winkel(soll.Chest) - 20) < 0.5, 'torso ' + winkel(soll.Chest)); assert.ok(Math.abs(winkel(soll.Head) - 25) < 0.5, 'head ' + winkel(soll.Head))
  for (const [k, w] of [['LeftForeArm', 70], ['RightForeArm', 100], ['LeftLeg', 40], ['LeftShin', 70], ['RightLeg', 10], ['RightShin', 20]]) assert.ok(Math.abs(winkel(soll[k]) - w) < 3, k + ' ' + winkel(soll[k]))
  for (const tempo of [1.4, 5]) {
    const m = mann({ weg: [{ t: 0, ort: [-tempo, 0, 0], gang: tempo > 3 ? 'run' : 'walk', durch: true }, { t: 1, ort: [0, 0, 0], gang: tempo > 3 ? 'run' : 'walk', gelenke }, { t: 2, ort: [tempo, 0, 0], gang: tempo > 3 ? 'run' : 'walk', durch: true }] })
    const [vor, an] = await haltung(szene({ m, frau: { form: 'person.woman', ort: [0.5, 0, 2], blick: 0 } }), [0, 1]); gleich(an, soll, 2, tempo + ' m/s')
    assert.ok(abstand(vor.RightArm, soll.RightArm) > 15, 'before that he walks as usual')
  }
})
test('exakt: "gelenke" on the figure hold all the time, the rest keeps walking, and at the path point its angle counts instead of the sum', async () => {
  const eigen = { shoulderRX: 8, elbowR: -95, shoulderRZ: 20 }, soll = await gemeint(eigen), ts = [0.2, 0.55, 0.9, 1.3, 1.7], weg = [{ t: 0, ort: [-3, 0, 0], gang: 'jog', durch: true }, { t: 2, ort: [3, 0, 0], gang: 'jog', durch: true }]
  const ist = await haltung(szene({ m: mann({ gelenke: eigen, weg }) }), ts); for (const [i, h] of ist.entries()) gleich(h, { RightArm: soll.RightArm, RightForeArm: soll.RightForeArm }, 2, ts[i] + ' s')
  assert.ok(Math.max(...ist.map((h) => abstand(h.LeftArm, ist[0].LeftArm))) > 15, 'the free arm swings')
  const [an] = await haltung(szene({ m: mann({ gelenke: { elbowR: -95 }, weg: [weg[0], { t: 1, ort: [0, 0, 0], gang: 'jog', gelenke: { elbowR: -40 } }, weg[1]] }) }), [1]); assert.ok(Math.abs(winkel(an.RightForeArm) - 40) < 3, String(winkel(an.RightForeArm)))
})
test('exakt: "schaut" still works, without "schaut" nobody turns the head', async () => {
  const roh = (mehr) => szene({ m: mann({ weg: [{ t: 0, ort: [0, 0, 4], durch: true }, { t: 2, ort: [0, 0, 1], durch: true }], gelenke: { headZ: 15 }, ...mehr }), ziel: { form: 'prim.cube', groesse: 0.3, ort: [4, 1.6, 2.5] }, frau: { form: 'person.woman', ort: [-1.5, 0, 0], blick: 180 } })
  const nase = (h) => { const v = qDreh(h.Head, [0, 0, 1]); return Math.atan2(v[0], v[2]) / RAD }, [ohne] = await haltung(roh({}), [1]), [mit, los] = await haltung(roh({ schaut: [{ t: 0, ziel: 'ziel' }, { t: 1.2, ziel: null }] }), [1, 2])
  assert.ok(Math.abs(winkel(ohne.Head) - 15) < 1, 'tilt ' + winkel(ohne.Head)); assert.ok(Math.abs(nase(ohne)) < 1, 'the woman does not attract the gaze: ' + nase(ohne))
  assert.ok(Math.abs(nase(mit)) > 40, 'gaze ' + nase(mit)); assert.ok(Math.abs(winkel(los.Head) - 15) < 4, 'once released the pose counts again: ' + winkel(los.Head))
})
test('erzeugen and without set joints everything stays as before: the head is held level and looks for a target', async () => {
  const [h] = await haltung(szene({ m: mann({ gelenke: { headZ: 25 }, fuehrung: 'erzeugen', weg: [{ t: 0, ort: [-3, 0, 0], durch: true }, { t: 2, ort: [0, 0, 0], durch: true }] }) }), [1]); assert.ok(winkel(h.Head) < 15, String(winkel(h.Head)))
})
test('glaetten: less jerk, feet slide no more, the set pose and the gripping hand stay on target, and computed twice it is the same', async () => {
  const roh = (art) => szene({ m: mann({ fuehrung: art, weg: [{ t: 0, ort: [-2, 0, 0.45], durch: true }, { t: 0.5, ort: [-1, 0, 0.45], gelenke: HALTUNGEN.stolpern }, { t: 0.9, ort: [-0.4, 0, 0.45], verlauf: 'ruckartig', gelenke: HALTUNGEN.schreck }, { t: 1.5, ort: [0.1, 0, 0.45], blick: 0 }, { t: 2 }] }),
    tisch: { form: 'ding.holztisch', ort: [0.3, 0, -0.2] }, becher: { form: 'prop.mug', auf: 'tisch', ort: [0.3, 0, 0], bis: 1.8 }, hand: { form: 'prop.mug', an: 'm.handR', von: 1.8 } })
  const miss = async (art) => { const bahn = await buehne(roh(art), () => Array.from({ length: 49 }, (_, i) => window.regie.punkte('m', i / 24))), p = (k) => bahn.map((x) => x[k]); return { ruck: ruck(p('kopf'), 24), rutscht: rutschen(p('fussL'), p('fussR'), 24, p('huefte'), [p('ballenL'), p('ballenR')]), bahn } }
  const [a, b, c] = [await miss('exakt'), await miss('glaetten'), await miss('glaetten')]
  assert.ok(b.ruck.median < 0.95 * a.ruck.median && b.ruck.spitze < a.ruck.spitze, 'jerk ' + JSON.stringify([a.ruck, b.ruck])); assert.ok(b.rutscht.mittel < a.rutscht.mittel + 1, 'sliding ' + JSON.stringify([a.rutscht, b.rutscht])); assert.deepEqual(c.bahn, b.bahn)
  const jogg = async (fuehrung) => { const o = await auf(szene({ m: mann({ fuehrung, gelenke: { elbowR: -95 }, weg: '0 0 2 jog durch | 2 0 -4 jog durch' }) })); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).bewegung.m }, [x, y] = [await jogg('exakt'), await jogg('glaetten')]
  assert.ok(y.rutschen_cm_s < x.rutschen_cm_s + 0.5 && y.ruck_kopf < x.ruck_kopf, 'jogging ' + JSON.stringify([x, y]))
  const { Chest, LeftArm, RightArm, LeftForeArm, RightForeArm } = await gemeint(HALTUNGEN.stolpern), [an] = await haltung(roh('glaetten'), [0.5]); gleich(an, { Chest, LeftArm, RightArm, LeftForeArm, RightForeArm }, 2, 'at the path point') // this pose sets neither head nor legs
  const rest = await buehne(roh('glaetten'), () => window.regie.pruefung({ zeiten: [], effekte: [], wer: [] }).griffe.find((g) => g.id === 'becher').rest), vorher = await buehne(roh('exakt'), () => window.regie.pruefung({ zeiten: [], effekte: [], wer: [] }).griffe.find((g) => g.id === 'becher').rest)
  assert.ok(rest < 0.03 || rest < vorher + 0.01, 'hand at the mug ' + rest + ' instead of ' + vorher)
})
test('pruefe names for each walking figure who drives the body and why', async () => {
  const weg = [{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }], o = await auf(szene({ frei: mann({ weg }), arm: mann({ weg: weg.map((w) => ({ ...w, ort: [w.ort[0], 0, 1] })), gelenke: { elbowR: -90 } }), pose: mann({ weg: '0 -1 2 | 1.5 0.5 2 ducken | 2 1 2' }), weich: mann({ weg: weg.map((w) => ({ ...w, ort: [w.ort[0], 0, 3] })), fuehrung: 'glaetten' }), doch: mann({ weg: weg.map((w) => ({ ...w, ort: [w.ort[0], 0, 4] })), gelenke: { elbowR: -90 }, fuehrung: 'erzeugen' }), steht: mann({ ort: [3, 0, 0], gelenke: { elbowR: -90 } }) }))
  const zeile = (id) => { const l = o.hinweise.filter((h) => h.startsWith('bewegung [' + id + ']')); assert.ok(l.length < 2); return l[0] }
  assert.match(zeile('frei'), /erzeugen.*nothing set.*Kimodo/); assert.match(zeile('arm'), /posen.*"gelenke"/); assert.match(zeile('pose'), /posen.*pose on the path at 1\.50 s/); assert.match(zeile('weich'), /glaetten.*"fuehrung"/); assert.match(zeile('doch'), /erzeugen.*"fuehrung".*"gelenke".*not visible/); assert.equal(zeile('steht'), undefined)
})
test('if the hand reaches for a thing although the arm is set, it is said', async () => {
  const roh = (gelenke) => szene({ m: mann({ ort: [0.1, 0, 0.45], gelenke }), tisch: { form: 'ding.holztisch', ort: [0.3, 0, -0.2] }, becher: { form: 'prop.mug', auf: 'tisch', ort: [0.3, 0, 0], bis: 1 }, hand: { form: 'prop.mug', an: 'm.handR', von: 1 } })
  const zeilen = async (g) => { const o = await auf(roh(g)); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).befunde.filter((b) => b.art === 'bewegung') }
  const [z, ...mehr] = await zeilen({ elbowR: -90 }); assert.equal(mehr.length, 0); assert.equal(z.wo, 'm'); assert.equal(z.stufe, 'hinweis'); assert.match(z.text, /1\.00 s.*"becher".*"gelenke"/)
  assert.deepEqual(await zeilen({ elbowL: -90 }), [])
  const weg = (t) => [{ t: 0, ort: [0.1, 0, 0.45] }, { t, ort: [0.1, 0, 0.45], gelenke: { elbowR: -90 } }, { t: t + 0.2, ort: [0.1, 0, 0.45] }, { t: 2, ort: [0.1, 0, 0.45] }], nah = async (t) => { const r = roh(); r.objekte.m.weg = weg(t); const o = await auf(r); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).befunde.filter((b) => b.art === 'bewegung') }
  assert.equal((await nah(0.7)).length, 1, 'the pose ends before the grip, the arm is already on its way'); assert.deepEqual(await nah(0.2), [])
  const hut = await auf(szene({ m: mann({ gelenke: { elbowR: -90 } }), hut: { form: 'prop.hat', an: 'm.handR', bis: 1 }, auf: { form: 'prop.hat', an: 'm.kopf', von: 1 } })); assert.match((await mitBuehne(hut, (s, bau) => pruefe(hut, s, bau))).befunde.find((b) => b.art === 'bewegung').text, /goes to the head/)
})
test('"lenker": who sits on a bike has the hands at handle height, along a path too; who stands as before', async () => {
  const hand = async (o, mehr) => (await buehne(szene({ m: mann(o), ...mehr }), () => window.regie.punkte('m', 1))).handL, rad = { rad: { form: 'vehicle.bicycle', ort: [0, 0, 0] } }
  const [, y, z] = await hand({ an: 'rad', ort: [0, 0.12, 0.12], pose: 'sit', gelenke: 'lenker' }, rad); assert.ok(y > 1.02 && y < 1.15 && z < -0.25 && z > -0.45, 'hand at ' + y + ' ' + z)
  const [, wy] = await hand({ ort: [0, 0.12, 0.12], weg: '0 0 0.12 0.12 sit | 0.8 0 0.12 0.12 lenker sit' }); assert.ok(wy > 1.02 && wy < 1.15, 'along the path ' + wy)
  const [, fahrer] = await hand({ an: 'auto', gelenke: 'lenker' }, { auto: { form: 'vehicle.sedan', ort: [0, 0, 0] } }); assert.ok(fahrer > 0.95, 'at the wheel ' + fahrer)
  const [, steht] = await hand({ gelenke: 'lenker' }); assert.ok(Math.abs(steht - 1.06) < 0.05, 'standing ' + steht)
})
