# Effects and timing

Marks: [M] measured or read in the code, [1] seen once, [A] assumption.

**An effect is a place, a time and a text, never a body.** Say where in the scene, from when to when and what it looks like; the video model paints it in the same pass as everything else, with its light on the things around it. A ball or cloud built as a shape comes back as clay (3 of 3, measured with the former coloured start).

| What | How sure |
|---|---|
| pale dust behind a vehicle, haze, spray, breath, thin steam | a region of text was enough [1], the others [A] |
| falling rain, snow, leaves, sparks | [A] |
| dense smoke, fire, explosions | **unproven.** You may write them, place, time and text as below. Tell the human, compute that shot first, and keep a version of the story that works without it |

For wind, puddles and steam from a grate the scene fields `wind`, `pfuetzen`, `dampf` are simpler (`format.md`).

## What makes it believable is built

The model paints the matter. That something happened, the scene shows:

- **The source stands there before,** in the picture, and somebody or something set it off.
- **People move away from it,** 0.1 to 0.5 s later: a pose or a sidestep in the `weg`, `schaut`, `kippen`, `physik`.
- **At least two other things answer later,** the near one first: an awning snaps, a crate topples, leaves lift (`schwarm`), a dog runs. A gust, a shock, a splash travels: give each thing its own second, distance divided by speed.
- **The state after is its own objects:** `von` of the new one = `bis` of the old one, in the cut or while the spot is out of sight.
- **The effect never covers who carries the shot.**

## Fields

`effekte`: at most 8 per shot, each with its own text. `ablauf`: global sentences with a window, for what changes everywhere: `[{"text": "the wind picks up", "art": "handlung", "von": 1, "bis": 6}]`.

| Field | Meaning |
|---|---|
| `art` | `huelle` (a region, invisible in depth: the normal case) \| `licht` \| `fest` (solid in depth and outlines: only for what is a thing, a dome of glass, a wave of water. Smoke, dust and fire as `fest`: finding `klumpen`) |
| `text` | what it looks like; for `licht`: where it comes from, its colour, what it falls on |
| `form` | `kugel` `kegel` `strahl` `ring` `saeule` `quader` limit the region. Without a place, only `huelle`: `bild` (the whole picture), `schicht` (a range of depth, things in front of it stay clear) |
| `tiefe` | `schicht` only, required: `[from, to]` in meters from the camera |
| `ort`, `richtung`, `laenge` | position; direction (default up); `laenge` is required for kegel, strahl, saeule and only allowed there |
| `radius` | [start, full] in meters, up to 200; grows during rise and hold. `quader` is a cube with this half-width. For `licht`: [size of the source, reach], first smaller than second |
| `start`, `anstieg`, `halten`, `abklingen` | onset, rise, hold, decay in seconds |
| `verlauf` | own text per phase: `{"anstieg": …, "halten": …, "abklingen": …}`; missing phases use `text` |
| `an` | hangs on an object, `ort` then relative |
| `farbe`, `leuchtet`, `staerke`, `flackern`, `glatt` | read only by the separate effect stage and by `fest`; the model in the normal pass reads the text, so name colour and strength there |
| `stufe` | leave it out. `"effekte"` keeps the effect for a separate stage: a slot, only in the trial profile `voll` |

`form` and `text` are required for `huelle` and `fest`. `bild` and `schicht` take no `ort`, `radius`, `richtung`, `laenge`, `an`. At least one of `anstieg`, `halten`, `abklingen` must be over 0; `verlauf` for a phase of 0 s is an error. An effect running past the end is cut (hint).

**The texts of a place belong to that place.** A text without a time counts from the first frame: "the storm that will come" in `stil` or `ort` is painted at once. What starts later gets its word only in the effect or in a timed text. Finding `fahrplan` names such words.

**Time is coarse:** the model reads text in steps of 8 frames, 0.33 s at 24 fps, and a window is widened by half a step on each side [M]. A flash shorter than that does not exist. Every sudden event has three phases, name each in `verlauf`: cause (short rise), peak (hold), aftermath (longer decay).

**Sound** (`"art": "ton"`) of an effect goes to no model: you make it yourself (`sound.md`), exactly on the frame.

## `plan`: events to check against

Optional, for shots where something happens at once. It goes to no model; `pruefe` checks the scene against it.

`"plan": [{ "was": "A gust tears the umbrella away", "wann": "los", "quelle": "umbrella", "effekte": ["spray"], "reaktion": ["woman", "man"], "dahinter": [], "danach": "bleibt" }]`

| Field | Meaning |
|---|---|
| `was`, `wann` | required: one sentence; a time or moment |
| `quelle` | the thing it comes out of; default: what the effect hangs on (`an`) |
| `effekte` | default: all that start from 0.1 s before to 1.5 s after `wann` |
| `reaktion` | who and what answers to it |
| `dahinter` | what comes to light in or behind it, `[]` = nothing, you have thought about it |
| `danach` | `"bleibt"`, `"weg"`, or the objects that take the place of the source |

One id or a list, at most 12 events. `.venv-video/bin/python python/fahrplan.py <run folder>` shows what the model gets, as pictures and texts, without a model.

## Example 1: a gust with spray

From `szenen/beispiele/film-schirm.js`: the wind itself is invisible, so everything it touches answers when it gets there, at 7 m/s from the back to the front.

```json
"effekte": {
  "spray": { "art": "huelle", "form": "strahl", "ort": [0, 0.25, -8], "richtung": [0, 0, 1], "laenge": 14, "radius": [0.4, 0.7], "start": 2, "anstieg": 0.6, "halten": 3, "abklingen": 1.5,
    "text": "fine spray skimming low over the wet cobblestones" }
}
```

Plus in the scene: an awning per stall with its own second, three `schwarm` of leaves that start one after the other, a woman who is dragged two steps, a man and a boy who jump aside, an old man who catches what the wind took.

## Example 2: rain sets in

```json
"ablauf": [
  { "text": "an overcast sky, the ground still dry", "art": "look", "von": 0, "bis": 2 },
  { "text": "the ground turns dark and glossy, full of ripples", "art": "handlung", "von": 3, "bis": 6 }
],
"effekte": {
  "rain": { "art": "huelle", "form": "schicht", "tiefe": [0.6, 25], "start": 1.042, "anstieg": 2, "halten": 2, "abklingen": 0.9,
    "text": "rain falling", "verlauf": { "anstieg": "the first scattered raindrops begin to fall", "halten": "heavy steady rain, splashes on the ground", "abklingen": "rain easing, drops dripping" } }
}
```

The woman changes from walk to run in her `weg` shortly after the first drops, a man pulls his jacket over his head.

## Example 3: something blows up (unproven)

Seen from where people would stand: far enough that the fire fills a sixth of the frame, the people in front run toward the camera, away from it.

```json
"effekte": {
  "fire": { "art": "huelle", "form": "kugel", "an": "transformer", "ort": [0, 1, 0], "radius": [0.3, 2.2], "start": 1.375, "anstieg": 0.35, "halten": 0.35, "abklingen": 1.3,
    "text": "an orange fireball", "verlauf": { "anstieg": "a white-orange flash bursting out of the transformer box", "halten": "an orange fireball rolling upward, showering sparks", "abklingen": "small flames licking around the burnt box, thin grey smoke" } },
  "glow": { "art": "licht", "ort": [0, 2, -14], "radius": [0.5, 20], "start": 1.375, "anstieg": 0.1, "halten": 0.5, "abklingen": 0.8,
    "text": "warm orange light flashes over the wet street and the backs of the people" }
}
```

What carries it is not the fire: a bucket that rolls past, a cyclist who brakes, papers blown toward us, the lamps of the street going out one after the other.
