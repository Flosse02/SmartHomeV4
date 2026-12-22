'use client';
// Bureau of Meteorology warnings on the kiosk (data: hooks/useWeatherWarnings → lib/weatherWarnings.ts).
//  - WarningAlert: pops up over everything for a new severe warning near you (dismissed per warning).
//  - WarningsList: the Weather tab and the top bar's pop-up (HazardSummary).
//  - SleepWarnings: one line on the sleep screen.
import { useState } from 'react';
import { useWeatherWarnings } from '@/hooks/useWeatherWarnings';
import type { WeatherWarning } from '@/lib/weatherWarningTypes';

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '');

export function WarningsList({ only = 'all' }: { only?: 'all' | 'near' }) {
  const { data, error } = useWeatherWarnings();
  if (!data?.configured) return null;
  const list = data.warnings.filter(w => only === 'all' || w.near);
  const near = list.filter(w => w.near);
  const rest = list.filter(w => !w.near);
  return (
    <div className="warnings">
      <div className="warnings-head">
        <span className="warnings-title">Weather warnings · {data.state}</span>
        <span className="warnings-src">Bureau of Meteorology</span>
      </div>
      {error || data.error ? <div className="warnings-muted">Warnings unavailable right now</div>
        : !list.length ? <div className="warnings-muted">No warnings{only === 'near' ? ' near you' : ''}</div> : null}
      {[...near, ...rest].map((w, i) => (
        <div key={w.id}>
          {i === near.length && near.length > 0 && <div className="warnings-elsewhere">Elsewhere in {data.state}</div>}
          <WarningRow w={w} />
        </div>
      ))}
    </div>
  );
}

function WarningRow({ w }: { w: WeatherWarning }) {
  const body = (
    <>
      <span className="warning-text">
        <span className="warning-title">{w.title}</span>
        <span className="warning-meta">{w.near ? 'Near you · ' : ''}{time(w.issued)}</span>
      </span>
      {w.url && <span className="warning-open" aria-hidden="true">↗</span>}
    </>
  );
  const cls = `warning-row ${w.alert ? 'warning-row--alert' : w.near ? 'warning-row--near' : ''}`;
  return w.url
    ? <a className={cls} href={w.url} target="bom" rel="noopener noreferrer">{body}</a>
    : <div className={cls}>{body}</div>;
}

/** "Severe Thunderstorm Warning for people in …" → "Severe Thunderstorm Warning". */
export const shortName = (t: string) => t.replace(/^(initial|updated|renewed)\s+/i, '').replace(/\b(warning|watch)\b.*$/i, '$1');

const DISMISSED = 'weather-alert-dismissed';

export function WarningAlert() {
  const { data } = useWeatherWarnings();
  const alerts = data?.warnings.filter(w => w.alert) ?? [];
  const [dismissed, setDismissed] = useState<string[] | null>(() => {
    if (typeof window === 'undefined') return null;
    try { return JSON.parse(localStorage.getItem(DISMISSED) ?? '[]'); } catch { return []; }
  });
  const fresh = alerts.filter(a => !(dismissed ?? []).includes(a.id));
  if (dismissed === null || !fresh.length) return null;
  const dismiss = () => {
    const keep = [...alerts.map(a => a.id)]; // only ids still current, so the list can't grow forever
    localStorage.setItem(DISMISSED, JSON.stringify(keep));
    setDismissed(keep);
  };
  return (
    <div className="fire-alert-backdrop" role="alertdialog" aria-label="Weather warning">
      <div className="fire-alert weather-alert">
        <div className="fire-alert-title">Weather warning</div>
        {fresh.map(a => <div key={a.id} className="weather-alert-line">{a.title}</div>)}
        <div className="fire-alert-area">Bureau of Meteorology · details on the Weather tab</div>
        <button className="fire-alert-btn" onClick={dismiss}>OK</button>
      </div>
    </div>
  );
}

export function SleepWarnings() {
  const { data } = useWeatherWarnings();
  const near = data?.warnings.filter(w => w.near) ?? [];
  if (!near.length) return null;
  return (
    <div className="sleep-warnings">
      {near.slice(0, 2).map(w => <div key={w.id} className={w.alert ? 'sleep-warning sleep-warning--alert' : 'sleep-warning'}>{w.title}</div>)}
    </div>
  );
}
