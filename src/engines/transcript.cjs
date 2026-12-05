// 0.9: the speech engine pads its last segment to the end of its analysis window, so a caption could end
// after the clip does. Lines and words are clamped to the media length when it is known.
/* 0.15 (Win-fix 6): the Windows whisper.cpp build (v1.9.2) often gives the first words of a segment no length
   (" This@3200 | is@3200 | a@3200"). They used to be dropped, so word-by-word captions and edit-by-text lost words. Zero-length
   words are kept: they share the time up to the next word (at most 0.5 s each), get at least 40 ms (taken from the next word when
   there is no gap), and words stay in order without overlapping. */
const MIN_WORD_MS=40,MAX_SPREAD_MS=500;
function timeTokens(tokens,segmentEnd){
 const list=[];
 for(const t of tokens||[]){
  if(!t||typeof t.text!=='string'||/^\[_/.test(t.text)||!t.text.trim()||!t.offsets)continue;
  const from=Number(t.offsets.from),to=Number(t.offsets.to);if(!Number.isFinite(from))continue;
  list.push({text:t.text,from,to:Number.isFinite(to)?to:from});
 }
 for(let i=0;i<list.length;){
  if(list[i].to>list[i].from){i++;continue;}
  let j=i;while(j<list.length&&!(list[j].to>list[j].from))j++;
  const n=j-i,next=list[j],start=Math.max(list[i].from,i?list[i-1].to:-Infinity);
  const until=next?next.from:Math.max(Number(segmentEnd)||0,start);
  let each=Math.min(MAX_SPREAD_MS,(until-start)/n);
  if(!(each>=MIN_WORD_MS)){each=MIN_WORD_MS;if(next&&next.to-(start+n*each)>=MIN_WORD_MS)next.from=Math.max(next.from,start+n*each);}
  for(let k=0;k<n;k++){list[i+k].from=start+k*each;list[i+k].to=start+(k+1)*each;}
  i=j;
 }
 let prev=-Infinity;
 for(const t of list){if(t.from<prev)t.from=prev;if(t.to-t.from<1)t.to=t.from+MIN_WORD_MS;prev=t.to;}
 return list;
}
/* Round 4, Phase H (E-2): Whisper writes sounds it hears as text, such as "(Bell)", "[Music]", "*laughs*" or "♪". They are not
   speech, so they are dropped; a line with nothing else is dropped too. */
const NON_SPEECH=/^(?:[\[(（*♪♫][^\])）*]*[\])）*]?|[♪♫\s.…-]+)$/;
const isNoise=w=>NON_SPEECH.test(String(w).trim());
function stripNoise(text){return String(text).replace(/[\[(（][^\])）]*[\])）]/g,' ').replace(/\*[^*]*\*/g,' ').replace(/[♪♫]/g,' ').replace(/\s+/g,' ').trim();}
/* E-3: the word list must hold every word of the line. If the engine gave a word no timing (it happens with numbers, "5"), it
   is put back between its neighbours so word-by-word styles don't skip it. */
const norm=w=>String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
function fillWords(text,words,start,end){
 const want=String(text).split(/\s+/).filter(Boolean);if(!want.length)return words;
 const out=[];let j=0;
 for(let i=0;i<want.length;i++){
  const k=words.slice(j).findIndex(w=>norm(w.text)===norm(want[i]));
  if(k>=0&&k<3){for(let m=0;m<k;m++)out.push(words[j+m]);out.push(words[j+k]);j+=k+1;continue;}
  out.push({text:want[i],start:NaN,end:NaN,filled:true});
 }
 for(;j<words.length;j++)out.push(words[j]);
 // Timing for filled words: share the gap between the known words around them.
 for(let i=0;i<out.length;){
  if(!out[i].filled){i++;continue;}
  let n=i;while(n<out.length&&out[n].filled)n++;
  const from=i?out[i-1].end:start,to=n<out.length?out[n].start:end,step=Math.max(0,to-from)/(n-i);
  for(let m=i;m<n;m++){out[m].start=from+(m-i)*step;out[m].end=from+(m-i+1)*step;delete out[m].filled;}
  i=n;
 }
 return out;
}
/* E-3: Whisper breaks lines by length ("how to edit a / video"). A line that ends on a small joining word moves that word to
   the next line when the next line follows straight on. */
const JOINERS=new Set('a an the to of and or but for with in on at by from as is are was my your our their this that its it i we you he she they so if then than into onto very just'.split(' '));
function mendBreaks(lines){
 for(let i=0;i+1<lines.length;i++){
  const a=lines[i],b=lines[i+1];
  if(a.asset!==b.asset||b.start-a.end>0.35||a.words.length<3)continue;
  let moved=0;
  while(moved<2&&a.words.length>2&&JOINERS.has(norm(a.words.at(-1).text))&&!/[.!?…।,;:]["'”’)\]]*$/.test(a.words.at(-1).text)/* Round 5: "...runs it." ends a sentence; the word stays */){b.words.unshift(a.words.pop());moved++;}
  if(!moved)continue;
  a.end=a.words.at(-1).end;b.start=Math.min(b.start,b.words[0].start);
  a.text=a.words.map(w=>w.text).join(' ');b.text=b.words.map(w=>w.text).join(' ');
 }
 return lines;
}
function parseTranscript(data,id,duration){
 const limit=Number.isFinite(duration)&&duration>0?duration:Infinity,clamp=t=>Math.min(limit,t);
 const lines=(data.transcription||[]).map(segment=>{
  let words=[];
  for(const t of timeTokens(segment.tokens,segment.offsets?.to)){
   const item={text:t.text.trim(),start:clamp(t.from/1000),end:clamp(t.to/1000)};
   if(/^\s/.test(t.text)||!words.length)words.push(item);else{words.at(-1).text+=item.text;words.at(-1).end=item.end;}
  }
  words=words.filter(w=>w.text&&!isNoise(w.text));
  const text=stripNoise(segment.text||''),start=segment.offsets.from/1000,end=clamp(segment.offsets.to/1000);
  if(!text)return null;
  words=fillWords(text,words,start,end);
  return {asset:id,start:words[0]?Math.max(start,Math.min(start+0.5,words[0].start)):start,end,text,words};
 }).filter(l=>l&&l.text&&l.end>l.start);
 return mendBreaks(reflow(lines,limit));
}
/* Round 5 (C3): lines are rebuilt from the words instead of taking the engine's cuts, which fall wherever 45 characters run out
   ("...nahi" / "hai."). A line ends at the end of a sentence, at a pause, or when it is full; a full line is cut after its last
   comma when there is one. A word left alone joins the line it belongs to. */
const SENTENCE_END=/[.!?…।]["'”’)\]]*$/,PAUSE=0.7,MAX_LINE=42;
function reflow(lines,limit=Infinity,max=MAX_LINE){
 if(!lines.length||lines.some(l=>!l.words?.length))return lines;
 const words=[];for(const l of lines)for(const w of l.words)words.push({...w,asset:l.asset});
 const size=g=>g.reduce((n,w)=>n+w.text.length+1,-1),joined=(a,b)=>a.asset===b.asset&&b.start-a.end<=PAUSE;
 const out=[];let cur=[];
 for(const w of words){
  const prev=cur.at(-1);
  if(prev){
   const full=size(cur)+1+w.text.length>max;
   if(!joined(prev,w)||SENTENCE_END.test(prev.text)){out.push(cur);cur=[];}
   else if(full){const k=cur.findLastIndex((x,j)=>j>=1&&j<cur.length-1&&/[,;:]$/.test(x.text));if(k>=1){const rest=cur.splice(k+1);out.push(cur);cur=rest;}else{out.push(cur);cur=[];}}
  }
  cur.push(w);
 }
 if(cur.length)out.push(cur);
 for(let i=0;i<out.length;i++){
  const g=out[i];if(g.length>1)continue;
  const w=g[0],p=out[i-1],n=out[i+1];
  const toPrev=p&&joined(p.at(-1),w)&&!SENTENCE_END.test(p.at(-1).text)&&size(p)+1+w.text.length<=max+14;
  const toNext=n&&joined(w,n[0])&&!SENTENCE_END.test(w.text)&&size(n)+1+w.text.length<=max+14;
  if(toPrev){p.push(w);out.splice(i--,1);}else if(toNext){n.unshift(w);out.splice(i--,1);}
 }
 return out.map((g,i)=>{const next=out[i+1]?.[0].start??limit,last=g.at(-1).end;
  /* a line never runs into the next one (two captions at once would open a second caption row) */
  const end=Math.max(last,Math.min(next,last+0.3,limit)),stop=next>g[0].start+0.05?Math.min(end,next):end;
  return {asset:g[0].asset,start:g[0].start,end:stop,text:g.map(w=>w.text).join(' '),words:g.map(({asset,...w})=>w)};});
}
/* Round 5 (C1): a transcript that went wrong looks the same every time: lines that last far too long, lines with no length, or the
   same few letters over and over ("reshpshshshsh"). */
function looksBroken(data){
 const segs=(data?.transcription||[]).filter(x=>x?.offsets&&stripNoise(x.text||''));if(!segs.length)return false;
 const len=x=>(x.offsets.to-x.offsets.from)/1000,text=x=>String(x.text||'').replace(/\s+/g,'');
 const bad=segs.filter(x=>len(x)>12||len(x)<0.05||/(.{1,6})\1{4,}/u.test(text(x))||String(x.text||'').split(/\s+/).some(w=>w.length>28)).length;
 return bad/segs.length>0.15||segs.some(x=>len(x)>20);
}
module.exports={parseTranscript,timeTokens,stripNoise,isNoise,fillWords,mendBreaks,reflow,looksBroken};
