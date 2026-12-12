# Battle Simulator

A dependency-free browser game that simulates red attackers against blue defenders across six pixel-art battlefields. Configure each army, choose the terrain, queue boosts, and watch the battle play out on canvas.

## Run

Serve the folder over HTTP (ES modules and local assets should not be opened via `file://`):

```bash
python3 -m http.server 8080 --bind 0.0.0.0
# or
npx http-server . -p 8080
```

Then open <http://localhost:8080/>.

## Test

The battle rules are covered by Node's built-in test runner:

```bash
node --test test/battle.test.mjs
node --check battle.js
node --check scene.js
node --check text.js
node --check game.js
```

## Controls

- **Space**: start, pause, resume, or rematch
- **A / ←**: queue the red attack boost
- **D / →**: queue the blue defense boost
- **R**: reset
- **Esc**: exit expanded view

Boosts multiply the next roll by 1.75 and then recharge for three rounds. Each battlefield favors one unit type with a +15% bonus; tiers above I add +5% power per level.

## Notes

- No build step or runtime dependencies.
- Preferences (language, sound, motion, loss numbers, speed) are stored in `localStorage`.
- The interface supports English and Turkish and adapts to desktop, tablet, phone, and landscape layouts.
