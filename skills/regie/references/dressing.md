# Dressing: who lives here?

Left alone, video models paint clean ground, bare walls, new clothes and nobody else in the world. That emptiness is what looks artificial. The dresser (`fuellung`) fills the place with shapes; you tell it who lives there, and you dress the people and the few things the story touches.

**Only what has a shape reaches the film.** The model paints what depth and outlines show, it adds nothing reliable to a blank wall. Texts name material, colour and state of a shape that is there. Colour words are not decoration: a colour no text names is lost.

## 1. Find out, then dress

Answer questions, one line each, before any JSON; the things follow from the answers.

| Ask | It gives you |
|---|---|
| Who uses this place daily, for what, since when? | trade and era in the `fuellung` line, groups for `mit` |
| What happened five minutes ago, what is about to? | the one thing out of place, a half-unloaded van |
| Which season, weather, hour, and since when? | light, wind, wet ground, how people are wrapped up |
| Each person: coming from where, going where, dressed by whom? | `besetzung`, bag, wrong shoes for the weather |
| What does not belong here, but has a reason? | the one thing nobody would invent: build it yourself (`code.md`) |

Example of the step, not of the content: "night nurse, last bus, it has rained since noon" becomes flat white shoes, a coat over scrubs, a lunch box in the hand.

- **Why is it here?** No answer, no thing.
- **Could it stand in any other film?** Then it is filler. Keep one at most, or make it particular.
- **Do two things know each other?** A ladder and a half-painted shutter tell a story, two loose props do not.

## 2. Steer the dresser

From coarse to fine; stop as soon as it fits.

1. **The line.** Name the place itself first (back yard, lane, kitchen); a trade alone only guesses it. Trade, money, era, crowd, weather and hour all change what is built: "fish market lane, poor, early morning, windy" is another place than "elegant shopping street, afternoon".
2. **`mit`, `ohne`, `dichte`.** `mit` takes life (`radler`, `waesche`) and groups of things (`werkbank`, `umzug`, `cafe`; a wrong name prints the list). `pruefe` answers with `FILLED`: the place it understood, every id and group that stands there, and what found no room.
3. **One filled thing.** Name its id with one field: `"haus_l2": { "look": "burnt-out brick house" }`, or take it out with `ohne`.
4. **Your own thing,** when the camera looks at it: `ding.*` if one fits, else your own `code.*` (`code.md`), for a whole wall `kulisse` with `geschichten` or own `teile` (`format.md`). It wins over the dresser's.

Before closer work ask `film` `pruefe`: `EFFORT` tells what is large enough in the frame to deserve it, `ohne-form` names things that stand only in your text.

A bare place can be the point: `"dichte": 0.1` and `"absicht_leer": true`, few exact things with good surfaces.

## 3. People

`besetzung` builds and describes them at once: age, build, hair, top, trousers, shoes, each with a colour. What it cannot say (hat, bag, umbrella) is an object `an` the body part.

- **No clones.** Neighbours differ in at least three of: age, build, direction, pace, coat, colour, what they carry. The dresser's passers-by do that already. For a crowd of your own use three or four small `schwarm` with other `form`, speed and direction.
- The hero's colour appears nowhere else in the picture.

## 4. Small life

A place without birds, a dog, a leaf in the air looks dead. The dresser adds some when your line or `"mit": ["tauben", "laub"]` names them, but not where the camera sees them well. **Plan two or three small live things into every shot before you build it**, one line each: what, why now, at which second, how near.

- **Why now?** The same thing the shot is about disturbs them: birds go up because the car comes, the dog jumps back with its owner.
- **Near the lens.** From the side of the picture, between lens and subject, not over a face. At 24 mm and 3 m a flying pigeon spans about 29 % of the frame height, a sitting one 13 %. At 9 m that is 10 and 4 %, and nobody notices it. Behind the subject it is gone.
- **Long enough.** With a fast camera a bird at the roadside is past in 0.2 s. Let it fly along for a second: its `weg` runs beside the camera path, 2 to 4 m ahead.

```json
{ "pigeons": { "form": "animal.bird", "text": "grey pigeons", "ort": [1.2, 0, -4], "scheu": 3, "schwarm": { "art": "gruppe", "anzahl": 7, "raum": [2, 0, 2] } },
  "sparrow": { "form": "animal.bird", "text": "a small brown sparrow", "weg": "0 -1.4 1.5 1.8 | 1.5 0.2 1.7 1.4 durch | 3 2.2 2.4 -0.5 durch" },
  "dog": { "form": "animal.dog", "text": "a pale brown dog", "ort": [-1.6, 0, -3], "scheu": 2.5 },
  "leaves": { "form": "ding.blatt_braun", "text": "dry brown leaves in the wind", "ort": [0, 0, 1], "schwarm": { "art": "treiben", "anzahl": 200, "raum": [5, 2, 5], "tempo": 1.6, "richtung": [1, 0, 0.2] } } }
```

`scheu` starts them by itself when somebody comes that near. A bird on a `weg` flies when it is in the air or faster than 1.5 m/s. `pruefe` warns with `kleinleben` when a shot has nothing of this, or when it is too small or too short to be noticed.

**`pruefe` being silent does not mean the video model paints them.** LTX-2.3, 768×512, not repeated with 2.5: a passer-by a quarter of the picture high, almost still and there for the whole shot, came out in 4 of 4 runs. In a racing shot two spectators, a dog and ten finches, each in the picture for 0.1 to 1.1 s and moving 17 to 84 pixels per frame, came out in 0 of 8, and with the usual depth binding the finches became dark rags in the air. Our guess, not tested: give small life the calm shots, a quarter of the picture high, slow across the picture, for a second or longer. In a racing shot, look at the result and take them out if they turn to rags.

## 5. Full, but readable

Fullness distracts only when it competes. Give the subject what the rest does not get:

- **Light:** strongest contrast at the subject, clutter in half-shadow.
- **Calm around the head:** a plain patch behind it; nothing grows out of it. If something does, move the camera side first, then use `ohne`.
- **Clusters and gaps:** things gather at walls, corners, doors; the way people walk stays free.
- **Near the lens:** something passing at the edge gives speed and depth, never over a face.
- **Motion behind** is smaller and slower than the action. Nothing crosses the face at the decisive moment.

## 6. Across shots

- One `fuellung` in `welt` is one place with four sides, the same in every shot. Another place: its own `fuellung` in `szenen.x`.
- Same thing, same words, in every shot.
- Things change forwards only: the cup empties, the light climbs.
- Each shot lets the viewer discover one thing the previous one could not show.

## 7. Look

`film` `brett` shows every shot before any video. Go through corners, ground, walls, far background, clothes, hands and name the emptiest spot of each shot by place. Ask section 1 again for that spot, then change the line, `mit` or one thing. Stop when the spot is hard to find **and** the small picture still leads the eye to the subject first.

Four places from one line each: `szenen/beispiele/film-kueche.json`, `film-autobahn.json`, `film-wald.json`, `film-raumstation.json`.
