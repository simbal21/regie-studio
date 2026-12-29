// One action, many angles. "szenen" run on one clock, each shot is a time window of it with its own camera.
// Continuity comes for free: same bodies, same paths, same things at the same time.
import { zeitLeser } from './format.js'
import { kameraSatz, teilZiel } from './fahrten.js'
import { LAENGSTENS } from './fenster.js'
import { filmzeit, handlungszeit, zeitkurve } from '../engine/dynamik.js'

const ding = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const zahl = (x) => typeof x === 'number' && Number.isFinite(x)
const RISS = 0.2 // seconds per side

/**
 * Frames that are computed: the video model of the first stage requires 8k+1, what it still lacks at half frame rate is added by the chain (verlaengert in python/kette.py).
 * At least 25: "verschmelzen" needs 24 frames from each side, and nobody has compared shorter clips on the models yet. Dissolves lie within the n visible frames.
 */
export const gerechnet = (n) => Math.max(25, Math.ceil((n - 1) / 8) * 8 + 1)

const liste = (x) => x === undefined ? [] : Array.isArray(x) ? x : [x]
/** "handlung" of the scene and of the shot apply together. */
const beide = (a, b) => ding(a) && ding(b) ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, [...liste(a[k]), ...liste(b[k])]])) : b ?? a
/** "details" likewise: lists add, {"ersetzt": true} replaces. */
const ausstattung = (a, b) => ding(a) && ding(b) ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => {
  const x = a[k], y = b[k]
  if (x === undefined || y === undefined || ding(y)) return [k, y ?? x]
  return [k, ding(x) ? { ...x, texte: [...x.texte ?? [], ...y] } : [...x, ...y]]
})) : b ?? a

/** A shot as one line: "bis kamera | intent", e.g. "1.5 vorbei an laterne frau halbtotal tief | ...". bis: second or moment of the scene, also "von..bis", "ende" = end. */
export function zeile(text, nr) {
  const [vorn, ...rest] = text.split('|'), [zeit, ...kamera] = vorn.trim().split(/\s+/), [a, b] = zeit.split('..'), t = (x) => /^\d+(\.\d+)?$/.test(x) ? Number(x) : x, bis = b ?? a
  return { id: 's' + (nr + 1), ...(b !== undefined ? { von: t(a) } : {}), ...(bis === 'ende' ? {} : { bis: t(bis) }), kamera: kamera.join(' '), ...(rest.length ? { absicht: rest.join('|').trim() } : {}) }
}

/** Rewrites shots with "szene" into complete ones. fuehre: merging from film.js. Returns the film without "szenen". */
export function loeseSzenen(roh, fuehre, fehler) {
  roh = { ...roh, einstellungen: roh.einstellungen.map((e, i) => typeof e === 'string' ? zeile(e, i) : ding(e) && e.id === undefined && roh.szenen !== undefined ? { id: 's' + (i + 1), ...e } : e) }
  if (roh.szenen === undefined) {
    for (const e of roh.einstellungen) if (ding(e) && e.szene !== undefined) fehler.push(`einstellungen[${e.id}].szene: "szenen" missing in the film`)
    for (const e of roh.einstellungen) if (ding(e) && e.kuerzen !== undefined) fehler.push(`einstellungen[${e.id}].kuerzen: only with "szenen", here trim "von" and "bis"`)
    return roh
  }
  const { szenen, ...film } = roh, fps = roh.fps ?? 24
  if (!ding(szenen) || !Object.keys(szenen).length) { fehler.push('szenen: {Name: {sekunden, objekte, ...}}'); return film }
  const namen = Object.keys(szenen), lesen = {}
  for (const [n, s] of Object.entries(szenen)) {
    if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(n)) { fehler.push(`szenen."${n.slice(0, 60)}": a-z, 0-9, - and _ only, at most 48 characters`); continue } // becomes the folder name (bewegen.js)
    if (!ding(s)) { fehler.push(`szenen.${n}: must be an object`); continue }
    if (!zahl(s.sekunden) || s.sekunden <= 0 || s.sekunden > LAENGSTENS) fehler.push(`szenen.${n}.sekunden: length of the action, above 0 to ${LAENGSTENS}`)
  }
  if (fehler.length) return film
  let davor = null // {szene, bis} of the previous shot
  const einstellungen = roh.einstellungen.map((e, i) => {
    if (!ding(e)) return e
    const wo = `einstellungen[${typeof e.id === 'string' ? e.id : i}]`, name = e.szene === null ? null : e.szene ?? davor?.szene ?? namen[0]
    if (name === null) { davor = null; const { szene, ...rest } = e; if (e.kuerzen !== undefined) fehler.push(`${wo}.kuerzen: without a scene, trim with "von" and "bis"`); return rest }
    if (!Object.hasOwn(szenen, name ?? '')) { fehler.push(`${wo}.szene: ${name === undefined ? 'name one' : `"${name}" does not exist`} (${namen.join(', ')}; null = none)`); return e }
    const s = szenen[name], { szene: _, von: vonRoh, bis: bisRoh, sekunden, tempo, uebergang, kuerzen, ...eigen } = e, { sekunden: ganz, rhythmus, handlung, details, ...welt } = s
    lesen[name] ??= {}
    const zeit = zeitLeser({ ...(ding(s.momente) ? s.momente : {}), ...(ding(e.momente) ? e.momente : {}) }, fehler), vorn = fehler.length
    if (bisRoh !== undefined && sekunden !== undefined) fehler.push(`${wo}: "bis" or "sekunden", not both`)
    if (kuerzen !== undefined && !(Array.isArray(kuerzen) && kuerzen.length === 2 && kuerzen.every((x) => zahl(x) && x >= 0))) fehler.push(`${wo}.kuerzen: [seconds at the start, seconds at the end], from 0`)
    const von = vonRoh === undefined ? (davor?.szene === name ? davor.bis : 0) : zeit(vonRoh, wo + '.von')
    let bis = bisRoh !== undefined ? zeit(bisRoh, wo + '.bis') : sekunden !== undefined ? von + sekunden : ganz
    if (fehler.length > vorn) return e
    if (!(von >= 0 && bis > von && bis <= ganz + 1e-6)) { fehler.push(`${wo}: ${+von.toFixed(2)} to ${+(+bis).toFixed(2)} s does not fit scene "${name}" (0 to ${ganz} s)`); return e }
    davor = { szene: name, bis }
    // "tempo": 0.4 means the whole shot, a list single sections on the clock of the scene
    const abschnitte = zahl(tempo) ? (tempo === 1 ? undefined : [{ von: Math.max(0, von - 0.001), bis: Math.min(ganz, bis + 3 * Math.max(1, tempo)), faktor: tempo, rampe: 0 }]) : tempo
    let kurve = zeitkurve([])
    if (Array.isArray(abschnitte)) try {
      kurve = zeitkurve(abschnitte.map((a) => { const v = zeit(a.von ?? 0, wo + '.tempo.von'), b = zeit(a.bis ?? ganz, wo + '.tempo.bis'); return { von: v, bis: b, faktor: a.faktor, rampe: a.rampe ?? Math.min(0.15, (b - v) / 4) } }))
    } catch { fehler.push(wo + '.tempo: factor or list of sections') }
    const ab = filmzeit(kurve, von), n = Math.max(1, Math.round((filmzeit(kurve, bis) - ab) * fps)), m = gerechnet(n), schluss = handlungszeit(kurve, ab + (m - 1) / fps)
    const neu = { ...fuehre(welt, eigen), sekunden: ganz, fenster: [von, +schluss.toFixed(6)], ...(abschnitte ? { tempo: abschnitte } : {}), ...(n < m ? { bis: n / fps } : {}), ...(uebergang !== undefined ? { uebergang } : {}), ...(rhythmus !== undefined && eigen.rhythmus === undefined ? { rhythmus } : {}) }
    const h = beide(handlung, eigen.handlung), d = ausstattung(details, eigen.details)
    if (h !== undefined) neu.handlung = h
    if (d !== undefined) neu.details = d
    if (Array.isArray(s.ohne) && Array.isArray(eigen.ohne)) neu.ohne = [...new Set([...s.ohne, ...eigen.ohne])]
    const w = roh.welt?.objekte ?? {}, da = { ...w, ...Object.fromEntries(Object.entries(neu.objekte ?? {}).map(([id, x]) => [id, { ...w[id], ...x }])) }
    if (typeof neu.kamera === 'string') neu.kamera = kameraSatz(neu.kamera, (m) => Object.hasOwn(da, m) || !!teilZiel(m, da), fehler, wo + '.kamera')
    if (kuerzen && n / fps - kuerzen[0] - kuerzen[1] < 0.25) fehler.push(`${wo}.kuerzen: too little is left of ${(n / fps).toFixed(2)} s, at least 0.25 s`)
    Object.assign(neu, { uhr: { szene: name, von, bis }, ...(kuerzen ? { kuerzen: { ...(kuerzen[0] ? { von: kuerzen[0] } : {}), ...(kuerzen[1] ? { bis: n / fps - kuerzen[1] } : {}) } } : {}) })
    return neu
  })
  // Only now shorten: the cameras only know the full length, otherwise it would be a new shot and the video model would run once more
  return { ...film, einstellungen: verbinde(einstellungen, fps, fehler).map((e) => { if (!e?.uhr || !e.kuerzen) return e; const { kuerzen, ...rest } = e; return { ...rest, ...kuerzen, uhr: { ...rest.uhr, gekuerzt: true } } }) }
}

/** Transitions that arise from the motion itself: reissschwenk and verdeckung change end and start of the two cameras. */
export function verbinde(einstellungen, fps, fehler) {
  const aus = structuredClone(einstellungen)
  aus.forEach((b, i) => {
    const u = ding(b) ? b.uebergang : undefined, a = aus[i - 1]
    if (!ding(u) || !['reissschwenk', 'verdeckung'].includes(u.art)) return
    const wo = `einstellungen[${b.id}].uebergang`
    if (!ding(a)) return void fehler.push(wo + ': no shot before it')
    if (!ding(a.kamera) || !ding(b.kamera)) return void fehler.push(wo + ': both shots need a "kamera"')
    if (u.art === 'reissschwenk') {
      const grad = u.grad ?? 70, sek = u.dauer ?? 2 * RISS
      if (!zahl(grad) || Math.abs(grad) > 180 || !zahl(sek) || sek < 0.16 || sek > 1.5) return void fehler.push(wo + ': "grad" up to 180 (+ = to the right), "dauer" 0.16 to 1.5 s')
      a.kamera.raus = { grad, sekunden: sek / 2, ...(a.bis !== undefined ? { ende: a.bis } : {}) }
      b.kamera.rein = { grad, sekunden: sek / 2 }
    } else {
      const [vorn, dann] = Array.isArray(u.hinter) ? u.hinter : [u.hinter, u.hinter], d = u.dauer ?? 0.8
      if (typeof vorn !== 'string' || typeof dann !== 'string' || !zahl(d) || d < 0.3 || d > 4) return void fehler.push(wo + ': "hinter": object (or one each for end and start), "dauer" 0.3 to 4 s')
      const fahrten = (k) => k.art !== undefined ? [Object.fromEntries(Object.entries(k).filter(([n]) => !['halterung', 'staerke', 'rein', 'raus'].includes(n)))] : k.fahrten
      const fa = fahrten(a.kamera), fb = fahrten(b.kamera)
      if (!Array.isArray(fa) || !Array.isArray(fb)) return void fehler.push(wo + ': only with "art" or "fahrten", not with "schluessel"')
      const mit = (k, liste) => { const { halterung = 'handheld', staerke = 0.25, rein, raus } = k; return { halterung, staerke, ...(rein ? { rein } : {}), ...(raus ? { raus } : {}), fahrten: liste } }
      const ende = a.uhr ? a.uhr.bis : a.bis // after that there is only air left for the cut
      a.kamera = mit(a.kamera, [...fa.map((f, j) => j === fa.length - 1 && ende !== undefined && f.dauer === undefined ? { ...f, bis: ende - d / 2 } : f), { art: 'verhuellen', hinter: vorn, ...(ende !== undefined ? { bis: ende } : { dauer: d / 2 }) }, ...(a.bis !== undefined ? [{ art: 'stand' }] : [])])
      b.kamera = mit(b.kamera, [{ ...fb[0], art: 'enthuellen', hinter: dann, dauer: d / 2, grad: undefined, nach: undefined, ueber: undefined, an: undefined, anteil: undefined, weite: undefined }, ...fb].map((f) => Object.fromEntries(Object.entries(f).filter(([, x]) => x !== undefined))))
    }
  })
  return aus
}
