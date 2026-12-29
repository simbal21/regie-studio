// Free-written things and scenes as a program: what gets built, what gets refused, and that foreign code stays locked in.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { WURZEL, dingAnsicht, liesRoh, mitBuehne, oeffne, pruefe, rendere } from '../src/engine/lauf.js'
import { liesDing } from '../src/szene/code.js'
import { baueFilm, oeffneFilm } from '../src/film/film.js'

const dir = mkdtempSync(join(tmpdir(), 'regie-code-'))
mkdirSync(join(dir, 'dinge')); cpSync(join(WURZEL, 'szenen/beispiele/dinge'), join(dir, 'dinge'), { recursive: true })
test.after(() => rmSync(dir, { recursive: true, force: true }))
const ding = (name, text) => { const p = join(dir, 'dinge', name + '.js'); writeFileSync(p, text); return p }
const KASTEN = "export const mass = [1, 1, 1]\nexport function baue({ THREE, teil }) {\n  teil('kasten', new THREE.BoxGeometry(1, 1, 1), '#aa3322', { ort: [0, 0.5, 0] })\n"
const szene = (name, objekte, mehr = {}) => { const p = join(dir, name + '.json'); writeFileSync(p, JSON.stringify({ name, sekunden: 1, groesse: [256, 256], absicht_leer: true, objekte, kamera: { schluessel: [{ ort: [0, 1.5, -5], ziel: [0, 0.6, 0], mm: 35 }] }, ...mehr })); return p }
const scheitert = (p, wie) => assert.rejects(dingAnsicht(p, { sekunden: 1 }), (e) => { assert.match(e.message, wie); return true })

test('a thing: size, parts, motion in numbers, plus an image', async () => {
  const b = await dingAnsicht(join(dir, 'dinge/kran.js'), { sekunden: 2 })
  assert.deepEqual(b.zahlen.bewegt, ['dreh', 'katze', 'pendel']); assert.ok(b.zahlen.teile.includes('haken')); assert.deepEqual(b.hinweise, []); assert.equal(b.png.readUInt32BE(16), 900)
})
test('errors name file and line, while building, moving and in the syntax', async () => {
  await scheitert(ding('zeile', KASTEN + "  teil('zwei', gibtsnicht)\n}"), /^dinge\/zeile\.js line 4: gibtsnicht/)
  await scheitert(ding('spaeter', KASTEN + '}\nexport function stelle(t, { teile }) {\n  teile.deckel.rotation.x = t\n}'), /^dinge\/spaeter\.js: teil "deckel" does not exist \(kasten\)/)
  await scheitert(ding('tipp', KASTEN + '  if (\n}'), /^dinge\/tipp\.js line \d: /)
})
test('Node never runs the code and only reads numbers', async () => {
  globalThis.verraten = 0
  const d = await liesDing('x', "globalThis.verraten = 1\nexport const mass = [1, 2.5, .5] // m\nexport const griffe = { haken: [0, 1.5, -0.4], }\nexport function baue() {}")
  assert.deepEqual([d.mass, d.griffe, globalThis.verraten], [[1, 2.5, 0.5], { haken: [0, 1.5, -0.4] }, 0]); delete globalThis.verraten
  const viele = await liesDing('x', 'export const mass = [1, 1, 1]\nexport const griffe = {\n  a: [0, 1, 0],   // eins {\n  b: [\n    1, 2, 3\n  ]\n}\n\nexport function baue() {}'); assert.deepEqual(viele.griffe, { a: [0, 1, 0], b: [1, 2, 3] })
  await assert.rejects(liesDing('x', 'export const mass = [Math.PI, 1, 1]\nexport function baue() {}'), /only numbers/)
  await assert.rejects(liesDing('x', KASTEN + "  import('https://example.com/x.js')\n}"), /no import/)
  await assert.rejects(liesDing('x', "import fs from 'node:fs'\n" + KASTEN + '}'), /no import/)
})
for (const [name, zeile, wie] of [
  ['netz', "fetch('https://example.com')", /fetch: no network/], ['fenster', 'window.regie.baue()', /window: does not exist here/], ['uhr', 'const t = Date.now()', /Date: no clock/], ['warten', 'setTimeout(() => {}, 1)', /setTimeout: no clock/],
  ['licht', "teil('l', new THREE.PointLight())", /PointLight belongs in the scene/], ['linie', "teil('l', new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 1, 1)])))", /Line is not supported/],
  ['shader', "teil('s', new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial())", /custom shaders are not supported/], ['nan', "teil('n', new THREE.BoxGeometry(1, 1, 1), '#ffffff', { ort: [0, 0 / 0, 0] })", /not a number/], ['feld', "teil('f', null, null, { pos: [0, 1, 0] })", /"pos" does not exist/],
  ['laden', "new THREE.TextureLoader().load('holz.jpg')", /TextureLoader: loads nothing/], ['schalter', 'THREE.ColorManagement.enabled = false', /ColorManagement\.enabled must not be changed/], ['matrix', "teil('m', null).matrixAutoUpdate = false", /matrixAutoUpdate stays on/]
]) test('rejected with a reason: ' + name, () => scheitert(ding(name, KASTEN + '  ' + zeile + '\n}'), wie))
for (const [name, zeile, wie] of [
  ['zaehler', 'n += 0.1; teile.kasten.rotation.y = n', /depends on which frame came before \(teil "kasten"\)/], ['wuerfel', 'teile.kasten.position.x = Math.random()', /roll dice/], ['spaet', 'teile.kasten.add(teile.kasten.clone())', /build anything new|added or removed meshes/], ['leer', 'teile.kasten.position.y = Math.sqrt(-t - 1)', /gives no number/],
  ['rauheit', 'teile.kasten.material.roughness = t', /teil "kasten": on the material only color/], ['tausch', 'teile.kasten.material = t > 0.5 ? new THREE.MeshStandardMaterial() : teile.kasten.material', /THREE|build anything new/], ['tausch2', 'teile.kasten.material = teile.zwei.material', /teil "kasten" gets another material in stelle/]
]) test('motion rejected: ' + name, () => scheitert(ding(name, 'let n = 0\n' + KASTEN + "  teil('zwei', new THREE.BoxGeometry(0.1, 0.1, 0.1), '#2244aa', { ort: [0, 0.5, 0] })\n}\nexport function stelle(t, { teile, THREE })" + ' { ' + zeile + ' }'), wie))
test('"+=" from the rest pose is allowed, and randomness in baue is the same on every run', async () => {
  const p = ding('ruhe', KASTEN + "  for (let i = 0; i < 9; i++) teil('stein' + i, new THREE.BoxGeometry(0.1, 0.1, 0.1), '#888888', { ort: [Math.random() - 0.5, Math.random(), 0] })\n}\nexport function stelle(t, { teile }) { teile.kasten.rotation.y += t }")
  const [a, b] = [await dingAnsicht(p, { sekunden: 1 }), await dingAnsicht(p, { sekunden: 1 })]
  assert.ok(a.png.equals(b.png)); assert.deepEqual(a.zahlen.bewegt, ['kasten'])
})
test('size stated wrong: error with the right line to enter', async () => {
  const b = await dingAnsicht(ding('mass', KASTEN.replace('[1, 1, 1]', '[1, 3, 1]') + '}'), { sekunden: 1 })
  assert.ok(b.hinweise[0].schwer); assert.match(b.hinweise[0].text, /export const mass = \[1, 1, 1\]/)
})
test('an endless loop is ended and named, then work goes on', { timeout: 60000 }, async () => {
  process.env.REGIE_FRIST = '2'
  try {
    await assert.rejects(dingAnsicht(ding('ewig', KASTEN + '  for (;;) {}\n}')), /dinge\/ewig\.js does not stop after 6 s/)
    await assert.rejects(oeffne(szene('ewig', { x: { form: 'code.ewig', text: 'a box' } })).then((s) => mitBuehne(s, () => 1)), /dinge\/ewig\.js does not stop after 2 s/)
  } finally { delete process.env.REGIE_FRIST }
  assert.ok((await dingAnsicht(join(dir, 'dinge/kran.js'), { sekunden: 1 })).png.length > 1000)
})
test('even a breakout from the blocked names reaches neither network nor files', async () => {
  const p = ding('ausbruch', KASTEN + "  const w = (function () {}).constructor('return this')(); const x = new w.XMLHttpRequest(); let ok = 'offen'\n  for (const u of ['https://example.com/', 'file:///etc/hosts', 'http://127.0.0.1/']) { try { x.open('GET', u, false); x.send(); throw 0 } catch (e) { if (e === 0) ok = 'durch' } }\n  if (typeof w.process !== 'undefined' || typeof w.require !== 'undefined') ok = 'durch'\n  if (ok === 'durch') throw new Error('durch')\n}")
  await dingAnsicht(p, { sekunden: 1 })
})
test('in the scene: twice bit-identical, moved part in mask and path, code counts into the id', { timeout: 120000 }, async () => {
  const p = ding('fahne', "export const mass = [1.2, 2, 0.4]\nexport const griffe = { spitze: [0, 1.9, 0] }\nexport const werte = { hub: 0.17 }\nexport function baue({ THREE, teil, stoff }) {\n  teil('mast', new THREE.CylinderGeometry(0.04, 0.04, 2, 10), '#444444', { ort: [-0.6, 1, 0] })\n  teil('tuch', new THREE.PlaneGeometry(1.2, 0.7, 24, 12), stoff({ farbe: '#b02a20', beidseitig: true }), { ort: [0, 1.6, 0] }); teil('spitze', null, null, { ort: [0, 1.9, 0] })\n}\nexport function stelle(t, { verforme, werte }) { verforme('tuch', (x, y, z) => [x, y, werte.hub * (x + 0.6) * Math.sin(5 * x - 8 * t)]) }")
  const s = szene('fahne', { flagge: { form: 'code.fahne', text: 'a red flag' }, vogel: { form: 'animal.bird', an: 'flagge.spitze', text: 'a pigeon' } }), a = await oeffne(s), b = await oeffne(s)
  assert.deepEqual(Object.keys(a.szene.code), ['fahne'])
  const [x, y] = [await rendere(a, join(dir, 'a')), await rendere(b, join(dir, 'b'))]
  assert.equal(x.bildsumme, y.bildsumme); assert.equal(a.kennung, b.kennung); assert.deepEqual(x.befunde.filter((f) => f.art.startsWith('code-')), [])
  const m = gunzipSync(readFileSync(join(dir, 'a/masken.u8.gz'))), n = 256 * 256, erst = m.subarray(0, n), spaeter = m.subarray(10 * n, 11 * n)
  assert.ok(erst.includes(1) && erst.includes(2)); assert.ok(!erst.equals(spaeter), 'the cloth waves')
  const allein = await oeffne(join(dir, 'a/szene.json')); assert.deepEqual(allein.szene.code.fahne.mass, [1.2, 2, 0.4]) // a finished run carries its code with it
  writeFileSync(p, readFileSync(p, 'utf8').replace('#b02a20', '#2030b0')); assert.notEqual((await oeffne(s)).kennung, a.kennung)
})
test('grips: attach, aim, typos', async () => {
  const kiste = { form: 'prop.crate', an: 'kran.haken', ort: [0, -0.9, 0], text: 'a crate' }, kran = { form: 'code.kran', text: 'a crane', werte: { tempo: 30 } }, von = { ort: [9, 3, -12], mm: 24 }
  const s = await oeffne(szene('griff', { kran, kiste }, { kamera: { schluessel: [{ ...von, ziel: 'kran.haken' }] } }))
  const [a, b, lage] = await mitBuehne(s, (seite) => seite.evaluate(() => [0, 1].map((t) => window.regie.punkte('kran', t).haken).concat([window.regie.sicht(0)])))
  assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) > 1, 'the hook swings along'); assert.ok(lage)
  await assert.rejects(oeffne(szene('griff2', { kran, kiste: { ...kiste, an: 'kran.hacken' } })), /"kran\.hacken" does not exist, griffe in the file: haken/)
  await assert.rejects(oeffne(szene('griff3', { kran: { ...kran, farbe: '#ff0000' } })), /for "code\.\*" the colour is in the file/)
  await assert.rejects(oeffne(szene('griff4', { kran: { ...kran, werte: { temp: 1 } } })).then((x) => mitBuehne(x, () => 1)), /werte\.temp does not exist \(tempo, seil\)/)
  await assert.rejects(oeffne(szene('griff5', { x: { form: 'code.fehlt', text: 'x' } })), /dinge\/fehlt\.js is missing next to the scene/)
})
test('scene and film as a program give the same data as JSON', async () => {
  const p = join(dir, 'reihe.js')
  writeFileSync(p, "export default ({ mass, zufall }) => {\n  const [b] = mass('prop.crate'), [, hoch] = mass('code.kran'), kisten = {}\n  for (let i = 0; i < 5; i++) kisten['kiste' + i] = { form: 'prop.crate', text: 'a wooden crate', ort: [i * (b + 0.1) - 2, 0, zufall(-0.1, 0.1)] }\n  return { name: 'reihe', sekunden: 1, groesse: [256, 256], absicht_leer: true, objekte: { ...kisten, kran: { form: 'code.kran', text: 'a crane', ort: [0, 0, hoch] } }, kamera: { schluessel: [{ ort: [0, 2, -6], ziel: [0, 0.5, 0] }] } }\n}")
  const a = await liesRoh(p), b = await liesRoh(p); assert.equal(a.text, b.text); assert.equal(Object.keys(a.roh.objekte).length, 6); assert.equal(a.roh.objekte.kran.ort[2], 9.6)
  assert.equal((await oeffne(p)).szene.name, 'reihe')
  const f = join(dir, 'zwei.js'); writeFileSync(f, "export default () => ({ name: 'zwei', groesse: [256, 256], natuerlich: false, szenen: { hof: { sekunden: 3, objekte: { kran: { form: 'code.kran', text: 'a crane!' } } } }, einstellungen: ['1.5 stand kran total 24mm', '3 stand kran.haken nah 50mm'] })")
  const film = await oeffneFilm(f); assert.equal(film.einstellungen.length, 2); assert.ok(film.einstellungen.every((e) => e.lauf.szene.code.kran))
  writeFileSync(p, 'export default () => {\n  const x = 1\n  return x.y.z\n}'); await assert.rejects(liesRoh(p), /^Error: reihe\.js line 3: /)
  writeFileSync(p, 'export default () => ({ sekunden: 0 / 0 })'); await assert.rejects(liesRoh(p), /field "sekunden" is not a number/)
})
test('two scenes with a thing of the same name in one process stay separate', async () => {
  const wo = (n, h) => { const d = join(dir, n); mkdirSync(join(d, 'dinge'), { recursive: true }); writeFileSync(join(d, 'dinge/turm.js'), "export const mass = [1, " + h + ", 1]\nexport function baue({ THREE, teil }) { teil('t', new THREE.BoxGeometry(1, " + h + ", 1), '#777777', { ort: [0, " + h / 2 + ", 0] }) }"); const p = join(d, 's.json'); writeFileSync(p, JSON.stringify({ name: 'turm', sekunden: 1, groesse: [256, 256], absicht_leer: true, objekte: { t: { form: 'code.turm', text: 'a tower' } }, kamera: { schluessel: [{ ort: [0, 2, -9], ziel: [0, 1, 0] }] } })); return p }
  const [a, b] = await Promise.all([oeffne(wo('p1', 1)), oeffne(wo('p2', 3))])
  const [x, y] = await Promise.all([a, b].map((s) => mitBuehne(s, (seite, bau) => pruefe(s, seite, bau)))); assert.deepEqual([x, y].map((r) => r.befunde.filter((f) => f.art === 'code-mass')), [[], []])
})
test('code.md: the thing and the program in it run as written, and every example without findings', async () => {
  const md = readFileSync(join(WURZEL, 'skills/regie/references/code.md'), 'utf8'), [lampe, kisten] = [...md.matchAll(/```js\n([^]*?)```/g)].map((m) => m[1])
  const b = await dingAnsicht(ding('leselampe', lampe), { sekunden: 2 }); assert.deepEqual(b.hinweise, []); assert.deepEqual(b.zahlen.bewegt, ['gelenk'])
  writeFileSync(join(dir, 'kisten.js'), kisten); const k = await oeffne(join(dir, 'kisten.js')); assert.equal(Object.keys(k.szene.objekte).filter((x) => x.startsWith('kiste')).length, 6)
  for (const n of ['marktstand', 'lastenrad']) assert.deepEqual((await dingAnsicht(join(WURZEL, 'szenen/beispiele/dinge', n + '.js'), { sekunden: 2 })).hinweise, [], n)
  for (const [, n] of md.matchAll(/^\| \`((?:dinge\/)?\w+\.js)\`/gm)) assert.ok(readFileSync(join(WURZEL, 'szenen/beispiele', n), 'utf8'), n)
})
test('whoever sits on a bike steers and pedals: hands on the grips, feet on the pedals, seat on the saddle', async () => {
  const p = szene('rad', { rad: { form: 'code.lastenrad', text: 'cargo bike', weg: '0 -2 0 durch | 1 1 0 durch' }, frau: { form: 'person.woman', an: 'rad.sattel', pose: 'sit', text: 'the rider', besetzung: 'slim woman, 30, dark hair, yellow jacket, blue jeans, white sneakers' } })
  const s = await oeffne(p), b = await mitBuehne(s, (seite, bau) => pruefe(s, seite, bau)); assert.deepEqual(b.befunde.filter((x) => x.stufe === 'fehler' || x.art === 'greift-nicht'), [])
})
const hell = (ordner, bild, [x, y, b, h]) => { const r = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(ordner, 'rohfarbe.mp4'), '-vf', `select=eq(n\\,${bild}),crop=${b}:${h}:${x}:${y},format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-']); const s = [0, 0, 0]; r.forEach((v, i) => { s[i % 3] += v }); return s.map((v) => v / (r.length / 3)) }
test('colour and glow from stelle(t) arrive in the film, in the right frame, and the light follows', { timeout: 120000 }, async () => {
  ding('blinker', "export const mass = [1.4, 1, 0.6]\nexport function baue({ THREE, teil, stoff }) {\n  teil('lampe', new THREE.SphereGeometry(0.3, 24, 16), stoff({ farbe: '#ffffff', leuchtet: '#ff8020' }), { ort: [-0.4, 0.5, 0] })\n  teil('tafel', new THREE.BoxGeometry(0.6, 1, 0.1), '#c02020', { ort: [0.4, 0.5, 0] })\n}\nexport function stelle(t, { teile }) {\n  const an = Math.round(t * 24) % 12 < 6\n  teile.lampe.material.emissiveIntensity = an ? 4 : 0\n  teile.tafel.material.color.set(an ? '#c02020' : '#2030c0')\n}")
  const b = await dingAnsicht(join(dir, 'dinge/blinker.js'), { sekunden: 1 }); assert.deepEqual(b.zahlen.faerbt, ['lampe', 'tafel']); assert.deepEqual(b.hinweise, [])
  const s = await oeffne(szene('blinker', { b: { form: 'code.blinker', text: 'a signal' } }, { licht: 'nacht', kamera: { schluessel: [{ ort: [0, 0.7, -3], ziel: [0, 0.5, 0], mm: 35 }] } })); await rendere(s, join(dir, 'blink'), { farbvideo: true })
  // Front is -z: +x is on the left of the image, the panel
  const lampe = [2, 8, 14, 20].map((i) => hell(join(dir, 'blink'), i, [158, 118, 20, 20])), tafel = [2, 8, 14, 20].map((i) => hell(join(dir, 'blink'), i, [80, 118, 20, 20]))
  assert.ok(lampe[0][0] > lampe[1][0] + 60 && lampe[2][0] > lampe[3][0] + 60, 'lamp on and off: ' + JSON.stringify(lampe))
  assert.ok(tafel[0][0] > tafel[0][2] && tafel[1][2] > tafel[1][0] && tafel[2][0] > tafel[2][2] && tafel[3][2] > tafel[3][0], 'board red and blue: ' + JSON.stringify(tafel))
  await rendere(s, join(dir, 'blink')); assert.ok(existsSync(join(dir, 'blink/tiefe.mp4')) && !existsSync(join(dir, 'blink/rohfarbe.mp4')), 'without --farbvideo no old colour video is left behind')
})
test('stelle computes from its own foot point: lookAt and getWorldPosition are right wherever the thing stands', async () => {
  ding('zeiger', "export const mass = [1, 1.6, 1.4]\nexport const griffe = { spitze: [0, 1, -0.7] }\nexport function baue({ THREE, teil }) {\n  teil('fuss', new THREE.CylinderGeometry(0.5, 0.5, 0.1, 24), '#555555', { ort: [0, 0.05, 0] })\n  teil('arm', new THREE.BoxGeometry(0.1, 0.1, 0.7).translate(0, 0, 0.35), '#aa3322', { ort: [0, 1, 0], dreh: [0, 180, 0] })\n  teil('spitze', null, null, { an: 'arm', ort: [0, 0, 0.7] }); teil('ziel', new THREE.SphereGeometry(0.05, 12, 8), '#ffffff', { ort: [0, 1.55, 0] })\n}\nexport function stelle(t, { teile, THREE }) {\n  teile.ziel.position.set(Math.sin(t), 1.55, -1); teile.arm.lookAt(teile.ziel.getWorldPosition(new THREE.Vector3()))\n}")
  const z = { form: 'code.zeiger', text: 'a pointer' }, s = await oeffne(szene('zeiger', { a: z, b: { ...z, ort: [3, 0, 2] }, c: { ...z, ort: [-3, 0, 2], blick: 90 } }))
  const [a, b, c] = await mitBuehne(s, (seite) => seite.evaluate(() => ['a', 'b', 'c'].map((id) => window.regie.punkte(id, 0.8).spitze)))
  const nah = (x, y) => assert.ok(Math.hypot(...x.map((v, i) => v - y[i])) < 0.02, JSON.stringify([x, y]))
  nah(b, [a[0] + 3, a[1], a[2] + 2]); nah(c, [a[2] - 3, a[1], -a[0] + 2])
})
test('a loop that only strikes while rendering and a growing list are ended too', { timeout: 120000 }, async () => {
  ding('spaetewig', KASTEN + "}\nexport function stelle(t, { teile }) { const n = t * 24; if (Math.abs(n - Math.round(n)) > 1e-4) for (;;) {} teile.kasten.rotation.y = t }")
  process.env.REGIE_FRIST = '1'
  try {
    const s = await oeffne(szene('spaetewig', { x: { form: 'code.spaetewig', text: 'a box' } }))
    await assert.rejects(mitBuehne(s, (seite) => seite.evaluate(() => window.regie.bogen([0.51, 0.52, 0.53, 0.54, 0.55, 0.56]))), /dinge\/spaetewig\.js does not stop after 9 s/)
    process.env.REGIE_FRIST = '20'; process.env.REGIE_DING_GB = '1.5'
    await scheitert(ding('gierig', KASTEN + "  const l = []; for (;;) l.push(new Float64Array(4e6).fill(l.length))\n}"), /dinge\/gierig\.js (needs more than|crashed the browser)|Array buffer allocation/)
  } finally { delete process.env.REGIE_FRIST; delete process.env.REGIE_DING_GB }
})
test('left and right are from the person\'s view, grips too far away are reported, guided feet do not sink', { timeout: 120000 }, async () => {
  const leiter = (links, tief) => "export const mass = [0.5, 3, 0.1]\nexport const griffe = { stand: [0, 0, 0.45], hand_l: [" + -links + ", 1.5, 0], hand_r: [" + links + ", 1.5, 0], fuss_l: [" + -0.6 * links + ", " + tief + ", 0.08], fuss_r: [" + 0.6 * links + ", " + (tief + 0.3) + ", 0.08] }\nexport function baue({ THREE, teil }) {\n  for (const x of [-0.22, 0.22]) teil(x < 0 ? 'holm_a' : 'holm_b', new THREE.BoxGeometry(0.05, 3, 0.07), '#8a6a40', { ort: [x, 1.5, 0] })\n  for (let i = 0; i < 9; i++) teil('sprosse' + i, new THREE.CylinderGeometry(0.018, 0.018, 0.44, 12).rotateZ(Math.PI / 2), '#8a6a40', { ort: [0, 0.3 + 0.3 * i, 0] })\n}"
  const sieh = async (n, links, tief) => { ding(n, leiter(links, tief)); const s = await oeffne(szene(n, { l: { form: 'code.' + n, text: 'a ladder' }, frau: { form: 'person.woman', an: n && 'l.stand', text: 'the climber', besetzung: 'slim woman, 30, dark hair, green sweater, blue jeans, white sneakers' } })); return (await mitBuehne(s, (seite, bau) => pruefe(s, seite, bau))).befunde.filter((x) => ['code-griff', 'greift-nicht', 'versinkt'].includes(x.art)) }
  assert.deepEqual(await sieh('leitera', 0.15, 0.3), [])
  assert.match((await sieh('leiterb', -0.15, 0.3)).map((x) => x.text).join(), /hand_l is right of hand_r, so "frau" crosses the arms/)
  assert.match((await sieh('leiterc', 0.15, -1.2)).map((x) => x.text).join(), /the foot of "frau" stays up to/)
})
test('what hangs on a part built lying down still stands upright', async () => {
  ding('walze', "export const mass = [1, 1, 1]\nexport const griffe = { rolle: [0, 0.5, 0] }\nexport function baue({ THREE, teil }) { teil('rolle', new THREE.CylinderGeometry(0.5, 0.5, 1, 24), '#777777', { ort: [0, 0.5, 0], dreh: [0, 0, 90] }) }")
  const s = await oeffne(szene('walze', { w: { form: 'code.walze', text: 'a drum' }, stuhl: { form: 'prop.crate', an: 'w.rolle', ort: [0, 0.5, 0], text: 'a crate' } }))
  const b = await mitBuehne(s, (seite, bau) => pruefe(s, seite, bau)), hoch = await mitBuehne(s, (seite) => seite.evaluate(() => window.regie.lage(0).stuhl)); assert.ok(b); assert.ok(Math.abs(hoch.hoch[1] - 1) < 1e-6, JSON.stringify(hoch))
})
test('links to the outside do not count as a thing, console.log is in the result', async () => {
  symlinkSync('/etc/hosts', join(dir, 'dinge/verweis.js'))
  await assert.rejects(dingAnsicht(join(dir, 'dinge/verweis.js')), /is not a regular file/); await assert.rejects(dingAnsicht(join(dir, 'dinge/nirgends.js')), /nirgends\.js is missing/); await assert.rejects(liesRoh(join(dir, 'weg.json')), /weg\.json is missing/)
  const b = await dingAnsicht(ding('redet', KASTEN + "  console.log('breite', 1 / 3, { a: 1 })\n}"), { sekunden: 1 }); assert.deepEqual(b.hinweise, [{ art: 'notiz', text: 'dinge/redet.js says: breite 0.3333 {"a":1}' }])
})
test('colour on every Three.js material, also on one you keep yourself; hidden things are gone from the mask too', { timeout: 120000 }, async () => {
  const kopf = "export const mass = [1.6, 1, 0.4]\nlet eigen\nexport function baue({ THREE, teil, stoff }) {\n  const g = () => new THREE.BoxGeometry(0.4, 1, 0.4)\n  teil('a', g(), new THREE.MeshBasicMaterial({ color: '#c02010' }), { ort: [0.6, 0.5, 0] })\n  eigen = new THREE.MeshPhongMaterial({ color: '#c02010' }); teil('b', g(), eigen, { ort: [0, 0.5, 0] })\n  teil('c', g(), stoff({ farbe: '#c02010', aus: 'painted metal' }), { ort: [-0.6, 0.5, 0] }); teil('d', new THREE.SphereGeometry(0.1), '#c02010', { an: 'c', ort: [0, 0, 0] })\n}\n"
  const film = async (n, tut) => { ding(n, kopf + "export function stelle(t, { teile }) {\n  if (t < 0.5) return\n" + tut + "}"); const s = await oeffne(szene(n, { b: { form: 'code.' + n, text: 'a sign' } }, { kamera: { schluessel: [{ ort: [0, 0.7, -3], ziel: [0, 0.5, 0], mm: 35 }] } })); const r = await rendere(s, join(dir, n), { farbvideo: true }); assert.deepEqual(r.befunde.filter((x) => x.stufe === 'fehler'), []); return (i, x) => hell(join(dir, n), i, [x - 8, 110, 16, 16]) }
  const orte = [70, 120, 170].map((x) => Math.round(x * 256 / 240))
  const blau = await film('faerbt', "  teile.a.material.color.set('#1030c0'); eigen.color.set('#1030c0'); teile.c.material.color.set('#1030c0')\n")
  for (const x of orte) { const [r, , b] = blau(4, x), [r2, , b2] = blau(20, x); assert.ok(r > 1.5 * b && b2 > 1.5 * r2, x + ': ' + JSON.stringify([blau(4, x), blau(20, x)])) }
  const weg = await film('blendet', "  teile.a.material.opacity = 0; eigen.opacity = 0; teile.c.material.opacity = 0.3\n")
  const punkte = (i) => gunzipSync(readFileSync(join(dir, 'blendet/masken.u8.gz'))).subarray(i * 65536, (i + 1) * 65536).reduce((n, x) => n + (x ? 1 : 0), 0)
  assert.ok(punkte(20) < 0.45 * punkte(4) && punkte(20) > 0.2 * punkte(4), 'mask: ' + [punkte(4), punkte(20)])
  assert.ok(weg(4, orte[0])[0] > 1.5 * weg(20, orte[0])[0] || weg(4, orte[0])[0] > weg(4, orte[0])[2] + 40, JSON.stringify([weg(4, orte[0]), weg(20, orte[0])]))
  assert.notDeepEqual(weg(4, orte[2]).map(Math.round), weg(20, orte[2]).map(Math.round), 'also hides with an engine pattern')
})
test('sluggish motion is rejected with time per frame instead of computing for minutes', { timeout: 60000 }, async () => {
  await scheitert(ding('zaeh', "let x = 0\n" + KASTEN + "}\nexport function stelle(t, { teile }) { for (let i = 0; i < 2.5e8; i++) x = (x * 31 + i) % 1009; teile.kasten.rotation.y = t }"), /dinge\/zaeh\.js: stelle\(t\) takes [\d.]+ s per frame, at most 0\.25/)
})
test('numbers in any notation, but no arithmetic behind the list', async () => {
  const liest = (z) => liesDing('zahl', 'export const mass = ' + z + '\nexport function baue() {}').then((d) => d.mass)
  assert.deepEqual(await liest('[+1, 1., .5]'), [1, 1, 0.5]); assert.deepEqual(await liest('[1e-2, 2.50, 3]'), [0.01, 2.5, 3])
  await assert.rejects(liest('[1, 1, 1].map((x) => 2 * x)'), /only numbers/); await assert.rejects(liest('[1, - .5, 1]'), /not a size/)
})