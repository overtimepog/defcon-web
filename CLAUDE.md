# DEFCON Web - Project Guide

## Overview
Browser-based DEFCON (Global Thermonuclear War) game built with TypeScript, React, and react-globe.gl.

## Tech Stack
- **Runtime:** React 19 + TypeScript
- **Build:** Vite
- **Globe:** [react-globe.gl](https://github.com/vasturiano/react-globe.gl) (Three.js-based 3D globe)
- **3D Engine:** Three.js (accessed via globe ref for custom materials/lighting)
- **Styling:** Plain CSS with Orbitron + Share Tech Mono fonts
- **State Management:** React hooks (useRef for game engine, useState for UI sync)

## Project Structure
```
src/
  main.tsx           # React entry point, renders App
  App.tsx            # Screen management, game loop, HUD, placement logic
  GlobeRenderer.tsx  # react-globe.gl wrapper — HTML unit markers, arcs, rings, labels
  game.ts            # Core game logic, state management, DEFCON phases
  ai.ts              # Enemy AI: unit placement and missile launching
  definitions.ts     # Types, interfaces, city data, unit configs
  utils.ts           # Geo math (latLngToVec3, lerpLatLng, geoDistance)
  entities.ts        # (placeholder)
  libs/
    persistence.ts   # localStorage wrapper
  styles/
    index.css        # All styles — menu, HUD, unit markers, animations
public/
  img/
    earth-night.jpg  # Globe texture
    night-sky.png    # Background starfield
```

## Architecture

### Game Loop
- `Game` class (game.ts) runs via `requestAnimationFrame` in GameScreen component
- Game mutates its internal state; React snapshots it each frame via `setState`
- GlobeRenderer receives data as props and renders via react-globe.gl

### Unit Rendering
- Units use `htmlElementsData` layer with custom SVG icons per type
- Each unit type has a distinct silhouette: silo (circle+missile), fleet (triangle), radar (circles+crosshairs), bomber (aircraft)
- Faction colors: Player = `#00A2FF` (cyan), Enemy = `#FF5555` (red)
- CSS animations for states: idle (pulse), armed (glow), launching (flash), destroyed (fade)

### Data Flow
```
Game.update(time) → mutates GameState
  ↓
GameScreen loop → snapshots state into React setState
  ↓
GlobeRenderer (memo) → transforms state into globe layers:
  - htmlElementsData (units with SVG icons)
  - labelsData (cities)
  - arcsData (missile trails)
  - ringsData (explosions)
```

### Placement Flow
1. Player clicks unit type in PLACE UNIT panel → `currentPlacement` set
2. Cursor changes to crosshair (`placement-active` class)
3. Click on globe → `onGlobeClick` → `game.placeUnit(type, lat, lng)`
4. Unit appears as HTML marker with faction color and type icon

### Missile Flow
1. Select unit → right-click globe (or left-click at DEFCON 1) → arc drawn
2. Missile arcs: Player = orange `#FF8800`, Enemy = red `#FF4444`
3. Impact → explosion rings expand from impact point
4. Cities/units in blast radius destroyed

---

## Version Control & Git Practices

### Branch Strategy
- `main` — stable, deployable code. Never force-push. All releases cut from here.
- `dev` — integration branch for feature work. Merge features here first.
- `feature/<name>` — individual features or fixes. Branch from `dev`.
- `hotfix/<name>` — urgent fixes branched from `main`, merged back to both `main` and `dev`.
- `release/<version>` — release candidates. Branch from `dev`, merge to `main` when ready.

### Branch Naming
```
feature/add-radar-sweep-animation
feature/multiplayer-lobby
fix/missile-arc-trajectory
hotfix/explosion-crash
refactor/extract-hud-components
chore/upgrade-three-js
```

### Commit Conventions
Use [Conventional Commits](https://www.conventionalcommits.org/):
```
feat: add radar detection radius visualization
fix: correct missile arc trajectory calculation
refactor: extract globe click handling from renderer
chore: update globe.gl to latest version
style: align HUD panel spacing
perf: reduce re-renders in GlobeRenderer with memo
docs: update README with deployment instructions
test: add unit tests for game scoring logic
```

Rules:
- Keep commits atomic — one logical change per commit.
- Write the "why" in the commit body, not just the "what."
- Never commit `node_modules/`, `dist/`, `.env`, or `.DS_Store`.
- Prefix breaking changes with `BREAKING CHANGE:` in the body.
- Use imperative mood: "add feature" not "added feature" or "adds feature."

### Versioning
Follow [Semantic Versioning](https://semver.org/):
- **MAJOR** (1.0.0) — breaking changes to save format, game mechanics overhaul, multiplayer protocol changes
- **MINOR** (0.x.0) — new features (new unit types, multiplayer, new maps, new AI modes)
- **PATCH** (0.0.x) — bug fixes, balance tweaks, visual polish, performance improvements

Current version is in `package.json`. Update it when tagging releases.

### Pre-release Versions
```
0.2.0-alpha.1    # Early feature preview
0.2.0-beta.1     # Feature complete, testing
0.2.0-rc.1       # Release candidate
0.2.0            # Stable release
```

### Release Process
1. Ensure `dev` is clean and tested: `git status && npm run build`
2. Create release branch: `git checkout -b release/vX.Y.Z dev`
3. Update version in `package.json`
4. Run full test suite: `npm run build`
5. Commit: `git commit -m "chore: bump version to X.Y.Z"`
6. Merge to main: `git checkout main && git merge --no-ff release/vX.Y.Z`
7. Tag: `git tag -a vX.Y.Z -m "Release vX.Y.Z"`
8. Push: `git push origin main --tags`
9. Merge back to dev: `git checkout dev && git merge main`
10. Delete release branch: `git branch -d release/vX.Y.Z`

### Git Workflow Rules
- Always pull before pushing: `git pull --rebase origin main`
- Resolve merge conflicts manually — never auto-accept theirs/ours blindly.
- Use `git stash` to save work-in-progress before switching branches.
- Never use `--force` on shared branches (`main`, `dev`).
- Review diffs before committing: `git diff --staged`
- Keep `.gitignore` updated when adding new tooling or build artifacts.
- Squash feature branches when merging to `dev` if history is messy.
- Use `--no-ff` merges to `main` to preserve merge commit history.

### Commit Frequency Guidelines
- Commit after each meaningful unit of work (a function, a component, a fix).
- Don't batch unrelated changes into one commit.
- Don't commit broken code to `main` or `dev`. Use feature branches.
- WIP commits on feature branches are fine — squash before merging.

### Code Review Checklist
Before merging any PR:
- [ ] TypeScript compiles without errors (`npm run build`)
- [ ] No console errors in browser
- [ ] Game loop runs at 60fps (no performance regressions)
- [ ] Unit placement works for all 4 types
- [ ] Missile launch and explosion work
- [ ] AI responds correctly
- [ ] HUD updates reflect game state
- [ ] No hardcoded secrets or credentials
- [ ] Commit messages follow conventions

### Protected Patterns
These files/dirs must NEVER be committed:
- `node_modules/` — install via `npm install`
- `dist/` — build artifact, regenerate via `npm run build`
- `.env` / `.env.*` — secrets and local config
- `.DS_Store` — macOS metadata
- `*.png` / `*.jpg` in root — test screenshots (images in `public/` are fine)

### Changelog
Maintain a `CHANGELOG.md` using [Keep a Changelog](https://keepachangelog.com/) format:
```markdown
## [Unreleased]
### Added
- React migration with react-globe.gl
- Custom SVG unit markers per type
- Faction color system (cyan player, red enemy)
- Unit state animations (idle, armed, launching, destroyed)

## [0.1.0] - 2026-03-05
### Added
- Initial game implementation
- Globe rendering with globe.gl
- 4 unit types: silo, fleet, radar, bomber
- AI opponent with missile launching
- DEFCON phase system (5 through 1)
```

---

## Development Commands
```bash
npm run dev      # Start Vite dev server (hot reload)
npm run build    # TypeScript check + production build
npm run preview  # Preview production build locally
```

## Color Palette Reference
| Element | Player | Enemy |
|---------|--------|-------|
| Primary | `#00A2FF` (cyan) | `#FF5555` (red) |
| Glow | `#00FFCC` (teal) | `#FF7777` (pink-red) |
| Missile trail | `#FF8800` (orange) | `#FF4444` (bright red) |
| Explosion | `rgba(255,136,0,a)` | `rgba(255,17,17,a)` |
| City label | `rgba(0,162,255,0.9)` | `rgba(255,85,85,0.9)` |
| HUD accent | `#00ff41` (green) | `#ff2222` (red) |

## Unit SVG Icons
Each unit type has a distinct silhouette rendered as inline SVG:
- **Silo**: Circle with vertical missile shape
- **Fleet**: Triangle hull with mast
- **Radar**: Concentric circles with sweep line
- **Bomber**: Aircraft silhouette with delta wings
