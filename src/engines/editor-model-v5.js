(function(root){
const timing=typeof module==='object'?require('./timeline-retime.js'):root.timelineRetime;
const transitions=[['cut','Clean cut'],['dissolve','Cross dissolve'],['black','Fade through black'],['white','Fade through white'],...['slide','push','wipe'].flatMap(k=>['left','right','up','down'].map(d=>[k+'-'+d,k[0].toUpperCase()+k.slice(1)+' '+d])),['zoom-in','Zoom in'],['zoom-out','Zoom out']];
function canvasFor(a){if(!a?.width||!a?.height)return '16/9';return a.width+'/'+a.height;}
function wordEdit(line,text){const raw=text.trim().split(/\s+/),old=line.text.trim().split(/\s+/);return {...line,text,words:raw.length===old.length&&line.words?.length===raw.length?line.words.map((w,i)=>({...w,text:raw[i]})):undefined};}
function snap(t,points,tolerance){let best=t,d=tolerance;for(const p of points)if(Math.abs(p-t)<d){best=p;d=Math.abs(p-t);}return best;}
function transition(s,time){let boundary=0;for(let i=1;i<s.clips.length;i++){const prev=s.clips[i-1],next=s.clips[i];boundary+=prev.end-prev.start;const spec=next.transitionIn;if(!spec||spec.type==='cut')continue;const half=Math.min((spec.duration||.5)*(s.speed||1)/2,(prev.end-prev.start)/2,(next.end-next.start)/2);if(time>=boundary-half&&time<boundary+half){const p=(time-boundary+half)/(2*half);return {type:spec.type==='slide'?'slide-left':spec.type,p,boundary,half,prev,next,prevTime:Math.min(prev.end-.001,Math.max(prev.start,prev.end+(time-boundary))),nextTime:Math.max(next.start,Math.min(next.end-.001,next.start+time-boundary))};}}return null;}
function transforms(type,p){let incoming={opacity:1,transform:'',clipPath:''},outgoing={opacity:1,transform:'',clipPath:''};if(type==='dissolve')incoming.opacity=p;else if(type.startsWith('slide-')||type.startsWith('push-')){const d=type.split('-')[1],vertical=['up','down'].includes(d),sign=['left','up'].includes(d)?1:-1,axis=vertical?'Y':'X';incoming.transform=`translate${axis}(${sign*(1-p)*100}%)`;if(type.startsWith('push'))outgoing.transform=`translate${axis}(${-sign*p*100}%)`;}else if(type.startsWith('wipe-')){const d=type.split('-')[1],v=(1-p)*100;incoming.clipPath={left:`inset(0 0 0 ${v}%)`,right:`inset(0 ${v}% 0 0)`,up:`inset(${v}% 0 0 0)`,down:`inset(0 0 ${v}% 0)`}[d];}else if(type.startsWith('zoom-')){incoming.opacity=p;incoming.transform=`scale(${type==='zoom-in'?1.4-.4*p:.6+.4*p})`;}return {incoming,outgoing};}
function removePauses(state,ranges){let oldOffset=0,newOffset=0;const clips=[],spans=[];for(const c of state.clips){let keep=[{start:c.start,end:c.end}];for(const r of ranges.filter(r=>r.asset===c.asset))keep=keep.flatMap(k=>r.start>=k.end||r.end<=k.start?[k]:[{start:k.start,end:Math.min(k.end,r.start)},{start:Math.max(k.start,r.end),end:k.end}]).filter(k=>k.end-k.start>=.3);for(let i=0;i<keep.length;i++){const k=keep[i];clips.push({...c,...k,id:i?(globalThis.crypto?.randomUUID?.()||c.id+'-cut-'+i+'-'+Math.random().toString(36).slice(2,10)):c.id,transitionIn:i?undefined:c.transitionIn});spans.push({old:oldOffset+(k.start-c.start),end:oldOffset+(k.end-c.start),next:newOffset});newOffset+=k.end-k.start;}oldOffset+=c.end-c.start;}
if(!clips.length)throw Error('Keep at least one section in your edit.');
// 0.15: music and narration move with the cuts (a start inside a removed pause moves to the next kept part).
const mapAt=k=>{const s=spans.find(s=>k>=s.old-1e-6&&k<s.end-1e-6);if(s)return s.next+k-s.old;const n=spans.find(s=>s.old>=k);return n?n.next:newOffset;};const extra={};for(const key of ['music','voiceover'])if(state[key]){const m=state[key],start=mapAt(m.start||0);extra[key]={...m,start,...(Number.isFinite(m.end)?{end:Math.min(newOffset,start+(m.end-(m.start||0)))}:{})};}
return {...extra,clips,elements:timing.remap(state.elements||[],spans),zooms:timing.remap(state.zooms||[],spans),audioClips:timing.remapAudio?timing.remapAudio(state.audioClips||[],spans,newOffset,state.overlays):timing.shiftWhole(state.audioClips||[],spans,newOffset),overlays:timing.remap(state.overlays||[],spans,true),.../* Round 4 (T-21): the playhead stays on the same footage (it jumped to 0:00) */(()=>{const time=Math.min(newOffset,mapAt(state.time||0));let o=0,selected=0;for(let i=0;i<clips.length;i++){const d=clips[i].end-clips[i].start;if(time<o+d){selected=i;break;}o+=d;selected=i;}return {time,selected};})()};}

/* Round 4, Phase L (17.4): 16 transitions in 4 groups. Direction, push, colour and in/out are settings of one tile, so
   the stored type stays simple ("slide-left", "whip-up", "punch-in", "black"). Every move is eased; blur, glitch,
   pixelate and smear are a filter on the video layer (titles stay sharp), flash and light leak use the fade layer.
   The preview and the export draw the same page, so they match. Older types (zoom-in, zoom-out) still play. */
const DIRS=['left','right','up','down'];
const transitionSet=[
 {group:'Basic',items:[{id:'cut',name:'Cut'},{id:'dissolve',name:'Dissolve'},{id:'dip',name:'Dip to colour',options:{colour:['black','white']},type:o=>o.colour||'black'},{id:'flash',name:'Flash'}]},
 {group:'Motion',items:[{id:'slide',name:'Slide',options:{direction:DIRS,push:[false,true]},type:o=>(o.push?'push-':'slide-')+(o.direction||'left')},{id:'whip',name:'Whip pan',options:{direction:DIRS},type:o=>'whip-'+(o.direction||'left')},{id:'punch',name:'Zoom punch',options:{zoom:['in','out']},type:o=>'punch-'+(o.zoom||'in')},{id:'spin',name:'Spin'},{id:'shake',name:'Shake'}]},
 {group:'Glitch',items:[{id:'glitch',name:'Glitch'},{id:'pixelate',name:'Pixelate'},{id:'datamosh',name:'Datamosh'}]},
 {group:'Light & shape',items:[{id:'lightleak',name:'Light leak'},{id:'blur',name:'Blur'},{id:'wipe',name:'Wipe',options:{direction:DIRS},type:o=>'wipe-'+(o.direction||'left')},{id:'circle',name:'Circle reveal'}]}];
const tileTypeOf=(item,o={})=>item.type?item.type(o):item.id;
// which tile and settings a stored type belongs to
function tileOf(type){type=String(type||'cut');if(type==='black'||type==='white')return {id:'dip',options:{colour:type}};const [k,v]=type.split('-');
 if(k==='slide'||k==='push')return {id:'slide',options:{direction:v||'left',push:k==='push'}};if(k==='whip'||k==='wipe')return {id:k,options:{direction:v||'left'}};if(k==='punch')return {id:'punch',options:{zoom:v||'in'}};
 if(type==='zoom-in'||type==='zoom-out')return {id:'punch',options:{zoom:type==='zoom-in'?'in':'out'}};return {id:type,options:{}};}
const ease={inOut:p=>p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2,out:p=>1-Math.pow(1-p,3),in:p=>p*p*p,smooth:p=>p*p*(3-2*p)};
const peak=(p,w=.5)=>Math.max(0,1-Math.abs(p-.5)/w);
const cutAt=(p,o,n)=>{o.opacity=p<.5?1:0;n.opacity=p<.5?0:1;};
const transformsBeforeL=transforms;
transforms=function(type,p){p=Math.max(0,Math.min(1,+p||0));const o={opacity:1,transform:'',clipPath:'',maskImage:''},n={opacity:1,transform:'',clipPath:'',maskImage:''};const [k,d]=String(type).split('-');
 const axis=d==='up'||d==='down'?'Y':'X',sign=d==='left'||d==='up'?1:-1;
 if(type==='dissolve'){n.opacity=ease.smooth(p);}
 else if(k==='slide'||k==='push'){const e=ease.out(p);n.transform='translate'+axis+'('+(sign*(1-e)*100)+'%)';if(k==='push')o.transform='translate'+axis+'('+(-sign*e*100)+'%)';}
 else if(k==='whip'){const e=ease.inOut(p);n.transform='translate'+axis+'('+(sign*(1-e)*100)+'%)';o.transform='translate'+axis+'('+(-sign*e*100)+'%)';}
 else if(k==='wipe'){const e=ease.inOut(p)*112-6,dir={left:'to left',right:'to right',up:'to top',down:'to bottom'}[d]||'to left';n.maskImage='linear-gradient('+dir+', #000 '+(e-6)+'%, transparent '+(e+6)+'%)';}
 else if(type==='circle'){const r=ease.inOut(p)*75;n.maskImage='radial-gradient(circle at 50% 50%, #000 '+Math.max(0,r-2)+'%, transparent '+(r+2)+'%)';}
 else if(k==='punch'){const zin=d!=='out';cutAt(p,o,n);if(p<.5){const e=ease.in(p*2);o.transform='scale('+(zin?1+.3*e:1-.25*e)+')';}else{const e=ease.out((p-.5)*2);n.transform='scale('+(zin?1.3-.3*e:.75+.25*e)+')';}}
 else if(type==='spin'){cutAt(p,o,n);if(p<.5){const e=ease.in(p*2);o.transform='rotate('+(90*e)+'deg) scale('+(1+.6*e)+')';}else{const e=ease.out((p-.5)*2);n.transform='rotate('+(-90*(1-e))+'deg) scale('+(1+.6*(1-e))+')';}}
 else if(type==='shake'){cutAt(p,o,n);const amp=p<.5?p*2*1.5:(1-(p-.5)*2)*4,j=Math.floor(p*24);const x=Math.sin(j*12.9898)*amp,y=Math.cos(j*78.233)*amp;(p<.5?o:n).transform='translate('+x.toFixed(2)+'%,'+y.toFixed(2)+'%) scale('+(1+amp/50)+')';}
 else if(type==='flash'||type==='glitch'||type==='pixelate'||type==='blur'){cutAt(p,o,n);if(type==='blur'&&p>.42&&p<.58){const q=(p-.42)/.16;o.opacity=1;n.opacity=ease.smooth(q);}}
 else if(type==='datamosh'){n.opacity=ease.inOut(Math.max(0,Math.min(1,(p-.2)/.6)));}
 else if(type==='lightleak'){n.opacity=ease.smooth(Math.max(0,Math.min(1,(p-.3)/.4)));}
 else return Object.assign(transformsBeforeL(type,p),{});
 return {incoming:n,outgoing:o};};
// the filter on the whole video layer, and the colour layer above it, at progress p (w = layer width in px)
function screenFx(type,p,w=1280){const t=String(type||''),k=t.split('-')[0],d=t.split('-')[1],q=peak(p),out={filter:'',svg:null,fade:null};
 if(k==='slide'||k==='push'){const v=3*Math.pow(1-p,2)*w*.004;if(v>.3)out.svg={id:'l-dblur',sx:d==='up'||d==='down'?0:v,sy:d==='up'||d==='down'?v:0};}
 else if(k==='whip'){const v=Math.pow(Math.sin(Math.PI*p),2)*w*.035;if(v>.3)out.svg={id:'l-dblur',sx:d==='up'||d==='down'?0:v,sy:d==='up'||d==='down'?v:0};}
 else if(k==='punch'||t==='spin'||t==='zoom-in'||t==='zoom-out'){const v=Math.pow(peak(p,.35),2)*w*.012;if(v>.3)out.filter='blur('+v.toFixed(1)+'px)';}
 else if(t==='shake'){const v=peak(p,.3)*w*.003;if(v>.3)out.filter='blur('+v.toFixed(1)+'px)';}
 else if(t==='flash'){const f=peak(p,.22);out.fade={opacity:f,background:'#fff',blend:'normal'};if(f>0)out.filter='brightness('+(1+1.4*f).toFixed(2)+')';}
 else if(t==='blur'){const v=Math.pow(q,1.5)*w*.025;if(v>.3)out.filter='blur('+v.toFixed(1)+'px)';}
 else if(t==='glitch'){const g=peak(p,.4);if(g>.02)out.svg={id:'l-glitch',split:g*w*.012,shift:g*w*.05,seed:1+Math.floor(p*16)};}
 else if(t==='pixelate'){const b=Math.round(2+Math.pow(q,1.3)*w*.045);if(b>2)out.pixel=b;}
 else if(t==='datamosh'){const g=peak(p,.45);if(g>.02)out.svg={id:'l-smear',scale:g*w*.06,seed:1+Math.floor(p*10)};}
 else if(t==='lightleak'){const f=peak(p,.45);out.fade={opacity:f*.9,background:'radial-gradient(ellipse at '+(20+60*p).toFixed(1)+'% 40%, rgba(255,214,140,.95), rgba(255,120,60,.55) 35%, rgba(255,60,40,0) 70%)',blend:'screen'};if(f>0)out.filter='brightness('+(1+.35*f).toFixed(2)+') saturate('+(1+.2*f).toFixed(2)+')';}
 return out;}
const api={transitions,transitionSet,tileOf,tileTypeOf,screenFx,canvasFor,wordEdit,snap,transition,get transforms(){return transforms;},removePauses};if(typeof module==='object')module.exports=api;else root.editorModelV5=api;
})(globalThis);
