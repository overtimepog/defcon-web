
import type { GameState, GameUnit, Faction } from './definitions';
import { uid, randItem, randFloat } from './utils';

/**
 * AI that manages enemy units — places expanded unit types, toggles silo modes,
 * launches bombers from airbases, surfaces subs to launch nukes.
 */
export class AIController {
  private lastLaunchTime = 0;
  private lastModeToggleTime = 0;
  private lastBomberLaunchTime = 0;
  private lastSubSurfaceTime = 0;

  /** Called once after game state is initialized to set up enemy positions */
  public placeEnemyUnits(state: GameState): void {
    const enemyCities = state.cities.filter(c => c.faction === 'enemy' && c.alive);
    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);

    // Place 4 silos near enemy cities — start in defense mode
    for (let i = 0; i < 4; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      state.enemyUnits.push({
        id: uid(),
        type: 'silo',
        faction: 'enemy',
        lat: anchor.lat + randFloat(-8, 8),
        lng: anchor.lng + randFloat(-8, 8),
        state: 'idle',
        missiles: 10,
        maxMissiles: 10,
        selected: false,
        mode: 'defense',
      });
    }

    // Place 2 radars
    for (let i = 0; i < 2; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      state.enemyUnits.push({
        id: uid(),
        type: 'radar',
        faction: 'enemy',
        lat: anchor.lat + randFloat(-12, 12),
        lng: anchor.lng + randFloat(-12, 12),
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
      });
    }

    // Place 2 airbases near enemy cities
    for (let i = 0; i < 2; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      state.enemyUnits.push({
        id: uid(),
        type: 'airbase',
        faction: 'enemy',
        lat: anchor.lat + randFloat(-6, 6),
        lng: anchor.lng + randFloat(-6, 6),
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        bombersLaunched: 0,
        fightersLaunched: 0,
      });
    }

    // Place 4 submarines in ocean areas heading toward player
    for (let i = 0; i < 4; i++) {
      // Position subs in various ocean areas
      const positions = [
        { lat: randFloat(30, 55), lng: randFloat(-40, -10) },  // North Atlantic
        { lat: randFloat(10, 40), lng: randFloat(-30, 0) },    // Mid Atlantic
        { lat: randFloat(20, 50), lng: randFloat(150, 180) },  // Pacific
        { lat: randFloat(-10, 20), lng: randFloat(60, 100) },  // Indian Ocean
      ];
      const pos = positions[i];
      state.enemyUnits.push({
        id: uid(),
        type: 'submarine',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 3,
        maxMissiles: 3,
        selected: false,
        stealthed: true,
        speed: 0.3,
      });
    }

    // Place 2 battleships
    for (let i = 0; i < 2; i++) {
      state.enemyUnits.push({
        id: uid(),
        type: 'battleship',
        faction: 'enemy',
        lat: randFloat(30, 55),
        lng: randFloat(10, 50),
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        speed: 0.2,
      });
    }

    // Place 2 carriers
    for (let i = 0; i < 2; i++) {
      state.enemyUnits.push({
        id: uid(),
        type: 'carrier',
        faction: 'enemy',
        lat: randFloat(20, 50),
        lng: randFloat(40, 120),
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        speed: 0.2,
        bombersLaunched: 0,
        fightersLaunched: 0,
      });
    }
  }

  /** AI tick — called every frame during combat */
  public tick(state: GameState, now: number): void {
    if (state.defcon > 1 || state.phase !== 'combat') {
      // Pre-combat: launch bombers from airbases at DEFCON 3
      if (state.defcon <= 3 && state.defcon > 1) {
        this.launchBombersFromBases(state, now);
      }
      return;
    }

    // DEFCON 1 — full war
    this.manageSiloModes(state, now);
    this.surfaceSubmarines(state, now);
    this.launchBombersFromBases(state, now);

    const cooldown = state.aiCooldown;
    if (now - this.lastLaunchTime < cooldown) return;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    // Pick an armed unit with missiles that can launch
    const units = state.enemyUnits.filter(u => {
      if (u.state === 'destroyed' || u.missiles <= 0) return false;
      if (u.type === 'radar' || u.type === 'airbase' || u.type === 'carrier' || u.type === 'battleship') return false;
      if (u.type === 'silo' && u.mode !== 'launch') return false;
      if (u.type === 'submarine' && u.stealthed) return false; // must surface first
      return true;
    });
    if (units.length === 0) return;

    const unit = randItem(units);
    const target = randItem(playerCities);

    this.launchMissile(state, unit, target.lat + randFloat(-2, 2), target.lng + randFloat(-2, 2));
    this.lastLaunchTime = now;
    state.aiCooldown = randFloat(1500, 4000);
  }

  /** AI manages silo modes: keep 1 in defense, gradually switch others to launch */
  private manageSiloModes(state: GameState, now: number): void {
    if (now - this.lastModeToggleTime < 8000) return;
    this.lastModeToggleTime = now;

    const silos = state.enemyUnits.filter(u => u.type === 'silo' && u.state !== 'destroyed' && u.missiles > 0);
    if (silos.length === 0) return;

    const defenseSilos = silos.filter(s => s.mode === 'defense');
    const launchSilos = silos.filter(s => s.mode === 'launch');
    const incomingThreats = state.missiles.filter(m => m.faction === 'player' && m.state === 'flying').length;

    if (incomingThreats > 2 && launchSilos.length > 0) {
      const silo = randItem(launchSilos);
      silo.mode = 'defense';
    } else if (defenseSilos.length > 1 && incomingThreats < 2) {
      const silo = randItem(defenseSilos);
      silo.mode = 'launch';
    } else if (defenseSilos.length === silos.length && silos.length > 1) {
      for (let i = 1; i < silos.length; i++) {
        silos[i].mode = 'launch';
      }
    }
  }

  /** Surface submarines near player territory to launch surprise nukes */
  private surfaceSubmarines(state: GameState, now: number): void {
    if (now - this.lastSubSurfaceTime < 12000) return;
    this.lastSubSurfaceTime = now;

    const stealthedSubs = state.enemyUnits.filter(
      u => u.type === 'submarine' && u.state !== 'destroyed' && u.stealthed && u.missiles > 0
    );
    if (stealthedSubs.length === 0) return;

    // Surface one sub at a time
    const sub = randItem(stealthedSubs);
    sub.stealthed = false;
    sub.state = 'armed';
  }

  /** Launch bombers from airbases and carriers */
  private launchBombersFromBases(state: GameState, now: number): void {
    if (now - this.lastBomberLaunchTime < 10000) return;
    this.lastBomberLaunchTime = now;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    const bases = state.enemyUnits.filter(
      u => (u.type === 'airbase' || u.type === 'carrier') &&
        u.state !== 'destroyed' &&
        (u.bombersLaunched ?? 0) < 3
    );
    if (bases.length === 0) return;

    const base = randItem(bases);
    base.bombersLaunched = (base.bombersLaunched ?? 0) + 1;

    const target = randItem(playerCities);
    state.enemyUnits.push({
      id: uid(),
      type: 'bomber',
      faction: 'enemy',
      lat: base.lat,
      lng: base.lng,
      state: 'moving',
      missiles: 1,
      maxMissiles: 1,
      selected: false,
      speed: randFloat(0.3, 0.5),
      targetLat: target.lat + randFloat(-3, 3),
      targetLng: target.lng + randFloat(-3, 3),
      fuel: 30,
      maxFuel: 30,
      parentId: base.id,
    });
  }

  private launchMissile(state: GameState, unit: GameUnit, toLat: number, toLng: number): void {
    if (unit.missiles <= 0) return;
    unit.missiles--;
    unit.state = 'launching';
    setTimeout(() => { if (unit.state !== 'destroyed') unit.state = 'armed'; }, 800);

    state.missiles.push({
      id: uid(),
      faction: 'enemy',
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
}
