// Advanced debug/logging system for DEFCON web clone
// Access via window.__DEFCON in browser console or Playwright evaluate

import type { GameState, Missile, GameUnit, Explosion } from './definitions';

export interface DebugSnapshot {
  timestamp: number;
  gameTime: number;
  defcon: number;
  phase: string;
  gameSpeed: number;
  missiles: {
    total: number;
    flying: number;
    exploded: number;
    intercepted: number;
    nukes: number;
    abms: number;
    details: Array<{
      id: string;
      faction: string;
      from: [number, number];
      to: [number, number];
      progress: number;
      state: string;
      isNuke: boolean;
    }>;
  };
  units: {
    playerTotal: number;
    playerAlive: number;
    playerMissiles: number;
    enemyTotal: number;
    enemyAlive: number;
    enemyMissiles: number;
    details: Array<{
      id: string;
      type: string;
      faction: string;
      lat: number;
      lng: number;
      state: string;
      hp: number;
      maxHp: number;
      missiles: number;
      mode?: string;
      stealthed?: boolean;
      sonarMode?: string;
    }>;
  };
  explosions: {
    total: number;
    details: Array<{
      lat: number;
      lng: number;
      faction: string;
      radius: number;
      maxRadius: number;
      age: number;
    }>;
  };
  cities: {
    playerAlive: number;
    playerTotal: number;
    enemyAlive: number;
    enemyTotal: number;
    playerPop: number;
    enemyPop: number;
  };
  scores: {
    player: number;
    enemy: number;
    net: number;
  };
  rendering: {
    arcCount: number;
    arcData: Array<{
      id: string;
      startLat: number;
      startLng: number;
      endLat: number;
      endLng: number;
      faction: string;
      isNuke: boolean;
      altitude: number | string;
    }>;
    ringCount: number;
    unitMarkerCount: number;
    visibleEnemyCount: number;
  };
}

export interface DebugEvent {
  time: number;
  gameTime: number;
  category: 'missile' | 'unit' | 'combat' | 'defcon' | 'render' | 'ai' | 'abm';
  message: string;
  data?: any;
}

class DebugSystem {
  public enabled = true;
  public logToConsole = false; // set true for verbose console logging
  public events: DebugEvent[] = [];
  public maxEvents = 500;
  public lastSnapshot: DebugSnapshot | null = null;
  private frameCount = 0;
  private lastSnapshotTime = 0;
  private snapshotInterval = 500; // ms between auto snapshots

  log(category: DebugEvent['category'], message: string, data?: any): void {
    if (!this.enabled) return;
    const event: DebugEvent = {
      time: Date.now(),
      gameTime: this.lastSnapshot?.gameTime ?? 0,
      category,
      message,
      data,
    };
    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }
    if (this.logToConsole) {
      console.log(`[DEFCON:${category}] ${message}`, data ?? '');
    }
  }

  snapshot(state: GameState, renderData?: { arcData?: any[]; visibleEnemyCount?: number }): DebugSnapshot {
    this.frameCount++;
    const now = Date.now();
    if (now - this.lastSnapshotTime < this.snapshotInterval && this.lastSnapshot) {
      return this.lastSnapshot;
    }
    this.lastSnapshotTime = now;

    const flyingMissiles = state.missiles.filter(m => m.state === 'flying');
    const nukeMissiles = state.missiles.filter(m => m.isNuke);
    const abmMissiles = state.missiles.filter(m => !m.isNuke);

    const playerUnits = state.playerUnits;
    const enemyUnits = state.enemyUnits;
    const playerAliveUnits = playerUnits.filter(u => u.state !== 'destroyed');
    const enemyAliveUnits = enemyUnits.filter(u => u.state !== 'destroyed');

    const playerCities = state.cities.filter(c => c.faction === 'player');
    const enemyCities = state.cities.filter(c => c.faction === 'enemy');

    const snap: DebugSnapshot = {
      timestamp: now,
      gameTime: state.gameTime,
      defcon: state.defcon,
      phase: state.phase,
      gameSpeed: state.gameSpeed,
      missiles: {
        total: state.missiles.length,
        flying: flyingMissiles.length,
        exploded: state.missiles.filter(m => m.state === 'exploded').length,
        intercepted: state.missiles.filter(m => m.state === 'intercepted').length,
        nukes: nukeMissiles.length,
        abms: abmMissiles.length,
        details: state.missiles.map(m => ({
          id: m.id,
          faction: m.faction,
          from: [m.fromLat, m.fromLng] as [number, number],
          to: [m.toLat, m.toLng] as [number, number],
          progress: Math.round(m.progress * 1000) / 1000,
          state: m.state,
          isNuke: m.isNuke,
        })),
      },
      units: {
        playerTotal: playerUnits.length,
        playerAlive: playerAliveUnits.length,
        playerMissiles: playerAliveUnits.reduce((s, u) => s + u.missiles, 0),
        enemyTotal: enemyUnits.length,
        enemyAlive: enemyAliveUnits.length,
        enemyMissiles: enemyAliveUnits.reduce((s, u) => s + u.missiles, 0),
        details: [...playerUnits, ...enemyUnits].map(u => ({
          id: u.id,
          type: u.type,
          faction: u.faction,
          lat: Math.round(u.lat * 100) / 100,
          lng: Math.round(u.lng * 100) / 100,
          state: u.state,
          hp: u.hp,
          maxHp: u.maxHp,
          missiles: u.missiles,
          mode: u.mode,
          stealthed: u.stealthed,
          sonarMode: u.sonarMode,
        })),
      },
      explosions: {
        total: state.explosions.length,
        details: state.explosions.map(e => ({
          lat: Math.round(e.lat * 100) / 100,
          lng: Math.round(e.lng * 100) / 100,
          faction: e.faction,
          radius: Math.round(e.radius * 1000) / 1000,
          maxRadius: e.maxRadius,
          age: Math.round(e.age * 100) / 100,
        })),
      },
      cities: {
        playerAlive: playerCities.filter(c => c.alive).length,
        playerTotal: playerCities.length,
        enemyAlive: enemyCities.filter(c => c.alive).length,
        enemyTotal: enemyCities.length,
        playerPop: Math.round(playerCities.reduce((s, c) => s + c.population, 0) * 10) / 10,
        enemyPop: Math.round(enemyCities.reduce((s, c) => s + c.population, 0) * 10) / 10,
      },
      scores: {
        player: Math.round(state.playerScore * 10) / 10,
        enemy: Math.round(state.enemyScore * 10) / 10,
        net: Math.round((state.playerScore - state.enemyScore) * 10) / 10,
      },
      rendering: {
        arcCount: renderData?.arcData?.length ?? 0,
        arcData: (renderData?.arcData ?? []).map((a: any) => ({
          id: a.id,
          startLat: Math.round(a.startLat * 100) / 100,
          startLng: Math.round(a.startLng * 100) / 100,
          endLat: Math.round(a.endLat * 100) / 100,
          endLng: Math.round(a.endLng * 100) / 100,
          faction: a.faction,
          isNuke: a.isNuke ?? true,
          altitude: 'auto',
        })),
        ringCount: 0,
        unitMarkerCount: 0,
        visibleEnemyCount: renderData?.visibleEnemyCount ?? 0,
      },
    };

    this.lastSnapshot = snap;
    return snap;
  }

  // Query helpers for Playwright / console
  getMissiles() { return this.lastSnapshot?.missiles ?? null; }
  getUnits(faction?: string) {
    const units = this.lastSnapshot?.units.details ?? [];
    return faction ? units.filter(u => u.faction === faction) : units;
  }
  getEnemyNaval() {
    return this.getUnits('enemy').filter(u =>
      ['submarine', 'battleship', 'carrier'].includes(u.type)
    );
  }
  getEnemyLand() {
    return this.getUnits('enemy').filter(u =>
      ['silo', 'radar', 'airbase'].includes(u.type)
    );
  }
  getArcs() { return this.lastSnapshot?.rendering.arcData ?? []; }
  getExplosions() { return this.lastSnapshot?.explosions ?? null; }
  getRecentEvents(count = 20, category?: string) {
    const events = category
      ? this.events.filter(e => e.category === category)
      : this.events;
    return events.slice(-count);
  }
  getSummary() {
    const s = this.lastSnapshot;
    if (!s) return 'No snapshot available';
    return {
      defcon: s.defcon,
      phase: s.phase,
      speed: s.gameSpeed,
      gameTime: `${Math.floor(s.gameTime / 60)}m ${Math.round(s.gameTime % 60)}s`,
      missiles: `${s.missiles.flying} flying, ${s.missiles.total} total (${s.missiles.nukes} nukes, ${s.missiles.abms} ABMs)`,
      units: `Player: ${s.units.playerAlive}/${s.units.playerTotal} alive (${s.units.playerMissiles} missiles) | Enemy: ${s.units.enemyAlive}/${s.units.enemyTotal} alive (${s.units.enemyMissiles} missiles)`,
      cities: `Player: ${s.cities.playerAlive}/${s.cities.playerTotal} (${s.cities.playerPop}M) | Enemy: ${s.cities.enemyAlive}/${s.cities.enemyTotal} (${s.cities.enemyPop}M)`,
      scores: `Player: ${s.scores.player} | Enemy: ${s.scores.enemy} | Net: ${s.scores.net}`,
      rendering: `${s.rendering.arcCount} arcs, ${s.rendering.visibleEnemyCount} visible enemies`,
    };
  }
  clear() {
    this.events = [];
    this.lastSnapshot = null;
  }
}

// Singleton
export const debug = new DebugSystem();

// Expose globally for browser console / Playwright
if (typeof window !== 'undefined') {
  (window as any).__DEFCON = debug;
}
