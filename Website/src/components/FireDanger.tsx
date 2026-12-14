'use client';

import { banLabel, ratingColors, ratingLabel, useFireDanger } from '@/hooks/useFireDanger';
import type { FireBan, FireRating } from '@/lib/fireDanger/types';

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
                Tmrw{' '}
                <span className="fire-danger-dot" style={{ background: ratingColors(data.tomorrow.rating).bg }} />
                {data.tomorrow.rating}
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
