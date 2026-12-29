// Time window: a shot shows only part of a longer action. All scene times stay on the action clock.
import { filmzeit, handlungszeit, zeitkurve } from '../engine/dynamik.js'
import { ende } from './effekte.js'

export const LAENGSTENS = 60 // seconds of action with a window, 20 without

/** "fenster": [von, bis] in action time. raffung: result of pruefeTempo or null. Returns the same form, plus von and bis of the window. */
export function pruefeFenster(roh, { fehler, zeit, sekunden, fps }, raffung) {
  if (!Array.isArray(roh) || roh.length !== 2) return void fehler.push('fenster: [von, bis] in seconds of the action') ?? null
  const n = fehler.length, [von, bis] = roh.map((x, i) => zeit(x, `fenster[${i}]`))
  if (fehler.length === n && !(von >= 0 && bis > von && von < sekunden)) fehler.push(`fenster: ${von} to ${bis} is not within 0 to ${sekunden} s`)
  if (fehler.length > n) return null
  const ganz = raffung?.kurve ?? zeitkurve([]), ab = filmzeit(ganz, von), kurve = ganz.map((k) => ({ ...k, f: k.f - ab }))
  const bilder = Math.max(1, Math.ceil((filmzeit(kurve, bis) * fps - 0.01) / 8)) * 8 + 1, film = (bilder - 1) / fps, schluss = handlungszeit(kurve, film)
  if (film > 20.4) return void fehler.push(`fenster: ${film.toFixed(1)} s of film, at most 20`) ?? null
  return { kurve, bilder, film, von, bis: schluss, handlung: Math.max(sekunden, schluss) }
}

/** What lies outside the window does not belong in the job. Times are already film time. */
export function schneideZu(szene, film) {
  const da = (g) => g.bis > 1e-6 && g.von < film - 1e-6 && g.bis - g.von > 1e-6, klemme = (g) => { g.von = Math.max(0, g.von); g.bis = Math.min(film, g.bis); return g }
  szene.ablauf = szene.ablauf.map(klemme).filter(da)
  for (const o of Object.values(szene.objekte)) o.tags = o.tags.map(klemme).filter(da)
  for (const [id, e] of Object.entries(szene.effekte)) if (ende(e) <= 1e-6 || e.start >= film - 1e-6) delete szene.effekte[id]
}
