
// Game constants and type definitions

export const DEFCON_PHASES = [5, 4, 3, 2, 1] as const;
export type DefconLevel = 5 | 4 | 3 | 2 | 1;

export type Faction = 'player' | 'enemy';
export type UnitType = 'silo' | 'fleet' | 'radar' | 'bomber';
export type UnitState = 'idle' | 'armed' | 'launching' | 'destroyed' | 'moving';
export type MissileState = 'flying' | 'exploded';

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
  // bomber specific
  targetLat?: number;
  targetLng?: number;
  speed?: number;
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

export interface GameState {
  defcon: DefconLevel;
  phase: 'placement' | 'combat' | 'ended';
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
}

// City data
export const CITIES: Omit<City, 'alive'>[] = [
  // Player (West) - NATO
  { id: 'nyc',     name: 'New York',      faction: 'player', lat: 40.71, lng: -74.00, population: 8.3 },
  { id: 'la',      name: 'Los Angeles',   faction: 'player', lat: 34.05, lng: -118.24, population: 4.0 },
  { id: 'chi',     name: 'Chicago',       faction: 'player', lat: 41.88, lng: -87.63, population: 2.7 },
  { id: 'lon',     name: 'London',        faction: 'player', lat: 51.51, lng: -0.13,  population: 8.9 },
  { id: 'par',     name: 'Paris',         faction: 'player', lat: 48.85, lng: 2.35,   population: 2.1 },
  { id: 'ber',     name: 'Berlin',        faction: 'player', lat: 52.52, lng: 13.41,  population: 3.6 },
  { id: 'tor',     name: 'Toronto',       faction: 'player', lat: 43.65, lng: -79.38, population: 2.9 },
  { id: 'syd',     name: 'Sydney',        faction: 'player', lat: -33.87, lng: 151.21, population: 5.3 },
  // Enemy (East) - Soviet
  { id: 'mos',     name: 'Moscow',        faction: 'enemy', lat: 55.75, lng: 37.62,  population: 12.5 },
  { id: 'len',     name: 'Leningrad',     faction: 'enemy', lat: 59.94, lng: 30.32,  population: 5.1 },
  { id: 'kiv',     name: 'Kiev',          faction: 'enemy', lat: 50.45, lng: 30.52,  population: 2.9 },
  { id: 'bak',     name: 'Baku',          faction: 'enemy', lat: 40.41, lng: 49.87,  population: 2.3 },
  { id: 'mns',     name: 'Minsk',         faction: 'enemy', lat: 53.90, lng: 27.57,  population: 2.0 },
  { id: 'nov',     name: 'Novosibirsk',   faction: 'enemy', lat: 54.99, lng: 82.90,  population: 1.6 },
  { id: 'vlv',     name: 'Vladivostok',   faction: 'enemy', lat: 43.11, lng: 131.87, population: 0.6 },
  { id: 'kha',     name: 'Kharkov',       faction: 'enemy', lat: 49.99, lng: 36.23,  population: 1.4 },
];

export const UNIT_CONFIGS: Record<UnitType, { missiles: number; icon: string; label: string; color: string }> = {
  silo:   { missiles: 8,  icon: '🔴', label: 'SILO',   color: '#ff4444' },
  fleet:  { missiles: 10, icon: '🚢', label: 'FLEET',  color: '#4488ff' },
  radar:  { missiles: 0,  icon: '📡', label: 'RADAR',  color: '#ffcc00' },
  bomber: { missiles: 4,  icon: '✈️', label: 'BOMBER', color: '#ff88ff' },
};

export const PLACEMENT_LIMITS: Record<UnitType, number> = {
  silo:   3,
  fleet:  3,
  radar:  2,
  bomber: 2,
};
