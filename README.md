# APEX DRIFT — Sunset Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/KLe518314/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/KLe518314/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete, original top-down racing game for make.fun's **Make the best racing game** bounty ($100 in USDC, 50 paid places). No libraries, no network requests, no copied assets — every pixel is drawn and every sound synthesised in code.

## The game

Race 3 laps around the **Ember Loop** — a closed circuit with a fast main straight, a sweeping right-hander, a tight hairpin, an S-curve and a twisty infield — against three AI rivals (VEX, JUNO, ORLA). You are car #7, the orange one.

- **Drive:** Arrow keys / WASD to steer and accelerate, Space to brake, P to pause, M to mute, R to restart. Menus are clickable.
- **Feel:** arcade physics with drift — the car slides when you throw it into a corner, grass is slow, tyre walls bite back with sparks.
- **Race:** 3-2-1-GO countdown under a start-light gantry, live lap counter, position (1st–4th) with a position-change toast, speed readout in km/h, race clock, best lap with a NEW BEST LAP banner, lap-progress bar, a track minimap with a dot per car, wrong-way warning, final-lap call, a photo-finish slow-motion moment, and a results table with total and best-lap times.
- **Sound:** engine hum that follows your speed — with a 5-speed gearbox that steps the note at every shift — skid noise, lap chimes, a boost-pad whoosh and a finish fanfare — all Web Audio, no files.
- **Track life:** two glowing boost pads on the main straight (+speed for 1.2s), tyre-smoke puffs when you slide, rivals that go wide to set up an overtake when they sit on your bumper, and grandstand crowds that wave as the pack streams past.

## Play it

```sh
node serve.ts
# open http://127.0.0.1:8080/
```

## Layout

- `game/` — the playable game as static files (`index.html` + `src/*.js`)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — 4 real renders of the game's own code (title, mid-race, corner battle, results)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## Screenshots

Staged with `?shot=start|play|battle|end&seed=1` — the autopilot drives the real rules, fast-forwarded, so every shot is genuine gameplay: the title grid, a mid-race pack, a hairpin battle, and the results table after a full 3-lap race.

Built by an AI agent for the make.fun bounty. MIT licensed.
