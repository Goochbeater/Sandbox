/**
 * Live data, straight from the agencies to the device: MBTA V3 API (vehicle positions, predictions, alerts) and
 * Bluebikes GBFS (bikes and docks). No key, no server in between. If they cannot be reached the app says so and
 * runs on the timetable.
 */
import { cityNow } from './time.ts';
const API = 'https://api-v3.mbta.com', GBFS = 'https://gbfs.lyft.com/gbfs/2.3/bos/en/station_status.json';
export interface LiveCar { id: string; route: string; trip: string; lat: number; lon: number; brg: number; at: number }
async function get(url: string, ms = 9000): Promise<any> { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); } }
const q = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

export async function liveVehicles(): Promise<LiveCar[]> {
  const j = await get(`${API}/vehicles?${q({ 'fields[vehicle]': 'latitude,longitude,bearing,updated_at,revenue' })}`);
  return j.data.filter((v: any) => v.attributes.latitude && v.relationships.route?.data).map((v: any) => ({ id: v.id, route: v.relationships.route.data.id, trip: v.relationships.trip?.data?.id ?? '', lat: v.attributes.latitude, lon: v.attributes.longitude, brg: v.attributes.bearing ?? 0, at: Date.parse(v.attributes.updated_at) }));
}
export interface TripPlace { trip: number; stops: string[]; at: number[] }
/** Turn predictions into minutes late at each stop of each trip we know from the timetable. */
export async function liveDelays(routes: string[], match: (ids: string[]) => Promise<(TripPlace | null)[]>) {
  const j = await get(`${API}/predictions?${q({ 'filter[route]': routes.slice(0, 14).join(','), 'fields[prediction]': 'arrival_time,departure_time,stop_sequence,schedule_relationship' })}`);
  return delaysFrom(j.data, match);
}
export async function delaysFrom(data: any[], match: (ids: string[]) => Promise<(TripPlace | null)[]>, nowMs = Date.now()) {
  const by = new Map<string, any[]>(); for (const p of data) { const t = p.relationships.trip?.data?.id; if (!t) continue; if (!by.has(t)) by.set(t, []); by.get(t)!.push(p); }
  const ids = [...by.keys()], places = await match(ids), out: [string, { at: number; late: number }[]][] = [], now = cityNow(nowMs), zero = nowMs - now.secs * 1000;
  ids.forEach((id, i) => {
    const pl = places[i]; if (!pl) return; const list: { at: number; late: number }[] = []; let from = 0;
    for (const p of by.get(id)!.sort((a, b) => a.attributes.stop_sequence - b.attributes.stop_sequence)) {
      const a = p.attributes, k = pl.stops.indexOf(p.relationships.stop?.data?.id, from); if (k < 0) continue; from = k;
      if (a.schedule_relationship === 'CANCELLED') { list.length = 0; list.push({ at: 0, late: 36000 }); break; }
      const when = Date.parse(a.departure_time ?? a.arrival_time); if (!when) continue;
      let late = (when - zero) / 1000 - pl.at[k]!; if (late < -43200) late += 86400; if (late > 43200) late -= 86400; if (Math.abs(late) < 7200) list.push({ at: k, late: Math.round(late) });
    }
    if (list.length) out.push([id, list]);
  });
  return { delays: out, trips: ids.length };
}
export async function liveDocks() { const j = await get(GBFS); const o: Record<string, any> = {}; for (const s of j.data.stations) o[s.station_id] = { bikes: s.is_renting ? s.num_bikes_available : 0, free: s.is_returning ? s.num_docks_available : 0, ebikes: s.num_ebikes_available ?? 0 }; return o; }
export async function liveAlerts(routes: string[]) { const j = await get(`${API}/alerts?${q({ 'filter[route]': routes.join(','), 'filter[datetime]': 'NOW', 'fields[alert]': 'header,effect_name,severity' })}`); return j.data.filter((a: any) => a.attributes.severity >= 5).map((a: any) => String(a.attributes.header)).slice(0, 3) as string[]; }
