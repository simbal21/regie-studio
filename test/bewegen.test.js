// Natural motion per action (src/film/bewegen.js), with a workbench without a model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bewege, handlungen } from '../src/film/bewegen.js'
import { oeffneFilm } from '../src/film/film.js'
import { lade } from '../src/szene/format.js'
import { FORMEN, SzenenFehler } from '../src/engine/lauf.js'

process.env.REGIE_ERSATZ = 'keins' // the workbench here computes nothing, the main switch may be off
const GANG = readFileSync(new URL('../szenen/bewegungen/kreuzung-mann.json', import.meta.url))
const mann = (weg) => ({ form: 'person.man', weg, tags: [{ text: 'a man' }] }), geht = () => mann([{ t: 0, ort: [-1, 0, 0] }, { t: 2, ort: [1, 0, 0] }])
/** Own root as with REGIE_ORDNER, the film is in szenen/. geben: for whom the stand-in model delivers a motion. */
function probe(szenen, einstellungen, mehr = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'regie-bewegen-')), pfad = join(dir, 'szenen/film.json'), rufe = [], zeilen = [], roh = { name: 'probe', groesse: [256, 256], szenen, einstellungen, ...mehr }
  mkdirSync(join(dir, 'szenen')); const schreibe = () => writeFileSync(pfad, JSON.stringify(roh)); schreibe()
  const p = { dir, pfad, roh, rufe, zeilen, schreibe, geben: ['mann'], fehler: null, ende: () => rmSync(dir, { recursive: true, force: true }) }
  const bank = { parallel: false, belege: async () => {}, async rechne(skript, [datei], wo, rang, tmp, z) {
    rufe.push(wo); z.sekunden = 1; if (p.fehler) throw p.fehler
    const s = JSON.parse(readFileSync(datei)); mkdirSync(join(tmp, 'bewegungen'), { recursive: true })
    for (const id of p.geben) writeFileSync(join(tmp, 'bewegungen', `${s.name}-${id}.json`), GANG)
    return []
  } }
  p.lauf = () => bewege(pfad, { wurzel: dir, bank, melde: (z) => zeilen.push(z) })
  return p
}
const stand = (szene, mehr = {}) => ({ szene, kamera: 'stand mann total', ...mehr })

test('motions next to a film outside the project: the film opens again afterwards', async () => {
  const p = probe({ a: { sekunden: 2, objekte: { mann: geht() } } }, [stand('a')])
  try {
    assert.equal(await p.lauf(), true)
    const f = await oeffneFilm(p.pfad, { wurzel: p.dir })
    assert.match(f.einstellungen[0].lauf.szene.objekte.mann.bewegung, /ausgabe\/probe\/bewegung\/a-[0-9a-f]{10}\/mann\.json$/)
    assert.equal(await p.lauf(), false); assert.deepEqual(p.rufe, ['[a] bewegung'])
  } finally { p.ende() }
})

test('posen: who stands also gets a motion, and a different pose is recomputed', async () => {
  const wer = (w, fuehrung = 'posen') => ({ ...mann([{ t: 0, ort: [0, 0, 0] }, { t: 1, gelenke: { elbowR: w } }]), fuehrung }), p = probe({ a: { sekunden: 2, objekte: { mann: wer(-90) } } }, [stand('a')])
  try {
    assert.equal(await p.lauf(), true); assert.match((await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen[0].lauf.szene.objekte.mann.bewegung, /mann\.json$/)
    assert.equal(await p.lauf(), false); p.roh.szenen.a.objekte.mann = wer(-40); p.schreibe(); assert.equal(await p.lauf(), true)
    p.roh.szenen.a.objekte.mann = wer(-40, 'exakt'); p.schreibe(); assert.equal(await p.lauf(), false); assert.equal(p.rufe.length, 2)
    const o = (x) => ({ mann: { ...wer(-90), schaut: 'k' }, k: { form: 'prim.cube', ort: [x, 1, -2] } }), schluessel = (x) => handlungen({ ...p.roh, szenen: { a: { sekunden: 2, objekte: o(x) } } }, p.dir).a.ordner
    assert.notEqual(schluessel(-3), schluessel(3), 'the head is part of the pose')
    const kamera = handlungen({ ...p.roh, szenen: { a: { sekunden: 2, objekte: { mann: { ...wer(-90), schaut: 'kamera' } } } } }, p.dir).a
    assert.equal(kamera.szene.objekte.mann.schaut, undefined, 'the helper camera of the scene turns nobody'); assert.equal(kamera.gestellt.objekte.mann.schaut, 'kamera')
    const datei = async () => (await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen[0].lauf.szene.objekte.mann.bewegung // a shot with a different posture does not get the motion of the scene
    p.roh.szenen.a.objekte.mann = wer(-40); p.schreibe(); assert.ok(await datei())
    for (const mehr of [{ fuehrung: 'erzeugen' }, { gelenke: { elbowL: -80 } }, { blick: 90 }, { ort: [1, 0, 0] }, { pose: 'crouch' }, { groesse: 1.2 }, { schaut: 'kamera' }]) { p.roh.einstellungen = [stand('a', { objekte: { mann: mehr } })]; p.schreibe(); assert.equal(await datei(), undefined, JSON.stringify(mehr)) }
  } finally { p.ende() }
})

test('a scene name never leads out of the motion folder', async () => {
  const p = probe({ '/../../../../opfer': { sekunden: 2, objekte: { mann: geht() } } }, [stand('/../../../../opfer')])
  try {
    mkdirSync(join(p.dir, 'opfer')); writeFileSync(join(p.dir, 'opfer/arbeit.txt'), 'wichtig')
    await assert.rejects(p.lauf(), /a-z, 0-9, - and _ only/)
    assert.ok(existsSync(join(p.dir, 'opfer/arbeit.txt'))); assert.deepEqual(p.rufe, [])
  } finally { p.ende() }
})

test('who barely moves or never gets a motion is not recomputed on every call', async () => {
  const p = probe({ a: { sekunden: 2, objekte: { mann: mann([{ t: 0, ort: [0, 0, 0] }, { t: 2, ort: [0.1, 0, 0] }]) } } }, [stand('a')])
  try {
    assert.equal(await p.lauf(), false); assert.deepEqual(p.rufe, [], 'same rule as in the engine')
    p.roh.szenen.a.objekte.mann = geht(); p.geben = []; p.schreibe()
    await p.lauf(); assert.ok(p.zeilen.some((z) => /mann: no natural motion came out/.test(z)))
    assert.equal(await p.lauf(), false); assert.equal(p.rufe.length, 1)
    assert.equal((await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen[0].lauf.szene.objekte.mann.fuehrung, 'exakt', '"alles" does not compute him per shot either')
  } finally { p.ende() }
})

test('only scenes from which a computed shot wants natural motion', async () => {
  const szene = () => ({ sekunden: 2, objekte: { mann: geht() } })
  const p = probe({ a: szene(), b: szene(), c: szene() }, [stand('a', { natuerlich: false }), stand('b', { video: 'eigen.mp4' }), stand('c')])
  try {
    await p.lauf(); assert.deepEqual(p.rufe, ['[c] bewegung'])
    p.roh.natuerlich = false; p.roh.szenen.c.sekunden = 2.5; p.schreibe()
    assert.equal(await p.lauf(), false); assert.equal(p.rufe.length, 1)
  } finally { p.ende() }
})

test('the model does not compute exact figures: only the free one gets a file, and who walks with poses has them in it as fixed points', async () => {
  const p = probe({ a: { sekunden: 2, objekte: { mann: geht(), exakt: { ...geht(), weg: '0 -1 2 jog | 1 0 2 stolpern_l | 2 1 2', fuehrung: 'exakt' }, genau: { ...geht(), genau: 'exakt' }, arm: { ...geht(), gelenke: { elbowR: -90 }, fuehrung: 'exakt' }, weich: { ...geht(), fuehrung: 'glaetten' } } } }, [stand('a'), stand('a', { von: 0, objekte: { mann: { gelenke: { elbowR: -90 } } } })])
  try {
    assert.deepEqual(handlungen(p.roh, p.dir).a.leute, ['mann']); assert.equal(await p.lauf(), true); assert.deepEqual(p.rufe, ['[a] bewegung'])
    const [erste, zweite] = (await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen.map((e) => Object.entries(e.lauf.szene.objekte).filter(([, o]) => o.bewegung).map(([id]) => id))
    assert.deepEqual(erste, ['mann']); assert.deepEqual(zweite, [], 'in this shot the arm is set')
    for (const id of ['exakt', 'genau', 'arm', 'weich']) p.roh.szenen.b = { sekunden: 2, objekte: { ...p.roh.szenen.b?.objekte, [id]: p.roh.szenen.a.objekte[id] } }
    p.roh.einstellungen.push(stand('b', { kamera: 'stand arm total' })); p.schreibe(); assert.equal(await p.lauf(), false); assert.equal(p.rufe.length, 1, 'if nobody walks freely, bewegung.py does not run')
    p.roh.szenen.b.objekte.arm = { ...p.roh.szenen.b.objekte.arm, fuehrung: undefined }; p.geben = ['arm']; p.schreibe(); assert.equal(await p.lauf(), true); assert.deepEqual(p.rufe, ['[a] bewegung', '[b] bewegung'])
    const arm = (await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen.at(-1).lauf.szene.objekte.arm; assert.ok(arm.bewegung); assert.equal(arm.fuehrung, 'posen', 'with the file it must be there, else "erzeugen" would apply')
    assert.equal((await oeffneFilm(p.pfad, { wurzel: p.dir })).einstellungen[0].lauf.szene.objekte.mann.fuehrung, undefined, 'who walks freely keeps the text and so the finished videos')
  } finally { p.ende() }
})
test('if every shot sets the figure exactly, the model does not compute it, even if the scene leaves it free', async () => {
  const arm = { objekte: { mann: { gelenke: { elbowR: -90 } } } }, p = probe({ a: { sekunden: 2, objekte: { mann: geht() } } }, [stand('a', { bis: 1, ...arm }), stand('a', { von: 1, bis: 2, ...arm })])
  try {
    assert.equal(await p.lauf(), false); assert.deepEqual(p.rufe, []); assert.doesNotMatch(p.zeilen.join(), /nobody walks/)
    delete p.roh.einstellungen[1].objekte; p.schreibe(); assert.equal(await p.lauf(), true); assert.deepEqual(p.rufe, ['[a] bewegung'])
  } finally { p.ende() }
})
test('an action over 20 s stays a valid scene for motion', () => {
  const { a } = handlungen({ name: 'lang', groesse: [256, 256], szenen: { a: { sekunden: 40, objekte: { mann: mann([{ t: 0, ort: [0, 0, 0] }, { t: 40, ort: [40, 0, 0] }]) } } }, einstellungen: [] }, '/x')
  assert.deepEqual(lade(structuredClone(a.szene), { formen: FORMEN }).fehler, []); assert.deepEqual(a.leute, ['mann']); assert.equal(a.szene.objekte.mann.weg.at(-1).t, 40)
})

test('if the machine stops, nothing further follows, and the reason is shown', async () => {
  const szene = () => ({ sekunden: 2, objekte: { mann: geht() } }), p = probe({ a: szene(), b: szene() }, [stand('a'), stand('b')])
  try {
    p.fehler = Object.assign(new SzenenFehler(['x']), { angehalten: true, grund: 'Ran out of memory.' })
    await assert.rejects(p.lauf(), /^Error: Stopped: Ran out of memory\. Finished work stays/); assert.equal(p.rufe.length, 1)
  } finally { p.ende() }
})
