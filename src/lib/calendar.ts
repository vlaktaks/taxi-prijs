import { formatEuroCents, type VehicleCategory } from './tariffs';
import type {
  AgreedPriceScope,
  AmsterdamDstChoice,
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

export function validPhone(input: string) {
  const phone = input.trim();
  return !phone || (/^\+?[\d ()-]+$/.test(phone) && /^\d{5,17}$/.test(phone.replace(/\D/g, '')));
}

export interface CalendarRidePayload {
  phone?: string;
  custom?: boolean;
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
  indicativeCents: number | null;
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
  uid: string;
  sequence: number;
  title: string;
  location: string;
  details: string;
  startUtcCompact: string; // YYYYMMDDTHHMMSSZ
  endUtcCompact: string; // YYYYMMDDTHHMMSSZ
  googleCalendarUrl: string;
}

export interface CalendarIdentity {
  eventId: string;
  sequence: number;
  dstChoice?: AmsterdamDstChoice | '';
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('crypto.randomUUID is niet beschikbaar.');
}

export function isEventId(value: string): boolean {
  return UUID_RE.test(value);
}

const GOOGLE_CALENDAR_BASE = 'https://calendar.google.com/calendar/render';

/**
 * Converts a local wall-clock date/time in `Europe/Amsterdam` to an exact UTC
 * Epoch timestamp, correctly handling CET (+01:00) and CEST (+02:00) DST transitions.
 */
export type AmsterdamWallInspection =
  | { kind: 'invalid'; message: string }
  | { kind: 'missing'; message: string }
  | { kind: 'unique'; date: Date }
  | {
      kind: 'ambiguous';
      cest: Date;
      cet: Date;
      cestLabel: string;
      cetLabel: string;
    };

function parseWallParts(dateIso: string, timeHm: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHm);
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const probeUtc = new Date(Date.UTC(year, month - 1, day));
  if (
    probeUtc.getUTCFullYear() !== year ||
    probeUtc.getUTCMonth() !== month - 1 ||
    probeUtc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
}

function matchesWall(
  date: Date,
  wall: { year: number; month: number; day: number; hour: number; minute: number },
): boolean {
  const parts = getAmsterdamParts(date);
  return (
    parts.year === wall.year &&
    parts.month === wall.month &&
    parts.day === wall.day &&
    parts.hour === wall.hour &&
    parts.minute === wall.minute
  );
}

/** Offset hours east of UTC that Europe/Amsterdam actually uses. */
function instantAtOffset(
  wall: { year: number; month: number; day: number; hour: number; minute: number },
  offsetHours: 1 | 2,
): Date {
  return new Date(Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour - offsetHours, wall.minute, 0));
}

export function inspectAmsterdamWallTime(dateIso: string, timeHm: string): AmsterdamWallInspection {
  const wall = parseWallParts(dateIso, timeHm);
  if (!wall) {
    return { kind: 'invalid', message: 'Ongeldige datum of tijd voor agenda-afspraak.' };
  }
  const cest = instantAtOffset(wall, 2);
  const cet = instantAtOffset(wall, 1);
  const cestOk = matchesWall(cest, wall);
  const cetOk = matchesWall(cet, wall);
  const label = `${timeHm}`;
  if (cestOk && cetOk) {
    return {
      kind: 'ambiguous',
      cest,
      cet,
      cestLabel: `${label} — zomertijd (CEST, UTC+2)`,
      cetLabel: `${label} — wintertijd (CET, UTC+1)`,
    };
  }
  if (cestOk) return { kind: 'unique', date: cest };
  if (cetOk) return { kind: 'unique', date: cet };
  return {
    kind: 'missing',
    message:
      'Dit tijdstip bestaat niet in tijdzone Europe/Amsterdam vanwege de overgang naar zomertijd.',
  };
}

export function amsterdamWallTimeToUtcDate(
  dateIso: string,
  timeHm: string,
  choice?: AmsterdamDstChoice | '',
): Date {
  const inspected = inspectAmsterdamWallTime(dateIso, timeHm);
  if (inspected.kind === 'invalid' || inspected.kind === 'missing') {
    throw new Error(inspected.message);
  }
  if (inspected.kind === 'unique') return inspected.date;
  if (choice !== 'cest' && choice !== 'cet') {
    throw new Error(
      'Dit tijdstip bestaat tweemaal door de overgang naar wintertijd. Kies zomertijd of wintertijd.',
    );
  }
  return choice === 'cest' ? inspected.cest : inspected.cet;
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

/** Human duration. Sub-second remainder stays in the cent calculation, not in the label. */
export function formatDurationNl(seconds: number): string {
  const totalSeconds = Math.max(0, Math.round(Math.max(0, seconds)));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} uur`);
  if (mins > 0) parts.push(`${mins} min`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs} sec`);
  return parts.join(' ');
}

export function formatDistanceNl(meters: number): string {
  const mm = Math.max(0, Math.round(meters * 1000));
  const km = mm / 1_000_000;
  const text = km.toFixed(3).replace(/\.?0+$/, '');
  return `${text.replace('.', ',')} km`;
}

export function calendarEventFingerprint(event: PreparedCalendarEvent): string {
  return [event.title, event.location, event.details, event.startUtcCompact, event.endUtcCompact].join('\u0001');
}

export function nextExportSequence(previousFingerprint: string, nextFingerprint: string, sequence: number): number {
  const safe = Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : 0;
  if (!previousFingerprint || previousFingerprint === nextFingerprint) return safe;
  return safe + 1;
}

export function finalizeCalendarEvent(
  payload: CalendarRidePayload,
  identity: CalendarIdentity,
  previousFingerprint: string,
): { event: PreparedCalendarEvent; fingerprint: string; sequence: number } {
  const draft = buildCalendarEvent(payload, identity);
  const fingerprint = calendarEventFingerprint(draft);
  const sequence = nextExportSequence(previousFingerprint, fingerprint, identity.sequence);
  const event =
    sequence === draft.sequence
      ? draft
      : buildCalendarEvent(payload, { ...identity, sequence });
  return { event, fingerprint, sequence };
}

export function buildCalendarEvent(
  payload: CalendarRidePayload,
  identity: CalendarIdentity,
): PreparedCalendarEvent {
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

  if (!isEventId(identity.eventId)) {
    throw new Error('Agenda-afspraak mist een geldige identiteit.');
  }
  const startUtc = amsterdamWallTimeToUtcDate(payload.dateIso, payload.timeHm, identity.dstChoice);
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
    ...(payload.phone?.trim() ? [`Telefoon: ${sanitizeLine(payload.phone)}`] : []),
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
  if (payload.indicativeCents !== null) {
    lines.push(`Indicatie ${payload.custom ? 'eigen tarieven' : 'maximumtarief'} (deze rit): ${formatEuroCents(payload.indicativeCents)}`);
  } else {
    lines.push('Geen gepubliceerd maximumtarief voor deze datum.');
  }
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

  const sequence = Number.isSafeInteger(identity.sequence) && identity.sequence >= 0 ? identity.sequence : 0;
  return {
    uid: `taxiprijs-${identity.eventId.toLowerCase()}@taxiprijs.local`,
    sequence,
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

  events.forEach((ev) => {
    lines.push(
      'BEGIN:VEVENT',
      foldIcsLine(`UID:${ev.uid}`),
      `DTSTAMP:${dtStamp}`,
      `SEQUENCE:${ev.sequence}`,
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
