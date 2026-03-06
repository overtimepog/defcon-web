
// Game constants and type definitions

export const DEFCON_PHASES = [5, 4, 3, 2, 1] as const;
export type DefconLevel = 5 | 4 | 3 | 2 | 1;

export type Faction = 'player' | 'enemy';
export type UnitType = 'silo' | 'fleet' | 'radar' | 'bomber' | 'fighter' | 'airbase' | 'submarine' | 'battleship' | 'carrier';
export type UnitState = 'idle' | 'armed' | 'launching' | 'destroyed' | 'moving';
export type MissileState = 'flying' | 'exploded' | 'intercepted';

export interface City {
  id: string;
  name: string;
  faction: Faction;
  lat: number;
  lng: number;
  population: number; // in millions
  alive: boolean;
}

export interface GameUnit {
  id: string;
  type: UnitType;
  faction: Faction;
  lat: number;
  lng: number;
  state: UnitState;
  missiles: number;
  maxMissiles: number;
  selected: boolean;
  // silo mode: 'launch' = ICBM offense, 'defense' = ABM anti-missile
  mode?: 'launch' | 'defense';
  // silo mode switching: timestamp when switch completes (game time)
  switchingUntil?: number;
  // movement / air unit
  targetLat?: number;
  targetLng?: number;
  speed?: number;
  // submarine stealth
  stealthed?: boolean;
  // air unit fuel (seconds remaining)
  fuel?: number;
  maxFuel?: number;
  // parent unit (airbase/carrier that spawned this)
  parentId?: string;
  // fighters spawned (for carriers/airbases)
  fightersLaunched?: number;
  bombersLaunched?: number;
  // health
  hp: number;
  maxHp: number;
  // submarine sonar mode
  sonarMode?: 'passive' | 'active' | 'launch';
  // last missile launch timestamp
  lastLaunchTime?: number;
  // ghost detection: last known position when unit was detected
  ghostLat?: number;
  ghostLng?: number;
  ghostTime?: number; // game time when ghost was created
  ghostPersist?: boolean; // true for stationary units (silos, radars, airbases)
}

export interface Missile {
  id: string;
  faction: Faction;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  progress: number; // 0..1
  state: MissileState;
  explodeTimer: number;
  isNuke: boolean;
  // ABM interception data (set when an ABM targets this missile)
  interceptAt?: number; // progress value at which interception occurs
  interceptLat?: number;
  interceptLng?: number;
  interceptFaction?: Faction;
}

export interface Explosion {
  id: string;
  lat: number;
  lng: number;
  faction: Faction;
  radius: number;
  maxRadius: number;
  alpha: number;
  age: number;
}

export type GamePhase = 'placement' | 'defcon4' | 'defcon3' | 'defcon2' | 'combat' | 'ended';
export type ScoringMode = 'default' | 'genocide' | 'survivor';

export interface GameEvent {
  id: string;
  time: number;
  faction: Faction;
  message: string;
}

export interface GameState {
  defcon: DefconLevel;
  phase: GamePhase;
  playerUnits: GameUnit[];
  enemyUnits: GameUnit[];
  missiles: Missile[];
  explosions: Explosion[];
  cities: City[];
  playerScore: number;   // enemy population killed (millions)
  enemyScore: number;    // player population killed (millions)
  selectedUnit: string | null;
  selectedPlacement: UnitType | null;
  defconTimer: number;
  gameTime: number;
  aiCooldown: number;
  totalEnemyPop: number;
  totalPlayerPop: number;
  gameSpeed: number;
  totalNukesAtStart: number;
  victoryCountdown: number;
  events: GameEvent[];
  scoringMode: ScoringMode;
}

// Territory system — matches real DEFCON's 6 playable regions
export type TerritoryId = 'north_america' | 'south_america' | 'europe' | 'russia' | 'africa' | 'south_asia';

export interface Territory {
  id: TerritoryId;
  name: string;
  color: string;
  focusLat: number;
  focusLng: number;
  landZones: TerritoryZone[];
  navalZones: TerritoryZone[];
  cities: Omit<City, 'alive' | 'faction'>[];
}

export const TERRITORIES: Record<TerritoryId, Territory> = {
  north_america: {
    id: 'north_america',
    name: 'NORTH AMERICA',
    color: '#00A2FF',
    focusLat: 40, focusLng: -100,
    landZones: [
      { name: 'North America', minLat: 25, maxLat: 72, minLng: -170, maxLng: -50 },
    ],
    navalZones: [
      { name: 'N. Atlantic', minLat: 10, maxLat: 70, minLng: -80, maxLng: -10 },
      { name: 'E. Pacific', minLat: 10, maxLat: 65, minLng: -170, maxLng: -100 },
      { name: 'Gulf of Mexico', minLat: 18, maxLat: 30, minLng: -98, maxLng: -80 },
    ],
    cities: [
      { id: 'nyc', name: 'New York', lat: 40.71, lng: -74.00, population: 8.3 },
      { id: 'la', name: 'Los Angeles', lat: 34.05, lng: -118.24, population: 4.0 },
      { id: 'chi', name: 'Chicago', lat: 41.88, lng: -87.63, population: 2.7 },
      { id: 'hou', name: 'Houston', lat: 29.76, lng: -95.37, population: 2.3 },
      { id: 'tor', name: 'Toronto', lat: 43.65, lng: -79.38, population: 2.9 },
      { id: 'wdc', name: 'Washington DC', lat: 38.91, lng: -77.04, population: 5.3 },
      { id: 'sf', name: 'San Francisco', lat: 37.77, lng: -122.42, population: 0.9 },
      { id: 'sea', name: 'Seattle', lat: 47.61, lng: -122.33, population: 0.7 },
      { id: 'mia', name: 'Miami', lat: 25.76, lng: -80.19, population: 0.5 },
      { id: 'mtl', name: 'Montreal', lat: 45.50, lng: -73.57, population: 1.8 },
    ],
  },
  south_america: {
    id: 'south_america',
    name: 'SOUTH AMERICA',
    color: '#44DD44',
    focusLat: -15, focusLng: -55,
    landZones: [
      { name: 'South America', minLat: -56, maxLat: 15, minLng: -82, maxLng: -34 },
    ],
    navalZones: [
      { name: 'S. Atlantic', minLat: -60, maxLat: 10, minLng: -70, maxLng: 0 },
      { name: 'S. Pacific', minLat: -50, maxLat: 10, minLng: -120, maxLng: -70 },
      { name: 'Caribbean', minLat: 10, maxLat: 25, minLng: -85, maxLng: -60 },
    ],
    cities: [
      { id: 'sao', name: 'Sao Paulo', lat: -23.55, lng: -46.63, population: 12.3 },
      { id: 'bue', name: 'Buenos Aires', lat: -34.60, lng: -58.38, population: 3.1 },
      { id: 'rio', name: 'Rio de Janeiro', lat: -22.91, lng: -43.17, population: 6.7 },
      { id: 'bog', name: 'Bogota', lat: 4.71, lng: -74.07, population: 7.4 },
      { id: 'lim', name: 'Lima', lat: -12.05, lng: -77.04, population: 9.7 },
      { id: 'stg', name: 'Santiago', lat: -33.45, lng: -70.67, population: 5.6 },
      { id: 'car', name: 'Caracas', lat: 10.49, lng: -66.88, population: 2.1 },
      { id: 'bra', name: 'Brasilia', lat: -15.79, lng: -47.88, population: 3.0 },
    ],
  },
  europe: {
    id: 'europe',
    name: 'EUROPE',
    color: '#FFAA00',
    focusLat: 48, focusLng: 10,
    landZones: [
      { name: 'Europe', minLat: 35, maxLat: 71, minLng: -15, maxLng: 40 },
    ],
    navalZones: [
      { name: 'N. Atlantic', minLat: 45, maxLat: 70, minLng: -30, maxLng: -5 },
      { name: 'Mediterranean', minLat: 30, maxLat: 46, minLng: -6, maxLng: 36 },
      { name: 'North Sea', minLat: 50, maxLat: 62, minLng: -5, maxLng: 10 },
    ],
    cities: [
      { id: 'lon', name: 'London', lat: 51.51, lng: -0.13, population: 8.9 },
      { id: 'par', name: 'Paris', lat: 48.85, lng: 2.35, population: 2.1 },
      { id: 'ber', name: 'Berlin', lat: 52.52, lng: 13.41, population: 3.6 },
      { id: 'mad', name: 'Madrid', lat: 40.42, lng: -3.70, population: 3.3 },
      { id: 'rom', name: 'Rome', lat: 41.90, lng: 12.50, population: 2.9 },
      { id: 'ams', name: 'Amsterdam', lat: 52.37, lng: 4.90, population: 0.9 },
      { id: 'sto', name: 'Stockholm', lat: 59.33, lng: 18.07, population: 1.0 },
      { id: 'war', name: 'Warsaw', lat: 52.23, lng: 21.01, population: 1.8 },
      { id: 'lis', name: 'Lisbon', lat: 38.72, lng: -9.14, population: 0.5 },
      { id: 'ath', name: 'Athens', lat: 37.98, lng: 23.73, population: 3.2 },
    ],
  },
  russia: {
    id: 'russia',
    name: 'RUSSIA',
    color: '#FF5555',
    focusLat: 55, focusLng: 60,
    landZones: [
      { name: 'Russia', minLat: 40, maxLat: 80, minLng: 25, maxLng: 180 },
    ],
    navalZones: [
      { name: 'Barents Sea', minLat: 65, maxLat: 80, minLng: 15, maxLng: 60 },
      { name: 'Sea of Japan', minLat: 35, maxLat: 52, minLng: 128, maxLng: 145 },
      { name: 'Black Sea', minLat: 41, maxLat: 47, minLng: 27, maxLng: 42 },
      { name: 'W. Pacific', minLat: 25, maxLat: 50, minLng: 140, maxLng: 170 },
    ],
    cities: [
      { id: 'mos', name: 'Moscow', lat: 55.75, lng: 37.62, population: 12.5 },
      { id: 'len', name: 'St Petersburg', lat: 59.94, lng: 30.32, population: 5.1 },
      { id: 'kiv', name: 'Kiev', lat: 50.45, lng: 30.52, population: 2.9 },
      { id: 'mns', name: 'Minsk', lat: 53.90, lng: 27.57, population: 2.0 },
      { id: 'nov', name: 'Novosibirsk', lat: 54.99, lng: 82.90, population: 1.6 },
      { id: 'vlv', name: 'Vladivostok', lat: 43.11, lng: 131.87, population: 0.6 },
      { id: 'eka', name: 'Yekaterinburg', lat: 56.84, lng: 60.60, population: 1.5 },
      { id: 'sam', name: 'Samara', lat: 53.19, lng: 50.10, population: 1.2 },
      { id: 'kaz', name: 'Kazan', lat: 55.80, lng: 49.11, population: 1.3 },
      { id: 'vol', name: 'Volgograd', lat: 48.71, lng: 44.51, population: 1.0 },
    ],
  },
  africa: {
    id: 'africa',
    name: 'AFRICA',
    color: '#DD44DD',
    focusLat: 5, focusLng: 20,
    landZones: [
      { name: 'Africa', minLat: -35, maxLat: 37, minLng: -18, maxLng: 52 },
    ],
    navalZones: [
      { name: 'W. Africa Coast', minLat: -10, maxLat: 20, minLng: -25, maxLng: -5 },
      { name: 'E. Africa Coast', minLat: -30, maxLat: 15, minLng: 40, maxLng: 65 },
      { name: 'S. Atlantic', minLat: -40, maxLat: -10, minLng: -10, maxLng: 20 },
    ],
    cities: [
      { id: 'cai', name: 'Cairo', lat: 30.04, lng: 31.24, population: 9.5 },
      { id: 'lag', name: 'Lagos', lat: 6.52, lng: 3.38, population: 14.4 },
      { id: 'jhb', name: 'Johannesburg', lat: -26.20, lng: 28.04, population: 5.6 },
      { id: 'nai', name: 'Nairobi', lat: -1.29, lng: 36.82, population: 4.4 },
      { id: 'cas', name: 'Casablanca', lat: 33.57, lng: -7.59, population: 3.7 },
      { id: 'add', name: 'Addis Ababa', lat: 9.02, lng: 38.75, population: 3.4 },
      { id: 'kin', name: 'Kinshasa', lat: -4.32, lng: 15.31, population: 11.9 },
      { id: 'cpt', name: 'Cape Town', lat: -33.93, lng: 18.42, population: 4.0 },
    ],
  },
  south_asia: {
    id: 'south_asia',
    name: 'SOUTH ASIA',
    color: '#44DDDD',
    focusLat: 25, focusLng: 105,
    landZones: [
      { name: 'South Asia', minLat: -10, maxLat: 55, minLng: 60, maxLng: 150 },
    ],
    navalZones: [
      { name: 'Indian Ocean', minLat: -20, maxLat: 20, minLng: 55, maxLng: 100 },
      { name: 'South China Sea', minLat: 0, maxLat: 25, minLng: 100, maxLng: 125 },
      { name: 'W. Pacific', minLat: 10, maxLat: 45, minLng: 125, maxLng: 155 },
    ],
    cities: [
      { id: 'bei', name: 'Beijing', lat: 39.90, lng: 116.40, population: 21.5 },
      { id: 'tok', name: 'Tokyo', lat: 35.68, lng: 139.69, population: 13.9 },
      { id: 'mum', name: 'Mumbai', lat: 19.08, lng: 72.88, population: 12.5 },
      { id: 'sha', name: 'Shanghai', lat: 31.23, lng: 121.47, population: 24.3 },
      { id: 'del', name: 'Delhi', lat: 28.61, lng: 77.21, population: 16.8 },
      { id: 'jkt', name: 'Jakarta', lat: -6.21, lng: 106.85, population: 10.6 },
      { id: 'bkk', name: 'Bangkok', lat: 13.76, lng: 100.50, population: 5.7 },
      { id: 'sel', name: 'Seoul', lat: 37.57, lng: 126.98, population: 9.8 },
      { id: 'mnl', name: 'Manila', lat: 14.60, lng: 120.98, population: 1.8 },
      { id: 'hkg', name: 'Hong Kong', lat: 22.32, lng: 114.17, population: 7.5 },
    ],
  },
};

export const TERRITORY_IDS: TerritoryId[] = ['north_america', 'south_america', 'europe', 'russia', 'africa', 'south_asia'];

/** Build cities array from player + enemy territories */
export function buildCities(playerTerritory: TerritoryId, enemyTerritory: TerritoryId): Omit<City, 'alive'>[] {
  const pCities = TERRITORIES[playerTerritory].cities.map(c => ({ ...c, faction: 'player' as Faction }));
  const eCities = TERRITORIES[enemyTerritory].cities.map(c => ({ ...c, faction: 'enemy' as Faction }));
  return [...pCities, ...eCities];
}

/** Get land/naval zones for a territory */
export function getZonesForTerritory(territoryId: TerritoryId) {
  const t = TERRITORIES[territoryId];
  return { landZones: t.landZones, navalZones: t.navalZones };
}

// Legacy compat — kept for reference but game now uses territory-based zones
export const CITIES: Omit<City, 'alive'>[] = buildCities('north_america', 'russia');

export const UNIT_CONFIGS: Record<UnitType, { missiles: number; icon: string; label: string; color: string; maxFighters?: number; maxBombers?: number }> = {
  silo:       { missiles: 10, icon: '🔴', label: 'SILO',       color: '#ff4444' },
  fleet:      { missiles: 10, icon: '🚢', label: 'FLEET',      color: '#4488ff' },
  radar:      { missiles: 0,  icon: '📡', label: 'RADAR',      color: '#ffcc00' },
  bomber:     { missiles: 1,  icon: '✈️', label: 'BOMBER',     color: '#ff88ff' },
  fighter:    { missiles: 0,  icon: '🔷', label: 'FIGHTER',    color: '#66aaff' },
  airbase:    { missiles: 0,  icon: '🛩️', label: 'AIRBASE',    color: '#cc88ff', maxFighters: 5, maxBombers: 5 },
  submarine:  { missiles: 5,  icon: '🔻', label: 'SUB',        color: '#00ccaa' },
  battleship: { missiles: 0,  icon: '⚓', label: 'BATTLESHIP', color: '#8888ff' },
  carrier:    { missiles: 0,  icon: '🛡️', label: 'CARRIER',    color: '#44ccff', maxFighters: 5, maxBombers: 5 },
};

export const PLACEMENT_LIMITS: Record<UnitType, number> = {
  silo:       6,
  fleet:      0, // legacy — use sub/battleship/carrier instead
  radar:      8,
  bomber:     0, // spawned from airbases
  fighter:    0, // spawned from airbases/carriers
  airbase:    4,
  submarine:  6,
  battleship: 4,
  carrier:    2,
};

// Territory placement zones
export interface TerritoryZone {
  name: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const LAND_UNIT_TYPES: UnitType[] = ['silo', 'radar', 'airbase'];
export const NAVAL_UNIT_TYPES: UnitType[] = ['submarine', 'battleship', 'carrier', 'fleet'];

// Legacy zone exports — used by game.ts/ai.ts, dynamically set based on territory selection
export let PLAYER_LAND_ZONES: TerritoryZone[] = TERRITORIES.north_america.landZones;
export let PLAYER_NAVAL_ZONES: TerritoryZone[] = TERRITORIES.north_america.navalZones;
export let ENEMY_LAND_ZONES: TerritoryZone[] = TERRITORIES.russia.landZones;
export let ENEMY_NAVAL_ZONES: TerritoryZone[] = TERRITORIES.russia.navalZones;

/** Update the active zones based on territory selection */
export function setActiveZones(playerTerritory: TerritoryId, enemyTerritory: TerritoryId): void {
  const pT = TERRITORIES[playerTerritory];
  const eT = TERRITORIES[enemyTerritory];
  PLAYER_LAND_ZONES = pT.landZones;
  PLAYER_NAVAL_ZONES = pT.navalZones;
  ENEMY_LAND_ZONES = eT.landZones;
  ENEMY_NAVAL_ZONES = eT.navalZones;
}

/** Check if a lat/lng is within any of the given zones */
export function isInZones(lat: number, lng: number, zones: TerritoryZone[]): boolean {
  return zones.some(z => lat >= z.minLat && lat <= z.maxLat && lng >= z.minLng && lng <= z.maxLng);
}
