'use strict';
/* 0.22: the story plan, main-process half: shots are looked up in the footage library and only the ones a chapter uses are imported. */
const M = require('../engines/story-v23.js');
const fail = m => { throw Object.assign(Error(m), { plain: true }); };
module.exports = deps => {
  const library = () => deps.areas?.().library, idsOf = chapters => [...new Set((chapters || []).flatMap(c => (c?.beats || []).flatMap(b => (b?.shots || []).map(x => x?.shot).filter(Boolean))))];
  async function find(ids, context, allowed) { const L = library(); if (!ids.length) return new Map(); if (!L?.shotsById) fail('The footage library is not available.'); const list = await L.shotsById(ids, await L.readable(context, allowed)); return new Map(ids.map((id, i) => [id, list[i]])); }
  return {
    handlers: {
      async save_story(args, context, editor, { allowed }) {
        const ids = idsOf(args.chapters), got = await find(ids, context, allowed), none = ids.filter(id => !got.get(id)); if (none.length) fail('These shots are not in the footage library: ' + none.slice(0, 10).join(', ') + '. Use ids from search_footage.');
        // what a shot shows is kept with the plan, so it can be read without the library
        const chapters = (args.chapters || []).map(c => ({ ...c, beats: (c.beats || []).map(b => ({ ...b, shots: (b.shots || []).map(x => x.shot && !x.text ? { ...x, text: got.get(x.shot).text } : x) })) }));
        return { data: await editor('save_story', { ...args, ...(args.chapters ? { chapters } : {}) }) };
      },
      async get_story(args, context, editor) {
        const { wait_for_approval: wait = 0, ...rest } = args, until = Date.now() + Math.min(50, wait) * 1000, approved = r => (r.chapters || []).filter(c => c.approved).length; let r = await editor('get_story', rest); const was = approved(r);
        while (wait && Date.now() < until && approved(r) <= was && r.chapters?.some(c => !c.approved)) { await new Promise(x => setTimeout(x, 1000)); r = await editor('get_story', rest); }
        return { data: r };
      },
      async build_chapter(args, context, editor, { allowed, assets }) {
        const need = await editor('_story_need', { project_id: args.project_id, chapter_id: args.chapter_id }), got = await find([...new Set(need.shots.map(x => x.shot).filter(Boolean))], context, allowed), media = {};
        const lost = need.shots.filter(x => x.shot && !got.get(x.shot)); if (lost.length) fail('These shots are no longer in the footage library: ' + [...new Set(lost.map(x => x.text || x.shot))].slice(0, 5).join(', ') + '. Index the folder again or choose others.');
        const files = new Map(); for (const g of got.values()) if (!files.has(g.file)) { const list = await assets([g.file], context.folders || []); files.set(g.file, list[0]); }
        for (const [id, g] of got) media[id] = { asset: files.get(g.file), start: g.start, end: g.end, best: g.best };
        return { data: await editor('_story_build', { ...args, media }) };
      }
    }, ipc: {}
  };
};
