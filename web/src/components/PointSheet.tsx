'use client';

import { Fragment, useMemo } from 'react';
import { inside, sample } from '@/lib/grid';
import { compass, coord, dayLabel, fromDir, hourLabel, MS_TO_KN, num, rangeBearing, toDir } from '@/lib/format';
import { Button, Panel, Readout } from './ui';
import type { Loaded } from './useData';
import type { Conditions } from '@/lib/waypoints';

type Props = {
  data: Loaded;
  lat: number;
  lon: number;
  hour: number;
  gps: [number, number] | null;
  waypointName?: string;
  onSave: (c: Conditions) => void;
  onHour: (h: number) => void;
  onClose: () => void;
};

function pressureTrend(rows: { p: number }[], i: number): string {
  const next = rows[i + 1];
  if (!next || !Number.isFinite(next.p) || !Number.isFinite(rows[i].p)) return 'sem tendência';
  const d = next.p - rows[i].p;
  if (Math.abs(d) < 0.5) return 'estável nas próximas 3 h';
  return `${d > 0 ? 'subindo' : 'caindo'} ${num(Math.abs(d), 1)} hPa em 3 h`;
}

export function conditionsAt(d: Loaded, lat: number, lon: number): Conditions {
  const u = sample(d.currents.u, lat, lon);
  const v = sample(d.currents.v, lat, lon);
  return {
    sst: sample(d.sst, lat, lon),
    chl: sample(d.chl, lat, lon),
    curKn: Math.hypot(u, v) * MS_TO_KN,
    curDir: toDir(u, v),
    depth: sample(d.depth, lat, lon),
    dataDate: d.sst.validAt,
  };
}

export default function PointSheet({ data, lat, lon, hour, gps, waypointName, onSave, onHour, onClose }: Props) {
  const c = useMemo(() => conditionsAt(data, lat, lon), [data, lat, lon]);
  const f = data.forecast;
  const outside = !inside(data.sst, lat, lon);
  const onLand = !outside && Number.isNaN(c.sst) && Number.isNaN(c.depth);

  const rows = useMemo(
    () =>
      f.times.map((t, i) => {
        const u = sample(f.u[i], lat, lon);
        const v = sample(f.v[i], lat, lon);
        return {
          t,
          i,
          wind: Math.hypot(u, v) * MS_TO_KN,
          windFrom: fromDir(u, v),
          p: sample(f.pressure[i], lat, lon),
          hs: sample(f.waveHeight[i], lat, lon),
          tp: sample(f.wavePeriod[i], lat, lon),
          dp: f.waveDir[i].data[
            Math.round(((lat - f.waveDir[i].lat0) / (f.waveDir[i].lat1 - f.waveDir[i].lat0)) * (f.waveDir[i].nlat - 1)) * f.waveDir[i].nlon +
              Math.round(((lon - f.waveDir[i].lon0) / (f.waveDir[i].lon1 - f.waveDir[i].lon0)) * (f.waveDir[i].nlon - 1))
          ],
        };
      }),
    [f, lat, lon],
  );
  const now = rows[hour];
  const rb = gps ? rangeBearing(gps[0], gps[1], lat, lon) : null;

  return (
    <Panel title={waypointName ?? 'Ponto tocado'} onClose={onClose} labelledBy="point-title">
      <p className="tabular -mt-1 mb-3 text-sm text-text-muted">
        {coord(lat, lon)}
        {rb && ` · ${num(rb.nm, 0)} mn a ${num(rb.bearing, 0)}° de você`}
      </p>

      {outside ? (
        <p className="rounded-md bg-surface-raised p-3 text-sm">Este ponto está fora da área com dados deste litoral. Troque entre ES e RJ no alto da tela.</p>
      ) : onLand ? (
        <p className="rounded-md bg-surface-raised p-3 text-sm">Este ponto é em terra. Toque no mar para ver as condições.</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2.5">
            <Readout label="Temperatura" value={num(c.sst!, 1)} unit="°C" sub={`superfície · ${dayLabel(data.sst.validAt)}`} />
            <Readout
              label="Clorofila"
              value={num(c.chl!, 2)}
              unit="mg/m³"
              sub={Number.isNaN(c.chl!) ? 'sem dado' : c.chl! < 0.15 ? `água azul · ${dayLabel(data.chl.validAt)}` : c.chl! < 0.5 ? `água de transição · ${dayLabel(data.chl.validAt)}` : `água verde · ${dayLabel(data.chl.validAt)}`}
            />
            <Readout label="Corrente" value={num(c.curKn!, 1)} unit="nós" sub={Number.isNaN(c.curKn!) ? 'sem dado' : `para ${num(c.curDir!, 0)}° (${compass(c.curDir!)})`} />
            <Readout label="Profundidade" value={num(c.depth!, 0)} unit="m" sub="ETOPO1" />
            <Readout label="Vento" value={num(now.wind, 0)} unit="nós" sub={`de ${compass(now.windFrom)} · ${hourLabel(now.t)}`} />
            <Readout label="Ondas" value={num(now.hs, 1)} unit="m" sub={Number.isNaN(now.hs) ? 'sem dado' : `${num(now.tp, 0)} s de ${compass(now.dp)}`} />
            <Readout label="Pressão" value={num(now.p, 1)} unit="hPa" sub={pressureTrend(rows, hour)} />
          </div>

          <Button variant="primary" className="mb-5 w-full" onClick={() => onSave(c)}>
            {waypointName ? 'Atualizar condições do waypoint' : 'Salvar como waypoint'}
          </Button>

          <h3 className="mb-2 text-sm font-semibold">Previsão neste ponto</h3>
          <table className="tabular w-full table-fixed text-sm">
            <caption className="sr-only">Previsão de vento, pressão e ondas, de 3 em 3 horas</caption>
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[27%]" />
              <col className="w-[22%]" />
              <col className="w-[33%]" />
            </colgroup>
            <thead className="text-xs text-text-muted">
              <tr>
                <th className="py-1.5 text-left font-medium">Hora</th>
                <th className="py-1.5 text-right font-medium">
                  Vento <span className="block text-[10px] font-normal">nós · de</span>
                </th>
                <th className="py-1.5 text-right font-medium">
                  Pressão <span className="block text-[10px] font-normal">hPa</span>
                </th>
                <th className="py-1.5 text-right font-medium">
                  Ondas <span className="block text-[10px] font-normal">m · s · de</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, k) => {
                const [wd, hh] = hourLabel(r.t).split(' ');
                const newDay = k === 0 || hourLabel(rows[k - 1].t).split(' ')[0] !== wd;
                return (
                  <Fragment key={r.t}>
                    {newDay && (
                      <tr>
                        <th colSpan={4} scope="rowgroup" className="pb-1 pt-3 text-left text-xs font-bold uppercase text-text-muted">
                          {wd} {dayLabel(r.t)}
                        </th>
                      </tr>
                    )}
                    <tr
                      onClick={() => onHour(r.i)}
                      aria-selected={r.i === hour}
                      className={`cursor-pointer border-t border-border ${r.i === hour ? 'bg-surface-raised font-semibold' : ''}`}
                    >
                      <td className="py-2">{hh}</td>
                      <td className="py-2 text-right">
                        {num(r.wind, 0)} <span className="text-text-muted">{compass(r.windFrom)}</span>
                      </td>
                      <td className="py-2 text-right">{num(r.p, 1)}</td>
                      <td className="py-2 text-right">
                        {num(r.hs, 1)} · {num(r.tp, 0)} <span className="text-text-muted">{Number.isNaN(r.dp) ? '' : compass(r.dp)}</span>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}
