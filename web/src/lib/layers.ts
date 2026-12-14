import type { PaletteName } from './palettes';

export type LayerId = 'sst' | 'chl' | 'cur' | 'wind' | 'waves' | 'pres';

export type LayerDef = {
  id: LayerId;
  name: string;
  short: string;
  unit: string;
  palette: PaletteName;
  log?: boolean;
  /** Faixa inicial da escala de cor. */
  range: [number, number];
  /** Limites do controle de faixa. */
  bounds: [number, number];
  step: number;
  digits: number;
  forecast: boolean; // muda com a hora escolhida
  source: string;
  note: string;
};

export const LAYERS: LayerDef[] = [
  {
    id: 'sst', name: 'Temperatura da superfície', short: 'Temperatura', unit: '°C', palette: 'turbo',
    range: [24.5, 28.2], bounds: [20, 31], step: 0.1, digits: 1, forecast: false,
    source: 'NASA JPL MUR', note: 'Composição sem nuvem, ~1 km. Chega com cerca de 2 dias de atraso.',
  },
  {
    id: 'chl', name: 'Clorofila (cor da água)', short: 'Clorofila', unit: 'mg/m³', palette: 'algae', log: true,
    range: [0.03, 1], bounds: [0.02, 10], step: 0.01, digits: 2, forecast: false,
    source: 'Copernicus Marine', note: 'Sem buraco de nuvem, ~4 km. Valores baixos são água azul; altos, água verde.',
  },
  {
    id: 'cur', name: 'Correntes de superfície', short: 'Correntes', unit: 'nós', palette: 'speed',
    range: [0, 1.4], bounds: [0, 3], step: 0.05, digits: 1, forecast: false,
    source: 'Copernicus Marine', note: 'Modelo oceânico, ~9 km. Setas mostram para onde a água vai.',
  },
  {
    id: 'wind', name: 'Vento a 10 m', short: 'Vento', unit: 'nós', palette: 'thermal',
    range: [0, 28], bounds: [0, 45], step: 1, digits: 0, forecast: true,
    source: 'NOAA GFS', note: 'Previsão de 3 em 3 horas, ~55 km. Setas mostram para onde o vento sopra.',
  },
  {
    id: 'waves', name: 'Ondas (altura significativa)', short: 'Ondas', unit: 'm', palette: 'deep',
    range: [0.5, 3], bounds: [0, 6], step: 0.1, digits: 1, forecast: true,
    source: 'NOAA WaveWatch III', note: 'Previsão de 3 em 3 horas, ~55 km. Setas mostram o sentido de propagação.',
  },
  {
    id: 'pres', name: 'Pressão ao nível do mar', short: 'Pressão', unit: 'hPa', palette: 'balance',
    range: [1008, 1020], bounds: [995, 1030], step: 0.5, digits: 1, forecast: true,
    source: 'NOAA GFS', note: 'Previsão de 3 em 3 horas, ~55 km. Isóbaras a cada 1 hPa; pressão caindo e vento virando para sul anunciam frente fria.',
  },
];

export const layer = (id: LayerId) => LAYERS.find((l) => l.id === id)!;
