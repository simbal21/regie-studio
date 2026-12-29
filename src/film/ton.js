// Sound tracks in the cut: several files on film time, ducking under speech, loudness. Never recomputes a video.
import { spawnSync } from 'node:child_process'

export const TONARTEN = ['musik', 'sprache', 'geraeusch']
const FELDER = ['datei', 'art', 'von', 'bis', 'ab', 'laut', 'ein', 'aus', 'absenken', 'schleife']
const GRENZEN = { von: [-3600, 3600], bis: [-3600, 3600], ab: [0, 36000], laut: [0, 4], ein: [0, 60], aus: [0, 60], absenken: [0, 1] }
const RATE = 48000

/** "ton": path, {datei, …} or list of these. Returns the tracks with all defaults filled in. */
export function liesTon(x, wo, fehler, art = 'geraeusch') {
  if (x === undefined) return []
  return (Array.isArray(x) ? x : [x]).flatMap((roh, i) => {
    const s = typeof roh === 'string' ? { datei: roh } : roh, hier = Array.isArray(x) ? `${wo}[${i}]` : wo, vorher = fehler.length
    if (typeof s !== 'object' || s === null || Array.isArray(s) || typeof s.datei !== 'string' || !s.datei) { fehler.push(`${hier}: file path or {datei, …}`); return [] }
    for (const k of Object.keys(s)) if (!FELDER.includes(k)) fehler.push(`${hier}.${k}: unknown (allowed: ${FELDER.join(', ')})`)
    for (const [k, [a, z]] of Object.entries(GRENZEN)) if (s[k] !== undefined && !(Number.isFinite(s[k]) && s[k] >= a && s[k] <= z)) fehler.push(`${hier}.${k}: number ${a} to ${z}`)
    if (s.art !== undefined && !TONARTEN.includes(s.art)) fehler.push(`${hier}.art: ${TONARTEN.join(' | ')}`)
    if (s.schleife !== undefined && typeof s.schleife !== 'boolean') fehler.push(`${hier}.schleife: true or false`)
    if (s.von !== undefined && s.bis !== undefined && s.bis <= s.von) fehler.push(`${hier}.bis: must be after von`)
    if (fehler.length > vorher) return []
    const a = s.art ?? art, musik = a === 'musik'
    return [{ ...s, art: a, wo: hier, von: s.von ?? 0, ab: s.ab ?? 0, laut: s.laut ?? 1, ein: s.ein ?? 0.02, aus: s.aus ?? (musik ? 1 : 0.05), absenken: s.absenken ?? (musik ? 0.3 : 1), schleife: s.schleife ?? false }]
  })
}

/**
 * Places a track on film time. abschnitt: {start, ende} in seconds, the shot or the whole film.
 * Without "bis", speech plays to its end, also across the cut; everything else ends with the section.
 */
export function legeSpur(spur, abschnitt, filmEnde, laenge) {
  let start = abschnitt.start + spur.von, ab = spur.ab
  if (start < 0) { ab -= start; start = 0 } // there is nothing before the film
  const grenze = spur.bis !== undefined ? abschnitt.start + spur.bis : spur.art === 'sprache' ? filmEnde : abschnitt.ende
  const rest = spur.schleife ? Infinity : laenge - ab, dauer = Math.min(grenze, filmEnde, start + rest) - start
  return dauer > 0.01 ? { ...spur, start, ab, dauer } : null
}

/** Gain over film time: down to `rest` under speech, 0.25 s fade down before, 0.4 s back up after. */
export function huelle(sprache, rest) {
  const teile = sprache.map(([a, b]) => `clip(min((t-${(a - 0.25).toFixed(3)})/0.25,(${(b + 0.4).toFixed(3)}-t)/0.4),0,1)`)
  return `1-${(1 - rest).toFixed(3)}*clip(${teile.join('+')},0,1)`
}

/** ffmpeg inputs and graph: sound of the clips plus all tracks, exactly `proben` samples, float, not yet levelled. */
export function mischung(basis, spuren, proben) {
  const sprache = spuren.filter((s) => s.art === 'sprache').map((s) => [s.start, s.start + s.dauer]), sek = (x) => x.toFixed(5)
  const eingaben = ['-i', basis], graph = [`[0:a]aresample=${RATE},apad,atrim=end_sample=${proben}[c]`]
  for (const [i, s] of spuren.entries()) {
    eingaben.push(...(s.schleife ? ['-stream_loop', '-1'] : []), '-i', s.datei)
    const ein = Math.min(s.ein, s.dauer), aus = Math.min(s.aus, s.dauer)
    graph.push(`[${i + 1}:a:0]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start=${sek(s.ab)}:duration=${sek(s.dauer)},asetpts=N/SR/TB` +
      (ein > 0 ? `,afade=t=in:d=${sek(ein)}` : '') + (aus > 0 ? `,afade=t=out:st=${sek(s.dauer - aus)}:d=${sek(aus)}` : '') +
      `,volume=${s.laut},adelay=delays=${Math.round(s.start * RATE)}S:all=1,apad,atrim=end_sample=${proben}` +
      (s.absenken < 1 && sprache.length && s.art !== 'sprache' ? `,volume=eval=frame:volume='${huelle(sprache, s.absenken)}'` : '') + `[s${i}]`)
  }
  graph.push(spuren.length ? `[c]${spuren.map((_, i) => `[s${i}]`).join('')}amix=inputs=${spuren.length + 1}:duration=first:normalize=0[a]` : '[c]anull[a]')
  return [...eingaben, '-filter_complex', graph.join(';'), '-map', '[a]', '-c:a', 'pcm_f32le']
}

/** EBU R128 loudness in LUFS, null for silence. */
export function miss_lautheit(datei) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', datei, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const i = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(r.stderr ?? '')?.[1])
  return Number.isFinite(i) && i > -60 ? i : null
}

/** Final filter: to target loudness (at most 20 dB louder), limit peaks, fade out the last moment. */
export function pegel(datei, lautheit, sekunden) {
  const ist = lautheit === false ? null : miss_lautheit(datei)
  const ende = `afade=t=out:st=${Math.max(0, sekunden - 0.03).toFixed(5)}:d=0.03`
  return [...(ist === null ? [] : [`volume=${Math.min(20, lautheit - ist).toFixed(2)}dB`]), 'alimiter=limit=0.84:level=false:latency=1', ende].join(',')
}
