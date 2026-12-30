#!/usr/bin/env bash
# Download every raw input for one city. All sources are open and need no key.
set -euo pipefail; cd "$(dirname "$0")"; export CITY=${1:-boston}
python3 - <<'P'
import subprocess, zipfile
from config import *
RAW.mkdir(parents=True, exist_ok=True)
def get(url, name):
    f = RAW / name
    if not f.exists(): subprocess.run(["curl", "-fsSL", "--retry", "4", "-o", str(f), url], check=True)
    return f
get(city.OSM_URL, "osm.pbf")
for f in city.FEEDS:
    z = get(f["url"], f["dir"] + ".zip")
    if not (RAW / f["dir"] / "trips.txt").exists(): zipfile.ZipFile(z).extractall(RAW / f["dir"])
if city.GBFS:
    get(city.GBFS + "station_information.json", "bluebikes_info.json"); get(city.GBFS + "station_status.json", "bluebikes_status.json")
P
