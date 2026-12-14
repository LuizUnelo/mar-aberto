import type { Grid } from '../grid';

/** Uma grade com a data a que o dado se refere. */
export type DatedGrid = Grid & { validAt: string };

/** Previsão por hora: uma grade por instante para cada variável. */
export type Forecast = {
  times: string[]; // ISO UTC
  u: Grid[]; // vento leste, m/s
  v: Grid[]; // vento norte, m/s
  pressure: Grid[]; // hPa
  waveHeight: Grid[]; // m
  wavePeriod: Grid[]; // s
  waveDir: Grid[]; // graus, de onde vem
};

export type Currents = { validAt: string; u: Grid; v: Grid }; // m/s

export type Region = { id: string; name: string; center: [number, number]; zoom: number; available: boolean };

export type Source = { name: string; url: string; credit: string };

/**
 * Contrato da camada de dados. A versão "retrato" lê arquivos fixos;
 * a versão de produção vai ler os blocos gerados pelo worker no R2 com as mesmas assinaturas.
 */
export interface DataSource {
  kind: 'snapshot' | 'live';
  capturedAt: string;
  regions(): Region[];
  sst(): Promise<DatedGrid>;
  chlorophyll(): Promise<DatedGrid>;
  currents(): Promise<Currents>;
  depth(): Promise<Grid>;
  forecast(): Promise<Forecast>;
  land(): Promise<GeoJSON.FeatureCollection>;
  sources(): Source[];
}
