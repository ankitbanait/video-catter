const {ffTime:ffTimeV155}=require('./fftime.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),{once}=require('node:events');
const stamp=n=>{const ms=Math.round(n*1000),h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');};
function subtitles(state){const out=[];let offset=0;for(const c of state.clips){if(!c.gap)for(const l of state.transcript||[]){if(l.asset&&l.asset!==c.asset)continue;if(!String(l.text||'').replace(/[\[(（][^\])）]*[\])）]/g,'').replace(/\*[^*]*\*/g,'').replace(/[♪♫\s.…-]+/g,'').trim())continue;const a=Math.max(c.start,l.start),b=Math.min(c.end,l.end);if(b>a)out.push({a:(offset+a-c.start)/state.speed,b:(offset+b-c.start)/state.speed,text:l.text});}offset+=c.end-c.start;}return out.map((l,i)=>`${i+1}\n${stamp(l.a)} --> ${stamp(l.b)}\n${l.text}\n`).join('\n');}
function dimensions(ratio,height){const [a,b]=String(ratio||'16/9').split('/').map(Number);if(!a||!b||a/b<.1||a/b>10)throw Error('Invalid aspect ratio');return a>=b?[Math.round(height*a/b/2)*2,height]:[height,Math.round(height*b/a/2)*2];}
// 0.15: checked once per run: whether Apple's hardware H.264 encoder works on this Mac.
let hardwareV15=null;
/* 0.15 (Win-fix 12): resolves to the working hardware encoder's name, or false. Windows tries NVIDIA NVENC, Intel QuickSync and
   AMD AMF in turn (a 0.2 s test encode each; a missing GPU or driver fails at once). */
const HW_CANDIDATES_V15=process.platform==='darwin'?['h264_videotoolbox']:process.platform==='win32'?['h264_nvenc','h264_qsv','h264_amf']:[];
const hwPixFmtV15=name=>name==='h264_qsv'?'nv12':'yuv420p';
function tryEncoderV15(ffmpeg,name){return new Promise(resolve=>{const p=spawn(ffmpeg,['-v','error','-f','lavfi','-i','color=c=black:s=256x256:d=0.2','-pix_fmt',hwPixFmtV15(name),'-c:v',name,'-b:v','4000000','-f','null','-'],{stdio:'ignore',windowsHide:true});const t=setTimeout(()=>{p.kill();resolve(false);},15000);p.on('error',()=>{clearTimeout(t);resolve(false);});p.on('close',code=>{clearTimeout(t);resolve(code===0);});});}
function hardwareEncoderV15(ffmpeg){if(!hardwareV15)hardwareV15=(async()=>{for(const name of HW_CANDIDATES_V15)if(await tryEncoderV15(ffmpeg,name))return name;return false;})();return hardwareV15;}
// Keeps render-cache/ under `limit` bytes, removing the least recently used pieces first.
async function pruneRenderCacheV18(dir,limit){const files=[];for(const f of await fs.readdir(dir).catch(()=>[])){if(!f.endsWith('.ts'))continue;const st=await fs.stat(path.join(dir,f)).catch(()=>null);if(st)files.push({f,size:st.size,t:st.mtimeMs});}files.sort((a,b)=>b.t-a.t);let total=0;for(const x of files){total+=x.size;if(total>limit)await fs.unlink(path.join(dir,x.f)).catch(()=>{});}}
async function exportProject(ctx){
 /* 0.15 (Phase 27): hidden and muted tracks are left out of the export */let state=require('./tracks-v8.js').visible(ctx.state);
 /* 0.20: a guide (reference) sound is never exported or rendered; only the editor's own audio preview keeps it */if(!ctx.keepGuides)state=require('./timing-v20.js').withoutGuides(state);
 const {cfg,asset,run,ffmpeg,root,saveDialog,progress,cancelled,BrowserWindow}=ctx;
 if(!state.clips?.length||state.clips.length>200)throw Error('Add footage before exporting.');const speed=+state.speed||1;if(speed<.25||speed>4)throw Error('Invalid playback speed.');
 /* 0.16.1 (F1): a clip shorter than one frame (a leftover of a trim) can't be rendered; it is left out and the result says so */
 const frameV161=1/Math.min(60,Math.max(8,parseFloat(cfg.fps)||30)),tinyV161=state.clips.filter(c=>(c.end-c.start)/speed<frameV161-1e-9);
 if(tinyV161.length&&tinyV161.length<state.clips.length)state={...state,clips:state.clips.filter(c=>!tinyV161.includes(c))};
 for(const c of state.clips){const a=asset(c.asset);await fs.access(a.path).catch(()=>{throw Error('“'+a.name+'” can’t be found. It may have been moved, renamed or deleted. In the editor, open Media and choose Relink to point to it again.');});if(!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end<=c.start||(a.kind!=='image'&&c.end>a.duration+.1))throw Error('Invalid clip range: '+a.name);}
 const duration=state.clips.reduce((n,c)=>n+c.end-c.start,0)/speed;if(!Number.isFinite(duration)||duration>14400)throw Error('Export supports projects up to four hours.');
 const audioOnly=cfg.format==='Audio only',frame=cfg.format==='Frame',gif=cfg.format==='GIF',ext=frame?'png':audioOnly?(cfg.audio||'MP3').toLowerCase():(cfg.format||'MP4').toLowerCase();if(!['mp4','mov','webm','gif','mp3','wav','m4a','png'].includes(ext))throw Error('Unsupported export format');
 // 0.13: a caller that already knows where the file goes (the render queue, a frame for the connector) passes `destination`; otherwise the save dialog asks.
 const dest=ctx.destination?await ctx.destination(ext):await saveDialog((String(cfg?.name||'').replace(/[\/\\:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Video Catter export')+'.'+ext)/* the save box suggests the project's name */;if(!dest)return null;const dir=await fs.mkdtemp(path.join(root,'render-'));let renderer,encoding,encodeError,videoFile;const extraRenderers=[];let stopDirect=()=>{};
 const check=()=>{if(cancelled())throw Error('Export cancelled.');};
 let resumeDirR4=null,resumeKeptR4=false,failedR4=false;
 try{
 const height=cfg.resolution?.startsWith('4K')?2160:cfg.resolution?.startsWith('720')?720:cfg.resolution?.startsWith('360')?360:1080;let [width,h]=dimensions(state.ratio,height);if(gif){const ratio=width/h;width=Math.max(160,Math.min(1280,+cfg.width||640));h=Math.round(width/ratio/2)*2;}/* 0.15 (AU-08): a very wide or tall canvas at 4K is scaled to fit 4096 px instead of failing */if(width>4096||h>4096){const k=4096/Math.max(width,h);width=Math.round(width*k/2)*2;h=Math.round(h*k/2)*2;}
 const fps=Math.min(gif?15:60,Math.max(gif?8:12,parseFloat(cfg.fps)||30));/* 0.15 (AU-07): GIFs at up to 15 fps */
 if(!audioOnly){
  const exportState=JSON.parse(JSON.stringify(state));exportState.captions=state.captions&&cfg.captions==='Burn into video';exportState.active=null;
  // 0.15 (Phase 18): export windows are made by one function, so a second one can draw in parallel (E4).
  /* 0.15.1 (Windows): a window cannot be larger than the screen there (enableLargerThanScreen is macOS only), so a 1080x1920
     export window was cut to the screen's height and its frames stretched, losing captions and titles at the bottom. The
     window is drawn at a smaller size and a higher pixel density instead, so its frames still come out at full size. */
  const RS=require('./render-scale.cjs'),renderScaleR5=RS.renderScale(width,h,cfg.tuning?.renderScale),{vw,vh}=RS.windowSize(width,h,renderScaleR5);
  const openRenderer=async(graphics=false)=>{const r=new BrowserWindow({width:vw,height:vh,useContentSize:true,enableLargerThanScreen:true,show:false,backgroundColor:graphics?'#00000000':'#000000',transparent:graphics,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen:RS.offscreen(renderScaleR5)}});extraRenderers.push(r);r.webContents.setAudioMuted(true);await r.loadURL('visor://app/?render');r.webContents.enableDeviceEmulation({screenPosition:'desktop',screenSize:{width:vw,height:vh},viewSize:{width:vw,height:vh},deviceScaleFactor:renderScaleR5,scale:1});
   for(let i=0;i<200;i++){if(await r.webContents.executeJavaScript('!!window.nativeReady'))break;await new Promise(x=>setTimeout(x,50));if(i===199)throw Error('Export renderer did not start.');}
   await r.webContents.executeJavaScript(`window.exportTuningV15=${JSON.stringify(cfg.tuning||{})};window.exportTimingV15={seek:0,wait:0};document.documentElement.classList.add('export-view');window.exporting=true;visorEditor.set(${JSON.stringify(exportState)});(window.loadFontsH?window.loadFontsH():Promise.resolve()).then(()=>document.fonts.ready).then(()=>true);`);
   if(graphics)await r.webContents.executeJavaScript('window.exportGraphicsModeV18(true)');if(graphics&&cfg.tuning?.camera!==false)await r.webContents.executeJavaScript("window.exportCameraR4=true;document.documentElement.classList.add('export-camera');true");r.webContents.setFrameRate(120);/* 0.15.4 (Windows): captures are cut to the drawn frame (render-scale.cjs frameArea) */r.areaV154=await RS.frameArea(r.webContents,'#vv-editor .ed-canvas');return r;};
  renderer=await openRenderer();RS.probe(renderer.webContents).then(x=>ctx.log?.('export-window',{frame:[width,h],window:[vw,vh],scale:renderScaleR5,platform:process.platform,area:renderer.areaV154||null,...x})).catch(()=>{});
  if(frame){const draw=`renderNativeFrame(${Math.max(0,+cfg.time||0)})`;await renderer.webContents.executeJavaScript(draw);
   // 0.13: a single frame is the first picture this window draws; on a busy Mac it could be captured before the video had painted. Wait a moment and draw the same instant again.
   await renderer.webContents.executeJavaScript('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,80))))');await renderer.webContents.executeJavaScript(draw);const img=await RS.capture(renderer.webContents,width,h,renderer.areaV154);await fs.writeFile(dest,img.toPNG());return {path:dest};}
  // 0.9: frames go to FFmpeg as raw pixels (no PNG step) and the video is encoded once at its final
  // quality; the last step only adds the audio track. GIF keeps a lossless-ish intermediate for its palette.
  // 0.15: MP4 / MOV use Apple's hardware H.264 encoder (bitrate scaled to the size), falling back to x264 if it is unavailable.
  const hw=!gif&&ext!=='webm'&&cfg.tuning?.encoder!=='x264'&&await hardwareEncoderV15(ffmpeg),/* 0.16.1 (M19): quality high / max raise the bitrate (and lower x264's crf) */q161=cfg.quality==='max'?2.5:cfg.quality==='high'?1.6:1,rate=Math.round(Math.min(120e6,Math.max(h<=360?1e6:4e6,width*h*fps*.2*q161)));
  const videoArgs=gif?['-c:v','libx264','-preset','ultrafast','-crf','18','-pix_fmt','yuv420p']:ext==='webm'?['-c:v','libvpx-vp9','-crf','30','-b:v','0','-row-mt','1','-deadline','good','-cpu-used','4','-pix_fmt','yuv420p']:hw?['-c:v',hw,'-b:v',String(rate),'-maxrate',String(Math.round(rate*1.5)),'-bufsize',String(rate*2),'-profile:v','high','-pix_fmt',hwPixFmtV15(hw)]:['-c:v','libx264','-preset','fast','-crf',q161>=2.5?'14':q161>1?'17':'20','-pix_fmt','yuv420p'];
  videoFile=path.join(dir,gif?'silent.mp4':'video.'+(ext==='webm'?'webm':'mp4'));
  /* 0.15 (Phase 14): frames are converted to video colours with BT.709 and the file is tagged so, as players assume for HD; before, BT.601 was used untagged, which shifted colours slightly (greens and reds). */
  const colourArgs=gif?[]:['-vf','scale=out_color_matrix=bt709:out_range=tv:flags=bicubic,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv'];
  renderer.webContents.setFrameRate(120);
  const frames=Math.ceil(duration*fps),T={draw:0,capture:0,convert:0,pipe:0},now=()=>Number(process.hrtime.bigint())/1e6,started=now();
  const clock=sec=>{sec=Math.max(0,Math.round(sec));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');};
  // 0.15 (Phase 18): a frame that takes over 20 s means an export window stopped answering; stop with a clear error instead of waiting forever.
  const within=(p,what)=>{let t;return Promise.race([p,new Promise((_,rej)=>{t=setTimeout(()=>rej(Error('The export stopped responding while '+what+'. Try exporting again.')),cfg.tuning?.frameTimeoutMs||20000);})]).finally(()=>clearTimeout(t));};
  let stalledR4=false;const drawOnce=async(r,n)=>{let t0=now();/* dev builds only (VV_BENCH tuning): stallFrame makes one frame hang once, to test the retry */const stall=cfg.tuning?.stallFrame===n&&!stalledR4?(stalledR4=true,new Promise(res=>setTimeout(res,(cfg.tuning.frameTimeoutMs||20000)+1000))):null;await within((stall||Promise.resolve()).then(()=>r.webContents.executeJavaScript(`renderNativeFrame(${Math.min(n/fps*speed,duration*speed-.002)})`)),'drawing frame '+n);
   /* 0.15 (Phase 18, E3): optionally take the frame the window paints next (offscreen 'paint') instead of capturePage */const paintNext=()=>new Promise(res=>{r.webContents.once('paint',(_e,_d,image)=>res(image));r.webContents.invalidate();});
   /* An offscreen window repaints only when something changed; a frame identical to the last one (a still caption) never arrives, so ask for a repaint first */if(cfg.tuning?.capture!=='paint')r.webContents.invalidate();
   let t1=now();T.draw+=t1-t0;let img=await within(cfg.tuning?.capture==='paint'?paintNext():RS.capture(r.webContents,width,h,r.areaV154),'capturing frame '+n);
   t0=now();T.capture+=t0-t1;const size=img.getSize();if(size.width!==width||size.height!==h)img=img.resize({width,height:h});
   const pixels=img.toBitmap();if(pixels.length!==width*h*4)throw Error('Export frame has an unexpected size.');T.convert+=now()-t0;return pixels;};const drawFrame=n=>drawOn(renderer,n);
  /* Round 4 (section 9.2): one slow frame (a deep seek, a GPU stall, a busy Mac) no longer ends a long export:
     a frame that times out is tried twice more, in every export window, before the export stops. Retries go to diagnostics.log. */
  T.retries=0;const drawOn=async(r,n)=>{for(let attempt=1;;attempt++){try{return await drawOnce(r,n);}catch(e){if(attempt>=3||!/stopped responding/.test(e.message||'')||ctx.cancelled?.())throw e;T.retries++;T.lastRetry=n;ctx.log?.('export-frame-retry',{frame:n,attempt,message:e.message});await new Promise(res=>setTimeout(res,500));try{r.webContents.invalidate();}catch{}}}};
  // An encoder fed raw frames from this process (export-window frames, or decoded frames for WebM).
  const procs=new Set();stopDirect=()=>{for(const p of procs)try{p.kill('SIGKILL');}catch{}};
  const encoder=(file,format)=>{let err='';const p=spawn(ffmpeg,['-y','-f','rawvideo','-pix_fmt','bgra','-s',width+'x'+h,'-framerate',String(fps),'-i','pipe:0','-an',...colourArgs,...videoArgs,...(format?['-f',format]:[]),file],{stdio:['pipe','ignore','pipe'],windowsHide:true});procs.add(p);encoding=p;
   const done=new Promise((resolve,reject)=>{p.on('error',reject);p.on('close',code=>{procs.delete(p);code===0?resolve():reject(Error(err||'Video encoding failed'));});});done.catch(e=>{encodeError=e;});p.stderr.on('data',d=>err=(err+d).slice(-4000));p.stdin.on('error',e=>{encodeError=e;});let drain=null;
   // the encoder works on this frame while the next one is drawn; we only wait for it before the next write
   return {async write(px){const t=now();if(drain){await drain;drain=null;}if(!p.stdin.write(px))drain=Promise.race([once(p.stdin,'drain'),done]);T.pipe+=now()-t;},async end(){if(drain)await drain;p.stdin.end();await done;}};};
  // 0.15 (Phase 14, E1): plain stretches are decoded by FFmpeg. One frame of each clip is made both ways first; a clip
  // whose frames don't match (something drawn this code doesn't know about) stays on the export window.
  /* 0.15.5 (W4): a clip with a filter, LUT or Adjustments gets its colour as a 3D LUT, so it can take the fast path too */
  if(cfg.tuning?.colourLut!==false){const C=require('./colour-v155.cjs');for(const [i,c] of exportState.clips.entries()){if(c.gap||!c.look&&!Object.values(c.adjustments||{}).some(v=>+v)&&!(c.adjustments?.hsl&&Object.values(c.adjustments.hsl).some(v=>+v)))continue;if(c.chroma||c.flip||C.identity(c,exportState))continue;try{const f=path.join(dir,'colour-'+i+'.cube');await fs.writeFile(f,C.cube(C.colourFn(c,exportState)));c._lutV155=f;}catch{}}}
  const D=require('./export-direct.cjs'),fit=exportState.fit||'contain',directInfo={stretches:0,frames:0,checks:[]},directMin=cfg.tuning?.directMin||30;/* geometry errors score under 28; a match scores 31–40 (Chrome and FFmpeg scale slightly differently) */
  const overlays=ext!=='webm'&&cfg.tuning?.overlay!==false;let stretches=gif||cfg.tuning?.direct===false?[]:D.plan(exportState,{fps,frames,speed,captions:!!exportState.captions,overlay:overlays,camera:overlays&&cfg.tuning?.camera!==false});
  const verdict=new Map();
  for(const st of stretches.filter(x=>x.kind==='plain')){if(verdict.has(st.clip))continue;check();const m=Math.floor((st.n0+st.n1)/2),browser=await drawFrame(m),c=exportState.clips[st.clip],a=asset(c.asset),pad=D.padColour(browser,width,h,a,fit);
   let best={q:0};for(const matrix of ['bt709','auto']){const f=D.feed({ffmpeg,asset:a,clip:c,stretch:{...st,n0:m,n1:m+1},fps,speed,width,height:h,fit,pad,matrix});const px=await f.next();f.stop();const q=px?D.psnr(browser,px,width,h):0;
    if(cfg.tuning?.dumpDirect){const k=cfg.tuning.dumpDirect+'-'+speed+'-'+matrix;await fs.writeFile(k+'-browser.bgra',browser);if(px)await fs.writeFile(k+'-direct.bgra',px);}if(q>best.q)best={q,matrix};if(q>=directMin)break;}
   verdict.set(st.clip,{ok:best.q>=directMin,pad,matrix:best.matrix});directInfo.checks.push({clip:st.clip,psnr:+best.q.toFixed(1),matrix:best.matrix});}
  // 0.15 (Phase 18, E2): an overlay stretch is checked on its own: its middle frame drawn whole by the export window
  // against the footage decoded by FFmpeg with the graphics (drawn alone) laid on top.
  let gfxRenderer=null;const gfxWindow=async()=>gfxRenderer||(gfxRenderer=await openRenderer(true));
  // Round 4 (R1): a camera layer is decoded by FFmpeg, scaled to cover its box, framed (focus, flip), cut to its shape with
  // a mask made once, and laid on the footage before the window's graphics (its border and shadow, titles). Its place and
  // timing are read from the graphics window (cameraSetupR4), so it sits where the preview puts it.
  const camFilterR4=(ci,n0,matrix)=>{const src=Math.max(0,ci.t0+(n0-ci.n0)/fps*ci.rate),lead=Math.min(1,src),k=Math.max(ci.cw/ci.aw,ci.ch/ci.ah),vw=ci.cw/k/ci.aw,vh=ci.ch/k/ci.ah,ox=(1-vw)*ci.fx/100,oy=(1-vh)/2,f=x=>x.toFixed(6);
   return {input:['-ss',ffTimeV155(src-lead),'-i',ci.path],filter:`setpts=(PTS-${lead.toFixed(6)}/TB)/${ci.rate.toFixed(6)}-0.0005/TB,fps=${fps}:start_time=0:round=up,crop=w=iw*${f(vw)}:h=ih*${f(vh)}:x=iw*${f(ox)}:y=ih*${f(oy)},scale=${ci.cw}:${ci.ch}:flags=bilinear:in_color_matrix=${matrix}${ci.mirror?',hflip':''},format=rgba,tpad=stop_mode=clone:stop=-1`};};
  const overlayArgs=(st,v,out,gfxFile)=>{const d=D.decodeArgs({ffmpeg,asset:asset(exportState.clips[st.clip].asset),clip:exportState.clips[st.clip],stretch:st,fps,speed,width,height:h,fit,pad:v.pad,matrix:v.matrix}),input=d.input.slice(0,d.input.indexOf('-map'));
   const ci=st.camInfo,cam=ci&&camFilterR4(ci,st.n0,v.matrix),raw=['-f','rawvideo','-pix_fmt','bgra','-s',width+'x'+h,'-framerate',String(fps)];
   const gfxIn=gfxFile?['-stream_loop','-1',...raw,'-i',gfxFile]:[...raw,'-i','pipe:0'],camIn=cam?[...cam.input,...(ci.mask?['-loop','1','-i',ci.mask]:[])]:[];
   const camGraph=cam?`[2:v]${cam.filter}[c0];`+(ci.mask?'[3:v]format=gray[m];[c0][m]alphamerge[c];':'[c0]null[c];')+`[v0][c]overlay=${ci.X}:${ci.Y}:format=auto:eof_action=repeat[v];`:'[v0]null[v];';
   const tail=out?[colourArgs[1]]:[];return {count:d.count,args:['-y','-v','error',...(out?['-stats']:[]),...input,...gfxIn,...camIn,'-filter_complex',`[0:v]${d.filter}[v0];${camGraph}[1:v]setpts=PTS-STARTPTS[g];[v][g]overlay=0:0:alpha=premultiplied:format=auto:eof_action=pass${tail.length?','+tail[0]:''}[o]`,'-map','[o]','-an',...(out?[...colourArgs.slice(2),...videoArgs,'-frames:v',String(d.count),'-f','mpegts',out]:['-frames:v','1','-f','rawvideo','-pix_fmt','bgra','pipe:1'])]};};
  const cameraSetupR4=async st=>{try{const r=await gfxWindow(),id=JSON.stringify(st.cam),info=async n=>{await drawOn(r,n);const q=await r.webContents.executeJavaScript('window.exportLayerInfoR4?.('+id+')||null');/* page sizes are in window points: scale them to the frame's pixels */if(q&&renderScaleR5!==1){for(const k of ['x','y','w','h','border'])if(typeof q[k]==='number')q[k]*=renderScaleR5;if(q.radius!=null&&!/%$/.test(String(q.radius)))q.radius=String((parseFloat(q.radius)||0)*renderScaleR5)+'px';}return q;};
    const mid=Math.floor((st.n0+st.n1)/2),a0=await info(st.n0),am=await info(mid),a1=await info(st.n1-1);if(!a0||!am||!a1||a0.opacity<.999)return false;
    const same=(p,q)=>['x','y','w','h','border'].every(k=>Math.abs(p[k]-q[k])<.5)&&p.radius===q.radius&&p.mirror===q.mirror&&p.fx===q.fx;if(!same(a0,am)||!same(a0,a1))return false;
    const span=(st.n1-1-st.n0)/fps,rate=span>0?(a1.target-a0.target)/span:0;if(!(rate>.05&&rate<8)||Math.abs(a0.target+rate*(mid-st.n0)/fps-am.target)>1.5*rate/fps)return false;
    const layer=(exportState.overlays||[]).find(o=>o.id===st.cam),ca=layer&&asset(layer.asset);if(!ca?.width||!ca?.height)return false;
    const b=a0.border,X=Math.ceil(a0.x+b),Y=Math.round(a0.y+b),cw=Math.max(2,Math.round(a0.w-2*b)),ch=Math.max(2,Math.round(a0.h-2*b));
    const outer=/%$/.test(a0.radius)?parseFloat(a0.radius)/100*a0.w:parseFloat(a0.radius)||0,rad=Math.max(0,Math.min(Math.min(cw,ch)/2,outer-b));let mask=null;
    if(rad>=.5){mask=path.join(dir,'mask-'+cw+'x'+ch+'-'+rad.toFixed(2)+'.png');if(!await fs.access(mask).then(()=>true,()=>false)){const e=`255*clip(${rad.toFixed(3)}-hypot(max(0,abs(X+0.5-${cw/2})-${(cw/2-rad).toFixed(3)}),max(0,abs(Y+0.5-${ch/2})-${(ch/2-rad).toFixed(3)}))+0.5,0,1)`;
     await new Promise((res,rej)=>{const p=spawn(ffmpeg,['-v','error','-y','-f','lavfi','-i',`color=c=black:s=${cw}x${ch}`,'-vf',`format=gray,geq=lum='${e}'`,'-frames:v','1',mask],{stdio:'ignore',windowsHide:true});p.on('error',rej);p.on('close',c=>c===0?res():rej(Error('mask')));});}}
    st.camInfo={raw:a0,path:ca.previewPath||ca.path,aw:ca.width,ah:ca.height,X,Y,cw,ch,mirror:!!a0.mirror,fx:a0.fx,t0:a0.target,n0:st.n0,rate,mask};return true;}catch{return false;}};
  const overlayFrame=(st,v,gfx)=>new Promise(resolve=>{const {args}=overlayArgs(st,v,null),p=spawn(ffmpeg,args,{stdio:['pipe','pipe','ignore'],windowsHide:true});procs.add(p);const chunks=[];p.stdout.on('data',c=>chunks.push(c));p.stdin.on('error',()=>{});p.on('error',()=>resolve(null));p.on('close',()=>{procs.delete(p);const b=Buffer.concat(chunks);resolve(b.length>=width*h*4?b.subarray(0,width*h*4):null);});p.stdin.end(gfx);});
  for(const st of stretches.filter(x=>x.kind==='overlay')){check();if(st.cam&&!await cameraSetupR4(st)){st.verdict={ok:false};directInfo.checks.push({camera:[st.n0,st.n1],ok:false});continue;}const m=Math.floor((st.n0+st.n1)/2),whole=await drawFrame(m),g=await gfxWindow().then(r=>drawOn(r,m)).catch(()=>null),a=asset(exportState.clips[st.clip].asset);let best={q:0};
   if(g)for(const matrix of ['bt709','auto']){const v={pad:D.padColour(whole,width,h,a,fit),matrix},px=await overlayFrame({...st,n0:m,n1:m+1},v,g);const q=px?D.psnr(whole,px,width,h):0,tileQ=px?D.worstTile(whole,px,width,h):null;
    if(cfg.tuning?.dumpDirect){const info=await gfxRenderer.webContents.executeJavaScript("JSON.stringify({cls:document.documentElement.className,flag:window.exportGraphicsV18,vis:getComputedStyle(document.querySelector('#native-video')).visibility,hidden:document.querySelector('#native-video').hidden,body:getComputedStyle(document.body).backgroundColor,canvas:getComputedStyle(document.querySelector('#ed-canvas')).backgroundColor})").catch(e=>e.message);await fs.writeFile(cfg.tuning.dumpDirect+'-gfxinfo.json',info+' alpha0='+g[3]+' alphaMid='+g[(540*width+960)*4+3]);}
    if(cfg.tuning?.dumpDirect){const k=cfg.tuning.dumpDirect+'-overlay-'+st.n0+'-'+matrix;await fs.writeFile(k+'-whole.bgra',whole);await fs.writeFile(k+'-gfx.bgra',g);if(px)await fs.writeFile(k+'-composite.bgra',px);}if(q>best.q)best={q,tile:tileQ,...v};if(q>=directMin)break;}
   st.verdict={ok:best.q>=directMin,pad:best.pad,matrix:best.matrix};directInfo.checks.push({overlay:[st.n0,st.n1],psnr:+best.q.toFixed(1),tile:best.tile==null?null:+best.tile.toFixed(1),/* 0.15.1: share of the graphics layer that is drawn on (0 = nothing drawn, 1 = fully opaque) */gfxCover:g?+(()=>{let n=0,c=0;for(let i=3;i<g.length;i+=4*97){n++;if(g[i])c++;}return c/n;})().toFixed(3):null,...(st.camInfo?{camera:{x:st.camInfo.X,y:st.camInfo.Y,w:st.camInfo.cw,h:st.camInfo.ch,rate:+st.camInfo.rate.toFixed(4),raw:st.camInfo.raw}}:{})});}
  stretches=stretches.filter(st=>st.kind==='overlay'?st.verdict?.ok:verdict.get(st.clip)?.ok);directInfo.stretches=stretches.length;directInfo.overlayFrames=0;
  const optsOf=st=>{const c=exportState.clips[st.clip],v=verdict.get(st.clip);return {ffmpeg,asset:asset(c.asset),clip:c,stretch:st,fps,speed,width,height:h,fit,pad:v.pad,matrix:v.matrix};};
  let windowDone=0,directDone=0,overlayDone=0,etaR4=null;
  // Round 4 (X7): the three kinds of work (FFmpeg pieces, graphics laid on by FFmpeg, frames drawn by the window) run side by
  // side at very different speeds, so time left is the slowest kind's remaining frames at its own measured speed.
  const leftR4=()=>{if(!etaR4)return null;const t=(now()-etaR4.t1)/1000;let worst=0;for(const [done,total,reused] of [[windowDone,etaR4.w,etaR4.rw],[directDone,etaR4.d,0],[overlayDone,etaR4.o,etaR4.ro]]){const own=done-reused,rem=total-done;if(rem<=0)continue;if(own<fps||t<1)return null;worst=Math.max(worst,rem/(own/t));}return worst*1.03+1;};
  const report=()=>{const n=windowDone+directDone+overlayDone,elapsed=(now()-started)/1000,left=etaR4?leftR4():n>fps?elapsed/n*(frames-n)*1.08:null;progress(n/frames*85,'Step 1 of 2 · Picture · '+Math.round(n/frames*100)+'%'+(left==null?'':' · about '+clock(left)+' left'));};
  // MP4 / MOV: the timeline is cut into pieces. Plain pieces are decoded and encoded by FFmpeg on their own, two at a
  // time, while the export window draws the others; the pieces are joined without re-encoding. (WebM and exports
  // without plain stretches use one encoder for the whole video.)
  const split=ext!=='webm'&&!gif&&cfg.tuning?.pieces!==false;
  if(split){
   const pieces=[];{let n=0;for(const st of stretches){if(st.n0>n)pieces.push({n0:n,n1:st.n0});pieces.push({n0:st.n0,n1:st.n1,st});n=st.n1;}if(n<frames)pieces.push({n0:n,n1:frames});}
   // 0.15 (Phase 18, E4): with more than a few seconds for the export window, a second window draws in parallel; window
   // stretches are cut into chunks so both stay busy. Each chunk is encoded on its own and joined like the others.
   const windowFrames=pieces.filter(pc=>!pc.st).reduce((n,pc)=>n+pc.n1-pc.n0,0),windows=Math.max(1,Math.min(+(cfg.tuning?.windows??2)||1,windowFrames>fps*6?2:1));
   const chunk=Math.max(fps*2,Math.ceil(windowFrames/(windows*3)));
   const overlayFrames=pieces.filter(pc=>pc.st?.kind==='overlay').reduce((n,pc)=>n+pc.n1-pc.n0,0),gfxWindows=Math.max(1,Math.min(+(cfg.tuning?.windows??2)||1,overlayFrames>fps*6?2:1)),gfxChunk=Math.max(fps*2,Math.ceil(overlayFrames/(gfxWindows*3)));
   for(let i=pieces.length-1;i>=0;i--){const pc=pieces[i],ov=pc.st?.kind==='overlay',size=pc.st?.still?fps*60:ov?gfxChunk:chunk;/* Round 4 (R7): camera pieces in one-minute parts, so a retry keeps all but the last minute */if((pc.st&&!ov)||pc.n1-pc.n0<=size*1.5)continue;const parts=[];for(let n=pc.n0;n<pc.n1;n+=size)parts.push({n0:n,n1:Math.min(pc.n1,n+size)});if(parts.length>1&&parts.at(-1).n1-parts.at(-1).n0<fps)parts.at(-2).n1=parts.pop().n1;pieces.splice(i,1,...parts.map(x=>ov?{...x,st:{...pc.st,n0:x.n0,n1:x.n1}}:x));}
   directInfo.gfxWindows=gfxWindows;
   directInfo.windows=windows;
   pieces.forEach((pc,i)=>pc.file=path.join(dir,'piece-'+String(i).padStart(4,'0')+'.ts'));
   // Round 4 (R7): finished pieces are kept until the export succeeds, in a folder named after the project and the export
   // settings. Exporting the same thing again after a failure reuses them and only makes what is missing.
   const resumeRoot=path.join(root,'render-resume');await fs.mkdir(resumeRoot,{recursive:true}).catch(()=>{});
   for(const name of await fs.readdir(resumeRoot).catch(()=>[])){const f=path.join(resumeRoot,name),st=await fs.stat(f).catch(()=>null);if(st&&Date.now()-st.mtimeMs>3*864e5)await fs.rm(f,{recursive:true,force:true}).catch(()=>{});}
   {const sig=JSON.parse(JSON.stringify(exportState));for(const k of ['time','panel','selected','active','timelineZoom','zoomLevel'])delete sig[k];
    resumeDirR4=path.join(resumeRoot,require('node:crypto').createHash('sha256').update(JSON.stringify({v:1,sig,cfg:{...cfg,tuning:undefined},fps,width,h,ext,pieces:pieces.map(pc=>[pc.n0,pc.n1,pc.st?.kind||'w'])})).digest('hex').slice(0,24));await fs.mkdir(resumeDirR4,{recursive:true});const t=new Date();await fs.utimes(resumeDirR4,t,t).catch(()=>{});}
   const keptR4=pc=>path.join(resumeDirR4,path.basename(pc.file)),reuseR4=async pc=>{const k=keptR4(pc);if(!await fs.access(k).then(()=>true,()=>false))return false;await fs.link(k,pc.file).catch(()=>fs.copyFile(k,pc.file));directInfo.resumedFrames=(directInfo.resumedFrames||0)+pc.n1-pc.n0;return true;};
   const keepR4=async pc=>{await fs.link(pc.file,keptR4(pc)).catch(()=>fs.copyFile(pc.file,keptR4(pc)).catch(()=>{}));resumeKeptR4=true;};
   const runOverlay=async(pc,r)=>{if(await reuseR4(pc)){overlayDone+=pc.n1-pc.n0;etaR4&&(etaR4.ro+=pc.n1-pc.n0);report();return;}if(pc.st.still){const g=pc.file+'.gfx';await fs.writeFile(g,await drawOn(r,pc.n0));const {args}=overlayArgs(pc.st,pc.st.verdict,pc.file,g);let err='',counted=0;const p=spawn(ffmpeg,args,{stdio:['ignore','ignore','pipe'],windowsHide:true});procs.add(p);
     p.stderr.on('data',x=>{const t=String(x);err=(err+t).slice(-3000);const m=/frame=\s*(\d+)/g;let k,last=null;while((k=m.exec(t)))last=+k[1];if(last!=null){overlayDone+=last-counted;directInfo.overlayFrames+=last-counted;counted=last;report();}});
     await new Promise((resolve,reject)=>{p.on('error',reject);p.on('close',code=>{procs.delete(p);const left=pc.n1-pc.n0-counted;overlayDone+=left;directInfo.overlayFrames+=left;directInfo.cameraFrames=(directInfo.cameraFrames||0)+pc.n1-pc.n0;code===0?resolve():reject(Error((cancelled()||/cancel/i.test(err))?'Export cancelled.':'Video encoding failed: '+err.slice(-300)));});});await fs.rm(g,{force:true});await keepR4(pc);return;}
    const {args,count}=overlayArgs(pc.st,pc.st.verdict,pc.file);let err='';const p=spawn(ffmpeg,args,{stdio:['pipe','ignore','pipe'],windowsHide:true});procs.add(p);
    const done=new Promise((resolve,reject)=>{p.on('error',reject);p.on('close',code=>{procs.delete(p);code===0?resolve():reject(Error((cancelled()||/cancel/i.test(err))?'Export cancelled.':'Video encoding failed: '+err.slice(-300)));});});p.stderr.on('data',x=>{err=(err+x).slice(-3000);});p.stdin.on('error',()=>{});
    for(let n=pc.n0;n<pc.n1;n++){check();if(encodeError)throw encodeError;const px=await drawOn(r,n);if(!p.stdin.write(px))await Promise.race([once(p.stdin,'drain'),done]);overlayDone++;directInfo.overlayFrames++;if(n%Math.max(1,Math.round(fps/2))===0)report();}
    p.stdin.end();await done;await keepR4(pc);};
   // 0.15 (Phase 18, E6): a plain piece depends only on its source file and the FFmpeg command, so it is kept in
   // render-cache/ under a key made of both (file path, size and modification time included) and reused by later
   // exports: exporting again after changing a title re-renders the title, not the footage around it.
   const cacheDir=path.join(root,'render-cache'),cached=async(d,args)=>{const a=d.input[d.input.indexOf('-i')+1];const st=await fs.stat(a).catch(()=>null);if(!st||cfg.tuning?.cache===false)return null;
    return path.join(cacheDir,require('node:crypto').createHash('sha256').update(JSON.stringify({v:1,a,size:st.size,mtime:st.mtimeMs,args})).digest('hex')+'.ts');};
   const runDirect=async pc=>{const d=D.decodeArgs(optsOf(pc.st)),args=[...d.input,'-vf',d.filter+','+colourArgs[1],...colourArgs.slice(2),...videoArgs,'-frames:v',String(d.count),'-f','mpegts'],key=await cached(d,args);
    if(key&&await fs.access(key).then(()=>true,()=>false)){await fs.link(key,pc.file).catch(()=>fs.copyFile(key,pc.file));const t=new Date();await fs.utimes(key,t,t).catch(()=>{});directDone+=d.count;directInfo.frames+=d.count;directInfo.reused=(directInfo.reused||0)+d.count;return;}
    await new Promise((resolve,reject)=>{let err='',counted=0;
    const p=spawn(ffmpeg,['-y','-v','error','-stats',...args,pc.file],{stdio:['ignore','ignore','pipe'],windowsHide:true});procs.add(p);
    p.stderr.on('data',x=>{const t=String(x);err=(err+t).slice(-3000);const m=/frame=\s*(\d+)/g;let k,last=null;while((k=m.exec(t)))last=+k[1];if(last!=null){directDone+=last-counted;counted=last;}});
    p.on('error',reject);p.on('close',code=>{procs.delete(p);directDone+=d.count-counted;directInfo.frames+=d.count;code===0?resolve():reject(Error((cancelled()||/cancel/i.test(err))?'Export cancelled.':'Video encoding failed: '+err.slice(-300)));});});
    if(key){await fs.mkdir(cacheDir,{recursive:true}).catch(()=>{});await fs.link(pc.file,key).catch(()=>fs.copyFile(pc.file,key).catch(()=>{}));}};
   /* Round 4: Cancel stops running FFmpeg pieces at once (they used to finish first, up to a minute later) */const cancelWatchR4=setInterval(()=>{if(cancelled())for(const p of procs)try{p.kill('SIGKILL');}catch{}},250);stopDirect=(prev=>()=>{clearInterval(cancelWatchR4);prev();})(stopDirect);
   {const sum=f=>pieces.filter(f).reduce((n,pc)=>n+pc.n1-pc.n0,0);etaR4={t1:now(),w:sum(pc=>!pc.st),d:sum(pc=>pc.st&&pc.st.kind!=='overlay'),o:sum(pc=>pc.st?.kind==='overlay'),rw:0,ro:0};}
   const queue=pieces.filter(pc=>pc.st&&pc.st.kind!=='overlay');let at=0;const worker=async()=>{while(at<queue.length){check();await runDirect(queue[at++]);}};
   const directAll=Promise.all([worker(),worker()]);directAll.catch(e=>{encodeError=encodeError||e;});
   const windowQueue=pieces.filter(pc=>!pc.st);let wat=0;
   const windowWorker=async r=>{while(wat<windowQueue.length){const pc=windowQueue[wat++];if(await reuseR4(pc)){windowDone+=pc.n1-pc.n0;etaR4&&(etaR4.rw+=pc.n1-pc.n0);report();continue;}const enc=encoder(pc.file,'mpegts');
    for(let n=pc.n0;n<pc.n1;n++){check();if(encodeError)throw encodeError;await enc.write(await drawOn(r,n));windowDone++;if(n%Math.max(1,Math.round(fps/2))===0)report();}
    await enc.end();await keepR4(pc);}};
   const second=windows>1&&windowQueue.length>1?openRenderer().catch(()=>null):null;
   const overlayQueue=pieces.filter(pc=>pc.st?.kind==='overlay');let oat=0;const overlayWorker=async r=>{while(oat<overlayQueue.length)await runOverlay(overlayQueue[oat++],r);};
   const overlayAll=overlayQueue.length?Promise.all([gfxWindow().then(overlayWorker),gfxWindows>1&&overlayQueue.length>1?openRenderer(true).then(overlayWorker,()=>null):null]):Promise.resolve();overlayAll.catch(e=>{encodeError=encodeError||e;});
   await Promise.all([windowWorker(renderer),second?second.then(r=>r&&windowWorker(r)):null,overlayAll]);
   while(true){const r=await Promise.race([directAll.then(()=>true),new Promise(r=>setTimeout(r,500,false))]);check();report();if(r)break;}
   if(encodeError)throw encodeError;
   const list=path.join(dir,'pieces.txt');await fs.writeFile(list,pieces.map(pc=>`file '${pc.file.replace(/'/g,"'\\''")}'\nduration ${((pc.n1-pc.n0)/fps).toFixed(6)}`).join('\n'));
   await run(ffmpeg,['-y','-v','error','-f','concat','-safe','0','-i',list,'-c','copy',videoFile]);
   pruneRenderCacheV18(path.join(root,'render-cache'),+(cfg.tuning?.cacheLimit||3e9)).catch(()=>{});
  }else{
   const enc=encoder(videoFile);let si=0,direct=null;
   for(let n=0;n<frames;n++){
    check();if(encodeError)throw encodeError;
    let pixels=null;const st=stretches[si];
    if(st&&n>=st.n0){if(!direct){direct=D.feed(optsOf(st));const mine=direct;const prev=stopDirect;stopDirect=()=>{prev();mine.stop();};}
     const t0=now();pixels=await direct.next();T.decode=(T.decode||0)+now()-t0;if(pixels){directInfo.frames++;directDone++;}
     if(n>=st.n1-1||!pixels){direct.stop();direct=null;si++;if(!pixels)while(stretches[si]&&stretches[si].n1<=n+1)si++;}}
    if(!pixels){pixels=await drawFrame(n);windowDone++;}
    await enc.write(pixels);
    if(n%Math.max(1,Math.round(fps/2))===0)report();
   }
   await enc.end();
  }
  const R=await renderer.webContents.executeJavaScript('window.exportTimingV15||{}').catch(()=>({}));for(const r of extraRenderers)try{if(!r.isDestroyed())r.destroy();}catch{}renderer=null;ctx.timing={frames,...T,seek:R.seek||0,wait:R.wait||0,renderMs:Math.round(now()-started),direct:directInfo};
 }
 check();
 const audio=path.join(dir,'audio.wav');
 if(!gif){
 // 0.15 (Phase 7) sound. AU-04: level balancing is one gain per source file (measured once over the whole
 // file), so the halves of a split clip match; noise reduction is per clip as before. AU-10: each clip's sound
 // is padded to its exact length, so a short audio track can't pull later clips out of sync.
 const level=!!state.audio?.level,noise=!!state.audio?.noise,gains={};
 /* Round 4 (PM-2): every sound item (clip sound, audio clip, music, narration) can have its own clean-up. An item's own
    setting wins; without one, the project-wide switches apply as before (noise and levelling on everything but music). */
 const cleanR4=(item,kind)=>{const f=[];if(item?.noise!=null){const n=+item.noise||0;if(n>0)f.push('afftdn=nr='+(6+n*.24).toFixed(1)+':nf=-25');}else if(noise&&kind!=='music')f.push('afftdn=nf=-25');
  const e=Math.max(0,Math.min(100,+item?.enhance||0));if(e>0)f.push('highpass=f=80','equalizer=f=3200:t=q:w=1.2:g='+(e*.06).toFixed(2),'acompressor=threshold=-21dB:ratio='+(1+e*.03).toFixed(2)+':attack=8:release=120:makeup='+(1+e*.01).toFixed(2));return f;};
 const evenR4=(item,kind)=>item?.normalize!=null?!!item.normalize:(level&&kind!=='music');
 /* 0.16.1 (M17): the loudness target can be set per project (state.audio.lufs, default -16) */const lufsV161=Math.max(-30,Math.min(-9,Number(state.audio?.lufs)||-16));
 const loudness=async(a,on)=>{if(!on||!a?.hasAudio&&a?.kind!=='audio')return 0;if(gains[a.id]!=null)return gains[a.id];let text='';await run(ffmpeg,['-hide_banner','-nostats','-i',a.path,'-vn','-af','loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json','-f','null','-'],null,null,d=>{text=(text+d).slice(-6000);}).catch(()=>{});const m=/"input_i"\s*:\s*"(-?[\d.]+|-inf)"/.exec(text),i=m&&m[1]!=='-inf'?+m[1]:null;return gains[a.id]=i==null?0:Math.max(-12,Math.min(18,lufsV161-i));};
 const tempo=v=>{const f=[];while(v>2){f.push('atempo=2');v/=2;}while(v<.5){f.push('atempo=0.5');v/=.5;}if(Math.abs(v-1)>1e-6)f.push('atempo='+v);return f;};
 const pieces=[];for(let i=0;i<state.clips.length;i++){check();const c=state.clips[i],a=asset(c.asset),file=path.join(dir,'audio-'+i+'.wav'),d=(c.end-c.start)/speed;let args=['-y'];if(a.hasAudio)args.push('-ss',ffTimeV155(c.start),'-t',ffTimeV155(c.end-c.start),'-i',a.path);else args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',ffTimeV155(d));const filters=[];if(a.hasAudio){filters.push(...tempo(speed));filters.push(...cleanR4(c,'clip'));const g=await loudness(a,evenR4(c,'clip'));if(g)filters.push('volume='+g.toFixed(2)+'dB');}filters.push('volume='+((c.muted||state.hiddenTracks?.audio)?0:Math.max(0,Math.min(3,(state.audio?.voice??100)/100*((c.volume??100)/100)))));if(!c.muted&&c.audioFadeIn>0)filters.push('afade=t=in:st=0:d='+Math.min(d,c.audioFadeIn/speed));if(!c.muted&&c.audioFadeOut>0)filters.push('afade=t=out:st='+Math.max(0,d-c.audioFadeOut/speed)+':d='+Math.min(d,c.audioFadeOut/speed));filters.push('aresample=48000','apad');args.push('-vn','-af',filters.join(','),'-ar','48000','-ac','2','-t',ffTimeV155(d),file);await run(ffmpeg,args);pieces.push(file);progress(90+i/state.clips.length*5,'Step 2 of 2 · Sound · clip '+(i+1)+' of '+state.clips.length);}
 const list=path.join(dir,'concat.txt');await fs.writeFile(list,pieces.map(p=>`file '${p.replace(/'/g,"'\\''")}'`).join('\n'));const joined=path.join(dir,'joined.wav');await run(ffmpeg,['-y','-f','concat','-safe','0','-i',list,'-c','copy',joined]);
 // AU-02: music and narration play at normal speed and are placed in output time, as in the preview; audio clips
 // on the timeline follow the project speed like the video. Fades are in output time.
 // AU-01: "Keep music quiet beneath voice" lowers the music only while someone speaks (a compressor keyed by the
 // clip sound and narration), instead of keeping the whole track at 45%.
 const args=['-y','-i',joined],filters=[],extra=[],voices=['[0:a]'],ducked=[];let idx=1,music=null;
 const tracks=[...(state.audioClips||[]).filter(t=>!t.muted&&!state.hiddenTracks?.audio).map(t=>/* 0.15 (Phase 29): split music / narration keep their role */t.role==='music'?{t,volume:(state.audio?.music??20)*(t.volume??100)/100,kind:'music'}:t.role==='voice'?{t,volume:(state.audio?.voice??100)*(t.volume??100)/100,kind:'voice'}:{t,volume:t.volume??100,kind:'clip'}),...(state.music?.asset&&!state.hiddenTracks?.music?[{t:state.music,volume:(state.audio?.music??20)*(state.music.volume??100)/100,kind:'music'}]:[]),...(state.voiceover?.asset&&!state.hiddenTracks?.audio?[{t:state.voiceover,volume:(state.audio?.voice??100)*(state.voiceover.volume??100)/100,kind:'voice'}]:[])];
 for(const {t:track,volume,kind} of tracks){const a=asset(track.asset),follows=kind==='clip',own=Math.max(.25,Math.min(4,+track.speed||1)),len=track.end!=null?(track.end-track.start)/(follows?1:speed)*own:null;if(kind==='music')args.push('-stream_loop','-1');if(track.sourceIn!=null)args.push('-ss',ffTimeV155(track.sourceIn));if(len!=null)args.push('-t',ffTimeV155(len));args.push('-i',a.path);
  const outLen=track.end!=null?(track.end-track.start)/speed:null,f=['aresample=48000',...tempo((follows?speed:1)*own),...cleanR4(track,kind)];{const g=await loudness(a,evenR4(track,kind));if(g)f.push('volume='+g.toFixed(2)+'dB');}
  f.push('volume='+(Math.min(kind==='music'?1.5:3,volume/100)).toFixed(3));if(track.fadeIn)f.push('afade=t=in:d='+(track.fadeIn/speed));if(track.fadeOut&&outLen!=null)f.push('afade=t=out:st='+Math.max(0,outLen-track.fadeOut/speed)+':d='+(track.fadeOut/speed));f.push('adelay='+Math.round((track.start||0)/speed*1000)+':all=1');
  filters.push(`[${idx}:a]${f.join(',')}[a${idx}]`);if((kind==='music'||kind==='clip')&&track.duck)ducked.push(`a${idx}`);else{extra.push(`[a${idx}]`);if(kind==='voice')voices.push(`[a${idx}]`);}idx++;}
 /* several ducked music pieces (music that was split) are mixed into one music bus first */if(ducked.length===1)music=ducked[0];else if(ducked.length>1){filters.push(ducked.map(x=>`[${x}]`).join('')+`amix=inputs=${ducked.length}:duration=longest:normalize=0[mbus]`);music='mbus';}
 const mix=[];
 if(music){const n=voices.length,split=voices.map((v,i)=>{filters.push(`${v}asplit=2[vm${i}][vs${i}]`);return i;});filters.push(split.map(i=>`[vs${i}]`).join('')+(n>1?`amix=inputs=${n}:normalize=0,`:'')+'aformat=channel_layouts=stereo[key]');filters.push(`[${music}][key]sidechaincompress=threshold=0.025:ratio=8:attack=25:release=450:makeup=1[duck]`);mix.push(...split.map(i=>`[vm${i}]`).filter((_,i)=>i===0),'[duck]',...extra.map(x=>voices.includes(x)?`[vm${voices.indexOf(x)}]`:x));}
 else mix.push('[0:a]',...extra);
 if(mix.length>1||music){filters.push(mix.join('')+`amix=inputs=${mix.length}:duration=first:normalize=0,alimiter=limit=0.95[out]`);args.push('-filter_complex',filters.join(';'),'-map','[out]');}
 else args.push('-af','alimiter=limit=0.95');
 args.push('-t',ffTimeV155(duration),'-ar','48000','-ac','2',audio);await run(ffmpeg,args);
 }
 check();progress(96,'Step 2 of 2 · Saving');const output=path.join(dir,'output.'+ext);
 if(audioOnly){const codec=ext==='mp3'?['-c:a','libmp3lame','-b:a','256k']:ext==='m4a'?['-c:a','aac','-b:a','256k']:['-c:a','pcm_s16le'];await run(ffmpeg,['-y','-i',audio,...codec,output]);}
 else if(gif)await run(ffmpeg,['-y','-i',videoFile,'-filter_complex','split[a][b];[a]palettegen[p];[b][p]paletteuse','-loop','0',output]);
 else{/* Phase H: FFmpeg 9 drops the stream's BT.709 tags when copying it into the final file, so they are written again here. */const tag=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv'];const codec=ext==='webm'?['-c:v','copy',...tag,'-c:a','libopus']:['-c:v','copy',...tag,'-c:a','aac','-b:a','192k','-movflags','+faststart'];
  // 0.15 (Phase 19): markers become chapters (QuickTime, VLC and most players list them). A first chapter starting
  // at 0 is added when the first marker is later, since players expect chapters to cover the whole video.
  const marks=(state.markers||[]).map(m=>({t:Math.max(0,Math.min(duration,(+m.t||0)/speed)),label:String(m.label||'Chapter').replace(/[=;#\\\n]/g,' ').slice(0,80)})).filter(m=>m.t<duration-.2).sort((a,b)=>a.t-b.t);const chapterArgs=[];
  if(marks.length){if(marks[0].t>=1)marks.unshift({t:0,label:'Introduction'});const meta=path.join(dir,'chapters.txt');await fs.writeFile(meta,';FFMETADATA1\n'+marks.map((m,i)=>'[CHAPTER]\nTIMEBASE=1/1000\nSTART='+Math.round(m.t*1000)+'\nEND='+Math.round((marks[i+1]?.t??duration)*1000)+'\ntitle='+m.label+'\n').join(''));chapterArgs.push('-f','ffmetadata','-i',meta,'-map_chapters','2');}
  await run(ffmpeg,['-y','-i',videoFile,'-i',audio,...chapterArgs,'-map','0:v:0','-map','1:a:0',...codec,'-t',ffTimeV155(duration),output]);}
 check();await fs.copyFile(output,dest);let srt;if(cfg.captions?.startsWith('Separate')){srt=dest.replace(/\.[^.]+$/,'.srt');await ctx.validateOutput?.(srt);/* 0.15: ask before replacing a caption file that is already there */const there=await fs.access(srt).then(()=>true,()=>false);if(there&&ctx.confirmReplace&&!(await ctx.confirmReplace(srt)))srt=undefined;else await fs.writeFile(srt,subtitles(state));}progress(100,'Export complete');return {path:dest,srt,timing:ctx.timing,...(tinyV161.length?{fixed:tinyV161.length+' clip'+(tinyV161.length>1?'s':'')+' shorter than one frame '+(tinyV161.length>1?'were':'was')+' left out.'}:{})};
 }catch(e){failedR4=true;if(resumeKeptR4&&!/cancel/i.test(e?.message||''))try{e.message+=' The part already made is kept: export again with the same settings to continue from there.';}catch{}throw e;}finally{if(!failedR4&&resumeDirR4)await fs.rm(resumeDirR4,{recursive:true,force:true}).catch(()=>{});stopDirect();for(const r of extraRenderers)try{if(!r.isDestroyed())r.destroy();}catch{}renderer=null;if(encoding&&!encoding.killed)encoding.kill();await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
module.exports={exportProject,subtitles,dimensions,hardwareEncoder:hardwareEncoderV15};
