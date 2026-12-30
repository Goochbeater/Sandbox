/** Multi-source shortest paths over the street graph with integer times, using a bucket queue (Dial's algorithm). */
import { City, INF } from './city.ts';

export interface Field { dist: Int32Array; par: Int32Array; org: Int32Array } // par: directed edge used to get here, or -(source index) - 2
export const newField = (c: City): Field => ({ dist: new Int32Array(c.nN).fill(INF), par: new Int32Array(c.nN).fill(-1), org: new Int32Array(c.nN) });
export interface Source { node: number; t: number; leg?: number } // leg: when this leg started, for the ride-length cap

export class Streets {
  private bits: number; private size: number; private heads: Int32Array; private nodeOf: Int32Array; private nextOf: Int32Array;
  c: City; settled = 0;
  constructor(c: City, longest: number) {
    this.c = c; this.bits = Math.ceil(Math.log2(longest + 2)); this.size = 1 << this.bits;
    this.heads = new Int32Array(this.size).fill(-1); this.nodeOf = new Int32Array(1 << 16); this.nextOf = new Int32Array(1 << 16);
  }
  /**
   * @param w      weights in adjacency order
   * @param back   true: walk the graph against the arrows (times are mirrored)
   * @param best   shared best-known time per node; a node is only entered if it improves on it
   * @param limit  () => current bound; nothing at or beyond it is explored
   * @param cap    longest allowed leg
   */
  run(w: { out: Int32Array; into: Int32Array }, back: boolean, sources: Source[], best: Int32Array, limit: () => number, cap = INF, onSettle?: (node: number, t: number) => void, into?: Field): Field {
    const c = this.c, F = into ?? newField(c), { dist, par, org } = F, mask = this.size - 1, heads = this.heads, W = back ? w.into : w.out, { adjOff, adjHead, adj } = c, flip = back ? 1 : 0;
    let nodeOf = this.nodeOf, nextOf = this.nextOf, top = 0, live = 0, si = 0;
    const order = sources.map((_, i) => i).sort((a, b) => sources[a]!.t - sources[b]!.t);
    if (!order.length) return F;
    let now = sources[order[0]!]!.t; this.settled = 0;
    const push = (n: number, t: number) => {
      if (top === nodeOf.length) { const a = new Int32Array(top * 2); a.set(nodeOf); const b = new Int32Array(top * 2); b.set(nextOf); this.nodeOf = nodeOf = a; this.nextOf = nextOf = b; }
      nodeOf[top] = n; nextOf[top] = heads[t & mask]!; heads[t & mask] = top++; live++;
    };
    while (live > 0 || si < order.length) {
      if (live === 0) now = Math.max(now, sources[order[si]!]!.t);
      if (now >= limit()) break;
      while (si < order.length && sources[order[si]!]!.t <= now) {        // sources join when the clock reaches them
        const i = order[si++]!, s = sources[i]!;
        if (s.t < best[s.node]!) { best[s.node] = dist[s.node] = s.t; par[s.node] = -i - 2; org[s.node] = s.leg ?? s.t; push(s.node, s.t); }
      }
      let q = heads[now & mask]!;
      while (q >= 0) {
        heads[now & mask] = nextOf[q]!; live--;
        const u = nodeOf[q]!;
        if (dist[u] === now) {
          dist[u] = now; this.settled++;
          if (onSettle) onSettle(u, now);
          const org0 = org[u]!, last = org0 + cap;
          for (let k = adjOff[u]!, e = adjOff[u + 1]!; k < e; k++) {
            const t = now + W[k]!, v = adjHead[k]!;            // unusable directions weigh INF and fail both tests
            if (t < best[v]! && t <= last) { best[v] = dist[v] = t; par[v] = adj[k]! ^ flip; org[v] = org0; push(v, t); }
          }
        }
        q = heads[now & mask]!;
      }
      now++;
    }
    if (live > 0) heads.fill(-1);
    return F;
  }
}
/** Longest usable edge, which sizes the bucket ring. */
export const longest = (...ws: Int32Array[]) => { let m = 0; for (const w of ws) for (let i = 0; i < w.length; i++) if (w[i]! < INF && w[i]! > m) m = w[i]!; return m; };
