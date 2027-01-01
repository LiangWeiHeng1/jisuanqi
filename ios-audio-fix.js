/* ==========================================================================
   ios-audio-fix.js —— 让这个页面在 iPhone / iPad 上有声音（不动界面）
   --------------------------------------------------------------------------
   用法（两步）：
     1. 这个文件放到仓库根目录，和 index.html 并排；
     2. 在 index.html 的 </body> 前面加一行：
            <script src="ios-audio-fix.js"></script>
   页面其它代码一行都不用动。安卓/桌面端直接 return，完全不动。

   做的事（跟 macaujc.com/open_video2/ 的路子一致：不碰媒体会话、不建 <audio>/<video>，
   所以灵动岛不会出现播放控件，声音只在网页的 AudioContext 里出）：
     · 把 AudioContext 抓下来；用户手势的那一格同步 resume（iOS 硬规则）
     · 静音帧唤醒 + 看门狗：来电/锁屏打断后自动补 resume
     · 地址加 ?iosfix=1 可在屏幕左下角看到状态条
   ========================================================================== */
(function () {
  'use strict';
  if (window.__iosfix_loaded) return;
  window.__iosfix_loaded = true;

  var isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent)
           || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (!isIOS) return;                       // 安卓 / 桌面：一个字都不动

  var LOG = /[?&]iosfix=1/.test(location.search);
  try { (window.__iosfix_log = window.__iosfix_log || []).push('loaded'); } catch (e) {}
  function log(s) {
    if (LOG && window.console) console.log('[iosfix] ' + s);
    try { (window.__iosfix_log = window.__iosfix_log || []).push(s); } catch (e) {}
  }

  /* ---------- ① 拦截 AudioContext：记下实例与 gainNode ---------- */
  var ORIG = window.AudioContext || window.webkitAudioContext;
  if (ORIG && !window.__iosfix_ctx) {
    function Patched(opts) {
      var c;
      try { c = new ORIG(opts); } catch (e) { c = new ORIG(); }
      window.__iosfix_ctx = c;
      try {
        c.addEventListener('statechange', function () { log('ctx → ' + c.state); });
      } catch (e) {}
      try {
        var cg = c.createGain.bind(c);
        c.createGain = function () {
          var g = cg.apply(null, arguments);
          window.__iosfix_gain = g;
          return g;
        };
      } catch (e) {}
      return c;
    }
    Patched.prototype = ORIG.prototype;
    try { window.AudioContext = Patched; } catch (e) {}
    try { window.webkitAudioContext = Patched; } catch (e) {}
    log('AudioContext hooked');
  }

  /* ---------- ② 解锁：必须在手势里同步执行 ---------- */
  var unlocked = false;
  function unlock() {
    var c = window.__iosfix_ctx;
    if (!c) return;
    try { if (c.state !== 'running') c.resume(); } catch (e) {}
    /* 1 帧静音：把音频硬件叫醒，老 Safari 的经典手法 */
    try {
      var b = c.createBuffer(1, 1, c.sampleRate || 44100);
      var s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      s.start(0);
    } catch (e) {}
    if (!unlocked) {
      unlocked = true;
      /* 只在首次解锁时把音量拉回 1，避免跟页面自己的静音按钮打架 */
      try {
        if (window.__iosfix_gain && window.__iosfix_gain.gain.value === 0) {
          window.__iosfix_gain.gain.value = 1;
        }
      } catch (e) {}
      log('unlocked: ' + c.state);
    }
  }

  /* ---------- ③ 手势面铺到最广：手指碰一下 / 滑一下 / 点一下都算 ---------- */
  var EVENTS = ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'click', 'keydown', 'wheel'];
  EVENTS.forEach(function (t) {
    window.addEventListener(t, unlock, { capture: true, passive: true });
    document.addEventListener(t, unlock, { capture: true, passive: true });
  });

  /* 切回前台 / 页面恢复时再补一刀 */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) unlock(); });
  window.addEventListener('pageshow', unlock);
  window.addEventListener('focus', unlock);

  /* ---------- ④ 看门狗：来电/锁屏打断后 iOS 不会自己恢复 ---------- */
  setInterval(function () {
    var c = window.__iosfix_ctx;
    if (c && (c.state === 'suspended' || c.state === 'interrupted')) {
      try { c.resume(); } catch (e) {}
    }
  }, 2000);

  /* ---------- ⑤ 面板：?iosfix=1 ---------- */
  if (LOG) {
    function show() {
      var box = document.getElementById('__iosfix_box');
      if (!box) {
        box = document.createElement('div');
        box.id = '__iosfix_box';
        box.style.cssText = 'position:fixed;left:6px;bottom:6px;right:6px;z-index:99999;'
          + 'font:11px/1.5 ui-monospace,Menlo,monospace;color:#25e889;background:rgba(0,0,0,.85);'
          + 'padding:6px 8px;border-radius:8px;white-space:pre-wrap;pointer-events:none';
        (document.body || document.documentElement).appendChild(box);
      }
      var c = window.__iosfix_ctx, g = window.__iosfix_gain;
      box.textContent =
        'iosfix 已装载\n'
        + 'ctx   : ' + (c ? c.state + ' @' + c.sampleRate : '未创建') + '\n'
        + 'gain  : ' + (g ? g.gain.value : 'n/a') + '\n'
        + '解锁  : ' + (unlocked ? '是' : '否（还没碰过屏幕）') + '\n'
        + '日志  : ' + (window.__iosfix_log || []).slice(-4).join(' | ');
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { setInterval(show, 500); });
    } else {
      setInterval(show, 500);
    }
  }
})();
