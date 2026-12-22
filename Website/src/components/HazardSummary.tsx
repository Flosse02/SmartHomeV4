'use client';
// Left side of the top bar: today's fire danger on one line, and a second line only when
// a ban or a nearby weather warning is in force. Tap for the details (tomorrow, bans, warnings).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { banLabel, ratingColors, useFireDanger } from '@/hooks/useFireDanger';
import { useWeatherWarnings } from '@/hooks/useWeatherWarnings';
import type { FireRating } from '@/lib/fireDanger/types';
import { shortName, WarningsList } from './WeatherWarnings';

function Swatch({ rating }: { rating: FireRating | null }) {
  return <span className="hazard-swatch" style={{ background: ratingColors(rating).bg }} aria-hidden="true" />;
}

export function HazardSummary() {
  const { data: fire, error } = useFireDanger();
  const { data: weather } = useWeatherWarnings();
  const [open, setOpen] = useState(false);

  const near = weather?.warnings.filter(w => w.near) ?? [];
  const fireOn = !!fire?.configured;
  const fireDown = fireOn && !fire.today.rating && !!(error || fire.error);
  // A Catastrophic "ban" only repeats the rating.
  const bans = fireOn ? fire.bans.filter(b => b.kind !== 'catastrophic') : [];
  const upcoming = fireOn ? fire.upcomingBans : [];
  const ban = bans[0] ? banLabel(bans[0].kind) : upcoming[0] ? `${banLabel(upcoming[0].kind)} tomorrow` : '';
  const warning = !near.length ? '' : near.length === 1 && !ban ? shortName(near[0].title) : `${near.length} warning${near.length === 1 ? '' : 's'}`;
  const notice = [ban, warning].filter(Boolean).join(' · ');
  const urgent = !!ban || near.some(w => w.alert);

  if (!fireOn && !near.length) return null;
  return (
    <>
      <button type="button" className="hazard" onClick={() => setOpen(true)} aria-haspopup="dialog">
        {fireOn && (
          <span className="hazard-main">
            {!fireDown && <Swatch rating={fire.today.rating} />}
            {fireDown ? 'Fire danger unavailable' : fire.today.rating ? `${fire.today.rating} fire danger` : 'No fire danger rating'}
          </span>
        )}
        {notice && <span className={`hazard-notice ${urgent ? 'hazard-notice--urgent' : ''}`}>{notice}</span>}
      </button>
      {/* In <body>: the top bar's backdrop-filter would otherwise trap position: fixed inside it. */}
      {open && createPortal(
        <div className="pair-modal-backdrop" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Fire danger and weather warnings">
          <div className="pair-modal warnings-modal" onClick={e => e.stopPropagation()}>
            <button type="button" className="pair-modal-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            {fireOn && (
              <div className="warnings">
                <div className="warnings-head">
                  <span className="warnings-title">Fire danger</span>
                  <span className="warnings-src">{fire.district || fire.council}</span>
                </div>
                {([['Today', fire.today.rating, bans], ['Tomorrow', fire.tomorrow.rating, upcoming]] as const).map(([day, rating, list]) => (
                  <div key={day} className="hazard-day">
                    <span className="hazard-day-name">{day}</span>
                    <span className="hazard-day-rating"><Swatch rating={rating} />{rating ?? 'No rating'}</span>
                    <span className={list.length ? 'hazard-day-ban' : 'warnings-muted'}>
                      {list.length ? list.map(b => banLabel(b.kind)).join(', ') : 'No bans'}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <WarningsList />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
