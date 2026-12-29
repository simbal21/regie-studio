// Storyboard: a standalone HTML file to look at and reply to, plus an overview image for the LLM.
// Runs before any video model. No editor: the LLM builds, the human looks and gives direction.
import { readFile, writeFile, mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import { mitBuehne, pruefe } from '../engine/lauf.js'
import { plane, miss, zugleich, achsenHinweise, anderesLtx, erlaubt, liesStand, mildere, neuestes, laenge, anderesProfil, vorlaeufig, zeitplan, karte, tonPlan, schriftPlan, schnittFehler } from './film.js'
import { mischung, pegel } from './ton.js'
import { ende } from '../szene/effekte.js'
import { einDurchgang, gemalt, imProfil, rechenzeit } from '../pruefung/kosten.js'

const TEXT = {
  de: {
    titel: 'Storyboard', einstellungen: 'Einstellungen', rechnen: 'noch zu rechnen', normal: 'Video', entwurf: 'Entwurf', fertig: 'Video vorhanden',
    abspielen: 'Abspielen', pause: 'Pause', film: 'Ganzer Film', ablauf: 'Ablauf', effekte: 'Effekte', wichtig: 'Muss zu sehen',
    absicht: 'Absicht', kamera: 'Kamera', zeiten: 'Zeit', befunde: 'Prüfung', ohneBefund: 'Keine Befunde', fehler: 'Fehler', warnung: 'Warnung', hinweis: 'Hinweis',
    anfang: 'Anfang', mitte: 'Mitte', schluss: 'Ende',
    fuellung: 'Füllung', video: 'Fertiges Video', clay: 'Vorschau (Clay)', alt: 'Video aus früherem Stand',
    gut: 'Gut', aendern: 'Ändern', notiz: 'Was soll anders sein?', merken: 'Notiz bei', gesamt: 'Zum ganzen Film', kopieren: 'Rückmeldung kopieren', kopiert: 'Kopiert',
    markieren: 'Bitte markieren und kopieren', leer: 'Noch nichts angemerkt', weg: 'Löschen', hier: 'Hier anmerken', frueher: 'zu früherem Stand',
    schrift: 'Schrift', tonspuren: 'Ton', tempo: 'Geschwindigkeit', endkarte: 'Endkarte', tonart: { musik: 'Musik', sprache: 'Sprache', geraeusch: 'Geräusch' },
    kopf: 'Rückmeldung zum Film', zeit: 'Zeiten in Sekunden innerhalb der Einstellung', urteilGut: 'gut', urteilAendern: 'ändern', allgemein: 'gesamt',
    art: { schnitt: 'Schnitt', blende: 'Blende', schwarz: 'über Schwarz', verschmelzen: 'Verschmelzen' }
  },
  en: {
    titel: 'Storyboard', einstellungen: 'shots', rechnen: 'still to compute', normal: 'video', entwurf: 'draft', fertig: 'video exists',
    abspielen: 'Play', pause: 'Pause', film: 'Whole film', ablauf: 'Action', effekte: 'Effects', wichtig: 'Must be seen',
    absicht: 'Intent', kamera: 'Camera', zeiten: 'Time', befunde: 'Check', ohneBefund: 'No findings', fehler: 'error', warnung: 'warning', hinweis: 'note',
    anfang: 'Start', mitte: 'Middle', schluss: 'End',
    fuellung: 'Filled in', video: 'Finished video', clay: 'Preview (clay)', alt: 'Video from an earlier version',
    gut: 'Good', aendern: 'Change', notiz: 'What should be different?', merken: 'Note at', gesamt: 'About the whole film', kopieren: 'Copy feedback', kopiert: 'Copied',
    markieren: 'Please select and copy', leer: 'Nothing noted yet', weg: 'Delete', hier: 'Note here', frueher: 'on an earlier version',
    schrift: 'Text on screen', tonspuren: 'Sound', tempo: 'Speed', endkarte: 'End card', tonart: { musik: 'music', sprache: 'speech', geraeusch: 'effect' },
    kopf: 'Feedback on film', zeit: 'times in seconds within the shot', urteilGut: 'good', urteilAendern: 'change', allgemein: 'overall',
    art: { schnitt: 'cut', blende: 'crossfade', schwarz: 'through black', verschmelzen: 'morph' }
  }
}

export const html = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c')
const zahl = (x, s, stellen = 1) => x.toLocaleString(s === 'de' ? 'de-DE' : 'en-GB', { maximumFractionDigits: stellen })

const dauerText = (sek, s) => sek < 55 ? `${Math.max(1, Math.round(sek / 5)) * 5} s` : `${zahl(sek / 60, s, sek < 600 ? 1 : 0)} min`

const GRAD = 180 / Math.PI
const AUSSCHNITT = [[0.35, 'Detail', 'extreme close-up'], [0.9, 'Groß', 'close-up'], [1.5, 'Nah', 'medium close-up'], [2.4, 'Halbnah', 'medium shot'], [4.5, 'Halbtotale', 'full shot'], [10, 'Totale', 'wide shot'], [Infinity, 'Weit', 'extreme wide shot']]
const HALTERUNG = { sticks: ['Stativ', 'tripod'], dolly: ['Dolly', 'dolly'], steadicam: ['Steadicam', 'steadicam'], handheld: ['Handkamera', 'handheld'], crane: ['Kran', 'crane'], drone: ['Drohne', 'drone'] }

/** Camera move in words. lagen: per time {ort, pan, tilt (radians), fov, mm, abstand}. */
export function kameraText(halterung, lagen, sprache = 'en', folgt = false) {
  const en = sprache === 'en', w = (de, e) => en ? e : de, n = (x) => zahl(Math.abs(x), sprache)
  const ausschnitt = (l) => AUSSCHNITT.find(([g]) => 2 * l.abstand * Math.tan(l.fov / GRAD / 2) < g)?.[en ? 2 : 1] ?? '?'
  const stuecke = []
  for (let i = 1; i < lagen.length; i++) {
    const a = lagen[i - 1], b = lagen[i], d = b.ort.map((x, k) => x - a.ort[k])
    const vor = -d[0] * Math.sin(a.pan) - d[2] * Math.cos(a.pan), rechts = d[0] * Math.cos(a.pan) - d[2] * Math.sin(a.pan), hoch = d[1]
    let pan = (b.pan - a.pan) * GRAD; pan -= 360 * Math.round(pan / 360) // positive: to the left
    const tilt = (b.tilt - a.tilt) * GRAD, teile = []
    const kreist = Math.abs(rechts) > 0.25 && Math.abs(pan) > 8 && rechts * pan > 0
    if (kreist) teile.push(w(`kreist ${Math.round(Math.abs(pan))}° nach ${rechts > 0 ? 'rechts' : 'links'} um das Motiv`, `orbits ${Math.round(Math.abs(pan))}° ${rechts > 0 ? 'right' : 'left'} around the subject`))
    if (Math.abs(vor) > 0.25) teile.push(w(`fährt ${n(vor)} m ${vor > 0 ? 'heran' : 'zurück'}`, `moves ${n(vor)} m ${vor > 0 ? 'in' : 'back'}`))
    if (!kreist && Math.abs(rechts) > 0.25) teile.push(w(`fährt ${n(rechts)} m nach ${rechts > 0 ? 'rechts' : 'links'}`, `tracks ${n(rechts)} m ${rechts > 0 ? 'right' : 'left'}`))
    if (Math.abs(hoch) > 0.2) teile.push(w(`${hoch > 0 ? 'hebt' : 'senkt'} sich ${n(hoch)} m`, `${hoch > 0 ? 'rises' : 'lowers'} ${n(hoch)} m`))
    if (!kreist && Math.abs(pan) > 4) teile.push(w(`schwenkt ${Math.round(Math.abs(pan))}° nach ${pan > 0 ? 'links' : 'rechts'}`, `pans ${Math.round(Math.abs(pan))}° ${pan > 0 ? 'left' : 'right'}`))
    if (Math.abs(tilt) > 4) teile.push(w(`neigt ${Math.round(Math.abs(tilt))}° nach ${tilt > 0 ? 'oben' : 'unten'}`, `tilts ${Math.round(Math.abs(tilt))}° ${tilt > 0 ? 'up' : 'down'}`))
    if (Math.abs(b.mm - a.mm) > 2) teile.push(w(`zoomt von ${Math.round(a.mm)} auf ${Math.round(b.mm)} mm`, `zooms from ${Math.round(a.mm)} to ${Math.round(b.mm)} mm`))
    const t = teile.join(w(' und ', ' and ')) || w('steht', 'holds')
    if (stuecke.at(-1) !== t) stuecke.push(t)
  }
  const a = lagen[0], z = lagen.at(-1), von = ausschnitt(a), bis = Math.abs(z.abstand / z.mm / (a.abstand / a.mm) - 1) > 0.2 ? ausschnitt(z) : von
  const kopf = [HALTERUNG[halterung]?.[en ? 1 : 0] ?? halterung, `${Math.round(a.mm)} mm`, von === bis ? von : `${von} → ${bis}`, ...(folgt ? [w('folgt dem Motiv', 'follows the subject')] : [])].join(', ')
  return `${kopf}. ${(stuecke.join(w(', dann ', ', then ')) || w('steht', 'holds')).replace(/^./, (c) => c.toUpperCase())}.`
}

const ffmpeg = (a, input) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { input, maxBuffer: 1 << 28, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] })
const b64 = async (p) => (await readFile(p)).toString('base64')
const kurz = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16)
const liesJson = async (p) => { try { return JSON.parse(await readFile(p, 'utf8')) } catch { return null } }
/** Even dimensions, longest side at most `lang`, never larger than the source. */
const passe = ([b, h], lang) => { const k = Math.min(1, lang / Math.max(b, h)); return [b, h].map((x) => Math.max(2, Math.round(x * k / 2) * 2)) }

const inArbeit = new Map() // several shots often need the same file at the same time
/** Creates `ziel` only if missing. The name carries the origin, so what is there counts. */
function einmal(ziel, tu) {
  if (!inArbeit.has(ziel)) inArbeit.set(ziel, erzeuge(ziel, tu).finally(() => inArbeit.delete(ziel)))
  return inArbeit.get(ziel)
}
async function erzeuge(ziel, tu) {
  if (existsSync(ziel)) return ziel
  const tmp = ziel.replace(/(\.[a-z0-9]+)$/, `.${process.pid}$1`)
  try { await tu(tmp); await rename(tmp, ziel) } finally { await rm(tmp, { force: true }) }
  return ziel
}
const herkunft = async (p, was) => { const s = await stat(p); return kurz([p, s.size, s.mtimeMs, was].join('|')) }
/** `fps` 0 keeps the frame rate. */
async function verkleinert(cache, datei, lang, fps, mitTon) {
  const [w, h] = passe(miss(datei, 24).groesse, lang)
  return einmal(join(cache, `v-${await herkunft(datei, [lang, fps, mitTon].join())}.mp4`), (aus) => ffmpeg(['-i', datei, '-vf', `${fps ? `fps=${fps},` : ''}scale=${w}:${h}`, ...(mitTon ? ['-c:a', 'aac', '-b:a', '96k'] : ['-an']), '-c:v', 'libx264', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', aus]))
}
async function standbild(cache, datei, nr, lang, fps) {
  const [w, h] = passe(miss(datei, fps).groesse, lang)
  return einmal(join(cache, `b-${await herkunft(datei, [nr, lang].join())}.jpg`), (aus) => ffmpeg(['-i', datei, '-vf', `fps=${fps},select=eq(n\\,${nr}),scale=${w}:${h}`, '-frames:v', '1', '-q:v', '4', aus]))
}

/** The scene small: clay preview (only if no run has one) and the camera positions at the keys. */
async function klein(cache, e, fps, mitClay) {
  const s = e.lauf.szene, groesse = passe(s.groesse, 480), dauer = (s.bilder - 1) / s.fps
  const clay = join(cache, `clay-${e.lauf.kennung}.mp4`), merk = join(cache, `kamera-${e.lauf.kennung}.json`)
  let lagen = await liesJson(merk)
  if (!lagen || (mitClay && !existsSync(clay))) await mitBuehne({ ...e.lauf, szene: { ...s, groesse } }, async (seite) => {
    // "fahrten" have one key per image, narration is per move
    const zeiten = [...new Set([0, ...(s.kamera.grenzen ?? s.kamera.schluessel.flatMap((k) => [k.t, Math.min(dauer, k.t + k.halten)])), dauer])].sort((a, b) => a - b)
    lagen = await seite.evaluate(([zeiten, schluessel, folgt]) => zeiten.map((t) => {
      const m = window.regie.messe(t).kamera, k = schluessel.findLast((k) => k.t <= t + 1e-6) ?? schluessel[0], name = folgt ?? k.ziel
      const p = Array.isArray(name) ? name : window.regie.punkte(name, t).huefte ?? window.regie.lage(t)[name].ort
      return { t, ort: m.ort, pan: m.pan, tilt: m.tilt, fov: m.fov, abstand: Math.hypot(...p.map((x, i) => x - m.ort[i])) }
    }), [zeiten, s.kamera.schluessel, s.kamera.folgt ?? null])
    for (const l of lagen) { // focal length linear between the keys, enough for the text
      const ks = s.kamera.schluessel, i = ks.findLastIndex((k) => k.t <= l.t + 1e-6), a = ks[Math.max(0, i)], b = ks[i + 1]
      l.mm = i < 0 || !b ? a.mm : a.mm + (b.mm - a.mm) * Math.min(1, Math.max(0, (l.t - a.t - a.halten) / (b.t - a.t - a.halten || 1)))
    }
    await writeFile(merk, JSON.stringify(lagen))
    if (mitClay) await einmal(clay, async (aus) => {
      const bilder = []
      for (let i = 0; i < s.bilder; i += 2) bilder.push(Buffer.from((await seite.evaluate((t) => window.regie.bild(t, ['clay']), i / s.fps)).clay, 'base64'))
      ffmpeg(['-f', 'image2pipe', '-framerate', String(fps / 2), '-i', '-', '-c:v', 'libx264', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', aus], Buffer.concat(bilder))
    })
  })
  return { clay, lagen }
}

/** Findings from the run, otherwise checked fresh and remembered. */
async function befunde(cache, e, ordner) {
  const merk = join(cache, `befunde-${e.lauf.kennung}.json`)
  const da = (await liesJson(join(ordner, 'bericht.json'))) ?? (await liesJson(merk))
  if (da) return mildere(e.lauf.szene, da)
  const b = await mitBuehne(e.lauf, (seite, bau) => pruefe(e.lauf, seite, bau))
  await writeFile(merk, JSON.stringify(b))
  return mildere(e.lauf.szene, b)
}

/** What the dresser put into this shot, equal items counted. */
function gefuellt(objekte) {
  const je = new Map()
  for (const [id, o] of Object.entries(objekte)) if (o.gefuellt) { const k = o.tags.find((g) => g.art === 'look')?.text ?? o.kulisse ?? id.replace(/(_[lr])?_?\d*$/, ''); je.set(k, (je.get(k) ?? 0) + 1) }
  return [...je].map(([k, n]) => n > 1 ? `${n} × ${k}` : k)
}

/** Video time including draft, in a slot only that of its stages. */
const videozeit = (f, bilder, fluss, effekte) => { const z = rechenzeit(bilder, f.groesse, fluss, effekte); return einDurchgang(f.profil) ? z : { normal: imProfil(f.profil, z.normal, z.umwelt, z.oberflaeche) } }

/** Everything the page knows about a shot. */
async function einstellung(f, e, cache) {
  const s = e.lauf.szene, dauer = (s.bilder - 1) / f.fps, stand = await liesStand(f, e)
  const gilt = stand.quelle === e.lauf.kennung && stand.natuerlich === e.natuerlich && typeof stand.lauf === 'string'
  const ordner = gilt ? join(f.ordner, '..', stand.lauf) : e.ordner
  let video, alt = false
  if (e.video !== undefined) video = await erlaubt(f, e.video, 'video', [e.ordner]).catch(() => undefined)
  else {
    video = (await neuestes(ordner, f.profil, ...(gilt ? [stand.profil] : []))) ?? (await neuestes(e.ordner, f.profil))
    if (!video && !gilt && typeof stand.lauf === 'string') { // the scene is new: the video from the last film, else the newest one next to it. The last cut knows exactly, stand-<Name> can belong to another one after a line was inserted
      const schnitt = await readFile(join(f.ordner, 'schnittliste.json'), 'utf8').then(JSON.parse).catch(() => null)
      const vorher = join(f.ordner, '..', stand.lauf), damals = schnitt?.teile?.find((t) => t.id === e.id)?.datei ?? (typeof stand.video === 'string' && join(vorher, basename(stand.video)))
      video = damals && existsSync(damals) ? damals : await neuestes(vorher, stand.profil ?? '*'); alt = !!video
    }
    if (video && await anderesLtx(f, video)) alt = true
  }
  const lauf = existsSync(join(ordner, 'clay.mp4')) ? ordner : e.ordner, clayDa = join(lauf, 'clay.mp4')
  const k = await klein(cache, e, f.fps, !existsSync(clayDa))
  const clay = existsSync(clayDa) ? await verkleinert(cache, clayDa, 480, f.fps / 2) : k.clay
  let liste = [], fluss
  try { const b = await befunde(cache, e, ordner); liste = [...b.befunde]; fluss = b.fluss } catch (x) { liste.push({ stufe: 'fehler', art: 'pruefung', wo: e.id, text: x.message }) }
  let fertig = null
  try { if (video) fertig = await verkleinert(cache, video, 640, 0, true) } catch (x) { liste.push({ stufe: 'fehler', art: 'video', wo: e.id, text: x.message }); video = undefined; alt = false }
  const bildQuelle = fertig && !alt ? video : clay, n = miss(bildQuelle, f.fps).bilder
  // von/bis invalid: show it anyway, the finding is next to it
  const nBild = e.video !== undefined && fertig ? n : s.bilder, von = Math.min(Math.round((e.von ?? 0) * f.fps), nBild - 1)
  const wunsch = e.bis === undefined ? nBild : Math.round(e.bis * f.fps), bis = Math.max(von + 1, Math.min(wunsch, nBild))
  if (wunsch > nBild || wunsch <= von || Math.round((e.von ?? 0) * f.fps) >= nBild) liste.push({ stufe: 'fehler', art: 'von-bis', wo: e.id, text: `von/bis do not fit, the shot has ${nBild} frames` })
  const bilder = []
  for (const i of [von, Math.floor((von + bis - 1) / 2), bis - 1]) bilder.push(await standbild(cache, bildQuelle, Math.min(i, n - 1), 480, f.fps))
  return {
    id: e.id, kennung: e.lauf.kennung, sekunden: (bis - von) / f.fps, dauer, von, bis, uebergang: e.uebergang, absicht: e.absicht,
    laenge: laenge(e, von, bis, f.fps), tempo: e.tempo ?? null, look: e.look ? e.look.name ?? Object.entries(e.look).map(([k, v]) => k + ' ' + v).join(', ') : null,
    kurve: e.tempo ? zeitplan(e.tempo, von, bis, f.fps).map((q) => +((von + q) / f.fps).toFixed(3)) : null,
    kamera: kameraText(s.kamera.halterung, k.lagen, f.sprache, s.kamera.folgt !== undefined),
    befunde: liste, zeit: e.video !== undefined || (fertig && !alt && !await vorlaeufig(video) && !await anderesProfil(f, video)) ? null : videozeit(f, s.bilder, fluss, gemalt(s.effekte)),
    clay, fertig, alt, bilder,
    ablauf: [...s.ablauf, ...Object.values(s.objekte).flatMap((o) => o.tags.filter((g) => g.art !== 'look'))].map(({ text, von, bis }) => ({ text, von, bis })).sort((a, b) => a.von - b.von),
    fuellung: gefuellt(s.objekte),
    wichtig: Object.values(s.objekte).flatMap((o) => o.tags.filter((g) => g.muss)).map(({ text, von, bis }) => ({ text, von, bis })),
    effekte: Object.values(s.effekte).map((x) => ({ text: x.text ?? x.id.replace(/_/g, ' '), von: x.start, bis: Math.min(dauer, ende(x)), anstieg: x.anstieg, abklingen: x.abklingen }))
  }
}

/** One image for the whole cut: per shot one row of start, middle, end. */
async function uebersicht(f, teile, t, ziel) {
  const daten = await Promise.all(teile.map(async (x, i) => ({
    bilder: await Promise.all(x.bilder.map(b64)),
    kopf: `${i + 1}  ${x.endkarte ? t.endkarte : x.id}  ·  ${zahl(x.sekunden, f.sprache)} s  ·  ${t.art[x.uebergang.art]}${x.tempo ? '  ·  ' + tempoText(x.tempo, f.sprache) : ''}${x.look ? '  ·  Look ' + x.look : ''}${x.befunde.some((b) => b.stufe === 'fehler') ? '  ·  ' + t.fehler.toUpperCase() : ''}`,
    text: [x.texte?.length ? `${t.schrift}: ${x.texte.map((s) => `"${s.text.replace(/\s+/g, ' ')}" ${zahl(s.los - x.start, f.sprache)}–${zahl(s.los - x.start + s.dauer, f.sprache)} s`).join(', ')}` : '', x.kamera].filter(Boolean).join('  |  ')
  })))
  const s = f.einstellungen[0].lauf
  await mitBuehne({ ...s, szene: { ...s.szene, groesse: passe(s.szene.groesse, 128) } }, async (seite) => {
    const png = await seite.evaluate(async ([daten, format]) => {
      const bilder = await Promise.all(daten.map((d) => Promise.all(d.bilder.map(async (b) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); return i }))))
      const bw = format > 1 ? 224 : 150, bh = Math.round(bw / format), spalten = daten.length > 24 ? 3 : daten.length > 5 ? 2 : 1
      const zw = bw * 3 + 12, zh = bh + 40, c = document.createElement('canvas'), g = c.getContext('2d')
      c.width = zw * spalten; c.height = zh * Math.ceil(daten.length / spalten)
      g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height)
      daten.forEach((d, i) => {
        const x = (i % spalten) * zw + 6, y = Math.floor(i / spalten) * zh
        const zeile = (text, oben, farbe, stil) => { g.font = stil; g.fillStyle = farbe; let s = text; while (s.length > 4 && g.measureText(s + '…').width > bw * 3) s = s.slice(0, -1); g.fillText(s === text ? s : s + '…', x, y + oben) }
        zeile(d.kopf, 15, '#fff', '600 13px sans-serif'); zeile(d.text, 30, '#aaa', '11px sans-serif')
        bilder[i].forEach((b, j) => g.drawImage(b, x + j * bw, y + 36, bw - 2, bh))
      })
      return c.toDataURL('image/png').slice(22)
    }, [daten, s.szene.groesse[0] / s.szene.groesse[1]])
    await writeFile(ziel, Buffer.from(png, 'base64'))
  })
}

const STIL = `
:root{color-scheme:light dark;--g:light-dark(#f3f2ef,#131312);--k:light-dark(#fff,#1d1d1b);--t:light-dark(#1c1b19,#ecebe7);--l:light-dark(#6b6862,#a19e96);--r:light-dark(#e2e0da,#31302d);--a:light-dark(#8a5a1c,#e2ad68);--gut:light-dark(#2f6b45,#7cc596);--rot:light-dark(#a8352a,#ee8d80)}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--g);color:var(--t);font:15px/1.55 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere}
main{max-width:1180px;margin:auto;padding:28px 16px 140px}h1{font:600 26px/1.2 system-ui;margin:0;letter-spacing:-.01em}h2{font-size:18px;margin:0}
h3{font-size:11px;text-transform:uppercase;letter-spacing:.09em;color:var(--l);margin:16px 0 4px;font-weight:600}p{margin:4px 0}.l{color:var(--l)}
button,textarea{font:inherit;color:inherit;background:var(--k);border:1px solid var(--r);border-radius:8px}button{padding:7px 14px;cursor:pointer;min-height:38px}
button[aria-pressed=true]{border-color:currentColor;box-shadow:inset 0 0 0 1px currentColor}.gut[aria-pressed=true]{color:var(--gut)}.aendern[aria-pressed=true]{color:var(--a)}
textarea{width:100%;padding:8px 10px;min-height:60px;resize:vertical}input[type=range]{flex:1;min-width:80px;accent-color:var(--a)}
video{width:100%;height:100%;object-fit:contain;display:block}img{width:100%;display:block;border-radius:6px}figure{margin:0}figcaption{font-size:12px;color:var(--l);padding-top:3px}
.buehne{position:relative;background:#000;border-radius:12px;overflow:hidden;margin:20px auto 0;width:100%}.buehne video{position:absolute;inset:0;opacity:0}
.schild{position:absolute;left:12px;top:10px;z-index:999;font-size:13px;color:#fff;background:#0009;border-radius:6px;padding:3px 9px}
.leiste{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:10px 0}.zahl{font-variant-numeric:tabular-nums;min-width:96px;text-align:right;color:var(--l)}
.rolle{overflow-x:auto;background:var(--k);border:1px solid var(--r);border-radius:12px;padding:10px}.zeit{position:relative;cursor:pointer}.rolle h3{margin:8px 0 0}
.spur{position:relative;height:26px;margin-top:4px}.spur.bildspur{height:64px;margin-top:0}
.block{position:absolute;top:0;height:23px;overflow:hidden;border-radius:5px;font-size:11px;line-height:1.3;padding:3px 6px;white-space:nowrap;text-overflow:ellipsis;background:color-mix(in srgb,var(--t) 9%,transparent)}
.bildspur .block{height:100%;background-size:cover;background-position:center;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;border:1px solid var(--k)}
.effekt{background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--a) 45%,transparent) var(--ein),color-mix(in srgb,var(--a) 45%,transparent) var(--aus),transparent);box-shadow:inset 0 -2px var(--a)}
.strich{position:absolute;top:0;bottom:0;width:2px;background:var(--a);pointer-events:none}
.karte{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:22px;background:var(--k);border:1px solid var(--r);border-radius:14px;padding:16px;margin-top:22px}
@media(max-width:820px){.karte{grid-template-columns:minmax(0,1fr)}}
.schirm{background:#000;border-radius:8px;overflow:hidden;cursor:pointer;max-height:80vh;margin:auto}.drei{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}
.titel{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}ul{margin:2px 0;padding-left:18px}.fehler{color:var(--rot)}.warnung{color:var(--a)}
.notizen li{margin:3px 0}.notizen button,.klein{min-height:0;padding:2px 9px;font-size:13px}
.buehne img{position:absolute;inset:0;height:100%;border-radius:0;z-index:500;opacity:0;pointer-events:none}
.tonspur{background:color-mix(in srgb,var(--gut) 28%,transparent)}.wort{background:color-mix(in srgb,var(--a) 28%,transparent)}
.fuss{position:fixed;inset:auto 0 0;z-index:1000;background:color-mix(in srgb,var(--g) 92%,transparent);border-top:1px solid var(--r);padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:8px;align-items:center}
#kopiere{background:var(--t);color:var(--g);border-color:var(--t);font-weight:600}#aus{max-width:720px;height:26vh}`

// Runs in the browser. Outside text reaches the page only through textContent and value.
const SKRIPT = `
const D=JSON.parse(document.getElementById('daten').textContent),T=D.t,$=(s,w=document)=>w.querySelector(s),$$=(s,w=document)=>[...w.querySelectorAll(s)]
const url=(id,typ)=>{const e=document.getElementById(id);if(!e)return null;const r=atob(e.textContent),a=new Uint8Array(r.length);for(let i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return URL.createObjectURL(new Blob([a],{type:typ}))}
const quellen=D.teile.map((x,i)=>({clay:url('c'+i,'video/mp4'),fertig:url('f'+i,'video/mp4')}))
const KEY='regie-brett:'+D.name
let stand={};try{stand=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
stand.urteil||={};stand.notizen=Array.isArray(stand.notizen)?stand.notizen:[];stand.gesamt||=''
const merke=()=>{try{localStorage.setItem(KEY,JSON.stringify(stand))}catch{}}
const sek=t=>t.toLocaleString(D.sprache==='en'?'en-GB':'de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})

// speed as in the edit: factor at point t of the source, and which point belongs to the film time
function faktor(x,t){
  const p=x.tempo;if(!p)return 1
  const i=p.findIndex(k=>k.t>t);let f
  if(i===0)f=p[0].faktor;else if(i<0)f=p[p.length-1].faktor
  else{const a=p[i-1],b=p[i];f=a.faktor+(b.faktor-a.faktor)*(t-a.t)/(b.t-a.t)}
  return Math.max(.1,Math.min(8,f))
}
function quelle(x,lok){
  const k=x.kurve;if(!k)return x.von/D.fps+lok
  const n=Math.max(0,Math.min(k.length-1,lok*D.fps)),i=Math.floor(n),a=k[i],b=k[i+1]??a
  return a+(b-a)*(n-i)
}

// Karten
const karten=$$('section[data-i]')
karten.forEach((k,i)=>{
  const x=D.teile[i],v=$('video',k),z=$('input',k),m=$('.merken',k),t=$('textarea',k),q=quellen[i]
  let halt=false
  v.src=q.fertig&&!x.alt?q.fertig:q.clay
  v.onplaying=()=>{v.playbackRate=faktor(x,v.currentTime)}
  const zeit=()=>v.duration?Math.min(x.dauer,v.currentTime):0
  const zeige=()=>{const r=faktor(x,v.currentTime);if(Math.abs(v.playbackRate-r)>.01)v.playbackRate=r;if(v.duration)z.value=v.currentTime/v.duration;m.textContent=T.merken+' '+sek(zeit())+' s'}
  v.ontimeupdate=v.onseeked=v.onloadeddata=zeige
  $('.schirm',k).onclick=()=>{halt=!v.paused;halt?v.pause():v.play().catch(()=>{})}
  z.oninput=()=>{halt=true;v.pause();if(v.duration)v.currentTime=z.value*v.duration;zeige()}
  $$('[data-quelle]',k).forEach(b=>b.onclick=()=>{v.src=q[b.dataset.quelle];$$('[data-quelle]',k).forEach(c=>c.setAttribute('aria-pressed',c===b));halt=false;v.play().catch(()=>{})})
  $$('[data-urteil]',k).forEach(b=>b.onclick=()=>{const u=b.dataset.urteil,a=stand.urteil[x.id];if(a?.u===u&&a.k===x.kennung)delete stand.urteil[x.id];else stand.urteil[x.id]={u,k:x.kennung};merke();male()})
  m.onclick=()=>{const s=t.value.trim();if(!s){t.focus();return}stand.notizen.push({id:x.id,k:x.kennung,t:+zeit().toFixed(2),s});t.value='';if(stand.urteil[x.id]?.k!==x.kennung||stand.urteil[x.id].u==='gut')stand.urteil[x.id]={u:'aendern',k:x.kennung};merke();male()}
  k.haelt=()=>{halt=true;v.pause()}
  zeige()
  new IntersectionObserver(([e])=>{if(e.isIntersecting){if(!halt)v.play().catch(()=>{})}else v.pause()},{threshold:.3}).observe(v)
})
const gesamt=$('#gesamt');gesamt.value=stand.gesamt;gesamt.oninput=()=>{stand.gesamt=gesamt.value;merke();zaehle()}

function male(){
  karten.forEach((k,i)=>{
    const x=D.teile[i],u=stand.urteil[x.id],l=$('.notizen',k)
    $$('[data-urteil]',k).forEach(b=>b.setAttribute('aria-pressed',u?.u===b.dataset.urteil&&u.k===x.kennung))
    l.textContent=''
    stand.notizen.filter(n=>n.id===x.id).sort((a,b)=>a.t-b.t).forEach(n=>{
      const li=document.createElement('li'),b=document.createElement('button')
      li.textContent=sek(n.t)+' s: '+n.s+(n.k===x.kennung?'':' ('+T.frueher+')')+' '
      b.textContent=T.weg;b.onclick=()=>{stand.notizen.splice(stand.notizen.indexOf(n),1);merke();male()}
      li.append(b);l.append(li)
    })
  })
  zaehle()
}

/** Verdicts only for the current version, old notes are marked. */
function zeilen(){
  const z=[],eins=s=>s.replace(/\\s+/g,' ').trim()
  for(const x of D.teile){
    const u=stand.urteil[x.id]
    if(u&&u.k===x.kennung)z.push(x.id+': '+(u.u==='gut'?T.urteilGut:T.urteilAendern))
    for(const n of stand.notizen.filter(n=>n.id===x.id).sort((a,b)=>a.t-b.t))z.push(x.id+' @ '+n.t.toFixed(1)+' s'+(n.k===x.kennung?'':' ('+T.frueher+')')+': '+eins(n.s))
  }
  if(stand.gesamt.trim())z.push(T.allgemein+': '+eins(stand.gesamt))
  return z
}
const text=()=>zeilen().length?[T.kopf+' "'+D.name+'" ('+T.zeit+')',...zeilen()].join('\\n'):''
const knopf=$('#kopiere'),aus=$('#aus')
function zaehle(){const n=zeilen().length;knopf.textContent=T.kopieren+(n?' ('+n+')':'');if(!aus.hidden){aus.value=text();aus.hidden=!n}}
knopf.onclick=async()=>{
  const s=text()
  if(!s){knopf.textContent=T.leer;setTimeout(zaehle,1500);return}
  aus.value=s;aus.hidden=false
  let ok=false
  try{await navigator.clipboard.writeText(s);ok=true}catch{aus.select();try{ok=document.execCommand('copy')}catch{}}
  knopf.textContent=ok?T.kopiert:T.markieren
}
male()

// animatic: one clock, one video per shot on the stage
const blaetter=$$('.buehne img'),buehne=$('.buehne'),schild=$('.schild'),regler=$('#regler'),spielt=$('#spielen'),uhr=$('#uhr'),ton=$('#ton'),strich=$('.strich')
let jetzt=0,laeuft=false,zuletzt=0,nurClay=false,oben=0
const vids=D.teile.map(()=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';buehne.append(v);return v})
const lade=()=>vids.forEach((v,i)=>{const q=quellen[i];v.onloadeddata=v.onseeked=()=>{if(!laeuft)setze()};v.src=!nurClay&&q.fertig&&!D.teile[i].alt?q.fertig:q.clay})
function setze(){
  D.teile.forEach((x,i)=>{
    const v=vids[i],lok=jetzt-x.start,an=lok>=-1e-6&&(lok<x.sekunden-1e-6||(i===D.teile.length-1&&lok<=x.sekunden+1e-6))
    let o=0
    if(an){
      oben=i;o=1
      if(x.rein&&lok<x.rein)o=Math.max(0,lok/x.rein)
      const n=D.teile[i+1]
      if(x.raus&&lok>x.sekunden-x.raus&&n&&n.art==='schwarz'||x.raus&&!n&&lok>x.sekunden-x.raus)o=Math.min(o,(x.sekunden-lok)/x.raus)
    }
    v.style.opacity=o;v.style.zIndex=an?i+1:0
    const soll=quelle(x,Math.max(0,lok))
    if(an&&v.readyState){
      const r=faktor(x,soll);if(Math.abs(v.playbackRate-r)>.01)v.playbackRate=r
      if(Math.abs(v.currentTime-soll)>(laeuft?.2:.02))v.currentTime=Math.min(soll,(v.duration||soll)-.001)
      if(laeuft&&v.paused&&soll<v.duration-.05)v.play().catch(()=>{});if(!laeuft)v.pause()
    }else v.pause()
  })
  blaetter.forEach((b,n)=>{
    const s=D.schrift[n],lok=jetzt-s.los,an=lok>=0&&lok<s.dauer
    b.style.opacity=an?Math.min(1,s.ein?lok/s.ein:1,s.aus?(s.dauer-lok)/s.aus:1):0
  })
  const x=D.teile[oben]
  schild.textContent=(x.name||x.id)+' · '+sek(quelle(x,Math.max(0,jetzt-x.start)))+' s';schild.dataset.i=oben
  regler.value=jetzt/D.sekunden;uhr.textContent=sek(jetzt)+' / '+sek(D.sekunden)+' s';strich.style.left=(100*jetzt/D.sekunden)+'%'
}
function laufe(t){
  if(!laeuft)return
  jetzt+=Math.max(0,Math.min(.1,(t-zuletzt)/1000));zuletzt=t
  if(jetzt>=D.sekunden){jetzt=D.sekunden;stoppe()}
  setze();if(laeuft)requestAnimationFrame(laufe)
}
function stoppe(){laeuft=false;spielt.textContent=T.abspielen;ton?.pause();vids.forEach(v=>v.pause())}
function springe(t){jetzt=Math.max(0,Math.min(D.sekunden,t));if(ton)ton.currentTime=jetzt;setze()}
spielt.onclick=()=>{
  if(laeuft)return stoppe()
  if(jetzt>=D.sekunden)jetzt=0
  laeuft=true;spielt.textContent=T.pause;zuletzt=performance.now();if(ton){ton.currentTime=jetzt;ton.play().catch(()=>{})}requestAnimationFrame(laufe)
}
regler.oninput=()=>springe(regler.value*D.sekunden)
$('.zeit').onclick=e=>{const r=e.currentTarget.getBoundingClientRect();springe((e.clientX-r.left)/r.width*D.sekunden)}
$('#nurclay')?.addEventListener('click',e=>{nurClay=!nurClay;e.target.setAttribute('aria-pressed',nurClay);lade();setze()})
$('#hier').onclick=()=>{
  stoppe();const i=+schild.dataset.i,x=D.teile[i],k=karten[i];if(!k){$('#gesamt').scrollIntoView({behavior:'smooth',block:'center'});$('#gesamt').focus({preventScroll:true});return}
  const v=$('video',k),t=quelle(x,Math.max(0,jetzt-x.start))
  k.haelt();v.currentTime=t;k.scrollIntoView({behavior:'smooth',block:'center'});$('textarea',k).focus({preventScroll:true})
}
if(ton)ton.src=url('m','audio/mp4')
lade();setze()
`

const figur = (daten, unter) => `<figure><img alt="${html(unter)}" src="data:image/jpeg;base64,${daten}"><figcaption>${html(unter)}</figcaption></figure>`

const tempoText = (p, s) => [...new Set([p[0].faktor, p.at(-1).faktor])].map((x) => zahl(x, s, 2) + '×').join(' → ')

/** Source position (s) as time from the start of the shot in the film. */
const imFilm = (x, q, fps) => {
  if (!x.kurve) return q - x.von / fps
  const i = x.kurve.findIndex((k) => k >= q - 1e-6)
  return (i < 0 ? x.kurve.length : i) / fps
}

function seite(f, t, plan, teile, medien, hinweise, ton, tonspuren, schrift) {
  const s = f.sprache, pct = (x) => `${(100 * x / plan.sekunden).toFixed(3)}%`
  const spur = (titel, balken) => {
    const frei = [] // per row the end of the last bar: simultaneous things are stacked
    const b = balken.toSorted((a, c) => a.los - c.los).map((a) => {
      let zeile = frei.findIndex((e) => e <= a.los + 1e-6)
      if (zeile < 0) zeile = frei.length
      frei[zeile] = a.los + a.dauer
      return `<div class="block ${a.klasse ?? ''}" style="left:${pct(a.los)};width:${pct(a.dauer)};top:${zeile * 26}px${a.stil ?? ''}" title="${html(a.titel)}">${html(a.text)}</div>`
    }).join('')
    return b ? `<h3>${titel}</h3><div class="spur" style="height:${frei.length * 26}px">${b}</div>` : ''
  }
  // only the part visible after von/bis
  const ausSzene = (name) => teile.flatMap((x) => (x[name] ?? []).flatMap((a) => {
    const von = Math.max(a.von, x.von / f.fps), bis = Math.min(a.bis, x.bis / f.fps)
    if (bis <= von) return []
    const lang = a.bis - a.von || 1, los = imFilm(x, von, f.fps)
    const stil = name === 'effekte' ? `;--ein:${(100 * a.anstieg / lang).toFixed(0)}%;--aus:${(100 - 100 * a.abklingen / lang).toFixed(0)}%` : ''
    return [{ los: x.start + los, dauer: imFilm(x, bis, f.fps) - los, text: a.text, titel: `${a.text} · ${zahl(a.von, s)}–${zahl(a.bis, s)} s`, klasse: name === 'effekte' ? 'effekt' : '', stil }]
  }))
  const zeitraum = (a) => `${zahl(a.los, s)}–${zahl(a.los + a.dauer, s)} s`
  const woerter = schrift.map((a) => ({ ...a, titel: `${a.text} · ${zeitraum(a)}`, klasse: 'wort' }))
  const toene = tonspuren.map((a) => { const n = a.datei.split('/').pop(); return { los: a.start, dauer: a.dauer, text: `${t.tonart[a.art]}: ${n}`, titel: `${n} · ${zeitraum({ los: a.start, dauer: a.dauer })}`, klasse: 'tonspur' } })
  const uebergang = (x) => t.art[x.uebergang.art] + (x.uebergang.bilder ? ` ${zahl(x.uebergang.bilder / f.fps, s)} s` : '')
  const bildspur = teile.map((x, i) => `<div class="block" style="left:${pct(x.start)};width:${pct(x.sekunden)};background-image:url(data:image/jpeg;base64,${medien[i].bilder[0]})">${html(x.endkarte ? t.endkarte : x.id)}<br>${zahl(x.sekunden, s)} s${i || x.uebergang.art !== 'schnitt' ? '<br>' + t.art[x.uebergang.art] : ''}</div>`).join('')
  const [b, h] = f.groesse, form = `aspect-ratio:${b}/${h};max-width:calc(70vh*${b}/${h})`
  const liste = (a) => `<ul>${a.map((x) => `<li><span class="l">${zahl(x.von, s)}–${zahl(x.bis, s)} s</span> ${html(x.text)}</li>`).join('')}</ul>`
  const zeiten = (z) => ['normal', 'entwurf'].filter((k) => z[k]).map((k) => `${t[k]} ≈ ${dauerText(z[k], s)}`).join(' · ')
  const karten = teile.filter((x) => !x.endkarte).map((x, i) => {
    const m = medien[i]
    return `<section class="karte" data-i="${i}" id="e-${html(x.id)}"><div>
<div class="schirm" style="${form}"><video muted loop playsinline preload="metadata"></video></div>
<div class="leiste"><input type="range" min="0" max="1" step="0.001" value="0" aria-label="${t.zeiten} (${html(x.id)})">${x.fertig ? `<button class="klein" data-quelle="fertig" aria-pressed="${!x.alt}">${x.alt ? t.alt : t.video}</button><button class="klein" data-quelle="clay" aria-pressed="${x.alt}">${t.clay}</button>` : `<span class="l">${t.clay}</span>`}</div>
<div class="drei">${m.bilder.map((d, j) => figur(d, [t.anfang, t.mitte, t.schluss][j])).join('')}</div>
</div><div>
<div class="titel"><h2>${i + 1}. ${html(x.id)}</h2><span class="l">${zahl(x.sekunden, s)} s${i || x.uebergang.art !== 'schnitt' ? ' · ' + uebergang(x) : ''}</span></div>
${x.absicht ? `<h3>${t.absicht}</h3><p>${html(x.absicht)}</p>` : ''}
<h3>${t.kamera}</h3><p>${html(x.kamera)}</p>
${x.look ? `<h3>Look</h3><p>${html(x.look)}</p>` : ''}
${x.tempo ? `<h3>${t.tempo}</h3><p>${tempoText(x.tempo, s)} (${zahl((x.bis - x.von) / f.fps, s)} s → ${zahl(x.sekunden, s)} s)</p>` : ''}
${x.texte.length ? `<h3>${t.schrift}</h3><ul>${x.texte.map((a) => `<li><span class="l">${zeitraum({ los: a.los - x.start, dauer: a.dauer })}</span> ${html(a.text)}</li>`).join('')}</ul>` : ''}
${x.ablauf.length ? `<h3>${t.ablauf}</h3>${liste(x.ablauf)}` : ''}
${x.effekte.length ? `<h3>${t.effekte}</h3>${liste(x.effekte)}` : ''}
${x.fuellung.length ? `<h3>${t.fuellung}</h3><p>${x.fuellung.map(html).join(' · ')}</p>` : ''}
${x.wichtig.length ? `<h3>${t.wichtig}</h3><p class="l">${x.wichtig.map((a) => html(a.text)).join(' · ')}</p>` : ''}
<h3>${t.befunde}</h3>${x.befunde.length ? `<ul>${x.befunde.map((a) => `<li class="${a.stufe === 'fehler' ? 'fehler' : 'warnung'}">${t[a.stufe] ?? html(a.stufe)}: ${html(a.wo)}: ${html(a.text)}</li>`).join('')}</ul>` : `<p class="l">${t.ohneBefund}</p>`}
<p class="l">${x.zeit ? zeiten(x.zeit) : t.fertig}</p>
<div class="leiste"><button class="gut" data-urteil="gut" aria-pressed="false">${t.gut}</button><button class="aendern" data-urteil="aendern" aria-pressed="false">${t.aendern}</button></div>
<textarea placeholder="${t.notiz}" aria-label="${t.notiz} (${html(x.id)})"></textarea><div class="leiste"><button class="merken">${t.merken}</button></div><ul class="notizen"></ul>
</div></section>`
  }).join('\n')
  const offen = teile.filter((x) => x.zeit), summe = (k) => offen.reduce((a, x) => a + (x.zeit[k] ?? 0), 0)
  const daten = { name: f.name, sprache: s, fps: f.fps, sekunden: plan.sekunden, t, schrift: schrift.map(({ los, dauer, ein, aus }) => ({ los, dauer, ein, aus })), teile: teile.map((x) => ({ id: x.id, name: x.endkarte ? t.endkarte : undefined, kennung: x.kennung, start: x.start, sekunden: x.sekunden, dauer: x.dauer, von: x.von, alt: x.alt, rein: x.rein / f.fps, raus: x.raus / f.fps, art: x.uebergang.art, tempo: x.tempo ?? undefined, kurve: x.kurve ?? undefined })) }
  const rohe = (id, d) => d ? `<script type="application/octet-stream" id="${id}">${d}</script>` : ''
  return `<!doctype html><html lang="${s}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${html(f.name)} · ${t.titel}</title><style>${STIL}</style></head><body><main>
<h1>${html(f.name)}</h1><p class="l">${t.titel} · ${teile.filter((x) => !x.endkarte).length} ${t.einstellungen} · ${zahl(plan.sekunden, s)} s${offen.length ? ` · ${t.rechnen}: ${zeiten({ normal: summe('normal'), entwurf: summe('entwurf') })}` : ''}</p>
${hinweise.map((x) => `<p class="warnung">${html(x)}</p>`).join('')}
<div class="buehne" style="${form}"><span class="schild" data-i="0"></span>${schrift.map((a) => `<img alt="${html(a.text)}" src="data:image/png;base64,${a.png}">`).join('')}</div>
<div class="leiste"><button id="spielen">${t.abspielen}</button><input id="regler" type="range" min="0" max="1" step="0.001" value="0" aria-label="${t.film}"><span class="zahl" id="uhr"></span><button id="hier">${t.hier}</button>${teile.some((x) => x.fertig && !x.alt) ? `<button id="nurclay" aria-pressed="false">${t.clay}</button>` : ''}</div>
<div class="rolle"><div class="zeit" style="min-width:${Math.round(plan.sekunden * 46)}px"><div class="spur bildspur">${bildspur}</div>${spur(t.schrift, woerter)}${spur(t.ablauf, ausSzene('ablauf'))}${spur(t.effekte, ausSzene('effekte'))}${spur(t.tonspuren, toene)}<div class="strich"></div></div></div>
${karten}
<section class="karte" style="display:block"><h3>${t.gesamt}</h3><textarea id="gesamt" aria-label="${t.gesamt}"></textarea></section>
</main>
<div class="fuss"><textarea id="aus" hidden readonly></textarea><button id="kopiere">${t.kopieren}</button></div>
${ton ? '<audio id="ton" preload="auto"></audio>' + rohe('m', ton) : ''}
${medien.map((m, i) => rohe('c' + i, m.clay) + rohe('f' + i, m.fertig)).join('')}
<script type="application/json" id="daten">${json(daten)}</script><script>${SKRIPT}</script></body></html>
`
}

const lade = (teile) => Promise.all(teile.map(async (x) => ({
  clay: await b64(x.clay), fertig: x.fertig && await b64(x.fertig), bilder: await Promise.all(x.bilder.map(b64))
})))

/** Same mix as in the cut, only without the videos' own sound: they are muted here. */
async function mischeTon(cache, f, plan, spuren) {
  const sek = plan.sekunden, was = await Promise.all(spuren.map((s) => herkunft(s.datei, JSON.stringify(s))))
  return einmal(join(cache, `ton-${kurz([...was, sek, f.lautheit].join())}.m4a`), async (aus) => {
    const stille = aus + '.still.wav', misch = aus + '.misch.wav'
    try {
      ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(sek), stille])
      ffmpeg([...mischung(stille, spuren, Math.round(plan.bilder * 48000 / f.fps)), misch])
      ffmpeg(['-i', misch, '-af', pegel(misch, f.lautheit, sek), '-ar', '48000', '-c:a', 'aac', '-b:a', '96k', aus])
    } finally { await Promise.all([stille, misch].map((p) => rm(p, { force: true }))) }
  })
}

/** Builds ausgabe/<film>/brett.html and brett.png from an opened film. */
export async function brett(f) {
  const t = TEXT[f.sprache] ?? TEXT.en, cache = join(f.ordner, 'brett')
  await mkdir(cache, { recursive: true })
  const roh = await zugleich(f.einstellungen, (e) => einstellung(f, e, cache))
  const stuecke = roh.map((x) => ({ ...x, uebergang: x.uebergang.art === 'verschmelzen' ? { art: 'schnitt', bilder: 0 } : x.uebergang }))
  if (f.endkarte) stuecke.push({ ...karte(f), kennung: '', dauer: f.endkarte.bilder / f.fps, befunde: [], zeit: null, tempo: null, kurve: null })
  const hinweise = []
  let plan
  // Too short for the transitions: show it anyway, as hard cuts, and say so
  try { plan = plane(stuecke, f.fps) } catch (x) { hinweise.push(...x.liste); plan = plane(stuecke.map((s) => ({ ...s, uebergang: { art: 'schnitt', bilder: 0 } })), f.fps) }
  plan.hinweise = []
  const teile = plan.teile.map((p, i) => ({ ...stuecke[i], start: p.start / f.fps, sekunden: p.bilder / f.fps, rein: p.rein, raus: p.raus }))
  try { hinweise.push(...await achsenHinweise(f)) } catch (x) { hinweise.push(x.message) }
  // Missing files: call them by name, the rest is still shown
  for (const x of await schnittFehler(f, { nurDateien: true })) {
    const zu = teile.find((y) => y.id === x.id)
    if (zu) zu.befunde.push({ stufe: 'fehler', art: 'schnitt', wo: x.id, text: x.text })
    else hinweise.push(x.text)
  }
  const still = () => {} // already reported above
  const blaetter = await mkdtemp(join(cache, '.schrift-'))
  let schrift = [], medien
  try {
    const s = await schriftPlan(f, plan, passe(f.groesse, 640), blaetter, still)
    schrift = await Promise.all(s.schrift.map(async (x) => ({ los: x.start / f.fps, dauer: x.bilder / f.fps, ein: x.ein / f.fps, aus: x.aus / f.fps, text: x.text, wem: x.wem, png: await b64(x.datei) })))
    const k = teile.find((x) => x.endkarte)
    if (k) {
      k.clay = join(blaetter, 'endkarte.mp4')
      ffmpeg(['-loop', '1', '-framerate', String(f.fps), '-i', s.grund, '-frames:v', String(f.endkarte.bilder), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '23', '-movflags', '+faststart', k.clay])
      const stand = await standbild(cache, k.clay, 0, 480, f.fps) // stays for the overview
      k.bilder = [stand, stand, stand]
    }
    // Lettering of the whole film is listed with the shot in which it begins
    for (const x of teile) x.texte = schrift.filter((y) => y.wem ? y.wem === x.id : !x.endkarte && y.los >= x.start - 1e-6 && y.los < x.start + x.sekunden - x.raus / f.fps - 1e-6)
    medien = await lade(teile)
  } finally { await rm(blaetter, { recursive: true, force: true }) }
  let ton, tonspuren = []
  try {
    tonspuren = await tonPlan(f, plan, still)
    if (tonspuren.length) ton = await b64(await mischeTon(cache, f, plan, tonspuren))
  } catch (x) { hinweise.push(x.liste?.join(', ') ?? 'Sound: ' + x.message) }
  hinweise.push(...plan.hinweise)
  const ziel = join(f.ordner, 'brett.html'), bild = join(f.ordner, 'brett.png'), tmp = `${ziel}.${process.pid}`
  await writeFile(tmp, seite(f, t, plan, teile, medien, hinweise, ton, tonspuren, schrift))
  await rename(tmp, ziel)
  await uebersicht(f, teile, t, bild)
  return { ziel, bild, sekunden: plan.sekunden, hinweise, rechnen: teile.reduce((a, x) => a + (x.zeit?.normal ?? 0), 0), befunde: teile.flatMap((x) => x.befunde.map((b) => ({ ...b, einstellung: x.id }))) }
}
