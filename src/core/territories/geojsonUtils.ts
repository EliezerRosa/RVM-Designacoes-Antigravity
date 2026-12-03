/**
 * Utilitários puros de GeoJSON & Projeção Vetorial SVG para Mapas de Territórios
 * (`src/core/territories/geojsonUtils.ts` — custo $0 de APIs externas).
 *
 * Aceita Polygon, MultiPolygon, Feature e FeatureCollection.
 */

export type GeoCoord = readonly [number, number]; // [lng, lat]
export type GeoRing = readonly GeoCoord[];

export interface GeoBounds {
  readonly minLng: number;
  readonly maxLng: number;
  readonly minLat: number;
  readonly maxLat: number;
}

export interface ProjectedRing {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly svgPath: string;
  readonly centroid: { readonly x: number; readonly y: number };
}

function isCoord(val: unknown): val is [number, number] {
  return (
    Array.isArray(val) &&
    val.length >= 2 &&
    typeof val[0] === 'number' &&
    typeof val[1] === 'number' &&
    Number.isFinite(val[0]) &&
    Number.isFinite(val[1])
  );
}

function isRing(val: unknown): val is [number, number][] {
  return Array.isArray(val) && val.length >= 3 && val.every(isCoord);
}

/**
 * Extrai todos os anéis externos (Polygon / MultiPolygon / Feature / FeatureCollection)
 * de um objeto GeoJSON qualquer. Retorna lista vazia se inválido.
 */
export function extractGeoJsonRings(raw: unknown): GeoRing[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type ?? '');

  if (type === 'Feature') {
    return extractGeoJsonRings(obj.geometry);
  }
  if (type === 'FeatureCollection' && Array.isArray(obj.features)) {
    const rings: GeoRing[] = [];
    for (const f of obj.features) {
      rings.push(...extractGeoJsonRings(f));
    }
    return rings;
  }
  if (type === 'Polygon' && Array.isArray(obj.coordinates)) {
    const outer = obj.coordinates[0];
    return isRing(outer) ? [outer.map(([lng, lat]) => [lng, lat] as const)] : [];
  }
  if (type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    const rings: GeoRing[] = [];
    for (const poly of obj.coordinates) {
      if (Array.isArray(poly) && isRing(poly[0])) {
        rings.push(poly[0].map(([lng, lat]) => [lng, lat] as const));
      }
    }
    return rings;
  }
  return [];
}

export function validateGeoJsonPolygon(raw: unknown): { valid: boolean; error?: string; ringCount: number } {
  const rings = extractGeoJsonRings(raw);
  if (rings.length === 0) {
    return {
      valid: false,
      ringCount: 0,
      error: 'GeoJSON inválido: informe um Polygon, MultiPolygon, Feature ou FeatureCollection com ao menos 3 vértices.',
    };
  }
  return { valid: true, ringCount: rings.length };
}

export function buildPolygonGeoJson(coords: readonly GeoCoord[]): Record<string, unknown> {
  if (coords.length < 3) {
    throw new Error('Um polígono precisa de ao menos 3 vértices.');
  }
  const ring: [number, number][] = coords.map(([lng, lat]) => [
    Number(lng.toFixed(6)),
    Number(lat.toFixed(6)),
  ]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

export function computeGeoBounds(rings: readonly GeoRing[]): GeoBounds | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let count = 0;

  for (const ring of rings) {
    for (const [lng, lat] of ring) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      count++;
    }
  }

  if (count === 0) return null;
  return { minLng, maxLng, minLat, maxLat };
}

/**
 * Projeta um anel [lng, lat] para coordenadas SVG (0..width, 0..height)
 * preservando proporção latitudinal (cos(midLat)) e margem interna.
 */
export function projectRingToSvg(
  ring: GeoRing,
  bounds: GeoBounds,
  width = 640,
  height = 420,
  padding = 28
): ProjectedRing {
  const midLatRad = (((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(midLatRad));

  const spanX = Math.max(0.0001, (bounds.maxLng - bounds.minLng) * cosLat);
  const spanY = Math.max(0.0001, bounds.maxLat - bounds.minLat);

  const availW = Math.max(10, width - padding * 2);
  const availH = Math.max(10, height - padding * 2);
  const scale = Math.min(availW / spanX, availH / spanY);

  const offsetX = padding + (availW - spanX * scale) / 2;
  const offsetY = padding + (availH - spanY * scale) / 2;

  const points = ring.map(([lng, lat]) => ({
    x: Number((offsetX + (lng - bounds.minLng) * cosLat * scale).toFixed(2)),
    y: Number((offsetY + (bounds.maxLat - lat) * scale).toFixed(2)),
  }));

  const svgPath =
    points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ') + ' Z';

  const sum = points.reduce((acc, pt) => ({ x: acc.x + pt.x, y: acc.y + pt.y }), { x: 0, y: 0 });
  const centroid = {
    x: Number((sum.x / Math.max(1, points.length)).toFixed(2)),
    y: Number((sum.y / Math.max(1, points.length)).toFixed(2)),
  };

  return { points, svgPath, centroid };
}

/**
 * Inverte um clique SVG (x, y) de volta para [lng, lat] sob o mesmo bounding box,
 * permitindo desenhar polígonos clicando no mapa interativo.
 */
export function unprojectSvgPoint(
  x: number,
  y: number,
  bounds: GeoBounds,
  width = 640,
  height = 420,
  padding = 28
): [number, number] {
  const midLatRad = (((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(midLatRad));

  const spanX = Math.max(0.0001, (bounds.maxLng - bounds.minLng) * cosLat);
  const spanY = Math.max(0.0001, bounds.maxLat - bounds.minLat);

  const availW = Math.max(10, width - padding * 2);
  const availH = Math.max(10, height - padding * 2);
  const scale = Math.min(availW / spanX, availH / spanY);

  const offsetX = padding + (availW - spanX * scale) / 2;
  const offsetY = padding + (availH - spanY * scale) / 2;

  const lng = bounds.minLng + (x - offsetX) / (scale * cosLat);
  const lat = bounds.maxLat - (y - offsetY) / scale;
  return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}
