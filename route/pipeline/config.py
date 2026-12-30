"""City definition. To add a city: change the box, the feeds and the bike rules, then run make.sh."""
import pathlib
HERE = pathlib.Path(__file__).parent
RAW, WORK = HERE / "raw", HERE / "work"
OUT = HERE.parent / "public" / "data"
CITY = "Boston"
TZ = "America/New_York"
S, W, N, E = 42.275, -71.205, 42.435, -70.975
OSM_URL = "https://download.bbbike.org/osm/bbbike/CambridgeMa/CambridgeMa.osm.pbf"
GTFS_URL = "https://cdn.mbta.com/MBTA_GTFS.zip"
GBFS = "https://gbfs.lyft.com/gbfs/2.3/bos/en/"
TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
BASEMAP = "https://tiles.openfreemap.org/planet"
UA = {"User-Agent": "route-demo-pipeline/1.0"}
KX = 82280.0   # metres per degree of longitude at 42.355 N
KY = 111070.0  # metres per degree of latitude
def inside(la, lo): return S <= la <= N and W <= lo <= E
