// Effects (src/szene/effekte.js): phases, strength, radius and shape as pure functions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { phase, kraft, radius, steht, innen, beule, wolkig, stuecke, lichtMax, linear, ende, lichtText, weit } from '../src/szene/effekte.js'

const e = { id: 'x', seed: 3, art: 'fest', start: 1, anstieg: 0.5, halten: 0.5, abklingen: 1, radius: [0.5, 4], text: 'a', staerke: 4 }
const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} instead of ${b}`)

test('phases: boundaries belong to the next phase, after the end it is over', () => {
  assert.deepEqual([0, 0.99, 1, 1.49, 1.5, 2, 2.99, 3].map((t) => phase(e, t)), [null, null, 'anstieg', 'anstieg', 'halten', 'abklingen', 'abklingen', null])
  assert.equal(phase({ ...e, bisSchluss: true }, 3), 'abklingen')
  assert.equal(phase({ ...e, anstieg: 0, abklingen: 0 }, 1), 'halten')
  assert.equal(phase({ ...e, anstieg: 0.1, halten: 0.2, start: 0.1 + 0.2 }, 0.3), 'anstieg', 'rounding errors do not shift by a frame')
})
test('strength: 0 at start, 1 while holding, 0 at the end, never outside 0..1', () => {
  nah(kraft(e, 1), 0); nah(kraft(e, 1.25), 0.5); nah(kraft(e, 1.7), 1); nah(kraft(e, 2.5), 0.25); nah(kraft(e, 3), 0)
  for (const f of [0, 0.5, 1]) for (let t = 0; t < 4; t += 0.01) { const k = kraft({ ...e, flackern: f }, t); assert.ok(k >= 0 && k <= 1) }
})
test('flicker: fixed by the seed, different per seed and effect', () => {
  const reihe = (x) => Array.from({ length: 20 }, (_, i) => kraft({ ...e, flackern: 0.8, halten: 5, ...x }, 1.5 + i / 24))
  assert.deepEqual(reihe({}), reihe({}))
  assert.notDeepEqual(reihe({}), reihe({ seed: 4 })); assert.notDeepEqual(reihe({}), reihe({ id: 'y' }))
  assert.ok(Math.max(...reihe({})) - Math.min(...reihe({})) > 0.2)
})
test('radius: from start to full, fast at first, never shrinking', () => {
  nah(radius(e, 1), 0.5); nah(radius(e, 2), 4); nah(radius(e, 9), 4)
  assert.ok(radius(e, 1.5) > 0.5 + 3.5 * 0.8)
  for (let t = 1; t < 3; t += 0.02) assert.ok(radius(e, t + 0.02) >= radius(e, t))
  nah(radius({ ...e, anstieg: 0, halten: 0 }, 1), 4)
})
test('solid only stands during rise and hold', () => {
  assert.deepEqual([0.5, 1.2, 1.7, 2.2, 3.5].map((t) => steht(e, t)), [false, true, true, false, false])
  assert.equal(steht({ ...e, art: 'huelle' }, 1.7), false)
})
test('inside: per shape inside, outside, without margin', () => {
  for (const [form, drin, raus] of [
    ['kugel', [0, 0.9, 0], [0.8, 0.8, 0]], ['quader', [0.9, -0.9, 0.9], [1.1, 0, 0]], ['ring', [0.88, 0.05, 0], [0, 0, 0]],
    ['kegel', [0.4, 1, 0], [0.6, 1, 0]], ['saeule', [0.9, 1.9, 0], [0, 2.1, 0]], ['strahl', [0, 0.1, 0], [0, -0.1, 0]]
  ]) { assert.ok(innen(form, drin, 1, 2), form); assert.ok(!innen(form, raus, 1, 2), form) }
  assert.ok(!innen('strahl', [0.14, 3, 0], 0.05, 6), 'next to a thin beam is not inside it')
})
// random points on the smooth surface, fixed from the counter
const wuerfel = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x) }
const flaeche = { // [radius, length, point i]
  kugel: [2, 2, (i) => { const y = 2 * wuerfel(i) - 1, w = 7 * wuerfel(i + 0.5), q = Math.sqrt(1 - y * y); return [2 * q * Math.cos(w), 2 * y, 2 * q * Math.sin(w)] }],
  saeule: [1, 6, (i) => { const w = 7 * wuerfel(i), y = 6 * wuerfel(i + 0.5); return [Math.cos(w), y, Math.sin(w)] }],
  kegel: [1.5, 4, (i) => { const w = 7 * wuerfel(i), y = 4 * wuerfel(i + 0.5), q = 1.5 * y / 4; return [q * Math.cos(w), y, q * Math.sin(w)] }]
}
test('cloudy surface: at most 18 % of the radius, truly irregular, slow, fixed by the seed', () => {
  for (const [form, [r, l, punkt]] of Object.entries(flaeche)) {
    let gross = 0, summe = 0, schritt = 0, gleich = 0
    const n = 2000
    for (let i = 0; i < n; i++) {
      const p = punkt(i), weg = (q, o = p) => Math.hypot(...q.map((x, k) => x - o[k])) / r
      const a = beule(form, p, r, l, { t: 1, saat: 7 })
      assert.deepEqual(a, beule(form, p, r, l, { t: 1, saat: 7 }))
      gross = Math.max(gross, weg(a)); summe += weg(a)
      schritt = Math.max(schritt, weg(beule(form, p, r, l, { t: 1 + 1 / 24, saat: 7 }), a))
      if (weg(beule(form, p, r, l, { t: 1, saat: 8 }), a) < 1e-3) gleich++
    }
    assert.ok(gross <= 0.1801 && gross > 0.13, `${form}: largest displacement ${gross}`); assert.ok(summe / n > 0.02, `${form}: on average ${summe / n}`)
    assert.ok(schritt > 1e-4 && schritt < 0.05, `${form}: per frame ${schritt}`); assert.ok(gleich < n * 0.1, form + ' does not depend on the seed')
  }
})
test('cloudy surface: inside matches the mesh, the column base stays flat, no gap at the rim', () => {
  const w = { t: 0.7, saat: 3 }
  for (const [form, [r, l, punkt]] of Object.entries(flaeche)) for (let i = 0; i < 1000; i++) {
    const p = punkt(i), q = beule(form, p, r, l, w), kern = form === 'kugel' ? 0 : Math.min(p[1], l - Math.min(r, l / 2)), zu = (f) => [q[0] * f, kern + (q[1] - kern) * f, q[2] * f]
    if (Math.hypot(q[0], q[1] - kern, q[2]) < 0.05) continue
    assert.ok(innen(form, zu(0.99), r, l, w) && !innen(form, zu(1.01), r, l, w), `${form} ${p}`)
  }
  for (const x of [0.2, 0.7, 1]) assert.equal(beule('saeule', [x, 0, 0], 1, 6, w)[1], 0)
  assert.ok(innen('saeule', [0, 3, 0], 1, 6, w) && innen('kugel', [0, 0, 0], 1, 1, w) && !innen('kegel', [0, -0.1, 0], 1, 2, w))
  const a = beule('saeule', [1, 6, 0], 1, 6, w), b = beule('saeule', [1, 6 - 1e-7, 0], 1, 6, w), c = beule('saeule', [1 - 1e-7, 6, 0], 1, 6, w)
  for (const q of [b, c]) assert.ok(Math.hypot(...q.map((x, k) => x - a[k])) < 1e-5)
})
test('cloudy only solid as sphere, column, cone and without glatt', () => {
  assert.deepEqual([{}, { glatt: true }, { art: 'huelle' }, { form: 'quader' }].map((x) => wolkig({ ...e, form: 'kugel', ...x })), [true, false, false, false])
})
test('pieces: same texts together, own ones per phase, cut at the end, light always has one', () => {
  assert.deepEqual(stuecke(e, 4), [{ text: 'a', von: 1, bis: 3 }])
  assert.deepEqual(stuecke({ ...e, verlauf: { abklingen: 'b' } }, 4), [{ text: 'a', von: 1, bis: 2 }, { text: 'b', von: 2, bis: 3 }])
  assert.deepEqual(stuecke({ ...e, verlauf: { halten: 'b' } }, 4).map((s) => s.text), ['a', 'b', 'a'])
  assert.deepEqual(stuecke({ ...e, verlauf: { abklingen: 'b' } }, 1.8), [{ text: 'a', von: 1, bis: 1.8 }])
  assert.deepEqual(stuecke({ ...e, art: 'licht' }, 4), [{ text: 'a', von: 1, bis: 3 }])
  const licht = { ...e, art: 'licht', text: undefined }, blitz = { ...licht, anstieg: 0.05, halten: 0.1 }
  assert.deepEqual(stuecke(licht, 4), [{ text: lichtText(licht), von: 1, bis: 3 }]); assert.match(lichtText(blitz), /flash/); assert.doesNotMatch(lichtText(licht), /flash/)
  assert.deepEqual(stuecke({ ...licht, verlauf: { abklingen: 'b' } }, 4).map((s) => s.text), [lichtText(licht), 'b'])
  nah(ende(e), 3)
})
test('wide: only "bild" and "schicht" have no place of their own', () => assert.deepEqual(['bild', 'schicht', 'kugel', undefined].map((form) => weit({ form })), [true, true, false, false]))
test('light limit: simultaneous lights add up, separate ones do not', () => {
  const l = { ...e, art: 'licht', linear: linear('#ffffff') }
  nah(lichtMax([l], 97, 24), 4); nah(lichtMax([l, l], 97, 24), 8); nah(lichtMax([{ ...l, abklingen: 0 }, { ...l, start: 3 }], 121, 24), 4)
  assert.ok(Math.abs(linear('#808080')[0] - 0.2159) < 1e-3)
})