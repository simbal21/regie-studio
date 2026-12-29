// Camera suggestions: compute candidates, measure them, print the best as ready sentences. The LLM picks instead of guessing coordinates.
import { writeFile, mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { mensch } from './format.js'
import { entfalte } from './kurz.js'
import { oeffneFilm } from '../film/film.js'
import { mitBuehne, oeffne, SzenenFehler, WURZEL } from '../engine/lauf.js'
import { budget } from '../pruefung/schnittpruefung.js'

const PROBEN = 3, NAH_DRAN = 5 // a thing this far from the subject's path is worth using as foreground, metres
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const orte = (o, von, bis) => { const w = o.weg?.filter((p) => p.t >= von - 0.5 && p.t <= bis + 0.5); return w?.length ? w.map((p) => p.ort) : o.weg?.length ? [o.weg.findLast((p) => p.t <= von)?.ort ?? o.weg[0].ort] : [o.ort ?? [0, 0, 0]] }

/** Camera sentences per kind, the usual and the bold. motiv: main figure or thing. */
export function kandidaten(szene, motiv, von = 0, bis = szene.dauer) {
  const o = szene.objekte[motiv], m = mensch(o), hier = orte(o, von, bis), laeuft = hier.length > 1 && abstand(hier[0], hier.at(-1)) > 1, kopf = m ? motiv + '.kopf' : motiv, aus = []
  const dazu = (art, ...l) => l.forEach((satz) => aus.push({ art, satz }))
  const nahe = Object.entries(szene.objekte).filter(([id, x]) => id !== motiv && !x.schwarm && x.an !== motiv && !/^(env\.|kulisse$)/.test(x.form)).map(([id, x]) => ({ id, x, d: Math.min(...orte(x, von, bis).flatMap((a) => hier.map((b) => abstand(a, b)))) })).filter((x) => x.d < NAH_DRAN).sort((a, b) => a.d - b.d)
  dazu('weit', `gleiten ${motiv} total 24mm links`, `gleiten ${motiv} total 24mm rechts tief`, `stand ${motiv} total 18mm froschperspektive vorn_links`, `stand ${motiv} total 24mm vogel`)
  for (const s of ['vorn_links', 'vorn_rechts']) dazu('halb', `${laeuft ? 'vorweg' : 'heran'} ${motiv} halbtotal>halbnah 24mm tief ${s}`)
  for (const s of ['links', 'rechts']) dazu('halb', `${laeuft ? 'begleiten' : 'gleiten'} ${motiv} halbnah 35mm ${s}`)
  if (laeuft) dazu('halb', `verfolgen ${motiv} halbnah 24mm hinten_links`)
  for (const s of ['vorn_links', 'vorn_rechts']) dazu('nah', `${laeuft ? 'vorweg' : 'stand'} ${kopf} nah 50mm ${s}`)
  if (m) dazu('detail', `stand ${motiv}.handR detail 50mm vorn_rechts`, `stand ${motiv}.handL detail 50mm vorn_links`)
  else dazu('detail', `heran ${motiv} gross>detail 85mm vorn_links`)
  for (const { id } of nahe.filter(({ x }) => !mensch(x) && !x.weg).slice(0, 3)) dazu('durch', `vorbei an ${id} ${motiv} halbtotal 35mm links 25%`, `vorbei an ${id} ${motiv} halbtotal 35mm rechts 25%`)
  for (const { id } of nahe.filter(({ x }) => mensch(x)).slice(0, 2)) dazu('blick', `schulter ${motiv} ueber ${id} halbnah 50mm`, `pov ${id} nach ${motiv} 28mm`)
  return aus
}

/** 0 to 1 per property, multiplied: a total failure cannot be made up for by anything. */
function note(motiv, m, b, art) {
  const r = m.map((x) => x.objekte[motiv]), frei = Math.min(...r.map((x) => x.frei ?? (x.bild > 0.002 ? 1 : 0))), im = Math.min(...r.map((x) => x.imBild ?? 1)), steckt = m.some((x) => x.kameraIn.length)
  const vorn = m.reduce((s, x) => s + x.fluss.vorn, 0) / m.length, lebt = b.hinten.flaeche + b.dinge.flaeche, da = Math.min(...r.map((x) => x.bild))
  if (steckt || da < 0.002) return null
  const rahmen = art === 'nah' || art === 'detail' ? 1 : Math.min(1, 0.4 + im)
  return { wert: Math.min(1, frei * 1.15) * rahmen * (1 + Math.min(0.3, vorn)) * (1 + Math.min(0.3, 4 * lebt)) * (1 + Math.min(0.3, b.summe / 2)), frei, vorn, lebt, summe: b.summe }
}

const auswahl = (aus) => Object.values(Object.groupBy(aus.sort((x, y) => y.wert - x.wert), (x) => x.art)).flatMap((l) => l.slice(0, l[0].art === 'halb' ? 2 : 1)).sort((x, y) => y.wert - x.wert)
/** Best camera per kind for a time slice of a film. wo: shot or "von..bis" in seconds of the (first) scene. wurzel: as in oeffneFilm, ausgabe/ lives there. */
export async function blickwinkel(pfad, wo, motivWunsch, { wurzel = resolve(process.env.REGIE_ORDNER || WURZEL) } = {}) {
  const f = await oeffneFilm(pfad, { wurzel }), e = f.einstellungen.find((x) => x.id === wo) ?? (/^[\d.]+\.\.[\d.]+$/.test(wo ?? '') ? null : f.einstellungen[0])
  const vorbild = e ?? f.einstellungen.find((x) => x.uhr) ?? f.einstellungen[0], roh = entfalte(JSON.parse(vorbild.lauf.text), [])
  if (!e) { if (!vorbild.uhr) throw new SzenenFehler(['blickwinkel: von..bis only works for films with "szenen"']); roh.fenster = wo.split('..').map(Number) }
  const s0 = vorbild.lauf.szene, [von, bis] = roh.fenster ?? [0, s0.dauer], [a, z] = e?.uhr ? [e.uhr.von, e.uhr.bis] : [von, bis]
  const motiv = motivWunsch ?? Object.entries(s0.objekte).find(([, o]) => o.tags.some((g) => g.muss))?.[0] ?? Object.entries(s0.objekte).find(([, o]) => mensch(o) && !o.schwarm)?.[0]
  if (!s0.objekte[motiv]) throw new SzenenFehler([`blickwinkel: name a subject (${Object.keys(s0.objekte).join(', ')})`])
  const dir = join(f.ordner, 'blickwinkel'), aus = []; let beste = []
  const probe = join(f.basis, `.film-${process.pid}-blickwinkel.json`) // next to the film, otherwise relative paths are wrong (bewegung, bilder)
  await mkdir(dir, { recursive: true })
  const dauer = Math.min(s0.dauer, Math.max(0.5, z - a)), zeiten = Array.from({ length: PROBEN }, (_, i) => dauer * (0.12 + 0.76 * i / (PROBEN - 1)))
  await mitBuehne(vorbild.lauf, async (seite) => {
    for (const k of kandidaten({ ...s0, objekte: Object.fromEntries(Object.entries(roh.objekte).map(([id, o]) => [id, { ...s0.objekte[id], ...o }])) }, motiv, a, z)) {
      await writeFile(probe, JSON.stringify({ ...roh, kamera: k.satz })) // oeffne only reads files
      const lauf = await oeffne(probe, { orte: [join(wurzel, 'ausgabe')] }).catch((x) => { if (x instanceof SzenenFehler) return null; throw x }); if (!lauf) continue
      const r = await seite.evaluate(([s, b, ts]) => { window.regie.baue(s, b); return { m: ts.map((t) => window.regie.messe(t)), reihe: window.regie.flussreihe(), bilder: ts.map((t) => window.regie.verwischt(t, 0, 1)) } }, [lauf.szene, lauf.bewegungen, zeiten]).catch(() => null)
      if (!r) continue
      const w = note(motiv, r.m, budget(r.reihe), k.art); if (w) aus.push({ ...k, ...w, bilder: r.bilder })
    }
    beste = auswahl(aus)
    const jpg = await seite.evaluate(async ([zeilen, b, h]) => { // Sheet: one row per suggestion
      const c = Object.assign(document.createElement('canvas'), { width: 3 * b, height: zeilen.length * (h + 22) }), g = c.getContext('2d')
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.font = '15px sans-serif'
      for (const [i, z] of zeilen.entries()) {
        for (const [j, x] of z.bilder.entries()) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + x; await im.decode(); g.drawImage(im, j * b, i * (h + 22) + 22, b, h) }
        g.fillStyle = '#fff'; g.fillText(z.satz, 6, i * (h + 22) + 16)
      }
      return c.toDataURL('image/jpeg', 0.85).split(',')[1]
    }, [beste, 400, Math.round(400 * s0.groesse[1] / s0.groesse[0])])
    await writeFile(join(dir, 'bogen.jpg'), Buffer.from(jpg, 'base64'))
  }).finally(() => rm(probe, { force: true }))
  return { motiv, von: a, bis: z, beste, alle: aus.length, bild: join(dir, 'bogen.jpg') }
}
export const satzZeile = (x) => `${x.art.padEnd(6)} ${x.satz}   clear ${Math.round(x.frei * 100)} %, foreground ${Math.round(x.vorn * 100)} %, moving ${Math.round(x.summe * 100)} %/s`
