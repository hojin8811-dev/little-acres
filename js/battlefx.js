/*!
 * 삼국지 꼬마 영지전 v2 — 미니 전장 연출 (battlefx.js)
 * ---------------------------------------------------------------
 * 전투 카드 안의 작은 캔버스에 도트 병사 대열이 실제로 맞붙는 장면을 그린다.
 *  - 근접 충돌 · 궁병 화살 · 기병 돌진 · 데미지 숫자 · 분노 스킬 컷인
 * 데이터(YD.UNITS / YD.HEROES)만 읽고, 전투 수치는 engine 의 simulateBattle
 * 프레임(tl.frames)을 그대로 따라간다. 그래서 HP바와 연출이 어긋나지 않는다.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const YD = global.YD;
  const images = {};

  function getImg(src) {
    if (!src) return null;
    if (!images[src]) { const i = new Image(); i.src = src; images[src] = i; }
    return images[src];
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

  /* 도트 병사 한 명 */
  function soldier(ctx, x, y, color, face, weapon, phase) {
    const bob = Math.round(Math.sin(phase) * 0.8);
    px(ctx, x - 3, y + 10, 7, 2, 'rgba(0,0,0,.30)');            // 그림자
    px(ctx, x - 2, y + 1 + bob, 5, 5, color);                    // 몸통
    px(ctx, x - 1, y - 2 + bob, 4, 3, shade(color, 1.25));       // 투구
    px(ctx, x - 1, y + 2 + bob, 3, 1, 'rgba(0,0,0,.35)');        // 얼굴 그늘
    px(ctx, x + (face > 0 ? 3 : -4), y + bob, 1, 3, '#d8cba6');  // 무기
    if (weapon === 'bow') {
      ctx.strokeStyle = '#d8cba6'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x + face * 5, y + 2 + bob, 3, -1.1, 1.1); ctx.stroke();
    } else if (weapon === 'spear') {
      px(ctx, x + (face > 0 ? 4 : -5), y - 3 + bob, 1, 9, '#c9b98f');
    }
  }

  function formation(ctx, x0, baseY, color, face, weapon, n, phase, lunge) {
    const cols = 4, gapX = 7, gapY = 5;
    for (let i = 0; i < n; i++) {
      const col = Math.floor(i / 3), row = i % 3;
      const jitter = Math.sin(phase + i * 1.7) * 0.9;
      const lx = x0 + face * (col * gapX + (row === 1 ? 1.5 : 0) + (col === 0 ? lunge : 0)) + jitter;
      const ly = baseY - row * gapY;
      soldier(ctx, lx, ly, color, face, weapon, phase + i);
    }
  }

  function fallen(ctx, x0, baseY, face, n) {
    for (let i = 0; i < n; i++) {
      const col = i % 4, row = Math.floor(i / 4);
      px(ctx, x0 + face * (col * 6 + 2), baseY + 6 + row * 2, 5, 2, 'rgba(30,20,20,.65)');
      px(ctx, x0 + face * (col * 6 + 3), baseY + 5 + row * 2, 3, 1, 'rgba(180,160,130,.5)');
    }
  }

  function heroSprite(ctx, x, y, hero, color, t, side) {
    if (!hero) return;
    const H = YD.HEROES.find(h => h.id === hero);
    if (!H) return;
    const img = getImg(H.sprite || H.portrait);
    const bob = Math.sin(t * 3 + (side === 'a' ? 0 : 1)) * 1.2;
    px(ctx, x - 9, y + 20, 20, 3, 'rgba(0,0,0,.35)');
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (img && img.complete && img.naturalWidth) {
      ctx.drawImage(img, Math.round(x - 12), Math.round(y - 4 + bob), 26, 30);
    } else {
      px(ctx, x - 6, y + 4, 12, 16, color);
    }
    ctx.restore();
    px(ctx, x - 9, y + 24, 18, 2, color);
  }

  function skillCutin(ctx, W, H, battle, side, age) {
    const hero = side === 'a' ? battle.heroA : battle.heroB;
    const H2 = hero ? YD.HEROES.find(h => h.id === hero) : null;
    if (!H2) return;
    const k = Math.min(1, age / 0.18) * (age > 1.05 ? Math.max(0, 1 - (age - 1.05) / 0.25) : 1);
    if (k <= 0) return;
    const left = battle.pSide === side ? true : false;
    const sx = left ? 6 : W - 62;
    const dx = left ? -30 * (1 - k) : 30 * (1 - k);
    ctx.save();
    ctx.globalAlpha = 0.55 * k;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, W, H);
    // 방사형 섬광
    ctx.globalAlpha = 0.5 * k;
    ctx.strokeStyle = side === 'a' ? (battle.colorA || '#ffd166') : (battle.colorB || '#ffd166');
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 / 10) * i + age * 1.4;
      ctx.beginPath();
      ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(W / 2 + Math.cos(a) * W * 0.45, H / 2 + Math.sin(a) * H * 0.55);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.globalAlpha = k;
    const sp = getImg(H2.portrait);
    if (sp && sp.complete && sp.naturalWidth) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sp, sx + dx, 6, 50, 50);
      ctx.strokeStyle = '#ffe6a2'; ctx.lineWidth = 2;
      ctx.strokeRect(sx + dx, 6, 50, 50);
    }
    ctx.font = "700 11px 'Jua',sans-serif";
    ctx.textAlign = left ? 'left' : 'right';
    ctx.fillStyle = '#ffe6a2';
    ctx.fillText(H2.name, left ? 56 : W - 56, 22);
    ctx.font = "700 9px 'Gowun Dodum',sans-serif";
    ctx.fillStyle = '#fff2c4';
    ctx.fillText(H2.active.name + '!', left ? 56 : W - 56, 34);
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

    // 배경 (하늘 · 먼지 · 땅)
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#141d2e');
    g.addColorStop(0.55, '#1d2738');
    g.addColorStop(1, '#2a2418');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    px(ctx, 0, H * 0.68, W, H * 0.32, '#3a3222');
    px(ctx, 0, H * 0.68, W, 1, '#5d5136');
    for (let i = 0; i < 14; i++) {
      px(ctx, (i * 37 + 11) % W, H * 0.74 + (i % 3) * 4, 2, 1, 'rgba(120,104,70,.45)');
    }

    const left = battle.pSide === 'a' ? 'a' : 'b';
    const right = left === 'a' ? 'b' : 'a';
    const L = sideOf(battle, left), R = sideOf(battle, right);
    const baseY = Math.round(H * 0.60);
    const frontGap = 8;
    const frontL = W / 2 - frontGap, frontR = W / 2 + frontGap;

    // 접근 → 충돌
    const approach = Math.min(1, t / 1.0);
    const ease = 1 - Math.pow(1 - approach, 2);
    const offL = -22 * (1 - ease), offR = 22 * (1 - ease);
    const phase = t * 9;
    const melee = t > 0.95;
    const lungeL = melee && L.unit && (YD.UNITS[L.unit] || {}).move >= 2 ? Math.max(0, Math.sin(t * 3.2)) * 4 : 0;
    const lungeR = melee && R.unit && (YD.UNITS[R.unit] || {}).move >= 2 ? Math.max(0, Math.sin(t * 3.2 + 1)) * 4 : 0;

    const nL = Math.max(0, Math.min(12, Math.ceil(fr[left] * 12)));
    const nR = Math.max(0, Math.min(12, Math.ceil(fr[right] * 12)));

    // 쓰러진 병사
    fallen(ctx, frontL - 20 + offL, baseY + 4, -1, Math.max(0, 12 - nL));
    fallen(ctx, frontR + 14 + offR, baseY + 4, 1, Math.max(0, 12 - nR));

    // 영웅 스프라이트
    heroSprite(ctx, 20 + offL * 0.3, baseY - 14, L.hero, L.color, t, left);
    heroSprite(ctx, W - 20 + offR * 0.3, baseY - 14, R.hero, R.color, t, right);

    // 병사 대열
    formation(ctx, frontL - 16 + offL, baseY, L.color, -1, (YD.UNITS[L.unit] || {}).range >= 2 ? 'bow' : ((YD.UNITS[L.unit] || {}).bonus && (YD.UNITS[L.unit] || {}).bonus.cavalry ? 'spear' : 'sword'), nL, phase, lungeL);
    formation(ctx, frontR + 16 + offR, baseY, R.color, 1, (YD.UNITS[R.unit] || {}).range >= 2 ? 'bow' : ((YD.UNITS[R.unit] || {}).bonus && (YD.UNITS[R.unit] || {}).bonus.cavalry ? 'spear' : 'sword'), nR, phase + 2, lungeR);

    // 충돌 섬광 · 파편
    if (melee && fr[left] > 0 && fr[right] > 0) {
      for (let i = 0; i < 3; i++) {
        const tick = Math.floor(t * 9) + i;
        const sx = W / 2 + Math.sin(tick * 2.3) * 6;
        const sy = baseY - 4 + Math.cos(tick * 1.7) * 5;
        px(ctx, sx, sy, 2, 2, i === 0 ? '#fff3c4' : '#ffd166');
      }
      if (Math.floor(t * 9) % 3 === 0) {
        px(ctx, W / 2 - 2, baseY - 8, 4, 1, 'rgba(255,245,210,.9)');
      }
    }
    // 첫 충돌 먼지
    if (t > 0.9 && t < 1.5) {
      const k = (t - 0.9) / 0.6;
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 8; i++) {
        px(ctx, (i % 2 ? W / 2 + i * 3 : W / 2 - i * 3), baseY + 8 - (i % 3) * 3, 2, 2, '#cab887');
      }
      ctx.globalAlpha = 1;
    }

    // 궁병 화살 (투사체)
    const arrowSide = (S, front, dir) => {
      const U = YD.UNITS[S.unit] || {};
      if (!(U.range >= 2)) return;
      const start = 1.1;
      if (t < start) return;
      const every = 0.45;
      const cnt = Math.floor((t - start) / every);
      for (let k = Math.max(0, cnt - 2); k <= cnt; k++) {
        const age = (t - start) - k * every;
        if (age < 0 || age > 0.26) continue;
        const p = age / 0.26;
        const x = front + dir * (10 + p * (W / 2 - 26));
        const y = baseY - 10 - Math.sin(p * Math.PI) * 9;
        ctx.strokeStyle = '#f4e3b0'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * 5, y + 2); ctx.stroke();
      }
    };
    if (melee) { arrowSide(L, frontL - 14 + offL, 1); arrowSide(R, frontR + 14 + offR, -1); }

    // 데미지 플로팅 숫자
    if (!battle._bf) battle._bf = { nums: [], lastA: tl.a.maxHp, lastB: tl.b.maxHp, skillSeen: 0, hitFlash: 0 };
    const bf = battle._bf;
    if (fr.ah < bf.lastA - 0.5) {
      bf.nums.push({ v: Math.max(1, Math.round(bf.lastA - fr.ah)), side: 'a', at: t, x: W / 2 - 12 + (bf.nums.length % 3) * 5 });
      bf.lastA = fr.ah;
    }
    if (fr.bh < bf.lastB - 0.5) {
      bf.nums.push({ v: Math.max(1, Math.round(bf.lastB - fr.bh)), side: 'b', at: t, x: W / 2 + 12 + (bf.nums.length % 3) * 5 });
      bf.lastB = fr.bh;
    }
    if (bf.nums.length > 10) bf.nums = bf.nums.slice(-10);
    ctx.textAlign = 'center';
    ctx.font = "700 10px 'Jua',sans-serif";
    bf.nums.forEach(nu => {
      const age = t - nu.at;
      if (age < 0 || age > 0.9) return;
      const k = age / 0.9;
      const x = nu.x, y = baseY - 18 - k * 16;
      ctx.globalAlpha = 1 - k * 0.9;
      ctx.fillStyle = '#1a1208';
      ctx.fillText('-' + nu.v, x + 1, y + 1);
      ctx.fillStyle = nu.side === battle.pSide ? '#ff9d95' : '#fff0b0';
      ctx.fillText('-' + nu.v, x, y);
      ctx.globalAlpha = 1;
    });

    // 분노 스킬 컷인
    const evs = (tl.events || []).filter(e => e.type === 'skill' && e.t <= t);
    if (evs.length > bf.skillSeen) {
      const e = evs[evs.length - 1];
      bf.cutin = { side: e.side, at: t };
      bf.skillSeen = evs.length;
    }
    if (bf.cutin && t - bf.cutin.at < 1.3) skillCutin(ctx, W, H, battle, bf.cutin.side, t - bf.cutin.at);

    // 진행 게이지 (연출 하단)
    const prog = Math.min(1, t / Math.max(0.01, tl.dur));
    px(ctx, 4, H - 4, W - 8, 2, 'rgba(0,0,0,.45)');
    px(ctx, 4, H - 4, (W - 8) * prog, 2, 'rgba(232,200,106,.75)');

    // 이름표
    ctx.font = "700 9px 'Gowun Dodum',sans-serif";
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,240,200,.8)';
    ctx.fillText((YD.UNITS[L.unit] || {}).name || '', 5, 11);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,200,190,.8)';
    ctx.fillText((YD.UNITS[R.unit] || {}).name || '', W - 5, 11);
  }

  function reset(battle) {
    if (battle) battle._bf = null;
  }

  global.YJBattle = { draw, reset };
})(window);
