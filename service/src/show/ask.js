/* A question with choices that the session in full asks, over the field below the page (typing.js calls it). It stands in the terminal of that session too, and whoever answers first counts.
   box is the place of the field, o.say(request) brings an answer to the PC and tells '' or why not. o.own(words) takes what is meant for Talk It Done itself, as in the field. take(words) puts words into the field of the session. All that a session wrote is put in as text only */
function askPanel(box,o,take){
const MORE=120,WAIT=15000,LOST='No word came back whether it was taken. Look at the session before you answer again.';
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
const p=make('div','quest'),body=make('div','qb'),head=make('div','qh'),text=make('div','qt'),list=make('div','ql'),low=make('div','qf'),back=make('button','','Back'),own=make('input'),go=make('button','go','Send'),word=make('div','qw'),below=make('div','qm','More below');
p.hidden=true;p.setAttribute('role','group');text.id='quest-text';p.setAttribute('aria-labelledby',text.id);body.tabIndex=-1;word.setAttribute('role','status');back.type=go.type='button';own.type='text';own.maxLength=4000;own.autocomplete='off';own.placeholder='Or answer in your own words';own.setAttribute('aria-label',own.placeholder);
body.append(head,text,list);low.append(back,own,go);p.append(body,below,low,word);box.append(p);
// n: the question that stands here, i: the part of it that is seen, got: what was chosen so far. came: a click that was meant for what stood here before does not count
let n='',session='',i=0,got=[],came=0,sent=0,no='',drawn='',q=null,over=null;const ends=new Map(),given=new Map(),taken=new Set();      // given: what is for a question that is not seen now, by its number: { words, id: its session, was: what it asks }, and when it was begun there all of it: { got, i, sent, went }
// went: the answer as it was sent, or null. Only when the PC says that this question has our answer (taken) and nothing was written since then, its words may go
let went=null;const sign=()=>JSON.stringify(got.map((c,k)=>c&&[c.picks,(k===i?own.value:c.own).trim()])),done=()=>went!==null&&taken.has(n)&&went===sign();
// gone: the question n is over, and words for it stand here still. was: what it asked, why: what became of it, next: the one that came after it. held: one that waits while somebody writes in the field, seen: the one that was let up. lead: the cursor goes along
let gone=false,was='',why='',next=null,held=null,seen='',lead=false;
const part=()=>q.list[i],mine=()=>got[i]=got[i]||{picks:[],own:''},last=()=>i>=q.list.length-1,filled=()=>mine().picks.length||own.value.trim(),still=()=>q.state==='sent'||sent>0;
function step(to){mine().own=own.value;i=to;came=now();drawn='';own.value=mine().own;draw();body.scrollTop=0}
function send(){if(gone)return;const c=mine();c.own=own.value.trim();if(c.own&&o.own&&o.own(c.own)){own.value=c.own='';return draw()}if(!c.picks.length&&!c.own||still())return;if(!last())return step(i+1);
 const id=session,num=n,not=t=>{const g=given.get(num);if(t!==LOST){if(g)g.went=null;if(n===num)went=null}if(g)g.sent=0;if(n===num&&q&&q.state==='open'){sent=0;no=t;draw()}};sent=now();went=sign();no='';draw();o.say({do:'answer',id,n,choices:got.map(c=>({picks:c.picks,own:c.own}))}).then(t=>{if(t)not(t)},()=>not(LOST))}
// One choice is an answer at once. Where several may be taken, Send ends it
function pick(k){const c=mine();if(part().multi){c.picks=c.picks.includes(k)?c.picks.filter(x=>x!==k):[...c.picks,k];return draw()}c.picks=[k];own.value='';send()}
function draw(){const d=part(),c=mine(),off=still(),sig=n+'|'+i;
 if(drawn!==sig){drawn=sig;list.textContent='';list.className='ql'+(d.options.some(x=>x.code)?' wide':d.options.length===3||d.options.length>4?' three':'');d.options.forEach((x,k)=>{const b=make('button','qo');b.type='button';b.append(make('b','',x.label));if(x.about)b.append(make('span','',x.about));if(x.code)b.append(make('code','',x.code));b.onclick=e=>{if(e.isTrusted&&now()-came>700&&!still())pick(k)};list.append(b)})}
 put(back,'Back');go.hidden=false;put(head,[d.head,q.list.length>1?'Question '+(i+1)+' of '+q.list.length:'',d.multi?'You can take several':''].filter(Boolean).join('. '));put(text,d.text);
 [...list.children].forEach((b,k)=>{const on=c.picks.includes(k);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);b.disabled=off});
 back.hidden=!i;back.disabled=off;own.readOnly=sent>0;put(go,last()?'Send':'Next');go.disabled=off||!filled();
 put(word,sent>0?'Sending your answer...':off?'An answer is on its way to it. What stands here is not sent.':no||q.no||(own.value.trim()?'Own words count like a request typed here: the mode of this page holds for what follows.':'')||'It stands in the terminal of the session too. The first answer counts.');word.className='qw'+(!off&&(no||q.no)?' bad':'');more()}
const more=()=>{below.hidden=body.scrollHeight-body.scrollTop-body.clientHeight<12};body.onscroll=more;
back.onclick=e=>{if(e.isTrusted&&now()-came>700)gone?settle(false):step(i-1)};go.onclick=e=>{if(e.isTrusted&&now()-came>700)gone?settle(true):send()};own.oninput=()=>{if(gone)return void past(next);no='';const c=mine();if(!part().multi&&own.value.trim())c.picks=[];draw()};
own.onkeydown=e=>{if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;e.preventDefault();if(!e.repeat&&e.isTrusted&&now()-came>700&&now()-(own.laid||-1e9)>700)send()};
const lay=(k,g)=>{given.delete(k);given.set(k,g);for(const x of given.keys())if(given.size>20)given.delete(x)},has=g=>g.words||(g.got||[]).some(c=>c&&c.own.trim()),
 give=(k,id,words)=>{const had=given.get(k.n)||{};lay(k.n,{...had,words:had.words?had.words.trimEnd()+' '+words:words,id,was:k.was||k.list[0].text})},
 // The user looks at another session: all of it is there again afterwards, each part of it, and after the question went the words
 keep=()=>{if(done())return;mine().own=own.value;if(got.some(c=>c&&(c.own.trim()||!gone&&c.picks.length)))lay(n,{words:(given.get(n)||{}).words||'',id:session,was,got,i,sent,went:went===sign()?went:null})};
// It went, or the next one came, while somebody was writing an answer: the words stay whole where they are, with the cursor in them, and go nowhere before a click. Nor does Enter send them
function past(live){if(!gone){gone=true;why='That question is over.';came=now()}next=live;if(over&&over.n===n)why=over.no;const some=!!own.value.trim()||parts().length>0;
 put(head,'It asked: '+was);put(text,why+(live?' It asks something else now.':''));list.textContent=drawn='';own.readOnly=back.hidden=back.disabled=go.disabled=false;go.hidden=!some;put(back,some?'Throw away':'Close');put(go,'Keep them');
 word.className='qw';put(word,some?'Your words go nowhere by themselves. "Keep them" puts them '+(live?'below the new question.':'into the field of the session.'):'');more();return MORE}
const shut=()=>{p.hidden=true;gone=false;q=next=went=null;sent=0;n='';for(const e of box.children)e.inert=false},
 show=(num,id)=>{const g=given.get(num)||{},had=g.got&&g.got[g.i]?g.got[g.i].own:'';given.delete(num);n=num;session=id;i=g.i||0;got=g.got||[];sent=g.sent||0;went=g.went||null;no=drawn='';came=now();own.value=had.trim()&&g.words?had.trimEnd()+' '+g.words:had||g.words||'';p.hidden=false;for(const e of box.children)e.inert=e!==p;body.scrollTop=0};
// Own words for the other questions of the same one. They go along
const parts=()=>got.filter((c,k)=>c&&k!==i&&c.own).map(c=>c.own);
function settle(keeps){const w=[...parts(),own.value.trim()].filter(Boolean).join(' '),to=next,id=session;own.value='';shut();if(!keeps||!w)return;if(to){give(to,id,w);lead=true}else take(w)}
// The session in full, id, looked at five times a second. s: what the PC says of it, nothing when it has ended. writes: somebody is writing in the field of the session, so a question that comes
// up waits until it is asked for, and no key is lost. -> how much more height is needed: 0 when nothing of a question stands here
return{look(s,id,writes){const is=s&&s.quest,live=is&&is.web&&is.state!=='over'&&is.list.length?is:null;over=is&&is.state==='over'?is:null;held=null;if(over&&!ends.has(over.n))ends.set(over.n,now());
 if(!p.hidden&&id!==session){keep();shut()}
 if(!p.hidden&&(!live||live.n!==n)){if(!done()&&(gone||own.value.trim()||parts().length||!sent&&document.activeElement===own))return past(live);shut()}
 // Words from before for one that is over by now
 const old=p.hidden&&!writes&&[...given].find(([k,g])=>g.id===id&&has(g)&&!(live&&live.n===k));if(old){show(old[0],id);was=old[1].was;return past(live)}
 if(!live)return 0;
 if(p.hidden&&writes&&seen!==live.n){held=live;return 0}
 if(p.hidden)show(live.n,id);else if(gone){gone=false;drawn='';came=now()}
 if(lead){lead=false;own.focus({preventScroll:true})}
 q=live;was=part().text;if(sent&&q.state==='open'&&now()-sent>WAIT){sent=0;no=LOST}draw();return MORE},
// The question that waits because somebody is writing, and the click that lets it come up
held:()=>held&&held.list[0].text,see(){if(held)seen=held.n},
writing:()=>!p.hidden&&(gone||!!own.value.trim()||parts().length>0),
// Every board, also while no session is open: which questions have our answer
know(sessions){for(const s of sessions)for(const k of s.quest&&s.quest.took||[])taken.add(k);for(const k of taken)if(taken.size>50)taken.delete(k);for(const[k,g]of given)if(g.went&&taken.has(k)){if(g.words)given.set(k,{words:g.words,id:g.id,was:g.was});else given.delete(k)}},
// Words that were spoken, and go to no session while it asks (talk.js): they stand here to be read and sent. join(field, words) puts them in. -> false when it asks nothing now
put(s,words,join){const k=s&&s.quest;if(!k||!k.web||k.state!=='open'||!k.list.length)return false;if(k.n===n&&!p.hidden&&!gone&&!still()){join(own,words);own.oninput();own.focus({preventScroll:true})}else give(k,s.id,words);return true},
// What became of the last one, for the line above the field: { text, good }, for a while
word(){return over&&now()-ends.get(over.n)<20000?{text:over.no,good:over.good}:null}}}
