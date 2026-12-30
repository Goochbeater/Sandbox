/** Map tiles from the packs shipped with the app, so the map works with no connection. */
import { addProtocol } from 'maplibre-gl';
import { gunzip } from '../engine/pack.ts';
type TilePack = { idx: Record<string, [number, number]>; base: number; buf: ArrayBuffer };
const packs = new Map<string, Promise<TilePack | null>>();
export function setupTiles(root: string, available: string[]) {
  const have = new Set(available);
  const load = (name: string) => { let p = packs.get(name); if (!p) { p = have.has(name) ? fetch(`${root}base/${name}.bin`).then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(buf => { const n = new DataView(buf).getUint32(4, true); return { idx: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), base: 8 + n, buf }; }).catch(() => { packs.delete(name); return null; }) : Promise.resolve(null); packs.set(name, p); } return p; };
  addProtocol('pack', async req => {
    const [z, x, y] = req.url.slice(7).split('/').map(Number) as [number, number, number];
    const p = await load(z <= 12 ? 'low' : `${x >> (z - 12)}_${y >> (z - 12)}`), e = p?.idx[`${z}/${x}/${y}`];
    if (!p || !e) return { data: new ArrayBuffer(0) };
    return { data: await gunzip(p.buf.slice(p.base + e[0], p.base + e[0] + e[1])) };
  });
}
