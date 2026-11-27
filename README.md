# Ridge Runner — Alpine Courier

A small bush plane, a mountain valley, eight glowing rings and one short
airstrip. Fly the course, mind your fuel, and bring her home before the
clock runs out.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server, e.g. `node serve.ts` in the kit's starter, and open
http://localhost:8080). No network, no build step.

- **Arrows or mouse** — steer (Up lifts the nose, Down drops it; Left and
  Right bank). The mouse steers by its offset from the centre of the screen.
- **W / S** (or Shift / Ctrl, or the mouse wheel) — throttle up and down.
- **Space** — brake on the ground, and start the sortie.
- **C** — switch between the chase camera and the cockpit.
- **P** — pause. **M** — mute. **R** — fly the sortie again.

Fly through all eight amber rings (250 points each), then land on the strip:
a gentle touchdown (slow, level, on the runway) earns the landing bonus plus
a bonus for the fuel and time you have left. Fly into a mountainside, stall
into the ground, or run out of time, and the sortie is over.

## The game

- `game/index.html` — the page and its canvas.
- `game/src/config.js` — every tunable: the world, the plane, the game.
- `game/src/random.js` — the seeded generator and the noise that builds the valley.
- `game/src/world.js` — the heightmap, the ring course, the airstrip and the
  flight model (throttle, bank, pitch, stall, fuel, landings and crashes).
- `game/src/input.js` — keyboard and mouse.
- `game/src/audio.js` — the engine hum, the ring chime and the crash, all
  synthesised with WebAudio; no sound files.
- `game/src/render.js` — the chase and cockpit cameras, the projected
  triangle-mesh terrain, the runway, the rings, the plane, the instrument
  panel and the HUD.
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=`).
- `game/src/main.js` — the loop and the state machine.

`screenshots/` holds four real renders of the game in a browser (the cover
first): the title on the strip, a ring run, the cockpit, and a landing.
`shots.json` names them and the URL that stages each one.

## Handing it in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `/output/dossier.json` with the kit's
`vendor/makefun-game.ts`. Run it with `MAKEFUN_OUTPUT_DIR` set outside the
grader:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built for make.fun's best-flight-game bounty.
