
import type { Game } from './game';
import type { GameState, UnitType } from './definitions';
import { UNIT_CONFIGS, PLACEMENT_LIMITS } from './definitions';
import { fmtPop } from './utils';

export class UIManager {
  private game: Game;
  private messageTimer: ReturnType<typeof setTimeout> | null = null;
  private defconColors = ['', '#ff0000', '#ff4400', '#ffaa00', '#ffff00', '#00ff41'];
  private selectedPlacement: UnitType | null = null;

  // Callbacks
  public onPlacementSelected?: (type: UnitType | null) => void;

  constructor(game: Game) {
    this.game = game;
    this.bindButtons();
  }

  private bindButtons(): void {
    document.getElementById('btn-advance-defcon')?.addEventListener('click', () => {
      const s = this.game.state;
      if (s.defcon > 1) {
        this.game.advanceDefcon();
        this.showMessage(`⚠️ DEFCON ${s.defcon} — ${this.getDefconMessage(s.defcon)}`);
      }
    });

    document.getElementById('btn-launch-all')?.addEventListener('click', () => {
      if (this.game.state.defcon === 1) {
        this.game.launchAllMissiles();
        this.showMessage('🚀 GLOBAL THERMONUCLEAR LAUNCH SEQUENCE INITIATED');
      } else {
        this.showMessage('⚠️ CANNOT LAUNCH — DEFCON 1 REQUIRED');
      }
    });

    document.getElementById('btn-end-game')?.addEventListener('click', () => {
      this.game.endGame();
    });
  }

  private getDefconMessage(level: number): string {
    const msgs: Record<number, string> = {
      5: 'PEACE TIME',
      4: 'INCREASED MILITARY READINESS',
      3: 'AIR FORCE READY',
      2: 'ARMED AND READY',
      1: 'GLOBAL THERMONUCLEAR WAR',
    };
    return msgs[level] ?? '';
  }

  public update(state: GameState): void {
    this.updateDefconDisplay(state);
    this.updateScores(state);
    this.updateUnitPanel(state);
    this.updatePlacementPanel(state);
    this.updateMissileCounts(state);
    this.updateButtonStates(state);
  }

  private updateDefconDisplay(state: GameState): void {
    const numEl = document.getElementById('defcon-number');
    const timerEl = document.getElementById('defcon-timer');
    if (numEl) {
      numEl.textContent = String(state.defcon);
      numEl.style.color = this.defconColors[state.defcon] ?? '#ff0000';
      numEl.style.textShadow = `0 0 20px ${this.defconColors[state.defcon]}, 0 0 40px ${this.defconColors[state.defcon]}66`;
    }
    if (timerEl) {
      if (state.defcon > 1 && state.defconTimer > 0) {
        timerEl.textContent = `AUTO: ${Math.ceil(state.defconTimer)}s`;
      } else {
        timerEl.textContent = state.defcon === 1 ? 'WAR' : '';
      }
    }
  }

  private updateScores(state: GameState): void {
    const ep = document.getElementById('score-enemy');
    const op = document.getElementById('score-own');
    const net = document.getElementById('score-net');
    if (ep) ep.textContent = fmtPop(state.playerScore);
    if (op) op.textContent = fmtPop(state.enemyScore);
    if (net) {
      const netScore = Math.round((state.playerScore - state.enemyScore) * 10);
      net.textContent = (netScore >= 0 ? '+' : '') + netScore;
      net.style.color = netScore >= 0 ? 'var(--green)' : 'var(--red)';
    }
  }

  private updateUnitPanel(state: GameState): void {
    const list = document.getElementById('unit-list');
    if (!list) return;
    list.innerHTML = '';

    const unitTypes: UnitType[] = ['silo', 'fleet', 'radar', 'bomber'];
    for (const type of unitTypes) {
      const units = state.playerUnits.filter(u => u.type === type);
      const cfg = UNIT_CONFIGS[type];

      const item = document.createElement('div');
      item.className = 'unit-item';
      if (units.length === 0) item.classList.add('depleted');

      const totalMissiles = units.reduce((s, u) => s + u.missiles, 0);
      const alive = units.filter(u => u.state !== 'destroyed').length;
      const selected = units.some(u => u.id === state.selectedUnit);
      if (selected) item.classList.add('selected');

      item.innerHTML = `
        <span class="unit-icon">${cfg.icon}</span>
        <span class="unit-name">${cfg.label}</span>
        <span class="unit-count">${alive}/${units.length} • 🚀${totalMissiles}</span>
      `;

      if (units.length > 0) {
        item.addEventListener('click', () => {
          const liveUnit = units.find(u => u.state !== 'destroyed');
          if (liveUnit) {
            this.game.selectUnit(liveUnit.id);
            this.showMessage(`Selected ${cfg.label}`);
          }
        });
      }
      list.appendChild(item);
    }
  }

  private updatePlacementPanel(state: GameState): void {
    const panel = document.getElementById('placement-panel');
    const opts = document.getElementById('placement-options');
    if (!panel || !opts) return;

    if (state.phase !== 'placement') {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');
    opts.innerHTML = '';

    const unitTypes: UnitType[] = ['silo', 'fleet', 'radar', 'bomber'];
    for (const type of unitTypes) {
      const cfg = UNIT_CONFIGS[type];
      const placed = state.playerUnits.filter(u => u.type === type).length;
      const max = PLACEMENT_LIMITS[type];

      const opt = document.createElement('div');
      opt.className = 'place-opt';
      if (this.selectedPlacement === type) opt.classList.add('active');
      if (placed >= max) opt.style.opacity = '0.4';

      opt.innerHTML = `${cfg.icon} ${cfg.label} <span style="color:var(--green-dim);margin-left:auto">${placed}/${max}</span>`;
      opt.addEventListener('click', () => {
        if (placed >= max) {
          this.showMessage(`⚠️ MAX ${cfg.label} UNITS PLACED`);
          return;
        }
        this.selectedPlacement = this.selectedPlacement === type ? null : type;
        this.onPlacementSelected?.(this.selectedPlacement);
        this.updatePlacementPanel(state);
      });
      opts.appendChild(opt);
    }
  }

  private updateMissileCounts(state: GameState): void {
    const mc = document.getElementById('missile-count');
    const nia = document.getElementById('nukes-in-air');
    if (mc) mc.textContent = String(this.game.getPlayerMissileCount());
    if (nia) nia.textContent = String(this.game.getNukesInAir());
  }

  private updateButtonStates(state: GameState): void {
    const advBtn = document.getElementById('btn-advance-defcon') as HTMLButtonElement;
    const launchBtn = document.getElementById('btn-launch-all') as HTMLButtonElement;
    if (advBtn) advBtn.disabled = state.defcon <= 1 || state.phase === 'ended';
    if (launchBtn) launchBtn.disabled = state.defcon > 1 || state.phase === 'ended';
  }

  public showMessage(msg: string, duration = 3000): void {
    const el = document.getElementById('game-message');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, duration);
  }

  public showEndgame(state: GameState): void {
    const overlay = document.getElementById('endgame-overlay');
    const title = document.getElementById('endgame-title');
    const stats = document.getElementById('endgame-stats');
    if (!overlay || !title || !stats) return;

    const won = state.playerScore > state.enemyScore;
    const tied = state.playerScore === state.enemyScore;

    title.textContent = tied ? 'STALEMATE' : won ? 'PYRRHIC VICTORY' : 'DEFEAT';
    title.style.color = tied ? 'var(--yellow)' : won ? 'var(--green)' : 'var(--red)';

    const survivingPlayerCities = state.cities.filter(c => c.faction === 'player' && c.alive).length;
    const survivingEnemyCities = state.cities.filter(c => c.faction === 'enemy' && c.alive).length;
    const totalPlayerCities = state.cities.filter(c => c.faction === 'player').length;
    const totalEnemyCities = state.cities.filter(c => c.faction === 'enemy').length;
    const netScore = Math.round((state.playerScore - state.enemyScore) * 10);

    stats.innerHTML = `
      <div class="stat-row"><span class="stat-label">ENEMY CASUALTIES</span><span class="stat-val red">${fmtPop(state.playerScore)}</span></div>
      <div class="stat-row"><span class="stat-label">YOUR CASUALTIES</span><span class="stat-val red">${fmtPop(state.enemyScore)}</span></div>
      <div class="stat-row"><span class="stat-label">NET SCORE</span><span class="stat-val ${netScore >= 0 ? '' : 'red'}">${netScore >= 0 ? '+' : ''}${netScore}</span></div>
      <div class="stat-row"><span class="stat-label">YOUR CITIES SURVIVING</span><span class="stat-val">${survivingPlayerCities}/${totalPlayerCities}</span></div>
      <div class="stat-row"><span class="stat-label">ENEMY CITIES SURVIVING</span><span class="stat-val">${survivingEnemyCities}/${totalEnemyCities}</span></div>
      <div class="stat-row"><span class="stat-label">WAR DURATION</span><span class="stat-val">${Math.round(state.gameTime)}s</span></div>
    `;

    overlay.classList.remove('hidden');
  }

  public resetPlacement(): void {
    this.selectedPlacement = null;
    this.onPlacementSelected?.(null);
  }
}
