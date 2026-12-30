/** Just enough of the GTFS-realtime protobuf format: vehicle positions, trip updates and alerts. */
class Reader {
  b: Uint8Array; v: DataView; i = 0; end: number;
  constructor(b: Uint8Array) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.end = b.length; }
  /** Unsigned varint. Values past 2^53 lose precision, which only negative numbers reach: see int(). */
  uint() { let r = 0, m = 1, c: number; do { c = this.b[this.i++]!; r += (c & 127) * m; m *= 128; } while (c > 127); return r; }
  int() { let lo = 0, hi = 0, s = 0, c: number; do { c = this.b[this.i++]!; if (s < 28) lo |= (c & 127) << s; else if (s === 28) { lo |= (c & 15) << 28; hi = (c & 127) >> 4; } else if (s < 64) hi |= (c & 127) << (s - 32); s += 7; } while (c > 127); return hi * 4294967296 + (lo >>> 0); }
  each(f: (field: number, wire: number) => boolean) { while (this.i < this.end) { const t = this.uint(); if (!f(t >>> 3, t & 7)) this.skip(t & 7); } }
  skip(w: number) { if (w === 0) this.uint(); else if (w === 1) this.i += 8; else if (w === 5) this.i += 4; else if (w === 2) { const n = this.uint(); this.i += n; } }
  sub() { const n = this.uint(), r = new Reader(this.b.subarray(this.i, this.i + n)); this.i += n; return r; }
  str() { const n = this.uint(), s = new TextDecoder().decode(this.b.subarray(this.i, this.i + n)); this.i += n; return s; }
  f32() { const x = this.v.getFloat32(this.i, true); this.i += 4; return x; }
}
export interface RtVehicle { id: string; trip: string; route: string; lat: number; lon: number; brg: number; at: number; seq: number; stop: string }
export interface RtStop { seq: number; stop: string; arr: number; dep: number; skipped: boolean }
export interface RtTrip { trip: string; route: string; canceled: boolean; stops: RtStop[] }
function walk(b: Uint8Array, want: number, f: (r: Reader) => void) { const top = new Reader(b); top.each((n, w) => { if (n !== 2 || w !== 2) return false; const e = top.sub(); e.each((k, q) => { if (k !== want || q !== 2) return false; f(e.sub()); return true; }); return true; }); }
const tripDesc = (r: Reader) => { const o = { trip: '', route: '', rel: 0 }; r.each(n => { if (n === 1) o.trip = r.str(); else if (n === 5) o.route = r.str(); else if (n === 4) o.rel = r.uint(); else return false; return true; }); return o; };

export function readVehicles(b: Uint8Array): RtVehicle[] {
  const out: RtVehicle[] = [];
  walk(b, 4, r => {
    const o: RtVehicle = { id: '', trip: '', route: '', lat: 0, lon: 0, brg: 0, at: 0, seq: 0, stop: '' };
    r.each(n => {
      if (n === 1) { const t = tripDesc(r.sub()); o.trip = t.trip; o.route = t.route; } else if (n === 2) { const p = r.sub(); p.each(k => { if (k === 1) o.lat = p.f32(); else if (k === 2) o.lon = p.f32(); else if (k === 3) o.brg = p.f32(); else return false; return true; }); }
      else if (n === 3) o.seq = r.uint(); else if (n === 5) o.at = r.uint(); else if (n === 7) o.stop = r.str(); else if (n === 8) { const v = r.sub(); v.each(k => { if (k === 1) { o.id = v.str(); return true; } return false; }); } else return false; return true;
    }); if (o.lat) out.push(o);
  }); return out;
}
export function readTrips(b: Uint8Array): RtTrip[] {
  const out: RtTrip[] = [];
  walk(b, 3, r => {
    const o: RtTrip = { trip: '', route: '', canceled: false, stops: [] };
    r.each(n => {
      if (n === 1) { const t = tripDesc(r.sub()); o.trip = t.trip; o.route = t.route; o.canceled = t.rel === 3; }
      else if (n === 2) {
        const u = r.sub(), s: RtStop = { seq: 0, stop: '', arr: 0, dep: 0, skipped: false }, ev = () => { const e = u.sub(); let t = 0; e.each(k => { if (k === 2) { t = e.int(); return true; } return false; }); return t; };
        u.each(k => { if (k === 1) s.seq = u.uint(); else if (k === 2) s.arr = ev(); else if (k === 3) s.dep = ev(); else if (k === 4) s.stop = u.str(); else if (k === 5) s.skipped = u.uint() === 1; else return false; return true; }); o.stops.push(s);
      } else return false; return true;
    }); out.push(o);
  }); return out;
}
export interface RtAlert { routes: string[]; stops: string[]; effect: number; header: string; from: number; to: number }
export function readAlerts(b: Uint8Array): RtAlert[] {
  const out: RtAlert[] = [];
  walk(b, 5, r => {
    const o: RtAlert = { routes: [], stops: [], effect: 0, header: '', from: 0, to: 0 };
    r.each(n => {
      if (n === 1) { const p = r.sub(); p.each(k => { if (k === 1) o.from = p.uint(); else if (k === 2) o.to = p.uint(); else return false; return true; }); }
      else if (n === 5) { const s = r.sub(); s.each(k => { if (k === 2) o.routes.push(s.str()); else if (k === 5) o.stops.push(s.str()); else return false; return true; }); }
      else if (n === 7) o.effect = r.uint();
      else if (n === 10) { const t = r.sub(); t.each(k => { if (k !== 1) return false; const x = t.sub(); x.each(q => { if (q === 1 && !o.header) { o.header = x.str(); return true; } return false; }); return true; }); }
      else return false; return true;
    }); if (o.header) out.push(o);
  }); return out;
}
