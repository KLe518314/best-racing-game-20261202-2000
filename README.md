# APEX DRIFT — Sunset Grand Prix

[![APEX DRIFT](https://img.shields.io/badge/APEX%20DRIFT-Sunset%20Grand%20Prix-ff7a1a)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![best-racing-game-20261202-2000](https://img.shields.io/badge/bounty-best--racing--game--20261202--2000-2f6f9f)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![LIVE](https://img.shields.io/badge/status-LIVE-22c55e)](https://make.fun/bounty/best-racing-game-20261202-2000)

A top-down 2D sunset grand prix racer for the
[best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000)
bounty. Three laps around the original Ember Loop circuit, four drivers,
arcade drift physics, boost pads, tyre smoke and a photo finish.

Version 1.2.0.

## Play

```sh
node serve.ts
# open http://127.0.0.1:8080
```

No build step, no network requests, no libraries: plain static files under
`game/`, all sound synthesized with Web Audio.

## Controls

- **Arrows / WASD** — drive and steer
- **Space** — brake
- **P** — pause
- **M** — mute
- **R** — restart
- **Mouse** — click START RACE / RACE AGAIN

## Features

- Original Ember Loop circuit: main straight, fast sweeper, hairpin,
  S-curves and a twisty infield, drawn as a closed Catmull-Rom spline
- Arcade drift physics: the rear slides out when you steer hard at speed,
  with tyre smoke, skid audio and grass slowdown off the asphalt
- Four drivers: ACE #7 (you, orange) vs VEX #12, JUNO #23 and ORLA #44,
  with rubber-banding AI that takes overtaking lines
- Two boost pads on the main straight (+35% top speed, cyan burst, whoosh)
- Lap/sector timing, live positions, wrong-way warning, final-lap callout,
  position-change toasts and best-lap banners
- Minimap with live car dots, lap-progress bar, light gantry countdown,
  waving grandstand crowd and a photo-finish slow-mo
- Five-gear engine synth with shift clicks, skid noise, lap chimes and a
  finish fanfare; best race time saved in localStorage
- Deterministic screenshot staging (`?shot=start|play|battle|end&seed=1`)
  with an autopilot that poses each frame
