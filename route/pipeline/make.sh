#!/usr/bin/env bash
# Rebuild the whole city pack from public sources.
set -euo pipefail; cd "$(dirname "$0")"; mkdir -p work
./fetch.sh; python3 build_transit.py; python3 build_streets.py; python3 build_places.py; python3 build_basemap.py; python3 pack.py
