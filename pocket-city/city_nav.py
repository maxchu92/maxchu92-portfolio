"""Add the city switch to built Pocket City pages; run after every build.py:

    python3 pocket-city/city_nav.py public/pocket-city/shibuya-center-gai.html public/pocket-city/bukit-bintang.html

The kit's header has one place tab (#placeTab). This replaces it with one tab per city, each linking to its route on
the site; the page's own city stays marked as current. The pages are shown in an iframe, so the links open in the
top window. It also adds WASD keys to move around (Q and E turn), and with a mouse a left drag moves across the map
while a right drag turns the camera; on a touchpad two fingers turn it and a pinch zooms, and a mouse wheel still
zooms (touch keeps the kit's drag to turn and pinch to zoom). Running it again on a page that already has the switch rebuilds the switch.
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
  addEventListener('keyup', e => { held.shift = e.shiftKey; const k = e.key.toLowerCase(); requestAnimationFrame(() => held.delete(k)); });   // a quick tap still counts for one frame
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
# Mouse: a left drag moves across the map (the ground under the cursor follows it), a right drag turns and tilts the
# camera as the kit's own drag does; touch and pen go to the kit's handlers. The page's scale bar is 20 m wide on screen.
MOUSE_JS = r"""<script id="mouse-nav">
(() => {
  const kit = { down: canvas.onpointerdown, move: canvas.onpointermove, up: canvas.onpointerup };
  let drag = null;
  // The page is shown in an iframe, which only hears the keys (WASD) while it has the focus: take it on opening, and
  // whenever the map is clicked or scrolled (the drag below cancels the press, and with it the browser's own focusing).
  const takeKeys = () => { if (document.activeElement === canvas && document.hasFocus()) return; window.focus(); canvas.style.outline = 'none'; canvas.focus({ preventScroll: true }); };
  canvas.addEventListener('blur', () => { canvas.style.outline = ''; });   // reached with Tab it still shows its focus frame
  takeKeys(); addEventListener('load', takeKeys);
  canvas.addEventListener('pointerdown', takeKeys); addEventListener('wheel', e => { if (e.target === canvas) takeKeys(); }, { passive: true, capture: true });
  const ppm = () => (parseFloat($('scaleLine').style.width) || 60) / 20;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.onpointerdown = e => {
    if (e.pointerType !== 'mouse') return kit.down(e);
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    drag = { id: e.pointerId, pan: e.button === 0, x: e.clientX, y: e.clientY, gx: goal.x, gy: goal.y, yaw: goal.yaw, pitch: goal.pitch };
  };
  canvas.onpointermove = e => {
    if (e.pointerType !== 'mouse') return kit.move(e);
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) < 2) return;
    freeView();
    if (drag.pan) {
      // screen right and screen up on the ground, as the WASD keys move
      const a = goal.yaw * Math.PI / 180, k = ppm(), sp = Math.sin(Math.max(12, goal.pitch) * Math.PI / 180);
      const R = [-Math.sin(a), Math.cos(a)], F = [-Math.cos(a), -Math.sin(a)];
      const r = -dx / k, f = dy / (k * sp);
      goal.x = Math.max(-175, Math.min(175, drag.gx + R[0] * r + F[0] * f));
      goal.y = Math.max(-175, Math.min(175, drag.gy + R[1] * r + F[1] * f));
    } else {
      goal.yaw = drag.yaw - dx * .36;
      goal.pitch = Math.max(12, Math.min(74, drag.pitch + dy * .22));
    }
    redraw();
  };
  canvas.onlostpointercapture = canvas.onpointerup = canvas.onpointercancel = e => {
    if (e.pointerType === 'mouse') { if (drag && e.pointerId === drag.id) drag = null; return; }
    kit.up(e);
  };
  // Touchpad: two fingers send wheel events. They turn and tilt the camera like the right drag; a pinch (sent with
  // ctrlKey) zooms. A mouse wheel zooms by itself. Chrome on a Mac gives both the same wheelDelta (-3 x delta), so a wheel
  // is known by its steps: along one axis only, and either big from the first event (40 px a line) or a fraction of a
  // pixel (accelerated); a touchpad starts with small whole pixels. Decided once per gesture; a fraction settles it.
  let padUntil = 0, pad = false;
  const fraction = e => {
    const d = (e.deltaY || e.deltaX) * (devicePixelRatio || 1);         // page zoom divides whole pixels: undo it
    return !(e.deltaX && e.deltaY) && Math.abs(d - Math.round(d)) > 1e-4;
  };
  const isPad = e => {
    if (e.deltaMode !== 0) return false;
    if (e.deltaX && e.deltaY) return true;
    const d = e.deltaY || e.deltaX, w = e.wheelDeltaY || e.wheelDeltaX;
    return Math.abs(d) < 30 && !fraction(e) && (!w || Math.abs(w + 3 * d) <= 3);
  };
  addEventListener('wheel', e => {
    if (e.target !== canvas) return;
    if (e.ctrlKey) {
      if (Math.abs(e.deltaY) >= 50) return;            // ctrl + a mouse wheel
      e.preventDefault(); e.stopPropagation();
      zoomBy(Math.exp(-e.deltaY * .01));
      return;
    }
    if (e.timeStamp > padUntil) pad = isPad(e);
    else if (pad && fraction(e)) pad = false;
    padUntil = e.timeStamp + 200;
    if (!pad) {
      // the kit's own zoom, but a slow notch (4 px on a Mac) still counts
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      e.preventDefault(); e.stopPropagation();
      if (d) zoomBy(Math.exp(-Math.sign(d) * Math.max(16, Math.min(120, Math.abs(d))) * .0018));
      return;
    }
    e.preventDefault(); e.stopPropagation();
    freeView();
    goal.yaw += e.deltaX * .3;
    goal.pitch = Math.max(12, Math.min(74, goal.pitch - e.deltaY * .18));
    redraw();
  }, { passive: false, capture: true });
  // Safari on a Mac reports a pinch as gesture events instead (on touch screens the kit already handles it)
  let scale = 1;
  if (!navigator.maxTouchPoints) {
    canvas.addEventListener('gesturestart', () => { scale = 1; });
    canvas.addEventListener('gesturechange', e => { zoomBy(e.scale / scale); scale = e.scale; });
  }
  if (!phone) $('hint').textContent = 'Drag to move · Right-drag or two fingers to turn · Scroll wheel or pinch to zoom';
})();
</script>"""
MOUSE = re.compile(r'<script id="mouse-nav">.*?</script>\n?', re.S)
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
        html = MOUSE.sub('', html).replace('</body>', MOUSE_JS + '\n</body>', 1)
        html = html.replace(*ZOOM_IN)
        new, n = NAV.subn(lambda _: nav_for(name), html, count=1)
        if n != 1:
            sys.exit(f'city_nav: no city-nav header in {path}')
        open(path, 'w', encoding='utf-8').write(new)
        print(f'city_nav: {path} switches between {", ".join(c[0] for c in CITIES)}')


if __name__ == '__main__':
    main(sys.argv[1:])
