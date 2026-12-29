// Lock file between processes: at most one holds it, even if several find an orphaned one at once.
import { readFile, writeFile, link, rename, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'

const befehl = (pid) => { try { return execFileSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
const text = (pfad) => readFile(pfad, 'utf8').catch(() => null)
const deute = (x) => { try { return JSON.parse(x) } catch { return null } }

/** Is the process alive and really the one meant? PIDs are reused after restarts, hence `merkmal`: a piece of its command line. */
export const lebt = (a) => Number.isInteger(a?.pid) && a.pid > 1 && typeof a.merkmal === 'string' && a.merkmal !== '' && befehl(a.pid).includes(a.merkmal)

/** The holder's Python child is recorded here. If the holder dies hard, the child keeps computing and the lock still holds. */
export const kindAkte = (pfad) => pfad + '.kind'
const waise = async (pfad) => { const a = deute(await text(kindAkte(pfad))); return lebt(a) ? { ...a, waise: true } : null }
export const waisenText = (a) => `A process from an interrupted run is still computing (PID ${a.pid}, ${a.lauf ?? a.ordner}). Wait for it to finish, or end it yourself: kill ${a.pid}`

export async function halter(pfad) { const a = deute(await text(pfad)); return lebt(a) ? a : waise(pfad) }

/** Takes the lock for this process. Returns its content (for gibFrei), or null if a living process holds it. */
export async function nimm(pfad, mehr = {}) {
  const inhalt = JSON.stringify({ pid: process.pid, merkmal: befehl(process.pid), marke: randomUUID(), ...mehr }), neu = `${pfad}.${randomUUID()}`
  await writeFile(neu, inhalt)
  try {
    for (;;) {
      if (await waise(pfad)) return null
      try { await link(neu, pfad); return inhalt } catch (e) { if (e.code !== 'EEXIST') throw e } // link: is created with its full content or not at all
      const da = await text(pfad)
      if (da === null) continue
      if (lebt(deute(da))) return null
      // Orphaned. Only whoever holds the lock for exactly this content may clear it away, otherwise it would hit someone else's fresh one
      const wache = `${pfad}.${createHash('sha256').update(da).digest('hex').slice(0, 12)}`, meine = await nimm(wache)
      if (!meine) { await new Promise((ja) => setTimeout(ja, 20)); continue }
      try { if (await text(pfad) === da) await rm(pfad) } finally { await gibFrei(wache, meine) }
    }
  } finally { await rm(neu, { force: true }) }
}

export async function gibFrei(pfad, inhalt) { if (await text(pfad) === inhalt) await rm(pfad, { force: true }) }

/** Writes a file in one go, never readable half-written. */
export async function ersetze(pfad, inhalt) {
  const neu = `${pfad}.${randomUUID()}`
  try { await writeFile(neu, inhalt); await rename(neu, pfad) } catch (e) { await rm(neu, { force: true }); throw e }
}
