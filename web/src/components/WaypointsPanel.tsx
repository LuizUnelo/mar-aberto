'use client';

import { useRef, useState } from 'react';
import { coord, dayLabel, num, rangeBearing } from '@/lib/format';
import { fromGPX, toGPX, type Waypoint } from '@/lib/waypoints';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, Panel } from './ui';

type Props = {
  list: Waypoint[];
  gps: [number, number] | null;
  onOpen: (w: Waypoint) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (w: Waypoint) => void;
  onImport: (pts: { name: string; lat: number; lon: number }[]) => void;
  onAddByCoords: () => void;
  toast: (msg: string) => void;
  onClose: () => void;
};

export default function WaypointsPanel({ list, gps, onOpen, onRename, onDelete, onImport, onAddByCoords, toast, onClose }: Props) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const shown = list.filter((w) => w.name.toLowerCase().includes(q.trim().toLowerCase()));

  const copyGpx = async () => {
    try {
      await navigator.clipboard.writeText(toGPX(list));
      toast(`GPX com ${list.length} pontos copiado. Cole num arquivo .gpx para levar ao plotter.`);
    } catch {
      toast('Não foi possível copiar aqui. Tente em outro navegador.');
    }
  };

  return (
    <Panel title={`Waypoints (${list.length})`} onClose={onClose} labelledBy="wp-title">
      <div className="mb-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={onAddByCoords}>
          Novo por coordenada
        </Button>
        <Button size="sm" onClick={copyGpx} disabled={!list.length}>
          Copiar GPX
        </Button>
        <Button size="sm" onClick={() => file.current?.click()}>
          Importar GPX
        </Button>
        <input
          ref={file}
          type="file"
          accept=".gpx,application/gpx+xml,application/xml,text/xml"
          className="sr-only"
          aria-label="Arquivo GPX"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const pts = fromGPX(await f.text());
              if (!pts.length) toast('Nenhum waypoint encontrado nesse arquivo.');
              else onImport(pts);
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Arquivo inválido.');
            }
          }}
        />
      </div>

      {list.length > 0 && (
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar pelo nome"
          aria-label="Buscar waypoint pelo nome"
          className="mb-2 h-12 w-full rounded-md border border-border-input bg-bg px-3 text-base"
        />
      )}

      {list.length === 0 ? (
        <div className="rounded-md bg-surface-raised p-4 text-sm">
          <p className="mb-1 font-semibold">Nenhum waypoint ainda</p>
          <p className="text-text-muted">Toque num ponto do mapa e use “Salvar como waypoint”. Eles ficam guardados neste aparelho.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="p-2 text-sm text-text-muted">Nada com “{q}”.</p>
      ) : (
        <ul>
          {shown.map((w) => {
            const i = list.indexOf(w);
            const rb = gps ? rangeBearing(gps[0], gps[1], w.lat, w.lon) : null;
            return (
              <li key={w.id} className="flex min-h-16 items-center gap-3 border-b border-border py-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-waypoint text-sm font-extrabold text-on-waypoint">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  {editing === w.id ? (
                    <input
                      autoFocus
                      defaultValue={w.name}
                      maxLength={80}
                      aria-label="Nome do waypoint"
                      className="h-10 w-full rounded-md border border-border-input bg-bg px-2"
                      onBlur={(e) => {
                        onRename(w.id, e.target.value.trim() || w.name);
                        setEditing(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setEditing(null);
                      }}
                    />
                  ) : (
                    <button type="button" className="block w-full truncate text-left font-semibold" onClick={() => onOpen(w)}>
                      {w.name}
                    </button>
                  )}
                  <div className="tabular truncate text-sm text-text-muted">
                    {coord(w.lat, w.lon)}
                    {rb ? ` · ${num(rb.nm, 0)} mn · ${num(rb.bearing, 0)}°` : ''}
                  </div>
                  {Number.isFinite(w.conditions.sst) && (
                    <div className="tabular text-xs text-text-muted">
                      {num(w.conditions.sst!, 1)} °C · {num(w.conditions.chl!, 2)} mg/m³ em {dayLabel(w.conditions.dataDate)}
                    </div>
                  )}
                </div>
                <Button size="sm" variant="ghost" className="w-11 shrink-0 !px-0" onClick={() => setEditing(w.id)} aria-label={`Renomear ${w.name}`} title="Renomear">
                  <Pencil size={18} aria-hidden />
                </Button>
                <Button size="sm" variant="danger" className="w-11 shrink-0 !px-0" onClick={() => onDelete(w)} aria-label={`Apagar ${w.name}`} title="Apagar">
                  <Trash2 size={18} aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
