// Finds monotony: people without their own casting, same clothes, same houses. Numbers over taste, notes over bans.
import { lies } from './besetzung.js'

const mensch = (o) => /^person\.|^skelett$/.test(o.form ?? '')
const abstand = (a, b) => { const z = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), [x, y] = [z(a), z(b)]; return Math.hypot(...x.map((v, i) => v - y[i])) }
const gruppen = (l, schluessel) => { const m = new Map(); for (const x of l) { const k = schluessel(x); if (k) m.set(k, [...(m.get(k) ?? []), x]) } return [...m].filter(([, v]) => v.length > 1) }

/** szene → [{art, wo, text}] */
export function vielfalt(szene) {
  const aus = [], alle = Object.entries(szene.objekte).map(([id, o]) => ({ id, o })), leute = alle.filter(({ o }) => mensch(o) && !o.schwarm)
  const ohne = leute.filter(({ o }) => !o.besetzung), luecken = leute.filter(({ o }) => o.besetzung).map(({ id, o }) => ({ id, fehlt: lies(o.besetzung, o.form).fehlt })).filter((x) => x.fehlt.length)
  if (ohne.length) aus.push({ art: 'besetzung', wo: ohne.map((x) => x.id).join(', '), text: 'no "besetzung" line, the engine rolls clothes and face. Example: "slim woman, 28, dark brown ponytail, rust-red jacket, black trousers, white sneakers"' })
  if (luecken.length) aus.push({ art: 'besetzung', wo: luecken.map((x) => x.id).join(', '), text: 'open: ' + luecken.map((x) => `${x.id} ${x.fehlt.join(', ')}`).join('; ') })
  const an = leute.filter(({ o }) => o.besetzung).map(({ id, o }) => { const b = lies(o.besetzung, o.form), teil = b.kleidung[0]; return { id, b, oben: typeof teil === 'string' ? teil : teil?.teil } })
  for (let i = 0; i < an.length; i++) for (let j = i + 1; j < an.length; j++) if (an[i].oben === an[j].oben && abstand(an[i].b.farben.oben, an[j].b.farben.oben) < 40 && abstand(an[i].b.farben.hose, an[j].b.farben.hose) < 40) aus.push({ art: 'gleich', wo: `${an[i].id} + ${an[j].id}`, text: 'wear almost the same. In frame they cannot be told apart, unless it is a uniform' })
  for (const [k, v] of gruppen(alle.filter(({ o }) => !o.gefuellt && (o.kulisse || o.form === 'kulisse')), ({ o }) => (o.look ?? o.tags?.map((t) => t.text).join(' ') ?? '').toLowerCase().trim())) if (v.length > 2) aus.push({ art: 'gleich', wo: v.map((x) => x.id).join(', '), text: `${v.length} set pieces with the same text "${k.slice(0, 40)}". Change colour, age or use per house` })
  return aus
}
