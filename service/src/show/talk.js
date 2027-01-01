/* A button to hold and speak to, below the page of the Show in a browser and never on a Show itself. browser.html and scripts/demo put it in.
   The microphone is open only while it is held. The sound goes to the PC in one piece, its words come back, and from there on they go the way of words that are typed.
   o.typing is the field (typing.js), o.mic(gone) opens the microphone and calls gone() when it dies, o.hear(sound, signal) gives { text } or { no }, o.voice(words, signal) gives { sound } or { no }, o.ready() what the PC has of the
   two programs, or { no } when it may not say, o.say(request) and o.own(words) as for the field. All that comes from the PC is put in as text only */
function talkPanel(box,o){
const HIGH=96,MOST=60000,SHORT=450,HOLD='Hold the button, or the space bar, while you speak.',FIRST='talk-it-done-read-first',ALOUD='talk-it-done-read-aloud',NONE='No program for that is on this PC yet. In a terminal: scripts/speech',STOPS=' Escape or a click stops it.',OUT='The program on this PC does not answer.',DEAD='The microphone went away while you spoke. Nothing was sent. Say it again.';
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
const hold=make('button','hold'),word=make('span','',''),level=make('i'),st=make('div','st'),row=make('div','row'),words=make('input'),go=make('button','go','Send'),away=make('button','','Throw away'),opts=make('div','opts');
const box2=(text,key,on)=>{const l=make('label'),c=make('input');c.type='checkbox';c.checked=on;try{const v=localStorage.getItem(key);if(v)c.checked=v==='yes'}catch{}c.addEventListener('click',e=>{if(e.detail)c.blur()});c.addEventListener('change',()=>{try{localStorage.setItem(key,c.checked?'yes':'no')}catch{}});l.append(c,text);opts.append(l);return c};
const first=box2('Let me read it first',FIRST,false),aloud=box2('Read answers aloud',ALOUD,true);
hold.append(level,word);st.setAttribute('role','status');for(const b of [hold,go,away])b.type='button';words.type='text';words.maxLength=1000;words.setAttribute('aria-label','What you said');words.autocomplete='off';row.append(words,go,away);row.hidden=true;box.append(hold,st,row,opts);
// state: '', opens, listens, writes. turn: goes up when what is on its way is not wanted any more. to: the session that was open when the button went down. rowTo: the one that the words
// in the row were spoken to. film: 'gone' when no video stood on the page meanwhile. way: ends the writing down
let state='',turn=0,held=false,by='',to='',rowTo='',film='',way=null,mic=null,from=0,timer=0,board=null,last='',able={hears:false,speaks:false};
// mine: the requests of this page, by their number: what was read out of each. Of nobody else's anything is read
const mine=new Map();
let pin=0;const tell=(t,bad)=>{last=t;pin=0;st.className='st'+(bad?' bad':'');put(st,t)};
// Where the words went when they were not sent stands there for a while: what is read out meanwhile does not take its place
const pinned=t=>{tell(t,true);pin=now()+8000},aside=t=>{if(now()>pin)tell(t)};
const closed=()=>{const y=board&&board.typing;return !y?'The page is just coming. A moment.':y.on?'':y.own?'Typing is switched off, and talking with it. In a terminal: scripts/screen --typing on':'Voice is off in Home Assistant, so nothing can be sent.'};
function draw(){put(word,{opens:'One moment',listens:'I listen',writes:'Writing...'}[state]||'Hold to talk');hold.className='hold '+state;hold.setAttribute('aria-pressed',String(state==='listens'));if(state!=='listens')level.style.transform='scaleX(0)'}
function meter(){if(state!=='listens')return;level.style.transform='scaleX('+Math.min(1,mic.level()*4).toFixed(3)+')';requestAnimationFrame(meter)}
const shut=()=>{clearTimeout(timer);if(mic){mic.close();mic=null}};
// Whatever is going on ends here, and nothing of it is sent
const end=(t,bad)=>{turn++;held=false;shut();if(way)way.abort();way=null;state='';draw();tell(t,bad)};
const name=id=>{const s=board&&board.sessions.find(s=>s.id===id);return s?String(s.name):'that session'},player=()=>{try{const v=o.frame().document.getElementById('v');return v&&v.state?v:null}catch{return null}};

// ---- The button ----
async function press(how){
 if(held||state)return;held=true;by=how;hush();const no=closed();if(no){held=false;return tell(no,true)}
 // A video would be in the sound too, so it stands still. Nothing here starts it again
 const v=player();film=v?'':'gone';if(v&&v.state()!=='paused')v.cmd('pause');
 wake();const me=++turn;to=o.typing.now();state='opens';draw();tell('One moment, the microphone opens.');
 let none=NONE;try{if(!able.hears)able=await o.ready()}catch{none=OUT}
 if(me!==turn)return;if(!able.hears){held=false;state='';draw();return tell(able.no||none,true)}
 let m;try{m=held&&await o.mic(()=>{if(me===turn&&held)void letGo(DEAD)})}catch(e){if(me!==turn)return;held=false;state='';draw();return tell({NotAllowedError:'This browser may not use the microphone. Allow it beside the address of this page, and try again.',NotFoundError:'The browser finds no microphone on this PC.',NotReadableError:'The microphone does not open. Another program may have it.'}[e&&e.name]||'The microphone does not open.',true)}
 // Let go meanwhile, as when the browser asked for leave: it goes out again at once
 if(me!==turn||!held){if(m)m.close();if(me===turn){state='';draw();tell('The microphone is ready. '+HOLD)}return}
 mic=m;from=now();state='listens';draw();tell('I listen. Let go when you are done. Escape throws it away.');timer=setTimeout(()=>letGo('',true),MOST);meter()}
async function letGo(drop,full){
 if(!held)return;held=false;if(player())film='';
 // Half of what was said may mean something else than all of it
 if(drop===DEAD||mic&&mic.dead&&mic.dead()){end(DEAD,true);if(aloud.checked)out([DEAD],DEAD);return}
 if(state!=='listens'){if(drop)end(drop,true);return}
 const me=turn,long=now()-from,m=mic;clearTimeout(timer);if(drop||long<SHORT)return end(drop||'That was very short. '+HOLD,!drop);
 state='writes';draw();const stop=way=new AbortController();tell((full?'Sixty seconds are the most, so I stopped there. ':'')+'Writing it down...');
 let r;try{const sound=await m.stop();mic=null;r=me!==turn?{}:sound?await o.hear(sound,stop.signal):{no:'The microphone gave no sound. Is it switched off?'}}catch{mic=null;r={no:'The program on this PC does not answer, so nothing was sent.'}}
 if(me!==turn)return;state='';draw();
 if(r.gone){able.hears=false;return tell(NONE,true)}
 if(r.no)return tell(r.no,true);const text=String(r.text||'').trim();if(!text)return tell('I heard no words, so nothing was sent.',true);
 const open=o.typing.now();if(open&&open!==to)return other(open,to,text);
 // After a minute nobody let go, so it is not sent by itself either
 const why=full?'Sixty seconds are the most, so I stopped there. ':'';if(first.checked||full){if(!open)return edit(text,why,to);o.typing.put(to,text);return tell(why+'Read it in the field, and send it there.')}
 send(text,to,film)}
// With no session open there is no field, so the words can be read and mended here. More of them come after the ones that stand there. id: the session they were spoken to
function edit(text,why,id){if(row.hidden)rowTo=id||'';o.typing.join(words,text);row.hidden=false;box.classList.add('edit');(why?pinned:tell)((why||'')+(rowTo?'Read it. Send brings it to '+name(rowTo)+'.':why&&!why.endsWith(' ')?'':'Read it, and send it.'));words.focus()}
const leave=()=>{row.hidden=true;box.classList.remove('edit');words.value='';rowTo=''};
// Another session is open than the one they were spoken to: they never go there by themselves
function other(id,was,text){o.typing.put(id,text);pinned((was&&was!==id?'You said that to '+name(was)+', and nothing was sent. ':'Nothing was sent. ')+name(id)+' is open now: Enter sends your words there.')}
function moved(id){if(row.hidden)return;const t=words.value.trim(),was=rowTo;leave();if(t)other(id,was,t)}
function send(text,id,film){
 if(id){if(o.own&&o.own(text))return tell('You said: '+text);const no=o.typing.speak(id,text,film);if(!no)return tell((o.typing.who()===id?'You said: ':'To '+name(id)+': ')+text);
  if(o.typing.who()===id)return tell(no+' Nothing was sent. Your words stand in the field.',true);return edit(text,no+' Nothing was sent. ',board.sessions.some(s=>s.id===id)?id:'')}
 if(text.length>1000)return edit(text,'More than 1000 characters, so nothing was sent. Make it shorter, or open a session: its field takes more.');
 const n=crypto.randomUUID(),p={n,talk:true,text,shown:'',read:0,at:now()};mine.set(n,p);tell('You said: '+text);
 o.say({do:'talk',n,text,film}).then(no=>{if(no){mine.delete(n);tell(no+' You said: '+text,true)}},()=>{mine.delete(n);tell('No word came back whether it was taken. Look at your sessions before you say it again.',true)})}
// These were read, so no video says them
go.onclick=()=>{o.typing.now();const t=words.value.trim(),id=rowTo;if(!t||row.hidden)return;leave();send(t,id,'gone')};away.onclick=()=>{leave();tell('Thrown away. Nothing was sent.')};
words.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();if(!o.typing.early(words))go.onclick()}};

// ---- The answer, piece by piece ----
// line: what is still to be read, { t: a piece, all: the whole answer }
let ac=null,line=[],reads=null,blocked=false;
function wake(){if(o.silent)return;try{ac||=new AudioContext();if(ac.state!=='running')void ac.resume().catch(()=>{})}catch{}}
function hush(){line=[];if(!reads)return;const r=reads;reads=null;blocked=false;r.stop.abort();try{r.source&&r.source.stop()}catch{}aside(r.all||last)}
// Something to read out: the pieces, and all of it as it stands there after
function out(list,all,not){line.push(...list.map(x=>({t:String(x),all})));o.ready().then(a=>{able=a;if(able.speaks||o.silent)return read();line=[];if(not)not()},()=>{line=[]})}
const fetchOne=(t,s)=>{const p=o.voice(t,s).then(async r=>r.sound?{sound:await ac.decodeAudioData(r.sound)}:r);p.catch(()=>{});return p};
async function read(){
 if(reads||!line.length)return;const me=reads={stop:new AbortController(),source:null,all:line[0].all},s=me.stop.signal;wake();let next=null;
 try{
  // A browser plays nothing before the first click on a page
  if(ac&&ac.state!=='running')await new Promise(r=>setTimeout(r,250));
  if(reads!==me)return;
  if(ac&&ac.state!=='running'){blocked=true;tell('The browser plays no sound before a click. Click here to hear the answer.');await new Promise(r=>{me.play=r;s.addEventListener('abort',r)});if(reads!==me)return;blocked=false}
  while(line.length){const l=line.shift(),t=l.t,sound=next&&next.l===l?next.p:fetchOne(t,s);me.all=l.all;next=line.length?{l:line[0],p:fetchOne(line[0].t,s)}:null;
   const r=await sound;if(reads!==me)return;aside(t+STOPS);
   if(r.no){line=[];reads=null;if(r.gone)able.speaks=false;return tell(r.no,true)}
   await(o.silent?new Promise(d=>setTimeout(d,900+t.length*45)):new Promise(d=>{const b=me.source=ac.createBufferSource();b.buffer=r.sound;b.connect(ac.destination);b.onended=d;b.start()}));if(reads!==me)return}
  if(reads===me){reads=null;aside(me.all)}
 }catch{if(reads===me){reads=null;line=[];tell('The answer could not be read out. It stands on the page.',true)}}}
// What became of the requests of this page. A piece is read once, and a new answer to the same request, as after a Yes, is a new one
function follow(){const list=board&&board.typing&&board.typing.turns;if(!list)return;let asks='';const who=o.typing.who();
 for(const p of mine.values())if(p.talk&&!p.over&&!state&&!held&&now()-(p.seen||p.at)>20000&&!list.some(t=>t.n===p.n)){p.over=true;tell('What became of your request is not known. Look at your sessions before you say it again. You said: '+p.text,true)}
 for(const t of list){const p=mine.get(t.n);if(!p)continue;
  if(state||held)continue;
  // The field tells about what was spoken into its session, but not that a question held it back: that stands here, and leaves the question there as it is
  const own=p.talk||p.text&&(t.back||t.session!==who),text=t.back&&t.state==='ask'?t.say.join(' '):t.text;
  p.seen=now();if(!own)p.shown=text;if(own&&text&&text!==p.shown&&!reads&&now()>pin){p.shown=text;tell(text+(t.state==='failed'?' You said: '+p.text:''),t.state==='failed')}
  p.over=!['heard','work','wait','ask'].includes(t.state);
  // Its question is answered with a click, below the page of that session
  // While words stand in the row it waits: a field that opens then would take the keys, and Enter would send half of something
  if((p.talk||p.text)&&(t.state==='ask'||t.choice)&&t.session&&p.went!==t.said){if(!who&&!row.hidden)asks=t.session;else{p.went=t.said;try{if(!who)o.frame().oneOpen(t.session)}catch{}}}
  // Its session has a question, so the words went nowhere. Those that were spoken into it the field puts back itself
  const w=t.back&&mine.get(t.back);if(w&&w.talk&&!w.laid){w.laid=true;o.typing.put(t.session,w.text)}
  if(!(t.said>p.read)||!Array.isArray(t.say))continue;p.read=t.said;if(!t.say.length||!aloud.checked)continue;
  const all=t.say.join(' ');out(t.say,all,()=>{if(p.talk)tell(all+' (Nothing can read it out. '+NONE+')')})}
 if(asks&&!reads&&now()>pin){const m=name(asks)+' asks something. It opens when these words are sent or thrown away.';if(last!==m)tell(m)}}

// ---- Fingers and keys ----
hold.onpointerdown=e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();try{hold.setPointerCapture(e.pointerId)}catch{}void press('finger')};
hold.onpointerup=()=>{if(by==='finger')void letGo()};hold.onpointercancel=()=>{if(by==='finger')void letGo('Thrown away. Nothing was sent.')};hold.oncontextmenu=e=>e.preventDefault();
// written: when a letter was typed that no field took, or any other. The space after it belongs to a text, wherever the keyboard is
let written=-1e9;const mineToo=e=>{const t=e.target,k=t&&t.tagName;return !t||t===hold||!(k==='BUTTON'||k==='A'||k==='SELECT'||t.isContentEditable||k==='INPUT'||k==='TEXTAREA')||(k==='TEXTAREA'||t===words)&&!t.value};
function down(e){
 if(e.key==='Escape'){if(held||state){end(state==='writes'?'Thrown away. Nothing was sent.':'Thrown away.');e.preventDefault()}else if(reads){hush();e.preventDefault()}return}
 if(e.key.length===1&&e.code!=='Space')written=now();
 if(e.code!=='Space'||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.isComposing)return;if(held&&by==='key'){e.preventDefault();return}
 if(e.repeat||!mineToo(e)||document.querySelector('dialog[open]'))return;if(now()-written<1500){if(!/^(?:INPUT|TEXTAREA)$/.test(e.target.tagName))e.preventDefault();return}e.preventDefault();void press('key')}
function up(e){if(e.code==='Space'&&held&&by==='key'){e.preventDefault();void letGo()}}
// A click anywhere ends the reading, also one on the page. Not the click that lets the browser play
function click(e){if(blocked){wake();const r=reads;if(r&&r.play)setTimeout(()=>r.play(),60);return}if(reads&&e.target!==hold)hush()}
// Nobody sees the end of a press that ends elsewhere: then the microphone goes out. While it opens this is mostly the browser's own question about it
const lost=()=>{if(held)void letGo(state==='opens'?'':'Thrown away, because this window was left. Nothing was sent.')};
function listen(w,d){d.addEventListener('keydown',down,true);d.addEventListener('keyup',up,true);d.addEventListener('pointerdown',click,true);w.addEventListener('blur',lost)}
listen(window,document);document.addEventListener('visibilitychange',()=>{if(document.hidden)lost()});addEventListener('pagehide',()=>{turn++;held=false;shut();if(way)way.abort()});
aloud.addEventListener('change',()=>{if(!aloud.checked)hush()});
setInterval(follow,500);draw();tell(HOLD);
return{high:HIGH,
 board(b){if(!b||!Array.isArray(b.sessions))return;board=b;const y=b.typing,hide=!y||!y.on&&!!y.own;if(box.hidden!==hide){box.hidden=hide;if(hide){hush();if(held||state)end('Talking was switched off, so nothing was sent.',true)}o.room()}let l=false;try{l=o.frame().assistant==='line'}catch{}box.classList.toggle('line',l);follow()},
 // A request that was typed in the field, or spoken into a session: its answer is one of this page's
 moved,
 asked(n,text){mine.set(n,{n,read:0,text,shown:''});for(const k of mine.keys())if(mine.size>40)mine.delete(k)},
 // A new page is in the frame: the keys and the clicks there count too
 loaded(){try{listen(o.frame(),o.frame().document)}catch{}}}}

// The microphone of the browser. close(): out, and nothing is kept. stop(): out, and the sound comes as the PC wants it: 16,000 samples a second, 16 bits, one channel.
// gone(): it ended by itself, as when a headset is pulled out or the leave is taken away. dead(): it did
async function openMic(gone){
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:true}}),off=()=>{for(const t of stream.getTracks())t.stop()};
 try{const ac=new AudioContext(),meter=ac.createAnalyser(),seen=new Float32Array(1024),parts=[],r=new MediaRecorder(stream);meter.fftSize=1024;ac.createMediaStreamSource(stream).connect(meter);void ac.resume().catch(()=>{});
  const out=()=>{off();void ac.close().catch(()=>{})};
  r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};await new Promise((ok,no)=>{r.onstart=ok;r.onerror=no;r.start()});const dead=()=>stream.getTracks().some(t=>t.readyState==='ended');for(const t of stream.getTracks())t.onended=gone;r.onerror=gone;if(dead())throw new DOMException('','NotReadableError');
  return{dead,level(){meter.getFloatTimeDomainData(seen);let s=0;for(const v of seen)s+=v*v;return Math.sqrt(s/seen.length)},close(){r.ondataavailable=r.onstop=null;if(r.state!=='inactive')r.stop();parts.length=0;out()},
   async stop(){await new Promise(ok=>{r.onstop=ok;if(r.state==='inactive')ok();else r.stop();off()});out();const b=await new Blob(parts).arrayBuffer();parts.length=0;if(!b.byteLength)return null;
    const s=(await new OfflineAudioContext(1,1,16000).decodeAudioData(b)).getChannelData(0).subarray(0,16000*60.5|0);return s.some(v=>Math.abs(v)>.0005)?wav(s):null}}
 }catch(e){off();throw e}}
function wav(s){const b=new ArrayBuffer(44+s.length*2),v=new DataView(b),t=(at,x)=>{for(let i=0;i<x.length;i++)v.setUint8(at+i,x.charCodeAt(i))};
 t(0,'RIFF');v.setUint32(4,36+s.length*2,true);t(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);t(36,'data');v.setUint32(40,s.length*2,true);
 for(let i=0;i<s.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,s[i]))*32767,true);return b}
