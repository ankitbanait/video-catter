const {ffTime:ffTimeV155}=require('./engines/fftime.cjs');
/* 0.15.5: decodes one picture with Windows Imaging (WIC) into a PNG. File names arrive in environment variables, never in the script. */
const WIC_PNG_V155="Add-Type -AssemblyName PresentationCore; $i=[IO.File]::OpenRead($env:VC_IN); try { $d=[Windows.Media.Imaging.BitmapDecoder]::Create($i,[Windows.Media.Imaging.BitmapCreateOptions]::None,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad); $e=New-Object Windows.Media.Imaging.PngBitmapEncoder; $e.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($d.Frames[0])); $o=[IO.File]::Create($env:VC_OUT); try { $e.Save($o) } finally { $o.Close() } } finally { $i.Close() }";
/* Round 4, Phase K: startup marks in ms since the process started (read by the startup benchmark). */
const startupK={main:Math.round(performance.now())};globalThis.startupK=startupK;
const {app,BrowserWindow,ipcMain,dialog,protocol,net,session,screen,shell,safeStorage,nativeTheme,Menu,powerSaveBlocker,crashReporter}=require('electron');
/* Round 4, Phase F (section 11): crash dumps are kept on this Mac (nothing is uploaded) so a problem report can include them. */
try{crashReporter.start({uploadToServer:false,compress:true});}catch{}
const diagR5=require('./engines/diagnostics.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process'),os=require('node:os');
/* Round 4 (I-7): a release build never opens a debugging door (anyone could run code with its screen and microphone access).
   It restarts itself without those switches. The Dev build keeps them for testing; VV_HARDEN=1 makes the Dev build behave like a release. */
{const dev=app.isPackaged&&require('../package.json').name==='video-visor-dev'&&process.env.VV_HARDEN!=='1',risky=/^--(remote-debugging-(port|pipe|address)|inspect(-brk|-port)?|js-flags)(=|$)/;
 if(app.isPackaged&&!dev&&process.argv.slice(1).some(a=>risky.test(a))){app.relaunch({args:process.argv.slice(1).filter(a=>!risky.test(a))});app.exit(0);}}
const ffmpeg=require('ffmpeg-static').replace(/app\.asar([\\/])/,'app.asar.unpacked$1');
/* 0.15 (Phase 21): the Dev build also honours a test data folder, so benchmarks never touch the Dev workspace you use */if(process.env.VIDEO_VISOR_TEST_HOME&&(!app.isPackaged||require('../package.json').name==='video-visor-dev'))app.setPath('userData',path.resolve(process.env.VIDEO_VISOR_TEST_HOME));
/* 0.15 (Win-fix 13): on Windows the app is named "Video Catter" (message boxes were titled "video-visor"). The data folder
   stays where it is (%APPDATA%\video-visor), so existing projects are kept. */
if(process.platform==='win32'&&app.getName()!=='Video Catter'){const keepUserData=app.getPath('userData');app.setName('Video Catter');app.setPath('userData',keepUserData);}
protocol.registerSchemesAsPrivileged([{scheme:'visor',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true,corsEnabled:true}}]);
let recorderController;let connector=null,connectionFile=null;let libraryCache;let win,root,storage,registry={},currentJob=null;let projectStore,closing=false,recoveryPrompt=false;
/* 0.15 (Win-fix 5): one running app per workspace. A second launch (Start menu, taskbar, a file opened with the app) used to open a
   second full app on the same workspace-v2 data (projects.json/media.json overwritten, connector port and connector.json clashing).
   Now it hands its media files to the running app, which comes to the front, and quits. The lock follows userData, so a test
   data folder (VIDEO_VISOR_TEST_HOME) keeps its own instance. */
if(!app.requestSingleInstanceLock()){app.quit();return;}
const MEDIA_ARG_V15=/\.(mp4|m4v|mov|webm|mkv|avi|mp3|wav|m4a|aac|flac|ogg|png|jpe?g|webp|gif|tiff?|avif|heic)$/i;
async function mediaArgsV15(argv,cwd){const out=[];for(const arg of (argv||[]).slice(1)){if(typeof arg!=='string'||!arg||arg.startsWith('-')||!MEDIA_ARG_V15.test(arg))continue;const file=path.resolve(cwd||process.cwd(),arg);if(out.includes(file))continue;if(await fs.stat(file).then(s=>s.isFile(),()=>false))out.push(file);}return out;}
app.on('second-instance',async(_event,argv,cwd)=>{if(!win||win.isDestroyed())return;if(win.isMinimized())win.restore();win.show();win.focus();
 try{const files=await mediaArgsV15(argv,cwd);if(!files.length)return;const assets=await importMany(files);if(assets.length)await win.webContents.executeJavaScript('window.nativeImport?.(false,'+JSON.stringify(assets)+')');}catch(e){logDiagnostic('second-instance',e.message);}});
const url=id=>'visor://media/'+id;
// 0.15: jobRef lets the render queue run its own processes in a background slot (see backgroundJob).
/* 0.15.1 (Windows): whisper-cli reads its arguments in the Windows ANSI code page, so a path with Hindi, Chinese, Japanese and
   similar letters (a user name in those scripts puts them in every app folder) became "?????" and captions failed. There it runs
   in the folder of its audio, with names relative to it, and the model is linked (or copied) into that folder for the run. */
async function runWhisper(bin,args,onData,input,onErrorData,jobRef){const odd=x=>/[^\x20-\x7e]/.test(String(x));const ix=k=>args.indexOf(k)+1;
 if(process.platform!=='win32'||![ix('-m'),ix('-f'),ix('-of')].some(i=>i>0&&odd(args[i])))return run(bin,args,onData,input,onErrorData,jobRef);
 const cwd=path.dirname(args[ix('-f')]),a=[...args];
 const m=ix('-m');if(m>0){const local=path.join(cwd,'whisper-'+path.basename(a[m]).replace(/[^\w.-]/g,'_'));const want=(await fs.stat(a[m])).size;const have=await fs.stat(local).then(x=>x.size,()=>-1);if(have!==want){await fs.rm(local,{force:true});await fs.link(a[m],local).catch(()=>fs.copyFile(a[m],local));}a[m]=local;}
 for(const k of ['-m','-f','-of']){const i=ix(k);if(i>0)a[i]=path.relative(cwd,a[i])||'.';}
 if(a.some(odd)&&[ix('-m'),ix('-f'),ix('-of')].some(i=>i>0&&odd(a[i])))logDiagnostic('speech-path',{note:'a speech file is outside the audio folder'});
 try{return await run(bin,a,onData,input,onErrorData,jobRef,{cwd});}finally{if(m>0)await fs.rm(path.join(cwd,a[m]),{force:true}).catch(()=>{});}}
function run(bin,args,onData,input,onErrorData,jobRef,spawnOpts){const J=jobRef||currentJob;return new Promise((resolve,reject)=>{if(J?.cancelled){reject(Error('Cancelled'));return;}const p=spawn(bin,args,{windowsHide:true,...(spawnOpts||{})}),chunks=[];p.stdin.on('error',()=>{});p.stdin.end(input||'');let err='';if(J)J.child=p;p.stdout.on('data',d=>{chunks.push(d);onData?.(d);});p.stderr.on('data',d=>{err=(err+d).slice(-16000);onErrorData?.(d);});p.on('error',reject);p.on('close',code=>{code===0&&!J?.cancelled?resolve(Buffer.concat(chunks)):reject(Error(J?.cancelled?'Cancelled':err||'Processing failed ('+code+')'));});});}
// 0.15: the render queue renders in its own slot, so captions, tools, Magic Edit, exports and recording keep working.
let backgroundJob=null,quitDuringRenderV15=false;
const runBg=(bin,args,onData,input,onErrorData)=>run(bin,args,onData,input,onErrorData,backgroundJob);
async function backgroundJobRun(fn){if(backgroundJob)throw Error('A render is already running.');backgroundJob={cancelled:false};try{return await fn();}finally{backgroundJob=null;}}
// 0.15: media details come from the native ffmpeg (engines/probe.cjs), not the Intel-only ffprobe.
const probeV15=require('./engines/probe.cjs');
async function probe(file){return probeV15.probe(ffmpeg,file);}
// 0.15 edit copies. Chromium seeks by decoding from the previous keyframe, so footage with keyframes
// seconds apart made every exported frame decode up to hundreds of frames (~48 ms a frame). Such footage
// gets a copy with a keyframe every second, made with Apple's hardware encoder; preview and export use it.
// Formats Chromium can't play (HEVC, ProRes, 10-bit H.264) get the same copy before they can be used.
let preparingV15=null;const pendingCopiesV15=new Map();let copyQueueV15=Promise.resolve();
function ffmpegV15(args,onErr){let child;const promise=new Promise((resolve,reject)=>{child=spawn(ffmpeg,args,{windowsHide:true});let err='';child.stdin.on('error',()=>{});child.stdin.end();child.stderr.on('data',d=>{err=(err+d).slice(-8000);onErr?.(String(d));});child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error(child.killedByUserV15?'Cancelled':err.split('\n').filter(Boolean).slice(-2).join(' ')||'Processing failed ('+code+')')));});return{child,promise};}
function copyArgsV15(input,output,meta,encoder,hdr){const fps=Math.max(1,Math.round(meta.fps||30)),rate=Math.round(Math.min(80e6,Math.max(6e6,(meta.width||1920)*(meta.height||1080)*fps*.12)));return ['-y','-nostdin',...(encoder==='vt'?['-hwaccel','videotoolbox']:[]),'-i',input,'-map','0:v:0','-map','0:a:0?',...(encoder==='vt'?['-c:v','h264_videotoolbox','-b:v',String(rate),'-maxrate',String(Math.round(rate*1.5)),'-bufsize',String(rate*2)]:/^h264_/.test(encoder)?['-c:v',encoder,'-b:v',String(rate),'-maxrate',String(Math.round(rate*1.5)),'-bufsize',String(rate*2)]:['-c:v','libx264','-preset','veryfast','-crf','18']),'-g',String(fps),...(hdr?['-vf',probeV15.toneMap,'-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709']:[]),'-pix_fmt',encoder==='h264_qsv'?'nv12':'yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',output];}
async function makeCopyV15(input,output,meta,{label,blocking}={}){
 const started=Date.now();const onErr=d=>{const m=/time=(\d+):(\d+):([\d.]+)/.exec(d);if(m&&label&&meta.duration){const t=+m[1]*3600+ +m[2]*60+ +m[3],pct=Math.max(0,Math.min(99,Math.round(t/meta.duration*100)));progress(pct,label+' · '+pct+'%');}};
 const hdr=probeV15.isHdr(await probeV15.probe(ffmpeg,input).catch(()=>null));
 /* 0.15.5: on Windows the graphics chip export found (NVIDIA, Quick Sync or AMD) makes the copy, then the processor if it fails */const hwV155=process.platform==='win32'?await require('./engines/export.cjs').hardwareEncoder(ffmpeg).catch(()=>false):false;
 for(const encoder of process.platform==='darwin'?['vt','x264']:hwV155?[hwV155,'x264']:['x264']){/* 0.15 (Phase 32): VideoToolbox is macOS only */
  const job=ffmpegV15(copyArgsV15(input,output,meta,encoder,hdr),onErr);if(blocking)preparingV15={child:job.child};
  try{await job.promise;logDiagnostic('edit-copy',{name:path.basename(input),encoder,hdr,seconds:Math.round(meta.duration),ms:Date.now()-started});return output;}
  catch(e){if(/Cancelled/.test(e.message))throw Error('Import cancelled.');logDiagnostic('edit-copy',{name:path.basename(input),encoder,failed:e.message.slice(0,300)});}
  finally{if(blocking)preparingV15=null;}
 }
 throw Error('This video could not be prepared for editing.');
}
function scheduleCopyV15(id){
 const a=registry[id];if(!a||pendingCopiesV15.has(id))return;const out=path.join(root,'edit-'+id+'.mp4');
 const task=copyQueueV15.catch(()=>{}).then(async()=>{const job=makeCopyV15(a.path,out,a);await job;if(registry[id]){registry[id].previewPath=out;registry[id].editCopy=true;await saveRegistryV15();win?.webContents.send('media-ready',id);}}).catch(e=>logDiagnostic('edit-copy',{id,failed:e.message})).finally(()=>pendingCopiesV15.delete(id));
 copyQueueV15=task;pendingCopiesV15.set(id,task);
}
// Before an export: wait for edit copies still being made for the footage it uses, so it gets the fast path.
async function waitForCopiesV15(state,report=progress){const ids=[...new Set([...(state.clips||[]).map(c=>c.asset),...(state.overlays||[]).map(o=>o.asset)])].filter(id=>pendingCopiesV15.has(id));for(const id of ids){report(0,'Preparing footage for a fast export · '+(registry[id]?.name||''));await pendingCopiesV15.get(id);}}
// 0.9: files are checked by type before FFmpeg sees them, and read errors are reported in plain language
// (the technical detail goes to diagnostics.log).
const SUPPORTED=/^\.(mp4|mov|m4v|webm|mkv|avi|mpg|mpeg|wmv|flv|3gp|mts|m2ts|ts|ogv|mp3|wav|m4a|aac|ogg|flac|aif|aiff|opus|wma|png|jpe?g|webp|gif|tiff?|avif|heic|pdf)$/;
/* 0.15 (PR-05): the media list is written to a temporary file and renamed, so a crash mid-write can't corrupt it; writes are queued. */
let registryWriteV15=Promise.resolve();function saveRegistryV15(){const text=JSON.stringify(registry),target=path.join(root,'media.json'),temp=target+'.'+randomUUID()+'.tmp';registryWriteV15=registryWriteV15.catch(()=>{}).then(async()=>{try{await fs.writeFile(temp,text);await fs.rename(temp,target);}finally{await fs.unlink(temp).catch(()=>{});}});return registryWriteV15;}
async function register(file,cursor){
 const stat=await fs.stat(file),ext=path.extname(file).toLowerCase(),id=randomUUID();
 /* 0.15: the same unchanged file registered again (music library, re-import) reuses its entry */{const same=Object.values(registry).find(a=>a.path===file&&a.size===stat.size&&!a.speedKey&&!(cursor?.length));if(same){/* 0.19: a video read before the rotation flag of newer ffmpeg ("Display Matrix") was understood can have its width and height the wrong way round. Its entry is checked against the file once and put right. */if(same.kind==='video'&&!same.turnV19){try{const p=await probe(file),v=p.streams.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic),o=v?require('./engines/media-preview.cjs').orientation(v):null;if(o&&o.width>0&&o.height>0&&same.width>0&&same.height>0&&same.width!==same.height&&(o.width>o.height)!==(same.width>same.height)){const w=same.width;same.width=same.height;same.height=w;}same.turnV19=1;await saveRegistryV15();}catch{}}const {path:_,previewPath:__,turnV19:___,...item}=same;return {...item,url:url(same.id),type:same.kind+'/local'};}}
 if(!SUPPORTED.test(ext))throw Error(ext?'Video Catter cannot open '+ext+' files. Use a video, audio, image or PDF file.':'This file has no extension, so its type is unknown. Use a video, audio, image or PDF file.');
 let kind=/\.(png|jpe?g|webp|gif|tiff?|avif|heic)$/.test(ext)?'image':ext==='.pdf'?'pdf':/\.(mp3|wav|m4a|aac|ogg|flac|aif|aiff|opus|wma)$/.test(ext)?'audio':'video';let meta={duration:5,width:0,height:0,hasAudio:false},previewPath;if(!stat.size)throw Error('The selected file is empty. Choose a complete media file.');
 let needsCopyV15=false;if(kind==='video'||kind==='audio'){const p=await probe(file).catch(e=>{logDiagnostic('import',path.basename(file)+': '+e.message);throw Error(/timed out/i.test(e.message)?e.message:'This file could not be read. It may be damaged, incomplete, or in a format Video Catter does not support.');}),v=p.streams.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic);if(!v)kind='audio';const duration=Number(p.format.duration),rate=(v?.avg_frame_rate||'30/1').split('/').map(Number);if(!Number.isFinite(duration)||duration<=0)throw Error('This file has no readable media duration. Choose a complete video or audio file.');meta={duration,...require('./engines/media-preview.cjs').orientation(v),fps:rate[0]/rate[1]||30,hasAudio:p.streams.some(x=>x.codec_type==='audio')};if(v&&(!['h264','vp8','vp9','av1'].includes(v.codec_name)||v.codec_name==='h264'&&!['yuv420p','yuvj420p','nv12'].includes(v.pix_fmt)||v.color_transfer)){const label='Preparing '+path.basename(file)+' for editing';progress(0,label);previewPath=path.join(root,'preview-'+id+'.mp4');await makeCopyV15(file,previewPath,meta,{label,blocking:true});}
  else if(v){const span=Math.min(12,duration),keys=span>3?await probeV15.keyframeRate(ffmpeg,file):null;needsCopyV15=keys!=null&&keys/span<.5;}}
 if(kind==='image'){const sharp=require('sharp');/* 0.15 (Win-fix 3): no libvips operation cache — it kept files it had read (tool results, read back for their thumbnails) open, so Windows refused to move or delete them until the app quit */sharp.cache(false);if(['.tif','.tiff','.heic'].includes(ext)){previewPath=path.join(root,'preview-'+id+'.png');try{await sharp(file).rotate().png().toFile(previewPath);}catch(e){if(process.platform!=='darwin'){/* 0.15.5: Windows has no sips. Try FFmpeg (HEIC needs FFmpeg 7.1 or newer), then Windows' own image decoder (needs the free HEIF Image Extensions for HEIC) */let ok=false;try{await run(ffmpeg,['-y','-v','error','-i',file,'-frames:v','1',previewPath]);ok=true;}catch{}if(!ok&&process.platform==='win32'){try{await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',WIC_PNG_V155],null,'',null,null,{env:{...process.env,VC_IN:file,VC_OUT:previewPath}});ok=true;}catch{}}if(!ok)throw Error(ext==='.heic'?'This HEIC picture can’t be opened on this computer. Install “HEIF Image Extensions” from the Microsoft Store, or convert it to JPG first.':'This image format can’t be opened on this computer. Convert it to PNG or JPG first.');}else await run('/usr/bin/sips',['-s','format','png',file,'--out',previewPath]);}}const m=await sharp(previewPath||file).metadata();meta.width=m.autoOrient?.width||m.width;meta.height=m.autoOrient?.height||m.height;}
 registry[id]={id,path:file,previewPath,name:path.basename(file),kind,size:stat.size,...meta,cursor:cursor||[]};await saveRegistryV15();if(needsCopyV15)scheduleCopyV15(id);const {path:_,previewPath:__,...item}=registry[id];return {...item,url:url(id),type:kind+'/local'};
}
// 0.15: export tuning (debug dumps, engine switches) is for the developer benchmark only.
function devTuningV15(cfg){if(!cfg||typeof cfg!=='object')return cfg;if(process.env.VV_BENCH&&require('../package.json').name==='video-visor-dev')return cfg;/* Dev build only: VV_EXPORT_TUNING (JSON) sets the export tuning of every render, to compare engine settings on a real project */if(process.env.VV_EXPORT_TUNING&&require('../package.json').name==='video-visor-dev'){try{return{...cfg,tuning:JSON.parse(process.env.VV_EXPORT_TUNING)};}catch{}}const {tuning,...rest}=cfg;return rest;}
// 0.15 (Phase 32): on Windows the taskbar and notifications group the app by this id.
if(process.platform==='win32')app.setAppUserModelId('com.videovisor.desktop');
const unpackedSrcV19=()=>__dirname.replace(/app\.asar([\\/]|$)/,'app.asar.unpacked$1');
function asset(id){if(!registry[id])throw Error('Media missing. Import the original again.');return registry[id];}
async function importMany(paths){const result=[],errors=[];for(let i=0;i<paths.length;i++){const file=paths[i];progress(i/paths.length*100,'Importing '+(i+1)+' / '+paths.length+' · '+path.basename(file));try{result.push(await register(file));}catch(e){errors.push(path.basename(file)+': '+e.message);}}progress(100,'');/* the status line no longer keeps saying Importing 1 / 1 */if(errors.length)await dialog.showMessageBox(win,{type:'warning',message:'Some files could not be imported',detail:errors.join('\n')+'\n\n'+(result.length?'The other files were imported.':'Nothing was imported.')});return result;}
/* 0.15 (Win-fix 13): file-type filters; `kinds` (video / audio / image / pdf) puts the right ones first */
const PICK_EXT={video:['mp4','mov','m4v','webm','mkv','avi','mpg','mpeg','wmv','flv','3gp','mts','m2ts','ts','ogv'],audio:['mp3','wav','m4a','aac','ogg','flac','aif','aiff','opus','wma'],image:['png','jpg','jpeg','webp','gif','tif','tiff','avif','heic'],pdf:['pdf']},PICK_NAME={video:'Videos',audio:'Sound',image:'Images',pdf:'PDF documents'};
function pickFilters(kinds){const ks=(Array.isArray(kinds)?kinds:[]).filter(k=>PICK_EXT[k]);const all=Object.values(PICK_EXT).flat(),first=ks.length?[{name:ks.map(k=>PICK_NAME[k]).join(' and '),extensions:[...new Set(ks.flatMap(k=>PICK_EXT[k]))]}]:[];return [...first,{name:'All supported files',extensions:all},{name:'All files',extensions:['*']}];}
async function pick(kinds){const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:pickFilters(kinds)});return r.canceled?[]:importMany(r.filePaths);}

/* Round 5: two speech models. "Best" (ggml-medium-q5_0, about 540 MB) hears names and mixed Hindi and English far better;
   "Fast" (ggml-small-q5_1) is about three times quicker. Best is the default on a Mac, Fast on Windows (its speech engine is
   slower there). A build without the larger file uses Fast. The language is always found with the small model. */
let speechChoiceR5=null;
async function speechModelsR5(quality){const dir=app.isPackaged?path.join(process.resourcesPath,'speech'):path.join(__dirname,'../speech'),small=path.join(dir,'ggml-small-q5_1.bin'),large=path.join(dir,'ggml-medium-q5_0.bin'),hasBest=await fs.access(large).then(()=>true,()=>false),want=['best','fast'].includes(quality)?quality:['best','fast'].includes(speechChoiceR5)?speechChoiceR5:process.platform==='darwin'?'best':'fast',best=want==='best'&&hasBest;return {small,model:best?large:small,hasBest,quality:best?'best':'fast'};}
function event(name,fn){fn=diagR5.wrap(name,fn);ipcMain.handle(name,async(e,...args)=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid caller');eventNameV17=name;return fn(...args);});}
/* 0.17 (I1): which task holds the one-task lock, so a long "busy" can be read in diagnostics.log and named to the assistant */
let eventNameV17='';const TASK_WORDS_V17={export:'an export',transcribe:'a transcription',track:'a tracking pass',silences:'finding pauses',clipProcess:'processing a clip',speedClip:'a speed change',prepareAudioPreview:'an audio preview',projectFileOpen:'opening a project file',projectFileSave:'saving a project file',storageMove:'moving the storage folder',tool:'a tool',toolPreview:'a tool preview'};
function progress(percent,label){if(!win.isDestroyed())win.webContents.send('progress',{percent,label});}
async function validateOutput(file){const real=await fs.realpath(file).catch(()=>path.resolve(file));for(const a of Object.values(registry))if(await fs.realpath(a.path).catch(()=>path.resolve(a.path))===real)throw Error('That file is open in Video Catter, so it cannot be replaced. Save with a different name.');}
let exportFolder=null; // 0.10: optional default folder from Settings
/* 0.15.3 (Phase 6): an export from the Export window can go straight into the export folder under the name typed there.
   Only the name comes from the window; it is cleaned to a plain file name here, and an existing file is never replaced
   (" 2", " 3"... is added instead). exportingV16 lets quitting ask first while an export runs. */
let exportingV16=false,quitDuringExportV16=false;
function exportNameV16(name){let n=String(typeof name==='string'?name:'').replace(/[\/\\:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().replace(/^[.\s]+|[.\s]+$/g,'').slice(0,80);if(/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n))n='_'+n;return n||'Video Catter export';}
function folderDestinationV16(name){return async ext=>{if(!/^[a-z0-9]{2,5}$/.test(String(ext)))throw Error('Unsupported export format');const dir=exportFolder||(process.env.VIDEO_VISOR_TEST_HOME&&!app.isPackaged?path.join(app.getPath('userData'),'exports'):path.join(app.getPath('videos'),'Video Catter'));await fs.mkdir(dir,{recursive:true});const base=exportNameV16(name);let file=path.join(dir,base+'.'+ext);for(let n=2;await fs.access(file).then(()=>true,()=>false);n++){if(n>999)throw Error('Choose another name for the export.');file=path.join(dir,base+' '+n+'.'+ext);}await validateOutput(file);return file;};}
async function confirmReplaceV15(file){const r=await dialog.showMessageBox(win,{type:'question',buttons:['Replace','Keep existing'],defaultId:0,cancelId:1,message:'Replace the caption file?',detail:path.basename(file)+' already exists beside your video.'});return r.response===0;}
async function saveDialog(name){/* 0.15.1: the save box filters by the file's type, and a name typed without its extension gets it back (on Windows the box does not add it otherwise, so an export came out as a plain "File") */const ext=path.extname(String(name)).slice(1).toLowerCase();const r=await dialog.showSaveDialog(win,{defaultPath:exportFolder?path.join(exportFolder,name):name,...(ext?{filters:[{name:ext.toUpperCase()+' file',extensions:[ext]}]}:{})});if(r.canceled||!r.filePath)return null;let file=r.filePath;if(ext&&path.extname(file).toLowerCase()!=='.'+ext){file+='.'+ext;const there=await fs.access(file).then(()=>true,()=>false);if(there&&(await dialog.showMessageBox(win,{type:'question',buttons:['Replace','Cancel'],defaultId:1,cancelId:1,message:'Replace '+path.basename(file)+'?',detail:'A file with this name is already there.'})).response!==0)return null;}await validateOutput(file);return file;}
async function job(fn){if(currentJob){const w=TASK_WORDS_V17[currentJob.name]||'another task',secs=Math.round((Date.now()-currentJob.started)/1000);logDiagnostic('task-busy',{running:currentJob.name,seconds:secs,asked:eventNameV17});throw Error('A task is already running ('+w+', '+secs+' s so far). Cancel or wait for it.');}const me={cancelled:false,name:eventNameV17||'internal',started:Date.now()};currentJob=me;try{return await fn();}finally{if(currentJob===me)currentJob=null;const ms=Date.now()-me.started;if(ms>10000)logDiagnostic('task',{name:me.name,ms,cancelled:me.cancelled});}}
function logDiagnostic(kind,detail){return diagR5.write(kind,detail);}
// Round 4 (section 9.2 / 11): while an export runs the Mac stays awake (the screen may still sleep), and a failed
// or cancelled export is written to diagnostics.log with what was being made, so it can be reported.
async function exportGuardR4(kind,state,cfg,fn){
 let id=null;try{id=powerSaveBlocker.start('prevent-app-suspension');}catch{}const started=Date.now();
 try{return await fn();}
 catch(e){const msg=String(e?.message||e),frame=+(msg.match(/frame (\d+)/)?.[1]||NaN);logDiagnostic(/cancel/i.test(msg)?'export-cancelled':'export-failed',{job:kind,message:msg.replace(os.homedir(),'~').slice(0,600),frame:Number.isFinite(frame)?frame:undefined,format:cfg?.format,resolution:cfg?.resolution,fps:cfg?.fps,clips:state?.clips?.length,seconds:state?.clips?Math.round(state.clips.reduce((n,c)=>n+(c.end-c.start),0)):undefined,elapsedMs:Date.now()-started,stack:String(e?.stack||'').split('\n').slice(0,4).join(' | ').replace(os.homedir(),'~')});throw e;}
 finally{if(id!=null)try{powerSaveBlocker.stop(id);}catch{}}
}
async function offerReload(message){
 if(recoveryPrompt||closing||!win||win.isDestroyed())return;
 recoveryPrompt=true;
 try{const result=await dialog.showMessageBox(win,{type:'warning',message,detail:'Reload the last saved project to continue. Any unsaved change may be lost.',buttons:['Wait','Reload saved project'],defaultId:0,cancelId:0});if(result.response===1&&!win.isDestroyed()){await projectStore.flush().catch(()=>{});win.webContents.forcefullyCrashRenderer();win.reload();}}finally{recoveryPrompt=false;}
}
// 0.15: the app's own menu. Electron's default one offered Reload and Developer Tools, which lose unsaved
// work; Dev builds keep them under View.
function zoomV16(dir){const w=BrowserWindow.getFocusedWindow()||win;if(!w||w.isDestroyed())return;w.webContents.executeJavaScript('window.previewZoomV16?window.previewZoomV16('+JSON.stringify(dir)+'):false').catch(()=>false).then(done=>{if(done)return;const wc=w.webContents;wc.setZoomLevel(dir==='fit'?0:Math.max(-3,Math.min(3,wc.getZoomLevel()+(dir==='in'?.5:-.5))));});}
function menuV15(){
 const go=js=>()=>win?.webContents.executeJavaScript(js).catch(()=>{});
 const nav=r=>go("document.querySelector('.v-nav [data-route="+r+"]')?.click()");
 const dev=require('../package.json').name==='video-visor-dev';
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'Video Catter',submenu:[{role:'about',label:'About Video Catter'},{type:'separator'},{label:'Settings…',accelerator:'CmdOrCtrl+,',click:nav('settings')},...(process.platform==='darwin'?[{type:'separator'},{role:'services'},{type:'separator'},{role:'hide',label:'Hide Video Catter'},{role:'hideOthers'},{role:'unhide'}]:[]),{type:'separator'},{role:'quit',label:process.platform==='darwin'?'Quit Video Catter':'Exit'}]},
  {label:'File',submenu:[{label:'New Video',accelerator:'CmdOrCtrl+N',click:go("document.querySelector('.v-nav [data-route=home]')?.click();setTimeout(()=>document.querySelector('[data-flow=start-edit]')?.click(),150)")},{label:'Record Screen…',click:nav('record')},{label:'Projects',click:nav('projects')},{type:'separator'},{role:'close'}]},
  /* 0.15 (Phase 24): Edit also copies a clip's or layer's settings and pastes them onto other clips or layers */
  {label:'Edit',submenu:[/* 0.15 (Win-fix 10): on Windows the menu's Undo/Redo undo the project (text fields keep their own); the page handles the keys */...(process.platform==='win32'?[{label:'Undo',accelerator:'Ctrl+Z',registerAccelerator:false,click:go("(()=>{const a=document.activeElement,ed=document.getElementById('v-editor-screen');if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA)$/.test(a.tagName))||!ed||ed.hidden){document.execCommand('undo');return;}globalThis.visorEditor?.undo?.();})()")},{label:'Redo',accelerator:'Ctrl+Y',registerAccelerator:false,click:go("(()=>{const a=document.activeElement,ed=document.getElementById('v-editor-screen');if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA)$/.test(a.tagName))||!ed||ed.hidden){document.execCommand('redo');return;}globalThis.visorEditor?.redo?.();})()")}]:[{role:'undo'},{role:'redo'}]),{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'pasteAndMatchStyle'},{role:'delete'},{role:'selectAll'},{type:'separator'},{label:'Copy Settings',accelerator:'Alt+CmdOrCtrl+C',click:go('globalThis.visorEditor?.copySettings?.()')},{label:'Paste Settings…',accelerator:'Alt+CmdOrCtrl+V',click:go('globalThis.visorEditor?.pasteSettings?.()')}]},
  {label:'View',submenu:[/* 0.15 (Phase 16): in the editor these zoom the preview; elsewhere the window, as before */{label:'Actual Size',accelerator:'CmdOrCtrl+0',click:()=>zoomV16('fit')},{label:'Zoom In',accelerator:'CmdOrCtrl+Plus',click:()=>zoomV16('in')},{label:'Zoom In',accelerator:'CmdOrCtrl+=',visible:false,acceleratorWorksWhenHidden:true,click:()=>zoomV16('in')},{label:'Zoom Out',accelerator:'CmdOrCtrl+-',click:()=>zoomV16('out')},{type:'separator'},{role:'togglefullscreen'},...(dev?[{type:'separator'},{role:'reload'},{role:'toggleDevTools'}]:[])]},
  {role:'windowMenu'},
  {role:'help',submenu:[{label:'Keyboard Shortcuts',click:go("globalThis.visorEditor?.shortcuts?.()")},{type:'separator'},{label:'Report a Problem…',click:go("globalThis.reportProblemR5?.({from:'menu'})")}]}
 ]));
}
// 0.15 (RC-01): lets screen recordings include the Mac's own sound ('loopback' audio) on macOS 13 and later.
app.commandLine.appendSwitch('enable-features','MacLoopbackAudioForScreenShare,MacSckSystemAudioLoopbackOverride');
async function checkUpdateV15(){const pkg=require('../package.json'),feed=String(pkg.updateFeed||'');if(!/^https:\/\//.test(feed)||pkg.name==='video-visor-dev')return;const r=await net.fetch(feed,{cache:'no-store'});if(!r.ok)return;const info=await r.json(),newer=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);}return false;};if(info?.version&&/^https:\/\//.test(info.url||'')&&newer(info.version,pkg.version))win?.webContents.send('update-available',{version:String(info.version).slice(0,20),url:info.url,notes:String(info.notes||'').slice(0,300)});}
/* Round 4, Phase F: problem reports. The window picture is taken before the dialog opens; the .zip is only written where
   the person saves it. Reports are saved, then emailed by the person (decision 5, B); an https "reportEndpoint" in package.json would add Send. */
let reportShotR5=null;
const reportCfgR5=()=>{const pkg=require('../package.json');return {endpoint:/^https:\/\//.test(pkg.reportEndpoint||'')?pkg.reportEndpoint:null,email:/^[^@\s]+@[^@\s]+$/.test(pkg.supportEmail||'')?pkg.supportEmail:null};};
async function reportFilesR5(opts){const o=opts&&typeof opts==='object'?opts:{};let project=null;if(o.project&&o.projectJson){try{project=JSON.parse(String(o.projectJson).slice(0,8e6));}catch{}}return diagR5.build({message:o.message,contact:o.contact,from:o.from,id:o.id,logs:o.logs!==false,project:!!o.project,screenshot:!!o.screenshot,crashes:!!o.crashes,hideNames:!!o.hideNames},{project,screenshot:reportShotR5,crashDir:app.getPath('crashDumps')});}
event('reportInfo',async()=>{const c=reportCfgR5(),dumps=await diagR5.crashDumps(app.getPath('crashDumps'));reportShotR5=win&&!win.isDestroyed()?(await win.webContents.capturePage()).toPNG():null;return {id:diagR5.reportId(),canSend:!!c.endpoint,email:c.email,crashes:dumps.length,screenshot:!!reportShotR5,system:diagR5.system()};});
event('reportPreview',async opts=>{const r=await reportFilesR5(opts);return {id:r.id,files:r.files.map(f=>({name:f.name,size:Buffer.byteLength(f.data)})),report:String(r.files.find(f=>f.name==='report.json')?.data||'')};});
event('reportSave',async opts=>{const r=await reportFilesR5(opts),name='Video Catter report '+r.id+'.zip',res=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('desktop'),name),filters:[{name:'Zip archive',extensions:['zip']}]});if(res.canceled)return null;await fs.writeFile(res.filePath,diagR5.zip(r.files));logDiagnostic('report-saved',{id:r.id,files:r.files.length});lastReportR5={id:r.id,file:path.basename(res.filePath),message:String(opts?.message||'')};shell.showItemInFolder(res.filePath);return {id:r.id,path:res.filePath.replace(os.homedir(),'~')};});
// Decision 5 (B): reports are saved, then sent by email. A mail link can't attach files, so the message says which file to drag in
// (Finder is already showing it). The address comes from "supportEmail" in package.json; without one the To field is left empty.
let lastReportR5=null;
event('reportEmail',async()=>{if(!lastReportR5)throw Error('Save the report first.');const c=reportCfgR5(),r=lastReportR5,body='Report number: '+r.id+'\n\n'+(r.message.trim()?r.message.trim().slice(0,1500)+'\n\n':'')+'The report file "'+r.file+'" is attached. (Drag it from the Finder window into this email.)\n';
  await shell.openExternal('mailto:'+(c.email?encodeURIComponent(c.email).replace('%40','@'):'')+'?subject='+encodeURIComponent('Video Catter problem report '+r.id)+'&body='+encodeURIComponent(body));logDiagnostic('report-email',{id:r.id,to:!!c.email});return true;});
// Round 4, Phase G: the in-window tools save text, PNG or SVG here (you choose where), and checksums run here so
// MD5 is available and large files are read in pieces instead of all at once.
event('saveFileR5',async(name,data,encoding)=>{const ext=path.extname(String(name)).slice(1).toLowerCase();if(!['txt','png','svg','csv','md','json'].includes(ext))throw Error('This kind of file can’t be saved here.');const res=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),path.basename(String(name))),filters:[{name:ext.toUpperCase(),extensions:[ext]}]});if(res.canceled||!res.filePath)return null;await fs.writeFile(res.filePath,encoding==='base64'?Buffer.from(String(data),'base64'):String(data));shell.showItemInFolder(res.filePath);return res.filePath;});
event('hashR5',async(input,algos)=>{const nodeCrypto=require('crypto'),list=(Array.isArray(algos)?algos:['sha256']).filter(a=>['md5','sha1','sha256','sha512'].includes(a)),hs=list.map(a=>nodeCrypto.createHash(a));
  if(input?.path){const file=String(input.path),st=await fs.stat(file);await new Promise((resolve,reject)=>{const r=require('fs').createReadStream(file);let done=0;r.on('data',d=>{hs.forEach(h=>h.update(d));done+=d.length;if(st.size>50*1048576)progress(done/st.size*100,'Reading '+path.basename(file));});r.on('end',resolve);r.on('error',reject);});return {name:path.basename(file),size:st.size,hashes:Object.fromEntries(list.map((a,i)=>[a,hs[i].digest('hex')]))};}
  const buf=Buffer.from(String(input?.text??''),'utf8');hs.forEach(h=>h.update(buf));return {size:buf.length,hashes:Object.fromEntries(list.map((a,i)=>[a,hs[i].digest('hex')]))};});
event('reportSend',async opts=>{const c=reportCfgR5();if(!c.endpoint)throw Error('Sending reports is not set up in this version. Use Save as file.');const r=await reportFilesR5(opts),body=diagR5.zip(r.files);if(body.length>25*1024*1024)throw Error('This report is over 25 MB. Leave out the screenshot or crash reports, or use Save as file.');const res=await net.fetch(c.endpoint,{method:'POST',headers:{'content-type':'application/zip','x-report-id':r.id},body});if(!res.ok)throw Error('The report could not be sent ('+res.status+'). Use Save as file instead.');logDiagnostic('report-sent',{id:r.id});return {id:r.id};});
event('openUpdate',async url=>{if(/^https:\/\//.test(String(url)))await shell.openExternal(url);return true;});
app.whenReady().then(async()=>{startupK.ready=Math.round(performance.now());menuV15();/* 0.15 (Win-fix 3): turn off libvips' operation cache for the whole process once the window is up; it kept read files open (Windows: "resource busy" until quit) */setTimeout(()=>{try{require('sharp').cache(false);}catch{}},1500);
 root=path.join(app.getPath('userData'),'workspace-v2');
 /* 0.15.5 (S3): a working folder chosen in Settings > Storage. If it is missing (an unplugged drive) the app asks; it never starts with an empty workspace instead. */
 {const WM=require('./engines/workspace-move.cjs'),chosen=await WM.readPointer(app.getPath('userData'));
  if(chosen){for(;;){if(await fs.access(path.join(chosen,'projects.json')).then(()=>true,()=>fs.access(path.join(chosen,'media.json')).then(()=>true,()=>false))){root=chosen;break;}
   const r=await dialog.showMessageBox({type:'warning',buttons:['Try again','Quit'],defaultId:0,cancelId:1,message:'Your working folder is not available',detail:'Video Catter keeps your projects in:\n'+chosen+'\n\nIf it is on an external drive, connect the drive and choose Try again.'});
   if(r.response!==0){app.exit(0);return;}}}}
 await fs.mkdir(root,{recursive:true});diagR5.init(root,app.getVersion());storage=path.join(root,'projects.json');projectStore=require('./engines/project-store.cjs').createProjectStore(storage);try{registry=JSON.parse(await fs.readFile(path.join(root,'media.json'),'utf8'));}catch{}if(await require('./engines/workspace-move.cjs').rehomeBuiltIn(registry,unpackedSrcV19()).catch(()=>0))await saveRegistryV15().catch(()=>{});
 protocol.handle('visor',async req=>{const u=new URL(req.url);let file;if(u.host==='media'&&u.pathname.startsWith('/styles/')){/* Round 4, Phase J: films, shot pictures and thumbnails of style jobs */const base=path.join(app.getPath('userData'),'styles','jobs'),f=path.resolve(base,decodeURIComponent(u.pathname.slice(8)));file=f.startsWith(base+path.sep)&&/\.(mp4|jpg|png)$/i.test(f)?f:null;if(file)return require('./engines/file-response.cjs').fileResponse(file,req);}else if(u.host==='media')file=registry[u.pathname.slice(1)]?.previewPath||registry[u.pathname.slice(1)]?.path;else if(u.host==='app'){const rel=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);file=path.resolve(__dirname,'.'+rel);if(!file.startsWith(__dirname+path.sep))file=null;}if(!file)return new Response('Not found',{status:404});if(u.host==='media')return require('./engines/file-response.cjs').fileResponse(file,req);const response=await net.fetch(pathToFileURL(file).href,{headers:req.headers});if(u.host==='app'){const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');return new Response(response.body,{status:response.status,headers});}return response;});
 session.defaultSession.setPermissionRequestHandler((wc,permission,cb)=>cb(!!recorderController?.isCaptureClient(wc)&&['media','display-capture'].includes(permission)));/* 0.15 (DS-07): only the recorder window uses the camera, microphone and screen */
 session.defaultSession.setDisplayMediaRequestHandler((request,cb)=>recorderController?recorderController.displayRequest(request,cb):cb(null));
 /* Round 4, Phase K (14.4 A3): the window appears once the page has painted, in the colour of the theme used last time,
    so a dark workspace does not flash light while it opens. */
 const themeFileK=path.join(app.getPath('userData'),'ui-theme.json');try{const t=JSON.parse(await fs.readFile(themeFileK,'utf8')).theme;if(['light','dark'].includes(t))nativeTheme.themeSource=t;}catch{}
 win=new BrowserWindow({width:1360,height:900,minWidth:900,minHeight:650,title:'Video Catter',show:false,/* Round 5 (A2): on a Mac the window buttons sit inside the app's own top row, so there is one bar, not two */...(process.platform==='darwin'?{titleBarStyle:'hiddenInset',trafficLightPosition:{x:14,y:16}}:{}),backgroundColor:nativeTheme.shouldUseDarkColors?'#121418':'#f5f8fc',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});/* Round 5 (A2): in full screen the window buttons are gone, so the page takes back the room it left for them */for(const [ev,on] of [['enter-full-screen',true],['leave-full-screen',false]])win.on(ev,()=>win.webContents.executeJavaScript("document.documentElement.classList.toggle('r5-fullscreen',"+on+")").catch(()=>{}));win.webContents.on('console-message',(details,...args)=>{if(details.level==='error'||args[0]>=2){console.error(details.message||args[1]);logDiagnostic('console',details.message||args[1]);}});startupK.window=Math.round(performance.now());{const showK=()=>{if(!win.isDestroyed()&&!win.isVisible())win.show();};win.once('ready-to-show',()=>{startupK.readyToShow=Math.round(performance.now());showK();});setTimeout(showK,4000);}win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 app.on('child-process-gone',(_e,d)=>logDiagnostic('process-gone',d));process.on('uncaughtException',e=>logDiagnostic('main-error',{error:String(e?.stack||e)}));process.on('unhandledRejection',e=>logDiagnostic('main-rejection',{error:String(e?.stack||e)}));
 win.webContents.on('render-process-gone',(_event,details)=>{logDiagnostic('renderer exited',details);offerReload('The editor stopped unexpectedly.');});
 win.on('unresponsive',()=>{logDiagnostic('unresponsive','Editor stopped responding');offerReload('The editor is not responding.');});
 event('load',()=>projectStore.load());
 event('workspaceRecovery',()=>projectStore.recovery());
 event('workspaceInfo',()=>projectStore.info());
 event('workspaceRestore',mode=>projectStore.restore(mode==='backup'?'backup':'fresh'));
 event('diagnostic',detail=>logDiagnostic('renderer',String(detail).slice(0,2000)));
 event('save',data=>{if(movingV155)throw Error('Your work is being moved. Video Catter restarts in a moment.');return projectStore.save(data);});
 /* Phase H: the library has two folders, music/ and sfx/ (sound effects), each with a catalog.json. */
/* Phase H: freeze frame. One frame of a clip's source, at full size, saved in the workspace as a picture. */
event('freezeFrameH',async(id,seconds)=>{const a=asset(id);if(!a||a.kind!=='video')throw Error('Choose a video clip to freeze.');const t=Math.max(0,Math.min(Number(seconds)||0,(a.duration||0)-.01));const out=path.join(root,'freeze-'+randomUUID()+'.png');await run(ffmpeg,['-y','-v','error','-ss',t.toFixed(3),'-i',a.path,'-frames:v','1','-update','1',out]);const r=await register(out);return {...r,name:(a.name||'Clip').replace(/\.[^.]+$/,'')+' still'};});
/* 0.15.3: a solid colour or a two-colour gradient as a picture for the main track (the + between clips). The window sends
   only a small description, checked here; the picture is drawn by ffmpeg and kept in the workspace, one file per look. */
event('backgroundStillV153',async spec=>{
 const kind=spec?.kind,colours=Array.isArray(spec?.colours)?spec.colours:[],w=Math.round(Number(spec?.width)),h=Math.round(Number(spec?.height));
 if(!['solid','gradient'].includes(kind))throw Error('Unknown background.');
 if(colours.length!==(kind==='solid'?1:2)||!colours.every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))throw Error('Colours must be #RRGGBB.');
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||w>7680||h>7680)throw Error('Picture size is out of range.');
 const even=n=>n-n%2,W=even(w),H=even(h),hex=colours.map(c=>'0x'+c.slice(1).toLowerCase());
 const out=path.join(root,'bg-'+kind+'-'+colours.map(c=>c.slice(1).toLowerCase()).join('-')+'-'+W+'x'+H+'.png');
 if(!await fs.stat(out).catch(()=>null)){const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),[p,q2]=[rgb(colours[0]),rgb(colours.at(-1))],mix=k=>p[k]+'+('+(q2[k]-p[k])+')*(X/W+Y/H)/2';
  const src=kind==='solid'?'color=c='+hex[0]+':s='+W+'x'+H:'color=c=black:s='+W+'x'+H+',format=rgb24,geq=r='+mix(0)+':g='+mix(1)+':b='+mix(2);
  const tmp=out+'.part.png';await run(ffmpeg,['-y','-v','error','-f','lavfi','-i',src,'-frames:v','1','-update','1',tmp]);await fs.rename(tmp,out);}
 const r=await register(out);return {...r,name:kind==='solid'?'Colour '+colours[0].toUpperCase():'Background'};
});
/* Phase H (10.2): your own fonts. They are copied into the workspace (fonts/) and work in every project on this Mac. */
const fontDirH=()=>path.join(root,'fonts'),FONT_EXT_H=/\.(ttf|otf|woff2?)$/i;
const fontFamilyH=f=>path.basename(f).replace(FONT_EXT_H,'').replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60)||'My font';
async function fontListH(){const dir=fontDirH();const names=(await fs.readdir(dir).catch(()=>[])).filter(n=>FONT_EXT_H.test(n)).sort();const out=[];for(const n of names){const data=await fs.readFile(path.join(dir,n)).catch(()=>null);if(data&&data.length<=25*1024*1024)out.push({family:fontFamilyH(n),file:n,data:data.toString('base64')});}return out;}
event('fontsH',fontListH);
event('fontImportH',async()=>{const r=await dialog.showOpenDialog(win,{title:'Add fonts',properties:['openFile','multiSelections'],filters:[{name:'Fonts',extensions:['ttf','otf','woff','woff2']}]});if(r.canceled||!r.filePaths.length)return null;await fs.mkdir(fontDirH(),{recursive:true});const added=[];for(const f of r.filePaths){if(!FONT_EXT_H.test(f))continue;const st=await fs.stat(f);if(st.size>25*1024*1024)throw Error('“'+path.basename(f)+'” is larger than 25 MB.');const name=path.basename(f).replace(/[^\w.\- ]+/g,'_');await fs.copyFile(f,path.join(fontDirH(),name));added.push(fontFamilyH(name));}return {added,fonts:await fontListH()};});
/* 0.17 (section 2 and 3): "My sound library": folders the person adds, indexed on this computer (engines/sound-library.cjs).
   Folders come only from the system folder picker; files are played and imported only through the library's own checks. */
let soundLibV17=null;const soundJobV17={};
const soundLib=()=>{if(!soundLibV17)soundLibV17=require('./engines/sound-library.cjs').createLibrary({file:path.join(app.getPath('userData'),'sound-library.json'),ffmpeg,run:(b,a,o,i,e)=>run(b,a,o,i,e,soundJobV17),register});return soundLibV17;};
let soundTickV17=0;const soundProgressV17=p=>{const now=Date.now();if(now-soundTickV17<120&&p.done!==p.total)return;soundTickV17=now;if(win&&!win.isDestroyed())win.webContents.send('sound-progress',{phase:p.phase,done:p.done,total:p.total});};
const soundIdV17=id=>{if(typeof id!=='string'||!/^[a-z0-9]{4,40}$/i.test(id))throw Error('Invalid sound');return id;};
event('soundFolders',async()=>({folders:soundLib().folders(),categories:soundLib().categories?.()||[]}));
event('soundAddFolder',async kind=>{const r=await dialog.showOpenDialog(win,{title:'Choose a folder of sound effects or music',buttonLabel:'Add to my sound library',properties:['openDirectory']});if(r.canceled||!r.filePaths[0])return null;soundJobV17.cancelled=false;
 const k=['auto','sfx','music'].includes(kind)?kind:'auto';await soundLib().addFolder(r.filePaths[0],{kind:k},soundProgressV17);return{folders:soundLib().folders()};});
event('soundRescan',async id=>{soundJobV17.cancelled=false;await soundLib().rescan(soundIdV17(id),soundProgressV17);return{folders:soundLib().folders()};});
event('soundRemoveFolder',async id=>{soundLib().removeFolder(soundIdV17(id));return{folders:soundLib().folders()};});
event('soundCancel',async()=>{soundLib().cancel?.();soundJobV17.cancelled=true;try{soundJobV17.child?.kill();}catch{}return true;});
/* the built-in sounds, described with the same categories, so sound design works before any folder is added */
let builtinSfxV17=null;const builtinSounds=async()=>{if(builtinSfxV17)return builtinSfxV17;const L=require('./engines/sound-library.cjs'),catalog=JSON.parse(await fs.readFile(path.join(__dirname,'sfx','catalog.json'),'utf8'));
 builtinSfxV17=catalog.map((it,i)=>{const d=L.describe(String(it.name||'sound')+'.m4a','Sound effects '+(it.category||''),'sfx');return{id:'builtin'+i,builtin:true,file:it.file,name:it.name,kind:'sfx',category:d.category,tags:[...d.tags,String(it.category||'').toLowerCase()],duration:+it.duration||1,peakAt:+it.peak||0,loudness:-18};});return builtinSfxV17;};
event('soundSearch',async(opts={})=>{if(!opts||typeof opts!=='object')throw Error('Invalid search');const o={query:String(opts.query||'').slice(0,120),limit:Math.max(1,Math.min(500,+opts.limit||50))};
 if(typeof opts.category==='string')o.category=opts.category.slice(0,40);if(['sfx','music'].includes(opts.kind))o.kind=opts.kind;for(const k of ['minDuration','maxDuration'])if(Number.isFinite(+opts[k])&&opts[k]!=null)o[k]=+opts[k];
 if(Array.isArray(opts.excludeIds))o.excludeIds=opts.excludeIds.filter(x=>typeof x==='string').slice(0,500);
 const found=soundLib().search(o);/* 0.22: the assistant's search measures the shape of the first results that have none yet (a short read each) */if(Number.isFinite(+opts.shapes))for(const x of found.filter(x=>x.kind!=='music'&&!x.shape&&(x.duration||0)<=20).slice(0,Math.max(0,Math.min(12,+opts.shapes)))){const sh=await soundLib().shapeOf(x.id).catch(()=>null);if(sh)x.shape=sh;}
 const mine=found.map(({path:_p,...x})=>x);if(opts.builtin===false||o.kind==='music')return mine;
 const words=o.query.toLowerCase().split(/\s+/).filter(Boolean),b=(await builtinSounds()).filter(x=>(!o.category||x.category===o.category)&&(!words.length||words.some(w=>(x.name+' '+x.tags.join(' ')).toLowerCase().includes(w))));
 return [...mine,...b].slice(0,o.limit);});
event('soundUse',async id=>{if(typeof id==='string'&&/^builtin\d{1,4}$/.test(id)){const it=(await builtinSounds())[+id.slice(7)];if(!it)throw Error('Invalid sound');const a=await register(path.join(__dirname,'sfx',it.file).replace(/app\.asar([\\/])/,'app.asar.unpacked$1'));return{...a,name:it.name,peakAt:+it.peakAt||0};}
 const it=soundLib().item(soundIdV17(id));if(!it)throw Error('That sound is no longer in the library.');const a=await soundLib().use(id);return{...a,name:it.name,peakAt:+it.peakAt||0,category:it.category};});
event('soundAvailable',async()=>soundLib().available());
/* 0.22: sounds from the internet, when the person (or their assistant, on their request) searches online. Openverse lists openly licensed
   audio from Freesound, Wikimedia and others; only public-domain results (CC0, public domain mark) are asked for, so no credit is owed.
   A search sends the search words and nothing else. A download comes only from an address Openverse returned in this session, over https,
   at most 25 MB, is saved in the app's own "Online sounds" folder, must decode as audio (FFmpeg reads it; nothing is ever run), and is then
   indexed like any folder in the sound library. Such files cannot be hash-pinned in advance (SECURITY.md rule 9, same as generated media). */
const onlineDirV22=path.join(app.getPath('userData'),'Online sounds'),onlineSeenV22=new Map(),ONLINE_TYPES_V22=['mp3','wav','ogg','flac','m4a','aac'];
event('soundOnlineSearch',async(opts={})=>{if(!opts||typeof opts!=='object')throw Error('Invalid search');const q=String(opts.query||'').replace(/[^\p{L}\p{N} '\-]/gu,' ').trim().slice(0,80);if(q.length<2)throw Error('Give a few words to search for.');
 const u=new URL('https://api.openverse.org/v1/audio/');u.searchParams.set('q',q);u.searchParams.set('license','cc0,pdm');u.searchParams.set('page_size',String(Math.max(1,Math.min(20,+opts.limit||10))));if(opts.kind==='music')u.searchParams.set('category','music');/* Freesound results carry no category, so effects are not filtered by one */u.searchParams.set('mature','false');
 const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),12000);let data;try{const r=await fetch(u,{signal:ac.signal,redirect:'error',headers:{'User-Agent':'VideoCatter','Accept':'application/json'}});if(r.status===429)throw Error('The online sound search is busy. Try again in a minute.');if(!r.ok)throw Error('The online sound search did not answer ('+r.status+').');data=await r.json();}catch(e){throw Error(/busy|did not answer/.test(e.message)?e.message:'The online sound search could not be reached. Check the internet connection.');}finally{clearTimeout(tm);}
 const out=[];for(const x of Array.isArray(data?.results)?data.results:[]){if(!x||typeof x.id!=='string'||!/^[0-9a-f-]{8,40}$/i.test(x.id)||typeof x.url!=='string')continue;let link;try{link=new URL(x.url);}catch{continue;}if(link.protocol!=='https:')continue;const type=String(x.filetype||'').toLowerCase(),secs=(+x.duration||0)/1000,lic=String(x.license||'').toLowerCase();if(!['cc0','pdm'].includes(lic))continue;if(type&&!ONLINE_TYPES_V22.includes(type))continue;if(x.filesize&&+x.filesize>25e6)continue;
  const max=Number.isFinite(+opts.maxDuration)?+opts.maxDuration:opts.kind==='music'?600:30;if(secs>max||(Number.isFinite(+opts.minDuration)&&secs<+opts.minDuration))continue;
  const item={id:x.id,name:String(x.title||'Sound').slice(0,100),by:String(x.creator||'').slice(0,80),license:lic==='cc0'?'CC0 (public domain)':'Public domain',source:String(x.provider||x.source||'').slice(0,40),page:/^https:\/\//.test(String(x.foreign_landing_url||''))?String(x.foreign_landing_url).slice(0,300):'',seconds:Math.round(secs*100)/100,type:type||'mp3',url:link.href};onlineSeenV22.set(item.id,item);out.push(item);}
 if(onlineSeenV22.size>400)for(const k of [...onlineSeenV22.keys()].slice(0,onlineSeenV22.size-400))onlineSeenV22.delete(k);
 return out.map(({url:_u,...x})=>x);});
event('soundOnlineGet',async id=>{const it=typeof id==='string'?onlineSeenV22.get(id):null;if(!it)throw Error('Search online first: that sound is not in the latest online results.');
 await fs.mkdir(onlineDirV22,{recursive:true});const dir=await fs.realpath(onlineDirV22),base=(it.name.replace(/[^A-Za-z0-9 _-]/g,' ').replace(/\s+/g,' ').trim().slice(0,60)||'Sound')+' '+it.id.replace(/[^0-9a-f]/gi,'').slice(0,8)+'.'+(ONLINE_TYPES_V22.includes(it.type)?it.type:'mp3'),out=path.join(dir,base);if(path.dirname(out)!==dir)throw Error('Invalid target');
 const there=await fs.stat(out).then(s=>s.isFile()&&s.size>0,()=>false);
 if(!there){const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),30000),tmp=out+'.part';try{const r=await fetch(it.url,{signal:ac.signal,redirect:'follow',headers:{'User-Agent':'VideoCatter'}});if(!r.ok)throw Error('The sound could not be downloaded ('+r.status+').');if(!/^https:/.test(r.url))throw Error('Only secure downloads are allowed.');let n=0;const h=await fs.open(tmp,'w');try{for await(const chunk of r.body){n+=chunk.length;if(n>25e6)throw Error('That sound is too large (over 25 MB).');await h.write(chunk);}}finally{await h.close();}
   /* it must be sound: FFmpeg decodes the first seconds of its audio (argument list, no shell) */await run(ffmpeg,['-v','error','-nostdin','-i',tmp,'-map','0:a:0','-vn','-sn','-dn','-t','20','-f','null','-']);await fs.rename(tmp,out);}catch(e){await fs.rm(tmp,{force:true}).catch(()=>{});throw Error(/too large|could not be downloaded|secure/.test(e.message)?e.message:'That file could not be read as sound, so it was not kept.');}finally{clearTimeout(tm);}
  const credits=path.join(dir,'credits.json');let list={};try{list=JSON.parse(await fs.readFile(credits,'utf8'));}catch{}list[base]={title:it.name,by:it.by,license:it.license,source:it.source,page:it.page,added:new Date().toISOString().slice(0,10)};await fs.writeFile(credits,JSON.stringify(list,null,1));}
 await soundLib().addFolder(dir,{kind:'auto'});const hit=soundLib().search({query:'',limit:500}).find(x=>x.path===out)||soundLib().search({query:it.name.slice(0,100),limit:500}).find(x=>x.path===out);if(!hit)throw Error('The sound was downloaded but could not be read.');
 return{sound_id:hit.id,name:hit.name,seconds:hit.duration,license:it.license,by:it.by,source:it.source,page:it.page};});
const libraryCachesH={};event('library',async kind=>{const dir=kind==='sfx'?'sfx':'music';if(dir==='music'&&libraryCache)return libraryCache;if(libraryCachesH[dir])return libraryCachesH[dir];const catalog=JSON.parse(await fs.readFile(path.join(__dirname,dir,'catalog.json'),'utf8'));const out=[];for(const item of catalog){const a=await register(path.join(__dirname,dir,item.file).replace(/app\.asar([\\/])/,'app.asar.unpacked$1'));out.push({...a,name:item.name,mood:item.mood,bpm:item.bpm,category:item.category,artist:typeof item.artist==='string'?item.artist:'',duration:a.duration||item.duration,peak:+item.peak||0});}libraryCachesH[dir]=out;if(dir==='music')libraryCache=out;return out;});event('relink',async(id,requiredEnd=0)=>{const previous=asset(id);const r=await dialog.showOpenDialog(win,{title:'Locate the original media file',properties:['openFile']});if(r.canceled)return null;const item=await register(r.filePaths[0]);const next=registry[item.id];if(next.kind!==previous.kind)throw Error('Choose the same type of media as the original.');if(next.kind!=='image'&&next.duration+0.01<Number(requiredEnd))throw Error('This replacement is shorter than the edited clip ranges. Choose the original or a longer file.');delete registry[item.id];registry[id]={...next,id};await saveRegistryV15();return {...item,id,url:url(id)};});/* 0.15 (PR-04): storage. The workspace only ever grew: preview and edit copies, thumbnails, sound previews and temporary
   files stayed forever, and recordings stayed after their project was deleted. `used` is every asset id that any project
   (or the open editor) refers to. Copies and caches can always be made again; app-made media (recordings, speed copies)
   is only removed when no project uses it and the person chose to. */
async function storageScanV15(used,only){
 used=new Set([].concat(used||[]));const onlySet=only?new Set([].concat(only)):null;const out={cache:[],media:[],total:0};
 const size=async p=>{const st=await fs.stat(p).catch(()=>null);if(!st)return 0;if(!st.isDirectory())return st.size;let n=0;for(const f of await fs.readdir(p).catch(()=>[]))n+=await size(path.join(p,f));return n;};
 const owner={};for(const [id,a] of Object.entries(registry)){for(const p of [a.previewPath,a.path])if(p&&path.dirname(p)===root)owner[path.basename(p)]={id,copy:p===a.previewPath&&p!==a.path};}
 for(const name of await fs.readdir(root).catch(()=>[])){
  if(['projects.json','projects-backup.json','media.json','diagnostics.log'].includes(name)||/^projects-(before-recovery|damaged)/.test(name))continue;
  const full=path.join(root,name),bytes=await size(full);out.total+=bytes;const o=owner[name],id=o?.id;
  if(onlySet){if(id&&onlySet.has(id)&&!used.has(id))out[o.copy?'cache':'media'].push({file:full,bytes,id});continue;}
  if(/^(visual2?-|audio-previews|render-|sample-|bench$)|\.tmp$|^(speech\.wav|transcript\.json)$/.test(name)){out.cache.push({file:full,bytes});continue;}
  if(/^(preview|edit)-/.test(name)){if(!id||!used.has(id))out.cache.push({file:full,bytes,id});continue;}
  if(/^(Recording-|speed-)/.test(name)&&!/\.webm$/.test(name)){if(!id||!used.has(id))out.media.push({file:full,bytes,id});}
 }
 return out;
}
event('storageInfo',async used=>{const s=await storageScanV15(used);const sum=l=>l.reduce((n,x)=>n+x.bytes,0);return {total:s.total,cache:sum(s.cache),media:sum(s.media),mediaCount:s.media.length};});
event('storageClean',async(used,opts={})=>{
 if(currentJob||backgroundJob||pendingCopiesV15.size)throw Error('Wait for the current task to finish, then try again.');
 const s=await storageScanV15(used,opts.only),list=[...s.cache,...(opts.media?s.media:[])];let freed=0;
 for(const x of list){await fs.rm(x.file,{recursive:true,force:true}).then(()=>{freed+=x.bytes;},()=>{});const a=x.id&&registry[x.id];if(a){if(a.previewPath===x.file){delete a.previewPath;delete a.editCopy;}if(a.path===x.file)delete registry[x.id];}}
 await saveRegistryV15();return {freed};
});
/* 0.15 (PR-01) */event('mediaStatus',async ids=>{const out={};for(const id of [].concat(ids||[]).slice(0,500)){const a=registry[id];out[id]=!a?'unknown':await fs.access(a.path).then(()=>'ok',()=>'missing');}return out;});event('pick',kinds=>pick(kinds));event('importPaths',async paths=>importMany(paths));
 const visuals=require('./engines/media-preview.cjs').createCache(root,ffmpeg);/* 0.15.3: true levels for the timeline waveform, worked out once per file */const wavePeaksV153=require('./engines/wave-peaks.cjs').createPeaks(root,ffmpeg);event('wavePeaksV153',id=>{const a=asset(String(id));if(!(a.hasAudio||a.kind==='audio'))throw Error('This file has no sound.');return wavePeaksV153(a);});/* 0.15.3: a voiceover spoken by the computer's own voices (engines/tts.cjs). Local: nothing is downloaded or sent. The text, voice and speed are checked there; the voice must be one this computer lists. */const ttsV153=require('./engines/tts.cjs').createTts(root,ffmpeg);event('ttsVoicesV153',()=>ttsV153.voices());event('ttsSampleV153',voice=>ttsV153.sample(typeof voice==='string'?voice.slice(0,200):''));event('ttsSpeakV153',async spec=>{const out=await ttsV153.speak({text:spec?.text,voice:String(spec?.voice??''),rate:spec?.rate});const r=await register(out);return {...r,name:'Voiceover'};});event('mediaVisuals',(id,range)=>{const a=asset(id);if(!range)return visuals(a);const start=Math.max(0,Math.min(a.duration-.01,Number(range.start)||0)),end=Math.max(start+.01,Math.min(a.duration,Number(range.end)||a.duration));return visuals({...a,id:a.id+'-'+start.toFixed(3)+'-'+end.toFixed(3),offset:start,duration:end-start});});
 event('readScript',async()=>{const r=await dialog.showOpenDialog(win,{filters:[{name:'Script',extensions:['txt','md']}],properties:['openFile']});if(r.canceled)return null;if((await fs.stat(r.filePaths[0])).size>200000)throw Error('Choose a script smaller than 200 KB.');return fs.readFile(r.filePaths[0],'utf8');});
 event('readText',async()=>{const r=await dialog.showOpenDialog(win,{filters:[{name:'Caption file',extensions:['srt','vtt']}],properties:['openFile']});return r.canceled?null:fs.readFile(r.filePaths[0],'utf8');});
 event('cancel',()=>{if(currentJob){currentJob.cancelled=true;currentJob.child?.kill('SIGTERM');}if(preparingV15?.child){preparingV15.child.killedByUserV15=true;preparingV15.child.kill('SIGTERM');}return true;});
 event('prepareAudioPreview',async state=>job(async()=>{
  const hash=require('node:crypto').createHash('sha256').update(require('./engines/audio-preview-v8.js').key(state)).digest('hex');
  const dir=path.join(root,'audio-previews');await fs.mkdir(dir,{recursive:true});const output=path.join(dir,hash+'.wav');
  if(!await fs.stat(output).then(s=>s.size>44).catch(()=>false))await require('./engines/export.cjs').exportProject({state,cfg:{format:'Audio only',audio:'WAV'},keepGuides:true,asset,run,ffmpeg,root,saveDialog:async()=>output,progress:(percent,label)=>progress(percent,label==='Export complete'?'Audio preview ready':label),cancelled:()=>currentJob.cancelled,BrowserWindow});
  const existing=Object.values(registry).find(a=>a.path===output);return existing?{id:existing.id,url:url(existing.id),duration:existing.duration}:register(output);
 }));
 // 0.9: the export dialog can reveal or play the finished file. Only files exported in this session are allowed.
 const exported=new Set();
 event('export',async(state,cfg)=>job(async()=>{exportingV16=true;try{cfg=devTuningV15(cfg);await waitForCopiesV15(state);const result=await exportGuardR4('export',state,cfg,()=>require('./engines/export.cjs').exportProject({state,cfg,asset,run,ffmpeg,root,saveDialog,...(cfg?.saveTo==='folder'?{destination:folderDestinationV16(cfg.name)}:{}),validateOutput,confirmReplace:confirmReplaceV15,progress,cancelled:()=>currentJob.cancelled,BrowserWindow,appPath:__dirname,log:logDiagnostic}));logExportV15(result,cfg,state);if(result?.path)exported.add(result.path);return result;}finally{exportingV16=false;}}));
 event('previewMute',muted=>{win.webContents.setAudioMuted(!!muted);return !!muted;}); // 0.10: mute button under the preview
 // 0.13 render queue: these renders are saved straight into the export folder, with no dialog.
 const queueFolder=()=>exportFolder||(process.env.VIDEO_VISOR_TEST_HOME&&!app.isPackaged?path.join(app.getPath('userData'),'exports'):path.join(app.getPath('videos'),'Video Catter'));
 // 0.15: every export records its speed in diagnostics.log (frames, ms per frame by step, real-time factor).
 const logExportV15=(r,cfg,state)=>{const t=r?.timing;if(!t?.frames)return;const f=t.frames,sec=f/(Math.min(60,Math.max(12,+cfg.fps||30)));logDiagnostic('export-timing',{format:cfg.format,resolution:cfg.resolution,clips:state.clips?.length,seconds:Math.round(sec),renderMs:t.renderMs,realtime:t.renderMs?+(sec*1000/t.renderMs).toFixed(2):null,retries:t.retries||0,/* 0.22: where the frames came from */how:{frames:f,direct:t.direct?.frames||0,overlay:t.direct?.overlayFrames||0,camera:t.direct?.cameraFrames||0,reused:(t.direct?.reused||0)+(t.direct?.resumedFrames||0),windows:t.direct?.windows||1,gfxWindows:t.direct?.gfxWindows||1,checkMs:Math.round(t.check||0),remembered:t.remembered||0,moveProbe:t.direct?.moveProbe,pieceMs:t.direct?.pieceMs,skipped:t.skipped||0,quiet:t.quiet||0,stillRedo:t.stillRedo||0,phases:t.phasesV22,totalMs:Math.round(r?.ms||0),settled:t.settled||0},/* 0.15.1: how each stretch was checked, so a report shows why graphics went one way or the other */checks:(t.direct?.checks||[]).slice(0,40),perFrameMs:{seek:+(t.seek/f).toFixed(1),wait:+(t.wait/f).toFixed(1),draw:+(t.draw/f).toFixed(1),capture:+(t.capture/f).toFixed(1),convert:+(t.convert/f).toFixed(1),pipe:+(t.pipe/f).toFixed(1)}});};
 const progressQueue=(percent,label)=>{if(!win.isDestroyed())win.webContents.send('progress',{percent,label,source:'queue'});};
 const runExport=async(state,cfg,destination,opts={})=>{const bg=!!opts.background,report=bg?progressQueue:progress;await waitForCopiesV15(state,report);return exportGuardR4(bg?'queue':'assistant',state,cfg,()=>require('./engines/export.cjs').exportProject({state,cfg,asset,run:bg?runBg:run,ffmpeg,root,saveDialog,validateOutput,destination,progress:report,cancelled:()=>(bg?backgroundJob:currentJob).cancelled,BrowserWindow,appPath:__dirname,log:logDiagnostic}));};
 event('exportQueued',async(state,cfg,name)=>backgroundJobRun(async()=>{cfg=devTuningV15(cfg);
  if(!['MP4','MOV','Frame'].includes(cfg?.format))throw Error('The render queue makes MP4 or MOV files, or a PNG still.');
  const folder=queueFolder();await fs.mkdir(folder,{recursive:true});
  const base=String(name||'').replace(/[\/\\:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Video Catter export';
  // Never replaces a file: "Name.mp4", then "Name 2.mp4", and so on.
  const result=await runExport(state,cfg,async ext=>{for(let i=1;;i++){const file=path.join(folder,base+(i>1?' '+i:'')+'.'+ext);if(!(await fs.access(file).then(()=>true,()=>false))){await validateOutput(file);return file;}}},{background:true});
  logExportV15(result,cfg,state);if(result?.path)exported.add(result.path);/* 0.20 (analysis): a finished render reports its loudness and size */if(result?.path&&cfg.format!=='Frame'){try{result.measured=await wishAreasV20.analysis?.measureRender?.(result.path);}catch{}}return result;
 }));
 event('setTheme',async mode=>{nativeTheme.themeSource=['light','dark'].includes(mode)?mode:'system';win?.setBackgroundColor(nativeTheme.shouldUseDarkColors?'#121418':'#f5f8fc');fs.writeFile(path.join(app.getPath('userData'),'ui-theme.json'),JSON.stringify({theme:nativeTheme.themeSource})).catch(()=>{});return true;});
 event('cancelQueued',()=>{if(backgroundJob){backgroundJob.cancelled=true;backgroundJob.child?.kill('SIGTERM');}return true;});
 // 0.13 connector: lets an AI assistant on this Mac use the app. Off until switched on in Settings.
 connectionFile=path.join(app.getPath('userData'),'connector.json');
 const connectorHost=require('./connector/host.cjs'),connectorLog=message=>logDiagnostic('connector',message);
 /* 0.19: the editing memory (rules, lessons, preferences, edit log), kept in the app's own data folder */
 const memoryV19=require('./engines/editing-memory.cjs').createMemory({dir:app.getPath('userData'),log:m=>logDiagnostic('memory',m)});
 /* 0.20: the Director (src/knowledge): the one brief every AI route reads first, with the memory above (taste, rules, project notes) */
 /* 0.20: the person's Brand Kit (engines/brand-kit.cjs), read by the Director's brief and by style films that use the brand */
 const brandKitV20=require('./engines/brand-kit.cjs').createBrandKit({dir:app.getPath('userData'),sharp:require('sharp')});
 event('brandKitV20',async(method,a)=>{if(method==='get')return brandKitV20.get();if(method==='set')return brandKitV20.set(a&&typeof a==='object'?a:{});if(method==='clear')return brandKitV20.clear();if(method==='removeLogo')return brandKitV20.removeLogo();if(method==='pickLogo'){/* Dev build only: VV_QA_PICK answers the file dialog in automated tests */if((!app.isPackaged||require('../package.json').name==='video-visor-dev')&&process.env.VV_QA_PICK){try{const f=JSON.parse(process.env.VV_QA_PICK)[0];if(typeof f==='string')return brandKitV20.setLogo(f);}catch{}}const r=await dialog.showOpenDialog(win,{title:'Choose your logo',properties:['openFile'],filters:[{name:'Pictures',extensions:['png','jpg','jpeg','webp','svg']}]});if(r.canceled||!r.filePaths[0])return brandKitV20.get();return brandKitV20.setLogo(r.filePaths[0]);}throw Error('Unknown request');});
 const directorV20=require('./knowledge/director.cjs').createDirector({memory:memoryV19,brand:brandKitV20});
 /* 0.20 (phase 2): check_film measures a finished film (src/engines/film-checks.cjs): a style film by its job, or an export the app made */
 const seeingBinV20=()=>process.platform!=='darwin'?null:app.isPackaged?path.join(process.resourcesPath,'native-bin','seeing'):path.join(__dirname,'../native-bin/seeing');
 /* where each sound, music and picture of a film comes from: the app's library, a public-domain download, made with the person's account, or their own file */
 const rightsV20=async ids=>{const out=[],seen=new Set(),appDir=__dirname.replace(/app\.asar([\\/])/,'app.asar.unpacked$1');let online={};try{online=JSON.parse(await fs.readFile(path.join(onlineDirV22,'credits.json'),'utf8'));}catch{}
  for(const id of (Array.isArray(ids)?ids:[]).slice(0,400)){if(typeof id!=='string'||seen.has(id)||!registry[id])continue;seen.add(id);const a=registry[id],p=String(a.path||''),kind=a.kind==='audio'?'sound':a.kind==='image'?'picture':'footage';
   const src=p.startsWith(path.join(appDir,'sfx'))||p.startsWith(path.join(appDir,'music'))||p.startsWith(path.join(__dirname,'sfx'))||p.startsWith(path.join(__dirname,'music'))?'app':p.startsWith(onlineDirV22)?(online[path.basename(p)]||online[path.parse(p).name]?'public-domain':'unknown'):p.startsWith(generatedDirV17)?'generated':'own';
   out.push({name:String(a.name||path.basename(p)).slice(0,80),kind,source:src});}
  return out;};
 const checkFilmV20=async(args={})=>{const FC=require('./engines/film-checks.cjs');
  if(args.job_id){const S=stylesHostJ;if(!S)throw Error('Edit styles is not ready yet.');const j=await S.jobs.read(String(args.job_id));if(j.checks&&!args.again)return j.checks;if(!j.lastRender?.file)throw Error('Render the film first.');return FC.checkFilm({ffmpeg,file:j.lastRender.file,seeingBin:seeingBinV20(),hasSpeech:j.answers?.narration!=='none',captions:!!j.answers?.captions});}
  if(args.file){const f=await knownExport(String(args.file));if(!/\.(mp4|mov|m4v|webm)$/i.test(f))throw Error('Only video files are checked.');return FC.checkFilm({ffmpeg,file:f,seeingBin:seeingBinV20(),hasSpeech:args.speech!==false,captions:!!args.captions,rights:Array.isArray(args.assets)?await rightsV20(args.assets):null});}
  throw Error('Give job_id (a style film) or file (an export Video Catter made).');};
 /* 0.20 (phase 4): reading a reference video (src/engines/reference.cjs). Measured once per file and kept in the app's data
    folder: shots, movement, faces and text, pacing, loudness, tempo, the words, and contact sheets. */
 const referencesV20=new Map();let speechForRefV20=null;/* set where the speech engine is made (Edit styles below) */
 const readReferenceV20=async(file,report=()=>{})=>{const R=require('./engines/reference.cjs'),key=await R.keyOf(file),dir=path.join(app.getPath('userData'),'references',key);
  try{return JSON.parse(await fs.readFile(path.join(dir,'analysis.json'),'utf8'));}catch{}
  if(referencesV20.has(key))return referencesV20.get(key);
  const p=R.analyseReference({ffmpeg,file,outDir:dir,sharp:require('sharp'),seeingBin:seeingBinV20(),speechWords:speechForRefV20?wav=>speechForRefV20(wav):null,progress:report}).finally(()=>referencesV20.delete(key));referencesV20.set(key,p);return p;};
 const referenceToolV20=async(args={})=>{let f=null;const reg=args.asset_id?registry[String(args.asset_id)]:null;if(reg){if(reg.kind!=='video')throw Error('A reference has to be a video.');f=reg.path;}else if(args.file)f=await knownExport(String(args.file));if(!f)throw Error('Give asset_id (a video in the project media) or file (an export Video Catter made).');
  const a=await readReferenceV20(f);return {...a,summary:require('./engines/reference.cjs').summary(a),how:'Write a recipe from these facts (knowledge file craft/reference.md, get_director with step reference): 6 to 10 rules that survive a change of topic, the beats with timing, the sound cues, and what you will not copy. Look at the contact sheets (sheets) if you can open files. Never name the channel or people in the reference.'};};
 /* 0.20 (phase 6): avatars for connected assistants; consent: true records that the person confirmed the right to the avatar's likeness */
 const avatarToolV20=async(kind,args,editor)=>{if(kind==='list'){const [avatars,voices]=await Promise.all([avatarV20('avatars'),avatarV20('voices',{language:args.language})]);return {avatars:avatars.slice(0,60),voices:voices.slice(0,80),consent:Object.keys(await avatarConsentV20()),note:'Use an avatar of a real person only with that person\'s consent. Ask the person before the first video with an avatar, then pass consent: true.'};}
  if(args.consent===true)await avatarV20('consent',{avatar_id:args.avatar_id});const item=await avatarV20('make',args);if(args.project_id){await editor('import_media',{project_id:args.project_id,assets:[item],add_to_timeline:false});const ins=args.add_to_timeline===false?null:await editor('insert_clip',{project_id:args.project_id,asset_id:item.id,...(Number.isFinite(+args.position)?{position:+args.position}:{})});return {asset_id:item.id,seconds:item.seconds,...(ins&&typeof ins==='object'?ins:{})};}return {asset_id:item.id,seconds:item.seconds};};
 const memoryToolsV20={...memoryV19,TOOLS:new Set([...memoryV19.TOOLS,'get_director','check_film','analyze_reference','list_avatars','make_avatar_video','get_brand_kit','set_brand_kit']),execute:(name,args,editor,tool)=>name==='get_brand_kit'?brandKitV20.get():name==='set_brand_kit'?brandKitV20.set(args||{}):name==='list_avatars'?avatarToolV20('list',args||{},editor):name==='make_avatar_video'?avatarToolV20('make',args||{},editor):name==='get_director'?directorV20.execute(args||{}):name==='check_film'?checkFilmV20(args||{}):name==='analyze_reference'?referenceToolV20(args||{}):memoryV19.execute(name,args,editor,tool)};
 event('editingMemory',async(method,arg)=>{const a=arg&&typeof arg==='object'?arg:{};if(method==='all')return memoryV19.all();if(method==='update')return memoryV19.update(a);if(method==='lesson')return memoryV19.addLesson({...a,standing:true});if(method==='feedback')return memoryV19.noteFeedback(a);if(method==='reveal'){shell.showItemInFolder(memoryV19.writeCopy());return true;}throw Error('Unknown request');});
 /* 0.20: wishlist areas: each has its own main-process file (connector/host-<area>.cjs) with tool handlers and page requests */
 const wishAreasV20={};let wishHandlersV20={};const wishDeps={app,root,ffmpeg,job,run:(...a)=>run(...a),exportProject:(...a)=>runExport(...a),register:(...a)=>register(...a),log:m=>logDiagnostic('wish',m),win:()=>win,nativeBin:n=>app.isPackaged?path.join(process.resourcesPath,'native-bin',n):path.join(__dirname,'../native-bin/'+n),asset:id=>asset(id),editor:(...a)=>commandHost.editor(...a),memory:()=>memoryV19};
 /* 0.22: the footage library writes down speech with the same engine */wishDeps.speechWords=wav=>speechWordsJ(wav);wishDeps.areas=()=>wishAreasV20;/* 0.20 (analysis): describe_sound and search_sounds read the sound library */wishDeps.soundLib=()=>soundLib();wishDeps.soundFile=async id=>{if(typeof id!=='string')return null;if(/^builtin\d{1,4}$/.test(id)){const it=(await builtinSounds())[+id.slice(7)];return it?path.join(__dirname,'sfx',it.file).replace(/app\.asar([\\/])/,'app.asar.unpacked$1'):null;}if(!/^[a-z0-9]{4,40}$/i.test(id)||!soundLib().item(id))return null;return soundLib().resolve(id);};
 for(const a of ['analysis','timing','picture','text','workflow','review','shapes','library','story','check','graphics']){try{wishAreasV20[a]=require('./connector/host-'+a+'.cjs')(wishDeps)||{};}catch(e){logDiagnostic('wish',a+' did not load: '+e.message);wishAreasV20[a]={};}Object.assign(wishHandlersV20,wishAreasV20[a].handlers||{});}
 event('wish',async(area,method,...args)=>{const fn=wishAreasV20[area]?.ipc?.[method];if(typeof fn!=='function')throw Error('Unknown request');return fn(...args);});

 let stylesHostJ=null;const commandHost=connectorHost.createHost({window:()=>win,root,register,job,exportProject:runExport,styles:()=>stylesHostJ,memory:memoryToolsV20,extras:()=>wishHandlersV20,log:connectorLog,importDone:()=>{if(win&&!win.isDestroyed())win.webContents.send('progress',{percent:100,label:'',close:'prepare'});}});
 /* 0.20 (phase 5): the editor's own buttons reach the assistant tools (presenter effects) */wishDeps.execute=async(n,a)=>{const r=await commandHost.execute(n,a,{folders:[]});return r?.data??r;};
 connector=require('./connector/server.cjs').createConnector({file:path.join(app.getPath('userData'),'connector-settings.json'),connectionFile,version:require('../package.json').version,execute:(...args)=>commandHost.execute(...args),log:connectorLog});
 await connector.load().catch(e=>connectorLog(e.message));
 const bridgeFile=path.join(__dirname,'connector','bridge.cjs').replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep);
 const claudeConfigFile=()=>(!app.isPackaged&&process.env.VIDEO_VISOR_CLAUDE_CONFIG)||path.join(app.getPath('appData'),'Claude','claude_desktop_config.json');
 const connectorSetup=async()=>{const entry=connectorHost.claudeEntry({execPath:process.execPath,bridge:bridgeFile,connectionFile});return{entry,config:JSON.stringify({mcpServers:{'video-catter':entry}},null,2),configFile:claudeConfigFile(),claudeFound:await fs.access(path.dirname(claudeConfigFile())).then(()=>true,()=>false)};};
 const connectorState=async()=>({...connector.state(),setup:await connectorSetup(),exportFolder:queueFolder()});
 event('connectorState',connectorState);
 /* 0.17 (section 7): Re-edit from Feedback comments, with the person's own AI key (src/ai/reedit.cjs) */
 /* 0.17: Podcast style edit asks the person's own AI for storyboard frames. Only one tool (save_frames) is offered; the
    window repairs and checks the answer with podcastStyleV17.check before anything is shown. */
 let podAbortV17=null,assistantsV19=null,basicChecksV19=null; /* assistantsV19: the assistant engine, set once the Styles section below has made it */
 event('podcastAi',async(req={})=>{/* 0.20: the Director's brief for cutting talking-head footage comes first */let guideP='';try{guideP=directorV20.brief({step:'cut',kind:'podcast',max:12000})+'\n\n';}catch{}const system=guideP+String(req?.system||'').slice(0,40000),user=String(req?.user||'').slice(0,120000);if(system.length-guideP.length<20||user.length<10)throw Error('Nothing to plan yet.');
  /* 0.19.1: with no key saved, the background assistant (Settings > AI and tools) writes the frames */
  let a;try{a=aiHost.client('plan');}catch(e){if(!assistantsV19||!(await assistantsV19.ready({chat:true})).length)throw e;podAbortV17?.abort();const ctl=new AbortController();podAbortV17=ctl;ctl.signal.addEventListener('abort',()=>assistantsV19.stop('podcast'));
   try{const r=await assistantsV19.ask({key:'podcast',prompt:system+'\n\n'+user+'\n\nAnswer with one JSON object: {"frames": [the storyboard frames], "replies": [one sentence per review note, if there are notes]}.'});const j=require('./ai/assistant-chat.cjs').firstJson(r.text);
    if(!j||!Array.isArray(j.frames))throw Error(r.service+' did not return a storyboard. Try again.');return{frames:JSON.parse(JSON.stringify(j.frames)).slice(0,200),replies:(Array.isArray(j.replies)?j.replies:[]).map(x=>String(x).slice(0,300)).slice(0,60),service:r.service,model:r.model};}
   finally{if(podAbortV17===ctl)podAbortV17=null;}}
  podAbortV17?.abort();const ctl=new AbortController();podAbortV17=ctl;
  const tools=[{name:'save_frames',description:'Saves the storyboard frames of the edit.',inputSchema:{type:'object',properties:{frames:{type:'array',maxItems:200,items:{type:'object'}},replies:{type:'array',maxItems:60,items:{type:'string'}}},required:['frames']}}];
  try{const convo=a.client.start({system:system+'\n\nAnswer only by calling save_frames.',tools,prompt:user,signal:ctl.signal});let results=null;
   for(let turn=0;turn<3;turn++){const r=await convo.next(results);if(r.stop==='refused')throw Error(a.service.company+' declined to plan this edit.');const call=r.calls.find(c=>c.name==='save_frames');
    if(call&&Array.isArray(call.args?.frames))return{frames:JSON.parse(JSON.stringify(call.args.frames)).slice(0,200),replies:(Array.isArray(call.args.replies)?call.args.replies:[]).map(x=>String(x).slice(0,300)).slice(0,60),service:a.service.company,model:a.model};
    results=r.calls.map(c=>({id:c.id,name:c.name,text:'Call save_frames with a frames array.',isError:true}));if(!results.length)throw Error(a.service.company+' answered without a storyboard. Try again.');}
   throw Error(a.service.company+' did not return a storyboard. Try again.');}finally{if(podAbortV17===ctl)podAbortV17=null;}});
 event('podcastAiCancel',async()=>{podAbortV17?.abort();return true;});
 /* 0.19.1: colour and voice checks for a talking-head draft (src/engines/basic-checks.cjs) */
 basicChecksV19=require('./engines/basic-checks.cjs').createBasicChecks({execute:(...a)=>commandHost.execute(...a),editor:commandHost.editor,ffmpeg,assetFile:id=>{if(typeof id!=='string'||!registry[id])throw Error('That file is not in this project any more.');return{path:registry[id].path};},log:m=>logDiagnostic('checks',m)});
 event('basicChecks',async(id,options)=>{if(typeof id!=='string'||!/^[\w-]{3,80}$/.test(id))throw Error('Choose a project.');const o=options&&typeof options==='object'?options:{};return basicChecksV19.run(id,{colour:o.colour!==false,grade:o.grade!==false,voice:o.voice!==false,enhance:o.enhance!==false});});
 /* 0.18: Chat with AI. The whole chat and the plan so far are sent each turn with the person's own key. The AI answers in
    words and fills the plan through two tools; the window checks every field again (src/chat-v17.js) before showing it. */
 /* 0.20 (phase 3): the conversation picks the film's style from the whole library: a search by words for the API route, the full short list for the background assistant */
 let stylesCacheV20=null;const stylesListV20=()=>{if(stylesCacheV20)return stylesCacheV20;let reels=[];try{reels=require('./reels/library.cjs').createReelsLibrary().list();}catch{}return stylesCacheV20=[{id:'podcast-edit',name:'Podcast style edit',kind:'Talking head',group:'',look:'Paper cards, big numbers and push-ins on what the speaker says, from talking-head footage.'},{id:'sim-things',name:'Sim Things',kind:'Talking head',group:'',look:'A vertical paper-collage film made from talking footage, with cut-outs and stickers.'},...reels.map(r=>({id:r.id,name:r.name,kind:r.category,group:r.group,look:String(r.summary||r.short||'').slice(0,140),topics:r.topics||[]}))];};
 const findStylesV20=(query,kind)=>{const words=String(query||'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2),list=stylesListV20().filter(x=>!kind||x.kind===kind);
  const score=x=>{const t=(x.name+' '+x.look+' '+x.group+' '+(x.topics||[]).join(' ')).toLowerCase();return words.reduce((n,w)=>n+(t.includes(w)?(x.name.toLowerCase().includes(w)?3:1):0),0);};
  return list.map(x=>[score(x),x]).filter(([n])=>n>0||!words.length).sort((a,b)=>b[0]-a[0]).slice(0,8).map(([,x])=>({id:x.id,name:x.name,kind:x.kind+(x.group?' / '+x.group:''),look:x.look}));};
 /* the routes without tools (background assistant, Claude Code on this Mac) get the Director's brief and the whole short list of styles */
 const chatExtraV20=()=>{let g='';try{g=directorV20.brief({step:'plan',max:9000,memoryMax:1500});}catch{}return g+'\n\n<style_library>\nStyles you can choose for path style, and for a Talking head film (id | name | kind | what it looks like):\n'+stylesListV20().map(x=>x.id+' | '+x.name+' | '+x.kind+(x.group?' / '+x.group:'')+' | '+x.look).join('\n')+'\n</style_library>';};
 const chatV18=require('./ai/chat.cjs').createChat({styles:findStylesV20,aiAdapter:()=>aiHost.client('chat'),memory:()=>directorV20.brief({step:'edit',max:12000,memoryMax:1500})});
 event('chatAi',async(req={})=>chatV18.reply(req));
 event('chatAiCancel',async()=>chatV18.cancel());
 /* 0.19 Chat without an API key.
    Hand-off (every build): copy a starter message and open an assistant app the person already uses; Video Catter
    is connected to it as an MCP server, so that app's own plan does the work.
    Local Claude Code (Dev build only): the chat is answered by the person's own signed-in Claude Code (src/ai/local-claude.cjs). */
 let localClaudeV21=null;{const devChat=!app.isPackaged||require('../package.json').name==='video-visor-dev';
  const HANDOFF={claude:['Claude','Claude'],antigravity:['Antigravity','Antigravity'],codex:['Codex','Codex']};
  const installed=n=>['/Applications',path.join(require('node:os').homedir(),'Applications')].some(d=>{try{return require('node:fs').statSync(path.join(d,n+'.app')).isDirectory();}catch{return false;}});
  event('handoffApps',async()=>Object.entries(HANDOFF).filter(([,[app]])=>installed(app)).map(([id,[,name]])=>({id,name})));
  event('handoff',async(id,text)=>{if(id==='copy'){require('electron').clipboard.writeText(String(text||'').slice(0,20000));return true;}const h=HANDOFF[id];if(!h||!installed(h[0]))throw Error('That app is not installed.');require('electron').clipboard.writeText(String(text||'').slice(0,20000));
   await new Promise((res,rej)=>require('node:child_process').execFile('/usr/bin/open',['-a',h[0]],{timeout:15000},e=>e?rej(Error(h[1]+' could not be opened.')):res()));return {copied:true};});
  const localClaude=devChat?require('./ai/local-claude.cjs').createLocalClaude({extra:()=>chatExtraV20(),findCli:()=>require('./connector/targets.cjs').findClaudeCli(require('node:os').homedir()),workDir:path.join(app.getPath('userData'),'local-claude'),log:m=>logDiagnostic('chat',m)}):null;
  localClaudeV21=localClaude;
  event('localAi',async(method,req)=>{
   if(method==='available')return !!localClaude;if(!localClaude)throw Error('Not available in this build.');
   if(method==='status')return localClaude.status();
   if(method==='reply')return localClaude.reply(req||{});
   if(method==='cancel')return localClaude.cancel();
   if(method==='signIn'){const st=await localClaude.status();if(!st.cli)throw Error('Claude Code was not found on this Mac.');const q=x=>/^[\w@%+=:,./-]+$/.test(x)?x:"'"+String(x).replace(/'/g,"'\\''")+"'";require('electron').clipboard.writeText(st.signIn.map(q).join(' '));
    await new Promise(res=>require('node:child_process').execFile('/usr/bin/open',['-a','Terminal'],{timeout:15000},()=>res()));return {copied:true};}
   throw Error('Unknown request.');});}
 const reEditV17=require('./ai/reedit.cjs').createReEdit({aiAdapter:()=>aiHost.client('edit'),execute:(...a)=>commandHost.execute(...a),catalog:require('./connector/tools.cjs'),memory:()=>directorV20.brief({step:'review',max:12000}),log:connectorLog});
 const reEditStep=step=>{if(win&&!win.isDestroyed())win.webContents.send('reedit-step',step);};
 event('reEdit',async(req={})=>{
  /* 0.21, Dev build only: the person's own signed-in Claude Code applies the comments through the connector (src/ai/local-claude.cjs) */
  if(req?.engine==='local'){if(!localClaudeV21)throw Error('Not available in this build.');if(reEditV17.busy())throw Error('Re-edit is already running.');if(!connector.state().running)throw Error('Switch on "Connect an AI assistant" in Settings > AI and tools first: Claude Code reaches the project through it.');
   const comments=(Array.isArray(req.comments)?req.comments:[]).slice(0,60);return localClaudeV21.reEdit({projectId:req.projectId,tools:reEditV17.needed(comments),all:require('./connector/tools.cjs').tools.map(t=>t.name),entry:(await connectorSetup()).entry,system:require('./ai/reedit.cjs').SYSTEM,memory:directorV20.brief({step:'review',max:12000})},reEditStep);}
  return reEditV17.run({projectId:req?.projectId,comments:req?.comments,duration:+req?.duration||0},reEditStep);});
 event('reEditCancel',async()=>{const a=reEditV17.cancel(),b=localClaudeV21?.cancelEdit()||false;return a||b;});
 event('connectorUpdate',async(change={})=>{const next={};if(typeof change.enabled==='boolean')next.enabled=change.enabled;if(change.permissions&&typeof change.permissions==='object')next.permissions=change.permissions;if(change.groups&&typeof change.groups==='object'&&!Array.isArray(change.groups))next.groups=change.groups;if(change.newToken===true)next.newToken=true;await connector.update(next);return connectorState();});
 // Folders are only ever granted through the system folder picker.
 event('connectorAddFolder',async()=>{const r=await dialog.showOpenDialog(win,{title:'Choose a folder the assistant may import from',buttonLabel:'Allow this folder',properties:['openDirectory']});if(r.canceled||!r.filePaths[0])return null;await connector.update({folders:[...connector.folders(),r.filePaths[0]]});return connectorState();});
 event('connectorRemoveFolder',async folder=>{await connector.update({folders:connector.folders().filter(f=>f!==folder)});return connectorState();});
 event('connectorInstallClaude',async()=>connectorHost.installClaude(claudeConfigFile(),(await connectorSetup()).entry));
 /* Round 4, Phase I: Claude Desktop, Claude Code, Antigravity and Codex. The Dev build can point at a test home folder so checks never touch your own apps' settings. */
 const devBuild=!app.isPackaged||require('../package.json').name==='video-visor-dev',connectHome=(devBuild&&process.env.VIDEO_VISOR_CONNECT_HOME)||require('node:os').homedir();
 const connectTargets=()=>require('./connector/targets.cjs').createTargets({home:connectHome,appData:connectHome===require('node:os').homedir()?app.getPath('appData'):path.join(connectHome,'Library/Application Support'),claudeConfigFile:(devBuild&&process.env.VIDEO_VISOR_CLAUDE_CONFIG)||undefined});
 event('connectorTargets',async()=>{const t=connectTargets(),entry=(await connectorSetup()).entry;return Promise.all(t.TARGETS.map(async x=>({...x,...await t.status(x.id,entry,connector.state().url),manual:t.manual(x.id,entry),http:require('./connector/targets.cjs').httpManual(x.id,connector.state().url,connector.state().token)})));});
 event('connectorUninstall',async id=>{const t=connectTargets();if(!t.TARGETS.some(x=>x.id===id))throw Error('Unknown app.');const r=await t.uninstall(id);logDiagnostic('connector','removed from '+id);return r;});
 event('connectorInstall',async id=>{const t=connectTargets();if(!t.TARGETS.some(x=>x.id===id))throw Error('Unknown app.');const r=await t.install(id,(await connectorSetup()).entry);logDiagnostic('connector','added to '+id);return {...r,restart:t.TARGETS.find(x=>x.id===id).restart};});
 // 0.14 Draft with AI: the person's own API key, kept in the macOS keychain; the window never receives it.
 for(const service of ['anthropic','openai','gemini'])try{require('./ai/'+service+'.cjs');}catch(e){if(e.code!=='MODULE_NOT_FOUND')logDiagnostic('ai',service+': '+e.message);}
 const aiHost=require('./ai/host.cjs').createAiHost({guide:()=>directorV20.brief({step:'edit',max:12000}),keys:require('./ai/keys.cjs').createKeyStore({file:path.join(app.getPath('userData'),'ai-keys.json'),safeStorage}),settingsFile:path.join(app.getPath('userData'),'ai-settings.json'),editor:commandHost.editor,execute:commandHost.execute,register,dialog,window:()=>win,log:message=>logDiagnostic('ai',message)});
 await aiHost.load().catch(e=>logDiagnostic('ai',e.message));
 /* 0.17 (section 4): tools the person connects with their own keys (src/ai/media-providers.cjs). Keys are kept like the
    AI keys (safeStorage, a file of their own) and never reach the window. Results are saved only inside the app's
    "generated" folder, then registered like any imported file. */
 const mediaKeysV17=require('./ai/keys.cjs').createKeyStore({file:path.join(app.getPath('userData'),'tool-keys.json'),safeStorage,providers:['elevenlabs','higgsfield.keyId','higgsfield.secret','magnific','heygen'],minLength:8,managedFile:path.join(app.getPath('userData'),'no-managed-tool-keys.json')});
 await mediaKeysV17.load?.().catch(()=>{});
 const generatedDirV17=path.join(app.getPath('userData'),'generated');
 const downloadV17=async(url,target,{signal}={})=>{const u=new URL(url);if(u.protocol!=='https:')throw Error('Only secure downloads are allowed.');const dir=await fs.realpath(generatedDirV17),out=path.resolve(target);if(path.dirname(out)!==dir&&!out.startsWith(dir+path.sep))throw Error('Invalid target');
  const r=await fetch(u,{signal,redirect:'follow'});if(!r.ok)throw Error('The result could not be downloaded ('+r.status+').');const max=2e9;let n=0;const tmp=out+'.part',h=await fs.open(tmp,'w');try{for await(const chunk of r.body){n+=chunk.length;if(n>max)throw Error('The result is too large.');await h.write(chunk);}}finally{await h.close();}await fs.rename(tmp,out);return out;};
 const mediaV17=require('./ai/media-providers.cjs').createProviders({keyStore:{get:k=>{try{return mediaKeysV17.get(k);}catch{return null;}},set:(k,v)=>mediaKeysV17.save(k,v,true),remove:k=>mediaKeysV17.clear(k)},fetch,download:downloadV17,log:m=>logDiagnostic('tools',String(m).slice(0,300))});
 const MP=require('./ai/media-providers.cjs');
 event('toolsState',async()=>({providers:MP.PROVIDERS.map(p=>({id:p.id,name:p.name,keyPage:p.keyPage,fields:p.fields,capabilities:p.capabilities,note:p.note})),status:await mediaV17.status(),keychain:mediaKeysV17.status().keychain}));
 event('toolsConnect',async(id,values)=>{if(!MP.PROVIDERS.some(p=>p.id===id))throw Error('Unknown service.');await mediaV17.connect(id,values);try{const r=await mediaV17.get(id).check();return{ok:true,check:{plan:r.plan||null,restricted:!!r.restricted,api:r.api||null,message:r.message||null}};}catch(e){await mediaV17.disconnect(id).catch(()=>{});throw e;}});
 event('toolsDisconnect',async id=>{if(!MP.PROVIDERS.some(p=>p.id===id))throw Error('Unknown service.');await mediaV17.disconnect(id);return true;});
 event('toolsWhich',async cap=>mediaV17.which(String(cap)));
 /* 0.19.1: a voiceover read by ElevenLabs with the person's own key, beside the computer voices */
 /* 0.20 (phase 6): talking avatars with the person's own HeyGen key. A video is made only after the person confirms, once per
    avatar, that they have the right to use its likeness and voice (kept in avatar-consent.json). */
 const avatarConsentFileV20=path.join(app.getPath('userData'),'avatar-consent.json'),avatarConsentV20=async()=>{try{return JSON.parse(await fs.readFile(avatarConsentFileV20,'utf8'))||{};}catch{return {};}};
 const avatarV20=async(method,a={})=>{const hg=mediaV17.get('heygen');if(!(await mediaV17.status())?.heygen?.connected){const e=Error('Connect HeyGen in Settings > AI and tools first.');e.code='no-tool';throw e;}
  if(method==='avatars')return [...(await hg.avatars({ownership:'private'})).map(x=>({...x,own:true})),...(await hg.avatars({ownership:'public'}))];
  if(method==='voices')return [...(await hg.voices({type:'private'})).map(x=>({...x,own:true})),...(await hg.voices({type:'public',language:a.language}))].slice(0,200);
  if(method==='consent'){const id=String(a.avatar_id||'');if(!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw Error('Choose an avatar.');const c=await avatarConsentV20();c[id]={date:new Date().toISOString().slice(0,10)};await fs.writeFile(avatarConsentFileV20,JSON.stringify(c),{mode:0o600});return true;}
  if(method==='make'){const id=String(a.avatar_id||'');if(!(await avatarConsentV20())[id]){const e=Error('Confirm first that you have the right to use this avatar\'s face and voice (Ask AI > Avatar, or set consent: true when the person has said so).');e.code='consent';throw e;}
   await fs.mkdir(generatedDirV17,{recursive:true});const out=path.join(generatedDirV17,'avatar-'+randomUUID()+'.mp4');return job(async()=>{progress(0,'Making the avatar video on HeyGen');try{const r=await hg.video({avatarId:id,voiceId:a.voice_id||undefined,script:String(a.script||''),aspect:['16:9','9:16','4:5','5:4','1:1'].includes(a.aspect)?a.aspect:'9:16',target:out,onProgress:st=>progress(30,'Making the avatar video on HeyGen · '+st)});const item=await register(r.file);if(registry[item.id]){registry[item.id].name='Avatar · '+String(a.script||'').slice(0,40);registry[item.id].generated={by:'HeyGen',kind:'avatar'};await saveRegistryV15();}return {...item,name:'Avatar · '+String(a.script||'').slice(0,40),seconds:r.seconds};}finally{progress(100,'');}});}
  throw Error('Unknown request');};
 event('avatarV20',async(method,a)=>avatarV20(String(method),a&&typeof a==='object'?a:{}));
 const elReadyV19=async()=>{if(!(await mediaV17.status())?.elevenlabs?.connected){const e=Error('Connect ElevenLabs in Settings > AI and tools.');e.code='no-tool';throw e;}return mediaV17.get('elevenlabs');};
 event('elevenVoicesV19',async()=>(await (await elReadyV19()).voices()).map(v=>({id:v.id,name:v.name,category:v.category||''})));
 event('elevenSpeakV19',async spec=>{const text=String(spec?.text??'').trim().slice(0,5000),voiceId=String(spec?.voiceId??'');if(!text)throw Error('Type the script first.');if(!/^[A-Za-z0-9]{1,64}$/.test(voiceId))throw Error('Choose a voice first.');
  const P=await elReadyV19(),dir=path.join(generatedDirV17,'elevenlabs');await fs.mkdir(dir,{recursive:true});const f=path.join(await fs.realpath(dir),'voiceover-'+randomUUID().slice(0,8)+'.mp3');
  await fs.writeFile(f,await P.speech({text,voiceId,language:/[\u0900-\u097F]/.test(text)?'hi':'en'}));const r=await register(f);return {...r,name:'Voiceover'};});
 /* make something with the first connected tool for that kind of work; the file is registered and returned as media */
 let genAbortV17=null;
 event('toolsGenerate',async(req={})=>{const cap=String(req?.kind||''),prompt=String(req?.prompt||'').trim().slice(0,2500);if(!['sound','music','image','video'].includes(cap))throw Error('Unknown kind of work.');if(prompt.length<2)throw Error('Describe what to make.');
  const ids=await mediaV17.which(cap),labels={sound:'a sound generator (ElevenLabs or Magnific)',music:'a music generator (ElevenLabs or Magnific)',image:'a picture tool (Higgsfield or Magnific)',video:'a video tool (Higgsfield)'};
  if(!ids.length){const e=Error('Connect '+labels[cap]+' in Settings > AI and tools to make this.');e.code='no-tool';throw e;}
  const id=ids.includes(req.provider)?req.provider:ids[0],P=mediaV17.get(id),dir=path.join(generatedDirV17,id);await fs.mkdir(dir,{recursive:true});await fs.realpath(dir);
  const base=path.join(dir,(prompt.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/^-|-$/g,'')||cap)+'-'+randomUUID().slice(0,6));
  if(genAbortV17)genAbortV17.abort();const ctl=new AbortController();genAbortV17=ctl;const sec=Math.max(.5,Math.min(30,+req.seconds||2));const aspect=['1:1','16:9','9:16','4:5','3:4','4:3'].includes(req.aspect)?req.aspect:'16:9';
  let files=[];
  try{
   if(id==='elevenlabs'){const buf=cap==='music'?await P.music({prompt,seconds:Math.max(3,Math.min(300,+req.seconds||30)),signal:ctl.signal}):await P.soundEffect({text:prompt,seconds:sec,signal:ctl.signal});const f=base+'.mp3';await fs.writeFile(f,buf);files=[f];}
   else if(id==='magnific'){const ext=cap==='image'?'.jpg':'.mp3';const r=cap==='sound'?await P.soundEffect({text:prompt,seconds:Math.min(22,sec),target:base+ext,signal:ctl.signal}):cap==='music'?await P.music({prompt,seconds:+req.seconds||30,target:base+ext,signal:ctl.signal}):await P.image({prompt,aspect,target:base+ext,signal:ctl.signal});files=r.files||[];}
   else if(id==='higgsfield'){const r=cap==='video'?await P.video({prompt,seconds:+req.seconds||5,aspect,target:base+'.mp4',signal:ctl.signal}):await P.image({prompt,aspect,target:base+'.jpg',signal:ctl.signal});files=r.files||[];}
  }finally{if(genAbortV17===ctl)genAbortV17=null;}
  if(!files.length)throw Error('The tool returned nothing.');const out=[];for(const f of files.slice(0,4))out.push({...(await register(f)),name:prompt.slice(0,60),generated:id});return{provider:id,media:out};});
 event('toolsCancel',async()=>{genAbortV17?.abort();return true;});
 /* 0.19 Generate (src/ai/gen-host.cjs): pictures and video from the person's own Magnific or Higgsfield account. Inputs are
    only media registered in this app (by id); results are saved in the "generated" folder and registered like imports. */
 /* 0.19.1: Sim Things makes a storyboard's pictures with the image tool connected here (genPicturesT), and waits for each */
 let genPicturesT=null;const genWaitT=new Map();
 {const signInT=require('./ai/mcp-signin.cjs').createSignIn({file:path.join(app.getPath('userData'),'tool-signins.json'),safeStorage,fetch,openExternal:u=>{if(!/^https:\/\//.test(u))throw Error('Only https links are opened.');return shell.openExternal(u);},log:m=>logDiagnostic('generate',m),services:{higgsfield:{name:'Higgsfield',mcp:'https://mcp.higgsfield.ai/mcp',scope:'openid email offline_access'}}});
  const genFrame=async(id,seconds)=>{const a=asset(id);if(a.kind==='image'){const out=path.join(root,'gen-in-'+randomUUID()+path.extname(a.path));await fs.copyFile(a.path,out);return out;}if(a.kind!=='video')throw Error('Choose a video or picture.');const t=Math.max(0,Math.min(Number(seconds)||0,(a.duration||0)-.05));const out=path.join(root,'gen-frame-'+randomUUID()+'.png');await run(ffmpeg,['-y','-v','error','-ss',t.toFixed(3),'-i',a.path,'-frames:v','1','-update','1',out]);return out;};
  const genConvert=async(file,kind)=>{const out=path.join(root,'gen-in-'+randomUUID()+(kind==='video'?'.mp4':'.wav'));await run(ffmpeg,kind==='video'?['-y','-v','error','-i',file,'-t','30','-vf','scale=\'min(1280,iw)\':-2','-c:v','libx264','-preset','veryfast','-crf','28','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',out]:['-y','-v','error','-i',file,'-t','60','-vn','-ac','2','-ar','44100',out]);return out;};
  /* Dev build only: VV_GEN_FAKE points at sample files and swaps in a stand-in service (src/ai/gen-fake.cjs) for testing */
  const genFakeV19=(!app.isPackaged||require('../package.json').name==='video-visor-dev')&&process.env.VV_GEN_FAKE?(()=>{try{return require('./ai/gen-fake.cjs').createFake(process.env.VV_GEN_FAKE);}catch{return null;}})():null;
  const genHostV19=require('./ai/gen-host.cjs').createGenHost({fetch:genFakeV19?genFakeV19.fetch:fetch,signIn:signInT,/* the stand-in never reads the keychain or the real saved sign-in */safeStorage:genFakeV19?{isEncryptionAvailable:()=>false,decryptString:()=>{throw Error('test mode');},encryptString:()=>{throw Error('test mode');}}:safeStorage,openExternal:u=>{if(!/^https:\/\//.test(u))throw Error('Only https links are opened.');return shell.openExternal(u);},
   keys:genFakeV19?genFakeV19.keyStore:{get:k=>mediaKeysV17.get(k),has:k=>!!mediaKeysV17.status().keys?.[k]?.saved,keychain:()=>mediaKeysV17.status().keychain,connect:(id,v)=>mediaV17.connect(id,v),disconnect:id=>mediaV17.disconnect(id)},
   register,assetFile:id=>{if(typeof id!=='string'||!registry[id])throw Error('That file is not in this project any more.');const a=registry[id];return {path:a.path,kind:a.kind};},frameFile:genFrame,convert:genConvert,sharp:require('sharp'),
   dir:generatedDirV17,stateFile:path.join(app.getPath('userData'),genFakeV19?'generate-settings-test.json':'generate-settings.json'),jobsFile:path.join(app.getPath('userData'),'generate-jobs.json'),
   notify:data=>{if(win&&!win.isDestroyed())win.webContents.send('gen-event',data);const w=data?.type==='job'&&genWaitT.get(data.job?.id);if(w&&['done','failed','stopped'].includes(data.job.status)){genWaitT.delete(data.job.id);w(data.job);}},log:m=>logDiagnostic('generate',m)});
  await fs.mkdir(generatedDirV17,{recursive:true}).catch(()=>{});await genHostV19.load().catch(e=>logDiagnostic('generate',e.message));
  const GM=genHostV19.methods;genPicturesT=GM;
  event('gen',async(method,...args)=>{if(typeof method!=='string'||!Object.hasOwn(GM,method))throw Error('Unknown Generate action.');if(['signIn','signOut'].includes(method)&&!['magnific','higgsfield'].includes(args[0]))throw Error('Unknown service.');if(['setKey','removeKey'].includes(method)&&!['magnific','higgsfield','elevenlabs'].includes(args[0]))throw Error('Unknown service.');return GM[method](...args);});
 }
 event('aiState',()=>aiHost.state());event('aiChoose',id=>aiHost.choose(id));event('aiSetModel',(id,model)=>aiHost.setModel(id,model));event('aiSetQuality',q=>aiHost.setQuality(String(q||'')));event('aiSetQuick',(id,model)=>aiHost.setQuick(String(id||''),model==null?'':String(model)));
 event('aiSaveKey',(id,key,remember)=>aiHost.saveKey(id,key,remember));event('aiClearKey',id=>aiHost.clearKey(id));event('aiModels',id=>aiHost.models(id));
 event('aiPick',()=>aiHost.pick());event('aiPrepare',request=>aiHost.prepare(request));event('aiDiscard',id=>aiHost.discard(id));event('aiRun',id=>aiHost.run(id));event('aiCancel',()=>aiHost.cancel());
 /* Round 4, Phase J (sections 13 and 15): the Styles studio. 0.20: every style ships inside the app, so nothing is
    downloaded any more; a pack downloaded by an older version stays usable (read from its folder) and can be removed. */
 {const devJ=!app.isPackaged||require('../package.json').name==='video-visor-dev',feedJ='',pinsJ=null;
  /* 0.20: the reference reader uses the same speech engine */setTimeout(()=>{speechForRefV20=wav=>speechWordsJ(wav);},0);
  const speechWordsJ=async wav=>{const exe=process.platform==='win32'?'whisper-cli.exe':'whisper-cli',bin=app.isPackaged?path.join(process.resourcesPath,'speech',exe):path.join(__dirname,'../speech',exe),model=(await speechModelsR5()).model;await fs.access(bin).catch(()=>{throw Error('Local speech engine is not installed in this build.');});
   const base=path.join(root,'style-voice-'+randomUUID()),mono=base+'.wav';try{await run(ffmpeg,['-y','-i',wav,'-ar','16000','-ac','1',mono],null,null,null,{cancelled:false});await runWhisper(bin,['-m',model,'-f',mono,'-ojf','-pp','-t','4','-of',base,'-l','auto','-ml','45','-sow'],null,null,null,{cancelled:false});const data=JSON.parse(await fs.readFile(base+'.json','utf8'));return require('./engines/transcript.cjs').parseTranscript(data,'voice',Infinity).flatMap(l=>l.words.map(w=>({text:w.text,start:Math.round(w.start*1000)/1000,end:Math.round(w.end*1000)/1000})));}finally{for(const f of [mono,base+'.json'])await fs.unlink(f).catch(()=>{});}};
  stylesHostJ=require('./styles/host.cjs').createStylesHost({brandKit:brandKitV20,seeingBin:process.platform!=='darwin'?null:app.isPackaged?path.join(process.resourcesPath,'native-bin','seeing'):path.join(__dirname,'../native-bin/seeing'),director:directorV20,reels:require('./reels/library.cjs').createReelsLibrary(),eleven:{ready:async()=>!!(await mediaV17.status())?.elevenlabs?.connected,voices:()=>mediaV17.get('elevenlabs').voices(),speech:o=>mediaV17.get('elevenlabs').speech(o)},writer:{available:async()=>(await assistantsT.ready()).map(a=>({name:a.name,model:a.modelLabel})),write:(id,name,who,prompt,saved)=>assistantsT.write(id,name,who,prompt,saved),ask:(key,prompt,who)=>assistantsT.ask({key,prompt,who,raw:true}),stop:id=>assistantsT.stop(id)},dir:path.join(app.getPath('userData'),'styles'),/* 0.19: Dev build only, a newer unpublished copy of a style */devDir:devJ?path.join(app.getPath('userData'),'styles','dev-packs'):null,feed:feedJ,pins:pinsJ,liftBin:process.platform==='darwin'&&app.isPackaged?path.join(process.resourcesPath,'native-bin','lift'):null,BrowserWindow,ffmpeg,fontsDir:path.join(__dirname,'fonts'),sharp:require('sharp'),speechWords:speechWordsJ,tts:()=>typeof ttsV153==='undefined'?null:ttsV153,aiAdapter:()=>aiHost.client('plan'),register,editor:commandHost.editor,allowed:commandHost.allowed,notify:data=>{if(win&&!win.isDestroyed())win.webContents.send('styles-event',data);},log:m=>logDiagnostic('styles',m)});
  /* 0.23: Sim Things, the paper-collage talking-head style (src/simthings). It shares the job folder, the AI, the picture tools and the connector's style tools; a film's id starts with "talk-". */
  const binT=n=>process.platform!=='darwin'?null:app.isPackaged?path.join(process.resourcesPath,'native-bin',n):path.join(__dirname,'../native-bin/'+n),unT=f=>f.replace(/app\.asar([\\/])/,'app.asar.unpacked$1');
  /* 0.19.1: background assistants for storyboards and chat, no API key (src/ai/assistants.cjs). OpenCode runs on its own;
     Antigravity must be open and have Video Catter added (Assistant apps). Gemini CLI and Codex plug in here later. */
  const assistantsT=(()=>{const OC=require('./ai/opencode-writer.cjs'),AG=require('./ai/antigravity-writer.cjs'),log=m=>logDiagnostic('assistant',m),entry=async()=>(await connectorSetup()).entry;
   const oc=OC.createOpenCode({workDir:path.join(app.getPath('userData'),'opencode-writer'),entry,log}),ag=AG.createAntigravityWriter({log,answersDir:path.join(app.getPath('userData'),'assistant-answers')}),CLI=require('./ai/cli-agents.cjs'),cx=CLI.createCodex({workDir:path.join(app.getPath('userData'),'codex-writer'),entry,log});
   return require('./ai/assistants.cjs').createAssistants({file:path.join(app.getPath('userData'),'assistant.json'),connectorOn:()=>connector.state().running,log,agents:{
    opencode:{name:'OpenCode',defaultModel:OC.MODEL,missing:'Install OpenCode from opencode.ai, then come back.',available:()=>oc.available(),write:(k,n,o)=>oc.write(k,n,o),ask:o=>oc.run({...o,tools:false,minutes:6}),stop:k=>oc.stop(k),stopAll:()=>oc.stopAll(),sweep:()=>oc.sweep(),models:()=>oc.models()},
    /* Gemini CLI (src/ai/cli-agents.cjs createGemini) is not offered: since Dec 2026 Google refuses its sign-in for personal
       accounts and points them to Antigravity; only an API key or a Google Cloud project still work. */
    codex:{name:'Codex',modelLabel:'Your ChatGPT plan',account:'ChatGPT account',missing:'Install the ChatGPT app or Codex, then come back.',available:()=>cx.available(),signedIn:()=>cx.signedIn(),signInCommand:()=>cx.signInCommand(),write:(k,n,o)=>cx.write(k,n,o),ask:o=>cx.run({...o,tools:false,minutes:6}),stop:k=>cx.stop(k),stopAll:()=>cx.stopAll()},
    antigravity:{name:'Antigravity',modelLabel:'Gemini Pro',missing:'Install Antigravity, then come back.',available:()=>ag.installed(),blocked:async()=>{if(!(await ag.available()))return 'Open Antigravity and keep it open while it works.';const st=await connectTargets().status('antigravity',await entry()).catch(()=>null);return st?.state==='connected'?null:'Add Video Catter to Antigravity under Assistant apps below.';},write:(k,n,o)=>ag.write(k,n,o),ask:o=>ag.ask(o),stop:k=>ag.stop(k),stopAll:()=>ag.stopAll()}}});})();
  assistantsV19=assistantsT;
  event('assistants',async(method,a,b)=>{if(method==='state')return assistantsT.state();if(method==='choose')return assistantsT.choose(String(a));if(method==='setModel')return assistantsT.setModel(String(a),String(b));if(method==='models')return assistantsT.models(String(a));if(method==='reply')return require('./ai/assistant-chat.cjs').reply(assistantsT,a||{},chatExtraV20());if(method==='cancel')return assistantsT.stop('chat');
   /* sign-in happens in the person's own Terminal and browser: the command is copied, never run by the app */
   if(method==='signIn'){const c=await assistantsT.signInCommand(String(a)),q=x=>/^[\w@%+=:,./-]+$/.test(x)?x:"'"+String(x).replace(/'/g,"'\\''")+"'";require('electron').clipboard.writeText(c.map(q).join(' '));await new Promise(res=>require('node:child_process').execFile('/usr/bin/open',['-a','Terminal'],{timeout:15000},()=>res()));return {copied:true};}
   throw Error('Unknown request.');});
  app.on('before-quit',()=>assistantsT.stopAll());
  const talkHostT=require('./simthings/host.cjs').createTalkHost({director:directorV20,basicChecks:(...a)=>basicChecksV19.run(...a),dir:path.join(app.getPath('userData'),'styles'),BrowserWindow,ffmpeg,sharp:require('sharp'),liftBin:binT('lift'),headsBin:binT('heads'),speechWords:speechWordsJ,aiAdapter:()=>aiHost.client('plan'),register,editor:commandHost.editor,allowed:commandHost.allowed,assetFile:id=>{const a=asset(id);if(a.kind!=='video')throw Error('Choose a video.');return{path:a.path,name:a.name};},soundLib:()=>soundLib(),sfxDir:unT(path.join(__dirname,'sfx')),musicDir:unT(path.join(__dirname,'music')),known:id=>!!registry[id]&&require('node:fs').existsSync(registry[id].path),lessonText:async id=>{const l=await stylesHostJ.lessons(id);return l.length?'\n\nLessons from this person\'s earlier corrections. Follow every one:\n'+l.map(x=>'- '+x).join('\n'):'';},notify:data=>{if(win&&!win.isDestroyed())win.webContents.send('styles-event',data);},log:m=>logDiagnostic('sim things',m),
    /* 0.19.1: OpenCode, when connected in Settings, writes the storyboard itself (src/ai/opencode-writer.cjs) */
    /* 0.19.1: the assistant engine (src/ai/assistants.cjs) writes and revises the storyboard itself */
    writer:{available:async()=>(await assistantsT.ready()).map(a=>({name:a.name,model:a.modelLabel})),write:(id,name,who,prompt,saved)=>assistantsT.write(id,name,who,prompt,saved),stop:id=>assistantsT.stop(id),autoApprove:()=>assistantsT.autoApprove()},
    pictureTool:{model:async()=>{if(!genPicturesT)return null;const st=await genPicturesT.state(),ms=st.models.filter(m=>m.kind==='image'&&m.available),m=ms.find(x=>x.id===st.defaults?.image)||ms[0];return m?{id:m.id,name:m.name,aspects:m.aspects||[],refs:!!m.refs?.image}:null;},
     make:async({model,prompt,aspects,ref})=>{const{jobId}=await genPicturesT.start({quiet:true,kind:'image',model:model.id,prompt,aspect:aspects.find(a=>model.aspects.includes(a))||model.aspects[0],count:1,...(ref&&model.refs?{refs:[{type:'image',source:{media:ref}}]}:{})});
      const j=await new Promise(res=>genWaitT.set(jobId,res));if(j.status!=='done'||!j.media?.length)throw Error(j.error||'Stopped.');return{media:j.media[0].id,file:await methodsJ.useGenerated(j.media[0].id)};}}});
  /* 0.19.1: a run left by a crash is stopped, then films whose assistant was cut off start again (once the connector is up) */
  setTimeout(()=>assistantsT.sweep().then(()=>talkHostT.resumeWriters()).catch(e=>logDiagnostic('assistant',e.message)),8000);
  {const base=stylesHostJ.execute;stylesHostJ.execute=async(name,args={},context)=>{if(name==='list_styles'){const r=await base(name,args,context);r.data.installed=[{style_id:'sim-things',name:'Sim Things',summary:'Talking-head footage into a vertical paper-collage film: a clean cut, illustrated scenes and plates on the spoken word, sounds and music.',shapes:['9:16']},...r.data.installed];r.data.jobs=[...(await talkHostT.list()),...r.data.jobs].sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).slice(0,20);return r;}return(talkHostT.isTalk(args.job_id)||talkHostT.isStyle(args.style_id)?talkHostT.execute:base)(name,args,context);};}
  /* Dev build only: VV_QA_PICK (a JSON list of files) answers the file dialogs in automated tests */
  const qaPickJ=()=>{if(!devJ||!process.env.VV_QA_PICK)return null;try{const l=JSON.parse(process.env.VV_QA_PICK);return Array.isArray(l)?l.filter(f=>typeof f==='string'):null;}catch{return null;}};
  const S=stylesHostJ,pickJ=async(title,filters)=>{const qa=qaPickJ();if(qa){const ext=new Set(filters.flatMap(f=>f.extensions));return qa.find(f=>ext.has(path.extname(f).slice(1).toLowerCase()))||null;}const r=await dialog.showOpenDialog(win,{title,properties:['openFile'],filters});return r.canceled?null:r.filePaths[0];};
  const pickedJ=new Set(),keepJ=f=>{if(f){if(pickedJ.size>400)pickedJ.clear();pickedJ.add(f);}return f;};
  /* file paths in the answers must be ones the person chose in a dialog this session */
  const startJ=x=>{const a=x&&typeof x.answers==='object'&&x.answers?{...x.answers}:{};for(const k of ['voice_file','music_file'])if(a[k]&&!pickedJ.has(a[k]))a[k]='';a.pictures=(Array.isArray(a.pictures)?a.pictures:[]).filter(f=>typeof f==='string'&&pickedJ.has(f)).slice(0,12);return {...x,answers:a};};
  let separateK=null;const separateJ=()=>separateK??=require('./simthings/separate.cjs').createSeparate({dir:root,sharp:require('sharp'),bin:binT('separate'),log:m=>logDiagnostic('sim things',m)});app.on('will-quit',()=>{separateK?.close();});
  const methodsJ={redrawScene:(id,note)=>S.redrawScene(String(id),typeof note==='string'?note.slice(0,500):''),fixFromChecks:id=>S.fixFromChecks(String(id)),elevenVoices:()=>S.elevenVoices(),catalog:()=>S.catalog(),style:id=>S.style(id),jobs:()=>S.jobs.list(),job:async id=>({...await S.get(id),...S.writerState(String(id))}),start:x=>S.start(startJ(x||{})),plan:id=>S.plan(id),writers:()=>S.writers(),write:(id,who)=>S.write(String(id),who),stopWriting:id=>S.stopWriting(String(id)),savePlan:(id,plan)=>S.savePlan(id,plan,'person'),approvePlan:(id,yes)=>S.approvePlan(id,yes),setShot:(id,shot,changes)=>S.setShot(id,shot,changes||{}),
   addImage:async(id,cutout)=>{const f=await pickJ('Choose a picture for this film',[{name:'Pictures',extensions:['png','jpg','jpeg','webp','heic','tif','tiff']}]);return f?S.addImage(id,{file:f,name:path.basename(f),cutout:cutout||'auto'}):null;},
   pickVoice:async()=>keepJ(await pickJ('Choose the narration recording',[{name:'Sound and video',extensions:['wav','mp3','m4a','aac','aiff','aif','mp4','mov']}])),
   /* 0.19: music and pictures for a style film. Only files chosen in these dialogs are accepted by start. */
   pickMusic:async()=>keepJ(await pickJ('Choose the music',[{name:'Sound',extensions:['wav','mp3','m4a','aac','aiff','aif','flac','ogg']}])),
   pickPictures:async()=>{const qa=qaPickJ();if(qa)return qa.filter(f=>/\.(png|jpe?g|webp)$/i.test(f)).slice(0,12).map(keepJ);const r=await dialog.showOpenDialog(win,{title:'Choose pictures for this film',properties:['openFile','multiSelections'],filters:[{name:'Pictures',extensions:['png','jpg','jpeg','webp','heic','tif','tiff']}]});return r.canceled?[]:r.filePaths.slice(0,12).map(keepJ);},
   render:id=>S.render(id),publish:(id,summary)=>S.publish(id,summary),renderAndPublish:async id=>{await S.render(id);return S.publish(id,'Made in Video Catter');},addNote:(id,note)=>S.addNote(id,note||{}),removeNote:(id,n)=>S.removeNote(id,n),revise:id=>S.revise(id),approve:(id,v)=>S.approve(id,v),openInEditor:(id,o)=>S.openInEditor(id,{fresh:o?.fresh===true,all:o?.all===true}),build:(id,o)=>S.build(id,{all:o?.all===true}),changes:id=>S.changes(String(id||'')),preview:id=>S.preview(String(id||'')),cancel:id=>S.cancel(id),removeJob:id=>S.remove(String(id)),renameJob:(id,n)=>S.rename(String(id),n),duplicateJob:id=>S.duplicate(String(id)),
   removePack:id=>S.packs.remove(id),
   lessons:id=>S.lessons(String(id||'')),saveLessons:(id,list)=>S.saveLessons(String(id||''),list),setComments:(id,c)=>S.setComments(id,c||{}),regenerate:id=>S.regenerate(id),
   reveal:async id=>{shell.showItemInFolder(path.join(S.jobs.folder(id),'job.json'));return true;},
   /* 0.19: a picture made in Generate may be used as a style picture (only files inside the app's generated folder) */
   /* 0.23: the talking-head style's own methods; music and pictures must be files chosen in a dialog this session or made in Generate */
   talk:async(method,...args)=>{const I=talkHostT.ipc;if(typeof method!=='string')throw Error('Unknown Styles action.');
    if(method==='start'){const x=args[0]&&typeof args[0]==='object'?args[0]:{},n={...(x.answers||{})};if(n.music==='file'&&!pickedJ.has(n.music_file)){n.music='none';n.music_file='';}n.own=(Array.isArray(n.own)?n.own:[]).filter(f=>typeof f==='string'&&pickedJ.has(f)).slice(0,20);return I.start({assets:x.assets,name:x.name,answers:n});}
    if(method==='addImage'){const[id,image,file,cutout]=args,f=file?(pickedJ.has(file)?file:null):await pickJ('Choose a picture',[{name:'Pictures',extensions:['png','jpg','jpeg','webp','heic','tif','tiff']}]);if(!f)return null;await talkHostT.addImage(String(id),{image:typeof image==='string'?image:undefined,own:!image,file:f,cutout:['auto','lift','photo'].includes(cutout)?cutout:'auto'});return I.get(id);}
    if(!Object.hasOwn(I,method))throw Error('Unknown Styles action.');return I[method](...args);},
   /* 0.23: "Separate this" on a film picture (src/simthings/separate.cjs): the pictures it makes are added like imported ones */
   separate:async(step,id,a,b)=>{if(typeof id!=='string'||!registry[id]||registry[id].kind!=='image')throw Error('That picture is gone.');const pic={id,path:registry[id].path},Z=separateJ();if(!Z.available())throw Error('Taking pictures apart works on the Mac.');
    if(step==='look')return Z.look(pic);if(step==='inside')return Z.inside(id,a);const ids=(Array.isArray(a)?a:[]).map(String).slice(0,30);if(step==='mark')return (await register(await Z.mark(id,ids))).id;if(step!=='cut')throw Error('Unknown Styles action.');
    const r=await Z.cut(id,ids,b?await methodsJ.useGenerated(b):null),base=registry[id].name.replace(/\.[^.]+$/,''),add=async(f,name)=>{const it=await register(f);if(registry[it.id])registry[it.id].name=name;return {...it,name};};
    const out={background:await add(r.background,base+' (background)'),width:r.width,height:r.height,parts:[]};for(const[i,p]of r.parts.entries())out.parts.push({box:p.box,asset:await add(p.file,base+' ('+(r.parts.length>1?'cut-out '+(i+1):'cut-out')+')')});await saveRegistryV15();return out;},
   useGenerated:async mediaId=>{if(typeof mediaId!=='string'||!registry[mediaId])throw Error('That picture is gone.');const f=await fs.realpath(registry[mediaId].path),g=await fs.realpath(generatedDirV17);if(!f.startsWith(g+path.sep)||registry[mediaId].kind!=='image')throw Error('Only generated pictures can be added here.');return keepJ(f);}};
  event('styles',(method,...args)=>{if(!Object.hasOwn(methodsJ,method))throw Error('Unknown Styles action.');return methodsJ[method](...args);});
  /* 0.20: Lottie stickers for the editor (lottie/sticker.cjs): a Lottie file the person picks, or one their AI or assistant
     writes from a description, drawn into a WebM with transparency and added as media. One sticker at a time. */
  const stickerAiV20=async prompt=>{let api=null;try{api=aiHost.client('chat');}catch{}
   if(api){const c=api.client.start({system:'You make Lottie animations for the Video Catter app. Answer only by calling save_lottie.',tools:[{name:'save_lottie',description:'Saves the Lottie animation.',inputSchema:{type:'object',properties:{lottie:{type:'string',description:'The whole Lottie JSON object, as text.'}},required:['lottie']}}],prompt});const r=await c.next(null),call=r.calls.find(x=>x.name==='save_lottie');if(!call?.args?.lottie)throw Error(api.service.company+(r.stop==='refused'?' declined to make this sticker.':' answered without a sticker. Try again.'));return call.args.lottie;}
   return (await assistantsT.ask({key:'sticker-'+randomUUID().slice(0,8),prompt})).text;};
  const stickersV20=require('./lottie/sticker.cjs').createStickers({BrowserWindow,ffmpeg,root,register,log:m=>logDiagnostic('sticker',String(m).slice(0,300)),aiWrite:stickerAiV20,markAlpha:async(id,name)=>{if(registry[id]){registry[id].alpha=true;registry[id].name=name;registry[id].sticker=true;await saveRegistryV15();}}});
  let stickerBusyV20=false;const oneStickerV20=async fn=>{if(stickerBusyV20)throw Error('A sticker is being made. Wait for it to finish.');stickerBusyV20=true;try{return await fn();}finally{stickerBusyV20=false;}};
  event('stickerFileV20',async()=>oneStickerV20(async()=>{const r=await dialog.showOpenDialog(win,{title:'Choose a Lottie animation',properties:['openFile'],filters:[{name:'Lottie animation',extensions:['json']}]});if(r.canceled||!r.filePaths[0])return null;const f=r.filePaths[0],st=await fs.stat(f);if(!st.isFile()||st.size>8e6)throw Error('Choose a Lottie file under 8 MB.');return stickersV20.draw(await fs.readFile(f,'utf8'),path.basename(f).replace(/\.json$/i,'').replace(/[-_]+/g,' ').slice(0,60));}));
  /* a Lottie file dropped on the sticker panel arrives as its text */
  event('stickerDrawV20',async(text,name)=>oneStickerV20(()=>{if(typeof text!=='string'||text.length>8e6)throw Error('Choose a Lottie file under 8 MB.');return stickersV20.draw(text,String(name||'Sticker').replace(/\.json$/i,'').replace(/[-_]+/g,' ').slice(0,60));}));
  event('stickerDescribeV20',async text=>oneStickerV20(()=>stickersV20.describe(String(text||'').slice(0,500))));
 }
 // Files exported in this session, or listed under "Exports & conversions" in the saved workspace, may be opened or revealed.
 const knownExport=async file=>{if(typeof file!=='string'||!path.isAbsolute(file))throw Error('Unknown file.');if(!exported.has(file)){const saved=await projectStore.load().catch(()=>null);if(!(saved?.privateContent?.app?.jobs||[]).some(j=>j?.detail===file))throw Error('That file is not one of your exports.');}/* 0.15: only media and documents open from the Jobs list (a saved job could otherwise name an app or a script) */if(!/\.(mp4|mov|m4v|webm|gif|mp3|wav|m4a|aac|png|jpe?g|webp|heic|tiff?|pdf|srt|vtt|txt|md|zip)$/i.test(file))throw Error('That file is not one of your exports.');await fs.access(file).catch(()=>{throw Error('That file has been moved or deleted.');});return file;};
 event('reveal',async file=>{shell.showItemInFolder(await knownExport(file));return true;});
  /* 0.20 (phase 2): the checks on an export, and levelling its sound to -14 LUFS when the person asks (the file is replaced) */
  /* the window reads a reference the person added (by its media id), with progress; the first contact sheet comes back as a picture */
  event('referenceV20',async id=>{const a=registry[String(id)];if(!a||a.kind!=='video')throw Error('Choose a video as the reference.');return job(async()=>{const label='Reading the reference · '+a.name;progress(0,label);try{const r=await readReferenceV20(a.path,m=>progress(30,label+' · '+m));let sheet=null;try{if(r.sheets?.[0])sheet='data:image/jpeg;base64,'+(await require('sharp')(r.sheets[0]).resize({width:960,withoutEnlargement:true}).jpeg({quality:70}).toBuffer()).toString('base64');}catch{}return {...r,summary:require('./engines/reference.cjs').summary(r),sheet};}finally{progress(100,'');}});});
  event('checkFilmV20',async(file,opt)=>checkFilmV20({file,speech:!!opt?.speech,captions:!!opt?.captions,assets:Array.isArray(opt?.assets)?opt.assets.map(String).slice(0,400):null}));
  event('levelFilmV20',async(file,opt)=>{const f=await knownExport(String(file));if(!/\.(mp4|mov|m4v)$/i.test(f))throw Error('Only MP4 and MOV videos can be levelled.');const tmp=f.replace(/(\.[^.]+)$/,'.level$1');try{await require('./engines/film-checks.cjs').levelLoudness({ffmpeg,file:f,out:tmp});await fs.rename(tmp,f);}catch(e){await fs.rm(tmp,{force:true}).catch(()=>{});throw e;}return checkFilmV20({file:f,speech:!!opt?.speech,captions:!!opt?.captions,assets:Array.isArray(opt?.assets)?opt.assets.map(String).slice(0,400):null});});
 event('openFile',async file=>{const problem=await shell.openPath(await knownExport(file));if(problem)throw Error(problem);return true;});
 event('chooseFolder',async()=>{const r=await dialog.showOpenDialog(win,{title:'Choose a folder for exports',properties:['openDirectory','createDirectory']});if(r.canceled||!r.filePaths[0])return null;exportFolder=r.filePaths[0];return exportFolder;});
 event('setExportFolder',async folder=>{if(!folder){exportFolder=null;return null;}if(typeof folder!=='string'||!path.isAbsolute(folder)||!(await fs.stat(folder).then(s=>s.isDirectory()).catch(()=>false)))throw Error('That folder is not available.');exportFolder=folder;return folder;});
 event('revealWorkspace',async()=>{const problem=await shell.openPath(root);if(problem)throw Error(problem);return true;});
 /* 7 Dec 2026: Cut out person. Cuts the person out of one stretch of a video into a WebM with transparency,
    registered as new media. Arguments: the media id and the start / end in that media's seconds. The Mac uses Apple's
    Vision (native-bin/cutout); Windows uses the MODNet model the Windows build places in resources/win/models. */
 event('cutout',async(id,start,end)=>{
  const mac=process.platform==='darwin';
  if(!mac&&process.platform!=='win32')throw Error('Cut out works on Mac and Windows.');
  if(typeof id!=='string'||!registry[id])throw Error('Media missing. Import the original again.');
  const a=registry[id];if(a.kind!=='video')throw Error('Choose a video clip to cut out.');if(a.alpha)throw Error('This clip is already cut out.');
  start=Number(start);end=Number(end);const D=Number(a.duration)||0;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>D+.5||end-start>3600)throw Error('Choose a part of the clip between 0 and '+Math.round(D)+' seconds.');
  const bin=mac?(app.isPackaged?path.join(process.resourcesPath,'native-bin','cutout'):path.join(__dirname,'../native-bin/cutout')):null;
  const model=mac?null:path.join(process.env.VV_WIN_RESOURCES||(app.isPackaged?path.join(process.resourcesPath,'win'):path.join(__dirname,'../win-res')),'models','modnet.onnx');
  await fs.access(bin||model).catch(()=>{throw Error('Cut out is not included in this build.');});
  /* 0.15.5 (W3, option A): the same part of the same clip, cut out before, is used again at once */
  for(const r of Object.values(registry))if(r.cutoutOf&&r.cutoutOf.asset===id&&Math.abs(r.cutoutOf.start-start)<.01&&Math.abs(r.cutoutOf.end-end)<.01&&await fs.access(r.path).then(()=>true,()=>false)){const {path:_,previewPath:__,...item}=r;return {...item,url:url(r.id),type:'video/local',alpha:true};}
  return job(async()=>{const out=path.join(root,'cutout-'+randomUUID()+'.webm'),label='Cutting out the person · '+a.name,t0=Date.now();
   progress(0,label);
   try{const eng=require('./engines/cutout.cjs'),opts={ffmpeg,input:a.path,start,end:Math.min(end,D),output:out,job:currentJob,report:p=>progress(p,label)};
    const r=mac?await eng.cutOut({bin,...opts}):await eng.cutOutModel({model,...opts});
    logDiagnostic('cutout',{seconds:Math.round(end-start),frames:r.frames,people:r.people,size:r.width+'x'+r.height,ms:Date.now()-t0,...(r.provider?{provider:r.provider,reused:r.reused}:{})});}
   catch(e){await fs.rm(out,{force:true}).catch(()=>{});progress(100,'');if(!/Cancelled/.test(e.message))logDiagnostic('cutout',{failed:e.message.slice(0,300)});throw e;}
   progress(100,'');const item=await register(out),base=a.name.replace(/\.[^.]+$/,'');
   if(registry[item.id]){registry[item.id].alpha=true;registry[item.id].name=base+' (cut out)';registry[item.id].cutoutOf={asset:id,start,end};await saveRegistryV15();}
   return {...item,alpha:true,name:base+' (cut out)'};});
 });
 event('speechInfo',async quality=>{if(['best','fast'].includes(quality))speechChoiceR5=quality;const m=await speechModelsR5();return {hasBest:m.hasBest,quality:m.quality};});
 event('transcribe',async(id,options={})=>job(async()=>{const a=asset(id),wave=path.join(root,'speech.wav');progress(0,'Preparing speech');await run(ffmpeg,['-y','-i',a.path,'-vn','-ar','16000','-ac','1',wave]);const exe=process.platform==='win32'?'whisper-cli.exe':'whisper-cli',bin=app.isPackaged?path.join(process.resourcesPath,'speech',exe):path.join(__dirname,'../speech',exe);const picked=await speechModelsR5(options.quality),model=picked.model,small=picked.small;logDiagnostic('speech-model',{quality:picked.quality});await fs.access(bin).catch(()=>{throw Error('Local speech engine is not installed in this build. Please reinstall the complete app with its speech model.');});/* Round 5 (C1): "Automatic" used to trust the engine's guess from the first 30 seconds. Indian English was heard as Hindi there
   and the whole transcript came out as noise. Now the language is read from up to four places in the recording and the answers are
   added up; and if a transcript still looks broken, it is made again in English and the better one is kept. */
  const T=require('./engines/transcript.cjs'),total=Math.max(1,a.duration||0);
  const speechProgress=d=>{for(const m of String(d).matchAll(/progress\s*=\s*(\d+)/g))progress(20+Number(m[1])*.79,'Transcribing '+a.name+' · '+m[1]+'%');};
  const speech=async lang=>{await runWhisper(bin,['-m',model,'-f',wave,'-ojf','-pp','-t','4','-of',path.join(root,'transcript'),'-l',lang,'-ml','45','-sow'],speechProgress,null,speechProgress);const data=JSON.parse(await fs.readFile(path.join(root,'transcript.json'),'utf8'));return {lines:T.parseTranscript(data,id,a.duration),broken:T.looksBroken(data)};};
  const detect=async()=>{const votes={},starts=total<45?[0]:total<100?[0,total*.35,total*.65]:[0,total*.25,total*.5,total*.75],part=path.join(root,'speech-part.wav');
   for(const at of starts){try{let err='';if(at)await run(ffmpeg,['-y','-v','error','-ss',at.toFixed(2),'-t','28','-i',wave,'-ar','16000','-ac','1',part]);await runWhisper(bin,['-m',small,'-f',at?part:wave,'-dl','-l','auto','-t','4'],null,null,d=>{err+=d;});const m=/auto-detected language:\s*([a-z]{2,3})\s*\(p\s*=\s*([\d.]+)\)/.exec(err);if(m)votes[m[1]]=(votes[m[1]]||0)+Number(m[2]);}catch(e){if(/Cancelled/.test(e?.message))throw e;}}
   await fs.rm(part,{force:true}).catch(()=>{});const best=Object.entries(votes).sort((x,y)=>y[1]-x[1])[0];logDiagnostic('speech-language',votes);return best?best[0]:'auto';};
  let language=['en','hi'].includes(options.language)?options.language:null;
  if(!language){progress(12,'Listening for the language');language=await detect();}
  progress(20,'Transcribing on this device');
  let first=await speech(language),lines=first.lines;
  if(language!=='en'&&!['en','hi'].includes(options.language)&&first.broken){progress(20,'Trying again in English');const again=await speech('en');if(!again.broken||again.lines.length>lines.length*2)lines=again.lines;logDiagnostic('speech-retry',{from:language,kept:lines===again.lines?'en':language});}
  return options.script==='roman'?require('./engines/roman-hindi.cjs').linesToRoman(lines):lines;}));
 event('track',async(id,opts)=>job(async()=>{const a=asset(id);if(a.kind!=='video'||!opts||!['start','end','x','y','width','height'].every(k=>Number.isFinite(opts[k]))||opts.start<0||opts.end>a.duration||opts.end<=opts.start||opts.end-opts.start>600||opts.x<0||opts.y<0||opts.width<=0||opts.height<=0||opts.x+opts.width>1.001||opts.y+opts.height>1.001)throw Error('Choose a valid video area and a range up to 10 minutes.');progress(10,'Tracking the selected region locally');if(process.platform!=='darwin')return JSON.parse(await require('./engines/win-helper.cjs').run(['track',a.previewPath||a.path],opts,{ffmpeg}));/* 0.15 (Phase 33): Windows tracker */const bin=app.isPackaged?path.join(process.resourcesPath,'native-bin/visor-utilities'):path.join(__dirname,'../native-bin/visor-utilities');return JSON.parse(await run(bin,['track',a.previewPath||a.path],null,JSON.stringify(opts)));}));
 // 0.15 clip speed: renders the clip's source range at the chosen speed into a new copy (the original is kept).
 event('speedClip',async(assetId,start,end,preset)=>job(async()=>{
  const S=require('./engines/speed-v15.js'),a=asset(assetId);if(a.kind!=='video')throw Error('Speed can be changed for video clips.');
  start=Math.max(0,+start||0);end=Math.min(a.duration,+end||a.duration);const D=end-start;if(!(D>.1))throw Error('This clip is too short to change its speed.');
  if(!preset||(preset.kind==='constant'&&!(preset.value>=.25&&preset.value<=4))||(preset.kind==='curve'&&!S.CURVES[preset.name])||!['constant','curve','keys'].includes(preset.kind))throw Error('Choose a speed.');
  /* 0.20 speed ramps (set_speed_curve): keys are checked here too; only the fields the plan reads are kept */if(preset.kind==='keys'){const why=S.checkKeys(preset,D);if(why)throw Error(why);preset={kind:'keys',keys:preset.keys.map(k=>({t:+k.t,v:+k.v,...(k.ease?{ease:String(k.ease)}:{})})),...(preset.smooth?{smooth:true}:{})};}
  // 0.15 (Phase 13): the same source range at the same speed reuses the copy made before (2× → 4× → 2× renders twice, not three times).
  const speedKey=[assetId,start.toFixed(3),end.toFixed(3),JSON.stringify(preset)].join('|'),made=Object.values(registry).find(r=>r.speedKey===speedKey);
  if(made&&await fs.access(made.path).then(()=>true,()=>false)){const {path:_,previewPath:__,...item}=made;return {...item,url:url(made.id),type:made.kind+'/local'};}
  const {video,audio}=S.filters(preset,D,a.fps,{width:a.width,height:a.height}),total=S.outputDuration(preset,D),out=path.join(root,'speed-'+randomUUID()+'.mp4'),label='Changing speed · '+S.label(preset);
  const fps=Math.max(1,Math.round(a.fps||30)),rate=Math.round(Math.min(80e6,Math.max(6e6,(a.width||1920)*(a.height||1080)*fps*.12)));
  const onErr=d=>{const m=/time=(\d+):(\d+):([\d.]+)/.exec(String(d));if(m){const pct=Math.max(0,Math.min(99,Math.round((+m[1]*3600+ +m[2]*60+ +m[3])/total*100)));progress(pct,label+' · '+pct+'%');}};
  progress(0,label);const sound=audio&&a.hasAudio?['-map','0:a:0?','-af',audio,'-c:a','aac','-b:a','192k']:['-an'];
  const base=['-y','-nostdin','-ss',ffTimeV155(start),'-t',ffTimeV155(D),'-i',a.path,'-map','0:v:0',...sound,'-vf',video];
  try{if(process.platform!=='darwin')throw Error('no VideoToolbox');/* 0.15 (Win-fix 12) */await run(ffmpeg,[...base,'-c:v','h264_videotoolbox','-b:v',String(rate),'-g',String(fps),'-pix_fmt','yuv420p','-movflags','+faststart',out],null,null,onErr);}
  catch(e){if(/cancel/i.test(e.message))throw e;await run(ffmpeg,[...base,'-c:v','libx264','-preset','veryfast','-crf','18','-g',String(fps),'-pix_fmt','yuv420p','-movflags','+faststart',out],null,null,onErr);}
  const item=await register(out);registry[item.id].speedKey=speedKey;registry[item.id].speedOf=assetId;item.speedOf=assetId;await saveRegistryV15();return item;
 }));
 /* 0.15.5: beats of a sound (music, a voice track or a video's sound), for Cut to the beat and beat markers. Kept per
   file for this session; one analysis at a time. */const beatCacheV155=new Map();let beatChainV155=Promise.resolve();
event('beats',async id=>{if(typeof id!=='string'||id.length>200)throw Error('Invalid media');const a=asset(id),key=a.path+'|'+(a.size||'')+'|'+(a.mtime||'');if(beatCacheV155.has(key))return beatCacheV155.get(key);
 const run=beatChainV155.then(()=>require('./engines/beats.cjs').detect(ffmpeg,a.path));beatChainV155=run.catch(()=>{});const out=await run;beatCacheV155.set(key,out);return out;});
/* 0.16.1 (B5): the strongest part of a song for a given length (engines/beats.cjs bestSection), decoded once and kept */
const songCacheV161=new Map();
event('songSection',async(id,seconds)=>{if(typeof id!=='string'||id.length>200)throw Error('Invalid media');const list=(Array.isArray(seconds)?seconds:[seconds]).slice(0,6).map(Number);if(!list.length||list.some(n=>!(n>0&&n<=3600)))throw Error('Give lengths between 0 and 3600 seconds.');
 const a=asset(id);if(!a||!['audio','video'].includes(a.kind))throw Error('Choose a sound or a video with sound.');const B=require('./engines/beats.cjs'),key=a.path+'|'+(a.size||'')+'|'+(a.mtime||'');
 let song=songCacheV161.get(key);if(!song){const run=beatChainV155.then(async()=>B.prepareSong(await B.decode(ffmpeg,a.path),beatCacheV155.get(key)));beatChainV155=run.catch(()=>{});song=await run;songCacheV161.set(key,song);if(songCacheV161.size>12)songCacheV161.delete(songCacheV161.keys().next().value);}
 return list.map(n=>({seconds:n,...B.bestSection(song,n)}));});
/* 0.15.5 (P1): a shareable project file (engines/project-file.cjs). Saving asks where; media can travel inside it.
   Opening copies the media inside it to a new folder in the app's data, checks each file, and registers it. */
const appDirV155=()=>[...new Set([__dirname,__dirname.replace(/app\.asar([\\/])/,'app.asar.unpacked$1')])];
event('projectFileSave',async(name,state,includeMedia)=>job(async()=>{
 if(!state||typeof state!=='object'||!Array.isArray(state.assets)||state.assets.length>500)throw Error('Invalid project');
 const PF=require('./engines/project-file.cjs'),media=[],missing=[];
 for(const a of state.assets){if(!a||typeof a.id!=='string')continue;const r=registry[a.id];if(!r){missing.push(a.name||'a file');continue;}
  const dir=appDirV155().find(d=>r.path.startsWith(d+path.sep));media.push({id:a.id,file:r.path,name:r.name,kind:r.kind,...(dir?{bundled:path.relative(dir,r.path).split(path.sep).join('/')}:{})});}
 const res=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('documents'),PF.safeName(name||'Project','Project')+'.vcproj'),filters:[{name:'Video Catter project',extensions:['vcproj']}]});
 if(res.canceled||!res.filePath)return null;let file=res.filePath;if(path.extname(file).toLowerCase()!=='.vcproj')file+='.vcproj';
 const out=await PF.write(file,{name,state},media,!!includeMedia,p=>progress(Math.round(p*100),'Saving the project file'));
 return{file,...out,missing};}));
event('projectFileOpen',async()=>job(async()=>{
 const res=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Video Catter project',extensions:['vcproj']}]});
 if(res.canceled||!res.filePaths?.[0])return null;const PF=require('./engines/project-file.cjs'),src=await fs.realpath(res.filePaths[0]);
 const dir=path.join(root,'shared-projects',randomUUID()),read=await PF.read(src,dir,p=>progress(Math.round(p*100),'Opening the project file'));
 const ids=new Map(),assets=new Map(),missing=[];
 for(const m of read.media){let file=m.file;
  if(!file&&m.bundled){for(const d of appDirV155()){const f=path.resolve(d,m.bundled);if(f.startsWith(d+path.sep)&&await fs.access(f).then(()=>true,()=>false)){file=f;break;}}}
  if(!file&&m.original&&path.isAbsolute(m.original)&&await fs.access(m.original).then(()=>true,()=>false))file=m.original;
  if(!file){missing.push(m.name);continue;}
  try{const item=await register(file);ids.set(m.id,item.id);assets.set(item.id,item);}catch(e){missing.push(m.name+' ('+e.message+')');}}
 const state=PF.remap(read.state,ids);if(Array.isArray(state.assets))state.assets=state.assets.map(a=>assets.has(a?.id)?{...a,...assets.get(a.id)}:a);
 /* 0.16.1 (P1): made in a newer Video Catter? Parts it added may not show here. */
 const vNum=v=>String(v||'0').split(/[.-]/).slice(0,3).map(n=>parseInt(n,10)||0),cmp=(a,b)=>{for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;},newer=read.appVersion&&cmp(vNum(read.appVersion),vNum(require('../package.json').version))>0?read.appVersion:null;
 return{name:read.name,state,missing,...(newer?{newer}:{}),/* 0.19 project files: a project's own file keeps being its file */...(projectFilesV19.opened(src,read.autosave)?{file:src}:{})};}));
/* 0.19 project files: every video project is also kept as a .vcproj in the projects folder (engines/project-files.cjs).
   The folder is chosen in a system dialog and kept here; the window sends only the project (id, name, state) and, as a
   hint, the file it was told before, which is used only if it is a file this app wrote for that project. */
const projectFilesV19=require('./engines/project-files.cjs').createProjectFiles({settingsFile:path.join(app.getPath('userData'),'project-files.json'),defaultFolder:process.env.VIDEO_VISOR_TEST_HOME&&(!app.isPackaged||require('../package.json').name==='video-visor-dev')?path.join(app.getPath('userData'),'Projects'):path.join(app.getPath('videos'),'Video Catter','Projects'),log:logDiagnostic});
event('projectsFolder',()=>projectFilesV19.folder());
event('projectsFolderChoose',async()=>{const r=await dialog.showOpenDialog(win,{title:'Choose a folder for projects',properties:['openDirectory','createDirectory']});if(r.canceled||!r.filePaths?.[0])return null;return projectFilesV19.setFolder(r.filePaths[0]);});
event('projectFileAuto',async(id,name,state,file)=>{
 if(typeof id!=='string'||!/^[\w.-]{1,80}$/.test(id)||typeof name!=='string'||name.length>200)throw Error('Invalid project');
 if(!state||typeof state!=='object'||!Array.isArray(state.assets)||state.assets.length>500)throw Error('Invalid project');
 if(file!=null&&(typeof file!=='string'||file.length>2000))throw Error('Invalid project');
 const media=[];for(const a of state.assets){if(!a||typeof a.id!=='string')continue;const r=registry[a.id];if(!r)continue;
  const dir=appDirV155().find(d=>r.path.startsWith(d+path.sep));media.push({id:a.id,file:r.path,name:r.name,kind:r.kind,...(dir?{bundled:path.relative(dir,r.path).split(path.sep).join('/')}:{})});}
 return projectFilesV19.save({id,name,state,media,file:file||undefined});});
event('projectFileReveal',async file=>{const real=await projectFilesV19.written(file);if(!real)throw Error('That project file has been moved or deleted.');shell.showItemInFolder(real);return true;});
/* 0.15.5 (S3): where the working folder is, and moving it. The app restarts after a move. */
event('storageLocation',async()=>{const def=path.join(app.getPath('userData'),'workspace-v2');return{path:root,custom:path.resolve(root)!==path.resolve(def)};});
event('storageMove',async toDefault=>job(async()=>{const WM=require('./engines/workspace-move.cjs'),def=path.join(app.getPath('userData'),'workspace-v2');let target;
 if(toDefault){target=def;if(path.resolve(root)===path.resolve(def))return null;if(await fs.readdir(def).then(l=>l.length>0,()=>false)){const old=def+' (old '+new Date().toISOString().slice(0,10)+' '+randomUUID().slice(0,4)+')';await fs.rename(def,old);}}
 else{const r=await dialog.showOpenDialog(win,{title:'Choose where Video Catter keeps your work',properties:['openDirectory','createDirectory']});if(r.canceled||!r.filePaths?.[0])return null;target=path.join(r.filePaths[0],'Video Catter workspace');}
 await flushBeforeMoveV155();
 let out;try{out=await WM.move(root,target,p=>progress(Math.round(p*100),'Copying your work'));}catch(e){movingV155=false;throw e;}
 await WM.writePointer(app.getPath('userData'),toDefault?null:out.to);
 setTimeout(()=>{app.relaunch();app.exit(0);},600);return{...out,previous:root};}));
let movingV155=false;async function flushBeforeMoveV155(){movingV155=true;await registryWriteV15.catch(()=>{});}
/* 0.15.5 (N1, N4, N6, N7): a clip's range becomes a new media file (stabilised, exact LUT, reversed, pitch, EQ).
   The original is never changed. lutText is the .cube file's text, checked before use. */
event('clipProcess',async(id,start,end,op,opts,lutText)=>job(async()=>{const a=asset(id),P=require('./engines/clip-process.cjs');if(!a||!['video','audio'].includes(a.kind))throw Error('Choose a video or audio clip.');
 start=Math.max(0,Number(start)||0);end=Math.min(Number(a.duration)||0,Number(end)||0);if(!P.OPS.includes(op))throw Error('Unknown change.');
 const dir=path.join(root,'processed');await fs.mkdir(dir,{recursive:true});const out=path.join(dir,op+'-'+randomUUID()+(a.kind==='audio'?'.m4a':'.mp4'));let lutFile=null;
 try{if(op==='lut'){P.checkCube(lutText);lutFile=path.join(dir,'lut-'+randomUUID()+'.cube');await fs.writeFile(lutFile,String(lutText));}
  const args=P.args({op,opts:opts&&typeof opts==='object'?opts:{},input:a.path,output:out,start,end,hasAudio:a.kind==='audio'||!!a.hasAudio,width:a.width,height:a.height,lutFile,audioOnly:a.kind==='audio'});
  progress(20,{stabilise:'Stabilising',lut:'Applying the LUT',reverse:'Reversing',pitch:'Changing the pitch',eq:'Applying EQ'}[op]);
  await run(ffmpeg,args);
 }catch(e){await fs.unlink(out).catch(()=>{});throw e;}finally{if(lutFile)await fs.unlink(lutFile).catch(()=>{});}
 const r=await register(out);return{...r,name:(a.name||'Clip').replace(/\.[^.]+$/,'')+' ('+{stabilise:'stabilised',lut:'LUT',reverse:'reversed',pitch:'pitch',eq:'EQ'}[op]+')'};}));
/* 0.16.1 (P3 / P4): people, faces and body poses a few times a second, from macOS Vision (tools/heads.swift).
   The renderer picks the clicked person's head from them (draft-v155 headPath). Kept per clip range. */
const headsCacheV161=new Map();
event('heads',async(id,start,end)=>{if(process.platform!=='darwin')throw Error('Finding heads automatically works on the Mac. Drag a box around the head instead.');
 const a=asset(id);if(!a||a.kind!=='video')throw Error('Choose a video clip.');start=Math.max(0,Number(start)||0);end=Math.min(Number(a.duration)||0,Number(end)||0);if(!(end-start>.2))throw Error('The clip is too short.');if(end-start>600)end=start+600;
 const key=id+'|'+start.toFixed(2)+'|'+end.toFixed(2);if(headsCacheV161.has(key))return headsCacheV161.get(key);
 const bin=app.isPackaged?path.join(process.resourcesPath,'native-bin','heads'):path.join(__dirname,'../native-bin/heads');await fs.access(bin).catch(()=>{throw Error('Finding heads is not included in this build.');});
 return job(async()=>{progress(10,'Finding the person');const total=Math.max(1,(end-start)*8),out=JSON.parse(await run(bin,[a.path,start.toFixed(3),end.toFixed(3),'8'],null,null,d=>{const m=/frame (\d+)\s*$/.exec(String(d));if(m)progress(10+Math.min(85,+m[1]/total*85),'Finding the person');}));headsCacheV161.set(key,out);if(headsCacheV161.size>20)headsCacheV161.delete(headsCacheV161.keys().next().value);return out;});});
/* 0.15.5 (A6): footage report per file (engines/footage.cjs), cached for the session, one at a time. */const footCacheV155=new Map();let footChainV155=Promise.resolve();
event('footage',async id=>{if(typeof id!=='string'||id.length>200)throw Error('Invalid media');const a=asset(id),key=a.path+'|'+(a.size||'')+'|'+(a.mtime||'');if(footCacheV155.has(key))return footCacheV155.get(key);
 const info={video:a.kind==='video',audio:!!a.hasAudio||a.kind==='audio',duration:+a.duration||0};const run=footChainV155.then(()=>require('./engines/footage.cjs').report(ffmpeg,a.path,info));footChainV155=run.catch(()=>{});const out=await run;footCacheV155.set(key,out);return out;});
/* Phase H (E-4): pauses shorter than about a second are normal breathing between sentences; cutting them made speech rushed.
   The shortest pause to find is now a choice (0.5 to 3 s, 1 s unless asked), and 0.15 s stays on each side of every cut. */
event('silences',async(id,minSeconds)=>job(async()=>{const a=asset(id),min=Math.min(3,Math.max(.5,Number(minSeconds)||1));let err='';await new Promise((resolve,reject)=>{const p=spawn(ffmpeg,['-i',a.path,'-af','silencedetect=noise=-35dB:d='+min,'-f','null','-'],{windowsHide:true});currentJob.child=p;p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',c=>c===0?resolve():reject(Error('Silence analysis failed')));});const starts=[...err.matchAll(/silence_start: ([\d.]+)/g)].map(x=>+x[1]),ends=[...err.matchAll(/silence_end: ([\d.]+)/g)].map(x=>+x[1]);return starts.map((start,i)=>({start:start+.15,end:(ends[i]||a.duration)-.15})).filter(x=>x.end>x.start);}));
 recorderController=new(require('./recorder/controller.cjs').RecorderController)({win,root,register,run,ffmpeg,job,saveDialog,log:logDiagnostic,cancel:()=>{if(currentJob){currentJob.cancelled=true;currentJob.child?.kill('SIGTERM');}},isWorking:()=>!!currentJob});
 event('recorder-open',options=>recorderController.open(options));
 win.webContents.on('before-input-event',(event,input)=>{if(recorderController.handleInput(input))event.preventDefault();});
 win.on('close',e=>{if(recorderController.busy()){e.preventDefault();recorderController.show();return;}
  // 0.15 (RC-06): an idle recorder window closes with the main window instead of being left behind.
  if(!recorderController.busy())try{recorderController.panel?.destroy();}catch{}
  // 0.15.3 (Phase 6): quitting during an export asks first, and stopping it frees the memory before the window closes.
  if(exportingV16&&!quitDuringExportV16){e.preventDefault();dialog.showMessageBox(win,{type:'warning',message:'An export is still running',detail:'Quitting stops it. Nothing is saved.',buttons:['Keep exporting','Stop and quit'],defaultId:0,cancelId:0}).then(r=>{if(r.response===1&&!win.isDestroyed()){quitDuringExportV16=true;if(currentJob){currentJob.cancelled=true;currentJob.child?.kill('SIGTERM');}win.close();}});return;}
  // 0.15: quitting during a background render asks first.
  if(backgroundJob&&!quitDuringRenderV15){e.preventDefault();dialog.showMessageBox(win,{type:'warning',message:'A render is still running',detail:'Quitting stops it, and renders waiting in the queue are not kept.',buttons:['Keep rendering','Quit anyway'],defaultId:0,cancelId:0}).then(r=>{if(r.response===1&&!win.isDestroyed()){quitDuringRenderV15=true;if(backgroundJob){backgroundJob.cancelled=true;backgroundJob.child?.kill('SIGTERM');}win.close();}});return;}if(!closing){e.preventDefault();closing=true;
  // 0.15: the editor saves 400 ms after the last change; ask it to save now so nothing is lost on quit.
  win.webContents.executeJavaScript('window.flushSaveV15?.()').catch(()=>{})./* 0.19 project files: project files are written before quitting (the page gives up after 4 s) */then(()=>win.webContents.executeJavaScript('window.flushProjectFilesV19?.()').catch(()=>{})).then(()=>projectStore.flush()).then(()=>win.close()).catch(err=>{closing=false;logDiagnostic('save',err.message);dialog.showMessageBox(win,{type:'error',message:'Your last change could not be saved',detail:err.message});});}});
 
 await win.loadURL('visor://app/');startupK.loaded=Math.round(performance.now());
 // 0.15 (DS-01): update check. package.json "updateFeed" is an https URL of a small JSON file
 // ({"version":"0.16.0","url":"https://…/Video Catter.dmg","notes":"…"}) kept on a shared drive or intranet; when it lists a
 // newer version, the app offers the download. Empty means no check (as in development builds).
 setTimeout(()=>checkUpdateV15().catch(e=>logDiagnostic('update-check',e.message)),15000);
 setTimeout(()=>recorderController.recoverInterrupted().catch(e=>logDiagnostic('recorder-recovery',e.message)),2500);
 // 0.15 developer benchmark: Dev builds only, and only when VV_BENCH is set (see bench.cjs).
 if(process.env.VV_BENCH&&require('../package.json').name==='video-visor-dev'){require('./bench.cjs').run({register,runExport,job,backgroundJobRun,run,ffmpeg,root,win,registryEntry:id=>registry[id],recorder:()=>recorderController}).catch(e=>process.stdout.write(JSON.stringify({bench:'error',message:e.stack||e.message})+'\n')).finally(()=>app.exit(0));}
}).catch(error=>{logDiagnostic('startup',error.stack||error.message);dialog.showErrorBox('Video Catter could not start',error.message+'\nYour saved workspace has been kept.');app.quit();});
app.on('window-all-closed',()=>{try{if(connectionFile)require('node:fs').unlinkSync(connectionFile);}catch{}connector?.stop().catch(()=>{});recorderController?.dispose();currentJob?.child?.kill('SIGTERM');app.quit();});
