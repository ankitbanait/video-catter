/* Round 4, Phase F (section 11): Report a problem. Opened from Help, Settings > About and every "Could not complete" message.
   The person chooses what goes in; "See what's included" lists every file; the .zip is written only where they save it. */
(() => {
  const S = () => window.nativeShell, E = () => globalThis.visorEditor;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plain = e => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  const size = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  let busy = false;
  const opt = (id, title, text, on, disabled) => '<label class="r5r-opt' + (disabled ? ' off' : '') + '"><input type="checkbox" id="' + id + '"' + (on && !disabled ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span><b>' + title + '</b><small>' + text + '</small></span></label>';

  async function open(o = {}) {
    if (busy) return; busy = true;
    try {
      const info = await native.reportInfo();
      const editor = !document.querySelector('#v-editor-screen')?.hidden && (E()?.get()?.clips?.length || 0) > 0;
      const fromError = o.from === 'error';
      const message = o.message ? 'What went wrong: ' + o.message + '\n\nWhat I was doing: ' : '';
      S().modal('Report a problem', '<div class="r5-report">'
        + '<label class="r5r-field">What happened?<textarea id="r5r-msg" rows="5" maxlength="5000" placeholder="What were you doing, and what went wrong?">' + esc(message) + '</textarea></label>'
        + '<fieldset class="r5r-include"><legend>Include</legend>'
        + opt('r5r-logs', 'Logs and system details', 'What the app did recently and any errors, plus your Mac model, macOS version and memory. No video, sound or text from your projects.', true)
        + opt('r5r-project', 'This project, without media', editor ? 'Clip timings, titles and settings, so the problem can be repeated. Your videos, pictures and sound are not included.' : 'Open a project in the editor to include it.', editor && fromError, !editor)
        + opt('r5r-shot', 'A picture of the window', info.screenshot ? 'As it looked just before this dialog opened. It may show project names or a frame of your video.' : 'Not available.', false, !info.screenshot)
        + opt('r5r-crash', 'Crash reports', info.crashes ? info.crashes + ' saved on this Mac after the app stopped unexpectedly.' : 'None saved.', info.crashes > 0, !info.crashes)
        + opt('r5r-hide', 'Hide file and folder names', 'Names like "Client interview.mp4" become file-1.mp4 everywhere in the report.', false)
        + '</fieldset>'
        + '<label class="r5r-field">Your email (optional)<input id="r5r-contact" type="email" maxlength="200" placeholder="So we can reply"></label>'
        + '<details id="r5r-see"><summary>See what’s included</summary><div id="r5r-list" class="v-small v-muted">Loading…</div></details>'
        + '<p class="v-small v-muted">Report ' + esc(info.id) + '. Nothing leaves this Mac ' + (info.canSend ? 'until you click Send.' : 'unless you share the file yourself.') + '</p>'
        + '<div class="v-row r5r-actions"><button class="v-button" id="r5r-cancel">Cancel</button><button class="v-button' + (info.canSend ? '' : ' primary') + '" id="r5r-save">Save as file…</button>' + (info.canSend ? '<button class="v-button primary" id="r5r-send">Send</button>' : '') + '</div></div>');
      const q = s => document.querySelector(s);
      const opts = () => ({ id: info.id, from: o.from || 'menu', message: q('#r5r-msg').value, contact: q('#r5r-contact').value, logs: q('#r5r-logs').checked, project: q('#r5r-project').checked,
        projectJson: q('#r5r-project').checked ? JSON.stringify(E().get()) : undefined, screenshot: q('#r5r-shot').checked, crashes: q('#r5r-crash').checked, hideNames: q('#r5r-hide').checked });
      const preview = async () => {
        if (!q('#r5r-see')?.open) return;
        const p = await native.reportPreview(opts()).catch(e => ({ error: plain(e) }));
        if (!q('#r5r-list')) return;
        q('#r5r-list').innerHTML = p.error ? esc(p.error) : '<ul class="r5r-files">' + p.files.map(f => '<li><span>' + esc(f.name) + '</span><span>' + size(f.size) + '</span></li>').join('') + '</ul><pre class="r5r-pre">' + esc(p.report) + '</pre>';
      };
      q('#r5r-see').addEventListener('toggle', preview);
      document.querySelectorAll('.r5-report input[type=checkbox]').forEach(b => b.addEventListener('change', preview));
      q('#r5r-cancel').onclick = () => S().closeModal();
      const done = (html, extra = '') => { const b = q('.r5-report'); if (b) b.innerHTML = html + '<div class="v-row r5r-actions"><button class="v-button' + (extra ? '' : ' primary') + '" id="r5r-close">Done</button>' + extra + '</div>'; q('#r5r-close')?.addEventListener('click', () => S().closeModal()); };
      const run = async (btn, fn) => { const label = btn.textContent; btn.disabled = true; btn.textContent = 'Working…'; try { await fn(); } catch (e) { S().notify(plain(e)); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } } };
      q('#r5r-save').onclick = e => run(e.currentTarget, async () => {
        const r = await native.reportSave(opts()); if (!r) return;
        done('<p><strong>Saved report ' + esc(r.id) + '.</strong></p><p class="v-muted">It is at ' + esc(r.path) + ', shown in Finder. Write email opens your mail app with the report number filled in' + (info.email ? ', addressed to ' + esc(info.email) : '') + '; drag the file into the message to attach it.</p>', '<button class="v-button primary" id="r5r-email">Write email</button>');
        q('#r5r-email')?.addEventListener('click', ev => run(ev.currentTarget, () => native.reportEmail()));
      });
      q('#r5r-send')?.addEventListener('click', e => run(e.currentTarget, async () => { const r = await native.reportSend(opts()); done('<p><strong>Sent. Your report number is ' + esc(r.id) + '.</strong></p><p class="v-muted">Quote it if you write to us about this problem.</p>'); }));
      setTimeout(() => q('#r5r-msg')?.focus(), 0);
    } catch (e) { S()?.notify('The report could not be prepared: ' + plain(e)); }
    finally { busy = false; }
  }
  globalThis.reportProblemR5 = open;
  // Any button with data-r5-report opens it; from an error message it carries that error.
  document.addEventListener('click', ev => { const b = ev.target.closest?.('[data-r5-report]'); if (!b) return; ev.preventDefault(); ev.stopPropagation(); open({ from: b.dataset.r5Report || 'menu', message: b.dataset.r5Msg || (b.dataset.r5Report === 'error' ? globalThis.lastErrorR5 : '') }); }, true);
})();
