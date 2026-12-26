import { expect, it, vi, afterEach } from 'vitest';
import { readRates, readTheme, parseRate } from './preferences';
import { validPhone } from './calendar';
import { PdokGeocodingProvider } from './providers/geocoding';

afterEach(() => vi.unstubAllGlobals());

it('accepts optional international phones and rejects injection', () => {
  for (const phone of ['', '06 12345678', '+31 6 12345678', '+32 470 12 34 56', '+49 (151)-12345678', '0031 6 12345678'])
    expect(validPhone(phone)).toBe(true);
  for (const phone of ['abc', '+++', '12345678\n1234']) expect(validPhone(phone)).toBe(false);
});

it('validates cents and untrusted preferences', () => {
  expect(parseRate('0')).toBe(0);
  expect(parseRate('3,17')).toBe(317);
  for (const input of ['-1', 'Infinity', 'NaN', '', '1.2,3', '99999999999999'])
    expect(parseRate(input)).toBeNull();
  for (const raw of ['bad', '{"version":1,"rates":{"car":{}}}', '{"version":2}', null]) {
    vi.stubGlobal('localStorage', { getItem: () => raw });
    expect(readRates()).toBeNull();
    expect(readTheme()).toBe('dark');
  }
  vi.stubGlobal('localStorage', { getItem: () => { throw Error(); } });
  expect(readTheme()).toBe('dark');
  expect(readRates()).toBeNull();
});

it('only accepts nearby reverse matches', async () => {
  const provider = new PdokGeocodingProvider();
  const doc = { type: 'adres', id: 'test', weergavenaam: 'Teststraat', centroide_ll: 'POINT(5 52)' };
  vi.stubGlobal('fetch', async () => Response.json({ response: { docs: [doc] } }));
  expect((await provider.reverse(52, 5))?.label).toBe('Teststraat');
  expect(await provider.reverse(51, 5)).toBeNull();
  doc.centroide_ll = 'invalid';
  expect(await provider.reverse(52, 5)).toBeNull();
});
