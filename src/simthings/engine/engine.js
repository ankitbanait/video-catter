/* The Sim Things motion engine. The functions between the two markers are copied unchanged from the review room that made
   the finished reels (build, update, kfAt, camAt, easing), so the same storyboard gives the same frames here. Change how a
   film looks in its storyboard, not here: every number below is part of the style.
   SimEngine.create(film) -> { blocks, blockAt, build, update, seek }
   film = { blocks: [{ id, n, name, t0, t1, ty: 'host' | 'full' | 'split', bg, bgimg, bgz, cam, els }], cls } */
(function (root) {
'use strict';
function create(film) {
  var window = { __noIdle: true }, document = root.document; /* the room's globals; its idle wobble is off, as in its final render */
  var AN = { id: 'F1', cls: film.cls || 'a21 a3', blocks: film.blocks }, BL = AN.blocks, store = { layout: {} }, edit = false, stage = null;
  /* ---- copied unchanged from the room ---- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function blockAt(t) { for (var i = 0; i < BL.length; i++) if (t < BL[i].t1 - 1e-4) return BL[i]; return BL[BL.length - 1]; }
  function eff(b) {
    var L = store.layout[b.id] || {}, E = L.e || {};
    var m = { id: b.id, n: b.n, name: b.name, t0: b.t0, t1: b.t1, ty: L.ty || b.ty, bg: L.bg || b.bg, split: L.split != null ? L.split : (b.split || 0.5), vid: Object.assign({ x: 0, y: 0, s: 1 }, b.vid || {}, (L.vid || {})[L.ty || b.ty] || {}), still: b.still, bgimg: b.bgimg, a2: AN.id !== 'A1', cam: b.cam, fx: b.fx, bgz: b.bgz, bgpos: b.bgpos, bgblur: b.bgblur, dark: b.dark, els: [] };
    b.els.forEach(function (e) { var o = E[e.id] || {}; if (o.hide) return; m.els.push(Object.assign({}, e, o, { base: true })); });
    (L.add || []).forEach(function (e) { if (!e.hide) m.els.push(Object.assign({}, e)); });
    return m;
  }
  var SVG = {};
  function txtOf(e, t, B) {
    if (e.k === 'count') { var p = clamp((t - (B.t0 + e.at)) / (e.cd || 1.0), 0, 1), q = 1 - Math.pow(1 - p, 3); return (e.pre || '') + Math.round(e.from + (e.to - e.from) * q) + (e.suf || ''); }
    return e.text;
  }
  // build a frame for block B into a stage element
  function build(st, B, foot) {
    st.innerHTML = ''; st.className = 'stage ' + (B.a2 ? 'a2 ' : '') + (AN.cls ? AN.cls + ' ' : '') + (B.bg === 'archive' ? 'arch ' : '') + (B.ty === 'host' ? 'hostT' : (B.dark || B.bg === 'blue' || B.bg === 'red3d' || B.bg === 'archive' || B.bg === 'floorD') ? 'dark' : 'light') + (edit && st === stage ? ' editing' : '');
    var bg = document.createElement('div'); bg.className = 'bgL bg-' + B.bg;
    if ((B.bg === 'archive' || B.bg === 'scene') && B.bgimg) bg.style.backgroundImage = 'url(' + (B.bgimg.indexOf('/') >= 0 ? B.bgimg : 'a2/img/' + B.bgimg) + ')';
    if (B.bgpos) bg.style.backgroundPosition = B.bgpos; if (B.bgblur) bg.style.filter = 'blur(' + B.bgblur + 'px) saturate(.9)';
    st.appendChild(bg);
    var panel = document.createElement('div'); panel.className = 'panel'; st.appendChild(panel);
    var py = B.ty === 'split' ? Math.round(B.split * 1920) : 0;
    panel.style.top = py + 'px'; panel.hidden = B.ty === 'full';
    if (foot) { panel.appendChild(foot); placeFoot(foot, B); }
    if (B.ty === 'split') { var d = document.createElement('div'); d.className = 'divider'; d.style.top = py + 'px'; st.appendChild(d); }
    if (B.fx === 'archival' || B.fx === 'vhs') { var fx = document.createElement('div'); fx.className = 'fx ' + B.fx; fx.innerHTML = '<i class="half"></i><i class="grain"></i><i class="leak"></i><i class="flick"></i><i class="scratch"></i><i class="vig"></i>' + (B.fx === 'vhs' ? '<i class="scan"></i>' : ''); st.appendChild(fx); }
    var els = document.createElement('div'); els.className = 'els'; st.appendChild(els);
    B.els.forEach(function (e) {
      var d = document.createElement('div'); d.className = 'el ' + (e.k === 'text' || e.k === 'count' ? 'text st-' + e.st + (e.k === 'count' ? ' count' : '') : e.k); d.dataset.id = e.id;
      if (e.k === 'text' || e.k === 'count') { if (e.an === 'words' && e.k === 'text') { d.innerHTML = (e.text || '').split('\n').map(function (ln) { return ln.split(' ').map(function (w) { return '<span class="w">' + w.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>'; }).join(' '); }).join('<br>'); d._ws = [].slice.call(d.querySelectorAll('.w')); } else d.textContent = e.text || ''; if (e.size) d.style.fontSize = e.size + 'px'; if (e.c) d.style.color = e.c; }
      else if (e.k === 'svg') { d.innerHTML = SVG[e.svg] || ''; d.style.width = (e.w || 200) + 'px'; }
      else if (e.k === 'img') { var im = document.createElement('img'); im.src = e.src; im.alt = ''; im.draggable = false; d.appendChild(im); d.style.width = (e.w || 400) + 'px'; if (e.circ) { d.classList.add('circ'); d.style.setProperty('--ring', e.circ); } }
      else if (e.k === 'html') { d.innerHTML = e.html; d.style.width = (e.w || 600) + 'px'; d.querySelectorAll('img').forEach(function (m) { m.draggable = false; });
        d._kids = [].slice.call(d.querySelectorAll('[data-at]'));
        d._kids.forEach(function (k) { if (k.dataset.an === 'draw') { var L = 0; try { L = k.getTotalLength ? k.getTotalLength() : 0; } catch (x) {} if (!L && k.tagName.toLowerCase() === 'line') { var x1 = +k.getAttribute('x1'), y1 = +k.getAttribute('y1'), x2 = +k.getAttribute('x2'), y2 = +k.getAttribute('y2'); L = Math.hypot(x2 - x1, y2 - y1); } k._len = L || 1000; k.style.strokeDasharray = k._len; } }); }
      else if (e.k === 'ph') { d.innerHTML = '<div class="box"><span class="k">AI IMAGE</span><span class="l"></span><span class="p"></span></div>'; d.querySelector('.l').textContent = e.label; d.querySelector('.p').textContent = e.prompt; d.style.width = e.w + 'px'; d.style.height = e.h + 'px'; }
      var flt = []; if (e.stk) { var sw = e.stk === 2 ? 7 : 5; flt.push('drop-shadow(' + sw + 'px 0 0 #fff)', 'drop-shadow(-' + sw + 'px 0 0 #fff)', 'drop-shadow(0 ' + sw + 'px 0 #fff)', 'drop-shadow(0 -' + sw + 'px 0 #fff)'); } if (e.ds) flt.push('drop-shadow(0 ' + (e.ds === 2 ? 30 : 16) + 'px ' + (e.ds === 2 ? 34 : 18) + 'px rgba(20,20,20,' + (e.ds === 2 ? .38 : .28) + '))'); if (e.blur) flt.push('blur(' + e.blur + 'px)'); d._flt = flt.join(' '); if (flt.length) d.style.filter = d._flt;
      if (e.flip) { var inner = d.firstElementChild; if (inner) inner.style.transform = 'scaleX(-1)'; }
      if (e.blend) d.style.mixBlendMode = e.blend;
      els.appendChild(d);
    });
    if (st === stage) { var sf = document.createElement('div'); sf.className = 'safe'; sf.innerHTML = '<i style="left:0;right:0;top:0;height:240px"></i><i style="left:0;right:0;top:1560px;bottom:0"></i><i style="left:960px;right:0;top:720px;height:840px"></i>'; st.appendChild(sf); }
  }
  function placeFoot(f, B) {
    var s = B.vid.s, w = 1080 * s, h = 1920 * s, ph = B.ty === 'split' ? 1920 * (1 - B.split) : 1920;
    var top = B.ty === 'split' ? ph / 2 - 900 * s : (1920 - h) / 2;
    f.style.width = w + 'px'; f.style.height = h + 'px'; f.style.left = ((1080 - w) / 2 + B.vid.x) + 'px'; f.style.top = (top + B.vid.y) + 'px';
  }
  function ease(p) { return 1 - Math.pow(1 - p, 3); }
  function back(p) { var c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  // per-frame update of every element in a built stage
  function smooth(p) { return p * p * (3 - 2 * p); }
  function rnd(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  // camera state at time t: {s, x, y} from block.cam = {s:[a,b], x:[a,b], y:[a,b], at, d}
  function kfAt(kf, rt, base) {
    // kf: [[t, {x,y,s,op,r}, ease?], ...]; values forward-filled from base; smoothstep between keys
    var cur = Object.assign({}, base), keys = [];
    kf.forEach(function (k) { cur = Object.assign({}, cur, k[1]); keys.push([k[0], cur, k[2]]); });
    if (rt <= keys[0][0]) return keys[0][1];
    for (var i = 0; i < keys.length - 1; i++) {
      var a = keys[i], b = keys[i + 1];
      if (rt < b[0]) { var p = (rt - a[0]) / Math.max(1e-6, b[0] - a[0]), e = b[2] || 'io', q = e === 'lin' ? p : e === 'out' ? ease(p) : e === 'in' ? p * p * p : e === 'back' ? back(p) : smooth(p), o = {};
        Object.keys(b[1]).forEach(function (k) { var va = a[1][k], vb = b[1][k]; o[k] = (typeof va === 'number' && typeof vb === 'number') ? va + (vb - va) * q : vb; }); return o; }
    }
    return keys[keys.length - 1][1];
  }
  function camAt(B, t) {
    var c = B.cam; if (!c) return null;
    if (c.kf) { var o = kfAt(c.kf, t - B.t0, { s: 1, x: 0, y: 0, r: 0 }); return { s: o.s, x: o.x, y: o.y, r: o.r || 0 }; }
    var p = clamp((t - B.t0 - (c.at || 0)) / (c.d || (B.t1 - B.t0 - (c.at || 0))), 0, 1), q = c.ease === 'out' ? ease(p) : smooth(p);
    function L(v, d) { return v ? v[0] + (v[1] - v[0]) * q : d; }
    return { s: L(c.s, 1), x: L(c.x, 0), y: L(c.y, 0), r: L(c.r, 0) };
  }
  function update(st, B, t, all) {
    var nodes = st.querySelectorAll('.el'), cam = camAt(B, t), bgL = st.querySelector('.bgL');
    var f = Math.floor(t * 25), arch = B.fx === 'archival' || B.fx === 'vhs';
    if (bgL) {
      var bz = B.bgz != null ? B.bgz : 0.5, tr = '';
      if (cam) tr += 'rotate(' + ((cam.r || 0)).toFixed(3) + 'deg) translate(' + (-cam.x * bz).toFixed(1) + 'px,' + (-cam.y * bz).toFixed(1) + 'px) scale(' + (1 + (cam.s - 1) * bz).toFixed(4) + ')';
      if (arch) tr += ' translate(' + ((rnd(f) - .5) * 3).toFixed(2) + 'px,' + ((rnd(f + 7) - .5) * 4).toFixed(2) + 'px) rotate(' + ((rnd(f + 3) - .5) * .12).toFixed(3) + 'deg)';
      bgL.style.transform = tr;
    }
    if (arch) {
      var fxl = st.querySelector('.fx');
      if (fxl) {
        var lp = clamp((t - B.t0) / Math.max(.5, B.t1 - B.t0), 0, 1);
        fxl.querySelector('.grain').style.transform = 'translate(' + (-rnd(f + 11) * 120).toFixed(0) + 'px,' + (-rnd(f + 13) * 120).toFixed(0) + 'px)';
        fxl.querySelector('.flick').style.opacity = (0.02 + rnd(f + 17) * 0.09).toFixed(3);
        var lk = fxl.querySelector('.leak'); lk.style.left = (-80 + 190 * lp).toFixed(1) + '%'; lk.style.opacity = (0.85 * Math.sin(Math.PI * lp)).toFixed(3);
        var sc2 = fxl.querySelector('.scratch'); sc2.style.opacity = rnd(f + 23) > .72 ? '.55' : '0'; sc2.style.left = (rnd(f + 29) * 100).toFixed(1) + '%';
      }
    }
    nodes.forEach(function (d, i) {
      var e = B.els.filter(function (x) { return x.id === d.dataset.id; })[0]; if (!e) return;
      var s0 = B.t0 + (e.an === 'lift' ? (e['in'] || 0) : (e.at || 0)), vis = all || (t >= s0 - 1e-4 && (e.ot == null || t < B.t0 + e.ot));
      if (!vis) { d.style.opacity = 0; d.style.visibility = 'hidden'; return; }
      d.style.visibility = 'visible';
      if (e.kf && !all) { var kv = kfAt(e.kf, t - B.t0, { x: e.x, y: e.y, s: e.s || 1, op: e.op != null ? e.op : 1, r: e.r || 0 }); e = Object.assign({}, e, kv); }
      else if (e.kf && all) { var kl = kfAt(e.kf, 1e9, { x: e.x, y: e.y, s: e.s || 1, op: e.op != null ? e.op : 1, r: e.r || 0 }); e = Object.assign({}, e, kl); }
      var p = all ? 1 : clamp((t - s0) / (e.an === 'wipe' ? 0.6 : 0.42), 0, 1), op = 1, sc = 1, dy = 0, dx = 0, clip = '', rot = 0, ablur = 0;
      if (e.an === 'fade') op = ease(p);
      else if (e.an === 'up') { op = ease(p); dy = (1 - ease(p)) * 60; }
      else if (e.an === 'pop') { op = clamp(p * 2.2, 0, 1); sc = 0.35 + 0.65 * back(p); }
      else if (e.an === 'slam') { op = clamp(p * 2, 0, 1); sc = 1 + (1 - ease(p)) * 0.9; }
      else if (e.an === 'wipe') { clip = 'inset(-20% ' + ((1 - ease(p)) * 100).toFixed(1) + '% -20% -5%)'; }
      else if (e.an === 'drop') { op = clamp(p * 3, 0, 1); dy = -(1 - back(p)) * 240; }
      else if (e.an === 'slide') { op = ease(p); dx = (1 - ease(p)) * 420; }
      else if (e.an === 'grow') { var pg = all ? 1 : clamp((t - s0) / 1.1, 0, 1); op = clamp(pg * 3, 0, 1); sc = 0.25 + 0.75 * ease(pg); }
      else if (e.an === 'walk') { var pw = all ? 1 : clamp((t - s0) / 3.2, 0, 1); op = clamp(pw * 6, 0, 1); dx = (pw - 1) * 260; dy = Math.abs(Math.sin(pw * 18)) * -10; }
      else if (e.an === 'lift') { var pl = all ? 1 : clamp((t - (B.t0 + (e.at || 0))) / 0.55, 0, 1), eb = back(pl); op = all ? 1 : clamp((t - s0) / 0.3, 0, 1); dx = (e.lx || 0) * eb; dy = (e.ly || 0) * eb; sc = 1 + ((e.ls || 1) - 1) * eb; rot = (e.lr || 0) * eb; }
      else if (e.an === 'rise') { op = ease(p); dy = (1 - ease(p)) * 180; sc = 0.92 + 0.08 * ease(p); }
      else if (e.an === 'none') { op = 1; }
      else if (e.an === 'swing') { op = clamp(p * 3, 0, 1); dx = (1 - back(p)) * (e.fromx || 700); rot = (1 - ease(p)) * (e.fromr || 25); }
      else if (e.an === 'neon') { op = all || p >= 1 ? 1 : [0, 1, .15, .9, .3, 1, .6, 1][Math.floor(p * 8)]; }
      else if (e.an === 'drift') { op = ease(p); dx = Math.sin(t * .7 + i) * 26; dy = Math.cos(t * .55 + i * 1.7) * 18; }
      else if (e.an === 'pulse') { op = ease(p) * (0.78 + 0.22 * Math.sin(t * 5 + i)); }
      else if (e.an === 'words') { op = 1; if (d._ws) { var stg = e.stag || 0.06; d._ws.forEach(function (w, j) { var qw = all ? 1 : clamp((t - s0 - j * stg) / 0.34, 0, 1), ew = ease(qw); w.style.opacity = ew.toFixed(3); w.style.filter = qw < 1 ? 'blur(' + ((1 - ew) * 12).toFixed(1) + 'px)' : ''; w.style.transform = 'translateY(' + ((1 - ew) * 24).toFixed(1) + 'px)'; }); } }
      else if (e.an === 'slam2') { var ps = all ? 1 : clamp((t - s0) / 0.36, 0, 1); op = clamp(ps * 3, 0, 1); sc = 1 + 0.55 * (1 - back(ps)); ablur = (1 - ease(ps)) * 14; }
      else if (e.an === 'fall') { var pf = all ? 0 : clamp((t - s0 - 1.2) / 1.0, 0, 1); op = 1 - pf * pf; dy = pf * pf * 500; }
      if ((e.k === 'svg' || e.k === 'img') && p >= 1 && !all && e.an !== 'walk' && e.an !== 'fall' && e.an !== 'lift' && !e.still && !window.__noIdle) dy += Math.sin(t * 2.2 + i) * 4;
      if (e.k === 'count') d.textContent = all ? (e.pre || '') + e.to + (e.suf || '') : txtOf(e, t, B);
      if (e.shake && !all) { var sh = e.shake, st0 = B.t0 + sh.at, sd = sh.d || 1.2; if (t >= st0 && t <= st0 + sd) { var fq = Math.floor(t * 30), env = Math.min(1, (t - st0) / 0.15) * Math.min(1, (st0 + sd - t) / 0.25); dx += (rnd(fq + i * 7) - 0.5) * 2 * (sh.amp || 10) * env; dy += (rnd(fq + i * 13 + 3) - 0.5) * 2 * (sh.ampy != null ? sh.ampy : (sh.amp || 10) * 0.35) * env; } }
      if (d._kids && d._kids.length) {
        var rt0 = t - B.t0;
        d._kids.forEach(function (k, j) {
          var at = +k.dataset.at, du = +(k.dataset.du || 0.35), an = k.dataset.an || 'pop', q = all ? 1 : clamp((rt0 - at) / du, 0, 1);
          if (an === 'follow') { var pth = k._path || (k._path = d.querySelector(k.dataset.path)); if (pth) { var Lp = pth.getTotalLength(), qq = ease(q), pt = pth.getPointAtLength(Lp * qq), pt2 = pth.getPointAtLength(Math.min(Lp, Lp * qq + 2)), ang = Math.atan2(pt2.y - pt.y, pt2.x - pt.x) * 180 / Math.PI; k.setAttribute('transform', 'translate(' + pt.x.toFixed(1) + ',' + pt.y.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')'); k.style.opacity = q > 0 && q < 1 ? 1 : (q >= 1 && k.dataset.keep ? 1 : 0); } return; }
          if (an === 'draw') { k.style.strokeDashoffset = (k._len * (1 - ease(q))).toFixed(1); k.style.opacity = q > 0 ? 1 : 0; }
          else if (an === 'fade') { k.style.opacity = ease(q).toFixed(3); }
          else if (an === 'tw') { var q2 = Math.min(1, q * 2); k.style.opacity = q > 0 ? Math.min(1, q * 4) : 0; k.style.transform = 'scale(' + (back(q2) * (1 + 0.14 * Math.sin(t * 9 + j))).toFixed(3) + ') rotate(' + (40 * (1 - ease(q2))).toFixed(1) + 'deg)'; }
          else { k.style.opacity = q > 0 ? Math.min(1, q * 2.5) : 0; var sc2 = q > 0 ? 0.2 + 0.8 * back(q) : 0.2; 
            if (k.dataset.hl != null) { var h = all ? 1 : clamp((rt0 - +k.dataset.hl) / 0.45, 0, 1); if (h > 0) { sc2 *= 1 + ((+k.dataset.hs || 1.6) - 1) * back(h); if (k.dataset.hc) { if (k.tagName.toLowerCase() === 'g' || k.tagName.toLowerCase() === 'path' || k.tagName.toLowerCase() === 'circle') k.style.fill = k.dataset.hc; else k.style.background = k.dataset.hc; } } else if (k.dataset.hc) { k.style.fill = ''; } }
            k.style.transform = 'scale(' + sc2.toFixed(3) + ')'; }
        });
      }
      d.style.opacity = op * (e.op != null ? e.op : 1); d.style.clipPath = clip; if (d._flt != null || ablur) { var fl = (d._flt || '') + (ablur > 0.05 ? ' blur(' + ablur.toFixed(1) + 'px)' : ''); if (d.style.filter !== fl) d.style.filter = fl; }
      var X = e.x + dx, Y = e.y + dy, S = sc * (e.s || 1);
      if (cam) { var z = e.z != null ? e.z : (e.k === 'text' ? 0 : 1), kz = 1 + (cam.s - 1) * z; X = 540 + (X - 540) * kz - cam.x * z; Y = 960 + (Y - 960) * kz - cam.y * z; S *= kz;
        if (cam.r && z !== 0) { var ra = cam.r * Math.PI / 180, ddx = X - 540, ddy = Y - 960; X = 540 + ddx * Math.cos(ra) - ddy * Math.sin(ra); Y = 960 + ddx * Math.sin(ra) + ddy * Math.cos(ra); rot += cam.r; } }
      d.style.transformOrigin = e.al === 'l' ? '0 50%' : '50% 50%'; d.style.textAlign = e.al === 'l' ? 'left' : 'center';
      d.style.transform = 'translate(' + X.toFixed(1) + 'px,' + Y.toFixed(1) + 'px) translate(' + (e.al === 'l' ? '0' : '-50%') + ',-50%) rotate(' + ((e.r || 0) + rot).toFixed(2) + 'deg) scale(' + S.toFixed(4) + ')';
    });
  }
  /* ---- end of the copied part ---- */

  /* The final-render mode of the room: t is the moment drawn (a quarter of a frame for motion blur), tc the frame it belongs
     to. Nothing idles, and the paper grain moves once a frame and only over full-screen pictures, never over the person. */
  var foot = null, grain = null, curId = null, st = null;
  function mount(el, footEl) { st = el; st.className = 'stage'; curId = null; foot = footEl || document.createElement('img'); foot.className = 'foot'; if (foot.tagName === 'IMG') foot.alt = ''; grain = document.createElement('div'); grain.className = 'rgrain'; }
  /* what is on screen as text: two moments with the same text are the same picture, so it is captured once */
  function look() { var out = [st.querySelector('.bgL').style.cssText]; st.querySelectorAll('.el,.w,[data-at]').forEach(function (n) { out.push(n.style.cssText, n.getAttribute('transform') || ''); }); st.querySelectorAll('.el.count').forEach(function (n) { out.push(n.textContent); }); return out.join('|'); }
  async function seek(t, tc, frameUrl) {
    var b = blockAt(tc), B = eff(b);
    if (curId !== b.id) { build(st, B, foot); st.appendChild(grain); curId = b.id; var pics = [].slice.call(st.querySelectorAll('.els img')); if (pics.length) await Promise.all(pics.map(function (m) { return m.decode().catch(function () { }); })); }
    var tt = Math.min(Math.max(t, b.t0), b.t1 - 1e-4);
    if (frameUrl && foot.getAttribute('src') !== frameUrl) { foot.src = frameUrl; try { await foot.decode(); } catch (e) { } }
    grain.style.display = B.ty === 'host' ? 'none' : 'block';
    var f = Math.round(tc * 25); grain.style.backgroundPosition = ((f * 137) % 512) + 'px ' + ((f * 251) % 512) + 'px';
    update(st, B, tt, false);
    return { id: b.id, look: b.id + f + look() };
  }
  function boxes() {
    var R = st.getBoundingClientRect(), k = R.width / 1080, out = [];
    st.querySelectorAll('.el').forEach(function (d) {
      if (d.style.visibility === 'hidden' || +d.style.opacity < 0.05) return; var r = d.getBoundingClientRect(), ws = d.querySelectorAll('.w');
      if (ws.length) { var a = [1e9, 1e9, -1e9, -1e9]; ws.forEach(function (w) { if (+w.style.opacity < 0.05) return; var q = w.getBoundingClientRect(); a = [Math.min(a[0], q.left), Math.min(a[1], q.top), Math.max(a[2], q.right), Math.max(a[3], q.bottom)]; }); if (a[2] < 0) return; r = { left: a[0], top: a[1], right: a[2], bottom: a[3] }; }
      out.push({ id: d.dataset.id, text: /\b(text|count)\b/.test(d.className), x0: (r.left - R.left) / k, y0: (r.top - R.top) / k, x1: (r.right - R.left) / k, y1: (r.bottom - R.top) / k });
    });
    return out;
  }
  return { mount: mount, seek: seek, boxes: boxes, build: build, update: update, eff: eff, blockAt: blockAt, reset: function () { curId = null; } };
}
root.SimEngine = { create: create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
