/* Rachel's scenes: short films beside this page, scenes/<name>.mp4, or where src says. films() tells which are there, act('king') plays one over the whole page, and it
   ends by itself, by a tap or by actEnd(). screen.mjs puts this file into show.html. What sets them off and who gives way to whom: scenes.mjs */
(function(){
var now=null;
window.ACTS={};
window.films=function(list){var a={};(Array.isArray(list)?list:[]).forEach(function(f){a[f.name]={rank:f.rank||0,quiet:!f.rank,late:!!f.late,mood:f.mood,seconds:f.seconds,src:f.src}});ACTS=a;return true};
window.actEnd=function(){if(!now)return;var a=now,v=a.v;now=null;clearTimeout(a.t);v.onended=v.onerror=v.ontimeupdate=null;v.pause();v.removeAttribute('src');v.load();a.el.remove()};
window.act=function(name,o){var S=Object.prototype.hasOwnProperty.call(ACTS,name)&&ACTS[name];if(!S||now&&now.rank>S.rank||matchMedia('(prefers-reduced-motion:reduce)').matches)return false;actEnd();
  var el=document.createElement('div'),v=document.createElement('video'),a=now={rank:S.rank,el:el,v:v},end=function(){if(now===a)actEnd()};
  el.className='act';el.dataset.act=name;el.style.cssText='position:fixed;left:0;top:0;width:100%;height:100%;z-index:130;background:'+(S.mood?'none;transition:opacity .6s':'#f3f3f3')+';opacity:0;pointer-events:none';v.style.cssText='display:block;width:100%;height:100%';
  // Paper behind the pencil films. What passes in the town comes up softly over the page, without paper: a night film would begin with a white flash
  // The page stays, and keeps the user's finger, until the first picture is there
  var seen=function(){if(now===a){el.style.opacity=1;el.style.pointerEvents='auto'}};
  // That picture can be there before the film moves. Three seconds to begin, and three more than its length to end
  if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(seen);v.ontimeupdate=function(){if(!(v.currentTime>0))return;v.ontimeupdate=null;seen();clearTimeout(a.t);a.t=setTimeout(end,S.seconds*1000+3000)};
  v.onended=v.onerror=end;a.t=setTimeout(end,3000);
  el.addEventListener('pointerdown',function(e){e.stopPropagation();
    // the rest of this tap belongs to it too, not to the page behind
    var eat=function(e){e.stopPropagation();if(e.type!=='pointerup')off()},off=function(){['pointerup','pointercancel','click'].forEach(function(n){window.removeEventListener(n,eat,true)})};['pointerup','pointercancel','click'].forEach(function(n){window.addEventListener(n,eat,true)});setTimeout(off,700);if(name==='tickle'&&window.poke)poke(true);else end()});
  el.appendChild(v);document.body.appendChild(el);v.muted=!!(o&&o.quiet);v.src=S.src||'scenes/'+name+'.mp4';v.play().catch(end);return true};
})();
