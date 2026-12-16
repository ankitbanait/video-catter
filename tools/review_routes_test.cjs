'use strict';
// node tools/review_routes_test.cjs: the direct ways Re-edit reaches an AI. A scripted key service, and a stand-in for the
// Claude Code program that starts the real connector bridge and talks MCP to a real connector server.
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const catalog = require('../src/connector/tools.cjs'), { createReEdit, SYSTEM } = require('../src/ai/reedit.cjs'), { createLocalClaude } = require('../src/ai/local-claude.cjs'), { createConnector } = require('../src/connector/server.cjs');
const comments = [{ id: 'c1', t: 1, text: 'This is not required', drawing: true }], told = { comments: [{ comment_id: 'c1', at: 1, text: 'This is not required', marks: [{ shape: 'box', marks: ['e1'] }] }] };
(async () => {
  // own key: the first message holds what the drawing marks and its picture; the answer reaches the project at once
  const log = []; let start;
  const execute = async (name, args) => { log.push([name, args]); return name === 'get_feedback' ? { text: JSON.stringify(told), image: { data: 'AAAA', mimeType: 'image/jpeg' } } : { data: {} }; };
  const turns = [[{ id: '1', name: 'remove_element', args: { element_id: 'e1' } }, { id: '2', name: 'reply_to_comment', args: { comment_id: 'c1', reply: 'Removed it.', done: true } }, { id: '3', name: 'render', args: {} }], [{ id: '4', name: 'finish', args: { summary: 'ok' } }]];
  const re = createReEdit({ catalog, execute, aiAdapter: () => ({ service: { company: 'Test' }, model: 'm', client: { start(o) { start = o; return { next: async () => ({ calls: turns.shift() || [], stop: 'tools' }) }; } } }) });
  const r = await re.run({ projectId: 'p1', comments, duration: 5 });
  assert.ok(/"marks"/.test(start.prompt) && start.images.length === 1); assert.strictEqual(r.edits, 1);
  assert.deepStrictEqual(log.map(x => x[0]).filter(n => n !== 'get_project'), ['get_feedback', 'remove_element', 'reply_to_feedback']); assert.ok(!re.needed(comments).includes('render') && !re.needed(comments).includes('import_media'));
  for (const f of ['anthropic', 'gemini', 'openai']) assert.ok(/images = \[\]/.test(fs.readFileSync(path.join(__dirname, '../src/ai/' + f + '.cjs'), 'utf8')), f);
  // Claude Code: the stand-in obeys its allowed list, as the real program does
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-review-')), cli = path.join(dir, 'claude'), calls = [];
  fs.writeFileSync(cli, `#!${process.execPath}
const a=process.argv.slice(2),v=k=>a[a.indexOf(k)+1],say=o=>console.log(JSON.stringify(o));
if(a[0]==='auth'){console.log('{"loggedIn":true}');process.exit();}
const e=JSON.parse(v('--mcp-config')).mcpServers['video-catter'],allow=v('--allowedTools').split(','),c=require('node:child_process').spawn(e.command,e.args,{env:{...process.env,...e.env}});let n=0;const wait={};
require('node:readline').createInterface({input:c.stdout}).on('line',l=>{const m=JSON.parse(l);wait[m.id]?.(m.result);});
const rpc=(method,params)=>new Promise(r=>{wait[++n]=r;c.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\\n');});
(async()=>{await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}});say({type:'system',subtype:'init',mcp_servers:[{name:'video-catter',status:'connected'}]});
for(const [name,args] of [['get_feedback',{project_id:'p1'}],['render',{project_id:'p1'}],['remove_element',{project_id:'p1',element_id:'e1'}],['reply_to_feedback',{project_id:'p1',comment_id:'c1',reply:'Removed it.'}]]){const full='mcp__video-catter__'+name;if(!allow.includes(full))continue;say({type:'assistant',message:{content:[{type:'tool_use',name:full}]}});await rpc('tools/call',{name,arguments:args});}
say(process.env.VV_FAIL?{type:'result',is_error:true,result:'Not logged in · Please run /login'}:{type:'result',is_error:false,result:'Removed one title.'});c.kill();process.exit();})();
`, { mode: 0o755 });
  const connectionFile = path.join(dir, 'connector.json'), connector = createConnector({ file: path.join(dir, 's.json'), connectionFile, version: 't', execute: async (name, args) => { calls.push(name); return { data: name === 'get_feedback' ? told : {} }; } });
  try {
    await connector.load(); await connector.update({ enabled: true });
    const local = createLocalClaude({ findCli: async () => cli, workDir: path.join(dir, 'w') }), steps = [], entry = { command: process.execPath, args: [path.join(__dirname, '../src/connector/bridge.cjs'), '--connection', connectionFile], env: {} };
    const job = { projectId: 'p1', tools: re.needed(comments), all: catalog.tools.map(t => t.name), entry, system: SYSTEM };
    const out = await local.reEdit(job, s => steps.push(s.tool));
    assert.deepStrictEqual(calls, ['get_feedback', 'remove_element', 'reply_to_feedback'], 'render is never allowed'); assert.strictEqual(out.edits, 1); assert.deepStrictEqual(steps, calls);
    process.env.VV_FAIL = '1'; await assert.rejects(local.reEdit(job), /not signed in/); delete process.env.VV_FAIL;
    await assert.rejects(local.reEdit({ ...job, projectId: '../x' }), /Invalid project/);
  } finally { await connector.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('review routes: ok');
})().catch(e => { console.error(e); process.exit(1); });
