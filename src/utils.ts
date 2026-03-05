
// Utility functions

/** Convert lat/lng to a 3D point on a sphere of given radius */
export function latLngToVec3(lat: number, lng: number, radius: number): [number, number, number] {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return [x, y, z];
}

/** Great circle interpolation between two lat/lng points */
export function lerpLatLng(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
  t: number
): [number, number] {
  const toRad = Math.PI / 180;
  const φ1 = lat1 * toRad, φ2 = lat2 * toRad;
  const λ1 = lng1 * toRad, λ2 = lng2 * toRad;
  const Δφ = φ2 - φ1, Δλ = λ2 - λ1;
  const a = Math.sin(Δφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  if (c < 0.0001) return [lat2, lng2];
  const A = Math.sin((1-t)*c)/Math.sin(c);
  const B = Math.sin(t*c)/Math.sin(c);
  const x = A*Math.cos(φ1)*Math.cos(λ1) + B*Math.cos(φ2)*Math.cos(λ2);
  const y = A*Math.cos(φ1)*Math.sin(λ1) + B*Math.cos(φ2)*Math.sin(λ2);
  const z = A*Math.sin(φ1) + B*Math.sin(φ2);
  const lat = Math.atan2(z, Math.sqrt(x*x+y*y)) / toRad;
  const lng = Math.atan2(y, x) / toRad;
  return [lat, lng];
}

/** Distance in degrees between two lat/lng points (approximate) */
export function geoDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dx = lat2 - lat1;
  const dy = lng2 - lng1;
  return Math.sqrt(dx*dx + dy*dy);
}

/** Random float in range */
export function randFloat(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Random item from array */
export function randItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Generate unique id */
let _uid = 0;
export function uid(): string {
  return `id_${++_uid}_${Date.now()}`;
}

/** Format population in millions */
export function fmtPop(millions: number): string {
  if (millions >= 1000) return `${(millions/1000).toFixed(1)}B`;
  if (millions < 1) return `${Math.round(millions*1000)}K`;
  return `${millions.toFixed(1)}M`;
}

/** Clamp value */
export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
