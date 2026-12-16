'use strict';
// The editing memory: lessons, promotion to rules, feedback kept until learned, the edit log.
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-mem-'));
const { createMemory } = require('../src/engines/editing-memory.cjs');
(async () => {
  let M = createMemory({ dir });
  assert.ok(M.nudge(), 'an edit before the memory was read gets a reminder');
  assert.strictEqual(M.nudge(), null, 'only one reminder at a time');
  const first = M.read({});
  assert.ok(first.rules.length >= 10 && first.vibes.length === 9 && first.craft_guidelines.length >= 10 && first.tool_notes.length >= 8 && M.read({ vibe: 'travel' }).vibes.find(v => v.id === 'travel').recipe.pacing);
  assert.strictEqual(M.read({ vibe: 'Hype' }).vibes.filter(v => v.recipe).length, 1);
  assert.throws(() => M.read({ vibe: 'nope' }), /no vibe/);
  const a = M.addLesson({ rule: 'Use the person\'s own music pack before built-in tracks', what_happened: 'used app sounds' });
  assert.strictEqual(a.result, 'saved');
  const b = M.addLesson({ rule: 'Use the person\'s own music pack before any built-in tracks', what_happened: 'again' });
  assert.strictEqual(b.lesson_id, a.lesson_id); assert.strictEqual(b.result, 'saved and made a rule');
  assert.ok(M.read({}).rules.some(r => /own music pack/.test(r.rule)));
  const c = M.addLesson({ rule: 'Reels are 30 to 35 seconds long', standing: true, scope: 'hype' });
  assert.strictEqual(c.result, 'saved and made a rule');
  assert.ok(!M.read({ vibe: 'comedy' }).rules.some(r => /30 to 35/.test(r.rule)), 'a rule for one vibe is left out for another');
  M.noteFeedback({ project_id: 'p1', project: 'X', comment_id: 'c1', text: 'This text can go up' });
  M.noteFeedback({ project_id: 'p1', project: 'X', comment_id: 'c1', text: 'This text can go up' });
  const fb = M.read({}).feedback_to_learn_from; assert.strictEqual(fb.length, 1);
  M.addLesson({ rule: 'Keep headline text in the upper third of the frame', feedback_ids: [fb[0].feedback_id] });
  assert.ok(!M.read({}).feedback_to_learn_from);
  M.noteFeedback({ project_id: 'p1', comment_id: 'c2', text: 'Remove this one clip' });
  M.update({ action: 'dismiss_feedback', feedback_ids: [M.read({}).feedback_to_learn_from[0].feedback_id] });
  assert.ok(!M.read({}).feedback_to_learn_from);
  assert.throws(() => M.logEdit({ project_id: 'p1' }), /Give vibe/);
  M.logEdit({ project_id: 'p1', project: 'X', vibe: 'hype', secondary_vibe: 'comedy', why: 'fast action' });
  M.logEdit({ project_id: 'p1', reaction: 'liked it', length_seconds: 32.5 });
  const mine = M.read({ project_id: 'p1' }); assert.strictEqual(mine.recent_edits.length, 1); assert.strictEqual(mine.this_project.reaction, 'liked it');
  M.update({ action: 'add_preference', text: 'Natural colour' });
  const rid = M.read({}).rules[0].id; M.update({ action: 'retire', id: rid, text: 'person said so' });
  assert.ok(!M.read({}).rules.some(r => r.id === rid)); M.update({ action: 'restore', id: rid }); assert.ok(M.read({}).rules.some(r => r.id === rid));
  M.update({ action: 'edit_recipe', vibe: 'hype', part: 'colour', text: 'Natural, no look.' });
  // a second start reads the same file
  M = createMemory({ dir }); const again = M.read({ vibe: 'hype' });
  assert.strictEqual(again.vibes.find(v => v.id === 'hype').recipe.colour, 'Natural, no look.'); assert.strictEqual(again.preferences.length, 1);
  assert.ok(/Natural colour/.test(M.digest())); assert.ok(/## Lessons/.test(fs.readFileSync(path.join(dir, 'Editing rule book.md'), 'utf8')));
  // reading the vibe from a project's numbers
  const editor = async (name) => name === 'get_project' ? { name: 'X', duration: 30, clips: [1, 2] } : name === 'footage_report' ? { files: Array.from({ length: 8 }, (_, i) => ({ kind: 'video', duration: 9, fps: 30, shake: { score: 48 }, silent_percent: 10, shot_changes: 1 })) } : { duration: 30, lines: [] };
  const v = await M.execute('read_vibe', { project_id: 'p1' }, editor);
  assert.strictEqual(v.suggestion.vibe, 'hype'); assert.strictEqual(v.already_chosen_for_this_project.vibe, 'hype');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('editing memory: ok');
})().catch(e => { console.error(e); process.exit(1); });
