// Free-written things: one JavaScript file per thing, "form": "code.<name>" reads dinge/<name>.js next to the scene.
// Node only reads it as text and never runs it. It is built in werkbank.js, in a browser without network.
import { lstat, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { transform } from 'esbuild'
import { kenneCode } from './formen.js'

export const CODENAME = /^[a-z][a-z0-9_]{0,31}$/
const LAENGSTENS = 120000 // characters per file

/** Values Node needs before building (camera, check): numbers only, directly in the file. */
function angabe(text, name, wo) {
  const nackt = text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), m = new RegExp('^export[ \\t]+const[ \\t]+' + name + '[ \\t]*=\\s*(?=[\\[{])', 'm').exec(nackt)
  if (!m) return undefined
  const ab = m.index + m[0].length; let bis = ab, tief = 0
  do { const c = nackt[bis++]; tief += '[{'.includes(c) ? 1 : ']}'.includes(c) ? -1 : 0 } while (tief && bis < nackt.length) // until the first bracket is closed again
  try { if (/^\s*[.[(+*/-]/.test(nackt.slice(bis))) throw 0 // the calculation goes on after it, e.g. .map(…): Node does not read that
    return JSON.parse(nackt.slice(ab, bis).replace(/(\d)\.(?!\d)/g, '$1').replace(/([[,:]\s*)\+\s*(?=[\d.])/g, '$1').replace(/-\s+(?=[\d.])/g, '-').replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,(\s*[\]}])/g, '$1').replace(/([[,\s-])\.(\d)/g, '$10.$2')) } catch { throw new Error(wo + ': "' + name + '" only numbers, for example ' + (name === 'mass' ? 'export const mass = [1.2, 2, 0.8] // width, height, depth in meters' : 'export const griffe = { haken: [0, 1.5, -0.4] }')) }
}
const punkt = (p) => Array.isArray(p) && p.length === 3 && p.every((x) => typeof x === 'number' && Number.isFinite(x))

/** Checks the text of a thing without running it. */
export async function liesDing(name, text) {
  const wo = 'dinge/' + name + '.js'
  if (!CODENAME.test(name)) throw new Error(wo + ': name a-z, 0-9 and _ only')
  if (text.length > LAENGSTENS) throw new Error(wo + ': ' + text.length + ' characters, at most ' + LAENGSTENS)
  await syntax(text, wo)
  if (/^[ \t]*import\b|\bimport[ \t]*\(/m.test(text)) throw new Error(wo + ': no import. THREE and the helpers come as arguments of baue')
  if (!/^export\s+(async\s+)?function\s+baue\b|^export\s+const\s+baue\b/m.test(text)) throw new Error(wo + ': "export function baue({ THREE, teil, stoff }) { … }" is missing')
  const mass = angabe(text, 'mass', wo), griffe = angabe(text, 'griffe', wo) ?? {}
  if (!punkt(mass) || mass.some((x) => x <= 0 || x > 500)) throw new Error(wo + ': "export const mass = [width, height, depth]" in meters is missing or not a size')
  for (const [k, p] of Object.entries(griffe)) if (!CODENAME.test(k) || !punkt(p)) throw new Error(wo + ': griffe.' + k + ': [x, y, z] in meters, name a-z, 0-9 and _ only')
  return { name, text, mass, griffe }
}
/** The text of a file next to the scene. A reference to the outside does not count: otherwise foreign content would end up in messages and runs. */
export async function liesDatei(pfad, fehlt = pfad + ' is missing') {
  const s = await lstat(pfad).catch(() => null); if (!s) throw new Error(fehlt)
  if (!s.isFile()) throw new Error(pfad + ' is not a regular file')
  return readFile(pfad, 'utf8')
}
/** Syntax errors with line number, before a browser starts. */
export async function syntax(text, wo) {
  await transform(text, { loader: 'js', logLevel: 'silent' }).catch((e) => { const f = e.errors?.[0]; throw new Error(wo + (f?.location ? ' line ' + f.location.line : '') + ': ' + (f?.text ?? e.message)) })
}

/** All names "code.<name>" anywhere in a scene or a film. */
export const codeNamen = (roh) => [...new Set([...JSON.stringify(roh ?? null).matchAll(/"form":"code\.([^"]*)"/g)].map((m) => m[1]))].sort()
/**
 * Reads what the scene names: first from its own field "code" (that is how it is stored in finished runs), otherwise from dinge/ next to the file.
 * Returns {name: {name, text, mass, griffe}}. Call kenneCode(liste) right before checking, then check and camera know the dimensions as for any other shape.
 */
export async function liesCode(roh, basis, formen, fehler = []) {
  const liste = {}, ordner = await lstat(join(basis, 'dinge')).catch(() => null)
  for (const name of codeNamen(roh)) try {
    const wo = 'form "code.' + name + '"', mit = roh.code?.[name]
    if (!CODENAME.test(name)) throw new Error(wo + ': name a-z, 0-9 and _ only')
    if (typeof mit !== 'string' && ordner && !ordner.isDirectory()) throw new Error('dinge/ next to the scene is not a regular folder but a link')
    liste[name] = await liesDing(name, typeof mit === 'string' ? mit : await liesDatei(join(basis, 'dinge', name + '.js'), wo + ': dinge/' + name + '.js is missing next to the scene')); formen?.add('code.' + name)
  } catch (e) { fehler.push(e.message) }
  return liste
}
/** Only the texts: this is how the code is stored in a scene that stands on its own. */
export const texte = (liste) => Object.fromEntries(Object.entries(liste).map(([n, d]) => [n, d.text]))
/** Scene or film as a program: "export default ({ mass, zufall }) => ({ … })". */
export const istProgramm = (pfad) => /\.m?js$/.test(basename(pfad))
