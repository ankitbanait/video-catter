/* Video Visor Styles: a small seekable animation timeline (no GSAP).
   Every value is worked out from the time alone, so any frame can be drawn in any order and the same
   time always gives the same picture. API (a subset of what the collage kit used):
     const tl = VVMotion.timeline();
     tl.fromTo(target, from, to, at)   to may hold duration, ease, immediateRender, transformOrigin
     tl.to(target, to, at)             starts from the value in effect just before `at`
     tl.set(target, vars, at)
     tl.text(selector, from, to, at, duration, ease)  a counting number
     tl.seek(t)
   Targets: a CSS selector, an element or a list of elements.
   Properties: opacity, x, y, xPercent, yPercent, rotation, scale, scaleX, scaleY (drawn as one transform),
   strokeDashoffset, strokeDasharray. Semantics: for each property the latest tween that has started wins
   (by start time, then by order added); before any has started, the first tween marked immediateRender
   gives its start value; otherwise the element's own style stays. */
(function () {
  'use strict';
  const TRANSFORM = ['x', 'y', 'xPercent', 'yPercent', 'rotation', 'scale', 'scaleX', 'scaleY'];
  const DEFAULTS = { opacity: null, x: 0, y: 0, xPercent: 0, yPercent: 0, rotation: 0, scale: 1, scaleX: 1, scaleY: 1, strokeDashoffset: null, strokeDasharray: null };
  const META = new Set(['duration', 'ease', 'immediateRender', 'transformOrigin', 'end']);

  // Eases with the names the kit used.
  const pow = n => ({ in: p => Math.pow(p, n), out: p => 1 - Math.pow(1 - p, n), inOut: p => p < 0.5 ? Math.pow(2 * p, n) / 2 : 1 - Math.pow(2 * (1 - p), n) / 2 });
  const back = s => ({ in: p => p * p * ((s + 1) * p - s), out: p => { const q = p - 1; return q * q * ((s + 1) * q + s) + 1; }, inOut: p => { const k = s * 1.525; return p < 0.5 ? (Math.pow(2 * p, 2) * ((k + 1) * 2 * p - k)) / 2 : (Math.pow(2 * p - 2, 2) * ((k + 1) * (p * 2 - 2) + k) + 2) / 2; } });
  const FAMILIES = {
    power1: () => pow(2), power2: () => pow(3), power3: () => pow(4), power4: () => pow(5),
    expo: () => ({ in: p => p === 0 ? 0 : Math.pow(2, 10 * (p - 1)), out: p => p === 1 ? 1 : 1 - Math.pow(2, -10 * p), inOut: p => p === 0 || p === 1 ? p : p < 0.5 ? Math.pow(2, 20 * p - 10) / 2 : (2 - Math.pow(2, -20 * p + 10)) / 2 }),
    sine: () => ({ in: p => 1 - Math.cos(p * Math.PI / 2), out: p => Math.sin(p * Math.PI / 2), inOut: p => -(Math.cos(Math.PI * p) - 1) / 2 }),
    back: s => back(s == null ? 1.70158 : s)
  };
  function ease(spec) {
    if (typeof spec === 'function') return spec;
    if (!spec || spec === 'none' || spec === 'linear') return p => p;
    const m = /^(\w+)(?:\.(in|out|inOut))?(?:\(([\d.]+)\))?$/.exec(String(spec));
    if (!m || !FAMILIES[m[1]]) return p => p;
    return FAMILIES[m[1]](m[3] != null ? +m[3] : undefined)[m[2] || 'out'];
  }
  // Stop motion: hold each pose for 1/12 s.
  function stepped(base, d) { const e = ease(base), n = Math.max(1, Math.round(d * 12)); return p => e(p >= 1 ? 1 : Math.floor(p * n) / n); }

  function targets(t) {
    if (!t) return [];
    if (typeof t === 'string') return Array.from(document.querySelectorAll(t));
    if (t instanceof Element) return [t];
    return Array.from(t).filter(x => x instanceof Element);
  }

  function timeline() {
    const tweens = [], texts = [], per = new Map(); let order = 0, dirty = true;
    function add(el, prop, from, to, at, d, e, imm, origin) {
      if (!per.has(el)) per.set(el, { props: new Map(), origin: null, base: { transform: el.style.transform, opacity: el.style.opacity } });
      const rec = per.get(el); if (origin) rec.origin = origin;
      if (!rec.props.has(prop)) rec.props.set(prop, []);
      rec.props.get(prop).push({ prop, from, to, at, d, e, imm, n: order++ });
      dirty = true;
    }
    function props(vars) { return Object.keys(vars).filter(k => !META.has(k) && k in DEFAULTS); }
    const api = {
      fromTo(target, from, to, at) {
        const d = to.duration == null ? 0.5 : to.duration, e = ease(to.ease), imm = !!to.immediateRender;
        for (const el of targets(target)) {
          const keys = new Set([...props(from), ...props(to)]);
          for (const k of keys) add(el, k, k in from ? from[k] : null, k in to ? to[k] : DEFAULTS[k], at || 0, d, e, imm, to.transformOrigin || from.transformOrigin);
        }
        return api;
      },
      to(target, to, at) {
        const d = to.duration == null ? 0.5 : to.duration, e = ease(to.ease);
        for (const el of targets(target)) for (const k of props(to)) add(el, k, null, to[k], at || 0, d, e, false, to.transformOrigin);
        return api;
      },
      set(target, vars, at) {
        for (const el of targets(target)) for (const k of props(vars)) add(el, k, vars[k], vars[k], at || 0, 0, p => p, false, vars.transformOrigin);
        return api;
      },
      text(sel, from, to, at, d, e) { for (const el of targets(sel)) texts.push({ el, from, to, at, d, e: ease(e) }); return api; },
      // Tweens on one property, by start time then order added.
      seek(t) {
        if (dirty) { for (const rec of per.values()) for (const list of rec.props.values()) list.sort((a, b) => a.at - b.at || a.n - b.n); dirty = false; }
        for (const [el, rec] of per) {
          const v = {}; let transform = false;
          for (const [prop, list] of rec.props) {
            const value = valueAt(list, t);
            if (value === undefined) continue;
            v[prop] = value; if (TRANSFORM.includes(prop)) transform = true;
          }
          if (rec.origin) el.style.transformOrigin = rec.origin;
          if (transform) {
            const g = k => (k in v ? v[k] : DEFAULTS[k]);
            const sx = g('scale') * g('scaleX'), sy = g('scale') * g('scaleY');
            el.style.transform = `translate(${g('xPercent')}%, ${g('yPercent')}%) translate(${g('x')}px, ${g('y')}px) rotate(${g('rotation')}deg) scale(${sx}, ${sy})`;
          } else el.style.transform = rec.base.transform;
          if ('opacity' in v) el.style.opacity = v.opacity; else el.style.opacity = rec.base.opacity;
          if ('strokeDashoffset' in v) el.style.strokeDashoffset = v.strokeDashoffset;
          if ('strokeDasharray' in v) el.style.strokeDasharray = v.strokeDasharray;
        }
        for (const x of texts) { const p = x.d > 0 ? Math.min(1, Math.max(0, (t - x.at) / x.d)) : 1; x.el.textContent = String(Math.round(x.from + (x.to - x.from) * x.e(p))); }
        return api;
      },
      get count() { return order; }
    };
    // `to` tweens start from whatever the property was just before they began.
    function valueAt(list, t) {
      let current; const startValue = (i) => {
        for (let j = i - 1; j >= 0; j--) { const w = list[j]; if (w.at <= list[i].at) return interp(w, list[i].at, startValue, j); }
        return DEFAULTS[list[i].prop] ?? (list[i].prop === 'opacity' ? 1 : 0);
      };
      for (let i = list.length - 1; i >= 0; i--) if (list[i].at <= t) { current = interp(list[i], t, startValue, i); break; }
      if (current !== undefined) return current;
      const first = list.find(w => w.imm);
      return first ? (first.from != null ? first.from : startValue(list.indexOf(first))) : undefined;
    }
    function interp(w, t, startValue, i) {
      const a = w.from != null ? w.from : startValue(i), b = w.to;
      if (typeof a !== 'number' || typeof b !== 'number') return (w.d <= 0 || t >= w.at + w.d) ? b : a;
      const p = w.d > 0 ? Math.min(1, Math.max(0, (t - w.at) / w.d)) : 1;
      return a + (b - a) * w.e(p);
    }
    return api;
  }

  // Hand-made jitter on cutouts, tags and letters, 12 poses a second; also moves the paper grain.
  function boil(selector, t, grain) {
    const k = Math.floor(t * 12), h = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    document.querySelectorAll(selector).forEach((el, i) => { el.style.translate = (h(i, k) * 2.2).toFixed(2) + 'px ' + (h(i + 50, k) * 2.2).toFixed(2) + 'px'; el.style.rotate = (h(i + 99, k) * 0.7).toFixed(2) + 'deg'; });
    if (grain) grain.style.translate = Math.round(h(1, k) * 60) + 'px ' + Math.round(h(2, k) * 60) + 'px';
  }

  window.VVMotion = { timeline, ease, stepped, boil };
})();
