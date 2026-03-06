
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

// City data — expanded to match real DEFCON density
export const CITIES: Omit<City, 'alive'>[] = [
  // Player (West) - NATO: North America
  { id: 'nyc',     name: 'New York',       faction: 'player', lat: 40.71, lng: -74.00, population: 8.3 },
  { id: 'la',      name: 'Los Angeles',    faction: 'player', lat: 34.05, lng: -118.24, population: 4.0 },
  { id: 'chi',     name: 'Chicago',        faction: 'player', lat: 41.88, lng: -87.63, population: 2.7 },
  { id: 'hou',     name: 'Houston',        faction: 'player', lat: 29.76, lng: -95.37, population: 2.3 },
  { id: 'tor',     name: 'Toronto',        faction: 'player', lat: 43.65, lng: -79.38, population: 2.9 },
  { id: 'wdc',     name: 'Washington DC',  faction: 'player', lat: 38.91, lng: -77.04, population: 5.3 },
  { id: 'sf',      name: 'San Francisco',  faction: 'player', lat: 37.77, lng: -122.42, population: 0.9 },
  { id: 'sea',     name: 'Seattle',        faction: 'player', lat: 47.61, lng: -122.33, population: 0.7 },
  { id: 'mia',     name: 'Miami',          faction: 'player', lat: 25.76, lng: -80.19, population: 0.5 },
  { id: 'mtl',     name: 'Montreal',       faction: 'player', lat: 45.50, lng: -73.57, population: 1.8 },
  // Player: Europe
  { id: 'lon',     name: 'London',         faction: 'player', lat: 51.51, lng: -0.13,  population: 8.9 },
  { id: 'par',     name: 'Paris',          faction: 'player', lat: 48.85, lng: 2.35,   population: 2.1 },
  { id: 'ber',     name: 'Berlin',         faction: 'player', lat: 52.52, lng: 13.41,  population: 3.6 },
  { id: 'mad',     name: 'Madrid',         faction: 'player', lat: 40.42, lng: -3.70,  population: 3.3 },
  { id: 'rom',     name: 'Rome',           faction: 'player', lat: 41.90, lng: 12.50,  population: 2.9 },
  { id: 'ams',     name: 'Amsterdam',      faction: 'player', lat: 52.37, lng: 4.90,   population: 0.9 },
  { id: 'sto',     name: 'Stockholm',      faction: 'player', lat: 59.33, lng: 18.07,  population: 1.0 },
  { id: 'war',     name: 'Warsaw',         faction: 'player', lat: 52.23, lng: 21.01,  population: 1.8 },
  // Player: Other
  { id: 'syd',     name: 'Sydney',         faction: 'player', lat: -33.87, lng: 151.21, population: 5.3 },
  { id: 'sao',     name: 'Sao Paulo',      faction: 'player', lat: -23.55, lng: -46.63, population: 12.3 },
  // Enemy (East) - Soviet/Russia + Asia
  { id: 'mos',     name: 'Moscow',         faction: 'enemy', lat: 55.75, lng: 37.62,  population: 12.5 },
  { id: 'len',     name: 'St Petersburg',  faction: 'enemy', lat: 59.94, lng: 30.32,  population: 5.1 },
  { id: 'kiv',     name: 'Kiev',           faction: 'enemy', lat: 50.45, lng: 30.52,  population: 2.9 },
  { id: 'bak',     name: 'Baku',           faction: 'enemy', lat: 40.41, lng: 49.87,  population: 2.3 },
  { id: 'mns',     name: 'Minsk',          faction: 'enemy', lat: 53.90, lng: 27.57,  population: 2.0 },
  { id: 'nov',     name: 'Novosibirsk',    faction: 'enemy', lat: 54.99, lng: 82.90,  population: 1.6 },
  { id: 'vlv',     name: 'Vladivostok',    faction: 'enemy', lat: 43.11, lng: 131.87, population: 0.6 },
  { id: 'kha',     name: 'Kharkov',        faction: 'enemy', lat: 49.99, lng: 36.23,  population: 1.4 },
  { id: 'eka',     name: 'Yekaterinburg',  faction: 'enemy', lat: 56.84, lng: 60.60,  population: 1.5 },
  { id: 'sam',     name: 'Samara',         faction: 'enemy', lat: 53.19, lng: 50.10,  population: 1.2 },
  { id: 'omsk',    name: 'Omsk',           faction: 'enemy', lat: 54.99, lng: 73.37,  population: 1.2 },
  { id: 'kaz',     name: 'Kazan',          faction: 'enemy', lat: 55.80, lng: 49.11,  population: 1.3 },
  { id: 'nng',     name: 'Nizhny Novgorod',faction: 'enemy', lat: 56.33, lng: 44.00,  population: 1.3 },
  { id: 'vol',     name: 'Volgograd',      faction: 'enemy', lat: 48.71, lng: 44.51,  population: 1.0 },
  { id: 'tbi',     name: 'Tbilisi',        faction: 'enemy', lat: 41.72, lng: 44.79,  population: 1.1 },
  { id: 'krk',     name: 'Krasnoyarsk',    faction: 'enemy', lat: 56.01, lng: 92.87,  population: 1.1 },
  { id: 'irk',     name: 'Irkutsk',        faction: 'enemy', lat: 52.29, lng: 104.30, population: 0.6 },
  { id: 'khb',     name: 'Khabarovsk',     faction: 'enemy', lat: 48.48, lng: 135.07, population: 0.6 },
  { id: 'mur',     name: 'Murmansk',       faction: 'enemy', lat: 68.97, lng: 33.08,  population: 0.3 },
  { id: 'tsh',     name: 'Tashkent',       faction: 'enemy', lat: 41.30, lng: 69.28,  population: 2.5 },
];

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

// Territory placement zones — player (NATO) controls NA + Europe + S.America
// Enemy (Soviet) controls Russia/USSR + Asia + Africa
export interface TerritoryZone {
  name: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const PLAYER_LAND_ZONES: TerritoryZone[] = [
  // North America (continental US + Canada)
  { name: 'North America', minLat: 25, maxLat: 72, minLng: -170, maxLng: -50 },
  // Europe (Western Europe)
  { name: 'Europe', minLat: 35, maxLat: 71, minLng: -15, maxLng: 40 },
  // South America
  { name: 'South America', minLat: -56, maxLat: 15, minLng: -82, maxLng: -34 },
  // Australia / Oceania (Sydney is a player city)
  { name: 'Oceania', minLat: -47, maxLat: -10, minLng: 110, maxLng: 180 },
];

export const PLAYER_NAVAL_ZONES: TerritoryZone[] = [
  // North Atlantic
  { name: 'N. Atlantic', minLat: 10, maxLat: 70, minLng: -80, maxLng: -10 },
  // South Atlantic
  { name: 'S. Atlantic', minLat: -60, maxLat: 10, minLng: -70, maxLng: 0 },
  // North Pacific (eastern)
  { name: 'E. Pacific', minLat: 10, maxLat: 65, minLng: -170, maxLng: -100 },
  // South Pacific
  { name: 'S. Pacific', minLat: -50, maxLat: 10, minLng: -180, maxLng: -80 },
  // Mediterranean
  { name: 'Mediterranean', minLat: 30, maxLat: 46, minLng: -6, maxLng: 36 },
  // Indian Ocean (western)
  { name: 'W. Indian', minLat: -40, maxLat: 10, minLng: 40, maxLng: 100 },
  // Oceania waters
  { name: 'Oceania Waters', minLat: -50, maxLat: 0, minLng: 100, maxLng: 180 },
];

export const ENEMY_LAND_ZONES: TerritoryZone[] = [
  // Russia/USSR
  { name: 'Russia', minLat: 40, maxLat: 80, minLng: 25, maxLng: 180 },
  // Asia (South/Southeast)
  { name: 'Asia', minLat: -10, maxLat: 55, minLng: 60, maxLng: 150 },
  // Africa
  { name: 'Africa', minLat: -35, maxLat: 37, minLng: -18, maxLng: 52 },
];

export const LAND_UNIT_TYPES: UnitType[] = ['silo', 'radar', 'airbase'];
export const NAVAL_UNIT_TYPES: UnitType[] = ['submarine', 'battleship', 'carrier', 'fleet'];

// Enemy naval zones — ocean areas where AI places ships
export const ENEMY_NAVAL_ZONES: TerritoryZone[] = [
  // North Atlantic (near Europe)
  { name: 'NE Atlantic', minLat: 45, maxLat: 65, minLng: -20, maxLng: 0 },
  // Arctic / Barents Sea
  { name: 'Barents Sea', minLat: 65, maxLat: 75, minLng: 15, maxLng: 45 },
  // Norwegian Sea
  { name: 'Norwegian Sea', minLat: 60, maxLat: 70, minLng: -5, maxLng: 15 },
  // Mediterranean (eastern)
  { name: 'E. Mediterranean', minLat: 32, maxLat: 40, minLng: 20, maxLng: 36 },
  // North Pacific (western)
  { name: 'W. Pacific', minLat: 25, maxLat: 50, minLng: 130, maxLng: 165 },
  // Sea of Japan
  { name: 'Sea of Japan', minLat: 35, maxLat: 50, minLng: 128, maxLng: 140 },
  // Indian Ocean
  { name: 'Indian Ocean', minLat: -10, maxLat: 20, minLng: 55, maxLng: 90 },
  // South China Sea
  { name: 'South China Sea', minLat: 5, maxLat: 22, minLng: 105, maxLng: 120 },
];

/** Check if a lat/lng is within any of the given zones */
export function isInZones(lat: number, lng: number, zones: TerritoryZone[]): boolean {
  return zones.some(z => lat >= z.minLat && lat <= z.maxLat && lng >= z.minLng && lng <= z.maxLng);
}
