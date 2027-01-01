/* A field to type to the session that is open in full, below the page of the Show and never on a Show itself. browser.html and scripts/demo put it in.
   o.frame() is the window of the page, o.say(request) brings one to the PC and tells '' or why not, o.room() makes room when the field comes or goes,
   o.moved(id) hears that another session is open now, before a key can reach its field,
   o.own(words), when it is there, takes what is meant for Talk It Done itself, and then nothing is sent.
   It lies outside the page: when the program starts anew the page is loaded again, and what stands in the field stays. All that comes from the PC is put in as text only */
function typingPanel(box,o){
const HIGH=236,MOST=4000,WAIT=15000,LOST='No word came back whether it was taken. Look at the session before you send it again.',MODE={conversation:'Conversation only. The session may read and answer, and change nothing.',supervised:'Supervised. The session may read. For everything else it asks in its terminal.',act:'Acts without a yes. The usual ways to delete, publish or write to a person wait for your Yes.'};
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
const st=make('div','st'),yn=make('div','yn'),yes=make('button','yes','Yes'),no=make('button','','No'),drop=make('button','','Drop it'),see=make('button','yes','Answer'),field=make('textarea'),go=make('button','go','Send'),md=make('div','md');
st.setAttribute('role','status');st.tabIndex=-1;for(const b of [yes,no,drop,see,go])b.type='button';field.maxLength=MOST;field.spellcheck=true;field.autocomplete='off';yn.append(yes,no,drop,see);box.append(st,yn,field,go,md);
// who: the session the field is for. again: the one to open once more in a page that was just loaded. sent: the last request to each session, until its end is known
let who='',board=null,news=false,again='',againT=0,act=-1e9,ask='',askT=0,read=false,pressed=0,mine=false,keyed=-1e9;const drafts=new Map(),sent=new Map(),notes=new Map();
// A word about the last click, or about one that was not taken beside one that waits. It goes with the next click, and when the state of things there has changed
const stand=s=>s?[s.typed&&s.typed.n,s.typed&&s.typed.state,s.ask&&s.ask.n].join():'',note=(id,text)=>notes.set(id,{text,at:stand(find(id))});
// A question with choices lies over the field (ask.js) and needs more height: more. mine: somebody wrote what stands in the field since it is to be seen. keyed: when the last key came
const asks=typeof askPanel==='function'?askPanel(box,o,words=>{lay(who,words);field.laid=now()}):null;let more=0;
const find=id=>board&&board.sessions.find(s=>s.id===id),wants=()=>board&&board.typing;
function look(){let w=o.frame(),id='';try{id=w.oneOpen?w.oneOpen():''}catch{w=null}
 if(again){if(id||!w||!w.oneOpen)again='';else if(news&&find(again)){try{id=w.oneOpen(again)}catch{}if(id)again=''}else if(now()-againT>90000||news)again='';if(!id&&again)id=again}
 // It ended while something stood in the field: that stays until it is taken away
 if(!id&&who&&news&&board&&!find(who)&&(field.value.trim()||asks&&asks.writing()))id=who;
 if(!wants())id='';
 if(id!==who){const had=who;if(who)drafts.set(who,field.value);who=id;field.value=drafts.get(id)||'';ask='';mine=false;keyed=-1e9;act=now();if(!!had!==!!id){box.hidden=!id;o.room()}if(id&&o.moved)o.moved(id);if(id)field.focus({preventScroll:true})}
 if(!who)return;let line=false;try{line=w.assistant==='line'}catch{}box.classList.toggle('line',line);
 const at=document.activeElement,tall=asks?asks.look(find(who),who,at===field&&(mine&&!!field.value.trim()||now()-keyed<3000)):0;draw();
 if(tall!==more){more=tall;mine=false;if(tall)act=now();else if(!at||at===document.body||box.contains(at))field.focus({preventScroll:true});o.room()}
 // The page does not go home by itself while somebody types, waits, or reads the answer
 try{w.typing=!!field.value.trim()||!!asks&&asks.writing()||busy()||now()-act<300000}catch{}}
function busy(){const s=find(who),t=s&&s.typed;return !!t&&['heard','work','wait','ask'].includes(t.state)||!!sent.get(who)?.going}
// Spoken words that did not go stay in the field, as typed ones do, or in the one of a question with choices that stands over it. More of them come after what stands there
const add=(had,text)=>had.trim()?had.trimEnd()+' '+text:text,
 // Where somebody is just writing the cursor stays, and Enter does nothing for a moment: it was meant for what stood there before
 join=(e,text)=>{const own=document.activeElement===e&&e.value.trim(),a=e.selectionStart,z=e.selectionEnd;e.value=add(e.value,text);if(own){e.setSelectionRange(a,z);e.laid=now()}},early=e=>now()-(e.laid||-1e9)<700,
 lay=(id,text)=>{act=now();if(asks&&asks.put(find(id),text,join))return;if(id===who){mine=true;join(field,text);field.focus({preventScroll:true});draw()}else drafts.set(id,add(drafts.get(id)||'',text))},back=(id,p)=>{if(!p.spoken||p.back)return;p.back=true;lay(id,p.text)};
// What became of the last request
function follow(s){const p=sent.get(who),t=s&&s.typed;if(!p)return;
 // Another one waits, so this one was not taken: its words are still in the field
 if(t&&t.no&&t.no.n===p.n){if(p.prev)sent.set(who,p.prev);else sent.delete(who);note(who,t.no.text);return back(who,p)}
 if(t&&t.n===p.n){if(!p.taken){p.going=false;p.no='';if(t.state!=='failed'&&!(t.state==='ask'&&t.text)){p.taken=true;if(field.value===p.text&&!p.back)field.value=''}else if(t.state==='failed')back(who,p)}
  if(t.back)back(who,p);
  if(t.state!==p.last){act=now();p.last=t.state;if(t.state==='failed'&&p.taken){if(!field.value)field.value=p.text;else if(field.value!==p.text)p.left=true}}p.seen=now()}
 else if(p.going&&now()-p.at>WAIT){p.going=false;p.no=LOST;back(who,p)}
 else if(p.taken&&!t&&['heard','work','wait'].includes(p.last)&&now()-p.seen>WAIT){p.no='Talk It Done was started anew, and what became of your request is not known. Look at the session.';if(p.last==='wait'&&!field.value)field.value=p.text;p.last=''}}
// Those to sessions that are not open arrive too, or a later one would find them on their way for ever
function others(){for(const[id,p]of sent){const t=id!==who&&p.going&&((wants()||{}).turns||[]).find(t=>t.n===p.n);if(!t)continue;p.going=false;if(['failed','ask'].includes(t.state))continue;p.taken=true;p.last=t.state;p.seen=now();if(drafts.get(id)===p.text)drafts.set(id,'')}}
function draw(){const s=find(who),y=wants();follow(s);const p=sent.get(who),t=s&&s.typed,name=s?String(s.name||'this session'):'';let text='',bad=true,q=null;const said=notes.get(who);if(said&&said.at!==stand(s))notes.delete(who);const word=(notes.get(who)||{}).text||'',waits=!!t&&t.state==='wait',held=s&&y.on&&asks?asks.held():'',its=x=>x&&x.text?'\nIts words: '+x.text:'';
 if(!s)text=news||!again?'This session has ended. What you typed still stands here.':'';
 else if(!y.on)text=y.own?'Typing is switched off.':'Voice is off in Home Assistant, so nothing can be sent.';
 else if(s.ask&&s.ask.page)q=s.ask;
 else if(held){const all=held.trim();text='It asks: '+(all.length>90?all.slice(0,89).trimEnd()+'\u2026':all)+' Your words stay here until you click "Answer".'}
 else if(word)text=word;
 else if(asks&&asks.word()){const w=asks.word();text=w.text;bad=!w.good}
 else if(p&&p.no)text=p.no;
 else if(t&&t.state==='failed')text=(t.text||'That did not work.')+(p&&p.n===t.n&&p.left?its(p):'');
 else if(s.no)text=s.no;
 else{bad=false;text=p&&p.going?'Sending...':!t?'Enter sends. Shift and Enter make a new line.':t.state==='heard'?t.text||'Sent.':t.state==='work'?'Sent. The session works on it.':waits?'The session is busy. Your request goes in when it is free.'+(field.value.trim()?' Only one can wait, so what stands below stays there until then.':''):t.state==='no'?'Okay, that was not done.':t.text||(s.said?'Answered. It stands above.':'Answered.')}
 if(s&&t&&t.before)text+='\nThe request before it: '+t.before+(p&&p.n===t.n?its(p.prev):'');
 if(q){const more=word||t&&!t.back&&t.text;text=q.text+(more?'\n'+more:'');if(ask!==q.n){ask=q.n;askT=now();read=false;pressed=0;st.scrollTop=0}else if(pressed&&now()-pressed>9000){pressed=0;note(who,LOST)}}else ask='';
 st.className='st'+(q||held?' ask':bad&&text?' bad':'');put(st,text);
 // A Yes only once the whole question was to be seen, and not for a click that was meant for what stood there before
 if(q&&st.scrollHeight-st.scrollTop-st.clientHeight<4)read=true;yes.hidden=no.hidden=!q;yes.disabled=!read||now()-askT<700||now()-pressed<4000&&pressed>0;no.disabled=now()-askT<700||now()-pressed<4000&&pressed>0;yes.title=read?'':'Read the question to its end first';
 see.hidden=!held;drop.hidden=!!q||!!held||!(t&&t.state==='wait');
 const can=!!s&&y.on&&!s.no&&!waits;field.readOnly=!!(p&&p.going);go.disabled=!can||!!(p&&p.going)||!field.value.trim();
 const ph='Type to '+name;if(field.placeholder!==ph){field.placeholder=ph;field.setAttribute('aria-label',ph)}
 put(md,'Mode: '+(MODE[y.mode]||MODE.conversation)+(y.own?' Change it in a terminal: scripts/screen --mode '+(y.mode==='supervised'?'conversation':'supervised'):' Change it in Home Assistant.'))}
function send(){draw();if(go.disabled)return;if(o.own&&o.own(field.value)){field.value='';return draw()}bring(who,field.value)}
function bring(id,text,spoken,film){const p={n:crypto.randomUUID(),text,at:now(),going:true,taken:false,no:'',last:'',seen:now(),prev:sent.get(id),spoken};if(p.prev)p.prev.prev=null;notes.delete(id);sent.set(id,p);act=now();draw();
 o.say({do:'type',id,n:p.n,text,...(spoken?{spoken:true,film}:{})}).then(no=>{if(no&&!p.taken){p.going=false;p.no=no;back(id,p)}},()=>{if(!p.taken){p.going=false;p.no='The program on this PC does not answer. '+LOST;back(id,p)}}).then(()=>{if(who===id)draw()})}
const tell=(what,n)=>{const id=who,at=stand(find(id)),not=no=>{if(no&&stand(find(id))===at){pressed=0;note(id,no);if(who===id)draw()}};pressed=now();notes.delete(id);draw();field.focus({preventScroll:true});o.say({do:what,id,n}).then(not,()=>not(LOST))};
go.onclick=send;field.oninput=()=>{act=keyed=now();mine=true;const p=sent.get(who);if(p&&!p.going)p.no='';notes.delete(who);draw()};
// While a word is being put together, as in Japanese, Enter belongs to that word
field.onkeydown=e=>{if(e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229)return;e.preventDefault();if(!e.repeat&&!early(field))send()};
// Only a real click or key counts, none that a script makes
yes.onclick=e=>{if(e.isTrusted&&ask&&!yes.disabled)tell('yes',ask)};no.onclick=e=>{if(e.isTrusted&&ask&&!no.disabled)tell('no',ask)};drop.onclick=()=>{const s=find(who);if(s&&s.typed)tell('drop',s.typed.n)};see.onclick=()=>{asks.see();field.blur();look()};st.onscroll=()=>{if(who)draw()};
// A button that was clicked lets go of the keyboard, or the space bar would press it once more
box.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&e.detail&&b===document.activeElement)b.blur()});
for(const e of ['pointerdown','keydown'])box.addEventListener(e,()=>{act=now()});setInterval(look,200);
return{get high(){return HIGH+more},get asks(){return more>0},who:()=>box.hidden?'':who,put:lay,join,early,
 // The session that is open at this very moment, not that of the last look
 now(){look();return this.who()},
 // Words that were spoken into this session (talk.js). -> '' when they are on their way, else why not, and then they stand in the field when it is open. film: 'gone' when no video stood there
 speak(id,text,film){const s=find(id),y=wants(),t=s&&s.typed,no=!s?'That session has ended.':!y||!y.on?'Typing is switched off.':s.quest&&s.quest.state==='open'?'A question waits: click a choice.':s.no?s.no:t&&t.state==='wait'?'One request waits for this session already.':sent.get(id)?.going?'The last one is still on its way.':'';if(no){if(id===who)lay(id,text);return no}bring(id,text,true,film);return''},
 board(b){if(!b||!Array.isArray(b.sessions))return;board=b;news=true;others();if(asks)asks.know(b.sessions);look();if(o.board)o.board(b)},
 // A new page is in the frame. What the PC tells it about the sessions is read here too
 loaded(){again=who;againT=now();news=false;try{const w=o.frame(),f=w.sessions;if(typeof f==='function')w.sessions=b=>{const r=f(b);this.board(b);return r}}catch{}}}}
