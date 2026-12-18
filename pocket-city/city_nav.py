"""Add the city switch to built Pocket City pages; run after every build.py:

    python3 pocket-city/city_nav.py public/pocket-city/shibuya-center-gai.html public/pocket-city/bukit-bintang.html

The kit's header has one place tab (#placeTab). This replaces it with one tab per city, each linking to its route on
the site; the page's own city stays marked as current. The pages are shown in an iframe, so the links open in the
top window. It also adds WASD keys to move around (Q and E turn). Running it again on a page that already has the switch rebuilds the switch.
"""
import re
import sys

CITIES = [
    # (name shown, site route, built file name)
    ('Tokyo', '/pocket-city/shibuya', 'shibuya-center-gai.html'),
    ('Kuala Lumpur', '/pocket-city/bukit-bintang', 'bukit-bintang.html'),
]
# WASD moves the camera across the map like a no-clip first-person game (Shift held for faster), Q and E turn it; it drives the page's own camera goal, so
# views, drag and zoom keep working. Added before </body>; running again replaces it.
KEYS_JS = r"""<script id="wasd-keys">
(() => {
  const held = new Set(), MOVE = { w: [0, 1], s: [0, -1], a: [1, 0], d: [-1, 0] };
  const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable;
  addEventListener('keydown', e => {
    held.shift = e.shiftKey;
    const k = e.key.toLowerCase();
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !(k in MOVE || k === 'q' || k === 'e')) return;
    e.preventDefault(); held.add(k);
  });
  addEventListener('keyup', e => { held.shift = e.shiftKey; held.delete(e.key.toLowerCase()); });
  addEventListener('blur', () => held.clear());
  let last = performance.now();
  (function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (held.size) {
      freeView();
      let fx = 0, fy = 0;
      for (const k of held) if (MOVE[k]) { fx += MOVE[k][0]; fy += MOVE[k][1]; }
      if (fx || fy) {
        // the camera looks from the side its yaw names, so screen-forward on the ground is the opposite direction
        const a = goal.yaw * Math.PI / 180, speed = 60 / Math.max(.6, goal.zoom) * (held.shift ? 3 : 1) * dt, L = Math.hypot(fx, fy);
        const fwd = [-Math.cos(a), -Math.sin(a)], right = [Math.sin(a), -Math.cos(a)];
        goal.x = Math.max(-175, Math.min(175, goal.x + (fwd[0] * fy + right[0] * fx) / L * speed));
        goal.y = Math.max(-175, Math.min(175, goal.y + (fwd[1] * fy + right[1] * fx) / L * speed));
      }
      if (held.has('q')) goal.yaw += 70 * dt;
      if (held.has('e')) goal.yaw -= 70 * dt;
      redraw();
    }
    requestAnimationFrame(tick);
  })(last);
})();
</script>"""
# the kit lets the reader zoom in to 1000%; these pages go to 1200%
ZOOM_IN = ('const maxZoom=iso.zoom*10,', 'const maxZoom=iso.zoom*12,')
KEYS = re.compile(r'<script id="wasd-keys">.*?</script>\n?', re.S)
NAV = re.compile(r'<nav class="city-nav" aria-label="Place">.*?</nav>', re.S)


def nav_for(filename):
    links = []
    for name, route, file in CITIES:
        if file == filename:
            # the kit fills #placeTab with CITY.name, which is this same name
            links.append(f'<a aria-current="page" id="placeTab" href="{route}" target="_top">{name}</a>')
        else:
            links.append(f'<a href="{route}" target="_top">{name}</a>')
    return '<nav class="city-nav" aria-label="Place">' + ''.join(links) + '</nav>'


def main(paths):
    for path in paths:
        html = open(path, encoding='utf-8').read()
        name = path.replace('\\', '/').rsplit('/', 1)[-1]
        if name not in {c[2] for c in CITIES}:
            sys.exit(f'city_nav: {name} is not in CITIES')
        html = KEYS.sub('', html).replace('</body>', KEYS_JS + '\n</body>', 1)
        html = html.replace(*ZOOM_IN)
        new, n = NAV.subn(lambda _: nav_for(name), html, count=1)
        if n != 1:
            sys.exit(f'city_nav: no city-nav header in {path}')
        open(path, 'w', encoding='utf-8').write(new)
        print(f'city_nav: {path} switches between {", ".join(c[0] for c in CITIES)}')


if __name__ == '__main__':
    main(sys.argv[1:])
