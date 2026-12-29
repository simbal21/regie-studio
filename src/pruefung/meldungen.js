// Condenses the findings of a film: one line per cause, most important first, minor ones only counted.
import { aufwandZeilen } from './aufwand.js'
const RANG = ['aufbau', 'schnitt', 'kamera-steckt', 'verdeckt', 'unsichtbar', 'zusammen', 'kopf-ab', 'durchdringt', 'loch', 'plan', 'fahrplan', 'klumpen', 'greift-nicht', 'schwebt', 'versinkt', 'rutscht', 'achsensprung', 'traege', 'starr', 'tempo', 'text-kurz', 'kleinleben', 'klein', 'ohne-form', 'zu-lang', 'nur-weit', 'lang-schnell', 'laufrichtung', 'besetzung', 'kahl', 'gleich', 'kulisse']
const LEISE = new Set(['unsichtbar', 'kulisse', 'unlesbar', 'verdeckt', 'klein']) // only counted as a hint: in one shot almost never everything is visible
const STUFEN = ['fehler', 'warnung', 'hinweis']
/** How the levels are printed. The keys are data (bericht.json), only the words are for reading. */
export const WORT = { fehler: 'ERROR', warnung: 'WARNING', hinweis: 'NOTE' }
const muster = (t) => t.replace(/[\d.,]+/g, '#').slice(0, 60)
const kurz = (t, n = 170) => t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + ' …'

/** teile: [{id, befunde: [{stufe, art, wo, text}]}] → {zeilen, zahl: {fehler, warnung, hinweis}, leise: {art: count}}. */
export function fasse(teile, { hoechstens = 14 } = {}) {
  const gruppen = new Map(), leise = {}, zahl = { fehler: 0, warnung: 0, hinweis: 0 }
  for (const { id, befunde } of teile) for (const b of befunde) {
    zahl[b.stufe]++
    if (b.stufe === 'hinweis' && LEISE.has(b.art)) { leise[b.art] = (leise[b.art] ?? 0) + 1; continue }
    const k = [b.stufe, b.art, b.wo, muster(b.text)].join('|'), g = gruppen.get(k) ?? { ...b, in: new Set() }
    if (g.in.size && b.text.length < g.text.length) g.text = b.text
    g.in.add(id); gruppen.set(k, g)
  }
  const rang = (g) => STUFEN.indexOf(g.stufe) * 100 + (g.art === 'bewegung' ? 70 : RANG.indexOf(g.art) + 1 || 60) - Math.min(g.in.size, 9) / 10
  const liste = [...gruppen.values()].sort((a, b) => rang(a) - rang(b)), da = liste.filter((g, i) => g.stufe === 'fehler' || g.art === 'bewegung' || i < hoechstens) // who leads the body is always listed
  const zeilen = da.map((g) => `${WORT[g.stufe]} ${g.art} [${g.wo}] ${[...g.in].slice(0, 6).join(' ')}${g.in.size > 6 ? ` and ${g.in.size - 6} more` : ''}: ${kurz(g.text)}`)
  for (const g of liste) if (!da.includes(g)) leise[g.art] = (leise[g.art] ?? 0) + g.in.size
  return { zeilen, zahl, leise }
}
/** One line for everything that was only counted. */
export const leiseZeile = (leise) => { const l = Object.entries(leise).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`); return l.length ? `Only counted (--ausfuehrlich shows all): ${l.join(', ')}` : null }
/** Notes from the format are text: "art [wo] rest". */
const alsBefund = (h) => { const m = /^(\S+) \[([^\]]*)\] ?(.*)$/s.exec(h); return m ? { stufe: 'hinweis', art: m[1], wo: m[2], text: m[3] } : { stufe: 'hinweis', art: 'szene', wo: '-', text: h } }
/** The whole film check on one page. teile: [{id, ordner, hinweise, bericht}], plus sentences about the whole film. */
export function filmKurz(teile, { hinweise = [], kosten = null, gefuellt = [], profil } = {}) {
  const gross = new Set(teile.flatMap((t) => (t.bericht.aufwand ?? []).filter((z) => z.hoch > 0.12).map((z) => z.id))) // small in one shot does not matter if it is large in another
  const alle = teile.map((t) => ({ id: t.id, befunde: [...t.bericht.befunde.map((b) => b.art === 'klein' && b.stufe === 'warnung' && gross.has(b.wo) ? { ...b, stufe: 'hinweis' } : b), ...(t.hinweise ?? []).map(alsBefund)] }))
  const { zeilen, zahl, leise } = fasse(alle), saetze = hinweise.map((h) => 'NOTE ' + kurz(h, 220))
  if (saetze.length > 6) leise['on the whole film'] = saetze.length - 6
  const fehlt = teile.filter((t) => profil !== 'voll' && t.bericht.fehlt?.length).map((t) => `${t.id}: ${t.bericht.fehlt.join(', ')}`)
  const schlimm = teile.filter((t) => t.bericht.befunde.some((b) => b.stufe === 'fehler'))
  return [
    `${teile.length} shots: ${zahl.fehler} errors, ${zahl.warnung} warnings. Most important first, one line per cause`,
    ...gefuellt.map((h) => 'FILLED ' + kurz(h, 700)), ...zeilen, ...saetze.slice(0, 6), ...aufwandZeilen(teile.map((t) => ({ id: t.id, aufwand: t.bericht.aufwand }))), leiseZeile(leise), fehlt.length ? 'NOTE Not in the video, because "stufe": "effekte" is set: ' + kurz(fehlt.join(' · '), 300) : null, kosten,
    ...schlimm.slice(0, 4).map((t) => `Images for ${t.id}: ${t.ordner}/bogen.png`)
  ].filter(Boolean)
}

/** A self-written thing in numbers, for cli.js and mcp.js. */
export const dingZeilen = ({ name, zahlen: z, hinweise }) => [
  ...hinweise.map((h) => (h.schwer ? 'ERROR ' : h.art === 'notiz' ? 'OUTPUT ' : 'WARNING ') + h.art + ' ' + h.text),
  `"form": "code.${name}"  built ${z.mass.join(' × ')} m (width, height, depth), ${z.netze} meshes, ${z.dreiecke} triangles`,
  'parts: ' + (z.teile.join(', ') || 'none named'),
  ...(z.bewegt ? ['moves: ' + (z.bewegt.join(', ') || 'nothing') + (z.verformt.length ? ' · deforms: ' + z.verformt.join(', ') : '') + (z.faerbt?.length ? ' · changes colour: ' + z.faerbt.join(', ') : '')] : [])
]