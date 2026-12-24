"""The city past the edge of the plot: a 100 m band of real buildings and roads, as plain low-detail blocks.

    pocket-city/.venv/bin/python -I pocket-city/outskirts.py pocket-city/work [src/data/shibuya-map.json]
    pocket-city/.venv/bin/python -I pocket-city/outskirts.py pocket-city/bukit-bintang/work

Reads scene.json, osm.json and plot.json of the work folder (nothing is downloaded: the extract reaches well past the
band) and writes outskirts.json beside them, in the plot's frame (metres, y towards the top of the plot):
- buildings: {id, r: ring, h: height, est: 1 where the height is estimated, n: name}; a building cut by the plot's edge
  goes on outside with the height it has inside;
- roads, rails, greens, water: polygons, [outer ring, hole...].
outskirts_page.py draws it on the Pocket City page. With a game map as the second argument it also writes that map's
outer, outerRoads and meta.band (game x = plot x, z = -plot y); nothing else in the file changes.
"""
import json
import math
import sys
import zlib

from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union

BAND = 100
WIDTH = {'motorway': 9, 'trunk': 8, 'primary': 7, 'secondary': 6, 'tertiary': 5, 'unclassified': 4, 'residential': 4,
         'service': 2.5, 'trunk_link': 5, 'primary_link': 5, 'motorway_link': 5, 'secondary_link': 5, 'pedestrian': 4, 'living_street': 4}
# heights of the hand-built landmarks the edge cuts (landmarks.js), so the part outside matches
CUT_H = {'w1508014654': 43, 'w1508014648': 8.4}
R = lambda v: round(v, 2)


def polys(g):
    return [] if g.is_empty else [g] if isinstance(g, Polygon) else [p for q in getattr(g, 'geoms', []) for p in polys(q)]


def number(v):
    try:
        return float(str(v or '').replace('m', '').strip())
    except ValueError:
        return None


def main(work, game=None):
    load = lambda n: json.load(open(f'{work}/{n}.json', encoding='utf-8'))
    s, osm, plot = load('scene'), load('osm'), load('plot')
    H, level = s['meta']['half'], s['meta'].get('level', 3.4)
    a = math.radians(plot['rotation'])
    kx, ky = 111320 * math.cos(math.radians(plot['lat'])), 110574

    def pt(g):
        x, y = (g['lon'] - plot['lon']) * kx, (g['lat'] - plot['lat']) * ky
        return x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)

    def shape_of(e):
        """a closed way, or a multipolygon relation, as a polygon in the plot's frame"""
        if e['type'] == 'way':
            g = e.get('geometry') or []
            return Polygon([pt(q) for q in g]).buffer(0) if len(g) > 3 else Polygon()
        part = lambda role: unary_union(list(polygonize(unary_union([LineString([pt(q) for q in m['geometry'] if q]) for m in e.get('members', [])
                                                                     if m.get('role') in role and len(m.get('geometry') or []) > 1]))))
        try:
            return part(('outer', 'outline', '')).difference(part(('inner',)))
        except Exception:
            return Polygon()

    sq = box(-H, -H, H, H)
    ring = box(-H - BAND, -H - BAND, H + BAND, H + BAND).difference(sq)
    sides = [box(H, -H - BAND, H + BAND, H + BAND), box(-H - BAND, -H - BAND, -H, H + BAND), box(-H, H, H, H + BAND), box(-H, -H - BAND, H, -H)]
    els = osm['elements']
    inside = {b['id']: b for b in s['buildings']}
    shapes = [(e, e.get('tags', {}), shape_of(e)) for e in els if e['type'] in ('way', 'relation') and ('building' in e.get('tags', {}) or 'building:part' in e.get('tags', {}))]
    parts = [(p, number(t.get('height')) or (number(t.get('building:levels')) or 0) * level) for e, t, p in shapes if 'building:part' in t and not p.is_empty]
    out = []
    for e, t, p in shapes:
        if t.get('building', 'no') in ('no', 'roof') or p.is_empty or not p.intersects(ring) or p.intersection(ring).area < 12:
            continue
        i = f"{e['type'][0]}{e['id']}"
        old, est = inside.get(i, {}), 0
        h = CUT_H.get(i) or old.get('h') or number(t.get('height')) or (number(t.get('building:levels')) or old.get('lv') or 0) * level
        if not h:
            tall = [ph for q, ph in parts if ph and p.buffer(.5).contains(q)]
            h = max(tall) if tall else 0
        if not h:
            # no mapped height: small houses low, bigger plots taller, the same every run
            k, est = zlib.crc32(i.encode()) % 100 / 100, 1
            h = level * round((2 + 2 * k) if p.area < 200 else (3 + 4 * k) if p.area < 900 else (4 + 6 * k))
        # each piece lies wholly beyond one side of the plot, so it is clearly before or behind it
        for side in ([ring] if any(q.buffer(.01).contains(p) for q in sides) else sides):
            for q in polys(p.intersection(side)):
                q = q.simplify(1).buffer(0)
                for q in polys(q):
                    if q.area > 12:
                        q = Polygon(q.exterior)
                        c = list(q.exterior.coords)[:-1]
                        if not q.exterior.is_ccw:
                            c.reverse()
                        o = {'id': i, 'r': [[R(x), R(y)] for x, y in c], 'h': R(h)}
                        if est:
                            o['est'] = 1
                        if t.get('name:en') or t.get('name'):
                            o['n'] = t.get('name:en') or t['name']
                        out.append(o)
    flat = lambda g, tol=.4, least=6: [[[[R(x), R(y)] for x, y in list(r.coords)[:-1]] for r in [p.exterior, *p.interiors]]
                                       for q in polys(g.intersection(ring).simplify(tol)) for p in [q] if p.area > least]
    lines = lambda pick: unary_union([LineString([pt(q) for q in e['geometry']]).buffer(w, cap_style=2, join_style=1, quad_segs=3) for e in els
                                      if e['type'] == 'way' and len(e.get('geometry') or []) > 1 and e.get('tags', {}).get('tunnel') in (None, 'no') and (w := pick(e['tags']))]) if els else Polygon()
    area = lambda pick: unary_union([shape_of(e) for e in els if e['type'] in ('way', 'relation') and pick(e.get('tags', {}))] or [Polygon()])
    road = lines(lambda t: t.get('area') != 'yes' and WIDTH.get(t.get('highway', '')))
    res = {'half': H, 'band': BAND, 'source': 'OpenStreetMap contributors (ODbL)', 'buildings': out, 'roads': flat(road),
           'rails': flat(lines(lambda t: 2.2 if t.get('railway') in ('rail', 'light_rail') else 0)),
           'greens': flat(area(lambda t: t.get('leisure') in ('park', 'garden', 'pitch') or t.get('landuse') in ('grass', 'forest', 'cemetery') or t.get('natural') in ('wood', 'scrub', 'grassland'))),
           'water': flat(area(lambda t: t.get('natural') == 'water' or t.get('waterway') == 'riverbank'))}
    json.dump(res, open(f'{work}/outskirts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"outskirts: {len(out)} blocks ({sum(1 for b in out if b.get('est'))} with an estimated height), "
          + ', '.join(f'{len(res[k])} {k}' for k in ('roads', 'rails', 'greens', 'water')))
    if game:
        m = json.load(open(game, encoding='utf-8'))
        flip = lambda r: [[x, R(-y)] for x, y in r]
        m['meta']['band'] = BAND
        m['outer'] = [{'r': flip(b['r']), 'h': b['h']} for b in out]
        m['outerRoads'] = [[flip(r) for r in p] for p in res['roads']]
        json.dump(m, open(game, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'game map: outer, outerRoads and meta.band -> {game}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
