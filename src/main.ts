import { Game } from './game';
import { Renderer } from './renderer';
import { UIManager } from './ui';
import type { UnitType } from './definitions';

// ---- Screen management ----
function showScreen(id: string) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id)?.classList.add('active');
}

// ---- Main Menu ----
document.getElementById('btn-new-game')?.addEventListener('click', () => {
  showScreen('game-screen');
  startGame();
});
document.getElementById('btn-how-to-play')?.addEventListener('click', () => {
  showScreen('how-to-play-screen');
});
document.getElementById('btn-back-menu')?.addEventListener('click', () => {
  showScreen('main-menu');
});

// ---- Endgame buttons ----
document.getElementById('btn-play-again')?.addEventListener('click', () => {
  document.getElementById('endgame-overlay')?.classList.add('hidden');
  restartGame();
});
document.getElementById('btn-main-menu-end')?.addEventListener('click', () => {
  document.getElementById('endgame-overlay')?.classList.add('hidden');
  showScreen('main-menu');
});

// ---- Game state ----
let game: Game;
let renderer: Renderer;
let ui: UIManager;
let animFrameId: number;
let currentPlacement: UnitType | null = null;
let gameEnded = false;

function startGame() {
  // Initialize systems
  game = new Game();
  renderer = new Renderer(null);
  ui = new UIManager(game);
  gameEnded = false;
  currentPlacement = null;

  // Show first message
  setTimeout(() => {
    ui.showMessage('DEFCON 5 — Select a unit type from PLACE UNIT panel, then click the globe.', 6000);
  }, 500);

  // Globe click: placement or missile launch
  renderer.onGlobeClick = (lat, lng, button) => {
    const state = game.state;

    if (button === 2) {
      // Right click: launch missile at target
      if (state.defcon === 1 && state.selectedUnit) {
        if (game.launchMissileAt(lat, lng)) {
          ui.showMessage('NUCLEAR MISSILE LAUNCHED');
        }
      }
      return;
    }

    // Left click
    if (currentPlacement && state.phase === 'placement') {
      const ok = game.placeUnit(currentPlacement, lat, lng);
      if (ok) {
        ui.showMessage(`${currentPlacement.toUpperCase()} placed at [${lat.toFixed(1)}, ${lng.toFixed(1)}]`);
      } else {
        ui.showMessage(`Cannot place more ${currentPlacement.toUpperCase()} units`);
      }
    } else if (state.selectedUnit && state.defcon === 1) {
      if (game.launchMissileAt(lat, lng)) {
        ui.showMessage('NUCLEAR MISSILE LAUNCHED');
      }
    } else {
      // Clicking empty globe deselects
      game.deselectAll();
      currentPlacement = null;
    }
  };

  // Unit click: select that unit
  renderer.onUnitClick = (unitId, _button) => {
    const unit = game.state.playerUnits.find(u => u.id === unitId);
    if (unit) {
      game.selectUnit(unitId);
      currentPlacement = null;
      ui.onPlacementSelected?.(null);
      ui.showMessage(`Selected ${unit.type.toUpperCase()} — ${unit.missiles} missiles remaining`);
    }
  };

  // Placement panel callback
  ui.onPlacementSelected = (type) => {
    currentPlacement = type;
    if (type) {
      game.deselectAll();
      ui.showMessage(`Click globe to place ${type.toUpperCase()}`);
    }
  };

  // Keyboard
  const handleKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      game.deselectAll();
      currentPlacement = null;
      ui.onPlacementSelected?.(null);
    }
  };
  window.addEventListener('keydown', handleKey);

  // Start loop
  if (animFrameId) cancelAnimationFrame(animFrameId);
  const loop = (time: number) => {
    game.update(time);

    const state = game.state;

    // Sync renderer
    renderer.syncUnits(state.playerUnits, state.enemyUnits, state.selectedUnit);
    renderer.syncCities(state.cities);
    renderer.syncMissiles(state.missiles);
    renderer.syncExplosions(state.explosions);
    renderer.render(0.016);

    // Update UI
    ui.update(state);

    // Check endgame
    if (state.phase === 'ended' && !gameEnded) {
      gameEnded = true;
      setTimeout(() => ui.showEndgame(state), 1000);
    }

    animFrameId = requestAnimationFrame(loop);
  };
  animFrameId = requestAnimationFrame(loop);
}

function restartGame() {
  if (animFrameId) cancelAnimationFrame(animFrameId);
  renderer?.dispose();
  ui?.resetPlacement();
  gameEnded = false;
  currentPlacement = null;
  startGame();
}
