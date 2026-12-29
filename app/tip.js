// Resting on a button, by pointer or arrow keys, fills a circle and then shows its description.
(function () {
  var SHOW_RING = 500, SHOW_BOX = 3000, GAP = 8;
  function make(id, html) {
    var d = document.createElement('div');
    d.id = id;
    d.innerHTML = html || '';
    document.body.appendChild(d);
    return d;
  }
  var probe = make('tipProbe'), box = make('tipBox'),
    ring = make('tipRing', '<svg viewBox="0 0 20 20"><circle class="track" cx="10" cy="10" r="7"/><circle class="fill" cx="10" cy="10" r="7"/></svg>');
  var at = null, clicked = null, first = null, second = null;
  function hide() {
    clearTimeout(first);
    clearTimeout(second);
    ring.className = box.className = '';
    at = null;
  }
  // The page is zoomed, and engines differ in the units they measure in, so the probe gives the scale.
  function place(node, ringOnly) {
    var p = probe.getBoundingClientRect(), k = p.left / 100 || 1, r = at.getBoundingClientRect();
    var W = p.right / k, H = p.bottom / k, l = r.left / k, t = r.top / k, R = r.right / k, B = r.bottom / k;
    var w = node.offsetWidth, h = node.offsetHeight, x, y = Math.max(GAP, Math.min(t, H - h - GAP));
    if (ringOnly) { x = R - w / 2; y = t - h / 2; }
    else if (R + GAP + w <= W) x = R + GAP;
    else if (l - GAP - w >= 0) x = l - GAP - w;
    else { x = Math.max(GAP, Math.min(l, W - w - GAP)); y = B + GAP + h <= H ? B + GAP : t - GAP - h; }
    node.style.left = x + 'px';
    node.style.top = y + 'px';
  }
  function text(el) {
    var from = el.getAttribute('data-tip-from');
    return from ? document.getElementById(from).textContent : el.getAttribute('data-tip');
  }
  function start(e) {
    var el = e.target.closest && e.target.closest('[data-tip], [data-tip-from]');
    if (!el || el === at || el === clicked) return;
    hide();
    clicked = null;
    at = el;
    first = setTimeout(function () {
      if (!at.getClientRects().length) return hide();
      ring.className = 'on';
      place(ring, true);
    }, SHOW_RING);
    second = setTimeout(function () {
      ring.className = '';
      if (!at.getClientRects().length || !text(at)) return hide();
      box.textContent = text(at);
      box.className = 'on';
      place(box);
    }, SHOW_BOX);
  }
  document.addEventListener('mouseover', start);
  document.addEventListener('focusin', start);
  document.addEventListener('mouseout', function (e) {
    var el = at || clicked;
    if (el && el.contains(e.target) && !el.contains(e.relatedTarget)) { hide(); clicked = null; }
  });
  document.addEventListener('focusout', function (e) {
    if (e.target === at) hide();
    if (e.target === clicked) clicked = null;
  });
  // Back, while the circle fills or the description shows, only dismisses it. Captured, so that
  // the page's own Back does not also run.
  document.addEventListener('keydown', function (e) {
    if ((e.keyCode !== 461 && e.keyCode !== 27) || !(ring.className || box.className)) return;
    var el = at;
    hide();
    clicked = el;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  // A pressed button shows nothing until the pointer or focus has left it.
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('button');
    if (el) { hide(); clicked = el; }
  }, true);
  document.addEventListener('scroll', hide, true);
}());
