# Looks: the last step on the finished video

No model, under a second per second of film. What glass, film and grading do to light, and what generated video lacks: full range from black to white, glow and reflections from the lamps in the picture (someone steps in front of the lamp: gone), edges of the lens, grain. The videos of the shots stay untouched: changing a look never renders a video again.

## In the film file

```json
{ "name": "square", "look": "natuerlich",
  "einstellungen": [
    { "id": "wide" },
    { "id": "close", "look": { "unschaerfe": 0.8, "fokus": "woman" } },
    { "id": "memory", "look": "vergilbt" },
    { "id": "raw", "look": "ohne" } ] }
```

A shot's `look` is laid over the film's, field by field. `film` `schnitt` and `alles` apply it as the last step. No `look`: `natuerlich`. `"ohne"`: nothing happens.

## Two words

`linse` is the glass, `material` what it was shot on. Leave them out and the look chooses.

| `linse` | |
|---|---|
| `neutral` | modern, hardly noticeable |
| `klassisch` | old glass: more glow and reflections, soft corners. Memory, warmth, sun in the lens |
| `anamorph` | long blue streaks from lamps. Night, city, tension; needs lamps in the picture |
| `sauber` | no lens at all: product, graphics |

`material`: `digital` (almost no grain), `35mm`, `16mm` (rough, alive), `super8` (home movie, shaky frame). One of each per film; change only with time or viewpoint of the story.

## One video

`.venv-video/bin/python python/finish.py <video> --look <name> [--staerke 0.7] [--lauf <run folder>] [-o out.mp4]`
`--liste` lists the looks, `--bogen` puts all of them on one picture (look at it once, then decide). Result: `look-<name>-<video>.mp4` next to the video. All values below are also switches (`--korn 0.5`, `--fokus 0:man,2:woman`).

## Which look

One look per film. Deviate per shot only when the story does (memory, night, inner view). Choose by what the scene should feel like, not by its place.

| name | effect | for |
|---|---|---|
| `natuerlich` | barely visible: soft highlights, little grain | default, everything that should just look real |
| `goldene-stunde` | warm, soft, low sun | romance, homecoming, memory |
| `kuehler-morgen` | clear and cool | departure, office, winter, sobriety |
| `tuerkis-bernstein` | warm skin against cool shadows | tension, action |
| `hart-entsaettigt` | hard contrast, little colour | war, pressure, danger |
| `verblasst` | lifted blacks, matte | flashback, quiet indie |
| `vergilbt` | yellowed, soft, grainy | the distant past |
| `leuchtend` | saturated and fresh | advertising, summer, children |
| `pastell` | bright, gentle, glowing | lightness, dream |
| `blaue-nacht` | dark blue, lamps stay warm | night (also from a daylight shot, the sky stays bright) |
| `fahl-gruen` | sickly, muted green | unease, thriller |
| `neonnacht` | magenta and cyan, glowing lights | city at night; weak without lights in the picture |
| `schwarzweiss-weich` | gentle grey | portrait, silence |
| `schwarzweiss-hart` | deep black, coarse | crime, reportage |

`--look file.cube` takes any own 3D LUT. The shipped ones are in `looks/` (formulas in `python/looks.py`).

## Values

| field | range | meaning |
|---|---|---|
| `staerke` | 0..1.5 | the whole look (colour, lens, grain, glow, vignette) |
| `tonwert` | 0..1 | stretch a flat clip to the black and white of filmed footage (1); clips that have it stay |
| `korn` | 0..1.5 | film grain, multiplies that of the material |
| `halation`, `bloom` | 0..1.5 | reddish rim around lamps; glow, reflections and streaks |
| `rand` | 0..1 | darker corners |
| `kurve` | 0..1 | extra soft contrast curve |
| `haut` | 0..1 | how much skin keeps its natural colour (0.6) |
| `schaerfe` | 0..1.5 | sharpening, 0 = off. Filmed footage has no sharpened edges |
| `entflimmern` | 0..1 | evens out small brightness jitter; flashes stay (1) |
| `angleich` | 0..1 | takes a colour cast out of shots at the same place in the same light and evens a jump in brightness by half (0.8). It measures on grey surfaces only: a red umbrella stays red, brick, wood and a close face keep most of their colour, a shot with nothing grey in it all of it. It is a small correction: what really holds shots together is the same light and place in the scene. `0` for a shot that is meant to look different |
| `balken` | 2.39, 1.85 | widescreen bars, 0 = off. Frame heads and hands inside them |
| `unschaerfe` | 0..2 | depth of field from the engine's depth, 0 = off. 0.6 to 1 is enough |
| `fokus` | metres, object, list | what is sharp, only with `unschaerfe` above 0: `3.5`, `"woman"`, `[{"t":0,"auf":"man"},{"t":2,"auf":"woman"}]` (moves in 0.8 s). Default: the people |
| `dunst` | 0..1 | haze growing with distance; 0.2 to 0.4 for landscapes |
| `dunstfarbe` | "#rrggbb" | default: colour of the far distance |
| `bewegung` | 0..2 | extra motion blur along camera and object movement. Video models already blur: off unless motion stutters |
| `pruefung` | 0, 1 | 1: check that depth fits the picture, see below |

## Depth effects only when the video follows the engine

`unschaerfe`, `dunst`, `fokus` need the run folder (found automatically for a video inside it). Video models follow the depth loosely: `finish.py` measures this (`passung_tiefe`, 1 = exact) and weakens the effects below 0.45, to nothing at 0.15, with a note. Then leave them off, or set `pruefung: 0` and look at the result: halos around people and soft arms mean the depth is wrong. Transitions of kind `verschmelzen` get no depth effects.

## Order of work

Content right first (video, `gesicht`), look last. Grain and bars are laid on at the final size. Cost on an M4 Pro per second of video: 0.8 s at 1152x640, 1.5 to 2.5 s with depth of field.
