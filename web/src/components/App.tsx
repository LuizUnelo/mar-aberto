'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Crosshair, Layers, MapPin, Moon, Sun, Info, RefreshCw, Maximize2, Minimize2, ChevronUp, ChevronDown, Play, Pause, Wind, Ship, X } from 'lucide-react';
import Particles from './Particles';
import { animOf, type AnimKind, type Viewport } from './mapLayers';
import { rankSpots } from '@/lib/marlin';
import MarlinIcon from './MarlinIcon';
import MarlinPanel from './MarlinPanel';
import { localDate, SOURCES } from '@/lib/data/live';
import { initialRegion, REGION_KEY, REGIONS, type RegionId } from '@/lib/regions';
import { LAYERS, layer, type LayerId } from '@/lib/layers';
import { cssGradient } from '@/lib/palettes';
import { dayLabel, hourLabel, num } from '@/lib/format';
import { loadWaypoints, newId, saveWaypoints, MAX_WAYPOINTS, type Conditions, type Waypoint } from '@/lib/waypoints';
import { useData, type Loaded } from './useData';
import { hasWebGL, type MapState } from './mapLayers';
import { Button, MapButton, Panel } from './ui';
import LayerPanel from './LayerPanel';
import PointSheet, { conditionsAt } from './PointSheet';
import WaypointsPanel from './WaypointsPanel';
import CoordPanel from './CoordPanel';

const MapView = dynamic(() => import('./MapView'), { ssr: false });
const MapView2D = dynamic(() => import('./MapView2D'), { ssr: false });

type PanelId = 'layers' | 'point' | 'waypoints' | 'coords' | 'about' | 'marlin' | null;

const initialState: MapState = {
  a: 'sst',
  b: null,
  opacityB: 0.6,
  ranges: Object.fromEntries(LAYERS.map((l) => [l.id, l.range])) as MapState['ranges'],
  hour: 0,
  anim: 'auto',
  isobars: false,
  depthLines: true,
  isotherms: false,
  theme: 'noite',
};

function fieldFor(d: Loaded, id: LayerId, hour: number) {
  if (id === 'sst') return d.sst;
  if (id === 'chl') return d.chl;
  if (id === 'cur') return d.curSpeed;
  if (id === 'wind') return d.windSpeed[hour];
  if (id === 'pres') return d.forecast.pressure[hour];
  return d.forecast.waveHeight[hour];
}

/** "sáb 13/12" para uma data AAAA-MM-DD (meio-dia, para não virar o dia no fuso) */
function dayChip(date: string) {
  const d = new Date(`${date}T15:00:00Z`);
  const wd = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(d).replace('.', '');
  return `${wd} ${dayLabel(d.toISOString())}`;
}

const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso)).replace(',', ' às');

export default function App() {
  const [regionId, setRegionId] = useState<RegionId>('es');
  useEffect(() => setRegionId(initialRegion()), []);
  const { data, error, retry, busy, index, days, day, chooseDay, refresh } = useData(regionId);
  const switchRegion = (r: RegionId) => {
    if (r === regionId) return;
    setRegionId(r);
    setPicked(null);
    setPanel((p) => (p === 'marlin' ? p : null));
    try {
      localStorage.setItem(REGION_KEY, r);
      const u = new URL(window.location.href);
      u.searchParams.set('r', r);
      window.history.replaceState(null, '', u);
    } catch {}
  };
  const [refreshing, setRefreshing] = useState(false);
  const [clean, setClean] = useState(false);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [playing, setPlaying] = useState(false);
  const [animMenu, setAnimMenu] = useState(false);
  const [ais, setAis] = useState(false); // mapa de barcos ao vivo (VesselFinder)
  const [legendOpen, setLegendOpen] = useState(false); // no celular a legenda começa recolhida // mapa livre: esconde barras, legenda e botões
  const [state, setState] = useState<MapState>(initialState);
  const [panel, setPanel] = useState<PanelId>(null);
  const [picked, setPicked] = useState<[number, number] | null>(null);
  const [gps, setGps] = useState<[number, number] | null>(null);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; key: number } | null>(null);
  const [showSpots, setShowSpots] = useState(false);
  const spots = useMemo(() => (data && showSpots ? rankSpots(data) : []), [data, showSpots]);
  const [toastMsg, setToastMsg] = useState<{ text: string; undo?: () => void } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // WebGL quando dá; senão, o desenho em 2D (algumas páginas publicadas não liberam WebGL)
  const [renderer, setRenderer] = useState<'gl' | '2d' | null>(null);
  useEffect(() => setRenderer(hasWebGL() ? 'gl' : '2d'), []);

  useEffect(() => setWaypoints(loadWaypoints()), []);
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(toastTimer.current);
    setToastMsg({ text, undo });
    toastTimer.current = setTimeout(() => setToastMsg(null), undo ? 6000 : 4500);
  }, []);

  const update = (patch: Partial<MapState>) => setState((s) => ({ ...s, ...patch }));
  const persist = (list: Waypoint[]) => {
    setWaypoints(list);
    if (!saveWaypoints(list)) toast('Este navegador não deixa guardar dados. Os waypoints valem só até fechar a página.');
  };

  // horários da previsão no dia escolhido
  const dayHours = useMemo(
    () => (data && day ? data.forecast.times.map((t, i) => ({ t, i })).filter(({ t }) => localDate(t) === day) : []),
    [data, day],
  );
  useEffect(() => {
    if (!dayHours.length) return;
    const noon = dayHours.reduce((b, h) => (Math.abs(new Date(h.t).getUTCHours() - 15) < Math.abs(new Date(b.t).getUTCHours() - 15) ? h : b));
    setState((s) => (dayHours.some((h) => h.i === s.hour) ? s : { ...s, hour: noon.i }));
  }, [dayHours]);

  const doRefresh = async () => {
    setRefreshing(true);
    try {
      const r = await refresh();
      if (index?.mode === 'snapshot') toast('Esta prévia usa um retrato fixo. No site publicado os dados se atualizam a cada 3 horas.');
      else toast(r === 'novo' ? 'Dados novos carregados.' : `Já está com os dados mais recentes (atualizados em ${timeLabel(index!.updatedAt)}). O robô busca novos a cada 3 horas.`);
    } catch {
      toast('Sem conexão para buscar dados novos. Tente de novo em instantes.');
    } finally {
      setRefreshing(false);
    }
  };

  // cada litoral tem a sua escala de temperatura
  useEffect(() => {
    setState((st) => ({ ...st, ranges: { ...st.ranges, sst: REGIONS[regionId].sstRange } }));
  }, [regionId]);

  // horas aparecem quando algo da tela muda de 3 em 3 horas (vento, ondas, pressão)
  const playHours = (() => {
    const an = animOf(state);
    return layer(state.a).forecast || (state.b ? layer(state.b).forecast : false) || state.isobars || an === 'wind' || an === 'waves';
  })();
  // play: avança de 3 em 3 horas, trocando de dia quando precisa
  useEffect(() => {
    if (!playing || !data) return;
    if (!playHours) {
      // camadas diárias (temperatura, clorofila, correntes): avança um dia
      const id = setInterval(() => {
        const k = days.findIndex((x) => x.date === day);
        if (k < 0 || k + 1 >= days.length) setPlaying(false);
        else chooseDay(days[k + 1].date);
      }, 1800);
      return () => clearInterval(id);
    }
    const times = data.forecast.times;
    const id = setInterval(() => {
      setState((s) => {
        const next = s.hour + 1;
        if (next >= times.length) {
          setPlaying(false);
          return s;
        }
        const d = localDate(times[next]);
        if (d !== day) chooseDay(d);
        return { ...s, hour: next };
      });
    }, 1100);
    return () => clearInterval(id);
  }, [playing, data, day, chooseDay, playHours, days]);

  const pickedWaypoint = picked ? waypoints.find((w) => Math.abs(w.lat - picked[0]) < 1e-6 && Math.abs(w.lon - picked[1]) < 1e-6) : undefined;

  const locate = () => {
    if (!('geolocation' in navigator)) return toast('Este aparelho não informa a localização.');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const c: [number, number] = [p.coords.latitude, p.coords.longitude];
        setGps(c);
        setFlyTo({ center: [c[1], c[0]], key: Date.now() });
      },
      () =>
        toast(
          window.self !== window.top
            ? 'Esta prévia não tem acesso à sua localização: o navegador bloqueia dentro de páginas publicadas. No site final o botão funciona.'
            : 'Não foi possível obter sua posição. Verifique a permissão de localização do navegador.',
        ),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  if (error) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="mb-2 text-xl">Não foi possível carregar os dados do mar</h1>
          <p className="mb-4 text-text-muted">{error}</p>
          <div className="flex justify-center gap-2">
            <Button variant="primary" onClick={retry}>
              Tentar de novo
            </Button>
            {regionId !== 'es' && (
              <Button variant="secondary" onClick={() => switchRegion('es')}>
                Voltar para o ES
              </Button>
            )}
          </div>
        </div>
      </main>
    );
  }

  const def = layer(state.a);
  const anim = animOf(state);
  const isForecast = def.forecast || (state.b ? layer(state.b).forecast : false) || state.isobars || anim === 'wind' || anim === 'waves';
  const [lo, hi] = state.ranges[state.a];
  const dataDate = data ? (state.a === 'sst' ? data.sst.validAt : state.a === 'chl' ? data.chl.validAt : state.a === 'cur' ? data.currents.validAt : data.forecast.times[state.hour]) : '';

  return (
    <main className="relative h-dvh overflow-hidden">
      {data && renderer ? (
        renderer === 'gl' ? (
        <MapView
          key={data.region.id}
          onView={setViewport}
          onFail={() => setRenderer('2d')}
          spots={spots}
          data={data}
          state={state}
          waypoints={waypoints}
          picked={picked}
          gps={gps}
          flyTo={flyTo}
          onPick={(lat, lon) => {
            setPicked([lat, lon]);
            setPanel('point');
          }}
        />
        ) : (
        <MapView2D
          key={data.region.id}
          onView={setViewport}
          spots={spots}
          data={data}
          state={state}
          waypoints={waypoints}
          picked={picked}
          gps={gps}
          flyTo={flyTo}
          onPick={(lat, lon) => {
            setPicked([lat, lon]);
            setPanel('point');
          }}
        />
        )
      ) : null}
      {data && <Particles data={data} kind={anim} hour={state.hour} viewport={viewport} dark={state.a === 'cur' || state.a === 'chl'} />}
      {data ? null : (
        <div className="absolute inset-0 grid place-items-center bg-map-base" aria-live="polite">
          <div className="text-center">
            <div className="mx-auto mb-3 h-1 w-40 overflow-hidden rounded-sm bg-surface-raised">
              <div className="h-full w-1/2 animate-pulse bg-accent" />
            </div>
            <p className="text-sm text-text-muted">Carregando temperatura, clorofila, correntes e previsão…</p>
          </div>
        </div>
      )}

      {/* topo */}
      <div className={`pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-nowrap items-center gap-2 md:flex-wrap ${clean ? 'hidden' : ''}`}>
        <div role="radiogroup" aria-label="Litoral" className="glass pointer-events-auto flex h-9 shrink-0 items-center rounded-pill border border-border p-0.5 md:h-10">
          {(['es', 'rj'] as RegionId[]).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={regionId === r}
              title={REGIONS[r].name}
              onClick={() => switchRegion(r)}
              className={`h-full rounded-pill px-2.5 text-[13px] font-bold md:px-3.5 md:text-sm ${regionId === r ? 'bg-accent text-on-accent' : 'text-text-muted'}`}
            >
              {REGIONS[r].short}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            // liga e desliga os pontos; ao ligar, abre a lista; ao desligar, fecha
            const on = !showSpots;
            setShowSpots(on);
            if (on) setPanel('marlin');
            else if (panel === 'marlin') setPanel(null);
          }}
          aria-pressed={showSpots}
          title={showSpots ? 'Ocultar pontos de marlim' : 'Mostrar pontos de marlim'}
          className={`pointer-events-auto flex h-9 shrink-0 items-center gap-1 rounded-pill border-2 px-2.5 text-[13px] font-bold shadow-card md:h-10 md:gap-1.5 md:px-3.5 md:text-sm ${
            showSpots ? 'border-white text-white' : 'glass border-border text-text'
          }`}
          style={showSpots ? { background: '#1f6fe5' } : undefined}
        >
          <MarlinIcon size={22} /> Marlim
          <span
            aria-hidden
            className={`ml-0.5 hidden rounded-pill px-1.5 py-0.5 text-[10px] font-extrabold md:inline ${showSpots ? 'bg-white text-[#1f6fe5]' : 'bg-surface-raised text-text-muted'}`}
          >
            {showSpots ? 'LIGADO' : 'DESLIGADO'}
          </span>
          <span aria-hidden className={`size-2 rounded-full md:hidden ${showSpots ? 'bg-white' : 'bg-text-muted'}`} />
        </button>
        <div className="no-scrollbar pointer-events-auto flex min-w-0 flex-1 gap-1.5 overflow-x-auto md:max-w-full md:flex-none" role="radiogroup" aria-label="Camada principal">
          {LAYERS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={state.a === l.id}
              onClick={() => update({ a: l.id, b: state.b === l.id ? null : state.b })}
              className={`h-9 shrink-0 rounded-pill border px-3 text-[13px] font-semibold md:h-10 md:px-3.5 md:text-sm ${state.a === l.id ? 'border-transparent bg-accent text-on-accent' : 'glass border-border'}`}
            >
              {l.short}
              {l.forecast ? <span className="hidden md:inline"> · previsão</span> : ''}
            </button>
          ))}
        </div>

      </div>

      {/* botões do mapa */}
      {clean ? (
        <button
          type="button"
          onClick={() => setClean(false)}
          aria-label="Mostrar informações"
          className="glass absolute right-3 top-3 z-20 flex h-9 items-center gap-1.5 rounded-pill border border-border px-3 text-[13px] font-semibold md:h-10 md:text-sm"
        >
          <Minimize2 size={16} aria-hidden /> {def.short}
          {day ? ` · ${dayChip(day)}` : ''}
        </button>
      ) : null}
      <div className={`absolute right-3 top-[3.75rem] z-10 flex flex-col gap-2 md:top-[7.5rem] md:gap-2.5 xl:top-16 ${clean ? 'hidden' : ''}`}>
        <MapButton
          label="Mapa livre: esconder informações"
          onClick={() => {
            setClean(true);
            setPanel(null);
          }}
        >
          <Maximize2 size={22} />
        </MapButton>
        <div className="relative">
          <MapButton label="Animação e camadas extras" active={animMenu || !!anim} onClick={() => setAnimMenu((m) => !m)}>
            <Wind size={22} />
          </MapButton>
          {animMenu && (
            <div className="glass absolute right-full top-0 mr-2 w-56 rounded-md border border-border p-3 text-sm shadow-card">
              <div className="mb-1.5 text-xs font-semibold text-text-muted">Animação por cima do mapa</div>
              {(
                [
                  ['auto', 'Automática'],
                  ['wind', 'Vento'],
                  ['waves', 'Ondas'],
                  ['cur', 'Correntes'],
                  ['off', 'Desligada'],
                ] as [MapState['anim'], string][]
              ).map(([k, label]) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 py-1">
                  <input type="radio" name="anim" checked={state.anim === k} onChange={() => update({ anim: k })} className="accent-[var(--color-accent)]" />
                  {label}
                  {k === 'auto' && <span className="text-xs text-text-muted">(segue a camada)</span>}
                </label>
              ))}
              <div className="mt-2 border-t border-border pt-2">
                <label className="flex cursor-pointer items-center gap-2 py-1">
                  <input type="checkbox" checked={state.isobars} onChange={(e) => update({ isobars: e.target.checked })} className="accent-[var(--color-accent)]" />
                  Linhas de pressão (isóbaras)
                </label>
                <label className="flex cursor-pointer items-center gap-2 py-1">
                  <input type="checkbox" checked={state.depthLines} onChange={(e) => update({ depthLines: e.target.checked })} className="accent-[var(--color-accent)]" />
                  Linhas de profundidade
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAnimMenu(false);
                    setPanel('layers');
                  }}
                  className="mt-1 text-left text-xs font-semibold text-accent"
                >
                  Misturar duas camadas de cor…
                </button>
              </div>
            </div>
          )}
        </div>
        <MapButton label="Barcos ao vivo (AIS)" active={ais} onClick={() => setAis(true)}>
          <Ship size={22} />
        </MapButton>
        <MapButton label="Camadas" active={panel === 'layers'} onClick={() => setPanel(panel === 'layers' ? null : 'layers')}>
          <Layers size={22} />
        </MapButton>
        <MapButton label="Waypoints" active={panel === 'waypoints'} onClick={() => setPanel(panel === 'waypoints' ? null : 'waypoints')}>
          <MapPin size={22} />
        </MapButton>
        <MapButton label="Centralizar na minha posição" active={!!gps} onClick={locate}>
          <Crosshair size={22} />
        </MapButton>
        <MapButton label={state.theme === 'noite' ? 'Tema sol (alto contraste)' : 'Tema noite'} onClick={() => update({ theme: state.theme === 'noite' ? 'sol' : 'noite' })}>
          {state.theme === 'noite' ? <Sun size={22} /> : <Moon size={22} />}
        </MapButton>
      </div>

      {/* dia e, nas camadas de previsão, hora */}
      {data && panel !== 'point' && !clean && (
        <div className="absolute inset-x-0 bottom-2 z-10 flex flex-col gap-1.5 md:bottom-3 md:gap-2 md:right-[var(--panel-w,0px)]">
          <div className="px-3">
        <div className="glass w-52 rounded-md border border-border px-2.5 py-2 text-[11px] md:w-60 md:px-3 md:py-2.5 md:text-xs">
          <button
            type="button"
            onClick={() => setLegendOpen((o) => !o)}
            aria-expanded={legendOpen}
            className="flex w-full items-center justify-between gap-2 text-left md:pointer-events-none"
          >
            <span className="font-semibold">
              {def.short} · {def.unit}
            </span>
            <span className="flex items-center gap-1 text-text-muted">
              {def.forecast ? hourLabel(dataDate) : dayLabel(dataDate)}
              <span className="md:hidden">{legendOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}</span>
            </span>
          </button>
          <div className="my-1 h-2 rounded-sm md:my-1.5 md:h-2.5" style={{ background: cssGradient(def.palette) }} />
          <div className="tabular flex justify-between text-text-muted">
            <span>{num(lo, def.digits)}</span>
            <span>{num(hi, def.digits)}</span>
          </div>
          <div className={`${legendOpen ? '' : 'hidden'} md:block`}>
          {!def.forecast && (
            <div className="mt-1.5 text-text-muted">
              {state.a === 'sst' ? data.sources.sst : state.a === 'chl' ? data.sources.chl : data.sources.cur}
              {(state.a === 'sst' ? data.sources.sst : state.a === 'chl' ? data.sources.chl : data.sources.cur) !== 'sem dado' && localDate(dataDate) !== data.day && <span className="text-warning"> · o mais recente que há para {dayChip(data.day)}</span>}
            </div>
          )}
          {index && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
              <button type="button" onClick={() => setPanel('about')} className={`flex items-center gap-1 text-left ${index.mode === 'snapshot' ? 'font-bold text-warning' : 'text-text-muted'}`}>
                <Info size={13} aria-hidden className="shrink-0" />
                {index.mode === 'snapshot' ? 'Prévia: retrato fixo' : `Atualizado ${timeLabel(index.updatedAt)}`}
              </button>
              <button
                type="button"
                onClick={doRefresh}
                disabled={refreshing}
                className="flex shrink-0 items-center gap-1 rounded-pill bg-accent px-2.5 py-1 font-bold text-on-accent disabled:opacity-60"
              >
                <RefreshCw size={13} aria-hidden className={refreshing || busy ? 'animate-spin' : ''} /> Atualizar
              </button>
            </div>
          )}
          </div>
        </div>
          </div>
          {isForecast &&
            (dayHours.length ? (
              <div className="no-scrollbar flex gap-2 overflow-x-auto px-3" role="listbox" aria-label="Hora da previsão">
                {dayHours.map(({ t, i }) => (
                  <button
                    key={t}
                    type="button"
                    role="option"
                    aria-selected={i === state.hour}
                    onClick={() => update({ hour: i })}
                    className={`h-8 shrink-0 rounded-pill border px-2.5 text-[13px] md:h-9 md:px-3 md:text-sm ${i === state.hour ? 'border-transparent bg-accent font-bold text-on-accent' : 'glass border-border'}`}
                  >
                    {hourLabel(t).split(' ')[1]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-3">
                <span className="glass inline-block rounded-md border border-border px-3 py-1.5 text-sm">
                  Vento, ondas e pressão começam em {hourLabel(data.forecast.times[0])}. Mostrando o primeiro horário.
                </span>
              </div>
            ))}
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 pb-1" role="listbox" aria-label="Dia">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pausar' : isForecast ? 'Tocar a previsão de 3 em 3 horas' : 'Tocar dia a dia'}
              title={isForecast ? 'Avança de 3 em 3 horas' : 'Avança dia a dia'}
              className="flex h-10 shrink-0 flex-col items-center justify-center rounded-md bg-accent px-3 leading-tight text-on-accent md:h-11"
            >
              {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
              <span className="text-[10px] font-semibold uppercase">{playing ? 'pausar' : isForecast ? 'horas' : 'dias'}</span>
            </button>
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                role="option"
                aria-selected={d.date === day}
                onClick={() => chooseDay(d.date)}
                className={`flex h-10 shrink-0 flex-col items-center justify-center rounded-md border px-2.5 leading-tight md:h-11 md:px-3 ${
                  d.date === day ? 'border-transparent bg-accent text-on-accent' : 'glass border-border'
                }`}
              >
                <span className="text-[13px] font-bold md:text-sm">{dayChip(d.date)}</span>
                <span className={`text-[10px] font-semibold uppercase ${d.date === day ? '' : d.kind === 'satélite' ? 'text-success' : 'text-text-muted'}`}>
                  {d.kind === 'satélite' ? 'satélite' : 'previsão'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {data && ((state.a === 'chl' && data.sources.chl === 'sem dado') || (state.a === 'cur' && data.sources.cur === 'sem dado')) && (
        <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center p-6">
          <div className="glass max-w-sm rounded-md border border-border p-4 text-center text-sm">
            <strong className="mb-1 block text-base">{state.a === 'chl' ? 'Clorofila' : 'Correntes'} ainda sem dados</strong>
            Esta camada vem do Copernicus Marine e entra assim que a conta for ligada ao robô de atualização. Temperatura, vento, ondas e pressão já estão
            atualizados.
          </div>
        </div>
      )}

      {/* rodapé de créditos */}
      <button type="button" onClick={() => setPanel('about')} data-clean={clean} className="absolute bottom-0 left-0 z-0 hidden md:block data-[clean=true]:hidden px-2 py-0.5 text-[10px] text-text-muted opacity-80">
        Dados: NASA, NOAA, Copernicus Marine (UE)
      </button>

      {data && panel === 'layers' && <LayerPanel state={state} onChange={update} fieldOf={(id) => fieldFor(data, id, state.hour)} onClose={() => setPanel(null)} />}

      {data && panel === 'point' && picked && (
        <PointSheet
          data={data}
          lat={picked[0]}
          lon={picked[1]}
          hour={state.hour}
          gps={gps}
          waypointName={pickedWaypoint?.name}
          onHour={(h) => update({ hour: h })}
          onClose={() => {
            setPanel(null);
            setPicked(null);
          }}
          onSave={(c: Conditions) => {
            if (pickedWaypoint) {
              persist(waypoints.map((w) => (w.id === pickedWaypoint.id ? { ...w, conditions: c } : w)));
              toast('Condições do waypoint atualizadas.');
              return;
            }
            if (waypoints.length >= MAX_WAYPOINTS) return toast(`Limite de ${MAX_WAYPOINTS} waypoints.`);
            const w: Waypoint = { id: newId(), name: `Ponto ${waypoints.length + 1}`, lat: picked[0], lon: picked[1], createdAt: new Date().toISOString(), conditions: c };
            persist([...waypoints, w]);
            toast(`${w.name} salvo. Renomeie na lista de waypoints.`);
          }}
        />
      )}

      {data && panel === 'marlin' && (
        <MarlinPanel
          spots={spots}
          dataDate={data.sst.validAt}
          day={dayChip(data.day)}
          basis={data.sources.chl === 'sem dado' ? `${data.sources.sst}; ainda sem clorofila, então pesa só temperatura, fundo e corrente` : data.sources.sst}
          onClose={() => setPanel(null)}
          onGo={(sp) => {
            setPicked([sp.lat, sp.lon]);
            setFlyTo({ center: [sp.lon, sp.lat], key: Date.now() });
            setPanel('point');
          }}
        />
      )}

      {panel === 'waypoints' && (
        <WaypointsPanel
          list={waypoints}
          gps={gps}
          toast={toast}
          onClose={() => setPanel(null)}
          onAddByCoords={() => setPanel('coords')}
          onOpen={(w) => {
            setPicked([w.lat, w.lon]);
            setFlyTo({ center: [w.lon, w.lat], key: Date.now() });
            setPanel('point');
          }}
          onRename={(id, name) => persist(waypoints.map((w) => (w.id === id ? { ...w, name } : w)))}
          onDelete={(w) => {
            const before = waypoints;
            persist(waypoints.filter((x) => x.id !== w.id));
            toast(`${w.name} apagado.`, () => persist(before));
          }}
          onImport={(pts) => {
            const room = MAX_WAYPOINTS - waypoints.length;
            const add = pts.slice(0, room).map((p) => ({
              id: newId(),
              ...p,
              createdAt: new Date().toISOString(),
              conditions: data ? conditionsAt(data, p.lat, p.lon) : { dataDate: '' },
            }));
            persist([...waypoints, ...add]);
            toast(`${add.length} waypoints importados${add.length < pts.length ? ` (limite de ${MAX_WAYPOINTS})` : ''}.`);
          }}
        />
      )}

      {panel === 'coords' && (
        <CoordPanel
          onClose={() => setPanel('waypoints')}
          onCreate={(name, lat, lon) => {
            const w: Waypoint = { id: newId(), name, lat, lon, createdAt: new Date().toISOString(), conditions: data ? conditionsAt(data, lat, lon) : { dataDate: '' } };
            persist([...waypoints, w]);
            setPicked([lat, lon]);
            setFlyTo({ center: [lon, lat], key: Date.now() });
            setPanel('point');
            toast(`${name} criado.`);
          }}
        />
      )}

      {panel === 'about' && (
        <Panel title="Sobre os dados" onClose={() => setPanel(null)} labelledBy="about-title">
          {index?.mode === 'snapshot' ? (
            <p className="mb-3 rounded-md p-3 text-sm" style={{ background: 'color-mix(in srgb, var(--color-warning) 14%, var(--color-surface))' }}>
              <strong>Esta é uma prévia.</strong> Os dados são reais, mas de um retrato fixo. No site publicado eles se atualizam sozinhos a cada 3 horas.
            </p>
          ) : (
            index && (
              <p className="mb-3 text-sm">
                Dados atualizados em <strong>{timeLabel(index.updatedAt)}</strong>. Um robô busca tudo de novo a cada 3 horas. Os dias marcados
                como <strong>satélite</strong> são observação; os de <strong>previsão</strong> vêm de modelos numéricos e mudam a cada atualização.
              </p>
            )
          )}
          <p className="mb-4 text-sm text-text-muted">
            Ferramenta de planejamento. Não substitui carta náutica, previsão oficial da Marinha nem o bom senso a bordo.
          </p>
          <ul className="space-y-3 text-sm">
            {SOURCES.map((s) => (
              <li key={s.name}>
                <div className="font-semibold">{s.name}</div>
                <div className="text-text-muted">{s.credit}</div>
                <a className="text-accent underline" href={s.url} target="_blank" rel="noreferrer">
                  {s.url.replace('https://', '')}
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {toastMsg && (
        <div role="status" className={`absolute inset-x-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-md bg-surface-raised px-4 py-3 text-sm shadow-pop ${panel ? 'top-3' : 'bottom-32'}`}>
          <span className="flex-1">{toastMsg.text}</span>
          {toastMsg.undo && (
            <button
              type="button"
              className="font-bold text-accent"
              onClick={() => {
                toastMsg.undo!();
                setToastMsg(null);
              }}
            >
              Desfazer
            </button>
          )}
        </div>
      )}
      {ais && (
        <div className="fixed inset-0 z-40 flex flex-col bg-bg" role="dialog" aria-label="Barcos ao vivo (AIS)">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <div className="min-w-0">
              <div className="font-bold">Barcos ao vivo (AIS) · {REGIONS[regionId].short}</div>
              <div className="truncate text-xs text-text-muted">Mapa do VesselFinder. Toque num barco para ver nome e tipo. Cobertura boa perto da costa; muitas lanchas não têm AIS.</div>
            </div>
            <button type="button" onClick={() => setAis(false)} className="flex shrink-0 items-center gap-1 rounded-pill bg-accent px-3 py-1.5 text-sm font-bold text-on-accent">
              <X size={16} aria-hidden /> Voltar ao mapa
            </button>
          </div>
          <iframe title="Mapa de barcos (VesselFinder)" src={`./ais.html?r=${regionId}`} className="min-h-0 flex-1 border-0" />
        </div>
      )}
    </main>
  );
}
