// Acceptance check: does the video show what the engine laid out, and nothing else? python/abnahme.py measures with its own models on the Neural Engine, the GPU stays free.
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { WURZEL } from '../engine/lauf.js'

/** With a stand-in video program (tests) only if the check has one too. */
const programm = () => process.env.REGIE_ABNAHME_PYTHON || (process.env.REGIE_VIDEO_PYTHON ? null : join(WURZEL, '.venv-video/bin/python'))
export const abnahmeDa = () => !!process.env.REGIE_ABNAHME_PYTHON || (!!programm() && existsSync(programm()) && existsSync(join(WURZEL, 'modelle/depth-anything-v2-small')))

let reihe = Promise.resolve() // one after another, they share the Neural Engine
/** Result next to the video: <video>-abnahme.json and .png. Measured again only if the video is newer. */
export const nimmAb = (ordner, video) => reihe = reihe.then(() => miss(ordner, video), () => miss(ordner, video))
async function miss(ordner, video) {
  const akte = video.replace(/\.mp4$/, '-abnahme.json'), bogen = akte.replace(/json$/, 'png'), zeit = (p) => stat(p).then((s) => s.mtimeMs, () => 0)
  if (await zeit(akte) <= await zeit(video)) {
    let klage = ''
    const kind = spawn(programm(), [join(WURZEL, 'python/abnahme.py'), ordner, video, '--json', akte, '--bogen', bogen], { cwd: WURZEL, stdio: ['ignore', 'ignore', 'pipe'] })
    kind.stderr.setEncoding('utf8').on('data', (d) => { klage = (klage + d).slice(-600) })
    const code = await new Promise((ja) => { kind.on('error', (e) => { klage = e.message; ja(1) }); kind.on('close', ja) })
    if (code !== 0 && code !== 4) throw new Error('acceptance check did not run: ' + klage.trim().split('\n').at(-1))
  }
  return { ...JSON.parse(await readFile(akte, 'utf8')), bogen }
}

// What a new seed can fix. The rest is down to scene, template or timing: rolling again changes nothing about it.
const WUERFELT = new Set(['mensch_zuviel', 'ding_zuviel', 'glied_fehlt', 'glied_falsch', 'glied_aufgeloest', 'hand_zuviel', 'sprung', 'farbe_wandert', 'mensch_fehlt'])
export const lohntNeu = (a) => a.befunde.some((b) => b.schwere === 3 && WUERFELT.has(b.art))
/** Lower is better: severe findings first, then the rest. */
export const note = (a) => a.befunde.reduce((s, b) => s + [0, 0.1, 1, 10][b.schwere], 0)

export function alsZeilen(a, wo) {
  const z = a.befunde.filter((b) => b.schwere > 1)
  const ort = (b) => b.ort ? ` (${Math.round(100 * (b.ort[0] + b.ort[2] / 2))} % from left, ${Math.round(100 * (b.ort[1] + b.ort[3] / 2))} % from top)` : ''
  return [`acceptance check ${wo}: ${a.bestanden ? 'passed' : 'failed'}`, ...z.slice(0, 6).map((b) => `  ${b.schwere === 3 ? 'REDO' : 'LOOK'} ${b.von.toFixed(1)}-${b.bis.toFixed(1)} s ${b.objekt ? `[${b.objekt}] ` : ''}${b.text}${ort(b)}`), ...(z.length > 6 ? [`  and ${z.length - 6} more`] : []), ...(z.length ? ['  ' + a.bogen] : [])]
}
