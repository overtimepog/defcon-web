import Globe from 'globe.gl';
import * as THREE from 'three';
import type { GameUnit, Explosion } from './definitions';

const EARTH_TEXTURE = 'https://cdn.jsdelivr.net/npm/globe.gl/example/img/earth-dark.jpg';
const NIGHT_TEXTURE = 'https://cdn.jsdelivr.net/npm/globe.gl/example/img/night-sky.png';

interface CityData {
  id: string;
  lat: number;
  lng: number;
  faction: string;
  alive: boolean;
  name: string;
  population: number;
}

interface UnitPoint {
  id: string;
  lat: number;
  lng: number;
  type: string;
  faction: string;
  state: string;
  missiles: number;
  selected: boolean;
}

interface ArcData {
  id: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  faction: string;
  progress: number;
}

interface RingData {
  lat: number;
  lng: number;
  maxR: number;
  propagationSpeed: number;
  repeatPeriod: number;
  color: string;
  alpha: number;
}

export class Renderer {
  private globe: any;
  private container: HTMLElement;
  private currentUnits: UnitPoint[] = [];
  private currentCities: CityData[] = [];
  private currentArcs: ArcData[] = [];
  private currentRings: RingData[] = [];

  public onGlobeClick?: (lat: number, lng: number, button: number) => void;
  public onUnitClick?: (unitId: string, button: number) => void;

  constructor(_canvas: HTMLCanvasElement | null) {
    this.container = document.getElementById('globe-container')!;

    this.globe = new Globe(this.container)
      .globeImageUrl(EARTH_TEXTURE)
      .backgroundImageUrl(NIGHT_TEXTURE)
      .showAtmosphere(true)
      .atmosphereColor('#003f10')
      .atmosphereAltitude(0.15)
      .showGraticules(true)

      // Points layer for units
      .pointsData([])
      .pointLat((d: any) => d.lat)
      .pointLng((d: any) => d.lng)
      .pointAltitude(0.02)
      .pointRadius((d: any) => d.selected ? 0.6 : 0.4)
      .pointColor((d: any) => this.getUnitColor(d))
      .pointLabel((d: any) => {
        const label = d.type.toUpperCase();
        const faction = d.faction === 'player' ? 'ALLIED' : 'ENEMY';
        return `<div style="color:${d.faction === 'player' ? '#00ff41' : '#ff2222'};font-family:monospace;font-size:11px;background:rgba(0,0,0,0.8);padding:4px 8px;border:1px solid ${d.faction === 'player' ? '#00ff41' : '#ff2222'}">${faction} ${label} | Missiles: ${d.missiles}</div>`;
      })
      .pointResolution(8)
      .onPointClick((point: any, event: any) => {
        event.stopPropagation?.();
        this.onUnitClick?.(point.id, 0);
      })
      .onPointRightClick((point: any, event: any) => {
        event.stopPropagation?.();
        this.onUnitClick?.(point.id, 2);
      })

      // Labels layer for cities
      .labelsData([])
      .labelLat((d: any) => d.lat)
      .labelLng((d: any) => d.lng)
      .labelText((d: any) => d.name)
      .labelSize((d: any) => d.alive ? 0.6 : 0.3)
      .labelDotRadius((d: any) => d.alive ? 0.3 : 0.15)
      .labelColor((d: any) => {
        if (!d.alive) return 'rgba(100,50,50,0.6)';
        return d.faction === 'player' ? 'rgba(0,255,136,0.9)' : 'rgba(255,100,68,0.9)';
      })
      .labelResolution(2)
      .labelAltitude(0.01)

      // Arcs layer for missiles
      .arcsData([])
      .arcStartLat((d: any) => d.startLat)
      .arcStartLng((d: any) => d.startLng)
      .arcEndLat((d: any) => d.endLat)
      .arcEndLng((d: any) => d.endLng)
      .arcColor((d: any) => d.faction === 'player' ? ['#00ff41', '#00ff41'] : ['#ff4444', '#ff4444'])
      .arcStroke(0.4)
      .arcDashLength(0.4)
      .arcDashGap(0.2)
      .arcDashAnimateTime(1500)
      .arcAltitudeAutoScale(0.4)

      // Rings layer for explosions
      .ringsData([])
      .ringLat((d: any) => d.lat)
      .ringLng((d: any) => d.lng)
      .ringMaxRadius((d: any) => d.maxR)
      .ringPropagationSpeed((d: any) => d.propagationSpeed)
      .ringRepeatPeriod((d: any) => d.repeatPeriod)
      .ringColor((d: any) => () => d.color)

      // Globe click handlers
      .onGlobeClick(({ lat, lng }: { lat: number; lng: number }) => {
        this.onGlobeClick?.(lat, lng, 0);
      })
      .onGlobeRightClick(({ lat, lng }: { lat: number; lng: number }) => {
        this.onGlobeClick?.(lat, lng, 2);
      });

    // Style the globe material for the DEFCON green look
    this.globe.onGlobeReady(() => {
      const globeMaterial = this.globe.globeMaterial() as THREE.MeshPhongMaterial;
      globeMaterial.color = new THREE.Color(0x003a10);
      globeMaterial.emissive = new THREE.Color(0x001a05);
      globeMaterial.emissiveIntensity = 0.4;
      globeMaterial.shininess = 10;

      // Add green-tinted lighting
      const scene = this.globe.scene();
      // Remove existing lights and add custom ones
      const existingLights = scene.children.filter((c: any) => c.isLight);
      existingLights.forEach((l: any) => scene.remove(l));

      const ambient = new THREE.AmbientLight(0x112211, 2.0);
      scene.add(ambient);
      const sun = new THREE.DirectionalLight(0x88ffaa, 1.5);
      sun.position.set(10, 5, 10);
      scene.add(sun);

      // Graticule styling
      const graticuleMat = this.globe.graticuleMaterial?.() as THREE.LineBasicMaterial;
      if (graticuleMat) {
        graticuleMat.color = new THREE.Color(0x004d15);
        graticuleMat.opacity = 0.3;
        graticuleMat.transparent = true;
      }
    });

    // Prevent context menu
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());

    // Handle resize
    const ro = new ResizeObserver(() => {
      this.globe.width(this.container.clientWidth);
      this.globe.height(this.container.clientHeight);
    });
    ro.observe(this.container);
  }

  private getUnitColor(d: UnitPoint): string {
    if (d.state === 'destroyed') return '#333333';
    if (d.selected) return '#ffffff';
    if (d.state === 'armed') return '#ffcc00';
    return d.faction === 'player' ? '#00ff41' : '#ff2222';
  }

  public syncUnits(playerUnits: GameUnit[], enemyUnits: GameUnit[], selectedId: string | null) {
    this.currentUnits = [...playerUnits, ...enemyUnits].map(u => ({
      id: u.id,
      lat: u.lat,
      lng: u.lng,
      type: u.type,
      faction: u.faction,
      state: u.state,
      missiles: u.missiles,
      selected: u.id === selectedId,
    }));
    this.globe.pointsData(this.currentUnits);
  }

  public syncCities(cities: CityData[]) {
    this.currentCities = cities;
    this.globe.labelsData(cities);
  }

  public syncMissiles(missiles: { id: string; fromLat: number; fromLng: number; toLat: number; toLng: number; progress: number; state: string; faction: string }[]) {
    this.currentArcs = missiles
      .filter(m => m.state !== 'exploded')
      .map(m => ({
        id: m.id,
        startLat: m.fromLat,
        startLng: m.fromLng,
        endLat: m.toLat,
        endLng: m.toLng,
        faction: m.faction,
        progress: m.progress,
      }));
    this.globe.arcsData(this.currentArcs);
  }

  public syncExplosions(explosions: Explosion[]) {
    this.currentRings = explosions.map(exp => ({
      lat: exp.lat,
      lng: exp.lng,
      maxR: exp.maxRadius * 8,
      propagationSpeed: 3,
      repeatPeriod: exp.age < 0.5 ? 400 : 0,
      color: exp.faction === 'player'
        ? `rgba(255,170,0,${exp.alpha})`
        : `rgba(255,68,0,${exp.alpha})`,
      alpha: exp.alpha,
    }));
    this.globe.ringsData(this.currentRings);
  }

  public render(_dt: number) {
    // globe.gl handles its own render loop
  }

  public dispose() {
    this.globe._destructor?.();
  }
}
