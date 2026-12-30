"""Seattle to Renton, SeaTac and the near Eastside. King County Metro + Sound Transit + Monorail."""
ID, NAME, TZ = "seattle", "Seattle", "America/Los_Angeles"
S, W, N, E = 47.43, -122.43, 47.75, -122.10
OSM_URL = "https://download.bbbike.org/osm/bbbike/Seattle/Seattle.osm.pbf"
# Metro and Link come from their own operators (fresher, and their trip ids match the live feeds). Everything else that
# runs here, such as the Sound Transit buses driven by other agencies, is filled in from the regional feed.
FEEDS = [dict(dir="kcm", url="https://metro.kingcounty.gov/GTFS/google_transit.zip"),
         dict(dir="st", url="https://www.soundtransit.org/GTFS-rail/40_gtfs.zip", prefix="st:"),
         dict(dir="all", url="https://gtfs.sound.obaweb.org/prod/gtfs_puget_sound_consolidated.zip", prefix="all:", strip="1-", agencies={"40", "96", "95", "20"}, fill=True)]
AIRPORT = "Sea-Tac Airport"
GBFS = None                              # shared bikes here have no docks
SOURCES = "Streets © OpenStreetMap contributors. Timetables: King County Metro, Sound Transit and Puget Sound consolidated GTFS. Elevation: USGS via Terrain Tiles."
NO_BIKE_STATIONS = set()

def bike_rule(route, direction, flag):
    """Racks on every bus, bikes on Link and Sounder all day (kingcounty.gov bikes-and-transit, soundtransit.org/bicycles)."""
    return 1 if flag in ("0", "2") else 0

# Seconds between the street and the platform. Sound Transit does not publish corridors, so these are estimates by station type.
DEEP, TUNNEL, RAISED, STREET = 170, 105, 70, 20
TYPE = {"Beacon Hill": DEEP, "Univ of Washington": DEEP, "U District": 130, "Roosevelt": 130, "Capitol Hill": 130, "Westlake": TUNNEL, "Symphony": TUNNEL,
        "Pioneer Square": TUNNEL, "Int'l Dist/Chinatown": TUNNEL, "Northgate": RAISED, "Shoreline South/148th": RAISED, "Shoreline North/185th": RAISED, "Mount Baker": RAISED,
        "Tukwila Int'l Blvd": RAISED, "SeaTac/Airport": 110, "Angle Lake": RAISED, "South Bellevue": RAISED, "Judkins Park": RAISED, "Pinehurst": RAISED, "Wilburton": RAISED, "Mercer Island": RAISED, "BelRed": STREET}
def access(station): return TYPE.get(station, STREET)
