// How much work is each thing worth? From its height and time in the frame, its role and what video models do on their own.
// The unit is the video model's grid: one cell is 1/16 of the frame height (512 rows, 32 per cell). Anything smaller barely holds its shape, only colour and place.
// Measured (LTX): below a few percent of the frame height, neither shape nor text reaches the video.
import { AUTOS, DINGE } from '../szene/formen.js'

export const FELD = 1 / 16
const VON_SELBST = /tree|bush|foliage|leaves|grass|flower|cloud|sky|smoke|steam|fog|dust|water|puddle|crowd|rock|plant/
const GENAU = /logo|label|bottle|product|phone|watch|mechan|gear|bicycle|\bcar\b|sign/
const einfach = (o) => /^prim\./.test(o.form ?? '') ? 0.6 : 1

/** What the scene puts in today: 0 phrase, 1 shape, 2 guided, 3 exact. */
export function gesteckt(o) {
  if (o.genau === 'exakt') return 3
  if (/^code\./.test(o.form)) return 3
  if (/^animal\.(bird|cat|dog)$/.test(o.form)) return 2 // own skin and motion (tiere.js), too coarse only when filling the frame
  if (o.kulisse || /^ding\./.test(o.form) || AUTOS[o.form]?.some((n) => DINGE[n])) return 2.5
  if (/^person\.|^skelett/.test(o.form)) return o.schwarm || o.besetzung ? 3 : 2
  return einfach(o) // "details" do not count: they change no shape, in the video they hang only on the outline. Images in tags do not reach the video yet
}
/** What the frame asks for, same levels. m: [{bild, hoch}] per measuring time. */
export function verlangt(o, m) {
  const da = m.filter((x) => x.bild > 0.0008), hoch = Math.max(0, ...da.map((x) => Math.min(x.hoch ?? 1, 2 * Math.sqrt(x.bild), 1))), flaeche = Math.max(0, ...m.map((x) => x.bild)), zeit = da.length / Math.max(1, m.length)
  if (!hoch) return { soll: 0, hoch, flaeche, zeit }
  const felder = hoch / FELD, text = [o.form, ...(o.tags ?? []).map((g) => g.text)].join(' ').toLowerCase()
  let soll = felder < 1.2 ? 0 : felder < 3 ? 1 : felder < 8 ? 2 : 3
  if (flaeche < 0.004) soll = Math.min(soll, 1)
  if (zeit < 0.2) soll -= 0.5 // only flashes up
  if (VON_SELBST.test(text)) soll = Math.min(soll, 1) // the model paints that from a simple shape in the right place
  if (soll >= 1 && (GENAU.test(text) || /^hand/.test(o.teil ?? '') || o.tags?.some((g) => g.muss))) soll += 0.5
  return { soll: Math.max(0, Math.min(3, soll)), hoch, flaeche, zeit }
}

const kern = (s) => s.toLowerCase().split(/,|\b(?:with|of|in|on|at|for|from|full|under|and|to)\b/)[0].trim().split(/\s+/).map((w) => w.replace(/(?<=[^s])s$/, ''))
/** The ready model that fits best: the head noun must match ("round white wall clock" → wanduhr), else null. */
export function modellFuer(o) {
  const text = o.tags?.find((g) => (g.art ?? 'look') === 'look')?.text ?? '', form = /^prim\./.test(o.form) ? '' : o.form.split('.').pop().replace(/([A-Z])/g, ' $1')
  for (const worte of [kern(text), kern(form)]) {
    const [bestes] = Object.entries(DINGE).map(([n, d]) => [n, kern(d.en[0])]).filter(([n, w]) => w.at(-1) && w.at(-1) === worte.at(-1) && (n !== 'muellsack' || /rubbish|garbage|trash|bin|müll/.test(text))).map(([n, w]) => [n, w.filter((x) => worte.includes(x)).length - w.length / 10]).sort((a, b) => b[1] - a[1])
    if (bestes) return bestes[0]
  }
  return null
}

/** messungen: [{objekte: {id: {bild, hoch}}}] → per thing {id, form, soll, ist, hoch, zeit, wert, modell, bewegt, muehe}. */
export function aufwand(szene, messungen) {
  return Object.entries(szene.objekte).filter(([, o]) => !o.gefuellt).map(([id, o]) => {
    const v = verlangt(o, messungen.map((m) => m.objekte[id]).filter(Boolean))
    return { id, form: o.kulisse ?? o.form, ist: gesteckt(o), ...v, wert: v.hoch * (0.4 + 0.6 * v.zeit), modell: modellFuer(o), bewegt: /^(animal|vehicle)\./.test(o.form) || !!(o.an || o.physik || o.weg?.length > 1), muehe: (o.details?.length ?? 0) + Object.keys(o.gelenke ?? {}).length + (o.tags?.length ?? 0) }
  })
}

/** Across all shots: each thing counts where it is largest, kiste1 to kiste5 as one. teile: [{id, aufwand}] → at most two lines. */
export function aufwandZeilen(teile, n = 4) {
  const je = new Map(), pz = (x) => `${Math.round(x * 100)} %`
  for (const t of teile) for (const z of t.aufwand ?? []) { const name = z.id.replace(/_?\d+$/, ''), v = je.get(name); if (!v || z.wert > v.wert) je.set(name, { ...z, name, in: t.id, muehe: Math.max(z.muehe, v?.muehe ?? 0) }) }
  const alle = [...je.values()], mehr = alle.filter((z) => z.soll - z.ist >= 0.9).sort((a, b) => b.wert - a.wert), weniger = alle.filter((z) => z.soll === 0 && z.muehe > 2 && !/^(person|skelett)/.test(z.form)).sort((a, b) => b.muehe - a.muehe)
  const wie = (z) => /^(person|skelett)/.test(z.form) ? 'a "besetzung" line' : z.modell ? `real model "ding.${z.modell}"`
    : z.bewegt ? 'nothing more exact available, show it smaller or shorter' : z.soll >= 2.5 ? 'build from parts (kulisse eigen)' : z.soll >= 1.5 ? 'set piece ("kulisse")' : 'a fitting shape' // a set piece does not move
  return [
    mehr.length && `EFFORT more shape pays off here: ${mehr.slice(0, n).map((z) => `${z.name} (${z.in}, ${pz(z.hoch)} of frame height, now ${z.form}): ${wie(z)}`).join(' · ')}`,
    weniger.length && `EFFORT one phrase is enough here: ${weniger.slice(0, n).map((z) => `${z.name} (at most ${pz(z.hoch)})`).join(', ')}`
  ].filter(Boolean)
}
