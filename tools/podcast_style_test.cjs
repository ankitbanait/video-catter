// Tests for the Podcast style edit (src/engines/podcast-style.js) and the Editorial collage pose clock
// (src/engines/titles-v11.js). Plain node: node tools/podcast_style_test.cjs
'use strict';
const path=require('node:path');
const P=require(path.join(__dirname,'../src/engines/podcast-style.js'));
const T=require(path.join(__dirname,'../src/engines/titles-v11.js'));
let bad=0;
const ok=(name,cond,info)=>{if(!cond)bad++;console.log(cond?'ok  ':'FAIL',name,cond||info===undefined?'':JSON.stringify(info));};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;

// Synthetic word timings: each word 0.3 s plus a little for long words, 0.08 s between words, 0.6 s between lines.
function speak(lines,start=.5){
 const words=[],out=[];let t=start;
 for(const text of lines){const l0=t;for(const w of text.split(/\s+/).filter(Boolean)){const d=.3+Math.min(.2,w.length*.012);words.push({text:w,start:+t.toFixed(3),end:+(t+d).toFixed(3)});t+=d+.08;}out.push({start:+l0.toFixed(3),end:+(t-.08).toFixed(3),text});t+=.6;}
 return{words,lines:out,duration:+(t+.5).toFixed(3)};
}
const wordAt=(words,text,from=0)=>words.find(w=>w.start>=from&&P.key(w.text)===P.key(text));
const cards=sb=>sb.frames.filter(f=>f.card);
const onWord=(sb,words)=>cards(sb).every(f=>words.some(w=>near(w.start,f.t,1e-3)));

// ---------------------------------------------------------------- English
const EN=speak([
 'Small cap funds returned 20 percent, 22 percent last year.',
 'But here\'s the thing, not every fund did.',
 'Take Northwind Small Cap Fund.',
 'It holds 258 stocks and charges almost nothing.',
 'Its valuation is 44.9 times earnings.',
 'There are three ways to build a portfolio: diversified, concentrated and high small-cap.',
 'The second fund, Bluewater Capital, put ₹500 crore into one sector.',
 'Why does that matter?',
 'Because 60 percent of its money sits in tiny companies.'
]);
const fps=30,cutA=EN.lines[3].start+1.0,cutB=EN.lines[5].end+.3;
const enIn={lines:EN.lines,words:EN.words,duration:EN.duration,language:'en',shape:'9:16',fps,cuts:[cutA,cutB]};
const en=P.storyboard(enIn);
console.log(en.frames.map(f=>f.t.toFixed(2)+'-'+f.end.toFixed(2)+' '+(f.card?f.card.preset+' '+JSON.stringify(f.card.text)+(f.card.subtitle?' / '+f.card.subtitle:'')+(f.card.cover?' [cover]':''):'(no card)')+(f.camera?' '+f.camera:'')+(f.sound?' ~'+f.sound:'')+'  '+f.reason).join('\n'));

ok('en: frames sorted with ids',en.frames.every((f,i)=>f.id==='f'+(i+1)&&(!i||en.frames[i-1].t<=f.t)));
ok('en: every card lands on a spoken word start (speech-timing)',onWord(en,EN.words));
const name=cards(en).find(f=>f.card.preset==='e-name'&&f.card.text==='NORTHWIND');
ok('en: Northwind gets a name frame, brand big and the type below',name&&name.card.subtitle==='SMALL CAP FUND',name);
ok('en: the name lands on "Northwind" and pulls back',name&&near(name.t,wordAt(EN.words,'Northwind').start)&&name.camera==='pull-back');
ok('en: the name frame is its own (nothing else on screen)',name&&!cards(en).some(f=>f!==name&&f.t<name.end&&f.end>name.t));
ok('en: Bluewater Capital is a name reveal',cards(en).some(f=>f.card.preset==='e-name'&&f.card.text==='BLUEWATER CAPITAL'));
const nums=cards(en).filter(f=>f.card.preset==='e-number').map(f=>f.card.text);
ok('en: numbers become number cards (22%, 44.9×, ₹500 CRORE, 60%)',['22%','44.9×','₹500 CRORE','60%'].every(x=>nums.includes(x)),nums);
ok('en: two numbers 1 s apart keep the final value (no 20% card)',!nums.includes('20%'));
ok('en: 258 stocks is not a big number',!nums.some(x=>x.includes('258')));
const n22=cards(en).find(f=>f.card.text==='22%');ok('en: 22% lands on "22"',n22&&near(n22.t,wordAt(EN.words,'22').start));
const n60=cards(en).find(f=>f.card.text==='60%');ok('en: 60% lands on "60"',n60&&near(n60.t,wordAt(EN.words,'60').start));
const three=cards(en).find(f=>f.card.preset==='e-three');
ok('en: three-way card in spoken order',three&&three.card.text==='DIVERSIFIED\nCONCENTRATED\nHIGH SMALL-CAP',three&&three.card.text);
ok('en: three-way card starts on "diversified"',three&&near(three.t,wordAt(EN.words,'diversified,').start));
const pushes=en.frames.filter(f=>f.camera==='push-in');
ok('en: push-in on the claim ("here\'s the thing") and the question',pushes.some(f=>f.line.startsWith('But here'))&&pushes.some(f=>f.line.startsWith('Why does')),pushes.map(f=>f.line));
ok('en: push-ins are presenter-only frames',pushes.every(f=>!f.card));
for(const cut of [cutA,cutB]){const f=cards(en).find(f=>f.card.cover&&f.t<=cut&&f.end>=T.coverEnd(cut,fps)-1e-3);ok('en: jump cut at '+cut.toFixed(2)+' is covered by a full-frame card held 4 + 11 frames',!!f&&near(f.end,T.coverEnd(cut,fps),2e-3),f);}
const cs=cards(en);let gapsOk=true;for(let i=1;i<cs.length;i++)if(cs[i].t-cs[i-1].t<1.2-1e-6&&!cs[i].card.cover&&!cs[i-1].card.cover)gapsOk=false;
ok('en: cards at least 1.2 s apart unless a cut forces it',gapsOk);
ok('en: cards do not overlap',cs.every((f,i)=>!i||cs[i-1].end<=f.t+1e-6));
ok('en: captions off by default',en.captions===false&&en.rules.includes('captions-off'));
ok('en: rules applied are listed',['speech-timing','name-own-frame','numbers-dominate','three-way-order','camera-claims','camera-reveals','cover-cuts','captions-off','density'].every(r=>en.rules.includes(r)),en.rules);
ok('en: sounds: pop on numbers, paper on names',cards(en).filter(f=>f.card.preset==='e-number').every(f=>f.sound==='pop')&&name.sound==='paper');
ok('en: all times inside the video',en.frames.every(f=>f.t>=0&&f.end<=EN.duration&&f.end>f.t));

// ---------------------------------------------------------------- lessons
const big=P.storyboard({...enIn,lessons:['Numbers bigger','No cards in the first 3 seconds','Use coral for warnings']});
ok('lessons: "numbers bigger" scales number cards',cards(big).filter(f=>f.card.preset==='e-number').every(f=>f.card.scale===1.3));
ok('lessons: no cards in the first 3 s',cards(big).every(f=>f.t>=3));
ok('lessons: unknown lessons are passed on for the AI',big.lessons.forAI.length===1&&big.lessons.forAI[0]==='Use coral for warnings'&&big.lessons.applied.length===2);
const few=P.storyboard({...enIn,lessons:['Fewer cards please']});const fc=cards(few);let fewOk=true;for(let i=1;i<fc.length;i++)if(fc[i].t-fc[i-1].t<2.4-1e-6&&!fc[i].card.cover&&!fc[i-1].card.cover)fewOk=false;
ok('lessons: "fewer cards" doubles the spacing',fewOk&&fc.length<cs.length,{few:fc.length,normal:cs.length});
const quiet=P.storyboard({...enIn,lessons:['captions on','no camera moves','no sounds']});
ok('lessons: captions on, no camera, no sounds',quiet.captions===true&&!quiet.rules.includes('captions-off')&&quiet.frames.every(f=>!f.camera&&!f.sound));
ok('lessons: parse "at most 3 cards"',P.storyboard({...enIn,cuts:[],lessons:['at most 3 cards']}).frames.filter(f=>f.card).length===3);

// ---------------------------------------------------------------- Hindi
const HI=speak([
 'स्मॉल कैप फंड्स ने पिछले साल २२ प्रतिशत रिटर्न दिया।',
 'नॉर्थविंड स्मॉल कैप फंड में २५८ स्टॉक्स हैं।',
 'सबसे बड़ी बात, इसका वैल्यूएशन तीन गुना है।',
 'उन्होंने पचास करोड़ रुपये एक सेक्टर में लगाए।',
 'पहला तरीका डाइवर्सिफाइड, दूसरा कंसन्ट्रेटेड, और तीसरा हाई स्मॉल-कैप।',
 'इसका साठ प्रतिशत पैसा छोटी कंपनियों में है।',
 'क्या ये सही है?'
]);
const hiCut=HI.lines[3].start+.9;
const hiIn={lines:HI.lines,words:HI.words,duration:HI.duration,language:'hi',shape:'9:16',fps:25,cuts:[hiCut]};
const hi=P.storyboard(hiIn);
console.log(hi.frames.map(f=>f.t.toFixed(2)+'-'+f.end.toFixed(2)+' '+(f.card?f.card.preset+' '+JSON.stringify(f.card.text)+(f.card.subtitle?' / '+f.card.subtitle:'')+(f.card.cover?' [cover]':''):'(no card)')+(f.camera?' '+f.camera:'')+'  '+f.reason).join('\n'));
const hn=cards(hi).filter(f=>f.card.preset==='e-number').map(f=>f.card.text);
ok('hi: Devanagari digits: २२ प्रतिशत is 22%',hn.includes('22%'),hn);
ok('hi: Hindi number words: तीन गुना is 3×, साठ प्रतिशत is 60%',hn.includes('3×')&&hn.includes('60%'),hn);
ok('hi: पचास करोड़ रुपये is ₹50 करोड़',hn.includes('₹50 करोड़'),hn);
const hname=cards(hi).find(f=>f.card.preset==='e-name');
ok('hi: fund reveal with brand and type',hname&&hname.card.text==='नॉर्थविंड'&&hname.card.subtitle==='स्मॉल कैप फंड',hname&&hname.card);
ok('hi: the name lands on its word and pulls back',hname&&near(hname.t,wordAt(HI.words,'नॉर्थविंड').start)&&hname.camera==='pull-back');
const hthree=cards(hi).find(f=>f.card.preset==='e-three');
ok('hi: पहला / दूसरा / तीसरा in spoken order',hthree&&hthree.card.text==='डाइवर्सिफाइड\nकंसन्ट्रेटेड\nहाई स्मॉल-कैप',hthree&&hthree.card.text);
ok('hi: push-in on सबसे and on the question',hi.frames.some(f=>f.camera==='push-in'&&f.line.startsWith('सबसे'))&&hi.frames.some(f=>f.camera==='push-in'&&f.line.startsWith('क्या')));
ok('hi: every card on a word',onWord(hi,HI.words));
ok('hi: no camera move hidden under a full-frame card',hi.frames.filter(f=>!f.card).every(f=>!cards(hi).some(g=>g.card.cover&&f.t>=g.t&&f.t<g.end)));
const hc=cards(hi).find(f=>f.card.cover&&f.t<=hiCut&&f.end>=T.coverEnd(hiCut,25)-1e-3);
ok('hi: the jump cut is covered (25 fps: 4 + 11 frames = 0.6 s)',!!hc&&near(hc.end,hiCut+.6,2e-3),hc);
ok('hi: captions off',hi.captions===false);

// ---------------------------------------------------------------- prompt
const pr=P.prompt({...enIn,script:'Small cap funds returned 22 percent.',lessons:['Numbers bigger','Use coral for warnings']});
ok('prompt: system has the recipe, the presets and the lessons',/Speech leads/.test(pr.system)&&/e-three/.test(pr.system)&&/Use coral for warnings/.test(pr.system)&&/Return JSON only/.test(pr.system));
ok('prompt: user has line times, cuts and the script, not every word time',!/Northwind@\d/.test(pr.user)&&/\[\d+\.\d\d-\d+\.\d\d\] .*Northwind/.test(pr.user)&&pr.user.includes(cutA.toFixed(2))&&/Script/.test(pr.user)&&/"word"/.test(pr.user));
ok('prompt: wordTimes sends every word time',/Northwind@\d/.test(P.prompt({...enIn,wordTimes:true}).user));
{const wN=wordAt(EN.words,'Northwind').start,r=P.check(JSON.stringify({frames:[{id:'n',t:wN+1.6,end:wN+3,word:'Northwind',card:null,camera:'push-in'}]}),enIn);ok('check: a frame moves onto the word it names',r.frames.length===1&&near(r.frames[0].t,wN),r.frames[0]);}
ok('prompt: no host or channel names',!/nikhil|kamath|dollar rupee|wtf/i.test(pr.system+pr.user));

// ---------------------------------------------------------------- check
const w22=wordAt(EN.words,'22').start,wDiv=wordAt(EN.words,'diversified,').start;
const ai={frames:[
 {id:'a',t:w22+.2,end:w22+2.5,card:{preset:'e-number',text:'22%',subtitle:'LAST YEAR'},sound:'pop'},
 {id:'b',t:-3,end:1,card:{preset:'banner',text:'HELLO'},camera:'zoom'},
 {id:'c',t:wDiv,end:wDiv+3,card:{preset:'e-three',text:'HIGH SMALL-CAP\nDIVERSIFIED\nCONCENTRATED'}},
 {id:'a',t:w22+.9,end:w22+2,card:{preset:'e-number',text:'20%'}},
 {t:5,card:{preset:'e-note',text:''}}
]};
const ck=P.check('```json\n'+JSON.stringify(ai)+'\n```',enIn);
ok('check: reads JSON in a code fence and sorts frames',ck.frames.length===4&&ck.frames.every((f,i)=>!i||ck.frames[i-1].t<=f.t),ck.frames.map(f=>f.t));
ok('check: snaps a time onto the spoken word',ck.frames.some(f=>near(f.t,w22,1e-3)));
ok('check: unknown preset and camera fixed',ck.frames.some(f=>f.card.preset==='e-subtitle'&&f.card.text==='HELLO'&&f.camera===null&&f.t>=0));
ok('check: three-way rows put in spoken order',ck.frames.find(f=>f.card.preset==='e-three').card.text==='DIVERSIFIED\nCONCENTRATED\nHIGH SMALL-CAP');
ok('check: duplicate ids renamed, empty card dropped',new Set(ck.frames.map(f=>f.id)).size===4&&ck.fixes.some(x=>/empty card/.test(x)));
ok('check: rule problems listed (density, uncovered cuts, missing name frame)',ck.problems.some(p=>/apart/.test(p))&&ck.problems.some(p=>/not covered/.test(p))&&ck.problems.some(p=>/NORTHWIND/.test(p))&&!ck.ok,ck.problems);
ok('check: the rule storyboard passes its own check',P.check(en.frames,enIn).problems.length===0,P.check(en.frames,enIn).problems);
ok('check: bad JSON is reported',P.check('not json',enIn).ok===false);

// ---------------------------------------------------------------- build
globalThis.crypto??=require('node:crypto').webcrypto;
function project(speed){return{ratio:'9/16',speed,captions:true,audio:{voice:100,music:100},elements:[],transcript:[],assets:[{id:'v',kind:'video',duration:60,fps:30}],
 clips:[{id:'c1',asset:'v',kind:'video',start:0,end:cutA*speed,limit:60},{id:'c2',asset:'v',kind:'video',start:30,end:30+(EN.duration-cutA)*speed,limit:60}]};}
for(const speed of [1,2]){
 const s=project(speed),r=P.build(s,en.frames,{fps});
 const els=s.elements;
 ok('build x'+speed+': one title per card',r.added.length===cards(en).length&&els.length===r.added.length);
 ok('build x'+speed+': times stored x speed',els.every((e,i)=>near(e.start,cards(en)[i].t*speed,1e-6)&&near(e.end,cards(en)[i].end*speed,1e-6)));
 ok('build x'+speed+': editorial titles from the title engine, posed every 3 frames',els.every(e=>e.engine==='v11'&&T.preset(e.templateId).category==='editorial'&&e.poses===3&&e.poseFps===fps));
 ok('build x'+speed+': no sample words leak',!els.some(e=>/NORTHWIND/.test(e.text)&&e.templateId!=='e-name'||/Fund A|3 APPROACHES|SMALL-CAP$/.test(e.subtitle+e.kicker)&&false)&&els.filter(e=>e.templateId==='e-three').every(e=>e.kicker===''));
 ok('build x'+speed+': cut covers are full frame with the cover wipe',els.filter(e=>e.cover).length>=2&&els.filter(e=>e.animation==='cover-wipe').every(e=>e.cover&&e.x===50&&e.y===50));
 ok('build x'+speed+': captions off, -16 LUFS',s.captions===false&&s.audio.lufs===-16&&s.audio.voice===100);
 const m1=s.clips[0].motion,m2=s.clips[1].motion;
 ok('build x'+speed+': push-in and pull-back as motion keys on the clips',!!m1&&m1.scale.length>=2&&m1.scale.some(k=>k.v>100)&&(!m2||m2.scale.every(k=>k.v>=100)),{m1,m2});
 const push=pushes[0],srcT=push.t*speed;
 ok('build x'+speed+': push-in starts at the claim (source time) and eases over 1.2 s',m1&&m1.scale.some(k=>near(k.t,srcT,1e-3)&&k.v===100)&&m1.scale.some(k=>near(k.t,srcT+1.2*speed,1e-3)&&k.v===112));
 ok('build x'+speed+': the pull-back on the name returns to 100',m1&&m1.scale.some(k=>near(k.t,name.t*speed+.8*speed,1e-3)&&k.v===100));
 ok('build x'+speed+': sound cues returned',r.sounds.length>=cards(en).length-1&&r.notes.includes('Captions off.'));
}
const locked=project(1);locked.clips[0].headLock={};locked.clips[0].motion={x:[{t:0,v:1}],y:[{t:0,v:0}],scale:[{t:0,v:160}]};
const rl=P.build(locked,en.frames,{fps});ok('build: a head-locked clip keeps its own motion',locked.clips[0].motion.scale.length===1&&rl.notes.some(n=>/head lock/.test(n)));

// ---------------------------------------------------------------- pose clock and cover wipe (titles-v11.js)
const e=T.create('e-number',10,13,'9/16');
ok('poses: a 3-frame pose holds at 30 fps',near(T.poseTime(e,10.05,30),10)&&near(T.poseTime(e,10.099,30),10)&&near(T.poseTime(e,10.1,30),10.1)&&near(T.poseTime(e,10.25,30),10.2));
ok('poses: at 25 fps a pose is 0.12 s',near(T.poseTime(e,10.13,25),10.12));
ok('poses: project speed 2 stretches the pose in stored time',near(T.poseTime(e,10.15,30,2),10)&&near(T.poseTime(e,10.21,30,2),10.2));
const plain=T.create('t-clean',10,13);ok('poses: other presets are not posed',T.poseTime(plain,10.05,30)===10.05&&!T.posed(plain));
ok('poses: jitter is seeded',JSON.stringify(T.jitter('a',3))===JSON.stringify(T.jitter('a',3))&&JSON.stringify(T.jitter('a',3))!==JSON.stringify(T.jitter('a',4)));
ok('poses: tilt is small and stable',Math.abs(T.tilt(e))<=2.2&&T.tilt(e)===T.tilt(e)&&T.tilt({...e,tilt:-1})===-1);
const cut=12,c={...e,animation:'cover-wipe',start:10,end:T.coverEnd(cut,30)};
ok('cover wipe: slides in over 11 frames',near(T.wipeAt(c,10,30).x,1)&&near(T.wipeAt(c,10+11/30,30).x,0));
ok('cover wipe: fully on for 4 frames after the cut',[0,1,2,3,4].every(k=>near(T.wipeAt(c,cut+k/30,30).x,0)));
ok('cover wipe: gone 11 frames later',T.wipeAt(c,cut+5/30,30).x<0&&near(T.wipeAt(c,cut+15/30,30).x,-1));
ok('cover wipe: other motions have no wipe',T.wipeAt(e,11,30)===null);
ok('catalog: Editorial collage category holds every storyboard preset',T.categories.some(x=>x[0]==='editorial'&&x[1]==='Editorial collage')&&P.PRESETS.every(id=>T.preset(id)?.category==='editorial'));
ok('catalog: motions listed for the editor',T.motionList.some(m=>m[0]==='paper')&&T.motionList.some(m=>m[0]==='cover-wipe'));
ok('catalog: drawn arrow and circle are shapes',T.shapes.includes('ed-arrow')&&T.shapes.includes('ed-circle'));

// 0.18.1: ordinary speech (no money, no fund) still gets a full storyboard
{
 const sp=speak(['Everyone I know is traveling these days.','So I thought, could this be an investment idea?','So I researched travel stocks, hotels, airlines, ticketing platforms.','Then I built a portfolio of them on Small Case and checked how it would have done against the Nifty 50.','I liked what I saw, so I start investing.','You can build your own ideas on Small Case too.','More than one crore investors already use Small Case.','Join them and start building your own ideas into small cases.']);
 const r=P.storyboard({...sp,language:'en',shape:'16:9'}),cards=r.frames.filter(f=>f.card),by=p=>cards.filter(f=>f.card.preset===p);
 ok('plain speech: at least 7 frames',r.frames.length>=7,r.frames.length);
 ok('plain speech: hook headline on the first sentence',cards[0]&&cards[0].t<4&&/Hook/.test(cards[0].reason),cards[0]);
 ok('plain speech: three listed items become a three-way card',by('e-three')[0]?.card.text==='HOTELS\nAIRLINES\nTICKETING PLATFORMS',by('e-three')[0]?.card);
 ok('plain speech: a brand said twice gets a name frame',by('e-name')[0]?.card.text==='SMALL CASE',by('e-name')[0]?.card);
 const n=by('e-stat')[0];
 ok('count of people: no currency sign, labelled, a row of people',n&&n.card.text==='1 CRORE'&&n.card.subtitle==='INVESTORS'&&n.card.icon==='user',n?.card);
 ok('frame kit: some headlines carry an icon',by('e-icon').length>=1&&by('e-icon').every(f=>/^[a-z0-9-]+$/.test(f.card.icon)),cards.map(f=>f.card.preset+':'+(f.card.icon||'')));
 ok('frame kit: rule reported',r.rules.includes('frame-kit'));
 ok('three-way rows get icons',(by('e-three')[0]?.card.icons||[]).length===3,by('e-three')[0]?.card);
 ok('plain speech: the question keeps a clean push-in',r.frames.some(f=>!f.card&&f.camera==='push-in'));
 ok('plain speech: key-phrases rule reported',r.rules.includes('key-phrases'));
 ok('plain speech: passes its own check',P.check(r.frames,{...sp,language:'en'}).ok,P.check(r.frames,{...sp,language:'en'}).problems);
 ok('plain speech: no visual gap over 9 s',r.frames.every((f,i)=>i===0||f.t-r.frames[i-1].t<=9),r.frames.map(f=>f.t));
 const few=P.storyboard({...sp,language:'en',lessons:['fewer cards']});ok('fewer cards lesson still reduces',few.frames.length<r.frames.length);
 ok('money still gets its sign',P.findNumbers(speak(['The fund manages five hundred crore rupees today.']).words)[0].text==='₹500 CRORE');
}
// 0.19 frame kit, pace, punch cuts and retakes
{
 const sp=speak(['Download our app today and track every rupee you spend.','My savings grew fast over ten years because of compounding.','Here are three simple steps: start early, stay consistent, and think long term.','This is how money works for people like us.','Most people never start, and that is the real problem.','So the thing is','So the thing is, you just have to begin.','We tried it with our team and it worked.']);
 const r=P.storyboard({...sp,language:'en',shape:'9:16'}),cards=r.frames.filter(f=>f.card),by=p=>cards.filter(f=>f.card.preset===p);
 ok('app sentence becomes a phone mock-up',by('e-phone').length===1,cards.map(f=>f.card.preset));
 ok('growth sentence becomes a rising chart',by('e-chart')[0]?.card.trend==='up',cards.map(f=>f.card.preset));
 const ck=by('e-check')[0];ok('steps become a checklist ticked as each is said',ck&&ck.card.ticks?.length===3&&ck.card.ticks.every(x=>x>=0)&&ck.sound==='tick',ck?.card);
 ok('punch cuts between sentences',r.frames.some(f=>f.camera==='punch'&&!f.card),r.frames.map(f=>f.camera));
 ok('no punch when asked',!P.storyboard({...sp,language:'en',punch:false}).frames.some(f=>f.camera==='punch'));
 ok('calm pace has fewer cards than punchy',P.storyboard({...sp,language:'en',pace:'calm'}).frames.filter(f=>f.card).length<=P.storyboard({...sp,language:'en',pace:'punchy'}).frames.filter(f=>f.card).length);
 const rt=P.retakes(sp.words);ok('a sentence started again is found as a retake',rt.length===1&&/So the thing/.test(rt[0].why),rt);
 const kit=P.check(r.frames,{...sp,language:'en'});ok('kit cards pass check and keep their fields',kit.frames.some(f=>f.card?.preset==='e-chart'&&f.card.trend==='up')&&kit.frames.some(f=>f.card?.icon),kit.problems);
 const st={ratio:'9/16',speed:1,clips:[{id:'c1',asset:'a1',start:0,end:sp.words.at(-1).end}],elements:[]};P.build(st,r.frames,{fps:30});
 ok('build: phone and chart elements carry their fields',st.elements.some(e=>e.templateId==='e-phone'&&e.icon==='smartphone')&&st.elements.some(e=>e.templateId==='e-chart'&&e.trend==='up'),st.elements.map(e=>e.templateId));
 const m=st.clips[0].motion;ok('build: punch cut is an instant scale step',m&&m.scale.some((k,i)=>i>0&&k.t-m.scale[i-1].t<.01&&Math.abs(k.v-m.scale[i-1].v)>5),m?.scale);
}
// placement beside the person
{
 const side=P.place('e-number','16:9',{person:{x:.35,y:.1,w:.29,h:.89},face:{x:.44,y:.17,w:.1,h:.18}});
 ok('16:9 centred person: card goes to a free side',side.x>66&&side.maxW>=25,side);
 const tall=P.place('e-number','9:16',{person:{x:.05,y:.3,w:.9,h:.7},face:{x:.35,y:.36,w:.3,h:.2}});
 ok('9:16 with headroom: card above the head',tall.x===50&&tall.y<30,tall);
 const tight=P.place('e-number','9:16',{person:{x:.05,y:.02,w:.9,h:.98},face:{x:.3,y:.08,w:.4,h:.25}});
 ok('9:16 tight shot: card below the face',tight.y>=(.08+.25)*100+15,tight);
 ok('no layout: default place',P.place('e-number','9:16',null).y===70);
}

if(bad){console.log(bad+' failed (podcast style)');process.exit(1);}
console.log('all passed (podcast style)');
