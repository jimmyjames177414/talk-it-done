/* The home of Just Rachel with the highland cows. The film behind it comes from loops.js; this says which one (LOOK.loop, LOOK.turn), and draws what is not in it: the herd before the fence,
   and the colour under the cog. Names of films: <light><colour> is a loop, <play><light><colour> a small play that begins and ends on the first picture of that loop (COW in scenes.mjs).
   cow({pick, want, coat}): the user's choice, what it means today, and what is worn, all from the PC. herd(works, waits): two numbers. HERD: the pictures in cow/ */
(function(){
var $=function(i){return document.getElementById(i)},body=document.body;
// A play every three to six minutes, and only while nobody has touched or said anything for a minute
var EVERY=[180000,360000],REST=60000,LIGHTS=['day','evening','night'],NAME=/^([a-z]*?)(day|evening|night)(ginger|black|cream)$/;
var coat='ginger',light='',lightAt=-1e9,due=0,last='',C={pick:'ginger',want:'ginger'};
function names(){return window.loopNames?loopNames():[]}
function part(n){var m=NAME.exec(n||'');return m?{play:m[1],light:m[2],coat:m[3]}:{}}
function now(){return performance.now()}
function later(){due=now()+EVERY[0]+Math.random()*(EVERY[1]-EVERY[0])}
LOOK.folder='cow';
// By the PC's clock, as timeOfDay in scenes.mjs has it. For the length of one film after the light changed the old one may still end: it changes at the seam
LOOK.light=function(d){var m=d.getHours()*60+d.getMinutes(),is=m>=420&&m<990?'day':m>=990&&m<1170?'evening':'night';if(is!==light){light=is;lightAt=now()}};
LOOK.loop=function(){var n=names(),l=light+coat;LOOK.rounds={cow:[l].concat(n.filter(function(k){var p=part(k);return k!==l&&p.coat===coat&&(p.light===light||now()-lightAt<14000)}))};return n.indexOf(l)<0?'none':'cow'};
// The next round: the loop again, or a play whose turn it is. Each has its turn before one comes again. It is picked when the round before it begins, so one may still come up to twelve seconds after a finger
var seen=[];
LOOK.turn=function(){var l=light+coat,s=LOOK.now(),plays;if(!due)later();if(now()<due||s.mood!=='resting'||s.covered||now()-s.touched<REST)return l;
  plays=names().filter(function(n){var p=part(n);return p.play&&p.light===light&&p.coat===coat});if(!plays.length)return l;
  var fresh=plays.filter(function(n){return seen.indexOf(part(n).play)<0});if(!fresh.length){seen=seen.slice(-1);fresh=plays.filter(function(n){return seen.indexOf(part(n).play)<0});if(!fresh.length)fresh=plays}
  var n=fresh[Math.floor(Math.random()*fresh.length)];seen.push(part(n).play);later();return n};
// What is on the screen now: '' is the yard
LOOK.shows=function(n){var p=part(n),on=!!p.light;if(n===last)return;last=n;if(on){body.dataset.light=p.light;dress(p.coat,p.light)}if(on!==body.classList.contains('cow')){body.classList.toggle('cow',on);if(LOOK.again)LOOK.again()}draw()};
// Play everything: the home by day, evening and night, then each play once, in another light each time, then the films as they come
LOOK.order=function(l){var mine=l.filter(function(s){return part(s.film).light}),k=0,plays=[],o=mine.filter(function(s){return!part(s.film).play});
  mine.forEach(function(s){var p=part(s.film).play;if(p&&plays.indexOf(p)<0)plays.push(p)});
  plays.forEach(function(p){var all=mine.filter(function(s){return part(s.film).play===p});for(var i=0;i<3;i++){var s=all.filter(function(s){return part(s.film).light===LIGHTS[(k+i)%3]})[0];if(s){o.push(s);break}}k++});
  return o.concat(l.filter(function(s){return mine.indexOf(s)<0}))};

// --- the herd: one cow for each session at work, and one with a bell for each that waits for the user. The first six keep their place in the front row when the others climb on them
// A cell of the picture is 168 x 92, five in a row, its ground at 84, 84. For each cow: her cell, and the one of her small life, and how long that stays
var W=168,H=92,MOST=12,CELL=[[5,6,170],[2,3,190],[0,1,1100],[8,7,800],[4,13,900],[13,4,900],[2,3,190]],BELL=[14,15];
// x and ground: up to seven beside each other, from eight on the pile. The posts of the fence in the film end at 341: GROUND is this side of it, so her hooves are on the grass and the rails behind her
var GROUND=350;
var ROW=[3,1,5,0,6,2,4],FRONT=[2,0,4,1,3,5],TOP=[[440,44,5,[9,9,0]],[520,48,-4,[16,16,0]],[600,47,3,[12,12,0]],[494,84,8,[20,21,170]],[576,85,-6,[11,11,0]],[538,115,4,[19,18,1500]]];
function place(i,n){if(n<8)return{x:409+44.7*ROW[i],g:GROUND,r:0,z:10+ROW[i],c:CELL[i]};if(i<6)return{x:411+53.2*FRONT[i],g:GROUND,r:0,z:10+FRONT[i],c:CELL[i]};var t=TOP[i-6];return{x:t[0],g:GROUND-t[1],r:t[2],z:14+i,c:t[3]}}
var N=0,WAITS=0,cows=[],lifeT=0,rang=0,url={};
function cell(e,c){e.style.backgroundPosition=-(c%5)*W+'px '+-Math.floor(c/5)*H+'px'}
function stand(e){cell(e,e.bell?BELL[0]:e.at.c[0])}
window.herd=function(works,waits){WAITS=Math.max(0,+waits||0);LOOK.atWork=Math.max(0,+works||0);N=LOOK.atWork+WAITS;if(LOOK.sign)LOOK.sign();draw()};
function draw(){var on=body.classList.contains('cow'),n=on?Math.min(MOST,N):0,box=$('herd'),more=$('more');
  for(var i=0;i<Math.max(n,cows.length);i++){var e=cows[i];
    if(i>=n){if(e)leave(e);continue}
    var p=place(i,n),come=!e;if(come){e=cows[i]=document.createElement('i');e.style.transform=where(p,18);box.appendChild(e);void e.offsetWidth}
    e.at=p;e.bell=i<Math.min(WAITS,n<8?7:6);e.style.zIndex=p.z;e.style.transform=where(p,0);e.style.opacity=1;stand(e)}
  cows.length=Math.min(cows.length,n);more.textContent=on&&N>MOST?'and '+(N-MOST)+' more':'';live()}
function where(p,dx){return'translate('+(p.x-84+dx)+'px,'+(p.g-84)+'px) rotate('+p.r+'deg)'}
function leave(e){e.style.opacity=0;e.gone=true;setTimeout(function(){e.remove()},900)}
// Now and then one blinks, looks out from under her hair or licks her nose, and those with a bell ring it. Nothing while nobody can see it
function live(){if(lifeT||!cows.length)return;lifeT=setTimeout(function(){lifeT=0;if(!cows.length)return;var s=LOOK.now();if(s.home&&!s.covered&&!document.hidden&&!document.querySelector('.act'))act1();live()},1300+Math.random()*1700)}
function act1(){var b=cows.filter(function(e){return e.bell});if(b.length&&now()-rang>5500){rang=now();return ring(b,7)}
  var c=cows.filter(function(e){return!e.bell&&e.at.c[2]});if(!c.length)return;var e=c[Math.floor(Math.random()*c.length)];cell(e,e.at.c[1]);setTimeout(function(){stand(e)},e.at.c[2])}
function ring(b,n){b.forEach(function(e){if(e.bell)cell(e,BELL[n%2])});if(n)setTimeout(function(){ring(b,n-1)},170)}
// Her picture in the light of the hour: darkened once, on a canvas, so that no filter lies on what moves. There the cells of those who stand on the grass get their shadow too, under the hooves.
// The small one that stands in the pile has none: her two cells are put once more below the others, as 20 and 21, before that
var STAND=[0,1,2,3,4,5,6,7,8,13,14,15],SHADE={day:'22,46,16',evening:'30,26,30',night:'4,12,22'};
function shadows(x,v,l){x.globalCompositeOperation='source-over';x.drawImage(v,0,H,2*W,H,0,4*H,2*W,H);x.globalCompositeOperation='destination-over';
  STAND.forEach(function(c){x.save();x.translate(c%5*W+88,Math.floor(c/5)*H+84);x.scale(1,.13);var g=x.createRadialGradient(0,0,0,0,0,52);[[0,.72],[.6,.6],[1,0]].forEach(function(s){g.addColorStop(s[0],'rgba('+SHADE[l]+','+s[1]+')')});x.fillStyle=g;x.fillRect(-52,-52,104,104);x.restore()})}
function dress(c,l){var k=c+l,box=$('herd');function on(){if(dress.now===k)box.style.setProperty('--herd','url('+url[k]+')')}
  dress.now=k;if(url[k])return on();
  var m=new Image();m.onload=function(){var v=document.createElement('canvas'),x=v.getContext('2d'),dim={day:0,evening:.08,night:.2}[l];v.width=m.width;v.height=m.height+H;x.drawImage(m,0,0);if(dim){x.globalCompositeOperation='source-atop';x.fillStyle='rgba(0,0,0,'+dim+')';x.fillRect(0,0,v.width,v.height)}
    shadows(x,v,l);
    v.toBlob(function(b){url[k]=b?URL.createObjectURL(b):HERD[c];on()})};m.src=HERD[c]}
// "At work" is what the PC calls working, or a job in the background. "Waits" is one that needs the user at the PC, or has a question open. Idle and finished ones are not in the pasture
LOOK.board=function(list){var w=0,q=0;list.forEach(function(s){if(s.state==='waiting'||s.ask&&s.ask.text)q++;else if(s.state==='working'||s.state==='background')w++});herd(w,q)};

// --- the colour, under the cog. The PC keeps it; until it has answered the tap stands as a wish, for twelve seconds at most
var ASK=[['ginger','Ginger'],['black','Black'],['cream','Cream'],['daily','A new one every day']],wish='',wishT=0,open=false;
window.cow=function(c){if(!c)return false;C=c;coat=c.coat||'ginger';if(wish===c.pick){clearTimeout(wishT);wish=''}tiles();if(LOOK.film)LOOK.film();return true};
$('box').insertAdjacentHTML('beforeend','<div id="coats"></div>');
// Without a film of the home there is no cow, and no colour to choose
function tiles(){var r=$('coats'),is=wish||C.pick;r.textContent='';if(!open||!names().some(function(n){return part(n).light}))return;ASK.forEach(function(a){var e=document.createElement('div'),b=document.createElement('b');e.className='tile'+(a[0]===is?' on':'');e.dataset.coat=a[0];
  (a[0]==='daily'?['ginger','black','cream']:[a[0]]).forEach(function(c,i,all){var p=document.createElement('i');p.style.backgroundImage='url('+HERD[c]+')';if(all.length>1)p.className='s'+i;e.appendChild(p)});
  b.textContent=a[0]===is&&!wish&&C.want!==coat?a[0]==='daily'?'Not all here yet':a[1]+', not here yet':a[1];e.appendChild(b);r.appendChild(e)})}
LOOK.set=function(on){open=on;tiles()};
LOOK.setTap=function(t){var e=t.closest('.tile');if(!e)return false;var n=e.dataset.coat;if(n===(wish||C.pick))return true;wish=n;clearTimeout(wishT);wishT=setTimeout(function(){wish='';tiles()},12000);LOOK.push({do:'cow',n:n});tiles();return true};
})();
