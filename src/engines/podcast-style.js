// Video Catter 0.17: Podcast style edit. A talking-head recipe: editorial collage cards that land on the spoken word,
// a frame of its own for every name reveal, big numbers as number cards, three-way comparisons in spoken order, a
// push-in on claims and a pull-back on reveals, a card over every jump cut, captions off and -16 LUFS.
// storyboard() applies the checkable rules without AI; prompt() asks an AI for the same frames; check() repairs and
// reviews what an AI returned; build() turns frames into editable titles and camera moves in a project.
// Pure functions: no DOM, no network. Times in and out of storyboard/check are timeline seconds (what the viewer
// hears); build() stores them x project speed, as the editor does.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const T=node?require('./titles-v11.js'):root.titleModelV11,K=node?require('./keyframes-v17.js'):root.keyframesV17;

const PRESETS=['e-number','e-pair','e-name','e-subtitle','e-three','e-photo','e-note','e-arrow','e-circle'];
const CAMERAS=['push-in','pull-back'],SOUNDS=['paper','pencil','pop'];
const MIN_GAP=1.2,MIN_HOLD=.8,EPS=1e-6;
const RULES={
 'speech-timing':'Cards land on the first sound of the word they show.',
 'name-own-frame':'A name or fund reveal gets a frame of its own.',
 'numbers-dominate':'Money, percentages, crore, lakh and x times become big number cards.',
 'three-way-order':'Three things compared become one three-way card, in spoken order.',
 'camera-claims':'Push in on a claim or question.',
 'camera-reveals':'Pull back on a reveal.',
 'cover-cuts':'A card covers every jump cut: fully on for 4 frames after it, then wiped off over 11.',
 'captions-off':'Captions are off.',
 'density':'No two cards closer than about 1.2 s unless a cut forces it.'
};
const round=n=>Math.round(n*1000)/1000;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

// ---- words
const DEV_DIGITS='०१२३४५६७८९';
// Matching key: Devanagari digits to 0-9, nukta dropped, lower case, edge punctuation gone.
function key(w){
 let s=String(w||'').normalize('NFD').replace(/़/g,'').normalize('NFC');
 s=s.replace(/[०-९]/g,d=>String(DEV_DIGITS.indexOf(d)));
 return s.toLowerCase().replace(/^[^\p{L}\p{M}\p{N}₹$]+/u,'').replace(/[^\p{L}\p{M}\p{N}%×₹$]+$/u,'');
}
const K_=list=>new Set(list.map(key));
const STOP=K_(['a','an','the','is','are','was','were','be','of','in','on','at','to','for','and','or','but','so','that','this','it','its','with','as','by','from','than','then','which','who','we','you','they','he','she','i','my','our','your','their','has','have','had','not','no','do','does','did','very','just','about','into','over','up','what','one','also','there','here','all','more','most','some','like','will','would','can','could','is','them','these','those',
 'है','हैं','था','थे','थी','की','का','के','को','में','से','पर','और','या','भी','तो','ये','यह','वो','वह','एक','कि','जो','हम','आप','मैं','ने','लिए','तक','ही','नहीं','कर','करते','रहा','रहे','हो','गया','अब',
 'इस','उस','इन','उन','वाले','अपने','अपना','invest','investing','buy','sell','good','best','great','new','old','top','every','any','each','own','big','hai','hain','tha','the','ki','ka','ke','ko','mein','se','par','aur','ya','bhi','toh','to','ye','yeh','wo','woh','ek','jo','hum','aap','main','ne','liye','tak','hi','nahi','kar','ho','ab']);
function wordsFrom(input){
 const out=[];
 if(Array.isArray(input.words)&&input.words.length){
  for(const w of input.words){const text=String(w.text??w.word??'').trim(),start=+w.start,end=+(w.end??w.start);if(text&&Number.isFinite(start))out.push({text,start,end:Math.max(start,Number.isFinite(end)?end:start)});}
 }else for(const l of input.lines||[]){
  // no word times: spread the line's words evenly (estimated)
  const parts=String(l.text||'').split(/\s+/).filter(Boolean),a=+l.start,b=+l.end;if(!parts.length||!Number.isFinite(a)||!Number.isFinite(b))continue;
  const step=(b-a)/parts.length;parts.forEach((p,i)=>out.push({text:p,start:round(a+i*step),end:round(a+(i+1)*step),estimated:true}));
 }
 out.sort((x,y)=>x.start-y.start);out.forEach((w,i)=>{w.i=i;w.k=key(w.text);});return out;
}
function linesFrom(input,words){
 if(Array.isArray(input.lines)&&input.lines.length)return input.lines.map(l=>({start:+l.start,end:+l.end,text:String(l.text||'')})).filter(l=>Number.isFinite(l.start)).sort((a,b)=>a.start-b.start);
 // no lines: break words at pauses over 0.6 s or sentence ends
 const out=[];let cur=null;for(const w of words){if(!cur||w.start-cur.end>.6||/[.?!।]$/.test(cur.last)){cur={start:w.start,end:w.end,text:w.text,last:w.text};out.push(cur);}else{cur.end=w.end;cur.text+=' '+w.text;cur.last=w.text;}}
 return out.map(({start,end,text})=>({start,end,text}));
}
const lineAt=(lines,t)=>lines.find(l=>t>=l.start-EPS&&t<=l.end+EPS)||lines.filter(l=>l.start<=t).at(-1)||lines[0]||null;

// ---- numbers (English and Hindi, digits, Devanagari digits and words)
const UNITS_EN={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19},TENS_EN={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const HI_NUM=new Map(Object.entries({'एक':1,'दो':2,'तीन':3,'चार':4,'पांच':5,'पाँच':5,'छह':6,'छः':6,'सात':7,'आठ':8,'नौ':9,'दस':10,'ग्यारह':11,'बारह':12,'पंद्रह':15,'बीस':20,'पच्चीस':25,'तीस':30,'चालीस':40,'पचास':50,'साठ':60,'सत्तर':70,'अस्सी':80,'नब्बे':90,'सौ':100,'डेढ़':1.5,'ढाई':2.5,
 'ek':1,'do':2,'teen':3,'char':4,'chaar':4,'paanch':5,'panch':5,'chhe':6,'saat':7,'aath':8,'nau':9,'das':10,'bees':20,'tees':30,'chalis':40,'chaalis':40,'pachas':50,'pachaas':50,'saath':60,'sattar':70,'assi':80,'nabbe':90,'sau':100}).map(([k,v])=>[key(k),v]));
const PERCENT=K_(['%','percent','per','pc','प्रतिशत','फीसदी','फ़ीसदी','परसेंट','pratishat','feesadi','fisadi']),TIMES=K_(['x','times','×','गुना','guna','gunaa']);
const CRORE=K_(['crore','crores','cr','करोड़','करोड','karod','karor','crore.']),LAKH=K_(['lakh','lakhs','lac','लाख','laakh']),BIG=K_(['billion','million','trillion','thousand','हज़ार','हजार','hazaar','hazar']);
const CURRENCY=K_(['rupees','rupee','rs','inr','रुपये','रुपए','रूपये','rupaye','rupaiye','dollars','dollar','usd']);
const COMPARE_AFTER=K_(['a','per','in','every','each','की','का','के']);
function numberWord(k,lang){
 if(/^[₹$]?\d[\d,]*(\.\d+)?(%|x|×|cr|l|k)?$/i.test(k))return{value:parseFloat(k.replace(/[₹$,]/g,'')),tail:(k.match(/(%|x|×|cr|l|k)$/i)||[''])[0].toLowerCase(),cur:/^[₹$]/.test(k)?k[0]:''};
 if(k in UNITS_EN)return{value:UNITS_EN[k],tail:'',word:true};if(k in TENS_EN)return{value:TENS_EN[k],tail:'',word:true};
 if(k==='hundred')return{value:100,tail:'',word:true,mul:true};
 if(HI_NUM.has(k))return{value:HI_NUM.get(k),tail:'',word:true};
 return null;
}
const fmt=n=>{const s=Number.isInteger(n)?String(n):String(+n.toFixed(2));return s.replace(/\B(?=(\d{3})+(?!\d))/g,',').replace(/,(?=\d*\.)/g,m=>m);};
// Finds spoken big numbers. Returns [{t, end, i, j, text, kind, value}] where i..j are the word indexes.
function findNumbers(words,lang){
 const out=[];
 for(let i=0;i<words.length;i++){
  const first=numberWord(words[i].k,lang);if(!first)continue;
  let value=first.value,j=i,tail=first.tail,cur=first.cur||'';
  // compose spoken numbers: "twenty two", "five hundred", "1.5"
  while(first.word&&j+1<words.length){const n=numberWord(words[j+1].k,lang);if(!n||!n.word)break;if(n.mul)value*=100;else if(value>=20&&value<100&&value%10===0&&n.value<10)value+=n.value;else if(value>=100&&value%100===0&&n.value<100)value+=n.value;else break;j++;}
  if(i>0&&CURRENCY.has(words[i-1].k)&&/^(₹|\$|rs|inr)$/.test(words[i-1].k))cur=words[i-1].k==='$'?'$':'₹';
  if(/^[₹$]$/.test(words[i-1]?.k||''))cur=words[i-1].k;
  let kind=tail==='%'?'percent':tail==='x'||tail==='×'?'times':tail==='cr'?'crore':tail==='l'?'lakh':null,unitWord='',end=j;
  for(let a=j+1;a<=Math.min(words.length-1,j+3)&&!kind;a++){
   const k=words[a].k;if(PERCENT.has(k)){if(k==='per'&&words[a+1]?.k!=='cent')continue;kind='percent';end=k==='per'?a+1:a;}
   else if(TIMES.has(k)){if(COMPARE_AFTER.has(words[a+1]?.k||'')&&!/गुना|guna/.test(k))break;kind='times';end=a;}
   else if(CRORE.has(k)){kind='crore';end=a;}else if(LAKH.has(k)){kind='lakh';end=a;if(CRORE.has(words[a+1]?.k||'')){kind='lakhcrore';end=a+1;}}
   else if(BIG.has(k)&&(cur||[1,2].some(o=>CURRENCY.has(words[a+o]?.k||'')))){unitWord=words[a].text;kind='money';end=a;}
   else if(numberWord(k,lang)||!STOP.has(k))break;
  }
  for(let a=end+1;a<=Math.min(words.length-1,end+2);a++)if(CURRENCY.has(words[a].k)){cur=/dollar|usd/.test(words[a].k)?'$':'₹';end=a;break;}
  if(!kind&&cur)kind='money';
  if(!kind||!(value>0))continue;
  // "2 times a day" is not a big number
  if(kind==='times'&&value<2)continue;
  const hi=lang==='hi',v=fmt(value);
  const text=kind==='percent'?v+'%':kind==='times'?v+'×':kind==='lakhcrore'?(cur||'₹')+v+(hi?' लाख करोड़':' LAKH CRORE'):kind==='crore'?(cur||'₹')+v+(hi?' करोड़':' CRORE'):kind==='lakh'?(cur||'₹')+v+(hi?' लाख':' LAKH'):(cur||'₹')+v+(unitWord?' '+(hi?unitWord:unitWord.toUpperCase()):'');
  out.push({t:words[i].start,end:words[end].end,i,j:end,text,kind,value});i=end;
 }
 return out;
}
// A short label from the content words next to a number.
function labelNear(words,i,j,lang,taken){
 const pick=list=>list.filter(w=>!STOP.has(w.k)&&!numberWord(w.k,lang)&&!PERCENT.has(w.k)&&!CURRENCY.has(w.k)&&!TIMES.has(w.k)&&!taken.has(w.i)).slice(0,2);
 const stop=/[.?!।]$/,after=[];for(let a=j;a<Math.min(words.length,j+6);a++){if(a>j)after.push(words[a]);if(stop.test(words[a].text))break;}
 let before=words.slice(Math.max(0,i-5),i);const cut=before.map(w=>stop.test(w.text)).lastIndexOf(true);if(cut>=0)before=before.slice(cut+1);
 let ws=pick(after);if(!ws.length)ws=pick(before).slice(-2);
 const s=ws.map(w=>w.text.replace(/[^\p{L}\p{M}\p{N}\-]/gu,'')).join(' ');return(lang==='hi'?s:s.toUpperCase()).slice(0,28);
}

// ---- names (fund, bank, company)
const NAME_KEYS=K_(['fund','funds','bank','capital','ltd','limited','inc','corp','corporation','industries','group','amc','etf','फंड','फ़ंड','बैंक','कैपिटल','कंपनी','लिमिटेड']);
const TYPE_WORDS=K_(['small','mid','large','flexi','multi','cap','smallcap','midcap','largecap','index','mutual','equity','debt','value','growth','focused','hybrid','स्मॉल','स्माल','मिड','लार्ज','कैप','म्यूचुअल','इंडेक्स','इक्विटी','फ्लेक्सी']);
// words that point at a fund without naming it ("the second fund", "this fund")
const NOT_NAME=K_(['first','second','third','fourth','fifth','last','next','previous','other','another','this','that','these','those','each','every','any','some','one','two','three','same','new','old','best','top','your','my','our','their','his','her','its','पहला','पहले','दूसरा','दूसरे','तीसरा','तीसरे','यह','वह','इस','उस','हर','कोई','एक','दो','तीन']);
const capital=w=>/^\p{Lu}/u.test(w.text)||/^[A-Z0-9&]+$/.test(w.text);
function findNames(words,lang){
 const anyCaps=words.some(w=>/^\p{Lu}/u.test(w.text)&&w.i>0),ok=w=>w&&!STOP.has(w.k)&&!NOT_NAME.has(w.k)&&!numberWord(w.k,lang)&&(lang==='hi'||!anyCaps||capital(w)),out=[],seen=new Set();
 const order=[...words.filter(w=>/fund|फंड/.test(w.k)),...words.filter(w=>!/fund|फंड/.test(w.k))];
 for(const w of order){
  if(!NAME_KEYS.has(w.k))continue;
  let a=w.i,typeStart=w.i;const isFund=/fund|फंड/.test(w.k);
  if(isFund){while(a-1>=0&&TYPE_WORDS.has(words[a-1].k))a--;typeStart=a;}
  const ends=w=>/[.?!।]$/.test(w?.text||'');
  let b=a,n=0;while(b-1>=0&&n<(lang==='hi'?2:4)&&!ends(words[b-1])&&(ok(words[b-1])||(/^(of|&|and)$/.test(words[b-1].k)&&ok(words[b-2])&&n>0))){b--;n++;}
  // a capital that only starts the sentence ("Take Northwind ...") is not part of the name
  if(lang!=='hi'&&a-b>1&&(b===0||ends(words[b-1]))){b++;n--;}
  let brand,type,first;
  if(isFund){if(b===a)continue;brand=words.slice(b,a);type=words.slice(a,w.i+1);first=words[b];}
  else{let c=w.i;while(c+2<words.length&&/^(of|&)$/.test(words[c+1].k)&&ok(words[c+2])){c+=2;}brand=words.slice(b,c+1);type=[];first=words[b];if(brand.length<2&&!n)continue;}
  const clean=list=>list.map(x=>x.text.replace(/[^\p{L}\p{M}\p{N}&\-.]/gu,'').replace(/\.+$/,'')).join(' ').trim(),name=clean(brand),id=name.toLowerCase();
  if(!name||seen.has(id))continue;seen.add(id);
  out.push({t:first.start,i:first.i,j:w.i,text:lang==='hi'?name:name.toUpperCase(),subtitle:lang==='hi'?clean(type):clean(type).toUpperCase(),end:w.end});
 }
 return out.sort((a,b)=>a.t-b.t);
}

// ---- three-way comparisons
const ORD=[K_(['first','firstly','1st','पहला','पहली','पहले','pehla','pehli','pahla']),K_(['second','secondly','2nd','दूसरा','दूसरी','दूसरे','doosra','dusra','doosri']),K_(['third','thirdly','3rd','lastly','तीसरा','तीसरी','तीसरे','teesra','tisra','teesri'])];
const LIST_CUE=K_(['three','3','तीन','teen','approaches','approach','ways','types','kinds','options','styles','तरीके','तरह','प्रकार']);
function itemAfter(words,i,lang,limit){
 const ws=[];for(let a=i+1;a<Math.min(words.length,limit??i+7)&&ws.length<2;a++){const w=words[a];if(ORD.some(s=>s.has(w.k)))break;if(STOP.has(w.k)||/^(one|approach|way|type|option|is|फंड|तरीका)$/.test(w.k))continue;ws.push(w);if(/[,.;।]$/.test(w.text))break;}
 return ws;
}
function findThrees(words,lines,lang){
 const out=[],up=s=>lang==='hi'?s:s.toUpperCase(),txt=ws=>ws.map(w=>w.text.replace(/[^\p{L}\p{M}\p{N}\-]/gu,'')).join(' ');
 // ordinals: first ... second ... third within 25 s
 for(let a=0;a<words.length;a++){
  if(!ORD[0].has(words[a].k))continue;const b=words.findIndex((w,i)=>i>a&&ORD[1].has(w.k)&&w.start-words[a].start<25);if(b<0)continue;const c=words.findIndex((w,i)=>i>b&&ORD[2].has(w.k)&&w.start-words[a].start<25);if(c<0)continue;
  const items=[itemAfter(words,a,lang,b),itemAfter(words,b,lang,c),itemAfter(words,c,lang)];if(items.some(x=>!x.length))continue;
  out.push({t:words[a].start,i:a,j:items[2].at(-1).i,items:items.map(x=>up(txt(x))),end:items[2].at(-1).end,how:'ordinals'});a=c;
 }
 // "X, Y and Z" in one line that talks about three things
 for(const l of lines){
  const ws=words.filter(w=>w.start>=l.start-EPS&&w.start<=l.end+EPS);if(!ws.some(w=>LIST_CUE.has(w.k)))continue;
  // segments split at commas and at and / or; the list is the last three, the first losing its lead-in
  const groups=[];let cur=[];for(const w of ws){if(/^(and|or|और|aur|ya|या)$/.test(w.k)){if(cur.length)groups.push(cur);cur=[];continue;}cur.push(w);if(/[,;]$/.test(w.text)){groups.push(cur);cur=[];}}
  if(cur.length)groups.push(cur);
  if(groups.length<3)continue;const lead=x=>{const c=x.reduce((n,w,i)=>/:$/.test(w.text)||LIST_CUE.has(w.k)?i:n,-1);return c>=0?x.slice(c+1):x.slice(-2);};
  const g=groups.slice(-3).map((x,n)=>n===0?lead(x):x).map(x=>x.filter(w=>!STOP.has(w.k)&&!LIST_CUE.has(w.k)));
  if(g.some(x=>!x.length||x.length>3))continue;if(out.some(o=>Math.abs(o.t-g[0][0].start)<3))continue;
  out.push({t:g[0][0].start,i:g[0][0].i,j:g[2].at(-1).i,items:g.map(x=>up(txt(x))),end:g[2].at(-1).end,how:'list'});
 }
 return out;
}

// ---- claims
const CLAIM_EN=/\b(the truth|truth is|in reality|actually|the biggest|biggest|most important|never|always|nobody|no one|everyone|here'?s why|here'?s the thing|the question|the problem|the real|remember this|the secret|mistake)\b/i;
const CLAIM_HI=/(सच|सबसे|कभी नहीं|हमेशा|ज़रूरी|जरूरी|सवाल|क्यों|असल में|गलती|ग़लती|sach|sabse|kabhi nahi|hamesha|zaroori|sawal|kyun|asal mein|galti)/i;

// ---- lessons: simple user rules; the rest go to the AI
function parseLessons(list){
 const s={numberScale:1,minGap:MIN_GAP,quietStart:0,captions:false,camera:true,sounds:true,maxCards:null,applied:[],rest:[]};
 for(const raw of list||[]){const l=String(raw||'').trim();if(!l)continue;const x=l.toLowerCase();let hit=true;
  if(/(numbers?|figures?|values?).*(bigger|larger|huge|dominate)|bigger numbers?/.test(x))s.numberScale=1.3;
  else if(/(numbers?|figures?).*(smaller)/.test(x))s.numberScale=.8;
  else if(/fewer cards|less cards|too many cards|less text|fewer graphics|less busy/.test(x))s.minGap=MIN_GAP*2;
  else if(/more cards|more graphics|busier/.test(x))s.minGap=.9;
  else if(/no (cards|graphics|titles|text)\s+(in|for|during)\s+the\s+first\s+(\d+(\.\d+)?)\s*(s|sec|secs|seconds)?/.test(x))s.quietStart=+x.match(/first\s+(\d+(\.\d+)?)/)[1];
  else if(/captions? on|add captions|show captions|with captions/.test(x))s.captions=true;
  else if(/no (camera|zoom|zooms|push|camera moves)/.test(x))s.camera=false;
  else if(/no (sound|sounds|sfx|sound effects)/.test(x))s.sounds=false;
  else if(/(at most|max(imum)?|no more than)\s+(\d+)\s+cards/.test(x))s.maxCards=+x.match(/(\d+)\s+cards/)[1];
  else hit=false;
  (hit?s.applied:s.rest).push(l);}
 return s;
}

// ---- storyboard by rules
function storyboard(input={}){
 const lang=input.language==='hi'?'hi':'en',fps=+input.fps>0?+input.fps:30,words=wordsFrom(input),lines=linesFrom(input,words),
  duration=+input.duration>0?+input.duration:(words.at(-1)?.end||lines.at(-1)?.end||0),cuts=(input.cuts||[]).map(Number).filter(c=>c>0&&c<duration).sort((a,b)=>a-b),L=parseLessons(input.lessons);
 const applied=new Set(['speech-timing']),cand=[],taken=new Set();
 const add=(f)=>cand.push(f);
 // names: own frame, pull-back
 for(const n of findNames(words,lang)){add({t:n.t,hold:2.2,prio:4,kind:'name',i:n.i,card:{preset:'e-name',text:n.text,...(n.subtitle?{subtitle:n.subtitle}:{})},camera:'pull-back',sound:'paper',reason:'Names '+n.text.toLowerCase().replace(/(^|\s)\S/g,m=>m.toUpperCase())+': its own frame'});for(let a=n.i;a<=n.j;a++)taken.add(a);applied.add('name-own-frame');applied.add('camera-reveals');}
 // three-way comparisons in spoken order
 for(const c of findThrees(words,lines,lang)){add({t:c.t,hold:Math.max(3,c.end-c.t+1.6),spoken:c.end,prio:3,kind:'three',i:c.i,cover:true,card:{preset:'e-three',text:c.items.join('\n')},camera:null,sound:'paper',reason:'Three things compared, in the order spoken'});for(let a=c.i;a<=c.j;a++)taken.add(a);applied.add('three-way-order');}
 // numbers: on the final spoken value
 for(const n of findNumbers(words,lang)){if(cand.some(f=>f.kind==='three'&&n.t>=f.t&&n.t<=f.spoken))continue;const sub=labelNear(words,n.i,n.j,lang,taken);add({t:n.t,hold:2.4,prio:2,kind:'number',i:n.i,card:{preset:'e-number',text:n.text,...(sub?{subtitle:sub}:{}),...(L.numberScale!==1?{scale:L.numberScale}:{})},camera:null,sound:'pop',reason:'Number spoken: '+n.text});applied.add('numbers-dominate');}
 // claims: push in, presenter only
 if(L.camera)for(const l of lines){const re=lang==='hi'?CLAIM_HI:CLAIM_EN,m=re.exec(l.text);if(!m&&!/\?\s*$/.test(l.text))continue;
  const ws=words.filter(w=>w.start>=l.start-EPS&&w.start<=l.end+EPS);if(!ws.length)continue;const big=m?m[0].split(/\s+/).map(key).sort((a,b)=>b.length-a.length)[0]:'',cue=m?ws.find(w=>w.k===big||w.k.startsWith(big))||ws[0]:ws[0];
  add({t:cue.start,hold:0,prio:1,kind:'claim',i:cue.i,card:null,camera:'push-in',sound:null,reason:m?'Claim: push in':'Question: push in'});applied.add('camera-claims');}
 // density: keep the stronger card, or the later of two numbers (the final value)
 cand.sort((a,b)=>a.t-b.t||b.prio-a.prio);
 let frames=[];
 for(const f of cand){
  if(f.t<L.quietStart-EPS&&f.card)continue;
  if(!f.card){if(frames.some(g=>g.camera&&Math.abs(g.t-f.t)<4))continue;frames.push(f);continue;}
  const prev=[...frames].reverse().find(g=>g.card);
  if(prev&&f.t-prev.t<L.minGap-EPS){
   applied.add('density');
   const later=f.kind==='number'&&prev.kind==='number';
   if(f.prio>prev.prio||later){frames.splice(frames.indexOf(prev),1);if(later)f.reason+=' (final value)';}else continue;
  }
  frames.push(f);
 }
 if(L.maxCards!=null){const cards=frames.filter(f=>f.card).sort((a,b)=>b.prio-a.prio||a.t-b.t).slice(0,L.maxCards);frames=frames.filter(f=>!f.card||cards.includes(f));}
 frames.sort((a,b)=>a.t-b.t);
 // ends: hold, but clear before the next card
 const cards=()=>frames.filter(f=>f.card);
 for(const f of frames){if(!f.card){f.end=f.t+1;continue;}const next=cards().find(g=>g.t>f.t+EPS);f.end=Math.min(duration,f.t+f.hold,next?next.t-.1:Infinity);}
 // jump cuts: the card on screen covers it; otherwise a new card over the cut
 for(const cut of cuts){
  const need=T.coverEnd(cut,fps);
  if(need>duration+EPS)continue;applied.add('cover-cuts');
  // a card already on screen before the cut covers it (one that lands just before the cut appears at once)
  let f=cards().filter(g=>g.t<=cut-1/fps+EPS&&g.end>=cut-.6).at(-1);
  if(!f){
   if(cut<L.quietStart)continue;
   const before=cards().filter(g=>g.t<cut-.5).at(-1),lo=Math.max(cut-2.5,before?before.t+L.minGap:0),lead=Math.max(.5,(T.COVER.wipe+1)/fps),ws=words.filter(w=>w.start<=cut-lead&&w.start>=lo-EPS),lc=lineAt(lines,cut),w=ws.find(x=>lc&&Math.abs(x.start-lc.start)<1e-3)||(ws.length?ws[0]:words.filter(w=>w.start<=cut-lead).at(-1));
   const t=w?w.start:Math.max(0,cut-1),l=lc||lineAt(lines,t),cw=words.filter(x=>l&&x.start>=l.start-EPS&&x.start<=l.end+EPS&&!STOP.has(x.k)).slice(0,3),text=cw.map(x=>x.text.replace(/[^\p{L}\p{M}\p{N}%₹$\-]/gu,'')).join(' ')||(l?l.text.split(/\s+/).slice(0,3).join(' '):'');
   f={t,prio:5,kind:'cover',i:w?w.i:-1,card:{preset:'e-subtitle',text:lang==='hi'?text:text.toUpperCase()},camera:null,sound:'paper',end:need,reason:'Covers the jump cut at '+cut.toFixed(2)+' s'};
   // the cover wins over anything it would sit on
   frames=frames.filter(g=>!g.card||g.t<t-EPS||g.t>need+EPS||g.kind==='name'&&g.t>cut);frames.push(f);frames.sort((a,b)=>a.t-b.t);
  }else f.reason+='; covers the jump cut at '+cut.toFixed(2)+' s';
  f.cover=true;f.coverCut=cut;f.end=need;
  // nothing else starts under a cover
  for(const g of cards())if(g!==f&&g.t>f.t&&g.t<f.end){if(g.kind==='name'){g.t=Math.max(g.t,f.end);}else frames.splice(frames.indexOf(g),1);}
  const prev=cards().filter(g=>g.t<f.t).at(-1);if(prev&&prev.end>f.t-.05)prev.end=Math.max(prev.t+.3,f.t-.05);
 }
 frames.sort((a,b)=>a.t-b.t);
 for(const f of cards()){if(f.coverCut==null){const next=cards().find(g=>g.t>f.t+EPS);if(next&&f.end>next.t-.05)f.end=Math.max(f.t+.3,next.t-.05);}f.end=Math.min(f.end,duration);}
 frames=frames.filter(f=>!f.card||f.end-f.t>=.3-EPS);
 // a camera move hidden under a full-frame card is wasted
 frames=frames.filter(f=>f.card||!frames.some(g=>g.card&&g.cover&&f.t>=g.t-EPS&&f.t<g.end));
 if(!L.sounds)for(const f of frames)f.sound=null;
 if(!L.camera){for(const f of frames)f.camera=null;frames=frames.filter(f=>f.card);applied.delete('camera-reveals');}
 applied.add('captions-off');if(L.captions)applied.delete('captions-off');
 const out=frames.map((f,n)=>({id:'f'+(n+1),t:round(f.t),end:round(f.end),line:lineAt(lines,f.t)?.text||'',card:f.card?{...f.card,...(f.cover?{cover:true}:{})}:null,camera:f.camera||null,sound:f.sound||null,reason:f.reason,...(f.coverCut!=null?{cut:round(f.coverCut)}:{})}));
 return{frames:out,rules:[...applied].filter(r=>RULES[r]),captions:!!L.captions,lessons:{applied:L.applied,forAI:L.rest},language:lang,shape:input.shape==='16:9'?'16:9':'9:16',fps,duration:round(duration),...(words.some(w=>w.estimated)?{estimatedTimes:true}:{})};
}

// ---- prompt for an AI
const RECIPE=[
 'You storyboard a talking-head video in a warm editorial collage style: printed paper cards with stitched borders, hard offset shadows, a slight tilt and grain. Palette teal #0B626B, coral #F58D8D, mint #51B8A6, cream #F5EBD6, ink #162B36, plum shadow #6E214B. Big words in Lilita One, labels in Inter, short notes in Patrick Hand.',
 'Rules:',
 '1. Speech leads. A card starts on the first sound of the word it shows (use the word times given). Never time from reading speed or the script alone. Keep a short readable hold, then clear it.',
 '2. Text is emphasis, not a transcript. Leave clean presenter-only moments. Cards no closer than about 1.2 s apart unless a jump cut forces it.',
 '3. When a name, fund or company is said, it gets a frame of its own (preset e-name): the brand large on line one, the type (for example SMALL CAP FUND) centred below. Never squeeze a name into a number card. Pull back the camera on a reveal.',
 '4. Money, percentages, crore, lakh and "x times" become number cards (e-number) that dominate: the value large, a short label small. Show the final spoken value; never count through invented values.',
 '5. Three things compared become one three-way card (e-three), one line each, in the order they are spoken. Use e-subtitle for a headline with a deliberate two-line subtitle.',
 '6. Push the camera in on an important claim or question. Do not zoom on every sentence and do not creep constantly.',
 '7. Every jump cut is covered by a full-frame card (cover: true) that is on before the cut, stays fully on for 4 frames after it, then wipes off over 11 frames.',
 '8. Captions stay off unless asked. Sounds: paper for cards and wipes, pencil for drawn lines, pop for numbers. No sound on every letter.',
 '9. Use only the presets listed. Keep text short and in the video\'s language. Never use any real creator\'s or channel\'s name or logo, and never invent facts or numbers that were not spoken.'
].join('\n');
const SCHEMA='Return JSON only: {"frames":[{"id":"f1","t":seconds,"end":seconds,"line":"spoken line","card":{"preset":"e-number","text":"60%","subtitle":"SMALL-CAP","kicker":"","cover":false} or null,"camera":"push-in"|"pull-back"|null,"sound":"paper"|"pencil"|"pop"|null,"reason":"short why"}]}. Frames sorted by t. Times inside the video.';
function prompt(input={}){
 const lang=input.language==='hi'?'hi':'en',words=wordsFrom(input),lines=linesFrom(input,words),L=parseLessons(input.lessons),fps=+input.fps>0?+input.fps:30;
 const presets=PRESETS.map(id=>{const p=T.preset(id);return id+' ('+p.name.toLowerCase()+')';}).join(', ');
 const lessons=(input.lessons||[]).map(String).filter(s=>s.trim());
 const system=RECIPE+'\nPresets: '+presets+'.\n'+(lessons.length?'Lessons from this user (follow them):\n- '+lessons.join('\n- ')+'\n':'')+SCHEMA;
 const wl=lines.map(l=>{const ws=words.filter(w=>w.start>=l.start-EPS&&w.start<=l.end+EPS);return '['+l.start.toFixed(2)+'-'+l.end.toFixed(2)+'] '+(ws.length?ws.map(w=>w.text+'@'+w.start.toFixed(2)).join(' '):l.text);}).join('\n');
 const user=['Language: '+(lang==='hi'?'Hindi':'English')+'. Shape: '+(input.shape==='16:9'?'16:9':'9:16')+'. Frame rate: '+fps+'. Length: '+(+input.duration||words.at(-1)?.end||0).toFixed(2)+' s. Captions: '+(L.captions?'on':'off')+'.',
  'Jump cuts at (s): '+((input.cuts||[]).length?(input.cuts||[]).map(c=>(+c).toFixed(2)).join(', '):'none')+'.',
  ...(input.script?['Script (copy reference; timing comes from the words below):',String(input.script).slice(0,6000)]:[]),
  'Spoken lines with word start times (word@seconds):',wl].join('\n');
 return{system,user};
}

// ---- check what an AI returned
function check(frames,input={}){
 const fixes=[],problems=[],words=wordsFrom(input),lines=linesFrom(input,words),duration=+input.duration>0?+input.duration:(words.at(-1)?.end||0),fps=+input.fps>0?+input.fps:30,L=parseLessons(input.lessons);
 if(typeof frames==='string'){try{frames=JSON.parse(frames.replace(/^\s*```(?:json)?|```\s*$/g,''));}catch{return{frames:[],fixes,problems:['The answer is not valid JSON.'],ok:false};}}
 if(frames&&!Array.isArray(frames)&&Array.isArray(frames.frames))frames=frames.frames;
 if(!Array.isArray(frames))return{frames:[],fixes,problems:['No frames in the answer.'],ok:false};
 const str=(v,n)=>v==null?'':String(v).replace(/[\u0000-\u0009\u000b-\u001f]/g,'').trim().slice(0,n);
 let out=[];const ids=new Set();
 frames.forEach((f,n)=>{
  if(!f||typeof f!=='object'){fixes.push('Frame '+(n+1)+' was not an object and was dropped.');return;}
  let t=+f.t,end=+f.end;if(!Number.isFinite(t)){fixes.push('Frame '+(n+1)+' had no time and was dropped.');return;}
  if(t<0||t>duration){const c=clamp(t,0,Math.max(0,duration-.3));fixes.push('Frame '+(n+1)+' time moved inside the video.');t=c;}
  // snap to the nearest word start within 0.35 s
  const near=words.reduce((b,w)=>Math.abs(w.start-t)<Math.abs((b?.start??1e9)-t)?w:b,null);if(near&&Math.abs(near.start-t)>1e-3&&Math.abs(near.start-t)<=.35){t=near.start;fixes.push('Frame '+(n+1)+' moved onto the word "'+near.text+'".');}
  if(!Number.isFinite(end)||end<=t){end=Math.min(duration,t+2.4);fixes.push('Frame '+(n+1)+' got an end time.');}
  if(end>duration){end=duration;fixes.push('Frame '+(n+1)+' now ends with the video.');}
  let card=null;
  if(f.card&&typeof f.card==='object'){
   let preset=str(f.card.preset,20);if(!PRESETS.includes(preset)){const by=T.catalog.find(p=>p.category==='editorial'&&(p.name.toLowerCase()===preset.toLowerCase()||p.id==='e-'+preset.toLowerCase()));const nw=by?by.id:'e-subtitle';fixes.push('Frame '+(n+1)+' preset "'+preset+'" is now '+nw+'.');preset=nw;}
   const text=str(f.card.text,160);
   if(!text&&!['e-arrow','e-circle'].includes(preset)){fixes.push('Frame '+(n+1)+' had an empty card; the card was removed.');}
   else{card={preset,text};for(const k of ['subtitle','kicker']){const v=str(f.card[k],160);if(v)card[k]=v;}if(f.card.cover===true)card.cover=true;const sc=+f.card.scale;if(Number.isFinite(sc)&&sc>0)card.scale=clamp(sc,.5,2);}
  }
  const camera=CAMERAS.includes(f.camera)?f.camera:null;if(f.camera&&!camera)fixes.push('Frame '+(n+1)+' camera "'+str(f.camera,20)+'" was removed.');
  const sound=SOUNDS.includes(f.sound)?f.sound:null;if(f.sound&&!sound)fixes.push('Frame '+(n+1)+' sound "'+str(f.sound,20)+'" was removed.');
  if(!card&&!camera)return;
  let id=str(f.id,12);if(!id||ids.has(id)){id='f'+(ids.size+1);while(ids.has(id))id+='b';}ids.add(id);
  out.push({id,t:round(t),end:round(end),line:str(f.line,300)||lineAt(lines,t)?.text||'',card,camera:L.camera?camera:null,sound:L.sounds?sound:null,reason:str(f.reason,160)});
 });
 const sorted=out.slice().sort((a,b)=>a.t-b.t);if(sorted.some((f,i)=>f!==out[i]))fixes.push('Frames were put in time order.');out=sorted;
 // three-way order follows speech
 for(const f of out){if(f.card?.preset!=='e-three')continue;const rows=f.card.text.split('\n').filter(Boolean),pos=rows.map(r=>{const k0=key(r.split(/\s+/)[0]);const w=words.find(w=>w.start>=f.t-2&&w.k===k0);return w?w.start:null;});
  if(pos.every(p=>p!=null)){const order=rows.map((r,i)=>[r,pos[i]]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);if(order.join('\n')!==rows.join('\n')){f.card.text=order.join('\n');fixes.push('Frame '+f.id+' rows now follow the spoken order.');}}
  if(rows.length!==3)problems.push('Frame '+f.id+': a three-way card needs three lines.');}
 // rules that are reported, not fixed
 const cards=out.filter(f=>f.card),cuts=(input.cuts||[]).map(Number).filter(c=>c>0&&c<duration);
 for(let i=1;i<cards.length;i++){const a=cards[i-1],b=cards[i],forced=cuts.some(c=>Math.abs(c-b.t)<1.5||Math.abs(c-a.t)<1.5);if(b.t-a.t<MIN_GAP-EPS&&!forced)problems.push('Frames '+a.id+' and '+b.id+' are '+(b.t-a.t).toFixed(2)+' s apart (about 1.2 s is the minimum).');}
 for(const c of cuts){const need=T.coverEnd(c,fps)-EPS,f=cards.find(f=>f.card.cover&&f.t<=c&&f.end>=Math.min(need,duration));if(!f)problems.push('The jump cut at '+c.toFixed(2)+' s is not covered by a full-frame card.');}
 for(const n of findNames(words,input.language==='hi'?'hi':'en')){const f=cards.find(f=>f.card.preset==='e-name'&&Math.abs(f.t-n.t)<1.5);if(!f)problems.push('"'+n.text+'" is named at '+n.t.toFixed(2)+' s but has no name frame.');else{const other=cards.find(g=>g!==f&&g.t<f.end&&g.end>f.t);if(other)problems.push('The name frame '+f.id+' shares the screen with '+other.id+'.');}}
 const numbers=findNumbers(words,input.language==='hi'?'hi':'en');
 for(const n of numbers){if(numbers.some(m=>m!==n&&m.t>n.t&&m.t-n.t<MIN_GAP*1.5&&cards.some(f=>Math.abs(f.t-m.t)<.35)))continue;const f=cards.find(f=>f.t<=n.t+.35&&f.end>=n.t);if(!f)problems.push(n.text+' is spoken at '+n.t.toFixed(2)+' s with no card.');}
 if(L.quietStart)for(const f of cards)if(f.t<L.quietStart)problems.push('Frame '+f.id+' is in the first '+L.quietStart+' s.');
 return{frames:out,fixes,problems,ok:!problems.length};
}

// ---- build: apply frames to an editor project state (call on a copy, e.g. inside draftModelV13.apply)
const POS={
 // 9:16: a seated presenter's face is usually 20 to 50% down the frame, so cards sit in the lower third
 '9:16':{'e-name':[50,72],'e-subtitle':[50,74],'e-number':[50,70],'e-pair':[50,70],'e-three':[50,66],'e-photo':[50,66],'e-note':[50,80],'e-arrow':[60,58],'e-circle':[50,50]},
 '16:9':{'e-name':[50,22],'e-subtitle':[50,24],'e-number':[76,40],'e-pair':[76,40],'e-three':[50,50],'e-photo':[74,44],'e-note':[50,80],'e-arrow':[62,58],'e-circle':[50,50]}
};
// The card engine draws text at a fixed size, so the card is made wide enough for its longest line, and the
// text smaller when even the widest card would not hold it. Widths are in % of the frame width; Lilita One averages
// about 0.6 em a character. One unit of size is about 0.375% of a 9:16 frame's width (0.211% of a 16:9 one).
function fitCard(e,shape){
 const per=shape==='9:16'?.375:.211,maxW=shape==='9:16'?88:64,ems=s=>[...String(s||'')].reduce((n,c)=>n+(c===' '?.28:/[%₹$×WM]/.test(c)?.85:/[0-9.,]/.test(c)?.56:.62),0);
 const lines=String(e.text||'').split('\n'),widest=Math.max(0,...lines.map(ems));if(!widest)return;
 let need=widest*e.size*per+10;if(need>maxW){e.size=Math.max(24,Math.floor(e.size*(maxW-10)/(need-10)));need=widest*e.size*per+10;}
 e.width=Math.round(clamp(Math.max(e.width||0,need),20,maxW));
}
const PUSH={to:1.12,secs:1.2,cap:1.24},PULL={secs:.8},HEAD_Y=.22;
function build(state,frames,opt={}){
 const notes=[],added=[],sounds=[],sp=Number(state.speed)>0?Number(state.speed):1,fps=+opt.fps>0?+opt.fps:30;
 const clips=state.clips||[],units=clips.reduce((n,c)=>n+(c.end-c.start),0),total=units/sp;
 const [rw,rh]=String(state.ratio||'16/9').split('/').map(Number),shape=rw<rh?'9:16':'16:9';
 if(Array.isArray(frames?.frames))frames=frames.frames;
 state.elements=state.elements||[];
 for(const f of frames||[]){
  const t=clamp(+f.t||0,0,total),end=clamp(+f.end||t+2,0,total);
  if(f.card&&end-t>=.1){
   if(state.elements.length>=100){notes.push('Stopped at 100 titles.');break;}
   const e=T.create(f.card.preset,t*sp,end*sp,state.ratio||'16/9');if(!e){notes.push('Frame '+f.id+': unknown preset '+f.card.preset+'.');continue;}
   // the preset's sample words never reach the video
   e.text=String(f.card.text??'');e.subtitle=String(f.card.subtitle??'');e.kicker=String(f.card.kicker??'');
   const [x,y]=POS[shape][f.card.preset]||[50,50];e.x=x;e.y=y;
   if(+f.card.scale>0)e.size=Math.round(e.size*clamp(+f.card.scale,.5,2));
   if(!f.card.cover)fitCard(e,shape);
   if(f.card.cover){e.cover=true;e.x=50;e.y=50;e.width=Math.max(e.width,shape==='9:16'?84:60);if(f.cut!=null||f.card.preset!=='e-three')e.animation='cover-wipe';if(f.cut!=null&&f.cut-t<(T.COVER.wipe+1)/fps)e.wipeIn=false;}
   e.poseFps=fps;e.styleSource='podcast';
   state.elements.push(e);added.push(e.id);
  }
  if(f.sound)sounds.push({t:round(t),sound:f.sound,frame:f.id});
  if(f.camera)camera(state,clips,sp,t,f.camera,notes,f.id);
 }
 state.captions=false;state.audio={...(state.audio||{}),lufs:-16};
 notes.push('Captions off.','Loudness target -16 LUFS.');
 return{added,notes,sounds};
}
// Camera moves on the clip's motion layer (clip.motion, keys in the clip's source time). A clip whose motion layer
// came from head lock is left alone.
function camera(state,clips,sp,t,kind,notes,id){
 let off=0,c=null;const u=t*sp;for(const x of clips){const len=x.end-x.start;if(u>=off-EPS&&u<off+len-EPS){c=x;break;}off+=len;}
 if(!c||c.asset==='blank'){notes.push('Frame '+id+': no footage under the camera move.');return;}
 if(c.headLock||(c.motion&&c.motion.by!=='podcast'&&(c.motion.x?.length||c.motion.y?.length))){notes.push('Frame '+id+': this clip has head lock, so the camera move was skipped.');return;}
 const src=c.start+(u-off),m=c.motion?{...c.motion,scale:[...(c.motion.scale||[])],y:[...(c.motion.y||[])]}:{x:[],y:[],scale:[],ar:1,by:'podcast'};
 const now=(K.valueAt(m.scale,src)??100)/100,target=kind==='push-in'?Math.min(PUSH.cap,now*PUSH.to):1,secs=(kind==='push-in'?PUSH.secs:PULL.secs)*sp,stop=Math.min(c.end,src+secs);
 if(Math.abs(target-now)<1e-3)return;
 const keyAt=(list,tt,v,ease)=>{const i=list.findIndex(k=>Math.abs(k.t-tt)<1/60);const k={t:+tt.toFixed(4),v:+v.toFixed(3),ease};if(i>=0)list[i]=k;else list.push(k);list.sort((a,b)=>a.t-b.t);};
 // the head stays where it is: scale about the centre, moved down by the head's distance from the centre
 const yFor=s=>(.5-HEAD_Y)*(s-1)*100;
 for(const [tt,s,ease] of [[src,now,'smooth'],[stop,target,'smooth']]){keyAt(m.scale,tt,s*100,ease);keyAt(m.y,tt,yFor(s),ease);}
 c.motion=m;
}

const api={PRESETS,RULES,CAMERAS,SOUNDS,storyboard,prompt,check,build,parseLessons,findNumbers:(words,lang='en')=>findNumbers(wordsFrom({words}),lang),key};
if(node)module.exports=api;else root.podcastStyleV17=api;
})(globalThis);
