import { useState, useRef, useEffect, useCallback } from 'react';
import { Game } from './game';
import { GlobeRenderer } from './GlobeRenderer';
import type { GameState, UnitType, ScoringMode, TerritoryId } from './definitions';
import { UNIT_CONFIGS, PLACEMENT_LIMITS, TERRITORIES, TERRITORY_IDS } from './definitions';
import { fmtPop } from './utils';
import { debug } from './debug';

type Screen = 'menu' | 'how-to-play' | 'territory' | 'game';

const DEFCON_COLORS = ['', '#ff0000', '#ff4400', '#ffaa00', '#ffff00', '#00ff41'];

function defconMessage(level: number): string {
  const msgs: Record<number, string> = {
    5: 'PEACE TIME — Place your units',
    4: 'INCREASED READINESS — Radars active, continue placement',
    3: 'ROUND HOUSE — Bombers can launch, placement locked',
    2: 'FAST PACE — Naval combat enabled',
    1: 'GLOBAL THERMONUCLEAR WAR',
  };
  return msgs[level] ?? '';
}

function phaseRestrictions(phase: string): string {
  const msgs: Record<string, string> = {
    'placement': 'PLACE UNITS on your territory',
    'defcon4': 'PLACEMENT + RADAR ACTIVE',
    'defcon3': 'BOMBERS CAN LAUNCH — SILOS CAN DEFEND',
    'defcon2': 'NAVAL COMBAT ENABLED — PREPARE FOR WAR',
    'combat': 'ALL WEAPONS LIVE — GLOBAL THERMONUCLEAR WAR',
  };
  return msgs[phase] ?? '';
}

export function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [scoringMode, setScoringMode] = useState<ScoringMode>('default');
  const [playerTerritory, setPlayerTerritory] = useState<TerritoryId>('north_america');
  const [enemyTerritory, setEnemyTerritory] = useState<TerritoryId>('russia');

  return (
    <div id="app">
      {screen === 'menu' && <MainMenu onNewGame={() => setScreen('territory')} onHowToPlay={() => setScreen('how-to-play')} scoringMode={scoringMode} onScoringMode={setScoringMode} />}
      {screen === 'how-to-play' && <HowToPlay onBack={() => setScreen('menu')} />}
      {screen === 'territory' && (
        <TerritorySelect
          playerTerritory={playerTerritory}
          enemyTerritory={enemyTerritory}
          onPlayerTerritory={setPlayerTerritory}
          onEnemyTerritory={setEnemyTerritory}
          onStart={() => setScreen('game')}
          onBack={() => setScreen('menu')}
        />
      )}
      {screen === 'game' && <GameScreen onMainMenu={() => setScreen('menu')} scoringMode={scoringMode} playerTerritory={playerTerritory} enemyTerritory={enemyTerritory} />}
    </div>
  );
}

// ---- Main Menu ----

const SCORING_DESCRIPTIONS: Record<ScoringMode, string> = {
  default: '+2 per enemy megadeath, -1 per own megadeath',
  genocide: '+1 per enemy megadeath only',
  survivor: 'Start at 100. Lose points for own casualties',
};

function MainMenu({ onNewGame, onHowToPlay, scoringMode, onScoringMode }: {
  onNewGame: () => void;
  onHowToPlay: () => void;
  scoringMode: ScoringMode;
  onScoringMode: (mode: ScoringMode) => void;
}) {
  return (
    <div className="screen active">
      <div className="menu-bg" />
      <div className="menu-content">
        <div className="title-block">
          <div className="title-defcon">DEFCON</div>
          <div className="title-sub">GLOBAL THERMONUCLEAR WAR</div>
          <div className="title-tagline">Everybody Dies.</div>
        </div>
        <div className="scoring-mode-selector">
          <div className="panel-title">SCORING MODE</div>
          <div className="scoring-options">
            {(['default', 'genocide', 'survivor'] as ScoringMode[]).map(mode => (
              <div
                key={mode}
                className={`scoring-opt${scoringMode === mode ? ' active' : ''}`}
                onClick={() => onScoringMode(mode)}
              >
                <div className="scoring-opt-name">{mode.toUpperCase()}</div>
                <div className="scoring-opt-desc">{SCORING_DESCRIPTIONS[mode]}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="menu-buttons">
          <button className="menu-btn" onClick={onNewGame}>NEW GAME</button>
          <button className="menu-btn" onClick={onHowToPlay}>HOW TO PLAY</button>
        </div>
        <div className="menu-footer">
          <span>Inspired by DEFCON by Introversion Software</span>
        </div>
      </div>
    </div>
  );
}

// ---- Territory Selection ----

function TerritorySelect({
  playerTerritory,
  enemyTerritory,
  onPlayerTerritory,
  onEnemyTerritory,
  onStart,
  onBack,
}: {
  playerTerritory: TerritoryId;
  enemyTerritory: TerritoryId;
  onPlayerTerritory: (t: TerritoryId) => void;
  onEnemyTerritory: (t: TerritoryId) => void;
  onStart: () => void;
  onBack: () => void;
}) {
  const playerT = TERRITORIES[playerTerritory];
  const enemyT = TERRITORIES[enemyTerritory];
  const playerPop = playerT.cities.reduce((s, c) => s + c.population, 0);
  const enemyPop = enemyT.cities.reduce((s, c) => s + c.population, 0);

  return (
    <div className="screen active">
      <div className="menu-bg" />
      <div className="menu-content territory-select">
        <div className="title-block">
          <div className="title-defcon" style={{ fontSize: '2.5rem' }}>SELECT TERRITORIES</div>
          <div className="title-sub">Choose your battlefield</div>
        </div>

        <div className="territory-columns">
          <div className="territory-column">
            <div className="territory-column-title" style={{ color: 'var(--player)' }}>YOUR TERRITORY</div>
            {TERRITORY_IDS.map(id => {
              const t = TERRITORIES[id];
              const isSelected = id === playerTerritory;
              const isEnemy = id === enemyTerritory;
              const pop = t.cities.reduce((s, c) => s + c.population, 0);
              return (
                <div
                  key={id}
                  className={`territory-opt${isSelected ? ' active player' : ''}${isEnemy ? ' taken' : ''}`}
                  style={isSelected ? { borderColor: t.color, boxShadow: `0 0 10px ${t.color}44` } : undefined}
                  onClick={() => {
                    if (!isEnemy) onPlayerTerritory(id);
                  }}
                >
                  <div className="territory-name">{t.name}</div>
                  <div className="territory-info">{t.cities.length} cities • {fmtPop(pop)} pop</div>
                </div>
              );
            })}
          </div>

          <div className="territory-vs">
            <div className="vs-label">VS</div>
            <div className="vs-matchup">
              <span style={{ color: playerT.color }}>{playerT.name}</span>
              <span style={{ color: 'var(--yellow)' }}> vs </span>
              <span style={{ color: enemyT.color }}>{enemyT.name}</span>
            </div>
            <div className="vs-pop">
              <div>Your pop: {fmtPop(playerPop)}</div>
              <div>Enemy pop: {fmtPop(enemyPop)}</div>
            </div>
          </div>

          <div className="territory-column">
            <div className="territory-column-title" style={{ color: 'var(--enemy)' }}>ENEMY TERRITORY</div>
            {TERRITORY_IDS.map(id => {
              const t = TERRITORIES[id];
              const isSelected = id === enemyTerritory;
              const isPlayer = id === playerTerritory;
              const pop = t.cities.reduce((s, c) => s + c.population, 0);
              return (
                <div
                  key={id}
                  className={`territory-opt${isSelected ? ' active enemy' : ''}${isPlayer ? ' taken' : ''}`}
                  style={isSelected ? { borderColor: t.color, boxShadow: `0 0 10px ${t.color}44` } : undefined}
                  onClick={() => {
                    if (!isPlayer) onEnemyTerritory(id);
                  }}
                >
                  <div className="territory-name">{t.name}</div>
                  <div className="territory-info">{t.cities.length} cities • {fmtPop(pop)} pop</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="menu-buttons">
          <button className="menu-btn" onClick={onStart}>START GAME</button>
          <button className="menu-btn" onClick={onBack}>BACK</button>
        </div>
      </div>
    </div>
  );
}

// ---- How To Play ----

function HowToPlay({ onBack }: { onBack: () => void }) {
  return (
    <div className="screen active" id="how-to-play-screen">
      <div className="htp-content">
        <h2>HOW TO PLAY</h2>
        <div className="htp-grid">
          <div className="htp-section">
            <h3>OBJECTIVE</h3>
            <p>Annihilate the enemy population while minimizing your own casualties. Score points for enemy cities destroyed. Lose points for your own population killed.</p>
          </div>
          <div className="htp-section">
            <h3>UNITS</h3>
            <ul>
              <li><span className="unit-label navy">FLEET</span> — Naval fleet with nukes. Right-click to launch missiles.</li>
              <li><span className="unit-label silo">SILO</span> — Ground launch site. Click to activate/launch.</li>
              <li><span className="unit-label radar">RADAR</span> — Detects incoming enemy missiles.</li>
              <li><span className="unit-label bomber">BOMBER</span> — Air unit carrying nuclear warheads.</li>
            </ul>
          </div>
          <div className="htp-section">
            <h3>GAME PHASES</h3>
            <ul>
              <li><strong>DEFCON 5-3:</strong> Place your units strategically.</li>
              <li><strong>DEFCON 2:</strong> Position fleets, arm silos.</li>
              <li><strong>DEFCON 1:</strong> Launch nuclear strikes!</li>
            </ul>
          </div>
          <div className="htp-section">
            <h3>CONTROLS</h3>
            <ul>
              <li><strong>Left Click:</strong> Select / Place unit / Launch missile</li>
              <li><strong>Right Click Unit:</strong> Toggle silo mode (ICBM/ABM)</li>
              <li><strong>Right Click Globe:</strong> Deselect / Cancel placement</li>
              <li><strong>Scroll:</strong> Zoom in/out</li>
              <li><strong>Drag:</strong> Pan the globe</li>
              <li><strong>Spacebar / ESC:</strong> Deselect</li>
            </ul>
          </div>
        </div>
        <button className="menu-btn" onClick={onBack}>BACK TO MENU</button>
      </div>
    </div>
  );
}

// ---- Game Screen ----

interface MessageState {
  text: string;
  visible: boolean;
}

function GameScreen({ onMainMenu, scoringMode, playerTerritory, enemyTerritory }: { onMainMenu: () => void; scoringMode: ScoringMode; playerTerritory: TerritoryId; enemyTerritory: TerritoryId }) {
  const gameRef = useRef<Game | null>(null);
  const animRef = useRef<number>(0);
  const msgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [state, setState] = useState<GameState | null>(null);
  const [currentPlacement, setCurrentPlacement] = useState<UnitType | null>(null);
  const [message, setMessage] = useState<MessageState>({ text: '', visible: false });
  const [showEndgame, setShowEndgame] = useState(false);

  // Refs for latest values in callbacks
  const placementRef = useRef(currentPlacement);
  placementRef.current = currentPlacement;
  const endgameShownRef = useRef(false);

  const showMsg = useCallback((text: string, duration = 3000) => {
    setMessage({ text, visible: true });
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => {
      setMessage(m => ({ ...m, visible: false }));
    }, duration);
  }, []);

  // Initialize game + loop
  useEffect(() => {
    const game = new Game(scoringMode, playerTerritory, enemyTerritory);
    gameRef.current = game;
    (window as any).__game = game;
    endgameShownRef.current = false;

    // Initial message
    setTimeout(() => {
      showMsg('DEFCON 5 — Select a unit type from PLACE UNIT panel, then click the globe.', 6000);
    }, 500);

    let lastRenderTime = 0;
    const RENDER_INTERVAL = 100; // ~10fps for React UI updates (game logic runs at full speed)
    // Track previous counts to avoid unnecessary re-renders
    let prevKey = '';

    const loop = (time: number) => {
      const currentGame = gameRef.current;
      if (!currentGame) return;
      currentGame.update(time);

      // Throttle React state updates to reduce re-renders
      if (time - lastRenderTime >= RENDER_INTERVAL) {
        lastRenderTime = time;
        const s = currentGame.state;

        // Build a change key from volatile data — skip render if nothing changed
        const flyingCount = s.missiles.filter(m => m.state === 'flying').length;
        const key = `${s.defcon}|${s.phase}|${s.playerUnits.length}|${s.enemyUnits.length}|${flyingCount}|${s.explosions.length}|${s.selectedUnit}|${s.gameSpeed}|${Math.round(s.gameTime)}|${Math.round(s.playerScore*10)}|${Math.round(s.enemyScore*10)}|${s.victoryCountdown > 0 ? Math.round(s.victoryCountdown) : 0}`;
        if (key === prevKey) {
          animRef.current = requestAnimationFrame(loop);
          return;
        }
        prevKey = key;

        // Debug snapshot (already throttled internally)
        debug.snapshot(s);

        // Create snapshot with new array refs for React
        setState({
          ...s,
          playerUnits: [...s.playerUnits],
          enemyUnits: [...s.enemyUnits],
          missiles: [...s.missiles],
          explosions: [...s.explosions],
          cities: [...s.cities],
        });

        if (s.phase === 'ended' && !endgameShownRef.current) {
          endgameShownRef.current = true;
          setTimeout(() => setShowEndgame(true), 1000);
        }
      }

      animRef.current = requestAnimationFrame(loop);
    };
    animRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animRef.current);
    };
  }, [showMsg, scoringMode, playerTerritory, enemyTerritory]);

  // Prevent wheel events on HUD from causing browser zoom — let globe handle zoom
  useEffect(() => {
    const hudEl = document.getElementById('hud');
    if (!hudEl) return;
    const prevent = (e: WheelEvent) => {
      e.preventDefault();
    };
    hudEl.addEventListener('wheel', prevent, { passive: false });
    // Also prevent Ctrl+wheel browser zoom globally in game
    const preventBrowserZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    window.addEventListener('wheel', preventBrowserZoom, { passive: false });
    return () => {
      hudEl.removeEventListener('wheel', prevent);
      window.removeEventListener('wheel', preventBrowserZoom);
    };
  }, []);

  // Keyboard handler
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        gameRef.current?.deselectAll();
        setCurrentPlacement(null);
      }
      if (e.key === '1') gameRef.current?.setSpeed(1);
      if (e.key === '2') gameRef.current?.setSpeed(4);
      if (e.key === '3') gameRef.current?.setSpeed(10);
      if (e.key === '4') gameRef.current?.setSpeed(20);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Globe click handler — matches real DEFCON controls:
  // Left-click: place unit, select unit, launch missile (at DEFCON 1)
  // Right-click on unit: toggle mode (handled in handleUnitClick)
  // Right-click on globe: deselect
  // Spacebar: deselect
  const handleGlobeClick = useCallback((lat: number, lng: number, button: number) => {
    const game = gameRef.current;
    if (!game) return;
    const s = game.state;

    // Right-click on globe: deselect (like real DEFCON)
    if (button === 2) {
      game.deselectAll();
      setCurrentPlacement(null);
      return;
    }

    // Left click — priority order:
    // 1. Placement mode: try to place unit
    // 2. Unit selected at DEFCON 1: launch missile at target
    // 3. Otherwise: deselect

    const placement = placementRef.current;
    if (placement && (s.phase === 'placement' || s.phase === 'defcon4')) {
      const result = game.placeUnit(placement, lat, lng);
      if (result === true) {
        showMsg(`${placement.toUpperCase()} placed at [${lat.toFixed(1)}, ${lng.toFixed(1)}]`);
        // Check if we've hit the limit for this type
        const placed = s.playerUnits.filter(u => u.type === placement).length + 1;
        const max = PLACEMENT_LIMITS[placement];
        if (placed >= max) {
          setCurrentPlacement(null);
          showMsg(`${placement.toUpperCase()} — all ${max} placed`);
        }
      } else if (typeof result === 'string') {
        showMsg(result);
        // Don't clear placement — let user try again
      } else {
        showMsg(`Cannot place more ${placement.toUpperCase()} units`);
        setCurrentPlacement(null);
      }
    } else if (s.selectedUnit) {
      const selUnit = s.playerUnits.find(u => u.id === s.selectedUnit);
      if (!selUnit) return;

      // DEFCON 1: launch missiles from silos/subs
      if (s.defcon === 1 && selUnit.missiles > 0) {
        if (game.launchMissileAt(lat, lng)) {
          showMsg('NUCLEAR MISSILE LAUNCHED');
        } else if (selUnit.type === 'silo' && selUnit.mode === 'defense') {
          showMsg('SILO IN ABM DEFENSE MODE — Right-click silo to switch to ICBM');
        } else if (selUnit.type === 'submarine' && selUnit.sonarMode !== 'launch') {
          showMsg('SUB NOT IN LAUNCH MODE — Right-click to cycle mode');
        } else if (selUnit.type === 'silo' && selUnit.lastLaunchTime) {
          const remaining = 8 - (s.gameTime - selUnit.lastLaunchTime);
          if (remaining > 0) showMsg(`SILO RELOADING — ${Math.ceil(remaining)}s`);
        }
        return;
      }

      // Naval unit movement (select naval unit, click ocean)
      if (['submarine', 'battleship', 'carrier'].includes(selUnit.type)) {
        if (game.moveNavalUnit(selUnit.id, lat, lng)) {
          showMsg(`MOVING TO [${lat.toFixed(1)}, ${lng.toFixed(1)}]`);
          return;
        }
      }

      // Nothing else to do — deselect
      game.deselectAll();
      setCurrentPlacement(null);
    } else {
      // Click on empty globe: deselect
      game.deselectAll();
      setCurrentPlacement(null);
    }
  }, [showMsg]);

  // Unit click handler
  const handleUnitClick = useCallback((unitId: string, button: number) => {
    const game = gameRef.current;
    if (!game) return;
    const unit = game.state.playerUnits.find(u => u.id === unitId);
    if (unit) {
      // Right-click on silo toggles mode
      if (unit.type === 'silo' && button === 2) {
        game.toggleSiloMode(unitId);
        const newMode = unit.mode === 'launch' ? 'defense' : 'launch';
        showMsg(`SILO MODE: ${newMode === 'launch' ? 'ICBM LAUNCH' : 'ABM DEFENSE'}`);
        return;
      }
      // Right-click on submarine cycles sonar mode
      if (unit.type === 'submarine' && button === 2) {
        const mode = game.cycleSubMode(unitId);
        if (mode) {
          const modeLabels: Record<string, string> = { passive: 'PASSIVE SONAR', active: 'ACTIVE SONAR', launch: 'MRBM LAUNCH' };
          showMsg(`SUB MODE: ${modeLabels[mode] ?? mode.toUpperCase()}`);
        }
        return;
      }
      game.selectUnit(unitId);
      setCurrentPlacement(null);
      if (unit.type === 'silo' && unit.mode === 'launch' && game.state.defcon === 1) {
        showMsg(`SELECT TARGET — ${unit.missiles} missiles remaining`);
      } else if (unit.type === 'silo') {
        const modeStr = unit.mode === 'launch' ? 'ICBM' : 'ABM';
        showMsg(`Selected SILO [${modeStr}] — ${unit.missiles} missiles remaining`);
      } else if (unit.type === 'submarine') {
        const modeLabels: Record<string, string> = { passive: 'PASSIVE', active: 'ACTIVE', launch: 'LAUNCH' };
        const modeStr = modeLabels[unit.sonarMode ?? 'passive'] ?? 'PASSIVE';
        showMsg(`Selected SUB [${modeStr}] — ${unit.missiles} MRBMs remaining`);
      } else {
        showMsg(`Selected ${unit.type.toUpperCase()} — ${unit.missiles} missiles remaining`);
      }
    }
  }, [showMsg]);

  // Placement selection handler
  const handlePlacement = useCallback((type: UnitType) => {
    setCurrentPlacement(prev => {
      const next = prev === type ? null : type;
      if (next) {
        gameRef.current?.deselectAll();
        showMsg(`Click globe to place ${next.toUpperCase()}`);
      }
      return next;
    });
  }, [showMsg]);

  // Action handlers
  const handleAdvanceDefcon = useCallback(() => {
    const game = gameRef.current;
    if (!game) return;
    if (game.state.defcon > 1) {
      game.advanceDefcon();
      showMsg(`DEFCON ${game.state.defcon} — ${defconMessage(game.state.defcon)}`);
    }
  }, [showMsg]);

  const handleLaunchAll = useCallback(() => {
    const game = gameRef.current;
    if (!game) return;
    if (game.state.defcon === 1) {
      game.launchAllMissiles();
      showMsg('GLOBAL THERMONUCLEAR LAUNCH SEQUENCE INITIATED');
    } else {
      showMsg('CANNOT LAUNCH — DEFCON 1 REQUIRED');
    }
  }, [showMsg]);

  const handleEndGame = useCallback(() => {
    gameRef.current?.endGame();
  }, []);

  const handlePlayAgain = useCallback(() => {
    setShowEndgame(false);
    endgameShownRef.current = false;
    const game = new Game(scoringMode, playerTerritory, enemyTerritory);
    gameRef.current = game;
    (window as any).__game = game;
    setCurrentPlacement(null);
    showMsg('DEFCON 5 — Select a unit type from PLACE UNIT panel, then click the globe.', 6000);
  }, [showMsg, scoringMode, playerTerritory, enemyTerritory]);

  if (!state) return null;

  const netScore = Math.round((state.playerScore - state.enemyScore) * 10);
  const missileCount = state.playerUnits.reduce((s, u) => s + u.missiles, 0);
  const nukesInAir = state.missiles.filter(m => m.state === 'flying').length;

  return (
    <div className="screen active" id="game-screen">
      <GlobeRenderer
        playerUnits={state.playerUnits}
        enemyUnits={state.enemyUnits}
        selectedUnit={state.selectedUnit}
        cities={state.cities}
        missiles={state.missiles}
        explosions={state.explosions}
        onGlobeClick={handleGlobeClick}
        onUnitClick={handleUnitClick}
        placementMode={currentPlacement !== null}
        playerTerritory={playerTerritory}
        enemyTerritory={enemyTerritory}
      />

      {/* HUD */}
      <div id="hud">
        <div id="hud-left">
          {/* DEFCON display */}
          <div id="defcon-display">
            <div className="defcon-label">DEFCON</div>
            <div
              id="defcon-number"
              style={{
                color: DEFCON_COLORS[state.defcon],
                textShadow: `0 0 20px ${DEFCON_COLORS[state.defcon]}, 0 0 40px ${DEFCON_COLORS[state.defcon]}66`,
              }}
            >
              {state.defcon}
            </div>
            <div id="defcon-timer">
              {state.victoryCountdown > 0
                ? `VICTORY IN: ${Math.floor(state.victoryCountdown / 60)}:${String(Math.ceil(state.victoryCountdown % 60)).padStart(2, '0')}`
                : state.defcon > 1 && state.defconTimer > 0
                ? `NEXT: ${Math.floor(state.defconTimer / 60)}:${String(Math.ceil(state.defconTimer % 60)).padStart(2, '0')}`
                : state.defcon === 1 ? 'GLOBAL THERMONUCLEAR WAR' : ''}
            </div>
            <div id="phase-info">{phaseRestrictions(state.phase)}</div>
          </div>

          {/* Score panel */}
          <div id="score-panel">
            <div className="score-row">
              <span className="score-label">ENEMY MEGADEATHS</span>
              <span className="score-val player-score">{fmtPop(state.playerScore)}</span>
            </div>
            <div className="score-row">
              <span className="score-label">YOUR MEGADEATHS</span>
              <span className="score-val enemy-score">{fmtPop(state.enemyScore)}</span>
            </div>
            <div className="score-row">
              <span className="score-label">SCORE</span>
              <span className="score-val" style={{ color: netScore >= 0 ? 'var(--green)' : 'var(--red)' }}>
                {netScore >= 0 ? '+' : ''}{netScore}
              </span>
            </div>
          </div>
        </div>

        {/* Top message */}
        <div id="hud-top">
          <div id="game-message" className={message.visible ? 'visible' : ''}>
            {message.text}
          </div>
        </div>

        {/* Right panel */}
        <div id="hud-right">
          {/* Unit panel */}
          <div id="unit-panel">
            <div className="panel-title">UNITS</div>
            <div id="unit-list">
              {(['silo', 'radar', 'airbase', 'submarine', 'battleship', 'carrier', 'bomber', 'fighter'] as UnitType[]).map(type => {
                const units = state.playerUnits.filter(u => u.type === type);
                if (units.length === 0 && (type === 'bomber' || type === 'fighter' || type === 'fleet')) return null;
                const cfg = UNIT_CONFIGS[type];
                const totalMissiles = units.reduce((s, u) => s + u.missiles, 0);
                const alive = units.filter(u => u.state !== 'destroyed').length;
                const selected = units.some(u => u.id === state.selectedUnit);

                return (
                  <div key={type}>
                    <div
                      className={`unit-item${units.length === 0 ? ' depleted' : ''}${selected ? ' selected' : ''}`}
                      onClick={() => {
                        const liveUnit = units.find(u => u.state !== 'destroyed');
                        if (liveUnit) {
                          gameRef.current?.selectUnit(liveUnit.id);
                          setCurrentPlacement(null);
                          if (liveUnit.type === 'silo' && liveUnit.mode === 'launch' && state.defcon === 1) {
                            showMsg('SELECT TARGET');
                          } else {
                            showMsg(`Selected ${cfg.label}`);
                          }
                        }
                      }}
                    >
                      <span className="unit-icon">{cfg.icon}</span>
                      <span className="unit-name">{cfg.label}</span>
                      <span className="unit-count">{alive}/{units.length}{totalMissiles > 0 ? ` • 🚀${totalMissiles}` : ''}</span>
                    </div>
                    {/* Silo mode toggle — available from DEFCON 3+ */}
                    {type === 'silo' && units.length > 0 && state.defcon <= 3 && (
                      <div className="silo-mode-controls">
                        {units.filter(u => u.state !== 'destroyed').map((silo, i) => {
                          const switching = silo.switchingUntil && silo.switchingUntil > state.gameTime;
                          const switchRemaining = switching ? Math.ceil((silo.switchingUntil! - state.gameTime)) : 0;
                          return (
                          <div
                            key={silo.id}
                            className={`silo-mode-btn ${switching ? 'mode-switching' : silo.mode === 'launch' ? 'mode-launch' : 'mode-defense'}${silo.id === state.selectedUnit ? ' active' : ''}`}
                            onClick={() => {
                              if (switching) {
                                showMsg(`SILO ${i+1}: SWITCHING — ${switchRemaining}s remaining`);
                                return;
                              }
                              gameRef.current?.toggleSiloMode(silo.id);
                              showMsg(`SILO ${i+1}: SWITCHING TO ${silo.mode === 'launch' ? 'ABM DEFENSE' : 'ICBM LAUNCH'} (15s)`);
                            }}
                          >
                            S{i+1}: {switching ? `SWITCHING ${switchRemaining}s` : silo.mode === 'launch' ? 'ICBM' : 'ABM'} ({silo.missiles})
                          </div>
                          );
                        })}
                      </div>
                    )}
                    {/* Airbase/Carrier launch controls */}
                    {(type === 'airbase' || type === 'carrier') && units.length > 0 && state.defcon <= 3 && (
                      <div className="silo-mode-controls">
                        {units.filter(u => u.state !== 'destroyed').map((base, i) => {
                          const maxB = type === 'airbase' ? 5 : 5;
                          const maxF = 5;
                          const prefix = type === 'airbase' ? 'A' : 'C';
                          return (
                            <div key={base.id} style={{ display: 'flex', gap: '2px', flexDirection: 'column' }}>
                              <div
                                className={`silo-mode-btn mode-launch${base.id === state.selectedUnit ? ' active' : ''}`}
                                onClick={() => {
                                  gameRef.current?.launchBomberFrom(base.id);
                                  showMsg(`BOMBER LAUNCHED from ${cfg.label} ${i+1}`);
                                }}
                              >
                                {prefix}{i+1}: BOMBER ({(base.bombersLaunched ?? 0)}/{maxB})
                              </div>
                              <div
                                className={`silo-mode-btn mode-defense${base.id === state.selectedUnit ? ' active' : ''}`}
                                onClick={() => {
                                  gameRef.current?.launchFighterFrom(base.id);
                                  showMsg(`FIGHTER LAUNCHED from ${cfg.label} ${i+1}`);
                                }}
                              >
                                {prefix}{i+1}: FIGHTER ({(base.fightersLaunched ?? 0)}/{maxF})
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Placement panel */}
          {(state.phase === 'placement' || state.phase === 'defcon4') && (
            <div id="placement-panel">
              <div className="panel-title">PLACE UNIT</div>
              <div id="placement-options">
                {(['silo', 'radar', 'airbase', 'submarine', 'battleship', 'carrier'] as UnitType[]).map(type => {
                  const cfg = UNIT_CONFIGS[type];
                  const placed = state.playerUnits.filter(u => u.type === type).length;
                  const max = PLACEMENT_LIMITS[type];
                  const full = placed >= max;

                  return (
                    <div
                      key={type}
                      className={`place-opt${currentPlacement === type ? ' active' : ''}`}
                      style={full ? { opacity: 0.4 } : undefined}
                      onClick={() => {
                        if (full) {
                          showMsg(`MAX ${cfg.label} UNITS PLACED`);
                          return;
                        }
                        handlePlacement(type);
                      }}
                    >
                      {cfg.icon} {cfg.label}
                      <span style={{ color: 'var(--green-dim)', marginLeft: 'auto' }}>{placed}/{max}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Bottom HUD */}
        <div id="hud-bottom">
          <div id="speed-controls">
            {[1, 4, 10, 20].map(s => (
              <button
                key={s}
                className={`speed-btn${state.gameSpeed === s ? ' active' : ''}`}
                onClick={() => { gameRef.current?.setSpeed(s); }}
              >
                {s}x
              </button>
            ))}
          </div>
          <div id="missile-counts">
            <span>MISSILES: <span>{missileCount}</span></span>
            <span>NUKES IN AIR: <span>{nukesInAir}</span></span>
          </div>
          <div id="bottom-actions">
            <button
              className="action-btn"
              disabled={state.defcon <= 1 || state.phase === 'ended'}
              onClick={handleAdvanceDefcon}
            >
              ADVANCE DEFCON
            </button>
            <button
              className="action-btn danger"
              disabled={state.defcon > 1 || state.phase === 'ended'}
              onClick={handleLaunchAll}
            >
              LAUNCH ALL
            </button>
            <button className="action-btn" onClick={handleEndGame}>END GAME</button>
          </div>
        </div>
      </div>

      {/* Endgame overlay */}
      {showEndgame && (
        <EndgameOverlay
          state={state}
          onPlayAgain={handlePlayAgain}
          onMainMenu={() => { setShowEndgame(false); onMainMenu(); }}
        />
      )}
    </div>
  );
}

// ---- Endgame Overlay ----

function EndgameOverlay({
  state,
  onPlayAgain,
  onMainMenu,
}: {
  state: GameState;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}) {
  const won = state.playerScore > state.enemyScore;
  const tied = Math.abs(state.playerScore - state.enemyScore) < 0.5;
  const title = tied ? 'MUTUAL ASSURED DESTRUCTION' : won ? 'PYRRHIC VICTORY' : 'DEFEAT';
  const titleColor = tied ? 'var(--yellow)' : won ? 'var(--green)' : 'var(--red)';

  const playerCities = state.cities.filter(c => c.faction === 'player');
  const enemyCities = state.cities.filter(c => c.faction === 'enemy');
  const survivingPlayerCities = playerCities.filter(c => c.alive).length;
  const survivingEnemyCities = enemyCities.filter(c => c.alive).length;
  const netScore = Math.round(state.playerScore - state.enemyScore);

  // Calculate total megadeaths
  const enemyMegadeaths = state.totalEnemyPop - enemyCities.reduce((s, c) => s + c.population, 0);
  const playerMegadeaths = state.totalPlayerPop - playerCities.reduce((s, c) => s + c.population, 0);

  return (
    <div id="endgame-overlay">
      <div id="endgame-panel">
        <div id="endgame-title" style={{ color: titleColor }}>{title}</div>
        <div className="endgame-subtitle">EVERYBODY DIES</div>
        <div id="endgame-stats">
          <div className="stat-row"><span className="stat-label">ENEMY MEGADEATHS</span><span className="stat-val red">{fmtPop(enemyMegadeaths)}</span></div>
          <div className="stat-row"><span className="stat-label">YOUR MEGADEATHS</span><span className="stat-val red">{fmtPop(playerMegadeaths)}</span></div>
          <div className="stat-row"><span className="stat-label">SCORING MODE</span><span className="stat-val" style={{ color: 'var(--yellow)' }}>{state.scoringMode.toUpperCase()}</span></div>
          <div className="stat-row"><span className="stat-label">FINAL SCORE</span><span className="stat-val" style={{ color: netScore >= 0 ? 'var(--green)' : 'var(--red)' }}>{netScore >= 0 ? '+' : ''}{netScore}</span></div>
          <div className="stat-row"><span className="stat-label">YOUR CITIES</span><span className="stat-val">{survivingPlayerCities}/{playerCities.length}</span></div>
          <div className="stat-row"><span className="stat-label">ENEMY CITIES</span><span className="stat-val">{survivingEnemyCities}/{enemyCities.length}</span></div>
          <div className="stat-row"><span className="stat-label">WAR DURATION</span><span className="stat-val">{Math.floor(state.gameTime / 60)}m {Math.round(state.gameTime % 60)}s</span></div>
        </div>
        {/* Per-city casualty breakdown */}
        <div id="endgame-cities">
          <div className="city-breakdown">
            <div className="breakdown-title" style={{ color: 'var(--player)' }}>YOUR CITIES</div>
            {playerCities.map(c => (
              <div key={c.id} className="city-row">
                <span className={`city-name ${c.alive ? '' : 'city-dead'}`}>{c.name}</span>
                <span className="city-status">{c.alive ? `${fmtPop(c.population)} surviving` : 'DESTROYED'}</span>
              </div>
            ))}
          </div>
          <div className="city-breakdown">
            <div className="breakdown-title" style={{ color: 'var(--enemy)' }}>ENEMY CITIES</div>
            {enemyCities.map(c => (
              <div key={c.id} className="city-row">
                <span className={`city-name ${c.alive ? '' : 'city-dead'}`}>{c.name}</span>
                <span className="city-status">{c.alive ? `${fmtPop(c.population)} surviving` : 'DESTROYED'}</span>
              </div>
            ))}
          </div>
        </div>
        <button className="menu-btn" onClick={onPlayAgain}>PLAY AGAIN</button>
        <button className="menu-btn" onClick={onMainMenu}>MAIN MENU</button>
      </div>
    </div>
  );
}
