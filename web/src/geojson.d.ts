import type * as G from 'geojson';

declare global {
  namespace GeoJSON {
    type FeatureCollection = G.FeatureCollection;
    type Feature = G.Feature;
  }
}
