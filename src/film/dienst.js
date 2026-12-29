// Link to python/dienst.py: a background process keeps the model loaded. Jobs and replies are files in the folder next to the lock.
import { readFile, readdir, mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync, closeSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ersetze, halter, lebt } from './sperre.js'

const WURZEL = resolve(fileURLToPath(import.meta.url), '../../..')
/** Higher goes first. From 100 (VORRANG in dienst.py) even in the middle of a long job. */
export const RANG = { vorschau: 100, bewegung: 70, aendern: 55, umwelt: 52, video: 50, gesicht: 40, gross: 30, verschmelzen: 20 }
export const schlange = (sperre) => sperre + '.schlange'
const programm = () => process.env.REGIE_DIENST_PYTHON || join(WURZEL, '.venv-video/bin/python')
const lies = async (pfad) => { try { return JSON.parse(await readFile(pfad, 'utf8')) } catch { return null } }
const pause = (ms) => new Promise((ja) => setTimeout(ja, ms))

/** With stand-in programs (tests) and with REGIE_DIENST=0 each step runs in its own process. */
export const gewollt = () => process.env.REGIE_DIENST !== '0' && (process.env.REGIE_DIENST === '1' || !process.env.REGIE_VIDEO_PYTHON) && existsSync(programm())

/** If a finished compute process ran out of memory, the reason, else null. 75: python/speicher.py ended it, its last line says why. SIGKILL: macOS was faster. */
export const speicherVoll = (code, signal, zeilen) => code === 75 ? zeilen.at(-1)?.slice(0, 300) ?? 'Out of memory' : signal === 'SIGKILL' ? 'Ran out of memory' : null

/** {pid, merkmal, start} of the running background process, or null. */
export async function lebender(sperre) { const a = await lies(join(schlange(sperre), 'dienst.json')); return lebt(a) ? a : null }

/** Waiting and running jobs, the running ones with `seit` in ms. */
export async function auftraege(sperre) {
  const ordner = schlange(sperre), namen = (await readdir(ordner).catch(() => [])).filter((n) => n.endsWith('.auftrag.json'))
  const stand = await lies(join(ordner, 'stand.json')), seit = new Map((stand?.laeuft ?? []).map((a) => [a.id, a.los * 1000]))
  return (await Promise.all(namen.map(async (n) => { const a = await lies(join(ordner, n)), id = n.slice(0, -'.auftrag.json'.length); return a && { ...a, id, seit: seit.get(id) } }))).filter(Boolean).sort((a, b) => !a.seit - !b.seit || b.rang - a.rang || a.erstellt - b.erstellt)
}

let zuletzt = 0
export async function reiheEin(sperre, auftrag) {
  const ordner = schlange(sperre), erstellt = zuletzt = Math.max(Date.now(), zuletzt + 1), id = `${erstellt}-${randomUUID().slice(0, 8)}`
  await mkdir(ordner, { recursive: true })
  await ersetze(join(ordner, id + '.auftrag.json'), JSON.stringify({ ...auftrag, erstellt }))
  return id
}
export const ziehZurueck = (sperre, id) => rm(join(schlange(sperre), id + '.auftrag.json'), { force: true })

/** besitzer: it ends with this process. Otherwise it ends after `leerlauf` seconds with nothing to do. */
export async function starteDienst(sperre, { leerlauf = 0, besitzer = false } = {}) {
  const ordner = schlange(sperre), protokoll = join(ordner, 'dienst.log')
  await mkdir(ordner, { recursive: true })
  writeFileSync(protokoll, '')
  const log = openSync(protokoll, 'a')
  const kind = spawn(programm(), [join(WURZEL, 'python/dienst.py'), ordner, '--leerlauf', String(leerlauf)], { cwd: WURZEL, detached: true, stdio: [besitzer ? 'pipe' : 'ignore', log, log] })
  closeSync(log)
  let fehler
  kind.on('error', (e) => { fehler = e }); kind.stdin?.on('error', () => {})
  kind.unref()
  for (let i = 0; i < 400; i++) {
    if (fehler || kind.exitCode !== null || kind.signalCode) break
    if ((await lies(join(ordner, 'dienst.json')))?.pid === kind.pid) return kind
    await pause(100)
  }
  if (kind.pid) try { process.kill(-kind.pid, 'SIGKILL') } catch {}
  throw new Error('Background process does not start (to run without it: REGIE_DIENST=0): ' + (fehler?.message ?? (await readFile(protokoll, 'utf8')).trim().slice(-600)))
}

/** What the background process is waiting for (name and PID of another model process, or the fan) and what else it tells the human, else null. */
const sagt = async (ordner) => { const s = await lies(join(ordner, 'stand.json')), satz = (x) => typeof x === 'string' && x ? x : null; return { auf: satz(s?.wartet), hinweis: satz(s?.hinweis) } }

/** Background process of a film. If this process ends, even hard, its input closes and it ends too. melde: gets a line when it waits or has a note. */
export async function eigenerDienst(sperre, melde = () => {}) {
  const kind = await starteDienst(sperre, { besitzer: true }), ordner = schlange(sperre), offen = new Map()
  const tot = () => kind.exitCode !== null || kind.signalCode !== null
  let takt, wartet = null, gesagt = null
  const sieh = async () => {
    const { auf, hinweis } = await sagt(ordner)
    if (auf !== wartet) melde(auf ? `WAITING for ${auf}` : 'no longer waiting')
    if (hinweis && hinweis !== gesagt) melde('NOTE ' + hinweis)
    wartet = auf; gesagt = hinweis
    const aus = tot() // before reading: the last answer may have arrived just before
    for (const [id, ja] of [...offen]) {
      const datei = join(ordner, id + '.ergebnis.json'), r = await lies(datei)
      if (!r && !aus) continue
      offen.delete(id)
      await rm(datei, { force: true })
      ja(r ?? { code: 'gone', zeilen: ['The background process is gone, see ' + join(ordner, 'dienst.log')] })
    }
    takt = offen.size ? setTimeout(sieh, 150) : undefined
  }
  return {
    pid: kind.pid,
    /** {code, zeilen, sekunden, laden, gewartet}, with angehalten: true also grund */
    async rechne(auftrag) {
      const id = await reiheEin(sperre, { ...auftrag, besitzer: true })
      return new Promise((ja) => { offen.set(id, ja); takt ??= setTimeout(sieh, 50) })
    },
    /** Own jobs expire. If it still computes for others, its record for the lock is returned. */
    async schliesse() {
      kind.stdin.end()
      for (let i = 0; !tot() && i < 600; i++) {
        const a = i > 5 && (await auftraege(sperre)).some((x) => !x.besitzer) ? await lebender(sperre) : null
        if (a) return { ...a, ordner, lauf: 'background process' }
        await pause(50)
      }
      if (!tot()) try { process.kill(-kind.pid, 'SIGKILL') } catch {}
      return null
    }
  }
}

/** A background process that only keeps the model warm is ended. true: the GPU is free. */
export async function raeume(sperre) {
  const h = await halter(sperre)
  if (h?.ordner !== schlange(sperre) || (await auftraege(sperre)).length) return false // the lock belongs to nobody or to one film
  await writeFile(join(schlange(sperre), 'ende'), '')
  for (let i = 0; i < 100; i++) { if (!lebt(h)) return true; await pause(100) }
  return false
}

export async function steuere(sperre, was) {
  if (!await lebender(sperre)) return 'No background process is running'
  if (was === 'weiter') { await rm(join(schlange(sperre), 'pause'), { force: true }); return 'Resumed' }
  await writeFile(join(schlange(sperre), was), '')
  return was === 'pause' ? 'Paused, even mid-computation. Continue with "weiter"' : 'Shutting down. Finished work stays, "alles" resumes there'
}

/** What is computing and what is waiting, empty without a background process. */
export async function standText(sperre) {
  if (!await lebender(sperre)) return ''
  const alle = await auftraege(sperre), warten = alle.filter((a) => !a.seit), { auf, hinweis } = await sagt(schlange(sperre))
  return [auf ? `waiting for ${auf}` : '', hinweis ? 'NOTE ' + hinweis : '', existsSync(join(schlange(sperre), 'pause')) ? 'paused, continue with "weiter"' : '', ...alle.filter((a) => a.seit).map((a) => `running for ${Math.round((Date.now() - a.seit) / 1000)} s: ${a.lauf}`),
    warten.length ? `waiting: ${warten.map((a) => a.lauf).join(', ')}` : ''].filter(Boolean).join('\n')
}
