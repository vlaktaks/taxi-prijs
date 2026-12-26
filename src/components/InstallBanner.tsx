import { useEffect, useState } from 'react';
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
  const { isStandalonePwa, isIosWebKit, isTauriDesktop } = detectPullEnvironment();
  const eligible = !hidden && !isStandalonePwa && !isTauriDesktop && window.isSecureContext;
  useEffect(() => {
    if (!eligible) return;
    const capture = (event: Event) => {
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
  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'dismissed') dismiss();
    } catch { setHidden(true); }
  }
  if (!eligible || (!prompt && !(isIosWebKit && /Safari/.test(navigator.userAgent)))) return null;
  return <aside className="install-banner">
    <div><strong>Installeer Taxi Prijs</strong><br/>
      {prompt ? 'Gebruik Taxi Prijs rechtstreeks vanaf je beginscherm.' : 'Kies in het deelmenu ‘Zet op beginscherm’.'}
    </div>
    {prompt && <button className="btn-primary btn-compact" onClick={install}>Installeren</button>}
    <button className="icon-button" aria-label="Installatiemelding sluiten" onClick={dismiss}>×</button>
  </aside>;
}
