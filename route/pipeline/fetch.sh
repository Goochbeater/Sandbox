#!/usr/bin/env bash
# Download every raw input. All sources are open and need no key.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p raw/gtfs
get() { [ -s "$2" ] || curl -fsSL --retry 4 -o "$2" "$1"; }
get https://download.bbbike.org/osm/bbbike/CambridgeMa/CambridgeMa.osm.pbf raw/boston.osm.pbf
get https://cdn.mbta.com/MBTA_GTFS.zip raw/gtfs.zip
[ -s raw/gtfs/trips.txt ] || unzip -q -o raw/gtfs.zip -d raw/gtfs
get https://gbfs.lyft.com/gbfs/2.3/bos/en/station_information.json raw/bluebikes_info.json
get https://gbfs.lyft.com/gbfs/2.3/bos/en/station_status.json raw/bluebikes_status.json
