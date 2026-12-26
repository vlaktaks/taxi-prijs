import { describe, expect, it } from 'vitest';
import {
  amsterdamWallTimeToUtcDate,
  buildCalendarEvent,
  buildIcsFile,
  calendarEventFingerprint,
  nextExportSequence,
  formatDurationNl,
  inspectAmsterdamWallTime,
  parsePassengerCount,
  type CalendarRidePayload,
} from './calendar';

const OUT_ID = '11111111-1111-4111-8111-111111111111';
const RET_ID = '22222222-2222-4222-8222-222222222222';

function build(payload: CalendarRidePayload, eventId = OUT_ID, sequence = 0) {
  return buildCalendarEvent(payload, { eventId, sequence });
}
import type { GeoAddress } from '../types';

const pickup: GeoAddress = {
  id: 'p1',
  label: 'Damrak 1, 1012LG Amsterdam',
  lat: 52.377,
  lon: 4.898,
};

const dest: GeoAddress = {
  id: 'd1',
  label: 'Vertrekpassage 1, 1118AP Schiphol',
  lat: 52.309,
  lon: 4.764,
};

describe('Google Calendar & Europe/Amsterdam timezone formatting', () => {
  it('shows ride time in minutes and seconds, not milliseconds', () => {
    expect(formatDurationNl(14.5 * 60)).toBe('14 min 30 sec');
    expect(formatDurationNl(15 * 60)).toBe('15 min');
    expect(formatDurationNl(90.4)).toBe('1 min 30 sec');
    expect(formatDurationNl(90.4)).not.toMatch(/,/);
  });

  it('converts winter time (CET, UTC+1) and summer time (CEST, UTC+2) accurately', () => {
    // Winter: 15 Jan 2026 09:30 Amsterdam == 08:30 UTC
    const winter = amsterdamWallTimeToUtcDate('2026-01-15', '09:30');
    expect(winter.toISOString()).toBe('2026-01-15T08:30:00.000Z');

    // Summer: 15 Jul 2026 09:30 Amsterdam == 07:30 UTC
    const summer = amsterdamWallTimeToUtcDate('2026-07-15', '09:30');
    expect(summer.toISOString()).toBe('2026-07-15T07:30:00.000Z');
  });

  it('rejects impossible calendar dates and nonexistent spring-forward DST wall times', () => {
    expect(() => amsterdamWallTimeToUtcDate('2026-02-30', '10:00')).toThrow();
    // 29 March 2026 02:30 does not exist in Europe/Amsterdam (clocks jump 02:00 -> 03:00)
    expect(() => amsterdamWallTimeToUtcDate('2026-03-29', '02:30')).toThrow();
    // 03:30 CEST exists (01:30 UTC)
    expect(amsterdamWallTimeToUtcDate('2026-03-29', '03:30').toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
  });

  it('builds a properly URL-encoded Google Calendar TEMPLATE link with actual passenger count and without URL injection', () => {
    expect(parsePassengerCount('6')).toBe(6);
    expect(parsePassengerCount(' 1 ')).toBe(1);
    expect(parsePassengerCount('0')).toBeNull();
    expect(parsePassengerCount('abc')).toBeNull();

    const ev = build({
      firstName: 'Jan & Piet',
      phone: '+31 6 00000000',
      lastName: 'van der Berg\n<script>alert(1)</script>',
      passengerCount: 6,
      paymentMethod: 'tikkie',
      pickup,
      destination: dest,
      stops: [
        {
          id: 's1',
          label: 'Station Lelylaan, Amsterdam',
          lat: 52.357,
          lon: 4.834,
        },
      ],
      category: 'van',
      dateIso: '2026-07-20',
      timeHm: '14:00',
      durationSeconds: 1800, // 30 min
      distanceMeters: 18_400,
      indicativeCents: 10090,
      agreedCents: 7500,
      agreedPriceScope: 'total',
      tripType: 'return',
      leg: 'outbound',
      routeSummary: 'Snelste route',
    });

    expect(ev.title).toContain('Taxirit — Jan & Piet van der Berg');
    expect(ev.title).not.toContain('\n');
    expect(ev.startUtcCompact).toBe('20260720T120000Z');
    expect(ev.endUtcCompact).toBe('20260720T123000Z');

    const parsed = new URL(ev.googleCalendarUrl);
    expect(parsed.searchParams.get('details')).toContain('Telefoon: +31 6 00000000');
    expect(parsed.origin).toBe('https://calendar.google.com');
    expect(parsed.pathname).toBe('/calendar/render');
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE');
    expect(parsed.searchParams.get('ctz')).toBe('Europe/Amsterdam');
    expect(parsed.searchParams.get('dates')).toBe(
      '20260720T120000Z/20260720T123000Z',
    );
    expect(parsed.searchParams.get('details')).toContain('Aantal personen: 6 personen');
    expect(parsed.searchParams.get('details')).toContain('Betaalt via: Tikkie');
    expect(parsed.searchParams.get('details')).toContain('Tussenstop 1:');
    expect(parsed.searchParams.get('details')).toContain('€ 75,00');
  });

  it('generates separate outbound and return events in a valid RFC 5545 .ics export', () => {
    const out = build({
      phone: '0031 6 00000000',
      custom: true,
      firstName: 'Sanne',
      lastName: 'Jansen',
      passengerCount: 1,
      paymentMethod: 'invoice',
      pickup,
      destination: dest,
      stops: [],
      category: 'car',
      dateIso: '2026-12-26',
      timeHm: '08:00',
      durationSeconds: 1500,
      distanceMeters: 17_500,
      indicativeCents: 7279,
      agreedCents: 11000,
      agreedPriceScope: 'total',
      tripType: 'return',
      leg: 'outbound',
      routeSummary: 'Snelste route',
    });

    const ret = build({
      phone: '0031 6 00000000',
      custom: true,
      firstName: 'Sanne',
      lastName: 'Jansen',
      passengerCount: 1,
      paymentMethod: 'cash',
      pickup: dest,
      destination: pickup,
      stops: [],
      category: 'car',
      dateIso: '2026-12-28',
      timeHm: '19:30',
      durationSeconds: 1620,
      distanceMeters: 18_100,
      indicativeCents: 7573,
      agreedCents: 11000,
      agreedPriceScope: 'total',
      tripType: 'return',
      leg: 'return',
      routeSummary: 'Snelste route',
    }, RET_ID);

    const ics = buildIcsFile([out, ret], new Date('2026-12-25T12:00:00Z'));
    const unfoldedIcs = ics.replace(/\r\n /g, '');
    expect(unfoldedIcs.match(/Telefoon: 0031 6 00000000/g)).toHaveLength(2);
    expect(unfoldedIcs.match(/Indicatie eigen tarieven/g)).toHaveLength(2);
    expect(new URL(ret.googleCalendarUrl).searchParams.get('details')).toContain('Telefoon: 0031 6 00000000');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(unfoldedIcs).toContain('Aantal personen: 1 persoon');
    expect(unfoldedIcs).toContain('Betaalt via: Op rekening');
    expect(unfoldedIcs).toContain('Betaalt via: Contant');
    expect(unfoldedIcs).toContain('(Heenrit)');
    expect(unfoldedIcs).toContain('(Retour)');
    expect(unfoldedIcs).toContain(`UID:taxiprijs-${OUT_ID}@taxiprijs.local`);
    expect(unfoldedIcs).toContain(`UID:taxiprijs-${RET_ID}@taxiprijs.local`);
    expect(out.uid).not.toBe(ret.uid);
  });

  it('keeps a booking UID when the price changes and gives a new ride a new UID', () => {
    const base: CalendarRidePayload = {
      firstName: 'Sanne',
      lastName: 'Jansen',
      passengerCount: 2,
      paymentMethod: 'pin',
      pickup,
      destination: dest,
      stops: [],
      category: 'car',
      dateIso: '2026-12-26',
      timeHm: '08:00',
      durationSeconds: 1500,
      distanceMeters: 17_500,
      indicativeCents: 7279,
      agreedCents: 11000,
      agreedPriceScope: 'total',
      tripType: 'single',
      leg: 'outbound',
      routeSummary: 'Snelste route',
    };
    const first = build(base);
    const withPhone = build({ ...base, phone: '06 00000000' });
    expect(withPhone.uid).toBe(first.uid);
    expect(first.details).not.toContain('Telefoon:');
    expect(nextExportSequence(calendarEventFingerprint(first), calendarEventFingerprint(withPhone), 1)).toBe(2);
    const repriced = build({ ...base, agreedCents: 12000 });
    const renamed = build({ ...base, firstName: 'Sanneke' });
    const retimed = build({ ...base, timeHm: '09:15' });
    const otherRide = build(base, RET_ID);
    expect(first.uid).toBe(repriced.uid);
    expect(first.uid).toBe(renamed.uid);
    expect(first.uid).toBe(retimed.uid);
    expect(otherRide.uid).not.toBe(first.uid);
    expect(first.uid).not.toContain('Sanne');
    expect(first.uid).not.toContain('Damrak');
  });

  it('requires an explicit choice for the ambiguous autumn fallback hour', () => {
    const inspected = inspectAmsterdamWallTime('2026-10-25', '02:30');
    expect(inspected.kind).toBe('ambiguous');
    if (inspected.kind !== 'ambiguous') return;
    expect(inspected.cest.toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(inspected.cet.toISOString()).toBe('2026-10-25T01:30:00.000Z');
    expect(() => amsterdamWallTimeToUtcDate('2026-10-25', '02:30')).toThrow(/tweemaal/);
    expect(amsterdamWallTimeToUtcDate('2026-10-25', '02:30', 'cest').toISOString()).toBe(
      '2026-10-25T00:30:00.000Z',
    );
    expect(amsterdamWallTimeToUtcDate('2026-10-25', '02:30', 'cet').toISOString()).toBe(
      '2026-10-25T01:30:00.000Z',
    );
  });

  it('folds long multi-byte UTF-8 diacritic and emoji lines within 75 octets without corrupting characters', () => {
    const ev = build({
      firstName: 'Renée-Élodie',
      lastName: 'van ’t Hooft-Sørenson 🚕✨',
      passengerCount: 3,
      paymentMethod: 'pin',
      pickup: {
        ...pickup,
        label:
          'Burgemeester Röellstraat 125-II, 1064BJ Amsterdam-Slotermeer, Noord-Holland',
      },
      destination: dest,
      stops: [],
      category: 'car',
      dateIso: '2026-10-25',
      timeHm: '04:15',
      durationSeconds: 1800,
      distanceMeters: 20_000,
      indicativeCents: 8000,
      agreedCents: 7500,
      agreedPriceScope: 'total',
      tripType: 'single',
      leg: 'outbound',
      routeSummary: 'Snelste route langs knooppunt De Nieuwe Meer',
    });

    const ics = buildIcsFile([ev], new Date('2026-12-25T12:00:00Z'));
    const encoder = new TextEncoder();
    for (const rawLine of ics.split('\r\n')) {
      if (!rawLine) continue;
      expect(encoder.encode(rawLine).length).toBeLessThanOrEqual(75);
      // Ensure no lone UTF-16 surrogates (U+FFFD on re-encode)
      expect(rawLine.includes('\uFFFD')).toBe(false);
    }
  });
});
