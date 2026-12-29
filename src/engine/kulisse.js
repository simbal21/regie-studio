// Set pieces ("kulisse"): dense kits built from a few basic shapes and rules. Pure data without Three.js, runs in Node and in the browser.
// Kit coordinates: x across, y from the floor, z forward (+z at blick 0, towards the usual camera). Wall kits have the wall face at z = 0.
import { saat, zufall } from './dynamik.js'
import { DINGE } from '../szene/formen.js'
import { GESCHICHTEN, KURZ, lies } from '../szene/geschichten.js'

const RAD = Math.PI / 180
// ---------- Basic shapes: [art, x, y (center), z, width, height, depth, rx, ry, rz] ----------
export const GRUND = { quader: 'q', zylinder: 'z', kegel: 'k', kugel: 'o', ring: 'r' }
const form = (art) => (x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => [art, x, y + h / 2, z, w, h, d, rx, ry, rz]
const q = form('q'), zy = form('z'), ke = form('k'), ku = form('o'), ring = form('r'), napf = form('e') // y is the bottom edge; napf: wide at the top, narrow at the bottom
/** Rod from a to b. */
function stab([x, y, z], [X, Y, Z], d, art = 'z') {
  const dx = X - x, dy = Y - y, dz = Z - z, l = Math.hypot(dx, dy, dz)
  return [art, (x + X) / 2, (y + Y) / 2, (z + Z) / 2, d, l, d, Math.atan2(dz, dy), 0, -Math.asin(dx / l)]
}
const reihe = (n, tu) => Array.from({ length: n }, (_, i) => tu(i)).flat()
/** Box full of greenery: fern and vines from the stock that hang over the front edge. Without stock, spheres. center x, width, height of the soil, depth of the center, front edge. */
const gruen = (r, x, breit, y, z, vorn, sonst) => {
  if (!DINGE.farn_a || !DINGE.ranke_haengend) return sonst()
  const n = Math.max(2, Math.round(breit / 0.22)), an = (name, m, px, py, pz, dreh = 0) => { const [, , , , b, h, t] = dingForm(name); return ['d', px, py, pz, b * m, h * m, t * m, 0, dreh, 0, name] }
  const farne = ['farn_a', 'farn_d'], ranke = r(0.32, 0.45) * Math.min(1.2, breit) / 0.9, [, rh, rt] = DINGE.ranke_haengend.mass
  return [...reihe(n, (k) => { const name = farne[Math.floor(r(0, 1.99))], m = r(0.42, 0.62); return [an(name, m, x - breit / 2 + (k + 0.5) * breit / n + r(-0.03, 0.03), y + DINGE[name].mass[1] * m / 2, z, r(-3, 3))] }), ...(r() < 0.65 ? [an('ranke_haengend', ranke, x + r(-0.1, 0.1), y + 0.05 - rh * ranke / 2, vorn + rt * ranke / 2)] : [])]
}
const haufen = (r, n, rad, hoch, gr, f = ku) => reihe(n, () => { const a = r(0, 6.3), s = Math.sqrt(r()) * rad, g = r(gr * 0.6, gr * 1.3); return [f(Math.cos(a) * s, r(0, hoch), Math.sin(a) * s, g, g * r(0.6, 1), g, r(-0.4, 0.4), r(0, 3), r(-0.4, 0.4))] })

// ---------- Parts: en [singular, plural] for the text, f(r) the shapes (foot at y = 0, wall parts lie at z >= 0) ----------
const TEILE = {}
const teil = (name, en, mehr, f, art = 'boden', wand) => { TEILE[name] = { name, en: [en, mehr], f, art, wand } }
/** Models from the stock that replace a part: same "art" or same name. */
const modelle = (art) => Object.keys(DINGE).filter((n) => (DINGE[n].art ?? n) === art)
/** A model as a shape: its box, followed by the name. Wall parts stand with their back on z = 0. */
export const dingForm = (name, wand = DINGE[name].platz === 'wand') => { const [b, h, t] = DINGE[name].mass; return ['d', 0, h / 2, wand ? t / 2 : 0, b, h, t, 0, 0, 0, name] }
const eins = (r, liste) => liste[Math.min(liste.length - 1, Math.floor(r(0, liste.length)))]
/** A part as shapes: the model from the stock, otherwise the kit of basic shapes. */
const stueck = (def, r) => { const wahl = def.ablagen ? [] : modelle(def.name); return wahl.length ? [dingForm(wahl[Math.floor(r(0, wahl.length))])] : def.f(r) }
/** A part with its foot on y = 0. */
const forme = (def, r) => { const f = stueck(def, r), { min } = kasten(f); return f.map((p) => (p[2] -= min[1], p)) }
const boden = (n, e, m, f) => teil(n, e, m, f), flach = (n, e, m, f) => teil(n, e, m, f, 'flach')
/** hoehe: range above the floor in which the part hangs on the wall. */
const wandteil = (n, e, m, hoehe, f) => teil(n, e, m, f, 'wand', hoehe)

// street
boden('poller', 'bollard', 'bollards', (r) => [zy(0, 0, 0, 0.14, 0.85, 0.14), ku(0, 0.8, 0, 0.18, 0.12, 0.18), zy(0, 0.62, 0, 0.18, 0.05, 0.18)])
boden('tonne', 'bin', 'bins', (r) => { const h = r(0.85, 1.05); return [q(0, 0.06, 0, 0.55, h, 0.6), q(0, h + 0.06, 0, 0.62, 0.09, 0.68, r() < 0.2 ? -0.5 : 0), q(0, h - 0.06, 0.33, 0.5, 0.05, 0.05), zy(-0.22, 0, -0.24, 0.16, 0.08, 0.16, 0, 0, Math.PI / 2), zy(0.22, 0, -0.24, 0.16, 0.08, 0.16, 0, 0, Math.PI / 2), q(0, 0.2, 0.31, 0.36, h - 0.4, 0.03)] })
boden('saecke', 'rubbish bag', 'rubbish bags', (r) => reihe(2 + (r() < 0.5), (i) => { const x = (i - 1) * 0.3, z = r(-0.1, 0.1), g = r(0.36, 0.5); return [ku(x, 0, z, g, g * 0.95, g, 0, r(0, 3)), ke(x, g * 0.8, z, 0.14, 0.16, 0.14, r(-0.3, 0.3))] }))
boden('kiste', 'crate', 'crates', (r) => { const w = r(0.45, 0.6), h = r(0.28, 0.36), d = r(0.34, 0.44); return [...[-1, 1].flatMap((s) => [...reihe(3, (i) => [q(0, i * h / 3 + 0.01, s * d / 2, w, h / 4.5, 0.025), q(s * w / 2, i * h / 3 + 0.01, 0, 0.025, h / 4.5, d)]), q(s * w / 2, 0, d / 2, 0.05, h, 0.05), q(s * w / 2, 0, -d / 2, 0.05, h, 0.05)]), q(0, 0, 0, w, 0.03, d)] })
boden('karton', 'cardboard box', 'cardboard boxes', (r) => { const w = r(0.3, 0.55), h = r(0.22, 0.4), d = r(0.28, 0.42); return [q(0, 0, 0, w, h, d), q(-w * 0.3, h, 0, w * 0.42, 0.015, d, 0, 0, r(0, 0.1)), q(0, h - 0.002, 0, 0.07, 0.012, d + 0.01)] })
boden('fahrrad', 'bicycle', 'bicycles', (r) => { const R = 0.33, a = [-0.52, R, 0], b = [0.52, R, 0], t = [-0.04, 0.28, 0], s = [-0.2, 0.8, 0], l = [0.36, 0.82, 0]; return [...[a, b].flatMap((p) => [ring(p[0], 0, 0, 2 * R, 2 * R, 0.05), ...reihe(4, (i) => { const c = Math.cos(i * 0.785) * R, n = Math.sin(i * 0.785) * R; return [stab([p[0] - c, R - n, 0], [p[0] + c, R + n, 0], 0.014)] })]), stab(a, t, 0.035), stab(a, s, 0.03), stab(t, s, 0.04), stab(t, l, 0.045), stab(s, l, 0.035), stab(b, l, 0.035), stab(l, [0.32, 0.98, 0], 0.035), stab([0.32, 0.98, -0.25], [0.32, 0.98, 0.25], 0.03), q(-0.22, 0.82, 0, 0.26, 0.06, 0.1), zy(-0.04, 0.26, 0, 0.2, 0.03, 0.2, Math.PI / 2), ...(r() < 0.4 ? [q(0.55, 0.66, 0, 0.26, 0.2, 0.3)] : [])] })
boden('roller', 'scooter', 'scooters', (r) => [ring(-0.55, 0, 0, 0.42, 0.42, 0.11), ring(0.58, 0, 0, 0.42, 0.42, 0.11), q(0, 0.16, 0, 0.6, 0.09, 0.32), q(-0.38, 0.25, 0, 0.6, 0.34, 0.3, 0, 0, -0.1), q(-0.34, 0.6, 0, 0.62, 0.12, 0.24), q(0.38, 0.2, 0, 0.1, 0.72, 0.36, 0, 0, -0.2), stab([0.46, 0.85, 0], [0.4, 1.12, 0], 0.07), stab([0.4, 1.12, -0.3], [0.4, 1.12, 0.3], 0.04), ku(0.47, 0.98, 0, 0.14, 0.14, 0.14), q(0.6, 0.4, 0, 0.3, 0.07, 0.16, 0, 0, -0.3)])
boden('schild', 'street sign', 'street signs', (r) => { const h = r(2.1, 2.7), a = r(); return [zy(0, 0, 0, 0.07, h, 0.07), a < 0.4 ? zy(0, h - 0.28, 0.05, 0.55, 0.04, 0.55, Math.PI / 2) : a < 0.7 ? ke(0, h - 0.3, 0.05, 0.62, 0.55, 0.06) : q(0, h - 0.35, 0.05, 0.6, 0.42, 0.04), q(0, h - 0.75, 0.05, 0.36, 0.22, 0.03)] })
boden('aufsteller', 'sandwich board', 'sandwich boards', () => [q(0, 0, 0.13, 0.55, 0.9, 0.04, -0.28), q(0, 0, -0.13, 0.55, 0.9, 0.04, 0.28), q(0, 0.25, 0.18, 0.4, 0.45, 0.03, -0.28)])
boden('hydrant', 'fire hydrant', 'fire hydrants', () => [zy(0, 0, 0, 0.34, 0.08, 0.34), zy(0, 0.08, 0, 0.24, 0.48, 0.24), ku(0, 0.47, 0, 0.3, 0.22, 0.3), zy(0, 0.3, 0, 0.14, 0.4, 0.14, 0, 0, Math.PI / 2), zy(0, 0.3, 0.13, 0.12, 0.12, 0.12, Math.PI / 2)])
boden('topfpflanze', 'potted plant', 'potted plants', (r) => { const s = r(0.7, 1.3); return [napf(0, 0, 0, 0.36 * s, 0.34 * s, 0.36 * s), zy(0, 0.3 * s, 0, 0.4 * s, 0.05, 0.4 * s), ...haufen(r, 14, 0.2 * s, 0.45 * s, 0.17 * s).map((p) => (p[2] += 0.32 * s, p))] })
boden('bank', 'bench', 'benches', () => [...reihe(3, (i) => [q(0, 0.43, -0.14 + i * 0.14, 1.6, 0.05, 0.11), q(0, 0.58 + i * 0.14, -0.25 - i * 0.025, 1.6, 0.11, 0.035, -0.18)]), ...[-0.7, 0.7].flatMap((x) => [q(x, 0, 0.14, 0.07, 0.43, 0.07), q(x, 0, -0.22, 0.07, 0.95, 0.07), q(x, 0.6, -0.04, 0.06, 0.05, 0.42)])])
boden('gelaender', 'railing', 'railings', () => [q(0, 0.95, 0, 1.5, 0.07, 0.07), q(0, 0.15, 0, 1.5, 0.04, 0.04), ...reihe(9, (i) => [zy(-0.72 + i * 0.18, 0, 0, i % 4 ? 0.028 : 0.06, i % 4 ? 0.95 : 1.02, i % 4 ? 0.028 : 0.06)])])
boden('pfosten', 'post', 'posts', (r) => { const h = r(1.4, 2.6); return [q(0, 0, 0, 0.16, h, 0.16), q(0, h, 0, 0.2, 0.06, 0.2), q(0.1, h * 0.6, 0, 0.06, 0.18, 0.12), ring(0.1, h * 0.45, 0.06, 0.2, 0.2, 0.025)] })
boden('eimer', 'bucket', 'buckets', (r) => [napf(0, 0, 0, 0.34, 0.3, 0.34), ring(0, 0.3, 0, 0.3, 0.3, 0.015), ...(r() < 0.6 ? [stab([0, 0.3, 0], [r(-0.2, 0.2), 1.25, r(-0.1, 0.1)], 0.035), q(0, 1.2, 0, 0.3, 0.08, 0.08)] : [])])
boden('stuhl', 'chair', 'chairs', () => [q(0, 0.43, 0, 0.42, 0.05, 0.42), ...[[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].map(([x, z]) => q(x, 0, z, 0.04, 0.44, 0.04)), q(-0.18, 0.48, -0.19, 0.04, 0.45, 0.04), q(0.18, 0.48, -0.19, 0.04, 0.45, 0.04), q(0, 0.76, -0.19, 0.4, 0.15, 0.03), q(0, 0.6, -0.19, 0.4, 0.06, 0.025)])
boden('sack', 'sack', 'sacks', (r) => [ku(0, 0, 0, 0.42, 0.5, 0.36, 0, r(0, 3)), zy(0, 0.42, 0, 0.14, 0.12, 0.14), ring(0, 0.45, 0, 0.18, 0.18, 0.03, Math.PI / 2)])
boden('fass', 'barrel', 'barrels', () => [zy(0, 0, 0, 0.56, 0.9, 0.56), ...[0.08, 0.3, 0.6, 0.82].map((y) => zy(0, y, 0, 0.6, 0.04, 0.6))])
flach('gully', 'drain grate', 'drain grates', () => [q(0, 0, 0, 0.55, 0.015, 0.4), ...reihe(6, (i) => [q(-0.2 + i * 0.08, 0.012, 0, 0.035, 0.015, 0.34)])])
flach('laub', 'fallen leaves', 'fallen leaves', (r) => reihe(26, () => { const g = r(0.05, 0.11); return [q(r(-0.35, 0.35), r(0, 0.04), r(-0.3, 0.3), g, 0.008, g * 0.7, r(-0.5, 0.5), r(0, 3), r(-0.5, 0.5))] }))
flach('papier', 'litter', 'litter', (r) => reihe(5, () => [r() < 0.6 ? q(r(-0.3, 0.3), r(0, 0.02), r(-0.25, 0.25), r(0.1, 0.24), 0.012, r(0.08, 0.2), r(-0.25, 0.25), r(0, 3)) : zy(r(-0.3, 0.3), 0, r(-0.25, 0.25), 0.065, 0.12, 0.065, Math.PI / 2, r(0, 3))]))
flach('kabel_boden', 'cable', 'cables', (r) => { let p = [-0.7, 0.02, 0]; return reihe(7, (i) => { const n = [-0.7 + (i + 1) * 0.2, 0.02, r(-0.14, 0.14)], s = stab(p, n, 0.03); p = n; return [s] }) })
flach('teppich', 'rug', 'rugs', () => [q(0, 0, 0, 1.8, 0.015, 1.2), q(0, 0.012, 0, 1.5, 0.012, 0.95)])

// small stuff for shelves
boden('buecher', 'books', 'books', (r) => { let x = -0.17; return reihe(9, () => { const w = r(0.022, 0.05), h = r(0.17, 0.28), schraeg = r() < 0.12 ? 0.2 : 0; x += w + 0.002; return x > 0.19 ? [] : [q(x - w / 2, 0, 0, w, h, r(0.13, 0.19), 0, 0, schraeg)] }) })
boden('buchstapel', 'stacked books', 'stacked books', (r) => { let y = 0; return reihe(3 + Math.floor(r(0, 3)), () => { const h = r(0.025, 0.05), p = q(r(-0.02, 0.02), y, 0, r(0.18, 0.26), h, r(0.14, 0.18), 0, r(-0.25, 0.25)); y += h; return [p] }) })
boden('glas', 'jar', 'jars', (r) => reihe(3, (i) => { const h = r(0.1, 0.2), x = (i - 1) * 0.11; return [zy(x, 0, r(-0.03, 0.03), 0.09, h, 0.09), zy(x, h, 0, 0.075, 0.025, 0.075)] }))
boden('flaschen', 'bottle', 'bottles', (r) => reihe(3, (i) => { const x = (i - 1) * 0.1 + r(-0.01, 0.01), h = r(0.16, 0.24); return [zy(x, 0, 0, 0.075, h, 0.075), zy(x, h, 0, 0.028, 0.09, 0.028)] }))
boden('schachtel', 'box', 'boxes', (r) => { const w = r(0.18, 0.34), h = r(0.1, 0.22); return [q(0, 0, 0, w, h, 0.22), q(0, h, 0, w + 0.02, 0.03, 0.235), q(0, h * 0.3, 0.115, w * 0.45, h * 0.35, 0.01)] })
boden('korb', 'basket', 'baskets', (r) => [napf(0, 0, 0, 0.3, 0.18, 0.26), ring(0, 0.165, 0, 0.3, 0.3, 0.025, Math.PI / 2), ...haufen(r, 6, 0.08, 0.04, 0.09).map((p) => (p[2] += 0.14, p))])
boden('vase', 'vase', 'vases', (r) => [ku(0, 0, 0, 0.13, 0.17, 0.13), zy(0, 0.14, 0, 0.06, 0.09, 0.06), ...reihe(5, () => { const x = r(-0.12, 0.12), y = r(0.34, 0.48); return [stab([0, 0.22, 0], [x, y, 0], 0.012), ku(x, y - 0.02, 0, 0.05, 0.05, 0.05)] })])
boden('tasse', 'mug', 'mugs', () => [zy(0, 0, 0, 0.09, 0.11, 0.09), ring(0.055, 0.02, 0, 0.07, 0.07, 0.016)])
boden('schalen', 'stacked bowls', 'stacked bowls', (r) => reihe(3, (i) => [napf(0, i * 0.035, 0, 0.2 - i * 0.015, 0.05, 0.2 - i * 0.015)]))
boden('topf', 'cooking pot', 'cooking pots', (r) => { const d = r(0.22, 0.3); return [zy(0, 0, 0, d, 0.17, d), zy(0, 0.17, 0, d + 0.02, 0.02, d + 0.02), ku(0, 0.185, 0, 0.06, 0.04, 0.06), q(-d / 2 - 0.02, 0.12, 0, 0.06, 0.025, 0.08), q(d / 2 + 0.02, 0.12, 0, 0.06, 0.025, 0.08)] })
boden('kessel', 'kettle', 'kettles', () => [ku(0, 0, 0, 0.22, 0.2, 0.22), stab([0.07, 0.1, 0], [0.18, 0.21, 0], 0.035), ring(0, 0.13, 0, 0.16, 0.16, 0.02)])
boden('brett', 'cutting board', 'cutting boards', (r) => [q(0, 0, 0, 0.36, 0.03, 0.24, 0, r(-0.2, 0.2)), ku(-0.06, 0.03, 0, 0.18, 0.09, 0.11), q(0.1, 0.03, 0.03, 0.2, 0.012, 0.03, 0, r(-0.6, 0.6))])
boden('papierstapel', 'stack of papers', 'stacks of papers', (r) => reihe(6, (i) => [q(r(-0.02, 0.02), i * 0.014, r(-0.02, 0.02), 0.22, 0.014, 0.3, 0, r(-0.2, 0.2))]))
boden('monitor', 'monitor', 'monitors', (r) => { const a = r(-0.25, 0.25); return [q(0, 0, 0, 0.22, 0.02, 0.18), q(0, 0.02, -0.02, 0.05, 0.14, 0.04), q(0, 0.14, 0, 0.56, 0.34, 0.04, 0, a)] })
boden('tastatur', 'keyboard', 'keyboards', (r) => [q(0, 0, 0, 0.42, 0.025, 0.15), ...reihe(3, (i) => [q(0, 0.025, -0.045 + i * 0.045, 0.39, 0.012, 0.03)]), ku(0.29, 0, 0.02, 0.07, 0.045, 0.11)])
boden('tischlampe', 'desk lamp', 'desk lamps', () => [zy(0, 0, 0, 0.16, 0.025, 0.16), stab([0, 0, 0], [-0.08, 0.26, 0], 0.022), stab([-0.08, 0.26, 0], [0.08, 0.4, 0], 0.022), napf(0.11, 0.3, 0, 0.17, 0.13, 0.17, Math.PI, 0, -0.5)])
boden('obst', 'fruit', 'fruit', (r) => { const w = 0.5; return [q(0, 0, 0, w, 0.04, 0.36), q(0, 0, 0.18, w, 0.13, 0.025), q(0, 0, -0.18, w, 0.13, 0.025), q(-w / 2, 0, 0, 0.025, 0.13, 0.36), q(w / 2, 0, 0, 0.025, 0.13, 0.36), ...reihe(3, (j) => reihe(5, (i) => { const g = r(0.08, 0.11); return j === 2 && (i % 4 === 0) ? [] : [ku(-0.18 + i * 0.09 + r(-0.01, 0.01), 0.05 + j * 0.045, r(-0.1, 0.1), g, g, g)] }))] })
boden('waage', 'scale', 'scales', () => [q(0, 0, 0, 0.28, 0.09, 0.24), zy(0, 0.09, 0, 0.04, 0.16, 0.04), napf(0, 0.24, 0, 0.3, 0.07, 0.3), zy(0, 0.1, 0.1, 0.13, 0.03, 0.13, Math.PI / 2)])
boden('preisschild', 'price card', 'price cards', () => [q(0, 0, 0, 0.02, 0.1, 0.02), q(0, 0.09, 0, 0.17, 0.11, 0.015)])
boden('werkzeug', 'tools', 'tools', (r) => [q(0, 0, 0, 0.3, 0.12, 0.16), stab([-0.12, 0.17, 0], [0.12, 0.17, 0], 0.025), q(-0.12, 0.1, 0, 0.025, 0.08, 0.025), q(0.12, 0.1, 0, 0.025, 0.08, 0.025), stab([-0.15, 0.13, 0.05], [0.2, 0.2, 0.03], 0.02)])

// on the wall
wandteil('lampe', 'wall lamp', 'wall lamps', [2.1, 2.5], () => [q(0, 0.1, 0.02, 0.1, 0.16, 0.04), stab([0, 0.2, 0.02], [0, 0.34, 0.3], 0.035), napf(0, 0.18, 0.32, 0.28, 0.17, 0.28, Math.PI), ku(0, 0.12, 0.32, 0.11, 0.11, 0.11)])
wandteil('leitung', 'cable', 'cables', [2.3, 2.9], (r) => { const h = r(0.06, 0.2); return [stab([-0.7, h, 0.03], [-0.2, h * 0.25, 0.04], 0.035), stab([-0.2, h * 0.25, 0.04], [0.25, 0, 0.04], 0.035), stab([0.25, 0, 0.04], [0.7, h * 0.8, 0.03], 0.035), q(-0.7, h - 0.04, 0.02, 0.08, 0.1, 0.04), q(0.7, h * 0.8 - 0.04, 0.02, 0.08, 0.1, 0.04)] })
wandteil('klima', 'air conditioner', 'air conditioners', [0.3, 4], () => [q(0, 0, 0.19, 0.8, 0.5, 0.32), ring(-0.14, 0.06, 0.37, 0.38, 0.38, 0.04), ...reihe(3, (i) => [q(-0.14, 0.14 + i * 0.1, 0.36, 0.34, 0.025, 0.02)]), q(-0.3, -0.08, 0.16, 0.05, 0.08, 0.3), q(0.3, -0.08, 0.16, 0.05, 0.08, 0.3)])
wandteil('plakat', 'framed poster', 'framed posters', [0.9, 1.5], (r) => { const w = r(0.5, 0.75), h = w * 1.4; return [q(0, 0, 0.03, w, h, 0.05), q(0, 0.05, 0.065, w - 0.1, h - 0.1, 0.02), q(0, h * 0.55, 0.085, w * 0.6, h * 0.25, 0.015)] })
wandteil('kasten', 'junction box', 'junction boxes', [0.8, 1.8], (r) => [q(0, 0, 0.08, r(0.25, 0.4), 0.36, 0.14), q(0, 0.05, 0.16, 0.2, 0.26, 0.03), stab([0, 0.36, 0.05], [0, 0.95, 0.05], 0.05)])
wandteil('bild', 'framed picture', 'framed pictures', [1.1, 2], (r) => { const w = r(0.22, 0.6), h = r(0.22, 0.55); return [q(0, 0, 0.035, w, h, 0.06), q(0, 0.04, 0.08, w - 0.08, h - 0.08, 0.015), q(0, h * 0.25, 0.095, w * 0.3, h * 0.4, 0.015)] })
wandteil('uhr', 'wall clock', 'wall clocks', [1.8, 2.2], () => [zy(0, 0, 0.035, 0.36, 0.07, 0.36, Math.PI / 2), ring(0, -0.145, 0.07, 0.36, 0.36, 0.05), q(0, 0.03, 0.085, 0.025, 0.14, 0.02), q(0.05, 0.02, 0.085, 0.11, 0.025, 0.02)])
wandteil('haken', 'hanging pan', 'hanging pans', [1.3, 1.7], (r) => [q(0, 0.42, 0.07, 0.62, 0.035, 0.035), q(-0.29, 0.42, 0.04, 0.03, 0.035, 0.07), q(0.29, 0.42, 0.04, 0.03, 0.035, 0.07), ...reihe(3, (i) => { const x = -0.2 + i * 0.2, d = r(0.14, 0.19); return [stab([x, 0.44, 0.08], [x, d, 0.08], 0.022), zy(x, 0, 0.08, d, 0.04, d, Math.PI / 2)].map((p, j) => (j && (p[2] = d / 2), p)) })])
wandteil('pinnwand', 'pinboard', 'pinboards', [1.1, 1.5], (r) => [q(0, 0, 0.03, 0.9, 0.62, 0.05), ...reihe(8, (i) => [q(-0.31 + (i % 4) * 0.21 + r(-0.03, 0.03), 0.05 + Math.floor(i / 4) * 0.28, 0.065, r(0.12, 0.17), r(0.16, 0.22), 0.012, 0, 0, r(-0.15, 0.15))])])
wandteil('steckdose', 'socket', 'sockets', [0.3, 0.4], () => [q(0, 0, 0.02, 0.16, 0.09, 0.035), stab([0.03, 0.04, 0.05], [0.14, -0.28, 0.05], 0.025)])
wandteil('messuhr', 'pressure gauge', 'pressure gauges', [1.2, 2], () => [zy(0, 0, 0.08, 0.2, 0.09, 0.2, Math.PI / 2), ring(0, 0, 0.13, 0.22, 0.22, 0.035), q(0, -0.14, 0.05, 0.05, 0.14, 0.05)].map((p, i) => (p[2] = i < 2 ? 0.24 : p[2] + 0.14, p)))
wandteil('ventil', 'valve wheel', 'valve wheels', [0.9, 1.6], () => [zy(0, 0.13, 0.1, 0.11, 0.2, 0.11, Math.PI / 2), ring(0, 0, 0.21, 0.34, 0.34, 0.04), q(0, 0.155, 0.21, 0.32, 0.025, 0.025), q(0, 0.01, 0.21, 0.025, 0.32, 0.025)])
wandteil('regalbrett', 'wall shelf', 'wall shelves', [1.4, 2], (r) => [q(0, 0.1, 0.13, 0.8, 0.035, 0.26), q(-0.3, 0, 0.05, 0.03, 0.1, 0.1), q(0.3, 0, 0.05, 0.03, 0.1, 0.1), ...reihe(4, (i) => { const x = -0.28 + i * 0.19, h = r(0.08, 0.24); return [r() < 0.5 ? q(x, 0.135, 0.12, r(0.07, 0.15), h, 0.12) : zy(x, 0.135, 0.12, r(0.07, 0.12), h, 0.09)] })])

// furniture and appliances with shelves: {y, x0, x1, z, hoch, was}
const ablage = (name, was) => { TEILE[name].ablagen = was }
const KRAM = ['buecher', 'buecher', 'buchstapel', 'glas', 'schachtel', 'korb', 'vase', 'flaschen', 'schalen']
boden('regal', 'full shelves', 'full shelves', (r) => { const w = 1.02, h = 2.15; return [q(-w / 2, 0, 0, 0.035, h, 0.36), q(w / 2, 0, 0, 0.035, h, 0.36), q(0, 0, -0.17, w, h, 0.02), ...[0.06, 0.52, 0.96, 1.38, 1.78, h].map((y) => q(0, y, 0, w, 0.035, 0.36))] })
ablage('regal', () => [0.095, 0.555, 0.995, 1.415, 1.815].map((y) => ({ y, x0: -0.48, x1: 0.48, z: 0, hoch: 0.34, was: KRAM })))
boden('tisch', 'table', 'tables', () => [q(0, 0.72, 0, 1.4, 0.05, 0.7), ...[[-0.64, -0.3], [0.64, -0.3], [-0.64, 0.3], [0.64, 0.3]].map(([x, z]) => q(x, 0, z, 0.06, 0.72, 0.06))])
ablage('tisch', () => [{ y: 0.77, x0: -0.68, x1: 0.68, z: -0.12, hoch: 0.6, was: ['schalen', 'tasse', 'flaschen', 'brett', 'vase', 'buchstapel'] }])
boden('schreibtisch', 'desk', 'desks', (r) => [q(0, 0.72, 0, 1.7, 0.05, 0.75), q(0.62, 0.05, 0, 0.42, 0.67, 0.65), ...reihe(3, (i) => [q(0.62, 0.1 + i * 0.21, 0.335, 0.36, 0.18, 0.02), q(0.62, 0.2 + i * 0.21, 0.355, 0.12, 0.025, 0.02)]), q(-0.8, 0, -0.3, 0.05, 0.72, 0.05), q(-0.8, 0, 0.3, 0.05, 0.72, 0.05)])
ablage('schreibtisch', () => [{ y: 0.77, x0: -0.82, x1: 0.82, z: -0.18, hoch: 0.6, was: ['monitor', 'tischlampe', 'papierstapel', 'buchstapel', 'schachtel', 'monitor'] }, { y: 0.77, x0: -0.7, x1: 0.8, z: 0.18, hoch: 0.3, was: ['tastatur', 'papierstapel', 'tasse', 'tasse', 'buchstapel'] }])
boden('zeile', 'kitchen counter', 'kitchen counters', (r) => [q(0, 0.08, 0, 1.2, 0.8, 0.58), q(0, 0, -0.04, 1.14, 0.08, 0.46), q(0, 0.88, 0.02, 1.21, 0.045, 0.64), ...[-0.3, 0.3].flatMap((x) => [q(x, 0.12, 0.3, 0.54, 0.54, 0.025), q(x, 0.7, 0.3, 0.54, 0.15, 0.025), q(x, 0.76, 0.33, 0.2, 0.025, 0.03), q(x + (x < 0 ? 0.18 : -0.18), 0.42, 0.33, 0.025, 0.2, 0.03)])])
ablage('zeile', () => [{ y: 0.925, x0: -0.58, x1: 0.58, z: -0.04, hoch: 0.4, was: ['topf', 'kessel', 'flaschen', 'glas', 'brett', 'schalen', 'tasse', 'korb'] }])
boden('hocker', 'stool', 'stools', () => [zy(0, 0.55, 0, 0.36, 0.05, 0.36), ...[[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]].map(([x, z]) => stab([x * 1.3, 0, z * 1.3], [x, 0.55, z], 0.035))])
ablage('hocker', () => [{ y: 0.6, x0: -0.16, x1: 0.16, z: 0, hoch: 0.3, was: ['buchstapel', 'flaschen', 'tasse', 'vase'] }])
boden('sideboard', 'sideboard', 'sideboards', () => [q(0, 0.14, 0, 1.4, 0.55, 0.42), ...[-0.45, 0, 0.45].flatMap((x) => [q(x, 0.19, 0.22, 0.4, 0.45, 0.02), q(x, 0.55, 0.245, 0.1, 0.025, 0.02)]), q(-0.62, 0, 0, 0.05, 0.14, 0.36), q(0.62, 0, 0, 0.05, 0.14, 0.36)])
ablage('sideboard', () => [{ y: 0.69, x0: -0.68, x1: 0.68, z: 0, hoch: 0.5, was: ['vase', 'buchstapel', 'tischlampe', 'schachtel', 'schalen', 'flaschen'] }])
boden('stehlampe', 'floor lamp', 'floor lamps', () => [zy(0, 0, 0, 0.3, 0.03, 0.3), zy(0, 0, 0, 0.035, 1.5, 0.035), napf(0, 1.4, 0, 0.42, 0.3, 0.42, Math.PI)])
boden('marktstand', 'market stall with awning', 'market stalls with awnings', (r) => [q(0, 0.82, 0, 1.9, 0.06, 0.85), q(0, 0.4, 0.42, 1.9, 0.42, 0.025), ...[-0.9, 0.9].flatMap((x) => [q(x, 0, -0.38, 0.07, 2.35, 0.07), q(x, 0, 0.38, 0.07, 2.05, 0.07)]), q(0, 2.17, 0.05, 2.1, 0.05, 1.15, 0.3), ...reihe(9, (i) => [q(-0.93 + i * 0.232, 1.88, 0.63, 0.19, 0.16, 0.025)]), q(0, 1.95, -0.38, 1.85, 0.04, 0.04), ...reihe(6, (i) => { const x = -0.7 + i * 0.28 + r(-0.04, 0.04), y = r(1.45, 1.7); return [stab([x, 1.96, -0.36], [x, y + 0.1, -0.36], 0.015), ku(x, y - 0.1, -0.36, r(0.09, 0.15), r(0.18, 0.28), 0.11)] })])
ablage('marktstand', () => [{ y: 0.88, x0: -0.93, x1: 0.93, z: 0.18, hoch: 0.3, was: ['obst', 'obst', 'obst', 'korb', 'preisschild'] }, { y: 0.88, x0: -0.9, x1: 0.9, z: -0.22, hoch: 0.5, was: ['waage', 'glas', 'flaschen', 'schachtel', 'korb', 'preisschild'] }])
boden('schrank', 'switch cabinet', 'switch cabinets', (r) => { const h = r(1.5, 2.1); return [q(0, 0, 0, 0.8, h, 0.4), q(0, 0.1, 0.21, 0.72, h - 0.18, 0.02), q(0.27, h * 0.5, 0.235, 0.04, 0.2, 0.03), ...reihe(3, (i) => [zy(-0.2 + i * 0.16, h - 0.32, 0.23, 0.08, 0.04, 0.08, Math.PI / 2)]), ...reihe(5, (i) => [q(-0.04, 0.2 + i * 0.07, 0.228, 0.46, 0.025, 0.015)]), q(-0.2, h - 0.6, 0.23, 0.22, 0.14, 0.025)] })
boden('konsole', 'control console', 'control consoles', (r) => [q(0, 0, 0, 1.1, 0.85, 0.5), q(0, 0.88, 0.04, 1.14, 0.08, 0.6, 0.32), q(0, 1.0, -0.22, 1.1, 0.42, 0.1), ...reihe(12, (i) => [zy(-0.44 + (i % 6) * 0.17, 0.93 - Math.floor(i / 6) * 0.055, 0.04 + Math.floor(i / 6) * 0.17, 0.06, 0.06, 0.06, 0.32)]), ...reihe(3, (i) => [q(-0.32 + i * 0.32, 1.1, -0.16, 0.24, 0.24, 0.025)])])

boden('backofen', 'deck oven', 'deck ovens', () => [q(0, 0, 0, 1.9, 0.3, 1), ...reihe(3, (i) => { const y = 0.3 + i * 0.46; return [q(0, y, 0, 1.9, 0.46, 1), q(0, y + 0.09, 0.51, 1.66, 0.26, 0.03), q(0, y + 0.39, 0.55, 1.5, 0.03, 0.04)] }), q(0, 1.68, 0.06, 2, 0.32, 1.12), zy(0.55, 2, -0.2, 0.24, 0.8, 0.24)])
boden('mehlsack', 'flour sack', 'flour sacks', (r) => [q(0, 0.02, 0, 0.5, 0.15, 0.34), ku(0, 0, 0, 0.66, 0.19, 0.46, 0, r(-0.05, 0.05))])

// nature
boden('stamm', 'trunk of a tree', 'trunks of trees', (r) => { const h = r(3.5, 6), d = r(0.25, 0.5); return [zy(0, 0, 0, d, h, d), ke(0, 0, 0, d * 1.7, d * 1.5, d * 1.7), ...reihe(3, () => { const y = r(1.4, h - 0.4), a = r(0, 6.3); return [stab([0, y, 0], [Math.cos(a) * 0.55, y + r(0.2, 0.6), Math.sin(a) * 0.3], d * 0.22)] })] })
boden('fels', 'rock', 'rocks', (r) => { const s = r(0.35, 0.9); return [ku(0, -0.08 * s, 0, s, s * r(0.6, 0.85), s * r(0.7, 1), r(-0.25, 0.25), r(0, 3), r(-0.25, 0.25)), ku(s * 0.4, 0, s * 0.15, s * 0.45, s * 0.35, s * 0.45, r(-0.4, 0.4), r(0, 3))] })
boden('wurzel', 'gnarled root', 'gnarled roots', (r) => reihe(4, (i) => { const a = i * 1.6 + r(-0.5, 0.5), m = [Math.cos(a) * 0.3, r(0.1, 0.22), Math.sin(a) * 0.3]; return [stab([0, 0.24, 0], m, 0.12), stab(m, [Math.cos(a + 0.3) * 0.65, 0.03, Math.sin(a + 0.3) * 0.65], 0.07)] }))
boden('farn', 'fern', 'ferns', (r) => reihe(9, (i) => { const a = i * 0.7 + r(-0.2, 0.2), l = r(0.35, 0.65), m = [Math.cos(a) * l * 0.55, l * r(0.7, 0.95), Math.sin(a) * l * 0.55], e = [Math.cos(a) * l, l * 0.45, Math.sin(a) * l]; return [stab([0, 0, 0], m, 0.02), stab(m, e, 0.014), ...reihe(5, (j) => { const t = (j + 1) / 6; return [q(m[0] * t + (e[0] - m[0]) * t * t, m[1] * t - 0.006, m[2] * t + (e[2] - m[2]) * t * t, 0.04, 0.012, 0.2 * (1 - t * 0.6), r(-0.3, 0.3), -a, 0)] })] }))
boden('gras', 'grass tuft', 'grass tufts', (r) => reihe(16, () => { const a = r(0, 6.3), s = r(0, 0.12), h = r(0.15, 0.4); return [stab([Math.cos(a) * s, 0, Math.sin(a) * s], [Math.cos(a) * (s + h * 0.45), h, Math.sin(a) * (s + h * 0.45)], 0.022, 'k')] }))
boden('busch', 'bush', 'bushes', (r) => haufen(r, 34, 0.45, 0.65, 0.24))
boden('ast', 'fallen branch', 'fallen branches', (r) => [stab([-0.7, 0.05, r(-0.1, 0.1)], [0.7, r(0.08, 0.2), r(-0.1, 0.1)], 0.1), stab([-0.1, 0.1, 0], [0.2, 0.3, r(0.2, 0.45)], 0.05), stab([0.25, 0.11, 0], [0.55, 0.28, r(-0.4, -0.2)], 0.04)])
/** schmal: when placing, only the trunk counts (half width), something may grow under the crown. */
const krone = (r, h, b, form) => [zy(0, 0, 0, 0.26, h * 0.5, 0.26), ...reihe(26, () => { const a = r(0, 6.3), s = b / 2 * Math.sqrt(r()), y = r(), g = r(0.7, 1.3); return [ku(Math.cos(a) * s * form(y), h * (0.35 + 0.6 * y), Math.sin(a) * s * form(y), g, g * 0.8, g)] })]
boden('baum', 'tree', 'trees', (r) => krone(r, r(6, 9), 4.5, (y) => Math.sqrt(1 - (2 * y - 1) ** 2 * 0.8)))
boden('nadelbaum', 'conifer', 'conifers', (r) => krone(r, r(9, 13), 4.5, (y) => 1 - 0.9 * y))
boden('kahlbaum', 'bare tree', 'bare trees', (r) => { const h = r(6, 8); return [zy(0, 0, 0, 0.26, h * 0.6, 0.26), ...reihe(9, () => { const a = r(0, 6.3), y = r(0.3, 0.6) * h; return [stab([0, y, 0], [Math.cos(a) * r(1, 2), y + r(1, 2.4), Math.sin(a) * r(1, 2)], 0.07)] })] })
boden('fichte', 'spruce', 'spruces', (r) => krone(r, r(9, 12), 4.5, (y) => 1 - 0.9 * y))
for (const [n, ab] of [['baum', 0.33], ['nadelbaum', 0.5], ['kahlbaum', 0.3], ['fichte', 0.05]]) Object.assign(TEILE[n], { schmal: 0.35, kroneAb: ab })
/** Box of the crown: not in the way when placing, but it is in front of figure and lens. */
const kroneVon = (def, box) => ({ min: [box.min[0], def.kroneAb * box.max[1], box.min[2]], max: box.max })
boden('pilz', 'mushroom', 'mushrooms', (r) => reihe(4, () => { const x = r(-0.14, 0.14), z = r(-0.12, 0.12), h = r(0.05, 0.13); return [zy(x, 0, z, 0.03, h, 0.03), ku(x, h - 0.02, z, h * 0.9, h * 0.45, h * 0.9)] }))

// openings and moving things. tuch: pieces of fabric that regung.js moves in the wind {art from leben.js, x, y, z (suspension, top center), b, h, ry, farbe, muster}
wandteil('zimmerfenster', 'window', 'windows', [0.85, 0.95], () => [q(0, 0, 0.012, 1.3, 1.4, 0.02), ...[-0.65, 0, 0.65].map((x) => q(x, 0, 0.04, 0.07, 1.4, 0.07)), ...[0, 0.95, 1.37].map((y) => q(0, y, 0.04, 1.37, 0.07, 0.07)), q(0, -0.06, 0.1, 1.55, 0.05, 0.22), stab([-0.9, 1.55, 0.12], [0.9, 1.55, 0.12], 0.025)])
TEILE.zimmerfenster.tuch = (r) => { const farbe = eins(r, ['#e9e4d8', '#c9b48c', '#8d9a86', '#b7a6a0']); return [-0.72, 0.72].map((x) => ({ art: 'vorhang', x, y: 1.53, z: 0.13, b: r(0.38, 0.5), h: 1.72, ry: 0, farbe, muster: 0 })) }
wandteil('zimmertuer', 'door', 'doors', [0, 0], () => [q(0, 0, 0.02, 0.92, 2.05, 0.045), q(-0.5, 0, 0.04, 0.09, 2.12, 0.08), q(0.5, 0, 0.04, 0.09, 2.12, 0.08), q(0, 2.05, 0.04, 1.09, 0.09, 0.08), ...[0.25, 1.15].flatMap((y) => [q(-0.21, y, 0.05, 0.3, 0.7, 0.02), q(0.21, y, 0.05, 0.3, 0.7, 0.02)]), ku(0.38, 1.0, 0.08, 0.06, 0.06, 0.06)])
wandteil('fahne', 'hanging flag', 'hanging flags', [3, 4.5], () => [stab([0, 0, 0.02], [0, 0.55, 0.95], 0.035), q(0, -0.06, 0.02, 0.1, 0.16, 0.04)])
TEILE.fahne.tuch = (r) => [{ art: 'waesche', x: 0, y: 0.42, z: 0.62, b: 0.55, h: r(0.9, 1.3), ry: Math.PI / 2, farbe: eins(r, ['#a33a2c', '#2f5d7c', '#d8b04a', '#e8e2d2', '#3d6b4a']), muster: Math.floor(r(0, 3)) }]
boden('bordstein', 'curb', 'curb', (r) => [q(0, 0, 0, 0.6, r(0.12, 0.15), 0.22)]); TEILE.bordstein.genau = true

export const TEILNAMEN = Object.keys(TEILE)

// ---------- Kits: basic rules streu, reihe, stapel, gruppe, wand. n: pieces per meter of width (wall) or per 10 m² (area) at dichte 0.7; z: 0 back to 1 front ----------
const R = (teil, regel, n, mehr = {}) => ({ teil, regel, n, ...mehr })
const BAU = {
  fassade: { mass: [10, 6, 1.1], wand: 'fassade', en: 'house front', regeln: [R('topfpflanze', 'streu', 0.25, { z: [0.2, 0.6] }), R('kiste', 'stapel', 0.08, { z: [0.15, 0.6] }), R('aufsteller', 'streu', 0.1, { z: [0.6, 1] }), R('laub', 'streu', 0.3, { z: [0.1, 1] }), R('papier', 'streu', 0.25, { z: [0.1, 1] })] },
  gehweg: { mass: [10, 2.8, 3], regeln: [R('bordstein', 'reihe', 1, { z: [1, 1], abstand: 0.62, immer: true }), R('poller', 'reihe', 1, { z: [0.86, 0.86], abstand: 1.6 }), R('fahrrad', 'streu', 0.7, { z: [0.05, 0.45] }), R('roller', 'streu', 0.3, { z: [0.3, 0.7] }), R('tonne', 'gruppe', 0.5, { z: [0, 0.3] }), R('saecke', 'streu', 0.6, { z: [0, 0.5] }), R('kiste', 'stapel', 0.8, { z: [0, 0.6], hoch: 3 }), R('karton', 'stapel', 0.7, { z: [0, 0.6] }), R('schild', 'streu', 0.4, { z: [0.75, 0.95] }), R('topfpflanze', 'gruppe', 0.4, { z: [0, 0.25] }), R('aufsteller', 'streu', 0.3, { z: [0.4, 0.8] }), R('hydrant', 'streu', 0.2, { z: [0.75, 0.9] }), R('gully', 'streu', 0.4, { z: [0.75, 0.95] }), R('laub', 'streu', 2.5, {}), R('papier', 'streu', 2, {})] },
  markt: { mass: [6, 2.5, 2.6], regeln: [R('marktstand', 'reihe', 1, { z: [0.3, 0.3], abstand: 2.3, immer: true }), R('kiste', 'stapel', 2.5, { z: [0.55, 1], hoch: 3 }), R('sack', 'gruppe', 1, { z: [0.55, 1] }), R('korb', 'streu', 2, { z: [0.55, 1] }), R('eimer', 'streu', 1, { z: [0.5, 1] }), R('karton', 'stapel', 1, { z: [0, 1] }), R('fass', 'streu', 0.5, { z: [0, 1] }), R('laub', 'streu', 1.5, {}), R('papier', 'streu', 1.5, {})] },
  regalwand: { mass: [5, 2.7, 1], wand: 'wand', en: 'shelving wall', regeln: [R('regal', 'reihe', 1, { z: [0.19, 0.19], abstand: 1.09, immer: true }), R('karton', 'stapel', 0.35, { z: [0.5, 1] }), R('korb', 'streu', 0.25, { z: [0.5, 1] }), R('buchstapel', 'streu', 0.3, { z: [0.5, 1] }), R('hocker', 'streu', 0.15, { z: [0.6, 1] }), R('teppich', 'streu', 0.2, { z: [0.5, 1] })] },
  kueche: { mass: [4.5, 2.7, 1.1], wand: 'wand', en: 'kitchen wall', regeln: [R('zeile', 'reihe', 1, { z: [0.3, 0.3], abstand: 1.23, immer: true }), R('haken', 'wand', 0.45, {}), R('regalbrett', 'wand', 0.8, { hoehe: [1.45, 2.1] }), R('uhr', 'wand', 0.2, {}), R('steckdose', 'wand', 0.5, { hoehe: [1.05, 1.15] }), R('bild', 'wand', 0.3, { hoehe: [1.6, 2.2] }), R('hocker', 'streu', 0.35, { z: [0.7, 1] }), R('eimer', 'streu', 0.15, { z: [0.65, 1] }), R('korb', 'streu', 0.2, { z: [0.65, 1] }), R('teppich', 'streu', 0.2, { z: [0.6, 1] })] },
  schreibtisch: { mass: [4, 2.7, 1.5], wand: 'wand', en: 'cluttered study', regeln: [R('schreibtisch', 'reihe', 1, { z: [0.27, 0.27], abstand: 1.9, immer: true }), R('pinnwand', 'wand', 0.5, {}), R('regalbrett', 'wand', 0.7, { hoehe: [1.75, 2.3] }), R('bild', 'wand', 0.8, { hoehe: [1.2, 2.3] }), R('uhr', 'wand', 0.2, {}), R('stuhl', 'streu', 0.4, { z: [0.6, 0.85] }), R('karton', 'stapel', 0.5, { z: [0.55, 1] }), R('buchstapel', 'streu', 0.6, { z: [0.55, 1] }), R('papier', 'streu', 0.6, { z: [0.5, 1] }), R('kabel_boden', 'streu', 0.3, { z: [0.5, 0.9] })] },
  bilderwand: { mass: [4.5, 2.7, 1.2], wand: 'wand', en: 'wall with pictures', regeln: [R('sideboard', 'reihe', 1, { z: [0.2, 0.2], abstand: 1.9 }), R('stehlampe', 'streu', 0.3, { z: [0.2, 0.5] }), R('bild', 'wand', 2.6, {}), R('uhr', 'wand', 0.2, {}), R('regalbrett', 'wand', 0.4, {}), R('lampe', 'wand', 0.3, { hoehe: [1.8, 2.3] }), R('steckdose', 'wand', 0.4, {}), R('topfpflanze', 'streu', 0.5, { z: [0.3, 0.8] }), R('stuhl', 'streu', 0.2, { z: [0.5, 1] }), R('teppich', 'streu', 0.25, { z: [0.6, 1] }), R('buchstapel', 'streu', 0.5, { z: [0.5, 1] }), R('kabel_boden', 'streu', 0.3, { z: [0.4, 0.8] })] },
  technik: { mass: [6, 3.2, 1.3], wand: 'wand', en: 'machine room wall with pipes', regeln: [R('rohr_quer', 'rohre', 1, {}), R('rohr_hoch', 'rohre', 1, {}), R('schrank', 'gruppe', 0.25, { z: [0.2, 0.3] }), R('konsole', 'streu', 0.25, { z: [0.45, 0.7] }), R('ventil', 'wand', 0.6, {}), R('messuhr', 'wand', 0.8, {}), R('kasten', 'wand', 0.7, {}), R('leitung', 'wand', 0.7, { hoehe: [1.9, 3] }), R('lampe', 'wand', 0.2, { hoehe: [2.3, 2.8] }), R('fass', 'gruppe', 0.2, { z: [0.4, 1] }), R('kiste', 'stapel', 0.3, { z: [0.5, 1] }), R('werkzeug', 'streu', 0.3, { z: [0.6, 1] }), R('kabel_boden', 'streu', 0.5, { z: [0.5, 1] })] },
  natur: { mass: [10, 5, 5], regeln: [R('stamm', 'streu', 1, { z: [0, 0.6] }), R('fels', 'gruppe', 0.8, {}), R('busch', 'streu', 1.2, { z: [0, 0.7] }), R('wurzel', 'streu', 0.7, {}), R('ast', 'streu', 0.8, {}), R('farn', 'gruppe', 1.4, {}), R('gras', 'gruppe', 2.5, {}), R('pilz', 'streu', 1, {}), R('laub', 'streu', 3, {})] },
  vordergrund: { mass: [3.2, 1.8, 0.8], mitte: 0.45, je: 'breite', regeln: [R('pfosten', 'streu', 0.7, {}), R('kiste', 'stapel', 0.7, { hoch: 3 }), R('topfpflanze', 'gruppe', 0.6, {}), R('gelaender', 'streu', 0.3, {}), R('farn', 'streu', 0.4, {}), R('eimer', 'streu', 0.35, {}), R('hocker', 'streu', 0.35, {}), R('sack', 'streu', 0.35, {}), R('laub', 'streu', 0.8, {})] },
  // only with "geschichten": room wall, free-standing group, things strung across a path or yard
  raumwand: { mass: [5, 2.8, 2.2], wand: 'wand', en: 'room wall', von: ['leseecke', 'buecherwand', 'aktenregal', 'werkbank_innen'], regeln: [] },
  insel: { mass: [4, 2.5, 3], von: ['esstisch', 'marktstand', 'palette'], regeln: [] },
  quer: { mass: [4.4, 5.5, 12], quer: true, regeln: [] },
  decke: { mass: [5, 2.7, 5], decke: true, regeln: [] },
  bordwand: { mass: [6, 2.6, 1], wand: 'wand', en: 'spacecraft wall', bord: true, von: ['konsolen', 'geraeteschrank', 'bordnische'], regeln: [] },
  eigen: { mass: [4, 2.5, 2], regeln: [] }
}
/** What can be strung across. */
export const QUER = ['waesche', 'kabel', 'wimpel', 'lichterkette', 'tuecher']
export const KULISSEN = Object.keys(BAU)
/** Parts that only the facade itself places: for "ohne". */
const RASTER = { fenster: ['window', 'windows'], tuer: ['door', 'doors'], laden: ['shopfront', 'shopfronts'], markise: ['awning', 'awnings'], regenrohr: ['drainpipe', 'drainpipes'], balkon: ['balcony', 'balconies'], blumenkasten: ['wooden window box', 'wooden window boxes'], laeden: ['shutters', 'shutters'], schild: null, ausleger: ['hanging sign', 'hanging signs'], ladenschild: ['shop sign', 'shop signs'], gesims: null }
delete RASTER.schild
const ROHRE = { rohr_quer: ['pipe', 'pipes'], rohr_hoch: ['vertical pipe', 'vertical pipes'] }
const NAMEN = [...new Set([...TEILNAMEN, ...Object.keys(RASTER), ...Object.keys(ROHRE)])]

// ---------- Check ----------
export const KULISSENFELDER = ['kulisse', 'mass', 'dichte', 'seed', 'teile', 'ohne', 'dazu', 'look', 'geschichten']
const REGELN = ['streu', 'reihe', 'stapel', 'gruppe', 'wand']
const zahl = (x) => typeof x === 'number' && Number.isFinite(x)
const mittel = (l) => l.reduce((a, b) => a + b, 0) / l.length
const zahlen = (a, n) => Array.isArray(a) && a.length === n && a.every(zahl)

export function pruefeKulisse(o, wo, fehler) {
  const sag = (t) => fehler.push(wo + t), k = BAU[Object.hasOwn(BAU, o.kulisse) ? o.kulisse : 'eigen']
  if (!Object.hasOwn(BAU, o.kulisse)) sag(`.kulisse: ${KULISSEN.join(' | ')}`)
  if (o.mass !== undefined && !(zahlen(o.mass, 3) && o.mass.every((x) => x >= 0.2 && x <= 60) && o.mass[0] * o.mass[2] <= 600)) sag('.mass: [width, height, depth] in meters, each 0.2 to 60, floor area at most 600 m²')
  if (o.dichte !== undefined && !(zahl(o.dichte) && o.dichte >= 0 && o.dichte <= 1)) sag('.dichte: 0 to 1')
  if (o.seed !== undefined && !(Number.isInteger(o.seed) && o.seed >= 0)) sag('.seed: whole number from 0')
  if (o.look !== undefined && !(typeof o.look === 'string' && o.look.trim())) sag('.look: text required')
  if (o.geschichten !== undefined) {
    const erlaubt = k.quer ? QUER : Object.keys(GESCHICHTEN)
    if (!Array.isArray(o.geschichten) || o.geschichten.length > 12 || o.geschichten.some((n) => !erlaubt.includes(n))) sag(`.geschichten: at most 12 of ${erlaubt.join(', ')}`)
  }
  for (const f of ['ohne', 'dazu']) {
    if (o[f] === undefined) continue
    const erlaubt = f === 'ohne' ? NAMEN : TEILNAMEN
    if (!Array.isArray(o[f]) || o[f].some((n) => !erlaubt.includes(n))) sag(`.${f}: list of ${erlaubt.join(', ')}`)
    else if (f === 'dazu' && !k.wand) for (const n of o[f]) if (TEILE[n].art === 'wand') sag(`.dazu: "${n}" hangs on a wall, this set piece ("kulisse") has none`)
  }
  if (o.teile !== undefined && !(Array.isArray(o.teile) && o.teile.length <= 30)) sag('.teile: list, at most 30')
  else for (const [i, e] of (o.teile ?? []).entries()) {
    const w = `.teile[${i}]`
    if (typeof e !== 'object' || !e) { sag(w + ': {"teil", "regel", ...}'); continue }
    for (const f of Object.keys(e)) if (!['teil', 'regel', 'anzahl', 'abstand', 'hoch', 'hoehe', 'z'].includes(f)) sag(`${w}: field "${f}" unknown (allowed: teil, regel, anzahl, abstand, hoch, hoehe, z)`)
    if (!REGELN.includes(e.regel ?? 'streu')) sag(`${w}.regel: ${REGELN.join(' | ')}`)
    if (e.regel === 'wand' && !k.wand) sag(w + '.regel: "wand" needs a wall set piece (' + KULISSEN.filter((n) => BAU[n].wand).join(', ') + ')')
    if (e.anzahl !== undefined && !(Number.isInteger(e.anzahl) && e.anzahl >= 1 && e.anzahl <= 300)) sag(w + '.anzahl: 1 to 300')
    if (e.abstand !== undefined && !(zahl(e.abstand) && e.abstand >= 0.05)) sag(w + '.abstand: meters from 0.05')
    if (e.hoch !== undefined && !(Number.isInteger(e.hoch) && e.hoch >= 1 && e.hoch <= 8)) sag(w + '.hoch: 1 to 8')
    for (const f of ['hoehe', 'z']) if (e[f] !== undefined && !(zahlen(e[f], 2) && e[f][0] <= e[f][1] && e[f][0] >= 0 && (f !== 'z' || e[f][1] <= 1))) sag(`${w}.${f}: [von, bis]${f === 'z' ? ' between 0 and 1' : ' in meters'}`)
    if (typeof e.teil === 'string') {
      if (!TEILNAMEN.includes(e.teil)) sag(`${w}.teil: "${e.teil}" does not exist (${TEILNAMEN.join(', ')})`)
    } else if (!(e.teil && typeof e.teil.name === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(e.teil.name) && Array.isArray(e.teil.formen) && e.teil.formen.length && e.teil.formen.length <= 60
      && (e.teil.text === undefined || (typeof e.teil.text === 'string' && e.teil.text.trim())) && Object.keys(e.teil).every((f) => ['name', 'text', 'formen'].includes(f))
      && e.teil.formen.every((p) => Array.isArray(p) && Object.hasOwn(GRUND, p[0]) && (p.length === 7 || p.length === 10) && p.slice(1).every(zahl) && p.slice(4, 7).every((x) => x > 0 && x <= 20) && p.slice(1, 4).every((x) => Math.abs(x) <= 20))))
      sag(`${w}.teil: name of a part or {"name", "text" (English), "formen": [[art, x, y, z, breit, hoch, tief, rx, ry, rz], ...]} with art ${Object.keys(GRUND).join(' | ')}, y = bottom edge, rotation in degrees optional`)
  }
  return { kulisse: o.kulisse, mass: o.mass ?? (o.kulisse === 'eigen' ? eigenMass(o.teile) : null) ?? k.mass, dichte: o.dichte ?? 0.7, ...Object.fromEntries(['seed', 'teile', 'ohne', 'dazu', 'geschichten'].filter((f) => o[f] !== undefined).map((f) => [f, o[f]])) }
}

// ---------- Build ----------
const eigenes = (t) => { const en = t.text ?? t.name.replaceAll('_', ' '); return { en: [en, en], art: 'boden', f: () => t.formen.map(([art, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0]) => [GRUND[art], x, y + h / 2, z, w, h, d, rx * RAD, ry * RAD, rz * RAD]) } }
const einmal = (e) => e.regel === undefined && e.anzahl === undefined
/** Without "mass", a set made of one-off own parts is as large as these, so that the camera frames the thing and not the empty space around it. */
function eigenMass(teile) {
  if (!Array.isArray(teile) || !teile.length || !teile.every((e) => e && einmal(e) && Array.isArray(e.teil?.formen) && e.teil.formen.every((p) => Array.isArray(p) && Object.hasOwn(GRUND, p[0]) && p.slice(1).every(zahl)))) return null
  const { min, max } = kasten(teile.flatMap((e) => eigenes(e.teil).f())); return [0, 1, 2].map((i) => Math.max(0.2, i === 1 ? max[1] : 2 * Math.max(max[i], -min[i])))
}
/** Axis-aligned box around basic shapes. */
export function kasten(formen) { // rotation YXZ as on the stage: this way "ry" turns a part without distorting it
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const [, x, y, z, w, h, d, rx, ry, rz] of formen) {
    const [a, b, c, e, f, g] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)]
    const m = [[c * f + e * g * b, e * f * b - c * g, a * e], [a * g, a * f, -b], [c * g * b - e * f, e * g + c * f * b, a * c]]
    for (let i = 0; i < 3; i++) {
      const halb = (Math.abs(m[i][0]) * w + Math.abs(m[i][1]) * h + Math.abs(m[i][2]) * d) / 2, p = [x, y, z][i]
      min[i] = Math.min(min[i], p - halb); max[i] = Math.max(max[i], p + halb)
    }
  }
  return { min, max }
}
export const schneidet = (a, b, luft = 0.012) => [0, 1, 2].every((i) => a.min[i] < b.max[i] - luft && b.min[i] < a.max[i] - luft)

function wuerfel(...namen) {
  let n = 0; const s = saat(namen[0], namen.slice(1).join('/'))
  return (a = 0, b = 1) => a + zufall(s, n++) * (b - a)
}

/** All parts of a set: [{name, en, formen, box, auf (index of the carrier), fest, grau}]. Same seed, same list. */
export function baue(o, seed = 1) {
  const bau = BAU[o.kulisse], [W, H, T] = o.mass.map((x, i) => o.kulisse !== 'eigen' ? x : Math.max(x, ...(o.teile ?? []).filter((e) => e.teil?.formen).map((e) => { const { min, max } = kasten(eigenes(e.teil).f()); return max[i] - min[i] + 0.02 }))), dichte = o.dichte, faktor = dichte / 0.7, ohne = new Set(o.ohne), da = []
  const z0 = bau.wand ? 0 : -T / 2 // wall kits: z from the wall surface, areas: around the center
  const passt = (box, ...ausser) => box.min[0] >= -W / 2 - 0.02 && box.max[0] <= W / 2 + 0.02 && box.max[2] <= z0 + T + 0.12 && (!bau.wand || box.min[2] >= -0.01) && !da.some((t, i) => !ausser.includes(i) && !t.wandstueck && schneidet(t.box, box))
  const setze = (name, en, formen, { auf = null, fest = false, wandstueck = false, box = kasten(formen), grau, tuch, bestellt, oeffnung, feld } = {}) => da.push({ name, en, formen, box, auf, fest, wandstueck, grau, ...(feld === undefined ? {} : { feld }), ...(tuch ? { tuch } : {}), ...(bestellt ? { bestellt } : {}), ...(oeffnung ? { oeffnung } : {}) }) - 1
  /** Bring a part to its place and rotation. */
  const lege = (formen, [x, y, z], dreh = 0, mass = 1) => { const c = Math.cos(dreh), s = Math.sin(dreh); return formen.map(([art, px, py, pz, w, h, d, rx, ry, rz, ...ding]) => [art, x + (px * c + pz * s) * mass, y + py * mass, z + (pz * c - px * s) * mass, w * mass, h * mass, d * mass, rx, ry + dreh, rz, ...ding]) }

  // ----- Walls -----
  const zellen = [], wandBei = (x, y) => zellen.find((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1)?.i ?? null
  /** unter: what may lie below (the opening it hangs above). */
  const haenge = (name, en, formen, ort, traeger = wandBei(ort[0], Math.min(H - 0.01, Math.max(0, ort[1]))), unter, tuch) => {
    if (traeger === null || ohne.has(name)) return null
    const f = lege(formen, ort), box = kasten(f)
    return passt(box, traeger, unter) && box.min[1] >= -0.01 && box.max[1] <= H + 0.6 ? setze(name, en, f, { auf: traeger, box, tuch }) : null
  }
  if (bau.wand === 'wand') {
    const n = Math.max(1, Math.round(W / 1.4)), b = W / n
    for (let i = 0; i < n; i++) { const x = -W / 2 + (i + 0.5) * b; zellen.push({ x0: x - b / 2, x1: x + b / 2, y0: 0, y1: H, i: setze('wand', null, [q(x, 0, -0.07, b, H, 0.14), q(x, 0, 0.01, b, 0.1, 0.02)], { fest: true, wandstueck: true, grau: 0.5 }) }) }
  }
  if (bau.wand === 'fassade') fassade()
  function fassade() {
    const r = wuerfel(seed, 'fassade'), etagen = Math.max(1, Math.round(H / 3)), eh = H / etagen, n = Math.max(1, Math.round(W / 1.9))
    const roh = Array.from({ length: n }, () => r(0.8, 1.2)), summe = roh.reduce((a, b) => a + b, 0), breit = roh.map((x) => x * W / summe)
    const tuerBei = Math.floor(r(0, n)), tief = 0.45
    let x0 = -W / 2
    const achsen = breit.map((b) => { const a = { x: x0 + b / 2, b }; x0 += b; return a })
    for (let e = 0; e < etagen; e++) for (const [i, { x, b }] of achsen.entries()) {
      const c = wuerfel(seed, 'zelle', e, i), y = e * eh
      let art = e ? (c() < 0.22 * faktor && b > 1.3 ? 'balkon' : 'fenster') : i === tuerBei ? 'tuer' : c() < 0.55 && b > 1.4 ? 'laden' : c() < 0.8 ? 'fenster' : 'blind'
      if (ohne.has('laden') && art === 'laden') art = 'fenster'
      if (ohne.has('balkon') && art === 'balkon') art = 'fenster'
      if (ohne.has('tuer') && art === 'tuer') art = 'fenster'
      if (ohne.has('fenster') && (art === 'fenster' || art === 'balkon')) art = 'blind' // last: the substitute for door and shop is dropped too
      const ow = art === 'laden' ? b - 0.34 : art === 'tuer' ? Math.min(1.1, b - 0.4) : art === 'balkon' ? Math.min(1, b * 0.6) : art === 'blind' ? 0 : Math.min(1.25, b * c(0.52, 0.66))
      const oy = art === 'fenster' ? eh * 0.3 : art === 'laden' ? 0.35 : art === 'balkon' ? 0.14 : 0
      const oh = art === 'fenster' ? eh * c(0.48, 0.56) : art === 'laden' ? Math.min(2.0, eh - 0.6) : art === 'blind' ? 0 : Math.min(2.25, eh - 0.45)
      const l = (b - ow) / 2, wand = [q(x - b / 2 + l / 2, y, -tief / 2, l, eh, tief), q(x + b / 2 - l / 2, y, -tief / 2, l, eh, tief)]
      if (ow) wand.push(q(x, y + oy + oh, -tief / 2, ow, eh - oy - oh, tief))
      if (oy > 0) wand.push(q(x, y, -tief / 2, ow, oy, tief))
      if (!ow) wand.length = 0, wand.push(q(x, y, -tief / 2, b, eh, tief))
      const box = kasten(wand)
      if (!ohne.has('gesims')) wand.push(q(x, y + eh - 0.14, 0.09, b, 0.14, 0.18), q(x, y + eh - 0.2, 0.04, b, 0.06, 0.08))
      if (!e && !ohne.has('gesims')) wand.push(q(x - b / 2 + l / 2, 0, 0.035, l, 0.5, 0.07), q(x + b / 2 - l / 2, 0, 0.035, l, 0.5, 0.07))
      const zi = setze('wand', null, wand, { fest: true, wandstueck: true, box, grau: 0.5, feld: i })
      const zelle = { x0: x - b / 2, x1: x + b / 2, y0: y, y1: y + eh, i: zi, art, x, ow, oy: y + oy, oh, e, b }
      zellen.push(zelle)
      if (!ow) continue
      // opening: back face deep in the reveal, frame and glazing bars in front of it
      const u = y + oy, hinten = -tief + 0.04, f = [q(x, u, hinten - 0.02, ow, oh, 0.04)], rahmen = (z, d, s) => f.push(q(x - ow / 2 + s / 2, u, z, s, oh, d), q(x + ow / 2 - s / 2, u, z, s, oh, d), q(x, u + oh - s, z, ow - 2 * s, s, d), q(x, u, z, ow - 2 * s, s, d))
      rahmen(-0.3, 0.1, 0.08)
      if (art === 'tuer') {
        f.push(q(x, u, -0.34, ow - 0.14, oh - 0.45, 0.06), q(x - ow * 0.2, u + 0.25, -0.29, ow * 0.28, 0.6, 0.04), q(x + ow * 0.2, u + 0.25, -0.29, ow * 0.28, 0.6, 0.04), q(x, u + 1.05, -0.29, ow * 0.7, 0.7, 0.04), ku(x + ow * 0.3, u + 1.0, -0.28, 0.08, 0.08, 0.08), q(x, u + oh - 0.45, -0.28, ow - 0.14, 0.08, 0.1), q(x, y, 0.1, ow + 0.3, 0.09, 0.2))
      } else if (art === 'laden') {
        const teile = Math.max(2, Math.round(ow / 0.7))
        for (let k = 1; k < teile; k++) f.push(q(x - ow / 2 + k * ow / teile, u, -0.28, 0.06, oh, 0.08))
        f.push(q(x, u + oh - 0.4, -0.28, ow, 0.06, 0.08), q(x, y, 0.06, ow + 0.12, oy, 0.12), q(x, u, 0.08, ow + 0.1, 0.05, 0.16))
        for (let k = 0; k < teile * 2; k++) { const px = x - ow / 2 + (k + 0.5) * ow / teile / 2, h = c(0.25, 0.8); const gw = ow / teile / 2 * 0.7; f.push(q(px, u, -0.36, gw, h * 0.5, 0.1), c() < 0.5 ? zy(px, u + h * 0.5, -0.36, 0.1, h * 0.45, 0.1) : q(px, u + h * 0.5, -0.36, gw * 0.6, h * 0.3, 0.08)) }
      } else {
        f.push(q(x, u, -0.33, 0.055, oh, 0.05))
        const quer = c() < 0.5 ? [0.68] : c() < 0.5 ? [0.35, 0.68] : [0.5]
        for (const s of quer) f.push(q(x, u + oh * s, -0.33, ow, 0.05, 0.05))
        if (art === 'fenster') f.push(q(x, u - 0.09, 0.04, ow + 0.22, 0.09, 0.2), q(x, u + oh, 0.05, ow + 0.2, 0.14, 0.1))
        if (c() < 0.35) f.push(q(x - ow * 0.22, u + oh * 0.45, -0.37, ow * 0.42, oh * 0.53, 0.04)) // half lowered
      }
      const name = art === 'laden' ? 'laden' : art === 'tuer' ? 'tuer' : 'fenster'
      const fi = zelle.offen = setze(name, RASTER[name], f, { auf: zi, oeffnung: true })
      if (art === 'balkon') {
        const bw = b - 0.36, p = Math.min(T - 0.05, 0.85)
        haenge('balkon', RASTER.balkon, [q(0, 0, p / 2, bw, 0.14, p), q(0, 1.05, p - 0.03, bw, 0.06, 0.06), ...[-1, 1].flatMap((s) => [q(s * (bw / 2 - 0.02), 1.05, p / 2, 0.04, 0.06, p), q(s * (bw / 2 - 0.02), 0.14, p - 0.03, 0.05, 0.92, 0.05)]), ...reihe(Math.floor(bw / 0.13), (k) => [q(-bw / 2 + 0.1 + k * 0.13, 0.14, p - 0.03, 0.025, 0.92, 0.025)]), q(-bw * 0.35, -0.2, 0.15, 0.07, 0.2, 0.3), q(bw * 0.35, -0.2, 0.15, 0.07, 0.2, 0.3), ...gruen(c, bw * 0.12, bw * 0.6, 0.14, p * 0.72, p, () => haufen(c, 8, 0.14, 0.3, 0.18).map((h) => (h[1] += bw * 0.28, h[2] += 0.14, h[3] += p * 0.55, h)))], [x, y, 0], zi, fi)
      }
      if (art === 'fenster' && e && c() < 0.45 * faktor) haenge('blumenkasten', RASTER.blumenkasten, [q(0, 0, 0.24, ow, 0.18, 0.2), q(-ow * 0.4, 0, 0.07, 0.04, 0.04, 0.16), q(ow * 0.4, 0, 0.07, 0.04, 0.04, 0.16), ...gruen(c, 0, ow * 0.9, 0.16, 0.24, 0.34, () => reihe(9, (k) => [ku(-ow * 0.42 + k * ow * 0.105, 0.14 + c(0, 0.07), 0.24 + c(-0.03, 0.03), 0.15, c(0.13, 0.24), 0.15)]))], [x, u - 0.3, 0], fi)
      if (art === 'fenster' && c() < 0.22 * faktor) haenge('laeden', RASTER.laeden, [-1, 1].flatMap((s) => { const lw = Math.min((b - ow) / 2 - 0.1, ow / 2); return lw < 0.15 ? [q(s * ow / 2, 0, 0.11, 0.04, oh, 0.04)] : [q(s * (ow / 2 + lw / 2 + 0.06), 0, 0.06, lw, oh, 0.06), ...reihe(8, (k) => [q(s * (ow / 2 + lw / 2 + 0.06), 0.08 + k * (oh - 0.16) / 8, 0.1, lw - 0.08, 0.05, 0.035, 0.5)])] }), [x, u, 0], fi)
    }
    // what hangs on the facade: first pipes, then shop, then small parts in the gaps
    for (let i = 1; i < n; i += 1) {
      const c = wuerfel(seed, 'rohr', i), x = achsen[i].x - achsen[i].b / 2
      if (ohne.has('regenrohr') || c() > 0.65 * faktor) continue
      const f = [zy(x, 0, 0.21, 0.14, H, 0.14), stab([x, 0.3, 0.21], [x, 0.02, 0.4], 0.14), napf(x, H - 0.25, 0.22, 0.28, 0.3, 0.28), ...reihe(Math.ceil(H / 1.2), (k) => [q(x, 0.5 + k * 1.2, 0.11, 0.2, 0.07, 0.22)])]
      const box = kasten(f); if (passt(box) && box.max[1] <= H + 0.2) setze('regenrohr', RASTER.regenrohr, f, { auf: wandBei(x + 0.01, 0.1), box })
    }
    for (const z of zellen.filter((z) => z.art === 'laden' || z.art === 'tuer')) {
      const c = wuerfel(seed, 'front', z.x0), laden = z.art === 'laden', w = z.ow + 0.06, p = Math.min(T - 0.02, c(0.8, 1.1)), oben = z.oy + z.oh
      if (c() < (laden ? 0.75 : 0.25) * faktor) haenge('markise', RASTER.markise, [q(0, 0.2, p / 2 + 0.03, w, 0.06, Math.hypot(p, 0.34), Math.atan2(0.34, p)), stab([-w / 2 + 0.03, -0.45, 0.03], [-w / 2 + 0.03, 0.05, p], 0.035), stab([w / 2 - 0.03, -0.45, 0.03], [w / 2 - 0.03, 0.05, p], 0.035)], [z.x, oben - 0.2, 0], z.i, z.offen, [{ art: 'volant', x: z.x, y: oben - 0.16, z: p + 0.01, b: w, h: c(0.2, 0.32), ry: 0, farbe: ['#b9402f', '#2f5f52', '#d9cfb8', '#36506e', '#c08a3e'][Math.floor(c(0, 5))], muster: c() < 0.6 ? 1 : 0 }])
      if (laden) haenge('ladenschild', RASTER.ladenschild, [q(0, 0, 0.24, w, 0.34, 0.1), ...reihe(Math.floor(w / 0.17), (k) => [q(-w / 2 + 0.12 + k * 0.17, 0.08, 0.3, c(0.07, 0.13), 0.18, 0.03)]), q(-w / 2 + 0.1, 0.1, 0.1, 0.05, 0.1, 0.2), q(w / 2 - 0.1, 0.1, 0.1, 0.05, 0.1, 0.2)], [z.x, oben + 0.22, 0], z.i, z.offen)
    }
    for (let i = 0; i <= n; i++) {
      const c = wuerfel(seed, 'pfeiler', i), x = Math.max(-W / 2 + 0.12, Math.min(W / 2 - 0.12, i < n ? achsen[i].x - achsen[i].b / 2 : W / 2))
      const p = Math.min(T - 0.05, 0.75)
      if (c() < 0.45 * faktor) haenge('ausleger', RASTER.ausleger, [q(0, 0.5, p / 2, 0.05, 0.05, p), q(0, 0, p * 0.6, 0.09, 0.45, p * 0.65), q(0, 0.45, p * 0.45, 0.02, 0.07, 0.02), q(0, 0.45, p * 0.75, 0.02, 0.07, 0.02), q(0, 0.4, 0.02, 0.12, 0.25, 0.04)], [x, c(2.35, 2.6), 0])
      for (const [name, wie, von, bis] of [['lampe', 0.35, 1.95, 2.2], ['kasten', 0.3, 0.8, 1.4], ['plakat', 0.25, 0.9, 1.1]]) if (c() < wie * faktor) haenge(name, TEILE[name].en, stueck(TEILE[name], c), [x + (name === 'plakat' ? c(-0.2, 0.2) : 0), c(von, bis), 0])
    }
    for (const z of zellen) {
      const c = wuerfel(seed, 'mehr', z.i)
      if (z.art === 'blind') for (let k = 0; k < 4; k++) if (c() < 0.7 * faktor) { const name = c() < 0.6 ? 'plakat' : 'kasten'; haenge(name, TEILE[name].en, stueck(TEILE[name], c), [z.x + c(-0.35, 0.35), c(0.8, 1.3), 0]) }
      if (z.e && c() < 0.4 * faktor) haenge('klima', TEILE.klima.en, stueck(TEILE.klima, c), [z.x + (c() < 0.6 ? c(-0.15, 0.15) : c(-1, 1) * z.b / 2), z.y0 + 0.18, 0])
      if (c() < 0.7 * faktor) haenge('leitung', TEILE.leitung.en, lege(TEILE.leitung.f(c), [0, 0, 0], 0).map((p) => p), [z.x, z.y1 - c(0.42, 0.6), 0])
    }
  }

  // ----- Stories -----
  /** Model, kind or part as shapes with foot on y = 0, plus the shelves [y, x0, x1, z0, z1, frei] in the axes of the set. */
  const nimm = (wort, r) => {
    const name = KURZ[wort] ?? wort, wahl = DINGE[name] ? [name] : modelle(name)
    if (wahl.length) {
      const d = eins(r, wahl), D = DINGE[d], f = dingForm(d); if (D.platz === 'decke') f[2] = D.mass[1] / 2
      return { name, en: D.en, formen: [f], flaechen: (D.flaechen ?? []).map(([y, x0, x1, z0, z1, frei]) => [y, -x1, -x0, -z1, -z0, frei]), weich: D.hart === false || D.platz === 'flach', pflanze: !!D.biegt && D.biegt !== 'lampe' }
    }
    const def = TEILE[name]; if (!def) return null // model not in stock
    return { name, en: def.en, formen: def.art === 'wand' ? def.f(r) : forme(def, r), flaechen: (def.ablagen?.(r) ?? []).map((a) => [a.y, a.x0, a.x1, a.z - 0.1, a.z + 0.1, a.hoch]), weich: def.art === 'flach', tuch: def.tuch?.(r) }
  }
  const drehe = (x, z, w) => [x * Math.cos(w) + z * Math.sin(w), z * Math.cos(w) - x * Math.sin(w)]
  const legeTuch = (tuch, [x, y, z], w = 0, m = 1) => tuch?.map((t) => { const [a, b] = drehe(t.x * m, t.z * m, w); return { ...t, x: x + a, y: y + t.y * m, z: z + b, b: t.b * m, h: t.h * m, ry: t.ry + w } })
  /** Top surface of a carrier at position x. */
  const oben = (t, x) => { const f = t.ding.flaechen.filter(([, x0, x1]) => x >= x0 - 0.1 && x <= x1 + 0.1).at(-1); return f ? t.y + f[0] * t.m : da[t.idx].box.max[1] }
  /** Places a group around the point mx, mz. Whatever has no room is simply missing. */
  function erzaehle(geschichte, mx, mz, r) {
    let boden = null, letzt = null // {idx, x, y, z, w: rotation, m: size, ding}
    for (const e of lies(GESCHICHTEN[geschichte][2])) {
      if (e.wie === 'fach') { if (boden) faecher(boden, e.liste, r); continue }
      if ((e.oft < 1 && r() > e.oft * faktor) || ohne.has(e.name)) { if (e.wie === 'boden') boden = letzt = null; continue }
      if (e.wie === 'wand') { const d = nimm(e.name, r); if (d) haenge(d.name, d.en, d.formen, [mx + e.x, e.z, 0], undefined, undefined, legeTuch(d.tuch, [mx + e.x, e.z, 0])); continue }
      if (e.wie === 'in') { if (letzt) for (let k = 0; k < e.anzahl; k++) hinein(letzt, e, k, r); continue }
      if (e.wie !== 'boden' && !boden) continue
      const w = (e.dreh + r(-3, 3)) * RAD, amBoden = e.wie === 'boden'
      let traeger = null
      for (let k = 0; k < e.stapel; k++) {
        const d = nimm(e.name, r); if (!d || (k && r() > 0.55 + 0.45 * dichte)) break
        const m = e.mass * (d.flaechen.length ? 1 : r(0.96, 1.05)), platt = d.weich && amBoden
        let x, y, z, auf = null
        if (traeger) { x = traeger.x + r(-0.03, 0.03); z = traeger.z + r(-0.03, 0.03); y = da[traeger.idx].box.max[1]; auf = traeger.idx; if (y > H - 0.4) break }
        else if (amBoden) { x = mx + e.x + r(-0.04, 0.04); y = 0; z = z0 + mz + e.z + r(-0.03, 0.03) }
        else { const [a, b] = drehe(e.x * boden.m, e.z * boden.m, boden.w); x = boden.x + a; z = boden.z + b; auf = boden.idx; y = e.wie === 'auf_sitz' ? 0.6 * da[boden.idx].box.max[1] : oben(boden, e.x) }
        const stamm = TEILE[d.name]?.schmal, f0 = e.lehnt ? d.formen.map((p) => p.map((v, i) => i === 7 ? v - e.lehnt * RAD : v)) : d.formen, tief = kasten(f0).min[1]
        let f = lege(f0, [x, y - tief * m, z], w + (k ? r(-0.12, 0.12) : 0), m), box = kasten(f)
        const krone = stamm ? kroneVon(TEILE[d.name], box) : null
        if (stamm) box = { min: [x - stamm, 0, z - stamm], max: [x + stamm, box.max[1], z + stamm] }
        if (bau.wand && box.min[2] < 0.005) { const s = 0.005 - box.min[2]; z += s; f = lege(f, [0, 0, s]); box = kasten(f) }
        const frei = platt ? box.min[0] >= -W / 2 && box.max[0] <= W / 2 : passt(box, auf, ...da.flatMap((t, i) => t.weich ? [i] : []))
        if (!frei) { if (amBoden && !k) boden = letzt = null; break }
        const idx = setze(d.name, d.en, f, { auf, box, tuch: legeTuch(d.tuch, [x, y, z], w, m) }); da[idx].weich = platt; if (krone) da[idx].krone = krone
        traeger = letzt = { idx, x, y, z, w, m, ding: d }
        if (amBoden) boden = traeger
      }
      if (amBoden) for (let k = 1; k < e.anzahl; k++) { // loosely beside: weeds, grass
        const d = nimm(e.name, r); if (!d) break
        const idx = setze(d.name, d.en, lege(d.formen, [mx + e.x + r(-0.35, 0.35), 0, Math.max(z0 + 0.06, z0 + mz + e.z + r(-0.12, 0.3))], r(-3.1, 3.1), e.mass * r(0.7, 1.25))); da[idx].weich = true
      }
    }
  }
  /** In crate, basket or tub: fruit in layers, plants into the soil. */
  function hinein(t, e, k, r) {
    const d = nimm(e.name, r); if (!d) return
    const p = d.formen[0]; if (DINGE[p[10]]?.art === 'frucht_rund' && p[5] > 1.3 * Math.max(p[4], p[6])) { p[7] = Math.PI / 2; p[2] = p[6] / 2 } // elongated fruit lie down, they do not stand on their tip
    const [, , , , B, HH, TT] = t.ding.formen[0], b = B * t.m, h = HH * t.m, tt = TT * t.m, m = e.mass * (d.pflanze ? r(0.85, 1.15) : r(0.8, 1)), g = Math.max(p[4], p[6], p[7] ? p[5] : 0, ...(d.pflanze ? [] : modelle(KURZ[e.name] ?? e.name).map((n) => Math.max(DINGE[n].mass[0], DINGE[n].mass[2])))) * e.mass // one grid for all, even if the fruit differ in size
    let x, y, z
    if (d.pflanze) { x = r(-0.4, 0.4) * b; z = r(-0.3, 0.3) * tt; y = 0.8 * h }
    else {
      const nx = Math.max(1, Math.floor(0.84 * b / g)), nz = Math.max(1, Math.floor(0.84 * tt / g)); let lage = 0, i = k, ax = nx, az = nz
      while (i >= ax * az) { i -= ax * az; lage++; ax = Math.max(1, nx - lage % 2); az = Math.max(1, nz - lage % 2) } // every second layer lies in the hollows of the one below
      x = (i % ax - (ax - 1) / 2) * 0.84 * b / nx + r(-0.03, 0.03) * g; z = (Math.floor(i / ax) - (az - 1) / 2) * 0.84 * tt / nz + r(-0.03, 0.03) * g; y = Math.max(0.12 * h, h - 1.6 * g) + lage * (nx > 1 && nz > 1 ? 0.72 : 1) * g
    }
    const [a, c] = drehe(x, z, t.w); setze(d.name, d.en, lege(d.formen, [t.x + a, t.y + y, t.z + c], r(-3.1, 3.1), m), { auf: t.idx })
  }
  function faecher(t, liste, r) {
    for (const [y, x0, x1, za, zb, frei] of t.ding.flaechen) {
      let x = x0 + r(0, 0.08), neben = null
      while (x < x1 - 0.06) {
        const d = nimm(eins(r, liste), r); if (!d) { x += 0.1; continue }
        const k = kasten(d.formen), b = k.max[0] - k.min[0], tief = k.max[2] - k.min[2], quer = tief > zb - za + 0.1 && b <= zb - za + 0.1, breit = quer ? tief : b
        if (r() < 0.45 + 0.5 * dichte && x + breit <= x1 + 0.02 && k.max[1] <= frei && !ohne.has(d.name)) {
          const [a, c] = drehe((x + breit / 2) * t.m, (za + zb) / 2 * t.m, t.w)
          const f = lege(d.formen, [t.x + a, t.y + y * t.m, t.z + c], t.w + (quer ? Math.PI / 2 : 0) + r(-0.12, 0.12)), box = kasten(f); if (neben && schneidet(neben, box)) { x += 0.03; continue } // placed at a slant, it sticks into the neighboring thing
          setze(d.name, d.en, f, { auf: t.idx, box }); neben = box; x += breit + (r() < 0.75 ? r(0.005, 0.05) : r(0.08, 0.25))
        } else x += r(0.06, 0.2)
      }
    }
  }
  /** Room a group needs on the floor: [from, to] around its center. */
  const spanne = (g) => {
    const xs = lies(GESCHICHTEN[g][2]).filter((e) => e.wie === 'boden').flatMap((e) => { const d = nimm(e.name, wuerfel(seed, 'spanne', e.name)); if (!d) return []; const { min, max } = kasten(d.formen), b = (max[0] - min[0]) * e.mass / 2; return [e.x - b, e.x + b] })
    return xs.length ? [Math.min(...xs), Math.max(...xs)] : [-0.6, 0.6]
  }
  /** Groups side by side against the wall, with uneven gaps, doors stay free. */
  function erzaehleAlle(liste) {
    const r = wuerfel(seed, 'geschichten'), tueren = zellen.filter((z) => z.art === 'tuer').map((z) => [z.x - z.ow / 2 - 0.12, z.x + z.ow / 2 + 0.12]), breiten = liste.map((g) => [g, ...spanne(g)]), rest = Math.max(0, W - breiten.reduce((s, [, a, b]) => s + b - a, 0) - tueren.reduce((s, [a, b]) => s + b - a, 0))
    let x = -W / 2 + rest / (breiten.length + 1) * r(0.2, 1.2)
    for (const [g, a, b] of breiten) {
      for (const [ta, tb] of tueren) if (x < tb && x + b - a > ta) x = tb
      if (x + b - a > W / 2 + 0.6) { const frei = W / 2 - (b - a); if (frei < Math.max(-W / 2, x - 1) || tueren.some(([ta, tb]) => frei < tb && frei + b - a > ta)) continue; x = frei }
      erzaehle(g, x - a, 0, wuerfel(seed, 'geschichte', g)); x += b - a + rest / (breiten.length + 1) * r(0.5, 1.5) + 0.05
    }
  }
  /** Lines across the path: x from wall to wall, one every few meters. */
  function spanneQuer(liste) {
    const EN = { waesche: ['washing line', 'washing lines'], kabel: ['overhead cable', 'overhead cables'], wimpel: ['string of bunting', 'strings of bunting'], lichterkette: ['string of lights', 'strings of lights'], tuecher: ['cloth awning', 'cloth awnings'] }
    const n = Math.max(liste.length, Math.round(T / 3 * faktor))
    for (let i = 0; i < n; i++) {
      const art = liste[i % liste.length], r = wuerfel(seed, 'quer', art, i), z = -T / 2 + (i + r(0.25, 0.75)) * T / n, y = H * r(0.62, 0.98), schraeg = art === 'kabel' ? r(-1.2, 1.2) : r(-0.35, 0.35), ry = -Math.atan2(schraeg, W), schief = r(-0.4, 0.4), durch = W * (art === 'kabel' ? r(0.03, 0.07) : r(0.02, 0.04)), d = art === 'kabel' ? r(0.018, 0.035) : 0.012
      const p = (u) => [(u - 0.5) * W, y + schief * u - 4 * durch * u * (1 - u), z + schraeg * u], formen = reihe(10, (k) => [stab(p(k / 10), p((k + 1) / 10), d)]), tuch = []
      const haengt = (x, b, h, farbe, muster, schnitt) => { const [a, c, e] = p(x / W); tuch.push({ art: 'waesche', x: a, y: c, z: e, b, h, ry, farbe, muster, schnitt }) }
      if (art === 'waesche') {
        const ton = eins(r, [['#e9e6df', '#cfd9e4', '#e9e6df', '#b9c6d2'], ['#e8e3d6', '#a8433a', '#31475f', '#d9c7a0'], ['#f0ede6', '#7d94a8', '#c98f5a', '#5d6f5a'], ['#dfe4e6', '#20262e', '#8a3b46', '#e6dcc4']])
        for (let x = r(0.08, 0.16) * W; x < 0.9 * W;) {
          const klein = r() < 0.3, b = klein ? r(0.12, 0.2) : r() < 0.65 ? r(0.42, 0.65) : r(0.8, 1.3), h = klein ? r(0.25, 0.35) : b > 0.75 ? r(0.8, 1.2) : r(0.55, 0.85)
          if (x + b > 0.92 * W) break
          if (r() < 0.55 + 0.4 * dichte) haengt(x + b / 2, b, h, eins(r, ton), r() < 0.7 ? 0 : Math.floor(r(1, 4)), klein ? 'tuch' : b < 0.7 ? eins(r, ['hemd', 'hose', 'tuch']) : 'tuch')
          x += b + r(0.04, klein ? 0.1 : 0.3)
        }
      } else if (art === 'wimpel') for (let k = 0, zahl = Math.floor(W / 0.32); k < zahl; k++) haengt((k + 0.5) / zahl * W, 0.24, 0.32, ['#b8352c', '#e3b23c', '#2f6f8f', '#3f7d4e', '#e9e2d0'][k % 5], 0, 'wimpel')
      else if (art === 'tuecher') haengt(W / 2, 0.62 * W, r(1.2, 1.9), eins(r, ['#d9cdb0', '#c7654a', '#e4ddc9', '#6f8f94']), Math.floor(r(0, 3)), 'tuch')
      else if (art === 'lichterkette') for (let x = 0.45; x < W - 0.2; x += 0.45) { const [a, c, e] = p(x / W); formen.push(['o', a, c - 0.06, e, 0.07, 0.09, 0.07, 0, 0, 0]) }
      const box = kasten([...formen, ...tuch.map((t) => q(t.x, t.y - t.h, t.z, t.b, t.h, 0.1))])
      if (passt(box, null)) da[setze(art, EN[art], formen, { box, tuch })].fest = true // hangs between the walls, not on the floor
    }
  }
  if (bau.bord) { // ribs, recessed panels, grab bars and light strips in a fixed grid
    const n = Math.max(1, Math.round(W / 1.4)), b = W / n
    for (let i = 0; i < n; i++) { const r = wuerfel(seed, 'bord', i), x = -W / 2 + (i + 0.5) * b, h2 = H * r(0.42, 0.55), feld = (y, h, tief) => [q(x, y, tief / 2, b - 0.22, h, tief), q(x, y + 0.07, tief + 0.01, b - 0.4, h - 0.14, 0.02), ...[-1, 1].flatMap((s) => [ku(x + s * (b / 2 - 0.16), y + 0.05, tief, 0.03, 0.03, 0.03), ku(x + s * (b / 2 - 0.16), y + h - 0.08, tief, 0.03, 0.03, 0.03)])]
      setze('bordfeld', ['spacecraft wall panel', 'spacecraft wall panels'], [q(x - b / 2, 0, 0.09, 0.16, H, 0.18), q(x - b / 2, 0, 0.13, 0.05, H, 0.18), ...feld(0.12, h2 - 0.18, 0.05), ...feld(h2, H - h2 - 0.3, r(0.04, 0.09)), ...(r() < 0.5 ? [stab([x - b * 0.3, h2 - 0.03, 0.14], [x + b * 0.3, h2 - 0.03, 0.14], 0.035)] : []), ...(r() < 0.4 ? reihe(5, (k) => [q(x - 0.3 + k * 0.15, h2 + 0.16, 0.12, 0.1, 0.05, 0.02)]) : [])], { fest: true, wandstueck: true, grau: 0.5 })
    }
  }
  if (bau.decke) { // room ceiling: lets light through (buehne.js), carries lamps, in corridors pipes too
    const r = wuerfel(seed, 'decke'); setze('zimmerdecke', null, [q(0, H, 0, W, 0.06, T)], { fest: true, wandstueck: true, grau: 0.62 })
    const nx = Math.max(1, Math.round(W / 3.4)), nz = Math.max(1, Math.round(T / 3.4)), text = [o.look, ...(o.tags ?? []).map((g) => g.text)].join(' '), rohre = /steel|metal|concrete|brick/.test(text), lampe = nimm(rohre && DINGE.leuchtstoff ? 'leuchtstoff' : /plain/.test(text) && DINGE.kugellampe ? 'kugellampe' : 'haengelampe', r)
    if (rohre) for (let k = 0; k < Math.max(2, Math.round(W * 0.9)); k++) { const d = r(0.06, 0.16), x = r(-0.45, 0.45) * W; setze('deckenrohr', ['ceiling pipe', 'ceiling pipes'], [zy(x, H - d / 2 - 0.04 - T / 2, 0, d, T, d, Math.PI / 2), ...reihe(Math.floor(T / 1.5), (i) => [q(x, H - d - 0.05, -T / 2 + 0.5 + i * 1.5, d + 0.05, d + 0.06, 0.05)])].map((p) => p[0] === 'z' ? (p[2] = H - d / 2 - 0.04, p) : p), { fest: true }) }
    if (lampe && H < 4) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { const f = lege(lampe.formen, [(i + 0.5) / nx * W - W / 2 + r(-0.12, 0.12), H - lampe.formen[0][5] * (H < 3 ? 0.62 : 0.8), (k + 0.5) / nz * T - T / 2], 0, H < 3 ? 0.62 : 0.8); da[setze('haengelampe', lampe.en, f)].fest = true }
    return da
  }
  if (bau.quer) { spanneQuer(o.geschichten ?? ['waesche', 'kabel']); return da }
  const erzaehlt = o.geschichten ?? (bau.von ? [eins(wuerfel(seed, 'von'), bau.von)] : [])
  if (bau.wand) erzaehleAlle(erzaehlt)
  else erzaehlt.forEach((g, i) => { const [a, b] = spanne(g), n = erzaehlt.length; erzaehle(g, -W / 2 + (i + 0.5) * W / n - (a + b) / 2, T / 2, wuerfel(seed, 'geschichte', g, i)) })

  // ----- Rules -----
  const flaeche = W * T / 10
  const fuelle = (ablagen, traeger, ort, r) => {
    for (const a of ablagen) {
      let x = a.x0 + r(0, 0.05)
      while (x < a.x1 - 0.06) {
        const name = a.was[Math.floor(r(0, a.was.length))], f = forme(TEILE[name], r), k = kasten(f), w = k.max[0] - k.min[0]
        if (r() < Math.min(0.98, dichte * 1.3) && !ohne.has(name) && x + w <= a.x1 + 0.01 && k.max[1] <= a.hoch) {
          const g = lege(f, [ort[0] + x - k.min[0], ort[1] + a.y, ort[2] + a.z + r(-0.02, 0.02)]), box = kasten(g)
          if (!da.some((t, i) => i !== traeger && !t.wandstueck && schneidet(t.box, box, 0.004))) setze(name, TEILE[name].en, g, { auf: traeger, box })
          x += w + r(0.015, 0.09)
        } else x += r(0.08, 0.2)
      }
    }
  }
  const regel = (e, i, eigen) => {
    const custom = typeof e.teil === 'object', name = custom ? e.teil.name : e.teil
    if (ohne.has(name)) return
    const r = wuerfel(seed, 'regel', name, eigen ? i : e.regel), art = e.regel ?? 'streu'
    if (ROHRE[name]) return rohre(name, r)
    const def = custom ? eigenes(e.teil) : TEILE[name], bestellt = custom && !o.gefuellt
    if (eigen && einmal(e)) { // without "regel": exactly once at the "ort", just as it stands. At the wall with its back against it
      const f = custom ? def.f() : forme(def, r), hinten = bau.wand && e.z === undefined ? 0.005 - kasten(f).min[2] : z0 + T * mittel(e.z ?? [bau.wand ? 0 : 0.5]), g = lege(f, [0, 0, hinten])
      return void (custom || passt(kasten(g)) ? setze(name, def.en, g, { bestellt }) : null)
    }
    const [za, zb] = e.z ?? (art === 'reihe' && !bau.wand ? [0.5, 0.5] : [0, 1]), vorn = (f) => z0 + f * T
    const eins = (x, y, zz, { auf = null, dreh, mass } = {}) => {
      const roh = forme(def, r), d = dreh ?? (def.genau || bau.wand && !custom && (def.ablagen || art === 'gruppe') ? 0 : def.art === 'flach' || art === 'streu' && !bau.wand ? r(-3.14, 3.14) : r(-0.3, 0.3))
      // long things do not lie across: bicycles and scooters stand roughly lengthwise
      let f = lege(roh, [x, y, zz], name === 'fahrrad' || name === 'roller' ? r(-0.2, 0.2) : d, mass ?? (def.genau || def.ablagen ? 1 : r(0.9, 1.1))), box = kasten(f)
      if (bau.wand && box.min[2] < 0.005) { zz += 0.005 - box.min[2]; f = lege(f, [0, 0, 0.005 - box.min[2]]); box = kasten(f) } // nothing sticks into the wall
      let krone = null
      if (def.schmal) { const s = def.schmal; krone = kroneVon(def, box); box = { min: [x - s, 0, zz - s], max: [x + s, box.max[1], zz + s] }; if (da.some((t) => TEILE[t.name]?.schmal && Math.hypot(t.box.min[0] + s - x, t.box.min[2] + s - zz) < 2.8)) return null }
      if (!passt(box, auf)) return null
      const idx = setze(name, def.en, f, { auf, box, bestellt }); if (krone) da[idx].krone = krone
      if (def.ablagen) fuelle(def.ablagen(r), idx, [x, y, zz], r)
      return idx
    }
    const bk = kasten(forme(def, wuerfel(seed, 'mass', name))), halb = (bk.max[0] - bk.min[0]) / 2
    if (art === 'reihe') {
      const ab = e.abstand ?? Math.min(Math.max(0.1, 2 * halb * 1.6), e.anzahl ? W / e.anzahl : 60), n = e.anzahl ?? Math.max(e.immer ? 1 : 0, Math.floor(W / ab + (e.immer ? 0.15 : 0.4))), rest = (W - n * ab) / 2
      for (let k = 0; k < n; k++) if (e.immer || e.anzahl || r() < Math.min(1, dichte * 1.3)) eins(-W / 2 + rest + (k + 0.5) * ab + (e.immer ? 0 : r(-1, 1) * Math.max(0, Math.min(0.12 * ab, ab / 2 - halb))), 0, vorn(za) - (za >= 1 ? (bk.max[2] - bk.min[2]) / 2 : 0), custom ? { dreh: 0, mass: 1 } : {})
      return
    }
    const soll = e.anzahl ?? (e.n === undefined ? Math.max(1, (bau.wand ? W / 3 : flaeche) * faktor) : e.n * (bau.wand || bau.je === 'breite' ? W : flaeche) * faktor), n = e.anzahl ?? Math.floor(soll + r())
    if (!dichte && !e.anzahl) return
    for (let k = 0; k < Math.min(n, 300); k++) for (let versuch = 0; versuch < 24; versuch++) {
      if (art === 'wand') {
        const [ya, yb] = e.hoehe ?? def.wand ?? [0.8, 2]
        if (haenge(name, def.en, forme(def, r), [r(-W / 2 + halb, W / 2 - halb), r(ya, Math.max(ya, Math.min(yb, H - 0.2))), 0]) !== null) break
        continue
      }
      let x = r(-1, 1) * Math.max(0, W / 2 - halb)
      if (bau.mitte && !eigen) x = (r() < 0.5 ? -1 : 1) * r(W / 2 * bau.mitte, Math.max(W / 2 * bau.mitte, W / 2 - halb)) // the middle stays free for the subject
      const tz = (bk.max[2] - bk.min[2]) / 2, zz = bau.wand ? Math.max(vorn(za) + tz * 0.7 + 0.02, r(vorn(za), vorn(zb))) : r(vorn(za), vorn(zb))
      const idx = eins(x, 0, zz)
      if (idx === null) continue
      if (art === 'stapel') { let oben = idx; const hoch = 1 + Math.floor(r(0, e.hoch ?? 2.6)); for (let s = 1; s < hoch; s++) { const y = da[oben].box.max[1]; if (y > H - 0.3) break; const nx = eins(x + r(-0.04, 0.04), y, zz + r(-0.04, 0.04), { auf: oben, mass: 0.93 ** s }); if (nx === null) break; oben = nx } }
      if (art === 'gruppe') { let px = da[idx].box.max[0]; for (let s = 1 + Math.floor(r(0, 3)); s > 0; s--) { const nx = eins(px + halb + r(0.02, 0.12), 0, zz + r(-0.08, 0.08)); if (nx === null) break; px = da[nx].box.max[0] } }
      break
    }
  }
  function rohre(name, r) {
    if (name === 'rohr_quer') {
      for (let k = 0, y = H - 0.25; k < 1 + Math.round(2 * faktor); k++, y -= r(0.25, 0.75)) {
        const d = r(0.1, 0.22), z = 0.1 + d / 2
        for (const z1 of zellen) { const x = (z1.x0 + z1.x1) / 2, b = z1.x1 - z1.x0; haenge(name, ROHRE[name], [zy(0, -b / 2, z, d, b, d, 0, 0, Math.PI / 2), zy(-b * 0.3, -0.04, z, d + 0.07, 0.08, d + 0.07, 0, 0, Math.PI / 2), q(b * 0.3, -d / 2 - 0.02, z / 2, 0.06, d + 0.04, z)], [x, y, 0], z1.i) }
      }
      return
    }
    for (let k = 0; k < Math.round(W / 1.8 * faktor); k++) {
      const x = r(-W / 2 + 0.2, W / 2 - 0.2), d = r(0.09, 0.18), oben = r(1.2, H)
      haenge(name, ROHRE[name], [zy(x, 0, 0.32, d, oben, d), ku(x, oben - d * 0.7, 0.32, d * 1.4, d * 1.4, d * 1.4), stab([x, oben, 0.32], [x, oben, 0.04], d), q(x, oben * 0.4, 0.16, d + 0.06, 0.07, 0.32), zy(x, oben * 0.65, 0.32, d + 0.08, 0.09, d + 0.08)].map((p) => (p[1] -= x, p)), [x, 0, 0], wandBei(x, 0.1))
    }
  }

  const eigene = [...(o.teile ?? []), ...(o.dazu ?? []).map((teil) => ({ teil, regel: TEILE[teil].art === 'wand' ? 'wand' : 'streu', anzahl: Math.max(1, Math.round((bau.wand ? W / 3 : flaeche) * faktor)) }))]
  eigene.forEach((e, i) => regel(e, i, true)) // ordered things first, while there is still room
  // the wall rules of large furniture first, then wall decoration, then small stuff
  // with stories, only what lies flat on the floor remains of the basic rules: otherwise the same stands in front of every house
  bau.regeln.forEach((e, i) => { if (!o.geschichten || TEILE[e.teil]?.art === 'flach' || ROHRE[e.teil]) regel(e, i, false) })
  return da
}

/** Seed of a set: its own or from scene and name. */
export const kulissenSaat = (szeneSeed, id, o) => o.seed ?? saat(szeneSeed, id) >>> 0
/** Which models a scene needs. */
export const dingeVon = (szene) => [...new Set(Object.entries(szene.objekte).flatMap(([id, o]) => o.kulisse ? baue(o, kulissenSaat(szene.seed, id, o)).flatMap((t) => t.formen.filter((f) => f[0] === 'd').map((f) => f[10])) : []))]

/** Leave out what would be in the way. Self-built parts ("bestellt") give way only to the lens: what the LLM placed exactly like that should never be missing. The ceiling is dropped only for the camera. kaesten: [{min, max}] occupied by figures and things, kamera: [[x, y, z]] in the order of the move.
 *  strahlen: [[a, b, wer]] sight lines, wer: figure at the end, false: accessory. All in the axes of the set. What is carried goes with its carrier, an opening with its wall. */
export function raeume(teile, { kaesten = [], strahlen = [], kamera = [] }) {
  const weg = new Array(teile.length).fill(null)
  const trifft = (a, b, { min, max }) => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = b[i] - a[i], lo = min[i] - 0.05, hi = max[i] + 0.05; if (Math.abs(d) < 1e-9) { if (a[i] < lo || a[i] > hi) return false; continue } let u = (lo - a[i]) / d, v = (hi - a[i]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false } return true }
  const hindurch = (w, k, o) => k.max[1] - k.min[1] > 1.1 && [0, 1].every((i) => w.min[i] < k.max[i] - 0.1 && k.min[i] < w.max[i] - 0.1) && (k.min[2] + k.max[2]) / 2 < (o ? 0 : w.max[2] - 0.05) && k.max[2] > w.min[2] - 0.3
  waende()
  teile.forEach((t, i) => {
    if (weg[i] || (t.auf !== null && weg[t.auf])) return void (weg[i] ??= weg[t.auf])
    if (traegt(t)) return
    const { min, max } = t.box
    if (t.oeffnung) return void (kaesten.some((k) => hindurch(t.box, k, true)) && (weg[i] = 'wand'))
    if (t.krone && (kamera.some((p) => [0, 1, 2].every((k) => p[k] > t.krone.min[k] - 0.3 && p[k] < t.krone.max[k] + 0.3)) || kaesten.some((k) => schneidet(t.krone, k, 0.015)) || strahlen.some(([a, b]) => trifft(a, b, t.krone)))) return void (weg[i] = 'sicht')
    if (kamera.some((p) => [0, 1, 2].every((k) => p[k] > min[k] - 0.3 && p[k] < max[k] + 0.3))) weg[i] = 'kamera'
    else if (max[1] < 0.2) return // one walks and sees over it
    else if (t.bestellt || t.name === 'zimmerdecke') return
    else if (kaesten.some((k) => schneidet(t.box, k, 0.015))) weg[i] = 'weg'
    else if (strahlen.some(([a, b]) => trifft(a, b, t.box))) weg[i] = 'sicht'
  })
  return weg

  function traegt(t) { return t.wandstueck && t.name !== 'zimmerdecke' }
  /** A wall stands entirely or not at all, never is just a piece missing for the view: it gives way from floor to roof if the camera is inside it or it hides a figure in more than half of the sight lines.
   *  Whoever walks through breaks a hole. Above it the house only stays as a passage: at most two bays wide between two intact ones. Otherwise everything there is dropped up to the roof. */
  function waende() {
    const wand = teile.flatMap((t, i) => traegt(t) ? [i] : []); if (!wand.length) return
    const durch = (a, b) => wand.some((i) => trifft(a, b, teile[i].box)), je = new Map(), zaehlt = strahlen.filter((s) => s[2] !== false)
    for (const [a, b, wer] of zaehlt.length ? zaehlt : strahlen) { const z = je.get(wer) ?? [0, 0]; z[0] += durch(a, b); z[1]++; je.set(wer, z) }
    const haus = kamera.some((p, i) => durch(p, i && Math.hypot(...p.map((x, k) => x - kamera[i - 1][k])) < 2 ? kamera[i - 1] : p)) ? 'kamera' : [...je.values()].some(([zu, alle]) => zu > alle / 2) ? 'sicht' : null
    for (const i of wand) weg[i] = haus ?? (kaesten.some((k) => hindurch(teile[i].box, k)) ? 'wand' : null)
    if (haus) return
    const felder = []; for (const i of wand) (felder[teile[i].feld ?? felder.length] ??= []).push(i) // per bay from bottom to top
    for (let a = 0, b; a < felder.length; a = b + 1) {
      const offen = (f) => felder[f]?.some((i) => weg[i]); for (b = a; offen(b); b++);
      if (b > a && (a === 0 || b === felder.length || b - a > 2)) for (const f of felder.slice(a, b)) { const u = f.findIndex((i) => weg[i]); for (const i of f.slice(u)) weg[i] = 'wand' }
    }
  }
}

const ZAHLWORT = ['', '', 'two ', 'three ']
/** Short text from what is visible: [{en: [singular, plural], punkte}] → at most `woerter` words, largest first. */
export function beschreibe(sichtbar, woerter = 12) {
  const je = new Map()
  for (const { en, punkte } of sichtbar) { if (!en) continue; const e = je.get(en[0]) ?? { en, n: 0, punkte: 0 }; e.n++; e.punkte += punkte; je.set(en[0], e) }
  const aus = []
  let n = 0
  for (const e of [...je.values()].sort((a, b) => b.punkte - a.punkte || a.en[0].localeCompare(b.en[0]))) {
    const t = e.n === 1 || e.en[0] === e.en[1] ? e.en[e.n === 1 ? 0 : 1] : (ZAHLWORT[e.n] ?? '') + e.en[1], w = t.split(/\s+/).length
    if (n + w > woerter) continue
    n += w; aus.push(t)
  }
  return aus.join(', ')
}
