import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

interface PickerOption {
  value: string;
  label: string;
}

interface PickerProps {
  options: PickerOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

const GAP = 4;
const MAX_HEIGHT = 280;

export function Picker({ options, value, onChange, className }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // The dropdown is portalled to <body> with fixed positioning so it always sits
  // in front, even inside cards/scroll areas that use overflow: hidden.
  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < Math.min(MAX_HEIGHT, options.length * 42) + GAP && r.top > spaceBelow;
    setStyle({
      position: 'fixed',
      left: r.left,
      minWidth: r.width,
      maxHeight: Math.min(MAX_HEIGHT, (openUp ? r.top : spaceBelow) - GAP * 2),
      ...(openUp ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
      zIndex: 10000,
    });
  };

  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || dropdownRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (dropdownRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className={`select-wrapper ${className || ''}`}>
      <div
        ref={triggerRef}
        className="select"
        onClick={() => setOpen(o => !o)}
      >
        {options.find(o => o.value === value)?.label ?? value}
        <span>▾</span>
      </div>

      {open && typeof document !== 'undefined' && createPortal(
        <div ref={dropdownRef} className="select-dropdown" style={style}>
          {options.map(opt => (
            <div
              key={opt.value}
              className="select-option"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              {opt.label}
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
