/* 0.19 Generate outside the editor: the Styles studio ("Generate" beside "Add pictures") and the assistant connector
   (generate_media with kind image or video) use the same Generate host and the person's own Magnific or Higgsfield account. */
(() => {
  'use strict';
  if (new URLSearchParams(location.search).has('render')) return;
  const q = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '').replace(/^Error: /, '');
  const S = () => window.nativeShell;
  const waiters = new Map();
  native.onGen?.(e => { if (e?.type !== 'job') return; const w = waiters.get(e.job.id); if (w && ['done', 'failed', 'stopped'].includes(e.job.status)) { waiters.delete(e.job.id); w(e.job); } });
  const waitFor = id => new Promise(res => waiters.set(id, res));
  const money = (n, unit) => n == null ? '' : unit === 'usd' ? '$' + Number(n).toFixed(2) : Math.round(n).toLocaleString('en-US') + ' credits';

  // ---- Styles: make one picture and hand back its file for the style job ----
  window.generateStyleV19 = async () => {
    let st; try { st = await native.gen('state'); } catch (e) { S()?.notify?.(plain(e)); return null; }
    const models = st.models.filter(m => m.kind === 'image' && m.available);
    if (!models.length) { window.toolsV17?.needTool?.('Connect Magnific or Higgsfield in Settings > AI and tools to make pictures.'); return null; }
    const def = models.find(m => m.id === st.defaults.image) || models[0];
    return new Promise(resolve => {
      let done = false; const finish = v => { if (done) return; done = true; resolve(v); };
      S().modal('Generate a picture', '<label class="g19-field">Describe the picture<textarea id="g19s-prompt" rows="4" maxlength="4000"></textarea></label>'
        + '<div class="g19-row"><label class="g19-field">Model<select class="v-select" id="g19s-model">' + models.map(m => '<option value="' + esc(m.id) + '"' + (m.id === def.id ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') + '</select></label>'
        + '<label class="g19-field">Shape<select class="v-select" id="g19s-aspect"></select></label></div>'
        + '<p class="j-error" id="g19s-error" role="alert" hidden></p><div class="v-row"><button class="v-button primary" id="g19s-go">Generate</button><button class="v-button" id="g19s-close">Cancel</button></div>');
      const err = t => { const n = q('#g19s-error'); n.textContent = t || ''; n.hidden = !t; };
      const req = () => ({ kind: 'image', model: q('#g19s-model').value, prompt: q('#g19s-prompt').value, aspect: q('#g19s-aspect').value, count: 1 });
      const shapes = () => { const m = models.find(x => x.id === q('#g19s-model').value); q('#g19s-aspect').innerHTML = m.aspects.map(a => '<option>' + esc(a) + '</option>').join(''); };
      let t; const price = () => { clearTimeout(t); t = setTimeout(async () => { const b = q('#g19s-go'); if (!b || !q('#g19s-prompt').value.trim()) { if (b) b.textContent = 'Generate'; return; } try { const e = await native.gen('estimate', req()); b.textContent = 'Generate' + (e.amount != null ? ' · ' + (e.exact ? '' : 'from ') + money(e.amount, e.unit) : ''); } catch { b.textContent = 'Generate'; } }, 400); };
      shapes(); q('#g19s-model').onchange = () => { shapes(); price(); }; q('#g19s-prompt').oninput = price;
      q('#g19s-close').onclick = () => { S().closeModal(); finish(null); };
      q('#g19s-go').onclick = async () => {
        const b = q('#g19s-go'); b.disabled = true; err('');
        try {
          const { jobId } = await native.gen('start', { ...req(), quiet: true }); b.textContent = 'Making the picture…';
          const job = await waitFor(jobId);
          if (job.status !== 'done' || !job.media?.length) throw Error(job.error || 'Stopped.');
          const file = await native.styles('useGenerated', job.media[0].id);
          S().closeModal(); finish(file);
        } catch (e) { err(plain(e)); b.disabled = false; price(); }
      };
      new MutationObserver((_, o) => { const ov = document.getElementById('v-overlay'); if (ov?.hidden) { o.disconnect(); finish(null); } }).observe(document.getElementById('v-overlay') || document.body, { attributes: true, attributeFilter: ['hidden'] });
    });
  };

  // ---- assistant connector: pictures and video go through Generate (sound and music stay on the 0.17 path) ----
  const C = window.cmdV17, old = C?.commands?.generate_media;
  if (C && old) {
    C.commands.generate_media = async a => {
      if (a.kind !== 'image' && a.kind !== 'video') return old(a);
      const p = C.project(a.project_id);
      const st = await native.gen('state');
      const model = st.models.find(m => m.id === a.model && m.kind === a.kind && m.available) || st.models.find(m => m.id === st.defaults[a.kind] && m.available) || st.models.find(m => m.kind === a.kind && m.available);
      if (!model) { const m = 'Connect Magnific or Higgsfield in Settings > AI and tools to make ' + (a.kind === 'image' ? 'pictures.' : 'video.'); window.toolsV17?.needTool?.(m); throw Error(m); }
      const { jobId } = await native.gen('start', { kind: a.kind, model: model.id, prompt: a.prompt, aspect: a.aspect, duration: a.seconds, via: a.provider, projectId: p.id, /* 0.21 */ ...(a.resolution ? { resolution: a.resolution } : {}) });
      const job = await waitFor(jobId);
      if (job.status !== 'done') throw Error(job.error || 'The run was stopped.');
      return C.edit(p.id, 'Generated media added', s => { const ids = []; for (const m of job.media) { if (!s.assets.some(x => x.id === m.id)) s.assets.push(m); ids.push(m.id); } /* 0.21: the size made is said, and a picture smaller than the frame it will fill is flagged with how to get a larger one */
        const sizes = job.media.filter(m => m.width > 0).map(m => m.width + 'x' + m.height), [rw, rh] = String(s.ratio || '').split('/').map(Number), tall = rw && rh && rh > rw, need = tall ? 1080 : 1920, m0 = job.media.find(m => m.width > 0);
        const small = a.kind === 'image' && m0 && Math.max(m0.width, m0.height) < need * .95 && (model.resolutions || []).length > 1;
        return { provider: job.via, model: job.model, asset_ids: ids, ...(sizes.length ? { size: sizes.join(', ') } : {}), ...(small ? { small: 'This is smaller than the frame (it will look soft full screen). Ask again with resolution ' + (model.resolutions.find(x => /2k/i.test(x)) || model.resolutions[1]) + ' for a full-frame picture.' } : {}), note: 'The files are in the project media. Place them with insert_clip or add_overlay (asset_id).' }; });
    };
  }
})();
