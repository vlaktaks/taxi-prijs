import type { GeoAddress, StopPoint } from '../types';

const SAME_POINT_EPSILON_METERS = 25;

export function createEmptyStop(id?: string): StopPoint {
  return {
    id: id ?? `stop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    query: '',
    address: null,
  };
}

export function moveStop(stops: StopPoint[], index: number, direction: -1 | 1): StopPoint[] {
  const target = index + direction;
  if (index < 0 || index >= stops.length || target < 0 || target >= stops.length) {
    return stops;
  }
  const copy = [...stops];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

export function removeStopAt(stops: StopPoint[], index: number): StopPoint[] {
  if (index < 0 || index >= stops.length) return stops;
  return stops.filter((_, i) => i !== index);
}

export function updateStopAt(
  stops: StopPoint[],
  index: number,
  patch: Partial<StopPoint>,
): StopPoint[] {
  if (index < 0 || index >= stops.length) return stops;
  return stops.map((s, i) => (i === index ? { ...s, ...patch } : s));
}

export function haversineMeters(a: GeoAddress, b: GeoAddress): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function areAddressesIdentical(a: GeoAddress, b: GeoAddress): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  return haversineMeters(a, b) < SAME_POINT_EPSILON_METERS;
}

export function buildRouteSignature(waypoints: GeoAddress[]): string {
  return waypoints
    .map((w) => `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`)
    .join('|');
}

export function validateWaypoints(
  pickup: GeoAddress | null,
  stops: StopPoint[],
  destination: GeoAddress | null,
): { ok: true; waypoints: GeoAddress[] } | { ok: false; error: string } {
  if (!pickup) {
    return { ok: false, error: 'Kies een geldig ophaaladres uit de suggesties.' };
  }
  if (!destination) {
    return { ok: false, error: 'Kies een geldig bestemmingsadres uit de suggesties.' };
  }

  const activeStops: GeoAddress[] = [];
  for (let i = 0; i < stops.length; i += 1) {
    const s = stops[i];
    if (!s.address) {
      return {
        ok: false,
        error: `Kies een geldig adres voor tussenstop ${i + 1} of verwijder deze stop.`,
      };
    }
    activeStops.push(s.address);
  }

  const waypoints = [pickup, ...activeStops, destination];

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    if (areAddressesIdentical(waypoints[i], waypoints[i + 1])) {
      if (waypoints.length === 2) {
        return {
          ok: false,
          error: 'Ophaaladres en bestemming liggen op dezelfde locatie.',
        };
      }
      return {
        ok: false,
        error: `Routepunt ${i + 1} en ${i + 2} liggen op dezelfde locatie.`,
      };
    }
  }

  return { ok: true, waypoints };
}

export function reverseLeg(
  pickup: GeoAddress | null,
  pickupQuery: string,
  destination: GeoAddress | null,
  destinationQuery: string,
  stops: StopPoint[],
): {
  returnPickup: GeoAddress | null;
  returnPickupQuery: string;
  returnDestination: GeoAddress | null;
  returnDestinationQuery: string;
  returnStops: StopPoint[];
} {
  return {
    returnPickup: destination,
    returnPickupQuery: destination?.label ?? destinationQuery,
    returnDestination: pickup,
    returnDestinationQuery: pickup?.label ?? pickupQuery,
    returnStops: [...stops]
      .reverse()
      .map((s, idx) => ({
        id: `ret-${idx + 1}-${s.id}`,
        query: s.address?.label ?? s.query,
        address: s.address,
      })),
  };
}
