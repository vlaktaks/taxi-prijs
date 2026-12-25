import { formatEuroCents, type VehicleCategory } from './tariffs';
import type {
  AgreedPriceScope,
  GeoAddress,
  PaymentMethod,
  TripType,
} from '../types';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pin: 'Pin',
  cash: 'Contant',
  invoice: 'Op rekening',
  tikkie: 'Tikkie',
};

export interface CalendarRidePayload {
  firstName: string;
  lastName: string;
  passengerCount: number;
  paymentMethod: PaymentMethod;
  pickup: GeoAddress;
  destination: GeoAddress;
  stops: GeoAddress[];
  category: VehicleCategory;
  dateIso: string; // YYYY-MM-DD in Europe/Amsterdam
  timeHm: string; // HH:MM in Europe/Amsterdam
  durationSeconds: number;
  distanceMeters: number;
  indicativeCents: number;
  agreedCents: number;
  agreedPriceScope: AgreedPriceScope;
  tripType: TripType;
  leg: 'outbound' | 'return';
  routeSummary: string;
}

export function parsePassengerCount(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const count = Number(cleaned);
  if (!Number.isSafeInteger(count) || count < 1 || count > 99) return null;
  return count;
}

export interface PreparedCalendarEvent {
  title: string;
  location: string;
  details: string;
  startUtcCompact: string; // YYYYMMDDTHHMMSSZ
  endUtcCompact: string; // YYYYMMDDTHHMMSSZ
  googleCalendarUrl: string;
}

const GOOGLE_CALENDAR_BASE = 'https://calendar.google.com/calendar/render';

/**
 * Converts a local wall-clock date/time in `Europe/Amsterdam` to an exact UTC
 * Epoch timestamp, correctly handling CET (+01:00) and CEST (+02:00) DST transitions.
 */
export function amsterdamWallTimeToUtcDate(dateIso: string, timeHm: string): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHm);
  if (!dateMatch || !timeMatch) {
    throw new Error('Ongeldige datum of tijd voor agenda-afspraak.');
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    throw new Error('Datum of tijd valt buiten bereik.');
  }

  // Validate calendar day (e.g., reject 2026-02-30)
  const probeUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  if (
    probeUtc.getUTCFullYear() !== year ||
    probeUtc.getUTCMonth() !== month - 1 ||
    probeUtc.getUTCDate() !== day
  ) {
    throw new Error('Ongeldige kalenderdatum.');
  }

  // Iteratively align UTC timestamp so its representation in Europe/Amsterdam matches wall time
  let guessMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 4; i += 1) {
    const parts = getAmsterdamParts(new Date(guessMs));
    const representedAsUtcMs = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      0,
    );
    const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
    const diff = targetAsUtcMs - representedAsUtcMs;
    if (diff === 0) break;
    guessMs += diff;
  }

  // Final round-trip verification: catches nonexistent spring-forward DST wall times (e.g. 02:30 CEST jump)
  const finalParts = getAmsterdamParts(new Date(guessMs));
  if (
    finalParts.year !== year ||
    finalParts.month !== month ||
    finalParts.day !== day ||
    finalParts.hour !== hour ||
    finalParts.minute !== minute
  ) {
    throw new Error(
      'Dit tijdstip bestaat niet in tijdzone Europe/Amsterdam vanwege de overgang naar zomertijd.',
    );
  }

  return new Date(guessMs);
}

function getAmsterdamParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

export function formatUtcCompact(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function sanitizeLine(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim();
}

export function formatDurationNl(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${totalMinutes} min`;
  if (mins === 0) return `${hours} uur`;
  return `${hours} uur ${mins} min`;
}

export function formatDistanceNl(meters: number): string {
  const km = Math.round(meters / 100) / 10;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

export function buildCalendarEvent(payload: CalendarRidePayload): PreparedCalendarEvent {
  const first = sanitizeLine(payload.firstName);
  const last = sanitizeLine(payload.lastName);
  if (!first || !last) {
    throw new Error('Vul voornaam en achternaam van de klant in.');
  }

  const fullName = `${first} ${last}`;
  const suffix =
    payload.tripType === 'return'
      ? payload.leg === 'return'
        ? ' (Retour)'
        : ' (Heenrit)'
      : '';
  const title = `Taxirit — ${fullName}${suffix}`;

  const startUtc = amsterdamWallTimeToUtcDate(payload.dateIso, payload.timeHm);
  const durationMs = Math.max(60_000, Math.round(payload.durationSeconds) * 1000);
  const endUtc = new Date(startUtc.getTime() + durationMs);

  const startUtcCompact = formatUtcCompact(startUtc);
  const endUtcCompact = formatUtcCompact(endUtc);

  const vehicleLabel =
    payload.category === 'van' ? 'Taxibus (5–8 personen)' : 'Personenauto (1–4 personen)';

  const tripLabel =
    payload.tripType === 'return'
      ? payload.leg === 'return'
        ? 'Retour (terugrit)'
        : 'Retour (heenrit)'
      : 'Enkele rit';

  const agreedScopeNote =
    payload.tripType === 'return'
      ? payload.agreedPriceScope === 'total'
        ? ' (totaalbedrag retour)'
        : ' (prijs per enkele rit)'
      : '';

  if (!Number.isSafeInteger(payload.passengerCount) || payload.passengerCount < 1) {
    throw new Error('Vul een geldig aantal personen in (minimaal 1).');
  }

  const passengerLabel =
    payload.passengerCount === 1
      ? '1 persoon'
      : `${payload.passengerCount} personen`;

  const paymentLabel = PAYMENT_METHOD_LABELS[payload.paymentMethod] ?? 'Pin';

  const lines: string[] = [
    `Klant: ${fullName}`,
    `Aantal personen: ${passengerLabel}`,
    `Betaalt via: ${paymentLabel}`,
    `Type rit: ${tripLabel}`,
    `Voertuig: ${vehicleLabel}`,
    `Ophaaladres: ${sanitizeLine(payload.pickup.label)}`,
  ];

  if (payload.stops.length > 0) {
    payload.stops.forEach((s, idx) => {
      lines.push(`Tussenstop ${idx + 1}: ${sanitizeLine(s.label)}`);
    });
  }

  lines.push(`Bestemming: ${sanitizeLine(payload.destination.label)}`);
  lines.push(`Afgesproken ritprijs: ${formatEuroCents(payload.agreedCents)}${agreedScopeNote}`);
  lines.push(`Wettelijke maximum-indicatie (deze rit): ${formatEuroCents(payload.indicativeCents)}`);
  lines.push(`Afstand: ${formatDistanceNl(payload.distanceMeters)}`);
  lines.push(`Verwachte rijtijd: ${formatDurationNl(payload.durationSeconds)}`);
  if (payload.routeSummary) {
    lines.push(`Gekozen route: ${sanitizeLine(payload.routeSummary)}`);
  }

  const details = lines.join('\n');
  const location = sanitizeLine(payload.pickup.label);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startUtcCompact}/${endUtcCompact}`,
    ctz: 'Europe/Amsterdam',
    location,
    details,
  });

  return {
    title,
    location,
    details,
    startUtcCompact,
    endUtcCompact,
    googleCalendarUrl: `${GOOGLE_CALENDAR_BASE}?${params.toString()}`,
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function foldIcsLine(line: string): string {
  // RFC 5545 §3.1: fold lines at <= 75 UTF-8 octets without splitting Unicode code points
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(chunks.length === 0 ? current : ` ${current}`);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // Continuation line starts with a single space octet
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(chunks.length === 0 ? current : ` ${current}`);
  }
  return chunks.join('\r\n');
}

export function buildIcsFile(
  events: PreparedCalendarEvent[],
  now: Date = new Date(),
): string {
  if (events.length === 0) {
    throw new Error('Geen agenda-afspraken om te exporteren.');
  }
  const dtStamp = formatUtcCompact(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Taxi Prijs//NL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  events.forEach((ev, index) => {
    const uid = `taxiprijs-${ev.startUtcCompact}-${index + 1}@taxiprijs.local`;
    lines.push(
      'BEGIN:VEVENT',
      foldIcsLine(`UID:${uid}`),
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${ev.startUtcCompact}`,
      `DTEND:${ev.endUtcCompact}`,
      foldIcsLine(`SUMMARY:${escapeIcsText(ev.title)}`),
      foldIcsLine(`LOCATION:${escapeIcsText(ev.location)}`),
      foldIcsLine(`DESCRIPTION:${escapeIcsText(ev.details)}`),
      'END:VEVENT',
    );
  });

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
