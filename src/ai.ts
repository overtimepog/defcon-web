
import type { GameState, GameUnit, Faction } from './definitions';
import { uid, randItem, randFloat } from './utils';

/**
 * Simple AI that manages enemy units, places them, and launches missiles
 * during DEFCON 1 combat phase.
 */
export class AIController {
  private lastLaunchTime = 0;

  /** Called once after game state is initialized to set up enemy positions */
  public placeEnemyUnits(state: GameState): void {
    // Enemy gets silos near their cities
    const enemyCities = state.cities.filter(c => c.faction === 'enemy' && c.alive);
    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);

    // Place 3 silos
    for (let i = 0; i < 3; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      state.enemyUnits.push({
        id: uid(),
        type: 'silo',
        faction: 'enemy',
        lat: anchor.lat + randFloat(-8, 8),
        lng: anchor.lng + randFloat(-8, 8),
        state: 'idle',
        missiles: 8,
        maxMissiles: 8,
        selected: false,
      });
    }

    // Place 2 fleets
    for (let i = 0; i < 2; i++) {
      state.enemyUnits.push({
        id: uid(),
        type: 'fleet',
        faction: 'enemy',
        lat: randFloat(20, 60),
        lng: randFloat(60, 180),
        state: 'idle',
        missiles: 10,
        maxMissiles: 10,
        selected: false,
      });
    }

    // Place 1 radar
    state.enemyUnits.push({
      id: uid(),
      type: 'radar',
      faction: 'enemy',
      lat: randFloat(45, 65),
      lng: randFloat(30, 80),
      state: 'idle',
      missiles: 0,
      maxMissiles: 0,
      selected: false,
    });

    // Place 2 bombers
    for (let i = 0; i < 2; i++) {
      const anchor = enemyCities[i % enemyCities.length];
      state.enemyUnits.push({
        id: uid(),
        type: 'bomber',
        faction: 'enemy',
        lat: anchor.lat + randFloat(-5, 5),
        lng: anchor.lng + randFloat(-5, 5),
        state: 'idle',
        missiles: 4,
        maxMissiles: 4,
        selected: false,
        speed: randFloat(0.3, 0.5),
        targetLat: playerCities[0].lat + randFloat(-5, 5),
        targetLng: playerCities[0].lng + randFloat(-5, 5),
      });
    }
  }

  /** AI tick — called every frame during combat */
  public tick(state: GameState, now: number): void {
    if (state.defcon > 1 || state.phase !== 'combat') return;

    const cooldown = state.aiCooldown;
    if (now - this.lastLaunchTime < cooldown) return;

    const playerCities = state.cities.filter(c => c.faction === 'player' && c.alive);
    if (playerCities.length === 0) return;

    // Pick an armed unit with missiles
    const units = state.enemyUnits.filter(
      u => u.state !== 'destroyed' && u.missiles > 0 && u.type !== 'radar'
    );
    if (units.length === 0) return;

    const unit = randItem(units);
    const target = randItem(playerCities);

    // Launch missile
    this.launchMissile(state, unit, target.lat, target.lng);
    this.lastLaunchTime = now;
    state.aiCooldown = randFloat(1500, 4000);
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
