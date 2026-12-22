# Neon Kart Grand Prix — 霓虹卡丁大奖赛

![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/gengwong633/neon-kart-grand-prix/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/gengwong633/neon-kart-grand-prix/reward.svg)

A top-down neon kart racer built for the
[make.fun kart racer bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600).
Eight karts, three laps, one great track — and one big idea:
**drift-boost**. Hold drift through a corner and your sparks climb
blue → orange → purple; let go and the kart fires forward with a
screen-shaking boost.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static file server). You load straight onto the starting grid in 8th
place — no menus. The countdown runs, and you race.

| Input | Action |
|---|---|
| ↑ / W | Drive |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| SHIFT (hold, while steering) | Drift — release for a boost |
| SPACE / click / right-click | Use item |
| Hold mouse | Drive toward the cursor |
| P | Pause |
| R | Restart race |
| M | Mute |

## The race

- **8 karts, 3 laps.** Seven AI rivals with gentle rubber-banding:
  drive cleanly and a first race is winnable; drive sloppily and the
  pack is still there to fight.
- **Item boxes** glow on the racing line. Drive through one for a
  **Rocket Boost**, a **Bubble Shield**, or a **Slip Peel** to drop
  behind you. Trailing karts roll rockets more often — comebacks are
  built in. A peel spins bare tires exactly once; a shield pops it.
- **One track, learned by driving.** A long bottom straight, a
  top-right hairpin, an S-curve, a left hairpin and an inner wiggle.
  There is also a narrow dirt **shortcut** across the hairpin: shorter,
  slower, and easy to miss until you go looking.
- **Feedback everywhere:** engine pitch, drift screech, boost whoosh,
  pickup chimes, position stings, lap and final-lap banners, speed
  lines, camera shake and a confetti finish — all synthesized with
  WebAudio, no audio files.

## Source layout

Everything is hand-written vanilla JavaScript on one canvas, no build
step, no network requests, no assets.

- `game/index.html` + `game/style.css` — page frame
- `game/src/track.js` — the spline circuit, shortcut, grid, item rows
- `game/src/karts.js` — kart physics, drift-boost, AI drivers
- `game/src/items.js` — item boxes, boost / shield / slip peel
- `game/src/audio.js` — synthesized engine and effects
- `game/src/render.js` — all drawing: track, karts, HUD, minimap, results
- `game/src/main.js` — race flow, input, particles, screenshot states
- `main.ts` — copies `game/` + `screenshots/` to the output directory
  and writes `dossier.json` via `vendor/makefun-game.ts`

## License

MIT — see [LICENSE](LICENSE).
