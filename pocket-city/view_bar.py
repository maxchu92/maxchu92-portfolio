"""Make the place chooser under the map (#views) easy to scroll; run after every build.py:

    python3 pocket-city/view_bar.py public/pocket-city/shibuya-center-gai.html public/pocket-city/bukit-bintang.html

The kit's bar already scrolls sideways by touch, with its ends faded. This adds arrow buttons at either end (shown
only while there is more to see that way), turns the mouse wheel into sideways scrolling over the bar, lets a mouse drag
it, and keeps the chosen place clear of the arrows. Running it again replaces what it added.
"""
import re
import sys

PATCH = r"""<style id="view-bar">
.views-wrap{position:relative;display:flex;max-width:100%;min-width:0}
.views-wrap>.views{max-width:100%;scroll-behavior:smooth;overscroll-behavior-x:contain;touch-action:pan-x;cursor:grab}
.views-wrap>.views.dragging{cursor:grabbing;scroll-behavior:auto;user-select:none}
.views-wrap>.views.dragging .vbtn{pointer-events:none}
.vb-arrow{position:absolute;top:50%;z-index:2;width:30px;height:30px;margin-top:-15px;display:none;align-items:center;justify-content:center;border:1px solid #c1c7b8;border-radius:50%;background:#fffcf2;color:#3d4d40;box-shadow:0 2px 6px #4d543626;cursor:pointer}
.vb-arrow:hover{background:#ececdf}.vb-arrow svg{width:15px;height:15px}
.vb-arrow.l{left:-6px}.vb-arrow.r{right:-6px}
.views-wrap.more-l .vb-arrow.l,.views-wrap.more-r .vb-arrow.r{display:flex}
@media(max-width:760px){.views-wrap{max-width:calc(100% - 20px)}.views-wrap>.views{max-width:100%}.vb-arrow{width:28px;height:28px;margin-top:-14px}.vb-arrow.l{left:-4px}.vb-arrow.r{right:-4px}}
@media(hover:none){.views-wrap>.views{cursor:auto}}
</style>
<script id="view-bar-js">
(() => {
  const bar = document.getElementById('views'); if (!bar || bar.parentNode.classList.contains('views-wrap')) return;
  const wrap = document.createElement('div'); wrap.className = 'views-wrap';
  bar.parentNode.insertBefore(wrap, bar); wrap.appendChild(bar);
  const icon = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const arrow = (side, label, d) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'vb-arrow ' + side; b.setAttribute('aria-label', label); b.innerHTML = icon(d);
    b.onclick = () => bar.scrollBy({ left: (side === 'l' ? -1 : 1) * bar.clientWidth * .7 }); wrap.appendChild(b); };
  arrow('l', 'Earlier places', 'm15 18-6-6 6-6'); arrow('r', 'More places', 'm9 18 6-6-6-6');
  const edges = () => { const m = bar.scrollWidth - bar.clientWidth; wrap.classList.toggle('more-l', bar.scrollLeft > 2); wrap.classList.toggle('more-r', m > 2 && bar.scrollLeft < m - 2); };
  bar.addEventListener('scroll', edges, { passive: true }); addEventListener('resize', edges);
  if (window.ResizeObserver) new ResizeObserver(edges).observe(bar);
  // a mouse wheel scrolls the bar sideways (a trackpad's own sideways swipe is left alone)
  bar.addEventListener('wheel', e => {
    if (bar.scrollWidth <= bar.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault(); bar.scrollBy({ left: e.deltaY * (e.deltaMode === 1 ? 16 : 1), behavior: 'auto' });
  }, { passive: false });
  // drag with a mouse; a drag is not a click on the place under the pointer
  let drag = null;
  bar.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: bar.scrollLeft, moved: false }; });
  addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; bar.classList.add('dragging'); }
    if (drag.moved) bar.scrollLeft = drag.left - dx;
  });
  addEventListener('pointerup', () => { if (drag && drag.moved) setTimeout(() => bar.classList.remove('dragging')); drag = null; });
  // keep the chosen place clear of the arrows
  const reveal = () => { const on = bar.querySelector('.vbtn[aria-pressed="true"]'); if (!on || bar.scrollWidth <= bar.clientWidth) return;
    const l = on.offsetLeft - 40, r = on.offsetLeft + on.offsetWidth + 40;
    if (l < bar.scrollLeft) bar.scrollTo({ left: l }); else if (r > bar.scrollLeft + bar.clientWidth) bar.scrollTo({ left: r - bar.clientWidth }); };
  new MutationObserver(() => requestAnimationFrame(reveal)).observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
  requestAnimationFrame(() => { reveal(); edges(); });
})();
</script>
"""

for path in sys.argv[1:]:
    html = open(path, encoding='utf-8').read()
    html = re.sub(r'<style id="view-bar">.*?</style>\s*<script id="view-bar-js">.*?</script>\s*', '', html, flags=re.S)
    i = html.rindex('</body>')
    html = html[:i] + PATCH + html[i:]
    open(path, 'w', encoding='utf-8').write(html)
    print('view_bar:', path)
