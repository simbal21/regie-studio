// Turning and tilting, body parts as hold and target, entrances in mid-frame, glass, base light, false alarms.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, cpSync, symlinkSync, mkdtempSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lade, auftrag, natuerlich } from '../src/szene/format.js'
import { bahnen } from '../src/szene/fahrten.js'
import { winkelZu, gangBei } from '../src/engine/dynamik.js'
import { rutschen } from '../src/pruefung/masse.js'
import { pruefeLicht, satz, zurSonne, ZEITEN } from '../src/szene/sonne.js'
import { MASSE, vornHinten } from '../src/szene/formen.js'
import { oeffne, mitBuehne, pruefe, formenBild, formenListe, FORMEN, WURZEL } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-engine-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
let nr = 0
const tags = [{ text: 'a thing' }], RAD = Math.PI / 180
const nah = (a, b, s = 1e-6, wo = '') => assert.ok(Math.abs(a - b) <= s, wo + ' ' + a + ' instead of ' + b)
const szene = (objekte, mehr = {}) => ({ name: 'probe', sekunden: 2, groesse: [384, 256], objekte, kamera: { schluessel: [{ ort: [0, 1.5, 7], ziel: [0, 1, 0], mm: 28 }] }, ...mehr })
const ok = (roh) => { const r = lade(roh); assert.deepEqual(r.fehler, []); return r.szene }
const schlecht = (roh, muster) => assert.match(lade(roh).fehler.join('\n'), muster)
const auf = async (roh) => { const p = join(ordner, 's' + nr++ + '.json'); writeFileSync(p, JSON.stringify(roh)); return oeffne(p) }
const buehne = async (roh, tu, x) => mitBuehne(await auf(roh), (s) => s.evaluate(tu, x))
const befunde = async (roh) => { const o = await auf(roh); return (await mitBuehne(o, (s, bau) => pruefe(o, s, bau))).befunde }
const arten = async (roh) => (await befunde(roh)).map((b) => b.stufe + ':' + b.art + ':' + b.wo)
const person = (mehr = {}) => ({ form: 'person.woman', tags, ...mehr }), ding = (form, mehr = {}) => ({ form, tags, ...mehr })
/** Box of an object's mask in pixels: [width, height, area] */
const kasten = (roh, t, nummer = 1) => buehne(roh, ([t, nr]) => { const m = atob(window.regie.bild(t, ['masken']).masken); let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, n = 0; for (let i = 0; i < m.length; i++) if (m.charCodeAt(i) === nr) { const x = i % 384, y = Math.floor(i / 384); n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } return [x1 - x0 + 1, y1 - y0 + 1, n] }, [t, nummer])

// ---------- ID ----------
test('the id depends on every file the stage and format load, new ones too', () => {
  const k = join(ordner, 'kopie'), s = join(ordner, 'k.json'); writeFileSync(s, JSON.stringify(szene({ a: ding('prim.cube') })))
  for (const x of ['src', 'vendor', 'package.json']) cpSync(join(WURZEL, x), join(k, x), { recursive: true })
  symlinkSync(join(WURZEL, 'node_modules'), join(k, 'node_modules'))
  const kennung = () => execFileSync(process.execPath, ['--input-type=module', '-e', `import { oeffne } from ${JSON.stringify(join(k, 'src/engine/lauf.js'))}; console.log((await oeffne(${JSON.stringify(s)})).kennung)`], { encoding: 'utf8' }).trim()
  const alt = kennung(); assert.equal(kennung(), alt)
  const gesehen = new Set([alt])
  for (const f of ['engine/dynamik.js', 'szene/fahrten.js', 'szene/formen.js', 'szene/sonne.js', 'engine/buehne.js', 'szene/format.js', 'szene/effekte.js', 'szene/blockout.js', 'engine/kopf.js']) { appendFileSync(join(k, 'src', f), '\n// anders\n'); const n = kennung(); assert.ok(!gesehen.has(n), f); gesehen.add(n) }
  writeFileSync(join(k, 'src/neu.js'), 'export const x = 1\n'); appendFileSync(join(k, 'src/szene/sonne.js'), "import '../neu.js'\n")
  const mit = kennung(); appendFileSync(join(k, 'src/neu.js'), '// anders\n'); assert.notEqual(kennung(), mit, 'a new file counts by itself')
  const jetzt = kennung(); appendFileSync(join(k, 'src/film/brett.js'), '// anders\n'); assert.equal(kennung(), jetzt, 'what does not determine the frame does not count')
})

// ---------- Sliding ----------
test('sliding: running gives no false alarm, gliding does, flight and sitting do not count', async () => {
  const lauf = { ...szene({ a: person({ weg: [{ t: 0, ort: [-6, 0, -3], durch: true }, { t: 3, ort: [8, 0, -3], gang: 'run', durch: true }] }) }), sekunden: 3 }
  const o = await auf(lauf), b = await mitBuehne(o, (s, bau) => pruefe(o, s, bau))
  assert.ok(b.bewegung.a.rutschen_cm_s < 25, String(b.bewegung.a.rutschen_cm_s)); assert.ok(!b.befunde.some((x) => x.art === 'rutscht'))
  const n = 48, gleitet = Array.from({ length: n }, (_, i) => [i * 0.1, 0.05, 0]); assert.ok(rutschen(gleitet, gleitet, 24).mittel > 200)
  // foot stands for 6 frames, flies on for 6 frames: only the standing counts
  const lauft = Array.from({ length: n }, (_, i) => { const k = Math.floor(i / 12), u = Math.max(0, i % 12 - 5) / 7; return [k + u, 0.05 + 0.4 * Math.sin(Math.PI * u), 0] }); assert.ok(rutschen(lauft, lauft, 24).mittel < 25)
  const treppe = Array.from({ length: n }, (_, i) => [Math.floor(i / 12) * 0.3, Math.floor(i / 12) * 0.18, 0]); assert.equal(rutschen(treppe, treppe.map(([x, y]) => [x, y + 0.3, 0]), 24).median, 0, 'stairs')
  const sitzt = gleitet.map((p, i) => [p[0], i < 4 ? 0.95 : 0.45, 0]); assert.ok(rutschen(gleitet, gleitet, 24, gleitet.map(([x]) => [x, 0.95, 0])).mittel > 200); assert.equal(rutschen(gleitet.map((p, i) => i < 4 ? [0, 0.05, 0] : p), gleitet.map((p, i) => i < 4 ? [0, 0.05, 0] : p), 24, sitzt).mittel, 0)
})

// ---------- Body parts as camera target ----------
test('ziel "anna.kopf": the camera stays on the head, hand, foot, in moves too', async () => {
  const anna = person({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }] })
  const ab = (roh, teil) => buehne(roh, (teil) => [0.2, 1, 1.8].map((t) => {
    const [k] = window.regie.kameras([t]), p = window.regie.punkte('anna', t), q = teil === 'fuss' ? p.fussL.map((x, i) => (x + p.fussR[i]) / 2) : p[teil], d = q.map((x, i) => x - k.ort[i])
    return [Math.atan2(-d[0], -d[2]) - k.pan, Math.atan2(d[1], Math.hypot(d[0], d[2])) - k.tilt]
  }), teil)
  for (const [ziel, teil] of [['kopf', 'kopf'], ['gesicht', 'kopf'], ['handR', 'handR'], ['fuss', 'fuss']])
    for (const kamera of [{ schluessel: [{ ort: [0, 1.4, 3], ziel: 'anna.' + ziel, mm: 50 }] }, { fahrten: [{ art: 'begleiten', motiv: 'anna.' + ziel, groesse: 'gross' }] }])
      for (const [x, y] of await ab(szene({ anna }, { leben: 0, kamera }), teil)) assert.ok(Math.abs(x) < 0.08 && Math.abs(y) < 0.06, [ziel, Object.keys(kamera), x, y].join(' '))
})
test('target parts: unknown, missing and on things are explained', () => {
  const s = (ziel) => szene({ anna: person(), kiste: ding('prim.cube') }, { kamera: { schluessel: [{ ort: [0, 1, 3], ziel }] } })
  for (const ziel of ['anna.knie', 'kiste.kopf', 'niemand.kopf', 'anna.kopf.nase', 'anna.']) { schlecht(s(ziel), /name\.kopf/); schlecht({ ...s('anna'), kamera: { fahrten: [{ art: 'stand', motiv: ziel }] } }, /name\.kopf/) }
})
test('kopf-ab: a close framing without the head is an error; with head, aimed at the hand or far away is not', async () => {
  const s = (ziel, y = 1, z = 2.2, muss = true) => szene({ anna: person({ blick: 180, tags: [{ text: 'a woman', muss }] }) }, { kamera: { schluessel: [{ ort: [0, y + 0.1, z], ziel, mm: 50 }] } })
  const da = async (x) => (await arten(x)).filter((b) => /kopf-ab/.test(b))
  assert.deepEqual(await da(s([0, 1, 0])), ['fehler:kopf-ab:anna'])
  for (const gut of [s([0, 1.45, 0], 1.45), s('anna.kopf', 1.5), s('anna.handR'), s([0, 1, 0], 1, 9), s([0, 1, 0], 1, 2.2, false)]) assert.deepEqual(await da(gut), [])
})

// ---------- Turning, tipping, size ----------
test('a tipped bottle lies on the table, a package is flat', async () => {
  const [, h] = await kasten(szene({ f: ding('prop.bottle', { groesse: 4 }) }), 0), [b2, h2] = await kasten(szene({ f: ding('prop.bottle', { groesse: 4, rollen: 90 }) }), 0)
  assert.ok(b2 > 0.8 * h && h2 < 0.5 * h, [h, b2, h2].join(' '))
  const l = await befunde(szene({ tisch: ding('furniture.diningTable'), f: ding('prop.bottle', { auf: 'tisch', kippen: 90 }) }))
  assert.ok(!l.some((x) => /schwebt|versinkt|durchdringt/.test(x.art)), JSON.stringify(l))
  const [pb, ph] = await kasten(szene({ p: ding('prim.cube', { groesse: [2, 0.2, 0.4] }) }), 0); assert.ok(pb > 5 * ph, pb + ' ' + ph)
})
test('kippen and rollen along the path: signs, a somersault ends as it began, the lowest point stays on the floor', async () => {
  const roh = szene({ a: ding('vehicle.suv', { weg: [{ t: 0, ort: [-3, 0, -4], blick: -90 }, { t: 2, ort: [3, 0, -4], rollen: 360 }] }) }, { leben: 0 })
  for (const x of await befunde(roh)) assert.ok(!/versinkt|schwebt/.test(x.art), x.text)
  const [a, m, z] = [await kasten(roh, 0), await kasten(roh, 1), await kasten(roh, 2)]; nah(a[1], z[1], 4); assert.ok(m[2] > 500)
  const n = ok(szene({ s: ding('prim.cylinder', { weg: [{ t: 0 }, { t: 1, kippen: 30 }, { t: 2, groesse: [1, 2, 1] }] }) })).objekte.s
  assert.deepEqual(n.neige.W.at(-1).slice(0, 5), [30, 0, 1, 2, 1], 'missing values carry on')
  // blick 0 looks toward -z: kippen puts the top edge there, rollen to the right, so +x
  const oben = (mehr) => buehne(szene({ s: ding('prim.cube', { groesse: [0.2, 2, 0.2], ...mehr }), k: ding('prim.cube', { groesse: 0.1, an: 's', ort: [0, 2, 0] }) }, { leben: 0 }), () => { const l = window.regie.lage(0); return l.k.ort.map((x, i) => x - l.s.ort[i]) })
  const [vor, rechts] = [await oben({ kippen: 40 }), await oben({ rollen: 40 })]; assert.ok(vor[2] < -0.5, 'forward: ' + vor); assert.ok(rechts[0] > 0.5, 'to the right: ' + rechts)
})
test('turntable turns all the way round, drift is angled to the travel, people turn on the spot', async () => {
  const teller = ok(szene({ t: ding('prim.cylinder', { weg: [{ t: 0, blick: 0 }, { t: 2, blick: 360, verlauf: 'gleich' }] }) })).objekte.t, k = teller.kurse
  nah(k.at(-1)[1], 2 * Math.PI, 1e-6); nah(k[Math.round(k.length / 2) - 1][1], Math.PI, 0.15)
  const auto = await buehne(szene({ a: ding('vehicle.sedan', { weg: [{ t: 0, ort: [-6, 0, 0] }, { t: 1, ort: [0, 0, 0], blick: -140 }, { t: 2, ort: [6, 0, 0], blick: -90 }] }) }, { leben: 0 }), () => [0, 1, 2].map((t) => window.regie.lage(t).a.dreh / Math.PI * 180))
  nah(auto[0], -90, 5); nah(auto[1], -140, 5); nah(auto[2], -90, 5)
  assert.equal(winkelZu(170, -170), 190); assert.equal(winkelZu(0, 720), 720); assert.equal(winkelZu(0, 90), 90)
  const [w0, w1] = await buehne(szene({ f: person({ blick: 0, weg: [{ t: 0.4, ort: [0, 0, 0] }, { t: 1.5, blick: 90 }] }) }, { leben: 0 }), () => [0, 2].map((t) => window.regie.lage(t).f.dreh / Math.PI * 180)); nah(w0, 0, 1); nah(w1, 90, 1)
})
test('sliding door moves sideways without turning; the camera follows the travel, not the skid', () => {
  const s = ok(szene({ tuer: ding('furniture.door', { weg: [{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [1, 0, 0] }] }), a: ding('vehicle.sedan', { weg: [{ t: 0, ort: [-6, 0, 0] }, { t: 1, ort: [0, 0, 0], blick: 0 }, { t: 2, ort: [6, 0, 0] }] }) }))
  assert.ok(s.objekte.tuer.kurse.every((k) => Math.abs(k[1]) < 1e-9)); nah(Math.cos(bahnen(s)('a')(1).kurs + 90 * RAD), 1, 0.01)
})
test('wrong position and size input is explained', () => {
  for (const [mehr, muster] of [[{ groesse: [1, 1] }, /groesse/], [{ groesse: [1, 0, 1] }, /groesse/], [{ groesse: 'gross' }, /groesse/], [{ kippen: '90' }, /kippen/], [{ weg: [{ t: 0, rollen: null }] }, /rollen/], [{ schwarm: { art: 'gruppe', anzahl: 3 }, kippen: 3 }, /schwarm/], [{ an: 'b', weg: [{ t: 0, ort: [0, 0, 0] }, { t: 1 }] }, /leaves the carrier/]]) schlecht(szene({ a: ding('prim.cube', mehr), b: ding('prim.cube') }), muster)
})
test('sitting, standing up, sitting down: without "gang" whoever does not walk off stays seated', async () => {
  const roh = { ...szene({ f: person({ pose: 'sit', weg: [{ t: 0, ort: [0, 0, 0] }, { t: 1, blick: 60 }, { t: 2 }, { t: 4, ort: [2, 0, 0] }] }) }), sekunden: 4, leben: 0 }
  assert.deepEqual(ok(roh).objekte.f.marken.map((w) => w.gang), ['sit', 'sit', 'sit', 'walk'])
  const h = await buehne(roh, () => [0, 1, 2, 3].map((t) => window.regie.punkte('f', t).huefte[1])); assert.ok(h[0] < 0.65 && h[1] < 0.65 && h[2] > 0.72 && h[3] > 0.7, String(h))
  assert.equal(gangBei([{ t: 0, ort: [0, 0, 0], halten: 0, gang: 'walk' }, { t: 2, ort: [2, 0, 0], halten: 0, gang: 'sit' }], 2.1, true), 'sit')
})
test('natural motion only for real walkers, stage and format agree', async () => {
  const geht = [{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [2, 0, 0] }], roh = szene({ geht: person({ weg: geht }), dreht: person({ weg: [{ t: 0, blick: 0 }, { t: 1, blick: 90 }] }), sitzt: person({ pose: 'sit', weg: geht }), kippt: person({ weg: geht, rollen: 20 }), rollt: ding('prim.cube', { weg: geht }) })
  assert.deepEqual(Object.keys(await buehne(roh, () => window.regie.wege(30, 61))), ['geht']); assert.deepEqual(Object.entries(ok(roh).objekte).filter(([, o]) => natuerlich(o)).map(([id]) => id), ['geht'])
})

// ---------- On the body ----------
test('"an": "frau.handR": sits on the joint and moves along, same as an + teil', async () => {
  const geht = { weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }] }, teile = { handL: 'hand_l', handR: 'hand_r', kopf: 'kopf', ruecken: 'ruecken', rumpf: 'rumpf' }
  for (const [kurz, lang] of Object.entries(teile)) {
    const a = ok(szene({ frau: person(geht), t: ding('prop.mug', { an: 'frau.' + kurz }) })).objekte.t, b = ok(szene({ frau: person(geht), t: ding('prop.mug', { an: 'frau', teil: lang }) })).objekte.t; assert.deepEqual(a, b); assert.equal(a.teil, lang)
  }
  const roh = szene({ frau: person(geht), l: ding('prop.mug', { an: 'frau.handL', ort: [0, 0, 0] }), r: ding('prop.mug', { an: 'frau.handR', ort: [0, 0, 0] }), hut: ding('prop.hat', { an: 'frau.kopf' }), sack: ding('prop.backpack', { an: 'frau.ruecken' }) })
  for (const { p, l } of await buehne(roh, () => [0, 0.6, 1.1, 2].map((t) => ({ p: window.regie.punkte('frau', t), l: window.regie.lage(t) })))) {
    for (const [d, q] of [['l', 'handL'], ['r', 'handR']]) l[d].ort.forEach((x, i) => nah(x, p[q][i], 1e-6, d))
    const hut = l.hut.ort.map((x, i) => x - p.kopf[i]); assert.ok(Math.hypot(...hut) < 0.03, 'the brim sits at forehead height, not above it: ' + hut); assert.ok(l.sack.ort[0] < p.rumpf[0] - 0.1, 'backpack behind her')
  }
  for (const [an, muster] of [['frau.fuss', /teil/], ['kiste.handR', /person/], ['niemand.handR', /niemand/]]) schlecht(szene({ frau: person(), kiste: ding('prim.cube'), t: ding('prop.mug', { an }) }), muster)
  schlecht(szene({ frau: person(), t: ding('prop.mug', { an: 'frau.handR', teil: 'kopf' }) }), /leave out/)
})
test('whoever throws a thing away holds it until then', async () => {
  const p = await buehne(szene({ frau: person(), ball: ding('prop.ball', { groesse: 0.4, an: 'frau.handR', physik: { start: 1, stoss: [3, 3, 0] } }) }), () => [0.5, 0.95, 1.8].map((t) => { const l = window.regie.lage(t).ball.ort, h = window.regie.punkte('frau', t).handR; return Math.hypot(...l.map((x, i) => x - h[i])) }))
  assert.ok(p[0] < 0.25 && p[1] < 0.3 && p[2] > 1, String(p))
})

// ---------- There and gone ----------
test('von/bis: object and attached things are absent before and after in clay, depth and mask, texts only apply in between', async () => {
  const roh = szene({ m: person({ ort: [-1.5, 0, 0] }), k: ding('prim.cube', { von: 0.5, bis: 1.5, ort: [1, 0, 0] }), b: ding('prop.ball', { an: 'k', ort: [0, 1, 0] }) }, { leben: 0 })
  for (const [t, da] of [[0, false], [0.45, false], [0.55, true], [1.4, true], [1.6, false], [2, false]]) for (const nummer of [2, 3]) assert.equal((await kasten(roh, t, nummer))[2] > 0, da, t + ' ' + nummer)
  const [ohne, mit] = await buehne(roh, () => [0.4, 1].map((t) => window.regie.bild(t, ['tiefe']).tiefe)); assert.notEqual(ohne, mit)
  const g = ok(roh).objekte.k.tags[0]; assert.deepEqual([g.von, g.bis, g.ganz], [0.5, 1.5, true]); assert.equal(auftrag(ok(roh)).objekte[1].look, 'a thing')
  assert.ok(!(await arten(roh)).some((x) => /muss-tag|unsichtbar/.test(x)))
  schlecht(szene({ k: ding('prim.cube', { von: 1, bis: 0.5 }) }), /"bis" must come after "von"/); schlecht(szene({ k: ding('prim.cube', { von: 1, tags: [{ text: 'x', bis: 0.5 }] }) }), /not there/)
})

// ---------- Glass ----------
test('glass is not in depth and masks: people waiting behind the pane and drivers in the car are visible', async () => {
  const wer = person({ ort: [0, 0, -0.4], blick: 180 })
  const frei = (await kasten(szene({ x: ding('prim.cube', { ort: [30, 0, 0] }), wer }, { leben: 0 }), 0, 2))[2], glas = (await kasten(szene({ g: ding('prop.busShelter'), wer }, { leben: 0 }), 0, 2))[2]
  assert.ok(glas > 0.6 * frei, glas + ' of ' + frei)
  for (const form of ['sedan', 'suv', 'pickup', 'van']) { const n = (await kasten(szene({ g: ding('vehicle.' + form), wer: person({ an: 'g' }) }, { leben: 0, kamera: { schluessel: [{ ort: [-3.5, 1.8, -2], ziel: [0, 1.4, -0.5], mm: 28 }] } }), 0, 2))[2]; assert.ok(n > 400, form + ' ' + n) }
})

// ---------- False alarms ----------
test('standing on the floor of a set piece is no penetration, sticking in a crate is', async () => {
  const s = (form, mehr = {}) => szene({ ort: ding(form), a: person({ ort: [0, 0, 4] }), ...mehr })
  for (const form of ['env.parkingLot', 'env.hotelLobby', 'env.cityStreet', 'env.beach']) assert.deepEqual((await arten(s(form))).filter((x) => /durchdringt/.test(x)), [], form)
  assert.ok((await arten(s('env.parkingLot', { k: ding('prim.cube', { ort: [0, 0, 4] }) }))).includes('warnung:durchdringt:a + k'))
})
test('unsichtbar without "muss" is only a note', async () => {
  const s = (g) => szene({ a: person(), weit: ding('prop.mug', { ort: [0, 0, 40], tags: [g] }) })
  assert.ok((await arten(s({ text: 'a mug' }))).includes('hinweis:unsichtbar:weit')); assert.ok((await arten(s({ text: 'a mug', muss: true }))).includes('fehler:unsichtbar:weit'))
})

// ---------- Shapes ----------
test('formen: every shape has measured dimensions and shows where the front is, plus a labelled image', async () => {
  assert.ok(FORMEN.size > 200); for (const id of FORMEN) assert.ok(MASSE[id].slice(0, 3).every((x) => x >= 0) && MASSE[id][0] > 0, id)
  assert.match(formenListe('vehicle.sedan'), /^width.*\nvehicle\.sedan [\d.]+ × 1\.\d+ × 4\.\d+$/); assert.ok(vornHinten('furniture.fridge') && !vornHinten('furniture.chair')); assert.match(formenListe('fridge'), /fridge .* \*$/m)
  assert.equal(formenListe('gibtsnicht'), ''); assert.ok(formenListe().length < 6000)
  const b = await formenBild('table'); assert.ok(b.subarray(1, 4).toString() === 'PNG' && b.length > 5000)
  await assert.rejects(formenBild(''), /at most/); await assert.rejects(formenBild('gibtsnicht'), /No shape/)
})

// ---------- Base light ----------
test('licht: time of day and own values, wrong ones are explained', () => {
  for (const z of Object.keys(ZEITEN)) { const f = [], l = pruefeLicht(z, f); assert.deepEqual(f, []); assert.ok(satz(l, [0]).length > 10) }
  for (const [l, muster] of [['mitternacht', /licht\.zeit/], [{ hoehe: 200 }, /hoehe/], [{ farbe: 'rot' }, /farbe/], [{}, /empty/], [{ wetter: 1 }, /unknown/], [[], /licht/], [null, /licht/], [{ zeit: 'toString' }, /licht\.zeit/]]) schlecht(szene({ a: ding('prim.cube') }, { licht: l }), muster)
  zurSonne({ richtung: 90, hoehe: 0 }).forEach((x, i) => nah(x, [-1, 0, 0][i], 1e-9)); assert.equal(satz(null), '')
})
test('the light sentence names the side as seen by the camera and otherwise stays the same', () => {
  const l = pruefeLicht({ zeit: 'abend', richtung: 90 }, []) // sun at -x
  assert.match(satz(l, [0]), /golden hour, low warm orange sunlight from the left/); assert.match(satz(l, [Math.PI]), /from the right/)
  assert.match(satz(l, [Math.PI / 2]), /backlit/); assert.match(satz(l, [-Math.PI / 2]), /behind the camera/); assert.doesNotMatch(satz(l, [0, 2]), /from/)
  assert.match(satz(l, [Math.PI - 0.1, -Math.PI + 0.1]), /from the right/, 'across 180°')
})
test('licht shades the clay and is in the global text, depth and masks stay the same', async () => {
  const s = (licht) => szene({ k: ding('prim.cube') }, { ...(licht ? { licht } : {}), leben: 0 })
  const bilder = (l) => buehne(s(l), async () => { const b = window.regie.bild(0, ['clay', 'tiefe', 'masken']), im = new Image(); im.src = 'data:image/png;base64,' + b.clay; await im.decode(); const c = document.createElement('canvas'); c.width = 384; c.height = 256; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const q = (x) => { const p = g.getImageData(x, 178, 70, 30).data, s = [0, 0, 0]; p.forEach((v, i) => { if (i % 4 < 3) s[i % 4] += v / p.length * 4 }); return s }; return { b, boden: [q(75), q(239)], alles: g.getImageData(0, 0, 384, 256).data.reduce((a, x) => a + x, 0) } })
  const [ohne, nacht, links, rechts] = [await bilder(), await bilder('nacht'), await bilder({ richtung: 90, hoehe: 25, farbe: '#ff4040' }), await bilder({ richtung: -90, hoehe: 25, farbe: '#ff4040' })]
  assert.ok(nacht.alles < 0.85 * ohne.alles, nacht.alles / ohne.alles); assert.equal(ohne.b.tiefe, nacht.b.tiefe); assert.equal(ohne.b.masken, links.b.masken)
  assert.ok(links.boden[1][0] < links.boden[0][0] - 4, 'shadow right ' + links.boden); assert.ok(rechts.boden[0][0] < rechts.boden[1][0] - 4, 'shadow left ' + rechts.boden); assert.ok(links.boden[0][0] > links.boden[0][2] + 8, 'reddish')
  assert.match(auftrag(ok(s('abend')), {}, [0]).global, /golden hour/); assert.ok(!/light/.test(auftrag(ok(s()), {}, [0]).global))
})
test('courier film: the old man walks up to the bus door, but not visibly through the wall', async () => {
  const { oeffneFilm } = await import('../src/film/film.js'), f = await oeffneFilm(join(WURZEL, 'szenen/film-kurier.json'), { wurzel: ordner }), { lauf, uhr } = f.einstellungen.find((e) => e.id === 's4'), bild = 1 / 24, zahl = Math.round((uhr.bis - uhr.von) / bild)
  const r = await mitBuehne(lauf, (s) => s.evaluate((ts) => ts.map((t) => { const l = window.regie.lage(t); return l.bus.ort[0] - l.alter.ort[0] }), Array.from({ length: zahl }, (_, i) => i * bild)))
  assert.ok(Math.min(...r) > MASSE['vehicle.bus'][1] / 2 + 0.1, 'distance to the middle of the bus ' + Math.min(...r).toFixed(2) + ', half width ' + MASSE['vehicle.bus'][1] / 2)
})