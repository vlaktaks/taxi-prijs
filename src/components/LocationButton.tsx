import { useLayoutEffect, useRef, useState } from 'react';
import { geocodingProvider } from '../lib/providers';
import type { GeoAddress } from '../types';

export default function LocationButton({ onAddress }: { onAddress: (address: GeoAddress) => void }) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => () => request.current?.abort(), []);

  async function locate() {
    if (request.current) return;
    if (!navigator.onLine) return setError('Geen internetverbinding.');
    if (!navigator.geolocation) return setError('Locatie is hier niet beschikbaar. Vul het adres zelf in.');
    if (!window.confirm('Je coördinaten worden naar PDOK gestuurd om een adres in de buurt te vinden. Doorgaan?')) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    let timer: number | undefined;
    try {
      const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 0, enableHighAccuracy: true }));
      if (controller.signal.aborted) return;
      const { latitude, longitude, accuracy } = coords;
      if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0 || accuracy > 100 ||
          Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return setError('Locatie onvoldoende nauwkeurig.');
      timer = window.setTimeout(() => controller.abort(), 10000);
      const address = await geocodingProvider.reverse(latitude, longitude, controller.signal);
      if (!address) return setError('Geen adres in de buurt gevonden.');
      if (!controller.signal.aborted) onAddress(address);
    } catch (e) {
      const code = (e as GeolocationPositionError)?.code;
      setError(code === 1 ? 'Locatietoegang geweigerd. Controleer je toestemmingen.' :
        code === 3 || controller.signal.aborted ? 'Locatie ophalen duurde te lang.' :
        timer ? 'Adres ophalen bij PDOK mislukt.' : 'Locatie niet beschikbaar. Vul het adres zelf in.');
    } finally {
      window.clearTimeout(timer);
      request.current = null;
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="swap-btn locate" aria-label="Gebruik mijn huidige locatie"
      title="Gebruik mijn huidige locatie" disabled={busy} aria-busy={busy} onClick={locate}>
      {busy ? '…' : <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>
      </svg>}
    </button>
    {error && <span className="location-note" role="alert">{error}</span>}
  </>;
}
