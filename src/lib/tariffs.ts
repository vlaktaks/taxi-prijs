export type VehicleCategory = 'car' | 'van';

export interface TariffRates {
  /** Start fare in integer euro cents */
  startCents: number;
  /** Fare per kilometer in integer euro cents */
  perKmCents: number;
  /** Fare per minute in integer euro cents */
  perMinuteCents: number;
}

export interface TariffSchedule {
  id: string;
  validFrom: string; // YYYY-MM-DD inclusive
  validUntil: string; // YYYY-MM-DD inclusive
  sourceUrl: string;
  sourceLabel: string;
  verifiedAt: string; // YYYY-MM-DD
  isCustom?: boolean;
  rates: Record<VehicleCategory, TariffRates>;
}

export interface FareBreakdown {
  scheduleId: string;
  validFrom: string;
  category: VehicleCategory;
  distanceKm: number;
  durationMinutes: number;
  /** Millimetre-rounded distance actually used in the cent calculation. */
  billedDistanceMeters: number;
  /** Millisecond-rounded duration actually used in the cent calculation. */
  billedDurationSeconds: number;
  startCents: number;
  distanceCents: number;
  timeCents: number;
  totalCents: number;
  isCustom: boolean;
}

export const OFFICIAL_SOURCE_URL =
  'https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/taxi/wat-zijn-de-kosten-voor-een-taxi';

export const OFFICIAL_TARIFF_SCHEDULES: readonly TariffSchedule[] = [
  {
    id: 'nl-rijksoverheid-2026',
    validFrom: '2026-01-01',
    validUntil: '2026-12-31',
    sourceUrl: OFFICIAL_SOURCE_URL,
    sourceLabel: 'Door de overheid vastgestelde maximumtarieven 2026 (Rijksoverheid)',
    verifiedAt: '2026-12-25',
    rates: {
      car: {
        startCents: 431,
        perKmCents: 317,
        perMinuteCents: 52,
      },
      van: {
        startCents: 877,
        perKmCents: 400,
        perMinuteCents: 59,
      },
    },
  },
  {
    id: 'nl-rijksoverheid-2027',
    validFrom: '2027-01-01',
    validUntil: '2027-12-31',
    sourceUrl: OFFICIAL_SOURCE_URL,
    sourceLabel: 'Door de overheid vastgestelde maximumtarieven 2027 (Rijksoverheid)',
    verifiedAt: '2026-12-25',
    rates: {
      car: {
        startCents: 450,
        perKmCents: 331,
        perMinuteCents: 55,
      },
      van: {
        startCents: 916,
        perKmCents: 417,
        perMinuteCents: 62,
      },
    },
  },
];

/**
 * Selects the published tariff that is actually in force on the ride date.
 * Returns null outside a published validity window. Never substitutes a
 * neighbouring year and presents it as the statutory maximum.
 */
export function selectTariffSchedule(
  rideDateIso?: string,
  schedules: readonly TariffSchedule[] = OFFICIAL_TARIFF_SCHEDULES,
): TariffSchedule | null {
  if (schedules.length === 0) return null;
  const target =
    rideDateIso && /^\d{4}-\d{2}-\d{2}$/.test(rideDateIso)
      ? rideDateIso
      : todayAmsterdamIso();
  return schedules.find((s) => target >= s.validFrom && target <= s.validUntil) ?? null;
}

/** Official vehicle class capacity. A taxibus may carry fewer than five people; the van tariff still applies to that vehicle. */
export const VEHICLE_PASSENGER_LIMITS: Record<VehicleCategory, { min: number; max: number }> = {
  car: { min: 1, max: 4 },
  van: { min: 1, max: 8 },
};

export function passengerVehicleIssue(
  category: VehicleCategory,
  passengerCount: number,
): string | null {
  if (!Number.isSafeInteger(passengerCount) || passengerCount < 1) {
    return 'Vul een geldig aantal personen in (minimaal 1).';
  }
  const limit = VEHICLE_PASSENGER_LIMITS[category];
  if (passengerCount > limit.max) {
    return category === 'car'
      ? `${passengerCount} personen past niet in een personenauto (maximaal 4). Kies een taxibus of verlaag het aantal.`
      : `${passengerCount} personen past niet in een taxibus (maximaal 8).`;
  }
  return null;
}

export function todayAmsterdamIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Half-up rounding to integer euro cents using BigInt micro-units to eliminate
 * binary IEEE-754 rounding drift on decimal boundaries.
 *
 * Formula: starttarief + (afstand_km * kilometertarief) + (reisduur_min * minuuttarief)
 * One start fare applies per continuous single ride regardless of intermediate stops.
 */
export function calculateFare(params: {
  distanceMeters: number;
  durationSeconds: number;
  category: VehicleCategory;
  schedule: TariffSchedule;
  customRates?: Partial<Record<VehicleCategory, TariffRates>>;
}): FareBreakdown {
  const { distanceMeters, durationSeconds, category, schedule, customRates } = params;
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new Error('Ongeldige afstand voor tariefberekening.');
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
    throw new Error('Ongeldige reisduur voor tariefberekening.');
  }

  const custom = customRates?.[category] ?? (schedule.isCustom ? schedule.rates[category] : undefined);
  const activeRates = custom ?? schedule.rates[category];
  const isCustom = Boolean(custom);

  // Convert meters and milliseconds to integer units for exact decimal arithmetic:
  // distanceMeters rounded to nearest millimeter (1 km = 1_000_000 mm)
  // durationSeconds rounded to nearest millisecond (1 min = 60_000 ms)
  const mm = BigInt(Math.round(distanceMeters * 1000));
  const ms = BigInt(Math.round(durationSeconds * 1000));
  const billedDistanceMeters = Number(mm) / 1000;
  const billedDurationSeconds = Number(ms) / 1000;

  const startCents = activeRates.startCents;
  const distanceCents = Number(
    divRoundHalfUp(mm * BigInt(activeRates.perKmCents), 1_000_000n),
  );
  const timeCents = Number(
    divRoundHalfUp(ms * BigInt(activeRates.perMinuteCents), 60_000n),
  );
  const totalCents = startCents + distanceCents + timeCents;

  return {
    scheduleId: schedule.id,
    validFrom: schedule.validFrom,
    category,
    distanceKm: billedDistanceMeters / 1000,
    durationMinutes: billedDurationSeconds / 60,
    billedDistanceMeters,
    billedDurationSeconds,
    startCents,
    distanceCents,
    timeCents,
    totalCents,
    isCustom,
  };
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export function formatEuroCents(cents: number): string {
  const safe = Math.round(cents);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const euros = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  const euroFormatted = euros.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}€ ${euroFormatted},${rem}`;
}

export function parseEuroInputToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/^€\s*/, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  // Support Dutch "48,50", "48", "1.250,50" or plain "48.50"
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, frac = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 10_000_000) return null;
  return cents;
}

export function centsToEuroInput(cents: number): string {
  const abs = Math.max(0, Math.round(cents));
  const euros = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${euros},${rem}`;
}
