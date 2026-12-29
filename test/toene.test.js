// The sound list: when something lands, hits or passes by, and where that lies in the finished film.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hoerort, schritte, stoesse, stuerze, vorbei } from '../src/engine/toene.js'
import { filmsekunde, toene, toeneZeilen } from '../src/film/toene.js'
import { oeffneFilm, uebergangDatei } from '../src/film/film.js'

const h = 1 / 48, bahn = (s, f) => Array.from({ length: Math.round(s / h) }, (_, i) => f(i * h)), zeiten = (l) => l.map((x) => +(x.i * h).toFixed(2))

test('impacts: a ball bounces, a car hits the wall, walking is no impact', () => {
  // falls from 1.25 m: 0.505 s, then 1 s in the air
  const ball = bahn(2, (t) => t < 0.505 ? [0, 1.25 - 4.905 * t * t, 0] : [0, Math.max(0, 4.905 * (t - 0.505) * (1 - (t - 0.505))), 0])
  assert.deepEqual(zeiten(stoesse(ball, h)).map((t) => Math.abs(t - 0.505) < 0.03 || Math.abs(t - 1.505) < 0.03), [true, true])
  const wagen = stoesse(bahn(2, (t) => [Math.min(6, 6 * t), 0.5, 0]), h); assert.equal(wagen.length, 1); assert.ok(Math.abs(wagen[0].i * h - 1) < 0.03 && Math.abs(wagen[0].wucht - 6) < 0.5)
  assert.deepEqual(stoesse(bahn(3, (t) => [1.4 * t, 0.9 + 0.03 * Math.sin(11 * t), 0]), h), [])
  assert.deepEqual(stoesse(ball.map((p, i) => i * h > 0.4 && i * h < 0.6 ? undefined : p), h).length, 1, 'nothing hits while held')
})
test('impacts: slow motion counts in scene time, and what vanishes while falling has hit', () => {
  const uhr = bahn(4, (t) => t / 4), langsam = uhr.map((t) => [0, Math.max(0, 1.25 - 4.905 * t * t), 0]) // quarter speed: impact after 0.505 s of scene, 2.02 s of film
  const [s, ...rest] = stoesse(langsam, h, { uhr }); assert.equal(rest.length, 0); assert.ok(Math.abs(s.i * h - 2.02) < 0.06 && s.wucht > 4, JSON.stringify(s))
  const tasse = bahn(1, (t) => t < 0.4 ? [0, 1 - 4.905 * t * t, 0] : null) // from then on lies in the frame as shards
  assert.deepEqual(zeiten(stoesse(tasse, h)), [0.4]); assert.deepEqual(stoesse(bahn(1, (t) => t < 0.4 ? [0, 1, 0] : null), h), [], 'just disappearing is no impact')
})
test('footsteps: flat, upstairs, slow, running, and none when standing or riding', () => {
  // One leg stands for the fraction "stand" of the time and then swings one stride forward. steigt: metres of height per metre of path
  const gang = (s, { tempo = 1.4, takt = 1, stand = 0.6, steigt = 0, heb = 0.12 } = {}) => {
    const fuss = (phase) => bahn(s, (t) => { const p = t / takt + phase, n = Math.floor(p), r = p - n, w = r < stand ? 0 : (r - stand) / (1 - stand), z = (n - phase + w * w * (3 - 2 * w)) * tempo * takt; return [0, 0.07 + steigt * z + heb * Math.sin(Math.PI * w), z] })
    return [[fuss(0), fuss(0.5)], bahn(s, (t) => [0, steigt * tempo * t, tempo * t])]
  }
  const wann = (o, s = 4) => zeiten(schritte(...gang(s, o), h)), soll = (l, takt) => assert.ok(l.length >= 4 / takt * 2 - 2 && l.slice(1).every((t, i) => Math.abs(t - l[i] - takt / 2) < 0.05), l.join(' '))
  soll(wann(), 1); soll(wann({ steigt: 0.25 }), 1); soll(wann({ steigt: -0.4 }), 1); soll(wann({ tempo: 0.55, takt: 1.3, heb: 0.05 }), 1.3); soll(wann({ tempo: 4, takt: 0.7, stand: 0.3, heb: 0.4 }), 0.7)
  assert.ok(Math.abs(wann()[0] % 0.5) < 0.09 || Math.abs(wann()[0] % 0.5 - 0.5) < 0.09, 'at touchdown, not mid-step: ' + wann()[0])
  const [fuesse, koerper] = gang(3)
  assert.deepEqual(schritte([bahn(3, () => [0, 0.07, 0]), bahn(3, () => [0.2, 0.07, 0])], koerper.map(() => [0, 0, 0]), h), [])
  assert.deepEqual(schritte([bahn(3, (t) => [0, 0.5, 6 * t]), bahn(3, (t) => [0.2, 0.5, 6 * t])], koerper, h), [], 'who rides does not step')
  assert.deepEqual(schritte(fuesse.map((f) => f.map(() => null)), koerper, h), [])
})
test('footsteps: slow motion counts in scene time, and nobody steps in the air', () => {
  // run at 4 m/s, stride 0.7 s, one foot stands 30 % of it
  const fuss = (t, phase) => { const p = t / 0.7 + phase, n = Math.floor(p), r = p - n, w = r < 0.3 ? 0 : (r - 0.3) / 0.7; return [0, 0.07 + 0.4 * Math.sin(Math.PI * w), (n - phase + w * w * (3 - 2 * w)) * 2.8] }
  const lauf = (uhr, ab = 0) => schritte([0, 0.5].map((p) => uhr.map((t) => fuss(t, p).map((x, j) => x + (j === 1 ? ab * t : 0)))), uhr.map((t) => [0, ab * t, 4 * t]), h, uhr).map((x) => +uhr[x.i].toFixed(2))
  const normal = lauf(bahn(3, (t) => t)), langsam = lauf(bahn(12, (t) => t / 4)); assert.ok(normal.length >= 7)
  assert.ok(Math.abs(langsam.length - normal.length) <= 1 && langsam.every((t) => normal.some((x) => Math.abs(x - t) < 0.05)), normal.join(' ') + ' | ' + langsam.join(' '))
  assert.deepEqual(lauf(bahn(3, (t) => t), -3), [], 'falls at 3 m/s')
})
test('falls: who drops softly into a pose still hits, who sits down does not', () => {
  const huefte = (dauer, tief) => bahn(3, (t) => { const u = Math.min(1, Math.max(0, (t - 1) / dauer)); return [0, 1.05 - (1.05 - tief) * u * u * (3 - 2 * u), 0] }), steht = bahn(3, () => [0, 0, 0])
  const [s, ...rest] = stuerze(huefte(0.6, 0.4), steht, h); assert.ok(!rest.length && s.i * h > 1.4 && s.i * h < 1.65, JSON.stringify(s))
  assert.deepEqual(stuerze(huefte(1, 0.5), steht, h), [], 'crouches down'); assert.deepEqual(stuerze(huefte(0.4, 0.62), steht, h), [], 'sits down'); assert.deepEqual(stuerze(huefte(0.6, 0.4).map(() => null), steht, h), [])
  assert.deepEqual(stuerze(bahn(3, (t) => [0, 1.05 - 2 * Math.min(1.5, t), 0]), bahn(3, (t) => [0, -2 * Math.min(1.5, t), 0]), h), [], 'walks down stairs')
  assert.deepEqual(stuerze(bahn(3, (t) => [0, 1.05 - 0.7 * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 1) / 0.6)))), 0]), steht, h), [], 'bends and stands again')
})
test('passing: only who comes and goes again', () => {
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ab = (f) => bahn(3, f).map((p) => hoerort(p, m).meter)
  assert.deepEqual(zeiten(vorbei(ab((t) => [-12 + 8 * t, 0, -2]), h)), [1.5])
  assert.deepEqual(vorbei(ab((t) => [0, 0, -20 + 5 * t]), h), [], 'stops in front of the camera')
  const o = hoerort([3, 0, -3], m); assert.ok(Math.abs(o.grad - 45) < 1e-9 && Math.abs(o.meter - 4.243) < 1e-3); assert.equal(Math.round(hoerort([-2, 0, 0.001], m).grad), -90)
})
test('film second: trimmed, slowed, cut away', () => {
  const teil = { start: 48, von: 12, bis: 60, bilder: 48 }
  assert.equal(filmsekunde(teil, 1, 24), 2.5); assert.equal(filmsekunde(teil, 0.2, 24), null); assert.equal(filmsekunde(teil, 2.6, 24), null)
  assert.equal(filmsekunde(teil, 2.49, 24), 3.99); assert.equal(filmsekunde(teil, 0.48, 24), 2, 'one frame off the cut still counts')
  assert.ok(Math.abs(filmsekunde({ ...teil, bilder: 96, tempo: [{ t: 0, faktor: 0.5 }] }, 1.5, 24) - 4) < 0.05)
})
test('one line per source', () => {
  const z = toeneZeilen({ sekunden: 5, schnitte: [{ id: 's1', t: 0 }, { id: 's2', t: 2.5 }], ereignisse: [{ t: 0.5, art: 'schritt', wer: 'frau', grad: 0, meter: 4 }, { t: 1, art: 'schritt', wer: 'frau', grad: -8, meter: 3 }, { t: 2, bis: 3, art: 'effekt', wer: 'staub', grad: 5, meter: 6, text: 'huelle: dust' }, { t: 3, art: 'stoss', wer: 'kiste', grad: 5, meter: 6, wucht: 4 }] })
  assert.deepEqual(z, ['FILM 5 s, shots from 0 s1, 2.5 s2', 'SCHRITT frau: 0.5 1 s | 3 to 4 m, -8 to 0 deg', 'EFFEKT staub: 2..3 s | 6 m, 5 deg | huelle: dust', 'STOSS kiste: 3! s | 6 m, 5 deg'])
})
test('full path: footsteps, grab and effect from a real scene, across the cut', async () => {
  const ordner = mkdtempSync(join(tmpdir(), 'regie-toene-')), pfad = join(ordner, 'film.json')
  writeFileSync(pfad, JSON.stringify({ name: 'ton-probe', groesse: [256, 128], natuerlich: false, welt: { stil: 'film', ort: 'yard' }, szenen: { a: { sekunden: 4,
    objekte: { frau: { form: 'person.woman', text: 'a woman', weg: '0 0 -8 walk durch | 4 0 -2 durch' }, korb: { form: 'prim.cube', groesse: 0.3, text: 'a box', an: 'frau.handR', von: 1.5 },
      ball: { form: 'prop.ball', text: 'a ball', weg: [{ t: 0, ort: [1, 4, -5] }, { t: 1, ort: [1, 4, -5] }, { t: 2.04, ort: [1, 0.2, -5] }] } },
    effekte: { staub: { art: 'huelle', form: 'kugel', ort: [2, 0.5, -5], radius: [0.2, 1], start: 2.5, anstieg: 0.2, halten: 0.4, abklingen: 0.4, text: 'dust' }, nebel: { art: 'huelle', form: 'kugel', ort: [-2, 0.5, -5], radius: [0.2, 1], start: 1, anstieg: 0.2, halten: 1.6, abklingen: 0.2, text: 'mist' } } } },
  einstellungen: ['2 stand frau total', { bis: 4, kuerzen: [0, 0.5], kamera: 'stand frau halbtotal' }] }))
  const f = await oeffneFilm(pfad, { wurzel: ordner }), b = await toene(f), von = (art) => b.ereignisse.filter((e) => e.art === art), s = von('schritt').map((e) => e.t)
  assert.deepEqual(b.schnitte.map((x) => x.t), [0, 2]); assert.equal(b.sekunden, 3.5)
  assert.ok(s.length >= 5 && s.length <= 10, 'footsteps ' + s.join(' ')); assert.ok(s.every((t, i) => !i || t - s[i - 1] > 0.25)); assert.ok(s.some((t) => t > 2) && s.every((t) => t < 3.5))
  assert.deepEqual(von('griff').map((e) => [e.wer, Math.abs(e.t - 1.5) < 0.05, e.text]), [['korb', true, 'in frau']])
  const auf = von('stoss').filter((e) => e.wer === 'ball'); assert.ok(auf.length === 1 && Math.abs(auf[0].t - 2) < 0.05, 'exactly on the cut once, not never and not twice: ' + JSON.stringify(auf))
  const [nebel, e] = von('effekt'); assert.ok(von('effekt').length === 2 && Math.abs(nebel.t - 1) < 0.05 && Math.abs(nebel.voll - 1.2) < 0.05 && Math.abs(nebel.bis - 3) < 0.05 && !nebel.weiter, 'runs across the cut and stays one sound: ' + JSON.stringify(nebel)); assert.ok(Math.abs(e.t - 2.5) < 0.05 && Math.abs(e.voll - 2.7) < 0.05 && Math.abs(e.bis - 3.5) < 0.05, JSON.stringify(e))
  assert.deepEqual(JSON.parse(readFileSync(b.ziel, 'utf8')).ereignisse, b.ereignisse)
})

test('edges: cut on the bang, crossfade, end of scene, catching, shake without a place, time lapse', async () => {
  const ordner = mkdtempSync(join(tmpdir(), 'regie-toene-')), pfad = join(ordner, 'film.json'), kamera = { schluessel: [{ t: 0, ort: [6, 1.6, 2], ziel: [0, 1, -5] }] }
  writeFileSync(pfad, JSON.stringify({ name: 'ton-raender', groesse: [256, 128], natuerlich: false, welt: { stil: 'film', ort: 'yard' }, szenen: {
    zeitlupe: { sekunden: 3, objekte: { auto: { form: 'vehicle.sedan', text: 'a car', weg: '0 -12 -5 durch | 3 12 -5 durch' } } },
    auto: { sekunden: 3, objekte: { auto: { form: 'vehicle.sedan', text: 'a car', weg: '0 -12 -5 durch | 3 12 -5 durch' } } },
    knall: { sekunden: 4, momente: { bang: 1.9 }, stoesse: [{ t: 0.5 }], objekte: { ball: { form: 'prop.ball', text: 'a ball', weg: [{ t: 0, ort: [1, 4, -5] }, { t: 1, ort: [1, 4, -5] }, { t: 3.02, ort: [1, 0.2, -5] }] },
      frau: { form: 'person.woman', text: 'a woman', weg: [{ t: 0, ort: [0, 0, -5], gang: 'stand' }] }, ei: { form: 'prop.ball', text: 'an egg', bis: 1.6, weg: [{ t: 0, ort: [0, 3, -5] }, { t: 1, ort: [0, 3, -5] }, { t: 1.6, ort: [0.3, 1.1, -5.2] }] }, ei_held: { form: 'prop.ball', text: 'an egg', an: 'frau.handR', von: 1.6 } },
      effekte: { knall: { art: 'fest', form: 'kugel', ort: [0, 1, -5], radius: [0.2, 1.5], start: 'bang', anstieg: 0.3, halten: 0.5, abklingen: 0.3, text: 'explosion' } } },
    rasch: { sekunden: 5, objekte: { mann: { form: 'person.man', text: 'a man', weg: '0 0 -8 walk durch | 5 0 -2 durch' } } } },
  einstellungen: [{ szene: 'auto', kamera }, { szene: 'knall', bis: 'bang', kamera }, { bis: 3, kamera }, { bis: 4, uebergang: { art: 'blende', dauer: 0.5 }, kamera }, { szene: 'rasch', von: 0.5, bis: 4, tempo: [{ von: 0, bis: 4, faktor: 4, rampe: 0 }], kamera }, { szene: 'zeitlupe', von: 1, bis: 3, tempo: 0.25, kamera }] }))
  const b = await toene(await oeffneFilm(pfad, { wurzel: ordner })), von = (art, wer) => b.ereignisse.filter((e) => e.art === art && e.wer === wer), alles = JSON.stringify(b.ereignisse)
  assert.equal(von('stoss', 'auto').length, 0, 'at the end of the scene everything stands, that is no impact: ' + alles)
  assert.equal(von('effekt', 'knall').length, 1, 'cut exactly on the bang'); assert.ok(Math.abs(von('effekt', 'knall')[0].t - 4.92) < 0.05 && von('effekt', 'knall')[0].bis > 5.9)
  assert.equal(von('stoss', 'ball').length, 1, 'both see it in the crossfade: ' + alles)
  assert.equal(von('stoss', 'ei').length, 0); assert.equal(von('griff', 'ei_held').length, 1)
  assert.deepEqual(von('stoss', 'stoesse').map((e) => [e.grad, e.meter]), [[0, 0]]); assert.ok(von('schritt', 'mann').length >= 2, 'time lapse from the start')
})
test('finished videos and morphed middle count in film time', async () => {
  const ordner = mkdtempSync(join(tmpdir(), 'regie-toene-')), pfad = join(ordner, 'film.json'), video = (ziel, n) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=256x128:r=24', '-frames:v', String(n), ziel])
  const szene = { sekunden: 2, stil: 'film', ort: 'yard', objekte: { kiste: { form: 'prim.cube', text: 'a box', ort: [0, 0, -4] } }, kamera: { schluessel: [{ t: 0, ort: [0, 1, 0], ziel: 'kiste' }] } }
  video(join(ordner, 'a.mp4'), 48); video(join(ordner, 'b.mp4'), 48)
  writeFileSync(pfad, JSON.stringify({ name: 'ton-videos', groesse: [256, 128], einstellungen: [{ id: 'a', video: 'a.mp4', bis: 1.5, ...szene }, { id: 'b', video: 'b.mp4', uebergang: { art: 'verschmelzen' }, ...szene }] }))
  const f = await oeffneFilm(pfad, { wurzel: ordner }), ohne = await toene(f)
  assert.equal(ohne.sekunden, 3.5); assert.match(ohne.hinweise.join(), /\[b\] the morphed middle is not computed yet/)
  mkdirSync(f.ordner, { recursive: true }); video(uebergangDatei(f, f.einstellungen[0], f.einstellungen[1]), 24)
  const mit = await toene(f); assert.equal(mit.sekunden, 4.5); assert.deepEqual(mit.schnitte.map((x) => [x.id, x.t]), [['a', 0], ['a-b', 1.5], ['b', 2.5]]); assert.deepEqual(mit.hinweise, [])
})
test('command line: a film in a foreign szenen/ gets ausgabe/ next to it. The list mentions the simple gait only if someone walks and the video is still missing', () => {
  const ordner = realpathSync(mkdtempSync(join(tmpdir(), 'regie-toene-'))), pfad = join(ordner, 'szenen/film-fremd.json'), { REGIE_ORDNER, ...env } = process.env; mkdirSync(join(ordner, 'szenen'))
  const ruf = (weg, mehr = {}) => {
    const frau = { form: 'person.woman', text: 'a woman', fuehrung: 'posen', gelenke: { elbowR: -80 }, ...(weg ? { weg } : { ort: [0, 0, -4] }) }
    writeFileSync(pfad, JSON.stringify({ name: 'fremd', groesse: [256, 128], welt: { stil: 'film', ort: 'yard' }, szenen: { a: { sekunden: 2, objekte: { frau } } }, einstellungen: [{ bis: 2, kamera: 'stand frau total', ...mehr }] }))
    return execFileSync(process.execPath, [fileURLToPath(new URL('../src/cli.js', import.meta.url)), 'film', 'toene', pfad], { env, encoding: 'utf8' })
  }
  const steht = ruf(); assert.ok(steht.trim().endsWith(join(ordner, 'ausgabe/fremd/toene.json')), steht); assert.doesNotMatch(steht, /simple gait/)
  assert.match(ruf('0 0 -6 walk durch | 2 0 -3 durch'), /simple gait/)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=256x128:r=24', '-frames:v', '49', join(ordner, 'szenen/a.mp4')]); assert.doesNotMatch(ruf('0 0 -6 walk durch | 2 0 -3 durch', { video: 'a.mp4' }), /simple gait/)
})
test('the sound list changes no run id: otherwise the film would no longer find its finished videos', () => {
  for (const d of ['src/engine/buehne.js', 'src/engine/leben.js', 'src/szene/format.js']) assert.doesNotMatch(readFileSync(new URL('../' + d, import.meta.url), 'utf8'), /toene\.js|tonliste/, d)
})
