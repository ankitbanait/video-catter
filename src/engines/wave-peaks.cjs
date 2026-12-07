// 0.15.3: true audio levels for the timeline waveform. One pass of ffmpeg over the file (8 kHz mono, read as a stream so a
// long file never sits in memory), the loudest sample of every 20 ms kept as one byte on a dB scale: 0 = -60 dBFS or
// quieter, 255 = full scale. Kept in the workspace per file, so it is worked out once.
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises'),path=require('node:path');
const RATE=50,SR=8000,WIN=SR/RATE,FLOOR=-60;
function measure(ffmpeg,file){return new Promise((resolve,reject)=>{
 const p=spawn(ffmpeg,['-v','error','-i',file,'-vn','-map','0:a:0','-ac','1','-ar',String(SR),'-f','s16le','-'],{windowsHide:true});
 const out=[];let err='',peak=0,n=0,odd=null;
 p.stdout.on('data',d=>{if(odd){d=Buffer.concat([odd,d]);odd=null;}const even=d.length-d.length%2;if(even<d.length)odd=d.subarray(even);
  for(let i=0;i<even;i+=2){const v=Math.abs(d.readInt16LE(i));if(v>peak)peak=v;if(++n===WIN){out.push(peak);peak=0;n=0;}}});
 p.stderr.on('data',d=>err=(err+d).slice(-2000));p.on('error',reject);
 p.on('close',code=>{if(code)return reject(Error(err||'Could not read the sound ('+code+')'));if(n)out.push(peak);
  const bytes=Buffer.alloc(out.length);for(let i=0;i<out.length;i++){const db=out[i]?20*Math.log10(out[i]/32768):FLOOR;bytes[i]=Math.round(Math.max(0,Math.min(1,(db-FLOOR)/-FLOOR))*255);}resolve(bytes);});
});}
function createPeaks(root,ffmpeg){const pending=new Map();let queue=Promise.resolve();
 return a=>{if(pending.has(a.id))return pending.get(a.id);const file=path.join(root,'wave1-'+a.id+'.bin');
  const task=queue.catch(()=>{}).then(async()=>{let bytes=await fs.readFile(file).catch(()=>null);if(!bytes){bytes=await measure(ffmpeg,a.path);await fs.writeFile(file,bytes);}return {rate:RATE,floor:FLOOR,data:bytes.toString('base64')};});
  queue=task;pending.set(a.id,task);task.catch(()=>pending.delete(a.id));return task;};}
module.exports={measure,createPeaks,RATE,FLOOR};
