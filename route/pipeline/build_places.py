"""Offline search index: neighbourhoods, landmarks, shops, and house numbers thinned to one per ~60 m of each street."""
import collections, math, pickle, re, osmium
from config import *
RANK = [("aeroway", {"terminal"}, city.AIRPORT, 9), ("place", {"suburb", "neighbourhood", "quarter", "town", "city", "village", "square"}, "Neighbourhood", 9),
        ("amenity", {"university", "college"}, "University", 8), ("amenity", {"hospital"}, "Hospital", 8),
        ("tourism", {"museum", "attraction", "aquarium", "zoo", "gallery"}, "Attraction", 8), ("leisure", {"stadium"}, "Stadium", 8),
        ("amenity", {"library", "theatre", "townhall", "courthouse", "arts_centre", "concert_hall", "conference_centre", "marketplace", "cinema"}, "Venue", 7),
        ("leisure", {"park", "nature_reserve", "sports_centre", "ice_rink", "fitness_centre", "marina", "garden", "golf_course", "swimming_pool"}, "Park or leisure", 6),
        ("tourism", {"hotel", "hostel", "guest_house"}, "Hotel", 6), ("shop", {"mall", "supermarket", "department_store"}, "Shop", 6),
        ("amenity", {"school", "music_school", "kindergarten"}, "School", 5), ("office", {"government", "research", "educational_institution"}, "Office", 5),
        ("historic", None, "Historic", 5), ("amenity", {"restaurant", "cafe", "bar", "pub", "fast_food", "ice_cream", "nightclub", "food_court"}, "Food and drink", 4),
        ("amenity", {"clinic", "doctors", "dentist", "pharmacy", "bank", "post_office", "police", "fire_station", "place_of_worship", "community_centre", "social_facility", "events_venue"}, "Service", 4),
        ("shop", None, "Shop", 3), ("office", None, "Office", 3), ("landuse", {"industrial", "commercial", "military"}, "Workplace", 5), ("building", {"university", "dormitory", "public", "civic", "hospital", "college"}, "Building", 4)]
def main():
    out, addr = [], collections.defaultdict(list)
    for o in osmium.FileProcessor(str(RAW / "osm.pbf")).with_areas():
        T = o.tags
        if not len(T) or o.is_relation() or (o.is_area() and o.from_way()): continue   # ways come through once, as ways
        num = T.get("addr:housenumber"); name = T.get("name")
        if not num and not name: continue
        if "highway" in T and T.get("highway") != "pedestrian": continue
        if o.is_node(): la, lo = o.lat, o.lon
        else:
            nodes = [n for r in o.outer_rings() for n in r] if o.is_area() else o.nodes
            pts = [(n.lat, n.lon) for n in nodes if n.location.valid()]
            if not pts: continue
            la, lo = sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts)
        if not inside(la, lo): continue
        if num and T.get("addr:street"):
            m = re.match(r"(\d+)", num)
            if m: addr[(T["addr:street"], T.get("addr:city", ""))].append((int(m[1]), la, lo))
        if not name or len(name) > 60: continue
        for k, vals, label, r in RANK:
            if k in T and T[k] not in ("no", "vacant") and (vals is None or T[k] in vals):
                # big-footprint things matter more than their name alone suggests
                out.append((r, name, label, round(la, 5), round(lo, 5), city.AIRPORT if T.get("aeroway") == "terminal" else T.get("short_name", "") or T.get("alt_name", ""),
                            (num + " " if num else "") + T.get("addr:street", "") if T.get("addr:street") else "")); break
    out.sort(key=lambda x: -x[0]); keep, seen = [], collections.defaultdict(list)
    for p in out:
        k = p[1].lower()
        if any(math.hypot((p[3]-q[3])*KY, (p[4]-q[4])*KX) < 250 for q in seen[k]): continue
        seen[k].append(p); keep.append(p)
    streets, n = [], 0
    for (st, town), v in sorted(addr.items()):
        v.sort(); pick = []
        for q in v:   # keep a number when it is a new spot, separately for odd and even sides
            last = next((p for p in reversed(pick) if p[0] % 2 == q[0] % 2), None)
            if last is None or math.hypot((q[1]-last[1])*KY, (q[2]-last[2])*KX) > 60: pick.append(q)
        streets.append((st, town, pick)); n += len(pick)
    print("places", len(keep), collections.Counter(p[2] for p in keep)); print("addresses", sum(map(len, addr.values())), "->", n, "on", len(streets), "streets")
    pickle.dump(dict(places=keep, streets=streets), open(WORK / "places.pkl", "wb"))
if __name__ == "__main__": main()
