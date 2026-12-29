// What is missing on this machine (src/bereit.js), the download scripts and the plugin's data folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir, readlink, lstat, realpath, copyFile, chmod } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { pruefe, vorab, alsText, klartext, luecken, rechner, verbinde, modellFehlt, stufeVon, befehl, MODELLE, UMGEBUNGEN, STUFEN, WURZEL } from '../src/bereit.js'
import { LTX, VORGABE } from '../src/pruefung/kosten.js'

const leer = () => mkdtemp(join(tmpdir(), 'regie-bereit-'))
const lege = async (wurzel, pfad, inhalt = 'x') => { await mkdir(dirname(join(wurzel, pfad)), { recursive: true }); await writeFile(join(wurzel, pfad), inhalt) }
const gewicht = (n = 4) => {
  const kopf = Buffer.from(JSON.stringify({ __metadata__: {}, a: { data_offsets: [0, n] } })), lang = Buffer.alloc(8)
  lang.writeBigUInt64LE(BigInt(kopf.length))
  return Buffer.concat([lang, kopf, Buffer.alloc(n)])
}
const sys = (mehr = {}) => ({
  mac: true, apple: true, ram: 48, frei: 500, node: '26.0.0', browser: async () => true,
  lauf: (b, a) => a.includes('-encoders') ? ' V..... libx264 H.264\n V..... ffv1 FFV1\n' : 'ok', ...mehr
})
const offen = (l) => l.filter((p) => !p.ok && !p.hinweis)

async function voll() {
  const w = await leer()
  for (const p of ['three', 'esbuild', 'playwright-core']) await lege(w, `node_modules/${p}/package.json`, '{}')
  for (const [name, u] of Object.entries(UMGEBUNGEN)) {
    await lege(w, `${name}/bin/python`)
    for (const [p, v] of Object.entries(u.pakete)) await mkdir(join(w, name, 'lib/python3.13/site-packages', `${p}-${v}.dist-info`), { recursive: true })
  }
  for (const [name, m] of Object.entries(MODELLE)) for (let d of m.dateien) {
    d = d.replace('model*.safetensors', 'model.safetensors')
    await lege(w, `modelle/${name}/${d}`, d.endsWith('.safetensors') ? gewicht() : d.endsWith('.index.json') ? '{"weight_map":{}}' : 'x')
  }
  return w
}

test('everything there: no gap, no command', async () => {
  const w = await voll(), l = await pruefe({ wurzel: w, sys: sys() })
  assert.deepEqual(offen(l), [])
  assert.match(alsText(l), /Everything is there/)
  await rm(w, { recursive: true, force: true })
})

test('empty folder: one command per gap, packages before models', async () => {
  const w = await leer(), l = await pruefe({ wurzel: w, sys: sys({ browser: async () => false, lauf: () => null }) }), t = alsText(l, STUFEN, { wurzel: w })
  for (const b of ['npm install', 'chromium-headless-shell', 'brew.sh', 'xcode-select --install', 'werkzeuge/umgebungen.sh video', 'werkzeuge/modelle-laden.sh video']) assert.ok(t.includes(b), b)
  assert.ok(t.indexOf('npm install') < t.indexOf('modelle-laden.sh'))
  assert.doesNotMatch(alsText(l, ['engine']), /modelle-laden|uv/)
  await rm(w, { recursive: true, force: true })
})

test('video-wan: the small model alone is enough, LTX and Gemma may be missing', async () => {
  const w = await voll()
  for (const m of ['ltx-2.3-q8', 'ltx-2.5-q8', 'ltx-union-control', 'gemma-3-12b-4bit']) await rm(join(w, 'modelle', m), { recursive: true })
  const l = await pruefe({ wurzel: w, sys: sys() }), sagt = (s) => alsText(l, s, { wurzel: w })
  assert.match(sagt(['video-wan']), /^READY +video-wan/m); assert.match(sagt(['video-wan']), /Everything is there/); assert.doesNotMatch(sagt(['video']), /^READY +video:/m)
  assert.deepEqual((await vorab(['video-wan'], { wurzel: w, sys: sys({ frei: 0 }) })).fehler, [])
  await rm(join(w, 'modelle/fastmetal-5b'), { recursive: true })
  const befehl = async (s) => alsText(await pruefe({ wurzel: w, sys: sys(), stufen: s }), s, { wurzel: w })
  assert.match(await befehl(['video-wan']), /modelle-laden\.sh video-wan$/m); assert.doesNotMatch(await befehl(['video']), /fastmetal/)
  await rm(w, { recursive: true, force: true })
})

const L23 = stufeVon('video-ltx23'), L25 = stufeVon('video-ltx25') // one of the two is called "video"
test('two LTX: each is enough on its own, both names work, the script downloads exactly what is checked', async () => {
  assert.deepEqual([L23, L25].filter((s) => s === 'video').length, 1); assert.ok([L23, L25, 'video'].every((s) => STUFEN.includes(s)))
  const w = await voll(), sagt = async (s) => alsText(await pruefe({ wurzel: w, sys: sys(), stufen: s }), s, { wurzel: w }), ohne = (...namen) => Promise.all(namen.map((m) => rm(join(w, 'modelle', m), { recursive: true })))
  await ohne('ltx-2.3-q8', 'gemma-3-12b-4bit', 'fastmetal-5b', 'taehv')
  assert.match(await sagt([L25]), new RegExp(`^READY +${L25}:`, 'm')); assert.match(await sagt([L23]), new RegExp(`^MISSING +${L23}:`, 'm'))
  // for "film alles", before it computes
  assert.equal(modellFehlt(['video-ltx25'], w), ''); assert.equal(modellFehlt(['video-ltx23'], w), `model missing or incomplete: ltx-2.3-q8, gemma-3-12b-4bit. Download: werkzeuge/modelle-laden.sh ${L23}, until then "profil": "ltx25" works`); assert.match(modellFehlt(['video-wan'], w), /fastmetal-5b, taehv/)
  await ohne('ltx-2.5-q8', 'ltx-union-control'); assert.doesNotMatch(modellFehlt(['video-ltx23'], w), /until then/)
  const t = await sagt([L25]); assert.match(t, /^MISSING Model ltx-2\.5-q8/m); assert.match(t, /^MISSING Model ltx-union-control/m); assert.ok(t.split('\n').some((z) => z.endsWith('modelle-laden.sh ' + L25))); assert.doesNotMatch(t, /2\.3-q8|gemma/)
  assert.doesNotMatch(await sagt([L23]), /ltx-2\.5-q8/)
  // without arguments as in the MCP tool: never the old LTX first, even if both lack the same
  await rm(join(w, '.venv-video'), { recursive: true }); for (const stufen of [undefined, STUFEN]) { const b = alsText(await pruefe({ wurzel: w, sys: sys(), stufen }), undefined, { wurzel: w }); assert.match(b, /umgebungen\.sh video$/m); assert.match(b, /modelle-laden\.sh video$/m); assert.doesNotMatch(b, new RegExp(LTX[VORGABE] === 'LTX-2.5' ? 'sh video-ltx23' : 'sh video-ltx25')) }
  // the login comes before the download, and only while LTX-2.5 is missing
  const an = alsText(await pruefe({ wurzel: w, sys: sys({ angemeldet: false }), stufen: [L25] }), [L25], { wurzel: w }); assert.match(an, /^MISSING Hugging Face login.*license at https:\/\/huggingface\.co\/dgrauet\/ltx-2\.5-mlx-q8/m); assert.ok(an.indexOf('hf auth login') < an.indexOf('modelle-laden.sh'))
  assert.doesNotMatch(alsText(await pruefe({ wurzel: w, sys: sys({ angemeldet: false }), stufen: [L23] }), [L23], { wurzel: w }), /Hugging Face login/)
  const v = await voll(); assert.ok(!(await pruefe({ wurzel: v, sys: sys({ angemeldet: false }) })).some((p) => p.name.startsWith('Hugging Face')))
  // without the depth model it still paints, only the acceptance check is skipped
  await rm(join(v, 'modelle/depth-anything-v2-small'), { recursive: true }); assert.equal(modellFehlt(['video-ltx25'], v), ''); assert.match(alsText(await pruefe({ wurzel: v, sys: sys() }), undefined, { wurzel: v }), /MISSING Model depth-anything/); await rm(v, { recursive: true, force: true })
  assert.match((await vorab([L25], { wurzel: w, sys: sys({ ram: 24 }) })).fehler.join(), new RegExp(`24 GB, ${L25} needs`)); assert.doesNotMatch((await vorab([L23], { wurzel: w, sys: sys({ ram: 24 }) })).fehler.join(), /Memory/)
  await rm(w, { recursive: true, force: true })
})

test('the script for LTX-2.5: only the needed files, only when logged in, and the login arrives', async () => {
  const w = await leer(), ruf = (stufe, env = {}) => spawnSync('bash', [join(WURZEL, 'werkzeuge/modelle-laden.sh'), stufe], { env: { ...process.env, HF_TOKEN: '', HF_HOME: '', HF_TOKEN_PATH: '', ...env }, encoding: 'utf8' })
  const r = ruf('video-ltx25', { TROCKEN: '1' }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /ltx-2\.5-mlx-q8 --revision \w{40}/); assert.match(r.stdout, /Union-Control/); assert.doesNotMatch(r.stdout, /ltx-2\.3-mlx|gemma|FastMetal/i)
  const muster = [...r.stdout.split('\n').find((z) => z.includes('ltx-2.5-mlx-q8') && z.includes('--include')).matchAll(/--include (\S+)/g)].map((m) => new RegExp('^' + m[1].replaceAll('.', '\\.').replaceAll('*', '.*') + '$'))
  for (const d of MODELLE['ltx-2.5-q8'].dateien) assert.ok(muster.some((m) => m.test(d)), d)
  for (const d of ['transformer-dev.safetensors', 'vae_decoder_av.safetensors', 'temporal_upscaler_x2_v1_0.safetensors', 'ltx-2.5-22b-distilled-lora-450-bf16.safetensors']) assert.ok(!muster.some((m) => m.test(d)), d + ' is needed by nobody')
  const alt = ruf('video-ltx23', { TROCKEN: '1' }).stdout; assert.match(alt, /ltx-2\.3-mlx/); assert.match(alt, /gemma/); assert.match(alt, /Union-Control/); assert.doesNotMatch(alt, /ltx-2\.5/)
  assert.deepEqual(ruf('video', { TROCKEN: '1' }).stdout.split('\n').slice(1), ruf('video-' + VORGABE, { TROCKEN: '1' }).stdout.split('\n').slice(1), '"video" is the default')
  // a real run with stand-ins for everything that downloads
  for (const p of ['uv', 'uvx', 'node', 'npx', 'npm', 'curl']) { await lege(w, 'bin/' + p, `#!/bin/bash\necho "${p} $* | $HF_TOKEN_PATH" >> "${w}/log"\n`); await chmod(join(w, 'bin', p), 0o755) }
  await writeFile(join(w, 'bin/node'), `#!/bin/bash\n[ "$2" = fehlt ] && [ -e "${w}/liegt" ] && exit 1\nexit 0\n`)
  const env = { PATH: join(w, 'bin') + ':/usr/bin:/bin', HOME: w, REGIE_VORAB_OK: '1' }, log = () => readFile(join(w, 'log'), 'utf8').catch(() => '')
  const nein = ruf('video-ltx25', env); assert.equal(nein.status, 1); assert.match(nein.stderr, /First accept the license at https:\/\/huggingface\.co\/dgrauet\/ltx-2\.5-mlx-q8/); assert.equal(await log(), '', 'without a login it stops before anything is set up')
  await lege(w, '.cache/huggingface/token', 'erfunden'); const ja = ruf('video-ltx25', env); assert.equal(ja.status, 0, ja.stderr)
  const zeile = (await log()).split('\n').find((z) => z.includes('ltx-2.5-mlx-q8')); assert.ok(zeile.endsWith(`| ${w}/.cache/huggingface/token`), zeile); assert.ok(!(await log()).includes('erfunden'))
  // logged in but license not accepted: the first small file already says so, before anything is set up
  await rm(join(w, 'log')); await lege(w, 'bin/uvx', `#!/bin/bash\necho "uvx $*" >> "${w}/log"\necho "Error: Access denied" >&2; exit 1\n`); const zu = ruf('video-ltx25', env)
  assert.match(await log(), /^uvx --from huggingface_hub==1\.17\.0 hf download /, 'newer versions do not resume a broken file')
  assert.equal(zu.status, 1); assert.match(zu.stderr, /Access denied\n.*accept the license at .* with the same account/); assert.match(await log(), /^uvx [^\n]* embedded_config\.json\n$/); await lege(w, 'bin/uvx', `#!/bin/bash\necho "uvx $*" >> "${w}/log"\n`)
  // LTX-2.5 is complete, only small things are missing: nobody needs a login for that
  await rm(join(w, '.cache'), { recursive: true }); await rm(join(w, 'log')); await lege(w, 'liegt'); const rest = ruf('video-ltx25', env); assert.equal(rest.status, 0, rest.stderr); assert.match(await log(), /Union-Control/); assert.doesNotMatch(await log(), /ltx-2\.5-mlx/)
  const v = await voll(); assert.equal(await befehl(['fehlt', 'ltx-2.5-q8'], v), 1); await rm(join(v, 'modelle/ltx-2.5-q8/connector.safetensors')); assert.equal(await befehl(['fehlt', 'ltx-2.5-q8'], v), 0); await rm(v, { recursive: true, force: true })
  await rm(w, { recursive: true, force: true })
})

test('uv missing: an error only if the requested stages lack something', async () => {
  const w = await voll(), ohneUv = sys({ lauf: (b, a) => b === 'uv' ? null : sys().lauf(b, a) }), art = async (stufen) => (await pruefe({ wurzel: w, sys: ohneUv, stufen })).find((p) => p.name === 'uv').hinweis
  await rm(join(w, 'modelle/ltx-2.5-q8'), { recursive: true }); assert.equal(await art(['engine', L23, 'bewegung']), true); assert.equal(await art([L25]), false)
  await rm(w, { recursive: true, force: true })
})

test('power mode: loud without benefit and slow are named, Automatic and unreadable are not', async () => {
  const w = await voll(), pm = (akku, netz) => `Battery Power:\n standby              1\n${akku}AC Power:\n${netz} womp                 1\n`, m = (n) => ` powermode            ${n}\n`
  const sagt = async (pmset, stufen = STUFEN) => {
    const l = await pruefe({ wurzel: w, sys: sys({ lauf: (b, a) => b === 'pmset' ? pmset : sys().lauf(b, a) }) })
    assert.deepEqual(offen(l), []); return alsText(l, stufen).split('\n').filter((z) => /Power mode/.test(z))
  }
  const hoch = await sagt(pm(m(0), m(2)))
  assert.equal(hoch.length, 1); assert.match(hoch[0], /^NOTE Power mode .*on power adapter set to "High Power".*little extra speed.*loudest fan level.*System Settings > Battery.*"Automatic"/)
  const spar = await sagt(pm(m(1), m(1)))
  assert.equal(spar.length, 1); assert.match(spar[0], /on battery and on power adapter.*1\.5 to 2 times as long/)
  assert.match((await sagt('AC Power:\n lowpowermode         1\n'))[0], /on power adapter.*1\.5 to 2 times/)
  for (const x of [pm(m(0), m(0)), pm('', ''), 'ok', null]) assert.deepEqual(await sagt(x), [])
  assert.deepEqual(await sagt(pm(m(0), m(2)), ['engine']), [], 'the engine needs no model')
  await rm(w, { recursive: true, force: true })
})

test('truncated, empty and missing weights are noticed', async () => {
  const w = await leer()
  await lege(w, 'a.safetensors', gewicht(100).subarray(0, -1))
  await lege(w, 'b.safetensors', 'no header, only text')
  await lege(w, 'c.json', '')
  await lege(w, 'd.safetensors', gewicht())
  assert.deepEqual(luecken(w, ['a.safetensors', 'b.safetensors', 'c.json', 'd.safetensors', 'e']), ['a.safetensors', 'b.safetensors', 'c.json', 'e'])
  await rm(w, { recursive: true, force: true })
})

test('split weights: a missing part is noticed, with and without an index', async () => {
  const w = await leer()
  await lege(w, 'model-00002-of-00002.safetensors', gewicht())
  assert.deepEqual(luecken(w, ['model*.safetensors']), ['model-00001-of-00002.safetensors'])
  await lege(w, 't/model.safetensors.index.json', '{"weight_map":{"x":"teil.safetensors"}}')
  assert.deepEqual(luecken(w, ['t/model.safetensors.index.json']), ['t/teil.safetensors'])
  await rm(w, { recursive: true, force: true })
})

test('vorab stops: wrong chip, little memory, full disk, old Node', async () => {
  const w = await leer(), mit = async (s, m) => (await vorab(s, { wurzel: w, sys: sys(m) })).fehler.join('\n')
  assert.match(await mit(['video'], { apple: false }), /Apple chip/)
  assert.match(await mit(['video'], { ram: 16 }), /16 GB/)
  assert.match(await mit(['video'], { frei: 20 }), /Disk space/)
  assert.match(await mit(['engine'], { node: '22.17.0' }), /22\.18/)
  assert.equal(await mit(['engine'], { apple: false, ram: 8, frei: 8 }), '')
  assert.equal(await mit(['video'], {}), '')
  await rm(w, { recursive: true, force: true })
})

test('wrong package version counts as a gap, no disk space is asked for when nothing is missing', async () => {
  const w = await voll()
  await rm(join(w, '.venv/lib/python3.13/site-packages/kimodo_mlx-0.2.1.dist-info'), { recursive: true })
  assert.match(offen(await pruefe({ wurzel: w, sys: sys() })).map((p) => p.name + p.text).join(), /\.venvkimodo_mlx missing/)
  assert.deepEqual((await vorab(['engine', 'video'], { wurzel: w, sys: sys({ frei: 0 }) })).fehler, [])
  await rm(w, { recursive: true, force: true })
})

test('versions in the script and in the check are the same', async () => {
  const sh = (await readFile(join(WURZEL, 'werkzeuge/umgebungen.sh'), 'utf8')).toLowerCase().replaceAll('-', '_')
  for (const u of Object.values(UMGEBUNGEN)) for (const [p, v] of Object.entries(u.pakete)) if (!p.startsWith('ltx_')) assert.ok(sh.includes(`${p}==${v}`), p)
})

test('package, lock file and plugin name the same version', async () => {
  const lies = async (p) => JSON.parse(await readFile(join(WURZEL, p), 'utf8'))
  const [paket, sperre, plugin] = await Promise.all(['package.json', 'package-lock.json', '.claude-plugin/plugin.json'].map(lies))
  assert.deepEqual([sperre.version, sperre.packages[''].version, plugin.version], Array(3).fill(paket.version))
})

test('scripts run through dry without doing anything', () => {
  const trocken = (skript, ...a) => spawnSync('bash', [join(WURZEL, 'werkzeuge', skript), ...a], { env: { ...process.env, TROCKEN: '1' }, encoding: 'utf8' })
  const nur = trocken('modelle-laden.sh', 'bewegung')
  assert.equal(nur.status, 0, nur.stderr)
  assert.match(nur.stdout, /^\+ \.venv\/bin\/kimodo-mlx download/m)
  assert.doesNotMatch(nur.stdout, /ltx-2\.3-mlx-q8|FastMetal|venv-video|npm install/)
  const wan = trocken('modelle-laden.sh', 'video-wan'); assert.equal(wan.status, 0, wan.stderr)
  assert.match(wan.stdout, /FastMetal-5B-QAD/); assert.match(wan.stdout, /taehv/); assert.match(wan.stdout, /depth-anything/); assert.doesNotMatch(wan.stdout, /ltx-2\.3-mlx|union|gemma/i)
  assert.match(trocken('umgebungen.sh', 'engine').stdout, /npm install/)
  assert.equal(trocken('umgebungen.sh', 'quatsch').status, 1)
})

test('a missing browser and a missing ffmpeg become one message', () => {
  assert.match(klartext(new Error('No browser found. Run once: npx …')), /playwright-core install/)
  assert.match(klartext(new Error("browserType.launch: Executable doesn't exist at /x\n  at y")), /Chromium/)
  assert.match(klartext(Object.assign(new Error('spawnSync ffmpeg ENOENT'), { code: 'ENOENT' })), /brew install ffmpeg/)
  assert.match(klartext(new Error('ffprobe: spawnSync ffprobe ENOENT')), /brew install/)
  assert.equal(klartext(new Error('ffmpeg: Invalid data found')), null)
  assert.equal(klartext(new Error('ENOENT: no such file, open film.json')), null)
})

test('the command line shows no stack trace when the browser is missing', async () => {
  const w = await leer(), name = `bereit-test-${process.pid}`, szene = join(w, name + '.json')
  await writeFile(szene, JSON.stringify({ ...JSON.parse(await readFile(join(WURZEL, 'szenen/kreuzung.json'), 'utf8')), name }))
  const r = spawnSync(process.execPath, [join(WURZEL, 'src/cli.js'), 'pruefe', szene], { env: { ...process.env, REGIE_BROWSER: '/gibt/es/nicht' }, encoding: 'utf8' })
  await Promise.all([w, join(WURZEL, 'ausgabe', name)].map((o) => rm(o, { recursive: true, force: true })))
  assert.equal(r.status, 1)
  assert.match(r.stderr, /Chromium/)
  assert.doesNotMatch(r.stderr, /\n\s+at /)
})

test('the real machine can be queried', () => {
  const s = rechner()
  assert.ok(s.ram > 0 && s.frei > 0)
})

const weg = (...o) => Promise.all(o.map((x) => rm(x, { recursive: true, force: true })))
const VERWEISE = ['modelle', ...Object.keys(UMGEBUNGEN)]
/** Every entry below the folder with its content, to compare before and after. */
const inhalt = async (o) => Promise.all((await readdir(o, { recursive: true })).sort().map(async (n) => {
  const s = await lstat(join(o, n))
  return [n, s.isSymbolicLink() ? '-> ' + await readlink(join(o, n)) : s.isFile() ? (await readFile(join(o, n))).toString('base64') : 'Ordner']
}))

test('video does not need FastMetal and taehv, video-wan reports them', async () => {
  const w = await voll()
  await weg(join(w, 'modelle/fastmetal-5b'), join(w, 'modelle/taehv'))
  const sagt = async (s) => alsText(await pruefe({ wurzel: w, sys: sys(), stufen: [s] }), [s], { wurzel: w })
  const video = await sagt('video')
  assert.match(video, /^READY +video:/m); assert.doesNotMatch(video, /fastmetal|taehv/)
  const wan = await sagt('video-wan')
  assert.match(wan, /^MISSING Model fastmetal-5b/m); assert.match(wan, /^MISSING Model taehv/m)
  await weg(w)
})

test('verbinde without a data folder creates nothing', async () => {
  const w = await leer()
  verbinde({ wurzel: w, wunsch: '', daten: '' })
  assert.deepEqual(await readdir(w), [])
  await weg(w)
})

test('verbinde: links into the data folder, every version sees the same files', async () => {
  const [a, b, d] = await Promise.all([leer(), leer(), leer()])
  verbinde({ wurzel: a, wunsch: '', daten: d })
  for (const n of VERWEISE) assert.equal(await readlink(join(a, n)), join(d, n), n)
  await lege(a, 'modelle/x/gewicht', 'abc')
  verbinde({ wurzel: b, wunsch: '', daten: d })
  assert.equal(await readFile(join(b, 'modelle/x/gewicht'), 'utf8'), 'abc')
  await weg(a)
  assert.equal(await readFile(join(d, 'modelle/x/gewicht'), 'utf8'), 'abc')
  const vorher = [await inhalt(b), await inhalt(d)]
  verbinde({ wurzel: b, wunsch: '', daten: d })
  assert.deepEqual([await inhalt(b), await inhalt(d)], vorher)
  await weg(b, d)
})

test('verbinde leaves a real modelle/ alone, also with REGIE_DATEN', async () => {
  const [w, d] = await Promise.all([leer(), leer()])
  await lege(w, 'modelle/x/a.safetensors', gewicht()); await lege(w, 'modelle/.aus', '')
  const vorher = await inhalt(join(w, 'modelle'))
  verbinde({ wurzel: w, wunsch: d })
  assert.ok((await lstat(join(w, 'modelle'))).isDirectory())
  assert.deepEqual(await inhalt(join(w, 'modelle')), vorher)
  assert.ok(!(await readdir(d)).includes('modelle'))
  await weg(w, d)
})

test('REGIE_DATEN with a finished modelle/: models are there, .aus also applies in Python', async (t) => {
  const [w, d] = await Promise.all([leer(), voll()])
  await lege(d, 'modelle/.aus', '')
  const vorher = await inhalt(d)
  verbinde({ wurzel: w, wunsch: d })
  const l = await pruefe({ wurzel: w, sys: sys() })
  assert.deepEqual(l.filter((p) => !p.ok && p.name.startsWith('Model ')), [])
  assert.ok(l.some((p) => !p.ok && p.name === 'Models switch' && p.hinweis))
  await t.test('speicher.verboten', { skip: spawnSync('python3', ['--version']).status !== 0 && 'python3 missing' }, async () => {
    await mkdir(join(w, 'python'))
    await copyFile(join(WURZEL, 'python/speicher.py'), join(w, 'python/speicher.py'))
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }
    for (const k of ['REGIE_MODELLE', 'REGIE_ERSATZ', 'NODE_TEST_CONTEXT']) delete env[k]
    const r = spawnSync('python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import speicher; print(speicher.verboten())', join(w, 'python')], { env, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /modelle\/\.aus|switched off/)
  })
  assert.deepEqual(await inhalt(d), vorher)
  await weg(w, d)
})

test('an existing link is only repointed on request', async () => {
  const [w, alt, neu] = await Promise.all([leer(), leer(), leer()])
  verbinde({ wurzel: w, wunsch: '', daten: alt })
  await lege(alt, 'modelle/x', 'abc')
  verbinde({ wurzel: w, wunsch: '', daten: neu })
  assert.equal(await readlink(join(w, 'modelle')), join(alt, 'modelle'))
  assert.deepEqual(await readdir(neu), [])
  verbinde({ wurzel: w, wunsch: neu })
  for (const n of VERWEISE) assert.equal(await readlink(join(w, n)), join(neu, n), n)
  assert.equal(await readFile(join(alt, 'modelle/x'), 'utf8'), 'abc')
  await weg(w, alt, neu)
})

test('environments are created at the real location, never through the link', async () => {
  const [w, d] = await Promise.all([leer(), leer()])
  for (const p of ['werkzeuge/stufen.sh', 'werkzeuge/umgebungen.sh', 'src/bereit.js']) { await mkdir(dirname(join(w, p)), { recursive: true }); await copyFile(join(WURZEL, p), join(w, p)) }
  verbinde({ wurzel: w, wunsch: '', daten: d })
  const r = spawnSync('bash', [join(w, 'werkzeuge/umgebungen.sh'), 'bewegung'], { env: { ...process.env, TROCKEN: '1', REGIE_VORAB_OK: '1' }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.includes(join(await realpath(d), '.venv')), r.stdout)
  for (const x of [w, await realpath(w)]) assert.ok(!r.stdout.includes(x), r.stdout)
  await weg(w, d)
})

test('without arguments the script only downloads what a film needs', () => {
  const r = spawnSync('bash', [join(WURZEL, 'werkzeuge/modelle-laden.sh')], { env: { ...process.env, TROCKEN: '1' }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.includes(LTX[VORGABE].toLowerCase() + '-mlx-q8')); assert.match(r.stdout, /kimodo/)
  assert.doesNotMatch(r.stdout, /FastMetal/); assert.equal(new Set(r.stdout.match(/ltx-2\.\d-mlx-q8/g)).size, 1)
})

test('node src/cli.js bereit runs before any package is installed', () => {
  const r = spawnSync(process.execPath, [join(WURZEL, 'src/cli.js'), 'bereit', 'engine'], { encoding: 'utf8' })
  assert.equal(r.stderr, ''); assert.match(r.stdout, /^(READY |MISSING) +engine:/m)
})
