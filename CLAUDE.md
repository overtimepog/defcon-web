# DEFCON Web - Project Guide

## Overview
Browser-based DEFCON (Global Thermonuclear War) game built with TypeScript, Vite, and globe.gl.

## Tech Stack
- **Runtime:** Vanilla TypeScript (no React)
- **Build:** Vite
- **Globe:** [globe.gl](https://github.com/vasturiano/globe.gl) (Three.js-based globe visualization)
- **Styling:** Plain CSS with Orbitron + Share Tech Mono fonts

## Project Structure
```
src/
  main.ts          # Entry point, screen management, game loop
  game.ts          # Core game logic, state management, DEFCON phases
  renderer.ts      # Globe rendering via globe.gl (points, arcs, rings, labels)
  ui.ts            # HUD updates, placement panel, score display
  ai.ts            # Enemy AI: unit placement and missile launching
  definitions.ts   # Types, interfaces, city data, unit configs
  utils.ts         # Geo math (latLngToVec3, lerpLatLng, geoDistance)
  entities.ts      # (placeholder)
  libs/
    persistence.ts # localStorage wrapper
  styles/
    index.css      # All styles (menu, HUD, game screen)
```

## Version Control & Git Practices

### Branch Strategy
- `main` — stable, deployable code. Never force-push.
- `dev` — integration branch for feature work.
- `feature/<name>` — individual features or fixes.
- `hotfix/<name>` — urgent fixes branched from main.

### Commit Conventions
Use [Conventional Commits](https://www.conventionalcommits.org/):
```
feat: add radar detection radius visualization
fix: correct missile arc trajectory calculation
refactor: extract globe click handling from renderer
chore: update globe.gl to latest version
```

- Keep commits atomic — one logical change per commit.
- Write the "why" in the commit body, not just the "what."
- Never commit node_modules/, dist/, .env, or .DS_Store (see .gitignore).

### Versioning
Follow [Semantic Versioning](https://semver.org/):
- **MAJOR** (1.0.0) — breaking changes to save format, game mechanics overhaul
- **MINOR** (0.x.0) — new features (new unit types, multiplayer, new maps)
- **PATCH** (0.0.x) — bug fixes, balance tweaks, visual polish

Current version is in `package.json`. Update it when tagging releases.

### Release Process
1. Ensure `main` is clean: `git status`
2. Update version in `package.json`
3. Commit: `git commit -m "chore: bump version to X.Y.Z"`
4. Tag: `git tag vX.Y.Z`
5. Push: `git push origin main --tags`

### Git Workflow Rules
- Always pull before pushing: `git pull --rebase origin main`
- Resolve merge conflicts manually — never auto-accept theirs/ours blindly.
- Use `git stash` to save work-in-progress before switching branches.
- Never use `--force` on shared branches.
- Review diffs before committing: `git diff --staged`
- Keep `.gitignore` updated when adding new tooling or build artifacts.

### Protected Patterns
These files/dirs must NEVER be committed:
- `node_modules/` — install via `npm install`
- `dist/` — build artifact, regenerate via `npm run build`
- `.env` / `.env.*` — secrets and local config
- `.DS_Store` — macOS metadata

## Development Commands
```bash
npm run dev      # Start Vite dev server (hot reload)
npm run build    # TypeScript check + production build
npm run preview  # Preview production build locally
```

## Key Architecture Notes
- **Game loop** runs via `requestAnimationFrame` in `main.ts`
- **globe.gl** manages its own Three.js render loop — `renderer.render()` is a no-op
- **Placement flow:** UI panel sets `currentPlacement` type -> globe click places unit at lat/lng
- **Missile flow:** Select unit -> right-click globe (or left-click at DEFCON 1) -> arc drawn via arcsData
- **AI** launches missiles on cooldown timers during DEFCON 1 phase
- **Cities** rendered as labels with colored dots; destroyed cities dim out
- **Explosions** rendered as expanding rings via ringsData layer
