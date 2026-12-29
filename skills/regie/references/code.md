# Your own things and scenes as code

Two files you may write freely. Everything else stays data, because the engine checks it.

| File | What | Used as |
|---|---|---|
| `dinge/<name>.js` beside the scene | one thing in Three.js, with its own motion | `"form": "code.<name>"` |
| `<scene>.js` or `film-<name>.js` instead of `.json` | a program that returns the same data | like any scene |

## When

Build it yourself when the camera looks at it and `formen` has nothing that fits, or when it has to **do** something: open, unfold, pump, flutter, swing, assemble. This is where your words are worth most: outline, proportions, separate parts and exact motion are what the video models cannot invent.

**Stop where it gets expensive and they are better:** scratches, pores, weave, dirt, single leaves, reflections. Give the colour, one material word and the shape; they paint the rest. Rule of thumb: whatever is smaller than 1 % of the frame height is texture, not geometry.

Write it in one go, look, correct. A crane, a stall, a bicycle took 30 to 45 lines each.

## A thing

```js
export const mass = [0.5, 1.45, 0.5]            // width, height, depth in m at 0 s, plain numbers
export const griffe = { lampe: [0, 1.2, -0.17] } // points others can hang on or look at
export const werte = { tempo: 1, farbe: '#7a2f22' } // knobs, each object may set its own

export function baue({ THREE, teil, stoff, werte, verschmelze }) {
  teil('fuss', new THREE.CylinderGeometry(0.22, 0.25, 0.04, 32), { farbe: werte.farbe, metall: 0.6, rauheit: 0.4 }, { ort: [0, 0.02, 0] })
  teil('stange', new THREE.CylinderGeometry(0.012, 0.012, 1.3, 12), '#b8bcc0', { ort: [0, 0.67, 0] })
  teil('gelenk', null, null, { ort: [0, 1.32, 0] })                                  // null = a joint
  teil('schirm', new THREE.ConeGeometry(0.16, 0.2, 32, 1, true).translate(0, -0.02, -0.17), { farbe: werte.farbe, beidseitig: true }, { an: 'gelenk' })
  teil('lampe', new THREE.SphereGeometry(0.045, 16, 12), { farbe: '#fff1d0', leuchtet: '#ffc88a' }, { an: 'gelenk', ort: [0, -0.12, -0.17] })
}

export function stelle(t, { teile, werte, welle }) {
  teile.gelenk.rotation.y = 0.6 * Math.sin(werte.tempo * t) + 0.03 * welle(2 * t)
}
```

- **Meters, foot on y = 0, middle over 0, front faces -z.** Angles: `dreh` in `teil` is degrees, `rotation` in `stelle` is radians.
- In `stelle` a part may change `position`, `rotation`, `scale`, `visible` and, on its `material`, `color`, `emissive`, `emissiveIntensity`, `opacity`. A blinking lamp: `teile.lampe.material.emissiveIntensity = t % 1 < 0.5 ? 4 : 0`, its light goes on and off with it.
- **`baue` runs once, `stelle(t)` for every frame,** in any order. Everything follows from `t`: no counters, no clock, nothing new built. Before each call all parts are back in rest position, so `+=` is fine.
- What moves on its own is a part; what does not is merged: `verschmelze([geo, geo])`. Hang parts on each other with `an`, then a turned joint takes everything along.
- One file is one object with one mask and one `text`. Two things the video model must keep apart are two objects.

| Helper | |
|---|---|
| `teil(name, geometry \| object \| null, stoff, { an, ort, dreh, groesse })` | returns the mesh |
| `stoff({ farbe, rauheit, metall, leuchtet, staerke, glas, beidseitig, kantig, aus })` | `aus`: a surface of the engine under your colour, `"wood"`, `"painted metal"`, `"brick"`; a plain colour string works too |
| `verschmelze([…])` | many geometries, one mesh |
| `zufall(a, b)` | same number in every run, only in `baue` |
| `welle(x, k)` | smooth unrest from -1 to 1, for wind, idling, trembling; `k` another curve |
| `verforme(name, (x, y, z, i) => [x, y, z])` | in `stelle`: bends a mesh from its rest shape, for cloth, rope, bellows |
| `weit`, `tempo` | in `stelle`: meters driven, speed. Wheels: `rotation.x = -weit / radius` |
| `THREE` | all of Three.js 0.170, also `RoundedBoxGeometry`, `ConvexGeometry` |

`console.log` shows its first five lines in the answer. Not possible, with the reason in the message: network, files, textures from files, clock, own shaders, lights and cameras (a lamp is `leuchtet`), lines and points (thin cylinders), bones (joints or `verforme`). At most 300 meshes and 400,000 triangles.

**Round, not boxy.** What reads as cheap is the bare box: use `RoundedBoxGeometry`, `LatheGeometry` for turned things, `TubeGeometry` along a curve for pipes and frames, `ExtrudeGeometry` with a bevel for plates. Give edges and gaps their real thickness.

## Grips

- `"an": "crane.haken"` hangs a thing there, camera and gaze take `crane.haken` as a target, and it follows the motion.
- The name `hand_l`, `hand_r`, `fuss_l`, `fuss_r` leads the hands and feet of whoever is `an` the thing: handlebar and pedals, oars, a ladder. **Left is the person's left:** -x when they face -z, but +x when they sit or stand with `"blick": 180` (a rower facing the stern). With `"an": "bike.sattel", "pose": "sit"` the person sits on the grip.
- A grip that moves is a part of the same name on its joint. Without such a part it is a fixed point.
- What hangs on a grip stands upright in the rest position, even if the part was built lying or slanted, and follows from there. On a slanted board tilt the thing itself: `"kippen": -22`.

## Look at it

Tool `ding` with `name` and `code` (command line: `node src/cli.js ding dinge/x.js`) answers in about a second: size, parts, what moves, faults with file and line, one image with six views, the grips in pink, and the motion over time. Read the numbers first, then the image: outline, proportions beside the person, does anything float or cut through. Mend with `ersetze`: `[{ "alt": "exact text", "neu": "…" }]`. The same fault twice: rebuild that part differently instead of nudging it.

In the scene set size with `groesse`, knobs with `"werte": { "farbe": "#2f5d7c" }`. The colour comes from your code, name the same one in `text`.

## A scene as a program

For rows, grids, crowds of variants, or places that follow from sizes. It returns what the `.json` would hold.

```js
export default ({ mass, zufall, welle }) => {
  const [breite] = mass('ding.obstkiste'), objekte = {}
  for (let i = 0; i < 6; i++) objekte['kiste' + i] = { form: 'ding.obstkiste', text: 'pine crate', ort: [(i - 2.5) * (breite + 0.1), 0, -2], blick: zufall(-6, 6) }
  return { name: 'kisten', sekunden: 2, fuellung: 'warehouse, morning', objekte, kamera: 'heran kiste2 halbtotal>nah 35mm' }
}
```

`mass(form)` gives [width, height, depth], also for `code.*`. Tool `pruefe` or `film` with `programm` saves it. `aenderung` works only on data; change a program by sending it again.

## Complete examples

Read one before your first thing, the closest one: tool `anleitung` by name, or `szenen/beispiele/`.

| | Shows |
|---|---|
| `dinge/kran.js` | lattice from a loop, joints on joints, a swinging load on a grip |
| `dinge/marktstand.js` | awning with `verforme`, fruit with `zufall`, knobs for variants |
| `dinge/lastenrad.js` | frame from tubes, wheels from `weit`, a rider who steers and pedals |
| `markt.js` | the program that places six of these stalls and sends the bicycle through |
