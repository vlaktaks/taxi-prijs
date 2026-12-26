import type { GeoAddress } from '../../types';

export interface GeocodingProvider {
  readonly id: string;
  readonly name: string;
  search(query: string, signal?: AbortSignal): Promise<GeoAddress[]>;
  reverse(lat: number, lon: number, signal?: AbortSignal): Promise<GeoAddress | null>;
}

export interface PdokSuggestDoc {
  id?: string;
  weergavenaam?: string;
  type?: string;
  centroide_ll?: string;
  straatnaam?: string;
  huisnummer?: number | string;
  huisletter?: string;
  huisnummertoevoeging?: string;
  postcode?: string;
  woonplaatsnaam?: string;
}

interface PdokResponse {
  response?: {
    docs?: PdokSuggestDoc[];
  };
}

export const DEFAULT_PDOK_BASE_URL = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1';

const CACHE_MAX_ENTRIES = 64;
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  results: GeoAddress[];
}

export function parseWktPoint(wkt: string | undefined): { lat: number; lon: number } | null {
  if (!wkt) return null;
  const match = /^POINT\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\)$/i.exec(
    wkt.trim(),
  );
  if (!match) return null;
  const lon = Number(match[1]);
  const lat = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return { lat, lon };
}

export function mapPdokDocToAddress(doc: PdokSuggestDoc): GeoAddress | null {
  if (!doc.id || !doc.weergavenaam) return null;
  const coords = parseWktPoint(doc.centroide_ll);
  if (!coords) return null;

  const numParts = [
    doc.huisnummer !== undefined ? String(doc.huisnummer) : '',
    doc.huisletter ?? '',
    doc.huisnummertoevoeging ? `-${doc.huisnummertoevoeging}` : '',
  ]
    .join('')
    .trim();

  return {
    id: doc.id,
    label: doc.weergavenaam.trim(),
    street: doc.straatnaam,
    houseNumber: numParts || undefined,
    postalCode: doc.postcode,
    city: doc.woonplaatsnaam,
    lat: coords.lat,
    lon: coords.lon,
  };
}

export class PdokGeocodingProvider implements GeocodingProvider {
  readonly id = 'pdok-locatieserver';
  readonly name = 'PDOK Locatieserver (Kadaster / BAG)';
  private readonly baseUrl: string;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(baseUrl: string = DEFAULT_PDOK_BASE_URL) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async reverse(lat: number, lon: number, signal?: AbortSignal): Promise<GeoAddress | null> {
    const params = new URLSearchParams({
      lat: String(lat), lon: String(lon), type: 'adres', distance: '150', rows: '1',
      fl: 'id,weergavenaam,type,centroide_ll',
    });
    const res = await fetch(`${this.baseUrl}/reverse?${params}`, { signal, cache: 'no-store', credentials: 'omit' });
    if (!res.ok) throw Error('PDOK');
    const body: PdokResponse = await res.json();
    const doc = body?.response?.docs?.[0];
    if (doc?.type !== 'adres' || typeof doc.id !== 'string' ||
        typeof doc.weergavenaam !== 'string' || !doc.weergavenaam.trim() ||
        typeof doc.centroide_ll !== 'string') return null;
    const point = parseWktPoint(doc.centroide_ll);
    if (!point || Math.hypot(point.lat - lat, (point.lon - lon) * Math.cos(lat * Math.PI / 180)) * 111_320 > 150) return null;
    return { id: doc.id, label: doc.weergavenaam.trim(), ...point };
  }

  async search(query: string, signal?: AbortSignal): Promise<GeoAddress[]> {
    const trimmed = query.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2) return [];

    const cacheKey = trimmed.toLowerCase();
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.results;
    }

    const params = new URLSearchParams({
      q: trimmed,
      rows: '7',
      fq: 'type:(adres OR weg OR postcode OR woonplaats)',
      fl: 'id,weergavenaam,type,centroide_ll,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam',
    });

    const res = await fetch(`${this.baseUrl}/suggest?${params.toString()}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });

    if (!res.ok) {
      throw new Error(`Adreszoeken tijdelijk niet bereikbaar (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as PdokResponse;
    const docs = data.response?.docs ?? [];

    const results: GeoAddress[] = [];
    for (const doc of docs) {
      const mapped = mapPdokDocToAddress(doc);
      if (mapped) {
        results.push(mapped);
      } else if (doc.id && doc.weergavenaam) {
        const lookedUp = await this.lookupById(doc.id, signal);
        if (lookedUp) results.push(lookedUp);
      }
    }

    if (this.cache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(cacheKey, {
      expiresAt: now + CACHE_TTL_MS,
      results,
    });

    return results;
  }

  private async lookupById(id: string, signal?: AbortSignal): Promise<GeoAddress | null> {
    const params = new URLSearchParams({
      id,
      fl: 'id,weergavenaam,type,centroide_ll,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam',
    });
    const res = await fetch(`${this.baseUrl}/lookup?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PdokResponse;
    const first = data.response?.docs?.[0];
    return first ? mapPdokDocToAddress(first) : null;
  }
}
