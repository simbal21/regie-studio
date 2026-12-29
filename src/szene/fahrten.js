// Camera building blocks: one line per move, turned into ordinary camera keys, one per frame.
import { Path } from '../../vendor/blockout/engine/path.ts'
import { easedProgress } from '../../vendor/blockout/engine/easing.ts'
import { drehung, neigung } from '../engine/dynamik.js'
import { GRIFFE, MASSE } from './formen.js'
import { KOERPER, traege } from './kamerakoerper.js'

export const ARTEN = ['stand', 'heran', 'zurueck', 'begleiten', 'verfolgen', 'vorweg', 'umkreisen', 'kran', 'schwenk', 'reissschwenk', 'dollyzoom', 'enthuellen', 'verhuellen', 'pov', 'schulter', 'gleiten', 'vorbei']
export const GROESSEN = ['total', 'halbtotal', 'amerikanisch', 'halbnah', 'nah', 'gross', 'detail']
export const WINKEL = ['augenhoehe', 'tief', 'froschperspektive', 'hoch', 'vogel', 'schraeg']
export const SEITEN = { vorn: 0, vorn_rechts: 45, rechts: 90, hinten_rechts: 135, hinten: 180, hinten_links: -135, links: -90, vorn_links: -45 }
export const VERLAEUFE = ['sanft', 'gleich', 'anziehend', 'bremsend', 'ruckartig', 'anhalten']
const FELDER = ['art', 'motiv', 'groesse', 'winkel', 'seite', 'mm', 'platz', 'kopfraum', 'dauer', 'bis', 'verlauf', 'grad', 'nach', 'ueber', 'hinter', 'an', 'anteil', 'weite']
const NUR = { grad: ['umkreisen', 'schwenk', 'reissschwenk'], nach: ['schwenk', 'reissschwenk', 'pov'], ueber: ['schulter'], hinter: ['enthuellen', 'verhuellen'], an: ['vorbei'], anteil: ['vorbei'], weite: ['gleiten', 'vorbei'] }
/** A move may sit directly in "kamera": {"art": "heran", "motiv": "mann"}. "rein" and "raus": the shot starts or ends in the middle of a whip pan. */
export const KAMERAFELDER = [...FELDER.filter((k) => k !== 'dauer' && k !== 'bis'), 'rein', 'raus']
/** Mount if none is named: carried, with breathing. Crane and circle have their own equipment. */
const TRAEGT = { kran: ['crane', 0.5], umkreisen: ['steadicam', 0.5], pov: ['handheld', 0.5], verfolgen: ['handheld', 0.35], vorweg: ['handheld', 0.35], begleiten: ['steadicam', 0.6] }
export function kurzform(k, fehler) {
  if (['fahrten', 'schluessel', 'folgt'].some((x) => k[x] !== undefined)) { fehler.push('kamera: "art" stands for a single move, not together with "fahrten", "schluessel" or "folgt"'); return k }
  const { halterung, staerke, rein, raus, ...f } = k, [h, s] = TRAEGT[k.art] ?? ['handheld', 0.25]
  return { halterung: halterung ?? h, staerke: staerke ?? (halterung === undefined || halterung === h ? s : 0.4), ...(rein ? { rein } : {}), ...(raus ? { raus } : {}), fahrten: [f] }
}
const NENNT = { an: 'an', hinter: 'hinter', ueber: 'ueber', 'über': 'ueber', nach: 'nach' }
const GERAET = { hand: 'handheld', handheld: 'handheld', stativ: 'sticks', sticks: 'sticks', dolly: 'dolly', schiene: 'dolly', steadicam: 'steadicam', drohne: 'drone', drone: 'drone', ausleger: 'crane' }
/** Camera as a sentence: "vorweg frau halbnah>nah tief 24mm hand 0.5 dann 0.4s reissschwenk nach tor". Any order, "a>b" means from a to b, "a+b" both in frame. ist(name): does this subject exist? */
export function kameraSatz(text, ist, fehler, wo = 'kamera') {
  const fahrten = [{}], k = {}, roh = text.split(/[\s,;]+/).filter(Boolean), worte = roh.map((w) => w.toLowerCase().replace(/ß/g, 'ss'))
  const zahl = (w, r) => { const m = r.exec(w); return m ? Number(m[1]) : undefined }
  const paarweise = (w, ok, um = (x) => x) => { const t = w.split('>'); return t.length <= 2 && t.every(ok) ? (t.length === 2 ? t.map(um) : um(t[0])) : undefined }
  for (let i = 0; i < worte.length; i++) {
    const w = worte[i], f = fahrten.at(-1), art = w.replace('ü', 'ue'); let x
    if (w === 'dann') fahrten.push({})
    else if (NENNT[w] && roh[i + 1] !== undefined) f[NENNT[w]] = roh[++i]
    else if (ARTEN.includes(art) && !(f.art && !f.motiv && ist(roh[i]))) f.art = art // "stand kran total" means the thing if one is called that
    else if ((x = paarweise(w, (g) => GROESSEN.includes(g))) !== undefined) f.groesse = x
    else if ((x = paarweise(w, (g) => /^\d+(\.\d+)?%$/.test(g), (g) => parseFloat(g) / 100)) !== undefined) f[f.art === 'vorbei' && typeof x === 'number' ? 'anteil' : 'groesse'] = x
    else if ((x = paarweise(w, (g) => WINKEL.includes(g))) !== undefined) f.winkel = x
    else if ((x = paarweise(w, (g) => Object.hasOwn(SEITEN, g))) !== undefined) f.seite = x
    else if ((x = paarweise(w, (g) => w.endsWith('mm') && /^\d+(\.\d+)?(mm)?$/.test(g), parseFloat)) !== undefined) f.mm = x
    else if ((x = zahl(w, /^(-?\d+(?:\.\d+)?)(?:°|grad)$/)) !== undefined) f[['umkreisen', 'schwenk', 'reissschwenk'].includes(f.art) ? 'grad' : 'seite'] = x
    else if ((x = zahl(w, /^(\d+(?:\.\d+)?)s$/)) !== undefined) f.dauer = x
    else if ((x = zahl(w, /^(-?\d+(?:\.\d+)?)m$/)) !== undefined) f.weite = x
    else if (GERAET[w]) { k.halterung = GERAET[w]; if (/^\d+(\.\d+)?$/.test(worte[i + 1] ?? '')) k.staerke = Number(worte[++i]) }
    else if (VERLAEUFE.includes(w)) f.verlauf = w
    else if (w === 'blickraum' || w === 'mitte') f.platz = w
    else if (roh[i].split('+').every(ist)) f.motiv = roh[i].includes('+') ? roh[i].split('+') : roh[i]
    else fehler.push(`${wo}: "${roh[i]}" unknown (move, size, angle, side, 24mm, 30°, 0.4s, hand 0.4, an/hinter/ueber/nach <object> or a subject)`)
  }
  fahrten.forEach((f, i) => { f.art ??= i ? 'stand' : 'gleiten' })
  const [h, s] = TRAEGT[fahrten[0].art] ?? ['handheld', 0.25]
  return { halterung: k.halterung ?? h, staerke: k.staerke ?? (k.halterung === undefined || k.halterung === h ? s : 0.4), fahrten }
}
/** rein, raus: {grad (+ = to the right), sekunden, ende (raus only: film time of the cut)}. */
export function pruefeRand(k, fehler) {
  for (const n of ['rein', 'raus']) {
    const r = k[n], z = (x, a, b) => typeof x === 'number' && x >= a && x <= b
    if (r !== undefined && !(r && typeof r === 'object' && z(r.grad, -180, 180) && z(r.sekunden ?? 0.25, 0.08, 1) && (r.ende === undefined || z(r.ende, 0, 60)) && Object.keys(r).every((x) => ['grad', 'sekunden', 'ende'].includes(x)))) fehler.push(`kamera.${n}: {"grad": -180 to 180 (+ = right), "sekunden": 0.08 to 1}`)
  }
}

/** Body targets: "anna.kopf". Rough standing position as share of body height: [right, up, forward]. The stage puts in the real one. */
const AM_KOERPER = { kopf: [0, 0.93, 0], gesicht: [0, 0.92, 0.05], rumpf: [0, 0.68, 0], hand: [0.13, 0.44, 0.03], handR: [0.13, 0.44, 0.03], handL: [-0.13, 0.44, 0.03], fuss: [0, 0.02, 0.03], fussL: [-0.05, 0.02, 0.03], fussR: [0.05, 0.02, 0.03] }
export const ZIELTEILE = Object.keys(AM_KOERPER)
/** "anna.kopf" → {id, teil}, else null. */
export function teilZiel(name, objekte) {
  const [id, teil, mehr] = typeof name === 'string' ? name.split('.') : []
  if (teil && mehr === undefined && Object.hasOwn(objekte, id) && !objekte[id].schwarm && Object.hasOwn(GRIFFE[objekte[id].form] ?? {}, teil)) return { id, teil }
  return teil && mehr === undefined && ZIELTEILE.includes(teil) && Object.hasOwn(objekte, id) && !objekte[id].schwarm && /^(skelett$|person\.)/.test(objekte[id].form ?? '') ? { id, teil } : null
}

const HAAR = 0.015 // the hair cap from kopf.js
const SCHEITEL = { 'person.child': 1.065, 'person.woman': 0.96, 'person.man': 0.965 } // where the hair of the real body ends, as a share of the dimension at the top, measured on the stage
const POSE = { sit: 0.8, crouch: 0.865, lie: 0.18, fall: 0.37 } // height compared with standing; when sitting the crown is at 0.755, measured on the stage

export const SENSOR = 24.89 // Super 35, as on the stage
const RAD = Math.PI / 180
const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, s) => a + (b - a) * s
const kurz = (w) => Math.atan2(Math.sin(w), Math.cos(w)) // angle to -π to π
const glatt = (u) => u * u * u * (u * (6 * u - 15) + 10)
const KURVE = {
  gleich: (u) => u, sanft: glatt, anziehend: (u) => u ** 2.5, bremsend: (u) => 1 - (1 - u) ** 2.5,
  ruckartig: (u) => glatt(klemm((u - 0.15) / 0.35)),
  anhalten: (u) => u < 0.4 ? glatt(u / 0.4) / 2 : u < 0.6 ? 0.5 : 0.5 + glatt((u - 0.6) / 0.4) / 2
}

/** Without "verlauf": like a move done by hand. At the edge of the shot the move is already or still under way (a, b: speed there, 1 = average), otherwise it eases in and out. */
const vonHand = (a, b) => (u) => (u * u * u - 2 * u * u + u) * a + (3 - 2 * u) * u * u + (u * u * u - u * u) * b

const GELENK = { kopf: 'Head', gesicht: 'Head', rumpf: 'Chest', hand: 'RightHand', handR: 'RightHand', handL: 'LeftHand', fuss: 'RightFoot', fussR: 'RightFoot', fussL: 'LeftFoot' }
/** Motion files as a lookup (id, t, teil?): where the body really is, not where the path wanted it. Slightly averaged so the camera does not jitter with every step. */
export function koerperOrte(bewegungen) {
  const merke = new Map()
  return (id, t, teil) => {
    const b = bewegungen?.[id]; if (!b) return null
    const k = id + (teil ?? '') + Math.round(t * 1000); if (merke.has(k)) return merke.get(k)
    const n = b.positionen.length, halb = teil ? 0.1 : 0.2, nr = (x) => b.namen.indexOf(x)
    const schnitt = (g, m, h = halb) => { const s = [0, 0, 0]; let z = 0; for (let u = -h; u <= h + 1e-9; u += h / 4) { const f = klemm((m + u) * b.fps, 0, n - 1), i = Math.floor(f), p = b.positionen[i][g], q = b.positionen[Math.min(n - 1, i + 1)][g]; for (let c = 0; c < 3; c++) s[c] += mix(p[c], q[c], f - i); z++ } return s.map((x) => x / z) }
    let r
    if (teil) r = nr(GELENK[teil]) < 0 ? null : schnitt(nr(GELENK[teil]), t)
    else {
      const [x, , z] = schnitt(0, t), a = schnitt(0, t - 0.2), e = schnitt(0, t + 0.2), dx = e[0] - a[0], dz = e[2] - a[2], l = schnitt(nr('LeftArm'), t, 0.3), rr = schnitt(nr('RightArm'), t, 0.3)
      r = { x, z, kopf: schnitt(nr('Head'), t, 0.02)[1], hoch: schnitt(nr('HeadEnd') < 0 ? nr('Head') : nr('HeadEnd'), t)[1], kurs: Math.hypot(dx, dz) > 0.4 ? Math.atan2(-dx, -dz) : Math.atan2(l[2] - rr[2], rr[0] - l[0]) }
    }
    merke.set(k, r); return r
  }
}

/** Where is an object at time t and where does it face? Same paths and curves as the engine. teilOrt: see koerperOrte. */
export function bahnen(szene, teilOrt) {
  const fertig = new Map()
  const bahn = (id) => {
    if (fertig.has(id)) return fertig.get(id)
    const am = teilZiel(id, szene.objekte)
    if (am) {
      const f = (t) => {
        const p = bahn(am.id)(t), c = Math.cos(p.kurs), s = Math.sin(p.kurs), w = szene.objekte[am.id], griff = GRIFFE[w.form]?.[am.teil]
        if (griff) { // Handle on a freely written thing: the stage knows the moved position, otherwise the rest position from the file applies
          const [gx, gy, gz] = griff.map((x, i) => x * w.groesse * (w.achsen?.[i] ?? 1)), [x, y, z] = teilOrt?.(am.id, t, am.teil) ?? [p.x + gx * c + gz * s, p.y + gy, p.z - gx * s + gz * c], T = Math.min(1.7, p.T)
          return { ...p, x, y: y - 0.1 * T, z, teil: true, person: false, liegt: false, T, hoch: 0.2 * T, breit: 0.2 * T, lang: 0.2 * T }
        }
        const [r, h, v] = AM_KOERPER[am.teil].map((x) => x * p.T)
        const [x, y, z] = teilOrt?.(am.id, t, am.teil) ?? [p.x + r * c - v * s, p.y + h * Math.min(1, p.hoch / p.T), p.z - r * s - v * c]
        return { ...p, x, y: y - 0.1 * p.T, z, teil: true, person: false, liegt: false, hoch: 0.2 * p.T, breit: 0.2 * p.T, lang: 0.2 * p.T }
      }
      fertig.set(id, f); return f
    }
    const o = szene.objekte[id], w = o.weg, [ax, , az] = o.achsen ?? [1, 1, 1]
    const vorn = (p, q) => Math.atan2(p[0] - q[0], p[2] - q[2])
    let erster = w[0]?.blick !== undefined ? w[0].blick * RAD : o.blick * RAD
    if (w.length > 1 && w[0].blick === undefined && !(o.blickGesetzt && (w[0].halten > 0 || w[0].t > 0))) {
      const q = [...(w[1].ueber ?? []), ...w.slice(1).map((m) => m.ort)].find((q) => Math.hypot(q[0] - w[0].ort[0], q[2] - w[0].ort[2]) > 0.01)
      if (q) erster = vorn(w[0].ort, q)
    }
    const teile = w.slice(1).map((nach, i) => {
      const von = w[i], ab = Math.min(von.t + von.halten, Math.max(von.t, nach.t - 0.1))
      const v = ([x, y, z]) => ({ x, y, z })
      return { von, nach, ab, an: Math.max(nach.t, ab + 0.001), pfad: new Path([von.ort, ...(nach.ueber ?? []), nach.ort].map(v)), los: i === 0 ? 0.25 : 0, aus: i === w.length - 2 ? 0.25 : 0 }
    })
    const lage = (t) => {
      let letzter = null
      const steht = (m) => ({ x: m.ort[0], y: m.ort[1], z: m.ort[2], kurs: m.blick !== undefined ? m.blick * RAD : m === w[0] ? erster : letzter ?? o.blick * RAD, gang: 'stand' })
      if (!w.length) return { x: o.ort[0], y: o.ort[1], z: o.ort[2], kurs: o.blick * RAD, gang: o.pose }
      if (w.length < 2 || t <= w[0].t) return { ...steht(w[0]), gang: w.length < 2 ? o.pose : w[0].gang }
      for (const s of teile) {
        if (t < s.ab) return steht(s.von)
        if (t <= s.an) {
          const d = easedProgress((t - s.ab) / (s.an - s.ab), s.los, s.aus) * s.pfad.length, p = s.pfad.pointAt(d)
          return { x: p.x, y: p.y, z: p.z, kurs: s.pfad.length > 0.001 ? s.pfad.headingAt(d) : letzter ?? o.blick * RAD, gang: s.nach.gang }
        }
        if (s.pfad.length > 0.001) letzter = s.pfad.headingAt(s.pfad.length)
      }
      return steht(w.at(-1))
    }
    const ende = szene.handlung ?? szene.dauer
    const eile = (t) => { if (w.length < 2) return 0; const a = klemm(t - 0.2, 0, ende), b = klemm(t + 0.2, 0, ende), p = lage(a), q = lage(b); return Math.hypot(q.x - p.x, q.z - p.z) / Math.max(b - a, 0.01) }
    const roh = (t) => {
      let p = lage(t)
      if (o.auf) { // top edge of the carrier, an approximation of the real surface
        const u = bahn(o.auf).roh(t)
        p = { ...p, y: p.y + u.y + u.hoch }
      }
      if (o.an && !(w.length && t >= w[0].t)) {
        const u = { ...bahn(o.an).roh(t), kurs: bahn(o.an).drehung(t) }, c = Math.cos(u.kurs), s = Math.sin(u.kurs), [x, y, z] = o.ort
        p = { x: u.x + x * c + z * s, y: u.y + y, z: u.z - x * s + z * c, kurs: u.kurs + o.blick * RAD, gang: o.pose }
      }
      const person = o.form.startsWith('person.'), [h, breit, lang] = MASSE[o.form] ?? (o.kulisse ? [o.mass[1], o.mass[0], o.mass[2]] : [1, 1, 1]), pose = POSE[w.length > 1 && POSE[p.gang] === undefined ? p.gang : p.gang ?? o.pose] ?? 1
      const n = o.neige && neigung(o.neige, t), [gx, gy, gz] = n ? n.slice(2, 5) : [o.groesse * ax, o.groesse, o.groesse * az], T = (h + (person ? HAAR : 0)) * gy, liegt = person && pose < 0.5
      // Lying or fallen, the body does not lie around its standing point but in front of it or behind it
      const vor = liegt ? T * (p.gang === 'fall' || o.pose === 'fall' ? 0.4 : -0.28) : 0
      const echt = person && !o.an && teilOrt?.(id, t)
      // Whoever runs leans forward: this is how far the head is ahead of the standing point, measured on the stage (test/fahrten.test.js), and how far the front foot is
      const tempo = person ? Math.min(eile(t), 8) : 0, gehen = { mobil: w.length > 1, tempo, lehnt: (0.02 + 0.012 * tempo + (o.form === 'person.elderly' ? 0.035 : 0)) * T, schritt: (tempo > 0.5 ? 0.2 : 0.07) * T, scheitel: (SCHEITEL[o.form] ?? 1) * T * (person ? (pose === POSE.sit ? 0.755 : pose) : 1) * (1 - 0.012 * Math.min(tempo, 3.5)) }
      if (echt) {
        const k = teilOrt(id, t, 'kopf'), lehnt = k ? (echt.x - k[0]) * Math.sin(echt.kurs) + (echt.z - k[2]) * Math.cos(echt.kurs) + 0.02 * T : gehen.lehnt
        return { ...p, ...gehen, lehnt, scheitel: klemm(echt.hoch + 0.02 * T, 0.3 * T, T), x: echt.x, z: echt.z, kurs: echt.kurs, liegt: echt.hoch < 0.45 * T, person: echt.hoch >= 0.45 * T, T, hoch: klemm(echt.hoch, 0.3 * T, T), breit: breit * gx, lang: lang * gz }
      }
      return { ...p, ...gehen, kulisse: !!o.kulisse || o.form.startsWith('env.'), x: p.x + vor * Math.sin(p.kurs), z: p.z + vor * Math.cos(p.kurs), liegt, person: person && !liegt, fest: !person && !o.form.startsWith('env.'), T, hoch: T * (person ? pose : 1), breit: breit * gx, lang: (liegt ? h : lang) * gz, ...(n ? gekippt(n, breit * gx, h * gy, lang * gz) : {}) }
    }
    const mittel = (t, halb, schritt) => {
      if (o.kurse) return drehung(halb > 3 ? o.fahrt ?? o.kurse : o.kurse, t, halb > 3 ? 0.45 : 0.3) // the camera follows the ride, not the skidding
      if (!w.length) return lage(t).kurs
      let x = 0, z = 0
      for (let i = -halb; i <= halb; i++) { const k = lage(klemm(t + i * schritt, 0, szene.handlung ?? szene.dauer)).kurs; x += Math.sin(k); z += Math.cos(k) }
      return Math.hypot(x, z) > 1e-6 ? Math.atan2(x, z) : lage(t).kurs
    }
    // direction averaged more widely than on the stage, so the camera does not jerk at corners
    const f = (t) => { const p = roh(t); return o.an || teilOrt?.(id, t) ? p : { ...p, kurs: mittel(t, 4, 0.08) } }
    f.roh = roh
    f.drehung = (t) => mittel(t, 3, 0.05) // as the stage turns walking figures, attached things depend on it
    fertig.set(id, f)
    return f
  }
  return bahn
}

/** Half the extent of the subject in the view direction: the size should be right on the front side, not in the middle, otherwise the camera is stuck in the bumper. As an ellipse, so that an orbit does not jerk. */
const dicke = (r, tilt) => Math.hypot((r.tief ?? 0) * Math.cos(tilt), (r.dick ?? 0) * Math.sin(tilt))
/** Box of a tipped or rolled thing. */
function gekippt([kippen, rollen], b, h, l) {
  if (!kippen && !rollen) return {}
  const [ck, sk, cr, sr] = [Math.cos(kippen * RAD), Math.sin(kippen * RAD), Math.cos(rollen * RAD), Math.sin(rollen * RAD)].map(Math.abs), quer = b * sr + h * cr
  return { breit: b * cr + h * sr, hoch: quer * ck + l * sk, lang: quer * sk + l * ck }
}

// People: bottom edge as a share of body height below the crown, air above and below as a share of the frame
const MENSCH = { total: [1, 0.28, 0.22], halbtotal: [1, 0.09, 0.06], amerikanisch: [0.73, 0.08, 0], halbnah: [0.55, 0.09, 0], nah: [0.34, 0.1, 0], gross: [0.19, 0.07, 0], detail: [0.075, 0, 0] }
// Everything else: how much of the frame height the thing fills, above 1 it sticks out
const DING = { total: 0.4, halbtotal: 0.8, amerikanisch: 0.95, halbnah: 1.15, nah: 1.5, gross: 2, detail: 4 }

/** What must stay fully in frame, as points in space: [position, o: not past the top edge, u: not past the bottom edge, s: not out to the side]. For a single subject the head, with "halbtotal" and "total" also the feet, with "a+b" each of the two. zug: the following camera lags this many seconds behind. */
function sichern(teile, wahl, kopfraum, zug = 0) {
  const eins = teile.length === 1, ganz = ['total', 'halbtotal'].includes(wahl) || (typeof wahl === 'number' && wahl < 0.9), punkte = []
  if (wahl === 'detail' || typeof wahl === 'object' || (eins && !teile[0].person)) return []
  for (const p of teile) {
    const s = Math.sin(p.kurs ?? 0), c = Math.cos(p.kurs ?? 0), vor = zug * (p.tempo ?? 0), oben = p.y + (p.scheitel ?? p.hoch), dazu = (l, q, y, mehr) => punkte.push({ ort: [p.x - s * (l + vor) + c * q, y, p.z - c * (l + vor) - s * q], ...mehr })
    if (p.person) {
      for (const [l, q] of [[-0.06, 0], [0.06, 0], [0, -0.06], [0, 0.06]]) dazu(p.lehnt + l * p.T, q * p.T, oben, { o: true, s: true })
      if (eins && !ganz) dazu(p.lehnt + 0.04 * p.T, 0, oben - (p.T < 1.4 ? 0.13 : 0.115) * p.T, { m: true })
      if (ganz) for (const l of [-1.6 * p.schritt, p.schritt]) dazu(l, 0, p.y, { u: true }); else if (!eins) dazu(p.lehnt, 0, oben - 0.16 * p.T, { u: true })
      if (!eins) for (const l of [-1.4, 1.4]) for (const q of [-0.17, 0.17]) dazu(l * p.schritt, q * p.T, oben - 0.3 * p.T, { s: true })
    } else { // Houses and rooms do not have to fit in completely, of the rest the middle at close sizes
      const f = p.kulisse ? 0 : ganz ? 0.5 : 0.2, m = p.kulisse ? Math.min(1.2, p.hoch / 2) : p.hoch / 2
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) for (const h of [-1, 1]) dazu(a * f * p.lang, b * Math.max(f * p.breit, 0.15), p.y + m + h * f * p.hoch, { o: true, u: true, s: true })
    }
  }
  return [{ w: 1, punkte, rand: Math.min(0.05, kopfraum ?? 0.05), fest: typeof wahl === 'number', gruppe: !eins }]
}
const nurKopf = (sicher) => sicher.map((x) => ({ ...x, punkte: x.punkte.filter((p) => p.o || p.m) }))

/** Framing in the plane of the subject: bottom edge, top edge, position. `az` is the side of the camera (for the width). */
function rahmen(motiv, t, wahl, az, kopfraum, A, bahn, zug) {
  if (Array.isArray(motiv) && typeof motiv[0] === 'number') motiv = { punkt: motiv }
  const teile = motiv.punkt ? [{ x: motiv.punkt[0], y: motiv.punkt[1] - 0.5, z: motiv.punkt[2], hoch: 1, T: 1, breit: 1, lang: 1, kurs: undefined }] : [motiv].flat().map((id) => bahn(id)(t))
  const x0 = Math.min(...teile.map((p) => p.x)), x1 = Math.max(...teile.map((p) => p.x)), z0 = Math.min(...teile.map((p) => p.z)), z1 = Math.max(...teile.map((p) => p.z))
  const y = Math.min(...teile.map((p) => p.y)), oben = Math.max(...teile.map((p) => p.y + p.hoch)), eins = teile.length === 1
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, person = teile.every((p) => p.person), T = Math.max(...teile.map((p) => p.T))
  const auge = person ? oben - 0.065 * T : eins && teile[0].liegt ? y + 1.2 : y + Math.min(1.6, Math.max(0.15, (oben - y) * 0.7))
  // width across the view direction
  const quer = eins ? Math.abs(teile[0].breit * Math.cos(az - (teile[0].kurs ?? 0))) + Math.abs(teile[0].lang * Math.sin(az - (teile[0].kurs ?? 0)))
    : Math.max(...teile.map((p) => Math.abs((p.x - x) * Math.cos(az) - (p.z - z) * Math.sin(az)))) * 2 + 0.6
  const { fest, kurs, breit, lang, hoch } = teile[0], koerper = eins && fest ? { tief: Math.hypot(breit * Math.sin(az - kurs), lang * Math.cos(az - kurs)) / 2, dick: hoch / 2 } : {}
  const mobil = teile.filter((p) => p.mobil), [fx, fz] = [Math.sin, Math.cos].map((f) => mobil.reduce((s, p) => s + f(p.kurs), 0)) // shared direction when several are on the way
  const aus = { x, z, y, auge, kurs: eins ? kurs : undefined, fahrt: !eins && Math.hypot(fx, fz) > 0.3 * mobil.length ? Math.atan2(fx, fz) : undefined, sicher: motiv.punkt || teile.some((p) => p.teil) ? [] : sichern(teile, wahl, kopfraum, zug), ...koerper }
  if (typeof wahl === 'number' && !(eins && teile[0].teil)) { // share of the frame height the subject fills, above 1 it sticks out at the bottom
    const v = (person ? T : oben - y) / wahl, k = kopfraum ?? (person ? (wahl < 0.9 ? (1 - wahl) * 0.55 : 0.08) : (1 - wahl) / 2)
    return { ...aus, lo: oben + k * v - v, hi: oben + k * v }
  }
  if (eins && teile[0].teil) { // as close as the same size on a person, but around the body part
    const p = teile[0], [teil, kr, fuss] = MENSCH[wahl] ?? [], v = typeof wahl === 'object' ? wahl.v : typeof wahl === 'number' ? p.T / wahl : teil * p.T / (1 - kr - fuss), m = y + p.hoch / 2
    return { ...aus, auge: m, lo: m - v / 2, hi: m + v / 2 }
  }
  if (typeof wahl === 'object') return { ...aus, lo: y + wahl.c - wahl.v / 2, hi: y + wahl.c + wahl.v / 2 }
  let lo, v
  if (person) {
    const [teil, kr, fuss] = MENSCH[wahl], k = kopfraum ?? kr
    if (wahl === 'detail') { v = teil * T / (1 - k); lo = oben - 0.105 * T }
    else {
      const unten = teil === 1 ? y : Math.max(y, oben - teil * T)
      v = (oben - unten) / (1 - k - fuss); lo = unten - fuss * v
    }
  } else {
    const h = oben - y; v = h / DING[wahl]
    lo = kopfraum !== undefined ? oben + kopfraum * v - v : y + h / 2 - v / 2
  }
  // Too wide for the height: farther away. For a single person only the height counts.
  const min = !eins || (!person && DING[wahl] <= 0.95) ? quer / (0.9 * A) : 0
  if (min > v) { lo -= (min - v) / 2; v = min }
  return { ...aus, lo, hi: lo + v }
}

/** Tilt at which bottom and top edge are equally far from the frame edge. Close up and with a wide angle this is not the middle of the subject, otherwise the feet are missing. Things with depth keep their middle. */
const neigungZu = (r, y, f) => r.tief ? Math.atan2((r.lo + r.hi) / 2 - y, f) : (Math.atan2(r.lo - y, f) + Math.atan2(r.hi - y, f)) / 2

/** Moves the view only as far as needed for everything from sichern() to be in frame. If not everything fits, the head stays, very close up the mouth. q: this many times farther away it would have fit exactly. */
function halte(r, pos, pan, tilt, th, A) {
  const aus = { pan, tilt }
  for (const { w, punkte, rand, fest, gruppe } of r.sicher) {
    const lim = Math.atan(th * (1 - 2 * rand)), seite = th * A * (1 - 2 * 0.03); let p = pan, n = tilt, q = 0
    for (let i = 0; i < 4; i++) {
      let kopf = -Infinity, fuss = Infinity, mund = Infinity, x0 = Infinity, x1 = -Infinity; q = 0
      for (const { ort, o, u, s, m } of punkte) {
        const [x, y, z] = ort.map((v, j) => v - pos[j]), vor = Math.max(0.05, -x * Math.sin(p) - z * Math.cos(p)), e = Math.atan2(y, vor)
        if (o) kopf = Math.max(kopf, e)
        if (u) fuss = Math.min(fuss, e)
        if (m) mund = Math.min(mund, e)
        if (s) { const b = (x * Math.cos(p) - z * Math.sin(p)) / Math.max(0.05, vor * Math.cos(n) + y * Math.sin(n)); x0 = Math.min(x0, b); x1 = Math.max(x1, b) }
      }
      n = Math.min(Math.max(Math.min(tilt, fuss + lim), kopf - lim), mund + lim) // if both do not fit, rather lose hair than the mouth
      if (fuss < Infinity) q = Math.max(0, kopf - fuss) / (2 * lim)
      if (x1 >= x0) { const m = (x0 + x1) / 2, halb = (x1 - x0) / 2, frei = Math.max(0, seite - halb); if (gruppe) q = Math.max(q, halb / seite); p -= Math.atan((m - klemm(m, -frei, frei)) * Math.cos(n)) }
    }
    const g = w * klemm(2 - q) // several that do not fit in together from a fixed position: better to rest calmly on their middle
    aus.tilt += g * (n - tilt); aus.pan += g * kurz(p - pan); if (!fest) aus.q = Math.max(aus.q ?? 0, q)
  }
  return aus
}

/** Camera on side az so far away that the framing fills the image.
 *  Measured across the view: size means distance and focal length, also from diagonally above or below. If not everything that must be in fits, it moves farther away. fest: {weit, tilt, pan}, by how much that was at start and end of the move, in between only the head counts. */
function loese(r, az, hoehe, mm, x, A, fest) {
  const th = SENSOR / (2 * mm * A), v = r.hi - r.lo, mitte = (r.lo + r.hi) / 2
  const y = (s) => Math.max(0.1, hoehe(s, mitte, r.auge)), ort = () => [r.x + s * Math.sin(az), yc, r.z + s * Math.cos(az)]
  const sicher = { sicher: fest?.ruhig ? [] : fest ? nurKopf(r.sicher) : r.sicher }
  let d = 0, s = 0, tilt = 0, yc = 0, blick
  const stelle = (weit) => {
    for (let lauf = 0; lauf < 5; lauf++) {
      const soll = weit * v / (2 * th) + dicke(r, tilt)
      let a = 0.05, b = 2 * soll + 5
      while (Math.hypot(b * Math.cos(d), y(b) - mitte) < soll && b < 5000) b *= 2
      for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (Math.hypot(m * Math.cos(d), y(m) - mitte) < soll) a = m; else b = m }
      s = (a + b) / 2; yc = y(s)
      tilt = neigungZu(r, yc, s * Math.cos(d))
      d = Math.atan(x * th * A / Math.cos(tilt))
    }
    blick = halte(sicher, ort(), az + d + (fest?.pan ?? 0), tilt + (fest?.tilt ?? 0), th, A)
    return !(blick.q > 1)
  }
  let weit = fest?.weit ?? 1
  if (!stelle(weit) && !fest) { let a = 1, b = 5; for (let i = 0; i < 14; i++) { weit = (a + b) / 2; if (stelle(weit)) b = weit; else a = weit } stelle(weit = b) }
  return { pos: ort(), pan: blick.pan, tilt: blick.tilt, mm, D: s / Math.cos(blick.tilt), s, rueckt: { weit, tilt: blick.tilt - tilt, pan: blick.pan - az - d } }
}

/** Look at the framing from a fixed position. Without mm the focal length is computed to fit. */
function ziele(pos, r, mm, x, A) {
  const dx = pos[0] - r.x, dz = pos[2] - r.z, dist = Math.max(Math.hypot(dx, dz), 0.05), mitte = (r.lo + r.hi) / 2
  let d = 0, tilt = 0, m = mm ?? 35
  for (let i = 0; i < 5; i++) {
    const f = dist * Math.cos(d)
    tilt = neigungZu(r, pos[1], f)
    if (mm === undefined) { const weit = Math.hypot(f, mitte - pos[1]); m = klemm(SENSOR * Math.max(weit - dicke(r, tilt), 0.2 * weit) / (A * (r.hi - r.lo)), 8, 300) }
    d = Math.atan(x * SENSOR / (2 * m) / Math.cos(tilt))
  }
  const sicher = { sicher: r.sicher.map((x) => x.gruppe ? x : nurKopf([x])[0]) }, schau = () => halte(sicher, pos, Math.atan2(dx, dz) + d, tilt, SENSOR / (2 * m * A), A)
  let blick = schau()
  for (let i = 0; i < 4 && mm === undefined && blick.q > 1.001; i++) { m = Math.max(8, m / blick.q); blick = schau() }
  return { pos, pan: blick.pan, tilt: blick.tilt, mm: m, D: dist / Math.cos(blick.tilt) }
}

const winkelHoehe = (w) => {
  if (typeof w === 'function') return w
  if (w === 'augenhoehe' || w === 'schraeg') return (s, m, auge) => auge
  if (w === 'froschperspektive') return () => 0.15
  const e = klemm(typeof w === 'number' ? w : { tief: -18, hoch: 25, vogel: 75 }[w], -60, 85) * RAD
  return (s, m) => m + s * Math.tan(e)
}

const paar = (w) => Array.isArray(w) ? w : [undefined, w]

/** Nearest size to a share of the frame height, for the focal length. */
const alsStufe = (g) => typeof g !== 'number' ? g : g < 0.6 ? 'total' : g < 0.95 ? 'halbtotal' : g < 1.25 ? 'amerikanisch' : g < 2 ? 'halbnah' : g < 3.5 ? 'nah' : g < 8 ? 'gross' : 'detail'

/** Checks the blocks and shares out the time. Returns [{...f, t0, t1}] or null. */
export function pruefeFahrten(fahrten, { objekte, dauer, zeit, spiel = 0, ab = 0 }, fehler) {
  if (!Array.isArray(fahrten) || !fahrten.length) return void fehler.push('kamera.fahrten: list of at least one move') ?? null
  const n = fehler.length
  const motiv = (m, wo) => {
    if (Array.isArray(m) && m.length === 3 && m.every(Number.isFinite)) return
    const ids = [m].flat()
    if (!ids.length || !ids.every((id) => typeof id === 'string' && (Object.hasOwn(objekte, id) || teilZiel(id, objekte)))) return void fehler.push(`${wo}: object, list of objects or [x, y, z] (known: ${Object.keys(objekte).join(', ')}; for people also "name.${ZIELTEILE.join('", "name.')}")`)
    for (let id of ids.map((id) => teilZiel(id, objekte)?.id ?? id)) for (let i = 0; id && i < 200; id = objekte[id]?.an ?? objekte[id]?.auf, i++) if (objekte[id]?.form === 'skelett') return void fehler.push(`${wo}: "${id}" is a skelett whose path is not known here. First print the keys from the scene with "weg" (regie kamera) and take them over as kamera.schluessel`)
  }
  let erbe // subject that the next block takes over, as in fahrtSchluessel
  for (const [i, f] of fahrten.entries()) {
    const wo = `kamera.fahrten[${i}]`
    if (typeof f !== 'object' || f === null || Array.isArray(f)) { fehler.push(`${wo}: must be an object`); continue }
    for (const k of Object.keys(f)) if (!FELDER.includes(k)) fehler.push(`${wo}: field "${k}" unknown (allowed: ${FELDER.join(', ')})`)
    if (!ARTEN.includes(f.art)) { fehler.push(`${wo}.art: ${ARTEN.join(' | ')}`); continue }
    for (const [k, arten] of Object.entries(NUR)) if (f[k] !== undefined && !arten.includes(f.art)) fehler.push(`${wo}.${k}: only with ${arten.join(', ')}`)
    const werte = (k, ok, text) => {
      if (f[k] === undefined) return
      const w = Array.isArray(f[k]) ? f[k] : [f[k]]
      if (w.length < 1 || w.length > 2 || (Array.isArray(f[k]) && w.length !== 2) || !w.every(ok)) fehler.push(`${wo}.${k}: ${text}, or [von, bis]`)
    }
    if (f.groesse === 'groß') f.groesse = 'gross'
    if (Array.isArray(f.groesse)) f.groesse = f.groesse.map((g) => g === 'groß' ? 'gross' : g)
    werte('groesse', (g) => GROESSEN.includes(g) || (Number.isFinite(g) && g >= 0.03 && g <= 15), GROESSEN.join(' | ') + ' or the share of frame height the subject fills (0.03 to 15)')
    werte('winkel', (w) => WINKEL.includes(w) || (Number.isFinite(w) && w >= -60 && w <= 85), WINKEL.join(' | ') + ' or degrees -60 to 85')
    werte('seite', (s) => Object.hasOwn(SEITEN, s) || (Number.isFinite(s) && Math.abs(s) <= 360), Object.keys(SEITEN).join(' | ') + ' or degrees')
    werte('mm', (m) => Number.isFinite(m) && m >= 8 && m <= 300, '8 to 300')
    if (f.platz !== undefined && !(['links', 'mitte', 'rechts', 'blickraum'].includes(f.platz) || (Number.isFinite(f.platz) && Math.abs(f.platz) <= 0.8))) fehler.push(`${wo}.platz: links | mitte | rechts | blickraum or -0.8 to 0.8`)
    if (f.kopfraum !== undefined && !(Number.isFinite(f.kopfraum) && f.kopfraum >= 0 && f.kopfraum <= 0.5)) fehler.push(`${wo}.kopfraum: 0 to 0.5 of frame height`)
    if (f.verlauf !== undefined && !VERLAEUFE.includes(f.verlauf)) fehler.push(`${wo}.verlauf: ${VERLAEUFE.join(' | ')}`)
    if (f.grad !== undefined && !(Number.isFinite(f.grad) && Math.abs(f.grad) <= 720)) fehler.push(`${wo}.grad: number up to 720`)
    if (f.dauer !== undefined && !(Number.isFinite(f.dauer) && f.dauer > 0)) fehler.push(`${wo}.dauer: seconds above 0`)
    if (f.dauer !== undefined && f.bis !== undefined) fehler.push(`${wo}: "dauer" or "bis", not both`)
    if (f.motiv !== undefined) motiv(f.motiv, wo + '.motiv')
    else if (i === 0) fehler.push(`${wo}.motiv: the first move needs one`)
    if (f.nach !== undefined) motiv(f.nach, wo + '.nach')
    if (['schwenk', 'reissschwenk'].includes(f.art) && f.nach === undefined && f.grad === undefined) fehler.push(`${wo}: needs "nach" (target) or "grad"`)
    if (f.anteil !== undefined && !(Number.isFinite(f.anteil) && f.anteil >= 0.05 && f.anteil <= 0.7)) fehler.push(`${wo}.anteil: 0.05 to 0.7 of frame width`)
    if (f.weite !== undefined && !(Number.isFinite(f.weite) && Math.abs(f.weite) <= 10)) fehler.push(`${wo}.weite: metres up to 10 (+ = to the right)`)
    if (f.art === 'vorbei' && f.seite !== undefined && !['links', 'rechts'].includes(f.seite)) fehler.push(`${wo}.seite: links | rechts (side of the frame the foreground covers)`)
    for (const [art, k] of [['schulter', 'ueber'], ['enthuellen', 'hinter'], ['verhuellen', 'hinter'], ['vorbei', 'an']]) if (f.art === art) {
      if (typeof f[k] !== 'string' || !Object.hasOwn(objekte, f[k])) fehler.push(`${wo}.${k}: object required`)
      else motiv(f[k], `${wo}.${k}`)
    }
    if (f.art === 'pov' && (f.motiv ??= erbe) !== undefined && !(typeof f.motiv === 'string' && objekte[f.motiv]?.form?.startsWith('person.'))) fehler.push(`${wo}.motiv: for pov the person whose eyes we see through`)
    erbe = (['schwenk', 'reissschwenk', 'pov'].includes(f.art) ? f.nach : undefined) ?? f.motiv ?? erbe
  }
  if (fehler.length > n) return null
  // time: fixed values first, the others share the rest
  const fest = fahrten.map((f) => f.dauer ?? (f.art === 'reissschwenk' && f.bis === undefined && fahrten.length > 1 ? 0.4 : undefined))
  const aus = []
  let t = ab
  for (const [i, f] of fahrten.entries()) {
    const wo = `kamera.fahrten[${i}]`
    let d = fest[i]
    if (f.bis !== undefined) d = zeit(f.bis, wo + '.bis') - t
    else if (d === undefined) { // divide evenly up to the next fixed point in time
      let j = fahrten.findIndex((g, k) => k > i && g.bis !== undefined)
      const ende = j < 0 ? dauer : zeit(fahrten[j].bis, `kamera.fahrten[${j}].bis`)
      if (j < 0) j = fahrten.length - 1
      const teil = fest.slice(i, j + 1)
      d = (ende - t - teil.reduce((s, x) => s + (x ?? 0), 0)) / teil.filter((x) => x === undefined).length
    }
    if (!(Math.min(d, dauer - t) > 0.02) || t + d > dauer + spiel + 0.02) return void fehler.push(`${wo}: does not fit in time, ${t.toFixed(2)} s + ${d.toFixed(2)} s with ${dauer.toFixed(2)} s total duration`) ?? null
    aus.push({ ...f, t0: t, t1: Math.min(t + d, dauer) }); t += d
  }
  return aus
}

/** Right up at the face every centimeter counts: from about 30 % head height in frame the camera moves up and down with the head like someone walking along. The rest it damps out, otherwise the face sticks in the frame. */
const MITGEHEN = 0.65, KOPF = 0.13 // chin to crown as a share of body height
const dicht = (h) => glatt(klemm((h - 0.22) / 0.1))
/** Share of the shake that remains at this distance to the target: standing close, one holds steadier. Below 2.5 m the subject shakes no more in frame than there. */
export const nahRuhe = (k) => Array.isArray(k.ziel) ? klemm(Math.hypot(...k.ziel.map((x, i) => x - k.ort[i])) / 2.5, 0.3, 1) : 1

/** When the camera should show several at once ("a+b"), for the check: [{ids, ganz, von, bis}]. ganz: feet too. */
export function gemeinsam(liste) {
  let alt
  return liste.flatMap((f, i) => {
    const ids = f.motiv ?? alt?.ids, groesse = f.groesse ?? alt?.groesse ?? 'halbtotal', gleich = !i || String(ids) === String(alt.ids)
    alt = { ids: (['schwenk', 'reissschwenk', 'pov'].includes(f.art) ? f.nach : undefined) ?? ids, groesse: [groesse].flat().at(-1) }
    if (!Array.isArray(ids) || typeof ids[0] !== 'string' || ids.length < 2 || ['schwenk', 'reissschwenk', 'pov', 'enthuellen', 'verhuellen'].includes(f.art)) return []
    return [{ ids, ganz: [groesse].flat().every((g) => ['total', 'halbtotal'].includes(g)), von: gleich ? f.t0 : mix(f.t0, f.t1, 0.7), bis: f.t1 }]
  })
}

/** Computes camera keys from checked blocks, one per frame. szene is the loaded scene. teilOrt(id, t, teil, fein): fein = unsmoothed. */
export function fahrtSchluessel(liste, szene, hinweise = [], teilOrt) {
  const [W, H] = szene.groesse, A = W / H, bahn = bahnen(szene, teilOrt), bild = 1 / szene.fps
  const R = (p, t, wahl, az) => rahmen(p.motiv, t, wahl, az, p.kopfraum, A, bahn, p.zug)
  const halter = KOERPER[szene.koerper?.halterung], nachzug = halter?.ort ? 2 * halter.daempfung * (1 - halter.vorhalt) / halter.ort : 0 // seconds, see traege()
  const ab = szene.ab ?? 0, zeit = (t) => klemm(t, ab, szene.dauer)
  const az0 = (phi, kurs) => kurs === undefined ? phi * RAD : kurs + Math.PI - phi * RAD // side relative to the view direction
  const nx = (platz, r, pan) => {
    if (typeof platz === 'number') return platz
    if (platz !== 'blickraum') return { links: -1 / 3, mitte: 0, rechts: 1 / 3 }[platz]
    if (r.kurs === undefined) return 0
    return -klemm((-Math.sin(r.kurs) * Math.cos(pan) + Math.cos(r.kurs) * Math.sin(pan)) * 1.5, -1, 1) / 3
  }
  /** State at the end of a block whose camera stood free: the next one reads from it and continues without a jump. */
  const ablesen = (p, k, t) => {
    const basis = R(p, t, p.groesse, p.az), dx = k.pos[0] - basis.x, dz = k.pos[2] - basis.z, az = Math.atan2(dx, dz)
    // If the camera looks past the subject or away from it, it counts as at the frame edge
    const d = klemm(kurz(k.pan - az), -1.1, 1.1), f = Math.max(Math.hypot(dx, dz), 0.1) * Math.cos(d), th = SENSOR / (2 * k.mm * A)
    const weit = f / Math.cos(k.tilt), v = 2 * th * Math.max(weit - dicke(basis, k.tilt), 0.2 * weit), sn = Math.sin(2 * k.tilt), cs = Math.cos(2 * k.tilt)
    const c = k.pos[1] - basis.y + f * (basis.tief || Math.abs(sn) < 1e-6 ? Math.tan(k.tilt) : (Math.sqrt(1 + (sn * v / (2 * f)) ** 2) - cs) / sn) // inverse of neigungZu
    return { ...p, az, winkel: () => k.pos[1], mm: k.mm, platz: klemm(Math.tan(d) * Math.cos(k.tilt) / (th * A), -0.8, 0.8), kopfraum: undefined, groesse: { v, c } }
  }

  let vorher = null // {p: state, k: frame}
  const segmente = liste.map((f, i) => {
    const { t0, t1 } = f, live = ['begleiten', 'verfolgen', 'vorweg'].includes(f.art), kurve = KURVE[f.verlauf ?? { enthuellen: 'bremsend', verhuellen: 'anziehend' }[f.art]] ?? vonHand(i ? 0 : 0.5, i < liste.length - 1 ? 0 : 0.35)
    const s = (t) => kurve(klemm((t - t0) / (t1 - t0)))
    const [g0, g1] = paar(f.groesse), [w0, w1] = paar(f.winkel), [s0, s1] = f.art === 'vorbei' ? [] : paar(f.seite), [m0, m1] = paar(f.mm)
    const alt = vorher?.p, motivB = f.art === 'schwenk' || f.art === 'reissschwenk' ? f.nach ?? f.motiv ?? alt?.motiv : f.motiv ?? alt?.motiv
    const motivA = f.art === 'schwenk' || f.art === 'reissschwenk' ? alt?.motiv ?? f.motiv : alt?.motiv ?? motivB
    const stufe = (g, k) => typeof g === 'number' ? g * 1.45 ** k : GROESSEN[klemm(GROESSEN.indexOf(g) + k, 0, GROESSEN.length - 1)]
    const naeher = f.art === 'heran' ? 1 : f.art === 'zurueck' ? -1 : 0
    const gA = g0 ?? alt?.groesse ?? (naeher ? stufe(g1 ?? (naeher > 0 ? 'nah' : 'halbtotal'), -2 * naeher) : g1 ?? 'halbtotal')
    const gB = g1 ?? (naeher && typeof gA === 'string' ? stufe(gA, g0 === undefined && !alt ? 2 * naeher : naeher) : naeher && typeof gA === 'number' ? stufe(gA, 2 * naeher) : naeher && typeof gA === 'object' ? { v: gA.v * 0.6 ** naeher, c: gA.c } : gA)
    const wA = w0 ?? alt?.winkel ?? (f.art === 'kran' ? 'augenhoehe' : w1 ?? 'augenhoehe'), wB = w1 ?? (f.art === 'kran' && w0 === undefined ? 'hoch' : f.art === 'kran' ? 'augenhoehe' : wA)
    const zoom = f.art === 'dollyzoom'
    const ersteMm = { total: 28, halbtotal: 35, amerikanisch: 40, halbnah: 50, nah: 65, gross: 85, detail: 100 }[alsStufe(g1 ?? (typeof gA === 'object' ? 'halbtotal' : gA))]
    const mA = m0 ?? alt?.mm ?? (zoom ? 24 : m1 ?? ersteMm), mB = m1 ?? (zoom ? klemm(mA * 3, 8, 300) : mA)
    const platz = f.platz ?? alt?.platz ?? 'mitte', platzA = alt?.platz ?? platz
    const kr = f.kopfraum ?? alt?.kopfraum
    const roll = (w, sonst) => w === 'schraeg' ? 12 * RAD : w === undefined ? sonst : 0
    const rollA = roll(w0 ?? (alt ? undefined : w1), alt?.roll ?? 0), rollB = roll(w1, rollA)
    const zug = live ? nachzug : 0, pA = { motiv: motivA, groesse: gA, winkel: wA, mm: mA, platz: platzA, kopfraum: alt ? alt.kopfraum : kr, roll: rollA, zug: alt?.zug ?? zug }
    const pB = { motiv: motivB, groesse: gB, winkel: wB, mm: mB, platz, kopfraum: kr, roll: rollB, zug }
    // Side of the camera. If not stated, it stays where it was.
    const kursVon = (m, t) => { const r = R({ motiv: m }, t, 'halbtotal', 0); return r.kurs ?? (live ? r.fahrt : undefined) } // with "a+b" their shared direction counts when riding along
    const k0 = kursVon(motivA, t0), standard = { begleiten: 90, verfolgen: 180, vorweg: 0 }[f.art]
    const azA = s0 !== undefined ? az0(SEITEN[s0] ?? s0, k0) : alt ? alt.az : az0(SEITEN[s1] ?? s1 ?? standard ?? (k0 === undefined ? 0 : 45), k0)
    const azB = s1 !== undefined ? az0(SEITEN[s1] ?? s1, kursVon(motivB, t0)) : azA
    pA.az = azA
    pB.az = azB
    let phiA = 0, dPhi = 0
    if (live) { // keep the angle relative to the walking direction
      phiA = k0 === undefined ? azA : azA - k0
      const ziel = s1 ?? standard
      dPhi = kurz((k0 === undefined ? (SEITEN[ziel] ?? ziel) * RAD : Math.PI - (SEITEN[ziel] ?? ziel) * RAD) - phiA)
    }
    const azZeit = (t) => {
      if (live) return ((k0 === undefined ? undefined : kursVon(motivB, t)) ?? 0) + phiA + dPhi * s(t)
      if (f.art === 'umkreisen') return azA - (f.grad ?? (s1 === undefined ? 90 : kurz(azA - azB) / RAD)) * RAD * s(t)
      return azA + kurz(azB - azA) * s(t)
    }
    /** Framing between start and end: height proportionally, position in step with the height, so nothing slides away. */
    const zwischen = (t, u, az) => {
      const a = R(pA, t, pA.groesse, az), b = R(pB, t, pB.groesse, az), va = a.hi - a.lo, vb = b.hi - b.lo, v = va * (vb / va) ** u
      const g = Math.abs(vb - va) > 1e-6 ? (v - va) / (vb - va) : u, m = mix((a.lo + a.hi) / 2, (b.lo + b.hi) / 2, g)
      return { x: mix(a.x, b.x, g), z: mix(a.z, b.z, g), tief: mix(a.tief ?? 0, b.tief ?? 0, g), dick: mix(a.dick ?? 0, b.dick ?? 0, g), lo: m - v / 2, hi: m + v / 2, auge: mix(a.auge, b.auge, g), kurs: b.kurs, sicher: [[a, 1 - g], [b, g]].flatMap(([x, w]) => w > 1e-6 ? x.sicher.map((y) => ({ ...y, w })) : []) }
    }
    const mmZu = (u) => mA * (mB / mA) ** u
    const xZu = (t, u, r, az) => mix(nx(pA.platz, r, az), nx(pB.platz, r, az), u)
    const hA = winkelHoehe(wA), hB = winkelHoehe(wB)
    /** By how much distance and view must give way so that everything from sichern() is in frame. lang: factor of the focal length. */
    const rueckt = (t, u, az, lang = 1) => {
      const [a, b = a] = (u <= 0 ? [[pA, hA]] : u >= 1 ? [[pB, hB]] : [[pA, hA], [pB, hB]]).map(([p, h]) => { const q = R(p, t, p.groesse, az); return loese(q, az, h, p.mm * lang, nx(p.platz, q, az), A).rueckt })
      return { weit: a.weit * (b.weit / a.weit) ** u, tilt: mix(a.tilt, b.tilt, u), pan: mix(a.pan, b.pan, u) }
    }
    /** With "a+b" sometimes one holds the edge, sometimes the other: corrections averaged over a good half second, so the camera does not jump. */
    const zusammen = [motivA, motivB].some((m) => Array.isArray(m) && typeof m[0] === 'string')
    const gemittelt = (wert) => {
      let raster
      return (t) => {
        raster ??= Array.from({ length: Math.ceil((t1 - t0) * 8) + 1 }, (_, i) => { const x = Math.min(t1, t0 + i / 8); return [x, wert(x)] })
        const aus = {}; let g = 0
        for (const [i, [x, r]] of raster.entries()) { const w = Math.max(0, 1 - ((x - t) / 0.6) ** 2) ** 2; g += w; if (w) for (const k in r) aus[k] = (aus[k] ?? 0) + w * (k === 'weit' ? Math.max(...raster.slice(Math.max(0, i - 3), i + 4).map((y) => y[1].weit)) : r[k]) }
        for (const k in aus) aus[k] /= g
        return aus
      }
    }
    const ruhig = gemittelt((t) => rueckt(t, s(t), azZeit(t)))
    /** The same for a camera that stands still. bild(t, r): r is the framing with or without sichern(). */
    const vomFleck = (bild) => {
      const r = (t) => zwischen(t, s(t), azA), ohne = (t) => bild(t, { ...r(t), sicher: [] }); if (!zusammen) return (t) => bild(t, r(t))
      const mehr = gemittelt((t) => { const a = bild(t, r(t)), b = ohne(t); return { pan: kurz(a.pan - b.pan), tilt: a.tilt - b.tilt, mm: Math.log(a.mm / b.mm) } })
      return (t) => { const k = ohne(t), m = mehr(t); return { ...k, pan: k.pan + m.pan, tilt: k.tilt + m.tilt, mm: k.mm * Math.exp(m.mm) } }
    }
    const frei = (t, u, az, luft = live, fest) => {
      const r = zwischen(t, u, az), k = (lang) => loese(r, az, (...a) => mix(hA(...a), hB(...a), u), mmZu(u) * lang, xZu(t, u, r, az), A, fest ?? rueckt(t, u, az, lang))
      // Whoever walks along or has someone walking towards them stays out of reach of arms and knees: same size with a longer focal length
      const p = luft && typeof motivB === 'string' && bahn(motivB)(t), nah = p?.person || p?.teil ? 0.3 * p.T + 0.4 + (pB.zug ?? 0) * (p.tempo ?? 0) * Math.max(0, -Math.cos(az - p.kurs)) : 0
      const erst = k(1), fern = nah && Math.hypot(erst.s, Math.max(0, erst.pos[1] - p.y - p.hoch))
      return fern < nah ? k(nah / fern) : erst
    }

    let bildBei, ende
    // If someone walks past the standing camera and stops behind it, size and side there count: that is the moment the camera stands there for
    const laeufer = typeof motivB === 'string' && (teilZiel(motivB, szene.objekte)?.id ?? motivB), wo = !vorher && f.art === 'stand' && szene.objekte[laeufer]?.form?.startsWith('person.') && bahn(laeufer)
    let laenger = 1
    const startK = () => {
      if (vorher) return vorher.k
      const k = frei(t0, 0, azA); if (!wo) return k
      const a = wo(t0), e = wo(t1), v = wo(mix(t0, t1, 0.75)), x = k.pos[0] - a.x, z = k.pos[2] - a.z, dx = e.x - a.x, dz = e.z - a.z
      if (dx * x + dz * z <= x * x + z * z || Math.hypot(e.x - v.x, e.z - v.z) >= 0.15 * Math.hypot(dx, dz)) return k
      const dort = frei(t1, 1, s0 === undefined && s1 === undefined ? azA : az0(SEITEN[s1 ?? s0] ?? s1 ?? s0, kursVon(motivB, t1)), true)
      laenger = dort.mm / mmZu(1); return dort
    }
    if (f.art === 'stand') {
      const k = startK(), zooms = g1 !== undefined && m1 === undefined
      const am = (u, t) => { const r = zwischen(t, u, azA); return ziele(k.pos, r, zooms && u > 0 ? undefined : mmZu(u) * laenger, xZu(t, u, r, k.pan), A) }
      const mmEnde = zooms ? am(1, t1).mm : mB
      bildBei = vomFleck((t, r) => { const u = s(t); return ziele(k.pos, r, zooms ? mA * (mmEnde / mA) ** u : mmZu(u) * laenger, xZu(t, u, r, k.pan), A) })
    } else if (f.art === 'schwenk' || f.art === 'reissschwenk') {
      const k = startK()
      const ziel = () => {
        if (f.nach === undefined && f.motiv === undefined) return { ...k, pan: k.pan - f.grad * RAD, mm: m1 ?? k.mm }
        const r = R(pB, t1, pB.groesse, Math.atan2(k.pos[0] - R(pB, t1, 'halbtotal', 0).x, k.pos[2] - R(pB, t1, 'halbtotal', 0).z))
        const zk = ziele(k.pos, r, g1 === undefined ? m1 ?? k.mm : m1, nx(f.platz ?? 'mitte', r, k.pan), A)
        return f.grad === undefined ? zk : { ...zk, pan: k.pan - f.grad * RAD }
      }
      bildBei = (t) => {
        const z = ziel(), u = s(t), d = f.grad === undefined ? kurz(z.pan - k.pan) : -f.grad * RAD
        return { pos: k.pos, pan: k.pan + d * u, tilt: mix(k.tilt, z.tilt, u), mm: k.mm * (z.mm / k.mm) ** u, D: mix(k.D, z.D, u) }
      }
    } else if (f.art === 'gleiten') { // sideways, the view stays on the subject: foreground and background move at different speeds
      const k = startK(), weite = f.weite ?? klemm(0.18 * k.D, 0.12, 2.5), mitte = vorher ? 0 : 0.5
      bildBei = vomFleck((t, r) => {
        const u = s(t), w = weite * (u - mitte)
        return ziele([k.pos[0] + w * Math.cos(k.pan), k.pos[1], k.pos[2] - w * Math.sin(k.pan)], r, mmZu(u), xZu(t, u, r, k.pan), A)
      })
    } else if (f.art === 'vorbei') { // past a thing: it stands large and cut off at the edge of the frame
      const sgn = f.seite === 'rechts' ? -1 : 1, anteil = f.anteil ?? 0.3, weite = f.weite ?? 0.2, x = f.platz === undefined ? 0.22 * sgn : undefined, groesse = g1 ?? 'halbnah'
      const stelle = (t, wohin) => {
        const u = bahn(f.an)(t), az = Math.atan2(u.x - R(pB, t, 'nah', 0).x, u.z - R(pB, t, 'nah', 0).z), r = R({ ...pB, motiv: motivB }, t, groesse, az)
        const dx = r.x - u.x, dz = r.z - u.z, weg = Math.max(Math.hypot(dx, dz), 0.3), ex = dx / weg, ez = dz / weg, c = Math.abs(Math.cos(az - (u.kurs ?? 0))), q = Math.abs(Math.sin(az - (u.kurs ?? 0)))
        const halb = (u.breit * c + u.lang * q) / 2, tief = (u.breit * q + u.lang * c) / 2, frei = klemm(1.1 * halb, 0.4, 1.5), hinten = frei + 2 * tief, W = weg + tief + frei
        const y = wB === 'augenhoehe' && w1 === undefined ? klemm(Math.min(r.auge, u.y + 0.85 * u.hoch), 0.15, Infinity) : Math.max(0.1, winkelHoehe(wB)(W, (r.lo + r.hi) / 2, r.auge))
        let mm = m1 ?? m0 ?? 40, k
        for (let lauf = 0; lauf < 8; lauf++) {
          const th = SENSOR / (2 * mm), xm = x ?? nx(f.platz, r, Math.atan2(-ex, -ez)), soll = Math.atan((1 - 2 * anteil) * th) + Math.atan(xm * sgn * th)
          let a = 0, b = halb + 4
          for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (Math.atan((m - halb) / hinten) - Math.atan(m / W) < soll) a = m; else b = m }
          const quer = (a + wohin) * sgn
          k = ziele([u.x - ex * (tief + frei) - ez * quer, y, u.z - ez * (tief + frei) + ex * quer], r, m1 === undefined && m0 === undefined ? undefined : mm, xm, A)
          mm = k.mm
        }
        return k
      }
      const mitte = (t0 + t1) / 2, p0 = bahn(f.an)(t0), p1 = bahn(f.an)(t1), steht = Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.1 // if the thing stands still, the camera stands too and pans
      const orte = steht && [-0.5, 0.5].map((q) => stelle(mitte, q * weite)), xm = x ?? 0
      bildBei = (t) => {
        if (!steht) return stelle(t, weite * (s(t) - 0.5))
        const u = s(t), pos = orte[0].pos.map((q, j) => mix(q, orte[1].pos[j], u))
        return ziele(pos, R({ ...pB, motiv: motivB }, t, groesse, Math.atan2(pos[0] - R(pB, t, 'nah', 0).x, pos[2] - R(pB, t, 'nah', 0).z)), mix(orte[0].mm, orte[1].mm, u), xm, A)
      }
    } else if (f.art === 'enthuellen' || f.art === 'verhuellen') {
      const zu = f.art === 'verhuellen', vorn = bahn(f.hinter)(zu ? t1 : t0), r0 = R(pB, zu ? t1 : t0, pB.groesse, azA), ab = Math.hypot(vorn.x - r0.x, vorn.z - r0.z)
      const linie = Math.atan2(vorn.x - r0.x, vorn.z - r0.z), weit = ab + Math.max(1, ab * 0.35)
      const azEnde = zu ? azA : s1 !== undefined ? azB : linie + 40 * RAD * (kurz(azA - linie) < 0 ? -1 : 1)
      pB.az = zu ? linie : azEnde
      bildBei = (t) => {
        const u = zu ? 1 - s(t) : s(t), r = R(pB, t, pB.groesse, azEnde), z = loese(r, azEnde, hB, mB, nx(pB.platz, r, azEnde), A)
        const dist = mix(weit, Math.hypot(z.pos[0] - r.x, z.pos[2] - r.z), u), az = linie + kurz(azEnde - linie) * u
        const y = mix(klemm(Math.min(vorn.y + vorn.hoch * 0.7, z.pos[1]), 0.1, Infinity), z.pos[1], u)
        return ziele([r.x + dist * Math.sin(az), y, r.z + dist * Math.cos(az)], r, mB, nx(pB.platz, r, az) * u, A)
      }
    } else if (f.art === 'pov') {
      const mm = m1 ?? m0 ?? 35
      bildBei = (t) => {
        const p = bahn(motivB)(t), pos = [p.x - 0.32 * Math.sin(p.kurs) * p.T / 1.9, p.y + p.hoch - 0.065 * p.T, p.z - 0.32 * Math.cos(p.kurs) * p.T / 1.9]
        if (f.nach === undefined) return { pos, pan: p.kurs, tilt: 0, mm, D: 5 }
        // without a size, look at face and chest
        const q = { ...pB, motiv: f.nach, groesse: g1 ?? 'nah' }, r = R(q, t, q.groesse, Math.atan2(pos[0] - R(q, t, 'nah', 0).x, pos[2] - R(q, t, 'nah', 0).z))
        return ziele(pos, r, g1 !== undefined && m1 === undefined ? undefined : mm, nx(f.platz ?? 'mitte', r, p.kurs), A)
      }
    } else if (f.art === 'schulter') {
      const links = s1 === 'links', seite = links ? -1 : 1, x = f.platz !== undefined ? undefined : 0.25 * seite, groesse = g1 ?? 'halbnah'
      bildBei = (t) => {
        const u = bahn(f.ueber)(t), r = R({ ...pB, motiv: motivB }, t, groesse, Math.atan2(u.x - R(pB, t, 'nah', 0).x, u.z - R(pB, t, 'nah', 0).z))
        const dx = r.x - u.x, dz = r.z - u.z, weg = Math.max(Math.hypot(dx, dz), 0.3), ex = dx / weg, ez = dz / weg
        let mm = m1 ?? m0 ?? 40, k
        for (let lauf = 0; lauf < 8; lauf++) {
          const zurueck = klemm(0.022 * mm, 0.8, 4) // long focal length: farther back, otherwise the foreground head fills the frame
          const th = SENSOR / (2 * mm), xm = x ?? nx(f.platz, r, Math.atan2(-ex, -ez))
          // sideways offset at which the foreground head is at the frame edge (0.6)
          const soll = Math.atan(0.6 * th) + Math.atan(xm * seite * th)
          let a = 0, b = 2
          for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (Math.atan(m / zurueck) - Math.atan(m / (weg + zurueck)) < soll) a = m; else b = m }
          const quer = Math.max(a, 0.22) * seite
          const pos = [u.x - ex * zurueck - ez * quer, u.y + u.hoch - 0.05 * u.T, u.z - ez * zurueck + ex * quer]
          k = ziele(pos, r, m1 === undefined && m0 === undefined ? undefined : mm, xm, A)
          mm = k.mm
        }
        return k
      }
    } else {
      bildBei = (t) => frei(t, s(t), azZeit(t), live, zusammen ? { ...ruhig(t), ruhig: true } : undefined)
    }
    const mitRoll = (t) => { const k = bildBei(zeit(t)); return { ...k, roll: mix(rollA, rollB, s(t)) } }
    const k = mitRoll(t1)
    const fest = ['stand', 'schwenk', 'reissschwenk', 'pov', 'schulter', 'gleiten', 'vorbei'].includes(f.art)
    ende = fest ? ablesen({ ...pB, motiv: f.art === 'pov' ? f.nach ?? motivB : motivB, groesse: g1 ?? (typeof gB === 'object' ? 'halbtotal' : gB) }, k, t1)
      : { ...pB, az: /huellen$/.test(f.art) ? pB.az : azZeit(t1), mm: mB }
    if (vorher) {
      const a = vorher.k, b = mitRoll(t0), weg = Math.hypot(...a.pos.map((x, j) => x - b.pos[j])), dreh = Math.hypot(kurz(a.pan - b.pan), a.tilt - b.tilt) / RAD
      if (weg > 0.6 || dreh > 12) hinweise.push(`kamera.fahrten[${i}]: camera jumps at ${t0.toFixed(2)} s by ${weg.toFixed(1)} m and ${dreh.toFixed(0)}°, that becomes a fast motion. Another viewpoint belongs in its own shot (cut)`)
    }
    vorher = { p: ende, k }
    const am = f.art !== 'pov' && typeof motivB === 'string' && teilZiel(motivB, szene.objekte), wer = am ? /^(kopf|gesicht)$/.test(am.teil) && am.id : f.art !== 'pov' && szene.objekte[motivB]?.form?.startsWith('person.') && motivB
    return { t0, t1, bildBei: mitRoll, wer }
  })
  const kopfY = (id, t) => teilOrt?.(id, t)?.kopf ?? teilOrt?.(id, t, 'kopf', true)?.[1] ?? 0
  /** How far the head currently is above or below its calm path, one step takes about 1/3 s. */
  const nickt = (id, t) => { let s = 0, g = 0; for (let i = -6; i <= 6; i++) { const w = 7 - Math.abs(i); s += w * kopfY(id, zeit(t + i / 24)); g += w } return kopfY(id, t) - s / g }

  // one frame as a row of numbers: x, y, z, pan, tilt, ln mm, roll, ln distance
  const reihe = (k) => [...k.pos, k.pan, k.tilt, Math.log(k.mm), k.roll, Math.log(k.D)]
  const gleichPan = (a, b) => { a[3] = b[3] + kurz(a[3] - b[3]); return a }
  /** Continue in a straight line beyond the limit, so the blend stays without a kink. */
  const weiter = (g, t) => {
    const rand = t > g.t1 ? g.t1 : t < g.t0 ? g.t0 : null
    if (rand === null) return reihe(g.bildBei(t))
    const h = Math.min(bild, (g.t1 - g.t0) / 4), a = reihe(g.bildBei(rand)), b = gleichPan(reihe(g.bildBei(rand === g.t1 ? rand - h : rand + h)), a)
    return a.map((x, j) => x + (x - b[j]) / h * Math.abs(t - rand))
  }
  const bilder = Math.round((szene.dauer - ab) * szene.fps) + 1, roh = [], leute = []
  let pan = null
  for (let i = 0; i < bilder; i++) {
    const t = ab + i * bild
    let n = segmente.findIndex((g) => t <= g.t1 + 1e-9); if (n < 0) n = segmente.length - 1
    let v = null
    leute.push([[segmente[n].wer, 1]])
    for (const j of [n - 1, n]) { // boundary between j and j+1
      const a = segmente[j], b = segmente[j + 1]; if (!a || !b) continue
      const w = Math.min(0.5, (a.t1 - a.t0) * 0.48, (b.t1 - b.t0) * 0.48), u = (t - a.t1 + w) / (2 * w)
      if (u <= 0 || u >= 1) continue
      const x = weiter(a, t), y = gleichPan(weiter(b, t), x), m = glatt(u)
      v = x.map((q, k) => mix(q, y[k], m)); leute[i] = [[a.wer, 1 - m], [b.wer, m]]
    }
    v ??= reihe(segmente[n].bildBei(t))
    v[3] = pan = pan === null ? v[3] : pan + kurz(v[3] - pan)
    roh.push(v)
  }
  // What is computed is carried out by someone: mass, reaction time, small overshoot
  const fertig = traege(roh, szene.fps, szene.koerper?.halterung).map(([x, y, z, pan, tilt, lm, roll, ld], i) => {
    const D = Math.exp(ld), t = zeit(ab + i * bild), mit = teilOrt ? leute[i].reduce((s, [id, w]) => { const g = id && w * dicht(KOPF * bahn(id)(t).T * Math.exp(lm) * A / (SENSOR * D)); return g > 0 ? s + g * MITGEHEN * nickt(id, t) : s }, 0) : 0, h = Math.max(0.1, y + mit), r = (q) => Math.round(q * 1e5) / 1e5 + 0
    return { t, ort: [r(x), r(h), r(z)], ziel: [r(x - D * Math.sin(pan) * Math.cos(tilt)), r(h + D * Math.sin(tilt)), r(z - D * Math.cos(pan) * Math.cos(tilt))], mm: r(klemm(Math.exp(lm), 8, 300)), rollen: r(roll / RAD) }
  })
  for (const [i, f] of liste.entries()) { // ordered from the front, but the figure walks past: otherwise only whoever sees the video notices
    const g = paar(f.seite).at(-1), id = typeof f.motiv === 'string' && (teilZiel(f.motiv, szene.objekte)?.id ?? f.motiv)
    if (g === undefined || Math.abs(kurz((SEITEN[g] ?? g) * RAD)) > 60.5 * RAD || !szene.objekte[id]?.form?.startsWith('person.') || !['stand', 'gleiten', 'heran', 'zurueck'].includes(f.art)) continue
    const da = fertig.filter((k) => k.t >= f.t0 && k.t <= f.t1), hinten = da.filter((k) => { const p = bahn(id)(k.t); return Math.abs(kurz(Math.atan2(k.ort[0] - p.x, k.ort[2] - p.z) - p.kurs)) < 75 * RAD })
    if (hinten.length > 0.7 * da.length) hinweise.push(`kamera.fahrten[${i}]: "${id}" is seen from behind ${Math.round(100 * hinten.length / da.length)} % of the time, front was asked for. With "${f.art}" side and size apply at the start of the move. Ride along ("vorweg", "begleiten") or split where the figure walks past`)
  }
  return fertig
}

/** Prints keys for further editing. raster in seconds thins them out, start and end stay. */
export function alsText(kamera, raster = 0) {
  const k = kamera.schluessel, schritt = raster > 0 ? Math.max(1, Math.round(raster / (k[1]?.t - k[0].t || 1))) : 1
  const zeilen = k.filter((_, i) => i % schritt === 0 || i === k.length - 1).map((s) => JSON.stringify({ t: Math.round(s.t * 1e6) / 1e6, ort: s.ort, ziel: s.ziel, mm: s.mm, ...(s.rollen ? { rollen: s.rollen } : {}) }))
  return `{ "halterung": "${kamera.halterung}", "staerke": ${kamera.staerke}, "schluessel": [\n${zeilen.join(',\n')}\n] }`
}
