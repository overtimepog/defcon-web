import { useRef, useEffect, useCallback, useState, useMemo, memo } from 'react';
import Globe from 'react-globe.gl';
import * as THREE from 'three';
import type { GameUnit, Explosion, TerritoryId } from './definitions';
import { geoDistance, lerpLatLng } from './utils';
import { getCountryFaction, getCountryTerritory } from './territories';
import { debug } from './debug';

// ---- Faction colors ----
const PLAYER_COLOR = '#00A2FF';
const ENEMY_COLOR = '#FF5555';

// ---- SVG icons per unit type ----
const UNIT_SVGS: Record<string, (color: string, mode?: string) => string> = {
  silo: (c, mode) => mode === 'launch'
    ? `<svg viewBox="0 0 32 32" width="32" height="32">
      <circle cx="16" cy="16" r="10" fill="none" stroke="${c}" stroke-width="2"/>
      <rect x="14" y="4" width="4" height="14" rx="1" fill="${c}"/>
      <polygon points="12,5 16,0 20,5" fill="${c}"/>
      <circle cx="16" cy="22" r="3" fill="${c}" opacity="0.5"/>
    </svg>`
    : `<svg viewBox="0 0 32 32" width="32" height="32">
      <circle cx="16" cy="16" r="10" fill="none" stroke="${c}" stroke-width="2"/>
      <path d="M10,20 L16,8 L22,20" fill="none" stroke="${c}" stroke-width="2.5"/>
      <line x1="10" y1="20" x2="22" y2="20" stroke="${c}" stroke-width="2"/>
      <circle cx="16" cy="15" r="2" fill="${c}" opacity="0.6"/>
    </svg>`,
  fleet: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <polygon points="16,4 28,24 4,24" fill="none" stroke="${c}" stroke-width="2"/>
    <line x1="16" y1="10" x2="16" y2="20" stroke="${c}" stroke-width="2"/>
    <circle cx="16" cy="18" r="2" fill="${c}"/>
  </svg>`,
  radar: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <circle cx="16" cy="16" r="12" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.5"/>
    <circle cx="16" cy="16" r="7" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.7"/>
    <circle cx="16" cy="16" r="2" fill="${c}"/>
    <line x1="16" y1="4" x2="16" y2="16" stroke="${c}" stroke-width="1.5"/>
    <line x1="16" y1="16" x2="26" y2="10" stroke="${c}" stroke-width="1.5" opacity="0.8"/>
  </svg>`,
  bomber: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <polygon points="16,2 22,14 28,18 22,16 20,28 16,20 12,28 10,16 4,18 10,14" fill="${c}" opacity="0.9"/>
    <circle cx="16" cy="14" r="2" fill="${c}"/>
  </svg>`,
  airbase: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <rect x="6" y="18" width="20" height="6" rx="1" fill="none" stroke="${c}" stroke-width="1.5"/>
    <line x1="8" y1="18" x2="8" y2="24" stroke="${c}" stroke-width="1"/>
    <line x1="16" y1="18" x2="16" y2="24" stroke="${c}" stroke-width="1"/>
    <line x1="24" y1="18" x2="24" y2="24" stroke="${c}" stroke-width="1"/>
    <polygon points="16,6 20,14 12,14" fill="${c}" opacity="0.8"/>
    <line x1="10" y1="12" x2="22" y2="12" stroke="${c}" stroke-width="1.5"/>
  </svg>`,
  submarine: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <ellipse cx="16" cy="18" rx="12" ry="5" fill="none" stroke="${c}" stroke-width="1.5"/>
    <rect x="13" y="12" width="6" height="6" rx="1" fill="${c}" opacity="0.6"/>
    <line x1="16" y1="8" x2="16" y2="12" stroke="${c}" stroke-width="1.5"/>
    <line x1="14" y1="8" x2="18" y2="8" stroke="${c}" stroke-width="1"/>
    <circle cx="10" cy="18" r="1.5" fill="${c}" opacity="0.4"/>
  </svg>`,
  battleship: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <polygon points="4,20 8,14 24,14 28,20" fill="none" stroke="${c}" stroke-width="1.5"/>
    <rect x="12" y="10" width="8" height="4" rx="1" fill="${c}" opacity="0.6"/>
    <line x1="14" y1="6" x2="14" y2="10" stroke="${c}" stroke-width="2"/>
    <line x1="18" y1="8" x2="18" y2="10" stroke="${c}" stroke-width="2"/>
    <line x1="4" y1="20" x2="28" y2="20" stroke="${c}" stroke-width="1.5"/>
  </svg>`,
  carrier: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <polygon points="4,20 6,14 26,14 28,20" fill="none" stroke="${c}" stroke-width="1.5"/>
    <rect x="6" y="14" width="20" height="2" fill="${c}" opacity="0.3"/>
    <line x1="4" y1="20" x2="28" y2="20" stroke="${c}" stroke-width="1.5"/>
    <polygon points="10,12 12,8 14,12" fill="${c}" opacity="0.7"/>
    <polygon points="18,12 20,8 22,12" fill="${c}" opacity="0.7"/>
  </svg>`,
  fighter: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <polygon points="16,4 20,16 16,14 12,16" fill="${c}" opacity="0.9"/>
    <line x1="8" y1="14" x2="24" y2="14" stroke="${c}" stroke-width="1.5"/>
    <line x1="12" y1="22" x2="20" y2="22" stroke="${c}" stroke-width="1"/>
  </svg>`,
};

interface UnitHtmlData {
  id: string;
  lat: number;
  lng: number;
  type: string;
  faction: string;
  state: string;
  missiles: number;
  selected: boolean;
  mode?: string;
  sonarMode?: string;
  hp: number;
  maxHp: number;
  isGhost?: boolean; // ghost marker at last-known position
}

interface CityData {
  id: string;
  lat: number;
  lng: number;
  faction: string;
  alive: boolean;
  name: string;
  population: number;
}

interface ArcData {
  id: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  faction: string;
  progress: number;
  isNuke: boolean;
}

interface RingData {
  lat: number;
  lng: number;
  maxR: number;
  propagationSpeed: number;
  repeatPeriod: number;
  color: string;
}

interface GlobeRendererProps {
  playerUnits: GameUnit[];
  enemyUnits: GameUnit[];
  selectedUnit: string | null;
  cities: CityData[];
  missiles: { id: string; fromLat: number; fromLng: number; toLat: number; toLng: number; progress: number; state: string; faction: string; isNuke?: boolean }[];
  explosions: Explosion[];
  onGlobeClick: (lat: number, lng: number, button: number) => void;
  onUnitClick: (unitId: string, button: number) => void;
  placementMode: boolean;
  playerTerritory?: TerritoryId;
  enemyTerritory?: TerritoryId;
}

function factionColor(faction: string): string {
  return faction === 'player' ? PLAYER_COLOR : ENEMY_COLOR;
}

function GlobeRendererInner({
  playerUnits,
  enemyUnits,
  selectedUnit,
  cities,
  missiles,
  explosions,
  onGlobeClick,
  onUnitClick,
  placementMode,
  playerTerritory = 'north_america',
  enemyTerritory = 'russia',
}: GlobeRendererProps) {
  const globeRef = useRef<any>(null);
  (window as any).__globe = globeRef;
  const readyRef = useRef(false);
  const onUnitClickRef = useRef(onUnitClick);
  onUnitClickRef.current = onUnitClick;

  // Load country GeoJSON once — tag with territory ID
  const [allCountryFeatures, setAllCountryFeatures] = useState<any[]>([]);

  useEffect(() => {
    fetch('/countries-110m.geojson')
      .then(r => r.json())
      .then(data => {
        const tagged = data.features.map((f: any) => {
          const territory = getCountryTerritory(f.properties.name);
          return { ...f, territory };
        });
        setAllCountryFeatures(tagged);
      })
      .catch(() => {});
  }, []);

  // Color countries based on active territory selections (memoized — territories rarely change)
  const countryFeatures = useMemo(() => allCountryFeatures.map(f => {
    let faction: string | null = null;
    if (f.territory === playerTerritory) faction = 'player';
    else if (f.territory === enemyTerritory) faction = 'enemy';
    else if (f.territory) faction = 'neutral';
    return { ...f, faction };
  }), [allCountryFeatures, playerTerritory, enemyTerritory]);

  // Radar detection ranges by unit type
  const DETECTION_RANGES: Record<string, number> = {
    radar: 30,
    silo: 15,
    submarine: 12,
    battleship: 12,
    carrier: 12,
    airbase: 10,
    fleet: 12,
    bomber: 8,
  };

  // Filter enemy units through fog of war (memoized)
  const { unitData, arcData, ringData } = useMemo(() => {
    const visibleEnemies = enemyUnits.filter(enemy => {
      if (enemy.state === 'destroyed') return true;
      if (enemy.type === 'submarine' && enemy.stealthed) return false;
      return playerUnits.some(pu => {
        if (pu.state === 'destroyed') return false;
        const range = DETECTION_RANGES[pu.type] ?? 10;
        return geoDistance(pu.lat, pu.lng, enemy.lat, enemy.lng) < range;
      });
    });

    const revealedByLaunch = enemyUnits.filter(enemy => enemy.state === 'launching');
    const allVisibleEnemies = [...new Set([...visibleEnemies, ...revealedByLaunch])];
    const visibleIds = new Set(allVisibleEnemies.map(u => u.id));

    // Ghost markers for enemies not currently visible but with ghost data
    const ghostMarkers: UnitHtmlData[] = enemyUnits
      .filter(u => !visibleIds.has(u.id) && u.state !== 'destroyed' && u.ghostLat != null)
      .map(u => ({
        id: `ghost_${u.id}`,
        lat: u.ghostLat!,
        lng: u.ghostLng!,
        type: u.type,
        faction: u.faction,
        state: 'ghost',
        missiles: 0,
        selected: false,
        mode: u.mode,
        sonarMode: u.sonarMode,
        hp: u.hp,
        maxHp: u.maxHp,
        isGhost: true,
      }));

    // HTML element data for units
    const unitData: UnitHtmlData[] = [
      ...playerUnits.map(u => ({
        id: u.id,
        lat: u.lat,
        lng: u.lng,
        type: u.type,
        faction: u.faction,
        state: u.state,
        missiles: u.missiles,
        selected: u.id === selectedUnit,
        mode: u.mode,
        sonarMode: u.sonarMode,
        hp: u.hp,
        maxHp: u.maxHp,
      })),
      ...allVisibleEnemies.map(u => ({
        id: u.id,
        lat: u.lat,
        lng: u.lng,
        type: u.type,
        faction: u.faction,
        state: u.state,
        missiles: u.missiles,
        selected: u.id === selectedUnit,
        mode: u.mode,
        sonarMode: u.sonarMode,
        hp: u.hp,
        maxHp: u.maxHp,
      })),
      ...ghostMarkers,
    ];

    // Arc data for missiles — quantize progress to reduce geometry rebuilds
    const arcData: ArcData[] = missiles
      .filter(m => (m.state === 'flying' || m.state === 'exploded') && m.progress > 0)
      .map(m => ({
        id: m.id,
        startLat: m.fromLat,
        startLng: m.fromLng,
        endLat: m.toLat,
        endLng: m.toLng,
        faction: m.faction,
        progress: m.state === 'exploded' ? 1 : Math.round(m.progress * 50) / 50,
        isNuke: (m as any).isNuke ?? true,
      }));

    // Radar coverage rings
    const radarRings: RingData[] = playerUnits
      .filter(u => u.state !== 'destroyed' && (u.type === 'radar' || u.type === 'silo'))
      .map(u => ({
        lat: u.lat,
        lng: u.lng,
        maxR: (DETECTION_RANGES[u.type] ?? 10) * 0.35,
        propagationSpeed: 2,
        repeatPeriod: 3000,
        color: u.type === 'radar' ? 'rgba(255,204,0,0.12)' : 'rgba(0,162,255,0.08)',
      }));

    // Ring data for explosions
    const ringData: RingData[] = [...radarRings, ...explosions.map(exp => ({
      lat: exp.lat,
      lng: exp.lng,
      maxR: exp.maxRadius * 8,
      propagationSpeed: 3,
      repeatPeriod: exp.age < 0.5 ? 400 : 0,
      color: exp.faction === 'player'
        ? `rgba(255,136,0,${exp.alpha})`
        : `rgba(255,17,17,${exp.alpha})`,
    }))];

    return { unitData, arcData, ringData };
  }, [playerUnits, enemyUnits, selectedUnit, missiles, explosions]);

  // Style the globe after ready + renderer optimization
  useEffect(() => {
    if (!globeRef.current) return;
    const globe = globeRef.current;

    const interval = setInterval(() => {
      if (readyRef.current) { clearInterval(interval); return; }
      try {
        const scene = globe.scene();
        const globeMaterial = globe.globeMaterial() as THREE.MeshPhongMaterial;
        if (!scene || !globeMaterial) return;

        readyRef.current = true;
        clearInterval(interval);

        // Cap pixel ratio for performance (biggest GPU win)
        try {
          const renderer = globe.renderer() as THREE.WebGLRenderer;
          if (renderer) {
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
            renderer.shadowMap.enabled = false;
            renderer.toneMapping = THREE.NoToneMapping;
          }
        } catch {}

        globe.pointOfView({ lat: 40, lng: -30, altitude: 2.2 }, 0);

        globeMaterial.color = new THREE.Color(0x002a0a);
        globeMaterial.emissive = new THREE.Color(0x001a05);
        globeMaterial.emissiveIntensity = 0.3;
        globeMaterial.shininess = 10;
        globeMaterial.needsUpdate = true;

        const existingLights = scene.children.filter((c: any) => c.isLight);
        existingLights.forEach((l: any) => scene.remove(l));

        const ambient = new THREE.AmbientLight(0x0a1a0a, 2.5);
        scene.add(ambient);
        const sun = new THREE.DirectionalLight(0x66cc88, 1.2);
        sun.position.set(10, 5, 10);
        scene.add(sun);

        try {
          const graticuleMat = globe.graticuleMaterial?.() as THREE.LineBasicMaterial;
          if (graticuleMat) {
            graticuleMat.color = new THREE.Color(0x003a10);
            graticuleMat.opacity = 0.25;
            graticuleMat.transparent = true;
            graticuleMat.needsUpdate = true;
          }
        } catch {}
      } catch {}
    }, 100);

    return () => clearInterval(interval);
  }, []);

  const handleGlobeClick = useCallback(({ lat, lng }: { lat: number; lng: number }) => {
    onGlobeClickRef.current(lat, lng, 0);
  }, []);

  const handleGlobeRightClick = useCallback(({ lat, lng }: { lat: number; lng: number }) => {
    onGlobeClickRef.current(lat, lng, 2);
  }, []);

  // Store onGlobeClick in ref to avoid re-creating all handlers when it changes
  const onGlobeClickRef = useRef(onGlobeClick);
  onGlobeClickRef.current = onGlobeClick;

  // Forward polygon clicks as globe clicks so territory overlays don't swallow events
  const handlePolygonClick = useCallback((_polygon: any, _event: any, coords: { lat: number; lng: number }) => {
    onGlobeClickRef.current(coords.lat, coords.lng, 0);
  }, []);

  const handlePolygonRightClick = useCallback((_polygon: any, _event: any, coords: { lat: number; lng: number }) => {
    onGlobeClickRef.current(coords.lat, coords.lng, 2);
  }, []);

  // Forward label clicks (cities) as globe clicks so they don't swallow events
  const handleLabelClick = useCallback((_label: any, _event: any, coords: { lat: number; lng: number }) => {
    onGlobeClickRef.current(coords.lat, coords.lng, 0);
  }, []);

  const handleLabelRightClick = useCallback((_label: any, _event: any, coords: { lat: number; lng: number }) => {
    onGlobeClickRef.current(coords.lat, coords.lng, 2);
  }, []);

  // Create HTML element for each unit
  const createUnitElement = useCallback((d: any) => {
    const isGhost = d.isGhost || d.state === 'ghost';
    const color = d.state === 'destroyed' ? '#333333' : isGhost ? '#666666' : factionColor(d.faction);
    const svgFn = UNIT_SVGS[d.type] ?? UNIT_SVGS.silo;
    const svg = svgFn(color, d.mode);

    const el = document.createElement('div');
    el.className = `unit-marker unit-${d.type} unit-${d.faction} unit-state-${d.state}`;
    if (isGhost) el.classList.add('unit-ghost');
    if (d.selected) el.classList.add('unit-selected');
    if (d.mode) el.classList.add(`unit-mode-${d.mode}`);
    if (d.hp < d.maxHp && d.state !== 'destroyed' && !isGhost) el.classList.add('unit-damaged');

    const modeTag = d.type === 'silo' && d.mode ? ` [${d.mode === 'launch' ? 'ICBM' : 'ABM'}]`
      : d.type === 'submarine' && d.sonarMode ? ` [${d.sonarMode === 'passive' ? 'PSV' : d.sonarMode === 'active' ? 'ACT' : 'MRBM'}]`
      : '';
    const ghostLabel = isGhost ? ' [GHOST]' : '';
    el.innerHTML = `
      <div class="unit-icon">${svg}</div>
      <div class="unit-label-tag">${d.type.toUpperCase()}${modeTag}${ghostLabel}</div>
    `;

    if (isGhost) {
      el.style.pointerEvents = 'none';
      el.style.cursor = 'default';
      return el;
    }

    el.style.pointerEvents = 'auto';
    el.style.cursor = 'pointer';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onUnitClickRef.current(d.id, 0);
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onUnitClickRef.current(d.id, 2);
    });

    return el;
  }, []);

  // ---- Memoize ALL callback props to prevent globe internal rebuilds ----
  const polygonCapColorFn = useCallback((d: any) => {
    if (d.faction === 'player') return 'rgba(0,100,255,0.08)';
    if (d.faction === 'enemy') return 'rgba(255,40,40,0.08)';
    if (d.faction === 'neutral') return 'rgba(60,60,60,0.06)';
    return 'rgba(0,0,0,0)';
  }, []);
  const polygonSideColorFn = useCallback(() => 'rgba(0,0,0,0)', []);
  const polygonStrokeColorFn = useCallback((d: any) => {
    if (d.faction === 'player') return 'rgba(0,162,255,0.35)';
    if (d.faction === 'enemy') return 'rgba(255,85,85,0.3)';
    if (d.faction === 'neutral') return 'rgba(100,100,100,0.15)';
    return 'rgba(0,0,0,0)';
  }, []);
  const polygonLabelFn = useCallback((d: any) => {
    const color = d.faction === 'player' ? '#00A2FF' : d.faction === 'enemy' ? '#FF5555' : '#666666';
    return `<span style="color:${color};font-family:monospace;font-size:11px">${d.properties?.name ?? ''}</span>`;
  }, []);

  const labelTextFn = useCallback((d: any) => d.alive ? d.name : `${d.name} ✝`, []);
  const labelSizeFn = useCallback((d: any) => {
    if (!d.alive) return 0.25;
    return 0.35 + Math.min(d.population / 15, 0.65);
  }, []);
  const labelDotRadiusFn = useCallback((d: any) => {
    if (!d.alive) return 0.1;
    return 0.15 + Math.min(d.population / 10, 0.5);
  }, []);
  const labelColorFn = useCallback((d: any) => {
    if (!d.alive) return 'rgba(80,40,40,0.5)';
    return d.faction === 'player' ? 'rgba(0,162,255,0.9)' : 'rgba(255,85,85,0.9)';
  }, []);
  const labelDotOrientationFn = useCallback(() => 'top' as any, []);

  const arcColorFn = useCallback((d: any) => {
    const exploded = d.progress >= 1;
    if (d.faction === 'player') {
      return exploded
        ? ['rgba(255,136,0,0.25)', 'rgba(255,204,68,0.1)']
        : ['rgba(255,136,0,0.9)', 'rgba(255,200,50,0.6)'];
    }
    return exploded
      ? ['rgba(255,68,68,0.25)', 'rgba(255,34,34,0.1)']
      : ['rgba(255,68,68,0.9)', 'rgba(255,34,34,0.6)'];
  }, []);
  const arcStrokeFn = useCallback((d: any) => d.isNuke ? 0.3 : 0.15, []);
  const arcDashLengthFn = useCallback((d: any) => d.progress >= 1 ? 1 : Math.max(0.001, d.progress), []);
  const arcDashGapFn = useCallback((d: any) => d.progress >= 1 ? 0 : Math.max(0.001, 1 - d.progress), []);
  const arcAltitudeFn = useCallback((d: any) => {
    if (!d.isNuke) return 0.02;
    const dlat = d.endLat - d.startLat;
    const dlng = d.endLng - d.startLng;
    const dist = Math.sqrt(dlat * dlat + dlng * dlng);
    return Math.min(0.02 + dist * 0.0015, 0.15);
  }, []);

  const ringMaxRadiusFn = useCallback((d: any) => d.maxR, []);
  const ringPropagationSpeedFn = useCallback((d: any) => d.propagationSpeed, []);
  const ringRepeatPeriodFn = useCallback((d: any) => d.repeatPeriod, []);
  const ringColorFn = useCallback((d: any) => () => d.color, []);

  const preventContext = useCallback((e: React.MouseEvent) => e.preventDefault(), []);

  return (
    <div
      id="globe-container"
      className={placementMode ? 'placement-active' : ''}
      onContextMenu={preventContext}
    >
      <Globe
        ref={globeRef}
        globeImageUrl="/img/earth-night.jpg"
        backgroundImageUrl="/img/night-sky.png"
        showAtmosphere={true}
        atmosphereColor="#003f10"
        atmosphereAltitude={0.15}
        showGraticules={true}

        // Territory overlay — real country polygons colored by faction
        polygonsData={countryFeatures}
        polygonGeoJsonGeometry="geometry"
        polygonCapColor={polygonCapColorFn}
        polygonSideColor={polygonSideColorFn}
        polygonStrokeColor={polygonStrokeColorFn}
        polygonAltitude={0.006}
        polygonLabel={polygonLabelFn}
        polygonsTransitionDuration={0}
        onPolygonClick={handlePolygonClick}
        onPolygonRightClick={handlePolygonRightClick}

        // HTML elements layer — unit markers
        htmlElementsData={unitData}
        htmlLat="lat"
        htmlLng="lng"
        htmlAltitude={0.02}
        htmlElement={createUnitElement}
        htmlTransitionDuration={0}

        // Labels layer — cities as diamonds with population-scaled size
        labelsData={cities}
        labelLat="lat"
        labelLng="lng"
        labelText={labelTextFn}
        labelSize={labelSizeFn}
        labelDotRadius={labelDotRadiusFn}
        labelColor={labelColorFn}
        labelResolution={2}
        labelAltitude={0.01}
        labelDotOrientation={labelDotOrientationFn}
        onLabelClick={handleLabelClick}
        onLabelRightClick={handleLabelRightClick}

        // Arcs layer — missile trails (full arc from origin to head)
        arcsData={arcData}
        arcStartLat="startLat"
        arcStartLng="startLng"
        arcEndLat="endLat"
        arcEndLng="endLng"
        arcColor={arcColorFn}
        arcStroke={arcStrokeFn}
        arcDashLength={arcDashLengthFn}
        arcDashGap={arcDashGapFn}
        arcDashAnimateTime={0}
        arcAltitude={arcAltitudeFn}
        arcsTransitionDuration={0}

        // Rings layer — explosions + radar
        ringsData={ringData}
        ringLat="lat"
        ringLng="lng"
        ringMaxRadius={ringMaxRadiusFn}
        ringPropagationSpeed={ringPropagationSpeedFn}
        ringRepeatPeriod={ringRepeatPeriodFn}
        ringColor={ringColorFn}

        // Click handlers
        onGlobeClick={handleGlobeClick}
        onGlobeRightClick={handleGlobeRightClick}
      />
    </div>
  );
}

export const GlobeRenderer = memo(GlobeRendererInner);
