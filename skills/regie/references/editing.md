# Several shots, and changing things afterwards

Planning the film: `storyboard.md`. Where and why to cut: `directing.md`, section 4.

## Film file

`szenen` = what happens, each on one clock. `einstellungen` = who looks when: every line shows the clock up to its time, so cuts always match. The example in SKILL.md is a whole film.

- **Line:** `"3.2 vorweg nurse halbnah 35mm | why"`. The first field is the end on the clock, a number, a moment or `ende`; `"2.6..4.1 …"` starts somewhere else, to go back a little or show a moment twice from two sides. Camera words: `camera.md`.
- **Object instead of a line** for everything else: `{ "bis": 4.5, "kamera": "heran nurse nah", "absicht": "She decides.", "tempo": 0.5 }`. `szene` names the scene where it changes, then the clock starts at 0. Fields of the scene (`objekte`, `handlung`, `licht`, `ohne` …) may be overridden for this shot; objects merge field by field, lists are replaced.
- Several places: `"szenen": { "street": { … }, "kitchen": { … } }`, each with its own `fuellung`. Scene names: a-z, 0-9, `-` and `_`, at most 48 characters. Cast that appears in more than one stands in `welt.objekte`.
- `kuerzen` (shot): `[0.2, 0.3]` takes seconds off the front and the end of a shot at the cut. The shot stays the same one, so a finished video is kept and nothing is computed. Changing the time in the line instead makes new shots of it and the next one. One exception: beside `verschmelzen` the computed middle no longer fits, `alles` makes it again.
- **Leave room to move a cut:** let a shot start 0.2 to 0.3 s before the last one ends and trim that off: `{ "von": 3.0, "bis": 6, "kuerzen": [0.2, 0], "kamera": "stand nurse nah" }` after a shot that ends at 3.2. Later both can slide without a new video. Only at cuts you are unsure of, the extra frames are computed too.
- `rhythmus` (film, scene or shot): `ruhig` `erzaehlend` `treibend` `werbung`. How much must move, how long a view may last, how lively the dresser is.
- `absicht`: what the viewer should learn or feel, shown to the human in the storyboard, never sent to a model. `sprache` (film): `en` (default) or `de` for that page.
- `uebergang` (shot, leads from the previous one): `{ "art": "blende", "dauer": 0.4 }`, `schnitt` (default), `schwarz`; `reissschwenk` (`grad`) and `verdeckung` (`hinter` a thing) hide the cut in the camera; `verschmelzen` lets the video model compute the middle: it needs 17 frames before the cut and 16 after, no shot with its own `video` on either side, and not the light profile. Otherwise `blende`.
- `muss` or `!` demands the thing in **every** shot of its scene, also in one that only shows the van: `pruefe` then reports an error. Only for who appears in all of them; for a shot without them `"ohne": ["nurse"]`.
- `look` (film or shot): colour, grain, lens at the end, `looks.md`.
- `natuerlich: false` (film or shot): simple built-in gait for everybody. One figure at a time: `"fuehrung": "exakt"` (`format.md`). Set in one shot only, the body there no longer matches the natural motion of the other shots.
- Shots without `szenen` work too: each a scene of its own with `sekunden`, `objekte`, `kamera` over a common `welt`; there `von`, `bis` trim at the cut. `video` puts in a finished clip.
- `groesse` is [768, 512] unless you say so, upright [512, 768]. Film name (48 characters) and shot id (32): a-z, 0-9 and `-`, together at most 63.

Every shot has an identity made of its content, not its number: only what changed is computed again, and after a line is added, moved or dropped the others keep their videos as long as they show the same seconds (a moved line needs `from..to`); `von`, `bis` of plain shots, `kuerzen`, sound, text and `uebergang` never cost a model, except `verschmelzen` (its middle) and `reissschwenk` and `verdeckung` (both shots, their cameras change).

## Speed, sound, text (all at the cut, no video is computed again)

```json
"ton": [ { "datei": "musik.mp3", "aus": 2 } ],
"schrift": [ { "bild": "logo.png", "lage": "oben-rechts", "groesse": 0.1 } ],
"endkarte": { "sekunden": 3, "farbe": "#101820", "schrift": [ { "text": "Bakery Sommer\nfrom 7 am" } ] },
"einstellungen": [ { "id": "close", "geschwindigkeit": 0.5,
  "ton": [ { "datei": "line.wav", "art": "sprache", "von": 0.4 } ],
  "schrift": [ { "text": "Fresh from the oven.", "art": "untertitel", "von": 0.4, "bis": 2.5 } ] } ]
```

- `geschwindigkeit` (shot): 0.25 to 4, or a ramp `[{"t": 0, "faktor": 1}, {"t": 1.5, "faktor": 0.3}]` with `t` in seconds of the shot like `von`/`bis`. Slowing down invents in-between frames with ffmpeg (fast or crossing motion can smear; check it). The clip's own sound follows a constant factor and is muted in a ramp. Not the scene field `tempo`, which changes time in the engine and computes the shot again.
- `ton` (film or shot): a path, `{datei, …}` or a list. `art`: `musik` (film default), `sprache`, `geraeusch` (shot default). `von`, `bis`: seconds from the start of the film or of the shot; in a shot, `von` below 0 or `bis` past its end carries the sound over the cut. Speech without `bis` plays to its end, everything else stops with the film or shot. `ab` (start inside the file), `laut` (0 to 4), `ein`, `aus` (fade seconds; music fades out over 1 s), `schleife` (repeat), `absenken` (level left under `sprache`: 0.3 for music, 1 = off for the rest).
- `oton` (film or shot, 0 to 4): level of the sound inside the video clips. `lautheit` (film): target in LUFS, default -16, `false` = leave as is. A quiet film with one loud moment wants -20 to -23, else the limiter flattens that moment; the sound script says so. The end of the film is always faded.
- `schrift` (film or shot): `text` (`\n` breaks lines) or `bild` (PNG logo). `art`: `titel` (default) or `untertitel` (bottom, box). `lage`: `mitte`, `oben`, `unten`, `links`, `rechts`, `oben-links`, … or `[x, y]` from 0 to 1. `groesse`: share of the picture height (letter size, for `bild` its height). `farbe`, `grund` (`schatten`, `kasten`, `ohne`; the first two stay readable on light and dark), `fett`, `schriftdatei` (ttf, otf; else a system font). `von`, `bis`, `ein`, `aus` in seconds, in a shot counted from its start in the film. Film text ends before the end card.
- `endkarte`: card after the last shot with `sekunden`, `farbe`, optional `bild` (fills the frame), `schrift`, `uebergang` (default `blende`).
- Text is drawn exactly; never ask the video model for lettering.
- Paths are relative to the film file (else the project folder).

## The whole chain: `alles`

`node src/cli.js film alles <film.json> [--entwurf] [--gesicht]`, or tool `film` with `was: "alles"`, then `was: "stand"`. Also `pause`, `weiter`, `stopp`: finished steps stay.

1. All shots are built and checked first; with any error nothing is computed.
2. People who walk or are `posen` get natural motion, once per action. Then the engine renders depth, outlines and motion.
3. One pass per shot: a video model (LTX) paints everything at once, from noise, held by depth and outlines, told by your texts. `entwurf` stops after its small first part. The film so far, missing shots in grey: `film-stand.mp4`.
4. Automatic check against the engine: invented things, wrong limbs, wrong speed. It only reports. `"neuwurf": true` in the film gives a failed shot one second try with another seed, the better one stays.
5. Look and lens, transitions, sound, cut: `ausgabe/<film>/film.mp4`.

Call it again to resume. What you changed by hand (`aendern`, a single shot with its own `seed`) stays in the cut until the scene itself changes, the output names it. `REGIE_LEISE=1` in the environment waits between two jobs until the fan has calmed down. `gesicht` sharpens faces afterwards, `gross` upscales (rarely worth it).

**Up to 97 frames (4 s at 24 fps) a shot is one piece,** a calm one (`ruhig` in the COST line) up to 193. Longer ones are computed in overlapping pieces, and the draft no longer shows exactly what the full pass does.

**Afterwards is your work,** and it costs no model: the sound list and script once more with the final steps (`sound.md`; effects have no sound of their own), look and grain (`looks.md`), speed, cut, lettering.

**Two versions of LTX** can do this pass, with the same texts, switches, later edits and time: LTX-2.5 (the default, `"profil": "ltx25"` in the film or `--profil ltx25` for one run) and the older LTX-2.3 (`ltx23`, its own download: `node src/cli.js bereit video-ltx23`). Side by side on one film (one seed) both follow depth, outlines and motion equally; 2.5 paints clothes, fabrics and things closer to their text (80 % of the checked features against 58 %), 2.3 makes the better faces (7 of 9 verdicts). Neither paints spray, laughter or billowing awnings that only a text asks for. The shot videos of both stay side by side, so changing back computes nothing; `film.mp4` and the middle of a `verschmelzen` belong to the version computed last.

**After an update of the engine** every shot counts as changed, and `alles` paints the whole film anew. To keep a finished shot, name its file: `"video": "../ausgabe/…mp4"`, the path starts at the film file. Which one stands in `ausgabe/<film>/schnittliste.json`, written by the last cut: `datei` under the `id` of the shot. Read it before you insert or move a line. Copy the `bewegung` of each figure from the `szene.json` beside that video too, otherwise the sound list counts other steps than the video shows.

**Slots** for other or several models in a row, `"profil"` in the film (not in a shot) or `film alles <film.json> --profil …`. They start from a coloured 3D film, which is then rendered too, and look more like 3D:

- `leicht`: only the small Wan model, without LTX (whose licence forbids products that compete with Lightricks). Not with it: `entwurf`, `gesicht`, `gross`, `verschmelzen`, `aendern` (change the shot and compute it again).
- `schnell`: LTX-2.3 small, then Wan for the surfaces.
- `voll`: the same plus a separate stage for effects with `"stufe": "effekte"`. A trial.

**Reference pictures** (`tags[].bilder`) are a slot too: they are stored and checked, but no stage reads them yet. Put what they show into shape, colour and `text`.

## Tool `film`

Saves `szenen/film-<name>.json` (`film` whole, or `aenderung` as merge patch; shots are a list and are replaced whole).

| `was` | Does | Command line |
|---|---|---|
| `pruefe` | findings on one page, most important first, `EFFORT`, `COST` | `node src/cli.js film pruefe <file>` |
| | measured views for a shot or a stretch of time, as finished lines | `… film blickwinkel <file> <id or from..to> [subject]` |
| `brett` | storyboard in seconds: `brett.html` for the human, `brett.png` for you | `… film brett <file>` |
| `notizen` | their pasted feedback, sorted by shot | `… film notizen <file>` |
| | the cut film in grey, moving, no video model | `… film animatic <file>` |
| | natural motion only (GPU, about 1 min per figure), before any video: true step times | `… film bewegen <file>` |
| | when what makes a sound, with side and distance, for `sound.md` | `… film toene <file>` |
| `kamera` | moves of one `einstellung` as keys | |
| `rendere` | engine films of changed shots | `… film rendere <file>` |
| `entwurf`, `video` | one `einstellung` first, jumps the queue | `.venv-video/bin/python python/video.py <run folder>` |
| `alles`, `stand` | the whole chain in the background, its progress | `… film alles <file>` |
| `schnitt` | `film.mp4` from the newest video of each shot | `… film schnitt <file>` |

## Tool `aendern`: change a finished video

Outside the changed region every pixel stays the same. Runs in the background; poll the returned run with `lauf`. Works on the newest finished video of the run, on a draft only while there is nothing finished; what is made from a draft stays a draft, and `schnitt` says so. `video` names another one. A result you like stays in place, each step writes its own file.

| Wish | Call | `python/nachher.py …` |
|---|---|---|
| different look, path or effect | edit with `pruefe` `aenderung`, `rendere vorschau`, then `{"was": "aendern", "lauf": old run, "neu": new run}` | `aendern <old> <new>` |
| same object, another try | `{"was": "objekt", "lauf": …, "objekte": ["man"], "seed": 5}` | `objekt <run> man --seed 5` |
| a stretch of time, another try | `{"was": "zeit", "lauf": …, "von": 1.5, "bis": 2.5, "seed": 5}` | `zeit <run> 1.5 2.5 --seed 5` |
| faces too soft | `{"was": "gesicht", "lauf": …}`, all persons or `objekte` | `gesicht <run> [object …]` |
| very large output (not needed for a good picture) | `{"was": "gross", "lauf": …}`, whole picture or only `objekte` | `gross <run> [--nur object …]` |
| only old runs, whose light the engine computed: put it on again | `{"was": "licht", "lauf": …}`, seconds, no video model | `licht <run>` |
| order, trim, speed, fades, sound, text, end card | `film` `schnitt`, seconds, no video model | |

- `aendern` finds the difference itself. A change of camera, `stil`, `ort`, `details` of the scene, base light, `ablauf`, length or size touches the whole picture: it refuses, render that shot again.
- Light from effects is painted, not computed: a changed `licht` effect costs the video model like any other effect. An effect that no stage has painted yet changes nothing in the video.
- Order: get the content right, let `alles` finish the video, then `gesicht`. On a draft it is lost as soon as the finished video arrives.
