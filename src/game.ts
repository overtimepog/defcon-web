
import type { GameState, GameUnit, UnitType, DefconLevel, City } from './definitions';
import { CITIES, UNIT_CONFIGS, PLACEMENT_LIMITS } from './definitions';
import { uid, randFloat, geoDistance, fmtPop } from './utils';
import { AIController } from './ai';

const MISSILE_SPEED = 0.18; // progress per second
const EXPLOSION_MAX_RADIUS = 0.55;
const EXPLOSION_DURATION = 2.5;
const NUKE_KILL_RADIUS_DEG = 6;

export class Game {
  public state: GameState;
  private ai: AIController;
  private defconTimers: number[] = [0, 25, 20, 18, 0]; // seconds per phase (defcon 5→4→3→2→1)
  private lastTime = 0;

  constructor() {
    this.ai = new AIController();
    this.state = this.createInitialState();
  }

  private createInitialState(): GameState {
    const cities: City[] = CITIES.map(c => ({ ...c, alive: true }));
    const totalEnemyPop = cities.filter(c => c.faction === 'enemy').reduce((s, c) => s + c.population, 0);
    const totalPlayerPop = cities.filter(c => c.faction === 'player').reduce((s, c) => s + c.population, 0);

    const state: GameState = {
      defcon: 5,
      phase: 'placement',
      playerUnits: [],
      enemyUnits: [],
      missiles: [],
      explosions: [],
      cities,
      playerScore: 0,
      enemyScore: 0,
      selectedUnit: null,
      selectedPlacement: null,
      defconTimer: 60,
      gameTime: 0,
      aiCooldown: 3000,
      totalEnemyPop,
      totalPlayerPop,
    };

    // AI places enemy units
    this.ai.placeEnemyUnits(state);

    return state;
  }

  public update(timestamp: number): void {
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1);
    this.lastTime = timestamp;
    if (this.state.phase === 'ended') return;

    this.state.gameTime += dt;
    this.state.defconTimer -= dt;

    // Auto advance DEFCON
    if (this.state.defconTimer <= 0 && this.state.defcon > 1) {
      this.advanceDefcon();
    }

    // Move bombers
    this.updateBombers(dt);

    // Move missiles
    this.updateMissiles(dt);

    // Update explosions
    this.updateExplosions(dt);

    // AI
    this.ai.tick(this.state, timestamp);

    // Check win condition
    this.checkWinCondition();
  }

  private updateBombers(dt: number): void {
    const allUnits = [...this.state.playerUnits, ...this.state.enemyUnits];
    for (const unit of allUnits) {
      if (unit.type !== 'bomber' || unit.state === 'destroyed') continue;
      if (unit.targetLat == null) continue;

      const dist = geoDistance(unit.lat, unit.lng, unit.targetLat, unit.targetLng!);
      const speed = (unit.speed ?? 0.4) * dt * 10;
      if (dist < 1) {
        // Drop bombs near target
        if (unit.missiles > 0 && this.state.defcon === 1) {
          this.launchMissileFromUnit(unit, unit.targetLat! + randFloat(-2, 2), unit.targetLng! + randFloat(-2, 2));
          unit.targetLat = unit.lat + randFloat(-20, 20);
          unit.targetLng = unit.lng + randFloat(-20, 20);
        }
      } else {
        const fraction = speed / dist;
        unit.lat += (unit.targetLat! - unit.lat) * fraction;
        unit.lng += (unit.targetLng! - unit.lng) * fraction;
      }
    }
  }

  private updateMissiles(dt: number): void {
    const toRemove: string[] = [];
    for (const m of this.state.missiles) {
      if (m.state === 'exploded') {
        m.explodeTimer -= dt;
        if (m.explodeTimer <= 0) toRemove.push(m.id);
        continue;
      }
      m.progress += MISSILE_SPEED * dt;
      if (m.progress >= 1) {
        m.progress = 1;
        m.state = 'exploded';
        m.explodeTimer = 0.5;
        this.handleImpact(m.toLat, m.toLng, m.faction);
      }
    }
    this.state.missiles = this.state.missiles.filter(m => !toRemove.includes(m.id));
  }

  private handleImpact(lat: number, lng: number, faction: string): void {
    // Add explosion
    this.state.explosions.push({
      id: uid(),
      lat,
      lng,
      faction: faction as 'player' | 'enemy',
      radius: 0.05,
      maxRadius: EXPLOSION_MAX_RADIUS,
      alpha: 1.0,
      age: 0,
    });

    // Destroy cities in range
    for (const city of this.state.cities) {
      if (!city.alive) continue;
      const dist = geoDistance(lat, lng, city.lat, city.lng);
      if (dist < NUKE_KILL_RADIUS_DEG) {
        city.alive = false;
        if (city.faction !== faction) {
          // Attacker scored points
          if (faction === 'player') {
            this.state.playerScore += city.population;
          } else {
            this.state.enemyScore += city.population;
          }
        }
      }
    }

    // Destroy units in range
    const allUnits = [...this.state.playerUnits, ...this.state.enemyUnits];
    for (const unit of allUnits) {
      if (unit.state === 'destroyed') continue;
      const dist = geoDistance(lat, lng, unit.lat, unit.lng);
      if (dist < NUKE_KILL_RADIUS_DEG * 0.6) {
        unit.state = 'destroyed';
        unit.missiles = 0;
      }
    }
  }

  private updateExplosions(dt: number): void {
    const toRemove: string[] = [];
    for (const exp of this.state.explosions) {
      exp.age += dt;
      const progress = exp.age / EXPLOSION_DURATION;
      if (progress >= 1) {
        toRemove.push(exp.id);
        continue;
      }
      exp.radius = EXPLOSION_MAX_RADIUS * Math.pow(progress, 0.4);
      exp.alpha = 1 - progress;
    }
    this.state.explosions = this.state.explosions.filter(e => !toRemove.includes(e.id));
  }

  public advanceDefcon(): void {
    if (this.state.defcon <= 1) return;
    this.state.defcon = (this.state.defcon - 1) as DefconLevel;

    const timerMap: Record<number, number> = { 4: 25, 3: 20, 2: 18, 1: 0 };
    this.state.defconTimer = timerMap[this.state.defcon] ?? 0;

    if (this.state.defcon === 1) {
      this.state.phase = 'combat';
      // Arm all player silos and fleets
      for (const u of this.state.playerUnits) {
        if (u.type === 'silo' || u.type === 'fleet') u.state = 'armed';
      }
      for (const u of this.state.enemyUnits) {
        if (u.type === 'silo' || u.type === 'fleet') u.state = 'armed';
      }
    }
  }

  /** Player places a unit at lat/lng */
  public placeUnit(type: UnitType, lat: number, lng: number): boolean {
    if (this.state.phase !== 'placement') return false;

    // Count existing player units of this type
    const existing = this.state.playerUnits.filter(u => u.type === type).length;
    if (existing >= PLACEMENT_LIMITS[type]) return false;

    const cfg = UNIT_CONFIGS[type];
    const unit: GameUnit = {
      id: uid(),
      type,
      faction: 'player',
      lat,
      lng,
      state: 'idle',
      missiles: cfg.missiles,
      maxMissiles: cfg.missiles,
      selected: false,
    };

    if (type === 'bomber') {
      const enemyCities = this.state.cities.filter(c => c.faction === 'enemy' && c.alive);
      unit.targetLat = enemyCities[0]?.lat ?? lat;
      unit.targetLng = enemyCities[0]?.lng ?? lng;
      unit.speed = 0.5;
    }

    this.state.playerUnits.push(unit);
    return true;
  }

  public selectUnit(id: string): void {
    this.state.selectedUnit = id;
    this.state.selectedPlacement = null;
    for (const u of this.state.playerUnits) u.selected = u.id === id;
  }

  public deselectAll(): void {
    this.state.selectedUnit = null;
    this.state.selectedPlacement = null;
    for (const u of this.state.playerUnits) u.selected = false;
  }

  public launchMissileAt(lat: number, lng: number): boolean {
    const sel = this.state.selectedUnit;
    if (!sel) return false;
    const unit = this.state.playerUnits.find(u => u.id === sel);
    if (!unit || unit.state === 'destroyed' || unit.missiles <= 0) return false;
    if (this.state.defcon > 1) return false;

    this.launchMissileFromUnit(unit, lat, lng);
    return true;
  }

  private launchMissileFromUnit(unit: GameUnit, toLat: number, toLng: number): void {
    if (unit.missiles <= 0) return;
    unit.missiles--;
    if (unit.type === 'silo' || unit.type === 'fleet') unit.state = 'armed';

    this.state.missiles.push({
      id: uid(),
      faction: unit.faction,
      fromLat: unit.lat,
      fromLng: unit.lng,
      toLat,
      toLng,
      progress: 0,
      state: 'flying',
      explodeTimer: 0,
      isNuke: true,
    });
  }

  public launchAllMissiles(): void {
    if (this.state.defcon > 1) return;
    const enemyCities = this.state.cities.filter(c => c.faction === 'enemy' && c.alive);
    let cityIdx = 0;
    for (const unit of this.state.playerUnits) {
      if (unit.state === 'destroyed' || unit.missiles === 0) continue;
      while (unit.missiles > 0 && enemyCities.length > 0) {
        const target = enemyCities[cityIdx % enemyCities.length];
        this.launchMissileFromUnit(unit, target.lat + randFloat(-3,3), target.lng + randFloat(-3,3));
        cityIdx++;
      }
    }
  }

  private checkWinCondition(): void {
    if (this.state.phase !== 'combat') return;
    const enemyCities = this.state.cities.filter(c => c.faction === 'enemy');
    const playerCities = this.state.cities.filter(c => c.faction === 'player');
    const allMissilesGone = this.state.missiles.length === 0;
    const playerMissilesLeft = this.state.playerUnits.some(u => u.missiles > 0 && u.state !== 'destroyed');
    const enemyMissilesLeft = this.state.enemyUnits.some(u => u.missiles > 0 && u.state !== 'destroyed');

    const allEnemyDead = enemyCities.every(c => !c.alive);
    const allPlayerDead = playerCities.every(c => !c.alive);

    if (allEnemyDead || allPlayerDead || (!playerMissilesLeft && !enemyMissilesLeft && allMissilesGone)) {
      if (this.state.gameTime > 5) {
        this.state.phase = 'ended';
      }
    }
  }

  public getPlayerMissileCount(): number {
    return this.state.playerUnits.reduce((s, u) => s + u.missiles, 0);
  }

  public getNukesInAir(): number {
    return this.state.missiles.filter(m => m.state === 'flying').length;
  }

  public endGame(): void {
    this.state.phase = 'ended';
  }

  public reset(): void {
    this.ai = new AIController();
    this.state = this.createInitialState();
    this.lastTime = 0;
  }
}
