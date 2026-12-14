'use client';

import { useState } from 'react';
import { parseCoord } from '@/lib/parseCoord';
import { num } from '@/lib/format';
import { Button, Panel } from './ui';

export default function CoordPanel({ onCreate, onClose }: { onCreate: (name: string, lat: number, lon: number) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [touched, setTouched] = useState(false);
  const pl = parseCoord(lat, 'lat');
  const po = parseCoord(lon, 'lon');

  const field = (id: string, label: string, value: string, set: (v: string) => void, parsed: ReturnType<typeof parseCoord>, hint: string) => {
    const err = 'error' in parsed && (touched || value) ? parsed.error : null;
    return (
      <div className="mb-4">
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
          {label}
        </label>
        <input
          id={id}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={hint}
          inputMode="text"
          autoComplete="off"
          aria-invalid={!!err}
          aria-describedby={`${id}-help`}
          className={`tabular h-12 w-full rounded-md border bg-bg px-3 text-base ${err ? 'border-danger' : 'border-border-input'}`}
        />
        <p id={`${id}-help`} className={`mt-1.5 text-xs ${err ? 'text-danger' : 'text-text-muted'}`}>
          {err ?? ('value' in parsed ? `= ${num(parsed.value, 5)}` : 'Aceita graus decimais, graus e minutos, ou graus, minutos e segundos.')}
        </p>
      </div>
    );
  };

  return (
    <Panel title="Novo waypoint" onClose={onClose} labelledBy="coord-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if ('value' in pl && 'value' in po) onCreate(name.trim() || 'Ponto sem nome', pl.value, po.value);
        }}
      >
        <div className="mb-4">
          <label htmlFor="wp-name" className="mb-1.5 block text-sm font-semibold">
            Nome
          </label>
          <input id="wp-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: quebra do canal" className="h-12 w-full rounded-md border border-border-input bg-bg px-3 text-base" />
        </div>
        {field('wp-lat', 'Latitude', lat, setLat, pl, '20°18,42′ S')}
        {field('wp-lon', 'Longitude', lon, setLon, po, '39°41,07′ O')}
        <Button type="submit" variant="primary" className="w-full">
          Criar waypoint
        </Button>
      </form>
    </Panel>
  );
}
