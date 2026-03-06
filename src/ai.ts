
import type { GameState, GameUnit, Faction } from './definitions';
import { ENEMY_NAVAL_ZONES, ENEMY_LAND_ZONES, PLAYER_NAVAL_ZONES, PLAYER_LAND_ZONES, isInZones } from './definitions';
import { uid, randItem, randFloat, geoDistance } from './utils';

/** All ocean/land zones (both factions) — computed dynamically to reflect territory selection */
function getAllNavalZones() { return [...ENEMY_NAVAL_ZONES, ...PLAYER_NAVAL_ZONES]; }
function getAllLandZones() { return [...ENEMY_LAND_ZONES, ...PLAYER_LAND_ZONES]; }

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
    this.launchSubmarineNukes(state, now);

    const cooldown = state.aiCooldown;
    if (now - this.lastLaunchTime < cooldown) return;

    // Build target list: 70% cities, 30% military targets
    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    const playerMilitary = state.playerUnits.filter(u =>
      u.state !== 'destroyed' &&
      (u.type === 'silo' || u.type === 'radar' || u.type === 'airbase')
    );

    const allTargets: { lat: number; lng: number }[] = [];
    for (const c of playerCities) allTargets.push({ lat: c.lat, lng: c.lng });
    for (const m of playerMilitary) allTargets.push({ lat: m.lat, lng: m.lng });
    if (allTargets.length === 0) return;

    // Pick armed units that can launch (silos in launch mode, surfaced subs)
    const units = state.enemyUnits.filter(u => {
      if (u.state === 'destroyed' || u.missiles <= 0) return false;
      if (u.type === 'radar' || u.type === 'airbase' || u.type === 'carrier' || u.type === 'battleship') return false;
      if (u.type === 'silo' && u.mode !== 'launch') return false;
      if (u.type === 'silo' && u.switchingUntil && u.switchingUntil > state.gameTime) return false;
      if (u.type === 'submarine' && u.stealthed) return false;
      return true;
    });
    if (units.length === 0) return;

    // Launch from 1-3 units per tick for staggered volleys
    const launchCount = Math.min(units.length, Math.floor(Math.random() * 3) + 1);
    for (let i = 0; i < launchCount; i++) {
      const unit = units[i];
      // Prioritize cities for 70% of shots, military for 30%
      let target: { lat: number; lng: number };
      if (Math.random() < 0.3 && playerMilitary.length > 0) {
        const mil = randItem(playerMilitary);
        target = { lat: mil.lat + randFloat(-1, 1), lng: mil.lng + randFloat(-1, 1) };
      } else if (playerCities.length > 0) {
        const city = randItem(playerCities);
        target = { lat: city.lat + randFloat(-2, 2), lng: city.lng + randFloat(-2, 2) };
      } else {
        target = randItem(allTargets);
      }
      this.launchMissile(state, unit, target.lat, target.lng);
    }

    this.lastLaunchTime = now;
    state.aiCooldown = randFloat(800, 2500); // faster launches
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
      if (isInZones(lat, lng, getAllNavalZones()) && !isInZones(lat, lng, getAllLandZones())) {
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
    if (now - this.lastSubSurfaceTime < 5000) return; // faster surfacing
    this.lastSubSurfaceTime = now;

    const stealthedSubs = state.enemyUnits.filter(
      u => u.type === 'submarine' && u.state !== 'destroyed' && u.stealthed && u.missiles > 0
    );
    if (stealthedSubs.length === 0) return;

    // Surface 1-2 subs at a time
    const count = Math.min(stealthedSubs.length, Math.random() < 0.5 ? 2 : 1);
    for (let i = 0; i < count; i++) {
      const sub = stealthedSubs[i];
      sub.stealthed = false;
      sub.sonarMode = 'launch';
      sub.state = 'armed';
    }
  }

  /** Surfaced subs actively launch their MRBMs at nearby player cities */
  private lastSubLaunchTime = 0;
  private launchSubmarineNukes(state: GameState, now: number): void {
    if (now - this.lastSubLaunchTime < 3000) return;
    this.lastSubLaunchTime = now;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    const surfacedSubs = state.enemyUnits.filter(
      u => u.type === 'submarine' && u.state !== 'destroyed' && !u.stealthed && u.missiles > 0
    );

    for (const sub of surfacedSubs) {
      // Find nearest player city
      let nearest = playerCities[0];
      let nearestDist = Infinity;
      for (const c of playerCities) {
        const d = geoDistance(sub.lat, sub.lng, c.lat, c.lng);
        if (d < nearestDist) { nearestDist = d; nearest = c; }
      }
      this.launchMissile(state, sub, nearest.lat + randFloat(-2, 2), nearest.lng + randFloat(-2, 2));
      // Only launch from one sub per tick to stagger
      break;
    }
  }

  /** Launch bombers from airbases and carriers — aggressive, 5 per base */
  private launchBombersFromBases(state: GameState, now: number): void {
    if (now - this.lastBomberLaunchTime < 5000) return; // launch every 5s
    this.lastBomberLaunchTime = now;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    const bases = state.enemyUnits.filter(
      u => (u.type === 'airbase' || u.type === 'carrier') &&
        u.state !== 'destroyed' &&
        (u.bombersLaunched ?? 0) < 5
    );
    if (bases.length === 0) return;

    // Launch from up to 2 bases per tick
    const launchBases = bases.slice(0, Math.min(bases.length, 2));
    for (const base of launchBases) {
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
        fuel: 60, // longer range for realistic flight
        maxFuel: 60,
        parentId: base.id,
        hp: 1,
        maxHp: 1,
      });
    }
  }

  /** Launch fighters proactively — patrol territory + intercept enemy bombers */
  private launchFightersFromBases(state: GameState, now: number): void {
    if (now - this.lastFighterLaunchTime < 8000) return;
    this.lastFighterLaunchTime = now;

    const bases = state.enemyUnits.filter(
      u => (u.type === 'airbase' || u.type === 'carrier') &&
        u.state !== 'destroyed' &&
        (u.fightersLaunched ?? 0) < 5
    );
    if (bases.length === 0) return;

    // Prioritize intercepting player bombers
    const playerBombers = state.playerUnits.filter(u => u.type === 'bomber' && u.state !== 'destroyed');

    const base = randItem(bases);
    base.fightersLaunched = (base.fightersLaunched ?? 0) + 1;

    let targetLat: number, targetLng: number;
    if (playerBombers.length > 0) {
      // Intercept nearest player bomber
      const bomber = randItem(playerBombers);
      targetLat = bomber.lat;
      targetLng = bomber.lng;
    } else {
      // Patrol near friendly cities/territory
      const friendlyCities = state.cities.filter(c => c.faction === 'enemy' && c.alive);
      if (friendlyCities.length > 0) {
        const city = randItem(friendlyCities);
        targetLat = city.lat + randFloat(-15, 15);
        targetLng = city.lng + randFloat(-15, 15);
      } else {
        targetLat = base.lat + randFloat(-20, 20);
        targetLng = base.lng + randFloat(-20, 20);
      }
    }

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
      targetLat,
      targetLng,
      fuel: 25,
      maxFuel: 25,
      parentId: base.id,
      hp: 1,
      maxHp: 1,
    });
  }

  private launchMissile(state: GameState, unit: GameUnit, toLat: number, toLng: number): void {
    if (unit.missiles <= 0) return;
    unit.missiles--;
    unit.state = 'launching';
    // Set a game-time based revert instead of setTimeout (works with game speed)
    unit.lastLaunchTime = state.gameTime;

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

    // Immediately set to armed (launch animation is visual only)
    unit.state = 'armed';
  }
}
