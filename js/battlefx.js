/*!
 * 삼국지 꼬마 영지전 v3 — 미니 전장 연출 (battlefx.js)
 * ---------------------------------------------------------------
 * 전투 카드 안의 작은 캔버스에 도트 병사 대열이 실제로 맞붙는 장면을 그린다.
 *  - 병종 스프라이트(방패·창·궁·기)의 보행 바운스 / 공격 모션
 *  - 검기 슬래시 호 · 궁병 화살 궤적 · 기병 돌진 잔상
 *  - 피격 백색 플래시 · 넉백 · 미니 전장 셰이크
 *  - 분노 100 영웅 스킬 컷인 (금빛 배너 · 대형 초상화 · 스킬명)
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

  function shade(hex, k) {
    const h = String(hex || '#888888').replace('#', '');
    const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
    const f = v => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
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
    const kind = opts.atk ? 'atk' : 'idle';
    let src = spriteSrc(unit, kind);
    let im = (opts.tintColor && A && A.tinted) ? A.tinted(src, opts.tintColor, 0.24) : getImg(src);
    if (!im || !im.complete || !im.naturalWidth) im = getImg(spriteSrc(unit, 'idle'));

    const bob = opts.bob == null ? Math.sin(t * 8 + opts.phase) * size * 0.035 : opts.bob;
    px(ctx, x - size * 0.26, y + size * 0.40, size * 0.52, size * 0.10, 'rgba(0,0,0,.34)');

    ctx.save();
    ctx.translate(x, y + bob);
    if (opts.lean) ctx.rotate(opts.lean);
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
    // 1) 어둡게
    ctx.fillStyle = `rgba(4,3,2,${0.74 * k})`;
    ctx.fillRect(0, 0, W, H);

    // 2) 방사형 금빛 섬광
    ctx.globalAlpha = 0.55 * k;
    ctx.strokeStyle = alpha(S.color === '#3fc46a' ? '#ffe6a2' : S.color, 0.9);
    for (let i = 0; i < 14; i++) {
      const a = (Math.PI * 2 / 14) * i + age * 1.8;
      ctx.beginPath();
      ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(W / 2 + Math.cos(a) * W * 0.7, H / 2 + Math.sin(a) * H * 0.9);
      ctx.lineWidth = i % 2 ? 1 : 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 3) 금빛 대각 배너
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

    // 4) 대형 초상화 슬라이드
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

    // 5) 텍스트
    const tx = left ? W * 0.44 : W * 0.14;
    ctx.textAlign = left ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(8, Math.round(H * 0.13))}px 'Gowun Dodum',sans-serif`;
    ctx.fillStyle = 'rgba(70,44,10,.92)';
    ctx.fillText(H2 ? H2.name : unitName, left ? tx : W - tx, H * 0.42);
    ctx.font = `700 ${Math.max(10, Math.round(H * 0.20))}px 'Jua',sans-serif`;
    ctx.fillStyle = '#3a2408';
    ctx.fillText(H2 ? H2.active.name : '필살의 일격', left ? tx : W - tx, H * 0.56);
    ctx.font = `700 ${Math.max(7, Math.round(H * 0.105))}px 'Gowun Dodum',sans-serif`;
    ctx.fillStyle = 'rgba(90,60,20,.85)';
    ctx.fillText('분노 100 · 발동!', left ? tx : W - tx, H * 0.68);

    // 6) 스피드 라인
    ctx.globalAlpha = 0.5 * k;
    ctx.strokeStyle = 'rgba(255,255,255,.65)';
    for (let i = 0; i < 6; i++) {
      const yy = (H * 0.12) + i * (H * 0.14);
      const len = W * (0.14 + 0.1 * ((i * 7) % 3));
      const sx = left ? W - (age * 340 + i * 40) % (W + 60) : -20 + (age * 340 + i * 40) % (W + 60);
      ctx.beginPath(); ctx.moveTo(sx, yy); ctx.lineTo(sx + (left ? -len : len), yy); ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 7) 시작 섬광
    if (age < 0.12 && bf) {
      ctx.fillStyle = `rgba(255,248,220,${0.75 * (1 - age / 0.12)})`;
      ctx.fillRect(0, 0, W, H);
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
    if (!battle._bf) battle._bf = { nums: [], lastA: tl.a.maxHp, lastB: tl.b.maxHp, skillSeen: 0, hitA: -9, hitB: -9, pendA: 0, pendB: 0, flushAt: 0, shake: 0, tickA: 0, tickB: 0 };
    const bf = battle._bf;

    const left = battle.pSide === 'a' ? 'a' : 'b';
    const right = left === 'a' ? 'b' : 'a';
    const L = sideOf(battle, left), R = sideOf(battle, right);

    // ---- 미니 전장 셰이크 ----
    bf.shake = Math.max(0, bf.shake - 0.055);
    ctx.save();
    if (bf.shake > 0.05) {
      ctx.translate(Math.sin(t * 91) * bf.shake * 2.2, Math.cos(t * 77) * bf.shake * 1.6);
    }

    // ---- 배경: 하늘 · 원경 산 · 흙바닥 ----
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#241a12');
    sky.addColorStop(0.45, '#3a2a1c');
    sky.addColorStop(0.72, '#4a3623');
    sky.addColorStop(1, '#33271a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // 원경 능선
    ctx.fillStyle = 'rgba(24,18,14,.65)';
    for (let i = 0; i < 4; i++) {
      const bx = (i * 70) % W, bw = 60 + (i * 23) % 40;
      ctx.beginPath();
      ctx.moveTo(bx - bw / 2, H * 0.66);
      ctx.lineTo(bx, H * 0.46 - (i % 2) * 5);
      ctx.lineTo(bx + bw / 2, H * 0.66);
      ctx.closePath(); ctx.fill();
    }
    // 땅
    px(ctx, 0, H * 0.66, W, H * 0.34, '#5a4526');
    px(ctx, 0, H * 0.66, W, 1, '#7a5f32');
    for (let i = 0; i < 26; i++) {
      px(ctx, (i * 41 + 7) % W, H * 0.70 + (i % 5) * 3, 2 + (i % 2), 1, i % 3 ? 'rgba(122,100,58,.45)' : 'rgba(70,54,30,.55)');
    }
    // 군기 그늘
    ctx.fillStyle = 'rgba(0,0,0,.16)';
    ctx.fillRect(0, 0, W * 0.18, H);
    ctx.fillRect(W * 0.82, 0, W * 0.18, H);

    const baseY = Math.round(H * 0.76);
    const frontGap = 20;
    const frontL = W / 2 - frontGap, frontR = W / 2 + frontGap;

    // 접근 → 충돌
    const approach = Math.min(1, t / 0.9);
    const ease = 1 - Math.pow(1 - approach, 2);
    const offL = -26 * (1 - ease), offR = 26 * (1 - ease);
    const melee = t > 0.9;

    // 피격 넉백 · 플래시
    const kbA = Math.max(0, 1 - (t - bf.hitA) / 0.26);
    const kbB = Math.max(0, 1 - (t - bf.hitB) / 0.26);
    const flashA = Math.max(0, 1 - (t - bf.hitA) / 0.075);
    const flashB = Math.max(0, 1 - (t - bf.hitB) / 0.075);
    const kbL = left === 'a' ? kbA : kbB;
    const kbR = right === 'a' ? kbA : kbB;
    const flL = left === 'a' ? flashA : flashB;
    const flR = right === 'a' ? flashA : flashB;
    const offLA = offL - kbL * 5, offRA = offR + kbR * 5;

    // 공격 모션 틱
    const UL = YD.UNITS[L.unit] || { atkInterval: 1 };
    const UR = YD.UNITS[R.unit] || { atkInterval: 1 };
    const tickAtk = (unit, start) => t > start ? Math.floor((t - start) / (unit.atkInterval || 1)) : 0;
    const tkL = tickAtk(UL, melee ? 0.95 : 99);
    const tkR = tickAtk(UR, melee ? 0.95 : 99);
    let lungeL = 0, lungeR = 0, atkL = false, atkR = false;
    if (tkL > bf.tickA) { bf.tickA = tkL; bf.shake = 0.55; lungeL = 3.5; atkL = true; }
    if (tkR > bf.tickB) { bf.tickB = tkR; bf.shake = 0.55; lungeR = -3.5; atkR = true; }

    const nL = Math.max(0, Math.min(8, Math.ceil(fr[left] * 8)));
    const nR = Math.max(0, Math.min(8, Math.ceil(fr[right] * 8)));

    // 쓰러진 병사
    fallen(ctx, frontL - 26 + offLA, baseY + 6, -1, Math.max(0, 8 - nL));
    fallen(ctx, frontR + 16 + offRA, baseY + 6, 1, Math.max(0, 8 - nR));

    // 영웅
    heroSprite(ctx, 24 + offLA * 0.32, baseY - 6, L.hero, L.color, t, 'a', flL);
    heroSprite(ctx, W - 24 + offRA * 0.32, baseY - 6, R.hero, R.color, t, 'b', flR);

    // 병사 대열
    formation(ctx, frontL - 18 + offLA, baseY, L, -1, nL, t, lungeL, atkL, flL, 'a');
    formation(ctx, frontR + 18 + offRA, baseY, R, 1, nR, t, lungeR, atkR, flR, 'b');

    // 합동 부대 후열 (다른 병종이 합류했을 때)
    if (battle.mix && battle.mix.length > 1 && fr[left] > 0) {
      const extra = battle.mix.filter(m => m.unit !== L.unit).slice(0, 2);
      extra.forEach((m, k) => {
        const n = Math.max(2, Math.min(4, Math.round((nL / battle.mix.length) + 1)));
        for (let i = 0; i < n; i++) {
          const x = frontL - 26 + offLA - i * 9 - k * 5;
          const y = baseY - 15 - k * 4;
          unitSoldier(ctx, m.unit, x, y, 16, L.color, t, { phase: i * 1.4 + k, tintColor: null, flash: flL * 0.5 });
        }
      });
    }

    // 충돌 섬광
    if (melee && fr[left] > 0 && fr[right] > 0) {
      const spark = 0.5 + 0.5 * Math.sin(t * 22);
      for (let i = 0; i < 4; i++) {
        const sx = W / 2 + Math.sin((Math.floor(t * 12) + i) * 2.3) * 7;
        const sy = baseY - 6 + Math.cos((Math.floor(t * 12) + i) * 1.7) * 6;
        px(ctx, sx, sy, 2, 2, i === 0 ? '#fff8d8' : '#ffd166');
      }
      if (atkL || atkR) {
        ctx.strokeStyle = `rgba(255,248,220,${0.85 * spark})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const dir = atkL ? 1 : -1;
        ctx.arc(W / 2, baseY - 10, 12 + (atkL ? lungeL : -lungeR) * 1.6, dir > 0 ? -1.5 : 1.6, dir > 0 ? 0.9 : -0.9, dir < 0);
        ctx.stroke();
        // 튀는 불꽃
        for (let i = 0; i < 3; i++) {
          px(ctx, W / 2 + dir * (4 + i * 3), baseY - 12 - i * 3, 1, 1, '#fff3c4');
        }
      }
    }
    // 첫 충돌 먼지
    if (t > 0.88 && t < 1.6) {
      const k = (t - 0.88) / 0.72;
      for (let i = 0; i < 10; i++) {
        const s = 2 + (i % 3);
        px(ctx, W / 2 + (i % 2 ? 1 : -1) * (4 + i * 3), baseY + 8 - (i % 3) * 3 - k * 4, s, s, `rgba(200,170,120,${(1 - k) * 0.8})`);
      }
    }

    // 궁병 화살 궤적
    arrowVolley(ctx, L, frontL - 12 + offLA, 1, t, melee, baseY, W, flR);
    arrowVolley(ctx, R, frontR + 12 + offRA, -1, t, melee, baseY, W, flL);

    // 기병 돌진 잔상
    if ((UL.move || 1) >= 2 && melee) chargeTrail(ctx, frontL - 30 + offLA, baseY, -1, t, L);
    if ((UR.move || 1) >= 2 && melee) chargeTrail(ctx, frontR + 30 + offRA, baseY, 1, t, R);

    // 데미지 → 피격 플래시 · 넉백 · 숫자 (0.22초 단위로 묶어서 표시)
    if (fr.ah < bf.lastA - 0.2) { bf.pendA += bf.lastA - fr.ah; bf.lastA = fr.ah; }
    if (fr.bh < bf.lastB - 0.2) { bf.pendB += bf.lastB - fr.bh; bf.lastB = fr.bh; }
    if (t >= bf.flushAt && (bf.pendA > 0.5 || bf.pendB > 0.5)) {
      if (bf.pendA > 0.5) {
        const dmg = Math.max(1, Math.round(bf.pendA));
        bf.nums.push({ v: dmg, side: 'a', at: t, x: W / 2 - 14 + (bf.nums.length % 3) * 6, crit: dmg > tl.a.maxHp * 0.10 });
        bf.hitA = t; bf.shake = Math.max(bf.shake, 0.8);
        bf.pendA = 0;
      }
      if (bf.pendB > 0.5) {
        const dmg = Math.max(1, Math.round(bf.pendB));
        bf.nums.push({ v: dmg, side: 'b', at: t, x: W / 2 + 14 + (bf.nums.length % 3) * 6, crit: dmg > tl.b.maxHp * 0.10 });
        bf.hitB = t; bf.shake = Math.max(bf.shake, 0.8);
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
      const x = nu.x, y = baseY - 20 - k * 18;
      const sc = nu.crit ? 1.35 : 1;
      ctx.globalAlpha = 1 - k * 0.9;
      ctx.font = `700 ${Math.round(11 * sc)}px 'Jua',sans-serif`;
      ctx.fillStyle = '#1a1208';
      ctx.fillText('-' + nu.v, x + 1, y + 1);
      ctx.fillStyle = nu.side === battle.pSide ? '#ff9d95' : (nu.crit ? '#ffe066' : '#fff0b0');
      ctx.fillText('-' + nu.v, x, y);
      ctx.globalAlpha = 1;
    });

    // 분노 스킬 컷인
    const evs = (tl.events || []).filter(e => e.type === 'skill' && e.t <= t);
    if (evs.length > bf.skillSeen) {
      const e = evs[evs.length - 1];
      bf.cutin = { side: e.side, at: t };
      bf.skillSeen = evs.length;
      bf.shake = 1.4;
    }
    if (bf.cutin && t - bf.cutin.at < 1.35) {
      // 컷인 동안 배경 흔들림
      ctx.restore(); ctx.save();
      ctx.translate(Math.sin(t * 120) * 1.5, Math.cos(t * 100) * 1.2);
      skillCutin(ctx, W, H, battle, bf.cutin.side, t - bf.cutin.at, bf);
    }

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

  function fallen(ctx, x0, baseY, dir, n) {
    for (let i = 0; i < n; i++) {
      const col = i % 4, row = Math.floor(i / 4);
      px(ctx, x0 + dir * (col * 6 + 2), baseY + 6 + row * 2, 5, 2, 'rgba(28,18,14,.62)');
      px(ctx, x0 + dir * (col * 6 + 3), baseY + 5 + row * 2, 3, 1, 'rgba(180,160,130,.5)');
    }
  }

  function heroSprite(ctx, x, y, hero, color, t, side, flash) {
    if (!hero) return;
    const H = YD.HEROES.find(h => h.id === hero);
    if (!H) return;
    const im = getImg(H.sprite || H.portrait);
    const bob = Math.sin(t * 3 + (side === 'a' ? 0 : 1)) * 1.4;
    px(ctx, x - 11, y + 24, 22, 3, 'rgba(0,0,0,.35)');
    // 영웅 오라
    const aura = ctx.createRadialGradient(x, y + 8, 2, x, y + 8, 18);
    aura.addColorStop(0, alpha(color, 0.32)); aura.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = aura; ctx.fillRect(x - 18, y - 10, 36, 36);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (im && im.complete && im.naturalWidth) {
      ctx.drawImage(im, Math.round(x - 15), Math.round(y - 8 + bob), 30, 34);
    } else {
      px(ctx, x - 6, y + 4, 12, 16, color);
    }
    ctx.restore();
    px(ctx, x - 10, y + 27, 20, 2, color);
    if (flash > 0.2) {
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.16})`;
      ctx.fillRect(x - 15, y - 8, 30, 34);
    }
  }

  /* 대열 — 뒷줄부터 */
  function formation(ctx, x0, baseY, S, dir, n, t, lunge, atk, flash, side) {
    const U = YD.UNITS[S.unit] || {};
    const isCav = (U.move || 1) >= 2;
    const size = isCav ? 32 : 26;
    const gap = isCav ? 17 : 14;
    const cols = 4;
    const rows = Math.min(2, Math.max(1, Math.ceil(n / cols)));
    for (let row = rows - 1; row >= 0; row--) {
      for (let col = 0; col < cols; col++) {
        const idx = row * cols + col;
        if (idx >= n) continue;
        const jitter = Math.sin(t * 7 + idx * 1.9) * 0.8;
        const x = x0 + dir * (col * gap + row * (gap * 0.45) + jitter) + (row === 0 ? lunge * dir : 0);
        const y = baseY - row * (size * 0.42);
        unitSoldier(ctx, S.unit, x, y, size, S.color, t, {
          atk: atk && row === 0,
          phase: idx * 1.3,
          tintColor: side === 'b' ? S.color : null,
          flash, lean: atk && row === 0 ? dir * 0.06 : 0,
        });
      }
    }
    // 대열 깃발
    flag(ctx, x0 + dir * -6, baseY + 6, 20, S.color, t);
  }

  /* 궁병 화살 — 포물선 궤적 + 잔상 */
  function arrowVolley(ctx, S, front, dir, t, melee, baseY, W, foeFlash) {
    const U = YD.UNITS[S.unit] || {};
    if (!(U.range >= 2) || !melee) return;
    const start = 1.0, every = Math.max(0.32, (U.atkInterval || 0.95) * 0.85);
    const cnt = Math.floor((t - start) / every);
    for (let k = Math.max(0, cnt - 3); k <= cnt; k++) {
      const age = (t - start) - k * every;
      if (age < 0 || age > 0.34) continue;
      const p = age / 0.34;
      const dist = W / 2 - 22;
      const x = front + dir * p * dist;
      const y = baseY - 9 - Math.sin(p * Math.PI) * 12;
      // 잔상
      ctx.strokeStyle = `rgba(255,240,190,${0.5 * (1 - p)})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * 7, y + 2.5); ctx.stroke();
      // 화살촉
      px(ctx, x + dir, y - 1, 2, 2, '#fff8d8');
      // 명중 먼지
      if (p > 0.9) {
        const fx = front + dir * dist, fy = baseY - 6;
        for (let i = 0; i < 3; i++) px(ctx, fx + (i - 1) * 2 + (Math.random() - 0.5), fy - i, 1, 1, 'rgba(255,240,200,.7)');
      }
    }
  }

  /* 기병 돌진 잔상 */
  function chargeTrail(ctx, x, baseY, dir, t, S) {
    const im = getImg(spriteSrc(S.unit, 'idle'));
    if (!im || !im.complete) return;
    for (let i = 1; i <= 3; i++) {
      const k = i / 3;
      ctx.globalAlpha = 0.20 * (1 - k) + 0.06;
      ctx.drawImage(im, x - dir * i * 7 - 12, baseY - 12 - i, 24, 24);
      ctx.strokeStyle = `rgba(255,235,190,${0.30 * (1 - k)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - dir * i * 7, baseY - 4 - i);
      ctx.lineTo(x - dir * i * 7 - dir * 8, baseY - 4 - i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function reset(battle) {
    if (battle) battle._bf = null;
  }

  global.YJBattle = { draw, reset };
})(window);
