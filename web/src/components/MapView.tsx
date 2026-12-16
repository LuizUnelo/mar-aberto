'use client';

import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import { contours, upsample } from '@/lib/grid';
import { arrowIcon, fieldCanvas, linesToGeoJSON } from '@/lib/render';
import { layer, type LayerId } from '@/lib/layers';
import { staticArrowLayer, arrowsFor, depthLabels, EMPTY, scalarField, showIsobars, spotLabel, type MapProps } from './mapLayers';
export type { MapState } from './mapLayers';


const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export default function MapView({ data, state, waypoints, picked, gps, flyTo, onPick, onFail, onView, spots = [] }: MapProps) {
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const ready = useRef(false);
  const markers = useRef<maplibregl.Marker[]>([]);
  const depthMarkers = useRef<maplibregl.Marker[]>([]);
  const spotMarkers = useRef<maplibregl.Marker[]>([]);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  // cria o mapa uma vez
  useEffect(() => {
    if (!el.current) return;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
      container: el.current,
      style: {
        version: 8,
        sources: {},
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': cssVar('--color-map-base') } }],
      },
      bounds: [[data.region.box.west, data.region.box.south], [data.region.box.east, data.region.box.north]],
      fitBoundsOptions: { padding: 16 },
      maxZoom: 12,
      maxBounds: data.region.maxBounds,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      });
    } catch {
      onFail?.(); // sem WebGL: o App troca para o desenho em 2D
      return;
    }
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    let version = 0;
    const emit = () => {
      const c = map.getCanvas();
      onViewRef.current?.({
        width: c.clientWidth,
        height: c.clientHeight,
        version: ++version,
        unproject: (x, y) => {
          const p = map.unproject([x, y]);
          return [p.lng, p.lat];
        },
      });
    };
    map.on('move', emit);
    map.on('resize', emit);
    map.on('load', () => {
      emit();
      map.addSource('isotherms', { type: 'geojson', data: EMPTY });
      map.addLayer({ id: 'isotherms', type: 'line', source: 'isotherms', paint: { 'line-color': '#000000', 'line-opacity': 0.45, 'line-width': 0.8 } });
      map.addSource('depth', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'depth', type: 'line', source: 'depth',
        paint: {
          'line-color': '#ffffff',
          'line-opacity': ['match', ['get', 'level'], 200, 0.6, 1000, 0.4, 0.22],
          'line-width': ['match', ['get', 'level'], 200, 1.3, 1000, 1, 0.6],
          'line-dasharray': [3, 2],
        },
      });
      map.addSource('land', { type: 'geojson', data: EMPTY });
      map.addLayer({ id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': cssVar('--color-land') } });
      map.addSource('isobars', { type: 'geojson', data: EMPTY });
      map.addLayer({ id: 'isobars', type: 'line', source: 'isobars', paint: { 'line-color': cssVar('--color-text'), 'line-opacity': 0.75, 'line-width': ['match', ['%', ['get', 'level'], 4], 0, 1.8, 0.9] } });
      map.addImage('arrow', arrowIcon('#ffffff', '#0b1218'), { pixelRatio: 2 });
      map.addSource('arrows', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'arrows', type: 'symbol', source: 'arrows',
        layout: {
          'icon-image': 'arrow',
          'icon-rotate': ['get', 'dir'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-size': ['interpolate', ['linear'], ['get', 'speed'], 0, 0.45, 1, 0.7, 3, 1.0, 25, 1.0],
        },
      });
      map.addSource('picked', { type: 'geojson', data: EMPTY });
      map.addLayer({ id: 'picked', type: 'circle', source: 'picked', paint: { 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
      map.addSource('gps', { type: 'geojson', data: EMPTY });
      map.addLayer({ id: 'gps-halo', type: 'circle', source: 'gps', paint: { 'circle-radius': 22, 'circle-color': cssVar('--color-gps'), 'circle-opacity': 0.15 } });
      map.addLayer({ id: 'gps', type: 'circle', source: 'gps', paint: { 'circle-radius': 7, 'circle-color': cssVar('--color-gps'), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });

      (map.getSource('land') as GeoJSONSource).setData(data.land);
      const depthGrid = (data.depth.nlat > 200 ? data.depth : upsample(data.depth, 2));
      const depthSets = contours(depthGrid, [50, 100, 200, 500, 1000, 2000, 3000]);
      (map.getSource('depth') as GeoJSONSource).setData(linesToGeoJSON(depthSets));
      depthMarkers.current = depthLabels(depthSets, data.region.box).map((l) => {
        const node = document.createElement('div');
        node.className = 'depth-label';
        node.textContent = l.text;
        return new maplibregl.Marker({ element: node }).setLngLat([l.lon, l.lat]).addTo(map);
      });
      ready.current = true;
      map.fire('salty:ready');
    });

    map.on('click', (e) => onPickRef.current(e.lngLat.lat, e.lngLat.lng));
    return () => {
      ready.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [data]);

  // camadas e sobreposições
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      // fonte "canvas": o MapLibre lê o desenho direto, sem buscar imagem (as páginas publicadas bloqueiam esse fetch)
      const setField = (src: string, id: LayerId | null, opacity: number) => {
        if (map.getLayer(src)) map.removeLayer(src);
        if (map.getSource(src)) map.removeSource(src);
        if (!id) return;
        const def = layer(id);
        const { grid, smooth } = scalarField(data, id, state.hour);
        const [min, max] = state.ranges[id];
        const f = fieldCanvas(grid, { palette: def.palette, min, max, log: def.log }, smooth);
        map.addSource(src, {
          type: 'canvas',
          canvas: f.canvas,
          animate: false,
          coordinates: [[f.west, f.north], [f.east, f.north], [f.east, f.south], [f.west, f.south]],
        });
        const before = src === 'fieldA' && map.getLayer('fieldB') ? 'fieldB' : 'isotherms';
        map.addLayer({ id: src, type: 'raster', source: src, paint: { 'raster-resampling': 'linear', 'raster-fade-duration': 0, 'raster-opacity': opacity } }, before);
      };
      setField('fieldA', state.a, 1);
      setField('fieldB', state.b && state.b !== state.a ? state.b : null, state.opacityB);

      const arrowLayer = staticArrowLayer(state);
      (map.getSource('arrows') as GeoJSONSource).setData(arrowLayer ? arrowsFor(data, arrowLayer, state.hour) : EMPTY);

      const p = upsample(data.forecast.pressure[state.hour], 6);
      const levels = Array.from({ length: 40 }, (_, i) => 1000 + i);
      (map.getSource('isobars') as GeoJSONSource).setData(showIsobars(state) ? linesToGeoJSON(contours(p, levels)) : EMPTY);
      // sobre a camada de pressão (meio claro da paleta) a linha precisa ser escura
      map.setPaintProperty('isobars', 'line-color', state.a === 'pres' ? '#14202b' : cssVar('--color-text'));

      const iso = Array.from({ length: 40 }, (_, i) => 22 + i * 0.5);
      (map.getSource('isotherms') as GeoJSONSource).setData(state.isotherms ? linesToGeoJSON(contours(data.sst, iso)) : EMPTY);

      map.setLayoutProperty('depth', 'visibility', state.depthLines ? 'visible' : 'none');
      depthMarkers.current.forEach((m) => (m.getElement().style.display = state.depthLines ? '' : 'none'));
    };
    if (ready.current) apply();
    else map.once('salty:ready', apply);
  }, [data, state.a, state.b, state.opacityB, state.ranges, state.hour, state.isobars, state.isotherms, state.depthLines]);

  // cores que mudam com o tema
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      map.setPaintProperty('bg', 'background-color', cssVar('--color-map-base'));
      map.setPaintProperty('land', 'fill-color', cssVar('--color-land'));
      map.setPaintProperty('isobars', 'line-color', cssVar('--color-text'));
      map.setPaintProperty('gps', 'circle-color', cssVar('--color-gps'));
      map.setPaintProperty('gps-halo', 'circle-color', cssVar('--color-gps'));
    };
    // espera o atributo data-theme ser aplicado
    const t = setTimeout(() => (ready.current ? apply() : map.once('salty:ready', apply)), 0);
    return () => clearTimeout(t);
  }, [state.theme]);

  // ponto tocado e GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const pt = (c: [number, number] | null): GeoJSON.FeatureCollection =>
        c ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [c[1], c[0]] }, properties: {} }] } : EMPTY;
      (map.getSource('picked') as GeoJSONSource).setData(pt(picked));
      (map.getSource('gps') as GeoJSONSource).setData(pt(gps));
    };
    if (ready.current) apply();
    else map.once('salty:ready', apply);
  }, [picked, gps]);

  // marcadores de waypoint (HTML, para ter número e acessibilidade)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markers.current.forEach((m) => m.remove());
    markers.current = waypoints.map((w, i) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'wp-marker';
      node.setAttribute('aria-label', `Waypoint ${w.name}`);
      node.innerHTML = `<span>${i + 1}</span>`;
      node.addEventListener('click', (e) => {
        e.stopPropagation();
        onPickRef.current(w.lat, w.lon);
      });
      return new maplibregl.Marker({ element: node, anchor: 'bottom' }).setLngLat([w.lon, w.lat]).addTo(map);
    });
  }, [waypoints]);

  // pontos sugeridos para marlim
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    spotMarkers.current.forEach((m) => m.remove());
    spotMarkers.current = spots.map((sp) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = `spot-marker spot-${sp.species}`;
      node.setAttribute('aria-label', `Ponto ${spotLabel(sp)} para marlim-${sp.species}, nota ${sp.score}`);
      node.textContent = spotLabel(sp);
      node.addEventListener('click', (e) => {
        e.stopPropagation();
        onPickRef.current(sp.lat, sp.lon);
      });
      return new maplibregl.Marker({ element: node }).setLngLat([sp.lon, sp.lat]).addTo(map);
    });
  }, [spots]);

  useEffect(() => {
    if (!flyTo || !mapRef.current) return;
    const map = mapRef.current;
    // espera o painel abrir e desconta a largura dele, para o ponto não ficar escondido
    const t = setTimeout(() => {
      const panelW = window.innerWidth >= 768 ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--panel-w')) || 0 : 0;
      const sheetH = window.innerWidth < 768 ? window.innerHeight * 0.45 : 0;
      map.flyTo({ center: flyTo.center, zoom: Math.max(map.getZoom(), 8), padding: { right: panelW, bottom: sheetH, top: 0, left: 0 } });
    }, 60);
    return () => clearTimeout(t);
  }, [flyTo]);

  return (
    <div className="absolute inset-0">
      <div ref={el} style={{ position: 'absolute', inset: 0 }} role="application" aria-label="Mapa do mar com camadas de dados" />
    </div>
  );
}
