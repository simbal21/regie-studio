// The stage in the headless browser: rendering, masks and the findings of the check.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { oeffne, rendere, mitBuehne, pruefe, SzenenFehler } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
const kamera = (ort = [0, 1.5, 6], ziel = [0, 1, 0], mm = 28) => ({ schluessel: [{ ort, ziel, mm }] })
const tag = (text = 'a thing', mehr = {}) => [{ text, ...mehr }]
const szene = (objekte, mehr = {}) => ({ name: 'probe', sekunden: 1, groesse: [384, 256], objekte, kamera: kamera(), absicht_leer: true, ...mehr })
let nr = 0
async function lauf(s) { const p = join(ordner, `s${nr++}.json`); writeFileSync(p, JSON.stringify(s)); const o = await oeffne(p); return (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde.map((b) => b.art + ':' + b.wo) }

test('two runs are identical frame by frame', async () => {
  const p = join(ordner, 'gleich.json'); writeFileSync(p, JSON.stringify(szene({ mann: { form: 'person.man', weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 1, ort: [0, 0, 0] }], tags: tag() } })))
  const a = await rendere(await oeffne(p), join(ordner, 'a')), b = await rendere(await oeffne(p), join(ordner, 'b'))
  assert.equal(a.bildsumme, b.bildsumme)
  assert.equal(gunzipSync(readFileSync(join(ordner, 'a', 'masken.u8.gz'))).length, 384 * 256 * 25)
})
test('occlusion: the front object wins in the mask', async () => {
  const p = join(ordner, 'v.json'); writeFileSync(p, JSON.stringify(szene({ hinten: { form: 'prim.cube', ort: [0, 0, -2], groesse: 2, tags: tag() }, vorne: { form: 'prim.cube', ort: [0, 0, 1], tags: tag() } }, { sekunden: 0.4 })))
  await rendere(await oeffne(p), join(ordner, 'v'))
  const m = gunzipSync(readFileSync(join(ordner, 'v', 'masken.u8.gz'))).subarray(0, 384 * 256), werte = new Set(m)
  assert.deepEqual([...werte].sort(), [0, 1, 2])
  assert.equal(m[384 * 170 + 192], 2)
})
test('findings: a clean scene is silent', async () => assert.deepEqual(await lauf(szene({ kiste: { form: 'prop.crate', weg: [{ t: 0, ort: [-1.5, 0, 2], durch: true }, { t: 1, ort: [0.5, 0, 2], durch: true }], tags: tag() } })), []))
test('findings: invisible', async () => assert.ok((await lauf(szene({ kiste: { form: 'prop.crate', ort: [0, 0, 30], tags: tag() } }))).includes('unsichtbar:kiste')))
test('findings: floating', async () => assert.ok((await lauf(szene({ kiste: { form: 'prop.crate', ort: [0, 0.8, 0], tags: tag() } }))).includes('schwebt:kiste')))
test('findings: sunk', async () => assert.ok((await lauf(szene({ kiste: { form: 'prop.crate', ort: [0, -0.3, 0], tags: tag() } }))).includes('versinkt:kiste')))
test('findings: penetrates, but not when allowed', async () => {
  const o = { a: { form: 'prim.cube', tags: tag() }, b: { form: 'prim.cube', ort: [0.4, 0, 0], tags: tag() } }
  assert.ok((await lauf(szene(o))).includes('durchdringt:a + b'))
  o.b.erlaubt_kontakt = ['a']
  assert.ok(!(await lauf(szene(o))).includes('durchdringt:a + b'))
})
test('findings: the person of the pov camera including hat is invisible, without that being an error', async () => {
  const s = (mehr = {}) => szene({
    mann: { form: 'person.man', weg: [{ t: 0, ort: [0, 0, 3] }, { t: 3, ort: [0, 0, 1] }], tags: tag(), ...mehr },
    hut: { form: 'prop.hat', an: 'mann', teil: 'kopf', ort: [0, 0.1, 0], tags: tag() }, frau: { form: 'person.woman', ort: [0, 0, -2], blick: 180, tags: tag() }
  }, { sekunden: 3, leben: 1, kamera: { fahrten: [{ art: 'pov', motiv: 'mann', nach: 'frau' }] } })
  const eigene = (l) => l.filter((b) => /^(unsichtbar|kamera-steckt):(mann|hut)/.test(b))
  assert.deepEqual(eigene(await lauf(s())), [])
  assert.deepEqual(eigene(await lauf(s({ tags: tag('a man', { muss: true }) }))), ['unsichtbar:mann']) // "muss" requires it in the frame
  // only as long as the camera sits inside it: after that it counts again
  const danach = s(); danach.kamera.fahrten = [{ art: 'pov', motiv: 'mann', nach: 'frau', dauer: 1 }, { art: 'stand', motiv: 'frau', groesse: 'nah' }]
  delete danach.objekte.hut
  danach.objekte.kiste = { form: 'prim.cube', groesse: 3, ort: [0, 0, 3], tags: tag() }
  assert.ok((await lauf(danach)).includes('kamera-steckt:kiste'))
})
test('findings: camera in the wall of a place is named for "unsichtbar"', async () => {
  const p = join(ordner, 'wand.json'); writeFileSync(p, JSON.stringify(szene({ gasse: { form: 'env.alley', tags: tag() }, kiste: { form: 'prop.crate', tags: tag() } }, { sekunden: 0.4, kamera: kamera([-2.5, 1, 0], [0, 0.5, 0]) })))
  const o = await oeffne(p), b = (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde.find((x) => x.art === 'unsichtbar' && x.wo === 'kiste')
  assert.match(b.text, /camera is inside "gasse"/)
})
test('findings: camera inside the object', async () => assert.ok((await lauf(szene({ a: { form: 'prim.cube', groesse: 3, ort: [0, 0, 6], tags: tag() } }))).includes('kamera-steckt:a')))
test('findings: muss tag occluded', async () => assert.ok((await lauf(szene({ wand: { form: 'prim.cube', groesse: 3, ort: [0, 0, 1.5], tags: tag() }, mann: { form: 'person.man', ort: [0, 0, -3], tags: tag('a man', { muss: true }) } }))).some((b) => /^(muss-tag|unsichtbar):mann/.test(b))))
test('auf: the height comes from the table, beside it is a clear error', async () => {
  const o = (x) => szene({ tisch: { form: 'furniture.diningTable', tags: tag() }, tasse: { form: 'prop.mug', auf: 'tisch', ort: [x, 0, 0], tags: tag() } })
  assert.deepEqual((await lauf(o(0))).filter((b) => /schwebt|versinkt|durchdringt/.test(b)), [])
  await assert.rejects(lauf(o(9)), (e) => e instanceof SzenenFehler && /no "tisch" underneath/.test(e.message))
})
test('files outside the project are blocked', async () => {
  for (const f of ['../../../../../../etc/hosts', '/etc/hosts', 'fehlt.json']) await assert.rejects(lauf(szene({ a: { form: 'skelett', bewegung: f, tags: tag() } })), SzenenFehler)
})
test('broken motion file', async () => {
  writeFileSync(join(ordner, 'b.json'), JSON.stringify({ fps: 24, namen: ['Hips', 'Head'], eltern: [-1, 0], positionen: [[[0, 1, 0]]] }))
  await assert.rejects(lauf(szene({ a: { form: 'skelett', bewegung: 'b.json', tags: tag() } })), /incomplete/)
})

const roh = async (s, tu) => { const p = join(ordner, `s${nr++}.json`); writeFileSync(p, JSON.stringify(s)); const o = await oeffne(p); return mitBuehne(o, tu) }
const weg = (...p) => p.map(([t, x, z, mehr]) => ({ t, ort: [x, 0, z], ...mehr }))

test('frame 0 already looks in running direction', async () => {
  const w = await roh(szene({ mann: { form: 'person.man', weg: weg([0, -1, 0], [1, 1, 0]), tags: tag() } }), (s) => s.evaluate(() => window.regie.wege(30, 31)))
  const k = w.mann.lage.map((l) => l[3])
  assert.ok(k.every((x) => Math.abs(x - k[0]) < 1e-6), 'no jump')
  assert.ok(Math.abs(k[0] + Math.PI / 2) < 1e-6)
})
test('corner in the path: rotation spreads out, no jump', async () => {
  const w = await roh(szene({ mann: { form: 'person.man', weg: weg([0, 0, 0], [0.5, 1, 0], [1, 1, 1]), tags: tag() } }), (s) => s.evaluate(() => window.regie.wege(30, 31)))
  const k = w.mann.lage.map((l) => l[3])
  assert.ok(Math.max(...k.slice(1).map((x, i) => Math.abs(Math.atan2(Math.sin(x - k[i]), Math.cos(x - k[i]))))) < 0.6)
})
test('skeleton: the camera follows the figure', async () => {
  const p = Array.from({ length: 25 }, (_, i) => [[i * 0.1, 0.95, 0], [i * 0.1, 1.55, 0], [i * 0.1 - 0.1, 0.05, 0], [i * 0.1 + 0.1, 0.05, 0]])
  writeFileSync(join(ordner, 'gut.json'), JSON.stringify({ fps: 24, namen: ['Hips', 'Head', 'LeftFoot', 'RightFoot'], eltern: [-1, 0, 0, 0], positionen: p }))
  const m = await roh({ ...szene({ a: { form: 'skelett', bewegung: 'gut.json', tags: tag() } }), kamera: { folgt: 'a', schluessel: [{ ort: [1, 1.5, 6], mm: 24 }] } }, (s) => s.evaluate(() => [0, 0.5, 1].map((t) => window.regie.messe(t).objekte.a.imBild)))
  assert.ok(m.every((x) => x > 0.9), String(m))
})
test('a short muss window is measured in long scenes too', async () => {
  const s = szene({ kiste: { form: 'prop.crate', weg: weg([0, 0, 0], [2, 0, 0], [2.2, 30, 0], [4.2, 30, 0], [4.4, 0, 0]), tags: tag('a crate', { muss: true, von: 3, bis: 3.4 }) } }, { sekunden: 20 })
  assert.ok((await lauf(s)).includes('muss-tag:kiste'))
})
test('no false alarm: moving prop, sound source outside, floating basic shape', async () => {
  const b = await lauf(szene({ kiste: { form: 'prop.crate', weg: weg([0, 0, 0], [1, 0.5, 0]), tags: tag() }, radio: { form: 'prop.crate', ort: [0, 0, 30], tags: [{ art: 'ton', text: 'soft jazz' }] }, haus: { form: 'prop.busShelter', ort: [3, 0, -4], tags: tag() } }))
  assert.deepEqual(b.filter((x) => /tempo|unsichtbar|schwebt/.test(x)), [])
})
test('floats despite attached child, sinks despite an', async () => {
  const b = await lauf(szene({ a: { form: 'prop.crate', ort: [0, 0.8, 0], tags: tag() }, b: { form: 'prim.cube', groesse: 0.2, an: 'a', ort: [0, -1.2, 0], tags: tag() } }))
  assert.ok(b.includes('schwebt:a') && b.includes('versinkt:b'), String(b))
})
test('on an attached table and a long an chain', async () => {
  const o = { tisch: { form: 'furniture.diningTable', an: 'basis', ort: [1, 0, 0], tags: tag() }, basis: { form: 'prim.cube', groesse: 0.1, ort: [1, 0, 0], tags: tag() }, tasse: { form: 'prop.mug', auf: 'tisch', ort: [2, 0, 0], tags: tag() } }
  assert.deepEqual((await lauf(szene(o))).filter((b) => /tasse/.test(b) && /schwebt|durchdringt/.test(b)), [])
  const k = {}; for (let i = 7; i >= 1; i--) k['k' + i] = { form: 'prim.cube', groesse: 0.1, ort: [i === 1 ? 0 : 0.3, 0, 0], ...(i > 1 ? { an: 'k' + (i - 1) } : {}), tags: tag() }
  const p = await roh(szene(k), (s) => s.evaluate(() => window.regie.messe(0).objekte))
  assert.ok(p.k7.bild > 0 && Object.values(p).every((x) => x.frei > 0.9), 'side by side, not on top of each other')
})
test('rendering again does not delete finished videos', async () => {
  const p = join(ordner, 'v.json'), z = join(ordner, 'v'); writeFileSync(join(z, 'video-C.mp4'), 'x')
  await rendere(await oeffne(p), z)
  assert.equal(readFileSync(join(z, 'video-C.mp4'), 'utf8'), 'x')
})
test('attached things stay on the carrier in the curve', async () => {
  const s = szene({ a: { form: 'prim.cube', weg: weg([0, 0, 0], [0.5, 2, 0], [1, 2, 2]), tags: tag() }, b: { form: 'prim.cube', groesse: 0.2, an: 'a', ort: [0, 1, 1], tags: tag() } })
  const w = await roh(s, (p) => p.evaluate(() => [0, 0.4, 0.5, 0.6, 1].map((t) => window.regie.lage(t))))
  for (const { a, b } of w) {
    const dx = b.ort[0] - a.ort[0], dz = b.ort[2] - a.ort[2]
    assert.ok(Math.abs(dx * Math.cos(a.dreh) - dz * Math.sin(a.dreh)) < 1e-6 && Math.abs(dx * Math.sin(a.dreh) + dz * Math.cos(a.dreh) - 1) < 1e-6)
  }
})
test('blick applies while the figure stands before the path', async () => {
  const w = await roh(szene({ m: { form: 'person.man', blick: 180, weg: weg([0, 0, 0, { halten: 1 }], [2, 2, 0]), tags: tag() } }, { sekunden: 2 }), (s) => s.evaluate(() => window.regie.wege(30, 61)))
  assert.ok(Math.abs(Math.cos(w.m.lage[0][3]) + 1) < 1e-6)
})
test('auf across a chain of auf and an', async () => {
  const o = { tasse: { form: 'prop.mug', auf: 'teller', tags: tag() }, teller: { form: 'prop.plate', an: 'tablett', ort: [0, 0.06, 0], tags: tag() }, tablett: { form: 'prim.cube', groesse: 0.05, auf: 'tisch', tags: tag() }, tisch: { form: 'furniture.diningTable', tags: tag() } }
  const w = await roh(szene(o), (s) => s.evaluate(() => window.regie.lage(0)))
  assert.ok(w.tasse.ort[1] >= w.teller.ort[1] && w.teller.ort[1] > w.tablett.ort[1] && w.tablett.ort[1] > 0.6, JSON.stringify(w))
})
test('the camera aims at attached things where they are seen', async () => {
  const s = szene({ a: { form: 'prim.cube', weg: weg([0, 0, 0], [0.5, 2, 0], [1, 2, 2]), tags: tag() }, b: { form: 'prim.cube', groesse: 0.2, an: 'a', ort: [0, 0, 4], tags: tag() } }, { kamera: { staerke: 0, schluessel: [{ ort: [2, 3, 9], ziel: 'b', mm: 85 }] } })
  for (const { b, k } of await roh(s, (p) => p.evaluate(() => [0, 0.45, 0.5, 0.55, 1].map((t) => ({ b: window.regie.lage(t).b.ort, k: window.regie.kameras([t])[0] }))))) assert.ok(Math.abs(Math.sin(k.pan - Math.atan2(k.ort[0] - b[0], k.ort[2] - b[2]))) < 1e-3)
  await assert.rejects(lauf({ ...s, kamera: { folgt: 'b', schluessel: [{ ort: [2, 3, 9], mm: 35 }] } }), /use the carrier/)
})
test('attached things stay calm when a skeleton only sways on the spot', async () => {
  const positionen = Array.from({ length: 25 }, (_, i) => { const w = i / 12 * Math.PI * 2, x = 0.03 * Math.sin(w), z = 0.03 * (1 - Math.cos(w)); return [[x, 1, z], [x, 1.7, z]] })
  writeFileSync(join(ordner, 'schwank.json'), JSON.stringify({ fps: 24, namen: ['Hips', 'Head'], eltern: [-1, 0], positionen }))
  const w = await roh(szene({ m: { form: 'skelett', bewegung: 'schwank.json', tags: tag() }, c: { form: 'prim.cube', groesse: 0.1, an: 'm', ort: [0, 1, 1], tags: tag() } }), (p) => p.evaluate(() => [0, 0.25, 0.5, 0.75, 1].map((t) => window.regie.lage(t).c.ort)))
  for (const [x, , z] of w) assert.ok(Math.abs(x) < 0.1 && Math.abs(z - 1) < 0.1, JSON.stringify(w))
})

const W = 384, H = 256, mal = async (s, wahl) => { const p = join(ordner, `e${nr++}.json`), z = p.replace('.json', ''); writeFileSync(p, JSON.stringify(s)); const b = await rendere(await oeffne(p), z, wahl); return { b, z, a: JSON.parse(readFileSync(join(z, 'auftrag.json'))) } }
const roh8 = (z, name) => gunzipSync(readFileSync(join(z, name)))
const video = (z, name, format) => execFileSync('ffmpeg', ['-v', 'error', '-i', join(z, name), '-f', 'rawvideo', '-pix_fmt', format, '-'], { maxBuffer: 1 << 28 })
const kiste = () => ({ kiste: { form: 'prim.cube', ort: [0, 0, 1], tags: tag() } })
const px = (x, y, i = 0) => i * W * H + y * W + x
const wand = (mehr = {}) => ({ art: 'fest', text: 'dust', form: 'kugel', ort: [0, 1, -2], radius: [2, 2], start: 0.2, halten: 0.4, abklingen: 0.4, ...mehr })

test('shell and light do not change clay, depth and masks by a bit', async () => {
  const mit = await mal(szene(kiste(), { effekte: { rauch: wand({ art: 'huelle' }), blitz: { art: 'licht', ort: [0, 3, 2], radius: [0.1, 8], start: 0.2, halten: 0.3, staerke: 5 } } })), ohne = await mal(szene(kiste()))
  for (const d of ['clay.mp4', 'tiefe.mp4', 'masken.u8.gz']) assert.ok(readFileSync(join(mit.z, d)).equals(readFileSync(join(ohne.z, d))), d)
  assert.ok(!existsSync(join(ohne.z, 'effekte.u8.gz')) && !existsSync(join(ohne.z, 'licht.mkv')) && !ohne.a.licht && !ohne.a.effektmasken)
  assert.equal(mit.a.effektmasken, 'effekte.u8.gz'); assert.deepEqual(mit.a.licht, { datei: 'licht.mkv', max: 5, gamma: 2.2 })
})
test('solid: own number, depth and bit field go together, while fading only the bit field remains', async () => {
  const { z } = await mal(szene(kiste(), { effekte: { rauch: wand({ art: 'huelle', start: 0, halten: 1, abklingen: 0, ort: [0, 1, -8] }), welle: wand({ abklingen: 0.3 }) } })), ohne = await mal(szene(kiste()))
  const m = roh8(z, 'masken.u8.gz'), b = roh8(z, 'effekte.u8.gz'), t = video(z, 'tiefe.mp4', 'gray'), t0 = video(ohne.z, 'tiefe.mp4', 'gray')
  const wo = px(W / 2, 60), vorn = px(W / 2, 150)
  assert.equal(b.length, W * H * 25)
  assert.deepEqual([0, 10, 18, 24].map((i) => m[wo + i * W * H]), [0, 2, 0, 0], 'in the mask only during rise and hold')
  assert.deepEqual([0, 10, 18, 24].map((i) => b[wo + i * W * H] & 2), [0, 2, 2, 0])
  assert.ok(t[wo + 10 * W * H] > t0[wo + 10 * W * H] + 5 && Math.abs(t[wo + 18 * W * H] - t0[wo + 18 * W * H]) <= 1)
  assert.ok([0, 10, 18].every((i) => m[vorn + i * W * H] === 1 && b[vorn + i * W * H] === 0), 'the crate in front stays free')
  assert.equal(b[wo + 10 * W * H] & 1, 0, 'the shell behind the solid effect is occluded'); assert.equal(b[wo] & 1, 1)
  for (let i = 0; i < m.length; i++) if (m[i] === 2) assert.equal(b[i] & 2, 2)
})
test('fahrplan: without a late solid effect there is no second version, every effect except light has its own depth', async () => {
  const { z, a } = await mal(szene(kiste(), { sekunden: 0.4, groesse: [192, 128], effekte: { rauch: wand({ art: 'huelle' }), glut: wand({ stufe: 'umwelt', ort: [2, 1, -2] }), regen: { art: 'huelle', text: 'rain', form: 'bild', start: 0, halten: 1 }, blitz: { art: 'licht', text: 'a flash', ort: [0, 3, 2], radius: [0.1, 8], start: 0.2, halten: 0.3 } } }))
  assert.deepEqual(readdirSync(z).filter((n) => n.includes('-ohne')), []); assert.equal(a.ohne, undefined); assert.equal(a.fahrplan, 1)
  assert.deepEqual(a.effekte.map((e) => e.tiefe), ['effekt-rauch.mkv', 'effekt-glut.mkv', 'effekt-regen.mkv', undefined]); assert.deepEqual(readdirSync(z).filter((n) => n.startsWith('effekt-')).length, 3)
})
test('fahrplan: the version without late effects equals the scene before the effect and the scene without it afterwards, its depth stands alone', async () => {
  const klein = { sekunden: 0.7, groesse: [192, 128] }, w = 192, h = 128, n = 17, um = (i) => [i * w * h, (i + 1) * w * h], ref = await mal(szene(kiste(), klein), { farbvideo: true }), glut = wand({ art: 'huelle', stufe: 'umwelt', start: 0, halten: 1, abklingen: 0, ort: [0, 1, -8] })
  const { z, a, b } = await mal(szene(kiste(), { ...klein, effekte: { glut, welle: wand({ stufe: 'effekte', start: 0.2, halten: 0.2, abklingen: 0.1 }), dunst: { art: 'huelle', stufe: 'effekte', text: 'haze', form: 'schicht', tiefe: [5.8, 30], start: 0.2, halten: 0.2 } } }), { farbvideo: true }) // wave solid in frames 5 to 9, decays until 11
  assert.deepEqual(a.ohne, { tiefe: 'tiefe-ohne.mp4', masken: 'masken-ohne.u8.gz', rohfarbe: 'rohfarbe-ohne.mp4' }); assert.ok(a.tiefe_m[0] < a.tiefe_m[1]); assert.match(b.fahrplan.join('\n'), /without welle, dunst\n.*STAGE effekte/)
  const [m, mo, mr] = [roh8(z, 'masken.u8.gz'), roh8(z, 'masken-ohne.u8.gz'), roh8(ref.z, 'masken.u8.gz')], [t, to, tr] = [[z, 'tiefe.mp4'], [z, 'tiefe-ohne.mp4'], [ref.z, 'tiefe.mp4']].map((x) => video(...x, 'gray')), [f, fo, fr] = [[z, 'rohfarbe.mp4'], [z, 'rohfarbe-ohne.mp4'], [ref.z, 'rohfarbe.mp4']].map((x) => video(...x, 'gray'))
  const ab = (x, y, i) => { const p = x.subarray(...um(i)), q = y.subarray(...um(i)); return p.reduce((s, v, k) => s + Math.abs(v - q[k]), 0) / p.length } // mean difference in one frame, the packing rounds differently depending on the environment
  for (let i = 0; i < n; i++) {
    const fest = i >= 5 && i <= 9; assert.equal(m.subarray(...um(i)).equals(mo.subarray(...um(i))), !fest, 'masks, frame ' + i); assert.ok(mo.subarray(...um(i)).equals(mr.subarray(...um(i))), 'masks without, frame ' + i)
    for (const [name, x, o, r] of [['depth', t, to, tr], ['colour', f, fo, fr]]) { assert.ok(fest ? ab(x, o, i) > 2 : ab(x, o, i) < 0.6, `${name} ${i}: ${ab(x, o, i)}`); assert.ok(o.subarray(...um(i)).equals(r.subarray(...um(i))), `${name} without, frame ${i}`) }
  }
  const eigen = (id) => { const d = video(z, `effekt-${id}.mkv`, 'gray16le'); return new Uint16Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length)) }, je = w * h / 2, halb = je / 2, welle = eigen('welle'), dunst = eigen('dunst') // half size, front above back
  assert.equal(welle.length, n * je)
  for (let i = 0; i < n; i++) {
    const v = welle.subarray(i * je, i * je + halb), hi = welle.subarray(i * je + halb, (i + 1) * je), da = v.reduce((s, x) => s + (x > 0), 0), an = i >= 5 && i <= 11
    assert.ok(an ? da > 400 : da === 0 && hi.every((x) => x === 0), `frame ${i}: ${da} points`); assert.ok(v.every((x, k) => x > 0 === hi[k] > 0 && x >= hi[k]), 'front before back, frame ' + i)
    if (an) assert.ok(v.some((x, k) => x > hi[k] + 1000), 'it is thick, frame ' + i)
  }
  let zahl = 0, daneben = 0; for (let k = 0; k < halb; k++) { const x = 2 * (k % (w / 2)), y = 2 * Math.floor(k / (w / 2)), j = um(7)[0] + y * w + x; if ([j, j + 1, j + w, j + w + 1].every((q) => m[q] === 2)) { zahl++; if (!welle[7 * je + k]) daneben++ } }
  assert.ok(zahl > 300 && daneben < 0.01 * zahl, `same way round as the mask: ${daneben} of ${zahl} off`)
  const punkt = (x, y, i) => i * je + (y >> 1) * w / 2 + (x >> 1), kisteDa = [w / 2, 75], frei = [w / 2, 30]
  assert.equal(m[um(7)[0] + kisteDa[1] * w + kisteDa[0]], 1); assert.ok(welle[punkt(...kisteDa, 7)] > 0, 'behind the crate too'); assert.ok(dunst[punkt(...frei, 7)] > dunst[punkt(...frei, 7) + halb] && dunst[punkt(...frei, 7) + halb] > 0 && dunst[punkt(...frei, 3)] === 0)
  assert.equal(new Set(dunst.subarray(7 * je, 7 * je + halb)).size, 1, 'a layer starts equally far away everywhere')
  const bit = roh8(z, 'effekte.u8.gz'), wo = ([x, y], i) => bit[um(i)[0] + y * w + x]
  assert.deepEqual([wo(kisteDa, 7), wo(frei, 7) & 2, wo(frei, 7) & 1, wo(frei, 3), wo(kisteDa, 3)], [0, 2, 1, 1, 0], 'what the base paints also applies behind the wave')
})
test('camera in the effect: a shell applies everywhere, solid fills the frame', async () => {
  const { z } = await mal(szene(kiste(), { sekunden: 0.4, effekte: { a: wand({ art: 'huelle', start: 0, ort: [0, 1.5, 6] }), b: wand({ start: 0, ort: [0, 1.5, 6] }) } }))
  assert.ok(roh8(z, 'effekte.u8.gz').every((x) => x === 3)); assert.ok(roh8(z, 'masken.u8.gz').every((x) => x === 2))
  assert.ok(video(z, 'tiefe.mp4', 'gray').every((x) => x > 245))
})
test('camera close beside a thin beam is not inside it', async () => {
  const mann = { mann: { form: 'person.man', tags: tag('a man', { muss: true }) } }, strahl = (art) => ({ s: wand({ art, form: 'strahl', start: 0, halten: 0.4, abklingen: 0, ort: [0.14, 0, 6], radius: [0.05, 0.05], laenge: 3 }) })
  const fest = await mal(szene(mann, { sekunden: 0.4, effekte: strahl('fest') })), huelle = await mal(szene(mann, { sekunden: 0.4, effekte: strahl('huelle') }))
  assert.deepEqual(fest.b.befunde.filter((x) => x.stufe === 'fehler' && x.wo === 'mann'), [])
  assert.ok(roh8(fest.z, 'masken.u8.gz').includes(1)); assert.ok(!roh8(huelle.z, 'effekte.u8.gz').every((x) => x))
})
test('camera in the solid effect: all pixels, also at 8 mm and portrait', async () => {
  for (const [mm, groesse] of [[8, [384, 256]], [8, [256, 512]], [14, [512, 256]], [300, [384, 256]]]) {
    const { z } = await mal({ ...szene(kiste(), { sekunden: 0.4, groesse, effekte: { b: wand({ start: 0, ort: [0, 1.5, 6] }) } }), kamera: { staerke: 0, schluessel: [{ ort: [0, 1.5, 6], ziel: [0, 1, 0], mm }] } })
    const m = roh8(z, 'masken.u8.gz'); assert.equal(m.reduce((s, x) => s + (x !== 2), 0), 0, `${mm} mm ${groesse}`)
  }
})
test('the finding names the effect the camera is inside', async () => {
  const s = (mehr, muss) => szene({ kiste: { form: 'prim.cube', ort: [0, 0, 1], tags: tag('a box', { muss }) } }, { effekte: { welle: wand({ start: 0, halten: 1, abklingen: 0, ...mehr }) } })
  const roh = s({ ort: [0, 1.5, 6] }, false), p = join(ordner, 'steckt.json'); writeFileSync(p, JSON.stringify(roh))
  const o = await oeffne(p), b = (await mitBuehne(o, (seite, bau) => pruefe(o, seite, bau))).befunde
  assert.ok(b.some((x) => x.art === 'kamera-im-effekt' && x.wo === 'effekte.welle'), JSON.stringify(b)); assert.match(b.find((x) => x.art === 'unsichtbar').text, /"welle" covers/)
  assert.ok(!(await lauf(s({}, true))).includes('kamera-im-effekt:effekte.welle'))
})
test('cloudy: outline irregular and moving, glatt turns it off', async () => {
  const rand = async (glatt) => { // distance of the mask from the circle, over all edge points
    const { z, b } = await mal({ ...szene(kiste(), { sekunden: 0.7, effekte: { w: wand({ glatt, start: 0, halten: 1, ort: [0, 3, -4], radius: [2, 2] }) } }), kamera: { staerke: 0, schluessel: [{ ort: [0, 3, 6], ziel: [0, 3, -4], mm: 35 }] } })
    const m = roh8(z, 'masken.u8.gz'), breite = (i) => Array.from({ length: H }, (_, y) => m.subarray(px(0, y, i), px(0, y, i) + W).reduce((s, x) => s + (x === 2), 0))
    const zeile = breite(0), hoch = zeile.filter(Boolean).length, voll = Math.max(...zeile)
    let ab = 0; zeile.forEach((n, y) => { if (n) ab = Math.max(ab, Math.abs(n - voll * Math.sqrt(Math.max(0, 1 - ((y - H / 2 + 0.5) / (hoch / 2)) ** 2))) / voll) })
    return { ab, bewegt: breite(16).some((n, y) => Math.abs(n - zeile[y]) > 2), summe: b.bildsumme }
  }
  const rau = await rand(undefined), noch = await rand(undefined), glatt = await rand(true)
  assert.ok(rau.ab > glatt.ab * 1.5 && rau.bewegt && !glatt.bewegt, JSON.stringify({ rau, glatt })); assert.equal(rau.summe, noch.summe)
})
test('runners do not float, a path set too high does', async () => {
  const b = (y) => lauf(szene({ mann: { form: 'person.man', weg: [{ t: 0, ort: [-2, y, 0] }, { t: 1, ort: [2.5, y, 0], gang: 'run' }], tags: tag() } }))
  assert.ok(!(await b(0)).includes('schwebt:mann')); assert.ok((await b(0.4)).includes('schwebt:mann'))
})
test('simultaneous runs in the same folder do not disturb each other, an abort leaves the old state', async () => {
  const p = join(ordner, 'parallel.json'), z = join(ordner, 'parallel')
  writeFileSync(p, JSON.stringify(szene(kiste(), { effekte: { l: { art: 'licht', ort: [0, 3, 2], radius: [0.1, 8], halten: 1 } } })))
  const o = await oeffne(p), laeufe = await Promise.all([1, 2, 3].map(() => rendere(o, z)))
  assert.equal(new Set(laeufe.map((x) => x.bildsumme)).size, 1)
  assert.equal(video(z, 'clay.mp4', 'gray').length, W * H * 25); assert.equal(video(z, 'licht.mkv', 'rgb24').length, W * H * 3 * 25)
  assert.deepEqual(readdirSync(z).filter((n) => n.startsWith('.') || n.endsWith('.roh')), [])
  const vorher = readFileSync(join(z, 'bericht.json'))
  await assert.rejects(rendere({ ...o, szene: { ...o.szene, name: null, objekte: null } }, z))
  assert.ok(readFileSync(join(z, 'bericht.json')).equals(vorher)); assert.equal(video(z, 'clay.mp4', 'gray').length, W * H * 25)
})
test('natural gait note only for walkers without a skeleton', async () => {
  const geht = await mal(szene({ mann: { form: 'person.man', weg: weg([0, 0, 0], [0.3, 0.4, 0]), tags: tag() } }, { sekunden: 0.4 })), steht = await mal(szene({ mann: { form: 'person.man', tags: tag() } }, { sekunden: 0.4 }))
  assert.match(geht.b.hinweise.join(), /mann: .*python\/bewegung\.py/); assert.doesNotMatch(steht.b.hinweise.join(), /bewegung\.py/)
})
test('overview image shows what a light effect does', async () => {
  const s = (staerke) => szene(kiste(), { sekunden: 0.4, effekte: { l: { art: 'licht', ort: [0, 2, 3], radius: [0.1, 9], halten: 1, staerke } } })
  const hell = async (x) => { const p = join(ordner, 'bogen-licht.png'); writeFileSync(p, Buffer.from(await roh(x, (seite) => seite.evaluate(() => window.regie.bogen([0.2], 1))), 'base64')); const d = execFileSync('ffmpeg', ['-v', 'error', '-i', p, '-vf', 'crop=384:256:0:0,format=gray', '-f', 'rawvideo', '-']); return d.reduce((a, b) => a + b, 0) / d.length }
  const a = await hell(s(0.01)), b = await hell(s(5)); assert.ok(b > a + 8, `${a} ${b}`)
})
test('all shapes, rotated and attached, are in the frame', async () => {
  for (const form of ['kugel', 'kegel', 'strahl', 'ring', 'saeule', 'quader']) {
    const { b, z } = await mal(szene(kiste(), { sekunden: 0.4, effekte: { a: wand({ form, start: 0, an: 'kiste', ort: [0, 1.2, 0], radius: [0.5, 0.5], richtung: [1, 0.2, 0], ...(/kegel|strahl|saeule/.test(form) ? { laenge: 1.5 } : {}) }) } }))
    assert.deepEqual(b.befunde.filter((x) => x.art.startsWith('effekt')), [], form)
    let x = 0, n = 0; roh8(z, 'masken.u8.gz').subarray(0, W * H).forEach((v, i) => { if (v === 2) { x += i % W; n++ } })
    assert.ok(n > 300, form); if (/kegel|strahl|saeule/.test(form)) assert.ok(x / n > W / 2 + 15, form + ' points right')
  }
})
test('light pass: frame-exact, lossless, shadow behind the crate, sky black', async () => {
  const { a, z } = await mal(szene(kiste(), { effekte: { blitz: { art: 'licht', ort: [-3, 0.5, 1], radius: [0.1, 12], start: 0.25, halten: 0.125, staerke: 4, farbe: '#ff8000' } } }))
  const v = video(z, a.licht.datei, 'rgb24'), je = W * H * 3
  assert.equal(v.length, je * 25)
  const hell = Array.from({ length: 25 }, (_, i) => v.subarray(i * je, (i + 1) * je).some((x) => x > 0))
  assert.deepEqual(hell.flatMap((x, i) => x ? [i] : []), [6, 7, 8])
  const E = (x, y, k = 0) => a.licht.max * (v[6 * je + (y * W + x) * 3 + k] / 255) ** a.licht.gamma
  assert.equal(E(W / 2, 5), 0, 'sky')
  assert.ok(E(110, 175) > 0.3 && E(280, 175) > 0.02 && E(280, 220) < 0.005, `left ${E(110, 175)}, right behind ${E(280, 175)}, in shadow ${E(280, 220)}`)
  assert.ok(Math.abs(E(110, 175, 1) / E(110, 175) - 0.2159) < 0.03 && E(110, 175, 2) === 0, 'linear colour')
})
test('light pass: falloff and tilt match the formula', async () => {
  const s = { ...szene(kiste(), { sekunden: 0.4, effekte: { l: { art: 'licht', ort: [0, 2, 0], radius: [0.05, 8], halten: 1, staerke: 3 } } }), kamera: { staerke: 0, schluessel: [{ ort: [0, 6, 0.01], ziel: [0, 0, 0], mm: 20 }] } }
  s.objekte.kiste.ort = [0, 0, 30]
  const { a, z } = await mal(s), v = video(z, 'licht.mkv', 'rgb24'), halb = Math.tan(Math.atan(24.89 / 2 / 20))
  for (const x of [0, 1, 2, 3]) {
    const d = Math.hypot(x, 2), soll = 3 * (2 / d) * (1 - (d / 8) ** 4) ** 2 / (1 + (4 * d / 8) ** 2), p = Math.round(W / 2 + x / 6 / halb * W / 2)
    const ist = a.licht.max * (v[(H / 2 * W + p) * 3] / 255) ** 2.2
    assert.ok(Math.abs(ist - soll) < 0.05 * soll, `${x} m: ${ist} instead of ${soll}`)
  }
})
test('a lamp in its housing glows and still casts light', async () => {
  const s = szene({ kiste: { form: 'prim.cube', groesse: 0.3, ort: [0, 1, 1], tags: tag() } }, { sekunden: 0.4, effekte: { l: { art: 'licht', an: 'kiste', ort: [0, 0.15, 0], radius: [0.4, 6], halten: 1, staerke: 2 } } })
  const { z } = await mal(s), v = video(z, 'licht.mkv', 'rgb24'), m = roh8(z, 'masken.u8.gz'), i = m.indexOf(1)
  assert.ok(v[(i + 2 * W + 3) * 3] > 150, 'housing'); assert.ok(v[px(W / 2, 220) * 3] > 60, 'floor')
})
test('findings on effects', async () => {
  const b = await lauf(szene(kiste(), { ablauf: [{ text: 'bang', von: 0.5, bis: 0.6 }], effekte: { hinten: wand({ ort: [0, 0, 40], halten: 0.1, abklingen: 0 }), licht: { art: 'licht', ort: [0, 1, 60], radius: [0.1, 3], halten: 1 }, unten: wand({ art: 'huelle', ort: [0, -9, 0] }) } }))
  for (const x of ['effekt-unsichtbar:effekte.hinten', 'text-kurz:effekte.hinten', 'effekt-unsichtbar:effekte.licht', 'effekt-unsichtbar:effekte.unten', 'text-kurz:ablauf[0]']) assert.ok(b.includes(x), x + ' missing in ' + b)
  const nur = await lauf(szene(kiste(), { effekte: { blitz: { art: 'licht', ort: [0, 2, 2], radius: [0.1, 8], start: 0.51, halten: 0.05 } } }))
  assert.deepEqual(nur.filter((x) => x !== 'traege:szene' && !x.startsWith('plan:')), [], 'a flash over a single frame is found')
})
test('findings: a solid effect hides a muss object, briefly is allowed', async () => {
  const s = (mehr) => szene({ mann: { form: 'person.man', besetzung: 'man, 40, short brown hair, grey shirt, blue jeans, black shoes', ort: [0, 0, 0], tags: tag('a man', { muss: true }) } }, { sekunden: 2, effekte: { welle: wand({ ort: [0, 1, 2], radius: [1.5, 1.5], start: 0, ...mehr }) } })
  const lang = await lauf(s({ halten: 1.8 }))
  assert.ok(lang.includes('effekt-verdeckt:mann') && !lang.includes('muss-tag:mann'), String(lang))
  assert.deepEqual((await lauf(s({ halten: 0.4 }))).filter((x) => /mann/.test(x)), [])
})
test('findings: head too small only for muss persons', async () => {
  const s = (z, muss) => szene({ mann: { form: 'person.man', ort: [0, 0, z], tags: tag('a man', { muss }) } })
  assert.ok((await lauf(s(-8, true))).includes('gesicht-klein:mann'))
  assert.ok(!(await lauf(s(-8, false))).includes('gesicht-klein:mann')); assert.ok(!(await lauf(s(2, true))).includes('gesicht-klein:mann'))
})
test('demo scene: without findings, two runs the same', async () => {
  const o = await bau(szene({ frau: { form: 'person.woman', besetzung: 'woman, 34, short brown hair, blue jacket, black trousers, brown boots', ort: [-0.7, 0, 1.6], weg: '0 -0.7 1.6 | 0.6 -0.7 1.6 ducken', tags: tag('a woman in a blue jacket', { muss: true }) }, fass: { form: 'prop.barrel', ort: [1.4, 0, -2], tags: tag('a rusty oil drum') } }, {
    licht: 'bedeckt', plan: [{ was: 'smoke bursts out of the drum with a flash', wann: 0.2, quelle: 'fass', effekte: ['rauch', 'blitz'], reaktion: ['frau'], dahinter: [], danach: 'bleibt' }],
    effekte: { rauch: wand({ art: 'huelle', text: 'thick black smoke', ort: [1.4, 0.5, -3], start: 0.2, halten: 0.5 }), blitz: { art: 'licht', text: 'a hard orange flash from the drum lights her face and jacket', ort: [1.4, 1.5, -1], radius: [0.3, 8], start: 0.2, halten: 0.5, staerke: 5 } } }))
  const a = await rendere(o, join(ordner, 'x1')), b = await rendere(o, join(ordner, 'x2'))
  assert.deepEqual(a.befunde.filter((x) => !['kahl', 'ohne-form', 'klumpen'].includes(x.art)), []); assert.equal(a.bildsumme, b.bildsumme)
  for (const d of ['licht.mkv', 'effekte.u8.gz', 'masken.u8.gz']) assert.ok(readFileSync(join(ordner, 'x1', d)).equals(readFileSync(join(ordner, 'x2', d))), d)
})

const bau = async (s) => { const p = join(ordner, `n${nr++}.json`); writeFileSync(p, JSON.stringify(s)); return oeffne(p) }
test('a scene looks the same after another as alone', async () => {
  const mensch = (ort, mehr = {}) => ({ form: 'person.man', ort, tags: tag('a man in a grey coat and hat'), ...mehr }), dabei = { rucksack: { form: 'prop.backpack', an: 'mann', teil: 'ruecken', ort: [0, 0, 0], tags: tag('a red backpack') }, hut: { form: 'prop.hat', an: 'mann', teil: 'kopf', ort: [0, 0.1, 0], tags: tag('a felt hat') } }
  const nacht = await bau(szene({ mann: mensch(undefined, { weg: [{ t: 0, ort: [-1, 0, 2] }, { t: 1, ort: [0.4, 0, 2] }] }), ...dabei, wand: { kulisse: 'fassade', ort: [0, 0, -3], mass: [10, 5, 1.1] }, auto: { form: 'vehicle.sedan', ort: [3, 0, -1], tags: tag() }, leute: { form: 'person.woman', ort: [0, 0, -1], schwarm: { art: 'passanten', anzahl: 6, raum: [8, 0, 2] }, tags: tag('passers-by') } },
    { licht: 'nacht', wind: 0.6, effekte: { rauch: wand({ start: 0, halten: 1 }), blitz: { art: 'licht', ort: [0, 3, 2], radius: [0.1, 8], start: 0.2, halten: 0.5, staerke: 5 } } }))
  const tag2 = await bau(szene({ mann: mensch([0, 0, 2], { blick: 160 }), ...dabei, laden: { kulisse: 'markt', ort: [-2, 0, -1], mass: [3, 2.6, 1.6] }, auto: { form: 'vehicle.sedan', ort: [3, 0, -1], tags: tag() }, welle: { form: 'prim.cube', ort: [1, 0, 0], tags: tag() } }, { name: 'zwei', effekte: { d: wand({ art: 'huelle', start: 0, halten: 1 }) } }))
  const leer = await bau(szene({ rucksack: { form: 'prop.backpack', ort: [0, 0, 2], tags: tag('a red backpack') }, hut: { form: 'prop.hat', ort: [0.8, 0, 2], tags: tag('a felt hat') }, stand: { form: 'prop.crate', ort: [-1, 0, 1], tags: tag() } }, { name: 'drei' })) // without people there is no real backpack either
  const bilder = (o, wahl) => mitBuehne(o, (seite) => seite.evaluate(() => { const vorher = window.probe ?? 0; window.probe = vorher + 1; return { vorher, bild: [0.2, 0.7].map((t) => window.regie.bild(t, ['clay', 'tiefe', 'masken', 'effekte', 'licht', 'bewegung'])) } }), wahl)
  for (const o of [tag2, leer]) {
    const allein = await bilder(o, { frisch: true }), vorher = await bilder(nacht, { frisch: true }), danach = await bilder(o), zurueck = await bilder(nacht) // the night still stands there and comes back
    assert.equal(allein.vorher + vorher.vorher, 0); assert.ok(danach.vorher > 0 && zurueck.vorher > 0, 'same page'); assert.deepEqual(zurueck.bild.map((b) => b.masken + b.clay + b.tiefe + b.licht), vorher.bild.map((b) => b.masken + b.clay + b.tiefe + b.licht))
    allein.bild.forEach((a, i) => { for (const k of ['clay', 'tiefe', 'masken', 'effekte', 'bewegung']) assert.ok(a[k] === danach.bild[i][k], `${o.szene.name} ${k} ${i}`); assert.deepEqual(danach.bild[i].optik, a.optik) })
  }
})
test('a whole run shows the same frames as each on its own', async () => {
  const s = szene({ mann: { form: 'person.man', weg: [{ t: 0, ort: [-1.4, 0, 1] }, { t: 1, ort: [1, 0, 1] }], tags: tag() }, kiste: { form: 'prim.cube', ort: [1, 0, -1], tags: tag() } }, { kamera: { staerke: 0, schluessel: [{ t: 0, ort: [0, 1.5, 6], ziel: [0, 1, 0], mm: 28 }, { t: 1, ort: [1, 1.5, 6], ziel: [0, 1, 0] }] } }), o = await bau(s), z = join(ordner, 'gang')
  await rendere(o, z, { paesse: ['clay', 'tiefe', 'masken', 'bewegung'] })
  const m = roh8(z, 'masken.u8.gz'), weg = video(z, 'bewegung.mkv', 'gray16le'), je = weg.length / 25, optik = JSON.parse(readFileSync(join(z, 'optik.json')))
  assert.equal(optik.length, 25)
  let mass = 0; await mitBuehne(o, async (seite) => {
    for (const i of [12, 0, 1, 24]) {
      const b = await seite.evaluate((t) => window.regie.bild(t, ['masken', 'bewegung']), i / o.szene.fps)
      assert.ok(Buffer.from(b.masken, 'base64').equals(m.subarray(i * W * H, (i + 1) * W * H)), 'mask ' + i); assert.deepEqual(optik[i], b.optik)
      const soll = Buffer.from(b.bewegung, 'base64'); let schief = 0, gross = 0
      for (let j = 0; j < je; j += 2) { const a = weg.readUInt16LE(i * je + j) - 32768, c = soll.readUInt16LE(j) - 32768; schief += Math.abs(a - c); gross += Math.abs(c) }
      mass ||= gross; assert.ok(gross > 0 && schief < 0.04 * mass, `path ${i}: ${(100 * schief / mass).toFixed(1)} % off`) // measured on the path in the middle, at the start almost everything stands still
    }
  }, { frisch: true })
})
test('expression and framing: action times also hold when the shot does not start at 0', async () => {
  const bild = async (text, von, bis) => mitBuehne(await bau(szene({ frau: { form: 'person.woman', besetzung: 'woman, 30, brown bob, white blouse, blue jeans', blick: 180, tags: [{ text: 'a woman' }, { text, art: 'handlung', von, bis }] } }, { sekunden: 6, fenster: [4, 5.5], leben: 0, kamera: { schluessel: [{ ort: [0, 1.55, 0.9], ziel: [0, 1.55, 0], mm: 50 }] } })), (seite) => seite.evaluate(() => [0.05, 1].map((t) => window.regie.bild(t, ['clay']).clay)))
  const [ruhig, lacht, davor] = [await bild('she waits', 4, 5.5), await bild('she laughs', 3, 5.5), await bild('she laughs', 0, 1.5)]
  for (const i of [0, 1]) { assert.notEqual(lacht[i], ruhig[i], 'does not laugh, frame ' + i); assert.equal(davor[i], ruhig[i], 'laughs at the wrong time, frame ' + i) }
})
test('griffRest: reach is in the measurements, with thing and film time', async () => {
  const s = (x) => szene({ mann: { form: 'person.man', besetzung: 'man, 40, short grey hair, navy jacket, blue jeans', blick: 180, tags: tag() }, kiste: { form: 'prim.cube', groesse: [0.5, 0.8, 0.4], ort: [x, 0, 0.55], tags: tag() }, becher: { form: 'prop.mug', auf: 'kiste', ort: [x, 0, 0.45], bis: 3, tags: tag() }, hand: { form: 'prop.mug', an: 'mann', teil: 'hand_r', von: 3, tags: tag() } }, { sekunden: 4, fenster: [2, 4] })
  for (const [x, nah] of [[-0.15, true], [-2.2, false]]) await mitBuehne(await bau(s(x)), async (seite) => {
    const { griffe, da, weg } = await seite.evaluate(() => { const m = (t) => window.regie.messe(t).objekte.becher.griffRest; return { griffe: window.regie.pruefung({ zeiten: [0, 1], effekte: [], wer: [] }).griffe, da: m(1), weg: m(0.2) } })
    assert.equal(griffe.length, 1); assert.equal(griffe[0].id, 'becher'); assert.equal(griffe[0].wer, 'mann'); assert.ok(Math.abs(griffe[0].t - 1) < 0.05, 'film time ' + griffe[0].t); assert.ok(nah ? griffe[0].rest < 0.04 : griffe[0].rest > 1, x + ' remainder ' + griffe[0].rest); assert.equal(da, griffe[0].rest); assert.equal(weg, undefined)
  })
})
test('hand_boden: the hand lies on the floor, on its side, and comes back up afterwards', async () => {
  for (const [pose, hand, andere] of [['hand_boden_l', 'RightHand', 'LeftHand'], ['hand_boden_r', 'LeftHand', 'RightHand']]) {
    const s = await bau(szene({ mann: { form: 'person.man', besetzung: 'man, 40, short grey hair, navy jacket, blue jeans', tags: tag(), weg: '0 0 0 | 1 0 0 ' + pose + ' | 2.2 0 0' } }, { sekunden: 2.5 }))
    const y = await mitBuehne(s, (seite) => seite.evaluate(([a, b]) => [0, 1, 2.4].map((t) => { const g = window.regie.skelett('mann', t); return [g[a].ort[1], g[b].ort[1]] }), [hand, andere]))
    assert.ok(y[1][0] < 0.1, pose + ' ' + y); assert.ok(y[1][1] > 0.2 && y[0][0] > 0.6 && y[2][0] > 0.6, pose + ' ' + y)
  }
})
test('motion measurement: a light effect does not change it', async () => {
  const s = (effekte) => ({ ...szene({ mann: { form: 'person.man', weg: [{ t: 0, ort: [-0.5, 0, 0] }, { t: 1, ort: [0.5, 0, 0] }], tags: tag('a man') } }), effekte }), licht = { lampe: { art: 'licht', ort: [0, 2, 1], start: 0, anstieg: 0.1, halten: 1, abklingen: 0.1, farbe: '#ff8a30', staerke: 2, radius: [0.3, 7] } }
  const miss = (x) => roh(x, (seite) => seite.evaluate((ts) => window.regie.pruefung({ zeiten: [], effekte: ts, wer: [] }).reihe.map((r) => r.motiv), x.effekte ? Array.from({ length: 24 }, (_, i) => i / 24) : [])), [ohne, mit] = [await miss(s(undefined)), await miss(s(licht))]
  assert.ok(Math.max(...ohne) < 0.2 && Math.max(...ohne) > 0.001); assert.deepEqual(mit, ohne) // previously up to one image width per frame
})
