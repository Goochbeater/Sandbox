"""Boston, Cambridge, Somerville, Brookline and neighbours. MBTA + Bluebikes."""
ID, NAME, TZ = "boston", "Boston", "America/New_York"
S, W, N, E = 42.275, -71.205, 42.435, -70.975
OSM_URL = "https://download.bbbike.org/osm/bbbike/CambridgeMa/CambridgeMa.osm.pbf"
FEEDS = [dict(dir="mbta", url="https://cdn.mbta.com/MBTA_GTFS.zip")]
AIRPORT = "Logan Airport"
GBFS = "https://gbfs.lyft.com/gbfs/2.3/bos/en/"
SOURCES = "Streets © OpenStreetMap contributors. Timetable: MBTA GTFS. Docks: Bluebikes GBFS. Elevation: USGS via Terrain Tiles."
NO_BIKE_STATIONS = {"place-pktrm", "place-dwnxg", "place-gover"}     # mbta.com/bikes: never on these platforms

def bike_rule(route, direction, flag):
    """0 always, 1 never, 2 not in weekday rush, 3 / 4 Blue Line by direction (see src/engine/timetable.ts)."""
    if route["route_id"] in ("Red", "Orange"): return 2
    if route["route_id"] == "Blue": return 3 if direction == "0" else 4   # direction 0 runs to Bowdoin (inbound)
    return 0 if flag == "1" else 1
def access(station): return None        # the MBTA publishes every corridor and lift, so nothing is estimated
