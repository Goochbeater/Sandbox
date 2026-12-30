/** Offline search: landmarks, shops, stations, house numbers and street corners. */
import type { City, LL } from './city.ts';
import type { Pack } from './pack.ts';
export interface Hit extends LL { name: string; sub: string; kind: 'place' | 'station' | 'address' | 'corner' }

const ABBR: Record<string, string> = { st: 'street', ave: 'avenue', av: 'avenue', rd: 'road', blvd: 'boulevard', dr: 'drive', sq: 'square', pl: 'place', ln: 'lane', ct: 'court', pkwy: 'parkway', hwy: 'highway', ter: 'terrace', mass: 'massachusetts', comm: 'commonwealth', mt: 'mount', ctr: 'center', univ: 'university', n: 'north', s: 'south', e: 'east', w: 'west' };
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim();
/** Abbreviations are ambiguous ("St" is street or saint), so a query word may match either spelling. */
const hitWord = (hay: string, w: string) => { const i = hay.startsWith(w) ? 0 : hay.indexOf(' ' + w); const x = ABBR[w]; const j = x ? (hay.startsWith(x) ? 0 : hay.indexOf(' ' + x)) : -1; return i < 0 ? j : j < 0 ? i : Math.min(i, j); };

const city0 = (c: City) => c.meta.id === 'boston';
export class Places {
  c: City; name: string[]; alt: string[]; addr: string[]; key: string[]; lat: any; lon: any; cat: any; rank: any; cats: string[];
  streets: string[]; cities: string[]; sKey: string[]; aOff: Uint32Array; aNum: any; aLat: any; aLon: any;
  stations: { name: string; key: string; lat: number; lon: number; sub: string }[]; corner?: Map<string, number[]>;
  constructor(c: City, p: Pack) {
    this.c = c; const m = p.meta, L = (k: string) => m[k].split('\n') as string[];
    this.name = L('names'); this.alt = L('alt'); this.addr = L('addr'); this.key = this.name.map((n, i) => norm(n + ' ' + this.alt[i]));
    this.lat = p.get('lat'); this.lon = p.get('lon'); this.cat = p.get('cat'); this.rank = p.get('rank'); this.cats = m.cats;
    this.streets = L('streets'); this.cities = L('cities'); this.sKey = this.streets.map(norm);
    const n = p.get('aCnt'); this.aOff = new Uint32Array(n.length + 1); for (let i = 0; i < n.length; i++) this.aOff[i + 1] = this.aOff[i]! + n[i]!;
    this.aNum = p.get('aNum'); this.aLat = p.get('aLat'); this.aLon = p.get('aLon');
    const serve = new Map<string, Set<string>>();
    for (let q = 0; q < c.nP; q++) { const r = c.routes[c.pRoute[q]!]!; if (r.kind === 'bus') continue; for (let k = c.pOff[q]!; k < c.pOff[q + 1]!; k++) { const pr = c.meta.stops.parent[c.pStops[k]!]; if (pr) { if (!serve.has(pr)) serve.set(pr, new Set()); serve.get(pr)!.add(r.kind === 'subway' ? (/^\d Line/.test(r.short) ? r.short : r.long ? r.long.replace(/ Line.*/, '') : r.short) : r.kind === 'rail' ? (city0(c) ? 'Commuter Rail' : 'Sounder') : 'Ferry'); } } }
    this.stations = Object.entries(c.meta.stations as Record<string, any>).map(([k, s]) => ({ name: s.name, key: norm(s.name), lat: s.lat, lon: s.lon, sub: serve.has(k) ? [...serve.get(k)!].join(', ') + ' station' : 'Bus station' }));
  }
  search(q: string, near: LL, limit = 8): Hit[] {
    const k = norm(q); if (!k) return []; const c = this.c, out: { s: number; h: Hit }[] = [];
    const dist = (la: number, lo: number) => c.dist(la, lo, near.lat, near.lon) / 1000;
    const amp = k.split(/ (?:&|and|at) /).filter(Boolean);
    if (amp.length === 2) for (const h of this.corners(amp[0]!, amp[1]!)) out.push({ s: 60 - dist(h.lat, h.lon), h });
    const num = /^(\d+)[a-z]? (.+)$/.exec(k);
    if (num) {
      const n = +num[1]!, ws = num[2]!.split(' ');
      for (let i = 0; i < this.streets.length; i++) {
        const key = this.sKey[i]!; let tail = ws, city = '';
        if (!ws.every(w => hitWord(key, w) >= 0)) { const cy = norm(this.cities[i]!); tail = ws.filter(w => hitWord(key, w) >= 0); if (!tail.length || !ws.every(w => tail.includes(w) || cy.includes(w) || w === 'ma')) continue; city = cy; }
        let b = -1, bd = 1e9; for (let a = this.aOff[i]!; a < this.aOff[i + 1]!; a++) { const d = Math.abs(this.aNum[a] - n) + ((this.aNum[a] - n) % 2 ? 0.5 : 0); if (d < bd) { bd = d; b = a; } }
        if (b < 0 || bd > 60) continue; const la = this.aLat[b] / 1e5, lo = this.aLon[b] / 1e5;
        out.push({ s: 55 + (city ? 12 : 0) + (hitWord(key, tail[0]!) === 0 ? 6 : 0) - bd * 0.25 - dist(la, lo) * 1.2, h: { kind: 'address', name: `${n} ${this.streets[i]}`, sub: this.cities[i] || c.meta.city, lat: la, lon: lo } });
      }
    }
    const ws = k.split(' ');
    const score = (key: string, rank: number, la: number, lo: number) => { let s = 0; for (const w of ws) { const i = hitWord(key, w); if (i < 0) return -1; s += i === 0 ? 7 : 3; } if (key === k) s += 14; else if (key.startsWith(k)) s += 7; return s / Math.sqrt(ws.length) + rank * 2.6 - Math.min(9, dist(la, lo) * 0.55) - key.length * 0.05; };
    for (const s of this.stations) { const v = score(s.key, 9.5, s.lat, s.lon); if (v > 0) out.push({ s: v, h: { kind: 'station', name: s.name, sub: s.sub, lat: s.lat, lon: s.lon } }); }
    for (let i = 0; i < this.name.length; i++) { const la = this.lat[i] / 1e5, lo = this.lon[i] / 1e5, v = score(this.key[i]!, this.rank[i], la, lo); if (v > 0) out.push({ s: v, h: { kind: 'place', name: this.name[i]!, sub: this.addr[i] ? this.addr[i]! : this.cats[this.cat[i]]!, lat: la, lon: lo } }); }
    out.sort((a, b) => b.s - a.s); const seen: Hit[] = [];
    for (const { h } of out) { if (seen.some(x => x.name === h.name && c.dist(x.lat, x.lon, h.lat, h.lon) < 220)) continue; seen.push(h); if (seen.length >= limit) break; }
    return seen;
  }
  private corners(a: string, b: string): Hit[] {
    const c = this.c; if (!this.corner) { this.corner = new Map(); for (let e = 0; e < c.nE; e++) { const n = c.names[c.eName[e]!]!; if (!n) continue; const k = norm(n); let l = this.corner.get(k); if (!l) this.corner.set(k, l = []); l.push(c.eU[e]!, c.eV[e]!); } }
    const pick = (q: string) => { const ws = q.split(' '); const m = new Map<number, string>(); for (const [k, ns] of this.corner!) if (ws.every(w => hitWord(k, w) >= 0)) for (const n of ns) m.set(n, k); return m; };
    const A = pick(a), B = pick(b), out: Hit[] = []; const title = (s: string) => s.replace(/\b[a-z]/g, x => x.toUpperCase());
    for (const [n, k] of A) { const j = B.get(n); if (j && j !== k && !out.some(o => c.dist(o.lat, o.lon, c.lat[n]!, c.lon[n]!) < 120)) out.push({ kind: 'corner', name: `${title(k)} & ${title(j)}`, sub: 'Street corner', lat: c.lat[n]!, lon: c.lon[n]! }); if (out.length > 5) break; }
    return out;
  }
  /** A human name for a dropped pin: the nearest house number, else the street. */
  nameAt(p: LL): string {
    const c = this.c; let b = -1, bd = 70; const la = Math.round(p.lat * 1e5), lo = Math.round(p.lon * 1e5);
    for (let a = 0; a < this.aNum.length; a++) { if (Math.abs(this.aLat[a] - la) > 70 || Math.abs(this.aLon[a] - lo) > 90) continue; const d = c.dist(p.lat, p.lon, this.aLat[a] / 1e5, this.aLon[a] / 1e5); if (d < bd) { bd = d; b = a; } }
    if (b >= 0) { let i = 0, j = this.aOff.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (this.aOff[m]! <= b) i = m; else j = m; } return `${bd < 35 ? '' : 'Near '}${this.aNum[b]} ${this.streets[i]}`; }
    const s = c.snap(p); return (s && c.names[c.eName[s.edge]!]) || 'Dropped pin';
  }
}
