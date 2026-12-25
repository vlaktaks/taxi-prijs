import { beforeEach, describe, expect, it } from 'vitest';
import {
  DRAFT_MAX_AGE_MS,
  DRAFT_STORAGE_KEY,
  clearDraftSession,
  createInitialSession,
  hasSensitiveBookingData,
  loadDraftSession,
  saveDraftSession,
} from './storage';
import { isAllowedExternalUrl } from './external';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe('draft session storage & external URL allowlist', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
    });
  });

  it('persists and restores draft sessions across refreshes while preserving customer details', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const session = createInitialSession(now);
    session.booking.firstName = 'Kees';
    session.booking.lastName = 'Bakker';
    session.booking.agreedPriceInput = '65,00';
    session.booking.agreedPriceTouched = true;

    expect(hasSensitiveBookingData(session)).toBe(true);
    saveDraftSession(session, now);

    const restored = loadDraftSession(new Date('2026-12-25T16:00:00Z'));
    expect(restored.booking.firstName).toBe('Kees');
    expect(restored.booking.agreedPriceInput).toBe('65,00');
    expect(restored.booking.agreedPriceTouched).toBe(true);
  });

  it('expires drafts older than the hard 7-day creation retention limit even if re-saved later', () => {
    const createdAt = new Date('2026-12-01T10:00:00Z');
    const session = createInitialSession(createdAt);
    session.booking.firstName = 'Verlopen';
    // Re-save 5 days later: createdAt remains Dec 1
    saveDraftSession(session, new Date('2026-12-06T10:00:00Z'));

    const expiredLoad = loadDraftSession(
      new Date(createdAt.getTime() + DRAFT_MAX_AGE_MS + 1000),
    );
    expect(expiredLoad.booking.firstName).toBe('');
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    const fresh = createInitialSession(new Date());
    saveDraftSession(fresh, new Date());
    clearDraftSession();
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('enforces strict external URL opener allowlist (exact paths & action=TEMPLATE)', () => {
    expect(isAllowedExternalUrl('https://github.com/vlaktaks/taxi-prijs')).toBe(true);
    expect(
      isAllowedExternalUrl(
        'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Taxirit',
      ),
    ).toBe(true);
    expect(isAllowedExternalUrl('https://calendar.google.com/calendar/renderevil')).toBe(
      false,
    );
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('https://evil.example.com/calendar')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
  });
});
