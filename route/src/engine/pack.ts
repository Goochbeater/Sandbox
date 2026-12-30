/** Reader for the city pack written by pipeline/pack.py. */
export type Arr = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array;
export interface Pack<M = any> { meta: M; get(name: string): Arr; bytes(name: string): Uint8Array }

export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // a server may already have unzipped it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function readPack<M = any>(raw: ArrayBuffer): Pack<M> {
  const n = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const base = 4 + n;
  const index = new Map<string, any[]>(head.sections.map((s: any[]) => [s[0], s]));
  const make: Record<string, any> = { int8: Int8Array, uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array, int32: Int32Array };
  const bytes = (name: string) => { const s = index.get(name)!; return new Uint8Array(raw, base + s[4], s[5]); };
  return {
    meta: head.meta, bytes,
    get(name) {
      const s = index.get(name); if (!s) throw new Error('missing section ' + name);
      const [, type, len, enc] = s as [string, string, number, string];
      const src = bytes(name), out = new make[type](len) as Arr, w = out.BYTES_PER_ELEMENT;
      const shuffled = enc.includes('s'), delta = enc.includes('d');
      let prev = 0;
      for (let i = 0; i < len; i++) {
        let v = 0;
        for (let k = 0; k < w; k++) v |= (shuffled ? src[k * len + i]! : src[i * w + k]!) << (8 * k);
        if (delta) prev = v = (prev + v) | 0;
        out[i] = v;
      }
      return out;
    },
  };
}

/** Zig-zag varint stream. */
export class Varints {
  i = 0; b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; }
  next(): number {
    let r = 0, s = 0, c: number;
    do { c = this.b[this.i++]!; r |= (c & 127) << s; s += 7; } while (c > 127);
    return (r >>> 1) ^ -(r & 1);
  }
}
