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

const PRESETS=['e-number','e-pair','e-name','e-subtitle','e-three','e-photo','e-note','e-arrow','e-circle','e-icon','e-stat','e-phone','e-chart','e-check'];
const CAMERAS=['push-in','pull-back','punch'],SOUNDS=['paper','pencil','pop','whoosh','tick'];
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
 'density':'No two cards closer than about 1.2 s unless a cut forces it.',
 'key-phrases':'The hook and key phrases become headlines, with clean presenter-only moments between them.',
 'frame-kit':'Headlines carry an icon for what is said; apps get a phone, growth gets a drawn chart, steps get a checklist, counts get a row of icons.',
 'punch-cuts':'Every second sentence cuts to a closer shot and back, so the presenter never sits still for long.',
 'retakes':'A sentence started again is cut back to the last take.'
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
// 0.18.1: everyday words that never make a headline or a label
for(const w of ['already','really','actually','days','day','how','when','where','why','should','if','because','too','now','yes','well','okay','ok','look','see','saw','right','get','got','make','made','know','knew','thought','think','want','wanted','going','go','went','let','us','me','him','her','been','being','am','against','use','used','done','checked','liked','did','start','started','thing','things','lot','many','much','other','out','off','only','even','still','again','back','way','say','said','tell','told','come','came','take','took','need','something','anything','everything','please','guys','hello','hi','today','basically','literally','kind','sort','bit','little','कुछ','बहुत','अब','तब','जब','फिर','क्या','कैसे','यहाँ','वहाँ','सब','लोग','kuch','bahut','ab','tab','jab','phir','kya','kaise','sab'])STOP.add(key(w));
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
const COUNT_NOUN=K_(['investors','investor','people','users','user','customers','subscribers','followers','views','downloads','members','families','students','clients','accounts','companies','stocks','shares','funds','viewers','creators','employees','jobs','indians','traders','orders','installs','लोग','लोगों','निवेशक','निवेशकों','ग्राहक','ग्राहकों','यूज़र्स','log','logon','niveshak','niveshakon']);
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
   else if(BIG.has(k)&&(cur||[1,2].some(o=>CURRENCY.has(words[a+o]?.k||''))||COUNT_NOUN.has(words[a+1]?.k||''))){unitWord=words[a].text;kind='money';end=a;}
   else if(numberWord(k,lang)||!STOP.has(k))break;
  }
  for(let a=end+1;a<=Math.min(words.length-1,end+2);a++)if(CURRENCY.has(words[a].k)){cur=/dollar|usd/.test(words[a].k)?'$':'₹';end=a;break;}
  // "one crore investors" counts people: no currency sign
  const counted=!cur&&[1,2].some(o=>COUNT_NOUN.has(words[end+o]?.k||''))?words[end+([1,2].find(o=>COUNT_NOUN.has(words[end+o]?.k||'')))]:null;
  if(!kind&&cur)kind='money';
  if(!kind||!(value>0))continue;
  // "2 times a day" is not a big number
  if(kind==='times'&&value<2)continue;
  const hi=lang==='hi',v=fmt(value);if(counted)cur='';const C_=counted?'':(cur||'₹');
  const text=kind==='percent'?v+'%':kind==='times'?v+'×':kind==='lakhcrore'?C_+v+(hi?' लाख करोड़':' LAKH CRORE'):kind==='crore'?C_+v+(hi?' करोड़':' CRORE'):kind==='lakh'?C_+v+(hi?' लाख':' LAKH'):C_+v+(unitWord?' '+(hi?unitWord:unitWord.toUpperCase()):'');
  out.push({t:words[i].start,end:words[end].end,i,j:end,text,kind,value,...(counted?{label:(hi?counted.text:counted.text.toUpperCase()).replace(/[^\p{L}\p{M}\p{N}\-]/gu,'')}:{})});i=end;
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

// ---- sentences, brand names and key phrases (0.18.1: ordinary speech gets headlines too, not only numbers)
const ENDS=w=>/[.?!।]["')\]]?$/.test(w?.text||'');
function sentencesFrom(words){
 const raw=[];let cur=[];for(const w of words){cur.push(w);if(ENDS(w)){raw.push(cur);cur=[];}}if(cur.length)raw.push(cur);
 // speech without punctuation: break at pauses, or after 16 words
 const out=[];for(const s of raw){let part=[];for(const w of s){if(part.length&&((w.start-part.at(-1).end>.7&&part.length>=4)||part.length>=16)){out.push(part);part=[];}part.push(w);}if(part.length)out.push(part);}
 return out;
}
// Long sentences in clauses (split after a comma or before and / but / so / because), so each idea can get a headline.
function clausesFrom(sents){
 const out=[];for(const s of sents){let part=[];
  for(let n=0;n<s.length;n++){const w=s[n],left=s.length-n;
   if(part.length>=4&&left>=4&&(/^(and|but|so|because|then|और|लेकिन|क्योंकि|aur|lekin|kyunki)$/.test(w.k)||/[,;:]$/.test(part.at(-1).text))){out.push(part);part=[];}
   part.push(w);}
  if(part.length)out.push(part);}
 return out;
}
const PHRASE_OK=K_(['invest','investing','start','started','build','built']);
// Capitalised runs inside a sentence ("Small Case", "Nifty 50"). Said twice or more: a brand that gets a name frame.
function findProper(words,lang){
 const runs=[],brands=[];if(lang==='hi')return{runs,brands};
 const cap=w=>/^\p{Lu}[\p{L}\p{N}&'’\-]*[.,;:!?"')]*$/u.test(w.text)&&[...w.k].length>1&&!STOP.has(w.k)&&!NOT_NAME.has(w.k)&&!numberWord(w.k,lang);
 for(let i=0;i<words.length;i++){
  if(!cap(words[i]))continue;const initial=i===0||ENDS(words[i-1]);let j=i;
  while(j+1<words.length&&j-i<2&&!/[.,;:!?]["')]?$/.test(words[j].text)&&(cap(words[j+1])||/^\d+$/.test(words[j+1].k)))j++;
  runs.push({i,j,initial,id:words.slice(i,j+1).map(w=>w.k).join(' ')});i=j;
 }
 const by=new Map();for(const r of runs){if(!by.has(r.id))by.set(r.id,[]);by.get(r.id).push(r);}
 for(const [,list] of by){if(list.length>=2&&list.some(r=>!r.initial)){const r=list[0],ws=words.slice(r.i,r.j+1);brands.push({t:ws[0].start,i:r.i,j:r.j,end:ws.at(-1).end,text:ws.map(w=>w.text.replace(/[^\p{L}\p{M}\p{N}&\-]/gu,'')).join(' ').toUpperCase(),all:list});}}
 return{runs:runs.filter(r=>!r.initial||r.j>r.i),brands:brands.sort((a,b)=>a.t-b.t)};
}
// The headline of one sentence: its strongest word (with its neighbour), and up to three other content words below.
function phraseFor(ws,lang,runs,taken){
 const len=w=>[...w.k].length,content=ws.filter(w=>(!STOP.has(w.k)||PHRASE_OK.has(w.k))&&!numberWord(w.k,lang)&&!PERCENT.has(w.k)&&!CURRENCY.has(w.k)&&len(w)>=(lang==='hi'?2:3)&&!taken.has(w.i));
 if(!content.length)return null;
 const runOf=w=>runs.find(r=>w.i>=r.i&&w.i<=r.j),score=w=>len(w)+(runOf(w)?6:0)+2*ws.indexOf(w)/ws.length;
 const main=content.reduce((b,w)=>score(w)>score(b)?w:b),run=runOf(main);let group=[main];
 if(run)group=ws.filter(w=>w.i>=run.i&&w.i<=run.j);
 else{const prev=content.find(w=>w.i===main.i-1),next=content.find(w=>w.i===main.i+1);if(prev)group=[prev,main];else if(next)group=[main,next];}
 const txt=list=>{const s=list.map(w=>w.text.replace(/[^\p{L}\p{M}\p{N}&%\-]/gu,'')).filter(Boolean).join(' ');return lang==='hi'?s:s.toUpperCase();};
 if(txt(group).length>20)group=[main];
 // below it: the words that follow (up to three, as spoken), else the content words before it
 const at=ws.indexOf(group.at(-1)),soft=w=>STOP.has(w.k)&&!PHRASE_OK.has(w.k);let rest=[];
 for(let a=at+1;a<ws.length&&rest.length<3;a++){if(taken.has(ws[a].i)||numberWord(ws[a].k,lang))break;rest.push(ws[a]);if(/[,;:.?!।]$/.test(ws[a].text))break;}
 while(rest.length&&soft(rest.at(-1)))rest.pop();if(rest.length&&rest.every(soft))rest=[];
 // nothing after it: the words before it join the headline in spoken order ("EVERYONE TRAVELING")
 if(!rest.length){const before=content.filter(w=>w.i<group[0].i).slice(-2);if(before.length&&txt([...before,...group]).length<=22)return{t:before[0].start,i:before[0].i,j:group.at(-1).i,main:txt([...before,...group]),sub:''};rest=before.slice(-1);}
 while(rest.length&&txt(rest).length>26)rest.pop();
 return{t:group[0].start,i:group[0].i,j:group.at(-1).i,main:txt(group),sub:txt(rest)};
}

// ---- three-way comparisons
const ORD=[K_(['first','firstly','1st','पहला','पहली','पहले','pehla','pehli','pahla']),K_(['second','secondly','2nd','दूसरा','दूसरी','दूसरे','doosra','dusra','doosri']),K_(['third','thirdly','3rd','lastly','तीसरा','तीसरी','तीसरे','teesra','tisra','teesri'])];
const LIST_CUE=K_(['three','3','तीन','teen','approaches','approach','ways','types','kinds','options','styles','तरीके','तरह','प्रकार']);
function itemAfter(words,i,lang,limit){
 const ws=[];for(let a=i+1;a<Math.min(words.length,limit??i+7)&&ws.length<2;a++){const w=words[a];if(ORD.some(s=>s.has(w.k)))break;if(STOP.has(w.k)||/^(one|approach|way|type|option|is|फंड|तरीका)$/.test(w.k))continue;ws.push(w);if(/[,.;।]$/.test(w.text))break;}
 return ws;
}
function findThrees(words,lines,lang,sents=[]){
 const out=[],up=s=>lang==='hi'?s:s.toUpperCase(),txt=ws=>ws.map(w=>w.text.replace(/[^\p{L}\p{M}\p{N}\-]/gu,'')).join(' ');
 // ordinals: first ... second ... third within 25 s
 for(let a=0;a<words.length;a++){
  if(!ORD[0].has(words[a].k))continue;const b=words.findIndex((w,i)=>i>a&&ORD[1].has(w.k)&&w.start-words[a].start<25);if(b<0)continue;const c=words.findIndex((w,i)=>i>b&&ORD[2].has(w.k)&&w.start-words[a].start<25);if(c<0)continue;
  const items=[itemAfter(words,a,lang,b),itemAfter(words,b,lang,c),itemAfter(words,c,lang)];if(items.some(x=>!x.length))continue;
  out.push({t:words[a].start,i:a,j:items[2].at(-1).i,items:items.map(x=>up(txt(x))),words:items,end:items[2].at(-1).end,how:'ordinals'});a=c;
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
  out.push({t:g[0][0].start,i:g[0][0].i,j:g[2].at(-1).i,items:g.map(x=>up(txt(x))),words:g,end:g[2].at(-1).end,how:'list'});
 }
 // 0.18.1: any sentence that ends in three short items ("hotels, airlines, ticketing platforms")
 for(const s of sents){
  const groups=[];let cur=[];for(const w of s){if(/^(and|or|और|aur|ya|या)$/.test(w.k)){if(cur.length)groups.push(cur);cur=[];continue;}cur.push(w);if(/[,;]$/.test(w.text)){groups.push(cur);cur=[];}}
  if(cur.length)groups.push(cur);if(groups.length<3)continue;
  const g=groups.slice(-3).map(x=>x.filter(w=>!STOP.has(w.k)&&!LIST_CUE.has(w.k)));if(groups.length===3)g[0]=g[0].slice(-1);
  if(groups.slice(-2).some(x=>x.length>3)||(groups.length>3&&groups.at(-3).length>3)||g.some(x=>!x.length||x.length>3||!x.some(w=>[...w.k].length>=4)||x.some(w=>numberWord(w.k,lang))))continue;
  if(out.some(o=>Math.abs(o.t-g[0][0].start)<3))continue;
  out.push({t:g[0][0].start,i:g[0][0].i,j:g[2].at(-1).i,items:g.map(x=>up(txt(x))),words:g,end:g[2].at(-1).end,how:'list'});
 }
 return out;
}

// ---- 0.19 frame kit: icons for what is said, and the card kind a sentence asks for
const ICON_WORDS=[
 ['indian-rupee',['money','rupee','rupees','paisa','paise','पैसा','पैसे','income','salary','earn','earning','earnings','profit','revenue','कमाई']],
 ['trending-up',['invest','investing','investment','investments','investor','stock','stocks','shares','market','markets','equity','returns','wealth','निवेश','शेयर']],
 ['sprout',['grow','growth','growing','compounding','compound','seed']],
 ['plane',['travel','traveling','travelling','flight','flights','airline','airlines','trip','trips','यात्रा']],
 ['hotel',['hotel','hotels']],['ticket',['ticket','tickets','ticketing','booking','bookings']],
 ['smartphone',['app','apps','phone','mobile','download','फोन','ऐप']],
 ['lightbulb',['idea','ideas','think','thinking','आइडिया','सोच']],
 ['hammer',['build','building','built','make','making','create','creating','बनाना','बनाओ']],
 ['rocket',['start','starting','started','begin','launch','startup','startups','शुरू']],
 ['clock',['time','years','early','minutes','hours','समय','साल']],
 ['users',['people','users','customers','investors','audience','team','लोग','निवेशक']],
 ['landmark',['bank','banks','government','बैंक','सरकार']],['house',['house','home','rent','property','घर']],['car',['car','cars']],
 ['utensils',['food','restaurant','restaurants','khana','खाना']],['heart-pulse',['health','healthy','doctor','hospital']],
 ['graduation-cap',['learn','learning','school','college','study','education','course','courses','पढ़ाई']],
 ['triangle-alert',['risk','risky','danger','mistake','mistakes','scam','loss','losses','गलती','नुकसान']],
 ['shield-check',['safe','safety','secure','security','insurance']],['target',['goal','goals','target','focus','लक्ष्य']],
 ['briefcase',['job','jobs','work','career','business','company','companies','office','काम','नौकरी','बिज़नेस']],
 ['cpu',['ai','technology','tech','software','computer','computers']],['video',['video','videos','content','youtube','reel','reels','वीडियो']],
 ['book-open',['book','books','read','reading']],['coins',['gold','coin','coins','save','saving','savings','बचत']],
 ['hand-coins',['loan','loans','debt','emi','कर्ज']],['receipt',['tax','taxes','bill','bills']],['globe',['world','global','country','countries','दुनिया']],
 ['trophy',['win','winning','success','successful','champion']],['zap',['fast','quick','quickly','instant','energy']],
 ['brain',['mind','brain','psychology','mindset','habit','habits']],['heart',['love','passion','family','परिवार']],
 ['shopping-cart',['buy','buying','shopping','spend','spending','खरीद']],['handshake',['deal','deals','partner','partnership','trust']],
 ['calendar',['day','days','week','weeks','month','months','daily','monthly']],['store',['shop','store','brand','brands','दुकान']]
];
const ICON=new Map();for(const [ic,list] of ICON_WORDS)for(const w of list){const k=key(w);if(!ICON.has(k))ICON.set(k,ic);}
const ICON_STEMS=[...ICON.keys()].filter(k=>[...k].length>=5);
function iconIn(ws){
 const list=(ws||[]).filter(w=>w&&[...(w.k||'')].length>=2).sort((a,b)=>[...b.k].length-[...a.k].length);
 for(const w of list){if(ICON.has(w.k))return ICON.get(w.k);}
 for(const w of list){const stem=ICON_STEMS.find(k=>w.k.startsWith(k));if(stem)return ICON.get(stem);}
 return null;
}
const PHONE_WORDS=K_(['app','apps','download','downloaded','website','phone','mobile','ऐप','वेबसाइट','फोन']);
const CHART_UP=K_(['grow','grows','growth','growing','grew','rise','rising','rose','increase','increased','increasing','double','doubled','doubles','compounding','compounded','boom','बढ़ता','बढ़ा','बढ़ेगा','बढ़ी']);
const CHART_DOWN=K_(['fall','falls','fell','falling','drop','dropped','crash','crashed','decline','declined','गिरा','गिरता','गिरावट']);
const STEP_WORDS=K_(['steps','step','tips','rules','habits','checklist','things','कदम','टिप्स']);
const COUNT_ICON={downloads:'download',views:'eye',subscribers:'user-plus',followers:'user-plus'};
// A sentence started again ("So the thing is... So the thing is, you should") keeps only the last take.
function retakes(words){
 const out=[],ks=words.map(w=>w.k);let from=0;
 for(let i=0;i+2<words.length;i++){
  if(i<from)continue;const g=ks.slice(i,i+3);if(g.join('').length<8)continue;
  for(let j=i+3;j<=Math.min(words.length-3,i+12);j++){
   if(!g.every((k,n)=>ks[j+n]===k))continue;
   // a finished sentence of six or more words in between is a real repeat, not a retake
   const mid=words.slice(i,j);if(mid.length>=6&&mid.slice(0,-1).some(w=>ENDS(w)))break;
   if(words[j].start-words[i].start>8)break;
   out.push({start:round(words[i].start),end:round(Math.max(words[i].start,words[j].start-.05)),why:'Started again: "'+mid.slice(0,4).map(w=>w.text).join(' ')+'"'});from=j;break;
  }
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
 const paceK={calm:1.6,balanced:1,punchy:.75}[input.pace]||1;L.minGap*=paceK;
 const applied=new Set(['speech-timing']),cand=[],taken=new Set();
 const add=(f)=>cand.push(f);
 // names: own frame, pull-back
 for(const n of findNames(words,lang)){add({t:n.t,hold:2.2,prio:4,kind:'name',i:n.i,card:{preset:'e-name',text:n.text,...(n.subtitle?{subtitle:n.subtitle}:{})},camera:'pull-back',sound:'paper',reason:'Names '+n.text.toLowerCase().replace(/(^|\s)\S/g,m=>m.toUpperCase())+': its own frame'});for(let a=n.i;a<=n.j;a++)taken.add(a);applied.add('name-own-frame');applied.add('camera-reveals');}
 // three-way comparisons in spoken order
 const sents=sentencesFrom(words),proper=findProper(words,lang);
 // brands said twice or more: a name frame at the first mention
 for(const b of proper.brands){if([...Array(b.j-b.i+1)].some((_,k)=>taken.has(b.i+k)))continue;add({t:b.t,hold:2.2,prio:4,kind:'name',i:b.i,card:{preset:'e-name',text:b.text},camera:'pull-back',sound:'paper',reason:'Names '+b.text.toLowerCase().replace(/(^|\s)\S/g,m=>m.toUpperCase())+': its own frame'});for(const r of b.all)for(let a=r.i;a<=r.j;a++)taken.add(a);applied.add('name-own-frame');applied.add('camera-reveals');}
 for(const c of findThrees(words,lines,lang,sents)){add({t:c.t,hold:Math.max(3,c.end-c.t+1.6),spoken:c.end,prio:3,kind:'three',i:c.i,groups:c.words,cover:true,card:{preset:'e-three',text:c.items.join('\n')},camera:null,sound:'paper',reason:'Three things compared, in the order spoken'});for(let a=c.i;a<=c.j;a++)taken.add(a);applied.add('three-way-order');}
 // numbers: on the final spoken value
 for(const n of findNumbers(words,lang)){if(cand.some(f=>f.kind==='three'&&n.t>=f.t&&n.t<=f.spoken))continue;const sub=n.label||labelNear(words,n.i,n.j,lang,taken);add({t:n.t,hold:2.4,prio:2,kind:'number',i:n.i,counted:n.label?String(n.label).toLowerCase():null,card:{preset:'e-number',text:n.text,...(sub?{subtitle:sub}:{}),...(L.numberScale!==1?{scale:L.numberScale}:{})},camera:null,sound:'pop',reason:'Number spoken: '+n.text});applied.add('numbers-dominate');}
 // claims: push in, presenter only
 if(L.camera)for(const l of lines){const re=lang==='hi'?CLAIM_HI:CLAIM_EN,m=re.exec(l.text);if(!m&&!/\?\s*$/.test(l.text))continue;
  const ws=words.filter(w=>w.start>=l.start-EPS&&w.start<=l.end+EPS);if(!ws.length)continue;const big=m?m[0].split(/\s+/).map(key).sort((a,b)=>b.length-a.length)[0]:'',cue=m?ws.find(w=>w.k===big||w.k.startsWith(big))||ws[0]:ws[0];
  add({t:cue.start,hold:0,prio:1,kind:'claim',i:cue.i,card:null,camera:'push-in',sound:null,reason:m?'Claim: push in':'Question: push in'});applied.add('camera-claims');}
 // key phrases: a headline for the hook, then for sentences that have nothing else (clean push-ins stay clean)
 const phrases=[];
 const clauses=clausesFrom(sents);
 clauses.forEach((s,n)=>{
  const first=n===0,a=s[0].start,b=s.at(-1).end;if(s.length<(first?3:4))return;
  if(cand.some(f=>f.card&&f.t>=a-EPS&&f.t<=b+EPS))return;
  const claim=cand.find(f=>f.kind==='claim'&&f.t>=a-EPS&&f.t<=b+EPS);if(claim&&!first)return;
  const p=phraseFor(s,lang,proper.runs,taken);if(!p||!p.main)return;
  if(claim)cand.splice(cand.indexOf(claim),1);
  const q=/\?["')\]]?$/.test(s.at(-1).text),last=n===clauses.length-1&&clauses.length>2;
  phrases.push({t:p.t,hold:2.2,prio:first?1.5:0,kind:'phrase',i:p.i,card:{preset:phrases.length%2&&p.sub?'e-pair':'e-subtitle',text:p.main+(q?'?':''),...(p.sub?{subtitle:p.sub}:{})},camera:null,sound:'paper',reason:first?'Hook headline':last?'Closing line':'Key phrase'});
 });
 if(phrases.length)applied.add('key-phrases');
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
 // phrases fill the gaps: never on top of a stronger card, and about 3 s from any other card
 {const gapP=2.2*(L.minGap/MIN_GAP),clear=(f,g)=>f.t+1.5<=g.t||g.t+(g.kind==='three'||g.cover?g.hold+.4:1.8)<=f.t;
  for(const f of phrases){if(f.t<L.quietStart-EPS)continue;if(frames.every(g=>!g.card||(clear(f,g)&&Math.abs(f.t-g.t)>=gapP-EPS)))frames.push(f);}}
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
 // 0.19 frame kit: each card gets the kind its sentence asks for, and an icon where a word has one
 if(input.kit!==false){
  const sentOf=i=>sents.find(s=>s.some(w=>w.i===i))||[];let phones=0,charts=0,lastKit='';
  for(const f of frames){
   if(!f.card)continue;const c=f.card;
   if(f.kind==='phrase'&&!f.cover){
    const s=sentOf(f.i),pw=s.filter(w=>Math.abs(w.i-f.i)<=2);
    const brand=proper.brands.find(b=>s.some(w=>w.i>=b.i&&w.i<=b.j));
    if(phones<2&&lastKit!=='e-phone'&&s.some(w=>PHONE_WORDS.has(w.k))){f.card={preset:'e-phone',text:brand?brand.text.toLowerCase().replace(/(^|\s)\S/g,m=>m.toUpperCase()):c.text,...(c.subtitle?{subtitle:c.subtitle}:{}),icon:'smartphone'};phones++;f.sound='whoosh';f.reason+='; phone mock-up';}
    else if(charts<2&&lastKit!=='e-chart'&&s.some(w=>CHART_UP.has(w.k)||CHART_DOWN.has(w.k))){const down=s.some(w=>CHART_DOWN.has(w.k))&&!s.some(w=>CHART_UP.has(w.k));f.card={preset:'e-chart',text:c.text,...(c.subtitle?{subtitle:c.subtitle}:{}),trend:down?'down':'up'};charts++;f.sound='pencil';f.reason+='; drawn chart';}
    else{const ic=iconIn(pw)||iconIn(s);if(ic){f.card={...c,preset:'e-icon',icon:ic};f.reason+='; icon';}}
   }else if(f.kind==='number'&&f.counted){const k=key(f.counted);f.card={...c,preset:'e-stat',icon:COUNT_ICON[k]||'user',iconCount:5};f.reason+='; a row of icons';}
   else if(f.kind==='three'&&f.groups){
    const icons=f.groups.map(g=>iconIn(g)),starts=f.groups.map(g=>g[0]?.start),s=sentOf(f.i);
    if(s.some(w=>STEP_WORDS.has(w.k))){f.card={...c,preset:'e-check',ticks:starts.map(x=>Number.isFinite(x)?round(Math.max(0,x-f.t)+.25):null)};f.sound='tick';f.ticks=starts.filter(Number.isFinite).map(round);f.reason+='; a checklist, ticked as each is said';}
    else if(icons.filter(Boolean).length>=2)f.card={...c,icons:icons.map(x=>x||'sparkles')};
    if(f.sound==='paper')f.sound='whoosh';
   }
   if(f.cover&&f.kind!=='three'&&f.sound==='paper')f.sound='whoosh';
   lastKit=f.card.preset;
  }
  applied.add('frame-kit');
 }
 // cuts to a closer shot: every second sentence, away from cards and other camera moves
 if(L.camera&&input.punch!==false){
  let k=0;for(const s of sents){if(s.length<5)continue;const t=s[0].start;if(t<1||t>duration-2)continue;k++;if(k%2)continue;
   if(frames.some(g=>g.camera&&Math.abs(g.t-t)<3)||frames.some(g=>g.card&&(Math.abs(g.t-t)<1.2||g.cover&&t>=g.t-.5&&t<g.end+.3)))continue;
   frames.push({t,end:t+1,card:null,camera:'punch',sound:null,reason:'Cut to a closer shot'});applied.add('punch-cuts');}
  frames.sort((a,b)=>a.t-b.t);
 }
 if(!L.sounds)for(const f of frames)f.sound=null;
 if(!L.camera){for(const f of frames)f.camera=null;frames=frames.filter(f=>f.card);applied.delete('camera-reveals');}
 applied.add('captions-off');if(L.captions)applied.delete('captions-off');
 const out=frames.map((f,n)=>({id:'f'+(n+1),t:round(f.t),end:round(f.end),line:lineAt(lines,f.t)?.text||'',card:f.card?{...f.card,...(f.cover?{cover:true}:{})}:null,camera:f.camera||null,sound:f.sound||null,reason:f.reason,...(f.coverCut!=null?{cut:round(f.coverCut)}:{}),...(f.ticks?{ticks:f.ticks}:{})}));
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
 '8. Captions stay off unless asked. Sounds: paper for cards, whoosh for full-frame wipes and phones, pencil for drawn lines and charts, pop for numbers, tick for checklists. No sound on every letter.',
 '9. The first sentence is the hook: give it a headline (e-subtitle: two or three strong words large, a short supporting line below). After that, every key idea gets a headline or label pair (e-subtitle or e-pair) on its spoken word, so there is a new visual about every 4 to 7 seconds, with clean presenter-only moments between. A push-in on a claim stays clean: no card during it.',
 '10. A brand, product or company said more than once is a name: e-name at its first mention. A sentence that ends in three short items is a three-way card. A count of people or things ("one crore investors") is a number card without a currency sign.',
 '11. Use only the presets listed. Keep text short and in the video\'s language. Never use any real creator\'s or channel\'s name or logo, and never invent facts or numbers that were not spoken.',
 '12. Frame kit: give a headline an icon (e-icon with "icon": a Lucide icon name such as rocket, plane, indian-rupee, users, lightbulb) when a word in it has an obvious picture; an app, website or download gets e-phone; growth or a fall gets e-chart ("trend": "up" or "down", never values); steps or tips get e-check (one line each, "ticks": seconds after the card starts when each is said); a count of people or things gets e-stat ("icon" and "iconCount" up to 8); three-way rows may carry "icons" (three names). Between cards, "camera": "punch" cuts to a closer shot (and back on the next punch) about every second sentence.'
].join('\n');
const SCHEMA='Return JSON only: {"frames":[{"id":"f1","t":seconds,"end":seconds,"line":"spoken line","word":"the spoken word the frame lands on","card":{"preset":"e-number","text":"60%","subtitle":"SMALL-CAP","kicker":"","cover":false,"icon":"optional","icons":["optional"],"trend":"up|down (e-chart)","ticks":[seconds],"iconCount":5} or null,"camera":"push-in"|"pull-back"|"punch"|null,"sound":"paper"|"pencil"|"pop"|"whoosh"|"tick"|null,"reason":"short why"}]}. Frames sorted by t. Times inside the video.';
function prompt(input={}){
 const lang=input.language==='hi'?'hi':'en',words=wordsFrom(input),lines=linesFrom(input,words),L=parseLessons(input.lessons),fps=+input.fps>0?+input.fps:30;
 const presets=PRESETS.map(id=>{const p=T.preset(id);return id+' ('+p.name.toLowerCase()+')';}).join(', ');
 const lessons=(input.lessons||[]).map(String).filter(s=>s.trim());
 const system=RECIPE+'\nPresets: '+presets+'.\n'+(lessons.length?'Lessons from this user (follow them):\n- '+lessons.join('\n- ')+'\n':'')+SCHEMA;
 // 0.19: lines with their times are enough (every word with its time is most of the request); each frame names the word
 // it lands on and check() puts it there. input.wordTimes sends every word's time as before.
 const wl=lines.map(l=>{const ws=words.filter(w=>w.start>=l.start-EPS&&w.start<=l.end+EPS);return '['+l.start.toFixed(2)+'-'+l.end.toFixed(2)+'] '+(input.wordTimes&&ws.length?ws.map(w=>w.text+'@'+w.start.toFixed(2)).join(' '):ws.length?ws.map(w=>w.text).join(' '):l.text);}).join('\n');
 const user=['Language: '+(lang==='hi'?'Hindi':'English')+'. Shape: '+(input.shape==='16:9'?'16:9':'9:16')+'. Frame rate: '+fps+'. Length: '+(+input.duration||words.at(-1)?.end||0).toFixed(2)+' s. Captions: '+(L.captions?'on':'off')+'.',
  'Aim for about '+Math.max(3,Math.round((+input.duration||words.at(-1)?.end||0)/4.5))+' frames.','Jump cuts at (s): '+((input.cuts||[]).length?(input.cuts||[]).map(c=>(+c).toFixed(2)).join(', '):'none')+'.',
  ...(input.script?['Script (copy reference; timing comes from the words below):',String(input.script).slice(0,6000)]:[]),
  input.wordTimes?'Spoken lines with word start times (word@seconds):':'Spoken lines with start and end times (seconds). Give every frame a "word": the spoken word it lands on, as written in its line.',wl].join('\n');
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
  // 0.19: onto the word the frame names, the one nearest its time (within 4 s)
  if(typeof f.word==='string'&&f.word.trim()){const k=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,''),key=k(f.word.split(/\s+/)[0]),hit=words.filter(w=>k(w.text)===key&&Math.abs(w.start-t)<=4).sort((a,b)=>Math.abs(a.start-t)-Math.abs(b.start-t))[0];if(hit){if(Number.isFinite(end)&&end>t)end+=hit.start-t;t=hit.start;}}
  // snap to the nearest word start within 0.35 s
  const near=words.reduce((b,w)=>Math.abs(w.start-t)<Math.abs((b?.start??1e9)-t)?w:b,null);if(near&&Math.abs(near.start-t)>1e-3&&Math.abs(near.start-t)<=.35){t=near.start;fixes.push('Frame '+(n+1)+' moved onto the word "'+near.text+'".');}
  if(!Number.isFinite(end)||end<=t){end=Math.min(duration,t+2.4);fixes.push('Frame '+(n+1)+' got an end time.');}
  if(end>duration){end=duration;fixes.push('Frame '+(n+1)+' now ends with the video.');}
  let card=null;
  if(f.card&&typeof f.card==='object'){
   let preset=str(f.card.preset,20);if(!PRESETS.includes(preset)){const by=T.catalog.find(p=>p.category==='editorial'&&(p.name.toLowerCase()===preset.toLowerCase()||p.id==='e-'+preset.toLowerCase()));const nw=by?by.id:'e-subtitle';fixes.push('Frame '+(n+1)+' preset "'+preset+'" is now '+nw+'.');preset=nw;}
   const text=str(f.card.text,160);
   if(!text&&!['e-arrow','e-circle'].includes(preset)){fixes.push('Frame '+(n+1)+' had an empty card; the card was removed.');}
   else{card={preset,text};for(const k of ['subtitle','kicker']){const v=str(f.card[k],160);if(v)card[k]=v;}if(f.card.cover===true)card.cover=true;if(typeof f.card.icon==='string'&&/^[a-z0-9-]{2,40}$/.test(f.card.icon))card.icon=f.card.icon;if(Array.isArray(f.card.icons))card.icons=f.card.icons.slice(0,3).map(x=>typeof x==='string'&&/^[a-z0-9-]{2,40}$/.test(x)?x:'sparkles');if(['up','down'].includes(f.card.trend))card.trend=f.card.trend;if(Array.isArray(f.card.ticks))card.ticks=f.card.ticks.slice(0,5).map(x=>Number.isFinite(+x)&&x!==null?clamp(+x,0,30):null);const ic=Math.round(+f.card.iconCount);if(ic>=1&&ic<=8)card.iconCount=ic;const sc=+f.card.scale;if(Number.isFinite(sc)&&sc>0)card.scale=clamp(sc,.5,2);}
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
 for(const n of numbers){if(numbers.some(m=>m!==n&&m.t>n.t&&m.t-n.t<MIN_GAP*1.5&&cards.some(f=>Math.abs(f.t-m.t)<.35)))continue;const f=cards.find(f=>f.t<=n.t+.35&&f.end>=n.t);if(!f&&n.t<duration-1)problems.push(n.text+' is spoken at '+n.t.toFixed(2)+' s with no card.');}
 if(L.quietStart)for(const f of cards)if(f.t<L.quietStart)problems.push('Frame '+f.id+' is in the first '+L.quietStart+' s.');
 return{frames:out,fixes,problems,ok:!problems.length};
}

// ---- build: apply frames to an editor project state (call on a copy, e.g. inside draftModelV13.apply)
const POS={
 // 9:16: a seated presenter's face is usually 20 to 50% down the frame, so cards sit in the lower third
 '9:16':{'e-name':[50,72],'e-subtitle':[50,74],'e-number':[50,70],'e-pair':[50,70],'e-three':[50,66],'e-photo':[50,66],'e-note':[50,80],'e-arrow':[60,58],'e-circle':[50,50],'e-icon':[50,72],'e-stat':[50,70],'e-phone':[50,60],'e-chart':[50,70],'e-check':[50,60]},
 '16:9':{'e-name':[50,22],'e-subtitle':[50,24],'e-number':[76,40],'e-pair':[76,40],'e-three':[50,50],'e-photo':[74,44],'e-note':[50,80],'e-arrow':[62,58],'e-circle':[50,50],'e-icon':[74,40],'e-stat':[76,40],'e-phone':[78,50],'e-chart':[74,44],'e-check':[50,50]}
};
// The card engine draws text at a fixed size, so the card is made wide enough for its longest line, and the
// text smaller when even the widest card would not hold it. Widths are in % of the frame width; Lilita One averages
// about 0.6 em a character. One unit of size is about 0.375% of a 9:16 frame's width (0.211% of a 16:9 one).
// Where a card goes. With the person found in the footage (fractions of the frame), cards sit beside them when a side
// is free, above the head when there is headroom, otherwise in the lower third; never on the face.
function place(preset,shape,layout){
 const def=POS[shape]?.[preset]||[50,50];if(!layout?.person||['e-arrow','e-circle','e-three','e-check'].includes(preset))return{x:def[0],y:def[1]};
 const p=layout.person,f=layout.face||{x:p.x+p.w*.3,y:p.y,w:p.w*.4,h:p.h*.25},left=p.x,right=1-(p.x+p.w),side=Math.max(left,right);
 if(side>=.24)return{x:round((right>=left?(p.x+p.w+1)/2:p.x/2)*100),y:round(clamp((f.y+f.h/2)*100+8,30,62)),maxW:Math.floor(side*100-5)};
 if(f.y>=.3)return{x:50,y:round(clamp(f.y*50+2,12,f.y*100-12))};
 return{x:50,y:round(Math.max(def[1],Math.min(80,(f.y+f.h)*100+22)))};
}
function fitCard(e,shape,cap){
 const per=shape==='9:16'?.375:.211,maxW=Math.min(shape==='9:16'?88:64,cap>0?cap:99),ems=s=>[...String(s||'')].reduce((n,c)=>n+(c===' '?.28:/[%₹$×WM]/.test(c)?.85:/[0-9.,]/.test(c)?.56:.62),0);
 const lines=String(e.text||'').split('\n'),widest=Math.max(0,...lines.map(ems));if(!widest)return;
 let need=widest*e.size*per+10;if(need>maxW){e.size=Math.max(cap>0?16:24,Math.floor(e.size*(maxW-10)/(need-10)));need=widest*e.size*per+10;}
 // beside the person there is room: let short text grow to fill it (up to 1.6 times)
 else if(cap>0&&need<maxW-2){e.size=Math.floor(Math.min(e.size*1.6,e.size*(maxW-10)/(need-10)));need=widest*e.size*per+10;}
 e.width=Math.round(clamp(Math.max(e.width||0,need),20,maxW));
}
const PUSH={to:1.12,secs:1.2,cap:1.24},PULL={secs:.8},HEAD_Y=.22;
function build(state,frames,opt={}){
 let papers=0;
 const notes=[],added=[],sounds=[],sp=Number(state.speed)>0?Number(state.speed):1,fps=+opt.fps>0?+opt.fps:30;
 const clips=state.clips||[],units=clips.reduce((n,c)=>n+(c.end-c.start),0),total=units/sp;
 const [rw,rh]=String(state.ratio||'16/9').split('/').map(Number),shape=rw<rh?'9:16':'16:9';
 if(Array.isArray(frames?.frames))frames=frames.frames;
 state.elements=state.elements||[];
 for(const f of frames||[]){
  const t=clamp(+f.t||0,0,total),end=clamp(+f.end||t+2,0,total);
  if(f.card&&end-t>=.1){
   if(state.elements.length>=500){notes.push('Stopped at 500 titles.');break;}
   // beside the person a bare headline is too small to read: there it becomes a paper card (mint, then cream)
   const at0=f.card.cover?{}:place(f.card.preset,shape,opt.layout),paper=at0.maxW>0&&['e-subtitle','e-name'].includes(f.card.preset);
   const e=T.create(paper?'e-number':f.card.preset,t*sp,end*sp,state.ratio||'16/9');if(!e){notes.push('Frame '+f.id+': unknown preset '+f.card.preset+'.');continue;}
   if(paper){e.background=f.card.preset==='e-name'?'#F5EBD6':(papers++%2?'#F5EBD6':'#51B8A6');e.size=Math.round(e.size*.75);}
   // the preset's sample words never reach the video
   e.text=String(f.card.text??'');e.subtitle=String(f.card.subtitle??'');e.kicker=String(f.card.kicker??'');
   for(const k of ['icon','trend','image'])if(typeof f.card[k]==='string'&&f.card[k])e[k]=f.card[k];
   if(Array.isArray(f.card.icons))e.icons=f.card.icons.slice(0,3);if(Array.isArray(f.card.ticks))e.ticks=f.card.ticks.slice(0,5);if(+f.card.iconCount>0)e.iconCount=+f.card.iconCount;
   if(f.card.colour)e.background=String(f.card.colour);
   const at=place(f.card.preset,shape,opt.layout);e.x=at.x;e.y=at.y;
   if(+f.card.scale>0)e.size=Math.round(e.size*clamp(+f.card.scale,.5,2));
   if(f.card.preset==='e-phone'){e.width=Math.round(Math.min(at.maxW>0?at.maxW:99,shape==='9:16'?30:14));if(+f.card.scale>0)e.width=Math.round(clamp(e.width*f.card.scale,12,60));}
   else if(!f.card.cover)fitCard(e,shape,at.maxW);
   if(f.card.preset==='e-chart')e.width=Math.max(e.width,Math.min(at.maxW>0?at.maxW:99,shape==='9:16'?48:26));
   if(Number.isFinite(+f.card.x)&&f.card.x!==null&&!f.card.cover)e.x=clamp(+f.card.x,4,96);if(Number.isFinite(+f.card.y)&&f.card.y!==null&&!f.card.cover)e.y=clamp(+f.card.y,4,96);
   if(f.card.cover){e.cover=true;e.x=50;e.y=50;e.width=Math.max(e.width,shape==='9:16'?84:60);if(f.cut!=null||!['e-three','e-check'].includes(f.card.preset))e.animation='cover-wipe';if(f.cut!=null&&f.cut-t<(T.COVER.wipe+1)/fps)e.wipeIn=false;}
   e.poseFps=fps;e.styleSource='podcast';if(f.id)e.frameId=String(f.id);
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
 const now=(K.valueAt(m.scale,src)??100)/100,target=kind==='punch'?(now>1.04?1:1.1):kind==='push-in'?Math.min(PUSH.cap,now*PUSH.to):1,secs=(kind==='punch'?.001:kind==='push-in'?PUSH.secs:PULL.secs)*sp,stop=Math.min(c.end,src+secs);
 if(Math.abs(target-now)<1e-3)return;
 const near=kind==='punch'?1e-4:1/60,keyAt=(list,tt,v,ease)=>{const i=list.findIndex(k=>Math.abs(k.t-tt)<near);const k={t:+tt.toFixed(4),v:+v.toFixed(3),ease};if(i>=0)list[i]=k;else list.push(k);list.sort((a,b)=>a.t-b.t);};
 // the head stays where it is: scale about the centre, moved down by the head's distance from the centre
 const yFor=s=>(.5-HEAD_Y)*(s-1)*100;
 const ez=kind==='punch'?'linear':'smooth';for(const [tt,s,ease] of [[src,now,ez],[stop,target,ez]]){keyAt(m.scale,tt,s*100,ease);keyAt(m.y,tt,yFor(s),ease);}
 c.motion=m;
}

const api={PRESETS,RULES,CAMERAS,SOUNDS,ICON_WORDS,iconIn,retakes:words=>retakes(wordsFrom({words})),place,storyboard,prompt,check,build,parseLessons,findNumbers:(words,lang='en')=>findNumbers(wordsFrom({words}),lang),key};
if(node)module.exports=api;else root.podcastStyleV17=api;
})(globalThis);
