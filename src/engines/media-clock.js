/* One pending seek per media element. A fast drag always lands at its last target. */
(()=>{
 const clocks=new WeakMap();
 function clock(node){
  if(clocks.has(node))return clocks.get(node);
  const c={target:0,playing:false,jump:false,at:0,rate:1,apply(){
   if(window.exporting)return;
   if(!c.playing)node.pause();
   if(node.readyState<1||node.seeking)return;
   const target=Math.max(0,Math.min(c.target,Number.isFinite(node.duration)?Math.max(0,node.duration-.001):c.target));
   // Round 4 (T-1): while playing, small drift is left alone (re-seeking stalls the picture), but a jump in the
   // source position (a cut that removes even one frame) seeks at once, so the preview never shows cut footage.
   const off=Math.abs(node.currentTime-target);
   if(off>(c.playing?(c.jump?.001:c.start?.04:.25):.001)){c.jump=c.start=false;node.currentTime=target;return;}
   c.jump=c.start=false;
   // Leftover drift under the seek limit (a slow start after a cut) is closed by playing up to 8% faster or slower.
   {const d=target-node.currentTime,k=c.playing&&Math.abs(d)>.1?Math.max(-.08,Math.min(.08,d*.5)):0,r=c.rate*(1+k);if(Math.abs(node.playbackRate-r)>.001)node.playbackRate=r;}
   if(c.playing&&node.paused)node.play().catch(()=>{});
  }};
  for(const event of ['loadedmetadata','seeked'])node.addEventListener(event,()=>c.apply());
  clocks.set(node,c);return c;
 }
 window.mediaClock={rate(node,r){const c=clock(node);c.rate=Number(r)>0?Number(r):1;if(!c.playing||node.paused)node.playbackRate=c.rate;},sync(node,time,playing=false){
  const c=clock(node),now=performance.now(),t=Math.max(0,Number(time)||0);
  // Expected position if the source simply kept playing since the last call; anything else is a jump.
  if(playing&&c.playing&&c.at){const rate=c.rate,expect=c.target+(now-c.at)/1000*rate;if(Math.abs(t-expect)>.02*Math.max(1,rate))c.jump=true;}
  if(playing&&!c.playing)c.start=true;
  c.target=t;c.playing=playing;c.at=now;c.apply();
 },pause(node){if(!node)return;const c=clocks.get(node);if(c){c.playing=false;c.at=0;node.playbackRate=c.rate;}node.pause();}};
 // Round 4: an imported video is first played from the original file and switches to its edit copy once that is
 // ready. The media address stays the same, so a player that is mid-stream reads bytes of a different file and
 // fails. Reload every player of that file at its current time when the copy is ready.
 window.native?.onMediaReady?.(id=>{
  const base='visor://media/'+id;
  for(const n of document.querySelectorAll('video,audio')){
   if((n.getAttribute('src')||'').split('?')[0]!==base)continue;
   const t=n.currentTime||0,wasPlaying=!n.paused,c=clocks.get(n);
   n.src=base+'?r='+Date.now();
   if(!c)n.addEventListener('loadedmetadata',()=>{try{n.currentTime=t;}catch{}if(wasPlaying)n.play().catch(()=>{});},{once:true});
  }
 });
})();
