(function(root){
'use strict';
/* 0.24: the measuring half of the automatic check (review_video). Pure: pixels and numbers in, verdicts out.
   Frames come from the export window, so what is judged is what is exported. */
const lin=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;},lum=(r,g,b)=>.2126*lin(r)+.7152*lin(g)+.0722*lin(b),ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
const rgb=h=>{const m=/^#([0-9a-f]{6})$/i.exec(String(h||''));return m?[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)):null;};
// px: {data, w, h} RGB. box: percent of the frame. How much of what lies behind the letters is too close to their colour.
function contrast(px,box,colour){
 const c=rgb(colour);if(!c||!px)return null;const L=lum(...c),x0=Math.max(0,Math.floor(box.left/100*px.w)),x1=Math.min(px.w,Math.ceil(box.right/100*px.w)),y0=Math.max(0,Math.floor(box.top/100*px.h)),y1=Math.min(px.h,Math.ceil(box.bottom/100*px.h));
 if(x1-x0<2||y1-y0<2)return null;const all=[];let low=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*px.w+x)*3,r=ratio(L,lum(px.data[i],px.data[i+1],px.data[i+2]));all.push(r);if(r<3)low++;}
 all.sort((a,b)=>a-b);return{median:Math.round(all[all.length>>1]*10)/10,low:Math.round(low/all.length*100)/100,readable:low/all.length<=.3};}
// A text colour that reads on the dark glow: light ones stay, dark ones turn white, those in between are lightened and keep their hue
function onDark(h){const c=rgb(h);if(!c)return'#ffffff';if(lum(...c)<.1)return'#ffffff';let k=0,x=c;while(lum(...x)<.42&&k<1){k+=.05;x=c.map(v=>Math.round(v+(255-v)*k));}return k?'#'+x.map(v=>v.toString(16).padStart(2,'0')).join(''):h;}
// What a frame shows: brightness, how flat it is, and a fingerprint to find the same picture again
function frame(px){let s=0,q=0;const n=px.w*px.h,cell=new Float64Array(72),cnt=new Float64Array(72);for(let y=0;y<px.h;y++)for(let x=0;x<px.w;x++){const i=(y*px.w+x)*3,v=.299*px.data[i]+.587*px.data[i+1]+.114*px.data[i+2];s+=v;q+=v*v;const k=Math.min(7,y*8/px.h|0)*9+Math.min(8,x*9/px.w|0);cell[k]+=v;cnt[k]++;}
 const mean=s/n,spread=Math.sqrt(Math.max(0,q/n-mean*mean)),bits=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++)bits.push(cell[y*9+x]/cnt[y*9+x]>cell[y*9+x+1]/cnt[y*9+x+1]+1?1:0);return{mean,spread,bits};}
const apart=(a,b)=>a.bits.reduce((n,v,i)=>n+(v!==b.bits[i]?1:0),0);
const alike=(a,b)=>a.spread>12&&b.spread>12&&apart(a,b)<=5&&Math.abs(a.mean-b.mean)<14;
const black=f=>f.mean<5&&f.spread<5,dark=f=>!black(f)&&f.mean<22,blown=f=>f.mean>243;
// Seconds a text needs: a moment to find it, then about three words a second
const reading=t=>{const n=String(t||'').trim().split(/\s+/).filter(Boolean).length;return n?Math.max(1.2,Math.round((.6+n/3)*100)/100):0;};
// Lines of a voice that are clearly quieter or louder than the others. lines: [{id, start, end, volume}], lufs: every half second
function uneven(lines,lufs){const med=a=>{const b=a.slice().sort((x,y)=>x-y);return b.length?b[b.length>>1]:null;},own=lines.map(l=>({...l,level:med(lufs.filter((v,i)=>v!=null&&i*.5>=l.start-.01&&(i+1)*.5<=l.end+.3&&v>-45))})).filter(l=>l.level!=null);if(own.length<3)return[];const m=med(own.map(l=>l.level));
 return own.filter(l=>Math.abs(l.level-m)>4).map(l=>({id:l.id,start:l.start,off:Math.round((l.level-m)*10)/10,volume:Math.max(10,Math.min(200,Math.round((l.volume??100)*10**((m-l.level)/20))))}));}
const api={contrast,frame,alike,black,dark,blown,reading,uneven,onDark};if(typeof module==='object'&&module.exports)module.exports=api;else root.checkModelV24=api;
})(globalThis);
