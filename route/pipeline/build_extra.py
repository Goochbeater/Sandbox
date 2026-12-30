"""Small things only OpenStreetMap knows: station entrances and bike racks."""
import pickle, osmium
from config import *
ent, park = [], []
for o in osmium.FileProcessor(str(RAW / "osm.pbf")).with_locations().with_filter(osmium.filter.KeyFilter("railway", "amenity")):
    T = o.tags
    if o.is_node(): la, lo = o.lat, o.lon
    elif o.is_way():
        p = [(n.lat, n.lon) for n in o.nodes if n.location.valid()]
        if not p: continue
        la, lo = sum(a for a, _ in p)/len(p), sum(b for _, b in p)/len(p)
    else: continue
    if not inside(la, lo): continue
    if T.get("railway") in ("subway_entrance", "train_station_entrance"): ent.append((la, lo))
    elif T.get("amenity") == "bicycle_parking" and T.get("access") not in ("private", "no", "customers"): park.append((la, lo))
pickle.dump(dict(entrances=ent, parking=park), open(WORK / "osm_extra.pkl", "wb")); print("entrances", len(ent), "racks", len(park))
