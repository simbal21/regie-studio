// Sitting: "auf" with "sit" means sitting on it, and in close-ups the mouth stays in the frame.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lade } from '../src/szene/format.js'
import { mitBuehne } from '../src/engine/lauf.js'

const szene = (form, mehr, kamera, groesse = [640, 1152]) => { const r = lade({ name: 'sitz', sekunden: 1, groesse, absicht_leer: true, objekte: { bank: { form: 'ding.bank_stadt', ort: [1, 0, 2], blick: 90, text: 'bench' }, wand: { form: 'prim.cube', groesse: [2, 1.2, 0.6], ort: [-3, 0, 0], text: 'wall' }, p: { form, pose: 'sit', text: 'a person', ...mehr } }, kamera }); assert.deepEqual(r.fehler, []); return r.szene }

test('someone sitting on a bench does not float above it, on a wall they sit on top', async () => {
  const bank = szene('person.man', { auf: 'bank' }, 'stand p halbtotal').objekte.p
  assert.deepEqual(bank.ort, [1, 0, 2]); assert.equal(bank.blick, 90); assert.ok(bank.erlaubt_kontakt.includes('bank')); assert.equal(bank.auf, undefined)
  const s = szene('person.man', { auf: 'wand' }, 'stand p halbtotal')
  await mitBuehne({ szene: s, bewegungen: {}, text: '{}' }, async (seite) => {
    const [x, y] = await seite.evaluate(() => window.regie.punkte('p', 0.5).huefte)
    assert.ok(Math.abs(x + 3) < 0.1); assert.ok(y - 1.2 > 0.05 && y - 1.2 < 0.2, 'hips ' + y)
  })
  assert.equal(szene('person.man', { auf: 'bank', pose: 'stand' }, 'stand p halbtotal').objekte.p.auf, 'bank') // standing stays standing
})

test('large while sitting: mouth and eyes in frame, on every body', async () => {
  for (const form of ['person.man', 'person.woman', 'person.child', 'person.elderly']) for (const groesse of [[640, 1152], [1152, 640]]) {
    const s = szene(form, { auf: 'bank' }, 'stand p gross vorn', groesse)
    await mitBuehne({ szene: s, bewegungen: {}, text: '{}' }, async (seite) => {
      const { k, mund, augen } = await seite.evaluate(() => ({ k: window.regie.kameras([0.5])[0], ...window.regie.punkte('p', 0.5) })), th = 24.89 / (2 * k.mm * groesse[0] / groesse[1])
      const hoch = (q) => { const [x, y, z] = q.map((v, i) => v - k.ort[i]), vor = -x * Math.sin(k.pan) - z * Math.cos(k.pan); return (y * Math.cos(k.tilt) - vor * Math.sin(k.tilt)) / (vor * Math.cos(k.tilt) + y * Math.sin(k.tilt)) / th }
      assert.ok(hoch(mund) > -1.02 && hoch(augen) < 1, form + ' ' + groesse + ': mouth ' + hoch(mund).toFixed(2))
    })
  }
})