---
name: regie
description: Direct and render video with the regie 3D engine, from a single sentence to a finished film (place, people, action and camera as data, own 3D things as Three.js code, turned into footage by local video models). Use when asked to create, direct, storyboard, edit, grade or check a video, film, shot, scene or effect with regie.
---

# regie: directing

You write place, people, action and camera as short JSON, and what the film lives on as free Three.js code. A local dresser fills the rest of the world. The engine turns it into depth, outlines and motion, then one video model paints the whole shot in a single pass from that and your texts. The look comes last, sound is planned with the picture. **Place, shape and motion come from the scene, look only from your words:** a colour no text names is lost. What should be in the film needs a shape and a motion; named only in text, it gets painted anywhere or not at all.

Field names are German, exactly as shown; unknown fields are errors.

## Think first

**Five lines before any JSON.** Cannot fill one? Change the idea, not the wording.

1. Who wants what, and what gets in the way?
2. What is different at the end?
3. What do we see first, and why there?
4. What moves in every second, small life (birds, leaves) too? List it.
5. Why does the camera stand there?

Then:

- **Cause, peak, aftermath.** People react 0.1 to 0.5 s after the cause, away from it; two other things answer later.
- **One carrier** per shot, at least 45 % of the frame high where it counts, never hidden by an effect. One thing differs from the rest, eyes go there.
- **Purpose and speed.** Something travels all the time. Slow and careful looks fake; faces and hands that move fast stay small.
- **Cut** in the middle of a motion, unequal lengths, one long rest at the end. Up to 4 s a shot. At least one shot close: the face that understands, the hand that acts.
- **Sound:** which one does it all run toward, what runs under everything?

## Write it short

One to three scenes of 5 to 12 s. Meters, seconds, degrees; `y` up, floor 0, `blick: 0` faces `-z`.

```json
{
  "name": "last-bus", "rhythmus": "erzaehlend",
  "welt": { "fuellung": "small harbour street after rain, early evening, windy" },
  "szenen": { "kai": {
    "sekunden": 8, "momente": { "ruf": 3 },
    "objekte": {
      "nurse": { "form": "person.woman", "text": "the nurse!", "besetzung": "slim woman, 28, brown bob, dark red coat, blue jeans, brown boots",
        "weg": "0 -1 -9 walk durch | ruf -0.6 -4.8 walk | 8 0.4 13 run durch", "schaut": "ruf bus" },
      "bag": { "form": "prop.backpack", "an": "nurse.ruecken", "text": "worn green backpack" },
      "bus": { "form": "vehicle.bus", "text": "a red city bus", "weg": "0 2.6 2 | ruf 2.6 2 | 8 2.6 40 durch" }
    },
    "handlung": { "nurse": "..ruf she walks, tired | ruf.. she sees the bus leave and sprints" }
  } },
  "einstellungen": ["2.4 vorweg nurse halbtotal>halbnah 35mm hand 0.3", "3.6 vorweg nurse nah 50mm | the bus leaves", "5.6 stand nurse total 24mm tief", "8 vorweg nurse halbtotal 35mm hand 0.3"]
}
```

| Field | Sentence |
|---|---|
| `fuellung` | one line: the place itself (yard, lane, kitchen; a trade alone is a guess), era or people, weather, hour; per film (`welt`) or place (`szenen.x`). It builds walls, props, passers-by, traffic, light |
| `weg` | `time x z` or `time x y z`, then gait or pose, `[durch]`, points split by `\|`. The gait belongs to the way there: walk 1 to 2, jog 2 to 4, run 4 to 8 m/s, the old and children slower. `durch` = no stop |
| `schaut` | `time target` |
| `text` | look in a few words, colour first; `!` = must be seen in every shot, only for who is in all |
| `besetzung` | people, always: age, build, hair, top, trousers, shoes, with colours |
| `stil` | light, film stock, feel of the camera; goes to the model word for word |
| `handlung` | `from..to what happens`; body verbs (dodges, grabs, stumbles) move the body |
| `an` / `auf` | hangs on `nurse.handR` / stands on a thing |
| `einstellungen` | camera lines on one clock: cuts change the view, the action runs on |

**Camera line:** `until move subject size>size lens side angle device | why`, order free, `dann` adds a second move, `a+b` keeps both in frame.
Moves: `stand` still, `heran` in, `zurueck` out, `vorweg` ahead of a walker, `verfolgen` behind, `begleiten` beside, `umkreisen` around, `kran` up, `schwenk` pan, `schulter ueber x`, `pov`. Sizes, wide to tight: `total halbtotal amerikanisch halbnah nah gross detail`. Sides `vorn rechts hinten links`, angles `tief hoch vogel`, `hand 0.4`.

**Spend your words where the camera looks:** people, what they hold, hit or look at, things only you can build. The dresser does the rest, your objects win over its own, paths stay free. A following camera can still end up in leaves: look at the frames. Steer it with `{"text": "…", "dichte": 0.3, "mit": ["radler"], "ohne": ["passanten"]}`, change one filled thing by naming its id with one field. `FILLED` in `pruefe` names the place it built: wrong, set `"ort"`.

## Build it or say it?

Its largest height in the frame decides:

| Height | Enough |
|---|---|
| under 6 % | nothing, or a phrase on what is there |
| to 15 % | a simple shape of the right size: `prop.*` |
| to 40 % | a finished model `ding.*`; a person with `besetzung` |
| above, or it does something | the exact thing: `ding.*` that matches the text, else **your own, `code.*`**: outline, parts and motion exact, surface left to the models |

**Your own thing:** tool `ding`, one Three.js file, seen in seconds, moves, carries people and loads (`code.md`).

One step more for hands, products, mechanics, vehicles, `!`. One less for trees, water, rocks, crowds and what flashes by. Motion alike: small, a path; large, gait plus `handlung`; any gesture, a pose with its second (`actions.md`). **Natural motion only fills in: a weak pose stays weak.** `EFFORT` in `pruefe`: where more shape pays.

## Flow

1. `formen` with a search word: ids and sizes. Nothing fits: `ding`.
2. `film` `pruefe` until `0 errors`; mend with `aenderung` (merge patch: **lists are replaced whole**, null deletes). `traege`, `starr` = too little motion: faster paths, closer camera, not more words.
3. **Watch the grey film, every second,** four pictures a second as a strip (`directing.md`, 7). No findings is not proof. Now the sound: `sound.md`.
4. New scene, once: show the strip to a small model without your plan. Another story? Rebuild.
5. `film` `brett`: a storyboard for the human, before any video.
6. `film` `alles` computes, `stand` reports. `aendern` recomputes one object, a time span or faces. Then, in seconds: sound again, look, lettering.

Without MCP, and for sound: `node <regie>/src/cli.js`.

## Text

- English, visible: material, colour, clothing. Not "sad" but "shoulders drop". No ids, camera moves or lettering (`schrift` in a film).
- What changes the outline (hat, long coat, bag) must be a shape.
- Small things (stains, drops, loose threads) are text on their object, timed if later.
- Dust, haze, spray: place, time and text, never a body (`effects.md`). Dense smoke, fire, explosions: unproven.

## Load when needed

No file access: tool `anleitung` returns these, `teil` one section.

| `references/` | When |
|---|---|
| `storyboard.md` | from a wish to a film, with the human |
| `directing.md` | size, lens, light, rhythm; curing stiff or cheap |
| `camera.md` | moves, own keys |
| `editing.md` | film file, cuts, titles |
| `sound.md` | every film |
| `actions.md` | carry, grab, stumble, door, chase |
| `code.md` | your own things and scenes as code |
| `format.md` | every field |
| `dressing.md` | steering the dresser, small life |
| `places.md` | staging inside a finished `env.*` |
| `effects.md` | `effekte`, `plan`, anything sudden |
| `light.md` | words for surface, sky, lamps |
| `looks.md` | lens, film stock, colour |
| `findings.md` | a finding you cannot resolve |

`szenen/beispiele/`: `film-schirm.js` (first) `film-kueche` `film-autobahn` `film-wald` `film-raumstation`.
