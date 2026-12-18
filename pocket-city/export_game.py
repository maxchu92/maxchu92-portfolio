"""Turn the Pocket City scene into the game's map data (src/data/shibuya-map.json).

The game keeps the plot's frame: metres, plot x is game x, plot y (towards the top of the plot) is game -z. The plot is
turned -20 degrees from north, so north in the game is a little off -z (meta.north gives it).

Areas (roads, pavements, lawns) are flattened even-odd with shapely, so each comes out as polygons with holes.
Buildings with no mapped height get a storey count from their id (3 to 6 storeys of 3.4 m), the same every run.

Usage: pocket-city/.venv/bin/python pocket-city/export_game.py pocket-city/work/scene.json src/data/shibuya-map.json
"""
import json
import sys
import zlib

from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

R = lambda v: round(v, 2)


def ring_out(coords):
    return [[R(x), R(-y)] for x, y in list(coords)[:-1]]


def evenodd(rings):
    """rings drawn with the even-odd rule -> list of [outer, hole, hole...] in game coordinates"""
    acc = None
    for r in rings:
        if len(r) < 3:
            continue
        p = Polygon(r).buffer(0)
        if p.is_empty:
            continue
        acc = p if acc is None else acc.symmetric_difference(p)
    if acc is None:
        return []
    polys = list(acc.geoms) if isinstance(acc, MultiPolygon) else [acc] if isinstance(acc, Polygon) else [g for g in getattr(acc, 'geoms', []) if isinstance(g, Polygon)]
    out = []
    for p in polys:
        p = p.simplify(0.05)
        if p.is_empty or p.area < 0.5:
            continue
        out.append([ring_out(p.exterior.coords)] + [ring_out(h.coords) for h in p.interiors])
    return out


def areas(groups):
    out = []
    for g in groups:
        out += evenodd(g)
    return out


NOTCH = {(-91.29, -15.3), (-76.54, -23.81)}


def main(src, dst):
    s = json.load(open(src, encoding='utf-8'))
    level = s['meta'].get('level', 3.4)
    buildings = []
    for b in s['buildings']:
        h = b.get('h')
        if not h:
            lv = b.get('lv') or 3 + zlib.crc32(b['id'].encode()) % 4
            h = lv * level
        ring = b['ring']
        if b['id'] == 'w55895868':  # Shibuya 109: the notch where OSM maps a separate triangle is part of the block
            ring = [p for p in ring if (round(p[0], 2), round(p[1], 2)) not in NOTCH]
        buildings.append({
            'id': b['id'],
            'r': [[R(x), R(-y)] for x, y in ring],
            'h': R(h),
            'min': R(b.get('min') or 0),
            't': b.get('type', 'yes'),
        })
    lawns = []
    for l in s['lawns']:
        lawns += evenodd(l['r'])
    # the square minus the carriageway: pavements and plots, raised a kerb's height in the game
    H = s['meta']['half']
    road_u = unary_union([Polygon([(x, -z) for x, z in poly[0]], [[(x, -z) for x, z in h] for h in poly[1:]]).buffer(0)
                          for poly in areas(s['roads'])])
    rest = Polygon([(-H, -H), (H, -H), (H, H), (-H, H)]).difference(road_u)
    blocks = []
    for p in (list(rest.geoms) if hasattr(rest, 'geoms') else [rest]):
        if isinstance(p, Polygon) and p.area > 0.5:
            p = p.simplify(0.05)
            blocks.append([ring_out(p.exterior.coords)] + [ring_out(h.coords) for h in p.interiors])
    out = {
        'meta': {'half': s['meta']['half'], 'north': [R(s['meta']['north'][0]), R(-s['meta']['north'][1])],
                 'rotation': s['meta']['rotation'], 'lat': s['meta']['lat'], 'lon': s['meta']['lon'], 'level': level,
                 'source': 'OpenStreetMap contributors (ODbL), via a Pocket City scene'},
        'buildings': buildings,
        'roads': areas(s['roads']),
        'walk': areas(s['paths']) + areas(s['walk']),
        'lawns': lawns,
        'blocks': blocks,
        'crossings': [[[R(a[0]), R(-a[1])], [R(b[0]), R(-b[1])]] for a, b in s['markings']],
        'trees': [[R(t[0]), R(-t[1])] for t in s['trees']],
        'signals': [[R(f['x']), R(-f['y'])] for f in s['furniture'] if f['k'] == 'signal'],
        # shop names as OpenStreetMap records them (debrand.py keeps them and drops vacant units and ATMs)
        'pois': [{'n': q['name'], 'x': R(q['x']), 'z': R(-q['y'])} for q in s.get('pois', [])],
        'centerlines': [[[R(x), R(-y)] for x, y in c['p']] for c in s['centerlines']],
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"game map: {len(buildings)} buildings, {len(out['roads'])} road areas, {len(out['walk'])} paved areas, "
          f"{len(lawns)} lawns, {len(out['crossings'])} crossings -> {dst}")


if __name__ == '__main__':
    main(*sys.argv[1:3])
