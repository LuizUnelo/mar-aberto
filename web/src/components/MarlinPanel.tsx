'use client';

import { coord, dayLabel, num } from '@/lib/format';
import type { Spot, Species } from '@/lib/marlin';
import MarlinIcon from './MarlinIcon';
import { Button, Panel } from './ui';

const TITLE: Record<Species, string> = { azul: 'Marlim-azul', branco: 'Marlim-branco' };
const WHY: Record<Species, string> = {
  azul: 'Água azul e quente, talude fundo (1.000 a 2.500 m), com borda de cor ou de temperatura por perto e corrente.',
  branco: 'Em cima da borda entre água verde e azul, no talude mais raso (300 a 1.500 m), água de 25 a 27,5 °C e corrente.',
};

export default function MarlinPanel({
  spots,
  dataDate,
  day,
  basis,
  onGo,
  onClose,
}: {
  spots: Spot[];
  dataDate: string;
  day: string;
  basis: string;
  onGo: (s: Spot) => void;
  onClose: () => void;
}) {
  return (
    <Panel title="Pontos para marlim" onClose={onClose} labelledBy="marlin-title">
      <p className="mb-4 text-sm text-text-muted">
        Para <strong>{day}</strong>. Calculado com temperatura e clorofila de {dayLabel(dataDate)} ({basis}), corrente e fundo. Troque o dia na barra de baixo e os pontos se recalculam. Mostra onde as condições favorecem o marlim, não onde
        ele está: confirme cor e temperatura da água no local.
      </p>
      {(['branco', 'azul'] as Species[]).map((sp) => {
        const list = spots.filter((s) => s.species === sp);
        return (
          <section key={sp} className="mb-6" aria-labelledby={`sp-${sp}`}>
            <h3 id={`sp-${sp}`} className="mb-1 flex items-center gap-2 text-base">
              <span className={`spot-dot spot-${sp}`} aria-hidden>
                <MarlinIcon size={18} />
              </span>
              {TITLE[sp]}
            </h3>
            <p className="mb-3 text-xs text-text-muted">{WHY[sp]}</p>
            {list.length === 0 ? (
              <p className="text-sm text-text-muted">Nenhum ponto com condições boas nesta área.</p>
            ) : (
              <ol className="space-y-2.5">
                {list.map((s) => (
                  <li key={s.rank} className="rounded-md bg-surface-raised p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {sp === 'azul' ? 'A' : 'B'}
                        {s.rank} · {coord(s.lat, s.lon)}
                      </span>
                      <span className="tabular shrink-0 text-sm font-bold">{s.score}/100</span>
                    </div>
                    <div className="mb-2 h-1.5 rounded-sm bg-border">
                      <div className={`h-full rounded-sm spot-bar-${sp}`} style={{ width: `${s.score}%` }} />
                    </div>
                    <ul className="mb-2.5 list-disc pl-5 text-sm text-text-muted">
                      {s.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                    <Button size="sm" onClick={() => onGo(s)}>
                      Ver no mapa
                    </Button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
      <p className="text-xs text-text-muted">
        Critérios: borda de clorofila e de temperatura num raio de ~10 km, profundidade, temperatura da superfície, corrente e cor da água. Pesos
        definidos para o litoral do ES; {num(spots.length, 0)} pontos com pelo menos 25 km entre si.
      </p>
    </Panel>
  );
}
