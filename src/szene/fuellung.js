// Dresser ("fuellung"): the LLM writes one line of intent and the main things, this builds the full, moving world from it.
// Pure scene -> scene function, runs before validation. It only emits fields the LLM could write itself.
// The place is built around the paths of the main things. Whatever the LLM names itself always wins.
import { GESCHICHTEN } from './geschichten.js'
import { TEILNAMEN } from '../engine/kulisse.js'
import { DINGE, GROESSE } from './formen.js'
import { saat, zufall } from '../engine/dynamik.js'
import { entfalte } from './kurz.js'

export const FUELLFELDER = ['text', 'ort', 'dichte', 'breite', 'laenge', 'hoehe', 'achse', 'mitte', 'mit', 'ohne', 'seed']
const klemm = (x, a, b) => Math.min(b, Math.max(a, x)), rund = (x) => Math.round(x * 100) / 100
const zahl = (x) => typeof x === 'number' && Number.isFinite(x), punkt = (p) => Array.isArray(p) && p.length === 3 && p.every(zahl), ding = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const wuerfel = (seed, ...namen) => { let n = 0; const s = saat(seed, namen.join('/')), r = (a = 0, b = 1) => a + (b - a) * zufall(s, n++); r.eins = (l) => l[Math.min(l.length - 1, Math.floor(r() * l.length))]; r.misch = (l) => l.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); return r }

// ---------- Places ----------
// rahmen: schlucht (houses on both sides), raum (four walls), roehre (corridor), bahn (roadway in the open), feld (open). mit: what lives there on its own, number = strength.
// Leaves, paper, steam and animals never on their own, only if the intent names them: small and loose things are not tested on the video model.
const PUTZ = ['worn ochre plaster town house with green shutters', 'weathered brick house front', 'grey plaster house front, flaking paint', 'cream plaster house with a small shop', 'beige plaster house front', 'light stone town house', 'tan plaster house with wooden shutters'] // muted colours: pure red and pink tip into gaudy in the video
const STADT = ['grey concrete office building', 'brick apartment building with shops', 'white plaster apartment building', 'dark brick warehouse front', 'light stone city building with shop windows', 'beige tiled apartment block']
const KARG = 'light grey concrete ceiling', SCHLICHT = 'plain white ceiling' // KARG: fluorescent tubes and pipes instead of hanging lamps, on the walls machinery instead of pictures
/** worte: name the place. gewerbe: name who works there, that can take place inside or in front of it. vage: only apply if nothing else is there. */
export const ORTE = {
  gasse: { rahmen: 'schlucht', en: 'cobblestone alley', worte: /gasse|alley|(?<!(one|two|three|four|five|six|single|fast|bus) )\blanes?\b(?! (motorway|highway|road))|altstadt|old town|medina|souk|backstreet|side street/, breite: 5.6, hoehe: [6.5, 9], haus: [5, 8], look: PUTZ, mit: { passanten: 7, waesche: 1, kabel: 1 }, quer: true },
  markt: { rahmen: 'schlucht', en: 'cobblestone market square', worte: /(?<!super)(markt|market)|bazaar|basar/, breite: 9, hoehe: [7, 10], haus: [6, 9], look: PUTZ, inseln: ['marktstand', 'marktstand', 'strassenbaum', 'sitzgruppe'], mit: { passanten: 16, wimpel: 1 }, themen: ['markt', 'obst'] },
  platz: { rahmen: 'schlucht', en: 'town square with paving stones', worte: /platz|square|piazza|plaza/, breite: 15, hoehe: [8, 12], haus: [7, 11], look: PUTZ, inseln: ['baumbank', 'sitzgruppe', 'strassenbaum', 'sitzgruppe', 'strassenbaum'], mit: { passanten: 14 } },
  hof: { rahmen: 'schlucht', en: 'courtyard with cobblestones', worte: /innenhof|hinterhof|schulhof|bauernhof|\bhof\b|(?<!grave|vine)yard\b/, breite: 8, laenge: 14, hoehe: [7, 11], haus: [5, 8], look: PUTZ, inseln: ['baumbank'], mit: { waesche: 2 } },
  hafen: { rahmen: 'schlucht', en: 'harbour with concrete quay', worte: /hafen|harbou?r|dock|\bpier\b|quay|\bport\b/, breite: 11, hoehe: [5, 8], haus: [8, 12], look: ['corrugated metal warehouse', 'old brick harbour warehouse', 'faded blue wooden boat shed'], inseln: ['palette', 'palette'], mit: { passanten: 5, kabel: 1 }, themen: ['fischer', 'meer', 'lieferung'] },
  strasse: { rahmen: 'schlucht', en: 'city street, asphalt', worte: /stra(ß|ss)e|street|avenue|boulevard/, vage: /downtown|city|stadt/, breite: 13, hoehe: [9, 15], haus: [9, 14], look: STADT, gehweg: 2.8, mit: { passanten: 12, verkehr: 5 } },
  autobahn: { rahmen: 'bahn', en: 'asphalt motorway', worte: /autobahn|highway|motorway|freeway|expressway|landstra(ß|ss)e|country road/, spuren: 4, mit: { verkehr: 12 } },
  wald: { rahmen: 'feld', en: 'forest, mossy dirt path', worte: /wald|forest|woods|jungle|dschungel/, boden: ['farn', 'ast'], baeume: [['nadelbaum', 0.7]], aussen: [['fichte', 0.4], ['nadelbaum', 0.25]], look: 'mossy forest floor', mit: {} },
  park: { rahmen: 'feld', en: 'park with grass lawn', worte: /\bpark\b|garden|garten|meadow|wiese/, boden: ['gras', 'busch'], baeume: [['baum', 0.7], ['busch', 0.5]], look: 'lawn with old trees', inseln: ['ruhebank'], mit: { passanten: 6 } },
  feld: { rahmen: 'feld', en: 'open field with dry grass', worte: /feld|field|desert|wüste|beach|strand|steppe|hills|mountain|\bberg/, boden: ['gras'], baeume: [['baum', 0.06], ['busch', 0.15]], look: 'open field with dry grass', mit: {} },
  kueche: { rahmen: 'raum', en: 'kitchen interior with tiled floor', worte: /küche|kueche|kitchen/, mass: [5.4, 5, 2.7], look: ['tiled kitchen wall, cream paint', 'plain painted kitchen wall'], decke: SCHLICHT, pflicht: ['kochzeile'], inseln: ['esstisch'], mit: {} },
  backstube: { rahmen: 'raum', en: 'bakehouse interior with tiled floor', worte: /backstube|bakehouse|brotfabrik|bread factory( production)?( hall| floor)?/, gewerbe: /(bakery|bäckerei)(?=.*(\bovens?\b|dough|flour|\bracks?\b|industrial|\bbakers?\b|baking|ofen|öfen|teig|mehl))|(?<=(\bovens?\b|dough|flour|\bracks?\b|industrial|\bbakers?\b|baking|ofen|öfen|teig|mehl).*)(bakery|bäckerei)/, mass: [8, 7, 3.2], look: ['whitewashed brick wall', 'white painted plaster wall'], decke: KARG, pflicht: ['backofen', 'brotregal'], inseln: ['backtisch'], mit: {} },
  bar: { rahmen: 'raum', en: 'bar interior with wooden floor', gewerbe: /\bbar\b|kneipe|\bpub\b|café|cafe|coffee|restaurant|diner|bistro/, mass: [8, 7, 3], look: ['dark wood panelled wall', 'old brick wall with pictures'], pflicht: ['theke'], inseln: ['sitzgruppe', 'sitzgruppe', 'sitzgruppe'], mit: { gaeste: 5 } },
  laden: { rahmen: 'raum', en: 'store interior with tiled floor', gewerbe: /\bladen\b|geschäft\b|\bshops?\b(?![- ]?front)|\bstores?\b|supermarkt|supermarket|bakery|bäckerei/, mass: [7, 7, 3], look: ['plain painted shop wall'], decke: SCHLICHT, pflicht: ['theke', 'vorratsregal'], mit: { gaeste: 3 } },
  werkstatt: { rahmen: 'raum', en: 'workshop interior with concrete floor', worte: /werkstatt|workshop|garage|studio|atelier/, mass: [7.5, 6.5, 3.4], look: ['raw brick workshop wall', 'whitewashed workshop wall'], decke: KARG, pflicht: ['werkbank_innen'], inseln: ['werktisch'], mit: {} },
  buero: { rahmen: 'raum', en: 'office interior with wooden floor', worte: /büro|buero|office(?! (building|tower|block|park|district))|newsroom|classroom|klassenzimmer/, gewerbe: /schule|school/, mass: [8, 7, 2.8], look: ['white painted office wall'], decke: SCHLICHT, pflicht: ['arbeitsplatz'], mit: { gaeste: 3 } },
  labor: { rahmen: 'raum', en: 'lab interior with tiled floor', worte: /labor\b|laboratory|\blab\b/, gewerbe: /clinic|hospital|klinik|krankenhaus/, mass: [7, 6, 2.8], look: ['clean white tiled wall'], decke: 'white metal ceiling panels', pflicht: ['arbeitsplatz', 'geraeteschrank'], mit: { gaeste: 1 } },
  lager: { rahmen: 'raum', en: 'warehouse interior with concrete floor', worte: /lager(halle)?\b|warehouse(?! (district|fronts?))|storage|keller|basement|\bhalle\b/, mass: [14, 12, 5], look: ['raw concrete wall', 'corrugated metal wall'], decke: KARG, pflicht: ['lagerstapel'], inseln: ['palette', 'palette', 'palette'], mit: {} },
  fabrik: { rahmen: 'raum', en: 'factory hall interior with concrete floor', worte: /fabrik|factory|werkhalle|werkshalle|(production|machine|assembly) (hall|line|floor)/, mass: [14, 12, 5], look: ['raw concrete wall', 'whitewashed brick wall'], decke: KARG, pflicht: ['geraeteschrank', 'werkstattregal'], inseln: ['werktisch', 'palette', 'werktisch'], mit: {} },
  schlaf: { rahmen: 'raum', en: 'bedroom interior with wooden floor', worte: /schlafzimmer|bedroom/, gewerbe: /hotel/, mass: [4.8, 4.8, 2.7], look: ['muted wallpaper bedroom wall'], pflicht: ['schlafen'], mit: {} },
  wohnen: { rahmen: 'raum', en: 'living room interior with parquet', worte: /wohn|living ?room|apartment(?! (building|block|house|tower))|house interior|\bloft\b/, vage: /\bflat\b|zimmer|\broom\b/, mass: [6.4, 5.6, 2.8], look: ['warm white plaster room wall', 'dark green painted room wall'], pflicht: ['sofaecke'], mit: {} },
  raumstation: { rahmen: 'roehre', en: 'spacecraft corridor interior, smooth grey concrete-like deck', worte: /raumstation|space ?(station|ship)|spacecraft|raumschiff|submarine|u-boot|bunker/, breite: 3.4, hoehe: 2.7, wand: 'bordwand', look: ['white painted metal panels', 'light grey metal panels'], mit: { gaeste: 1 } }
}
/** Word in the intent → what it triggers: themes for the selection, stories (g) that are sure to appear, life (mit). */
const WORTE = [
  [/(?<!super)(markt|market)/, { themen: ['markt', 'obst'], g: ['obst'], mit: { passanten: 12 } }], [/obst|fruit|gemüse|vegetable|orange/, { themen: ['obst'], g: ['obst'] }], [/bäcker|baker|brot\b|bread/, { themen: ['baecker'], g: ['baecker'] }],
  [/café|cafe|coffee/, { themen: ['cafe'], g: ['cafe'] }], [/blume|flower/, { themen: ['blumen'], g: ['blumen'] }], [/fisch|\bfish/, { themen: ['fischer'], g: ['fischer'] }], [/handwerk|craft(s|sm)|carpenter|tischler|schreiner/, { themen: ['handwerker'], g: ['werkbank', 'schreinerei'] }],
  [/liefer|deliver|parcel|paket/, { themen: ['lieferung'], g: ['lieferung'] }], [/musik|music|busker/, { themen: ['musiker'], g: ['musiker'] }], [/kinder|child|\bkids/, { themen: ['kind'], g: ['kinder'] }], [/flohmarkt|\bflea|trödel|antique/, { themen: ['alt'], g: ['troedel'] }],
  [/baustelle|construction/, { themen: ['baustelle'], g: ['baustelle'] }], [/umzug|moving (day|house)/, { themen: ['umzug'], g: ['umzug'] }], [/müll|garbage|trash|\bdirty|dreckig|slum|\bpoor|\barm(es|e|er)?\b/, { themen: ['arm', 'stadt'], g: ['muell'] }],
  [/fahrrad|\bbike|bicycle|cycl/, { g: ['raeder'] }], [/\broller\b|scooter|vespa/, { g: ['rollerwerkstatt'] }], [/\breich|elegant|luxur|posh/, { themen: ['reich'] }], [/\balt|\bold\b|antik|vintage/, { themen: ['alt'] }],
  [/\bfest|festival|carnival|feier|party|celebration/, { themen: ['fest'], mit: { wimpel: 1, lichterkette: 1, passanten: 20 } }], [/wäsche|laundry|washing/, { mit: { waesche: 2 } }], [/fahne|\bflag|banner/, { fahnen: 1 }], [/wimpel|bunting/, { mit: { wimpel: 1 } }], [/lichterkette|string lights|fairy lights/, { mit: { lichterkette: 1 } }],
  [/taube|pigeon/, { mit: { tauben: 12 } }], [/möwe|seagull/, { mit: { moewen: 9 } }], [/\bv(o|ö|oe)gel(?!perspektive)|\bbirds?\b(?!['’]?s?[- ]eye)/, { mit: { voegel: 6 } }], [/katze|\bcats?\b/, { mit: { katze: 1 } }], [/hund\b|\bdogs?\b/, { mit: { hund: 1 } }], [/dampf|steam|\bfog|nebel|smoke|rauch/, { mit: { dampf: 2 } }], [/\blaub|leaves|herbst|autumn/, { mit: { laub: 2 } }], [/papier|paper|zeitung/, { mit: { papier: 2 } }],
  [/\bstalls?\b|marktst(a|ä)nd|obstst(a|ä)nd/, { inseln: ['marktstand'] }], [/verkehr|traffic|\bautos|\bcars\b|rush hour/, { mit: { verkehr: 6 } }], [/cyclists|radfahrer/, { mit: { radler: 1 } }], [/belebt|busy|crowd|menschenmenge|packed/, { mit: { passanten: 18, gaeste: 8 } }],
  [/verlassen|abandoned|derelict|\bruin/, { themen: ['verlassen'], g: ['verlassen'], leer: 1 }], [/menschenleer|deserted|\bempty\b|\bleer|lonely|einsam/, { leer: 1 }], [/minimal|sparse|\bkarg/, { dichte: 0.35 }], [/vollgestopft|cluttered|crammed|chaotic/, { dichte: 1 }]
]
const ZEITEN = [[/\bnacht|night/, 'nacht'], [/dämmerung|dusk|twilight|blue hour/, 'daemmerung'], [/sonnenuntergang|sunset|golden hour|evening|abend/, 'abend'], [/morgen|morning|dawn|sunrise/, 'morgen'], [/\bmittag|noon\b(?<!afternoon)|midday/, 'mittag'], [/nachmittag|afternoon/, 'nachmittag']]
const WINDE = [[/sturm|storm|\bgale/, 1.8], [/windig|windy|\bwind\b|\bgust|\bböe/, 1.2], [/windstill|\bcalm|no wind/, 0.15]]
/** Only appear if the intent speaks of them. */
const NUR_MIT_THEMA = ['verlassen', 'baustelle', 'fischer', 'umzug', 'musiker', 'troedel', 'muell', 'kinder', 'rollerwerkstatt', 'automat']
const FREI_STEHEND = ['strassenbaum', 'baumbank', 'esstisch', 'marktstand', 'sitzgruppe', 'werktisch', 'palette', 'containerinsel', 'backtisch']
/** Life known to "mit" and "ohne", with usual strength. */
export const LEBEN = { passanten: 8, gaeste: 4, verkehr: 6, radler: 1, tauben: 9, moewen: 8, voegel: 6, katze: 1, hund: 1, waesche: 1, kabel: 1, wimpel: 1, lichterkette: 1, tuecher: 1, laub: 1, papier: 1, dampf: 1 }
/** How much moves, per pace of the film. Target measured on real film: moving area treibend 32 %, erzaehlend 18 %, ruhig 9 %. */
const KRAFT = { treibend: 1.6, erzaehlend: 1, ruhig: 0.6 }

const innen = (n) => ['raum', 'roehre'].includes(ORTE[n].rahmen)
const TRENNT = /[,;.]|\b(with|and|in|on|at|of|behind|near|next to|beside|from|under|by|for|after|before|mit|und|im|am|an|auf|hinter|neben|vor|vo[nm]|bei|zu[rm]?|eine[rsmn]?|de[rsmn]|nach)\b/g
const DRINNEN = /\b(interior|inside|indoors?|innenraum|drinnen)\b|(outside|through) the windows?|(vor dem|durchs?|durch das) fenster/
/** What stands in a shop or bar: behind it and in front of it you are inside. */
const TRESEN = /\b(counter|till|checkout|register|machine|oven|stove|shel(f|ves)|kasse)\b|tresen|theke|regal/
const NASS = /\b(regen|regnet|schnee|schneit|rain(y|ing)?|snow(y|ing)?|wet|nass\w*)\b/ // there is weather only outside
/** "in front of the bakery" is the street, "behind the restaurant" the yard, "behind the shop counter" and "behind the bar" stay inside. */
function draussen(s, { wort, bei, bis }) {
  const m = /(outside|in front of|across from|vor|gegenüber|behind|hinter)( [^\s,.;]+){0,3} $/.exec(s.slice(0, bei)); if (!m) return null
  if (TRESEN.test(m[0] + s.slice(bei, bis) + /^\S*( [^\s,.;]+)?/.exec(s.slice(bis))[0]) || (wort === 'bar' && !(NASS.test(s) && !/behind|hinter/.test(m[1])) && !/^(outside|across|gegen)| (an?|einer) $/.test(m[0]))) return null
  return /behind|hinter/.test(m[1]) ? 'hof' : 'strasse'
}
/** Which place is meant: {ort, geraten: null or the word that decided it}. Place word before trade word ("bakery back yard" is a yard), then the first word group, in it the last word ("workshop yard"). */
function findeOrt(s) {
  const drin = DRINNEN.test(s), treffer = Object.entries(ORTE).flatMap(([n, o]) => ['worte', 'gewerbe', 'vage'].flatMap((art, i) => {
    const m = o[art]?.exec(s); if (!m) return []
    const rang = i ? i + 2 : { markt: 1, strasse: 2, feld: 2 }[n] ?? 0 // "Markt", "Straße", "Feld" say less than "Gasse" or "Hof"
    return [{ ort: n, wort: m[0], bei: m.index, bis: m.index + m[0].length, rang: drin && (rang === 1 || rang === 2) ? 3.5 : rang, gruppe: s.slice(0, m.index).match(TRENNT)?.length ?? 0 }]
  })).sort((a, b) => a.rang - b.rang || a.gruppe - b.gruppe || b.bis - a.bis)
  const t = treffer[0]; if (!t) return { ort: null, geraten: null }
  const ort = (t.rang === 3 && !drin && draussen(s, t)) || t.ort
  return { ort, geraten: t.rang >= 3 || treffer.some((x) => x.rang < 3 && innen(x.ort) !== innen(ort)) ? t.wort : null }
}

/** One line of intent (German or English) → {ort, geraten, themen, geschichten, inseln, mit, zeit, wind, dichte, leer}. */
export function versteh(text, vorgabe) {
  const s = ' ' + text.toLowerCase() + ' ', { ort, geraten } = vorgabe ? { ort: vorgabe, geraten: null } : findeOrt(s)
  const O = ORTE[ort], aus = { ort, geraten, themen: [...(O?.themen ?? [])], geschichten: [], inseln: [], mit: { ...O?.mit }, dichte: 0.75, fahnen: 0, leer: false }
  for (const [w, e] of WORTE) if (w.test(s)) {
    aus.themen.push(...(e.themen ?? [])); aus.geschichten.push(...(e.g ?? [])); aus.inseln.push(...(e.inseln ?? [])); aus.fahnen += e.fahnen ?? 0
    for (const [k, x] of Object.entries(e.mit ?? {})) aus.mit[k] = Math.max(aus.mit[k] ?? 0, x)
    if (e.leer) aus.leer = true
    if (e.dichte) aus.dichte = e.dichte
  }
  if (aus.leer) { for (const k of ['passanten', 'gaeste', 'verkehr', 'radler', 'wimpel']) aus.mit[k] = 0; aus.dichte = Math.min(aus.dichte, 0.5) }
  aus.zeit = ZEITEN.find(([w]) => w.test(s))?.[1]; aus.wind = WINDE.find(([w]) => w.test(s))?.[1]
  aus.kahl = /winter|schnee|snow|\bbare trees|kahl/.test(s)
  if (aus.zeit === 'nacht') aus.mit.tauben = 0
  return aus
}

/** Stories for the walls: the requested ones first, then weighted by themes, none twice as long as others are left. */
function auswahl(ort, v, ohne, r) {
  const da = Object.entries(GESCHICHTEN).filter(([n, [orte]]) => !FREI_STEHEND.includes(n) && orte.split(' ').includes(ort) && !ohne.has(n))
  const passt = (themen) => themen.split(' ').filter((t) => t && v.themen.includes(t)).length
  const lostopf = () => da.filter(([n, [, t]]) => !NUR_MIT_THEMA.includes(n) || passt(t)).map(([n, [, t]]) => [r() ** (1 / (1 + 4 * passt(t))), n]).sort((a, b) => b[0] - a[0]).map((x) => x[1])
  const pflicht = [...new Set([...v.bestellt, ...[...(ORTE[ort].pflicht ?? []), ...v.geschichten].filter((n) => da.some(([m]) => m === n))])]
  let stapel = [...pflicht, ...lostopf().filter((n) => !pflicht.includes(n))]
  return () => { if (!stapel.length) stapel = lostopf(); return stapel.shift() }
}

// ---------- Paths of the main things ----------
/** All positions of the main things as segments [[x, z], ...]. Set pieces, swarms with a space and attached things do not count. */
export function wege(listen) {
  const aus = []
  for (const roh of listen) for (const o of Object.values(ding(roh) ? entfalte({ objekte: roh }, []).objekte : {})) {
    if (!ding(o) || o.an !== undefined || o.kulisse !== undefined) continue
    const p = (Array.isArray(o.weg) ? o.weg : []).flatMap((w) => [...(Array.isArray(w?.ueber) ? w.ueber : []), w?.ort]).filter(punkt)
    if (!p.length && punkt(o.ort)) p.push(o.ort)
    if (p.length) aus.push(p.map(([x, , z]) => [x, z]))
  }
  return aus
}
/** Middle such that the main vehicles drive in a lane on the right instead of on the median. abstaende: of the lanes from the middle. null: none drives. */
function spurMitte(fahrer, L, abstaende) {
  const f = fahrer.filter((s) => Math.abs(s.at(-1)[L] - s[0][L]) > 2).map((s) => ({ q: s.reduce((a, p) => a + p[1 - L], 0) / s.length, r: s.at(-1)[L] < s[0][L] === (L === 1) ? 1 : -1 }))
  const fehl = (m) => f.reduce((a, x) => a + Math.min(...abstaende.map((d) => Math.abs(x.q - m - x.r * d))), 0)
  return f.length && abstaende.length ? f.flatMap((x) => abstaende.map((d) => x.q - x.r * d)).sort((a, b) => fehl(a) - fehl(b))[0] : null
}
/** Axis, middle, width, length and side branches of a corridor that holds all paths. l runs lengthwise, q across. fahrer: paths of the main vehicles, spuren: width → distances of the lanes from the middle, wand: houses at the edge. */
function korridor(strecken, f, breite, laenge, { rand = 1.5, fahrer = [], spuren = () => [], wand = true } = {}) {
  const alle = strecken.flat(), spanne = (k) => alle.length ? Math.max(...alle.map((p) => p[k])) - Math.min(...alle.map((p) => p[k])) : 0
  const laengs = [0, 0]; for (const s of strecken) s.slice(1).forEach((p, i) => { for (const k of [0, 1]) laengs[k] += Math.abs(p[k] - s[i][k]) })
  const achse = f.achse ?? (laengs[0] > 1.3 * laengs[1] || (!laengs[0] && !laengs[1] && spanne(0) > Math.max(breite, 1.5 * spanne(1))) ? 'x' : 'z'), L = achse === 'z' ? 1 : 0, Q = 1 - L
  const innen = [], quer = []
  for (const s of strecken) {
    if (s.length === 1) innen.push(s[0])
    s.slice(1).forEach((b, i) => { const a = s[i], dq = Math.abs(b[Q] - a[Q]); if (dq > Math.abs(b[L] - a[L]) && dq > 1.5) quer.push([a, b]); else innen.push(a, b) })
  }
  const qs = [...innen.map((p) => p[Q]), ...fahrer.flat().filter(() => wand).flatMap((p) => [p[Q] - 1.1, p[Q] + 1.1])], ls = innen.map((p) => p[L]), min = qs.length ? Math.min(...qs) : 0, max = qs.length ? Math.max(...qs) : 0
  const B = f.breite ?? klemm(max - min + rand, breite, 2.2 * breite), bahn = spurMitte(fahrer, L, spuren(B)), m = f.mitte ?? (bahn !== null && (!wand || Math.max(max - bahn, bahn - min) < B / 2 - 0.4) ? bahn : (min + max) / 2)
  const a = ls.length ? Math.min(...ls) : 0, e = ls.length ? Math.max(...ls) : 0, lang = f.laenge ?? Math.max(laenge, e - a + 12), von = (a + e - lang) / 2, bis = von + lang
  const abzweige = [] // whoever wants to go across through a wall gets a side lane there
  for (const [p, n] of quer) for (const s of [-1, 1]) {
    const w = m + s * B / 2, u = (w - p[Q]) / (n[Q] - p[Q]); if (!(u >= 0 && u <= 1)) continue
    const l = p[L] + (n[L] - p[L]) * u; if (!abzweige.some((x) => x.s === s && Math.abs(x.l - l) < 3)) abzweige.push({ s, l, tief: Math.max(6, Math.max(s * p[Q], s * n[Q]) - s * w + 3) })
  }
  return { achse, L, B, m, von, bis, abzweige, welt: (l, y, q) => (L ? [rund(q), y, rund(l)] : [rund(l), y, rund(q)]) }
}
const SPUR = 3.6 // width of one lane on the motorway
/** Heading of a wall that faces inwards: 'q-' is at small q, 'l+' at the end. */
const BLICK = { z: { 'q-': 90, 'q+': -90, 'l-': 0, 'l+': 180 }, x: { 'q-': 0, 'q+': 180, 'l-': 90, 'l+': -90 } }

// ---------- Frame ----------
const RAHMEN = {
  schlucht({ O, K, v, f, holen, r, setze }) {
    const { B, m, von, bis, abzweige, welt, achse } = K, T = B > 9 ? 2.4 : 1.7, faehrt = v.mit.verkehr && O.gehweg
    if (v.inseln.length) inseln({ O, K, v, r, setze, breit: B - 3, wand: true }) // in front of the houses: what is placed first keeps the spot
    for (const s of [-1, 1]) {
      const seite = s < 0 ? 'q-' : 'q+', name = s < 0 ? 'l' : 'r'
      let l = von, n = 0
      for (const [zu, auf] of [...abzweige.filter((a) => a.s === s).map((a) => [a.l - 1.7, a.l + 1.7]).sort((a, b) => a[0] - b[0]), [bis, bis]]) {
        while (zu - l > 1.5) {
          let b = r(...O.haus); if (zu - l - b < 3) b = zu - l
          const versatz = r() < 0.35 ? r(0.05, 0.35) : 0, viele = Math.max(r() < 0.4 - 0.25 * v.dichte ? 0 : 1, Math.round(b / 4.2 * v.dichte)), geschichten = Array.from({ length: viele }, holen).filter(Boolean)
          setze('haus_' + name + ++n, { kulisse: 'fassade', ort: welt(l + b / 2, 0, m + s * (B / 2 + versatz)), blick: BLICK[achse][seite], mass: [rund(b), rund(f.hoehe ?? r(...O.hoehe)), T], look: v.haus(), dichte: v.dichte, geschichten, ...(v.fahnen && n % 2 ? { dazu: ['fahne'] } : {}) })
          l += b
        }
        l = auf
      }
      if (O.gehweg) stuecke(von, bis, 40).forEach(([a, b], i) => setze('gehweg_' + name + (i + 1), { kulisse: 'gehweg', ort: welt((a + b) / 2, 0, m + s * (B / 2 - O.gehweg / 2 - 0.1)), blick: BLICK[achse][seite], mass: [rund(b - a), 3, O.gehweg], dichte: rund(0.8 * v.dichte) }))
      if (O.gehweg) for (let l = von + r(2, 6), n = 1; l < bis - 2; l += r(8, 13), n++) if (K.frei(...(K.L ? [m + s * (B / 2 - O.gehweg + 0.5), l] : [l, m + s * (B / 2 - O.gehweg + 0.5)])) > 1) setze('baum_' + name + n, { kulisse: 'insel', ort: welt(l, 0, m + s * (B / 2 - O.gehweg + 0.5)), mass: [2, 3, 2], dichte: v.dichte, geschichten: ['strassenbaum'] })
    }
    for (const [i, a] of abzweige.entries()) for (const [k, seite, d] of [['a', 'l-', -1.7], ['b', 'l+', 1.7]]) // two walls into the side lane
      setze('seite' + (i + 1) + k, { kulisse: 'fassade', ort: welt(a.l + d, 0, m + a.s * (B / 2 + 0.16 + a.tief / 2)), blick: BLICK[achse][seite], mass: [rund(a.tief), rund(f.hoehe ?? r(...O.hoehe)), 1], look: v.haus(), dichte: rund(0.6 * v.dichte), geschichten: [] })
    for (const [k, l, s] of [['a', von, -1], ['b', bis, 1]]) { // cross street at both ends, houses behind it
      const rand = [m - B / 2 - 7, m + B / 2 + 7], raus = [...K.auslauf(l + s * 6.5), ...(faehrt ? [-1, 1].map((x) => m + x * (B / 2 - O.gehweg - 1.9)) : [])].filter((q) => q > rand[0] + 2 && q < rand[1] - 2), muendung = raus.length ? [Math.min(...raus) - 2.3, Math.max(...raus) + 2.3] : null
      const felder = (muendung ? [[rand[0], muendung[0]], [muendung[1], rand[1]]] : [rand]).filter(([a, e]) => e - a > 1.5).flatMap(([a, e]) => { const n = Math.max(1, Math.round((e - a) / 11)); return Array.from({ length: n }, (_, i) => [a + (e - a) * (i + 0.5) / n, (e - a) / n]) })
      if (muendung) for (const [j, seite] of ['q-', 'q+'].entries()) setze('muendung_' + k + (j + 1), { kulisse: 'fassade', ort: welt(l + s * 17, 0, muendung[j]), blick: BLICK[achse][seite], mass: [20, rund(r(...O.hoehe)), 0.6], look: v.haus(), dichte: rund(0.6 * v.dichte), geschichten: [] }) // someone drives out here: the street goes on
      for (const [i, [q, b]] of felder.entries()) setze('ende_' + k + (i + 1), { kulisse: 'fassade', ort: welt(l + s * 6.5, 0, q), blick: BLICK[achse][s < 0 ? 'l-' : 'l+'], mass: [rund(b), rund(r(...O.hoehe) * 1.15), 1.4], look: v.haus(), dichte: v.dichte, geschichten: [holen()].filter(Boolean) })
      if (!v.leer && !muendung) { const l1 = l + s * 3.4, q0 = m - B / 2 - 24, q1 = m + B / 2 + 24, hin = r() < 0.5; setze('querverkehr_' + k, { form: r.eins(['vehicle.van', 'vehicle.sedan', 'vehicle.pickup']), ort: welt(l1, 0, m), schwarm: { art: 'verkehr', anzahl: 2, tempo: rund(r(5, 8)), linie: [welt(l1, 0, hin ? q0 : q1), welt(l1, 0, hin ? q1 : q0)] }, tags: [{ text: 'cars crossing at the end of the street' }] }) }
    }
    const quer = ['waesche', 'kabel', 'wimpel', 'lichterkette', 'tuecher'].filter((n) => v.mit[n])
    if (quer.length && B <= 11) stuecke(von + 1, bis - 1, 40).forEach(([a, b], i) => setze('quer' + (i || ''), { kulisse: 'quer', ort: welt((a + b) / 2, 0, m), blick: achse === 'z' ? 0 : 90, mass: [rund(B), rund(0.85 * O.hoehe[0]), rund(b - a)], dichte: rund(klemm(v.dichte * v.kraft * (v.mit.waesche > 1 ? 1.3 : 0.9), 0, 1)), geschichten: quer }))
    inseln({ O, K, v, r, setze, breit: B - 3 })
    if (faehrt) for (const s of [-1, 1]) spur({ K: { ...K, von: von - 13, bis: bis + 13 }, v, r, setze }, s, m + s * (B / 2 - O.gehweg - 1.9), 8, 'verkehr_', undefined, Math.round(v.mit.verkehr * v.kraft * 0.7))
    if (v.mit.radler) spur({ K, v, r, setze }, 1, m + 0.15 * B, 4.5, 'radler_', 'vehicle.bicycle', 2)
  },
  raum({ O, K, v, f, holen, r, setze }) {
    const { m, B, von, bis, welt, achse } = K, H = f.hoehe ?? O.mass[2], lm = (von + bis) / 2, look = v.haus()
    // The wall in the camera's view first: it gets what explains the room
    const hin = { 'l-': [0, -1], 'l+': [0, 1], 'q-': [-1, 0], 'q+': [1, 0] }, [bx, bz] = K.blick, [bq, bl] = K.L ? [bx, bz] : [bz, bx], sicht = (s) => hin[s][0] * bq + hin[s][1] * bl
    const waende = [['a', 'l-', von, m, B], ['b', 'q-', lm, m - B / 2, bis - von], ['c', 'q+', lm, m + B / 2, bis - von], ['d', 'l+', bis, m, B]].sort((x, y) => sicht(y[1]) - sicht(x[1]))
    for (const [i, [k, seite, l, q, b]] of waende.entries()) {
      const eck = seite[0] === waende[0][1][0] ? [] : ['luecke'], n = Math.max(1, Math.round((b - 2.4 * eck.length) / 3.4 * (0.5 + 0.6 * v.dichte))), g = Array.from({ length: n }, holen).filter(Boolean)
      setze('wand_' + k, { kulisse: 'raumwand', ort: welt(l, 0, q), blick: BLICK[achse][seite], mass: [rund(b), H, 2], look, dichte: v.dichte, geschichten: [...eck, ...g, ...eck], dazu: i === 3 ? ['zimmertuer'] : O.decke === KARG ? (i ? ['kasten', 'leitung'] : ['uhr', 'kasten']) : i === 0 ? ['bild', 'haken'] : ['zimmerfenster', 'bild'] })
    }
    setze('decke', { kulisse: 'decke', ort: welt(lm, 0, m), mass: K.L ? [rund(B), H, rund(bis - von)] : [rund(bis - von), H, rund(B)], look: O.decke ?? 'white plaster ceiling', dichte: v.dichte })
    inseln({ O, K, v, r, setze, breit: B - 2.4 })
  },
  roehre({ O, K, v, f, holen, r, setze }) {
    const { m, B, von, bis, welt, achse } = K, H = f.hoehe ?? O.hoehe
    for (const s of [-1, 1]) for (let l = von, n = 1; l < bis - 1; n++) { let b = r(4, 6.5); if (bis - l - b < 3) b = bis - l; setze('wand_' + (s < 0 ? 'l' : 'r') + n, { kulisse: O.wand, ort: welt(l + b / 2, 0, m + s * B / 2), blick: BLICK[achse][s < 0 ? 'q-' : 'q+'], mass: [rund(b), H, 1], look: v.haus(), dichte: v.dichte, geschichten: [holen(), b > 5 ? holen() : null].filter(Boolean) }); l += b }
    setze('decke', { kulisse: 'decke', ort: welt((von + bis) / 2, 0, m), mass: K.L ? [rund(B), H, rund(bis - von)] : [rund(bis - von), H, rund(B)], look: 'white painted metal ceiling panels', dichte: v.dichte })
    for (const [k, l, seite] of [['a', von, 'l-'], ['b', bis, 'l+']]) setze('ende_' + k, { kulisse: O.wand, ort: welt(l, 0, m), blick: BLICK[achse][seite], mass: [rund(B), H, 1], look: v.haus(), dichte: v.dichte, geschichten: [], dazu: ['zimmertuer'] })
  },
  bahn({ O, K, v, r, setze }) {
    const { m, welt, achse } = K, n = O.spuren, b = SPUR, a = Math.min(K.von, -120), e = Math.max(K.bis, 120), felder = stuecke(a, e, 60).map(([x, y]) => [(x + y) / 2, rund(y - x)])
    for (let i = 0; i < n; i++) { const s = i < n / 2 ? -1 : 1; spur({ K: { ...K, von: a, bis: e }, v, r, setze }, s, m + (i - (n - 1) / 2) * b + s * 0.8, r(20, 27) + (i === 0 || i === n - 1 ? -5 : 4), 'spur' + (i + 1) + '_', undefined, Math.round(v.mit.verkehr / 2)) }
    const planke = { name: 'leitplanke', text: 'steel guard rail', formen: [['quader', 0, 0.62, 0, 2, 0.3, 0.06], ['zylinder', 0, 0, 0, 0.1, 0.62, 0.1]] }, mast = { name: 'mast', text: 'tall motorway street lamp', formen: [['zylinder', 0, 0, 0, 0.16, 9, 0.16], ['quader', 0, 9, 0.9, 0.12, 0.1, 1.9], ['quader', 0, 8.92, 1.7, 0.3, 0.1, 0.6]] }
    for (const [k, q] of [['m', m], ['l', m - n / 2 * b - 2.2], ['r', m + n / 2 * b + 2.2]]) for (const [i, [l, lang]] of felder.entries()) setze('planke_' + k + (i + 1), { kulisse: 'eigen', ort: welt(l, 0, q), blick: BLICK[achse][k === 'r' ? 'q+' : 'q-'], mass: [lang, 10, 1], look: 'steel guard rail', dichte: 1, teile: [{ teil: planke, regel: 'reihe', abstand: 2 }, ...(k === 'm' ? [] : [{ teil: mast, regel: 'reihe', abstand: 32 }])] })
    const strich = (name, lang) => ({ name, text: 'white lane marking', formen: [['quader', 0, 0, 0, lang, 0.012, 0.15]] })
    for (let i = 0; i <= n; i++) { const s = i < n / 2 ? -1 : 1, aussen = i === 0 || i === n; if (i === n / 2) continue; for (const [j, [l, lang]] of felder.entries()) setze('strich' + (i + 1) + '_' + (j + 1), { kulisse: 'eigen', ort: welt(l, 0, m + (i - n / 2) * b + s * 0.8), blick: BLICK[achse]['q-'], mass: [lang, 1, 0.4], look: 'white painted lines', dichte: 1, teile: [{ teil: aussen ? strich('randstrich', 5.9) : strich('leitstrich', 5), regel: 'reihe', abstand: aussen ? 6 : 12 }] }) }
    for (const [k, s] of [['l', -1], ['r', 1]]) for (const [i, [l, lang]] of felder.entries()) setze('rand_' + k + (i + 1), { kulisse: 'natur', ort: welt(l, 0, m + s * (n / 2 * b + 9)), blick: BLICK[achse][s < 0 ? 'q-' : 'q+'], mass: [lang, 7, 10], look: 'roadside bushes and grass', dichte: 0.5, teile: [{ teil: 'baum', regel: 'streu', anzahl: 9 }, { teil: 'busch', regel: 'streu', anzahl: 22 }], ohne: ['stamm', 'wurzel', 'pilz', 'fels'] })
  },
  feld({ O, K, v, r, setze }) {
    const { m, von, bis, welt, L } = K, l0 = (von + bis) / 2
    for (const [i, [dl, dq, b, t]] of [[0, 0, 22, 18], [-16, 0, 26, 14], [0, -16, 14, 22], [0, 16, 14, 22], [16, 0, 26, 14]].entries()) setze('boden_' + (i + 1), { kulisse: 'natur', ort: welt(l0 + dl, 0, m + dq), mass: L ? [b, 8, t] : [t, 8, b], look: O.look, dichte: rund(v.dichte * (i ? 0.8 : 1)), teile: (i && O.aussen || O.baeume).map(([teil, je10]) => ({ teil: v.kahl && teil === 'baum' ? 'kahlbaum' : teil, regel: 'streu', anzahl: Math.max(1, Math.round(je10 * b * t / 10 * (0.4 + 0.8 * v.dichte))) })), dazu: [...O.boden, ...(v.mit.laub ? ['laub'] : [])], ohne: ['wurzel', 'pilz', 'stamm', ...(O.aussen ? [] : ['fels'])] })
    inseln({ O, K, v, r, setze, breit: 8 })
  }
}
/** Place line for the image. rohfarbe.js takes the first material in the text as the ground: so the ground comes first, otherwise "dry leaves" turns cobblestones into a meadow. */
function ortsText(text, O) {
  const boden = O.rahmen === 'raum' ? null : text.match(/cobble\w*|asphalt|paving\w*|concrete|gravel|\bsand\b|\bdirt\b|\bgrass\b|parquet|tiles/i)
  return !boden ? O.en + '. ' + text : /lea(f|ves)|tree|plant|ivy|flower|bush|wood|brick|stone|plaster/i.test(text.slice(0, boden.index)) ? boden[0] + ' ground. ' + text : text
}
/** Whoever lets it be filled does not have to name image size and style. */
const BILD = GROESSE, STIL = '35mm film footage, natural skin and fabric'
const stuecke = (von, bis, max) => { const n = Math.ceil((bis - von) / max); return Array.from({ length: n }, (_, i) => [von + (bis - von) * i / n, von + (bis - von) * (i + 1) / n]) }
/** Vehicles on one lane, right-hand traffic. s: side. */
function spur({ K, v, r, setze }, s, q, tempo, name, form, anzahl = Math.round(v.mit.verkehr * v.kraft / 2)) {
  const { von, bis, welt, L } = K, a = von - 12, e = bis + 12, zurueck = L ? s > 0 : s < 0, n = klemm(anzahl, 1, Math.max(1, Math.floor((e - a) / (10 + 0.4 * tempo))))
  if (K.fahrend.some((x) => Math.abs(x - q) < 1.6)) return // a main thing drives there
  setze(name + (s < 0 ? 'l' : 'r'), { form: form ?? r.eins(['vehicle.sedan', 'vehicle.suv', 'vehicle.van', 'vehicle.sedan']), ort: welt((a + e) / 2, 0, q), schwarm: { art: 'verkehr', anzahl: n, tempo: rund(tempo), linie: [welt(zurueck ? e : a, 0, q), welt(zurueck ? a : e, 0, q)] }, tags: [{ text: form ? 'cyclists riding past' : 'moving traffic' }] })
}
/** Picks the best spot [l, q] out of 40 random draws. */
function stelle(K, r, breit, guete) {
  let best = null
  for (let k = 0; k < 40; k++) { const l = r(K.von + 2, K.bis - 2), q = K.m + r(-breit / 2, breit / 2), g = guete(l, q, K.frei(...(K.L ? [q, l] : [l, q]))); if (!best || g > best[0]) best = [g, l, q] }
  return best
}
/** Free-standing groups where no path runs. wand: in narrow streets, requested things go against the house wall, facing the street. */
function inseln({ O, K, v, r, setze, breit, wand = false }) {
  const mitte = (K.von + K.bis) / 2, eigene = (O.inseln ?? []).filter((g) => !v.ohne.has(g)), bestellt = v.inseln.filter((g) => !eigene.includes(g)), liste = [...eigene.slice(0, Math.max(1, Math.round(eigene.length * (0.4 + 0.8 * v.dichte)))), ...bestellt]
  for (const [i, g] of liste.entries()) {
    if ((O.rahmen === 'schlucht' && i >= liste.length - bestellt.length) !== wand) continue
    const [gut, l, q] = stelle(K, r, wand ? K.B : breit, (x, y, frei) => Math.min(frei - 1.4, ...v.da.map(([a, b]) => Math.hypot(a - x, b - y) - 3.2), 1.5) - 0.02 * Math.abs(x - mitte) - (wand ? 3 * Math.abs(Math.abs(y - K.m) - K.B / 2 + 0.9) : 0))
    if (gut < -0.6) continue
    v.da.push([l, q]); setze('insel_' + (i + 1), { kulisse: 'insel', ort: K.welt(l, 0, q), blick: wand ? BLICK[K.achse][q < K.m ? 'q-' : 'q+'] : Math.round(r(-35, 35)), mass: [4, 2.8, wand ? 2.4 : 3.4], dichte: v.dichte, geschichten: [g] })
  }
}
/** Moving things that apply everywhere: people, animals, drifting things, steam. */
function beleben({ O, K, v, r, setze, aus }) {
  const { m, B, von, bis, welt, L } = K, lang = bis - von, mitte = (von + bis) / 2, innen = ['raum', 'roehre'].includes(O.rahmen), da = (n) => v.mit[n] > 0, raum = (b, h, l) => (L ? [rund(b), h, rund(l)] : [rund(l), h, rund(b)])
  if (da('passanten') && !innen) { // two streams at the edges, the middle belongs to the action
    // amount per 20 m of street
    const strom = Math.min(lang - 2, 34), n = v.mit.passanten * v.kraft * (0.5 + 0.7 * v.dichte) * strom / 20, b = klemm(B / 2 - 1.6, 1.3, 3), rand = O.gehweg ? B / 2 - O.gehweg / 2 : B / 2 - 0.7 - b / 2
    for (const [k, s, form, text] of [['l', -1, 'person.woman', 'passers-by in everyday clothes'], ['r', 1, 'person.man', 'passers-by with shopping bags']]) setze('leute_' + k, { form, ort: welt(mitte, 0, m + s * rand), schwarm: { art: 'passanten', anzahl: klemm(Math.round(n / 2), 1, 14), raum: raum(b, 0, strom) }, tags: [{ text }] })
  }
  if (da('gaeste') && innen) setze('gaeste', { form: 'person.woman', ort: welt(mitte, 0, m), schwarm: { art: 'passanten', anzahl: klemm(Math.round(v.mit.gaeste), 1, 6), raum: raum(Math.max(2, B - 2.4), 0, Math.max(2, lang - 2.4)) }, tags: [{ text: 'other people in the background' }] })
  if (!innen) for (const [n, form, text] of [['tauben', 'bird', 'grey pigeons taking off'], ['katze', 'cat', 'a street cat'], ['hund', 'dog', 'a stray dog']]) if (da(n)) { // close enough to the path that they get startled
    const [, l, q] = stelle(K, r, 0.7 * B, (x, y, frei) => -Math.abs(frei - 1.4) - 0.03 * Math.abs(x - mitte))
    setze(n, { form: 'animal.' + form, ort: welt(l, 0, q), scheu: n === 'tauben' ? 2.6 : 3, ...(n === 'tauben' ? { schwarm: { art: 'gruppe', anzahl: Math.min(16, v.mit.tauben), raum: [2.2, 0, 2] } } : {}), tags: [{ text }] })
  }
  for (const [n, text] of [['moewen', 'seagulls circling'], ['voegel', 'birds in the sky']]) if (da(n) && !innen) setze(n, { form: 'animal.bird', ort: welt(mitte - 10, 9, m + 2), schwarm: { art: 'kreisen', anzahl: v.mit[n], raum: [14, 3, 14] }, tags: [{ text }] })
  // Leaves and paper: small and many or none at all (kleinzeug in formen.js), direction and gusts from the wind of the laundry
  for (const [n, je, viel, hoch, text] of [['laub', 0.9, 120, 1.1, 'small dry brown leaves blown along the ground'], ['papier', 0.2, 24, 0.8, 'small scraps of paper blown along the ground']]) if (da(n) && !innen) { const b = B - 0.4, l = Math.min(lang, 18); setze(n, { form: n === 'laub' ? 'ding.blatt_braun' : 'ding.papier_flug', ort: welt(mitte, 0, m), schwarm: { art: 'treiben', anzahl: klemm(Math.round(je * b * l * Math.min(2, v.mit[n]) ** 0.5), 1, viel), raum: raum(b, hoch, l) }, tags: [{ text }] }) }
  if (da('dampf')) aus.dampf = Array.from({ length: Math.min(3, v.mit.dampf) }, (_, i) => ({ ort: welt(mitte + r(-0.3, 0.3) * lang, innen ? 1.05 : 0.05, m + (i % 2 ? 1 : -1) * (B / 2 - (innen ? 0.6 : 1.1))), menge: rund(innen ? 0.4 : r(0.6, 1.1)), breite: innen ? 0.15 : 0.5 }))
}

// ---------- Input ----------
/** Checks "fuellung": text or {text, ...}. Returns the settings or null. */
export function pruefeFuellung(roh, fehler, wo = 'fuellung') {
  const f = typeof roh === 'string' ? { text: roh } : roh, n = fehler.length
  if (!ding(f)) { fehler.push(wo + ': one line of intent or {"text": "...", ...}'); return null }
  for (const k of Object.keys(f)) if (!FUELLFELDER.includes(k)) fehler.push(`${wo}.${k}: unknown (allowed: ${FUELLFELDER.join(', ')})`)
  if (typeof f.text !== 'string' || !f.text.trim() || f.text.length > 600) fehler.push(wo + '.text: one line of intent, at most 600 characters')
  if (f.ort !== undefined && !Object.hasOwn(ORTE, f.ort)) fehler.push(wo + '.ort: ' + Object.keys(ORTE).join(' | '))
  if (f.achse !== undefined && !['x', 'z'].includes(f.achse)) fehler.push(wo + '.achse: x | z')
  for (const [k, a, b] of [['dichte', 0, 1], ['breite', 2, 60], ['laenge', 4, 200], ['hoehe', 2, 30], ['mitte', -500, 500], ['seed', 0, 1e9]]) if (f[k] !== undefined && !(zahl(f[k]) && f[k] >= a && f[k] <= b)) fehler.push(`${wo}.${k}: number ${a} to ${b}`)
  if (f.mit !== undefined && !(Array.isArray(f.mit) && f.mit.every((x) => Object.hasOwn(LEBEN, x) || Object.hasOwn(GESCHICHTEN, x)))) fehler.push(wo + '.mit: list of ' + [...Object.keys(LEBEN), ...Object.keys(GESCHICHTEN)].join(', '))
  if (f.ohne !== undefined && !(Array.isArray(f.ohne) && f.ohne.every((x) => typeof x === 'string'))) fehler.push(wo + '.ohne: list of names')
  if (fehler.length === n && !versteh(f.text, f.ort).ort) fehler.push(wo + ': no place recognised, add "ort": ' + Object.keys(ORTE).join(' | '))
  return fehler.length === n ? f : null
}

/** Fills a world. haupt: lists of objects whose paths stay clear. Own objects and fields win; naming one field of a filled object changes only that. */
export function fuelle(welt, f, { haupt = [welt.objekte], rhythmus = 'erzaehlend' } = {}) {
  const v = versteh(f.text, f.ort), O = ORTE[v.ort], ohne = new Set(f.ohne ?? []), seed = f.seed ?? welt.seed ?? 1, r = wuerfel(seed, 'fuellung', v.ort)
  v.kraft = KRAFT[rhythmus] ?? 1; if (f.dichte !== undefined) v.dichte = f.dichte
  Object.assign(v, { ohne, bestellt: [], da: [] })
  const drin = innen(v.ort), menschen = (x) => ['passanten', 'gaeste'].includes(x) ? (drin ? 'gaeste' : 'passanten') : x // both words mean strangers
  for (const x of (f.mit ?? []).map(menschen)) if (Object.hasOwn(LEBEN, x)) v.mit[x] = Math.max(v.mit[x] ?? 0, LEBEN[x]); else if (FREI_STEHEND.includes(x) || O.rahmen === 'feld') v.inseln.push(x); else v.bestellt.push(x)
  for (const x of [...ohne].map(menschen)) if (x in v.mit) v.mit[x] = 0
  let looks = []; v.haus = () => { if (!looks.length) looks = r.misch([O.look].flat()); return looks.shift() }
  const strecken = wege(haupt), fahrzeuge = haupt.flatMap((l) => Object.values(ding(l) ? l : {})).filter((o) => /^(vehicle\.|ding\.auto_)/.test(o?.form)), fahrer = fahrzeuge.flatMap((o) => wege([{ o }]))
  const K = korridor(strecken, f, O.mass?.[0] ?? O.breite ?? 10, O.mass?.[1] ?? O.laenge ?? (O.rahmen === 'roehre' ? 16 : 26), {
    rand: O.mass ? 3.2 : 1.5, fahrer, wand: O.rahmen !== 'bahn', // furniture stands along room walls
    spuren: (B) => O.rahmen === 'bahn' ? Array.from({ length: O.spuren / 2 }, (_, i) => (i + 0.5) * SPUR + 0.8) : O.gehweg ? [B / 2 - O.gehweg - 1.9] : []
  })
  if (O.mass && f.laenge === undefined) { const ls = strecken.flat().map((p) => p[K.L]); if (ls.length) { const a = Math.min(...ls), b = Math.max(...ls), tief = Math.max(O.mass[1], b - a + 3.2); K.von = (a + b - tief) / 2; K.bis = K.von + tief } }
  /** Distance to the nearest path of a main thing, at most 9 m. */
  K.frei = (x, z) => { let d = 9; for (const s of strecken) for (let i = 0; i < s.length; i++) { const a = s[i], b = s[i + 1] ?? a, dx = b[0] - a[0], dz = b[1] - a[1], u = klemm(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); d = Math.min(d, Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z)) } return d }
  K.blick = blickrichtung(haupt)
  /** Where main vehicles that drive "durch" cross the cross line at l beyond their path. */
  const strahlen = fahrzeuge.flatMap((o) => {
    const w = (entfalte({ objekte: { o } }, []).objekte.o.weg ?? []).filter?.((p) => punkt(p?.ort)) ?? []
    return [[w, w.at(-1)?.t >= welt.sekunden], [[...w].reverse(), w[0]?.t === 0]].flatMap(([l, nie]) => { // out past the last point, in before the first
      const e = l.at(-1), davor = e?.durch && !nie && l.findLast((p) => Math.hypot(p.ort[0] - e.ort[0], p.ort[2] - e.ort[2]) > 0.05); return davor ? [[e.ort, e.ort.map((x, i) => x - davor.ort[i])]] : [] })
  })
  K.auslauf = (l) => strahlen.flatMap(([p, d]) => { const [L, Q] = K.L ? [2, 0] : [0, 2], u = (l - p[L]) / d[L]; return u > 0 && u < 1e3 ? [p[Q] + d[Q] * u] : [] })
  K.fahrend = fahrer.flat().map((p) => p[1 - K.L])
  const teile = [...ohne].filter((x) => TEILNAMEN.includes(x)), objekte = {}, aus = {}, lose = [...(v.mit.laub ? [] : ['laub']), ...(v.mit.papier || v.themen.includes('arm') ? [] : ['papier'])] // also lying ones: from far away both look like autumn
  const eigen = new Set(haupt.flatMap((l) => Object.entries(ding(l) ? l : {})).filter(([, o]) => o?.form !== undefined || o?.kulisse !== undefined).map(([id]) => id)) // same name: the own one stands there, not a mix of both
  const setze = (id, o) => {
    if (eigen.has(id)) return
    if ([...ohne].some((x) => id === x || id.startsWith(x + '_'))) return
    const weg = o.kulisse && o.kulisse !== 'quer' ? [...new Set([...(o.ohne ?? []), ...teile, ...(['fassade', 'gehweg', 'natur'].includes(o.kulisse) ? lose : [])])] : []
    objekte[id] = { ...o, gefuellt: true, ...(weg.length ? { ohne: weg } : {}) }
  }
  const alles = { O, K, v, f, holen: auswahl(v.ort, v, ohne, wuerfel(seed, 'auswahl')), r, setze, aus }
  RAHMEN[O.rahmen](alles); beleben(alles)
  const neu = { ...welt, ort: welt.ort ?? ortsText(f.text, O), objekte: { ...objekte, ...welt.objekte } }
  for (const [id, o] of Object.entries(welt.objekte ?? {})) if (objekte[id] && ding(o) && o.form === undefined && o.kulisse === undefined) neu.objekte[id] = { ...objekte[id], ...o }
  if (welt.wind === undefined && (v.wind !== undefined || O.rahmen === 'raum')) neu.wind = v.wind ?? 0.3 // a draught in the room: curtains and lamps breathe
  if (welt.dampf === undefined && aus.dampf) neu.dampf = aus.dampf
  // "market morning" in the place is a time of day, not sunshine: if the style says overcast, the style applies
  if (welt.licht === undefined && v.zeit) neu.licht = { zeit: !['nacht', 'daemmerung'].includes(v.zeit) && /overcast|cloudy|gr[ea]y sky|bedeckt/i.test(welt.stil ?? '') ? 'bedeckt' : v.zeit }
  const geschichten = [...new Set(Object.values(objekte).flatMap((o) => o.geschichten ?? []))].filter((g) => g !== 'luecke'), ids = Object.keys(objekte), als = { passanten: /^leute_/, verkehr: /^(verkehr_|spur)/, radler: /^radler_/ }
  const fehlt = [...new Set([...(f.mit ?? []).map(menschen), ...v.inseln])].filter((x) => !ohne.has(x) && !geschichten.includes(x) && !ids.some((id) => id === x || als[x]?.test(id)) && !(x === 'dampf' && neu.dampf))
  return { welt: neu, bericht: { ort: v.ort, geraten: v.geraten, fehlt, achse: K.achse, breite: rund(K.B), mitte: rund(K.m), von: rund(K.von), bis: rund(K.bis), neu: ids, geschichten } }
}

/** Camera points at eye level count like paths: rooms grow around them. */
const kameras = (x) => { const s = x?.kamera?.schluessel; return Array.isArray(s) ? { kamera: { weg: s.filter((k) => punkt(k?.ort) && k.ort[1] < 4), ziele: s.filter((k) => punkt(k?.ort) && punkt(k?.ziel)).map((k) => k.ziel.map((z, i) => z - k.ort[i])) } } : {} }
/** Where the cameras look on average [x, z], without fixed cameras towards -z. */
function blickrichtung(listen) { const v = listen.flatMap((l) => l?.kamera?.ziele ?? []), s = v.reduce((a, z) => { const n = Math.hypot(z[0], z[2]) || 1; return [a[0] + z[0] / n, a[1] + z[2] / n] }, [0, 0]); return Math.hypot(...s) > 0.05 ? s : [0, -1] }
/** Single scene: resolve "fuellung". Without the field roh comes back unchanged. */
export function fuelleSzene(roh, fehler, hinweise = []) {
  if (!ding(roh) || roh.fuellung === undefined) return roh
  const { fuellung, ...rest } = roh, f = pruefeFuellung(fuellung, fehler); if (!f || (rest.objekte !== undefined && !ding(rest.objekte))) return rest
  const { welt, bericht } = fuelle(rest, f, { haupt: [rest.objekte, kameras(rest)] }); hinweise.push('filled: ' + alsHinweis(bericht)); return { groesse: BILD, stil: STIL, ...welt }
}
/** Film: "fuellung" on the world fills one place for all shots, on a scene its own place. fuehre: merge from film.js. */
export function fuelleFilm(roh, fuehre, fehler, hinweise = []) {
  if (!ding(roh)) return roh
  const { fuellung, ...welt } = ding(roh.welt) ? roh.welt : {}, szenen = ding(roh.szenen) ? { ...roh.szenen } : null, rhythmus = roh.rhythmus, erste = Object.keys(szenen ?? {})[0]
  let zuletzt = erste; const schnitte = (Array.isArray(roh.einstellungen) ? roh.einstellungen : []).filter(ding).map((e) => ({ ...e, szene: zuletzt = e.szene ?? zuletzt })) // without "szene" the previous one applies
  if (fuellung === undefined && !Object.values(szenen ?? {}).some((s) => s?.fuellung !== undefined)) return roh
  let ganz = { stil: STIL, ...welt }
  for (const [name, s] of Object.entries(szenen ?? {})) {
    if (!ding(s) || s.fuellung === undefined) continue
    const { fuellung: eigen, ...rest } = s, f = pruefeFuellung(eigen, fehler, `szenen.${name}.fuellung`); szenen[name] = rest; if (!f) continue
    const zusammen = fuehre(welt, rest), { welt: voll, bericht } = fuelle(zusammen, f, { haupt: [zusammen.objekte, ...schnitte.filter((e) => e.szene === name).flatMap((e) => [e.objekte, kameras(e)])], rhythmus })
    szenen[name] = { ...rest, objekte: voll.objekte, ...Object.fromEntries(['ort', 'wind', 'dampf', 'licht'].filter((k) => voll[k] !== undefined).map((k) => [k, voll[k]])) }; hinweise.push(name + ': ' + alsHinweis(bericht))
  }
  const f = fuellung === undefined ? null : pruefeFuellung(fuellung, fehler, 'welt.fuellung')
  let einstellungen = roh.einstellungen
  if (f) {
    const { welt: voll, bericht } = fuelle(welt, f, { haupt: [welt.objekte, ...Object.entries(szenen ?? {}).filter(([n]) => roh.szenen[n]?.fuellung === undefined).map(([, s]) => s?.objekte), ...schnitte.flatMap((e) => [e.objekte, kameras(e)])], rhythmus }); hinweise.push(alsHinweis(bericht))
    if (!Object.values(roh.szenen ?? {}).some((s) => s?.fuellung !== undefined)) ganz = { ...ganz, ...voll }
    else { // A scene with its own filling is a different place: houses of the world have no business there
      const dazu = Object.fromEntries(['objekte', 'ort', 'wind', 'dampf', 'licht'].filter((k) => voll[k] !== welt[k]).map((k) => [k, voll[k]]))
      for (const [n, s] of Object.entries(szenen)) if (ding(s) && roh.szenen[n].fuellung === undefined) szenen[n] = fuehre(dazu, s)
      einstellungen = roh.einstellungen.map((e) => ding(e) && e.szene === null ? fuehre(dazu, e) : e)
    }
  }
  return { groesse: BILD, ...roh, welt: { stil: STIL, ...ganz }, ...(szenen ? { szenen } : {}), ...(einstellungen ? { einstellungen } : {}) }
}
/** Summary for the LLM, so it knows what is there without an image and can write "ohne" precisely. */
export function alsHinweis(b) {
  const je = new Map(); for (const id of b.neu) { const [, name, nr] = /^(.*?)(\d*)$/.exec(id); je.set(name, [...(je.get(name) ?? []), nr]) } // haus_l1 to haus_l6 as one
  return `${b.ort}${b.geraten ? ` (guessed from "${b.geraten}"; if wrong: {"text": …, "ort": …} with ${Object.keys(ORTE).join(' | ')})` : ''}, ${b.breite} m wide around ${b.achse === 'z' ? 'x' : 'z'} = ${b.mitte}, ${b.achse} from ${b.von} to ${b.bis}: ${[...je].map(([n, x]) => n + (x.length > 1 ? `${x[0] || 0}-${x.at(-1)}` : x[0])).join(' ')}${b.geschichten.length ? '. Things: ' + b.geschichten.join(' ') : ''}${b.fehlt?.length ? '. No room here for: ' + b.fehlt.join(' ') : ''}`
}
