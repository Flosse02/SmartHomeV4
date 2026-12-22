'use client';
// Settings → Connections (set up every service from the dashboard), Phone app, and Updates.
// Keys go to the server (/api/setup → data/config.json) and never come back to the browser:
// a saved key shows as "Saved", and leaving the box empty keeps it.
import { useCallback, useEffect, useState } from 'react';
import { reloadConfig } from '@/hooks/useConfig';
import { PairQrModal } from './PairQr';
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
      <button type="button" className="conn-row" onClick={() => (open ? setOpen(false) : start())} aria-expanded={open}>
        <span className="conn-row-text">
          <span className="settings-label">{s.name}</span>
          <span className="settings-hint">{s.what}</span>
        </span>
        <span className={`conn-status ${configured ? 'conn-status--ok' : ''}`}>
          {configured ? (status?.source === 'env' ? 'Set in .env.local' : 'Connected') : 'Not set up'}
        </span>
        <span className={`conn-chevron ${open ? 'conn-chevron--open' : ''}`} aria-hidden="true">›</span>
      </button>
      {open && (
        <div className="conn-form">
          {configured && s.id !== 'google' && (
            <a className="styled-button conn-open" href={status!.url} target={s.id} rel="noopener noreferrer">Open {s.name}</a>
          )}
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
        All optional.
      </p>
      {SERVICES.map(s => <ServiceRow key={s.id} s={s} status={status?.services[s.id]} onSaved={saved} />)}

      <h2 className="settings-section-label" style={{ marginTop: 28 }} id="settings-phone">Phone app</h2>
      <PairRow addresses={status?.lan.addresses ?? []} port={status?.lan.port ?? 3000} />
      <AppDownloadRow />
    </div>
  );
}

/** "Show QR code": the phone's camera opens /pair, which hands the address to the app. */
function PairRow({ addresses, port }: { addresses: string[]; port: number }) {
  const [show, setShow] = useState(false);
  return (
    <div className="settings-row">
      <div className="settings-label-wrapper">
        <span className="settings-label">Connect the phone</span>
        <span className="settings-hint">Scan with the phone&rsquo;s camera</span>
      </div>
      <div className="settings-right conn-right">
        <button type="button" className="styled-button styled-button--primary" disabled={!addresses.length} onClick={() => setShow(true)}>Show QR code</button>
      </div>
      {show && <PairQrModal addresses={addresses} port={port} onClose={() => setShow(false)} />}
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
        <span className="settings-hint">Android</span>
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

// ── Backup and restore (lib/backup.ts) ───────────────────────────────────────

type AutoList = { auto: { name: string; createdAt: string; bytes: number }[]; folder: string };
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

export function BackupSection({ backupFolder }: { backupFolder: React.ReactNode }) {
  const [withKeys, setWithKeys] = useState(true);
  const [list, setList] = useState<AutoList | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => fetch('/api/backup?list=1', { cache: 'no-store' }).then(r => r.json()).then(setList).catch(() => {}), []);
  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 0);
    window.addEventListener('settings-changed', load);
    return () => { clearTimeout(t); window.removeEventListener('settings-changed', load); };
  }, [load]);

  const restore = async (body: object, what: string) => {
    if (!window.confirm(`Restore ${what}?\n\nThis replaces the settings, recipes, notes, to-dos and pets on this dashboard. What's here now is saved as a backup first.`)) return;
    setBusy(true);
    setMsg(null);
    const r = await post<{ restored: number }>('/api/backup', body);
    setBusy(false);
    if (r.error) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `Restored ${r.restored} files. Reloading…` });
    setTimeout(() => window.location.reload(), 1500);
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    let backup: unknown;
    try { backup = JSON.parse(await file.text()); } catch { return setMsg({ ok: false, text: 'That file isn’t a SmartHome backup' }); }
    await restore({ action: 'restore', backup }, `from ${file.name}`);
  };

  // Fetched rather than a plain link, so a refusal (keys from another device) shows here.
  const download = async () => {
    setMsg(null);
    const res = await fetch(`/api/backup?keys=${withKeys ? 1 : 0}`, { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) {
      const e = await res?.json().catch(() => null);
      return setMsg({ ok: false, text: e?.error ?? 'Download failed' });
    }
    const name = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'smarthome-backup.json';
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const backupNow = async () => {
    setBusy(true);
    const r = await post<AutoList>('/api/backup', { action: 'backupNow' });
    setBusy(false);
    if (r.error) setMsg({ ok: false, text: r.error });
    else { setMsg({ ok: true, text: 'Backed up' }); void load(); }
  };

  return (
    <>
      <div className="settings-row">
        <div className="settings-label-wrapper">
          <span className="settings-label">Download backup</span>
          <span className="settings-hint">Everything in one file</span>
          <label className="backup-keys"><input type="checkbox" checked={withKeys} onChange={e => setWithKeys(e.target.checked)} /> Include keys and sign-in</label>
        </div>
        <div className="settings-right conn-right">
          <button type="button" className="styled-button styled-button--primary" disabled={busy} onClick={() => { void download(); }}>Download</button>
        </div>
      </div>
      <div className="settings-row">
        <div className="settings-label-wrapper">
          <span className="settings-label">Restore from file</span>
          <span className="settings-hint">Replaces what&rsquo;s here now</span>
        </div>
        <div className="settings-right conn-right">
          <label className={`styled-button ${busy ? 'styled-button--disabled' : ''}`}>
            Choose file…
            <input type="file" accept=".json,application/json" hidden disabled={busy} onChange={e => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
      </div>
      <div className="settings-row">
        <div className="settings-label-wrapper">
          <span className="settings-label">Automatic backups</span>
          <span className="settings-hint">Daily, newest 7 kept</span>
        </div>
        <div className="settings-right conn-right">
          <button type="button" className="styled-button" disabled={busy} onClick={() => { void backupNow(); }}>Back up now</button>
        </div>
      </div>
      {backupFolder}
      {list?.auto.length ? (
        <ul className="backup-list">
          {list.auto.map(b => (
            <li key={b.name}>
              <span>{new Date(b.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {size(b.bytes)}</span>
              <button type="button" className="styled-button" disabled={busy} onClick={() => { void restore({ action: 'restoreAuto', name: b.name }, `the backup from ${new Date(b.createdAt).toLocaleDateString()}`); }}>Restore</button>
            </li>
          ))}
        </ul>
      ) : null}
      {msg && <p className={`conn-result ${msg.ok ? 'conn-result--ok' : ''}`}>{msg.text}</p>}
    </>
  );
}
