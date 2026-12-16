(function(root){
'use strict';
// 0.17: "Add sound effects". Reads a project and returns sound placements on the frames where things happen:
// cuts, transitions, titles landing, zooms (effects layers and the motion layer), freeze frames, speed ramps,
// number reveals, the hook, the music's drop and the end.
//
//  events(state)                    -> [{ t, type, strength, id, detail }]   t in timeline seconds
//  plan(state, library, options)    -> { placements, skipped }               no change to the project
//  apply(state, placements, opts)   -> mutates state.audioClips / state.assets, returns { ok, added, removed, reason }
//
// Units: clips, titles, effects and audio clips are stored in source seconds (timeline seconds x project speed);
// everything this module returns is in timeline seconds. apply() converts back, as addAudioClip does.
// Sounds made here carry autoSfx:true, so a later run replaces them and leaves the person's own sounds alone.
// Same input, same output: the only choice (one of the top three library results) is seeded by the event id.
const node=typeof module==='object';
const lib=(file,name)=>{try{return node?require(file):root[name]||null;}catch(e){return null;}};
// Resolved when used, so the order of <script> tags in the window does not matter.
const D=()=>lib('./draft-v13.js','draftModelV13'),N=()=>lib('./draft-v155.js','draftModelV155'),T=()=>lib('./titles-v11.js','titleModelV11'),SP=()=>lib('./speed-v15.js','speedModelV15');
const EPS=1e-6,round=n=>Math.round(n*1000)/1000,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const speedOf=s=>Number(s.speed)>0?Number(s.speed):1;
const real=s=>(s.clips||[]).filter(c=>c.asset!=='blank'&&!c.gap);
const totalOf=s=>real(s).reduce((n,c)=>n+c.end-c.start,0)/speedOf(s);

// ---- tuning tables (data, not code)
// Per style: event type -> candidates tried in order. A candidate is used when its conditions hold and the library
// has a sound for it. Conditions: kind (detail.kind is one of), currency (the number is money), minT (event at or
// after this many seconds). maxLen caps the sound's length; then adds a second sound on the same frame when the
// event is at least then.minStrength strong (not in light density). null = no sound for that event in this style.
const DEFAULT={
 cut:[{category:'Whoosh',query:'short soft swish'}],
 transition:[{kind:['glitch'],category:'Glitch'},{kind:['flash','whip'],category:'Whoosh',query:'fast whip'},{kind:['zoom'],category:'Riser',query:'short',maxLen:1.5},{category:'Whoosh'}],
 titleIn:[{kind:['type'],category:'Click',query:'type'},{category:'Pop'},{category:'Click'}],
 titleOut:[{category:'Whoosh',query:'soft short'}],
 numberReveal:[{currency:true,category:'Cash'},{category:'Hit'},{category:'Cash'}],
 zoomIn:[{category:'Riser',query:'short',then:{category:'Impact',minStrength:.7}}],
 zoomOut:[{category:'Whoosh',query:'reverse soft'}],
 freeze:[{category:'Camera',query:'shutter'}],
 speedRamp:[{category:'Whoosh',query:'fast'}],
 hook:[{minT:1,category:'Riser'},{category:'Impact'},{category:'Riser'}],
 drop:[{category:'Impact'}],
 end:[{category:'Whoosh',query:'soft'}]
};
const RULES={
 default:DEFAULT,
 podcast:{...DEFAULT,
  cut:null,titleOut:null,end:null,speedRamp:null,
  transition:[{kind:['glitch'],category:'Glitch'},{category:'Whoosh',query:'soft'}],
  titleIn:[{category:'Paper'},{category:'Click'}],
  zoomIn:[{category:'Riser',query:'soft short'}],
  hook:[{category:'Impact',query:'soft'}]},
 'paper-collage':{...DEFAULT,
  cut:[{category:'Paper',query:'short'}],
  transition:[{kind:['glitch'],category:'Glitch'},{category:'Paper',query:'swipe'},{category:'Whoosh'}],
  titleIn:[{category:'Paper'},{category:'Pop'}],
  titleOut:[{category:'Paper',query:'slide'}]},
 energetic:{...DEFAULT,
  cut:[{category:'Whoosh',query:'fast short'}],
  numberReveal:[{category:'Cash'},{category:'Hit'}],
  zoomIn:[{category:'Riser',query:'short',then:{category:'Impact',minStrength:.55}}],
  end:[{category:'Impact'}]}
};
// Weakest event used, and the least time between two accents (seconds). hook and drop are always considered.
const DENSITY={light:{min:.6,gap:1},normal:{min:.4,gap:.7},rich:{min:.2,gap:.7}};
const ALWAYS=['hook','drop'];
// App volume (0-200, 100 = file level). About 70 for an accent on its own, 32 under speech (25-32 after the
// strength scale), so effects never fight the voice. Scaled by 0.8 + 0.2 x strength; an item's loudness (LUFS)
// nudges it toward targetLufs by at most maxTrimDb, so a hot file and a quiet one sit at about the same level.
const VOLUME={clear:70,underVoice:32,targetLufs:-18,maxTrimDb:3};
// Longest a sound may run (seconds), by category.
const CAPS={Riser:4,default:2.5};
const REUSE_GAP=5,LAST_GAP=.1,PICK_FROM=3;

// ---- helpers
const hash=str=>{let h=2166136261;for(const ch of String(str)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}return h>>>0;};
const frame=(t,fps)=>Math.round(t*fps)/fps;
function kindOf(type){const t=String(type||'');
 if(/glitch|pixelate|datamosh/.test(t))return'glitch';if(/^whip/.test(t))return'whip';if(/^(flash|white|lightleak)/.test(t))return'flash';
 if(/^(punch|spin|zoom)/.test(t))return'zoom';if(/^(slide|push|wipe)/.test(t))return t.split('-')[0];return t;}
// A held still between two parts of the same footage (draft-v155 freezeClip, or the editor's Freeze frame).
function isFreeze(s,clips,i){const c=clips[i];if(!c||c.kind!=='image')return false;if(c.freeze)return true;
 const a=(s.assets||[]).find(x=>x.id===c.asset),name=String(a?.name||a?.path||c.name||'');if(/(^|[\/\\])freeze-/i.test(name))return true;
 const p=clips[i-1],n=clips[i+1];return!!(p&&n&&p.kind==='video'&&p.asset===n.asset&&Math.abs(p.end-n.start)<.05);}
// "24%", "$1,200", "Rs 5 lakh", "3x": mostly a number. Currency is reported separately.
function numberText(text){const raw=String(text||'').trim();if(!raw)return null;
 const currency=/[$€£₹¥]|\b(rs\.?|inr|usd|eur|gbp)\b/i.test(raw),digits=(raw.match(/\d/g)||[]).length;
 const letters=(raw.replace(/\b(rs|inr|usd|eur|gbp|k|m|bn|b|x|cr|crore|lakh|lac|million|billion|percent|plus)\b/gi,'').match(/\p{L}/gu)||[]).length;
 return digits&&letters<=Math.max(1,digits/2)?{currency}:null;}
// How far into an animation the element "lands" (fraction of the unit's time), by easing.
const LAND={expo:.35,out:.45,spring:.25,back:.55,inOut:.7,linear:1};
function landing(e,num){
 const t=T();if(e.kind==='icon')return .7*LAND.spring/(e.animationSpeed||1);
 const m=t?.motions?.[e.animation]||t?.motions?.['mask-up'];if(!m||e.animation==='none')return 0;
 const sp=(num&&m.num)||m.main||m.all;if(!sp)return 0;
 const at=sp.count?sp.d+sp.count:sp.d+sp.t*(LAND[sp.e]??.5);return at/(e.animationSpeed||1);
}
// Spoken stretches of the edit (timeline seconds), from word timings (or line timings), gaps under 0.35 s joined.
function voiceRanges(s){
 const n=N(),d=D();let list=[];
 const words=n?.timedWords?n.timedWords(s):[];
 if(words.length)list=words.map(w=>[w.start,w.end]);else if(d?.transcript)list=d.transcript(s).map(l=>[l.start,l.end]);
 list.sort((a,b)=>a[0]-b[0]);const out=[];
 for(const [a,b] of list){const last=out.at(-1);if(last&&a-last[1]<.35)last[1]=Math.max(last[1],b);else out.push([a,b]);}
 return out.map(([a,b])=>[round(a),round(b)]);
}
const overlaps=(ranges,a,b)=>ranges.some(([x,y])=>x<b-EPS&&y>a+EPS);
const inside=(ranges,t,pad)=>ranges.some(([x,y])=>x<=t-pad&&y>=t+pad);

// ---- events
// Monotonic runs of a scale track: a rise or fall of more than 8% is one move, placed on its last key (its peak).
function scaleMoves(keys,c,clipAt,sp,source,push){
 const k=(keys||[]).filter(x=>Number.isFinite(x.t)&&Number.isFinite(x.v)).slice().sort((a,b)=>a.t-b.t);if(k.length<2)return;
 const close=(i0,i1)=>{if(i1<=i0)return;const a=k[i0],b=k[i1],r=b.v/(a.v||1);if(r<=1.08&&r>=.92)return;
  if(b.t<c.start-EPS||b.t>c.end+EPS)return;const at=x=>(clipAt+Math.max(c.start,Math.min(c.end,x))-c.start)/sp;
  const up=r>1;push({t:at(b.t),type:up?'zoomIn':'zoomOut',strength:clamp(up?.45+(r-1)*1.2:.3+(1-r)),id:`${source}:${c.id}:${i1}`,detail:{clipId:c.id,source,from:a.v,to:b.v,moveStart:round(at(a.t))}});};
 let i0=0,dir=0;
 for(let i=1;i<k.length;i++){const d=k[i].v-k[i-1].v,sg=Math.abs(d)<Math.abs(k[i-1].v)*.005?0:Math.sign(d);
  if(sg!==dir){close(i0,i-1);i0=i-1;dir=sg;}}
 close(i0,k.length-1);
}
const ZOOM_IN_FX=['a-zoom','a-punch','a-bounce','a-steps','a-blur','a-slowin'],ZOOM_OUT_FX=['a-slowout','a-stepback'];
function events(s){
 const sp=speedOf(s),clips=real(s),total=totalOf(s),out=[],push=e=>{if(Number.isFinite(e.t)&&e.t>=-EPS&&e.t<=total+EPS)out.push({...e,t:round(Math.max(0,e.t)),strength:round(clamp(e.strength))});};
 // main track: cuts, transitions, freeze frames, speed, motion and keyframed scale
 let at=0;
 clips.forEach((c,i)=>{
  const t=at/sp,prev=clips[i-1];
  if(i>0&&!isFreeze(s,clips,i)&&!isFreeze(s,clips,i-1)){
   const tr=c.transitionIn;
   if(tr&&tr.type&&tr.type!=='cut')push({t,type:'transition',strength:kindOf(tr.type)==='glitch'?.75:.7,id:'tr:'+c.id,detail:{clipId:c.id,type:tr.type,kind:kindOf(tr.type),duration:tr.duration??.4}});
   else if(!(prev.asset===c.asset&&Math.abs(prev.end-c.start)<1e-3&&!c.speed&&!prev.speed))push({t,type:'cut',strength:.35,id:'cut:'+c.id,detail:{clipId:c.id,sameShot:prev.asset===c.asset}});
  }
  if(isFreeze(s,clips,i))push({t,type:'freeze',strength:.8,id:'frz:'+c.id,detail:{clipId:c.id,hold:round((c.end-c.start)/sp)}});
  const pr=c.speed?.preset;
  if(pr){const src=c.speed.source||{},Dur=(src.end-src.start)||(c.end-c.start),model=SP(),copyAt=x=>model?.mapTime?model.mapTime(pr,Dur,x*Dur):x*(c.end-c.start),put=(x,str,k)=>{const ct=copyAt(x);if(ct<c.start-EPS||ct>c.end+EPS)return;push({t:(at+ct-c.start)/sp,type:'speedRamp',strength:str,id:`spd:${c.id}:${k}`,detail:{clipId:c.id,preset:pr.name||pr.value}});};
   if(pr.kind==='constant'){if(pr.value!==1&&i>0&&(clips[i-1].speed?.preset?.value??1)!==pr.value)put(0,.4,0);}
   else{const pts=model?.CURVES?.[pr.name]?.points||[];for(let k=1;k<pts.length;k++){const [x0,v0]=pts[k-1],[x1,v1]=pts[k],r=Math.max(v0,v1)/Math.max(.01,Math.min(v0,v1));if(r<1.8)continue;
    if(x1-x0<=.2)put((x0+x1)/2,.65,k);else put(x0,.4,k);}}}
  if(c.motion&&!c.motion.off)scaleMoves(c.motion.scale,c,at,sp,'motion',push);
  scaleMoves(c.keyframes?.scale,c,at,sp,'keys',push);
  at+=c.end-c.start;
 });
 // effects layers (camera moves)
 for(const z of s.zooms||[]){if(!(z.end>z.start))continue;const str=clamp(.35+(z.intensity??60)/100*.6+(z.fx==='a-punch'?.1:0)),st=z.start,en=z.end;
  if(z.mode==='fx'){
   if(ZOOM_IN_FX.includes(z.fx)){const peak=z.fx==='a-slowin'?en:Math.min(en,st+(z.easeIn??.4));push({t:peak/sp,type:'zoomIn',strength:str,id:'fx:'+z.id,detail:{effectId:z.id,fx:z.fx,moveStart:round(st/sp)}});
    if(z.fx!=='a-slowin'&&(z.easeOut??0)>0&&en-st>.3)push({t:(en-z.easeOut/2)/sp,type:'zoomOut',strength:.3,id:'fxo:'+z.id,detail:{effectId:z.id,fx:z.fx}});}
   else if(ZOOM_OUT_FX.includes(z.fx))push({t:(z.fx==='a-slowout'?en:Math.min(en,st+(z.easeIn??.4)))/sp,type:'zoomOut',strength:clamp(str-.15),id:'fx:'+z.id,detail:{effectId:z.id,fx:z.fx}});
  }else{push({t:Math.min(en,st+Math.min(.4,(en-st)/3))/sp,type:'zoomIn',strength:str,id:'z:'+z.id,detail:{effectId:z.id,moveStart:round(st/sp)}});push({t:en/sp,type:'zoomOut',strength:.3,id:'zo:'+z.id,detail:{effectId:z.id}});}
 }
 // titles, text, icons and cards
 const t11=T();
 for(const e of s.elements||[]){if(['blur','cover','tracking-blur'].includes(e.kind)||!(e.end>e.start))continue;
  const num=e.kind!=='icon'&&numberText(e.text),preset=t11?.preset?.(e.templateId),land=Math.min(e.end-e.start,landing(e,!!num)),motion=e.animation||'';
  const kind=e.kind==='icon'?'icon':motion==='type-on'?'type':e.kind==='lower'?'lower':t11?.shapes?.includes(preset?.layout)?'shape':'title';
  const big=(e.size||0)>=50||['slam','bounce','word-pop'].includes(motion);
  if(num)push({t:(e.start+land)/sp,type:'numberReveal',strength:.8,id:'num:'+e.id,detail:{elementId:e.id,text:String(e.text).slice(0,40),currency:num.currency,kind}});
  else push({t:(e.start+land)/sp,type:'titleIn',strength:kind==='shape'?.4:kind==='lower'||kind==='icon'?.45:big?.65:.55,id:'in:'+e.id,detail:{elementId:e.id,kind,animation:motion||'none',...(e.text?{text:String(e.text).slice(0,40)}:{})}});
  if(e.animateOut!==false&&e.end/sp<total-.3){const out=Math.min(.4/(e.animationSpeed||1),(e.end-e.start)*.25);push({t:(e.end-out/2)/sp,type:'titleOut',strength:.25,id:'out:'+e.id,detail:{elementId:e.id,kind}});}
 }
 // the drop: the strongest beat. With no strengths from the analysis, the downbeat nearest a third of the way in.
 const n=N();
 if(s.beats&&n?.beatLine){const line=n.beatLine(s).map(b=>({...b,t:b.t/sp})).filter(b=>b.t>=0&&b.t<=total);
  if(line.length){const b=s.beats,src=(s.audioClips||[]).find(x=>x.id===b.source?.id),toLine=ft=>src?(src.start+(ft-(src.sourceIn||0))/Math.max(.25,Math.min(4,+src.speed||1)))/sp:null;let pick=null;
   if(Array.isArray(b.strengths)&&b.strengths.length===(b.times||[]).length){let best=-1;b.times.forEach((ft,i)=>{const lt=toLine(ft);if(lt!=null&&lt>=0&&lt<=total&&b.strengths[i]>best){best=b.strengths[i];pick=lt;}});}
   if(pick==null&&Number.isFinite(b.drop))pick=toLine(b.drop);
   if(pick==null){const pool=line.some(x=>x.down)?line.filter(x=>x.down):line;pick=pool.reduce((a,x)=>Math.abs(x.t-total/3)<Math.abs(a.t-total/3)?x:a).t;}
   if(pick!=null)push({t:pick,type:'drop',strength:1,id:'drop',detail:{bpm:b.bpm}});}}
 // the hook: on the first thing that happens in the first 1.5 s, else the first frame
 const first=out.filter(e=>e.t<=1.5&&!['cut','titleOut','zoomOut','drop'].includes(e.type)).sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id))[0];
 if(total>0)push({t:first?first.t:0,type:'hook',strength:.9,id:'hook',detail:first?{on:first.id}:{}});
 if(total>2)push({t:total-.5,type:'end',strength:.4,id:'end',detail:{}});
 return out.sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id));
}

// ---- plan
function ruleFor(rules,ev){
 const list=rules[ev.type];if(!list)return[];
 return list.filter(c=>(!c.kind||c.kind.includes(ev.detail?.kind))&&(c.currency===undefined||!!ev.detail?.currency===c.currency)&&(c.minT===undefined||ev.t>=c.minT));
}
function search(library,q){try{return(library?.search?.(q)||[]).filter(x=>x&&x.id!=null);}catch(e){return[];}}
// Up to three library results, minus excluded ids; picks one with the event id as the seed.
function choose(library,cand,ev,exclude,last){
 const base={category:cand.category,limit:8,...(cand.maxLen?{maxDuration:Math.max(cand.maxLen,4)}:{}),...(cand.category==='Riser'?{minDuration:.5}:{})};
 const tries=[[cand.query,exclude],[undefined,exclude],[cand.query,new Set(last?[last]:[])],[undefined,new Set(last?[last]:[])]];
 for(const [query,ex] of tries){const got=search(library,{...base,...(query?{query}:{}),excludeIds:[...ex]}).filter(x=>!ex.has(x.id));
  if(got.length){const top=got.slice(0,PICK_FROM);return top[hash(ev.id+'|'+cand.category)%top.length];}}
 return null;
}
function volumeFor(item,strength,underVoice){
 let v=(underVoice?VOLUME.underVoice:VOLUME.clear)*(.8+.2*strength);
 if(Number.isFinite(item.loudness))v*=Math.pow(10,clamp(VOLUME.targetLufs-item.loudness,-VOLUME.maxTrimDb,VOLUME.maxTrimDb)/20);
 return Math.max(1,Math.min(200,Math.round(v)));
}
function plan(state,library,options={}){
 const s=state,style=RULES[options.style]?options.style:'default',rules=RULES[style],dens=DENSITY[options.density]||DENSITY.normal;
 const fps=Number(options.fps)>0?Number(options.fps):Number(s.fps)>0?Number(s.fps):30,total=totalOf(s),sp=speedOf(s);
 const voice=Array.isArray(options.voiceRanges)?options.voiceRanges.filter(r=>Array.isArray(r)&&r[1]>r[0]):voiceRanges(s);
 // sounds already there that the person (or the editor's transition sounds) put on: their events are covered
 const existing=(s.audioClips||[]).filter(x=>!x.autoSfx&&(x.sfx||x.auto)).map(x=>[x.start/sp,x.end/sp]);
 const skipped=[],skip=(ev,reason)=>skipped.push({eventId:ev.id,reason});
 const all=events(s).map(e=>({...e,t:frame(e.t,fps)})),ok=[];
 for(const ev of all){
  if(ev.t>total-LAST_GAP-EPS){skip(ev,'too close to the end of the video');continue;}
  if(!rules[ev.type]){skip(ev,`no sound for ${ev.type} in the ${style} style`);continue;}
  if(ev.type==='cut'&&inside(voice,ev.t,.15)){skip(ev,'plain cut inside speech');continue;}
  if(!ALWAYS.includes(ev.type)&&ev.strength<dens.min-EPS){skip(ev,'too weak for this density');continue;}
  if(existing.some(([a,b])=>a<=ev.t+.05&&b>=ev.t-.05&&a>=ev.t-2.5)){skip(ev,'already has a sound');continue;}
  if(!ruleFor(rules,ev).length){skip(ev,`no sound for ${ev.type} in the ${style} style`);continue;}
  ok.push(ev);
 }
 // restraint: one accent per gap, the stronger event wins (hook and drop first on a tie)
 const rank=[...ok].sort((a,b)=>b.strength-a.strength||ALWAYS.includes(b.type)-ALWAYS.includes(a.type)||a.t-b.t||a.id.localeCompare(b.id)),kept=[];
 for(const ev of rank){const near=kept.find(k=>Math.abs(k.t-ev.t)<dens.gap-EPS);if(near)skip(ev,'within '+dens.gap+' s of '+near.id);else kept.push(ev);}
 kept.sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id));
 const placements=[];
 for(const ev of kept){
  const recent=new Set(placements.filter(p=>ev.t-p.hit<REUSE_GAP).map(p=>p.itemId)),last=placements.at(-1)?.itemId;if(last!=null)recent.add(last);
  let made=null;
  for(const cand of ruleFor(rules,ev)){const item=choose(library,cand,ev,recent,last);if(!item)continue;made={cand,item};break;}
  if(!made){skip(ev,'no matching sound in the library');continue;}
  // the peak lands on the event frame; a build longer than the cap (or than the time before the event) starts
  // part way into the file instead, so a riser always reaches its peak
  const add=(cand,item,eventId,why)=>{const peak=Math.max(0,+item.peakAt||0),cap=Math.min(CAPS[item.category||cand.category]??CAPS.default,cand.maxLen??Infinity);
   const lead=Math.min(peak,ev.t,Math.max(.05,cap-.15)),start=Math.max(0,frame(ev.t-lead,fps)),sourceIn=round(Math.max(0,peak-(ev.t-start)));
   placements.push({t:start,hit:ev.t,itemId:item.id,name:item.name||String(item.id),category:item.category||cand.category,volume:0,sourceIn,duration:0,reason:why,eventId,_item:item,_cand:cand,_strength:ev.strength});};
  add(made.cand,made.item,ev.id,`${ev.type}${ev.detail?.kind?' ('+ev.detail.kind+')':''} at ${ev.t.toFixed(2)} s`);
  const then=made.cand.then;
  if(then&&options.density!=='light'&&ev.strength>=(then.minStrength??0)){const ex=new Set([...recent,made.item.id]),it=choose(library,then,{id:ev.id+':then'},ex,made.item.id);if(it)add(then,it,ev.id,`${then.category} on the peak of ${ev.type} at ${ev.t.toFixed(2)} s`);}
 }
 // lengths: no longer than the file, the category cap, the next sound or the end of the video; volume by speech
 placements.sort((a,b)=>a.t-b.t||a.hit-b.hit);
 for(const [i,p] of placements.entries()){
  const item=p._item,cap=Math.min(CAPS[p.category]??CAPS.default,p._cand.maxLen??Infinity),avail=Math.max(0,(+item.duration||cap)-p.sourceIn);
  const next=placements.slice(i+1).find(q=>q.eventId!==p.eventId&&q.t>p.t+EPS),hitAt=(p.hit-p.t)+.12;
  let len=Math.min(avail,cap,total-p.t);if(next)len=Math.min(len,Math.max(hitAt,next.t-p.t));
  p.duration=round(Math.max(.1,Math.min(len,total-p.t)));
  p.volume=volumeFor(item,p._strength,overlaps(voice,p.t,p.t+p.duration));if(p.duration<avail-.05)p.fadeOut=round(Math.min(.15,p.duration/4));
 }
 return{placements:placements.filter(p=>p.duration>=.1).map(({_item,_cand,_strength,...p})=>p),skipped,style,density:options.density in DENSITY?options.density:'normal',fps};
}

// ---- apply
// Why the automatic sounds can't change, or null. Locks: state.locks, a locked audio track (new tracks or the older
// per-name switches), or a locked automatic sound.
function lockReason(s){
 const L=s.locks;if(L&&(Array.isArray(L)?L.length:typeof L==='object'?Object.values(L).some(Boolean):true))return'The project has locks on. Unlock it to add sound effects.';
 if(Object.entries(s.lockedTracks||{}).some(([k,v])=>v&&/^audio/i.test(k)))return'The audio track is locked. Unlock it to add sound effects.';
 if((s.timelineTracks||[]).some(t=>t.group==='audio'&&t.locked))return'An audio track is locked. Unlock it to add sound effects.';
 if((s.audioClips||[]).some(x=>x.autoSfx&&x.locked))return'An automatic sound is locked. Unlock it to replace the sounds.';
 try{const n=N();if(n?.lockedItems&&n.lockedItems(s).some(e=>e.type==='audioClip'&&e.item?.autoSfx))return'An automatic sound is on a locked track.';}catch(e){}
 return null;
}
const uuid=()=>root.crypto.randomUUID();
function apply(state,placements,options={}){
 const s=state,why=lockReason(s);if(why)return{ok:false,reason:why,added:0,removed:0};
 const sp=speedOf(s),total=totalOf(s),before=(s.audioClips||[]).length;
 s.audioClips=(s.audioClips||[]).filter(x=>!x.autoSfx);const removed=before-s.audioClips.length;s.assets=s.assets||[];
 const ids=[],skipped=[];
 for(const p of placements||[]){
  if(s.audioClips.length>=1000){skipped.push({eventId:p.eventId,reason:'1,000 sounds at most'});continue;}
  let asset=options.assetFor?options.assetFor({id:p.itemId,name:p.name,category:p.category}):(s.assets.find(a=>a.id===p.itemId)||null);
  if(!asset||asset.id==null){skipped.push({eventId:p.eventId,reason:'no file for '+p.name});continue;}
  if(!s.assets.some(a=>a.id===asset.id))s.assets.push(JSON.parse(JSON.stringify(asset)));
  const st=Math.max(0,+p.t||0),len=Math.min(+p.duration||0,total-st);if(len<.1){skipped.push({eventId:p.eventId,reason:'no room before the end'});continue;}
  const x={id:'a'+uuid(),asset:asset.id,name:p.name||asset.name,start:st*sp,end:(st+len)*sp,sourceIn:+p.sourceIn||0,volume:Math.max(0,Math.min(200,Math.round(+p.volume||0))),sfx:true,autoSfx:true,...(p.fadeOut?{fadeOut:p.fadeOut}:{}),...(p.eventId?{autoEvent:p.eventId}:{})};
  s.audioClips.push(x);ids.push(x.id);
 }
 return{ok:true,added:ids.length,removed,audio_ids:ids,...(skipped.length?{skipped}:{})};
}

const api={RULES,DENSITY,VOLUME,CAPS,ALWAYS,events,plan,apply,lockReason,voiceRanges,numberText};
if(node)module.exports=api;else root.soundDesignV17=api;
})(globalThis);
