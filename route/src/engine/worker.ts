/** Everything heavy runs here, off the main thread, so the map never stutters. */
import { gunzip, readPack } from './pack.ts';
import { City } from './city.ts';
import { Planner } from './plan.ts';
import { Places } from './places.ts';

let city: City, planner: Planner, places: Places | null = null;
const api: Record<string, (...a: any[]) => any> = {
  async init(buf: ArrayBuffer) {
    city = new City(readPack(await gunzip(buf))); planner = new Planner(city); places = null;
    return { id: city.meta.id, city: city.meta.city, tz: city.meta.tz, box: city.meta.box, dates: city.meta.dates, feed: city.meta.feed, routes: city.routes, docks: city.docks, sources: city.meta.sources, stats: { nodes: city.nN, edges: city.nE, stops: city.nS, trips: city.nT, patterns: city.nP }, stations: city.meta.stations };
  },
  async places(buf: ArrayBuffer) { places = new Places(city, readPack(await gunzip(buf))); return places.name.length; },
  search: (q: string, near: any) => places?.search(q, near) ?? [],
  nameAt: (p: any) => places?.nameAt(p) ?? 'Dropped pin',
  day: (iso: string) => { planner.setDay(iso); return { exact: planner.day.exact }; },
  plan: (r: any) => planner.plan(r), analyse: (id: string) => planner.analyse(id), rebuild: (id: string, b?: number, a?: number) => planner.rebuild(id, b, a),
  onward: (r: any, ab?: any) => planner.onward(r, ab), times: (l: any) => planner.times(l),
  docks: (live: any) => { planner.setDocks(live); },
  delays: (list: [string, { at: number; late: number }[]][]) => { const m = new Map(); let hit = 0; for (const [id, d] of list) { const t = city.tripByName(id); if (t !== undefined) { m.set(t, d); hit++; } } planner.setDelays(m); return hit; },
  delayTrip: (trip: number, list: { at: number; late: number }[] | null) => { const m = new Map(planner.delays); if (list) m.set(trip, list); else m.delete(trip); planner.setDelays(m); },
  closures: (list: { stop: string; from: number; to: number }[]) => { const ix = new Map<string, number>(city.meta.stops.id.map((x: string, i: number) => [x, i])); planner.closures = list.flatMap(c => { const s = ix.get(c.stop); return s === undefined ? [] : [{ ...c, stop: s }]; }); return planner.closures.length; },
  clearDelays: () => { if (planner.delays.size) planner.setDelays(new Map()); },
  vehicles: (secs: number) => planner.day ? planner.vehicles(secs).map(v => [v.trip, v.route, v.lat, v.lon, v.brg, v.late]) : [],
  /** Match a live prediction to a place in the timetable: trip id -> stop position, scheduled second. */
  trips: (ids: string[]) => ids.map(id => { const t = city.tripByName(id); if (t === undefined) return null; const p = city.tPat[t]!, o = city.pOff[p]!, n = city.pOff[p + 1]! - o, q = city.patProf[p]! + city.tProf[t]!, f = city.profOff[q]!; let x = city.tStart[t]!; const at = [x]; for (let i = 1; i < n; i++) { x += city.run[f + i - 1]!; at.push(x); x += city.dwell[f + i - 1]!; } return { trip: t, route: city.pRoute[p]!, stops: Array.from(city.pStops.subarray(o, o + n), s => city.meta.stops.id[s]), at }; }),
  shape: (pat: number) => Array.from(city.shapes[city.pShape[pat]!]!),
  lines: () => { const seen = new Set<number>(), out: any[] = []; for (let p = 0; p < city.nP; p++) { const r = city.routes[city.pRoute[p]!]!; if (r.kind === 'ferry' || r.kind === 'bus' && !(city.meta.id === 'boston' && /^SL/.test(r.short)) || seen.has(city.pShape[p]!)) continue; seen.add(city.pShape[p]!); out.push({ route: city.pRoute[p], kind: r.kind, pts: Array.from(city.shapes[city.pShape[p]!]!) }); } return out; },
};
self.onmessage = async (e: MessageEvent) => {
  const { id, fn, args } = e.data;
  try { (self as any).postMessage({ id, ok: await api[fn]!(...args) }); } catch (x: any) { (self as any).postMessage({ id, err: String(x?.stack ?? x) }); }
};
