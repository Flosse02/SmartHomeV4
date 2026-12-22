'use client';
// SetupGuide — the first-run checklist on the kiosk. It opens by itself on a fresh install
// (no location saved and the guide never finished) and from Settings → "Setup guide".
// Each step jumps to its part of Settings (`openSettings(section)`); while the guide is
// "minimised" a small pill stays on screen to come back to it. "Finish" saves
// `setupDone: true` in settings.json so it doesn't open by itself again.
import { useCallback, useEffect, useState } from 'react';
import { useGoogleAccount } from '@/hooks/useGoogleAccount';
import { PairQrModal } from '@/components/settings/PairQr';
import type { SetupStatus } from '@/lib/connections';

export type SettingsSection = 'connections' | 'location' | 'bins' | 'fire' | 'media' | 'phone' | 'accounts' | 'backup';

/** Switch to the Settings tab and scroll to a section (handled in page.tsx and Settings.tsx). */
export function openSettings(section: SettingsSection) {
  window.dispatchEvent(new CustomEvent('open-settings', { detail: section }));
}
export const openSetupGuide = () => window.dispatchEvent(new CustomEvent('open-setup-guide'));

type Settings = {
  location?: string; latitude?: number | null; bins?: unknown[]; musicLocation?: string; photoLocation?: string;
  fireDanger?: { district?: string; council?: string }; setupDone?: boolean;
};

type Step = { id: SettingsSection; title: string; detail: string; done: boolean; optional?: boolean; action: string };

export function SetupGuide() {
  const [mode, setMode] = useState<'closed' | 'open' | 'pill'>('closed');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [showQr, setShowQr] = useState(false);
  const { account } = useGoogleAccount();

  const load = useCallback(async () => {
    const [s, st] = await Promise.all([
      fetch('/api/settings', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
      fetch('/api/setup', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
    ]);
    setSettings(s);
    setSetup(st);
    return s as Settings | null;
  }, []);

  useEffect(() => {
    let first = true;
    const refresh = () => {
      void load().then(s => {
        // Opens by itself only on a fresh install.
        if (first && s && !s.setupDone && !s.location) setMode('open');
        first = false;
      });
    };
    const t = setTimeout(refresh, 0);
    const reopen = () => { void load(); setMode('open'); };
    window.addEventListener('settings-changed', refresh);
    window.addEventListener('config-changed', refresh);
    window.addEventListener('open-setup-guide', reopen);
    return () => {
      clearTimeout(t);
      window.removeEventListener('settings-changed', refresh);
      window.removeEventListener('config-changed', refresh);
      window.removeEventListener('open-setup-guide', reopen);
    };
  }, [load]);

  if (mode === 'closed' || !settings) return null;

  const services = setup?.services ? Object.values(setup.services) : [];
  const connected = services.filter(s => s.url && s.hasKey).length;
  const googleReady = !!setup?.services?.google?.url && !!setup?.services?.google?.hasKey;
  const steps: Step[] = [
    { id: 'location', title: 'Location and time', detail: settings.location ? settings.location : 'For the weather, warnings, clock and fire danger', done: !!settings.location && settings.latitude != null, action: 'Set location' },
    { id: 'connections', title: 'Connections', detail: connected ? `${connected} of ${services.length} connected` : 'Home Assistant, Jellyfin, Radarr, Sonarr, Google', done: connected > 0, optional: true, action: 'Connect services' },
    { id: 'accounts', title: 'Calendar', detail: account?.connected ? `Signed in as ${account.email ?? account.name}` : googleReady ? 'Sign in with Google' : 'Set up Google in Connections first', done: !!account?.connected, optional: true, action: googleReady ? 'Sign in' : 'Open' },
    { id: 'fire', title: 'Fire danger area', detail: settings.fireDanger?.district || 'Pick your district, or find it from your location', done: !!settings.fireDanger?.district, optional: true, action: 'Choose area' },
    { id: 'bins', title: 'Bin days', detail: settings.bins?.length ? `${settings.bins.length} bin${settings.bins.length === 1 ? '' : 's'}` : 'Reminders on the calendar and the phone', done: !!settings.bins?.length, optional: true, action: 'Add bins' },
    { id: 'media', title: 'Photos and music', detail: settings.photoLocation || settings.musicLocation ? 'Folders chosen' : 'Folders on this machine for the slideshow and music', done: !!(settings.photoLocation || settings.musicLocation), optional: true, action: 'Choose folders' },
  ];
  const doneCount = steps.filter(s => s.done).length;

  const go = (id: SettingsSection) => { setMode('pill'); openSettings(id); };
  const finish = async () => {
    setMode('closed');
    await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setupDone: true }) }).catch(() => {});
  };

  if (mode === 'pill') {
    return (
      <button type="button" className="setup-pill" onClick={() => setMode('open')}>
        <span aria-hidden="true">☑</span> Setup guide · {doneCount} of {steps.length}
      </button>
    );
  }

  return (
    <div className="setup-guide-backdrop" role="dialog" aria-modal="true" aria-labelledby="setup-guide-title">
      <div className="setup-guide">
        <h2 id="setup-guide-title" className="setup-guide-title">Welcome to SmartHome</h2>
        <p className="setup-guide-intro">A few things to set up. Everything can be changed later in Settings, and you can skip any of it.</p>
        <ol className="setup-steps">
          {steps.map(s => (
            <li key={s.id} className={`setup-step ${s.done ? 'setup-step--done' : ''}`}>
              <span className="setup-step-tick" aria-label={s.done ? 'Done' : 'Not done'}>{s.done ? '✓' : ''}</span>
              <span className="setup-step-text">
                <span className="setup-step-title">{s.title}{s.optional && !s.done ? <span className="setup-step-optional"> · optional</span> : null}</span>
                <span className="setup-step-detail">{s.detail}</span>
              </span>
              <button type="button" className="setup-step-btn" onClick={() => go(s.id)}>{s.done ? 'Change' : s.action}</button>
            </li>
          ))}
          <li className="setup-step setup-step--phone">
            <span className="setup-step-tick" aria-hidden="true" />
            <span className="setup-step-text">
              <span className="setup-step-title">Phone app <span className="setup-step-optional"> · optional</span></span>
              <span className="setup-step-detail">Scan a QR code with the phone&rsquo;s camera: it offers the app download, then connects it.</span>
            </span>
            <button type="button" className="setup-step-btn" disabled={!setup?.lan.addresses.length} onClick={() => setShowQr(true)}>Show QR code</button>
          </li>
        </ol>
        <div className="setup-guide-actions">
          <button type="button" className="setup-guide-later" onClick={() => setMode('closed')}>Later</button>
          <button type="button" className="setup-guide-finish" onClick={() => { void finish(); }}>{doneCount === steps.length ? 'Finish' : 'Finish setup'}</button>
        </div>
        {showQr && setup && <PairQrModal addresses={setup.lan.addresses} port={setup.lan.port} onClose={() => setShowQr(false)} />}
      </div>
    </div>
  );
}
