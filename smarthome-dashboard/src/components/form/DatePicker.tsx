import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

interface DatePickerProps {
  /** Selected date as YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  /** Days to highlight in the grid (e.g. every collection day for a bin) */
  isMarked?: (date: Date) => boolean;
  /** Text shown in the closed box; defaults to the formatted value */
  displayLabel?: string;
  className?: string;
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const GAP = 4;
const POPUP_HEIGHT = 300;

function toISO(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromISO(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return y ? new Date(y, m - 1, d) : new Date();
}

export function DatePicker({ value, onChange, isMarked, displayLabel, className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const [viewed, setViewed] = useState(() => {
    const d = fromISO(value);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const triggerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // Portalled to <body> with fixed positioning so cards with overflow: hidden can't cover it.
  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < POPUP_HEIGHT + GAP && r.top > spaceBelow;
    setStyle({
      position: 'fixed',
      right: Math.max(GAP, window.innerWidth - r.right),
      ...(openUp ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
      zIndex: 10000,
    });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || popupRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const year = viewed.getFullYear();
  const month = viewed.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISO(new Date());

  const cells: (Date | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const label = displayLabel ?? fromISO(value).toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short',
  });

  return (
    <div className={`select-wrapper ${className || ''}`}>
      <div ref={triggerRef} className="select" onClick={() => {
        if (!open) {
          const d = fromISO(value);
          setViewed(new Date(d.getFullYear(), d.getMonth(), 1));
        }
        setOpen(o => !o);
      }}>
        {label}
        <span>▾</span>
      </div>

      {open && typeof document !== 'undefined' && createPortal(
        <div ref={popupRef} className="datepicker" style={style}>
          <div className="datepicker-header">
            <button type="button" className="datepicker-nav" onClick={() => setViewed(new Date(year, month - 1, 1))} aria-label="Previous month">‹</button>
            <span className="datepicker-title">
              {viewed.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}
            </span>
            <button type="button" className="datepicker-nav" onClick={() => setViewed(new Date(year, month + 1, 1))} aria-label="Next month">›</button>
          </div>
          <div className="datepicker-grid">
            {WEEKDAYS.map((w, i) => <span key={i} className="datepicker-weekday">{w}</span>)}
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const iso = toISO(d);
              const cls = [
                'datepicker-day',
                iso === todayISO && 'datepicker-day--today',
                isMarked?.(d) && 'datepicker-day--marked',
              ].filter(Boolean).join(' ');
              return (
                <button
                  key={i}
                  type="button"
                  className={cls}
                  onClick={() => { onChange(iso); setOpen(false); }}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
