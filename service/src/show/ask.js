/* A question with choices that the session in full asks, over the field below the page (typing.js calls it). It stands in the terminal of that session too, and whoever answers first counts.
   box is the place of the field, o.say(request) brings an answer to the PC and tells '' or why not. o.own(words) takes what is meant for Talk It Done itself, as in the field. All that a session wrote is put in as text only */
function askPanel(box,o){
const MORE=120,WAIT=15000,LOST='No word came back whether it was taken. Look at the session before you answer again.';
const make=(k,c,t)=>{const e=document.createElement(k);if(c)e.className=c;if(t)e.textContent=t;return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},now=()=>performance.now();
const p=make('div','quest'),body=make('div','qb'),head=make('div','qh'),text=make('div','qt'),list=make('div','ql'),low=make('div','qf'),back=make('button','','Back'),own=make('input'),go=make('button','go','Send'),word=make('div','qw');
p.hidden=true;p.setAttribute('role','group');text.id='quest-text';p.setAttribute('aria-labelledby',text.id);body.tabIndex=-1;word.setAttribute('role','status');back.type=go.type='button';own.type='text';own.maxLength=4000;own.autocomplete='off';own.placeholder='Or answer in your own words';own.setAttribute('aria-label',own.placeholder);
body.append(head,text,list);low.append(back,own,go);p.append(body,low,word);box.append(p);
// n: the question that stands here, i: the part of it that is seen, got: what was chosen so far. came: a click that was meant for what stood here before does not count
let n='',session='',i=0,got=[],came=0,sent=0,no='',drawn='',q=null,over=null;const ends=new Map(),given=new Map();      // given: words for the first part of a question that is not seen now, by its number
const part=()=>q.list[i],mine=()=>got[i]=got[i]||{picks:[],own:''},last=()=>i>=q.list.length-1,filled=()=>mine().picks.length||own.value.trim(),still=()=>q.state==='sent'||sent>0;
function step(to){mine().own=own.value;i=to;came=now();drawn='';own.value=mine().own;draw();body.scrollTop=0}
function next(){const c=mine();c.own=own.value.trim();if(c.own&&o.own&&o.own(c.own)){own.value=c.own='';return draw()}if(!c.picks.length&&!c.own||still())return;if(!last())return step(i+1);
 const id=session,num=n,not=t=>{if(n===num&&q&&q.state==='open'){sent=0;no=t;draw()}};sent=now();no='';draw();o.say({do:'answer',id,n,choices:got.map(c=>({picks:c.picks,own:c.own}))}).then(t=>{if(t)not(t)},()=>not(LOST))}
// One choice is an answer at once. Where several may be taken, Send ends it
function pick(k){const c=mine();if(part().multi){c.picks=c.picks.includes(k)?c.picks.filter(x=>x!==k):[...c.picks,k];return draw()}c.picks=[k];own.value='';next()}
function draw(){const d=part(),c=mine(),off=still(),sig=n+'|'+i;
 if(drawn!==sig){drawn=sig;list.textContent='';list.className='ql'+(d.options.some(x=>x.code)?' wide':d.options.length===3||d.options.length>4?' three':'');d.options.forEach((x,k)=>{const b=make('button','qo');b.type='button';b.append(make('b','',x.label));if(x.about)b.append(make('span','',x.about));if(x.code)b.append(make('code','',x.code));b.onclick=e=>{if(e.isTrusted&&now()-came>700&&!still())pick(k)};list.append(b)})}
 put(head,[d.head,q.list.length>1?'Question '+(i+1)+' of '+q.list.length:'',d.multi?'You can take several':''].filter(Boolean).join('. '));put(text,d.text);
 [...list.children].forEach((b,k)=>{const on=c.picks.includes(k);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);b.disabled=off});
 back.hidden=!i;back.disabled=off;own.readOnly=off;put(go,last()?'Send':'Next');go.disabled=off||!filled();
 put(word,off?'Sending your answer...':no||q.no||(own.value.trim()?'Own words count like a request typed here: the mode of this page holds for what follows.':'')||'It stands in the terminal of the session too. The first answer counts.');word.className='qw'+(!off&&(no||q.no)?' bad':'')}
back.onclick=e=>{if(e.isTrusted)step(i-1)};go.onclick=e=>{if(e.isTrusted&&now()-came>700)next()};own.oninput=()=>{no='';const c=mine();if(!part().multi&&own.value.trim())c.picks=[];draw()};
own.onkeydown=e=>{if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;e.preventDefault();if(!e.repeat&&e.isTrusted&&now()-came>700&&now()-(own.laid||-1e9)>700)next()};
const keep=()=>{if(n&&!i&&q&&q.state==='open'&&own.value.trim())given.set(n,own.value);for(const k of given.keys())if(given.size>20)given.delete(k)};
// The session in full, looked at five times a second. -> how much more height is needed: 0 when it asks nothing
return{look(s,line){const is=s&&s.quest;over=is&&is.state==='over'?is:null;if(over&&!ends.has(over.n))ends.set(over.n,now());
 if(!is||!is.web||is.state==='over'||!is.list.length){if(!p.hidden){keep();p.hidden=true;q=null;n='';for(const e of box.children)e.inert=false}return 0}
 if(is.n!==n){keep();n=is.n;session=s.id;i=0;got=[];sent=0;no='';drawn='';came=now();own.value=given.get(n)||'';given.delete(n);body.scrollTop=0}
 q=is;if(q.state==='sent'&&!sent)sent=now();else if(sent&&q.state==='open'&&now()-sent>WAIT){sent=0;no=LOST}
 if(p.hidden){p.hidden=false;for(const e of box.children)e.inert=e!==p}draw();return MORE},
// Words that were spoken, and go to no session while it asks (talk.js): they stand here to be read and sent. join(field, words) puts them in. -> false when it asks nothing now
put(s,words,join){const k=s&&s.quest;if(!k||!k.web||k.state!=='open'||!k.list.length)return false;if(k.n===n&&!p.hidden&&!still()){join(own,words);own.oninput();own.focus({preventScroll:true})}else given.set(k.n,((given.get(k.n)||'')+' '+words).trim());return true},
// What became of the last one, for the line above the field: { text, good }, for a while
word(){return over&&now()-ends.get(over.n)<20000?{text:over.no,good:over.good}:null}}}
