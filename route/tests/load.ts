import { readFileSync } from 'node:fs';
import { gunzip, readPack } from '../src/engine/pack.ts';
import { City, DS, INF, KINDS, type LL } from '../src/engine/city.ts';
import { RIDERS } from '../src/engine/physics.ts';
import { bikeOk, buildDay, type Day } from '../src/engine/timetable.ts';
import { longest, Streets } from '../src/engine/street.ts';
import { DOCK, Engine, handling, LOCKUP, type Seed, type Spec, UNLOCK } from '../src/engine/search.ts';

const b = readFileSync(new URL(`../public/data/${process.env.CITY ?? 'boston'}/city.bin`, import.meta.url));
export const city = new City(readPack(await gunzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)));
export const engine = (stress = 4, rider = 'steady') => { const w = city.weights(RIDERS[rider]!, stress); return new Engine(city, w, new Streets(city, longest(w.ride, w.push, w.walk)), city.docks); };
export const PLACES: Record<string, LL> = {
  harvard: { lat: 42.3734, lon: -71.1189 }, seaport: { lat: 42.3519, lon: -71.0446 }, jp: { lat: 42.3098, lon: -71.115 }, davis: { lat: 42.3967, lon: -71.1223 },
  watertown: { lat: 42.3656, lon: -71.1838 }, ashmont: { lat: 42.2843, lon: -71.0638 }, arlington: { lat: 42.4153, lon: -71.1565 }, nubian: { lat: 42.3295, lon: -71.0839 }, eastie: { lat: 42.3751, lon: -71.0392 },
};
export function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

/**
 * Reference solver. A textbook Dijkstra with a binary heap over explicit states (place, vehicles used, phase),
 * reading trips straight from the pack rather than from the scanning layout. Slow and simple on purpose.
 */
export function reference(sp: Spec, day: Day, from: Seed[], to: Seed[], t0: number, maxT: number, e: Engine): number[] {
  const c = city, w = e.w, K = sp.rounds, weekday = day.dow > 0 && day.dow < 6;
  const share = sp.rest === 'share';
  const layer = (k: number) => { const m = k === 0 ? sp.first : sp.rest; return m === 'ride' || m === 'lock' ? w.ride : m === 'push' ? w.push : w.walk; };
  const PH = share ? 3 : 1, idx = (n: number, k: number, ph: number) => (n * (K + 1) + k) * PH + ph;
  const here = new Map<number, number>();   // bikes unlocked on the spot: putting one straight back is not a ride
  const dist = new Map<number, number>(), heap: [number, number][] = [];
  const push = (t: number, s: number) => { if (t >= maxT || t >= (dist.get(s) ?? INF)) return; dist.set(s, t); heap.push([t, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = () => { const r = heap[0]!, x = heap.pop()!; if (heap.length) { heap[0] = x; let i = 0; for (;;) { let m = i; for (const q of [2 * i + 1, 2 * i + 2]) if (q < heap.length && heap[q]![0] < heap[m]![0]) m = q; if (m === i) break;[heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return r; };
  const STOP = c.nN; // stop states live after the junctions
  const lkBy = new Map<number, number[]>(), lkSt = new Map<number, number[]>(); c.lkNode.forEach((n, i) => { lkBy.set(n, [...(lkBy.get(n) ?? []), i]); }); c.lkStop.forEach((s, i) => { lkSt.set(s, [...(lkSt.get(s) ?? []), i]); });
  const calls = new Map<number, [number, number][]>(); for (let p = 0; p < c.nP; p++) for (let i = c.pOff[p]!; i < c.pOff[p + 1]!; i++) { const s = c.pStops[i]!; if (!calls.has(s)) calls.set(s, []); calls.get(s)!.push([p, i - c.pOff[p]!]); }
  const trips = new Map<number, Int32Array[]>();
  const L = day.fwd; for (let l = 0; l < L.n; l++) { const m = L.stops[l]!.length; for (let t = 0; t < L.trips[l]!.length; t++) { const x = new Int32Array(2 * m); for (let i = 0; i < m; i++) { x[2 * i] = L.arr[l]![t * m + i]!; x[2 * i + 1] = L.dep[l]![t * m + i]!; } const p = L.pat[l]!; if (!trips.has(p)) trips.set(p, []); trips.get(p)!.push(x); } }
  const out = new Array(K + 1).fill(INF); const dockAt = new Map<number, number[]>(); if (share) e.docks.forEach((d, i) => dockAt.set(d.node, [...(dockAt.get(d.node) ?? []), i]));
  const cost0 = (s: Seed, W: Int32Array) => Math.round(W[s.d]! * s.part + s.off / 1.2 * DS);
  for (const s of from) if (layer(0)[s.d]! < INF) push(t0 + cost0(s, layer(0)), idx(e.seedNode(s), 0, 0));
  while (heap.length) {
    const [t, s] = pop(); if (dist.get(s)! < t) continue;
    const ph = s % PH, r = (s - ph) / PH, k = r % (K + 1), n = (r - k) / (K + 1);
    if (n < STOP) {
      const W = share ? (ph === 1 ? w.ride : w.walk) : layer(k), mustBike = k === 0 && sp.first === 'shareBike';
      const okHere = !share || (ph === 0 && !mustBike) || ph === 2;
      if (okHere && !(k === 0 && !sp.direct)) for (const g of to) if (e.seedNode(g) === n && W[g.d]! < INF) out[k] = Math.min(out[k], t + cost0(g, W));
      for (let a = c.adjOff[n]!; a < c.adjOff[n + 1]!; a++) { const d = c.adj[a]!; if (W[d]! < INF) push(t + W[d]!, idx(c.head(d), k, ph)); }
      if (share && !(k === 0 && sp.first === 'walk')) for (const d of dockAt.get(n) ?? []) { if (ph === 0 && e.docks[d]!.bikes >= sp.minBikes) { const q = idx(n, k, 1); if (t + UNLOCK < (dist.get(q) ?? INF)) here.set(q, t + UNLOCK); push(t + UNLOCK, q); } if (ph === 1 && here.get(s) !== t && e.docks[d]!.free >= sp.minBikes) push(t + DOCK, idx(n, k, 2)); }
      if (okHere && k < K) for (const l of lkBy.get(n) ?? []) { const lock = k === 0 && sp.first === 'lock'; if (lock && !c.rack[c.lkStop[l]!]) continue; push(t + c.lkIn[l]! + (lock ? LOCKUP : 0), idx(STOP + c.lkStop[l]!, k, 0)); }
    } else if (n < STOP + c.nS) {                       // on the platform, ready to board vehicle k+1
      const st = n - STOP; if (sp.bike === 'full' && c.noBike[st]) continue;
      for (const [p, i] of calls.get(st) ?? []) {
        const rt = c.routes[c.pRoute[p]!]!, kind = KINDS.indexOf(rt.kind); if (!(k === 0 ? sp.firstKinds : sp.kinds).includes(rt.kind) || !sp.kinds.includes(rt.kind)) continue;
        const o = c.pOff[p]!, m = c.pOff[p + 1]! - o, rule = sp.bike === 'full' ? c.pRule[p]! : 0; if (c.pFlag[o + i]! & 1) continue;
        const h = handling(sp.bike, kind) * DS, need = t + (sp.buffer + (kind >= 2 ? 60 : 0)) * DS + h;
        const bestAt = new Array(m).fill(INF);
        for (const x of trips.get(p) ?? []) {           // every single trip, no cleverness
          if (x[2 * i + 1]! < need || x[2 * i + 1]! >= maxT) continue;
          for (let j = i + 1; j < m; j++) { if (!bikeOk(rule, weekday, x[2 * j - 1]!, x[2 * j]!)) break; const q = c.pStops[o + j]!; if (!(c.pFlag[o + j]! & 2) && !(sp.bike === 'full' && c.noBike[q])) bestAt[j] = Math.min(bestAt[j], x[2 * j]! + h); }
        }
        for (let j = i + 1; j < m; j++) if (bestAt[j] < INF) push(bestAt[j], idx(STOP + c.nS + c.pStops[o + j]!, k + 1, 0));
      }
    } else {                                            // just got off
      const st = n - STOP - c.nS;
      for (const l of lkSt.get(st) ?? []) push(t + c.lkOut[l]!, idx(c.lkNode[l]!, k, 0));
      if (k < K) { push(t, idx(STOP + st, k, 0)); c.xfA.forEach((a, x) => { if (a === st) push(t + c.xfT[x]!, idx(STOP + c.xfB[x]!, k, 0)); }); }
    }
  }
  return out;
}
