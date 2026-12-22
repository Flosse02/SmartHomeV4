#!/usr/bin/env python3
"""Build src/lib/data/warning-districts.json: the Bureau of Meteorology's public forecast
districts (IDM00001) and fire weather districts (IDM00007) for all of Australia, so
lib/weatherWarnings.ts can tell which district names in a warning cover the saved location.

Free downloads, no account:
    curl -o /tmp/IDM00001.zip ftp://ftp.bom.gov.au/anon/home/adfd/spatial/IDM00001.zip
    curl -o /tmp/IDM00007.zip ftp://ftp.bom.gov.au/anon/home/adfd/spatial/IDM00007.zip
    unzip -o /tmp/IDM00001.zip -d /tmp/IDM00001 && unzip -o /tmp/IDM00007.zip -d /tmp/IDM00007
    python3 scripts/build-warning-districts.py /tmp/IDM00001 /tmp/IDM00007
"""
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'lib', 'data', 'warning-districts.json')
TOLERANCE = 0.005  # degrees, roughly 500 m
MIN_RING = 4

spec = importlib.util.spec_from_file_location('shapes', os.path.join(HERE, 'build-wa-fire-areas.py'))
shapes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shapes)


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    areas = []
    for kind, base, folder in (('forecast', 'IDM00001', sys.argv[1]), ('fire', 'IDM00007', sys.argv[2])):
        rows = shapes.read_dbf(os.path.join(folder, base + '.dbf'))
        polys = shapes.read_shp_polygons(os.path.join(folder, base + '.shp'))
        if len(rows) != len(polys):
            raise SystemExit(f'{base}: dbf/shp record counts differ')
        for row, rings in zip(rows, polys):
            out = []
            for ring in rings:
                s = [[round(x, 3), round(y, 3)] for x, y in shapes.simplify(ring, TOLERANCE)]
                if len(s) >= MIN_RING:
                    out.append(s)
            if out:
                areas.append({'kind': kind, 'state': row['STATE_CODE'], 'name': row['DIST_NAME'], 'rings': out})
    with open(OUT, 'w') as f:
        json.dump({'source': 'Bureau of Meteorology IDM00001 and IDM00007, simplified', 'areas': areas}, f, separators=(',', ':'))
    print(f'{len(areas)} areas -> {os.path.getsize(OUT) // 1024} KB')


if __name__ == '__main__':
    main()
