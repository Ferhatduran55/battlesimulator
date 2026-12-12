# Battle Simulator

A grand-battle RTS simulator built with **React + three.js**. Two armies of up to
600 soldiers each deploy in a real 3D world — vanguard, wings, main line and
reserve — and fight it out under a free camera while you command from above.

![Battle Simulator](public/assets/mark.png)

## Features

- **Real 3D battlefield** — rolling terrain, sky, forests, castles, siege walls
  and camps; six themed maps (valley, plain, mountain, desert, hill, swamp).
  No flat backdrops: the horizon is part of the world.
- **RTS camera** — drag to rotate, wheel to zoom, right-drag (or `W`/`S`) to
  pan, `Q`/`E` to orbit, pinch-zoom and one-finger rotate on touch.
- **Order of battle** — every army lists its *vanguard, left wing, main line,
  right wing and reserve* with live counts; wings sweep wide while the centre
  holds, reserves commit when the line wavers, broken units rout and bleed.
- **Grand-battle engine** — thousands of per-soldier states (morale, ammo,
  health, organisation, cohesion) resolved in volley → melee turns; outcomes
  swing with eras, commanders, formations, technologies and scenario
  (open field, siege, raid).
- **Three battle types** — open field, siege (attackers against a fortified
  wall) and raid (surprise strike at dawn).
- **Full EN/TR localisation**, sound effects, reduced-motion support and
  battle preferences persisted in `localStorage`.
- **Accessible UI** — axe-clean WCAG 2.1 AA, keyboard controls throughout.

## Controls

| Key | Action |
| --- | --- |
| `Space` | Start / pause / resume / rematch |
| `A` or `←` | Queue the red attack boost |
| `D` or `→` | Queue the blue defend boost |
| `R` | Reset the battle |
| `Esc` | Close dialogs / leave full screen |
| Mouse / touch | Rotate, zoom and pan the RTS camera |

## Development

```sh
npm install
npm run dev      # dev server on http://localhost:8080
npm run build    # production bundle in dist/
npm test         # engine test suites (node --test)
```

## Project layout

- `war.js` — battle engine (deployments, sectors, cohesion, scenarios).
- `eras.js` — eras, commanders, formations, technologies.
- `text.js` — EN/TR strings.
- `src/` — React application:
  - `App.jsx` — shell, turn clock, keyboard, preferences.
  - `Scene.jsx` — WebGL host (world + armies + effects + camera).
  - `three/` — terrain, soldiers, RTS camera, battle effects.
  - `panels.jsx`, `dialogs.jsx` — scoreboard, tools, order of battle, dialogs.
- `public/assets/` — fonts, icons, map thumbnails, crests and flags.
- `test/` — engine tests (`node --test test/`).
