# Actions: how a body does something

Building blocks in the short form, each run through `pruefe`. Take the skeleton, change who, where and why. Fragments go into `objekte`; times in seconds or `momente`.

## The four beats

Every action that is understood has them, in this order. The missing one is the reason a shot stays unclear.

| Beat | Question | Rule |
|---|---|---|
| **Trigger** | why now? | visible *before* the body reacts, best already in an earlier shot |
| **Action** | what does the body do? | readable as an outline, 0.3 to 0.8 s, one body part leads |
| **Consequence** | what is different afterwards? | a thing falls, moves, stays open, lies there: it does not return |
| **Reaction** | who notices? | 0.1 to 0.5 s later: first the eyes (`schaut`), then the body |

No room for all four? Spread them over cuts: trigger and action in one shot, consequence and reaction in the next. Never cut the trigger.

## Who moves the body

**Natural motion only fills in what you set.** It gives a good pose weight and steps, a weak or missing one stays weak or missing. What a body tells is your work: look at your own poses and mend them before anything is computed on them (last section).

- **`handlung` with body verbs** is enough for most: "she dodges the bike", "he stumbles". Natural motion plays it on the `weg`, the face follows words like smiles, laughs, startled, struggles, out of breath.
- **Named poses** in the `weg` when the outline must be exact: `"1.85 -0.4 -2.5 ausweichen_l | 2.1 -0.8 -1.5 stolpern"`.
- **`gelenke`** in degrees for everything else.
- Whoever walks and has either one is `"fuehrung": "posen"`: your poses are fixed points, natural motion fills in between, a few centimetres off. Whoever only stands is `"exakt"`: the angles arrive as written. Write `"exakt"` yourself where the outline must be exact, `"posen"` for somebody standing who bends or turns. Rules in `format.md`, Dynamics.

Measured on `person.man` (1.8 m) standing at `ort`: height of the wrist and how far ahead of the body it is. The fingers reach 0.1 to 0.15 m further. Women and old people 5 to 10 % less.

| Pose | `ort` y | wrist: height, ahead |
|---|---|---|
| hanging | 0 | 0.92, 0 |
| `lenker` | 0 | 1.10, 0.50 |
| `greifen_vorn` | 0 | 1.27, 0.57 |
| `ducken` | 0 | 1.33, 0.55; head 1.52 |
| `schreck` | 0 | 1.65, 0.32, leaning back |
| `ausweichen_l` | 0 | 1.36, 0.57, body tips to its left |
| `stolpern_l` | 0 | 1.57, 0.50, body forward |
| `hand_boden_l` | 0 | the right hand lies flat on the floor, 0.4 ahead and beside the foot, until the pose ends |
| `sitzen_vorgebeugt` with `sit` | 0 | 0.68, 0.44 |
| hold in front of the chest { "shoulderLX": 35, "shoulderRX": 35, "elbowL": -80, "elbowR": -80, "shoulderLZ": 8, "shoulderRZ": 8 } | 0 | 1.38, 0.39 |
| drink, phone { "shoulderRX": 30, "elbowR": -105 } | 0 | 1.45, 0.31 |
| reach overhead { "shoulderRX": 160, "elbowR": -10 } | 0 | 2.03, 0.11 |
| pitch forward { "torsoX": -40, "headX": 25, "shoulderLX": 100, "shoulderRX": 120, "elbowL": -10, "elbowR": -20, "hipLX": 55, "kneeL": 60, "hipRX": -35, "kneeR": 25 } | -0.08 | 1.32, 0.72 |
| kneel on one knee { "torsoX": -35, "headX": 10, "shoulderLX": 60, "elbowL": -10, "shoulderRX": 70, "elbowR": -5, "hipLX": 85, "kneeL": 85, "hipRX": 0, "kneeR": 98 } | -0.38 | 0.58, 0.48 |
| dive, on the knees { "torsoX": -65, "headX": 50, "shoulderLX": 95, "shoulderRX": 95, "elbowL": -10, "elbowR": -10, "hipLX": -5, "kneeL": 98, "hipRX": 5, "kneeR": 98 } | -0.42 | 0.42, 0.57 |

- Low poses need the negative `y`, otherwise the body floats.
- **Only the pose changes? Leave the place out of the point.** A step of 3 cm makes the body turn into the direction of that step. Give `blick` when someone moves backwards.
- `jog` up to 4 m/s looks fast with a low, close camera; `run` from 4 m/s.

## Recipes

### Carry
Small things: `"an": "man.handR"`, without `ort`. Hands swing while walking, so a parcel in front of the chest gets hit. **Clamp it under one arm,** the other arm pumps. The set arm is a fixed point (`posen`), the rest jogs naturally:
```json
"courier": { "form": "person.man", "gelenke": { "shoulderRX": 8, "elbowR": -95, "shoulderRZ": 20 }, "weg": "0 0 2 jog durch | 2 0 -5 durch" },
"parcel": { "form": "prim.cube", "groesse": 0.32, "an": "courier.rumpf", "ort": [0.33, -0.12, -0.12], "text": "brown cardboard parcel" }
```
`ort` counts from the middle of the chest: x right, y up, -z ahead.

### Grab, hand over, put on
The thing exists twice, same `form`: there until the moment, in the hand from the same moment on. **The arm reaches by itself,** half a second before; the same works from hand to hand and from hand to head.
```json
"table": { "form": "ding.holztisch", "ort": [0.4, 0, -0.2], "text": "scratched wooden table" },
"mug": { "form": "prop.mug", "auf": "table", "ort": [0.3, 0, 0.05], "bis": 1, "text": "white enamel mug" },
"mug_held": { "form": "prop.mug", "an": "woman.handR", "von": 1, "text": "white enamel mug" },
"woman": { "form": "person.woman", "ort": [0.1, 0, 0.5], "blick": 0, "schaut": "0 mug | 1.2 mug_held" }
```
Stand 0.4 to 0.6 m away, the look arrives before the hand. Camera from the side of the grabbing arm. Someone running past: put the moment where the path comes closest.

### Throw, drop, catch
Falls for good: `"physik": { "start": 1, "stoss": [0.5, 2, 0] }`. Must arrive somewhere: `"physik": { "start": 1, "ziel": "table", "dauer": 0.6 }`, the throw is computed. To be caught, let it end exactly when `…_held` begins, at the wrist height from the table above. The catcher looks at it (`schaut`) and starts 0.1 to 0.2 s later than the thing.

### Stumble
Show the obstacle first, camera 0.2 m high, 18 to 24 mm.
```json
"crates": { "form": "ding.obstkiste", "ort": [0.2, 0, -2.6], "stapel": [3, 2], "text": "slatted wooden crate" },
"man": { "form": "person.man", "erlaubt_kontakt": ["crates"], "weg": "0 0 -0.3 jog durch | 0.7 0 -2.2 | 1.1 -0.1 -3.2 stolpern_l | 1.6 0 -4.6 jog durch" },
"stoesse": [{ "t": 0.75, "ort": [0, 0.3, -2.2], "staerke": 0.3 }]
```
`stoesse` belongs next to `objekte`, not into it. It makes the stack topple and the camera jolt. Something thrown with `physik` nearby gets a kick too: put the shock 0.05 s before its `start`. Natural motion runs in and out of the pose; `"fuehrung": "exakt"` if the fall must look as written. The body keeps its speed: feet stop, chest goes on. Cut into the fall, not after it.

### Dodge
The threat is in the frame 0.5 s earlier and passes *between* camera and person. The look jumps to it before the body and follows it afterwards.
```json
"bike": { "form": "vehicle.bicycle", "weg": "0 0.6 -9 durch | 2.3 0.6 4 durch" },
"rider": { "form": "person.man", "an": "bike", "pose": "sit", "ort": [0, 0.12, 0.12], "gelenke": "lenker" },
"woman": { "form": "person.woman", "erlaubt_kontakt": ["bike", "rider"], "schaut": "0.9 rider | 2 -", "weg": "0 0.3 1 walk durch | 1.3 0.3 -0.8 | 1.6 -0.2 -1.1 ausweichen_l ruckartig | 2.3 -0.4 -2.4 walk durch" }
```

### Door
A thing turns around its own middle, a door around its edge. So hang the leaf on a hinge:
```json
"hinge": { "form": "prim.cylinder", "groesse": [0.04, 2.1, 0.04], "ort": [-0.48, 0, 0], "weg": [{ "t": 0, "blick": 0 }, { "t": 0.7, "blick": 0 }, { "t": 1.5, "blick": -85, "verlauf": "bremsend" }] },
"leaf": { "form": "prim.cube", "groesse": [0.92, 2.05, 0.05], "an": "hinge", "ort": [0.48, 0, 0], "erlaubt_kontakt": ["man"], "text": "green wooden door" }
```
Walls left and right: `prim.cube` `[2, 2.6, 0.12]` at x -1.5 and 1.5. The hand is on the handle 0.2 s before the leaf moves; the person follows the leaf. Slam: `anziehend` in 0.25 s and a `stoesse`. Shutter, drawer, sliding door: a plain `weg` of the leaf.

### Small gestures
What makes a person look alive up close. One or two per important person and shot, each with a reason and its own second, two people never at once. From `amerikanisch` closer; wider, leave them out. Seen in grey, not yet in the finished video:

| Gesture | `gelenke` |
|---|---|
| shifts the weight | { "hipLX": 14, "kneeL": 24, "torsoZ": 5, "headZ": -5 } |
| shoulders sink, a sigh | { "torsoX": -9, "headX": -16 } |
| tilts the head, doubt | { "headZ": 14 } |
| looks at the watch | { "shoulderLX": 20, "shoulderLZ": 45, "elbowL": -88, "headX": -20 } |
| hand to the chin, thinks; camera on the side of that arm, from the front the hand is beside the face | { "shoulderRX": 25, "shoulderRZ": 60, "elbowR": -131, "headX": -8 } |
| hand to the temple; camera on the other side, the arm hides the face | { "shoulderRX": 78, "shoulderRZ": 45, "elbowR": -118, "headX": -8 } |
| open hand up at the shoulder, calms or greets (it does not touch) | { "shoulderRX": 20, "shoulderRZ": 50, "elbowR": -145 } |
| a glance | no pose: `"schaut": "2.4 door \| 3.2 -"` |

```json
"nurse": { "form": "person.woman", "blick": 200, "weg": [{ "t": 0.7 }, { "t": 1.2, "gelenke": { "hipLX": 14, "kneeL": 24, "torsoZ": 5, "headZ": -5 }, "halten": 0.8 }, { "t": 2.6 }, { "t": 3.1, "gelenke": { "torsoX": -9, "headX": -16 }, "halten": 0.5 }, { "t": 4 }] }
```
- 0.5 s in, hold 0.5 to 1 s, 0.6 s out. **A point without `gelenke` before and after,** otherwise the pose creeps in from the last point on.
- Walking: only the arm gestures and `schaut`, held at least 0.5 s (two points on the way). The rest needs somebody who stands.
- Say it in `handlung` with the same times. The face is words with a time only (smiles, startled, out of breath).
- Not possible: fingers, a twist of the forearm. Crossed arms, a hand on the jacket, in the pocket or on the neck end as an open palm in the air: show them from behind or cut around them.

### Turn around
Head, then chest, then feet: `"schaut": "0.8 voice"`, body `blick` from 1.0 to 1.6 with `ueberschwingen`. A startled turn skips nothing, it is only faster (0.25 s).

### Sit down, stand up
- Down: walk to 0.45 m in front of the seat, turn (`blick` = seat), last point on the seat with `sit`, 1 s later.
- Up: `"pose": "sit"`, a point `1.4 sit`, then the way; the engine rises in time. Let the look leave first, 0.4 s before.
- Person and chair have the same `blick`; `"erlaubt_kontakt": ["chair"]`.

### Chase
- Both in one frame at least once, and the distance changes from shot to shot: 3 m, 2 m, hand on the collar.
- Keep one running direction through all cuts. From the front (`vorweg`, 35 mm, `tief`) you see hunter and hunted; from behind, the goal.
- The hunted looks back once (`schaut` 0.7 s on the hunter, then ahead): it costs him distance.
- Pillars, people, washing close to the path: only what passes shows speed.

### Reaction
Never everybody at once and never everybody the same.
```json
"stoesse": [{ "t": 1, "ort": [2.4, 0, 0.6], "staerke": 0.8 }],
"vase": { "form": "prop.bottle", "ort": [1.2, 0.9, 0.4], "bis": 1, "text": "blue glass bottle" },
"board": { "form": "prim.cube", "groesse": [0.5, 0.9, 0.4], "ort": [1.2, 0, 0.4], "text": "white sideboard" },
"shards": { "form": "prim.cube", "groesse": 0.04, "ort": [1.2, 0.9, 0.4], "schwarm": "40 bersten 1 tempo 2.4", "text": "blue glass splinters" },
"near": { "form": "person.woman", "ort": [0.2, 0, 0.4], "blick": 90, "schaut": "0 far | 1.15 board | 2.3 far" },
"far": { "form": "person.man", "ort": [-1.6, 0, -0.6], "blick": -90, "schaut": "0 near | 1.35 board" }
```
The shock makes both flinch by itself. First the cause, then each other: that second look tells what the event means.

## Before you go on

1. Cover the texts on the sheet: is the action clear from the outline alone? Arms in front of the body vanish: turn camera or person by 30 to 60°.
2. Is the trigger visible at least 5 frames before the reaction?
3. Does the hand reach the thing (`greift-nicht`)? If not, move the person, not the thing.
4. Say it once in `handlung`, from the trigger on: what is *seen*, not what is meant.
5. **Look at every pose you set,** large, at its second and 0.3 s before and after: `rendere`, then `lauf` with `zeiten`. Does it read without the text? Is the hand where you meant it, the palm the right way, nothing inside the body? Change 10 to 20 degrees and look again. A round costs seconds, a film minutes.
6. Before `alles`: `node src/cli.js film bewegen <film.json>`, then the strip again (`directing.md`, 7). Now you see the real motion. Gesture gone, hands up too long, feet sliding: hold the pose longer, move the points apart, or `exakt`. "the figure stays as it is set": too fast for the model, now only your poses count, mend those.

All of it in one film: `szenen/film-kurier.json` (the hat flies, she dodges, crates topple, she catches it, gives it back).
