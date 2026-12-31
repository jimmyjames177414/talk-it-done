/* The film behind home, as Just Rachel has it (COW in scenes.mjs, herd.js). loops() says which ones are on the Show; without one the picture stays.
   LOOK.folder: where they lie. LOOK.loop(s,thinks): the name of the one for now, s as LOOK.now() has it; without that one it is home. LOOK.seen(s), if it is there: home is
   seen although something covers it. LOOK.rounds={home:['home','homeb']}, if it is there: these take turns, another one each time round and each time home comes back to it
   LOOK.turn(n), if it is there: says itself which of a round comes next. LOOK.shows(name), if it is there: this film has just come in, '' when there is none any more
   For round.js: loopNames() are those that are there, loopOnce(name) plays one round of one, and loopAt() says 1 when it is seen and 2 when it is over or will not play */
(function(){
// How many minutes after the last touch or word home stands still, to spare the Show. 0: it never does
var REST_MIN=0;
// The next round begins this long before the last one ends, and is shown with its first picture: with the loop attribute the picture stands still for a moment at each
// seam, up to a tenth of a second (measured in Chrome). The first and the last picture of a loop are the same, so the few that are left out are not seen
// A film that fails is tried again after a minute. A second player that shows nothing in six seconds: the Show has room for one only, and that one begins again itself
var EARLY=.12,AGAIN=60000,PATIENCE=6000;
var have={},v=[0,1].map(function(){var e=document.createElement('video');e.muted=true;e.playsInline=true;e.preload='auto';document.getElementById('pHome').prepend(e);return e}),on=null,next=null,runs=false,solo=false,since=0,bad={},shown={},seam=0,awake=performance.now(),thinks=0,still=matchMedia('(prefers-reduced-motion:reduce)').matches;
window.loops=function(list){var h={};(Array.isArray(list)?list:[]).forEach(function(f){if(f&&/^[a-z]+$/.test(f.name))h[f.name]=LOOK.folder+'/'+f.name+'.mp4?'+(+f.size||0)});have=h;bad={};look();return true};
function other(e){return v[e===v[0]?1:0]}
// The films of a loop, the one that comes after the last one shown, and what stands there now if it is one of them
function group(n){return((LOOK.rounds||{})[n]||[n]).map(function(k){return fine(have[k])}).filter(Boolean)}
function after(n){var g=group(n);if(LOOK.turn&&g.length)return fine(have[LOOK.turn(n)])||g[0];return g[(g.indexOf(shown[n])+1)%g.length]}
function wants(s){if(LOOK.only!==undefined)return fine(have[LOOK.only]);var l=LOOK.loop(s,thinks),n=group(l).length?l:'home',e=next||on,src=e&&e.dataset.src;return group(n).indexOf(src)>=0?src:after(n)}
// With LOOK.turn the one that lies ready in the other player is the one that comes, as long as it still belongs to the round
function coming(){var o=solo?'':fine(other(on).dataset.src||'');for(var n in LOOK.turn&&o?LOOK.rounds:{})if(group(n).indexOf(o)>=0)return o;return follow(on.dataset.src)}
function shows(src){if(LOOK.shows){var m=/([a-z]+)\.mp4/.exec(src||'');LOOK.shows(m?m[1]:'')}}
function follow(src){for(var n in LOOK.rounds||{})if(group(n).indexOf(src)>=0)return after(n);return src}
function fine(src){return src&&!(bad[src]>performance.now())?src:''}
function moves(s,t){if(s.mood!=='resting'&&!s.aside)awake=t;return LOOK.only!==''&&s.home&&(!s.covered||document.getElementById('bubble').classList.contains('soon')&&!document.getElementById('set').classList.contains('on')||!!LOOK.seen&&LOOK.seen(s))&&!document.getElementById('v')&&!document.querySelector('.act')&&!document.hidden&&!still&&!(REST_MIN&&t-Math.max(awake,s.touched)>REST_MIN*60000)}
function load(e,src){if(e.dataset.src===src){if(e.currentTime)e.currentTime=0}else{e.dataset.src=src;e.src=src}}
// src comes in with its first picture, and the one before it goes
function bring(src){var e=on?solo?on:other(on):v[0],was=on;next=e;since=performance.now();load(e,src);
  var seen=function(){if(next!==e)return;for(var n in LOOK.rounds||{})if(group(n).indexOf(src)>=0)shown[n]=src;next=null;on=e;e.classList.add('on');shows(src);if(was&&was!==e){was.classList.remove('on');was.pause()}if(!runs)e.pause();if(!solo&&!LOOK.only)load(other(e),follow(src));wait()};
  if(e.requestVideoFrameCallback)e.requestVideoFrameCallback(seen);else e.onplaying=seen;
  e.play().catch(function(){if(next===e&&runs)drop(e)})}
function drop(e){if(next===e)next=null;bad[e.dataset.src]=performance.now()+AGAIN;delete e.dataset.src;if(on===e){on=null;e.classList.remove('on');shows('')}}
v.forEach(function(e){e.onerror=function(){if(e.dataset.src)drop(e)};e.onended=function(){if(on===e&&!next&&runs&&!LOOK.only)bring(coming())}});
function wait(){clearTimeout(seam);if(on&&runs&&on.duration)seam=setTimeout(function(){if(on&&runs&&!next&&!LOOK.only){if(on.duration-on.currentTime>EARLY+.1)wait();else bring(coming())}},Math.max(0,on.duration-on.currentTime-EARLY)*1000)}
var last=0;
function look(){if(!LOOK.now)return;var t=performance.now(),s=LOOK.now(),go=moves(s,t),src=wants(s);if(!s.aside)thinks=0;else if(go)thinks+=Math.min(1000,t-last);last=t;
  if(go!==runs){runs=go;if(!go){clearTimeout(seam);v.forEach(function(e){e.pause()});next=null}else if(on){on.play().catch(function(){});wait()}}
  if(next&&go&&t-since>PATIENCE){var l=next;if(on&&l!==on){next=null;solo=true;delete l.dataset.src;l.removeAttribute('src');l.load();bring(src||on.dataset.src);return}drop(l);src=wants(s)}
  if(LOOK.only==='')return;
  if(!src){if(on){on.classList.remove('on');on.pause();on=null;shows('')}next=null}
  else if(go&&!next&&(!on||on.dataset.src!==src))bring(src)}
window.loopNames=function(){return still?[]:Object.keys(have).filter(function(n){return fine(have[n])})};
// Without a name everything is as always, with an empty one the picture stands still. What was still on its way is given up
window.loopOnce=function(name){LOOK.only=name;clearTimeout(seam);if(next&&next!==on){delete next.dataset.src;next.removeAttribute('src');next.load()}next=null;v.forEach(function(e){e.pause()});runs=false;since=performance.now();if(name&&on&&on.dataset.src===have[name])on.currentTime=0;look()};
window.loopAt=function(){var src=have[LOOK.only];return!fine(src)?2:!on||next||on.dataset.src!==src?0:on.ended||performance.now()-since>(on.duration||0)*1000+3000?2:1};
LOOK.film=look;setInterval(look,250);look();
})();
