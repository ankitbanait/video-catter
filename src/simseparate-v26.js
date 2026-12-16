/* 0.23: "Separate this": shows a film picture with everything found in it, lets the person choose (or draw a box around)
   what comes out, and hands back the background with the gap filled plus one cut-out per thing. The work is done in
   simthings/separate.cjs. With AI, the gap comes from a picture made in Generate, at the price on the button. */
(() => {
  'use strict';
  if (!window.native?.styles || window.native.platform !== 'darwin') return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), plain = e => String(e?.message || e).replace(/^Error invoking remote method '[^']*': /, '').replace(/^Error: /, ''), S = () => window.nativeShell, cut = (...a) => window.native.styles('separate', ...a);
  const waits = new Map(); window.native.onGen?.(e => { if (e?.type !== 'job') return; const w = waits.get(e.job.id); if (w && ['done', 'failed', 'stopped'].includes(e.job.status)) { waits.delete(e.job.id); w(e.job); } });
  const money = g => g?.each == null ? '' : ' · ' + (g.exact ? '' : 'about ') + g.each + ' ' + (g.unit || 'credits'), near = (l, r) => { const v = a => { const [x, y] = String(a).split(':').map(Number); return x / y; }; return l.filter(a => v(a) > 0).sort((a, b) => Math.abs(Math.log(v(a) / r)) - Math.abs(Math.log(v(b) / r)))[0] || l[0]; };
  const WORDS = 'This picture has flat magenta areas where something was cut out. Paint those areas over with what would be behind them: the ground, walls, sky or room carried on naturally. Keep everything else exactly as it is: the same framing, camera, colours, light, paper texture and illustration style. No new objects, people or text, and no magenta left.';
  let turn = 0;
  async function ai(ratio) { // the picture model in use, when it can work from a picture
    try { const st = await window.native.gen('state'), ms = st.models.filter(m => m.kind === 'image' && m.available && m.refs?.image), m = ms.find(x => x.id === st.defaults?.image) || ms[0]; if (!m) return null; const aspect = near(m.aspects, ratio), e = await window.native.gen('estimate', { kind: 'image', model: m.id, prompt: WORDS, aspect, count: 1 }).catch(() => ({})); return { model: m, aspect, each: e.amount ?? null, unit: e.unit, exact: e.exact }; } catch { return null; }
  }
  window.simSeparateV26 = async (asset, done) => {
    if (!asset || !S()?.modal) return; const me = ++turn; let pic = null, on = new Set(), gen = null, fill = 'own', busy = '', error = '';
    S().modal('Separate this', '<div class="v26-sep"></div>'); const root = document.querySelector('#v-dialog-body .v26-sep'), here = () => me === turn && root.isConnected;
    const draw = () => {
      if (!here()) return; const n = on.size;
      root.innerHTML = '<div class="v26-sep-pic"' + (busy ? ' aria-busy="true"' : '') + '><img src="' + esc(asset.url) + '" alt="' + esc(asset.name) + '" draggable="false">' + (pic?.parts || []).map((p, i) => '<button type="button" data-part="' + esc(p.id) + '" aria-pressed="' + on.has(p.id) + '" aria-label="Thing ' + (i + 1) + '" style="left:' + p.box[0] * 100 + '%;top:' + p.box[1] * 100 + '%;width:' + p.box[2] * 100 + '%;height:' + p.box[3] * 100 + '%;z-index:' + Math.round(50 - p.box[2] * p.box[3] * 40) + ';--m:url(' + esc(p.png) + ')"><i></i></button>').join('') + '<span class="v26-sep-box" hidden></span></div>'
        + '<div class="v26-sep-side"><div class="v26-seg" role="radiogroup" aria-label="Fill the gap"><button type="button" role="radio" data-fill="own" aria-checked="' + (fill === 'own') + '">Fill from the picture</button><button type="button" role="radio" data-fill="ai" aria-checked="' + (fill === 'ai') + '"' + (gen === false || busy ? ' disabled' : '') + '>Fill with AI' + esc(money(gen)) + '</button></div>'
        + '<p class="v26-sep-note" role="status">' + esc(error || busy || (pic ? n ? n + (n === 1 ? ' thing' : ' things') + ' chosen' : pic.parts.length ? 'Choose what comes out' : 'Drag a box around what comes out' : '')) + '</p><button type="button" class="v-button primary" id="v26-sep-go"' + (busy || !n ? ' disabled' : '') + '>Separate' + (fill === 'ai' ? esc(money(gen)) : '') + '</button></div>';
      root.querySelectorAll('[data-fill]').forEach(b => b.onclick = async () => {
        fill = b.dataset.fill; if (fill !== 'ai' || gen) return draw(); /* the person's AI account is looked at only when AI is asked for */
        await work('Checking the price', async () => { gen = await ai(pic ? pic.width / pic.height : 9 / 16) || false; if (!gen) { fill = 'own'; throw Error('No picture model is connected. Add one in Settings, AI.'); } });
      }); root.querySelector('#v26-sep-go').onclick = go; const box = root.querySelector('.v26-sep-pic'), mark = root.querySelector('.v26-sep-box');
      box.onpointerdown = ev => {
        if (busy || !pic || ev.button) return; ev.preventDefault(); const r = box.getBoundingClientRect(), at = m => [Math.max(0, Math.min(1, (m.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (m.clientY - r.top) / r.height))], a = at(ev), hit = ev.target.closest('[data-part]'); let b = a; box.setPointerCapture(ev.pointerId);
        box.onpointermove = m => { b = at(m); const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]); mark.hidden = w < .02 && h < .02; mark.style.cssText = 'left:' + Math.min(a[0], b[0]) * 100 + '%;top:' + Math.min(a[1], b[1]) * 100 + '%;width:' + w * 100 + '%;height:' + h * 100 + '%'; };
        box.onpointerup = async () => { box.onpointermove = box.onpointerup = null; const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]); if (w < .02 && h < .02) { if (hit) pick(hit.dataset.part); return; } if (w < .03 || h < .02) { mark.hidden = true; return; } await work('Looking inside the box', async () => { const next = await cut('inside', asset.id, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), w, h]); pic = next; next.added.forEach(id => pick(id, true)); }); };
      };
      root.querySelectorAll('[data-part]').forEach(b => b.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(b.dataset.part); } });
    };
    /* something drawn inside a larger thing takes its place, and the other way round */
    const over = (a, b) => { const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? w * h / Math.min(a[2] * a[3], b[2] * b[3]) : 0; };
    function pick(id, quiet) { if (on.has(id) && !quiet) on.delete(id); else { const p = pic.parts.find(x => x.id === id); for (const x of pic.parts) if (on.has(x.id) && x.id !== id && x.own !== p.own && over(x.box, p.box) > .7) on.delete(x.id); on.add(id); } error = ''; draw(); }
    async function work(text, fn) { busy = text; error = ''; draw(); try { await fn(); } catch (e) { error = plain(e); } busy = ''; draw(); }
    const go = () => work('Separating', async () => {
      let made = null; if (fill === 'ai') { busy = 'Making the background'; draw(); const { jobId } = await window.native.gen('start', { quiet: true, kind: 'image', model: gen.model.id, prompt: WORDS, aspect: gen.aspect, count: 1, refs: [{ type: 'image', source: { media: await cut('mark', asset.id, [...on]) } }] }), r = await new Promise(res => waits.set(jobId, res)); if (r.status !== 'done' || !r.media?.length) throw Error(r.error || 'Stopped.'); made = r.media[0].id; busy = 'Separating'; draw(); }
      const r = await cut('cut', asset.id, [...on], made); if (!here()) return; S().closeModal(); done(r);
    });
    draw(); await work('Looking at the picture', async () => { pic = await cut('look', asset.id); if (pic.parts.length === 1) on.add(pic.parts[0].id); });
  };
})();
