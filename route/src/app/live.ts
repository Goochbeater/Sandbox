/**
 * Live data, one source per city, straight from the agencies to the device. If it cannot be reached the app says so
 * and runs on the timetable.
 *
 * Boston: MBTA V3 API and Bluebikes GBFS. Both allow any web page to read them.
 * Seattle: King County Metro's open GTFS-realtime files, which browsers may not read from another site, so the Android
 * shell and serve.mjs pass them through at live/kcm/. Link and other Sound Transit vehicles come from OneBusAway.
 */
import { cityNow } from './time.ts';
import { readAlerts, readTrips, readVehicles } from './gtfsrt.ts';
export interface LiveCar { id: string; route: string; trip: string; lat: number; lon: number }
export interface TripPlace { trip: number; route: number; stops: string[]; at: number[] }
export type Match = (ids: string[]) => Promise<(TripPlace | null)[]>;
export type DelayList = [string, { at: number; late: number }[]][];
export interface Feed { vehicles(): Promise<LiveCar[]>; delays(routes: string[], match: Match): Promise<DelayList>; docks?(): Promise<Record<string, any>>; alerts(routes: string[]): Promise<string[]>; closures(): Promise<Closure[]> }
/** A stop nobody can use for a while. Times are Unix seconds; 0 means open-ended. */
export interface Closure { stop: string; from: number; to: number }

async function grab(url: string, ms = 12000): Promise<Response> { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; } finally { clearTimeout(t); } }
const json = async (url: string) => (await grab(url)).json(), bytes = async (url: string) => new Uint8Array(await (await grab(url)).arrayBuffer());
const q = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

export interface Prediction { trip: string; canceled: boolean; stops: { stop: string; when: number }[] }
/** Turn predictions into seconds late at each stop of each trip we know from the timetable. */
export async function delaysFrom(list: Prediction[], match: Match, nowMs = Date.now()): Promise<DelayList> {
  const places = await match(list.map(p => p.trip)), out: DelayList = [], zero = nowMs - cityNow(nowMs).secs * 1000;
  list.forEach((p, i) => {
    const pl = places[i]; if (!pl) return; if (p.canceled) return void out.push([p.trip, [{ at: 0, late: 36000 }]]);
    const d: { at: number; late: number }[] = []; let from = 0;
    for (const s of p.stops) { const k = pl.stops.indexOf(s.stop, from); if (k < 0 || !s.when) continue; from = k; let late = (s.when - zero) / 1000 - pl.at[k]!; if (late < -43200) late += 86400; if (late > 43200) late -= 86400; if (Math.abs(late) < 7200) d.push({ at: k, late: Math.round(late) }); }
    if (d.length) out.push([p.trip, d]);
  });
  return out;
}
export function fromMbta(data: any[]): Prediction[] {
  const by = new Map<string, any[]>(); for (const p of data) { const t = p.relationships.trip?.data?.id; if (!t) continue; if (!by.has(t)) by.set(t, []); by.get(t)!.push(p); }
  return [...by].map(([trip, ps]) => ({ trip, canceled: ps.some(p => p.attributes.schedule_relationship === 'CANCELLED'), stops: ps.sort((a, b) => a.attributes.stop_sequence - b.attributes.stop_sequence).map(p => ({ stop: p.relationships.stop?.data?.id ?? '', when: Date.parse(p.attributes.departure_time ?? p.attributes.arrival_time) || 0 })) }));
}
/** Share one download between callers that ask within a few seconds of each other. */
function hold<T>(ms: number, f: () => Promise<T>) { let t = 0, p: Promise<T> | null = null; return () => { if (!p || Date.now() - t > ms) { t = Date.now(); const x = f(); p = x; x.catch(() => { if (p === x) p = null; }); } return p; }; }

const MBTA = 'https://api-v3.mbta.com';
const boston: Feed = {
  async vehicles() { const j = await json(`${MBTA}/vehicles?${q({ 'fields[vehicle]': 'latitude,longitude,updated_at' })}`); return j.data.filter((v: any) => v.attributes.latitude && v.relationships.route?.data).map((v: any) => ({ id: v.id, route: v.relationships.route.data.id, trip: v.relationships.trip?.data?.id ?? '', lat: v.attributes.latitude, lon: v.attributes.longitude })); },
  async delays(routes, match) { const j = await json(`${MBTA}/predictions?${q({ 'filter[route]': routes.slice(0, 14).join(','), 'fields[prediction]': 'arrival_time,departure_time,stop_sequence,schedule_relationship' })}`); return delaysFrom(fromMbta(j.data), match); },
  async docks() { const j = await json('https://gbfs.lyft.com/gbfs/2.3/bos/en/station_status.json'), o: Record<string, any> = {}; for (const s of j.data.stations) o[s.station_id] = { bikes: s.is_renting ? s.num_bikes_available : 0, free: s.is_returning ? s.num_docks_available : 0, ebikes: s.num_ebikes_available ?? 0 }; return o; },
  async alerts(routes) { const j = await json(`${MBTA}/alerts?${q({ 'filter[route]': routes.join(','), 'filter[datetime]': 'NOW', 'fields[alert]': 'header,effect_name,severity' })}`); return j.data.filter((a: any) => a.attributes.severity >= 5).map((a: any) => String(a.attributes.header)).slice(0, 3); },
  async closures() { const j = await json(`${MBTA}/alerts?${q({ 'fields[alert]': 'effect,informed_entity,active_period' })}`); return j.data.filter((a: any) => /^(STOP|STATION)_CLOSURE$/.test(a.attributes.effect)).flatMap((a: any) => a.attributes.active_period.flatMap((p: any) => [...new Set<string>(a.attributes.informed_entity.map((e: any) => e.stop).filter(Boolean))].map(stop => ({ stop, from: Date.parse(p.start) / 1000 || 0, to: Date.parse(p.end) / 1000 || 0 })))); },
};

const KCM = 'live/kcm/';
/** OneBusAway's shared test key: fine for a demo, rate-limited. Get a free key from Sound Transit before launching anything. */
const OBA = 'https://api.pugetsound.onebusaway.org/api/where/vehicles-for-agency/40.json?key=TEST';
const oba = hold(25000, async () => ((await json(OBA)).data.list as any[]).filter(v => v.tripId && v.location && v.phase === 'in_progress' && Date.now() - v.lastUpdateTime < 300000));
const updates = hold(40000, async () => readTrips(await bytes(KCM + 'tripupdates.pb')));   // 1.2 MB a time, so not too often
const notices = hold(120000, async () => readAlerts(await bytes(KCM + 'alerts.pb')));
const bare = (id: string) => id.replace(/^\d+_/, '');
export const seattle: Feed = {
  async vehicles() {
    const [m, s] = await Promise.all([bytes(KCM + 'vehiclepositions.pb').then(readVehicles), oba().catch(() => [])]), have = new Set(m.map(v => v.trip));
    return [...m.map(v => ({ id: v.id, route: v.route, trip: v.trip, lat: v.lat, lon: v.lon })), ...s.filter(v => !have.has(bare(v.tripId))).map(v => ({ id: v.vehicleId, route: '', trip: bare(v.tripId), lat: v.location.lat, lon: v.location.lon }))];
  },
  async delays(_routes, match) {
    const [u, s] = await Promise.all([updates(), oba().catch(() => [])]), d = await delaysFrom(u.map(t => ({ trip: t.trip, canceled: t.canceled, stops: t.stops.filter(x => !x.skipped).map(x => ({ stop: x.stop, when: (x.dep || x.arr) * 1000 })) })), match), have = new Set(u.map(t => t.trip));
    for (const v of s) { const id = bare(v.tripId), x = v.tripStatus; if (!have.has(id) && x?.predicted && Math.abs(x.scheduleDeviation) < 7200) d.push([id, [{ at: 0, late: Math.round(x.scheduleDeviation) }]]); }
    return d;
  },
  async alerts(routes) { const n = Date.now() / 1000, R = new Set(routes); return [...new Set((await notices()).filter(a => !a.stops.length && (!a.from || a.from < n) && (!a.to || a.to > n) && a.routes.some(r => R.has(r)) && !/elevator|escalator/i.test(a.header)).map(a => a.header))].slice(0, 2); },
  async closures() { return (await notices()).filter(a => a.effect === 1).flatMap(a => [...new Set(a.stops)].map(stop => ({ stop, from: a.from, to: a.to }))); },
};
export const FEEDS: Record<string, Feed> = { boston, seattle };
