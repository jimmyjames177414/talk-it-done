/* The time in the sky over Just Rachel's home, drawn by hand in coloured pencil, and the next meeting under it.
   Without meetings the day stands there. LOOK.time(d): the PC's time now, from every tick of the page; the turn of the minute has a timer of its own. Each minute a pencil rubs out the digit that changes and draws the
   new one; on the hour a blue bird sweeps the old time away and writes the new one. LOOK.meet(v): the next meeting, as numbers() has it.
   A digit is a small canvas and only the new piece of a line is drawn into it, so a frame costs next to nothing, and between two minutes nothing runs at all. Where nobody sees it, or while
   she listens or speaks, there is no animation: the right time simply stands there. #now carries it as text too (data-time) */
(function(){
var $=function(i){return document.getElementById(i)},box=$('now'),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
// The middle of each stroke in a cell of 92 x 140, in the order a hand draws it
var GLYPH={0:'M47 18C24 18 17 42 17 70C17 98 24 122 46 122C68 122 75 98 75 70C75 42 68 18 45 18',1:'M27 40L50 19L50 122',2:'M19 45C21 26 32 18 46 18C64 18 73 29 73 46C73 68 40 92 18 121L76 121',
  3:'M20 32C27 22 36 18 46 18C62 18 71 28 71 42C71 57 60 66 42 66C62 66 75 76 75 94C75 112 62 122 45 122C32 122 23 117 17 108',4:'M57 20L16 90L78 90M58 20L58 122',5:'M70 19L28 19L23 65C30 58 38 55 47 55C65 55 75 69 75 87C75 108 63 122 45 122C32 122 22 117 16 108',
  6:'M68 28C62 20 55 18 49 18C27 18 17 46 17 80C17 106 28 122 46 122C63 122 75 108 75 90C75 72 64 60 47 60C34 60 22 68 18 82',7:'M17 19L75 19C58 50 44 84 40 122',
  8:'M46 66C30 61 21 54 21 41C21 27 31 18 46 18C61 18 71 27 71 41C71 54 60 61 46 67C29 73 17 80 17 95C17 112 29 122 46 122C63 122 75 112 75 95C75 80 63 73 46 66',9:'M74 58C70 71 60 79 46 79C29 79 17 67 17 49C17 31 29 18 46 18C64 18 75 33 75 58C75 92 64 122 40 122C33 122 27 120 22 115',
  ':':'M46 53L46 55M46 97L46 99',AM:'M10 122L23 86L36 122M15 111L31 111M50 122L53 86L66 109L79 86L82 122',PM:'M14 122L14 86L25 86C40 86 40 106 25 106L14 106M50 122L53 86L66 109L79 86L82 122'};
var W=92,H=140,S=1.08,STEP=2.6,FAT=18,THIN=8;
// Where a cell stands: with two digits of an hour, and with one
var AT=[[-14,45,102,160,244,334],[-14,-8,49,107,191,281]],cells=[],hour2=true,ratio=Math.min(2,window.devicePixelRatio||1);
var lines={},probe=document.createElement('div');probe.innerHTML='<svg><path/></svg>';probe=probe.querySelector('path');
// A digit as points: [x, y, begins a line, and where its side is]
function line(c){if(lines[c])return lines[c];var o=[];GLYPH[c].match(/M[^M]+/g).forEach(function(d){probe.setAttribute('d',d);var l=probe.getTotalLength(),n=Math.max(1,Math.round(l/STEP));
  for(var i=0;i<=n;i++){var p=probe.getPointAtLength(l*i/n),q=o[o.length-1],a=i?Math.atan2(p.y-q[1],p.x-q[0]):0;o.push([p.x,p.y,!i,-Math.sin(a),Math.cos(a)])}});return lines[c]=o}
function odd(n){var s=Math.sin(n*127.1)*43758.5;return s-Math.floor(s)}
function stroke(g,a,b,o,w,c){g.lineWidth=w;g.strokeStyle=c;g.beginPath();g.moveTo(a[0]+b[3]*o,a[1]+b[4]*o);g.lineTo(b[0]+b[3]*o,b[1]+b[4]*o);g.stroke()}
// One piece of a line: a dark edge behind all that is there, the body, and the grain of the pencil, a little behind so that the round end of the body does not lie on it.
// The same piece always looks the same
var LAG=8;
function piece(e,c,i){var l=line(c),b=l[i],a=l[i-1],g=e.g,w=c.length>1?THIN:FAT;if(b[2])return;
  g.globalCompositeOperation='destination-over';stroke(g,a,b,0,w+7+odd(i)*1.6,'#191a42');g.globalCompositeOperation='source-over';stroke(g,a,b,0,w-odd(i+9),'#fff3d8');
  var end=!l[i+1]||l[i+1][2];for(var j=end?i:i-LAG;j>=i-LAG&&l[j]&&!l[j][2];j--)grain(g,l[j-1],l[j],j,w)}
function grain(g,a,b,i,w){g.lineCap='butt';for(var k=-4;k<=4;k++){var o=odd(k*17+Math.floor(i/6+k*.37)*3.1);if(o>.4)stroke(g,a,b,(k+odd(k+3)*.6-.3)*w/9.8,w*(.03+.06*o),o>.88?'#d9a566':k%2?'#efcf9a':'#ffffff')}g.lineCap='round'}
function wipe(e){e.g.clearRect(0,0,W,H);e.char='';e.half=false}
function put(e,c){wipe(e);for(var i=0,n=c?line(c).length:0;i<n;i++)piece(e,c,i);e.char=c}
// How far a rubber has come over a cell, 0 to 1: to and fro, from the top down
function rub(p){var z=p*7;return[46+44*(Math.floor(z)%2?1-2*(z%1):2*(z%1)-1),8+p*124]}
for(var k=0;k<6;k++)(function(){var c=document.createElement('canvas'),e={c:c,g:c.getContext('2d'),char:''};c.width=Math.ceil(W*S*ratio);c.height=Math.ceil(H*S*ratio);c.style.width=W*S+'px';c.style.height=H*S+'px';e.g.scale(S*ratio,S*ratio);e.g.lineCap='round';box.appendChild(c);cells.push(e)})();
var pen=document.createElement('div'),bird=document.createElement('div');pen.id='pencil';bird.id='bluebird';
var PENCIL='<path d="M0 0L5 -15L19 -8L8 -1z" fill="#ecc793"/><path d="M0 0L2 -6L8 -4z" fill="#fff3d8"/><path d="M5 -15L51 -88L65 -80L19 -8z" fill="#d9503c"/><path d="M12 -11L58 -84L65 -80L19 -8z" fill="#a83428"/><path d="M51 -88L55 -95L69 -87L65 -80z" fill="#c9ced8"/><path d="M55 -95Q63 -108 73 -99Q75 -95 69 -87z" fill="#f29aa6"/>';
pen.innerHTML='<svg viewBox="-4 -108 84 112">'+PENCIL+'</svg>';
bird.innerHTML='<svg viewBox="0 0 170 120"><g class="tool"><path d="M2 86L12 76L18 84z" fill="#fff3d8"/><path d="M12 76L62 54L67 63L18 84z" fill="#d9503c"/><path d="M62 54L70 51L74 60L67 63z" fill="#f29aa6"/></g><path d="M118 74L166 92L160 104L112 92z" fill="#3a6a9c"/><path d="M60 50C60 30 74 20 89 21C107 22 113 36 118 50C126 72 126 98 102 101C78 104 66 88 64 72z" fill="#5f97c9"/><path d="M62 58C70 62 80 62 86 68C96 78 98 92 94 101C76 101 66 88 64 72z" fill="#ef9a62"/><path d="M61 44L42 53L62 60z" fill="#4a4350"/><circle cx="77" cy="43" r="6.500" fill="#191a42"/><circle cx="75" cy="41" r="2.200" fill="#fff" stroke="none"/><path d="M78 27L86 24M93 26L101 31M104 40L108 47" fill="none" stroke="#a9cbe6" stroke-width="2"/><g class="wing"><path d="M92 62C104 36 128 14 152 8C152 26 146 38 138 46C140 56 130 66 122 68C114 76 98 76 92 62z" fill="#3f74a8"/><path d="M106 58C116 42 128 30 142 22M112 64C122 54 130 46 138 42" fill="none" stroke="#8db9dd" stroke-width="2.500"/></g></svg>';
box.appendChild(pen);box.appendChild(bird);
function spot(e,x,y){return[e.x+x*S,y*S]}
function hold(who,x,y){who.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)';who.p=[x,y]}
function ease(p){return p<.5?2*p*p:1-2*(1-p)*(1-p)}
function layout(two,slow){hour2=two;box.classList.toggle('slow',!!slow);cells.forEach(function(e,i){e.x=AT[two?0:1][i]*S;e.c.style.transform='translateX('+e.x+'px)'})}

// --- one change: parts that follow each other, each [milliseconds, what it does from 0 to 1]
var parts=[],at=0,since=0,run=0,want=null,text='';
function seen(){var s=LOOK.now&&LOOK.now();return!still&&!!s&&s.home&&!s.covered&&(s.mood==='resting'||s.aside)&&!document.hidden&&!$('v')&&!document.querySelector('.act')}
function frame(){if(!run)return;if(!seen())return done();var t=performance.now();
  while(at<parts.length){var p=parts[at],q=Math.min(1,(t-since)/p[0]);p[1](q);if(q<1){run=requestAnimationFrame(frame);return}since+=p[0];at++}done()}
function done(){cancelAnimationFrame(run);run=0;parts=[];pen.className=bird.className='';layout(!!want[0]);cells.forEach(function(e,i){if(e.char!==want[i]||e.half)put(e,want[i])})}
function move(who,to,bow){var a;return function(p){if(!a)a=who.p;var q=ease(p);hold(who,a[0]+(to()[0]-a[0])*q,a[1]+(to()[1]-a[1])*q-(bow||0)*Math.sin(Math.PI*p))}}
function draws(e,c,who){var i=0,l=line(c);return function(p){if(!i)wipe(e);e.half=true;var n=Math.ceil(l.length*(p*.85+ease(p)*.15));for(;i<n;i++)piece(e,c,i);var b=l[Math.max(0,n-1)],s=spot(e,b[0],b[1]);hold(who,s[0],s[1]);if(p===1){e.char=c;e.half=false}}}
function rubs(e){var was=0;return function(p){e.half=true;var g=e.g,n=Math.ceil(p*42);pen.classList.add('rub');g.globalCompositeOperation='destination-out';for(;was<n;was++)stroke(g,rub(was/42).concat(0,0,0),rub((was+1)/42).concat(0,0,0),0,42,'#000');g.globalCompositeOperation='source-over';
  var r=rub(p),s=spot(e,r[0],r[1]);hold(pen,s[0],s[1]);if(p===1)wipe(e)}}
// Those that get a digit: at one o'clock the first place is only rubbed out
function news(list){return list.filter(function(l){return l[1]})}
function minute(list,two){var first=list[0][0],s=spot(first,2,8);hold(pen,s[0]+150,s[1]-60);pen.className='on rub';
  parts.push([320,move(pen,function(){return s})]);list.forEach(function(l,i){if(i)parts.push([140,move(pen,function(){return spot(l[0],2,8)})]);parts.push([430,rubs(l[0])])});
  if(two!==hour2)parts.push([300,function(){if(two!==hour2)layout(two,true)}]);
  news(list).forEach(function(l){var b=line(l[1])[0];parts.push([260,(function(){var m=move(pen,function(){return spot(l[0],b[0],b[1])},14);return function(p){pen.classList.remove('rub');m(p)}})()]);parts.push([820,draws(l[0],l[1],pen)])});
  parts.push([380,(function(){var m;return function(p){if(!m){var q=pen.p;m=move(pen,function(){return[q[0]+90,q[1]-70]})}m(p);if(p>.35)pen.className=''}})()])}
function hour(list,two){var fresh=news(list),end=cells[5].x+90*S;hold(bird,600,-130);bird.className='on';
  // In from the right, over the whole time and away with it
  parts.push([520,move(bird,function(){return[end,80]},-20)]);
  parts.push([950,function(p){var x=end-(end+40)*ease(p);hold(bird,x,80+Math.sin(p*9)*16);list.forEach(function(l){var e=l[0],from=(x-e.x)/S+30;e.half=true;if(from<W){var g=e.g;g.clearRect(Math.max(0,from),0,W,H);g.globalCompositeOperation='destination-out';for(var y=4;y<H;y+=17){var a=[from+odd(y)*9-4,y,0,0,0];stroke(g,a,[a[0]+1,y+9,0,0,0],0,26,'#000')}g.globalCompositeOperation='source-over'}if(p===1)wipe(e)})}]);
  parts.push([300,(function(){var m;return function(p){if(!m){layout(two,true);m=move(bird,function(){var b=line(fresh[0][1])[0];return spot(fresh[0][0],b[0],b[1])})}m(p)}})()]);
  fresh.forEach(function(l,i){if(i)parts.push([200,move(bird,function(){var b=line(l[1])[0];return spot(l[0],b[0],b[1])},10)]);parts.push([l[1].length>1?700:760,draws(l[0],l[1],bird)])});
  parts.push([260,move(bird,function(){return[cells[5].x+20,96]},-8)]);parts.push([900,(function(){var m;return function(p){bird.classList.add('away');if(!m)m=move(bird,function(){return[600,-150]},-30);m(p)}})()])}
function show(h,m){var t=(h%12||12)+':'+('0'+m).slice(-2);return(t.length<5?['']:[]).concat(t.split(''),h<12?'AM':'PM')}
var is=-1,timer=0,shift=0,day='';
LOOK.time=function(d){shift=d-Date.now();clearTimeout(timer);timer=setTimeout(turn,60030-d.getSeconds()*1000-d.getMilliseconds());
  var n=d.getHours()*60+d.getMinutes();if(n===is)return;day=d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});var next=is>=0&&n===(is+1)%1440;is=n;want=show(d.getHours(),d.getMinutes());box.dataset.time=want.slice(0,5).join('')+' '+want[5];meeting();
  if(run)done();var list=cells.map(function(e,i){return[e,want[i]]}).filter(function(l){return l[0].char!==l[1]});
  if(!next||!list.length||!seen())return done();
  at=0;since=performance.now();run=1;(n%60||birdHere()?minute:hour)(list,!!want[0]);
  frame()};
function turn(){LOOK.time(new Date(Date.now()+shift))}
document.addEventListener('visibilitychange',function(){if(run&&document.hidden)done();if(is>=0)turn()});
// The bird of a small play is the same one: it cannot be in two places
function birdHere(){var v=document.querySelector('#pHome video.on');return!!v&&/\/bird/.test(v.dataset.src||'')}

// --- the next meeting: its time, and from ten minutes before it how long it still is. By numbers that are old it is only a time
var M=null;
LOOK.meet=function(v){M=v;meeting()};
function meeting(){if(!M)return;var m=/^(\d+):(\d\d)$/.exec(M.time||''),left=m&&is>=0&&!LOOK.old?(m[1]%12+(M.half==='PM'?12:0))*60+ +m[2]-is:99,near=left<=10&&left>-5,none=!M.time&&!M.none;$('ml').textContent=none?day:'Next meeting';
  $('mt').textContent=near?left>0?'in '+left+' min':'now':M.time||(M.none?'None left':'');$('mh').textContent=near?'':M.time?M.half:'';$('meet').classList.toggle('near',near)}
})();
