'use strict';
// 0.17 (plan section 7): Re-edit. The open Feedback comments on a project go to the AI service the person connected
// (their own key, Settings > AI and tools). The AI changes the same project with the editor's own commands (the
// connector's tools, run through the same host and checks), as one pass, and answers each comment.
// Nothing here can create, delete, import from disk or render: only edits to this one project, and looking at it.

const BLOCKED = new Set(['list_projects', 'create_draft', 'duplicate_project', 'import_media', 'delete_project', 'render', 'render_project', 'list_media', 'list_renders', 'cancel_render', 'export_project', 'cut_out_person', 'add_tracking_blur', 'set_clip_lut', 'replace_clip', 'add_camera', 'save_plan', 'add_generated_image', 'set_shot', 'reply_to_note', 'render_status', 'save_text_kit', 'get_feedback', 'reply_to_feedback', 'wait_for_feedback', 'generate_media']);
const MAX_TURNS = 30, MAX_CALLS = 80, MAX_TOKENS = 600000 /* 0.19: spending cap per pass, input and output together */;
/* 0.19: only the tools the comments need are sent (they are most of every request). A comment that matches no group
   sends them all, so nothing a comment asks for is missing. */
const CORE = ['get_project', 'get_frames', 'remove_ranges', 'delete_clips', 'split_clip', 'reorder_clips', 'set_clip', 'update_elements', 'remove_element', 'apply_edits', 'undo_last_edit', 'check_project'];
const GROUPS = [
  [/\b(text|title|font|heading|icon|emoji|sticker|label|bold|italic|size|bigger|smaller|word|name|lower third)/i, ['add_title', 'add_text', 'add_icon', 'list_presets', 'list_fonts', 'list_text_kits', 'add_text_kit']],
  [/\b(caption|subtitle|spell|typo|wrong word|misspel)/i, ['set_captions', 'fix_captions', 'set_caption_timing', 'get_transcript']],
  [/\b(music|song|sound|sfx|audio|volume|loud|quiet|louder|softer|voice|beat|whoosh|mute|noise|hear)/i, ['set_music', 'add_audio_clip', 'set_audio_clip', 'set_mix', 'list_sounds', 'search_sounds', 'add_sound', 'add_sound_effects', 'list_voices', 'add_voiceover', 'find_beats', 'cut_to_beats']],
  [/\b(pause|silence|silent|um+|uh+|filler|says?|said|sentence|line|cut|remove|delete|shorter|too long|trim|repeat|mistake|drop|skip|tighten)/i, ['get_transcript', 'remove_pauses', 'cut_by_transcript', 'find_best_section']],
  [/\b(zoom|effect|blur|mask|overlay|transition|speed|slow|fast|freeze|crop|frame|animate|fade|colou?r|grade|bright|dark|shake|pan|canvas|aspect|vertical|horizontal|square|look|position|move|left|right|top|bottom|center|centre|bigger|smaller)/i, ['add_effect', 'set_effect', 'add_mask', 'set_mask', 'add_overlay', 'set_overlay', 'set_keyframes', 'clear_keyframes', 'set_layer_keyframes', 'set_transitions', 'set_clip_speed', 'freeze_frame', 'set_canvas', 'list_options']],
  [/\b(b-?roll|insert|replace|clip|shot|footage|swap|order|before|after|start|end|intro|outro|first|last)/i, ['insert_clip', 'set_clips', 'build_timeline', 'footage_report', 'get_selection']],
  [/\b(note|snapshot|restore|version|go back|undo)/i, ['get_notes', 'answer_note', 'add_note', 'save_snapshot', 'list_snapshots', 'restore_snapshot']]
];
const VISUAL = /\b(look|see|seen|colou?r|bright|dark|blur|position|frame|crop|zoom|font|size|bigger|smaller|left|right|top|bottom|cent(er|re)|overlap|cover|hidden|visible|ugly|style)/i;
function toolsFor(list, all) {
  const want = new Set(CORE); let unmatched = false;
  for (const c of list) { const hits = GROUPS.filter(([re]) => re.test(c.text)); if (c.has_drawing) hits.push(GROUPS[4]); if (!hits.length) unmatched = true; for (const [, names] of hits) names.forEach(n => want.add(n)); }
  return unmatched ? all : all.filter(t => want.has(t.name));
}

const SYSTEM = `You are the editor inside Video Catter, a desktop video editor. The person watched their video and left comments pinned to moments (seconds on the edited timeline, some with a drawing on the frame). Apply every open comment to the project with the tools and answer each with reply_to_comment: one plain sentence about what you changed, or why you could not. Rules:
- Work through the comments one at a time: make the changes for one comment, answer it, then start the next. The person can keep or undo each answer's change on its own.
- "This" or "here" in a comment means what its drawing marks: marks gives the place in percent of the frame and the element ids under it, on_screen lists the texts showing then, clip is the footage. An arrow starts at the thing meant and ends where it should go. The picture shows the marked frames.
- earlier_try says what was done last time and what is still wrong: do something different.
- Edit only the project you are given, in place. Never start over unless a comment asks for it.
- The project as it is now is in the first message: do not read it again before your first change. Read it again (get_project) only to check a change.
- Look at frames (get_frames) only for comments about how something looks or that have a drawing, and only at those moments.
- Make the smallest change that does what the comment asks. Keep everything else exactly as it is.
- Times you send are seconds on the edited timeline, the same as the comment times.
- When a comment is unclear or impossible, do nothing for it and say so in the reply.
- When everything is answered, call finish with a one-line summary.`;

function createReEdit({ aiAdapter, execute, catalog, memory = () => '', log = () => { } }) {
  let active = null;
  const toolList = () => catalog.tools.filter(t => !BLOCKED.has(t.name) && !/style|review_note|publish_version|render_shot|render_film|snapshot_restore/.test(t.name) && (t.permission === 'read' || t.permission === 'edit'))
    .map(t => ({ name: t.name, description: t.description, inputSchema: stripRequestId(t.inputSchema) }));
  const stripRequestId = s => { const p = { ...(s.properties || {}) }; delete p.request_id; return { ...s, properties: p }; };
  const LOCAL = [
    { name: 'reply_to_comment', description: 'Answers one comment. done true when the change was made.', inputSchema: { type: 'object', properties: { comment_id: { type: 'string' }, reply: { type: 'string', maxLength: 400 }, done: { type: 'boolean' } }, required: ['comment_id', 'reply'] } },
    { name: 'finish', description: 'Ends the pass.', inputSchema: { type: 'object', properties: { summary: { type: 'string', maxLength: 300 } }, required: ['summary'] } }
  ];

  /* 0.21: mode { system, task, all, brief }: a first cut or a repair round has its own instructions and every tool */
  async function run({ projectId, comments, duration, mode = null }, onStep = () => { }) {
    if (active) throw Error('Re-edit is already running.');
    if (typeof projectId !== 'string' || !/^[\w-]{1,80}$/.test(projectId)) throw Error('Invalid project');
    const list = (Array.isArray(comments) ? comments : []).slice(0, 60).map(c => ({ comment_id: String(c.id || '').slice(0, 40), at: Math.round((+c.t || 0) * 100) / 100, ...(c.end != null ? { until: Math.round(+c.end * 100) / 100 } : {}), text: String(c.text || '').slice(0, 1000), has_drawing: !!c.drawing })).filter(c => c.comment_id && c.text);
    if (!list.length) throw Error('There are no open comments.');
    let picture = null; try { const f = await execute('get_feedback', { project_id: projectId }, { folders: [] }), d = f.data || JSON.parse(f.text || '{}'), by = new Map((d.comments || []).map(c => [c.comment_id, c])); list.forEach((c, i) => { if (by.has(c.comment_id)) list[i] = { ...by.get(c.comment_id), has_drawing: c.has_drawing }; }); picture = f.image || null; } catch { } // 0.21: what each drawing marks, and a picture of it
    const a = aiAdapter(); // throws a plain message when no key or model is set
    const controller = new AbortController(); active = { controller, projectId };
    const replies = {}, usage = { input: 0, output: 0 }; let summary = '', calls = 0, edits = 0, stopped = null;
    const tools = [...(mode?.all ? toolList() : toolsFor(list, toolList())), ...LOCAL], names = new Set(tools.map(t => t.name));
    let project = ''; try { const p = await execute('get_project', { project_id: projectId }, { folders: [] }); project = typeof p.text === 'string' ? p.text : JSON.stringify(p.data ?? {}); } catch { }
    let remembered = ''; try { remembered = (mode?.brief ?? memory()) || ''; } catch { }
    const maxTurns = mode ? 70 : MAX_TURNS, maxCalls = mode ? 200 : MAX_CALLS;
    try {
      const convo = a.client.start({ system: mode?.system || SYSTEM, tools, /* 0.20 (prompting review): the project and the house brief first, the comments and the task last */ prompt: (project ? `<project id="${projectId}">\n${project.slice(0, 40000)}\n</project>\n\n` : '') + (remembered ? remembered.trim() + '\n\n' : '') + `<open_comments>\n${JSON.stringify(list, null, 1)}\n</open_comments>\n\nProject id: ${projectId}. Length: ${Math.round((+duration || 0) * 100) / 100} s. ${mode?.task ? mode.task + ' When you are done, answer each open comment with reply_to_comment in one sentence and call finish.' : 'Apply each open comment to the project, then answer each one in a sentence saying what you changed.'}`, images: picture ? [picture] : [], signal: controller.signal });
      let results = null;
      for (let turn = 0; turn < maxTurns; turn++) {
        if (usage.input + usage.output >= MAX_TOKENS) { stopped = 'budget'; break; }
        const r = await convo.next(results); usage.input += r.usage?.input || 0; usage.output += r.usage?.output || 0;
        if (r.stop === 'refused') throw Error(a.service.company + ' declined this request.');
        if (!r.calls.length) break;
        results = [];
        for (const call of r.calls) {
          if (++calls > maxCalls) throw Error('The AI made too many changes in one pass. Nothing more was changed; undo the pass if it went wrong.');
          if (!names.has(call.name)) { results.push({ id: call.id, name: call.name, text: 'That tool is not available here.', isError: true }); continue; }
          if (call.name === 'reply_to_comment') { const id = String(call.args?.comment_id || ''); if (list.some(c => c.comment_id === id)) { replies[id] = { reply: String(call.args.reply || '').slice(0, 400), done: call.args.done !== false }; try { await execute('reply_to_feedback', { project_id: projectId, comment_id: id, reply: replies[id].reply || 'Done.', done: replies[id].done }, { folders: [] }); } catch (e) { log('re-edit reply: ' + (e?.message || e)); } onStep({ reply: id }); } results.push({ id: call.id, name: call.name, text: 'Saved.', isError: false }); continue; }
          if (call.name === 'finish') { summary = String(call.args?.summary || '').slice(0, 300); results.push({ id: call.id, name: call.name, text: 'Done.', isError: false }); continue; }
          const args = { ...(call.args || {}) }; if ('project_id' in (catalog.tools.find(t => t.name === call.name)?.inputSchema.properties || {})) args.project_id = projectId;
          const c = catalog.check(call.name, args);
          if (c.problem) { results.push({ id: call.id, name: call.name, text: 'Not done: ' + c.problem, isError: true }); continue; }
          onStep({ tool: call.name });
          try { const out = await execute(call.name, args, { folders: [] }); if (c.tool.permission === 'edit') edits++; results.push({ id: call.id, name: call.name, text: typeof out.text === 'string' ? out.text : JSON.stringify(out.data ?? {}).slice(0, 20000), isError: false, ...(out.image ? { image: out.image } : {}) }); }
          catch (e) { results.push({ id: call.id, name: call.name, text: 'Not done: ' + String(e?.message || e).replace(/^Error: /, '').slice(0, 400), isError: true }); }
        }
        if (summary) break;
      }
      log('re-edit: ' + calls + ' calls, ' + edits + ' edits, ' + tools.length + ' tools, ' + usage.input + ' in, ' + usage.output + ' out');
      if (stopped === 'budget') summary = 'Stopped at the spending cap of about ' + Math.round(MAX_TOKENS / 1000) + ',000 tokens. The changes made so far are kept.';
      return { replies, summary, edits, stopped, usage, tools: tools.length, service: a.service.company, model: a.model };
    } finally { active = null; }
  }
  /* the connector tools a set of comments needs, for an engine that brings its own loop (Claude Code) */
  const needed = (comments, all = false) => all ? [...toolList().map(t => t.name), 'get_feedback', 'reply_to_feedback'] : [...toolsFor(comments.map(c => ({ text: String(c.text || ''), has_drawing: !!c.drawing })), toolList()).map(t => t.name), 'get_feedback', 'reply_to_feedback'];
  return { run, needed, cancel() { if (active) { active.controller.abort(); return true; } return false; }, busy: () => !!active, BLOCKED };
}
module.exports = { createReEdit, SYSTEM, toolsFor, MAX_TOKENS };
