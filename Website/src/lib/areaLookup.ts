// lib/areaLookup.ts — which area of a boundary file ({ areas: [{ name, rings }] }) a point is in
// (server-only). Used by the fire danger area lookup and the weather warnings.
import fs from 'fs';

export interface AreaShape { name: string; rings: [number, number][][]; state?: string; kind?: string }

const shapeCache = new Map<string, AreaShape[]>();

function loadShapes(file: string): AreaShape[] {
  // Read on first use rather than imported, so the boundary files aren't bundled into routes.
  let shapes = shapeCache.get(file);
  if (!shapes) {
    shapes = (JSON.parse(fs.readFileSync(file, 'utf-8')) as { areas: AreaShape[] }).areas;
    shapeCache.set(file, shapes);
  }
  return shapes;
}

/** Even-odd test across all of an area's rings (handles islands and holes). */
function contains(shape: AreaShape, lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function distanceToShape(shape: AreaShape, lon: number, lat: number): number {
  let best = Infinity;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j];
      const [x2, y2] = ring[i];
      const dx = x2 - x1, dy = y2 - y1;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((lon - x1) * dx + (lat - y1) * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(lon - (x1 + t * dx), lat - (y1 + t * dy)));
    }
  }
  return best;
}

/** Area containing the point; if none (e.g. just off a simplified coastline), the nearest within ~2 km. */
export function findArea(file: string, lat: number, lon: number, kind?: string): AreaShape | null {
  const shapes = loadShapes(file).filter(s => !kind || s.kind === kind);
  const hit = shapes.find(s => contains(s, lon, lat));
  if (hit) return hit;
  let nearest: { shape: AreaShape; d: number } | null = null;
  for (const shape of shapes) {
    const d = distanceToShape(shape, lon, lat);
    if (!nearest || d < nearest.d) nearest = { shape, d };
  }
  return nearest && nearest.d < 0.02 ? nearest.shape : null;
}
