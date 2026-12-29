// Compute time of the video models (python/kette.py); the values live only here. Do not load from buehne.js or format.js: every new measurement would change the ID of all runs.

/**
 * Seconds on the M4 Pro, models loaded, measured on single runs. Every sum is an extrapolation.
 * ltx: the one pass, 8 + 3 steps, per frame at 768x512, from one run. wuchs: exponent over the area, estimated. halb: only every second frame computed, estimated. entwurf: share of the whole pass, estimated.
 * Measured with LTX-2.3. LTX-2.5 needed 567 instead of 556 s for the same film, the values apply to both.
 * The others apply to the slots:
 * umwelt: small LTX at 576x320 per film frame, halb = only every second one computed. oberflaeche: Wan, one step at 1152x640, per computed frame.
 * laden: models and texts, once per film. engine: all passes per frame, plus setup and check per shot (check: film-kurier.json, four pages at once, 27 s for 16). abnahme: per shot, next to the GPU.
 */
export const ZEITEN = { ltx: 205.5 / 97, wuchs: 1.2, halb: 40 / 65, entwurf: 0.34, umwelt: { halb: 40 / 97, voll: 65 / 97 }, oberflaeche: 22 / 49, laden: 30, engine: { bild: 0.09, einstellung: 1, pruefen: 1.7 }, abnahme: 10 }
/** What python/kette.py, bearbeiten.py and wan.py define: long edge, up to how many pixels per frame every second frame is enough, frames per compute pass, their overlap (umwelt: and the shortest length at the end). */
export const KETTE = { breite: 1152, motiv: 24, kamera: 48, umwelt: [97, 25, 65], oberflaeche: [57, 5] }

const FLAECHE = 1152 * 640
/** Format at full size, both edges divisible by 64. */
const groesse = ([b, h]) => [b, h].map((n) => Math.round(n * KETTE.breite / Math.max(b, h) / 64) * 64)
/** Next length takt * k + 1. */
const auf = (n, takt) => n + ((1 - n) % takt + takt) % takt
/** Frames over all compute passes including overlap: abschnitte() in bearbeiten.py, stuecke() in wan.py. */
export function umweltBilder(n) {
  const [fenster, ueber, kurz] = KETTE.umwelt
  let ende = Math.min(n, fenster), summe = ende
  for (let z; ende < n; ende = z) { z = Math.min(n, ende - ueber + fenster); summe += Math.max(kurz, z - ende + ueber) }
  return summe
}
export function oberflaechenBilder(n) {
  const [fenster, ueber] = KETTE.oberflaeche, lang = (k) => auf(Math.ceil((n + (k - 1) * ueber) / k), 4)
  let k = 1
  while (lang(k) > fenster) k++
  return k * lang(k)
}
/** Effects the base already paints. What only a later stage paints costs nothing here. */
export const gemalt = (effekte) => Object.values(effekte ?? {}).filter((e) => e.stufen?.includes('umwelt')).length
/** grenze: KETTE for the slots, there Wan repaints the filled-in frames. ENDE for the one pass, there they stay as they are (kette.py). */
export const ENDE = { motiv: 6, kamera: 20 }
export const ruhig = (fluss, effekte = 0, grenze = ENDE) => !effekte && fluss.motiv <= grenze.motiv && fluss.kamera <= grenze.kamera

/** Video time in seconds without loading. normal: one LTX pass at the scene size, entwurf: its first part. umwelt, oberflaeche: the slot stages, pro rata for areas other than 1152x640. Without fluss: moving. */
export function rechenzeit(bilder, format, fluss, effekte = 0) {
  const [b, h] = groesse(format), teil = b * h / FLAECHE, takt = (grenze) => { const jedes = fluss && ruhig(fluss, effekte, grenze) ? 2 : 1; return [jedes, umweltBilder((auf(bilder, 8 * jedes) - 1) / jedes + 1)] }
  const [slot, vorn] = takt(KETTE), [jedes, gerechnet] = takt(ENDE)
  const umwelt = teil * slot * vorn * ZEITEN.umwelt[slot === 2 ? 'halb' : 'voll']
  const oberflaeche = teil * oberflaechenBilder(auf(bilder, 4)) * ZEITEN.oberflaeche
  // jedes * gerechnet - jedes + 1: back into film frames, calm as well as moving
  const normal = ZEITEN.ltx * (jedes * gerechnet - jedes + 1) * (jedes === 2 ? ZEITEN.halb : 1) * (format[0] * format[1] / (768 * 512)) ** ZEITEN.wuchs
  return { normal, entwurf: normal * ZEITEN.entwurf, umwelt, oberflaeche }
}

/** What one shot costs in the video models, in seconds. */
export function kosten(szene, fluss) {
  const n = gemalt(szene.effekte), z = rechenzeit(szene.bilder, szene.groesse, fluss, n)
  return { bilder: szene.bilder, groesse: szene.groesse, ruhig: ruhig(fluss, n), ruhigImSlot: ruhig(fluss, n, KETTE), umwelt: Math.round(z.umwelt), oberflaeche: Math.round(z.oberflaeche), video: Math.round(z.normal) }
}
/** The two LTX that paint everything in one pass from depth, outlines and texts: name in the film, name to read. VORGABE applies without "profil". It is also in python/kette.py and werkzeuge/stufen.sh, test/kosten.test.js keeps all three equal. */
export const LTX = { ltx23: 'LTX-2.3', ltx25: 'LTX-2.5' }, VORGABE = 'ltx25'
export const verlangt = (profil) => profil ?? VORGABE
/** Does this profile paint in one pass? All others are slots, they start from the coloured 3D video. */
export const einDurchgang = (profil) => Object.hasOwn(LTX, verlangt(profil))
/** Video time in the profile. video: the one LTX pass. */
export const imProfil = (profil, video, umwelt, oberflaeche) => einDurchgang(profil) ? video : profil === 'leicht' ? oberflaeche : umwelt + oberflaeche
const dauer = (s) => s < 90 ? Math.round(s) + ' s' : (s / 60).toFixed(1) + ' min'

export const kostenText = (k) => `COST video about ${dauer(k.video)} (${k.bilder} frames at ${k.groesse.join('x')}, ${k.ruhig ? 'calm, only every second frame computed' : 'moving, every frame computed'})`

/** Total for a film including loading and engine. The line itself says what is left out. profil: a slot, else the one LTX pass counts. teile: [{bilder, fps, kosten, von?, bis?}], von and bis are the edit: often more is computed than is seen. A second line names shots one frame above the last 8k+1 step. */
export function filmKosten(teile, profil) {
  const da = teile.filter((x) => x.kosten).map((x) => ({ ...x, kosten: { ...x.kosten, video: imProfil(profil, x.kosten.video, x.kosten.umwelt, x.kosten.oberflaeche) } })), summe = (k) => da.reduce((s, x) => s + x.kosten[k], 0), film = da.reduce((s, x) => s + (x.bis ?? x.bilder / x.fps) - (x.von ?? 0), 0)
  if (!da.length) return ''
  const { bild, einstellung, pruefen } = ZEITEN.engine, engine = da.reduce((s, x) => s + x.bilder * bild + einstellung + pruefen, 0), laenge = summe('video') + engine
  // Only for "szenen" (fenster): there the computed length follows from the visible one (gerechnet() in szenen.js, at least 25), otherwise "sekunden" sets it
  const knapp = da.flatMap((x) => {
    const n = Math.round(x.bis * x.fps); if (!x.fenster || x.gekuerzt || n % 8 !== 2 || n < 26 || x.bilder !== n + 7) return []
    const z = (bilder) => { const r = rechenzeit(bilder, x.groesse, (einDurchgang(profil) ? x.kosten.ruhig : x.kosten.ruhigImSlot) ? { motiv: 0, kamera: 0 } : undefined); return imProfil(profil, r.normal, r.umwelt, r.oberflaeche) + bilder * bild }
    return [`${x.id} (${n} visible, ${x.bilder} computed) about ${dauer(z(x.bilder) - z(x.bilder - 8))}`]
  })
  return `COST film: about ${dauer(laenge + ZEITEN.laden)} for ${film.toFixed(1)} s (${profil ? `profile ${profil}${profil === 'voll' ? ' without the effects stage' : ''}, ` : ''}video ${dauer(summe('video'))}, engine ${dauer(engine)}, loading ${dauer(ZEITEN.laden)}), per 30 s ${dauer(laenge * 30 / film + ZEITEN.laden)}. Extrapolated from ${einDurchgang(profil) ? `a single run (205.5 s for 4 s at 768x512)` : 'single measurements'}, without natural motion, look, edit and second throws. Most expensive: ${[...da].sort((a, b) => b.kosten.video - a.kosten.video).slice(0, 3).map((x) => `${x.id} ${dauer(x.kosten.video)}`).join(', ')}` + (knapp.length ? `\nNOTE 1 frame (${(1 / da[0].fps).toFixed(2)} s of film) shorter saves 8 computed frames: ${knapp.join(', ')}` : '')
}
