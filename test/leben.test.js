// Life in the world (src/engine/leben.js): wind, fluttering, traffic, passers-by, shy animals, puddles, steam.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as l from '../src/engine/leben.js'
import { lade } from '../src/szene/format.js'
import { FORMEN } from '../src/engine/lauf.js'

const BILD = 1 / 24, zeiten = (a, b, dt = BILD) => Array.from({ length: Math.floor((b - a) / dt) + 1 }, (_, i) => a + i * dt)
const ab = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), quer = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const mittel = (a) => a.reduce((s, x) => s + x, 0) / a.length
/** Correlation of two series: 1 in step, around 0 independent. */
const korr = (a, b) => { const ma = mittel(a), mb = mittel(b); let s = 0, p = 0, q = 0; a.forEach((x, i) => { s += (x - ma) * (b[i] - mb); p += (x - ma) ** 2; q += (b[i] - mb) ** 2 }); return s / Math.sqrt(p * q || 1) }
const stetig = (reihe, hoechstens, wo) => reihe.slice(1).forEach((x, i) => assert.ok(ab(x, reihe[i]) <= hoechstens, wo + ': jump ' + ab(x, reihe[i]).toFixed(3) + ' at frame ' + i))

const wind = () => l.windFeld({ staerke: 1, richtung: -90, boeen: 0.8 }, 5) // blows toward +x
const held = { radius: 0.45, bahn: (t) => [-5 + 1.3 * t, 0, 1.1] }
const HINDERNISSE = [{ ort: [2.5, -0.4], halb: [0.7, 0.45] }, { ort: [-3.5, 0.6], radius: 0.3 }, { ort: [0.5, 1.5], radius: 0.25 }, held]
const gehweg = (seed, mehr = {}) => l.passantenTeile('p', { form: 'person.man', ort: [0, 0, 0], schwarm: { art: 'passanten', anzahl: 14, raum: [18, 0, 4.6], ...mehr } }, seed, { dauer: 8, hindernisse: HINDERNISSE })
const strasse = (seed, anzahl = 5) => l.verkehrTeile('v', { form: 'vehicle.sedan', ort: [0, 0, -5], blick: -90, schwarm: { art: 'verkehr', anzahl, raum: [0, 0, 60] } }, seed, { dauer: 10 })
const taeter = { radius: 0.3, bahn: (t) => [-9 + 1.5 * t, 0, 0.2] }
const tauben = (seed, beweger = [taeter]) => l.scheuTeile('t', { form: 'animal.bird', ort: [0, 0, 0], scheu: 2.5, schwarm: { anzahl: 9, raum: [3, 0, 2] } }, seed, { dauer: 12, beweger })

test('wind: fixed by seed and time, continuous, calm without wind', () => {
  const a = wind(), b = wind()
  for (const t of [7.3, 0, -2, 3.1]) assert.deepEqual(l.windBei(a, [1, 0, 2], t), l.windBei(b, [1, 0, 2], t))
  assert.notDeepEqual(l.windBei(a, [1, 0, 2], 3), l.windBei(l.windFeld({ staerke: 1, richtung: -90 }, 6), [1, 0, 2], 3))
  assert.deepEqual(l.windBei(l.windFeld(0), [0, 0, 0], 1), [0, 0])
  stetig(zeiten(0, 20).map((t) => l.windBei(a, [0, 0, 0], t)), 0.8, 'wind')
  assert.ok(mittel(zeiten(0, 60, 0.2).map((t) => l.windBei(a, [0, 0, 0], t)[0])) > 2, 'blows on average where "richtung" points')
})
test('wind: the gust travels through the space, here first then there, nothing in lockstep', () => {
  const w = wind(), ts = zeiten(0, 90, 0.1), bei = (ort, versatz = 0) => ts.map((t) => Math.hypot(...l.windBei(w, ort, t + versatz))), hier = bei([0, 0, 0])
  const spaet = Array.from({ length: 60 }, (_, i) => ({ v: i / 10, k: korr(hier, bei([8, 0, 0], i / 10)) })).sort((a, b) => b.k - a.k)[0]
  assert.ok(spaet.k > 0.75 && spaet.v > 1.5 && spaet.v < 3.5, 'the same gust there ' + spaet.v + ' s later, correlation ' + spaet.k)
  assert.ok(Math.abs(korr(hier, bei([8, 0, 0]))) < 0.55, 'not simultaneous')
  assert.ok(Math.abs(korr(hier, bei([0, 0, 9]))) < 0.45, 'own gusts sideways')
  assert.ok(Math.abs(korr(hier.slice(0, 450), hier.slice(450, 900))) < 0.5, 'does not repeat')
})
test('airstream: only when someone passes, with a short tail in driving direction', () => {
  const auto = { bahn: (t) => [-28 + 14 * t, 0, 0], groesse: [1.85, 1.6, 4.6] }, stark = (t) => Math.hypot(...l.fahrtwind(auto, [0, 0.8, 1.8], t))
  assert.ok(stark(0) < 0.05 && stark(6) < 0.3, 'calm before and long after')
  const spitze = Math.max(...zeiten(1.5, 3).map(stark))
  assert.ok(spitze > 1.5 && spitze < 14, 'peak ' + spitze)
  assert.ok(l.fahrtwind(auto, [0, 0.8, 1.8], 2.3)[0] > 1, 'the draught pulls along')
  assert.ok(stark(2.6) > 0.1 * spitze, 'fades out')
  stetig(zeiten(0, 5).map((t) => l.fahrtwind(auto, [0, 0.8, 1.8], t)), 1.6, 'fahrtwind')
  const mann = { bahn: (t) => [-2 + 1.4 * t, 0, 0], groesse: [0.48, 1.9, 0.35] }
  assert.ok(Math.max(...zeiten(0, 3).map((t) => Math.hypot(...l.fahrtwind(mann, [0, 1, 0.6], t)))) < 1, 'a pedestrian moves little')
  assert.deepEqual(l.fahrtwind([auto, mann], [50, 1, 50], 2).map((x) => Math.abs(x) < 0.01), [true, true])
})
test('fluttering: fixed edge holds, more below than above, continuous, query order does not matter', () => {
  const w = wind(), luft = (t) => l.windBei(w, [0, 1.5, 0], t)
  for (const art of l.SCHWINGARTEN) {
    const bei = (t, u, v, f = luft) => l.flattern(art, 11, f, t)(u, v), h = { waesche: 0.7, vorhang: 2.2, volant: 0.2, plakat: 1, fahne: 1.4, zweig: 0.9, laub: 0.3, lampe: 0.6, schild: 0.5, kabel: 0, haar: 0.25, mantel: 0.6 }[art]
    const b = { waesche: 0.9, vorhang: 1.2, volant: 2.5, plakat: 0.7, fahne: 0.9, zweig: 0.6, laub: 0.4, lampe: 0.3, schild: 0.8, kabel: 6, haar: 0.2, mantel: 0.5 }[art]
    const spaet = bei(9, b * 0.7, h), frisch = (t) => luft(t)
    bei(2, 0, h); assert.deepEqual(spaet, bei(9, b * 0.7, h, frisch), art + ': order')
    if (art === 'kabel') assert.ok(ab(bei(3, 0, 0), [0, 0, 0]) < 1e-9 && ab(bei(3, b, 0), [0, 0, 0]) < 1e-9, 'cable ends fixed')
    else if (art === 'waesche') assert.ok(ab(bei(3, 0, 0), [0, 0, 0]) < 1e-9 && ab(bei(3, b, 0), [0, 0, 0]) < 1e-9 && ab(bei(3, 0, h), [0, 0, 0]) > 0.02, 'two pegs')
    else if (art !== 'plakat') for (const u of [0, b / 2, b]) assert.ok(ab(bei(3, u, 0), [0, 0, 0]) < 1e-9, art + ': edge fixed')
    const punkte = art === 'kabel' ? [[b / 2, 0], [b / 4, 0]] : [[0, h], [b, h], [b * 0.6, h * 0.5]]
    for (const [u, v] of punkte) stetig(zeiten(0, 12).map((t) => bei(t, u, v)), 0.2, art)
    const weg = mittel(zeiten(0, 12, 0.1).map((t) => ab(bei(t, 0, art === 'kabel' ? 0 : h), bei(t + 0.5, 0, art === 'kabel' ? 0 : h))))
    if (!['plakat', 'kabel'].includes(art)) assert.ok(weg > 0.004, art + ': moves (' + weg.toFixed(3) + ' m per half second)')
    if (!['plakat', 'kabel'].includes(art)) assert.ok(mittel(zeiten(0, 12, 0.1).map((t) => ab(bei(t, b / 2, h), [0, 0, 0]))) > mittel(zeiten(0, 12, 0.1).map((t) => ab(bei(t, b / 2, h * 0.3), [0, 0, 0]))), art + ': more on the outside')
  }
  assert.throws(() => l.flattern('tisch', 1, luft, 0), /waesche/)
})
test('fluttering: washing not in lockstep, sluggish, poster only forward, flag blows with the wind', () => {
  const w = wind(), stueck = (ort, saat) => { const f = (t) => l.windBei(w, ort, t); return zeiten(0, 40, 0.05).map((t) => l.flattern('waesche', saat, f, t)(0.45, 0.7)[2]) }
  assert.ok(Math.abs(korr(stueck([0, 2, 0], 1), stueck([2.5, 2, 1], 2))) < 0.6, 'two pieces')
  const stoss = (t) => (t < 1 ? [0, 0] : [0, 5]), lage = (t) => l.flattern('waesche', 3, stoss, t)(0, 0.7)[2]
  assert.ok(lage(1.05) < 0.1 && lage(1.6) > 0.25, 'follows sluggishly')
  assert.ok(Math.max(...zeiten(1.3, 2.5).map(lage)) > lage(8) * 1.05, 'swings over')
  for (const s of [1, 2, 3, 4]) for (const t of zeiten(0, 8, 0.3)) for (const u of [0, 0.35, 0.7]) for (const v of [0, 0.5, 1]) assert.ok(l.flattern('plakat', s, (x) => l.windBei(w, [0, 1, 0], x), t)(u, v)[2] >= 0, 'does not stick in the wall')
  const sturm = () => [0, 9], flaute = () => [0, 0], spitze = (f) => l.flattern('fahne', 1, f, 6, { kurs: 90 })(0, 1.4) // mast, rest direction -x, wind toward +z
  assert.ok(spitze(flaute)[0] > 1.2, 'hangs without wind')
  const s = spitze(sturm); assert.ok(s[0] < 0.5 && Math.abs(s[2]) > 1 && s[1] < -1, 'blows across the rest direction: ' + s.map((x) => x.toFixed(2)))
})
test('traffic: irregular, keeps distance, nobody drives through the one in front', () => {
  for (const [seed, anzahl] of [[1, 5], [2, 9], [3, 14]]) {
    const w = strasse(seed, anzahl), ts = zeiten(0, 10), reihe = w.map((p) => ts.map((t) => l.verkehrLage(p, t)))
    for (let i = 0; i < w.length; i++) {
      for (let j = i + 1; j < w.length; j++) ts.forEach((_, k) => { const a = reihe[i][k], b = reihe[j][k]; if (a.fein && b.fein) assert.ok(quer(a.ort, b.ort) - (w[i].lang + w[j].lang) / 2 > 0.3, 'distance, seed ' + seed) })
      reihe[i].slice(1).forEach((x, k) => { assert.ok(x.weit >= reihe[i][k].weit - 1e-9, 'never drives backwards'); if (x.fein && reihe[i][k].fein) assert.ok(quer(x.ort, reihe[i][k].ort) < 0.6, 'continuous') })
      for (const x of reihe[i]) assert.ok(x.fein === 0 || Math.abs(x.ort[0]) <= 30.5, 'visible only on the line')
    }
    const xs = w.map((p) => l.verkehrLage(p, 0).weit).sort((a, b) => a - b), luecken = xs.slice(1).map((x, i) => x - xs[i])
    assert.ok(Math.max(...luecken) / Math.min(...luecken) > 1.2, 'uneven distances')
  }
  const w = strasse(4), v = w.map((p) => zeiten(0, 10, 0.25).map((t) => l.verkehrLage(p, t).tempo))
  assert.ok(new Set(v.map((x) => mittel(x).toFixed(1))).size > 2, 'own speed')
  assert.deepEqual(l.verkehrLage(strasse(4)[2], 6.3), l.verkehrLage(w[2], 6.3))
  assert.notDeepEqual(l.verkehrLage(strasse(5)[2], 6.3).ort, l.verkehrLage(w[2], 6.3).ort)
  const bremsen = [1, 2, 3, 4, 5, 6].some((s) => strasse(s, 9).some((p) => zeiten(0, 10, 0.1).some((t) => l.verkehrLage(p, t).haltung === 'bremst')))
  assert.ok(bremsen, 'someone brakes')
  const linie = l.verkehrTeile('r', { form: 'vehicle.bicycle', schwarm: { art: 'verkehr', anzahl: 3, linie: [[0, 0, 0], [10, 0, 0], [10, 0, 20]] } }, 1, { dauer: 4 })
  for (const p of linie) for (const t of zeiten(0, 4, 0.2)) { const { ort, fein } = l.verkehrLage(p, t); if (fein) assert.ok((ort[0] <= 10.5 && ort[2] >= -0.5) && Math.min(Math.abs(ort[2]), Math.abs(ort[0] - 10)) < 1.8, 'stays on the line, corner rounded: ' + ort) }
})
test('passers-by: nobody passes through anyone or anything, the main figure included', () => {
  for (const seed of [1, 2, 3, 4, 10, 12]) {
    const p = gehweg(seed)
    for (const t of zeiten(0, 8)) {
      const da = p.map((x) => ({ ...l.passantenLage(x, t), r: 0.27 * x.groesse })).filter((x) => x.fein)
      da.forEach((a, i) => {
        for (const b of da.slice(i + 1)) assert.ok(quer(a.ort, b.ort) > 0.48, 'two inside each other, seed ' + seed + ' at ' + t.toFixed(2) + ': ' + quer(a.ort, b.ort).toFixed(2))
        assert.ok(quer(a.ort, held.bahn(t)) > held.radius + a.r - 0.06, 'inside the main figure, seed ' + seed + ' at ' + t.toFixed(2))
        assert.ok(quer(a.ort, [-3.5, 0, 0.6]) > 0.3 + a.r - 0.06 && quer(a.ort, [0.5, 0, 1.5]) > 0.25 + a.r - 0.06, 'inside the post')
        assert.ok(Math.abs(a.ort[0] - 2.5) > 0.7 || Math.abs(a.ort[2] + 0.4) > 0.45, 'inside the box')
        assert.ok(Math.abs(a.ort[2]) < 3.4, 'sideways off the pavement: ' + a.ort[2])
      })
    }
  }
})
test('passers-by: mid-life, each on their own, couples side by side, one runs, continuous', () => {
  const p = gehweg(3), ts = zeiten(0, 8), reihe = p.map((x) => ts.map((t) => l.passantenLage(x, t)))
  assert.ok(reihe.filter((r) => r[0].tempo > 0.5).length >= 7, 'at 0 most are already on their way')
  for (const r of reihe) r.slice(1).forEach((x, i) => { if (x.fein && r[i].fein) { assert.ok(quer(x.ort, r[i].ort) < 0.22, 'jump ' + quer(x.ort, r[i].ort)); assert.ok(Math.abs(Math.atan2(Math.sin(x.kurs - r[i].kurs), Math.cos(x.kurs - r[i].kurs))) < 0.3, 'turns jerkily') } assert.ok(x.weit >= r[i].weit - 1e-9) })
  const tempo = reihe.map((r) => mittel(r.filter((x) => x.gang === 'walk').map((x) => x.tempo)))
  assert.ok(new Set(tempo.filter(Number.isFinite).map((x) => x.toFixed(1))).size >= 4, 'own speed')
  const renner = reihe.filter((r) => r.filter((x) => x.gang === 'run').length > r.length / 2)
  assert.equal(renner.length, 1, 'exactly one runs')
  assert.ok(quer(reihe[0][96].ort, reihe[1][96].ort) < 0.9 && quer(reihe[0][0].ort, reihe[1][0].ort) < 0.9, 'the couple stays together')
  const gang = [4, 6, 8, 9].map((i) => reihe[i].map((x) => Math.sin(x.weit / 1.45 * Math.PI * 2)))
  for (let i = 1; i < gang.length; i++) assert.ok(Math.abs(korr(gang[0], gang[i])) < 0.7, 'not in step')
  assert.deepEqual(l.passantenLage(gehweg(3)[5], 4.21), l.passantenLage(p[5], 4.21))
  assert.notDeepEqual(l.passantenLage(gehweg(4)[5], 4.21).ort, l.passantenLage(p[5], 4.21).ort)
  const haltungen = new Set([1, 2, 3, 4, 5].flatMap((s) => gehweg(s).flatMap((x) => zeiten(0, 8, 0.25).map((t) => l.passantenLage(x, t).haltung))))
  for (const h of ['telefon', 'schaufenster', 'schaut', 'redet', 'rennt']) assert.ok(haltungen.has(h), h)
})
test('passers-by on a square stay inside and never vanish', () => {
  const p = l.passantenTeile('p', { form: 'person.woman', ort: [3, 0.2, -2], blick: 30, schwarm: { art: 'passanten', anzahl: 10, raum: [8, 0, 7] } }, 7, { dauer: 10 })
  for (const x of p) for (const t of zeiten(0, 10, 0.25)) { const { ort, fein } = l.passantenLage(x, t); assert.equal(fein, 1); assert.equal(ort[1], 0.2); assert.ok(quer(ort, [3, 0, -2]) < Math.hypot(4, 3.5) + 0.4, 'outside: ' + ort) }
})
test('pigeons peck, flee only after the trigger, each differently, and land elsewhere', () => {
  for (const seed of [1, 2, 3]) {
    const p = tauben(seed), ts = zeiten(0, 12, 1 / 30), reihe = p.map((x) => ts.map((t) => l.scheuLage(x, t)))
    const reiz = ts.find((t, k) => reihe.some((r) => quer(r[k].ort, taeter.bahn(t)) - 0.3 < 2.5))
    const los = reihe.map((r) => ts[r.findIndex((x) => x.haltung === 'fliegt')])
    los.forEach((t) => assert.ok(t >= reiz + 0.099 && t < reiz + 2.5, 'flies after the trigger: ' + t + ' with trigger ' + reiz))
    assert.ok(new Set(los.map((t) => t.toFixed(2))).size >= 3, 'not all in the same frame')
    for (const r of reihe) assert.ok(r.filter((_, k) => ts[k] < reiz - 0.05).every((x) => x.ort[1] === 0 && !['fliegt', 'schreck'].includes(x.haltung)), 'on the ground before')
    const start = reihe.map((r) => r[Math.round(reiz * 30) - 1].ort), ende = reihe.map((r, i) => r.find((x, k) => ts[k] > los[i] + 0.5 && x.ort[1] === 0)?.ort) // first landing
    ende.forEach((e, i) => assert.ok(e && quer(e, start[i]) > 1.5, 'landed, somewhere else: ' + e))
    const winkel = ende.map((e, i) => Math.atan2(e[2] - start[i][2], e[0] - start[i][0])); assert.ok(Math.max(...winkel) - Math.min(...winkel) > 0.8, 'different directions')
    assert.ok(reihe.some((r) => r.some((x) => x.ort[1] > 0.8)), 'they take off')
    for (const r of reihe) stetig(r.map((x) => x.ort), 0.27, 'taube')
  }
  const ruhe = tauben(1, []), t0 = zeiten(0, 12, 0.05)
  for (const x of ruhe) { const r = t0.map((t) => l.scheuLage(x, t)); assert.ok(r.every((y) => y.ort[1] === 0)); assert.ok(r.some((y) => y.haltung === 'pickt') && r.some((y) => y.tempo === 0) && r.some((y) => y.tempo > 0.2), 'pattering and pauses') }
  const nick = ruhe.slice(0, 2).map((x) => t0.map((t) => l.scheuLage(x, t).tempo)); assert.ok(Math.abs(korr(...nick)) < 0.3, 'not in lockstep')
  const sitzt = l.scheuTeile('t', { form: 'animal.bird', ort: [0, 0, 0], scheu: 2 }, 1, { dauer: 4, beweger: [{ bahn: () => [1.2, 0, 0], radius: 0.3 }] })[0]
  assert.equal(l.scheuLage(sitzt, 4).ort[1], 0, 'someone sitting still scares nothing')
})
test('cat and dog move away, only after the trigger', () => {
  for (const [form, mindestens] of [['animal.cat', 1.5], ['animal.dog', 0.8]]) {
    const k = l.scheuTeile('k', { form, ort: [0, 0, 0], scheu: 2 }, 5, { dauer: 12, beweger: [taeter] })[0], r = zeiten(0, 12, 1 / 30).map((t) => l.scheuLage(k, t))
    const los = r.findIndex((x) => x.haltung === 'flieht') / 30
    assert.ok(los > (9 - 2.3 - 1) / 1.5 && los < 8, form + ' flees at ' + los)
    assert.ok(quer(r.at(-1).ort, [0, 0, 0]) > mindestens && r.every((x) => x.ort[1] === 0), form + ' is somewhere else')
    stetig(r.map((x) => x.ort), 0.25, form)
  }
})
test('puddles: splashes and rings only when a foot or wheel steps in', () => {
  const pf = { ort: [2, 0, 0], radius: 0.6 }, fuss = { bahn: (t) => [1.4 * t, Math.max(0, Math.sin(t * Math.PI * 1.8)) * 0.12 + 0.03, 0] }
  const tr = l.tritte([fuss], pf, 3)
  assert.ok(tr.length >= 1 && tr.length <= 3, 'steps ' + tr.length)
  for (const e of tr) { assert.ok(Math.abs(e.ort[0] - 2) < 0.6 && fuss.bahn(e.t)[1] < 0.06, 'on touchdown, inside'); assert.ok(e.wucht > 0.3 && e.wucht <= 2) }
  assert.equal(l.tritte([{ bahn: (t) => [1.4 * t, fuss.bahn(t)[1], 3] }], pf, 3).length, 0)
  assert.equal(l.tritte([{ bahn: () => [2, 0.03, 0] }], pf, 3).length, 0, 'standing in it does not splash')
  const rad = l.tritte([{ art: 'rad', bahn: (t) => [-4 + 8 * t, 0.3, 0.2] }], [pf], 1.5)
  assert.ok(rad.length >= 2 && rad.every((e) => Math.abs(e.ort[0] - 2) < 0.6), 'the wheel splashes as long as it rolls through: ' + rad.length)
  const e = tr[0], jetzt = l.spritzer([e], e.t + 0.1, 3)
  assert.ok(jetzt.length >= 5 && jetzt.every((d) => d.ort[1] >= 0 && d.radius > 0 && d.radius < 0.03 && quer(d.ort, e.ort) < 0.6))
  assert.equal(l.spritzer([e], e.t - 0.01, 3).length + l.spritzer([e], e.t + 2, 3).length, 0)
  assert.deepEqual(l.spritzer([e], e.t + 0.1, 3), jetzt)
  const front = (alter) => { const h = l.ringe([e], e.t + alter); return Array.from({ length: 160 }, (_, i) => i * 0.005).reduce((weit, r) => (Math.abs(h(e.ort[0] + r, e.ort[2])) > 2e-5 ? r : weit), 0) }
  assert.ok(front(0.7) > front(0.25) + 0.1, 'rings run outwards')
  assert.equal(l.ringe([e], e.t + 0.3, pf)(5, 0), 0, 'only in the puddle')
  assert.ok(Math.abs(l.ringe([e], e.t + 0.3)(e.ort[0] + 0.17, e.ort[2])) < 0.02)
})
test('steam: always the same number of puffs, rising, growing, drifting with the wind, no popping in', () => {
  const q = { ort: [0, 0, 0], menge: 1 }, w = wind(), bei = (t) => l.dampf(9, q, w, t), n = bei(0).length
  assert.ok(n >= 6 && n <= 20); assert.equal(l.dampf(9, { ...q, menge: 0.2 }, w, 1).length, 7); assert.equal(l.dampf(9, { ...q, menge: 2 }, w, 1).length, 20)
  const alle = zeiten(0, 12).map(bei)
  for (let k = 0; k < n; k++) alle.slice(1).forEach((b, i) => { const a = alle[i][k], c = b[k]; assert.ok(Math.abs(a.dichte - c.dichte) < 0.18, 'density jumps'); if (a.dichte > 0.05 && c.dichte > 0.05) assert.ok(ab(a.ort, c.ort) < 0.35, 'puff jumps ' + ab(a.ort, c.ort)) })
  const da = alle.flat().filter((b) => b.dichte > 0.02), hoch = da.filter((b) => b.ort[1] > 1), tief = da.filter((b) => b.ort[1] < 0.3)
  assert.ok(hoch.length && mittel(hoch.map((b) => b.radius)) > mittel(tief.map((b) => b.radius)) + 0.15, 'grow')
  assert.ok(mittel(hoch.map((b) => b.ort[0])) > 0.5, 'bent by the wind')
  assert.ok(da.every((b) => b.dichte <= 1 && b.ort[1] > -0.2))
  assert.ok(l.dampf(9, { ...q, bis: 0 }, w, 8).every((b) => b.dichte === 0), 'source off')
  assert.ok(Math.abs(korr(alle.map((b) => b[0].ort[0]), alle.map((b) => b[3].ort[0]))) < 0.8)
  assert.deepEqual(bei(5.5), l.dampf(9, q, l.windFeld({ staerke: 1, richtung: -90, boeen: 0.8 }, 5), 5.5))
})
test('validate fields: wrong input is named, defaults filled in', () => {
  const fehler = []
  assert.equal(l.pruefeWind(undefined, { fehler }).staerke, 0.6); assert.equal(l.pruefeWind(1.5, { fehler }).staerke, 1.5); assert.equal(fehler.length, 0)
  l.pruefeWind(3, { fehler }); l.pruefeWind({ boeen: 2 }, { fehler }); l.pruefeWind('sturm', { fehler }); assert.equal(fehler.splice(0).length, 3)
  assert.deepEqual(l.pruefeScheu({ form: 'animal.bird', scheu: 3 }, 'o', fehler), { scheu: 3 }); l.pruefeScheu({ form: 'person.man', scheu: 3 }, 'o', fehler); l.pruefeScheu({ form: 'animal.cat', scheu: 100 }, 'o', fehler); assert.equal(fehler.splice(0).length, 2)
  assert.equal(l.pruefeMenge({ art: 'passanten' }, 'o', fehler, 'person.man').anzahl, 8); assert.equal(l.pruefeMenge({ art: 'verkehr' }, 'o', fehler, 'vehicle.bus').anzahl, 4); assert.equal(fehler.length, 0)
  l.pruefeMenge({ art: 'verkehr', anzahl: 99 }, 'o', fehler, 'person.man'); l.pruefeMenge({ art: 'passanten', tempo: 2, linie: [] }, 'o', fehler, 'person.man'); assert.equal(fehler.splice(0).length, 4)
  assert.equal(l.pruefePfuetzen([{ ort: [0, 0, 0], radius: [1, 0.5] }, { ort: [0, 0], radius: -1 }], { fehler }).length, 1); assert.equal(fehler.splice(0).length, 2)
  assert.equal(l.pruefeDampf([{ ort: [0, 0, 0], von: 'a' }], { fehler, inZeit: () => 2 })[0].von, 2); l.pruefeDampf([{ menge: 9 }], { fehler }); assert.equal(fehler.splice(0).length, 2)
})

test('edge cases: car through the crowd, narrow path, head turns of animals, nonsense input', () => {
  const dreht = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  const leute = (seed, anzahl, raum, hindernisse) => l.passantenTeile('p', { form: 'person.man', ort: [0, 0, 0], schwarm: { art: 'passanten', anzahl, raum } }, seed, { dauer: 10, hindernisse })
  const auto = (t) => [14 * (t - 4), 0, 0]
  for (const seed of [1, 2, 7]) for (const x of leute(seed, 14, [18, 0, 4.6], [{ radius: 2.3, bahn: auto }])) {
    const r = zeiten(0, 10).map((t) => ({ t, ...l.passantenLage(x, t) }))
    r.forEach((y, i) => { if (!y.fein) return; assert.ok(quer(y.ort, auto(y.t)) > 2.2, 'hit by the car: ' + seed); if (i && r[i - 1].fein) assert.ok(quer(y.ort, r[i - 1].ort) < 0.21, 'offset') })
  }
  for (const x of leute(5, 8, [20, 0, 1.5])) { const r = zeiten(0, 10).map((t) => l.passantenLage(x, t)); r.forEach((y, i) => { if (i && y.fein && r[i - 1].fein && y.gang !== 'stand') assert.ok(-Math.sin(y.kurs) * (y.ort[0] - r[i - 1].ort[0]) - Math.cos(y.kurs) * (y.ort[2] - r[i - 1].ort[2]) > -0.02, 'walks backwards') }) }
  const tiere = l.scheuTeile('t', { form: 'animal.bird', ort: [0, 0, 0], scheu: 2.5, schwarm: { anzahl: 9, raum: [3, 0, 2] } }, 6, { dauer: 10, beweger: [{ radius: 0.3, bahn: (t) => [-8 + 1.4 * t, 0, 0.1] }] })
  const wege = tiere.map((x) => zeiten(0, 10).map((t) => l.scheuLage(x, t)))
  for (const r of wege) r.forEach((y, i) => i && assert.ok(dreht(y.kurs, r[i - 1].kurs) < 0.55, 'head jumps'))
  for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) assert.ok(quer(wege[i][0].ort, wege[j][0].ort) > 0.2, 'standing inside each other')
  const f = () => [0, 3]; assert.equal(l.flattern('waesche', 1, f, -9)(0.4, 0.7).length, 3)
  const fehler = []
  l.pruefeScheu({ form: 'animal.horse', scheu: 3 }, 'o', fehler)
  l.pruefeMenge({ art: 'verkehr', linie: [[0, 0, 0], [30, 0, 0], [0, 0, 1]] }, 'o', fehler, 'vehicle.sedan')
  l.pruefeMenge({ art: 'verkehr', anzahl: 20 }, 'o', fehler, 'vehicle.sedan')
  l.pruefeMenge({ art: 'passanten', anzahl: 8, raum: [2, 0, 2] }, 'o', fehler, 'person.man')
  l.pruefeMenge({ art: 'passanten', raum: [20, 0, 0.5] }, 'o', fehler, 'person.man')
  assert.equal(fehler.length, 5, fehler.join('\n'))
})
test('bending: foot fixed, crown with the wind, lamp swings below, calm without wind', () => {
  const w = () => [4, 0], baum = l.biege('laub', 3, w, 2, { hoehe: 6 }), still = l.biege('laub', 3, () => [0, 0], 2, { hoehe: 6 })
  assert.deepEqual(baum(0, 0, 0).map(Math.abs), [0, 0, 0])
  assert.ok(baum(0, 6, 0)[0] > 0.05 && baum(0, 6, 0)[0] < 0.4 && baum(0, 3, 0)[0] < baum(0, 6, 0)[0] / 2, String(baum(0, 6, 0)))
  assert.deepEqual(still(1, 5, 1).map(Math.abs), [0, 0, 0])
  const lampe = zeiten(0, 4).map((t) => l.biege('lampe', 1, w, t, { hoehe: 1 }))
  assert.ok(lampe.every((f) => Math.abs(f(0, 1, 0)[0]) < 1e-9) && lampe.some((f) => f(0, 0, 0)[0] > 0.02), 'fixed at the top, swings at the bottom')
  stetig(zeiten(0, 4).map((t) => l.biege('laub', 3, w, t, { hoehe: 0.4 })(0.2, 0.4, 0)), 0.02, 'farn')
})
test('traffic does not drive through a main figure', () => {
  const frau = { radius: 0.45, bahn: () => [0, 0, -5] }, o = { form: 'vehicle.sedan', ort: [0, 0, -5], blick: -90, schwarm: { art: 'verkehr', anzahl: 5, raum: [0, 0, 60] } }
  const mit = l.verkehrTeile('v', o, 1, { dauer: 6, hindernisse: [frau] }), ohne = l.verkehrTeile('v', o, 1, { dauer: 6 })
  const trifft = (teile) => teile.some((x) => zeiten(0, 6).some((t) => { const { ort, fein } = l.verkehrLage(x, t); return fein && quer(ort, [0, 0, -5]) < 2 }))
  assert.ok(trifft(ohne) && !trifft(mit) && mit.some((x) => !x.aus), 'only the ones in the way stay away')
})
test('format: wind, puddles, steam, scheu and crowds pass validation', () => {
  const tags = [{ text: 'x', art: 'look' }], roh = { name: 'leben', sekunden: 3, wind: 0.5, pfuetzen: [{ ort: [0, 0, 0], radius: 1 }], dampf: [{ ort: [1, 0, 0] }], kamera: { schluessel: [{ t: 0, ort: [0, 1.6, 5], ziel: [0, 1, 0], mm: 28 }] }, objekte: {
    a: { form: 'person.man', ort: [0, 0, 0], schwarm: { art: 'passanten', anzahl: 3, raum: [8, 0, 2] }, tags }, b: { form: 'vehicle.sedan', ort: [0, 0, -5], schwarm: { art: 'verkehr', anzahl: 2 }, tags },
    c: { form: 'animal.bird', ort: [2, 0, 1], scheu: 2, schwarm: { art: 'gruppe', anzahl: 4, raum: [1, 0, 1] }, tags }, d: { form: 'animal.dog', ort: [3, 0, 0], scheu: 1.5, tags } } }
  const { szene, fehler } = lade(roh, { formen: FORMEN }); assert.deepEqual(fehler, [])
  assert.deepEqual(Object.values(szene.objekte).map((o) => o.schwarm.art), ['passanten', 'verkehr', 'scheu', 'scheu'])
  assert.ok(lade({ ...roh, objekte: { d: { ...roh.objekte.d, form: 'animal.horse' } } }, { formen: FORMEN }).fehler.length)
})