// Motion measures from point tracks. Pure functions, so they stay testable.
const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Foot sliding: speed (cm/s, horizontal) of the foot on the ground. A real standing foot rests.
 *  When running both feet are airborne at times, those frames do not count. Ground is the lowest foot height within 0.4 s, so stairs and hills work too.
 *  With huefte only standing counts: sitting or lying, the feet carry nothing. */
export function rutschen(fussL, fussR, fps, huefte, ballen) { // ballen: [left, right]. On touchdown the heel rests, on push-off the ball: only if both move does the foot slide
  const w = [], n = Math.min(fussL.length, fussR.length), weit = Math.max(1, Math.round(0.4 * fps)), tiefer = Array.from({ length: n }, (_, i) => Math.min(fussL[i][1], fussR[i][1]))
  const hoch = huefte?.length >= n ? tiefer.map((y, i) => huefte[i][1] - y) : null, stehend = hoch && 0.75 * Math.max(...hoch)
  for (let i = 1; i < n; i++) {
    const f = fussL[i][1] + fussL[i - 1][1] <= fussR[i][1] + fussR[i - 1][1] ? fussL : fussR, boden = Math.min(...tiefer.slice(Math.max(0, i - weit), i + weit + 1))
    if (Math.max(f[i][1], f[i - 1][1]) > boden + 0.035 || (hoch && hoch[i] < stehend)) continue
    const b = ballen?.[f === fussL ? 0 : 1], tempo = (p) => Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) * fps * 100
    w.push(b ? Math.min(tempo(f), tempo(b)) : tempo(f))
  }
  w.sort((a, b) => a - b)
  return { mittel: w.reduce((s, x) => s + x, 0) / (w.length || 1), median: w[Math.floor(w.length / 2)] ?? 0 }
}

/** Jerk: change of acceleration (m/s³, median and peak). A high peak against the median means stutter. */
export function ruck(bahn, fps) {
  const w = []
  for (let i = 3; i < bahn.length; i++) {
    const j = [0, 1, 2].map((k) => bahn[i][k] - 3 * bahn[i - 1][k] + 3 * bahn[i - 2][k] - bahn[i - 3][k])
    w.push(Math.hypot(...j) * fps ** 3)
  }
  w.sort((a, b) => a - b)
  return { median: w[Math.floor(w.length / 2)] ?? 0, spitze: w[Math.floor(w.length * 0.98)] ?? 0 }
}

/** Longest complete standstill in seconds (under 0.3 mm per frame at all points). */
export function starre(bahnen, fps) {
  const n = Math.min(...bahnen.map((b) => b.length)); let lang = 0, jetzt = 0
  for (let i = 1; i < n; i++) { jetzt = bahnen.every((b) => abst(b[i], b[i - 1]) < 0.0003) ? jetzt + 1 : 0; lang = Math.max(lang, jetzt) }
  return lang / fps
}
