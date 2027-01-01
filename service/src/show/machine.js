/* The machine behind Just Rachel (show.html): pages, sessions, videos, settings, what is spoken and asked, and the talk. screen.mjs puts it into the page.
   How the home page looks stands in LOOK, over there: numbers(v, txt, fit, $) and tick(date, txt, $) draw, bubble() says what stands beside her.
   What else a look may bring, as herd.js does: board(sessions), a new board. A setting of its own: set(on), Settings open or close, and setTap(element), a finger there. order(list): in which order
   Play everything goes. This file gives back LOOK.now(), is home seen, does something cover it, and how does she look, and LOOK.push({do, n}), which tells the PC */
var working=false,VOICE={{voice}};      // VOICE false: nothing hears and nothing can be sent, so the page only shows
(function(){
// The page Agents stands to the right of Sessions, with the ground and the sky of that one
(function(){var s=document.getElementById('pSes'),p=document.createElement('section'),k=s.querySelector('.sky');p.className='page';p.id='pAg';if(k)p.appendChild(k.cloneNode(true));p.appendChild(document.createElement('div'));s.parentNode.insertBefore(p,s.nextSibling);
document.getElementById('dots').appendChild(document.createElement('i'));document.querySelectorAll('.page').forEach(function(e,i){e.style.left=(i-1)*960+'px'})})();
var PAGES=['rachel','home','sessions','agents','videos','clock'];   // from left to right, one for each section and dot in show.html
var W=960,HOME=0,AV=W,MOODS=['resting','listening','thinking','speaking','needsyou'];
var $=function(id){return document.getElementById(id)},track=$('track'),pages=[].slice.call(document.querySelectorAll('.page')),SES=-960,AGE=-1920,VID=-2880;
var WORDS={resting:'I\'m here',listening:'Listening',thinking:'Thinking',speaking:'Speaking',needsyou:'I need you'};
document.body.classList.toggle('look',!VOICE);
var SAY=VOICE?'Say: {{wake}}':'',TIPS={resting:SAY,listening:'Go on',thinking:'One moment',speaking:'',needsyou:SAY},waits='';
var x=HOME,back=0,opened=false,ret=HOME,cur='resting',moodT=0,sayT=0,turnT=0,askT=0,parts=[],part=0,told=null,ques=null,turnL=[],knows=false,talkOn=false,talkDue=false,loud=false,quietT=0,away=0,stayTo=0,stayT=0,goneT2=0,newN=0,picked='',pickT=0,moreAt=0,litK='',beads=[],done=null,leafs=[''],leafOf=null,leafSig='',footSig='',numT=Date.now(),stamp='',shift=0;
function txt(el,t){el=typeof el==='string'?$(el):el;t=String(t);if(el&&el.textContent!==t)el.textContent=t}
function clean(t,max){t=String(t==null?'':t).replace(/[\u2028\u2029\r]/g,' ').replace(/[\u0000-\u0009\u000b-\u001f]/g,' ').trim();return t.length>max?t.slice(0,max-1)+'\u2026':t}
// One line, as large as its box allows: the Show's fonts are not this PC's
function fit(el,max,min){el=typeof el==='string'?$(el):el;var s=max;el.style.fontSize=s+'px';while(el.scrollWidth>el.clientWidth&&s>(min||20)){s-=Math.max(2,s*.03);el.style.fontSize=s+'px'}}

// --- the pages ---
// For the film behind home and the herd in front of it
LOOK.now=function(){return{home:settled===HOME&&x===HOME&&!drag,covered:covered(),mood:cur,aside:working,touched:touched}};
var minX=-W*(pages.length-2);
function live(){pages.forEach(function(p,i){var px=(i-1)*W;p.classList.toggle('live',!covered()&&Math.abs(px+x)<W)});ag.wake()}
// front: something is spoken or asked. The talk stands on for a while after that
function front(){return!!(told||ques)}
function covered(){return setOn||talkOn||front()}
// The agents that run on the PC (agents.js). It asks here whether the user sees it: not while the page moves, nor under anything that stands in front of it
var ag=agentsPage($('pAg').lastChild,{clean:clean,front:function(){return settled!==AGE?0:x!==AGE||drag||covered()||$('v')||document.querySelector('.act')?1:2}});
window.agents=function(d){return ag.set(d)};
function put(nx,ms){x=nx;track.style.transition=ms?'transform '+ms+'ms cubic-bezier(.2,.8,.25,1)':'none';track.style.transform='translate3d('+x+'px,0,0)';live()}
function go(nx){if(nx!==settled)letHoldGo();
if(nx===SES&&settled!==SES){cameIn=now();setTimeout(drawOne,4050);look()}
// Home is also where it listens: called away by a word (opened), the user comes back to what the user read
if(nx!==SES&&(nx!==AV||AV===HOME))setTimeout(function(){if(settled!==SES&&(settled!==AV||AV===HOME&&!opened))firstList()},320);
settled=nx;if(nx===HOME&&AV!==HOME)opened=false;document.body.classList.toggle('home',nx===HOME);put(nx,280);var d=$('dots').children,at=1-nx/W;for(var i=0;i<d.length;i++)d[i].classList.toggle('on',i===at);arm()}
// Back to the numbers by itself, a while after the last touch
function arm(){clearTimeout(back);if(settled!==HOME)back=setTimeout(function(){if($('v')||drag||covered()||playAll.on())return arm();go(HOME)},settled===VID?120000:60000)}
// Rachel's page came in by itself: back to where the user was
function leave(){opened=false;go(ret)}
var drag=null,settled=HOME,touched=-9999,cameUp=-9999,hold=null,PRESS='.bd div,.tabs b,.arrows b,.card,.job,.do,#sBack,#cog,#setX,.row,.who,.tile';
function now(){return performance.now()}
// Nothing moves under the user's finger, nor in the two seconds after it
var due={},dueT=0;
function calm(){return!drag&&now()-touched>=2000}
function when(name,f){if(calm()){delete due[name];f()}else{due[name]=f;later()}}
function later(){clearTimeout(dueT);dueT=setTimeout(function(){if(drag)return;if(!calm())return later();var d=due;due={};for(var k in d)d[k]()},Math.max(50,2010-now()+touched))}
// Yes, Stop and Reopen want the finger to stay: water taps too
function holdOn(b){hold={b:b,t:setTimeout(function(){hold=null;b.classList.remove('held','press');send(b)},1000)};b.classList.add('held')}
function letHoldGo(){if(!hold)return;clearTimeout(hold.t);hold.b.classList.remove('held','press');hold=null}
function press(on){var p=drag&&drag.p;if(p)p.classList.toggle('press',on)}
document.addEventListener('pointerdown',function(e){if(!e.isPrimary)return;if(drag){letHoldGo();press(false)}var t=e.target,b=t.closest('.do');touched=now();arm();if(setOn)stay();
drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:x,way:'',pts:[[e.timeStamp,e.clientX]],el:t,p:t.closest(PRESS),b:b};
// What came up a moment ago gets no tap that was meant for what stood there before
if(b&&(b.matches('.off,.busy')||now()-cameUp<400)||(setOn||talkOn)&&now()-cameUp<400){drag.b=drag.p=null;drag.dead=true}press(true);if(drag.b&&HOLD[b.what])holdOn(b)});
document.addEventListener('pointermove',function(e){if(!drag||e.pointerId!==drag.id)return;var dx=e.clientX-drag.x,dy=e.clientY-drag.y;
if(drag.b&&HOLD[drag.b.what]){var r=drag.b.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)letHoldGo();return}
if(!drag.way){if(Math.abs(dx)<12&&Math.abs(dy)<12)return;press(false);drag.way=Math.abs(dx)>Math.abs(dy)*1.2?'x':'y';if(drag.way==='x'){try{document.documentElement.setPointerCapture(e.pointerId)}catch(_){}}}
if(drag.way!=='x')return;drag.pts.push([e.timeStamp,e.clientX]);if(drag.pts.length>6)drag.pts.shift();
if(covered())return;var nx=drag.from+dx;if(nx>W)nx=W+(nx-W)*.2;if(nx<minX)nx=minX+(nx-minX)*.2;put(nx,0)});
function up(e){if(!drag||e.pointerId!==drag.id)return;letHoldGo();press(false);var g=drag;drag=null;touched=now();finger(e,g);if(oneDue)drawOne();if(talkDue)talk();later()}
function finger(e,g){var dx=e.clientX-g.x,dy=e.clientY-g.y,a=g.pts[0],b=g.pts[g.pts.length-1],v=b[0]>a[0]?(b[1]-a[1])/(b[0]-a[0]):0;
if(e.type==='pointercancel'){if(!covered())go(settled);return}
if(setOn){if(g.way==='y'&&Math.abs(dy)>40)setFlip(dy<0?1:-1);else if(!g.way&&!g.dead)setTap(g.el);return}
if(g.b&&!g.way){if(!HOLD[g.b.what]&&g.b.isConnected)send(g.b);return}
if(talkOn)return talkTap(g,dx);
if(covered()){if(g.way==='x'&&Math.abs(dx)>60)turn(part+(dx<0?1:-1),true);else if(!g.way&&!g.dead&&told&&!ques){push({do:'hush'});hush()}return}
if(!g.way){if(!g.dead)tap(g.el,e);return}
if(g.way!=='x'){if(settled===SES&&Math.abs(dy)>40)flip(dy<0?1:-1);return}
var far=Math.abs(dx)>W*.25||(Math.abs(dx)>70&&Math.abs(v)>.5&&v*dx>0),to=settled;
if(far)to=Math.max(minX,Math.min(W,settled+(dx>0?W:-W)));if(far){opened=false;curtain()}go(to)}
document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
// A tap on the numbers lets the avatar page look round the corner, so the swipe is found without being told
function onHer(e){var r=(settled===HOME?$('walker'):document.querySelector('#pAv .big')).getBoundingClientRect(),m=settled===HOME?14:0;return e.clientX>r.left-m&&e.clientX<r.right+m&&e.clientY>r.top-m&&e.clientY<r.bottom+m}
function tap(t,e){if(t.closest('#cog'))return settings(true);if(settled===VID)return shelfTap(t);if(settled===SES)return listTap(t);if((settled===HOME||settled===AV)&&onHer(e))return poke();if(settled===HOME){if(t.closest('#bub')){var to=LOOK.leads?LOOK.leads():'sessions';if(to==='today'&&!shelf.some(function(v){return v.day===nowDay()})){to='past';day=''}openPage(to);away=0;return}put(110,200);setTimeout(function(){if(!drag&&settled===HOME)put(HOME,320)},420)}else go(settled)}

// --- the user's videos: numbers, times and names made from file names. The files are on the Show already ---
var shelf=[],day='',tab='today',drawn='',seen={};try{seen=JSON.parse(localStorage.seen||'{}')}catch(_){}
var DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function nowDay(){var d=new Date(Date.now()+shift);return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function past(){var t=nowDay(),o=[];shelf.forEach(function(v){if(v.day<t&&o.indexOf(v.day)<0)o.push(v.day)});return o.sort().reverse()}
function drawShelf(){var days=past(),t=nowDay();if(days.indexOf(day)<0)day=days[0]||'';var want=tab==='today'?t:day,list=shelf.filter(function(v){return v.day===want}).slice(0,8),c=$('cards');
document.querySelectorAll('[data-tab]').forEach(function(b){b.classList.toggle('on',b.dataset.tab===tab)});$('pick').classList.toggle('on',tab==='past'&&days.length>0);
if(day){var p=day.split('-'),d=new Date(+p[0],p[1]-1,+p[2]);txt('which',DAYS[d.getDay()].slice(0,3)+' '+d.getDate()+' '+MON[d.getMonth()])}
document.querySelectorAll('[data-step]').forEach(function(b){b.classList.toggle('no',!days[days.indexOf(day)+ +b.dataset.step])});
txt('nov',list.length?'':tab==='today'?'No video yet today':'No videos from the days before');
var sig=JSON.stringify([list,list.map(function(v){return!!seen[v.id]})]);if(sig===drawn)return;drawn=sig;
c.textContent='';c.classList.toggle('many',list.length>3);c.classList.toggle('lots',list.length>6);
list.forEach(function(v){var e=el('div','card'+(seen[v.id]?'':' new')+(v.part?' part':'')),i=el('img');e.who=v.id;i.onerror=function(){i.style.opacity=0};i.src='videos/'+v.id+'.jpg';
[i,el('u'),el('b','',v.part||v.name),el('span','',[v.time,v.seconds>0&&(v.seconds<60?Math.round(v.seconds)+' s':Math.round(v.seconds/60)+' min')].filter(Boolean).join(', '))].forEach(function(n){e.appendChild(n)});if(v.part)e.appendChild(el('span','name',v.name));c.appendChild(e)})}
function el(k,c,t){var e=document.createElement(k);if(c)e.className=c;if(t!=null)e.textContent=t;return e}
function shelfTap(t){var b=t.closest('[data-tab]'),s=t.closest('[data-step]'),c=t.closest('.card');
if(b){tab=b.dataset.tab;drawShelf()}else if(s){var d=past(),n=d[d.indexOf(day)+ +s.dataset.step];if(n){day=n;drawShelf()}}else if(c)playVideo(c.who)}
window.videos=function(list){shelf=Array.isArray(list)?list:[];when('shelf',drawShelf);return true};
// auto: the PC started it, so it ends when Voice goes off
window.playVideo=function(id,auto){if(!shelf.some(function(v){return v.id===id}))return false;var busy=cur!=='resting'&&!working;curtain();hush();stayTo=0;settle();seen[id]=1;try{localStorage.seen=JSON.stringify(seen)}catch(_){}
player('videos/'+id+'.mp4');var v=$('v');v.auto=!!auto;if(busy||ques)v.cmd('hold');drawShelf();return true};
// A video that was held goes on once nobody speaks or asks
function goOn(){var v=$('v');if(v&&!front()&&(cur==='resting'||working))v.cmd('release')}
// For pick.js: the session that is open in full and seen. keep: the user is busy with it
window.oneNow=function(keep){if(keep){touched=now();arm()}return settled===SES&&x===SES&&!drag&&!covered()?one:''};
window.openPage=function(p){var to={today:VID,past:VID,sessions:SES,agents:AGE}[p];if(to===undefined)return false;curtain();if($('v'))$('v').cmd('stop');if(to===VID){tab=p;drawShelf()}else firstList();
// The user asked for the page, so the talk does not stay in front of it
away=now()+10000;stayTo=0;settle();
// While Rachel is in, this is where the user comes back to; under an answer or a question the page changes unseen
if(settled===AV&&(opened||covered()||cur!=='resting')){ret=to;opened=true}else{opened=false;go(to)}return true};

// --- the user's sessions: a list, the closed ones, and one of them in full. What the user touches waits in taps until the PC asks ---
var ONE={line:34,more:30,facts:62,high:318},lastQ=0,board=null,rows=[],list='open',at=0,one='',askOf='',piece=0,pieces=1,oneDue=false,goneT=0,noteN=null,noteT=0,lookT=0,cameIn=-9999,stirT=0,taps=[],sent={},sigs={};
var STATES={working:['Working','#cda4ff'],waiting:['Needs you at the PC','#ffb21a'],idle:['Idle','#c9c6e2'],background:['Job in the background','#5cc8ff'],finished:['Finished','#6fe39b']};
var LABEL={choose:'Talk to it',read:'Read it out',go:'Carry on',where:'Where are we?',need:'Need me?',stop:'Stop (hold)',drop:'Drop it',tell:'Tell me when done',yes:'Yes (hold)',no:'No',open:'Reopen (hold)',resend:'Send it',next:'Read on',first:'From the start'},HOLD={yes:1,stop:1,open:1};
var MIC='<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21"/></svg>',WHAT='<svg viewBox="0 0 24 24"><path d="M7.500 8.500a4.500 4.500 0 1 1 6.500 4c-1.500.8-2 1.500-2 3M12 20v.1"/></svg>',WAIT='<svg viewBox="0 0 24 24"><path d="M6 3h12M6 21h12M7.500 3c0 5 9 13 9 18M16.500 3c0 5-9 13-9 18"/></svg>';
function push(o){o.t=now();taps.push(o);if(taps.length>20)taps.shift()}
LOOK.push=push;
window.hearing={on:function(){return cur==='listening'},push:push};       // for hold.js
function look(){clearTimeout(lookT);push({do:'look'});lookT=setTimeout(function(){if(settled===SES)look()},60000)}
// The Show hears its own video, and only the PC can tell that from the user: with nobody asking, a video stands still
var asked=Date.now(),alone=false;setInterval(function(){var v=$('v');if(v&&v.state()==='on'&&Date.now()-asked>8000){alone=true;v.cmd('hold')}},1000);
window.poll=function(){asked=Date.now();if(alone){alone=false;goOn()}var v=$('v'),t=now();var acts=playAll.on()||!!document.querySelector('.act');if(acts||v||drag||cur!=='resting'||covered()||settled===SES||settled===VID||settled===AGE)stirT=t;var o=taps.map(function(p){var a={do:p.do,age:Math.round(t-p.t)};if(p.id)a.id=p.id;if(p.n)a.n=p.n;return a});taps=[];
return JSON.stringify({taps:o,film:v?v.state():'gone',auto:!!(v&&v.auto),acts:acts,rests:t-Math.max(stirT,touched)>60000,page:talkOn?'rachel':PAGES[1-settled/W]})};
function button(what,id,n,cls){var b=el('b','do '+what+(cls||''));b.what=what;b.who=id;b.n=n;b.key=[what,id,n].join('|');b.appendChild(el('i'));b.appendChild(el('span'));word(b);return b}
function word(b){var s=!!sent[b.key];b.classList.toggle('busy',s);txt(b.lastChild,s?'Sending...':LABEL[b.what])}
function words(){document.querySelectorAll('.do').forEach(word)}
function send(b){var t=now();if(b.what==='next'||b.what==='first')return leaf(b.what==='next'?1:-9);push({do:b.what,id:b.who,n:b.n});if(b.closest('#ask'))return confirm(null);if(b.what==='yes'||b.what==='no'){if(b.closest('#talk'))return answered(b.what)}if(b.what==='resend')linger();sent[b.key]=t;word(b);setTimeout(function(){if(sent[b.key]===t){delete sent[b.key];words()}},4000)}
function find(id){return board&&board.sessions.filter(function(s){return s.id===id})[0]}
function asks(s){return s.ask&&s.ask.text?s.ask:null}
function rank(s){return asks(s)||s.state==='waiting'?0:s.state==='working'?1:2}
function hour(d){return(d.getHours()%12||12)+':'+('0'+d.getMinutes()).slice(-2)+(d.getHours()<12?' AM':' PM')}
function long(ms){var m=Math.floor((Date.now()-ms)/60000);return!(ms>0)?'':m<1?'just now':m<60?m+' min':m<1440?Math.floor(m/60)+' h':Math.floor(m/1440)+(m<2880?' day':' days')}
function shut(ms){if(!(ms>0))return'';var d=new Date(ms+shift),n=new Date(Date.now()+shift);return(d.toDateString()===n.toDateString()?'Today':DAYS[d.getDay()].slice(0,3)+' '+d.getDate()+' '+MON[d.getMonth()])+' '+hour(d)}
function state(s){return STATES[s.state]||[clean(s.state,20),'#c9c6e2']}
function lamp(e,s){var l=el('i','lamp');l.style.setProperty('--c',state(s)[1]);e.insertBefore(l,e.firstChild)}
function off(){return board&&board.voice?'':' off'}
function same(k,v){v=JSON.stringify(v);if(sigs[k]===v)return true;sigs[k]=v;return false}
function firstList(){clearTimeout(goneT);goneT=0;list='open';at=0;one='';fresher();drawOne()}
function fresher(){rows=board?board.sessions.map(function(s,i){return[rank(s),i,s]}).sort(function(a,b){return a[0]-b[0]||a[1]-b[1]}).map(function(r){return r[2]}):[];drawList()}
function drawList(){var open=list==='open',all=open?rows:board&&board.closed||[],per=open?6:3,n=Math.max(1,Math.ceil(all.length/per)),c=$('jobs');at=Math.max(0,Math.min(n-1,at));
var some=all.slice(at*per,at*per+per);
if(same('list',[list,at,n,off(),!!board,!!(board&&board.closed),some.map(function(s){return[s,open?long(s.since):shut(s.at)]})]))return;
document.querySelectorAll('[data-list]').forEach(function(b){b.classList.toggle('on',b.dataset.list===list)});$('sPick').classList.toggle('on',n>1);txt('sPage',(at+1)+' of '+n);
document.querySelectorAll('[data-turn]').forEach(function(b){var to=at+ +b.dataset.turn;b.classList.toggle('no',to<0||to>=n)});
txt('nos',all.length?'':!board||!open&&!board.closed?'Looking...':open?'No session is open':'No closed session');
c.className=!open||all.length<4?'one':all.length===4?'four':'';c.textContent='';
some.forEach(function(s){var e=el('div','job'),w=el('div','w'),l;e.appendChild(w);w.appendChild(el('div','n',clean(s.name,80)||'No name'));
if(!open){e.className='job shut';w.appendChild(el('div','s',[shut(s.at),clean(s.repo,60)].filter(Boolean).join(', ')));if(VOICE)e.appendChild(button('open',s.id,'',off()));c.appendChild(e);return}
e.who=s.id;e.classList.toggle('chosen',!!s.chosen);e.classList.toggle('ask',!!asks(s));w.appendChild(l=el('div','s',[state(s)[0],long(s.since)].filter(Boolean).join(', ')));lamp(l,s);
var d=el('div','d',clean(s.doing,120));(c.className==='one'?e:w).appendChild(d);
[[asks(s),'what',WHAT],[s.held,'wait',WAIT],[s.chosen,'mic',MIC]].forEach(function(m){if(m[0]){var u=el('u',m[1]);u.innerHTML=m[2];e.appendChild(u)}});c.appendChild(e)})}
function drawOne(){var p=$('pSes');if(drag){oneDue=true;return}oneDue=false;p.classList.toggle('deep',!!one);note();if(!one||goneT)return;var s=find(one);p.classList.toggle('gone',!s);
if(!s){goneT=setTimeout(function(){goneT=0;one='';drawOne()},2500);return}
var q=asks(s),can=VOICE&&Array.isArray(s.can)?s.can:[],name=clean(s.name,120)||'No name';
if(!same('name',[one,name])){txt('sName',name);fit('sName',40,30)}
var doing=[(s.yours&&s.state==='working'?'Working on what you said':state(s)[0])+(s.since>0?(Date.now()-s.since<86400000?' since '+hour(new Date(s.since+shift)):'')+', '+long(s.since):''),clean(s.doing,160)].filter(Boolean).join('. ');
if(!same('now',[doing,s.state])){txt('sNow',doing.replace(/\. (\S)/,function(_,c){return'. '+c.toUpperCase()}));lamp($('sNow'),s)}
// A question that comes in while the user reads on is where the user begins again: its Yes counts only on the page where it ends
var qk=one+'|'+(q?q.n:'');if(qk!==askOf){askOf=qk;if(ONE.whole&&q&&piece){piece=0;cameUp=now();letHoldGo()}}
// The question, what was said, and the facts share the left side: every line is 34 high, so a page never cuts one
var said=[['Waits until it is free',s.held],['You asked',s.asked],['It said',s.said||(now()-cameIn<4000?'Reading its last answer...':'Nothing said yet')]].map(function(t){return[t[0],clean(t[1],4000)]}).filter(function(t){return t[1]});
if(!same('said',[one,q&&q.text,said])){var a=$('sAsk'),f=$('flow'),z=30,h=0,L=ONE.line,M=ONE.more,all=ONE.high-M;a.style.display=q&&!ONE.whole?'block':'none';
if(q&&!ONE.whole){a.textContent=clean(q.text,600);do{a.style.fontSize=(z-=2)+'px'}while(z>22&&a.scrollHeight>a.clientHeight);if(a.scrollHeight>a.clientHeight)a.textContent=cut(a,clean(q.text,600),22)[0].slice(0,-2)+'\u2026';h=a.offsetHeight+10}
var lines=Math.floor((all-h-ONE.facts)/L),facts=lines>2&&!(q&&ONE.whole);if(!facts)lines=Math.floor((all-h)/L);$('sFacts').style.display=facts?'':'none';
f.textContent='';if(q&&ONE.whole){f.appendChild(el('h4','','It asks'));f.appendChild(el('p','asks',clean(q.text,4000)));lastQ=Math.ceil(Math.round(f.offsetHeight/L)/lines)-1}else lastQ=0;said.forEach(function(t,i){f.appendChild(el('h4','',t[0]));f.appendChild(el('p',i<said.length-1?'short':'',t[1]))});
$('sText').style.top=h+'px';$('sText').style.height=lines*L+'px';$('sMore').style.top=h+lines*L+'px';pieces=Math.max(1,Math.ceil(Math.round(f.offsetHeight/L)/lines));f.dataset.high=lines*L;piece=Math.min(piece,pieces-1);drawPiece()}
txt('fM',[clean(s.model,30),clean(s.effort,20)].filter(Boolean).join(', '));var u=Math.max(0,Math.min(100,+s.used));$('fU').style.display=s.used!=null&&isFinite(u)?'':'none';txt('fP','Memory '+Math.round(u)+'%');
var bar=$('fU').firstChild;bar.style.setProperty('--p',u/100||0);bar.style.setProperty('--c',u>=80?'#ffb21a':'#6fe39b');txt('fR',[clean(s.repo,60),clean(s.branch,80)].filter(Boolean).join(', '));txt('fA',clean(s.account,30));
var c=$('sDo'),acts=(q?['yes','no']:[]).concat(['choose','read','go','where','need','stop','drop','tell']).filter(function(k){return can.indexOf(k)>=0});
if(same('do',[one,acts,q&&q.n,off(),s.chosen,s.tell]))return;c.textContent='';c.classList.toggle('lots',acts.length>8);
acts.forEach(function(k){c.appendChild(button(k,s.id,k==='yes'||k==='no'?q.n:'',off()+(k==='choose'&&s.chosen||k==='tell'&&s.tell?' on':'')))});drawPiece()}
function drawPiece(){$('flow').style.transform='translateY('+(-piece*$('flow').dataset.high)+'px)';txt('sMore',pieces>1?'Tap for more, '+(piece+1)+' of '+pieces:'');
// Its Yes only where the question ends, neither before nor after
var y=ONE.whole&&document.querySelector('#sDo .yes');if(y){y.classList.toggle('off',piece!==lastQ||!(board&&board.voice));if(piece!==lastQ){txt('sMore',piece<lastQ?'Tap for more, Yes at the end':'Tap for more, Yes on page '+(lastQ+1));if(hold&&hold.b===y)letHoldGo()}}}
function flip(by,round){if(one){piece=round?(piece+by)%pieces:Math.max(0,Math.min(pieces-1,piece+by));drawPiece()}else{at+=by;drawList()}}
function listTap(t){var b=t.closest('[data-list]'),p=t.closest('[data-turn]'),j=t.closest('.job');
if(b){list=b.dataset.list;at=0;if(list==='closed')push({do:'closed'});drawList()}else if(p)flip(+p.dataset.turn);
else if(t.closest('#sBack')){clearTimeout(goneT);goneT=0;one='';drawOne()}else if(t.closest('#sText,#sMore'))flip(1,true);else if(j&&j.who){one=j.who;piece=0;cameUp=now();drawOne()}}
function note(){var e=$('note'),n=noteT?board.note.text:'',s=one&&find(one);e.classList.toggle('new',!!n);txt(e,n?clean(n,160):board&&!board.voice?(VOICE?'Voice is off, so you can only look':'No voice yet, so you can only look'):s&&s.chosen?'Say "{{wake}}", then what you want':'')}
window.sessions=function(b){if(!b||!Array.isArray(b.sessions))return false;var n=b.note&&b.note.n;
if(board&&n!=null&&n!==noteN){clearTimeout(noteT);noteT=setTimeout(function(){noteT=0;note()},6000)}else if(!b.note&&noteT){clearTimeout(noteT);noteT=0}
if(n!=null)noteN=n;board={voice:!!b.voice,note:b.note,sessions:b.sessions.filter(function(s){if(s&&!VOICE)s.chosen=false;return s&&s.id}),closed:Array.isArray(b.closed)?b.closed.filter(function(s){return s&&s.id}):null};
// A hold goes on through a new board, unless that board took away what the user is holding
if(hold&&!hold.b.closest('#ask,#talk')){var h=hold.b,s=find(h.who);if(!board.voice||h.what!=='open'&&(!s||(s.can||[]).indexOf(h.what)<0||h.what==='yes'&&(!asks(s)||s.ask.n!==h.n)))letHoldGo()}
if(LOOK.board)LOOK.board(board.sessions);for(var k in sent)if(k.indexOf('resend'))delete sent[k];words();note();if(!drag&&!$('jobs').firstChild)fresher();else when('list',fresher);drawOne();return true};

// --- the cog: Settings, with one row for now, the user's assistant. The PC puts the page of another one here, so this page only asks for it and waits ---
var ALL={{assistants}},setOn=false,setT=0,drop=false,setAt=0,going='',goT=0,fail='';
var LINE='<svg viewBox="8 0 194 194"><path d="M-7 200l7 0M34 200l3-5-1-8-4-3-13-6-5-10 3-11 4-3 5-1 7 4 1 7-5 6-5 1-5-5-3-9 3-9 10-6 5-8-1-5-3-4-13-10 0-11 5-8 18-8 2-5-2-8-5-4-5 0-4 5-1 5 1 4 4 2 6-1 3-3 2-15 5-11 19-14 4-5 2-6-1-7-3-5-7-5-5 0-5 3-4 7 0 9 6 7 7 0 8-6 15-20 8-5 7-2 11 2 11 9 2 7 0 9-4 19 1-12 6-13 5-5 8-2 10 5 4 6 4 12 6 4 4 0 3-4-1-10-5-3-6 0-4 4 1 7 4 6 16 5 6 3 3 6 1 12 5 1 4-2 1-6-2-4-4-3-4 1-4 6 1 5 4 9 14 11 3 12-2 5-10 9-3 9 13 13 3 6 1 5-4 7-14 12 0 4 4 7-2 7-6 3-5-2-1-3 5-1 1-5-2-7-7-11-1-4 9-15 0-5-2-7-7-12 4-16-1-10-9-10-17-17-8-3-5-1-9 5 7-4 5-1 12 6-7-11-6-6-8-3-12 5-5-3-8-2-9 7-5 18 8-4 8 1-12 0-4 3-3 8-5 4-29 10-5 5-4 9 3 12 10 9 3 6-3 10-8 10-2 5 2 10 9 15-3 11 14 1 5-5 1-4-2-9-8-11-1-5 3-9 13-12 4-9-8 0-5-2-4-12 2-6 6-2 5 5-1-8 3-12 3 5 8-1 1-9 3-5 4-2 6-1 6 4 2 6-4 8-4 1-3-3-2-8 4-5 3 0 3 2 1 8-5 3-4-4 0-4 4-4 4 2 0 4-2 3-2 0-2-3 1-10 2 1 7 7 2 8-1 4-2 3-5 2-14 0 16 0 4-3 2-6 3 6-1 8 1 2 3-1 0-4-3-1 3 4 5 0 1 11 11-4 6-6 1-5-3 7-4 5-4 2-13 1-10-2-5-5 8 6 13 1-1-11 7-3 1-3-3-4-3 1 1-5-2-10 1-6 3-5 5-4 5 2 4 6 0 5-4 5-5 0-4-7 2-6 6-2 4 6-1 5-3 2-3 0-3-6 1-4 4-2 4 3-1 5-3 1-2-2 1-6-2-5 5-1 4 1 5 5 2 7-2 6-7 6-10 1 6 0 8-3 3-4 2-6 6-4 8 18 0 10-3 13-7 11-7 6-17 8-14 0-10-2-17-8-10-16 0 13 4 17 17 31-4 12 14 1 3-6-1-10-10-16 1-9 6-8 4 11 0 13 4 8 5 3 6 1 10-1 5-5 2-5 0-5-12-7-2-5 0-7 0 8 4 6 16 7 23 23 12 5 13 1"/></svg>',DOWN='<svg class="down" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>';
// A picture where there is one, else the first letter
function pic(a){var p=el('i','pic '+(/^[a-z]+$/.test(a.id)?a.id:''));if(a.id==='line')p.innerHTML=LINE;else if(a.id!=='rachel')p.textContent=Array.from(clean(a.name,40))[0]||'';return p}
function nameOf(id){return ALL.all.filter(function(a){return a.id===id})[0]||{id:id,name:''}}
function stay(){clearTimeout(setT);setT=setTimeout(function(){settings(false)},60000)}
function settings(on){if(on===setOn)return;setOn=on;if(LOOK.set)LOOK.set(on);$('set').classList.toggle('on',on);clearTimeout(setT);drop=false;if(on){fail='';cameUp=now();stay();drawSet()}else arm();live()}
function drawSet(){var r=$('rWho'),now1=nameOf(ALL.now),per=ALL.all.length>2?6:2,n=Math.ceil(ALL.all.length/per),l=$('list');setAt=Math.max(0,Math.min(n-1,setAt));
r.textContent='Assistant';r.appendChild(el('b','',clean(now1.name,40)));r.insertBefore(pic(now1),r.lastChild);r.lastChild.style.marginLeft=0;r.children[0].style.marginLeft='auto';r.insertAdjacentHTML('beforeend',DOWN);
$('box').classList.toggle('drop',drop);$('box').classList.toggle('wait',!!going);$('setPick').classList.toggle('on',drop&&n>1);txt('setPage',(setAt+1)+' of '+n);
document.querySelectorAll('[data-go]').forEach(function(b){var to=setAt+ +b.dataset.go;b.classList.toggle('no',to<0||to>=n)});
l.textContent='';l.className=per>2?'lots':'';ALL.all.slice(setAt*per,setAt*per+per).forEach(function(a){var e=el('div','who'+(a.id===ALL.now?' now':'')+(a.id===going?' go':'')+(a.id===fail?' fail':'')),w=el('div');e.who=a.id;
w.appendChild(el('b','',clean(a.name,40)));if(a.id===going||a.id===fail)w.appendChild(el('span','',going?'On the way...':'The PC does not answer'));e.appendChild(pic(a));e.appendChild(w);l.appendChild(e);if(drop)fit(w.firstChild,36,30)});$('rAll').classList.toggle('none',!playAll.of.list().length);if(LOOK.rows)LOOK.rows(drop)}
function setFlip(by){if(drop){setAt+=by;drawSet()}}
function setTap(t){if(LOOK.setTap&&LOOK.setTap(t))return;var g=t.closest('[data-go]'),w=t.closest('.who');if(!t.closest('#box')||t.closest('#setX'))settings(false);else if(g)setFlip(+g.dataset.go);else if(w)choose(w.who);
else if(t.closest('#rWho')){drop=!drop;cameUp=now();setAt=Math.floor(ALL.all.indexOf(nameOf(ALL.now))/(ALL.all.length>2?6:2));drawSet()}
else if(t.closest('#rAll'))playAll.start()}
// The new page takes the place of this one. Still here after 12 seconds: nobody did it, and one that comes later is not wanted any more
function choose(id){if(going)return;fail='';if(id===ALL.now){drop=false;return drawSet()}going=id;push({do:'assistant',n:id});clearTimeout(goT);
goT=setTimeout(function(){fail=going;going='';taps=taps.filter(function(t){return t.do!=='assistant'});if(setOn)drawSet()},12000);drawSet()}

// --- the state of the avatar ---
function show(m){cur=m;document.querySelectorAll('.av').forEach(function(a){a.dataset.mood=m});document.body.dataset.mood=m;$('dots').classList.toggle('busy',m!=='resting');
document.querySelectorAll('[data-word]').forEach(function(w){txt(w,WORDS[m])});tip();clearTimeout(moodT);
// a PC that goes away in the middle must not leave the user listening for ever
$('talk').dataset.mood=m;$('talk').classList.toggle('still',m==='resting'||working);
if(m!=='resting')moodT=setTimeout(function(){loud=false;show('resting');settle();if(AV===HOME&&opened){opened=false;if(!front())go(HOME)}},(m==='listening'||m==='speaking')?120000:2400000)}
function tip(){document.querySelectorAll('[data-tip]').forEach(function(t){txt(t,(cur==='resting'||cur==='needsyou')&&waits||TIPS[cur])})}
// aside: she only looks it, and her page does not come in: a session is at work, and nobody speaks
window.mood=function(m,aside){if(MOODS.indexOf(m)<0)return false;if(m!=='resting'&&!aside)curtain();var v=$('v'),quiet=m==='resting'||aside;if(v&&!quiet)v.cmd('hold');if(v&&quiet&&!ques)hush();if(m==='listening'){unpick();away=0}else if(quiet)newN=0;working=!!aside&&m==='thinking';show(m);if(quiet)goOn();if(LOOK.bubble)LOOK.bubble();if(!quiet){clearTimeout(quietT);quietT=0;loud=true;if(!knows&&!covered()){if(settled!==AV){ret=settled;go(AV);opened=true}else go(AV)}}
else{if(knows&&loud&&turnL.length)linger();if(!quietT)quietT=setTimeout(calmed,3000)}settle();talk();return true};
// Three seconds after the last of it she goes back, and the talk with her unless there are requests to look at
function calmed(){quietT=0;if(cur!=='resting'&&!working)return;if(drag){quietT=setTimeout(calmed,500);return}loud=false;if(opened&&!front())leave();settle()}
// --- her scenes, films that acts.js plays over the whole page. One waits up to 20 seconds while something stands in front of her, and is dropped where the user is busy: a video, the user's sessions.
// late: its answer is on its way, and would cut it off: that one comes after the answer ---
var cue=null,pokes=[];
window.scene=function(name,quiet){if(playAll.on()||!window.ACTS||!Object.prototype.hasOwnProperty.call(ACTS,name))return false;cue={name:name,quiet:!!quiet,t:now()};stage();return true};
function stage(){if(!cue)return;var d=cue,a=ACTS[d.name],free=!front()&&!setOn&&!drag&&!$('v')&&x===settled&&(cur==='resting'||working)&&settled!==SES&&settled!==VID&&settled!==AGE&&!(a&&a.late&&now()-d.t<1500);
if(!a)cue=null;else if(free){cue=null;act(d.name,{quiet:d.quiet})}else if(a.quiet||now()-d.t>(a.late?60000:20000)||$('v'))cue=null;else setTimeout(function(){if(cue===d)stage()},300)}
// Also for one that has not begun yet: it must not come up over the page the user just went to
function curtain(){playAll.stop();if(window.actEnd)actEnd();settings(false)}
// A finger on her tickles; five times is too much. again: the user's finger is on that film already
window.poke=function(again){var t=now();pokes=pokes.filter(function(p){return t-p<5000});pokes.push(t);var much=pokes.length>4;if(much)pokes=[];if(much||!again)scene(much?'or':'tickle',!(board&&board.voice))};
window.home=function(){playAll.stop();opened=false;settings(false);hush();loud=false;stayTo=0;show('resting');settle();go(HOME);return true};

// --- Play everything (round.js): her home, the films, and on her own page how she listens, thinks, speaks and asks ---
var calmNow=matchMedia('(prefers-reduced-motion:reduce)').matches,voiced=false;
$('list').insertAdjacentHTML('afterend','<div class="row" id="rAll"><svg viewBox="0 0 24 24"><path d="M6 3.500v17L20.500 12z"/></svg>Play everything</div>');
function alone1(){return!front()&&!setOn&&!$('v')&&!document.hidden&&(cur==='resting'||working)}
function pose(m){document.querySelector('#pAv .av').dataset.mood=m}
playAll.of={
list:function(){var l=[],had={};if(calmNow)return l;function film(){return document.querySelector('.act')}
  for(var k in window.ACTS||{})(function(n,a){var f=(a.src||n).replace(/^.*\/|\.mp4$/g,'');if(had[f])return;had[f]=1;
    l.push({film:f,ms:a.seconds*1000+4000,go:function(){return act(n,{quiet:!(board&&board.voice)})},seen:function(){return!!film()&&film().style.opacity==='1'},over:function(){return!film()},dead:function(){return!film()},off:actEnd})})(k,ACTS[k]);
  if(window.loopNames)loopNames().forEach(function(n){l.push({film:n,ms:60000,go:function(){loopOnce(n)},seen:function(){return loopAt()===1},over:function(){return loopAt()===2},dead:function(){return loopAt()===2},off:function(){loopOnce('')}})});
  if(LOOK.order)l=LOOK.order(l);
  if(VOICE&&AV!==HOME)MOODS.slice(1).forEach(function(m){l.push({film:m,ms:5000,go:function(){if(settled!==AV)go(AV);pose(m)},off:function(){pose(cur)}})});
  // Last the page Agents, once, with made-up numbers
  if(l.length)l.push({film:'agents',ms:ag.demo.ms,go:function(){go(AGE);ag.demo(true)},off:function(){ag.demo(false);if(settled===AGE)go(HOME)}});return l},
before:function(){settings(false);if(!alone1())return 0;if(window.actEnd)actEnd();cue=null;opened=false;stayTo=0;settle();if(settled!==HOME)go(HOME);voiced=!!(board&&board.voice);if(window.loopOnce)loopOnce('');return 500},
// Voice goes off: the night begins. When the user taps the button at night, it is the user's wish
free:function(){return alone1()&&!(voiced&&!(board&&board.voice))},
after:function(tap){if(tap)touched=now();if(window.loopOnce)loopOnce();if(AV!==HOME&&settled===AV||settled===AGE)go(HOME);arm()}};

// --- what is spoken. Long answers turn their own pages, so the letters stay large ---
function fits(el,t,s){el.style.fontSize=s+'px';el.textContent=t;return el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1}
function cut(el,t,s){var out=[];while(t){if(fits(el,t,s)){out.push(t);break}
var lo=1,hi=t.length;while(lo<hi){var mid=(lo+hi+1)>>1;if(fits(el,t.slice(0,mid),s))lo=mid;else hi=mid-1}
var part=t.slice(0,lo),dot=Math.max(part.lastIndexOf('. '),part.lastIndexOf('? '),part.lastIndexOf('! '),part.lastIndexOf('\n')),sp=part.lastIndexOf(' '),end=dot>lo*.55?dot+1:sp>0&&t[lo]!==' '?sp:lo;
if(/[\ud800-\udbff]/.test(t[end-1]))end=Math.max(1,end-1);out.push(t.slice(0,end));t=t.slice(end).trim()}return out}
function turn(i,byHand){if(i<0||i>=parts.length)return;part=i;$('txt').textContent=parts[i];var d=$('segs').children;for(var k=0;k<d.length;k++)d[k].classList.toggle('on',k===i);if(byHand)clearTimeout(turnT)}
function hush(){clearTimeout(sayT);clearTimeout(turnT);if(told){told=null;linger()}$('say').classList.remove('on');if(cur==='speaking')show(working?'thinking':'resting');if(cur==='resting'||working)loud=false;if(!ques&&settled===AV){if(opened)leave();else go(AV)}settle();talk();goOn();live()}
// n: the number of the request it is about
window.say=function(you,text,seconds,voice,n){text=clean(text,6000);you=clean(you,200);if(!text)return false;curtain();if(!ques)letHoldGo();if($('v'))$('v').cmd('hold');seconds=+seconds>0?Math.min(+seconds,600):12;
clearTimeout(sayT);clearTimeout(turnT);if(!told||told.you!==you)unpick();told={you:you,text:text,n:+n>0?+n:0,speak:voice>0?+voice:Math.max(4,Math.min(seconds-3,text.length/13))};done=null;
if(!knows)sayAlone();sayT=setTimeout(hush,seconds*1000);if(!ques)show('speaking');settle();talk();live();return true};
// Without turns() there are no beads: the words alone, over the whole page
function sayAlone(){var text=told.text,t=$('txt'),s=78;txt('you',told.you?'You: '+told.you:'Claude');$('say').classList.add('on');
while(s>40&&!fits(t,text,s))s-=s>56?6:4;parts=fits(t,text,s)?[text]:cut(t,text,s);
var bar=$('segs');bar.textContent='';if(parts.length>1)parts.forEach(function(){bar.appendChild(document.createElement('i'))});turn(0);
var n=0,all=text.length,speak=told.speak;
(function next(){if(n>=parts.length-1)return;turnT=setTimeout(function(){n++;turn(n);next()},parts[n].length/all*speak*1000)})()}
// With the question's id the user can answer it with a finger too
window.confirm=function(text,id){
if(text==null){clearTimeout(askT);if(ques)letHoldGo();ques=null;$('taps').textContent='';$('ask').classList.remove('on');if(cur==='needsyou')show(told?'speaking':'resting');if(knows&&turnL.length&&now()>stayTo)linger();if(opened&&!front())leave();settle();talk();goOn();live();return true}
text=clean(text,6000);if(!text)return false;curtain();clearTimeout(askT);if($('v'))$('v').cmd('hold');
if(!ques||ques.id!==id||ques.text!==text){if(!ques||ques.id!==id){cameUp=now();letHoldGo();unpick()}ques={text:text,id:id}}done=null;
if(!knows)askAlone();show('needsyou');settle();talk();live();askT=setTimeout(function(){confirm(null)},300000);return true};
function askAlone(){var text=ques.text,id=ques.id,a=$('ask'),was=$('taps').firstChild,q=$('q'),s=62,whole;a.classList.add('on');a.classList.toggle('tap',!!id);
while(s>(22)&&!fits(q,text,s))s-=s>40?4:2;whole=fits(q,text,s);
// A Yes only under the whole question. A longer one the user hears to its end, and then says it
if(!was||was.n!==id){$('taps').textContent='';if(id)(whole?['yes','no']:['no']).forEach(function(k){$('taps').appendChild(button(k,'',id))})}
if(!whole)q.textContent=cut(q,text,s)[0].slice(0,-2)+'\u2026'}

// --- the talk: every request has a number and is a bead. Far right a session has it; back beside her there is news, the newest next to her,
// and question and answer stand over it. say() and confirm() bring what is spoken and asked, turns() which requests there are ---
var SLOT=[295,445,592,740,878],BEAD={listen:'Listening',heard:'Heard',work:'Working',wait:'Waits',speak:'Speaking',done:'Answered',ask:'Your yes?',late:'Not sent',unclear:'Not clear',failed:'Failed',no:'Not done',more:'more'},AWAY={work:1,wait:1};
var OWN={wait:'That session is busy. This goes in next.',late:'I heard this too late, so I did not send it.',unclear:'I did not understand this, so I sent nothing.',failed:'That did not work.',no:'Okay, I left it alone.'};

function unpick(){picked='';moreAt=0;clearTimeout(pickT)}
// It stays for three minutes after the last word, as long as there are requests. Not over a video, nor over a page the user asked for
function linger(){if(away||$('v'))return;stayTo=now()+180000;clearTimeout(stayT);stayT=setTimeout(settle,180030)}
// The one place where the talk comes and goes. When it goes, the user's words go
function settle(){var up=knows&&(front()||loud||!$('v')&&now()<stayTo&&turnL.length>0);if(!talkOn&&now()>away)away=0;if(up===talkOn)return;talkOn=up;cameUp=now();letHoldGo();$('talk').classList.toggle('on',up);
if(up){if(x!==settled)put(settled,0);talk()}else{unpick();litK=leafSig=footSig='';beads=[];$('talk').querySelectorAll('.bd').forEach(function(e){e.remove()});['tAsk','tAns','tFoot'].forEach(function(i){$(i).textContent=''});arm()}live()}
window.turns=function(l){if(!Array.isArray(l))return false;
if(!knows){knows=true;clearTimeout(turnT);['say','ask'].forEach(function(i){$(i).classList.remove('on')});['you','txt','q','taps'].forEach(function(i){$(i).textContent=''})}
turnL=l.filter(function(t){return t&&isFinite(t.n)&&+t.n>0}).slice(-6).map(function(t){return{n:+t.n,you:clean(t.you,200)||clean(t.word,20),text:clean(t.text,6000),check:t.check==null?null:String(t.check),
s:t.state==='speaking'?'done':t.state!=='more'&&Object.prototype.hasOwnProperty.call(BEAD,t.state)?t.state:'heard',now:t.state==='speaking'}});
// The PC says it again every half minute. When it does not, nobody knows any more what became of them
clearTimeout(goneT2);if(turnL.length)goneT2=setTimeout(function(){turns([])},90000);else if(!front()&&!loud)stayTo=0;settle();if(drag)talkDue=true;else talk();return true};
// The beads as they stand: the user's requests, and what is happening now
function model(){var L=turnL.map(function(t){return{k:String(t.n),n:t.n,you:t.you,text:t.text,s:t.s,check:t.check,now:t.now}}),top=L.reduce(function(a,b){return Math.max(a,b.n)},0),cur1=null;
function last(f){for(var i=L.length-1;i>=0;i--)if(f(L[i]))return L[i]}
function add(b){L.push(b);return b}
if(done)L.forEach(function(b){if(b.check===done.id&&b.s==='ask'){b.s=done.what==='yes'?'work':'no';b.text=''}});
if(newN&&newN<=top)newN=0;
if(cur==='listening'){newN=newN||top+1;cur1=add({k:String(newN),n:newN,you:'Go on, I am listening',s:'listen',soon:true})}
else if(newN&&!front())cur1=add({k:String(newN),n:newN,you:'One moment',s:'heard',soon:true});
if(told){var b=told.n?last(function(b){return b.n===told.n})||add({k:String(told.n),n:told.n}):last(function(b){return b.now})||told.you&&last(function(b){return b.you&&told.you.indexOf(b.you.replace(/\u2026$/,''))===0});
if(!b)b=add(told.you?{k:String(newN||top+1),n:newN||top+1}:{k:'say',n:''});b.you=b.you||told.you;if(b.s!=='late'&&b.s!=='unclear')b.s=cur==='speaking'?'speak':'done';b.text=told.text;b.aloud=true;if(cur!=='listening')cur1=b}
if(ques){var q=ques.id&&last(function(b){return b.check===String(ques.id)})||last(function(b){return b.s==='ask'&&!b.check})||add({k:'ask',n:'?',you:''});q.s='ask';q.text=ques.text;q.mine=true;q.aloud=false;cur1=q}
return{L:L,now:cur1}}
// Five places. More than that: the oldest answered ones go into "+2"
function place(){var m=model(),L=m.L,lit=null,show=L,rest=0;function has(k){return L.filter(function(b){return b.k===k})[0]}
lit=picked&&has(picked)||m.now||has(litK)||L[L.length-1]||null;if(!lit){beads=[];return null}litK=lit.k;
if(L.length>5){var must=L.filter(function(b){return b===lit||b===m.now}),z=L.filter(function(b){return must.indexOf(b)<0}).map(function(b,i){return[b.s==='done'||b.s==='no'?0:1,i,b]}).sort(function(a,b){return b[0]-a[0]||b[1]-a[1]}).map(function(a){return a[2]}),
i=moreAt*(4-must.length)%z.length,o=must.concat(z.slice(i),z.slice(0,i));show=o.slice(0,4);rest=o.length-4}
function by(a,b){return(b===lit)-(a===lit)||(+b.n||99)-(+a.n||99)}
var near=show.filter(function(b){return!AWAY[b.s]}).sort(by),far=show.filter(function(b){return AWAY[b.s]}).sort(by);
near.forEach(function(b,i){b.x=SLOT[i]});far.forEach(function(b,i){b.x=SLOT[4-i]});beads=near.concat(far);if(rest)beads.push({k:'more',n:'+'+rest,s:'more',x:SLOT[near.length]});return lit}
function talk(){talkDue=false;if(!talkOn)return;var lit=place(),box=$('talk'),keep={};$('bubble').style.display=$('tail').style.display=lit?'':'none';if(lit)leaves(lit);
beads.forEach(function(b){keep[b.k]=1;var e=[].filter.call(box.querySelectorAll('.bd'),function(e){return e.who===b.k})[0],fresh1=!e;
if(fresh1){e=el('div','bd');e.who=b.k;var d=el('div');d.appendChild(el('b'));d.appendChild(el('span'));e.appendChild(d);e.style.transform='translateX(190px) scale(.2)';box.appendChild(e);void e.offsetWidth}
e.className='bd '+look1(b.s)+(b===lit?' lit':'');txt(e.firstChild.firstChild,b.n);txt(e.firstChild.lastChild,BEAD[b.s]);e.style.transform='translateX('+b.x+'px)'});
box.querySelectorAll('.bd').forEach(function(e){if(!keep[e.who])e.remove()})}
function look1(s){return s==='no'?'no2':s}
// The words in the bubble. What does not fit has pages: the voice turns them, or the user's finger, and those of a question end with its Yes
var LH=1.2,INNER=250;
function room(s,h){var a=$('tAns');a.style.height=Math.floor(h/(s*LH))*s*LH+8+'px';return a}
function leaves(b){var a=$('tAns'),q=$('tAsk'),box=$('bubble'),src=b.mine?ques:b.aloud?told:turnL.filter(function(t){return String(t.n)===b.k})[0]||{};
var text=b.text||OWN[b.s]||'',you=b.you||(b.mine?'Claude asks':b.aloud?'Claude':''),late=b.s==='late'&&!!turnL.filter(function(t){return t.n===b.n&&t.s==='late'}).length,tall=late||!!b.mine;
var IN=INNER;
var sig=JSON.stringify([IN,b.k,b.s==='speak'?'done':b.s,you,text,!!b.mine,!!b.aloud,late,b.mine&&ques.id]);
// soon: there are no words of the user's yet, only that it listens
var soon=b.soon&&!text?' soon':'';box.className=look1(b.s)+(text?'':' only')+soon;$('tail').className=look1(b.s)+soon;$('tail').style.transform='translateX('+b.x+'px)';
var other=sig!==leafSig;if(other){leafSig=sig;footSig='';q.style.cssText='';a.style.cssText='';a.textContent='';q.textContent='';if(AWAY[b.s]&&b.n)q.appendChild(el('b','',b.n+'\u2002'));q.appendChild(document.createTextNode(you));
if(!text){var s=58;q.style.webkitLineClamp=9;do{q.style.fontSize=(s-=2)+'px'}while(s>40&&q.scrollHeight>IN);q.style.webkitLineClamp=Math.max(1,Math.floor(IN/(s*1.18)));leafs=['']}
else{var foot=tall?82:b.aloud||b.s==='ask'||b.s==='unclear'?44:0,sizes=[64,56,48,44,40],least=sizes[sizes.length-1],ok=0;
for(var pass=0;pass<2&&!ok;pass++){if(pass){if(!foot)foot=44}for(var c=2;c>0&&!ok;c--){q.style.webkitLineClamp=c;var h=IN-foot-q.offsetHeight-4;for(var i=0;i<sizes.length&&!ok;i++)if(h>=sizes[i]*LH&&fits(room(sizes[i],h),text,sizes[i]))ok=sizes[i]}}
leafs=ok?[text]:cut(room(least,IN-foot-q.offsetHeight-4),text,least)}
a.dataset.at=''}
// The PC sends its list anew every half minute: the user stays on the page the user reads. The same words spoken again begin again
if(leafOf!==src){if(src.sig!==sig){src.sig=sig;src.at=other||b.aloud?0:leafOf.at}leafOf=src;if(b.aloud)turning()}
var at1=src.at;if(a.dataset.at!==String(at1)){a.dataset.at=at1;a.textContent=leafs[at1];a.classList.remove('in');void a.offsetWidth;a.classList.add('in')}
feet(b,at1,leafs.length,late,tall)}
function feet(b,i,n,late,tall){var f=$('tFoot'),sig=[b.k,b.s,i,n,late,!!b.aloud,!!b.mine,b.mine&&ques.id,!!ques].join('|'),o=[],of=n>1?(i+1)+' of '+n:'';if(sig===footSig)return;footSig=sig;if(hold&&hold.b.closest('#tFoot'))letHoldGo();
// A Yes only at the end of the whole question, and only for the one that is open now
if(b.mine){if(i<n-1)o.push(button('next','',''));else if(ques.id)o.push(button('yes','',ques.id));if(ques.id)o.push(button('no','',ques.id));if(i<n-1)o.push(el('span','',of+(ques.id?', Yes at the end':'')));else if(n>1)o.push(button('first','',''));else o.push(el('span','',ques.id?'or say "{{wake}}, yes"':'Say "{{wake}}, yes" or "{{wake}}, no"'))}
else if(late){o.push(button('resend','',b.n));o.push(el('span','','Or say it again'))}
else if(b.s==='speak'){var s=el('span','stop2'),r=el('span','bars');[1,2,3].forEach(function(){r.appendChild(el('i'))});s.appendChild(r);s.appendChild(document.createTextNode('Tap to stop'));o.push(s)}
else if(b.s==='ask')o.push(el('span','',ques?'Another question is open now':'This question is not open now'));
else if(b.s==='unclear'||b.s==='late')o.push(el('span','','Say "{{wake}}", then again'));
if(of&&!b.mine)o.push(el('span','right',b.aloud||late?of:'Tap for more, '+of));
f.textContent='';f.className=tall?'':'low';o.forEach(function(e){f.appendChild(e)})}
function leaf(by,round){var n=leafs.length,s=leafOf;if(!s||n<2)return;var to=round?(s.at+by)%n:Math.max(0,Math.min(n-1,s.at+by));if(to===s.at)return;clearTimeout(turnT);s.at=to;if(ques===s)cameUp=now();if(!front())linger();talk()}
// As fast as the voice goes
function turning(){clearTimeout(turnT);var s=told,l=leafs;if(!s||s.at>=l.length-1)return;turnT=setTimeout(function(){if(told!==s||leafOf!==s)return;s.at++;talk();turning()},l[s.at].length/s.text.length*s.speak*1000)}
// Yes or No on the screen: the question goes at once, and its bead shows it before the PC does
function answered(what){done={id:String(ques.id),what:what};confirm(null)}
function talkTap(g,dx){if(g.way==='x'){if(Math.abs(dx)<=60)return;if(front())leaf(dx<0?1:-1);else if(!loud){stayTo=0;settle()}return}
if(g.way||g.dead||!g.el.isConnected)return;var b=g.el.closest('.bd');
if(b){if(b.who==='more')moreAt++;else{picked=b.who;clearTimeout(pickT);if(front()||loud)pickT=setTimeout(function(){picked='';talk()},8000)}linger();return talk()}
if(g.el.closest('#bubble')&&leafs.length>1&&leafOf!==told&&leafOf!==ques)return leaf(1,true);
if(told&&!ques){push({do:'hush'});hush()}}

// --- the numbers ---
var KEYS=['sprintDay','hoursLeft','openTasks','myPrs','reviews','nextMeeting','waiting','usage','from','at'];
window.numbers=function(n){var v={};KEYS.forEach(function(k){var t=n&&n[k];v[k]=t==null?'':clean(t,12)});      // '' is a number that nobody gives: the look closes the gap
var d=/^(\d+) of (\d+)$/.exec(v.sprintDay),m=/^(\d+:\d\d) ([AP]M)$/.exec(v.nextMeeting),u=/^([\d.]+)%$/.exec(v.usage);
v.day=d?+d[1]:null;v.days=d?Math.max(1,Math.min(15,+d[2])):null;v.time=m?m[1]:null;v.half=m?m[2]:'';v.none=v.nextMeeting==='none left';v.used=u?Math.min(100,+u[1]):null;v.needs=/^[1-9]\d*$/.test(v.waiting);v.video=!!(n&&n.video);
document.querySelectorAll('[data-n]').forEach(function(e){txt(e,v[e.dataset.n])});document.body.classList.toggle('needs',v.needs);waits=v.needs?v.waiting+(v.waiting==='1'?' session waits':' sessions wait'):'';tip();
stamp=n&&n.video?'New video.'+(VOICE?' Say "{{wake}}, play the video".':''):v.at?'Updated '+v.at+'.'+(v.from?' Your day from '+v.from+'.':''):'';numT=Date.now();
// The Show's own clock runs on UTC: the PC sends its minutes ahead of UTC
if(n&&isFinite(n.offset))shift=(+n.offset+new Date().getTimezoneOffset())*60000;LOOK.numbers(v,txt,fit,$);tick();when('shelf',drawShelf);return true};
function fresh(){var old=Date.now()-numT>70*60000,e=$('stamp');if(LOOK.old!==old){LOOK.old=old;if(LOOK.bubble)LOOK.bubble()}if(e){txt(e,old?'Old numbers. '+stamp:stamp);fit(e,20,13);e.classList.toggle('old',old)}}
function tick(){fresh();LOOK.tick(new Date(Date.now()+shift),txt,$);
// "12 min" becomes 13, and a hold on a video lasts as long as what it waits for
if(board){when('list',fresher);if(one)drawOne()}var v=$('v');if(v&&v.state()==='held'&&(front()||cur!=='resting'&&!working))v.cmd('hold')}setInterval(tick,15000);
document.addEventListener('contextmenu',function(e){e.preventDefault()});
show('resting');numbers({});videos([]);firstList();tick();go(HOME);track.style.transition='none';
})();
