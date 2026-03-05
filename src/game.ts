
import type { GameState, GameUnit, UnitType, DefconLevel, City, GamePhase } from './definitions';
import { CITIES, UNIT_CONFIGS, PLACEMENT_LIMITS, PLAYER_LAND_ZONES, PLAYER_NAVAL_ZONES, LAND_UNIT_TYPES, NAVAL_UNIT_TYPES, isInZones } from './definitions';
import { uid, randFloat, geoDistance, fmtPop } from './utils';
import { AIController } from './ai';

const MISSILE_SPEED = 0.18; // progress per second
const EXPLOSION_MAX_RADIUS = 0.55;
const EXPLOSION_DURATION = 2.5;
const NUKE_KILL_RADIUS_DEG = 6;
const ABM_RANGE_DEG = 15; // ABM intercept radius in degrees
const ABM_COOLDOWN = 3; // seconds between ABM shots

export class Game {
  public state: GameState;
  private ai: AIController;
  private defconTimers: number[] = [0, 25, 20, 18, 0]; // seconds per phase (defcon 5→4→3→2→1)
  private lastTime = 0;
  private abmCooldowns: Map<string, number> = new Map(); // unitId -> last fire time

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

    // ABM defense — silos in defense mode auto-intercept
    this.updateABMDefense(timestamp);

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
      if (unit.state === 'destroyed') continue;

      // Update air units (bombers and fighters)
      if (unit.type === 'bomber') {
        this.updateAirUnit(unit, dt);
      }
    }

    // Fighter interception logic
    this.updateFighterInterceptions(dt);
  }

  private updateAirUnit(unit: GameUnit, dt: number): void {
    if (unit.targetLat == null) return;

    // Consume fuel
    if (unit.fuel != null) {
      unit.fuel -= dt;
      if (unit.fuel <= 0) {
        // Out of fuel — crash
        unit.state = 'destroyed';
        unit.missiles = 0;
        return;
      }

      // If fuel below 40%, start returning to base
      if (unit.fuel < (unit.maxFuel ?? 30) * 0.4 && unit.missiles === 0) {
        this.returnToBase(unit);
      }
    }

    const dist = geoDistance(unit.lat, unit.lng, unit.targetLat, unit.targetLng!);
    const speed = (unit.speed ?? 0.4) * dt * 10;

    if (dist < 2) {
      // At target — drop nuke if bomber with missiles at DEFCON 1
      if (unit.missiles > 0 && this.state.defcon === 1) {
        this.launchMissileFromUnit(unit, unit.targetLat! + randFloat(-1, 1), unit.targetLng! + randFloat(-1, 1));
        // After dropping, return to base
        this.returnToBase(unit);
      } else if (unit.missiles === 0 && unit.parentId) {
        // Already dropped, heading back to base — check if arrived
        this.returnToBase(unit);
        // If close to base, refuel
        const parent = [...this.state.playerUnits, ...this.state.enemyUnits].find(u => u.id === unit.parentId);
        if (parent && parent.state !== 'destroyed') {
          const baseDist = geoDistance(unit.lat, unit.lng, parent.lat, parent.lng);
          if (baseDist < 3) {
            // Landed — remove bomber, decrement parent launch count
            unit.state = 'destroyed';
            if (parent.bombersLaunched != null && parent.bombersLaunched > 0) {
              parent.bombersLaunched--;
            }
          }
        }
      } else {
        // Wander
        unit.targetLat = unit.lat + randFloat(-15, 15);
        unit.targetLng = unit.lng + randFloat(-15, 15);
      }
    } else {
      const fraction = Math.min(speed / dist, 1);
      unit.lat += (unit.targetLat! - unit.lat) * fraction;
      unit.lng += (unit.targetLng! - unit.lng) * fraction;
    }
  }

  private returnToBase(unit: GameUnit): void {
    if (!unit.parentId) return;
    const parent = [...this.state.playerUnits, ...this.state.enemyUnits].find(u => u.id === unit.parentId);
    if (parent && parent.state !== 'destroyed') {
      unit.targetLat = parent.lat;
      unit.targetLng = parent.lng;
    }
  }

  private updateFighterInterceptions(_dt: number): void {
    // Fighters auto-intercept enemy bombers within 8 degrees
    const allUnits = [...this.state.playerUnits, ...this.state.enemyUnits];
    const fighters = allUnits.filter(u => u.type === 'bomber' && u.state === 'moving' && u.missiles === 0 && u.fuel != null);

    // For now, bombers with no missiles act as makeshift interceptors near their base
    // Full fighter type will be added in future iteration
  }

  private updateMissiles(dt: number): void {
    const toRemove: string[] = [];
    for (const m of this.state.missiles) {
      if (m.state === 'exploded') {
        m.explodeTimer -= dt;
        if (m.explodeTimer <= 0) toRemove.push(m.id);
        continue;
      }
      if (m.state === 'intercepted') {
        toRemove.push(m.id);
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

  /** ABM defense: silos in defense mode auto-fire at incoming enemy missiles */
  private updateABMDefense(now: number): void {
    if (this.state.defcon > 1) return;

    const allSilos = [...this.state.playerUnits, ...this.state.enemyUnits];
    for (const silo of allSilos) {
      if (silo.type !== 'silo' || silo.state === 'destroyed') continue;
      if (silo.mode !== 'defense') continue;
      if (silo.missiles <= 0) continue;

      // Check cooldown
      const lastFire = this.abmCooldowns.get(silo.id) ?? 0;
      if (now - lastFire < ABM_COOLDOWN * 1000) continue;

      // Find nearest incoming enemy missile within range
      const incomingMissiles = this.state.missiles.filter(m =>
        m.state === 'flying' &&
        m.faction !== silo.faction &&
        m.isNuke
      );

      let closestMissile = null;
      let closestDist = Infinity;

      for (const m of incomingMissiles) {
        // Calculate current missile position based on progress
        const curLat = m.fromLat + (m.toLat - m.fromLat) * m.progress;
        const curLng = m.fromLng + (m.toLng - m.fromLng) * m.progress;
        const dist = geoDistance(silo.lat, silo.lng, curLat, curLng);

        // Also check if the missile's target is near the silo
        const targetDist = geoDistance(silo.lat, silo.lng, m.toLat, m.toLng);

        if ((dist < ABM_RANGE_DEG || targetDist < ABM_RANGE_DEG) && dist < closestDist) {
          closestDist = dist;
          closestMissile = m;
        }
      }

      if (closestMissile) {
        // Fire ABM — intercept the missile
        silo.missiles--;
        this.abmCooldowns.set(silo.id, now);

        // Calculate intercept point (where missile currently is)
        const interceptLat = closestMissile.fromLat + (closestMissile.toLat - closestMissile.fromLat) * Math.min(closestMissile.progress + 0.2, 0.95);
        const interceptLng = closestMissile.fromLng + (closestMissile.toLng - closestMissile.fromLng) * Math.min(closestMissile.progress + 0.2, 0.95);

        // Launch the ABM (non-nuke interceptor)
        this.state.missiles.push({
          id: uid(),
          faction: silo.faction,
          fromLat: silo.lat,
          fromLng: silo.lng,
          toLat: interceptLat,
          toLng: interceptLng,
          progress: 0,
          state: 'flying',
          explodeTimer: 0,
          isNuke: false, // ABM is not a nuke
        });

        // Mark the incoming missile as intercepted after a delay (simulates intercept)
        const targetId = closestMissile.id;
        setTimeout(() => {
          const missile = this.state.missiles.find(m => m.id === targetId);
          if (missile && missile.state === 'flying') {
            missile.state = 'intercepted';
            // Small explosion at intercept point
            this.state.explosions.push({
              id: uid(),
              lat: interceptLat,
              lng: interceptLng,
              faction: silo.faction,
              radius: 0.02,
              maxRadius: 0.2,
              alpha: 0.7,
              age: 0,
            });
          }
        }, 1500);
      }
    }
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

    // Destroy/damage cities in range — distance-based casualties
    for (const city of this.state.cities) {
      if (!city.alive) continue;
      const dist = geoDistance(lat, lng, city.lat, city.lng);
      if (dist < NUKE_KILL_RADIUS_DEG) {
        let killFraction = 1.0;
        if (dist > 3) {
          // Partial kill: linear falloff from 3-6 degrees
          killFraction = 1.0 - (dist - 3) / (NUKE_KILL_RADIUS_DEG - 3);
        }
        const killed = city.population * killFraction;
        city.population -= killed;
        if (city.population < 0.01) {
          city.alive = false;
          city.population = 0;
        }

        // Scoring: +2 per enemy megadeath, -1 per own megadeath
        if (city.faction !== faction) {
          if (faction === 'player') {
            this.state.playerScore += killed * 2;
          } else {
            this.state.enemyScore += killed * 2;
          }
        } else {
          // Friendly fire penalty
          if (faction === 'player') {
            this.state.playerScore -= killed;
          } else {
            this.state.enemyScore -= killed;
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

    // Phase durations: DEFCON 4=60s, 3=45s, 2=30s, 1=infinite (war)
    const timerMap: Record<number, number> = { 4: 60, 3: 45, 2: 30, 1: 0 };
    this.state.defconTimer = timerMap[this.state.defcon] ?? 0;

    // Update phase based on DEFCON level
    const phaseMap: Record<number, GameState['phase']> = {
      4: 'defcon4',
      3: 'defcon3',
      2: 'defcon2',
      1: 'combat',
    };
    this.state.phase = phaseMap[this.state.defcon] ?? this.state.phase;

    // DEFCON 4: Radars activate, fleets can move
    if (this.state.defcon === 4) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'radar') u.state = 'armed';
      }
    }

    // DEFCON 3: Placement ends, bombers can launch
    if (this.state.defcon === 3) {
      // No more placement
    }

    // DEFCON 2: Naval combat enabled, prepare for war
    if (this.state.defcon === 2) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'fleet') u.state = 'armed';
      }
    }

    // DEFCON 1: Full nuclear war
    if (this.state.defcon === 1) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'silo') {
          u.state = 'armed';
          if (!u.mode) u.mode = 'defense';
        }
        if (u.type === 'fleet') u.state = 'armed';
      }
    }
  }

  /** Launch a bomber from an airbase or carrier */
  public launchBomberFrom(unitId: string): boolean {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.state === 'destroyed') return false;
    if (unit.type !== 'airbase' && unit.type !== 'carrier') return false;
    if (this.state.defcon > 3) return false;

    const launched = unit.bombersLaunched ?? 0;
    if (launched >= 3) return false;

    unit.bombersLaunched = launched + 1;

    // Find an enemy city to target
    const enemyCities = this.state.cities.filter(c => c.faction === 'enemy' && c.alive);
    const target = enemyCities[launched % Math.max(enemyCities.length, 1)];

    const bomber: GameUnit = {
      id: uid(),
      type: 'bomber',
      faction: 'player',
      lat: unit.lat,
      lng: unit.lng,
      state: 'moving',
      missiles: 1,
      maxMissiles: 1,
      selected: false,
      speed: 0.5,
      targetLat: target?.lat ?? unit.lat + 20,
      targetLng: target?.lng ?? unit.lng + 20,
      fuel: 30,
      maxFuel: 30,
      parentId: unit.id,
    };

    this.state.playerUnits.push(bomber);
    return true;
  }

  /** Toggle silo between launch and defense mode */
  public toggleSiloMode(unitId: string): void {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.type !== 'silo' || unit.state === 'destroyed') return;
    unit.mode = unit.mode === 'launch' ? 'defense' : 'launch';
  }

  /** Player places a unit at lat/lng — allowed during placement and defcon4 phases */
  public placeUnit(type: UnitType, lat: number, lng: number): boolean | string {
    if (this.state.phase !== 'placement' && this.state.phase !== 'defcon4') return false;

    // Count existing player units of this type
    const existing = this.state.playerUnits.filter(u => u.type === type).length;
    if (existing >= PLACEMENT_LIMITS[type]) return false;

    // Territory validation — land units on player land, naval units in player waters
    const isLandUnit = LAND_UNIT_TYPES.includes(type);
    const isNavalUnit = NAVAL_UNIT_TYPES.includes(type);

    if (isLandUnit && !isInZones(lat, lng, PLAYER_LAND_ZONES)) {
      return 'INVALID — Must place on allied territory';
    }
    if (isNavalUnit && !isInZones(lat, lng, PLAYER_NAVAL_ZONES)) {
      return 'INVALID — Must place in allied waters';
    }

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

    // Silos start in defense mode
    if (type === 'silo') {
      unit.mode = 'defense';
    }

    // Submarines start stealthed
    if (type === 'submarine') {
      unit.stealthed = true;
      unit.speed = 0.3;
    }

    // Carriers and airbases track launched units
    if (type === 'carrier' || type === 'airbase') {
      unit.bombersLaunched = 0;
      unit.fightersLaunched = 0;
    }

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

    // Silos must be in launch mode to fire ICBMs
    if (unit.type === 'silo' && unit.mode !== 'launch') return false;

    // Non-combat units can't launch
    if (unit.type === 'radar' || unit.type === 'airbase' || unit.type === 'carrier' || unit.type === 'battleship') return false;

    // Submarines must surface first
    if (unit.type === 'submarine' && unit.stealthed) {
      unit.stealthed = false;
      unit.state = 'armed';
      return false; // surface this tick, can fire next
    }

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
      // Only launch from units in launch mode (or non-silo units)
      if (unit.type === 'silo' && unit.mode !== 'launch') continue;
      if (unit.type === 'radar') continue;
      while (unit.missiles > 0 && enemyCities.length > 0) {
        const target = enemyCities[cityIdx % enemyCities.length];
        this.launchMissileFromUnit(unit, target.lat + randFloat(-3,3), target.lng + randFloat(-3,3));
        cityIdx++;
      }
    }
  }

  private combatStartTime = 0;

  private checkWinCondition(): void {
    if (this.state.phase !== 'combat') return;

    // Track when combat started
    if (this.combatStartTime === 0) this.combatStartTime = this.state.gameTime;
    const combatDuration = this.state.gameTime - this.combatStartTime;

    const allMissilesGone = this.state.missiles.length === 0;
    const playerMissilesLeft = this.state.playerUnits.some(u => u.missiles > 0 && u.state !== 'destroyed');
    const enemyMissilesLeft = this.state.enemyUnits.some(u => u.missiles > 0 && u.state !== 'destroyed');

    const allEnemyDead = this.state.cities.filter(c => c.faction === 'enemy').every(c => !c.alive);
    const allPlayerDead = this.state.cities.filter(c => c.faction === 'player').every(c => !c.alive);

    // End conditions: all cities dead, all missiles spent, or 10 min timer
    const allSpent = !playerMissilesLeft && !enemyMissilesLeft && allMissilesGone;
    const timerExpired = combatDuration > 600; // 10 minutes

    if (allEnemyDead || allPlayerDead || allSpent || timerExpired) {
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
    this.abmCooldowns.clear();
  }
}
