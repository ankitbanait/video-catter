// 0.15.3: a voiceover spoken by the computer's own voices. macOS uses /usr/bin/say, Windows uses its built-in speech
// (System.Speech through PowerShell). Nothing is downloaded and nothing leaves the computer.
// Every program runs with an argument array. The words never go on a command line: they are written to a file in the
// workspace and the program reads that file. On Windows the file names, voice and speed reach the fixed script through
// environment variables, so nothing typed by a person is ever part of the script.
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const MAX_TEXT=5000,RATE_MIN=90,RATE_MAX=320;
// voices that are sound effects or jokes rather than a reading voice
const NOVELTY=new Set(['Albert','Bad News','Bahh','Bells','Boing','Bubbles','Cellos','Good News','Jester','Organ','Superstar','Trinoids','Whisper','Wobble','Zarvox','Deranged','Hysterical','Pipe Organ']);
function run(bin,args,env,timeoutMs=120000){return new Promise((resolve,reject)=>{
 const p=spawn(bin,args,{windowsHide:true,env:env?{...process.env,...env}:process.env}),out=[];let err='';
 const timer=setTimeout(()=>{p.kill();reject(Error('The voice took too long.'));},timeoutMs);
 p.stdin.on('error',()=>{});p.stdin.end();
 p.stdout.on('data',d=>out.push(d));p.stderr.on('data',d=>err=(err+d).slice(-2000));
 p.on('error',e=>{clearTimeout(timer);reject(e);});
 p.on('close',code=>{clearTimeout(timer);code===0?resolve(Buffer.concat(out).toString('utf8')):reject(Error(err.trim()||'The voice could not be made ('+code+')'));});});}
const POWERSHELL=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const PS_VOICES="Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | Where-Object {$_.Enabled} | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }";
const PS_SPEAK="Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice($env:VC_TTS_VOICE); $s.Rate=[int]$env:VC_TTS_RATE; $s.SetOutputToWaveFile($env:VC_TTS_OUT); $s.Speak([System.IO.File]::ReadAllText($env:VC_TTS_TEXT,[System.Text.Encoding]::UTF8)); $s.Dispose()";
// 0.15.5 (W5): the newer Windows voices (Settings > Time & language > Speech, including Hindi) live in OneCore and are
// reached through Windows.Media.SpeechSynthesis. They are listed next to the older System.Speech ones; if they cannot be
// reached, the older list is used alone. Same rules: fixed script, inputs only through environment variables.
const PS_WINRT_LOAD="Add-Type -AssemblyName System.Runtime.WindowsRuntime; $null=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]; $null=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]; ";
const PS_VOICES_ONECORE=PS_WINRT_LOAD+"[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ForEach-Object { $_.DisplayName + '|' + $_.Language }";
const PS_SPEAK_ONECORE=PS_WINRT_LOAD+"$m=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]; "
 +"function Wait-Op($op,$t){ $k=$m.MakeGenericMethod($t).Invoke($null,@($op)); $null=$k.Wait(-1); $k.Result }; "
 +"$s=New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer; $v=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq $env:VC_TTS_VOICE } | Select-Object -First 1; if(-not $v){ throw 'Voice not found' }; $s.Voice=$v; "
 +"try { $s.Options.SpeakingRate=[double]$env:VC_TTS_SPEED } catch {}; "
 +"$st=Wait-Op ($s.SynthesizeTextToStreamAsync([System.IO.File]::ReadAllText($env:VC_TTS_TEXT,[System.Text.Encoding]::UTF8))) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]); "
 +"$r=New-Object Windows.Storage.Streams.DataReader($st.GetInputStreamAt(0)); $null=Wait-Op ($r.LoadAsync([uint32]$st.Size)) ([uint32]); $b=New-Object byte[] ([int]$st.Size); $r.ReadBytes($b); [System.IO.File]::WriteAllBytes($env:VC_TTS_OUT,$b)";
// Both lists together; a OneCore voice with the same name as an older one is left out. Each voice says which engine speaks it.
function mergeWin(sapi,onecore){const out=sapi.map(v=>({...v,engine:'sapi'})),seen=new Set(out.map(v=>v.name.replace(/\s+Desktop$/i,'').toLowerCase()));
 for(const v of onecore){const k=v.name.replace(/\s+Desktop$/i,'').toLowerCase();if(seen.has(k))continue;seen.add(k);out.push({...v,engine:'onecore'});}return out;}
// words per minute to OneCore's speaking rate (1 = normal, about 180 wpm; 0.5 to 6 allowed)
const oneCoreSpeed=rate=>Math.max(0.5,Math.min(3,rate/180)).toFixed(2);
function parseSay(text){const out=[];for(const line of text.split('\n')){const m=/^(.+?)\s+([a-z]{2,3}_[A-Za-z0-9]{2,})\s+#\s*(.*)$/.exec(line);if(!m)continue;const name=m[1].trim();if(NOVELTY.has(name)||NOVELTY.has(name.replace(/\s*\(.*$/,'')))continue;const lang=m[2].replace('_','-');if(out.some(v=>v.name===name&&v.lang===lang))continue;const v={name,lang},sample=m[3].trim().slice(0,200);if(sample)v.sample=sample;out.push(v);}return out;}
function parseWin(text){return text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const i=l.lastIndexOf('|');return i>0?{name:l.slice(0,i),lang:l.slice(i+1)}:null;}).filter(Boolean);}
function createTts(root,ffmpeg,platform=process.platform){let cache=null;
 async function voices(){if(cache)return cache;
  if(platform==='darwin')cache=parseSay(await run('/usr/bin/say',['-v','?'],null,20000));
  else if(platform==='win32'){const sapi=parseWin(await run(POWERSHELL(),['-NoProfile','-NonInteractive','-Command',PS_VOICES],null,30000).catch(()=>''));const onecore=parseWin(await run(POWERSHELL(),['-NoProfile','-NonInteractive','-Command',PS_VOICES_ONECORE],null,30000).catch(()=>''));cache=mergeWin(sapi,onecore);}
  else throw Error('Voice generation works on macOS and Windows.');
  if(!cache.length){cache=null;throw Error('This computer has no speaking voices installed.');}return cache;}
 // text: what to say. voice: one of voices(). rate: words per minute.
 async function speak({text,voice,rate}){
  if(typeof text!=='string')throw Error('Type what the voice should say.');text=text.replace(/\u0000/g,'').trim();
  if(!text)throw Error('Type what the voice should say.');if(text.length>MAX_TEXT)throw Error('Keep the text under '+MAX_TEXT+' characters.');
  const list=await voices(),v=list.find(x=>x.name===voice);if(!v)throw Error('Choose a voice from the list.');
  rate=Math.round(Number(rate));if(!Number.isFinite(rate)||rate<RATE_MIN||rate>RATE_MAX)throw Error('Speed is out of range.');
  const id=randomUUID(),txt=path.join(root,'tts-'+id+'.txt'),raw=path.join(root,'tts-'+id+(platform==='darwin'?'.aiff':'.wav')),out=path.join(root,'voiceover-'+id+'.m4a');
  try{await fs.writeFile(txt,text,'utf8');
   if(platform==='darwin')await run('/usr/bin/say',['-v',v.name,'-r',String(rate),'-o',raw,'-f',txt]);
   else if(v.engine==='onecore')await run(POWERSHELL(),['-NoProfile','-NonInteractive','-Command',PS_SPEAK_ONECORE],{VC_TTS_VOICE:v.name,VC_TTS_SPEED:oneCoreSpeed(rate),VC_TTS_OUT:raw,VC_TTS_TEXT:txt});
   else await run(POWERSHELL(),['-NoProfile','-NonInteractive','-Command',PS_SPEAK],{VC_TTS_VOICE:v.name,VC_TTS_RATE:String(Math.max(-10,Math.min(10,Math.round((rate-180)/14)))),VC_TTS_OUT:raw,VC_TTS_TEXT:txt});
   // level it like the music library so a generated voice sits where a recorded one would, and trim the silent tail
   await run(ffmpeg,['-y','-v','error','-i',raw,'-vn','-af','loudnorm=I=-16:TP=-1.5:LRA=11','-ar','48000','-ac','1','-c:a','aac','-b:a','128k','-movflags','+faststart',out]);
   return out;}
  finally{await fs.rm(txt,{force:true}).catch(()=>{});await fs.rm(raw,{force:true}).catch(()=>{});}}
 // a short spoken sample of one voice, for the voice list: WAV bytes, nothing kept on disk
 async function sample(voice){if(typeof voice!=='string')throw Error('Choose a voice from the list.');const list=await voices(),v=list.find(x=>x.name===voice);if(!v)throw Error('Choose a voice from the list.');
  const id=randomUUID(),txt=path.join(root,'tts-'+id+'.txt'),raw=path.join(root,'tts-'+id+(platform==='darwin'?'.aiff':'.wav')),out=path.join(root,'tts-'+id+'-s.wav');
  try{await fs.writeFile(txt,v.sample||'Hello, this is '+v.name.replace(/\s*\(.*$/,'')+'.','utf8');
   if(platform==='darwin')await run('/usr/bin/say',['-v',v.name,'-o',raw,'-f',txt],null,30000);
   else await run(POWERSHELL(),['-NoProfile','-NonInteractive','-Command',v.engine==='onecore'?PS_SPEAK_ONECORE:PS_SPEAK],{VC_TTS_VOICE:v.name,VC_TTS_RATE:'0',VC_TTS_SPEED:'1',VC_TTS_OUT:raw,VC_TTS_TEXT:txt},30000);
   await run(ffmpeg,['-y','-v','error','-i',raw,'-vn','-t','8','-ar','24000','-ac','1','-c:a','pcm_s16le',out],null,30000);return await fs.readFile(out);}
  finally{for(const f of [txt,raw,out])await fs.rm(f,{force:true}).catch(()=>{});}}
 return {voices,speak,sample};}
module.exports={createTts,parseSay,parseWin,mergeWin,oneCoreSpeed,MAX_TEXT,RATE_MIN,RATE_MAX};
