"""Pack the city into two gzip files the app can decode in a few milliseconds.

Container: u32 header length | JSON header | sections. Numeric sections are optionally delta-coded ('d') and
byte-plane shuffled ('s') so gzip sees long runs.
"""
import gzip, json, pickle, struct
import numpy as np
from config import *

class Pack:
    def __init__(s): s.sec, s.blob = [], bytearray()
    def add(s, name, a, dtype, enc=""):
        a = np.asarray(a); lo, hi = (int(a.min()), int(a.max())) if a.size else (0, 0)
        info = np.iinfo(dtype); assert info.min <= lo and hi <= info.max, (name, lo, hi, dtype)
        x = a.astype(np.int64)
        if "d" in enc: x = np.diff(x, prepend=0)
        b = x.astype(dtype).tobytes() if "d" not in enc else (x & (2**(8*np.dtype(dtype).itemsize)-1)).astype("u%d" % np.dtype(dtype).itemsize).tobytes()
        if "s" in enc: b = np.frombuffer(b, np.uint8).reshape(-1, np.dtype(dtype).itemsize).T.tobytes()
        s.sec.append([name, np.dtype(dtype).name, a.size, enc, len(s.blob), len(b)]); s.blob += b
    def bytes_(s, name, b): s.sec.append([name, "bytes", len(b), "", len(s.blob), len(b)]); s.blob += b
    def write(s, path, meta):
        h = json.dumps(dict(meta=meta, sections=s.sec), separators=(",", ":"), ensure_ascii=False).encode()
        raw = struct.pack("<I", len(h)) + h + bytes(s.blob)
        z = gzip.compress(raw, 9, mtime=0); path.write_bytes(z); print(path.name, len(raw)//1024, "KB raw,", len(z)//1024, "KB gz")

def zz(vals):
    out = bytearray()
    for v in vals:
        n = (v << 1) ^ (v >> 63)
        while n > 127: out.append(n & 127 | 128); n >>= 7
        out.append(n)
    return bytes(out)

def thin(pts, tol):
    """Douglas-Peucker on [(lat, lon)], tolerance in metres."""
    if len(pts) < 3: return pts
    p = np.array([(lo*KX, la*KY) for la, lo in pts]); keep = {0, len(p)-1}; st = [(0, len(p)-1)]
    while st:
        a, b = st.pop()
        if b-a < 2: continue
        q = p[a+1:b]; dv = p[b]-p[a]; L = (dv**2).sum()
        t = np.clip(((q-p[a])@dv)/L, 0, 1) if L else np.zeros(len(q))
        dd = np.hypot(*(q-(p[a]+t[:, None]*dv)).T); i = int(dd.argmax())
        if dd[i] > tol: i += a+1; keep.add(i); st += [(a, i), (i, b)]
    return [pts[i] for i in sorted(keep)]

def main():
    S_, T_, P_ = (pickle.load(open(WORK / f, "rb")) for f in ("streets.pkl", "transit.pkl", "places.pkl"))
    p = Pack()
    # ---- streets
    q = lambda x: np.round(np.asarray(x)*1e6).astype(np.int64)
    p.add("nLat", q(S_["lat"]), "int32", "ds"); p.add("nLon", q(S_["lon"]), "int32", "ds")
    p.add("nEle", np.round(S_["elev"]*10), "int16", "ds"); p.add("nSig", S_["sig"], "uint16", "s")
    names, ni = [""], {"": 0}; E_ = []
    for u, v, g, a, L in S_["edges"]:
        name, ff, fb, sf, sb, rough, span = a
        if u > v: u, v, g, ff, fb, sf, sb = v, u, g[::-1], fb, ff, sb, sf
        if name not in ni: ni[name] = len(names); names.append(name)
        E_.append((u, v, L, ff | fb << 4 | (sf-1) << 8 | (sb-1) << 10 | rough << 12 | span << 13, ni[name], g))
    E_.sort(key=lambda e: (e[0], e[1]))
    p.add("eU", [e[0] for e in E_], "int32", "ds"); p.add("eV", [e[1]-e[0] for e in E_], "int32", "s")
    p.add("eLen", [min(65535, max(1, round(e[2]*10))) for e in E_], "uint16", "s"); p.add("eAttr", [e[3] for e in E_], "uint16", "s"); p.add("eName", [e[4] for e in E_], "uint16", "s")
    cnt, geo = [], bytearray(); rl = lambda pt: (round(pt[0]*1e5), round(pt[1]*1e5))
    for e in E_:
        g = thin(e[5], 1.5); inner = [rl(x) for x in g[1:-1]]; cnt.append(min(255, len(inner))); la, lo = rl(g[0])
        for a, b in inner[:255]: geo += zz([a-la, b-lo]); la, lo = a, b
    p.add("eCnt", cnt, "uint8"); p.bytes_("eGeo", bytes(geo))
    # ---- transit
    st = T_["stops"]; p.add("sLat", [round(s["lat"]*1e5) for s in st], "int32", "ds"); p.add("sLon", [round(s["lon"]*1e5) for s in st], "int32", "ds")
    pl = S_["place"]; links = [(s, pl[k][0], round((i + (pl[k][1]/1.3 if k[0] == "s" else 0))*10), round((o + (pl[k][1]/1.3 if k[0] == "s" else 0))*10)) for s, k, i, o in T_["links"] if k in pl]
    links.sort(); p.add("lkStop", [x[0] for x in links], "uint16", "ds"); p.add("lkNode", [x[1] for x in links], "int32", "s"); p.add("lkIn", [x[2] for x in links], "uint16", "s"); p.add("lkOut", [x[3] for x in links], "uint16", "s")
    xf = T_["xfer"]; p.add("xfA", [x[0] for x in xf], "uint16", "ds"); p.add("xfB", [x[1] for x in xf], "uint16", "s"); p.add("xfT", [round(x[2]*10) for x in xf], "uint16", "s")
    pt = T_["patterns"]; p.add("pLen", [len(x["stops"]) for x in pt], "uint16"); p.add("pStops", [s for x in pt for s in x["stops"]], "uint16", "s")
    p.add("pFlag", [a | b << 1 for x in pt for a, b in zip(x["nopick"], x["nodrop"])], "uint8"); p.add("pPos", [v for x in pt for v in x["pos"]], "int32", "ds")
    # profiles: one run/dwell list per distinct running time, grouped by pattern
    tr = T_["trips"]; prof_pat = {}
    for t in tr: prof_pat.setdefault(t[2], t[0])
    order = sorted(range(len(T_["profiles"])), key=lambda i: prof_pat[i]); renum = {o: i for i, o in enumerate(order)}
    base, rows = {}, []
    for i in order:
        k = prof_pat[i]; base.setdefault(k, renum[i])
    p.add("qPat", [prof_pat[i] for i in order], "uint16", "ds")
    p.add("qRun", [v for i in order for v in T_["profiles"][i][0::2]], "int16", "s"); p.add("qDwell", [v for i in order for v in T_["profiles"][i][1::2]], "int16", "s")
    ids, extra = [], []
    for t in tr:
        if t[4].isdigit() and int(t[4]) < 2**31: ids.append(int(t[4]))
        else: extra.append(t[4]); ids.append(-len(extra))
    p.add("tPat", [t[0] for t in tr], "uint16", "ds"); p.add("tStart", [t[1] for t in tr], "int32", "ds"); p.add("tProf", [renum[t[2]]-base[t[0]] for t in tr], "uint16", "s")
    p.add("tSvc", [t[3] for t in tr], "uint8" if len(T_["services"]) < 256 else "uint16"); p.add("tId", ids, "int32", "ds")
    sh = T_["shapes"]; p.add("shLen", [len(s) for s in sh], "uint16"); g = bytearray()
    for s in sh:
        la = lo = 0
        for a, b in s: g += zz([a-la, b-lo]); la, lo = a, b
    p.bytes_("shGeo", bytes(g))
    dk = T_["docks"]
    meta = dict(city=city.NAME, id=city.ID, tz=city.TZ, box=[S, W, N, E], feed=T_["feed"], dates=[T_["dates"][0], T_["dates"][-1]],
        active=["".join("1" if x else "0" for x in a) for a in T_["active"]], names=names, routes=T_["routes"],
        stops=dict(id=[s["id"] for s in st], name=[s["name"] for s in st], parent=[s["parent"] for s in st], nobike=[i for i, s in enumerate(st) if s["nobike"]], rack=[i for i, s in enumerate(st) if s["rack"]]),
        stations=T_["stations"], patterns=[[x["route"], x["dir"], x["rule"], x["shape"], x["head"]] for x in pt], tripIds=extra,
        docks=[dict(id=d[0], name=d[1], lat=round(d[2], 6), lon=round(d[3], 6), cap=d[4], bikes=d[5], free=d[6], ebikes=d[7], node=pl[("d", d[0])][0]) for d in dk if ("d", d[0]) in pl],
        sources=city.SOURCES)
    OUT.mkdir(parents=True, exist_ok=True); p.write(OUT / "city.bin", meta)
    # ---- places
    # big sites are fenced: send people to the nearest named street outside, not to the middle of the plant
    from scipy.spatial import cKDTree
    pub = sorted({n for u, v, g, a, L in S_["edges"] if a[0] and a[1] < 6 for n in (u, v)}); tree = cKDTree([(S_["lon"][n]*KX, S_["lat"][n]*KY) for n in pub]); pp = []
    for x in P_["places"]:
        if x[2] == "Workplace":
            d, i = tree.query((x[4]*KX, x[3]*KY)); n = pub[i]
            if d < 900: x = (*x[:3], round(float(S_["lat"][n]), 5), round(float(S_["lon"][n]), 5), *x[5:])
        pp.append(x)
    q_ = Pack(); q_.add("lat", [round(x[3]*1e5) for x in pp], "int32", "ds"); q_.add("lon", [round(x[4]*1e5) for x in pp], "int32", "ds")
    lab = sorted({x[2] for x in pp}); q_.add("cat", [lab.index(x[2]) for x in pp], "uint8"); q_.add("rank", [x[0] for x in pp], "uint8")
    ss = P_["streets"]; q_.add("aCnt", [len(s[2]) for s in ss], "uint16"); q_.add("aNum", [a[0] for s in ss for a in s[2]], "int32", "ds")
    q_.add("aLat", [round(a[1]*1e5) for s in ss for a in s[2]], "int32", "ds"); q_.add("aLon", [round(a[2]*1e5) for s in ss for a in s[2]], "int32", "ds")
    q_.write(OUT / "places.bin", dict(names="\n".join(x[1] for x in pp), alt="\n".join(x[5] for x in pp), addr="\n".join(x[6] for x in pp), cats=lab,
        streets="\n".join(s[0] for s in ss), cities="\n".join(s[1] for s in ss)))

if __name__ == "__main__": main()
