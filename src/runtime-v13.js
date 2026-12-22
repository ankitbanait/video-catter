(()=>{
// 0.13 — the command layer inside the app window, the render queue, and the "Connect an AI assistant" settings.
// Commands arrive from the connector (main process) as window.visorCommands.run(name, args). They work on any
// project without opening the editor, through nativeShell.workspace and the pure model in engines/draft-v13.js.
// The hidden window that draws export frames loads the same scripts but has no app services: nothing here applies to it.
if(new URLSearchParams(location.search).has('render'))return;
let pauseScanV21=null; // 0.21: the pause scan that is current; an older one stops when this changes
const N=()=>window.draftModelV155,$=s=>document.querySelector(s),E=()=>window.visorEditor,S=()=>window.nativeShell,W=()=>S().workspace,D=window.draftModelV13;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plain=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'').replace(/^Error: /,'');
const icons=()=>window.lucide?.createIcons();

// ---------------------------------------------------------------- projects
function project(id){const p=W().get(id);if(!p)D.fail(`There is no project with id "${id}". Use list_projects to see the ids.`);return p;}
const stateOf=p=>p.state?.clips?p.state:D.blank(E().blank());
// 0.15.5: one project per editing session. An assistant's change goes into the project it names, in place
// (live in the editor when that project is open, where Undo also works). The state from before each change is
// kept (20 steps) so undo_last_edit or "Undo AI edit" on Home can put it back. The change is worked out
// first, so a refused request leaves nothing behind.
function edit(id,label,change){
 const source=project(id),before=stateOf(source),{state,info}=D.apply(before,x=>{const r=change(x);/* 0.20 beat lock (wish-timing-v20.js): cuts moved by this edit go back onto beats */try{const lk=window.beatLockV20?.(before,x,label);if(lk&&r&&typeof r==='object')r.beat_lock=lk;}catch(e){if(r&&typeof r==='object')r.beat_lock={not_snapped:plain(e)};}try{N().snapFrames(before,x,window.exportFpsV15?.(x,'Automatic')||30);}catch{}
  /* 0.19: a sound the end of the video cut short keeps its full length and gets it back when the video grows; the answer says what happened to it */try{const held=N().keepBeds(before,x);if(held.length&&r&&typeof r==='object'&&!r.sound_changes)r.sound_changes=held;}catch{}return r;});
 // 0.15.5 (A3): anything on a locked track stays exactly as it was. (A4): the editor says what changed.
 N().guardLocks(before,state);const changed=N().changeList(before,state);
 W().update(source.id,state,label);
 if(changed.length)passV161(source.id,before,state,changed,label,change);
 return{project_id:source.id,...info,...(changed.length?{changed}:{}),duration:Math.round(D.duration(state)*100)/100};
}
// 0.16.1 (A4): an assistant pass is the run of its edits to one project with nothing changed by hand in between
// (and less than five minutes apart). The editor shows what the whole pass changed, with one Undo for all of it;
// undo_last_edit with whole_pass does the same.
let pass=null;
const passKey=st=>{const x={...st};for(const k of ['time','selected','panel','active','zoomLevel','scroll'])delete x[k];return JSON.stringify(x);};
function passV161(id,before,state,changed,label,change){
 const now=Date.now();if(!pass||pass.project!==id||now-pass.last>300000||pass.after!==passKey(before))pass={project:id,before:D.clone(before),edits:0,changes:[],steps:[]};
 /* 0.20: the project as stored after the change (the editor fills in defaults when it takes a state), so the next change still counts as the same pass */pass.last=now;pass.after=passKey(stateOf(project(id)));pass.edits++;for(const c of changed)if(!pass.changes.includes(c))pass.changes.push(c);pass.label=label;
 /* 0.20 (phase 6): every change of the pass is kept with what it did, so it can be reviewed and undone on its own */
 /* what this change touched, said in the person's terms: the new or changed text, layer or clip, and where it starts */
 const kinds=['elements','overlays','audioClips','clips'],ids=k=>new Map((before[k]||[]).map(x=>[x.id,JSON.stringify(x)]));let what='',at=null;
 for(const k of kinds){const old=ids(k);const hit=(state[k]||[]).find(x=>!old.has(x.id))||(state[k]||[]).find(x=>old.get(x.id)!==JSON.stringify(x));if(hit){what=hit.text?'"'+String(hit.text).slice(0,40)+'"':hit.name?String(hit.name).slice(0,40):'';at=+hit.start;if(k==='clips'){let t=0;for(const c of state.clips){if(c===hit)break;t+=(c.end-c.start)/(+state.speed||1);}at=t;}break;}}
 if(pass.steps.length<40)pass.steps.push({n:pass.edits,label:what?label+' '+what:label,changed:changed.slice(0,6),before:D.clone(before),change,at:Math.round((Number.isFinite(at)?at:+before.time||0)*10)/10});else pass.steps.overflow=true;
 passBarV161();}
/* 0.20 (phase 6): undo one change of the pass and keep the others: the project goes back to how it was before that
   change, and the later changes are made again on top in order. If one of them no longer fits, nothing changes. */
function undoStepV20(id,n){if(!pass||pass.project!==id)D.fail('There is no assistant pass in this project.');const cur=stateOf(project(id));
 if(passKey(cur)!==pass.after)D.fail('The project was changed by hand after the assistant\'s last edit. Use Undo in the editor.');
 if(pass.steps.overflow)D.fail('This pass has too many changes to undo one by one. Undo the whole pass instead.');
 const k=pass.steps.findIndex(x=>x.n===n);if(k<0)D.fail('That change is not in this pass.');
 let st=D.clone(pass.steps[k].before);const rest=pass.steps.slice(k+1),redone=[];
 for(const x of rest){let r;try{r=D.apply(st,y=>x.change(y));}catch(e){D.fail('"'+x.label+'" depends on this change, so it can\'t be undone alone. Undo from "'+x.label+'" too, or the whole pass.');}redone.push({...x,before:D.clone(st)});st=r.state;}
 W().update(id,st,'Assistant change undone: '+pass.steps[k].label);st=stateOf(project(id));
 pass.steps=[...pass.steps.slice(0,k),...redone];pass.edits=pass.steps.length;pass.after=passKey(st);pass.changes=[...new Set(pass.steps.flatMap(x=>x.changed))];
 if(!pass.steps.length)pass=null;passBarV161();return{undone:n,remaining:pass?.steps.length||0};}
function keepPassV20(){pass=null;passBarV161();}
function undoPassV161(id){if(!pass||pass.project!==id)D.fail('There is no assistant pass to undo in this project.');const p=project(id),cur=stateOf(p);
 if(passKey(cur)!==pass.after)D.fail('The project was changed by hand after the assistant\'s last edit, so the pass can\'t be undone as one step. Use undo_last_edit.');
 const st=D.clone(pass.before),n=pass.edits;W().update(id,st,'Assistant pass undone');pass=null;passBarV161();return{project_id:id,undone_edits:n,duration:Math.round(D.duration(st)*100)/100};}
function passBarV161(){let bar=$('#v161-pass');const active=pass&&W().active()===pass.project&&W().route?.()==='editor';
 if(!active){bar?.remove();return;}
 if(!bar){bar=document.createElement('div');bar.id='v161-pass';bar.setAttribute('role','status');document.body.append(bar);const t=setInterval(()=>{if(!bar.isConnected||!pass||W().active()!==pass.project||W().route?.()!=='editor'){clearInterval(t);bar.remove();}},1500);}
 const list=pass.changes.slice(-6);bar.innerHTML='<span class="v161-pass-t"><b>Assistant</b> '+esc(pass.edits+' edit'+(pass.edits===1?'':'s'))+': '+esc(list.join(', '))+(pass.changes.length>list.length?', …':'')+'</span>'+(pass.steps?.length>1&&!pass.steps.overflow?'<button type="button" id="v20-pass-review">Review each</button>':'')+'<button type="button" id="v20-pass-keep">Keep</button><button type="button" id="v161-pass-undo">Undo this pass</button><button type="button" id="v161-pass-x" aria-label="Hide">×</button>';
 bar.querySelector('#v161-pass-undo').onclick=()=>{try{const r=undoPassV161(pass.project);S().notify?.('Undid '+r.undone_edits+' assistant edit'+(r.undone_edits===1?'':'s')+'. Undo in the editor brings them back.');}catch(e){S().notify?.(plain(e));}};
 bar.querySelector('#v161-pass-x').onclick=()=>bar.remove();
 bar.querySelector('#v20-pass-keep').onclick=()=>{keepPassV20();S().notify?.('Kept. Undo in the editor still works.');};
 const rv=bar.querySelector('#v20-pass-review');if(rv)rv.onclick=()=>reviewPassV20();}
function reviewPassV20(){if(!pass)return;const id=pass.project,clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 const rows=pass.steps.map(x=>'<li class="v20-step"><button type="button" class="v20-step-t" data-seek="'+x.at+'">'+clock(x.at)+'</button><div><b>'+esc(x.label)+'</b><span class="v-muted"> '+esc(x.changed.join(', '))+'</span></div><button type="button" class="v-button quiet" data-undo="'+x.n+'">Undo this one</button></li>').join('');
 S().modal('Assistant changes','<p class="v-muted">Each change the assistant made, in order. Undo one and the others stay.</p><ol class="v20-steps">'+rows+'</ol><div class="v-row"><button type="button" class="v-button primary" id="v20-keep-all">Keep all</button><button type="button" class="v-button" id="v20-undo-all">Undo all</button></div>');
 const box=document.querySelector('#v-dialog-body');
 box.onclick=e=>{const u=e.target.closest('[data-undo]'),k=e.target.closest('[data-seek]');
  if(k){E().patch?.({time:+k.dataset.seek});return;}
  if(u){try{const r=undoStepV20(id,+u.dataset.undo);S().notify?.('Undone. '+r.remaining+' change'+(r.remaining===1?'':'s')+' kept.');if(pass)reviewPassV20();else S().closeModal();}catch(err){S().notify?.(plain(err));}return;}
  if(e.target.id==='v20-keep-all'){keepPassV20();S().closeModal();S().notify?.('All kept.');}
  if(e.target.id==='v20-undo-all'){try{const r=undoPassV161(id);S().closeModal();S().notify?.('Undid '+r.undone_edits+' change'+(r.undone_edits===1?'':'s')+'.');}catch(err){S().notify?.(plain(err));}}};}
window.passReviewV20={undoStep:(id,n)=>undoStepV20(id,n),keep:keepPassV20,state:()=>pass&&{project:pass.project,steps:pass.steps.map(x=>({n:x.n,label:x.label,changed:x.changed}))}};
// Speech recognition results are kept per media file for this session, so reading a transcript never has
// to change a project that is not the assistant's own.
const heard=new Map(),heardScript=new Map();
function linesFor(state){if(state.transcript?.length)return state.transcript;const out=[];for(const a of state.assets||[])if(heard.has(a.id))out.push(...heard.get(a.id));return out;}
/* 0.21: a voiceover made from text (add_voiceover) keeps its script. Its captions then use the script's own words, timed
   by what was heard: the quick speech model is enough for a clean synthetic voice (the large one took minutes), and a
   misheard word ("tear off" for "tear of") can no longer reach the captions. */
function scriptLines(script,heardLines,assetId){
 const nz=w=>String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,''),T=String(script).trim().split(/\s+/).filter(w=>nz(w)),H=[];
 for(const l of heardLines){const raw=String(l.text||'').trim().split(/\s+/).filter(Boolean),ws=l.words?.length===raw.length?l.words:raw.map((text,i)=>({text,start:l.start+(l.end-l.start)*i/raw.length,end:l.start+(l.end-l.start)*(i+1)/raw.length}));for(const w of ws)if(nz(w.text))H.push(w);}
 if(!T.length||!H.length||T.length*H.length>4e6)return heardLines;
 const n=T.length,m=H.length,W=m+1,sc=new Int32Array((n+1)*W),bk=new Uint8Array((n+1)*W);
 for(let i=1;i<=n;i++){sc[i*W]=-i;bk[i*W]=1;}for(let j=1;j<=m;j++){sc[j]=-j;bk[j]=2;}
 for(let i=1;i<=n;i++){const a=nz(T[i-1]);for(let j=1;j<=m;j++){const d=sc[(i-1)*W+j-1]+(a===nz(H[j-1].text)?2:-1),u=sc[(i-1)*W+j]-1,l=sc[i*W+j-1]-1;if(d>=u&&d>=l){sc[i*W+j]=d;bk[i*W+j]=0;}else if(u>=l){sc[i*W+j]=u;bk[i*W+j]=1;}else{sc[i*W+j]=l;bk[i*W+j]=2;}}}
 const at=new Array(n).fill(null);let i=n,j=m;while(i>0&&j>0){const b=bk[i*W+j];if(b===0){at[i-1]=H[j-1];i--;j--;}else if(b===1)i--;else j--;}
 // script words that were not heard as their own word share the time between their neighbours
 const first=H[0].start,last=H[m-1].end,out=[];
 for(let k=0;k<n;k++){if(at[k]){out.push({text:T[k],start:at[k].start,end:at[k].end});continue;}let e=k;while(e<n&&!at[e])e++;const lo=out.length?out[out.length-1].end:first,hi=e<n?at[e].start:last,step=(Math.max(hi,lo)-lo)/(e-k);for(let x=k;x<e;x++)out.push({text:T[x],start:lo+step*(x-k),end:lo+step*(x-k+1)});k=e-1;}
 for(let k=1;k<out.length;k++){if(out[k].start<out[k-1].start)out[k].start=out[k-1].start;if(out[k].end<out[k].start)out[k].end=out[k].start;}
 // lines: a sentence each, long sentences broken at a comma or after 8 words
 const lines=[];let cur=[];const flush=()=>{if(cur.length){lines.push({id:'l'+(crypto.randomUUID?.()||Math.random().toString(36).slice(2)),asset:assetId,start:cur[0].start,end:Math.max(cur[cur.length-1].end,cur[0].start+.05),text:cur.map(w=>w.text).join(' '),words:cur});cur=[];}};
 for(const w of out){cur.push(w);if(/[.!?…:]["')\]]?$/.test(w.text)||(cur.length>=5&&/[,;]$/.test(w.text))||cur.length>=8)flush();}flush();
 return lines;
}
/* 0.21: sound on the timeline that has no transcript lines yet (a voice added after the first transcript was made:
   it used to be skipped for good, so its captions never came) */
function unheard(state){const t=state.transcript||[];if(t.some(l=>!l.asset))return[];return speechAssets(state).filter(a=>!t.some(l=>l.asset===a.id));}
const speechAssets=state=>(state.assets||[]).filter(a=>(a.hasAudio&&state.clips.some(c=>c.asset===a.id))||(state.audioClips||[]).some(x=>x.role==='voice'&&!x.muted&&x.asset===a.id));
async function transcribe(state,only){
 const assets=only||(state.assets||[]).filter(a=>(a.hasAudio&&state.clips.some(c=>c.asset===a.id))||/* 0.21: a voiceover on an audio track carries captions too (an explainer has no speech on its pictures) */(state.audioClips||[]).some(x=>x.role==='voice'&&!x.muted&&x.asset===a.id));
 if(!assets.length)D.fail('There is no speech to transcribe: nothing on the timeline has sound.');
 const lines=[];for(const a of assets){if(a.script&&heardScript.get(a.id)!==a.script)heard.delete(a.id);if(!heard.has(a.id)){if(a.script){heardScript.set(a.id,a.script);const raw=await native.transcribe(a.id,{...(state.captionLanguage||{}),quality:'fast'});let fixed=raw;try{fixed=scriptLines(a.script,raw,a.id);}catch{}heard.set(a.id,fixed);}else heard.set(a.id,await native.transcribe(a.id,state.captionLanguage||{}));}lines.push(...heard.get(a.id));}
 if(!lines.length)D.fail('No speech was found in this video.');return lines;
}
const lucideHas=name=>{const set=window.lucide?.icons;if(!set)return D.ICONS.includes(name);const key=name.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join('');return !!set[key]||!!window.lucide.allNames?.includes(key)||D.ICONS.includes(name);};
let library=null;const tracks=async()=>library||(library=await native.library());

const draftsV161=[];
const commands={
 list_projects(){return{projects:W().list().map(p=>{const s=stateOf(p);return{project_id:p.id,name:p.name,ai_draft:p.ai,duration:Math.round(D.duration(s)*100)/100,canvas:D.shapeName(s.ratio),clips:s.clips.filter(c=>c.asset!=='blank').length,...(p.updated?{edited:new Date(p.updated).toISOString()}:{}),...(p.active?{open_in_editor:true}:{})};})};},
 get_project(a){const p=project(a.project_id),r=N().read(stateOf(p),p,a.detail||'normal');/* 0.16.1 (M7): only the parts asked for */if(!a.fields?.length)return r;
  /* 0.19: the names an assistant reaches for first (sounds, audio, text, layers...) are understood, and a part that only detail "full" has (audio_clips, effects, overlays) is read from there, so asking for it by name never costs a second call */
  const ALIAS={sounds:'audio_clips',sound:'audio_clips',audio:'audio_clips',audio_clip:'audio_clips',text:'titles',texts:'titles',elements:'titles',layers:'overlays',video_layers:'overlays',fx:'effects',assets:'media',files:'media'};
  const out={project_id:p.id},missing=[];let full=null;const whole=()=>full||(full=N().read(stateOf(p),p,'full'));
  for(const k of a.fields){const n=ALIAS[k]||k;if(k in r)out[k]=r[k];else if(n in r)out[n]=r[n];else if(n in whole())out[n]=whole()[n];else missing.push(k);}
  if(missing.length)out.unknown_fields={asked:missing,available:[...new Set([...Object.keys(r),...Object.keys(whole())])],also_understood:Object.keys(ALIAS)};return out;},
 _state(a){const p=project(a.project_id),s=stateOf(p);/* 0.21: any = media is enough (a montage project before build_timeline has an empty timeline) */if(!a.any&&!s.clips.some(c=>c.asset!=='blank'))D.fail('This project has no footage yet.');if(a.time>D.duration(s)+.05)D.fail(`The video is only ${Math.round(D.duration(s)*100)/100} s long.`);return{state:{...s,transcript:linesFor(s)},name:p.name,speed:Number(s.speed)||1};},
 async get_transcript(a){
  let p=project(a.project_id),s=stateOf(p),note;
  const more=unheard(s);
  if(!linesFor(s).length||more.length){
   if(!a.generate)return{duration:Math.round(D.duration(s)*100)/100,lines:[],note:'This project has no transcript yet. Call get_transcript again with generate: true to transcribe it on this '+(window.native?.platform==='win32'?'PC':'Mac')+'.'};
   const fresh=s.transcript?.length?more:null,lines=await transcribe(s,fresh);
   // The assistant's own draft keeps the transcript (captions can then be switched on at once).
   if(p.ai&&(!s.transcript?.length||fresh)){W().update(p.id,D.apply(s,x=>{x.transcript=fresh?[...(x.transcript||[]),...lines]:lines;}).state,'Transcript added');p=project(p.id);s=stateOf(p);}
  }
  const lines=D.transcript({...s,transcript:linesFor(s)});
  return{duration:Math.round(D.duration(s)*100)/100,lines,...(lines.length?{}:{note:'No speech falls inside the parts of the footage that are on the timeline.'})};
 },
 async list_presets(){const list=await tracks().catch(()=>[]);return D.presets(list.map(t=>({name:t.name,mood:t.mood,bpm:t.bpm,seconds:Math.round(t.duration||0)})));},
 create_draft(a){
  const prefs=S().settings()||{},{state,info}=D.create(E().blank(),a.assets,{canvas:a.canvas,preferredRatio:prefs.canvas,toTimeline:a.add_to_timeline!==false});
  if(['en','hi'].includes(prefs.captionLanguage))state.captionLanguage={language:prefs.captionLanguage,script:'original'};
  /* 0.16.1 (one-project rule): a draft made by an assistant in the last 3 hours that still exists is named in the answer */
  const earlier=draftsV161.filter(d=>Date.now()-d.at<3*3600e3&&W().list().some(p=>p.id===d.id));
  const id=W().create({name:a.name,state,ai:true,...(a.style?{style:a.style}:{})});draftsV161.push({id,name:a.name,at:Date.now()});
  return{project_id:id,...info,...D.summary(state,{id,name:a.name,ai:true}),note:(a.add_to_timeline===false?'The files are in the project\'s media and the timeline is empty: use build_timeline or insert_clip to place them. ':'')+'The draft is in Video Catter on Home, tagged AI draft. The person can open it there and keep editing.',...(earlier.length?{reminder:`You already made ${earlier.map(d=>'"'+d.name+'" ('+d.id+')').join(', ')} recently. Keep working in one project unless the person asked for a new one: edit it in place, use build_timeline with replace to start its timeline over, and save_snapshot to keep versions. If this new draft was not asked for, tell the person.`}:{})};
 },
 // A draft prepared for "Draft with AI" that the person decided not to send.
 _discard(a){const p=project(a.project_id);if(!p.ai)D.fail('Only AI drafts can be discarded this way.');return{removed:W().remove(p.id)};},
 duplicate_project(a){const p=project(a.project_id),name=(a.name||p.name+' copy').slice(0,80),id=W().create({name,state:D.clone(stateOf(p)),ai:true,from:p.id});return{project_id:id,name};},
 import_media(a){return edit(a.project_id,'Media added',s=>D.addMedia(s,a.assets,a.add_to_timeline!==false));},
 remove_ranges(a){return edit(a.project_id,'Parts cut out',s=>D.removeRanges(s,a.ranges));},
 async remove_pauses(a){
  const p=project(a.project_id),s=stateOf(p),assets=(s.assets||[]).filter(x=>x.hasAudio&&s.clips.some(c=>c.asset===x.id));
  if(!assets.length)D.fail('Nothing on the timeline has sound, so there are no pauses to find.');
  /* 0.21: one scan at a time, and a newer request takes over: a scan of a project with hundreds of clips that nobody waits for any more
     no longer blocks every later one. Each file is measured once (main keeps the result). */
  const mine=pauseScanV21={};const silences=[];
  for(const x of assets){if(pauseScanV21!==mine)D.fail('A newer pause scan replaced this one.');
   let got=null;for(let i=0;i<40&&!got;i++){try{got=await native.silences(x.id);}catch(e){if(!/finding pauses/.test(String(e?.message||e))||pauseScanV21!==mine)throw e;await new Promise(r=>setTimeout(r,500));}}
   if(!got)D.fail('Video Catter is still busy finding pauses in another project. Try again in a moment.');
   for(const r of got)silences.push({...r,asset:x.id});}
  const ranges=D.pauses(s,silences,{min:a.min_pause,keep:a.keep});
  if(!ranges.length)return{project_id:p.id,pauses_removed:0,note:'No pauses that long were found.',duration:Math.round(D.duration(s)*100)/100};
  return{...edit(a.project_id,'Pauses removed',x=>D.removeRanges(x,ranges)),pauses_removed:ranges.length};
 },
 reorder_clips(a){return edit(a.project_id,'Clips reordered',s=>D.reorder(s,a.order));},
 add_title(a){return edit(a.project_id,'Title added',s=>D.addTitle(s,a));},
 add_icon(a){return edit(a.project_id,'Icon added',s=>D.addIcon(s,a,lucideHas));},
 remove_element(a){return edit(a.project_id,'Title removed',s=>D.removeElement(s,a.element_id));},
 async set_captions(a){
  const p=project(a.project_id),s=stateOf(p);let lines=null;
  /* 0.22: with no speech on the timeline yet (pictures first, voice later) the look and position are still saved and captions stay on;
     they appear once a voice is added. Before, the whole call was refused and the style was lost. */
  let add=false,noSpeechV22=null;try{if(a.enabled&&!s.transcript?.length)lines=await transcribe(s);else if(a.enabled){const more=unheard(s);if(more.length){lines=await transcribe(s,more);add=true;}}}catch(e){if(!/no speech|No speech/.test(String(e?.message)))throw e;noSpeechV22=String(e.message);}
  const outV22=await edit(a.project_id,a.enabled===undefined?'Captions styled':a.enabled?'Captions turned on':'Captions turned off',x=>{if(lines)x.transcript=add?[...(x.transcript||[]),...lines]:lines;return N().captions(x,noSpeechV22?{...a,_noSpeech:true}:a);});
  return noSpeechV22&&outV22&&typeof outV22==='object'?{...outV22,note:noSpeechV22+' The caption settings are saved and captions are on: they will show once a voice or footage with speech is added.'}:outV22;
 },
 async set_music(a){
  if(a.track===null)return edit(a.project_id,'Music removed',s=>D.setMusic(s,null));
  const list=await tracks(),wanted=a.track.trim().toLowerCase(),track=list.find(t=>t.name.toLowerCase()===wanted)||list.find(t=>t.name.toLowerCase().includes(wanted));
  if(!track)D.fail(`There is no track called "${a.track}". Tracks: ${list.map(t=>t.name).join(', ')}.`);
  return edit(a.project_id,'Music added',s=>D.setMusic(s,track,a.volume));
 },
 set_canvas(a){return edit(a.project_id,'Frame shape changed',s=>D.setCanvas(s,a.shape,a.fit));},
 add_camera(a){return edit(a.project_id,'Camera circle added',s=>D.addCamera(s,a.asset,{shape:a.shape,corner:a.corner}));},
 render(a){const jobs=queue.add(a.project_id,a);return{jobs:jobs.map(queue.report),folder:queue.folder,note:'Rendering runs in the background in Video Catter. Use render_status to follow it.'};},
 async render_status(a){
  // wait_seconds: answers as soon as the job (or the whole queue) finishes, or after that many seconds, so the assistant does not poll
  const busy=()=>a.job_id?['waiting','rendering'].includes(queue.jobs.find(j=>j.id===a.job_id)?.status):queue.jobs.some(j=>['waiting','rendering'].includes(j.status));
  const until=Date.now()+Math.min(120,Math.max(0,+a.wait_seconds||0))*1000;while(Date.now()<until&&busy())await new Promise(r=>setTimeout(r,500));
  if(a.job_id){const job=queue.jobs.find(j=>j.id===a.job_id);if(!job)D.fail(`There is no render with id "${a.job_id}".`);return queue.report(job);}return{jobs:queue.jobs.map(queue.report)};},
 cancel_render(a){const job=queue.jobs.find(j=>j.id===a.job_id);if(!job)D.fail(`There is no render with id "${a.job_id}".`);if(!['waiting','rendering'].includes(job.status))D.fail('That render already finished ('+job.status+').');queue.cancel(job.id);return queue.report(job);}
};
// 0.15.5: edits that need nothing from outside the project. Each is a tool of its own and an action of apply_edits.
const CHANGES={
 remove_ranges:(s,a)=>D.removeRanges(s,a.ranges),reorder_clips:(s,a)=>D.reorder(s,a.order),add_title:(s,a)=>D.addTitle(s,a),add_icon:(s,a)=>D.addIcon(s,a,lucideHas),
 remove_element:(s,a)=>D.removeElement(s,a.element_id),set_canvas:(s,a)=>D.setCanvas(s,a.shape,a.fit),set_captions:(s,a)=>N().captions(s,a),
 set_clip:(s,a)=>N().setClip(s,a),split_clip:(s,a)=>N().split(s,a.time,window.exportFpsV15?.(s,'Automatic')||30),delete_clips:(s,a)=>N().deleteClips(s,a.clip_ids),insert_clip:(s,a)=>N().insertClip(s,a),
 set_keyframes:(s,a)=>N().setKeyframes(s,a),clear_keyframes:(s,a)=>N().clearKeyframes(s,a.clip_id),add_text:(s,a)=>N().addText(s,a),update_elements:(s,a)=>N().updateElements(s,a.changes),
 add_audio_clip:(s,a)=>N().addAudioClip(s,a),set_audio_clip:(s,a)=>N().setAudioClip(s,a),cut_to_beats:(s,a)=>N().cutToBeats(s,a),
 add_effect:(s,a)=>N().addEffect(s,a),set_effect:(s,a)=>N().setEffect(s,a),add_mask:(s,a)=>N().addMask(s,a),set_mask:(s,a)=>N().setMask(s,a),fix_captions:(s,a)=>N().fixCaptions(s,a.replacements),
 set_layer_keyframes:(s,a)=>N().setLayerKeyframes(s,a),set_clips:(s,a)=>N().setClips(s,a),set_transitions:(s,a)=>N().setTransitions(s,a),replace_clip:(s,a)=>N().replaceClip(s,a),build_timeline:(s,a)=>N().buildTimeline(s,a),set_caption_timing:(s,a)=>N().captionTiming(s,a),
 set_mix:(s,a)=>N().setMix(s,a),add_note:(s,a)=>N().addNote(s,a),answer_note:(s,a)=>N().answerNote(s,a),add_overlay:(s,a)=>N().addOverlay(s,a),set_overlay:(s,a)=>N().setOverlay(s,a),style_captions:(s,a)=>N().captions(s,a)
};
const LABELS={set_layer_keyframes:'Video layer animated',set_clips:'Clips changed',set_transitions:'Transitions set',replace_clip:'Clip replaced',build_timeline:'Timeline built',set_caption_timing:'Caption timing changed',cut_to_beats:'Cut to the beat',set_clip:'Clip changed',split_clip:'Clip split',delete_clips:'Clips deleted',insert_clip:'Clip inserted',set_keyframes:'Clip animated',clear_keyframes:'Clip animation removed',add_text:'Text added',update_elements:'Text changed',add_audio_clip:'Sound added',set_audio_clip:'Sound changed',add_effect:'Effect added',set_effect:'Effect changed',add_mask:'Mask added',set_mask:'Mask changed',fix_captions:'Captions corrected',set_mix:'Sound mix changed',add_overlay:'Video layer added',set_overlay:'Video layer changed',add_note:'Note added',answer_note:'Note answered'};
for(const [name,label] of Object.entries(LABELS))commands[name]=a=>edit(a.project_id,label,s=>CHANGES[name](s,a));
// 0.16.1 (M1): add_text and update_elements also say how many lines the text takes and whether it fits the frame.
// Measured with the text's own font in this window (the same fonts the editor draws with), as the editor lays out a
// title: size in cqw (portrait / 3, landscape / 6), padding 2.5 cqw by 1.5 cqw, line height 1.15. An estimate:
// templates with extra decoration can differ by a little.
let fitCanvasV161=null;
function textFitV161(s,e){
 if(!e||e.kind==='icon'||!String(e.text||'').trim())return null;
 const [rw,rh]=String(s.ratio||'16/9').split('/').map(Number),portrait=rw/rh<1,W=1000,H=W*rh/rw,px=(+e.size||40)*10/(portrait?3:6),pad=25,inner=(+e.width||80)/100*W-2*pad;
 const c=(fitCanvasV161||(fitCanvasV161=document.createElement('canvas'))).getContext('2d');c.font=(+e.weight||700)+' '+px+'px "'+String(e.font||'DM Sans').replace(/"/g,'')+'", "DM Sans", sans-serif';
 const text=e.upper?String(e.text).toUpperCase():String(e.text);let lines=0,widest=0,tooWide=false;
 for(const para of text.split('\n')){let line='';for(const w of para.split(/\s+/).filter(Boolean)){const t=line?line+' '+w:w;if(c.measureText(t).width<=inner||!line)line=t;else{lines++;widest=Math.max(widest,c.measureText(line).width);line=w;}if(c.measureText(w).width>inner)tooWide=true;}lines++;widest=Math.max(widest,c.measureText(line).width);}
 const h=lines*px*1.15+30,x=+e.x||50,y=+e.y||50,hw=(+e.width||80)/2,hh=h/H*50,problems=[];
 if(tooWide)problems.push('a word is wider than the text box');
 if(x-hw<0||x+hw>100)problems.push('the box runs past the side of the frame');
 if(y-hh<0||y+hh>100)problems.push('the text runs past the '+(y-hh<0?'top':'bottom')+' of the frame ('+lines+' lines)');
 return{lines,height_percent:Math.round(h/H*1000)/10,fits:!problems.length,...(problems.length?{overflow:problems.join('; ')}:{})};
}
// 0.16.1 (A10): a font the app does not have is refused with the closest names, instead of silently falling back
function fontKnownV161(name){const want=String(name||'').trim();if(!want)return;const all=new Set((window.titleModelV11?.fonts||[]).map(f=>f[0]));try{for(const f of document.fonts)all.add(String(f.family).replace(/^["']|["']$/g,''));}catch{}
 const hit=[...all].find(f=>f.toLowerCase()===want.toLowerCase());if(hit)return hit;
 const dist=(a,b)=>{a=a.toLowerCase();b=b.toLowerCase();const d=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=t;}}return d[b.length];};
 const near=[...all].map(f=>[f,f.toLowerCase().includes(want.toLowerCase())||want.toLowerCase().includes(f.toLowerCase())?0:dist(want,f)]).sort((x,y)=>x[1]-y[1]).slice(0,3).map(x=>x[0]);
 D.fail(`There is no font called "${want}" in Video Catter. Closest: ${near.join(', ')}. list_options lists every font; the person can add a font file in the editor with "Import a font…" in the font menu.`);}
// 0.19: text_fit is measured on the text as it is really drawn. The layer is built off screen by the editor's own
// title renderer (cardStageV18, the one the preview and the export use) in a frame 1000 px wide with the text's fonts
// loaded, and the box of the drawn letters is read back in percent of the frame. fits is true only when that box is
// inside the frame and inside the text's own box. Where the renderer cannot be used the estimate above is the answer.
async function textBoxV19(s,e){
 if(!e||e.engine!=='v11'||e.kind==='icon'||!window.cardStageV18||!String(e.text||e.subtitle||'').trim())return null;
 const [rw,rh]=String(s.ratio||'16/9').split('/').map(Number),w=1000,h=Math.round(w*rh/rw),fam=f=>'"'+String(f).replace(/["\\;]/g,'')+'"',said=String(e.text||'')+String(e.subtitle||'')+String(e.kicker||'');
 try{await Promise.all([[e.font,e.weight||700],[e.subFont||e.font,500],['DM Sans',500]].filter(x=>x[0]).map(([f,wt])=>document.fonts.load(wt+' 40px '+fam(f),said)));}catch{}
 const ed=$('#vv-editor'),inEditor=!!ed&&ed.getClientRects().length>0,stage=document.createElement('div'),layer=document.createElement('div');
 stage.className=inEditor?'ed-canvas':'p18-stage';layer.className=inEditor?'ed-layer':'p18-layer';stage.setAttribute('aria-hidden','true');
 stage.style.cssText='position:fixed;left:-20000px;top:0;width:'+w+'px;height:'+h+'px;max-width:none;max-height:none;min-height:0;aspect-ratio:auto;margin:0;border-radius:0;overflow:visible;visibility:hidden;pointer-events:none;container-type:inline-size';
 stage.append(layer);(inEditor?ed:$('#visor-app')||document.body).append(stage);
 try{
  const ratio=String(s.ratio||'16/9'),len=e.end-e.start;window.cardStageV18.build(layer,e,ratio);window.cardStageV18.frame(layer,e,ratio,e.start+Math.max(.2,Math.min(1.7,len-.45)));
  const sr=stage.getBoundingClientRect(),lr=layer.getBoundingClientRect(),range=document.createRange(),rects=[];
  for(const n of layer.querySelectorAll('.v11-main,.v11-sub,.v11-kicker')){range.selectNodeContents(n);for(const r of range.getClientRects())if(r.width>0&&r.height>0)rects.push(r);}
  if(!rects.length||!sr.width)return null;
  const L=Math.min(...rects.map(r=>r.left)),Rt=Math.max(...rects.map(r=>r.right)),T=Math.min(...rects.map(r=>r.top)),B=Math.max(...rects.map(r=>r.bottom)),pc=(v,o,size)=>Math.round((v-o)/size*1000)/10;
  const tops=[];for(const r of rects){const m=(r.top+r.bottom)/2;if(!tops.some(t=>Math.abs(t-m)<r.height*.4))tops.push(m);}
  const box={left:pc(L,sr.left,sr.width),top:pc(T,sr.top,sr.height),right:pc(Rt,sr.left,sr.width),bottom:pc(B,sr.top,sr.height)},problems=[];
  if(L<lr.left-2||Rt>lr.right+2)problems.push('a word is wider than the text box ('+Math.round((Rt-L)/sr.width*100)+'% of the frame against a box of '+Math.round(lr.width/sr.width*100)+'%): make size smaller or width larger');
  if(box.left<-.2||box.right>100.2)problems.push('the text is cut off at the '+(box.left<-.2?'left':'')+(box.left<-.2&&box.right>100.2?' and ':'')+(box.right>100.2?'right':'')+' of the frame');
  if(box.top<-.2||box.bottom>100.2)problems.push('the text is cut off at the '+(box.top<-.2?'top':'bottom')+' of the frame');
  const base=(+e.size||30)/(rw/rh<1?3:6),drawn=parseFloat(layer.style.fontSize)||base,shrunk=drawn<base*.99;
  return{lines:tops.length,width_percent:Math.round((Rt-L)/sr.width*1000)/10,height_percent:Math.round((B-T)/sr.height*1000)/10,box,measured:true,...(shrunk?{drawn_at_size:Math.round(drawn/base*(+e.size||30)*10)/10,note:'The text is too tall for the frame at this size, so it is drawn smaller.'}:{}),fits:!problems.length,...(problems.length?{overflow:problems.join('; ')}:{})};
 }catch{return null;}finally{stage.remove();}
}
const withFitV161=(name,ids)=>async a=>{const known=c=>({...c,...(c.font?{font:fontKnownV161(c.font)}:{}),...(c.subtitle_font?{subtitle_font:fontKnownV161(c.subtitle_font)}:{})});if(name==='add_text')a=known(a);if(name==='update_elements'&&Array.isArray(a.changes))a={...a,changes:a.changes.map(known)};const r=commands[name+'V161base'](a);try{const p=project(a.project_id),s=stateOf(p);for(const x of ids(r,a)){const e=(s.elements||[]).find(y=>y.id===x.element_id);const fit=await textBoxV19(s,e)||textFitV161(s,e);if(fit)x.text_fit=fit;}}catch{}return r;};
commands.add_textV161base=commands.add_text;commands.add_text=withFitV161('add_text',r=>[r]);
commands.update_elementsV161base=commands.update_elements;commands.update_elements=withFitV161('update_elements',r=>r.updated||[]);
// 0.15.5 (M17): sounds from the built-in library by name, and voiceovers spoken by the computer's own voices.
const libs={};const lib=kind=>libs[kind]||(libs[kind]=native.library(kind).catch(e=>{delete libs[kind];throw e;}));
// 0.19: one lookup for every sound. A name is looked for in the built-in lists (list_sounds) and then in everything
// search_sounds knows (the person's own sound folders too); a sound_id from search_sounds is taken as it is. The
// sound's kind (music or sfx) comes back as libraryKind, and decides the role when none is given.
const soundKind=x=>x?.kind==='music'||/^music$/i.test(x?.category||'')?'music':'sfx';
async function soundById(id){
 const asset=await native.soundUse(String(id));let hit=null;try{hit=(await native.soundSearch({query:String(asset.name||'').slice(0,120),limit:50})).find(x=>x.id===id);}catch{}
 return{...asset,libraryKind:hit?soundKind(hit):(asset.duration||0)>=30?'music':'sfx'};
}
async function findSound(name,kind){
 const want=String(name||'').trim().toLowerCase();if(!want)D.fail('Give the sound\'s name from search_sounds or list_sounds.');
 for(const k of kind?[kind]:['sfx','music']){const list=await lib(k),hit=list.find(t=>t.name.toLowerCase()===want)||list.find(t=>t.name.toLowerCase().includes(want));if(hit)return{...hit,libraryKind:k};}
 let found=[];try{found=await native.soundSearch({query:want.slice(0,120),...(kind?{kind}:{}),limit:50});}catch{}
 const hit=found.find(x=>String(x.name).toLowerCase()===want)||found.find(x=>String(x.name).toLowerCase().includes(want));
 if(hit){const asset=await native.soundUse(hit.id);return{...asset,libraryKind:soundKind(hit)};}
 D.fail(`There is no sound called "${name}"${kind?' among the '+(kind==='music'?'music':'sound effects'):''}. Use search_sounds (the person's own sounds and the built-in ones) to find it, then give its sound_id or its exact name.`);
}
const withSound=(a,item)=>s=>{if(!(s.assets||[]).some(x=>x.id===item.id)){const {libraryKind,mood,bpm,category,artist,shape,...asset}=item;s.assets.push(D.clone(asset));}const {sound,sound_id,kind,...rest}=a;return N().addAudioClip(s,{...rest,asset_id:item.id,role:a.role||(item.libraryKind==='music'?'music':'sfx')});};
const soundFor=a=>a.sound_id?soundById(a.sound_id):a.sound?findSound(a.sound,a.kind):null;
commands.list_sounds=async a=>{const kind=a.kind==='music'?'music':'sfx',t=String(a.query||'').toLowerCase(),list=await lib(kind);
 const hits=list.filter(x=>!t||[x.name,x.category,x.mood].some(v=>String(v||'').toLowerCase().includes(t)));
 return{kind,count:hits.length,sounds:hits.slice(0,a.limit||60).map(x=>({name:x.name,...(x.category?{category:x.category}:{}),...(x.mood?{mood:x.mood}:{}),...(x.bpm?{bpm:x.bpm}:{}),duration:Math.round((x.duration||0)*100)/100}))};};
commands.add_audio_clip=async a=>{const item=await soundFor(a);if(!item)return edit(a.project_id,'Sound added',s=>N().addAudioClip(s,a));return edit(a.project_id,'Sound added',withSound(a,item));};
commands.list_voices=async a=>{const t=String(a.language||'').toLowerCase(),list=await native.ttsVoicesV153();return{voices:list.filter(v=>!t||String(v.lang||'').toLowerCase().startsWith(t)).map(v=>({name:v.name,language:v.lang}))};};
/* 0.24 voice-led editing (src/story-v23.js): one line spoken by a voice of this computer, the words of a file with their times, and a script's own
   words laid on them. What was read is kept, so captions need no second pass. */
window.voiceV24={
 async pick(name){const list=await native.ttsVoicesV153(),v=name?list.find(x=>x.name.toLowerCase()===String(name).toLowerCase()):list.find(x=>/^en/i.test(x.lang))||list[0];if(!v)D.fail(name?`There is no voice called "${name}". Use list_voices.`:'This computer has no voices.');return v.name;},
 // macOS now and then speaks a line several times too slowly the first time a voice is used; such a take is spoken again and the shorter one kept
 async speak(text,voice,rate=180){const words=String(text).trim().split(/\s+/).length,odd=x=>(x.duration||0)>words*60/rate*2+2;let x=await native.ttsSpeakV153({text,voice,rate});for(let i=0;i<2&&odd(x);i++){const y=await native.ttsSpeakV153({text,voice,rate});if((y.duration||1e9)<(x.duration||0))x=y;}return x;},
 async read(state,asset,script){const id=asset.id;if(script){heardScript.set(id,script);}else if(heard.has(id))return heard.get(id);const raw=await native.transcribe(id,{...(state.captionLanguage||{}),...(script?{quality:'fast'}:{})}),ls=script?scriptLines(script,raw,id):raw;heard.set(id,ls);return ls;},
 align:scriptLines,keep(id,lines,script){if(script)heardScript.set(id,script);heard.set(id,lines);},
 words:lines=>lines.flatMap(l=>{const raw=String(l.text||'').trim().split(/\s+/).filter(Boolean);return l.words?.length===raw.length?l.words:raw.map((text,i)=>({text,start:l.start+(l.end-l.start)*i/raw.length,end:l.start+(l.end-l.start)*(i+1)/raw.length}));})
};
commands.add_voiceover=async a=>{
 const text=String(a.text||'').trim();if(!text)D.fail('Give the words to say.');const list=await native.ttsVoicesV153();
 const voice=a.voice?list.find(v=>v.name.toLowerCase()===String(a.voice).toLowerCase()):list.find(v=>/^en/i.test(v.lang))||list[0];
 if(!voice)D.fail(`There is no voice called "${a.voice}". Use list_voices.`);
 const asset=await window.voiceV24.speak(text,voice.name,a.words_per_minute||180);
 /* 0.21: where the voice cannot be placed yet (an empty or short timeline) its sentences are timed right away, so the
    pictures can be cut to them; the result is kept, so captions need no second pass */
 heardScript.set(asset.id,text.slice(0,20000));let timed=null;{const st0=stateOf(project(a.project_id)),empty=!(st0.clips||[]).some(c=>c.asset!=='blank')||D.duration(st0)-(a.start||0)*(Number(st0.speed)||1)<.3;
  if(empty){try{const raw=await native.transcribe(asset.id,{...(st0.captionLanguage||{}),quality:'fast'});const ls=scriptLines(text,raw,asset.id);heard.set(asset.id,ls);timed=ls.map(l=>[Math.round(l.start*100)/100,Math.round(l.end*100)/100,l.text]);}catch{}}}
 return edit(a.project_id,'Voiceover added',s=>{if(!s.assets.some(x=>x.id===asset.id))s.assets.push({...asset,script:text.slice(0,20000)});/* 0.21: a project with nothing on its timeline yet keeps the voice in its media, with its length, so the pictures can be timed to it first */if(!(s.clips||[]).some(c=>c.asset!=='blank')||D.duration(s)-(a.start||0)*(Number(s.speed)||1)<.3){const len=Math.round((asset.duration||0)*100)/100;return{voice:voice.name,voice_seconds:len,asset_id:asset.id,placed:false,note:`The timeline is ${(s.clips||[]).some(c=>c.asset!=='blank')?'too short':'empty'}, so the voice waits in the project media. Build the timeline to at least ${Math.ceil(((a.start||0)+len)*10)/10} s (build_timeline), then add_audio_clip with this asset_id, role voice and start ${a.start||0}.`,...(timed?{sentences_columns:'start, end (seconds in the voice), text',sentences:timed}:{})};}const r=N().addAudioClip(s,{asset_id:asset.id,start:a.start||0,role:'voice',volume:a.volume}),len=Math.round((asset.duration||0)*100)/100,heard=Math.round(((r.end??0)-(r.start??0))*100)/100;/* 0.21: say so when the video is shorter than the voice (the voice is cut at the video end) */return{voice:voice.name,voice_seconds:len,...r,...(len&&heard<len-.05?{cut_short:`The voice is ${len} s but the video ends at ${r.end} s, so only ${heard} s is heard. Make the video at least ${Math.ceil(((a.start||0)+len)*10)/10} s long, then set_audio_clip with end ${Math.round(((a.start||0)+len)*100)/100}.`}:{})};});
};
// 0.19: a video read before 0.19 can have its width and height the wrong way round (a rotation flag newer ffmpeg
// prints differently was missed), which put focus_x / focus_y and the empty-frame check out. The size a video really
// shows at is read from the file once per session, only for clips whose position is being set or checked; where it is
// the stored size turned on its side, the stored size is put right.
const shownV19=new Map();
function shownSizeV19(asset){
 if(asset?.kind!=='video'||!asset.url)return Promise.resolve(null);
 if(!shownV19.has(asset.id))shownV19.set(asset.id,new Promise(res=>{const v=document.createElement('video');let t=0;const done=x=>{clearTimeout(t);v.removeAttribute('src');try{v.load();}catch{}res(x);};t=setTimeout(()=>done(null),4000);
  v.preload='metadata';v.muted=true;v.onloadedmetadata=()=>done(v.videoWidth>0&&v.videoHeight>0?{width:v.videoWidth,height:v.videoHeight}:null);v.onerror=()=>done(null);v.src=asset.url;}));
 return shownV19.get(asset.id);
}
async function turnedV19(s,clipIds){
 const out=new Set(),ids=new Set((clipIds||[]).filter(Boolean));
 for(const c of s.clips||[]){if(!ids.has(c.id))continue;const as=(s.assets||[]).find(x=>x.id===c.asset);if(!as||out.has(as.id)||!(as.width>0&&as.height>0)||as.width===as.height)continue;
  const d=await shownSizeV19(as);if(d&&(d.width>d.height)!==(as.width>as.height)&&Math.abs(d.width/d.height-as.height/as.width)<.03)out.add(as.id);}
 return out;
}
function uprightV19(s,turned){if(turned?.size)for(const as of s.assets||[])if(turned.has(as.id)){const w=as.width;as.width=as.height;as.height=w;}}
for(const name of ['set_clip','set_clips']){const base=commands[name];commands[name]=async a=>{
 if(!['focus_x','focus_y','x','y','scale','rotation','crop'].some(k=>a[k]!=null))return base(a);
 const turned=await turnedV19(stateOf(project(a.project_id)),a.clip_ids||[a.clip_id]);if(!turned.size)return base(a);
 return edit(a.project_id,LABELS[name],s=>{uprightV19(s,turned);return CHANGES[name](s,a);});};}
// 0.19: a speed change says exactly what it did: the clip's new length, the video's, and every sound that moved or
// changed length with the reason (sound_changes, from keepSounds in engines/draft-v155.js).
const speedNoteV19=r=>({...r,note:(r.length!=null?'The clip is now '+r.length+' s long on the timeline (its length before divided by the speed, to the nearest frame) and the video '+r.duration+' s. Everything after the clip moved with it. ':'')+(r.sound_changes?.length?r.sound_changes.length+' sound'+(r.sound_changes.length>1?'s':'')+' on the audio tracks changed: see sound_changes for what and why. No sound lost any of its own length for good.':'No sound on an audio track was moved or shortened.')});
commands.apply_edits=async a=>{
 // sounds named from the library are looked up before the edit, which then runs in one go
 const found=[];for(const e of a.edits)found.push(e.action==='add_audio_clip'?await soundFor(e):null);
 const turned=await turnedV19(stateOf(project(a.project_id)),a.edits.filter(e=>['set_clip','set_clips'].includes(e.action)).flatMap(e=>e.clip_ids||[e.clip_id]));
 return edit(a.project_id,String(a.label||a.edits.length+' edits').slice(0,60),s=>{
 const results=[];uprightV19(s,turned);
 for(const [i,e] of a.edits.entries()){const fn=CHANGES[e.action];if(!fn)D.fail(`Edit ${i+1}: "${e.action}" is not an action apply_edits can run.`);
  try{results.push({action:e.action,...((found[i]?withSound(e,found[i]):x=>fn(x,e))(s)||{})});}catch(err){D.fail(`Edit ${i+1} (${e.action}) was refused, so nothing was changed: ${plain(err)}`);}}
 return{edits:results.length,results};
});};
commands.undo_last_edit=a=>{if(a.whole_pass)return undoPassV161(a.project_id);const p=project(a.project_id),h=W().history?.(p.id)||[];if(!h.length)D.fail('There is nothing to undo in this project.');W().restore(p.id);const s=stateOf(project(p.id));return{project_id:p.id,undone:h[0].label||'the last edit',steps_left:h.length-1,duration:Math.round(D.duration(s)*100)/100};};
// Beats of a sound in the project: music from set_music (no audio_id) or a sound on an audio track.
commands.find_beats=async a=>{const p=project(a.project_id),st=stateOf(p);/* 0.21: music added with add_sound is a sound on an audio track; with no project music, the longest music-role sound is meant */if(!a.audio_id&&!st.music){const m=(st.audioClips||[]).filter(x=>x.role==='music').sort((x,y)=>(y.end-y.start)-(x.end-x.start))[0];if(m)a={...a,audio_id:m.id};}const src=a.audio_id?{type:'audioClip',id:a.audio_id}:{type:'music'};
 const asset=src.type==='music'?st.music?.asset:(st.audioClips||[]).find(x=>x.id===a.audio_id)?.asset;if(!asset)D.fail(a.audio_id?`There is no sound with id "${a.audio_id}". get_project with detail "full" lists them.`:'This project has no music. Give audio_id of a sound on an audio track, or add music first.');
 const found=await native.beats(asset);const out=edit(a.project_id,'Beats found',x=>N().setBeats(x,src,found));const line=N().beatLine(stateOf(project(p.id))),sp=Number(st.speed)||1;
 return{...out,first_beats:line.slice(0,16).map(b=>Math.round(b.t/sp*1000)/1000),downbeats:line.filter(b=>b.down).slice(0,8).map(b=>Math.round(b.t/sp*1000)/1000)};};
// 0.16.1 (B5): the best part of the music for the video's length (or lengths asked for); use:true starts the music there
commands.find_best_section=async a=>{const p=project(a.project_id),st=stateOf(p),sp=Number(st.speed)||1,clip=a.audio_id?(st.audioClips||[]).find(x=>x.id===a.audio_id):null;
 const asset=a.audio_id?clip?.asset:st.music?.asset;if(!asset)D.fail(a.audio_id?`There is no sound with id "${a.audio_id}".`:'This project has no music. Give audio_id of a sound on an audio track.');
 const want=a.seconds==null?[Math.round(D.duration(st)*100)/100]:[].concat(a.seconds);const found=await native.songSection(asset,want);const r=n=>Math.round(n*100)/100;
 const out={sections:found.map(f=>({seconds:f.seconds,start:r(f.start),end:r(f.end),reason:f.reason,alternates:(f.alternates||[]).map(x=>({start:r(x.start),end:r(x.end),reason:x.reason}))})),note:'Times are in the song file.'};
 if(a.use){const f=found[0];const res=edit(p.id,'Music starts at its best part',s=>{if(a.audio_id){const x=(s.audioClips||[]).find(y=>y.id===a.audio_id);x.sourceIn=f.start;}else{s.music={...s.music,offset:f.start};}return{starts_at:r(f.start)};});return{...out,...res};}
 return out;};
commands.check_project=async a=>goneV22(a,await checkV22(a));
/* 0.22: files the project uses that are not there now (a drive that is not connected), found before an export instead of by it */
async function goneV22(a,r){try{if(!r||!Array.isArray(r.problems))return r;const s=stateOf(project(a.project_id)),ids=[...new Set([...(s.clips||[]),...(s.overlays||[]),...(s.audioClips||[]).filter(t=>!t.muted),s.music,s.voiceover].map(x=>x?.asset).filter(x=>x&&x!=='blank'))];if(!ids.length)return r;const st=await window.native.mediaStatus(ids),gone=ids.filter(id=>st[id]&&st[id]!=='ok');if(!gone.length)return r;const name=id=>(s.assets||[]).find(x=>x.id===id)?.name||'a file';const add=gone.map(id=>({severity:'error',problem:'“'+name(id)+'” can’t be found. Connect its drive, or relink it in Media.',id}));return {...r,ok:false,problems:[...add,...r.problems]};}catch{return r;}}
const checkV22=async a=>{const p=project(a.project_id),s=stateOf(p),moved=(s.clips||[]).filter(c=>c.asset!=='blank'&&(c.transform||c.keyframes)).map(c=>c.id),turned=await turnedV19(s,moved);
 if(!turned.size)return N().problems(s,a.platform);const x=D.clone(s);uprightV19(x,turned);return N().problems(x,a.platform);};
// 0.15.5 (A2) notes on the timeline
commands.get_notes=a=>{const p=project(a.project_id);return{notes:N().notes(stateOf(p))};};
// (A5) cut by transcript: the transcript is fetched first when the project has none yet
commands.cut_by_transcript=async a=>{const p=project(a.project_id),s=stateOf(p);let lines=null;if(!s.transcript?.length){lines=linesFor(s);if(!lines.length)lines=await transcribe(s);}
 return edit(a.project_id,'Cut by transcript',x=>{if(lines)x.transcript=lines;return N().cutByTranscript(x,a);});};
// (A8) text style kits, kept on this computer
const KITS='vc-text-kits';const kits=()=>{try{const k=JSON.parse(localStorage.getItem(KITS)||'[]');return Array.isArray(k)?k:[];}catch{return[];}};
commands.list_text_kits=()=>({kits:kits().map(k=>({name:k.name,items:k.items.length,texts:k.items.map(i=>i.text??'')}))});
commands.save_text_kit=a=>{const p=project(a.project_id),k=N().kitFrom(stateOf(p),a.element_ids||[],a.name||'Kit');const list=kits().filter(x=>x.name.toLowerCase()!==k.name.toLowerCase());if(list.length>=50)D.fail('50 kits at most. Remove one in the editor first.');list.push(k);localStorage.setItem(KITS,JSON.stringify(list));return{saved:k.name,items:k.items.length};};
commands.add_text_kit=a=>{const k=kits().find(x=>x.name.toLowerCase()===String(a.name||'').toLowerCase());if(!k)D.fail(`There is no kit called "${a.name}". Kits: ${kits().map(x=>x.name).join(', ')||'none yet'}.`);return edit(a.project_id,'Text kit added',s=>N().placeKit(s,k,a));};
// (A6) footage report: the file's own numbers plus shot changes, sharpness, loudness and silence
commands.footage_report=async a=>{const p=project(a.project_id),s=stateOf(p),ids=a.asset_ids?.length?a.asset_ids:(s.assets||[]).filter(x=>x.kind!=='audio'||true).map(x=>x.id);const out=[];
 for(const id of ids.slice(0,20)){const x=(s.assets||[]).find(v=>v.id===id);if(!x){out.push({asset_id:id,problem:'not in this project'});continue;}
  const base={asset_id:x.id,name:x.name,kind:x.kind,duration:Math.round((x.duration||0)*100)/100,...(x.width?{size:x.width+'x'+x.height,shape:D.shapeName(x.width+'/'+x.height)}:{}),...(x.fps?{fps:x.fps}:{}),...(x.hdr?{hdr:true}:{}),has_sound:!!x.hasAudio};
  if(x.kind==='image'){out.push(base);continue;}try{out.push({...base,...await native.footage(x.id)});}catch(e){out.push({...base,problem:plain(e)});}}
 return{files:out};};

commands.list_options=()=>N().options();
// 0.16.1 (M15): a tracking blur and a person cut-out, made by the same engines as the editor's buttons
const clipAtV161=(s,id)=>{const real=(s.clips||[]).filter(c=>c.asset!=='blank');let off=0;for(const c of real){if(c.id===id)return{c,off};off+=c.end-c.start;}D.fail(`There is no clip with id "${id}".`);};
commands.add_tracking_blur=async a=>{const p=project(a.project_id),s0=stateOf(p),sp=Number(s0.speed)||1,{c,off}=clipAtV161(s0,a.clip_id),asset=(s0.assets||[]).find(x=>x.id===c.asset);
 if(asset?.kind!=='video')D.fail('Tracking blur works on video clips.');const len=(c.end-c.start)/sp,at=a.time==null?0:Math.max(0,Math.min(len-.1,+a.time||0)),t=c.start+at*sp,until=Math.min(c.end,t+120);
 const rect={x:+a.x/100,y:+a.y/100,width:+a.width/100,height:+a.height/100};if(!(rect.width>.01&&rect.height>.01&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=1.001&&rect.y+rect.height<=1.001))D.fail('Give the box as x, y (top left), width and height in percent of the picture, inside it.');
 const result=await native.track(asset.id,{...rect,start:t,end:until});try{S().closeModal();}catch{}
 return edit(p.id,'Tracking blur added',s=>{const id=crypto.randomUUID(),st=off+at*sp;s.elements=s.elements||[];s.elements.push({id,kind:'tracking-blur',text:'',font:'DM Sans',size:20,colour:'#fff',x:50,y:50,width:40,start:st,end:st+(until-t),animation:'none',tracking:{...result,asset:asset.id,limitStart:t,limitEnd:until}});
  return{element_id:id,start:Math.round(st/sp*100)/100,end:Math.round((st+until-t)/sp*100)/100,...(result.lostAt!=null?{note:'Tracking lost the region at '+Math.round(result.lostAt*100)/100+' s (footage time); after that the blur covers the last place it was seen. Check it with get_frames.'}:{})};});};
commands.cut_out_person=async a=>{if(!['darwin','win32'].includes(native.platform))D.fail('Cut out works on Mac and Windows.');const p=project(a.project_id),s0=stateOf(p),sp=Number(s0.speed)||1;
 let src;if(a.layer_id){const o=(s0.overlays||[]).find(x=>x.id===a.layer_id);if(!o)D.fail(`There is no video layer with id "${a.layer_id}".`);const as=(s0.assets||[]).find(x=>x.id===o.asset);if(as?.kind!=='video')D.fail('Cut out works on video.');if(as.alpha)D.fail('This layer is already cut out.');src={a:as,from:+o.sourceIn||0,to:Math.min(as.duration||Infinity,(+o.sourceIn||0)+(o.end-o.start)),layer:o.id};}
 else{const {c,off}=clipAtV161(s0,a.clip_id),as=(s0.assets||[]).find(x=>x.id===c.asset);if(as?.kind!=='video')D.fail('Cut out works on video clips.');if(as.alpha)D.fail('This clip is already cut out.');src={a:as,from:c.start,to:c.end,at:off};}
 const item=await native.cutout(src.a.id,src.from,src.to);try{S().closeModal();}catch{}if(!item)D.fail('The cut-out could not be made.');
 return edit(p.id,'Person cut out',s=>{if(!s.assets.some(x=>x.id===item.id))s.assets.push(item);
  if(src.layer){const o=s.overlays.find(x=>x.id===src.layer);o.asset=item.id;o.name=item.name;o.sourceIn=0;o.end=o.start+Math.min(o.end-o.start,item.duration||o.end-o.start);return{layer_id:o.id};}
  s.timelineTracks=s.timelineTracks||[];let n=1;while(s.timelineTracks.some(t=>t.id==='video-'+n))n++;const trackId='video-'+n;s.timelineTracks.push({id:trackId,group:'video',name:'Video '+n,manual:true});
  const id=crypto.randomUUID(),len=Math.min(src.to-src.from,item.duration||src.to-src.from);s.overlays=s.overlays||[];s.overlays.push({id,asset:item.id,name:item.name,start:src.at,end:Math.min(src.at+len,s.clips.filter(c=>c.asset!=='blank').reduce((n,c)=>n+c.end-c.start,0)),sourceIn:0,x:50,y:50,scale:100,trackId});
  return{layer_id:id,note:'The cut-out person is on a new video track above the clip. Put a background (picture or video) on the main track under it, or move it with set_overlay.'};});};
commands.set_clip_lut=a=>{let look;try{look=window.looksH.fitLut(String(a.cube_text||''),String(a.lut_name||'LUT').slice(0,60));}catch(e){D.fail('That .cube file could not be read: '+plain(e));}
 const strength=a.strength==null?100:Math.max(0,Math.min(100,+a.strength||0));
 return edit(a.project_id,'LUT applied',s=>{const ids=a.clip_ids||[a.clip_id];if(!ids.filter(Boolean).length)D.fail('Give clip_id or clip_ids.');const real=(s.clips||[]).filter(c=>c.asset!=='blank');const id='lut'+Date.now().toString(36);s.lutsH={...(s.lutsH||{}),[id]:look};
  for(const cid of ids){const c=real.find(x=>x.id===cid);if(!c)D.fail(`There is no clip with id "${cid}".`);c.look={lut:id,strength};}
  return{lut:look.name,clips:ids.length,...(look.error>6?{note:'The LUT is approximated: colours may differ by about '+look.error+' levels of 255.'}:{})};});};
// 0.16.1 (M3): speed and freeze frame make a file first (as the editor does), then change the project
commands.set_clip_speed=async a=>{const p=project(a.project_id),s0=stateOf(p),c=(s0.clips||[]).find(x=>x.id===a.clip_id);if(!c||c.asset==='blank')D.fail(`There is no clip with id "${a.clip_id}".`);
 const v=Number(a.speed);if(!(v>=.1&&v<=10))D.fail('speed must be between 0.1 and 10.');if(Math.abs(v-1)<1e-3)return speedNoteV19(edit(p.id,'Clip speed',s=>N().normalSpeed(s,a.clip_id)));
 const from=c.speed?.source||{asset:c.asset,start:c.start,end:c.end},as=(s0.assets||[]).find(x=>x.id===from.asset);if(as?.kind!=='video')D.fail('Speed works on video clips.');
 /* 0.19: length = how long the clip should be on the timeline afterwards; the footage used is then length x speed long, from where the clip starts */
 let src=from,part=null;if(a.length!=null){const want=Number(a.length),sp=Number(s0.speed)||1,need=want*sp*v,room=(as.duration||from.end)-from.start;if(!(want>=.1))D.fail('length must be at least 0.1 s.');if(need>room+1e-3)D.fail(`At speed ${v}, ${want} s on the timeline needs ${Math.round(need*1000)/1000} s of footage, but only ${Math.round(room*1000)/1000} s are left from where the clip starts (${Math.round(from.start*1000)/1000} s in the file). Use an earlier source_start, a shorter length or a lower speed.`);part={start:from.start,end:Math.min(as.duration||Infinity,from.start+need)};src={...from,...part};}
 const preset={kind:'constant',value:v},item=await native.speedClip(src.asset,src.start,src.end,preset);if(!item)D.fail('The sped-up copy could not be made.');
 return speedNoteV19(edit(p.id,'Clip speed',s=>N().speedClip(s,a.clip_id,{...item,speedOf:src.asset},preset,window.speedModelV15.mapTime,part)));};
commands.freeze_frame=async a=>{const p=project(a.project_id),s0=stateOf(p),c=(s0.clips||[]).find(x=>x.id===a.clip_id);if(!c||c.asset==='blank')D.fail(`There is no clip with id "${a.clip_id}".`);
 const sp=Number(s0.speed)||1,at=c.start+Math.max(0,Math.min(c.end-c.start-.001,(Number(a.at)||0)*sp)),hold=Math.max(.2,Math.min(10,Number(a.hold)||2))*sp;if((s0.assets||[]).find(x=>x.id===c.asset)?.kind!=='video')D.fail('Freeze frame works on video clips.');
 const still=await native.freezeFrameH(c.asset,at);return edit(p.id,'Freeze frame',s=>N().freezeClip(s,a.clip_id,at,still,hold));};
// 0.16.1 (M10): named snapshots inside a project
commands.save_snapshot=a=>{const p=project(a.project_id),name=W().saveSnapshot(p.id,a.name,stateOf(p));return{project_id:p.id,saved:name,snapshots:W().snapshots(p.id).map(x=>x.name)};};
commands.list_snapshots=a=>{const p=project(a.project_id);return{project_id:p.id,snapshots:W().snapshots(p.id).map(x=>({name:x.name,saved:new Date(x.at).toISOString()}))};};
commands.restore_snapshot=a=>{const p=project(a.project_id),snap=W().snapshot(p.id,a.name);if(!snap)D.fail(`There is no snapshot called "${a.name}". Snapshots: ${W().snapshots(p.id).map(x=>x.name).join(', ')||'none yet'}.`);
 return edit(p.id,'Snapshot "'+a.name+'" restored',s=>{const keep=s.assets||[];for(const k of Object.keys(s))delete s[k];Object.assign(s,snap);s.assets=[...(snap.assets||[]),...keep.filter(x=>!(snap.assets||[]).some(y=>y.id===x.id))];return{restored:a.name};});};
commands.list_fonts=async a=>{const T=window.titleModelV11,trend=window.trendingFontsV155||[],t=String(a.query||'').toLowerCase(),hit=n=>!t||n.toLowerCase().includes(t);
 let sys=[];try{sys=[...new Set((await window.queryLocalFonts?.()||[]).map(f=>f.family))].filter(n=>n&&!n.startsWith('.')).sort();}catch{}
 const tset=new Set(trend.map(f=>f[0])),app=T.fonts.filter(([k,n])=>!tset.has(k)&&n!=='Your font'),own=T.fonts.filter(([,n])=>n==='Your font').map(f=>f[0]);
 const by={};for(const [k,c] of trend)if(hit(k))(by[c]||(by[c]=[])).push(k);
 return{trending:by,app:app.filter(([k])=>hit(k)).map(([k,n])=>({font:k,style:n})),your_fonts:own.filter(hit),on_this_computer:sys.filter(n=>hit(n)&&!tset.has(n)).slice(0,t?200:400),note:'Fonts on this computer show and export here; on another computer they fall back to a similar font.'};};
// What the person has open, selected and where the playhead is, so "change this clip" can be understood.
commands.get_selection=()=>{const id=W().active();if(!id||!E())return{open_project:null,note:'No project is open in the editor.'};const st=E().get(),sp=Number(st.speed)||1,real=st.clips.filter(c=>c.asset!=='blank'),c=real[st.selected],sel=window.visorSelectionV155?.()||[];
 return{project_id:id,name:W().name(),playhead:Math.round(st.time/sp*100)/100,selected_clip:c?{id:c.id,name:c.name}:null,selected_element:st.active||null,selection:sel};};
// Never rejects: the main process reads {ok, result} or {ok:false, error}.
// 0.16.1 (A11): an edit sent again with the same request_id (a retry after a timeout) returns the first answer and
// changes nothing. Kept for this session, 200 at most.
const doneV161=new Map();
window.visorCommands={run:async(name,args={})=>{try{if(!Object.hasOwn(commands,name))throw Error('Unknown command: '+name);
 const rid=typeof args.request_id==='string'&&args.request_id?name+'|'+args.request_id:null;if(rid&&doneV161.has(rid))return{ok:true,result:{...doneV161.get(rid),repeated:true}};
 const a={...args};delete a.request_id;/* 0.20: preview runs the edit without keeping it; an edit gets a visual check */const WF=window.wishWorkflowV20,dry=a.preview===true;delete a.preview;/* 0.21: add_sound_effects has its own preview, which lists every sound and where it goes */if(dry&&name==='add_sound_effects'){return{ok:true,result:await commands[name]({...a,preview:true})};}if(dry&&WF){const result=await WF.preview(name,a,()=>commands[name](a));return{ok:true,result};}const pid=typeof a.project_id==='string'?a.project_id:null,pb=WF&&pid?WF.problemsOf(pid):null;let result=await commands[name](a);if(WF&&pid&&result&&typeof result==='object'&&!Array.isArray(result)&&Array.isArray(result.changed)&&result.changed.length){const vc=WF.visualCheck(pid,pb);if(vc)result={...result,visual_check:vc};}if(rid){doneV161.set(rid,result);if(doneV161.size>200)doneV161.delete(doneV161.keys().next().value);}return{ok:true,result};}catch(e){return{ok:false,error:plain(e)};}},names:()=>Object.keys(commands).filter(n=>n[0]!=='_')};

// ---------------------------------------------------------------- render queue
// One render at a time, in the background. A job holds its own copy of the project as it was when queued.
const queue={
 jobs:[],running:null,folder:'',count:0,
 report:j=>({job_id:j.id,project:j.name,shape:j.shape,format:j.format,resolution:j.resolution,status:j.status,...(j.status==='rendering'?{percent:j.progress}:{}),...(j.path?{file:j.path}:{}),...(j.measured?{final:j.measured}:{}),...(j.error?{problem:j.error}:{}),...(j.note&&(j.status==='waiting'||j.status==='done')?{note:j.note}:{})}),
 add(projectId,options={}){
  const p=project(projectId),s=stateOf(p);
  if(!s.clips.some(c=>(s.assets||[]).some(a=>a.id===c.asset&&a.url)))D.fail('This project has no footage to render.');
  const PRESETS={reels:['9:16','1080p'],shorts:['9:16','1080p'],tiktok:['9:16','1080p'],youtube:['16:9','1080p'],square:['1:1','1080p']};
  if(options.preset&&!PRESETS[options.preset])D.fail(`Presets: ${Object.keys(PRESETS).join(', ')}.`);
  const own=D.shapeName(s.ratio),shapes=options.shapes?.length?options.shapes:options.preset?[PRESETS[options.preset][0]]:[own],format=options.still_at!=null?'PNG':options.format||'MP4',resolution=options.resolution||(options.preset?PRESETS[options.preset][1]:'1080p');
  const total=D.duration(s)/(Number(s.speed)||1);let range=null;
  if(options.range){const st=+options.range.start||0,en=options.range.end==null?total:+options.range.end;if(!(st>=0&&en<=total+.01&&en-st>=.5))D.fail(`range must be inside 0 to ${Math.round(total*100)/100} s and at least 0.5 s long.`);range=[st,Math.min(en,total)];}
  if(options.still_at!=null&&!(options.still_at>=0&&options.still_at<=total))D.fail(`still_at must be between 0 and ${Math.round(total*100)/100} s.`);
  if(options.fps!=null&&![24,25,30,50,60].includes(options.fps))D.fail('fps must be 24, 25, 30, 50 or 60.');
  if(queue.jobs.filter(j=>['waiting','rendering'].includes(j.status)).length+shapes.length>30)D.fail('The render queue is full (30 videos). Wait for some to finish.');
  const added=shapes.map(shape=>{
   // The project's own shape is rendered exactly as it is; another shape is the same edit in a new frame.
   let state=shape===own?D.clone({...s,transcript:linesFor(s)}):D.apply({...s,transcript:linesFor(s)},x=>D.setCanvas(x,shape)).state;
   // a range only: everything outside it is cut from the job's own copy
   if(range){const cut=[];if(range[0]>.01)cut.push({start:0,end:range[0]});if(range[1]<total-.01)cut.push({start:range[1],end:total});if(cut.length)state=D.apply(state,x=>D.removeRanges(x,cut)).state;}
   /* 0.20: without_text renders the clean version (engines/picture-v20.js) */if(options.without_text&&window.pictureV20)state=window.pictureV20.withoutText(state);
   const name=(String(options.file_name||p.name).replace(/[\/\\:*?"<>|\u0000-\u001f]/g,' ').trim().slice(0,80)||p.name)+(options.without_text&&!options.file_name?' clean':'');
   return{id:'r'+(++queue.count)+Date.now().toString(36),projectId:p.id,name:options.preview?name+' preview':name,shape,format,resolution:options.preview?'360p':resolution,fps:options.preview?15:options.fps||null,quality:options.preview?'standard':options.quality||'standard',still:options.still_at??null,status:'waiting',progress:0,state,added:Date.now()};
  });
  queue.jobs.push(...added);queue.draw();queue.pump();return added;
 },
 cancel(id){const job=queue.jobs.find(j=>j.id===id);if(!job)return;if(job.status==='waiting'){job.status='cancelled';delete job.state;}else if(job.status==='rendering'){job.cancelling=true;(native.cancelQueued?native.cancelQueued():native.cancel()).catch(()=>{});}queue.draw();},
 clear(){queue.jobs=queue.jobs.filter(j=>['waiting','rendering'].includes(j.status));queue.draw();},
 async pump(){
  if(queue.running)return;const job=queue.jobs.find(j=>j.status==='waiting');if(!job)return;
  queue.running=job;job.status='rendering';job.progress=0;job.note='';queue.draw();
  const s=job.state,cfg={format:job.format==='PNG'?'Frame':job.format,resolution:job.resolution==='4K'?'4K UHD':job.resolution,quality:job.quality||'standard',fps:job.fps||(window.exportFpsV15?window.exportFpsV15(s,'Automatic'):30),captions:'Burn into video',...(job.still!=null?{time:job.still*(Number(s.speed)||1)}:{})};
  let retry=false;
  try{
   const result=await native.exportQueued(s,cfg,job.name+(job.still!=null?'':' '+job.shape.replace(':','x')));
   if(!result?.path)throw Error('The render did not produce a file.');
   job.status='done';job.path=result.path;job.progress=100;/* 0.20 (analysis) */if(result.measured&&typeof result.measured==='object')job.measured=result.measured;if(result.fixed)job.note=result.fixed;delete job.state;S().addJob('Video export · '+job.format+' · '+job.shape,result.path);
  }catch(e){
   const message=plain(e);
   if(job.cancelling||/cancel/i.test(message)){job.status='cancelled';delete job.state;}
   // Another task (a transcription, an export started by hand) holds the engine: wait and try again.
   else if(/A task is already running/.test(message)){job.status='waiting';job.note='Waiting for another task to finish';retry=true;}
   else{job.status='failed';job.error=message;delete job.state;}
  }finally{queue.running=null;queue.draw();if(S().workspace.route()==='home'&&job.status==='done')S().route('home');}
  if(retry)setTimeout(()=>queue.pump(),2500);else queue.pump();
 },
 // The section on the Projects page, and a small chip visible everywhere while something is rendering.
 draw(){
  const open=queue.jobs.filter(j=>['waiting','rendering'].includes(j.status)),box=$('#v13-queue');
  if(box){
   const label={waiting:'Waiting',rendering:'Rendering',done:'Done',failed:'Failed',cancelled:'Cancelled'};
   box.innerHTML=queue.jobs.length?'<div class="v-sectionhead"><h2>Render queue</h2>'+(queue.jobs.some(j=>!['waiting','rendering'].includes(j.status))?'<button class="v-button quiet" id="v13-queue-clear">Clear finished</button>':'')+'</div>'+queue.jobs.map(j=>'<div class="v-rowitem v13-job" data-job="'+j.id+'" data-status="'+j.status+'"><div class="v-grow"><strong>'+esc(j.name)+' · '+j.shape+'</strong><span class="v-small v-muted">'+j.format+' · '+j.resolution+' · '+(j.status==='rendering'?'Rendering · '+j.progress+'%':j.status==='failed'?'Failed: '+esc(j.error||'')+' <button class="v-link" data-r5-report="error" data-r5-msg="'+esc('Export failed: '+(j.error||''))+'">Report this problem</button>':j.status==='waiting'&&j.note?esc(j.note):j.status==='done'?esc(vvPath.base(j.path))/* 0.15 (Win-fix 4) */:label[j.status])+'</span>'+(j.status==='rendering'?'<progress max="100" value="'+j.progress+'"></progress>':'')+'</div>'+(j.status==='done'?'<button class="v-button quiet" data-v13-open="'+j.id+'">Open</button><button class="v-button quiet" data-v13-reveal="'+j.id+'">'+esc(vvPath.revealLabel())+'</button>':['waiting','rendering'].includes(j.status)?'<button class="v-button quiet" data-v13-cancel="'+j.id+'">Cancel</button>':'<span class="v-pill">'+label[j.status]+'</span>')+'</div>').join(''):'';
   box.querySelectorAll('[data-v13-cancel]').forEach(b=>b.onclick=()=>queue.cancel(b.dataset.v13Cancel));
   const file=id=>queue.jobs.find(j=>j.id===id)?.path,fail=e=>S().notify(plain(e));
   box.querySelectorAll('[data-v13-open]').forEach(b=>b.onclick=()=>native.openFile(file(b.dataset.v13Open)).catch(fail));
   box.querySelectorAll('[data-v13-reveal]').forEach(b=>b.onclick=()=>native.reveal(file(b.dataset.v13Reveal)).catch(fail));
   const clear=$('#v13-queue-clear');if(clear)clear.onclick=()=>queue.clear();
  }
  let chip=$('#v13-queue-chip');
  if(!open.length){chip?.remove();return;}
  if(!chip){chip=document.createElement('button');chip.id='v13-queue-chip';chip.type='button';chip.title='Open the render queue';chip.onclick=()=>S().route('projects');document.body.append(chip);}
  const now=queue.running,done=queue.jobs.filter(j=>j.status==='done').length;
  chip.textContent=now?'Rendering '+(done+1)+' of '+(done+open.length)+' · '+now.progress+'%':open.length+' waiting to render';
 },
 // Q2: one project, several frame shapes, one dialog.
 dialog(projectId){
  const p=W().get(projectId);if(!p)return;const s=stateOf(p),own=D.shapeName(s.ratio),names={'16:9':'Presentation','9:16':'Vertical','1:1':'Square','4:5':'Portrait'};
  if(!s.clips.some(c=>(s.assets||[]).some(a=>a.id===c.asset&&a.url)))return S().notify('Add footage to this project before rendering.');
  const shapes=[...new Set([own,...Object.keys(D.SHAPES)])];
  S().modal('Render “'+esc(p.name)+'”','<div class="v13-shapes" role="group" aria-label="Frame shapes">'+shapes.map(k=>'<label class="v13-shape"><input type="checkbox" value="'+k+'" '+(k===own?'checked':'')+'><span class="v13-shape-box" style="aspect-ratio:'+(D.SHAPES[k]||s.ratio)+'"></span><strong>'+k+'</strong><small>'+(k===own?'This project':names[k]||'')+'</small></label>').join('')+'</div><div class="v12-form"><label class="v12-field">Format<select class="v-select" id="v13-format"><option>MP4</option><option>MOV</option></select></label><label class="v12-field">Resolution<select class="v-select" id="v13-resolution"><option>720p</option><option selected>1080p</option><option>4K</option></select></label></div><p class="v-small v-muted">Saved to <code>'+esc(queue.folder||'your export folder')+'</code>. Other shapes use the same edit in a new frame; check titles and the camera circle in the result.</p><p id="v13-render-error" role="alert" hidden></p><div class="v-row"><button class="v-button primary" id="v13-render-add">Add to render queue</button><button class="v-button" id="v13-render-cancel">Cancel</button></div>');
  $('#v13-render-cancel').onclick=()=>S().closeModal();
  $('#v13-render-add').onclick=()=>{
   const picked=[...document.querySelectorAll('.v13-shape input:checked')].map(i=>i.value),error=$('#v13-render-error');
   if(!picked.length){error.textContent='Pick at least one frame shape.';error.hidden=false;return;}
   try{if(W().active()===projectId)W().save();const added=queue.add(projectId,{shapes:picked,format:$('#v13-format').value,resolution:$('#v13-resolution').value});S().closeModal();S().notify(added.length+' render'+(added.length===1?'':'s')+' added to the queue. Progress is on Home.');}
   catch(e){error.textContent=plain(e);error.hidden=false;}
  };
 }
};
window.renderQueueV13=queue;
native.onProgress(p=>{const job=queue.running;if(!job||p?.source!=='queue')return;const n=Math.max(0,Math.min(100,Math.round(p?.percent||0)));if(n!==job.progress){job.progress=n;queue.draw();}});
// The Export dialog in the editor offers the queue as well.
new MutationObserver(()=>{const body=$('#v-dialog-body');if(!body||!body.querySelector('#v-export-format')||body.querySelector('#v13-export-queue'))return;const b=document.createElement('button');b.id='v13-export-queue';b.type='button';b.className='v-button v-full v15-shapes-button';b.innerHTML='<span class="v15-mini-shapes" aria-hidden="true"><i style="aspect-ratio:9/16"></i><i style="aspect-ratio:1"></i><i style="aspect-ratio:4/5"></i></span>Also make vertical, square or portrait versions…';b.onclick=()=>{const id=W().active();if(!id)return S().notify('Save this video as a project first.');S().closeModal();queue.dialog(id);};body.append(b);}).observe($('#v-dialog-body')||document.body,{childList:true,subtree:true});

// ---------------------------------------------------------------- settings: Assistant apps
// 0.19: a summary card on Settings > AI and tools (#v13-connector) and its own page, Permissions and folders (#v13-apps).
const groups=[['read','See projects','Transcripts and single frames'],['edit','Edit projects','Every change can be undone'],['render','Render videos','Saved to your export folder']];
const stV19=(on,text)=>'<span class="v19-st'+(on?' on':'')+'"><i></i>'+esc(text)+'</span>';
const tgV19=(attrs,on,label)=>'<button type="button" class="v19-tg'+(on?' on':'')+'" '+attrs+' role="switch" aria-checked="'+on+'" aria-label="'+esc(label)+'"></button>';
const copyV19=box=>box.querySelectorAll('[data-v13-copy]').forEach(b=>b.onclick=()=>navigator.clipboard.writeText($('#'+b.dataset.v13Copy).textContent).then(()=>S().notify('Copied.')).catch(()=>S().notify('Could not copy. Select the text and copy it by hand.')));
async function connectorSettings(message){
 const card=$('#v13-connector'),page=$('#v13-apps');if(!card&&!page)return;
 let st;try{st=await native.connectorState();}catch(e){const m='<p class="v19-pad v-muted">'+esc(plain(e))+'</p>';if(card)card.innerHTML='<div class="v19-card-head"><h2>Assistant apps (MCP)</h2></div>'+m;if(page)page.innerHTML=m;return;}
 queue.folder=st.exportFolder||queue.folder;
 const fail=e=>connectorSettings(plain(e)),update=change=>native.connectorUpdate(change).then(()=>connectorSettings()).catch(fail);
 const time=t=>new Date(t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
 const mac=window.native?.platform==='win32'?'this computer':'this Mac';
 const status=stV19(st.enabled&&st.running,st.enabled?(st.running?'On, '+mac+' only':(st.problem||'Starting…')):'Off')+tgV19('data-v13-toggle',!!st.enabled,'Allow assistant apps');
 const msg=message?'<p class="v19-msg" role="status">'+esc(message)+'</p>':'';
 const may=groups.filter(([k])=>st.permissions[k]).map(([k])=>({read:'read',edit:'edit',render:'render'})[k]);
 const n=st.folders.length;
 if(card){
  card.innerHTML='<div class="v19-card-head v19-card-head-row"><h2>Assistant apps (MCP)</h2><span class="v19-sub v19-grow">Apps that can edit in Video Catter for you</span>'+status+'</div>'+msg
   +(st.enabled?'<div class="v19-apps" id="v13-tiles"></div><div class="v19-foot"><span class="v19-sub">'+(may.length?'May '+(may.length>1?may.slice(0,-1).join(', ')+' and '+may[may.length-1]:may[0]):'May not do anything yet')+'</span>'+(Array.isArray(st.groups)?'<span class="v19-sub">'+st.visibleTools+' of '+st.tools+' tools</span>':'')+'<span class="v19-sub">'+(n?n+' import folder'+(n===1?'':'s'):'No import folder yet')+'</span><span class="v19-grow"></span><button type="button" class="v-button v19-s" data-v13-go>Permissions and folders'+'<i data-lucide="chevron-right" aria-hidden="true"></i></button></div>':'');
 }
 if(page){
  const pcard=(title,body,extra)=>'<div class="v19-card v19-pcard"><div class="v19-pcard-head"><h3>'+title+'</h3>'+(extra||'')+'</div>'+body+'</div>';
  page.innerHTML='<div class="v19-apps-head"><button type="button" class="v-button v19-s" data-v13-back>AI and tools</button><i data-lucide="chevron-right" aria-hidden="true"></i><h2>Assistant apps (MCP)</h2><span class="v19-grow"></span>'+status+'</div>'+msg
   +(st.enabled?'<div class="v19-cols"><div class="v19-col">'
    +pcard('Apps','<div id="v13-targets"><p class="v19-sub">Checking your apps…</p></div><div class="v19-arow"><span class="v19-arow-name">Another app</span>'+stV19(false,'Manual setup')+'<button type="button" class="v-button v19-s" id="v13-manual" aria-expanded="false">Manual</button></div><div id="v13-manual-box" class="v19-manual" hidden><pre class="v13-code" id="v13-config">'+esc(st.setup.config)+'</pre><div class="v-row"><button type="button" class="v-button v19-s" data-v13-copy="v13-config">Copy</button></div><p class="v19-sub">Over HTTP, with the access key as a Bearer token:</p><pre class="v13-code" id="v13-url">'+esc(st.url||'Switch the connector on to see the address')+'</pre><pre class="v13-code" id="v13-token">'+esc(st.token)+'</pre><div class="v-row"><button type="button" class="v-button v19-s" data-v13-copy="v13-url">Copy address</button><button type="button" class="v-button v19-s" data-v13-copy="v13-token">Copy access key</button><button type="button" class="v-button v19-s v10-danger" id="v13-new-key">New access key</button></div></div>')
    +pcard('It may',groups.map(([k,title,help])=>'<div class="v19-trow"><div class="v19-grow"><div class="v19-trow-title">'+title+'</div><div class="v19-sub">'+help+'</div></div>'+tgV19('data-v13-perm="'+k+'"',!!st.permissions[k],title)+'</div>').join(''))
    +'</div><div class="v19-col">'
    +(Array.isArray(st.groups)?pcard('Tools it sees',st.groups.map(g=>'<div class="v19-grow-row"><span class="v19-grow">'+esc(g.title)+'</span><span class="v19-sub v19-mono">'+g.tools+'</span>'+tgV19('data-v13-group="'+esc(g.id)+'"',!!g.on,g.title)+'</div>').join(''),'<span class="v19-chip">'+st.visibleTools+' of '+st.tools+'</span>'):'')
    +pcard('Import folders',n?st.folders.map(f=>'<div class="v19-grow-row"><code class="v19-path v19-grow">'+esc(f)+'</code><button type="button" class="v-button v19-s quiet" data-v13-remove="'+esc(f)+'">Remove</button></div>').join(''):'<p class="v19-sub v19-empty">None yet. It cannot bring in media.</p>','<button type="button" class="v-button v19-s" id="v13-add-folder">Add folder</button>')
    +pcard('Recent activity',st.recent.length?'<ul class="v13-activity">'+st.recent.map(r=>'<li><span>'+time(r.at)+'</span><code>'+esc(r.tool)+'</code><span class="'+(r.ok?'ok':'bad')+'">'+(r.ok?'done':'refused'+(r.error?': '+esc(r.error):''))+'</span></li>').join('')+'</ul>':'<p class="v19-sub v19-empty">Nothing yet.</p>')
    +'</div></div>':'');
 }
 for(const box of [card,page].filter(Boolean)){
  box.querySelectorAll('[data-v13-toggle]').forEach(b=>b.onclick=()=>update({enabled:b.getAttribute('aria-checked')!=='true'}));
  box.querySelectorAll('[data-v13-perm]').forEach(b=>b.onclick=()=>update({permissions:{[b.dataset.v13Perm]:b.getAttribute('aria-checked')!=='true'}}));
  box.querySelectorAll('[data-v13-group]').forEach(b=>b.onclick=()=>update({groups:{[b.dataset.v13Group]:b.getAttribute('aria-checked')!=='true'}}));
  box.querySelectorAll('[data-v13-remove]').forEach(b=>b.onclick=()=>native.connectorRemoveFolder(b.dataset.v13Remove).then(()=>connectorSettings()).catch(fail));
  box.querySelectorAll('[data-v13-go]').forEach(b=>b.onclick=()=>window.openSettingsV17?.('assistant'));
  box.querySelectorAll('[data-v13-back]').forEach(b=>b.onclick=()=>window.openSettingsV17?.('ai'));
  copyV19(box);
 }
 const on=(id,fn)=>{const n2=$('#'+id);if(n2)n2.onclick=fn;};
 on('v13-add-folder',()=>native.connectorAddFolder().then(()=>connectorSettings()).catch(fail));
 on('v13-manual',()=>{const m=$('#v13-manual-box'),b=$('#v13-manual');m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden));});
 on('v13-new-key',()=>update({newToken:true}).then(()=>{const m=$('#v13-manual-box');if(m)m.hidden=false;S().notify('New access key made. Apps set up with the old key need the new one.');}));
 window.lucide?.createIcons();
 if(st.enabled)targetsV13(fail);
}
// Round 4, Phase I: one row per assistant app, with its status, an Add button and its manual setup.
const TARGET_STATE_V13={'connected':['Connected','ok'],'not set up':['Not added',''],'not found':['Not installed','off'],'app moved':['Set up for a moved copy: add it again','warn'],'other copy':['Set up for another copy of Video Catter','warn'],'old address':['Set up with an old address: copy the HTTP setup again','warn'],'old name':['Added under the old name: press Fix','warn'],'not allowed':['Added, but OpenCode asks before each tool: press Fix','warn']};
const REMOVED_V13={claude:'Quit Claude completely and open it again to finish.','claude-code':'Sessions that are already open keep it until they end.',antigravity:'Press Refresh under MCP Servers in Antigravity, or restart it.',codex:'Restart Codex to finish.',opencode:'Restart OpenCode to finish.'};
const added=t=>!['not set up','not found'].includes(t.state);
// 0.21, Dev build: "Connected" only says Claude Code can reach this app. Re-edit also needs its own sign-in, so the tile says when that is missing.
async function signInV21(targets,tiles,fail){
 if(!targets.some(t=>t.id==='claude-code'&&t.state==='connected'))return;
 let st=null;try{st=await native.localAi?.('available')?await native.localAi('status'):null;}catch{}
 if(!st?.cli||st.signedIn)return;const b=tiles.querySelector('[data-v21-app="claude-code"] button'),s=tiles.querySelector('[data-v21-app="claude-code"] .v19-st');if(!b||!s)return;
 s.outerHTML=stV19(false,'Connected, not signed in');b.textContent='Sign in';b.onclick=()=>native.localAi('signIn').then(()=>connectorSettings('The sign-in command is copied. Paste it in Terminal, press Enter and finish in the browser.')).catch(fail);
}
async function targetsV13(fail){
 const list=$('#v13-targets'),tiles=$('#v13-tiles');if(!list&&!tiles)return;let targets;
 try{targets=await native.connectorTargets();}catch(e){const m='<p class="v19-sub">'+esc(plain(e))+'</p>';if(list)list.innerHTML=m;if(tiles)tiles.innerHTML=m;return;}
 const install=b=>{const t=targets.find(x=>x.id===b.dataset.v13Add);b.disabled=true;native.connectorInstall(t.id).then(r=>connectorSettings('Added to '+t.name+'. '+r.restart+(r.backup?' Your previous '+t.name+' settings were saved next to the file.':''))).catch(e=>{b.disabled=false;if(/not found on this Mac/.test(plain(e))){const m=$('#v13-man-'+t.id);if(m)m.hidden=false;}fail(e);});};
 if(tiles){
  tiles.innerHTML=targets.map(t=>{const [label]=TARGET_STATE_V13[t.state]||[t.state];const ok=t.state==='connected';
   return '<div class="v19-app" data-v21-app="'+esc(t.id)+'"><span class="v19-app-name">'+esc(t.name)+'</span><div class="v19-app-foot">'+stV19(ok,label)+(ok?'<button type="button" class="v-button v19-s" data-v13-go>Manage</button>':'<button type="button" class="v-button v19-s" data-v13-add="'+esc(t.id)+'">'+(added(t)?'Fix':'Add')+'</button>')+'</div></div>';}).join('');
   signInV21(targets,tiles,fail);
  tiles.querySelectorAll('[data-v13-go]').forEach(b=>b.onclick=()=>window.openSettingsV17?.('assistant'));
  tiles.querySelectorAll('[data-v13-add]').forEach(b=>b.onclick=()=>install(b));
 }
 if(list){
  list.innerHTML=targets.map(t=>{const [label,tone]=TARGET_STATE_V13[t.state]||[t.state,''];const id='v13-man-'+t.id;
   return '<div class="v19-arow"><span class="v19-arow-name">'+esc(t.name)+'</span>'+stV19(t.state==='connected',label).replace('v19-st','v19-st '+tone)
    +(['app moved','other copy','old address','old name'].includes(t.state)?'<button type="button" class="v-button v19-s" data-v13-add="'+esc(t.id)+'">Fix</button>':'')
    +'<button type="button" class="v19-tg'+(added(t)?' on':'')+'" data-v13-switch="'+esc(t.id)+'" role="switch" aria-checked="'+added(t)+'" aria-label="'+esc(t.name)+'"'+(t.state==='not found'?' disabled':'')+'></button><button type="button" class="v-button v19-s" data-v13-show="'+id+'" aria-expanded="false">Manual</button></div>'
    +'<div id="'+id+'" class="v19-manual" hidden><p class="v19-sub">'+(t.id==='claude-code'?'Run this in Terminal:':'Put this in <code>'+esc(t.manual.file)+'</code>'+(t.id==='codex'?' (at the end of the file):':':'))+'</p><pre class="v13-code" id="'+id+'-text">'+esc(t.manual.text)+'</pre><div class="v-row"><button type="button" class="v-button v19-s" data-v13-copy="'+id+'-text">Copy</button></div>'+(t.http?'<p class="v19-sub">Over HTTP (contains your access key). '+(t.id==='claude-code'?'Run this in Terminal:':'Put this in <code>'+esc(t.http.file)+'</code>'+(t.id==='codex'?' (at the end of the file; remove an older <code>[mcp_servers.video-catter]</code> first):':' (inside its <code>mcpServers</code>):'))+'</p><pre class="v13-code" id="'+id+'-http">'+esc(t.http.text)+'</pre><div class="v-row"><button type="button" class="v-button v19-s" data-v13-copy="'+id+'-http">Copy</button></div>':'')+'</div>';}).join('');
  copyV19(list);
  list.querySelectorAll('[data-v13-show]').forEach(b=>b.onclick=()=>{const m=$('#'+b.dataset.v13Show);m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden));});
  list.querySelectorAll('[data-v13-add]').forEach(b=>b.onclick=()=>install(b));
  // 13 Dec 2026: one switch per app. On adds Video Catter to that app's settings, off takes it out again.
  list.querySelectorAll('[data-v13-switch]').forEach(b=>b.onclick=()=>{const t=targets.find(x=>x.id===b.dataset.v13Switch);if(b.getAttribute('aria-checked')!=='true'){b.dataset.v13Add=t.id;return install(b);}
   b.disabled=true;native.connectorUninstall(t.id).then(()=>connectorSettings('Removed from '+t.name+'.'+(REMOVED_V13[t.id]?' '+REMOVED_V13[t.id]:''))).catch(e=>{b.disabled=false;fail(e);});});
 }
}
window.connectorSettingsV13=connectorSettings;
// Startup: remember the export folder for the queue and tell the main process about a saved choice.
(async()=>{try{const folder=S().settings()?.exportFolder;if(folder)await native.setExportFolder(folder).catch(()=>{});queue.folder=(await native.connectorState()).exportFolder;}catch{}})();
// 0.16.1 (A12): an assistant asked for media and no folder is allowed yet: offer it here, once a minute at most.
native.onFolderNeeded?.(()=>{if(document.querySelector('#v161-folder'))return;const bar=document.createElement('div');bar.id='v161-folder';bar.className='v161-pass';bar.setAttribute('role','status');
 bar.innerHTML='<span>Your assistant wants to use your videos. Allow the folder they are in.</span><button type="button" class="v-button primary" data-a="allow">Allow a folder…</button><button type="button" class="v-button quiet" data-a="close" aria-label="Close">Not now</button>';
 bar.onclick=ev=>{const a=ev.target.closest('[data-a]')?.dataset.a;if(a==='allow')native.connectorAddFolder().then(r=>{if(r)bar.remove();}).catch(e=>S().notice?.(plain(e)));if(a==='close')bar.remove();};(document.querySelector('#visor-app')||document.body).append(bar);});
window.cmdV17={commands,changes:CHANGES,edit,project,stateOf,textBox:(s,e)=>textBoxV19(s,e)};
})();
