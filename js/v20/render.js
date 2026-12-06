/*!
 * 삼국지-꼬마영지전 v2.0 — 지도 렌더러 (render.js)
 * ---------------------------------------------------------------
 * 카메라(줌·이동) 아래 한 장의 연속 전장을 그린다.
 *   지형 → 세력 영토(성의 영향권이 번지는 색) → 성 → 도트 병사 대열
 *   → 화살·칼부림·데미지·호령 파동·장수 컷인·일기토
 * 확대하면 개별 병사(방패·창·궁·기병)가 보이고, 축소하면 천하 판도가 보인다.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const R = {};
  let cv, ctx, VW = 0, VH = 0, DPR = 1;
  let now = 0;
  let labelBoxes = [];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cam = { x: 750, y: 575, z: 0.7, tz: 0.7 };
  R.cam = cam;

  /* ---------------- 이미지 ---------------- */
  const imgs = {};
  function img(src) {
    if (!src) return null;
    let im = imgs[src];
    if (!im) { im = new Image(); im.src = src; imgs[src] = im; }
    return (im.complete && im.naturalWidth) ? im : null;
  }
  R.img = img;

  /* ---------------- 초기화 ---------------- */
  R.init = function (canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    resize();
    buildTerrain();
    makeField();
  };

  function resize() {
    if (!cv) return;
    DPR = Math.min(2, global.devicePixelRatio || 1);
    VW = cv.clientWidth || global.innerWidth;
    VH = cv.clientHeight || global.innerHeight;
    cv.width = Math.round(VW * DPR);
    cv.height = Math.round(VH * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  R.resize = resize;
  R.size = () => ({ w: VW, h: VH });

  /* 카메라 */
  function clampCam() {
    const w = YW.W, h = YW.H;
    const halfW = VW / (2 * cam.z), halfH = VH / (2 * cam.z);
    if (halfW * 2 >= w) cam.x = w / 2; else cam.x = clamp(cam.x, halfW, w - halfW);
    if (halfH * 2 >= h) cam.y = h / 2; else cam.y = clamp(cam.y, halfH, h - halfH);
  }
  cam.clamp = clampCam;

  R.fitZoom = function () { return Math.min(VW / (YW.W + 40), VH / (YW.H + 40)); };

  R.centerOn = function (x, y, z) {
    if (x != null) cam.x = x;
    if (y != null) cam.y = y;
    if (z != null) cam.z = cam.tz = clamp(z, R.minZoom(), 2.4);
    clampCam();
  };
  R.minZoom = () => Math.max(0.16, R.fitZoom() * 0.96);
  R.maxZoom = () => 2.6;

  R.zoomBy = function (f, px, py) {
    const before = screenToWorld(px == null ? VW / 2 : px, py == null ? VH / 2 : py);
    cam.z = clamp(cam.z * f, R.minZoom(), R.maxZoom());
    cam.tz = cam.z;
    const after = screenToWorld(px == null ? VW / 2 : px, py == null ? VH / 2 : py);
    cam.x += before.x - after.x; cam.y += before.y - after.y;
    clampCam();
  };

  R.focusPlayer = function () {
    const s = YE.s;
    if (!s) return;
    const cap = s.castles.find(c => c.owner === 'p' && YW.BY_ID[c.id].type === 'capital')
      || s.castles.find(c => c.owner === 'p');
    const sq = s.squads.find(q => q.side === 'p' && q.state !== 'dead');
    const at = cap ? YW.BY_ID[cap.id] : (sq ? { x: sq.x, y: sq.y } : { x: 750, y: 575 });
    const base = VW < VH ? VH / 1100 : Math.min(VW / 1400, VH / 1100);
    R.centerOn(at.x, at.y, clamp(base, 0.45, 1.05));
  };

  function worldToScreen(x, y) { return { x: (x - cam.x) * cam.z + VW / 2, y: (y - cam.y) * cam.z + VH / 2 }; }
  function screenToWorld(x, y) { return { x: (x - VW / 2) / cam.z + cam.x, y: (y - VH / 2) / cam.z + cam.y }; }
  R.worldToScreen = worldToScreen; R.screenToWorld = screenToWorld;

  /* ---------------- 지형 (한 번 생성) ---------------- */
  let peaks = [], trees = [], speck = null, terrainCv = null;
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function buildTerrain() {
    const r = rng(YW.seed || 7);
    YW.MOUNTAINS.forEach(m => {
      for (let i = 0; i < m.n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * m.r;
        peaks.push({ x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d * .8, s: 14 + r() * 20 });
      }
    });
    YW.FORESTS.forEach(f => {
      for (let i = 0; i < f.n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * f.r;
        trees.push({ x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d * .8, s: 5 + r() * 5 });
      }
    });
    /* 종이 질감 스페클 */
    speck = document.createElement('canvas');
    speck.width = speck.height = 192;
    const sc = speck.getContext('2d');
    const rr = rng(99);
    for (let i = 0; i < 900; i++) {
      const a = rr() * 0.07;
      sc.fillStyle = rr() < .5 ? `rgba(255,240,200,${a})` : `rgba(0,0,0,${a})`;
      sc.fillRect(rr() * 192, rr() * 192, 1 + rr() * 2, 1 + rr() * 2);
    }
    /* 정적 지형 캔버스 — 지형은 거의 변하지 않으므로 한 번만 그린다 */
    terrainCv = document.createElement('canvas');
    terrainCv.width = YW.W; terrainCv.height = YW.H;
    drawTerrainTo(terrainCv.getContext('2d'));
  }

  function drawTerrainTo(c) {
    /* 땅 */
    const g = c.createLinearGradient(0, 0, 0, YW.H);
    g.addColorStop(0, '#c6b489'); g.addColorStop(.45, '#b7a476'); g.addColorStop(1, '#a28f63');
    c.fillStyle = g; c.fillRect(0, 0, YW.W, YW.H);
    /* 바다(지도 밖) */
    c.fillStyle = '#26383a'; c.fillRect(0, 0, YW.W, 26); c.fillRect(0, YW.H - 26, YW.W, 26);
    c.fillRect(0, 0, 24, YW.H); c.fillRect(YW.W - 24, 0, 24, YW.H);
    /* 지형 얼룩 */
    const r = rng(1234);
    for (let i = 0; i < 90; i++) {
      const x = r() * YW.W, y = r() * YW.H, rad = 40 + r() * 120;
      const gg = c.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, `rgba(${r() < .5 ? '150,150,110' : '120,110,80'},0.10)`);
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
    }
    /* 호수 */
    YW.LAKES.forEach(l => {
      c.fillStyle = '#4a8296'; c.beginPath(); c.ellipse(l.x, l.y, l.r, l.r * .62, .2, 0, 7); c.fill();
      c.strokeStyle = '#6aa6b5'; c.lineWidth = 2; c.stroke();
    });
    /* 강 */
    YW.RIVERS.forEach(rv => {
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = '#3d6f80'; c.lineWidth = rv.width + 6;
      strokePts(c, rv.pts);
      c.strokeStyle = '#5c9bb0'; c.lineWidth = rv.width;
      strokePts(c, rv.pts);
      c.strokeStyle = 'rgba(225,248,250,.45)'; c.lineWidth = rv.width * .35;
      strokePts(c, rv.pts);
    });
    /* 산맥 */
    peaks.forEach(p => {
      c.fillStyle = '#8b7f66';
      c.beginPath(); c.moveTo(p.x - p.s, p.y + p.s * .5); c.lineTo(p.x, p.y - p.s); c.lineTo(p.x + p.s, p.y + p.s * .5); c.closePath(); c.fill();
      c.fillStyle = 'rgba(245,240,225,.7)';
      c.beginPath(); c.moveTo(p.x - p.s * .32, p.y - p.s * .42); c.lineTo(p.x, p.y - p.s); c.lineTo(p.x + p.s * .3, p.y - p.s * .4); c.closePath(); c.fill();
      c.fillStyle = 'rgba(60,40,20,.14)';
      c.beginPath(); c.moveTo(p.x, p.y - p.s); c.lineTo(p.x + p.s, p.y + p.s * .5); c.lineTo(p.x + p.s * .2, p.y + p.s * .5); c.closePath(); c.fill();
    });
    /* 숲 */
    trees.forEach(t => {
      c.fillStyle = 'rgba(0,0,0,.18)';
      c.beginPath(); c.ellipse(t.x + 1.5, t.y + 1, t.s * .7, t.s * .35, 0, 0, 7); c.fill();
      c.fillStyle = '#3f6544';
      c.beginPath(); c.moveTo(t.x, t.y - t.s * 1.6); c.lineTo(t.x + t.s * .62, t.y + t.s * .5); c.lineTo(t.x - t.s * .62, t.y + t.s * .5); c.closePath(); c.fill();
      c.fillStyle = '#4f7a4f';
      c.beginPath(); c.moveTo(t.x, t.y - t.s * 1.6); c.lineTo(t.x + t.s * .3, t.y + t.s * .1); c.lineTo(t.x - t.s * .1, t.y + t.s * .1); c.closePath(); c.fill();
    });
    /* 도로 */
    YW.ROADS.forEach(([a, b]) => {
      const A = YW.BY_ID[a], B = YW.BY_ID[b];
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(90,66,38,.5)'; c.lineWidth = 9;
      line(c, A, B);
      c.strokeStyle = '#8a6d46'; c.lineWidth = 6;
      line(c, A, B);
      c.strokeStyle = 'rgba(245,228,190,.5)'; c.lineWidth = 2;
      c.setLineDash([7, 9]); line(c, A, B); c.setLineDash([]);
    });
    /* 지도 테두리 */
    c.strokeStyle = 'rgba(214,183,120,.55)'; c.lineWidth = 4;
    c.strokeRect(24, 24, YW.W - 48, YW.H - 48);
    c.strokeStyle = 'rgba(214,183,120,.22)'; c.lineWidth = 12;
    c.strokeRect(30, 30, YW.W - 60, YW.H - 60);
  }

  function line(c, A, B) {
    c.beginPath();
    const mx = (A.x + B.x) / 2 + (B.y - A.y) * 0.05;
    const my = (A.y + B.y) / 2 - (B.x - A.x) * 0.05;
    c.moveTo(A.x, A.y); c.quadraticCurveTo(mx, my, B.x, B.y); c.stroke();
  }
  function strokePts(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2, yc = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
    }
    const l = pts[pts.length - 1];
    c.lineTo(l[0], l[1]); c.stroke();
  }

  /* ---------------- 영토 필드 ---------------- */
  const FW = 260, FH = 199, FIELD_BORDER = false;
  let fieldCv, fieldCtx, fieldData = null, fieldDirty = true, fieldAnim = 0, lastFieldSig = '';
  R.field = { counts: {} };

  function makeField() {
    fieldCv = document.createElement('canvas');
    fieldCv.width = FW; fieldCv.height = FH;
    fieldCtx = fieldCv.getContext('2d');
    fieldData = fieldCtx.createImageData(FW, FH);
    fieldDirty = true;
  }

  function rebuildField() {
    const s = YE.s;
    if (!s) return;
    const data = fieldData.data;
    const counts = {};
    const cellW = YW.W / FW, cellH = YW.H / FH;
    const owners = new Int8Array(FW * FH).fill(-1);
    const list = s.castles.filter(c => c.owner && c.inflT > 0.02);
    const cols = list.map(c => {
      const f = YW.FAC[c.owner === 'p' ? s.playerFac : c.owner];
      return hexToRgb(f ? f.color : '#888');
    });
    for (let j = 0; j < FH; j++) {
      for (let i = 0; i < FW; i++) {
        const wx = (i + .5) * cellW, wy = (j + .5) * cellH;
        let best = -1, bestD = 1e9;
        for (let k = 0; k < list.length; k++) {
          const c = list[k], def = YW.BY_ID[c.id];
          const d = Math.hypot(wx - def.x, wy - def.y);
          const rad = def.infl * (0.3 + c.inflT * 0.7) * 0.94;
          const dn = d / rad;
          if (dn < bestD) { bestD = dn; best = k; }
        }
        const p = (j * FW + i) * 4;
        if (best >= 0 && bestD < 1) {
          const col = cols[best];
          const strength = Math.pow(1 - bestD, 0.55);
          const a = Math.min(.74, (0.1 + strength * 0.5) * list[best].inflT);
          data[p] = Math.min(255, Math.round(col[0] * 0.9 + 30));
          data[p + 1] = Math.min(255, Math.round(col[1] * 0.9 + 30));
          data[p + 2] = Math.min(255, Math.round(col[2] * 0.9 + 30));
          data[p + 3] = Math.round(a * 255);
          owners[j * FW + i] = best;
          const key = list[best].owner;
          counts[key] = (counts[key] || 0) + 1;
        } else {
          data[p + 3] = 0;
        }
      }
    }
    /* 영토 경계 — 살짝 밝게 그어 색 경계를 또렷하게 */
    if (FIELD_BORDER) for (let j = 0; j < FH; j++) {
      for (let i = 0; i < FW; i++) {
        const k = j * FW + i, o = owners[k];
        if (o < 0) continue;
        const right = i + 1 < FW ? owners[k + 1] : -1;
        const down = j + 1 < FH ? owners[k + FW] : -1;
        if (right !== o || down !== o) {
          const p = k * 4, c = cols[o];
          data[p] = Math.min(255, c[0] + 80);
          data[p + 1] = Math.min(255, c[1] + 80);
          data[p + 2] = Math.min(255, c[2] + 80);
          data[p + 3] = 200;
        }
      }
    }
    fieldCtx.putImageData(fieldData, 0, 0);
    R.field.counts = counts;
    R.field.cells = FW * FH;
    fieldDirty = false;
  }
  R.markDirty = () => { fieldDirty = true; };

  function hexToRgb(h) {
    h = (h || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map(x => x + x).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  /* ---------------- 그리기 ---------------- */
  R.draw = function (t) {
    if (!ctx || !YE.s) return;
    now = t / 1000;
    const s = YE.s;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    labelBoxes = [];
    ctx.clearRect(0, 0, VW, VH);
    /* 바탕 — 어두운 나무 탁자 위의 지도 */
    const bg = ctx.createRadialGradient(VW / 2, VH * .45, 40, VW / 2, VH * .45, Math.max(VW, VH) * .78);
    bg.addColorStop(0, '#2a1e10'); bg.addColorStop(.6, '#17110a'); bg.addColorStop(1, '#0b0805');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, VW, VH);
    ctx.save();
    ctx.globalAlpha = .35;
    ctx.strokeStyle = '#3a2a16'; ctx.lineWidth = 1;
    for (let i = -VH; i < VW + VH; i += 26) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - VH, VH); ctx.stroke();
    }
    ctx.restore();

    /* 지도 그림자 */
    ctx.save();
    const mp = worldToScreen(0, 0), mp2 = worldToScreen(YW.W, YW.H);
    ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#3d4f3c';
    ctx.fillRect(mp.x, mp.y, mp2.x - mp.x, mp2.y - mp.y);
    ctx.restore();

    /* 지형 (카메라 변환) */
    ctx.save();
    ctx.translate(VW / 2, VH / 2);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-cam.x, -cam.y);
    ctx.imageSmoothingEnabled = true;
    if (terrainCv) ctx.drawImage(terrainCv, 0, 0);
    ctx.restore();

    /* 영토 — 소유/번짐이 바뀔 때만 다시 계산 */
    let sig = '';
    for (const c of s.castles) sig += (c.owner || '-') + (c.inflT < 1 ? c.inflT.toFixed(2) : '1') + '|';
    if (sig !== lastFieldSig) { lastFieldSig = sig; fieldDirty = true; fieldAnim = 0; }
    if (fieldDirty) {
      fieldAnim++;
      if (fieldAnim % 2 === 1 || !s.castles.some(c => c.owner && c.inflT < 1)) rebuildField();
    }
    ctx.save();
    ctx.translate(VW / 2, VH / 2);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-cam.x, -cam.y);
    ctx.globalAlpha = .94;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fieldCv, 0, 0, YW.W, YW.H);
    ctx.globalAlpha = 1;
    /* 성 발광 */
    s.castles.forEach(c => {
      if (!c.owner) return;
      const def = YW.BY_ID[c.id], f = YW.FAC[c.owner === 'p' ? s.playerFac : c.owner];
      if (!f) return;
      const g = ctx.createRadialGradient(def.x, def.y, 4, def.x, def.y, 40 * c.inflT);
      g.addColorStop(0, hexA(f.color, .16)); g.addColorStop(1, hexA(f.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(def.x, def.y, 40 * c.inflT, 0, 7); ctx.fill();
    });
    ctx.restore();

    /* 성 */
    s.castles.forEach(c => { drawCastle(c); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); });

    /* 주문 표시 */
    if (s.order) drawOrder(s.order);

    /* 부대 */
    s.squads.forEach(q => { drawSquad(q); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); });

    /* fx */
    drawFx(s);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    /* 일기토 · 컷인 */
    if (s.duel) drawDuel(s.duel);
    if (s.cutin) drawCutin(s.cutin);

    /* 화면 테두리 비네트 */
    const v = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * .35, VW / 2, VH / 2, Math.max(VW, VH) * .72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(8,10,8,.3)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, VW, VH);

    /* 축소했을 때만 — 판도 제목과 세력 범례 */
    if (cam.z < 0.4) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(232,192,105,.55)';
      ctx.font = "400 15px 'Jua',sans-serif";
      ctx.fillText('천 하 판 도', VW / 2, VH * 0.215);
      ctx.strokeStyle = 'rgba(232,192,105,.22)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(VW / 2 - 66, VH * 0.245); ctx.lineTo(VW / 2 + 66, VH * 0.245); ctx.stroke();
      const facs = YD.FACTIONS;
      let lx = VW / 2 - (facs.length * 62) / 2 + 31;
      const ly = VH * 0.715;
      facs.forEach(f => {
        const mine = f.bonus.id === s.playerFac;
        ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(lx - 22, ly, 4, 0, 7); ctx.fill();
        ctx.fillStyle = mine ? '#fff3d6' : 'rgba(230,214,178,.72)';
        ctx.font = `${mine ? '700 ' : ''}10px 'Jua',sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(f.faction, lx - 15, ly);
        ctx.textAlign = 'center';
        lx += 62;
      });
      ctx.restore();
    }
  };

  function hexA(h, a) {
    const c = hexToRgb(h);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  R.hexA = hexA;

  /* ---- 성 그리기 ---- */
  function drawCastle(c) {
    const def = YW.BY_ID[c.id];
    const p = worldToScreen(def.x, def.y);
    const z = cam.z;
    if (p.x < -160 || p.x > VW + 160 || p.y < -160 || p.y > VH + 160) return;
    const owner = c.owner;
    const fac = owner ? YW.FAC[owner === 'p' ? YE.s.playerFac : owner] : null;
    const ownerCol = fac ? fac.color : '#b9b3a2';
    const isCap = def.type === 'capital';
    const scale = (isCap ? 1.14 : def.type === 'key' ? 1.02 : .9) * clamp(z, .3, 1.6);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(scale, scale);

    /* 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,.30)';
    ctx.beginPath(); ctx.ellipse(0, 16, 40, 13, 0, 0, 7); ctx.fill();

    if (z < .34) {
      /* 축소 시: 깃발 점 */
      ctx.fillStyle = ownerCol;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
      ctx.restore();
      drawCastleLabel(c, def, p, ownerCol, z);
      return;
    }

    /* 성벽 본체 */
    ctx.fillStyle = '#8d8270';
    ctx.beginPath();
    ctx.moveTo(-34, 12); ctx.lineTo(-34, -8); ctx.lineTo(34, -8); ctx.lineTo(34, 12); ctx.closePath(); ctx.fill();
    if (owner) { ctx.fillStyle = ownerCol; ctx.globalAlpha = .16; ctx.fillRect(-34, -8, 68, 20); ctx.globalAlpha = 1; }
    ctx.fillStyle = '#a89a83';
    ctx.fillRect(-34, -13, 68, 7);
    /* 성가퀴 */
    for (let i = -32; i <= 28; i += 10) { ctx.fillRect(i, -19, 6, 7); }
    /* 문 */
    ctx.fillStyle = '#3a2b1a';
    ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(-6, 0); ctx.quadraticCurveTo(0, -7, 6, 0); ctx.lineTo(6, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,160,.28)'; ctx.lineWidth = 1; ctx.stroke();
    /* 망루 */
    [[-30, -22], [22, -22]].forEach(([tx, ty]) => {
      ctx.fillStyle = '#9a8d77'; ctx.fillRect(tx, ty, 9, 20);
      ctx.fillStyle = '#6b5f4d'; ctx.fillRect(tx - 1, ty - 5, 11, 5);
      ctx.fillStyle = ownerCol; ctx.globalAlpha = .55; ctx.fillRect(tx + 1, ty + 3, 7, 3); ctx.globalAlpha = 1;
      ctx.fillStyle = '#2b2118'; ctx.fillRect(tx + 3, ty + 7, 3, 3);
    });
    /* 지붕(성 중심) */
    ctx.fillStyle = ownerCol; ctx.globalAlpha = .9;
    ctx.beginPath(); ctx.moveTo(-16, -20); ctx.lineTo(0, -34); ctx.lineTo(16, -20); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();

    /* 깃대·깃발 */
    const wave = Math.sin(now * 2.2 + def.x * .02) * 2;
    ctx.strokeStyle = '#241a10'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(0, -58); ctx.stroke();
    ctx.fillStyle = ownerCol;
    ctx.beginPath(); ctx.moveTo(0, -58); ctx.quadraticCurveTo(11, -55 + wave, 21, -52); ctx.quadraticCurveTo(11, -48 + wave, 0, -45); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = .8; ctx.stroke();

    /* 요충지 봉쇄 — 가을에 열린다 */
    if (YE.keyLocked(c)) {
      ctx.fillStyle = 'rgba(18,13,7,.82)';
      ctx.beginPath(); ctx.arc(0, -1, 7.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8c069'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = '#ffe7ae'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, -2.4, 2.6, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#ffe7ae'; ctx.fillRect(-3.2, -2.4, 6.4, 5);
      ctx.fillStyle = '#241505'; ctx.fillRect(-.6, 0, 1.2, 1.8);
    }

    /* 피해 · 공성 표시 */
    if (c.wall < c.maxWall) {
      const w = 62, hp = c.wall / c.maxWall;
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(-w / 2, 20, w, 5);
      ctx.fillStyle = hp > .5 ? '#8fd06a' : hp > .25 ? '#f2c14e' : '#e8604a';
      ctx.fillRect(-w / 2, 20, w * hp, 5);
    }
    if (c.dmgT > 0) {
      ctx.fillStyle = 'rgba(255,210,120,.38)';
      ctx.beginPath(); ctx.arc(Math.sin(now * 40) * 9, -2, 10, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,190,.8)';
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + now * 6;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 14, -4 + Math.sin(a) * 8, 1.6, 0, 7); ctx.fill();
      }
    }
    ctx.restore();

    drawCastleLabel(c, def, p, ownerCol, z);
  }

  function drawCastleLabel(c, def, p, col, z) {
    if (z < 0.34 && def.type !== 'capital' && def.type !== 'key') return;
    if (z < 0.28 && def.type !== 'capital') return;
    const name = def.name;
    const fs = z < .45 ? 10 : 11;
    ctx.font = `700 ${fs}px 'Jua','Gowun Dodum',sans-serif`;
    const tw = ctx.measureText(name).width;
    const locked = YE.keyLocked(c);
    const gtxt = locked ? '봉쇄' : (c.owner ? String(Math.round(c.gar)) : '');
    const gw = gtxt ? (locked ? 26 : 20) : 0;
    const w = tw + 22 + gw, h = fs + 8;
    let x = clamp(p.x - w / 2, 6, VW - w - 6);
    let y = clamp(p.y - (z < .34 ? 32 : 62), 92, VH - h - 96);
    ctx.fillStyle = 'rgba(16,13,9,.78)';
    roundRect(ctx, x, y, w, h, 5); ctx.fill();
    ctx.strokeStyle = hexA(locked ? '#c9b78f' : col, .85); ctx.lineWidth = 1.2;
    roundRect(ctx, x, y, w, h, 5); ctx.stroke();
    ctx.fillStyle = locked ? '#c9b78f' : col;
    ctx.beginPath(); ctx.arc(x + 7, y + h / 2, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6edda';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(name, x + 13, y + h / 2 + .5);
    if (gtxt) {
      ctx.font = `600 9px 'Gowun Dodum',sans-serif`;
      ctx.fillStyle = locked ? 'rgba(232,192,105,.75)' : 'rgba(246,237,218,.62)';
      ctx.textAlign = 'right';
      ctx.fillText(gtxt, x + w - 7, y + h / 2 + .5);
    }
    ctx.textAlign = 'left';
    labelBoxes.push({ x, y, w, h });
  }

  function mixWhite(h, t) {
    const c = hexToRgb(h);
    return `rgb(${Math.round(c[0] + (255 - c[0]) * t)},${Math.round(c[1] + (255 - c[1]) * t)},${Math.round(c[2] + (255 - c[2]) * t)})`;
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  /* ---- 부대 ---- */
  function formation(sq) {
    const n = clamp(Math.round(sq.count * 0.55), 7, 34);
    const main = sq.unit;
    const out = [];
    const cols = n > 26 ? 7 : n > 14 ? 6 : 5;
    let placed = 0, row = 0;
    while (placed < n) {
      const rowCount = Math.min(cols, n - placed);
      for (let i = 0; i < rowCount; i++) {
        const role = row === 0 ? (main === 'cavalry' ? 'cavalry' : main === 'bow' ? 'bow' : 'shield')
          : row === 1 ? main : row === 2 ? (main === 'bow' ? 'bow' : 'spear') : 'bow';
        const y = (i - (rowCount - 1) / 2) * 8.0;
        const x = 12 - row * 9.5;
        out.push({ x, y, role, ph: i * 1.7 + row * 0.9 });
      }
      placed += rowCount; row++;
    }
    /* 측면 기병 */
    if (n > 9) {
      out.push({ x: 2, y: -17, role: 'cavalry', ph: 2 });
      out.push({ x: 2, y: 17, role: 'cavalry', ph: 4 });
    }
    return out;
  }

  function drawSquad(sq) {
    if (sq.state === 'dead') return;
    const p = worldToScreen(sq.x, sq.y);
    const z = cam.z;
    if (p.x < -120 || p.x > VW + 120 || p.y < -120 || p.y > VH + 120) return;
    const s = YE.s;
    const col = YW.FAC[sq.side === 'p' ? s.playerFac : sq.side];
    const color = col ? col.color : '#ccc';

    /* 선택 표시 */
    if (s.selected === sq.id) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,226,140,.9)'; ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]); ctx.lineDashOffset = -now * 20;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 4, 30 * Math.max(.6, z), 20 * Math.max(.6, z), 0, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (z < .40) {
      /* 축소 — 부대 표식 */
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(0, 4, 8, 3.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 2); ctx.lineTo(-7, 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = "700 8px 'Jua',sans-serif"; ctx.textAlign = 'center';
      ctx.fillText(Math.round(sq.count), 0, 11);
      ctx.restore();
      return;
    }

    const ang = sq.face || 0;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const sc = clamp(z, .45, 2) * 1.28;
    const dots = formation(sq);
    const walk = (sq.state === 'move' || sq.state === 'retreat' || sq.state === 'siege') ? now * 9 : now * 2;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(sc, sc);

    /* 부대 발치 — 세력 색 링 */
    ctx.fillStyle = hexA(color, .12);
    ctx.beginPath(); ctx.ellipse(0, 5, 23, 11, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = hexA(color, .28); ctx.lineWidth = 1; ctx.stroke();
    /* 부대 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,.20)';
    ctx.beginPath(); ctx.ellipse(0, 6, 20, 9, 0, 0, 7); ctx.fill();

    /* 병사 — 뒤쪽 열부터 그려 앞열이 앞에 서게 */
    for (let di = dots.length - 1; di >= 0; di--) {
      const d = dots[di];
      const rx = d.x * cos - d.y * sin, ry = d.x * sin + d.y * cos;
      drawSoldier(rx, ry, d.role, color, walk + d.ph, sq.hitT > 0, z);
    }

    /* 선두 장수 */
    if (sq.hero) {
      const hx = 22 * cos, hy = 22 * sin;
      drawHeroToken(hx, hy, sq.hero, color, ang, sq.hitT > 0);
    }

    ctx.restore();

    /* 병력 바 + 숫자 */
    const w = clamp(30, 24, 44);
    const bx = p.x - w / 2;
    let by = p.y - 34 * Math.max(.65, Math.min(1.4, z)) - (sq.hero ? 34 : 0);
    const boxW = Math.max(w, 26), boxH = 16;
    let tries = 0;
    const overlaps = (bx, byy) => labelBoxes.some(o => !(bx + boxW <= o.x - 2 || o.x + o.w <= bx - 2 || byy + boxH <= o.y - 2 || o.y + o.h <= byy - 2));
    while (overlaps(p.x - boxW / 2, by - boxH) && tries < 4) { by -= (boxH + 3); tries++; }
    labelBoxes.push({ x: p.x - boxW / 2, y: by - boxH, w: boxW, h: boxH });
    const frac = clamp(sq.count / sq.max, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.62)'; roundRect(ctx, bx, by, w, 4, 2); ctx.fill();
    ctx.fillStyle = frac > .55 ? color : frac > .28 ? '#f2c14e' : '#e8604a';
    roundRect(ctx, bx, by, w * frac, 4, 2); ctx.fill();
    ctx.font = "700 10px 'Jua',sans-serif"; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,.65)';
    ctx.fillText(Math.round(sq.count), p.x + 1, by - 3);
    ctx.fillStyle = '#fff4d8';
    ctx.fillText(Math.round(sq.count), p.x, by - 4);
    if (sq.hero && z > .95) {
      ctx.font = "600 9px 'Gowun Dodum',sans-serif";
      ctx.fillStyle = 'rgba(255,240,200,.9)';
      ctx.fillText(YE.heroName(sq.hero), p.x, by - 14);
    }
    if (sq.side === 'p' && s.hornT > 0 && z > .8) {
      ctx.fillStyle = 'rgba(255,209,102,.9)';
      ctx.font = "700 9px 'Jua',sans-serif";
      ctx.fillText('호령', p.x, by + 14);
    }
    if (sq.state === 'siege' && z > .8) {
      ctx.fillStyle = 'rgba(255,160,90,.95)';
      ctx.font = "700 9px 'Jua',sans-serif";
      ctx.fillText('공성', p.x, by + 14);
    }
  }

  function drawSoldier(x, y, role, color, ph, hit, z) {
    const bob = Math.sin(ph) * 0.8;
    ctx.save();
    ctx.translate(x, y + bob);
    /* 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath(); ctx.ellipse(0, 4.0, 2.8, 1.2, 0, 0, 7); ctx.fill();
    /* 다리 */
    ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-1, 1.6); ctx.lineTo(-1.5, 3.5); ctx.moveTo(1, 1.6); ctx.lineTo(1.5, 3.5); ctx.stroke();
    /* 몸통 */
    ctx.fillStyle = hit ? mixWhite(color, .62) : color;
    roundRect(ctx, -2.4, -2.1, 4.8, 4.1, 1.7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = .5; ctx.stroke();
    /* 머리 */
    ctx.fillStyle = '#f2c9a2';
    ctx.beginPath(); ctx.arc(0, -3.0, 1.9, 0, 7); ctx.fill();
    /* 투구 */
    ctx.fillStyle = '#2b2016';
    ctx.beginPath(); ctx.arc(0, -3.5, 2.1, Math.PI, 0); ctx.fill();
    ctx.fillRect(-2.1, -3.7, 4.2, .8);
    /* 병기 */
    if (role === 'shield') {
      ctx.fillStyle = '#b7bfc9';
      ctx.beginPath(); ctx.arc(-3.1, 0.2, 1.85, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(40,30,20,.55)'; ctx.lineWidth = .45; ctx.stroke();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(-3.1, 0.2, .7, 0, 7); ctx.fill();
    } else if (role === 'spear') {
      ctx.strokeStyle = '#d8c39a'; ctx.lineWidth = .7;
      ctx.beginPath(); ctx.moveTo(2.4, 2.2); ctx.lineTo(3.4, -3.6); ctx.stroke();
      ctx.fillStyle = '#e8e2d2';
      ctx.beginPath(); ctx.moveTo(3.4, -4.7); ctx.lineTo(4.1, -3.1); ctx.lineTo(2.7, -3.1); ctx.closePath(); ctx.fill();
    } else if (role === 'bow') {
      ctx.strokeStyle = '#8a5f34'; ctx.lineWidth = .7;
      ctx.beginPath(); ctx.arc(2.4, -0.8, 2.0, -1.1, 1.1); ctx.stroke();
    } else if (role === 'cavalry') {
      ctx.fillStyle = '#5a4430';
      ctx.beginPath(); ctx.ellipse(0, 3.2, 4.2, 2.0, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#3a2c20';
      ctx.beginPath(); ctx.ellipse(3.2, 1.9, 1.5, 1.4, .3, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function drawHeroToken(x, y, heroId, color, ang, hit) {
    const h = YE.heroOf(heroId);
    ctx.save();
    ctx.translate(x, y);
    /* 깃발 */
    ctx.strokeStyle = '#241a10'; ctx.lineWidth = .9;
    ctx.beginPath(); ctx.moveTo(-7.5, 5); ctx.lineTo(-7.5, -14); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(-7.5, -14); ctx.lineTo(1, -11.5); ctx.lineTo(-7.5, -8); ctx.closePath(); ctx.fill();
    /* 원형 배경 */
    ctx.fillStyle = 'rgba(20,14,8,.85)';
    ctx.beginPath(); ctx.arc(0, 0, 8.6, 0, 7); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke();
    const src = h && (h.sprite || h.portrait);
    const im = src ? img(src) : null;
    if (im) {
      ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 7.4, 0, 7); ctx.clip(); ctx.drawImage(im, -7.4, -8.6, 14.8, 14.8); ctx.restore();
    } else {
      ctx.fillStyle = '#f2c9a2'; ctx.beginPath(); ctx.arc(0, -1, 3.6, 0, 7); ctx.fill();
      ctx.fillStyle = '#2b2016'; ctx.beginPath(); ctx.arc(0, -2.6, 4, Math.PI, 0); ctx.fill();
    }
    if (hit) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(0, 0, 8.6, 0, 7); ctx.fill(); }
    ctx.restore();
  }

  /* ---- 주문 표시 ---- */
  function drawOrder(o) {
    const p = worldToScreen(o.x, o.y);
    const t = 1 - Math.max(0, o.t) / 0.7;
    ctx.save();
    ctx.strokeStyle = hexA(o.color || '#ffd166', .9 * (1 - t));
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8 + t * 26, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 5); ctx.lineTo(p.x + 5, p.y + 5); ctx.moveTo(p.x + 5, p.y - 5); ctx.lineTo(p.x - 5, p.y + 5); ctx.stroke();
    ctx.restore();
  }

  /* ---- fx ---- */
  function drawFx(s) {
    s.fx.forEach(f => {
      const k = clamp(f.life / f.max, 0, 1);
      if (f.type === 'dmg') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.font = `700 ${11 + (1 - k) * 4}px 'Jua',sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)';
        ctx.strokeText(f.text, p.x, p.y);
        ctx.fillStyle = f.color || '#ffe066';
        ctx.fillText(f.text, p.x, p.y);
        ctx.restore();
      } else if (f.type === 'arrow') {
        const a = worldToScreen(f.x1, f.y1), b = worldToScreen(f.x2, f.y2);
        const t = 1 - k;
        ctx.save();
        ctx.strokeStyle = f.color || '#ffe7a0';
        ctx.globalAlpha = k;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const cx = (a.x + b.x) / 2, cy = Math.min(a.y, b.y) - 26 * Math.sin(t * Math.PI);
        ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx, cy, b.x, b.y); ctx.stroke();
        ctx.fillStyle = '#fff6d0';
        ctx.beginPath(); ctx.arc(b.x, b.y, 1.6, 0, 7); ctx.fill();
        ctx.restore();
      } else if (f.type === 'slash') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(f.ang);
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color || '#fff2c6'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 12, -0.9, 0.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 7, -0.7, 0.7); ctx.stroke();
        ctx.restore();
      } else if (f.type === 'smash') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.fillStyle = f.color || '#e6c68a';
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * 7 + now * 2;
          ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * 10 * (1 - k), p.y + Math.sin(a) * 8 * (1 - k), 2.2, 0, 7); ctx.fill();
        }
        ctx.restore();
      } else if (f.type === 'ring' || f.type === 'horn') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        const r = (f.r || 0) * cam.z;
        ctx.strokeStyle = f.color || '#ffd166';
        ctx.globalAlpha = k * (f.type === 'horn' ? .9 : .8);
        ctx.lineWidth = f.type === 'horn' ? 3 : 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, r), 0, 7); ctx.stroke();
        if (f.type === 'horn') {
          ctx.globalAlpha = k * .5; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, r * .65), 0, 7); ctx.stroke();
        }
        ctx.restore();
      } else if (f.type === 'capture' || f.type === 'burst') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color || '#ffd166'; ctx.lineWidth = 2.4;
        const r = (1 - k) * 60 * Math.max(.6, cam.z);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.fillStyle = f.color;
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * 7;
          ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * .7, 2, 0, 7); ctx.fill();
        }
        ctx.restore();
      } else if (f.type === 'up') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.fillStyle = '#ffe9a8';
        ctx.font = "700 14px 'Jua',sans-serif"; ctx.textAlign = 'center';
        ctx.fillText('발전!', p.x, p.y - 20 - (1 - k) * 20);
        ctx.restore();
      } else if (f.type === 'duelHit') {
        const p = worldToScreen(f.x, f.y);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.fillStyle = f.color || '#fff';
        ctx.font = "700 22px 'Jua',sans-serif"; ctx.textAlign = 'center';
        ctx.fillText('⚡', p.x, p.y);
        ctx.restore();
      }
    });
  }

  /* ---- 장수 컷인 ---- */
  function drawCutin(c) {
    const k = c.t / c.life;
    const inT = Math.min(1, k / .16), outT = Math.min(1, (1 - k) / .2);
    const a = Math.min(inT, outT);
    if (a <= 0) return;
    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
    const cx = VW / 2, cy = VH * 0.30;
    const w = Math.min(VW - 28, 330), h = 84;
    const x0 = cx - w / 2, y0 = cy - h / 2;
    /* 은은한 금빛 후광 */
    const gl = ctx.createRadialGradient(cx, cy, 8, cx, cy, 200);
    gl.addColorStop(0, 'rgba(255,206,110,.26)');
    gl.addColorStop(.55, 'rgba(255,180,70,.09)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(x0 - 30, y0 - 110, w + 60, h + 220);
    /* 배너 */
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, 'rgba(24,16,8,0)');
    g.addColorStop(.1, 'rgba(30,20,10,.95)');
    g.addColorStop(.9, 'rgba(30,20,10,.95)');
    g.addColorStop(1, 'rgba(24,16,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = 'rgba(255,209,102,.85)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 26, y0); ctx.lineTo(x0 + w - 26, y0);
    ctx.moveTo(x0 + 26, y0 + h); ctx.lineTo(x0 + w - 26, y0 + h);
    ctx.stroke();
    /* 초상화 */
    const im = img(c.hero.portrait);
    ctx.save();
    ctx.beginPath(); ctx.arc(x0 + 52, cy, 31, 0, 7); ctx.clip();
    ctx.fillStyle = '#1a120a'; ctx.fillRect(x0 + 18, cy - 34, 68, 68);
    if (im) ctx.drawImage(im, x0 + 21, cy - 31, 62, 62);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x0 + 52, cy, 31, 0, 7); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe7ae'; ctx.font = "700 17px 'Jua',sans-serif";
    ctx.fillText(c.hero.name, x0 + 96, cy - 13);
    ctx.fillStyle = '#fff6dd'; ctx.font = "700 21px 'Jua',sans-serif";
    ctx.fillText('「' + c.name + '」', x0 + 96, cy + 15);
    ctx.restore();
  }

  /* ---- 일기토 ---- */
  function drawDuel(d) {
    const k = d.t / d.life;
    const a = Math.min(1, k / .12, (1 - k) / .15);
    if (a <= 0) return;
    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalAlpha = a;
    const w = Math.min(VW - 32, 310), h = 104;
    const x0 = (VW - w) / 2, y0 = VH * 0.30 - h / 2;
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, 'rgba(20,14,8,0)');
    g.addColorStop(.12, 'rgba(24,17,9,.96)');
    g.addColorStop(.88, 'rgba(24,17,9,.96)');
    g.addColorStop(1, 'rgba(20,14,8,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = 'rgba(232,192,105,.75)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0 + 26, y0); ctx.lineTo(x0 + w - 26, y0);
    ctx.moveTo(x0 + 26, y0 + h); ctx.lineTo(x0 + w - 26, y0 + h); ctx.stroke();
    /* 두 장수 */
    [[d.a, x0 + 52], [d.b, x0 + w - 52]].forEach(([h2, hx]) => {
      const hero = YE.heroOf(h2.hero);
      const im = hero ? img(hero.sprite || hero.portrait) : null;
      ctx.save();
      ctx.beginPath(); ctx.arc(hx, y0 + h / 2, 32, 0, 7); ctx.clip();
      ctx.fillStyle = '#1a120a'; ctx.fillRect(hx - 34, y0 + h / 2 - 34, 68, 68);
      if (im) ctx.drawImage(im, hx - 30, y0 + h / 2 - 32, 60, 60);
      ctx.restore();
      ctx.strokeStyle = h2.color || '#ffd166'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(hx, y0 + h / 2, 32, 0, 7); ctx.stroke();
    });
    /* VS · 일기토 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe7ae'; ctx.font = "700 15px 'Jua',sans-serif";
    ctx.fillText('일 기 토', VW / 2, y0 + 26);
    ctx.fillStyle = '#fff6dd'; ctx.font = "700 30px 'Jua',sans-serif";
    ctx.fillText('VS', VW / 2, y0 + h / 2 + 8);
    if (Math.sin(k * Math.PI * 6) > 0.1) {
      ctx.fillStyle = '#fff2b0'; ctx.font = "700 20px 'Jua',sans-serif";
      ctx.fillText('⚡', VW / 2, y0 + h / 2 - 22);
    }
    ctx.restore();
  }

  /* ---- 미니맵 없이 전체 보기 ---- */
  R.fitAll = function () {
    R.centerOn(YW.W / 2, YW.H / 2, R.minZoom());
  };

  global.YR = R;
})(window);
