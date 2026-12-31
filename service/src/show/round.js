/* "Play everything", the one button of its own in Settings: every animation of the assistant that is there, one after another, once, and then the page is as before.
   screen.mjs puts this file into each page. The page says in playAll.of what there is:
   before(): home, and quiet. How long to wait for the first one, 0: not now. after(tap): as before again. free(): nobody speaks, asks or shows anything
   list(): {go: begin, seen: it is on the screen (asked again and again, so it may begin it too), over: it has ended, dead: it will not begin, off: end it, ms: and at the latest after so long, wait: so long for it to begin, if not two seconds}. What is not needed is left out
   playAll.start() -> how many there are, playAll.stop(), playAll.on(), playAll.at() -> [which one, of how many] */
(function(){
// So long for one to begin, so long between two, and so long a tap after the button is still that tap
var WAIT=2000,BREATH=500,SAME=700,R=null,sign=null;
function now(){return performance.now()}
function next(){var s=R.list[++R.i];if(!s)return stop();R.t=now();R.up=false;R.gap=0;if(s.go&&s.go()===false)next()}
function look(){if(!R)return;var r=R,s=r.list[r.i],t=now();if(!r.of.free())return stop();
  if(r.gap){if(t>=r.gap)next()}
  else if(!r.up){if(!s.seen||s.seen()){r.up=true;r.t=t;sign.textContent=r.i+1+' of '+r.list.length}else if(t-r.t>=(s.wait||WAIT)||s.dead&&s.dead()){s.off();next()}}
  else if(s.over&&s.over()||t-r.t>s.ms){s.off();if(r.i<r.list.length-1)r.gap=t+BREATH;else stop()}}
function stop(tap){if(!R)return;var r=R,s=r.list[r.i];R=null;clearInterval(r.timer);sign.remove();if(s&&!r.gap)s.off();r.of.after(!!tap)}
window.playAll={of:null,on:function(){return!!R},at:function(){return R&&[R.i+1,R.list.length]},stop:stop,
start:function(){var of=playAll.of,l,wait;if(R||!of||!(l=of.list()).length||!(wait=of.before()))return 0;
  sign=document.createElement('div');sign.id='round';document.body.appendChild(sign);R={of:of,list:l,i:-1,gap:now()+wait,began:now(),timer:setInterval(look,100)};return l.length}};
// Any finger ends it, and does nothing else
window.addEventListener('pointerdown',function(e){if(!R)return;e.stopPropagation();if(now()-R.began>SAME)stop(true)},true);
})();
