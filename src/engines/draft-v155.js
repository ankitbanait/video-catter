(function(root){
'use strict';
// 0.15.5: the rest of the editor for an assistant. Clip settings, split, delete, insert, text and title styling,
// audio clips, keyframes, a full read of the project and a check for problems. Same rules as draft-v13.js:
// every function works on a copy inside D.apply(), times from callers are timeline seconds, and a change is
// only kept when the whole project passes D.check().
const node=typeof module==='object';
const D=node?require('./draft-v13.js'):root.draftModelV13,T=node?require('./titles-v11.js'):root.titleModelV11,
 K=node?require('./keyframes-v17.js'):root.keyframesV17,R=node?require('./timeline-retime.js'):root.timelineRetime;
const {fail,clone}=D,EPS=1e-6,round=n=>Math.round(n*1000)/1000,uuid=()=>root.crypto.randomUUID();
const speedOf=s=>Number(s.speed)>0?Number(s.speed):1;
const real=s=>(s.clips||[]).filter(c=>c.asset!=='blank');
const num=(v,lo,hi,what)=>{const n=Number(v);if(!Number.isFinite(n))fail(`${what} must be a number.`);if(n<lo||n>hi)fail(`${what} must be between ${lo} and ${Math.round(hi*1000)/1000} (got ${v}).`);return n;};
// A time on the timeline. Lengths are reported rounded to 0.01 s, so a time up to that much past the real end means the end.
const tnum=(v,total,what)=>{const n=Number(v);return Number.isFinite(n)&&n>total&&n<=total+.011?total:num(v,0,total,what);};
const has=(a,k)=>a[k]!==undefined&&a[k]!==null;
const TRANSITIONS=['cut','dissolve','black','white','flash','slide-left','slide-right','slide-up','slide-down','push-left','push-right','push-up','push-down','whip-left','whip-right','whip-up','whip-down','punch-in','punch-out','spin','shake','glitch','pixelate','datamosh','lightleak','blur','wipe-left','wipe-right','wipe-up','wipe-down','circle','mask-wipe'];
const LOOKS=['none','vivid','fresh','warm','cool','sunset','teal','cinematic','film','matte','pastel','vintage','moody','bw','noir'];
const ADJUST=['exposure','contrast','saturation','temperature'];
const ANIMATIONS=()=>T.motionList.map(m=>m[0]);
const LEGIBILITY=()=>T.legibility.map(m=>m[0]);

function clipAt(s,id){const c=real(s).find(x=>x.id===id);if(!c)fail(`There is no clip with id "${id}". Clip ids: ${real(s).map(x=>x.id).join(', ')}.`);return c;}
function startOf(s,clip){let at=0;for(const c of real(s)){if(c===clip||c.id===clip.id)return at;at+=c.end-c.start;}return at;}
function elementAt(s,id){const e=(s.elements||[]).find(x=>x.id===id);if(!e)fail(`There is no title, text or icon with id "${id}".`);return e;}
function assetAt(s,id){if(id==null||id==='')fail('asset_id is missing. Give the asset_id of media already in the project (import_media adds a file and returns it).');const a=(s.assets||[]).find(x=>x.id===id);if(!a)fail(`There is no media with asset_id "${id}" in this project. Use import_media first.`);return a;}
function retimed(s,change){const before=clone(real(s));s.clips=real(s);change();R.retime(before,s);}

// ---- where a clip's picture sits in the frame. The same layout the preview and the export draw (applyTransform in
// runtime-v5.js): the picture fits or fills a box the size of the frame and is clipped to it; the box is then scaled,
// turned and moved. A quarter turn (90 or -90 degrees) uses a box the size of the turned frame, so a sideways clip
// still fits or fills the frame once it is upright.
const quarterTurn=r=>Math.abs(Math.abs((Number(r)||0)%180)-90)<.5;
// Sizes in units of the frame's height: the frame is fa wide and 1 high; bw x bh is the box, w x h the picture in it.
function pictureBox(s,c,tf){
 const as=(s.assets||[]).find(x=>x.id===c.asset),[rw,rh]=String(s.ratio||'16/9').split('/').map(Number),fa=rw>0&&rh>0?rw/rh:16/9,q=quarterTurn(tf?.rotation),bw=q?1:fa,bh=q?fa:1,ba=bw/bh;
 const pa=as?.width>0&&as?.height>0?as.width/as.height:ba,cover=s.fit==='cover',wide=pa>ba,w=cover?(wide?bh*pa:bw):(wide?bw:bh*pa),h=cover?(wide?bh:bw/pa):(wide?bw/pa:bh);
 return{fa,bw,bh,w,h,q};
}
// The share of the frame (0 to 1) the clip's picture covers with this transform, counted on a 24 x 24 grid.
function coverage(s,c,tf){
 const t={...K.DEFAULTS,...(tf||{})},{fa,bw,bh,w,h}=pictureBox(s,c,t),sc=Math.max(.01,(Number(t.scale)||0)/100),th=(Number(t.rotation)||0)*Math.PI/180,cos=Math.cos(th),sin=Math.sin(th),tx=(Number(t.x)||0)/100*fa,ty=(Number(t.y)||0)/100,k=c.crop||{};
 const x0=Math.max(-w/2,-bw/2+(+k.l||0)/100*bw),x1=Math.min(w/2,bw/2-(+k.r||0)/100*bw),y0=Math.max(-h/2,-bh/2+(+k.t||0)/100*bh),y1=Math.min(h/2,bh/2-(+k.b||0)/100*bh),n=24;let hit=0;
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){const dx=((i+.5)/n-.5)*fa-tx,dy=((j+.5)/n-.5)-ty,lx=(dx*cos+dy*sin)/sc,ly=(-dx*sin+dy*cos)/sc;if(lx>=x0-1e-9&&lx<=x1+1e-9&&ly>=y0-1e-9&&ly<=y1+1e-9)hit++;}
 return hit/(n*n);
}
// What a clip leaves empty: {empty: share of the frame that would be covered without the transform but is not, hidden:
// true when nothing of the picture shows}. An animated clip is judged at its best moment (a slide-in starts off screen).
function emptyFrame(s,c){
 const times=[c.start,(c.start+c.end)/2,c.end];for(const p of K.PROPS)for(const key of c.keyframes?.[p]||[])if(key.t>c.start&&key.t<c.end)times.push(key.t);
 const anim=K.animated?.(c),at=anim?times:[c.start];let best=0,worst=1;for(const t of at){const v=coverage(s,c,anim&&K.userTransformAt?K.userTransformAt(c,t):c.transform);best=Math.max(best,v);worst=Math.min(worst,v);}
 const r=c.transform?.rotation||0,base=coverage(s,c,{...K.DEFAULTS,rotation:!anim&&quarterTurn(r)?r:0});
 return{covered:best,empty:Math.max(0,base-best),hidden:best<.02&&base>.05,/* 0.24: a move that shows a strip of black at one end (a picture that flies in from outside is meant) */edge:anim&&base-best<=.02&&base-worst>.01&&base-worst<.2?base-worst:0};
}
const emptyNote=(s,c)=>{const e=emptyFrame(s,c);return e.hidden?'Nothing of this clip shows in the frame now (black frame): it is moved, scaled or cropped out of it. Set x and y back to 0, or use focus_x / focus_y.':e.empty>.02?'About '+Math.round(e.empty*100)+'% of the frame is empty (black) with these settings. Raise scale, or move the picture less.':null;};

// ---- clips
// One call sets any mix of a clip's settings. Trimming (source_start/source_end) moves what follows, like the editor.
function setClip(s,a){
 const c=clipAt(s,a.clip_id),info={clip_id:c.id,changed:[]},mark=k=>info.changed.push(k);
 if(has(a,'source_start')||has(a,'source_end')){
  const limit=Number.isFinite(c.limit)?c.limit:c.end,from=has(a,'source_start')?num(a.source_start,0,limit,'source_start'):c.start,to=has(a,'source_end')?num(a.source_end,0,limit,'source_end'):c.end;
  if(to-from<D.MIN_PIECE)fail(`A clip must be at least ${D.MIN_PIECE} s long (source_start ${from}, source_end ${to}).`);
  if(c.kind==='image'){retimed(s,()=>{c.start=0;c.end=to-from;});}else retimed(s,()=>{c.start=from;c.end=to;});mark('trim');
 }
 if(has(a,'volume')){c.volume=num(a.volume,0,200,'volume');if(c.volume===100)delete c.volume;mark('volume');}
 if(has(a,'muted')){c.muted=!!a.muted;if(!c.muted)delete c.muted;mark('muted');}
 for(const [k,f] of [['fade_in','fadeIn'],['fade_out','fadeOut'],['audio_fade_in','audioFadeIn'],['audio_fade_out','audioFadeOut']])if(has(a,k)){c[f]=num(a[k],0,5,k);mark(k);}
 const tf={};for(const k of K.PROPS)if(has(a,k)){const [lo,hi]=K.LIMITS[k];tf[k]=num(a[k],lo,hi,k);}
 if(Object.keys(tf).length){if(K.animated?.(c))fail('This clip is animated with keyframes. Use set_keyframes to change it, or clear_keyframes first.');c.transform={...K.DEFAULTS,...(c.transform||{}),...tf};mark('transform');}
 if(has(a,'crop')){const cr={...(c.crop||{})};for(const k of ['l','r','t','b'])if(has(a.crop,k))cr[k]=num(a.crop[k],0,45,'crop.'+k);c.crop=cr;mark('crop');}
 if(has(a,'flip')){if(!['none','h','v'].includes(a.flip))fail('flip must be none, h or v.');if(a.flip==='none')delete c.flip;else c.flip=a.flip;mark('flip');}
 if(has(a,'look')&&!has(a.look,'preset')){/* 0.20: strength alone changes the current look or LUT */if(!c.look)fail('This clip has no look or LUT to change the strength of.');if(!has(a.look,'strength'))fail('Give look.preset or look.strength.');c.look={...c.look,strength:num(a.look.strength,0,100,'look.strength')};mark('look');}
 else if(has(a,'look')){const L=a.look;if(!LOOKS.includes(L.preset))fail('look.preset must be one of: '+LOOKS.join(', ')+'.');if(L.preset==='none')delete c.look;else c.look={preset:L.preset,strength:has(L,'strength')?num(L.strength,0,100,'look.strength'):100};mark('look');}
 if(has(a,'adjustments')){const adj={...(c.adjustments||{})};for(const k of ADJUST)if(has(a.adjustments,k))adj[k]=num(a.adjustments[k],k==='saturation'?-100:-50,k==='saturation'?100:50,'adjustments.'+k);
  /* 0.20: finer colour (engines/picture-v20.js): tint, highlights, shadows, vibrance -100 to 100, and saturation per colour */for(const k of ['tint','highlights','shadows','vibrance'])if(has(a.adjustments,k)){adj[k]=num(a.adjustments[k],-100,100,'adjustments.'+k);if(!adj[k])delete adj[k];}
  if(has(a.adjustments,'hsl')){const h={...(adj.hsl||{})},bands=['red','orange','yellow','green','aqua','blue','purple','magenta'];for(const [k,v] of Object.entries(a.adjustments.hsl||{})){if(!bands.includes(k))fail('adjustments.hsl takes '+bands.join(', ')+'.');h[k]=num(v,-100,100,'adjustments.hsl.'+k);if(!h[k])delete h[k];}if(Object.keys(h).length)adj.hsl=h;else delete adj.hsl;}
  c.adjustments=adj;mark('adjustments');}
 if(has(a,'transition')){const t=a.transition;if(!TRANSITIONS.includes(t.type))fail('transition.type must be one of: '+TRANSITIONS.join(', ')+'.');if(real(s)[0]===c&&t.type!=='cut')fail('The first clip has no clip before it, so it cannot have a transition in.');if(t.type==='cut')delete c.transitionIn;else c.transitionIn={type:t.type,duration:has(t,'duration')?num(t.duration,.1,2,'transition.duration'):.4};mark('transition');}
 if(has(a,'enhance_voice')){/* 0.19.1: an amount, as the editor's own slider stores it (true was read as 1 percent by the export) */if(a.enhance_voice)c.enhance=60;else delete c.enhance;mark('enhance_voice');}
 if(has(a,'reduce_noise')){c.noise=a.reduce_noise?40:0;mark('reduce_noise');}
 if(has(a,'name')){c.name=String(a.name).slice(0,80);mark('name');}
 if(has(a,'green_screen')){keyOut(c,a.green_screen);mark('green_screen');}
 // 0.16.1 (M3): focus point: the point of the picture (percent from its top left, as it shows after a quarter turn)
 // that should sit in the middle of the frame, as far as the picture allows without showing an edge (it moves the clip
 // with x / y). The picture is clipped to its box (pictureBox above), so the room to move comes from what shows of it:
 // with fit "cover" that is the frame itself times scale. The frame can never go empty.
 if(has(a,'focus_x')||has(a,'focus_y')){if(K.animated?.(c,'x')||K.animated?.(c,'y'))fail('This clip\'s position is animated with keyframes. Use set_keyframes, or clear_keyframes first.');
  const tf={...K.DEFAULTS,...(c.transform||{})},B=pictureBox(s,c,tf),sc=(tf.scale??100)/100;
  // full and showing size of the picture across and down the frame (1 = the frame), after a quarter turn
  const pw=(B.q?B.h:B.w)/B.fa,ph=B.q?B.w:B.h,vw=Math.min(pw,(B.q?B.bh:B.bw)/B.fa),vh=Math.min(ph,B.q?B.bw:B.bh);
  const put=(k,v,p,vis)=>{const room=Math.max(0,(vis*sc-1)/2*100);tf[k]=round(Math.max(-room,Math.min(room,-(v/100-.5)*p*sc*100)));};
  if(has(a,'focus_x'))put('x',num(a.focus_x,0,100,'focus_x'),pw,vw);if(has(a,'focus_y'))put('y',num(a.focus_y,0,100,'focus_y'),ph,vh);c.transform=tf;mark('focus');
  if((!has(a,'focus_x')||vw*sc<=1)&&(!has(a,'focus_y')||vh*sc<=1))info.note='The picture has no room to move at this scale without showing an empty edge, so the focus point moves nothing. Raise scale first (for example 130).';}
 if(info.changed.some(k=>['transform','crop','focus'].includes(k))){const w=emptyNote(s,c);if(w)info.warning=w;}
 if(!info.changed.length)fail('Nothing to change: give at least one setting besides clip_id.');
 return info;
}
// 0.16.1 (M2): the same settings on several clips in one call (no trims: those move what follows).
function setClips(s,a){const ids=Array.isArray(a.clip_ids)?a.clip_ids:[];if(!ids.length)fail('Give clip_ids.');if(has(a,'source_start')||has(a,'source_end'))fail('Trim clips one at a time with set_clip.');
 const {clip_ids,...rest}=a,out=[];for(const id of ids)out.push(setClip(s,{...rest,clip_id:id}).clip_id);return{clip_ids:out,changed:out.length};}
// 0.16.1 (M11): one transition on every cut of the main track ("cut" removes them all).
function setTransitions(s,a){if(!TRANSITIONS.includes(a.type))fail('type must be one of: '+TRANSITIONS.join(', ')+'.');const list=real(s);let n=0;
 for(const [i,c] of list.entries()){if(!i){delete c.transitionIn;continue;}if(a.type==='cut')delete c.transitionIn;else c.transitionIn={type:a.type,duration:has(a,'duration')?num(a.duration,.1,2,'duration'):.4};n++;}return{cuts:n,type:a.type};}
// 0.16.1 (M3): replace a clip's footage, keeping its place, length, look and effects.
function replaceClip(s,a){const c=clipAt(s,a.clip_id),asset=assetAt(s,a.asset_id);if(asset.kind==='audio')fail('That is an audio file.');
 const start0=c.start,len=c.end-c.start,limit=asset.kind==='image'?3600:asset.duration||0,from=asset.kind==='image'?0:has(a,'source_start')?num(a.source_start,0,limit,'source_start'):0;
 if(asset.kind!=='image'&&from+len>limit+1e-3)fail(`The new footage is ${round(limit)} s long; from ${from} s it can't fill the clip's ${round(len)} s. Choose an earlier source_start or trim the clip first.`);
 c.asset=asset.id;c.name=asset.name;c.kind=asset.kind;c.start=from;c.end=from+len;c.limit=limit;delete c.speed;delete c.headLock;delete c.motion;if(c.keyframes)c.keyframes=K.mapTimes(c.keyframes,t=>t-(start0-from));if(c.masks)c.masks=MK().mapTimes(c.masks,t=>t-(start0-from));
 return{clip_id:c.id,asset_id:asset.id,source_start:from,source_end:round(from+len)};}
// 0.16.1 (M3): a freeze frame from a still the app made of the frame (`still`, an image asset): the clip is split at
// `at` (its own source time) and the still holds for `hold` seconds between the halves.
function freezeClip(s,clipId,at,still,hold){const c=clipAt(s,clipId),list=real(s),i=list.indexOf(c);if(list.length>=999)fail('A project can hold 1,000 clips at most.');
 if(!(s.assets||[]).some(x=>x.id===still.id))s.assets.push(clone(still));const keep={};for(const x of ['transform','crop','adjustments','look','chroma','flip'])if(c[x]!==undefined)keep[x]=clone(c[x]);if(c.masks)keep.masks=MK().still(c.masks,at);
 const first={...clone(c),end:at},second={...clone(c),id:uuid(),start:at},holdClip={id:uuid(),asset:still.id,name:still.name,kind:'image',start:0,end:hold,limit:3600,...keep};delete second.transitionIn;
 for(const x of [first])delete x.fadeOut,delete x.audioFadeOut;delete second.fadeIn;delete second.audioFadeIn;
 // A piece shorter than 3 frames (0.1 s) on either side would flash by, so it is left out and the still takes its place.
 const min=.1*speedOf(s),head=at-c.start,tail=c.end-at,dropped=[];
 if(head<min){if(c.transitionIn)holdClip.transitionIn=clone(c.transitionIn);if(c.fadeIn)holdClip.fadeIn=c.fadeIn;if(head>1e-6)dropped.push('the first '+round(head/speedOf(s))+' s of the clip');}
 if(tail<min){if(c.fadeOut)holdClip.fadeOut=c.fadeOut;if(tail>1e-6)dropped.push('the last '+round(tail/speedOf(s))+' s of the clip');}
 const parts=[head>=min?first:null,holdClip,tail>=min?second:null].filter(Boolean);retimed(s,()=>{const l=real(s);l.splice(i,1,...parts);s.clips=l;});
 return{freeze_clip_id:holdClip.id,hold:round(hold/speedOf(s)),...(dropped.length?{dropped:dropped.join(' and ')+' (shorter than 3 frames, it would only flash by)'}:{})};}
// 0.16.1 (M3): speed from a sped-up copy the app made (`item`), as the editor's Speed panel does.
// The clip's new length is its length before divided by the speed, to the nearest frame (the re-timed file itself is
// often a few frames longer). Sounds on audio tracks keep their length: see keepSounds.
// `part` (optional) is the part of the footage the re-timed file was made from, when it is not the whole clip.
function speedClip(s,clipId,item,preset,mapTime,part){const c=clipAt(s,clipId),from=c.speed?.source||{asset:c.asset,start:c.start,end:c.end,name:c.name},src=part?{...from,start:part.start,end:part.end}:from,Dur=src.end-src.start;
 if(!(s.assets||[]).some(x=>x.id===item.id))s.assets.push(clone(item));const baseKf=c.speed?c.speed.keyframes:c.keyframes,masks0=sourceMasks(c),map=t=>mapTime(preset,Dur,t-src.start);
 const fps=Number(s.fps)||30,sp=speedOf(s),fr=sp/fps,file=Number(item.duration)||0,want=preset.kind==='constant'&&preset.value>0?Dur/preset.value:file;
 let len=Math.max(fr,Math.round(want/fr)*fr);if(file>0&&len>file+1e-6)len=Math.max(fr,Math.floor(file/fr+1e-6)*fr);if(file>0)len=Math.min(len,file);
 const sounds=keepSounds(s,c,()=>retimed(s,()=>{c.asset=item.id;c.start=0;c.end=len;c.limit=item.duration;c.name=src.name+' · '+(preset.kind==='keys'?'Speed ramp':preset.value+'×');c.speed={preset,source:src,keyframes:baseKf};if(baseKf)c.keyframes=K.mapTimes(baseKf,map);else delete c.keyframes;putMasks(c,masks0,map);delete c.headLock;delete c.motion;if(!item.hasAudio)delete c.muted;}));
 return{clip_id:c.id,speed:preset.kind==='keys'?'ramp':preset.value,length:round((c.end-c.start)/sp),...sounds};}
function normalSpeed(s,clipId){const c=clipAt(s,clipId);if(!c.speed)return{clip_id:c.id,speed:1};const masks0=sourceMasks(c),src=c.speed.source,as=(s.assets||[]).find(x=>x.id===src.asset);
 const sounds=keepSounds(s,c,()=>retimed(s,()=>{c.asset=src.asset;c.start=src.start;c.end=src.end;c.limit=as?.duration||src.end;c.name=src.name;if('keyframes' in c.speed){if(c.speed.keyframes)c.keyframes=c.speed.keyframes;else delete c.keyframes;}putMasks(c,masks0);delete c.speed;}));return{clip_id:c.id,speed:1,length:round((c.end-c.start)/speedOf(s)),...sounds};}
// A change of speed makes clip `c`, and so the video, shorter or longer. A sound on an audio track (music, an
// effect) is never cut shorter for good by that. One that starts before the clip stays where it is; one that starts
// during it keeps its place in the action; one that starts after it moves with its footage. Each keeps its own
// length, is only held back at the end of the video, and gets the rest back when the video grows again (bedLength
// remembers the full length). The project music and narration start where they did. Sounds that belong to footage (a
// clip's detached sound) follow their footage as before. The answer lists every sound that moved or changed length.
function keepSounds(s,c,change){
 const sp=speedOf(s),own=x=>!x.detachedFrom&&!x.linkOverlay,before=new Map((s.audioClips||[]).filter(own).map(x=>[x.id,{start:x.start,end:x.end,full:Math.max(x.end-x.start,Number(x.bedLength)||0)}]));
 const at=startOf(s,c),old=c.end-c.start,beds=['music','voiceover'].map(k=>[k,s[k]?.start]);
 change();const now=c.end-c.start,total=D.length(s),out=[],place=t=>t<at+EPS?t:t<at+old-EPS?at+(t-at)*now/old:t+now-old;
 for(const [k,st] of beds)if(s[k]&&Number.isFinite(st)&&Math.abs((s[k].start||0)-place(st))>EPS){const d=place(st)-(s[k].start||0);s[k]={...s[k],start:place(st),...(Number.isFinite(s[k].end)?{end:s[k].end+d}:{})};}
 for(const x of s.audioClips||[]){const b=before.get(x.id);if(!b||!own(x))continue;
  x.start=Math.min(place(b.start),Math.max(0,total-.05));x.end=Math.max(x.start+.05,Math.min(x.start+b.full,total));if(x.end-x.start<b.full-1e-6)x.bedLength=b.full;else delete x.bedLength;
  const moved=Math.abs(x.start-b.start)>1e-6,was=b.end-b.start,now=x.end-x.start;if(!moved&&Math.abs(was-now)<=1e-6)continue;
  out.push({audio_id:x.id,name:x.name,start:round(x.start/sp),end:round(x.end/sp),was:[round(b.start/sp),round(b.end/sp)],why:(moved?(b.start<at+old-EPS?'it starts during the clip whose speed changed, so it keeps its place in the action':'it starts after the clip whose speed changed, so it moved with the footage it was on'):'')+(moved&&Math.abs(was-now)>1e-6?'; ':'')+(now<was-1e-6?'the video now ends at '+round(total/sp)+' s, so the sound stops there (its full '+round(b.full/sp)+' s come back if the video gets longer)':now>was+1e-6?'the video is longer again, so the sound got back the length it had lost':'')});}
 return out.length?{sound_changes:out}:{};
}
// 0.16.1 (M4): the whole main track from a shot list in one call. Each shot names its footage and where it starts in
// the file, and its length in seconds, frames (at fps) or beats (needs find_beats; a shot in beats runs from the beat
// it starts on to the beat `beats` later). replace (default true) swaps the main track; otherwise the shots are added
// at the end. Clips point into the footage: no new files are made.
function buildTimeline(s,a){const shots=Array.isArray(a.shots)?a.shots:[];if(!shots.length)fail('Give at least one shot.');if(shots.length>D.MAX_CLIPS)fail('1,000 shots at most.');
 const fps=has(a,'fps')?num(a.fps,1,120,'fps'):30,sp=speedOf(s),line=(s.beats?beatLine(s,true):[]).map(b=>b.t);
 // Cuts sit on the whole frame nearest to the running total of the lengths asked for (`exact`), so rounding to frames
 // never adds up: every cut stays within half a frame of where it was asked for, however many shots come before it.
 const keepOld=a.replace===false,made=[],at0=keepOld?real(s).reduce((n,c)=>n+c.end-c.start,0):0,snap=x=>Math.round(x*fps/sp+1e-9)/fps*sp;let t=at0,exact=at0;
 for(const [i,sh] of shots.entries()){const asset=assetAt(s,sh.asset_id);if(asset.kind==='audio')fail(`shots[${i}]: that is an audio file.`);
  let len=null;if(has(sh,'seconds'))len=num(sh.seconds,.04,600,`shots[${i}].seconds`)*sp;else if(has(sh,'frames'))len=num(sh.frames,1,36000,`shots[${i}].frames`)/fps*sp;
  else if(has(sh,'beats')){if(!line.length)fail('Lengths in beats need the beats: call find_beats first.');const n=Math.round(num(sh.beats,1,256,`shots[${i}].beats`));let k=line.findIndex(b=>b>=exact-1e-3);if(k<0)fail(`shots[${i}]: the music has no more beats at ${round(t/sp)} s.`);const end=line[Math.min(line.length-1,k+n)];if(!(end>exact))fail(`shots[${i}]: not enough beats left after ${round(t/sp)} s.`);len=end-exact;}
  else if(has(sh,'source_end')&&asset.kind!=='image')len=num(sh.source_end,0,asset.duration||0,`shots[${i}].source_end`)-(+sh.source_start||0);
  else fail(`shots[${i}]: give seconds, frames, beats or source_end.`);
  const asked=len;exact+=asked;len=snap(exact)-t;if(len<D.MIN_PIECE-1e-6)fail(`shots[${i}] is shorter than ${D.MIN_PIECE} s.`);
  const limit=asset.kind==='image'?3600:asset.duration||0,from=asset.kind==='image'?0:has(sh,'source_start')?num(sh.source_start,0,limit,`shots[${i}].source_start`):0;
  if(asset.kind!=='image'&&from+asked>limit+1e-3)fail(`shots[${i}]: ${asset.name} is ${round(limit)} s long, so ${round(asked/sp)} s from ${from} s does not fit.`);
  if(asset.kind!=='image'&&from+len>limit)len=limit-from;
  const c={id:uuid(),asset:asset.id,name:asset.name,kind:asset.kind,start:from,end:from+len,limit};
  if(has(sh,'transition')&&i+(keepOld?1:0)>0){if(!TRANSITIONS.includes(sh.transition))fail(`shots[${i}].transition must be one of: ${TRANSITIONS.join(', ')}.`);if(sh.transition!=='cut')c.transitionIn={type:sh.transition,duration:.4};}
  made.push(c);t+=len;}
 if(keepOld){if(real(s).length+made.length>D.MAX_CLIPS)fail('A project can hold 1,000 clips at most.');retimed(s,()=>{s.clips=[...real(s),...made];});}
 else{s.clips=made;}
 return{clip_ids:made.map(c=>c.id),clips:made.length,duration:round(D.duration(s)),replaced:!keepOld};}
// 0.16.1 (M16): caption timing: move a line's start and end, or shift every line by some seconds (footage time).
function captionTiming(s,a){if(!(s.transcript||[]).length)fail('There is no transcript yet. Turn captions on first.');let n=0;
 const move=(l,d)=>{l.start=round(l.start+d);l.end=round(l.end+d);if(Array.isArray(l.words))for(const w of l.words){w.start=round(w.start+d);w.end=round(w.end+d);}};
 if(has(a,'shift')){const d=num(a.shift,-10,10,'shift');for(const l of s.transcript){move(l,d);n++;}}
 for(const [i,ch] of (a.lines||[]).entries()){const l=s.transcript[Math.round(num(ch.line,1,s.transcript.length,`lines[${i}].line`))-1];
  if(has(ch,'shift'))move(l,num(ch.shift,-10,10,`lines[${i}].shift`));
  const st=has(ch,'start')?num(ch.start,0,1e5,`lines[${i}].start`):l.start,en=has(ch,'end')?num(ch.end,0,1e5,`lines[${i}].end`):l.end;if(en-st<.1)fail(`lines[${i}]: a caption needs at least 0.1 s.`);
  if(Array.isArray(l.words)&&l.words.length&&(st!==l.start||en!==l.end)){const k=(en-st)/((l.end-l.start)||1);for(const w of l.words){w.start=round(st+(w.start-l.start)*k);w.end=round(st+(w.end-l.start)*k);}}
  l.start=round(st);l.end=round(en);n++;}
 if(!n)fail('Give shift or lines.');return{lines_changed:n};}
// 0.16.1 (I3): clips an edit made or changed get a length of whole frames, so lengths rounded elsewhere don't add up
// to a drift over a reel. Clips the edit left alone are not touched.
function snapFrames(before,s,fps){fps=Number(fps)>0?Number(fps):30;const sp=speedOf(s),old=new Map(real(before).map(c=>[c.id,c]));
 const todo=real(s).filter(c=>{const o=old.get(c.id);return !o||Math.abs(o.start-c.start)>1e-9||Math.abs(o.end-c.end)>1e-9;});if(!todo.length)return 0;
 let n=0;retimed(s,()=>{for(const c of todo){const f=(c.end-c.start)/sp*fps,k=Math.round(f);if(Math.abs(f-k)<1e-6||k<1)continue;let end=c.start+k/fps*sp;const lim=Number.isFinite(c.limit)?c.limit:Infinity;if(end>lim+1e-9)end=c.start+Math.floor(f)/fps*sp;if(end-c.start>1e-6){c.end=end;n++;}}});return n;}
// 0.16.1 (M14): keyframes on a video layer (x, y, scale, opacity). Time is seconds from the start of the layer on
// the timeline; stored in the layer's own clock as the editor does (keyframes-v17 layerTime).
function setLayerKeyframes(s,a){const o=overlayAt(s,a.layer_id),sp=speedOf(s),P=K.LAYER_PROPS;if(!P.includes(a.property))fail('property must be one of: '+P.join(', ')+'.');
 if(!Array.isArray(a.keys)||!a.keys.length)fail('Give at least one key.');const lim={x:[0,100],y:[0,100],scale:[8,100],opacity:[0,100]}[a.property];
 for(const k of a.keys){const ease=k.ease||'smooth';if(!K.EASE_NAMES[ease])fail('ease must be one of: '+Object.keys(K.EASE_NAMES).join(', ')+'.');
  const c=K.layerClip(o),t=(+o.sourceIn||0)+num(k.time,0,(o.end-o.start)/sp,'keys.time')*sp;o.keyframes=K.setKey(c,a.property,t,num(k.value,lim[0],lim[1],'keys.value'),ease);if(!o.keyframes)delete o.keyframes;}
 return{layer_id:o.id,property:a.property,keys:a.keys.length};}
// Splits the clip under a timeline time into two. Nothing moves.
function split(s,time,fps){
 /* 0.21: the cut lands on a frame of the clip, so the frame snap that follows every edit does not move it (that left a
    hair of a gap which cut every title over the split in two) */
 fps=Number(fps)>0?Number(fps):30;const sp=speedOf(s);let t=num(time,0,1e5,'time')*sp,at=0;
 for(const [i,c] of real(s).entries()){
  const size=c.end-c.start;
  if(t>at+EPS&&t<at+size-EPS){
   {const k=Math.round((t-at)/sp*fps);if(k>=1&&k/fps*sp<size-EPS)t=at+k/fps*sp;}
   const cut=c.start+(t-at);if(cut-c.start<.05||c.end-cut<.05)fail('That is too close to the edge of a clip to split there.');
   const second={...clone(c),id:uuid(),start:cut};delete second.transitionIn;delete second.keyframes;
   const first=c;first.end=cut;const list=real(s);list.splice(i+1,0,second);s.clips=list;
   return{clip_ids:[first.id,second.id],at:round(t/sp)};
  }
  at+=size;
 }
 fail('There is no clip under that time to split (a split on a cut between two clips changes nothing).');
}
function deleteClips(s,ids){
 const set=new Set(ids);for(const id of set)clipAt(s,id);
 if(real(s).every(c=>set.has(c.id)))fail('That would remove every clip. Leave at least one.');
 retimed(s,()=>{s.clips=real(s).filter(c=>!set.has(c.id));});
 if(s.clips[0]?.transitionIn)delete s.clips[0].transitionIn;
 return{removed:[...set],clips:s.clips.length};
}
// Puts a part of a media file on the main track. position: 0 is first; leave it out to add at the end.
function insertClip(s,a){
 const asset=assetAt(s,a.asset_id);if(asset.kind==='audio')fail('That is an audio file. Use add_audio_clip for sound.');
 if(real(s).length>=1000)fail('A project can hold 1,000 clips at most.');
 const len=asset.kind==='image'?(has(a,'duration')?num(a.duration,.25,600,'duration'):3):asset.duration||0;
 const from=asset.kind==='image'?0:has(a,'source_start')?num(a.source_start,0,len,'source_start'):0,
  to=asset.kind==='image'?len:has(a,'source_end')?num(a.source_end,0,len,'source_end'):len;
 if(to-from<D.MIN_PIECE)fail(`The part must be at least ${D.MIN_PIECE} s long.`);
 const c={id:uuid(),asset:asset.id,name:asset.name,kind:asset.kind,start:from,end:to,limit:asset.kind==='image'?3600:len};
 let pos=real(s).length;if(has(a,'after_clip_id'))pos=real(s).indexOf(clipAt(s,a.after_clip_id))+1;else if(has(a,'position'))pos=Math.round(num(a.position,0,real(s).length,'position'));
 retimed(s,()=>{const list=real(s);list.splice(pos,0,c);s.clips=list;});
 if(s.clips[0]?.transitionIn)delete s.clips[0].transitionIn;
 return{clip_id:c.id,position:pos,start:round(startOf(s,c)/speedOf(s)),end:round((startOf(s,c)+to-from)/speedOf(s))};
}
// Keyframes on a clip: time is seconds from the start of that clip on the timeline.
function setKeyframes(s,a){
 const c=clipAt(s,a.clip_id),sp=speedOf(s);if(!K.PROPS.includes(a.property))fail('property must be one of: '+K.PROPS.join(', ')+'.');
 if(!Array.isArray(a.keys)||!a.keys.length)fail('Give at least one key.');
 for(const k of a.keys){const ease=k.ease||'smooth';if(!K.EASE_NAMES[ease])fail('ease must be one of: '+Object.keys(K.EASE_NAMES).join(', ')+'.');const [lo,hi]=K.LIMITS[a.property];
  // keyframe times are source seconds of the clip's media
  c.keyframes=K.setKey(c,a.property,c.start+num(k.time,0,(c.end-c.start)/sp,'keys.time')*sp,num(k.value,lo,hi,'keys.value'),ease);if(!c.keyframes)delete c.keyframes;}
 return{clip_id:c.id,property:a.property,keys:K.times(c,a.property).length};
}
function clearKeyframes(s,id){const c=clipAt(s,id);if(K.animated?.(c))c.transform={...K.DEFAULTS,...(c.transform||{}),...K.userTransformAt(c,c.start)};delete c.keyframes;return{clip_id:c.id};}

// ---- text and titles
const ELEMENT_FIELDS={text:'text',subtitle:'subtitle',label:'kicker',font:'font',subtitle_font:'subFont',align:'align',animation:'animation',legibility:'legibility'};
function styleElement(s,e,a){
 const changed=[],sp=speedOf(s);
 for(const [k,f] of Object.entries(ELEMENT_FIELDS))if(has(a,k)){
  let v=String(a[k]);
  if(k==='align'&&!['left','center','right'].includes(v))fail('align must be left, center or right.');
  if(k==='animation'&&!ANIMATIONS().includes(v))fail('animation must be one of: '+ANIMATIONS().join(', ')+'.');
  if(k==='legibility'&&!LEGIBILITY().includes(v))fail('legibility must be one of: '+LEGIBILITY().join(', ')+'.');
  if(k==='font'&&!v.trim())fail('font cannot be empty.');
  if(k==='subtitle_font'&&!v.trim()){if(e.subFont!==undefined){delete e.subFont;changed.push(k);}continue;}
  e[f]=k==='text'||k==='subtitle'||k==='label'?v.slice(0,400):v.slice(0,80);changed.push(k);
 }
 for(const [k,f,lo,hi] of [['size','size',6,200],['weight','weight',100,900],['x','x',0,100],['y','y',0,100],['width','width',5,100],['animation_speed','animationSpeed',.25,4]])if(has(a,k)){e[f]=num(a[k],lo,hi,k);changed.push(k);}
 for(const [k,f] of [['color','colour'],['accent','accent']])if(has(a,k)){if(!/^#[0-9a-fA-F]{6}$/.test(a[k]))fail(k+' must look like #ff3366.');e[f]=a[k];changed.push(k);}
 if(has(a,'background')){if(a.background!=='transparent'&&!/^#[0-9a-fA-F]{6}$/.test(a.background))fail('background must be "transparent" or look like #000000.');e.background=a.background;changed.push('background');}
 if(has(a,'uppercase')){e.upper=!!a.uppercase;changed.push('uppercase');}
 if(has(a,'animate_out')){e.animateOut=!!a.animate_out;changed.push('animate_out');}
 if(has(a,'start')||has(a,'end')){const total=D.duration(s),st=has(a,'start')?tnum(a.start,total,'start'):e.start/sp,en=has(a,'end')?num(a.end,0,total+.05,'end'):e.end/sp;if(en-st<.3)fail('Text needs at least 0.3 s on screen.');e.start=st*sp;e.end=Math.min(total,en)*sp;changed.push('timing');}
 return changed;
}
function addText(s,a){
 if(!real(s).length)fail('This project has no footage yet. Add media first.');
 const sp=speedOf(s),total=D.duration(s),st=tnum(a.start,total,'start'),en=has(a,'end')?num(a.end,0,total+.05,'end'):Math.min(total,st+3);
 if(en-st<.3)fail('Text needs at least 0.3 s on screen.');
 const e=T.create(a.preset||'x-text',st*sp,Math.min(total,en)*sp,s.ratio,{});if(!e)fail(`There is no preset called "${a.preset}". Use list_presets.`);
 styleElement(s,e,{...a,start:undefined,end:undefined});s.elements=s.elements||[];if(s.elements.length>=D.MAX_ELEMENTS)fail('A project can hold 500 titles and graphics at most.');s.elements.push(e);
 return{element_id:e.id};
}
function updateElements(s,list){
 if(!Array.isArray(list)||!list.length)fail('Give at least one change.');
 const out=[];for(const a of list){const e=elementAt(s,a.element_id),changed=styleElement(s,e,a);if(!changed.length)fail(`Nothing to change for "${a.element_id}".`);out.push({element_id:e.id,changed});}
 return{updated:out};
}

// ---- audio clips
/* 0.21: the exact words of a voice recording made elsewhere. Captions then use these words, timed by what is heard. */
function voiceScript(s,asset,a){if(!has(a,'script'))return;const t=String(a.script||'').trim().slice(0,20000);if(t)asset.script=t;else delete asset.script;s.transcript=(s.transcript||[]).filter(l=>l.asset!==asset.id);}
function addAudioClip(s,a){
 const asset=assetAt(s,a.asset_id);if(!['audio','video'].includes(asset.kind))fail('That media has no sound.');
 voiceScript(s,asset,a);
 const sp=speedOf(s),total=D.duration(s),st=tnum(a.start??0,total,'start'),dur=asset.duration||0,from=has(a,'source_in')?num(a.source_in,0,dur,'source_in'):0;
 let len=has(a,'duration')?Math.min(dur-from,num(a.duration,.1,dur-from+.02,'duration')):dur-from;const asked=len*sp;len=Math.min(asked,(total-st)*sp);
 if(len<.1)fail('There is no room for that sound before the end of the video.');
 const role=a.role||'sfx';if(!['music','voice','sfx'].includes(role))fail('role must be music, voice or sfx.');
 const x={id:'a'+uuid(),asset:asset.id,name:asset.name,start:st*sp,end:st*sp+len,sourceIn:from,volume:has(a,'volume')?num(a.volume,0,200,'volume'):100,...(role==='sfx'?{sfx:true}:{role})};
 if(len<asked-1e-6)x.bedLength=asked; // cut short by the end of the video: the rest comes back if the video gets longer (keepBeds)
 for(const [k,f] of [['fade_in','fadeIn'],['fade_out','fadeOut']])if(has(a,k))x[f]=num(a[k],0,10,k);
 s.audioClips=s.audioClips||[];if(s.audioClips.length>=1000)fail('1,000 sounds at most.');s.audioClips.push(x);
 return{audio_id:x.id,start:round(x.start/sp),end:round(x.end/sp),role};
}
function setAudioClip(s,a){
 const list=s.audioClips||[],x=list.find(y=>y.id===a.audio_id);if(!x)fail(`There is no audio clip with id "${a.audio_id}".`);
 if(a.remove){s.audioClips=list.filter(y=>y!==x);return{removed:x.id};}
 if(has(a,'script'))voiceScript(s,assetAt(s,x.asset),a);
 const sp=speedOf(s),total=D.duration(s);
 if(has(a,'volume'))x.volume=num(a.volume,0,200,'volume');
 for(const [k,f] of [['fade_in','fadeIn'],['fade_out','fadeOut']])if(has(a,k))x[f]=num(a[k],0,10,k);
 if(has(a,'source_in'))x.sourceIn=num(a.source_in,0,assetAt(s,x.asset).duration||0,'source_in');
 if(has(a,'start')||has(a,'end')){const len=x.end-x.start,st=has(a,'start')?tnum(a.start,total,'start')*sp:x.start,en=has(a,'end')?num(a.end,0,total+.05,'end')*sp:st+len;if(en-st<.1)fail('A sound needs at least 0.1 s.');x.start=st;x.end=Math.min(total*sp,en);delete x.bedLength;}
 // role decides what set_mix treats the sound as: music (music_volume, duck_music), voice or sfx
 if(has(a,'role')){if(!['music','voice','sfx'].includes(a.role))fail('role must be music, voice or sfx.');if(a.role==='sfx'){x.sfx=true;delete x.role;}else{delete x.sfx;x.role=a.role;}}
 return{audio_id:x.id,role:x.sfx?'sfx':x.role||'audio'};
}

// 0.19: after any edit that made the video shorter or longer. A sound of its own on an audio track (music, an
// effect) that the end of the video cut short keeps its full length in bedLength, and gets it back, as far as the
// video goes, when the video grows again, as long as it still ends with the video. Returns what changed, for the answer.
function keepBeds(before,s){
 const sp=speedOf(s),total=D.length(s),was=D.length(before),out=[];if(Math.abs(total-was)<=EPS)return out;
 const old=new Map((before.audioClips||[]).map(x=>[x.id,x]));
 for(const x of s.audioClips||[]){const o=old.get(x.id);if(!o||x.detachedFrom||x.linkOverlay)continue;const full=Math.max(o.end-o.start,Number(o.bedLength)||0),len=x.end-x.start;
  if(total<was&&len<o.end-o.start-1e-6&&Math.abs(x.end-total)<1e-6){x.bedLength=full;out.push({audio_id:x.id,name:x.name,start:round(x.start/sp),end:round(x.end/sp),was:[round(o.start/sp),round(o.end/sp)],why:'the video now ends at '+round(total/sp)+' s, so the sound stops there (its full '+round(full/sp)+' s come back if the video gets longer)'});}
  else if(total>was&&x.bedLength&&Math.abs(o.end-was)<1e-3&&len<x.bedLength-1e-6){const end=Math.min(x.start+x.bedLength,total);if(end>x.end+1e-6){x.end=end;if(x.end-x.start>=x.bedLength-1e-6)delete x.bedLength;out.push({audio_id:x.id,name:x.name,start:round(x.start/sp),end:round(x.end/sp),was:[round(o.start/sp),round(o.end/sp)],why:'the video is longer again, so the sound got back length it had lost'});}}}
 return out;
}
// ---- beats
// s.beats = {source:{type:'audioClip'|'music',id}, bpm, times:[seconds in the file], downbeats:[...]}. Beats on the
// timeline follow where that sound sits, so moving the sound moves its beats.
function beatSource(s){const b=s.beats;if(!b)return null;if(b.source?.type==='music')return s.music&&s.music.asset===b.asset?{start:0,sourceIn:Number(s.music.offset)||0,end:Infinity,k:1}:null;const x=(s.audioClips||[]).find(y=>y.id===b.source?.id);return x?{start:x.start,sourceIn:x.sourceIn||0,end:x.end,k:Math.max(.25,Math.min(4,+x.speed||1))}:null;}
function beatLine(s,all){
 const b=s.beats,src=beatSource(s);if(!b||!src)return[];const down=new Set((b.downbeats||[]).map(t=>Math.round(t*1000))),total=all?Infinity:D.length(s),out=[];
 for(const t of b.times||[]){const at=src.start+(t-src.sourceIn)/src.k;if(at<src.start-EPS||!all&&at>Math.min(src.end,total)+EPS)continue;out.push({t:at,down:down.has(Math.round(t*1000))});}
 return out;
}
function setBeats(s,source,found){
 if(!found?.beats?.length)fail('No beat was found in that sound.');
 const asset=source.type==='music'?s.music?.asset:(s.audioClips||[]).find(x=>x.id===source.id)?.asset;if(!asset)fail('That sound is not in the project.');
 s.beats={source:{type:source.type,...(source.id?{id:source.id}:{})},asset,bpm:found.bpm,times:found.beats,downbeats:found.downbeats||[]};
 return{bpm:found.bpm,beats_on_timeline:beatLine(s).length};
}
// Moves each cut between clips on the main track to a beat. every: clips last this many beats ("every") or each
// cut goes to the nearest beat ("nearest"). A clip only grows as far as its media allows; the sound the beats come
// from stays where it is.
function cutToBeats(s,a={}){
 const line=beatLine(s).map(b=>b.t);if(line.length<2)fail('Find the beats of a sound first (there are none on the timeline yet).');
 const every=Math.max(1,Math.min(16,Math.round(Number(a.every)||1))),mode=a.mode==='nearest'?'nearest':'every',src=s.beats.source;
 const keep=src.type==='audioClip'?clone((s.audioClips||[]).find(x=>x.id===src.id)):null;
 const clips=real(s);if(clips.length<2&&mode==='nearest')fail('There is only one clip, so there is no cut to move.');
 const before=clone(clips);let at=0,moved=0;
 const next=t=>line.findIndex(b=>b>t+EPS);
 /* 0.20: keep_fixed (or the beat lock's fixed clips): those clips keep their length and their place on the timeline, so
    the cut just before each one stays where it was and the clip before it takes up the difference */
 const fixedIds=Array.isArray(a.keep_fixed)?a.keep_fixed:(s.beatLockV20?.fixed||[]).filter(id=>clips.some(c=>c.id===id));for(const id of fixedIds)if(!clips.some(c=>c.id===id))fail(`There is no clip with id "${id}" to keep fixed.`);
 const fixed=new Set(fixedIds),cutAt=[];{let t=0;for(const c of clips){t+=c.end-c.start;cutAt.push(t);}}const missed=[],unsnapped=[];
 for(const [i,c] of clips.entries()){
  const len=c.end-c.start,limit=c.kind==='image'?3600:(Number.isFinite(c.limit)?c.limit:c.end),room=limit-c.start;let target=null;
  if(i===clips.length-1&&mode==='nearest')break;
  if(mode==='every'){
   let j=next(at+D.MIN_PIECE-EPS);if(j<0)break;
   // the first clip ends on a beat counted from the first beat, later clips last `every` beats
   const first=line.findIndex(b=>b>=at-EPS);let k=(i===0?Math.max(j,every-1+Math.max(0,first)):first+every);
   while(k>=0&&k<line.length&&line[k]-at>room+EPS)k-=1;
   if(k<0||k>=line.length){if(i===clips.length-1)break;k=Math.min(line.length-1,k);} 
   if(k>=0&&line[k]-at>=D.MIN_PIECE-EPS)target=line[k];
  }else{
   const end=at+len;let best=null;for(const b of line)if(b-at>=D.MIN_PIECE&&b-at<=room+EPS&&(best===null||Math.abs(b-end)<Math.abs(best-end)))best=b;target=best;
   /* 0.20 (beat lock): strict leaves a cut where it is when its nearest beat is out of reach of the footage */if(a.strict&&best!==null){const near=line.reduce((m,b)=>Math.abs(b-end)<Math.abs(m-end)?b:m,line[0]);if(Math.abs(near-best)>EPS){target=null;unsnapped.push(c.id);}}
  }
  if(fixed.has(c.id))target=null;else if(i<clips.length-1&&fixed.has(clips[i+1].id)){const pin=cutAt[i];if(pin-at>=D.MIN_PIECE-EPS&&pin-at<=room+EPS)target=pin;else{target=null;missed.push(clips[i+1].id);}}
  if(target!==null&&Math.abs(target-at-len)>EPS){c.end=c.start+(target-at);moved++;}
  at+=c.end-c.start;
 }
 s.clips=clips;R.retime(before,s);
 if(keep){const x=s.audioClips.find(y=>y.id===keep.id);if(x)Object.assign(x,{start:keep.start,end:keep.end,sourceIn:keep.sourceIn});}
 const total=D.length(s);for(const e of s.elements||[]){if(e.end>total)e.end=total;}
 return{cuts_moved:moved,bpm:s.beats.bpm,every,mode,duration:round(total/speedOf(s)),...(fixed.size?{kept_fixed:[...fixed]}:{}),...(unsnapped.length?{not_on_beat:unsnapped}:{}),...(missed.length?{fixed_moved:missed,note:'The clip before '+(missed.length>1?'these fixed clips':'this fixed clip')+' has too little footage (or would be too short) to keep it in place, so it moved with the cuts before it.'}:{})};
}

// ---- reading
// detail: "brief" (ids and times only), "normal" (the v13 summary) or "full" (every setting, for editing).
function read(s,project,detail='normal'){
 const base=D.summary(s,project),sp=speedOf(s);
 if(detail==='brief')return{...(base.project_id?{project_id:base.project_id,name:base.name}:{}),canvas:base.canvas,duration:base.duration,clips:base.clips.map(c=>[c.id,c.start,c.end]),titles:base.titles.map(t=>[t.id,t.text??t.icon,t.start,t.end]),audio:(s.audioClips||[]).map(x=>[x.id,x.name,round(x.start/sp),round(x.end/sp)]),columns:'[id, start, end] in timeline seconds'};
 if(detail!=='full')return base;
 const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined&&o[k]!==null&&o[k]!=='').map(k=>[k,o[k]]));
 const byId=new Map(real(s).map(c=>[c.id,c]));
 base.clips=base.clips.map(c=>{const x=byId.get(c.id);return{...c,...pick(x,['volume','muted','fadeIn','fadeOut','audioFadeIn','audioFadeOut','transform','crop','flip','look','adjustments','transitionIn','enhance','noise']),...(x.keyframes?{keyframes:x.keyframes}:{}),...(x.masks?.length?{masks:x.masks.map(MK().describe)}:{}),...(x.headLock?{head_lock:{...x.headLock.options,on:!x.motion?.off}}:{}),...(Number.isFinite(x.limit)?{source_length:round(x.limit)}:{})};});
 const els=new Map((s.elements||[]).map(e=>[e.id,e]));
 base.titles=base.titles.map(t=>({...t,...pick(els.get(t.id),['font','size','weight','align','upper','colour','background','accent','legibility','x','y','width','animation','animationSpeed','animateOut','kicker'])}));
 base.audio_clips=(s.audioClips||[]).map(x=>({id:x.id,name:x.name,asset_id:x.asset,start:round(x.start/sp),end:round(x.end/sp),source_in:round(x.sourceIn||0),volume:x.volume??100,role:x.sfx?'sfx':x.role||'audio',...pick(x,['fadeIn','fadeOut'])}));
 base.effects=(s.zooms||[]).map(z=>({id:z.id,type:z.mode==='fx'?z.fx:z.mode||'zoom',start:round(z.start/sp),end:round(z.end/sp),...pick(z,['intensity','x','y','strength'])}));
 base.overlays=(s.overlays||[]).map(o=>({id:o.id,name:o.name,asset_id:o.asset,start:round(o.start/sp),end:round(o.end/sp),...(o.masks?.length?{masks:o.masks.map(MK().describe)}:{})}));
 base.captions={...base.captions,...pick(s,['captionFont','captionSize','captionColour','captionBackground'])};
 base.units={times:'timeline seconds',x_y:'percent of the frame, 50 is the centre',size:'percent-based text size',transform:'x/y offset percent, scale percent (100 = fit), rotation degrees, opacity percent'};
 return base;
}
// Problems an assistant (or a person) would want to fix before rendering.
function problems(s,platform){
 const out=[],sp=speedOf(s),total=D.duration(s),add=(severity,what,id)=>out.push({severity,problem:what,...(id?{id}:{})});
 if(!real(s).length)add('error','The project has no footage.');
 for(const c of real(s)){const a=(s.assets||[]).find(x=>x.id===c.asset);if(!a)add('error','A clip uses media that is missing.',c.id);else if(!a.url&&!a.path)add('error','"'+a.name+'" is not linked to a file.',c.id);{const fr=(c.end-c.start)/sp*(Number(s.fps)||30);if(fr<3-1e-6&&fr>=1-1e-6)add('warning','A clip is only '+Math.max(1,Math.round(fr))+' frame'+(Math.round(fr)>1?'s':'')+' long ('+round((c.end-c.start)/sp)+' s): a sliver that flashes by. Delete it (delete_clips) or trim its neighbour over it.',c.id);else if(c.end-c.start<.3*sp)add('warning','A clip is shorter than 0.3 s and will flash by.',c.id);}
  if(a&&a.kind!=='audio'){const e=emptyFrame(s,c),t=c.transform||{};if(e.hidden)add('error','Nothing of this clip shows in the frame: it is moved, scaled or cropped out of it (x '+round(t.x||0)+', y '+round(t.y||0)+', scale '+round(t.scale??100)+'), so the frame is black. Set x and y back to 0 or use focus_x / focus_y in set_clip.',c.id);else if(e.empty>.02)add('warning','About '+Math.round(e.empty*100)+'% of the frame is empty (black) during this clip: the picture is moved, turned or made smaller (x '+round(t.x||0)+', y '+round(t.y||0)+', scale '+round(t.scale??100)+', rotation '+round(t.rotation||0)+'). Raise scale or move it less.',c.id);else if(e.edge)add('warning','A black edge shows while this clip moves (about '+Math.max(1,Math.round(e.edge*100))+'% of the frame). Raise scale or move it less.',c.id);}if(c.volume===0||c.muted)add('info','This clip is silent.',c.id);}
 if(s.fit!=='cover'&&(s.fitBackground||'black')==='black'){const bars=real(s).filter(c=>{const a=(s.assets||[]).find(x=>x.id===c.asset);if(!a||a.kind==='audio'||!a.width||!a.height)return false;const e=emptyFrame(s,c);return !e.hidden&&e.empty<=.02&&e.covered<.9;});
  if(bars.length)add('warning',bars.length+(bars.length===1?' clip leaves':' clips leave')+' black bars: the footage is not the shape of the frame ('+bars.slice(0,4).map(c=>'"'+c.name+'"').join(', ')+(bars.length>4?' and more':'')+'). Fill the frame with set_canvas fit "fill", raise scale on those clips, or use auto_reframe.',bars.slice(0,40).map(c=>c.id).join(','));}
 const els=(s.elements||[]).filter(e=>!e.shape22&&!e.graphic24&&!e.sim26);
 for(const e of s.elements||[])if((e.shape22||e.graphic24||e.sim26)&&e.end/sp>total+.05)add('error',(e.sim26?'A film layer':e.graphic24?'A graphic':'A shape')+' runs past the end of the video.',e.id);
 for(const e of els){
  {const t=e.engine==='v11'&&e.templateId!=='x-text'?T.preset(e.templateId):null,left=t?['text','subtitle','kicker'].filter(k=>String(e[k]||'').length>2&&e[k]===t[k]):[];if(left.length)add('warning','A title still shows sample words: '+left.map(k=>'"'+e[k]+'"').join(', ')+'. Write your own or clear them with update_elements.',e.id);}
  if(e.kind==='title'&&!String(e.text||'').trim())add('warning','A title has no text.',e.id);
  if(e.end/sp>total+.05)add('error','A title runs past the end of the video.',e.id);
  const half=(e.width||0)/2;if(e.x-half<-1||e.x+half>101)add('warning','A title is partly outside the frame (x '+round(e.x)+', width '+round(e.width)+').',e.id);
  if(e.y<4||e.y>96)add('warning','A title sits at the very edge of the frame (y '+round(e.y)+').',e.id);
  if(e.end-e.start<.8*sp&&e.kind==='title'&&String(e.text||'').split(/\s+/).length>3)add('warning','A title is on screen too briefly to read.',e.id);
 }
 for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(a.start<b.end-EPS&&b.start<a.end-EPS&&Math.abs(a.x-b.x)<15&&Math.abs(a.y-b.y)<8)add('warning','Two titles overlap on screen at the same time.',a.id+','+b.id);}
 if(s.captions)for(const e of els)if(Number.isFinite(s.captionY)?Math.abs(e.y-(s.captionY-4))<7:e.y>70&&(s.captionPosition||'bottom')==='bottom')add('warning','A title sits where the captions are.',e.id);
 if(s.captions&&!(s.transcript||[]).length)add('error','Captions are on but there is no transcript.');
 for(const x of s.audioClips||[])if(x.end/sp>total+.05)add('info','A sound runs past the end of the video and will be cut.',x.id);
 for(const c of real(s))if(c.transitionIn&&real(s)[0]===c)add('warning','The first clip has a transition but nothing before it.',c.id);
 // 0.16.1 (M9): more checks that need no pictures
 const fps=Number(s.fps)||30;
 for(const c of real(s))if(c.end-c.start<1/fps-1e-6)add('error','A clip is shorter than one frame ('+round(c.end-c.start)+' s). Export drops it; delete it or make it longer.',c.id);
 {const all=s.clips||[];for(const [i,c] of all.entries())if(c.asset==='blank'&&i>0&&i<all.length-1)add('warning','There is a '+round((c.end-c.start)/sp)+' s gap (black) between clips.',c.id);}
 if(s.beats){const line=beatLine(s).map(b=>b.t);if(line.length>1){let at=0,off=0,first=null;const step=(line[line.length-1]-line[0])/(line.length-1);
  for(const c of real(s).slice(0,-1)){at+=c.end-c.start;if(at<line[0]-EPS||at>line[line.length-1]+EPS)continue;const d=Math.min(...line.map(b=>Math.abs(b-at)));if(d>Math.min(.06,step/4)){off++;if(!first)first=round(at/sp);}}
  if(off)add('info',off+' cut'+(off>1?'s are':' is')+' off the beat (the first at '+first+' s). cut_to_beats moves them onto it.');}}
 for(const c of real(s))if((c.volume??100)>100&&!c.muted)add('warning','This clip\'s sound is raised to '+c.volume+'%; loud parts may clip (distort). Use even_loudness in set_mix instead.',c.id);
 for(const x of s.audioClips||[])if((x.volume??100)>150)add('warning','"'+x.name+'" is raised to '+x.volume+'%; it may clip.',x.id);
 const LIMITS={instagram:[180,'Instagram Reels'],shorts:[180,'YouTube Shorts'],tiktok:[600,'TikTok']};
 if(platform&&LIMITS[platform]&&total>LIMITS[platform][0])add('error','The video is '+round(total)+' s long; '+LIMITS[platform][1]+' takes at most '+LIMITS[platform][0]+' s.');
 if(platform)out.push(...safeProblems(s,platform));
 return{ok:!out.some(p=>p.severity==='error'),problems:out,duration:round(total)};
}
function options(){
 return{
  transitions:TRANSITIONS,looks:LOOKS,adjustments:{exposure:[-50,50],contrast:[-50,50],saturation:[-100,100],temperature:[-50,50],tint:[-100,100],highlights:[-100,100],shadows:[-100,100],vibrance:[-100,100],hsl:{bands:['red','orange','yellow','green','aqua','blue','purple','magenta'],range:[-100,100]}},
  clip_transform:{limits:K.LIMITS,defaults:K.DEFAULTS},keyframe_eases:Object.keys(K.EASE_NAMES),flip:['none','h','v'],crop:'l, r, t, b in percent, 0 to 45',
  text:{fonts:T.fonts.map(f=>f[0]),animations:ANIMATIONS(),legibility:LEGIBILITY(),align:['left','center','right'],size:[6,200],weight:[100,900]},
  audio_roles:['music','voice','sfx'],
  effects:{camera_moves:Object.keys(MOVES),filters:FILTERS,eases:EASES,strength:[0,100],x_y:'zoom point, percent'},masks:{types:['blur','cover'],blur_strength:[.3,6]},
  captions:{styles:CAPTION_STYLES,size:[12,28],words_per_line:[1,8],position:['bottom','middle','top']},overlays:{shapes:OVERLAY_SHAPES,corners:CORNERS,scale:[8,100],blend:BLENDS},green_screen:['green','blue','none']
 };
}

// ---- effects and camera moves (the editor's Effects layers, state.zooms with mode "fx")
// [editor id, ease in s, ease out s, ease style]; names are the ones an assistant uses.
const MOVES={zoom:['a-zoom',.6,.6,'smooth'],punch:['a-punch',.12,.15,'snappy'],bounce:['a-bounce',.45,.4,'bouncy'],'two-step':['a-steps',.15,.25,'snappy'],'zoom-blur':['a-blur',.25,.25,'snappy'],'slow-zoom-in':['a-slowin',0,.5,'smooth'],'slow-zoom-out':['a-slowout',.4,0,'smooth'],'zoom-out-back':['a-stepback',.5,.5,'smooth'],'pan-left':['a-panl',.4,.4,'smooth'],'pan-right':['a-panr',.4,.4,'smooth'],'drift-up':['a-panu',.4,.4,'smooth'],'tilt-left':['a-tiltl',.4,.4,'smooth'],'tilt-right':['a-tiltr',.4,.4,'smooth']};
const FILTERS=['shake','pulse','rgb','vhs','grain','leak','strobe','bw','bars'];
const EASES=['smooth','snappy','bouncy','linear'];
const MAX_EFFECTS=300;
const effectName=z=>Object.keys(MOVES).find(k=>MOVES[k][0]===z.fx)||z.fx;
function effectAt(s,id){const z=(s.zooms||[]).find(x=>x.id===id);if(!z)fail(`There is no effect with id "${id}".`);return z;}
function timeRange(s,a,minLen=.1){const total=D.duration(s),start=tnum(a.start??0,total,'start'),end=tnum(a.end??Math.min(total,start+3),total,'end');if(end-start<minLen-EPS)fail(`The range must be at least ${minLen} s long.`);return[start,end];}
function makeEffect(s,type,start,end,a){
 const sp=speedOf(s),z={id:uuid(),mode:'fx',start:round(start*sp),end:round(end*sp),intensity:has(a,'strength')?num(a.strength,0,100,'strength'):60,x:has(a,'x')?num(a.x,0,100,'x'):50,y:has(a,'y')?num(a.y,0,100,'y'):50,strength:1};
 if(MOVES[type]){const [fx,ei,eo,st]=MOVES[type];Object.assign(z,{fx,easeIn:ei,easeOut:eo,style:st});}
 else if(FILTERS.includes(type)){z.fx=type;z.bpm=has(a,'bpm')?num(a.bpm,40,200,'bpm'):(s.beats?.bpm||120);}
 else fail(`Unknown effect "${type}". Effects: ${[...Object.keys(MOVES),...FILTERS].join(', ')}.`);
 if(has(a,'ease')){if(!EASES.includes(a.ease))fail(`ease must be one of ${EASES.join(', ')}.`);z.style=a.ease;}
 return z;
}
// on_beats: one short effect on every beat ("beats") or every strong beat ("downbeats") inside the range.
// 0.20: on_beats takes a pattern: every (every Nth beat, counted from the first beat in the range), from / to (only
// beats between those timeline seconds; they set the range when start / end are left out) and offset (in beats, may be
// a fraction: 0.5 is halfway to the next beat). The maths is in engines/timing-v20.js (beatPattern).
const TM20=()=>node?require('./timing-v20.js'):root.timingModelV20;
function addEffect(s,a){
 if(a.on_beats&&(has(a,'from')||has(a,'to'))){const total=D.duration(s);a={...a,start:has(a,'start')?a.start:has(a,'from')?a.from:0,end:has(a,'end')?a.end:has(a,'to')?a.to:total};}
 const type=String(a.type||''),[start,end]=timeRange(s,a,.1);s.zooms=s.zooms||[];const added=[];
 if(a.on_beats){
  // the beats find_beats last found, where their sound sits on the timeline now (beatLine gives [{t, down}])
  if(!s.beats)fail('Find the beats first: call find_beats (with audio_id for a sound on an audio track), then place effects on them.');
  const sp=speedOf(s),line=beatLine(s),strong=line.filter(b=>b.down);if(!line.length)fail('The sound the beats were found on is no longer on the timeline. Call find_beats again.');
  let times=(a.on_beats==='downbeats'&&strong.length?strong:line).map(b=>b.t/sp).filter(t=>t>=start-EPS&&t<end-.05);
  if(!times.length)fail('There are no beats in that range.');
  if(has(a,'every')||has(a,'offset')){const every=Math.round(num(a.every??1,1,64,'every')),offset=num(a.offset??0,-16,16,'offset');
   times=TM20().beatPattern((a.on_beats==='downbeats'&&strong.length?strong:line).map(b=>b.t/sp),{every,offset,from:start,to:end}).filter(t=>t>=-EPS&&t<D.duration(s)-.05);
   if(!times.length)fail('No beat fits that pattern in the range.');}
  const len=has(a,'length')?num(a.length,.1,2,'length'):.35;
  for(const t of times)added.push(makeEffect(s,type,t,Math.min(end,t+len),a));
 }else added.push(makeEffect(s,type,start,end,a));
 if(s.zooms.length+added.length>MAX_EFFECTS)fail(`A project can hold ${MAX_EFFECTS} effects.`);
 s.zooms.push(...added);
 return{effect_ids:added.map(z=>z.id),type,count:added.length};
}
function setEffect(s,a){
 const z=effectAt(s,a.effect_id),sp=speedOf(s);
 if(a.remove){s.zooms=s.zooms.filter(x=>x!==z);return{removed:z.id};}
 if(has(a,'type')){const n=makeEffect(s,a.type,z.start/sp,z.end/sp,{});const keep={id:z.id,start:z.start,end:z.end,intensity:z.intensity,x:z.x,y:z.y};for(const k of Object.keys(z))delete z[k];Object.assign(z,n,keep);}
 if(has(a,'start')||has(a,'end')){const [st,en]=timeRange(s,{start:a.start??z.start/sp,end:a.end??z.end/sp},.1);z.start=round(st*sp);z.end=round(en*sp);}
 if(has(a,'strength'))z.intensity=num(a.strength,0,100,'strength');
 if(has(a,'x'))z.x=num(a.x,0,100,'x');if(has(a,'y'))z.y=num(a.y,0,100,'y');
 if(has(a,'ease')){if(!EASES.includes(a.ease))fail(`ease must be one of ${EASES.join(', ')}.`);z.style=a.ease;}
 if(has(a,'bpm'))z.bpm=num(a.bpm,40,200,'bpm');
 return{effect_id:z.id,type:effectName(z)};
}

// ---- masks: blur region and solid cover (boxes in percent of the frame)
function addMask(s,a){
 const kind=a.type;if(!['blur','cover'].includes(kind))fail('type must be "blur" or "cover". A tracking blur and a person cutout are made in the editor.');
 const sp=speedOf(s),[start,end]=timeRange(s,a,.2),w=has(a,'width')?num(a.width,3,100,'width'):30,h=has(a,'height')?num(a.height,3,100,'height'):20;
 const e={id:'e'+uuid(),kind,text:kind==='blur'?'Blur region':'Hidden detail',x:has(a,'x')?num(a.x,0,100,'x'):50,y:has(a,'y')?num(a.y,0,100,'y'):50,w,h,width:w,size:20,start:round(start*sp),end:round(end*sp),animation:'none'};
 e.x=Math.max(w/2,Math.min(100-w/2,e.x));e.y=Math.max(h/2,Math.min(100-h/2,e.y));
 maskStyle(e,a);s.elements=s.elements||[];if(s.elements.length>=D.MAX_ELEMENTS)fail('A project can hold 500 titles, texts and masks.');s.elements.push(e);
 return{mask_id:e.id,type:kind};
}
function maskStyle(e,a){
 if(has(a,'strength')){if(e.kind!=='blur')fail('strength is for a blur.');e.strength=num(a.strength,.3,6,'strength');}
 if(has(a,'colour')){if(e.kind!=='cover')fail('colour is for a cover.');if(!/^#[0-9a-f]{6}$/i.test(a.colour))fail('colour must be #rrggbb.');e.fill=a.colour.toLowerCase();}
 if(has(a,'opacity')){if(e.kind!=='cover')fail('opacity is for a cover.');e.fillOpacity=num(a.opacity,0,100,'opacity');}
}
function setMask(s,a){
 const e=elementAt(s,a.mask_id),sp=speedOf(s);if(!['blur','cover'].includes(e.kind))fail('That is not a blur or cover. Use update_elements for titles and text.');
 if(e.tracking&&(has(a,'x')||has(a,'y')||has(a,'width')||has(a,'height')))fail('A tracking blur follows its object; only its timing can change.');
 if(a.remove){s.elements=s.elements.filter(x=>x!==e);return{removed:e.id};}
 if(e.h==null)e.h=20;if(e.w==null)e.w=e.width||30;
 if(has(a,'width'))e.w=num(a.width,3,100,'width');if(has(a,'height'))e.h=num(a.height,3,100,'height');
 if(has(a,'x'))e.x=num(a.x,0,100,'x');if(has(a,'y'))e.y=num(a.y,0,100,'y');
 e.x=Math.max(e.w/2,Math.min(100-e.w/2,e.x));e.y=Math.max(e.h/2,Math.min(100-e.h/2,e.y));e.width=e.w;
 if(has(a,'start')||has(a,'end')){const [st,en]=timeRange(s,{start:a.start??e.start/sp,end:a.end??e.end/sp},.2);e.start=round(st*sp);e.end=round(en*sp);}
 maskStyle(e,a);return{mask_id:e.id};
}
// 0.23: custom masks (engines/masks-v23.js) follow a clip to another speed and back, as its keyframes do.
const MK=()=>typeof module==='object'&&module.exports?require('./masks-v23.js'):globalThis.maskModelV23;
const SPEED=()=>typeof module==='object'&&module.exports?require('./speed-v15.js'):globalThis.speedModelV15;
// A clip's masks in the time of its original footage, also when the clip plays a re-timed copy.
function sourceMasks(c){if(!c.masks||!c.speed?.preset||!c.speed.source)return c.masks;const {preset,source}=c.speed,Dur=source.end-source.start;return MK().mapTimes(c.masks,u=>source.start+SPEED().unmapTime(preset,Dur,u));}
function putMasks(c,masks,map){if(masks)c.masks=map?MK().mapTimes(masks,map):masks;}
// Green or blue screen removal on a clip or a video layer.
function keyOut(item,v){
 if(v===null||v==='none'||v?.colour==='none'){delete item.chroma;return;}
 const c=typeof v==='string'?v:v.colour||'green';if(!['green','blue'].includes(c))fail('green_screen colour must be "green", "blue" or "none".');
 item.chroma={colour:c,strength:v&&has(v,'strength')?num(v.strength,0,100,'green_screen strength'):item.chroma?.strength??50};
}

// ---- captions: style, look, words per line and text fixes
const CAPTION_STYLES=['clean','boxed','word','karaoke','editorial','subtitle','pop','outline','highlighter','twotone','typewriter','neon','impact','block','pill','reveal','underline','sunset','scrawl','lower','comic','heavy','bubble','felt'];
const hex=(v,what)=>{if(!/^#[0-9a-f]{6}$/i.test(String(v)))fail(`${what} must be a colour like #ffd400.`);return String(v).toLowerCase();};
function captions(s,a){
 if(has(a,'style')&&!CAPTION_STYLES.includes(a.style))fail(`Caption styles: ${CAPTION_STYLES.join(', ')}.`);
 let out={};if(has(a,'enabled')||has(a,'style')||has(a,'position'))out=D.setCaptions(s,{enabled:has(a,'enabled')?a.enabled:!!s.captions,style:a.style,position:a.position,allowEmpty:!!a._noSpeech});
 if(has(a,'style'))s.captionStyle=a.style;
 /* 0.21: y places the lower edge of the captions exactly (percent from the top); a named position clears it */
 if(has(a,'position')&&!has(a,'y'))delete s.captionY;if(has(a,'y'))s.captionY=num(a.y,8,96,'y');
 if(has(a,'font'))s.captionFont=String(a.font).replace(/["\;<>]/g,'').slice(0,80);
 if(has(a,'size'))s.captionSize=num(a.size,12,28,'size');
 if(has(a,'highlight_colour'))s.captionColour=hex(a.highlight_colour,'highlight_colour');
 if(has(a,'text_colour'))s.captionText=hex(a.text_colour,'text_colour');
 if(has(a,'background'))s.captionBackground=!!a.background;
 if(has(a,'words_per_line'))s.captionGroup=Math.round(num(a.words_per_line,1,8,'words_per_line'));
 return{captions:{enabled:!!s.captions,style:s.captionStyle||'highlighter',position:s.captionPosition||'bottom',...(Number.isFinite(s.captionY)?{y:s.captionY}:{}),...(s.captionFont?{font:s.captionFont}:{}),...(s.captionSize?{size:s.captionSize}:{}),words_per_line:s.captionGroup||3},...(out.captions?{}:{})};
}
const bare=w=>String(w).toLowerCase().replace(/[^\p{L}\p{N}']/gu,'');
// Replaces words or phrases in the transcript the captions are drawn from. A phrase keeps the time its words had.
function fixCaptions(s,list){
 if(!Array.isArray(list)||!list.length)fail('Give at least one { find, replace }.');
 if(!(s.transcript||[]).length)fail('There is no transcript yet. Turn captions on first.');
 let count=0;
 for(const {find,replace}of list){
  const from=String(find||'').trim().split(/\s+/).filter(Boolean),to=String(replace??'').trim().split(/\s+/).filter(Boolean);if(!from.length)fail('find cannot be empty.');
  const want=from.map(bare);let hit=0;
  for(const line of s.transcript){
   if(Array.isArray(line.words)&&line.words.length){
    for(let i=0;i+want.length<=line.words.length;i++){
     if(!want.every((w,k)=>bare(line.words[i+k].text)===w))continue;
     const a=line.words[i],b=line.words[i+want.length-1],lead=String(a.text).match(/^[^\p{L}\p{N}]*/u)[0],tail=String(b.text).match(/[^\p{L}\p{N}]*$/u)[0];
     const step=(b.end-a.start)/Math.max(1,to.length),made=to.map((t,k)=>({...a,text:(k===0?lead:'')+t+(k===to.length-1?tail:''),start:round(a.start+k*step),end:round(a.start+(k+1)*step)}));
     line.words.splice(i,want.length,...made);i+=made.length-1;hit++;
    }
    line.text=line.words.map(w=>w.text).join(' ');
   }else{
    const re=new RegExp('(^|[^\\p{L}\\p{N}])'+from.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+')+'(?=$|[^\\p{L}\\p{N}])','giu');
    const next=String(line.text||'').replace(re,(m,p)=>{hit++;return p+to.join(' ');});line.text=next;
   }
  }
  if(!hit)fail(`"${find}" is not in the captions.`);count+=hit;
 }
 return{replaced:count};
}

// ---- sound mix
function voicesOf(s){return[...real(s).filter(c=>!c.muted&&(s.assets||[]).find(a=>a.id===c.asset)?.hasAudio),...(s.voiceover?.asset?[s.voiceover]:[]),...(s.audioClips||[]).filter(x=>x.role!=='music')];}
function musicOf(s){return[...(s.music?.asset?[s.music]:[]),...(s.audioClips||[]).filter(x=>x.role==='music')];}
function setMix(s,a){
 const v=voicesOf(s),m=musicOf(s);s.audio=s.audio||{};
 if(has(a,'voice_volume')){const n=num(a.voice_volume,0,200,'voice_volume');for(const x of v)x.volume=n;}
 if(has(a,'music_volume')){if(!m.length)fail('There is no music in this project.');const n=num(a.music_volume,0,200,'music_volume');for(const x of m)x.volume=n;}
 /* 0.19.1: noise reduction and clean-up are for speech; a sound effect keeps its own sound */const vo=v.filter(x=>x.role!=='sfx');
 if(has(a,'reduce_noise')){const n=num(a.reduce_noise,0,100,'reduce_noise');for(const x of vo)x.noise=n;s.audio.noise=false;}
 if(has(a,'enhance_voice')){const n=num(a.enhance_voice,0,100,'enhance_voice');for(const x of vo){if(n)x.enhance=n;else delete x.enhance;}}
 if(has(a,'even_loudness')){for(const x of v)x.normalize=!!a.even_loudness;s.audio.level=false;}
 if(has(a,'duck_music')){for(const x of m)x.duck=!!a.duck_music;}
 // 0.16.1 (M17): the loudness voices are levelled to in the export (default -16 LUFS)
 if(has(a,'loudness')){const n=num(a.loudness,-30,-9,'loudness');if(n===-16)delete s.audio.lufs;else s.audio.lufs=n;}
 /* 0.21: levelling asked for without a number aims where mix_report measures (-14 LUFS, what the platforms play at), so the two agree */
 if(a.even_loudness===true&&!has(a,'loudness')&&s.audio.lufs==null)s.audio.lufs=-14;
 return{voices:v.length,music:m.length,loudness:s.audio.lufs??-16,note:'Voices are levelled to '+(s.audio.lufs??-16)+' LUFS in exports. mix_report checks the whole mix against -14 LUFS, what Reels, Shorts and TikTok play at.'};
}

// ---- overlay video tracks (V2 and up) and picture in picture
const OVERLAY_SHAPES=['rect','rounded','circle'],CORNERS=['tl','tr','bl','br'];
function overlayAt(s,id){const o=(s.overlays||[]).find(x=>x.id===id);if(!o)fail(`There is no video layer with id "${id}".`);return o;}
function overlayStyle(o,a){
 if(has(a,'x'))o.x=num(a.x,0,100,'x');if(has(a,'y'))o.y=num(a.y,0,100,'y');
 if(has(a,'scale'))o.scale=num(a.scale,8,100,'scale');
 if(has(a,'shape')){if(!OVERLAY_SHAPES.includes(a.shape))fail(`shape must be ${OVERLAY_SHAPES.join(', ')}.`);o.shape=a.shape;}
 if(has(a,'corner')){if(!CORNERS.includes(a.corner))fail(`corner must be ${CORNERS.join(', ')}.`);o.corner=a.corner;}
 if(has(a,'border'))o.border=num(a.border,0,12,'border');if(has(a,'border_colour'))o.borderColor=hex(a.border_colour,'border_colour');
 if(has(a,'shadow'))o.shadow=!!a.shadow;if(has(a,'mirror'))o.mirror=!!a.mirror;
 if(has(a,'green_screen'))keyOut(o,a.green_screen);
 if(has(a,'blend')){if(!BLENDS.includes(a.blend))fail(`blend must be ${BLENDS.join(', ')}.`);if(a.blend==='normal')delete o.blend;else o.blend=a.blend;}
 if(has(a,'opacity'))o.opacity=num(a.opacity,0,100,'opacity');
}
const BLENDS=['normal','screen','multiply','overlay','add'];
function addOverlay(s,a){
 const asset=assetAt(s,a.asset_id);if(asset.kind==='audio')fail('That file has no picture. Use add_audio_clip for sound.');
 const sp=speedOf(s),total=D.duration(s)/sp,start=num(a.start??0,0,total,'start'),srcIn=has(a,'source_in')?num(a.source_in,0,Math.max(0,(asset.duration||0)-.1),'source_in'):0;
 const room=asset.kind==='image'?Infinity:(asset.duration||5)-srcIn,end=has(a,'end')?num(a.end,start+.1,total,'end'):Math.min(total,start+Math.min(room,asset.kind==='image'?3:room));
 if(asset.kind!=='image'&&(end-start)*sp>room+.05)fail(`The media is only ${round(room)} s long from source_in.`);
 const o={id:uuid(),asset:asset.id,name:asset.name,start:round(start*sp),end:round(end*sp),sourceIn:srcIn,x:65,y:65,scale:35};
 overlayStyle(o,a);(s.overlays=s.overlays||[]).push(o);
 return{layer_id:o.id};
}
function setOverlay(s,a){
 const o=overlayAt(s,a.layer_id),sp=speedOf(s);
 if(a.remove){s.overlays=s.overlays.filter(x=>x!==o);if(s.audioClips)s.audioClips=s.audioClips.filter(x=>x.linkOverlay!==o.id);return{removed:o.id};}
 if(has(a,'start')||has(a,'end')){const [st,en]=timeRange(s,{start:a.start??o.start/sp,end:a.end??o.end/sp},.1);o.start=round(st*sp);o.end=round(en*sp);}
 overlayStyle(o,a);return{layer_id:o.id};
}

// ---- locks: items on a locked track are never changed by an assistant
function lockedItems(s){
 const TM=node?require('./tracks-v8.js'):root.trackModelV8;if(!TM)return[];
 const tracks=s.timelineTracks||[],legacy=s.lockedTracks||{},names={video:'Video',source:'Audio',caption:'Captions',zoom:'Effects',audioClip:'Audio clip',overlay:'Overlay',music:'Music',voiceover:'Narration'};
 return TM.entries(s).filter(e=>{if(e.item?.locked)return true;const t=tracks.find(x=>x.id===(e.item[e.field]||(e.type==='video'?'video-main':'')));if(t)return!!t.locked;const n=e.type==='element'?(['cover','blur','tracking-blur'].includes(e.item.kind)?'Effects':'Graphics'):names[e.type];return!!legacy[n+' track'];});
}
function guardLocks(before,after){
 const lock=lockedItems(before);if(!lock.length)return;
 const TM=node?require('./tracks-v8.js'):root.trackModelV8,now=new Map(TM.entries(after).map(e=>[e.type+':'+e.id,e.item]));
 const key=o=>JSON.stringify(o,(k,v)=>['start','end','sourceIn'].includes(k)?undefined:v);
 for(const e of lock){const x=now.get(e.type+':'+e.id);if(!x||key(x)!==key(e.item))fail(`${e.item.name||e.item.text?'"'+(e.item.name||e.item.text)+'"':({video:'A clip',source:'A clip',element:'A title',audioClip:'A sound',overlay:'A video layer',zoom:'An effect',caption:'A caption',music:'The music',voiceover:'The narration'}[e.type]||'An item')} is locked${e.item.locked?'':' (its track is locked)'}. Ask the person to unlock it, or leave it out.`);}
}
// What one assistant pass changed, in a few words, for the notice in the editor.
function changeList(before,after){
 const out=[],isMask=x=>['blur','cover','tracking-blur'].includes(x.kind),pick={titles:o=>(o.elements||[]).filter(x=>!isMask(x)),masks:o=>(o.elements||[]).filter(isMask)},kinds=[['clips','clip','clips'],['titles','title','titles'],['masks','mask','masks'],['audioClips','sound','sounds'],['overlays','video layer','video layers'],['zooms','effect','effects']];
 for(const [k,n,ns]of kinds){const list=o=>pick[k]?pick[k](o):o[k]||[],a=new Map(list(before).map(x=>[x.id,JSON.stringify(x)])),b=new Map(list(after).map(x=>[x.id,JSON.stringify(x)]));
  let add=0,del=0,chg=0;for(const [id,v]of b){if(!a.has(id))add++;else if(a.get(id)!==v)chg++;}for(const id of a.keys())if(!b.has(id))del++;
  const p=(c,w)=>c?`${c} ${c>1?ns:n} ${w}`:null;for(const t of [p(add,'added'),p(del,'removed'),p(chg,'changed')])if(t)out.push(t);}
 for(const k of ['captions','captionStyle','music','ratio'])if(JSON.stringify(before[k])!==JSON.stringify(after[k]))out.push({captions:'captions',captionStyle:'captions',music:'music',ratio:'frame shape'}[k]+' changed');
 return [...new Set(out)];
}

// ---- notes on the timeline (A2): the person's markers, with the assistant's answers
function notes(s){const sp=speedOf(s);return(s.markers||[]).map(m=>({note_id:m.id,time:round(m.t/sp),note:m.label||'',...(m.reply?{reply:m.reply}:{}),...(m.done?{done:true}:{})}));}
function answerNote(s,a){const m=(s.markers||[]).find(x=>x.id===a.note_id);if(!m)fail(`There is no note with id "${a.note_id}". Use get_notes.`);
 if(has(a,'reply'))m.reply=String(a.reply).slice(0,500);if(has(a,'done'))m.done=!!a.done;return{note_id:m.id};}
function addNote(s,a){const sp=speedOf(s),total=D.duration(s)/sp,t=num(a.time,0,total,'time');s.markers=[...(s.markers||[]),{id:uuid(),t:round(t*sp),label:String(a.note||'Note').slice(0,200)}].sort((x,y)=>x.t-y.t);return{note_id:s.markers.find(m=>Math.abs(m.t-t*sp)<1e-6).id};}

// ---- editing by transcript (A5): words with their place on the edited timeline
function timedWords(s){
 const sp=speedOf(s),out=[];let at=0;
 for(const c of real(s)){for(const line of s.transcript||[]){if(line.asset&&line.asset!==c.asset)continue;
   for(const w of line.words||[]){const mid=(w.start+w.end)/2;if(mid<c.start||mid>=c.end)continue;out.push({text:w.text,start:(at+Math.max(w.start,c.start)-c.start)/sp,end:(at+Math.min(w.end,c.end)-c.start)/sp});}}
  at+=c.end-c.start;}
 /* 0.21: a voiceover on an audio track carries captions too (an explainer has no speech on its pictures) */for(const x of (s.audioClips||[]).filter(x=>x.role==='voice'&&!x.muted)){const sIn=+x.sourceIn||0,top=sIn+x.end-x.start;for(const line of s.transcript||[]){if(line.asset!==x.asset)continue;for(const w of line.words||[]){const mid=(w.start+w.end)/2;if(mid<sIn||mid>=top)continue;out.push({text:w.text,start:(x.start+Math.max(w.start,sIn)-sIn)/sp,end:(x.start+Math.min(w.end,top)-sIn)/sp});}}}
 return out.sort((a,b)=>a.start-b.start);
}
const FILLERS=['um','umm','uh','uhh','erm','er','ah','hmm','mm','like','basically','actually','you know','i mean','so yeah'];
function cutByTranscript(s,a){
 if(!(s.transcript||[]).length)fail('There is no transcript yet.');
 const ranges=[],lines=D.transcript(s);
 for(const i of a.remove_lines||[]){const l=lines[i];if(!l)fail(`There is no line ${i}. get_transcript numbers lines from 0.`);ranges.push({start:l.start,end:l.end});}
 if(a.keep_lines?.length){const keep=new Set(a.keep_lines);for(const i of keep)if(!lines[i])fail(`There is no line ${i}.`);
  let from=0;for(const [i,l] of lines.entries()){if(!keep.has(i))continue;if(l.start-from>.05)ranges.push({start:from,end:l.start});from=l.end;}
  const total=D.duration(s)/speedOf(s);if(total-from>.05)ranges.push({start:from,end:total});}
 let fillers=0;
 if(a.remove_fillers||a.fillers?.length){
  const list=(a.fillers?.length?a.fillers:FILLERS).map(f=>String(f).toLowerCase().trim().split(/\s+/).map(bare)),words=timedWords(s);
  if(!words.length)fail('This transcript has no word timings, so single words cannot be cut. Use remove_lines.');
  for(let i=0;i<words.length;i++)for(const f of list){if(f.every((w,k)=>words[i+k]&&bare(words[i+k].text)===w)){const st=words[i].start,en=words[i+f.length-1].end;
   // "like" and "actually" only count as filler when said on their own (a pause before and after)
   if(f.length===1&&['like','basically','actually'].includes(f[0])&&!((i===0||st-words[i-1].end>.25)&&(!words[i+1]||words[i+1].start-en>.25)))continue;
   ranges.push({start:Math.max(0,st-.02),end:en+.02});fillers++;i+=f.length-1;break;}}
 }
 if(!ranges.length)return{removed:0,fillers:0,note:'Nothing matched, so nothing was cut.'};
 const info=D.removeRanges(s,ranges);return{...info,fillers,lines_removed:(a.remove_lines||[]).length};
}

// ---- text style kits (A8): a saved stack of titles placed in one call
function kitFrom(s,ids,name){
 const sp=speedOf(s),els=ids.map(id=>elementAt(s,id));if(!els.length)fail('Choose at least one title.');const t0=Math.min(...els.map(e=>e.start));
 return{name:String(name).slice(0,60),items:els.map(e=>{const {id,start,end,...rest}=clone(e);return{...rest,offset:round((start-t0)/sp),length:round((end-start)/sp)};})};
}
function placeKit(s,kit,a){
 const sp=speedOf(s),total=D.duration(s)/sp,at=num(a.start??0,0,total,'start'),ids=[];s.elements=s.elements||[];
 if(s.elements.length+kit.items.length>D.MAX_ELEMENTS)fail('A project can hold 500 titles, texts and masks.');
 for(const it of kit.items){const {offset,length,...rest}=it,st=Math.min(total-.2,at+offset),en=Math.min(total,st+length);const e={...clone(rest),id:'g'+uuid(),start:round(st*sp),end:round(en*sp)};
  if(a.texts&&a.texts[ids.length]!=null)e.text=String(a.texts[ids.length]).slice(0,400);s.elements.push(e);ids.push(e.id);}
 return{kit:kit.name,element_ids:ids};
}

// ---- safe areas (A9): where each platform puts its buttons and caption, in percent of a 9:16 frame
const SAFE={instagram:{top:12,bottom:30,left:4,right:12,label:'Instagram Reels'},shorts:{top:10,bottom:28,left:4,right:14,label:'YouTube Shorts'},tiktok:{top:11,bottom:30,left:4,right:13,label:'TikTok'}};
function safeProblems(s,platform){
 const z=SAFE[platform];if(!z)fail(`platform must be ${Object.keys(SAFE).join(', ')}.`);const [w,h]=String(s.ratio||'16/9').split('/').map(Number);if(!(w<h))return[];
 const out=[];for(const e of s.elements||[]){if(e.shape22||e.graphic24||e.sim26||['blur','cover','tracking-blur'].includes(e.kind))continue;const half=(e.width||0)/2;
  if(e.y<z.top)out.push({severity:'warning',problem:`Sits under the top bar on ${z.label} (y ${round(e.y)}, keep below ${z.top}).`,id:e.id});
  else if(e.y>100-z.bottom)out.push({severity:'warning',problem:`Sits under the caption and buttons on ${z.label} (y ${round(e.y)}, keep above ${100-z.bottom}).`,id:e.id});
  else if(e.x+half>100-z.right&&e.y>45)out.push({severity:'warning',problem:`Runs under the like and share buttons on ${z.label} (right edge ${round(e.x+half)}, keep left of ${100-z.right}).`,id:e.id});}
 if(s.captions&&(s.captionPosition||'bottom')==='bottom'&&!Number.isFinite(s.captionY))out.push({severity:'info',problem:`Bottom captions sit close to the ${z.label} caption area; middle placement, or set_captions y 62, is safer.`});
 return out;
}
// 0.15.5 (P3): head lock. A tracked box (frames in the clip's source time, 0-1 of the picture) becomes the clip's
// x / y / scale keyframes, so the head stays at the lock point while everything else moves. x / y are the clip's
// translate in percent of the picture; scale is in percent. With `fill` the picture never shows an edge, which can
// limit the lock; `limited` says for what share of the time that happened.
function headLockKeys(track,opt={}){
 const frames=(track?.frames||[]).filter(f=>track.lostAt==null||f.t<track.lostAt);if(frames.length<2)throw Error('Not enough of the head was tracked.');
 const zoom=Math.max(100,Math.min(300,+opt.zoom||160)),k=Math.max(0,Math.min(100,opt.strength??100))/100,ax=Math.max(0,Math.min(100,opt.anchorX??50))/100,ay=Math.max(0,Math.min(100,opt.anchorY??38))/100,fill=opt.fill!==false,sm=Math.max(1,Math.min(15,Math.round(opt.smooth??3)));
 /* 0.16.1: pw / ph = how much of the frame's width / height the picture covers (contain or cover fit) */const pw=+opt.pw>0?+opt.pw:1,ph=+opt.ph>0?+opt.ph:1,s=zoom/100,room=(s-1)/2*100,cx=frames.map(f=>f.x+f.width/2),cy=frames.map(f=>f.y+f.height/2);
 const avg=(a,i)=>{let n=0,v=0;for(let j=Math.max(0,i-sm+1);j<=Math.min(a.length-1,i+sm-1);j++){v+=a[j];n++;}return v/n;};
 const out={x:[],y:[],scale:[]};let limited=0,last=-1;
 frames.forEach((f,i)=>{if(i&&i<frames.length-1&&f.t-last<.095)return;last=f.t;
  let x=k*(ax-.5-(avg(cx,i)-.5)*pw*s)*100,y=k*(ay-.5-(avg(cy,i)-.5)*ph*s)*100;
  if(fill){/* the picture may be wider or taller than the frame; an axis it can't fill is not held */const rx=(s*pw-1)/2*100,ry=(s*ph-1)/2*100,cxv=rx<0?x:Math.max(-rx,Math.min(rx,x)),cyv=ry<0?y:Math.max(-ry,Math.min(ry,y));if(cxv!==x||cyv!==y)limited++;x=cxv;y=cyv;}
  const t=+f.t.toFixed(4);out.x.push({t,v:+x.toFixed(3),ease:'linear'});out.y.push({t,v:+y.toFixed(3),ease:'linear'});});
 out.scale=[{t:out.x[0].t,v:zoom,ease:'linear'}];
 return{keyframes:out,limited:+(limited/out.x.length).toFixed(2),until:frames.at(-1).t};
}
// 0.15.5 (P4): a video layer follows a tracked box. toFrame(cx,cy,ts) gives where a point of the clip's picture is on
// the frame (0-1) at source time ts; offset(ts) is the timeline time of ts. The layer keeps its distance from the object.
function followKeys(track,layer,toFrame,timeOf){
 const frames=(track?.frames||[]).filter(f=>track.lostAt==null||f.t<track.lostAt);if(frames.length<2)throw Error('Not enough of the object was tracked.');
 const p0=toFrame(frames[0].x+frames[0].width/2,frames[0].y+frames[0].height/2,frames[0].t),bx=layer.x??65,by=layer.y??65,out={x:[],y:[]};let last=-1;
 for(const [i,f] of frames.entries()){if(i&&i<frames.length-1&&f.t-last<.095)continue;last=f.t;
  const T=timeOf(f.t);if(T==null||T<layer.start||T>layer.end)continue;const p=toFrame(f.x+f.width/2,f.y+f.height/2,f.t),t=+((+layer.sourceIn||0)+T-layer.start).toFixed(4);
  out.x.push({t,v:+Math.max(-100,Math.min(100,bx+(p.x-p0.x)*100)).toFixed(3),ease:'linear'});out.y.push({t,v:+Math.max(-100,Math.min(100,by+(p.y-p0.y)*100)).toFixed(3),ease:'linear'});}
 if(out.x.length<2)throw Error('The layer is not on screen while the object was tracked.');
 return out;
}
// 0.16.1 (P3 / P4): one head through a clip, from the Mac's person detection (tools/heads.swift). `data` holds sampled
// frames with faces, body poses and people boxes (0-1, top left); `pick` is where the person was clicked ({t,x,y}).
// The head nearest the click is followed frame to frame; short gaps (up to `gap` seconds) are bridged, a longer one
// marks where the head was lost. Returns frames in the tracker's form ({t,x,y,width,height}) so head lock and Follow
// use it the same way. Gaps (a turn, an arm over the face) up to `gap` seconds are crossed in a straight line.
function headPath(data,pick,opt={}){
 const W=data?.width||1,H=data?.height||1,frames=(data?.frames||[]).slice().sort((a,b)=>a.t-b.t),gap=opt.gap??3,ar=W/H;
 if(!frames.length)throw Error('No frames were read from this clip.');
 const heads=f=>{const out=[];const poseHeads=(f.poses||[]).map(p=>{const pts=p.slice(0,5).filter(Boolean);if(!pts.length)return null;const cx=pts.reduce((n,q)=>n+q[0],0)/pts.length,cy=pts.reduce((n,q)=>n+q[1],0)/pts.length,d=(a,b)=>a&&b?Math.hypot((a[0]-b[0])*W,(a[1]-b[1])*H):0;
   const s=Math.max(d(p[3],p[4])*1.5,d(p[1],p[2])*3.2,d(p[0],p[5])*1.4,0.04*Math.min(W,H));return{cx,cy,s};}).filter(Boolean);
  for(const b of f.faces||[]){const cx=b[0]+b[2]/2,cy=b[1]+b[3]/2,s=Math.max(b[2]*W,b[3]*H)*1.35;out.push({cx,cy,s});}
  for(const h of poseHeads)if(!out.some(o=>Math.hypot((o.cx-h.cx)*W,(o.cy-h.cy)*H)<o.s*.6))out.push(h);
  if(!out.length)for(const b of f.people||[]){const s=Math.min(b[2]*W*.6,b[3]*H*.16);out.push({cx:b[0]+b[2]/2,cy:b[1]+s/2/H+b[3]*.02,s,rough:true});}
  return out;};
 const dist=(a,x,y)=>Math.hypot((a.cx-x)*W,(a.cy-y)*H);
 let i0=frames.findIndex(f=>f.t>=pick.t-1e-3);if(i0<0)i0=frames.length-1;
 // the first frame near the click that has a head close to it
 let start=null;for(let k=i0;k<Math.min(frames.length,i0+8);k++){const c=heads(frames[k]).sort((a,b)=>dist(a,pick.x,pick.y)-dist(b,pick.x,pick.y))[0];if(c&&dist(c,pick.x,pick.y)<Math.max(c.s*2.5,.15*Math.min(W,H))){start={k,c};break;}}
 if(!start)throw Error('No head found where you clicked. Click on the person\'s head, or drag a box around it instead.');
 // other people seen next to ours: while our head is hidden, a head nearer to one of them is theirs, not ours
 const path=[{t:frames[start.k].t,...start.c}];let lostAt=null,prev=start.c,prevT=frames[start.k].t,others=heads(frames[start.k]).filter(h=>dist(h,start.c.cx,start.c.cy)>start.c.s*.6);
 for(let k=start.k+1;k<frames.length;k++){const f=frames[k],dt=f.t-prevT,reach=prev.s*1.2+Math.min(W,H)*.6*Math.min(dt,1),all=heads(f);
  const c=all.filter(h=>dist(h,prev.cx,prev.cy)<reach&&!others.some(o=>dist(h,o.cx,o.cy)<dist(h,prev.cx,prev.cy))).sort((a,b)=>dist(a,prev.cx,prev.cy)-dist(b,prev.cx,prev.cy))[0];
  if(!c){if(dt>gap){lostAt=+(prevT+.05).toFixed(3);break;}if(all.length)others=all.filter(h=>!others.length||others.some(o=>dist(h,o.cx,o.cy)<o.s*2));continue;}
  path.push({t:f.t,...c});prev=c;prevT=f.t;others=all.filter(h=>h!==c);}
 // sizes change slowly: a running median of five
 const sizes=path.map(p=>p.s),med=i=>{const w=sizes.slice(Math.max(0,i-2),i+3).sort((a,b)=>a-b);return w[w.length>>1];};
 const out=path.map((p,i)=>{const s=med(i),w=s/W,h=s/H;return{t:+p.t.toFixed(3),x:+(p.cx-w/2).toFixed(4),y:+(p.cy-h/2).toFixed(4),width:+w.toFixed(4),height:+h.toFixed(4)};});
 if(out.length<2)throw Error('The head could only be found for a moment. Try another part of the clip.');
 return{start:out[0].t,end:lostAt??out.at(-1).t,frames:out,...(lostAt!=null?{lostAt}:{}),found:+(path.length/(frames.length-start.k)).toFixed(2),ar};
}
const api={sourceMasks,putMasks,keepBeds,pictureBox,coverage,emptyFrame,quarterTurn,setLayerKeyframes,snapFrames,setClips,setTransitions,replaceClip,freezeClip,speedClip,normalSpeed,buildTimeline,captionTiming,headPath,headLockKeys,followKeys,notes,answerNote,addNote,timedWords,cutByTranscript,FILLERS,kitFrom,placeKit,SAFE,safeProblems,addEffect,setEffect,addMask,setMask,keyOut,captions,fixCaptions,setMix,addOverlay,setOverlay,guardLocks,changeList,lockedItems,MOVES,FILTERS,CAPTION_STYLES,BLENDS,beatLine,setBeats,cutToBeats,TRANSITIONS,LOOKS,setClip,split,deleteClips,insertClip,setKeyframes,clearKeyframes,addText,updateElements,addAudioClip,setAudioClip,read,problems,options,styleElement};
if(node)module.exports=api;else root.draftModelV155=api;
})(globalThis);
