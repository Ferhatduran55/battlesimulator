# Battle Simulator

A dependency-free browser game that renders red attackers against blue defenders as a 3D "lines of the battle" showdown on canvas. Pick eras, formations, commanders, technologies, and battle types — then watch morale, ammo, health, and organization decide the fight.

## Run

Serve the folder over HTTP (ES modules and local assets should not be opened via `file://`):

```bash
python3 -m http.server 8080 --bind 0.0.0.0
# or
npx http-server . -p 8080
```

Then open <http://localhost:8080/>.

## What's in a battle

- **Eras**: Ancient, Medieval, Gunpowder, and Industrial — each side picks its own, with distinct pixel templates, stats, and three era technologies (max two equipped).
- **Vitals**: every army tracks **morale, ammo, health, and organization**. Volleys burn ammo, casualties drain morale and organization, and an army that breaks or routs flees the field.
- **Leaders & commanders**: Vanguard, Bastion, and Strategist commanders modify initiative, attack, defense, and recovery.
- **Formations**: Balanced, Wall, Skirmish, and Wedge reshape the lines — how many files, how deep, and whether cavalry takes the flanks.
- **Battle types**: **Field** (open clash), **Siege** (defender holds a wall and fortifies), and **Raid** (shorter lines, surprise opening volley).
- **Boosts**: A/← queues the red attack push, D/→ queues the blue defensive push; each spends the next round at ×1.75 and recharges for three rounds.
- **Battle log**: every round lists initiative, volleys, melee, deserters, routs, and the losing side of each clash.

## Controls

- **Space**: start, pause, resume, or rematch
- **A / ←**: queue the red attack boost
- **D / →**: queue the blue defense boost
- **R**: reset
- **Esc**: close dialogs / exit expanded view

## Test

The simulation and legacy rules are covered by Node's built-in test runner:

```bash
node --test            # 20 tests (war + battle)
node --check war.js
node --check eras.js
node --check scene.js
node --check game.js
node --check text.js
```

## Notes

- No build step or runtime dependencies; rendering is plain Canvas 2D with a pinhole-perspective battlefield (sky, panorama backdrop, ground grid, depth-sorted armies, volleys, dust, and falls).
- Preferences (language, sound, motion, loss numbers, speed) are stored in `localStorage`.
- The interface supports English and Turkish and adapts to desktop, tablet, phone, and landscape layouts; it is keyboard- and screen-reader-friendly (axe-core clean).
