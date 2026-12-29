// The film file (src/film/film.js): merging, planning, cutting and the full "alles" run, without a real model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, realpathSync, existsSync, chmodSync, utimesSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { nimm, gibFrei } from '../src/film/sperre.js'
import { fuehre, baueFilm, oeffneFilm, plane, sprung, schnittliste, schneideFilm, allesFilm, pruefeFilm, achsenHinweise, miss, zugleich, geteilteUhr, neuestes, fassungen, rendereFilm, PROFILE } from '../src/film/film.js'
import { LTX, VORGABE, verlangt } from '../src/pruefung/kosten.js'
import { WURZEL, rendere } from '../src/engine/lauf.js'

const vorlage = () => JSON.parse(readFileSync(new URL('../szenen/film-platz.json', import.meta.url)))
const scheitert = (aendern, muster) => { const f = vorlage(); aendern(f); assert.throws(() => baueFilm(f), muster) }
const ordner = mkdtempSync(join(tmpdir(), 'regie-film-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))

const ffmpeg = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { maxBuffer: 1 << 28 })
function clip(name, bilder, { ton = true, fps = 24, groesse = '768x512', farbe } = {}) {
  const bild = farbe ? `color=c=${farbe}:s=${groesse}:r=${fps}` : `testsrc=s=${groesse}:r=${fps}`
  ffmpeg(['-f', 'lavfi', '-i', bild, ...(ton ? ['-f', 'lavfi', '-i', 'sine=f=440:r=48000'] : []), '-frames:v', String(bilder), ...(ton ? ['-c:a', 'aac', '-shortest'] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(ordner, name)])
  return name
}
/** Film in the temp folder from the template, with artificial clips instead of a video model. */
async function film(einstellungen, mehr = {}) {
  const v = vorlage(), pfad = join(ordner, 'film.json')
  writeFileSync(pfad, JSON.stringify({ ...v, ...mehr, einstellungen: einstellungen.map((e, i) => ({ ...v.einstellungen[0], uebergang: undefined, id: 'e' + i, ...e })) }))
  return oeffneFilm(pfad, { wurzel: ordner })
}
const dekodiert = (datei) => Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', datei]).toString().trim())
/** Mean brightness per frame. */
const helligkeit = (datei) => { const d = ffmpeg(['-i', datei, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-']); return [...d] }

test('deep merge: objects field by field, lists replaced, world stays untouched', () => {
  const welt = { a: { b: 1, c: [1, 2] }, d: 'x' }
  assert.deepEqual(fuehre(welt, { a: { c: [3] } }), { a: { b: 1, c: [3] }, d: 'x' })
  assert.deepEqual(welt, { a: { b: 1, c: [1, 2] }, d: 'x' })
  assert.equal({}.boese, undefined)
  fuehre({}, JSON.parse('{"__proto__":{"boese":1}}'))
  assert.equal({}.boese, undefined)
})
test('a shot is a complete scene, cut fields stay out', () => {
  const [weit, , schulter] = baueFilm(vorlage()).einstellungen
  assert.equal(weit.szene.name, 'platz-weit')
  assert.equal(weit.szene.objekte.mann.form, 'person.man')
  assert.equal(weit.szene.objekte.mann.weg.length, 3)
  assert.ok(['bank', 'laterne'].every((x) => Object.hasOwn(weit.szene.objekte, x) && !Object.hasOwn(schulter.szene.objekte, x)))
  assert.equal(schulter.szene.uebergang, undefined)
  assert.deepEqual(schulter.uebergang, { art: 'blende', bilder: 10 })
})
test('strict validation', () => {
  scheitert((f) => { f.musik = 'x' }, /"musik" unknown/)
  scheitert((f) => { f.einstellungen[0].ohne = ['hund'] }, /"hund" does not exist/)
  scheitert((f) => { f.einstellungen[1].id = 'weit' }, /duplicate/)
  scheitert((f) => { f.einstellungen[1].id = '../x' }, /id/)
  scheitert((f) => { f.einstellungen[1].fps = 30 }, /whole film/)
  scheitert((f) => { f.welt.sekunden = 2; f.welt.video = 'a.mp4' }, /welt\.video/)
  scheitert((f) => { f.einstellungen[0].uebergang = { art: 'blende' } }, /first shot/)
  scheitert((f) => { f.einstellungen[1].uebergang = { art: 'wisch' } }, /uebergang/)
  scheitert((f) => { f.einstellungen[1].uebergang = { art: 'blende', dauer: 'kurz' } }, /dauer/)
  scheitert((f) => { f.einstellungen[1].von = -1 }, /von/)
  scheitert((f) => { f.einstellungen = [] }, /einstellungen/)
  for (const x of [null, 1, [], {}, { name: 'a', einstellungen: [null] }, { name: 'a', welt: 1, einstellungen: [{}] }]) assert.throws(() => baueFilm(x), (e) => e.liste.length > 0)
})
test('"schluesselbild" and "ortsbild" are unknown fields, on the film as on the shot', async () => {
  for (const k of ['schluesselbild', 'ortsbild']) {
    scheitert((f) => { f[k] = 'x' }, new RegExp(`"${k}" unknown`))
    await assert.rejects(film([{}, { [k]: 'x' }]), new RegExp(`\\[e1\\] szene: field "${k}" unknown`))
  }
})
test('erlaubt_kontakt may name objects that exist only in other shots', () => {
  const f = vorlage(); f.welt.objekte.mann.erlaubt_kontakt = ['paket', 'bank', 'pakt']
  f.einstellungen[2].objekte = { ...f.einstellungen[2].objekte, paket: { form: 'prim.cube' } }
  const [a, , b] = baueFilm(f).einstellungen
  assert.deepEqual(a.szene.objekte.mann.erlaubt_kontakt.filter((x) => x !== 'bank'), ['pakt']) // the typo is left for the scene check
  assert.ok(b.szene.objekte.mann.erlaubt_kontakt.includes('paket'))
})
test('scene errors name the shot, no leftovers in the folder', async () => {
  await assert.rejects(film([{}, { farb: 1 }]), /\[e1\] szene: field "farb" unknown/)
  assert.deepEqual(readdirSync(ordner).filter((n) => n.startsWith('.film-')), [])
})
test('run id: cut fields do not change it, content does', async () => {
  const a = (await film([{}, {}])).einstellungen, b = (await film([{ von: 1 }, { sekunden: 3.5, objekte: {}, kamera: vorlage().einstellungen[1].kamera }])).einstellungen, c = (await film([{ video: 'x.mp4' }])).einstellungen
  assert.equal(a[0].lauf.kennung, b[0].lauf.kennung)
  assert.equal(a[0].lauf.kennung, c[0].lauf.kennung)
  assert.notEqual(a[1].lauf.kennung, b[1].lauf.kennung)
})
test('planning: blende overlaps, schwarz does not, too short is reported', () => {
  const t = (bilder, art, d) => ({ id: 'x', von: 0, bis: bilder, uebergang: { art, bilder: d } })
  const p = plane([t(97, 'schnitt', 0), t(49, 'blende', 10), t(49, 'schwarz', 11)], 24)
  assert.equal(p.bilder, 97 + 49 - 10 + 49)
  assert.deepEqual(p.teile.map((x) => x.start), [0, 87, 136])
  assert.throws(() => plane([t(8, 'schnitt', 0), t(49, 'blende', 10)], 24), /too short/)
  assert.throws(() => plane([t(49, 'schnitt', 0), t(19, 'blende', 10), t(49, 'blende', 10)], 24), /too short/)
})

async function exakt(einstellungen, soll, mehr) {
  const f = await film(einstellungen, mehr), { plan, ziel } = await schneideFilm(f)
  assert.equal(plan.bilder, soll)
  assert.equal(dekodiert(ziel), soll)
  const ton = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=duration', '-of', 'csv=p=0', ziel]).toString())
  assert.ok(Math.abs(ton - soll / 24) < 0.05, `sound ${ton} s instead of ${soll / 24} s`)
  assert.deepEqual(readdirSync(f.ordner).filter((n) => !n.startsWith('uebergang-')).sort(), ['film.mp4', 'schnittliste.json']) // no leftovers
  return { plan, ziel }
}

test('hard cut, blende, schwarz mixed, one clip without sound: frame-accurate', async () => {
  clip('weiss.mp4', 97, { farbe: 'white' }); clip('grau.mp4', 49, { farbe: 'gray', ton: false }); clip('t.mp4', 49)
  const { ziel } = await exakt([
    { video: 'weiss.mp4' },
    { video: 'grau.mp4', uebergang: { art: 'blende', dauer: 0.5 } },
    { video: 't.mp4', uebergang: { art: 'schnitt' } },
    { video: 'weiss.mp4', uebergang: { art: 'schwarz', dauer: 0.5 } }
  ], 97 + 49 - 12 + 49 + 97)
  const h = helligkeit(ziel), weiss = h[0], grau = h[97]
  assert.ok(weiss > 240 && grau > 110 && grau < 145)
  assert.ok(h[84] > 240 && h[85] > 230, 'crossfade starts at frame 85')
    for (let i = 86; i < 97; i++) assert.ok(h[i] <= h[i - 1], 'crossfade falls steadily at ' + i)
  assert.ok(h[91] < h[87] - 30 && h[91] > h[96] + 30, 'mid crossfade the brightness is in between')
  assert.ok(Math.abs(h[97] - grau) < 3)
  const naht = 134 + 49 // black: lowest point at the seam
  assert.ok(Math.min(h[naht - 1], h[naht]) < 5 && h[naht + 6] > 240)
})
test('licht: a coloured fade leaves all following frames as they are, the end card too', async () => {
  clip('blau.mp4', 25, { farbe: '0x203060' }); clip('gruen.mp4', 25, { farbe: '0x306020' }); clip('rot.mp4', 25, { farbe: '0x602030' })
  const farben = (datei) => { const d = ffmpeg(['-i', datei, '-vf', 'scale=1:1:flags=area,format=rgb24', '-f', 'rawvideo', '-']); return Array.from({ length: d.length / 3 }, (_, i) => [...d.subarray(3 * i, 3 * i + 3)]) }
  const teile = (licht) => [{ video: 'blau.mp4' }, { video: 'gruen.mp4', ...(licht ? { uebergang: { art: 'licht', dauer: 0.25 } } : {}) }, { video: 'rot.mp4' }], karte = { endkarte: { sekunden: 1, farbe: '#101820' } }
  const ohne = farben((await schneideFilm(await film(teile(false), karte))).ziel), mit = farben((await schneideFilm(await film(teile(true), karte))).ziel)
  assert.equal(mit.length, ohne.length)
  const anders = mit.flatMap((x, i) => x.some((v, j) => Math.abs(v - ohne[i][j]) > 4) ? [i] : [])
  assert.ok(anders.length >= 3 && anders.every((i) => i >= 22 && i <= 30), 'only the frames in the light differ: ' + anders.join(' '))
})
test('von and bis frame-accurate, other size and fps, morph, sound file', async () => {
  clip('a.mp4', 97); clip('klein.mp4', 60, { groesse: '320x240', fps: 30, ton: false })
  ffmpeg(['-f', 'lavfi', '-i', 'sine=f=200:d=1', join(ordner, 'musik.wav')])
  const zwei = [{ video: 'a.mp4', von: 1, bis: 2.5 }, { video: 'klein.mp4', uebergang: { art: 'verschmelzen' } }]
  const f = await film(zwei)
  await assert.rejects(schnittliste(f), /uebergang-e0-e1\.mp4 is missing/)
  execFileSync('mkdir', ['-p', f.ordner])
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=768x512:r=24', '-frames:v', '25', join(f.ordner, 'uebergang-e0-e1.mp4')])
  const { plan, ziel } = await schneideFilm({ ...f, ton: 'musik.wav' })
  assert.equal(plan.bilder, 36 + 25 + 48)
  assert.equal(dekodiert(ziel), plan.bilder)
  assert.deepEqual(plan.teile.map((t) => [t.id, t.start, t.bilder]), [['e0', 0, 36], ['e0-e1', 36, 25], ['e1', 61, 48]])
  // first frame of the film is frame 24 of the source
  const bild = (datei, n) => ffmpeg(['-i', datei, '-vf', `select=eq(n\\,${n}),scale=96:64,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'])
  const abstand = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length
  const soll = bild(join(ordner, 'a.mp4'), 24)
  assert.ok(abstand(bild(ziel, 0), soll) < abstand(bild(ziel, 0), bild(join(ordner, 'a.mp4'), 23)))
  assert.ok(abstand(bild(ziel, 0), soll) < abstand(bild(ziel, 0), bild(join(ordner, 'a.mp4'), 25)))
  assert.equal(miss(ziel, 24).ton, true)
})
test('long chain: 25 shots with crossfades stay frame-accurate', async () => {
  clip('k.mp4', 17)
  await exakt(Array.from({ length: 25 }, (_, i) => ({ video: 'k.mp4', uebergang: i ? { art: 'blende', dauer: 0.2 } : undefined })), 17 * 25 - 5 * 24)
})
test('sound without audio track and too long names are named clearly', async () => {
  clip('stumm.mp4', 17, { ton: false })
  await assert.rejects(schneideFilm(await film([{ video: 'stumm.mp4' }], { ton: 'stumm.mp4' })), /ton: "stumm\.mp4" has no audio track/)
  const lang = (n) => (f) => { f.name = 'a'.repeat(n); f.einstellungen[0].id = 'b'.repeat(31) }
  scheitert(lang(33), /film name and id together/)
  const f = vorlage(); lang(32)(f); assert.equal(baueFilm(f).einstellungen[0].szene.name.length, 64)
})
test('missing video, paths outside, bis past the end, newest video', async () => {
  await assert.rejects(schnittliste(await film([{}])), /no video-\*\.mp4/)
  await assert.rejects(schnittliste(await film([{ video: '/etc/hosts' }])), /only relative/)
  await assert.rejects(schnittliste(await film([{ video: '../'.repeat(12) + 'etc/hosts' }])), /outside/)
  clip('a2.mp4', 25)
  await assert.rejects(schnittliste(await film([{ video: 'a2.mp4', bis: 2 }])), /do not fit/)
  await assert.rejects(schnittliste(await film([{ video: 'a2.mp4', von: 2 }])), /do not fit/)
  writeFileSync(join(ordner, 'kaputt.mp4'), 'x')
  await assert.rejects(schnittliste(await film([{ video: 'kaputt.mp4' }])), /ffprobe/)
  const f = await film([{}]), lauf = f.einstellungen[0].ordner
  execFileSync('mkdir', ['-p', lauf])
  execFileSync('cp', [join(ordner, 'a2.mp4'), join(lauf, 'video-alt.mp4')])
  execFileSync('touch', ['-t', '202001010000', join(lauf, 'video-alt.mp4')])
  execFileSync('cp', [join(ordner, 'a2.mp4'), join(lauf, 'video-neu.mp4')])
  assert.equal((await schnittliste(f)).teile[0].datei, join(lauf, 'video-neu.mp4'))
})
test('line cross only on a clear side swap of the same two', () => {
  const m = (a, b, wa = [-1, 0], wb = [1, 0]) => ({ mann: { bild: a, welt: wa }, frau: { bild: b, welt: wb } })
  assert.deepEqual(sprung(m(-0.5, 0.5), m(0.4, -0.4)), ['frau', 'mann'])
  assert.equal(sprung(m(-0.5, 0.5), m(-0.2, 0.3)), null)
  assert.equal(sprung(m(-0.5, 0.5), m(0.05, -0.05)), null) // camera almost on the line
  assert.equal(sprung(m(-0.5, 0.5), m(0.4, -0.4, [1, 0], [-1, 0])), null) // figures themselves swapped
  assert.equal(sprung(m(-0.5, 0.5), m(null, -0.4)), null)
  assert.equal(sprung(m(-0.5, 0.5), { mann: { bild: 0.4, welt: [0, 0] } }), null)
})

test('zugleich: limited, messages in list order, after an error nothing new starts and running work ends first', async () => {
  const warte = (ms) => new Promise((ja) => setTimeout(ja, ms)), gemeldet = [], offen = { jetzt: 0, meist: 0 }
  const aus = await zugleich([30, 5, 20, 1, 10], async (ms, i) => { offen.meist = Math.max(offen.meist, ++offen.jetzt); await warte(ms); offen.jetzt--; return i }, (ms, i) => gemeldet.push([ms, i]), 3)
  assert.deepEqual(aus, [0, 1, 2, 3, 4]); assert.deepEqual(gemeldet, [[30, 0], [5, 1], [20, 2], [1, 3], [10, 4]]); assert.equal(offen.meist, 3)
  const fertig = [], nur = []
  await assert.rejects(zugleich([5, 1, 30, 1, 1], async (ms, i) => { await warte(ms); if (i === 1) throw new Error('kaputt'); fertig.push(i) }, (_, __) => nur.push(1), 3), /kaputt/)
  assert.deepEqual(fertig, [0, 2])
  await assert.rejects(zugleich([1], () => 1, () => { throw new Error('Meldung') }), /Meldung/); assert.deepEqual(await zugleich([], () => 1), [])
})
test('shared clock: the sum is the time that really passed, even if something fails', async () => {
  const teile = geteilteUhr(), t = Date.now(), warte = (ms) => new Promise((ja) => setTimeout(ja, ms)), zeiten = await Promise.all([60, 60, 120].map((ms) => teile(() => warte(ms)).then(([, z]) => z.sekunden)))
  const ganz = (Date.now() - t) / 1000, summe = zeiten.reduce((a, b) => a + b); assert.ok(Math.abs(summe - ganz) < 0.03, summe + ' ' + ganz); assert.ok(zeiten[2] > zeiten[0])
  await assert.rejects(teile(async () => { throw new Error('x') })); const [r, z] = await teile(() => warte(20)); assert.equal(r, undefined); assert.ok(z.sekunden > 0.015 && z.sekunden < 0.06)
})
test('line cross on the real frame: the check already measures both ends, what cannot be built does not hold up the report', async () => {
  const mensch = (form, x) => ({ form, ort: [x, 0, 0], tags: [{ text: 'a person' }] }), kam = (z) => ({ kamera: { schluessel: [{ ort: [0, 1.5, z], ziel: [0, 1.2, 0] }] } }), pfad = join(ordner, 'achse.json')
  const roh = { name: 'achse', groesse: [384, 256], natuerlich: false, welt: { sekunden: 1, objekte: { mann: mensch('person.man', -0.6), frau: mensch('person.woman', 0.6) } }, einstellungen: [{ id: 'vorn', ...kam(4) }, { id: 'nochmal', ...kam(3.5) }, { id: 'hinten', ...kam(-4) }] }
  const oeffne = () => { writeFileSync(pfad, JSON.stringify(roh)); return oeffneFilm(pfad, { wurzel: ordner }) }
  const allein = await achsenHinweise(await oeffne()), f = await oeffne(), folge = []
  await pruefeFilm(f, (e) => folge.push(e.id)); assert.deepEqual(folge, ['vorn', 'nochmal', 'hinten'])
  assert.deepEqual(f.einstellungen.map((e) => [...e.leute.keys()]), [[1], [0, 1], [0]])
  const sprungt = (h) => h.filter((x) => x.startsWith('Line cross')); assert.deepEqual(sprungt(allein), ['Line cross nochmal -> hinten: frau and mann swap left and right in frame (180-degree rule)']); assert.deepEqual(sprungt(await achsenHinweise(f)), sprungt(allein))
  roh.einstellungen[1].objekte = { bank: { form: 'prim.cube', ort: [0, 0, -2], tags: [{ text: 'a bench' }] }, tasse: { form: 'prim.cube', groesse: 0.1, ort: [9, 0, 9], auf: 'bank', tags: [{ text: 'a cup' }] } }
  const g = await oeffne(), arten = []
  await pruefeFilm(g, (e, b) => arten.push(b.befunde.some((x) => x.art === 'aufbau'))); assert.deepEqual(arten, [false, true, false])
  assert.deepEqual(sprungt(await achsenHinweise(g)), [])
})

// ---------- alles, with stand-in programs instead of models ----------

const ERSATZ = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process')
const [skript, ...r] = process.argv.slice(2), was = path.basename(skript, '.py')
fs.appendFileSync(path.join(__dirname, 'rufe.txt'), (was === 'nachher' ? r[0] : was) + ' ' + r.join(' ') + '\\n')
const wert = (k) => r.includes(k) ? r[r.indexOf(k) + 1] : undefined, seed = wert('--seed') || '1'
if (fs.existsSync(path.join(__dirname, 'voll')) && was === 'video' && r[0].includes('steht')) { console.error('Video braucht rund 24 GB, frei sind 9 GB'); process.exit(75) }
if (fs.existsSync(path.join(__dirname, 'weg')) && was === 'video') process.kill(process.pid, 'SIGKILL')
if (seed === '13' && was === 'video') { console.error('Traceback\\nRuntimeError: Modell kaputt'); process.exit(3) }
const video = (ziel, ordner, bilder, extra) => {
  const a = JSON.parse(fs.readFileSync(path.join(ordner, 'auftrag.json'))), [b, h] = a.groesse.map((x) => x * (extra.gross || 1))
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=' + b + 'x' + h + ':r=24', '-frames:v', String(bilder || a.bilder), '-metadata', 'comment=' + r.join(' '), '-pix_fmt', 'yuv420p', ziel])
}
const fertig = (ordner, name, extra = {}) => { video(path.join(ordner, name), ordner, 0, extra); console.log('Fortschritt\\n' + JSON.stringify({ video: name })) }
if (was === 'bewegung') {
  const s = JSON.parse(fs.readFileSync(r[0]))
  if (s.seed === 13) { console.error('Bewegungsmodell kaputt'); process.exit(3) }
  s.name += '-natuerlich'; s.objekte.mann.farbe = '#111111'
  fs.writeFileSync(r[0].replace(/\\.json$/, '-natuerlich.json'), JSON.stringify(s))
} else if (was === 'finish') { if (wert('--film')) for (const c of JSON.parse(fs.readFileSync(wert('--film'))).clips) fs.copyFileSync(c.video, c.ziel) }
else if (was === 'video') { // name and record as in python/video.py, the default here without a suffix. Only the record says that it is a draft
  const p = wert('--profil'), klein = r.includes('--entwurf'), n = 'video-s' + seed + (klein ? '-128x128' : '') + (p === '${PROFILE[VORGABE]}' ? '' : '-' + p)
  fs.writeFileSync(path.join(r[0], n + '.json'), JSON.stringify({ video: n + '.mp4', art: klein ? 'entwurf' : 'ganz', seed: Number(seed), profil: klein ? { ltx: 'entwurf', ltx25: 'entwurf25' }[p] || p : p })); fertig(r[0], n + '.mp4')
}
else if (r[0] === 'verschmelzen') video(r[3], r[1], 25, {})
else fertig(r[1], path.basename(wert('--video'), '.mp4') + (r[0] === 'gross' ? '-x2' : '-gesicht') + '.mp4', { gross: r[0] === 'gross' ? 2 : 1 })
`

async function kette(mehr = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'regie-alles-')), ersatz = join(dir, 'ersatz.js'), pfad = join(dir, 'film.json')
  writeFileSync(ersatz, ERSATZ); chmodSync(ersatz, 0o755)
  process.env.REGIE_VIDEO_PYTHON = process.env.REGIE_PYTHON = ersatz
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', join(dir, 'mann.png')])
  const person = (form, x, bilder) => ({ form, ort: [x, 0, 0], tags: [{ text: 'a person', bilder }] })
  const roh = {
    name: 'kette', groesse: [256, 256], look: 'ohne', ...mehr,
    welt: { sekunden: 1, objekte: { mann: person('person.man', -0.5, ['mann.png']), frau: person('person.woman', 0.5, ['fehlt.png']) }, kamera: { schluessel: [{ ort: [0, 1.3, 4], ziel: [0, 1, 0] }] } },
    einstellungen: [
      { id: 'geht', objekte: { mann: { weg: [{ t: 0, ort: [-0.8, 0, 0] }, { t: 1, ort: [-0.4, 0, 0] }] } } },
      { id: 'steht', sekunden: 1.3 }
    ]
  }
  const oeffne = () => { writeFileSync(pfad, JSON.stringify(roh)); return oeffneFilm(pfad, { wurzel: dir }) }
  const rufe = () => existsSync(join(dir, 'rufe.txt')) ? readFileSync(join(dir, 'rufe.txt'), 'utf8').trim().split('\n') : []
  /** Runs "alles" and returns which programs were called along the way. */
  const lauf = async (wahl) => {
    const vorher = rufe().length, zeilen = [], r = await allesFilm(await oeffne(), wahl, (z) => zeilen.push(z))
    assert.equal(dekodiert(r.ziel), r.plan.bilder)
    return { ...r, zeilen, was: rufe().slice(vorher).map((z) => z.split(' ')[0]).sort() }
  }
  return { dir, roh, oeffne, rufe, lauf, ende: () => rmSync(dir, { recursive: true, force: true }) }
}

test('alles: "stufe": "effekte" leaves the effect out of the video, and that is said', async () => {
  const k = await kette(); k.roh.einstellungen[1].effekte = { dunst: { art: 'huelle', text: 'haze', form: 'bild', halten: 1, stufe: 'effekte' } }
  try {
    const a = await k.lauf(), fehlt = a.zeilen.filter((z) => /missing in the video because "stufe": "effekte" is set/.test(z)); assert.equal(fehlt.length, 1); assert.match(fehlt[0], /^NOTE \[steht\] .*: dunst\./)
    assert.deepEqual(a.was, ['bewegung', 'video', 'video'])
  } finally { k.ende() }
})

test('alles: with models switched off it stops before rendering', async () => {
  const k = await kette(), alt = process.env.REGIE_VIDEO_PYTHON
  try {
    delete process.env.REGIE_VIDEO_PYTHON; process.env.REGIE_MODELLE = 'aus'
    const zeilen = []
    await assert.rejects(k.oeffne().then((f) => allesFilm(f, {}, (z) => zeilen.push(z))), /models are switched off .*geht, steht/)
    assert.deepEqual(zeilen, [], 'no minutes of checking first')
    assert.deepEqual(k.rufe(), []); assert.ok(!readdirSync(k.dir, { recursive: true }).some((d) => d.endsWith('.mp4')))
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; k.ende() }
})

test('alles: whole chain, resumable, a changed cut never recomputes', async () => {
  const k = await kette()
  try {
    const a = await k.lauf()
    assert.deepEqual(a.was, ['bewegung', 'video', 'video'])
    assert.ok(a.zeilen.some((z) => /NOTE \[geht\] .*fehlt\.png/.test(z)) && a.zeilen.some((z) => /^\[geht\] video: [\d.]+ s$/.test(z)))
    assert.deepEqual((await k.lauf()).was, [])

    k.roh.einstellungen[0].von = 0.25; k.roh.einstellungen[0].bis = 0.75
    k.roh.einstellungen[1].uebergang = { art: 'blende', dauer: 0.25 }
    const b = await k.lauf()
    assert.deepEqual(b.was, [])
    assert.equal(b.plan.bilder, 12 + 33 - 6)
    // "film schnitt" alone finds the videos from the folder of the natural motion
    assert.equal((await schneideFilm(await k.oeffne())).plan.bilder, b.plan.bilder)

    k.roh.einstellungen[1].seed = 5
    assert.deepEqual((await k.lauf()).was, ['video'])

    const c = await k.lauf({ gesicht: true, gross: true })
    assert.deepEqual(c.was, ['gesicht', 'gesicht', 'gross', 'gross'])
    assert.ok(c.plan.teile.every((t) => t.datei.endsWith('-gesicht-x2.mp4')))
    assert.deepEqual(miss(c.ziel, 24).groesse, [512, 512]) // large stays large
    assert.deepEqual((await k.lauf({ gesicht: true, gross: true })).was, [])
    const d = await k.lauf()
    assert.deepEqual(d.was, [])
    assert.ok(d.plan.teile.every((t) => !t.datei.includes('gesicht')))
    assert.ok((await schnittliste(await k.oeffne())).teile.every((t) => !t.datei.includes('gesicht')))

    const e = await k.lauf({ entwurf: true })
    assert.deepEqual(e.was, ['video', 'video'])
    assert.ok(e.ziel.endsWith('film-entwurf.mp4'))
    assert.deepEqual((await k.lauf()).was, [])

    rmSync(d.plan.teile[0].datei)
    assert.deepEqual((await k.lauf()).was, ['video'])
    writeFileSync(d.plan.teile[0].datei, 'halb geschrieben')
    assert.deepEqual((await k.lauf()).was, ['video'])

    k.roh.natuerlich = false
    assert.deepEqual((await k.lauf()).was, ['video'])
  } finally { k.ende() }
})

test('alles: inserting, reordering or deleting a line computes only what is new', async () => {
  const k = await kette({ natuerlich: false }), { objekte } = k.roh.welt; delete k.roh.welt
  const [a, b, c] = ['0..1 stand frau nah 50mm', '1..2 stand mann nah 50mm', '2..3.2 stand frau halbtotal 35mm'], neu = '0.5..1.5 stand mann halbtotal 35mm'
  const orte = (plan) => plan.teile.map((t) => realpathSync(t.datei)), mit = async (...zeilen) => { k.roh.einstellungen = zeilen; const r = await k.lauf(); return { was: r.was, ids: r.plan.teile.map((t) => t.id).join(' '), videos: orte(r.plan) } }
  k.roh.szenen = { platz: { sekunden: 4, objekte } }
  try {
    const x = await mit(a, b, c); assert.deepEqual(x.was, ['video', 'video', 'video'])
    const [va, vb, vc] = x.videos, y = await mit(a, neu, b, c)
    assert.deepEqual(y.was, ['video'], 'inserted'); assert.equal(y.ids, 's1 s2 s3 s4', 'numbering still starts at the front'); assert.deepEqual([y.videos[0], ...y.videos.slice(2)], [va, vb, vc]); assert.ok(!x.videos.includes(y.videos[1]))
    assert.deepEqual(await mit(a, neu, b, c), { ...y, was: [] }, 'once more')
    const um = await mit(c, a, b); assert.deepEqual(um, { was: [], ids: 's1 s2 s3', videos: [vc, va, vb] }, 'reordered')
    assert.deepEqual((await mit(b, neu)).videos, [vb, y.videos[1]], 'deleted')
    assert.deepEqual(orte(await schnittliste(await k.oeffne())), [vb, y.videos[1]], '"film schnitt" finds them too')
    assert.deepEqual((await mit({ id: 'mann', szene: 'platz', von: 1, bis: 2, kamera: 'stand mann nah 50mm' }, neu)).was, [], 'an own name does not change the content either')
    const anders = await mit(a, neu, '1..2 stand mann nah 85mm', c); assert.deepEqual(anders.was, ['video'], 'only the changed one'); assert.deepEqual([anders.videos[0], anders.videos[1], anders.videos[3]], [va, y.videos[1], vc])
    assert.deepEqual((await mit(a, neu, '1..2 stand mann nah 85mm', c)).was, [])
    // Under one name there is often more than one content: afterwards d is only in "s2", e in "s2" and "s3". Swapped, e has to move over to "s3", although it is in second place
    const d = '1..2 stand frau nah 85mm', e = '2..3 stand mann nah 85mm'; k.roh.name = 'tausch'
    await mit(a, d); await mit(a, e); assert.deepEqual((await mit(a, d, e)).was, ['video'], 'two contents under one name: one recomputes'); assert.deepEqual((await mit(a, e, d)).was, [], 'swapped')
    // The same shot twice: on the next opening they do not swap, a change made by hand stays where it was
    k.roh.name = 'doppelt'; await mit(d, a, c); const zwei = await mit(d, a, a, c); assert.deepEqual(zwei.was, ['video']); assert.deepEqual(await mit(d, a, a, c), { ...zwei, was: [] })
    k.roh.name = 'vorn'; await mit(a, b, c); const zwillinge = await mit(c, c, b); assert.deepEqual(zwillinge.was, ['video']); assert.deepEqual(orte(await schnittliste(await k.oeffne())), zwillinge.videos, 'even when both are only now finished'); assert.deepEqual(await mit(c, c, b), { ...zwillinge, was: [] })
    k.roh.name = 'weicht'; await mit(a, b, b); await mit(a, a, b); assert.deepEqual((await mit(b, a, a)).was, [], 'whoever moved aside takes no second name')
    // A draft under its own number does not hold back the finished video under another one
    k.roh.name = 'entwurf'; k.roh.einstellungen = [a, b]; await k.lauf({ entwurf: true }); await mit(a, c); await mit(a, c, b); assert.deepEqual((await mit(a, b)).was, [], 'finished beats draft')
    // Another film whose name starts the same way is another film
    k.roh.name = 'tausch-alt'; const alt = await mit(b); k.roh.name = 'tausch'; const fremd = await mit(b)
    assert.deepEqual([alt.was, fremd.was], [['video'], ['video']]); assert.notEqual(alt.videos[0], fremd.videos[0])
  } finally { k.ende() }
})

test('alles: if a video fails the acceptance check, it only reports. With "neuwurf" there is exactly one second take, and the better one stays', async () => {
  const k = await kette(), pruefer = join(k.dir, 'pruefer.js'), gemessen = () => readFileSync(join(k.dir, 'gemessen.txt'), 'utf8').trim().split('\n').length
  try {
    // The first take of "geht" fails, the second does not. "steht" always fails, there the first one stays
    writeFileSync(pruefer, `#!/usr/bin/env node
require('node:fs').appendFileSync(${JSON.stringify(join(k.dir, 'gemessen.txt'))}, 'x\\n')
const [, , , ordner, video, , akte] = process.argv, zweiter = /-s1\\d{3}/.test(video), fremd = { art: 'mensch_zuviel', schwere: 3, von: 0, bis: 1, ort: null, text: 'Fremder' }
const b = ordner.includes('steht') ? (zweiter ? [fremd, fremd] : [fremd]) : zweiter ? [] : [fremd]
require('node:fs').writeFileSync(akte, JSON.stringify({ bestanden: !b.length, befunde: b, zahlen: {} })); process.exit(b.length ? 4 : 0)
`); chmodSync(pruefer, 0o755)
    process.env.REGIE_ABNAHME_PYTHON = pruefer
    for (let i = 0; i < 2; i++) { // uncalibrated, the acceptance check recomputes nothing on its own, it only reports
      const o = await k.lauf(); assert.equal(o.was.filter((w) => w === 'video').length, i ? 0 : 2); assert.ok(o.plan.teile.every((t) => /-s1\.mp4$/.test(t.datei)))
      for (const id of ['geht', 'steht']) assert.deepEqual([o.zeilen.filter((z) => z === `acceptance check [${id}]: failed`).length, o.zeilen.filter((z) => z.startsWith(`NOTE [${id}] no second take`) && z.includes('"neuwurf": true')).length], [1, 1])
    }
    k.roh.neuwurf = 'ja'; await assert.rejects(k.oeffne(), /neuwurf: true or false/)
    k.roh.neuwurf = true
    const a = await k.lauf({ gross: false }), je = Object.fromEntries(a.plan.teile.map((t) => [t.id, t.datei]))
    assert.deepEqual(a.was, ['video', 'video'])
    assert.match(je.geht, /-s1\d{3}/)
    assert.doesNotMatch(je.steht, /-s1\d{3}/)
    const b = await k.lauf() // resuming computes and measures nothing anew and keeps the choice
    assert.deepEqual(b.was, []); assert.equal(gemessen(), 4); assert.deepEqual(b.plan.teile.map((t) => t.datei), a.plan.teile.map((t) => t.datei))
    delete k.roh.neuwurf; const c = await k.lauf() // second takes already computed keep counting, otherwise a finished film would silently switch to the worse video
    assert.deepEqual(c.was, []); assert.deepEqual(c.plan.teile.map((t) => t.datei), a.plan.teile.map((t) => t.datei))
    k.roh.neuwurf = true; lege(dirname(je.steht), 'video-s1-mann5.mp4', { art: 'objekt', seed: 5 }); k.roh.einstellungen[0].von = 0.1
    const d = await k.lauf(); assert.deepEqual(d.was, []); assert.match(d.plan.teile[1].datei, /mann5/, 'what was edited by hand is not rerolled')
  } finally { delete process.env.REGIE_ABNAHME_PYTHON; k.ende() }
})

/** Stores a result of nachher.py or video.py with its record, as old as wanted. */
function lege(ordner, name, akte, { bilder = 33, vor = 0, farbe = 'blue' } = {}) {
  const ziel = join(ordner, name), zeit = new Date(Date.now() - vor)
  ffmpeg(['-f', 'lavfi', '-i', `color=c=${farbe}:s=256x256:r=24`, '-frames:v', String(bilder), '-pix_fmt', 'yuv420p', ziel])
  writeFileSync(ziel.replace('.mp4', '.json'), JSON.stringify({ video: name, ...akte })); utimesSync(ziel, zeit, zeit); return ziel
}
const kurz = (pfad) => pfad.split('/').slice(-3).join('/') // on the Mac the temp folder is sometimes preceded by /private, sometimes not
const bleibt = (r, id) => r.zeilen.filter((z) => z.startsWith(`[${id}] edited by hand, kept: `)).map((z) => z.split(': ')[1])

test('edited by hand stays: alles and cut take the result of nachher.py until the scene changes', async () => {
  const k = await kette()
  try {
    const a = await k.lauf(), [geht, steht] = a.plan.teile.map((t) => t.datei), liste = async () => { const p = await schnittliste(await k.oeffne()); return { ...p, dateien: p.teile.map((t) => kurz(t.datei)) } }
    const mann = lege(dirname(steht), 'video-s1-mann5.mp4', { art: 'objekt', seed: 5, aus: steht }), zeit = lege(dirname(geht), 'video-s1-t0-83.mp4', { art: 'zeit', seed: 3, aus: geht }, { bilder: 25 })
    lege(dirname(steht), 'video-s1-klein-frau2.mp4', { art: 'objekt', seed: 2, vorlaeufig: 'entwurf' }, { vor: -5000 }) // a changed draft displaces nothing finished
    for (let i = 0; i < 2; i++) {
      const b = await k.lauf()
      assert.deepEqual(b.was, []); assert.deepEqual(b.plan.teile.map((t) => kurz(t.datei)), [zeit, mann].map(kurz)); assert.deepEqual([bleibt(b, 'geht'), bleibt(b, 'steht')], [['video-s1-t0-83.mp4'], ['video-s1-mann5.mp4']])
      const s = await liste(); assert.deepEqual(s.dateien, [zeit, mann].map(kurz)); assert.match(s.hinweise.join('\n'), /\[steht\] edited by hand, kept: video-s1-mann5\.mp4/)
    }
    // This is how "alles" used to leave it: the chain's version newer than the change
    const pfad = join(k.dir, 'ausgabe/kette/stand-steht.json'), stand = JSON.parse(readFileSync(pfad)); delete stand.hand
    writeFileSync(pfad, JSON.stringify({ ...stand, video: basename(steht) })); utimesSync(steht, new Date(), new Date()); utimesSync(mann, new Date(Date.now() - 9000), new Date(Date.now() - 9000))
    assert.deepEqual((await liste()).dateien, [zeit, mann].map(kurz))

    const g = await k.lauf({ gross: true }) // post step on request builds on top of the change
    assert.deepEqual(g.was, ['gross', 'gross']); assert.match(g.plan.teile[1].datei, /video-s1-mann5-x2\.mp4$/)
    assert.deepEqual((await liste()).dateien, g.plan.teile.map((t) => kurz(t.datei)), 'the cut shows what "alles" took last')
    assert.deepEqual((await k.lauf()).plan.teile.map((t) => kurz(t.datei)), [zeit, mann].map(kurz))
    const doppelt = lege(dirname(steht), 'video-s1-mann5-x2.mp4', { art: 'gross', seed: 1, aus: mann })
    const h = await k.lauf({ gross: true }); assert.deepEqual(h.was, []); assert.equal(kurz(h.plan.teile[1].datei), kurz(doppelt), 'not upscaled again')

    k.roh.einstellungen[1].objekte = { mann: { blick: 20 } }
    const n = await k.lauf(); assert.deepEqual(n.was, ['video'], 'other scene, recomputed'); assert.deepEqual([bleibt(n, 'geht').length, bleibt(n, 'steht').length], [1, 0])
    rmSync(zeit); assert.equal(kurz((await k.lauf()).plan.teile[0].datei), kurz(geht), 'file deleted: the chain version again')
  } finally { k.ende() }
})

test('edited by hand: the result of "aendern" in the new run folder is not computed again, also with models switched off', async () => {
  const k = await kette(), alt = process.env.REGIE_VIDEO_PYTHON, pruefer = join(k.dir, 'pruefer.js')
  try {
    await k.lauf()
    k.roh.einstellungen[1].objekte = { mann: { blick: 20 } }
    const e = (await k.oeffne()).einstellungen[1]; await rendere(e.lauf, e.ordner)
    const neu = lege(e.ordner, 'video-s1-g1.mp4', { art: 'aendern', seed: 1, geaendert: ['mann: Lage oder Form'] })
    writeFileSync(pruefer, "#!/usr/bin/env node\nrequire('node:fs').writeFileSync(process.argv[6], JSON.stringify({ bestanden: true, befunde: [], zahlen: {} }))\n"); chmodSync(pruefer, 0o755)
    process.env.REGIE_ABNAHME_PYTHON = pruefer; delete process.env.REGIE_VIDEO_PYTHON; process.env.REGIE_MODELLE = 'aus'
    const a = await k.lauf(); assert.equal(kurz(a.plan.teile[1].datei), kurz(neu)); assert.deepEqual(bleibt(a, 'steht'), ['video-s1-g1.mp4'])
    k.roh.einstellungen[0].objekte.mann.blick = 10
    await assert.rejects(k.lauf(), /models are switched off .*: geht$/m, 'what really needs computing is still named')
    process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE
    assert.deepEqual((await k.lauf()).was, ['bewegung', 'video'])
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; delete process.env.REGIE_ABNAHME_PYTHON; k.ende() }
})

test('edited by hand: if the basis no longer fits, it computes and names the reason', async () => {
  const k = await kette(), nennt = (r, muster) => assert.ok(r.zeilen.some((z) => z.startsWith('NOTE [steht] edited by hand, does not count here: video-s1-mann5.mp4') && muster.test(z)), r.zeilen.join('\n'))
  try {
    const steht = (await k.lauf()).plan.teile[1].datei, mann = lege(dirname(steht), 'video-s1-mann5.mp4', { art: 'objekt', seed: 5, profil: PROFILE[VORGABE] })
    const a = await k.lauf({ profil: 'leicht' }); assert.deepEqual(a.was, ['video', 'video']); nennt(a, /profile/); assert.notEqual(kurz(a.plan.teile[1].datei), kurz(mann))
    assert.notEqual(kurz((await schnittliste(await k.oeffne())).teile[1].datei), kurz(mann), 'the cut follows the last "alles"')
    k.roh.einstellungen[1].video = a.zeilen.join('\n').match(/To use it anyway: "video": "(.*)"/)[1]; assert.equal(kurz((await k.lauf({ profil: 'leicht' })).plan.teile[1].datei), kurz(mann), 'the named way works'); delete k.roh.einstellungen[1].video
    assert.equal(kurz((await k.lauf()).plan.teile[1].datei), kurz(mann), 'without the other profile it counts again')
    // For someone walking, "alles" computes in the run with natural motion. What is in the other folder is not silently lost
    const e = (await k.oeffne()).einstellungen[0]; lege(e.ordner, 'video-s9.mp4', { art: 'ganz', seed: 9 }, { bilder: 25 })
    const d = await k.lauf(); assert.match(d.zeilen.join('\n'), /NOTE \[geht\] edited by hand, does not count here: video-s9\.mp4 .*without natural motion/); assert.doesNotMatch(d.plan.teile[0].datei, /s9/)
  } finally { k.ende() }
})

test('edited by hand: if the newest does not fit, the newest that fits counts, and --gesicht redoes what was rerolled afterwards', async () => {
  const k = await kette(), schnitt = async () => kurz((await schnittliste(await k.oeffne())).teile[1].datei)
  try {
    const steht = (await k.lauf()).plan.teile[1].datei, mann = lege(dirname(steht), 'video-s1-mann5.mp4', { art: 'objekt', seed: 5 }, { vor: 9000 })
    lege(dirname(steht), 'video-s1-leicht.mp4', { art: 'ganz', seed: 1, profil: 'wan' }) // with the scene's seed, but not the chain that the film requires
    for (let i = 0; i < 2; i++) { const a = await k.lauf(); assert.deepEqual(a.was, []); assert.equal(kurz(a.plan.teile[1].datei), kurz(mann)); assert.deepEqual(bleibt(a, 'steht'), ['video-s1-mann5.mp4']); assert.equal(await schnitt(), kurz(mann)) }
    rmSync(mann); const b = await k.lauf(); assert.equal(kurz(b.plan.teile[1].datei), kurz(steht)); assert.match(b.zeilen.join('\n'), new RegExp(`computed separately, does not count here: video-s1-leicht\\.mp4 \\(computed in profile "leicht", required is ${LTX[VORGABE]}\\)`))
    assert.equal(await schnitt(), kurz(steht), 'the cut follows "alles" even when several do not fit')

    const g = await k.lauf({ gesicht: true }); assert.deepEqual(g.was, ['gesicht', 'gesicht']); assert.deepEqual((await k.lauf({ gesicht: true })).was, [])
    lege(dirname(steht), 'video-s1-gesicht-mann7.mp4', { art: 'objekt', seed: 7 }) // rerolled, the head too
    const h = await k.lauf({ gesicht: true }); assert.deepEqual(h.was, ['gesicht']); assert.match(h.plan.teile[1].datei, /video-s1-gesicht-mann7-gesicht\.mp4$/)
    lege(dirname(steht), 'video-s1-mann8-gesicht-x2.mp4', { art: 'gross', seed: 1 }); assert.deepEqual((await k.lauf({ gesicht: true, gross: true })).was, ['gross'], 'only "geht" was not yet upscaled')
  } finally { k.ende() }
})

test('a finished single run with its own seed stays in the film until someone computes the scene seed again', async () => {
  const k = await kette()
  try {
    const steht = (await k.lauf()).plan.teile[1].datei, versuch = lege(dirname(steht), 'video-s1-voll.mp4', { art: 'ganz', seed: 1, profil: 'voll' }), v = await k.lauf()
    assert.deepEqual(v.was, []); assert.equal(kurz(v.plan.teile[1].datei), kurz(steht), 'a slot does not slip into the film by itself'); assert.match(v.zeilen.join('\n'), /does not count here: video-s1-voll\.mp4 \(computed in profile "voll"/); assert.equal(kurz(await neuestes(dirname(steht))), kurz(steht)); rmSync(versuch)
    const eigen = lege(dirname(steht), 'video-s5.mp4', { art: 'ganz', seed: 5 })
    const a = await k.lauf(); assert.deepEqual(a.was, []); assert.equal(kurz(a.plan.teile[1].datei), kurz(eigen)); assert.deepEqual(bleibt(a, 'steht'), ['video-s5.mp4'])
    lege(dirname(steht), 'video-s6.mp4', { art: 'umwelt', seed: 6 }, { vor: -5000 }); assert.equal(kurz((await k.lauf()).plan.teile[1].datei), kurz(eigen), 'an intermediate stage does not count')
    lege(dirname(steht), basename(steht), { art: 'ganz', seed: 1 }, { vor: -9000 })
    assert.equal(kurz((await schnittliste(await k.oeffne())).teile[1].datei), kurz(steht)); assert.equal(kurz((await k.lauf()).plan.teile[1].datei), kurz(steht))
  } finally { k.ende() }
})

test('alles: camera moves with a walking figure, also through its eyes', async () => {
  const k = await kette()
  try {
    k.roh.einstellungen.length = 1
    const [e] = k.roh.einstellungen
    delete k.roh.welt.kamera
    for (const mehr of [{ kamera: { halterung: 'handheld', staerke: 0.2, fahrten: [{ art: 'begleiten', motiv: 'mann' }] } }, { leben: 1 }, { tempo: [{ von: 0.2, bis: 0.6, faktor: 0.7 }] }, { kamera: { fahrten: [{ art: 'pov', motiv: 'mann', nach: 'frau' }] } }]) {
      Object.assign(e, mehr)
      assert.deepEqual((await k.lauf()).was, ['bewegung', 'video'], JSON.stringify(mehr))
    }
  } finally { k.ende() }
})

test('Look: an unknown fokus object is caught before computing', async () => {
  const k = await kette()
  try {
    k.roh.look = { name: 'natuerlich', unschaerfe: 0.8, fokus: 'mann' }
    k.roh.einstellungen[1].look = { fokus: [{ t: 0, auf: 'mann' }, { t: 0.5, auf: 'hund' }] }
    await assert.rejects(k.lauf(), /\[steht\] look\.fokus: object "hund" does not exist in this shot/)
    assert.deepEqual(k.rufe(), [])
    const je = {}
    await pruefeFilm(await k.oeffne(), (e, b) => { je[e.id] = b.befunde.filter((x) => x.art === 'schnitt').map((x) => x.text).join() })
    assert.equal(je.geht, ''); assert.match(je.steht, /"hund"/)
    // without blur, fokus has no effect, a number is a distance
    k.roh.einstellungen[1].look = { fokus: 'hund', unschaerfe: 0 }
    k.roh.einstellungen[0].look = { fokus: 3.5 }
    await k.lauf()
  } finally { k.ende() }
})

test('alles: errors stop before computing, a failed step is resumed later', async () => {
  const k = await kette()
  try {
    k.roh.einstellungen[1].objekte = { mann: { ort: [50, 0, 0] } }
    k.roh.einstellungen[1].objekte.mann.tags = [{ text: 'a man', muss: true }]
    await assert.rejects(k.lauf(), /\[steht\] (unsichtbar|muss-tag)/)
    delete k.roh.einstellungen[1].objekte
    k.roh.einstellungen[1].bis = 9
    await assert.rejects(k.lauf(), /von\/bis/)
    delete k.roh.einstellungen[1].bis
    k.roh.ton = 'nein.mp3'
    await assert.rejects(k.lauf(), /nein\.mp3" is missing/)
    delete k.roh.ton
    assert.deepEqual(k.rufe(), [])

    k.roh.einstellungen[1].seed = 13
    await assert.rejects(k.lauf(), /\[steht\] video: video\.py exited with 3\n[\s\S]*Modell kaputt/)
    assert.equal(k.rufe().filter((z) => z.startsWith('video')).length, 2)
    k.roh.einstellungen[1].seed = 2
    assert.deepEqual((await k.lauf()).was, ['video'])
  } finally { k.ende() }
})

test('alles: if a shot fails before video, the others finish rendering and stay, no video is computed', async () => {
  const k = await kette()
  try {
    k.roh.einstellungen[0].seed = 13
    k.roh.einstellungen.push({ id: 'steht-b', sekunden: 0.7 })
    await assert.rejects(k.lauf(), /\[geht\] bewegung: bewegung\.py exited with 3\n[\s\S]*Bewegungsmodell kaputt/)
    assert.deepEqual(k.rufe().map((z) => z.split(' ')[0]), ['bewegung'])
    k.roh.einstellungen[0].seed = 2
    const a = await k.lauf(), rendern = a.zeilen.filter((z) => /\] rendern: /.test(z))
    assert.deepEqual(a.was, ['bewegung', 'video', 'video', 'video'])
    assert.match(rendern[0], /^\[geht\] rendern: [\d.]+ s$/); assert.deepEqual(rendern.slice(1), ['[steht] rendern: already there, skipped', '[steht-b] rendern: already there, skipped'])
    assert.deepEqual(a.zeilen.filter((z) => /\] check: /.test(z)).map((z) => z.match(/\[(.*)\]/)[1]), ['geht', 'steht', 'steht-b'])
  } finally { k.ende() }
})

test('alles: verschmelzen, own transition stays, lock only for computing', async () => {
  const k = await kette()
  try {
    k.roh.einstellungen[1].uebergang = { art: 'verschmelzen' }
    const sperre = join(k.dir, 'video.lock'), meine = await nimm(sperre)
    await assert.rejects(k.lauf({ sperre }), /video is already running/)
    await gibFrei(sperre, meine)
    const a = await k.lauf({ sperre })
    assert.deepEqual(a.was, ['bewegung', 'verschmelzen', 'video', 'video'])
    assert.equal(a.plan.bilder, 25 + 25 + 33)
    assert.equal(existsSync(sperre), false)
    await nimm(sperre)
    assert.deepEqual((await k.lauf({ sperre })).was, []) // nothing to compute, no lock needed
    rmSync(sperre)
    k.roh.einstellungen[1].seed = 4
    assert.deepEqual((await k.lauf()).was, ['verschmelzen', 'video'])
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=256x256:r=24', '-frames:v', '9', a.plan.teile[1].datei])
    const b = await k.lauf()
    assert.deepEqual(b.was, [])
    assert.equal(b.plan.bilder, 25 + 9 + 33)
  } finally { k.ende() }
})

test('verschmelzen: computes at the visible cut, and what cannot work is caught before computing', async () => {
  const k = await kette()
  try {
    const [a, b] = k.roh.einstellungen, vorab = async (muster) => { const n = k.rufe().length; await assert.rejects(k.lauf(), muster); assert.equal(k.rufe().length, n, 'nothing computed') }
    b.uebergang = { art: 'verschmelzen' }; a.sekunden = 2; a.bis = 0.5
    await vorab(/\[steht\] uebergang verschmelzen: needs 17 frames before the cut and 16 after it, there are 12 and 33\. Use "blende"/)
    a.bis = 1.5; b.von = 0.75
    await vorab(/there are 36 and 15/)
    assert.match(readFileSync(join(WURZEL, 'python/nachher.py'), 'utf8'), /vorn < 17 or hinten < 16/, 'same limit')
    b.von = 0.25; a.video = 'eigen.mp4'
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=256x256:r=24', '-frames:v', '49', '-pix_fmt', 'yuv420p', join(k.dir, 'eigen.mp4')])
    await vorab(/"geht" has its own "video"/)
    delete a.video
    const r = await k.lauf(), ruf = k.rufe().find((z) => z.startsWith('verschmelzen'))
    assert.match(ruf, /--video \S+ --video-b \S+ --bis-a 36 --von-b 6 --seed/); assert.equal(r.plan.bilder, 36 + 25 + 27)
    a.bis = 1.25
    assert.match((await schnittliste(await k.oeffne())).hinweise.join(), /\[steht\] the cut has moved, the morphed middle no longer fits/)
    assert.deepEqual((await k.lauf()).was, ['verschmelzen'], 'another cut needs another middle'); assert.deepEqual((await schnittliste(await k.oeffne())).hinweise.filter((h) => /has moved/.test(h)), [])
    // placed by hand, then it also counts where "alles" could not compute
    a.bis = 0.5; ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=256x256:r=24', '-frames:v', '9', r.plan.teile[1].datei])
    assert.equal((await k.lauf()).plan.bilder, 12 + 9 + 27)
  } finally { k.ende() }
})

for (const [hier, dort] of [['ltx23', 'ltx25'], ['ltx25', 'ltx23']]) test(`profile ${hier}: one pass without coloured 3D video, with draft and post steps, and nothing from the other LTX slips silently into the film`, async () => {
  const k = await kette({ profil: hier }), videos = () => k.rufe().filter((z) => z.startsWith('video')), schalter = ' --profil ' + PROFILE[hier], schnitt = async () => { const p = await schnittliste(await k.oeffne()); return [p.teile.map((t) => basename(t.datei)), p.hinweise.join('\n')] }
  try {
    const a = await k.lauf(), steht = a.plan.teile[1].datei; assert.equal(videos().length, 2); assert.ok(videos().every((z) => z.endsWith(schalter)), videos().join('\n'))
    for (const t of a.plan.teile) assert.equal(existsSync(join(dirname(t.datei), 'rohfarbe.mp4')), false)
    assert.deepEqual((await k.lauf()).was, []); assert.deepEqual((await k.lauf({ profil: PROFILE[hier] })).was, [], 'both names mean the same')
    await k.lauf({ entwurf: true }); assert.ok(videos().slice(2).length === 2 && videos().slice(2).every((z) => z.endsWith(' --entwurf' + schalter)), videos().join('\n'))
    k.roh.profil = dort // the film now asks for the other one, it is not computed yet
    const [namen, hinweise] = await schnitt(); assert.deepEqual(namen, a.plan.teile.map((t) => basename(t.datei))); assert.ok(hinweise.includes(`[steht] computed with ${LTX[hier]}, the film requires ${LTX[dort]}: "alles" takes the required one and computes what is missing. To keep it: "profil": "${hier}" on the film`), hinweise)
    const b = await k.lauf(); assert.deepEqual(b.was, ['video', 'video']); assert.ok(videos().slice(-2).every((z) => z.endsWith(' --profil ' + PROFILE[dort]))); assert.equal((await schnitt())[1], '')
    k.roh.profil = hier; assert.deepEqual((await k.lauf()).was, []); lege(dirname(steht), 'video-s1-mann5.mp4', { art: 'objekt', seed: 5, profil: PROFILE[dort] })
    const c = await k.lauf(); assert.match(c.zeilen.join('\n'), new RegExp(`does not count here: video-s1-mann5\\.mp4 \\(computed with ${LTX[dort]}, required is ${LTX[hier]}\\)`)); assert.equal(basename(c.plan.teile[1].datei), basename(steht))
  } finally { k.ende() }
})

test('models switched off: you can switch between two computed versions, what is missing is named', async () => {
  const k = await kette({ profil: 'ltx23' }), alt = process.env.REGIE_VIDEO_PYTHON, pruefer = join(k.dir, 'pruefer.js'), videos = () => k.rufe().filter((z) => z.startsWith('video')).length
  try {
    writeFileSync(pruefer, `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(process.argv[6], JSON.stringify({ bestanden: true, befunde: [], zahlen: {} }))`); chmodSync(pruefer, 0o755); process.env.REGIE_ABNAHME_PYTHON = pruefer
    k.roh.natuerlich = false; await k.lauf(); k.roh.profil = 'ltx25'; await k.lauf(); assert.equal(videos(), 4)
    delete process.env.REGIE_VIDEO_PYTHON; process.env.REGIE_MODELLE = 'aus'; k.roh.profil = 'ltx23'
    assert.deepEqual((await k.lauf()).was, [])
    k.roh.einstellungen[1].seed = 9; await assert.rejects(k.lauf(), /models are switched off .*: steht$/m); assert.equal(videos(), 4)
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; delete process.env.REGIE_ABNAHME_PYTHON; k.ende() }
})

test('a film without "profil" computed with the other LTX: "alles" names the change of default, an old state is from LTX-2.3', async () => {
  const anderes = Object.keys(LTX).find((x) => x !== VORGABE), k = await kette()
  try {
    await k.lauf({ profil: anderes }); const a = await k.lauf(); assert.deepEqual(a.was, ['video', 'video'])
    assert.ok(a.zeilen.includes(`NOTE last computed with ${LTX[anderes]}: geht, steht. The default is now ${LTX[VORGABE]}. To keep it: "profil": "${anderes}" on the film`), a.zeilen.join('\n'))
    assert.ok(!(await k.lauf()).zeilen.some((z) => z.includes('last computed with')))
    // This is what a state looked like before there were two
    await k.lauf({ profil: 'ltx23' }); for (const id of ['geht', 'steht']) { const p = join(k.dir, 'ausgabe/kette', `stand-${id}.json`), s = JSON.parse(readFileSync(p, 'utf8')); assert.equal(s.profil, 'ltx23'); delete s.profil; writeFileSync(p, JSON.stringify(s)) }
    assert.deepEqual((await k.lauf({ profil: 'ltx23' })).was, [])
  } finally { k.ende() }
})

test('a film without "profil" from the other LTX: single new results in the default enter the cut, old ones are not called "edited by hand", with models off the way out is shown', async () => {
  const anderes = Object.keys(LTX).find((x) => x !== VORGABE), k = await kette(), alt = process.env.REGIE_VIDEO_PYTHON, schnitt = async () => { const p = await schnittliste(await k.oeffne()); return [p.teile.map((t) => basename(t.datei)), p.hinweise] }
  try {
    const a = await k.lauf({ profil: anderes }), ordner = dirname(a.plan.teile[1].datei), stand = join(k.dir, 'ausgabe/kette/stand-steht.json'), vorher = readFileSync(stand, 'utf8')
    // without models: what is missing and how to go on without computing
    delete process.env.REGIE_VIDEO_PYTHON; process.env.REGIE_MODELLE = 'aus'
    await assert.rejects(k.lauf(), (e) => e.message.includes(`would need computing: geht, steht. Done with ${LTX[anderes]}: geht, steht, to keep them: "profil": "${anderes}" on the film`))
    process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE
    // one shot on its own, like "film video": the same seed and a new one
    for (const seed of [1, 7]) {
      lege(ordner, `video-s${seed}-neu.mp4`, { art: 'ganz', seed, profil: PROFILE[VORGABE] })
      const [namen, hinweise] = await schnitt(); assert.equal(namen[1], `video-s${seed}-neu.mp4`)
      assert.ok(!hinweise.some((h) => h.startsWith('[steht]') && /does not count here|the film requires/.test(h)), hinweise.join('\n')); assert.ok(hinweise.some((h) => h.startsWith(`[geht] computed with ${LTX[anderes]}`)))
    }
    // afterwards all again with the other one: what was asked for last counts
    assert.deepEqual((await k.lauf({ profil: anderes })).was, []); assert.equal((await schnitt())[0][1], basename(a.plan.teile[1].datei))
    // computed only with video.py, without a state: nobody changed anything
    for (const s of [1, 7]) rmSync(join(ordner, `video-s${s}-neu.mp4`)); rmSync(stand)
    const h = (await schnitt())[1].filter((x) => x.startsWith('[steht]')); assert.equal(h.length, 1, h.join('\n')); assert.match(h[0], /^\[steht\] computed with .*the film requires/); writeFileSync(stand, vorher)
    // a draft in the default displaces nothing finished, and after a slot it says where the frame comes from
    await k.lauf({ entwurf: true }); assert.deepEqual((await schnitt())[0], a.plan.teile.map((t) => basename(t.datei)))
    await k.lauf({ profil: 'leicht' }); assert.ok((await schnitt())[1].includes(`[steht] computed in profile "leicht", the film requires ${LTX[VORGABE]}: "alles" takes the required one and computes what is missing. To keep it: "profil": "leicht" on the film`))
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; k.ende() }
})

test('models switched off: a draft does not count as finished', async () => {
  const anderes = Object.keys(LTX).find((x) => x !== VORGABE), k = await kette(), alt = process.env.REGIE_VIDEO_PYTHON
  try {
    await k.lauf({ entwurf: true, profil: anderes }); delete process.env.REGIE_VIDEO_PYTHON; process.env.REGIE_MODELLE = 'aus'
    for (const wahl of [{}, { profil: anderes }]) await assert.rejects(k.lauf(wahl), /switched off.*would need computing: geht, steht$/m)
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; k.ende() }
})

test('film rendere: only a slot gets the coloured 3D video', async () => {
  const k = await kette(); k.roh.einstellungen.shift(); k.roh.welt.sekunden = 0.4; delete k.roh.einstellungen[0].sekunden
  try {
    for (const profil of [undefined, 'ltx23', 'ltx25', 'schnell']) { // the slot last: a coloured video that already exists stays
      if (profil) k.roh.profil = profil
      const f = await k.oeffne(); await rendereFilm(f); assert.equal(existsSync(join(f.einstellungen[0].ordner, 'rohfarbe.mp4')), profil === 'schnell', String(profil))
    }
  } finally { k.ende() }
})

test('which video counts: the required LTX before the other, a draft displaces nothing finished and counts for its LTX', async () => {
  const d = mkdtempSync(join(ordner, 'gilt-')), name = async (p) => { const x = await neuestes(d, p); return x && basename(x) }
  lege(d, 'video-a.mp4', { art: 'ganz', profil: 'ltx' }, { vor: 5000 }); assert.equal(await name('ltx25'), 'video-a.mp4', 'better the other than none, the cut names it')
  lege(d, 'video-b.mp4', { art: 'entwurf', profil: 'entwurf25' }, { vor: 4000 }); for (const p of ['ltx23', 'ltx25']) assert.equal(await name(p), 'video-a.mp4')
  lege(d, 'video-d.mp4', { art: 'entwurf', profil: 'entwurf' }, { vor: 3000 }); rmSync(join(d, 'video-a.mp4')); assert.equal(await name('ltx25'), 'video-b.mp4'); assert.equal(await name('ltx23'), 'video-d.mp4')
  lege(d, 'video-c.mp4', { art: 'ganz', profil: 'voll' }); for (const p of ['ltx23', 'ltx25', undefined]) assert.notEqual(await name(p), 'video-c.mp4'); assert.equal(await name('*'), 'video-c.mp4')
  assert.equal(await name(), await name(verlangt()))
})

test('size before computing: the one pass needs 128, the slots 576 and 1152', async () => {
  const alt = process.env.REGIE_VIDEO_PYTHON, k = await kette()
  try {
    delete process.env.REGIE_VIDEO_PYTHON
    for (const [profil, groesse, muster] of [['ltx23', [704, 448], /704 x 448 does not work/], ['ltx25', [704, 448], /704 x 448 does not work/], ['schnell', [768, 512], null], ['schnell', [1152, 640], null], ['schnell', [768, 448], /does not divide cleanly at 576 and 1152/]]) {
      Object.assign(k.roh, { profil, groesse }); process.env.REGIE_MODELLE = 'aus'
      await assert.rejects(k.lauf(), (e) => { assert.match(e.message, /switched off/); if (muster) assert.match(e.message, muster); else assert.doesNotMatch(e.message, /^.*groesse:/m); return true }, profil + groesse)
    }
  } finally { process.env.REGIE_VIDEO_PYTHON = alt; delete process.env.REGIE_MODELLE; k.ende() }
})

test('profile leicht: every video in one stage without LTX, in the film or by switch, and what needs LTX is rejected', async () => {
  const k = await kette({ profil: 'leicht' }), videos = () => k.rufe().filter((z) => z.startsWith('video'))
  try {
    await k.lauf(); assert.equal(videos().length, 2); assert.ok(videos().every((z) => z.endsWith(' --profil wan')), videos().join('\n'))
    assert.deepEqual((await k.lauf({ profil: 'wan' })).was, [], 'both names mean the same')
    for (const x of ['entwurf', 'gesicht', 'gross']) await assert.rejects(k.lauf({ [x]: true }), new RegExp('Profile "leicht" .*: ' + x))
    k.roh.einstellungen[1].uebergang = { art: 'verschmelzen' }; await assert.rejects(k.lauf(), /profile "leicht" has no model for this/)
    delete k.roh.einstellungen[1].uebergang; delete k.roh.profil
    const n = videos().length; await k.lauf(); assert.equal(videos().length, n + 2); assert.ok(videos().slice(n).every((z) => z.endsWith(` --profil ${PROFILE[VORGABE]}`)), 'what applies is always stated')
    const w = await k.lauf({ profil: 'wan' }); assert.deepEqual(w.was, []); assert.ok(w.plan.teile.every((t) => /-wan\.mp4$/.test(t.datei)), 'the switch takes priority')
    await assert.rejects(k.lauf({ profil: 'ltx2' }), /profile "ltx2" does not exist/)
    k.roh.profil = 'wan'; await assert.rejects(k.oeffne(), /profil: ltx23 \| ltx25 \| leicht/, 'model names are never in the film')
  } finally { k.ende() }
})

test('full memory stops and names the reason, the same command resumes', async () => {
  const k = await kette()
  try {
    writeFileSync(join(k.dir, 'voll'), '')
    await assert.rejects(k.lauf(), /^Error: Stopped: Video braucht rund 24 GB, frei sind 9 GB\. Finished work stays, the same command resumes there$/)
    rmSync(join(k.dir, 'voll')); writeFileSync(join(k.dir, 'weg'), '') // this is how macOS itself cleans up when memory runs short
    await assert.rejects(k.lauf(), /^Error: Stopped: Ran out of memory\./)
    rmSync(join(k.dir, 'weg')); assert.deepEqual((await k.lauf()).was, ['video'])
  } finally { k.ende() }
})

test('if the film file changes during motion, the new version counts and is checked again', async () => {
  const k = await kette()
  try {
    const mit = (tu) => k.lauf({ vorher: async () => { tu(); return k.oeffne() } })
    assert.ok(!(await mit(() => {})).zeilen.some((z) => /film file/.test(z)))
    assert.ok((await mit(() => { k.roh.einstellungen[1].bis = 1 })).zeilen.some((z) => /NOTE the film file changed/.test(z)))
    const n = k.rufe().length
    await assert.rejects(mit(() => { k.roh.einstellungen[1].bis = 9; k.roh.einstellungen[1].seed = 8 }), /von\/bis/); assert.equal(k.rufe().length, n)
  } finally { k.ende() }
})

test('cut without state: a newer draft displaces no finished video, alone it is named', async () => {
  const f = await film([{ id: 'halb', seed: 77 }]), [e] = f.einstellungen, lege = (name, art, alt, mehr) => {
    execFileSync('mkdir', ['-p', e.ordner]); clip(name, 97); const ziel = join(e.ordner, name); writeFileSync(ziel, readFileSync(join(ordner, name))); writeFileSync(ziel.replace('.mp4', '.json'), JSON.stringify({ art, ...mehr }))
    utimesSync(ziel, new Date(Date.now() - alt), new Date(Date.now() - alt)); return ziel
  }
  const klein = lege('video-s1-klein.mp4', 'entwurf', 0)
  assert.equal(await neuestes(e.ordner), klein); assert.match((await schnittliste(f)).hinweise.join(), /\[halb\] only a draft \(video-s1-klein\.mp4\)/)
  const gesicht = lege('video-s1-klein-gesicht.mp4', 'gesicht', -1000, { vorlaeufig: 'entwurf' })
  assert.equal(await neuestes(e.ordner), gesicht); assert.match((await schnittliste(f)).hinweise.join(), /\[halb\] only a draft \(video-s1-klein-gesicht\.mp4\)/, 'post-processed it stays a draft')
  const ganz = lege('video-s1.mp4', 'ganz', 60000); lege('video-s2.mp4', 'umwelt', 0)
  assert.equal(await neuestes(e.ordner), ganz); assert.doesNotMatch((await schnittliste(f)).hinweise.join(), /only a draft/)
})

test('stage versions: read from kette.py, only those of the profile, empty if none given', () => {
  const q = readFileSync(join(WURZEL, 'python/kette.py'), 'utf8')
  assert.deepEqual(Object.keys(fassungen(q, 'schnell')), ['umwelt', 'oberflaeche']); assert.deepEqual(Object.keys(fassungen(q, 'wan')), ['oberflaeche'])
  assert.ok(Object.values(fassungen(q, 'schnell')).every((x) => x > 0)); assert.deepEqual(fassungen('STUFEN = {\n    "umwelt": (umwelt, "x", "y"),\n}\nPROFILE = {\n    "wan": [("umwelt", {})],\n}\n', 'wan'), {})
})
