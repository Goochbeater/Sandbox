"""OSM -> routable bike/walk graph.

Every edge carries, per direction, what kind of riding it is (facility), how stressful it is
(LTS 1-4, after Mekuria, Furth & Nixon 2012) and whether you must get off and push. Nodes carry
elevation and a traffic-signal cluster id. Transit stops and bike-share docks are projected onto
the nearest walkable edge and become real nodes, so access times are exact to the metre.
"""
import collections, csv, io, json, math, pickle, sys, urllib.request
import numpy as np, osmium
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
from config import *

PATH, PROTECTED, LANE, QUIET, SHARED, BUSY, FOOT, STEPS, NONE = range(9)
UNPAVED = {"unpaved", "gravel", "dirt", "ground", "fine_gravel", "compacted", "grass", "sand", "earth", "mud",
           "pebblestone", "woodchips", "cobblestone", "sett", "unhewn_cobblestone", "cobblestone:flattened"}
YES = {"yes", "designated", "permissive", "official"}
ROADS = {"trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link",
         "unclassified", "residential", "living_street", "service", "track", "busway", "road"}

def mph(v):
    if not v: return 25
    try:
        n = float(v.split()[0]); return n if "mph" in v else n / 1.609
    except ValueError: return 25

def classify(T):
    """-> None (unusable), 'aux' (sidewalks/crossings: only used to stitch paths to streets), or attributes."""
    h = T["highway"]
    foot, bike, access = T.get("foot"), T.get("bicycle"), T.get("access")
    if access in ("private", "no") and foot not in YES and bike not in YES: return None
    if T.get("area") == "yes": return None
    if h == "service" and T.get("service") in ("parking_aisle", "driveway", "drive-through"): return None
    rough = int(T.get("surface") in UNPAVED)
    span = int(T.get("bridge", "no") != "no" or T.get("tunnel", "no") != "no")
    name = T.get("name", "")
    if h == "steps":
        return None if foot == "no" else (name, STEPS, STEPS, 1, 1, rough, span)
    if h in ("footway", "path", "cycleway", "pedestrian", "bridleway"):
        if h == "footway" and T.get("footway") in ("sidewalk", "crossing", "traffic_island", "access_aisle", "link") and bike not in ("designated",):
            return "aux"
        if h == "path" and T.get("path") in ("sidewalk", "crossing") and bike not in ("designated",): return "aux"
        if foot == "no" and bike not in YES and h != "cycleway": return None
        ride = (h == "cycleway" and bike not in ("no", "dismount")) or bike in YES or (h == "path" and bike not in ("no", "dismount"))
        if h == "bridleway": ride = False
        if not ride: return (name, FOOT, FOOT, 1, 1, rough, span)
        ow = T.get("oneway:bicycle") or (T.get("oneway") if h == "cycleway" else None)
        f = b = PATH
        if ow == "yes": b = FOOT
        elif ow == "-1": f = FOOT
        return (name, f, b, 1, 1, rough, span)
    if h not in ROADS: return None
    if h == "busway" and bike not in YES: return None
    trunk = h.startswith("trunk")
    cw = {k: T.get("cycleway" + k) for k in ("", ":left", ":right", ":both")}
    has_cw = any(v and v not in ("no", "none") for v in cw.values())
    ride = bike not in ("no", "dismount") and T.get("motorroad") != "yes"
    walk = foot != "no" and T.get("motorroad") != "yes"
    if trunk:
        ride = ride and (bike in YES or has_cw)
        walk = foot in YES or T.get("sidewalk") in ("both", "left", "right", "yes", "separate") or any(
            T.get("sidewalk:" + s) in ("yes", "separate") for s in ("both", "left", "right"))
    if not ride and not walk: return None
    base = h.replace("_link", "")
    speed = mph(T.get("maxspeed"))
    try: lanes = int(T.get("lanes", "2").split(";")[0])
    except ValueError: lanes = 2
    one = T.get("oneway")
    if T.get("junction") in ("roundabout", "circular") and not one: one = "yes"
    fwd_ok, back_ok = one != "-1", one not in ("yes", "true", "1")
    contra = T.get("oneway:bicycle") == "no" or (cw[""] or "").startswith("opposite") or (cw[":left"] or "").startswith("opposite") \
        or T.get("cycleway:left:oneway") in ("-1", "no") or T.get("cycleway:right:oneway") in ("-1", "no")
    if one in ("yes", "true", "1") and contra: back_ok = True
    if one == "-1" and contra: fwd_ok = True
    def lane(*keys):
        best = None
        for k in keys:
            v = cw[k]
            if v in ("track", "separate"): return PROTECTED
            if v in ("lane", "opposite_lane", "yes", "shoulder", "buffered_lane"): best = LANE
            if v in ("share_busway", "shared_lane", "shared") and best is None: best = SHARED
        return best
    if one in ("yes", "true", "1"):
        lf = lane(":right", ":both", "") or (lane(":left") if T.get("cycleway:left:oneway") != "-1" else None)
        lb = lane(":left", ":both") if contra else None
    else:
        lf, lb = lane(":right", ":both", ""), lane(":left", ":both", "")
        if T.get("cycleway:right:oneway") == "no": lb = lb or lane(":right")
        if T.get("cycleway:left:oneway") in ("no", "-1"): lf = lf or lane(":left")
    def rate(l):
        if l == PROTECTED: return PROTECTED, 1
        small = base in ("residential", "living_street", "service", "track", "unclassified", "busway", "road")
        if l == LANE: return LANE, 2 if small or (speed <= 25 and lanes <= 2) else 3
        if small: return QUIET, 1 if base in ("living_street", "track") else 2
        if base == "tertiary": return SHARED, 3
        if l == SHARED and speed <= 25: return SHARED, 3
        return BUSY, 3 if base == "secondary" and speed <= 25 and lanes <= 2 else 4
    ff, sf = rate(lf); fb, sb = rate(lb)
    off = FOOT if walk else NONE
    if not (ride and fwd_ok): ff, sf = off, 1
    if not (ride and back_ok): fb, sb = off, 1
    return (name, ff, fb, sf, sb, rough, span)

def main():
    loc, kept, aux, signals = {}, [], [], set()
    pois, wanted = [], ("name",)
    for o in osmium.FileProcessor(str(RAW / "boston.osm.pbf")).with_locations():
        if o.is_node():
            h = o.tags.get("highway")
            if h == "traffic_signals" or (h == "crossing" and o.tags.get("crossing") == "traffic_signals"): signals.add(o.id)
        elif o.is_way() and "highway" in o.tags:
            a = classify(o.tags)
            if a is None: continue
            refs = []
            for n in o.nodes:
                if n.location.valid():
                    loc[n.ref] = (n.lat, n.lon); refs.append(n.ref)
            run = []
            for r in refs + [None]:   # clip to the box
                if r is not None and inside(*loc[r]):
                    if not run or run[-1] != r: run.append(r)
                else:
                    if len(run) > 1: (aux if a == "aux" else kept).append((run, a))
                    run = []
    print("ways kept", len(kept), "aux", len(aux))
    def d(a, b):
        (la, lo), (lb, lp) = loc[a], loc[b]
        return math.hypot((la-lb)*KY, (lo-lp)*KX)

    # raw segment graph: seg[(u,v)] -> attrs from u to v
    segs = {}
    adj = collections.defaultdict(set)
    def add(u, v, a):
        if u == v: return
        name, ff, fb, sf, sb, rough, span = a
        old = segs.get((u, v))
        if old and old[1] <= ff: return
        segs[(u, v)] = (name, ff, fb, sf, sb, rough, span)
        segs[(v, u)] = (name, fb, ff, sb, sf, rough, span)
        adj[u].add(v); adj[v].add(u)
    for refs, a in kept:
        for u, v in zip(refs, refs[1:]): add(u, v, a)

    # stitch: paths often only touch streets through mapped crossings. Replace the dropped sidewalk web by
    # short push-your-bike connectors wherever they shorten the trip.
    import heapq
    aadj = collections.defaultdict(list)
    for refs, _ in aux:
        for u, v in zip(refs, refs[1:]):
            w = d(u, v); aadj[u].append((v, w)); aadj[v].append((u, w))
    offstreet = set()
    for refs, a in kept:
        if a[1] in (PATH, FOOT, STEPS) and a[2] in (PATH, FOOT, STEPS): offstreet.update(refs)
    def near(src, limit, graph):
        dist, q = {src: 0.0}, [(0.0, src)]
        while q:
            x, u = heapq.heappop(q)
            if x > dist[u]: continue
            for v, w in graph(u):
                y = x + w
                if y <= limit and y < dist.get(v, 1e9): dist[v] = y; heapq.heappush(q, (y, v))
        return dist
    kg = lambda u: [(v, d(u, v)) for v in adj[u]]
    conn = 0
    for p in [n for n in offstreet if n in aadj]:
        # search the dropped web, stopping at the first kept node on each branch
        dist, q, hits = {p: 0.0}, [(0.0, p)], []
        while q:
            x, u = heapq.heappop(q)
            if x > dist[u]: continue
            if u != p and u in adj: hits.append((u, x)); continue
            for v, w in aadj[u]:
                y = x + w
                if y <= 90 and y < dist.get(v, 1e9): dist[v] = y; heapq.heappush(q, (y, v))
        if not hits: continue
        have = near(p, max(h[1] for h in hits) * 1.8 + 10, kg)
        for u, x in sorted(hits, key=lambda h: h[1])[:4]:
            if have.get(u, 1e9) > x * 1.8:
                add(p, u, ("", FOOT, FOOT, 1, 1, 0, 0)); conn += 1
    print("connectors", conn)

    # keep the main connected component
    seen, best = set(), []
    for s in list(adj):
        if s in seen: continue
        comp, st = [], [s]; seen.add(s)
        while st:
            u = st.pop(); comp.append(u)
            for v in adj[u]:
                if v not in seen: seen.add(v); st.append(v)
        if len(comp) > len(best): best = comp
    main_set = set(best); print("component", len(best), "of", len(adj))

    # ---- project stops, station entrances and docks onto the nearest walkable segment
    points = pickle.load(open(WORK / "points.pkl", "rb"))   # [(key, lat, lon)]
    cell = 0.0015; grid = collections.defaultdict(list)
    for (u, v) in segs:
        if u < v and u in main_set and segs[(u, v)][1] != NONE and segs[(v, u)][1] != NONE:
            (a, b), (c, e) = loc[u], loc[v]
            for i in range(int(min(a, c)/cell), int(max(a, c)/cell)+1):
                for j in range(math.floor(min(b, e)/cell), math.floor(max(b, e)/cell)+1): grid[(i, j)].append((u, v))
    nid = -1; place = {}; cuts = collections.defaultdict(list); far = 0
    for key, la, lo in points:
        bestd = (1e9,)
        for rad in (1, 3):
            ci, cj = int(la/cell), math.floor(lo/cell)
            for i in range(ci-rad, ci+rad+1):
                for j in range(cj-rad, cj+rad+1):
                    for u, v in grid.get((i, j), ()):
                        ax, ay = (loc[u][1]-lo)*KX, (loc[u][0]-la)*KY
                        bx, by = (loc[v][1]-lo)*KX, (loc[v][0]-la)*KY
                        L = (bx-ax)**2 + (by-ay)**2
                        t = 0 if L == 0 else max(0, min(1, -(ax*(bx-ax)+ay*(by-ay))/L))
                        x = math.hypot(ax+t*(bx-ax), ay+t*(by-ay))
                        if x < bestd[0]: bestd = (x, u, v, t)
            if bestd[0] < 100: break
        if bestd[0] > 200: far += 1; continue
        x, u, v, t = bestd
        L = d(u, v)
        if t*L < 4: place[key] = (u, x)
        elif (1-t)*L < 4: place[key] = (v, x)
        else:
            hit = next((n for tt, n in cuts[(u, v)] if abs(tt-t)*L < 4), None)
            if hit is None:
                hit = nid; nid -= 1
                loc[hit] = (loc[u][0]+t*(loc[v][0]-loc[u][0]), loc[u][1]+t*(loc[v][1]-loc[u][1])); cuts[(u, v)].append((t, hit))
            place[key] = (hit, x)
    for (u, v), cs in cuts.items():
        a, b = segs.pop((u, v)), segs.pop((v, u)); adj[u].discard(v); adj[v].discard(u)
        chain = [u] + [n for _, n in sorted(cs)] + [v]
        for p, q in zip(chain, chain[1:]):
            segs[(p, q)], segs[(q, p)] = a, b; adj[p].add(q); adj[q].add(p); main_set.add(p); main_set.add(q)
    print("placed", len(place), "too far", far)

    # ---- contract degree-2 chains
    must = {n for n, _ in place.values()} | {s for s in signals if s in main_set}
    def key(u, v): return segs[(u, v)]
    nodes = set()
    for u in main_set:
        nb = list(adj[u])
        if len(nb) != 2 or u in must or key(nb[0], u) != key(u, nb[1]): nodes.add(u)
    edges, done = [], set()
    def walk(u, v):
        chain = [u, v]
        while chain[-1] not in nodes:
            a, b = adj[chain[-1]]; chain.append(b if a == chain[-2] else a)
        return chain
    for u in list(nodes):
        for v in adj[u]:
            if (u, v) in done: continue
            ch = walk(u, v); done.add((u, v)); done.add((ch[-1], ch[-2]))
            # split long chains so hills inside them are seen
            total, last, piece = 0.0, 0, 0.0
            for i in range(1, len(ch)):
                piece += d(ch[i-1], ch[i])
                if (piece > 160 and i < len(ch)-1) or i == len(ch)-1:
                    edges.append((ch[last:i+1], key(u, v))); nodes.add(ch[last]); nodes.add(ch[i]); last, piece = i, 0.0
    # loops (u==v) and duplicates are useless for shortest paths
    uniq = {}
    for ch, a in edges:
        if ch[0] == ch[-1]: continue
        L = sum(d(p, q) for p, q in zip(ch, ch[1:]))
        k = (min(ch[0], ch[-1]), max(ch[0], ch[-1]), a[1:5] if ch[0] < ch[-1] else (a[2], a[1], a[4], a[3]))
        if k not in uniq or uniq[k][2] > L: uniq[k] = (ch, a, L)
    edges = list(uniq.values())
    used = sorted({n for ch, _, _ in edges for n in (ch[0], ch[-1])}, key=lambda n: (round(loc[n][0]/0.004), loc[n][1]))
    idx = {n: i for i, n in enumerate(used)}
    print("graph nodes", len(used), "edges", len(edges), "km", round(sum(e[2] for e in edges)/1000))

    # ---- elevation
    lat = np.array([loc[n][0] for n in used]); lon = np.array([loc[n][1] for n in used])
    elev = elevation(lat, lon)
    m = len(edges)
    eu = np.array([idx[e[0][0]] for e in edges]); ev = np.array([idx[e[0][-1]] for e in edges]); el = np.array([max(e[2], 1.0) for e in edges])
    span = np.array([e[1][6] for e in edges], bool)
    ground = np.zeros(len(used), bool); ground[eu[~span]] = True; ground[ev[~span]] = True
    raw = elev.copy()
    w = 1.0/np.maximum(el, 8)
    for it in range(400):          # decks and tunnels: harmonic interpolation between their ground ends
        num = np.zeros(len(used)); den = np.zeros(len(used))
        np.add.at(num, eu, w*elev[ev]); np.add.at(num, ev, w*elev[eu]); np.add.at(den, eu, w); np.add.at(den, ev, w)
        avg = num/den
        elev[~ground] = avg[~ground]
        if it < 3: elev[ground] = 0.55*elev[ground] + 0.45*avg[ground]   # take the noise off short edges
    g = np.abs(elev[eu]-elev[ev])/el
    print("elev range", elev.min().round(1), elev.max().round(1), "grade p50/p95/p99", np.percentile(g, [50, 95, 99]).round(3), "deck nodes", int((~ground).sum()))

    # ---- signals: a node belongs to a signal junction if a signal is within 18 m; junctions merge within 35 m
    sig = [s for s in signals if s in loc and inside(*loc[s])]
    from scipy.spatial import cKDTree
    xy = lambda ids: np.array([(loc[n][1]*KX, loc[n][0]*KY) for n in ids])
    st = cKDTree(xy(sig)); parent = list(range(len(sig)))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for a, b in st.query_pairs(35): parent[find(a)] = find(b)
    dist, near_i = st.query(xy(used), distance_upper_bound=18)
    cl = np.zeros(len(used), int); names = {}
    for i, (x, j) in enumerate(zip(dist, near_i)):
        if x < 18: cl[i] = names.setdefault(find(int(j)), len(names)+1)
    print("signal junctions", len(names))

    pickle.dump(dict(lat=lat, lon=lon, elev=elev, sig=cl,
        edges=[(idx[ch[0]], idx[ch[-1]], [loc[n] for n in ch], a, L) for ch, a, L in edges],
        place={k: (idx[n], x) for k, (n, x) in place.items() if n in idx}), open(WORK / "streets.pkl", "wb"))

def elevation(lat, lon, z=14):
    n = 2**z
    fx = (lon+180)/360*n; fy = (1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*n
    x0, x1, y0, y1 = int(fx.min()), int(fx.max()), int(fy.min()), int(fy.max())
    img = np.zeros(((y1-y0+1)*256, (x1-x0+1)*256))
    (RAW / "terrain").mkdir(exist_ok=True)
    def load(t):
        x, y = t; f = RAW / "terrain" / f"{z}_{x}_{y}.png"
        if not f.exists(): f.write_bytes(urllib.request.urlopen(urllib.request.Request(TERRAIN.format(z=z, x=x, y=y), headers=UA), timeout=60).read())
        a = np.asarray(Image.open(f).convert("RGB")).astype(float)
        img[(y-y0)*256:(y-y0+1)*256, (x-x0)*256:(x-x0+1)*256] = a[..., 0]*256 + a[..., 1] + a[..., 2]/256 - 32768
    with ThreadPoolExecutor(8) as ex: list(ex.map(load, [(x, y) for x in range(x0, x1+1) for y in range(y0, y1+1)]))
    from scipy.ndimage import gaussian_filter, map_coordinates
    img = gaussian_filter(np.maximum(img, -2), 1.5)
    return map_coordinates(img, [(fy-y0)*256-.5, (fx-x0)*256-.5], order=1, mode="nearest")

if __name__ == "__main__": main()
