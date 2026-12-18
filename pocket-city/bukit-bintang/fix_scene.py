"""Bukit Bintang scene fixes, run after prep.py and debrand.py:  python3 fix_scene.py work/scene.json

It reads work/scene-prep.json (the scene as prep.py and debrand.py left it; made from scene.json the first time) and
writes scene.json, so it can be run again after any change here.

- OpenStreetMap maps the covered walkways and entrance canopies along Jalan Bukit Bintang as building=roof with no
  height; drawn as ordinary buildings they would stand as 3-6 storey boxes. They become thin canopies 3.4-4 m up.
- Shapes the hand-built landmarks replace or cover: Pavilion Elite's outline (mapped as a roof, inside the part of
  Pavilion this plot shows), the monorail station's outline (hand-built over the road) and the two canopy roofs in
  Pavilion's entrance recess.
- Outlines mapped on top of each other: the Grand Millennium's podium has its core cut out, a small piece inside both is
  dropped, and the 2-level copy of the 9-level Yayasan Selangor outline is dropped (its name moves to the other).
- The ANSA hotel's pieces, merged into one building.
- Low rows of shops and kiosks the map leaves without a height (from street photos).
- Shop signs. The engine gives each wall of a building one sign, taken from the building's shop list in turn, so a
  building with several shops gets their names on the wrong walls. Here every named shop on the ground floor in
  OpenStreetMap is put on the wall it stands behind: long walls are split between neighbouring shops, and the
  building's shop list is rewritten so wall i carries the name of the shop at wall i (an empty name where the map
  names no shop). Shops on basement or upper floors, and shops inside the hand-built malls, get no street sign.
- Crossings. prep.py draws a crossing from its node, as a short straight stripe across the nearest road, so the
  scramble crossing at the Jalan Bukit Bintang / Jalan Sultan Ismail junction (mapped as four sides and two
  diagonals, opened June 2021) came out in fragments. Every mapped crossing way (footway=crossing, not unmarked) is
  drawn along its own path, kerb to kerb; node crossings with no way are kept. They are painted
  yellow by landmarks.js (the engine paints crossings and lane lines in one colour).
"""
import json
import math
import os
import shutil
import sys

from shapely.geometry import box, LineString, Point, Polygon
from shapely.ops import unary_union

CANOPY_TYPES = {'roof', 'yes;roof'}
LOW = {'w708742106': 4.4,   # the one-storey row of shops (7-Eleven, Baker's Cottage, KOI Thé...) at the top of the street
       'w708742107': 4.4}   # the row of cafés and kiosks in front of Fahrenheit 88
# buildings mapped as several touching pieces with different heights (a thin C-shaped strip wrapped round the
# others) clash when each is drawn as its own box; they become one building with the height the map gives its tower
MERGE = {'ANSA Hotel Kuala Lumpur': {'ids': ['w583846099', 'w583846104', 'w365452250', 'w583846098', 'w583846100', 'w583846101',
                                             'w583846102', 'w583846103', 'w583846105'], 'lv': 13}}
# WOLO Bukit Bintang is mapped in one outline with the shophouses east of it: its own end (west of x = -62, under
# the tower) becomes the landmark, the rest stays a generic row
SPLIT = {'w516568217': (-62, 'w516568217b')}
# split across y: the part north of the cut keeps the id. The Starhill block runs 110 m south and wraps a 122 m hotel;
# whole, its footprint sorts behind that hotel and the hotel is painted over the corner drum
YSPLIT = {'w190885799': (-60, 'w190885799b')}
# the shophouse row east of WOLO (Damascus, Madfoon Palace, Go Tarbush, Hameediyah, Manekineko) is hand-built from
# WOLO's edge (x = -62) to the party wall east of the karaoke building (x -24.2, a vertex of the mapped outline); the
# rest of the row stays generic
ROW, ROW_REST, ROW_CUT = 'w516568217b', 'w516568217c', -24.2
# WOLO's brick front on Jalan Bukit Bintang is brought forward to the line of its east bay (the mapped outline steps
# back 4 m west of x = -67.5); the chamfered corner runs on to meet it. The pavement round it is filled in to the
# building (the map's footway is a 1-2 m strip along the kerb), and the walking route along it is set 2.6 m off the
# brick (1.6 m outside the glass skin landmarks.js draws), so people keep off the road
WOLO_ID, WOLO_WALK = 'w516568217', 2.6
WOLO_KERB = [(-58.6, 14.9), (-78.0, 15.2), (-82.6, 16.1), (-86.5, 17.7), (-89.7, 20.3), (-93.4, 22.6), (-94.4, 24.4),
             (-94.7, 36.3), (-93.1, 47.9)]


def _line(a, b, off=0.0):
    L = math.dist(a, b)
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    return (a[0] + u[1] * off, a[1] - u[0] * off), u     # off > 0: to the right of a -> b


def _meet(l, m):
    (p, d), (q, e) = l, m
    den = d[0] * e[1] - d[1] * e[0]
    t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den
    return (round(p[0] + d[0] * t, 2), round(p[1] + d[1] * t, 2))


def wolo_front(s):
    b = next((b for b in s['buildings'] if b['id'] == WOLO_ID), None)
    if not b:
        return
    bay = ((-67.49, 19.84), (-62.0, 19.69))
    cor = ((-90.19, 31.69), (-85.69, 24.46))
    west = ((-89.87, 47.31), (-90.19, 31.69))
    corner = _meet(_line(*bay), _line(*cor))
    b['ring'] = [list(corner), [-90.19, 31.69], [-89.87, 47.31], [-62.0, 46.57], [-62.0, 19.69]]
    b['obb'] = obb_of(b['ring'])
    # the walk: each wall's line taken so that its right side is outward
    sL, cL, wL = _line(*bay, WOLO_WALK), _line(*cor, WOLO_WALK), _line(*west, WOLO_WALK)
    run = [_meet(sL, cL), _meet(cL, wL), (round(wL[0][0] + wL[1][0] * (47.0 - wL[0][1]) / wL[1][1], 2), 47.0)]
    for r in s['routes']:
        if r['kind'] != 'ped':
            continue
        pts = r['p']
        near = [i for i, (x, y) in enumerate(pts) if x < -79 and 14 < y < 48.5 and x > -97]
        if len(near) < 3:
            continue
        i0, i1 = near[0], near[-1]
        east_first = pts[i0 - 1][0] > -79 if i0 > 0 else False
        r['p'] = pts[:i0] + [list(p) for p in (run if east_first else run[::-1])] + pts[i1 + 1:]
    fill = WOLO_KERB + [(-89.87, 47.31), (-90.19, 31.69), corner, (-62.0, 19.69), (-58.6, 19.6)]
    s['paths'].append([[list(p) for p in fill]])


def obb_of(ring):
    """the oriented box prep.py gives each building: centre, long axis, length, width, how much of it is filled"""
    import math
    poly = Polygon(ring)
    r = list(poly.minimum_rotated_rectangle.exterior.coords)[:4]
    e1, e2 = (r[1][0] - r[0][0], r[1][1] - r[0][1]), (r[2][0] - r[1][0], r[2][1] - r[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    ax, L, W = (e1, l1, l2) if l1 >= l2 else (e2, l2, l1)
    c = poly.minimum_rotated_rectangle.centroid
    return {'c': [round(c.x, 2), round(c.y, 2)], 'ax': [round(ax[0] / L, 4), round(ax[1] / L, 4)], 'L': round(L, 2), 'W': round(W, 2), 'fill': round(poly.area / (L * W), 3)}
DROP = {'w583403042', 'w583403043', 'w582785945', 'w583392346', 'w583392347', 'w583392348', 'w583392349',
        'w583392350', 'w583392351', 'w457840929', 'w24375094', 'w585538313',
        'w585538314'}   # the second canopy roof over Pavilion's entrance recess (drawn as a floating block)
# overlapping outlines that the painter cannot order (two solids in the same space): the small round piece inside the
# Grand Millennium's core and podium, and the 2-level copy of the 9-level Yayasan Selangor outline (its name is kept)
DROP |= {'w583407964', 'w708742099'}
NAME_TO = {'w1508014654': 'w708742099'}
CARVE = {'w583407966': ['w583407965']}   # the Grand Millennium podium block, with the core that rises through it cut out
# hand-built in landmarks.js, with their own façade signs
LANDMARK_IDS = {'w516568217', 'w516568217b', 'w190885803', 'w28271276', 'w190885797', 'w190885799', 'w1409378396',
                'w708742104', 'w708742105', 'w760247744',
                # Grand Millennium: tower, porte-cochère, podium
                'w122300607', 'w583407967', 'w583407968', 'w583407969', 'w583407970', 'w583407971', 'w583407972',
                'r8631750.0', 'r8631750.1', 'w583407964', 'w583407965', 'w583407966', 'w583407973', 'w583407974', 'w583407975', 'w190885799b'}
NOT_SHOPS = {'vacant', 'atm', 'artwork', 'memorial', 'statue', 'bench', 'vending_machine', 'viewpoint', 'information',
             'ticket_validator', 'parking', 'parking_entrance', 'taxi', 'bicycle_parking', 'motorcycle_parking',
             'charging_station', 'toilets', 'fountain', 'waste_basket', 'post_box', 'telephone', 'clock', 'bus_station',
             'shelter', 'drinking_water', 'money_transfer', 'payment_terminal', 'hostel', 'hotel', 'apartment'}
SHOP_KEYS = ('shop', 'amenity', 'office', 'craft', 'leisure')
# names as they read on the shopfront, where OpenStreetMap's name adds a word in another script
SHOWN = {'Damascus Шаурма': 'Damascus'}
MIN_FACE = 3.5      # the engine draws a shopfront only on walls at least this long
REACH = 7.0         # a shop belongs to a wall within this distance


def street_level(level):
    if level is None:
        return True
    parts = [p.strip() for p in str(level).replace(',', ';').split(';')]
    return any(p in ('0', 'G', '0.5') for p in parts)


def projector(plot):
    lat0, lon0, rot = plot['lat'], plot['lon'], plot['rotation']
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110574
    cr, sr = math.cos(math.radians(-rot)), math.sin(math.radians(-rot))
    return lambda la, lo: ((lo - lon0) * kx * cr - (la - lat0) * ky * sr, (lo - lon0) * kx * sr + (la - lat0) * ky * cr)


def street_shops(osm, plot, half):
    P = projector(plot)
    out = []
    for e in osm['elements']:
        t = e.get('tags', {})
        if e['type'] != 'node' or not t.get('name'):
            continue
        kind = next((t[k] for k in SHOP_KEYS if k in t), None)
        if not kind or kind in NOT_SHOPS or not street_level(t.get('level')):
            continue
        x, y = P(e['lat'], e['lon'])
        if abs(x) <= half and abs(y) <= half:
            out.append({'x': round(x, 2), 'y': round(y, 2), 'name': SHOWN.get(t['name'], t['name']), 'en': t.get('name:en', ''), 'kind': kind})
    return out


def place_signs(s, shops):
    def area_of(r):
        return sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(r, r[1:] + r[:1])) / 2

    # the engine's own test (city.js inRings): a point is on open ground if it is inside an odd number of the rings
    # of any road, walk or path group
    def inside(p, r):
        c = False
        for k in range(len(r)):
            (xi, yi), (xj, yj) = r[k], r[k - 1]
            if (yi > p[1]) != (yj > p[1]) and p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi:
                c = not c
        return c
    groups = s['roads'] + s['walk'] + s['paths']
    boxes = [(min(q[0] for r in g for q in r), min(q[1] for r in g for q in r), max(q[0] for r in g for q in r), max(q[1] for r in g for q in r)) for g in groups]

    class Ground:
        @staticmethod
        def contains(pt):
            x, y = pt.x, pt.y
            for g, (x0, y0, x1, y1) in zip(groups, boxes):
                if x0 <= x <= x1 and y0 <= y <= y1 and sum(inside((x, y), r) for r in g) % 2:
                    return True
            return False
    open_ground = Ground
    polys = {b['id']: Polygon(b['ring']).buffer(0) for b in s['buildings']}

    def faces_of(b):
        r, sign = b['ring'], math.copysign(1, area_of(b['ring']))
        out = []
        for i, a in enumerate(r):
            c = r[(i + 1) % len(r)]
            L = math.dist(a, c)
            if L < .05:
                out.append(None)
                continue
            u = ((c[0] - a[0]) / L, (c[1] - a[1]) / L)
            n = (u[1] * sign, -u[0] * sign)
            m = ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
            street = any(open_ground.contains(Point(m[0] + n[0] * d, m[1] + n[1] * d)) for d in (2.2, 4.5, 7))
            out.append({'i': i, 'a': a, 'c': c, 'u': u, 'n': n, 'L': L, 'street': street})
        return out

    # each shop to the nearest street wall of a generic building
    walls = []
    for b in s['buildings']:
        if b['id'] in LANDMARK_IDS or (b.get('min') or 0) > .5:
            continue
        for f in faces_of(b):
            if f and f['street'] and f['L'] >= MIN_FACE:
                walls.append((b, f))
    by_face, unplaced = {}, []
    for p in shops:
        pt = Point(p['x'], p['y'])
        if any(polys[i].contains(pt) for i in LANDMARK_IDS if i in polys):
            continue   # inside a hand-built mall: its façade carries its own signs
        # a shop mapped inside a building goes to that building's nearest street wall; one mapped outside, to the
        # nearest street wall within REACH
        home = next((bid for bid, pg in polys.items() if bid not in LANDMARK_IDS and pg.contains(pt)), None)
        best, bd = None, (1e9 if home else REACH)
        for b, f in walls:
            if home and b['id'] != home:
                continue
            d = LineString([f['a'], f['c']]).distance(pt)
            if d < bd:
                best, bd = (b['id'], f['i']), d
        if home and not best:
            best, bd = None, REACH
            for b, f in walls:
                d = LineString([f['a'], f['c']]).distance(pt)
                if d < bd:
                    best, bd = (b['id'], f['i']), d
        if best:
            by_face.setdefault(best, []).append(p)
        else:
            unplaced.append(p['name'])

    pois, signed, split = [], 0, 0
    for b in s['buildings']:
        mine = {i: v for (bid, i), v in by_face.items() if bid == b['id']}
        if not mine:
            continue
        ring, names = [], []
        for i, a in enumerate(b['ring']):
            c = b['ring'][(i + 1) % len(b['ring'])]
            here = mine.get(i, [])
            if not here:
                ring.append(a)
                names.append('')
                continue
            L = math.dist(a, c)
            u = ((c[0] - a[0]) / L, (c[1] - a[1]) / L)
            # one sign per shop, in order along the wall; neighbours split the wall halfway between them
            here = sorted({p['name']: p for p in here}.values(), key=lambda p: (p['x'] - a[0]) * u[0] + (p['y'] - a[1]) * u[1])
            ts = [min(L, max(0, (p['x'] - a[0]) * u[0] + (p['y'] - a[1]) * u[1])) for p in here]
            cuts = [0.0]
            for k in range(1, len(here)):
                t = (ts[k - 1] + ts[k]) / 2
                if t - cuts[-1] >= MIN_FACE and L - t >= MIN_FACE:
                    cuts.append(t)
            segs = list(zip(cuts, cuts[1:] + [L]))
            split += len(segs) - 1
            for k, (t0, t1) in enumerate(segs):
                ring.append([round(a[0] + u[0] * t0, 2), round(a[1] + u[1] * t0, 2)])
                inseg = [p for p, t in zip(here, ts) if t0 - 1e-6 <= t <= t1 + 1e-6] or [here[min(k, len(here) - 1)]]
                names.append(inseg[0]['name'])
                signed += len(inseg[:1])
        b['ring'] = ring
        poly = Polygon(ring).buffer(0)
        sign = math.copysign(1, area_of(ring))
        for i, name in enumerate(names):
            a, c = ring[i], ring[(i + 1) % len(ring)]
            L = math.dist(a, c) or 1
            n = ((c[1] - a[1]) / L * sign, -(c[0] - a[0]) / L * sign)
            m = ((a[0] + c[0]) / 2 - n[0] * .5, (a[1] + c[1]) / 2 - n[1] * .5)
            if not poly.contains(Point(m)):
                m = poly.representative_point().coords[0]
            pois.append({'x': round(m[0], 2), 'y': round(m[1], 2), 'name': name, 'en': '', 'kind': 'shop', 'b': b['id']})
    s['pois'] = pois
    return signed, split, unplaced


def crossings(s, osm, plot):
    P = projector(plot)
    # crossing ways run kerb to kerb; the road outlines do not cover the whole junction, so they are only kept to
    # the plot, not clipped to the road
    half = plot['size'] / 2 - 1
    road = Polygon([(-half, -half), (half, -half), (half, half), (-half, half)])
    ways = []
    for e in osm['elements']:
        t = e.get('tags', {})
        if e['type'] == 'way' and t.get('footway') == 'crossing' and t.get('crossing') not in ('unmarked', 'no') and e.get('geometry'):
            line = LineString([P(g['lat'], g['lon']) for g in e['geometry']]).intersection(road)
            for piece in getattr(line, 'geoms', [line]):
                if piece.geom_type == 'LineString' and piece.length > 2:
                    ways.append(piece)
    keep = [m for m in s['markings'] if not any(w.distance(LineString(m)) < 3 for w in ways)]
    # the crossings are painted yellow in Kuala Lumpur (street photos) while lane lines stay white, and the engine paints
    # both in one colour: the crossings go to their own list, which landmarks.js paints
    s['markings'] = []
    s['zebra'] = keep + [[[round(x, 2), round(y, 2)] for x, y in w.coords] for w in ways]
    return len(ways), len(keep)


# café tables put by hand: (x, y) by the table's index. 44 was inside MRT entrance D (in front of Lot 10); the gap
# between the entrance and Lot 10 is where its side door opens, so it goes on the paving off the entrance's west end
CAFE_AT = {44: (-100.0, -5.0)}


def settle_cafes(s, clear=2.2):
    """prep.py sets café tables (illustrative) outside bars and restaurants without looking at canopies and station
    entrances: move any table standing inside a building (or within a step of its wall) to the nearest open pavement, off the roads."""
    import math
    walls = unary_union([Polygon(b['ring']).buffer(0) for b in s['buildings'] if len(b.get('ring', [])) >= 3]).buffer(clear)
    roads = unary_union([Polygon(r[0]).buffer(0) for r in s.get('roads', []) if r and len(r[0]) >= 3]).buffer(1.0)
    blocked = walls.union(roads)
    inside = unary_union([Polygon(b['ring']).buffer(0) for b in s['buildings'] if len(b.get('ring', [])) >= 3]).buffer(.8)
    moved = 0
    for f in s.get('furniture', []):
        if f.get('k') != 'cafe' or not inside.contains(Point(f['x'], f['y'])):
            continue
        best = None
        for r in [x * .5 for x in range(1, 41)]:
            for k in range(36):
                a = k * math.pi / 18
                q = Point(f['x'] + r * math.cos(a), f['y'] + r * math.sin(a))
                if not blocked.contains(q):
                    best = q; break
            if best:
                break
        if best:
            f['x'], f['y'] = round(best.x, 2), round(best.y, 2); moved += 1
    for f in s.get('furniture', []):
        if f.get('k') == 'cafe' and f.get('i') in CAFE_AT:
            f['x'], f['y'] = CAFE_AT[f['i']]
    return moved


def main(path):
    work = os.path.dirname(os.path.abspath(path))
    prep = os.path.join(work, 'scene-prep.json')
    if not os.path.exists(prep):
        shutil.copy(path, prep)
    s = json.load(open(prep, encoding='utf-8'))
    out, canopies = [], 0
    for b in s['buildings']:
        if b['id'] in DROP:
            continue
        if b.get('type') in CANOPY_TYPES and not b.get('h'):
            b = {**b, 'min': 3.4, 'h': 4.0, 'lv': 1}
            canopies += 1
        if b['id'] in LOW:
            b = {**b, 'h': LOW[b['id']], 'lv': 1}
        out.append(b)
    dropped = len(s['buildings']) - len(out)
    s['buildings'] = out
    for bid, (cut, rest_id) in SPLIT.items():
        for b in list(s['buildings']):
            if b['id'] != bid:
                continue
            poly = Polygon(b['ring'])
            x0, y0, x1, y1 = poly.bounds
            west, east = poly.intersection(box(x0 - 1, y0 - 1, cut, y1 + 1)), poly.intersection(box(cut, y0 - 1, x1 + 1, y1 + 1))
            ring = lambda g: [[round(x, 2), round(y, 2)] for x, y in list(max(getattr(g, 'geoms', [g]), key=lambda h: h.area).exterior.coords)[:-1]]
            i = s['buildings'].index(b)
            s['buildings'][i:i + 1] = [{**b, 'ring': ring(west)}, {**b, 'id': rest_id, 'ring': ring(east)}]
    byid = {b['id']: b for b in s['buildings']}
    if ROW in byid:
        r = byid[ROW]
        rp = Polygon(r['ring'])
        x0, y0, x1, y1 = rp.bounds
        ring = lambda g: [[round(x, 2), round(y, 2)] for x, y in list(max(getattr(g, 'geoms', [g]), key=lambda h: h.area).exterior.coords)[:-1]]
        west, east = ring(rp.intersection(box(x0 - 1, y0 - 1, ROW_CUT, y1 + 1))), ring(rp.intersection(box(ROW_CUT, y0 - 1, x1 + 1, y1 + 1)))
        i = s['buildings'].index(r)
        s['buildings'][i:i + 1] = [{**r, 'ring': west, 'obb': obb_of(west)}, {**r, 'id': ROW_REST, 'ring': east, 'obb': obb_of(east)}]
    wolo_front(s)
    for bid, (cut, rest_id) in YSPLIT.items():
        for b in list(s['buildings']):
            if b['id'] != bid:
                continue
            poly = Polygon(b['ring'])
            x0, y0, x1, y1 = poly.bounds
            north, south = poly.intersection(box(x0 - 1, cut, x1 + 1, y1 + 1)), poly.intersection(box(x0 - 1, y0 - 1, x1 + 1, cut))
            ring = lambda g: [[round(x, 2), round(y, 2)] for x, y in list(max(getattr(g, 'geoms', [g]), key=lambda h: h.area).exterior.coords)[:-1]]
            i = s['buildings'].index(b)
            s['buildings'][i:i + 1] = [{**b, 'ring': ring(north), 'obb': obb_of(ring(north))}, {**b, 'id': rest_id, 'ring': ring(south), 'obb': obb_of(ring(south))}]
    for name, m in MERGE.items():
        parts = [b for b in s['buildings'] if b['id'] in m['ids']]
        if not parts:
            continue
        # the pieces include a thin shell mapped round the others (w583846104, 101 Jalan Bukit Bintang is the hotel's
        # address): the outer outline alone, filled, with no self-crossings
        u = unary_union([Polygon(b['ring']).buffer(0).buffer(.3, join_style=2) for b in parts]).buffer(-.3, join_style=2)
        u = max(getattr(u, 'geoms', [u]), key=lambda g: g.area)
        u = Polygon(u.exterior).simplify(.5).buffer(0)
        u = max(getattr(u, 'geoms', [u]), key=lambda g: g.area)
        first = next(b for b in parts if b['id'] == m['ids'][0])
        merged = {**first, 'ring': [[round(x, 2), round(y, 2)] for x, y in list(u.exterior.coords)[:-1]], 'lv': m['lv'], 'n': name}
        merged.pop('h', None)
        s['buildings'] = [merged if b is first else b for b in s['buildings'] if b is first or b['id'] not in m['ids']]
    byid = {b['id']: b for b in s['buildings']}
    for bid, cutters in CARVE.items():
        if bid not in byid:
            continue
        g = Polygon(byid[bid]['ring']).buffer(0).difference(unary_union([Polygon(byid[c]['ring']).buffer(.3, join_style=2) for c in cutters if c in byid]))   # .3 m: open the notch to the edge
        g = max(getattr(g, 'geoms', [g]), key=lambda h: h.area)
        byid[bid]['ring'] = [[round(x, 2), round(y, 2)] for x, y in list(g.exterior.coords)[:-1]]
        if 'obb' in byid[bid]:
            byid[bid]['obb'] = obb_of(byid[bid]['ring'])
    prep_names = {b['id']: b.get('n') for b in json.load(open(prep, encoding='utf-8'))['buildings']}
    for bid, src in NAME_TO.items():
        if bid in byid and prep_names.get(src):
            byid[bid]['n'] = prep_names[src]
    osm = json.load(open(os.path.join(work, 'osm.json'), encoding='utf-8'))
    plot = json.load(open(os.path.join(work, 'plot.json'), encoding='utf-8'))
    shops = street_shops(osm, plot, plot['size'] / 2)
    signed, split, unplaced = place_signs(s, shops)
    nways, nnodes = crossings(s, osm, plot)
    cafes = settle_cafes(s)
    json.dump(s, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'fix_scene: {canopies} roofs made canopies, {dropped} outlines dropped; '
          f'{len(shops)} street-level shops, {signed} signed on their own wall ({split} walls split), '
          f'{len(unplaced)} not near a street wall; crossings: {nways} drawn from mapped ways, {nnodes} from nodes; {cafes} café tables moved off buildings')
    if unplaced:
        print('  not placed:', ', '.join(sorted(unplaced)))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'work/scene.json')
