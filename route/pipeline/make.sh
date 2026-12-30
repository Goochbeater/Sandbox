#!/usr/bin/env bash
# Rebuild city packs from public sources: ./make.sh boston seattle
set -euo pipefail; cd "$(dirname "$0")"
one() { export CITY=$1; mkdir -p work/$1; ./fetch.sh $1
  python3 build_basemap.py & python3 build_places.py &        # independent of the rest
  if [ $1 != boston ]; then python3 build_extra.py; fi        # the MBTA publishes its own entrances and racks
  python3 build_transit.py; python3 build_streets.py; wait; python3 pack.py; }
for c in "${@:-boston}"; do one $c; done
