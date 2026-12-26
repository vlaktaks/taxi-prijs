import { invoke, isTauri } from '@tauri-apps/api/core';

const EXACT_ALLOWED_URLS = new Set([
  'https://github.com/vlaktaks/taxi-prijs',
  'https://github.com/vlaktaks/taxi-prijs/issues',
  'https://www.openstreetmap.org/copyright',
  'https://www.openstreetmap.org/fixthemap',
  'https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/taxi/wat-zijn-de-kosten-voor-een-taxi',
]);

export function isAllowedExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (EXACT_ALLOWED_URLS.has(url)) return true;
    return (
      parsed.origin === 'https://calendar.google.com' &&
      parsed.pathname === '/calendar/render' &&
      parsed.searchParams.get('action') === 'TEMPLATE'
    );
  } catch {
    return false;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isAllowedExternalUrl(url)) {
    throw new Error('Externe koppeling geblokkeerd door beveiligingsbeleid.');
  }
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function saveIcsExport(icsContent: string): Promise<string | null> {
  if (isTauri()) {
    const savedPath = await invoke<string>('save_ics_export', { ics: icsContent });
    return savedPath;
  }
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'taxirit-afspraak.ics';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}
