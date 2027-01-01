/* It calls you, and catches you up: the bar above the page of the Show in a browser, never on a Show itself. browser.html and scripts/demo put it in.
   What calls, and whether it may, comes with the board (service/src/calls.mjs). Here it becomes a sound, a notification and the number in the title of the tab.
   o.frame() is the window of the page. look() has to be called with each answer of the PC: no timer decides anything here, Chrome lets those of a tab behind others run once a minute.
   All that comes from the PC is put in as text only */
function callPanel(bar,o){
const KEY='talk-it-done-calls',HIGH=44,AGAIN=300000,ACTIVE=60000,SOON=700,NAME='Talk It Done',
 WHY={away:'Home Assistant is out of reach. Until it is back nothing calls you.',off:'Voice is off in Home Assistant, so nothing calls you.',quiet:'These are your quiet hours, so nothing calls you now.',silent:'Notifications are set to silent, so nothing calls you.',finished:'Your setting for notifications lets only "done" through.',attention:'Your setting for notifications lets only "needs you" through.'};
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},button=(t,f,c)=>{const b=make('button',c,t);b.type='button';b.onclick=f;return b},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
let set={on:false,needs:'all',done:'asked',loud:50,hide:false};
// They are the same for all tabs of this browser: another one may have changed them, so they are read again before anything calls
const read=()=>{try{const s=JSON.parse(localStorage.getItem(KEY));if(s)set={on:s.on===true,needs:s.needs==='asked'?'asked':'all',done:s.done==='all'?'all':'asked',loud:Number.isFinite(s.loud)?Math.min(100,Math.max(0,s.loud)):50,hide:s.hide===true}}catch{}};read();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(set))}catch{}},change=(k,v)=>{read();set[k]=v;save()};
function fresh(){const was=JSON.stringify(set);read();if(JSON.stringify(set)===was)return;for(const [k,s] of picks)s.value=set[k];loud.value=set.loud;hide.checked=set.hide;if(!set.on||set.hide)clear();wake();draw()}
addEventListener('storage',()=>{fresh();look()});

// ---- The two sounds, made here ----
// A browser gives no sound before the first click in the page. can: it did once
let ac=null,can=false,playing=0;
function wake(){if(!set.on||can)return;try{ac||=new AudioContext();void ac.resume().then(()=>{can=true;rest();draw()}).catch(()=>{})}catch{}}
const rest=()=>{if(!playing&&ac.state==='running')void ac.suspend().catch(()=>{})};
function tone(hz,from,long,loud,kind){const g=ac.createGain(),s=ac.createOscillator(),t=ac.currentTime+.05+from,top=Math.max(.0002,loud*(set.loud/100)**2);s.type=kind;s.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(top,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+long);s.connect(g).connect(ac.destination);playing++;s.onended=()=>{playing--;rest()};s.start(t);s.stop(t+long+.02)}
// -> whether nobody else has to make a sound
function sound(kind){if(!set.loud)return true;if(!can)return false;void ac.resume().catch(()=>{});
 if(kind==='done'){tone(784,0,.7,.5,'sine');tone(1047,.2,1.1,.4,'sine')}else[660,880,660,880].forEach((hz,i)=>tone(hz,[0,.13,.42,.55][i],.2,.6,'triangle'));return true}

// ---- What calls ----
// known: the calls this page has seen. at: when it called for one, again: that it did so twice, seen: the user was here since, due: it calls when quiet hours end
const known=new Map(),notes=new Map();let list=[],why='',first=true,acted=-1e9;
const need=c=>c.kind!=='done',wanted=c=>(need(c)?set.needs:set.done)==='all'||c.asked===true,here=()=>!document.hidden&&document.hasFocus()&&now()-acted<ACTIVE;
const has=()=>'Notification'in window,may=()=>has()&&Notification.permission==='granted';
function away(id){const x=notes.get(id);notes.delete(id);if(x)x.note.close()}
const clear=()=>{for(const id of [...notes.keys()])away(id)};
function open(id){try{return !!o.frame().showOne(id)}catch{return false}}
function note(c,quiet){if(!may())return;away(c.id);
 try{const x=new Notification((set.hide?'A session':c.name)+(need(c)?' needs you':' is done'),{body:set.hide?'':c.text,tag:NAME+' '+c.id,renotify:true,silent:quiet}),mine={n:c.n,note:x};notes.set(c.id,mine);
  x.onclick=()=>{window.focus();acted=now();shut();open(c.id);x.close();look()};x.onclose=()=>{if(notes.get(c.id)===mine)notes.delete(c.id)}}catch{}}
function ring(some){const quiet=sound(some.some(need)?'needs':'done'),there=here();for(const c of some)if(!there)note(c,quiet)}
function look(){fresh();const t=now(),due=[];
 for(const c of list){const k=known.get(c.n);if(!k)continue;if(!need(c)&&here())k.seen=true;
  // Not answered: once more, and never a third time
  if(set.on&&need(c)&&k.at&&!k.again&&t-k.at>=AGAIN&&c.say!==null){k.again=true;if(c.say&&wanted(c))due.push(c)}}
 if(due.length)ring(due);
 for(const [id,x] of [...notes])if(!list.some(c=>c.id===id&&c.n===x.n&&!known.get(c.n)?.seen))away(id);
 const n=set.on?list.filter(c=>wanted(c)&&(need(c)||known.has(c.n)&&!known.get(c.n).seen)).length:0,title=(n?'('+n+') ':'')+NAME;if(document.title!==title)document.title=title}
function board(b){if(!b||!b.calls||!Array.isArray(b.calls.list))return;fresh();list=b.calls.list;why=b.calls.why||'';const news=[];
 for(const c of list){let k=known.get(c.n),calls=!!k&&k.due&&!k.at;
  if(!k){if(c.say===null&&!first)continue;      // null: the PC cannot tell yet whether it may be heard
   k={at:0,again:false,seen:first,due:false};known.set(c.n,k);calls=!first}
  if(c.quiet)k.due=true;else if(c.say){k.due=false;if(calls&&set.on&&wanted(c)){k.at=now();news.push(c)}}}
 first=false;for(const n of [...known.keys()].slice(0,-500))known.delete(n);
 if(news.length)ring(news);if(b.missed)card(b.missed);look();draw()}

// ---- The bar, the settings, and the card ----
// Clicked with the mouse they let go of the keyboard first: what closes again gives it back to where it was, and there the space bar is to talk
const free=f=>e=>{if(e.detail)e.currentTarget.blur();f()},ask=button('What did I miss?',free(()=>miss())),bell=button('',free(()=>{draw();up(box)}));bar.append(ask,bell);
const over=title=>{const d=make('dialog','over'),top=make('div','top'),h=make('h2','',title);d.setAttribute('aria-label',title);top.append(h,button('Close',()=>d.close()));d.append(top);d.onclick=e=>{if(e.target===d&&now()-d.since>SOON)d.close()};document.body.append(d);return d};
const up=d=>{if(!d.open){d.since=now();d.showModal()}},shut=()=>{for(const d of [box,gone])d.close()};
const box=over('It calls you'),main=button('',()=>turn(),'main'),line=make('p'),mute=make('p'),grid=make('div','set'),hear=make('div','hear');line.setAttribute('role','status');
const picks=[],field=(text,e)=>{const l=make('label','',text);e.id='call'+grid.children.length;l.htmlFor=e.id;grid.append(l,e);return e},pick=(text,key)=>{const s=field(text,make('select'));for(const [v,t] of [['all','all sessions'],['asked','only what I asked for here']]){const x=make('option','',t);x.value=v;s.append(x)}s.value=set[key];picks.push([key,s]);s.onchange=()=>{change(key,s.value);look()}};
pick('"Needs you" is for','needs');pick('"Done" is for','done');
const loud=field('Loudness of the sounds, all the way left is off',make('input'));loud.type='range';loud.min=0;loud.max=100;loud.step=5;loud.value=set.loud;loud.onchange=()=>{change('loud',Number(loud.value));try_('needs')};
const hide=field('Hide names and words, for a screen that others see',make('input'));hide.type='checkbox';hide.checked=set.hide;hide.onchange=()=>{change('hide',hide.checked);clear()};
// A click made it, so there may be sound, also while the calls are off
const try_=kind=>{try{ac||=new AudioContext();can=true;sound(kind)}catch{}};
hear.append(button('Hear "needs you"',()=>try_('needs')),button('Hear "done"',()=>try_('done')));box.append(line,mute,main,grid,hear);main.style.marginTop='14px';
async function turn(){change('on',!set.on);if(!set.on)clear();wake();look();draw();if(set.on&&has()&&Notification.permission==='default'){try{await Notification.requestPermission()}catch{}draw()}}
function draw(){let l=false;try{l=o.frame().assistant==='line'}catch{}for(const e of [bar,box,gone])e.classList.toggle('line',l);
 put(bell,set.on?'Calls: on':'Calls: off');bell.classList.toggle('on',set.on);put(main,set.on?'Switch it off':'Call me');
 const no=set.on&&!may();line.className=no&&(!has()||Notification.permission==='denied')?'bad':'';
 put(line,!set.on?'A sound and a notification when a session needs you, and others when one is done.':!no?'It is on, as long as this page is open in a tab.':(!has()?'This browser has no notifications.':Notification.permission==='denied'?'This browser does not allow this page to notify you.':'The browser asks whether this page may notify you.')+' The sounds and the number in the title of the tab work without it.');
 put(mute,!set.on?'':WHY[why]||(set.loud&&!can?'Click once in this page after each new load, or the browser gives it no sound of its own.':''))}
const gone=over('While you were away'),what=make('div');what.setAttribute('aria-live','polite');gone.append(what);let asking=0;
function miss(){asking=now();what.replaceChildren(make('p','','One moment.'));draw();up(gone);let went=false;try{o.frame().tapped('missed');went=true}catch{}
 const mine=asking;setTimeout(()=>{if(asking===mine)what.replaceChildren(make('p','bad','The program on this PC does not answer.'))},went?8000:0)}
// The PC counts it as told when it stood here for a moment
const stood=n=>setTimeout(()=>{if(gone.open&&!asking&&!document.hidden&&card.last===n)try{o.frame().tapped('shown',n)}catch{}},SOON);
function card(m){if(!asking||!Array.isArray(m.rows)||m.n===card.last)return;card.last=m.n;asking=0;const of=k=>m.rows.filter(r=>r.kind===k),out=[],news=m.rows.some(r=>r.kind!=='works');
 out.push(make('p','',(news?'Since ':'Nothing new since ')+m.since+'.'));
 for(const [k,t] of [['needs','Needs you'],['failed','Failed'],['done','Done'],['works','Still working']]){const rows=of(k);if(!rows.length)continue;out.push(make('h3','',t));
  for(const r of rows){const b=button('',()=>{gone.close();open(r.id)},'job');b.append(make('b','',r.name),make('span','',(r.asks?'It asks: ':'')+(r.text||'')));out.push(b)}}
 if(m.idle)out.push(make('p','',m.idle+(m.idle>1?' sessions are':' session is')+' idle.'));what.replaceChildren(...out);stood(m.n)}
const touch=()=>{acted=now();wake()},listen=w=>{for(const e of ['pointerdown','pointermove','keydown'])w.addEventListener(e,touch,{passive:true})};listen(window);addEventListener('pagehide',clear);
wake();draw();
return{high:HIGH,look,board,
 // Typed or spoken here, it is for Talk It Done and goes to no session
 typed(t){if(!/^\W*(?:(?:hey |okay |ok )?(?:computer|alexa|echo|amazon|ziggy)\W+)?(?:(?:so|and) )?(?:what (?:did|have) i miss(?:ed)?|what['\u2019]d i miss|(?:did|have) i miss(?:ed)? (?:anything|something)|catch me up)(?: (?:today|so far|meanwhile|while i was (?:away|gone|out|asleep)|since (?:then|last time|i left)))?\W*$/i.test(t))return false;miss();return true},
 // Another tab has the page now, and calls. When it comes back here, what happened meanwhile is no news
 lost(){clear();first=true;list=[];look()},
 loaded(){try{const w=o.frame(),f=w.sessions;listen(w);if(typeof f==='function')w.sessions=b=>{const r=f(b);board(b);return r}}catch{}draw()}}}
