'use client';
// Kitchen timers that show whatever tab is open (shared with the phone, hooks/useTimers):
//  - <TimerBar>:   small chips for running/paused timers, bottom-left, above the sleep screen.
//  - <TimerAlarm>: full-screen alarm with a beep when one goes off; Dismiss stops it everywhere.
//  - <StepTimers>: "Start 20 min timer" buttons for durations found in a recipe step.
import { useEffect, useMemo } from 'react';
import { useTimers } from '@/hooks/useTimers';
import { useBeeping } from '@/lib/beep';
import { AlarmIcon, CloseIcon } from '@/lib/icons';
import { durationsIn, formatDuration, formatLeft, isRinging, timeLeft } from '@/lib/timers';

export function TimerBar() {
  const { timers, now, pause, resume, cancel } = useTimers();
  const shown = timers.filter(t => !isRinging(t, now));
  if (!shown.length) return null;
  return (
    <div className="timer-bar" aria-label="Kitchen timers">
      {shown.map(t => {
        const paused = t.endsAt == null;
        return (
          <div key={t.id} className={`timer-chip ${paused ? 'timer-chip--paused' : ''}`}>
            <button className="timer-chip-main" onClick={() => (paused ? resume(t.id) : pause(t.id))} title={paused ? 'Resume' : 'Pause'}>
              <span className="timer-chip-time">{formatLeft(timeLeft(t, now))}</span>
              <span className="timer-chip-label">{paused ? `${t.label} · paused` : t.label}</span>
            </button>
            <button className="timer-chip-close" onClick={() => cancel(t.id)} aria-label={`Cancel ${t.label}`}><CloseIcon /></button>
          </div>
        );
      })}
    </div>
  );
}

export function TimerAlarm() {
  const { timers, now, add, cancel } = useTimers();
  const ringing = useMemo(() => timers.filter(t => isRinging(t, now)), [timers, now]);
  const { startBeeping, stopBeeping } = useBeeping();
  const any = ringing.length > 0;

  useEffect(() => {
    if (!any) return;
    void startBeeping();
    return () => stopBeeping();
  }, [any, startBeeping, stopBeeping]);

  if (!any) return null;
  return (
    <div className="alarm-background timer-alarm" role="alertdialog" aria-label="Timer finished">
      <div className="alarm-wrapper">
        <div><AlarmIcon size={72} /></div>
        {ringing.map(t => (
          <div key={t.id} className="timer-alarm-row">
            <div className="alarm-label">{t.label} is done</div>
            <div className="timer-alarm-actions">
              <button className="button" style={{ fontSize: 16, padding: '12px 24px' }} onClick={() => add(t.id, 60_000)}>+1 min</button>
              <button className="edit-save" style={{ fontSize: 16, padding: '12px 40px' }} onClick={() => cancel(t.id)}>Dismiss</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Buttons to start a timer for each duration in a recipe step. */
export function StepTimers({ text, recipe }: { text: string; recipe: string }) {
  const { start } = useTimers();
  const found = useMemo(() => durationsIn(text), [text]);
  if (!found.length) return null;
  return (
    <div className="step-timers">
      {found.map(d => (
        <button key={d.ms} className="step-timer-btn" onClick={() => start(d.ms, `${recipe} · ${formatDuration(d.ms)}`)}>
          <AlarmIcon size={16} /> Start {formatDuration(d.ms)} timer
        </button>
      ))}
    </div>
  );
}
