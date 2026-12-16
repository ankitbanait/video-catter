'use strict';
// The storyboard's live preview inside the app's window: the film's own engine over the cut, with the voice.
window.SimPreview = (() => {
  const cut = document.getElementById('cut'), fit = document.getElementById('fit'), stage = document.getElementById('rStage'), foot = document.createElement('canvas'), g = foot.getContext('2d');
  foot.width = 1080; foot.height = 1920; let eng = null, film = null, working = false, again = false, onTime = () => { }, until = null;
  const size = () => { const k = Math.min(innerWidth / 1080, innerHeight / 1920); fit.style.transform = 'translate(' + (innerWidth - 1080 * k) / 2 + 'px,' + (innerHeight - 1920 * k) / 2 + 'px) scale(' + k + ')'; };
  addEventListener('resize', size); size();
  async function draw() {
    if (!eng) return; if (working) { again = true; return; } working = true;
    try { const t = Math.min(film.duration - .02, Math.max(0, cut.currentTime)), tc = Math.floor(t * 25 + .001) / 25; if (cut.readyState >= 2) g.drawImage(cut, 0, 0, 1080, 1920); await eng.seek(cut.paused ? tc : t, tc, ''); } catch { } try { outline(); } catch { } working = false; if (again) { again = false; draw(); }
  }
  const loop = () => { if (cut.paused) return; if (until != null && cut.currentTime >= until) { cut.pause(); until = null; } draw(); onTime(cut.currentTime, !cut.paused); requestAnimationFrame(loop); };
  cut.addEventListener('play', loop); for (const e of ['seeked', 'loadeddata', 'pause']) cut.addEventListener(e, () => { draw(); onTime(cut.currentTime, !cut.paused); });
  // ---- moving, sizing and retyping on the picture. The storyboard says which words may change (ask) and saves what was done (done).
  let hands = null, sel = null, over = null, drag = null; const say = document.getElementById('say'), mark = (id, html) => { const d = document.createElement('div'); d.id = id; d.hidden = true; d.innerHTML = html; fit.append(d); return d; }, hold = mark('hold', '<i></i>'), hint = mark('hint', '');
  const blockNow = () => film?.blocks.find(b => b.id === eng.blockAt(Math.floor(cut.currentTime * 25 + .001) / 25).id), elOf = (b, id) => b?.els.find(e => e.id === id), scale = () => stage.getBoundingClientRect().width / 1080, fixed = e => !e || e.id === 'ph-bg' || (e.k === 'html' && e.w >= 1080);
  const list = () => { const b = blockNow(); return b ? eng.boxes().filter(x => !fixed(elOf(b, x.id))) : []; }, put = (d, x) => { d.hidden = !x; if (x) d.style.cssText = 'left:' + x.x0 + 'px;top:' + x.y0 + 'px;width:' + (x.x1 - x.x0) + 'px;height:' + (x.y1 - x.y0) + 'px'; };
  function outline() { if (!hands || !eng) return; const l = cut.paused ? list() : [], b = blockNow(), s = sel && sel.block === b?.id && l.find(x => x.id === sel.id); put(hold, s); hold.classList.toggle('busy', !!drag); const o = over && !drag && over !== sel?.id && l.find(x => x.id === over); put(hint, o); }
  const under = ev => { const k = scale(), R = stage.getBoundingClientRect(), x = (ev.clientX - R.left) / k, y = (ev.clientY - R.top) / k, l = list().filter(q => x > q.x0 - 8 && x < q.x1 + 8 && y > q.y0 - 8 && y < q.y1 + 8); return l.filter(q => q.text).at(-1) || l.at(-1) || null; };
  document.addEventListener('pointerdown', ev => {
    if (!hands || !film || ev.button || ev.target === say) return; if (!say.hidden) say.blur(); cut.pause(); until = null; const sizing = ev.target === hold.firstChild, hit = sizing ? sel : under(ev), b = blockNow(); sel = hit ? { block: b.id, id: hit.id } : null; outline(); if (!hit) return; ev.preventDefault();
    const e = elOf(b, hit.id), was = JSON.parse(JSON.stringify({ x: e.x, y: e.y, w: e.w, size: e.size, kf: e.kf })), k = scale(), node = [...stage.querySelectorAll('.el')].find(n => n.dataset.id === e.id), shown = +(/scale\(([\d.]+)\)/.exec(node?.style.transform || '')?.[1] || 1) / (e.s || 1) || 1, q = list().find(x => x.id === e.id) || { x0: 0, x1: 1, y0: 0, y1: 1 }, R = stage.getBoundingClientRect(), cx = R.left + (q.x0 + q.x1) / 2 * k, cy = R.top + (q.y0 + q.y1) / 2 * k; drag = { moved: false };
    const move = m => {
      const dx = (m.clientX - ev.clientX) / k / shown, dy = (m.clientY - ev.clientY) / k / shown; if (!drag.moved && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 3) return; drag.moved = true;
      if (sizing) { const f = Math.max(.1, Math.hypot(m.clientX - cx, m.clientY - cy) / Math.max(4, Math.hypot(ev.clientX - cx, ev.clientY - cy))); if (was.size) e.size = Math.round(Math.max(30, Math.min(420, was.size * f))); else e.w = Math.round(Math.max(40, Math.min(2400, was.w * f))); eng.reset(); }
      else { let x = was.x + dx; if (Math.abs(x - 540) < 8 / k / 2 && !m.altKey) x = 540; e.x = Math.round(x); e.y = Math.round(was.y + dy); if (was.kf) e.kf = was.kf.map(([t, v, s]) => [t, { ...v, ...(v.x != null ? { x: v.x + e.x - was.x } : {}), ...(v.y != null ? { y: v.y + e.y - was.y } : {}) }, s]); } draw();
    }, up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); const moved = drag.moved; drag = null; outline(); if (moved) hands.done(b.id, { move: { [e.id]: sizing ? (was.size ? { size: e.size } : { w: e.w }) : { x: e.x, y: e.y } } }); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
  document.addEventListener('pointermove', ev => { if (!hands || drag || !cut.paused) return; const h = under(ev); document.body.style.cursor = ev.target === hold.firstChild ? 'nwse-resize' : h ? 'move' : ''; if ((h?.id || null) !== over) { over = h?.id || null; outline(); } }); document.addEventListener('pointerleave', () => { over = null; outline(); });
  document.addEventListener('dblclick', ev => {
    if (!hands || ev.target === say) return; const b = blockNow(), hit = under(ev); if (!hit) return; const node = [...stage.querySelectorAll('.el')].find(n => n.dataset.id === hit.id), was = [hold.style.display, hint.style.display]; hold.style.display = hint.style.display = 'none'; const leaf = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => node?.contains(n) && n !== node && n.textContent.trim())?.textContent.trim() || ''; hold.style.display = was[0]; hint.style.display = was[1];
    const w = hands.ask(b.id, hit.id, leaf); if (!w) return; say.value = w.value; say.hidden = false; const tall = Math.max(96, (w.lines ? hit.y1 - hit.y0 : 96) + 28); say.style.cssText = 'left:' + Math.max(20, Math.min(1060 - Math.max(360, hit.x1 - hit.x0), hit.x0 - 20)) + 'px;top:' + ((hit.y0 + hit.y1) / 2 - tall / 2) + 'px;width:' + Math.max(360, hit.x1 - hit.x0 + 40) + 'px;height:' + tall + 'px'; say.focus({ preventScroll: true }); say.select(); let shut = false;
    const close = keep => { if (shut) return; shut = true; say.hidden = true; say.onblur = say.onkeydown = null; const v = say.value.trim(); if (keep && v !== w.value.trim()) hands.done(b.id, w.make(v)); }; say.onblur = () => close(true); say.onkeydown = k => { k.stopPropagation(); if (k.key === 'Escape') close(false); else if (k.key === 'Enter' && !(w.lines && k.shiftKey)) { k.preventDefault(); close(true); } };
  });
  document.addEventListener('keydown', ev => { if (!hands || ev.target === say) return; if (['Delete', 'Backspace'].includes(ev.key) && sel && sel.block === blockNow()?.id) { ev.preventDefault(); const s = sel; sel = null; outline(); hands.done(s.block, { drop: s.id }); } else if (ev.key === 'Escape') { sel = null; outline(); } else if (ev.key === ' ') { ev.preventDefault(); if (cut.paused) cut.play().catch(() => { }); else cut.pause(); } });
  return {
    hands(h) { hands = h; document.body.classList.toggle('hands', !!h); }, selected: () => sel, busy: () => !!drag || !say.hidden, pick(id) { const b = blockNow(); sel = b && id ? { block: b.id, id } : null; outline(); },
    load(f, at = 0) { film = f; eng = SimEngine.create({ blocks: f.blocks }); eng.mount(stage, foot); if (cut.getAttribute('src') !== f.cut) cut.src = f.cut; cut.currentTime = Math.min(at, f.duration - .05); if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => { eng.reset(); draw(); }); draw(); },
    seek(t) { until = null; cut.currentTime = Math.max(0, Math.min(film.duration - .05, t)); }, play(a, b) { if (a != null) cut.currentTime = a; until = b ?? null; return cut.play().catch(() => { }); }, pause() { cut.pause(); },
    time: () => cut.currentTime, playing: () => !cut.paused, on(fn) { onTime = fn; }
  };
})();
