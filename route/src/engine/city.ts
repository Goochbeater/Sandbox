/** The city in memory: street graph, stops, patterns, trips. Built once from the pack. */
import { Varints, type Pack } from './pack.ts';
import { binOf, Fac, SIGNAL_DELAY, speedTables, STEP_PUSH, STEP_WALK, type Rider } from './physics.ts';

export interface RouteInfo { id: string; short: string; long: string; type: number; kind: Kind; color: string; text: string }
export type Kind = 'bus' | 'subway' | 'rail' | 'ferry';
export const KINDS: Kind[] = ['bus', 'subway', 'rail', 'ferry'];
export interface Dock { id: string; name: string; lat: number; lon: number; cap: number; bikes: number; free: number; ebikes: number; node: number }
export interface LL { lat: number; lon: number }
export interface Snap extends LL { edge: number; frac: number; off: number; slat: number; slon: number }
/** 10ths of a second everywhere in the engine, so every sum is an exact integer. */
export const DS = 10;
export const INF = 0x3fffffff;

export class City {
  meta: any; nN: number; nE: number; nS: number; nP: number; nT: number;
  lat: Float64Array; lon: Float64Array; ele: Float64Array; sig: Uint16Array;
  eU: Int32Array; eV: Int32Array; eLen: Float64Array; eAttr: Uint16Array; adjHead: Int32Array; eName: Uint16Array; geoOff: Uint32Array; geo: Int32Array;
  adjOff: Uint32Array; adj: Int32Array;                         // directed edge ids leaving each node: 2e is u->v, 2e+1 is v->u
  sLat: Float64Array; sLon: Float64Array; noBike: Uint8Array; rack: Uint8Array;
  lkStop: Uint16Array; lkNode: Int32Array; lkIn: Uint16Array; lkOut: Uint16Array; xfA: Uint16Array; xfB: Uint16Array; xfT: Uint16Array;
  pOff: Uint32Array; pStops: Uint16Array; pFlag: Uint8Array; pPos: Int32Array; pRoute: Uint16Array; pDir: Uint8Array; pRule: Uint8Array; pShape: Uint16Array; pHead: string[];
  profOff: Uint32Array; patProf: Uint32Array; run: Int16Array; dwell: Int16Array;
  tPat: Uint16Array; tStart: Int32Array; tProf: Uint16Array; tSvc: Uint8Array; tId: Int32Array; patTrip: Uint32Array;
  shapes: Float64Array[]; shapeCum: Float64Array[] = [];
  routes: RouteInfo[]; docks: Dock[]; names: string[];
  private grid = new Map<number, number[]>(); private tripIndex?: Map<string, number>;
  readonly kx: number; readonly ky = 111070;

  constructor(p: Pack) {
    const m = this.meta = p.meta; const g = (n: string) => p.get(n) as any;
    const f = (a: any, k: number) => Float64Array.from(a, (v: any) => v / k);
    this.lat = f(g('nLat'), 1e6); this.lon = f(g('nLon'), 1e6); this.ele = f(g('nEle'), 10); this.sig = g('nSig'); this.nN = this.lat.length;
    this.kx = 111320 * Math.cos((m.box[0] + m.box[2]) / 2 * Math.PI / 180);
    this.eU = g('eU'); const dv = g('eV'); this.nE = this.eU.length; this.eV = Int32Array.from(this.eU, (u, i) => u + dv[i]);
    this.eLen = f(g('eLen'), 10); this.eAttr = g('eAttr'); this.eName = g('eName');
    const cnt = g('eCnt') as Uint8Array, vi = new Varints(p.bytes('eGeo'));
    this.geoOff = new Uint32Array(this.nE + 1); let tot = 0; for (let e = 0; e < this.nE; e++) { this.geoOff[e] = tot; tot += cnt[e]!; } this.geoOff[this.nE] = tot;
    this.geo = new Int32Array(tot * 2);
    // Python rounds halves to even; the start point must be reproduced the same way or every vertex shifts by a unit
    const re = (x: number) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };
    for (let e = 0; e < this.nE; e++) {
      let la = re(this.lat[this.eU[e]!]! * 1e5), lo = re(this.lon[this.eU[e]!]! * 1e5);
      for (let k = this.geoOff[e]!; k < this.geoOff[e + 1]!; k++) { la += vi.next(); lo += vi.next(); this.geo[2 * k] = la; this.geo[2 * k + 1] = lo; }
    }
    this.adjOff = new Uint32Array(this.nN + 1);
    for (let e = 0; e < this.nE; e++) { this.adjOff[this.eU[e]! + 1]!++; this.adjOff[this.eV[e]! + 1]!++; }
    for (let i = 0; i < this.nN; i++) this.adjOff[i + 1]! += this.adjOff[i]!;
    const fill = this.adjOff.slice(); this.adj = new Int32Array(this.nE * 2);
    for (let e = 0; e < this.nE; e++) { this.adj[fill[this.eU[e]!]!++] = 2 * e; this.adj[fill[this.eV[e]!]!++] = 2 * e + 1; }
    this.adjHead = Int32Array.from(this.adj, d => this.head(d));

    this.sLat = f(g('sLat'), 1e5); this.sLon = f(g('sLon'), 1e5); this.nS = this.sLat.length;
    this.noBike = new Uint8Array(this.nS); for (const s of m.stops.nobike) this.noBike[s] = 1;
    this.rack = new Uint8Array(this.nS); for (const s of m.stops.rack) this.rack[s] = 1;
    this.lkStop = g('lkStop'); this.lkNode = g('lkNode'); this.lkIn = g('lkIn'); this.lkOut = g('lkOut'); this.xfA = g('xfA'); this.xfB = g('xfB'); this.xfT = g('xfT');
    const pl = g('pLen') as Uint16Array; this.nP = pl.length; this.pOff = new Uint32Array(this.nP + 1); for (let i = 0; i < this.nP; i++) this.pOff[i + 1] = this.pOff[i]! + pl[i]!;
    this.pStops = g('pStops'); this.pFlag = g('pFlag'); this.pPos = g('pPos');
    this.pRoute = Uint16Array.from(m.patterns, (x: any) => x[0]); this.pDir = Uint8Array.from(m.patterns, (x: any) => x[1]); this.pRule = Uint8Array.from(m.patterns, (x: any) => x[2]);
    this.pShape = Uint16Array.from(m.patterns, (x: any) => x[3]); this.pHead = m.patterns.map((x: any) => x[4]);
    const qp = g('qPat') as Uint16Array; this.run = g('qRun'); this.dwell = g('qDwell');
    this.profOff = new Uint32Array(qp.length + 1); this.patProf = new Uint32Array(this.nP + 1);
    for (let i = 0; i < qp.length; i++) { this.profOff[i + 1] = this.profOff[i]! + pl[qp[i]!]! - 1; this.patProf[qp[i]! + 1]!++; }
    for (let i = 0; i < this.nP; i++) this.patProf[i + 1]! += this.patProf[i]!;
    this.tPat = g('tPat'); this.tStart = g('tStart'); this.tProf = g('tProf'); this.tSvc = g('tSvc'); this.tId = g('tId'); this.nT = this.tPat.length;
    this.patTrip = new Uint32Array(this.nP + 1); for (let t = 0; t < this.nT; t++) this.patTrip[this.tPat[t]! + 1]!++; for (let i = 0; i < this.nP; i++) this.patTrip[i + 1]! += this.patTrip[i]!;
    const sl = g('shLen') as Uint16Array, sv = new Varints(p.bytes('shGeo'));
    this.shapes = Array.from(sl, n => { const o = new Float64Array(n * 2); let la = 0, lo = 0; for (let i = 0; i < n; i++) { la += sv.next(); lo += sv.next(); o[2 * i] = la / 1e5; o[2 * i + 1] = lo / 1e5; } return o; });
    for (const s of this.shapes) { const c = new Float64Array(s.length / 2); for (let i = 1; i < c.length; i++) c[i] = c[i - 1]! + this.dist(s[2 * i - 2]!, s[2 * i - 1]!, s[2 * i]!, s[2 * i + 1]!); this.shapeCum.push(c); }
    this.routes = m.routes; this.docks = m.docks; this.names = m.names;
    for (let e = 0; e < this.nE; e++) if (this.fac(2 * e) !== Fac.None && this.fac(2 * e + 1) !== Fac.None) {
      const seen = new Set<number>(); const pts = this.edgePts(e);
      for (let i = 1; i < pts.length; i++) {
        const n = Math.max(1, Math.ceil(this.dist(pts[i - 1]!.lat, pts[i - 1]!.lon, pts[i]!.lat, pts[i]!.lon) / 80));
        for (let k = 0; k <= n; k++) seen.add(this.cell(pts[i - 1]!.lat + (pts[i]!.lat - pts[i - 1]!.lat) * k / n, pts[i - 1]!.lon + (pts[i]!.lon - pts[i - 1]!.lon) * k / n));
      }
      for (const c of seen) { const l = this.grid.get(c); if (l) l.push(e); else this.grid.set(c, [e]); }
    }
  }
  private cell(la: number, lo: number, di = 0, dj = 0) { return (Math.floor(la / 0.0015) + di) * 1e6 + Math.floor((lo + 180) / 0.002) + dj; }
  dist(a: number, b: number, c: number, d: number) { return Math.hypot((a - c) * this.ky, (b - d) * this.kx); }
  /** Facility, stress and names of a directed edge. */
  fac(d: number): Fac { const a = this.eAttr[d >> 1]!; return (d & 1 ? a >> 4 : a) & 15; }
  lts(d: number) { const a = this.eAttr[d >> 1]!; return ((d & 1 ? a >> 10 : a >> 8) & 3) + 1; }
  head(d: number) { return d & 1 ? this.eU[d >> 1]! : this.eV[d >> 1]!; }
  tail(d: number) { return d & 1 ? this.eV[d >> 1]! : this.eU[d >> 1]!; }
  edgePts(e: number): LL[] {
    const o = [{ lat: this.lat[this.eU[e]!]!, lon: this.lon[this.eU[e]!]! }];
    for (let k = this.geoOff[e]!; k < this.geoOff[e + 1]!; k++) o.push({ lat: this.geo[2 * k]! / 1e5, lon: this.geo[2 * k + 1]! / 1e5 });
    o.push({ lat: this.lat[this.eV[e]!]!, lon: this.lon[this.eV[e]!]! }); return o;
  }
  /** Nearest point on any walkable street. */
  snap(p: LL): Snap | null {
    let best: Snap | null = null, bestCost = 1e9;
    for (let r = 0; r <= 8; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const e of this.grid.get(this.cell(p.lat, p.lon, i, j)) ?? []) {
          // start people on a street rather than a plaza footpath a few metres nearer
          const extra = this.fac(2 * e) >= Fac.Foot && this.fac(2 * e + 1) >= Fac.Foot ? 25 : 0;
          const pts = this.edgePts(e); let run = 0, hit = -1, hx = 0, hy = 0, hd: number = bestCost - extra;
          for (let k = 1; k < pts.length; k++) {
            const ax = (pts[k - 1]!.lon - p.lon) * this.kx, ay = (pts[k - 1]!.lat - p.lat) * this.ky, bx = (pts[k]!.lon - p.lon) * this.kx, by = (pts[k]!.lat - p.lat) * this.ky;
            const L = Math.hypot(bx - ax, by - ay), t = L ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / (L * L))) : 0;
            const x = ax + t * (bx - ax), y = ay + t * (by - ay), d = Math.hypot(x, y);
            if (d < hd) { hd = d; hit = run + t * L; hx = x; hy = y; }
            run += L;
          }
          if (hit >= 0) bestCost = hd + extra;
          if (hit >= 0) best = { lat: p.lat, lon: p.lon, edge: e, frac: run ? hit / run : 0, off: hd, slat: p.lat + hy / this.ky, slon: p.lon + hx / this.kx };
        }
      }
      if (best && bestCost < r * 120) break;   // nothing in a farther ring can be nearer
    }
    return best;
  }
  /** Travel time of every directed edge in tenths of a second, for riding (with pushing where riding is not allowed or too stressful), pushing and walking. */
  weights(r: Rider, maxStress: number) {
    const T = speedTables(r), n = this.nE * 2, ride = new Int32Array(n), push = new Int32Array(n), walk = new Int32Array(n);
    for (let d = 0; d < n; d++) {
      const e = d >> 1, f = this.fac(d), L = this.eLen[e]!, v = this.head(d), u = this.tail(d);
      const b = binOf((this.ele[v]! - this.ele[u]!) / Math.max(L, 12)), s = this.sig[v]! && this.sig[v] !== this.sig[u] ? SIGNAL_DELAY : 0;
      if (f === Fac.None) { ride[d] = push[d] = walk[d] = INF; continue; }
      const w = f === Fac.Steps ? L / STEP_WALK : L * T.walk[b]!, p = f === Fac.Steps ? L / STEP_PUSH : L * T.push[b]!;
      const rough = this.eAttr[e]! >> 12 & 1;
      const can = f < Fac.Foot && this.lts(d) <= maxStress;
      // roads you may ride but not walk along (few) stay rideable only within the stress limit
      const c = !can ? p : L * (f === Fac.Path ? Math.max(T.path[b]!, rough ? T.rough[b]! : 0) : rough ? T.rough[b]! : T.ride[b]!);
      ride[d] = Math.max(1, Math.round((c + s) * DS)); push[d] = Math.max(1, Math.round((p + s) * DS)); walk[d] = Math.max(1, Math.round((w + s) * DS));
    }
    // the same times laid out in the order the search reads them: leaving each junction, and arriving at it
    const lay = (x: Int32Array) => ({ out: Int32Array.from(this.adj, d => x[d]!), into: Int32Array.from(this.adj, d => x[d ^ 1]!) });
    return { ride, push, walk, lay: { ride: lay(ride), push: lay(push), walk: lay(walk) } };
  }
  rides(d: number, maxStress: number) { return this.fac(d) < Fac.Foot && this.lts(d) <= maxStress; }
  tripName(t: number): string { const v = this.tId[t]!; return v < 0 ? this.meta.tripIds[-v - 1] : String(v); }
  tripByName(id: string): number | undefined {
    if (!this.tripIndex) { this.tripIndex = new Map(); for (let t = 0; t < this.nT; t++) this.tripIndex.set(this.tripName(t), t); }
    return this.tripIndex.get(id);
  }
  /** Point and heading at a distance along a pattern's shape. */
  along(shape: number, m: number): { lat: number; lon: number; brg: number } {
    const c = this.shapeCum[shape]!, s = this.shapes[shape]!; let a = 0, b = c.length - 1;
    while (b - a > 1) { const h = (a + b) >> 1; if (c[h]! <= m) a = h; else b = h; }
    const t = c[b]! > c[a]! ? Math.max(0, Math.min(1, (m - c[a]!) / (c[b]! - c[a]!))) : 0;
    const la = s[2 * a]!, lo = s[2 * a + 1]!, lb = s[2 * b]!, lp = s[2 * b + 1]!;
    return { lat: la + (lb - la) * t, lon: lo + (lp - lo) * t, brg: (Math.atan2((lp - lo) * this.kx, (lb - la) * this.ky) * 180 / Math.PI + 360) % 360 };
  }
}
