import { useRef, useEffect, useCallback, memo } from 'react';
import Globe from 'react-globe.gl';
import * as THREE from 'three';
import type { GameUnit, Explosion } from './definitions';

// ---- Faction colors ----
const PLAYER_COLOR = '#00A2FF';
const PLAYER_GLOW = '#00FFCC';
const ENEMY_COLOR = '#FF5555';
const ENEMY_GLOW = '#FF7777';

// ---- SVG icons per unit type ----
const UNIT_SVGS: Record<string, (color: string) => string> = {
  silo: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
    <circle cx="16" cy="16" r="10" fill="none" stroke="${c}" stroke-width="2"/>
    <rect x="14" y="6" width="4" height="12" rx="1" fill="${c}"/>
    <circle cx="16" cy="22" r="3" fill="${c}" opacity="0.5"/>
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
  missiles: { id: string; fromLat: number; fromLng: number; toLat: number; toLng: number; progress: number; state: string; faction: string }[];
  explosions: Explosion[];
  onGlobeClick: (lat: number, lng: number, button: number) => void;
  onUnitClick: (unitId: string, button: number) => void;
  placementMode: boolean;
}

function factionColor(faction: string): string {
  return faction === 'player' ? PLAYER_COLOR : ENEMY_COLOR;
}

function factionGlow(faction: string): string {
  return faction === 'player' ? PLAYER_GLOW : ENEMY_GLOW;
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
}: GlobeRendererProps) {
  const globeRef = useRef<any>(null);
  const readyRef = useRef(false);
  const onUnitClickRef = useRef(onUnitClick);
  onUnitClickRef.current = onUnitClick;

  // Build HTML element data for units
  const unitData: UnitHtmlData[] = [...playerUnits, ...enemyUnits].map(u => ({
    id: u.id,
    lat: u.lat,
    lng: u.lng,
    type: u.type,
    faction: u.faction,
    state: u.state,
    missiles: u.missiles,
    selected: u.id === selectedUnit,
  }));

  // Build arc data for missiles
  const arcData: ArcData[] = missiles
    .filter(m => m.state !== 'exploded')
    .map(m => ({
      id: m.id,
      startLat: m.fromLat,
      startLng: m.fromLng,
      endLat: m.toLat,
      endLng: m.toLng,
      faction: m.faction,
    }));

  // Build ring data for explosions
  const ringData: RingData[] = explosions.map(exp => ({
    lat: exp.lat,
    lng: exp.lng,
    maxR: exp.maxRadius * 8,
    propagationSpeed: 3,
    repeatPeriod: exp.age < 0.5 ? 400 : 0,
    color: exp.faction === 'player'
      ? `rgba(255,136,0,${exp.alpha})`
      : `rgba(255,17,17,${exp.alpha})`,
  }));

  // Style the globe after ready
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
    onGlobeClick(lat, lng, 0);
  }, [onGlobeClick]);

  const handleGlobeRightClick = useCallback(({ lat, lng }: { lat: number; lng: number }) => {
    onGlobeClick(lat, lng, 2);
  }, [onGlobeClick]);

  // Create HTML element for each unit
  const createUnitElement = useCallback((d: any) => {
    const color = d.state === 'destroyed' ? '#333333' : factionColor(d.faction);
    const svgFn = UNIT_SVGS[d.type] ?? UNIT_SVGS.silo;
    const svg = svgFn(color);

    const el = document.createElement('div');
    el.className = `unit-marker unit-${d.type} unit-${d.faction} unit-state-${d.state}`;
    if (d.selected) el.classList.add('unit-selected');

    el.innerHTML = `
      <div class="unit-icon">${svg}</div>
      <div class="unit-label-tag">${d.type.toUpperCase()}</div>
    `;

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

  return (
    <div
      id="globe-container"
      className={placementMode ? 'placement-active' : ''}
      onContextMenu={e => e.preventDefault()}
    >
      <Globe
        ref={globeRef}
        globeImageUrl="/img/earth-night.jpg"
        backgroundImageUrl="/img/night-sky.png"
        showAtmosphere={true}
        atmosphereColor="#003f10"
        atmosphereAltitude={0.15}
        showGraticules={true}

        // HTML elements layer — unit markers
        htmlElementsData={unitData}
        htmlLat="lat"
        htmlLng="lng"
        htmlAltitude={0.02}
        htmlElement={createUnitElement}
        htmlTransitionDuration={0}

        // Labels layer — cities
        labelsData={cities}
        labelLat="lat"
        labelLng="lng"
        labelText="name"
        labelSize={(d: any) => d.alive ? 0.6 : 0.3}
        labelDotRadius={(d: any) => d.alive ? 0.3 : 0.15}
        labelColor={(d: any) => {
          if (!d.alive) return 'rgba(80,40,40,0.5)';
          return d.faction === 'player' ? 'rgba(0,162,255,0.9)' : 'rgba(255,85,85,0.9)';
        }}
        labelResolution={2}
        labelAltitude={0.01}

        // Arcs layer — missiles in flight
        arcsData={arcData}
        arcStartLat="startLat"
        arcStartLng="startLng"
        arcEndLat="endLat"
        arcEndLng="endLng"
        arcColor={(d: any) => d.faction === 'player'
          ? ['#FF8800', '#FFAA00']
          : ['#FF4444', '#FF2222']}
        arcStroke={0.5}
        arcDashLength={0.4}
        arcDashGap={0.15}
        arcDashAnimateTime={1200}
        arcAltitudeAutoScale={0.45}

        // Rings layer — explosions
        ringsData={ringData}
        ringLat="lat"
        ringLng="lng"
        ringMaxRadius={(d: any) => d.maxR}
        ringPropagationSpeed={(d: any) => d.propagationSpeed}
        ringRepeatPeriod={(d: any) => d.repeatPeriod}
        ringColor={(d: any) => () => d.color}

        // Click handlers
        onGlobeClick={handleGlobeClick}
        onGlobeRightClick={handleGlobeRightClick}
      />
    </div>
  );
}

export const GlobeRenderer = memo(GlobeRendererInner);
