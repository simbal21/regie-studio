# Examples

## Read this one first

`film-schirm.js`, a film of three shots as a program: a gust tears a red umbrella from a woman's hand, it rolls through the market, she almost has it, an old man catches it by the handle and gives it back. What to take from it: five sentences before the scene; one cause that travels through the lane and reaches each thing at its own second; an own thing (`dinge/regenschirm.js`) that carries the story; a camera that stands where the umbrella wants to go; everybody who stands has a reason; one thing as four objects (in her hand, on its own, in his hand, back in hers), the engine lets him bend down and both arms reach. The ending has to be clear to somebody who does not know the story: she gets the umbrella back and one sees it. Watched as a grey film, every second. Rendered once as a whole film. **What it lacks:** a close shot. It never shows her face when the umbrella goes, and `pruefe` says so (`nur-weit`). Do that better. Its sound: `ton-schirm.py`.

## Whole films, short form

One line of place, one or two people or vehicles, action, camera lines; the dresser builds the rest. Under 500 tokens each, `film pruefe` without errors or warnings, every sheet looked at. Not yet rendered with the video models. Same method, four worlds:

| File | What to take from it |
|---|---|
| `film-kueche.json` | A room. Two people cross at one moment, `fast`; a thing in the hand makes the near miss matter |
| `film-autobahn.json` | Vehicles. Speed comes from what passes: a low camera behind, guard rails, traffic; ahead, behind and beside the car in one ride |
| `film-wald.json` | Nature. One runner; the gaze back tells of somebody never shown |
| `film-raumstation.json` | An invented place. A bang (`stoesse`), freeze, then run: cause, reaction, action |

## Your own things as code

`dinge/kran.js` (joints, a swinging load), `dinge/marktstand.js` (cloth, variants, a gust with its own second), `dinge/regenschirm.js` (held, then rolling and hopping, then caught), `dinge/lastenrad.js` (wheels, a rider who steers and pedals) and `markt.js`, a scene as a program that uses them. How: `skills/regie/references/code.md`. Looked at in the engine film; only the umbrella also in a finished video.

## The world as a program

`../waldfahrt/film-waldfahrt.js` (things in `../waldfahrt/dinge/`): a ride through a forest where every tree, rock and wheel track is computed by code instead of the dresser. Long, and only for the case that a place has to be exactly yours. Read `film-schirm.js` first.

## One principle each

**Do not copy them.** Subject, place, numbers and colours are arbitrary. Find the principle that solves your problem, say it in your own words, then build a different scene. If your result resembles the example, you copied the wrong part. Read one or two files, never all.

Checked with `pruefe` (0 errors, remaining warnings are intended) and by eye on the grey overview. Not yet rendered with a video model.

`stille`, `licht`, `reihenfolge` and `film-blick` let one `fuellung` line build the room. The others are partly older and written in the long form: take the principle, not the way of writing. The bare ones are bare to show one thing only: `kahl` says so, a real shot must not stay like that.

| File | Principle | Why it works | Same principle elsewhere |
|---|---|---|---|
| `stille.json` | In stillness one small thing moves | With everything else at rest, a raised head is an event. The full kitchen does not disturb it: everything in it rests, and the empty chair tells who is missing | a goalkeeper before the whistle, a phone that lights up, a house with one curtain moving |
| `tempo.json` | Speed is what passes by | The eye measures speed against near things; without them even a sprint stands still | a train past pylons, a diver past fish, a hand past shelves |
| `wucht.json` | Force shows in what it does to others | The crate falls from outside the frame; flinch, jolt, cone and dust come after it and tell how heavy it was | a slammed door and the pictures on the wall, a bass note and the water in a glass |
| `massstab.json` | Size is a comparison | The viewer knows how tall a child is and measures the tree with it | a diver and a whale, a cup beside a machine, one lit window in a tower |
| `reihenfolge.json` | The order of information makes the meaning | First only the face, then the reason: the pull-back answers a question the viewer already has | a smiling speaker, then the empty hall; a clean desk, then the flooded room |
| `kontrast.json` | The eye goes to what differs | One still, coloured figure in a grey stream needs no other hint. Five small crowds of different age, pace and direction, none of them wears her colour | one dark window, one person facing the other way, one red apple |
| `licht.json` | If the thing must not move, move the light | Sliding light and shadow show form and keep the picture alive | headlights across a face, clouds over a valley, a torch over a relief |
| `moment.json` | Slow motion belongs to the deciding half second | It means something only between normal speed before and after | the drop before it hits, the hand letting go, the foot on the line |
| `film-blick.json` | The cut makes the meaning: look, object, reaction | The face hardly changes; the viewer connects it with what lies between | swap the suitcase for a dog, a child or a police car and the same face tells another film |
| `film-takt.json` | Shorten toward the peak, then one long rest | 4, 1.6, 1.1, 0.7, 0.9, 5 s: falling lengths tighten, the long one releases | cooking before the plate is served, a rocket launch, a signature |
| `kulisse-strasse.json` | A full street from six `kulisse` lines: facades on three sides, stall, sidewalk, foreground | 4 s | any exterior that must not look empty |
| `kulisse-werkstatt.json` | A closed, crammed room: kits on three walls, an own part in the foreground | 4 s | any interior |

Techniques to look up inside: reaction later than the cause (`wucht`), gaze with times (`stille`, `film-blick`), hand-made gestures and a throw (`moment`, `film-takt`), crowds passing (`kontrast`), light fixed to a swinging lamp (`licht`), short shots rendered longer and trimmed (`film-takt`).
