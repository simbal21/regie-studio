# Camera

One line per shot is enough: the engine computes distance, height, aim and speed.

`"until move subject size>size lens side angle device | why"`, order free, e.g. `"4.5 vorweg nurse.kopf halbnah>nah 50mm tief hand 0.3 | she decides"`. In a single scene the same words stand in `"kamera": "…"`, without the time.

| Word | Means |
|---|---|
| `a>b` | from a to b: size, lens, angle, side |
| `a+b` | both stay in the frame, with `total` and `halbtotal` from head to toe: far apart, the camera goes further back. One of them missing or cut off: finding `zusammen` |
| `nurse.kopf` | aim at a body part (`gesicht` `rumpf` `hand` `handL` `handR` `fuss`), sizes as on the person |
| `65%` | size as share of the frame height; over `100%` the feet are cut off |
| `dann` | a second move, blended with the first: `stand man nah dann 0.4s reissschwenk nach door` |
| `0.4s`, `20°`, `1.5m` | length of a move, side or turn in degrees, width of `gleiten` and `vorbei` |
| `blickraum`, `mitte` | room in front of the gaze, centre |
| `hand 0.4`, `stativ` `dolly` `steadicam` `drohne` `ausleger` | device, with strength |

No line that fits? `node src/cli.js film blickwinkel <film.json> <id|from..to> [subject]` measures views and prints finished lines with a sheet.

## Moves

| `art` | What the camera does | Extra |
|---|---|---|
| `stand` | stays, pans after a moving subject; a new size zooms | |
| `heran`, `zurueck` | in or out | |
| `gleiten` | drifts sideways, eyes on the subject (default if you name no move) | `weite` |
| `begleiten` | beside the subject | |
| `verfolgen`, `vorweg` | behind, or ahead looking back | |
| `umkreisen` | orbits | degrees (90, sign = direction) or side |
| `kran` | rises or sinks | `augenhoehe>hoch` |
| `schwenk`, `reissschwenk` | turns on the spot, the whip in 0.4 s | `nach` id, or degrees (+ = right) |
| `vorbei an lamp` | past a thing that stands large and cropped at the edge | `30%` = share of the frame it covers |
| `enthuellen`, `verhuellen` | comes out from behind a thing, or ends behind it | `hinter` id |
| `dollyzoom` | subject keeps its size, background stretches | `24mm>70mm` |
| `pov` | through a person's eyes | `nach` id |
| `schulter` | onto the subject over the shoulder of `ueber` | `links` = other shoulder |

Sizes: `total` (small in its world) `halbtotal` (head to toe) `amerikanisch` (above the knees) `halbnah` (hips up) `nah` (chest up) `gross` (head, shoulders) `detail` (eyes to mouth). On things they count relative to the thing: `halbtotal` = all of it, also a long car or bus seen from the front.
Angles: `augenhoehe` `tief` `froschperspektive` `hoch` `vogel` `schraeg` (tilted). Sides: `vorn` `vorn_rechts` `rechts` … `vorn_links`, from where the subject faces. For `a+b` they count from the common direction of travel when the camera rides along (`begleiten` `verfolgen` `vorweg`), else, and for points, `vorn` = +z.

**Long form,** for what a line cannot say: `"kamera": { "halterung": "steadicam", "staerke": 0.2, "fahrten": [{ "art": "heran", "motiv": "man", "groesse": ["total", "halbnah"], "dauer": 3 }, { "art": "umkreisen", "grad": 90 }] }`. A move inherits what it does not name. Only here: `motiv` as point, `winkel` in degrees (-60 to 85), `platz` `links` `rechts` or -0.8 to 0.8, `kopfraum` 0 to 0.5, `bis` with a moment. `verlauf` (also as a word in the line): `sanft` `gleich` `anziehend` `bremsend` `ruckartig` `anhalten`; without it the move is already under way at the cut, as if filmed.

## When size and side count

- `vorweg`, `verfolgen`, `begleiten`, `heran`, `umkreisen`, `kran`: in every moment. Riding along, the camera keeps an arm's length away and takes a longer lens instead of coming closer.
- `stand`: where the subject is at the start; whoever walks on gets bigger, smaller or turns the back. If somebody runs past the camera and stops there, size and side count at that stop. Seen from behind although you asked for the front: a hint says so.

## Close to someone who runs

A head bobs with every step. From about 30 % head height in the frame the camera follows two thirds of that by itself and holds calmer the closer it is, so the face stays readable. Still:

- Aim at the head: `vorweg nurse.kopf halbnah>nah 35mm`. Speed belongs in the wide shot, the face in the calm one: reach `gross` at the end of a run, not at its start.
- `hand 0.2` to `0.4` near a face. More shake adds blur, not energy.

## Choosing

Ask what the viewer should feel or learn. One idea per shot, one or two moves.

| Intent | Good choice |
|---|---|
| where are we | `total`, slow `kran` or `stand` |
| draw into a thought, tension | slow `heran` to `nah` or `gross` |
| isolation, loss | `zurueck` or `kran` up to `total` |
| energy, pursuit | `vorweg`, `verfolgen`, 24 to 35 mm, `tief`, `hand` |
| speed past the viewer | `stand` low and close to the path, she runs past the lens |
| being there, not watching | `vorbei`, `schulter`: something half hides the view |
| power, weakness | `tief`, `hoch` |
| something is wrong | `schraeg`, `dollyzoom` |
| surprise | `reissschwenk`, `enthuellen` |
| dialogue | `schulter` A, cut, `schulter` B from the same side of their line |

- Speed reads from things that pass close to the lens, not from camera speed.
- **While the camera travels along, cut rarely:** the ride is the tension. Cut when standing views change.
- Change size and side clearly from shot to shot; the same view twice in a row looks like a mistake. A new viewpoint is a new line, not a second move: `pruefe` warns when the camera would have to jump.

## Own keys

```json
"kamera": { "halterung": "steadicam", "staerke": 0.2, "folgt": "car",
  "schluessel": [{ "t": 0, "ort": [0, 1.5, 6], "ziel": [0, 1, 0], "mm": 35, "halten": 0.5 }] }
```

Never together with moves. `ziel`: point, id or `id.kopf`. `folgt` keeps one object centred (not for objects with `an`). `rollen`: degrees. In a film `t` counts on the clock of the scene, not from the cut. In 768×512 the visible height at distance d is 16.6 × d / mm, the width 1.5 times that. `node src/cli.js kamera scene.json 0.5` (or `film` `kamera` with `einstellung`) turns moves into keys to fine-tune.

`staerke`: `handheld` 0.15 calm, 1 wild; `sticks` locked off (default for keys), `dolly` barely perceptible, `crane` slow arcs, `steadicam` floating, `drone` large and smooth.

## Rules

- No camera moves in texts: the scene carries them. How the picture feels belongs in `stil`: "35mm film footage, handheld, soft overcast light, fine grain".
- `kamera-schwenk` warns above 60°/s, in `treibend` and `werbung` above 220°/s. Fine when someone races past the lens, otherwise give it time.
- Two people: stay on one side of the line between them (`achsensprung`). One runner: stay on one side of the path (`laufrichtung`).
- Never `stand` in a lane: with a vehicle x, `stand x vorn` is run over as soon as it drives off, `hinten` when it reverses. Beside the lane (`vorn_links`, `vorn_rechts`) or ride along.
- `kamera-steckt` or something in front of the subject (`davor steht "oven"`, often your own large kit): another side, 10 to 20° are often enough, or a line from `film blickwinkel`, which measures how free each view is.
- A `pov` owner is out of the picture on purpose and not reported.
