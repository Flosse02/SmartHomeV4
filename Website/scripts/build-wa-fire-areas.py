#!/usr/bin/env python3
"""Build the boundary files behind the "Find my district / local government" buttons:

  src/lib/fireDanger/data/wa-fire-districts.json  from the Bureau of Meteorology's fire weather
      district boundaries (product IDM00007). WA only; names match Emergency WA's feed exactly.
  src/lib/fireDanger/data/wa-councils.json         from the ABS local government area boundaries
      (ASGS Edition 4, LGA 2026). WA only; bare names like "Mundaring" -- emergencyWA.ts maps
      them to its full "Shire of Mundaring" names.

Both sources are free downloads with no account:
    curl -o /tmp/IDM00007.zip ftp://ftp.bom.gov.au/anon/home/adfd/spatial/IDM00007.zip
    curl -o /tmp/LGA.zip https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-4-july-2026-june-2031/access-and-downloads/digital-boundary-files/LGA_2026_AUST_SHP_GDA2020.zip
    unzip -o /tmp/IDM00007.zip -d /tmp/IDM00007 && unzip -o /tmp/LGA.zip -d /tmp/LGA
    python3 scripts/build-wa-fire-areas.py /tmp/IDM00007 /tmp/LGA     (run from Website/)

Each ring is simplified (Douglas-Peucker) and rounded to 5 decimals to keep the files small.
Re-run when DFES changes districts or councils change boundaries (ABS updates yearly).
"""

import json
import os
import struct
import sys

DATA_DIR = os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'fireDanger', 'data')
DISTRICT_TOLERANCE = 0.001   # degrees, roughly 100 m
COUNCIL_TOLERANCE = 0.0005   # roughly 50 m: council borders run through suburbs
SKIP_COUNCILS = ('Migratory', 'No usual address')

def read_dbf(path):
    d = open(path, 'rb').read()
    n, header_len, rec_len = struct.unpack('<IHH', d[4:12])
    fields = []
    for i in range(32, header_len - 1, 32):
        f = d[i:i + 32]
        fields.append((f[:11].split(b'\0')[0].decode(), f[16]))
    rows = []
    for r in range(n):
        off = header_len + r * rec_len + 1
        row = {}
        for name, length in fields:
            row[name] = d[off:off + length].decode('utf-8', 'replace').strip()
            off += length
        rows.append(row)
    return rows


def read_shp_polygons(path):
    d = open(path, 'rb').read()
    pos = 100
    out = []
    while pos < len(d):
        _, content_len = struct.unpack('>II', d[pos:pos + 8])
        rec = d[pos + 8:pos + 8 + content_len * 2]
        pos += 8 + content_len * 2
        shape_type = struct.unpack('<i', rec[:4])[0]
        if shape_type == 0:
            out.append([])
            continue
        if shape_type not in (5, 15, 25):
            raise SystemExit(f'unexpected shape type {shape_type}')
        num_parts, num_points = struct.unpack('<ii', rec[36:44])
        parts = list(struct.unpack(f'<{num_parts}i', rec[44:44 + 4 * num_parts]))
        pts_off = 44 + 4 * num_parts
        pts = [struct.unpack('<dd', rec[pts_off + 16 * i:pts_off + 16 * i + 16]) for i in range(num_points)]
        rings = [pts[s:e] for s, e in zip(parts, parts[1:] + [num_points])]
        out.append(rings)
    return out


def simplify(points, tol):
    """Iterative Douglas-Peucker."""
    if len(points) < 5:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        norm = (dx * dx + dy * dy) ** 0.5
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if norm == 0:
                dist = ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            else:
                dist = abs(dy * px - dx * py + bx * ay - by * ax) / norm
            if dist > best:
                best, idx = dist, i
        if best > tol:
            keep[idx] = True
            stack.append((a, idx))
            stack.append((idx, b))
    return [p for p, k in zip(points, keep) if k]


def build(shp_dir, base, name_field, keep, tolerance, out_name, source):
    rows = read_dbf(os.path.join(shp_dir, base + '.dbf'))
    shapes = read_shp_polygons(os.path.join(shp_dir, base + '.shp'))
    if len(rows) != len(shapes):
        raise SystemExit(f'{base}: dbf/shp record counts differ')

    areas = []
    for row, rings in zip(rows, shapes):
        if not keep(row) or not rings:
            continue
        out_rings = []
        for ring in rings:
            s = simplify(ring, tolerance)
            if len(s) >= 4:
                out_rings.append([[round(x, 5), round(y, 5)] for x, y in s])
        areas.append({'name': row[name_field], 'rings': out_rings})

    areas.sort(key=lambda a: a['name'])
    out = os.path.join(DATA_DIR, out_name)
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(out, 'w') as f:
        json.dump({'source': source, 'areas': areas}, f, separators=(',', ':'))
    points = sum(len(r) for a in areas for r in a['rings'])
    print(f'{len(areas)} areas, {points} points -> {os.path.abspath(out)} ({os.path.getsize(out) // 1024} KB)')


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    bom_dir, abs_dir = sys.argv[1], sys.argv[2]
    build(bom_dir, 'IDM00007', 'DIST_NAME',
          lambda r: r.get('STATE_CODE') == 'WA',
          DISTRICT_TOLERANCE, 'wa-fire-districts.json',
          'Bureau of Meteorology IDM00007 (Fire Weather Districts), WA only, simplified')
    build(abs_dir, 'LGA_2026_AUST_GDA2020', 'LGA_NAME26',
          lambda r: r.get('STE_CODE26') == '5' and not r['LGA_NAME26'].startswith(SKIP_COUNCILS),
          COUNCIL_TOLERANCE, 'wa-councils.json',
          'ABS ASGS Edition 4 Local Government Areas 2026, WA only, simplified')


if __name__ == '__main__':
    main()
