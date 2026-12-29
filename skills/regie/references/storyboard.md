# From one sentence to a film

Thinking is cheap, the storyboard takes seconds, every video takes minutes. So settle content before computing. For a single shot steps 1, 4, 5 and 8 are enough.

## 1. Understand

Take from the sentence: who or what, what it wants or is for, what stands in the way, what is different at the end. Name the feeling at the end in one word, and where the film will be seen (portrait for phones, length).

Ask only what would change the film and cannot be guessed, at most three questions in one message: purpose, length, things that must look real (product, person, place: ask for pictures). State everything else as an assumption in one line and go on. If the human wants no questions or is away, decide yourself.

## 2. The spine

- Story: "Someone wants …, but …, therefore …"
- Product, place, mood: "First you notice …, then you discover …"

Choose the one picture people should remember. Plan it first; the rest leads there or lets it fade.

## 3. Action first, then the shot list

Write the action once as a course of events with times (`szenen`: one or two places, 5 to 12 s each). Then decide who looks when. Every camera line carries its reason behind `|`, so this table can go straight into `einstellungen`.

| id | the viewer learns or feels | size, side | what moves | seconds | joins the previous by |
|---|---|---|---|---|---|

One idea per shot. 30 s need 8 to 16 shots, action more than narration; while the camera rides along, fewer. Then test it:

- Read only the second column aloud: is that the story?
- Read only sizes, then only seconds: do they vary, and shorten toward the peak? Is there a close one where the story turns, and one of somebody who answers?
- What is heard in each line, and which one sound does it all run toward? If a shot has none, ask what it is for.
- Take one shot out. Nothing missing? Leave it out.
- Does the first shot raise a question, and does the last leave a picture instead of an explanation?

Choices inside a shot and at the cut: `directing.md`.

## 4. Build

- **Place before camera.** Who and what stands where, in meters, once per scene. It holds in every shot, otherwise gazes and directions do not match.
- Write the people, their `weg`, `handlung` and what they touch. One `fuellung` line builds the rest (`dressing.md`). The thing people should remember you build yourself (`code.md`).
- Text names only what has a shape.
- Behind `|` stands the second column in one sentence. The human reads it in the storyboard, the video model never does. `sprache`: `en` (default) or `de` for the storyboard page.
- Bodies doing something: `actions.md`. Where there is room: `places.md`. File format: `editing.md`. Moves: `camera.md`.

## 5. Check

`film` `pruefe` until 0 errors. Answer each warning: fix it, or say in half a sentence why it is intended. Then `film` `brett`, look at the overview image once and go through "Does the shot hold?" in `directing.md`. Improve the weakest shot before anyone sees it.

## 6. Show

Give the human `brett.html` with three lines: the idea, length and computing time, the one decision that is open. Say that the figures are placeholders: judge order, framing and timing, not looks. Is timing the question, `film animatic` (command line) shows the cut film in grey and in motion. No JSON, no lists of findings. They mark shots as good or to change, note moments, and paste a text block back.

## 7. Translate the answer

People describe an effect, not its cause. Change the first lever, show again, then the next.

| They say | Often means | Try first |
|---|---|---|
| boring, slow | nothing changes, or too late | start later, bring the change forward, cut a shot; only then more motion |
| too hectic | no rest | one longer shot, a locked camera, fewer moves |
| stiff, like a game | nothing lives, all in step | section 6 in `directing.md` |
| I don't get it | place or cause is missing | a wide shot, or look and object before the reaction |
| more epic | too little comparison | small known thing against the big one, lower, a longer wait before the peak |
| more emotional | too far away, too short | closer to the face, hold the reaction, fewer moves |
| looks fake, cheap | light and surface | worn material in `text`, side light, near layer, fewer empty walls, quieter `look` |
| more like an advert | too much in the picture | one hero, empty ground, moving light, shorter cuts |

Touch only shots marked for change. Unchanged shots keep their finished video.

## 8. One hard shot first

Compute the riskiest shot alone (`film` `video` with `einstellung`): most motion, closest face, most contact. What fails there fails everywhere. Judge it moving and in full size, never a still. Scene right but the result unlucky: another `seed`. Wrong twice in the same way: change the scene (simpler action, other angle, a missing shape), not the seed.

## 9. The film

`film` `alles`; it continues where it stopped, unchanged shots are kept. With `"entwurf": true` it computes only the small first part of each shot: watch that when you are unsure of the story. Then, only if faces are soft, `gesicht`. Last and in seconds, without a model: order, trim (`kuerzen`), `geschwindigkeit`, the sound script again (`sound.md`), `schrift`, one `look` for the whole film (`looks.md`).

## 10. Watch it as a stranger

Once without sound: is it understood? Look at the cuts, the faces and the last second. Tell the human what works, what does not, and what you would change next. Never call it finished without having looked at the finished video.
