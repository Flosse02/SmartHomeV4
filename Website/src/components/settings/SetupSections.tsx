'use client';
// Settings → Connections (set up every service from the dashboard), Phone app, and Updates.
// Keys go to the server (/api/setup → data/config.json) and never come back to the browser:
// a saved key shows as "Saved", and leaving the box empty keeps it.
import { useCallback, useEffect, useState } from 'react';
import { reloadConfig } from '@/hooks/useConfig';
import { SERVICES, type ServiceDef, type ServiceId, type SetupStatus, type TestResult } from '@/lib/connections';
import type { UpdateJob, UpdateStatus } from '@/lib/update';

type Update = UpdateStatus & { job: UpdateJob | null };

const post = async <T,>(url: string, body: unknown): Promise<T & { error?: string }> => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.json().catch(() => ({ error: `Failed (${res.status})` }));
};

function ServiceRow({ s, status, onSaved }: { s: ServiceDef; status: SetupStatus['services'][ServiceId] | undefined; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const configured = !!status?.url && !!status?.hasKey;

  const start = () => {
    setUrl(status?.url ?? '');
    setKey('');
    setResult(null);
    setOpen(true);
  };
  const test = async () => {
    setBusy(true);
    const r = await post<TestResult>('/api/setup', { action: 'test', service: s.id, url, key });
    setResult(r.error ? { ok: false, message: r.error } : r);
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    const r = await post<{ ok: boolean }>('/api/setup', { action: 'save', service: s.id, url, key });
    setBusy(false);
    if (r.error) return setResult({ ok: false, message: r.error });
    setOpen(false);
    onSaved();
  };
  const remove = async () => {
    if (!window.confirm(`Remove the ${s.name} settings saved on the dashboard?`)) return;
    await post('/api/setup', { action: 'save', service: s.id, url: '', key: '', clear: true });
    setOpen(false);
    onSaved();
  };
  const help = s.help(url || status?.url || '');

  return (
    <div className="conn">
      <div className="settings-row conn-head">
        <div className="settings-label-wrapper">
          <span className="settings-label">{s.name}</span>
          <span className="settings-hint">{s.what}</span>
        </div>
        <div className="settings-right conn-right">
          <span className={`conn-status ${configured ? 'conn-status--ok' : ''}`}>
            {configured ? (status?.source === 'env' ? 'Set in .env.local' : 'Connected') : 'Not set up'}
          </span>
          <button className="styled-button" onClick={() => (open ? setOpen(false) : start())}>{open ? 'Close' : configured ? 'Change' : 'Set up'}</button>
        </div>
      </div>
      {open && (
        <div className="conn-form">
          <p className="conn-help">
            {help.text}{' '}
            {help.link && <a href={help.link} target="_blank" rel="noopener noreferrer">{help.linkLabel} ↗</a>}
          </p>
          <label className="conn-field">
            <span>{s.id === 'google' ? 'Client ID' : 'Address'}</span>
            <input className="conn-input" value={url} onChange={e => setUrl(e.target.value)} placeholder={s.id === 'google' ? '1234-abc.apps.googleusercontent.com' : s.urlPlaceholder} autoComplete="off" spellCheck={false} />
          </label>
          <label className="conn-field">
            <span>{s.keyLabel}</span>
            <input className="conn-input" type="password" value={key} onChange={e => setKey(e.target.value)} placeholder={status?.hasKey ? 'Saved (leave empty to keep it)' : 'Paste it here'} autoComplete="off" />
          </label>
          {result && <div className={`conn-result ${result.ok ? 'conn-result--ok' : ''}`}>{result.ok ? '✓ ' : '✕ '}{result.message}</div>}
          <div className="conn-actions">
            {status?.source === 'dashboard' && <button className="settings-button-delete" onClick={remove}>Remove</button>}
            <div style={{ flex: 1 }} />
            <button className="styled-button" onClick={test} disabled={busy}>Test</button>
            <button className="styled-button styled-button--primary" onClick={save} disabled={busy || !url.trim()}>Save</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ConnectionsSection() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const load = useCallback(() => fetch('/api/setup', { cache: 'no-store' }).then(r => r.json()).then(setStatus).catch(() => {}), []);
  useEffect(() => { fetch('/api/setup', { cache: 'no-store' }).then(r => r.json()).then(setStatus).catch(() => {}); }, []);
  const saved = () => { void load(); reloadConfig(); };
  const done = status ? SERVICES.filter(s => status.services[s.id]?.url && status.services[s.id]?.hasKey).length : 0;

  return (
    <div className="settings-section">
      <h2 className="settings-section-label">Connections</h2>
      <p className="conn-intro">
        {status ? `${done} of ${SERVICES.length} set up. ` : ''}
        Everything is optional: tabs for a service that isn’t set up just say so. Keys stay on this machine and are never sent to the screen or the phone.
      </p>
      {SERVICES.map(s => <ServiceRow key={s.id} s={s} status={status?.services[s.id]} onSaved={saved} />)}

      <h2 className="settings-section-label" style={{ marginTop: 28 }}>Phone app</h2>
      <div className="settings-row">
        <div className="settings-label-wrapper">
          <span className="settings-label">Connect the phone</span>
          <span className="settings-hint">In the SmartHome app: Settings → Server, enter this</span>
        </div>
        <div className="settings-right conn-right">
          <span className="conn-address">
            {status?.lan.addresses.length ? status.lan.addresses.map(a => `${a}:${status.lan.port}`).join('  or  ') : '…'}
          </span>
        </div>
      </div>
      <AppDownloadRow />
    </div>
  );
}

function AppDownloadRow() {
  const [app, setApp] = useState<UpdateStatus['app'] | undefined>(undefined);
  useEffect(() => { fetch('/api/update').then(r => r.json()).then((u: Update) => setApp(u.app)).catch(() => setApp(null)); }, []);
  return (
    <div className="settings-row">
      <div className="settings-label-wrapper">
        <span className="settings-label">Get the app</span>
        <span className="settings-hint">Android. Open this page on the phone, or scan from the release page</span>
      </div>
      <div className="settings-right conn-right">
        {app === undefined ? <span className="conn-status">Checking…</span>
          : app ? <a className="styled-button styled-button--primary" href={app.page} target="_blank" rel="noopener noreferrer">SmartHome {app.version} ↗</a>
          : <span className="conn-status">No release found</span>}
      </div>
    </div>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return '';
  const days = Math.round((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

export function UpdateSection() {
  const [u, setU] = useState<Update | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setChecking(true);
    setError(null);
    const r = await post<Update>('/api/update', { action: 'check' }).catch(() => ({ error: 'Dashboard unreachable' }) as Update & { error: string });
    if (r.error) setError(r.error); else setU(r);
    setChecking(false);
  };
  const install = async () => {
    if (!window.confirm(`Install ${u?.behind} update${u?.behind === 1 ? '' : 's'}? The dashboard restarts when it’s done (a few minutes on a Pi).`)) return;
    const r = await post<Update>('/api/update', { action: 'install' });
    if (r.error) setError(r.error); else setU(r);
  };

  // While installing: follow the job; after a restart, reload the page once the server is back.
  const running = !!u?.job?.running || !!u?.job?.restarting;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        const next: Update = await fetch('/api/update', { cache: 'no-store' }).then(r => r.json());
        if (u?.job?.restarting && !next.job) window.location.reload(); // a new process: restarted
        else setU(next);
      } catch { /* restarting */ }
    }, 2000);
    return () => clearInterval(t);
  }, [running, u?.job?.restarting]);

  return (
    <div className="settings-section">
      <h2 className="settings-section-label">Updates</h2>
      <div className="settings-row">
        <div className="settings-label-wrapper">
          <span className="settings-label">Dashboard</span>
          <span className="settings-hint">
            {u?.current ? `Version ${u.current.version} · ${u.current.sha.slice(0, 7)} · ${ago(u.current.date)}` : 'Checks GitHub for a newer version'}
          </span>
        </div>
        <div className="settings-right conn-right">
          {u && !u.error && (
            <span className={`conn-status ${u.behind ? '' : 'conn-status--ok'}`}>
              {u.behind ? `${u.behind} update${u.behind === 1 ? '' : 's'} available` : 'Up to date'}
            </span>
          )}
          <button className="styled-button" onClick={check} disabled={checking || running}>{checking ? 'Checking…' : 'Check for updates'}</button>
          {!!u?.behind && !running && <button className="styled-button styled-button--primary" onClick={install} disabled={!!u.localChanges || !u.git}>Install</button>}
        </div>
      </div>
      {(error || u?.error) && <div className="conn-result">✕ {error ?? u?.error}</div>}
      {!!u?.localChanges && !!u.behind && (
        <div className="conn-result">This copy has {u.localChanges} edited file{u.localChanges === 1 ? '' : 's'}, so it won’t update itself. Commit or undo them first.</div>
      )}
      {!!u?.changes.length && (
        <ul className="update-changes">
          {u.changes.map(c => <li key={c.sha}><code>{c.sha}</code> {c.message}</li>)}
        </ul>
      )}
      {u?.job && (
        <pre className="update-log">{[...u.job.log, u.job.error ? `Failed: ${u.job.error}` : ''].filter(Boolean).join('\n')}</pre>
      )}
      {u && !u.canRestart && !!u.behind && (
        <div className="settings-hint">Started without runProd.sh or the install.sh service, so after installing you’ll need to restart it yourself.</div>
      )}
    </div>
  );
}
