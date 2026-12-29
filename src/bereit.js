// What is still missing before the first run? Checks machine, programs, environments and models and names the next command for each gap.
// Node built-ins only, so it also runs before "npm install". Nothing is installed, downloaded or computed.
// Usage: node src/bereit.js [vorab] [stufe ...]
import { existsSync, readdirSync, readFileSync, statSync, openSync, readSync, closeSync, statfsSync, realpathSync, lstatSync, mkdirSync, symlinkSync, readlinkSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir, totalmem } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LTX, VORGABE } from './pruefung/kosten.js'

export const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** The default LTX is called "video" here, the other one carries its name. Both can also be given by name (stufeVon). */
const stufe = (ltx) => ltx === VORGABE ? 'video' : 'video-' + ltx
export const stufeVon = (s) => Object.hasOwn(LTX, s.replace(/^video-/, '')) ? stufe(s.replace(/^video-/, '')) : s
const L23 = stufe('ltx23'), L25 = stufe('ltx25'), ANDERES = Object.keys(LTX).find((x) => x !== VORGABE)
/** video-wan: without LTX, enough for films with the profile "leicht". */
export const STUFEN = ['engine', 'video-wan', stufe(ANDERES), 'video', 'bewegung']
/** What a film needs. The rest only on request. */
export const NORMAL = ['engine', 'video', 'bewegung']
const GB = 1e9, RESERVE = 5

/** Memory in GB: [below this it does not work, below this untested]. Measured on 48 GB: LTX small 12, Wan 7. The rest is estimated.
 * LTX at 768×512 on 48 GB: peak according to MLX 30.9 GB for both, free memory fell by about 22 GB. How far below that it goes down
 * is not measured: 24 and 32 are assumptions. The difference is the text model, 8 GB for 2.3, 16 GB for 2.5. */
const SPEICHER = { 'video-wan': [16, 48], [L25]: [32, 48], [L23]: [24, 48], bewegung: [16, 48] }

export const UMGEBUNGEN = {
  '.venv': { gb: 0.4, stufen: ['bewegung'], pakete: { kimodo_mlx: '0.2.1' } },
  '.venv-video': { gb: 0.5, stufen: ['video-wan', L25, L23], pakete: { ltx_core_mlx: '0.19.1', ltx_pipelines_mlx: '0.19.1', pyobjc_framework_vision: '13.1', pyobjc_framework_quartz: '13.1' } }
}

const unter = (o, ...d) => d.map((x) => o + '/' + x)
export const MODELLE = {
  'ltx-2.3-q8': { gb: 30.1, stufen: [L23], dateien: ['config.json', 'embedded_config.json', 'quantize_config.json', 'split_model.json', 'connector.safetensors',
    'transformer-distilled-1.1.safetensors', 'vae_encoder.safetensors', 'vae_decoder.safetensors', 'audio_vae.safetensors', 'vocoder.safetensors',
    'spatial_upscaler_x2_v1_1.safetensors', 'spatial_upscaler_x2_v1_1_config.json'] },
  'ltx-union-control': { gb: 0.7, stufen: [L25, L23], dateien: ['ltx-2.3-22b-ic-lora-union-control-ref0.5.safetensors'] }, // used by both
  'ltx-2.5-q8': { gb: 43.5, stufen: [L25], dateien: ['embedded_config.json', 'quantize_config.json', 'split_model.json', 'text_encoder_config.json', 'tokenizer.json', 'tokenizer_config.json',
    'text_encoder.safetensors', 'connector.safetensors', 'transformer-distilled.safetensors', 'vae_encoder_conv.safetensors', 'vae_decoder_conv.safetensors', 'audio_vae.safetensors', 'vocoder.safetensors',
    'spatial_upscaler_x2_v1_0.safetensors', 'spatial_upscaler_x2_v1_0_config.json'] }, // brings its own text model
  'gemma-3-12b-4bit': { gb: 8.1, stufen: [L23], dateien: ['config.json', 'tokenizer.json', 'tokenizer.model', 'tokenizer_config.json', 'model*.safetensors'] },
  'depth-anything-v2-small': { gb: 0.1, stufen: ['video-wan', L25, L23], dateien: unter('DepthAnythingV2SmallF16.mlpackage', 'Manifest.json', 'Data/com.apple.CoreML/model.mlmodel', 'Data/com.apple.CoreML/weights/weight.bin') }, // checks the finished video
  'fastmetal-5b': { gb: 16.5, stufen: ['video-wan'], dateien: ['mlx_dit.safetensors', ...unter('text_encoder', 'config.json', 'model.safetensors.index.json'), 'tokenizer/tokenizer.json'] }, // makes real surfaces
  taehv: { gb: 0.1, stufen: ['video-wan'], dateien: ['taew2_2.safetensors', 'taew2_2_super.safetensors'] },
  kimodo: { gb: 2.4, stufen: ['bewegung'], dateien: [
    ...unter('nvidia/Kimodo-SOMA-RP-v1.2', 'config.yaml', 'model.safetensors', ...['body', 'global_root', 'local_root'].flatMap((x) => [`stats/motion/${x}/mean.npy`, `stats/motion/${x}/std.npy`])),
    ...unter('nv-tlabs/kimodo', 'skeleton/definitions.py', 'assets/skeletons/somaskel77/relaxed_hands_rest_pose.npy', 'assets/skeletons/somaskel77/joints.p', 'assets/skeletons/somaskel30/joints.p'),
    ...unter('Qwen/Qwen3-Embedding-0.6B', 'config.json', 'model.safetensors', 'tokenizer.json', 'tokenizer_config.json'),
    ...unter('ubaada/kimodo-qwen3-0.6b-adapter', 'config.json', 'adapter.safetensors')] }
}

/**
 * From a git marketplace Claude Code puts each version in its own folder and deletes it after an update; from a local folder the plugin runs in place.
 * Models and environments therefore live in the plugin's data folder, only links are here. REGIE_DATEN takes a folder that already holds modelle/ instead.
 * A real folder always stays as it is. Links are only repointed if REGIE_DATEN asks for it. This never moves or deletes files.
 */
export function verbinde({ wurzel = WURZEL, wunsch = process.env.REGIE_DATEN, daten = wunsch || process.env.CLAUDE_PLUGIN_DATA } = {}) {
  if (!daten || resolve(daten) === resolve(wurzel)) return
  for (const name of ['modelle', ...Object.keys(UMGEBUNGEN)]) {
    const hier = join(wurzel, name), dort = join(resolve(daten), name), da = lstatSync(hier, { throwIfNoEntry: false })
    if (da && !da.isSymbolicLink()) continue
    if (da && (!wunsch || readlinkSync(hier) === dort)) { mkdirSync(resolve(wurzel, readlinkSync(hier)), { recursive: true }); continue }
    mkdirSync(dort, { recursive: true })
    if (da) unlinkSync(hier) // only the link, never its target
    try { symlinkSync(dort, hier) } catch (e) { if (e.code !== 'EEXIST') throw e } // two sessions at once
  }
}

/** The length is in the head of the file: aborted or truncated weights show up without reading them. */
function ganz(pfad) {
  let f
  try {
    const n = statSync(pfad).size
    if (!pfad.endsWith('.safetensors')) return n > 0
    f = openSync(pfad, 'r')
    const k = Buffer.alloc(8); readSync(f, k, 0, 8, 0)
    const lang = Number(k.readBigUInt64LE())
    if (lang < 2 || lang > n - 8) return false
    const kopf = Buffer.alloc(lang); readSync(f, kopf, 0, lang, 8)
    const ende = Object.entries(JSON.parse(kopf)).reduce((m, [name, t]) => name === '__metadata__' ? m : Math.max(m, t.data_offsets[1]), 0)
    return n === 8 + lang + ende
  } catch { return false } finally { if (f !== undefined) closeSync(f) }
}

/** All parts model-0000i-of-0000n. The index in the Gemma package names five, there are two: mlx reads what is there anyway. */
function teile(ordner) {
  let da = []
  try { da = readdirSync(ordner).filter((n) => /^model.*\.safetensors$/.test(n)) } catch {}
  const m = da.map((n) => /^model-\d+-of-(\d+)\.safetensors$/.exec(n)).find(Boolean)
  if (m) return Array.from({ length: +m[1] }, (_, i) => `model-${String(i + 1).padStart(5, '0')}-of-${m[1]}.safetensors`)
  return da.length ? da : ['model.safetensors']
}

/** Missing or incomplete files of a model, including the parts listed in an index. */
export function luecken(ordner, dateien) {
  const alle = new Set(dateien.filter((x) => x !== 'model*.safetensors'))
  if (dateien.includes('model*.safetensors')) teile(ordner).forEach((t) => alle.add(t))
  for (const d of dateien.filter((x) => x.endsWith('.index.json'))) {
    try { for (const t of Object.values(JSON.parse(readFileSync(join(ordner, d))).weight_map)) alle.add(join(dirname(d), t)) } catch {} // the index itself is caught below
  }
  return [...alle].filter((d) => !ganz(join(ordner, d)))
}

const groesse = (p) => {
  try { const s = statSync(p); return s.isDirectory() ? readdirSync(p).reduce((a, n) => a + groesse(join(p, n)), 0) : s.size } catch { return 0 }
}

function paket(wurzel, venv, name) {
  try {
    const lib = join(wurzel, venv, 'lib')
    for (const py of readdirSync(lib)) for (const d of readdirSync(join(lib, py, 'site-packages'))) {
      const m = /^(.+)-([^-]+)\.dist-info$/.exec(d)
      if (m && m[1].toLowerCase() === name) return m[2]
    }
  } catch {}
}

/** Everything that depends on the machine, in one place: tests plug in their own values. */
export function rechner(wurzel = WURZEL) {
  const lauf = (befehl, args) => { try { return execFileSync(befehl, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, maxBuffer: 1 << 24 }) } catch { return null } }
  const mac = process.platform === 'darwin'
  let frei = Infinity
  const modelle = join(wurzel, 'modelle') // measured where the models are
  try { const s = statfsSync(existsSync(modelle) ? modelle : wurzel); frei = s.bavail * s.bsize / GB } catch {}
  return {
    mac, apple: mac && (process.arch === 'arm64' || lauf('sysctl', ['-n', 'hw.optional.arm64'])?.trim() === '1'), // Node under Rosetta reports x64
    ram: totalmem() / 2 ** 30, frei, node: process.versions.node, lauf,
    angemeldet: !!process.env.HF_TOKEN || groesse(process.env.HF_TOKEN_PATH || join(process.env.HF_HOME || join(homedir(), '.cache/huggingface'), 'token')) > 0, // only whether, never read
    async browser() { // the same order as browserPfad in lauf.js
      if (process.env.REGIE_BROWSER) return existsSync(process.env.REGIE_BROWSER)
      try {
        const { chromium } = await import(pathToFileURL(join(wurzel, 'node_modules/playwright-core/index.mjs')))
        if (existsSync(chromium.executablePath())) return true
      } catch {}
      const cache = join(homedir(), 'Library/Caches/ms-playwright')
      try { return readdirSync(cache).some((n) => n.startsWith('chromium_headless_shell-') && existsSync(join(cache, n, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'))) } catch { return false }
    }
  }
}

const nodeReicht = (v) => { const [a, b] = v.split('.').map(Number); return a > 23 || (a === 23 && b >= 6) || (a === 22 && b >= 18) } // loads .ts without a flag

/** Does the code ask for lettering in the picture? Only then does ffmpeg need the filters for it. */
function filterBedarf(wurzel) {
  const da = new Set()
  for (const [o, e] of [['src', '.js'], ['python', '.py']]) {
    let namen = []
    try { namen = readdirSync(join(wurzel, o), { recursive: true }).filter((n) => n.endsWith(e) && n !== 'bereit.js' && !n.startsWith('test_')) } catch {}
    for (const n of namen) for (const m of readFileSync(join(wurzel, o, n), 'utf8').matchAll(/\b(drawtext|subtitles)=/g)) da.add(m[1])
  }
  return [...da]
}

/**
 * List of { stufen, name, ok, hinweis, text, befehl, gb }. ok false without hinweis blocks the stage.
 * gb: what still has to go on disk for this gap. stufen: what it concerns, the command follows from it.
 */
export async function pruefe({ wurzel = WURZEL, sys = rechner(wurzel), stufen = NORMAL } = {}) {
  const liste = [], alle = STUFEN, brew = sys.lauf('brew', ['--version']) !== null
  const punkt = (stufen, name, ok, text, befehl, mehr) => liste.push({ stufen, name, ok: !!ok, text: ok ? '' : text, befehl: ok ? undefined : befehl, ...mehr })
  const ziel = (da) => ['video', ...[...da].reverse()].find((s) => da.includes(s) && stufen.includes(s)) ?? da.at(-1) // what both LTX need comes with the default
  const mitBrew = (x) => brew ? 'brew install ' + x : 'first Homebrew from https://brew.sh, then: brew install ' + x

  const ki = alle.filter((s) => s !== 'engine')
  punkt(ki, 'Apple chip', sys.apple, 'the models only run on a Mac with Apple silicon (MLX)')
  if (!sys.mac) punkt(['engine'], 'Operating system', false, 'only macOS is tested', undefined, { hinweis: true })
  for (const [s, [min, gut]] of Object.entries(SPEICHER)) {
    const ram = Math.round(sys.ram)
    const kleiner = s === 'video' ? [stufe(ANDERES), 'video-wan'].filter((x) => SPEICHER[x][0] <= ram) : []
    if (ram < min) punkt([s], 'Memory', false, `${ram} GB, ${s} needs about ${min} GB${kleiner.length ? `. Smaller: ${kleiner.join(' or ')}` : ''}`)
    else if (ram < gut) punkt([s], 'Memory', false, `${ram} GB, ${s} has only been tried with ${gut} GB`, undefined, { hinweis: true })
  }

  punkt(ki, 'Models switch', !existsSync(join(wurzel, 'modelle/.aus')), 'is set to off, no model loads', 'rm modelle/.aus', { hinweis: true })

  // Only named, never changed: 2 is "High Power", 1 is Low Power Mode. Unreadable means no line
  const strom = [...(sys.lauf('pmset', ['-g', 'custom']) ?? '').matchAll(/^(Battery|AC) Power:\n((?:\s.*\n?)*)/gm)].map((m) => [m[1] === 'AC' ? 'on power adapter' : 'on battery', /\s(?:low)?powermode\s+(\d)/.exec(m[2])?.[1]])
  for (const [modus, text] of [['2', 'set to "High Power": likely little extra speed for the video models, but the loudest fan level. Quieter: System Settings > Battery, "Automatic"'],
    ['1', 'in Low Power Mode: quieter, but runs take about 1.5 to 2 times as long']]) {
    const wo = strom.filter((x) => x[1] === modus).map((x) => x[0])
    if (wo.length) punkt(ki, 'Power mode', false, `${wo.join(' and ')} ${text}`, undefined, { hinweis: true })
  }

  punkt(alle, 'Node', nodeReicht(sys.node), `version ${sys.node}, 22.18 or newer required`, mitBrew('node'))
  const fehlt = ['three', 'esbuild', 'playwright-core'].filter((p) => !existsSync(join(wurzel, 'node_modules', p, 'package.json')))
  punkt(alle, 'Node packages', !fehlt.length, 'missing: ' + fehlt.join(', '), 'npm install', { gb: 0.1 })
  punkt(alle, 'Chromium', await sys.browser(), 'no browser for the engine', 'npx playwright-core install ' + (sys.apple ? 'chromium-headless-shell' : 'chromium'), { gb: 0.3 })

  const encoder = sys.lauf('ffmpeg', ['-hide_banner', '-encoders']), probe = sys.lauf('ffprobe', ['-version'])
  if (encoder === null || probe === null) punkt(alle, 'ffmpeg', false, 'ffmpeg or ffprobe missing', mitBrew('ffmpeg'), { gb: 0.2 })
  else {
    const ohne = ['libx264', 'ffv1'].filter((x) => !new RegExp(`\\s${x}\\s`).test(encoder))
    punkt(alle, 'ffmpeg', !ohne.length, 'without ' + ohne.join(', '), mitBrew('ffmpeg'))
    const noetig = filterBedarf(wurzel), filter = noetig.length ? sys.lauf('ffmpeg', ['-hide_banner', '-filters']) ?? '' : ''
    const weg = noetig.filter((x) => !new RegExp(`\\s${x}\\s`).test(filter))
    if (weg.length) punkt(alle, 'ffmpeg text', false, `without ${weg.join(', ')} (libfreetype, libass)`, mitBrew('ffmpeg-full') + ', then put its bin folder first in PATH')
  }

  const umgebungen = Object.entries(UMGEBUNGEN).map(([name, u]) => {
    const py = existsSync(join(wurzel, name, 'bin/python'))
    const falsch = Object.entries(u.pakete).filter(([p, v]) => paket(wurzel, name, p) !== v).map(([p, v]) => `${p} ${paket(wurzel, name, p) ?? 'missing'} instead of ${v}`)
    return { name, u, py, ok: py && !falsch.length, text: py ? falsch.join(', ') : 'missing' }
  })
  const modelle = Object.entries(MODELLE).map(([name, m]) => ({ name, m, weg: luecken(join(wurzel, 'modelle', name), m.dateien) }))

  const uv = sys.lauf('uv', ['--version']) !== null, noetig = [...umgebungen.filter((x) => !x.ok).flatMap((x) => x.u.stufen), ...modelle.filter((x) => x.weg.length).flatMap((x) => x.m.stufen)]
  punkt(ki, 'uv', uv, 'creates the Python environments and downloads the models', mitBrew('uv'), { hinweis: !noetig.some((s) => stufen.includes(s)) })
  // git without the Command Line Tools opens a window on the Mac, so ask xcode-select first
  if (umgebungen.some((x) => x.name === '.venv-video' && !x.ok)) {
    const git = sys.mac ? sys.lauf('xcode-select', ['-p']) !== null : sys.lauf('git', ['--version']) !== null
    punkt(UMGEBUNGEN['.venv-video'].stufen, 'git', git, 'needed for the video package', sys.mac ? 'xcode-select --install' : 'install git')
  }
  for (const x of umgebungen) punkt(x.u.stufen, x.name, x.ok, x.text, 'werkzeuge/umgebungen.sh ' + ziel(x.u.stufen), { gb: x.py ? 0.1 : x.u.gb })
  if (sys.angemeldet === false && modelle.some((x) => x.name === 'ltx-2.5-q8' && x.weg.length)) punkt([L25], 'Hugging Face login', false,
    'LTX-2.5 only downloads with a free account. The human does this themselves: first accept the license at https://huggingface.co/dgrauet/ltx-2.5-mlx-q8, then log in', 'uvx --from huggingface_hub==1.17.0 hf auth login')
  for (const x of modelle) {
    punkt(x.m.stufen, 'Model ' + x.name, !x.weg.length, `incomplete: ${x.weg.slice(0, 2).join(', ')}${x.weg.length > 2 ? ` and ${x.weg.length - 2} more` : ''}`,
      'werkzeuge/modelle-laden.sh ' + ziel(x.m.stufen), { gb: Math.max(0.1, x.m.gb - groesse(join(wurzel, 'modelle', x.name)) / GB) })
  }
  return liste
}

/** Is a model missing without which these stages cannot paint? One sentence with the next command, or ''. So "film alles" says it before motion and engine have run. Without the depth model only the acceptance check is skipped. */
export function modellFehlt(stufen, wurzel = WURZEL) {
  const weg = (s) => Object.entries(MODELLE).filter(([name, m]) => name !== 'depth-anything-v2-small' && m.stufen.includes(stufeVon(s)) && luecken(join(wurzel, 'modelle', name), m.dateien).length).map(([name]) => name)
  const s = stufen.find((x) => weg(x).length), sonst = s && Object.keys(LTX).find((x) => !weg('video-' + x).length)
  return s ? `model missing or incomplete: ${weg(s).join(', ')}. Download: werkzeuge/modelle-laden.sh ${stufeVon(s)}${sonst ? `, until then "profil": "${sonst}" works` : ''}` : ''
}

const summe = (punkte) => punkte.reduce((a, p) => a + (p.ok ? 0 : p.gb ?? 0), 0)

/** Before installing: are machine and disk space enough for these stages? Returns { fehler, hinweise, gb, frei }. */
export async function vorab(stufen, { wurzel = WURZEL, sys = rechner(wurzel) } = {}) {
  const liste = (await pruefe({ wurzel, sys, stufen })).filter((p) => !p.ok && p.stufen.some((s) => stufen.includes(s)))
  const hart = ['Apple chip', 'Memory', 'Node', ...(stufen.some((s) => s !== 'engine') ? ['uv', 'git'] : [])]
  // uv also when nothing is missing: the scripts call it anyway
  const fehler = liste.filter((p) => hart.includes(p.name) && (!p.hinweis || p.name === 'uv')).map((p) => `${p.name}: ${p.text}${p.befehl ? '. ' + p.befehl : ''}`)
  const hinweise = liste.filter((p) => p.name === 'Memory' && p.hinweis).map((p) => p.text)
  const gb = summe(liste)
  if (gb && sys.frei < gb + RESERVE) fehler.push(`Disk space: about ${Math.ceil(gb)} GB still to download plus ${RESERVE} GB headroom, ${Math.floor(sys.frei)} GB free`)
  return { fehler, hinweise, gb, frei: sys.frei }
}

const WOZU = {
  engine: 'check and render scenes (clay, depth, masks), storyboard, cut without look',
  'video-wan': 'film with the profile "leicht", without LTX', video: `video, changes, looks and effects with ${LTX[VORGABE]}`,
  [stufe(ANDERES)]: `film with the profile "${ANDERES}", ${LTX[ANDERES]} instead of ${LTX[VORGABE]}${ANDERES === 'ltx23' ? ', and the slots "schnell" and "voll"' : ''}`, bewegung: 'natural gait'
}

export function alsText(liste, stufen = NORMAL, { wurzel = WURZEL } = {}) {
  const zeilen = [], befehle = []
  for (const s of stufen) {
    const meine = liste.filter((p) => !p.ok && (p.stufen.includes(s))), sperrt = meine.filter((p) => !p.hinweis)
    const gb = summe(sperrt)
    zeilen.push(`${sperrt.length ? 'MISSING' : 'READY  '} ${s}: ${WOZU[s]}${gb >= 1 ? ` (about ${Math.ceil(gb)} GB to go)` : ''}`)
  }
  const offen = liste.filter((p) => !p.ok && p.stufen.some((s) => stufen.includes(s)))
  if (offen.length) zeilen.push('', ...offen.map((p) => `${p.hinweis ? 'NOTE' : 'MISSING'} ${p.name} [${p.stufen.filter((s) => stufen.includes(s)).join(', ')}]: ${p.text}`))
  for (const p of offen) if (!p.hinweis && p.befehl && !befehle.includes(p.befehl)) befehle.push(p.befehl)
  const unmoeglich = offen.some((p) => !p.hinweis && !p.befehl)
  if (befehle.length) zeilen.push('', `Next commands, in this order, in the folder ${wurzel}:`, ...befehle.map((b) => '  ' + b))
  else if (!unmoeglich) zeilen.push('', 'Everything is there. Files and versions were checked, nothing was computed.')
  if (unmoeglich) zeilen.push('', 'Some of this cannot be added on this machine. The engine alone also runs without models: node src/bereit.js engine')
  if (stufen === NORMAL) zeilen.push('Optional, not needed for a film: ' + STUFEN.filter((s) => !NORMAL.includes(s)).map((s) => `${s} (${WOZU[s]})`).join(', ') + '. Download: werkzeuge/modelle-laden.sh <stage>')
  return zeilen.join('\n')
}

/** Turn crashes caused by missing programs into a message. null: some other error. */
export function klartext(e) {
  const t = String(e?.message ?? e), weiter = '\nCheck everything: node src/cli.js bereit'
  if (e?.code === 'ERR_MODULE_NOT_FOUND' && /package '(esbuild|playwright-core|three)/.test(t)) return 'Node packages are missing.\nNext command: npm install' + weiter
  if (/No browser found|Executable doesn't exist|browserType\.launch/.test(t))
    return 'Chromium is missing or does not start: ' + t.split('\n')[0] + '\nNext command: npx playwright-core install chromium-headless-shell' + weiter
  const m = /(?:spawn(?:Sync)? )?\b(ffmpeg|ffprobe)\b[^\n]*ENOENT/.exec(t)
  if (m) return `${m[1]} is missing.\nNext command: brew install ffmpeg${weiter}`
  return null
}

/** node src/bereit.js [vorab] [stufe ...], or for the download script: fehlt <modell>, 0 means yes. Returns the exit code. */
export async function befehl(argumente, wurzel = WURZEL) {
  if (!process.env.TROCKEN) verbinde()
  if (argumente[0] === 'fehlt') return luecken(join(wurzel, 'modelle', argumente[1]), MODELLE[argumente[1]].dateien).length ? 0 : 1
  const nur = argumente[0] === 'vorab', rest = argumente.slice(nur ? 1 : 0).filter((x) => x !== 'alles').map(stufeVon)
  const falsch = rest.filter((x) => !STUFEN.includes(x))
  if (falsch.length) { console.error(`Stage unknown: ${falsch.join(', ')} (allowed: ${STUFEN.join(', ')}, alles)`); return 1 }
  const stufen = rest.length ? rest : NORMAL
  if (nur) {
    const v = await vorab(stufen)
    v.hinweise.forEach((h) => console.log('NOTE ' + h))
    v.fehler.forEach((f) => console.error('MISSING ' + f))
    console.log(`vorab ${stufen.join(', ')}: about ${Math.ceil(v.gb)} GB to go, ${Math.floor(v.frei)} GB free`)
    return v.fehler.length ? 1 : 0
  }
  const liste = await pruefe({ stufen })
  console.log(alsText(liste, stufen))
  return liste.some((p) => !p.ok && !p.hinweis && p.stufen.some((s) => stufen.includes(s))) ? 1 : 0
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = await befehl(process.argv.slice(2))