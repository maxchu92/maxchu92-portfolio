"""Stop a building's outline and its own parts filling the same space; run on a scene after prep.py:

    pocket-city/.venv/bin/python -I pocket-city/fix_parts.py pocket-city/work/scene.json [--dry]

OpenStreetMap often maps a tall building twice: the outline (building=*, with the whole building's height) and its
parts (building:part=*, each with its own floors, e.g. a tower starting above a podium). prep.py keeps both, so the
outline stands as one prism at full height over its whole footprint and the tower part stands again inside it; the
painter cannot order two solids that share floor area, and their walls and roofs cut through each other.
(Shibuya Mark City East: a 100 m outline over 3130 m2, with its tower part from 17 m inside it.)

Here an outline that holds raised parts (each at least 80% inside it, starting 2.4 m or more up) stops where its
lowest part starts: it becomes the podium. If the outline was taller than every part, the tallest part takes the
outline's height (a part that gives only its floor count would otherwise come out short). Running it again changes
nothing.
"""
import json
import sys

from shapely.geometry import Polygon

INSIDE, RAISED = .8, 2.4


def poly(b):
    p = Polygon(b['ring'])
    return p if p.is_valid else p.buffer(0)


def top(b, level):
    return b.get('h') or (b['lv'] * level if b.get('lv') else None)


def fix(scene, dry=False):
    level = scene['meta'].get('level') or 3.2
    bs = [b for b in scene['buildings'] if b.get('kind', 'building') in ('building', 'part') and len(b.get('ring', [])) >= 3]
    P = {b['id']: poly(b) for b in bs}
    changed = []
    for o in bs:
        if o.get('kind') == 'part' or (o.get('min') or 0) >= RAISED or not o.get('h'):
            continue
        po = P[o['id']]
        parts = [p for p in bs if p is not o and (p.get('min') or 0) >= RAISED and P[p['id']].area > 1
                 and po.intersection(P[p['id']]).area >= INSIDE * P[p['id']].area]
        if not parts:
            continue
        base = min(p['min'] for p in parts)
        if base >= o['h']:
            continue
        tall = max(parts, key=lambda p: top(p, level) or 0)
        note = f"{o['id']} {o.get('n') or ''}: outline {o['h']} m -> {base} m"
        if (top(tall, level) or 0) < o['h']:
            note += f"; part {tall['id']} top {top(tall, level)} -> {o['h']} m"
            if not dry:
                tall['h'] = o['h']
        if not dry:
            o['h'] = base
            o.pop('lv', None)
        changed.append(note)
    return changed


if __name__ == '__main__':
    path, dry = sys.argv[1], '--dry' in sys.argv
    scene = json.load(open(path, encoding='utf-8'))
    notes = fix(scene, dry)
    for n in notes:
        print('fix_parts:', n)
    if not notes:
        print('fix_parts: nothing to change')
    elif not dry:
        json.dump(scene, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
