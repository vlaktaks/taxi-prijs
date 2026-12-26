import { useEffect, useRef, useState } from 'react';
import { detectPullEnvironment } from '../lib/pullToRefresh';
import { installKey } from '../lib/preferences';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function suppressed() {
  try {
    const remaining = Number(localStorage.getItem(installKey)) - Date.now();
    return remaining > 0 && remaining <= 30 * 86400000;
  } catch { return false; }
}

export default function InstallBanner() {
  const [prompt, setPrompt] = useState<InstallEvent>();
  const [hidden, setHidden] = useState(suppressed);
  const dialog = useRef<HTMLDialogElement>(null);
  const { isStandalonePwa, isIosWebKit, isTauriDesktop, hasTouch } = detectPullEnvironment();
  const eligible = !hidden && !isStandalonePwa && !isTauriDesktop && window.isSecureContext;
  useEffect(() => {
    if (!eligible) return;
    const capture = (event: Event) => {
      if (!('prompt' in event) || typeof event.prompt !== 'function') return;
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const installed = () => { setHidden(true); setPrompt(undefined); };
    const mode = matchMedia('(display-mode: standalone)');
    mode.addEventListener('change', installed);
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', installed);
    return () => {
      mode.removeEventListener('change', installed);
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', installed);
    };
  }, [eligible]);

  function dismiss() {
    setHidden(true);
    setPrompt(undefined);
    try { localStorage.setItem(installKey, String(Date.now() + 30 * 86400000)); } catch { /* Session only. */ }
  }
  async function install(button: HTMLButtonElement) {
    if (!prompt) {
      button.focus({ preventScroll: true });
      dialog.current?.showModal();
      return;
    }
    // Consume the one-shot event before waiting for the browser's response.
    setHidden(true);
    setPrompt(undefined);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'dismissed') dismiss();
    } catch { /* An expired prompt cannot be reused. */ }
  }
  if (!eligible) return null;
  const manualInstall = isIosWebKit && hasTouch &&
    typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';
  if (!prompt && !manualInstall) return null;
  return <aside className="install-banner">
    <div><strong>Installeer Taxi Prijs</strong><br/>
      Gebruik Taxi Prijs rechtstreeks vanaf je beginscherm.
    </div>
    <button className="btn-primary btn-compact" aria-haspopup={prompt ? undefined : 'dialog'}
      onClick={event => install(event.currentTarget)}>Installeren</button>
    <button className="icon-button" aria-label="Installatiemelding sluiten" onClick={dismiss}>×</button>
    {!prompt && <dialog ref={dialog} aria-labelledby="install-title">
      <h2 id="install-title">Installeer Taxi Prijs</h2>
      <p>Voeg Taxi Prijs toe aan je beginscherm en gebruik de applicatie als zelfstandige app.</p>
      <ol className="install-steps">
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 9H4v13h16V9h-4M12 15V2m-4 4 4-4 4 4"/></svg>
          Tik op het deelsymbool of kies ‘Deel’ via het menu (…).</li>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 12h10M12 7v10"/></svg>
          Kies ‘Zet op beginscherm’. Ontbreekt die optie? Open de website in Safari en tik op ‘Deel’.</li>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 12 5 5L20 6"/></svg>
          Schakel ‘Open als webapp’ in als je die optie ziet. Tik op ‘Voeg toe’.</li>
      </ol>
      <form method="dialog"><button className="btn-primary">Begrepen</button></form>
    </dialog>}
  </aside>;
}
