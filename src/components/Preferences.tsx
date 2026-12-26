import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { centsToEuroInput, OFFICIAL_SOURCE_URL } from '../lib/tariffs';
import { fields, parseRate, ratesKey, vehicles, type Rates } from '../lib/preferences';
import { openExternalUrl } from '../lib/external';

const issues = 'https://github.com/vlaktaks/taxi-prijs/issues';
const labels = ['Starttarief (€)', 'Kilometertarief (€/km)', 'Minuuttarief (€/min)'];

function storageAvailable() {
  try { localStorage.getItem(ratesKey); return true; } catch { return false; }
}

export default function Preferences({ info, rates, official, save, close }: {
  info: boolean; rates: Rates | null; official?: Rates;
  save: (value: Rates | null) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [custom, setCustom] = useState(Boolean(rates));
  const [error, setError] = useState('');
  const available = storageAvailable();
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function commit(next: Rates | null) {
    try {
      if (next) localStorage.setItem(ratesKey, JSON.stringify({ version: 1, mode: 'custom', rates: next }));
      else localStorage.removeItem(ratesKey);
    } catch { return setError('Lokale opslag niet beschikbaar. Instellingen zijn niet gewijzigd.'); }
    save(next);
    close();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!custom) return commit(null);
    const form = new FormData(event.currentTarget);
    const next = { car: {}, van: {} } as Rates;
    for (const vehicle of vehicles) {
      for (const field of fields) {
        const cents = parseRate(String(form.get(vehicle + field)));
        if (cents === null) return setError('Vul alle tarieven in van € 0 tot € 100.000 met maximaal twee decimalen.');
        next[vehicle][field] = cents;
      }
    }
    commit(next);
  }

  const link = (url: string, text: string) => <a href={url} onClick={event => {
    event.preventDefault();
    void openExternalUrl(url).catch(() => setError('Link openen mislukt.'));
  }}>{text}</a>;

  return <dialog ref={dialog} aria-labelledby="panel-title" onCancel={close}>
    <div className="block-heading-row">
      <h2 id="panel-title">{info ? 'Over Taxi Prijs' : 'Instellingen'}</h2>
      <button className="icon-button" aria-label="Sluiten" onClick={close}>×</button>
    </div>
    {info ? <>
      <h3>Door de overheid vastgestelde maximumtarieven</h3>
      <p>Taxi Prijs berekent standaard een indicatieve ritprijs op basis van de door de Nederlandse overheid vastgestelde maximumtarieven. De uiteindelijke ritprijs kan afwijken.</p>
      {link(OFFICIAL_SOURCE_URL, 'Bekijk de officiële maximumtarieven')}
      {available && <>
        <h3>Eigen tarieven</h3>
        <p>Via de instellingen kun je je eigen start-, kilometer- en minuuttarieven gebruiken. Deze voorkeuren worden uitsluitend lokaal op je apparaat opgeslagen. Eigen tarieven zijn geen door de overheid vastgestelde maximumtarieven.</p>
        <p>Bij het wissen van app- of browsergegevens, herinstallatie of bepaalde updates kunnen je opgeslagen voorkeuren verloren gaan.</p>
      </>}
      <h3>Probleem melden of suggestie doen</h3>
      <p>Heb je een fout ontdekt of een idee voor een verbetering? Maak dan een issue aan op GitHub. Beschrijf het probleem zo duidelijk mogelijk en voeg indien nodig een screenshot toe.</p>
      <p>Deel hierbij geen persoonsgegevens van klanten.</p>
      {link(issues, 'GitHub Issues')}
    </> : <form onSubmit={submit}>
      <h3>Tariefinstellingen</h3>
      <label><input type="radio" name="mode" checked={!custom} onChange={() => setCustom(false)}/> Door de overheid vastgestelde maximumtarieven</label>
      <label><input type="radio" name="mode" checked={custom} disabled={!available} onChange={() => setCustom(true)}/> Eigen tarieven gebruiken</label>
      {!available && <p>Lokale opslag niet beschikbaar.</p>}
      {vehicles.map(vehicle => <fieldset key={vehicle} disabled={!custom}>
        <legend>{vehicle === 'car' ? 'Personenauto — 1–4 personen' : 'Taxibus — 5–8 personen'}</legend>
        {fields.map((field, i) => {
          const amount = (rates ?? official)?.[vehicle][field];
          return <label className="field-label" key={field}>{labels[i]}
            <input className="text-input" name={vehicle + field} inputMode="decimal" autoComplete="off"
              defaultValue={amount === undefined ? '' : centsToEuroInput(amount)}/>
          </label>;
        })}
      </fieldset>)}
      <button className="btn-primary">Instellingen opslaan</button>
      <button type="button" className="btn-secondary" onClick={() => commit(null)}>Herstel standaardtarieven</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
