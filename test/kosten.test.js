// Compute time per shot and the "lang-schnell" note with its cut suggestion.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lade } from '../src/szene/format.js'
import { ZEITEN, KETTE, rechenzeit, umweltBilder, oberflaechenBilder, kosten, kostenText, filmKosten, LTX, VORGABE, verlangt, einDurchgang } from '../src/pruefung/kosten.js'
import { GRUND } from '../src/szene/fahrplan.js'
import { schnittstellen } from '../src/pruefung/pruefung.js'
import { baueFilm, PROFILE } from '../src/film/film.js'
import { FORMEN, oeffne, mitBuehne, pruefe, WURZEL } from '../src/engine/lauf.js'

const ordner = mkdtempSync(join(tmpdir(), 'regie-kosten-'))
test.after(() => rmSync(ordner, { recursive: true, force: true }))
let nr = 0
const auf = async (roh) => { const p = join(ordner, 's' + nr++ + '.json'); writeFileSync(p, JSON.stringify(roh)); return oeffne(p) }
const geprueft = async (roh) => { const o = await auf(roh); return mitBuehne(o, (s, bau) => pruefe(o, s, bau)) }
const hinweis = async (roh) => (await geprueft(roh)).befunde.filter((b) => b.art === 'lang-schnell')
const wichtig = [{ text: 'a person', muss: true }], tags = [{ text: 'a thing' }], still = { kamera: 1, motiv: 1 }, schnell = { kamera: 20, motiv: 10 }
const szene = (weg, mehr = {}) => ({ name: 'probe', sekunden: 4, groesse: [384, 256], objekte: { mann: { form: 'person.man', tags: wichtig, weg } }, kamera: { schluessel: [{ ort: [0, 1.4, 6], ziel: [0, 1, 0], mm: 20 }] }, ...mehr })
const rennt = [{ t: 0, ort: [-3, 0, 0], durch: true }, { t: 1.9, ort: [3, 0, 0], gang: 'run' }, { t: 4, ort: [-3, 0, 0], gang: 'run' }]

const s = (bilder, mehr) => ({ bilder, fps: 24, groesse: [1152, 640], effekte: {}, ...mehr }), PY = join(WURZEL, '.venv-video/bin/python')

test('measured points and the rule for every second frame', () => {
  const nah = (a, b) => assert.ok(Math.abs(a - b) <= 1, a + ' instead of ' + b), k = kosten(s(97), still)
  nah(k.umwelt, 40); nah(kosten(s(97), schnell).umwelt, 40); nah(kosten(s(97), { kamera: 1, motiv: 95 }).umwelt, 65); 
  nah(kosten(s(97, { effekte: { a: { stufen: [...GRUND] } } }), still).umwelt, 65); nah(kosten(s(97, { effekte: { a: { stufen: ['effekte'] } } }), still).umwelt, 40) // fluss does not measure effects. What is only painted later costs the base nothing
  nah(kosten(s(49), still).oberflaeche, 22); assert.equal(k.video, Math.round(rechenzeit(97, [1152, 640], still).normal))
  const vorgabe = [768, 512] // the single LTX pass: measured at this size, others via the area
  nah(rechenzeit(97, vorgabe, { kamera: 1, motiv: 7 }).normal, 205.5) // added frames stay as they are in the single pass: only compute half for very calm ones
  nah(rechenzeit(97, vorgabe).normal, 205.5); nah(rechenzeit(97, vorgabe, still).normal, 205.5 * 40 / 65)
  assert.ok(rechenzeit(97, [1152, 640]).normal > rechenzeit(97, vorgabe).normal); nah(rechenzeit(97, [640, 1152], still).normal, k.video)
  const z = rechenzeit(97, [1152, 640]); assert.equal(z.entwurf, z.normal * ZEITEN.entwurf)
})

test('same frames and limits as the chain in python', { skip: existsSync(PY) ? false : 'environment missing' }, () => {
  const p = JSON.parse(execFileSync(PY, ['-c', `
import json, inspect, bearbeiten, kette, wan
f, u = [inspect.signature(wan.Wan.lang).parameters[k].default for k in ("fenster", "ueber")]
n = range(25, 400, 8)
print(json.dumps(dict(ruhig=kette.RUHIG, stufen=kette.PROFILE["schnell"], wan=[f, u], n=list(n), umwelt=[sum(z - a for a, z in bearbeiten.abschnitte(x)) for x in n], halb=[sum(z - a for a, z in bearbeiten.abschnitte(len(kette.verlaengert(x, 16)[::2]))) for x in n], oberflaeche=[sum(z - a for a, z in wan.stuecke(x, f, u)) for x in n])))`], { cwd: join(WURZEL, 'python') }))
  assert.deepEqual(p.ruhig, { motiv: KETTE.motiv, kamera: KETTE.kamera }); assert.deepEqual(p.wan, KETTE.oberflaeche)
  assert.deepEqual(p.stufen.map(([name, e]) => [name, e.breite, e.plan?.length]), [['umwelt', KETTE.breite / 2, undefined], ['oberflaeche', KETTE.breite, 2]]) // 2 = one step
  assert.deepEqual(p.n.map((n) => Math.round(rechenzeit(n, [1152, 640], still).umwelt / ZEITEN.umwelt.halb / 2)), p.halb, 'calm: padded to 16k+1, then every second one')
  assert.deepEqual(p.n.map(umweltBilder), p.umwelt); assert.deepEqual(p.n.map(oberflaechenBilder), p.oberflaeche)
})

test('cost line per shot, film with loading and engine per 30 s', () => {
  const k = kosten(s(73), still), b = kosten(s(73), { kamera: 1, motiv: 95 })
  assert.match(kostenText(k), /^COST video about [\d.]+ (s|min) \(73 frames at 1152x640, calm, only every second frame computed\)$/); assert.match(kostenText(b), /moving, every frame/)
  const zeile = filmKosten([{ id: 'a', bilder: 73, fps: 24, kosten: k }, { id: 'b', bilder: 73, fps: 24 }, { id: 'c', bilder: 73, fps: 24, kosten: b }])
  assert.match(zeile, /for 6\.1 s .*loading 30 s\), per 30 s .*Extrapolated from a single run \(205\.5 s for 4 s at 768x512\), without natural motion, look, edit and second throws\. Most expensive: c [\d.]+ (s|min), a /)
  const leicht = filmKosten([{ id: 'a', bilder: 73, fps: 24, kosten: k }], 'leicht'); assert.match(leicht, /profile leicht, video/); assert.match(leicht, /from single measurements/); assert.match(leicht, new RegExp(`Most expensive: a ${k.oberflaeche} s`))
  assert.match(filmKosten([{ id: 'a', bilder: 73, fps: 24, kosten: k }], 'schnell'), new RegExp(`Most expensive: a ${k.umwelt + k.oberflaeche} s`))
  const neu = filmKosten([{ id: 'a', bilder: 73, fps: 24, kosten: k }], 'ltx25'), alt = filmKosten([{ id: 'a', bilder: 73, fps: 24, kosten: k }], 'ltx23'); assert.match(neu, /profile ltx25, video/)
  assert.equal(neu.match(/Most expensive.*/)[0], alt.match(/Most expensive.*/)[0], 'computed like the one pass')
  const { bild, einstellung, pruefen } = ZEITEN.engine, ohneLaden = k.video + b.video + 146 * bild + 2 * (einstellung + pruefen); assert.ok(zeile.includes(`per 30 s ${((ohneLaden * 30 * 24 / 146 + ZEITEN.laden) / 60).toFixed(1)} min`), zeile)
  assert.match(filmKosten([{ id: 'a', bilder: 73, fps: 24, von: 0.5, bis: 2.5, kosten: k }]), /for 2\.0 s /, 'what the edit shows counts')
  assert.equal(filmKosten([]), '')
})

test('one frame above the 8k+1 step: the line says what one frame less saves, nothing is cut', () => {
  const film = (bis, mehr = {}) => baueFilm({ name: 'x', szenen: { a: { sekunden: 9, objekte: { nurse: { form: 'person.woman', text: 'the nurse' } } } }, einstellungen: bis.map((b) => ({ von: 0, bis: b / 24, kamera: 'stand nurse halbnah', ...mehr })) })
  const teile = (f, fluss = { kamera: 1, motiv: 95 }) => f.einstellungen.map((e) => { const { szene } = lade(e.szene, { formen: FORMEN }); return { id: e.id, ...szene, von: e.von, bis: e.bis, kosten: kosten(szene, fluss) } }), stufe = (l, p) => filmKosten(l, p).split('\n').slice(1)
  const da = teile(film([34, 33, 35, 26, 18, 50])); assert.deepEqual(da.map((x) => x.bilder), [41, 33, 41, 33, 25, 57])
  const spart = (n, art = 'normal', f) => Math.round(rechenzeit(n, [768, 512], f)[art] - rechenzeit(n - 8, [768, 512], f)[art] + 8 * ZEITEN.engine.bild)
  const [zeile, ...mehr] = stufe(da); assert.deepEqual(mehr, [])
  assert.equal(zeile, `NOTE 1 frame (0.04 s of film) shorter saves 8 computed frames: s1 (34 visible, 41 computed) about ${spart(41)} s, s4 (26 visible, 33 computed) about ${spart(33)} s, s6 (50 visible, 57 computed) about ${spart(57)} s`)
  const eng = stufe(teile(film([26]), still))[0]; assert.ok(eng.includes('computed) about 1 s'), eng) // calm: 25 and 33 frames compute the same, only the engine remains
  assert.ok(stufe(da, 'leicht')[0].includes(`about ${spart(41, 'oberflaeche')} s`), 'the slot computes with its stages')
  const mittel = teile(film([34]), { kamera: 30, motiv: 15 }); assert.notDeepEqual(stufe(mittel, 'schnell'), stufe(mittel)); for (const p of Object.keys(LTX)) assert.deepEqual(stufe(mittel, p), stufe(mittel), 'it is not calm enough for the slot here')
  assert.ok(stufe(teile(film([34]), still))[0].includes(`about ${spart(41, 'normal', still)} s`), 'calm: computed in steps of 16')
  assert.deepEqual(stufe(teile(film([33, 35, 18]))), []); assert.deepEqual(stufe([{ ...s(41), id: 'a', bis: 34 / 24, kosten: kosten(s(41), schnell) }]), [], 'without "szenen" "sekunden" sets the length, "bis" cuts nothing there')
  assert.deepEqual(stufe(da.map((x) => ({ ...x, gekuerzt: true }))), [], 'already computed with "kuerzen", shorter saves nothing')
})

test('new measurements change no ID', () => {
  const wer = readdirSync(join(WURZEL, 'src'), { recursive: true }).filter((d) => d.endsWith('.js') && /from '[./a-z]*\/kosten\.js'/.test(readFileSync(join(WURZEL, 'src', d), 'utf8')))
  assert.ok(wer.length > 1, 'the search finds anything at all')
  assert.deepEqual(wer.map((d) => d.split('/').at(-1)).filter((d) => ['buehne.js', 'format.js', 'fahrten.js', 'dynamik.js', 'effekte.js', 'kulisse.js', 'sonne.js', 'formen.js', 'kopf.js', 'blockout.js', 'masse.js'].includes(d)), [])
})

test('cut points: occlusion before turn before peak, else even', () => {
  const bild = (mehr = {}) => ({ kamera: 0.02, motiv: 0, kameraweg: [0.02, 0], motivweg: [0.2, 0], vorn: 0, ...mehr }), reihe = (f, n = 96) => Array.from({ length: n }, (_, i) => bild(f(i))), orte = (f, n = 96) => schnittstellen(reihe(f, n), 24, n / 24).map((s) => [s.art, s.t])
  assert.deepEqual(orte(() => ({})), [['gleichmaessig', 2]]); assert.deepEqual(orte(() => ({}), 144).map(([, t]) => t), [2, 4])
  const wende = (i) => ({ motivweg: [i < 52 ? 0.2 : -0.2, 0] }), spitze = (i) => ({ kamera: 0.02 + (Math.abs(i - 44) < 3 ? 0.05 : 0) }), zu = (i) => ({ vorn: Math.max(0, 0.8 - Math.abs(i - 54) * 0.2) })
  assert.deepEqual(orte(wende), [['wende', 52 / 24]]); assert.equal(orte(spitze)[0][0], 'spitze'); assert.ok(Math.abs(orte(spitze)[0][1] - 44 / 24) < 0.05)
  assert.deepEqual(orte((i) => ({ ...wende(i), ...spitze(i), ...zu(i) })), [['verdeckt', 54 / 24]])
  assert.deepEqual(orte((i) => ({ motivweg: [i < 6 ? 1 : -1, 0] })), [['gleichmaessig', 2]], 'not right after the start')
})

test('lang-schnell: on the real frame, the suggestion can be pasted in', async () => {
  const [b, ...mehr] = await hinweis(szene(rennt)); assert.equal(mehr.length, 0); assert.equal(b.stufe, 'hinweis')
  const t = Number(b.text.match(/cut.* at ([\d.]+) s \(direction turns/)?.[1]); assert.ok(Math.abs(t - 1.9) < 0.3, b.text)
  const fahrt = JSON.parse(b.text.match(/continue with (\{.*?\})/)[1]); assert.equal(fahrt.motiv, 'mann'); assert.equal(fahrt.groesse, 'nah')
  assert.deepEqual(lade(szene(rennt, { kamera: { fahrten: [fahrt] } })).fehler, [])
  const kiste = { form: 'prim.cube', tags, groesse: [1.6, 3, 0.2], weg: [{ t: 0, ort: [-8, 0, 4.6], durch: true }, { t: 4, ort: [8, 0, 4.6], durch: true }] }
  const s = szene(rennt); s.objekte.kiste = kiste; const [v] = await hinweis(s); assert.match(v.text, /foreground covers \d+ % of the frame/); assert.ok(Math.abs(Number(v.text.match(/at ([\d.]+) s/)[1]) - 2) < 0.4, v.text)
})

test('lang-schnell stays silent: calm, short or intended', async () => {
  assert.deepEqual(await hinweis(szene([{ t: 0, ort: [0, 0, 0] }])), [])
  assert.deepEqual(await hinweis(szene(rennt, { absicht_lang: true })), [])
  const kurz = await geprueft(szene(rennt.slice(0, 2), { sekunden: 2 })); assert.deepEqual(kurz.befunde.filter((b) => b.art === 'lang-schnell'), []); assert.ok(kurz.fluss.motiv > 12); assert.equal(kurz.kosten.ruhig, false)
  assert.match(lade(szene(rennt, { absicht_lang: 'ja' })).fehler.join(), /absicht_lang/)
})

test('the default LTX is the same in three places', () => {
  const lies = (d, muster) => readFileSync(new URL('../' + d, import.meta.url), 'utf8').match(muster)?.[1]
  assert.ok(Object.hasOwn(LTX, VORGABE)); assert.equal(verlangt(), VORGABE); assert.equal(lies('werkzeuge/stufen.sh', /^VORGABE=(\w+)/m), VORGABE); assert.equal(lies('python/kette.py', /^VORGABE = "(\w+)"/m), PROFILE[VORGABE])
  for (const p of [undefined, ...Object.keys(LTX)]) assert.equal(einDurchgang(p), true); for (const p of ['leicht', 'schnell', 'voll']) assert.equal(einDurchgang(p), false)
})
