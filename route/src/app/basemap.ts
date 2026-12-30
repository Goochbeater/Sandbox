/** Map tiles from the packs shipped with the app, so the map works with no connection. */
import { addProtocol } from 'maplibre-gl';
import { gunzip } from '../engine/pack.ts';
declare const __TEXT_DATA__: boolean;
/** Fetch one data file. The hosted demo carries its data as text (base64 in JSON), because binary files are not served to visitors on a public link. */
export async function dataFile(path: string, progress?: (share: number) => void, expect = 0): Promise<ArrayBuffer> {
  const r = await fetch(__TEXT_DATA__ ? path.replace(/\.bin$/, '.json') : path); if (!r.ok) throw new Error(path + ' ' + r.status);
  let raw: ArrayBuffer;
  if (!progress || !r.body) raw = await r.arrayBuffer();
  else { const rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress(Math.min(1, n / (expect * (__TEXT_DATA__ ? 4 / 3 : 1)))); } const o = new Uint8Array(n); let k = 0; for (const x of parts) { o.set(x, k); k += x.length; } raw = o.buffer; }
  if (!__TEXT_DATA__) return raw;
  const s = atob(JSON.parse(new TextDecoder().decode(raw))[0]), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o.buffer;
}
type TilePack = { idx: Record<string, [number, number]>; base: number; buf: ArrayBuffer };
const packs = new Map<string, Promise<TilePack | null>>(), cities = new Map<string, Set<string>>();
/** Each city has its own tile address, pack://<city>/{z}/{x}/{y}. */
export function setupTiles(city: string, available: string[]) {
  cities.set(city, new Set(available)); if (cities.size > 1) return;
  const load = (city: string, part: string) => { const name = `${city}/base/${part}`; let p = packs.get(name); if (!p) { p = cities.get(city)?.has(part) ? dataFile(`data/${name}.bin`).then(buf => { const n = new DataView(buf).getUint32(4, true); return { idx: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), base: 8 + n, buf }; }).catch(() => { packs.delete(name); return null; }) : Promise.resolve(null); packs.set(name, p); } return p; };
  addProtocol('pack', async req => {
    const [city, ...zxy] = req.url.slice(7).split('/') as [string, ...string[]], [z, x, y] = zxy.map(Number) as [number, number, number];
    const p = await load(city, z <= 12 ? 'low' : `${x >> (z - 12)}_${y >> (z - 12)}`), e = p?.idx[`${z}/${x}/${y}`];
    if (!p || !e) return { data: new ArrayBuffer(0) };
    return { data: await gunzip(p.buf.slice(p.base + e[0], p.base + e[0] + e[1])) };
  });
}
