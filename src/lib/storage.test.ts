import { beforeEach, describe, expect, it } from 'vitest';
import {
  DRAFT_MAX_AGE_MS,
  DRAFT_STORAGE_KEY,
  clearDraftSession,
  createInitialSession,
  hasSensitiveBookingData,
  loadDraftSession,
  loadIsolatedDraft,
  purgeSharedOriginDraft,
  saveDraftSession,
  saveIsolatedDraft,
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
    saveIsolatedDraft(session, now);

    const restored = loadIsolatedDraft(new Date('2026-12-25T16:00:00Z'));
    expect(restored.booking.firstName).toBe('Kees');
    expect(restored.booking.agreedPriceInput).toBe('65,00');
    expect(restored.booking.agreedPriceTouched).toBe(true);
  });

  it('expires drafts older than the hard 7-day creation retention limit even if re-saved later', () => {
    const createdAt = new Date('2026-12-01T10:00:00Z');
    const session = createInitialSession(createdAt);
    session.booking.firstName = 'Verlopen';
    // Re-save 5 days later: createdAt remains Dec 1
    saveIsolatedDraft(session, new Date('2026-12-06T10:00:00Z'));

    const expiredLoad = loadIsolatedDraft(
      new Date(createdAt.getTime() + DRAFT_MAX_AGE_MS + 1000),
    );
    expect(expiredLoad.booking.firstName).toBe('');
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    const fresh = createInitialSession(new Date());
    saveIsolatedDraft(fresh, new Date());
    clearDraftSession();
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('discards corrupt, future and missing timestamps without restoring customer data', () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, '{not json');
    expect(loadIsolatedDraft().booking.firstName).toBe('');
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 'tomorrow',
        booking: { firstName: 'Geheim' },
      }),
    );
    expect(loadIsolatedDraft(new Date('2026-12-25T12:00:00Z')).booking.firstName).toBe('');
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: '2026-12-26T12:00:00.000Z',
        booking: { firstName: 'Toekomst' },
      }),
    );
    expect(loadIsolatedDraft(new Date('2026-12-25T12:00:00Z')).booking.firstName).toBe('');

    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ version: 2, createdAt: '2026-12-25T12:00:00.000Z', booking: { firstName: 'Oud' } }),
    );
    expect(loadIsolatedDraft(new Date('2026-12-25T12:00:00Z')).booking.firstName).toBe('');
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('does not persist ride data on the shared web origin and only removes this app key', () => {
    localStorage.setItem('other-app', 'keep');
    localStorage.setItem(DRAFT_STORAGE_KEY, '{"version":1,"booking":{"firstName":"Geheim"}}');
    const session = createInitialSession(new Date('2026-12-25T12:00:00Z'));
    session.booking.firstName = 'Geheim';
    saveDraftSession(session);
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(loadDraftSession().booking.firstName).toBe('');
    expect(localStorage.getItem('other-app')).toBe('keep');
    purgeSharedOriginDraft();
    expect(localStorage.getItem('other-app')).toBe('keep');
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
