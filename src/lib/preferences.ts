import { parseEuroInputToCents, type TariffSchedule } from './tariffs';

export const themeKey = 'taxi-prijs:theme:v1';
export const ratesKey = 'taxi-prijs:rates:v1';
export const installKey = 'taxi-prijs:install:v1';
export const fields = ['startCents', 'perKmCents', 'perMinuteCents'] as const;
export const vehicles = ['car', 'van'] as const;
export type Rates = TariffSchedule['rates'];

export function readTheme() {
  try {
    if (localStorage.getItem(themeKey) === 'light') return 'light';
  } catch { /* Storage may be blocked. */ }
  return 'dark';
}

export function parseRate(value: string) {
  return /^\d+([.,]\d{1,2})?$/.test(value.trim()) ? parseEuroInputToCents(value) : null;
}

export function readRates(): Rates | null {
  try {
    const data = JSON.parse(localStorage.getItem(ratesKey) ?? 'null');
    if (data?.version !== 1 || data.mode !== 'custom') return null;
    for (const category of vehicles) {
      for (const field of fields) {
        const value = data.rates?.[category]?.[field];
        if (!Number.isSafeInteger(value) || value < 0 || value > 10_000_000) return null;
      }
    }
    return data.rates;
  } catch { return null; }
}

export function customSchedule(rates: Rates): TariffSchedule {
  return { id: 'custom', isCustom: true, rates, sourceLabel: 'Eigen tarieven',
    sourceUrl: '', verifiedAt: '', validFrom: '', validUntil: '' };
}
