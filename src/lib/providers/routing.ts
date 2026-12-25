import type {
  CalculatedRouteOption,
  GeoAddress,
  RouteGeometryPoint,
  RouteSet,
} from '../../types';
import { buildRouteSignature } from '../waypoints';

export interface RoutingProvider {
  readonly id: string;
  readonly name: string;
  calculateRoutes(waypoints: GeoAddress[], signal?: AbortSignal): Promise<RouteSet>;
}

export interface RawCandidateRoute {
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RouteGeometryPoint[];
}

export const DEFAULT_BRouter_BASE_URL = 'https://brouter.de/brouter';

const ROUTE_CACHE_MAX = 32;
const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_REQUEST_INTERVAL_MS = 350;

interface CachedRouteSet {
  expiresAt: number;
  routeSet: RouteSet;
}

export function computeBbox(
  points: RouteGeometryPoint[],
): [number, number, number, number] {
  if (points.length === 0) return [4.8, 52.3, 4.9, 52.4];
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    if (p.lon < minLon) minLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  return [minLon, minLat, maxLon, maxLat];
}

/**
 * Classifies genuine provider-returned candidates into Fastest, Shortest, and
 * optionally Longest genuine alternative without ever synthesizing fake detours.
 *
 * - Fastest: candidate with lowest expected travel duration.
 * - Shortest: candidate with lowest road distance among distinct valid routes.
 * - Longest: genuine distinct candidate with the highest distance if >=3 distinct
 *   candidates exist (or if 2 distinct candidates exist where one is both fastest
 *   AND shortest, the other genuine alternative is offered as an alternative route).
 * - If all candidates collapse to a single route (within 50 m and 15 s), returns
 *   `singleRouteOnly: true` with just 1 option (`fastest`).
 */
export function classifyRouteCandidates(
  candidates: RawCandidateRoute[],
  signature: string,
  now: Date = new Date(),
): RouteSet {
  const valid = candidates.filter(
    (c) =>
      Number.isFinite(c.distanceMeters) &&
      c.distanceMeters > 5 &&
      Number.isFinite(c.durationSeconds) &&
      c.durationSeconds > 1 &&
      c.geometry.length >= 2,
  );

  if (valid.length === 0) {
    throw new Error('Geen geldige autoroute gevonden tussen deze adressen.');
  }

  // Deduplicate virtually identical routes (within 50 m and 15 s)
  const unique: RawCandidateRoute[] = [];
  for (const cand of valid) {
    const exists = unique.some(
      (u) =>
        Math.abs(u.distanceMeters - cand.distanceMeters) < 50 &&
        Math.abs(u.durationSeconds - cand.durationSeconds) < 15,
    );
    if (!exists) unique.push(cand);
  }

  if (unique.length === 1) {
    const only = unique[0];
    return {
      singleRouteOnly: true,
      calculatedAt: now.toISOString(),
      signature,
      options: [
        {
          id: 'route-fastest',
          kind: 'fastest',
          label: 'Snelste route',
          summary: only.summary || 'Enige beschikbare route',
          distanceMeters: Math.round(only.distanceMeters),
          durationSeconds: Math.round(only.durationSeconds),
          geometry: only.geometry,
          bbox: computeBbox(only.geometry),
        },
      ],
    };
  }

  const fastest = [...unique].sort(
    (a, b) => a.durationSeconds - b.durationSeconds || a.distanceMeters - b.distanceMeters,
  )[0];

  const shortest = [...unique].sort(
    (a, b) => a.distanceMeters - b.distanceMeters || a.durationSeconds - b.durationSeconds,
  )[0];

  const options: CalculatedRouteOption[] = [
    {
      id: 'route-fastest',
      kind: 'fastest',
      label: 'Snelste route',
      summary:
        fastest === shortest
          ? 'Snelste & kortste route'
          : fastest.summary || 'Laagste verwachte reistijd',
      distanceMeters: Math.round(fastest.distanceMeters),
      durationSeconds: Math.round(fastest.durationSeconds),
      geometry: fastest.geometry,
      bbox: computeBbox(fastest.geometry),
    },
  ];

  if (shortest !== fastest) {
    options.push({
      id: 'route-shortest',
      kind: 'shortest',
      label: 'Kortste route',
      summary: shortest.summary || 'Laagste aantal kilometers',
      distanceMeters: Math.round(shortest.distanceMeters),
      durationSeconds: Math.round(shortest.durationSeconds),
      geometry: shortest.geometry,
      bbox: computeBbox(shortest.geometry),
    });
  }

  const remaining = unique
    .filter((c) => c !== fastest && c !== shortest)
    .sort((a, b) => b.distanceMeters - a.distanceMeters);

  if (remaining.length > 0) {
    const longest = remaining[0];
    // If fastest === shortest, we still want a clear second option; only call it
    // 'Langste alternatief' as genuine provider alternative, or 'Kortste route' was
    // already covered by fastest === shortest.
    options.push({
      id: 'route-longest',
      kind: 'longest',
      label: 'Langste alternatief',
      summary: longest.summary || 'Alternatieve route via wegennet',
      distanceMeters: Math.round(longest.distanceMeters),
      durationSeconds: Math.round(longest.durationSeconds),
      geometry: longest.geometry,
      bbox: computeBbox(longest.geometry),
    });
  }

  return {
    singleRouteOnly: options.length === 1,
    calculatedAt: now.toISOString(),
    signature,
    options,
  };
}

interface BRouterFeatureCollection {
  features?: Array<{
    properties?: {
      'track-length'?: string | number;
      'total-time'?: string | number;
      name?: string;
    };
    geometry?: {
      type?: string;
      coordinates?: number[][];
    };
  }>;
}

export function parseBRouterGeoJson(
  data: unknown,
  fallbackSummary: string,
): RawCandidateRoute | null {
  if (!data || typeof data !== 'object') return null;
  const fc = data as BRouterFeatureCollection;
  const feature = fc.features?.[0];
  if (!feature?.properties || !feature.geometry?.coordinates) return null;

  const distanceMeters = Number(feature.properties['track-length']);
  const durationSeconds = Number(feature.properties['total-time']);
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(durationSeconds)) {
    return null;
  }

  const geometry: RouteGeometryPoint[] = [];
  for (const coord of feature.geometry.coordinates) {
    if (Array.isArray(coord) && coord.length >= 2) {
      const lon = Number(coord[0]);
      const lat = Number(coord[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        geometry.push({ lat, lon });
      }
    }
  }

  if (geometry.length < 2) return null;

  return {
    summary: fallbackSummary,
    distanceMeters,
    durationSeconds,
    geometry,
  };
}

export class BRouterRoutingProvider implements RoutingProvider {
  readonly id = 'brouter-osm';
  readonly name = 'BRouter OpenStreetMap Auto-router';
  private readonly baseUrl: string;
  private readonly cache = new Map<string, CachedRouteSet>();
  private lastRequestAt = 0;

  constructor(baseUrl: string = DEFAULT_BRouter_BASE_URL) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async calculateRoutes(
    waypoints: GeoAddress[],
    signal?: AbortSignal,
  ): Promise<RouteSet> {
    if (waypoints.length < 2) {
      throw new Error('Minimaal een ophaaladres en bestemming zijn vereist.');
    }

    const signature = buildRouteSignature(waypoints);
    const now = Date.now();
    const cached = this.cache.get(signature);
    if (cached && cached.expiresAt > now) {
      return cached.routeSet;
    }

    const lonlats = waypoints
      .map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`)
      .join('|');

    const candidates: RawCandidateRoute[] = [];

    // 1. Primary fast car profile (required)
    const fastPrimary = await this.fetchProfile(
      lonlats,
      'car-fast',
      0,
      'Snelwegen en hoofdwegen',
      true,
      signal,
    );
    if (fastPrimary) candidates.push(fastPrimary);

    // 2. Eco / shorter-distance car profile
    const ecoPrimary = await this.fetchProfile(
      lonlats,
      'car-eco',
      0,
      'Zuinige / kortere autoroute',
      false,
      signal,
    );
    if (ecoPrimary) candidates.push(ecoPrimary);

    // 3. First genuine alternative on car-fast (only for 2-point or modest multi-stop routes)
    if (waypoints.length <= 4) {
      const fastAlt1 = await this.fetchProfile(
        lonlats,
        'car-fast',
        1,
        'Alternatieve hoofdroute',
        false,
        signal,
      );
      if (fastAlt1) candidates.push(fastAlt1);
    }

    const routeSet = classifyRouteCandidates(candidates, signature);

    if (this.cache.size >= ROUTE_CACHE_MAX) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(signature, {
      expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
      routeSet,
    });

    return routeSet;
  }

  private async throttle(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await new Promise<void>((resolve, reject) => {
        const timer = globalThis.setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - elapsed);
        signal?.addEventListener(
          'abort',
          () => {
            globalThis.clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true },
        );
      });
    }
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    this.lastRequestAt = Date.now();
  }

  private async fetchProfile(
    lonlats: string,
    profile: 'car-fast' | 'car-eco',
    alternativeIdx: number,
    summaryLabel: string,
    required: boolean,
    signal?: AbortSignal,
  ): Promise<RawCandidateRoute | null> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    await this.throttle(signal);

    const encodedLonLats = encodeURIComponent(lonlats);
    const url = `${this.baseUrl}?lonlats=${encodedLonLats}&profile=${profile}&alternativeidx=${alternativeIdx}&format=geojson`;

    const timeoutController = new AbortController();
    const timeoutId = globalThis.setTimeout(
      () => timeoutController.abort(),
      required ? 12_000 : 3_200,
    );
    const onParentAbort = () => timeoutController.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/geo+json, application/json',
        },
        signal: timeoutController.signal,
      });

      if (!res.ok) {
        if (!required) return null;
        const msg = await res.text().catch(() => '');
        if (res.status === 400 && msg.toLowerCase().includes('position not mapped')) {
          throw new Error(
            'Een van de gekozen locaties ligt niet nabij een berijdbare openbare weg.',
          );
        }
        throw new Error(`Routeberekening mislukt (HTTP ${res.status}).`);
      }

      const json = (await res.json()) as unknown;
      const parsed = parseBRouterGeoJson(json, summaryLabel);
      if (!parsed && required) {
        throw new Error('Geen geldige route ontvangen van de routeplanner.');
      }
      return parsed;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (!required) return null;
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('De routeplanner reageerde te traag. Probeer het opnieuw.');
      }
      throw err;
    } finally {
      globalThis.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onParentAbort);
    }
  }
}

/**
 * Optional self-hosted OSRM-compatible adapter (e.g. local/company OSRM server)
 * so operators can switch routing backends via configuration without rewriting UI.
 */
export class OsrmRoutingProvider implements RoutingProvider {
  readonly id = 'osrm-custom';
  readonly name = 'OSRM Compatibele Router';
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async calculateRoutes(
    waypoints: GeoAddress[],
    signal?: AbortSignal,
  ): Promise<RouteSet> {
    if (waypoints.length < 2) {
      throw new Error('Minimaal twee routepunten vereist.');
    }
    const coords = waypoints
      .map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`)
      .join(';');
    const url = `${this.baseUrl}/route/v1/driving/${coords}?alternatives=3&geometries=geojson&overview=full`;

    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      throw new Error(`Routeberekening mislukt (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        legs?: Array<{ summary?: string }>;
        geometry?: { coordinates?: number[][] };
      }>;
    };

    if (data.code !== 'Ok' || !data.routes?.length) {
      throw new Error('Geen autoroute beschikbaar tussen deze adressen.');
    }

    const candidates: RawCandidateRoute[] = data.routes.map((r, i) => ({
      summary:
        r.legs?.map((l) => l.summary).filter(Boolean).join(' · ') ||
        `Route ${i + 1}`,
      distanceMeters: Number(r.distance ?? 0),
      durationSeconds: Number(r.duration ?? 0),
      geometry: (r.geometry?.coordinates ?? []).map((c) => ({
        lon: Number(c[0]),
        lat: Number(c[1]),
      })),
    }));

    return classifyRouteCandidates(candidates, buildRouteSignature(waypoints));
  }
}
