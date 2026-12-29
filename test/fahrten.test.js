// Camera building blocks (src/szene/fahrten.js) and the body of the camera.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lade } from '../src/szene/format.js'
import { ARTEN, GROESSEN, WINKEL, SEITEN, VERLAEUFE, SENSOR, alsText, bahnen, nahRuhe } from '../src/szene/fahrten.js'
import { Koerper } from '../src/szene/kamerakoerper.js'

const RAD = Math.PI / 180
const objekte = () => ({
  m: { form: 'person.man', tags: [{ text: 'a man' }] },
  f: { form: 'person.woman', ort: [0, 0, -3], blick: 180, tags: [{ text: 'a woman' }] },
  g: { form: 'person.man', weg: [{ t: 0, ort: [3, 0, 3] }, { t: 3, ort: [3, 0, -1], halten: 0.5 }, { t: 6, ort: [-1, 0, -2] }] },
  bus: { form: 'vehicle.bus', ort: [12, 0, -10], blick: 40 },
  tisch: { form: 'furniture.diningTable', ort: [-4, 0, 1] },
  tasse: { form: 'prop.cup', auf: 'tisch', ort: [-4, 0, 1] }
})
const roh = (fahrten, extra = {}) => ({ name: 'x', sekunden: 6, groesse: [768, 512], objekte: objekte(), kamera: { fahrten }, ...extra }) // 3:2 as in imBild
const gut = (fahrten, extra) => { const r = lade(roh(fahrten, extra)); assert.deepEqual(r.fehler, []); return r }
const schlecht = (fahrten, muster, extra) => { const r = lade(roh(fahrten, extra)); assert.equal(r.szene, null); assert.match(r.fehler.join('\n'), muster) }

/** Height of a world point in frame: 0 top, 1 bottom. Own pinhole camera, as the stage builds it. */
function imBild(k, p, A = 1.5) {
  const d = k.ziel.map((x, i) => x - k.ort[i]), pan = Math.atan2(-d[0], -d[2]), tilt = Math.atan2(d[1], Math.hypot(d[0], d[2]))
  const v = p.map((x, i) => x - k.ort[i]), rechts = v[0] * Math.cos(pan) - v[2] * Math.sin(pan), flach = -v[0] * Math.sin(pan) - v[2] * Math.cos(pan)
  const tief = flach * Math.cos(tilt) + v[1] * Math.sin(tilt), hoch = -flach * Math.sin(tilt) + v[1] * Math.cos(tilt), th = SENSOR / (2 * k.mm * A)
  return { x: rechts / tief / (th * A), y: (1 - hoch / tief / th) / 2, tief }
}
const T = 1.935, KOPF = [0, T, 0]

test('shot sizes: top of head and cut line sit in frame', () => {
  // [headroom, bottom edge above floor in m]
  const soll = { total: [0.28, 0], halbtotal: [0.09, 0], amerikanisch: [0.08, T * 0.27], halbnah: [0.09, T * 0.45], nah: [0.1, T * 0.66], gross: [0.07, T * 0.81] }
  for (const [g, [kr, unten]] of Object.entries(soll)) for (const mm of [28, 85]) {
    const k = gut([{ art: 'stand', motiv: 'm', groesse: g, mm, seite: 'vorn' }]).szene.kamera.schluessel[0]
    assert.ok(Math.abs(imBild(k, KOPF).y - kr) < 0.03, `${g} ${mm}: head top ${imBild(k, KOPF).y}`)
    if (g !== 'total' && g !== 'halbtotal') assert.ok(Math.abs(imBild(k, [0, unten, 0]).y - 1) < 0.04, `${g} ${mm}: edge ${imBild(k, [0, unten, 0]).y}`)
  }
})

test('size means distance times focal length, also from above, and depends on the frame format', () => {
  const lauf = (extra, groesse) => { const k = gut([{ art: 'stand', motiv: 'm', groesse: 'nah', mm: 50, ...extra }], groesse && { groesse }).szene.kamera.schluessel[0]; return Math.hypot(...k.ort.map((x, i) => x - k.ziel[i])) }
  for (const winkel of WINKEL) assert.ok(Math.abs(lauf({ winkel }) / lauf({}) - 1) < 0.08, winkel)
  assert.ok(Math.abs(lauf({ }, [512, 768]) / lauf({}) - (512 / 768) / 1.5) < 0.02)
})

test('vehicles: size applies at the bumper, not at the middle of the car', () => {
  const wagen = (form, extra) => gut([{ art: 'stand', motiv: 'w', ...extra }], { objekte: { w: { form, ort: [0, 0, 0] } } }).szene.kamera.schluessel[0]
  for (const [form, hoch, lang] of [['vehicle.sedan', 1.6, 4.6], ['vehicle.bus', 3.2, 12]]) for (const mm of [24, 50]) for (const seite of ['vorn', 'hinten']) {
    const k = wagen(form, { groesse: 'halbtotal', mm, seite }), z = lang / 2 * (seite === 'vorn' ? -1 : 1), anteil = imBild(k, [0, 0, z]).y - imBild(k, [0, hoch, z]).y
    assert.ok(Math.abs(k.ort[2]) - lang / 2 > 1 && Math.abs(anteil - 0.8) < 0.06, `${form} ${mm} ${seite}: ${anteil}, camera z ${k.ort[2]}`)
  }
  const oben = wagen('vehicle.bus', { groesse: 'halbtotal', mm: 24, winkel: 'vogel', seite: 'vorn' }), seitlich = wagen('vehicle.bus', { groesse: 'nah', mm: 24, seite: 'rechts' })
  assert.ok(oben.ort[1] > 5 && Math.abs(seitlich.ort[0]) > 1.26 + 0.5)
  // no jump after a fixed viewpoint
  const { szene, hinweise } = gut([{ art: 'stand', motiv: 'w', groesse: 'halbtotal', seite: 'vorn' }, { art: 'heran', verlauf: 'gleich' }], { objekte: { w: { form: 'vehicle.van' } } })
  assert.deepEqual(hinweise.filter((h) => h.startsWith('kamera')), []); assert.ok(knick(szene.kamera.schluessel).weg < 1)
})

test('thirds and lead room', () => {
  const x = (platz, seite = 'vorn') => imBild(gut([{ art: 'stand', motiv: 'm', groesse: 'nah', platz, seite }]).szene.kamera.schluessel[0], [0, 1.6, 0]).x
  assert.ok(Math.abs(x('links') + 1 / 3) < 0.04 && Math.abs(x('rechts') - 1 / 3) < 0.04 && Math.abs(x('mitte')) < 0.02)
  // camera right of the figure: it looks right on screen, so it belongs in the left third, and vice versa
  const nase = [0, 1.8, -0.3]
  for (const seite of ['rechts', 'links']) {
    const k = gut([{ art: 'stand', motiv: 'm', groesse: 'nah', platz: 'blickraum', seite }]).szene.kamera.schluessel[0]
    assert.ok((imBild(k, nase).x - imBild(k, [0, 1.8, 0]).x) * imBild(k, [0, 1.8, 0]).x < 0, seite)
  }
})

test('following keeps distance and side, the track follows paths', () => {
  const { szene } = gut([{ art: 'verfolgen', motiv: 'g', groesse: 'halbnah' }]), bahn = bahnen(szene)('g')
  const d = szene.kamera.schluessel.map((k) => { const p = bahn(k.t); return Math.hypot(k.ort[0] - p.x, k.ort[2] - p.z) })
  assert.ok(Math.max(...d) - Math.min(...d) < 0.01)
  const k = szene.kamera.schluessel[24], p = bahn(1), vor = bahn(1.2)
  assert.ok((vor.x - p.x) * (k.ort[0] - p.x) + (vor.z - p.z) * (k.ort[2] - p.z) < 0, 'behind the figure')
})

test('close in front of a running figure: the head bobs only a third as much in frame, far away the camera stays calm', () => {
  // runs 3.5 m/s, the head goes up and down 3 cm at 2.8 steps per s
  const kopf = (t) => [0, 1.62 + 0.03 * Math.sin(2 * Math.PI * 2.8 * t), -3.5 * t], bilder = Array.from({ length: 121 }, (_, i) => { const [x, y, z] = kopf(i / 30); return [[x, 0.95, z], [x - 0.18, 1.4, z], [x + 0.18, 1.4, z], [x, y, z], [x, y + 0.2, z]] })
  const bewegungen = { g: { fps: 30, namen: ['Hips', 'LeftArm', 'RightArm', 'Head', 'HeadEnd'], positionen: bilder } }
  const lauf = (motiv, groesse, mit) => {
    const { szene, fehler } = lade({ name: 'x', sekunden: 4, groesse: [1152, 640], objekte: { g: { form: 'person.woman', weg: [{ t: 0, ort: [0, 0, 0], gang: 'run', durch: true }, { t: 4, ort: [0, 0, -14], gang: 'run', durch: true }] } }, kamera: { halterung: 'handheld', staerke: 0.5, fahrten: [{ art: 'vorweg', motiv, groesse, mm: 40 }] } }, { bewegungen }), ks = szene.kamera.schluessel
    assert.deepEqual(fehler, [])
    const hand = new Koerper('handheld', 1, 'x').laufe(ks.map((k) => k.ort), 1 / 24), hoch = [], ort = []
    for (const k of ks.slice(12, -12)) {
      const h = mit ? hand.offsetAt(k.t, 0.5 * nahRuhe(k), k.mm) : { dx: 0, dy: 0, dz: 0, dtilt: 0 }, d = [h.dx, h.dy, h.dz], D = Math.hypot(...k.ziel.map((x, i) => x - k.ort[i]))
      hoch.push(imBild({ ...k, ort: k.ort.map((x, i) => x + d[i]), ziel: k.ziel.map((x, i) => x + d[i] + (i === 1 ? D * h.dtilt : 0)) }, kopf(k.t), 1.8).y * 640); ort.push(k.ort[1])
    }
    const weg = (l) => l.slice(1).reduce((s, x, i) => s + Math.abs(x - l[i]), 0) / (l.length - 1) / 2 // half shutter
    return { weg: weg(hoch), kamera: weg(ort), hub: 0.03 * 4 * 2.8 / 48 * 640 / (SENSOR / (40 * 1.8) * Math.hypot(...ks[40].ziel.map((x, i) => x - ks[40].ort[i]))) }
  }
  for (const motiv of ['g', 'g.kopf']) {
    const nah = lauf(motiv, 'gross'), ganz = lauf(motiv, 'gross', true), fern = lauf(motiv, 'halbtotal')
    assert.ok(nah.weg / nah.hub > 0.25 && nah.weg / nah.hub < 0.45, `${motiv}: ${nah.weg} of ${nah.hub} pixels per exposure`)
    assert.ok(ganz.weg < 0.75 * nah.hub, `${motiv} handheld: ${ganz.weg} of ${nah.hub}`)
    assert.ok(fern.kamera < 0.5 * nah.kamera, `${motiv} far: ${fern.kamera} vs ${nah.kamera}`)
  }
  const bei = (d) => nahRuhe({ ort: [0, 1.5, d], ziel: [0, 1.5, 0] })
  assert.ok(bei(1) === 0.4 && bei(4) === 1 && nahRuhe({ ort: [0, 1, 1], ziel: 'g' }) === 1)
})

test('dolly zoom: the subject keeps its size, focal length and distance change', () => {
  const ks = gut([{ art: 'dollyzoom', motiv: 'm', groesse: 'halbnah', mm: [24, 100], seite: 'vorn' }]).szene.kamera.schluessel
  const h = ks.map((k) => imBild(k, [0, 1.2, 0]).y - imBild(k, KOPF).y)
  assert.ok(Math.max(...h) / Math.min(...h) < 1.03)
  assert.ok(ks.at(-1).ort[2] / ks[0].ort[2] < -0 || Math.abs(ks.at(-1).ort[2] / ks[0].ort[2]) > 3.5)
})

/** Largest velocity jump between two frames (m/s and degrees/s) */
function knick(ks) {
  const v = [], w = []
  for (let i = 1; i < ks.length; i++) {
    const blick = (k) => { const d = k.ziel.map((x, j) => x - k.ort[j]), l = Math.hypot(...d); return d.map((x) => x / l) }
    v.push(ks[i].ort.map((x, j) => (x - ks[i - 1].ort[j]) * 24)); w.push(blick(ks[i]).map((x, j) => (x - blick(ks[i - 1])[j]) * 24 / RAD))
  }
  const sprung = (r) => Math.max(...r.slice(1).map((q, i) => Math.hypot(...q.map((x, j) => x - r[i][j]))))
  return { weg: sprung(v), dreh: sprung(w) }
}

test('transitions without kink, even with even easing', () => {
  const folge = [
    { art: 'heran', motiv: 'm', groesse: ['total', 'halbnah'], verlauf: 'gleich' },
    { art: 'umkreisen', grad: 100, verlauf: 'gleich' },
    { art: 'zurueck', groesse: 'halbtotal', verlauf: 'gleich' }
  ]
  const { szene, hinweise } = gut(folge), k = knick(szene.kamera.schluessel)
  assert.deepEqual(hinweise.filter((h) => h.startsWith('kamera')), [])
  // without blending at the borders: 3.7 m/s and 50°/s jump from one frame to the next
  assert.ok(k.weg < 0.65 && k.dreh < 10, JSON.stringify(k))
})

test('after a standing camera it continues without a jump', () => {
  for (const art of ['stand', 'schwenk', 'schulter', 'pov']) {
    const erster = { stand: { art, motiv: 'm', platz: 'rechts', winkel: 'tief' }, schwenk: { art, motiv: 'm', nach: 'f' }, schulter: { art, motiv: 'f', ueber: 'm' }, pov: { art, motiv: 'm', nach: 'f' } }[art]
    const { szene } = gut([erster, { art: 'heran', verlauf: 'gleich' }]), k = knick(szene.kamera.schluessel)
    assert.ok(k.weg < 1 && k.dreh < 12, art + JSON.stringify(k))
  }
})

test('times: dauer, bis, moment, share the rest', () => {
  const b = (fahrten) => gut(fahrten, { momente: { knall: 2 } }).szene.kamera.schluessel
  const ks = b([{ art: 'stand', motiv: 'm', bis: 'knall' }, { art: 'reissschwenk', nach: 'f' }, { art: 'stand' }])
  assert.deepEqual(ks[40].ziel, ks[0].ziel)
  assert.notDeepEqual(ks[58].ziel, ks[0].ziel)
  assert.ok(Math.hypot(...ks[70].ziel.map((x, i) => x - ks.at(-1).ziel[i])) < 0.02, 'after the whip pan the view holds, apart from settling')
  assert.equal(ks.length, 145)
  schlecht([{ art: 'stand', motiv: 'm', dauer: 7 }], /does not fit in time/)
  schlecht([{ art: 'stand', motiv: 'm', dauer: 6 }, { art: 'heran' }], /does not fit in time/)
  schlecht([{ art: 'stand', motiv: 'm', bis: 'nie' }], /moment/)
})

test('wrong inputs are named', () => {
  schlecht([], /at least/)
  schlecht([null], /must be an object/)
  schlecht([{ art: 'zoomen', motiv: 'm' }], /art:/)
  schlecht([{ art: 'heran' }], /motiv/)
  schlecht([{ art: 'heran', motiv: 'niemand' }], /known/)
  schlecht([{ art: 'heran', motiv: 'm', groese: 'nah' }], /unknown/)
  schlecht([{ art: 'heran', motiv: 'm', groesse: ['nah'] }], /groesse/)
  schlecht([{ art: 'heran', motiv: 'm', winkel: 120 }], /winkel/)
  schlecht([{ art: 'heran', motiv: 'm', grad: 90 }], /only with/)
  schlecht([{ art: 'schwenk', motiv: 'm' }], /nach/)
  schlecht([{ art: 'schulter', motiv: 'm' }], /ueber/)
  schlecht([{ art: 'enthuellen', motiv: 'm' }], /hinter/)
  schlecht([{ art: 'pov', motiv: 'bus' }], /person/)
  assert.match(lade({ ...roh([]), kamera: { fahrten: [{ art: 'stand', motiv: 'm' }], schluessel: [] } }).fehler.join(), /not together/)
  const s = roh([{ art: 'verfolgen', motiv: 's' }]); s.objekte.s = { form: 'skelett', bewegung: 'a.json' }
  assert.match(lade(s).fehler.join(), /skelett/)
})

test('pov: an inherited subject must be a person too', () => {
  for (const motiv of [['m', 'f'], [1, 1, 1], 'bus']) schlecht([{ art: 'stand', motiv }, { art: 'pov' }], /fahrten\[1\]\.motiv: for pov the person/)
  schlecht([{ art: 'stand', motiv: 'm' }, { art: 'schwenk', nach: 'bus' }, { art: 'pov' }], /fahrten\[2\]\.motiv/)
  schlecht([{ art: 'pov', motiv: 'm', nach: ['f', 'bus'] }, { art: 'stand' }, { art: 'pov' }], /fahrten\[2\]\.motiv/)
  gut([{ art: 'stand', motiv: 'm' }, { art: 'pov' }])
  gut([{ art: 'stand', motiv: 'bus' }, { art: 'schwenk', nach: 'f' }, { art: 'pov' }])
})

test('with tempo the last key ends at the end, the output can be read back', () => {
  for (let faktor = 0.3; faktor < 5; faktor += 0.17) {
    const extra = { sekunden: 4, tempo: [{ von: 1, bis: 3, faktor }], objekte: { m: objekte().m } }
    const { szene } = gut([{ art: 'heran', motiv: 'm' }], extra), ks = szene.kamera.schluessel
    assert.ok(ks.at(-1).t <= szene.handlung + 1e-6 && ks.at(-1).t > ks.at(-2).t, `${faktor}: ${ks.at(-1).t} past ${szene.handlung}`)
    for (const raster of [0, 0.5]) assert.deepEqual(lade({ ...roh([], extra), kamera: JSON.parse(alsText(szene.kamera, raster)) }).fehler, [], String(faktor))
  }
})

test('output as keys gives the same camera again', () => {
  const { szene } = gut([{ art: 'kran', motiv: 'm' }]), neu = JSON.parse(alsText(szene.kamera))
  const zurueck = lade({ ...roh([]), kamera: neu })
  assert.deepEqual(zurueck.fehler, [])
  for (const [i, k] of zurueck.szene.kamera.schluessel.entries()) assert.deepEqual(k.ort, szene.kamera.schluessel[i].ort)
  assert.ok(JSON.parse(alsText(szene.kamera, 1)).schluessel.length < 10)
})

test('random sequences: always finite, valid keys', () => {
  let n = 7
  const z = () => (n = (n * 48271) % 2147483647) / 2147483647, aus = (l) => l[Math.floor(z() * l.length)]
  const motive = ['m', 'f', 'g', 'bus', 'tasse', ['m', 'f'], [1, 1, 1]]
  for (let lauf = 0; lauf < 250; lauf++) {
    const fahrten = Array.from({ length: 1 + Math.floor(z() * 4) }, (_, i) => {
      const art = aus(ARTEN), f = { art }
      if (!i || z() < 0.3) f.motiv = art === 'pov' ? aus(['m', 'f', 'g']) : aus(motive)
      if (art === 'pov') f.motiv = aus(['m', 'f', 'g'])
      for (const [k, werte, p] of [['groesse', GROESSEN, 0.5], ['winkel', WINKEL, 0.4], ['seite', Object.keys(SEITEN), 0.4]]) if (z() < p) f[k] = z() < 0.3 ? [aus(werte), aus(werte)] : aus(werte)
      if (z() < 0.2) f.mm = 8 + Math.floor(z() * 292)
      if (z() < 0.3) f.platz = aus(['links', 'mitte', 'rechts', 'blickraum'])
      if (z() < 0.3) f.verlauf = aus(VERLAEUFE)
      if (art === 'schwenk' || art === 'reissschwenk') z() < 0.5 ? f.grad = 90 : f.nach = aus(motive)
      if (art === 'pov' && z() < 0.5) f.nach = aus(['f', 'bus', 'tasse'])
      if (art === 'schulter') f.ueber = aus(['m', 'f', 'g'])
      if (/huellen$/.test(art)) f.hinter = aus(['bus', 'tisch', 'f'])
      if (art === 'vorbei') { f.an = aus(['bus', 'tisch', 'f']); f.seite = aus(['links', 'rechts']) }
      if (z() < 0.15) f.groesse = +(0.05 + 5 * z()).toFixed(2)
      return f
    })
    const r = lade(roh(fahrten))
    assert.deepEqual(r.fehler, [], JSON.stringify(fahrten))
    for (const k of r.szene.kamera.schluessel) assert.ok([...k.ort, ...k.ziel, k.mm, k.rollen].every(Number.isFinite) && k.ort[1] >= 0.1 && k.mm >= 8 && k.mm <= 300, JSON.stringify([fahrten, k]))
  }
})

test('position in the block as in the engine, also with curves, holds and attachments', async () => {
  const { mitBuehne } = await import('../src/engine/lauf.js')
  const szene = gut([{ art: 'stand', motiv: 'm' }]).szene
  szene.objekte.g.weg[1].ueber = [[5, 0, 1]]
  Object.assign(szene.objekte.f, { an: 'g', ort: [1, 0, 0.5] })
  const zeiten = [0, 0.4, 1.3, 2.9, 3.2, 4.7, 6]
  const engine = await mitBuehne({ szene, bewegungen: {} }, (seite) => seite.evaluate((ts) => ts.map((t) => window.regie.lage(t)), zeiten))
  const bahn = bahnen(szene)
  zeiten.forEach((t, i) => { for (const id of ['g', 'f']) { const p = bahn(id)(t), e = engine[i][id].ort; assert.ok(Math.hypot(p.x - e[0], p.z - e[2]) < 0.02, `${id} at ${t}: ${p.x},${p.z} vs ${e}`) } })
})

const kind = (kamera, groesse = [640, 1152], weg = '0 0 0 run durch | 3 0 10.5 run durch') => { const r = lade({ name: 'x', sekunden: 3, groesse, objekte: { p: { form: 'person.child', weg } }, kamera }); assert.deepEqual(r.fehler, []); return r }
test('vorweg portrait with a wide angle: feet and top of head in frame, an arm\'s length away', () => {
  const { szene } = kind('vorweg p halbtotal 24mm tief'), b = bahnen(szene)('p')
  for (const k of szene.kamera.schluessel.slice(12)) { const p = b(k.t), y = (h) => imBild(k, [p.x, p.y + h, p.z], 640 / 1152).y; assert.ok(y(0) < 1 && y(p.hoch) > 0, k.t + ': ' + y(0) + ' ' + y(p.hoch)) }
  const nah = kind('vorweg p halbtotal>halbnah 24mm').szene, q = bahnen(nah)('p')
  for (const k of nah.kamera.schluessel) { const p = q(k.t); assert.ok(Math.hypot(k.ort[0] - p.x, k.ort[2] - p.z) > 0.6, 'too close at ' + k.t) }
  assert.ok(nah.kamera.schluessel.at(-1).mm > 35, 'the size comes from the focal length')
})
test('stand: who walks past and stops is shown from the front there; who walks away gives a note', () => {
  const { szene, hinweise } = kind('stand p halbnah>nah 40mm vorn_links', undefined, '0 0 0 run durch | 1 0 3.5 run | 3 0 3.5 stand'), k = szene.kamera.schluessel.at(-1), p = bahnen(szene)('p')(3)
  const seite = Math.atan2(k.ort[0] - p.x, k.ort[2] - p.z) - p.kurs - Math.PI
  assert.ok(Math.abs(Math.abs(Math.atan2(Math.sin(seite), Math.cos(seite))) - Math.PI / 4) < 0.2, 'side ' + seite); assert.ok(!hinweise.some((h) => /from behind/.test(h)))
  assert.ok(kind('stand p halbnah 40mm vorn_links').hinweise.some((h) => /"p" is seen from behind \d+ % of the time/.test(h)))
  assert.ok(!kind('stand p halbnah 40mm hinten').hinweise.some((h) => /from behind/.test(h)))
})
/** Measure scenes on the real stage, all in one browser: per scene the values at n times. */
const miss = async (szenen, n = 9) => (await import('../src/engine/lauf.js')).mitBuehne({ szene: szenen[0], bewegungen: {} }, async (seite) => {
  const aus = []; for (const s of szenen) aus.push(await seite.evaluate(([s, ts]) => { window.regie.baue(s, {}); return ts.map((t) => window.regie.messe(t).objekte) }, [s, Array.from({ length: n }, (_, i) => i * s.dauer * 0.98 / (n - 1))])); return aus
})
test('stage: the child never loses its head in vorweg or from the side, even running, low and wide', async () => {
  const geht = '0 0 0 walk durch | 3 0 4.2 walk durch', faelle = [18, 24, 35].flatMap((mm) => ['tief', 'froschperspektive', ''].flatMap((w) => [[`vorweg p halbtotal ${mm}mm ${w}`], [`vorweg p halbtotal ${mm}mm ${w}`, undefined, geht]]))
  faelle.push(['begleiten p halbnah 24mm'], ['vorweg p nah 24mm', undefined, geht], ['vorweg p nah 35mm', [1152, 640], geht])
  const r = await miss(faelle.map((x) => kind(...x).szene))
  r.forEach((ms, i) => { const fehlt = Math.max(...ms.map((m) => m.p.anschnitt?.fehlt ?? 1)); assert.ok(fehlt < (/ nah/.test(faelle[i][0]) ? 0.2 : 0.06), `${faelle[i].join(' ')}: ${Math.round(fehlt * 100)} % of the head missing`) })
})
const jagd = (kamera, groesse = [640, 1152]) => { const r = lade({ name: 'x', sekunden: 6, groesse, objekte: { frau: { form: 'person.woman', weg: '0 0 1 run durch | 6 0 -20 run durch' }, hund: { form: 'animal.dog', weg: '0 0.5 -2 run durch | 6 0.5 -22 run durch' } }, kamera }); assert.deepEqual(r.fehler, []); return r.szene }
test('"a+b" shows both: verfolgen from behind, begleiten and vorweg portrait, head and feet', async () => {
  const saetze = ['verfolgen hund+frau halbtotal 24mm hoch', 'begleiten hund+frau halbtotal 28mm vorn_rechts hoch', 'vorweg hund+frau halbtotal 24mm tief', 'umkreisen hund+frau halbtotal 28mm'], r = await miss(saetze.map((s) => jagd(s)))
  r.forEach((ms, i) => { for (const m of ms) for (const id of ['frau', 'hund']) assert.ok((i === 3 || m[id].bild > 0.0005) && m[id].imBild > (i === 1 ? 0.85 : 0.5) && !(m[id].anschnitt?.fehlt > 0.05), `${saetze[i]}: ${id} ${m[id].imBild} ${m[id].anschnitt?.fehlt}`) })
  const k = jagd(saetze[0]).kamera.schluessel[24]; assert.ok(k.ort[2] > k.ziel[2], 'verfolgen stands behind both')
  assert.deepEqual(jagd('begleiten hund+frau halbtotal').kamera.zusammen, [{ ids: ['hund', 'frau'], ganz: true, von: 0, bis: 6 }]); assert.deepEqual(jagd('begleiten frau halbtotal').kamera.zusammen, [])
})
test('"a+b" follows calmly: the view does not jump when now one and now the other holds the edge', () => {
  for (const satz of ['verfolgen hund+frau halbtotal 24mm hoch', 'vorweg hund+frau halbtotal>nah 24mm', 'umkreisen hund+frau halbtotal']) {
    const ks = jagd(satz).kamera.schluessel, w = ks.map((k) => { const d = k.ziel.map((x, j) => x - k.ort[j]), l = Math.hypot(...d); return d.map((x) => x / l) }), v = w.slice(1).map((x, i) => x.map((y, j) => (y - w[i][j]) * 24 / RAD))
    const ruck = Math.max(...v.slice(1).map((x, i) => Math.hypot(...x.map((y, j) => y - v[i][j])))); assert.ok(ruck < 9, `${satz}: ${ruck}°/s frame to frame`)
  }
})