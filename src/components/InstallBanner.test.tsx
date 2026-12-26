import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import InstallBanner from './InstallBanner';

afterEach(() => vi.unstubAllGlobals());

function render(browser: string, standalone = false) {
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('window', { isSecureContext: true });
  vi.stubGlobal('navigator', {
    userAgent: `iPhone AppleWebKit/605 ${browser} Mobile Safari/604`,
    maxTouchPoints: 5,
    standalone,
  });
  vi.stubGlobal('HTMLDialogElement', class { showModal() {} });
  return renderToStaticMarkup(<InstallBanner />);
}

it('offers manual installation in Safari without a prompt event', () => {
  expect(render('Version/26')).toContain('>Installeren</button>');
});

it.each(['CriOS/140', 'FxiOS/140', 'EdgiOS/140'])('explains manual installation in %s on iOS', browser => {
  expect(render(browser)).toContain('Zet op beginscherm');
});

it('hides all installation UI in standalone mode and Tauri', () => {
  expect(render('Version/26', true)).toBe('');
  vi.stubGlobal('isTauri', true);
  expect(render('Version/26')).toBe('');
});
