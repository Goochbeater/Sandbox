/** Map style. Streets are neutral on purpose: the only strong colours on the map belong to transit lines. You are ink. */
import type { StyleSpecification } from 'maplibre-gl';
export interface Look { land: string; park: string; wood: string; campus: string; water: string; building: string; road: string; major: string; motor: string; casing: string; path: string; rail: string; label: string; faint: string; halo: string; waterLabel: string; ink: string; paper: string }
export const LOOK: Record<'light' | 'dark', Look> = {
  light: { land: '#f0f1ef', park: '#d5e4ca', wood: '#c8dabd', campus: '#e8e8e4', water: '#b9d6e8', building: '#e3e4e1', road: '#ffffff', major: '#ffffff', motor: '#dcdedb', casing: '#d3d6d3', path: '#a9b0a8', rail: '#c2c6c7', label: '#4d545b', faint: '#7c838a', halo: '#f7f8f6', waterLabel: '#5b86a0', ink: '#14171a', paper: '#ffffff' },
  dark: { land: '#1b1e21', park: '#20301f', wood: '#1f2f20', campus: '#202428', water: '#0f2433', building: '#25292d', road: '#33383d', major: '#3f454b', motor: '#2a2e32', casing: '#15171a', path: '#5b625e', rail: '#3b4045', label: '#b3bac1', faint: '#838b93', halo: '#17191c', waterLabel: '#5c8ba8', ink: '#f4f6f7', paper: '#1c1f22' },
};
const F = ['Barlow Semi Condensed'], FB = ['Barlow Semi Condensed Bold'];
const w = (...s: number[]): any => ['interpolate', ['exponential', 1.55], ['zoom'], ...s];
const cls = (...c: string[]): any => ['match', ['get', 'class'], c, true, false];
export function mapStyle(k: Look, attribution: string, city: string): StyleSpecification {
  const line = (id: string, filter: any, color: string, width: any, extra: any = {}, min = 0): any => ({ id, type: 'line', source: 'base', 'source-layer': 'transportation', filter, minzoom: min, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, ...extra } });
  const small = cls('minor', 'service'), mid = cls('tertiary', 'secondary'), big = cls('primary', 'trunk'), mot = cls('motorway');
  const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as any;
  return {
    version: 8, sources: { base: { type: 'vector', tiles: [`pack://${city}/{z}/{x}/{y}`], minzoom: 9, maxzoom: 14, attribution }, lines: empty, alts: empty, trip: empty, calls: empty, cars: empty, docks: empty },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': k.land } },
      { id: 'campus', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: cls('university', 'college', 'hospital', 'school', 'stadium'), paint: { 'fill-color': k.campus } },
      { id: 'grass', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: cls('grass', 'wood', 'wetland'), paint: { 'fill-color': ['match', ['get', 'class'], 'wood', k.wood, k.park], 'fill-antialias': false } },
      { id: 'park', type: 'fill', source: 'base', 'source-layer': 'park', paint: { 'fill-color': k.park, 'fill-opacity': 0.75 } },
      { id: 'cemetery', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: cls('cemetery', 'pitch'), paint: { 'fill-color': k.park, 'fill-opacity': 0.7 } },
      { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': k.water } },
      { id: 'stream', type: 'line', source: 'base', 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': k.water, 'line-width': w(11, 0.6, 16, 4) } },
      { id: 'runway', type: 'line', source: 'base', 'source-layer': 'aeroway', filter: cls('runway', 'taxiway'), paint: { 'line-color': k.motor, 'line-width': w(11, 1.2, 16, 26) } },
      { id: 'building', type: 'fill', source: 'base', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': k.building, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 1] } },
      line('path', ['all', cls('path'), ['!=', ['get', 'subclass'], 'steps']], k.path, w(13, 0.6, 17, 2.2), { 'line-dasharray': [2.2, 1.6] }, 13.4),
      line('rail', cls('rail', 'transit'), k.rail, w(11, 0.6, 17, 2.4)),
      line('c-small', small, k.casing, w(12.5, 0.4, 14, 3.4, 17, 17, 19, 46), {}, 13),
      line('c-mid', mid, k.casing, w(10, 0.8, 13, 4.4, 17, 24, 19, 58)), line('c-big', big, k.casing, w(9, 1, 13, 5.8, 17, 29, 19, 66)), line('c-mot', mot, k.casing, w(8, 1.2, 13, 6.4, 17, 31, 19, 68)),
      line('r-small', small, k.road, w(12.5, 0.3, 14, 2.4, 17, 14.5, 19, 42), {}, 12.5), line('r-mot', mot, k.motor, w(8, 0.8, 13, 4.8, 17, 27, 19, 62)),
      line('r-mid', mid, k.road, w(10, 0.5, 13, 3.2, 17, 21, 19, 54)), line('r-big', big, k.major, w(9, 0.6, 13, 4.4, 17, 26, 19, 62)),
      { id: 'block3d', type: 'fill-extrusion', source: 'base', 'source-layer': 'building', minzoom: 15, layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': k.building, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-opacity': 0.72 } },
      { id: 'net', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(10, 1.1, 14, 2.6, 17, 5), 'line-opacity': ['match', ['get', 'kind'], 'rail', 0.22, 0.5] } },
      { id: 'street-name', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 12.6, filter: ['!', cls('path', 'rail', 'transit', 'ferry')], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': F, 'text-size': w(13, 10.5, 17, 14.5), 'symbol-spacing': 320, 'text-letter-spacing': 0.01 }, paint: { 'text-color': k.label, 'text-halo-color': k.halo, 'text-halo-width': 1.4 } },
      { id: 'path-name', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 14.2, filter: cls('path'), layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': F, 'text-size': 11.5 }, paint: { 'text-color': k.faint, 'text-halo-color': k.halo, 'text-halo-width': 1.3 } },
      { id: 'water-name', type: 'symbol', source: 'base', 'source-layer': 'water_name', layout: { 'symbol-placement': 'point', 'text-field': ['get', 'name'], 'text-font': F, 'text-size': 13, 'text-max-width': 6 }, paint: { 'text-color': k.waterLabel, 'text-halo-color': k.water, 'text-halo-width': 1 } },
      { id: 'alt', type: 'line', source: 'alts', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.faint, 'line-width': w(10, 2, 15, 4.5), 'line-opacity': 0.55 } },
      { id: 'trip-case', type: 'line', source: 'trip', filter: ['!=', ['get', 'k'], 'walk'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.paper, 'line-width': w(10, 6, 14, 10.5, 17, 16) } },
      { id: 'trip-walk', type: 'line', source: 'trip', filter: ['match', ['get', 'k'], ['walk', 'push'], true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.ink, 'line-width': w(10, 3, 14, 5, 17, 7), 'line-dasharray': [0.01, 1.7] } },
      { id: 'trip-ride', type: 'line', source: 'trip', filter: ['==', ['get', 'k'], 'ride'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.ink, 'line-width': w(10, 3.2, 14, 6, 17, 9.5) } },
      { id: 'trip-line', type: 'line', source: 'trip', filter: ['==', ['get', 'k'], 'transit'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(10, 3.8, 14, 7, 17, 11) } },
      { id: 'calls', type: 'circle', source: 'calls', minzoom: 11.5, paint: { 'circle-radius': w(11.5, 1.6, 14, 3.4, 17, 6), 'circle-color': k.paper, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': w(12, 1, 16, 2.4) } },
      { id: 'call-name', type: 'symbol', source: 'calls', minzoom: 14, layout: { 'text-field': ['get', 'name'], 'text-font': F, 'text-size': 12, 'text-anchor': 'left', 'text-offset': [0.8, 0], 'text-max-width': 9 }, paint: { 'text-color': k.label, 'text-halo-color': k.halo, 'text-halo-width': 1.6 } },
      { id: 'place', type: 'symbol', source: 'base', 'source-layer': 'place', filter: ['match', ['get', 'class'], ['city', 'town', 'suburb', 'neighbourhood', 'village', 'quarter'], true, false], maxzoom: 15.5, layout: { 'text-field': ['get', 'name'], 'text-font': FB, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'class'], ['city'], 15, 11.5], 14, ['match', ['get', 'class'], ['city', 'town'], 18, 13]], 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20] }, paint: { 'text-color': k.label, 'text-halo-color': k.halo, 'text-halo-width': 1.6, 'text-opacity': 0.9 } },
      { id: 'docks', type: 'circle', source: 'docks', minzoom: 13, paint: { 'circle-radius': w(13, 2.4, 17, 7), 'circle-color': ['case', ['>', ['get', 'bikes'], 0], k.ink, k.paper], 'circle-stroke-color': k.ink, 'circle-stroke-width': 1.4 } },
      { id: 'cars', type: 'circle', source: 'cars', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'on'], 5, 2], 13, ['case', ['get', 'on'], 8, 3.6], 16, ['case', ['get', 'on'], 13, 9]], 'circle-color': ['get', 'color'], 'circle-stroke-color': k.paper, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 1.8], 'circle-opacity': ['case', ['get', 'dim'], 0.35, 1], 'circle-stroke-opacity': ['case', ['get', 'dim'], 0.35, 1] } },
      { id: 'car-name', type: 'symbol', source: 'cars', minzoom: 13.6, filter: ['!', ['get', 'dim']], layout: { 'text-field': ['get', 'name'], 'text-font': FB, 'text-size': ['interpolate', ['linear'], ['zoom'], 13.6, 8.5, 16, 12], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': ['get', 'text'] } },
    ],
  };
}
