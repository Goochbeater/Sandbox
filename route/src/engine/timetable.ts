/**
 * One service day, laid out for scanning.
 *
 * Trips of a stop pattern are split into lines in which no trip overtakes another, so within a line the first trip
 * you can catch is always the best one to catch. That property is what makes the search exact.
 *
 * A Day can also be read backwards (time negated, stops reversed). Running the same search on the backwards day
 * answers "what is the latest I can leave and still arrive by T".
 */
import { City, DS, KINDS } from './city.ts';

export const DAY = 86400;
/** All internal clocks are offset so they stay positive in both directions. */
export const MIRROR = 400000 * DS;

export interface Lines {
  n: number; pat: Uint16Array; stops: Uint16Array[]; flag: Uint8Array[]; trips: Int32Array[]; dayShift: Int8Array[];
  arr: Int32Array[]; dep: Int32Array[];                       // [trip * nStops + i], tenths of a second
  byStopOff: Uint32Array; byStopLine: Uint16Array; byStopPos: Uint16Array;
}
export interface Day { date: string; dow: number; fwd: Lines; bwd: Lines; exact: boolean; stamp: number }
/** Live corrections: trip -> seconds late per stop position (sparse; the last known value carries forward). */
export type Delays = Map<number, { at: number; late: number }[]>;

export function dateAdd(iso: string, n: number) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const dowOf = (iso: string) => new Date(iso + 'T12:00:00Z').getUTCDay();

/** Index of the service date to use. Outside the published feed, the same weekday of a normal week stands in. */
export function serviceDate(c: City, iso: string): { i: number; exact: boolean } {
  const first = c.meta.dates[0], last = c.meta.dates[1];
  const idx = Math.round((Date.parse(iso) - Date.parse(first)) / 864e5), n = Math.round((Date.parse(last) - Date.parse(first)) / 864e5) + 1;
  if (idx >= 0 && idx < n) return { i: idx, exact: true };
  let i = Math.round((Date.parse(last) - Date.parse(first)) / 864e5) - 20; while (dowOf(dateAdd(first, i)) !== dowOf(iso)) i++;
  return { i, exact: false };
}

export function buildDay(c: City, iso: string, delays?: Delays): Day {
  const today = serviceDate(c, iso), prev = serviceDate(c, dateAdd(iso, -1)), next = serviceDate(c, dateAdd(iso, 1));
  const on = (i: number) => c.meta.active.map((a: string) => a[i] === '1') as boolean[];
  const A = on(today.i), P = on(prev.i), N = on(next.i);
  const pat: number[] = [], trips: number[][] = [], shift: number[][] = [], times: Int32Array[][] = [];
  for (let p = 0; p < c.nP; p++) {
    const n = c.pOff[p + 1]! - c.pOff[p]!, cand: { t: number; s: number; sh: number }[] = [];
    for (let t = c.patTrip[p]!; t < c.patTrip[p + 1]!; t++) {
      const v = c.tSvc[t]!, s = c.tStart[t]!;
      if (A[v]) cand.push({ t, s, sh: 0 });
      if (P[v] && s > DAY - 3 * 3600) cand.push({ t, s: s - DAY, sh: -1 });     // last night's trips still running after midnight
      if (N[v] && s < 6 * 3600) cand.push({ t, s: s + DAY, sh: 1 });            // tomorrow's first trips
    }
    cand.sort((a, b) => a.s - b.s || a.t - b.t);
    const lines: { t: number[]; sh: number[]; x: Int32Array[] }[] = [];
    for (const k of cand) {
      const q = c.patProf[p]! + c.tProf[k.t]!, o = c.profOff[q]!, x = new Int32Array(2 * n);  // arr, dep interleaved
      let clock = k.s; x[0] = x[1] = clock;
      for (let i = 1; i < n; i++) { clock += c.run[o + i - 1]!; x[2 * i] = clock; clock += c.dwell[o + i - 1]!; x[2 * i + 1] = clock; }
      const late = k.sh === 0 || k.sh === -1 ? delays?.get(k.t) : undefined;
      if (late?.length) {
        let j = 0, cur = late[0]!.late;
        for (let i = 0; i < n; i++) { while (j < late.length && late[j]!.at <= i) cur = late[j++]!.late; x[2 * i]! += cur; x[2 * i + 1]! += cur; }
        for (let i = 1; i < 2 * n; i++) if (x[i]! < x[i - 1]!) x[i] = x[i - 1]!;
      }
      for (let i = 0; i < 2 * n; i++) x[i]! *= DS;
      let L = lines.find(l => { const y = l.x[l.x.length - 1]!; for (let i = 0; i < 2 * n; i++) if (x[i]! < y[i]!) return false; return true; });
      if (!L) lines.push(L = { t: [], sh: [], x: [] });
      L.t.push(k.t); L.sh.push(k.sh); L.x.push(x);
    }
    for (const l of lines) { pat.push(p); trips.push(l.t); shift.push(l.sh); times.push(l.x); }
  }
  const mk = (back: boolean): Lines => {
    const n = pat.length, stops: Uint16Array[] = [], flag: Uint8Array[] = [], tr: Int32Array[] = [], sh: Int8Array[] = [], arr: Int32Array[] = [], dep: Int32Array[] = [];
    const cnt = new Uint32Array(c.nS + 1);
    for (let l = 0; l < n; l++) {
      const p = pat[l]!, a = c.pOff[p]!, m = c.pOff[p + 1]! - a, k = trips[l]!.length;
      const s = c.pStops.slice(a, a + m), f = c.pFlag.slice(a, a + m), A2 = new Int32Array(m * k), D2 = new Int32Array(m * k), T = new Int32Array(k), S2 = new Int8Array(k);
      if (back) { s.reverse(); f.reverse(); for (let i = 0; i < m; i++) f[i] = (f[i]! & 1) << 1 | f[i]! >> 1; }
      for (let t = 0; t < k; t++) {
        const src = back ? k - 1 - t : t, x = times[l]![src]!; T[t] = trips[l]![src]!; S2[t] = shift[l]![src]!;
        for (let i = 0; i < m; i++) if (back) { A2[t * m + i] = MIRROR - x[2 * (m - 1 - i) + 1]!; D2[t * m + i] = MIRROR - x[2 * (m - 1 - i)]!; } else { A2[t * m + i] = x[2 * i]!; D2[t * m + i] = x[2 * i + 1]!; }
      }
      stops.push(s); flag.push(f); tr.push(T); sh.push(S2); arr.push(A2); dep.push(D2);
      for (const q of s) cnt[q + 1]!++;
    }
    for (let i = 0; i < c.nS; i++) cnt[i + 1]! += cnt[i]!;
    const w = cnt.slice(), bl = new Uint16Array(cnt[c.nS]!), bp = new Uint16Array(cnt[c.nS]!);
    for (let l = 0; l < n; l++) stops[l]!.forEach((q, i) => { const o = w[q]!++; bl[o] = l; bp[o] = i; });
    return { n, pat: Uint16Array.from(pat), stops, flag, trips: tr, dayShift: sh, arr, dep, byStopOff: cnt, byStopLine: bl, byStopPos: bp };
  };
  return { date: iso, dow: dowOf(iso), fwd: mk(false), bwd: mk(true), exact: today.exact, stamp: Date.now() };
}

/** Full-size bikes: the hours each rule forbids, in seconds of the day, weekdays only (mbta.com/bikes). */
export const RULES = { ALWAYS: 0, NEVER: 1, RUSH: 2, BLUE_IN: 3, BLUE_OUT: 4 } as const;
const H = 3600 * DS;
const WINDOWS: number[][][] = [[], [], [[7 * H, 10 * H], [16 * H, 19 * H]], [[7 * H, 9 * H]], [[16 * H, 18 * H]]];
export function bikeOk(rule: number, weekday: boolean, from: number, to: number): boolean {
  if (rule === 0) return true;
  if (rule === 1) return false;
  if (!weekday) return true;
  for (const [a, b] of WINDOWS[rule]!) if (from < b! && to > a!) return false;
  return true;
}
export const kindIdx = (c: City, pat: number) => KINDS.indexOf(c.routes[c.pRoute[pat]!]!.kind);
