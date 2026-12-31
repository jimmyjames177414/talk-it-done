/* The page "Agents": how many agents run on the PC now. A session is a line that comes in from the left; for each agent a strand leaves it, with a small knot that has its own slow life, and runs
   back into it when the agent is done: one becomes many, and many become one again. The same drawing for both assistants; screen.mjs puts this file into each page.
   agentsPage(host, o) draws into host, 960 x 454. o: front(): 0 the user is elsewhere, 1 something covers the page or it moves, 2 it is seen. clean(text, most). Colours: fg, soft, warn, waits, done,
   and what is not given comes from the page's own --fg, --soft and --warn. up: so many px higher, where something stands below. What comes back:
   set(d): what agents.mjs says, or only its two numbers, or null: nobody knows, and then no number stands there. wake(): look whether the user is here. demo(on): made-up numbers, from one to many and back, demo.ms long. info(): for the tests.
   It draws on a canvas as large as the strands and no larger; all words are elements. Nothing is drawn while nothing moves or while the user does not see it, and when the user leaves, the words go */
function agentsPage(host,o){
const W=960,SPLIT=150,END=508,TOP=8,FAST=50,SLOW=100,TAU=Math.PI*2,up=o.up||0,LOW=272-up,MID=(TOP+LOW)/2,CW=520,CH=288-up,calm=matchMedia('(prefers-reduced-motion:reduce)').matches,now=()=>performance.now(),doc=document;
const el=(c,p)=>{const e=doc.createElement('div');e.className=c;(p||host).appendChild(e);return e},put=(e,t)=>{if(e.textContent!==t)e.textContent=t},mix=(a,b,f)=>a+(b-a)*f,ez=x=>{x=x<0?0:x>1?1:x;return x*x*(3-2*x)};
if(!doc.getElementById('agCss')){const s=doc.createElement('style');s.id='agCss';s.textContent=`.ag,.ag *{box-sizing:border-box}.ag{position:absolute;left:0;top:0;width:960px;height:454px;overflow:hidden;color:var(--ag);pointer-events:none}
.ag .agN{position:absolute;top:8px;height:92px;line-height:92px;font-size:40px;white-space:nowrap;color:var(--agsoft);display:flex;align-items:baseline;gap:14px}.ag .agN b{font-size:88px;font-weight:500;color:var(--ag);order:0}.ag .agL{left:24px}.ag .agR{right:112px}
.ag .agS{position:absolute;left:24px;width:912px;height:44px;line-height:44px;font-size:32px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ag .agS.need{color:var(--agwarn);font-weight:600}
.ag .agT{position:absolute;left:${END+16}px;top:100px;width:${W-END-28}px;height:42px;margin-top:-21px;line-height:42px;font-size:30px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .4s}.ag .agT.on{opacity:1}@media (prefers-reduced-motion:reduce){.ag .agT{transition:none}}`;doc.head.appendChild(s)}
host.classList.add('ag');const cv=doc.createElement('canvas');host.appendChild(cv);cv.style.cssText='position:absolute;left:0;top:100px';cv.width=CW;cv.height=CH;const c=cv.getContext('2d');
const n1=el('agN agL'),about=el('',n1),big=n1.appendChild(doc.createElement('b')),w1=el('',n1),n2=el('agN agR'),big2=n2.appendChild(doc.createElement('b')),w2=el('',n2),says=el('agS');says.style.top=383-up+'px';
let C=null,A=[],S=[],quiet=1,step=0,every=1,wide=false,held=false,T=0,last=0,timer=0,came=0,got=-1e9,data=null,real,demoT=0,frames=0,cost=0,dirty=true,moving=false,gone=0,shown='';
function colours(){const s=getComputedStyle(doc.documentElement),v=(k,d)=>s.getPropertyValue(k).trim()||d,m={fg:o.fg||v('--fg','#fff'),soft:o.soft||v('--soft','#bdbdbd'),warn:o.warn||v('--warn','#ffa43a'),waits:o.waits||'#5cc8ff',done:o.done||'#6fe39b'};host.style.setProperty('--ag',m.fg);host.style.setProperty('--agsoft',m.soft);host.style.setProperty('--agwarn',m.warn);return m}
const of=(a,q)=>a.find(x=>x.id===q),seed=id=>{let h=7;for(const k of id)h=(h*31+k.charCodeAt(0))%9973;return h*7919%9973/9973},hue=s=>s==='waits'?C.waits:s==='still'?C.soft:C.fg;
// The two numbers and the sentence
function words(){const d=data,k=d&&Number.isFinite(d.agents)?d:null,line=d&&d.says!=null?o.clean(d.says,90):k?'':d===null&&got>0?'The PC does not answer':'Looking...';
 put(about,k&&k.about?'about':'');about.style.display=k&&k.about?'':'none';n1.style.display=n2.style.display=k?'':'none';put(big,k?String(k.agents):'');put(w1,k&&k.agents===1?'agent':'agents');put(big2,k?String(k.sessions):'');put(w2,k&&k.sessions===1?'session':'sessions');
 says.classList.toggle('need',!!(d&&d.list&&d.list.some(s=>s.state==='needs')));if(line!==shown||says.textContent!==line){shown=line;put(says,line);let z=32;says.style.fontSize='32px';while(says.scrollWidth>says.clientWidth&&z>28)says.style.fontSize=--z+'px'}}
function list(L){const a={},s={};
 L.forEach((x,i)=>{let q=of(S,x.id);if(!q)S.push(q={id:x.id,v:S.length||A.length?0:1,y:MID,w:0,glow:0,free:1});s[x.id]=1;q.state=x.state;q.i=i;q.gone=false;
  x.agents.forEach(y=>{a[y.id]=1;let g=of(A,y.id);if(!g){A.push(g={id:y.id,v:0,r:seed(y.id),phase:0,kn:1,lit:0});g.lab=el('agT');g.lab.style.transform='translateY('+MID+'px)'}g.state=y.state;g.min=y.minutes;g.s=q;g.back=false;put(g.lab,o.clean(y.task,60));g.lab.style.color=y.state==='works'?'':hue(y.state)})});
 A.forEach(g=>{if(!a[g.id]&&!g.back){g.back=true;g.lab.style.color=C.done}});S.forEach(q=>{if(!s[q.id])q.gone=true});
 // when the last ones go, the strands stay where they are until they have run back
 held=!Object.keys(a).length&&A.length>0;if(!held)place();dirty=true}
// Where everything belongs: the strands share the height, with a gap between two sessions; sessions without agents are short lines below, or long ones when there are no agents at all
function place(){const on=S.filter(q=>!q.gone).sort((a,b)=>a.i-b.i),live=A.filter(g=>!g.back);on.forEach(q=>{q.a=live.filter(g=>g.s===q);q.n=q.a.length});const main=on.filter(q=>q.n),idle=on.filter(q=>!q.n),gaps=Math.max(0,main.length-1),n=live.length;
 step=n?Math.min(40,(LOW-TOP)/(n+gaps*.8)):0;wide=n>8;every=n<=8&&step>=33?1:Math.ceil(35/step);let y=MID-(n+gaps*.8-1)*step/2,k=0;
 main.forEach(q=>{const y0=y;q.a.forEach((g,i)=>{g.ty=y;g.k=k++;g.i=i;if(g.y===undefined)g.y=q.y;y+=step});q.ty=main.length>1?(y0+y-step)/2:MID;y+=step*.8});
 quiet=n||on.some(q=>q.state!=='rests')?0:1;const under=main.length?main[main.length-1].ty+16:0,gap=Math.min(17,(LOW+4-under)/Math.max(1,idle.length));
 idle.forEach((q,i)=>{q.ty=main.length?LOW+4-(idle.length-1-i)*gap:quiet?MID:MID+(i-(idle.length-1)/2)*Math.min(56,220/idle.length)});S.big=main.length;S.quiet=S.quiet||0}
// -> true while something is on its way to its place, which is drawn faster
function motion(dt){let far=false;const f=calm?1:1-Math.exp(-dt*3.2),to=(q,k,v,g)=>{const d=v-q[k];if(Math.abs(d)<(k==='y'?.3:.01))q[k]=v;else{q[k]+=d*(g||f);far=true}};
 const turn=every>1?Math.floor(T/6)%every:0;
 A=A.filter(g=>{to(g,'y',g.ty===undefined?g.s.y:g.ty);to(g,'kn',g.state==='still'?0:1);g.phase+=calm?0:dt*(g.state==='works'?.55:g.state==='waits'?.12:0);const lit=!g.back&&(every<2||g.k%every===turn);to(g,'lit',lit||g.back&&every<2?1:0,calm?1:.2);
  if(g.back){far=true;g.v-=calm?1:dt/2.4;if(g.v<=0){g.s.glow=calm?0:1;g.lab.remove();return false}}else if(g.v<1){far=true;g.v=calm?1:Math.min(1,g.v+dt/1.9)}
  g.lab.classList.toggle('on',(lit||g.back&&every<2)&&g.v>.6);const t='translateY('+g.y.toFixed(1)+'px)';if(g.at!==t)g.lab.style.transform=g.at=t;return true});
 S=Object.assign(S.filter(q=>{to(q,'y',q.ty===undefined?MID:q.ty);to(q,'w',q.n||0);to(q,'free',q.n||A.some(g=>g.s===q)?0:1,calm?1:f*.6);if(q.glow>0){far=true;q.glow=Math.max(0,q.glow-dt/1.6)}if(q.gone||q.v<1){far=true;q.v+=calm?(q.gone?-1:1):q.gone?-dt:dt}q.v=Math.min(1,q.v);return!(q.gone&&q.v<=0&&!A.some(g=>g.s===q))}),{big:S.big,quiet:S.quiet||0});
 if(held&&!A.length){held=false;place();far=true}const z={q:S.quiet};to(z,'q',quiet&&!A.length?1:0);S.quiet=z.q;return far}
const bz=(p,u)=>{const m=1-u,a=m*m*m,b=3*m*m*u,d=3*m*u*u,e=u*u*u;return[a*p[0]+b*p[2]+d*p[4]+e*p[6],a*p[1]+b*p[3]+d*p[5]+e*p[7]]};
function part(p,u){const l=(i,j)=>[mix(p[i],p[j],u),mix(p[i+1],p[j+1],u)],a=l(0,2),b=l(2,4),d=l(4,6),e=[mix(a[0],b[0],u),mix(a[1],b[1],u)],f=[mix(b[0],d[0],u),mix(b[1],d[1],u)];c.bezierCurveTo(a[0],a[1],e[0],e[1],mix(e[0],f[0],u),mix(e[1],f[1],u))}
function dot(x,y,r,col,al){c.fillStyle=col;c.globalAlpha=al*.22;c.beginPath();c.arc(x,y,r*2.6,0,TAU);c.fill();c.globalAlpha=al;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}
// A line that crosses itself, closed and round; it opens to a plain ring when it stands still
function knot(x,y,r,g){const m=wide?16:24,X=[],Y=[];for(let i=0;i<m;i++){const a=i/m*TAU,q=r*mix(.8,.62+.5*Math.cos(3*a+g.phase*1.7),g.kn),b=a*mix(1,2,g.kn)+g.r*6+g.phase;X.push(x+q*Math.cos(b));Y.push(y+q*Math.sin(b))}
 c.beginPath();c.moveTo((X[m-1]+X[0])/2,(Y[m-1]+Y[0])/2);for(let i=0;i<m;i++){const j=(i+1)%m;c.quadraticCurveTo(X[i],Y[i],(X[i]+X[j])/2,(Y[i]+Y[j])/2)}c.stroke()}
const line=(y,len,a)=>{c.beginPath();c.moveTo(-4,y);c.bezierCurveTo(len*.33,y-a,len*.66,y+a,len,y);c.stroke()};
function draw(){const any=A.length>0,long=S.some(q=>q.free>.01)&&!any||!S.length;if(cv.width!==(long?W:CW))cv.width=long?W:CW;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,cv.width,CH);c.lineCap=c.lineJoin='round';
 // nobody works: one line, with a small loop in it
 const z=S.quiet;if(z>.01||!S.length){c.globalAlpha=1;c.strokeStyle=C.fg;c.lineWidth=4;const m=W/2,h=y=>MID-y*z;c.beginPath();c.moveTo(-4,MID);c.quadraticCurveTo(m-200,h(-9),m-44,h(0));c.bezierCurveTo(m-4,h(3),m+36,h(18),m+25,h(42));c.bezierCurveTo(m+17,h(60),m-17,h(60),m-25,h(42));c.bezierCurveTo(m-36,h(18),m+4,h(3),m+44,h(0));c.quadraticCurveTo(m+200,h(-9),W+4,MID);c.stroke()}
 S.forEach(q=>{const need=q.state==='needs',short=S.big&&!q.n&&q.free>.5,len=mix(SPLIT,S.big?118:W+4,q.free)*ez(q.v),wave=calm?0:(q.state==='works'?3.5:0)*Math.sin(T*.5+q.i)*(q.free>.5&&!S.big?3:1),y=q.y;c.globalAlpha=(short&&!need?.5:q.n&&!need?q.free:1)*(1-z);c.strokeStyle=need?C.warn:C.fg;c.lineWidth=short?3:4;line(y,len,wave);
  if(short){c.beginPath();c.arc(len+6,y,6,0,TAU);c.stroke()}
  if(need){const x=short?60:74,h=short?9:15;c.lineWidth=5;c.beginPath();for(let i=0;i<=24;i++){const a=i/24*TAU;c[i?'lineTo':'moveTo'](x+30*Math.sin(a),y-h*Math.sin(2*a+.3))}c.stroke()}
  if(q.glow>0)dot(SPLIT,y,7+5*q.glow,C.done,q.glow)});
 A.forEach(g=>{const q=g.s,u=ez(g.v),n=Math.max(1,q.w),off=((g.i||0)-(n-1)/2)*Math.min(2.2,26/n),y0=q.y+off,sway=calm||g.state==='still'?0:5*Math.sin(g.phase*.6+g.r*9),p=[SPLIT,y0,SPLIT+130,y0+sway*.3,SPLIT+120,g.y-sway,END,g.y],col=g.back?C.done:hue(g.state),al=every>1?mix(.5,1,g.lit):1;
  c.globalAlpha=al*Math.min(1,u*4);c.strokeStyle=col;c.lineWidth=wide?2.4:3.2;if(g.state==='still'&&!g.back)c.setLineDash([3,11]);c.beginPath();c.moveTo(-4,y0);c.lineTo(SPLIT,y0);part(p,u);c.stroke();c.setLineDash([]);
  // the older it is, the further along its knot; what lies under the knot is taken out, whatever stands behind the page
  const at=mix(.7,.9,1-Math.exp(-(g.min||0)/40))+(wide?(g.k%3-1)*.06:0),k=bz(p,Math.min(at,.95)*u),r=Math.min(13,Math.max(7,step*.42))*Math.min(1,u*2);
  c.globalAlpha=1;c.globalCompositeOperation='destination-out';c.beginPath();c.arc(k[0],k[1],r*.8,0,TAU);c.fill();c.globalCompositeOperation='source-over';c.globalAlpha=al;c.lineWidth=wide?2:2.6;knot(k[0],k[1],r,g);
  if(g.back||g.v<1){const e=bz(p,u);dot(e[0],e[1],g.back?5:4,col,1)}else if(g.state==='works'&&!calm){const w=(g.phase/3.85+g.r*5)%1.8;if(w<1){const e=bz(p,w);dot(e[0],e[1],3,C.fg,Math.sin(w*Math.PI)*mix(.6,1,g.lit))}}});c.globalAlpha=1}
// One picture, if there is anything new to see. -> how long until the next one
function frame(){const t=now(),dt=last?Math.min(.12,(t-last)/1000):0;last=t;T+=dt;const far=motion(dt),alive=!calm&&(A.some(g=>g.state!=='still')||S.some(q=>q.state==='works'&&!q.gone&&!q.n));moving=far||alive;
 if(moving||dirty||every>1&&A.length&&frame.turn!==Math.floor(T/6)){dirty=false;frame.turn=Math.floor(T/6);draw();frames++;cost+=now()-t}return far?FAST:alive?A.some(g=>g.state==='works')||!A.length?SLOW:200:500}
function clear(){A.forEach(g=>g.lab.remove());A=[];S=[];quiet=1;held=false;step=0;every=1;dirty=true;if(data)data={agents:data.agents,sessions:data.sessions,about:data.about};words()}
function front(){const f=o.front();return f===2&&doc.hidden?1:f}
function tick(){timer=0;const f=front(),t=now();if(!f){came=0;last=0;if(!gone)gone=setTimeout(()=>{gone=0;if(!front()&&!demoT)clear()},400);return}
 if(gone){clearTimeout(gone);gone=0}if(!came){came=t;C=colours();if(t-got>180000&&data){data=undefined;words()}if(f===2&&!demoT){frame();timer=setTimeout(tick,320);return}}         // the page is still coming in
 if(demoT)story();else if(data!==null&&t-Math.max(got,came)>45000){got=Math.max(got,1);clear();data=null;words()}
 if(f===2)timer=setTimeout(()=>requestAnimationFrame(tick),frame()-6);else{last=0;timer=setTimeout(tick,500)}}
const wake=()=>{if(!timer)tick()};
function set(d){if(demoT){real=d;return true}const ok=d&&Number.isFinite(d.agents)&&Number.isFinite(d.sessions);if(!C)C=colours();if(ok)got=now();
 if(!ok){clear();data=null;got=Math.max(got,1)}else{const all=front()&&Array.isArray(d.list);data=all?d:{agents:d.agents,sessions:d.sessions,about:!!d.about};if(all)list(d.list.filter(s=>s&&s.id&&Array.isArray(s.agents)))}words();
 if(front())wake();return true}
// Made-up numbers for Play everything
const DO=['Make two short films','Review the weather page','Test the new voices','A small town at night','Read about old radios','Draw ten pictures','Check every page','Plan the next step','Look for a bug','Build a small game'];
const PLAY=[[0,1,'one begins.'],[2500,5,'it sends for four more.'],[6000,12,'and they become many.'],[10000,24,'twenty-four at once.'],[14500,6,'one waits for a command.',1],[18000,1,'only one is left.'],[20500,0,'and all is quiet again.']],LONG=23500;let stage=-1;
function story(){const t=now()-demoT;let i=stage;while(i<PLAY.length-1&&t>=PLAY[i+1][0])i++;if(i===stage)return;stage=i;const [,n,text,waits]=PLAY[i],two=n>9;const L=[0,1].map(s=>({id:'demo'+s,state:n?'works':'rests',agents:[]})).slice(0,two||S.length>1?2:1);
 for(let k=0;k<n;k++)L[two&&k%3===2?1:0].agents.push({id:'made'+(two&&k%3===2?'b':'a')+k,task:DO[k%DO.length],minutes:3+k*4%50,state:waits&&k===1?'waits':'works'});data={agents:n,sessions:L.length,says:'An example: '+text,list:L};list(L);words()}
function demo(on){if(on){real=data;clear();stage=-1;demoT=now()||1;wake()}else if(demoT){const r=real;demoT=0;clear();if(r)set(r);else{data=r;words()}}}
demo.ms=LONG;words();
return{set,wake,demo,info:()=>({agents:big.textContent,sessions:big2.textContent,about:about.textContent==='about'&&about.style.display!=='none',says:says.textContent,drawn:A.length,lines:S.length,tasks:[...host.querySelectorAll('.agT.on')].map(e=>e.textContent),kept:host.querySelectorAll('.agT').length,frames,ms:cost/Math.max(1,frames),moving,demo:!!demoT})};
}
