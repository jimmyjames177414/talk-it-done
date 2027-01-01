/* A question with choices, over the whole page of a Show: big buttons, in the look of the assistant who is there. It comes for a session that is open in full, and by itself for the minute after
   the question was read out. So a page that rests never shows it. Only in "Acts without a yes", and without buttons for a question that is not answered here: the PC decides that
   (service/src/answering.mjs), and looks again at each tap. Nor for one that does not fit with every word, choice and number: nobody taps on what the user cannot read. In the browser the field below the page has it instead (ask.js).
   Of the page it uses window.sessions, window.mood, window.hearing.push and window.oneNow(keep): the session that is open in full and seen. Put in after hold.js */
(function(){
var HERE='This one is answered at the PC.',line=window.assistant==='line'||!document.getElementById('track'),L=document.createElement('div'),q=null,who='',i=0,got=[],away='',came=0,sent=0,mood='resting',drawn='',endN='',endT=0,seenOne='',measured='',fit=true;
L.id='choices';L.innerHTML='<style>#choices{--bg:linear-gradient(#0d1230,#1f2656);--fg:#fff6e4;--soft:#dcd9f0;--b:#3b4388;--on:#ffd37a;--ink:#17130a;--w:#ffb21a;position:absolute;left:0;top:0;width:960px;height:454px;z-index:122;display:none;box-sizing:border-box;padding:16px 24px 12px;background:var(--bg);color:var(--fg);font-family:Roboto,"Segoe UI",sans-serif;overflow:hidden}#choices.on{display:flex;flex-direction:column}#choices *{box-sizing:border-box}'
+'#choices .ch-name{flex:none;height:36px;font-size:26px;line-height:34px;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:90px}#choices .ch-ask{flex:none;font-weight:700;line-height:1.18;color:var(--w);margin-right:90px;overflow:hidden;overflow-wrap:anywhere;max-height:126px}#choices .ch-all{flex:1;min-height:0;display:grid;gap:12px;margin:12px 0 8px;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,1fr)}#choices .ch-all.ch-three{grid-template-columns:1fr 1fr 1fr}'
+'#choices .ch-one{min-width:0;border-radius:22px;background:var(--b);padding:4px 20px;display:flex;flex-direction:column;justify-content:center;overflow:hidden;overflow-wrap:anywhere}#choices .ch-one>*{flex:none}#choices .ch-one b{font-size:34px;line-height:1.28;font-weight:700}#choices .ch-one span{font-size:23px;line-height:1.3;color:var(--soft)}#choices .ch-one.on{background:var(--on);color:var(--ink)}#choices .ch-one.on span{color:var(--ink)}#choices .ch-one.ch-none{opacity:.6}'
+'#choices .ch-foot{flex:none;height:34px;font-size:26px;line-height:34px;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#choices .ch-big{flex:1;display:flex;align-items:center;font-size:44px;line-height:1.25;font-weight:600}#choices .ch-x{position:absolute;right:0;top:0;width:96px;height:92px;display:flex;align-items:center;justify-content:center}#choices .ch-x svg{width:46px;height:46px;fill:none;stroke:var(--fg);stroke-width:3;stroke-linecap:round}'
+'#choices.line{--bg:#000;--fg:#fff;--soft:#bdbdbd;--b:#000;--on:#6fe39b;--ink:#000;--w:#ffa43a}#choices.line .ch-one{border:5px solid #fff;border-radius:26px 20px 30px 18px/20px 28px 18px 30px}#choices.line .ch-one.on{border-color:#6fe39b}#choices.line .ch-one b{font-weight:600}#choices .ch-one b[data-n]::before{content:attr(data-n);margin-right:16px;opacity:.55}</style>';
L.classList.toggle('line',line);document.body.appendChild(L);
function el(c,t){var e=document.createElement('div');if(c)e.className=c;if(t)e.textContent=t;return e}
function now(){return performance.now()}
function full(c){var h=28;[].forEach.call(c.children,function(e){h+=e.offsetHeight});return h>c.clientHeight||c.scrollWidth>c.clientWidth+1}
function cap(t,m){t=String(t==null?'':t);return t.length>m?t.slice(0,m-1)+'\u2026':t}
function shown(){return L.classList.contains('on')}
function send(){var id=who,n=q.n+'.'+got.map(function(g){return g.join(',')}).join('.');sent=now();window.hearing.push({do:'pick',id:id,n:n});draw()}
function step(){if(i<q.list.length-1){i++;came=now();draw()}else send()}
function tap(e){var c=e.target.closest&&e.target.closest('.ch-one,.ch-x');if(!c||now()-came<400)return;if(c.className==='ch-x'){away=q?q.n:'';look();return}if(sent||!q||q.state!=='open')return;if(window.oneNow)window.oneNow(true);
var g=got[i]=got[i]||[];if(c.k===-1){if(g.length)step();return}if(!q.list[i].multi){got[i]=[c.k];return step()}var at=g.indexOf(c.k);if(at<0)g.push(c.k);else g.splice(at,1);draw()}
// One question with its buttons, as large as it fits. -> is all of it to be seen?
function lay(d,chosen,last){var o=d.options.length+(d.multi?1:0),from=L.childNodes.length,ok=false;[[46,o>4],[46,o>2],[36,o>4],[36,o>2],[28,o>2]].some(function(w){while(L.childNodes.length>from)L.lastChild.remove();return ok=put(d,chosen,last,w[0],w[1])});return ok}
function put(d,chosen,last,z,three){var ok=true,t=el('ch-ask',d.text);L.appendChild(t);do t.style.fontSize=(z-=2)+'px';while(z>24&&t.scrollHeight>t.clientHeight+z*.1);if(t.scrollHeight>t.clientHeight+z*.1||t.scrollWidth>t.clientWidth+1)ok=false;if(!chosen)return ok;
var g=el('ch-all'+(three?' ch-three':'')),foot=el('ch-foot');d.options.forEach(function(a,k){var c=el('ch-one'),b=document.createElement('b');b.textContent=a.label;b.dataset.n=k+1;c.appendChild(b);if(a.about){var s=document.createElement('span');s.textContent=a.about;c.appendChild(s)}c.k=k;c.classList.toggle('on',d.multi&&chosen.indexOf(k)>=0);g.appendChild(c)});
if(d.multi){var c=el('ch-one'),b=document.createElement('b');b.textContent=last?'Done':'Next';c.appendChild(b);c.k=-1;if(!chosen.length)c.classList.add('ch-none');g.appendChild(c)}L.appendChild(g);L.appendChild(foot);
[].forEach.call(g.children,function(c){var s=34;while(full(c)&&s>20){c.firstChild.style.fontSize=(s-=2)+'px';if(c.children[1])c.children[1].style.fontSize=Math.max(18,s*.68)+'px'}if(full(c))ok=false});return ok}
function bare(){while(L.childNodes.length>1)L.lastChild.remove()}
// All questions of it, before the first one is answered. Nothing of that is seen: it is over before the page is drawn
function fitsAll(){var sig=JSON.stringify(q.list);if(sig!==measured){measured=sig;fit=q.list.every(function(d,k){bare();L.appendChild(el('ch-name',q.name));return lay(d,[],k>=q.list.length-1)});bare()}return fit}
function draw(){var d=q.list[i],say=q.state==='over'?q.no:q.no||'',sig=JSON.stringify([q.n,i,got[i]||0,q.state,say,!!sent,d]);if(sig===drawn)return;drawn=sig;var fine=q.state!=='open'||fitsAll();if(!fine){d=null;say=HERE}bare();
var ask=q.state==='open'&&!sent&&d&&!say.match(/^This one/),x=el('ch-x'),name=cap(q.name,40);x.innerHTML='<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>';
L.appendChild(el('ch-name',name+(q.list.length>1&&d?', '+(i+1)+' of '+q.list.length:'')+(ask&&d.multi?', take several':'')));
if(d)lay(d,ask?got[i]||[]:null,i>=q.list.length-1);
if(ask)L.lastChild.textContent=say||(d.multi?'Tap all you want, then '+(i<q.list.length-1?'Next':'Done'):'Tap one, or say "{{wake}}, number one"');
else L.appendChild(el('ch-big',q.state==='over'?say:say.match(/^This one/)?say:'On its way...'));L.appendChild(x)}
function look(){var one=window.oneNow?window.oneNow():'',b=board,s=null,film=document.getElementById('v');if(one!==seenOne){seenOne=one;if(one)away=''}
function has(s){return s.quest&&!s.quest.web&&s.quest.n!==away}
if(b&&b.voice){s=b.sessions.filter(function(s){return s.id===one&&has(s)})[0];if(!s&&!film)s=b.sessions.filter(function(s){return has(s)&&(s.quest.now||q&&s.quest.n===q.n&&s.quest.state!=='open'&&who===s.id)})[0]}
if(s&&s.quest.state==='over'){if(endN!==s.quest.n){endN=s.quest.n;endT=now()}if(!q||q.n!==s.quest.n||now()-endT>5000)s=null}
if(!s||mood==='listening'||mood==='thinking'){L.classList.remove('on');if(!s){q=null;drawn=''}return}
if(!q||q.n!==s.quest.n){i=0;got=[];sent=0;came=now();drawn=''}who=s.id;q=Object.assign({name:s.name},s.quest);if(q.state==='open'&&sent&&now()-sent>9000){sent=0;i=0;got=[]}
if(!shown()){L.classList.add('on');came=now();drawn=''}draw()}
var board=null,had=window.sessions,moods=window.mood;
window.sessions=function(b){var r=had.apply(this,arguments);if(b&&Array.isArray(b.sessions)){board={voice:!!b.voice,sessions:b.sessions.filter(function(s){return s&&s.id&&(!s.quest||Array.isArray(s.quest.list))})};look()}return r};
window.mood=function(m,aside){var r=moods.apply(this,arguments);if(r){mood=aside?'resting':m;look()}return r};
window.choosing=shown;
['pointerdown','pointermove','pointerup','pointercancel'].forEach(function(n){L.addEventListener(n,function(e){e.stopPropagation()})});L.addEventListener('click',function(e){e.stopPropagation();tap(e)});setInterval(look,500);
})();
