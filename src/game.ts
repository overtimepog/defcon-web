
import type { GameState, GameUnit, UnitType, DefconLevel, City, GamePhase, Faction, ScoringMode, TerritoryId } from './definitions';
import { UNIT_CONFIGS, PLACEMENT_LIMITS, PLAYER_LAND_ZONES, PLAYER_NAVAL_ZONES, ENEMY_LAND_ZONES, ENEMY_NAVAL_ZONES, LAND_UNIT_TYPES, NAVAL_UNIT_TYPES, isInZones, buildCities, setActiveZones, TERRITORIES, TERRITORY_IDS } from './definitions';
import { uid, randFloat, geoDistance, fmtPop, lerpLatLng } from './utils';
import { AIController } from './ai';
import { debug } from './debug';

const MISSILE_SPEED = 0.035; // progress per second (~28s flight at 1x, ~1.4s at 20x)
const EXPLOSION_MAX_RADIUS = 0.55;
const EXPLOSION_DURATION = 2.5;
const NUKE_KILL_RADIUS_DEG = 6;
const ABM_RANGE_DEG = 15; // ABM intercept radius in degrees
const ABM_COOLDOWN = 3; // seconds between ABM shots
const SILO_AA_RANGE_DEG = 12; // anti-air range for silos in defense mode
const SILO_AA_COOLDOWN = 4; // seconds between anti-air shots
const ABM_INTERCEPT_CHANCE = 0.7; // 70% chance to successfully intercept
const SILO_LAUNCH_COOLDOWN = 8; // seconds between ICBM launches per silo
const SILO_SWITCH_DELAY = 15; // seconds to switch between defense/launch modes (real DEFCON)
const NAVAL_MOVE_SPEED = 0.15; // degrees per second for naval movement

export class Game {
  public state: GameState;
  private ai: AIController;
  private defconTimers: number[] = [0, 360, 360, 360, 360]; // 6 minutes per DEFCON level (real DEFCON timing)
  private lastTime = 0;
  private abmCooldowns: Map<string, number> = new Map(); // unitId -> last fire time

  // Cached allUnits to avoid repeated spread operations per frame
  private _allUnitsCache: GameUnit[] = [];
  private _allUnitsCacheKey = '';

  /** Get combined player+enemy units array, cached per frame */
  private getAllUnits(): GameUnit[] {
    const key = `${this.state.playerUnits.length}|${this.state.enemyUnits.length}|${Math.round(this.state.gameTime * 10)}`;
    if (key !== this._allUnitsCacheKey) {
      this._allUnitsCacheKey = key;
      this._allUnitsCache = [...this.state.playerUnits, ...this.state.enemyUnits];
    }
    return this._allUnitsCache;
  }

  constructor(scoringMode: ScoringMode = 'default', playerTerritory: TerritoryId = 'north_america', enemyTerritory: TerritoryId = 'russia') {
    // Set active zones based on territory selection
    setActiveZones(playerTerritory, enemyTerritory);
    this.ai = new AIController();
    this.state = this.createInitialState(scoringMode, playerTerritory, enemyTerritory);
  }

  private createInitialState(scoringMode: ScoringMode = 'default', playerTerritory: TerritoryId = 'north_america', enemyTerritory: TerritoryId = 'russia'): GameState {
    const cityData = buildCities(playerTerritory, enemyTerritory);
    const cities: City[] = cityData.map(c => ({ ...c, alive: true }));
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
      playerScore: scoringMode === 'survivor' ? 100 : 0,
      enemyScore: scoringMode === 'survivor' ? 100 : 0,
      selectedUnit: null,
      selectedPlacement: null,
      defconTimer: 360,
      gameTime: 0,
      aiCooldown: 3000,
      totalEnemyPop,
      totalPlayerPop,
      gameSpeed: 1,
      totalNukesAtStart: 0,
      victoryCountdown: -1,
      events: [],
      scoringMode,
    };

    // AI places enemy units
    this.ai.placeEnemyUnits(state);

    // Calculate total nukes at start (player + enemy)
    state.totalNukesAtStart = [
      ...state.playerUnits,
      ...state.enemyUnits,
    ].reduce((s, u) => s + (u.missiles ?? 0), 0);

    return state;
  }

  public update(timestamp: number): void {
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1) * this.state.gameSpeed;
    this.lastTime = timestamp;
    if (this.state.phase === 'ended') return;

    this.state.gameTime += dt;
    this.state.defconTimer -= dt;

    // Auto advance DEFCON
    if (this.state.defconTimer <= 0 && this.state.defcon > 1) {
      this.advanceDefcon();
    }

    // Move naval units
    this.updateNavalMovement(dt);

    // Move bombers
    this.updateBombers(dt);

    // Move missiles
    this.updateMissiles(dt);

    // ABM defense — silos in defense mode auto-intercept
    this.updateABMDefense(timestamp);

    // Naval combat (battleships, carriers vs subs)
    this.updateNavalCombat();

    // Update explosions
    this.updateExplosions(dt);

    // Update victory countdown
    this.updateVictoryCountdown(dt);

    // AI
    this.ai.tick(this.state, timestamp);

    // Update ghost detection
    this.updateGhosts();

    // Check win condition
    this.checkWinCondition();
  }

  private updateBombers(dt: number): void {
    const allUnits = this.getAllUnits();
    for (const unit of allUnits) {
      if (unit.state === 'destroyed') continue;

      // Update air units (bombers)
      if (unit.type === 'bomber') {
        this.updateAirUnit(unit, dt);
      }
      // Fighters are handled separately in updateFighterInterceptions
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
        // If close to any friendly airbase/carrier, reload nuke and refuel
        const friendlyBases = this.getAllUnits().filter(u =>
          u.faction === unit.faction &&
          (u.type === 'airbase' || u.type === 'carrier') &&
          u.state !== 'destroyed'
        );
        for (const base of friendlyBases) {
          const baseDist = geoDistance(unit.lat, unit.lng, base.lat, base.lng);
          if (baseDist < 3) {
            // Landed — reload nuke, refuel, and re-target
            unit.missiles = 1;
            unit.fuel = unit.maxFuel ?? 30;
            // Find a new enemy city target
            const enemyCities = this.state.cities.filter(c => c.faction !== unit.faction && c.alive);
            if (enemyCities.length > 0) {
              const newTarget = enemyCities[Math.floor(Math.random() * enemyCities.length)];
              unit.targetLat = newTarget.lat + randFloat(-2, 2);
              unit.targetLng = newTarget.lng + randFloat(-2, 2);
            } else {
              // No more targets — land for good
              unit.state = 'destroyed';
              if (base.bombersLaunched != null && base.bombersLaunched > 0) {
                base.bombersLaunched--;
              }
            }
            break;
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
    const parent = this.getAllUnits().find(u => u.id === unit.parentId);
    if (parent && parent.state !== 'destroyed') {
      unit.targetLat = parent.lat;
      unit.targetLng = parent.lng;
    }
  }

  private updateFighterInterceptions(dt: number): void {
    const allUnits = this.getAllUnits();
    const fighters = allUnits.filter(u => u.type === 'fighter' && u.state !== 'destroyed');

    for (const fighter of fighters) {
      if (fighter.targetLat == null) continue;

      // Consume fuel
      if (fighter.fuel != null) {
        fighter.fuel -= dt;
        if (fighter.fuel <= 0) {
          fighter.state = 'destroyed';
          return;
        }
        // Return to base when fuel low
        if (fighter.fuel < (fighter.maxFuel ?? 20) * 0.3) {
          this.returnToBase(fighter);
        }
      }

      // Move toward target
      const dist = geoDistance(fighter.lat, fighter.lng, fighter.targetLat, fighter.targetLng!);
      const speed = (fighter.speed ?? 0.8) * dt * 10;

      if (dist < 2) {
        // Check if near base — land
        if (fighter.parentId) {
          const parent = allUnits.find(u => u.id === fighter.parentId);
          if (parent && parent.state !== 'destroyed') {
            const baseDist = geoDistance(fighter.lat, fighter.lng, parent.lat, parent.lng);
            if (baseDist < 3) {
              fighter.state = 'destroyed';
              if (parent.fightersLaunched != null && parent.fightersLaunched > 0) {
                parent.fightersLaunched--;
              }
              continue;
            }
          }
        }
      } else {
        const fraction = Math.min(speed / dist, 1);
        fighter.lat += (fighter.targetLat! - fighter.lat) * fraction;
        fighter.lng += (fighter.targetLng! - fighter.lng) * fraction;
      }

      // Auto-intercept: find nearest enemy bomber within 8 degrees
      const enemyBombers = allUnits.filter(b =>
        b.type === 'bomber' &&
        b.faction !== fighter.faction &&
        b.state !== 'destroyed' &&
        geoDistance(fighter.lat, fighter.lng, b.lat, b.lng) < 8
      );

      // Also target enemy naval units (surfaced subs, battleships, carriers) within 6 degrees
      const enemyNaval = allUnits.filter(n =>
        (n.type === 'battleship' || n.type === 'carrier' ||
         (n.type === 'submarine' && !n.stealthed)) &&
        n.faction !== fighter.faction &&
        n.state !== 'destroyed' &&
        geoDistance(fighter.lat, fighter.lng, n.lat, n.lng) < 6
      );

      if (enemyBombers.length > 0) {
        const target = enemyBombers[0];
        // Set intercept course
        fighter.targetLat = target.lat;
        fighter.targetLng = target.lng;

        // If close enough, destroy bomber
        const interceptDist = geoDistance(fighter.lat, fighter.lng, target.lat, target.lng);
        if (interceptDist < 1.5) {
          target.hp -= 1;
          if (target.hp <= 0) {
            target.state = 'destroyed';
            target.missiles = 0;
            this.addEvent(fighter.faction, 'ENEMY BOMBER INTERCEPTED');
          }
          // Fighter continues patrol after kill
          if (fighter.parentId) {
            this.returnToBase(fighter);
          }
        }
      } else if (enemyNaval.length > 0) {
        // Strafe enemy naval units
        const target = enemyNaval[0];
        fighter.targetLat = target.lat;
        fighter.targetLng = target.lng;

        const strafeDist = geoDistance(fighter.lat, fighter.lng, target.lat, target.lng);
        if (strafeDist < 2) {
          target.hp -= 1;
          if (target.hp <= 0) {
            target.state = 'destroyed';
            target.missiles = 0;
            this.addEvent(fighter.faction, `ENEMY ${target.type.toUpperCase()} STRAFED`);
          }
          // Pull away after strafing
          fighter.targetLat = fighter.lat + randFloat(-10, 10);
          fighter.targetLng = fighter.lng + randFloat(-10, 10);
        }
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
      if (m.state === 'intercepted') {
        toRemove.push(m.id);
        continue;
      }
      m.progress += MISSILE_SPEED * dt;

      // Check if this missile should be intercepted at this progress point
      if (m.interceptAt != null && m.progress >= m.interceptAt) {
        m.state = 'intercepted';
        // Explosion at intercept point
        this.state.explosions.push({
          id: uid(),
          lat: m.interceptLat ?? m.toLat,
          lng: m.interceptLng ?? m.toLng,
          faction: (m.interceptFaction ?? m.faction) as 'player' | 'enemy',
          radius: 0.02,
          maxRadius: 0.2,
          alpha: 0.7,
          age: 0,
        });
        this.addEvent(
          (m.interceptFaction ?? m.faction) as 'player' | 'enemy',
          'INCOMING NUKE INTERCEPTED'
        );
        continue;
      }

      if (m.progress >= 1) {
        m.progress = 1;
        m.state = 'exploded';
        m.explodeTimer = 3;
        if (m.isNuke) {
          this.handleImpact(m.toLat, m.toLng, m.faction);
        }
      }
    }
    if (toRemove.length > 0) {
      const removeSet = new Set(toRemove);
      this.state.missiles = this.state.missiles.filter(m => !removeSet.has(m.id));
    }
  }

  /** ABM defense + anti-air: silos in defense mode auto-fire at incoming missiles, bombers, and fighters */
  private updateABMDefense(now: number): void {
    if (this.state.defcon > 3) return;

    const allUnits = this.getAllUnits();
    const allSilos = allUnits.filter(u => u.type === 'silo' && u.state !== 'destroyed');

    for (const silo of allSilos) {
      if (silo.mode !== 'defense') continue;
      if (silo.missiles <= 0) continue;
      if (this.isSiloSwitching(silo)) continue;

      // --- 1. Anti-missile defense (ABM) ---
      const abmKey = silo.id;
      const lastAbmFire = this.abmCooldowns.get(abmKey) ?? 0;
      if (now - lastAbmFire >= ABM_COOLDOWN * 1000) {
        const incomingMissiles = this.state.missiles.filter(m =>
          m.state === 'flying' && m.faction !== silo.faction && m.isNuke
        );

        let closestMissile = null;
        let closestDist = Infinity;

        for (const m of incomingMissiles) {
          const [curLat, curLng] = lerpLatLng(m.fromLat, m.fromLng, m.toLat, m.toLng, m.progress);
          const dist = geoDistance(silo.lat, silo.lng, curLat, curLng);
          const targetDist = geoDistance(silo.lat, silo.lng, m.toLat, m.toLng);

          if ((dist < ABM_RANGE_DEG || targetDist < ABM_RANGE_DEG) && dist < closestDist) {
            closestDist = dist;
            closestMissile = m;
          }
        }

        if (closestMissile) {
          silo.missiles--;
          this.abmCooldowns.set(abmKey, now);
          debug.log('abm', `ABM fired by ${silo.faction} silo at incoming nuke (dist: ${closestDist.toFixed(1)}°)`);

          const interceptLat = closestMissile.fromLat + (closestMissile.toLat - closestMissile.fromLat) * Math.min(closestMissile.progress + 0.2, 0.95);
          const interceptLng = closestMissile.fromLng + (closestMissile.toLng - closestMissile.fromLng) * Math.min(closestMissile.progress + 0.2, 0.95);

          // Launch ABM interceptor arc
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
            isNuke: false,
          });

          // Probabilistic intercept — mark for interception based on progress
          // Store intercept data on the missile for processing in updateMissiles
          if (Math.random() < ABM_INTERCEPT_CHANCE) {
            closestMissile.interceptAt = Math.min(closestMissile.progress + 0.15, 0.95);
            closestMissile.interceptLat = interceptLat;
            closestMissile.interceptLng = interceptLng;
            closestMissile.interceptFaction = silo.faction;
          }
          continue; // prioritize ABM over AA
        }
      }

      // --- 2. Anti-air defense (shoot bombers and fighters) ---
      const aaKey = `silo_aa_${silo.id}`;
      const lastAaFire = this.abmCooldowns.get(aaKey) ?? 0;
      if (this.state.gameTime - lastAaFire < SILO_AA_COOLDOWN) continue;

      const enemyAir = allUnits.filter(u =>
        (u.type === 'bomber' || u.type === 'fighter') &&
        u.faction !== silo.faction &&
        u.state !== 'destroyed' &&
        geoDistance(silo.lat, silo.lng, u.lat, u.lng) < SILO_AA_RANGE_DEG
      );

      if (enemyAir.length > 0) {
        // Prioritize bombers over fighters
        const target = enemyAir.find(u => u.type === 'bomber') ?? enemyAir[0];
        this.abmCooldowns.set(aaKey, this.state.gameTime);

        // Visual: short non-nuke arc toward air target
        this.state.missiles.push({
          id: uid(),
          faction: silo.faction,
          fromLat: silo.lat,
          fromLng: silo.lng,
          toLat: target.lat,
          toLng: target.lng,
          progress: 0.4,
          state: 'flying',
          explodeTimer: 0,
          isNuke: false,
        });

        target.hp -= 1;
        if (target.hp <= 0) {
          target.state = 'destroyed';
          target.missiles = 0;
          this.addEvent(silo.faction, `ENEMY ${target.type.toUpperCase()} SHOT DOWN BY AIR DEFENSE`);
        }
      }
    }
  }

  private handleImpact(lat: number, lng: number, faction: string): void {
    debug.log('combat', `NUCLEAR IMPACT at [${lat.toFixed(1)}, ${lng.toFixed(1)}] by ${faction}`);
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

        // Scoring based on mode
        const mode = this.state.scoringMode;
        if (mode === 'default') {
          // Default: +2 per enemy megadeath, -1 per own megadeath
          if (city.faction !== faction) {
            if (faction === 'player') this.state.playerScore += killed * 2;
            else this.state.enemyScore += killed * 2;
          } else {
            if (faction === 'player') this.state.playerScore -= killed;
            else this.state.enemyScore -= killed;
          }
        } else if (mode === 'genocide') {
          // Genocide: +1 per enemy megadeath only
          if (city.faction !== faction) {
            if (faction === 'player') this.state.playerScore += killed;
            else this.state.enemyScore += killed;
          }
        } else if (mode === 'survivor') {
          // Survivor: lose points for own population killed
          if (city.faction === 'player') {
            this.state.playerScore -= killed;
          } else {
            this.state.enemyScore -= killed;
          }
        }
      }
    }

    // Damage units in range (HP-based)
    const allUnits = this.getAllUnits();
    for (const unit of allUnits) {
      if (unit.state === 'destroyed') continue;
      const dist = geoDistance(lat, lng, unit.lat, unit.lng);
      if (dist < NUKE_KILL_RADIUS_DEG * 0.6) {
        unit.hp -= 1;
        if (unit.hp <= 0) {
          unit.state = 'destroyed';
          unit.missiles = 0;
          this.addEvent(faction as 'player' | 'enemy', `${unit.faction.toUpperCase()} ${unit.type.toUpperCase()} DESTROYED`);
        }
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
    if (toRemove.length > 0) {
      const removeSet = new Set(toRemove);
      this.state.explosions = this.state.explosions.filter(e => !removeSet.has(e.id));
    }
  }

  public advanceDefcon(): void {
    if (this.state.defcon <= 1) return;
    this.state.defcon = (this.state.defcon - 1) as DefconLevel;
    debug.log('defcon', `DEFCON ${this.state.defcon} — phase transition`);

    // Phase durations: 6 minutes per level (real DEFCON), DEFCON 1 = no timer (war until end)
    const timerMap: Record<number, number> = { 4: 360, 3: 360, 2: 360, 1: 0 };
    this.state.defconTimer = timerMap[this.state.defcon] ?? 0;

    // Update phase based on DEFCON level
    const phaseMap: Record<number, GameState['phase']> = {
      4: 'defcon4',
      3: 'defcon3',
      2: 'defcon2',
      1: 'combat',
    };
    this.state.phase = phaseMap[this.state.defcon] ?? this.state.phase;

    // DEFCON 4: Radars activate, fleets can move, placement continues
    if (this.state.defcon === 4) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'radar') u.state = 'armed';
      }
    }

    // DEFCON 3: Placement ENDS, bombers can launch, silos can toggle mode
    if (this.state.defcon === 3) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'silo') {
          u.state = 'armed';
          if (!u.mode) u.mode = 'defense';
        }
      }
    }

    // DEFCON 2: Naval combat enabled, prepare for war
    if (this.state.defcon === 2) {
      for (const u of [...this.state.playerUnits, ...this.state.enemyUnits]) {
        if (u.type === 'fleet') u.state = 'armed';
      }
    }

    // DEFCON 1: Full nuclear war — all weapons live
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
    const maxBombers = unit.type === 'airbase' ? 5 : 5;
    if (launched >= maxBombers) return false;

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
      hp: 1,
      maxHp: 1,
    };

    this.state.playerUnits.push(bomber);
    return true;
  }

  /** Launch a fighter from an airbase or carrier */
  public launchFighterFrom(unitId: string): boolean {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.state === 'destroyed') return false;
    if (unit.type !== 'airbase' && unit.type !== 'carrier') return false;
    if (this.state.defcon > 3) return false;

    const maxFighters = unit.type === 'airbase' ? 5 : 5;
    const launched = unit.fightersLaunched ?? 0;
    if (launched >= maxFighters) return false;

    unit.fightersLaunched = launched + 1;

    const fighter: GameUnit = {
      id: uid(),
      type: 'fighter',
      faction: 'player',
      lat: unit.lat,
      lng: unit.lng,
      state: 'moving',
      missiles: 0,
      maxMissiles: 0,
      selected: false,
      speed: 0.8,
      targetLat: unit.lat + randFloat(-20, 20),
      targetLng: unit.lng + randFloat(-20, 20),
      fuel: 20,
      maxFuel: 20,
      parentId: unit.id,
      hp: 1,
      maxHp: 1,
    };

    this.state.playerUnits.push(fighter);
    return true;
  }

  /** Toggle silo between launch and defense mode — takes SILO_SWITCH_DELAY seconds */
  public toggleSiloMode(unitId: string): void {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.type !== 'silo' || unit.state === 'destroyed') return;
    // If already switching, ignore
    if (unit.switchingUntil && unit.switchingUntil > this.state.gameTime) return;
    unit.mode = unit.mode === 'launch' ? 'defense' : 'launch';
    unit.switchingUntil = this.state.gameTime + SILO_SWITCH_DELAY;
  }

  /** Check if a silo is currently switching modes */
  public isSiloSwitching(unit: GameUnit): boolean {
    return unit.type === 'silo' && !!unit.switchingUntil && unit.switchingUntil > this.state.gameTime;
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
    const hpMap: Record<string, number> = { silo: 3, radar: 1, airbase: 2, submarine: 1, battleship: 3, carrier: 2, bomber: 1 };
    const defaultHp = hpMap[type] ?? 2;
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
      hp: defaultHp,
      maxHp: defaultHp,
    };

    // Silos start in defense mode
    if (type === 'silo') {
      unit.mode = 'defense';
    }

    // Submarines start stealthed in passive sonar mode
    if (type === 'submarine') {
      unit.stealthed = true;
      unit.sonarMode = 'passive';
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

    // Silo switching — can't fire during mode switch
    if (unit.type === 'silo' && this.isSiloSwitching(unit)) return false;

    // Silo launch cooldown
    if (unit.type === 'silo') {
      const timeSinceLast = this.state.gameTime - (unit.lastLaunchTime ?? 0);
      if (unit.lastLaunchTime && timeSinceLast < SILO_LAUNCH_COOLDOWN) return false;
    }

    // Non-combat units can't launch
    if (unit.type === 'radar' || unit.type === 'airbase' || unit.type === 'carrier' || unit.type === 'battleship') return false;

    // Submarines must be in launch mode and surfaced
    if (unit.type === 'submarine') {
      if (unit.sonarMode !== 'launch') return false;
      if (unit.stealthed) {
        unit.stealthed = false;
        unit.state = 'armed';
        return false; // surface this tick, can fire next
      }
    }

    unit.lastLaunchTime = this.state.gameTime;
    this.launchMissileFromUnit(unit, lat, lng);
    this.addEvent('player', `${unit.type.toUpperCase()} LAUNCHED MISSILE`);
    return true;
  }

  private launchMissileFromUnit(unit: GameUnit, toLat: number, toLng: number): void {
    if (unit.missiles <= 0) return;
    unit.missiles--;
    if (unit.type === 'silo' || unit.type === 'fleet') unit.state = 'armed';

    const missile = {
      id: uid(),
      faction: unit.faction,
      fromLat: unit.lat,
      fromLng: unit.lng,
      toLat,
      toLng,
      progress: 0,
      state: 'flying' as const,
      explodeTimer: 0,
      isNuke: true,
    };
    this.state.missiles.push(missile);
    debug.log('missile', `NUKE launched by ${unit.faction} ${unit.type} → [${toLat.toFixed(1)}, ${toLng.toFixed(1)}]`, {
      id: missile.id, from: [unit.lat.toFixed(1), unit.lng.toFixed(1)], to: [toLat.toFixed(1), toLng.toFixed(1)],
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
      if (unit.type === 'radar' || unit.type === 'fighter') continue;
      if (unit.type === 'submarine' && unit.sonarMode !== 'launch') continue;
      while (unit.missiles > 0 && enemyCities.length > 0) {
        const target = enemyCities[cityIdx % enemyCities.length];
        this.launchMissileFromUnit(unit, target.lat + randFloat(-3,3), target.lng + randFloat(-3,3));
        cityIdx++;
      }
    }
  }

  /** Move naval units toward their target */
  private updateNavalMovement(dt: number): void {
    const navalTypes = ['submarine', 'battleship', 'carrier'];
    const allUnits = this.getAllUnits();
    for (const unit of allUnits) {
      if (unit.state === 'destroyed') continue;
      if (!navalTypes.includes(unit.type)) continue;
      if (unit.targetLat == null || unit.targetLng == null) continue;

      const dist = geoDistance(unit.lat, unit.lng, unit.targetLat, unit.targetLng);
      if (dist < 2) {
        // Arrived
        unit.targetLat = undefined;
        unit.targetLng = undefined;
        if (unit.state === 'moving') unit.state = 'idle';
        continue;
      }

      const speed = (unit.speed ?? NAVAL_MOVE_SPEED) * dt * 10;
      const fraction = Math.min(speed / dist, 1);
      const nextLat = unit.lat + (unit.targetLat - unit.lat) * fraction;
      const nextLng = unit.lng + (unit.targetLng - unit.lng) * fraction;

      // Prevent naval units from crossing land
      if (isInZones(nextLat, nextLng, [...PLAYER_LAND_ZONES, ...ENEMY_LAND_ZONES])) {
        // Cancel movement — unit arrived at coast
        unit.targetLat = undefined;
        unit.targetLng = undefined;
        if (unit.state === 'moving') unit.state = 'idle';
        continue;
      }

      unit.lat = nextLat;
      unit.lng = nextLng;
      unit.state = 'moving';
    }
  }

  /** Battleship auto-attack enemy surface ships + bombers; Carrier depth charges vs subs */
  private updateNavalCombat(): void {
    if (this.state.defcon > 2) return;
    const allUnits = this.getAllUnits();

    // Battleship anti-air: shoot down enemy bombers in range
    for (const unit of allUnits) {
      if (unit.state === 'destroyed' || unit.type !== 'battleship') continue;
      const aaKey = `aa_${unit.id}`;
      const lastAA = this.abmCooldowns.get(aaKey) ?? 0;
      if (this.state.gameTime - lastAA < 4) continue;

      const enemyBombers = allUnits.filter(b =>
        b.type === 'bomber' &&
        b.faction !== unit.faction &&
        b.state !== 'destroyed' &&
        geoDistance(unit.lat, unit.lng, b.lat, b.lng) < 6
      );
      if (enemyBombers.length > 0) {
        const target = enemyBombers[0];
        this.abmCooldowns.set(aaKey, this.state.gameTime);
        target.hp -= 1;
        if (target.hp <= 0) {
          target.state = 'destroyed';
          target.missiles = 0;
          this.addEvent(unit.faction, 'BOMBER SHOT DOWN BY BATTLESHIP');
        }
      }
    }

    for (const unit of allUnits) {
      if (unit.state === 'destroyed') continue;

      // Battleship: attack enemy surface ships within 8 degrees
      if (unit.type === 'battleship') {
        const cooldownKey = `naval_${unit.id}`;
        const lastFire = this.abmCooldowns.get(cooldownKey) ?? 0;
        if (this.state.gameTime - lastFire < 5) continue;

        const enemies = allUnits.filter(e =>
          e.faction !== unit.faction &&
          e.state !== 'destroyed' &&
          (e.type === 'battleship' || e.type === 'carrier') &&
          geoDistance(unit.lat, unit.lng, e.lat, e.lng) < 8
        );

        if (enemies.length > 0) {
          const target = enemies[0];
          this.abmCooldowns.set(cooldownKey, this.state.gameTime);
          // Visual: short-range non-nuke arc
          this.state.missiles.push({
            id: uid(),
            faction: unit.faction,
            fromLat: unit.lat,
            fromLng: unit.lng,
            toLat: target.lat,
            toLng: target.lng,
            progress: 0.5, // starts halfway — short range
            state: 'flying',
            explodeTimer: 0,
            isNuke: false,
          });
          target.hp -= 1;
          if (target.hp <= 0) {
            target.state = 'destroyed';
            target.missiles = 0;
            this.addEvent(unit.faction, `${target.type.toUpperCase()} SUNK`);
          }
        }
      }

      // Battleship: depth charges vs submarines within 5 degrees
      if (unit.type === 'battleship') {
        const subKey = `sub_${unit.id}`;
        const lastSubFire = this.abmCooldowns.get(subKey) ?? 0;
        if (this.state.gameTime - lastSubFire >= 6) {
          const subs = allUnits.filter(e =>
            e.faction !== unit.faction &&
            e.state !== 'destroyed' &&
            e.type === 'submarine' &&
            geoDistance(unit.lat, unit.lng, e.lat, e.lng) < 5
          );

          if (subs.length > 0) {
            const target = subs[0];
            this.abmCooldowns.set(subKey, this.state.gameTime);
            target.stealthed = false;
            target.hp -= 1;
            this.state.explosions.push({
              id: uid(),
              lat: target.lat,
              lng: target.lng,
              faction: unit.faction,
              radius: 0.02,
              maxRadius: 0.12,
              alpha: 0.4,
              age: 0,
            });
            if (target.hp <= 0) {
              target.state = 'destroyed';
              target.missiles = 0;
              this.addEvent(unit.faction, 'SUBMARINE SUNK BY BATTLESHIP');
            }
          }
        }
      }

      // Carrier: depth charges vs submarines within 6 degrees
      if (unit.type === 'carrier') {
        const cooldownKey = `depth_${unit.id}`;
        const lastFire = this.abmCooldowns.get(cooldownKey) ?? 0;
        if (this.state.gameTime - lastFire < 8) continue;

        const subs = allUnits.filter(e =>
          e.faction !== unit.faction &&
          e.state !== 'destroyed' &&
          e.type === 'submarine' &&
          geoDistance(unit.lat, unit.lng, e.lat, e.lng) < 6
        );

        if (subs.length > 0) {
          const target = subs[0];
          this.abmCooldowns.set(cooldownKey, this.state.gameTime);
          // Reveal sub
          target.stealthed = false;
          target.hp -= 1;
          // Small explosion ring at sub location
          this.state.explosions.push({
            id: uid(),
            lat: target.lat,
            lng: target.lng,
            faction: unit.faction,
            radius: 0.02,
            maxRadius: 0.15,
            alpha: 0.5,
            age: 0,
          });
          if (target.hp <= 0) {
            target.state = 'destroyed';
            target.missiles = 0;
            this.addEvent(unit.faction, 'SUBMARINE SUNK BY DEPTH CHARGES');
          }
        }
      }
    }
  }

  /** Victory countdown: when 80% of nukes are used, start countdown */
  private updateVictoryCountdown(dt: number): void {
    if (this.state.phase !== 'combat') return;
    if (this.state.totalNukesAtStart <= 0) return;

    if (this.state.victoryCountdown < 0) {
      // Check if 80% of nukes are expended
      const allUnits = this.getAllUnits();
      const remainingNukes = allUnits
        .filter(u => u.state !== 'destroyed')
        .reduce((s, u) => s + u.missiles, 0);
      const usedFraction = 1 - (remainingNukes / this.state.totalNukesAtStart);
      if (usedFraction >= 0.8) {
        this.state.victoryCountdown = 120; // 120 seconds
        this.addEvent('player', 'VICTORY COUNTDOWN INITIATED — 80% OF NUKES EXPENDED');
      }
    } else {
      this.state.victoryCountdown -= dt;
      if (this.state.victoryCountdown <= 0) {
        this.state.victoryCountdown = 0;
        this.state.phase = 'ended';
      }
    }
  }

  /** Move a naval unit to a destination */
  public moveNavalUnit(unitId: string, lat: number, lng: number): boolean {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.state === 'destroyed') return false;
    if (!['submarine', 'battleship', 'carrier'].includes(unit.type)) return false;
    unit.targetLat = lat;
    unit.targetLng = lng;
    unit.state = 'moving';
    if (!unit.speed) unit.speed = NAVAL_MOVE_SPEED;
    return true;
  }

  /** Cycle submarine sonar mode: passive → active → launch → passive */
  public cycleSubMode(unitId: string): string | null {
    const unit = this.state.playerUnits.find(u => u.id === unitId);
    if (!unit || unit.type !== 'submarine' || unit.state === 'destroyed') return null;
    const modes: Array<'passive' | 'active' | 'launch'> = ['passive', 'active', 'launch'];
    const current = unit.sonarMode ?? 'passive';
    const nextIdx = (modes.indexOf(current) + 1) % modes.length;
    unit.sonarMode = modes[nextIdx];
    // Update stealth based on mode
    unit.stealthed = unit.sonarMode === 'passive';
    return unit.sonarMode;
  }

  /** Update ghost detection — record last-known positions for enemy units */
  private updateGhosts(): void {
    const GHOST_FADE_TIME = 30; // ghosts for mobile units fade after 30s

    for (const unit of this.state.enemyUnits) {
      if (unit.state === 'destroyed') continue;

      const isStationary = unit.type === 'silo' || unit.type === 'radar' || unit.type === 'airbase';

      // Mark ghost when unit is launching (reveals position)
      if (unit.state === 'launching' || unit.state === 'armed') {
        if (unit.type === 'silo' && unit.mode === 'launch') {
          // Silo in launch mode reveals itself
          unit.ghostLat = unit.lat;
          unit.ghostLng = unit.lng;
          unit.ghostTime = this.state.gameTime;
          unit.ghostPersist = true; // buildings persist
        }
      }

      // Detected by player radar/units — set ghost
      const detected = this.state.playerUnits.some(pu => {
        if (pu.state === 'destroyed') return false;
        const range = pu.type === 'radar' ? 30 : pu.type === 'silo' ? 15 : 10;
        return geoDistance(pu.lat, pu.lng, unit.lat, unit.lng) < range;
      });

      if (detected) {
        unit.ghostLat = unit.lat;
        unit.ghostLng = unit.lng;
        unit.ghostTime = this.state.gameTime;
        unit.ghostPersist = isStationary;
      }

      // Fade mobile ghosts after GHOST_FADE_TIME
      if (!unit.ghostPersist && unit.ghostTime != null) {
        if (this.state.gameTime - unit.ghostTime > GHOST_FADE_TIME) {
          unit.ghostLat = undefined;
          unit.ghostLng = undefined;
          unit.ghostTime = undefined;
        }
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

  public setSpeed(speed: number): void {
    if ([1, 4, 10, 20].includes(speed)) {
      this.state.gameSpeed = speed;
    }
  }

  public addEvent(faction: Faction, message: string): void {
    this.state.events.unshift({ id: uid(), faction, message, time: this.state.gameTime });
    if (this.state.events.length > 20) {
      this.state.events.length = 20;
    }
  }
}
