// Head parts (nose, hair) and "sicht" in auftrag.json.
import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { oeffne, mitBuehne, rendere } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-sicht-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
let nr = 0
const tags = [{ text: 'a thing' }]
const szene = (objekte, ort = [0, 1.5, 5], ziel = [0, 1, 0]) => ({ name: 'probe', leben: 0, sekunden: 0.5, groesse: [384, 256], objekte, kamera: { schluessel: [{ ort, ziel, mm: 35 }] } })
const oeffneSzene = (s) => { const p = join(ordner, `s${nr++}.json`); writeFileSync(p, JSON.stringify(s)); return oeffne(p) }
const sicht = async (s) => { const o = await oeffneSzene(s); return mitBuehne(o, (seite) => seite.evaluate(() => window.regie.sicht(0))) }
const mensch = (mehr = {}) => ({ form: 'person.man', tags, ...mehr })
/** Tests the simple figure instead of the real body: only it has a nose, hair cap and tinted clothes. */
const alsPuppe = (tu) => async () => { process.env.REGIE_PUPPEN = '1'; try { await tu() } finally { delete process.env.REGIE_PUPPEN } }
const nahe = (ist, soll, wo, spiel = 1) => assert.ok(Math.abs(((ist - soll + 540) % 360) - 180) <= spiel, `${wo}: ${ist} instead of ${soll}`)

/** Standing skeleton, heading in degrees as for shapes (0 = -z). Without shoulders only the walking direction remains. */
function skelett(name, grad, { schultern = true, gang = 0, ganz = false } = {}) {
  const w = grad * Math.PI / 180, vorn = [-Math.sin(w), -Math.cos(w)], rechts = [Math.cos(w), -Math.sin(w)]
  const teile = [['Hips', -1, 0, 1], ['Neck', 0, 0, 1.5], ['Head', 1, 0, 1.6], ['LeftFoot', 0, -0.1, 0.05], ['RightFoot', 0, 0.1, 0.05], ...(schultern ? [['LeftArm', 1, -0.2, 1.45], ['RightArm', 1, 0.2, 1.45]] : []), ...(ganz ? [['LeftForeArm', 5, -0.23, 1.17], ['RightForeArm', 6, 0.23, 1.17], ['LeftHand', 5, -0.25, 0.9], ['RightHand', 6, 0.25, 0.9], ['LeftLeg', 0, -0.1, 0.93], ['RightLeg', 0, 0.1, 0.93], ['LeftShin', 0, -0.1, 0.5], ['RightShin', 0, 0.1, 0.5]] : [])]; if (ganz) teile[1][0] = 'Neck1' // all joints: real body
  const positionen = Array.from({ length: 16 }, (_, i) => teile.map(([, , s, y]) => [rechts[0] * s + vorn[0] * gang * i / 30, y, rechts[1] * s + vorn[1] * gang * i / 30]))
  writeFileSync(join(ordner, name), JSON.stringify({ fps: 30, namen: teile.map((t) => t[0]), eltern: teile.map((t) => t[1]), positionen }))
  return { form: 'skelett', bewegung: name, tags }
}

// camera in front (+z) and at the side (+x): same figure turn, different angle in frame
const KAMERAS = [[[0, 1.5, 5], { 180: 0, '-90': 90, 90: -90, 0: 180 }], [[5, 1.5, 0], { '-90': 0, 0: 90, 180: -90, 90: 180 }]]

test('heading 0, 90, -90, 180 from two camera sides, shape and skeleton alike', async () => {
  for (const [ort, soll] of KAMERAS) for (const [grad, blick] of Object.entries(soll)) {
    const form = (await sicht(szene({ m: mensch({ blick: +grad }) }, ort))).m
    const sk = (await sicht(szene({ m: skelett(`s${grad}.json`, +grad) }, ort))).m
    nahe((await sicht(szene({ m: skelett(`g${grad}.json`, +grad, { ganz: true }) }, ort))).m.blick, blick, `real body ${grad} camera ${ort}`)
    nahe(form.blick, blick, `shape ${grad} camera ${ort}`); nahe(sk.blick, blick, `skeleton ${grad} camera ${ort}`)
    assert.ok(Math.abs(form.kopf[0] - 0.5) < 0.01 && form.kopf[2] > 0.03 && form.bis === 1, JSON.stringify(form))
  }
})
test('the angle is to the line of sight, not the frame centre; the head joint counts', async () => {
  const s = await sicht(szene({ rand: mensch({ ort: [2, 0, 0], blick: 180 }), kopf: mensch({ ort: [-1, 0, 0], blick: 180, gelenke: { headY: 90 } }) }, [0, 1.5, 5], [0, 1.5, 0]))
  nahe(s.rand.blick, Math.atan2(2, 5) * 180 / Math.PI, 'at the edge')
  nahe(s.kopf.blick, 90 - Math.atan2(1, 5) * 180 / Math.PI, 'head turned')
})
test('skeleton without shoulders: walking direction, -z when standing', async () => {
  nahe((await sicht(szene({ m: skelett('lauf.json', -90, { schultern: false, gang: 1.5 }) }))).m.blick, 90, 'walks to +x', 4)
  nahe((await sicht(szene({ m: skelett('steht.json', 0, { schultern: false }) }))).m.blick, 180, 'stands')
})
test('out of frame or fully covered: null; crop: bis; things have no field', async () => {
  const s = await sicht(szene({ weg: mensch({ ort: [30, 0, 0] }), da: mensch(), kiste: { form: 'prop.crate', ort: [1, 0, 0], tags } }))
  assert.equal(s.weg, null); assert.ok(s.da && !('kiste' in s))
  assert.equal((await sicht(szene({ m: mensch({ ort: [0, 0, -3] }), wand: { form: 'prim.cube', groesse: 3, ort: [0, 0, 1], tags } }))).m, null)
  const nah = (await sicht(szene({ m: mensch({ blick: 180 }) }, [0, 1.6, 1.2], [0, 1.6, 0]))).m
  assert.ok(nah.bis > 0.1 && nah.bis < 0.5 && nah.kopf[2] > 0.2, JSON.stringify(nah))
})
test('the nose sticks out past the head in the mask, in viewing direction', alsPuppe(async () => {
  for (const [grad, seite] of [[-90, 1], [90, -1]]) {
    const o = await oeffneSzene(szene({ m: mensch({ blick: grad }) }, [0, 1.7, 1.4], [0, 1.6, 0]))
    const [k, roh] = await mitBuehne(o, (p) => p.evaluate(() => [window.regie.sicht(0).m.kopf, window.regie.bild(0, ['masken']).masken]))
    const m = Buffer.from(roh, 'base64'), x = k[0] * 384, y = k[1] * 256, r = k[2] * 256 / 2
    let links = x, rechts = x
    for (let zeile = Math.round(y - r / 2); zeile < y + r / 2; zeile++) for (let s = 0; s < 384; s++) if (m[zeile * 384 + s]) { links = Math.min(links, s); rechts = Math.max(rechts, s) }
    const vor = seite > 0 ? rechts - x : x - links
    assert.ok(vor > r * 1.2, `nose missing at ${grad}: ${vor} to ${r}`)
  }
}))
test('auftrag.json: sicht per person, two runs bit-identical', async () => {
  const s = szene({ a: mensch({ weg: [{ t: 0, ort: [-1, 0, 0] }, { t: 0.5, ort: [-0.5, 0, 0] }] }), b: skelett('b.json', 45), c: mensch({ ort: [30, 0, 0] }), e: { ...skelett('e.json', 45, { ganz: true }), besetzung: 'woman, 30, dark brown bob, red coat, blue jeans, white sneakers' }, d: { form: 'prop.crate', tags } })
  const lauf = async () => { const z = join(ordner, `r${nr++}`), b = await rendere(await oeffneSzene(s), z); return [b.bildsumme, readFileSync(join(z, 'auftrag.json'), 'utf8'), gunzipSync(readFileSync(join(z, 'masken.u8.gz')))] }
  const x = await lauf(), y = await lauf(), { a, b, c, d, e } = Object.fromEntries(JSON.parse(x[1]).objekte.map((o) => [o.id, o]))
  assert.deepEqual(x, y)
  assert.ok(a.sicht && b.sicht && e.sicht && c.sicht === null && !('sicht' in d), x[1])
})

// ---------- Hair ----------
/** Clay along a horizontal line across the figure, dy in head radii below the head centre. */
const zeile = (o, dy) => mitBuehne(o, (p) => p.evaluate(async (dy) => {
  const im = new Image(), k = window.regie.sicht(0).m.kopf; im.src = 'data:image/png;base64,' + window.regie.bild(0, ['clay']).clay; await im.decode()
  const m = atob(window.regie.bild(0, ['masken']).masken), c = document.createElement('canvas'), [w, h] = [im.width, im.height]; c.width = w; c.height = h
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const x0 = Math.round(k[0] * w), r = k[2] * h / 2, y = Math.round(k[1] * h + dy * r)
  return Array.from({ length: Math.round(2 * r) }, (_, i) => Math.round(x0 - r + i)).filter((x) => m.charCodeAt(y * w + x) === 1).map((x) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3))
}, dy))
const kopfnah = (mehr) => { const s = szene({ m: mensch({ blick: -90, ...mehr }) }, [0, 1.75, 1.1], [0, 1.72, 0]); s.groesse = [768, 512]; return s }
test('hair: no hard edge and no dark cap, colour selectable, default close to the head tone', alsPuppe(async () => {
  for (const haar of ['keins', 'kurz', 'schulterlang']) for (const dy of [-0.6, -0.4, -0.2]) {
    const l = (await zeile(await oeffneSzene(kopfnah({ haar })), dy)).map((p) => p[0]), innen = l.slice(4, -4), sprung = Math.max(...innen.slice(1).map((x, i) => Math.abs(x - innen[i])))
    assert.ok(innen.length > 60 && sprung < (haar === 'schulterlang' ? 40 : 14), [haar, dy, sprung].join(' ')); assert.ok(Math.min(...innen) > 45, haar + ' dark: ' + Math.min(...innen))
  }
  const rot = await zeile(await oeffneSzene(kopfnah({ haarfarbe: '#a02010' })), -0.6); assert.ok(rot.some(([r, , b]) => r > 1.6 * b), 'hair red'); assert.ok(rot.some(([r, , b]) => Math.abs(r - b) < 14), 'face neutral')
}))
test('"farbe" tints the clothes, head and neck stay neutral, for shape and skeleton', alsPuppe(async () => {
  for (const m of [mensch({ blick: 180, farbe: '#2040a0' }), { ...skelett('farbe.json', 180), farbe: '#2040a0' }]) {
    const s = szene({ m }, [0, 1.6, 2.2], [0, 1.5, 0]), l = await zeile(await oeffneSzene(s), 0.3); assert.ok(l.length > 5 && l.every(([r, , b]) => Math.abs(r - b) < 14), JSON.stringify(l.slice(0, 4)))
    const brust = await zeile(await oeffneSzene(s), 4); assert.ok(brust.some(([r, , b]) => b > 1.5 * r), 'clothes blue')
  }
}))
test('"farbe" tints the top on the real body too, the face stays as it is', async () => {
  const s = (farbe) => szene({ m: mensch({ blick: 180, ...farbe }) }, [0, 1.6, 2.2], [0, 1.5, 0]), blau = (l) => l.filter(([r, , b]) => b > 1.5 * r).length / l.length
  for (const [dy, soll] of [[4, 1], [0.3, 0]]) { const l = await zeile(await oeffneSzene(s({ farbe: '#2040a0' })), dy); assert.ok(l.length > 5 && Math.abs(blau(l) - soll) < 0.3, dy + ' ' + JSON.stringify(l.slice(0, 5))) }
})
test('hair from behind: differs from the front, long hair covers the neck; wrong values are explained', alsPuppe(async () => {
  const flaeche = async (mehr) => { const o = await oeffneSzene(kopfnah(mehr)); return mitBuehne(o, (p) => p.evaluate(() => { const m = atob(window.regie.bild(0, ['masken']).masken); let n = 0; for (let i = 0; i < m.length; i++) n += m.charCodeAt(i) === 1; return n })) }
  const [keins, kurz, lang] = [await flaeche({ haar: 'keins' }), await flaeche({}), await flaeche({ haar: 'schulterlang' })]; assert.ok(keins < kurz && kurz < lang, [keins, kurz, lang].join(' '))
  const von = async (blick) => (await zeile(await oeffneSzene(kopfnah({ blick })), -0.3)).map((p) => p[0]), [vorn, hinten] = [await von(180), await von(0)], mitte = (l) => { const m = l.slice(Math.floor(l.length * 0.3), Math.floor(l.length * 0.7)); return m.reduce((a, x) => a + x, 0) / m.length }
  assert.ok(mitte(hinten) < 0.93 * mitte(vorn), mitte(hinten) + ' ' + mitte(vorn))
  for (const [mehr, muster] of [[{ haar: 'lang' }, /haar: keins/], [{ haarfarbe: 'rot' }, /haarfarbe/]]) await assert.rejects(oeffneSzene(szene({ m: mensch(mehr) })), muster)
  await assert.rejects(oeffneSzene(szene({ m: { form: 'prop.crate', haar: 'kurz', tags } })), /only for people/)
}))
