'use client';

import { useMemo } from 'react';
import { histogram, type Grid } from '@/lib/grid';
import { LAYERS, layer, type LayerId } from '@/lib/layers';
import { cssGradient } from '@/lib/palettes';
import { num } from '@/lib/format';
import { Button, Panel } from './ui';
import type { MapState } from './MapView';

type Props = {
  state: MapState;
  fieldOf: (id: LayerId) => Grid;
  onChange: (patch: Partial<MapState>) => void;
  onClose: () => void;
};

export default function LayerPanel({ state, fieldOf, onChange, onClose }: Props) {
  const def = layer(state.a);
  const [min, max] = state.ranges[state.a];
  const grid = fieldOf(state.a);
  const hist = useMemo(() => histogram(grid, def.bounds[0], def.bounds[1], 28, def.log), [grid, def]);

  const pos = (v: number) => {
    const f = (x: number) => (def.log ? Math.log10(x) : x);
    return ((f(v) - f(def.bounds[0])) / (f(def.bounds[1]) - f(def.bounds[0]))) * 100;
  };
  const fromPos = (p: number) => {
    const f = (x: number) => (def.log ? Math.log10(x) : x);
    const v = f(def.bounds[0]) + (p / 100) * (f(def.bounds[1]) - f(def.bounds[0]));
    const real = def.log ? 10 ** v : v;
    return Math.round(real / def.step) * def.step;
  };
  const setRange = (lo: number, hi: number) => {
    if (hi - lo < def.step) return;
    onChange({ ranges: { ...state.ranges, [state.a]: [lo, hi] } });
  };

  return (
    <Panel title="Camadas" onClose={onClose} labelledBy="layers-title">
      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-semibold">Camada principal</legend>
        <div className="flex flex-col gap-2">
          {LAYERS.map((l) => (
            <label
              key={l.id}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 ${
                state.a === l.id ? 'border-accent bg-surface-raised' : 'border-border'
              }`}
            >
              <input
                type="radio"
                name="layer-a"
                className="sr-only"
                checked={state.a === l.id}
                onChange={() => onChange({ a: l.id, b: state.b === l.id ? null : state.b })}
              />
              <span className="h-3.5 w-11 shrink-0 rounded-sm" style={{ background: cssGradient(l.palette) }} aria-hidden />
              <span className="min-w-0">
                <span className="block font-semibold">{l.name}</span>
                <span className="block text-sm text-text-muted">
                  {l.unit} · {l.source}
                  {l.forecast ? ' · previsão' : ''}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="mb-5" aria-labelledby="range-title">
        <div className="mb-1 flex items-baseline justify-between">
          <h3 id="range-title" className="text-sm font-semibold">
            Faixa de cor · {def.short}
          </h3>
          <Button variant="ghost" size="sm" onClick={() => setRange(...def.range)}>
            Restaurar
          </Button>
        </div>
        <p className="mb-3 text-sm text-text-muted">Aperte a faixa para destacar a quebra que interessa. O que fica fora aparece apagado.</p>
        <div className="relative h-16">
          <div className="absolute inset-x-0 bottom-6 flex h-7 items-end gap-[2px] opacity-60" aria-hidden>
            {hist.map((h, i) => (
              <i key={i} className="flex-1 rounded-[1px] bg-text-muted" style={{ height: `${Math.max(4, h * 100)}%` }} />
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-4 h-1.5 rounded-sm" style={{ background: cssGradient(def.palette) }} aria-hidden />
          {(['lo', 'hi'] as const).map((k) => {
            const v = k === 'lo' ? min : max;
            return (
              <input
                key={k}
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={pos(v)}
                aria-label={k === 'lo' ? 'Início da faixa' : 'Fim da faixa'}
                aria-valuetext={`${num(v, def.digits)} ${def.unit}`}
                onChange={(e) => {
                  const nv = fromPos(Number(e.target.value));
                  if (k === 'lo') setRange(Math.min(nv, max - def.step), max);
                  else setRange(min, Math.max(nv, min + def.step));
                }}
                className="range-thumb absolute inset-x-0 bottom-0 h-10 w-full appearance-none bg-transparent"
              />
            );
          })}
        </div>
        <div className="tabular mt-1 flex justify-between text-sm">
          <span>{num(min, def.digits)} {def.unit}</span>
          <span>{num(max, def.digits)} {def.unit}</span>
        </div>
        <p className="mt-2 text-xs text-text-muted">{def.note}</p>
      </section>

      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-semibold">Sobrepor</legend>
        <select
          className="h-12 w-full rounded-md border border-border-input bg-bg px-3 text-base"
          value={state.b ?? ''}
          onChange={(e) => onChange({ b: (e.target.value || null) as LayerId | null })}
          aria-label="Segunda camada"
        >
          <option value="">Nenhuma</option>
          {LAYERS.filter((l) => l.id !== state.a).map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        {state.b && (
          <label className="mt-3 block text-sm">
            Transparência da segunda camada · {Math.round(state.opacityB * 100)}%
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(state.opacityB * 100)}
              onChange={(e) => onChange({ opacityB: Number(e.target.value) / 100 })}
              className="mt-2 w-full"
            />
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Linhas</legend>
        {(
          [
            ['depthLines', 'Profundidade (50, 200, 1.000, 2.000 e 3.000 m)'],
            ['isotherms', 'Isotermas a cada 0,5 °C'],
            ['isobars', 'Isóbaras a cada 1 hPa'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex min-h-12 cursor-pointer items-center gap-3">
            <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={state[k]} onChange={(e) => onChange({ [k]: e.target.checked })} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
    </Panel>
  );
}
