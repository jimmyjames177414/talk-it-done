/* A button to hold and speak to, below the page of the Show in a browser and never on a Show itself. browser.html and scripts/demo put it in.
   The microphone is open only while it is held. The sound goes to the PC in one piece, its words come back, and from there on they go the way of words that are typed.
   o.typing is the field (typing.js), o.mic() opens the microphone, o.hear(sound) gives { text } or { no }, o.voice(words, signal) gives { sound } or { no }, o.ready() what the PC has of the
   two programs, o.say(request) as for the field. All that comes from the PC is put in as text only */
function talkPanel(box,o){
const HIGH=96,MOST=60000,SHORT=450,HOLD='Hold the button, or the space bar, while you speak.',FIRST='talk-it-done-read-first',ALOUD='talk-it-done-read-aloud',NONE='No program for that is on this PC yet. In a terminal: scripts/speech',STOPS=' Escape or a click stops it.';
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
const hold=make('button','hold'),word=make('span','',''),level=make('i'),st=make('div','st'),row=make('div','row'),words=make('input'),go=make('button','go','Send'),away=make('button','','Throw away'),opts=make('div','opts');
const box2=(text,key,on)=>{const l=make('label'),c=make('input');c.type='checkbox';c.checked=on;try{const v=localStorage.getItem(key);if(v)c.checked=v==='yes'}catch{}c.addEventListener('click',e=>{if(e.detail)c.blur()});c.addEventListener('change',()=>{try{localStorage.setItem(key,c.checked?'yes':'no')}catch{}});l.append(c,text);opts.append(l);return c};
const first=box2('Let me read it first',FIRST,false),aloud=box2('Read answers aloud',ALOUD,true);
hold.append(level,word);st.setAttribute('role','status');for(const b of [hold,go,away])b.type='button';words.type='text';words.maxLength=1000;words.setAttribute('aria-label','What you said');words.autocomplete='off';row.append(words,go,away);row.hidden=true;box.append(hold,st,row,opts);
// state: '', opens, listens, writes. turn: goes up when what is on its way is not wanted any more. to: the session that was open when the button went down
let state='',turn=0,held=false,by='',to='',mic=null,from=0,timer=0,board=null,last='',able={hears:false,speaks:false};
// mine: the requests of this page, by their number: what was read out of each. Of nobody else's anything is read
const mine=new Map();
const tell=(t,bad)=>{last=t;st.className='st'+(bad?' bad':'');put(st,t)};
const closed=()=>{const y=board&&board.typing;return !y?'The page is just coming. A moment.':y.on?'':y.own?'Typing is switched off, and talking with it. In a terminal: scripts/screen --typing on':'Voice is off in Home Assistant, so nothing can be sent.'};
function draw(){put(word,{opens:'One moment',listens:'I listen',writes:'Writing...'}[state]||'Hold to talk');hold.className='hold '+state;hold.setAttribute('aria-pressed',String(state==='listens'));if(state!=='listens')level.style.transform='scaleX(0)'}
function meter(){if(state!=='listens')return;level.style.transform='scaleX('+Math.min(1,mic.level()*4).toFixed(3)+')';requestAnimationFrame(meter)}
const shut=()=>{clearTimeout(timer);if(mic){mic.close();mic=null}};

// ---- The button ----
async function press(how){
 if(held||state)return;held=true;by=how;hush();const no=closed();if(no){held=false;return tell(no,true)}
 wake();const me=++turn;to=o.typing.who();state='opens';draw();tell('One moment, the microphone opens.');
 try{if(!able.hears)able=await o.ready()}catch{}
 if(me!==turn)return;if(!able.hears){held=false;state='';draw();return tell(NONE,true)}
 let m;try{m=held&&await o.mic()}catch(e){if(me!==turn)return;held=false;state='';draw();return tell({NotAllowedError:'This browser may not use the microphone. Allow it beside the address of this page, and try again.',NotFoundError:'The browser finds no microphone on this PC.',NotReadableError:'The microphone does not open. Another program may have it.'}[e&&e.name]||'The microphone does not open.',true)}
 // Let go meanwhile, as when the browser asked for leave: it goes out again at once
 if(me!==turn||!held){if(m)m.close();if(me===turn){state='';draw();tell('The microphone is ready. '+HOLD)}return}
 mic=m;from=now();state='listens';draw();tell('I listen. Let go when you are done. Escape throws it away.');timer=setTimeout(()=>letGo('',true),MOST);meter()}
async function letGo(drop,full){
 if(!held)return;held=false;if(state!=='listens'){if(drop){turn++;state='';draw();tell(drop,true)}return}
 const me=turn,long=now()-from,m=mic;clearTimeout(timer);
 if(drop||long<SHORT){turn++;shut();state='';draw();return tell(drop||'That was very short. '+HOLD,!drop)}
 state='writes';draw();tell((full?'Sixty seconds are the most, so I stopped there. ':'')+'Writing it down...');
 let r;try{const sound=await m.stop();mic=null;r=me!==turn?{}:sound?await o.hear(sound):{no:'The microphone gave no sound. Is it switched off?'}}catch{mic=null;r={no:'The program on this PC does not answer, so nothing was sent.'}}
 if(me!==turn)return;state='';draw();
 if(r.gone){able.hears=false;return tell(NONE,true)}
 if(r.no)return tell(r.no,true);const text=String(r.text||'').trim();if(!text)return tell('I heard no words, so nothing was sent.',true);
 if(first.checked){if(to){o.typing.put(to,text);return tell('Read it in the field, and send it there.')}return edit(text)}
 send(text)}
// With no session open there is no field, so the words can be read and mended here. More of them come after the ones that stand there
function edit(text){words.value=(words.value+' '+text).trim();row.hidden=false;box.classList.add('edit');tell('Read it, and send it.');words.focus()}
const leave=()=>{row.hidden=true;box.classList.remove('edit');words.value=''};
function send(text){
 if(to){const no=o.typing.speak(to,text);return tell(no?no+' Nothing was sent. Your words stand in the field.':'You said: '+text,!!no)}
 const n=crypto.randomUUID(),p={n,talk:true,text,shown:'',read:0,at:now()};mine.set(n,p);tell('You said: '+text);
 o.say({do:'talk',n,text}).then(no=>{if(no){mine.delete(n);tell(no+' You said: '+text,true)}},()=>{mine.delete(n);tell('No word came back whether it was taken. Look at your sessions before you say it again.',true)})}
go.onclick=()=>{const t=words.value.trim();if(!t)return;leave();to='';send(t)};away.onclick=()=>{leave();tell('Thrown away. Nothing was sent.')};
words.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();go.onclick()}};

// ---- The answer, piece by piece ----
// line: what is still to be read, { t: a piece, all: the whole answer }
let ac=null,line=[],reads=null,blocked=false;
function wake(){if(o.silent)return;try{ac||=new AudioContext();if(ac.state!=='running')void ac.resume().catch(()=>{})}catch{}}
function hush(){line=[];if(!reads)return;const r=reads;reads=null;blocked=false;r.stop.abort();try{r.source&&r.source.stop()}catch{}tell(r.all||last)}
const fetchOne=(t,s)=>{const p=o.voice(t,s).then(async r=>r.sound?{sound:await ac.decodeAudioData(r.sound)}:r);p.catch(()=>{});return p};
async function read(){
 if(reads||!line.length)return;const me=reads={stop:new AbortController(),source:null,all:line[0].all},s=me.stop.signal;wake();let next=null;
 try{
  // A browser plays nothing before the first click on a page
  if(ac&&ac.state!=='running')await new Promise(r=>setTimeout(r,250));
  if(reads!==me)return;
  if(ac&&ac.state!=='running'){blocked=true;tell('The browser plays no sound before a click. Click here to hear the answer.');await new Promise(r=>{me.play=r;s.addEventListener('abort',r)});if(reads!==me)return;blocked=false}
  while(line.length){const l=line.shift(),t=l.t,sound=next&&next.l===l?next.p:fetchOne(t,s);me.all=l.all;next=line.length?{l:line[0],p:fetchOne(line[0].t,s)}:null;
   const r=await sound;if(reads!==me)return;tell(t+STOPS);
   if(r.no){line=[];reads=null;if(r.gone)able.speaks=false;return tell(r.no,true)}
   await(o.silent?new Promise(d=>setTimeout(d,900+t.length*45)):new Promise(d=>{const b=me.source=ac.createBufferSource();b.buffer=r.sound;b.connect(ac.destination);b.onended=d;b.start()}));if(reads!==me)return}
  if(reads===me){reads=null;tell(me.all)}
 }catch{if(reads===me){reads=null;line=[];tell('The answer could not be read out. It stands on the page.',true)}}}
// What became of the requests of this page. A piece is read once, and a new answer to the same request, as after a Yes, is a new one
function follow(){const list=board&&board.typing&&board.typing.turns;if(!list)return;
 for(const p of mine.values())if(p.talk&&!p.over&&!state&&!held&&now()-(p.seen||p.at)>20000&&!list.some(t=>t.n===p.n)){p.over=true;tell('What became of your request is not known. Look at your sessions before you say it again. You said: '+p.text,true)}
 for(const t of list){const p=mine.get(t.n);if(!p)continue;
  if(state||held)continue;
  p.seen=now();if(p.talk&&t.text&&t.text!==p.shown&&!reads){p.shown=t.text;tell(t.text+(t.state==='failed'?' You said: '+p.text:''),t.state==='failed')}
  p.over=!['heard','work','wait','ask'].includes(t.state);
  // Its question is answered with a click, below the page of that session
  if(p.talk&&t.state==='ask'&&t.session&&p.went!==t.said){p.went=t.said;try{if(!o.typing.who())o.frame().oneOpen(t.session)}catch{}}
  if(!(t.said>p.read)||!Array.isArray(t.say))continue;p.read=t.said;if(!t.say.length||!aloud.checked)continue;
  const all=t.say.join(' ');line.push(...t.say.map(x=>({t:String(x),all})));o.ready().then(a=>{able=a;if(able.speaks||o.silent)return read();line=[];if(p.talk)tell(all+' (Nothing can read it out. '+NONE+')')},()=>{line=[]})}}

// ---- Fingers and keys ----
hold.onpointerdown=e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();try{hold.setPointerCapture(e.pointerId)}catch{}void press('finger')};
hold.onpointerup=()=>{if(by==='finger')void letGo()};hold.onpointercancel=()=>{if(by==='finger')void letGo('Thrown away. Nothing was sent.')};hold.oncontextmenu=e=>e.preventDefault();
const mineToo=e=>{const t=e.target,k=t&&t.tagName;return !t||t===hold||!(k==='BUTTON'||k==='A'||k==='SELECT'||t.isContentEditable||k==='INPUT'||k==='TEXTAREA')||(k==='TEXTAREA'||t===words)&&!t.value};
function down(e){
 if(e.key==='Escape'){if(held||state){const was=state;turn++;held=false;shut();state='';draw();tell(was==='writes'?'Thrown away. Nothing was sent.':'Thrown away.');e.preventDefault()}else if(reads){hush();e.preventDefault()}return}
 if(e.code!=='Space'||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.isComposing)return;if(held&&by==='key'){e.preventDefault();return}
 if(e.repeat||!mineToo(e))return;e.preventDefault();void press('key')}
function up(e){if(e.code==='Space'&&held&&by==='key'){e.preventDefault();void letGo()}}
// A click anywhere ends the reading, also one on the page. Not the click that lets the browser play
function click(e){if(blocked){wake();const r=reads;if(r&&r.play)setTimeout(()=>r.play(),60);return}if(reads&&e.target!==hold)hush()}
// Nobody sees the end of a press that ends elsewhere: then the microphone goes out. While it opens this is mostly the browser's own question about it
const lost=()=>{if(held)void letGo(state==='opens'?'':'Thrown away, because this window was left. Nothing was sent.')};
function listen(w,d){d.addEventListener('keydown',down,true);d.addEventListener('keyup',up,true);d.addEventListener('pointerdown',click,true);w.addEventListener('blur',lost)}
listen(window,document);document.addEventListener('visibilitychange',()=>{if(document.hidden)lost()});addEventListener('pagehide',()=>{turn++;held=false;shut()});
aloud.addEventListener('change',()=>{if(!aloud.checked)hush()});
setInterval(follow,500);draw();tell(HOLD);
return{high:HIGH,
 board(b){if(!b||!Array.isArray(b.sessions))return;board=b;const y=b.typing,hide=!y||!y.on&&!!y.own;if(box.hidden!==hide){box.hidden=hide;o.room()}let l=false;try{l=o.frame().assistant==='line'}catch{}box.classList.toggle('line',l);follow()},
 // A request that was typed in the field, or spoken into a session: its answer is one of this page's
 asked(n){mine.set(n,{n,read:0});for(const k of mine.keys())if(mine.size>40)mine.delete(k)},
 // A new page is in the frame: the keys and the clicks there count too
 loaded(){try{listen(o.frame(),o.frame().document)}catch{}}}}

// The microphone of the browser. close(): out, and nothing is kept. stop(): out, and the sound comes as the PC wants it: 16,000 samples a second, 16 bits, one channel
async function openMic(){
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:true}}),off=()=>{for(const t of stream.getTracks())t.stop()};
 try{const ac=new AudioContext(),meter=ac.createAnalyser(),seen=new Float32Array(1024),parts=[],r=new MediaRecorder(stream);meter.fftSize=1024;ac.createMediaStreamSource(stream).connect(meter);void ac.resume().catch(()=>{});
  const out=()=>{off();void ac.close().catch(()=>{})};
  r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};await new Promise((ok,no)=>{r.onstart=ok;r.onerror=no;r.start()});
  return{level(){meter.getFloatTimeDomainData(seen);let s=0;for(const v of seen)s+=v*v;return Math.sqrt(s/seen.length)},close(){r.ondataavailable=r.onstop=null;if(r.state!=='inactive')r.stop();parts.length=0;out()},
   async stop(){await new Promise(ok=>{r.onstop=ok;if(r.state==='inactive')ok();else r.stop();off()});out();const b=await new Blob(parts).arrayBuffer();parts.length=0;if(!b.byteLength)return null;
    const s=(await new OfflineAudioContext(1,1,16000).decodeAudioData(b)).getChannelData(0).subarray(0,16000*60.5|0);return s.some(v=>Math.abs(v)>.0005)?wav(s):null}}
 }catch(e){off();throw e}}
function wav(s){const b=new ArrayBuffer(44+s.length*2),v=new DataView(b),t=(at,x)=>{for(let i=0;i<x.length;i++)v.setUint8(at+i,x.charCodeAt(i))};
 t(0,'RIFF');v.setUint32(4,36+s.length*2,true);t(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);t(36,'data');v.setUint32(40,s.length*2,true);
 for(let i=0;i<s.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,s[i]))*32767,true);return b}
