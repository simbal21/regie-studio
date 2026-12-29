# Glossary, German to English

regie was built in German. The names below are part of the file format, the commands or the code, so they stay as they are. The full meaning of every field is in [skills/regie/references/format.md](../skills/regie/references/format.md).

## Folders and files

| German | English |
|---|---|
| `regie` | directing (a film) |
| `szene` `szenen` | scene, scenes |
| `beispiele` | examples |
| `dinge` | things: 3D objects written as Three.js code |
| `bewegungen` | motions |
| `vorrat` | stock: the included 3D models, skies, materials, bodies |
| `himmel` `stoffe` `koerper` | skies, materials, bodies |
| `QUELLEN` | sources |
| `HERKUNFT` | origin |
| `werkzeuge` | tools: the setup scripts |
| `umgebungen` | environments |
| `modelle` `modelle-laden` | models, load models |
| `ausgabe` | output |
| `pruefung` | checks |
| `bereit` | ready: the setup check |
| `lauf` | run: one rendered version of a scene, in ausgabe/<name>/<hash>/ |
| `auftrag` `bericht` | job, report of a run |
| `tiefe` `masken` `umrisse` | depth, masks, outlines |
| `schnittliste` | cut list |
| `kern` `kette` `nachher` | core (LTX), chain (order of the stages), afterwards (changing a finished video) |
| `klang` `toene` `ton` | sound |
| `dienst` | service: the background process that holds the video model |
| `speicher` | memory |
| `ersatzkern` | stand-in models for the tests |

## Commands and tools

| German | English |
|---|---|
| `pruefe` | check |
| `rendere` | render |
| `brett` | storyboard |
| `animatic` | the whole film, grey and moving |
| `film alles` | everything, up to the finished film |
| `stand` | status |
| `pause` `weiter` `stopp` | pause, continue, stop |
| `schnitt` | cut |
| `abnahme` | acceptance check of the finished video |
| `bewegen` | natural motion |
| `blickwinkel` | views: camera suggestions |
| `notizen` | notes from the storyboard |
| `formen` | shapes |
| `ding` | thing |
| `wege` | paths |
| `kamera` | camera |
| `aendern` | change |
| `anleitung` | guide |
| `entwurf` `vorschau` | draft, preview |
| `gesicht` `gross` | face, large (upscale) |
| `objekt` `zeit` `licht` | object, time, light |

## Film

| German | English |
|---|---|
| `welt` | world: what holds for the whole film |
| `einstellung` `einstellungen` | shot, shots |
| `sekunden` `groesse` `dauer` | seconds, size, duration |
| `momente` | named moments in time |
| `absicht` | intent, shown to the human only |
| `rhythmus` | pace: ruhig (calm), erzaehlend (telling), treibend (driving), werbung (advert) |
| `uebergang` | transition: blende (dissolve), schwarz (black), reissschwenk (whip pan), verdeckung (hidden behind a thing), verschmelzen (merge) |
| `geschwindigkeit` | speed at the cut |
| `kuerzen` | trim |
| `schrift` | lettering: titel (title), untertitel (subtitle) |
| `endkarte` | end card |
| `lautheit` `oton` | loudness, sound inside the clips |
| `musik` `sprache` `geraeusch` | music, speech (also: language), noise |
| `profil` | profile: which models paint. leicht (light), schnell (fast), voll (full) |
| `neuwurf` | second try for a failed shot |
| `natuerlich` | natural motion on or off |

## Scene

| German | English |
|---|---|
| `fuellung` | filling: one line that fills a place |
| `dichte` `mit` `ohne` | density, with, without |
| `objekte` | objects |
| `stil` `ort` | style, place |
| `licht` `zeit` `richtung` `hoehe` `weich` | light, time of day, direction, height, soft |
| `morgen` `mittag` `nachmittag` `abend` `daemmerung` `nacht` `bedeckt` | morning, noon, afternoon, evening, dusk, night, overcast |
| `wind` `boeen` | wind, gusts |
| `pfuetzen` `dampf` | puddles, steam |
| `leben` | life: breathing, small movements |
| `stoesse` | shocks |
| `handlung` | action |
| `ablauf` | sequence of global events |
| `plan` `was` `wann` `quelle` `reaktion` `dahinter` `danach` | plan, what, when, source, reaction, behind it, afterwards |
| `kulisse` | set: a kit such as a facade or a room wall |
| `geschichten` | stories: groups of things people left behind |
| `teile` `teil` `regel` `anzahl` | parts, part, rule, number |
| `gasse` `markt` `platz` `hof` `hafen` `strasse` `wald` `feld` `kueche` `werkstatt` `buero` | lane, market, square, yard, harbour, street, forest, field, kitchen, workshop, office |

## Object

| German | English |
|---|---|
| `form` | shape |
| `besetzung` | casting: body, face, hair, clothes of a person |
| `farbe` `werte` | colour, values (knobs of your own thing) |
| `weg` | path |
| `gang` | gait |
| `schaut` | looks at |
| `blick` | heading in degrees |
| `kippen` `rollen` | tip forward, roll sideways |
| `halten` | hold |
| `durch` | through: starts or ends in motion |
| `an` `auf` | attached to, standing on |
| `gelenke` | joints |
| `pose` | pose |
| `fuehrung` | who leads the body: exakt (exactly your joints), glaetten (smoothed), posen (through your poses), erzeugen (generated) |
| `genau` | precision: exakt (exact), gefuehrt (guided), frei (free) |
| `von` `bis` `ab` | from, until, starting at |
| `muss` | must be visible |
| `erlaubt_kontakt` | may touch |
| `scheu` | shy: the distance at which an animal flees |
| `kopf` `ruecken` `rumpf` `hand` `fuss` | head, back, torso, hand, foot |
| `schwarm` | swarm: many from one line |
| `bersten` `treiben` `gruppe` `passanten` `verkehr` `kreisen` | burst, drift, group, passers-by, traffic, circle |
| `stapel` | stack |
| `physik` `stoss` `ziel` `drall` `prall` `reibung` `masse` `pendel` | physics, push, target, spin, bounce, friction, mass, pendulum |

**Speed along a path (`verlauf`):** `fliessend` flowing, `gleich` constant, `sanft` gentle, `anziehend` speeding up, `bremsend` slowing down, `ruckartig` jerky, `ausholen` winding up, `ueberschwingen` overshooting.

## Camera

| German | English |
|---|---|
| `stand` | still |
| `heran` `zurueck` | in, out |
| `gleiten` | drift sideways |
| `begleiten` `verfolgen` `vorweg` | beside, behind, ahead of the subject |
| `umkreisen` | orbit |
| `kran` | crane |
| `schwenk` `reissschwenk` | pan, whip pan |
| `vorbei` | past a near thing |
| `enthuellen` `verhuellen` | reveal, conceal |
| `schulter` `ueber` | over the shoulder of |
| `fahrten` `schluessel` | moves, keys |
| `motiv` `nach` `hinter` | subject, to, behind |
| `total` `halbtotal` `amerikanisch` `halbnah` `nah` `gross` `detail` | wide, full, knees up, medium, close, close-up, extreme close-up |
| `augenhoehe` `tief` `froschperspektive` `hoch` `vogel` `schraeg` | eye level, low, worm's eye, high, bird's eye, tilted |
| `vorn` `hinten` `links` `rechts` | front, back, left, right |
| `stativ` `drohne` `ausleger` | tripod, drone, jib |
| `blickraum` `kopfraum` `mitte` | room in front of the gaze, headroom, centre |
| `dann` | then |

## Effects

| German | English |
|---|---|
| `huelle` `fest` | region, solid |
| `kugel` `kegel` `strahl` `saeule` `quader` | sphere, cone, beam, column, box |
| `bild` `schicht` `tiefe` | whole picture, layer, depth |
| `start` `anstieg` `halten` `abklingen` | start, rise, hold, decay |
| `leuchtet` `staerke` `flackern` `glatt` | glows, strength, flicker, smooth |
| `stufe` | stage: umwelt (environment), oberflaeche (surface), menschen (people), effekte (effects) |

## Findings

Names of findings that `pruefe` prints. How to resolve each: [findings.md](../skills/regie/references/findings.md).

| German | English |
|---|---|
| `starr` | stiff: nothing moves |
| `traege` | sluggish: too little motion |
| `nur-weit` | only wide shots |
| `ohne-form` | named in text but has no shape |
| `zusammen` | two subjects that should share the frame do not |
| `klumpen` | clump: smoke or fire built as a solid body |
| `loch` | gap in a wall |
| `bewegung` | motion: what moves a figure, and why |
| `fahrplan` | timetable: which text the model reads when |
