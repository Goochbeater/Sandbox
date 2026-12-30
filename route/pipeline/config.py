"""Which city to build: CITY=boston or CITY=seattle. To add one, copy a file in cities/ and run ./make.sh <name>."""
import importlib, math, os, pathlib
HERE = pathlib.Path(__file__).parent
city = importlib.import_module("cities." + os.environ.get("CITY", "boston"))
RAW, WORK, OUT = HERE / "raw" / city.ID, HERE / "work" / city.ID, HERE.parent / "public" / "data" / city.ID
S, W, N, E = city.S, city.W, city.N, city.E
TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
BASEMAP = "https://tiles.openfreemap.org/planet"
UA = {"User-Agent": "route-demo-pipeline/1.0"}
KY = 111070.0                                                            # metres per degree of latitude
KX = 82280.0 if city.ID == "boston" else 111320*math.cos(math.radians((S+N)/2))   # and of longitude
def inside(la, lo): return S <= la <= N and W <= lo <= E
