// Animatic: every shot from the engine in grey, with motion blur, cut like the finished film. Seconds instead of minutes.
import { mkdir, readdir, rm, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { mitBuehne } from '../engine/lauf.js'
import { akte, schneideFilm, zugleich } from './film.js'

const BREITE = 640, UNTER = 8 // sub-frames per frame at 180 degree shutter

async function clip(e, ziel, groesse) {
  const s = e.lauf.szene, neu = ziel.replace(/\.mp4$/, '.neu.mp4')
  const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(s.fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', neu], { stdio: ['pipe', 'ignore', 'pipe'] })
  let klage = ''
  ff.stderr.on('data', (d) => { klage += d })
  const fertig = new Promise((ja, nein) => ff.on('close', (c) => c ? nein(new Error('ffmpeg: ' + klage.slice(-400))) : ja()))
  fertig.catch(() => {})
  try { await mitBuehne({ ...e.lauf, szene: { ...s, groesse } }, async (seite) => {
    for (let i = 0; i < s.bilder; i += 12) {
      const teil = await seite.evaluate(([a, n, fps, u]) => Array.from({ length: n }, (_, j) => window.regie.verwischt((a + j) / fps, 0.5 / fps, u)), [i, Math.min(12, s.bilder - i), s.fps, UNTER])
      for (const b of teil) if (!ff.stdin.write(Buffer.from(b, 'base64'))) await new Promise((ja) => ff.stdin.once('drain', ja))
    }
  }) } catch (x) { ff.kill(); throw x }
  ff.stdin.end()
  await fertig
  await rename(neu, ziel)
}

/** Only changed shots are redrawn. */
export async function animatic(f, melde = () => {}) {
  const dir = join(f.ordner, 'animatic'), [b, h] = f.groesse, k = Math.min(1, BREITE / Math.max(b, h)), groesse = [b, h].map((x) => Math.round(x * k / 2) * 2)
  await mkdir(dir, { recursive: true })
  const einstellungen = await zugleich(f.einstellungen, async (e) => {
    const name = `${akte(e)}-${e.lauf.kennung}-${UNTER}.mp4`, t = Date.now(), neu = !existsSync(join(dir, name))
    if (neu) await clip(e, join(dir, name), groesse)
    return { ...e, sekunden: neu && (Date.now() - t) / 1000, look: undefined, video: name, ordner: dir, uebergang: e.uebergang.art === 'verschmelzen' ? { art: 'schnitt', bilder: 0 } : e.uebergang }
  }, (e, x) => { if (x.sekunden) melde(`[${e.id}] ${x.sekunden.toFixed(1)} s`) }), da = new Set(einstellungen.map((e) => e.video))
  for (const n of await readdir(dir)) if (n.endsWith('.mp4') && !da.has(n)) await rm(join(dir, n))
  const r = await schneideFilm({ ...f, ordner: dir, groesse, einstellungen }, { datei: 'animatic.mp4' }), ziel = join(f.ordner, 'animatic.mp4') // its own folder: the cut list of the real film stays
  await rename(r.ziel, ziel)
  return { ...r, ziel }
}
