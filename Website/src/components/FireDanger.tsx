'use client';

import { banLabel, ratingColors, ratingLabel, useFireDanger } from '@/hooks/useFireDanger';
import { useState } from 'react';
import type { FireBan, FireDangerStatus, FireRating } from '@/lib/fireDanger/types';

function RatingPill({ rating, large }: { rating: FireRating | null; large?: boolean }) {
  const { bg, fg } = ratingColors(rating);
  return (
    <span
      className={`fire-danger-pill ${large ? 'fire-danger-pill--large' : ''}`}
      style={{ background: bg, color: fg }}
    >
      {ratingLabel(rating)}
    </span>
  );
}

function BanLines({ bans }: { bans: FireBan[] }) {
  return (
    <>
      {bans.map((b, i) => (
        <div key={`${b.kind}-${i}`} className="fire-danger-ban">
          {banLabel(b.kind)}
          {b.kind !== 'catastrophic' && b.detail && b.detail.toLowerCase() !== 'all day'
            ? <span className="fire-danger-ban-detail"> · {b.detail}</span>
            : null}
        </div>
      ))}
    </>
  );
}

/**
 * Fire danger rating + any bans in force today.
 * `topbar`: compact block for the left side of the SmartArea top bar.
 * `sleep`:  one row for the kiosk sleep overlay (hidden until an area is set).
 */
export function FireDanger({ variant = 'topbar' }: { variant?: 'topbar' | 'sleep' }) {
  const { data, error } = useFireDanger();

  if (variant === 'sleep') {
    if (!data?.configured || (data.error && !data.today.rating)) return null;
    const tomorrow = data.tomorrow.rating;
    return (
      <div className="sleep-fire">
        <div className="sleep-fire-row">
          <span className="sleep-bins-label">Fire danger</span>
          <RatingPill rating={data.today.rating} large />
          {tomorrow && (
            <span className="sleep-fire-tomorrow">
              Tomorrow <span style={{ color: ratingColors(tomorrow).bg }}>{tomorrow}</span>
              {data.upcomingBans.length > 0 && <span className="fire-danger-upcoming"> · Total Fire Ban</span>}
            </span>
          )}
        </div>
        <BanLines bans={data.bans} />
      </div>
    );
  }

  const unavailable = Boolean(error || (data?.error && !data.today.rating && data.bans.length === 0));
  let body: React.ReactNode;
  if (unavailable) {
    body = <div className="fire-danger-muted">Unavailable</div>;
  } else if (!data) {
    body = <div className="fire-danger-muted">Loading…</div>;
  } else if (!data.configured) {
    body = <div className="fire-danger-muted">Set area in Settings</div>;
  } else {
    body = data.bans.length > 0
      ? <BanLines bans={data.bans} />
      : <div className="fire-danger-muted">No bans</div>;
  }

  return (
    <div className="fire-danger" aria-label="Fire danger rating">
      <div className="fire-danger-row">
        <span className="fire-danger-label">Fire danger</span>
        {data?.configured && !unavailable && (
          <>
            <RatingPill rating={data.today.rating} />
            {data.tomorrow.rating && (
              <span className="fire-danger-tomorrow">
                | Tomorrow: {' '}
                <RatingPill rating={data.tomorrow.rating} />
                {data.upcomingBans.length > 0 && <span className="fire-danger-upcoming"> · TFB</span>}
              </span>
            )}
          </>
        )}
      </div>
      {body}
    </div>
  );
}

const ALERT_KEY = 'fire-alert-dismissed';

/** What's worth interrupting for: bans today or declared for tomorrow, and Catastrophic days. */
export function fireAlerts(data: FireDangerStatus | undefined): { id: string; text: string }[] {
  if (!data?.configured) return [];
  const out: { id: string; text: string }[] = [];
  for (const b of data.bans) {
    if (b.kind === 'catastrophic') continue; // covered by the rating line below
    out.push({ id: `${b.kind}-${b.date}`, text: `${banLabel(b.kind)} today${b.detail && b.detail.toLowerCase() !== 'all day' ? ` (${b.detail})` : ''}` });
  }
  for (const b of data.upcomingBans) out.push({ id: `${b.kind}-${b.date}`, text: `${banLabel(b.kind)} declared for tomorrow` });
  if (data.today.rating === 'Catastrophic') out.push({ id: `cat-${data.today.date}`, text: 'Catastrophic fire danger today' });
  if (data.tomorrow.rating === 'Catastrophic') out.push({ id: `cat-${data.tomorrow.date}`, text: 'Catastrophic fire danger tomorrow' });
  return out;
}

/**
 * Pops up over everything (sleep screen included) when a fire ban or Catastrophic day
 * is new. Dismissed per alert in this browser, so a newly declared ban shows again.
 */
export function FireAlert() {
  const { data } = useFireDanger();
  const alerts = fireAlerts(data);
  const key = alerts.map(a => a.id).sort().join('|');
  // Nothing shows before the first answer arrives, so reading localStorage here can't upset hydration.
  const [dismissed, setDismissed] = useState<string | null>(() => (typeof window === 'undefined' ? null : localStorage.getItem(ALERT_KEY) ?? ''));

  const seen = new Set((dismissed ?? '').split('|'));
  if (dismissed === null || !alerts.length || alerts.every(a => seen.has(a.id))) return null;

  const dismiss = () => {
    localStorage.setItem(ALERT_KEY, key);
    setDismissed(key);
  };
  const severe = alerts.some(a => a.id.startsWith('cat-'));
  return (
    <div className="fire-alert-backdrop" role="alertdialog" aria-label="Fire danger alert">
      <div className={`fire-alert ${severe ? 'fire-alert--severe' : ''}`}>
        <div className="fire-alert-title">Fire danger alert</div>
        {alerts.map(a => <div key={a.id} className="fire-alert-line">{a.text}</div>)}
        <div className="fire-alert-area">{data?.council || data?.district}</div>
        <button className="fire-alert-btn" onClick={dismiss}>OK</button>
      </div>
    </div>
  );
}
