"""GTFS -> stop patterns, run-time profiles, trips by exact service date, station access times, shapes."""
import collections, csv, datetime as D, heapq, json, math, pickle
import numpy as np
from shapely.geometry import LineString, Point
from config import *
def rd(feed, f):
    p = RAW / feed["dir"] / f
    return csv.DictReader(open(p, encoding="utf-8-sig")) if p.exists() else iter(())
def sec(x): h, m, s = x.split(":"); return int(h)*3600+int(m)*60+int(s)
def fill_times(v):
    """Some feeds give times at main stops only: spread the rest evenly between them."""
    known = [i for i, x in enumerate(v) if x[2] is not None]
    for a, b in zip(known, known[1:]):
        for i in range(a+1, b): t = round(v[a][3] + (v[b][2]-v[a][3])*(i-a)/(b-a)); v[i][2] = v[i][3] = t
    return [tuple(x) for x in v if x[2] is not None]

def main():
    DOW = "monday tuesday wednesday thursday friday saturday sunday".split(); F = city.FEEDS
    routes, stops, kids, active, trips, st, shp, racks = {}, {}, collections.defaultdict(list), {}, {}, collections.defaultdict(list), collections.defaultdict(list), set()
    infos = [next(rd(f, "feed_info.txt")) for f in F if not f.get("fill")]
    day = lambda x: D.datetime.strptime(x, "%Y%m%d").date()
    d0, d1 = max(day(i["feed_start_date"]) for i in infos), min(day(i["feed_end_date"]) for i in infos)
    dates = [d0 + D.timedelta(i) for i in range((d1-d0).days+1)]; have = set()
    for f in F:
        pre, strip = f.get("prefix", ""), f.get("strip")
        sid = lambda x: "" if not x else x[len(strip):] if strip and x.startswith(strip) and x[len(strip):] in stops else pre+x
        mine = {}
        for r in rd(f, "routes.txt"):
            name = r["route_short_name"] or r["route_long_name"]
            if f.get("agencies") and r["agency_id"] not in f["agencies"] or f.get("fill") and (r["agency_id"], name) in have: continue
            k = pre+r["route_id"]; mine[r["route_id"]] = k; routes[k] = r
        if not f.get("fill"): have |= {(routes[k]["agency_id"], routes[k]["route_short_name"] or routes[k]["route_long_name"]) for k in mine.values()}
        for r in rd(f, "stops.txt"):
            k = sid(r["stop_id"])
            if k in stops: continue
            if r["stop_lat"]: r["ll"] = (float(r["stop_lat"]), float(r["stop_lon"]))
            r["parent_station"] = sid(r.get("parent_station", "")); stops[k] = r
            if r["parent_station"]: kids[r["parent_station"]].append(k)
        # calendar: exact dates
        cal = {r["service_id"]: r for r in rd(f, "calendar.txt")}; ex = collections.defaultdict(dict)
        for r in rd(f, "calendar_dates.txt"): ex[r["service_id"]][r["date"]] = r["exception_type"]
        on = {}
        for s in set(cal) | set(ex):
            c, bits = cal.get(s), []
            for d in dates:
                k = d.strftime("%Y%m%d"); e = ex[s].get(k)
                bits.append(bool(c and c["start_date"] <= k <= c["end_date"] and c[DOW[d.weekday()]] == "1") if e is None else e == "1")
            if any(bits): on[s] = active[pre+s] = bits
        inbox = {k for k, r in stops.items() if "ll" in r and inside(*r["ll"])}; new = set()
        for t in rd(f, "trips.txt"):
            if t["service_id"] in on and t["route_id"] in mine and t["trip_id"] not in trips:
                t["service_id"] = pre+t["service_id"]; t["route_id"] = mine[t["route_id"]]; t["shape_id"] = pre+t.get("shape_id", ""); trips[t["trip_id"]] = t; new.add(t["trip_id"])
        for r in rd(f, "stop_times.txt"):
            if r["trip_id"] in new:
                k = sid(r["stop_id"])
                if k in inbox:
                    a, b = r["arrival_time"].strip(), r["departure_time"].strip()
                    st[r["trip_id"]].append([int(r["stop_sequence"]), k, sec(a or b) if a or b else None, sec(b or a) if a or b else None, r.get("pickup_type") == "1", r.get("drop_off_type") == "1", r.get("stop_headsign")])
        used_sh = {trips[t]["shape_id"] for t in new if t in st}
        for r in rd(f, "shapes.txt"):
            if pre+r["shape_id"] in used_sh: shp[pre+r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"])*KX, float(r["shape_pt_lat"])*KY))
        racks |= {r["stop_id"] for r in rd(f, "facilities.txt") if r["facility_type"] == "bike-storage"}
        print(f["dir"], "routes", len(mine), "trips", len(new), "in the box", sum(1 for t in new if t in st), flush=True)
    services = sorted(active); sidx = {s: i for i, s in enumerate(services)}
    print("dates", d0, d1, "services", len(services))

    pats = collections.defaultdict(list)
    for tid, v in st.items():
        v.sort(key=lambda x: x[0]); v = st[tid] = fill_times(v)
        if len(v) < 2: continue
        t = trips[tid]
        t["direction_id"] = t.get("direction_id") or "0"
        key = (t["route_id"], t["direction_id"], tuple(x[1] for x in v), tuple((x[4], x[5]) for x in v), city.bike_rule(routes[t["route_id"]], t["direction_id"], t.get("bikes_allowed", "")))
        pats[key].append((v[0][3], tid, v))
    def order(r):      # rail first, then buses by number
        x = routes[r]
        if city.ID == "boston": return (int(x["route_sort_order"]), 0, "")
        n = x["route_short_name"]; return ({"0": 0, "1": 0, "2": 1, "4": 2}.get(x["route_type"], 3), int(n) if n.isdigit() else 10000, n)
    keys = sorted(pats, key=lambda k: (order(k[0]), k[0], k[1], -len(pats[k])))
    used = sorted({s for k in keys for s in k[2]}, key=lambda s: (stops[s]["ll"][0], s))
    si = {s: i for i, s in enumerate(used)}
    print("patterns", len(keys), "trips", sum(len(p) for p in pats.values()), "stops", len(used))

    # ---- profiles and trips
    prof, plist, tout = {}, [], []
    for pi, k in enumerate(keys):
        for start, tid, v in sorted(pats[k]):
            p = (pi,) + tuple(x for a, b in zip(v, v[1:]) for x in (b[2]-a[3], b[3]-b[2]))
            if p not in prof: prof[p] = len(plist); plist.append(p)
            tout.append((pi, start, prof[p], sidx[trips[tid]["service_id"]], tid))
    print("profiles", len(plist), "min run", min(min(p[1::2]) for p in plist))

    # ---- station access through the published pathways graph
    pw = collections.defaultdict(list)
    for r in (x for f in F for x in rd(f, "pathways.txt")):
        L = float(r["length"] or 0); n = abs(int(r["stair_count"] or 0)); mode = r["pathway_mode"]
        t = float(r["traversal_time"] or 0) or (L/1.25 if L else 0) or (n*0.6 if n else 0) or 10
        if mode == "5": t = max(t, 40)      # lifts: include a short wait
        if mode == "6": t = max(t, 5)
        pw[r["from_stop_id"]].append((r["to_stop_id"], t))
        if r["is_bidirectional"] == "1": pw[r["to_stop_id"]].append((r["from_stop_id"], t))
    def reach(src):
        dist, q = {src: 0.0}, [(0.0, src)]
        while q:
            x, u = heapq.heappop(q)
            if x > dist[u]: continue
            for v, w in pw[u]:
                if x+w < dist.get(v, 1e9): dist[v] = x+w; heapq.heappush(q, (x+w, v))
        return dist
    rail_stops = {s for k in keys if routes[k[0]]["route_type"] in ("0", "1", "2") for s in k[2]}; slow = {}
    routes_rail = lambda ss: any(s in rail_stops for s in ss)
    points, links, xfer = [], [], []      # links: (stop, point key, seconds in, seconds out)
    stations = collections.defaultdict(list)
    for s in used:
        p = stops[s]["parent_station"]
        if p: stations[p].append(s)
    direct = set(used)
    ent_out = {}
    extra = pickle.load(open(WORK / "osm_extra.pkl", "rb")) if (WORK / "osm_extra.pkl").exists() else dict(entrances=[], parking=[])
    def metres(a, b): return math.hypot((a[0]-b[0])*KY, (a[1]-b[1])*KX)
    for p, ss in stations.items():
        ents = [e for e in kids[p] if stops[e]["location_type"] == "2" and "ll" in stops[e]]
        ein = {e: reach(e) for e in ents}
        for s in ss:
            ds = reach(s); ok = 0
            for e in ents:
                i, o = ein[e].get(s), ds.get(e)
                if i is not None and o is not None and i < 900: links.append((s, ("e", e), i, o)); ent_out[e] = 1; ok = 1
            if ok: direct.discard(s)
            for q in ss:
                if q != s and q in ds and ds[q] < 900: xfer.append((si[s], si[q], ds[q]))
        name = stops[p]["stop_name"].replace(" Station", "") if p in stops else stops[ss[0]]["stop_name"]; est = city.access(name) if routes_rail(ss) else None
        if est is not None:      # no published corridors: the operator's entrances, else OpenStreetMap's, and an estimate for the way down
            near = ents or ["osm%d" % i for i, e in enumerate(extra["entrances"]) if min(metres(e, stops[s]["ll"]) for s in ss) < 230]
            for s in ss:
                for e in near: links.append((s, ("e", e), est, est)); ent_out[e] = stops[e]["ll"] if e in stops else extra["entrances"][int(e[3:])]
                if near: direct.discard(s)
                else: slow[s] = est
                for q in ss:
                    if q != s: xfer.append((si[s], si[q], 45 if est <= 60 else 75))
    # cross-station concourses (Winter St, State etc.) come out of the same graph
    for s in used:
        if stops[s]["parent_station"]:
            for q, x in reach(s).items():
                if q in si and stops[q]["parent_station"] != stops[s]["parent_station"] and x < 600: xfer.append((si[s], si[q], x))
    for s in direct: points.append((("s", s), *stops[s]["ll"])); links.append((s, ("s", s), float(slow.get(s, 0)), float(slow.get(s, 0))))
    for e in ent_out: points.append((("e", e), *(stops[e]["ll"] if ent_out[e] == 1 else ent_out[e])))
    for s in used:      # racks from OpenStreetMap where the timetable does not list them
        if any(metres(q, stops[s]["ll"]) < 60 for q in extra["parking"]): racks.add(s)
    info_ = json.load(open(RAW / "bluebikes_info.json"))["data"]["stations"] if city.GBFS else []
    stat = {x["station_id"]: x for x in json.load(open(RAW / "bluebikes_status.json"))["data"]["stations"]} if city.GBFS else {}
    docks = []
    for x in info_:
        s = stat.get(x["station_id"], {})
        if inside(x["lat"], x["lon"]) and s.get("is_installed") and x["capacity"] > 0:
            docks.append((x["station_id"], x["name"], x["lat"], x["lon"], x["capacity"], s.get("num_bikes_available", 0), s.get("num_docks_available", 0), s.get("num_ebikes_available", 0)))
            points.append((("d", x["station_id"]), x["lat"], x["lon"]))
    print("station links", len(links)-len(direct), "street stops", len(direct), "transfers", len(xfer), "docks", len(docks))
    pickle.dump(points, open(WORK / "points.pkl", "wb"))

    # ---- shapes: clip to the box, thin to ~3 m, and place every stop along the line
    shapes, sh_i, pat_out, worst = [], {}, [], []
    for k in keys:
        rid, direction, ss, flags, rule = k
        sid = collections.Counter(trips[t[1]]["shape_id"] for t in pats[k]).most_common(1)[0][0]
        P = [(stops[s]["ll"][1]*KX, stops[s]["ll"][0]*KY) for s in ss]
        pts = [(x, y) for _, x, y in sorted(shp.get(sid, []))]
        line = LineString(pts) if len(pts) > 1 else LineString(P)
        def locate(line):
            c = np.array(line.coords); seg = np.diff(c, axis=0); L = np.hypot(*seg.T); cum = np.r_[0, np.cumsum(L)]
            cands = []
            for x, y in P:
                t = np.clip(((x-c[:-1, 0])*seg[:, 0]+(y-c[:-1, 1])*seg[:, 1])/np.maximum(L**2, 1e-9), 0, 1)
                q = c[:-1]+seg*t[:, None]; dd = np.hypot(q[:, 0]-x, q[:, 1]-y)
                near = np.where(dd < dd.min()+45)[0]
                cands.append([(cum[i]+t[i]*L[i], dd[i]) for i in near])
            best = [(d*d, a, None) for a, d in cands[0]]; hist = [best]
            for cs in cands[1:]:
                prev = sorted(((b[0], b[1], i) for i, b in enumerate(hist[-1])), key=lambda z: z[1])
                row = []
                for a, d in cs:
                    o = min((z for z in prev if z[1] <= a+1), default=None)
                    row.append(((o[0] if o else 1e12)+d*d, a, o[2] if o else 0))
                hist.append(row)
            i = min(range(len(hist[-1])), key=lambda j: hist[-1][j][0]); err = hist[-1][i][0]; out = []
            for row in reversed(hist): out.append(row[i][1]); i = row[i][2] or 0
            return out[::-1], err
        pos, err = locate(line)
        lo, hi = max(0, pos[0]-1), min(line.length, pos[-1]+1)
        from shapely.ops import substring
        cut = substring(line, lo, hi).simplify(3.0)
        if cut.geom_type != "LineString" or err >= 1e12: cut = LineString(P)
        pos, err = locate(cut)
        worst.append((math.sqrt(err/len(P)), rid, sid))
        g = tuple((round(y/KY*1e5), round(x/KX*1e5)) for x, y in cut.coords)
        if g not in sh_i: sh_i[g] = len(shapes); shapes.append(g)
        head = collections.Counter(trips[t[1]]["trip_headsign"] for t in pats[k]).most_common(1)[0][0]
        pat_out.append(dict(route=rid, dir=int(direction), stops=[si[s] for s in ss], nopick=[f[0] for f in flags], nodrop=[f[1] for f in flags],
                            rule=rule, head=head, shape=sh_i[g], pos=[round(p) for p in pos]))
    worst.sort(reverse=True); print("shapes", len(shapes), "points", sum(map(len, shapes)), "worst stop-to-shape rms m", [(round(a), b) for a, b, _ in worst[:6]])

    rids = sorted({k[0] for k in keys}, key=lambda r: (order(r), r)); ri = {r: i for i, r in enumerate(rids)}
    for p in pat_out: p["route"] = ri[p["route"]]
    def kind(r):
        if r["route_type"] in ("0", "1") or "onorail" in r["route_long_name"]+r["route_short_name"]: return "subway"
        if r["route_type"] == "2": return "rail"
        if r["route_type"] == "4": return "ferry"
        return "bus"
    pickle.dump(dict(
        dates=[d.isoformat() for d in dates], services=services, active=[active[s] for s in services], feed=" + ".join(i["feed_version"] for i in infos),
        routes=[dict(id=r, short=routes[r]["route_short_name"], long=routes[r]["route_long_name"], type=int(routes[r]["route_type"]), kind=kind(routes[r]),
                     color=routes[r]["route_color"] or "FDB71A", text=routes[r]["route_text_color"] or "000000") for r in rids],
        stops=[dict(id=s, name=stops[s]["stop_name"], lat=stops[s]["ll"][0], lon=stops[s]["ll"][1], parent=stops[s]["parent_station"],
                    nobike=stops[s]["parent_station"] in city.NO_BIKE_STATIONS,
                    rack=s in racks or stops[s]["parent_station"] in racks) for s in used],
        stations={p: dict(name=stops[p]["stop_name"], lat=stops[p]["ll"][0], lon=stops[p]["ll"][1]) for p in stations if p in stops},
        patterns=pat_out, profiles=[p[1:] for p in plist], trips=tout, links=[(si[s], k, i, o) for s, k, i, o in links], xfer=sorted(set(xfer)), shapes=shapes, docks=docks),
        open(WORK / "transit.pkl", "wb"))

if __name__ == "__main__": main()
