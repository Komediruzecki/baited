/* IRCHIINNUSS credit badge (irch-badge.svg, pasted inline). Once when it comes into view, and again
   when it is pointed at or focused, the letters of IRCHIINNUSS run through the header's code,
   ' .:-=+*#%@' sparse to dense, a letter after another, and land again, cut out of the plate as the
   letters are. Twenty frames a second, under a second in all. Nothing to load; still under reduced
   motion, and without this file. Badges added later: window.irchBadge(svg). Written by
   build-badge.mjs: edit that, not this. */
(function () {
  var FRAME = 50, RUN = 7;
  var still = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  var hash = function (n) { n = Math.sin(n * 12.9898) * 43758.5453; return n - Math.floor(n); };
  var round = function (v) { return Math.round(v * 1000) / 1000; };
  // a glyph's x moved by dx (the badge's paths use absolute M, H and V only)
  var shift = function (d, dx) { return d.replace(/([MH])(-?[\d.]+)/g, function (m, c, x) { return c + round(+x + dx); }); };
  var left = function (d) { return Math.min.apply(null, (d.match(/[MH]-?[\d.]+/g) || []).map(function (s) { return +s.slice(1); })); };

  function badge(svg) {
    if (!svg || svg.irchBadge) return;
    var word = svg.querySelector('[data-irch-word]');
    if (!word) return;
    var spec = word.getAttribute('data-irch-word').trim().split(/\s+/).map(Number);
    var ramp = (word.getAttribute('data-irch-ramp') || '').split('|');
    var rest = word.getAttribute('d'), parts = rest.match(/M[^M]*/g) || [];
    var lead = parts.slice(0, spec[0]).join(''), k = spec[0], slots = [];
    for (var i = 1; i < spec.length; i++) { slots.push(parts.slice(k, k + spec[i]).join('')); k += spec[i]; }
    var tail = parts.slice(k).join(''), x = slots.map(left);
    var raf = 0;

    function play() {
      if (raf || (still && still.matches) || !ramp[0]) return;
      var seed = Math.random() * 1e3, t0 = -1, last = -1, shown = rest;
      var at = slots.map(function (_, i) { return i + Math.floor(hash(seed + i) * 2); });
      var end = at[at.length - 1] + RUN;
      raf = requestAnimationFrame(function frame(now) {
        if (t0 < 0) t0 = now;
        var f = Math.floor((now - t0) / FRAME);
        if (f !== last) {
          last = f;
          var d = lead;
          slots.forEach(function (s, i) {
            var n = f - at[i];
            if (n >= 0 && n < RUN) {
              var b = (n + 1) / RUN * (.55 + .45 * hash(seed + i * 13 + f * 7));
              s = shift(ramp[Math.min(ramp.length - 1, Math.floor(b * ramp.length))], x[i]);
            }
            d += s;
          });
          d = f < end ? d + tail : rest;
          if (d !== shown) word.setAttribute('d', (shown = d));
        }
        raf = f < end ? requestAnimationFrame(frame) : 0;
      });
    }

    svg.irchBadge = play;
    var host = svg.closest ? svg.closest('a, button') || svg : svg;
    host.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') play(); });
    host.addEventListener('focus', function () { try { if (host.matches(':focus-visible')) play(); } catch (e) { play(); } });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { io.disconnect(); play(); }
      }, { threshold: .75 });
      io.observe(svg);
    }
  }

  window.irchBadge = badge;
  [].forEach.call(document.querySelectorAll('svg[data-irch-badge]'), badge);
})();
