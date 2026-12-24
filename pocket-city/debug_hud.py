"""Add a debug mode to built Pocket City pages; run after every build.py:

    python3 pocket-city/debug_hud.py public/pocket-city/shibuya-center-gai.html public/pocket-city/bukit-bintang.html

A bug button in the map's toolbar (or the ` key, or ?debug in the address) turns it on and off; the choice is kept in
localStorage. While on, a line at the bottom of the map shows where the camera faces (compass bearing and point),
the map position it is centred on (x east, y north, in metres from the plot's centre, as scene.json and the camera
settings in city.json use them), its height, pitch and zoom. Running it again replaces what it added.
"""
import re
import sys

PATCH = r"""<style id="debug-hud">
.dbg-hud{position:absolute;right:12px;bottom:34px;z-index:4;display:flex;gap:10px;padding:5px 9px;border:1px solid #c1c7b8;border-radius:7px;background:#fffcf2e8;color:#2f3d33;font:600 10px/1.3 var(--mono);letter-spacing:.04em;white-space:nowrap;pointer-events:auto;user-select:text;box-shadow:0 2px 6px #4d54361a}
.dbg-hud b{color:#8a5a2b;font-weight:600;margin-right:3px}
.dbg-hud[hidden]{display:none}
.tool.dbg[aria-pressed=true]{background:#e9efe1;color:#294e3e}
.tool.dbg svg{width:17px;height:17px}
@media(max-width:760px){.dbg-hud{left:8px;right:62px;bottom:8px;flex-wrap:wrap;gap:2px 8px;font-size:9px;padding:4px 7px}}
</style>
<script id="debug-hud-js">
(() => {
  const KEY = 'pocket-debug', stage = document.getElementById('stage'), tools = document.querySelector('.tools');
  if (!stage || !tools || document.getElementById('dbgHud')) return;
  const hud = document.createElement('div'); hud.className = 'dbg-hud'; hud.id = 'dbgHud'; hud.hidden = true; hud.setAttribute('aria-live', 'off');
  stage.appendChild(hud);
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tool dbg'; btn.title = 'Debug mode (`)'; btn.setAttribute('aria-label', 'Debug mode');
  btn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6.5a4 4 0 0 1 8 0M7 9h10v5a5 5 0 0 1-10 0Zm5 0v10M7 12H3m18 0h-4M7.5 16.5 4.5 19m12-2.5 3 2.5M7.5 9.5 5 7m11.5 2.5L19 7"/></svg>';
  tools.appendChild(btn);
  let on = /[?&]debug\b/.test(location.search) || localStorage.getItem(KEY) === '1';
  const set = v => { on = v; hud.hidden = !v; btn.setAttribute('aria-pressed', v); try { v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) {} };
  btn.onclick = () => set(!on);
  addEventListener('keydown', e => { if (e.key === '`' && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) set(!on); });
  set(on);
  const PTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], f = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
  let last = '';
  const loop = () => {
    requestAnimationFrame(loop);
    if (!on || typeof camera === 'undefined') return;
    const a = camera.yaw * Math.PI / 180;                 // the camera looks along (-cos a, -sin a) on the map
    const brg = ((Math.atan2(-Math.cos(a), -Math.sin(a)) * 180 / Math.PI) + 360) % 360;
    const html = '<span><b>DIR</b>' + Math.round(brg) + '° ' + PTS[Math.round(brg / 45) % 8] + '</span><span><b>X</b>' + f(camera.x) +
      '</span><span><b>Y</b>' + f(camera.y) + '</span><span><b>Z</b>' + f(camera.z) + '</span><span><b>PITCH</b>' + Math.round(camera.pitch) +
      '°</span><span><b>YAW</b>' + Math.round(((camera.yaw % 360) + 360) % 360) + '°</span><span><b>ZOOM</b>' + f(camera.zoom, 2) + '</span>';
    if (html !== last) { hud.innerHTML = html; last = html; }
  };
  loop();
})();
</script>
"""

for path in sys.argv[1:]:
    html = open(path, encoding='utf-8').read()
    html = re.sub(r'<style id="debug-hud">.*?</style>\s*<script id="debug-hud-js">.*?</script>\s*', '', html, flags=re.S)
    i = html.rindex('</body>')
    html = html[:i] + PATCH + html[i:]
    open(path, 'w', encoding='utf-8').write(html)
    print('debug_hud:', path)
