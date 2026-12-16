(function(root){
'use strict';
// Smaller than a frame at any supported rate; discard arithmetic residue only.
const EPSILON=1e-7;
const near=(a,b)=>Math.abs(a-b)<=EPSILON;
const keys=['elements','zooms','audioClips','overlays'];
function sameTiming(before,after){
 return before.length===after.length&&before.every((c,i)=>{
  const n=after[i];return c.id===n.id&&c.asset===n.asset&&near(c.start,n.start)&&near(c.end,n.end);
 });
}
// A split partitions a source range without changing its position in the edit.
// Checking every partition avoids confusing a duplicate + trim with a split.
function splitOnly(before,after){
 if(after.length<=before.length)return false;
 let i=0;
 for(const c of before){
  let at=c.start;
  if(after[i]?.id!==c.id)return false;
  do{const n=after[i++];if(!n||n.asset!==c.asset||!near(n.start,at)||n.end<=at||n.end>c.end+EPSILON)return false;at=n.end;}while(at<c.end-EPSILON);
 }
 return i===after.length;
}
function spansFor(before,after){
 const positions=new Map();let next=0;
 for(const c of after){positions.set(c.id,{clip:c,offset:next});next+=c.end-c.start;}
 const spans=[];let old=0;
 for(const c of before){
  const match=positions.get(c.id);
  if(match&&match.clip.asset===c.asset){
   const n=match.clip,a=Math.max(c.start,n.start),b=Math.min(c.end,n.end);
   if(b-a>EPSILON){
    const span={old:old+(a-c.start),end:old+(b-c.start),next:match.offset+(a-n.start)};
    const prev=spans.at(-1);
    if(prev&&!prev.k&&near(prev.end,span.old)&&near(prev.next+(prev.end-prev.old),span.next))prev.end=span.end;
    else spans.push(span);
   }
  }
  /* 0.21: the same clip with other footage in it (a speed change makes a re-timed copy; replace_clip swaps the file).
     The clip is still there, so what sits over it stays over it, stretched or squeezed to the clip's new length.
     Before, such a clip counted as removed: a title over a ramped clip was cut in two and its effects collapsed. */
  else if(match&&c.end-c.start>EPSILON&&match.clip.end-match.clip.start>EPSILON){
   const n=match.clip;spans.push({old,end:old+(c.end-c.start),next:match.offset,k:(n.end-n.start)/(c.end-c.start)});
  }
  old+=c.end-c.start;
 }
 return spans;
}
// 0.9: an item that ends up as several pieces which still touch on the timeline (for example a blur
// that spanned a removed pause) is joined back into one block. Pieces that were moved apart stay separate.
function remap(items,spans,sourceOffsets=false){
 return items.flatMap(e=>{
  if(e.tracking||e.linkId)return[e]; // Tracking is stored in source coordinates; a linked camera is rebuilt from the main track (explainer-v12.js).
  const parts=[];
  for(const s of spans){
   const a=Math.max(e.start,s.old),b=Math.min(e.end,s.end);
   if(b-a<=EPSILON)continue;
   // Preserve values exactly where possible, including IDs and source in-points.
   const k=s.k||1;
   if(k===1&&near(s.old,s.next)&&near(a,e.start)&&near(b,e.end))return[e];
   parts.push({...e,start:s.next+(a-s.old)*k,end:s.next+(b-s.old)*k,...(sourceOffsets?{sourceIn:(e.sourceIn||0)+(a-e.start)}:{}),/* 0.24: a piece of a shape or graphic carries on where it was cut, it does not start again */...((e.shape22||e.graphic24||e.sim26)&&a-e.start>EPSILON?{t0:(e.t0||0)+(a-e.start)}:{})});
  }
  parts.sort((x,y)=>x.start-y.start);
  const joined=[];
  for(const part of parts){
   const prev=joined.at(-1);
   if(prev&&near(prev.end,part.start)&&(!sourceOffsets||near((prev.sourceIn||0)+(prev.end-prev.start),part.sourceIn||0)))prev.end=part.end;
   else joined.push(part);
  }
  /* 0.22: a shot put in under the very end (or start) of a title left a scrap of it on the other side, which flashed up
     for a moment. Such a scrap of a title goes; a blur or a cover hides something, so every piece of those stays. */
  if(joined.length>1&&!sourceOffsets&&e.text&&!/blur|cover|mask/.test(e.kind||'')){const long=joined.filter(part=>part.end-part.start>=.5);if(long.length)joined.splice(0,joined.length,...long);}
  return joined.map((part,i)=>i?{...part,id:'timed-'+root.crypto.randomUUID()}:part);
 });
}
// 0.9: separate audio clips (imported or detached sound) are never cut up by video edits.
// When video is trimmed, removed or inserted they slide with the point they started at and keep
// their full length; when clips are only reordered they stay where they are. Anything that would
// run past the end of the video is trimmed there.
const ordered=spans=>spans.every((s,i)=>!i||s.next>=spans[i-1].next-EPSILON);
function mapPoint(time,spans){
 let last=null;
 for(const s of spans){if(time<s.old-EPSILON)return s.next;if(time<s.end-EPSILON)return s.next+(time-s.old)*(s.k||1);last=s;}
 return last?last.next+(last.end-last.old)*(last.k||1):time;
}
function shiftWhole(items,spans,total){
 const moved=ordered(spans);
 return items.map(e=>{
  const length=e.end-e.start;let start=moved?mapPoint(e.start,spans):e.start,end=start+length;
  if(Number.isFinite(total)){if(end>total)end=total;if(end-start<.05){start=Math.max(0,total-length);end=total;}}
  return near(start,e.start)&&near(end,e.end)?e:{...e,start,end};
 });
}
const length=clips=>clips.reduce((n,c)=>n+c.end-c.start,0);
// Round 4 (T-2): a clip's detached sound and a layer's own sound stay in sync with their footage: they are trimmed,
// moved and reordered with it (and go when it is removed), like layers. Other audio clips (imported sound, or one the
// user unlinked) keep their full length and slide with the point they started at, as before.
function followsFootage(e,overlays){
 if(e.unlinked)return false;
 if(e.detachedFrom)return true;
 if(e.linkOverlay){const o=(overlays||[]).find(o=>o.id===e.linkOverlay);return !!o&&!o.linkId&&!o.tracking;}
 return false;
}
function remapAudio(items,spans,total,overlays){return items.flatMap(e=>followsFootage(e,overlays)?remap([e],spans,true):shiftWhole([e],spans,total));}
function remapTrack(key,items,spans,total,overlays){return key==='audioClips'?remapAudio(items,spans,total,overlays):remap(items,spans,key==='overlays');}
// Round 4 (T-17): music and narration start with the footage they started on, for every edit (trim, duplicate,
// paste...), not only delete, insert and reorder. A start inside removed footage goes to the cut. Reordering
// alone leaves them where they are.
function moveBed(m,spans){if(!m||!ordered(spans))return m;const at=m.start||0,start=mapPoint(at,spans);if(near(start,at))return m;return {...m,start,...(Number.isFinite(m.end)?{end:m.end+(start-at)}:{})};}
function retime(before,state,refs){
 if(sameTiming(before,state.clips)||splitOnly(before,state.clips))return;
 const spans=spansFor(before,state.clips),total=length(state.clips);
 const overlays=state.overlays;for(const key of keys)if(Array.isArray(state[key])&&(!refs||refs[key]===state[key]))state[key]=remapTrack(key,state[key],spans,total,overlays);
 for(const key of ['music','voiceover'])if(state[key]&&(!refs||!(key in refs)||refs[key]===state[key]))state[key]=moveBed(state[key],spans);
 // 0.15 (Phase 19): markers are points in time; they move with the footage they were on (a marker inside removed
 // footage goes to where the cut is). Clips only reordered leave them where they are.
 if(Array.isArray(state.markers)&&state.markers.length&&(!refs||refs.markers===state.markers)&&ordered(spans))state.markers=state.markers.map(m=>{const t=Math.min(total,mapPoint(m.t,spans));return near(t,m.t)?m:{...m,t};});
}
// 0.6 generated IDs with repeated numeric suffixes and durations around 1e-14s.
// Keep every meaningful element, even when it has one of these legacy IDs.
function recoverEditor(state){
 let removed=0;
 for(const key of keys){
  if(!Array.isArray(state?.[key]))continue;
  state[key]=state[key].filter(e=>{
   const residue=typeof e.id==='string'&&/-\d+(?:-\d+)*$/.test(e.id)&&Number.isFinite(e.start)&&Number.isFinite(e.end)&&e.end>=e.start&&e.end-e.start<=EPSILON;
   if(residue)removed++;return !residue;
  });
 }
 if(removed&&state.active&&!state.elements?.some(e=>e.id===state.active)){
  state.active=null;if(state.panel==='element')state.panel='elements';
 }
 return removed;
}
function recoverWorkspace(data){
 const editors=[data?.privateContent?.editorState,...(data?.privateContent?.app?.projects||[]).map(p=>p.snapshot)];
 let removed=0,states=0;
 for(const state of editors){const count=recoverEditor(state);removed+=count;if(count)states++;}
 return{removed,states};
}
const api={EPSILON,sameTiming,splitOnly,spansFor,remap,shiftWhole,remapTrack,remapAudio,followsFootage,moveBed,retime,recoverEditor,recoverWorkspace,mapPoint};
if(typeof module==='object')module.exports=api;else root.timelineRetime=api;
})(globalThis);
