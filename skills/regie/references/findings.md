# Findings and fixes

`ERROR` blocks the video, `WARNING` is a judgement call, `NOTE` only informs. Fix the cause, then `pruefe` again.

| Finding | Meaning | Fix |
|---|---|---|
| `unsichtbar` (error with `muss` or `exakt`, else a hint) | a tagged or exakt object appears in no sample | the text says that it lies outside the frame (turn the camera), names the effect that hides it, or what stands in front (`behind "oven"`): another side, or a finished line from `film blickwinkel <film.json> <shot>`. Not meant to be in this shot? `"ohne": ["id"]`, or no `!`. Otherwise compare `ort` and height (`formen <word>`) with the visible area in `camera.md`; the camera usually looks toward -z |
| `muss-tag` (error) | a `muss` text is clearly visible in under half of its time window | unblock it (`behind …` names what is in the way, `film blickwinkel` measures free views), bring it closer, shorten `von`/`bis`, or drop `muss` if optional |
| `kamera-steckt` (error) | camera inside an object or closer than 8 cm | move that camera key or the path |
| `kamera-boden` (error) | camera at or below the floor | raise `ort` y above 0.03 |
| `effekt-verdeckt` (error) | a `fest` effect hides a `muss` object | smaller, behind it, shorter, or `art: "huelle"` |
| `effekt-unsichtbar` (error) | the effect shows in no frame, or a light reaches nothing visible | move it into view; for light raise reach (`radius[1]`) or `staerke` |
| `kamera-im-effekt` | the camera is inside a `fest` effect, which then fills the whole frame | fine as an intended wipe; otherwise smaller, further away, or `art: "huelle"` |
| `plan` | the scene is not ready for an event: the source is missing before it or never seen, nobody really moves in reply, nothing is built behind what breaks open, the swap to the state after is seen, base light is missing. As a hint: an effect in no plan, `quelle` or `danach` left open, a light without `text` | do what the text names; the fields are in `effects.md`. An effect that has no source in the picture (lightning, wind) may leave the question open |
| `fahrplan` | a text that counts from the start names what comes later ("rain", "blast"): the model paints it at once | say the consequence ("wet asphalt", "she ducks") or give the text its time |
| `klumpen` | smoke, dust, fire or a blast has a solid form (`fest`): it stands in depth and outlines and comes back as clay | `"art": "huelle"`: place, time and text, the model invents the shape |
| `text-kurz` | a text window is under one video step (0.33 s) | longer window, one text for several phases, or `licht` for something sudden |
| `kopf-ab` (error if in most samples) | a close shot of a `muss` person cuts off or misses the head | `"ziel": "id.kopf"`, further away or shorter lens. Intended (hands, feet)? Aim at that part: `"id.handR"` |
| `zusammen` | the line says `a+b`, but one of them is missing or cut off for more than a moment | `total`, a shorter lens, another side; if they drift far apart, one line each |
| `ohne-form` (warning for an object's look, note for `details`, `ort`, `stil`) | a text names a thing that has no object, set piece or filled prop; the video model paints it somewhere ("a brick wall with doorways" gave windows in a smooth wall); from `details` it sticks to the outline of its object. In a look the first noun is the object itself; clothes, body, material, weather, light and surface traces are free | place a shape (`formen <word>`, a kit) or delete the word. For words of the `fuellung` line there is nothing to mend: what was not built is not told to the video model either; to have it, `mit`, `ding.*` or a kit |
| `bild-ohne-wirkung` (note) | reference pictures in `bilder` do not reach the video yet, no stage reads them | shape, colour and `text` decide the look |
| `code-mass`, `code-fuss`, `code-mitte`, `code-griff` | your own thing measures or sits differently from what its file says | copy the line from the finding, or move the parts (`code.md`) |
| `code-dreht-schnell` | a part turns over 30° per frame and shrinks in the motion blur | slower, or build it as a disc; harmless on small wheels |
| `code-steht` (note) | `stelle(t)` moves nothing | use `t`, or leave `stelle` out |
| `starr` | for 2 s or more almost nothing moves, or people stand like dolls, also while an effect runs, also in pieces that add up | do what the text proposes; fine if the stillness is meant |
| `traege` | the cut moves less than its `rhythmus` asks | do what the text proposes |
| `unlesbar` (note) | so much motion that no eye can follow | calm the camera or the action |
| `aufbau` (error, film) | a shot cannot be built at all | fix the fields the message names |
| `zu-lang` (note, film) | the same view longer than the `rhythmus` carries | split where the text says, same action from another angle and size |
| `nur-weit` (note, film) | three shots or more, mostly of people, and none comes as close as `halbnah` (from the waist up), nor does the thing the camera means fill half the height | split a shot where the story turns, 1 to 2 s of `nah`, `gross` or `detail`. Right as it is for a film about a place or a crowd |
| `schnitt` (error, film) | a transition, sound or cut rule of the film cannot be built as written | the text names the field to change |
| `laufrichtung` (note, film) | a path changes screen direction from one shot to the next | keep the camera on one side of the path, or cut to a frontal shot in between |
| `besetzung` (note) | a person has no `besetzung` line, or the line leaves out what it names; the engine then rolls dice | add the missing words to the line |
| `gleichmaessig` (note, film) | all shots have about the same length, the film has no pulse | shorter towards the climax, one long shot after it |
| `gleich` (note) | two people in almost the same clothes, three houses with one text | change colour, age or use; ignore for uniforms |
| `EFFORT` (line) | compares height in the frame with the work put in | more form where it says so, one phrase where that is enough. It names a `ding.*` only if one fits; `nothing more exact available` (animals, things that move): smaller in the frame or shorter |
| `gesicht-klein` | head of a `muss` person under 5 % of frame height | move closer or longer lens |
| `kahl` (note, only without `fuellung`) | the image is bare: too few shapes near, around or behind the subject, over 60 % of the frame without any object, nothing cropped in the foreground, no life behind | the `fuellung` line it proposes builds all of that; for single gaps `ding.*` or the kit lines it prints. `"absicht_leer": true` if emptiness is meant |
| `kulisse` (error if a kit of yours is missing completely) | parts of a kit were left out (path, view, camera, another kit); a warning above a third. The text names who stands or walks there, and when | move the kit behind or beside the action; `the camera is inside it`: other side, size or lens. No fix needed if the frame is full enough |
| `kleinleben` | no animal, no leaves in the shot, or too small, hidden or gone too fast to be noticed (a guess from the grey film. Silence is no promise: LTX-2.3 painted none of the finches it let through in a racing shot, 8 runs) | two or three small live things with a cause and a second, near the lens: `dressing.md`, section 4. Meant to be empty: `"absicht_leer": true` |
| `loch` | somebody walks or drives through a wall, so pieces of it are gone | end the path before the wall or turn off; a vehicle that leaves the street with `durch` gets an open street end by itself |
| `lang-schnell` (note) | 2.5 s or longer with fast motion (12 pixels per frame or more; small traffic far behind does not count): the video got less sharp with every frame. Not measured with the current models. A fast second costs about a third more than a calm one | cut where the text says and insert the move it names. `"absicht_lang": true` if the long take is the point |
| `klein` | under 0.4 % of the frame | move closer, longer lens, larger scale, or accept as background |
| `angeschnitten` | an `exakt` object is under 92 % inside the frame | reframe or move it |
| `schwebt` | base above the floor with nothing below; for people on a path the path itself counts, not the lifted feet of a run | set y to 0, or use `auf` / `an` |
| `versinkt` | more than 8 cm below the floor or surface | raise y; for things on furniture use `auf` |
| `durchdringt` | two objects overlap (standing on the floor of an `env.*` does not count) | separate the paths in z or time; if intended, `"erlaubt_kontakt": ["other"]` |
| `greift-nicht` | the hand stops more than 12 cm short of the thing it should hold | person 0.4 to 0.6 m in front of it, or the thing at wrist height: table in `actions.md` |
| `tempo` | path speed does not fit the gait | walk 0.4–2.2, jog 2–4, run 3.5–9, crouch up to 1 m/s; change `t`, distance or `gang` at the time the text names. A step within a pose does not count |
| `kamera-schwenk` | over 60°/s, in `treibend` and `werbung` over 220°/s | more time between keys, smaller angle, or cut into two shots |
| `kamera-tempo` | over 12 m/s past the subject; riding along with it does not count | shorter way, more time, or ride along (`begleiten`, `verfolgen`, `vorweg`) |
| `achsensprung` | camera crosses the line between two people | keep the next key on the same side |
| `rutscht` | a foot on the ground slides over 25 cm/s; running, sitting and turning on the spot do not count | path too fast or too slow for the `gang`. In a film `alles` replaces the simple gait of every figure whose `bewegung` line says `erzeugen` or `posen`: ignore it there. For `exakt`, `glaetten` and `"natuerlich": false` it stays in the video. For a single scene: `.venv/bin/python python/bewegung.py szenen/<name>.json` writes `<name>-natuerlich.json` (people only), then check and render that name |

`COST` estimates the model time of the shot (M4 Pro, models loaded), for a film also per 30 s. Shorten or calm the most expensive shots first; if it offers another length, take it.

## Format errors

| Message | Fix |
|---|---|
| `laenge: … required`, `radius: …`, `text: missing`, `tiefe: …`, `stufe: …`, `the effect has no place` in `effekte` | see the effect fields in `effects.md` |
| `the shape is in no frame` | a `fest` effect needs `anstieg` or `halten` of at least one frame; without a shape use `huelle` |
| `film name and id together at most 63 characters` | shorten the film name or the shot id |
| `ton: … has no audio track` | the file has no audio stream, pick another |
| `field "x" unknown` | typo; the message lists the allowed fields |
| `time "x" not readable`, `moment "x" does not exist` | number or `moment+0.5`, define it in `momente` |
| `is outside 0 to …` | all times within the shot (after rounding to 8k+1 frames) |
| `form: "x" does not exist` | look it up with `formen` |
| `auf: at x=…, z=… there is no "y" underneath` | move `ort` over the surface |
| `moves, use "an" for that` | `auf` only for resting carriers |
| `refers to itself in a circle` | break the `an`/`auf` chain |
| `is outside the project` | `bilder` and `bewegung` are relative paths inside the project |

`NOTE … no "text"` means the model will guess the appearance: add `text`, for people `besetzung` is enough.
