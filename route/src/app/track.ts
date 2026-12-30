/**
 * Following a journey as it happens. Pure logic, no DOM: feed it a clock (preview) or GPS fixes (live) and it says
 * where you are, what to do next, how much time you have in hand and when you will arrive.
 */
import type { Journey, Leg, StreetLeg, TransitLeg } from '../engine/plan.ts';
export interface Pos { lat: number; lon: number; brg: number }
export interface Status {
  phase: 'before' | 'street' | 'move' | 'wait' | 'aboard' | 'done'; leg: number; pos: Pos; eta: number; into: number;
  step: number; toStep: number; legLeft: number; spare: number | null; next: TransitLeg | null; stopIdx: number; stopsLeft: number; offRoute: number;
}
interface Track { pts: [number, number][]; cum: number[]; calls?: number[] }
const KY = 111070, KX = 82280;
const d2 = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
const street = (l: Leg): l is StreetLeg => l.type === 'ride' || l.type === 'walk' || l.type === 'push';

export class Tracker {
  j: Journey; legs: Leg[]; tracks: (Track | null)[]; cur = 0; prog = 0; gps = false; off = 0; lost = 0; fix: Pos | null = null;
  constructor(j: Journey) {
    this.j = j; this.legs = j.legs.map(l => ({ ...l }));
    this.tracks = this.legs.map(l => {
      if (!('coords' in l) || l.coords.length < 2) return null; const cum = [0]; for (let i = 1; i < l.coords.length; i++) cum.push(cum[i - 1]! + d2(l.coords[i - 1]!, l.coords[i]!));
      const t: Track = { pts: l.coords, cum };
      if (l.type === 'transit') { let last = 0; t.calls = l.stops.map((s, i) => { if (i === 0) return 0; if (i === l.stops.length - 1) return cum[cum.length - 1]!; const p = this.project(t, [s.lon, s.lat], last, cum[cum.length - 1]!); return last = Math.max(last, p.at); }); }
      return t;
    });
  }
  private project(t: Track, p: [number, number], from: number, to: number) {
    let best = { at: from, d: 1e9 };
    for (let i = 1; i < t.pts.length; i++) {
      if (t.cum[i]! < from || t.cum[i - 1]! > to) continue; const a = t.pts[i - 1]!, b = t.pts[i]!, ax = (a[0] - p[0]) * KX, ay = (a[1] - p[1]) * KY, bx = (b[0] - p[0]) * KX, by = (b[1] - p[1]) * KY, L = (bx - ax) ** 2 + (by - ay) ** 2;
      const u = L ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / L)) : 0, d = Math.hypot(ax + u * (bx - ax), ay + u * (by - ay)); if (d < best.d) best = { at: Math.max(from, Math.min(to, t.cum[i - 1]! + u * Math.sqrt(L))), d };
    }
    return best;
  }
  private at(t: Track, m: number): Pos {
    let i = 1; while (i < t.pts.length - 1 && t.cum[i]! < m) i++; const a = t.pts[i - 1]!, b = t.pts[i]!, L = t.cum[i]! - t.cum[i - 1]!, u = L ? Math.max(0, Math.min(1, (m - t.cum[i - 1]!) / L)) : 0;
    return { lon: a[0] + (b[0] - a[0]) * u, lat: a[1] + (b[1] - a[1]) * u, brg: (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) * 180 / Math.PI + 360) % 360 };
  }
  private start(i: number): Pos { const l = this.legs[i]!, t = this.tracks[i]; if (t) return this.at(t, 0); return 'lat' in l ? { lat: l.lat, lon: l.lon, brg: 0 } : this.end(i - 1); }
  private end(i: number): Pos { if (i < 0) return this.start(0); const t = this.tracks[i], l = this.legs[i]!; return t ? this.at(t, t.cum[t.cum.length - 1]!) : 'lat' in l ? { lat: l.lat, lon: l.lon, brg: 0 } : this.end(i - 1); }
  /** Metres along a street leg after `s` seconds, following each step's own speed (hills and signals included). */
  private streetDist(l: StreetLeg, t: Track, s: number) { let acc = 0; const total = l.steps.reduce((n, x) => n + x.secs, 0) || 1, k = (l.end - l.start) / total, len = t.cum[t.cum.length - 1]!, sd = l.steps.reduce((n, x) => n + x.dist, 0) || 1; let m = 0; for (const x of l.steps) { const w = x.secs * k; if (s <= acc + w) return (m + x.dist * (w ? (s - acc) / w : 1)) / sd * len; acc += w; m += x.dist; } return len; }
  private streetLeft(l: StreetLeg, t: Track, m: number) { const sd = l.steps.reduce((n, x) => n + x.dist, 0) || 1, total = l.steps.reduce((n, x) => n + x.secs, 0) || 1, k = (l.end - l.start) / total; let x = m / (t.cum[t.cum.length - 1]! || 1) * sd, left = 0; for (const s of l.steps) { if (x >= s.dist) { x -= s.dist; continue; } left += s.secs * k * (1 - x / (s.dist || 1)); x = 0; } return left; }

  /** Preview: everything follows from the clock. */
  tick(now: number) {
    let i = this.cur; while (i < this.legs.length && now >= this.legs[i]!.end) i++;
    this.cur = Math.min(i, this.legs.length - 1); const l = this.legs[this.cur]!, t = this.tracks[this.cur];
    if (i >= this.legs.length) { this.prog = t ? t.cum[t.cum.length - 1]! : 0; return; }
    if (now < l.start || !t) { this.prog = 0; return; }
    if (street(l)) this.prog = this.streetDist(l, t, now - l.start); else if (l.type === 'transit') this.prog = this.transitAt(l, t, now);
  }
  private transitAt(l: TransitLeg, t: Track, now: number) { const c = t.calls!; for (let k = 0; k < l.stops.length - 1; k++) { const a = l.stops[k]!, b = l.stops[k + 1]!; if (now < a.dep) return c[k]!; if (now < b.arr) return c[k]! + (c[k + 1]! - c[k]!) * (now - a.dep) / Math.max(1, b.arr - a.dep); } return c[c.length - 1]!; }
  /** Live: snap a GPS fix to the plan, moving on to the next leg when this one is done. */
  locate(p: Pos, now: number) {
    this.gps = true; this.fix = p; const q: [number, number] = [p.lon, p.lat]; let hit = { leg: this.cur, at: this.prog, d: 1e9 };
    for (let i = this.cur; i < Math.min(this.legs.length, this.cur + 4); i++) {
      const t = this.tracks[i], l = this.legs[i]!;
      if (!t) { if (i === this.cur) { const a = this.start(i); hit = { leg: i, at: 0, d: Math.max(0, d2(q, [a.lon, a.lat]) - 150) }; } continue; }   // inside a station or at a dock
      if (l.type === 'transit' && now < l.start - 90) {          // cannot be aboard yet: being at the stop is being on the plan
        const d = d2(q, t.pts[0]!); if (i === this.cur && d < hit.d) hit = { leg: i, at: 0, d: Math.max(0, d - 150) }; break;
      }
      const r = this.project(t, q, i === this.cur ? Math.max(0, this.prog - 60) : 0, t.cum[t.cum.length - 1]!), bias = i === this.cur ? 0 : 12 + 6 * (i - this.cur);
      if (r.d + bias < hit.d && !(i > this.cur && r.at < 25)) hit = { leg: i, at: r.at, d: r.d + bias };
    }
    this.off = hit.d; const limit = this.legs[hit.leg]!.type === 'transit' ? 120 : 45;
    if (hit.d < limit) { this.cur = hit.leg; this.prog = hit.at; this.lost = 0; } else this.lost++;
    const t = this.tracks[this.cur], l = this.legs[this.cur]!; if (t && street(l) && t.cum[t.cum.length - 1]! - this.prog < 22 && this.cur < this.legs.length - 1) { this.cur++; this.prog = 0; }
    while (!this.tracks[this.cur] && this.cur < this.legs.length - 1 && now > this.legs[this.cur]!.end) { this.cur++; this.prog = 0; }
  }
  /** Put new vehicle times into the plan and push everything after them along. Returns false if a connection is now missed. */
  retime(times: (number[] | null)[], now: number): boolean {
    let k = 0, ok = true, t = 0; const L = this.legs, base = this.j.legs, started = now >= L[0]!.start || this.gps;
    L.forEach((l, i) => {
      const b = base[i]!, gap = i ? b.start - base[i - 1]!.end : 0;
      if (l.type === 'transit') {
        const x = times[k++]; if (x) l.stops.forEach((s, q) => { s.arr = x[2 * (l.board + q)]!; s.dep = x[2 * (l.board + q) + 1]!; });
        l.start = l.stops[0]!.dep; l.end = l.stops[l.stops.length - 1]!.arr; if (i > this.cur && l.start < t - 1) ok = false; t = l.end; return;
      }
      if (i < this.cur) { t = l.end; return; }
      const d = b.end - b.start, prev = i ? L[i - 1]! : null;
      if (i === this.cur && (started || i > 0) && now >= l.start) { if (this.gps && street(l) && this.tracks[i]) l.end = now + this.streetLeft(l, this.tracks[i]!, this.prog); t = l.end; return; }
      l.start = prev ? (prev.type === 'transit' ? prev.end + Math.min(gap, 60) : Math.max(t, prev.end)) : l.start; l.end = l.start + d; t = l.end;
    });
    if (!started) { const f = L.findIndex(l => l.type === 'transit'); if (f > 0) { const shift = L[f]!.start - base[f]!.start; for (let i = 0; i < f; i++) { L[i]!.start = base[i]!.start + shift; L[i]!.end = base[i]!.end + shift; } } }
    return ok;
  }
  status(now: number): Status {
    const l = this.legs[this.cur]!, t = this.tracks[this.cur], lastEnd = this.legs[this.legs.length - 1]!.end, len = t ? t.cum[t.cum.length - 1]! : 0;
    const s: Status = { phase: 'move', leg: this.cur, pos: t ? this.at(t, this.prog) : this.start(this.cur), eta: lastEnd, into: 0, step: 0, toStep: 0, legLeft: len - this.prog, spare: null, next: null, stopIdx: 0, stopsLeft: 0, offRoute: this.off };
    if (this.gps && this.fix && (!t || this.off > 45)) s.pos = this.fix;
    const n = this.legs.findIndex((x, i) => i >= this.cur && x.type === 'transit' && !(i === this.cur && now >= x.start)); if (n >= 0) s.next = this.legs[n] as TransitLeg;
    if (this.cur === this.legs.length - 1 && (this.gps ? t && len - this.prog < 25 : now >= l.end)) { s.phase = 'done'; return s; }
    if (street(l)) {
      const left = t ? this.streetLeft(l, t, this.prog) : 0;
      if (this.gps) { const pace = now + left - l.end; if (now >= l.start || this.prog > 30) { const fixed = this.legs.slice(this.cur + 1).some(x => x.type === 'transit'); s.eta = fixed ? lastEnd : lastEnd + pace; } }
      s.phase = now < l.start && this.prog < 30 ? (this.cur === 0 ? 'before' : 'wait') : 'street';
      const sd = l.steps.reduce((m, x) => m + x.dist, 0) || 1, m = this.prog / (len || 1) * sd; let a = 0, i = 0; while (i < l.steps.length - 1 && a + l.steps[i]!.dist <= m + 8) a += l.steps[i++]!.dist; s.step = i; s.toStep = Math.max(0, a + (l.steps[i]?.dist ?? 0) - m);
      if (s.next) { const between = this.legs.slice(this.cur + 1, n).reduce((x, y) => x + y.end - y.start, 0); s.spare = s.next.start - (Math.max(now, l.start) + left + between); }
    } else if (l.type === 'transit') {
      if (now < l.start && !(this.gps && this.prog > 120)) { s.phase = 'wait'; s.next = l; s.spare = l.start - now; }
      else { s.phase = 'aboard'; const c = t!.calls!; let k = 0; while (k < c.length - 1 && c[k + 1]! <= this.prog + 5) k++; s.stopIdx = k; s.stopsLeft = l.stops.length - 1 - k; }
    } else { s.phase = now < l.start ? 'wait' : 'move'; if (s.next) s.spare = s.next.start - Math.max(now, this.legs.slice(this.cur, n).reduce((x, y) => Math.max(x, y.end), 0)); }
    return s;
  }
  hasBike(): boolean { for (let i = this.cur; i >= 0; i--) { const l = this.legs[i]!; if (l.type === 'lock') return false; if (l.type === 'dock') return !!l.take; } return this.j.family === 'combo' || this.j.family === 'bike' || this.j.family === 'lock'; }
}
