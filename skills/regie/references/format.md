# All fields

SKILL.md shows the short form of a film; the film file is in `editing.md`, camera in `camera.md`, plan, stages and effects in `effects.md`. This is everything a scene, a world and an object can have. Short and long form mix freely, down to the single field.

## Short form

| Short | Long |
|---|---|
| `"weg": "0 -1 -9 walk durch \| 1.5 -0.6 -4.8 halten 0.4 \| 4 0.4 0 6 run bremsend"` | `weg` as a list of points. After time and place, in any order: gait, `verlauf`, `durch`, `halten n`, `blick n`, `kippen n`, `rollen n`, `groesse n`, `ueber x z`, a named pose |
| `"schaut": "0 door \| 1.4 0 1.6 5 \| 2.6 -"` | `schaut` as a list; three numbers = a point, `-` lets go |
| `"text": "the nurse!"` | `"tags": [{ "text": "the nurse", "muss": true }]` |
| `"handlung": { "man": "..1.6 he walks \| 1.6..hit he turns \| hit.. he runs" }` | `tags` with `"art": "handlung"`, `von`, `bis` on `man`. Only in a film: in `szenen.x` or in a shot; a single scene needs the `tags` |
| `"kamera": "heran man halbnah>nah 40mm hand 0.3"` | `kamera` with `fahrten` |
| `"stapel": [3, 2]`, `"schwarm": "26 bersten hit tempo 3"` | see Dynamics |

Named poses: `lenker` (hands on a wheel or handlebar, seated or standing) `ducken` `greifen_vorn` `sitzen_vorgebeugt` `schreck` `vorgebeugt`, and with `_l` or `_r` for the side: `ausweichen` `stolpern` `hand_boden` `hochdruecken` `lehnen`. Also `"gelenke": "lenker"`.

## Filling

`"fuellung": "narrow old town lane after rain, evening"` in `welt`, in `szenen.x` or in a single scene. It reads place, era, trade, weather, hour, wind and how crowded it is, puts the street or room around the paths of your people and vehicles and sets `ort`, `wind`, `licht` where you did not. Vehicles you direct drive in a lane, so write their paths freely; walls stay clear of every path and every fixed camera. A camera that follows something, above all in the air through a `park` or `wald`, can end up in the leaves: look at the sheet, then lower `dichte`, take `"ort": "feld"` or move the camera.

| Field | Rule |
|---|---|
| `text` | the line, up to 600 characters |
| `ort` | `gasse` `markt` `platz` `hof` `hafen` `strasse` `autobahn` `wald` `park` `feld` `kueche` `backstube` `bar` `laden` `werkstatt` `buero` `labor` `lager` `fabrik` `schlaf` `wohnen` `raumstation`. A place word beats a trade: "bakery back yard" is a `hof`. With a trade alone ("bakery", "clinic") the place is a guess, and `FILLED` says so with this list. Then, or if the line names none: `{"text": "hospital corridor at night", "ort": "labor"}` |
| `dichte` | 0 to 1, how full |
| `mit` | what must be there, a kind of life: `passanten` `gaeste` `verkehr` `radler` `waesche` `kabel` `wimpel` `lichterkette` `tuecher` `tauben` `moewen` `voegel` `katze` `hund` `laub` `papier` `dampf`; or a group of things (`geschichten` under Kulisse), in any place. What found no room stands in `FILLED` after `No room here for` |
| `ohne` | what must not: the same names, a part (`balkon`), or an id from the line `FILLED` that `pruefe` prints (`insel_1`) |
| `breite` `laenge` `hoehe` `achse` `mitte` `seed` | size in meters; long axis `x` or `z`; shift sideways; another arrangement |

Leaves, paper, steam and animals never come by themselves: the video models are not tested with them. Your own objects and kits always win: they are placed first, the dresser fills around them, and an object of yours with the id of a filled one replaces it. Things the line names but nobody built (finding `ohne-form`) are kept from the video model too. To change one filled thing, name its id with only that field: `"haus_l2": { "look": "burnt-out brick house" }`.

## Scene

| Field | Rule |
|---|---|
| `name` | a-z, 0-9, `-`, up to 64 |
| `sekunden` | over 0, up to 20 (a scene in a film's `szenen` up to 60); rounded to 8k+1 frames, at 24 fps to thirds of a second (2.4 becomes 2.33). Times up to the wished length still count as the end |
| `fps` | 8 to 60, default 24 |
| `groesse` | [width, height], multiples of 128 for the video; default [768, 512] (3:2, the tested size), upright [512, 768]; wider [896, 512] or [1152, 640], slower and unproven |
| `seed` | integer from 0, default 1 |
| `stil`, `ort` | global texts; the filling writes both |
| `fuellung` | see above |
| `code` | `{name: text}`: the things of this scene inside the scene itself. Finished runs carry it, by hand write files |
| `momente` | `{name: time}`; a time is a number, `"name"`, `"name+0.5"` or `"name-0.5"` |
| `objekte` | `{id: object}`, 1 to 200; ids a-z, 0-9, `_`, not `boden` |
| `kamera` | required in a single scene, see `camera.md` |
| `licht` | base light, see Light |
| `wind` | 0 to 2, or `{ "staerke": 1, "richtung": 90, "boeen": 0.5 }`: moves cloth, cables, plants |
| `pfuetzen` | up to 12 puddles that mirror: `[{ "ort": [1, 0, -3], "radius": [1.2, 0.6], "kurs": 20 }]` |
| `dampf` | up to 8 sources of drifting steam: `[{ "ort": [2, 0.1, -4], "menge": 1, "breite": 0.4, "von": 1 }]` |
| `leben` | 0 to 2, default 1: life in everybody and everything, see Dynamics. 0 switches it off |
| `tempo`, `stoesse` | slow motion; shocks, see Dynamics |
| `plan` | what happens and what must be ready for it, up to 12 of `{was, wann, quelle, effekte, reaktion, dahinter, danach}`, see `effects.md`. In a film in `szenen.x`. Never sent to a model |
| `ablauf` | list of `{text, art, von, bis, stufe}`, up to 40; `art` default `handlung`, `stufe` as in a tag |
| `effekte` | `{id: effect}`, up to 8: `art` `text` `form` `tiefe` `stufe` `ort` `richtung` `laenge` `radius` `an` `start` `anstieg` `halten` `abklingen` `verlauf` `farbe` `leuchtet` `staerke` `flackern` `glatt`, see `effects.md` |
| `absicht_leer`, `absicht_lang` | `true`: the bare image, the long fast shot is meant, no finding |
| `details` | older form, `{vorn, mitte, hinten, boden, luft, leben}` with lists of texts; also a list on objects, where it hangs on that object's outline: surface and condition only ("chipped edges, wet"). Things of their own need a shape |

## Object

| Field | Rule |
|---|---|
| `form` | id from `formen`: `ding.*` are finished models with real materials; `code.<name>` is your own thing from `dinge/<name>.js` (`code.md`); `person.*` `vehicle.*` `animal.*`; `prop.*` `furniture.*` `prim.*` are plain shapes. Or `skelett` with `bewegung` (then no `ort`, `blick`, `weg`, `an`, `auf`, `pose`, `gelenke`, `groesse`) |
| `text` | see Short form |
| `besetzung` | people: one line that gives body, face, hair, clothes and their colours, to the engine and to the video text: `"slim woman, 28, dark brown ponytail, rust-red jacket, black trousers, white sneakers"`. Also `heavy` `athletic` `tall`, `asian` `african`, `beard` `stubble`, `bald`, `1.72 m`; hair `bob` `ponytail` `braids` `bun`; `tights`, `overalls`, `dress`, `tracksuit`. A crowd without it gets different people by itself |
| `farbe` | `"#rrggbb"`; **seen only in the storyboard and by the slots**, the model reads the colour in `text`: always name it there, also for `code.*` |
| `werte` | knobs of a `code.*` thing: `{ "tempo": 2 }`, names from its `export const werte` |
| `genau` | `exakt` (watched most strictly, keeps its own colour) \| `gefuehrt` (default) \| `frei` (the model may repaint its shape) |
| `ort` | [x, y, z]; default first `weg` point or origin |
| `blick` | heading in degrees, 0 faces -z |
| `groesse` | scale factor over 0, or `[width, height, depth]` as three factors |
| `kippen`, `rollen` | degrees: `kippen` + tips the top forward (where it faces), `rollen` + to its right. It turns around its own middle and its lowest point stays at `ort`: `"rollen": 90` lays a bottle down |
| `von`, `bis` | times between which the object exists, with everything attached to it; its `tags` follow |
| `auf` | id of a resting object; `ort` y is the height above its surface |
| `an` | id of a carrier; `ort` is relative to it, it tips and rolls along. On people a body part: `"woman.handR"` `.handL` `.kopf` `.ruecken` `.rumpf`, see Attach |
| `pose` | stand walk jog run sit lie crouch gesture fall. `"auf": "bench", "pose": "sit"` sits on it |
| `gelenke` | degrees: shoulderLX/RX/LZ/RZ, elbowL/R, hipLX/RX/LZ/RZ, kneeL/R, torsoX/Y/Z, headX/Y/Z |
| `fuehrung` | one `person.*`: who moves the body. `exakt`: your joints, as written \| `glaetten`: the same, softened between your poses \| `posen`: natural motion that passes through your poses, also for somebody who only stands \| `erzeugen`: natural motion, your poses are dropped. Defaults: Dynamics, Who moves the body |
| `weg` | list, `t` rising |
| `schaut` | people only: `"id"`, `[x, y, z]`, `"kamera"` or `[{t, ziel}]` (`ziel: null` releases) |
| `scheu` | `animal.bird` `.cat` `.dog` without `weg`: starts or runs when somebody comes closer than this many meters (0.2 to 20) |
| `erlaubt_kontakt` | ids it may touch |
| `leben` | overrides the scene value for this object |
| `physik`, `schwarm`, `stapel` | throw, fall, topple, swing; many from one line, see Dynamics |
| `kulisse` | instead of `form`, see Kulisse |
| `tags` | list, see below |
| `bewegung` | one `person.*`: motion file for the body, written by natural motion; `weg` stays for the camera and the checks |
| `haar`, `haarfarbe`, `teil` | older form of `besetzung` and of `"an": "woman.handR"` |

**weg point:** `t` required; `ort` (default: stays where it was), `gang`, `halten` (seconds standing), `blick`, `gelenke`, `ueber` (list of places in between), `verlauf`, `durch`, `kippen`, `rollen`, `groesse`. What is missing keeps its value.

- `gang`: default walk; who starts with `"pose": "sit"` stays seated until the path really leaves, and stands up in time. `"gang": "sit"` on the last point sits down on arrival.
- `blick`: people turn to it while standing. Things turn on the way: over 180 or a difference of 360 counts literally. Turntable: `[{ "t": 0, "blick": 0 }, { "t": 4, "blick": 360, "verlauf": "gleich" }]`. Drift: a car on its path with a `blick` across the direction of travel on the middle point. Without `blick` vehicles face where they drive.
- Roll-over: `"rollen": 360` on the last point. Tipping over: `{ "t": 1.2, "rollen": 90, "verlauf": "anziehend" }`.
- With `an`: points without `ort` stay on the carrier and only turn, tip or grow; points with `ort` leave it.

**Attach.** Without `ort` the grip is found: the hand holds cups and sticks near the bottom, toolbox, bucket, suitcase, bag and basket hang from their handle, a hat sits on top, a backpack lies on the back, and the arm is lifted unless you set its `gelenke`. With `ort` it counts from the middle of the part, in its axes. The same names work for `effekte`. A person `an` a sedan, suv, pickup or van without `ort` sits at the wheel, and the cabin gets windows. For shots inside a car use `env.carInterior`.

**Camera on a body part:** `"ziel": "woman.kopf"` in `schluessel`, `motiv` and `nach` in `fahrten`; also `gesicht` `rumpf` `hand` `handL` `handR` `fuss` `fussL` `fussR`. Sizes work as on the person, but centred on that part.

**tag:** `text` required; `art` `look` (default) \| `handlung` \| `ton`; `muss`; `von`, `bis` (default whole shot); `bilder` (reference pictures; the video does not read them yet); `stufe`: leave it out, the one pass reads everything. Only for slots: one or a list of `umwelt` `oberflaeche` `menschen` `effekte`, for `ton` of `umwelt` `ton`. A sound near an effect goes to `ton` by itself: you make it afterwards. The short form (`text`, `handlung`) has no `stufe`.

A `look` tag without `von`/`bis` is the object's appearance. Everything else is a timed action. `ton` tags describe sound and apply globally.

Signs of `gelenke` (measured): arm and leg `X` + forward, `Z` - outward; knee + bends; **elbow - bends forward**; `torsoX` and `headX` - forward/down, + back/up; `Y` + turns left; `Z` + tilts right.

## Kulisse

Set kits. The filling uses them; write one yourself only for a wall or area it does not give you. An object with `kulisse` instead of `form`: one line, many shapes, one mask number. Nothing moves, floats or intersects.

`"house": { "kulisse": "fassade", "ort": [0, 0, -4], "mass": [12, 6, 1.1], "look": "old brick house fronts with small shops" }`

| Field | Rule |
|---|---|
| `kulisse` | wall kits `fassade` `raumwand` `bordwand` `regalwand` `kueche` `schreibtisch` `bilderwand` `technik`; area kits `gehweg` `markt` `natur` `insel` `vordergrund`; overhead `decke` (ceiling) and `quer` (strung across: `waesche` `kabel` `wimpel` `lichterkette` `tuecher`); `eigen` = only your `teile` |
| `geschichten` | what the people who live there left: up to 12 groups of real models such as `werkbank` `obst` `cafe` `raeder` `leseecke` `esstisch`; a wrong name prints the list |
| `ort`, `blick` | wall kits: foot of the wall, middle; the front faces **+z** at `blick` 0 (toward a camera at +z), left wall `blick: 90`, right wall `-90`. Area kits: middle of the ground area; raised floor as `y` |
| `mass` | [width, height, depth] m; wall kits: depth = how far things stick out |
| `dichte`, `seed` | 0 to 1 (default 0.7, 0 = bare structure); same seed, same set |
| `look` | appearance in English; the visible parts are added to it automatically (max. 12 words) |
| `ohne`, `dazu` | part names, e.g. `["markise"]`, `["fahrrad"]`; a wrong name prints the list |
| `teile` | `[{"teil": "kiste", "regel": "stapel", "anzahl": 5}]`; rules `streu` (scatter) `reihe` (row, `abstand`) `stapel` (stack, `hoch`) `gruppe` (cluster) `wand` (wall kits, `hoehe` [from, to]); `z` [0 back, 1 front] |

**Own part**, also for a product or machine that has no `ding.*`: `"teil": {"name": "drum", "text": "oil drums", "formen": [["zylinder", 0, 0, 0, 0.6, 0.9, 0.6]]}` = shape, x, bottom y, z, width, height, depth, optionally rotation x y z in degrees; shapes `quader zylinder kegel kugel ring`. Without `regel` and `anzahl` it stands exactly once at `ort`, in the size and place you wrote. Your own parts give way only to the lens; if a whole kit of yours is missing in a shot, that is an error with the reason.

- Of a ready-made kit, whatever would block a path, another object, the camera or its view of people and tagged objects is left out and counted (finding `kulisse`). A wall opens only where somebody passes through it (finding `loch`).
- No `weg`, `an`, `auf`, `physik`, `groesse`; nothing can be `an` or `auf` a kulisse; thrown `physik` objects pass through it.
- Depth contrast: close the set (side walls, a back wall) and keep the `vordergrund` 1.5 m or more from the lens; reliefs read well up to about 10 m.

## Light

`"licht": "abend"`, or `{ "zeit": "abend", "richtung": 90 }`. It adds one short sentence to the global text, that is how the model gets the light; the storyboard shows it. The filling sets it from the hour in its line; write it only to deviate.

| Field | Rule |
|---|---|
| `zeit` | `morgen` `mittag` `nachmittag` `abend` (golden hour) `daemmerung` `nacht` `bedeckt` |
| `richtung` | where the sun stands, like `blick`: 0 = -z (behind the subject for a camera at +z, backlight), 90 = image left, -90 = image right |
| `hoehe` | 1 to 90 degrees; low = long shadows |
| `farbe`, `staerke`, `weich` | `"#rrggbb"`; 0.1 to 3; 0 hard to 1 no shadows |

Left and right in the sentence are seen from the camera of that shot; if the camera turns far, the side is left out. Do not repeat or contradict it in `stil`. Set it also when an effect changes the light later: the scene needs one to start from. Flashes, the glow of fire and lamps that go on are `effekte`.

## Dynamics

Stiff shots have five causes: bodies frozen while standing, everything starting and stopping at once, constant speed, nothing reacting, nothing between lens and subject. Each has a cheap cure. The first one is on by default.

| Goal | Write |
|---|---|
| nobody stands like a dummy | nothing, `leben` is 1: breathing, weight shift, small head turns, each person in their own rhythm; walkers plant their feet, lean, settle and stop properly; plants sway, cars pitch, birds bank; camera keys and paths flow through their points |
| shot begins or ends in mid-motion | `"durch": true` on the first or last point of a path or camera key |
| speed with character | `verlauf` on the point you move **to** |
| attention, a thought | `"schaut": [{ "t": 0, "ziel": "door" }, { "t": 1.4, "ziel": "her" }]`: head first, torso follows |
| hat, bag, cup move with the body | `"an": "her.kopf"`, `"her.handR"` |
| an impact is felt | `"stoesse": [{ "t": "bang", "ort": [0, 0, -4] }]` |
| weight, consequences | `"physik": {}` on crates, bottles, chairs |
| speed, depth, scale | near things passing the lens, `schwarm` in front and behind |
| contrast of tempo | `tempo` around the key moment, or a hold before a fast move |

Do not start everything together: offset people, camera and props by 0.2 to 0.5 s. Alternate slow and fast; constant fast reads as slow.

**`verlauf`** (path points and `schluessel`): `fliessend` (default: runs through without stopping, rounds corners a little outward) `gleich` `sanft` `anziehend` (speeds up) `bremsend` (glides to a stop) `ruckartig` (waits, snaps) `ausholen` (small step back first) `ueberschwingen` (8 % past the target, settles).

**`tempo`**: `[{ "von": "bang-0.1", "bis": "bang+0.4", "faktor": 0.25 }]`. `faktor` 0.05 to 10, 0.25 = four times slower. All times in the file stay action time and need no change; the film gets longer or shorter and texts, effects and light move along. A `NOTE` names the new length (at most 20 s). `rampe` = seconds of transition.

**`stoesse`**: `t` required; `ort` (source; without it only the camera shakes and people duck), `staerke` 1 (0.02 to 3), `reichweite` 15 m. The camera jolts and calms down, people flinch away, `physik` things fly off, pendulums swing. It has no look of its own: add an effect.

**`physik`**, `art: "koerper"` (default):

- `{}` rests until a moving object, another body or a shock hits it. In the air it falls.
- `start` (required if it is carried or has a `weg`; it keeps that speed), then `stoss` [x, y, z] m/s, or `ziel` (id or point) with `dauer`: the throw is computed to arrive then. `drall` [x, y, z] degrees/s.
- `prall` bounce 0 to 0.95, `reibung`, `masse` kg: rarely needed.
- Collides with the floor, resting shapes and moving objects (people and vehicles as one box). `env.*` walls count.

`art: "pendel"`: hangs from a point `laenge` m above `ort`; `winkel` start angle, `richtung` heading of the swing, `daempfung` 0 to 1. With `an` it is driven by its carrier: `{ "an": "man.handR", "ort": [0, -0.4, 0], "physik": { "art": "pendel", "laenge": 0.4 } }` is a swinging bag.

**`schwarm`**: `form` and `text` as usual, one object, one mask. `anzahl` (20; up to 300, people, animals, vehicles, furniture 60), `raum` [width, height, depth] in m, `streuung` size spread. One line: `"26 bersten hit tempo 3.4 nach .7 .6 .6"` = number, kind, start, speed, direction.

| `art` | Motion | For |
|---|---|---|
| `bersten` | invisible until `start`, then flies out at `tempo` m/s, falls, bounces, lies still; `richtung` narrows it | debris, splinters, splashes |
| `treiben` | endless stream through `raum` (from `ort` upward) along `richtung` (default down) | snow, embers, leaves (untested with the video models) |
| `gruppe` | stands around `ort` or follows `weg`, each with own delay and step | crowd, flock |
| `passanten` | walk through `raum` (at least 1.2 m wide), each at an own pace, `person.*`, up to 60 | street life |
| `verkehr` | drives along `linie` ([[x, y, z], …]) at `tempo`, keeps its distance, `vehicle.*`, up to 30 | traffic |
| `kreisen` | circles `ort` at `tempo` m/s | birds, insects, whirling paper |

```json
"crate": { "form": "ding.obstkiste", "ort": [0, 0, -3], "stapel": [3, 2], "text": "pine crate", "physik": {} },
"splinters": { "form": "prim.cube", "groesse": 0.06, "ort": [0, 0.6, -3], "schwarm": "26 bersten 1.2 tempo 3.4 nach .7 .6 .6", "text": "splintered pine wood" }
```

`stapel` `[3, 2]` = three on top of each other, two beside them (`crate1` … `crate5`), each with its own `physik`.

**Finding `starr`**: for 2 s or more nothing visible moves, or the camera moves while people stand like dummies. It gives camera and subject motion in % of frame width per second (standing with `leben` 0 about 0.3, with 1 0.5 to 1.2 in a medium shot, walking about 25) and names a fix with distances. Dolls count also while an effect runs, and in pieces: together 2 s or more and over half the shot. Intended stillness is fine.

**Who moves the body.** In a film natural motion replaces the body of every walking `person.*` with `fuehrung` `erzeugen` (one `bewegung` file per action); `weg`, `schaut` and `an` on body parts keep working, body verbs in `handlung` drive it. Whoever walks and has `gelenke` or a pose in the `weg` is `posen`: your poses are fixed points, natural motion does the rest. Whoever has them and only stands or sits is `exakt`, so is everybody with `"genau": "exakt"`. `pose` and `gang` alone do not count. **Must an outline or a contact arrive exactly as written, write `"fuehrung": "exakt"`:** nothing touches your angles, the figure keeps the simple gait for the whole action. For `exakt`:

- The angles arrive at the point as written, counted from standing upright (with `sit`, `lie`, `crouch`, `fall` from that posture). Step, breathing and `stoesse` do not move a joint you set; joints you leave out go on living. A point's angle replaces the one in the figure's `gelenke`.
- The head turns only with `schaut`; without it, it stays as set.
- Still stronger than your angles: a hand that grabs a thing (`pruefe` says when), and the floor, nothing sinks into it. Legs you leave out keep stepping.
- `glaetten` takes the jerks out of torso, head and arms; at your poses it fades to nothing.
- **`posen`: you set the key poses, natural motion fills in between.** Good for acting: wave, bend down, walk off. Best with bending, stepping, running; somebody who stands and only moves the arms gains little, so there you ask for it. Set only what matters, 0.5 to 1.5 s apart, and say the action in `handlung` with the same times. The body bends, shifts its weight and steps by itself; it passes your pose within a few centimetres, not to the degree. Exact contact with a thing: `exakt`.
  - A pose holds as in `exakt`: over `halten`, at the last point to the end of the scene. A point without `gelenke` where the figure stands counts too: there the arms hang, so they do not rise too early.
  - Standing: the whole body is held. Walking or turning: only the hands of arms you set, unless you set the legs too. 0.6 s before and after, that arm hangs again by itself. A pose of torso or head alone does nothing while walking.
  - Write it at the figure in the scene, not in one shot: a shot that leads or poses the figure differently gets its own motion in `alles`.
  - Hands are kept out of the head between your poses. Where that fails, `film bewegen` prints a `NOTE` with the second. Set a pose in between there. A `handlung` with face, hair, hat, phone or drinking switches this off.
  - In a fast run with dodging or stumbling it strays up to a metre from your path. If one of your poses ends up more than 30 cm off its place, the figure stays exactly as you set it and `film bewegen` says so. Then your poses alone carry the shot.
  - Not for people who start sitting or lying, or are `an` something. The grey preview shows the motion only after `film bewegen`, before that it looks like `exakt`.
- With `exakt` one set arm costs the natural gait. If your angles do not matter, leave the joints out or write `"fuehrung": "erzeugen"`: then the `gelenke` do not show.
- `"natuerlich": false` (film or shot) switches natural motion off for everybody. `pruefe` prints one line `bewegung` per walking figure: what applies and why.

Camera `fahrten` know paths, not flights: follow a thrown object with `schluessel` and `"ziel": "id"`.
