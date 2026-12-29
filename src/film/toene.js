// Sound list: what makes a noise when, on the finished film's time. Comes from the engine, needs no video and no model. python/klang.py then builds and places the sounds.
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mitBuehne } from '../engine/lauf.js'
import { geht, natuerlich } from '../szene/format.js'
import { erlaubt, karte, laenge, miss, plane, rechenlauf, uebergangDatei, zeitplan, zugleich } from './film.js'

/** Film second for second t of the shot, null = cut away. One frame off still counts: what lands exactly on the cut should be heard. teil: from plane(), with von and tempo. */
export function filmsekunde(teil, t, fps) {
  const b = t * fps - teil.von
  if (b < -1 || b > teil.bis - teil.von + 1) return null
  if (!teil.tempo) return (teil.start + Math.min(teil.bis - teil.von, Math.max(0, b))) / fps
  const k = zeitplan(teil.tempo, teil.von, teil.bis, fps).findIndex((x) => x >= b - 1e-6)
  return (teil.start + (k < 0 ? teil.bilder - 1 : k)) / fps
}

/** Writes ausgabe/<film>/toene.json: {sekunden, schnitte: [{id, t, bis}], ereignisse: [{t, art, wer, grad, meter, wucht?, bis?, voll?, weiter?, text?}]}. */
export async function toene(f) {
  const hinweise = [], teile = [], laeufe = [], hart = { art: 'schnitt', bilder: 0 }
  for (const [i, e] of f.einstellungen.entries()) {
    const verschmolzen = e.uebergang.art === 'verschmelzen', mitte = verschmolzen && uebergangDatei(f, f.einstellungen[i - 1], e)
    if (mitte && existsSync(mitte)) teile.push({ id: `${f.einstellungen[i - 1].id}-${e.id}`, von: 0, bis: miss(mitte, f.fps).bilder, uebergang: hart }) // the same middle that the cut also inserts
    else if (mitte) hinweise.push(`[${e.id}] the morphed middle is not computed yet, after that everything from here on shifts. Then run again`)
    const { lauf } = e.video === undefined || e.lauf ? await rechenlauf(f, e) : {}, n = e.video === undefined ? lauf.szene.bilder : miss(await erlaubt(f, e.video, 'video', [e.ordner]), f.fps).bilder
    const von = Math.round((e.von ?? 0) * f.fps), bis = e.bis === undefined ? n : Math.round(e.bis * f.fps)
    laeufe.push({ e, lauf, teil: teile.push({ id: e.id, von, bis, tempo: e.tempo, laenge: laenge(e, von, bis, f.fps), uebergang: verschmolzen ? hart : e.uebergang }) - 1 })
  }
  if (laeufe.some(({ e, lauf }) => lauf && e.video === undefined && e.natuerlich && Object.values(lauf.szene.objekte).some((o) => geht(o) && natuerlich(o)))) hinweise.push('Footsteps still come from the simple gait. Run again after "film bewegen" or "alles", then they will sit right')
  const plan = plane(f.endkarte ? [...teile, karte(f)] : teile, f.fps), rund = (x) => +x.toFixed(2), ereignisse = []
  const roh = await zugleich(laeufe, ({ lauf }) => lauf ? mitBuehne(lauf, (seite) => seite.evaluate(() => window.regie.toene())) : [])
  for (const [i, liste] of roh.entries()) {
    const teil = plan.teile[laeufe[i].teil], szene = laeufe[i].e.uhr?.szene, wann = (t) => filmsekunde(teil, t, f.fps), anfang = rund(teil.start / f.fps), ende = rund((teil.start + teil.bilder) / f.fps)
    for (const x of liste) {
      const t = wann(x.t), { art, bilder } = laeufe[i].e.uebergang, spanne = 0.1 + (art === 'verschmelzen' ? 0 : bilder / f.fps)
      const schon = (y) => y.art === x.art && y.wer === x.wer && y.szene === szene && y.nr !== i && szene !== undefined && Math.abs(y.uhr - x.uhr) < 0.1 && y.t - (t ?? anfang) < spanne && (t ?? anfang) - y.t < 0.1 // on the cut both shots see it, a fade pulls the second one forward. Shown once more later, it also sounds once more
      if (x.bis === undefined) { if (t !== null && !ereignisse.some(schon)) ereignisse.push({ ...x, t: rund(t), szene, nr: i }); continue }
      const bis = wann(x.bis), davor = t === null && x.t * f.fps < teil.von; if (t === null && bis === null && !(davor && x.bis * f.fps > teil.bis)) continue
      const neu = { ...x, t: rund(t ?? anfang), bis: rund(bis ?? ende), voll: rund(wann(x.voll) ?? (x.voll * f.fps < teil.von ? anfang : ende)), ...(davor ? { weiter: true } : {}) }
      // If the effect runs across the cut, it is one noise and not a second beginning
      const vorher = ereignisse.findLast((y) => schon(y) || (neu.weiter && szene !== undefined && y.wer === x.wer && y.art === x.art && y.szene === szene && neu.t - y.bis < 0.1))
      if (vorher) { if (vorher.voll >= vorher.bis) vorher.voll = neu.voll; vorher.bis = neu.bis } else ereignisse.push({ ...neu, szene, nr: i })
    }
  }
  for (const x of ereignisse) { delete x.szene; delete x.nr; delete x.uhr }
  ereignisse.sort((a, b) => a.t - b.t)
  const erg = { film: f.name, sekunden: plan.sekunden, schnitte: plan.teile.map((t) => ({ id: t.id, t: rund(t.start / f.fps), bis: rund((t.start + t.bilder) / f.fps) })), ereignisse }, ziel = join(f.ordner, 'toene.json')
  await mkdir(f.ordner, { recursive: true }); await writeFile(ziel, JSON.stringify(erg) + '\n')
  return { ...erg, ziel, hinweise }
}

/** One line per source, exclamation mark = heavy, in parentheses = already started before this frame. */
export function toeneZeilen({ sekunden, schnitte, ereignisse }) {
  const gruppen = Map.groupBy(ereignisse, (e) => `${e.art.toUpperCase()} ${e.wer}`)
  const spanne = (l, k) => { const x = l.map((e) => e[k]), [a, b] = [Math.min(...x), Math.max(...x)]; return a === b ? a : `${a} to ${b}` }
  return [`FILM ${sekunden} s, shots from ${schnitte.map((s) => `${s.t} ${s.id}`).join(', ')}`,
    ...[...gruppen].map(([wer, l]) => `${wer}: ${l.map((e) => (e.weiter ? '(' + e.t + ')' : e.t) + (e.bis === undefined ? '' : '..' + e.bis) + (e.wucht >= 3 ? '!' : '')).join(' ')} s | ${spanne(l, 'meter')} m, ${spanne(l, 'grad')} deg${l[0].text ? ' | ' + l[0].text : ''}`)]
}
