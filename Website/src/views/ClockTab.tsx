'use client';

import { TimePicker } from '@/components/form/TimePicker';
import { InputBar } from '@/components/form/inputBar';
import { ToggleSwitch } from '@/components/form/ToggleSwitch';
import { AddIcon, AlarmIcon, CloseIcon } from '@/lib/icons';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useBeeping } from '@/lib/beep';
import { useTimers } from '@/hooks/useTimers';
import { formatDuration, formatLeft, isRinging, timeLeft } from '@/lib/timers';
import { StyledButton } from '@/components/form/styledButton';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Alarm {
  id: string;
  hour: number;
  minute: number;
  label: string;
  enabled: boolean;
  days: number[];
}


// ── Helpers ───────────────────────────────────────────────────────────────────

function pad(n: number) { return String(n).padStart(2, '0'); }

function fmtStopwatch(ms: number) {
  const h  = Math.floor(ms / 3_600_000);
  const m  = Math.floor((ms % 3_600_000) / 60_000);
  const s  = Math.floor((ms % 60_000) / 1_000);
  const cs = Math.floor((ms % 1_000) / 10);
  return h > 0
    ? `${pad(h)}:${pad(m)}:${pad(s)}.${pad(cs)}`
    : `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_FULL   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ── Section header ────────────────────────────────────────────────────────────

function SectionHeader({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
      <div className="settings-section-label" style={{ margin: 0, padding: 0, border: 'none', fontSize: 11 }}>
        {children}
      </div>
      {action}
    </div>
  );
}

function AlarmNotification({ hour, min, sec, label, onDismiss }: {
  hour: number;
  min: number;
  sec?: number
  label: string;
  onDismiss: () => void;
}) {
  return (
    <div className='alarm-background'>
      <div className='alarm-wrapper'>
        <div><AlarmIcon size={72} /></div>
        {sec ? (
          <div className='alarm-time'>{pad(hour)}:{pad(min)}:{pad(sec)}</div>
        ) : (
          <div className='alarm-time'>
            {pad(hour)}:{pad(min)}
          </div>
        )}
        {label && (
          <div className='alarm-label'>
            {label}
          </div>
        )}
        <button className="edit-save" style={{ fontSize: 16, padding: '12px 40px', marginTop: 8 }} onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

// ── Alarms ────────────────────────────────────────────────────────────────────

function AlarmsSection({ timezone }: { timezone?: string }) {
  const [firingAlarm, setFiringAlarm] = useState<Alarm | null>(null);
  const beepIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [alarms, setAlarms] = useState<Alarm[]>(() => {
    try { return JSON.parse(localStorage.getItem('kiosk-alarms') ?? '[]'); } catch { return []; }
  });
  const [adding,  setAdding]  = useState(false);
  const [draft,   setDraft]   = useState<Omit<Alarm, 'id'>>({ hour: 7, minute: 0, label: '', enabled: true, days: [] });
  const firingRef = useRef<Set<string>>(new Set());
  const { startBeeping, stopBeeping } = useBeeping();

  const dismissAlarm = () => {
    stopBeeping();
    setFiringAlarm(null);
  };


  useEffect(() => { localStorage.setItem('kiosk-alarms', JSON.stringify(alarms)); }, [alarms]);

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const tz  = timezone ? { timeZone: timezone } : {};
      const h   = parseInt(now.toLocaleString('en-AU', { hour: 'numeric', hour12: false, ...tz }));
      const m   = parseInt(now.toLocaleString('en-AU', { minute: 'numeric', ...tz }));
      const s   = parseInt(now.toLocaleString('en-AU', { second: 'numeric', ...tz }));
      const d   = now.toLocaleDateString('en-AU', { weekday: 'short', ...tz });
      const day = DAY_FULL.findIndex(x => d.startsWith(x));

      alarms.forEach(alarm => {
        if (!alarm.enabled) return;
        if (alarm.hour !== h || alarm.minute !== m || s !== 0) return;
        if (alarm.days.length > 0 && !alarm.days.includes(day)) return;
        if (firingRef.current.has(alarm.id)) return;
        firingRef.current.add(alarm.id);
        setFiringAlarm(alarm);
        startBeeping();
        if ('Notification' in window && Notification.permission === 'granted')
          new Notification(`⏰ ${alarm.label || 'Alarm'}`, { body: `${pad(alarm.hour)}:${pad(alarm.minute)}` });
        setTimeout(() => firingRef.current.delete(alarm.id), 60_000);
        if (alarm.days.length === 0)
          setAlarms(prev => prev.map(a => a.id === alarm.id ? { ...a, enabled: false } : a));
      });
    };
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, [alarms, timezone, startBeeping]);

  const save = () => {
    setAlarms(prev => [...prev, { ...draft, id: crypto.randomUUID() }]);
    setAdding(false);
    setDraft({ hour: 7, minute: 0, label: '', enabled: true, days: [] });
  };

  return (
    <div>
     <SectionHeader action={
        <StyledButton
          placeholder={<div style={{display: 'flex', alignItems: 'center', fontSize: 10}}><AddIcon/> Add</div>}
          onPress={() => setAdding(v => !v)}>
        </StyledButton>
      }>Alarms</SectionHeader>

      {adding && (
        <div className="clock-card" style={{ marginBottom: 8 }}>
          <button
            className='close-button'
            onClick={() => setAdding(false)}
          >
          <CloseIcon /></button>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="input-wrapper-muti" style={{ padding: '6px 8px', width: 'auto' }}>
              <TimePicker
                hour={draft.hour}
                minute={draft.minute}
                onHourChange={h => setDraft(p => ({ ...p, hour: h }))}
                onMinuteChange={m => setDraft(p => ({ ...p, minute: m }))}
              />
            </div>
            <div style={{ flex: 1 }}>
              <InputBar placeholder="Label (optional)" value={draft.label}
                onChange={v => setDraft(p => ({ ...p, label: v }))} 
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10, alignItems: 'center' }}>
            {DAY_LABELS.map((d, i) => (
              <button key={i} onClick={() => setDraft(p => ({ ...p, days: p.days.includes(i) ? p.days.filter(x => x !== i) : [...p.days, i] }))}
                style={{
                  width: 28, height: 28, borderRadius: '50%', border: 'none', cursor: 'pointer', fontSize: 10,
                  fontFamily: 'var(--font-mono)',
                  background: draft.days.includes(i) ? 'var(--accent)' : 'var(--border-subtle)',
                  color: draft.days.includes(i) ? '#fff' : 'var(--text-muted)',
                }}>{d}</button>
            ))}
            <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 4 }}>
              {draft.days.length === 0 ? 'Once' : draft.days.map(d => DAY_FULL[d]).join(', ')}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="edit-save" onClick={save}>Save</button>
          </div>
        </div>
      )}

      {alarms.length === 0 && !adding && (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12, padding: '16px 0' }}>No alarms set</div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {alarms.map(alarm => (
          <div key={alarm.id} className="clock-card clock-card--row">
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 600, color: alarm.enabled ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                {pad(alarm.hour)}:{pad(alarm.minute)}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, fontFamily: 'var(--font-mono)', letterSpacing: '0.5px' }}>
                {alarm.label && <span style={{ marginRight: 8 }}>{alarm.label}</span>}
                {alarm.days.length === 0 ? 'Once' : alarm.days.map(d => DAY_FULL[d]).join(', ')}
              </div>
            </div>
            <ToggleSwitch
              active={alarm.enabled}
              onToggle={() => setAlarms(prev => prev.map(a => a.id === alarm.id ? { ...a, enabled: !a.enabled } : a))}
            />
            <button onClick={() => setAlarms(prev => prev.filter(a => a.id !== alarm.id))}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 15, padding: '0 4px' }}><CloseIcon /></button>
          </div>
        ))}
      </div>
      {firingAlarm && (
        <AlarmNotification
          hour={firingAlarm.hour}
          min={firingAlarm.minute}
          label={firingAlarm.label}
          onDismiss={dismissAlarm}
        />
      )}
    </div>
  );
}

// ── Timers ────────────────────────────────────────────────────────────────────
// Shared with the phone app (hooks/useTimers → /api/timers): a timer started here
// counts down on the phone too, and the other way round. When one goes off,
// <TimerAlarm> (mounted once for the whole page) rings, whichever tab is open.

const QUICK_MINUTES = [1, 3, 5, 10, 15, 20, 30, 45, 60];

function TimersSection() {
  const { timers, now, start, pause, resume, cancel } = useTimers();
  const [adding,  setAdding]  = useState(false);
  const [h, setH] = useState(0);
  const [m, setM] = useState(5);
  const [s, setS] = useState(0);
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async (ms: number) => {
    if (ms <= 0) return;
    const err = await start(ms, label);
    setError(err);
    if (!err) { setAdding(false); setLabel(''); }
  };

  return (
    <div>
      <SectionHeader action={
        <StyledButton
          placeholder={<div style={{display: 'flex', alignItems: 'center', fontSize: 10}}><AddIcon/> Add</div>}
          onPress={() => setAdding(v => !v)}>
        </StyledButton>
      }>Timers</SectionHeader>

      {adding && (
        <div className="clock-card" style={{ marginBottom: 8 }}>
          <button className='close-button' onClick={() => setAdding(false)}><CloseIcon /></button>
          <div className="timer-quick">
            {QUICK_MINUTES.map(min => (
              <button key={min} className="timer-quick-btn" onClick={() => add(min * 60_000)}>{formatDuration(min * 60_000)}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <TimePicker hour={h} minute={m} second={s} onHourChange={setH} onMinuteChange={setM} onSecondChange={setS} />
            <div style={{ flex: 1 }}>
              <InputBar placeholder="Label (optional)" value={label} onChange={v => setLabel(v)} />
            </div>
            <button className="edit-save" onClick={() => add((h * 3600 + m * 60 + s) * 1000)}>Start</button>
          </div>
          {error && <div className="timer-error">{error}</div>}
        </div>
      )}

      {timers.length === 0 && !adding && (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12, padding: '16px 0' }}>
          No timers running. Start one here, in cooking mode or on the phone.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {timers.map(t => {
          const left = timeLeft(t, now);
          const done = isRinging(t, now);
          const paused = t.endsAt == null;
          const pct = t.durationMs > 0 ? left / t.durationMs : 0;
          return (
            <div key={t.id} className="clock-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.label}{paused ? ' · paused' : ''}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 26, fontWeight: 700, color: done ? 'var(--accent)' : 'var(--text-primary)' }}>
                    {done ? 'Done!' : formatLeft(left)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {!done && (
                    <button className={paused ? 'button' : 'edit-save'} onClick={() => (paused ? resume(t.id) : pause(t.id))}>
                      {paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  <button onClick={() => cancel(t.id)} aria-label={`Cancel ${t.label}`}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 15, minWidth: 44, minHeight: 44 }}><CloseIcon /></button>
                </div>
              </div>
              <div style={{ height: 2, background: 'var(--border-subtle)', borderRadius: 2 }}>
                <div style={{ height: '100%', width: `${pct * 100}%`, background: 'var(--accent)', borderRadius: 2, transition: 'width 0.25s linear', opacity: done ? 1 : 0.6 }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
// ── Stopwatch ─────────────────────────────────────────────────────────────────

function StopwatchSection() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps,    setLaps]    = useState<number[]>([]);
  const startRef = useRef(0);
  const baseRef  = useRef(0);
  const rafRef   = useRef(0);


  const tick = useCallback(() => {
    setElapsed(baseRef.current + (Date.now() - startRef.current));
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const start = () => { startRef.current = Date.now(); setRunning(true); rafRef.current = requestAnimationFrame(tick); };
  const pause = () => { cancelAnimationFrame(rafRef.current); baseRef.current += Date.now() - startRef.current; setRunning(false); };
  const reset = () => { cancelAnimationFrame(rafRef.current); baseRef.current = 0; setElapsed(0); setRunning(false); setLaps([]); };

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const lastLap   = laps.length > 0 ? laps[laps.length - 1] : 0;
  const lapSplit  = elapsed - lastLap;

  return (
    <div>
      <SectionHeader>Stopwatch</SectionHeader>

      <div className="clock-card" style={{ textAlign: 'center', padding: '20px 16px' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 44, fontWeight: 700, letterSpacing: '-1px', lineHeight: 1 }}>
          {fmtStopwatch(elapsed)}
        </div>
        {laps.length > 0 && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Lap {laps.length + 1} — {fmtStopwatch(lapSplit)}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
          <button className="edit-cancel" onClick={reset}>Reset</button>
          <button className={running ? 'edit-save' : 'button'} onClick={running ? pause : start}>
            {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}
          </button>
          <button className="button" onClick={() => setLaps(prev => [...prev, elapsed])} disabled={!running}>Lap</button>
        </div>
      </div>

      {laps.length > 0 && (
        <div className="clock-card" style={{ marginTop: 6, padding: 0, overflow: 'hidden' }}>
          {[...laps].reverse().map((lapMs, ri) => {
            const i     = laps.length - 1 - ri;
            const prev  = i > 0 ? laps[i - 1] : 0;
            const split = lapMs - prev;
            return (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', padding: '7px 14px',
                borderBottom: ri < laps.length - 1 ? '1px solid var(--border-subtle)' : 'none',
              }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>Lap {i + 1}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)' }}>{fmtStopwatch(split)}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-primary)' }}>{fmtStopwatch(lapMs)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

interface ClockPageProps {}

export default function ClockTab({}: ClockPageProps) {
  const [timezone, setTimezone] = useState<string | undefined>(undefined);
  const [hour24,   setHour24]   = useState(false);
  const [time,     setTime]     = useState<Date | null>(null);

  useEffect(() => {
    const load = () => {
      fetch('/api/settings', { cache: 'no-store' })
        .then(r => r.json())
        .then(s => { setTimezone(s.timeZone || undefined); setHour24(s.hour24 ?? false); })
        .catch(() => {});
    };
    load();
    window.addEventListener('settings-changed', load);
    return () => window.removeEventListener('settings-changed', load);
  }, []);

  useEffect(() => {
    setTime(new Date());
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const tz      = timezone ? { timeZone: timezone } : {};
  const timeStr = time?.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: !hour24, ...tz }) ?? '';
  const dateStr = time?.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...tz }) ?? '';

  return (
    <div className="clock-page">
      {/* Big clock */}
      <div className="clock-hero">
        <div className="clock-hero-time">{timeStr}</div>
        <div className="clock-hero-date">{dateStr}</div>
      </div>

      {/* Divider */}
      <div className="divider" style={{ margin: '0 24px' }} />

      {/* Three-column grid: Alarms | Timers | Stopwatch */}
      <div className="clock-grid">
        <AlarmsSection timezone={timezone} />
        <TimersSection />
        <StopwatchSection />
      </div>
    </div>
  );
}