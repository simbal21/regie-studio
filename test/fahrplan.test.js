// Overall plan and stage plan: which stage gets what, and whether what is needed later stands there before. Pure data without a stage, hand-made measurements.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lade, auftrag } from '../src/szene/format.js'
import { baueFilm } from '../src/film/film.js'
import { GRUND, STUFEN, fahrplanZeilen, fehltNoch, planBefunde, planOhne, spaet, verraten } from '../src/szene/fahrplan.js'

const tag = (text, mehr) => [{ text, ...mehr }], klon = (x) => structuredClone(x)
/** A barrel bursts at 1.5 s, the woman ducks, in the dust it is swapped for the wreck. */
const HOF = { name: 'hof', sekunden: 4, stil: 'film still', ort: 'a factory yard', licht: 'bedeckt', momente: { knall: 1.5 },
  plan: [{ was: 'the drum blows up, she ducks', wann: 'knall', quelle: 'fass', reaktion: 'frau', dahinter: [], danach: 'wrack' }],
  ablauf: [{ text: 'the yard is quiet', bis: 'knall' }, { text: 'wind', art: 'ton' }, { text: 'a deep bang', art: 'ton', von: 'knall' }],
  objekte: {
    frau: { form: 'person.woman', ort: [-1, 0, 1], weg: '0 -1 1 | knall+0.1 -1 1 | knall+0.5 -1 1 ducken', tags: [...tag('a woman in a blue jacket'), { art: 'handlung', text: 'she ducks', von: 'knall' }] },
    fass: { form: 'prop.barrel', ort: [1.6, 0, -6], bis: 'knall+0.3', tags: tag('a rusty oil drum') },
    wrack: { form: 'prop.barrel', ort: [1.6, 0, -6], rollen: 90, von: 'knall+0.3', tags: tag('a burst drum') }
  },
  effekte: {
    welle: { art: 'fest', text: 'a rolling wall of dust', form: 'kugel', ort: [1.6, 0, -6], radius: [0.3, 3], start: 'knall', anstieg: 0.5, halten: 0.5, abklingen: 1 },
    blitz: { art: 'licht', text: 'an orange flash lights her face', ort: [1.6, 1, -5], radius: [0.3, 16], start: 'knall', halten: 0.1 }
  },
  kamera: { schluessel: [{ ort: [0, 1.5, 5], ziel: [0, 1, 0], mm: 28 }] } }
const roh = (aendern = () => {}) => { const s = klon(HOF); aendern(s); return s }
const hof = (aendern) => { const r = lade(roh(aendern)); assert.deepEqual(r.fehler, []); return r.szene }
const schlecht = (aendern, muster) => assert.match(lade(roh(aendern)).fehler.join('\n'), muster)
/** Findings on the plan, each as "stufe wo text". bild: {id: (t) => [share of the frame, occluded]}, otherwise everything is visible as long as it is there, and the swap sits in the dust. */
const befunde = (aendern, bild = {}, sichtbar) => {
  const s = hof(aendern), aus = [], staub = (t) => [0.1, t > 1.6 && t < 2.6 ? { welle: 0.95 } : {}]
  const messungen = Array.from({ length: 33 }, (_, i) => i / 8).map((t) => ({ t, objekte: Object.fromEntries(Object.entries(s.objekte).map(([id, o]) => { const [b, v] = (bild[id] ?? (/fass|wrack/.test(id) ? staub : () => [0.1]))(t), da = t >= (o.von ?? 0) && t < (o.bis ?? 99); return [id, { bild: da ? b : 0, verdeckt: v ?? {} }] })) }))
  planBefunde(s, messungen, (stufe, art, wo, text) => { assert.equal(art, 'plan'); aus.push(`${stufe} ${wo} ${text}`) }, sichtbar); return aus
}
const eins = (l, ...muster) => { assert.equal(l.length, muster.length, l.join('\n') || 'no finding'); muster.forEach((m, i) => assert.match(l[i], m)) }

// ---------- Assignment ----------
test('assignment by default: the base reads look and action, and the effect', () => {
  const s = hof()
  assert.deepEqual([s.ablauf[0], ...s.objekte.frau.tags].map((g) => g.stufen), [GRUND, GRUND, GRUND]); assert.deepEqual(Object.values(s.effekte).map((e) => e.stufen), [GRUND, GRUND])
  assert.deepEqual(fehltNoch(s), []); assert.deepEqual(fehltNoch(hof((s) => { s.effekte.welle.stufe = 'effekte' })), ['welle'])
})
test('"stufe" on text and effect: one or a list, always in chain order, "umwelt" on an effect covers the whole base', () => {
  const s = hof((s) => { s.ablauf[0].stufe = 'menschen'; s.objekte.fass.tags[0].stufe = ['effekte', 'umwelt']; s.effekte.welle.stufe = 'umwelt'; s.effekte.blitz.stufe = ['effekte', 'umwelt'] })
  assert.deepEqual(s.ablauf[0].stufen, ['menschen']); assert.deepEqual(s.objekte.fass.tags[0].stufen, ['umwelt', 'effekte'])
  assert.deepEqual([s.effekte.welle.stufen, s.effekte.blitz.stufen], [GRUND, STUFEN.slice(0, 4)]); assert.ok(!spaet(s.effekte.welle)); assert.deepEqual(fehltNoch(s), [])
  const a = auftrag(s), fass = a.objekte.find((o) => o.id === 'fass'); assert.equal(fass.look, '', 'what not all read is not in the shared look'); assert.deepEqual(fass.zeitlich.map((g) => [g.text, g.stufen]), [['a rusty oil drum', ['umwelt', 'effekte']]])
  assert.ok(!('stufe' in a.ablauf[0])); assert.deepEqual(a.plan[0].quelle, ['fass'])
  for (const x of [[], 'licht', ['umwelt', 3], null]) schlecht((s) => { s.ablauf[0].stufe = x }, /ablauf\[0\]\.stufe: umwelt/)
})
test('a sound belongs to the effect it starts with; even if the base paints the effect, the sound is not in its text', () => {
  const ton = (aendern) => hof(aendern).ablauf.slice(1).map((g) => g.stufen[0])
  assert.deepEqual(ton(), ['umwelt', 'ton']); assert.deepEqual(ton((s) => { s.ablauf[2].von = 'knall+1.8' }), ['umwelt', 'ton'], 'reverb tail'); assert.deepEqual(ton((s) => { s.ablauf[2].von = 1 }), ['umwelt', 'umwelt'], 'long before')
  assert.deepEqual(ton((s) => { for (const e of Object.values(s.effekte)) e.stufe = 'umwelt' }), ['umwelt', 'ton']); assert.deepEqual(ton((s) => { s.ablauf[1].stufe = 'ton'; s.ablauf[2].stufe = 'umwelt' }), ['ton', 'umwelt'], 'what is set counts')
})

// ---------- Reading the plan ----------
test('plan: names, times and defaults. Unset, the effects from this moment count and the source is their carrier', () => {
  const p = hof((s) => { delete s.plan[0].quelle; delete s.effekte.welle.ort; s.effekte.welle.an = 'fass'; s.effekte.dunst = { art: 'huelle', text: 'haze', form: 'bild', start: 3.5, halten: 0.5 } }).plan[0]
  assert.deepEqual(p, { was: HOF.plan[0].was, wann: 1.5, quelle: ['fass'], effekte: ['welle', 'blitz'], reaktion: ['frau'], dahinter: [], danach: ['wrack'] })
  assert.deepEqual(hof((s) => { s.objekte.fass.stapel = [2]; s.plan[0].danach = 'weg' }).plan[0].quelle, ['fass1', 'fass2'], 'a stack with all parts'); assert.equal(hof((s) => { delete s.plan }).plan, undefined)
  const z = hof((s) => { s.tempo = [{ von: 1, bis: 2, faktor: 0.5 }] }).plan[0]; assert.equal(z.handlung, 1.5); assert.ok(z.wann > 1.6, 'film time ' + z.wann)
  for (const [x, muster] of [[{ quelle: 'fas' }, /plan\[0\]\.quelle: "fas" does not exist/], [{ effekte: ['knall'] }, /effekte: "knall"/], [{ danach: 'kaputt' }, /danach: "kaputt"/], [{ wann: undefined }, /wann: time/], [{ wann: 9 }, /outside/], [{ was: ' ' }, /was: one sentence/], [{ wer: 'frau' }, /"wer" unknown/]]) schlecht((s) => { Object.assign(s.plan[0], x) }, muster)
  schlecht((s) => { s.plan = {} }, /plan: list/)
})
test('plan: unset, an effect belongs to the nearest event, and one another event names goes to no other', () => {
  const zwei = (mehr = {}) => hof((s) => { s.effekte.zweite = { ...s.effekte.welle, ort: [-8, 0, -6], start: 2.5 }; s.objekte.fass2 = { form: 'prop.barrel', ort: [-8, 0, -6], tags: tag('a blue drum') }; s.plan.push({ was: 'the second drum follows', wann: 2.5, quelle: 'fass2', reaktion: 'frau', danach: 'bleibt', ...mehr }) }).plan.map((p) => p.effekte)
  assert.deepEqual(zwei(), [['welle', 'blitz'], ['zweite']]); assert.deepEqual(zwei({ effekte: ['blitz', 'zweite'] }), [['welle'], ['blitz', 'zweite']]); assert.deepEqual(zwei({ wann: 1.5 }), [['welle', 'blitz', 'zweite'], ['welle', 'blitz', 'zweite']], 'same moment: both')
})
test('planOhne: what is missing in this shot is missing in the plan too, automatically in a film', () => {
  const plan = [{ was: 'x', wann: 1, quelle: 'fass', reaktion: ['frau', 'mann'], dahinter: ['regal'], danach: 'bleibt' }], alt = klon(plan)
  assert.deepEqual(planOhne(plan, ['fass', 'mann']), [{ was: 'x', wann: 1, quelle: [], reaktion: ['frau'], dahinter: ['regal'], danach: 'bleibt' }]); assert.deepEqual(plan, alt)
  assert.deepEqual(planOhne([{ effekte: ['welle', 'blitz'], danach: 'wrack' }], ['wrack'], ['welle']), [{ effekte: ['blitz'], danach: [] }])
  const stapel = (ohne, da) => planOhne([{ quelle: ['fass', 'kiste'] }], ohne, [], da)[0].quelle; assert.deepEqual([stapel(['kiste1', 'kiste2'], ['fass']), stapel(['kiste1'], ['fass', 'kiste2'])], [['fass'], ['fass', 'kiste']], 'a stack is missing only when all parts are')
  const { objekte, effekte, plan: [p], licht, ort } = klon(HOF); effekte.welle.an = 'fass'; delete effekte.welle.ort; p.effekte = ['welle', 'blitz']; delete objekte.frau.weg
  const film = baueFilm({ name: 'x', welt: { ort, licht, momente: HOF.momente, objekte, effekte, plan: [p] }, einstellungen: [{ id: 'a', sekunden: 4, ohne: ['frau'], kamera: 'stand fass nah' }, { id: 'b', sekunden: 4, ohne: ['fass', 'wrack'], kamera: 'stand frau nah' }] })
  const [a, b] = film.einstellungen.map((e) => { const r = lade(e.szene); assert.deepEqual(r.fehler, []); return r.szene })
  assert.deepEqual([a.plan[0].reaktion, a.plan[0].effekte], [[], ['welle', 'blitz']]); assert.deepEqual([b.plan[0].quelle, b.plan[0].reaktion, b.plan[0].effekte, Object.keys(b.effekte)], [[], ['frau'], ['blitz'], ['blitz']], 'what hangs on the drum goes missing with it')
})

// ---------- Is everything prepared? ----------
test('plan: well prepared is silent', () => eins(befunde()))
test('plan: what something comes out of stands there before and is visible', () => {
  eins(befunde((s) => { s.objekte.fass.von = 'knall' }), /^warnung plan\[0\] .*"fass" is only there from 1\.50 s/)
  eins(befunde(undefined, { fass: () => [0] }), /^warnung .*"fass" is not visible in any frame beforehand/)
  eins(befunde((s) => { s.effekte.welle.ort = [9, 0, -6] }), /"welle" starts 7\.1 m away from "fass"/)
  eins(befunde((s) => { delete s.plan[0].quelle }), /^hinweis .*what does "welle" come out of/); eins(befunde((s) => { s.plan[0].quelle = [] })) // from outside, e.g. from the sky
})
test('plan: a reaction in text only is not enough, it has to happen in 3D', () => {
  eins(befunde((s) => { delete s.objekte.frau.weg }), /^warnung .*"frau" should react but does not move there in 3D.*1\.80 ducken/)
  // texts run on film time, paths on action time
  for (const uhr of [{}, { fenster: [1, 4] }, { tempo: [{ von: 0, bis: 1, faktor: 2 }] }]) assert.ok(!befunde((s) => { s.objekte.frau.weg = '0 -3 1 | 4 3 1 walk'; Object.assign(s, uhr) }).join().includes('should react'), JSON.stringify(uhr))
  const vogel = (schwarm) => befunde((s) => { s.objekte.voegel = { form: 'animal.bird', ort: [0, 0, 0], schwarm: { anzahl: 6, raum: [2, 0, 2], ...schwarm }, tags: tag('pigeons') }; if (!schwarm.art) s.objekte.voegel.scheu = 3; s.plan[0].reaktion = ['frau', 'voegel'] })
  eins(vogel({})); eins(vogel({ art: 'bersten', start: 'knall' })); eins(vogel({ art: 'bersten', start: 0 }), /"voegel" should react/); eins(vogel({ art: 'kreisen' }), /"voegel" should react/)
  eins(befunde((s) => { delete s.plan[0].reaktion }), /^hinweis .*"frau" in frame but not listed under "reaktion"/)
})
test('plan: a shell opens, nothing is planned behind it', () => {
  const haus = (mehr) => (s) => { s.objekte.fass.tags[0].text = 'a brick garage'; delete s.plan[0].dahinter; Object.assign(s.plan[0], mehr) }
  eins(befunde(haus()), /^warnung .*"fass" opens, nothing is planned behind it/); eins(befunde(haus({ dahinter: [] })), /^hinweis .*"dahinter": \[\] is only right/) // explicitly nothing: just a reminder
  eins(befunde((s) => { s.objekte.fass.tags[0].text = 'a rusty oil drum leaning against the wall'; s.plan[0].danach = 'wrack' })) // the wall is only a place reference
  eins(befunde((s) => { delete s.plan[0].dahinter }), /^hinweis .*does anything show inside or behind it/) // no word for a shell: just ask
  const regal = (s) => { haus({ dahinter: 'regal' })(s); s.objekte.regal = { form: 'furniture.bookshelf', ort: [1.6, 0, -7], tags: tag('a shelf') } }
  eins(befunde(regal)); eins(befunde(regal, { regal: () => [0] }), /"regal" is never visible afterwards/)
})
test('plan: the swap sits behind something solid, "danach" matches "bis" and "von"', () => {
  const offen = () => [0.1]
  eins(befunde(undefined, { fass: offen, wrack: offen }), /^warnung .*the swap of "fass" at 1\.80 s is 100 % in open view/)
  eins(befunde((s) => { delete s.objekte.fass.bis }), /"fass" should be replaced afterwards but has no "bis"/); eins(befunde((s) => { s.plan[0].danach = 'bleibt' }), /"fass" should stay but disappears at 1\.80 s/)
  eins(befunde((s) => { s.objekte.wrack.von = 'knall+0.6' }), /"wrack" replaces "fass" but starts at 2\.10 s instead of 1\.80 s/); eins(befunde((s) => { delete s.plan[0].danach }), /^hinweis .*"danach" missing/)
})
test('plan: shards that burst are only there from then on', () => eins(befunde((s) => { delete s.objekte.wrack; s.objekte.scherben = { form: 'prim.cube', groesse: 0.08, ort: [1.6, 0.5, -6], schwarm: { art: 'bersten', anzahl: 30, start: 'knall+0.3' }, tags: tag('splinters') }; s.plan[0].danach = 'scherben' }, { scherben: (t) => [0.1, { welle: 0.95 }] })))
test('plan: a long wall counts to its edge, not to its centre', () => {
  const wand = (blick, ort) => befunde((s) => { s.objekte.fass = { kulisse: 'fassade', ort: [0, 0, -7], mass: [16, 6, 1], blick, look: 'grey plaster' }; delete s.objekte.wrack; s.plan[0].danach = 'bleibt'; s.effekte.welle.ort = ort })
  eins(wand(0, [7, 1, -6])); eins(wand(90, [0, 1, 0])); eins(wand(0, [14, 1, -6]), /"welle" starts 6\.0 m away from "fass"/); eins(wand(90, [7, 1, -6]), /"welle" starts 6\.0 m away/)
})
test('plan: a shot is only a section; what falls on the cut or after does not count, what another shows is only a note', () => {
  const offen = { fass: () => [0.1], wrack: () => [0.1] }, tausch = /swap of "fass"/
  eins(befunde(undefined, offen, [0, 3]), tausch); eins(befunde(undefined, offen, [0, 1.8])); eins(befunde(undefined, offen, [1.8, 3])); eins(befunde((s) => { delete s.objekte.frau.weg }, offen, [0, 1.4])) // the bang comes after the cut
  eins(befunde(undefined, { fass: () => [0], wrack: () => [0] }, [1, 3]), /^hinweis .*"fass" is not visible in this shot beforehand/)
})
test('plan: without a plan a suggestion comes that passes the check once pasted in', () => {
  const [v, ...rest] = befunde((s) => { delete s.plan }); assert.deepEqual(rest, []); assert.match(v, /^hinweis welle, blitz sets in at 1\.50 s and is in no plan/)
  const { plan } = JSON.parse(`{${v.slice(v.indexOf('"plan"'))}}`); assert.deepEqual([plan[0].wann, plan[0].quelle, plan[0].effekte, plan[0].reaktion], [1.5, 'fass', ['welle', 'blitz'], ['frau']])
  eins(befunde((s) => { s.plan = plan; delete s.objekte.fass.bis; delete s.objekte.wrack }))
  eins(befunde((s) => { delete s.plan; delete s.effekte.blitz; Object.assign(s.effekte.welle, { start: 0, art: 'huelle' }) })) // what is there from the start needs none
})
test('plan: light without text and missing base light', () => {
  eins(befunde((s) => { delete s.effekte.blitz.text }), /^hinweis effekte\.blitz light without "text"/)
  eins(befunde((s) => { delete s.licht }), /^warnung licht base light missing/); eins(befunde((s) => { delete s.licht; s.stil = 'film still, overcast afternoon' }))
})

// ---------- What the base must not know ----------
test('giveaway: the base reads about dust that only the effects stage paints', () => {
  const wo = (aendern) => verraten(hof(aendern)).map((v) => `${v.wo} ${v.text.match(/^"[^"]*"/)[0]}`), staubig = (s) => { s.effekte.welle.stufe = 'effekte'; s.ort = 'a yard full of dust'; s.ablauf[0].text = 'dust drifts by'; s.objekte.fass.tags[0].text = 'a dust-grey drum' }
  assert.deepEqual(wo(), []); assert.deepEqual(wo(staubig), ['ort "dust"', 'ablauf[0] "dust"']); assert.equal(verraten(hof(staubig))[0].stufe, 'warnung')
  assert.deepEqual(wo((s) => { staubig(s); s.effekte.welle.stufe = ['umwelt', 'effekte']; s.effekte.welle.start = 0 }), [], 'the base should set it up'); assert.deepEqual(wo((s) => { s.ablauf[0] = { text: 'dust drifts by', stufe: 'umwelt' } }), [], 'set means intended')
  assert.deepEqual(wo((s) => { s.ablauf[0].text = 'smoke drifts by' }), [], 'no smoke comes later'); assert.deepEqual(wo((s) => { s.effekte.blitz.stufe = 'effekte'; s.ablauf[0].text = 'a sudden flash' }), ['ablauf[0] "flash"'], 'a short light counts as a flash')
  assert.deepEqual(wo((s) => { s.ablauf[0].text = 'fire hydrants stand in a row'; s.effekte.welle.text = 'a ball of fire'; s.effekte.welle.stufe = 'effekte' }), [])
})
test('giveaway: what only starts mid-shot must not hold in the text before', () => {
  const v = (aendern) => verraten(hof(aendern)), staubig = (s) => { s.ort = 'a yard full of dust' }
  assert.equal(v(staubig).length, 1); assert.match(v(staubig)[0].text, /^"dust" in "a yard full of dust" holds from 0\.00 s, but dust comes only from 1\.50 s\. /)
  assert.deepEqual(v((s) => { s.ablauf[0] = { text: 'dust drifts by', von: 'knall' } }), [], 'the text has a time')
  assert.deepEqual(v((s) => { staubig(s); s.effekte.welle.start = 0 }), [], 'there from the start')
  assert.deepEqual(v((s) => { staubig(s); s.effekte.welle.start = 0; s.ablauf[2].text = 'dust hisses' }), [], 'its sound does not make the thing late')
  assert.deepEqual(v((s) => { staubig(s); s.effekte.dunst = { art: 'huelle', text: 'dust', form: 'bild', halten: 1 } }), [], 'an early effect names the same thing')
})

// ---------- Lines for "pruefe" ----------
test('stage plan in lines: what each stage gets, what it does not learn and who does it', () => {
  const eine = fahrplanZeilen(hof()); assert.deepEqual(eine.map((x) => x.split(':')[0].replace(/ \(.*/, '')), ['PLAN 1.50 s', 'STAGE umwelt, oberflaeche, menschen', 'STAGE ton']); assert.match(eine[1], /5 texts, already paints welle .*blitz/)
  const spaet_ = (s) => { s.effekte.welle.stufe = 'effekte'; s.effekte.blitz.stufe = 'effekte' }
  const z = fahrplanZeilen(hof(spaet_)); assert.deepEqual(z.map((x) => x.split(':')[0].replace(/ \(.*/, '')), ['PLAN 1.50 s', 'STAGE umwelt, oberflaeche, menschen', 'STAGE effekte', 'STAGE ton'])
  assert.match(z[0], /there before: fass \| reacts: frau \| afterwards: wrack/); assert.match(z[1], /5 texts\. Image, depth and outlines without welle, blitz/); assert.match(z[2], /only with profile voll.*welle \(1\.50 to 3\.50 s\), blitz .*only hints at/); assert.match(z[3], /Claude does this afterwards.*"a deep bang" from 1\.50 s/)
  const g = fahrplanZeilen(hof((s) => { s.objekte.frau.tags[1].stufe = 'menschen'; s.effekte.welle.stufe = ['umwelt', 'effekte'] })); assert.equal(g.filter((x) => x.startsWith('STAGE')).length, 5, 'different texts, own lines')
  assert.match(g[1], /^STAGE umwelt: .*4 texts, already paints welle/); assert.match(g[3], /^STAGE menschen: .*5 texts/); assert.match(g[4], /welle .* refine/)
  assert.deepEqual(fahrplanZeilen(hof((s) => { delete s.plan; delete s.effekte })), [], 'nothing to split')
  const f = fahrplanZeilen(hof((s) => { spaet_(s); s.fenster = [2, 4] })); assert.match(f[0], /^PLAN before this shot: /); assert.match(f.find((x) => x.startsWith('STAGE effekte')), /welle \(0\.00 to 1\.50 s\)/); assert.ok(!f.join().includes('blitz'), 'this window no longer shows it')
})
