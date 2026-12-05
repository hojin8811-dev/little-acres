/*!
 * 삼국지 꼬마 영지전 v2 — 경량 효과음 (sfx.js)
 * ---------------------------------------------------------------
 * 오디오 파일 없이 Web Audio API 로 합성한다 (출진·칼부딪힘·스킬·승전고·경보).
 * 브라우저 자동재생 정책 때문에 첫 사용자 제스처에서 AudioContext 를 깨운다.
 * 기본 ON, 상단 🔊 버튼으로 끄고 켜며 상태는 localStorage 에 남는다.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const MUTE_KEY = 'yj_sound';
  let ctx = null, master = null, noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '0'; } catch (e) { }
  const last = {};
  const THROTTLE = { clash: 130, march: 250, alarm: 2600, capture: 300, event: 400, click: 60, skill: 220 };

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.32;
        master.connect(ctx.destination);
      } catch (e) { ctx = null; return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { } }
    return ctx;
  }

  function noiseBuffer(c) {
    if (noiseBuf) return noiseBuf;
    const len = Math.floor(c.sampleRate * 0.25);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function blip(c, freq, dur, type, gain, slideTo, delay) {
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain == null ? 0.35 : gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(c, dur, freq, q, gain, type, delay) {
    const t0 = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = noiseBuffer(c);
    const f = c.createBiquadFilter(); f.type = type || 'bandpass';
    f.frequency.value = freq || 1200; f.Q.value = q || 1;
    const g = c.createGain();
    g.gain.setValueAtTime(gain == null ? 0.4 : gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }

  const FNS = {
    click(c) { blip(c, 520, 0.05, 'triangle', 0.18); },
    march(c) {
      noise(c, 0.20, 700, 0.7, 0.22, 'bandpass');
      blip(c, 280, 0.14, 'triangle', 0.28, 520);
      noise(c, 0.12, 300, 0.6, 0.16, 'lowpass', 0.09);
    },
    clash(c) {
      noise(c, 0.07, 2100, 1.4, 0.40);
      blip(c, 150, 0.06, 'square', 0.16, 80);
      noise(c, 0.05, 900, 1.0, 0.18, 'bandpass', 0.035);
    },
    skill(c) {
      blip(c, 380, 0.38, 'sawtooth', 0.30, 1100);
      blip(c, 570, 0.30, 'triangle', 0.22, 1600, 0.03);
      noise(c, 0.30, 3200, 0.8, 0.16, 'highpass', 0.02);
    },
    capture(c) {
      [660, 880, 1320].forEach((f, i) => blip(c, f, 0.16, 'triangle', 0.26, null, i * 0.075));
    },
    victory(c) {
      [523, 659, 784, 1047].forEach((f, i) => blip(c, f, 0.32, 'triangle', 0.30, null, i * 0.13));
      noise(c, 0.5, 2600, 0.8, 0.12, 'highpass', 0.42);
    },
    defeat(c) {
      [392, 330, 262, 196].forEach((f, i) => blip(c, f, 0.34, 'sawtooth', 0.22, f * 0.94, i * 0.15));
    },
    alarm(c) {
      for (let i = 0; i < 3; i++) {
        blip(c, 740, 0.16, 'square', 0.24, null, i * 0.30);
        blip(c, 560, 0.16, 'square', 0.22, null, i * 0.30 + 0.15);
      }
    },
    event(c) {
      [784, 988, 1175, 1568].forEach((f, i) => blip(c, f, 0.22, 'triangle', 0.22, null, i * 0.085));
    },
    upgrade(c) {
      blip(c, 330, 0.16, 'square', 0.18, 660);
      blip(c, 660, 0.18, 'triangle', 0.16, null, 0.10);
    },
  };

  const SFX = {
    play(name) {
      if (muted) return false;
      const c = ensure();
      if (!c) return false;
      const fn = FNS[name];
      if (!fn) return false;
      const now = (global.performance && performance.now()) || Date.now();
      const gap = THROTTLE[name] || 60;
      if (last[name] && now - last[name] < gap) return false;
      last[name] = now;
      try { fn(c); } catch (e) { return false; }
      return true;
    },
    unlock() { ensure(); return !!ctx; },
    toggle() {
      SFX.setMuted(!muted);
      if (!muted) SFX.play('click');
      return muted;
    },
    setMuted(b) {
      muted = !!b;
      try { localStorage.setItem(MUTE_KEY, muted ? '0' : '1'); } catch (e) { }
      if (!muted) ensure();
      return muted;
    },
    isMuted() { return muted; },
    hasContext() { return !!ctx; },
    state() { return ctx ? ctx.state : 'none'; },
    names() { return Object.keys(FNS); },
  };

  global.YJSfx = SFX;
})(window);
