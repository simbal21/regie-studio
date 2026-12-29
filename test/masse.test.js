// Motion measures (src/pruefung/masse.js): sliding feet, jerks, stillness.
import test from 'node:test'
import assert from 'node:assert/strict'
import { rutschen, ruck, starre } from '../src/pruefung/masse.js'

test('a resting standing foot does not slide, even if the other swings', () => {
  const steht = Array.from({ length: 24 }, () => [0, 0, 0]), schwingt = Array.from({ length: 24 }, (_, i) => [i * 0.1, 0.2, 0])
  assert.equal(rutschen(steht, schwingt, 24).mittel, 0)
})
test('a sliding figure is reported with its speed', () => {
  const g = Array.from({ length: 25 }, (_, i) => [i / 24, 0, 0])
  assert.ok(Math.abs(rutschen(g, g, 24).mittel - 100) < 1e-6)
})
test('an even move has no jerk, a stop does', () => {
  const fahrt = Array.from({ length: 48 }, (_, i) => [i * 0.05, 0, 0]), stopp = fahrt.map((p, i) => (i > 24 ? fahrt[24] : p))
  assert.ok(ruck(fahrt, 24).spitze < 1e-6)
  assert.ok(ruck(stopp, 24).spitze > 100)
  assert.ok(starre([stopp], 24) > 0.9)
})