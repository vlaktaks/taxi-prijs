import { isTauri } from '@tauri-apps/api/core';
import type {
  AppDraftSession,
  BookingDraft,
  GeoAddress,
  PaymentMethod,
  StopPoint,
} from '../types';
import { createEventId, isEventId } from './calendar';
import { todayAmsterdamIso } from './tariffs';

export const DRAFT_STORAGE_KEY = 'taxi-prijs:draft:v1';
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // Hard 7-day privacy retention limit
export const MAX_INTERMEDIATE_STOPS = 12;

export function defaultBookingDraft(now: Date = new Date()): BookingDraft {
  const today = todayAmsterdamIso(now);
  return {
    open: false,
    firstName: '',
    lastName: '',
    passengerCountInput: '',
    paymentMethod: 'pin',
    outboundDate: today,
    outboundTime: '09:00',
    tripType: 'single',
    agreedPriceInput: '',
    agreedPriceTouched: false,
    agreedPriceScope: 'total',
    returnDate: today,
    returnTime: '17:00',
    returnPickupQuery: '',
    returnPickup: null,
    returnDestinationQuery: '',
    returnDestination: null,
    returnStops: [],
    returnCustomized: false,
    returnSelectedKind: 'fastest',
    outboundEventId: createEventId(),
    returnEventId: createEventId(),
    outboundSequence: 0,
    returnSequence: 0,
    outboundExportFingerprint: '',
    returnExportFingerprint: '',
    outboundDstChoice: '',
    returnDstChoice: '',
  };
}

export function persistentDraftsEnabled(): boolean {
  try {
    return isTauri();
  } catch {
    return false;
  }
}

/** Removes only this app's draft key. Never clears other apps on the same origin. */
export function purgeSharedOriginDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore if storage is unavailable.
  }
}

const CREATED_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function readCreatedAtMs(value: unknown): number | null {
  if (typeof value !== 'string' || !CREATED_AT_RE.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isDraftRetentionExceeded(
  createdAt: string | undefined,
  now: Date = new Date(),
): boolean {
  const ms = readCreatedAtMs(createdAt);
  if (ms === null) return true;
  if (ms > now.getTime()) return true;
  return now.getTime() - ms > DRAFT_MAX_AGE_MS;
}

export function createInitialSession(now: Date = new Date()): AppDraftSession {
  const iso = now.toISOString();
  return {
    version: 1,
    createdAt: iso,
    savedAt: iso,
    pickupQuery: '',
    pickup: null,
    destinationQuery: '',
    destination: null,
    stops: [],
    category: 'car',
    selectedRouteKind: 'fastest',
    booking: defaultBookingDraft(now),
  };
}

export function hasUnsavedRideData(session: AppDraftSession): boolean {
  const b = session.booking;
  return Boolean(
    session.pickup ||
      session.destination ||
      session.pickupQuery.trim() ||
      session.destinationQuery.trim() ||
      session.stops.some((s) => s.query.trim() || s.address) ||
      b.firstName.trim() ||
      b.lastName.trim() ||
      b.passengerCountInput.trim() ||
      (b.agreedPriceTouched && b.agreedPriceInput.trim()) ||
      b.returnPickup ||
      b.returnDestination ||
      b.returnPickupQuery.trim() ||
      b.returnDestinationQuery.trim() ||
      b.returnStops.some((s) => s.query.trim() || s.address),
  );
}

export function hasSensitiveBookingData(session: AppDraftSession): boolean {
  const b = session.booking;
  return Boolean(
    b.firstName.trim() ||
      b.lastName.trim() ||
      b.passengerCountInput.trim() ||
      (b.agreedPriceTouched && b.agreedPriceInput.trim()),
  );
}

function isValidGeoAddress(val: unknown): val is GeoAddress {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.label === 'string' &&
    typeof obj.lat === 'number' &&
    Number.isFinite(obj.lat) &&
    obj.lat >= -90 &&
    obj.lat <= 90 &&
    typeof obj.lon === 'number' &&
    Number.isFinite(obj.lon) &&
    obj.lon >= -180 &&
    obj.lon <= 180
  );
}

function sanitizeStops(raw: unknown): StopPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_INTERMEDIATE_STOPS)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, index) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `stop-${index + 1}`,
      query: typeof item.query === 'string' ? item.query.slice(0, 200) : '',
      address: isValidGeoAddress(item.address) ? item.address : null,
    }));
}

export function loadIsolatedDraft(now: Date = new Date()): AppDraftSession {
  const fallback = createInitialSession(now);
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed.version !== 1) {
      purgeSharedOriginDraft();
      return fallback;
    }

    const originMs = readCreatedAtMs(parsed.createdAt);
    if (originMs === null || originMs > now.getTime() || now.getTime() - originMs > DRAFT_MAX_AGE_MS) {
      purgeSharedOriginDraft();
      return fallback;
    }
    const originIso = parsed.createdAt as string;

    const rawBooking =
      parsed.booking && typeof parsed.booking === 'object'
        ? (parsed.booking as Record<string, unknown>)
        : {};
    const defB = fallback.booking;

    const booking: BookingDraft = {
      open: Boolean(rawBooking.open),
      firstName:
        typeof rawBooking.firstName === 'string' ? rawBooking.firstName.slice(0, 100) : '',
      lastName:
        typeof rawBooking.lastName === 'string' ? rawBooking.lastName.slice(0, 100) : '',
      passengerCountInput:
        typeof rawBooking.passengerCountInput === 'string'
          ? rawBooking.passengerCountInput.slice(0, 8)
          : '',
      paymentMethod: (
        ['pin', 'cash', 'invoice', 'tikkie'] as const
      ).includes(rawBooking.paymentMethod as PaymentMethod)
        ? (rawBooking.paymentMethod as PaymentMethod)
        : defB.paymentMethod,
      outboundDate:
        typeof rawBooking.outboundDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawBooking.outboundDate)
          ? rawBooking.outboundDate
          : defB.outboundDate,
      outboundTime:
        typeof rawBooking.outboundTime === 'string' &&
        /^\d{2}:\d{2}$/.test(rawBooking.outboundTime)
          ? rawBooking.outboundTime
          : defB.outboundTime,
      tripType: rawBooking.tripType === 'return' ? 'return' : 'single',
      agreedPriceInput:
        typeof rawBooking.agreedPriceInput === 'string'
          ? rawBooking.agreedPriceInput.slice(0, 24)
          : '',
      agreedPriceTouched: Boolean(rawBooking.agreedPriceTouched),
      agreedPriceScope:
        rawBooking.agreedPriceScope === 'per_ride' ? 'per_ride' : 'total',
      returnDate:
        typeof rawBooking.returnDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawBooking.returnDate)
          ? rawBooking.returnDate
          : defB.returnDate,
      returnTime:
        typeof rawBooking.returnTime === 'string' &&
        /^\d{2}:\d{2}$/.test(rawBooking.returnTime)
          ? rawBooking.returnTime
          : defB.returnTime,
      returnPickupQuery:
        typeof rawBooking.returnPickupQuery === 'string'
          ? rawBooking.returnPickupQuery.slice(0, 200)
          : '',
      returnPickup: isValidGeoAddress(rawBooking.returnPickup)
        ? rawBooking.returnPickup
        : null,
      returnDestinationQuery:
        typeof rawBooking.returnDestinationQuery === 'string'
          ? rawBooking.returnDestinationQuery.slice(0, 200)
          : '',
      returnDestination: isValidGeoAddress(rawBooking.returnDestination)
        ? rawBooking.returnDestination
        : null,
      returnStops: sanitizeStops(rawBooking.returnStops),
      returnCustomized: Boolean(rawBooking.returnCustomized),
      returnSelectedKind:
        rawBooking.returnSelectedKind === 'shortest' ||
        rawBooking.returnSelectedKind === 'longest'
          ? rawBooking.returnSelectedKind
          : 'fastest',
      outboundEventId:
        typeof rawBooking.outboundEventId === 'string' && isEventId(rawBooking.outboundEventId)
          ? rawBooking.outboundEventId
          : createEventId(),
      returnEventId:
        typeof rawBooking.returnEventId === 'string' && isEventId(rawBooking.returnEventId)
          ? rawBooking.returnEventId
          : createEventId(),
      outboundSequence:
        typeof rawBooking.outboundSequence === 'number' &&
        Number.isSafeInteger(rawBooking.outboundSequence) &&
        rawBooking.outboundSequence >= 0
          ? rawBooking.outboundSequence
          : 0,
      returnSequence:
        typeof rawBooking.returnSequence === 'number' &&
        Number.isSafeInteger(rawBooking.returnSequence) &&
        rawBooking.returnSequence >= 0
          ? rawBooking.returnSequence
          : 0,
      outboundExportFingerprint:
        typeof rawBooking.outboundExportFingerprint === 'string'
          ? rawBooking.outboundExportFingerprint.slice(0, 4000)
          : '',
      returnExportFingerprint:
        typeof rawBooking.returnExportFingerprint === 'string'
          ? rawBooking.returnExportFingerprint.slice(0, 4000)
          : '',
      outboundDstChoice: rawBooking.outboundDstChoice === 'cest' || rawBooking.outboundDstChoice === 'cet'
        ? rawBooking.outboundDstChoice
        : '',
      returnDstChoice: rawBooking.returnDstChoice === 'cest' || rawBooking.returnDstChoice === 'cet'
        ? rawBooking.returnDstChoice
        : '',
    };

    return {
      version: 1,
      createdAt: originIso ?? fallback.createdAt,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : fallback.savedAt,
      pickupQuery:
        typeof parsed.pickupQuery === 'string' ? parsed.pickupQuery.slice(0, 200) : '',
      pickup: isValidGeoAddress(parsed.pickup) ? parsed.pickup : null,
      destinationQuery:
        typeof parsed.destinationQuery === 'string'
          ? parsed.destinationQuery.slice(0, 200)
          : '',
      destination: isValidGeoAddress(parsed.destination) ? parsed.destination : null,
      stops: sanitizeStops(parsed.stops),
      category: parsed.category === 'van' ? 'van' : 'car',
      selectedRouteKind:
        parsed.selectedRouteKind === 'shortest' || parsed.selectedRouteKind === 'longest'
          ? parsed.selectedRouteKind
          : 'fastest',
      booking,
    };
  } catch {
    purgeSharedOriginDraft();
    return fallback;
  }
}

export function saveIsolatedDraft(session: AppDraftSession, now: Date = new Date()): void {
  try {
    const iso = now.toISOString();
    const createdMs = readCreatedAtMs(session.createdAt);
    if (createdMs === null || createdMs > now.getTime() || now.getTime() - createdMs > DRAFT_MAX_AGE_MS) {
      purgeSharedOriginDraft();
      return;
    }
    const next: AppDraftSession = {
      ...session,
      createdAt: session.createdAt,
      savedAt: iso,
    };
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly without crashing UI.
  }
}

export function loadDraftSession(now: Date = new Date()): AppDraftSession {
  if (!persistentDraftsEnabled()) {
    purgeSharedOriginDraft();
    return createInitialSession(now);
  }
  return loadIsolatedDraft(now);
}

export function saveDraftSession(session: AppDraftSession, now: Date = new Date()): void {
  if (!persistentDraftsEnabled()) {
    purgeSharedOriginDraft();
    return;
  }
  saveIsolatedDraft(session, now);
}

export function clearDraftSession(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore if unavailable.
  }
}
