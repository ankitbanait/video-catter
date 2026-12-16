(function(root){
'use strict';
/* 0.22: the story plan of a long video and its chapters on the timeline. Pure: works on a project's state.
   state.story = {title, about, chapters: [{id, title, about, beats: [{id, say, show, title, seconds, shots: [{shot|asset_id, start, end, text}]}]}], approved: {chapter id: mark}, built: {chapter id: {plan, cut}}}
   A chapter is approved by the person, in the window, as it reads at that moment: `mark` is a short hash of its words and shots, so a later change
   asks again, for that chapter only. Clips, titles and sounds made for a chapter carry `chapter`; its place on the timeline is worked out from its
   clips, so it survives cuts and moves. Rebuilding or removing a chapter never changes another one.
   0.24, voice-led: state.story.voice = {beat id: {asset, name, in, seconds, words: [[seconds, word]], mark, voice}}. A beat with a voice is as long as
   its voice, its shots can start on a word (shots[].on), and when a line gets a new voice only the shots of that line are timed again (retime). */
const node=typeof module==='object'&&module.exports,fail=m=>{throw Object.assign(Error(m),{plain:true});};
const r2=n=>Math.round(n*100)/100,text=(v,n)=>String(v??'').replace(/[ \t]+/g,' ').trim().slice(0,n),uid=()=>(root.crypto||require('node:crypto').webcrypto).randomUUID();
const MAX_CHAPTERS=40,MAX_BEATS=60,MIN=.6,WPS=2.4,LISTS=['elements','overlays','audioClips','zooms'];
const UNDER=18; // the clip's own sound under a narrated line, percent
const st0=s=>s.story?.voice||{};
const real=s=>(s.clips||[]).filter(c=>c.asset!=='blank'),len=l=>l.reduce((n,c)=>n+c.end-c.start,0);
const hash=v=>{let a=0x811c9dc5,b=0x1000193;for(const ch of JSON.stringify(v)){const c=ch.codePointAt(0);a=Math.imul(a^c,0x01000193)>>>0;b=Math.imul(b+c,0x85ebca6b)>>>0;b^=b>>>13;}return (a>>>0).toString(36)+(b>>>0).toString(36);};

// ---- the plan
const spoken=b=>b.say?b.say.split(/\s+/).filter(Boolean).length/WPS+.4:0;
const LEAD=.12,TAIL=.33,bare=w=>String(w).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu,''),markOf=b=>hash(b.say);
// The voice of a beat, when it still says the beat's words
const voiceOf=(s,b)=>{const v=b.say&&s.story?.voice?.[b.id];return v&&v.mark===markOf(b)?v:null;};
const timeOf=(s,b)=>{const v=voiceOf(s,b);return v?r2(Math.max(b.seconds||0,LEAD+v.seconds+TAIL)):secondsOf(b);};
// How long a beat is: what was asked for, else its narration, else its shots, else four seconds.
const secondsOf=b=>r2(b.seconds||spoken(b)||b.shots.reduce((n,x)=>n+Math.max(0,(x.end??0)-(x.start??0)),0)||4);
function beat(b,i,where){
 const at=`${where}, beat ${i+1}`,shots=(Array.isArray(b.shots)?b.shots:[]).slice(0,40).map((x,k)=>{if(!x||!(x.shot||x.asset_id))fail(`${at}, shot ${k+1}: give shot (an id from search_footage) or asset_id.`);
  const o=x.shot?{shot:text(x.shot,20)}:{asset_id:text(x.asset_id,80)};for(const p of ['start','end'])if(x[p]!=null){const n=+x[p];if(!Number.isFinite(n)||n<0||n>86400)fail(`${at}, shot ${k+1}: ${p} must be seconds in the file.`);o[p]=r2(n);}
  if(o.start!=null&&o.end!=null&&o.end-o.start<.2)fail(`${at}, shot ${k+1}: end must come after start.`);if(x.text)o.text=text(x.text,200);if(x.on)o.on=text(x.on,120);return o;});
 const out={id:/^[\w-]{1,40}$/.test(b.id||'')?b.id:'b'+uid().slice(0,8),say:text(b.say,2000),show:text(b.show,600),title:text(b.title,160),shots};
 if(b.seconds!=null){const n=+b.seconds;if(!(n>=.6&&n<=600))fail(`${at}: seconds must be 0.6 to 600.`);out.seconds=r2(n);}
 if(!out.say&&!out.show&&!shots.length&&!out.title)fail(`${at} is empty. Give say, show or shots.`);return out;}
function chapter(c,i){const name=text(c.title,120);if(!name)fail(`Chapter ${i+1} needs a title.`);if(!Array.isArray(c.beats)||!c.beats.length)fail(`Chapter "${name}" has no beats.`);if(c.beats.length>MAX_BEATS)fail(`Chapter "${name}" has more than ${MAX_BEATS} beats. Split it.`);
 const beats=c.beats.map((b,k)=>beat(b||{},k,`Chapter "${name}"`)),seen=new Set();for(const b of beats){if(seen.has(b.id))b.id='b'+uid().slice(0,8);seen.add(b.id);}
 return{id:/^[\w-]{1,40}$/.test(c.id||'')?c.id:'c'+uid().slice(0,8),title:name,about:text(c.about,600),beats};}
const planOf=c=>hash([c.title,c.about,c.beats.map(b=>[b.say,b.show,b.title,b.seconds||0,b.shots.map(x=>[x.shot||x.asset_id,x.start??null,x.end??null,...(x.on?[x.on]:[])])])]);
const picsOf=c=>hash(c.beats.map(b=>[b.id,b.show,b.title,b.shots.map(x=>[x.shot||x.asset_id,x.start??null,x.end??null,x.on||''])]));
/* Saves a whole plan, or only the chapters given (merge). An approval holds only while the chapter reads as it did (needed, view). */
function save(s,a){
 const old=s.story||null,list=(Array.isArray(a.chapters)?a.chapters:[]).map(chapter);if(!list.length&&!old)fail('Give at least one chapter.');
 const ids=new Set();for(const c of list){if(ids.has(c.id))fail(`Two chapters have the id "${c.id}".`);ids.add(c.id);}
 {const used=new Set((old?.chapters||[]).filter(c=>a.merge&&!ids.has(c.id)).flatMap(c=>c.beats.map(b=>b.id)));for(const c of list)for(const b of c.beats){if(used.has(b.id))b.id='b'+uid().slice(0,8);used.add(b.id);}}
 let chapters=list;if(a.merge&&old){chapters=old.chapters.map(c=>list.find(x=>x.id===c.id)||c);chapters.push(...list.filter(c=>!old.chapters.some(o=>o.id===c.id)));}else if(!list.length)chapters=old.chapters;
 if(a.order){const want=a.order.map(String);if(want.length!==chapters.length||chapters.some(c=>!want.includes(c.id)))fail('order must name every chapter once.');chapters=want.map(id=>chapters.find(c=>c.id===id));}
 if(chapters.length>MAX_CHAPTERS)fail(MAX_CHAPTERS+' chapters at most.');
 const gone=old?old.chapters.filter(c=>!chapters.some(x=>x.id===c.id)&&range(s,c.id)):[];if(gone.length)fail(`"${gone[0].title}" is on the timeline. Remove it there first with remove_chapter, or save with merge true.`);
 const approved={},built={};for(const c of chapters){if(old?.approved?.[c.id])approved[c.id]=old.approved[c.id];if(old?.built?.[c.id])built[c.id]=old.built[c.id];}
 const live=new Set(chapters.flatMap(c=>c.beats.map(b=>b.id))),voice=Object.fromEntries(Object.entries(old?.voice||{}).filter(([k])=>live.has(k)));
 s.story={title:text(a.title??old?.title,160),about:text(a.about??old?.about,1000),chapters,approved,built,...(Object.keys(voice).length?{voice}:{})};return view(s);}
const storyOf=s=>s.story?.chapters?.length?s.story:fail('This project has no story plan yet. Write one with save_story.');
const chapterOf=(s,id)=>storyOf(s).chapters.find(c=>c.id===id)||fail(`There is no chapter with id "${id}". Use get_story.`);

// ---- the timeline
/* Where a chapter is: from its first clip to its last, in timeline seconds before the project's speed. Clips put in between by hand belong to it. */
function range(s,id){const l=real(s);let i=l.findIndex(c=>c.chapter===id);if(i<0)return null;let j=l.length-1;while(l[j].chapter!==id)j--;
 // a clip that was moved far away, past another chapter, does not stretch the range over that chapter
 for(let k=i+1;k<=j;k++)if(l[k].chapter&&l[k].chapter!==id){j=k-1;while(l[j].chapter!==id)j--;break;}
 const start=len(l.slice(0,i));return{from:i,to:j+1,start,end:start+len(l.slice(i,j+1))};}
const inside=(e,r)=>e.start>=r.start-.02&&e.start<r.end-.02&&e.end<=r.end+.6;
// What a chapter looks like now, to notice work done in it since it was built (the row a title sits on is given by the app when it is saved)
const cutOf=(s,r)=>hash([real(s).slice(r.from,r.to).map(c=>[c.asset,r2(c.start),r2(c.end),c.look||0,c.adjustments||0,c.transform||0,c.keyframes||0,c.volume??100,...(c.masks?[c.masks]:[])]),LISTS.map(k=>(s[k]||[]).filter(e=>inside(e,r)).map(e=>({...e,id:0,trackId:0,start:r2(e.start-r.start),end:r2(e.end-r.start)})))]);
/* Cuts the shots of one beat to its length: every shot gets a share in proportion to what it has, none shorter than MIN, and
   a shot may run on to the end of its source when the others are too short. media[key] = {asset, start, end, best, image} */
function fit(want,list){
 const has=list.map(x=>x.image?600:Math.max(0,x.end-x.start)),total=has.reduce((a,b)=>a+Math.min(b,want),0);let out;
 if(!list.length)return{lengths:[],short:want};let use=list.length;while(use>1&&want/use<MIN)use--; // too many shots for a short beat
 const base=has.slice(0,use).map(h=>Math.min(h,want));const even=want/use;out=base.map(b=>Math.min(b,even));let left=want-out.reduce((a,b)=>a+b,0);
 for(let n=0;n<use&&left>1e-6;n++){const free=out.map((o,i)=>has[i]-o),open=free.filter(f=>f>1e-6).length;if(!open)break;const each=left/open;out=out.map((o,i)=>free[i]>1e-6?o+Math.min(free[i],each):o);left=want-out.reduce((a,b)=>a+b,0);}
 return{lengths:out,short:Math.max(0,r2(left)),unused:list.length-use};}
/* Where the shots of a beat change when some of them start on a word: the cue splits the beat, and the shots between two cues share that stretch. */
function cueOf(v,phrase,after){const want=String(phrase||'').split(/\s+/).map(bare).filter(Boolean),ws=v?.words||[];if(!want.length)return null;
 for(let i=0;i+want.length<=ws.length;i++)if(ws[i][0]+LEAD>after&&want.every((w,k)=>bare(ws[i+k][1])===w))return ws[i][0]+LEAD;return null;}
function timing(want,list,cues){const at=[0];let last=0;const missed=[],parts=[{from:0,t:0}];
 cues.forEach((c,i)=>{if(!i||c==null)return;if(typeof c!=='number'||c<last+MIN||c>want-MIN){missed.push(i);return;}parts.push({from:i,t:c});last=c;});
 const lengths=[];let short=0,unused=0;parts.forEach((p,k)=>{const end=parts[k+1],sub=list.slice(p.from,end?end.from:list.length),f=fit((end?end.t:want)-p.t,sub);for(let i=0;i<sub.length;i++)lengths.push(f.lengths[i]||0);short+=f.short;unused+=f.unused||0;});
 return{lengths,short:r2(short),unused,missed};}
const keyOf=x=>x.shot||x.asset_id+'@'+(x.start??0);
function needed(s,id){const c=chapterOf(s,id);if(storyOf(s).approved?.[id]!==planOf(c))fail(`"${c.title}" is not approved yet. The person reads the plan in Video Catter (Story, above the timeline) and presses Approve. Nothing is built before that.`);
 const none=c.beats.findIndex(b=>!b.shots.length);if(none>=0)fail(`Beat ${none+1} of "${c.title}" has no shots. Find some with search_footage and save the chapter again.`);return c.beats.flatMap(b=>b.shots);}
/* Puts a chapter on the timeline in the place its order gives it, replacing what it had. media: key -> {asset (a media record), start, end, best, image} */
function build(s,id,media,{discard=false,titles=null,fps=30,say=null}={}){
 needed(s,id);const st=s.story,c=chapterOf(s,id),sp=+s.speed||1,old=range(s,id),made=[],notes=[],marks=[];
 if(old&&!discard&&st.built?.[id]&&st.built[id].cut!==cutOf(s,old))fail(`"${c.title}" was changed on the timeline after it was built. Building it again replaces that work: ask the person, then call again with discard_changes true.`);
 let exact=0,t=0;const snap=x=>Math.round(x*fps/sp+1e-9)/fps*sp;
 c.beats.forEach((b,bi)=>{const v=voiceOf(s,b),want=timeOf(s,b);let after=0;const cues=b.shots.map((x,i)=>{if(!x.on||!i)return null;const c=cueOf(v,x.on,after);if(c==null)return v?'missed':null;after=c;return c;}),list=b.shots.map(x=>{const m=media[keyOf(x)];if(!m?.asset)fail(`A shot of beat ${bi+1} could not be found: ${x.text||x.shot||x.asset_id}.`);return{...m,image:m.asset.kind==='image',start:x.start??m.best?.[0]??m.start??0,end:x.end??m.end??m.asset.duration};});
  // a shot that starts at its steadiest part may begin earlier when the beat needs the room
  const f0=timing(want,list,cues);if(f0.short>0)list.forEach((m,i)=>{if(!m.image&&b.shots[i].start==null&&m.best)m.start=media[keyOf(b.shots[i])].start;});const f=timing(want,list,cues),from=t;
  f.lengths.forEach((l,i)=>{const m=list[i];exact+=l*sp;let d=snap(exact)-t;if(d<.04)return;const limit=m.image?3600:m.asset.duration||m.end,start=m.image?0:m.start;if(!m.image&&start+d>limit)d=limit-start;
   made.push({id:uid(),asset:m.asset.id,name:m.asset.name,kind:m.asset.kind,start,end:start+d,limit,chapter:id,beat:b.id,...(v&&m.asset.hasAudio?{volume:UNDER}:{})});t+=d;});
  if(f.short>.15)notes.push(`Beat ${bi+1} is ${f.short} s shorter than planned: its shots are too short. Add a shot or lower seconds.`);for(const i of f.missed)notes.push(`Beat ${bi+1}, shot ${i+1}: the words "${b.shots[i].on}" were not found in the voice (or come too close to the shot before), so it shares the time instead.`);if(f.unused)notes.push(`Beat ${bi+1} is too short for all its shots; ${f.unused} left out.`);
  marks.push({beat:b.id,from,to:t,title:b.title,say:b.say,voice:v});});
 if(real(s).length-(old?old.to-old.from:0)+made.length>1000)fail('A project can hold 1,000 clips at most.');
 for(const m of Object.values(media))if(!(s.assets||[]).some(a=>a.id===m.asset.id))s.assets=[...(s.assets||[]),m.asset];
 const at=put(s,id,made,old);
 if(titles)for(const m of marks)if(m.title)titles(s,m.title,at+m.from,at+Math.min(m.to,m.from+Math.max(2.5*sp,Math.min(4*sp,m.to-m.from))),id);
 if(say)for(const m of marks)if(m.voice)say(s,m.voice,at+m.from+LEAD*sp,m.beat,id);
 const now=range(s,id);st.built={...(st.built||{}),[id]:{plan:planOf(c),pics:picsOf(c),cut:cutOf(s,now)}};
 return{chapter_id:id,title:c.title,start:r2(now.start/sp),end:r2(now.end/sp),clips:made.length,beats:marks.map(m=>({beat:m.beat,start:r2((at+m.from)/sp),end:r2((at+m.to)/sp),...(m.say?{say:m.say,...(m.voice?{voice:true}:{})}:{})})),...(notes.length?{notes}:{})};}
// Swaps the clips of a chapter and moves everything after it. What lay over the old cut goes with it; what runs across its edge is kept.
function put(s,id,clips,old){
 const l=real(s),order=s.story.chapters.map(c=>c.id),me=order.indexOf(id);let i;
 if(old)i=old.from;else{i=l.length;for(let k=me-1;k>=0;k--){const r=range(s,order[k]);if(r){i=r.to;break;}if(k===0)i=-1;}
  if(me===0||i===-1){i=l.length;for(let k=me+1;k<order.length;k++){const r=range(s,order[k]);if(r){i=r.from;break;}}}
  if(me>0&&i===l.length&&!order.slice(0,me).some(x=>range(s,x)))for(let k=me+1;k<order.length;k++){const r=range(s,order[k]);if(r){i=r.from;break;}}}
 const a=len(l.slice(0,i)),b=old?old.end:a,delta=len(clips)-(b-a),r={start:a,end:b};
 for(const k of LISTS)if(Array.isArray(s[k]))s[k]=s[k].flatMap(e=>{
  if(old&&(e.chapter===id||inside(e,r)))return[];if(e.start>=b-.02)return[{...e,start:e.start+delta,end:e.end+delta}];if(e.end<=a+.02||!old)return[e];
  if(k==='audioClips')return[e]; // music and long narration play on
  if(e.start<a&&e.end>=b-.02)return[{...e,end:e.end+delta}];if(e.start<a)return[{...e,end:a}];return[{...e,start:b+delta,end:e.end+delta}];}).filter(e=>e.end-e.start>.05);
 for(const k of ['music','voiceover'])if(s[k]?.start>=b-.02&&s[k].start>0)s[k]={...s[k],start:s[k].start+delta,...(Number.isFinite(s[k].end)?{end:s[k].end+delta}:{})};
 if(Array.isArray(s.markers))s.markers=s.markers.filter(m=>!(old&&m.t>a+.02&&m.t<b-.02)).map(m=>m.t>=b-.02&&(b>a||m.t>a+.02)?{...m,t:m.t+delta}:m);
 s.clips=[...l.slice(0,i),...clips,...l.slice(old?old.to:i)];if(s.clips[0]?.transitionIn)delete s.clips[0].transitionIn;
 const total=len(s.clips);for(const k of LISTS)if(Array.isArray(s[k]))s[k]=s[k].filter(e=>e.start<total-.04).map(e=>e.end>total?{...e,end:total}:e);
 s.selected=Math.min(s.selected||0,Math.max(0,s.clips.length-1));return a;}
// ---- the voice
/* Keeps a voice for beats: voices = {beat id: {asset, name, in, seconds, words, voice}} */
function setVoices(s,id,voices){const c=chapterOf(s,id),st=s.story;st.voice={...(st.voice||{})};const longer=[];for(const [k,v]of Object.entries(voices)){const b=c.beats.find(x=>x.id===k);if(!b)fail(`There is no beat with id "${k}" in "${c.title}".`);if(!b.say)fail('A beat without narration cannot have a voice.');
  const was=st.voice[k];if(was&&was.asset===v.asset&&Math.abs(was.seconds-v.seconds)>.05)longer.push(k);
  st.voice[k]={asset:v.asset,name:text(v.name,200),in:r2(v.in||0),seconds:Math.round(v.seconds*1000)/1000,words:(v.words||[]).slice(0,600).map(w=>[r2(w[0]),text(w[1],60)]),mark:markOf(b),voice:text(v.voice,120)};}return longer;}// lines of the same file that now last longer or shorter
// Beats of a chapter whose narration has no voice, or one that says other words than the plan does now
const unvoiced=(s,id)=>chapterOf(s,id).beats.filter(b=>b.say&&!voiceOf(s,b)).map(b=>b.id);
const spokenNow=(s,id,b)=>(s.audioClips||[]).find(x=>x.role==='voice'&&x.chapter===id&&x.beat===b.id);
/* Times the shots of the lines whose voice changed again, in a chapter that is on the timeline. The other lines, and the work done in them, stay;
   what comes after moves along. A title over a line keeps its place in it. */
function retime(s,id,{say,fps=30,only=null,again=[]}={}){
 const c=chapterOf(s,id),st=s.story,sp=+s.speed||1,first=range(s,id);if(!first)fail(`"${c.title}" is not on the timeline yet. Use build_chapter.`);if(st.approved?.[id]!==planOf(c))fail(`"${c.title}" is not approved yet. The person reads the new words in Video Catter (Story) and presses Approve.`);
 const b0=st.built?.[id],touched=!b0||b0.cut!==cutOf(s,first),done=[],notes=[];
 for(const [bi,b]of c.beats.entries()){const v=voiceOf(s,b);if(!v||(only&&!only.includes(b.id)))continue;const have=spokenNow(s,id,b);if(have&&!again.includes(b.id)&&have.asset===v.asset&&Math.abs((have.sourceIn||0)-v.in)<.01)continue;
  const l=real(s),i=l.findIndex(k=>k.chapter===id&&k.beat===b.id);if(i<0){notes.push(`Beat ${bi+1} has no shots on the timeline, so its voice was not placed.`);continue;}let j=i;while(j+1<l.length&&l[j+1].chapter===id&&l[j+1].beat===b.id)j++;
  const from=len(l.slice(0,i)),mine=l.slice(i,j+1),old=len(mine),want=timeOf(s,b)*sp,room=mine.map(k=>k.kind==='image'?600:Math.max(k.end-k.start,(k.limit||k.end)-k.start));let after=0;
  const cued=mine.length===b.shots.length&&b.shots.some((x,n)=>n&&x.on),cues=b.shots.map((x,n)=>{if(!x.on||!n)return null;const q=cueOf(v,x.on,after);if(q!=null)after=q;return q==null?null:q*sp;});let lengths;
  if(cued)lengths=timing(want,mine.map((k,n)=>({start:0,end:room[n]})),cues).lengths;else{lengths=mine.map((k,n)=>Math.min(room[n],(k.end-k.start)*want/old));let left=want-lengths.reduce((a,x)=>a+x,0);for(let n=0;n<mine.length&&left>1e-6;n++){const open=lengths.map((x,q)=>room[q]-x>1e-6?q:-1).filter(q=>q>=0);if(!open.length)break;const each=left/open.length;for(const q of open){const add=Math.min(each,room[q]-lengths[q]);lengths[q]+=add;left-=add;}}}
  let exact=0,t=0;/* lengths in whole frames, wherever the line starts */const snap=x=>Math.round(x*fps/sp+1e-9)/fps*sp,fresh=[];mine.forEach((k,n)=>{exact+=lengths[n];const d=snap(exact)-t;if(d<.04)return;t+=d;const x={...k,end:k.start+d};if(!have&&x.volume===undefined&&(s.assets||[]).find(q=>q.id===k.asset)?.hasAudio)x.volume=UNDER;fresh.push(x);});if(!fresh.length)continue;const now=t;if(want-now>.15)notes.push(`Beat ${bi+1} is ${r2((want-now)/sp)} s shorter than its voice: its shots have no more footage. Add a shot.`);
  s.clips=[...l.slice(0,i),...fresh,...l.slice(j+1)];const to=from+old,delta=now-old,k=old?now/old:1;
  s.audioClips=(s.audioClips||[]).filter(x=>x!==have);
  const move=e=>{if(e.start>=to-.02)return{...e,start:e.start+delta,end:e.end+delta};if(e.end<=from+.02)return e;if(e.start>=from-.02&&e.end<=to+.6)return{...e,start:from+Math.max(0,e.start-from)*k,end:from+Math.min(old,e.end-from)*k};return e.end>=to-.02?{...e,end:e.end+delta}:e;};
  for(const n of ['elements','overlays','zooms'])if(Array.isArray(s[n]))s[n]=s[n].map(move);s.audioClips=s.audioClips.map(e=>e.start>=to-.02?{...e,start:e.start+delta,end:e.end+delta}:e);
  for(const n of ['music','voiceover'])if(s[n]?.start>=to-.02&&s[n].start>0)s[n]={...s[n],start:s[n].start+delta,...(Number.isFinite(s[n].end)?{end:s[n].end+delta}:{})};if(Array.isArray(s.markers))s.markers=s.markers.map(m=>m.t>=to-.02?{...m,t:m.t+delta}:m);
  if(say)say(s,v,from+LEAD*sp,b.id,id);done.push({beat:b.id,start:r2(from/sp),end:r2((from+now)/sp),was:r2(old/sp)});}
 const r=range(s,id);if(b0&&done.length)st.built={...st.built,[id]:{...b0,plan:b0.pics===picsOf(c)?planOf(c):b0.plan,cut:touched?'':cutOf(s,r)}};
 return{chapter_id:id,title:c.title,start:r2(r.start/sp),end:r2(r.end/sp),retimed:done,...(notes.length?{notes}:{})};}
function remove(s,id,{discard=false}={}){const c=chapterOf(s,id),r=range(s,id);if(!r)fail(`"${c.title}" is not on the timeline.`);if(!discard&&s.story.built?.[id]&&s.story.built[id].cut!==cutOf(s,r))fail(`"${c.title}" was changed on the timeline after it was built. Removing it removes that work: ask the person, then call again with discard_changes true.`);
 if(real(s).length===r.to-r.from)fail('That is all there is on the timeline. Build another chapter first.');put(s,id,[],r);delete s.story.built[id];return{removed:id,title:c.title,seconds:r2((r.end-r.start)/(+s.speed||1))};}
function approve(s,ids){const st=storyOf(s);st.approved={...(st.approved||{})};for(const c of st.chapters)if(!ids||ids.includes(c.id))st.approved[c.id]=planOf(c);return view(s);}

// ---- what to show
function status(s,c){const st=s.story,r=range(s,c.id),p=planOf(c),ok=st.approved?.[c.id]===p,b=st.built?.[c.id];return r?(b&&b.plan!==p?'plan_changed':b&&b.cut!==cutOf(s,r)?'edited':'built'):ok?'approved':st.approved?.[c.id]?'changed':'to_approve';}
function view(s){const st=storyOf(s),sp=+s.speed||1;return{title:st.title,...(st.about?{about:st.about}:{}),seconds:r2(st.chapters.reduce((n,c)=>n+c.beats.reduce((k,b)=>k+timeOf(s,b),0),0)),
 chapters:st.chapters.map(c=>{const r=range(s,c.id);return{id:c.id,title:c.title,...(c.about?{about:c.about}:{}),status:status(s,c),approved:st.approved?.[c.id]===planOf(c),seconds:r2(c.beats.reduce((k,b)=>k+timeOf(s,b),0)),...(r?{start:r2(r.start/sp),end:r2(r.end/sp)}:{}),beats:c.beats.map(b=>({...b,planned_seconds:timeOf(s,b),...(b.say&&(st.voice||{})[b.id]?{voice:voiceOf(s,b)?'ready':'old_words',voice_name:st.voice[b.id].voice}:{})}))};})};}
// ---- the check of one chapter: against its plan, and against the rest of the video
function check(s,id){const c=chapterOf(s,id),r=range(s,id),sp=+s.speed||1;if(!r)fail(`"${c.title}" is not on the timeline yet.`);const out=[],l=real(s),mine=l.slice(r.from,r.to),add=(problem,time,severity='warning')=>out.push({severity,problem,...(time!=null?{time:r2(time)}:{})});
 let at=r.start;for(const [i,k]of mine.entries()){const d=(k.end-k.start)/sp,t=at/sp;if(d>9&&k.kind!=='image')add(`One shot runs ${r2(d)} s without a cut.`,t);if(k.kind==='image'&&d>6&&!k.keyframes)add(`A photo stays still for ${r2(d)} s. Add a slow move.`,t);
  const twice=l.findIndex((x,n)=>x!==k&&x.asset===k.asset&&(k.kind==='image'||Math.min(x.end,k.end)-Math.max(x.start,k.start)>.3)&&(n<r.from||n>=r.to||n<r.from+i));if(twice>=0)add(twice>=r.from&&twice<r.to?'The same shot is used twice in this chapter.':'This shot is also used in another part of the video.',t);at+=k.end-k.start;}
 for(const b of c.beats){const got=len(mine.filter(k=>k.beat===b.id))/sp,want=timeOf(s,b);if(!got)add(`"${(b.title||b.say||b.show).slice(0,60)}" has no shots on the timeline.`,r.start/sp,'error');else if(Math.abs(got-want)>Math.max(.5,want*.15))add(`"${(b.title||b.say||b.show).slice(0,60)}" is ${r2(got)} s; the plan says ${want} s.`);}
 {const old=c.beats.filter(b=>b.say&&st0(s)[b.id]&&!voiceOf(s,b));if(old.length)add((old.length===1?'One line has':old.length+' lines have')+' a voice that says the old words. Run voice_chapter.',r.start/sp,'error');const apart=c.beats.filter(b=>{const v=voiceOf(s,b),x=v&&spokenNow(s,id,b);return v&&(!x||x.asset!==v.asset);});if(apart.length&&c.beats.some(b=>spokenNow(s,id,b)))add((apart.length===1?'One line has':apart.length+' lines have')+' a new voice that is not on the timeline yet. Run voice_chapter.',r.start/sp);}
 for(const b of c.beats){const x=spokenNow(s,id,b),k=mine.map((q,n)=>q.beat===b.id?n:-1).filter(n=>n>=0);if(!x||!k.length)continue;const end=r.start+len(mine.slice(0,k.at(-1)+1));if(Math.max(x.end,x.start+(voiceOf(s,b)?.seconds||0)*sp)>end+.15)add(`The voice of "${b.say.slice(0,50)}" runs ${r2((Math.max(x.end,x.start+(voiceOf(s,b)?.seconds||0)*sp)-end)/sp)} s past its shots. Add a shot to this beat.`,x.start/sp,'error');}
 const words=c.beats.filter(b=>b.say).length,voice=(s.audioClips||[]).some(x=>x.role==='voice'&&!x.muted&&x.start<r.end&&x.end>r.start)||!!s.voiceover;if(words&&!voice)add('The narration is written but there is no voice in this chapter yet.',r.start/sp,'info');
 return{chapter_id:id,title:c.title,status:status(s,c),start:r2(r.start/sp),end:r2(r.end/sp),problems:out};}
// A recording of several lines (0.24). The speech reader often times the last word of a line after the pause that follows it, so a line kept the
// pause and the first sound of the next one. The pauses are measured in the sound (levels: a byte each, 0 at `floor` dB, 255 full scale), and
// between two lines the words go to their own side of the pause.
function pauses(levels,rate=50,floor=-60,min=.16){
 const n=levels.length;if(!n)return[];const loud=[...levels].sort((a,b)=>a-b)[Math.floor(n*.95)],limit=Math.max(8,loud-28*255/-floor),out=[];let from=-1;
 for(let i=0;i<=n;i++){if(i<n&&levels[i]<limit){if(from<0)from=i;}else if(from>=0){if((i-from)/rate>=min)out.push({start:from/rate,end:i/rate});from=-1;}}return out;
}
function atPauses(words,counts,quiet){
 let at=0;for(const n of counts.slice(0,-1)){at+=n;const a=words[at-1],b=words[at];if(!a||!b)break;const first=words[at-n],lo=Math.max(first?first.start+.2:0,a.start-1.5),hi=b.start+.7,far=p=>Math.max(0,p.start-b.start,a.start-p.end);
  const p=quiet.filter(q=>q.end>lo&&q.start<hi&&q.start>lo-.2).sort((x,y)=>(y.end-y.start-far(y)*.5)-(x.end-x.start-far(x)*.5))[0];if(!p)continue;
  for(let i=at-1,k=0,end=p.start;i>=at-n&&words[i].end>end;i--,k++){const w=words[i],len=Math.min(.3,Math.max(.06,w.end-w.start));w.end=Math.max(.02,end);w.start=Math.max(0,Math.min(w.start,w.end-len));end=w.start;}
  for(let i=at,from=p.end;i<words.length&&words[i].start<from;i++){const w=words[i],len=Math.min(.3,Math.max(.06,w.end-w.start));w.start=from;w.end=Math.max(w.end,from+len);from=w.start+.06;}
  if(b.start>p.end+.12&&!words.slice(at-n,at).some(w=>w.end>p.end))b.start=p.end;}
 return words;
}
const api={pauses,atPauses,setVoices,unvoiced,retime,voiceOf,timeOf,timing,cueOf,picsOf,LEAD,TAIL,save,view,approve,needed,build,remove,check,range,status,secondsOf,planOf,keyOf,fit,chapterOf,MAX_CHAPTERS};
if(node)module.exports=api;else root.storyModelV23=api;
})(globalThis);
