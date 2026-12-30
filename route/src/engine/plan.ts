/** Turns a request into a short list of journeys worth choosing between, and explains them. */
import { City, DS, INF, type Dock, type Kind, KINDS, type LL, type Snap } from './city.ts';
import { Fac, type Rider, RIDERS } from './physics.ts';
import { buildDay, type Day, type Delays, kindIdx, MIRROR } from './timetable.ts';
import { longest, Streets } from './street.ts';
import { Engine, type Found, goalSeeds, handling, type RawLeg, type Seed, type Spec, startSeeds, type StreetMode } from './search.ts';

export type Start = 'bike' | 'walk' | 'bus' | 'train';
export type BikeKind = 'own' | 'fold' | 'share';
export interface Request {
  from: LL & { name: string }; to: LL & { name: string };
  date: string; secs: number; arriveBy: boolean;
  start: Start; bike: BikeKind; rider: string; stress: number; cap: number /* minutes, 0 = no limit */;
  kinds: Kind[]; buffer: number; lock: boolean; epoch?: number /* Unix time of `secs`, for closures */;
}
export interface Step { text: string; name: string; dist: number; secs: number; at: number; turn: number; fac: number; pt: [number, number] }
export interface StreetLeg { type: 'ride' | 'walk' | 'push'; start: number; end: number; dist: number; up: number; down: number; coords: [number, number][]; segs: { fac: number; from: number; to: number; dist: number }[]; steps: Step[]; to: string }
export interface StopCall { name: string; lat: number; lon: number; arr: number; dep: number; stop: number }
export interface TransitLeg { type: 'transit'; route: number; kind: Kind; name: string; long: string; color: string; text: string; head: string; pat: number; trip: number; tripId: string; shift: number; board: number; alight: number; start: number; end: number; stops: StopCall[]; all: StopCall[]; coords: [number, number][]; bike: string }
export interface MoveLeg { type: 'station' | 'transfer' | 'dock' | 'lock'; start: number; end: number; name: string; take?: boolean; dock?: Dock; lat: number; lon: number; into?: boolean }
export type Leg = StreetLeg | TransitLeg | MoveLeg;
export interface Journey {
  id: string; family: 'combo' | 'lock' | 'bike' | 'transit'; tags: string[]; depart: number; arrive: number; rides: number;
  bikeSecs: number; bikeDist: number; walkSecs: number; rideSecs: number; waitSecs: number; up: number; calm: number; kcal: number; legs: Leg[]; key: string;
}
export interface PlanResult { journeys: Journey[]; bike: Journey | null; transit: Journey | null; ms: number; searches: number; exactDate: boolean; note: string }
interface Kept { f: Found; sp: Spec; from: Seed[]; to: Seed[]; j: Journey; req: Request; t0: number }

export const FAC_NAME = ['Off-street path', 'Protected lane', 'Painted lane', 'Quiet street', 'Shared street', 'Busy road', 'Push the bike', 'Stairs'];
const ALL: Kind[] = ['bus', 'subway', 'rail', 'ferry'];

export class Planner {
  c: City; day!: Day; docks: Dock[]; delays: Delays = new Map();
  private streets: Streets | null = null; private wKey = ''; private e!: Engine; private kept = new Map<string, Kept>(); private seq = 0;
  closures: { stop: number; from: number; to: number }[] = [];
  private shut(e: Engine, r: Request) { e.closed.fill(0); if (r.epoch) for (const c of this.closures) if ((!c.from || c.from <= r.epoch + 5400) && (!c.to || c.to >= r.epoch - (r.arriveBy ? 5400 : 0))) e.closed[c.stop] = 1; }
  constructor(c: City) { this.c = c; this.docks = c.docks.map(d => ({ ...d })); }
  setDay(iso: string, force = false) { if (force || !this.day || this.day.date !== iso) this.day = buildDay(this.c, iso, this.delays); return this.day; }
  setDelays(d: Delays) { this.delays = d; if (this.day) this.setDay(this.day.date, true); }
  setDocks(live: Record<string, { bikes: number; free: number; ebikes: number }>) { for (const d of this.docks) { const x = live[d.id]; if (x) Object.assign(d, x); } this.e?.forget(); }
  private engine(rider: string, stress: number): Engine {
    const k = rider + stress;
    if (k !== this.wKey) { const w = this.c.weights(RIDERS[rider] ?? RIDERS.steady!, stress); this.streets = new Streets(this.c, longest(w.ride, w.push, w.walk)); this.e = new Engine(this.c, w, this.streets, this.docks); this.wKey = k; }
    return this.e;
  }

  spec(r: Request, variant: 'main' | 'lock' | 'transit'): Spec {
    const cap = r.cap ? r.cap * 60 * DS : INF, kinds: Kind[] = r.kinds.length ? r.kinds : ALL, base = { kinds, firstKinds: ALL, rounds: 4, buffer: r.buffer, minBikes: 1, walkCap: 18 * 60 * DS };
    if (variant === 'transit') return { ...base, first: 'walk', rest: 'walk', bike: 'none', direct: false, cap: 25 * 60 * DS };
    if (variant === 'lock') return { ...base, first: 'lock', rest: 'walk', bike: 'none', direct: false, cap: Math.min(cap, INF) };
    const firstKinds: Kind[] = r.start === 'bus' ? ['bus'] : r.start === 'train' ? ['subway', 'rail'] : ALL;
    const first: StreetMode = r.bike === 'share' ? (r.start === 'bike' ? 'shareBike' : 'walk') : r.start === 'bike' ? 'ride' : 'push';
    return { ...base, first, rest: r.bike === 'share' ? 'share' : 'ride', bike: r.bike === 'own' ? 'full' : r.bike === 'fold' ? 'fold' : 'none', firstKinds, direct: false, cap };
  }

  plan(r: Request): PlanResult {
    const t = performance.now(), c = this.c; this.setDay(r.date);
    const e = this.engine(r.rider, r.stress), a = c.snap(r.from), b = c.snap(r.to);
    if (!a || !b || a.off > 600 || b.off > 600) return { journeys: [], bike: null, transit: null, ms: 0, searches: 0, exactDate: true, note: 'outside' };
    this.shut(e, r);
    let searches = 0; const S = startSeeds(a), G = goalSeeds(b), t0 = Math.round(r.secs * DS), out: Journey[] = [];
    const go = (sp: Spec, family: Journey['family'], bound = INF) => {
      const res: Journey[] = []; const run = (back: boolean, t: number, k: number) => { searches++; return back ? e.search({ ...sp, rounds: k, direct: false }, this.day, true, G, S, MIRROR - t, MIRROR - t0 + 1) : e.search({ ...sp, rounds: k, direct: false }, this.day, false, S, G, t, t0 + 1); };
      const first = r.arriveBy ? e.search(sp, this.day, true, G, S, MIRROR - t0, bound) : e.search(sp, this.day, false, S, G, t0, bound); searches++;
      for (const f of first) {
        let best = f;
        if (f.rides > 0) {     // tighten: same arrival, latest departure (or, for arrive-by, same departure, earliest arrival)
          const alt = r.arriveBy ? run(false, f.depart, f.rides) : run(true, f.arrive, f.rides), g = alt[alt.length - 1];
          if (g && g.rides <= f.rides && (r.arriveBy ? g.arrive <= f.arrive && g.depart >= f.depart : g.depart >= f.depart && g.arrive <= f.arrive)) best = g;
        }
        if (r.arriveBy && best.rides === 0) { const d = best.arrive - best.depart; best = { ...best, depart: t0 - d, arrive: t0 }; }
        const j = this.describe(best, sp, best.rides === 0 ? 'bike' : family, r); this.kept.set(j.id, { f: best, sp, from: S, to: G, j, req: r, t0 }); res.push(j);
      }
      return res;
    };
    if (this.kept.size > 400) this.kept.clear();
    // a boarding must earn its keep (2 min each), and a hop of under 4 minutes is rarely a real ride
    // and of two trips that arrive together, the one that lets you leave later is the better one
    const cost = (j: Journey) => (r.arriveBy ? -j.depart : j.arrive) + (j.arrive - j.depart) * 0.25 + j.rides * 120 + j.legs.reduce((n, l) => n + (l.type === 'transit' && l.end - l.start < 240 ? 240 : 0), 0);
    // riding the whole way and leaving the bike at home are always worked out too, so the combination has something honest to be compared with
    const main = this.spec(r, 'main'), bike = go({ ...main, first: r.bike === 'share' ? 'shareBike' : 'ride', firstKinds: ALL, direct: true, rounds: 0, cap: INF }, 'bike').find(j => j.rides === 0) ?? null;
    const transit = go(this.spec(r, 'transit'), 'transit').sort((x, y) => cost(x) - cost(y))[0] ?? null;
    // nothing much slower than the better of those two would ever be shown, so do not search for it unless nothing else turns up
    const span = Math.min(...[bike, transit].map(j => j ? Math.abs((r.arriveBy ? j.depart : j.arrive) - r.secs) : Infinity)), bound = isFinite(span) ? (r.arriveBy ? MIRROR - t0 : t0) + Math.round((span + Math.max(900, span * 0.45)) * DS) : INF;
    let mains = go(main, 'combo', bound), lim = bound; if (!mains.length) { lim = INF; mains = go(main, 'combo'); }
    out.push(...mains.filter(j => j.rides > 0));
    if (r.bike === 'own' && r.start === 'bike' && r.lock) out.push(...go(this.spec(r, 'lock'), 'lock', lim));
    const lead = out.slice().sort((x, y) => cost(x) - cost(y))[0];
    if (lead) {
      const longestRide = Math.max(0, ...lead.legs.map(l => l.type === 'ride' ? l.end - l.start : 0));
      if (longestRide > 9 * 60) out.push(...go({ ...main, cap: Math.max(5 * 60, longestRide * 0.5) * DS }, 'combo', lim).filter(j => j.rides > 0));
      const route = lead.legs.find((l): l is TransitLeg => l.type === 'transit')!.route;
      out.push(...go({ ...main, ban: new Set([route]) }, 'combo', lim).filter(j => j.rides > 0));
    }
    // locking up only makes sense if there was a real ride first and it beats leaving the bike at home
    for (let i = out.length - 1; i >= 0; i--) if (out[i]!.family === 'lock' && (out[i]!.bikeSecs < 240 || (transit && cost(out[i]!) > cost(transit) - 120) || (bike && cost(out[i]!) > cost(bike) - 60 && out[i]!.bikeSecs > bike.bikeSecs * 0.5))) out.splice(i, 1);
    // keep options that are different and worth a look
    const seen = new Set<string>(), pick: Journey[] = []; const sorted = out.sort((x, y) => cost(x) - cost(y)); const top = sorted[0];
    for (const j of sorted) {
      if (seen.has(j.key) || (top && cost(j) > cost(top) + 1.25 * Math.max(10 * 60, (top.arrive - top.depart) * 0.45))) continue;
      if (pick.some(p => p.arrive <= j.arrive && p.depart >= j.depart && p.rides <= j.rides && p.bikeSecs <= j.bikeSecs + 180)) continue;   // beaten on everything
      seen.add(j.key); pick.push(j);
    }
    const short = pick.slice(0, 4), low = pick.slice().sort((x, y) => x.bikeSecs - y.bikeSecs)[0];
    if (low && !short.includes(low)) short[Math.min(3, short.length)] = low;
    const list = short.concat(bike ? [bike] : [], transit ? [transit] : []);
    if (list.length) {
      const m = (f: (j: Journey) => number) => list.reduce((x, y) => f(y) < f(x) ? y : x);
      m(j => r.arriveBy ? -j.depart : j.arrive).tags.push('Fastest');
      if (short.length > 1) { const l = short.reduce((x, y) => y.bikeSecs < x.bikeSecs ? y : x); if (l !== short[0] && l.bikeSecs < short[0]!.bikeSecs * 0.8) l.tags.push('Least riding'); }
    }
    if (bike) bike.tags.push('Bike all the way'); if (transit) transit.tags.push('No bike');
    for (const j of short) if (j.family === 'lock') j.tags.push('Lock up, walk the end');
    return { journeys: short, bike, transit, ms: performance.now() - t, searches, exactDate: this.day.exact, note: '' };
  }
  get(id: string) { return this.kept.get(id)?.j; }

  /**
   * What if you got on or off somewhere else? For a fixed vehicle the trip time separates,
   *   duration = [arrive(off) + ride home from off] - [depart(on) - ride to on],
   * so each end can be compared on its own, stop by stop.
   */
  analyse(id: string) {
    const k = this.kept.get(id); if (!k) return null; const c = this.c, e = this.engine(k.req.rider, k.req.stress), { sp, f } = k;
    this.shut(e, k.req); const legs = f.legs.filter((l): l is Extract<RawLeg, { t: 'ride' }> => l.t === 'ride'); if (!legs.length) return null;
    const A = legs[0]!, Z = legs[legs.length - 1]!, max = 100 * 60 * DS;
    const acc = e.field(sp.first, false, k.from, max, sp), eg = e.field(sp.rest, true, k.to, max, sp);
    const info = (l: typeof A, i: number) => { const s = c.pStops[c.pOff[l.pat]! + i]!; return { s, name: c.meta.stops.name[s] as string, flag: c.pFlag[c.pOff[l.pat]! + i]!, shut: !!e.closed[s], ban: !!e.closed[s] || sp.bike === 'full' && !!c.noBike[s] }; };
    const slack = (l: typeof A) => { const kd = kindIdx(c, l.pat), h = handling(sp.bike, kd) * DS; return { pre: (sp.buffer + (kd >= 2 ? 60 : 0)) * DS + h, post: h }; };
    const now = this.lastNow(k);
    const on = [], off = [];
    for (let i = 0; i < A.alight; i++) {
      const x = info(A, i), t = e.stopTime(acc, x.s, true), ok = t < INF && !(x.flag & 1) && !x.ban && !(sp.first === 'lock' && !c.rack[x.s]);
      const leave = A.times[2 * i + 1]! - slack(A).pre - t; on.push({ pos: i, name: x.name, shut: x.shut, ok, get: ok ? t / DS : 0, at: A.times[2 * i + 1]! / DS, leave: ok ? leave / DS : 0, late: ok && leave < now, best: i === A.board });
    }
    const n = Z.times.length / 2;
    for (let i = Z.board + 1; i < n; i++) {
      const x = info(Z, i), t = e.stopTime(eg, x.s, false), ok = t < INF && !(x.flag & 2) && !x.ban;
      off.push({ pos: i, name: x.name, shut: x.shut, ok, get: ok ? t / DS : 0, at: Z.times[2 * i]! / DS, reach: ok ? (Z.times[2 * i]! + slack(Z).post + t) / DS : 0, best: i === Z.alight });
    }
    // miss the first vehicle by a minute: best way on from the kerb
    const s = c.pStops[c.pOff[A.pat]! + A.board]!, dep = A.dep; let missed: { arrive: number; name: string } | null = null;
    const seeds = this.stopSeeds(s); if (seeds) { const g = e.search({ ...sp, first: sp.first === 'lock' ? 'walk' : sp.first === 'push' ? 'push' : sp.rest, firstKinds: ALL, direct: sp.rest === 'ride' }, this.day, false, seeds, k.to, dep + 30 * DS); const m = g.reduce<Found | null>((x, y) => !x || y.arrive + y.rides * 1200 < x.arrive + x.rides * 1200 ? y : x, null); if (m) { const l = m.legs.find(x => x.t === 'ride') as any; missed = { arrive: m.arrive / DS, name: l ? this.routeName(l.pat) : 'bike' }; } }
    return { id, on, off, board: A.board, alight: Z.alight, onRoute: this.routeName(A.pat), offRoute: this.routeName(Z.pat), onColor: c.routes[c.pRoute[A.pat]!]!.color, offColor: c.routes[c.pRoute[Z.pat]!]!.color, missed };
  }
  private lastNow(k: Kept) { return k.req.arriveBy ? -INF : k.t0; }
  private stopSeeds(s: number): Seed[] | null { const p = this.c.snap({ lat: this.c.sLat[s]!, lon: this.c.sLon[s]! }); return p ? startSeeds(p) : null; }

  /** Same vehicles, but get on or off where the rider says. */
  rebuild(id: string, board?: number, alight?: number): Journey | null {
    const k = this.kept.get(id); if (!k) return null; const e = this.engine(k.req.rider, k.req.stress), { sp } = k, c = this.c, max = 100 * 60 * DS;
    let legs = k.f.legs.slice(); const slack = (pat: number) => { const kd = kindIdx(c, pat), h = handling(sp.bike, kd) * DS; return { pre: (sp.buffer + (kd >= 2 ? 60 : 0)) * DS + h, post: h }; };
    if (board !== undefined) {
      const i = legs.findIndex(l => l.t === 'ride'), l = legs[i] as Extract<RawLeg, { t: 'ride' }>, dep = l.times[2 * board + 1]!;
      const t = e.traceField(e.field(sp.first, false, k.from, max, sp), c.pStops[c.pOff[l.pat]! + board]!, true, dep - slack(l.pat).pre); if (!t) return null;
      legs = [...t.legs, { ...l, board, dep }, ...legs.slice(i + 1)];
    }
    if (alight !== undefined) {
      let i = legs.length - 1; while (legs[i]!.t !== 'ride') i--; const l = legs[i] as Extract<RawLeg, { t: 'ride' }>, arr = l.times[2 * alight]!;
      const t = e.traceField(e.field(sp.rest, true, k.to, max, sp), c.pStops[c.pOff[l.pat]! + alight]!, false, arr + slack(l.pat).post); if (!t) return null;
      legs = [...legs.slice(0, i), { ...l, alight, arr }, ...t.legs];
    }
    const at = (l: RawLeg, end: boolean) => l.t === 'ride' ? (end ? l.arr : l.dep) : end ? l.b : l.a;
    const f: Found = { rides: k.f.rides, depart: at(legs[0]!, false), arrive: at(legs[legs.length - 1]!, true), legs };
    const j = this.describe(f, sp, k.j.family, k.req); j.tags = ['Your stops']; this.kept.set(j.id, { ...k, f, j }); return j;
  }
  /** Current times of one trip, live corrections included. */
  tripTimes(pat: number, trip: number, shift: number): Int32Array | null {
    const L = this.day.fwd; for (let l = 0; l < L.n; l++) { if (L.pat[l] !== pat) continue; const m = L.stops[l]!.length; for (let t = 0; t < L.trips[l]!.length; t++) if (L.trips[l]![t] === trip && L.dayShift[l]![t] === shift) { const x = new Int32Array(2 * m); for (let i = 0; i < m; i++) { x[2 * i] = L.arr[l]![t * m + i]!; x[2 * i + 1] = L.dep[l]![t * m + i]!; } return x; } }
    return null;
  }
  times(legs: { pat: number; trip: number; shift: number }[]) { return legs.map(l => { const t = this.tripTimes(l.pat, l.trip, l.shift); return t ? Array.from(t, v => v / DS) : null; }); }
  /**
   * Best way on from here, mid-trip. On the street this is an ordinary search from the current point. On board, every
   * remaining stop of the vehicle is a possible place to get off, including staying put for later connections.
   */
  onward(r: Request, ab?: { pat: number; trip: number; shift: number; board: number; next: number }): Journey | null {
    if (!ab) { const p = this.plan(r), o = p.journeys.concat(p.bike && r.start === 'bike' ? [p.bike] : []); return o.sort((x, y) => x.arrive + x.rides * 60 - y.arrive - y.rides * 60)[0] ?? null; }
    const c = this.c; this.setDay(r.date); const e = this.engine(r.rider, r.stress), b = c.snap(r.to), x = this.tripTimes(ab.pat, ab.trip, ab.shift); if (!b || !x) return null; this.shut(e, r);
    const sp0 = this.spec(r, 'main'), sp: Spec = { ...sp0, first: sp0.rest, firstKinds: sp0.kinds, direct: true, rounds: 2 }, o = c.pOff[ab.pat]!, n = c.pOff[ab.pat + 1]! - o, h = handling(sp.bike, kindIdx(c, ab.pat)) * DS;
    const stops = []; for (let i = ab.next; i < n; i++) { const s = c.pStops[o + i]!; if (!(c.pFlag[o + i]! & 2) && !e.closed[s] && !(sp.bike === 'full' && c.noBike[s])) stops.push({ stop: s, t: x[2 * i]! + h, i }); }
    const G = goalSeeds(b), got = e.search(sp, this.day, false, [], G, 0, INF, { stops }); if (!got.length) return null;
    const best = got.reduce((p, q) => q.arrive + q.rides * 1200 < p.arrive + p.rides * 1200 ? q : p), first = best.legs[0] as Extract<RawLeg, { t: 'link' }>, i = stops.find(s => s.stop === first.stop)!.i;
    const f: Found = { rides: best.rides + 1, depart: x[2 * ab.board + 1]!, arrive: best.arrive, legs: [{ t: 'ride', pat: ab.pat, trip: ab.trip, shift: ab.shift, board: ab.board, alight: i, dep: x[2 * ab.board + 1]!, arr: x[2 * i]!, times: x }, ...best.legs] };
    const j = this.describe(f, sp, 'combo', r); this.kept.set(j.id, { f, sp, from: [], to: G, j, req: r, t0: Math.round(r.secs * DS) }); return j;
  }
  routeName(pat: number) { const r = this.c.routes[this.c.pRoute[pat]!]!; return r.short || r.long; }

  // ---- description
  private slice(d: number, from: number, to: number): [number, number][] {
    const c = this.c, p = c.edgePts(d >> 1); if (d & 1) p.reverse();
    const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1]! + c.dist(p[i - 1]!.lat, p[i - 1]!.lon, p[i]!.lat, p[i]!.lon));
    const L = cum[cum.length - 1]! || 1, a = from * L, b = to * L, at = (x: number): [number, number] => { let i = 1; while (i < p.length - 1 && cum[i]! < x) i++; const t = (x - cum[i - 1]!) / Math.max(1e-6, cum[i]! - cum[i - 1]!); return [p[i - 1]!.lon + (p[i]!.lon - p[i - 1]!.lon) * t, p[i - 1]!.lat + (p[i]!.lat - p[i - 1]!.lat) * t]; };
    const o = [at(a)]; for (let i = 0; i < p.length; i++) if (cum[i]! > a + 0.5 && cum[i]! < b - 0.5) o.push([p[i]!.lon, p[i]!.lat]); o.push(at(b)); return o;
  }
  private street(l: Extract<RawLeg, { t: 'street' }>, to: string, stress: number): StreetLeg | null {
    const c = this.c, w = this.e.w[l.layer], parts: { d: number; a: number; b: number }[] = [];
    if (l.aSeed) parts.push({ d: l.aSeed.d, a: 1 - l.aSeed.part, b: 1 });
    for (const d of l.edges) parts.push({ d, a: 0, b: 1 });
    if (l.bSeed) parts.push({ d: l.bSeed.d, a: 0, b: l.bSeed.part });
    if (!parts.length) return null;
    const coords: [number, number][] = [], segs: StreetLeg['segs'] = [], steps: Step[] = []; let dist = 0, up = 0, down = 0, t = l.a + (l.aSeed ? Math.round(l.aSeed.off / 1.2 * DS) : 0), prevB = NaN;
    const brg = (a: [number, number], b: [number, number]) => Math.atan2((b[0] - a[0]) * c.kx, (b[1] - a[1]) * c.ky) * 180 / Math.PI;
    for (const p of parts) {
      const e = p.d >> 1, len = c.eLen[e]! * (p.b - p.a), fac = l.layer === 'ride' && !c.rides(p.d, stress) && c.fac(p.d) !== Fac.Steps ? Fac.Foot : c.fac(p.d); if (len < 0.3) { t += w[p.d]! * (p.b - p.a); continue; }
      const g = this.slice(p.d, p.a, p.b), from = coords.length ? coords.length - 1 : 0; for (const q of coords.length ? g.slice(1) : g) coords.push(q);
      const last = segs[segs.length - 1]; if (last && last.fac === fac) { last.to = coords.length - 1; last.dist += len; } else segs.push({ fac, from, to: coords.length - 1, dist: len });
      const dz = (c.ele[c.head(p.d)]! - c.ele[c.tail(p.d)]!) * (p.b - p.a); if (dz > 0) up += dz; else down -= dz;
      const name = c.names[c.eName[e]!]!, near = g.find(q => Math.hypot((q[0] - g[0]![0]) * c.kx, (q[1] - g[0]![1]) * c.ky) > 12) ?? g[g.length - 1]!, b0 = brg(g[0]!, near), st = steps[steps.length - 1], secs = w[p.d]! * (p.b - p.a) / DS;
      const turn = isNaN(prevB) ? 0 : ((b0 - prevB + 540) % 360) - 180, same = st && ((name && name === st.name) || (!name && !st.name) || (!name && len < 40));
      if (same) { st.dist += len; st.secs += secs; if (!name && st.name) { /* short unnamed link inside a named street */ } } else steps.push({ text: '', name, dist: len, secs, at: dist, turn, fac, pt: g[0]! });
      const gl = g[g.length - 1]!, back = [...g].reverse().find(q => Math.hypot((q[0] - gl[0]) * c.kx, (q[1] - gl[1]) * c.ky) > 12) ?? g[0]!; prevB = brg(back, gl);
      dist += len; t += w[p.d]! * (p.b - p.a);
    }
    if (dist < 1) return null;
    // fold slivers into their neighbours, then phrase
    const S2: Step[] = []; for (const s of steps) { const q = S2[S2.length - 1]; if (q && s.dist < 18 && !s.name) { q.dist += s.dist; q.secs += s.secs; } else if (q && q.name && q.name === s.name) { q.dist += s.dist; q.secs += s.secs; } else S2.push(s); }
    const what = (s: Step) => s.name || (s.fac === Fac.Path ? 'the path' : s.fac === Fac.Steps ? 'the stairs' : s.fac === Fac.Foot ? 'the walkway' : 'the side street');
    S2.forEach((s, i) => { const a = Math.abs(s.turn), side = s.turn > 0 ? 'right' : 'left'; s.text = i === 0 ? `Start on ${what(s)}` : a < 25 ? `Continue on ${what(s)}` : a < 55 ? `Bear ${side} onto ${what(s)}` : a < 135 ? `Turn ${side} onto ${what(s)}` : `Sharp ${side} onto ${what(s)}`; });
    return { type: l.layer, start: l.a / DS, end: l.b / DS, dist, up, down, coords, segs, steps: S2, to };
  }
  private describe(f: Found, sp: Spec, family: Journey['family'], r: Request): Journey {
    const c = this.c, legs: Leg[] = [], nm = (s: number) => { const p = c.meta.stops.parent[s]; return (p && c.meta.stations[p]?.name) || c.meta.stops.name[s]; };
    const nextPlace = (i: number) => { for (let k = i + 1; k < f.legs.length; k++) { const l = f.legs[k]!; if (l.t === 'link' || l.t === 'lock') return nm(l.stop); if (l.t === 'dock') return this.docks[l.dock]!.name; } return r.to.name; };
    f.legs.forEach((l, i) => {
      if (l.t === 'street') { const s = this.street(l, nextPlace(i), r.stress); if (s) legs.push(s); }
      else if (l.t === 'link') { if (l.b - l.a > 15 * DS) legs.push({ type: 'station', start: l.a / DS, end: l.b / DS, name: nm(l.stop), lat: c.sLat[l.stop]!, lon: c.sLon[l.stop]!, into: l.into }); }
      else if (l.t === 'xfer') { if (l.b - l.a > 5 * DS) legs.push({ type: 'transfer', start: l.a / DS, end: l.b / DS, name: nm(l.to), lat: c.sLat[l.to]!, lon: c.sLon[l.to]! }); }
      else if (l.t === 'lock') legs.push({ type: 'lock', start: l.a / DS, end: l.b / DS, name: nm(l.stop), lat: c.sLat[l.stop]!, lon: c.sLon[l.stop]! });
      else if (l.t === 'dock') { const d = this.docks[l.dock]!; legs.push({ type: 'dock', start: l.a / DS, end: l.b / DS, name: d.name, take: l.take, dock: { ...d }, lat: d.lat, lon: d.lon }); }
      else {
        const o = c.pOff[l.pat]!, n = c.pOff[l.pat + 1]! - o, rt = c.routes[c.pRoute[l.pat]!]!, sh = c.pShape[l.pat]!, S = c.shapes[sh]!, C = c.shapeCum[sh]!;
        const all = Array.from({ length: n }, (_, k) => { const s = c.pStops[o + k]!; return { name: c.meta.stops.name[s], lat: c.sLat[s]!, lon: c.sLon[s]!, arr: l.times[2 * k]! / DS, dep: l.times[2 * k + 1]! / DS, stop: s }; });
        const p0 = c.pPos[o + l.board]!, p1 = c.pPos[o + l.alight]!, A = c.along(sh, p0), B = c.along(sh, p1), co: [number, number][] = [[A.lon, A.lat]];
        for (let k = 0; k < C.length; k++) if (C[k]! > p0 + 1 && C[k]! < p1 - 1) co.push([S[2 * k + 1]!, S[2 * k]!]); co.push([B.lon, B.lat]);
        const bike = sp.bike === 'full' ? (rt.kind === 'bus' ? 'Bike goes on the front rack' : rt.kind === 'subway' ? (c.pRule[l.pat] === 0 ? 'Bikes allowed' : 'Bikes allowed at this hour') : 'Bikes allowed on this trip') : sp.bike === 'fold' ? 'Fold the bike before boarding' : '';
        legs.push({ type: 'transit', route: c.pRoute[l.pat]!, kind: rt.kind, name: rt.short || rt.long, long: rt.long, color: '#' + rt.color, text: '#' + rt.text, head: c.pHead[l.pat]!, pat: l.pat, trip: l.trip, tripId: c.tripName(l.trip), shift: l.shift, board: l.board, alight: l.alight, start: l.dep / DS, end: l.arr / DS, stops: all.slice(l.board, l.alight + 1), all, coords: co, bike });
      }
    });
    let bikeSecs = 0, bikeDist = 0, walkSecs = 0, rideSecs = 0, up = 0, calm = 0, busy = 0;
    for (const l of legs) {
      const d = l.end - l.start;
      if (l.type === 'ride') { bikeSecs += d; bikeDist += l.dist; up += l.up; for (const s of l.segs) { if (s.fac <= Fac.Quiet) calm += s.dist; busy += s.dist; } }
      else if (l.type === 'transit') rideSecs += d; else walkSecs += d;
    }
    const depart = f.depart / DS, arrive = f.arrive / DS, R: Rider = RIDERS[r.rider] ?? RIDERS.steady!;
    const key = legs.map(l => l.type === 'transit' ? `${l.name}:${l.stops[0]!.stop}-${l.stops[l.stops.length - 1]!.stop}` : l.type === 'lock' ? 'L' : '').filter(Boolean).join('|') + family[0];
    return { id: 'j' + ++this.seq, family, tags: [], depart, arrive, rides: f.rides, bikeSecs, bikeDist, walkSecs, rideSecs, waitSecs: Math.max(0, arrive - depart - bikeSecs - walkSecs - rideSecs), up, calm: busy ? calm / busy : 1, kcal: Math.round((r.rider === 'ebike' ? 70 : R.watts) * bikeSecs / 0.24 / 4184), legs, key };
  }

  // ---- every vehicle that should be moving right now, by timetable plus any live corrections
  vehicles(secs: number) {
    const c = this.c, L = this.day.fwd, t = secs * DS, out: { trip: number; pat: number; route: number; lat: number; lon: number; brg: number; next: number; late: number }[] = [];
    for (let l = 0; l < L.n; l++) {
      const m = L.stops[l]!.length, A = L.arr[l]!, D = L.dep[l]!, nT = L.trips[l]!.length, p = L.pat[l]!, o = c.pOff[p]!;
      let a = 0, b = nT; while (a < b) { const x = (a + b) >> 1; if (A[x * m + m - 1]! >= t) b = x; else a = x + 1; }
      for (let x = a; x < nT && D[x * m]! <= t; x++) {
        let i = 0; while (i < m - 1 && A[x * m + i + 1]! <= t) i++;
        const d0 = D[x * m + i]!, a1 = i < m - 1 ? A[x * m + i + 1]! : d0, u = t <= d0 || a1 === d0 ? 0 : (t - d0) / (a1 - d0), p0 = c.pPos[o + i]!, p1 = i < m - 1 ? c.pPos[o + i + 1]! : p0;
        const q = c.along(c.pShape[p]!, p0 + (p1 - p0) * u); const dl = this.delays.get(L.trips[l]![x]!);
        out.push({ trip: L.trips[l]![x]!, pat: p, route: c.pRoute[p]!, lat: q.lat, lon: q.lon, brg: q.brg, next: L.stops[l]![Math.min(m - 1, i + 1)]!, late: dl?.length ? dl[dl.length - 1]!.late : 0 });
      }
    }
    return out;
  }
}
