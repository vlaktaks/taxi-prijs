import { describe, expect, it } from 'vitest';
import {
  classifyRouteCandidates,
  parseBRouterGeoJson,
  type RawCandidateRoute,
} from './providers/routing';
import { mapPdokDocToAddress, parseWktPoint } from './providers/geocoding';

const sampleGeom = [
  { lat: 52.379, lon: 4.9 },
  { lat: 52.08, lon: 4.32 },
];

describe('routing & geocoding adapters', () => {
  it('parses PDOK WKT POINT(lon lat) accurately', () => {
    const pt = parseWktPoint('POINT(4.91117072 52.36982289)');
    expect(pt).toEqual({ lon: 4.91117072, lat: 52.36982289 });
    expect(parseWktPoint('INVALID')).toBeNull();

    const addr = mapPdokDocToAddress({
      id: 'adr-123',
      weergavenaam: 'Kadijksplein 1A, 1018AB Amsterdam',
      centroide_ll: 'POINT(4.91117072 52.36982289)',
      straatnaam: 'Kadijksplein',
      huisnummer: 1,
      huisletter: 'A',
      postcode: '1018AB',
      woonplaatsnaam: 'Amsterdam',
    });
    expect(addr?.houseNumber).toBe('1A');
    expect(addr?.city).toBe('Amsterdam');
  });

  it('classifies distinct fastest, shortest and genuine longest alternative routes', () => {
    const candidates: RawCandidateRoute[] = [
      {
        summary: 'Snelweg A4',
        distanceMeters: 64_200,
        durationSeconds: 2_800, // fastest
        geometry: sampleGeom,
      },
      {
        summary: 'Binnendoor N44',
        distanceMeters: 58_100, // shortest
        durationSeconds: 3_600,
        geometry: sampleGeom,
      },
      {
        summary: 'Ring A9 / A5',
        distanceMeters: 71_500, // longest genuine alternative
        durationSeconds: 3_250,
        geometry: sampleGeom,
      },
    ];

    const set = classifyRouteCandidates(candidates, 'sig-1');
    expect(set.singleRouteOnly).toBe(false);
    expect(set.options.map((o) => o.kind)).toEqual(['fastest', 'shortest', 'longest']);
    expect(set.options[0].durationSeconds).toBe(2800);
    expect(set.options[1].distanceMeters).toBe(58100);
    expect(set.options[2].distanceMeters).toBe(71500);
  });

  it('deduplicates identical candidates and marks singleRouteOnly without fake detours', () => {
    const candidates: RawCandidateRoute[] = [
      {
        summary: 'Enige weg',
        distanceMeters: 12_000,
        durationSeconds: 900,
        geometry: sampleGeom,
      },
      {
        summary: 'Zelfde weg',
        distanceMeters: 12_020,
        durationSeconds: 905,
        geometry: sampleGeom,
      },
    ];

    const set = classifyRouteCandidates(candidates, 'sig-single');
    expect(set.singleRouteOnly).toBe(true);
    expect(set.options).toHaveLength(1);
    expect(set.options[0].kind).toBe('fastest');
  });

  it('parses BRouter GeoJSON responses', () => {
    const raw = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            'track-length': '22282',
            'total-time': '1762',
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [4.900278, 52.379189, 2],
              [4.764167, 52.308613, -3],
            ],
          },
        },
      ],
    };
    const parsed = parseBRouterGeoJson(raw, 'Hoofdroute');
    expect(parsed?.distanceMeters).toBe(22282);
    expect(parsed?.durationSeconds).toBe(1762);
    expect(parsed?.geometry).toHaveLength(2);
  });
});
