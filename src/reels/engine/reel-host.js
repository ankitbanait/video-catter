/* Video Catter: plays one written scene for the Styles renderer.
   The renderer calls  await VVStyle.load(film)  then  VVStyle.seek(seconds)  for every frame.
   The scene is markup + script written for this film; it draws with VideoScene.define({ render(t) }) (scene.js, from
   LumReels, MIT) and reads the film's words and times from VideoScene.data, so new timing needs no new scene.
   This page runs in its own locked window: no internet, no app functions, only this folder and the app's fonts. */
(function () {
  'use strict';
  var stage = document.getElementById('stage'), errors = [], film = null, scene = null, cap = null, groups = [];
  function note(x) { var s = String((x && x.message) || x || '').slice(0, 300); if (s && errors.length < 12 && errors.indexOf(s) < 0) errors.push(s); }
  window.addEventListener('error', function (e) { note(e.message || e.error); });
  window.addEventListener('unhandledrejection', function (e) { note(e.reason); });
  var cerr = console.error; console.error = function () { note([].map.call(arguments, function (a) { return (a && a.message) || a; }).join(' ')); cerr.apply(console, arguments); };
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function inject(html) {
    var t = document.createElement('template'); t.innerHTML = String(html || '');
    var scripts = [].slice.call(t.content.querySelectorAll('script')); scripts.forEach(function (s) { s.remove(); });
    [].slice.call(t.content.querySelectorAll('link,iframe,object,embed,base,meta')).forEach(function (n) { n.remove(); });
    stage.appendChild(t.content);
    scripts.forEach(function (s) { if (s.src) return; var n = document.createElement('script'); if (s.type) n.type = s.type; n.textContent = s.textContent; document.body.appendChild(n); });
  }
  function captions(W, H) {
    groups = [];
    (film.beats || []).forEach(function (b) { var ws = b.words || []; for (var i = 0; i < ws.length; i += 3) { var g = ws.slice(i, i + 3); if (g.length) groups.push({ start: g[0].start, end: Math.max(g[g.length - 1].end, g[0].start + 0.2), words: g }); } });
    groups.forEach(function (g, i) { var n = groups[i + 1]; if (n && n.start - g.end < 0.5) g.end = n.start; });
    cap = document.createElement('div'); cap.id = 'vc-captions'; cap.style.bottom = Math.round(H * (W > H ? 0.08 : 0.13)) + 'px'; cap.style.fontSize = Math.round(Math.min(W, H) * 0.054) + 'px'; stage.appendChild(cap);
  }
  function drawCaptions(t) {
    if (!cap) return; var g = null; for (var i = 0; i < groups.length; i++) if (t >= groups[i].start && t < groups[i].end) { g = groups[i]; break; }
    var key = g ? i + ':' + g.words.filter(function (w) { return t >= w.start; }).length : ''; if (cap.dataset.k === key) return; cap.dataset.k = key; cap.textContent = '';
    if (g) g.words.forEach(function (w) { var s = document.createElement('span'); s.textContent = w.text; if (t >= w.start && t < w.end + 0.08) s.className = 'on'; cap.appendChild(s); });
  }
  async function load(data) {
    film = data || {}; errors.length = 0; var W = +film.width || 1080, H = +film.height || 1920;
    document.getElementById('vc-fonts').textContent = String(film.fontCss || '');
    stage.style.width = W + 'px'; stage.style.height = H + 'px'; stage.style.transform = 'scale(' + (window.innerWidth / W) + ')';
    var VS = window.VideoScene, define = VS.define;
    VS.data = { title: film.title || '', language: film.language || 'en', width: W, height: H, duration: +film.duration || 8, fps: +film.fps || 30, captions: !!film.captions, beats: film.beats || [], music: film.music || null, brand: film.brand ? { name: film.brand.name, tagline: film.brand.tagline, colours: film.brand.colours, fonts: film.brand.fonts, logo: film.brand.logo } : null };
    VS.define = function (o) { o = o || {}; o.duration = VS.data.duration; o.fps = VS.data.fps; o.width = W; o.height = H; scene = define(o); return scene; };
    try { inject(film.scene); } catch (e) { note(e); }
    for (var i = 0; i < 100 && !scene; i++) await wait(50);
    if (!scene) { note('The scene never called VideoScene.define({ render(t) }).'); return { duration: VS.data.duration, cues: [], warnings: errors.slice(), failed: true }; }
    var root = document.getElementById('root'); if (root) { root.style.width = W + 'px'; root.style.height = H + 'px'; }
    await Promise.race([scene.ready, wait(8000)]);
    if (film.captions) captions(W, H);
    for (var k = 0; k <= 8; k++) { try { scene.seek(VS.data.duration * k / 8); } catch (e) { note(e); } }
    /* text set only in render(t) starts its font loading here: wait for every font the film uses before frame 1 */
    if (document.fonts) { for (var f = 0; f < 3; f++) { await Promise.race([document.fonts.ready, wait(4000)]); var busy = false; document.fonts.forEach(function (x) { if (x.status === 'loading') busy = true; }); if (!busy) break; } }
    try { scene.seek(0); } catch (e) { note(e); }
    return { duration: VS.data.duration, cues: [], warnings: errors.slice(), failed: errors.length > 0 && !stage.querySelector('#root, canvas, svg') };
  }
  function seek(t) { if (scene) { try { scene.seek(t); } catch (e) { note(e); } } drawCaptions(+t || 0); return true; }
  window.VVStyle = { load: load, seek: seek, errors: function () { return errors.slice(); } };
})();
