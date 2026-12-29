# Contributing

Thank you for looking at this. regie is at v1, and I want to hear what works and what does not before I refine it for v2. Bugs, ideas, films and pull requests are all welcome.

## What helps most

1. **Other Macs.** Everything was tried on one machine, an M4 Pro with 48 GB. Tell me your chip, memory, how long a film took and where it stopped.
2. **Films that went wrong.** The sentence you gave, what you expected, what came out. If you can, attach the film file (`szenen/film-<name>.json` or `.js`) and a frame.
3. **Films that went right.** Use the "Show your film" template.
4. **Other video models** that run locally and can follow depth.
5. **Things made of code** (`szenen/beispiele/dinge/`) and example films that teach one principle.

For anything larger, please open an issue first, so we do not build the same thing twice.

## Set up

```bash
git clone https://github.com/simbal21/regie-studio && cd regie-studio && npm install
```

```bash
werkzeuge/umgebungen.sh engine
```

`node src/cli.js bereit` shows what is still missing. For scenes, grey film, storyboard and most tests you need no model.

## Run the tests

```bash
npm test                                  # all JavaScript tests
```

```bash
node --test test/format.test.js           # one file
```

```bash
cd python && ../.venv-video/bin/python -m unittest test_kette    # one Python file, needs werkzeuge/umgebungen.sh video
```

- The full run takes around a quarter of an hour. `test/dienst.test.js` alone takes most of it, so run it last.
- "If the emergency brake pulls during a film" in `test/dienst.test.js` fails now and then, the cause is not known yet. If it fails, run it once more.
- No test loads a large model, they use stand-ins (`test/ersatzkern.py`).
- What needs a Python environment or Apple graphics is skipped without it, or fails. Please say in the pull request which tests you could not run.

## Where things are

| Folder | Job |
|---|---|
| `skills/regie/` | the guide Claude reads |
| `src/szene/` | reads and completes a scene: format, camera, filling, your own things |
| `src/engine/` | the 3D stage: grey film, depth, outlines, motion |
| `src/pruefung/` | findings in numbers, cost, acceptance |
| `src/film/` | the flow over all stages, cut, sound, storyboard |
| `src/cli.js`, `src/mcp.js`, `src/bereit.js` | commands, connection to Claude, setup check |
| `python/` | the model stages: `bewegung` (Kimodo), `kern` (LTX), `wan`, `kette` (order), `nachher` (changing), `abnahme` (acceptance), `finish` (look), and `klang` (sound from code, no model) |
| `szenen/`, `looks/`, `vorrat/` | examples, colour looks, free 3D models and bodies |
| `werkzeuge/` | setup scripts |
| `vendor/blockout/` | the engine core by Sam Wasserman, unchanged. Please do not edit |
| `ausgabe/`, `modelle/` | results and models, appear only when you use regie |

## German in the code

I built regie in German. The names are part of the file format, so they stay: JSON fields, commands, tool names, files and folders. [docs/GLOSSARY.md](docs/GLOSSARY.md) translates them.

- Everything a user reads is English: messages, findings, storyboard, guide. New text too.
- Comments are English too, only the names in them are German.
- Do not rename fields, commands, tools or files in passing. Films that already exist depend on them.

## Rules for changes

- A change in behaviour comes with a test.
- Do not claim what nobody measured. If something is untested, write that.
- The guide in `skills/regie/` is checked against the code (`test/anleitung.test.js`) and `SKILL.md` has a length limit. Shorter is better.
- New assets need a source, an author and a license in the json next to them. `node werkzeuge/quellen.mjs` rebuilds the list. CC0 is easiest.
- No model weights in pull requests.

By sending a contribution you agree that it is licensed under [Apache-2.0](LICENSE), like the rest (section 5 of the license).
