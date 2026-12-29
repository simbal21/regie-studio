// If a text names a thing without a shape, the video model paints it anywhere ("a brick wall with doorways" put windows into a plain wall).
// No Three.js. Rather a gap than a false alarm: only known thing words count, and only as the last word of a phrase ("stone floor", "wall clock").
import { DINGE } from './formen.js'
import { baue, kulissenSaat } from '../engine/kulisse.js'

/** More words for things and words that mean the same: "word" or "word=shape". */
const EIGENE = `window door doorway=door wall shutter awning balcony chimney aerial antenna=aerial curtain railing fence gate stall kiosk=stall counter table desk chair stool bench sofa couch=sofa armchair=chair bed
  shelf shelving=shelf rack=shelf cabinet fridge stove oven sink bathtub toilet fireplace mirror clock picture painting=picture poster=picture lamp streetlight=lamp streetlamp=lamp lantern=lamp chandelier=lamp
  laundry washing=laundry clothesline=laundry bunting flag cable wire=cable pipe drainpipe=pipe bollard hydrant bin trashcan=bin dumpster=bin crate box carton=box barrel drum=barrel bucket pail=bucket basket sack bag backpack=bag rucksack=bag satchel=bag
  suitcase briefcase=suitcase umbrella newspaper book phone laptop radio boombox=radio television tv=television monitor=television camera cup mug=cup plate saucer=plate bowl bottle jar vase teapot kettle pot pan
  ladder scaffold scaffolding=scaffold cart handcart=cart trolley=cart broom mop hammer axe tool towel pillow cushion=pillow lanyard sign board=sign signboard=sign ball balloon
  car van truck bus bicycle bike=bicycle scooter moped=scooter motorcycle=scooter train boat tree bush plant dog terrier=dog cat bird pigeon=bird seagull=bird gull=bird`.split(/\s+/)
/** Do not take from the model names: material, light, clothing, surface and vegetation, or otherwise ambiguous. */
const FREI = new Set('light leaf leave paper litter rock stone herb weed nettle dandelion fern grass oleander ivy boot jacket ring plane saw vice panel front face set row can glass trunk stump branch hose trough aid stand soil graffiti frame'.split(' '))
const einzahl = (w) => [w, w.replace(/ies$/, 'y'), w.replace(/ves$/, 'f'), w.replace(/ves$/, 'fe'), w.replace(/es$/, ''), w.replace(/s$/, '')]

let wissen
function woerter() {
  const namen = Object.keys(DINGE).length
  if (wissen?.namen === namen) return wissen
  const karte = new Map()
  for (const d of Object.values(DINGE)) {
    const w = d.en[0].toLowerCase().replace(/^(row|sheet|bunch) of /, '').split(/ (?:under|with|on|of) /)[0].split(/\s+/).at(-1), grund = einzahl(w).at(w.endsWith('s') ? -1 : 0)
    if (!FREI.has(grund)) karte.set(grund, grund)
  }
  for (const e of EIGENE) { const [w, f = w] = e.split('='); karte.set(w, f) }
  return (wissen = { namen, karte })
}
const form = (w) => { const { karte } = woerter(); for (const x of einzahl(w)) if (karte.has(x)) return karte.get(x) }

const TRENNER = /\b(?:with|and|or|holding|carrying|beside|on|in|under|near|next to|against|behind|by|over|of|from|to|for|at|along|across|into|between|through|like|as|than|around|above|below|inside|outside)\b/
const NACH = new Set('half drawn still far nearby behind too open shut aside askew empty full overfull back away up down out off'.split(' '))
/** Text into word groups; progressive forms split like prepositions ("a curtain moving | in ..."). */
const gruppen = (text) => String(text).toLowerCase().split(/[,;:.!?()]/).flatMap((satz) => satz.split(/\bwithout\b/)[0].split(TRENNER))
  .flatMap((g) => g.match(/[a-z]+(?:['’-][a-z]+)*/g)?.reduce((l, w) => (w.length > 4 && /(ing|ed)$/.test(w) && !form(w) && w !== 'ceiling' ? l.push([]) : l.at(-1).push(w), l), [[]]) ?? [])
  .filter((g) => g.length && g[0] !== 'no')
const kopf = (g) => { let i = g.length - 1; while (i > 0 && (NACH.has(g[i]) || g[i].endsWith('ly'))) i--; return g[i] }
const alle = (text) => (String(text).toLowerCase().match(/[a-z]+/g) ?? []).map(form).filter(Boolean)
/** In the look the first word group is the object itself. */
const ERSTE = /,|;|\b(?:with|and|holding|carrying|beside|on|in|under|near|next to|against|behind|by)\b/

// What shapes and set parts bring along beyond their name
const DAZU = {
  sedan: 'car', suv: 'car', pickup: 'truck car', van: 'door window', bus: 'door window', car: 'door window', houseExterior: 'wall window door', carInterior: 'window door', kiosk: 'awning counter', busShelter: 'bench wall', sinkCounter: 'sink counter', tableSetting: 'table plate cup bowl', patioUmbrellaTable: 'umbrella table', bookshelfFull: 'shelf book', doorOpen: 'door', bbqGrill: 'grill', phoneBooth: 'phone door window',
  cityStreet: 'wall window door lamp', alley: 'wall window door bin pipe', forest: 'tree bush', office: 'desk chair', restaurant: 'table chair', bar: 'counter stool bottle table', diner: 'counter stool table', coffeeShop: 'counter table chair cup', store: 'shelf counter', supermarket: 'shelf counter', classroom: 'desk chair', hotelRoom: 'bed lamp', hospitalRoom: 'bed',
  wand: 'wall', fenster: 'window', tuer: 'door', laden: 'window door', laeden: 'shutter', markise: 'awning', regenrohr: 'pipe', balkon: 'balcony railing door', blumenkasten: 'box plant', ausleger: 'sign', ladenschild: 'sign', rohr_quer: 'pipe', rohr_hoch: 'pipe', waesche: 'laundry', kabel: 'cable', wimpel: 'bunting flag', lichterkette: 'cable lamp', zimmerfenster: 'window curtain', zimmertuer: 'door', marktstand: 'stall awning table', fahne: 'flag'
}
const dazu = (name) => alle(DAZU[name] ?? '')

/** All shapes of the scene as base words. */
export function vorhanden(szene) {
  const da = new Set(), rein = (l) => l.forEach((w) => da.add(w))
  for (const [id, o] of Object.entries(szene.objekte)) {
    const [art, name] = String(o.form).split('.')
    if (art === 'ding') { const d = DINGE[name]; if (d) rein(alle(d.en[0])) }
    else if (name && art !== 'prim') rein(alle(name.replace(/[A-Z]/g, ' $&')).concat(dazu(name)))
    else if (name === 'wall') da.add('wall')
    if (art === 'env' && !/field|desert|beach|forest|parking/i.test(name)) rein(alle('wall window door'))
    for (const g of o.tags ?? []) if ((g.art ?? 'look') === 'look') rein(o.schwarm ? alle(g.text) : alle(String(g.text).toLowerCase().split(ERSTE)[0]))
    if (o.kulisse) for (const t of baue(o, kulissenSaat(szene.seed, id, o))) rein(dazu(t.name).concat(t.en ? alle(t.en[0]) : []))
  }
  // Effects and sequence describe what should appear without a shape. "a wall of dust" is not a wall
  for (const x of [...Object.values(szene.effekte ?? {}).flatMap((e) => [e.text, ...Object.values(e.verlauf ?? {})]), ...(szene.ablauf ?? []).map((a) => a.text)]) rein(alle(String(x).replace(/[a-z]+ of\b/gi, '')))
  return da
}

/** The filling line goes into the prompt as "ort". What it names but nobody built is dropped there, else the model paints it anywhere. The first piece names the place and stays. → {ort, ungebaut: [word]} */
export function nurGebautes(szene) {
  const [erstes, ...rest] = szene.ort.split(/\s*[,;]\s*|\s+(?:and|with)\s+/), genannt = rest.map((s) => gruppen(s).map(kopf).filter(form))
  if (!genannt.some((l) => l.length)) return { ort: szene.ort, ungebaut: [] }
  const da = vorhanden(szene), fehlt = genannt.map((l) => l.filter((w) => !da.has(form(w)))), ungebaut = [...new Set(fehlt.flat())]
  return { ort: ungebaut.length ? [erstes, ...rest.filter((_, i) => !fehlt[i].length)].join(', ') : szene.ort, ungebaut }
}

/** szene → [{stufe, art: 'ohne-form', wo, text}]. An object's look: warnung; details, ort, stil: hinweis. */
export function ohneform(szene) {
  const da = vorhanden(szene), aus = []
  const pruefe = (stufe, wo, feld, texte, look = false) => {
    const fehlt = new Map()
    for (const text of texte) {
      const s = String(text ?? '').toLowerCase(), erste = look ? s.split(ERSTE)[0] : ''
      for (const g of gruppen(s.slice(erste.length))) { const w = kopf(g), f = form(w); if (f && !da.has(f) && !fehlt.has(f)) fehlt.set(f, w) }
    }
    if (fehlt.size) aus.push({ stufe, art: 'ohne-form', wo, text: `"${[...fehlt.values()].join('", "')}" in ${feld} without a shape, ${feld === 'details' ? 'in the video "details" hang on the outline of a thing (surface, state: "chipped edges, wet"). The model sticks anything separate somewhere, it needs a shape: "fuellung", ding.* or a set piece ("kulisse")' : 'the video model paints such a thing anywhere: place a fitting shape or remove the word'}` })
  }
  for (const [id, o] of Object.entries(szene.objekte)) {
    if (o.gefuellt) continue // the dresser's texts are not written by the LLM
    for (const g of o.tags ?? []) if ((g.art ?? 'look') === 'look') pruefe('warnung', id, 'look', [g.text], !o.schwarm)
    pruefe('hinweis', id, 'details', o.details ?? [])
  }
  pruefe('hinweis', 'details', 'details', Object.values(szene.details ?? {}).flat())
  if (szene.ungebaut) aus.push({ stufe: 'hinweis', art: 'ohne-form', wo: 'fuellung', text: `"${szene.ungebaut.join('", "')}" from the location line is not there, so it does not go to the video model either. To get it into frame: "fuellung": {"mit": […]}, ding.* or a set piece ("kulisse")` })
  pruefe('hinweis', 'ort', 'ort', [szene.ort])
  pruefe('hinweis', 'stil', 'stil', [szene.stil])
  return aus
}
