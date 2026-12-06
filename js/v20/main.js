/*!
 * 삼국지-꼬마영지전 v2.0 — 부트 · 루프 (main.js)
 */
(function (global) {
  'use strict';

  const YE = global.YE, YR = global.YR, YUI = global.YUI;
  let last = 0, saveT = 0;

  const isStarted = () => !!YE.s && document.getElementById('scrGame').classList.contains('active');

  function boot() {
    YR.init(document.getElementById('cv'));
    YUI.init();
    document.getElementById('btnContinue').hidden = !YE.hasSave();
    document.getElementById('btnSound').innerHTML =
      `<svg class="ic"><use href="#${global.YJSfx && YJSfx.isMuted() ? 'ic-mute' : 'ic-sound'}"/></svg>`;

    /* 뒤로가기 — 판을 나가지 않고 일시정지 */
    try { history.pushState({ yj: 1 }, ''); } catch (e) { }
    global.addEventListener('popstate', () => {
      if (!isStarted()) return;
      try { history.pushState({ yj: 1 }, ''); } catch (e) { }
      document.getElementById('btnPause').click();
    });

    global.addEventListener('resize', () => { YR.resize(); });
    global.addEventListener('orientationchange', () => setTimeout(() => YR.resize(), 200));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && isStarted() && YE.s && !YE.s.over) YE.save();
    });

    /* PWA */
    if ('serviceWorker' in navigator) {
      global.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { });
      });
    }

    global.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__yjInstall = e; });

    last = performance.now();
    requestAnimationFrame(loop);
  }

  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    const s = YE.s;
    if (s && !s.over && !s.paused && !s.cardOffer) {
      YE.tick(dt);
      YE.autoTick();
      saveT += dt;
      if (saveT > 8) { saveT = 0; YE.save(); }
    }
    YR.draw(t);
    YUI.frame(t, dt);
    requestAnimationFrame(loop);
  }

  /* 테스트 · 디버그 훅 */
  global.YJ20 = {
    E: YE, R: YR, U: YUI,
    startGame(opts) { YUI.startGame(opts); },
    get started() { return isStarted(); },
  };
  global.YJ = global.YJ20;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
