// Coloured pass: the same stage with materials, sky light, soft shadows, wetness and real exposure time. Input for video-to-video.
// A frame averages sub-exposures, each with its own shutter time, aperture point, sky point and sub-pixel offset, so motion blur,
// depth of field, soft shadows, sky occlusion and smooth edges arise by themselves.
import * as THREE from 'three'
import { linear } from '../szene/effekte.js'
import { STANDARD, ZEITEN, zurSonne } from '../szene/sonne.js'
import { glut, weg as wegBild } from './optik.js'
import { farbSetze, farbStand } from './werkbank.js'

const RAD = Math.PI / 180, VERSCHLUSS = 0.5, BLENDE = 2.8

// ---------- Text to material and color ----------

/** The first word in the text wins. [pattern, material from vorrat/stoffe, color without color word (linear) or null = color of the table, gloss: factor on roughness, metal] */
const WOERTER = [
  [/brick/, 'ziegel'], [/cobble|sett\b/, 'kopfstein', [0.21, 0.19, 0.17]], [/asphalt|tarmac|road|street surface/, 'asphalt', [0.075, 0.075, 0.08]], [/pav(ing|ement|ers)|slab|flagstone|sidewalk/, 'platten', [0.27, 0.25, 0.23]],
  [/sandstone|limestone|stone corner|stone block/, 'sandstein'], [/stone|rock|rubble/, 'bruchstein', [0.3, 0.27, 0.23]], [/plaster|stucco|house front|facade|façade|town house/, 'putz', [0.52, 0.42, 0.3]], [/concrete|cement/, 'beton', [0.33, 0.32, 0.3]],
  [/roof tile|tiled roof/, 'dachziegel'], [/tile/, 'fliesen'], [/marble/, 'marmor'], [/parquet|floorboard|wood(en)? floor/, 'dielen'], [/crate|pallet|plank|fence|shed|barn|weathered wood/, 'bretter', [0.27, 0.17, 0.09]], [/plywood|cardboard|carton|box(es)?\b/, 'sperrholz', [0.42, 0.29, 0.17]],
  [/trunk|bark\b|log\b/, 'rinde', [0.17, 0.13, 0.09]], [/tree|bush|hedge|ivy|plant|leaves|foliage|flower/, 'gras', [0.075, 0.14, 0.035]], [/grass|lawn|meadow/, 'gras', [0.1, 0.16, 0.05]], [/gravel/, 'kies'], [/sand\b|beach|desert/, 'sand'], [/soil|mud|dirt|earth|forest floor/, 'erde'],
  [/rust/, 'rost'], [/chrome|steel|alumin|metal|iron|pipe|drain|gutter|railing|trash|bin\b|lamp ?post|street ?lamp|street ?light|lantern/, 'lack', [0.09, 0.095, 0.1], 0.8, 0.35], [/car\b|van\b|truck|bus\b|scooter|motorcycle|bicycle|bike/, 'glatt', [0.25, 0.26, 0.28], 0.35, 0.2],
  [/leather|backpack|suitcase|bag\b|shoe|boot/, 'leder', [0.12, 0.07, 0.04]], [/wool|coat|jacket|shirt|jeans|denim|cloth|fabric|curtain|awning|canvas|dress|blanket|laundry|umbrella|parasol|sail|flag/, 'stoff', [0.3, 0.29, 0.28]],
  [/window|glass|mirror|shopfront|display/, 'glas', [0.03, 0.035, 0.04], 0.15], [/plastic|barrel|cone|hydrant|mailbox|bottle/, 'glatt', [0.3, 0.3, 0.32], 0.5], [/wood|bench|table|chair|door|shelf|desk|cabinet|ladder|stall|easel/, 'holz', [0.25, 0.15, 0.08]], [/shutter|garage/, 'lack', [0.16, 0.2, 0.17]], [/paper|poster|newspaper|sign/, 'glatt', [0.55, 0.52, 0.46]]
]
for (const w of WOERTER) w[0] = new RegExp('\\b(?:' + w[0].source + ')') // only at the start of a word: "street" is not a "tree"
/** Plastered houses of a street are never all the same. */
const PUTZ = [[0.52, 0.42, 0.3], [0.5, 0.37, 0.25], [0.58, 0.52, 0.42], [0.5, 0.33, 0.26], [0.4, 0.38, 0.35], [0.54, 0.45, 0.28]]
/** What is painted or covered on a house: a different color per piece. */
const LACKFARBEN = ['#2c4a3a', '#5a2f28', '#33424f', '#6b5a40', '#7d7a70', '#3d3a36'], TUCHFARBEN = ['#8e2f2a', '#2f5a44', '#2e3f5e', '#a8893f', '#b8ab92'], SCHILDFARBEN = ['#7a2b26', '#22423a', '#c2b48c', '#263650', '#a8742c', '#e0d8c4']
const ANBAU = [[/balcon|railing|bars|ladder|bracket|antenna/, 'lack', ['#2a2b2d', '#33363a'], 0.8, 0.3], [/pipe|gutter|vent|duct|air condition/, 'lack', ['#6d7072', '#565a5c'], 0.8, 0.4], [/awning/, 'stoff', TUCHFARBEN], [/laundry|washing/, 'stoff', [...TUCHFARBEN, '#d8d4c8', '#8fa0ae']], [/sign|poster|menu/, 'glatt', SCHILDFARBEN, 0.6], [/shutter|door|gate/, 'holz', LACKFARBEN]]
const FARBEN = { black: '#1c1c1e', white: '#e4e2dc', grey: '#7d7d7d', gray: '#7d7d7d', silver: '#a9abad', red: '#a3241d', crimson: '#8c1626', burgundy: '#571522', maroon: '#571522', rust: '#99431f', orange: '#d4601a', amber: '#c98320', yellow: '#d9ae2a', mustard: '#b58a24', gold: '#b08a3a', green: '#2f6b3a', olive: '#5a5a30', teal: '#1f6a6c', turquoise: '#2f9a98', cyan: '#2f9fb5', blue: '#28518f', navy: '#1b2540', purple: '#5a3477', violet: '#5f3f8f', pink: '#d07f94', magenta: '#a82c74', brown: '#5f4029', beige: '#c2ad8c', cream: '#ddd0b2', tan: '#a98a62', khaki: '#968a62', ochre: '#b57f35', terracotta: '#ab5a38', copper: '#9a5a38' }
const FARBWORT = new RegExp('\\b(' + Object.keys(FARBEN).join('|') + ')s?\\b')
const mal = (f, k) => f.map((x) => Math.min(1, x * k))
/** Real materials are never as saturated as a color code and never fully black or white. */
const daempfe = (f) => { const h = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2], k = Math.min(0.62, Math.max(0.025, h)) / Math.max(h, 1e-4); return f.map((x) => (h + (x - h) * 0.72) * k) }

/** Material, color (linear), roughness and metal from an English text. */
export function deute(text = '') {
  const t = text.toLowerCase(), treffer = WOERTER.map((w) => [t.search(w[0]), w]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1], [, stoff = 'glatt', farbe = null, glanz = 1, metall = 0] = treffer ?? []
  const m = t.match(FARBWORT), davor = m ? t.slice(0, m.index) : '', hell = /\b(dark|deep)\W+(\w+\W+)?$/.test(davor) ? 0.45 : /\b(light|pale|bright)\W+(\w+\W+)?$/.test(davor) ? 1.6 : 1
  return { stoff, farbe: m && !(m[1] === 'rust' && stoff === 'rost') ? daempfe(mal(linear(FARBEN[m[1]]), hell)) : farbe, farbwort: !!m, glanz: /glossy|shiny|polished|lacquered/.test(t) ? glanz * 0.4 : glanz, metall }
}

const ZEITWORT = [[/\bnight|midnight|moonlight/, 'nacht'], [/dusk|twilight|blue hour/, 'daemmerung'], [/golden hour|sunset|evening/, 'abend'], [/overcast|cloudy|grey sky|gray sky|foggy|drizzl/, 'bedeckt'], [/sunrise|dawn|morning/, 'morgen'], [/noon|midday/, 'mittag'], [/afternoon|sunny|sunlight/, 'nachmittag']]
const INNEN = /\b(kitchen|office|workshop|living room|bedroom|interior|corridor|hallway|studio|bar|restaurant|warehouse|classroom|lab|apartment)\b/
const NATUR = /\b(forest|woods?land|meadow|fields?|farmland|desert|beach|coast|sea|ocean|mountains?|lake|countryside|canyon|savanna|dunes?|motorway|highway|freeway|country road)\b/
const BODEN = ['kopfstein', 'asphalt', 'platten', 'beton', 'gras', 'kies', 'sand', 'erde', 'dielen', 'fliesen', 'marmor']
/** Time of day, sky, ground and wetness of the shot from licht, stil and ort. */
export function umgebung(szene) {
  const unten = (szene.details?.boden ?? []).join(' '), text = [szene.ort, szene.stil, ...(szene.ablauf ?? []).map((a) => a.text), unten].filter(Boolean).join('. ').toLowerCase()
  const zeit = szene.licht?.zeit ?? ZEITWORT.find(([m]) => m.test(text))?.[1] ?? 'bedeckt', innen = INNEN.test((szene.ort ?? '').toLowerCase()), natur = NATUR.test(text)
  const himmel = innen ? 'innen' : natur && ['mittag', 'nachmittag', 'bedeckt'].includes(zeit) ? 'natur' : natur && zeit === 'nacht' ? 'nachtland' : zeit
  const nass = !/\b(rain|wet|puddle|damp|soaked|downpour)/.test(text) ? 0 : /puddle|downpour|heavy rain|after rain/.test(text) ? 1 : 0.7
  const genannt = [szene.ort ?? '', unten].map(deute).find((b) => BODEN.includes(b.stoff)), alles = text.match(/cobble|asphalt|paving|gravel|grass|sand\b|parquet|tile/)?.[0]
  const boden = genannt ?? deute(alles ?? (innen ? 'parquet' : /\b(motorway|highway|freeway|road)\b/.test(text) ? 'asphalt' : natur ? 'grass' : /street|alley|square|town|city|market/.test(text) ? 'paving' : 'asphalt'))
  const licht = { richtung: STANDARD, hoehe: 40, farbe: '#ffffff', staerke: 1, weich: 0.1, ...(szene.licht ?? ZEITEN[zeit]) }
  return { zeit, himmel, innen, natur, nass, boden, licht, setz: innen || zeit === 'nacht' || zeit === 'daemmerung' ? setzfarben(text, innen) : null, dunst: /fog|mist|haze|steam/.test(text) ? 0.02 : nass ? 0.006 : 0.0025 }
}
/** Sun in relation to the sky, brightness of the whole image, sky against placed light. */
const MISCHUNG = { morgen: [2.6, 1, 1], mittag: [5, 1.1, 1], nachmittag: [4, 1.05, 1], abend: [3, 0.95, 1], daemmerung: [0, 0.65, 0.6], nacht: [0.03, 0.5, 0.12], bedeckt: [0, 1, 1] }
/** Colors of the placed light, key and rim, from the words about the light. */
const setzfarben = (text, innen) => /neon/.test(text) ? ['#ff5a9e', '#46c4ff'] : /sodium|street ?light|street ?lamp/.test(text) ? ['#ffa050', '#86a8ff'] : /candle|fire|torch/.test(text) ? ['#ff8a3c', '#ffb070'] : innen ? ['#ffe2bd', '#dfe9ff'] : ['#ffc58a', '#8fb0ff']

// ---------- Stock ----------

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
async function bildpunkte(b64) {
  const b = await createImageBitmap(new Blob([bytes(b64)], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' }), g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })
  g.drawImage(b, 0, 0); return { data: new Uint8Array(g.getImageData(0, 0, b.width, b.height).data.buffer), width: b.width, height: b.height }
}
let V = null // textures, once per page. The material tables apply to every sky and stay
/** stoffe: { kopf, farbe, flaeche }, himmel: { kopf, name, licht, bild }, images and bytes as base64. */
export async function ladeVorrat({ stoffe, himmel }) {
  const tafel = async (b64, colorSpace) => {
    const { data, width, height } = await bildpunkte(b64)
    return Object.assign(new THREE.DataArrayTexture(data, width, width, height / width), { format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace, needsUpdate: true })
  }
  const liste = stoffe.kopf.stoffe, [bb, bh] = himmel.kopf.groesse, roh = bytes(himmel.licht), hell = new Float32Array(bb * bh * 4), wert = new Float32Array(bb * bh)
  for (let i = 0; i < wert.length; i++) {
    const f = roh[4 * i + 3] ? 2 ** (roh[4 * i + 3] - 128) / 255 : 0
    for (let c = 0; c < 3; c++) hell[4 * i + c] = roh[4 * i + c] * f
    hell[4 * i + 3] = 1; wert[i] = 0.2126 * hell[4 * i] + 0.7152 * hell[4 * i + 1] + 0.0722 * hell[4 * i + 2] + 1e-6
  }
  const licht = Object.assign(new THREE.DataTexture(hell, bb, bh, THREE.RGBAFormat, THREE.FloatType), { mapping: THREE.EquirectangularReflectionMapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, colorSpace: THREE.LinearSRGBColorSpace, flipY: true, needsUpdate: true })
  const p = await bildpunkte(himmel.bild), bild = Object.assign(new THREE.DataTexture(p.data, p.width, p.height), { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace, needsUpdate: true })
  const farbe = V?.farbe ?? await tafel(stoffe.farbe, THREE.SRGBColorSpace), flaeche = V?.flaeche ?? await tafel(stoffe.flaeche, THREE.NoColorSpace); V?.licht.dispose(); V?.bild.dispose()
  V = { namen: liste.map((s) => s.name), mittel: liste.map((s) => new THREE.Vector3(...s.mittel)), meter: liste.map((s) => s.meter), farbe, flaeche, licht, bild, bb, bh, hell, wert, oben: himmel.kopf.oben, blick: himmel.kopf.himmel.find((h) => h.name === himmel.name).blick, sonne: himmel.kopf.himmel.find((h) => h.name === himmel.name).sonne }
}

// ---------- Materials ----------

const gemeinsam = { farbtafel: { value: null }, flaechentafel: { value: null }, mittel: { value: [] }, meter: { value: [] }, nass: { value: 0 }, spiegel: { value: null }, spiegelLage: { value: new THREE.Matrix4() }, wurf: { value: new THREE.Vector2() }, spiegelt: { value: 0 }, nummer: { value: 0 } }
const VARYING = 'varying vec3 vLok, vLokN, vWelt, vWeltN, vTon; varying vec4 vStoff; varying mat3 vDreh;'
const RAUSCHEN = `
float wuerfel(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rausch(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wuerfel(i), wuerfel(i + vec2(1, 0)), f.x), mix(wuerfel(i + vec2(0, 1)), wuerfel(i + vec2(1, 1)), f.x), f.y); }
float flecken(vec2 p) { return 0.5 * rausch(p) + 0.3 * rausch(p * 2.1 + 7.0) + 0.2 * rausch(p * 4.3 + 19.0); }`
/** Do not count the sky twice: most sky light comes as shadow light per sub-exposure, here only what bounces back from everywhere remains. */
function himmelTeilen(s) {
  const alt = 'return PI * envMapColor.rgb * envMapIntensity;', c = THREE.ShaderChunk.envmap_physical_pars_fragment
  if (!c.includes(alt)) throw new Error('raw colour: Three.js has changed')
  s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', () => c.replace(alt, 'return PI * envMapColor.rgb * envMapIntensity * 0.18;'))
}

/** One shader for everything without its own texture: material from the table applied from three sides, age, wetness, reflection on the ground. teile: material and color per vertex. */
function stoffMaterial({ ton, ebene, rau, metall, teile = false, seite = THREE.FrontSide, ferne = false }) {
  const m = new THREE.MeshStandardMaterial({ side: seite, transparent: !!ferne }), eigen = { ton: { value: new THREE.Vector3(...(ton ?? [0.5, 0.5, 0.5])) }, stoff: { value: new THREE.Vector4(ebene ?? -1, 1, rau ?? 0.7, metall ?? 0) } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, gemeinsam, eigen); himmelTeilen(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', () => '#include <common>\n' + VARYING + (teile ? 'attribute vec4 aStoff; attribute vec3 aTon;' : 'uniform vec4 stoff; uniform vec3 ton;'))
      .replace('#include <project_vertex>', () => `#include <project_vertex>
#ifdef USE_BATCHING
mat4 lage = modelMatrix * batchingMatrix;
#else
mat4 lage = modelMatrix;
#endif
vec3 mass = vec3(length(lage[0].xyz), length(lage[1].xyz), length(lage[2].xyz));
vLok = position * mass; vLokN = normal; vWelt = (lage * vec4(transformed, 1.0)).xyz; vWeltN = mat3(lage) * (normal / (mass * mass)); vDreh = mat3(viewMatrix) * mat3(lage[0].xyz / mass.x, lage[1].xyz / mass.y, lage[2].xyz / mass.z);
${teile ? 'vStoff = aStoff; vTon = aTon;' : 'vStoff = stoff; vTon = ton;'}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', () => `#include <common>
precision highp sampler2DArray;
${VARYING}
uniform sampler2DArray farbtafel, flaechentafel; uniform vec3 mittel[${V.namen.length}]; uniform float meter[${V.namen.length}]; uniform float nass, spiegelt; uniform sampler2D spiegel; uniform mat4 spiegelLage; uniform vec2 wurf;
${RAUSCHEN}`)
      .replace('#include <map_fragment>', () => `
float rRau = vStoff.z; vec3 rN = vec3(0.0), wN = normalize(vWeltN); diffuseColor.rgb = vTon;
if (vStoff.x > -0.5) {
  int e = int(vStoff.x + 0.5); vec3 q = vLok / (meter[e] * vStoff.y), g = pow(abs(normalize(vLokN)), vec3(8.0)); g /= g.x + g.y + g.z;
  float w = 2.0 * smoothstep(0.003, 0.009, length(fwidth(vWelt))); // a video model turns patterns below about ten pixels into stripes: softer in the distance
  vec3 f = g.x * texture(farbtafel, vec3(q.zy, e), w).rgb + g.y * texture(farbtafel, vec3(q.xz, e), w).rgb + g.z * texture(farbtafel, vec3(q.xy, e), w).rgb;
  vec3 a = texture(flaechentafel, vec3(q.zy, e), w).xyz, b = texture(flaechentafel, vec3(q.xz, e), w).xyz, c = texture(flaechentafel, vec3(q.xy, e), w).xyz;
  rN = g.x * vec3(0.0, a.y * 2.0 - 1.0, a.x * 2.0 - 1.0) + g.y * vec3(b.x * 2.0 - 1.0, 0.0, b.y * 2.0 - 1.0) + g.z * vec3(c.x * 2.0 - 1.0, c.y * 2.0 - 1.0, 0.0);
  vec3 r = (f + 0.04) / (mittel[e] + 0.04); float h = dot(f + 0.02, vec3(0.2126, 0.7152, 0.0722)) / dot(mittel[e] + 0.02, vec3(0.2126, 0.7152, 0.0722)); // base: dark wood has hardly any blue, its ratio would only be noise
  diffuseColor.rgb = vTon * clamp(mix(vec3(h), r, 0.7), 0.0, 3.0); rRau = clamp((g.x * a.z + g.y * b.z + g.z * c.z) * vStoff.z * 1.3, 0.05, 1.0);
}
diffuseColor.rgb *= 0.82 + 0.36 * flecken(vWelt.xz * 0.7 + vWelt.y * 0.9); // age: large stains, darker at the bottom from splashing water
diffuseColor.rgb *= mix(0.72, 1.0, max(smoothstep(0.0, 0.55, vWelt.y + 0.25 * rausch(vWelt.xz * 3.0)), smoothstep(0.7, 0.95, wN.y)));
float eben = smoothstep(0.75, 0.95, wN.y) * smoothstep(0.16, 0.08, abs(vWelt.y)), lache = 0.0, feucht = nass * eben;
if (vStoff.x < -1.5) lache = feucht = 1.0; // puddle from buehne.js
else if (feucht > 0.0) { lache = smoothstep(0.62, 0.68, flecken(vWelt.xz * 0.45) + 0.06 * (nass - 1.0) - 0.05 * length(rN.xz)) * nass; diffuseColor.rgb *= mix(1.0, 0.55, feucht); } // water stands in hollows, between them the paving only has a dull shine`)
      .replace('#include <roughnessmap_fragment>', () => 'float roughnessFactor = feucht > 0.0 ? 0.95 : max(mix(rRau, rRau * 0.55, nass * 0.6), min(rRau, 0.7)); // wet cloth and plaster get darker, not shiny')
      .replace('#include <metalnessmap_fragment>', () => 'float metalnessFactor = vStoff.w;')
      .replace('#include <normal_fragment_maps>', () => 'normal = normalize(normal + vDreh * rN * (1.0 - lache) * 0.9 * faceDirection);')
      .replace('#include <opaque_fragment>', () => `
if (feucht > 0.0 && spiegelt > 0.5) { // water reflects strongly at a flat angle, hardly from above
  vec3 hin = normalize(vWelt - cameraPosition), kippe = rN * (1.0 - lache) * 1.2 + vec3(wN.x, 0.0, wN.z) * lache * 1.5 + (vec3(rausch(vWelt.xz * 9.0), 0.0, rausch(vWelt.zx * 9.0 + 5.0)) - 0.5) * 0.02;
  vec4 u = spiegelLage * vec4(vWelt.x, 0.0, vWelt.z, 1.0); vec2 rauh = mix(vec2(0.02, 0.09), vec2(0.0015, 0.006), lache);
  vec3 bild = textureLod(spiegel, clamp(u.xy / u.w + kippe.xz * vec2(0.05, 0.12) + wurf * rauh, 0.001, 0.999), 3.5 * (1.0 - lache)).rgb;
  outgoingLight = mix(outgoingLight, bild, clamp((0.02 + 0.98 * pow(1.0 - clamp(-hin.y, 0.0, 1.0), 5.0)) * mix(0.45, 1.15, lache), 0.0, 1.0) * feucht);
}
${ferne ? `diffuseColor.a = 1.0 - smoothstep(${ferne.map((x) => x.toFixed(1))}, distance(vWelt.xz, cameraPosition.xz)); // the ground fades into the ground of the sky image` : ''}
#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'roh' + teile + ferne
  if (!ferne) m.userData = { ton: eigen.ton.value, sorte: 'tafel', tafel: teile ? null : [eigen.ton.value.toArray(), eigen.stoff.value.toArray()] }
  return m
}
/** Models with their own material stay as they are, except for the split sky light. */
function eigenesMaterial(roh, haut) {
  const satt = roh.userData.genau ? 1 : 0.66 // freely written things keep the color their author set
  const m = roh.isMeshStandardMaterial ? roh.clone() : new THREE.MeshStandardMaterial({ color: roh.color, map: roh.map ?? null, transparent: roh.transparent, opacity: roh.opacity, alphaTest: roh.alphaTest, side: roh.side, roughness: 0.75 })
  if (m.transmission) Object.assign(m, { transmission: 0, transparent: true, opacity: 0.35 }) // real translucency costs a pass of its own
  m.shadowSide = THREE.BackSide; m.onBeforeCompile = (s) => { himmelTeilen(s)
    // hair as cutout: the pattern sticks to the image of the mesh instead of the world, otherwise it trickles with every step, and every sub-exposure takes the next level
    if (m.alphaHash && m.map) { s.uniforms.nummer = gemeinsam.nummer; s.fragmentShader = s.fragmentShader.replace('#include <common>', () => '#include <common>\nuniform float nummer;').replace('#include <alphahash_fragment>', () => 'if (diffuseColor.a < fract(getAlphaHashThreshold(vec3(vMapUv, 0.0)) + 0.618034 * nummer)) discard;') }
    if (haut) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', () => '#ifdef USE_COLOR_ALPHA\noutgoingLight *= vColor.a;\n#endif\n#include <opaque_fragment>') // lid edge, mouth slit, nostrils: koerper.js, hoehlen()
    const { bart } = roh.userData
    if (bart) { // beard per pixel: hairs instead of color per vertex, individual at the edge
      s.uniforms.bartfarbe = { value: new THREE.Vector3(...bart) }; s.vertexShader = s.vertexShader.replace('#include <common>', () => '#include <common>\nattribute float bart; varying float vBart;').replace('#include <begin_vertex>', () => '#include <begin_vertex>\nvBart = bart;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', () => '#include <common>\nvarying float vBart; uniform vec3 bartfarbe;' + RAUSCHEN).replace('#include <color_fragment>', () => '#include <color_fragment>\n{ float n = 0.55 * rausch(vMapUv * vec2(1900.0, 700.0)) + 0.45 * rausch(vMapUv * vec2(1000.0, 420.0) + 9.0); diffuseColor.rgb *= mix(vec3(1.0), bartfarbe, (0.95 - 0.4 * n) * smoothstep(n * 0.7, n * 0.7 + 0.5, vBart)); }')
    }
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', () => '#include <color_fragment>\n{ float h = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = max(vec3(0.0), mix(vec3(h), diffuseColor.rgb, ' + (haut ? '1.1' : satt.toFixed(2)) + ')) * ' + (haut ? 'vec3(0.98, 0.88, 0.8)' : (1 - 0.3 * gemeinsam.nass.value).toFixed(2)) + '; }').replace('#include <roughnessmap_fragment>', () => '#include <roughnessmap_fragment>\n' + (haut ? '' : 'roughnessFactor = max(roughnessFactor * ' + (1 - 0.5 * gemeinsam.nass.value).toFixed(2) + ', min(roughnessFactor, 0.7));')) }; m.customProgramCacheKey = () => 'eigen' + haut + satt + !!roh.userData.bart + gemeinsam.nass.value
  const bilder = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'emissiveMap', 'bumpMap'].map((k) => m[k] ? k + m[k].source.uuid + m[k].channel + m[k].repeat.toArray() + m[k].offset.toArray() + m[k].rotation : ''), c = m.color.toArray(), grau = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], strahlt = m.emissive.getHex() && m.emissiveIntensity
  m.userData = m.transparent || m.isMeshPhysicalMaterial || m.vertexColors || haut ? {} : bilder.some(Boolean) || strahlt || m.alphaTest || m.alphaHash || m.envMapIntensity !== 1
    ? { sorte: ['bild', ...bilder, ...c, satt, m.roughness, m.metalness, m.alphaTest, m.alphaHash, m.envMapIntensity, m.emissive.getHex(), m.emissiveIntensity, m.flatShading, m.normalScale.x].join() }
    : { sorte: 'tafel', tafel: [c.map((x) => (grau + satt * (x - grau)) * (1 - 0.3 * gemeinsam.nass.value)), [-1, 1, m.roughness, m.metalness]] }
  return m
}

const HAUT = [[0.52, 0.31, 0.22], [0.43, 0.24, 0.16], [0.6, 0.38, 0.28], [0.2, 0.105, 0.065], [0.31, 0.17, 0.105]]
const ebeneVon = (name) => V.namen.indexOf(name)
function ausDeutung({ stoff, farbe, glanz, metall }, ersatz, mehr) {
  const e = ebeneVon(stoff)
  return { ton: farbe ?? ersatz ?? (e >= 0 ? V.mittel[e].toArray() : [0.4, 0.4, 0.4]), ebene: e, rau: stoff === 'glas' ? 0.06 : 0.75 * glanz + (e >= 0 ? 0.2 : 0), metall, ...mehr }
}
/** Material per mesh of an object: its own if the model brings one, otherwise the color of the building kit and over it the color word from the tag for the largest surface. */
function kleide(d) {
  const o = d.o, t = deute(o.tags.filter((g) => g.art === 'look').map((g) => g.text).join(' ')), person = o.form.startsWith('person.') || d.skelett, flaechen = new Map(), saat = [...d.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7), glas = new Set(d.glas)
  const urbild = (m) => [m.userData.echt ?? m.material].flat()[0], farbeVon = (m) => urbild(m).color?.getHex() ?? 0x888888
  for (const m of d.meshes) { m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere(); const f = farbeVon(m); flaechen.set(f, (flaechen.get(f) ?? 0) + m.geometry.boundingSphere.radius ** 2) }
  const haupt = [...flaechen].sort((a, b) => b[1] - a[1])[0]?.[0]
  const treibt = o.schwarm?.art === 'treiben' && t.stoff === 'gras' // foliage in the wind is dry, with paper in between
  return d.meshes.map((m, i) => {
    if (treibt) return stoffMaterial({ ton: [[0.24, 0.13, 0.05], [0.33, 0.21, 0.07], [0.6, 0.58, 0.52]][i % 3], rau: 0.9, seite: THREE.DoubleSide })
    if (m.userData.stoff?.userData?.aus) { const s = m.userData.stoff, x = ausDeutung(deute(s.userData.aus)), y = stoffMaterial({ ...x, ton: s.color.toArray(), rau: s.roughness, metall: s.metalness, seite: s.side }), glueht = s.emissive.getHex() && s.emissiveIntensity
      if (glueht) { y.emissive.copy(s.emissive); y.emissiveIntensity = s.emissiveIntensity; delete y.userData.sorte }
      if (s.transparent) { y.transparent = true; y.opacity = s.opacity; delete y.userData.sorte } return y } // the engine's pattern in the set color
    if (m.userData.stoff) return Array.isArray(m.userData.stoff) ? m.userData.stoff.map((x) => eigenesMaterial(x, false)) : eigenesMaterial(m.userData.stoff, ['haut', 'auge', 'zahn'].includes(m.userData.art))
    if (m.userData.formen) return kulisse(m, d)
    const echt = urbild(m), f = farbeVon(m), l = new THREE.Color(f).toArray(), gross = f === haupt
    if (glas.has(m)) return new THREE.MeshStandardMaterial({ color: 0x0c1012, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.32, envMapIntensity: 1.6, side: THREE.DoubleSide })
    if (echt.isMeshBasicMaterial) return new THREE.MeshBasicMaterial({ color: new THREE.Color(f).multiplyScalar(6), transparent: echt.transparent, opacity: echt.opacity, side: THREE.DoubleSide })
    if (person && m.userData.haut) return stoffMaterial({ ton: HAUT[saat % HAUT.length], rau: 0.55 })
    if (person) return stoffMaterial(ausDeutung({ ...deute('cloth'), farbe: t.farbwort ? t.farbe : daempfe(o.farbe ? linear(o.farbe) : l) }))
    // The building kit is grey in grey: the color from the text applies to the whole thing, its brightness levels stay. Black and colored parts stay as they are
    const hell = (x) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2], bunt = Math.max(...l) - Math.min(...l) > 0.25 * Math.max(...l), grund = o.farbe && !t.farbwort ? daempfe(linear(o.farbe)) : t.farbe ?? (ebeneVon(t.stoff) >= 0 ? V.mittel[ebeneVon(t.stoff)].toArray() : null)
    const eigen = !grund ? daempfe(l) : gross ? grund : hell(l) < 0.04 || bunt ? daempfe(l) : mal(grund, Math.min(1.3, Math.max(0.5, hell(l) / Math.max(0.05, hell(new THREE.Color(haupt).toArray())))))
    return stoffMaterial(ausDeutung({ ...t, stoff: !gross && t.stoff === 'glas' ? 'glatt' : t.stoff, farbe: eigen }, null, { seite: THREE.DoubleSide }))
  })
}
/** Set pieces are one mesh of many parts: material and color are stored per vertex. */
function kulisse(m, d) {
  const n = m.geometry.attributes.position.count, stoff = new Float32Array(4 * n), ton = new Float32Array(3 * n), look = deute((d.o.look ?? '') + ' ' + d.o.tags.map((g) => g.text).join(' ')), je = new Map(), wurf = (i) => Math.abs(Math.sin(i * 12.9898 + d.id.length * 78.233) * 43758.5453) % 1
  for (const [, , teil, f] of m.userData.formen) { const x = je.get(teil) ?? { name: [d.teile?.[teil]?.en].flat(2)[0] ?? 'wall', groesste: 0 }; x.groesste = Math.max(x.groesste, f[4] * f[5]); je.set(teil, x) }
  if (look.stoff === 'glatt') Object.assign(look, deute('plaster'))
  if (look.stoff === 'putz' && !look.farbwort) look.farbe = PUTZ[[...d.id].reduce((s, c) => (s * 33 + c.charCodeAt(0)) >>> 0, 5) % PUTZ.length]
  for (const [ab, zahl, teil, f] of m.userData.formen) {
    const [, , , , w, h] = f
    const { name, groesste } = je.get(teil), t = deute(name), wand = /wall|front|corner|facade/.test(name) || (w > 2.5 && h > 2), scheibe = t.stoff === 'glas' && w * h > 0.75 * groesste, k = 0.75 + 0.5 * wurf(teil)
    const anbau = !wand && ANBAU.find(([x]) => x.test(name)), pflanze = f[0] === 'o' || /plant|flower|ivy/.test(name)
    if (anbau || pflanze) { const [, s, farben, glanz = 1, metall = 0] = anbau || [], x = pflanze ? { ...deute('plant') } : { stoff: s, farbe: daempfe(linear(farben[Math.floor(wurf(teil + 3) * farben.length)])), glanz, metall }, y = ausDeutung(x); for (let i = ab; i < ab + zahl; i++) { stoff.set([y.ebene, 1, y.rau, y.metall], 4 * i); ton.set(mal(y.ton, k), 3 * i) } continue }
    const q = ausDeutung(wand ? look : t.stoff === 'glas' && !scheibe ? { ...deute('wood'), farbe: [0.35, 0.33, 0.28] } : t), farbe = wand || scheibe ? q.ton : mal(q.ton, k)
    for (let i = ab; i < ab + zahl; i++) { stoff.set([q.ebene, 1, q.rau, q.metall], 4 * i); ton.set(farbe, 3 * i) }
  }
  m.geometry.setAttribute('aStoff', new THREE.BufferAttribute(stoff, 4)); m.geometry.setAttribute('aTon', new THREE.BufferAttribute(ton, 3))
  return stoffMaterial({ teile: true, seite: THREE.DoubleSide })
}

/** Rigid meshes of the same material as one BatchedMesh: one draw call instead of hundreds, visibility test per thing stays. Only here: clay, depth and masks still draw each mesh individually. */
function buendle(B, stoffe, gruppe) {
  const sorten = new Map(), aus = []
  for (const d of B.dinge) for (const m of d.meshes) {
    const x = stoffe.get(m); if (!x?.userData?.sorte || m.userData.stoff?.userData?.bunt || m.userData.verformt || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry.attributes.normal || m.matrixWorld.determinant() <= 0) continue
    const k = [x.userData.sorte, x.side, x.shadowSide, m.castShadow, m.receiveShadow].join(); if (!sorten.has(k)) sorten.set(k, []); sorten.get(k).push([m, x])
  }
  for (const liste of sorten.values()) if (liste.length > 1) {
    const [[erstes, stoff]] = liste, tafel = stoff.userData.sorte === 'tafel', formen = new Map()
    const wahl = liste.map(([m, x]) => {
      const k = m.geometry.uuid + JSON.stringify(x.userData.tafel ?? ''), a = m.geometry.attributes, n = a.position.count
      if (!formen.has(k)) {
        const g = new THREE.BufferGeometry(), setze = (name, zahl, wert) => { const f = new Float32Array(zahl * n); for (let i = 0; i < n; i++) for (let c = 0; c < zahl; c++) f[zahl * i + c] = wert(i, c); g.setAttribute(name, new THREE.BufferAttribute(f, zahl)) }, aus = (q) => (i, c) => q.getComponent(i, c), t = x.userData.tafel
        setze('position', 3, aus(a.position)); setze('normal', 3, aus(a.normal))
        if (tafel) { setze('aTon', 3, t ? (i, c) => t[0][c] : aus(a.aTon)); setze('aStoff', 4, t ? (i, c) => t[1][c] : aus(a.aStoff)) } else { setze('uv', 2, a.uv ? aus(a.uv) : () => 0); if (a.uv1) setze('uv1', 2, aus(a.uv1)) }
        g.setIndex(new THREE.BufferAttribute(m.geometry.index ? Uint32Array.from(m.geometry.index.array) : Uint32Array.from({ length: n }, (_, i) => i), 1)); formen.set(k, g)
      }
      return k
    })
    const summe = (f) => [...formen.values()].reduce((s, g) => s + f(g), 0), art = tafel ? Object.assign(stoffMaterial({ teile: true, seite: stoff.side }), { shadowSide: stoff.shadowSide }) : stoff
    const netz = new THREE.BatchedMesh(liste.length, summe((g) => g.attributes.position.count), summe((g) => g.index.count), art), nummern = new Map([...formen].map(([k, g]) => [k, netz.addGeometry(g)]))
    Object.assign(netz, { castShadow: erstes.castShadow, receiveShadow: erstes.receiveShadow, frustumCulled: false }); gruppe.add(netz)
    liste.forEach(([m], i) => { const id = netz.addInstance(nummern.get(wahl[i])); netz.setMatrixAt(id, m.matrixWorld); aus.push({ m, netz, id }) })
  }
  return aus
}
const zuSehen = (m) => { for (let x = m; x; x = x.parent) if (!x.visible) return false; return true }

// ---------- Setup ----------

const wuerfel = (i) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1
const halton = (i, b) => { let f = 1, r = 0; for (let n = i + 1; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b) } return r }
/** Rotates the sky image (not its light) so that behind the scene is the side that himmel.json names for it: [city, nature] as a fraction of the circumference. */
const hinten = (gier, dreh, u) => V.blick[u.natur ? 1 : 0] - 2 * ((Math.atan2(-Math.cos(gier), -Math.sin(gier)) - dreh) / (2 * Math.PI)) - 0.5
const VOLLBILD = 'varying vec2 u;\nvoid main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** Placed light as on a film set: key diagonally from the front, rim from behind, again and again along the path. So lights pass by when the figure moves. */
function setzeLicht(B, stelle, farben, innen, held) {
  const aus = [], hoch = innen ? 2.3 : 3.6; let letzter = null, seite = 1
  for (let i = 0; i <= 16; i++) {
    stelle(B.szene.dauer * i / 16, true); B.scene.updateMatrixWorld(); B.kamera.updateMatrixWorld(); const k = B.kamera, f = new THREE.Vector3(-Math.sin(k.rotation.y), 0, -Math.cos(k.rotation.y)), r = new THREE.Vector3(-f.z, 0, f.x), p = k.position.clone().addScaledVector(f, schaerfe(B, held)).setY(0)
    if (letzter && letzter.distanceTo(p) < 7) continue
    aus.push({ ort: p.clone().addScaledVector(f, -2.2).addScaledVector(r, 2.6 * seite).setY(hoch), farbe: linear(farben[0]), stark: 42 }, { ort: p.clone().addScaledVector(f, 3).addScaledVector(r, -2.4 * seite).setY(hoch + 0.4), farbe: linear(farben[1]), stark: 34, kante: true })
    letzter = p; seite = -seite
  }
  return aus
}

/** Between which distances the ground blends into that of the sky image. Between houses only behind the last house and everything that drives: there the sky image also contains water. */
export function auslauf(B, stelle, { natur } = {}) {
  if (natur || !B.dinge.some((d) => d.umriss)) return [14, 36]
  let weit = 60; const v = new THREE.Vector3(), miss = (p) => { weit = Math.max(weit, Math.hypot(p.x - B.kamera.position.x, p.z - B.kamera.position.z) + 6) }
  for (const u of [0, 0.5, 1]) { stelle(B.szene.dauer * u, true); for (const d of B.dinge) if (d.umriss) { const { min, max } = d.umriss; for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) miss(v.set(x, 0, z)) } else if (d.verfolgt) miss(d.wurzel.position) }
  return [Math.min(weit, 200), Math.min(weit, 200) + 40]
}

function bau(B, stelle) {
  const u = umgebung(B.szene), held = hauptfigur(B, stelle), ferne = !u.innen && auslauf(B, stelle, u), { renderer, w, h } = B, sz = MISCHUNG[u.zeit], gruppe = new THREE.Group(), { bb, bh, wert, hell } = V
  renderer.extensions.get('EXT_float_blend')
  renderer.debug.onShaderError = (gl, p, v, f) => { throw new Error('raw colour: shader ' + (gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p)).slice(0, 400)) } // otherwise a wrong image is silently produced
  gemeinsam.farbtafel.value = V.farbe; gemeinsam.flaechentafel.value = V.flaeche; gemeinsam.mittel.value = V.mittel; gemeinsam.meter.value = V.meter; gemeinsam.nass.value = u.nass
  // The sky is rotated so that its brightest spot is in the direction of the sun
  const zur = new THREE.Vector3(...zurSonne(u.licht)), dreh = Math.atan2(zur.z, zur.x) - (V.sonne[0] - 0.5) * 2 * Math.PI
  const pmrem = new THREE.PMREMGenerator(renderer), umfeld = pmrem.fromEquirectangular(V.licht).texture; pmrem.dispose()
  // sky points drawn by brightness: every sub-exposure gets a light from one of them. Without sun more comes from one side, otherwise faces have no shape
  stelle(B.szene.dauer / 2); const gier = B.kamera.rotation.y, quer = [Math.cos(gier), -Math.sin(gier)], einseitig = sz[0] ? 0 : 0.75
  const summe = new Float64Array(bb * (bh / 2)); let s = 0, frei = 0
  for (let j = 0; j < bh / 2; j++) for (let i = 0; i < bb; i++) { const o = (0.5 - (j + 0.5) / bh) * Math.PI, v = ((i + 0.5) / bb - 0.5) * 2 * Math.PI + dreh, w = wert[j * bb + i] * Math.cos(o); frei += w; s += w * (1 + einseitig * Math.cos(o) * (Math.cos(v) * quer[0] + Math.sin(v) * quer[1])); summe[j * bb + i] = s }
  const lichtfarbe = [0, 0, 0]; for (let j = 0; j < bh / 2; j++) for (let i = 0; i < bb; i++) for (let c = 0; c < 3; c++) lichtfarbe[c] += hell[4 * (j * bb + i) + c] * Math.sin((0.5 - (j + 0.5) / bh) * Math.PI) * Math.cos((0.5 - (j + 0.5) / bh) * Math.PI)
  const himmelslicht = frei * (2 * Math.PI / bb) * (Math.PI / bh), ziehe = (x) => {
    let a = 0, z = summe.length - 1; while (a < z) { const m = (a + z) >> 1; if (summe[m] < x * s) a = m + 1; else z = m }
    const i = a % bb, j = Math.floor(a / bb), v = ((i + 0.5) / bb - 0.5) * 2 * Math.PI + dreh, o = (0.5 - (j + 0.5) / bh) * Math.PI
    return { ort: new THREE.Vector3(Math.cos(o) * Math.cos(v), Math.max(0.06, Math.sin(o)), Math.cos(o) * Math.sin(v)).normalize(), farbe: [0, 1, 2].map((c) => 0.6 + 0.4 * hell[4 * a + c] / wert[a]) }
  }
  const sonneFarbe = linear(u.licht.farbe), sonneStark = sz[0] * himmelslicht * (1 - 0.95 * u.licht.weich) * u.licht.staerke
  const strahl = (punkte) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = true; l.shadow.mapSize.set(punkte, punkte); Object.assign(l.shadow.camera, { near: 0.5, far: 160 }); gruppe.add(l, l.target); return l }
  const sonne = strahl(2048), himmel = strahl(2048)
  const dunkel = u.himmel === 'nachtland' ? 0.08 : 1 // over land the night sky is hardly brighter than the ground
  const kugel = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { licht: { value: V.licht }, bild: { value: V.bild }, dreh: { value: dreh }, blick: { value: hinten(gier, dreh, u) }, oben: { value: V.oben }, hell: { value: Math.sqrt(sz[2]) * dunkel }, decke: { value: 1e4 } },
    vertexShader: 'varying vec3 r;\nvoid main() { r = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D licht, bild; uniform float dreh, blick, oben, hell, decke; varying vec3 r;
void main() { // brightness from the light image, detail from the sharp one
  vec3 d = normalize(r); float hoch = 0.98 - acos(clamp(d.y, -1.0, 1.0)) / 1.5707963, u = 2.0 * ((atan(d.z, d.x) - dreh) / 6.2831853) + 0.5 + blick;
  // half as large as photographed: otherwise the houses in the sky image stand like giants behind the set. Almost 2 degrees higher, so that the ground does not swallow parked cars. hoch: -1 bottom, 0 horizon, 1 top
  float v = 0.5 - 0.5 * sign(hoch) * (1.0 - (1.0 - abs(hoch)) * (1.0 - abs(hoch))); vec2 q = vec2(u, min(v / oben, 0.999));
  vec3 f = textureGrad(bild, q, vec2(0.0003, 0.0), vec2(0.0, 0.0005)).rgb, w = textureLod(bild, q, 3.0).rgb;
  vec3 l = texture2D(licht, vec2(u, 1.0 - v)).rgb; float y = dot(l, vec3(0.2126, 0.7152, 0.0722)); l *= pow(max(1.0, 0.4 / max(y, 0.01)), 0.35 * hell * hell); // lift the shadows like a reflector, otherwise the background goes black
  l *= hell * mix(vec3(1.0), clamp(f / max(w, vec3(0.02)), 0.0, 4.0), step(v, oben));
  y = dot(l, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(l * (y > decke ? (decke + (y - decke) * 0.22) / y : 1.0), 1.0); // graduated filter: the sky keeps its detail
}` }))
  kugel.frustumCulled = false; kugel.renderOrder = -1; gruppe.add(kugel); gruppe.visible = false; B.scene.add(gruppe)
  const horizont = [0, 0, 0]; let z = 0
  for (let j = Math.floor(bh * 0.44); j < bh * 0.5; j++) for (let i = 0; i < bb; i++) { for (let c = 0; c < 3; c++) horizont[c] += hell[4 * (j * bb + i) + c]; z++ }
  const rt = (b, l, type, mehr = {}) => new THREE.WebGLRenderTarget(b, l, { type, colorSpace: THREE.LinearSRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...mehr })
  const voll = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), leinwand = new THREE.Scene(); voll.frustumCulled = false; leinwand.add(voll)
  const legeDazu = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { weg: { value: null }, wegWeit: { value: null }, raster: { value: new THREE.Vector2(1, 1) }, hub: { value: 0 }, strecke: { value: 0 }, bild: { value: null }, tief: { value: null }, anteil: { value: 1 }, grenze: { value: 60 }, nahfern: { value: new THREE.Vector2() }, schaerfe: { value: 6 }, kreis: { value: new THREE.Vector2() }, dreh: { value: 0 } }, vertexShader: VOLLBILD, fragmentShader: `uniform sampler2D bild, tief, weg, wegWeit; uniform float anteil, grenze, schaerfe, dreh, hub, strecke; uniform vec2 nahfern, kreis, raster; varying vec2 u;
void main() { // each sub-exposure covers its part of the aperture and its part of the path: six points across the remaining circle and the path to the next one, otherwise bright edges draw dots and lines
  float d = texture2D(tief, u).x, z = nahfern.x * nahfern.y / (nahfern.y - d * (nahfern.y - nahfern.x)); vec2 r = kreis * abs(1.0 / z - 1.0 / schaerfe), v = vec2(0.0); vec3 s = vec3(0.0);
  if (strecke > 0.0) { vec2 m = texture2D(wegWeit, u * raster).xy, da = texture2D(weg, u - m * hub).xy; v = (dot(da, m) > 0.5 * dot(m, m) ? da : texture2D(weg, u).xy) * strecke; } // the path is valid for the middle of the exposure: what moves fast now lies off by the shift
  for (int i = 0; i < 6; i++) { float w = dreh + 1.2566 * float(i); s += min(texture2D(bild, u + (i < 5 ? r * vec2(cos(w), sin(w)) : vec2(0.0)) + v * ((mod(float(i) * 2.0, 6.0) + (i > 2 ? 1.5 : 0.5)) / 6.0 - 0.5)).rgb, vec3(grenze)); }
  gl_FragColor = vec4(s * anteil / 6.0, 1.0);
}` })
  const entwickle = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { bild: { value: null }, abgleich: { value: new THREE.Vector3(1, 1, 1) }, belichtung: { value: 1 } }, vertexShader: VOLLBILD, fragmentShader: `uniform sampler2D bild; uniform vec3 abgleich; varying vec2 u;
uniform float belichtung;
void main() { // film curve around middle grey 0.18: real footage reaches almost white and almost black (measured, python/echtheit.py), AgX stopped at 200 of 255
  vec3 c = texture2D(bild, u).rgb * abgleich * belichtung; float y = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(vec3(0.0), mix(vec3(y), c, mix(0.9, 0.5, smoothstep(0.6, 6.0, y))));
  c = pow(c, vec3(1.38)); c = c / (c + 4.556 * pow(0.18, 1.38)); gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0); }` })
  const stoffe = new Map([[B.boden, stoffMaterial(ausDeutung(u.boden, undefined, { ferne }))]])
  for (const d of B.dinge) kleide(d).forEach((x, i) => stoffe.set(d.meshes[i], x))
  for (const d of B.feste) { const x = stoffMaterial({ ton: deute(d.e.text).farbe ?? [0.35, 0.33, 0.3], rau: 1, seite: THREE.DoubleSide }); stoffe.set(d.netz, x); stoffe.set(d.nebel, x) }
  for (const { netz } of B.wetter?.lachen ?? []) stoffe.set(netz, stoffMaterial({ ton: [0.05, 0.05, 0.05], ebene: -2, rau: 0.1, seite: THREE.DoubleSide }))
  const buendel = buendle(B, stoffe, gruppe), fein = B.dinge.flatMap((d) => d.meshes.filter((m) => m.userData.verformt && m.castShadow && (m.userData.fein || ['auge', 'zahn'].includes(m.userData.art))))
  const gesetzt = u.setz ? setzeLicht(B, stelle, u.setz, u.innen, held) : [], wander = new THREE.SpotLight(0xffffff, 0, 0, 1.25, 0.6, 2)
  { wander.castShadow = true; wander.shadow.mapSize.set(1024, 1024); wander.shadow.bias = -0.002; wander.shadow.normalBias = 0.02; wander.shadow.camera.near = 0.15; gruppe.add(wander, wander.target) }
  const zurueck = new THREE.HemisphereLight(0x000000, new THREE.Color(...(u.boden.farbe ?? [0.2, 0.19, 0.17])), 0.45 * (himmelslicht * sz[2] * 0.6 + sonneStark * Math.max(0, zur.y) * 0.5)); gruppe.add(zurueck) // what the bright ground bounces back from below
  // By day the light moves with the main character, like fill and rim light on set: key from the sun side, rim diagonally from behind
  const sonnenseite = Math.sign(zur.x * quer[0] + zur.z * quer[1]) || 1, vor = [-Math.sin(gier), -Math.cos(gier)], neben = (r, f, y) => new THREE.Vector3(quer[0] * r * sonnenseite + vor[0] * f, y, quer[1] * r * sonnenseite + vor[1] * f)
  const begleiter = held && !u.setz ? [[neben(2.6, -1.9, 1.5), 0.55, 1.6], [neben(-1.5, 2.8, 2), 0.9, 0.6]].map(([ort, e, gross]) => ({ ort, gross, farbe: linear(u.licht.farbe).map((x) => 0.4 + 0.6 * x), stark: e * himmelslicht * ort.lengthSq() })) : []
  const heller = new THREE.DirectionalLight(0xffffff, 0); gruppe.add(heller, heller.target) // fill light next to the camera, stronger when backlit
  const gegen = sz[0] ? Math.max(0, -Math.sin(gier) * zur.x - Math.cos(gier) * zur.z) : 0
  // white balance only partly, measured on the light: the mood stays, the color cast does not
  const flaeche = 2 * Math.PI / bb * Math.PI / bh, gesamt = lichtfarbe.map((x, c) => x * flaeche + sonneFarbe[c] * sonneStark * Math.max(0.1, zur.y)), grau = 0.2126 * gesamt[0] + 0.7152 * gesamt[1] + 0.0722 * gesamt[2]
  entwickle.uniforms.abgleich.value.fromArray(gesamt.map((x) => (grau / x) ** (sz[0] ? 0.45 : 0.7)))
  const bunt = [...stoffe].flatMap(([m, x]) => [m.userData.stoff].flat().map((s, i) => [s, [x].flat()[i]])).filter(([s]) => s?.userData?.bunt) // what free things color in stelle(t): original and material here
  return { fuer: B, buendel, fein, bunt, held, begleiter, u, dreh, gruppe, sonne, himmel, kugel, wander, zur, ziehe, himmelslicht, umfeld, stoffe, teil: rt(w, h, THREE.HalfFloatType, { depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }), summe: rt(w, h, THREE.FloatType), aus: rt(w, h, THREE.UnsignedByteType, { colorSpace: THREE.NoColorSpace }), spiegel: rt(w >> 1, h >> 1, THREE.HalfFloatType, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }), voll, flach: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), leinwand, legeDazu, entwickle,
    gesetzt, heller, hellerStark: himmelslicht * (u.setz ? 0 : 0.1 + 0.3 * gegen), hellerRichtung: new THREE.Vector3(Math.sin(gier) + 0.6 * quer[0], 0.5, Math.cos(gier) + 0.6 * quer[1]).normalize(), anteilHimmel: sz[2],
    nebel: new THREE.FogExp2(new THREE.Color(...horizont.map((x) => Math.sqrt(sz[2]) * dunkel * x / z)), u.dunst), sonneStark, sonneFarbe, ziel: sz[1] }
}
/** Everything currently glowing: meshes with userData.leuchtet (as in optik.js). Not light effects: those come as their own pass after the video model, here they would count twice. */
function lampen(B) {
  const aus = [...(R?.gesetzt ?? [])].map((l) => ({ ...l, ort: l.ort.clone() })), stark = R && !R.u.setz ? 4 : 40
  for (const d of B.dinge) if (d.wurzel.visible) for (const m of d.meshes) {
    const was = m.userData.leuchtet; if (!was) continue
    m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere()
    for (const q of Array.isArray(was) ? was : [{ ort: m.geometry.boundingSphere.center.toArray(), farbe: typeof was === 'string' ? was : '#ffd9a0' }]) { const farbe = glut(m, q.farbe); if (farbe) aus.push({ ort: new THREE.Vector3(...q.ort).applyMatrix4(m.matrixWorld), farbe, stark }) }
  }
  return aus
}

/** Mirror world: camera mirrored at y = 0, everything below the ground clipped away (oblique near plane after Lengyel). */
const spiegelKamera = new THREE.PerspectiveCamera(), ebene = new THREE.Plane(), schnitt = new THREE.Vector4(), hilf = new THREE.Vector4()
function stelleSpiegel(k) {
  const o = k.position, dreh = new THREE.Matrix4().extractRotation(k.matrixWorld), vorn = new THREE.Vector3(0, 0, -1).applyMatrix4(dreh).add(o), s = spiegelKamera
  s.position.set(o.x, -o.y, o.z); s.up.set(0, 1, 0).applyMatrix4(dreh).reflect(new THREE.Vector3(0, 1, 0)); s.lookAt(vorn.x, -vorn.y, vorn.z)
  s.projectionMatrix.copy(k.projectionMatrix); s.projectionMatrixInverse.copy(k.projectionMatrixInverse); s.updateMatrixWorld(true)
  gemeinsam.spiegelLage.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(s.projectionMatrix).multiply(s.matrixWorldInverse)
  ebene.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.02, 0)).applyMatrix4(s.matrixWorldInverse)
  const p = s.projectionMatrix.elements; schnitt.set(ebene.normal.x, ebene.normal.y, ebene.normal.z, ebene.constant)
  hilf.set((Math.sign(schnitt.x) + p[8]) / p[0], (Math.sign(schnitt.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); schnitt.multiplyScalar(2 / schnitt.dot(hilf))
  p[2] = schnitt.x; p[6] = schnitt.y; p[10] = schnitt.z + 1; p[14] = schnitt.w
  return s
}

let R = null
const menschen = (B) => B.dinge.filter((d) => d.wurzel.visible && d.meshes.length && (d.o.form.startsWith('person.') || d.skelett)) // a crowd of which nobody is ever in frame has no meshes
const kopfOrt = (d, p = new THREE.Vector3()) => p.setFromMatrixPosition((d.leib?.kopfNetz ?? d.kopf?.netz ?? d.meshes[0]).matrixWorld) // not getWorldPosition: that recomputes the pose
/** The main character of the shot: close and centered in frame the longest. Focus, light and exposure follow it. */
function hauptfigur(B, stelle) {
  const punkte = new Map(), p = new THREE.Vector3() // poses only: skin, fabric and weather change nothing here
  for (let i = 0; i <= 8; i++) {
    stelle(B.szene.dauer * i / 8, true); B.scene.updateMatrixWorld(); B.kamera.updateMatrixWorld()
    for (const d of menschen(B)) { const tief = -kopfOrt(d, p).clone().applyMatrix4(B.kamera.matrixWorldInverse).z; p.project(B.kamera); if (tief > 0.3 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.5) punkte.set(d, (punkte.get(d) ?? 0) + (d.o.schwarm ? 0.3 : 1) * (1.4 - Math.abs(p.x)) / tief) }
  }
  return [...punkte].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
/** Distance of what matters: head of the main character, otherwise 6 m. */
function schaerfe(B, held = R?.held) {
  const tief = held?.wurzel.visible ? -kopfOrt(held).applyMatrix4(B.kamera.matrixWorldInverse).z : 0
  return tief > 0.35 ? tief : 6
}

/** Shadow light from direction q, moved along in whole shadow texels, otherwise the edges flicker. */
function richte(l, q, mitte, staerke, farbe) {
  const x = new THREE.Vector3(0, 1, 0).cross(q); if (x.lengthSq() < 1e-6) x.set(1, 0, 0)
  x.normalize(); const y = q.clone().cross(x), m = mitte.clone(), feld = 2 * l.shadow.camera.right / l.shadow.mapSize.x
  for (const e of [x, y]) { const v = m.dot(e); m.addScaledVector(e, Math.round(v / feld) * feld - v) }
  l.target.position.copy(m); l.position.copy(m).addScaledVector(q, 70); l.color.setRGB(...farbe); l.intensity = staerke
}
/** Shadow field as large as needed: fine close to the subject, coarse in the distance. */
function weite(l, w) { Object.assign(l.shadow.camera, { left: -w, right: w, top: w, bottom: -w }); l.shadow.camera.updateProjectionMatrix(); const punkt = 2 * w / l.shadow.mapSize.x; l.shadow.normalBias = 1.2 * punkt; l.shadow.bias = -0.00001 * w }

/** Everything that moves, at one time: poses, points of the deformed bodies, camera. */
function halte(B, stelle, zeit) {
  stelle(Math.min(B.szene.dauer, Math.max(0, zeit))); B.scene.updateMatrixWorld(); B.kamera.updateMatrixWorld()
  const lagen = new Map(), sicht = [], geh = (m, da) => {
    sicht.push([m, m.visible]); da &&= m.visible; const weich = da && m.userData.verformt // whoever is not there costs no points
    if (m.isMesh || m.isBone) lagen.set(m, { m: m.matrixWorld.clone(), p: weich ? m.geometry.attributes.position.array.slice() : null, n: weich ? m.geometry.attributes.normal?.array.slice() : null }); for (const x of m.children) geh(x, da)
  }; geh(B.scene, true)
  return { lagen, sicht, farben: farbStand(B.dinge), kamera: B.kamera.matrixWorld.clone(), bild: B.kamera.projectionMatrix.clone() }
}
const gleich = (a, b) => a.elements.every((x, i) => Math.abs(x - b.elements[i]) < 1e-6)
const mische = (ziel, a, b, c, [x, y, z]) => { for (let i = 0; i < ziel.length; i++) ziel[i] = x * a[i] + y * b[i] + z * c[i] }
/** The same for point lists, its own function: mixed array types slow this down to a tenth here. */
function mischePunkte(ziel, a, b, c, x, y, z) { for (let i = 0; i < ziel.length; i++) ziel[i] = x * a[i] + y * b[i] + z * c[i] }
const gehalten = new Map() // frame number → poses. Each frame is posed only once, its neighbours need it too
function bildLage(B, stelle, nr) {
  const da = gehalten.get(nr) ?? halte(B, stelle, nr / B.szene.fps)
  gehalten.set(nr, da); for (const n of gehalten.keys()) if (Math.abs(n - nr) > 2) gehalten.delete(n)
  return da
}
/** Bounds of a deformed mesh over two points in time, so that people outside frame and shadow field cost nothing. */
function kugelUm(...listen) {
  const k = new THREE.Box3(), v = new THREE.Vector3(); for (const p of listen) for (let i = 0; i < p.length; i += 3 * 11) k.expandByPoint(v.fromArray(p, i))
  const s = k.getBoundingSphere(new THREE.Sphere()); s.radius += 0.12; return s
}
/** The shutter: curve through this frame and its neighbours. stelle() is the most expensive part of a frame. */
function verschlussVon(B, t, stelle, verschluss) {
  const nr = Math.round(t * B.szene.fps), n = B.szene.bilder - 1, a = bildLage(B, stelle, Math.max(0, nr - 1)), c = bildLage(B, stelle, Math.min(n, nr + 1)), b = bildLage(B, stelle, nr), k = B.kamera, lage = new THREE.Matrix4(), rauch = B.feste.length || B.wetter?.tropfen, auch = (x, z) => !x.p || z.p ? z : { ...z, p: x.p, n: x.n } // not yet there in the neighbouring frame: stands still
  if (rauch) stelle(t) // smoke, fire and splashes compute their shape from time
  const fort = new Set(B.formen.flatMap((d) => [d.netz, d.nebel]).filter((m) => !m.visible)) // an invisible shell does not make the image faster
  const bewegt = [...b.lagen].filter(([m]) => a.lagen.has(m) && c.lagen.has(m) && !fort.has(m)).map(([m, x]) => [m, auch(x, a.lagen.get(m)), x, auch(x, c.lagen.get(m))]), starr = bewegt.filter(([, x, y, z]) => !gleich(x.m, z.m) || !gleich(x.m, y.m)), weich = bewegt.filter(([, , y]) => y.p)
  // motion path of the fastest point in the image, in pixels
  const orte = [], va = a.bild.clone().multiply(a.kamera.clone().invert()), vc = c.bild.clone().multiply(c.kamera.clone().invert())
  for (const tief of [3, 8, 30]) for (const x of [-0.8, 0, 0.8]) { const q = new THREE.Vector3(x * tief * Math.tan(k.fov * RAD / 2) * k.aspect, 0, -tief).applyMatrix4(b.kamera); orte.push([q, q]) }
  for (const [m, x, , z] of starr) if (m.isMesh) { m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere(); const q = m.geometry.boundingSphere.center; orte.push([q.clone().applyMatrix4(x.m), q.clone().applyMatrix4(z.m)]) }
  for (const [, x, , z] of weich) for (let i = 0; i < x.p.length; i += 3 * 97) orte.push([new THREE.Vector3().fromArray(x.p, i), new THREE.Vector3().fromArray(z.p, i)])
  // Deformed meshes that move by less than a pixel during the shutter or are not in frame stand still: with a crowd in the distance this saves half the time
  const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(); let regt = weich.filter(([, x, , z]) => { for (let i = 0; i < x.p.length; i += 3 * 61) { p1.fromArray(x.p, i).applyMatrix4(x.m).applyMatrix4(va); p2.fromArray(z.p, i).applyMatrix4(z.m).applyMatrix4(va); if (p1.z < 1 && Math.abs(p1.x) < 1.2 && Math.abs(p1.y) < 1.2 && Math.hypot((p1.x - p2.x) * B.w, (p1.y - p2.y) * B.h) * verschluss > 4) return true } return false }), koerper = new Set(regt.map(([m]) => m.parent))
  regt = weich.filter(([m]) => koerper.has(m.parent)) // a body moves entirely or not at all: if eyes and teeth stand still while the skin moves over them, they flash through
  for (const [m, , y] of weich) for (const [q, werte] of [[m.geometry.attributes.position, y.p], [m.geometry.attributes.normal, y.n]]) if (werte) { q.array.set(werte); q.needsUpdate = true }
  let weg = 0 // from frame to frame, the shutter sees its share of that
  for (const [p, q] of orte) { const x = p.clone().applyMatrix4(va), y = q.clone().applyMatrix4(vc); if (x.z < 1 && y.z < 1 && Math.abs(x.x) < 1.1 && Math.abs(x.y) < 1.1) weg = Math.max(weg, Math.hypot((x.x - y.x) * B.w / 2, (x.y - y.y) * B.h / 2)) }
  if (!rauch) for (const [m, da] of b.sicht) m.visible = da
  weg *= verschluss / (nr > 0 && nr < n ? 2 : 1)
  const setze = (u) => {
    const w = [u * (u - 1) / 2, 1 - u * u, u * (u + 1) / 2] // u in frames around this frame; at the edge the missing neighbour stands still
    for (const [m, x, y, z] of starr) mische(m.matrixWorld.elements, x.m.elements, y.m.elements, z.m.elements, w)
    for (const [m, x, y, z] of regt) { const q = m.geometry.attributes.position; mischePunkte(q.array, x.p, y.p, z.p, w[0], w[1], w[2]); q.needsUpdate = true }
    mische(lage.elements, a.kamera.elements, b.kamera.elements, c.kamera.elements, w); lage.decompose(k.position, k.quaternion, k.scale); k.scale.set(1, 1, 1)
    mische(k.projectionMatrix.elements, a.bild.elements, b.bild.elements, c.bild.elements, w); k.projectionMatrixInverse.copy(k.projectionMatrix).invert(); k.updateMatrixWorld(true)
  }
  return { weg, setze, farben: b.farben, wandert: new Set(starr.map(([m]) => m)), weich: weich.map(([m, x, , z]) => [m, kugelUm(x.p, z.p)]) }
}

/** Motion per pixel as fractions of the image per frame (optik.js), plus roughly the fastest of the surroundings: so every sub-exposure covers the gap to the next. */
function messeWeg(B, t, v) {
  const { renderer: r, scene, w: bw, h: bh } = B, wolken = B.feste.flatMap((d) => [d.netz, d.nebel]).filter((m) => m.visible), hinten = scene.background
  const x = wegBild(B, t, { stelle: (z) => v.setze((z - t) * B.szene.fps), rendere: (mat, w, h) => {
    const ziel = R.wegZiel ??= new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), aus = new Float32Array(4 * w * h), auto = r.shadowMap.autoUpdate
    for (const m of wolken) m.visible = false
    scene.background = null; scene.overrideMaterial = mat; scene.matrixWorldAutoUpdate = r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0); r.setRenderTarget(ziel)
    try { r.clear(); r.render(scene, B.kamera); r.readRenderTargetPixels(ziel, 0, 0, w, h, aus) } finally { scene.background = hinten; scene.overrideMaterial = null; scene.matrixWorldAutoUpdate = true; r.shadowMap.autoUpdate = auto; r.setRenderTarget(null); for (const m of wolken) m.visible = true }
    return aus
  } })
  const K = 16, gw = Math.ceil(x.w / K), gh = Math.ceil(x.h / K), fein = new Float32Array(4 * x.w * x.h), grob = new Float32Array(4 * gw * gh), weit = new Float32Array(4 * gw * gh), nimm = (ziel, j, q, i) => { if (q[i] ** 2 + q[i + 1] ** 2 > ziel[j] ** 2 + ziel[j + 1] ** 2) { ziel[j] = q[i]; ziel[j + 1] = q[i + 1] } }
  for (let y = 0; y < x.h; y++) for (let i = 0; i < x.w; i++) { const j = 4 * ((x.h - 1 - y) * x.w + i), q = y * x.w + i; fein[j] = x.dx[q]; fein[j + 1] = -x.dy[q] * bw / bh; nimm(grob, 4 * (Math.floor((x.h - 1 - y) / K) * gw + Math.floor(i / K)), fein, j) }
  for (let y = 0; y < gh; y++) for (let i = 0; i < gw; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (y + a >= 0 && y + a < gh && i + b >= 0 && i + b < gw) nimm(weit, 4 * (y * gw + i), grob, 4 * ((y + a) * gw + i + b))
  const lege = (feld, daten, w, h) => { const alt = R.legeDazu.uniforms[feld]; if (alt.value) { alt.value.image.data.set(daten); alt.value.needsUpdate = true } else alt.value = Object.assign(new THREE.DataTexture(daten, w, h, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true }) }
  lege('weg', fein, x.w, x.h); lege('wegWeit', weit, gw, gh); R.legeDazu.uniforms.raster.value.set(x.w / (gw * K), x.h / (gh * K))
}

/** Exposes a frame. teile and viel: smallest and largest number of sub-exposures, in between according to the motion in the image. verschluss 0 = sharp. The linear light is then in R.summe. */
function belichte(B, t, stelle, { teile, viel = teile, verschluss }) {
  const { renderer: r, kamera: k, scene } = B, dt = 1 / B.szene.fps, nr = Math.round(t / dt), alt = new Map([...R.stoffe.keys()].map((m) => [m, m.material])), aus = [], hintergrund = scene.background, eigene = new Set(R.gruppe.children)
  let v = null; if (verschluss) v = verschlussVon(B, t, stelle, verschluss); else { stelle(t); scene.updateMatrixWorld(); k.updateMatrixWorld() }
  if (v) farbSetze(v.farben) // the neighbouring frames are already posed
  for (const [s, x] of R.bunt) { x.userData.ton ? x.userData.ton.fromArray(s.color.toArray()) : x.color.copy(s.color); x.emissive.copy(s.emissive); x.emissiveIntensity = s.emissiveIntensity; x.opacity = s.opacity }
  const lichter = Math.min(12, teile); if (v) teile = lichter * Math.ceil(Math.min(viel, Math.max(teile, v.weg / 3)) / lichter) // at most about 3 pixels of motion between two, otherwise stripes instead of blur
  const wege = v?.weg > 1.5; if (wege) messeWeg(B, t, v)
  scene.traverse((x) => { if (x.isLight && x.visible && !eigene.has(x)) aus.push(x) })
  for (const x of aus) x.visible = false
  for (const [m, x] of R.stoffe) m.material = x
  const ebenen = R.buendel.map(({ m, netz, id }) => { netz.setVisibleAt(id, zuSehen(m)); netz.setMatrixAt(id, m.matrixWorld); const e = m.layers.mask; m.layers.mask = 0; return e }), wandert = v ? R.buendel.filter((x) => v.wandert.has(x.m)) : [], huellen = (v?.weich ?? []).map(([m, k]) => { const vorher = [m, m.geometry.boundingSphere, m.frustumCulled]; m.geometry.boundingSphere = k; m.frustumCulled = true; return vorher })
  for (const m of R.fein) m.castShadow = false
  R.gruppe.visible = true; scene.background = null; scene.environment = R.umfeld; scene.environmentIntensity = R.anteilHimmel; scene.environmentRotation.set(0, -R.dreh, 0); scene.fog = R.nebel
  r.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; r.setClearColor(0x000000, 1); r.setRenderTarget(R.summe); r.clear()
  try {
    for (let i = 0, zuletzt = -1; i < teile; i++) {
      const u = (i + (teile > 4 ? wuerfel(i + 41 * nr) : 0.5)) / teile; v?.setze((u - 0.5) * verschluss)
      for (const { m, netz, id } of wandert) netz.setMatrixAt(id, m.matrixWorld)
      // position in the aperture, the focal plane stays put; plus a fraction of a pixel
      const fern = schaerfe(B), mm = 12.445 / (Math.tan(k.fov * RAD / 2) * k.aspect), radius = teile > 1 ? Math.min(mm / 1000 / (2 * BLENDE), 0.0045 * fern) : 0, a = radius * Math.sqrt((halton(i, 2) * teile + 0.5) / (teile + 1)), w = 2 * Math.PI * halton(i, 3), dx = a * Math.cos(w), dy = a * Math.sin(w)
      const p = k.projectionMatrix.clone(), ort = k.position.clone(), e = k.projectionMatrix.elements
      // light of this sub-exposure: a point of the sun, a point of the sky, a lamp. Neighbouring points in time share one light position including shadow maps
      const lage = Math.floor(i * lichter / teile), j = lage * 5 % lichter
      gemeinsam.nummer.value = i; gemeinsam.wurf.value.set(halton(i, 2) * 2 - 1, halton(i, 3) * 2 - 1) // before the mirror image, otherwise the hair in it has the pattern of the previous frame
      if (lage !== zuletzt) {
        zuletzt = lage; const vorn = 0.75 * R.feld, mitte = new THREE.Vector3(k.position.x - vorn * Math.sin(k.rotation.y), 0, k.position.z - vorn * Math.cos(k.rotation.y)), h = R.ziehe((j + 0.5) / lichter), wurf = new THREE.Vector3(halton(j, 2) - 0.5, halton(j, 3) - 0.5, halton(j, 5) - 0.5)
        richte(R.sonne, wurf.clone().multiplyScalar(0.012 + 0.12 * R.u.licht.weich).add(R.zur).normalize(), mitte, R.sonneStark, R.sonneFarbe)
        richte(R.himmel, h.ort, mitte, R.himmelslicht * 0.85 * R.anteilHimmel, h.farbe); R.heller.position.copy(R.hellerRichtung); R.heller.intensity = R.hellerStark
        const motiv = R.held?.wurzel.visible ? kopfOrt(R.held).add(new THREE.Vector3(0, -0.35, 0)) : k.position.clone().addScaledVector(new THREE.Vector3(-Math.sin(k.rotation.y), 0, -Math.cos(k.rotation.y)), fern).setY(0.9)
        const an = [...R.begleiter.map((l) => ({ ...l, ort: motiv.clone().add(l.ort) })), ...lampen(B).sort((x, y) => x.ort.distanceToSquared(motiv) / x.stark - y.ort.distanceToSquared(motiv) / y.stark)].slice(0, Math.min(4, lichter)), l = an[j % Math.max(1, an.length)]
        const vorm = l?.kante && R.held ? new THREE.Vector3(0, 0, 1).transformDirection(R.held.wurzel.matrixWorld).dot(l.ort.clone().sub(motiv).setY(0).normalize()) : 0 // the cold light draws rim and set, the warm one shines into the face
        R.wander.intensity = l ? l.stark * an.length * (1 - 0.85 * Math.min(1, Math.max(0, 1.6 * vorm))) : 0
        if (l) { R.wander.position.copy(l.ort).addScaledVector(wurf, l.gross ?? 0.5); R.wander.target.position.copy(motiv); const eng = R.begleiter.length && l.gross ? Math.min(1, Math.atan(1.1 / l.ort.distanceTo(motiv)) / R.wander.angle) : 1; R.wander.shadow.focus = eng; R.wander.shadow.normalBias = (eng < 1 ? 0.012 : 0.02) * eng; R.wander.shadow.bias = eng < 1 ? -0.004 * R.wander.shadow.camera.near / l.ort.distanceToSquared(motiv) : -0.002; /* depth grows here with 1/distance: -0.002 would be 12 cm at the subject, nose and brows would cast no shadow */ R.wander.color.setRGB(...l.farbe) }
        R.kugel.position.set(k.position.x, 0, k.position.z); R.gruppe.updateMatrixWorld(true); r.shadowMap.needsUpdate = true
        if (R.u.nass || B.wetter?.lachen.length) {
          gemeinsam.spiegelt.value = 0; gemeinsam.spiegel.value = null; B.boden.visible = false; r.setRenderTarget(R.spiegel); r.clear(); r.render(scene, stelleSpiegel(k))
          B.boden.visible = true; gemeinsam.spiegel.value = R.spiegel.texture; gemeinsam.spiegelt.value = 1
        }
      }
      k.position.addScaledVector(new THREE.Vector3().setFromMatrixColumn(k.matrixWorld, 0), dx).addScaledVector(new THREE.Vector3().setFromMatrixColumn(k.matrixWorld, 1), dy); k.updateMatrixWorld(true)
      e[8] += (halton(i, 5) - 0.5) * 2 / B.w - e[0] * dx / fern; e[9] += (halton(i, 7) - 0.5) * 2 / B.h - e[5] * dy / fern; k.projectionMatrixInverse.copy(k.projectionMatrix).invert()
      r.setRenderTarget(R.teil); r.clear(); r.render(scene, k)
      const g = R.legeDazu.uniforms, rest = 0.9 * radius / Math.sqrt(teile) * e[0] / 2
      k.position.copy(ort); k.projectionMatrix.copy(p); k.projectionMatrixInverse.copy(p).invert(); k.updateMatrixWorld(true)
      R.voll.material = R.legeDazu; g.bild.value = R.teil.texture; g.anteil.value = 1 / teile; g.tief.value = R.teil.depthTexture; g.nahfern.value.set(k.near, k.far); g.schaerfe.value = fern; g.kreis.value.set(rest, rest * k.aspect); g.dreh.value = 2 * Math.PI * wuerfel(i); g.hub.value = (u - 0.5) * verschluss; g.strecke.value = wege ? 1.6 * verschluss / teile : 0; g.grenze.value = R.belichtung ? 5 / R.belichtung : 60
      r.autoClear = false; r.setRenderTarget(R.summe); r.render(R.leinwand, R.flach); r.autoClear = true
    }
  } finally {
    v?.setze(0); scene.matrixWorldAutoUpdate = true
    for (const [m, x] of alt) m.material = x
    R.buendel.forEach(({ m }, i) => { m.layers.mask = ebenen[i] }); for (const [m, k, c] of huellen) { m.geometry.boundingSphere = k; m.frustumCulled = c }
    for (const m of R.fein) m.castShadow = true
    for (const x of aus) x.visible = true
    R.gruppe.visible = false; scene.background = hintergrund; scene.environment = null; scene.fog = null; r.shadowMap.autoUpdate = true; r.setRenderTarget(null)
  }
}

/** One exposure for the whole shot, otherwise the brightness pumps. Measured on the whole image and on the face of the main character. */
function messeLicht(B, stelle) {
  const werte = [], gesicht = [], p = new Float32Array(4 * B.w * B.h), hell = (i) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2], log = (l) => Math.exp(l.reduce((s, x) => s + Math.log(Math.max(x, 1e-4)), 0) / l.length)
  for (const u of [0.05, 0.35, 0.65, 0.95]) {
    belichte(B, B.szene.dauer * u, stelle, { teile: 6, verschluss: 0 }); B.renderer.readRenderTargetPixels(R.summe, 0, 0, B.w, B.h, p)
    for (let i = 0; i < p.length; i += 4 * 61) werte.push(hell(i))
    if (!R.held?.wurzel.visible) continue
    const o = kopfOrt(R.held), gross = 0.09 * B.kamera.projectionMatrix.elements[5] / Math.max(0.3, schaerfe(B)) * B.h / 2; o.project(B.kamera); const [mx, my] = [(o.x + 1) / 2 * B.w, (o.y + 1) / 2 * B.h]
    if (gross > 3 && mx > 0 && my > 0 && mx < B.w && my < B.h) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const i = 4 * (Math.round(my + y * gross / 5) * B.w + Math.round(mx + x * gross / 5)); if (i >= 0 && i < p.length) gesicht.push(hell(i)) }
  }
  werte.sort((a, b) => a - b)
  const nacht = !!R.u.setz && !R.u.innen, bild = Math.min(0.105 / log(werte), 4 / Math.max(werte[Math.floor(0.98 * werte.length)], 1e-4), nacht ? 0.17 / Math.max(werte[Math.floor(0.75 * werte.length)], 1e-4) : Infinity), figur = gesicht.length ? (nacht ? 0.08 : 0.125) / log(gesicht) : bild // at night a face may lie in the dark
  return R.ziel * bild * Math.min(2.2, Math.max(0.6, figur / bild)) ** (nacht ? 0.3 : 0.5)
}

/** RGBA 8 bit, row 0 at the bottom. Afterwards the stage sits somewhere near t: call stelle() before the next frame. */
export function rohfarbe(B, t, stelle, { teile = 12, viel = teile > 4 ? 3 * teile : teile, scharf = false } = {}) {
  if (!V) throw new Error('raw colour: assets ("vorrat") not loaded')
  if (R?.fuer !== B) { R = null; gehalten.clear(); R = bau(B, stelle)
    const w = [0, 0.5, 1].map((u) => { stelle(u * B.szene.dauer, true); B.scene.updateMatrixWorld(); B.kamera.updateMatrixWorld(); return schaerfe(B) }).sort((a, b) => a - b)[1]; R.feld = Math.min(20, Math.max(7, 2.2 * w))
    weite(R.sonne, R.feld); weite(R.himmel, R.feld); R.belichtung = B.ohneSpaete(() => messeLicht(B, stelle)); R.kugel.material.uniforms.decke.value = 1.1 / R.belichtung
  }
  belichte(B, t, stelle, { teile, viel, verschluss: scharf ? 0 : VERSCHLUSS })
  const r = B.renderer, aus = new Uint8Array(4 * B.w * B.h); R.voll.material = R.entwickle; R.entwickle.uniforms.bild.value = R.summe.texture; R.entwickle.uniforms.belichtung.value = R.belichtung
  r.setRenderTarget(R.aus); r.render(R.leinwand, R.flach); r.readRenderTargetPixels(R.aus, 0, 0, B.w, B.h, aus); r.setRenderTarget(null)
  return aus
}
