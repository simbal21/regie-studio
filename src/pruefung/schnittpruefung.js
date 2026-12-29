// Editing and motion in numbers: what feels sluggish, what stays the same too long, which cut has no reason. Pure functions on measurements.
import { ende } from '../szene/effekte.js'

const f = (x, n = 1) => x.toFixed(n)
const mittel = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)

/** How fast the story is told. laenge: usual shot length [from, to] in s, gleich: how long a view may stand at most.
 *  Motion, measured on 254 shots of real film (Charade, McLintock, Tears of Steel, Netflix test material): summe = camera + own motion in frame widths per s, flaeche = share of the frame that moves by itself. [lower limit, usual]
 *  ruhig, erzaehlend: lower quarter and middle. treibend: middle and upper quarter of the action scenes, werbung in between. */
export const RHYTHMEN = {
  ruhig: { laenge: [2.7, 7], gleich: 5, summe: [0.04, 0.06], flaeche: [0.03, 0.07] },
  erzaehlend: { laenge: [2, 5], gleich: 3.2, summe: [0.05, 0.1], flaeche: [0.06, 0.16] },
  treibend: { laenge: [0.8, 3.5], gleich: 1.8, summe: [0.28, 0.48], flaeche: [0.17, 0.25] },
  werbung: { laenge: [0.4, 1.6], gleich: 1.2, summe: [0.15, 0.28], flaeche: [0.12, 0.2] }
}
const WILD = 2 // frame widths per s over half the shot: in the fastest tenth of real action scenes one measures 0.9

/** Motion budget of a shot from the stage's flussreihe(): mean over time, spitze = fastest tenth. Areas as share of the frame. */
export function budget(reihe) {
  const l = reihe.map((x) => x.budget).filter(Boolean); if (!l.length) return null
  const teil = (k) => ({ tempo: mittel(l.map((x) => x[k][0])), flaeche: mittel(l.map((x) => x[k][1])) }), summen = l.map((x) => x.kamera + x.eigen[0]).sort((a, b) => a - b)
  return { kamera: mittel(l.map((x) => x.kamera)), eigen: teil('eigen'), figuren: teil('figuren'), dinge: teil('dinge'), hinten: teil('hinten'), summe: mittel(summen), mitte: summen[summen.length >> 1], spitze: summen[Math.floor(0.9 * (summen.length - 1))] }
}
const p = (x) => f(x * 100, x < 0.1 ? 1 : 0)
export const budgetText = (b, rhythmus) => { const z = RHYTHMEN[rhythmus]; return `MOTION BUDGET (${rhythmus}) speed ${p(b.summe)} % of frame width per s (target from ${p(z.summe[0])}, typical ${p(z.summe[1])}): camera ${p(b.kamera)}, figures ${p(b.figuren.tempo)}, things ${p(b.dinge.tempo)}, background ${p(b.hinten.tempo)} · moving area ${p(b.eigen.flaeche)} % of the frame (from ${p(z.flaeche[0])}, typical ${p(z.flaeche[1])}): figures ${p(b.figuren.flaeche)}, things ${p(b.dinge.flaeche)}, background ${p(b.hinten.flaeche)}` }

/** Share of the frame that effects fill on average over the shot: the video model paints dust, smoke and fire moving. wirkung: measurements from the stage's messeEffekte(). */
export const wirbel = (szene, wirkung) => Math.min(1, Object.entries(szene.effekte ?? {}).filter(([, e]) => e.art !== 'licht').reduce((s, [id, e]) => {
  const von = Math.max(0, e.start), bis = Math.min(szene.dauer, ende(e)), l = wirkung.filter((m) => m.t >= von - 1e-6 && m.t <= bis + 1e-6).map((m) => m.effekte[id] ?? 0); return s + mittel(l) * Math.max(0, bis - von) / szene.dauer
}, 0))
/** Too little (or unreadably much) motion for the chosen mood, with the sum of what is missing. messung: one stage measurement from the middle. effekte: see wirbel() */
export function traege(szene, b, rhythmus, messung, sag, effekte = 0) {
  const ziel = RHYTHMEN[rhythmus]; if (!b || !ziel) return
  const breite = messung?.fluss?.breite || 4, tot = b.eigen.flaeche + effekte < ziel.flaeche[0], langsam = b.summe < ziel.summe[0] && effekte < ziel.flaeche[0], rat = []
  if (langsam) {
    const wer = Object.entries(szene.objekte).find(([, o]) => /^(skelett$|person\.|animal\.)/.test(o.form) && !o.schwarm)?.[0], mal = ziel.summe[1] / Math.max(b.summe, 0.005)
    rat.push(`${wer ? `"${wer}"` : 'the subject'} ${mal <= 3 ? f(mal) + 'x faster or closer' : `doing something big and fast (arm moving 60 cm in 0.3 s = ${p(2 / breite)})`}`, `move the camera sideways at ${f((ziel.summe[1] - b.summe) * breite)} m/s or pass close by something`)
  }
  if (tot) {
    const fehlt = ziel.flaeche[1] - b.eigen.flaeche
    if (b.figuren.flaeche > 0.005 && b.figuren.flaeche < ziel.flaeche[1] / 2) rat.push(`figure ${f(Math.min(3, Math.sqrt((b.figuren.flaeche + fehlt) / b.figuren.flaeche)))}x larger in frame`)
    if (b.hinten.flaeche < ziel.flaeche[0] / 3) rat.push('everything at the back stands still: passers-by, traffic, cloth in the wind ("schwarm", "wind") or lead the camera past it')
    if (b.dinge.flaeche < ziel.flaeche[0] / 3) rat.push('something moving close to the lens (passer-by, curtain, vehicle)')
  }
  if (rat.length) sag('warnung', 'traege', 'szene', `${langsam ? `speed ${p(b.summe)} instead of ${p(ziel.summe[1])} % of frame width per s` : ''}${langsam && tot ? ', ' : ''}${tot ? `only ${p(b.eigen.flaeche)} instead of ${p(ziel.flaeche[1])} % of the frame moves` : ''} (real film, "${rhythmus}"). Suggestion: ${rat.join('; ')}`)
  if (b.mitte > WILD) sag('hinweis', 'unlesbar', 'szene', `${p(b.mitte)} % of frame width per s over half the shot, no eye can follow that (real action: around ${p(ziel.summe[1])}, peaks 90). Farther away, a longer lens at a distance, or a calm hold for face and hands`)
}

// ---------- Edit across the whole film ----------

/** How the main figure sits in frame over time: size (share of frame height), camera side in degrees, on-screen direction (m/s, + = right). Measured per shot during the check. */
export function ansicht(szene, messungen, reihe, kameras) {
  const wert = (id) => mittel(messungen.map((m) => m.objekte[id]?.bild ?? 0)), da = Object.entries(szene.objekte).filter(([id, o]) => !o.schwarm && !/^(env\.|kulisse$)/.test(o.form) && wert(id) > 0.003)
  const wahl = [(o) => o.tags.some((g) => g.muss && g.art !== 'ton'), (o) => /^(person|animal)\.|^skelett$/.test(o.form), () => true].map((ok) => da.filter(([, o]) => ok(o))).find((l) => l.length); if (!wahl) return null
  const motiv = wahl.sort(([a], [b]) => wert(b) - wert(a))[0][0]
  const istMensch = (id) => /^(person\.|skelett$)/.test(szene.objekte[id].form), hoch = (r) => r?.bild > 0.002 ? (r.kopf ? r.kopf * 7 : r.hoch) || 0 : 0
  return { motiv, mensch: istMensch(motiv),
    nah: messungen.map((m) => ({ t: m.t, mal: Object.fromEntries(da.map(([id]) => [id, hoch(m.objekte[id]) / (istMensch(id) ? 1.4 : 0.5)])) })), // from 1 on it is close: a person from medium shot, a thing from half the frame height
    lage: messungen.map((m) => { const r = m.objekte[motiv]; return r.bild > 0.002 ? { t: m.t, hoch: r.kopf ? r.kopf * 7 : r.hoch, seite: r.seite } : null }).filter((x) => x?.hoch),
    lauf: reihe.map((x, i) => { const p = kameras[i]?.pan ?? 0; return (x.motivweg[0] * Math.cos(p) - x.motivweg[1] * Math.sin(p)) * szene.fps }) }
}
const winkel = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180)
/** Findings on the edit. teile: [{id, von, bis (s within the shot), rhythmus, uhr, uebergang, ansicht, gemeint?: names its camera points at}] in film order. */
export function schnittBefunde(teile) {
  const aus = [], lang = teile.map((x) => x.bis - x.von)
  teile.forEach((b, i) => {
    const { gleich } = RHYTHMEN[b.rhythmus], l = b.ansicht?.lage.filter((x) => x.t >= b.von - 0.05 && x.t <= b.bis + 0.05) ?? []
    if (lang[i] > gleich && l.length > 1) {
      const h = l.map((x) => x.hoch), s = Math.max(...l.map((x) => winkel(x.seite, l[0].seite)))
      if (Math.max(...h) / Math.min(...h) < 1.4 && s < 25) aus.push(`zu-lang [${b.id}] ${f(lang[i])} s of the same view (${b.rhythmus} holds ${f(gleich)} s). Split it: same action, at ${f(b.von + lang[i] / 2)} s cut to another size or 40° further round, or bring the camera clearly closer`)
    }
    const a = teile[i - 1]; if (!a?.ansicht || !b.ansicht || b.uebergang.art !== 'schnitt' || a.ansicht.motiv !== b.ansicht.motiv || (a.uhr?.szene ?? null) !== (b.uhr?.szene ?? null)) return
    const vor = a.ansicht.lage.findLast((x) => x.t <= a.bis + 0.05), nach = b.ansicht.lage.find((x) => x.t >= b.von - 0.05); if (!vor || !nach) return
    const mal = Math.max(vor.hoch, nach.hoch) / Math.min(vor.hoch, nach.hoch), grad = winkel(vor.seite, nach.seite)
    if (mal < 1.3 && grad < 30) aus.push(`springt [${a.id} -> ${b.id}] almost the same view (size ${f(mal)}x, ${f(grad, 0)}° different): looks like a mistake. Cut only from 1.5x the size or 30° different, otherwise do not cut`)
    const zug = (l, von, n) => mittel(l.slice(Math.max(0, von), Math.max(0, von) + n)), va = zug(a.ansicht.lauf, Math.round(a.bis * a.fps) - 8, 7), vb = zug(b.ansicht.lauf, Math.round(b.von * b.fps), 7)
    if (va * vb < 0 && Math.min(Math.abs(va), Math.abs(vb)) > 0.8) aus.push(`laufrichtung [${a.id} -> ${b.id}] "${b.ansicht.motiv}" moves ${va > 0 ? 'right' : 'left'} on screen first, then ${vb > 0 ? 'right' : 'left'}: looks like turning back. Put the camera on the other side of the path (side ${f(-nach.seite, 0)}°) or insert a frontal shot between`)
  })
  const leute = teile.filter((x) => x.ansicht?.mensch), spanne = (x, liste) => x.ansicht?.[liste].filter((l) => l.t >= x.von - 0.05 && l.t <= x.bis + 0.05) ?? [], hoch = (x) => Math.max(0, ...spanne(x, 'lage').map((l) => l.hoch))
  const nah = (x) => spanne(x, 'nah').some((l) => [x.ansicht.motiv, ...x.gemeint ?? []].some((id) => l.mal[id] >= 1)) // whom the camera means also counts if someone else stands in the back
  if (teile.length >= 3 && leute.length * 2 > teile.length && !teile.some(nah)) {
    const x = leute.reduce((a, b) => hoch(b) > hoch(a) ? b : a)
    aus.push(`nur-weit [film] "${x.ansicht.motiv}" fills at most ${f(hoch(x) * 100, 0)} % of frame height in all ${teile.length} shots: no face, no hand, never the thing itself. Split at the most important moment and show it close for 1 to 2 s, that costs almost nothing`)
  }
  if (teile.length >= 4) {
    const m = mittel(lang), streu = Math.sqrt(mittel(lang.map((x) => (x - m) ** 2))) / m, r = teile[0].rhythmus, [von, bis] = RHYTHMEN[r].laenge
    if (streu < 0.2) aus.push(`gleichmaessig [film] all shots about ${f(m)} s: no pulse. Get shorter before the climax, then let a long one stand`)
    if (teile.every((x) => x.rhythmus === r) && (m < von * 0.8 || m > bis)) aus.push(`rhythmus [film] ${f(m)} s per shot on average, "${r}" is ${f(von)} to ${f(bis)} s`)
  }
  return aus
}
