<p align="center"><img src="docs/media/hero.png" alt="HEATGRID title screen with the six characters" width="100%"></p>

<h1 align="center">HEATGRID</h1>
<p align="center"><b>A neon getaway where the cops think for themselves.</b><br>
<a href="https://alenzacodes.github.io/heatgrid/"><b>▶ Play in your browser</b></a> · free, no install, no account, no key needed</p>

HEATGRID is a top-down arcade driving game set in a made-up coastal city at night. You drive jobs for **JUNO**, a fixer who plans each one on the fly. Against you is **MAVEN**, a dispatch brain that predicts where you are going and sends its squad there first:

| Character | Side | What it does in the game |
|---|---|---|
| **JUNO** | your crew | A small drama director. Tracks how intense the night has been and picks the next job type, distance and clock to keep the run rising, with breathers in between. |
| **MAVEN** | the law | Fuses what every unit can see, predicts your route, picks a doctrine (PRESSURE, NET or AMBUSH) and gives each unit a role. |
| **HOUND** | the law | Pursuit. Stays on your bumper and rams. |
| **VIPER** | the law | Interceptor. Takes the shortcut to the first point on your predicted route it can reach before you. |
| **BRICK** | the law | Drops steel barriers on narrow streets ahead of you. |
| **OWL** | the law | Sky eye drone. Sees over rooftops, then runs a spiral search from where you were last seen. |

Press **M** while playing to see what the agents are thinking: MAVEN's predicted route in red, interceptor targets as crosshairs, JUNO's planned route in blue, and a live panel with each decision and the reason for it.

<p align="center"><img src="docs/media/chase.gif" alt="A chase with the agent plans shown on the map" width="100%"></p>

## How to play

- **Drive**: WASD or arrow keys. **Drift**: hold Space. A gamepad works (right trigger, left stick, B to drift). Touch buttons appear on phones.
- **Jobs**: drop-offs, checkpoint runs, hot cargo and heat shakes. Beat the clock to get paid. Three missed jobs and JUNO cuts you loose.
- **Heat** (0 to 5) rises when you work, ram a unit or speed past a patrol. Each level adds units and smarter tactics.
- **Lose them**: stay out of sight for 10 seconds and the heat drops one level. Alleys, parks and the beach break line of sight.
- **Busted**: if units box you in while you are slow, the bust meter fills. Keep moving.
- **Style**: drifts and near misses build a combo that multiplies job pay.
- Every day has its own city (the daily seed), so scores are comparable. **RANDOM CITY** gives you a new one.

<p align="center"><img src="docs/media/minds.png" alt="Agent minds overlay: predicted route, intercept crosshair and decision panel" width="100%"></p>

## Run it locally

No build step and no dependencies. Any static file server works:

```bash
git clone https://github.com/ALENZACODES/heatgrid.git
cd heatgrid
python3 -m http.server 8080      # then open http://localhost:8080
npm test                          # 9 Node tests (Node 20 or newer)
```

Useful URL options: `?seed=123` fixes the city, `?autoplay=1` lets the bot driver play, `?mind=0` hides the agent overlay, `?mute=1` starts muted.

## How it is built

```text
src/
  core/        simulation with no browser code (runs the same in Node tests)
    rng.js       seeded random numbers, daily seed
    city.js      procedural coastal city: road grid with gaps, alleys, districts, parks, beach, sea
    nav.js       A*, breadth-first distance fields, line of sight
    car.js       arcade car physics with real drift (forward and sideways speed handled apart)
    game.js      game rules: jobs, heat, roster, bust meter, scoring, radio
  agents/
    maven.js     sense, predict, choose doctrine, assign roles
    juno.js      tension model and job planner
    steer.js     path following with corner braking and stuck recovery
    autopilot.js bot driver for attract mode, trailer capture and tests
    brain.js     optional live model calls with timeout and fallback
    characters.js  cast and hand-written radio lines
  render/      canvas renderer: extruded buildings, lights, particles, plans, HUD, portraits
  audio/       Web Audio synth: music, engine, sirens, effects
  data/lines.json  extra radio lines made at build time by tools/forge-lines.mjs
tests/         node:test suite
tools/         forge-lines.mjs
```

<p align="center"><img src="docs/media/architecture.png" alt="Architecture: sense, predict, decide, act loop for MAVEN and the tension loop for JUNO" width="100%"></p>

**MAVEN's loop, every 0.7 seconds**

1. **Sense**: each unit sees you if you are within 9 tiles and no building blocks the ray. OWL sees within 6.5 tiles over rooftops. The last sighting and your velocity are kept.
2. **Predict**: from heat 3, MAVEN reads the job board and knows your destination; below that it projects your heading along the roads. Then it runs A* from your last known tile.
3. **Decide**: a utility score picks the doctrine. PRESSURE when you are close, slow or hurt. NET when you are fast. AMBUSH when the destination is known and far.
4. **Act**: VIPER gets a breadth-first distance field from its own position and takes the first tile on your predicted path that it can reach 0.4 s before you. BRICK picks a corridor tile (exactly two road neighbours) 6 to 22 tiles ahead. HOUND chases or searches around the last sighting.

**JUNO's loop**: it measures tension from heat, active chasers and damage, compares it with a target curve that rises with jobs done and waves over time, and picks the job type that closes the gap. The time slack shrinks with your streak and grows after a miss.

**Optional live model**: open Settings, paste your own free Gemini or OpenRouter key, and MAVEN asks the model for its doctrine and a radio line every 15 seconds at heat 2 or more. JUNO asks for fresh briefings. Every call times out after 6 seconds and the offline planner keeps running, so the game never waits. The key is stored only in your browser and is sent only to the provider you chose.

## Tools and models used

| Tool or model | What it did |
|---|---|
| Plain JavaScript and Canvas 2D | The whole game. No engine, no libraries, no image or audio files. |
| A*, breadth-first search, utility scoring (own code) | MAVEN's route prediction, interception and doctrine; JUNO's job planning. These run offline in every game. |
| Gemini API or OpenRouter (optional, player's own key) | Live doctrine choice and radio lines for MAVEN, briefings for JUNO. |
| OpenRouter free model nvidia/nemotron-3.5-lightning:free | Wrote 105 extra radio lines at build time through tools/forge-lines.mjs. The script rejects lines that are too long, use unknown placeholders or mention real places or other games. |
| Web Audio API | All music and sound, synthesized live. |
| Kokoro-82M (voice af_heart), run locally | Narration for the trailer. |
| Playwright with headless Chrome | Frame-by-frame trailer capture and screenshots. |
| FFmpeg | Trailer editing. |

Fonts: Orbitron and Inter, both under the SIL Open Font License 1.1 (see assets/fonts).

## Originality

Everything in HEATGRID is original: the city, the cast, the cars, the drawings (all drawn in code), the music and the sound. It takes inspiration from classic top-down crime driving games in mood only. It uses no characters, art, maps, music, names or code from any other game.

## Licence

MIT, see [LICENSE](LICENSE). Made by John K in Toronto, Ontario.
