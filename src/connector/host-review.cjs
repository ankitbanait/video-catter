'use strict';
/* 0.21: Review with AI, the main-process half.
   get_feedback gets a picture of the marked frames with the drawings on them, wait_for_feedback holds an assistant's
   call until Re-edit is pressed, and pair() draws one comment's before and after for the review window. */
const fs = require('node:fs/promises'), path = require('node:path'), { randomUUID } = require('node:crypto');
const R = require('../engines/review-v21.js');
const ID = /^[\w-]{1,80}$/, MAX_PICTURES = 6, WAIT = 45000;
module.exports = deps => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let chain = Promise.resolve(); const one = fn => { const r = chain.then(fn, fn); chain = r.catch(() => { }); return r; };
  const busy = async fn => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i < 60 && /A task is already running/.test(e?.message || '')) { await sleep(500); continue; } throw e; } } };
  const sharp = () => { const s = require('sharp'); s.cache(false); return s; };
  async function frame(state, t, speed, width, marks = []) {
    const file = path.join(deps.root, 'review-' + randomUUID() + '.png');
    try {
      await busy(() => deps.job(() => deps.exportProject(state, { format: 'Frame', resolution: '720p', time: Math.max(0, t) * (speed || 1), captions: 'Burn into video' }, async () => file)));
      const buf = await sharp()(file).resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).png().toBuffer(), { width: w, height: h } = await sharp()(buf).metadata();
      return { w, h, buf: marks.length ? await sharp()(buf).composite([{ input: Buffer.from(R.svg(marks, w, h)), left: 0, top: 0 }]).png().toBuffer() : buf };
    } finally { await fs.unlink(file).catch(() => { }); }
  }
  async function picture(projectId, comments, editor) {
    const list = comments.filter(c => c.marks?.length).slice(0, MAX_PICTURES); if (!list.length) return null;
    const { state, speed } = await editor('_state', { project_id: projectId, time: 0 }), cells = [];
    for (const c of list) cells.push({ ...await frame(state, c.at, speed, list.length > 2 ? 420 : 560, c.marks), n: comments.indexOf(c) + 1 });
    const gap = 6, cols = Math.min(3, cells.length), w = Math.max(...cells.map(c => c.w)), h = Math.max(...cells.map(c => c.h)), rows = Math.ceil(cells.length / cols);
    const label = n => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="112" height="26"><rect width="112" height="26" rx="4" fill="#000" fill-opacity=".75"/><text x="8" y="18" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#fff">Comment ${n}</text></svg>`);
    const layers = cells.flatMap((c, i) => { const left = (i % cols) * (w + gap), top = Math.floor(i / cols) * (h + gap); return [{ input: c.buf, left, top }, { input: label(c.n), left: left + 6, top: top + 6 }]; });
    const out = await sharp()({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 78 }).toBuffer();
    return { data: out.toString('base64'), mimeType: 'image/jpeg' };
  }
  async function comments(args, editor, next) {
    const r = await next(), data = r && r.data !== undefined ? r.data : r;
    let image = null; try { image = await one(() => picture(args.project_id, data.comments || [], editor)); } catch (e) { deps.log('review picture: ' + e.message); }
    if (!image) return { data };
    data.picture = 'The marked frames with the person\'s drawings in pink, numbered in the order of the comments.';
    return { text: JSON.stringify(data), image };
  }
  const handlers = {
    get_feedback: (args, ctx, editor, { next }) => comments(args, editor, next),
    wait_for_feedback: async (args, ctx, editor, { run }) => {
      const until = Date.now() + WAIT;
      for (;;) {
        const r = await editor('_review_take', { project_id: args.project_id });
        if (r.ready) return comments({ project_id: args.project_id }, editor, () => run('get_feedback', { project_id: args.project_id }));
        if (Date.now() >= until) return { data: { waiting: true, note: 'Nothing sent yet. Call wait_for_feedback again to keep waiting. After about ten minutes in total, stop and tell the person to write here when they have left comments.' } };
        await sleep(1000);
      }
    }
  };
  // one comment's before and after, for the window only (wish is called by the app's own page)
  const ipc = {
    pair: async (projectId, commentId) => {
      if (!ID.test(String(projectId)) || !ID.test(String(commentId))) throw Error('Unknown comment');
      const p = await deps.editor('_review_pair', { project_id: projectId, comment_id: commentId }); if (!p) return null;
      const url = async s => 'data:image/jpeg;base64,' + (await sharp()((await frame(s, p.at, p.speed, 420)).buf).jpeg({ quality: 80 }).toBuffer()).toString('base64');
      return one(async () => ({ before: await url(p.before), after: await url(p.after) }));
    }
  };
  return { handlers, ipc };
};
