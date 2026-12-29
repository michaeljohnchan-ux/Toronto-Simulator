#!/bin/sh
# Streetcar tracks after a change of ground, terrain, road decks or tracks (after smooth_roads.py, always). About 40 s; takes the ground lock itself unless called with --nolock inside one.
# Order: ramps, rails on bridges, one height curve per track (terrain and decks), ramps again at the new heights, routes, overhead wires.
cd "$(dirname "$0")" || exit 1; N=$1; set -e
node ../tools/build-portals.mjs; python3 -W ignore tram_decks.py $N; python3 -W ignore smooth_tracks.py $N; node ../tools/build-portals.mjs; python3 -W ignore tram_routes.py; python3 -W ignore relay_wires.py $N
