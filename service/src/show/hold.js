/* A tap while it listens, the same on every page: it tells the PC to pause what plays there, or to stop listening (tap `pause`), once for each request, and opens nothing
   else. Only the Yes and No of an open question stay what they are. The page brings window.hearing: on(): does it listen now? push({do}): tell the PC.
   screen.mjs and line-page.mjs put it into the page, after its machine, and say what a tap does on this PC */
(function(){
var H=window.hearing,was=false,took=false,began=0,f=null,eat=0,every=0,s=document.createElement('div');
s.id='hold';s.innerHTML='<style>#hold{position:fixed;right:24px;top:248px;z-index:123;padding:3px 16px;border-radius:14px;background:rgba(0,0,0,.72);color:#fff;font-size:30px;line-height:34px;white-space:nowrap;pointer-events:none;display:none}#hold.on{display:block}</style><span></span>';document.body.appendChild(s);
function now(){return performance.now()}
function asks(t){return t.closest&&t.closest('#ask .do,#tFoot .yes,#tFoot .no,#foot [data-do=yes],#foot [data-do=no]')}
function seen(e){return!!e&&e.getClientRects().length>0}
// Also when nobody says that the listening is over: the page gives it up by itself
function look(){var on=H.on();if(on&&!was){took=false;began=now()}if(on!==was){clearInterval(every);if(on)every=setInterval(look,500)}was=on;
s.classList.toggle('on',on&&![].some.call(document.querySelectorAll('#ask .no,#tFoot .no,#foot [data-do=no]'),seen));var t=took?'Got your tap':'Tap: {{tap}}';if(s.lastChild.textContent!==t)s.lastChild.textContent=t}
['mood','say','confirm','home'].forEach(function(n){var g=window[n];if(g)window[n]=function(){var r=g.apply(this,arguments);look();return r}});
function on(n,g){window.addEventListener(n,g,true)}
function stop(e){e.stopImmediatePropagation()}
on('pointerdown',function(e){look();eat=0;if(f&&!e.isPrimary){stop(e);return}f=null;if(!was||!e.isPrimary||asks(e.target))return;stop(e);f={id:e.pointerId,x:e.clientX,y:e.clientY,
// What it listens to came up a moment ago: that tap was meant for what stood there before
dead:now()-began<400}});
on('pointermove',function(e){if(!f)return;stop(e);if(e.pointerId===f.id&&Math.abs(e.clientX-f.x)+Math.abs(e.clientY-f.y)>40)f.dead=true});
['pointerup','pointercancel'].forEach(function(n){on(n,function(e){if(!f)return;stop(e);if(e.pointerId!==f.id)return;var g=f;f=null;eat=now()+600;
if(n==='pointerup'&&!g.dead&&!took&&H.on()){took=true;H.push({do:'pause'});look()}})});
on('click',function(e){if(now()<eat){eat=0;e.preventDefault();stop(e)}});
})();
