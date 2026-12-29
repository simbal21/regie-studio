// What makes a sound in the scene and when: read from motion tracks, not guessed. tonliste.js supplies the tracks, src/film/toene.js assembles the film.

const rund = (x) => +x.toFixed(2)
/** Per cluster only the strongest, on a tie the first. */
const spitzen = (roh, h, ruhe) => roh.filter((x) => !roh.some((y) => y !== x && Math.abs(y.i - x.i) * h <= ruhe && (y.wucht > x.wucht || (y.wucht === x.wucht && y.i < x.i)))).map((x) => ({ ...x, wucht: rund(x.wucht) }))

/**
 * When a thing bumps into something: it falls and is suddenly braked, or it loses a lot of speed all at once. bahn: center of the thing every h seconds, null = not there, undefined = in a hand.
 * Also when it vanishes mid-fall: then the shards lie there from now on. uhr: scene second per entry, in slow motion the speed within the scene counts.
 * Returns [{i, ort, wucht}], wucht in m/s that the impact takes away.
 */
export function stoesse(bahn, h, { fall = 0.6, fahrt = 1.5, ruhe = 0.12, uhr } = {}) {
  const k = Math.max(1, Math.round(0.042 / h)), roh = [], n = bahn.length, tempo = (a, b) => { const s = uhr ? uhr[b] - uhr[a] : (b - a) * h; return s > 1e-4 && bahn[a] && bahn[b] ? bahn[b].map((x, j) => (x - bahn[a][j]) / s) : null }
  for (let i = k; i < n; i++) {
    const vor = bahn[i] && tempo(i - k, i); if (!vor) continue
    if (i + 1 < n && bahn[i + 1] === null && vor[1] < -1.5) { roh.push({ i, ort: bahn[i], wucht: -vor[1] }); continue }
    const nach = i + k < n && tempo(i, i + k); if (!nach) continue
    const v = Math.hypot(vor[0], vor[2]), hoch = vor[1] < -0.15 ? nach[1] - vor[1] : 0, quer = v - Math.hypot(nach[0], nach[2])
    const wucht = Math.max(hoch >= fall ? hoch : 0, quer >= Math.max(fahrt, v * 0.15) ? quer : 0) // whoever drives fast will at some point get slower even without an impact
    if (wucht) roh.push({ i, ort: bahn[i], wucht })
  }
  return spitzen(roh, h, ruhe)
}

/** When something passes close by: the distance to the camera has its valley there and was before and is afterwards clearly larger. ferne: distances every h seconds, null = not there. */
export function vorbei(ferne, h, { nah = 12, mal = 1.5 } = {}) {
  const aus = []
  for (let i = 1; i < ferne.length - 1; i++) {
    const m = ferne[i]; if (m === null || m > nah || !(ferne[i - 1] >= m && ferne[i + 1] > m)) continue
    const seite = (s) => { let max = m; for (let j = i; j >= 0 && j < ferne.length && ferne[j] !== null && Math.abs(j - i) * h <= 1; j += s) { if (ferne[j] < m) return 0; max = Math.max(max, ferne[j]) } return max }
    if (Math.min(seite(-1), seite(1)) >= m * mal) aus.push({ i, wucht: rund((seite(-1) + seite(1) - 2 * m) / 2) })
  }
  return aus
}

/**
 * When a foot lands: it was on the move and now stands. This also holds on stairs and when shuffling, where height alone reveals nothing.
 * fuesse: [left, right], each a position every h seconds or null. koerper: path of the person on the ground, its height does not count as movement of the foot. uhr as in stoesse(). Returns [{i, ort, wucht}].
 */
export function schritte(fuesse, koerper, h, uhr = koerper.map((_, i) => i * h)) {
  const roh = []
  for (const fuss of fuesse) {
    let spitze = 0, weg = 0, lang = 0
    fuss.forEach((p, i) => {
      const a = fuss[i - 1], b = fuss[i + 1], s = (uhr[i + 1] - uhr[i - 1]) / 2, hoch = koerper[i + 1]?.[1] - koerper[i - 1]?.[1]
      if (!p || !a || !b || Math.abs(hoch) > 2.4 * s) { spitze = weg = lang = 0; return } // whoever rises or falls at more than 1.2 m/s is in the air
      if (s < 1e-4) return // the image stands still
      const x = Math.hypot(b[0] - a[0], b[1] - a[1] - hoch, b[2] - a[2]) / (2 * s)
      if (x < Math.max(0.25, spitze * 0.25)) { if (spitze > 0.6 && weg > 0.12 && lang < 1.6) roh.push({ i, ort: fuss[i], wucht: Math.min(2, 0.3 + 0.12 * spitze) }); spitze = weg = lang = 0; return } // longer than 1.6 s is not a step, someone is riding there
      spitze = Math.max(spitze, x); weg += x * s; lang += s
    })
  }
  return spitzen(roh.sort((a, b) => a.i - b.i), h, 0.1)
}

/**
 * When a person falls down: the hip drops quickly to below half its height and then lies there. The poses fall and lie brake softly, so stoesse() does not see them. Sitting down or squatting down is slower.
 * huefte, unten: positions every h seconds or null, unten the lower foot: whoever runs down a staircase also sinks, but stays above their feet. Returns [{i, ort, wucht}].
 */
export function stuerze(huefte, unten, h, uhr = unten.map((_, i) => i * h)) {
  const hoch = huefte.map((p, i) => p && unten[i] ? p[1] - unten[i][1] : null), steht = Math.max(0, ...hoch), aus = []
  const bleibt = (i) => hoch.every((x, j) => j < i || uhr[j] > uhr[i] + 0.25 || x === null || x < 0.6 * steht) // whoever bounces or does a cartwheel is up again right away
  let v = 0
  hoch.forEach((x, i) => {
    const s = uhr[i] - uhr[i - 2], w = x === null || !(s > 1e-4) || !huefte[i - 2] ? 0 : (huefte[i - 2][1] - huefte[i][1]) / s
    if (v > 1.1 && w < 0.3 * v && x !== null && x < 0.55 * steht && bleibt(i)) aus.push({ i, ort: huefte[i], wucht: rund(Math.min(2.9, 1.6 * v)) }) // never violent: whoever lies down also arrives like this
    v = w <= 0 || w < 0.3 * v ? 0 : Math.max(v, w)
  })
  return aus
}

/** Side in degrees (0 straight ahead, right positive, behind the camera over 90) and distance in m. kamera: its inverse pose as 16 numbers, column by column. */
export function hoerort(p, m) {
  const [x, y, z] = [0, 1, 2].map((j) => m[j] * p[0] + m[4 + j] * p[1] + m[8 + j] * p[2] + m[12 + j])
  return { grad: Math.atan2(x, -z) * 180 / Math.PI, meter: Math.hypot(x, y, z) }
}
