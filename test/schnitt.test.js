// Cut with lettering, sound and speed on real files.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { baueFilm, oeffneFilm, pruefeFilm, schneideFilm, zeitplan, mildere, miss } from '../src/film/film.js'
import { legeSpur, liesTon } from '../src/film/ton.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-schnitt-'))
process.on('exit', () => rmSync(ordner, { recursive: true, force: true }))
const ff = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { maxBuffer: 1 << 28 })
const clip = (name, farbe, bilder = 48) => ff(['-f', 'lavfi', '-i', `color=c=${farbe}:s=256x256:r=24`, '-frames:v', String(bilder), '-pix_fmt', 'yuv420p', join(ordner, name)])
const ton = (name, hz, sek, laut = 0.5) => ff(['-f', 'lavfi', '-i', `sine=f=${hz}:r=48000:d=${sek}`, '-af', `volume=${laut}`, join(ordner, name)])
const bild = (datei, n) => ff(['-i', datei, '-vf', `select=eq(n\\,${n}),format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'])
/** Level of a tone (bandpass) in dB between a and b seconds. */
const db = (datei, a, b, hz) => Number(/mean_volume: (-?[\d.]+)/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', datei, '-af', `atrim=${a}:${b},bandpass=f=${hz}:width_type=h:w=20,bandpass=f=${hz}:width_type=h:w=20,volumedetect`, '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1] ?? -99)
const szene = { sekunden: 2, objekte: { mann: { form: 'person.man', tags: [{ text: 'a man' }] } }, kamera: { schluessel: [{ ort: [0, 1.3, 4], ziel: [0, 1, 0] }] } }
async function film(einstellungen, mehr = {}) {
  const pfad = join(ordner, 'film.json')
  writeFileSync(pfad, JSON.stringify({ name: 'schnitt', groesse: [256, 256], welt: szene, einstellungen: einstellungen.map((e, i) => ({ id: 'e' + i, ...e })), ...mehr }))
  return oeffneFilm(pfad, { wurzel: ordner })
}

test('speed: time plan and new fields', () => {
  const konstant = zeitplan([{ t: 0, faktor: 0.5 }], 0, 24, 24)
  assert.equal(konstant.length, 48)
  assert.ok(Math.abs(konstant[11] - 5.5) < 0.01)
  assert.equal(zeitplan([{ t: 0, faktor: 4 }], 0, 48, 24).length, 12)
  const rampe = zeitplan([{ t: 0, faktor: 1 }, { t: 2, faktor: 0.25 }], 0, 48, 24)
  assert.ok(rampe.every((x, i) => !i || x > rampe[i - 1]) && rampe.length > 48 && rampe.length < 192 && rampe.at(-1) < 48)
  const roh = (e) => ({ name: 'x', einstellungen: [{ id: 'a', ...e }] })
  for (const [e, muster] of [[{ geschwindigkeit: 0.1 }, /geschwindigkeit/], [{ geschwindigkeit: [{ t: 1, faktor: 1 }, { t: 1, faktor: 2 }] }, /geschwindigkeit/],
    [{ ton: { datei: 'a.wav', lauter: 2 } }, /ton\.lauter: unknown/], [{ schrift: [{ text: 'a', bild: 'b.png' }] }, /either text or bild/], [{ schrift: [{ text: 'a', lage: 'links-unten' }] }, /lage/]]) assert.throws(() => baueFilm(roh(e)), muster)
  assert.throws(() => baueFilm({ ...roh({}), endkarte: { sekunden: 0 } }), /endkarte\.sekunden/)
  // the engine's time remains a separate field of the scene
  assert.equal(baueFilm(roh({ tempo: [1] })).einstellungen[0].szene.tempo.length, 1)
})

test('sound: track on film time, speech runs across the cut', () => {
  const [m] = liesTon({ datei: 'a' }, 'ton', []), [s] = liesTon({ datei: 'a', art: 'sprache', von: -0.5 }, 'ton', [])
  assert.equal(legeSpur(m, { start: 2, ende: 4 }, 10, 30).dauer, 2)
  assert.deepEqual([legeSpur(s, { start: 2, ende: 4 }, 10, 5).start, legeSpur(s, { start: 2, ende: 4 }, 10, 5).dauer], [1.5, 5])
  assert.equal(legeSpur(s, { start: 0, ende: 4 }, 10, 5).ab, 0.5)
  assert.equal(legeSpur({ ...m, ab: 3 }, { start: 0, ende: 4 }, 10, 2), null)
  assert.equal(legeSpur({ ...m, schleife: true }, { start: 0, ende: 10 }, 10, 2).dauer, 10)
})

test('lettering, logo, end card, speed, several tracks with ducking and loudness', async () => {
  clip('weiss.mp4', 'white'); clip('schwarz.mp4', 'black')
  ton('musik.wav', 300, 8); ton('wort.wav', 1200, 1, 0.4)
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=80x40', '-frames:v', '1', join(ordner, 'logo.png')])
  const f = await film([
    { video: 'weiss.mp4', schrift: [{ text: 'Untertitel auf hellem Grund', art: 'untertitel', von: 0.5, ein: 0, aus: 0 }] },
    { video: 'schwarz.mp4', geschwindigkeit: 0.5, ton: { datei: 'wort.wav', art: 'sprache', von: 1 } }
  ], { ton: { datei: 'musik.wav', aus: 1 }, schrift: [{ bild: 'logo.png', lage: 'oben-rechts', groesse: 0.2, ein: 0, aus: 0, bis: 1 }],
    endkarte: { sekunden: 2, farbe: '#102040', uebergang: { art: 'schnitt' }, schrift: [{ text: 'Ende', groesse: 0.2, ein: 0, aus: 0 }] } })
  const { plan, ziel } = await schneideFilm(f)
  assert.equal(plan.bilder, 48 + 96 + 48)
  assert.equal(miss(ziel, 24).bilder, plan.bilder)
  const hell = (n, von, bis) => { const b = bild(ziel, n).subarray(von * 256, bis * 256); return [Math.min(...b), Math.max(...b)] }
  assert.ok(hell(5, 190, 256)[0] > 200, 'no subtitle before von')
  assert.ok(hell(20, 190, 256)[0] < 120, 'box on white is dark')
  assert.ok(bild(ziel, 5)[30 * 256 + 220] < 150, 'logo top right')
  assert.ok(bild(ziel, 40)[30 * 256 + 220] > 200, 'logo gone after bis')
  assert.ok(hell(170, 100, 156)[1] > 220 && hell(170, 0, 40)[1] < 60, 'end card')
  // speech from 3.0 to 4.0 s: music quieter there, back again afterwards
  const frei = db(ziel, 2, 2.6, 300), unter = db(ziel, 3.2, 3.8, 300), nach = db(ziel, 4.8, 5.4, 300)
  assert.ok(frei - unter > 7 && Math.abs(frei - nach) < 1.5, `${frei} ${unter} ${nach}`)
  assert.ok(db(ziel, 3.2, 3.8, 1200) - db(ziel, 2, 2.6, 1200) > 20)
  assert.ok(db(ziel, 7.95, 8, 300) < frei - 12, 'end faded out')
  const i = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', ziel, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1])
  assert.ok(Math.abs(i + 16) < 1.5, 'loudness ' + i)
})

test('speed: time lapse, ramp, in-between frames and sound stay frame-accurate', async () => {
  ff(['-f', 'lavfi', '-i', 'testsrc=s=256x256:r=24', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=2', '-frames:v', '48', '-pix_fmt', 'yuv420p', join(ordner, 't.mp4')])
  for (const [geschwindigkeit, bilder] of [[4, 12], [0.25, 192], [[{ t: 0, faktor: 2 }, { t: 2, faktor: 0.5 }], null]]) {
    const { plan, ziel } = await schneideFilm(await film([{ video: 't.mp4', geschwindigkeit }]))
    assert.equal(miss(ziel, 24).bilder, plan.bilder)
    if (bilder) assert.equal(plan.bilder, bilder)
    if (bilder === 192) { // in-between frames, no still frames
      const [a, b, c] = [40, 41, 42].map((n) => bild(ziel, n))
      assert.ok(!a.equals(b) && !b.equals(c))
      assert.ok(db(ziel, 6, 7, 440) > -40)
    }
  }
})

test('pruefe names what is missing per shot and goes on checking the next ones', async () => {
  const f = await film([
    { video: 'gibtsnicht.mp4', ton: 'nein.wav' },
    { bis: 9, objekte: { tasse: { form: 'prop.bench', auf: 'mann', ort: [30, 0, 0] } } },
    { uebergang: { art: 'blende', dauer: 5 }, schrift: [{ bild: 'fehlt.png' }] },
    { objekte: { bank: { form: 'prop.bench', ort: [40, 0, 0], tags: [{ text: 'a bench' }] } } }
  ], { endkarte: { schrift: [{ text: 'x', schriftdatei: 'keine.ttf' }] } })
  const je = {}
  await pruefeFilm(f, (e, b) => { je[e.id] = b.befunde.map((x) => `${x.stufe} ${x.art} [${x.wo}] ${x.text}`).join('\n') })
  assert.deepEqual(Object.keys(je), ['e0', 'e1', 'e2', 'e3'])
  assert.match(je.e0, /gibtsnicht\.mp4/); assert.match(je.e0, /nein\.wav/); assert.match(je.e0, /\[film\] endkarte\.schrift\[0\]: file "keine\.ttf" is missing/)
  assert.match(je.e1, /von\/bis/); assert.match(je.e1, /fehler aufbau \[e1\] objekte\.tasse\.auf:/)
  assert.match(je.e2, /fehlt\.png/)
  assert.match(je.e3, /hinweis unsichtbar \[bank\]/); assert.doesNotMatch(je.e3, /fehler unsichtbar/)
  await assert.rejects(schneideFilm(f), /\[e0\] ton: file "nein\.wav" is missing/)
})

test('mildere: only without muss and not exact', () => {
  const b = { befunde: ['a', 'b', 'c'].map((wo) => ({ stufe: 'fehler', art: 'unsichtbar', wo, text: '' })) }
  const szene = { objekte: { a: { genau: 'gefuehrt', tags: [{}] }, b: { genau: 'exakt', tags: [] }, c: { genau: 'gefuehrt', tags: [{ muss: true }] } } }
  assert.deepEqual(mildere(szene, b).befunde.map((x) => x.stufe), ['hinweis', 'fehler', 'fehler'])
})
