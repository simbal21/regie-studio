// Base light of the scene: time of day or direction, height and colour. Stated once, used in the clay pass and as a sentence in the global prompt.
const RAD = Math.PI / 180
export const ZEITEN = {
  morgen: { hoehe: 12, farbe: '#ffd2a6', weich: 0.25, text: 'early morning', farbwort: 'soft golden' },
  mittag: { hoehe: 62, farbe: '#fff8ee', weich: 0.05, text: 'midday', farbwort: 'bright' },
  nachmittag: { hoehe: 34, farbe: '#ffe8c6', weich: 0.1, text: 'afternoon', farbwort: 'warm' },
  abend: { hoehe: 9, farbe: '#ffb46a', weich: 0.15, text: 'golden hour', farbwort: 'warm orange' },
  daemmerung: { hoehe: 20, farbe: '#93a7da', weich: 0.9, staerke: 0.6, text: 'dusk after sunset', farbwort: 'dim blue' },
  nacht: { hoehe: 42, farbe: '#9db4e8', weich: 0.1, staerke: 0.4, text: 'night', farbwort: 'cool blue' },
  bedeckt: { hoehe: 60, farbe: '#eef1f4', weich: 1, text: 'overcast day', farbwort: 'even grey' }
}
export const FELDER = ['zeit', 'richtung', 'hoehe', 'farbe', 'staerke', 'weich']
export const STANDARD = -143 // this is where the sun has always been: behind, to the right of a camera at +z

/** Returns the resolved light or null. Short form: "licht": "abend". */
export function pruefeLicht(roh, fehler) {
  if (roh === undefined) return null
  const l = typeof roh === 'string' ? { zeit: roh } : roh, n = fehler.length
  if (typeof l !== 'object' || l === null || Array.isArray(l)) { fehler.push('licht: time of day or {' + FELDER.join(', ') + '}'); return null }
  for (const k of Object.keys(l)) if (!FELDER.includes(k)) fehler.push(`licht: field "${k}" unknown (allowed: ${FELDER.join(', ')})`)
  if (l.zeit !== undefined && !Object.hasOwn(ZEITEN, l.zeit)) fehler.push('licht.zeit: ' + Object.keys(ZEITEN).join(' | '))
  for (const [k, a, b] of [['richtung', -360, 360], ['hoehe', 1, 90], ['staerke', 0.1, 3], ['weich', 0, 1]]) if (l[k] !== undefined && !(typeof l[k] === 'number' && l[k] >= a && l[k] <= b)) fehler.push(`licht.${k}: number ${a} to ${b}`)
  if (l.farbe !== undefined && !(typeof l.farbe === 'string' && /^#[0-9a-f]{6}$/i.test(l.farbe))) fehler.push('licht.farbe: "#rrggbb"')
  if (!Object.keys(l).length) fehler.push('licht: empty')
  if (fehler.length > n) return null
  const { text, farbwort, ...z } = ZEITEN[l.zeit] ?? { hoehe: 40, farbe: '#ffffff', weich: 0.1 }
  return { richtung: STANDARD, staerke: 1, ...z, ...l }
}

/** Unit vector to the sun. richtung like "blick": 0 = -z, 90 = -x. */
export const zurSonne = ({ richtung, hoehe }) => { const w = richtung * RAD, h = hoehe * RAD; return [-Math.sin(w) * Math.cos(h), Math.sin(h), -Math.cos(w) * Math.cos(h)] }

function farbwort(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  if (d < 0.12) return ''
  const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)
  return [[18, 'red'], [40, 'warm orange'], [65, 'golden'], [165, 'green'], [200, 'cyan'], [255, 'cool blue'], [290, 'violet'], [340, 'pink'], [361, 'red']].find(([bis]) => h < bis)[1]
}
/** Short sentence for the image and video model. Left and right are meant as seen by the camera, so it is right in every shot.
 *  pans: view angle of the camera over the shot (radians). If it turns far, the side is left out. */
export function satz(l, pans = []) {
  if (!l) return ''
  const z = ZEITEN[l.zeit], wort = z && l.farbe === z.farbe ? z.farbwort : farbwort(l.farbe), kurz = (w) => Math.atan2(Math.sin(w), Math.cos(w))
  const aus = [z?.text, l.weich >= 0.8 ? [wort, 'diffuse light without hard shadows'].filter(Boolean).join(' ') : null].filter(Boolean)
  if (l.weich < 0.8) {
    const licht = [l.hoehe < 22 ? 'low' : l.hoehe > 55 ? 'high' : '', wort, l.zeit === 'nacht' ? 'moonlight' : 'sunlight'].filter(Boolean).join(' '), fest = pans.length && pans.every((p) => Math.abs(kurz(p - pans[0])) < 50 * RAD)
    const w = fest ? kurz(l.richtung * RAD - pans[0] - pans.reduce((s, p) => s + kurz(p - pans[0]), 0) / pans.length) / RAD : null, ab = Math.abs(w), seite = w > 0 ? 'left' : 'right'
    const woher = w === null || l.hoehe > 75 ? '' : ab < 25 ? ' from behind the subject, backlit' : ab < 65 ? ' from the back ' + seite : ab < 115 ? ' from the ' + seite : ab < 155 ? ' from the front ' + seite : ' from behind the camera'
    aus.push(licht + woher, (l.weich > 0.4 ? 'soft' : l.weich < 0.2 ? 'crisp' : 'gentle') + (l.hoehe < 22 ? ' long' : l.hoehe > 55 ? ' short' : '') + ' shadows')
  }
  return aus.join(', ')
}
