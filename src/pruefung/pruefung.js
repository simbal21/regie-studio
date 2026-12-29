// Turns measurements into findings with numbers. The LLM reads the findings, images only to confirm.
import { ende, stuecke } from '../szene/effekte.js'
import { SEITEN, bahnen } from '../szene/fahrten.js'
import { vielfalt } from '../szene/vielfalt.js'
import { ohneform } from '../szene/ohneform.js'
import { baue, kulissenSaat } from '../engine/kulisse.js'
import { DINGE } from '../szene/formen.js'
import { FELD } from './aufwand.js'
import { handlungszeit } from '../engine/dynamik.js'
import { versteh } from '../szene/fuellung.js'
import { SACHEN, planBefunde, verraten } from '../szene/fahrplan.js'
const f = (x, n = 2) => x.toFixed(n)
const zeiten = (ts) => ts.length > 1 ? `${f(ts[0])}–${f(ts.at(-1))} s` : `${f(ts[0])} s`

const SCHRITT = 8 // frames per time step of the video model

// Frame widths per second. Below that nothing can be seen in the picture: 0.6 % is 5 pixels per second at 768.
// Measured: standing figures with "leben": 0 0.3 %, with 1 in a medium shot 0.5 to 1.2 %, walking ones 25 %, calm handheld camera 1 %.
const STARR = { kamera: 0.01, motiv: 0.006, puppe: 0.004, stueck: 0.5, lang: 2 }

/** On-screen motion per 0.5 s slice, camera and subject separately. effekt: an effect runs there, the video model paints it moving. A standing figure still stands. */
export function bewegungsstuecke(szene, messungen) {
  const n = Math.max(1, Math.round(szene.dauer / STARR.stueck)), l = szene.dauer / n, effekte = Object.values(szene.effekte ?? {})
  return Array.from({ length: n }, (_, i) => {
    const von = i * l, bis = von + l, m = messungen.filter((x) => x.fluss && x.t >= von - 1e-6 && (x.t < bis - 1e-6 || i === n - 1))
    const mittel = (k) => m.reduce((s, x) => s + x.fluss[k], 0) / m.length
    return m.length ? { von, bis, kamera: mittel('kamera'), motiv: mittel('motiv'), tiefe: mittel('tiefe'), breite: mittel('breite'), vorn: mittel('vorn'), effekt: effekte.some((e) => e.start < bis && ende(e) > von) } : null
  }).filter(Boolean)
}
function starr(szene, messungen, sag) {
  const stuecke = bewegungsstuecke(szene, messungen), leute = Object.entries(szene.objekte).filter(([id, o]) => /^(skelett$|person\.)/.test(o.form) && messungen.some((m) => m.objekte[id].bild > 0.02))
  const laengste = (ok) => { let best = [], jetzt = []; for (const s of stuecke) { jetzt = ok(s) ? [...jetzt, s] : []; if (jetzt.length > best.length) best = jetzt } return best.length && best.at(-1).bis - best[0].von >= STARR.lang - 1e-6 ? best : null }
  const still = laengste((s) => !s.effekt && s.kamera < STARR.kamera && s.motiv < STARR.motiv)
  let s = still ?? (leute.length ? laengste((s) => s.motiv < STARR.puppe) : null), summe = null
  if (!s && leute.length) { // puppets also in pieces: together long enough and more than half the shot
    const alle = stuecke.filter((s) => s.motiv < STARR.puppe), lang = alle.reduce((a, x) => a + x.bis - x.von, 0)
    if (lang >= STARR.lang - 1e-6 && lang > szene.dauer / 2) { s = alle; summe = lang }
  }
  if (!s) return
  const mittel = (k) => s.reduce((a, x) => a + x[k], 0) / s.length, p = (x) => f(x * 100, 1) + ' %', dauer = summe ?? s.at(-1).bis - s[0].von, rat = []
  const ohne = leute.filter(([, o]) => !o.leben && o.form !== 'skelett').map(([id]) => id)
  if (ohne.length) rat.push('"leben" is switched off (' + ohne.join(', ') + '), set it to 1, plus "schaut" or "pose": "gesture"')
  else if (leute.length) rat.push('give the figures something to do: a short "weg", "schaut" with times, "pose": "gesture"')
  if (still) {
    rat.push('move the camera about ' + f(Math.max(0.1, 0.03 * mittel('breite') * dauer), 1) + ' m in ' + f(dauer, 1) + ' s (3 % per second)' + (mittel('vorn') < 0.02 ? ', with something in the foreground, about ' + f(mittel('tiefe') * 0.35, 1) + ' m in front of it' : ''))
    if (!Object.values(szene.objekte).some((o) => o.schwarm)) rat.push('life in the background: "schwarm" (passanten, verkehr, gruppe)')
  }
  const wann = summe ? `${f(summe, 1)} of ${f(szene.dauer, 1)} s in total` : f(s[0].von) + '–' + f(s.at(-1).bis) + ' s'
  sag('warnung', 'starr', 'szene', wann + ': ' + (still ? 'almost nothing moves in frame' : mittel('kamera') < STARR.kamera ? 'the figures stand like dolls' : 'the camera moves, but the figures stand like dolls') + '. Camera ' + p(mittel('kamera')) + ', subject ' + p(mittel('motiv')) + ' of frame width per second (visible from about ' + p(STARR.kamera) + ' and ' + p(STARR.motiv) + '). Suggestion: ' + rat.join('; ') + '. Intentional stillness is fine')
}

// From when a frame counts as bare: share without any thing, shapes per depth layer (the middle one with the main figure). Texts do not count, "details" do not fill any area either: they hang on the outline of their thing
const KAHL = { leer: 0.6, ebene: { vorn: 1, mitte: 2, hinten: 2 }, angeschnitten: 0.98 }
const median = (x) => [...x].sort((a, b) => a - b)[x.length >> 1]

const INNEN = /\b(room|kitchen|office|interior|indoors?|inside|workshop|bar|cafe|café|studio|apartment|hall(way)?|bedroom|library|factory|corridor|space ?(station|ship)|cockpit)\b/i
const istInnen = (szene) => INNEN.test(szene.ort) || Object.values(szene.objekte).some((o) => /^env\.(?!.*(Street|field|forest|park|beach))\w*(Interior|Room|office|diner|bar|store)/i.test(o.form))
/** Ready line to paste: on the view axis, front facing the camera. */
function zeile(szene, kamera, name, weit, mass) {
  const { ort: [x, , z], pan } = kamera, r = (v) => Math.round(v * 10) / 10 + 0
  let id = name, i = 2; while (szene.objekte[id]) id = name + i++
  return `"${id}": {"kulisse": "${name}", "ort": [${r(x - Math.sin(pan) * weit)}, 0, ${r(z - Math.cos(pan) * weit)}], "blick": ${Math.round(pan * 180 / Math.PI) + 0}, "mass": [${mass.join(', ')}]}`
}
function kulissenRat(szene, kamera, motiv, fehlt) {
  const innen = istInnen(szene)
  const natur = /forest|wood|meadow|mountain|jungle|grass|field|park/i.test(szene.ort), aus = []
  if (fehlt.hinten) aus.push(innen ? zeile(szene, kamera, 'regalwand', motiv + 1.8, [6, 2.8, 1]) : natur ? zeile(szene, kamera, 'natur', motiv + 6, [14, 5, 6]) : zeile(szene, kamera, 'fassade', motiv + 4, [12, 6, 1.1]))
  if (fehlt.mitte && !innen) aus.push(zeile(szene, kamera, natur ? 'natur' : 'gehweg', motiv + 1.5, natur ? [10, 4, 4] : [10, 2.5, 3]))
  if (fehlt.vorn) aus.push(zeile(szene, kamera, 'vordergrund', Math.max(1.5, motiv * 0.5), [Math.round(Math.max(1.6, motiv * 0.6) * 10) / 10, 1.4, 0.6]))
  return aus.length ? '. One by one: "ding.*" (command formen) or set pieces ("kulisse"), ready to paste into "objekte": ' + aus.join(', ') : ''
}

/** One note with everything the frame lacks in dressing. "absicht_leer": true switches it off. */
function kahl(szene, messungen, sag) {
  if (szene.absicht_leer || !messungen.length) return
  const ids = Object.keys(szene.objekte)
  const kulissen = ids.filter((id) => szene.objekte[id].form === 'kulisse')
  const da = ids.filter((id) => !kulissen.includes(id)).map((id) => {
    const o = szene.objekte[id], orte = o.schwarm && (o.schwarm.linie ?? (o.weg?.length ? o.weg.map((w) => w.ort) : [o.ort])) // a swarm has no box: the middle of its path counts
    const r = messungen.map((m) => ({ ...m.objekte[id], ...(orte ? { fern: Math.hypot(...m.kamera.ort.map((x, k) => x - orte.reduce((s, p) => s + p[k], 0) / orte.length)) } : {}) })).filter((r) => r.bild > 0.002 && r.fern !== null)
    return r.length ? { id, o: szene.objekte[id], fern: median(r.map((x) => x.fern)), bild: Math.max(...r.map((x) => x.bild)), rand: r.filter((x) => x.fern > 0 && x.imBild !== null && x.imBild < KAHL.angeschnitten).length / messungen.length } : null
  }).filter(Boolean)
  const leute = da.filter((x) => /^(skelett$|person\.)/.test(x.o.form) && !x.o.schwarm), haupt = leute.length ? leute : [...da].sort((a, b) => b.bild - a.bild).slice(0, 1)
  // Layers relative to the subject. A region around the camera (room, street) counts as behind.
  const motiv = haupt.length ? median(haupt.map((x) => x.fern)) : 5, ebene = (x) => (x.fern === 0 && x.o.form.startsWith('env.')) || x.fern > motiv * 1.5 ? 'hinten' : x.fern < motiv * 0.65 ? 'vorn' : 'mitte'
  // Sets count with every visible shape, at the depth where it stands
  const formen = (k) => da.filter((x) => ebene(x) === k).length + median(messungen.map((m) => kulissen.reduce((s, id) => s + (m.objekte[id].teile ?? []).filter((t) => ebene({ fern: t.fern, o: szene.objekte[id] }) === k).length, 0)))
  const vornAn = messungen.filter((m) => kulissen.some((id) => (m.objekte[id].teile ?? []).some((t) => t.an && t.fern < motiv * 0.65))).length / messungen.length
  const punkte = [], rat = [], fehlt = {}
  if (!ids.some((id) => szene.objekte[id].form.startsWith('env.'))) rat.push(`"fuellung": ${versteh(szene.ort).ort ? JSON.stringify(szene.ort.slice(0, 120)) : 'one line with place, time and weather'} builds walls, things and passers-by around the action`)
  const duenn = Object.keys(KAHL.ebene).map((k) => [k, formen(k)]).filter(([k, n]) => n < KAHL.ebene[k])
  if (duenn.length) { punkte.push('thinly filled: ' + duenn.map(([k, n]) => `${{ vorn: 'front', mitte: 'middle', hinten: 'back' }[k]} ${n} shapes (need ${KAHL.ebene[k]})`).join(', ')); for (const [k] of duenn) fehlt[k] = true }
  const leer = messungen.reduce((s, m) => s + Math.max(0, 1 - Object.values(m.objekte).reduce((a, r) => a + r.bild, 0)), 0) / messungen.length
  if (leer > KAHL.leer) { punkte.push(`${f(leer * 100, 0)} % of the frame without any thing (limit ${KAHL.leer * 100} %)`); rat.push('move closer'); fehlt.hinten = true }
  if (vornAn < 0.3 && !da.some((x) => ebene(x) === 'vorn' && x.rand >= 0.3)) { fehlt.vorn = true; punkte.push('nothing cropped in the foreground'); rat.push(`a shape at the frame edge about ${f(Math.max(0.4, motiv * 0.4), 1)} m in front of the camera`) }
  const bewegt = da.some((x) => x.o.schwarm || (ebene(x) === 'hinten' && x.o.weg?.length > 1))
  if (!bewegt) { punkte.push('no life in the background'); rat.push('"schwarm" with passanten or verkehr') }
  if (punkte.length && !Object.values(szene.objekte).some((o) => o.gefuellt)) sag('hinweis', 'kahl', 'szene', `${punkte.join('; ')}. Suggestion: ${rat.join('; ')}${kulissenRat(szene, messungen[0].kamera, motiv, fehlt)}. Empty on purpose: "absicht_leer": true`)
}

// Small things that live by themselves: animals, leaves, paper, washing over the lane. Own things (code.*) and bursting things count if their text names an animal or something loose
const LEBT = /\b(birds?(?!['’]?s?[- ]eye)|sparrows?|pigeons?|doves?|crows?|ravens?|(sea)?gulls?|swallows?|ducks?|swans?|goose|geese|hens?|chickens?|cats?|kittens?|dogs?|pupp(y|ies)|squirrels?|rats?|mice|mouse|rabbits?|fox(es)?|deer|butterfl(y|ies)|moths?|insects?|bees?|dragonfl(y|ies)|fish(es)?(?! (market|stall|shop))|lizards?|frogs?|leaf|leaves|petals?|feathers?|seeds?|(scraps?|sheets?|pieces?) of paper|newspapers?|confetti)\b/i
const kleinesLeben = (o) => {
  const nennt = o.tags.some((g) => g.art === 'look' && LEBT.test(g.text)), art = o.schwarm?.art
  return /^animal\.(?!horse)/.test(o.form) || (/^code\./.test(o.form) && nennt) ? 'einzeln' : art === 'treiben' || (art === 'bersten' && nennt) || o.kulisse === 'quer' ? 'viele' : null
}
const KLEIN = { lang: 2 * FELD, flaeche: 1 / 384, viele: 0.004, kopf: 0.25 } // own assumption, not checked on the video: two grid cells long, together one cell in size (24 × 16 at 768 × 512). Seen on the forest ride: smaller birds are easy to miss already in the grey film
/** Is all small life missing from the shot, or too small or too brief? Big enough means: for one time step of the video model. Silent indoors and with large faces: birds are rightly absent there. */
function kleinleben(szene, messungen, sag, [von, bis] = [0, szene.dauer]) {
  const reihe = messungen.filter((m) => m.t >= von - 1e-6 && m.t <= bis + 1e-6)
  if (szene.absicht_leer || !reihe.length || istInnen(szene) || reihe.filter((m) => Object.values(m.objekte).some((r) => Math.max(r.kopf ?? 0, r.anschnitt?.hoch ?? 0) >= KLEIN.kopf)).length > reihe.length / 2) return
  const abstand = (reihe.at(-1).t - reihe[0].t) / (reihe.length - 1), n = abstand > 0 ? Math.min(reihe.length, Math.ceil(SCHRITT / szene.fps / abstand)) : 1, gruppen = new Map()
  for (const [id, o] of Object.entries(szene.objekte)) { // seven pigeons built one by one are a flock
    const art = kleinesLeben(o), name = art === 'einzeln' ? o.form + '|' + o.tags.filter((g) => g.art === 'look').map((g) => g.text) : id
    if (art) gruppen.set(name, { art, ids: [...(gruppen.get(name)?.ids ?? []), id] })
  }
  const da = [...gruppen.values()].flatMap(({ art, ids }) => {
    const werte = reihe.flatMap((m) => { const r = ids.map((id) => m.objekte[id]).filter((x) => x?.bild > 0 && (art === 'viele' || x.einzel !== undefined)), bild = r.reduce((s, x) => s + x.bild, 0); return r.length ? [art === 'viele' ? bild / KLEIN.viele : Math.min(Math.max(...r.map((x) => x.einzel)) / KLEIN.lang, bild / KLEIN.flaeche)] : [] }).sort((a, b) => b - a)
    return werte.length ? [{ id: ids[0], wert: werte[n - 1] ?? 0, spitze: werte[0] }] : []
  }).sort((a, b) => b.wert - a.wert || b.spitze - a.spitze), [best] = da
  if (best?.wert >= 1) return
  if (!best) return sag('warnung', 'kleinleben', 'szene', 'no small animal, no leaves in frame. Put two or three things with a reason and a second close to the camera: birds or a dog with "scheu", leaves ("treiben"), see dressing.md. Empty on purpose: "absicht_leer": true')
  const fuellung = szene.objekte[best.id].gefuellt // with filled-in things alone the message would be dropped in the end
  sag('warnung', 'kleinleben', fuellung ? 'szene' : best.id, (fuellung ? `"${best.id}" from the filling ` : '') + (best.spitze >= 1 ? 'is big enough only for a moment: let it run or fly along with the camera for a stretch, start earlier' : `is too small to be noticed, at most ${f(best.spitze * 100, 0)} % of the size needed: closer to the camera, in front instead of behind, or more of them`))
}

// Measured on the video model with a given first frame: from about 12 pixels per frame at 1152 width it gets blurrier with every frame
const SCHNELL = { flaeche: 0.04, pixel: 12, lang: 2.5, stueck: 2, rand: 0.7, spiel: 0.5 }

/** Good places for a cut, one per started 2 s: [{t, art, wert}]. reihe: the stage's flussreihe(). */
export function schnittstellen(reihe, fps, dauer) {
  const n = Math.ceil(dauer / SCHNELL.stueck - 1e-6), fenster = Math.max(2, Math.round(fps / 4)), summe = reihe.map((x) => (x.kamera + x.motiv) * 1152)
  const mittel = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), glatt = summe.map((_, i) => mittel(summe.slice(Math.max(0, i - 2), i + 3))), vornMittel = mittel(reihe.map((x) => x.vorn)), schnitt = mittel(summe)
  const wende = (i, k, ab) => {
    const [a, b] = [reihe.slice(i - fenster, i), reihe.slice(i, i + fenster)].map((l) => [0, 1].map((j) => mittel(l.map((x) => x[k][j])))), [la, lb] = [Math.hypot(...a), Math.hypot(...b)]
    return { grad: Math.min(la, lb) < ab ? 0 : Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)))) * 180 / Math.PI, kraft: Math.min(la, lb) / ab }
  }
  const spitze = (l, i, w = fenster) => l[i] >= Math.max(...l.slice(Math.max(0, i - w), i + w + 1)) - 1e-9, vorn = reihe.map((x) => x.vorn), aus = []
  // In the middle of the turn the angle is already right earlier, it is clearest where things move briskly before and after
  const drehungen = [['kameraweg', 3 / 1152], ['motivweg', 0.5 / fps]].map(([k, ab]) => { const w = reihe.map((_, i) => i < fenster || i > reihe.length - fenster ? { grad: 0, kraft: 0 } : wende(i, k, ab)); return { w, kraft: w.map((x) => x.grad >= 60 ? x.grad * x.kraft : 0) } })
  for (let i = 1; i < reihe.length; i++) {
    const t = i / fps; if (t < SCHNELL.rand || t > dauer - SCHNELL.rand) continue
    if (vorn[i] >= 0.35 && vorn[i] > vornMittel + 0.2 && spitze(vorn, i)) aus.push({ t, art: 'verdeckt', wert: vorn[i], rang: 3 })
    for (const { w, kraft } of drehungen) if (kraft[i] && spitze(kraft, i)) aus.push({ t, art: 'wende', wert: w[i].grad, rang: 2 })
    if (glatt[i] > 1.2 * schnitt && spitze(glatt, i)) aus.push({ t, art: 'spitze', wert: glatt[i], rang: 1 })
  }
  return Array.from({ length: n - 1 }, (_, k) => (k + 1) * dauer / n).map((soll) => {
    const nah = aus.filter((x) => Math.abs(x.t - soll) <= SCHNELL.spiel).sort((a, b) => b.rang - Math.abs(b.t - soll) - a.rang + Math.abs(a.t - soll))
    return nah[0] ?? { t: Math.round(soll * fps) / fps, art: 'gleichmaessig' }
  })
}
/** Move for the next shot: another size, at least 30° further, same side of the motion axis. vorher: the previous suggestion. */
function neueFahrt(szene, messungen, s, vorher) {
  const m = messungen.reduce((a, b) => Math.abs(b.t - s.t) < Math.abs(a.t - s.t) ? b : a), da = (wichtig) => Object.entries(szene.objekte).filter(([id, o]) => m.objekte[id].bild > 0.002 && !o.schwarm && !/^(env\.|kulisse$)/.test(o.form) && wichtig(o)).sort(([a], [b]) => m.objekte[b].bild - m.objekte[a].bild)[0]
  const [id, o] = da((o) => o.tags.some((g) => g.muss)) ?? da((o) => /^(person|animal|vehicle)\.|^skelett$/.test(o.form)) ?? da(() => true) ?? []
  if (!id) return null
  const r = m.objekte[id], hoch = r.kopf ? r.kopf * 7 : r.hoch ?? 3, [weit, mittel] = r.kopf ? [1.1, 2.2] : [0.95, 1.3], ist = vorher?.groesse ?? (hoch < weit ? 'halbtotal' : hoch < mittel ? 'halbnah' : 'nah')
  const groesse = { halbtotal: 'nah', halbnah: 'total', nah: 'halbtotal', total: 'nah' }[ist], w = vorher ? SEITEN[vorher.seite] : r.seite, seite = [45, 90, 135].map((x) => x * (w < 0 ? -1 : 1)).find((x) => Math.abs(x - w) >= 30)
  const bewegt = o.weg?.length > 1 || o.an || o.physik
  return { art: bewegt ? s.art === 'wende' ? 'vorweg' : 'begleiten' : 'heran', motiv: id, groesse, seite: Object.keys(SEITEN).find((k) => SEITEN[k] === seite), mm: groesse === 'nah' ? 35 : 24 }
}
function langSchnell(szene, messungen, { fluss, reihe }, sag) {
  const anteil = (k) => reihe.reduce((s, x) => s + (x.budget?.[k]?.[1] ?? 1), 0) / Math.max(1, reihe.length), eigen = anteil('eigen'), fern = eigen < SCHNELL.flaeche && anteil('hinten') > eigen / 2
  const pixel = fluss.kamera + (fern ? 0 : fluss.motiv) // a car far in the back does not make the shot fast
  if (szene.absicht_lang || pixel < SCHNELL.pixel || szene.dauer < SCHNELL.lang - 1e-6) return
  const WARUM = { verdeckt: (w) => `foreground covers ${f(w * 100, 0)} % of the frame, the cut will not show`, wende: (w) => `direction turns by ${f(w, 0)}°`, spitze: (w) => `fastest spot, ${f(w, 0)} pixels per frame`, gleichmaessig: () => 'motion runs on evenly' }
  let n = null
  const orte = schnittstellen(reihe, szene.fps, szene.dauer).map((s) => { n = neueFahrt(szene, messungen, s, n); return `at ${f(s.t)} s (${WARUM[s.art](s.wert)})${n ? ', continue with ' + JSON.stringify(n).replace(/([:,])/g, '$1 ') : ', continue from another direction (30° or more) and in another size'}` })
  sag('hinweis', 'lang-schnell', 'szene', `${f(szene.dauer, 1)} s at ${f(pixel, 0)} pixels per frame (fast from ${SCHNELL.pixel}), gets blurrier with every frame in the video. Split into ${orte.length + 1} shots, cut${szene.handlung ? ' in film time' : ''} ${orte.join('; ')}. Intended: "absicht_lang": true`)
}

const WO = { weg: 'in the way of figures or things', wand: 'in the way of figures or things', sicht: 'in the line of sight', kamera: 'at the camera', kulisse: 'inside another set piece' }
/** Dropped set piece parts, holes in walls and who walks through self-built things, with name and time of whoever is in the way. Times on the scene clock. */
function kulissenBefunde(szene, kulissen, kameras, sag) {
  const bahn = bahnen(szene), [von, bis] = szene.fenster ?? [0, szene.handlung ?? szene.dauer], zeiten = Array.from({ length: 121 }, (_, i) => von + i * (bis - von) / 120)
  const uhr = (t) => szene.zeitkurve ? handlungszeit(szene.zeitkurve, t) : t, spanne = (l) => l.length > 118 ? '' : ` ${f(l[0], 1)}–${f(l.at(-1), 1)} s`
  const wer = Object.entries(szene.objekte).filter(([, o]) => !o.kulisse && !o.schwarm && !o.an && o.form !== 'skelett' && !o.form.startsWith('env.')).map(([id]) => id)
  for (const [id, b] of Object.entries(kulissen)) {
    const o = szene.objekte[id], n = Object.values(b.weg).reduce((s, x) => s + x, 0), w = o.blick * Math.PI / 180, eigen = !o.gefuellt, teile = eigen || b.weg.wand ? baue(o, kulissenSaat(szene.seed, id, o)) : []
    const ueber = (x, z, kaesten, luft) => { const dx = x - o.ort[0], dz = z - o.ort[2], a = dx * Math.cos(w) - dz * Math.sin(w), c = dx * Math.sin(w) + dz * Math.cos(w); return kaesten.some((k) => a > k.min[0] - luft && a < k.max[0] + luft && c > k.min[2] - luft && c < k.max[2] + luft) }
    const drin = (l, kaesten, luft) => l.map((x) => [x, zeiten.filter((t) => { const p = bahn(x)(t); return ueber(p.x, p.z, kaesten.filter((k) => p.y < k.max[1] - 0.2 && p.y + p.hoch > k.min[1] + 0.1), luft && luft + Math.min(p.breit, p.lang) / 2) })]).filter(([, t]) => t.length)
    const namen = (kaesten, luft) => drin(wer, kaesten, luft).slice(0, 3).map(([x, t]) => `"${x}"${spanne(t)}`).join(', '), kaesten = (ok) => teile.filter(ok).map((t) => t.box)
    if (!b.teile) sag('warnung', 'kulisse', id, `empty: ${o.kulisse === 'eigen' && !o.teile?.length && !o.dazu?.length ? '"teile" missing' : !o.dichte ? '"dichte" is 0' : `none of it fits into "mass" [${o.mass.map((x) => +x.toFixed(2)).join(', ')}]`}`)
    else if (eigen && n === b.teile) {
      const nah = kameras.filter((k) => ueber(k.ort[0], k.ort[2], kaesten(() => true), 0.35)), neben = Object.entries(szene.objekte).filter(([x, q]) => x !== id && q.kulisse && !q.gefuellt).map(([x, q]) => [Math.hypot(q.ort[0] - o.ort[0], q.ort[2] - o.ort[2]), x]).sort((x, y) => x[0] - y[0])[0]
      sag('fehler', 'kulisse', id, 'missing entirely in this shot: ' + [b.weg.kamera && `the camera is inside it${nah.length ? ` (${f(uhr(nah[0].t), 1)}–${f(uhr(nah.at(-1).t), 1)} s)` : ''}; change side, size or focal length`, (b.weg.weg || b.weg.wand) && `in the way of ${namen(kaesten(() => true), 0.3) || 'figures or things'}`,
        b.weg.kulisse && `"${neben?.[1]}" already stands there`, b.weg.sicht && 'it covers the figures, move it a little aside'].filter(Boolean).join('; '))
    } else {
      if (b.weg.wand) sag('warnung', 'loch', id, `${b.weg.wand} wall pieces missing, ${namen(kaesten((t) => t.wandstueck), 0.3) || 'something'} walks or drives through the wall: end the path before it or turn off`)
      else if (b.haus && !eigen) sag('hinweis', 'loch', id, b.haus === 'kamera' ? 'the whole house is missing, the camera is inside its wall: move the camera a bit in front' : 'the whole house is missing, it covers the figure: move camera or figure a bit aside')
      if (n) sag(n > b.teile * 0.35 ? 'warnung' : 'hinweis', 'kulisse', id, `${n} of ${b.teile} parts dropped (${Object.entries(b.weg).map(([k, x]) => x + ' ' + WO[k]).join(', ')}). Too many? Move the set piece behind or beside the action`)
    }
    // Self-built parts give way to nobody: whoever walks through is stuck inside
    for (const [x, t] of eigen ? drin(wer.filter((x) => !szene.objekte[x].erlaubt_kontakt?.includes(id) && !o.erlaubt_kontakt?.includes(x)), kaesten((t) => t.bestellt), 0) : []) sag('warnung', 'durchdringt', x + ' + ' + id, `${f(t[0])}–${f(t.at(-1))} s: intersect (intended? then "erlaubt_kontakt")`)
  }
}

const FREI = '. "film blickwinkel" shows free camera spots', neben = (id, m) => m.objekte[id].imBild === 0 && m.objekte[id].fern !== null, /* fern null: not there right now */ meistNeben = (id, ms) => ms.filter((m) => neben(id, m)).length > ms.length / 2
/** Why a thing is hard to see in these measurements, as a half sentence: it is outside the frame, or something stands in front. */
function warum(szene, id, ms) {
  if (meistNeben(id, ms)) return ', mostly outside the frame. Point the camera there, move farther or use a shorter lens'
  const vorn = davor(szene, id, ms)
  return vorn.length ? ', behind ' + vorn.join(' and ') + FREI : ''
}
/** What stands between camera and thing, the biggest first. alle: measurements in which it is hard to see. */
function davor(szene, id, alle) {
  const ms = alle.filter((m) => !neben(id, m)), bahn = bahnen(szene), uhr = (t) => szene.zeitkurve ? handlungszeit(szene.zeitkurve, t) : t, zahl = {}
  if (szene.objekte[id].form === 'skelett') return []
  for (const [x, o] of Object.entries(szene.objekte)) {
    const da = ms.filter((m) => m.objekte[x].bild > 0.03); if (x === id || o.an || o.schwarm || !da.length || /^(skelett$|env\.)/.test(o.form)) continue
    const teile = o.kulisse && baue(o, kulissenSaat(szene.seed, x, o)).map((t) => t.box)
    for (const m of da) {
      const p = bahn(x)(uhr(m.t)), q = bahn(id)(uhr(m.t)), w = o.kulisse ? o.blick * Math.PI / 180 : p.kurs ?? 0, fuss = o.kulisse ? o.ort : [p.x, p.y, p.z]
      const innen = ([a, b, c]) => { const dx = a - fuss[0], dz = c - fuss[2]; return [dx * Math.cos(w) - dz * Math.sin(w), b - fuss[1], dx * Math.sin(w) + dz * Math.cos(w)] }
      const kaesten = teile ?? [{ min: [-p.breit / 2, 0, -p.lang / 2], max: [p.breit / 2, p.hoch, p.lang / 2] }], von = innen(m.kamera.ort)
      const trifft = (ziel) => kaesten.some((k) => { // does the line of sight cut the box?
        let a = 0, b = 0.97; for (let i = 0; i < 3; i++) { const d = ziel[i] - von[i], s = [k.min[i], k.max[i]].map((v) => (v - von[i]) / (Math.abs(d) < 1e-9 ? 1e-9 : d)); a = Math.max(a, Math.min(...s)); b = Math.min(b, Math.max(...s)) }
        return a < b
      })
      if ([0.3, 0.6, 0.92].filter((h) => trifft(innen([q.x, q.y + h * q.hoch, q.z]))).length > 1) zahl[x] = (zahl[x] ?? 0) + 1
    }
  }
  const selbst = Object.entries(zahl).filter(([x]) => !szene.objekte[x].gefuellt) // name the filling only if nothing of your own stands in front of it
  return (selbst.length ? selbst : Object.entries(zahl)).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([x]) => `"${x}"`)
}

const GRIFF = 0.12 // m, below that the fingers still close around the thing
/** A solid shape for something without a fixed form. */
function klumpen(szene, sag) {
  const weich = Object.entries(SACHEN).filter(([n]) => n !== 'Teilchen' && n !== 'Blitz').map(([, r]) => r)
  for (const e of Object.values(szene.effekte ?? {})) {
    const texte = [e.text, ...Object.values(e.verlauf ?? {}), e.id.replace(/[_\d]+/g, ' ')].filter(Boolean)
    if (e.art === 'fest' && (weich.some((r) => texte.some((t) => r.test(t))) || /rauch|staub|feuer|explosion|nebel|dampf/i.test(e.id))) sag('warnung', 'klumpen', 'effekte.' + e.id, 'The solid shape shows in depth and outlines, LTX easily paints it as a clump. art "huelle": only place, time and text, the model invents the shape')
  }
}

/** wirkung: effect measurements on real frames, [{t, effekte: {id: share of frame or lighting}}]. lauf: {fluss, reihe, griffe: [{id, wer, t, rest}]} from the stage */
export function befunde(szene, messungen, bau, kameras, wirkung = [], lauf = null) {
  const aus = [], sag = (stufe, art, wo, text) => aus.push({ stufe, art, wo, text })
  const mitBild = Object.entries(szene.objekte).filter(([, o]) => o.tags?.some((g) => g.bilder?.length)).map(([id]) => id)
  if (mitBild.length) sag('hinweis', 'bild-ohne-wirkung', mitBild.join(', '), 'Reference images in "bilder" do not reach the video yet. Set the look with shape and "text", colour belongs in the text')
  for (const x of bau.frei ?? []) sag(x.schwer ? 'fehler' : ['steht', 'schwarm', 'notiz'].includes(x.art) ? 'hinweis' : 'warnung', 'code-' + x.art, x.id, x.text)
  // Whoever the camera looks through is not in frame, including what is attached (without t: at any time)
  const traegt = (wer, id) => { for (let i = 0; id && i < 200; id = szene.objekte[id]?.an, i++) if (id === wer) return true; return false }
  const augen = (id, t) => (szene.kamera?.pov ?? []).some((p) => traegt(p.id, id) && (t === undefined || (t >= p.von - 1e-3 && t <= p.bis + 1e-3)))
  for (const [id, o] of Object.entries(szene.objekte)) {
    const reihe = messungen.map((m) => ({ t: m.t, ...m.objekte[id], traegt: m.traegt.includes(id) }))
    const gesehen = reihe.filter((r) => r.bild > 0.0005)
    if (o.tags.some((g) => g.art !== 'ton') || o.genau === 'exakt') {
      if (!gesehen.length) {
        const wer = [...new Set(reihe.flatMap((r) => Object.keys(r.verdeckt ?? {})))].join(' + ')
        const wand = szene.objekte[id].form.startsWith('env.') ? undefined : messungen.flatMap((m) => m.kameraIn).find((x) => szene.objekte[x].form.startsWith('env.'))
        const noetig = o.genau === 'exakt' || o.tags.some((g) => g.muss), selbst = augen(id)
        const grund = wer || wand || selbst || (!noetig && meistNeben(id, messungen)) ? '' : warum(szene, id, messungen)
        if (noetig || !selbst) sag(noetig ? 'fehler' : 'hinweis', 'unsichtbar', id, 'not visible in any measured frame' + (grund || (wer ? `, effect "${wer}" covers it` : wand ? `, the camera is inside "${wand}"` : selbst ? ', the camera looks through these eyes: drop "muss"' : noetig ? '' : ' (without "muss": simply left out)')))
      }
      else {
        const gross = Math.max(...gesehen.map((r) => r.bild))
        if (gross < 0.004 && (!kleinesLeben(o) || o.tags.some((g) => g.muss))) sag('warnung', 'klein', id, `fills at most ${f(gross * 100)} % of the frame, the video model rarely gets things that small`)
        if (o.genau === 'exakt') {
          const ab = gesehen.filter((r) => r.imBild !== null && r.imBild < 0.92)
          if (ab.length) sag('warnung', 'angeschnitten', id, `${zeiten(ab.map((r) => r.t))}: only ${f(Math.min(...ab.map((r) => r.imBild)) * 100, 0)} % in frame`)
        }
      }
      for (const g of o.tags.filter((g) => g.muss && g.art !== 'ton')) {
        const fenster = reihe.filter((r) => r.t >= g.von - 1e-6 && r.t <= g.bis + 1e-6)
        const gut = fenster.filter((r) => r.bild > 0.002 && r.frei > 0.35)
        const weg = (r) => Object.values(r.verdeckt ?? {}).reduce((s, x) => s + x, 0), zu = fenster.filter((r) => weg(r) > 0.5)
        if (zu.length > fenster.length * 0.5) {
          const wer = [...new Set(zu.flatMap((r) => Object.keys(r.verdeckt)))].join(' + ')
          sag('fehler', 'effekt-verdeckt', id, `"${g.text}" holds ${f(g.von)}–${f(g.bis)} s, but "${wer}" covers it in ${zu.length} of ${fenster.length} measurements. Make the effect smaller, put it behind, shorten it or use art "huelle"`)
        } else if (fenster.length && gut.length < fenster.length * 0.5) {
          sag('fehler', 'muss-tag', id, `"${g.text}" holds ${f(g.von)}–${f(g.bis)} s, clearly visible in only ${gut.length} of ${fenster.length} measurements${warum(szene, id, messungen.filter((m) => fenster.some((r) => r.t === m.t && !gut.includes(r))))}`)
        }
      }
    }
    const koepfe = reihe.map((r) => r.kopf).filter((k) => k > 0)
    if (koepfe.length && o.tags.some((g) => g.muss && g.art !== 'ton') && Math.max(...koepfe) < 0.05) sag('warnung', 'gesicht-klein', id, `head at most ${f(Math.max(...koepfe) * 100, 1)} % of frame height, the face gets blurry: move closer, 5 % or more`)
    if (o.tags.some((g) => g.muss && g.art !== 'ton') && !(szene.kamera.absicht ?? []).some((z) => z === id || (z.startsWith(id + '.') && !/\.(kopf|gesicht)$/.test(z)))) {
      const nah = reihe.filter((r) => r.anschnitt && r.anschnitt.hoch > 0.11 && r.anschnitt.hoch < 0.85), ab = nah.filter((r) => r.anschnitt.fehlt > 0.2)
      if (ab.length) sag(ab.length > nah.length * 0.5 ? 'fehler' : 'warnung', 'kopf-ab', id, `${zeiten(ab.map((r) => r.t))}: close shot, but up to ${f(Math.max(...ab.map((r) => r.anschnitt.fehlt)) * 100, 0)} % of the head is outside the frame (${ab.length} of ${nah.length} measurements). "ziel": "${id}.kopf", farther away or a shorter lens. Intended? Then aim at the hand or foot ("${id}.handR") or drop "muss"`)
    }
    if (!o.an && !o.physik && !o.schwarm) {
      // The simple gait lifts both feet, almost half a metre when running: for walkers the height of the path counts
      const geht = /^(person|animal)\./.test(o.form) && o.weg.length
      const hoch = reihe.filter((r) => (geht ? Math.min(r.hoehe, r.unten) > 0.12 : r.unten - Math.max(0, r.grund) > 0.06) && !r.traegt)
      if (hoch.length && !(o.form.startsWith('ding.') ? /wand|decke/.test(DINGE[o.form.slice(5)].platz) : /bird|plane|helicopter|cloud|balloon|sky|light|window|curtain|pictureFrame|poster|chandelier|clock/i.test(o.form))) sag('warnung', 'schwebt', id, `${zeiten(hoch.map((r) => r.t))}: ${f(Math.max(...hoch.map((r) => r.unten)))} m above the floor, nothing underneath`)
    }
    {
      // Driving ones pitch and roll around their standing point, a long truck dips 10 cm at the front in the process: for them the height of the path counts
      const unten = /^vehicle\./.test(o.form) && o.weg.length ? (r) => Math.max(r.unten, r.hoehe + Math.min(0, r.grund)) : (r) => r.unten
      const tief = reihe.filter((r) => unten(r) < Math.min(0, r.grund) - 0.08)
      if (tief.length && !o.form.startsWith('env.')) sag('warnung', 'versinkt', id, `${zeiten(tief.map((r) => r.t))}: ${f(-Math.min(...tief.map(unten)))} m into the floor`)
    }
  }
  for (const { ids, ganz, von, bis } of szene.kamera?.zusammen ?? []) for (const id of ids.map((x) => x.split('.')[0])) { // "a+b": both should be in frame, also without "muss"
    const o = szene.objekte[id], reihe = messungen.filter((m) => m.t >= von - 1e-6 && m.t <= bis + 1e-6).map((m) => ({ m, t: m.t, ...m.objekte[id] })), mensch = /^(skelett$|person\.)/.test(o.form); if (o.kulisse || o.form.startsWith('env.')) continue
    const weg = reihe.filter((r) => r.bild < 0.0005), ab = reihe.filter((r) => r.bild >= 0.0005 && ((r.anschnitt?.fehlt ?? 0) > 0.3 || (ganz && (r.imBild ?? 0) < (mensch ? 0.5 : 0.7)))), viel = (l) => l.length > 0.15 * reihe.length
    const vorn = viel(weg) ? davor(szene, id, weg.map((r) => r.m)) : []
    if (viel(weg)) sag('warnung', 'zusammen', id, `${zeiten(weg.map((r) => r.t))}: missing from frame, the camera should show ${ids.join('+')}${vorn.length ? ', behind ' + vorn.join(' and ') + FREI : ': other side, "total" or only one of the two'}`)
    else if (viel(ab)) sag('warnung', 'zusammen', id, `${zeiten(ab.map((r) => r.t))}: cropped, the camera should show ${ids.join('+')}: "total", a shorter lens or the other side`)
  }
  const schritt = SCHRITT / szene.fps, kurz = (von, bis) => bis - von < schritt - 1e-6
  for (const [id, e] of Object.entries(szene.effekte)) {
    const wo = 'effekte.' + id, werte = wirkung.map((m) => m.effekte[id] ?? 0)
    if (e.art === 'licht' ? !werte.some((x) => x > 0.02) : !werte.some((x) => x > 0)) sag('fehler', 'effekt-unsichtbar', wo, e.art === 'licht' ? 'lights nothing visible in any frame' : 'not visible in any frame')
    const drin = wirkung.filter((m) => m.kameraIn?.includes(id)).map((m) => m.t)
    if (drin.length) sag('warnung', 'kamera-im-effekt', wo, `${zeiten(drin)}: the camera is inside the solid effect, it fills the whole frame. Intended? Otherwise smaller, farther away or art "huelle"`)
    const knapp = e.art === 'licht' ? [] : stuecke(e, szene.dauer).filter((s) => kurz(s.von, s.bis)) // light reaches its frames via region and time window, not via text
    if (knapp.length) sag('warnung', 'text-kurz', wo, `${knapp.map((s) => `"${s.text}" ${f(s.bis - s.von)} s`).join(', ')}: shorter than one time step of the video model (${f(schritt)} s). For sudden things use art "licht", else longer or one text for several phases`)
  }
  const texte = [...szene.ablauf.map((a, i) => [`ablauf[${i}]`, a]), ...Object.entries(szene.objekte).flatMap(([id, o]) => o.tags.map((g) => [id, g]))]
  const gekappt = (g) => szene.fenster && (g.von < 0.05 || g.bis > szene.dauer - 0.05) // the cut splits the action, the text continues in the neighbouring shot
  for (const [wo, g] of texte) if (g.art !== 'ton' && kurz(g.von, g.bis) && !gekappt(g)) sag('warnung', 'text-kurz', wo, `"${g.text}" holds ${f(g.bis - g.von)} s, shorter than one time step of the video model (${f(schritt)} s). Extend the window, sudden light goes in as an effect with art "licht"`)
  const paare = new Map()
  for (const m of messungen) for (const [a, b] of m.beruehrt) paare.set(a + ' ' + b, [...(paare.get(a + ' ' + b) ?? []), m.t])
  for (const [p, ts] of paare) {
    const [a, b] = p.split(' '), A = szene.objekte[a], C = szene.objekte[b]
    if (A.an === b || C.an === a || (A.an && A.an === C.an) || A.erlaubt_kontakt?.includes(b) || C.erlaubt_kontakt?.includes(a)) continue
    sag('warnung', 'durchdringt', a + ' + ' + b, `${zeiten(ts)}: intersect (intended? then "erlaubt_kontakt")`)
  }
  const griffe = new Map() // largest remainder per grip: this far the hand stays away from the thing
  for (const g of lauf?.griffe ?? []) if (g.rest > GRIFF && !(griffe.get(g.id)?.rest >= g.rest)) griffe.set(g.id, g)
  for (const [id, g] of griffe) if (g.fest) sag('warnung', 'greift-nicht', id, `the ${g.fuss ? 'foot' : 'hand'} of "${g.wer}" stays up to ${f(g.rest)} m short of ${g.fuss ? 'fuss' : 'hand'}_l/_r. Move the grips in dinge/ closer to the figure or change its "an"/"ort"`)
  else sag('warnung', 'greift-nicht', id, `${f(g.t)} s: the hand ${g.wer && g.wer !== id ? `of "${g.wer}" ` : ''}stays ${f(g.rest)} m short of the grip. Stand the figure 0.4 to 0.6 m in front or bring the thing within reach (grip heights in actions.md)`)
  const inn = new Map()
  for (const m of messungen) for (const id of m.kameraIn) if (!augen(id, m.t)) inn.set(id, [...(inn.get(id) ?? []), m.t])
  for (const [id, ts] of inn) if (!szene.objekte[id].form.startsWith('env.')) sag('fehler', 'kamera-steckt', id, `${zeiten(ts)}: camera is inside the object or closer than 8 cm`)
  let dreh = 0, wann = 0, tempo = 0
  for (let i = 1; i < kameras.length; i++) {
    const a = kameras[i - 1], b = kameras[i], dt = b.t - a.t; if (dt <= 0 || a.riss || b.riss) continue // a tear at the cut is intended
    const dp = Math.atan2(Math.sin(b.pan - a.pan), Math.cos(b.pan - a.pan)) * Math.cos(b.tilt)
    const w = Math.hypot(dp, b.tilt - a.tilt) / dt * 180 / Math.PI; if (w > dreh) { dreh = w; wann = b.t }
    // Whoever rides along is not fast: the speed over ground or along the subject counts, whichever is smaller
    const weg = b.ort.map((x, k) => x - a.ort[k]), [mx, mz] = lauf?.reihe?.[Math.min(i - 1, lauf.reihe.length - 2)]?.motivweg ?? [0, 0] // the last step of the subject is missing in the series
    tempo = Math.max(tempo, Math.min(Math.hypot(...weg), Math.hypot(weg[0] - mx, weg[1], weg[2] - mz)) / dt)
  }
  planBefunde(szene, messungen, sag, lauf?.sichtbar)
  for (const v of verraten(szene)) sag(v.stufe, v.art, v.wo, v.text)
  klumpen(szene, sag)
  starr(szene, messungen, sag)
  kahl(szene, messungen, sag)
  kleinleben(szene, messungen, sag, lauf?.sichtbar)
  for (const v of vielfalt(szene)) sag('hinweis', v.art, v.wo, v.text)
  for (const v of ohneform(szene)) sag(v.stufe, v.art, v.wo, v.text)
  if (lauf) langSchnell(szene, messungen, lauf, sag)
  kulissenBefunde(szene, bau.kulissen ?? {}, kameras, sag)
  const flott = ['treibend', 'werbung'].includes(lauf?.rhythmus) ? 220 : 60 // in fast cutting the blurred pan is part of it
  if (dreh > flott) sag('warnung', 'kamera-schwenk', 'kamera', `${f(dreh, 0)}°/s at ${f(wann)} s, from ${flott}°/s the picture smears`)
  if (tempo > 12) sag('warnung', 'kamera-tempo', 'kamera', `${f(tempo, 1)} m/s along the subject, from 12 it feels like a flight: shorter path, more time or ride along (begleiten, verfolgen, vorweg)`)
  if (kameras.some((k) => k.ort[1] < 0.03)) sag('fehler', 'kamera-boden', 'kamera', 'is in or under the floor')
  for (const w of bau.tempo) if (/^(person|animal|vehicle)\./.test(szene.objekte[w.id].form) && ['walk', 'jog', 'run', 'crouch'].includes(w.gang)) {
    const o = szene.objekte[w.id], [a, b] = (o.marken ?? o.weg ?? []).slice(w.abschnitt, w.abschnitt + 2), dt = b ? b.t - a.t - (a.halten ?? 0) : 0
    if (o.form === 'animal.bird') continue // from 1.5 m/s on it flies by itself
    if (w.art !== 'tooFast' && b && w.ist * dt < 1) continue // a step to the side while the pose changes is not a walk
    sag('warnung', 'tempo', w.id, `${b ? `path from ${f(a.t)} to ${f(b.t)} s` : `path segment ${w.abschnitt + 1}`}: ${f(w.ist)} m/s is ${w.art === 'tooFast' ? 'too fast' : 'too slow'} for "${w.gang}"`)
  }
  // If someone walks through between camera and partner, the figure changes sides, not the camera: what counts is whether the camera crosses the previous line
  const [p, q] = Object.keys(szene.objekte).filter((id) => szene.objekte[id].form.startsWith('person.')).map((id) => bahnen(szene)(id)), seite = (t, [x, , z]) => { const a = p(t), b = q(t); return Math.sign((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) }
  const kreuzt = ({ fromMark, toMark }) => { const [a, b] = [fromMark, toMark].map((n) => szene.kamera.schluessel?.[n - 1]); return !q || !a || !b || seite(a.t, a.ort) !== seite(a.t, b.ort) }
  for (const a of bau.achse.filter(kreuzt)) sag('warnung', 'achsensprung', 'kamera', `the side changes between keys ${a.fromMark} and ${a.toMark}, left and right swap`)
  const rang = { fehler: 0, warnung: 1, hinweis: 2 }
  // What the auto filling has put there (fuellung.js) the LLM should not rework: only errors and holes in walls are reported, those are made by one's own path
  return aus.filter((b) => b.stufe === 'fehler' || b.art === 'loch' || !szene.objekte[b.wo]?.gefuellt).sort((a, b) => rang[a.stufe] - rang[b.stufe])
}
