// Overall plan and stage plan. The plan says what happens in the scene and what has to stand there before.
// The stage plan says which stage gets to know what. Pure functions without Three.js, runs in Node and in the browser.
import { filmzeit } from '../engine/dynamik.js'
import { ende, weit } from './effekte.js'
import { MASSE } from './formen.js'

/** Stages in order, named as in python/kette.py. The one LTX pass paints everything the base knows, effects and their light too. The late stage "effekte" exists only in the profile voll. */
export const STUFEN = ['umwelt', 'oberflaeche', 'menschen', 'effekte', 'ton']
/** These paint the base. What is not listed here they do not know. */
export const GRUND = ['umwelt', 'oberflaeche', 'menschen']
const SCHALL = 1 // s: its sound still starts this long after an effect
const nenne = (l) => l.map((x) => `"${x}"`).join(', ')
const s2 = (t) => t.toFixed(2)

/** "stufe": name or list. Returns the stages in order, or undefined if nothing is set. */
export function liesStufe(x, wo, fehler, erlaubt) {
  if (x === undefined) return undefined
  const l = Array.isArray(x) ? x : [x]
  if (!l.length || !l.every((n) => erlaubt.includes(n))) { fehler.push(`${wo}.stufe: ${erlaubt.join(' | ')}, one or a list`); return undefined }
  return STUFEN.filter((n) => l.includes(n))
}
const TEXTSTUFEN = { look: [...GRUND, 'effekte'], handlung: [...GRUND, 'effekte'], ton: ['umwelt', 'ton'] }
/** Which stages a text of this kind may have. */
export const textStufen = (art) => TEXTSTUFEN[art] ?? STUFEN
/** Unset, the base paints the effect. A set "umwelt" also means: all base image stages know it. */
export const effektStufen = (gesetzt) => !gesetzt ? [...GRUND] : STUFEN.filter((n) => gesetzt.includes(n) || (gesetzt.includes('umwelt') && GRUND.includes(n)))

/** Does the base not paint this effect yet? */
export const spaet = (e) => !e.stufen?.includes('umwelt')
/** Late effects: without the profile voll they are missing in the video. */
export const fehltNoch = (szene) => Object.values(szene.effekte ?? {}).filter(spaet).map((e) => e.id)

/** Marks on every text which stages read it. Unset, the base reads look and action, and a sound belongs to the effect it starts with. All times on one clock. */
export function verteile({ ablauf, objekte, effekte }) {
  // Otherwise LTX would read "explosion" from frame 0 on, because sounds are in the text without a time
  const fenster = Object.values(effekte).map((e) => [e.start - 0.25, ende(e) + SCHALL])
  const eins = (g) => { g.stufen = g.stufe !== undefined ? STUFEN.filter((n) => [g.stufe].flat().includes(n)) : g.art !== 'ton' ? GRUND : fenster.some(([a, b]) => g.von >= a && g.von <= b) ? ['ton'] : ['umwelt'] }
  ablauf.forEach(eins)
  for (const o of Object.values(objekte)) o.tags.forEach(eins)
}

// ---------- Overall plan ----------

export const PLANFELDER = ['was', 'wann', 'quelle', 'effekte', 'reaktion', 'dahinter', 'danach']
const NACHHER = ['bleibt', 'weg']

/** "plan": list of events. Names are checked, times read, a stack counts with all its parts. */
export function pruefePlan(roh, { fehler, felder, inZeit, objekte, effekte }) {
  if (roh === undefined) return []
  if (!Array.isArray(roh) || roh.length > 12) { fehler.push('plan: list of at most 12 events'); return [] }
  const da = Object.keys(objekte ?? {})
  const zeiten = roh.map((p, i) => {
    const wo = `plan[${i}]`
    if (!felder(p, 'plan', wo)) return null
    if (typeof p.was !== 'string' || !p.was.trim()) fehler.push(`${wo}.was: one sentence on what happens. It goes to no model`)
    if (p.wann === undefined) fehler.push(`${wo}.wann: time or moment`)
    return p.wann === undefined ? 0 : inZeit(p.wann, `${wo}.wann`)
  })
  // If not stated, an effect belongs to the event nearest in time, unless another one names it
  const passt = (e, t) => t !== null && e.start >= t - 0.1 - 1e-6 && e.start <= t + 1.5 + 1e-6, genannt = new Set(roh.flatMap((p) => [p?.effekte ?? []].flat()))
  const offen = (wann) => Object.values(effekte).filter((e) => passt(e, wann) && !genannt.has(e.id) && !zeiten.some((t, j) => roh[j]?.effekte === undefined && passt(e, t) && Math.abs(e.start - t) < Math.abs(e.start - wann) - 1e-6)).map((e) => e.id)
  return roh.map((p, i) => {
    const wo = `plan[${i}]`, wann = zeiten[i]
    if (wann === null) return null
    const namen = (k, alle, sonst) => {
      if (p[k] === undefined) return sonst
      return [p[k]].flat().flatMap((id) => {
        if (alle.includes(id)) return [id]
        const stapel = alle.filter((x) => typeof id === 'string' && x.startsWith(id) && /^\d+$/.test(x.slice(id.length)))
        if (!stapel.length) fehler.push(`${wo}.${k}: "${id}" does not exist`)
        return stapel
      })
    }
    const eigene = namen('effekte', Object.keys(effekte), offen(wann))
    const danach = p.danach === undefined ? null : NACHHER.includes(p.danach) ? p.danach : namen('danach', da, [])
    return { was: p.was, wann, quelle: namen('quelle', da, [...new Set(eigene.map((id) => effekte[id]?.an).filter(Boolean))]), effekte: eigene, reaktion: namen('reaktion', da, []), dahinter: namen('dahinter', da, null), danach, ...(Array.isArray(p.quelle) && !p.quelle.length ? { ohneQuelle: true } : {}) }
  }).filter(Boolean)
}

/** The same plan for a shot in which these objects and effects are missing. da: what remains. A stack is missing only when all its parts are. */
export const planOhne = (plan, ohne, effekte = [], da = []) => {
  const teil = (id, n) => typeof id === 'string' && n.startsWith(id) && /^\d+$/.test(n.slice(id.length)), fehlt = (id) => ohne.includes(id) || (!da.includes(id) && ohne.some((n) => teil(id, n)) && !da.some((n) => teil(id, n)))
  return plan.map((p) => p && typeof p === 'object' ? Object.fromEntries(Object.entries(p).map(([k, v]) => { const weg = k === 'effekte' ? (id) => effekte.includes(id) : ['quelle', 'reaktion', 'dahinter', 'danach'].includes(k) ? fehlt : () => false; return [k, Array.isArray(v) ? v.filter((x) => !weg(x)) : weg(v) ? [] : v] })) : p)
}
/** For a shot with a window only the events it shows remain. Times are already film time. */
export const planImFenster = (plan, dauer, effekte) => plan.map((p) => ({ ...p, effekte: p.effekte.filter((id) => effekte[id]) })).filter((p) => (p.wann > -1e-6 && p.wann < dauer) || p.effekte.length)

// What is listed here has an inside that you see when it breaks open
const HUELLE = /\b(walls?|house|building|fa[cç]ade|roof|ceiling|door|gate|windows?|hull|cabin|container|shed|tent|garage|barn|tower|bunker|vault|wand|haus|dach|tuer|tor|fenster|decke|halle)\b/i
const ORTSANGABE = /\s(against|near|beside|next to|behind|in front of|by|on|under|at|inside|outside|in|along|from|towards?|an|neben|vor|hinter|unter|auf|bei)\s.*$/i // "a drum leaning against the wall" is not a wall
const alsWorte = (id, o) => [id, o.form, o.kulisse, ...o.tags.filter((g) => g.art === 'look').map((g) => g.text.replace(ORTSANGABE, ''))].filter(Boolean).join(' ').replace(/[_.\d]+/g, ' ')
const LICHTWORT = /\b(overcast|cloudy|sun\w*|dusk|dawn|twilight|night|midday|noon|afternoon|morning|evening|daylight|moonlight|moonlit|neon|lamps?|lamplight|candle\w*|golden hour|streetlights?|floodlights?|fluorescent|dim|dark|bright|backlit|light(ing)?)\b/i
const mensch = (o) => o.form === 'skelett' || /^person\./.test(o.form)
const plotz = (e) => e.start > 1e-6 && (e.art === 'licht' ? e.anstieg + e.halten < 0.6 : e.anstieg <= 1) // starts in the middle of the shot

/** From when on it is there, on the clock of the action. What bursts is invisible until then. */
const abWann = (o) => Math.max(o.von ?? 0, o.schwarm?.art === 'bersten' ? o.schwarm.start ?? 0 : 0)
/** Meters from a point to the box of the object, in the plane. */
function abstand(ort, o) {
  const [, b, tief] = o.kulisse ? [0, o.mass?.[0] ?? 0, 2 * (o.mass?.[2] ?? 0)] : MASSE[o.form] ?? [0, 0, 0], g = [o.groesse ?? 1].flat(), w = (o.blick ?? 0) * Math.PI / 180, x = ort[0] - o.ort[0], z = ort[2] - o.ort[2]
  const quer = Math.abs(x * Math.cos(w) - z * Math.sin(w)) - b * g[0] / 2, laengs = Math.abs(x * Math.sin(w) + z * Math.cos(w)) - tief * (g[2] ?? g[0]) / 2
  return Math.hypot(Math.max(0, quer), Math.max(0, laengs))
}

/** Does it really move in 3D shortly after t? t on the clock of the action, film the same moment on the clock of the film: paths run on one, texts on the other. */
function reagiert(o, t, film) {
  const drin = (x) => x > t - 0.15 && x < t + 2.5, wege = o.marken ?? o.weg ?? []
  if (o.physik || o.neige || o.bewegung || o.schwarm?.art === 'scheu' || (o.schwarm?.art === 'bersten' && drin(abWann(o)))) return true
  if (mensch(o) && wege.length > 1 && o.tags.some((g) => g.art === 'handlung' && g.von > film - 0.15 && g.von < film + 2.5)) return true // whoever is on the way is moved by Kimodo according to the text
  if (wege.length > 1 && wege.some((w) => drin(w.t) || (w.halten && drin(w.t + w.halten)))) return true
  return Array.isArray(o.schaut) && o.schaut.some((s) => drin(s.t))
}

/** Is the scene prepared for what comes later? messungen: stage measurements, see befunde() in pruefung.js. sichtbar: [von, bis] of the shot, what the film shows of it. */
export function planBefunde(szene, messungen, sag, sichtbar = [0, szene.dauer]) {
  const [ab, bis] = sichtbar, halb = 0.5 / (szene.fps ?? 24), teil = !!szene.fenster || ab > halb || bis < szene.dauer - halb // one of several shots: what is missing here may be shown by another one
  const plan = szene.plan ?? [], effekte = szene.effekte ?? {}, O = szene.objekte, uhr = (p) => p.handlung ?? p.wann
  const zeigt = (m, id) => { const r = m.objekte[id]; return !!r && (r.bild > 0.001 || Object.values(r.verdeckt ?? {}).some((x) => x > 0)) } // behind dust it is still in the image of the base
  const bei = (t) => messungen.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)
  for (const [i, p] of plan.entries()) {
    if (p.wann >= bis - halb) continue // only happens after the cut
    const wo = `plan[${i}]`, warne = (t) => sag('warnung', 'plan', wo, `${s2(p.wann)} s: ${t}`), rate = (t) => sag('hinweis', 'plan', wo, `${s2(p.wann)} s: ${t}`), hier = teil ? rate : warne
    const vorher = messungen.filter((m) => m.t < p.wann - 0.04), nachher = messungen.filter((m) => m.t > p.wann + 0.04), formen = p.effekte.map((id) => effekte[id]).filter((e) => e && e.art !== 'licht')
    for (const id of p.quelle) {
      const o = O[id]
      if (abWann(o) > uhr(p) - 0.2) warne(`"${id}" is only there from ${s2(abWann(o))} s. Whatever something comes out of stands there before`)
      else if (p.wann > 0.3 && vorher.length && !vorher.some((m) => zeigt(m, id))) hier(`"${id}" is ${teil ? 'not visible in this shot beforehand. Another one should show it, else the effect comes' : 'not visible in any frame beforehand, the effect then comes'} out of nowhere${teil ? '' : '. Change the camera or the location'}`)
      if (o.weg?.length || o.an || o.physik) continue
      for (const e of formen) if (!e.an && !weit(e)) { const fern = abstand(e.ort, o); if (fern > Math.max(1.5, e.radius[1])) warne(`"${e.id}" starts ${fern.toFixed(1)} m away from "${id}"`) }
    }
    const ortlos = formen.filter((e) => !weit(e))
    if (!p.quelle.length && !p.ohneQuelle && ortlos.length) rate(`what does ${nenne(ortlos.map((e) => e.id))} come out of? "quelle": the object that already stands there. If it comes from outside, e.g. from the sky: "quelle": []`)
    for (const id of p.reaktion) if (!reagiert(O[id], uhr(p), p.wann)) warne(`"${id}" should react but does not move there in 3D. A text alone is not enough: ${mensch(O[id]) ? '"weg" with a pose shortly after, e.g. "… | ' + s2(uhr(p) + 0.3) + ' ducken"' : '"weg" with "kippen" or "rollen", or "physik"'}`)
    const stumm = Object.keys(O).filter((id) => mensch(O[id]) && !O[id].schwarm && !O[id].gefuellt && !p.reaktion.includes(id) && !p.quelle.includes(id) && nachher.some((m) => (m.objekte[id]?.bild ?? 0) > 0.02))
    if (stumm.length && p.effekte.some((id) => effekte[id] && plotz(effekte[id]))) rate(`${nenne(stumm)} in frame but not listed under "reaktion"`)
    for (const id of p.dahinter ?? []) if (nachher.length && !nachher.some((m) => zeigt(m, id))) hier(`"${id}" is ${teil ? 'not visible in this shot afterwards either. Does another one show it' : 'never visible afterwards either. Does what stands in front disappear ("bis") and does the camera look in'}?`)
    if (!p.danach) { if (p.quelle.length) rate(`"danach" missing: what becomes of ${nenne(p.quelle)}? "bleibt", "weg" or the name of what lies there then`) } else if (p.danach !== 'bleibt') {
      const auf = p.quelle.filter((id) => HUELLE.test(alsWorte(id, O[id])))
      if (!p.dahinter && !auf.length && p.quelle.length) rate(`${nenne(p.quelle)} opens or disappears: does anything show inside or behind it? Then build it now and list it under "dahinter", else "dahinter": []`)
      if (auf.length && !p.dahinter?.length) (p.dahinter ? rate : warne)(`${nenne(auf)} opens, nothing is planned behind it. ${p.dahinter ? '"dahinter": [] is only right if really nothing is seen then. Else build rooms' : 'Build now what is seen then (rooms'}, furniture, beams, pipes${p.dahinter ? '' : ')'} ${p.dahinter ? 'now and list them' : 'and list it'} under "dahinter"`)
      for (const id of p.quelle) {
        const o = O[id], weg = o.bis
        if (weg === undefined) { if (!o.physik) warne(`"${id}" should be ${p.danach === 'weg' ? 'gone' : 'replaced'} afterwards but has no "bis"`); continue }
        if (Array.isArray(p.danach)) for (const n of p.danach) if (Math.abs(abWann(O[n]) - weg) > 0.06) warne(`"${n}" replaces "${id}" but starts at ${s2(abWann(O[n]))} s instead of ${s2(weg)} s`)
        const t = szene.zeitkurve ? filmzeit(szene.zeitkurve, weg) : weg, m = messungen.length && bei(t), r = m && Math.abs(m.t - t) < 0.3 ? m.objekte[id] ?? {} : null, mehr = Array.isArray(p.danach) ? p.danach.map((n) => m.objekte?.[n]) : []
        if (t <= ab + halb || t >= bis - halb) continue // is at the cut or behind it, nobody sees the swap
        const frei = Math.max(...[r, ...mehr].filter((x) => x && x.bild > 0.001).map((x) => 1 - Object.values(x.verdeckt ?? {}).reduce((a, b) => a + b, 0)), 0)
        if (r && frei > 0.1) warne(`the swap of "${id}" at ${s2(t)} s is ${Math.round(100 * frei)} % in open view. Put it on a cut or on a moment where something stands in front`)
      }
    } else for (const id of p.quelle) if (O[id].bis !== undefined) warne(`"${id}" should stay but disappears at ${s2(O[id].bis)} s`)
  }
  // What sets in suddenly and is in no plan
  const genannt = new Set(plan.flatMap((p) => p.effekte)), offen = Object.values(effekte).filter((e) => plotz(e) && !genannt.has(e.id)).sort((a, b) => a.start - b.start)
  if (offen.length) {
    const t = offen[0].start, ort = offen.find((e) => e.art !== 'licht' && !weit(e))?.ort, nah = ort && Object.keys(O).filter((id) => !O[id].kulisse && !O[id].gefuellt && !mensch(O[id])).sort((a, b) => Math.hypot(O[a].ort[0] - ort[0], O[a].ort[2] - ort[2]) - Math.hypot(O[b].ort[0] - ort[0], O[b].ort[2] - ort[2]))[0]
    sag('hinweis', 'plan', offen.map((e) => e.id).join(', '), `sets in at ${s2(t)} s and is in no plan. Suggestion: "plan": [{"was": "…", "wann": ${offen[0].handlung ? s2(offen[0].handlung.start) : s2(t)}, ${nah ? `"quelle": "${nah}", ` : ''}"effekte": [${nenne(offen.map((e) => e.id))}], "reaktion": [${nenne(Object.keys(O).filter((id) => mensch(O[id]) && !O[id].schwarm && !O[id].gefuellt).slice(0, 4))}], "dahinter": [], "danach": "bleibt"}]`)
  }
  for (const e of Object.values(effekte)) if (e.art === 'licht' && !e.text) sag('hinweis', 'plan', 'effekte.' + e.id, 'light without "text". A model paints it: say where it comes from, its colour and what it falls on, e.g. "a hard orange flash from behind lights the side of her face and the wet concrete"')
  if ((plan.length || Object.values(effekte).some((e) => e.art === 'licht')) && !szene.licht && !LICHTWORT.test(szene.stil + ' ' + szene.ort)) sag('warnung', 'plan', 'licht', 'base light missing: set "licht", e.g. "bedeckt"')
}

// ---------- Telltale words ----------

export const SACHEN = {
  Explosion: /\b(explo(de[sd]?|ding|sions?|sive)|blasts?|blasting|detonat\w+|fireballs?|shock ?waves?|bl(ow|ew|own|ows|owing) up)\b/i,
  Feuer: /\b(fires?(?![- ](hydrant|escape|truck|engine|station|fighter|alarm|extinguisher|door|exit|brigade|red))|flames?|flaming|ablaze|blaz(e|es|ing)|burning|embers?)\b/i,
  Rauch: /\b(smok(e|es|ing|y)(?![- ](gr[ae]y|detector|alarm|colou?red|blue))|fumes)\b/i,
  Staub: /\b(dust(?![- ](jacket|cover|colou?red|grey|gray))|debris|shrapnel)\b/i,
  Nebel: /\b(fog(gy)?|mist(y)?|haz(e|y))\b/i,
  Regen: /\b(rain(s|ing|y|drops?|fall)?(?![- ](jacket|coat|boots?|barrel|gutter|pipe))|downpour|drizzl\w+)\b/i,
  Schnee: /\b(snow(ing|fall|flakes?|storm|s)?(?![- ](boots?|jacket|covered|white|plough|plow|shovel))|blizzard)\b/i,
  Funken: /\bsparks?\b/i,
  Dampf: /\b(steam(ing)?|vapou?r)\b/i,
  Wasser: /\b(splash(es|ing)?|sprays?|spraying|flood(s|ing)?|gush(es|ing)?|spurt(s|ing)?|torrents?)\b/i,
  Teilchen: /\b(confetti|petals|bubbles|feathers|ash(es)?|pollen|sand ?storm|swarm(s|ing)?)\b/i,
  Blitz: /\b(lightning|flash(es)?|flashing)(?![- ]?(light|drive))\b/i
}
const EN = { Explosion: 'explosion', Feuer: 'fire', Rauch: 'smoke', Staub: 'dust', Nebel: 'fog', Regen: 'rain', Schnee: 'snow', Funken: 'sparks', Dampf: 'steam', Wasser: 'water', Teilchen: 'particles', Blitz: 'a flash' }
const FRUEH = 0.3 // s: what starts this early counts as there from the beginning
/** Base texts that name something arriving only later. A model reading it paints it itself, mostly from the start. */
export function verraten(szene) {
  const effekte = Object.values(szene.effekte ?? {}), e = effekte.filter(spaet), eigen = (x) => [x.text, ...Object.values(x.verlauf ?? {})]
  const spaete = [...e.flatMap(eigen), ...[...szene.ablauf, ...Object.values(szene.objekte).flatMap((o) => o.tags)].filter((g) => g.art !== 'ton' && !g.stufen?.some((n) => GRUND.includes(n))).map((g) => g.text)].filter(Boolean).join(' . ')
  const texte = [['stil', { text: szene.stil }], ['ort', { text: szene.ort }], ...szene.ablauf.map((g, i) => [`ablauf[${i}]`, g]), ...Object.entries(szene.objekte).flatMap(([id, o]) => [...(o.besetzung ? [[id, { text: o.besetzung }]] : []), ...o.tags.map((g) => [id, g])])]
    .filter(([, g]) => g.text && g.stufe === undefined && (!g.stufen || g.stufen.some((n) => GRUND.includes(n))))
  const gemeldet = new Set(), aus = []
  const melde = (wo, g, n, r, satz) => {
    const wort = r.exec(g.text)?.[0], merk = n + '|' + g.text
    if (!wort || gemeldet.has(merk)) return
    gemeldet.add(merk); aus.push({ stufe: 'warnung', art: 'fahrplan', wo, text: `"${wort}" in "${g.text.slice(0, 80)}" ${satz}` })
  }
  // Only a later stage paints it
  for (const [n, r] of Object.entries(SACHEN)) if (r.test(spaete) || (n === 'Blitz' && e.some((x) => x.art === 'licht' && x.anstieg + x.halten < 0.6))) {
    for (const [wo, g] of texte) melde(wo, g, n, r, `is already read by the base stages, but ${EN[n]} comes only later. Describe the consequence instead of the thing ("wet asphalt" instead of "rain"), or drop "stufe" on the effect`)
  }
  // The single pass paints it, but it only starts in the middle of the shot
  for (const [n, r] of Object.entries(SACHEN)) {
    const start = Math.min(...effekte.filter((x) => !spaet(x) && eigen(x).some((t) => t && r.test(t))).map((x) => x.start))
    if (start === Infinity || start <= FRUEH) continue
    for (const [wo, g] of texte) {
      const von = g.art === 'ton' ? 0 : g.von ?? 0 // Sounds are in the text without a time
      if (von < start - FRUEH) melde(wo, g, n, r, `holds from ${s2(von)} s, but ${EN[n]} comes only from ${s2(start)} s. Else LTX paints it from the start. Describe the consequence instead of the thing ("wet asphalt" instead of "rain") or give the text a time`)
    }
  }
  return aus
}

// ---------- Schedule ----------

/** Lines for "pruefe": what each stage gets and what it does not learn. Empty if there is nothing to split. */
export function fahrplanZeilen(szene) {
  const effekte = Object.values(szene.effekte ?? {}), alle = [...szene.ablauf, ...Object.values(szene.objekte).flatMap((o) => o.tags)], plan = szene.plan ?? []
  if (!effekte.length && !plan.length && !alle.some((g) => g.stufe !== undefined)) return []
  const zeit = (e) => `${e.id} (${s2(Math.max(0, e.start))} to ${s2(Math.min(szene.dauer, ende(e)))} s)`, texte = (n) => alle.filter((g) => g.stufen?.includes(n)), malt = effekte.filter((e) => !spaet(e)), spaete = effekte.filter((e) => e.stufen?.includes('effekte')), nie = effekte.filter(spaet)
  const satz = (g) => `"${g.text}" from ${s2(Math.max(0, g.von))} s`, fehlt = (n) => ({ effekte: ' (only with profile voll)', ton: ' (Claude does this afterwards)' })[n], aus = plan.map((p) => `PLAN ${p.wann < -1e-6 ? 'before this shot' : s2(p.wann) + ' s'}: ${p.was} | there before: ${p.quelle.join(', ') || '?'} | reacts: ${p.reaktion.join(', ') || 'nobody'}${p.dahinter?.length ? ' | behind: ' + p.dahinter.join(', ') : ''} | afterwards: ${[p.danach ?? '?'].flat().join(', ')}`)
  const still = (n) => texte(n).filter((g) => g.art !== 'ton'), gleich = GRUND.every((n) => still(n).length === still(GRUND[0]).length && still(n).every((g) => g.stufen.includes(GRUND[0])))
  for (const n of gleich ? [GRUND] : GRUND.map((x) => [x])) aus.push(`STAGE ${n.join(', ')}: location, base light, ${still(n[0]).length} texts${malt.length ? ', already paints ' + malt.map(zeit).join(', ') : ''}${nie.length ? '. Image, depth and outlines without ' + nie.map((e) => e.id).join(', ') : ''}`)
  if (spaete.length || texte('effekte').length) aus.push(`STAGE effekte${fehlt('effekte')}: ${[...spaete.map((e) => zeit(e) + (e.stufen.includes('umwelt') ? ' refine' : '')), ...texte('effekte').map(satz)].join(', ')}${spaete.some((e) => e.art === 'licht') ? '. Where the light falls the engine only hints at, the model paints it' : ''}`)
  if (texte('ton').length) aus.push(`STAGE ton${fehlt('ton')}: ${texte('ton').map(satz).join(', ')}`)
  return aus
}
