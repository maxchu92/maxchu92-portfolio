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
# WOLO's edge (x = -62) to the party wall east of the karaoke building (x -13.56, a vertex of the mapped outline); the
# rest of the row stays generic
ROW, ROW_REST, ROW_CUT = 'w516568217b', 'w516568217c', -13.56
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


# the chamfered corner is only as long as the dark portal on it (7.3 m) and a 0.5 m pier each side; the portal stays where
# the photo puts it on the mapped corner, and the west wall and the Jalan Bukit Bintang wall come in to meet the short corner
WOLO_PORTAL, WOLO_PIER = (8.22, 7.3), 0.5     # portal centre, metres from the corner's west end, and its width


def wolo_lines():
    """the podium's corner points: south-east, south (end of the corner), west (start of the corner), north-west"""
    a, b = (-90.19, 31.69), (-83.08, 20.27)            # the corner as the brick front brought forward leaves it
    L = math.dist(a, b); u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    c, h = WOLO_PORTAL[0], WOLO_PORTAL[1] / 2 + WOLO_PIER
    wa = (round(a[0] + u[0] * (c - h), 2), round(a[1] + u[1] * (c - h), 2))
    sb = (round(a[0] + u[0] * (c + h), 2), round(a[1] + u[1] * (c + h), 2))
    wd = ((-89.87 + 90.19), (47.31 - 31.69))            # the mapped west wall's direction
    north = _line((-62.0, 46.57), (-89.87, 47.31))
    nw = _meet(((wa[0], wa[1]), (wd[0] / math.hypot(*wd), wd[1] / math.hypot(*wd))), north)
    return (-62.0, 19.69), sb, wa, nw


def wolo_front(s):
    b = next((b for b in s['buildings'] if b['id'] == WOLO_ID), None)
    if not b:
        return
    se, sb, wa, nw = wolo_lines()
    b['ring'] = [list(sb), list(wa), list(nw), [-62.0, 46.57], list(se)]
    b['obb'] = obb_of(b['ring'])
    # the walk: each wall's line taken so that its right side is outward
    sL, cL, wL = _line(sb, se, WOLO_WALK), _line(wa, sb, WOLO_WALK), _line(nw, wa, WOLO_WALK)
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
    fill = WOLO_KERB + [nw, wa, sb, se, (-58.6, 19.6)]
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
# Fahrenheit 88's podium is mapped with a notch on its west side, filled by an entrance canopy and an unnamed block, with
# a wing of the KL Plaza tower coming down to the ground in it; the glass podium runs straight down that side instead
# (the tower wing then stands on it), and the two pieces inside it go
F88_ID, F88_NOTCH = 'w190885797', [[1.82, -54.41], [2.19, -53.65], [3.72, -52.86], [17.27, -52.75], [17.15, -34.54],
                                   [28.96, -35.04], [29.0, -39.3], [33.86, -39.28], [33.67, -19.99]]
DROP |= {'w583403044', 'w583403045'}
NAME_TO = {'w1508014654': 'w708742099'}
CARVE = {'w583407966': ['w583407965']}   # the Grand Millennium podium block, with the core that rises through it cut out
# hand-built in landmarks.js, with their own façade signs
LANDMARK_IDS = {'w1409378415', 'w1409378397', 'w1409378410', 'w1409378403', 'w479807869', 'w1409378412', 'w1409378409', 'w1409378401', 'w1409378406', 'w1409378405', 'w1409378414', 'w1409378402', 'w708742106', 'w708742107', 'w585538315', 'w794862587', 'w516568217', 'w516568217b', 'w516568217c', 'w190885803', 'w28271276', 'w190885797', 'w190885799', 'w1409378396',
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


# ---------------------------------------------------------------- the Jalan Sultan Ismail junction
# Redrawn from an aerial photograph (Google Maps, 2026, crossings marked on it by hand): the photograph was fitted to
# the plot on the McDonald's MRT entrance roof, the monorail and the kerbs of Jalan Bukit Bintang (36 degrees, 15.3
# px/m). Jalan Sultan Ismail has three lanes on its west carriageway and two on its east, either side of a kerbed
# median planted with shrubs right under the monorail; Jalan Bukit Bintang has three lanes.
# - North of the junction the mapped carriageways, island and slip road agree with the photograph and the median is
#   mapped 2-3 m west of where the monorail was drawn: the monorail moves onto it (landmarks.js reads SCENE.monorail).
# - South of it the mapped carriageways lie 4-6 m west of the photograph's (The Cube stands at the kerb, and the
#   crossing over the arm reaches 11 m west and 8 m east of the monorail): they are redrawn round the monorail, west
#   carriageway 10 m, median 2 m, east carriageway 6.8 m. The strip of the old west carriageway becomes pavement.
# - The scramble is two diagonals, one crossing over each arm,
#   and the mapped crossing over the slip road east of the island.
MONO_A = [[-175.0, -136.4], [-135.5, -33.1], [-117.4, 20.5], [-106.2, 49.2], [-95.5, 74.0], [-72.1, 124.4], [-59.8, 144.0],
          [-48.8, 157.8], [-31.5, 175.0]]
MONO_B = [[-27.6, 175.0], [-46.7, 156.4], [-58.4, 142.2], [-70.1, 123.0], [-81.6, 99.2], [-93.3, 72.9], [-115.1, 19.4],
          [-133.0, -34.1], [-157.5, -100.4], [-175.0, -144.6]]
# Jalan Sultan Ismail north of the junction is mapped 2-3.4 m west of the line the south arm and the monorail run on
# (Google Maps shows the track and both arms nearly straight through the junction, Dec 2026): its road moves east by
# this much (m, along x, by y), tapering out where it leaves the plot. The north-east corner pavement shrinks with it.
NORTH_SHIFT = [(8, 0), (18, 3.4), (33, 3.0), (49, 2.7), (62, 2.4), (74, 2.4), (87, 1.2), (100, 0)]
# the crossings as marked on the photograph (plot coordinates); each is clipped to the kerbs (none is painted on the
# pavement of the corner plaza in front of McDonald's)
SCRAMBLE = {
    'north': [(-110.19, 15.16), (-130.49, 11.9)], 'east': [(-104.76, 8.95), (-106.01, -3.22)],
    'west': [(-139.5, 8.51), (-140.62, -1.83)], 'south': [(-137.36, -7.67), (-117.83, -9.82)],
    'ne-sw': [(-107.68, 10.6), (-135.73, -1.99)], 'se-nw': [(-109.85, -6.17), (-132.27, 10.12)],
}
NE_ISLAND = [(-105.7, 28.0), (-97.7, 16.6)]       # the north-east edge of the corner island (the slip road's kerb)
NW_KERB = [(-126.6, 19.24), (-126.48, 19.56), (-124.5, 19.9), (-124.5, 17.5), (-129.5, 11.5), (-130.49, 11.9)]   # the step cut off the north-west corner
ISLANDS = [((-103, 15), 1.5), ((-143.5, -4.5), .9)]   # the corner islands (north-east, south-west) and how round their tips are
# the crossings over Jalan Beremi and Jalan Berangan where they meet Sultan Ismail: mapped askew, the first one out on
# Sultan Ismail itself. Redrawn kerb to kerb, square to the side street and set back from the main road.
SIDE_CROSSINGS = {(-67.01, 150.4): [(-69.8, 150.9), (-66.7, 159.4)], (-108.09, 86.1): [(-106.2, 85.9), (-104.4, 90.9)]}
BEREMI_CORNER = [(-66.14, 157.71), (-63.05, 156.65), (-61.67, 158.46), (-62.07, 159.09), (-61.9, 160.3), (-66.6, 160.5)]   # a mapped notch in the pavement at the tower's corner
SI_LINES = [-7.6, -4.3, 4.3]                 # Sultan Ismail's lane lines, metres east of the monorail's axis
SI_LANES = [-9.0, -5.95, -2.65, 2.65, 5.8]   # and the middle of its lanes
# the middle of Jalan Bukit Bintang, west to east, from the mapped line and the kerbs
BB_AXIS = [(-175, 7.4), (-168, 7.0), (-141, 5.5), (-106.3, 4.4), (-77.8, 3.55), (-38.75, 4.26), (-.7, 5.14), (14, 5.87), (40.4, 6.03), (66, 6.2),
           (102.9, 6.5), (107.9, 6.39), (111.7, 5.26), (114.8, 3.85), (117.5, 2.17), (121.9, -.37), (130.9, -6.07), (146.1, -15.68), (168.7, -30), (175, -33.96)]
SI_WEST, SI_MED, SI_EAST = -11.0, 1.0, 7.8          # south arm, metres across from the monorail (east positive)


def _xat(line, y):
    for a, b in zip(line, line[1:]):
        if min(a[1], b[1]) <= y <= max(a[1], b[1]) and a[1] != b[1]:
            return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
    return None


def _interp(table, y):
    if y <= table[0][0]:
        return table[0][1]
    for (y0, v0), (y1, v1) in zip(table, table[1:]):
        if y <= y1:
            return v0 + (v1 - v0) * (y - y0) / (y1 - y0)
    return table[-1][1]


def _polys(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > .05]


def _rings(g):
    r = lambda c: [[round(x, 2), round(y, 2)] for x, y in list(c.coords)[:-1]]
    return [[r(p.exterior)] + [r(h) for h in p.interiors] for p in _polys(g)]


def sultan_ismail(s, plot):
    half = plot['size'] / 2
    square = box(-half, -half, half, half)
    # the north arm moves east onto the monorail's line: everything within its corridor (kerbs, people, furniture),
    # fading out 5 m beyond it so the side streets stay joined
    mono0 = lambda y: (_xat(MONO_A, y) + _xat(MONO_B, y)) / 2
    def nudge(x, y):
        if not (NORTH_SHIFT[0][0] < y < NORTH_SHIFT[-1][0]):
            return x
        d = x - mono0(y)
        w = 1.0 if -16 <= d <= 6 else max(0.0, 1 - (-16 - d) / 5) if d < -16 else max(0.0, 1 - (d - 6) / 5)
        return x + _interp(NORTH_SHIFT, y) * w
    def warp_ring(r):
        g = LineString(r + [r[0]]).segmentize(1.0)
        pts = [[round(nudge(x, y), 2), round(y, 2)] for x, y in list(g.coords)[:-1]]
        return [[round(x, 2), round(y, 2)] for x, y in list(Polygon(pts).simplify(.03).exterior.coords)[:-1]] if len(pts) > 3 else pts
    before = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in s['roads'] if len(r[0]) >= 3])
    s['roads'] = [[warp_ring(r) for r in rings] for rings in s['roads']]
    for r in s['routes']:
        r['p'] = [[round(nudge(x, y), 2), y] for x, y in r['p']]
    for f in s['furniture']:
        f['x'] = round(nudge(f['x'], f['y']), 2)
    for t in s['trees']:
        t[0] = round(nudge(t[0], t[1]), 2)
    s['zebra'] = [[[round(nudge(x, y), 2), y] for x, y in z] for z in s['zebra']]
    old = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in s['roads'] if len(r[0]) >= 3])
    # the monorail, moved onto the north median
    A, B = MONO_A, MONO_B
    s['monorail'] = {'A': A, 'B': B}   # its mapped line, straight over the junction
    mono = lambda y: (_xat(A, y) + _xat(B, y)) / 2

    def frame(y):
        x, d = mono(y), .5
        u = (mono(y + d) - mono(y - d), 2 * d)
        L = math.hypot(*u)
        u = (u[0] / L, u[1] / L)
        return (x, y), (u[1], -u[0])                     # the point on the monorail, and across it (east)

    def band(y0, y1, f, step=1.0):
        left, right, y = [], [], y0
        while y <= y1 + 1e-9:
            (cx, cy), n = frame(y)
            a, b = f(y)
            left.append((cx + n[0] * a, cy + n[1] * a)); right.append((cx + n[0] * b, cy + n[1] * b))
            y += step
        return Polygon(left + right[::-1]).buffer(0)

    # south arm: the old west strip becomes pavement (tapering in where the slip road from the west arm joins), the
    # carriageways are laid round the monorail, and the median is cut out
    Y0 = -135.5
    taper = lambda y: SI_WEST if y <= -34 else (-18 if y >= -22 else -18 + (SI_WEST + 18) * (-22 - y) / 12)
    removed = band(Y0, -9, lambda y: (-18, taper(y))).difference(band(Y0, -9, lambda y: (-30, -18)))
    removed = removed.intersection(old)
    carriage = band(Y0, -2, lambda y: (SI_WEST, SI_EAST))
    med_s = band(Y0, -11.5, lambda y: (-SI_MED, SI_MED))
    # the monorail leaves the plot at Y0, but the road's east side goes on some 20 m more: straight on to the edge
    (sx, sy), sn = frame(Y0 + 1)
    south_on = lambda y: (sx + sn[1] / sn[0] * (sy - y), y)          # its axis south of Y0 (along the rails' direction)
    def strip(a, b):
        p, q = south_on(Y0 + 2), south_on(Y0 - 40)
        return Polygon([(p[0] + sn[0] * a, p[1] + sn[1] * a), (p[0] + sn[0] * b, p[1] + sn[1] * b), (q[0] + sn[0] * b, q[1] + sn[1] * b), (q[0] + sn[0] * a, q[1] + sn[1] * a)])
    carriage = carriage.union(strip(SI_WEST, SI_EAST)); med_s = med_s.union(strip(-SI_MED, SI_MED))
    # north arm: a 2 m median right under the monorail, from the crossing to the plot's north edge (planted all the
    # way, as on the photographs); the mapped median runs 2-3 m west of it north of the bend, so the road is laid
    # continuous across both and the carriageways either side are made whole: 3 lanes west, 2 east
    NY1 = half - .6
    gap = [(mono(y), y) for y in [15 + i for i in range(int(NY1 - 15))] + [NY1]]
    north_fill = unary_union([band(14, NY1, lambda y: (-3.5, 3.5)), band(78, NY1, lambda y: (-11.2, 7.2))])
    med_n = LineString(gap).buffer(1.0, cap_style=2) if len(gap) > 1 else Polygon()
    medians = unary_union([med_s, med_n]).intersection(square)
    # the junction itself: its corners are cut back to the ends of the crossings (the photograph's kerbs)
    junction = unary_union([LineString(v) for v in SCRAMBLE.values()]).convex_hull
    junction = junction.union(junction.buffer(1.6).intersection(old.buffer(1.2).buffer(-1.2)))   # and the median's mapped tip
    road = old.difference(removed).union(carriage).union(junction).union(north_fill).difference(medians).intersection(square)
    # the north-east corner: the mapped pavement between the north arm and the slip road runs 36 m up to where they
    # meet; on the map it is a small island at the corner, the slip road leaving the carriageway just north of it.
    # Everything of it north-east of the island's edge becomes road.
    a, b = NE_ISLAND
    d = ((b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b))
    p1, p2 = (a[0] - d[0] * 20, a[1] - d[1] * 20), (b[0] + d[0] * 5, b[1] + d[1] * 5)
    beyond = Polygon([p1, p2, (p2[0] + 15, p2[1]), (p2[0] + 15, 60), (p1[0], 60)])
    wedge = [g for g in _polys(box(-113, 8, -93, 52).difference(road).difference(medians)) if g.distance(Point(-102, 35)) < 1]
    if wedge:
        road = road.union(unary_union(wedge).intersection(beyond).buffer(.05))
    # kerbs at the junction, where the pavement stuck out over the road: the north-west corner stepped 1.5 m into the
    # carriageway north of the crossing (now one line from the kerb to the crossing's end), and the two islands ended
    # in spikes (now rounded); slivers of pavement left in the middle of the road go too
    road = road.union(Polygon(NW_KERB)).difference(Polygon(BEREMI_CORNER))
    land = _polys(box(-150, -30, -80, 52).difference(road).difference(medians))
    for at, r in ISLANDS:
        isle = min(land, key=lambda g: g.distance(Point(at)))
        road = road.union(isle.difference(isle.buffer(-r).buffer(r)).buffer(.02))
    road = road.union(unary_union([g for g in land if g.area < 1.5]).buffer(.02)).difference(medians).intersection(square)
    # hairline gaps where two mapped pieces of road meet showed as pale lines across it: closed
    road = road.union(road.buffer(.3, join_style=2).buffer(-.3, join_style=2)).difference(medians).intersection(square)
    s['roads'] = _rings(road)
    # pavements: nothing paved on the road, and what the road gave up is paved
    onroad = road.union(medians).buffer(.02)
    clipped = lambda groups: [r for g in groups if len(g[0]) >= 3 for r in _rings(Polygon(g[0], g[1:]).buffer(0).difference(onroad)) if Polygon(r[0]).area > .5]
    s['walk'], s['paths'] = clipped(s['walk']), clipped(s['paths'])
    s['paths'] += [r for r in _rings(before.difference(onroad).intersection(square)) if Polygon(r[0]).area > .5]
    # in pieces 4 m long (across y), so people and cars depth-sort against each piece
    pieces = []
    for k in range(int(-half // 4) - 1, int(half // 4) + 1):
        pieces += _rings(medians.intersection(box(-half, k * 4, half, (k + 1) * 4)))
    s['medians'] = [p[0] for p in pieces if len(p[0]) >= 3]

    # the crossings, clipped to the kerbs
    def clip(a, b):
        L = LineString([a, b]); d = ((b[0] - a[0]) / L.length, (b[1] - a[1]) / L.length)
        ext = LineString([(a[0] - d[0] * 6, a[1] - d[1] * 6), (b[0] + d[0] * 6, b[1] + d[1] * 6)])
        pieces = [p for p in getattr(ext.intersection(road.union(medians)), 'geoms', [ext.intersection(road.union(medians))]) if p.geom_type == 'LineString']
        best = max(pieces, key=lambda p: p.intersection(L.buffer(.01)).length)
        return [[round(x, 2), round(y, 2)] for x, y in best.coords]
    lines = {k: clip(*v) for k, v in SCRAMBLE.items()}
    s['scramble'] = list(lines.values())
    box_ = unary_union([LineString(lines[k]) for k in ('north', 'east', 'west', 'south')]).convex_hull.buffer(1.0)
    s['zebra'] = [z for z in s['zebra'] if not (-160 < z[0][0] < -102 and -20 < z[0][1] < 20 and box_.buffer(4).intersects(LineString(z)))]
    for i, z in enumerate(s['zebra']):
        new = next((v for k, v in SIDE_CROSSINGS.items() if math.dist(k, z[0]) < .5), None)
        if new:
            g = max(getattr(LineString(new).intersection(road), 'geoms', [LineString(new).intersection(road)]), key=lambda q: q.length)
            s['zebra'][i] = [[round(x, 2), round(y, 2)] for x, y in g.coords]
            s.setdefault('sideCrossings', []).append(s['zebra'][i])
    painted = unary_union([LineString(z).buffer(2.2) for z in s['zebra'] + s['scramble'] if len(z) > 1]).union(box_)

    # lane lines
    def runs(samples):
        out, cur = [], []
        for q in samples:
            if q is None or painted.contains(Point(q)):
                if len(cur) > 1:
                    out.append(cur)
                cur = []
            else:
                cur.append([round(q[0], 2), round(q[1], 2)])
        if len(cur) > 1:
            out.append(cur)
        return out
    # Each line keeps a constant distance from its road's own axis, so it runs straight along the road and past the
    # mouths of side streets and slip roads (measuring thirds of the road at each point bent it towards every opening).
    def smooth(pts, r=4):
        out = []
        for i in range(len(pts)):
            m = min(r, i, len(pts) - 1 - i); w = pts[i - m:i + m + 1]
            out.append((sum(q[0] for q in w) / len(w), sum(q[1] for q in w) / len(w)))
        return out
    def offset(axis, dist):
        out = []
        for i, q in enumerate(axis):
            u, v = axis[max(0, i - 1)], axis[min(len(axis) - 1, i + 1)]
            d = (v[0] - u[0], v[1] - u[1]); dl = math.hypot(*d) or 1
            k = dist(q) if callable(dist) else dist
            out.append((q[0] + d[1] / dl * k, q[1] - d[0] / dl * k))
        return out
    inner = road.buffer(-.4)
    line = lambda axis, dist: [r for r in runs([q if inner.contains(Point(q)) else None for q in offset(axis, dist)]) if LineString(r).length > 6]
    lanes = []
    # Sultan Ismail, along the monorail: two lines west of the median, one east
    si_axis = smooth([south_on(Y0 + .5 - i) for i in range(35, 0, -1)] + [(mono(y), y) for y in [Y0 + .5 + i for i in range(int(NY1 - Y0 - .5))]])
    for t in SI_LINES:
        lanes += line(si_axis, t)
    # Bukit Bintang: two lines, a third of the road apart (the road is 9.3 m wide west of x = 14 and 12.5 m east of it)
    bb = LineString(BB_AXIS)
    bb_axis = smooth([bb.interpolate(k).coords[0] for k in range(int(bb.length) + 1)])
    for side in (-1, 1):
        lanes += line(bb_axis, lambda q: side * _interp([(0, 1.55), (30, 2.08)], q[0]))
    # the side streets keep their mapped centre lines, up to where they meet the two main roads
    main = LineString(si_axis).buffer(12.5, cap_style=2).union(bb.buffer(6.8)).union(painted)
    keep = []
    for c in s['centerlines']:
        if c.get('name') in ('Jalan Bukit Bintang', 'Jalan Sultan Ismail'):
            continue
        g = LineString(c['p']).difference(main)
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type == 'LineString' and q.length > 6:
                keep.append({'name': c['name'], 'p': [[round(x, 2), round(y, 2)] for x, y in q.coords]})
    s['centerlines'] = keep + [{'name': 'lane', 'p': l} for l in lanes]

    # traffic on the south arm follows its carriageways; people, signals and lamps off the new road
    def remap(p):
        x, y = p
        if not (Y0 < y < -11):
            return p
        (cx, cy), n = frame(y)
        t = (x - cx) * n[0] + (y - cy) * n[1]
        if abs(t) > 20:
            return p
        nt = SI_WEST + (t + 15.5) / 10.2 * 10 if t < -5.0 else 1 + (t + 4.9) / 6.3 * 6.8
        nt = max(SI_WEST + .8, min(SI_EAST - .8, nt))
        return [round(cx + n[0] * nt, 2), round(cy + n[1] * nt, 2)]
    def remap_n(p):
        # north of the junction: off the median onto its own carriageway (the mapped median is 2.4 m west north of 122)
        x, y = p
        if not (16 < y < NY1):
            return [round(x, 2), round(y, 2)]
        (cx, cy), n = frame(y)
        t = (x - cx) * n[0] + (y - cy) * n[1]
        if abs(t) > 14:
            return [round(x, 2), round(y, 2)]
        nt = max(1.9, min(6.0, t)) if t > (-2.4 if y >= 122 else 0) else min(-1.9, max(-10.2, t))
        return [round(cx + n[0] * nt, 2), round(cy + n[1] * nt, 2)]
    blocked = road.union(medians)
    def off_road(p, clear=1.0):
        q = Point(p)
        if not blocked.contains(q):
            return p
        best = None
        for poly in _polys(blocked):
            if poly.contains(q):
                b = poly.exterior.interpolate(poly.exterior.project(q))
                for h in poly.interiors:
                    hb = h.interpolate(h.project(q))
                    if hb.distance(q) < b.distance(q):
                        b = hb
                best = b
        if best is None:
            return p
        v = (best.x - q.x, best.y - q.y); l = math.hypot(*v) or 1
        return [round(best.x + v[0] / l * clear, 2), round(best.y + v[1] / l * clear, 2)]
    moved = 0
    for r in s['routes']:
        if r['kind'] == 'car':
            dense = []
            for a, b in zip(r['p'], r['p'][1:]):
                L = math.dist(a, b); k = max(1, int(L // 4))
                dense += [[a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k] for i in range(k)]
            dense.append(r['p'][-1])
            r['p'] = [remap(p) if (Y0 < p[1] < -11) else remap_n(p) for p in dense]
        else:
            new = []
            for p in r['p']:
                q = p if old.contains(Point(p)) else off_road(p)
                moved += q != p
                new.append(q)
            r['p'] = new
    for f in s['furniture']:
        q = off_road([f['x'], f['y']], .8)
        if q != [f['x'], f['y']]:
            f['x'], f['y'] = q; moved += 1

    # one way, as Google Maps' arrows show (Dec 2026): Jalan Sultan Ismail runs north on both carriageways, Jalan
    # Bukit Bintang south-west, through the junction and on along its west arm. The mapped routes that turned south
    # down the south arm go on south-west instead, and new routes come up the south arm, one a lane.
    cars = [r for r in s['routes'] if r['kind'] == 'car']
    south = [r for r in cars if r['p'][-1][1] < -100 and r['p'][-1][0] < -150]
    tails = []
    for r in cars:
        if r in south:
            continue
        for i, p in enumerate(r['p']):
            if 20 < p[1] < 90 and abs(p[0] - mono(p[1])) < 18:
                tails.append(r['p'][i:]); break
    si_lane = [offset(si_axis, t) for t in SI_LANES]
    def section(y):
        """lane centres across Jalan Sultan Ismail at y: three west of the median, two east"""
        i = min(range(len(si_axis)), key=lambda i: abs(si_axis[i][1] - y))
        return [[round(v, 2) for v in si_lane[k][i]] for k in range(5)]
    lanes_n = [[] for _ in range(5)]
    y = si_axis[0][1]
    while y <= NY1 - 1:
        sec = section(y) if (y <= -11 or y >= 16) else None
        if sec:
            for k in range(5):
                lanes_n[k].append(sec[k])
        y += 2
    added = []
    for k, ln in enumerate(lanes_n):
        last = ln[-1]
        cand = [(math.dist(q, last), t, i) for t in tails for i, q in enumerate(t) if q[1] > last[1] + 3]
        if cand:
            _, t, i = min(cand)
            ln = ln + t[i:]
        added.append({'kind': 'car', 'name': 'Jalan Sultan Ismail', 'p': ln})
    # the south-west arm of Jalan Bukit Bintang: three lanes across what the road outline gives there
    arm, prev = [], 7.0
    for xx in range(-145, -176, -2):
        h = LineString([(xx, -25), (xx, 40)]).intersection(road)
        segs = [(min(q.coords[0][1], q.coords[-1][1]), max(q.coords[0][1], q.coords[-1][1])) for q in getattr(h, 'geoms', [h]) if q.geom_type == 'LineString' and q.length > 4]
        if not segs:
            continue
        a, b = min(segs, key=lambda iv: abs((iv[0] + iv[1]) / 2 - prev))
        if b - a > 16:                                   # the mouth by the junction: keep to the arm's line
            a, b = prev - 5, prev + 5
        prev = (a + b) / 2
        arm.append((xx, a, b))
    for k, r in enumerate(south):
        i = next((i for i, p in enumerate(r['p']) if math.dist(p, (-125.0, 5.0)) < 14), None)
        if i is None:
            continue
        f = (k % 3 + .5) / 3
        r['p'] = r['p'][:i] + [[xx, round(a + (b - a) * f, 2)] for xx, a, b in arm]
    s['routes'] += added
    return len(lines), len(lanes), moved


# crossings the landmarks paint besides SCENE.zebra and SCENE.scramble (landmarks.js ZEBRA_ADD), and mapped ones it drops
ZEBRA_EXTRA = [[[113.87, -3.21], [120.7, 7.22]], [[78.92, 16.96], [71.59, 16.9]], [[14.65, 16.43], [10.45, 16.25]]]
ZEBRA_GONE = {'119.6,4.84', '80.44,16.97', '20.87,16.68'}


def station_solids():
    """what stands on the pavements by the monorail station (landmarks.js, stationEntrances): both entrances, out to the
    kerb, the Al-Sultan stall and the noodle shop under the Lot 10 side's hall. w across the road, t along it, as in landmarks.js"""
    o, u = (-134.05, -33), (.3516, .9362)
    at = lambda w, t: (o[0] + u[1] * w + u[0] * t, o[1] - u[0] * w + u[1] * t)
    return [Polygon([at(a, c), at(b, c), at(b, d), at(a, d)]) for a, b, c, d in [(-20.4, -10.6, -25.4, -3.4), (7.4, 17.2, -25.4, -5.6), (-26.4, -20.4, -4, 2.4), (12.2, 17.8, -40.8, -30.2)]]


def keep_off_roads(s, plot):
    """People walk on pavements and cross only on the painted crossings: walking routes are slid off the road onto
    the nearest pavement, and where one would still cross a road away from a crossing it is cut there."""
    from shapely.ops import nearest_points
    half = plot['size'] / 2 - .5
    road = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in s['roads'] if len(r[0]) >= 3]
                       + [Polygon(m).buffer(0) for m in s.get('medians', []) if len(m) >= 3])
    zl = [z for z in s['zebra'] if ','.join(str(v) for v in z[0]) not in ZEBRA_GONE] + ZEBRA_EXTRA + s.get('scramble', [])
    ok = unary_union([LineString(z).buffer(1.5) for z in zl if len(z) > 1])
    bad = road.difference(ok)
    houses = unary_union([Polygon(b['ring']).buffer(.2) for b in s['buildings'] if len(b['ring']) >= 3 and not b.get('min')] + station_solids())
    blocked = bad.union(houses)
    walk = box(-half, -half, half, half).difference(blocked)
    kept, moved, cut = [], 0, 0
    side = s.pop('sideCrossings', [])
    def over(pts, a, b):
        """a walk that crosses this side street anywhere near the crossing a-b uses the crossing"""
        L = math.dist(a, b); u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        t = [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] for p in pts]
        near = [abs((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]) < 9 for p in pts]
        at = lambda k: (a[0] + u[0] * k, a[1] + u[1] * k)
        out, i = [], 0
        while i < len(pts):
            j = i
            while j < len(pts) and near[j] and 0 < t[j] < L:
                j += 1
            if j > i and i and j < len(pts) and (t[i - 1] <= 0) != (t[j] <= 0):
                ks = [-.7 + k * (L + 1.4) / 8 for k in range(9)]
                out += [at(k) for k in (ks if t[i - 1] <= 0 else ks[::-1])]
            else:
                out += pts[i:j]
            if j == i:
                out.append(pts[i]); j += 1
            i = j
        return out
    for r in s['routes']:
        if r['kind'] != 'ped':
            kept.append(r); continue
        dense = []
        for a, b in zip(r['p'], r['p'][1:]):
            k = max(1, int(math.dist(a, b) // 1.0))
            dense += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k)]
        dense.append(tuple(r['p'][-1]))
        for a, b in side:
            dense = over(dense, a, b)
        pts = []
        for p in dense:
            q = Point(p)
            if blocked.contains(q):
                e = nearest_points(walk, q)[0]
                v = (e.x - q.x, e.y - q.y); l = math.hypot(*v) or 1
                q2 = Point(e.x + v[0] / l * .6, e.y + v[1] / l * .6)
                q = q2 if walk.contains(q2) else e
                moved += 1
            pts.append((round(q.x, 2), round(q.y, 2)))
        pieces, cur = [], [pts[0]]
        for a, b in zip(pts, pts[1:]):
            if a == b:
                continue
            if LineString([a, b]).intersection(bad).length > .25 or LineString([a, b]).intersection(houses).length > .25:
                pieces.append(cur); cur = [b]; cut += 1
            else:
                cur.append(b)
        pieces.append(cur)
        for pc in pieces:
            if len(pc) > 1 and LineString(pc).length >= 12:
                g = LineString(pc).simplify(.15)
                kept.append({**r, 'p': [[x, y] for x, y in g.coords]})
    n0 = sum(r['kind'] == 'ped' for r in s['routes'])
    s['routes'] = kept
    return n0, sum(r['kind'] == 'ped' for r in kept), cut


# McDonald's: its corner lot faces the junction square on (street photograph from the crossing, May 2024), so the party
# wall with its second lot moves 3 m west along the row, and the corner front becomes one face centred on the junction
MCD_LOTS, MCD_PARTY, MCD_PARTY_TO = ('w1409378396', 'w1409378415'), [-146.41, 27.94], [-149.34, 27.27]


def mcd_lots(s):
    n = 0
    for b in s['buildings']:
        if b['id'] in MCD_LOTS:
            b['ring'] = [list(MCD_PARTY_TO) if math.dist(p, MCD_PARTY) < .05 else p for p in b['ring']]
            b['obb'] = obb_of(b['ring']); n += 1
    return n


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
# between the entrance and Lot 10 is where its side door opens, so it goes on the paving off the entrance's west end.
# 52 to 54 were under the monorail station's west entrance: set out behind the Al-Sultan stall
CAFE_AT = {44: (-100.0, -5.0), 52: (-158.72, -31.85), 53: (-162.47, -33.01), 54: (-160.22, -36.42)}


def stay_on_map(s, plot):
    """Cut every route at the plot's edge, so nobody walks or drives beyond it; the direction of each is kept."""
    half = plot['size'] / 2 if 'size' in plot else 175
    out = []
    for r in s['routes']:
        g = LineString(r['p']).intersection(box(-half + .3, -half + .3, half - .3, half - .3))
        parts = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length >= (12 if r['kind'] == 'ped' else 20)]
        for q in parts:
            out.append({**r, 'p': [[round(x, 2), round(y, 2)] for x, y in q.coords]})
    s['routes'] = out


def settle_cafes(s, clear=2.2):
    """prep.py sets café tables (illustrative) outside bars and restaurants without looking at canopies and station
    entrances: move any table standing inside a building (or within a step of its wall) to the nearest open pavement, off the roads."""
    import math
    walls = unary_union([Polygon(b['ring']).buffer(0) for b in s['buildings'] if len(b.get('ring', [])) >= 3] + station_solids()).buffer(clear)
    roads = unary_union([Polygon(r[0]).buffer(0) for r in s.get('roads', []) if r and len(r[0]) >= 3]).buffer(1.0)
    blocked = walls.union(roads)
    inside = unary_union([Polygon(b['ring']).buffer(0) for b in s['buildings'] if len(b.get('ring', [])) >= 3] + station_solids()).buffer(.8)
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
    for b in s['buildings']:
        if b['id'] == F88_ID and all(p in b['ring'] for p in F88_NOTCH):
            b['ring'] = [p for p in b['ring'] if p not in F88_NOTCH]
            b['obb'] = obb_of(b['ring'])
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
    nscr, nlanes, nmoved = sultan_ismail(s, plot)
    nped0, nped, ncut = keep_off_roads(s, plot)
    mcd_lots(s)
    stay_on_map(s, plot)
    cafes = settle_cafes(s)
    json.dump(s, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'fix_scene: {canopies} roofs made canopies, {dropped} outlines dropped; '
          f'{len(shops)} street-level shops, {signed} signed on their own wall ({split} walls split), '
          f'{len(unplaced)} not near a street wall; crossings: {nways} drawn from mapped ways, {nnodes} from nodes; {cafes} café tables moved off buildings; '
          f'junction: {nscr} crossings, {nlanes} lane lines, {nmoved} points moved off the road; '
          f'walking routes {nped0} -> {nped} ({ncut} road crossings away from a zebra cut)')
    if unplaced:
        print('  not placed:', ', '.join(sorted(unplaced)))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'work/scene.json')
