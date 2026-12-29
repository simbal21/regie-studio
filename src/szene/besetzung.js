// One line of English per figure feeds shape, colour and text: "slim woman, 28, light skin, dark brown ponytail, olive field jacket, blue jeans, white sneakers".
// No Three.js. What the line does not say every model rolls anew, so "fehlt" reports the gaps.

const FARBEN = {
  black: '#1d1d20', charcoal: '#36393d', anthracite: '#36393d', 'dark grey': '#4b4e52', 'dark gray': '#4b4e52', grey: '#85888b', gray: '#85888b', 'light grey': '#bcbfc1', 'light gray': '#bcbfc1', silver: '#b9bdc2', white: '#e9e8e4', cream: '#e6dcc4', ivory: '#ece4d0', beige: '#cdb893', sand: '#c9b184', khaki: '#a4936a', tan: '#b98f5e', camel: '#b98a50',
  'dark brown': '#3a261a', brown: '#6a452b', chestnut: '#5b3120', 'light brown': '#94694a', rust: '#a4482a', 'rust-red': '#a13a26', ochre: '#c08a34', mustard: '#c99a2e', yellow: '#e2c02f', gold: '#c9a13c', orange: '#dd7527', copper: '#a9552e', red: '#b52b2b', 'dark red': '#74201f', burgundy: '#5f1a29', wine: '#5f1a29', maroon: '#5f1a29', crimson: '#a01c32', pink: '#dc8fa4', magenta: '#b03a7c', purple: '#5f3c80', violet: '#5f3c80', lilac: '#a68cc0',
  navy: '#1e2a44', 'dark blue': '#22335a', blue: '#2f569a', 'light blue': '#86aed0', 'dark denim': '#27364f', 'light denim': '#7d9bb8', denim: '#3d5878', teal: '#1f6a6c', turquoise: '#2f9c9c', petrol: '#1c4f5c', olive: '#5d6236', 'olive green': '#5d6236', green: '#3c7546', 'dark green': '#24462e', mint: '#a3cfb6', 'neon yellow': '#dbf23c', blonde: '#c8a566', blond: '#c8a566', 'dark blonde': '#94753f', ginger: '#a9552e', auburn: '#6e2f1d'
}
const FNAMEN = Object.keys(FARBEN).sort((a, b) => b.length - a.length)
/** Clothing words: [pattern, part from koerper.js, zone (oben, hose, schuh, kopf)] */
const STOFFE = [
  [/(?<!track ?|swim|jump|boiler )suit\b|tuxedo/, 'anzug', 'oben'], [/overalls?|dungarees|boiler suit|jumpsuit|work ?wear/, 'latzhose', 'hose'], [/skirt|dress(?! shoes| shirt)/, 'rock', 'hose'], [/shorts/, 'shorts', 'hose'], [/track ?suit|leggings|tights|sports? ?wear/, 'sport', 'hose'],
  [/dress(?! shoes| shirt)/, 'hemd', 'oben'], [/track ?suit|sports? ?wear/, 'pullover', 'oben'],
  [/jacket|parka|anorak|windbreaker|raincoat|coat|blazer|hoodie|vest/, 'jacke', 'oben'], [/work shirt|denim shirt|uniform/, 'arbeitshemd', 'oben'], [/blouse|flannel|shirt(?!less)(?<!t-shirt)(?<!tshirt)/, 'hemd', 'oben'], [/sweater|pullover|jumper|cardigan|sweatshirt|turtleneck/, 'pullover', 'oben'], [/t-shirt|tshirt|tee\b|tank top/, 'tshirt', 'oben'],
  [/jeans|trousers|pants|chinos|slacks/, null, 'hose'], [/sneakers|trainers/, 'turnschuhe', 'schuh'], [/running shoes/, 'laufschuhe', 'schuh'], [/boots/, 'wanderschuhe', 'schuh'], [/dress shoes|leather shoes|loafers/, 'lederschuhe', 'schuh'], [/shoes/, 'halbschuhe', 'schuh'], [/fedora|\bhat\b/, 'hut', 'kopf']
]
const HAARE = [[/\bbun\b|chignon|topknot/, 'dutt'], [/ponytail/, 'pferdeschwanz'], [/braid|plait/, 'zopf'], [/afro|tight curls/, 'afro'], [/bald|shaved head/, 'keins'], [/\bbob\b|chin-length/, 'bob'], [/shoulder-length/, 'schulterlang'], [/long[^,]*hair/, 'lang'], [/side part/, 'scheitel'], [/bowl cut/, 'pilz'], [/crew cut|buzz cut|short[^,]*hair/, 'kurz_glatt'], [/curls|curly|wavy|messy|hair/, 'kurz']]
const HAUT = [[/dark[- ]skin|dark skin|black (woman|man)|african/, 'african'], [/asian|japanese|chinese|korean|vietnamese/, 'asian']]

const farbeIn = (s, vor) => { // the colour that stands closest before the word
  const t = s.slice(0, vor), da = FNAMEN.map((n) => [n, t.lastIndexOf(n)]).filter(([n, i]) => i >= 0 && !/[a-z]/.test(t[i - 1] ?? ' ') && !/[a-z]/.test(t[i + n.length] ?? ' '))
  const best = da.sort((a, b) => b[1] + b[0].length - a[1] - a[0].length || b[0].length - a[0].length)[0]
  return best ? FARBEN[best[0]] : undefined
}

/** A believable line for background people, from the seed. hinweis: the crowd's text, sets weather and clothing. nur: gender if the crowd demands it. */
export function statist(saat, hinweis = '', nur = null) {
  let z = Math.floor(Math.abs(Math.sin(saat * 12.9898 + 4.1) * 1e6)); const wahl = (l) => { z = (z * 48271 + 11) % 2147483647; return l[z % l.length] }, t = hinweis.toLowerCase()
  const warm = /summer|beach|hot|sunny day|t-shirt/.test(t), kalt = /winter|rain|coat|cold|autumn|snow|jacket/.test(t), fest = /suit|business|office|gala|wedding/.test(t)
  const w = nur ?? wahl(['woman', 'man']), alter = wahl([22, 27, 31, 36, 42, 48, 55, 63, 71]), ton = () => wahl(['charcoal', 'dark blue', 'navy', 'olive', 'beige', 'grey', 'burgundy', 'black', 'camel', 'dark green', 'light blue', 'cream'])
  const haar = w === 'woman' ? wahl(['shoulder-length', 'long', 'short', 'ponytail', 'bob']) : wahl(['short', 'short', 'side part', 'bald', 'messy']), farbe = alter > 58 ? wahl(['grey', 'silver']) : wahl(['dark brown', 'black', 'brown', 'light brown', 'dark blonde', 'black'])
  const oben = fest && w === 'man' ? 'suit' : warm ? wahl(['t-shirt', 't-shirt', 'shirt']) : kalt ? wahl(['jacket', 'coat', 'jacket', 'sweater']) : wahl(['jacket', 'sweater', 'shirt', 'coat', 't-shirt'])
  return `${wahl(['', '', 'slim ', 'heavy ', 'tall '])}${wahl(['', '', '', 'asian ', 'african '])}${w}, ${alter}, ${haar === 'bald' ? 'bald' : `${haar} ${farbe} hair`}, ${ton()} ${oben}, ${wahl(['dark jeans', 'blue jeans', 'black trousers', 'beige chinos', 'grey trousers'])}, ${wahl(['white sneakers', 'black leather shoes', 'brown boots', 'dark grey sneakers'])}`
}

/** Reads the line. form: person.*, used when the line leaves gender or age open. */
export function lies(zeile, form = 'person.man') {
  const s = ' ' + String(zeile).toLowerCase() + ' ', stuecke = s.split(/,|;| and | with | over | in /).map((x) => ' ' + x.trim() + ' '), hat = (r) => r.test(s)
  const jahre = +(/\b(\d{1,2})\b(?!\s*(cm|m\b|kg))/.exec(s)?.[1] ?? 0) || (hat(/\byoung\b/) && !hat(/\b(boy|girl|child|kid)\b/) ? 26 : hat(/toddler/) ? 3 : hat(/\b(boy|girl|child|kid)\b/) ? 9 : hat(/teen/) ? 16 : hat(/elderly|\bold (wo)?man|senior|grand(ma|pa|mother|father)|storekeeper/) || form === 'person.elderly' ? 72 : hat(/middle-aged/) ? 48 : form === 'person.child' ? 9 : 0)
  const wer = hat(/\b(woman|girl|she|her|lady|mother|grandmother|waitress|actress|female)\b/) ? 'frau' : hat(/\b(man|boy|he|his|guy|father|grandfather|waiter|male)\b/) ? 'mann' : form === 'person.woman' ? 'frau' : 'mann'
  const bau = jahre && jahre < 13 ? 'kind' : hat(/\b(heavy|overweight|stocky|chubby|plump|big-bellied|stout)\b/) ? 'dick' : hat(/muscular|athletic|broad-shouldered|burly/) ? 'stark' : jahre >= 62 ? 'alt' : hat(/slim|lean|thin|skinny|slender|petite/) ? 'duenn' : 'normal'
  const aus = { wer, jahre, bau, staerke: bau === 'alt' ? Math.min(1, 0.55 + (jahre - 62) / 40) : 0.75, kleidung: [], farben: {}, fehlt: [] }
  const h = /(\d)[.,](\d{2}) ?m\b/.exec(s); aus.hoehe = h ? +`${h[1]}.${h[2]}` : (jahre && jahre < 13 ? 0.78 + 0.062 * jahre : wer === 'frau' ? 1.67 : 1.8) * (hat(/\btall\b/) ? 1.05 : hat(/\b(short|petite) (wo)?man|\bpetite\b/) ? 0.94 : 1)
  const herkunft = HAUT.find(([r]) => hat(r))?.[1] ?? 'caucasian', stufe = jahre >= 60 ? 'old' : jahre >= 42 ? 'middleage' : 'young'
  aus.haut = `haut-${stufe}-${herkunft}-${wer === 'frau' ? 'female' : 'male'}`; aus.herkunft = herkunft
  aus.auge = /(brown|blue|green|gr[ea]y)[- ]eye/.exec(s)?.[1].replace('gray', 'grey') ?? (herkunft === 'caucasian' ? ['brown', 'grey', 'brown', 'green', 'blue'][[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 5] : 'brown')
  for (const x of stuecke) {
    const f = HAARE.find(([r]) => r.test(x)); if (!f || aus.haar) continue
    aus.haar = wer === 'frau' && f[1].startsWith('kurz') ? 'pilz' : f[1]; aus.haarfarbe = farbeIn(x, x.length) ?? (/dark/.test(x) ? FARBEN['dark brown'] : /silver|white/.test(x) ? '#c9c9c6' : undefined)
  }
  aus.bart = wer === 'mann' && !hat(/clean-shaven/) ? hat(/stubble/) ? 0.35 : hat(/\bbeard|bearded|goatee|moustache/) ? 1 : 0 : 0
  if (!aus.haar) { aus.haar = wer === 'frau' ? 'schulterlang' : 'kurz'; aus.fehlt.push('hair style') }
  if (!aus.haarfarbe) { aus.haarfarbe = jahre >= 62 ? '#b9b8b4' : herkunft === 'caucasian' ? '#4a3424' : '#1c1613'; if (aus.haar !== 'keins') aus.fehlt.push('hair colour') }
  const wahl = {}
  for (const x of stuecke) for (const [r, teil, zone] of STOFFE) { // what is named first is on the outside
    const t = r.exec(x); if (!t || aus.farben[zone] || wahl[zone] || (t[0] === 'tights' && hat(/skirt|dress|shorts/))) continue // the body does not see tights under the skirt
    aus.farben[zone] = farbeIn(x, t.index) ?? (/jeans|denim/.test(x) ? FARBEN[/dark/.test(x) ? 'dark denim' : /light/.test(x) ? 'light denim' : 'denim'] : null)
    if (zone === 'schuh' || zone === 'kopf') aus.kleidung.push(teil); else wahl[zone] = teil ?? 'jeans'
  }
  const GANZ = ['anzug', 'latzhose'], ganz = GANZ.find((k) => wahl.oben === k || wahl.hose === k)
  if (ganz && !(ganz === 'latzhose' && wahl.oben)) { aus.kleidung.unshift(ganz); if (ganz === 'latzhose') aus.farben.oben = aus.farben.innen = '#d9d5cb' } // her shirt belongs to it
  else { // top and bottom may come from different outfits
    if (!wahl.oben) { wahl.oben = wer === 'frau' ? 'hemd' : 'pullover'; aus.fehlt.push('top') }
    const unten = !wahl.hose || wahl.hose === 'jeans' ? wer === 'frau' && ['hemd', 'pullover'].includes(wahl.oben) ? 'shirt' : null : wahl.hose
    if (wer === 'frau') wahl.oben = { tshirt: 'shirt', hemd: 'bluse' }[wahl.oben] ?? wahl.oben
    if (unten) aus.kleidung.unshift({ teil: wahl.oben, zonen: ['oben', 'innen'] }, { teil: unten, zonen: ['hose'] }); else aus.kleidung.unshift(wahl.oben)
  }
  if (!aus.kleidung.some((k) => /schuhe/.test(k))) aus.kleidung.push('turnschuhe')
  if (aus.kleidung.includes('anzug')) aus.farben.hose ??= aus.farben.oben
  if (!/\b(woman|girl|lady|female|(grand)?mother|waitress|actress|man|boy|guy|male|(grand)?father|waiter)\b/.test(s) && !/man|woman/.test(form)) aus.fehlt.push('man or woman')
  for (const [zone, en] of [['oben', 'top'], ['hose', 'trousers']]) if (!aus.farben[zone]) { if (!aus.fehlt.includes(en)) aus.fehlt.push(en + ' colour'); aus.farben[zone] = zone === 'hose' ? '#35435a' : '#6d6f73' }
  aus.farben.schuh ??= '#d8d6d0'; aus.farben.innen ??= '#d9d5cb'
  if (!jahre) aus.fehlt.push('age')
  return aus
}
