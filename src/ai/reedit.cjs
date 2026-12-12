'use strict';
// 0.17 (plan section 7): Re-edit. The open Feedback comments on a project go to the AI service the person connected
// (their own key, Settings > AI and tools). The AI changes the same project with the editor's own commands (the
// connector's tools, run through the same host and checks), as one pass, and answers each comment.
// Nothing here can create, delete, import from disk or render: only edits to this one project, and looking at it.

const BLOCKED = new Set(['list_projects', 'create_draft', 'duplicate_project', 'import_media', 'delete_project', 'render', 'render_project', 'list_media', 'list_renders', 'cancel_render', 'export_project', 'cut_out_person', 'add_tracking_blur', 'set_clip_lut', 'replace_clip', 'add_camera', 'save_plan', 'add_generated_image', 'set_shot', 'reply_to_note', 'render_status', 'save_text_kit', 'get_feedback', 'reply_to_feedback', 'generate_media']);
const MAX_TURNS = 30, MAX_CALLS = 80;

const SYSTEM = `You are the editor inside Video Catter, a desktop video editor. The person watched their video and left comments pinned to moments (seconds on the edited timeline, some with a drawing on the frame). Apply every open comment to the project with the tools, then answer each comment with reply_to_comment: one plain sentence about what you changed, or why you could not. Rules:
- Edit only the project you are given, in place. Never start over unless a comment asks for it.
- Read the project first (get_project), and look at the moments the comments are about (get_frames with those times) before and after changing them.
- Make the smallest change that does what the comment asks. Keep everything else exactly as it is.
- Times you send are seconds on the edited timeline, the same as the comment times.
- When a comment is unclear or impossible, do nothing for it and say so in the reply.
- When everything is answered, call finish with a one-line summary.`;

function createReEdit({ aiAdapter, execute, catalog, log = () => { } }) {
  let active = null;
  const toolList = () => catalog.tools.filter(t => !BLOCKED.has(t.name) && !/style|review_note|publish_version|render_shot|render_film|snapshot_restore/.test(t.name) && (t.permission === 'read' || t.permission === 'edit'))
    .map(t => ({ name: t.name, description: t.description, inputSchema: stripRequestId(t.inputSchema) }));
  const stripRequestId = s => { const p = { ...(s.properties || {}) }; delete p.request_id; return { ...s, properties: p }; };
  const LOCAL = [
    { name: 'reply_to_comment', description: 'Answers one comment. done true when the change was made.', inputSchema: { type: 'object', properties: { comment_id: { type: 'string' }, reply: { type: 'string', maxLength: 400 }, done: { type: 'boolean' } }, required: ['comment_id', 'reply'] } },
    { name: 'finish', description: 'Ends the pass.', inputSchema: { type: 'object', properties: { summary: { type: 'string', maxLength: 300 } }, required: ['summary'] } }
  ];

  async function run({ projectId, comments, duration }, onStep = () => { }) {
    if (active) throw Error('Re-edit is already running.');
    if (typeof projectId !== 'string' || !/^[\w-]{1,80}$/.test(projectId)) throw Error('Invalid project');
    const list = (Array.isArray(comments) ? comments : []).slice(0, 60).map(c => ({ comment_id: String(c.id || '').slice(0, 40), at: Math.round((+c.t || 0) * 100) / 100, ...(c.end != null ? { until: Math.round(+c.end * 100) / 100 } : {}), text: String(c.text || '').slice(0, 1000), has_drawing: !!c.drawing })).filter(c => c.comment_id && c.text);
    if (!list.length) throw Error('There are no open comments.');
    const a = aiAdapter(); // throws a plain message when no key or model is set
    const controller = new AbortController(); active = { controller, projectId };
    const replies = {}; let summary = '', calls = 0, edits = 0;
    const tools = [...toolList(), ...LOCAL], names = new Set(tools.map(t => t.name));
    try {
      const convo = a.client.start({ system: SYSTEM, tools, prompt: `Project id: ${projectId}. Length: ${Math.round((+duration || 0) * 100) / 100} s.\nOpen comments:\n${JSON.stringify(list, null, 1)}`, signal: controller.signal });
      let results = null;
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        const r = await convo.next(results);
        if (r.stop === 'refused') throw Error(a.service.company + ' declined this request.');
        if (!r.calls.length) break;
        results = [];
        for (const call of r.calls) {
          if (++calls > MAX_CALLS) throw Error('The AI made too many changes in one pass. Nothing more was changed; undo the pass if it went wrong.');
          if (!names.has(call.name)) { results.push({ id: call.id, name: call.name, text: 'That tool is not available here.', isError: true }); continue; }
          if (call.name === 'reply_to_comment') { const id = String(call.args?.comment_id || ''); if (list.some(c => c.comment_id === id)) { replies[id] = { reply: String(call.args.reply || '').slice(0, 400), done: call.args.done !== false }; onStep({ reply: id }); } results.push({ id: call.id, name: call.name, text: 'Saved.', isError: false }); continue; }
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
      log('re-edit: ' + calls + ' calls, ' + edits + ' edits');
      return { replies, summary, edits, service: a.service.company, model: a.model };
    } finally { active = null; }
  }
  return { run, cancel() { if (active) { active.controller.abort(); return true; } return false; }, busy: () => !!active, BLOCKED };
}
module.exports = { createReEdit, SYSTEM };
