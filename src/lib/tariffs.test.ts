import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_TARIFF_SCHEDULES,
  calculateFare,
  centsToEuroInput,
  formatEuroCents,
  parseEuroInputToCents,
  passengerVehicleIssue,
  selectTariffSchedule,
} from './tariffs';

describe('tariffs', () => {
  it('selects 2026 official tariffs for 2026 dates and 2027 tariffs for 2027 dates', () => {
    expect(selectTariffSchedule('2025-12-31')).toBeNull();
    expect(selectTariffSchedule('2026-01-01')?.id).toBe('nl-rijksoverheid-2026');
    expect(selectTariffSchedule('2026-05-14')?.id).toBe('nl-rijksoverheid-2026');
    expect(selectTariffSchedule('2026-12-31')?.id).toBe('nl-rijksoverheid-2026');
    expect(selectTariffSchedule('2027-01-01')?.id).toBe('nl-rijksoverheid-2027');
    expect(selectTariffSchedule('2027-08-20')?.id).toBe('nl-rijksoverheid-2027');
    expect(selectTariffSchedule('2027-12-31')?.id).toBe('nl-rijksoverheid-2027');
    expect(selectTariffSchedule('2028-01-01')).toBeNull();
  });

  it('matches the official Rijksoverheid 2026 worked example (7 km, 15 min, car = € 34,30)', () => {
    const schedule = selectTariffSchedule('2026-06-01');
    if (!schedule) throw new Error('missing 2026 schedule');
    const res = calculateFare({
      distanceMeters: 7_000,
      durationSeconds: 15 * 60,
      category: 'car',
      schedule,
    });
    expect(res.startCents).toBe(431);
    expect(res.distanceCents).toBe(2219);
    expect(res.timeCents).toBe(780);
    expect(res.totalCents).toBe(3430);
    expect(formatEuroCents(res.totalCents)).toBe('€ 34,30');
  });

  it('calculates 2026 van (5–8 passengers) tariffs accurately', () => {
    const schedule = selectTariffSchedule('2026-10-10');
    if (!schedule) throw new Error('missing 2026 schedule');
    const res = calculateFare({
      distanceMeters: 12_500, // 12.5 km * 4.00 = 50.00
      durationSeconds: 20 * 60, // 20 min * 0.59 = 11.80
      category: 'van',
      schedule,
    });
    // 8.77 + 50.00 + 11.80 = 70.57
    expect(res.startCents).toBe(877);
    expect(res.distanceCents).toBe(5000);
    expect(res.timeCents).toBe(1180);
    expect(res.totalCents).toBe(7057);
  });

  it('calculates 2027 car and van tariffs accurately', () => {
    const schedule = selectTariffSchedule('2027-03-15');
    if (!schedule) throw new Error('missing 2027 schedule');
    const car = calculateFare({
      distanceMeters: 10_000, // 10 * 3.31 = 33.10
      durationSeconds: 10 * 60, // 10 * 0.55 = 5.50
      category: 'car',
      schedule,
    });
    expect(car.totalCents).toBe(450 + 3310 + 550);

    const van = calculateFare({
      distanceMeters: 10_000, // 10 * 4.17 = 41.70
      durationSeconds: 10 * 60, // 10 * 0.62 = 6.20
      category: 'van',
      schedule,
    });
    expect(van.totalCents).toBe(916 + 4170 + 620);
  });

  it('applies one single start fare regardless of total distance/stops and avoids floating-point drift', () => {
    const schedule = OFFICIAL_TARIFF_SCHEDULES[0];
    // 1.555 km * 317 cents/km = 492.935 -> rounds half-up to 493 cents
    const res = calculateFare({
      distanceMeters: 1555,
      durationSeconds: 90, // 1.5 min * 52 = 78 cents
      category: 'car',
      schedule,
    });
    expect(res.startCents).toBe(431);
    expect(res.distanceCents).toBe(493);
    expect(res.timeCents).toBe(78);
    expect(res.totalCents).toBe(1002);
    expect(res.billedDurationSeconds).toBe(90);
    expect(res.billedDistanceMeters).toBe(1555);
  });

  it('supports custom operator rates without mutating official reference schedules', () => {
    const schedule = selectTariffSchedule('2026-04-01');
    if (!schedule) throw new Error('missing 2026 schedule');
    const res = calculateFare({
      distanceMeters: 10_000,
      durationSeconds: 600,
      category: 'car',
      schedule,
      customRates: {
        car: { startCents: 350, perKmCents: 250, perMinuteCents: 40 },
      },
    });
    expect(res.isCustom).toBe(true);
    expect(res.totalCents).toBe(350 + 2500 + 400);
    expect(schedule.rates.car.startCents).toBe(431);
  });

  it('parses and formats Dutch euro amounts safely', () => {
    expect(parseEuroInputToCents('48,50')).toBe(4850);
    expect(parseEuroInputToCents('€ 1.250,05')).toBe(125005);
    expect(parseEuroInputToCents('35')).toBe(3500);
    expect(parseEuroInputToCents('48.5')).toBe(4850);
    expect(parseEuroInputToCents('-10')).toBeNull();
    expect(parseEuroInputToCents('abc')).toBeNull();
    expect(centsToEuroInput(4850)).toBe('48,50');
  });

  it('allows a taxibus with fewer than five passengers and rejects six people in a car', () => {
    expect(passengerVehicleIssue('van', 3)).toBeNull();
    expect(passengerVehicleIssue('van', 5)).toBeNull();
    expect(passengerVehicleIssue('car', 4)).toBeNull();
    expect(passengerVehicleIssue('car', 6)).toMatch(/personenauto/);
    expect(passengerVehicleIssue('van', 9)).toMatch(/taxibus/);
  });
});
