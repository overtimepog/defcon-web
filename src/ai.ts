
import type { GameState, GameUnit, Faction } from './definitions';
import { ENEMY_NAVAL_ZONES, ENEMY_LAND_ZONES, PLAYER_NAVAL_ZONES, PLAYER_LAND_ZONES, isInZones } from './definitions';
import { uid, randItem, randFloat, geoDistance } from './utils';

/** All ocean zones (both factions) for naval path validation */
const ALL_NAVAL_ZONES = [...ENEMY_NAVAL_ZONES, ...PLAYER_NAVAL_ZONES];
const ALL_LAND_ZONES = [...ENEMY_LAND_ZONES, ...PLAYER_LAND_ZONES];

/**
 * AI that manages enemy units — places expanded unit types, toggles silo modes,
 * launches bombers from airbases, surfaces subs to launch nukes.
 */
export class AIController {
  private lastLaunchTime = 0;
  private lastModeToggleTime = 0;
  private lastBomberLaunchTime = 0;
  private lastSubSurfaceTime = 0;
  private lastFighterLaunchTime = 0;

  /** Pick a random point inside one of the given zones */
  private randomPointInZones(zones: typeof ENEMY_NAVAL_ZONES): { lat: number; lng: number } {
    const zone = randItem(zones);
    return {
      lat: randFloat(zone.minLat, zone.maxLat),
      lng: randFloat(zone.minLng, zone.maxLng),
    };
  }

  /** Place a land unit near an enemy city, validated against enemy land zones */
  private placeLandUnit(state: GameState, anchor: { lat: number; lng: number }, spread: number): { lat: number; lng: number } {
    // Try up to 10 times to place within enemy land zones
    for (let attempt = 0; attempt < 10; attempt++) {
      const lat = anchor.lat + randFloat(-spread, spread);
      const lng = anchor.lng + randFloat(-spread, spread);
      if (isInZones(lat, lng, ENEMY_LAND_ZONES)) {
        return { lat, lng };
      }
    }
    // Fallback: place near the anchor city (it's already on enemy land)
    return { lat: anchor.lat + randFloat(-3, 3), lng: anchor.lng + randFloat(-3, 3) };
  }

  /** Called once after game state is initialized to set up enemy positions */
  public placeEnemyUnits(state: GameState): void {
    const enemyCities = state.cities.filter(c => c.faction === 'enemy' && c.alive);

    // Place 6 silos near enemy cities — start in defense mode
    for (let i = 0; i < 6; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      const pos = this.placeLandUnit(state, anchor, 8);
      state.enemyUnits.push({
        id: uid(),
        type: 'silo',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 10,
        maxMissiles: 10,
        selected: false,
        mode: 'defense',
        hp: 3,
        maxHp: 3,
      });
    }

    // Place 8 radars spread across enemy territory
    for (let i = 0; i < 8; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      const pos = this.placeLandUnit(state, anchor, 12);
      state.enemyUnits.push({
        id: uid(),
        type: 'radar',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        hp: 1,
        maxHp: 1,
      });
    }

    // Place 4 airbases near enemy cities
    for (let i = 0; i < 4; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      const pos = this.placeLandUnit(state, anchor, 6);
      state.enemyUnits.push({
        id: uid(),
        type: 'airbase',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        bombersLaunched: 0,
        fightersLaunched: 0,
        hp: 2,
        maxHp: 2,
      });
    }

    // Place 6 submarines in ocean zones — spread across strategic positions
    for (let i = 0; i < 6; i++) {
      const pos = this.randomPointInZones(ENEMY_NAVAL_ZONES);
      state.enemyUnits.push({
        id: uid(),
        type: 'submarine',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 5,
        maxMissiles: 5,
        selected: false,
        stealthed: true,
        sonarMode: 'passive' as const,
        speed: 0.3,
        hp: 1,
        maxHp: 1,
      });
    }

    // Place 4 battleships in ocean zones
    for (let i = 0; i < 4; i++) {
      const pos = this.randomPointInZones(ENEMY_NAVAL_ZONES);
      state.enemyUnits.push({
        id: uid(),
        type: 'battleship',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        speed: 0.2,
        hp: 3,
        maxHp: 3,
      });
    }

    // Place 2 carriers in ocean zones
    for (let i = 0; i < 2; i++) {
      const pos = this.randomPointInZones(ENEMY_NAVAL_ZONES);
      state.enemyUnits.push({
        id: uid(),
        type: 'carrier',
        faction: 'enemy',
        lat: pos.lat,
        lng: pos.lng,
        state: 'idle',
        missiles: 0,
        maxMissiles: 0,
        selected: false,
        speed: 0.2,
        bombersLaunched: 0,
        fightersLaunched: 0,
        hp: 2,
        maxHp: 2,
      });
    }
  }

  /** AI tick — called every frame during combat */
  public tick(state: GameState, now: number): void {
    // DEFCON 4+: move naval units toward strategic positions
    if (state.defcon <= 4) {
      this.moveNavalUnits(state, now);
    }

    // DEFCON 3+: launch bombers, fighters, manage silo modes
    if (state.defcon <= 3) {
      this.launchBombersFromBases(state, now);
      this.launchFightersFromBases(state, now);
      this.manageSiloModes(state, now);
    }

    // DEFCON 1 only: launch nukes, surface subs
    if (state.defcon > 1 || state.phase !== 'combat') return;

    this.surfaceSubmarines(state, now);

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
    // Spread targets across different cities
    const target = playerCities[Math.floor(Math.random() * playerCities.length)];

    this.launchMissile(state, unit, target.lat + randFloat(-2, 2), target.lng + randFloat(-2, 2));
    this.lastLaunchTime = now;
    state.aiCooldown = randFloat(1500, 4000);
  }

  /** AI manages silo modes: keep 1-2 in defense, gradually switch others to launch at DEFCON 1 */
  private manageSiloModes(state: GameState, now: number): void {
    if (now - this.lastModeToggleTime < 8000) return;
    this.lastModeToggleTime = now;

    const silos = state.enemyUnits.filter(u => u.type === 'silo' && u.state !== 'destroyed' && u.missiles > 0);
    if (silos.length === 0) return;

    const defenseSilos = silos.filter(s => s.mode === 'defense');
    const launchSilos = silos.filter(s => s.mode === 'launch');
    const incomingThreats = state.missiles.filter(m => m.faction === 'player' && m.state === 'flying').length;

    // Before DEFCON 1: keep all silos in defense mode
    if (state.defcon > 1) {
      for (const silo of silos) {
        if (silo.mode !== 'defense') silo.mode = 'defense';
      }
      return;
    }

    // Filter out silos currently switching modes
    const readySilos = silos.filter(s => !s.switchingUntil || s.switchingUntil <= state.gameTime);
    const readyDefense = readySilos.filter(s => s.mode === 'defense');
    const readyLaunch = readySilos.filter(s => s.mode === 'launch');

    // DEFCON 1: manage offense vs defense balance
    if (incomingThreats > 2 && readyLaunch.length > 0) {
      // Under heavy fire — switch more to defense
      const silo = randItem(readyLaunch);
      silo.mode = 'defense';
      silo.switchingUntil = state.gameTime + 15;
    } else if (readyDefense.length > 2 && incomingThreats < 2) {
      // Low threat — switch one to launch, keeping at least 2 in defense
      const silo = randItem(readyDefense);
      silo.mode = 'launch';
      silo.switchingUntil = state.gameTime + 15;
    } else if (readyDefense.length === readySilos.length && readySilos.length > 2) {
      // Initial state — switch most to launch, keep 2 defending
      for (let i = 2; i < readySilos.length; i++) {
        readySilos[i].mode = 'launch';
        readySilos[i].switchingUntil = state.gameTime + 15;
      }
    }
  }

  /** Find a valid ocean point near a target — tries random offsets, validates against naval zones and avoids land */
  private findOceanTarget(baseLat: number, baseLng: number, spreadLat: [number, number], spreadLng: [number, number]): { lat: number; lng: number } | null {
    for (let attempt = 0; attempt < 15; attempt++) {
      const lat = baseLat + randFloat(spreadLat[0], spreadLat[1]);
      const lng = baseLng + randFloat(spreadLng[0], spreadLng[1]);
      // Must be in a naval zone AND not on any land zone
      if (isInZones(lat, lng, ALL_NAVAL_ZONES) && !isInZones(lat, lng, ALL_LAND_ZONES)) {
        return { lat, lng };
      }
    }
    // Fallback: pick a random point from player naval zones (guaranteed ocean)
    const zone = randItem(PLAYER_NAVAL_ZONES);
    return {
      lat: randFloat(zone.minLat, zone.maxLat),
      lng: randFloat(zone.minLng, zone.maxLng),
    };
  }

  /** AI moves naval units toward strategic positions from DEFCON 4 */
  private lastNavalMoveTime = 0;
  private moveNavalUnits(state: GameState, now: number): void {
    if (now - this.lastNavalMoveTime < 15000) return;
    this.lastNavalMoveTime = now;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    for (const unit of state.enemyUnits) {
      if (unit.state === 'destroyed') continue;
      if (unit.targetLat != null) continue; // already moving

      if (unit.type === 'submarine' && unit.stealthed) {
        const target = randItem(playerCities);
        const pos = this.findOceanTarget(target.lat, target.lng, [-10, 5], [-15, 15]);
        if (pos) {
          unit.targetLat = pos.lat;
          unit.targetLng = pos.lng;
          unit.state = 'moving';
          if (!unit.speed) unit.speed = 0.3;
        }
      } else if (unit.type === 'battleship') {
        const target = randItem(playerCities);
        const pos = this.findOceanTarget(target.lat, target.lng, [-15, 5], [-20, 20]);
        if (pos) {
          unit.targetLat = pos.lat;
          unit.targetLng = pos.lng;
          unit.state = 'moving';
          if (!unit.speed) unit.speed = 0.2;
        }
      } else if (unit.type === 'carrier') {
        const target = randItem(playerCities);
        const pos = this.findOceanTarget(target.lat, target.lng, [-20, -5], [-15, 15]);
        if (pos) {
          unit.targetLat = pos.lat;
          unit.targetLng = pos.lng;
          unit.state = 'moving';
          if (!unit.speed) unit.speed = 0.2;
        }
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
      hp: 1,
      maxHp: 1,
    });
  }

  /** Launch fighters from airbases/carriers to intercept player bombers */
  private launchFightersFromBases(state: GameState, now: number): void {
    if (now - this.lastFighterLaunchTime < 15000) return;
    this.lastFighterLaunchTime = now;

    // Only launch if there are player bombers in the air
    const playerBombers = state.playerUnits.filter(u => u.type === 'bomber' && u.state !== 'destroyed');
    if (playerBombers.length === 0) return;

    const bases = state.enemyUnits.filter(
      u => (u.type === 'airbase' || u.type === 'carrier') &&
        u.state !== 'destroyed' &&
        (u.fightersLaunched ?? 0) < 5
    );
    if (bases.length === 0) return;

    const base = randItem(bases);
    base.fightersLaunched = (base.fightersLaunched ?? 0) + 1;

    const target = randItem(playerBombers);
    state.enemyUnits.push({
      id: uid(),
      type: 'fighter',
      faction: 'enemy',
      lat: base.lat,
      lng: base.lng,
      state: 'moving',
      missiles: 0,
      maxMissiles: 0,
      selected: false,
      speed: 0.8,
      targetLat: target.lat,
      targetLng: target.lng,
      fuel: 20,
      maxFuel: 20,
      parentId: base.id,
      hp: 1,
      maxHp: 1,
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
