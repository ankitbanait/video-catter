(async()=>{try{
 const render=new URLSearchParams(location.search).has('render');
 if(render&&globalThis.lucide?.subset)await globalThis.lucideFullK();/* Round 4, Phase K: exports never wait for a missing icon */
 const state=render?null:await native.load();
 window.openai={widgetState:state,setWidgetState:data=>render?Promise.resolve():native.save(data)};
 for(const file of ['engines/edit-model.js','engines/timeline-retime.js','engines/editor-model-v5.js','engines/timeline-model-v7.js','engines/audio-preview-v8.js','engines/tracks-v8.js','engines/titles-v8.js','engines/titles-v11.js','engines/shapes-v22.js','engines/masks-v23.js','engines/story-v23.js','engines/check-v24.js','engines/graphics-v24.js','simthings/graphics.js','simthings/plan.js','simthings/engine/engine.js','engines/simlayers-v26.js','engines/recipes-v24.js','fonts-v155.js','engines/explainer-v12.js','engines/draft-v13.js','engines/speed-v15.js','engines/keyframes-v17.js','engines/draft-v155.js','engines/sound-design.js','engines/media-clock.js','platform-text.js','tools-registry.js','engines/picture-v20.js','looks-h.js','runtime.js','editor.js','shell.js','runtime-v5.js','runtime-v6.js','runtime-v7.js','runtime-v8.js','runtime-v13.js','runtime-v14.js','editor-v16.js','report-r5.js','tools-r5.js','styles-j.js','clean-r5.js','sound-v17.js','engines/review-v21.js','feedback-v17.js','ai-tools-v17.js','assistants-v25.js','engines/podcast-style.js','simthings-v25.js','podcast-v17.js','chat-v18.js','settings-v19.js','story-v23.js','generate-v19.js','generate-bridge-v19.js','layout-v19.js','memory-v19.js','engines/timing-v20.js','wish-analysis-v20.js','wish-timing-v20.js','wish-picture-v20.js','wish-text-v20.js','shapes-v22.js','graphics-v24.js','simlayers-v26.js','simseparate-v26.js','masks-v23.js','wish-workflow-v20.js','check-v24.js'])await new Promise((resolve,reject)=>{
  const s=document.createElement('script'),error=e=>{window.removeEventListener('error',error);reject(e.error||Error(e.message));};
  window.addEventListener('error',error);s.src=file+'?v=__VERSION__';s.onload=()=>{window.removeEventListener('error',error);resolve();};s.onerror=()=>{window.removeEventListener('error',error);reject(Error('Could not load '+file));};document.body.append(s);
 });
 window.nativeReady=true;if(!render)window.setupNative();window.__vvReadyAt=performance.now();/* Phase K: read by the startup benchmark */
 if(!render&&globalThis.lucide?.subset)setTimeout(()=>(window.requestIdleCallback||setTimeout)(()=>globalThis.lucideFullK().catch(()=>{}),{timeout:4000}),3000);
 if(!render){const recovery=await native.workspaceRecovery();if(recovery){
  const banner=document.createElement('div');banner.setAttribute('role','status');banner.className='vv-recovery-banner';
  const text=document.createElement('span');text.textContent='Project recovered. Invalid timeline fragments were removed; your footage and captions are preserved. The original workspace is backed up.';
  const close=document.createElement('button');close.textContent='Dismiss';close.onclick=()=>banner.remove();banner.append(text,close);document.body.append(banner);
 }}
}catch(error){
 window.nativeBootError=error?.message||String(error);window.nativeReady=false;
 window.openai={setWidgetState:()=>Promise.reject(Error('Saving paused during recovery.'))};
 window.native?.diagnostic?.(window.nativeBootError).catch(()=>{});
 const panel=document.createElement('main');panel.className='vv-startup-error';
 const title=document.createElement('h1');title.textContent='Your workspace could not open';
 const detail=document.createElement('p');detail.textContent=window.nativeBootError;
 const note=document.createElement('p');note.textContent='Nothing has been deleted. You can restore the last backup or start with an empty workspace; the damaged file is kept beside it either way.';
 const row=document.createElement('div');row.className='vv-startup-actions';
 const add=(label,fn,primary)=>{const b=document.createElement('button');b.textContent=label;if(primary)b.className='primary';b.onclick=async()=>{b.disabled=true;try{await fn();location.reload();}catch(e){detail.textContent=e.message||String(e);b.disabled=false;}};row.append(b);return b;};
 /* 0.15 (PR-05): more than "Try again" */
 const info=await window.native?.workspaceInfo?.().catch(()=>null);
 if(info?.backup)add('Restore last backup',()=>native.workspaceRestore('backup'),true);
 add('Start with an empty workspace',async()=>{if(confirm('Start with an empty workspace?\n\nThe damaged file is kept in the workspace folder.'))await native.workspaceRestore('fresh');else throw Error(window.nativeBootError);});
 add('Try again',async()=>{});
 panel.append(title,detail,note,row);document.body.replaceChildren(panel);
}
})();
