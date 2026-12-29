# Sound: half of what feels real

Plan it with the picture, build it as soon as the grey film stands, before any video. It costs seconds and no model. You cannot hear, so take every time from the scene and measure the result. Craft experience unless marked [M] = measured here.

Order: `film toene`, script, `film animatic`. After `film bewegen` or `alles` run the first two again: natural motion moves the steps. Then `film schnitt`. `toene`, `animatic` and `bewegen` exist only on the command line: `node src/cli.js film toene <file>`. If the film lies in another project (plugin), stay in that folder and write the full path of regie wherever this page says `src/`, `.venv/` or `"python"`: `node <regie>/src/cli.js film toene szenen/film-x.json`. The results land in `ausgabe/` there.

## 1. Decide before building

- **Which one sound does the film run toward?** The rip, the bang, the door. Everything before it makes room: thin the bed out 0.3 to 0.5 s ahead, or stop it. Quiet before loud works better than louder.
- **What runs under everything?** One bed over the whole film: air, wind, rain, a room, far voices. It crosses every cut without a change and glues the shots together. A new place gets a new bed, 0.3 to 0.5 s before its picture.
- **What do we hear that we do not see?** A tram, a dog, a neighbour's radio. One or two of these make the place larger than the frame.
- **What stays silent?** Not everything that moves needs a sound. Two or three clear ones at a time; the rest is bed.

| Layer | What | Level against the lead sound |
|---|---|---|
| lead | the one event | 0 dB |
| hard effects | hits, doors, catches, landings: exactly on the frame | -3 to -8 dB |
| foley | steps, cloth, hands: soft, never two alike | -10 to -16 dB |
| bed | air, wind, people | -15 to -25 dB |
| music | only if it says what the picture does not | under speech `absenken` |

## 2. Get the times: `film toene`

```bash
node src/cli.js film toene szenen/film-x.json      # writes ausgabe/<film>/toene.json
```

It reads the scene, not the video: seconds of the cut film, side and distance from the camera, one line per source. Trims, speed and shot order are included, so call it again after every change of the cut. In brackets: was already running when the shot began.

| `art` | When |
|---|---|
| `schritt` | a foot comes down |
| `stoss` | a thing hits the ground or something else, also when it is swapped for its broken pieces there; a person falls, lies down or lands; a shock from `stoesse`. `!` = hard |
| `vorbei` | something passes close to the lens |
| `griff`, `los` | a hand takes or lets go. A catch may stand there twice, as `stoss` and as `griff`: sound only one |
| `effekt` | an effect, start..end; when it is at full size stands in `toene.json` as `voll` |

**Not in the list, yours to add:** beds, engines and wheels, voices, crowds, doors and machines you coded yourself, a `schwarm` that bursts, knees on the ground, things the dresser filled in. A thing that slides, rubs or tears makes no `stoss` either. Take these times from your own scene (`momente`, `weg`), else from the grey film.

Do not read times off a strip of pictures: by eye they were up to 0.3 s off, hits in the list 0.01 s, steps mostly 0.02 s [M, one film]. One hit in eight was only a sharp turn, so look at each once. Three frames late is rarely noticed, six are. Never early.

## 3. Build it

A short script next to the film; `szenen/beispiele/ton-schirm.py` is a whole one.

```python
import json, sys
sys.path.insert(0, "python")                       # from the project folder: .venv/bin/python szenen/ton-x.py
import klang as k
toene = json.load(open("ausgabe/x/toene.json"))
s = k.Spur(toene["sekunden"])
s.bett(k.baue_grund(1, toene["sekunden"]), laut=0.35)                       # air
s.bett(k.baue_wind(1, toene["sekunden"], [(0, 0.1), (2.5, 1), (4, 0.2)]))   # a gust with its peak at 2.5 s
s.alle(k.finde(toene, "schritt"), lambda z: k.baue_schritt(z, "nass"))      # every step its own sound, side, distance
s.alle(k.finde(toene, "stoss", "crate"), lambda z: k.baue_stoss(z, "holz", 1.5))
s.klang(k.baue_tuch(s.z), 2.5, grad=5, meter=3, laut=3, name="rip")         # by hand: the lead sound
k.schreibe("ausgabe/x/ton/x.wav", s.fertig("hof"), s)
```

- `finde(toene, art, name)`: the name exactly as the list prints it (a `stapel` is `crate1`, `crate2` …), left out = all. Nothing found: it says so and names what there is.
- `z` is the random generator of the track (`s.z` by hand), so no two sounds are alike. `seed` is a whole number you choose, never `z`.
- `alle` takes `laut` too, and already makes hard and near events louder. One event alone: `e = k.finde(toene, "stoss", "jug")[0]`, then `s.klang(ton, e["t"], e["grad"], e["meter"], laut=2, name="jug")`. `grad`: right is positive; 0 m = everywhere.
- `laut` is a factor: 2 is 6 dB more, 0.5 is 6 dB less. At 1 the blocks fit the table above: hits about 8 dB over steps, both over a bed. The lead sound needs 2 to 3; a blast only 0.5, falling debris 0.5, both are built much louder.
- `s.bett(ton, zeit, laut, ein, aus)` takes a course too, straight lines between the points: `laut=[(2.8, 1), (3.2, 0.2), (3.6, 0.2), (5, 1)]` makes room 0.4 s before a hit at 3.4 s.

| Block | Choices |
|---|---|
| `baue_schritt(z, boden)` | `stein` `nass` `holz` `kies` `weich` (grass, carpet, snow) |
| `baue_stoss(z, stoff, groesse)` | `tuch` `holz` `metall` `stein` `weich`; 0.3 a cup, 1 a crate, 2 a wardrobe |
| `baue_tuch(z)` | one flap of cloth, tarp, jacket; several in a row, each softer |
| `baue_knall(seed)`, `baue_truemmer(seed)` | blast, falling debris |
| `baue_grund(seed, s)`, `baue_wind(seed, s, verlauf)`, `baue_gemurmel(seed, s, zahl)`, `baue_zimmer(seed, s, brummen)` | beds, `s` = seconds: outdoor air (`laut=0.35`), wind (1 strong, 0.1 a draught), far voices, a quiet room (hum 0 to 1) |
| `fertig(raum)` | `frei` `hof` `zimmer` `halle` |

- `klang` puts the moment a sound gets loud on the second you give. What comes and goes (a passing car, a whoosh) needs `schwillt=True`: then its loudest moment sits there. `alle` does that for `vorbei`. It only places the sound, the rise and fall you build: `import numpy as np`, `t = np.arange(6 * k.RATE) / k.RATE - 3`, then `s.z.standard_normal(len(t)) * 3 / np.hypot(3, 14 * t)` is a car at 14 m/s, 3 m away. A recording works the same way. First `ffmpeg -i line.mp3 -ar 48000 -c:a pcm_s16le line.wav`, then `from scipy.io import wavfile` and `ton = wavfile.read("line.wav")[1] / 32768`.
- **Anything missing** (engine, glass, water, machine) you write in ten lines from noise, a few damped tones and an envelope, like the blocks in `python/klang.py`. Real voices, animals and music cannot be built like that: ask the human for a file, or leave them out. Never take a file without knowing its licence.
- Repeats give it away: another seed, other level, other spacing each time. `alle` does that.
- One loud event has parts: the hit, the body right after, then what rattles, falls or echoes for 0.5 to 2 s.

## 4. Measure, since you cannot hear

`schreibe(…, s)` prints length, loudness and peak, then for every source how many and how far its middle one lies under the loudest sound of the film (`loudest` = its own loudest); compare with the table in 1. `gets lost` = the times at which it drowns in everything else. Inside a gust or under a blast that is right. Elsewhere lower the bed first, then raise the sound. All beds together are `bed`, sounds without a `name` are `manual` and not checked for drowning. If the last line says how much the loudest sound will lose, put the `lautheit` it names into the film.

Then hang it into the film and look at it in motion, still without any video:

```json
"oton": 0, "ton": [ { "datei": "../ausgabe/x/ton/x.wav", "art": "geraeusch" } ]
```

`film animatic` plays it over the grey film; after `alles`, `film schnitt` puts it under the finished one in seconds. `oton: 0` mutes what the video model made up. Loudness is set at the cut (`lautheit`), all fields: `editing.md`.

Tell the human that nobody has listened to it yet, and name the two or three moments they should check.
