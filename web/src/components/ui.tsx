'use client';

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'bg-surface-raised text-text border border-border hover:brightness-110',
  ghost: 'bg-transparent text-text hover:bg-surface-raised',
  danger: 'bg-transparent text-danger hover:bg-surface-raised',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  loading,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-[filter,background] disabled:opacity-50 disabled:pointer-events-none ${
        size === 'sm' ? 'h-10 px-3 text-sm' : 'h-12 px-4 text-base'
      } ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function MapButton({
  label,
  active,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`glass grid size-10 place-items-center md:size-12 [&_svg]:size-5 md:[&_svg]:size-[22px] rounded-pill border border-border shadow-card ${active ? 'text-accent' : 'text-text'}`}
      {...rest}
    >
      {children}
    </button>
  );
}

const PANEL_KEY = 'mar-aberto.panel-w';
const NARROW = 380;
const WIDE = 760;

function savedWidth(): number {
  try {
    const v = Number(localStorage.getItem(PANEL_KEY));
    return v >= 320 ? v : NARROW;
  } catch {
    return NARROW;
  }
}

/**
 * Painel lateral no computador (largura ajustável: arraste a borda ou use o botão de expandir),
 * folha de baixo no celular (o botão leva até quase a tela toda).
 */
export function Panel({
  title,
  onClose,
  children,
  labelledBy,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  labelledBy: string;
}) {
  const [width, setWidth] = useState(NARROW);
  const [tall, setTall] = useState(false);
  const drag = useRef<{ x: number; w: number } | null>(null);

  useEffect(() => setWidth(savedWidth()), []);
  useEffect(() => {
    const max = Math.max(NARROW, window.innerWidth * 0.75);
    const w = Math.min(Math.max(width, 320), max);
    document.documentElement.style.setProperty('--panel-w', `${w}px`);
    try {
      localStorage.setItem(PANEL_KEY, String(Math.round(w)));
    } catch {}
    return () => {
      document.documentElement.style.setProperty('--panel-w', '0px');
    };
  }, [width]);

  const wide = width > (NARROW + WIDE) / 2;
  const toggle = () => {
    setWidth(wide ? NARROW : Math.min(WIDE, window.innerWidth * 0.75));
    setTall((t) => !t);
  };

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby={labelledBy}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      style={{ ['--w' as string]: `var(--panel-w, ${NARROW}px)` }}
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-sheet bg-surface shadow-pop md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[var(--w)] md:rounded-none md:rounded-l-sheet ${
        tall ? 'max-h-[94dvh]' : 'max-h-[78dvh]'
      }`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Arraste para mudar a largura do painel"
        tabIndex={0}
        className="absolute inset-y-0 -left-1.5 hidden w-3 cursor-col-resize md:block"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, w: width };
        }}
        onPointerMove={(e) => {
          if (drag.current) setWidth(drag.current.w + (drag.current.x - e.clientX));
        }}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setWidth((w) => w + 40);
          if (e.key === 'ArrowRight') setWidth((w) => w - 40);
        }}
      >
        <span className="absolute left-1 top-1/2 h-10 w-1 -translate-y-1/2 rounded-sm bg-border" />
      </div>
      <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-sm bg-border md:hidden" aria-hidden />
      <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
        <h2 id={labelledBy} className="text-lg">{title}</h2>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={toggle} aria-label={wide || tall ? 'Recolher painel' : 'Expandir painel'} title={wide || tall ? 'Recolher' : 'Expandir'}>
            {wide || tall ? <Minimize2 size={18} aria-hidden /> : <Maximize2 size={18} aria-hidden />}
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fechar">
            Fechar
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{children}</div>
    </section>
  );
}

export function Readout({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return (
    <div className="rounded-md bg-surface-raised px-3 py-2.5">
      <div className="text-xs text-text-muted">{label}</div>
      <div className="tabular whitespace-nowrap text-[28px] font-bold leading-9">
        {value}
        <small className="ml-0.5 text-base font-semibold text-text-muted">{unit}</small>
      </div>
      {sub && <div className="text-xs text-text-muted">{sub}</div>}
    </div>
  );
}
