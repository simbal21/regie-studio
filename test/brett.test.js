// Storyboard and animatic (src/film/brett.js, animatic.js), without a video model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brett, kameraText, html } from '../src/film/brett.js'
import { animatic } from '../src/film/animatic.js'
import { LTX, rechenzeit } from '../src/pruefung/kosten.js'
import { oeffneFilm, baueFilm, miss, PROFILE } from '../src/film/film.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-brett-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
const BOESE = '</script><img src=x onerror=alert(1)>"\'&'
const kamera = (ort, ziel = [0, 1, 0], mm = 35) => ({ schluessel: [{ t: 0, ort, ziel, mm }] })
const vorlage = () => ({
  name: 'brett', groesse: [256, 384],
  welt: { stil: 'film still', ort: 'empty hall', objekte: { kiste: { form: 'prop.crate', tags: [{ text: 'a wooden crate', muss: true }] } } },
  einstellungen: [
    { id: 'eins', sekunden: 1, absicht: BOESE, kamera: kamera([0, 1.5, 5], 'kiste'), ablauf: [{ text: BOESE }] },
    { id: 'zwei', sekunden: 1, kamera: { folgt: 'kiste', schluessel: [{ t: 0, ort: [2, 2, 4] }, { t: 1, ort: [2, 2, 2] }] }, uebergang: { art: 'blende', dauer: 0.25 } }
  ]
})
const clip = (p) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=256x384:r=24', '-frames:v', '25', '-pix_fmt', 'yuv420p', p])
async function film(v) {
  const pfad = join(ordner, 'film.json')
  writeFileSync(pfad, JSON.stringify(v))
  return oeffneFilm(pfad, { wurzel: ordner })
}

test('camera in plain words', () => {
  const lage = (ort, pan = 0, mm = 35, abstand = 5) => ({ ort, pan, tilt: 0, fov: 40, mm, abstand })
  assert.match(kameraText('sticks', [lage([0, 1, 5]), lage([0, 1, 5])], 'de'), /^Stativ, 35 mm, Halbtotale\. Steht\.$/)
  assert.match(kameraText('dolly', [lage([0, 1, 5]), lage([0, 1, 3], 0, 35, 3)], 'de'), /Fährt 2 m heran/)
  assert.match(kameraText('dolly', [lage([0, 1, 5]), lage([1, 1, 5])]), /Tracks 1 m right/)
  assert.match(kameraText('drone', [lage([0, 1, 5]), lage([3, 1, 4], 0.6)], 'de'), /Kreist 34° nach rechts/)
  assert.match(kameraText('sticks', [lage([0, 1, 5], 3.1), lage([0, 1, 5], -3.1, 80)], 'de'), /Schwenkt 5° nach links und zoomt von 35 auf 80 mm/)
})
test('compute time grows with length and area', () => {
  const z = (n, format) => rechenzeit(n, format).normal
  assert.ok(z(97, [1536, 1024]) > z(97, [768, 512]), 'LTX computes at the scene size')
  assert.ok(z(97, [768, 512]) > z(49, [768, 512]) && z(97, [768, 512]) > z(97, [768, 384]))
  assert.ok(rechenzeit(49, [768, 512]).entwurf < z(49, [768, 512]))
})
test('film fields: absicht and sprache, without changing the run id', async () => {
  const a = vorlage(), b = vorlage()
  delete b.einstellungen[0].absicht
  b.sprache = 'de'
  assert.equal((await film(a)).einstellungen[0].lauf.kennung, (await film(b)).einstellungen[0].lauf.kennung)
  assert.throws(() => baueFilm({ ...a, sprache: 'fr' }), /sprache/)
  a.einstellungen[0].absicht = 7
  assert.throws(() => baueFilm(a), /absicht/)
  assert.equal(html('<a b="\'">&'), '&lt;a b=&quot;&#39;&quot;&gt;&amp;')
})
test('board without video model: one file without outside sources, outside text stays text', async () => {
  const b = await brett(await film(vorlage())), s = readFileSync(b.ziel, 'utf8')
  assert.equal(Math.round(b.sekunden * 24), 25 + 25 - 6)
  assert.ok(existsSync(b.bild) && readFileSync(b.bild).subarray(1, 4).toString() === 'PNG')
  assert.ok(!s.includes('<img src=x'))
  assert.equal(s.split('</script>').length - 1, s.split('<script').length - 1)
  assert.ok(!/(src|href)="(https?:)?\/\//.test(s))
  assert.match(s, /Moves .* m in|follows the subject/)
  assert.equal((s.match(/id="c\d"/g) ?? []).length, 2)
  assert.ok(b.rechnen > 0)
})
test('dresser filling is on the board, "details" is not, identical shots do not disturb each other', async () => {
  const v = vorlage(), [e] = v.einstellungen; v.welt.details = { vorn: ['wet leaves'] }
  v.einstellungen = ['a', 'b', 'c'].map((id) => ({ ...e, id, absicht: id }))
  const f = await film(v), o = f.einstellungen[0].lauf.szene.objekte; o.x_1 = { ...o.kiste, gefuellt: true }; o.x_2 = { ...o.kiste, gefuellt: true }
  const s = readFileSync((await brett(f)).ziel, 'utf8'), karte = (id) => s.split('id="e-' + id + '"')[1].split('</section>')[0]
  assert.match(karte('a'), /<h3>Filled in<\/h3><p>[^<]*2 × a wooden crate/); for (const id of ['a', 'b', 'c']) assert.doesNotMatch(karte(id), /Ausstattung|wet leaves/)
})
test('profile leicht: the board counts only the one stage', async () => {
  const b = await brett(await film({ ...vorlage(), profil: 'leicht' })), s = readFileSync(b.ziel, 'utf8'), z = (n) => rechenzeit(n, [256, 384], { kamera: 0, motiv: 0 })
  assert.ok(b.rechnen > 0 && b.rechnen <= 2 * z(25).oberflaeche + 1e-6); assert.doesNotMatch(s, /draft ≈/)
})
test('each LTX: the board also names the draft, and a video from the other LTX counts as an earlier version', async () => {
  for (const profil of Object.keys(LTX)) {
    const f = await film({ ...vorlage(), name: 'brett-' + profil, profil }), leer = await brett(f), e = f.einstellungen[0]; assert.match(readFileSync(leer.ziel, 'utf8'), /draft ≈/)
    mkdirSync(e.ordner, { recursive: true }); clip(join(e.ordner, 'video-s1.mp4'))
    for (const aus of Object.keys(LTX)) {
      writeFileSync(join(e.ordner, 'video-s1.json'), JSON.stringify({ art: 'ganz', profil: PROFILE[aus] })); const b = await brett(f), alt = /Video from an earlier version/.test(readFileSync(b.ziel, 'utf8').split('id="e-' + e.id + '"')[1].split('</section>')[0])
      assert.equal(alt, aus !== profil, profil + ' ' + aus); assert.equal(b.rechnen === leer.rechnen, aus !== profil)
    }
    writeFileSync(join(e.ordner, 'video-s1.json'), JSON.stringify({ art: 'entwurf', profil: PROFILE[profil], vorlaeufig: true })); assert.equal((await brett(f)).rechnen, leer.rechnen, 'after a draft the whole video is still to compute')
  }
})
test('animatic: several shots at once, in film order, unchanged ones stay', async () => {
  const f = await film(vorlage()), zeilen = [], a = await animatic(f, (z) => zeilen.push(z.split(' ')[0]))
  assert.deepEqual(zeilen, ['[eins]', '[zwei]']); assert.deepEqual(a.plan.teile.map((t) => t.id), ['eins', 'zwei']); assert.equal(miss(a.ziel, 24).bilder, 25 + 25 - 6)
  await animatic(f, (z) => zeilen.push(z)); assert.equal(zeilen.length, 2)
})
test('finished videos, own video, outdated state, sound, broken input', async () => {
  const v = vorlage()
  v.einstellungen[0].video = 'eigen.mp4'
  v.einstellungen[0].bis = 9
  v.ton = 'fehlt.mp3'
  clip(join(ordner, 'eigen.mp4'))
  mkdirSync(join(ordner, 'ausgabe/brett-zwei/alt'), { recursive: true })
  clip(join(ordner, 'ausgabe/brett-zwei/alt/video-s1.mp4'))
  mkdirSync(join(ordner, 'ausgabe/brett'), { recursive: true })
  writeFileSync(join(ordner, 'ausgabe/brett/stand-zwei.json'), JSON.stringify({ quelle: 'alt', lauf: 'brett-zwei/alt' }))
  const b = await brett(await film(v)), s = readFileSync(b.ziel, 'utf8')
  assert.ok(s.includes('>Video from an earlier version</button>'))
  assert.ok(s.includes('id="f0"') && s.includes('id="f1"') && !s.includes('id="m"'))
  assert.ok(b.hinweise.some((x) => x.includes('fehlt.mp3')))
  assert.ok(b.befunde.some((x) => x.art === 'von-bis' && x.einstellung === 'eins'))
  assert.equal(b.rechnen, rechenzeit(25, [256, 384]).normal, 'only the outdated shot is still to compute')
  writeFileSync(join(ordner, 'ausgabe/brett-zwei/alt/video-s2.mp4'), 'newer, but never in the film'); writeFileSync(join(ordner, 'ausgabe/brett/stand-zwei.json'), JSON.stringify({ quelle: 'alt', lauf: 'brett-zwei/alt', video: 'video-s1.mp4' }))
  assert.deepEqual((await brett(await film(v))).befunde.filter((x) => x.art === 'video'), [], 'the video from the film is shown, not the newest in the folder')
  writeFileSync(join(ordner, 'ausgabe/brett/stand-zwei.json'), JSON.stringify({ quelle: 'alt', lauf: 'brett-zwei/alt', video: 'video-s2.mp4' })); writeFileSync(join(ordner, 'ausgabe/brett/schnittliste.json'), JSON.stringify({ teile: [{ id: 'zwei', datei: join(ordner, 'ausgabe/brett-zwei/alt/video-s1.mp4') }] }))
  assert.deepEqual((await brett(await film(v))).befunde.filter((x) => x.art === 'video'), [], 'the last cut knows better than stand-<Name> what belongs to which shot')
  assert.ok(miss(join(ordner, 'eigen.mp4'), 24).bilder === 25)
})