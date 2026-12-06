/*!
 * 삼국지 꼬마 영지전 v3 — 미니 전장 연출 (battlefx.js)
 * ---------------------------------------------------------------
 * 전투 카드의 캔버스에 병종 스프라이트 대열이 실제로 맞붙는 장면을 그린다.
 *  - 병종별 보행/공격 모션 · 검기 호 · 창 찌르기 · 화살비 · 기병 돌진 잔상
 *  - 병사가 한 명씩 쓰러지고 밀려나는 모션 · 피격 백색 플래시 · 셰이크
 *  - 상성 태그(특효/취약/방어) 팝업 · 치명타 금빛 스파크
 *  - 분노 스킬 컷인 + 병종/스킬 타입별 전장 이펙트
 *  - 승리 시 깃발 꽂기 · 금빛 승전 연출
 * 데이터(YD.UNITS / YD.HEROES)만 읽고, 전투 수치는 engine 의 simulateBattle
 * 프레임(tl.frames)을 그대로 따라간다. 그래서 HP바와 연출이 어긋나지 않는다.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const YD = global.YD;

  const FALLBACK_ART = {
    shield: 'assets/units/shield.webp', spear: 'assets/units/spear.webp',
    bow: 'assets/units/bow.webp', cavalry: 'assets/units/cavalry.webp',
  };

  function art() { return global.YJArt || null; }
  function getImg(src) { const A = art(); if (A) return A.img(src); return null; }
  function spriteSrc(unit, kind) {
    const A = art();
    const a = A && A.units && A.units[unit] ? A.units[unit] : null;
    if (a) return kind === 'atk' ? a.atk : a.idle;
    return FALLBACK_ART[unit] || FALLBACK_ART.spear;
  }

  function sideOf(battle, s) {
    const tl = battle.tl;
    return {
      force: s === 'a' ? tl.a : tl.b,
      color: (s === 'a' ? battle.colorA : battle.colorB) || (s === 'a' ? '#e8524a' : '#3fc46a'),
      unit: (s === 'a' ? battle.aUnit : battle.bUnit) || 'spear',
      hero: s === 'a' ? battle.heroA : battle.heroB,
    };
  }

  function frameAt(tl, t) {
    const n = tl.frames.length;
    const fi = Math.max(0, Math.min(n - 1, Math.floor(t / 0.1)));
    const fr = tl.frames[fi];
    return { fi, ah: fr.ah, bh: fr.bh, a: fr.ah / Math.max(1, tl.a.maxHp), b: fr.bh / Math.max(1, tl.b.maxHp) };
  }

  function px(ctx, x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  function alpha(hex, a) {
    const h = String(hex || '#ffffff').replace('#', '');
    const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a})`;
  }

  /* 병사 한 명 — 스프라이트 + 보행/공격 모션 */
  function unitSoldier(ctx, unit, x, y, size, color, t, opts) {
    const A = art();
    const pose = opts.pose || (opts.atk ? 'attack' : 'idle');
    const kind = (pose === 'attack' || opts.atk) ? 'atk' : 'idle';
    let src = spriteSrc(unit, kind);
    let im = (opts.tintColor && A && A.tinted) ? A.tinted(src, opts.tintColor, 0.24) : getImg(src);
    if (!im || !im.complete || !im.naturalWidth) im = getImg(spriteSrc(unit, 'idle'));

    let bob = opts.bob == null ? Math.sin(t * 8 + (opts.phase || 0)) * size * 0.035 : opts.bob;
    let lean = opts.lean || 0, sx = 1, sy = 1, back = 0;
    if (pose === 'walk') {
      // 보행/질주: 다리 교차 바운스 + 전방 기울임
      bob = Math.abs(Math.sin(t * 9 + (opts.phase || 0))) * size * 0.075;
      lean = (opts.dir || 1) * 0.045;
    } else if (pose === 'attack') {
      bob = -size * 0.05; lean = (opts.dir || 1) * 0.11;
    } else if (pose === 'guard') {
      sy = 0.90; bob = size * 0.03; back = (opts.dir || 1) * -2;
    }
    px(ctx, x - size * 0.26, y + size * 0.40, size * 0.52, size * 0.10, 'rgba(0,0,0,.34)');

    ctx.save();
    ctx.translate(x + back, y + bob);
    if (lean) ctx.rotate(lean);
    if (sy !== 1) ctx.scale(sx, sy);
    if (opts.rot) ctx.rotate(opts.rot);
    if (opts.sink) ctx.translate(0, opts.sink);
    if (im && im.complete && im.naturalWidth) {
      ctx.drawImage(im, -size / 2, -size * 0.52, size, size);
      if (opts.flash > 0 && A && A.whiteSprite) {
        const w = A.whiteSprite(spriteSrc(unit, 'idle'));
        if (w) {
          ctx.globalAlpha = Math.min(0.34, opts.flash * 0.4);
          ctx.drawImage(w, -size / 2, -size * 0.52, size, size);
          ctx.globalAlpha = 1;
        }
      }
    } else {
      px(ctx, -size * 0.14, -size * 0.18, size * 0.28, size * 0.38, color);
      px(ctx, -size * 0.11, -size * 0.36, size * 0.22, size * 0.18, '#e8dcc0');
    }
    ctx.restore();

    // 가드 자세 — 방패를 앞으로 내밀고 웅크린다
    if (pose === 'guard') {
      const d = opts.dir || 1, sw = size * 0.22, sh = size * 0.34;
      const gx = x + d * size * 0.26, gy = y + size * 0.10;
      ctx.fillStyle = 'rgba(20,14,8,.8)';
      ctx.fillRect(gx - sw / 2, gy - sh / 2, sw, sh);
      ctx.fillStyle = '#8ea6c4';
      ctx.fillRect(gx - sw / 2 + 1, gy - sh / 2 + 1, sw - 2, sh - 3);
      ctx.fillStyle = '#e8c86a';
      ctx.fillRect(gx - sw / 2 + 1, gy - sh / 2 + 1, sw - 2, 1);
      if (opts.flash > 0) {
        ctx.strokeStyle = `rgba(255,246,210,${opts.flash * 0.9})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(gx, gy, size * 0.26, -1.0, 1.0); ctx.stroke();
      }
    }
    // 보행 먼지
    if (pose === 'walk' && opts.dust !== false) {
      const k = ((t * 2.6 + (opts.phase || 0) * 0.4) % 1);
      const ppx = x - (opts.dir || 1) * size * 0.2, ppy = y + size * 0.42;
      px(ctx, ppx - 1 + k * 3, ppy - k * 3, 2, 2, `rgba(206,190,150,${0.5 * (1 - k)})`);
    }
  }

  function flag(ctx, x, baseY, h, color, t) {
    px(ctx, x, baseY - h, Math.max(1, h * 0.06), h, '#d9c9a0');
    const wave = Math.sin(t * 6 + x * 0.1) * h * 0.12;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    ctx.lineTo(x + h * 0.5, baseY - h + h * 0.1 + wave);
    ctx.lineTo(x, baseY - h * 0.62);
    ctx.closePath(); ctx.fill();
  }

  /* ---------- 스킬 컷인 ---------- */
  function skillCutin(ctx, W, H, battle, side, age, bf) {
    const hero = side === 'a' ? battle.heroA : battle.heroB;
    const H2 = hero ? YD.HEROES.find(h => h.id === hero) : null;
    const S = sideOf(battle, side);
    const unitName = (YD.UNITS[S.unit] || {}).name || '';
    const k = Math.min(1, age / 0.16) * (age > 1.0 ? Math.max(0, 1 - (age - 1.0) / 0.35) : 1);
    if (k <= 0) return;
    const left = battle.pSide === side;
    const ease = 1 - Math.pow(1 - Math.min(1, age / 0.22), 3);

    ctx.save();
    ctx.fillStyle = `rgba(4,3,2,${0.74 * k})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.55 * k;
    ctx.strokeStyle = alpha(left ? '#ffe6a2' : S.color, 0.9);
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 / 16) * i + age * 1.8;
      ctx.beginPath();
      ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(W / 2 + Math.cos(a) * W * 0.7, H / 2 + Math.sin(a) * H * 0.9);
      ctx.lineWidth = i % 2 ? 1 : 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const bh = H * 0.34;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-0.05);
    const bw = W * 1.5 * ease;
    const grd = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    grd.addColorStop(0, 'rgba(255,242,196,.98)');
    grd.addColorStop(0.5, 'rgba(232,200,106,.97)');
    grd.addColorStop(1, 'rgba(170,124,38,.97)');
    ctx.fillStyle = grd;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.fillStyle = 'rgba(60,36,8,.75)';
    ctx.fillRect(-bw / 2, -bh / 2, bw, 1.5);
    ctx.fillRect(-bw / 2, bh / 2 - 1.5, bw, 1.5);
    ctx.restore();

    const ph = H * 0.94;
    const offX = (1 - ease) * (left ? -W * 0.5 : W * 0.5);
    const pxX = left ? W * 0.10 + offX : W * 0.90 - ph * 0.62 + offX;
    const pyY = -H * 0.06;
    if (H2) {
      const sp = getImg(H2.portrait);
      if (sp && sp.complete && sp.naturalWidth) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
        ctx.drawImage(sp, pxX, pyY, ph * 0.64, ph);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,235,170,.9)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(pxX, pyY, ph * 0.64, ph);
      }
    }

    const tx = left ? W * 0.44 : W * 0.14;
    ctx.textAlign = left ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(8, Math.round(H * 0.115))}px 'Gowun Dodum',sans-serif`;
    ctx.fillStyle = 'rgba(70,44,10,.92)';
    ctx.fillText(H2 ? H2.name : unitName, left ? tx : W - tx, H * 0.42);
    ctx.font = `700 ${Math.max(11, Math.round(H * 0.17))}px 'Jua',sans-serif`;
    ctx.fillStyle = '#3a2408';
    ctx.fillText(H2 ? H2.active.name : '필살의 일격', left ? tx : W - tx, H * 0.57);
    ctx.font = `700 ${Math.max(7, Math.round(H * 0.09))}px 'Gowun Dodum',sans-serif`;
    ctx.fillStyle = 'rgba(90,60,20,.85)';
    ctx.fillText('분노 100 · 발동!', left ? tx : W - tx, H * 0.69);

    ctx.globalAlpha = 0.5 * k;
    ctx.strokeStyle = 'rgba(255,255,255,.65)';
    for (let i = 0; i < 7; i++) {
      const yy = (H * 0.1) + i * (H * 0.13);
      const len = W * (0.14 + 0.1 * ((i * 7) % 3));
      const sx = left ? W - (age * 340 + i * 40) % (W + 60) : -20 + (age * 340 + i * 40) % (W + 60);
      ctx.beginPath(); ctx.moveTo(sx, yy); ctx.lineTo(sx + (left ? -len : len), yy); ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (age < 0.12) {
      ctx.fillStyle = `rgba(255,248,220,${0.75 * (1 - age / 0.12)})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  /* 스킬 타입별 전장 전체 이펙트 */
  function skillFieldFx(ctx, W, H, baseY, side, type, age, color, leftSide) {
    if (age > 1.0) return;
    const k = 1 - age / 1.0;
    const dir = leftSide ? 1 : -1;
    const x0 = leftSide ? W * 0.34 : W * 0.66;
    ctx.save();
    if (type === 'aoe' || type === 'burst') {
      // 충격파 링 + 화면 플래시
      for (let i = 0; i < 3; i++) {
        const r = (age * 320 + i * 26) % (W * 0.75);
        ctx.strokeStyle = alpha(color, k * (0.5 - i * 0.12));
        ctx.lineWidth = 3 - i;
        ctx.beginPath(); ctx.arc(x0, baseY - 12, r, 0, Math.PI * 2); ctx.stroke();
      }
      if (age < 0.14) { ctx.fillStyle = `rgba(255,240,200,${0.5 * (1 - age / 0.14)})`; ctx.fillRect(0, 0, W, H); }
      if (type === 'burst') {
        ctx.strokeStyle = alpha('#fff3c4', k);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x0 - dir * 10, baseY - 34);
        ctx.lineTo(x0 + dir * W * 0.32, baseY + 6);
        ctx.stroke();
      }
    } else if (type === 'volley') {
      for (let i = 0; i < 14; i++) {
        const px0 = x0 + dir * (20 + i * 9);
        const py0 = -10 + ((age * 500 + i * 37) % (baseY + 20));
        ctx.strokeStyle = `rgba(255,240,190,${0.75 * k})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px0 + dir * 6, py0 + 10); ctx.stroke();
      }
    } else if (type === 'heal' || type === 'warcry') {
      for (let i = 0; i < 12; i++) {
        const px0 = x0 + dir * ((i % 6) * 12 - 30);
        const py0 = baseY - ((age * 90 + i * 13) % 60);
        px(ctx, px0, py0, 2, 2, alpha(type === 'heal' ? '#8ef0bb' : '#ffd166', k));
      }
    } else if (type === 'guard') {
      ctx.strokeStyle = alpha('#ffe6a2', k * 0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x0, baseY - 12, 22 + age * 22, -Math.PI * 0.75, Math.PI * 0.75);
      ctx.stroke();
    } else if (type === 'weaken') {
      ctx.fillStyle = alpha('#b48cff', k * 0.25);
      ctx.beginPath(); ctx.ellipse(x0, baseY - 8, 40 + age * 40, 14 + age * 8, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- 승리 연출 ---------- */
  function victoryScene(ctx, W, H, baseY, battle, bf, t) {
    const age = t - bf.victory.at;
    if (age > 2.4) return;
    const win = bf.victory.side === battle.pSide;
    const k = Math.min(1, age / 0.25);
    ctx.save();
    ctx.fillStyle = `rgba(10,6,2,${0.35 * k})`;
    ctx.fillRect(0, 0, W, H);
    // 깃발 꽂기
    if (win) {
      const grow = Math.min(1, age / 0.5);
      const winColor = sideOf(battle, battle.pSide).color || '#3fc46a';
      flag(ctx, W / 2, baseY + 10, 34 * grow, winColor, t);
      for (let i = 0; i < 16; i++) {
        const px0 = (i * 37 + 11) % W;
        const py0 = ((age * 120 + i * 23) % H);
        px(ctx, px0, py0, 2, 2, `rgba(255,${200 + (i % 3) * 20},120,${0.9 - age / 2.6})`);
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(14, Math.round(H * 0.2))}px 'Jua',sans-serif`;
    const msg = win ? '승리!' : '패배…';
    ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(0,0,0,.65)';
    ctx.fillText(msg, W / 2 + 2, H * 0.30 + 2);
    ctx.fillStyle = win ? '#ffe9b0' : '#ffb0a4';
    ctx.fillText(msg, W / 2, H * 0.30);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /* ---------- v4 · 군주 책략 연출 ---------- */
  function strategyFieldFx(ctx, W, H, baseY, id, side, age, color, leftSide) {
    if (age > 1.6) return;
    const k = Math.max(0, 1 - age / 1.6);
    const dir = leftSide ? 1 : -1;
    const mineX = leftSide ? W * 0.28 : W * 0.72;
    const foeX = leftSide ? W * 0.72 : W * 0.28;
    ctx.save();
    if (id === 'fire' || id === 'firestorm') {
      const fg = ctx.createLinearGradient(0, H, 0, H * 0.45);
      fg.addColorStop(0, `rgba(255,90,20,${0.42 * k})`);
      fg.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = fg; ctx.fillRect(0, H * 0.35, W, H * 0.65);
      for (let i = 0; i < 22; i++) {
        const bx = foeX + Math.sin(i * 2.7 + age * 9) * W * (0.10 + (i % 4) * 0.06);
        const by = baseY + 8 - ((age * 90 + i * 13) % (H * 0.55));
        const fs = 3 + (i % 3) * 2;
        px(ctx, bx, by, fs, fs * 1.4, i % 2 ? `rgba(255,120,40,${0.85 * k})` : `rgba(255,210,90,${0.8 * k})`);
      }
      if (age < 0.16) { ctx.fillStyle = `rgba(255,140,40,${0.35 * (1 - age / 0.16)})`; ctx.fillRect(0, 0, W, H); }
    } else if (id === 'charge' || id === 'tiger') {
      for (let i = 0; i < 14; i++) {
        const y = baseY - 6 - (i % 7) * 5;
        const x = mineX + dir * ((age * 420 + i * 23) % (W * 0.55));
        ctx.strokeStyle = `rgba(255,225,120,${0.75 * k})`;
        ctx.lineWidth = i % 3 ? 1 : 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * (8 + (i % 4) * 5), y); ctx.stroke();
      }
      ctx.strokeStyle = `rgba(255,240,170,${0.8 * k})`;
      ctx.lineWidth = 3;
      for (let r = 0; r < 2; r++) {
        ctx.beginPath(); ctx.arc(mineX, baseY - 12, 18 + age * 50 + r * 14, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (id === 'plunder') {
      // 동탁 — 보라 강타 + 금화가 튄다
      const rg = ctx.createRadialGradient(foeX, baseY - 10, 2, foeX, baseY - 10, W * 0.3);
      rg.addColorStop(0, `rgba(190,130,255,${0.45 * k})`);
      rg.addColorStop(1, 'rgba(120,60,200,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 14; i++) {
        const x = foeX + Math.sin(i * 1.9 + age * 7) * W * 0.18;
        const y = baseY - ((age * 90 + i * 21) % 46);
        px(ctx, x, y, 3, 3, `rgba(255,214,110,${0.85 * k})`);
      }
    } else if (id === 'muster') {
      // 원소 — 깃발이 흔들리고 금빛이 번진다
      for (let i = 0; i < 3; i++) {
        const x = mineX + (i - 1) * 22, y = baseY - 20 - (i % 2) * 6;
        ctx.strokeStyle = `rgba(255,230,140,${0.8 * k})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 20); ctx.stroke();
        ctx.fillStyle = `rgba(255,200,90,${0.7 * k})`;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12 + Math.sin(age * 8 + i) * 3, y + 4); ctx.lineTo(x, y + 9); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = `rgba(255,226,150,${0.7 * k})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mineX, baseY - 12, 20 + age * 44, 0, Math.PI * 2); ctx.stroke();
    } else if (id === 'oath') {
      // 촉 — 초록·금빛 결의의 고리
      ctx.strokeStyle = `rgba(150,255,190,${0.85 * k})`;
      ctx.lineWidth = 3;
      for (let r = 0; r < 3; r++) {
        ctx.beginPath(); ctx.arc(mineX, baseY - 10, 16 + age * 46 + r * 12, 0, Math.PI * 2); ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const x = mineX + ((i % 6) - 2.5) * 12;
        const y = baseY - ((age * 60 + i * 12) % 48);
        ctx.fillStyle = `rgba(200,255,220,${0.8 * k})`;
        ctx.fillRect(x, y, 2, 2);
      }
    } else {
      for (let i = 0; i < 14; i++) {
        const x = mineX + ((i % 7) - 3) * 13;
        const y = baseY - ((age * 70 + i * 11) % 55);
        const s = 3 + (i % 2) * 2;
        ctx.fillStyle = `rgba(140,240,185,${0.8 * k})`;
        ctx.fillRect(x, y, s, s * 0.4); ctx.fillRect(x + s * 0.3, y - s * 0.3, s * 0.4, s);
      }
      ctx.strokeStyle = `rgba(150,245,195,${0.85 * k})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(mineX, baseY - 10, 24 + age * 20, -Math.PI * 0.8, Math.PI * 0.8); ctx.stroke();
    }
    ctx.restore();
  }

  function draw(battle) {
    const cv = battle._canvas || (battle._canvas = global.YJUI && YJUI.battleCanvas);
    if (!cv) return;
    const cw = cv.clientWidth, ch = cv.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const W = cw, H = ch;
    const tl = battle.tl;
    const t = Math.max(0, Math.min(tl.dur, battle.t || 0));
    const fr = frameAt(tl, t);
    if (!battle._bf) battle._bf = {
      nums: [], lastA: tl.a.maxHp, lastB: tl.b.maxHp, skillSeen: 0, hitA: -9, hitB: -9,
      pendA: 0, pendB: 0, flushAt: 0, shake: 0, tickA: 0, tickB: 0,
      dead: [], nA: null, nB: null, tags: [], tagSeen: 0, skillFx: null, victory: null,
      atkAt: { a: -9, b: -9 }, guardAt: { a: -9, b: -9 }, skillAt: { a: -9, b: -9 },
      motion: { move: 0, attack: 0, guard: 0, skill: 0, hit: 0, dead: 0 }, moved: false,
      stratSeen: 0, stratFx: null,
    };
    const bf = battle._bf;

    const left = battle.pSide === 'a' ? 'a' : 'b';
    const right = left === 'a' ? 'b' : 'a';
    const L = sideOf(battle, left), R = sideOf(battle, right);

    // ---- 셰이크 ----
    bf.shake = Math.max(0, bf.shake - 0.055);
    ctx.save();
    if (bf.shake > 0.05) ctx.translate(Math.sin(t * 91) * bf.shake * 2.2, Math.cos(t * 77) * bf.shake * 1.6);

    // ---- 배경 ----
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#241a12');
    sky.addColorStop(0.42, '#3a2a1c');
    sky.addColorStop(0.7, '#4a3623');
    sky.addColorStop(1, '#33271a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(24,18,14,.65)';
    for (let i = 0; i < 6; i++) {
      const bx = (i * 70) % W, bw = 60 + (i * 23) % 50;
      ctx.beginPath();
      ctx.moveTo(bx - bw / 2, H * 0.68);
      ctx.lineTo(bx, H * 0.42 - (i % 2) * 8);
      ctx.lineTo(bx + bw / 2, H * 0.68);
      ctx.closePath(); ctx.fill();
    }
    px(ctx, 0, H * 0.68, W, H * 0.32, '#5a4526');
    px(ctx, 0, H * 0.68, W, 1, '#7a5f32');
    for (let i = 0; i < 34; i++) {
      px(ctx, (i * 41 + 7) % W, H * 0.71 + (i % 6) * 4, 2 + (i % 2), 1, i % 3 ? 'rgba(122,100,58,.45)' : 'rgba(70,54,30,.55)');
    }
    ctx.fillStyle = 'rgba(0,0,0,.16)';
    ctx.fillRect(0, 0, W * 0.16, H);
    ctx.fillRect(W * 0.84, 0, W * 0.16, H);

    const baseY = Math.round(H * 0.74);
    const frontGap = Math.max(14, W * 0.05);
    const frontL = W / 2 - frontGap, frontR = W / 2 + frontGap;
    const US = Math.max(28, Math.min(34, Math.round(H * 0.26)));   // v8 · 병사는 작고 아기자기하게(28~34px)
    const HB = heroBox(US);
    battle._sizes = { fieldH: H, soldier: US, cavalry: Math.round(US * 1.18), heroW: HB.w, heroH: HB.h };

    const approach = Math.min(1, t / 0.9);
    const ease = 1 - Math.pow(1 - approach, 2);
    const offL = -Math.min(60, W * 0.13) * (1 - ease), offR = Math.min(60, W * 0.13) * (1 - ease);
    const melee = t > 0.9;

    const kbA = Math.max(0, 1 - (t - bf.hitA) / 0.26);
    const kbB = Math.max(0, 1 - (t - bf.hitB) / 0.26);
    const flashA = Math.max(0, 1 - (t - bf.hitA) / 0.075);
    const flashB = Math.max(0, 1 - (t - bf.hitB) / 0.075);
    const kbL = left === 'a' ? kbA : kbB;
    const kbR = right === 'a' ? kbA : kbB;
    const flL = left === 'a' ? flashA : flashB;
    const flR = right === 'a' ? flashA : flashB;
    const offLA = offL - kbL * 7, offRA = offR + kbR * 7;

    const UL = YD.UNITS[L.unit] || { atkInterval: 1 };
    const UR = YD.UNITS[R.unit] || { atkInterval: 1 };
    const tickAtk = (unit, start) => t > start ? Math.floor((t - start) / (unit.atkInterval || 1)) : 0;
    const tkL = tickAtk(UL, melee ? 0.95 : 99);
    const tkR = tickAtk(UR, melee ? 0.95 : 99);
    let lungeL = 0, lungeR = 0, atkL = false, atkR = false;
    if (tkL > bf.tickA) { bf.tickA = tkL; bf.shake = 0.55; lungeL = 5; atkL = true; bf.atkAt.a = t; bf.motion.attack++; }
    if (tkR > bf.tickB) { bf.tickB = tkR; bf.shake = 0.55; lungeR = -5; atkR = true; bf.atkAt.b = t; bf.motion.attack++; }
    // 이동 모션 (접근 페이즈)
    if (!melee && !bf.moved) { bf.moved = true; bf.motion.move += 2; }
    // 동작 상태 판정
    const poseOf = key => {
      if (t - bf.skillAt[key] < 0.95) return 'skill';
      if (t - bf.atkAt[key] < 0.26) return 'attack';
      if (t - bf.guardAt[key] < 0.32) return 'guard';
      return melee ? 'idle' : 'walk';
    };
    const poseL = poseOf(left), poseR = poseOf(right);

    const nL = Math.max(0, Math.min(8, Math.ceil(fr[left] * 8)));
    const nR = Math.max(0, Math.min(8, Math.ceil(fr[right] * 8)));

    // 병사 사망 모션
    if (bf.nA == null) { bf.nA = nL; bf.nB = nR; }
    const spawnDead = (side, from, to, frontX, dir) => {
      const d = Math.max(0, from - to);
      for (let i = 0; i < d; i++) {
        bf.dead.push({
          side, x: frontX + dir * (i * 10 + Math.random() * 8),
          y: baseY - Math.random() * 6, at: t, dir,
        });
      }
      if (bf.dead.length > 14) bf.dead.splice(0, bf.dead.length - 14);
    };
    if (nL < bf.nA) { spawnDead('a', bf.nA, nL, frontL - 18 + offLA, -1); bf.nA = nL; bf.motion.dead += 1; bf.shake = Math.max(bf.shake, 0.7); }
    if (nR < bf.nB) { spawnDead('b', bf.nB, nR, frontR + 18 + offRA, 1); bf.nB = nR; bf.motion.dead += 1; bf.shake = Math.max(bf.shake, 0.7); }

    // 쓰러진 병사
    bf.dead.forEach(dd => {
      const age = t - dd.at;
      const S = sideOf(battle, dd.side);
      const rot = Math.min(1.25, age * 3.4) * dd.dir;
      const sink = Math.min(4, age * 10);
      const fade = age > 1.2 ? Math.max(0, 1 - (age - 1.2) / 1.4) : 1;
      ctx.globalAlpha = fade;
      unitSoldier(ctx, S.unit, dd.x, dd.y + sink, US * 0.8, S.color, t, { rot, sink, phase: 0, tintColor: dd.side === right ? S.color : null });
      ctx.globalAlpha = 1;
    });

    // 영웅 (스킬 시 점프 → 내려치기)
    const saL = t - bf.skillAt[left], saR = t - bf.skillAt[right];
    heroSprite(ctx, W * 0.09 + offLA * 0.3, baseY, L.hero, L.color, t, 'a', flL, saL < 0.9 ? saL : -1, US);
    heroSprite(ctx, W - W * 0.09 + offRA * 0.3, baseY, R.hero, R.color, t, 'b', flR, saR < 0.9 ? saR : -1, US);

    // 대열
    formation(ctx, frontL - 18 + offLA, baseY, L, -1, nL, t, lungeL, atkL, flL, left, US, poseL);
    formation(ctx, frontR + 18 + offRA, baseY, R, 1, nR, t, lungeR, atkR, flR, right, US, poseR);

    // 합동 후열
    if (battle.mix && battle.mix.length > 1 && fr[left] > 0) {
      const extra = battle.mix.filter(m => m.unit !== L.unit).slice(0, 2);
      extra.forEach((m, k) => {
        const n = Math.max(2, Math.min(4, Math.round((nL / battle.mix.length) + 1)));
        for (let i = 0; i < n; i++) {
          const x = frontL - 30 + offLA - i * 11 - k * 6;
          const y = baseY - 16 - k * 5;
          unitSoldier(ctx, m.unit, x, y, US * 0.62, L.color, t, { phase: i * 1.4 + k, flash: flL * 0.5 });
        }
      });
    }

    // 검기 · 창 찌르기 · 충돌 섬광
    if (melee && fr[left] > 0 && fr[right] > 0) {
      const spark = 0.5 + 0.5 * Math.sin(t * 22);
      for (let i = 0; i < 5; i++) {
        const sx = W / 2 + Math.sin((Math.floor(t * 12) + i) * 2.3) * 9;
        const sy = baseY - 8 + Math.cos((Math.floor(t * 12) + i) * 1.7) * 8;
        px(ctx, sx, sy, 2, 2, i === 0 ? '#fff8d8' : '#ffd166');
      }
      if (atkL || atkR) {
        const dir = atkL ? 1 : -1;
        const isSpear = (dir > 0 ? UL : UR).range === 1 && ((dir > 0 ? UL : UR).bonus || {}).cavalry;
        ctx.strokeStyle = `rgba(255,248,220,${0.9 * spark})`;
        ctx.lineWidth = isSpear ? 3 : 2;
        if (isSpear) {
          ctx.beginPath();
          ctx.moveTo(W / 2 - dir * 22, baseY - 4);
          ctx.lineTo(W / 2 + dir * 20, baseY - 16);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(W / 2, baseY - 14, 16 + (atkL ? lungeL : -lungeR) * 1.8, dir > 0 ? -1.5 : 1.6, dir > 0 ? 0.9 : -0.9, dir < 0);
          ctx.stroke();
        }
        for (let i = 0; i < 4; i++) px(ctx, W / 2 + dir * (5 + i * 4), baseY - 14 - i * 4, 1, 1, '#fff3c4');
      }
    }
    if (t > 0.88 && t < 1.6) {
      const k = (t - 0.88) / 0.72;
      for (let i = 0; i < 12; i++) {
        const s = 2 + (i % 3);
        px(ctx, W / 2 + (i % 2 ? 1 : -1) * (4 + i * 3), baseY + 8 - (i % 3) * 3 - k * 4, s, s, `rgba(200,170,120,${(1 - k) * 0.8})`);
      }
    }

    // 궁병 화살비
    arrowVolley(ctx, L, frontL - 12 + offLA, 1, t, melee, baseY, W);
    arrowVolley(ctx, R, frontR + 12 + offRA, -1, t, melee, baseY, W);

    // 기병 돌진 잔상
    if ((UL.move || 1) >= 2 && melee) chargeTrail(ctx, frontL - 34 + offLA, baseY, -1, t, L, US);
    if ((UR.move || 1) >= 2 && melee) chargeTrail(ctx, frontR + 34 + offRA, baseY, 1, t, R, US);

    // 데미지 → 플래시 · 넉백 · 숫자
    if (fr.ah < bf.lastA - 0.2) { bf.pendA += bf.lastA - fr.ah; bf.lastA = fr.ah; }
    if (fr.bh < bf.lastB - 0.2) { bf.pendB += bf.lastB - fr.bh; bf.lastB = fr.bh; }
    if (t >= bf.flushAt && (bf.pendA > 0.5 || bf.pendB > 0.5)) {
      if (bf.pendA > 0.5) {
        const dmg = Math.max(1, Math.round(bf.pendA));
        const crit = dmg > tl.a.maxHp * 0.10;
        bf.nums.push({ v: dmg, side: 'a', at: t, x: W / 2 - 22 - (bf.nums.length % 3) * 9, crit });
        bf.hitA = t; bf.guardAt.a = t; bf.motion.hit++; bf.motion.guard++;
        bf.shake = Math.max(bf.shake, crit ? 1.3 : 0.8);
        if (crit) hitSpark(ctx, W / 2 - 8, baseY - 16, '#ff6a5a', t);
        bf.pendA = 0;
      }
      if (bf.pendB > 0.5) {
        const dmg = Math.max(1, Math.round(bf.pendB));
        const crit = dmg > tl.b.maxHp * 0.10;
        bf.nums.push({ v: dmg, side: 'b', at: t, x: W / 2 + 22 + (bf.nums.length % 3) * 9, crit });
        bf.hitB = t; bf.guardAt.b = t; bf.motion.hit++; bf.motion.guard++;
        bf.shake = Math.max(bf.shake, crit ? 1.3 : 0.8);
        if (crit) hitSpark(ctx, W / 2 + 8, baseY - 16, '#ffd166', t);
        bf.pendB = 0;
      }
      bf.flushAt = t + 0.22;
    }
    if (bf.nums.length > 12) bf.nums = bf.nums.slice(-12);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    bf.nums.forEach(nu => {
      const age = t - nu.at;
      if (age < 0 || age > 0.95) return;
      const k = age / 0.95;
      const x = nu.x, y = baseY - 24 - k * 20;
      const sc = nu.crit ? 1.4 : 1;
      ctx.globalAlpha = 1 - k * 0.9;
      ctx.font = `700 ${Math.round(Math.max(10, H * 0.105) * sc)}px 'Jua',sans-serif`;
      ctx.fillStyle = '#1a1208';
      ctx.fillText('-' + nu.v, x + 1, y + 1);
      ctx.fillStyle = nu.side === battle.pSide ? '#ff9d95' : (nu.crit ? '#ffe066' : '#fff0b0');
      ctx.fillText('-' + nu.v, x, y);
      ctx.globalAlpha = 1;
    });

    // 상성 태그 팝업
    const tags = (tl.events || []).filter(e => e.type === 'counter');
    if (tags.length > bf.tagSeen) {
      const e = tags[bf.tagSeen];
      bf.tags.push({ text: e.text, kind: e.kind, side: e.side, at: t });
      bf.tagSeen++;
    }
    bf.tags.forEach(tg => {
      const age = t - tg.at;
      if (age < 0 || age > 2.0) return;
      const k = Math.min(1, age / 0.18);
      const y = H * 0.20 - Math.min(6, age * 4) + (tg.side === left ? 0 : H * 0.5);
      const x = tg.side === left ? W * 0.26 : W * 0.74;
      const col = tg.kind === 'bonus' ? '#ffe066' : tg.kind === 'weak' ? '#ff9d95' : '#9fd8ff';
      ctx.globalAlpha = k * (age > 1.5 ? Math.max(0, 1 - (age - 1.5) / 0.5) : 1);
      ctx.font = `700 ${Math.max(8, Math.round(H * 0.085))}px 'Gowun Dodum',sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3;
      ctx.strokeText(tg.text, x, y + (tg.side === left ? 0 : H * 0.06));
      ctx.fillStyle = col;
      ctx.fillText(tg.text, x, y + (tg.side === left ? 0 : H * 0.06));
      ctx.globalAlpha = 1;
    });

    // 스킬 컷인 + 필드 이펙트
    const evs = (tl.events || []).filter(e => e.type === 'skill' && e.t <= t);
    if (evs.length > bf.skillSeen) {
      const e = evs[evs.length - 1];
      bf.cutin = { side: e.side, at: t };
      const sk = (tl.skills || []).filter(s => s.t <= t).slice(-1)[0];
      bf.skillFx = { side: e.side, at: t, type: sk ? sk.type : 'burst' };
      bf.skillAt[e.side] = t; bf.motion.skill++;
      bf.skillSeen = evs.length;
      bf.shake = 1.4;
    }
    if (bf.skillFx) {
      const age = t - bf.skillFx.at;
      const S = sideOf(battle, bf.skillFx.side);
      skillFieldFx(ctx, W, H, baseY, bf.skillFx.side, bf.skillFx.type, age, left ? '#ffe6a2' : S.color, bf.skillFx.side === left);
    }
    if (bf.cutin && t - bf.cutin.at < 1.35) {
      ctx.restore(); ctx.save();
      ctx.translate(Math.sin(t * 120) * 1.5, Math.cos(t * 100) * 1.2);
      skillCutin(ctx, W, H, battle, bf.cutin.side, t - bf.cutin.at, bf);
    }

    // v4 군주 책략 — 발동 순간 전장 전체 연출
    const strategies = (tl.strategies || []).filter(s => s.t <= t);
    if (strategies.length > bf.stratSeen) {
      const s = strategies[strategies.length - 1];
      bf.stratSeen = strategies.length;
      bf.stratFx = { id: s.id, side: s.side, at: t, color: s.color || (YD.STRATEGIES.find(x => x.id === s.id) || {}).color || '#ffd166' };
      bf.shake = Math.max(bf.shake, 1.5);
    }
    if (bf.stratFx) {
      const age = t - bf.stratFx.at;
      strategyFieldFx(ctx, W, H, baseY, bf.stratFx.id, bf.stratFx.side, age, bf.stratFx.color, bf.stratFx.side === left);
      if (age < 0.9) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.globalAlpha = Math.max(0, 1 - age / 0.9);
        ctx.font = `700 ${Math.max(12, Math.round(H * 0.17))}px 'Jua',sans-serif`;
        ctx.strokeStyle = 'rgba(40,20,4,.85)'; ctx.lineWidth = 4;
        const label = (YD.STRATEGIES.find(s => s.id === bf.stratFx.id) || {}).name || '책략!';
        ctx.strokeText(label, W / 2, H * 0.2);
        ctx.fillStyle = bf.stratFx.color;
        ctx.fillText(label, W / 2, H * 0.2);
        ctx.globalAlpha = 1;
      }
    }

    // 승리 연출
    if (battle.done && !bf.victory) bf.victory = { side: tl.winner || battle.pSide, at: t };
    if (bf.victory) victoryScene(ctx, W, H, baseY, battle, bf, t);

    ctx.restore();

    // 진행 게이지
    const prog = Math.min(1, t / Math.max(0.01, tl.dur));
    px(ctx, 4, H - 4, W - 8, 2, 'rgba(0,0,0,.5)');
    px(ctx, 4, H - 4, (W - 8) * prog, 2, 'rgba(232,200,106,.8)');

    // 이름표
    ctx.font = "700 9px 'Gowun Dodum',sans-serif";
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,240,200,.82)';
    ctx.fillText((YD.UNITS[L.unit] || {}).name || '', 5, 11);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,200,190,.82)';
    ctx.fillText((YD.UNITS[R.unit] || {}).name || '', W - 5, 11);
  }

  function hitSpark(ctx, x, y, color, t) {
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 / 10) * i + (t * 3);
      const r = 4 + (i % 3) * 4;
      px(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2, i % 2 ? color : '#fff6d0');
    }
  }

  /* v8 · 장수 크기 — 병사 US보다 1.35~1.4배 큰 꼬마 무장 */
  function heroBox(US) {
    const w = Math.max(44, Math.min(50, Math.round((US || 30) * 1.42)));
    return { w, h: Math.round(w * 1.15) };
  }

  /* v8 · 장수 — 병사(28~34px)보다 한 체급 큰 꼬마 무장(가로 44~50 × 세로 51~55).
   *   y는 발밑 지평선(baseY). 스프라이트 발끝(이미지 하단 91%)이 병사들과 같은 선에 닿는다. */
  function heroSprite(ctx, x, y, hero, color, t, side, flash, sa, US) {
    if (!hero) return;
    const H = YD.HEROES.find(h => h.id === hero);
    if (!H) return;
    const im = getImg(H.sprite || H.portrait);
    const hb = heroBox(US);
    const HW = hb.w, HH = hb.h;
    let bob = Math.sin(t * 3 + (side === 'a' ? 0 : 1)) * Math.max(1, Math.round(HH * 0.025));
    if (sa != null && sa >= 0) {
      if (sa < 0.34) {                      // 기 모으기 — 점프 + 무기 치켜들기
        const k = sa / 0.34;
        bob = -Math.sin(k * Math.PI) * HH * 0.30 - 4;
        ctx.strokeStyle = `rgba(255,230,150,${0.35 + 0.5 * Math.sin(sa * 30)})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y - HH * 0.10, HW * 0.36 + k * 10, 0, Math.PI * 2); ctx.stroke();
        px(ctx, x + HW * 0.27, y - HH * 0.52 - k * HH * 0.30, 2, HH * 0.55 + k * HH * 0.25, '#ffe6a2');
      } else if (sa < 0.52) {               // 내려치기
        const k = (sa - 0.34) / 0.18;
        bob = -HH * 0.18 + k * HH * 0.26;
        ctx.fillStyle = `rgba(255,246,210,${0.55 * (1 - k)})`;
        ctx.fillRect(x - HW * 0.62, y - HH * 0.70, HW * 1.24, HH * 1.02);
      }
    }
    const top = Math.round(y - HH * 0.66 + bob);
    px(ctx, x - HW * 0.30, y + HH * 0.22, HW * 0.60, Math.max(2, HH * 0.055), 'rgba(0,0,0,.35)');
    const aura = ctx.createRadialGradient(x, y - HH * 0.16, 2, x, y - HH * 0.16, HW * 0.72);
    aura.addColorStop(0, alpha(color, 0.32)); aura.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = aura; ctx.fillRect(x - HW * 0.75, y - HH * 0.82, HW * 1.5, HH * 1.1);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (im && im.complete && im.naturalWidth) {
      ctx.drawImage(im, Math.round(x - HW / 2), top, HW, HH);
    } else {
      px(ctx, x - HW * 0.2, top + HH * 0.30, HW * 0.4, HH * 0.5, color);
    }
    ctx.restore();
    px(ctx, x - HW * 0.22, y + HH * 0.29, HW * 0.44, 2, color);
    if (flash > 0.2) {
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.09})`;
      ctx.fillRect(x - HW / 2, top, HW, HH);
    }
  }

  /* 대열 — 뒷줄부터 */
  function formation(ctx, x0, baseY, S, dir, n, t, lunge, atk, flash, side, US, pose) {
    const U = YD.UNITS[S.unit] || {};
    const isCav = (U.move || 1) >= 2;
    const size = isCav ? Math.round(US * 1.18) : US;
    const gap = Math.round(size * 0.50);   // v8 · 병사끼리 촘촘하게
    const cols = 4;
    const rows = Math.min(2, Math.max(1, Math.ceil(n / cols)));
    for (let row = rows - 1; row >= 0; row--) {
      for (let col = 0; col < cols; col++) {
        const idx = row * cols + col;
        if (idx >= n) continue;
        const jitter = Math.sin(t * 7 + idx * 1.9) * 0.8;
        const x = x0 + dir * (col * gap + row * (gap * 0.45) + jitter) + (row === 0 ? lunge * dir : 0);
        const y = baseY - row * (size * 0.42);
        const p = row === 0 ? pose : (pose === 'walk' ? 'walk' : 'idle');
        unitSoldier(ctx, S.unit, x, y, size, S.color, t, {
          pose: p, atk: p === 'attack',
          dir, phase: idx * 1.3,
          tintColor: side === 'b' ? S.color : null,
          flash, lean: p === 'attack' ? dir * 0.06 : (p === 'walk' ? dir * 0.045 : 0),
        });
      }
    }
    flag(ctx, x0 + dir * -8, baseY + 6, size * 0.7, S.color, t);
  }

  /* 궁병 화살 — 포물선 궤적 + 잔상 */
  function arrowVolley(ctx, S, front, dir, t, melee, baseY, W) {
    const U = YD.UNITS[S.unit] || {};
    if (!(U.range >= 2) || !melee) return;
    const start = 1.0, every = Math.max(0.32, (U.atkInterval || 0.95) * 0.85);
    const cnt = Math.floor((t - start) / every);
    for (let k = Math.max(0, cnt - 4); k <= cnt; k++) {
      const age = (t - start) - k * every;
      if (age < 0 || age > 0.34) continue;
      const p = age / 0.34;
      const dist = W / 2 - 26;
      const x = front + dir * p * dist;
      const y = baseY - 10 - Math.sin(p * Math.PI) * 14;
      ctx.strokeStyle = `rgba(255,240,190,${0.5 * (1 - p)})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * 7, y + 2.5); ctx.stroke();
      px(ctx, x + dir, y - 1, 2, 2, '#fff8d8');
      if (p > 0.9) {
        const fx = front + dir * dist, fy = baseY - 6;
        for (let i = 0; i < 3; i++) px(ctx, fx + (i - 1) * 2 + (Math.random() - 0.5), fy - i, 1, 1, 'rgba(255,240,200,.7)');
      }
    }
  }

  /* 기병 돌진 잔상 */
  function chargeTrail(ctx, x, baseY, dir, t, S, US) {
    const im = getImg(spriteSrc(S.unit, 'idle'));
    if (!im || !im.complete) return;
    for (let i = 1; i <= 3; i++) {
      const k = i / 3;
      ctx.globalAlpha = 0.20 * (1 - k) + 0.06;
      ctx.drawImage(im, x - dir * i * 8 - US * 0.5, baseY - US * 0.5 - i, US, US);
      ctx.strokeStyle = `rgba(255,235,190,${0.30 * (1 - k)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - dir * i * 8, baseY - 4 - i);
      ctx.lineTo(x - dir * i * 8 - dir * 9, baseY - 4 - i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function reset(battle) {
    if (battle) battle._bf = null;
  }

  global.YJBattle = { draw, reset };
})(window);
