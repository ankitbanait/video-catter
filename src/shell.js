
(()=>{const root=document.getElementById('visor-app'),q=s=>root.querySelector(s),content=q('#v-content');const ic=n=>'<i data-lucide="'+n+'" aria-hidden="true"></i>',esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const icons=()=>globalThis.lucide?.createIcons({attrs:{width:17,height:17}});

const sampleProjects=[{id:'walkthrough',name:'Product walkthrough',type:'video',when:'Sample project',snapshot:null},{id:'update',name:'A quick team update',type:'video',when:'Sample project',snapshot:null},{id:'onboarding',name:'Onboarding guide',type:'pdf',when:'Sample document',snapshot:null}];const baseProjects=[];const localTag='vv-'+Math.random().toString(36).slice(2);const old=window.openai?.widgetState?.privateContent;let s={route:'home',projects:baseProjects,jobs:[],activeProject:'walkthrough',settings:{preview:'Automatic',local:true},pdf:{pages:[1,2,3],rotations:{},texts:{},selected:1},...(old?.prototypeVersion===3?old.app:{})};/* Round 4, Phase K: a project saved without a name showed as "undefined" on Home */for(const p of s.projects||[])if(typeof p.name!=='string'||!p.name.trim())p.name=p.type==='pdf'?'Untitled PDF':'Untitled video';let progress=0,runTimer=null,recTimer=null,recSeconds=0,recState='idle',recSource='Entire screen',returnFocus=null;const E=()=>globalThis.visorEditor;if(old?.prototypeVersion===3&&old.editorState){const p=s.projects.find(p=>p.id===s.activeProject);if(p&&!p.snapshot)p.snapshot=JSON.parse(JSON.stringify(old.editorState));}function notify(t){q('#v-status').textContent=t;}let restoring=true;function finish(){icons();persist();}function btn(text,action,cls=''){return '<button class="v-button '+cls+'" data-action="'+action+'">'+text+'</button>';}function select(id,options){return '<select class="v-select" id="'+id+'">'+options.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select>';}function field(label,html){return '<label>'+label+html+'</label>';}function header(title,sub){return '<div class="v-headline"><h1>'+title+'</h1><p class="v-muted">'+sub+'</p></div>';}function projectCard(p){queueMicrotask(()=>window.projectThumbnailV6?.(p));return '<div class="v10-project"><button class="v-card" data-project="'+p.id+'"><div class="vc-thumbwrap"><div class="v-thumb '+(p.type==='pdf'?'paper':'')+'">'+(p.type==='pdf'?'<div class="v-minipaper"></div>':'<div class="v-miniwindow"><span></span><span></span><span></span></div>')+'</div>'+(v10ProjectLength(p)?'<em class="vc-len">'+v10ProjectLength(p)+'</em>':'')+'</div><h3>'+esc(p.name)+(p.ai?' <span class="v-pill v13-ai" title="Created by an AI assistant through the connector">AI draft</span>':'')+'</h3><span class="v-small v-muted">'+v10ProjectMeta(p)+'</span></button><div class="v10-project-actions v20-more"><button type="button" class="v-button quiet v20-more-toggle" aria-haspopup="menu" aria-expanded="false" aria-label="More for '+esc(p.name)+'" title="More">'+ic('ellipsis')+'</button><div class="v20-menu" role="menu" hidden>'+(p.type==='video'?v10Button('Render…','project-render','quiet',p.id):'')+(p.versions?.length?v10Button('Undo AI edit','project-restore','quiet',p.id):'')+v10Button('Rename','project-rename','quiet',p.id)+(p.type==='video'?v10Button('Snapshots…','project-snapshots','quiet',p.id)+v10Button('Save as file…','project-file','quiet',p.id):'')+v10Button('Duplicate','project-duplicate','quiet',p.id)+v10Button('Delete','project-delete','quiet v10-danger',p.id)+'</div></div></div>';}
function route(name){/* 0.19: Projects is part of Home. 0.20: All tools was removed (AI-first); old routes go Home */if(name==='projects'||!['home','record','settings','styles','chat','editor'].includes(name))name='home';queueMicrotask(()=>aiVisibilityV15());/* 0.15 (Phase 13): the status line belongs to the page it was written on */if(name!==window.__routeV15){window.__routeV15=name;const st=q('#v-status');if(st)st.textContent='';}if(name==='editor'){if(typeof navBeforeEditorV10!=='boolean'){navBeforeEditorV10=root.classList.contains('nav-collapsed');root.classList.add('nav-collapsed');}}else if(typeof navBeforeEditorV10==='boolean'){root.classList.toggle('nav-collapsed',navBeforeEditorV10);navBeforeEditorV10=null;}E()?.pause();E()?.previewBefore(false);if(q('#flow-reviewbar'))q('#flow-reviewbar').hidden=true;if(runTimer){clearInterval(runTimer);runTimer=null;}if(recTimer){clearInterval(recTimer);recTimer=null;recState='paused';}s.route=name;q('#v-content').hidden=name==='editor';q('#v-editor-screen').hidden=name!=='editor';root.classList.toggle('editor-mode',name==='editor');if(name==='editor')requestAnimationFrame(()=>document.getElementById('vv-editor')?.focus({preventScroll:true}));root.querySelectorAll('.v-nav [data-route]').forEach(b=>{const active=b.dataset.route===(name==='chat'?'home':name);b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});if(name==='home')home();else if(name==='projects')projects();else if(name==='record')recorder();else if(name==='settings')settings();else if(name==='styles')globalThis.stylesJ?.page();else if(name==='chat')globalThis.chatV18?.page();else if(name==='editor'){const p=s.projects.find(x=>x.id===s.activeProject);q('#vv-editor .projecttitle').textContent=p?.name||'Untitled video';}icons();persistSoonV21();}
/* 0.21: opening a page drew it and then saved the whole workspace before the next frame (about 10 MB, 60 to 80 ms). The save now waits until the page is idle. */
let persistTimerV21=0;function persistSoonV21(){clearTimeout(persistTimerV21);persistTimerV21=setTimeout(()=>{persistTimerV21=0;persist();},700);}window.addEventListener('pagehide',()=>{if(persistTimerV21){clearTimeout(persistTimerV21);persistTimerV21=0;persist();}});



// Projects: search by name, sort by last edited, name or length.
let projectQueryV20='',projectSortV20='edited';
const projectLengthV20=p=>(p.snapshot?.clips||[]).filter(c=>c.asset!=='blank').reduce((n,c)=>n+c.end-c.start,0)/(p.snapshot?.speed||1);
// brand: empty states show the cat, one line in the display face and at most one button.
function catEmptyVC(line,sub,action,small){return '<div class="vc-empty'+(small?' small':'')+'"><img src="icon.svg" alt="" draggable="false"><h3>'+line+'</h3>'+(sub?'<p>'+sub+'</p>':'')+(action||'')+'</div>';}
globalThis.catEmptyVC=catEmptyVC;
document.addEventListener('click',e=>{if(!e.target.closest('[data-vc-clear-search]'))return;projectQueryV20='';const f=document.getElementById('v20-search');if(f){f.value='';f.focus();}const g=document.getElementById('v20-projects');if(g){g.innerHTML=projectListV20();icons();}});
function projectListV20(){const q2=projectQueryV20.trim().toLowerCase();let list=s.projects.filter(p=>(!q2||String(p.name).toLowerCase().includes(q2))&&(!window.__projStyleV17||(window.__projStyleV17==='*'?!p.style:p.style===window.__projStyleV17)));
 if(projectSortV20==='name')list=list.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true}));else if(projectSortV20==='length')list=list.slice().sort((a,b)=>projectLengthV20(b)-projectLengthV20(a));
 return list.length?list.map(projectCard).join(''):(q2?catEmptyVC('No project is called “'+esc(projectQueryV20)+'”','Check the spelling, or clear the search.','<button type="button" class="v-button" data-vc-clear-search>Clear search</button>',true):catEmptyVC('Nothing to cut yet','Import a video to start your first project.',btn(ic('plus')+' New video project','new-project','primary')));}
// The ⋯ menu on project cards (one open at a time; closes on a click elsewhere or Escape).
document.addEventListener('click',e=>{const t=e.target.closest('.v20-more-toggle');document.querySelectorAll('.v20-menu').forEach(m=>{if(!t||m!==t.nextElementSibling){m.hidden=true;m.previousElementSibling?.setAttribute('aria-expanded','false');}});if(t){const m=t.nextElementSibling;m.hidden=!m.hidden;t.setAttribute('aria-expanded',String(!m.hidden));e.stopPropagation();}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.v20-menu').forEach(m=>{m.hidden=true;});});
// 0.19: Settings has a left list of pages, grouped as App, AI, Library and Help (the choice is remembered).
const SETTINGS_GROUPS_V20=[['general','General',['Exports','New videos','Editor']],['appearance','Appearance',['Appearance','Theme']],['storage','Storage',['Storage','On this Mac']],['ai','AI and tools',['AI features','Draft with AI','AI that edits','Connect an AI assistant','Assistant apps (MCP)','MCP','Tools you connect','Media you generate']],['assistant','Assistant apps (MCP)',[]],['skills','Skills',['Skills']],['sounds','Sounds',['My sound library']],['styles','Edit styles',['Edit styles']],['about','About and support',['About','Support']]];
const SETTINGS_NAV_V19=[['App',['general','appearance','storage']],['AI',['ai','skills']],['Library',['sounds','styles']],['Help',['about']]];
let settingsTabV20='general';/* 0.17: "connect a tool" prompts open Settings on the right tab */window.openSettingsV17=tab=>{settingsTabV20=SETTINGS_GROUPS_V20.some(([k])=>k===tab)?tab:tab==='sound'?'sounds':'general';if(root.classList.contains('editor-mode'))window.nativeShell?.leaveEditor?.();if(s.route==='settings'&&q('.v19-settings')){settingsTabsV20();return;}route('settings');};
function settingsNavV19(){const name=k=>SETTINGS_GROUPS_V20.find(g=>g[0]===k)[1];return '<nav class="v19-snav" aria-label="Settings sections"><h1>Settings</h1>'+SETTINGS_NAV_V19.map(([g,keys])=>'<div class="v19-snav-label">'+g+'</div>'+keys.map(k=>'<button type="button" data-settings-tab="'+k+'">'+name(k)+'</button>').join('')).join('')+'</nav>';}
function settingsTabsV20(){const box=q('.v10-settings');if(!box)return;
 const group=g=>SETTINGS_GROUPS_V20.find(([k,,names])=>names.includes(g))?.[0]||'general',tab=settingsTabV20,navTab=tab==='assistant'?'ai':tab;
 box.querySelectorAll(':scope > section').forEach(sec=>{if(!sec.dataset.group)sec.dataset.group=group(sec.querySelector('h2')?.textContent.trim()||'');sec.hidden=sec.dataset.group!==tab;});
 const head=q('#v19-head');if(head){head.hidden=tab==='assistant';q('#v19-title').textContent=SETTINGS_GROUPS_V20.find(g=>g[0]===tab)?.[1]||'Settings';const note=q('#v19-note');note.hidden=tab!=='ai';}
 const nav=q('.v19-snav');if(nav){nav.onclick=e=>{const b=e.target.closest('[data-settings-tab]');if(!b)return;settingsTabV20=b.dataset.settingsTab;settingsTabsV20();content.scrollTop=0;q('.v19-main')?.scrollTo?.(0,0);};
  nav.querySelectorAll('[data-settings-tab]').forEach(b=>{const on=b.dataset.settingsTab===navTab;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});}
 if(tab==='assistant')window.connectorSettingsV13?.();}
function projects(){home();}

function clock(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function modal(title,html){E()?.pause();returnFocus=document.activeElement;q('#v-dialog-title').textContent=title;q('#v-dialog-body').innerHTML=html;q('#v-overlay').hidden=false;q('#v-dialog-close').focus();icons();}function closeModal(){if(window.nativeRecording){notify('Stop the recording to return to editing.');return;}/* 0.15.3 (Phase 6): during an export, closing asks: keep exporting or stop */if(window.exportAskV16?.())return;if(voiceTimer){clearInterval(voiceTimer);voiceTimer=null;}if(recordCountdown){clearInterval(recordCountdown);recordCountdown=null;}q('#v-dialog-body').querySelectorAll('video,audio').forEach(n=>n.pause());q('#v-dialog-body').replaceChildren();q('#v-overlay').hidden=true;returnFocus?.focus();}

function music(){window.nativeMusic();}


let flowFiles=[],wizardStep=1,wizardName='Untitled walkthrough',wizardStyle='Screen walkthrough',wizardAssets=[],batchPreset=null,exportTimer=null,voiceTimer=null,recordCountdown=null,recordTested=false;
// 0.15: what is saved for a project: the edit without view settings (tab, track view, selection).
function editorDataV15(){const e=E();return e?.saveData?e.saveData():e?.get();}
// 0.15: edits are saved 400 ms after the last change instead of on every keystroke. flushSaveV15() saves
// at once; the main process calls it before the window closes.
let saveTimerV15=0;
function autosaveSoonV15(){clearTimeout(saveTimerV15);saveTimerV15=setTimeout(()=>{saveTimerV15=0;autosave();},400);}
window.flushSaveV15=()=>{if(saveTimerV15){clearTimeout(saveTimerV15);saveTimerV15=0;autosave();}return true;};
window.addEventListener('pagehide',()=>window.flushSaveV15());
function autosave(){if(restoring)return;let p=s.projects.find(p=>p.id===s.activeProject);const data=editorDataV15();
 /* 0.15 (PR-07): edits made after the last project was deleted get a project of their own instead of being lost */
 if(!p&&data?.clips?.some(c=>c.asset&&c.asset!=='blank')){let n='Untitled video',k=2;while(s.projects.some(x=>x.name===n))n='Untitled video '+(k++);p={id:'p'+Date.now(),name:n,type:'video',when:'Saved locally',snapshot:null};s.projects.unshift(p);s.activeProject=p.id;}
 /* 0.15 (PR-08): only a real change marks a project as edited */
 if(p?.type==='video'){const changed=JSON.stringify(p.snapshot??null)!==JSON.stringify(data??null);p.snapshot=data;if(changed){p.when='Autosaved draft';p.updated=Date.now();}}const savedLabel=q('#ed-save-state');if(savedLabel)savedLabel.textContent='Draft saved on this computer';persist();}
// 0.15 (PR-02): a failed save is shown in a dialog (once per problem), and a large workspace is mentioned once.
let saveProblemV15='',largeToldV15=false;
function saveOkV15(r){if(saveProblemV15){saveProblemV15='';notify('Saving works again.');}if(r?.large&&!largeToldV15){largeToldV15=true;notify('Your projects take '+Math.round(r.size/1e6)+' MB. Deleting old projects keeps saving quick.');}}
function saveFailedV15(e){const m=e?.message||String(e);notify('Not saved: '+m);if(m===saveProblemV15)return;saveProblemV15=m;if(/paused/i.test(m))return;modal('Your changes are not being saved','<p>'+esc(m)+'</p><p class="v-muted">Keep Video Catter open. After you fix this, the next change saves everything.</p>'+btn('Show projects','go-projects','primary')+btn('OK','close','quiet'));}
// 0.19 project files: every video project is also kept as a .vcproj in the projects folder (Settings > General).
// persist() marks what changed; a project is written at most once every 4 s, at once before quitting, and one last time
// before it is removed from the list. The main process picks the file; p.file is where it said the project lives.
// A failed write never reaches the editor: it is logged and mentioned once.
let pfFolderV19='',pfProblemV19='';const pfJobsV19=new Map();
const pfSigV19=p=>(p.updated||0)+'|'+p.name,pfStateV19=p=>p.id===s.activeProject&&E()?editorDataV15():p.snapshot,pfBaseV19=f=>String(f||'').split(/[\\/]/).pop(),pfErrV19=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''),pfDoneV19=p=>!!p.file&&p.fileSig===pfSigV19(p);
function pfFolderLoadV19(){return window.native?.projectsFolder?native.projectsFolder().then(r=>{pfFolderV19=r?.folder||'';return pfFolderV19;},()=>pfFolderV19):Promise.resolve('');}
function pfChooseV19(){return native.projectsFolderChoose().then(r=>{if(!r?.folder)return null;pfFolderV19=r.folder;return r.folder;});}
async function pfWriteV19(p,state=pfStateV19(p)){if(!window.native?.projectFileAuto||!state||!Array.isArray(state.assets))return {ok:true,file:p.file||null};const sig=pfSigV19(p);
 try{const r=await native.projectFileAuto(p.id,String(p.name||''),state,p.file||null),first=p.file!==r.file;p.file=r.file;p.fileSig=sig;if(pfProblemV19){pfProblemV19='';notify('Project files are being saved again.');}if(first&&s.projects.includes(p))persist();return {ok:true,file:r.file};}
 catch(e){const m=pfErrV19(e);window.native?.diagnostic?.('project file: '+m).catch(()=>{});if(m!==pfProblemV19){pfProblemV19=m;notify('The project file could not be saved in the projects folder: '+m);}return {ok:false,file:p.file||null};}}
function pfQueueV19(p){let j=pfJobsV19.get(p.id);if(!j)pfJobsV19.set(p.id,j={timer:0,next:0,busy:null});if(j.timer||j.busy)return;j.timer=setTimeout(()=>pfRunV19(p.id),Math.max(p.file?800:50,j.next-Date.now()));}
function pfRunV19(id){const j=pfJobsV19.get(id),p=s.projects.find(x=>x.id===id);if(!j)return Promise.resolve();clearTimeout(j.timer);j.timer=0;if(j.busy)return j.busy;if(!p||pfDoneV19(p))return Promise.resolve();
 j.next=Date.now()+4000;j.busy=pfWriteV19(p).then(r=>{j.busy=null;if(!r.ok)j.next=Date.now()+30000;else if(p.file&&!pfDoneV19(p)&&s.projects.includes(p))pfQueueV19(p);},()=>{j.busy=null;});return j.busy;}
function pfTouchV19(){if(!window.native?.projectFileAuto)return;for(const p of s.projects)if(p.type==='video'&&!pfDoneV19(p)&&(p.id===s.activeProject||p.snapshot))pfQueueV19(p);}
// The file of a project as it is this instant (the state is read before anything is awaited), for the delete dialog.
function pfNowV19(p){if(!p||p.type!=='video')return Promise.resolve(null);if(pfDoneV19(p)&&p.id!==s.activeProject)return Promise.resolve(p.file);const state=pfStateV19(p),j=pfJobsV19.get(p.id);if(j){clearTimeout(j.timer);j.timer=0;}
 return Promise.race([Promise.resolve(j?.busy).then(()=>pfWriteV19(p,state)).then(r=>r.file),new Promise(r=>setTimeout(()=>r(p.file||null),2500))]);}
function pfNoticeV19(text,file){notify(text);const st=q('#v-status');if(!st||!file||!window.native?.projectFileReveal)return;const b=document.createElement('button');b.type='button';b.className='v-button quiet v19-s';b.textContent=vvPath.revealLabel();b.onclick=()=>native.projectFileReveal(file).catch(e=>notify(pfErrV19(e)));st.append(' ',b);}
window.flushProjectFilesV19=()=>{const all=[];for(const [id,j] of pfJobsV19){if(j.busy)all.push(j.busy.then(()=>j.timer?pfRunV19(id):null));else if(j.timer)all.push(pfRunV19(id));}return Promise.race([Promise.allSettled(all).then(()=>true),new Promise(r=>setTimeout(()=>r(false),4000))]);};
pfFolderLoadV19();
function persist(){if(restoring)return;/* 0.19 project files */try{pfTouchV19();}catch{}const app={...s,projects:s.projects.map(p=>p.id===s.activeProject?{...p,snapshot:editorDataV15()}:p),route:s.route==='tool'?'home':s.route};window.openai.setWidgetState({privateContent:{prototypeVersion:3,app,editorState:editorDataV15()}}).then(saveOkV15,saveFailedV15);}
function home(){/* 0.19: one page for starting and for continuing; the projects list, its search and its exports live here */
const jobs=s.jobs||[],styles=[...new Set(s.projects.map(p=>p.style).filter(Boolean))];
const starts=[];/* 0.20 (phase 3): Home starts with one prompt box; the old start tiles are small links under it */
content.innerHTML='<div class="h19-home">'+'<section class="h21-hero" aria-label="Make a video with AI"><h1 class="h21-title">What do you want to make?</h1>'
+'<div class="h21-box"><textarea id="h20-text" rows="3" maxlength="4000" aria-label="Describe the video" placeholder="A 30 second reel on why sunsets are orange, calm and simple, in Hinglish"></textarea>'
+'<div id="h21-chips" class="h21-chips" hidden></div>'
+'<div id="h21-link" class="h21-link" hidden><input type="url" id="h21-url" class="v-input" maxlength="500" placeholder="https://" aria-label="Link to a reference video"><button type="button" class="v-button" data-flow="ask-link-add">Add</button><button type="button" class="v-button quiet" data-flow="ask-link" aria-label="Close">'+ic('x')+'</button></div>'
+'<div class="h21-bar"><button type="button" class="h21-tool" data-flow="ask-footage">'+ic('film')+'<span>Footage</span></button><button type="button" class="h21-tool" data-flow="ask-folder">'+ic('folder')+'<span>Folder</span></button><button type="button" class="h21-tool" data-flow="ask-reference" aria-label="Add a reference video" title="A video to make yours like">'+ic('copy')+'<span>Reference</span></button><button type="button" class="h21-tool" data-flow="ask-link" aria-label="Add a reference video from a link" title="A YouTube, Instagram, Pinterest or other video link to make yours like">'+ic('link')+'<span>Link</span></button>'
+'<span class="h21-grow"></span>'+(globalThis.kindsV21?'<select class="h21-kind" id="h21-kind" aria-label="Kind of video" title="Kind of video"><option value="">Any kind</option>'+globalThis.kindsV21.KINDS.map(k=>'<option value="'+k.id+'"'+(k.id===(localStorage.getItem('vc-kind-v21')||'')?' selected':'')+'>'+esc(k.name)+'</option>').join('')+'</select>':'')+'<button type="button" class="h21-model" id="h21-model" data-flow="ask-model" aria-haspopup="menu">'+ic('cpu')+'<span id="h21-model-name">Model</span>'+ic('chevron-down')+'</button><button type="button" class="v-button primary h21-start" data-flow="ask-go">'+ic('sparkles')+' Start</button></div></div>'
+'<div id="h21-recent" class="h21-recent" hidden></div></section>'
+'<div class="h19-starts">'+starts.map(([i,t,d,a,c])=>'<button type="button" class="h19-start'+(c?' '+c:'')+'" data-flow="'+a+'"><span class="h19-start-ic">'+ic(i)+'</span><span class="h19-start-tx"><b>'+t+'</b><small>'+d+'</small></span>'+ic('arrow-right')+'</button>').join('')+'</div>'
+'<section class="h19-projects"><div class="h19-phead"><h2>Projects'+(s.projects.length?' <span class="h19-count">'+s.projects.length+'</span>':'')+'</h2><div class="v-row h21-pacts">'+btn(ic('folder-open')+' Open project file','open-project-file','quiet')+'<button class="v-button" data-flow="start-edit">'+ic('plus')+' New video</button></div>'
+(s.projects.length?'<div class="v20-find"><label class="v20-search">'+ic('search')+'<input type="search" id="v20-search" placeholder="Search projects" aria-label="Search projects" value="'+esc(projectQueryV20)+'"></label><div class="v20-sort vc-chips" id="v20-sort" role="group" aria-label="Sort projects">'+[['edited','Last edited'],['name','Name'],['length','Length']].map(([k,n])=>'<button type="button" class="vc-chip" data-sort="'+k+'" aria-pressed="'+(projectSortV20===k)+'">'+n+'</button>').join('')+'</div>'
+(styles.length?'<div class="v20-sort vc-chips" id="v17-pstyle" role="group" aria-label="Filter by style">'+[['','All'],...styles.map(x=>[x,/^[a-z]+(-[a-z0-9]+)+$/.test(x)?x.charAt(0).toUpperCase()+x.slice(1).replace(/-/g,' '):x]),['*','No style']].map(([k,n])=>'<button type="button" class="vc-chip" data-pstyle="'+esc(k)+'" aria-pressed="'+((window.__projStyleV17||'')===k)+'">'+esc(n)+'</button>').join('')+'</div>':'')+'</div>':'')+'</div>'
+(s.projects.length?'<div class="v-grid h19-grid" id="v20-projects">'+projectListV20()+'</div>':'<button type="button" class="h19-empty" data-flow="start-edit"><span class="h19-start-ic">'+ic('film')+'</span><b>No projects yet</b><span class="v-button primary">'+ic('plus')+' New video</span></button>')+'</section>'
+'<div id="v13-queue"></div>'+(jobs.length?'<section><div class="h19-phead"><h2>Exports</h2></div>'+jobs.map(v10Job).join('')+'</section>':'')
+'</div>';
const page=q('.h19-home'),redraw=()=>{const g=q('#v20-projects');if(g){g.innerHTML=projectListV20();icons();}};

/* files dropped anywhere on Home start a new project with them */
page.ondragover=e=>{if(e.dataTransfer.types.includes('Files')&&q('#v-overlay').hidden){e.preventDefault();page.classList.add('vc-np-target');}};page.ondragleave=e=>{if(!page.contains(e.relatedTarget))page.classList.remove('vc-np-target');};page.ondrop=e=>{page.classList.remove('vc-np-target');const list=[...e.dataTransfer.files];if(!list.length||!q('#v-overlay').hidden)return;e.preventDefault();newProject(list);};
const i=q('#v20-search'),o=q('#v20-sort'),ps=q('#v17-pstyle');if(i)i.oninput=()=>{projectQueryV20=i.value;redraw();};
if(o)o.onclick=e=>{const b=e.target.closest('button[data-sort]');if(!b)return;projectSortV20=b.dataset.sort;o.querySelectorAll('button[data-sort]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));redraw();};
if(ps)ps.onclick=e=>{const b=e.target.closest('button[data-pstyle]');if(!b)return;window.__projStyleV17=b.dataset.pstyle;ps.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));redraw();};
window.renderQueueV13?.draw();homeAskV21();const tx=q('#h20-text');if(tx)tx.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();q('[data-flow=ask-go]')?.click();}};}
/* 0.21: Home's prompt box: what was added (clips, a folder, a reference), the model that answers, and earlier conversations */
function homeAskV21(){const a=window.__askV20||{footage:[],reference:null},box=q('#h21-chips');if(box){const chips=[];if(a.footage.length)chips.push('<span class="h21-chip">'+ic(a.folder?'folder':'film')+'<b>'+esc(a.folder||(a.footage.length+' clip'+(a.footage.length>1?'s':'')))+'</b>'+(a.folder?'<small>'+a.footage.length+' files</small>':'')+'<button type="button" data-flow="ask-remove" data-what="footage" aria-label="Remove the footage">'+ic('x')+'</button></span>');if(a.reference)chips.push('<span class="h21-chip">'+ic('copy')+'<b>'+esc(a.reference.name)+'</b><small>Reference</small><button type="button" data-flow="ask-remove" data-what="reference" aria-label="Remove the reference">'+ic('x')+'</button></span>');if(a.busy)chips.push('<span class="h21-chip busy">'+ic('loader')+'<b>'+esc(a.busy)+'</b></span>');if(a.error)chips.push('<span class="h21-chip err" role="alert">'+ic('triangle-alert')+'<b>'+esc(a.error)+'</b><button type="button" data-flow="ask-remove" data-what="error" aria-label="Dismiss">'+ic('x')+'</button></span>');box.innerHTML=chips.join('');box.hidden=!chips.length;}
 const C=globalThis.chatV18,rec=q('#h21-recent');if(rec&&C?.recent){const list=C.recent().slice(0,6);rec.innerHTML=list.map(c=>'<button type="button" class="h21-conv" data-flow="ask-open" data-id="'+esc(c.id)+'">'+ic('message-square')+'<span>'+esc(c.title)+'</span></button>').join('');rec.hidden=!list.length;}
 const name=q('#h21-model-name');if(name&&C?.brains)C.brains().then(()=>{const n=q('#h21-model-name'),b=C.brain();if(n){n.textContent=b?b.group+' · '+String(b.label).split('/').pop():'Connect an AI';n.parentElement.title=b?b.group+' · '+b.label:'';}}).catch(()=>{});icons();}
// 7 Dec 2026: New video project asks for a name first, then media and shape, and opens the editor on Create project.
// The files are read with the same pick / importPaths calls as before; nothing is copied or uploaded.
const NP_SHAPES=[['original','Match video',''],['16/9','Landscape','16:9'],['9/16','Vertical','9:16'],['1/1','Square','1:1'],['4/5','Portrait','4:5']];
let npV={files:[],named:false,shape:'original',busy:false};
const npTime=d=>{d=Math.round(d||0);return Math.floor(d/60)+':'+String(d%60).padStart(2,'0');};
const npShapeOf=a=>{let w,h;try{[w,h]=String(window.editorModelV5.canvasFor(a)).split('/').map(Number);}catch{return '';}if(!(w>0&&h>0))return '';if(Number.isInteger(w)&&Number.isInteger(h)){let x=w,y=h;while(y)[x,y]=[y,x%y];if(w/x<=32&&h/x<=32)return w/x+':'+h/x;}return Math.abs(w/h-1)<.02?'Square':w>h?'Landscape':'Vertical';};
function npUnique(name){let n=name,k=2;while(s.projects.some(p=>p.name===n))n=name+' '+(k++);return n;}
function npRows(){const box=q('#vc-np-files');if(!box)return;box.innerHTML=npV.files.map((a,i)=>'<li class="vc-np-file"><span class="vc-np-thumb">'+(a.kind==='image'?'<img alt="" src="'+esc(a.url)+'">':a.kind==='video'?'<video muted preload="metadata" src="'+esc(a.url)+'#t=0.5"></video>':ic('music'))+'</span><span class="vc-np-fname">'+esc(a.name)+'</span><span class="vc-np-meta">'+(a.kind==='image'?'Photo':a.kind==='audio'?npTime(a.duration)+' · Sound':npTime(a.duration)+(npShapeOf(a)?' · '+esc(npShapeOf(a)):''))+'</span><button type="button" class="vc-np-remove" data-np-remove="'+i+'" aria-label="Remove '+esc(a.name)+'">'+ic('x')+'</button></li>').join('');box.hidden=!npV.files.length;
 const v=npV.files.find(a=>a.kind==='video')||npV.files.find(a=>a.kind==='image'),m=q('[data-np-shape="original"] small');if(m)m.textContent=v?npShapeOf(v):'First clip';icons();}
function npAdd(list){const ok=(list||[]).filter(a=>['video','image','audio'].includes(a?.kind)),bad=(list||[]).length-ok.length,msg=q('#vc-np-msg');
 for(const a of ok)if(!npV.files.some(x=>x.id===a.id))npV.files.push(a);
 if(msg){msg.textContent=bad?(bad===1?'One file was left out: ':bad+' files were left out: ')+'the editor takes videos, photos and sound.':'';msg.hidden=!bad;}
 const f=q('#vc-np-name');if(f&&!npV.named&&npV.files[0])f.value=npUnique(npV.files[0].name.replace(/\.[^.]+$/,''));npRows();}
// 0.15.5 (P1): open a .vcproj as a new project.
async function openProjectFileV155(){try{const r=await window.native.projectFileOpen();if(!r)return;/* 0.19 project files: a project's own file that is already in the list opens that project */if(r.file){const have=s.projects.find(p=>p.type==='video'&&p.file===r.file);if(have){openProject(have.id);notify('This project is already in your list.');return;}}const id='p'+Date.now()+Math.random().toString(36).slice(2,6);
 s.projects.unshift({id,name:String(r.name||'Shared project').slice(0,80),type:'video',when:'Saved locally',updated:Date.now(),snapshot:r.state,.../* 0.19 project files */(r.file?{file:r.file}:{})});persist();openProject(id);
 const warn=[];if(r.missing?.length)warn.push('Missing media: '+r.missing.join(', ')+'. Relink it from the media panel.');
 if(r.newer)warn.push('This project was made in Video Catter '+r.newer+', newer than this one. Update Video Catter if something looks different.');
 /* 0.16.1 (P1, G2): fonts the project uses that this computer does not have show in DM Sans until added */
 const used=new Set([...(r.state?.elements||[]).map(e=>e.font),r.state?.captionFont].filter(Boolean).map(String));const have=new Set((window.titleModelV11?.fonts||[]).map(f=>f[0]));try{for(const f of document.fonts)have.add(String(f.family).replace(/^["']|["']$/g,''));}catch{}
 const gone=[...used].filter(f=>!have.has(f));if(gone.length)warn.push('Fonts not on this computer: '+gone.join(', ')+'. They show in DM Sans until you add them (Import a font… in the font menu).');
 if(warn.length)setTimeout(()=>notify(warn.join(' ')),400);}
 catch(e){notify(String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''));}}
function newProject(files){npV={files:[],named:false,shape:/^\d+\/\d+$/.test(s.settings?.canvas||'')?s.settings.canvas:'original',busy:false};
 modal('New video project','<div class="vc-np">'
  +'<label class="vc-np-label" for="vc-np-name">Project name</label><input class="v-input" id="vc-np-name" maxlength="80" autocomplete="off" value="'+esc(npUnique('Untitled project'))+'">'
  +/* 0.19 project files */'<div class="v-row v-small v-muted" id="vc-np-where"><span id="vc-np-folder" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><button type="button" class="v-button quiet v19-s" id="vc-np-folder-change">Change</button></div>'
  +'<span class="vc-np-label">Media</span><div class="vc-np-drop" id="vc-np-drop">'+ic('upload')+'<span>Drop videos, photos or sound here, or</span><button type="button" class="v-button" id="vc-np-choose">Choose files</button></div>'
  +'<p class="vc-np-msg" id="vc-np-msg" role="status" hidden></p><ul class="vc-np-files" id="vc-np-files" hidden></ul>'
  +'<span class="vc-np-label">Shape</span><div class="vc-np-shapes" role="radiogroup" aria-label="Shape">'+NP_SHAPES.map(([v,t,r])=>'<button type="button" role="radio" data-np-shape="'+v+'" aria-checked="'+(npV.shape===v)+'"><span class="vc-np-frame" data-r="'+v+'"></span><span>'+t+'</span><small>'+(r||'First clip')+'</small></button>').join('')+'</div>'
  +'<label class="vc-np-check"><input type="checkbox" id="vc-np-captions"><span>Make captions when it opens</span></label>'
  +'<div class="vc-np-actions"><button type="button" class="v-button quiet" id="vc-np-record">'+ic('screen-share')+'Record screen instead</button><span></span><button type="button" class="v-button" id="vc-np-cancel">Cancel</button><button type="button" class="v-button primary" id="vc-np-create">Create project</button></div></div>');
 const name=q('#vc-np-name'),drop=q('#vc-np-drop');name.focus();name.select();
 /* 0.19 project files */{const where=()=>{const f=q('#vc-np-folder');if(f){f.textContent=pfFolderV19?'Saved in '+vvPath.home(pfFolderV19):'';f.title=pfFolderV19;}};where();pfFolderLoadV19().then(where);q('#vc-np-folder-change').onclick=()=>pfChooseV19().then(()=>{where();name.focus();}).catch(e=>notify(pfErrV19(e)));}
 name.oninput=()=>{npV.named=true;name.removeAttribute('aria-invalid');};
 name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();q('#vc-np-create').click();}};
 q('#vc-np-choose').onclick=()=>window.nativeToolImport(null,['video','image','audio']).then(npAdd).catch(e=>notify(e.message||String(e)));
 drop.ondragover=e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();drop.classList.add('dragging');};
 drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('dragging');};
 drop.ondrop=e=>{e.preventDefault();e.stopPropagation();drop.classList.remove('dragging');const list=[...e.dataTransfer.files];if(list.length)window.nativeToolImport(list).then(npAdd).catch(err=>notify(err.message||String(err)));};
 q('#vc-np-files').onclick=e=>{const b=e.target.closest('[data-np-remove]');if(!b)return;npV.files.splice(+b.dataset.npRemove,1);npRows();};
 q('.vc-np-shapes').onclick=e=>{const b=e.target.closest('[data-np-shape]');if(!b)return;npV.shape=b.dataset.npShape;document.querySelectorAll('[data-np-shape]').forEach(x=>x.setAttribute('aria-checked',String(x===b)));};
 q('#vc-np-cancel').onclick=()=>closeModal();
 q('#vc-np-record').onclick=()=>{closeModal();route('record');};
 q('#vc-np-create').onclick=()=>npCreate();
 if(files?.length)window.nativeToolImport(files).then(npAdd).catch(e=>notify(e.message||String(e)));}
async function npCreate(){if(npV.busy)return;const f=q('#vc-np-name'),name=f.value.trim();
 if(!name){f.setAttribute('aria-invalid','true');const m=q('#vc-np-msg');m.textContent='Type a name for the project.';m.hidden=false;f.focus();return;}
 npV.busy=true;const captions=q('#vc-np-captions').checked,files=npV.files.slice(),shape=npV.shape,named=!/^Untitled project( \d+)?$/.test(name);
 if(files.length){await window.nativeImport(true,files,{name,shape,named});
  if(captions&&files.some(a=>a.hasAudio))setTimeout(()=>{const b=document.createElement('button');b.dataset.native='generate-captions';document.body.append(b);window.nativeClick?.({target:b,preventDefault(){}});b.remove();},300);
  else if(captions)notify('No speech audio to caption yet. Add footage, then use Captions > Generate.');}
 else{const st=E().blank();if(/^\d+\/\d+$/.test(shape)){st.ratio=shape;st.originalRatio=shape;st.canvasChosen=true;}
  window.nativeShell.project(name,{named});E().set(st);closeModal();window.dispatchEvent(new Event('vv-editor-change'));
  if(captions)notify('Add footage, then use Captions > Generate.');}
 npV.busy=false;}


function openProject(id){autosave();const p=s.projects.find(p=>p.id===id);if(!p)return;s.activeProject=id;if(p.snapshot)E().set(p.snapshot);route('editor');}
function magic(){window.nativeMagic();}




// 0.15 (Phase 30): a simpler Export window. Quality is chosen by its result (720p / 1080p / 4K), one line says what
// you will get and how big it is, and the rest (format, frame rate, captions, GIF width, audio format) is under
// More settings. The ids are the ones nativeExport reads.
function exportFlow(){const e=E().get(),d=e.clips.reduce((n,c)=>n+c.end-c.start,0)/e.speed;
 /* 0.15.3 (Phase 6): one screen with the file name and the folder it goes to (no second step), a picture of the video in
    its shape, short button rows instead of drop-downs, and the size beside the Export button. The last choices are kept. */
 let last={};try{last=JSON.parse(localStorage.getItem('vv-export-last')||'{}')||{};}catch{}
 const pick=(v,list,dflt)=>list.includes(v)?v:dflt,hasCaps=!!(e.transcript||[]).length;
 const P={quality:pick(last.quality,['720p','1080p','4K UHD'],'1080p'),format:pick(last.format,['MP4','MOV','WebM','GIF','Audio only'],'MP4'),fps:pick(last.fps,['Automatic','24 fps','30 fps','60 fps'],'Automatic'),captions:pick(last.captions,['Burn into video','Separate SRT','None'],'Burn into video'),gif:pick(last.gif,['640 px','480 px','320 px'],'640 px'),audio:pick(last.audio,['MP3','WAV','M4A'],'MP3')};
 const seg=(id,label,opts,cur)=>'<div class="x16-row" id="'+id+'-row"><span class="x16-label" id="'+id+'-label">'+label+'</span><div class="x16-seg" role="radiogroup" aria-labelledby="'+id+'-label">'+opts.map(([v,t])=>'<button type="button" role="radio" data-x16="'+id+'" data-val="'+esc(v)+'" aria-checked="'+(v===cur)+'">'+t+'</button>').join('')+'</div></div>';
 const opt=(list,cur)=>list.map(v=>'<option'+(v===cur?' selected':'')+'>'+v+'</option>').join('');
 const name=(()=>{try{return window.nativeShell?.workspace?.name?.()||''}catch{return ''}})()||'Video Catter export';
 const [ra,rb]=String(e.ratio||'16/9').split('/').map(Number);
 const qualities=[['720p','720p','Smaller file'],['1080p','1080p','Recommended'],['4K UHD','4K','Sharpest']];
 modal('Export','<div class="v30-export x16-export">'
  +'<div class="x16-top"><div class="x16-thumb" style="aspect-ratio:'+(ra||16)+'/'+(rb||9)+'"></div><div class="x16-file">'
   +'<label class="x16-name"><span class="v-sr">File name</span><input class="v-input" id="x16-name" maxlength="80" spellcheck="false" value="'+esc(name)+'"><span id="x16-ext">.mp4</span></label>'
   +'<div class="x16-folder"><i data-lucide="folder"></i><span id="x16-folder" title="">Export folder</span><button type="button" class="v-button quiet" id="x16-change">Change</button></div></div></div>'
  +'<div class="v30-quality" role="radiogroup" aria-label="Quality">'+qualities.map(([v,t,dsc])=>'<button type="button" role="radio" class="v30-q'+(v===P.quality?' selected':'')+'" aria-checked="'+(v===P.quality)+'" data-quality="'+v+'"'+(v==='4K UHD'?' title="Sharper on large screens. It does not add detail your footage does not have."':'')+'><strong>'+t+'</strong><span>'+dsc+'</span></button>').join('')+'</div>'
  +seg('x16-format','Format',[['MP4','MP4'],['MOV','MOV'],['WebM','WebM'],['GIF','GIF'],['Audio only','Audio']],P.format)
  +seg('x16-fps','Frame rate',[['Automatic','Auto'],['24 fps','24'],['30 fps','30'],['60 fps','60']],P.fps)
  +(hasCaps?seg('x16-captions','Captions',[['Burn into video','In video'],['Separate SRT','SRT file'],['None','None']],P.captions):'')
  +seg('x16-gif','GIF width',[['640 px','640'],['480 px','480'],['320 px','320']],P.gif)
  +seg('x16-audio','Audio',[['MP3','MP3'],['WAV','WAV'],['M4A','M4A']],P.audio)
  +'<div hidden>'+select('v-export-format',['MP4','MOV','WebM','GIF','Audio only'])+select('v-export-fps',['Automatic','Match source','24 fps','30 fps','60 fps'])+select('v-export-captions',['Burn into video','Separate SRT','None'])+select('v-export-resolution',['1080p','720p','4K UHD'])
   +'<label id="v30-gif"><select class="v-select" id="flow-gif-width">'+opt(['640 px','480 px','320 px'],P.gif)+'</select></label><label id="v30-audio"><select class="v-select" id="flow-audio-format">'+opt(['MP3','WAV','M4A'],P.audio)+'</select></label></div>'
  +'<div class="x16-foot flow-export-estimate"><div class="x16-sum"><span id="v30-what"></span><strong id="flow-estimate">~'+(d*.75).toFixed(1)+' MB</strong></div><div class="x16-actions" id="x16-actions"><button class="v-button primary v30-go" data-flow="export-start" id="v30-export">Export</button></div></div></div>');
 const res=q('#v-export-resolution'),fmt=q('#v-export-format'),fpsSel=q('#v-export-fps'),capSel=q('#v-export-captions');
 res.value=P.quality;fmt.value=P.format;fpsSel.value=P.fps;capSel.value=hasCaps?P.captions:'None';
 const target={'x16-format':fmt,'x16-fps':fpsSel,'x16-captions':capSel,'x16-gif':q('#flow-gif-width'),'x16-audio':q('#flow-audio-format')};
 root.querySelectorAll('[data-x16]').forEach(b=>b.onclick=()=>{const k=b.dataset.x16;root.querySelectorAll('[data-x16="'+k+'"]').forEach(x=>x.setAttribute('aria-checked',String(x===b)));target[k].value=b.dataset.val;updateEstimate();});
 root.querySelectorAll('[data-quality]').forEach(b=>b.onclick=()=>{if(b.disabled)return;root.querySelectorAll('[data-quality]').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-checked',String(x===b));});res.value=b.dataset.quality;updateEstimate();});
 window.exportPrefsV16={save:()=>{try{localStorage.setItem('vv-export-last',JSON.stringify({quality:res.value,format:fmt.value,fps:fpsSel.value,captions:hasCaps?capSel.value:P.captions,gif:q('#flow-gif-width').value,audio:q('#flow-audio-format').value}));}catch{}}};
 // A picture of the first frame, from the timeline's filmstrip.
 {const f=document.querySelector('#vt-tracks .vt-video .v5-filmstrip i'),bg=f&&getComputedStyle(f).backgroundImage;if(bg&&bg!=='none')q('.x16-thumb').style.backgroundImage=bg;}
 // Where it is saved: the export folder (Settings), changed here as well.
 const showFolder=f=>{const el=q('#x16-folder');if(!el)return;const parts=String(f||'').split(/[\\/]/).filter(Boolean);el.textContent=parts.slice(-2).join(' › ')||'Export folder';el.title=f||'';};
 native.connectorState?.().then(st=>showFolder(st?.exportFolder)).catch(()=>{});
 q('#x16-change').onclick=()=>native.chooseFolder().then(folder=>{if(!folder)return;const st=s.settings||(s.settings={});st.exportFolder=folder;persist();showFolder(folder);}).catch(err=>notify(String(err?.message||err).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')));
 q('#x16-name').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();q('#v30-export').click();}};
 // The vertical / square / portrait versions button (added by the render queue) sits beside Export as a small button.
 setTimeout(()=>{const b=q('#v13-export-queue'),row=q('#x16-actions');if(b&&row){b.className='v-button quiet x16-shapes';b.innerHTML='<i data-lucide="copy-plus"></i><span>Other shapes</span>';b.title='Also make vertical, square or portrait versions';row.prepend(b);icons();}},0);
 function updateEstimate(){const f=fmt.value,r=res.value,still=['GIF','Audio only'].includes(f);
 root.querySelectorAll('[data-quality]').forEach(x=>{x.disabled=still;});q('#x16-gif-row').hidden=f!=='GIF';q('#x16-audio-row').hidden=f!=='Audio only';q('#x16-fps-row').hidden=f==='Audio only';if(q('#x16-captions-row'))q('#x16-captions-row').hidden=f==='Audio only'||f==='GIF';
 const af=q('#flow-audio-format')?.value||'MP3',ext=f==='Audio only'?af.toLowerCase():f==='GIF'?'gif':f.toLowerCase();q('#x16-ext').textContent='.'+ext;
 /* 0.15 (AU-06): the same sizes and bitrates the export uses. AU-07: GIFs are capped at 15 fps and warned about when long. */
 const ht=r.startsWith('4K')?2160:r.startsWith('720')?720:1080;let w=ra>=rb?ht*ra/rb:ht,h=ra>=rb?ht:ht*rb/ra;const big=Math.max(w,h);if(big>4096){w*=4096/big;h*=4096/big;}
 const fpsN=window.exportFpsV15?window.exportFpsV15(e,fpsSel.value):(parseInt(fpsSel.value)||30),fps=f==='GIF'?Math.min(15,fpsN):fpsN;let mb;
 const gw=parseInt(q('#flow-gif-width')?.value)||640;
 if(f==='Audio only')mb=d*(af==='WAV'?1536e3:256e3)/8/1e6;
 else if(f==='GIF'){const gh=gw*h/w;mb=d*gw*gh*fps*.08/1e6;}
 else if(f==='WebM')mb=d*(w*h*fps*.05+128e3)/8/1e6;
 else mb=d*(Math.min(80e6,Math.max(4e6,w*h*fps*.2))+192e3)/8/1e6;
 q('#flow-estimate').textContent='~'+(mb<10?mb.toFixed(1):Math.round(mb))+' MB';
 const len=d<60?d.toFixed(1)+' s':Math.floor(d/60)+' min '+Math.round(d%60)+' s';
 q('#v30-what').textContent=(f==='Audio only'?af:f==='GIF'?'GIF · '+gw+' px':Math.round(w/2)*2+' × '+Math.round(h/2)*2+' · '+fps+' fps')+' · '+len;
 let warn=q('#v15-export-warn');if(!warn){warn=document.createElement('p');warn.id='v15-export-warn';warn.className='v-small v15-warn';q('.x16-foot').before(warn);}
 warn.textContent=f==='GIF'&&d>15?'GIFs longer than 15 seconds get large and choppy. MP4 is smaller and smoother.':big>4096?'This shape is too wide for full 4K, so it exports at '+Math.round(w/2)*2+' × '+Math.round(h/2)*2+'.':'';warn.hidden=!warn.textContent;}
 updateEstimate();icons();q('#v30-export').focus();}
function startExport(){window.nativeExport();}
function recorder(){window.nativeRecorder();}

function voiceover(){window.nativeVoice();}
function frame(){window.nativeFrame();}
// START SHELL V10 — Settings page, project actions and the exports list.
function v10Button(text,action,cls='',data=''){return '<button class="v-button '+cls+'" data-v10="'+action+'"'+(data?' data-v10-id="'+esc(data)+'"':'')+'>'+text+'</button>';}
function v10Version(){return root.querySelector('.v-brand')?.dataset.version||'';}
function v19Card(group,title,body,attrs){return '<section class="v19-card" data-group="'+group+'"'+(attrs||'')+'><h2 class="v19-card-title">'+title+'</h2>'+body+'</section>';}
function v19Row(label,ctl){return '<div class="v19-srow"><div class="v19-srow-label">'+label+'</div><div class="v19-srow-ctl">'+ctl+'</div></div>';}
function v19Seg(id,label,opts,val){return '<div class="v19-seg" role="radiogroup" aria-label="'+label+'" data-seg="'+id+'">'+opts.map(([k,n])=>'<button type="button" role="radio" aria-checked="'+(k===val)+'"'+(k===val?' class="on"':'')+' data-v="'+k+'">'+n+'</button>').join('')+'</div>';}
window.setShowAIV19=on=>{(s.settings||(s.settings={})).showAI=!!on;persist();aiVisibilityV15();};
/* 0.21: Settings > Skills lists what the AI here knows: craft, footage workflows, presets, and the styles it can make */
async function skillsV21(){const box=q('#k21-skills');if(!box||!window.native?.skillsV21)return;let d,cat=null;try{d=await window.native.skillsV21();}catch(e){box.innerHTML='<h2 class="v19-card-title">Skills</h2><p class="v-muted">'+esc(e.message||String(e))+'</p>';return;}try{cat=await window.native.styles('catalog');}catch{}if(!box.isConnected)return;
 const groups=[...d.groups];if(cat){const kinds={};for(const x of [...(cat.reels||[]),...(cat.styles||[])]){const k=x.group||x.category||'Styles';(kinds[k]=kinds[k]||[]).push({name:x.name,about:x.short||x.summary||''});}for(const [k,items] of Object.entries(kinds))groups.push({id:'style-'+k,name:'Edit styles · '+k,items});}
 const total=groups.reduce((n,g)=>n+g.items.length,0);
 box.innerHTML='<h2 class="v19-card-title">Skills <span class="h19-count">'+total+'</span></h2><label class="v20-search k21-find">'+ic('search')+'<input type="search" id="k21-q" placeholder="Search skills" aria-label="Search skills"></label><div id="k21-list"></div>';
 const draw=()=>{const f=(q('#k21-q')?.value||'').trim().toLowerCase(),list=q('#k21-list');if(!list)return;list.innerHTML=groups.map(g=>{const items=f?g.items.filter(x=>(x.name+' '+x.about).toLowerCase().includes(f)):g.items;if(!items.length)return '';return '<details class="k21-group"'+(f?' open':'')+'><summary><b>'+esc(g.name)+'</b><span class="h19-count">'+items.length+'</span></summary><ul>'+items.map(x=>'<li><b>'+esc(x.name)+'</b>'+(x.about?'<span class="v-muted">'+esc(x.about)+'</span>':'')+'</li>').join('')+'</ul></details>';}).join('')||'<p class="v-muted">Nothing matches.</p>';};
 draw();q('#k21-q').oninput=draw;icons();}
function settings(){queueMicrotask(settingsTabsV20);queueMicrotask(skillsV21);
 const st=s.settings||(s.settings={}),folder=st.exportFolder||'',win=window.native?.platform==='win32',theme=st.theme||'system';
 content.innerHTML='<div class="v19-settings">'+settingsNavV19()+'<div class="v19-main"><div class="v19-head" id="v19-head"><h2 id="v19-title">General</h2><span class="v19-head-note" id="v19-note" hidden>'+ic('shield-check')+(win?'Keys stay encrypted with your Windows account.':'Keys stay in the macOS keychain.')+' Each service bills your account.</span></div><div class="v10-settings">'
  +v19Card('general','Exports',v19Row('Save to','<code class="v19-path">'+esc(folder||((win?'Videos':'Movies')+' › Video Catter'))+'</code>'+v10Button('Choose folder','settings-folder','v19-s')+(folder?v10Button('Clear','settings-folder-clear','v19-s quiet'):'')))
  +/* 0.19 project files */v19Card('general','Projects',v19Row('Projects folder','<code class="v19-path" title="'+esc(pfFolderV19)+'">'+esc(vvPath.home(pfFolderV19))+'</code>'+v10Button('Change','settings-projects-folder','v19-s')))
  +v19Card('general','New videos',v19Row('Canvas shape',v19Seg('canvas','Canvas shape',[['original','First clip'],['16/9','16:9'],['9/16','9:16'],['1/1','1:1'],['4/5','4:5']],st.canvas||'original'))+v19Row('Caption language',v19Seg('language','Caption language',[['auto','Automatic'],['en','English'],['hi','Hindi']],st.captionLanguage||'auto')))
  +v19Card('general','Editor',v19Row('Keyboard shortcuts',v10Button('Open','settings-shortcuts','v19-s'))+v19Row('Panel sizes',v10Button('Reset','settings-layout','v19-s')))
  +v19Card('general','Appearance',v19Row('Theme',v19Seg('theme','Theme',[['light','Light'],['dark','Dark'],['system','Match system']],theme)))
  +v19Card('appearance','Theme','<div class="v15-theme-tiles" role="radiogroup" aria-label="Theme">'+[['light','Light'],['dark','Dark'],['system','Match system']].map(([k,n])=>'<button type="button" role="radio" class="v15-theme-tile'+(theme===k?' on':'')+'" aria-checked="'+(theme===k)+'" data-theme-choice="'+k+'"><span class="v15-theme-art '+k+'"><i></i><b></b></span>'+n+'</button>').join('')+'</div>')
  +v19Card('storage','On this Mac','<div id="v15-storage" class="v15-storage"><p class="v-small v-muted">Measuring…</p></div><div class="v-row">'+v10Button('Show workspace folder','settings-workspace','v19-s')+'</div><div id="v155-location" class="v155-location"></div>',' id="v19-storage"')
  +'<section class="v19-card v19-ai" id="v14-ai" data-group="ai"><h2 class="v19-card-title">AI that edits</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v19-card v19-ai" id="v17-tools" data-group="ai"><h2 class="v19-card-title">Media you generate</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v19-card v19-ai" id="v25-assist" data-group="ai"><h2 class="v19-card-title">Assistant for storyboards and chat</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v19-card v19-ai" id="v13-connector" data-group="ai"><h2 class="v19-card-title">Assistant apps (MCP)</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v19-card k21-skills" id="k21-skills" data-group="skills"><h2 class="v19-card-title">Skills</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v19-apps-page" id="v13-apps" data-group="assistant"><p class="v-muted">Loading…</p></section>'
  +'<section class="v-card v10-setting v19-card" id="v17-sound" data-group="sounds"><h2>My sound library</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v-card v10-setting v19-card" id="j-settings" data-group="styles"><h2>Edit styles</h2><p class="v-muted">Loading…</p></section>'
  +'<section class="v-card v10-setting v19-card" id="v20-brand" data-group="styles"><h2>Brand kit</h2><p class="v-muted">Loading…</p></section>'
  +v19Card('about','About','<p><strong>Video Catter '+esc(v10Version())+'</strong></p><p class="v-muted">Files stay on this '+(win?'computer':'Mac')+'. Speech recognition runs on this device.</p>')
  +v19Card('about','Support',v19Row('Something not working?','<button class="v-button v19-s" data-r5-report="settings">Report a problem</button>'))
  +'</div></div></div>';
 content.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>setThemeV19(b.dataset.themeChoice));
 content.querySelectorAll('[data-seg]').forEach(seg=>seg.onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;const v=b.dataset.v,k=seg.dataset.seg;
  seg.querySelectorAll('[data-v]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-checked',String(x===b));});
  if(k==='canvas'){st.canvas=v;persist();notify('Saved. New videos will use this canvas shape.');}
  else if(k==='language'){st.captionLanguage=v;persist();notify('Saved. New videos will use this caption language.');}
  else if(k==='theme')setThemeV19(v);});
 window.connectorSettingsV13?.();window.aiSettingsV14?.();storageV15();
}
function setThemeV19(v){const st=s.settings||(s.settings={});st.theme=v;persist();applyThemeV15();
 content.querySelectorAll('[data-theme-choice]').forEach(x=>{const on=x.dataset.themeChoice===v;x.classList.toggle('on',on);x.setAttribute('aria-checked',String(on));});
 content.querySelectorAll('[data-seg="theme"] [data-v]').forEach(x=>{const on=x.dataset.v===v;x.classList.toggle('on',on);x.setAttribute('aria-checked',String(on));});}
// 0.15 (PR-04): every asset any project (its versions included) or the open editor uses; nothing in it is ever removed.
function usedAssetsV15(){const ids=new Set();const take=st=>(st?.assets||[]).forEach(a=>ids.add(a.id));for(const p of s.projects){take(p.snapshot);(p.versions||[]).forEach(v=>take(v.snapshot));}take(editorDataV15());return [...ids];}
const mbV15=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':Math.max(0,Math.round(n/1e6))+' MB';
// 0.15.5 (S3): where the working folder is, and moving it
async function locationV155(){const box=q('#v155-location');if(!box||!window.native?.storageLocation)return;let r;try{r=await native.storageLocation();}catch{return;}
 box.innerHTML='<div class="v155-loc-row"><div><strong>Working folder</strong><p class="v-small v-muted v155-path">'+esc(r.path)+'</p></div><div class="v-row">'+v10Button('Change folder…','storage-move','quiet')+(r.custom?v10Button('Use the default folder','storage-default','quiet'):'')+'</div></div>';icons();}
function storageMoveV155(toDefault){modal('Move your work',(toDefault?'<p>Your projects, previews and recordings move back to the default folder.</p>':'<p>Choose an empty folder, for example on a larger drive. Your projects, previews and recordings are copied there and checked, then Video Catter restarts. The old folder is kept until you delete it.</p><p class="v-small v-muted">If the folder is on an external drive, keep it connected while you use Video Catter.</p>')+'<div class="v-row" style="margin-top:14px">'+v10Button(toDefault?'Move back':'Choose folder…','storage-move-go','primary',toDefault?'default':'')+v10Button('Cancel','close','quiet')+'</div>');}
async function storageV15(){locationV155();const box=q('#v15-storage');if(!box||!window.native?.storageInfo)return;let r;try{r=await native.storageInfo(usedAssetsV15());}catch(e){box.innerHTML='<p class="v-small v-muted">'+esc(e.message)+'</p>';return;}
 box.innerHTML='<p><strong>'+mbV15(r.total)+'</strong> used by the workspace.</p>'
  +'<div class="v-row v15-storage-row"><span>Previews, thumbnails and temporary files: <strong>'+mbV15(r.cache)+'</strong><small>Made again when needed.</small></span>'+v10Button('Clear','storage-cache')+'</div>'
  +(r.mediaCount?'<div class="v-row v15-storage-row"><span>'+r.mediaCount+' recording'+(r.mediaCount===1?'':'s')+' or speed cop'+(r.mediaCount===1?'y':'ies')+' no project uses: <strong>'+mbV15(r.media)+'</strong><small>Deleting them can’t be undone.</small></span>'+v10Button('Delete…','storage-media','v10-danger')+'</div>':'');
 if(r.cache<1e6)box.querySelector('[data-v10="storage-cache"]').disabled=true;}
async function storageCleanV15(media){try{const r=await native.storageClean(usedAssetsV15(),{media});notify('Freed '+mbV15(r.freed)+'.');}catch(e){notify(e.message);}storageV15();}
function v10ProjectMeta(p){
 if(p.type==='pdf')return esc(p.when||'')+' · PDF';const clips=p.snapshot?.clips?.filter(c=>c.asset!=='blank')||[],seconds=clips.reduce((n,c)=>n+c.end-c.start,0)/(p.snapshot?.speed||1);
 const when=p.updated?'Edited '+new Date(p.updated).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):esc(p.when||'Saved locally');
 return when+(seconds?'':' · no footage yet');
}
/* 0.15 (brand): the length sits on the thumbnail as a small chip */
function v10ProjectLength(p){if(p.type==='pdf')return '';const clips=p.snapshot?.clips?.filter(c=>c.asset!=='blank')||[],seconds=clips.reduce((n,c)=>n+c.end-c.start,0)/(p.snapshot?.speed||1);return seconds?Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'):'';}
function v10Job(j,i){
 /* 0.15 (Win-fix 4): C:\… and \\server\… are paths too */const isPath=vvPath.isAbs(j.detail||'');
 return '<div class="v-rowitem v10-job">'+ic('file-check')+'<div class="v-grow"><strong>'+esc(isPath?vvPath.base(j.detail):j.name)+'</strong><span class="v-small v-muted">'+esc(isPath?j.name+' · '+(vvPath.dir(j.detail)||'/'):j.detail||'')+'</span></div>'+(isPath?v10Button('Open','job-open','quiet',String(i))+v10Button(vvPath.revealLabel(),'job-reveal','quiet',String(i)):'<span class="v-pill">Saved</span>')+'</div>';
}
function v10Action(action,b){
 const st=s.settings||(s.settings={}),id=b.dataset.v10Id,project=s.projects.find(p=>p.id===id),fail=e=>notify(String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''));
 if(action==='settings-folder')native.chooseFolder().then(folder=>{if(!folder)return;st.exportFolder=folder;persist();settings();icons();notify('Exports will be saved to this folder by default.');}).catch(fail);
 /* 0.19 project files */if(action==='settings-projects-folder')pfChooseV19().then(f=>{if(!f)return;settings();icons();notify('New projects are saved in this folder. Project files you already have stay where they are.');}).catch(fail);
 if(action==='settings-folder-clear')native.setExportFolder(null).then(()=>{delete st.exportFolder;persist();settings();icons();}).catch(fail);
 if(action==='settings-shortcuts')E()?.shortcuts?.();
 if(action==='settings-layout'){try{localStorage.removeItem('vv-editor-layout');}catch{}const grid=document.querySelector('#vv-editor .ed-layout');grid?.style.removeProperty('--v10-panel-w');grid?.style.removeProperty('--v10-timeline-h');notify('Panel sizes reset.');}
 if(action==='settings-workspace')native.revealWorkspace().catch(fail);if(action==='storage-move')storageMoveV155(false);if(action==='storage-default')storageMoveV155(true);
 if(action==='storage-move-go'){autosave();persist?.();const toDefault=b.dataset.v10Id==='default';modal('Moving your work','<p id="native-job-label">Preparing…</p><progress id="native-job-progress" max="100" value="0" style="width:100%"></progress>');
  native.storageMove(toDefault).then(r=>{if(!r){closeModal();return;}q('#native-job-label').textContent='Done. Video Catter is restarting…';}).catch(e=>{closeModal();notify(String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''));});}
 if(action==='job-open'||action==='job-reveal'){const job=s.jobs[+id];if(job)native[action==='job-open'?'openFile':'reveal'](job.detail).catch(fail);}
 if(action==='storage-cache')storageCleanV15(false);
 if(action==='storage-media'&&confirm('Delete recordings and speed copies that no project uses?\n\nThis can’t be undone.'))storageCleanV15(true);
 if(action==='project-snapshots'&&project)snapshotsV161(project.id);
 if(action==='project-rename'&&project)modal('Rename project','<label>Name<input class="v-input" id="v10-project-name" maxlength="80" value="'+esc(project.name)+'"></label><div class="v-row" style="margin-top:14px">'+v10Button('Save','project-rename-save','primary',project.id)+v10Button('Cancel','close','quiet')+'</div>'),q('#v10-project-name')?.select(),q('#v10-project-name')&&(q('#v10-project-name').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();q('[data-action="project-rename-save"],[data-flow="project-rename-save"],[data-v10="project-rename-save"]')?.click();}});
 if(action==='project-file'&&project){modal('Save as a project file','<p>One file another person can open in Video Catter on a Mac or a PC.</p><label class="ed-check v155-check"><input type="checkbox" id="v155-with-media" checked> Include the media</label><p class="v-small v-muted" id="v155-media-size"></p><div class="v-row" style="margin-top:14px">'+v10Button('Save…','project-file-save','primary',project.id)+v10Button('Cancel','close','quiet')+'</div>');}
 if(action==='project-file-save'&&project){autosave();const withMedia=!!q('#v155-with-media')?.checked,state=project.id===s.activeProject?editorDataV15():project.snapshot;
  modal('Saving the project file','<p id="native-job-label">Preparing…</p><progress id="native-job-progress" max="100" value="0" style="width:100%"></progress>');
  window.native.projectFileSave(project.name,state,withMedia).then(r=>{closeModal();if(!r)return;notify('Saved '+r.file.split(/[\\/]/).pop()+(r.missing?.length?'. Not included (missing): '+r.missing.join(', '):'')+'.');}).catch(e=>{closeModal();notify(String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''));});return;}
 if(action==='project-rename-save'&&project){const name=q('#v10-project-name').value.trim();if(!name){const f=q('#v10-project-name');f.setAttribute('aria-invalid','true');let m=q('#v15-name-error');if(!m){m=document.createElement('p');m.id='v15-name-error';m.className='v15-field-error';m.setAttribute('role','alert');f.closest('label').after(m);}m.textContent='Type a name for the project.';f.focus();return;}project.name=name;if(s.activeProject===project.id){const title=document.querySelector('#vv-editor .projecttitle');if(title)title.textContent=name;}closeModal();persist();projects();icons();notify('Project renamed.');}
 if(action==='project-duplicate'&&project){autosave();const copy={...JSON.parse(JSON.stringify(project)),id:'p'+Date.now(),name:project.name+' copy',updated:Date.now()};/* 0.19 project files: a copy gets a file of its own */delete copy.file;delete copy.fileSig;s.projects.splice(s.projects.indexOf(project)+1,0,copy);persist();projects();icons();notify('Project duplicated.');}
 if(action==='project-delete'&&project)/* 0.19 project files: the project file is written first and named here; it is never deleted */pfNowV19(project).then(file=>modal('Delete “'+esc(project.name)+'”?','<p>This removes the project from Video Catter. Your imported media files and exported videos are not deleted.</p>'+(file?'<p>The project file <strong>'+esc(pfBaseV19(file))+'</strong> stays in your projects folder.</p>':'')+'<label class="v-check">Also delete recordings made for it that no other project uses<input type="checkbox" id="v15-del-media"></label><div class="v-row" style="margin-top:14px">'+v10Button('Delete project','project-delete-confirm','v10-danger',project.id)+v10Button('Keep it','close','quiet')+'</div>'));
 if(action==='project-delete-confirm'&&project){const fileV19=pfNowV19(project)/* 0.19 project files */,wasActive=s.activeProject===project.id,dropMedia=!!q('#v15-del-media')?.checked,mine=[...(project.snapshot?.assets||[]),...(project.versions||[]).flatMap(v=>v.snapshot?.assets||[])].map(a=>a.id);s.projects=s.projects.filter(p=>p!==project);if(dropMedia&&window.native?.storageClean)setTimeout(()=>native.storageClean(usedAssetsV15(),{media:true,only:mine}).then(r=>r.freed&&notify('Deleted its recordings ('+mbV15(r.freed)+').')).catch(e=>notify(e.message)),50);if(wasActive){const next=s.projects.find(p=>p.type==='video');s.activeProject=next?.id||null;if(next?.snapshot)E().set(next.snapshot);else E().reset?.();}closeModal();persist();projects();icons();notify('Project deleted.');/* 0.19 project files */fileV19.then(file=>{if(file)pfNoticeV19('Project deleted. '+pfBaseV19(file)+' stays in your projects folder.',file);});}
 if(action==='project-render'&&project)window.renderQueueV13?.dialog(project.id);
 if(action==='project-restore'&&project?.versions?.length){const v=project.versions[0];modal('Undo the last AI edit?','<p>“'+esc(project.name)+'” goes back to how it was before: <strong>'+esc(v.label||'an AI edit')+'</strong> ('+new Date(v.at).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})+'). Anything changed since then, by the assistant or by you, is undone.</p><div class="v-row" style="margin-top:14px">'+v10Button('Go back to that version','project-restore-confirm','primary',project.id)+v10Button('Keep it as it is','close','quiet')+'</div>');}
 if(action==='project-restore-confirm'&&project){window.nativeShell.workspace.restore(project.id);closeModal();notify('Project restored to before the AI edit.');}
 if(action==='close')closeModal();
}
// END SHELL V10

function workflowClick(ev){if(window.nativeClick?.(ev))return true;const b=ev.target.closest('button');if(!b)return false;if(b.dataset.v10){v10Action(b.dataset.v10,b);return true;}const f=b.dataset.flow;




if(!f)return false;
if(f==='start-record')route('record');if(f==='start-style')route('styles');if(f==='start-edit')newProject();/* 0.20 (phase 3): Home's prompt box: footage or a reference rides along into the conversation */
if(f==='ask-footage'||f==='ask-reference'||f==='ask-folder'){const want=f==='ask-reference'?['video']:['video','image','audio'];const a=window.__askV20=window.__askV20||{footage:[],reference:null};a.error='';(f==='ask-folder'?window.native.pickFolderV21().then(r=>{if(r)a.folder=a.footage.length?'':r.name;return r?.files;}):window.native.pick(want)).then(list=>{list=(list||[]).filter(x=>want.includes(x.kind));if(!list.length)return;if(f==='ask-reference')a.reference=list[0];else{if(f==='ask-footage')a.folder='';a.footage=[...a.footage,...list.filter(x=>!a.footage.some(y=>y.id===x.id))].slice(0,60);}homeAskV21();}).catch(e=>{a.error=String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');homeAskV21();});}
if(f==='ask-link'){const row=q('#h21-link');if(row){row.hidden=!row.hidden;if(!row.hidden)q('#h21-url')?.focus();}}
if(f==='ask-link-add'){const inp=q('#h21-url'),link=(inp?.value||'').trim();if(!link){inp?.focus();return true;}const a=window.__askV20=window.__askV20||{footage:[],reference:null};a.error='';a.busy='Getting the video from the link';q('#h21-link').hidden=true;homeAskV21();window.native.referenceLinkV21(link).then(x=>{a.reference=x;if(inp)inp.value='';}).catch(e=>{a.error=String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');}).finally(()=>{a.busy='';homeAskV21();});}
if(f==='ask-remove'){const a=window.__askV20;if(a){if(b.dataset.what==='footage'){a.footage=[];a.folder='';}else if(b.dataset.what==='reference')a.reference=null;else a.error='';homeAskV21();}}
if(f==='ask-model'){const C=globalThis.chatV18;if(C?.brainMenu)C.brainMenu(b,()=>homeAskV21());}
if(f==='ask-open'){const id=b.dataset.id;route('chat');setTimeout(()=>globalThis.chatV18?.openChat(id),0);}
if(f==='ask-go'){const t=(q('#h20-text')?.value||'').trim(),a=window.__askV20||{footage:[],reference:null};if(a.busy){notify('The reference is still being fetched.');return true;}if(!t&&!a.footage.length&&!a.reference){q('#h20-text')?.focus();notify('Say what you want to make.');return true;}const kind=q('#h21-kind')?.value||'';try{localStorage.setItem('vc-kind-v21',kind);}catch{}window.__askV20=null;route('chat');setTimeout(()=>globalThis.chatV18?.startWith({text:t,footage:a.footage,reference:a.reference,kind}),0);}if(f==='collapse-nav'){root.classList.toggle('nav-collapsed');b.setAttribute('aria-label',root.classList.contains('nav-collapsed')?'Expand navigation':'Collapse navigation');}if(f==='pick-file')window.nativeImport(true);


if(f==='export-start')startExport();



return true;}
window.addEventListener('vv-voiceover',()=>{/* 0.15 (AU-05) */if(E().get().voiceover&&!confirm('Record a new narration?\n\nIt replaces the narration already in this video.'))return;voiceover();});window.addEventListener('vv-frame',frame);window.addEventListener('vv-brand-save',ev=>{s.brand=ev.detail;persist();notify('Company style saved for other projects.');});window.addEventListener('vv-brand-load',()=>{/* 0.15: with no saved style, the company default (Graphik, smallcase blue) */E().applyStyle(s.brand||{name:'smallcase',font:'Graphik',colour:'#1f7ae0',logo:'VV'});notify(s.brand?'Company style applied.':'Company style applied: Graphik, smallcase blue.');});

root.addEventListener('click',ev=>{if(workflowClick(ev))return;const b=ev.target.closest('button');if(!b)return;if(b.dataset.route){q('#v-search').value='';route(b.dataset.route);return;}if(b.dataset.project){openProject(b.dataset.project);return;}if(b.dataset.source){recSource=b.dataset.source;recorder();icons();return;}
const a=b.dataset.action;if(!a)return;if(a.startsWith('go-')){route(a.slice(3));return;}if(a==='new-project'){newProject();return;}if(a==='open-project-file'){openProjectFileV155();return;}if(a==='magic'){magic();return;}if(a==='music'){music();return;}}
);
q('#v-search').oninput=e=>{let term=e.target.value.trim().toLowerCase();/* Round 4, Phase L (PM-10): in the editor the finder opens with the text, editor actions first */if(term&&root.classList.contains('editor-mode')&&globalThis.openPaletteR5){const raw=e.target.value;e.target.value='';globalThis.openPaletteR5(raw);return;}if(root.classList.contains('editor-mode'))return;/* 0.20: outside the editor the finder searches projects on Home */route('home');const f=document.getElementById('v20-search');projectQueryV20=e.target.value.trim();if(f){f.value=projectQueryV20;f.dispatchEvent(new Event('input'));}};q('#v-dialog-close').onclick=closeModal;q('#v-overlay').onclick=e=>{if(e.target===q('#v-overlay'))closeModal();};q('#v-overlay').onkeydown=e=>{if(e.key==='Escape')closeModal();if(e.key==='Tab'){const els=[...q('.v-dialog').querySelectorAll('button,input,select,summary')].filter(el=>!el.disabled&&el.getClientRects().length);if(!els.length)return;if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}}};window.addEventListener('vv-editor-change',autosaveSoonV15);window.addEventListener('vv-export',exportFlow);document.addEventListener('visibilitychange',()=>{if(document.hidden&&recTimer){clearInterval(recTimer);recTimer=null;recState='paused';}});window.addEventListener('openai:set_globals',ev=>{const v=ev.detail?.globals?.widgetState?.privateContent;if(v?.prototypeVersion===3&&v.origin!==localTag){restoring=true;s={...s,...v.app};if(v.editorState)E().set(v.editorState,true);route(s.route);restoring=false;}});const firstRoute=['home','record','settings','editor'].includes(s.route)?s.route:'home';var navBeforeEditorV10=null;
try{const q=localStorage.getItem('vv-speech-quality');if(q)native.speechInfo?.(q).catch(()=>{});}catch{}/* Round 5: caption accuracy choice */
if(s.settings?.exportFolder)native.setExportFolder(s.settings.exportFolder).catch(()=>{delete s.settings.exportFolder;});
window.nativeShell={header:(a,b)=>header(a,b),icons:()=>icons(),currentRoute:()=>s.route,settings:()=>s.settings||{},route,modal,closeModal,notify,addJob:(name,detail)=>{s.jobs.unshift({name,detail});s.jobs=s.jobs.slice(0,100);persist();},project:(name,opts={})=>{/* 0.15 (PR-03): names stay unique; importing into an emptied project keeps that project */const cur=s.projects.find(p=>p.id===s.activeProject&&p.type==='video');const taken=n=>s.projects.some(p=>p.name===n&&p!==(opts.reuse?cur:null));let unique=name,k=2;while(taken(unique))unique=name+' '+(k++);if(opts.reuse&&cur&&cur.named){persist();route('editor');return;}/* 7 Dec 2026: a name typed in New video project stays when footage arrives */if(opts.reuse&&cur){cur.name=unique;const t=document.querySelector('#vv-editor .projecttitle');if(t)t.textContent=unique;persist();route('editor');return;}autosave();const id='p'+Date.now();s.projects.unshift({id,name:unique,type:'video',when:'Saved locally',snapshot:null,...(opts.named?{named:true}:{})});s.activeProject=id;route('editor');},persist,content};
// 0.16.1 (M10): Projects > ⋯ > Snapshots…: save the project as it is now under a name, or go back to a saved one
// (restoring keeps the current state as the newest "Undo AI edit" step, and in the editor Undo takes it back).
function snapshotsV161(id){const W=window.nativeShell.workspace,list=W.snapshots(id),fmt=t=>new Date(t).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
 modal('Snapshots','<div class="v161-snaps">'+(list.length?list.map((x,i)=>'<div class="v161-snap"><span><b>'+esc(x.name)+'</b><small>'+esc(fmt(x.at))+'</small></span><button class="v-button quiet" data-snap-go="'+i+'">Restore</button><button class="v-button quiet v10-danger" data-snap-del="'+i+'" aria-label="Delete '+esc(x.name)+'">Delete</button></div>').join(''):'<p class="v-muted">No snapshots yet.</p>')+'</div><label style="margin-top:14px;display:block">Name<input class="v-input" id="v161-snap-name" maxlength="60" placeholder="'+esc(fmt(Date.now()))+'"></label><div class="v-row" style="margin-top:14px"><button class="v-button primary" id="v161-snap-save">Save a snapshot now</button><button class="v-button quiet" data-v10="close">Close</button></div>');
 const box=document.getElementById('v-dialog-body')||document;
 box.querySelector('#v161-snap-save').onclick=()=>{const n=W.saveSnapshot(id,box.querySelector('#v161-snap-name').value);notify('Snapshot "'+n+'" saved.');snapshotsV161(id);};
 box.querySelectorAll('[data-snap-go]').forEach(b=>b.onclick=()=>{const x=list[+b.dataset.snapGo],st=W.snapshot(id,x.name);if(!st)return;const now=W.get(id)?.state;if(now)st.assets=[...(st.assets||[]),...(now.assets||[]).filter(a=>!(st.assets||[]).some(y=>y.id===a.id))];W.update(id,st,'Snapshot "'+x.name+'" restored');closeModal();notify('Restored "'+x.name+'".');});
 box.querySelectorAll('[data-snap-del]').forEach(b=>b.onclick=()=>{const x=list[+b.dataset.snapDel];W.dropSnapshot(id,x.name);snapshotsV161(id);});}
window.snapshotsV161=snapshotsV161;
// SHELL V13 — what the command layer (runtime-v13.js) needs to read and change projects without the editor screen.
// The project open in the editor lives in the editor itself; every other project lives in its saved snapshot.
const v13Find=id=>s.projects.find(p=>p.id===id&&p.type==='video'),v13State=p=>p.id===s.activeProject&&E()?E().get():p.snapshot,v13Redraw=()=>{if(s.route==='home'){home();icons();}};
const v13Put=(p,state)=>{p.updated=Date.now();if(p.id===s.activeProject&&E()){E().patch(state);p.snapshot=editorDataV15();}else p.snapshot=state;};
window.nativeShell.workspace={
 list:()=>s.projects.filter(p=>p.type==='video').map(p=>({id:p.id,name:p.name,ai:!!p.ai,updated:p.updated||0,active:p.id===s.activeProject,...(p.style?{style:p.style}:{}),state:v13State(p)})),
 get:id=>{const p=v13Find(id);return p?{id:p.id,name:p.name,ai:!!p.ai,active:p.id===s.activeProject,state:v13State(p)}:null;},
/*0.17: style*/ create:({name,state,ai=true,from,style})=>{const id='p'+Date.now()+Math.random().toString(36).slice(2,6);s.projects.unshift({id,name:(name==null||!String(name).trim()?'Untitled video':String(name)).slice(0,80),type:'video',when:ai?'AI draft':'Saved locally',updated:Date.now(),snapshot:state,...(ai?{ai:true}:{}),...(from?{from}:{}),...(style?{style:String(style).slice(0,40)}:{})});persist();v13Redraw();return id;},
 // Keeps the state from before the change (up to five) so an assistant's edit can be undone from Home.
 update:(id,state,label)=>{const p=v13Find(id);if(!p)return false;const before=v13State(p);if(before)p.versions=[{at:Date.now(),label:String(label||'').slice(0,80),snapshot:JSON.parse(JSON.stringify(before))},...(p.versions||[])].slice(0,20);v13Put(p,state);persist();v13Redraw();return true;},
 history:id=>(v13Find(id)?.versions||[]).map(v=>({at:v.at,label:v.label})),
 restore:id=>{const p=v13Find(id),v=p?.versions?.[0];if(!v)return false;p.versions=p.versions.slice(1);p.updated=Date.now();if(p.id===s.activeProject&&E()){E().set(v.snapshot);p.snapshot=editorDataV15();}else p.snapshot=v.snapshot;persist();v13Redraw();return true;},
 remove:id=>{const p=v13Find(id);if(!p||p.id===s.activeProject)return false;/* 0.19 project files: its file is brought up to date and stays */pfNowV19(p);s.projects=s.projects.filter(x=>x!==p);persist();v13Redraw();return true;},
 // 0.16.1 (M10): named snapshots inside one project (10 at most, newest first), made by the person or the assistant
 snapshots:id=>(v13Find(id)?.named||[]).map(x=>({name:x.name,at:x.at})),
 saveSnapshot:(id,name,state)=>{const p=v13Find(id);if(!p)return false;name=String(name||'').trim().slice(0,60)||new Date().toLocaleString();p.named=[{name,at:Date.now(),state:JSON.parse(JSON.stringify(state||v13State(p)))},...(p.named||[]).filter(x=>x.name.toLowerCase()!==name.toLowerCase())].slice(0,10);persist();return name;},
 snapshot:(id,name)=>{const x=(v13Find(id)?.named||[]).find(x=>x.name.toLowerCase()===String(name||'').toLowerCase());return x?JSON.parse(JSON.stringify(x.state)):null;},
 dropSnapshot:(id,name)=>{const p=v13Find(id);if(!p?.named)return false;const n=p.named.length;p.named=p.named.filter(x=>x.name.toLowerCase()!==String(name||'').toLowerCase());persist();return p.named.length<n;},
 open:id=>openProject(id),route:()=>s.route,name:()=>s.projects.find(p=>p.id===s.activeProject)?.name||'',active:()=>s.activeProject,save:()=>autosave()
};
// 0.15: Light, Dark or Match system (Settings → Appearance). Cached in localStorage so the first paint is right.
// 0.15 (DS-04): Draft with AI appears once a key exists (personal or organisation) or when turned on in Settings.
async function aiVisibilityV15(){let on=!!s.settings?.showAI;if(!on&&window.native?.aiState){try{const st=await native.aiState();on=(st.services||[]).some(x=>x.saved);}catch{}}root.classList.toggle('ai-off',!on);}
window.aiVisibilityV15=aiVisibilityV15;
function applyThemeV15(){let mode='system';try{mode=s.settings?.theme||localStorage.getItem('vv-theme')||'system';}catch{}const dark=mode==='dark'||(mode==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);root.dataset.theme=dark?'dark':'light';document.documentElement.dataset.theme=root.dataset.theme;try{localStorage.setItem('vv-theme',mode);}catch{}window.native?.setTheme?.(mode).catch?.(()=>{});}
window.applyThemeV15=applyThemeV15;matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyThemeV15);applyThemeV15();
route(firstRoute);restoring=false;
})();
