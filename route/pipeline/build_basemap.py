"""Offline basemap: OpenFreeMap (OpenMapTiles schema) vector tiles for the box, stripped to what the style draws.

Works on the protobuf wire format so geometry is passed through untouched.
Each pack: 'RTB1' | u32 index length | JSON index {"z/x/y":[offset,length]} | gzipped tiles back to back.
"""
import gzip, json, math, struct, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from config import *
KEEP = {"water": {"class", "brunnel"}, "waterway": {"class", "brunnel", "name"}, "landcover": {"class"}, "landuse": {"class"}, "park": {"class"},
        "aeroway": {"class"}, "building": {"render_height"}, "transportation": {"class", "subclass", "brunnel", "ramp"},
        "transportation_name": {"class", "name", "ref"}, "place": {"class", "name", "rank"}, "water_name": {"class", "name"}}
LANDUSE = {"cemetery", "hospital", "university", "school", "college", "stadium", "pitch", "railway", "industrial"}
MARGIN = 0.02

def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s
        if c < 128: return r, i
        s += 7
def enc(n):
    o = bytearray()
    while True:
        c = n & 127; n >>= 7
        if n: o.append(c | 128)
        else: o.append(c); return bytes(o)
def fields(b):
    i = 0
    while i < len(b):
        t, i = varint(b, i); f, w = t >> 3, t & 7
        if w == 0: v, i = varint(b, i)
        elif w == 2: n, i = varint(b, i); v = b[i:i+n]; i += n
        elif w == 5: v = b[i:i+4]; i += 4
        else: v = b[i:i+8]; i += 8
        yield f, w, v
def put(f, v): return enc(f << 3 | 2) + enc(len(v)) + v
def pnum(f, v): return enc(f << 3) + enc(v)
def unpack(b):
    o, i = [], 0
    while i < len(b): v, i = varint(b, i); o.append(v)
    return o
def text(val):
    for f, w, v in fields(val):
        if f == 1: return v.decode()
        return v

def strip(tile, z):
    out = b""
    for f, w, layer in fields(tile):
        if f != 3: continue
        name, feats, keys, vals, extent, ver = "", [], [], [], 4096, 2
        for g, w2, v in fields(layer):
            if g == 1: name = v.decode()
            elif g == 2: feats.append(v)
            elif g == 3: keys.append(v.decode())
            elif g == 4: vals.append(v)
            elif g == 5: extent = v
            elif g == 15: ver = v
        if name not in KEEP: continue
        want = KEEP[name]; K, V, body = {}, {}, b""
        for ft in feats:
            typ, geom, tags = 0, b"", []
            for g, w2, v in fields(ft):
                if g == 2: tags = unpack(v)
                elif g == 3: typ = v
                elif g == 4: geom = v
            at = {keys[a]: vals[b] for a, b in zip(tags[::2], tags[1::2])}
            cls = text(at["class"]) if "class" in at else None
            if name == "landuse" and cls not in LANDUSE: continue
            if name == "place" and cls in ("country", "state", "continent", "province"): continue
            if name in ("transportation_name", "water_name", "place") and "name" not in at: continue
            if name == "transportation" and z < 13 and cls in ("path", "service", "track"): continue
            if name == "building" and z < 14: continue
            nt = []
            for k, v in at.items():
                if k in want: nt += [K.setdefault(k, len(K)), V.setdefault(bytes(v), len(V))]
            body += put(2, (put(2, b"".join(map(enc, nt))) if nt else b"") + pnum(3, typ) + put(4, geom))
        if body:
            out += put(3, put(1, name.encode()) + body + b"".join(put(3, k.encode()) for k in K) + b"".join(put(4, v) for v in V) + pnum(5, extent) + pnum(15, ver))
    return out

def main():
    tj = json.load(urllib.request.urlopen(urllib.request.Request(BASEMAP, headers=UA)))
    url = tj["tiles"][0]; cache = RAW / "tiles"; cache.mkdir(parents=True, exist_ok=True)
    jobs = []
    for z in range(9, 15):
        n = 2**z; fx = lambda lo: int((lo+180)/360*n); fy = lambda la: int((1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n)
        jobs += [(z, x, y) for x in range(fx(W-MARGIN), fx(E+MARGIN)+1) for y in range(fy(N+MARGIN), fy(S-MARGIN)+1)]
    def load(t):
        f = cache / ("%d_%d_%d.pbf" % t)
        if not f.exists():
            r = urllib.request.urlopen(urllib.request.Request(url.format(z=t[0], x=t[1], y=t[2]), headers=UA), timeout=60); b = r.read()
            f.write_bytes(gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b)
        raw = f.read_bytes(); s = strip(raw, t[0]); co = zlib.compressobj(9, zlib.DEFLATED, 31)
        return t, len(raw), co.compress(s) + co.flush()
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(load, jobs))
    # overview pack (z9-12) loads first; z13-14 is grouped by z12 parent and loaded as you pan
    packs = {}
    for t, a, b in res:
        z, x, y = t
        packs.setdefault("low" if z <= 12 else "%d_%d" % (x >> (z-12), y >> (z-12)), []).append((t, b))
    out = OUT / "base"; out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("*.bin"): f.unlink()
    for name, ts in packs.items():
        idx, blob = {}, b""
        for t, b in ts: idx["%d/%d/%d" % t] = [len(blob), len(b)]; blob += b
        j = json.dumps(idx, separators=(",", ":")).encode()
        (out / (name + ".bin")).write_bytes(b"RTB1" + struct.pack("<I", len(j)) + j + blob)
        print(name, len(ts), "tiles", len(blob)//1024, "KB")
    (out / "index.json").write_text(json.dumps(sorted(packs)))

if __name__ == "__main__": main()
