function player(src) {
  // A video over the page, from the Show's own storage. A tap shows the controls and a tap beside them hides them; it closes with
  // the cross, at its end, on a fault, or after five minutes on pause. document.getElementById('v').cmd(what, seconds) steers it:
  // hold and release stand around everything the Show hears and says, so it never hears its own video
  var d = document, old = d.getElementById('v'), seen = window.videoAt || {};
  if (old) old.cmd('stop');
  var box = d.createElement('div'); box.id = 'v';
  box.innerHTML = '<style>#v{position:fixed;left:0;top:0;width:100%;height:100%;background:#000;z-index:99;font-family:Roboto,sans-serif;color:#fff;touch-action:none;user-select:none;-webkit-user-select:none}'
    + '#v video{width:100%;height:100%;display:block}#v .c{position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .2s}#v.on .c{opacity:1;pointer-events:auto}'
    + '#v b{position:absolute;top:112px;width:150px;height:150px;border-radius:75px;background:rgba(20,22,40,.86);display:flex;align-items:center;justify-content:center;flex-direction:column;font-size:28px;font-weight:600}#v b.on{background:#5b52a8}'
    + '#v svg{width:64px;height:64px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}#v .p svg{width:92px;height:92px;fill:#fff;stroke:none}#v .x{left:auto;right:26px;top:26px;width:92px;height:92px}#v .x svg{width:48px;height:48px}'
    + '#v .bar{position:absolute;left:150px;right:150px;top:318px;height:80px}#v .bar i{position:absolute;left:0;top:34px;height:12px;border-radius:6px;width:100%;background:rgba(255,255,255,.35)}#v .bar .f{width:100%;background:#ffd37a;transform-origin:0 0;transform:scaleX(0)}'
    + '#v .k{position:absolute;top:20px;width:40px;height:40px;margin-left:-20px;border-radius:20px;background:#ffd37a}#v u{position:absolute;top:338px;font-size:32px;line-height:40px;text-decoration:none}</style>'
    + '<video></video><div class="c"><b class="r" style="left:190px"><svg viewBox="0 0 24 24"><path d="M11 6l-7 6 7 6zM20 6l-7 6 7 6z"/></svg>10 s</b><b class="p" style="left:405px"></b>'
    + '<b class="w" style="left:620px"><svg viewBox="0 0 24 24"><path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/></svg>10 s</b><b class="x"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></b>'
    + '<u class="a" style="left:36px"></u><div class="bar"><i></i><i class="f"></i><div class="k"></div></div><u class="z" style="right:36px"></u></div>';
  var $ = function (c) { return box.querySelector(c); }, v = $('video'), bar = $('.bar'), hide = 0, hold = 0, idle = 0, drag = false;
  var time = function (s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
  function draw() {
    var n = v.duration || 0, part = n ? v.currentTime / n : 0;
    $('.f').style.transform = 'scaleX(' + part + ')'; $('.k').style.left = part * 100 + '%'; $('.a').textContent = time(v.currentTime); $('.z').textContent = time(n);
  }
  function button() { $('.p').innerHTML = '<svg viewBox="0 0 24 24"><path d="' + (v.paused ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z') + '"/></svg>'; }
  function show() { box.classList.add('on'); draw(); clearTimeout(hide); hide = setTimeout(function () { if (!v.paused && !drag) box.classList.remove('on'); }, 4000); }
  function to(s) { v.currentTime = Math.max(0, Math.min((v.duration || 1) - .3, s)); draw(); }
  function close(ended) {
    clearTimeout(hide); clearTimeout(hold); clearTimeout(idle); v.onerror = v.onended = v.onpause = v.onplay = null;      // the pause below comes in later, and would close it once more
    seen = {}; if (!ended && v.currentTime > 5) seen[src] = v.currentTime; window.videoAt = seen;          // asked for again, it goes on from here
    v.pause(); v.removeAttribute('src'); v.load(); box.remove();
  }
  function release() { clearTimeout(hold); hold = 0; start(); }
  function start() { v.play().catch(function () { if (!hold) show(); }); }
  box.cmd = function (what, n) {
    if (what === 'stop') return close();
    if (what === 'hold') { if (!v.paused || hold) { v.pause(); clearTimeout(hold); hold = setTimeout(release, 60000); } return; }
    if (what === 'release') { if (hold) release(); return; }
    if (what === 'pause') { clearTimeout(hold); hold = 0; v.pause(); } else if (what === 'play') { if (!hold) start(); }
    else if (what === 'over') { to(0); if (!hold) start(); } else to(v.currentTime + (what === 'back' ? -n : n));
    show();
  };
  box.state = function () { return hold ? 'held' : v.paused ? 'paused' : 'on'; };
  v.onplay = function () { clearTimeout(idle); button(); }; v.onpause = function () { button(); clearTimeout(idle); idle = setTimeout(close, 300000); };
  v.ontimeupdate = function () { if (box.classList.contains('on') && !drag) draw(); };
  v.onended = function () { close(true); }; v.onerror = function () { close(true); };
  v.onloadedmetadata = function () { var at = seen[src]; if (at && at < v.duration - 5) v.currentTime = at; };
  // The page under it must not see any of this: it swipes
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (k) { box.addEventListener(k, function (e) { e.stopPropagation(); }); });
  var along = function (e) { var r = bar.getBoundingClientRect(); to((e.clientX - r.left) / r.width * (v.duration || 0)); };
  bar.addEventListener('pointerdown', function (e) { drag = true; try { bar.setPointerCapture(e.pointerId); } catch (_) {} along(e); show(); });
  bar.addEventListener('pointermove', function (e) { if (drag) along(e); });
  ['pointerup', 'pointercancel'].forEach(function (k) { bar.addEventListener(k, function () { drag = false; show(); }); });
  box.addEventListener('click', function (e) {
    var b = e.target.closest('b');
    if (e.target.closest('.bar')) return;
    if (!b) { if (box.classList.contains('on') && !v.paused) box.classList.remove('on'); else show(); return; }
    if (b.classList.contains('p')) { clearTimeout(hold); hold = 0; }      // the user's finger goes before what the Show is doing
    b.classList.add('on'); setTimeout(function () { b.classList.remove('on'); }, 160);
    box.cmd(b.classList.contains('r') ? 'back' : b.classList.contains('w') ? 'ahead' : b.classList.contains('x') ? 'stop' : v.paused ? 'play' : 'pause', 10);
  });
  d.body.appendChild(box); button(); v.src = src; start();
}
