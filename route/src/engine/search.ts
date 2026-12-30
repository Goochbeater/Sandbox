/**
 * Bike + transit search.
 *
 * Works in rounds, one per vehicle boarded (after RAPTOR, Delling, Pajor & Werneck 2012), and between rounds runs a
 * full shortest-path search over the real street graph (the MCR scheme, Delling et al. 2013). Nothing limits which
 * stops may be used: every stop is reached along actual streets, so the choice of where to get on and where to get
 * off is made by the optimisation, not by "nearest stop" rules.
 *
 * Round k yields the best possible time using k vehicles. The set over all k is the trade-off between time and
 * boardings.
 */
import { City, DS, INF, type Dock, type Kind, KINDS, type Snap } from './city.ts';
import { bikeOk, type Day, type Lines, MIRROR } from './timetable.ts';
import { type Field, newField, type Source, Streets } from './street.ts';

export type StreetMode = 'ride' | 'push' | 'walk' | 'share' | 'shareBike' | 'lock';
export type BikePolicy = 'full' | 'fold' | 'none';
type Lay = { out: Int32Array; into: Int32Array };
export interface Weights { ride: Int32Array; push: Int32Array; walk: Int32Array; lay: { ride: Lay; push: Lay; walk: Lay } }
export interface Spec {
  first: StreetMode;          // leg from the door to the first vehicle
  rest: StreetMode;           // every later leg
  bike: BikePolicy;           // what comes aboard
  kinds: Kind[]; firstKinds: Kind[];
  rounds: number; direct: boolean;    // direct: may the trip use no vehicle at all
  cap: number;                // longest single riding leg, tenths of a second
  walkCap: number;            // longest walk to, from or between docks when using bike share
  buffer: number;             // spare time wanted at every boarding, seconds
  minBikes: number;           // docks need at least this many bikes / free docks
  ban?: Set<number>;          // routes to leave out, for finding a genuinely different option
}
export interface Seed { node: number; d: number; part: number; off: number }
export const startSeeds = (s: Snap): Seed[] => [{ node: -2 * s.edge - 1, d: 2 * s.edge, part: 1 - s.frac, off: s.off }, { node: -2 * s.edge - 2, d: 2 * s.edge + 1, part: s.frac, off: s.off }];
export const goalSeeds = (s: Snap): Seed[] => [{ node: -2 * s.edge - 2, d: 2 * s.edge, part: s.frac, off: s.off }, { node: -2 * s.edge - 1, d: 2 * s.edge + 1, part: 1 - s.frac, off: s.off }];

export type RawLeg =
  | { t: 'street'; layer: 'ride' | 'push' | 'walk'; edges: number[]; a: number; b: number; aSeed?: Seed; bSeed?: Seed }
  | { t: 'link'; stop: number; node: number; into: boolean; a: number; b: number }
  | { t: 'xfer'; from: number; to: number; a: number; b: number }
  | { t: 'dock'; dock: number; take: boolean; a: number; b: number }
  | { t: 'lock'; stop: number; a: number; b: number }
  | { t: 'ride'; pat: number; trip: number; shift: number; board: number; alight: number; dep: number; arr: number; times: Int32Array };
export interface Found { rides: number; depart: number; arrive: number; legs: RawLeg[] }

export const UNLOCK = 45 * DS, DOCK = 30 * DS, LOCKUP = 75 * DS;
/** Seconds to load a bus rack or fold a bike, per boarding / alighting. */
export function handling(bike: BikePolicy, kind: number): number { return bike === 'full' ? (kind === 0 ? 20 : 10) : bike === 'fold' ? 20 : 0; }

interface Alight { t: Int32Array; line: Int32Array; trip: Int32Array; board: Int16Array; pos: Int16Array; hit: number[] }
interface Step { w1: Field; b?: Field; w2?: Field; layer: 'ride' | 'push' | 'walk'; s1: Source[]; sb?: Source[]; s2?: Source[]; src: number[]; dk?: number[]; dk2?: number[] }
interface Ready { t: Int32Array; via: Int32Array; hit: number[] }   // via: link index, or -(transfer index) - 2, or -1 for staying put

export class Engine {
  c: City; w: Weights; st: Streets; docks: Dock[];
  private lkByStop: Uint32Array; private xfByA: number[][]; private xfByB: number[][];
  stats = { settled: 0, scans: 0, ms: 0 };
  /** Stops that are shut right now: nobody gets on or off there. */
  closed: Uint8Array;
  constructor(c: City, w: Weights, st: Streets, docks: Dock[]) {
    this.c = c; this.w = w; this.st = st; this.docks = docks; this.closed = new Uint8Array(c.nS);
    this.lkByStop = new Uint32Array(c.nS + 1); for (const s of c.lkStop) this.lkByStop[s + 1]!++; for (let i = 0; i < c.nS; i++) this.lkByStop[i + 1]! += this.lkByStop[i]!;
    this.xfByA = Array.from({ length: c.nS }, () => []); this.xfByB = Array.from({ length: c.nS }, () => []);
    c.xfA.forEach((a, i) => { this.xfByA[a]!.push(i); this.xfByB[c.xfB[i]!]!.push(i); });
  }
  weightOf(m: 'ride' | 'push' | 'walk') { return this.w[m]; }
  seedNode(s: Seed) { const k = -s.node - 1; return k % 2 === 0 ? this.c.eV[k >> 1]! : this.c.eU[k >> 1]!; }
  seedCost(s: Seed, layer: 'ride' | 'push' | 'walk') { const w = this.w[layer][s.d]!; return w >= INF ? INF : Math.round(w * s.part + s.off / 1.2 * DS); }
  static layerOf(m: StreetMode): 'ride' | 'push' | 'walk' { return m === 'ride' || m === 'lock' ? 'ride' : m === 'push' ? 'push' : 'walk'; }

  /** One street step. For bike share it is walk -> dock -> ride -> dock -> walk; otherwise a single search. */
  private step(mode: StreetMode, back: boolean, s1: Source[], src: number[], bestA: Int32Array, bestB: Int32Array, bestC: Int32Array, limit: () => number, cap: number, walkCap: number, minBikes: number, settle?: (n: number, t: number) => void): Step {
    const layer = Engine.layerOf(mode), c = this.c;
    if (mode !== 'share' && mode !== 'shareBike') { const w1 = this.st.run(this.w.lay[layer], back, s1, bestA, limit, cap, settle); this.stats.settled += this.st.settled; return { w1, layer, s1, src }; }
    const need = mode === 'shareBike';
    const w1 = this.st.run(this.w.lay.walk, back, s1, bestA, limit, walkCap, need ? undefined : settle); this.stats.settled += this.st.settled;
    const sb: Source[] = [], dk: number[] = [], s2: Source[] = [], dk2: number[] = [];
    this.docks.forEach((d, i) => { const t = w1.dist[d.node]!; if (t < INF && (back ? d.free : d.bikes) >= minBikes) { sb.push({ node: d.node, t: t + (back ? DOCK : UNLOCK) }); dk.push(i); } });
    const b = this.st.run(this.w.lay.ride, back, sb, bestB, limit, cap); this.stats.settled += this.st.settled;
    this.docks.forEach((d, i) => { const t = b.dist[d.node]!; if (t < INF && b.par[d.node]! >= 0 && (back ? d.bikes : d.free) >= minBikes) { s2.push({ node: d.node, t: t + (back ? UNLOCK : DOCK) }); dk2.push(i); } });
    // after docking you cannot take another bike on this leg, so these labels may be pruned by "not yet ridden" ones but never the reverse
    if (!need) for (let n = 0; n < c.nN; n++) if (w1.dist[n]! < bestC[n]!) bestC[n] = w1.dist[n]!;
    const w2 = this.st.run(this.w.lay.walk, back, s2, bestC, limit, walkCap, settle); this.stats.settled += this.st.settled;
    return { w1, b, w2, layer, s1, sb, s2, src, dk, dk2 };
  }
  private label(s: Step, mode: StreetMode, n: number) { const b = s.w2 ? s.w2.dist[n]! : INF; return mode === 'shareBike' ? b : Math.min(b, s.w1.dist[n]!); }

  private zeros = new Map<string, Step>();
  forget() { this.zeros.clear(); }
  /**
   * The street leg that touches one end of the trip, counted from zero. Street times do not depend on the clock, so
   * every variant of a plan (and the stop-by-stop analysis) shares this one search and only shifts it in time.
   */
  private zero(mode: StreetMode, back: boolean, seeds: Seed[], sp: Pick<Spec, 'cap' | 'walkCap' | 'minBikes'>): Step {
    const layer = Engine.layerOf(mode), shared = mode === 'share' || mode === 'shareBike', key = [mode === 'lock' ? 'ride' : mode, back, seeds.map(s => `${s.d}:${s.part}`).join(), shared ? `${sp.cap}:${sp.walkCap}:${sp.minBikes}` : layer === 'walk' ? sp.cap : ''].join('|');
    let z = this.zeros.get(key);
    if (!z) {
      const inf = () => new Int32Array(this.c.nN).fill(INF), src = seeds.map(s => ({ node: this.seedNode(s), t: this.seedCost(s, layer), leg: 0 })).filter(s => s.t < INF);
      z = this.step(mode, back, src, src.map((_, i) => -i - 1), inf(), inf(), inf(), () => INF, shared || layer === 'walk' ? sp.cap : INF, sp.walkCap, sp.minBikes);
      if (this.zeros.size >= 8) this.zeros.delete(this.zeros.keys().next().value!); this.zeros.set(key, z);
    }
    return z;
  }
  private shift(z: Step, t0: number, cap: number): Step {
    const mv = (F: Field): Field => { const a = F.dist, dist = new Int32Array(a.length); for (let i = 0; i < a.length; i++) { const t = a[i]!; dist[i] = t >= INF || t > cap ? INF : t + t0; } return { dist, par: F.par, org: F.org }; };
    const whole = (F: Field): Field => { const a = F.dist, dist = new Int32Array(a.length); for (let i = 0; i < a.length; i++) dist[i] = a[i]! >= INF ? INF : a[i]! + t0; return { dist, par: F.par, org: F.org }; };
    return z.w2 ? { ...z, w1: whole(z.w1), b: whole(z.b!), w2: whole(z.w2) } : { ...z, w1: mv(z.w1) };
  }
  /** Time from every node to (back) or from (forward) a point, with no bound but `max`. Used for the get-on / get-off analysis. */
  field(mode: StreetMode, back: boolean, seeds: Seed[], max: number, sp: Pick<Spec, 'cap' | 'walkCap' | 'minBikes'>) {
    const st = this.shift(this.zero(mode, back, seeds, sp), 0, Math.min(max, sp.cap));
    return { at: (n: number) => this.label(st, mode, n), step: st, mode, back, seeds };
  }

  /** `aboard`: the rider is on a vehicle now; the trip starts from whichever of its remaining stops turns out best. */
  search(sp: Spec, day: Day, back: boolean, from: Seed[], to: Seed[], t0: number, bound = INF, aboard?: { stops: { stop: number; t: number }[] }): Found[] {
    const T0 = performance.now(), c = this.c, L = back ? day.bwd : day.fwd, weekday = day.dow > 0 && day.dow < 6;
    const inf = () => new Int32Array(c.nN).fill(INF);
    let goal = bound; const found: Found[] = [];
    const begin = back ? sp.rest : sp.first, finish = back ? sp.first : sp.rest, mid = sp.rest;
    const allK = sp.kinds.reduce((m, k) => m | 1 << KINDS.indexOf(k), 0), firstK = sp.firstKinds.reduce((m, k) => m | 1 << KINDS.indexOf(k), 0) & allK;
    const splitFinish = back && (sp.first !== sp.rest || firstK !== allK);
    const cap = sp.cap, lim = () => goal;
    const toNodes = to.map(s => this.seedNode(s)), toCost = to.map(s => this.seedCost(s, Engine.layerOf(finish)));
    let hitT = INF, hitI = -1;
    const watch = (n: number, t: number) => { for (let i = 0; i < 2; i++) if (toNodes[i] === n && t + toCost[i]! < hitT) { hitT = t + toCost[i]!; hitI = i; if (hitT < goal) goal = hitT; } };
    const steps: Step[] = [], readies: Ready[] = [], alights: Alight[] = [], alightsF: Alight[] = [];
    let bA: Int32Array = inf(), bB: Int32Array = inf(), bC: Int32Array = inf();
    let bestReady = new Int32Array(c.nS).fill(INF), bestAlight = new Int32Array(c.nS).fill(INF);
    // round 0: leave the door
    let s0: Step;
    if (aboard) { const src: Source[] = [], ids: number[] = []; for (const a of aboard.stops) for (let l = this.lkByStop[a.stop]!; l < this.lkByStop[a.stop + 1]!; l++) { src.push({ node: c.lkNode[l]!, t: a.t + c.lkOut[l]!, leg: a.t }); ids.push(l); } s0 = this.step(begin, back, src, ids, bA, bB, bC, lim, cap, sp.walkCap, sp.minBikes); }
    else {
      s0 = this.shift(this.zero(begin, back, from, sp), t0, cap); bA = s0.w1.dist.slice();
      if (s0.w2) { bB = s0.b!.dist.slice(); bC = s0.w2.dist.slice(); if (begin === 'share') for (let n = 0; n < c.nN; n++) if (bA[n]! < bC[n]!) bC[n] = bA[n]!; }
    }
    steps.push(s0);
    if (sp.direct) {
      // the no-vehicle trip is a first leg that happens to reach the goal
      const m = sp.first === 'lock' ? 'ride' : sp.first, st = m === begin || aboard ? s0 : this.step(m, back, from.map(s => ({ node: this.seedNode(s), t: t0 + this.seedCost(s, Engine.layerOf(m)), leg: t0 })).filter(s => s.t < INF), [-1, -2], inf(), inf(), inf(), lim, cap, sp.walkCap, sp.minBikes);
      let bt = INF, bi = -1;
      to.forEach((s, i) => { const t = this.label(st, m, toNodes[i]!) + this.seedCost(s, Engine.layerOf(m)); if (t < bt) { bt = t; bi = i; } });
      if (bt < goal) { goal = bt; const legs: RawLeg[] = []; const src = this.traceStreet(legs, st, m, back, toNodes[bi]!, to[bi]!, from); if (src >= 0) this.offVehicle(legs, src); found.push(this.finish(0, legs, back)); }
    }
    const lk = back ? c.lkOut : c.lkIn, lkRev = back ? c.lkIn : c.lkOut;
    const lockTo = (mode: StreetMode) => mode === 'lock' ? LOCKUP : 0;
    const makeReady = (st: Step, mode: StreetMode, prev?: Alight): Ready => {
      const r: Ready = { t: new Int32Array(c.nS).fill(INF), via: new Int32Array(c.nS).fill(-1), hit: [] };
      const offer = (s: number, t: number, via: number) => { if (mode === 'lock' && !c.rack[s]) return; if (t < bestReady[s]! && t < goal) { if (r.t[s] === INF) r.hit.push(s); bestReady[s] = r.t[s] = t; r.via[s] = via; } };
      for (let l = 0; l < c.lkStop.length; l++) { const t = this.label(st, mode, c.lkNode[l]!); if (t < INF) offer(c.lkStop[l]!, t + lk[l]! + lockTo(mode), l); }
      if (prev) for (const s of prev.hit) { offer(s, prev.t[s]!, -1); for (const x of (back ? this.xfByB : this.xfByA)[s]!) offer(back ? c.xfA[x]! : c.xfB[x]!, prev.t[s]! + c.xfT[x]!, -x - 2); }
      return r;
    };
    readies.push(makeReady(s0, begin));
    // Arriving somewhere early only beats arriving later in the same state. If the first leg is a different mode, may
    // only board some vehicles, or may not finish the trip, its times say nothing about later legs: start afresh.
    if (!back && (sp.first !== sp.rest || firstK !== allK || !sp.direct) || back && !splitFinish && !sp.direct) { bA = inf(); bB = inf(); bC = inf(); bestReady = new Int32Array(c.nS).fill(INF); }

    const scan = (rd: Ready, mask: number, best: Int32Array): Alight => {
      const o: Alight = { t: new Int32Array(c.nS).fill(INF), line: new Int32Array(c.nS), trip: new Int32Array(c.nS), board: new Int16Array(c.nS), pos: new Int16Array(c.nS), hit: [] };
      const firstPos = new Map<number, number>();
      for (const s of rd.hit) { if (this.closed[s] || sp.bike === 'full' && c.noBike[s]) continue; for (let k = L.byStopOff[s]!; k < L.byStopOff[s + 1]!; k++) { const l = L.byStopLine[k]!, p = L.byStopPos[k]!, q = firstPos.get(l); if (q === undefined || p < q) firstPos.set(l, p); } }
      for (const [l, p0] of firstPos) {
        const pat = L.pat[l]!, kind = KINDS.indexOf(c.routes[c.pRoute[pat]!]!.kind); if (!(mask >> kind & 1) || sp.ban?.has(c.pRoute[pat]!)) continue;
        const rule = sp.bike === 'full' ? c.pRule[pat]! : 0; if (rule === 1) continue;
        this.stats.scans++;
        const stops = L.stops[l]!, fl = L.flag[l]!, A = L.arr[l]!, D = L.dep[l]!, m = stops.length, nT = L.trips[l]!.length;
        const h = handling(sp.bike, kind) * DS, slack = (sp.buffer + (kind >= 2 ? 60 : 0)) * DS + h, pre = back ? h : slack, post = back ? slack : h;
        const seg = (t: number, i: number) => rule === 0 || i + 1 >= m || bikeOk(rule, weekday, back ? MIRROR - A[t * m + i + 1]! : D[t * m + i]!, back ? MIRROR - D[t * m + i]! : A[t * m + i + 1]!);
        let trip = -1, bpos = -1;
        for (let i = p0; i < m; i++) {
          const s = stops[i]!, banned = this.closed[s] || sp.bike === 'full' && c.noBike[s];
          if (trip >= 0 && !(fl[i]! & 2) && !banned) {
            const t = A[trip * m + i]! + post;
            if (t < best[s]! && t < goal) { if (o.t[s] === INF) o.hit.push(s); best[s] = o.t[s] = t; o.line[s] = l; o.trip[s] = trip; o.board[s] = bpos; o.pos[s] = i; }
          }
          if (trip >= 0 && !seg(trip, i)) trip = -1;
          const r = rd.t[s]!;
          if (r < INF && i < m - 1 && !(fl[i]! & 1) && !banned) {
            const need = r + pre;
            if (trip < 0 || need <= D[trip * m + i]!) {
              let a = 0, b = trip < 0 ? nT : trip; // first trip leaving at or after `need`
              while (a < b) { const x = (a + b) >> 1; if (D[x * m + i]! >= need) b = x; else a = x + 1; }
              while (a < nT && !seg(a, i)) a++;
              if (a < nT && (trip < 0 || a < trip)) { trip = a; bpos = i; }
            }
          }
        }
      }
      return o;
    };

    const bestFin = splitFinish ? new Int32Array(c.nS).fill(INF) : bestAlight, fA = splitFinish ? inf() : bA, fB = splitFinish ? inf() : bB, fC = splitFinish ? inf() : bC;
    for (let k = 1; k <= sp.rounds; k++) {
      const rd = readies[k - 1]!; if (!rd.hit.length) break;
      const mask = !back && k === 1 ? firstK : allK;
      const al = scan(rd, mask, bestAlight); alights.push(al);
      const af = splitFinish ? scan(rd, firstK, bestFin) : al; alightsF.push(af);
      const gather = (a: Alight, mode: StreetMode) => {
        const s1: Source[] = [], src: number[] = [];
        for (const s of a.hit) if (!(back && mode === 'lock' && !c.rack[s])) for (let l = this.lkByStop[s]!; l < this.lkByStop[s + 1]!; l++) { s1.push({ node: c.lkNode[l]!, t: a.t[s]! + lkRev[l]! + (back ? lockTo(mode) : 0) }); src.push(l); }
        return { s1, src };
      };
      hitT = INF; hitI = -1;
      const fin = () => { const g = gather(af, finish); return this.step(finish, back, g.s1, g.src, fA, fB, fC, lim, cap, sp.walkCap, sp.minBikes, watch); };
      const f = fin();
      if (hitI >= 0 && hitT <= goal) { const legs: RawLeg[] = []; this.trace(legs, k, f, finish, back, toNodes[hitI]!, to[hitI]!, from, steps, readies, alights, af, mid, begin, L); found.push(this.finish(k, legs, back)); }
      if (k === sp.rounds) break;
      const go = splitFinish ? (() => { const g = gather(al, mid); return this.step(mid, back, g.s1, g.src, bA, bB, bC, lim, cap, sp.walkCap, sp.minBikes); })() : f;
      steps.push(go); readies.push(makeReady(go, mid, al));
    }
    this.stats.ms += performance.now() - T0;
    return found;
  }

  // ---- reconstruction. Legs are gathered from the goal back to the start of the search, then put in real order.
  private traceStreet(out: RawLeg[], st: Step, mode: StreetMode, back: boolean, node: number, goal: Seed | null, start: Seed[] | null): number {
    const c = this.c, layer = Engine.layerOf(mode);
    const walkField = (F: Field, lay: 'ride' | 'push' | 'walk', n: number, seed: Seed | null) => {
      const edges: number[] = []; const tEnd = F.dist[n]! + (seed ? this.seedCost(seed, lay) : 0); let p = F.par[n]!;
      while (p >= 0) { edges.push(p); n = back ? c.head(p) : c.tail(p); p = F.par[n]!; }
      return { edges, n, i: -p - 2, t0: F.dist[n]!, tEnd };
    };
    const add = (lay: 'ride' | 'push' | 'walk', r: { edges: number[]; t0: number; tEnd: number }, endSeed: Seed | null, begSeed: Seed | null, tBeg: number) => {
      if (!r.edges.length && !endSeed && !begSeed) return;
      out.push({ t: 'street', layer: lay, edges: r.edges, a: tBeg, b: r.tEnd, ...(endSeed ? { bSeed: endSeed } : {}), ...(begSeed ? { aSeed: begSeed } : {}) });
    };
    let F = st.w1, viaBike = false;
    if (st.w2 && st.w2.dist[node]! < INF && (mode === 'shareBike' || st.w2.dist[node]! <= st.w1.dist[node]!)) viaBike = true;
    if (viaBike) {
      const r2 = walkField(st.w2!, 'walk', node, goal); add('walk', r2, goal, null, r2.t0);
      const dOut = st.dk2![r2.i]!, tOut = st.b!.dist[this.docks[dOut]!.node]!; out.push({ t: 'dock', dock: dOut, take: back, a: tOut, b: r2.t0 });
      const rb = walkField(st.b!, 'ride', this.docks[dOut]!.node, null); add('ride', rb, null, null, rb.t0);
      const dIn = st.dk![rb.i]!, tIn = st.w1.dist[this.docks[dIn]!.node]!; out.push({ t: 'dock', dock: dIn, take: !back, a: tIn, b: rb.t0 });
      node = this.docks[dIn]!.node; goal = null;
    }
    const r = walkField(F, layer, node, goal), s = st.src[r.i]!;
    const beg = s < 0 && start ? start.filter(x => this.seedCost(x, layer) < INF)[r.i] ?? null : null;
    add(layer, r, goal, beg, beg ? r.t0 - this.seedCost(beg, layer) : r.t0);
    return s;
  }
  private trace(out: RawLeg[], k: number, f: Step, finish: StreetMode, back: boolean, node: number, seed: Seed, from: Seed[], steps: Step[], readies: Ready[], alights: Alight[], af: Alight, mid: StreetMode, begin: StreetMode, L: Lines) {
    const c = this.c; const lkRev = back ? c.lkIn : c.lkOut, lk = back ? c.lkOut : c.lkIn;
    let link = this.traceStreet(out, f, finish, back, node, seed, null), stop = c.lkStop[link]!, al = af, tm = al.t[stop]!;
    if (back && finish === 'lock') out.push({ t: 'lock', stop, a: tm + lkRev[link]!, b: tm + lkRev[link]! + LOCKUP });
    out.push({ t: 'link', stop, node: c.lkNode[link]!, into: back, a: tm, b: tm + lkRev[link]! });
    for (let r = k; r >= 1; r--) {
      const l = al.line[stop]!, trip = al.trip[stop]!, bp = al.board[stop]!, ap = al.pos[stop]!, m = L.stops[l]!.length;
      const times = new Int32Array(2 * m);
      for (let i = 0; i < m; i++) { const j = back ? m - 1 - i : i; const A = L.arr[l]![trip * m + i]!, D = L.dep[l]![trip * m + i]!; times[2 * j] = back ? MIRROR - D : A; times[2 * j + 1] = back ? MIRROR - A : D; }
      const b = back ? m - 1 - ap : bp, a = back ? m - 1 - bp : ap;
      out.push({ t: 'ride', pat: L.pat[l]!, trip: L.trips[l]![trip]!, shift: L.dayShift[l]![trip]!, board: b, alight: a, dep: times[2 * b + 1]!, arr: times[2 * a]!, times });
      stop = L.stops[l]![bp]!;
      const rd = readies[r - 1]!, via = rd.via[stop]!, tr = rd.t[stop]!, mode = r === 1 ? begin : mid;
      if (via >= 0) {
        const n = c.lkNode[via]!, extra = mode === 'lock' ? LOCKUP : 0;
        out.push({ t: 'link', stop, node: n, into: !back, a: tr - lk[via]!, b: tr });
        if (extra) out.push({ t: 'lock', stop, a: tr - lk[via]! - extra, b: tr - lk[via]! });
        const s = this.traceStreet(out, steps[r - 1]!, mode, back, n, null, r === 1 ? from : null);
        if (r === 1) { if (s >= 0) this.offVehicle(out, s); break; }
        stop = c.lkStop[s]!; al = alights[r - 2]!; tm = al.t[stop]!;
        out.push({ t: 'link', stop, node: c.lkNode[s]!, into: back, a: tm, b: tm + lkRev[s]! });
      } else {
        al = alights[r - 2]!;
        if (via < -1) { const x = -via - 2, prev = back ? c.xfB[x]! : c.xfA[x]!; out.push({ t: 'xfer', from: c.xfA[x]!, to: c.xfB[x]!, a: al.t[prev]!, b: tr }); stop = prev; }
      }
    }
  }
  private offVehicle(out: RawLeg[], link: number) { const a = out[out.length - 1]!, t = a.t === 'ride' ? a.dep : a.a; out.push({ t: 'link', stop: this.c.lkStop[link]!, node: this.c.lkNode[link]!, into: false, a: t - this.c.lkOut[link]!, b: t }); }
  private finish(rides: number, legs: RawLeg[], back: boolean): Found {
    if (!back) legs.reverse();
    else for (const l of legs) {
      if (l.t === 'ride') continue;
      const a = MIRROR - l.b, b = MIRROR - l.a; l.a = a; l.b = b;
      if (l.t === 'street') { const s = l.aSeed; if (l.bSeed) l.aSeed = l.bSeed; else delete l.aSeed; if (s) l.bSeed = s; else delete l.bSeed; }
    }
    if (!back) for (const l of legs) if (l.t === 'street') l.edges.reverse();
    const t = (l: RawLeg, end: boolean) => l.t === 'ride' ? (end ? l.arr : l.dep) : end ? l.b : l.a;
    return { rides, depart: t(legs[0]!, false), arrive: t(legs[legs.length - 1]!, true), legs };
  }

  /** Street legs from the door to a stop (into) or from a stop to the door, out of a precomputed field. */
  traceField(f: ReturnType<Engine['field']>, stop: number, into: boolean, tAtStop: number): { legs: RawLeg[]; secs: number } | null {
    const c = this.c, lk = into ? c.lkIn : c.lkOut; let best = INF, bl = -1; const lock = f.mode === 'lock' ? LOCKUP : 0;
    for (let l = this.lkByStop[stop]!; l < this.lkByStop[stop + 1]!; l++) { const t = f.at(c.lkNode[l]!) + lk[l]! + lock; if (t < best) { best = t; bl = l; } }
    if (bl < 0 || best >= INF) return null;
    const n = c.lkNode[bl]!, out: RawLeg[] = [];
    this.traceStreet(out, f.step, f.mode, f.back, n, null, f.seeds);
    // field times count from the door; shift them onto the clock
    const x = lk[bl]!;
    if (into) {
      const z = tAtStop - best; out.reverse();
      for (const l of out) if (l.t !== 'ride') { l.a += z; l.b += z; if (l.t === 'street') l.edges.reverse(); }
      if (lock) out.push({ t: 'lock', stop, a: tAtStop - x - lock, b: tAtStop - x });
      out.push({ t: 'link', stop, node: n, into: true, a: tAtStop - x, b: tAtStop });
    } else {
      const z = tAtStop + best;
      for (const l of out) if (l.t !== 'ride') { const a = z - l.b, b = z - l.a; l.a = a; l.b = b; if (l.t === 'street') { const s = l.aSeed; if (l.bSeed) l.aSeed = l.bSeed; else delete l.aSeed; if (s) l.bSeed = s; else delete l.bSeed; } }
      out.unshift({ t: 'link', stop, node: n, into: false, a: tAtStop, b: tAtStop + x });
    }
    return { legs: out, secs: best };
  }
  stopTime(f: ReturnType<Engine['field']>, stop: number, into: boolean) {
    const c = this.c, lk = into ? c.lkIn : c.lkOut; let best = INF; const lock = f.mode === 'lock' ? LOCKUP : 0;
    for (let l = this.lkByStop[stop]!; l < this.lkByStop[stop + 1]!; l++) best = Math.min(best, f.at(c.lkNode[l]!) + lk[l]! + lock);
    return best;
  }
}
