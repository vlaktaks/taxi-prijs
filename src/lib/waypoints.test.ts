import { describe, expect, it } from 'vitest';
import type { GeoAddress } from '../types';
import {
  areAddressesIdentical,
  moveStop,
  removeStopAt,
  reverseLeg,
  updateStopAt,
  validateWaypoints,
} from './waypoints';

const ams: GeoAddress = {
  id: 'adr-1',
  label: 'Stationsplein 15, 1012AB Amsterdam',
  lat: 52.379189,
  lon: 4.900278,
};

const utr: GeoAddress = {
  id: 'adr-2',
  label: 'Stationshal 12, 3511CE Utrecht',
  lat: 52.089444,
  lon: 5.110278,
};

const rtd: GeoAddress = {
  id: 'adr-3',
  label: 'Stationsplein 1, 3013AJ Rotterdam',
  lat: 51.92442,
  lon: 4.46917,
};

describe('waypoints & stops', () => {
  it('validates pickup, intermediate stops and destination in exact order', () => {
    const check = validateWaypoints(
      ams,
      [{ id: 's1', query: utr.label, address: utr }],
      rtd,
    );
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.waypoints.map((w) => w.id)).toEqual(['adr-1', 'adr-2', 'adr-3']);
    }
  });

  it('rejects missing or unselected stop addresses', () => {
    const check = validateWaypoints(
      ams,
      [{ id: 's1', query: 'Utrecht', address: null }],
      rtd,
    );
    expect(check.ok).toBe(false);
  });

  it('rejects identical pickup and destination or duplicate consecutive stops', () => {
    expect(areAddressesIdentical(ams, { ...ams, id: 'other-id' })).toBe(true);
    const same = validateWaypoints(ams, [], { ...ams });
    expect(same.ok).toBe(false);
  });

  it('reorders, updates and removes stops cleanly', () => {
    const initial = [
      { id: 's1', query: 'A', address: ams },
      { id: 's2', query: 'B', address: utr },
      { id: 's3', query: 'C', address: rtd },
    ];
    const moved = moveStop(initial, 0, 1);
    expect(moved.map((s) => s.id)).toEqual(['s2', 's1', 's3']);

    const updated = updateStopAt(moved, 1, { query: 'Nieuw' });
    expect(updated[1].query).toBe('Nieuw');

    const removed = removeStopAt(updated, 1);
    expect(removed.map((s) => s.id)).toEqual(['s2', 's3']);
  });

  it('builds a default reversed return leg including reversed intermediate stops', () => {
    const rev = reverseLeg(
      ams,
      ams.label,
      rtd,
      rtd.label,
      [
        { id: 's1', query: 'Stop 1', address: utr },
        { id: 's2', query: 'Stop 2', address: ams },
      ],
    );
    expect(rev.returnPickup?.id).toBe(rtd.id);
    expect(rev.returnDestination?.id).toBe(ams.id);
    expect(rev.returnStops.map((s) => s.address?.id)).toEqual([ams.id, utr.id]);
  });
});
