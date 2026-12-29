// Human bodies (src/engine/koerper.js): size, gripping, clothes, hair.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as K from '../src/engine/koerper.js'
import { lies } from '../src/szene/besetzung.js'
import { qDreh } from '../src/engine/dynamik.js'

const kopf = JSON.parse(readFileSync(new URL('../vorrat/koerper/koerper.json', import.meta.url))), roh = gunzipSync(readFileSync(new URL('../vorrat/koerper/koerper.bin.gz', import.meta.url)))
const V = K.lies(kopf, roh.buffer.slice(roh.byteOffset, roh.byteOffset + roh.byteLength))
const mensch = (zeile, form) => { const b = lies(zeile, form); return K.baueKoerper(V, { ...b, saat: 5 }) }, ruhe = (k) => ({ dreh: Array(k.J).fill(null).map((_, i) => i ? [0, 0, 0, 1] : null), wurzel: [0, k.huefte, 0], boden: 0 })
const weg = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), palme = (k, s) => { const a = k.gelenkOrt(s + 'Hand'), b = k.gelenkOrt(s + 'HandMiddle2'); return a.map((x, i) => x + 0.85 * (b[i] - x)) }
const leib = async () => { const L = await import('../src/engine/leib.js'); await L.vorrat({ kopf, daten: readFileSync(new URL('../vorrat/koerper/koerper.bin.gz', import.meta.url)).toString('base64'), bilder: {} }); return L }

test('every body: right size, feet on the floor, no broken points', () => {
  for (const [z, h] of [['slim woman, 28, dark brown ponytail, rust-red jacket, black trousers', 1.67], ['heavy man, 45, short black hair, suit', 1.8], ['old man, 74, white hair, grey coat, brown trousers', 1.8], ['girl, 8, long blonde hair, yellow t-shirt, blue jeans', null]]) {
    const k = mensch(z); if (h) assert.ok(Math.abs(k.hoehe - h) < 0.02, z + ' ' + k.hoehe)
    const M = ruhe(k); k.stelle(() => M, 0); let tief = 9; for (const m of k.netze) for (let i = 0; i < m.aus.length; i++) { assert.ok(Number.isFinite(m.aus[i]), z + ' ' + m.name); if (i % 3 === 1) tief = Math.min(tief, m.aus[i]) }
    assert.ok(Math.abs(tief) < 0.04, z + ' lowest point ' + tief)
  }
})
test('grabbing: the hand arrives, also on the floor, and half way at half strength', () => {
  const k = mensch('man, 30, short black hair, navy jacket, blue jeans'), M = new Float32Array(12 * k.J)
  for (const ziel of [[-0.35, 1.1, 0.4], [-0.3, 0.45, 0.45], [-0.2, 0.06, 0.4], [-0.5, 1.7, 0.2]]) { const h = ruhe(k); h.tritt = [[0.1, 0, 0], [-0.1, 0, 0]]; K.greife(k, h, M, 'Right', ziel, 1); k.gelenke(h, M); assert.ok(weg(palme(k, 'Right'), ziel) < 0.03, ziel + ' remainder ' + weg(palme(k, 'Right'), ziel)) }
  const h = ruhe(k); k.gelenke(h, M); const vor = palme(k, 'Left'); K.greife(k, h, M, 'Left', [0.3, 1.2, 0.4], 0); k.gelenke(h, M); assert.ok(weg(palme(k, 'Left'), vor) < 1e-6)
})
test('picking up through the whole sequence: hand on the thing, soles on the floor, free hand not in the floor', async () => {
  const L = await leib(), { Scene } = await import('three')
  for (const z of ['man, 30, short black hair, navy jacket, blue jeans', 'woman, 28, brown ponytail, red coat, black trousers', 'girl, 8, long blonde hair, yellow t-shirt, blue jeans']) for (const [seite, x] of [['Right', -0.15], ['Left', 0.15], ['Right', 0.12]]) {
    const l = L.ziehAn({ o: { besetzung: z, form: 'person.man', tags: [], groesse: 1 }, id: 'x', saat: 5 }, new Scene()), { k } = l, g = { seite, t: 1, ort: [x, 0.06, 0.3] }, steh = () => { const h = ruhe(k); h.tritt = [[0.1, 0, 0.06], [-0.1, 0, 0.06]]; h.dreh[k.V.nr.LeftFoot] = h.dreh[k.V.nr.RightFoot] = null; for (const [s, v] of [['Left', 1], ['Right', -1]]) for (const n of ['Arm', 'ForeArm', 'Hand']) h.dreh[k.V.nr[s + n]] = [0, 0, -v * 0.6, 0.8]; return h }
    L.tabelle(l, 2, steh, null, [g]); L.stelleLeib(l, 1); const wo = z.slice(0, 6) + seite + x, tief = (art) => k.netze.filter((m) => m.art === art).reduce((a, m) => m.aus.reduce((b, v, i) => i % 3 === 1 ? Math.min(b, v) : b, a), 9)
    assert.ok(g.rest < 0.03 && weg(palme(k, seite), g.ort) < 0.03, wo + ' remainder ' + g.rest); assert.ok(Math.abs(tief('schuh')) < 0.02, wo + ' sole ' + tief('schuh')); assert.ok(tief('haut') > -0.045, wo + ' skin ' + tief('haut'))
  }
})
test('all clothing fits: no hole in the arm, nobody topless', () => {
  for (const z of ['girl, 8, long blonde hair, yellow t-shirt, blue jeans', 'woman, 30, black bob, white t-shirt, blue shorts', 'woman, 40, brown bob, white blouse, black skirt', 'man, 30, short hair, white t-shirt, jeans', 'man, 50, bald, grey suit']) {
    const k = mensch(z), hand = Math.abs(k.gelenk[3 * V.nr.LeftHand]), da = new Set(), oben = k.netze.filter((m) => m.art === 'kleid').some((m) => m.zone.some((q) => q === 'oben')); assert.ok(oben, z)
    for (const m of k.netze) if (m.art === 'kleid' || m.art === 'haut') for (let i = 0; i < m.dreiecke.length; i += 3) { const e = [0, 1, 2].map((c) => 3 * m.dreiecke[i + c]), x = e.map((j) => Math.floor(m.ort[j] / (0.01 * k.mass))); if (m.ort[e[0] + 1] > k.gelenk[3 * V.nr.Spine1 + 1]) for (let j = Math.min(...x); j <= Math.max(...x); j++) da.add(j) }
    for (let x = -Math.floor(hand / (0.01 * k.mass)); x < hand / (0.01 * k.mass); x++) assert.ok(da.has(x), z + ' gap at x ' + (0.01 * x * k.mass).toFixed(2))
  }
})
test('the unreachable reports the remainder instead of bending', () => {
  const k = mensch('man, 30, short black hair, navy jacket, blue jeans'), h = ruhe(k), M = new Float32Array(12 * k.J), rest = K.greife(k, h, M, 'Right', [-3, 1, 0], 1); assert.ok(rest > 1.5); assert.ok(h.dreh.every((q) => !q || q.every(Number.isFinite)))
})
test('backpack straps lie on the body and do not reach onto the sleeves', () => {
  const b = lies('slim woman, 28, dark brown ponytail, rust-red jacket, black trousers'), k = K.baueKoerper(V, { ...b, gurte: true, saat: 3 }), g = k.netze.find((m) => m.name === 'gurte')
  assert.ok(g.n > 60); for (let i = 0; i < g.n; i++) assert.ok(Math.abs(g.ort[3 * i]) < 0.24 * k.mass, 'x ' + g.ort[3 * i])
  assert.ok(k.ruecken > 0.08 && k.ruecken < 0.25, String(k.ruecken))
})
test('backpack straps lie on the jacket and vanish behind the back at both ends', () => {
  for (const z of ['slim woman, 28, dark brown ponytail, rust-red jacket, black trousers', 'heavy man, 45, short black hair, grey t-shirt, blue jeans']) {
    const b = lies(z), k = K.baueKoerper(V, { ...b, gurte: true, saat: 3 }), g = k.netze.find((m) => m.name === 'gurte'), brust = k.gelenk[3 * V.nr.Chest + 2], punkte = (m) => Array.from({ length: m.n }, (_, i) => [0, 1, 2].map((c) => m.ort[3 * i + c])), stoff = k.netze.filter((m) => m.art === 'kleid' || m.art === 'haut').flatMap(punkte), P = punkte(g), je = P.length / 2
    for (const seite of [0, 1]) for (const p of [P[seite * je], P[(seite + 1) * je - 1]]) assert.ok(p[2] < brust - 0.4 * k.ruecken, z + ': end at z ' + (p[2] - brust).toFixed(3) + ', back ' + (-k.ruecken).toFixed(3))
    const weit = P.slice(0, je - 12).map((p) => Math.min(...stoff.map((q) => weg(p, q)))).sort((x, y) => y - x); assert.ok(weit[4] < 0.045 * k.mass, z + ': sticks out ' + weit.slice(0, 6).map((x) => x.toFixed(3))); assert.ok(Math.min(...P.map((p) => p[1])) < k.gelenk[3 * V.nr.Chest + 1] - 0.12 * k.mass, 'under the arm')
  }
})
test('hair: tied back no strand sticks out, open hair has few and the wind does not pull them horizontal', () => {
  const lose = (z) => mensch(z).netze.find((m) => m.name === 'straehnen')?.lose.reduce((a, x) => Math.max(a, x), 0) ?? 0
  assert.equal(lose('slim woman, 28, dark brown ponytail, rust-red jacket, black trousers'), 0); assert.ok(lose('woman, 30, brown bob, white blouse, black trousers') < 0.4)
})
test('teeth: bright in front, darker towards the back, but never black', async () => {
  const L = await leib(), { Scene } = await import('three'), l = L.ziehAn({ o: { besetzung: 'woman, 28, brown ponytail, red coat, black trousers', form: 'person.woman', tags: [], groesse: 1 }, id: 'x', saat: 5 }, new Scene()), i = l.k.netze.findIndex((m) => m.art === 'zahn'), m = l.k.netze[i], c = l.meshes[i].geometry.attributes.color.array
  const oben = Array.from({ length: m.n }, (_, j) => j).filter((j) => !m.unten[j] && !m.fleisch[j]).map((j) => c[4 * j]); assert.ok(Math.max(...oben) > 0.55 && Math.max(...oben) < 0.75, 'front ' + Math.max(...oben)); assert.ok(Math.min(...oben) >= 0.1, 'back ' + Math.min(...oben))
})
test('light on the head: the same no matter who was built first', () => {
  const eins = () => K.baueKoerper(V, { ...lies('man, 30, short black hair, navy jacket, blue jeans'), saat: 1 }).netze.filter((m) => m.hell).map((m) => m.hell), vorher = V.licht; assert.ok(eins().length > 1)
  V.licht = new Map(); const allein = eins(); V.licht = new Map(); K.baueKoerper(V, { ...lies('tall man, 35, bald, grey suit'), saat: 2 }); assert.equal(V.licht.size, 1, 'same build'); const danach = eins(); V.licht = vorher; assert.deepEqual(danach, allein)
})
test('thumb: closes towards the index finger when grabbing instead of sticking out', () => {
  const k = mensch('man, 45, short hair, white t-shirt, jeans'), M = new Float32Array(12 * k.J)
  for (const s of ['Left', 'Right']) { const luecke = (g) => { k.gelenke({ ...ruhe(k), dreh: [], lokal: K.finger(V, s, g) }, M); return weg(k.gelenkOrt(s + 'HandThumb3'), k.gelenkOrt(s + 'HandIndex3')) }; assert.ok(luecke(0.8) < 0.045 && luecke(0.8) < luecke(0), s + ' ' + luecke(0.8) + ' instead of ' + luecke(0)) }
})
test('bun: the hair sits on the head, nothing hangs into the neck', () => {
  const tief = (z) => { const k = mensch(z), m = k.netze.find((x) => x.art === 'haar'); return m.ort.reduce((a, y, i) => i % 3 === 1 ? Math.min(a, y) : a, 9) - k.gelenk[3 * V.nr.Neck1 + 1] }
  assert.ok(tief('woman, 60, grey ponytail, white blouse') < -0.05); assert.ok(tief('woman, 60, grey bun, white blouse') > -0.02, String(tief('woman, 60, grey bun, white blouse')))
})
test('shirt under dungarees: from the hips down only the trousers remain', () => {
  for (const z of ['man, 45, short hair, blue overalls, white t-shirt', 'heavy man, 45, short hair, blue overalls, grey sweater', 'woman, 30, brown bun, blue work overall, white blouse']) {
    const k = mensch(z), hemd = k.netze.find((m) => m.art === 'kleid' && m.name !== K.KLEIDUNG.latzhose), bauch = k.gelenk[3 * V.nr.Hips + 1]; let da = 0, oben = 0
    for (let i = 0; i < hemd.dreiecke.length; i += 3) { const y = [0, 1, 2].map((c) => 3 * hemd.dreiecke[i + c]); if (y.every((j) => Math.abs(hemd.ort[j]) < 0.3 * k.mass && hemd.ort[j + 1] < bauch)) da++; else oben++ }
    assert.ok(da <= 4 && oben > 300, z + ': ' + da + ' triangles below the hips, ' + oben + ' above')
  }
})
test('propped up: the hand lies flat on the floor and stays until the pose ends', async () => {
  const L = await leib(), { Scene } = await import('three'), l = L.ziehAn({ o: { besetzung: 'man, 30, short black hair, navy jacket, blue jeans', form: 'person.man', tags: [], groesse: 1 }, id: 'x', saat: 5 }, new Scene()), { k } = l
  const g = { seite: 'Right', t: 0.8, bis: 1.4, bei: () => [-0.17, 0, 0.4], hand: L.flacheHand('Right', Math.PI) }, steh = () => { const h = ruhe(k); h.tritt = [[0.1, 0, 0.06], [-0.1, 0, 0.06]]; for (const [n, j] of Object.entries(k.V.nr)) if (/Foot$|Hand[A-Z]/.test(n)) h.dreh[j] = null; return h }
  L.tabelle(l, 2, steh, null, [g]); for (const t of [0.8, 1.1, 1.4]) { L.stelleLeib(l, t); const [a, b] = ['RightHand', 'RightHandMiddle3'].map((n) => k.gelenkOrt(n)); assert.ok(a[1] < 0.09 && b[1] < 0.06 && b[2] > a[2] + 0.05, t + ' s: ' + a + ' ' + b) }
  assert.ok(g.rest < 0.05, 'remainder ' + g.rest)
})
test('expression: what already runs at the cut is on the face from the first frame', async () => {
  const L = await import('../src/engine/leib.js'), m = (von, t) => L.miene({ tags: [{ art: 'handlung', text: 'she laughs', von, bis: 2 }] }, t).miene.mouthSmileL ?? 0
  assert.ok(m(0, 0) > 0.8); assert.ok(m(0.5, 0.5) < 0.01 && m(0.5, 1) > 0.8 && m(0, 3) < 0.01)
})

test('jaw open: every tooth stays as it is, the upper row is still and shows under the lip', () => {
  for (const z of ['slim woman, 28, dark brown ponytail, rust-red jacket, black trousers', 'old man, 74, white hair, grey coat, brown trousers', 'girl, 8, long blonde hair, yellow t-shirt, blue jeans']) {
    const k = mensch(z), m = k.netze.find((x) => x.art === 'zahn'), vater = Array.from({ length: m.n }, (_, i) => i), w = (i) => { while (vater[i] !== i) i = vater[i]; return i }, gleich = new Map()
    m.quelle.forEach((q, i) => { if (gleich.has(q)) vater[w(i)] = w(gleich.get(q)); else gleich.set(q, i) }); for (let i = 0; i < m.dreiecke.length; i += 3) for (const c of [1, 2]) vater[w(m.dreiecke[i + c])] = w(m.dreiecke[i])
    const zahn = Map.groupBy(Array.from({ length: m.n }, (_, i) => i).filter((i) => !m.fleisch?.[i]), w), hoch = () => [...zahn.values()].filter((l) => l.length > 40 && l.length < 200).map((l) => { const y = l.map((i) => m.ort[3 * i + 1]); return [Math.min(...y), Math.max(...y)] })
    k.regt({ jawOpen: 0.05 }); const zu = hoch(); k.regt({ jawOpen: 0.4 }); const auf = hoch(); assert.equal(zu.length, 32, z)
    let oben = 0; for (const [i, [a, b]] of auf.entries()) { assert.ok(Math.abs(b - a - (zu[i][1] - zu[i][0])) < 1e-5, z + ': a tooth becomes ' + (1000 * (b - a)).toFixed(1) + ' mm long'); oben += Math.abs(a - zu[i][0]) < 1e-5 } assert.equal(oben, 16, z)
  }
})
test('mouth cavity: there is a wall behind the teeth, inside the head, and the bottom row moves with the jaw', () => {
  const k = mensch('slim woman, 28, dark brown ponytail, rust-red jacket, black trousers'), m = k.netze.find((x) => x.art === 'zahn'), h = k.netze[0], nr = m.quelle.reduce((l, q, i) => q >= 60000 ? [...l, i] : l, [])
  assert.ok(nr.length > 20); for (const j of [0.05, 0.6]) { k.regt({ jawOpen: j }); for (const i of nr) { const [x, y, z] = [0, 1, 2].map((c) => m.ort[3 * i + c]); if (Math.abs(x) < 0.012) continue; let weit = 0; for (let p = 0; p < h.n; p++) if (Math.abs(h.ort[3 * p + 1] - y) < 0.006 && Math.abs(h.ort[3 * p + 2] - z) < 0.006 && h.ort[3 * p] * x > 0) weit = Math.max(weit, Math.abs(h.ort[3 * p])); assert.ok(!weit || weit > Math.abs(x) + 0.003, 'pokes through the cheek') } }
})
test('running: the mouth is open but not wide open', async () => {
  const L = await leib(), { Scene } = await import('three'), l = L.ziehAn({ o: { besetzung: 'woman, 28, brown ponytail, red coat, black trousers', form: 'person.woman', tags: [], groesse: 1 }, id: 'x', saat: 5 }, new Scene()), { k } = l; let weit = 0
  L.tabelle(l, 1, () => ruhe(k)); const regt = k.regt; k.regt = (r) => { weit = Math.max(weit, r.jawOpen ?? 0); regt.call(k, r) }; for (let t = 0; t < 1; t += 0.05) L.stelleLeib(l, t, { tempo: 6, miene: 'ausser_atem' }); assert.ok(weit > 0.2 && weit < 0.42, String(weit))
})
test('backpack and straps when bending: the backpack leans on the back, no strap stretches through the air', () => {
  const b = lies('slim woman, 28, dark brown ponytail, rust-red jacket, black trousers'), k = K.baueKoerper(V, { ...b, gurte: true, saat: 3 }), g = k.netze.find((m) => m.name === 'gurte'), x = (g) => [Math.sin(g * Math.PI / 360), 0, 0, Math.cos(g * Math.PI / 360)]
  const h = ruhe(k); for (const [n, w] of [['Hips', 25], ['Spine1', 45], ['Spine2', 65], ['Chest', 85]]) h.dreh[V.nr[n]] = x(w); for (const s of ['Neck1', 'Neck2', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((q) => s + q))]) h.dreh[V.nr[s]] = null
  k.stelle(() => h, 0); const punkte = (m) => Array.from({ length: m.n }, (_, i) => [0, 1, 2].map((c) => m.aus[3 * i + c])), stoff = k.netze.filter((m) => m.art === 'kleid' || m.art === 'haut').flatMap(punkte)
  const weit = Math.max(...punkte(g).map((p) => Math.min(...stoff.map((q) => weg(p, q))))); assert.ok(weit < 0.05 * k.mass, 'strap ' + (1000 * weit).toFixed(0) + ' mm from the body')
  const r = k.ruecklage(), lokal = stoff.map((p) => qDreh(K.qInv(r.dreh), p.map((v, i) => v - r.ort[i]))), luft = (y) => Math.min(...lokal.filter((p) => Math.abs(p[0]) < 0.1 && Math.abs(p[1] - y) < 0.03).map((p) => p[2])), l = [0.1, -0.05, -0.2].map(luft)
  assert.ok(Math.max(...l) < 0.09 && Math.min(...l) > -0.06 && Math.min(...l) < 0.02, 'air behind the backpack ' + l)
})
test('hairline: where the hair card is transparent, the skin is not dyed and no hair grows', () => {
  const b = lies('man, 40, short black hair, light skin, white t-shirt, blue jeans'), bau = (haarDicht) => K.baueKoerper(V, { ...b, saat: 5, haarDicht }), offen = bau(), k = bau(() => (u, v) => 0), voll = bau(() => () => 1), summe = (x) => x.netze[0].schopf.reduce((a, w) => a + w, 0)
  assert.ok(summe(offen) > 50); assert.equal(summe(voll), summe(offen)); assert.equal(summe(k), 0); assert.ok(offen.netze.some((m) => m.name === 'straehnen') && !k.netze.some((m) => m.name === 'straehnen'))
  const halb = bau(() => (u) => u < 0.5 ? 1 : 0); assert.ok(summe(halb) > 0 && summe(halb) < summe(offen))
})