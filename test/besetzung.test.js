// Casting (src/szene/besetzung.js) and variety: one line per person gives shape, hair, clothes and colours.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lies, statist } from '../src/szene/besetzung.js'
import { vielfalt } from '../src/szene/vielfalt.js'

test('one line gives shape, hair, clothes and colours, nothing missing', () => {
  const b = lies('slim woman, 28, dark brown ponytail, rust-red jacket, black trousers, white sneakers', 'person.woman')
  assert.equal(b.wer, 'frau'); assert.equal(b.jahre, 28); assert.equal(b.bau, 'duenn'); assert.equal(b.haar, 'pferdeschwanz'); assert.equal(b.farben.oben, '#a13a26'); assert.equal(b.farben.hose, '#1d1d20')
  assert.ok(JSON.stringify(b.kleidung).includes('jacke')); assert.deepEqual(b.fehlt, [])
})
test('gaps are named instead of silently rolled', () => {
  const { fehlt } = lies('a man in a jacket', 'person.man')
  for (const x of ['hair style', 'hair colour', 'age', 'top colour', 'trousers colour']) assert.ok(fehlt.includes(x), x)
})
test('beards only on men, children are small, old people grey', () => {
  assert.equal(lies('bearded man, 40').bart, 1); assert.equal(lies('woman, 40, beard', 'person.woman').bart, 0)
  assert.ok(lies('girl, 8', 'person.child').hoehe < 1.4); assert.equal(lies('old man').haarfarbe, '#b9b8b4')
})
test('extras: same seed same result, forty seeds very different, every line complete', () => {
  assert.equal(statist(7), statist(7)); const l = Array.from({ length: 40 }, (_, i) => statist(i))
  assert.ok(new Set(l).size >= 38); for (const z of l) assert.deepEqual(lies(z).fehlt, [], z)
  for (let i = 0; i < 20; i++) assert.match(statist(i, '', 'woman'), /woman/)
})
test('variety: no casting, twins and identical houses stand out, a varied scene does not', () => {
  const p = (besetzung) => ({ form: 'person.man', besetzung, tags: [] }), haus = (look) => ({ form: 'kulisse', kulisse: 'fassade', tags: [{ text: look }] })
  const arm = vielfalt({ objekte: { a: p('man, 30, short black hair, navy jacket, blue jeans'), b: p('man, 50, bald, navy jacket, blue jeans'), c: { form: 'person.man', tags: [] }, h1: haus('brick house'), h2: haus('brick house'), h3: haus('brick house') } })
  assert.deepEqual(arm.map((x) => x.art).sort(), ['besetzung', 'gleich', 'gleich']); assert.ok(arm.some((x) => x.wo === 'a + b'))
  assert.deepEqual(vielfalt({ objekte: { a: p('man, 30, short black hair, navy jacket, blue jeans'), b: p('man, 50, bald, beige coat, black trousers'), h1: haus('brick house'), h2: haus('ochre plaster') } }), [])
})
test('bun, tights, overalls, dress and tracksuit are understood', () => {
  const teile = (z) => lies(z).kleidung.map((k) => k.teil ?? k), b = lies('woman, 60, grey bun, white blouse, black tights, brown shoes'); assert.equal(b.haar, 'dutt'); assert.ok(b.kleidung.some((k) => k.teil === 'sport')); assert.equal(b.farben.hose, '#1d1d20'); assert.deepEqual(b.fehlt, [])
  assert.ok(teile('woman, 30, brown bob, grey tights, black skirt, grey sweater').includes('rock')); assert.equal(lies('woman, 30, brown bob, grey tights, black skirt, grey sweater').farben.hose, '#1d1d20')
  for (const z of ['man, 40, short grey hair, blue work overall', 'man, 40, short grey hair, blue overalls, boots']) { assert.equal(teile(z)[0], 'latzhose', z); assert.deepEqual(lies(z).fehlt, [], z) }
  assert.deepEqual(teile('man, 40, short grey hair, blue overalls, white t-shirt').slice(0, 2), ['tshirt', 'latzhose'])
  assert.deepEqual(lies('woman, 30, brown bob, red dress, black shoes').fehlt, []); assert.ok(!teile('man, 40, short grey hair, white dress shirt, black trousers, dress shoes').includes('rock')); assert.ok(!teile('man, 20, short brown hair, red tracksuit').includes('anzug'))
})