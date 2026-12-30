# What the engine does

You talk to Claude, Claude writes a short scene file, and regie turns it into a film. This page is for people who want to know what happens in between. The words in brackets are the German field and command names, see the [glossary](GLOSSARY.md).

## How far each part has been tried

| Part | Tried on |
|---|---|
| Place, camera, checks, storyboard, grey film, sound list, cut | works without a video model, covered by tests |
| Natural motion, painting, acceptance check | real films on one Mac (M4 Pro, 48 GB) |
| Changing a finished video | with LTX-2.5 only stand-in models so far, see [Honest status](../README.md#honest-status) |
| Reference pictures | stored and checked, but no model reads them yet |

## Before anything is painted

**The place (`fuellung`).** One line such as "lived-in family kitchen at breakfast, morning light" becomes walls, furniture, props, people and light. regie builds around the paths of your characters and keeps those paths free. Whatever Claude places itself wins over the filling. Code: [`src/szene/fuellung.js`](../src/szene/fuellung.js).

**The camera.** Claude writes a line like `4.5 vorweg nurse halbnah>nah 50mm hand 0.3`: until second 4.5, ahead of the nurse, from medium to close, 50 mm, slightly handheld. regie calculates the camera path from it. Tripod, dolly, crane, steadicam, handheld and drone each move differently, and handheld was matched to the median of 25 real handheld cameras. Code: [`src/szene/fahrten.js`](../src/szene/fahrten.js), [`src/szene/kamerakoerper.js`](../src/szene/kamerakoerper.js).

**Things that do not exist yet.** If no included model fits, Claude writes its own as Three.js code, with joints, cloth or wheels, and looks at it from all sides before using it. Examples: [`szenen/beispiele/dinge/`](../szenen/beispiele/dinge/).

**Motion.** Walking people get natural motion from Kimodo, a motion model that runs on your Mac. Falling and thrown things follow simple physics.

**The checks (`pruefe`).** More than 30 kinds of findings: the camera is stuck in a wall, a face is hidden, a foot slides, two things overlap, a shot is too stiff. Each one names the object and usually a fix. You also get an estimate of the painting time. All findings: [`findings.md`](../skills/regie/references/findings.md).

**The storyboard (`brett`).** A page in your browser with every shot in grey. You mark what should change and paste your notes back to Claude.

## Painting

**One pass, held by the scene.** The video model gets depth and outlines from the engine, so place, timing and camera come from the scene.

**Every text has its place.** The engine knows which pixels belong to which object in every frame. regie uses that to steer each description to its own object and its own seconds. It is a strong pull, not a guarantee. Code: [`python/regionen.py`](../python/regionen.py).

## After painting

**Acceptance check (`abnahme`).** Small models compare the finished video with the scene: wrong or missing limbs, people nobody planned, jumps, drifting colours. It is strict. In the red umbrella film, two of three shots failed it.

**Changing one thing (`aendern`).** regie compares the old and the new scene, cuts out a window that follows the changed part, repaints it and puts it back. It can also retry one object, a stretch of time or the faces. A change of camera or basic light touches the whole picture, so that shot is painted again.

**Sound.** The scene knows when each foot lands and each thing hits, how far away and on which side. Claude builds steps, hits, cloth, wind and rooms from code at those times. There are no voices and no music unless you add a file.

**Look and cut.** 14 colour looks, film grain, lens effects, depth of field, lettering, transitions. This takes seconds and paints nothing again. The exceptions are a few transitions that change the camera or let the video model invent the middle.

## What it does not do

- It does not run on Windows or Linux as a whole. The painting needs an Apple chip.
- It does not promise good hands and faces, or the same person over many cuts.
- There is no window to click through. You talk to Claude.
