// Automatic sounds for transitions and effects (0.15.3, Phase 3): real clicks in a running Dev build, checked against
// the project. Covers adding, swapping, the Sound switch, undo and redo, trims and moves, and deleting.
//
// Usage: start the Dev build with --remote-debugging-port=9333 and open a THROWAWAY project whose main track has two
// clips and no transitions, effects or sounds, then: node tools/auto_sfx_ui_test.mjs. It changes that project.
const list=await (await fetch('http://127.0.0.1:9333/json/list')).json();const page=list.find(p=>p.type==='page'&&p.url==='visor://app/');
const ws=new WebSocket(page.webSocketDebuggerUrl);let id=0;const pend={};const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}));});
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id];}};await new Promise(r=>ws.onopen=r);
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)console.log('EXC',JSON.stringify(r.result.exceptionDetails).slice(0,500));return r.result.result?.value;};const W=ms=>new Promise(r=>setTimeout(r,ms));
const mouse=(type,x,y,buttons)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:1});
const click=async(x,y)=>{await mouse('mouseMoved',x,y,0);await mouse('mousePressed',x,y,1);await W(40);await mouse('mouseReleased',x,y,0);await W(500);};
const at=sel=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
const clickSel=async sel=>{const p=await at(sel);if(!p){console.log('missing',sel);return false;}await click(...p);return true;};
const drag=async(x0,y,x1,steps=12)=>{await mouse('mouseMoved',x0,y,0);await mouse('mousePressed',x0,y,1);for(let i=1;i<=steps;i++){await mouse('mouseMoved',x0+(x1-x0)*i/steps,y,1);await W(25);}await mouse('mouseReleased',x1,y,0);await W(500);};
const sounds=()=>ev(`JSON.stringify((visorEditor.get().audioClips||[]).map(a=>[a.name,+a.start.toFixed(2),+a.end.toFixed(2),a.auto?a.auto.kind:'-']))`);
const boundary=()=>ev(`(()=>{const c=visorEditor.get().clips;return +(c[0].end-c[0].start).toFixed(2)})()`);
let fails=0;const check=(n,ok,d)=>{console.log((ok?'PASS ':'FAIL ')+n+'  '+(d||''));if(!ok)fails++;};
await W(3000);
// 1. transition at the cut: Slide -> Whoosh lined up on the cut
await clickSel('#vt-tracks .vt-video .vt-transition');await W(300);await clickSel('#v153-plus-menu .v153-plus-tr');await W(400);
console.log('panel',await ev('visorEditor.get().panel'),await ev(`[...document.querySelectorAll('[data-l-pick]')].map(b=>b.dataset.lPick).join()`));
await clickSel('[data-l-pick="slide"]');await W(600);
let s=JSON.parse(await sounds()),b=await boundary();check('Slide adds a whoosh on the cut',s.length===1&&s[0][0]==='Whoosh'&&Math.abs(s[0][1]-(b-0.46))<.02&&s[0][3]==='transition',JSON.stringify(s)+' cut '+b);
console.log('switch',await ev(`(()=>{const e=document.querySelector('#v153-sound');return e&&[e.title,e.getAttribute('aria-pressed'),e.textContent]})()`));
await clickSel('[data-l-pick="glitch"]');await W(500);
s=JSON.parse(await sounds());check('Glitch swaps the sound',s.length===1&&s[0][0]==='Glitch',JSON.stringify(s));
await clickSel('#v153-sound');await W(500);
s=JSON.parse(await sounds());check('Sound switch off removes it',s.length===0,JSON.stringify(s)+' '+await ev(`document.querySelector('#v153-sound')?.getAttribute('aria-pressed')`));
await clickSel('#v153-sound');await W(500);
s=JSON.parse(await sounds());check('Sound switch on puts it back',s.length===1&&s[0][0]==='Glitch',JSON.stringify(s));
await ev('visorEditor.undo()');await W(400);s=JSON.parse(await sounds());check('Undo takes the sound away with the switch',s.length===0,JSON.stringify(s));
await ev('visorEditor.redo()');await W(400);s=JSON.parse(await sounds());check('Redo brings it back',s.length===1,JSON.stringify(s));
// 2. trim the end of clip 1: the sound follows the cut
const g=await ev(`(()=>{const r=document.querySelector('#vt-tracks .vt-video .vt-block').getBoundingClientRect();return [r.right,(r.top+r.bottom)/2,r.left]})()`);
await click((g[0]+g[2])/2,g[1]);const before=JSON.parse(await sounds())[0];const b0=await boundary();
await drag(g[0]-3,g[1],g[0]-120);const b1=await boundary();s=JSON.parse(await sounds());
check('Trim moves the sound with the cut',b1<b0-.5&&Math.abs((s[0][1]-before[1])-(b1-b0))<.03,'cut '+b0+' -> '+b1+', sound '+before[1]+' -> '+s[0][1]);
await ev('visorEditor.undo()');await W(400);s=JSON.parse(await sounds());check('Undo trim puts sound back',Math.abs(s[0][1]-before[1])<.01,JSON.stringify(s));
// 3. cut removes the sound; a deleted sound stays deleted
await clickSel('#vt-tracks .vt-video .vt-transition');await W(300);await clickSel('#v153-plus-menu .v153-plus-tr');await W(300);await clickSel('[data-l-pick="cut"]');await W(400);
s=JSON.parse(await sounds());check('Cut removes the sound',s.length===0,JSON.stringify(s));
await clickSel('[data-l-pick="whip"]');await W(400);s=JSON.parse(await sounds());check('Whip adds Whip',s.length===1&&s[0][0]==='Whip',JSON.stringify(s));
await ev(`(()=>{const id=visorEditor.get().audioClips[0].id;const e=document.querySelector('#vt-tracks [data-v7-type="audioClip"][data-v7-id="'+id+'"]')||[...document.querySelectorAll('#vt-tracks .vt-block')].find(b=>/Whip/.test(b.textContent));return !!e})()`);
await ev(`visorEditor.patch({audioClips:[]})`);await W(300);
await ev(`visorEditor.patch({elements:visorEditor.get().elements})`);await W(300);
s=JSON.parse(await sounds());check('A deleted sound is not put back by other edits',s.length===0,JSON.stringify(s));
await clickSel('[data-l-pick="punch"]');await W(400);s=JSON.parse(await sounds());check('Zoom punch adds Zoom in',s.length===1&&s[0][0]==='Zoom in',JSON.stringify(s));
// 4. effects: RGB split -> Glitch at the effect start
await ev(`visorEditor.jump(5)`);await W(200);
await clickSel('.ed-tabs [data-panel="effects"]');await W(500);
const ok=await clickSel('[data-l-fx="rgb"]');await W(600);
const z=await ev(`JSON.stringify((visorEditor.get().zooms||[]).map(z=>[z.fx,+z.start.toFixed(2)]))`);s=JSON.parse(await sounds());
check('RGB split adds a glitch at its start',ok&&s.some(x=>x[0]==='Glitch'&&x[3]==='fx'&&Math.abs(x[1]-(JSON.parse(z)[0][1]-0.04))<.02),z+' '+JSON.stringify(s));
console.log('fx switch',await ev(`(()=>{const e=document.querySelector('#v153-sound');return e&&[e.title,e.getAttribute('aria-pressed')]})()`));
await ev(`visorEditor.patch({zooms:visorEditor.get().zooms.map(z=>({...z,start:z.start+2,end:z.end+2}))})`);await W(300);
s=JSON.parse(await sounds());const z2=JSON.parse(await ev(`JSON.stringify((visorEditor.get().zooms||[]).map(z=>[z.fx,+z.start.toFixed(2)]))`));
check('Moving the effect moves its sound',s.some(x=>x[0]==='Glitch'&&Math.abs(x[1]-(z2[0][1]-0.04))<.02),JSON.stringify(z2)+' '+JSON.stringify(s));
await ev(`visorEditor.patch({zooms:[]})`);await W(300);s=JSON.parse(await sounds());check('Deleting the effect removes its sound',!s.some(x=>x[3]==='fx'),JSON.stringify(s));
console.log(fails?fails+' failed':'all passed');process.exit(fails?1:0);
