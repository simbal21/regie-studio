// Lettering, subtitles, logo and end card: rasterised to PNG in the engine's browser, laid on at the cut. Never by the video model.
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { mitBuehne, SzenenFehler } from '../engine/lauf.js'

export const LAGEN = ['mitte', 'oben', 'unten', 'links', 'rechts', 'oben-links', 'oben-rechts', 'unten-links', 'unten-rechts']
export const GRUENDE = ['schatten', 'kasten', 'ohne']
const FELDER = ['text', 'bild', 'art', 'lage', 'groesse', 'farbe', 'grund', 'schriftdatei', 'fett', 'von', 'bis', 'ein', 'aus']
const KARTE = ['sekunden', 'farbe', 'bild', 'schrift', 'uebergang']
const zahl = (x, a, z) => Number.isFinite(x) && x >= a && x <= z
const farbe = (x) => typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x)
const ding = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)

/** "schrift": list of {text | bild, …}. Size is a share of the frame height (text: font height, image: height). */
export function liesSchrift(x, wo, fehler) {
  if (x === undefined) return []
  if (!Array.isArray(x)) { fehler.push(`${wo}: list of {text | bild, …}`); return [] }
  return x.flatMap((s, i) => {
    const hier = `${wo}[${i}]`, vorher = fehler.length
    if (!ding(s)) { fehler.push(`${hier}: must be an object`); return [] }
    for (const k of Object.keys(s)) if (!FELDER.includes(k)) fehler.push(`${hier}.${k}: unknown (allowed: ${FELDER.join(', ')})`)
    if ((s.text === undefined) === (s.bild === undefined)) fehler.push(`${hier}: either text or bild`)
    else if (typeof (s.text ?? s.bild) !== 'string' || !(s.text ?? s.bild).trim()) fehler.push(`${hier}: text and bild are non-empty text`)
    if (s.art !== undefined && !['titel', 'untertitel'].includes(s.art)) fehler.push(`${hier}.art: titel | untertitel`)
    if (s.lage !== undefined && !LAGEN.includes(s.lage) && !(Array.isArray(s.lage) && s.lage.length === 2 && s.lage.every((n) => zahl(n, 0, 1)))) fehler.push(`${hier}.lage: ${LAGEN.join(' | ')} or [x, y] from 0 to 1`)
    if (s.groesse !== undefined && !zahl(s.groesse, 0.02, 0.9)) fehler.push(`${hier}.groesse: 0.02 to 0.9 of the frame height`)
    if (s.farbe !== undefined && !farbe(s.farbe)) fehler.push(`${hier}.farbe: "#rrggbb"`)
    if (s.grund !== undefined && !GRUENDE.includes(s.grund)) fehler.push(`${hier}.grund: ${GRUENDE.join(' | ')}`)
    if (s.schriftdatei !== undefined && typeof s.schriftdatei !== 'string') fehler.push(`${hier}.schriftdatei: file path (ttf, otf, woff)`)
    if (s.fett !== undefined && typeof s.fett !== 'boolean') fehler.push(`${hier}.fett: true or false`)
    for (const k of ['von', 'bis', 'ein', 'aus']) if (s[k] !== undefined && !zahl(s[k], 0, 3600)) fehler.push(`${hier}.${k}: seconds from 0`)
    if (s.von !== undefined && s.bis !== undefined && s.bis <= s.von) fehler.push(`${hier}.bis: must be after von`)
    if (fehler.length > vorher) return []
    const unter = s.art === 'untertitel'
    return [{ ...s, wo: hier, lage: s.lage ?? (unter ? 'unten' : 'mitte'), groesse: s.groesse ?? (s.bild !== undefined ? 0.15 : unter ? 0.05 : 0.09), farbe: s.farbe ?? '#ffffff', grund: s.grund ?? (s.bild !== undefined ? 'ohne' : unter ? 'kasten' : 'schatten'), fett: s.fett ?? !unter, ein: s.ein ?? (unter ? 0.1 : 0.4), aus: s.aus ?? (unter ? 0.1 : 0.4) }]
  })
}

/** "endkarte": {sekunden, farbe, bild, schrift, uebergang}, appended to the end of the film. */
export function liesEndkarte(x, fps, fehler) {
  if (x === undefined) return undefined
  if (!ding(x)) { fehler.push('endkarte: {sekunden, farbe, bild, schrift, uebergang}'); return }
  for (const k of Object.keys(x)) if (!KARTE.includes(k)) fehler.push(`endkarte.${k}: unknown (allowed: ${KARTE.join(', ')})`)
  const sekunden = x.sekunden ?? 3, u = x.uebergang ?? { art: 'blende' }
  if (!zahl(sekunden, 0.5, 60)) fehler.push('endkarte.sekunden: 0.5 to 60')
  if (x.farbe !== undefined && !farbe(x.farbe)) fehler.push('endkarte.farbe: "#rrggbb"')
  if (x.bild !== undefined && typeof x.bild !== 'string') fehler.push('endkarte.bild: file path')
  let uebergang = { art: 'schnitt', bilder: 0 }
  if (!ding(u) || !['schnitt', 'blende', 'schwarz'].includes(u.art) || Object.keys(u).some((k) => !['art', 'dauer'].includes(k))) fehler.push('endkarte.uebergang: {art: schnitt | blende | schwarz, dauer}')
  else if (u.art !== 'schnitt') {
    if (!zahl(u.dauer ?? 0.5, 2 / fps, 10)) fehler.push('endkarte.uebergang.dauer: seconds, at least 2 frames')
    uebergang = { art: u.art, bilder: Math.round((u.dauer ?? 0.5) * fps) }
  }
  return { bilder: Math.round(sekunden * fps), farbe: x.farbe ?? '#000000', bild: x.bild, schrift: liesSchrift(x.schrift, 'endkarte.schrift', fehler), uebergang }
}

// runs in the page, must not use anything from outside
async function zeichne({ b, h, blatt }) {
  const c = document.createElement('canvas'); c.width = b; c.height = h
  const g = c.getContext('2d'), lade = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i }
  if (blatt.karte) {
    g.fillStyle = blatt.karte; g.fillRect(0, 0, b, h)
    if (blatt.url) { const i = await lade(blatt.url), m = Math.max(b / i.width, h / i.height); g.drawImage(i, (b - i.width * m) / 2, (h - i.height * m) / 2, i.width * m, i.height * m) }
    return c.toDataURL('image/png')
  }
  const rand = h * 0.06, lage = blatt.lage
  const stelle = (bw, bh) => {
    if (Array.isArray(lage)) return [Math.max(0, Math.min(b - bw, lage[0] * b - bw / 2)), Math.max(0, Math.min(h - bh, lage[1] * h - bh / 2))]
    return [lage.endsWith('links') ? rand : lage.endsWith('rechts') ? b - rand - bw : (b - bw) / 2, lage.startsWith('oben') ? rand : lage.startsWith('unten') ? h - rand - bh : (h - bh) / 2]
  }
  if (blatt.text === undefined) {
    const i = await lade(blatt.url), m = Math.min(blatt.groesse * h / i.height, (b - 2 * rand) / i.width, (h - 2 * rand) / i.height)
    g.drawImage(i, ...stelle(i.width * m, i.height * m), i.width * m, i.height * m)
    return c.toDataURL('image/png')
  }
  let familie = '"Avenir Next", "Helvetica Neue", Helvetica, Arial, sans-serif'
  if (blatt.url) { const f = new FontFace('regie-eigen', `url(${blatt.url})`); await f.load(); document.fonts.add(f); familie = 'regie-eigen, ' + familie }
  let px = Math.round(blatt.groesse * h), zeilen, breit
  const platz = b - 2 * rand
  for (;;) {
    g.font = `${blatt.fett ? 700 : 500} ${px}px ${familie}`
    zeilen = []
    for (const absatz of blatt.text.split('\n')) {
      let z = ''
      for (const w of absatz.split(/ +/)) {
        const mehr = z ? z + ' ' + w : w
        if (z && g.measureText(mehr).width > platz - px) { zeilen.push(z); z = w } else z = mehr
      }
      zeilen.push(z)
    }
    breit = Math.max(...zeilen.map((z) => g.measureText(z).width))
    if (px <= 8 || (breit <= platz - px && zeilen.length * px * 1.3 <= h - 2 * rand)) break
    px = Math.floor(px * 0.92) // does not fit into the frame
  }
  const zh = px * 1.3, luft = px * 0.4, bw = breit + 2 * luft, bh = zeilen.length * zh + luft
  const [x, y] = stelle(bw, bh), n = parseInt(blatt.farbe.slice(1), 16)
  const hell = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 128, gegen = hell ? '0,0,0' : '255,255,255'
  if (blatt.grund === 'kasten') { g.fillStyle = `rgba(${gegen},0.62)`; g.beginPath(); g.roundRect(x, y, bw, bh, px * 0.25); g.fill() }
  const art = !Array.isArray(lage) && lage.endsWith('links') ? 'left' : !Array.isArray(lage) && lage.endsWith('rechts') ? 'right' : 'center'
  g.textAlign = art; g.textBaseline = 'middle'; g.lineJoin = 'round'
  const tx = art === 'left' ? x + luft : art === 'right' ? x + bw - luft : x + bw / 2
  zeilen.forEach((z, i) => {
    const ty = y + luft / 2 + zh * (i + 0.5)
    if (blatt.grund === 'schatten') { // dark halo around light lettering, light around dark: readable on any background
      g.shadowColor = `rgba(${gegen},0.8)`; g.shadowBlur = px * 0.35
      g.strokeStyle = `rgba(${gegen},0.75)`; g.lineWidth = Math.max(2, px * 0.11); g.strokeText(z, tx, ty)
      g.shadowBlur = 0
    }
    g.fillStyle = blatt.farbe; g.fillText(z, tx, ty)
  })
  return c.toDataURL('image/png')
}

const TYP = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }

/** blaetter: {…entry, datei: image or font file (full path)} or {karte: colour, datei}. Writes one PNG per sheet into ordner. */
export async function rastere(lauf, blaetter, [b, h], ordner) {
  if (!blaetter.length) return []
  return mitBuehne(lauf, async (seite) => {
    const aus = []
    for (const [i, x] of blaetter.entries()) {
      const url = x.datei && `data:${TYP[extname(x.datei).toLowerCase()] ?? 'application/octet-stream'};base64,${(await readFile(x.datei)).toString('base64')}`
      const png = await seite.evaluate(zeichne, { b, h, blatt: { ...x, url } }).catch((e) => { throw new SzenenFehler([`${x.wo}: ${x.datei ? 'file ' + x.datei + ' not readable' : e.message}`]) })
      aus.push(join(ordner, `schrift-${i}.png`))
      await writeFile(aus.at(-1), Buffer.from(png.split(',')[1], 'base64'))
    }
    return aus
  })
}
