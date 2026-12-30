# regie

**One message in. A finished film out. Rendered on your Mac.**

Claude builds the scene, the camera and the motion, shows you a storyboard, and finishes the film with sound, colour and cut. A video model on your own Mac paints the picture.

[![Trailer: from the first chat message to the finished film](media/trailer.webp)](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/regie-trailer.mp4)

*From "get me the plugin" to a finished film, in 65 seconds. The chat is rebuilt and shortened, setup and painting take much longer in reality. The footage is AI-generated. [Download it with sound](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/regie-trailer.mp4).*

> [!IMPORTANT]
> ## The videos stutter only here. The real films run smoothly.
> GitHub does not play video files from a repository on this page. What you see are small moving previews, without sound, with fewer colours and details. **For the real picture, download the films:** [trailer](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/regie-trailer.mp4) · [launch film](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/launch-film.mp4) · [cliff flight, original](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/cliff-flight-original.mp4) · [cliff flight, edited](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/cliff-flight.mp4)

## What it is

- A plugin for [Claude Code](https://code.claude.com/docs). You say what you want to see, in plain words.
- Claude builds the place, the people, the motion and the camera as a simple grey 3D scene.
- You get a storyboard and a grey film first. That takes seconds to minutes and needs no video model.
- When you say yes, a video model on your Mac paints the picture from depth, outlines and your texts.
- Then come sound made from code, colour, lettering and the cut. There is no editor to click through.

<img src="media/before-after.webp" width="560" alt="Left: the grey 3D scene. Right: the same frames painted by a local video model">

*Left: what Claude builds. Right: what the local model paints from it, AI-generated.*

"Regie" is German for directing a film.

## Claude directs, the engine does the heavy lifting

Claude has become good at 3D space, timing and code. regie is built to use that. Claude makes the decisions, as roughly or as finely as a shot needs, and the engine works out the rest.

![Left: a woman on an empty grey floor. Right: the same woman in a full old town lane](media/one-line.jpg)

*Left: one person and a path. Right: the same scene file plus one line. regie built the lane around her. This is the grey engine view, nothing is painted yet.*

**Claude keeps the fine control.** It can place a single object, set a pose at an exact second, or key the camera by hand. What Claude sets itself wins over what the engine fills in. If something does not exist yet, Claude writes it as Three.js code, with moving parts.

**The engine takes the work off its hands.**

| Claude decides | The engine does |
|---|---|
| "a narrow old town lane after rain, evening" | builds houses, props, passers-by and light around the action, for 22 kinds of places |
| "walk ahead of her, then go in close" | calculates distance, height, aim and speed, for 17 camera moves |
| "red coat, worn yellow plaster" | steers each text to its own object and its own seconds |
| is the shot ready? | looks for hidden people, cut-off heads, sliding feet and missed grips, and estimates the painting time |
| what should be heard? | lists every step and hit with its second, distance and side, so Claude can build the sound |
| did the painting work? | compares the video with the scene: wrong limbs, invented people, jumps |
| "only change her coat" | repaints what is different (early, see [Honest status](#honest-status)). Look, sound and cut change without painting |

**That saves your Claude plan.** Claude writes short scene files instead of every wall and every camera position. The 35-second cliff film took under 1% of my weekly Claude Max usage.

**Everything except Claude runs on your Mac:** the 3D engine, the motion, the video model, the checks, the sound and the cut. There is no price per clip.

How each part works, and how far it has been tried: [docs/ENGINE.md](docs/ENGINE.md).

## Outcomes

Two finished films. All pictures are AI-generated. **The previews stutter, the films do not.**

**Both are first tries.** One brief for each film, and I asked for no corrections. Claude checked its own work on the way and repainted what failed. If you give Claude more time, you can get better results. I left them like this on purpose: I want to show something realistic, closer to the low end of what you can expect.

### Launch film: "Do anything"

<a href="https://github.com/simbal21/regie-studio/releases/download/v1.0.0/launch-film.mp4"><img src="media/launch-film.webp" width="480" alt="Launch film: one ball travels through many worlds"></a>

*62 seconds, one ball, many worlds. Claude painted it larger than the default and wrote extra scripts for it that are not in 1.0.0. [Download it with sound](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/launch-film.mp4).*

### Cliff flight: the original, and the same film after one message

<a href="https://github.com/simbal21/regie-studio/releases/download/v1.0.0/cliff-flight.mp4"><img src="media/cliff-original-and-edit.webp" width="560" alt="Left: the original with the car. Right: the edited film that starts with a horse"></a>

*35 seconds, both versions running in sync. My message was, in short: change only the opening, first a horse, then it turns into the car. With sound: [original](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/cliff-flight-original.mp4) and [edited](https://github.com/simbal21/regie-studio/releases/download/v1.0.0/cliff-flight.mp4).*

The same second in both films. Only the first 6.4 seconds were painted again:

<img src="media/same-second.jpg" width="520" alt="The same second in both films: at 0:02 and 0:04.5 the car is a horse, at 0:12 both pictures are the same">

### What excites me most

It hits exactly what I had in mind, and nothing else. I did not even need to review a storyboard for that.

With video models you often think you described it clearly, and then the model understood something different. Here I prompt the same way as always and get exactly what I was thinking of.

## What is different

**The whole chain in one place.** Turning a 3D scene into AI video is not new. What I had not seen before is every step in one plugin, from the first sentence to sound and cut, with the painting done on your own Mac and no price per clip.

**You direct instead of gambling.** With a prompt alone, every attempt is a new roll of the dice. Here position, timing and camera are fixed in the 3D scene before anything is painted. You see the film before you pay for it in compute time.

**You can change one thing.** In the cliff film one request turned the car at the start into a horse. Only those seconds were painted again, the rest of the film stayed, see [Outcomes](#outcomes). Claude wrote a script of its own for this edit, because the horse turns into the car inside a splash of water. That script is not in 1.0.0. The built-in tool for later changes (`aendern`) repaints one object, a stretch of time or faces.

**It runs on your machine.** The 3D engine, the motion model and the video model run on your Mac. Only Claude itself runs in the cloud: it reads your words, the scene files and the preview images it looks at. Painting the 35-second cliff film took about an hour on my MacBook Pro. Claude needed under 1% of my weekly Claude Max usage for it.

More pairs, all AI-generated on the right:

![Cliff with waterfall](media/cliff.jpg)
![Car jumping off the cliff](media/jump.jpg)

## Install

You need a Mac with an Apple chip, [Homebrew](https://brew.sh), Claude Code and about 55 GB of free disk space. The models do not run on Windows or Linux.

**1. Programs**

```bash
brew install node ffmpeg uv
```

**2. Plugin**

```bash
claude plugin marketplace add simbal21/regie-studio
```

```bash
claude plugin install regie@regie
```

Claude Code copies the plugin into `~/.claude/plugins/cache/` and installs its three npm packages there by itself, from the lockfile. Node has to be installed before this step. If `claude plugin list` says that packages are missing, run `npm install` in the folder that `claude plugin list --json` shows as `installPath`.

**3. The rest.** Restart Claude Code and ask: **"What is still missing for regie?"** Claude names the next commands in order, with the folder they run in. Nothing large is downloaded on its own. Please read the model licenses in [THIRD_PARTY.md](THIRD_PARTY.md) first.

| Command | What for | Disk |
|---|---|---|
| `werkzeuge/umgebungen.sh engine` | browser for the 3D stage. Enough for scenes, grey film and storyboard | about 0.5 GB |
| `werkzeuge/modelle-laden.sh` | everything for a film: LTX-2.5 paints, Kimodo moves the people. Needs a login first, see [LTX](#ltx) | about 47 GB |
| `werkzeuge/modelle-laden.sh video-ltx23` | optional: the older LTX-2.3, no login | about 39 GB |
| `werkzeuge/modelle-laden.sh video-wan` | optional: Wan, for the [slots](#other-models). `schnell` and `voll` also need `video-ltx23` | about 17 GB |

If a download breaks off, run the same command again. `TROCKEN=1` in front only shows what would run.

**Updates keep the models.** They live in the plugin's data folder (`~/.claude/plugins/data/`). Removing the plugin deletes them too, unless you use `claude plugin uninstall --keep-data regie@regie`.

### Install from a folder instead

If you cloned the repository, or want to change the code:

```bash
git clone https://github.com/simbal21/regie-studio && cd regie-studio && npm install
```

```bash
claude plugin marketplace add "$PWD" && claude plugin install regie@regie
```

Claude Code then uses exactly this folder, and here `npm install` is your job, also after every update.

## Your first film

Tell Claude, for example:

> Make me a short video with regie: morning at the market, a gust tears a red umbrella out of a woman's hand, and she runs after it.

1. Claude writes the scene and checks it in numbers until no error is left.
2. It watches the grey film and rebuilds what looks dead or unclear.
3. You get a **storyboard** as a page in your browser and say what should change.
4. Only after your yes is anything painted. You can stop at any time, finished parts stay.
5. Afterwards you can change single things, a stretch of time or faces without painting everything again. Look, sound, lettering and cut need no model run.

This very film is included, fully written: `szenen/beispiele/film-schirm.js`. More examples and what each one teaches: [szenen/beispiele/README.md](szenen/beispiele/README.md).

## How it works

1. **Scene.** Claude writes short JSON, and Three.js code for the things that matter. One line such as "narrow old town lane after rain, evening" fills in houses, props, passers-by, wind and light.
2. **Checks.** Collisions, hidden faces, stiff shots, speed and compute time are measured before anything is painted.
3. **Engine.** A headless browser films the scene as grey shapes, with depth, outlines and motion. Kimodo gives walking people natural motion.
4. **Painting.** LTX-2.5 paints each shot in one pass, steered by depth and by the texts on the objects.
5. **Acceptance.** The finished video is measured against the scene: wrong limbs, invented people, jumps.
6. **Finish.** Colour, grain, sound from code, lettering, cut.

The field names, commands and folders are German, because I built it in German and files that already exist depend on them. What you read is English. [docs/GLOSSARY.md](docs/GLOSSARY.md) translates every word you will meet.

## Honest status

Version 1.0.0, December 2026.

| | Status |
|---|---|
| Scene, camera, motion, storyboard, grey film, cut | works without a video model, covered by tests |
| From a sentence to a finished video | works on one Mac. A film of 10.5 seconds (the red umbrella) was made with regie as it is. The cliff film shown here was made in a conversation with the installed plugin, but needed extra scripts, see below. Drafts and later changes are tested with LTX-2.5 only with stand-in models |
| Hardware | tried on **one machine only**: M4 Pro, 48 GB. Below 48 GB nothing is tested, below 32 GB it will probably not work |
| Speed | about 3.5 to 5 minutes for 4 seconds of film. The long flight was slower: about an hour for 35 seconds |
| Size | painted at 768 × 512. Upscaling exists, larger painting is slower and unproven |
| Memory while painting | peak 30.9 GB, at least 11.7 GB stayed free of 48 |
| Looks as if it was filmed | **not proven.** In the first complete film, faces and hands fall apart in places, and two of its three shots fail regie's own acceptance check |
| Same thing across several shots | holds partly. In the cliff film the car changes its shape between the forest and the jump: a boxy wagon becomes a hatchback |
| Dense smoke, fire, the same person over many cuts | **not proven** |
| Long continuous flights | the cliff film needed extra code that Claude wrote for it: the long flight, the far depth and its sound. That code is **not in 1.0.0**, it is planned for v2 |

How the two films came about: each one started from one written brief. I did not re-roll for a lucky take or pick from variants. Claude checked its own work and repainted what failed, including a whole first version of the cliff film. The horse was a later edit: one message from me, a script by Claude, two attempts, and only those seconds changed.

## Roadmap for v2

This is v1. I want feedback before I refine it.

- The code behind the cliff film as a normal feature: long continuous flights, far depth, its sound.
- Better lettering and transitions.
- What you report as missing or broken.
- **Maybe a fine-tuned model.** If enough people are interested, I would like to tune a video model for this pipeline: native to this way of generating, faster on a local machine, and following the actual 3D elements and their tags more closely. Judging by what already runs locally, I believe good tuning can get close to server models. That is a goal, not a promise. A fine-tune of LTX would fall under the LTX license.

Local video models are further behind the cloud than local text models are. To me the results look like cloud models from a few months ago. For keeping a scene consistent over a longer stretch, mine were even a bit better. That is my impression, not a benchmark.

## Contributing and feedback

Ideas, bugs, films and pull requests are welcome. What helps most: try it on another Mac and tell me what happened.

- Something broke or is missing: [open an issue](https://github.com/simbal21/regie-studio/issues/new/choose)
- How to run the tests and where things are: [CONTRIBUTING.md](CONTRIBUTING.md)

Made by Simon Baltes: [simonbaltes.com](https://simonbaltes.com) · [X](https://x.com/SimonBaltes)

## Settings and other ways to use it

### In the terminal, without Claude

In the regie folder, after `npm install` and `werkzeuge/umgebungen.sh engine`:

```bash
node src/cli.js film pruefe szenen/beispiele/film-schirm.js     # findings and cost on one page
node src/cli.js film animatic szenen/beispiele/film-schirm.js   # the whole film, grey and moving
node src/cli.js film brett szenen/beispiele/film-schirm.js      # storyboard
node src/cli.js film toene szenen/beispiele/film-schirm.js      # what makes a sound, and when
node src/cli.js film alles szenen/beispiele/film-schirm.js      # up to the finished film, needs the models
node src/cli.js ding szenen/beispiele/dinge/kran.js             # look at your own thing made of Three.js code
```

`node src/cli.js` lists all commands, `node src/cli.js bereit` shows what is missing. Running a command again only computes what is missing or has changed.

### Other MCP clients

The tools speak MCP over standard input and output. `REGIE_ORDNER` sets where `szenen/` and `ausgabe/` are kept.

```json
{ "mcpServers": { "regie": { "command": "node", "args": ["/path/to/regie/src/mcp.js"], "env": { "REGIE_ORDNER": "/path/to/my-films" } } } }
```

Tried with Claude Code only. If the server cannot find `node` or `ffmpeg`, use the full path from `which node` and add a `PATH` with the folder of `ffmpeg` to `env`.

### Switches

Only one large model runs at a time per machine, others wait. Before each load regie measures whether the memory is enough. If memory gets short anyway, the film pauses and finished parts stay. This protection is tested with stand-in models, not yet under real pressure.

| Switch | Effect |
|---|---|
| a file `modelle/.aus` | turns all large models off |
| `REGIE_LEISE=1` | waits up to 5 minutes between two jobs until the fan is quiet (below `REGIE_LEISE_UMIN`, otherwise 2000 rpm) |
| `REGIE_DATEN` | use a folder that already has `modelle/`. Set it under `"env"` in `~/.claude/settings.json` before you start Claude Code |
| `REGIE_FRIST` | seconds a thing made of code may take to build, otherwise 20 |
| `REGIE_DING_GB` | memory for your own code, otherwise a third of the machine, at most 8 GB |

### LTX

The default is LTX-2.5. It needs a Hugging Face account once: [accept the license](https://huggingface.co/dgrauet/ltx-2.5-mlx-q8), log in with `uvx --from huggingface_hub==1.17.0 hf auth login` (it asks for a token from https://huggingface.co/settings/tokens, read access is enough), then download. If one of these is missing, the script says so before it sets anything up.

`"profil": "ltx23"` in the film, or `--profil ltx23`, uses the older LTX-2.3 instead: same speed, no login, its own download.

### Other models

`"profil"` in the film also selects other models or several in a row: `leicht` uses only Wan and no LTX, `schnell` uses LTX and then Wan, `voll` adds a separate stage for effects. These slots start from a coloured 3D film and look more like 3D.

## License and credit

regie is Copyright 2026 Simon Baltes and licensed under [Apache-2.0](LICENSE). In plain words, the license text is what counts:

- You may use, change, share and sell it, also commercially, for free.
- If you pass it on, changed or not, include the license, keep the copyright notices and carry the [NOTICE](NOTICE) file along. That is where my name and the names of the projects I build on are.
- If you changed files, say in them that you did.
- There is no warranty.

If you only make films with it, you owe no credit for regie. I am happy about a mention anyway.

**The model weights are not part of this repository** and have their own licenses. LTX is free below 10 million US dollars of yearly revenue. It requires you to state clearly that your videos are machine-generated. It may not be used in a product that directly competes with its maker Lightricks without a separate license. Details: [THIRD_PARTY.md](THIRD_PARTY.md).

## Built on

- Engine core: [Blockout](https://github.com/wassermanproductions/blockout) by Sam Wasserman (wassermanproductions.com)
- Video: [LTX](https://github.com/Lightricks/LTX-2) by Lightricks, on the Mac through [ltx-2-mlx](https://github.com/dgrauet/ltx-2-mlx)
- Wan 2.2 5B for Apple chips: [FastMetal-5B-QAD](https://huggingface.co/FastVideo/FastMetal-5B-QAD), small decoder [taehv](https://github.com/madebyollin/taehv)
- Motion: [Kimodo](https://github.com/nv-tlabs/kimodo) by NVIDIA, on the Mac through [kimodo-mlx](https://github.com/ch1ppyone/kimodo-mlx)
- 3D things, skies and materials: mostly CC0, every file with its source in [vorrat/QUELLEN.md](vorrat/QUELLEN.md)

Everything else, with licenses: [THIRD_PARTY.md](THIRD_PARTY.md).
