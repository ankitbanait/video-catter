'use strict';
// Round 4, Phase J: the API route of a style job (the app asks the chosen AI service for the plan, and later for changes
// from review notes), with a stand-in AI service. Needs dist-styles/ (node tools/build_styles.cjs).
// Run: node tools/styles_api_test.cjs
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { createStylesHost } = require('../src/styles/host.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const DIST = path.join(__dirname, '..', 'dist-styles');

// A stand-in AI service: answers each turn from a list, and records what it was sent.
function fakeService(turns) {
  const seen = { system: '', prompt: '', results: [], tools: [] };
  const adapter = () => ({
    service: { company: 'TestAI' }, model: 'test-1',
    client: { start({ system, tools, prompt }) { seen.system = system; seen.prompt = prompt; seen.tools = tools.map(t => t.name); let k = 0; return { async next(results) { if (results) seen.results.push(results); const t = turns[k++]; if (!t) throw Error('no more turns'); return t; } }; } }
  });
  return { adapter, seen };
}
const call = args => ({ calls: [{ id: 'c' + Math.random().toString(36).slice(2, 6), name: 'save_plan', args }], usage: { input: 900, output: 300 }, stop: 'tool' });

(async () => {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'vv-styles-api-'));
  const server = http.createServer(async (req, res) => { const f = path.join(DIST, decodeURIComponent(req.url.slice(1))); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.end(await fsp.readFile(f)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const feed = 'http://127.0.0.1:' + server.address().port + '/styles-manifest.json';
  try {
    const script = 'Bees dance to share directions. The angle of the dance points to the flowers. The length of the waggle tells the distance. Other bees follow the map straight to the food.';
    const good = { title: 'The bee dance', look: 'engraving', shots: [
      { line: 'Bees dance to share directions.', word: 'DANCE' },
      { line: 'The angle of the dance points to the flowers.', word: 'ANGLE' },
      { line: 'The length of the waggle tells the distance.', word: 'LENGTH' },
      { line: 'Other bees follow the map straight to the food.', word: 'FOOD' }] };
    const svc = fakeService([call({ shots: [{ line: 'only one', word: 'ONE' }] }), call(good)]);
    let adapter = svc.adapter;
    const host = createStylesHost({ dir: path.join(home, 'styles'), feed, BrowserWindow: null, ffmpeg: 'ffmpeg', fontsDir: home, aiAdapter: () => adapter(), allowed: async () => { throw Error('no'); } });
    await host.packs.install('paper-collage');

    // planning: the first answer is refused with a reason, the second is saved
    const job = await host.start({ style: 'paper-collage', name: 'Bees', answers: { ai: 'api', script, length: 20, narration: 'none' } });
    const planned = await host.plan(job.id);
    ok(planned.state === 'plan ready' && planned.plan.shots.length === 4 && planned.plan_approved === false, 'API plan saved after a refused first try, waiting for approval');
    ok(/2 to 30 shots/.test(svc.seen.results[0]?.[0]?.text || '') && svc.seen.results[0][0].isError, 'the refused plan went back to the service with the reason (' + (svc.seen.results[0]?.[0]?.text || '').slice(0, 60) + '...)');
    ok(/Paper collage|cut-out|collage/i.test(svc.seen.system) && svc.seen.tools.join() === 'save_plan', 'the service gets STYLE.md and only the save_plan tool');
    ok(svc.seen.prompt.includes(script), 'the script goes to the service word for word');
    ok(/TestAI \(test-1\), 900 \+ 300 tokens/.test(planned.log.at(-1).text), 'the job log names the service, model and tokens');

    // nothing is rendered before approval
    ok(await host.render(job.id).then(() => false, e => /approv/i.test(e.message)), 'render refused before the plan is approved');

    // a refusal from the service reads plainly
    adapter = fakeService([{ calls: [], stop: 'refused', usage: {} }]).adapter;
    const j2 = await host.start({ style: 'paper-collage', answers: { ai: 'api', topic: 'something', length: 20, narration: 'none' } });
    ok(await host.plan(j2.id).then(() => false, e => /TestAI declined/.test(e.message)), 'a refusal from the service is a plain message');

    // revise: open notes go to the service with the plan; only the asked-for shot changes; each note gets the reply
    await host.approvePlan(job.id);
    const ids = planned.plan.shots.map(s => s.id);
    { // stand in for a published version 1 (rendering needs the app's window)
      const j = await host.get(job.id); // the job the host holds
      j.versions.push({ n: 1, created: new Date().toISOString(), summary: 'test', shots: j.plan.shots, changed: ids, duration: 20 }); j.state = 'review';
    }
    const note = await host.addNote(job.id, { text: 'Use WAGGLE instead of LENGTH.', shot: ids[2], time: 6 });
    const changed = { ...planned.plan, shots: planned.plan.shots.map((s, i) => i === 2 ? { ...s, word: 'WAGGLE' } : s), replies: [{ note_id: note.id, reply: 'Shot 3 now says WAGGLE.' }] };
    const rsvc = fakeService([call(changed)]); adapter = rsvc.adapter;
    const err = await host.revise(job.id).then(() => null, e => e); // the render step needs the app's window, so it stops there in this test
    const after = await host.get(job.id);
    ok(rsvc.seen.prompt.includes('Use WAGGLE instead of LENGTH.') && rsvc.seen.prompt.includes(ids[2]), 'revise: the note and the current plan go to the service');
    ok(after.plan.shots.map(s => s.id).join() === ids.join() && after.plan.shots[2].word === 'WAGGLE' && after.plan.shots[1].word === 'ANGLE', 'revise: shot ids kept, only the noted shot changed');
    const n = after.notes.find(x => x.id === note.id);
    ok(n.status === 'answered' && n.replies[0].from === 'TestAI' && n.replies[0].text === 'Shot 3 now says WAGGLE.', 'revise: the note is answered with the service\'s reply');
    ok(err && after.plan_approved === true, 'revise: then goes on to render (stops here without the app window: ' + (err && err.message.slice(0, 50)) + ')');

    // revise is only for the API route
    const j3 = await host.start({ style: 'paper-collage', answers: { ai: 'assistant', topic: 'x', length: 20 } });
    (await host.get(j3.id)).versions.push({ n: 1, shots: [], changed: [] }); await host.addNote(j3.id, { text: 'x' });
    ok(await host.revise(j3.id).then(() => false, e => /assistant answers the notes/.test(e.message)), 'assistant route: revise tells the person to ask their assistant');
    { // 0.19.1: rename and copy a film: the copy has its own folder and paths, and no link to an editor project
      const src = await host.get(job.id); src.projectId = 'p1'; src.note_path = path.join(home, 'styles', 'jobs', job.id, 'film.mp4');
      await host.rename(job.id, '  My   film  '); ok((await host.get(job.id)).name === 'My film', 'a film can be renamed');
      ok(await host.rename(job.id, ' ').then(() => false, () => true), 'an empty name is refused');
      const cid = await host.duplicate(job.id), c = await host.get(cid);
      ok(cid !== job.id && c.id === cid && c.name === 'My film copy' && c.projectId === null, 'a copy gets its own id and name, without the editor link');
      ok(!JSON.stringify(c).includes(job.id) && c.note_path.includes(cid), 'every path in the copy points at its own folder');
      ok(fs.existsSync(path.join(home, 'styles', 'jobs', cid, 'job.json')) && (await host.get(job.id)).projectId === 'p1', 'the first film is untouched');
      await host.remove(cid); ok(!fs.existsSync(path.join(home, 'styles', 'jobs', cid)), 'the copy can be deleted');
    }
    { // 0.19.1: the film's private drop folder: a picture inside it is taken; outside it, or a link out of it, is refused
      const box = path.join(home, 'styles', 'inbox', j3.id); await fsp.mkdir(box, { recursive: true });
      const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
      await fsp.writeFile(path.join(box, 'a.png'), png); await fsp.writeFile(path.join(home, 'outside.png'), png); await fsp.symlink(path.join(home, 'outside.png'), path.join(box, 'link.png'));
      const add = f => host.execute('add_generated_image', { job_id: j3.id, file: f, name: 'x' }, {});
      ok(await add(path.join(box, 'a.png')).then(() => true, e => !/^no$/.test(e.message)), 'a picture in the film\'s drop folder is taken');
      ok(await add(path.join(home, 'outside.png')).then(() => false, e => e.message === 'no'), 'a picture outside it goes to the normal folder check');
      ok(await add(path.join(box, 'link.png')).then(() => false, e => e.message === 'no'), 'a link out of the drop folder is not taken');
      ok(await add(path.join(box, '..', '..', '..', 'outside.png')).then(() => false, e => e.message === 'no'), 'a path that climbs out is not taken');
    }
  } finally { server.close(); await fsp.rm(home, { recursive: true, force: true }); }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
