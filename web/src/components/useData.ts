'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sample, type Grid } from '@/lib/grid';
import type { Currents, DatedGrid, Forecast } from '@/lib/data/types';
import { allDays, loadDay, loadDepth, loadForecast, loadIndex, loadLand, localDate, type Index } from '@/lib/data/live';
import { MS_TO_KN } from '@/lib/format';
import { REGIONS, type Region, type RegionId } from '@/lib/regions';

export type Loaded = {
  region: Region;
  day: string; // AAAA-MM-DD escolhido
  sst: DatedGrid;
  chl: DatedGrid;
  currents: Currents;
  curSpeed: Grid; // nós
  depth: Grid;
  forecast: Forecast;
  windSpeed: Grid[]; // nós, por hora
  land: GeoJSON.FeatureCollection;
  sources: { sst: string; chl: string; cur: string };
};

/** Preenche buracos isolados da clorofila no mar (onde há temperatura) com a média dos vizinhos. */
function fillGaps(g: Grid, ocean: Grid): Grid {
  // valores abaixo de 0,02 mg/m³ não existem no oceano aberto daqui: são falhas do serviço
  const data = g.data.map((v) => (v < 0.02 ? NaN : v));
  for (let pass = 0; pass < 4; pass++) {
    const prev = data.slice();
    for (let y = 0; y < g.nlat; y++) {
      for (let x = 0; x < g.nlon; x++) {
        const i = y * g.nlon + x;
        if (!Number.isNaN(prev[i])) continue;
        const lat = g.lat0 + ((g.lat1 - g.lat0) * y) / (g.nlat - 1);
        const lon = g.lon0 + ((g.lon1 - g.lon0) * x) / (g.nlon - 1);
        if (Number.isNaN(sample(ocean, lat, lon))) continue; // terra: fica vazio
        let sum = 0;
        let n = 0;
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || xx < 0 || yy >= g.nlat || xx >= g.nlon) continue;
          const v = prev[yy * g.nlon + xx];
          if (!Number.isNaN(v)) {
            sum += Math.log10(v);
            n++;
          }
        }
        if (n >= 2) data[i] = 10 ** (sum / n);
      }
    }
  }
  return { ...g, data };
}

function speed(u: Grid, v: Grid, k: number): Grid {
  const data = new Float32Array(u.data.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.hypot(u.data[i], v.data[i]) * k;
  return { ...u, data };
}

const todayBR = () => localDate(new Date().toISOString());

export function useData(regionId: RegionId) {
  const region = REGIONS[regionId];
  const [index, setIndex] = useState<Index | null>(null);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const chosen = useRef(false); // a pessoa escolheu um dia: não pula para "hoje" sozinho

  // índice e previsão
  useEffect(() => {
    let alive = true;
    setError(null);
    setIndex(null);
    (async () => {
      const ix = await loadIndex(region.base);
      const fc = await loadForecast(ix);
      if (!alive) return;
      setIndex(ix);
      setForecast(fc);
      const days = allDays(ix, fc).map((d) => d.date);
      setDay((cur) => {
        if (cur && chosen.current && days.includes(cur)) return cur;
        const t = ix.mode === 'snapshot' ? ix.today : todayBR();
        if (days.includes(t)) return t;
        const before = days.filter((d) => d <= t);
        return before.length ? before[before.length - 1] : days[0];
      });
    })().catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [attempt, region.base]);

  // dados do dia escolhido
  useEffect(() => {
    if (!index || !forecast || !day || index.base !== region.base) return;
    let alive = true;
    setBusy(true);
    Promise.all([loadDay(index, day), loadDepth(region.base), loadLand(region.base)])
      .then(([d, depth, land]) => {
        if (!alive) return;
        setData({
          region,
          day,
          sst: d.sst,
          chl: { ...fillGaps(d.chl, d.sst), validAt: d.chl.validAt },
          currents: d.cur,
          curSpeed: speed(d.cur.u, d.cur.v, MS_TO_KN),
          depth,
          forecast,
          windSpeed: forecast.u.map((u, i) => speed(u, forecast.v[i], MS_TO_KN)),
          land,
          sources: { sst: d.sst.source, chl: d.chl.source, cur: d.cur.source },
        });
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [index, forecast, day, region]);

  // confere sozinho a cada 15 minutos e quando a página volta a ficar visível
  const check = useCallback(async (): Promise<'novo' | 'igual'> => {
    const ix = await loadIndex(region.base);
    if (index && ix.updatedAt === index.updatedAt) return 'igual';
    setAttempt((a) => a + 1);
    return 'novo';
  }, [index, region.base]);

  useEffect(() => {
    if (index?.mode !== 'live') return;
    const tick = () => document.visibilityState === 'visible' && check().catch(() => {});
    const id = setInterval(tick, 15 * 60e3);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [index, check]);

  const days = useMemo(() => (index ? allDays(index, forecast) : []), [index, forecast]);

  return {
    data,
    error,
    busy,
    index,
    days,
    day,
    chooseDay: (d: string) => {
      chosen.current = true;
      setDay(d);
    },
    retry: () => setAttempt((a) => a + 1),
    refresh: check,
  };
}
