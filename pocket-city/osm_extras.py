"""Add street detail and the city round the edge to the game's Shibuya map, straight from OpenStreetMap.

    pocket-city/.venv/bin/python -I pocket-city/osm_extras.py pocket-city/work/scene.json pocket-city/work/osm.json \
        pocket-city/work/plot.json src/data/shibuya-map.json

Run after export_game.py (and whatever patched its output). It changes only these keys, every time from the scene
and OpenStreetMap, so running it again gives the same file:
- roads / walk / blocks: the carriageway minus the mapped sidewalks (footway=sidewalk, 3.2 m wide), which become
  raised pavement; the lanes (3 m either side of a driving centreline) always stay road;
- crossings: the mapped crossing ways that are marked or signalled (kerb to kerb);
- signals: a pedestrian signal at each end of a signalled crossing, set back onto the pavement and facing across:
  [x, z, yaw];
- benches: one at each bus stop and one every ~40 m along the sidewalks, on the side away from the road: [x, z, yaw];
- outer: the real buildings in a 50 m band round the square (footprints simplified, clipped to the band),
  {r: ring, h: height};
- outerRoads: the roads in that band, as polygons (outer ring + holes).
Coordinates as everywhere in the game file: metres, game x = plot x, game z = -plot y.
"""
import json
import math
import sys
import zlib

from shapely.geometry import LineString, Point, Polygon, MultiPolygon, box
from shapely.ops import unary_union

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from export_game import areas, ring_out  # noqa: E402

R = lambda v: round(v, 2)
BAND = 50
SIDEWALK_HALF = 1.6
WIDTH = {'motorway': 9, 'trunk': 8, 'primary': 7, 'secondary': 6, 'tertiary': 5, 'unclassified': 4, 'residential': 4,
         'service': 3, 'trunk_link': 5, 'primary_link': 5, 'pedestrian': 4, 'living_street': 4}


def polys(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]


def game_poly(p):
    """a plot-frame polygon -> [outer, hole...] in game coordinates"""
    return [ring_out(p.exterior.coords)] + [ring_out(h.coords) for h in p.interiors]


def main(scene_p, osm_p, plot_p, dst):
    s = json.load(open(scene_p, encoding='utf-8'))
    osm = json.load(open(osm_p, encoding='utf-8'))
    plot = json.load(open(plot_p, encoding='utf-8'))
    out = json.load(open(dst, encoding='utf-8'))
    H = s['meta']['half']
    level = s['meta'].get('level', 3.4)

    lat0, lon0, rot = plot['lat'], plot['lon'], plot['rotation']
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110574
    cr, sr = math.cos(math.radians(-rot)), math.sin(math.radians(-rot))

    def P(lat, lon):
        x, y = (lon - lon0) * kx, (lat - lat0) * ky
        return (x * cr - y * sr, x * sr + y * cr)

    SQ = box(-H, -H, H, H)
    BIG = box(-H - BAND, -H - BAND, H + BAND, H + BAND)
    RING = BIG.difference(SQ)
    els = osm['elements']
    ways = [e for e in els if e['type'] == 'way' and e.get('geometry')]
    nodes = [e for e in els if e['type'] == 'node']
    line = lambda e: LineString([P(g['lat'], g['lon']) for g in e['geometry']])

    # ---- the carriageway, less the sidewalks (the scene's roads, as export_game.py makes them, in the plot frame)
    road = unary_union([Polygon([(x, -z) for x, z in poly[0]], [[(x, -z) for x, z in h] for h in poly[1:]]).buffer(0)
                        for poly in areas(s['roads'])])
    lanes = unary_union([LineString([(x, -z) for x, z in c]).buffer(3.0) for c in out['centerlines'] if len(c) > 1])
    side_lines = [line(e) for e in ways if e.get('tags', {}).get('footway') == 'sidewalk']
    sidewalks = unary_union([l.buffer(SIDEWALK_HALF, cap_style=2) for l in side_lines]).intersection(SQ).difference(lanes)
    new_road = road.difference(sidewalks).buffer(0)
    out['roads'] = [game_poly(p) for p in polys(new_road) if p.area > 0.5]
    paved = sidewalks.intersection(road)
    base_walk = areas(s['paths']) + areas(s['walk'])
    out['walk'] = base_walk + [game_poly(p.simplify(0.05)) for p in polys(paved) if p.area > 1]
    rest = SQ.difference(new_road)
    out['blocks'] = [game_poly(p.simplify(0.05)) for p in polys(rest) if p.area > 0.5]

    # ---- crossings that are marked or signalled, kerb to kerb
    def kind(t):
        return t.get('crossing') or ('traffic_signals' if t.get('crossing_ref') == 'zebra' else '')
    crossings, signals = [], []
    for e in ways:
        t = e.get('tags', {})
        if t.get('footway') != 'crossing' and t.get('highway') != 'crossing':
            continue
        k = kind(t)
        if k not in ('traffic_signals', 'marked', 'uncontrolled', 'zebra', 'pedestrian_signals'):
            continue
        l = line(e).intersection(new_road)
        segs = [g for g in ([l] if isinstance(l, LineString) else getattr(l, 'geoms', [])) if isinstance(g, LineString)]
        if not segs:
            continue
        seg = max(segs, key=lambda g: g.length)
        if seg.length < 3:
            continue
        a, b = seg.coords[0], seg.coords[-1]
        crossings.append([[R(a[0]), R(-a[1])], [R(b[0]), R(-b[1])]])
        if k in ('traffic_signals', 'pedestrian_signals'):
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dy)
            ux, uy = dx / L, dy / L
            for (px, py), s_ in ((a, -1), (b, 1)):
                # on the pavement: a metre past the kerb, a little to one side of the crossing
                spot = None
                for fwd in (1.0, 1.8, 2.8):
                    for side in (2.4, -2.4, 1.4, -1.4, 0.0):
                        x, y = px + ux * fwd * s_ - uy * side, py + uy * fwd * s_ + ux * side
                        q = Point(x, y)
                        if SQ.contains(q) and not new_road.buffer(0.4).contains(q):
                            spot = (x, y)
                            break
                    if spot:
                        break
                if not spot or any(math.hypot(spot[0] - o[0], -spot[1] - o[1]) < 2.5 for o in signals):
                    continue
                x, y = spot
                # facing across the road (the head's front toward the far kerb), in game yaw
                gx, gz = -ux * s_, uy * s_
                signals.append([R(x), R(-y), R(math.atan2(gx, gz))])
    out['crossings'] = crossings
    out['signals'] = signals

    # ---- benches: at the bus stops, and along the sidewalks away from the kerb
    benches = []
    def bench_near(x, y):
        """the nearest point of road, so the bench can sit back from it and face it"""
        q = new_road.exterior if isinstance(new_road, Polygon) else None
        near = None
        best = 1e9
        for p in polys(new_road):
            d = p.exterior.distance(Point(x, y))
            if d < best:
                best, near = d, p.exterior
        if near is None:
            return None
        n = near.interpolate(near.project(Point(x, y)))
        return n.x, n.y
    taken = []
    def place(x, y):
        if not SQ.buffer(-2).contains(Point(x, y)) or any(math.hypot(x - a, y - b) < 12 for a, b in taken):
            return
        k = bench_near(x, y)
        if not k:
            return
        rx, ry = k[0] - x, k[1] - y
        L = math.hypot(rx, ry) or 1
        rx, ry = rx / L, ry / L
        # 2.2 m back from the kerb, on pavement, clear of buildings
        bx, by = k[0] - rx * 2.2, k[1] - ry * 2.2
        if new_road.contains(Point(bx, by)):
            return
        for b in s['buildings']:
            if len(b['ring']) > 2 and Polygon(b['ring']).buffer(1.0).contains(Point(bx, by)):
                return
        taken.append((bx, by))
        # a bench's front is its +z: face the road (game z = -plot y)
        benches.append([R(bx), R(-by), R(math.atan2(rx, -ry))])
    for e in nodes:
        t = e.get('tags', {})
        if t.get('highway') == 'bus_stop' or t.get('amenity') == 'bench':
            place(*P(e['lat'], e['lon']))
    for l in side_lines:
        l = l.intersection(SQ)
        for g in ([l] if isinstance(l, LineString) else getattr(l, 'geoms', [])):
            if not isinstance(g, LineString):
                continue
            d = 20.0
            while d < g.length - 5:
                p = g.interpolate(d)
                place(p.x, p.y)
                d += 40
    out['benches'] = benches

    # ---- the real city in a 50 m band round the square
    inside_ids = {b['id'] for b in out['buildings']}
    outer = []
    for e in ways:
        t = e.get('tags', {})
        if 'building' not in t or f"w{e['id']}" in inside_ids or len(e['geometry']) < 4:
            continue
        try:
            p = Polygon([P(g['lat'], g['lon']) for g in e['geometry']]).buffer(0)
        except Exception:
            continue
        if not p.intersects(RING):
            continue
        p = p.intersection(RING).simplify(0.8)
        h = None
        try:
            h = float(str(t.get('height', '')).replace('m', '').strip())
        except ValueError:
            pass
        if not h and t.get('building:levels'):
            try:
                h = float(t['building:levels']) * level
            except ValueError:
                pass
        if not h:
            h = (3 + zlib.crc32(str(e['id']).encode()) % 6) * level
        for q in polys(p):
            if q.area > 6:
                outer.append({'r': ring_out(q.exterior.coords), 'h': R(h)})
    out['outer'] = outer
    rl = []
    for e in ways:
        w = WIDTH.get(e.get('tags', {}).get('highway', ''))
        if w:
            rl.append(line(e).buffer(w, cap_style=2))
    out['outerRoads'] = [game_poly(p.simplify(0.3)) for p in polys(unary_union(rl).intersection(RING)) if p.area > 4]

    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"roads {len(out['roads'])}, +{len(polys(paved))} sidewalk areas, {len(crossings)} crossings, "
          f"{len(signals)} signals, {len(benches)} benches, {len(outer)} outer buildings, "
          f"{len(out['outerRoads'])} outer road areas -> {dst}")


if __name__ == '__main__':
    main(*sys.argv[1:5])
