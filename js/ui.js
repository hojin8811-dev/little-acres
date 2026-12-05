/*!
 * 삼국지 꼬마 영지전 v1 — UI (ui.js)
 * 데이터(YD)의 속성만 읽어 화면을 그립니다. 새 병종/영웅/보물은 자동으로 목록에 나타납니다.
 */
(function (global) {
  'use strict';
  const YD = global.YD;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const num = v => Number.isFinite(v) ? Math.max(0, Math.floor(v)).toLocaleString('ko-KR') : '0';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const UI = {
    game: null, canvas: null, ctx: null, dpr: 1,
    w: 0, h: 0, fit: 16,
    cam: { zoom: 1, cx: 10.5, cy: 10.5 },
    sel: null,           // 선택 타일 {x,y}
    tab: 'domestic',
    heroSel: null,
    fx: [],
    battleHideAt: 0,
    battleDismissId: null,
    dirty: true,
    lastHud: 0,
    drag: null,
    loopStarted: false,
  };

  /* ================= 초기화 ================= */
  UI.init = function (game) {
    UI.game = game;
    UI.canvas = $('#map');
    UI.ctx = UI.canvas.getContext('2d');
    UI.battleCanvas = $('#bcField');
    UI.alarm = null;
    UI.resize();
    global.addEventListener('resize', UI.resize);
    global.addEventListener('orientationchange', () => setTimeout(UI.resize, 120));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) UI.game.save();
    });

    game.on('log', entry => UI.onLog(entry));
    game.on('change', () => { UI.dirty = true; UI.renderPanel(); });
    game.on('deny', why => UI.toast(why, true));
    game.on('battle', b => UI.onBattle(b));
    game.on('over', r => UI.showResult(r));
    game.on('treasure', tr => UI.toast(`${tr.icon} ${tr.name} 획득!`, false));
    game.on('saved', () => { });
    game.on('season', sn => UI.toast(`${sn.icon} ${sn.name} — ${sn.desc}`, false));
    game.on('alarm', a => UI.onAlarm(a));
    game.on('alarmClear', () => UI.updateAlarm());
    game.on('defendWin', () => { YJSfx.play('capture'); UI.toast('🛡 적 행군을 격퇴했습니다!', false); });
    game.on('eventSpawn', () => { YJSfx.play('event'); UI.toast('🎲 돌발 이벤트가 나타났습니다', false); });
    game.on('eventDone', r => UI.onEventDone(r));
    game.on('heroUnlock', h => { YJSfx.play('capture'); UI.toast(`🎖 ${h.name}이(가) 합류했습니다!`, false); });
    global.addEventListener('yj:data', () => { UI.renderPanel(); });

    UI.bindSound();
    UI.bind();
    UI.renderPanel();
    UI.startLoop();
    UI.refreshHUD(true);
  };

  UI.resize = function () {
    const wrap = $('#mapWrap');
    UI.w = wrap.clientWidth; UI.h = wrap.clientHeight;
    UI.dpr = Math.min(2, global.devicePixelRatio || 1);
    UI.canvas.width = Math.max(1, Math.round(UI.w * UI.dpr));
    UI.canvas.height = Math.max(1, Math.round(UI.h * UI.dpr));
    UI.canvas.style.width = UI.w + 'px';
    UI.canvas.style.height = UI.h + 'px';
    UI.fit = Math.max(9, Math.min(UI.w / YJEngine.W, UI.h / YJEngine.H));
  };

  /* ================= 이벤트 바인딩 ================= */
  UI.bind = function () {
    $('#btnNew').onclick = () => {
      if (UI.game.hasSave()) {
        UI.confirm('새로 시작할까요?', '저장된 영지가 지워집니다.', () => {
          UI.game.wipeSave(); UI.game.newGame(); UI.startGame();
        });
      } else { UI.game.newGame(); UI.startGame(); }
    };
    $('#btnContinue').onclick = () => {
      if (UI.game.load()) UI.startGame();
      else { UI.toast('저장된 게임을 불러오지 못했습니다', true); UI.game.newGame(); UI.startGame(); }
    };
    $('#btnHelp').onclick = () => UI.showHelp();
    if ($('#btnShop')) $('#btnShop').onclick = () => UI.showShop();
    if ($('#btnCodex')) $('#btnCodex').onclick = () => UI.showCodex();
    $('#btnMenu').onclick = () => UI.showMenu();
    $('#btnPause').onclick = () => { UI.game.s.paused = !UI.game.s.paused; UI.game.emit('change'); UI.refreshHUD(true); };
    $$('.spd').forEach(b => b.onclick = () => { UI.game.s.speed = +b.dataset.speed; UI.game.emit('change'); UI.refreshHUD(true); });

    $$('#tabs .tab').forEach(b => b.onclick = () => {
      UI.tab = b.dataset.tab;
      $$('#tabs .tab').forEach(x => x.classList.toggle('active', x === b));
      UI.renderPanel();
    });

    $('#tileClose').onclick = () => { UI.sel = null; $('#tileCard').hidden = true; };
    const bcx = $('#bcClose');
    if (bcx) bcx.onclick = () => {
      const b = UI.game.s && UI.game.s.activeBattle;
      UI.battleDismissId = b ? b.id : null;
      $('#battleCard').hidden = true;
    };
    $('#btnSend').onclick = () => {
      if (!UI.sel) return;
      const sq = UI.game.activeSquad();
      const idx = UI.game.s.squads.indexOf(sq);
      const ok = UI.game.sendSquad(idx, UI.sel.x, UI.sel.y);
      if (ok) $('#tileCard').hidden = true;
      UI.dirty = true;
    };
    $('#btnDefend').onclick = () => {
      if (!UI.sel) return;
      const sq = UI.game.activeSquad();
      const i = UI.game.s.squads.indexOf(sq);
      if (UI.game.defendSquad(i, UI.sel.x, UI.sel.y)) {
        UI.toast('🛡 방어 주둔을 시작합니다', false);
        $('#tileCard').hidden = true;
      }
      UI.dirty = true;
    };
    $('#btnRuinUp').onclick = () => {
      if (!UI.sel) return;
      if (UI.game.upgradeRuin(UI.sel.x, UI.sel.y)) { UI.toast('유적 증축을 시작합니다'); UI.updateTileCard(); }
    };
    $('#btnFort').onclick = () => {
      if (!UI.sel) return;
      if (UI.game.buildFortress(UI.sel.x, UI.sel.y)) { UI.toast('요새를 건설했습니다'); UI.updateTileCard(); }
    };

    $('#zoomIn').onclick = () => UI.setZoom(UI.cam.zoom * 1.5);
    $('#zoomOut').onclick = () => UI.setZoom(UI.cam.zoom / 1.5);
    $('#zoomFit').onclick = () => { UI.cam.zoom = 1; UI.cam.cx = 10.5; UI.cam.cy = 10.5; };

    // 캔버스 입력
    const cv = UI.canvas;
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      UI.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, cam: { cx: UI.cam.cx, cy: UI.cam.cy }, t: performance.now() };
    });
    cv.addEventListener('pointermove', e => {
      if (!UI.drag) return;
      const dx = e.clientX - UI.drag.sx, dy = e.clientY - UI.drag.sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) UI.drag.moved = true;
      if (UI.drag.moved && UI.cam.zoom > 1.01) {
        const tp = UI.fit * UI.cam.zoom;
        UI.cam.cx = UI.drag.cam.cx - dx / tp;
        UI.cam.cy = UI.drag.cam.cy - dy / tp;
        UI.clampCam();
      }
    });
    cv.addEventListener('pointerup', e => {
      const d = UI.drag; UI.drag = null;
      if (!d) return;
      if (!d.moved) UI.tapAt(e.clientX, e.clientY);
      if (UI.cam.zoom > 1.01 && !d.moved && performance.now() - d.t < 200) { /* 탭은 선택 */ }
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      UI.setZoom(UI.cam.zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18));
    }, { passive: false });
    let pinch = null;
    cv.addEventListener('touchstart', e => {
      if (e.touches.length === 2) pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), z: UI.cam.zoom };
    }, { passive: true });
    cv.addEventListener('touchmove', e => {
      if (e.touches.length === 2 && pinch) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        UI.setZoom(pinch.z * (d / pinch.d));
      }
    }, { passive: true });
    cv.addEventListener('touchend', () => { pinch = null; });
  };

  UI.setZoom = function (z) {
    UI.cam.zoom = Math.max(1, Math.min(3, z));
    UI.clampCam();
  };
  UI.clampCam = function () {
    const half = YJEngine.W / (2 * UI.cam.zoom), halfY = YJEngine.H / (2 * UI.cam.zoom);
    UI.cam.cx = Math.max(half, Math.min(YJEngine.W - half, UI.cam.cx));
    UI.cam.cy = Math.max(halfY, Math.min(YJEngine.H - halfY, UI.cam.cy));
  };

  /* ================= 좌표 변환 ================= */
  UI.tilePx = function () { return UI.fit * UI.cam.zoom; };
  UI.origin = function () {
    const tp = UI.tilePx();
    return { x: UI.w / 2 - UI.cam.cx * tp, y: UI.h / 2 - UI.cam.cy * tp, tp };
  };
  UI.tileScreen = function (x, y) {
    const o = UI.origin();
    return { x: o.x + (x + 0.5) * o.tp, y: o.y + (y + 0.5) * o.tp, tp: o.tp };
  };
  UI.tapAt = function (cx, cy) {
    const r = UI.canvas.getBoundingClientRect();
    const o = UI.origin();
    const px = cx - r.left - o.x, py = cy - r.top - o.y;
    const x = Math.floor(px / o.tp), y = Math.floor(py / o.tp);
    if (x < 0 || y < 0 || x >= YJEngine.W || y >= YJEngine.H) { UI.sel = null; $('#tileCard').hidden = true; return; }
    UI.selectTile(x, y);
  };
  UI.selectTile = function (x, y) {
    UI.sel = { x, y };
    UI.cam.zoom = Math.max(UI.cam.zoom, 1);
    UI.updateTileCard();
  };

  /* ================= 타일 카드 ================= */
  UI.updateTileCard = function () {
    if (!UI.sel) { $('#tileCard').hidden = true; return; }
    const g = UI.game, { x, y } = UI.sel;
    const sum = g.tileSummary(x, y);
    if (!sum) return;
    const ev = g.eventAt(x, y);
    const E = ev ? (YD.EVENTS.find(e => e.id === ev.type) || {}) : null;
    const card = $('#tileCard'); card.hidden = false;
    $('#tileIcon').textContent = E ? (E.icon || sum.type.icon) : sum.type.icon;
    $('#tileName').textContent = E ? E.name : (sum.title + (sum.tile.t === 'ruin' ? ` · Lv.${sum.tile.rl}` : ''));
    $('#tileOwner').textContent = E ? '돌발 이벤트' : sum.ownerName;
    $('#tileOwner').style.color = E ? (E.color || '#ffd166') : (g.ownerColor(sum.owner) || '#7f8ba3');
    const evEl = $('#tileEvent');
    if (evEl) {
      if (E) { evEl.hidden = false; evEl.innerHTML = `<b>${esc(E.icon + ' ' + E.name)}</b> · ${esc(E.hint || '')} · ${esc(E.desc || '')}`; }
      else evEl.hidden = true;
    }

    const tt = sum.type;
    let yieldTxt = '생산 없음';
    if (tt.resource) {
      const n = (tt.yield * (1 + 0.35 * (sum.tile.lv - 1))).toFixed(2);
      const R = { food: '🌾', wood: '🪵', iron: '⛏', scroll: '📜' }[tt.resource];
      yieldTxt = `${R} +${n}/s`;
    }
    $('#tileYield').textContent = yieldTxt;
    $('#tileDef').textContent = `수비 ${sum.def.count} · ${sum.def.unitName}${sum.station ? ' · 주둔' : ''}`;

    const sq = g.activeSquad();
    const can = sq ? g.canAttack(sq, x, y) : { ok: false, why: '부대 없음' };
    const isMine = sum.owner === 'p';
    // 전투력 비교
    const pw = $('#tilePower');
    if (pw) {
      if (isMine) { pw.innerHTML = '<span class="good">내 영지</span>'; }
      else {
        const mine = g.squadPower(sq), theirs = g.tilePower(x, y);
        const ratio = theirs ? mine / theirs : 9;
        const cls = ratio >= 1.35 ? 'good' : ratio >= 0.85 ? 'even' : 'bad';
        const word = ratio >= 1.35 ? '우세' : ratio >= 0.85 ? '박빙' : '열세';
        pw.innerHTML = `전투력 <b>${num(mine)}</b> : <b>${num(theirs)}</b> <span class="${cls}">${word}</span>`;
      }
    }
    const btn = $('#btnSend');

    btn.hidden = isMine;
    btn.disabled = !can.ok;
    btn.textContent = sq ? (can.ok ? `⚔ 출진 (${YD.UNITS[sq.unit].name})` : '⚔ 출진 불가') : '⚔ 부대 없음';
    btn.title = can.why || '';
    $('#btnFort').hidden = !(isMine && sum.tile.t !== 'base' && sum.tile.t !== 'ruin');
    $('#btnFort').disabled = g.s.forts.length >= 3;
    const db = $('#btnDefend');
    if (db) {
      const df = sq ? g.canDefend(sq, x, y) : { ok: false, why: '부대 없음' };
      db.hidden = !isMine;
      db.disabled = !df.ok;
      db.title = df.why || '이 타일로 부대를 옮겨 주둔시킵니다';
      db.textContent = sum.station ? '🛡 주둔 중' : '🛡 주둔';
    }
    $('#btnRuinUp').hidden = !(sum.tile.t === 'ruin');
    if (sum.tile.t === 'ruin') {
      const c = g.canUpgradeRuin(x, y);
      $('#btnRuinUp').disabled = !c.ok;
      $('#btnRuinUp').title = c.why || '';
      $('#btnRuinUp').textContent = sum.tile.ruinUp ? '🏛 증축 중…' : `🏛 유적 증축 Lv.${sum.tile.rl + 1}`;
    }
  };

  /* ================= HUD ================= */
  UI.refreshHUD = function (force) {
    const g = UI.game; if (!g || !g.s) return;
    const s = g.s, now = performance.now();
    if (!force && now - UI.lastHud < 120) return;
    UI.lastHud = now;
    const season = g.season();
    $('#seasonIcon').textContent = season.icon;
    $('#seasonName').textContent = season.name;
    $('#seasonName').style.color = season.color;
    $('#seasonLeft').textContent = '남은 ' + g.fmtTime(g.seasonLeft());
    $('#hudClock').textContent = g.fmtTime(s.clock);
    $('#seasonFill').style.width = Math.min(100, (s.clock % YD.SEASON_SEC) / YD.SEASON_SEC * 100) + '%';
    $('#resFood').textContent = num(s.res.food);
    $('#resWood').textContent = num(s.res.wood);
    $('#resIron').textContent = num(s.res.iron);
    $('#resScroll').textContent = num(s.res.scroll);
    $('#hudPoints').textContent = num(g.points('p')) + '점';
    $('#hudFaction').textContent = g.factionName('p');
    $$('.spd').forEach(b => b.classList.toggle('on', +b.dataset.speed === s.speed));
    $('#btnPause').classList.toggle('on', !!s.paused);
    $('#btnPause').textContent = s.paused ? '▶' : '⏸';
    $('#btnPause').title = s.paused ? '재개' : '일시정지';
    const pt = $('#pauseTag');
    if (pt) pt.hidden = !s.paused;
    if (UI.sel) UI.updateTileCard();
    UI.updateBattleCard();
    UI.updateAlarm();
    if (!UI._fbAt || now - UI._fbAt > 600) { UI._fbAt = now; UI.renderFactions(); }
  };

  UI.renderFactions = function () {
    const g = UI.game, el = $('#factionBoard');
    if (!el) return;
    const rows = g.ranking();
    el.innerHTML = rows.map(r => `<div class="fb-row ${r.me ? 'me' : ''}">
        <span class="fb-dot" style="background:${r.color}"></span>
        <span class="fb-nm">${esc((r.name || '').replace('군', ''))}</span>
        <span class="fb-pt">${num(r.pts)}</span></div>`).join('');
    el.classList.toggle('hide', UI.cam.zoom > 1.05);
  };

  /* ================= 로그 ================= */
  UI.onLog = function (entry) {
    if (!entry) return;
    const box = $('#logBox');
    const d = document.createElement('div');
    d.className = entry.cls || 'sys';
    d.textContent = `[${UI.game.fmtTime(entry.t)}] ${entry.text}`;
    box.appendChild(d);
    while (box.children.length > 50) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;

    const mini = $('#miniLog');
    const m = document.createElement('div');
    m.className = 'ml ' + (entry.cls || '');
    m.textContent = entry.text;
    mini.appendChild(m);
    while (mini.children.length > 2) mini.removeChild(mini.firstChild);
    setTimeout(() => { if (m.parentNode) m.remove(); }, 5200);
  };

  UI.toast = function (text, bad) {
    const t = $('#toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(UI._toastTimer);
    UI._toastTimer = setTimeout(() => { t.hidden = true; }, 1700);
  };

  /* ================= v2 · 효과음 토글 ================= */
  UI.syncSound = function () {
    const b = $('#btnSound');
    if (!b) return;
    const m = YJSfx.isMuted();
    b.textContent = m ? '🔇' : '🔊';
    b.classList.toggle('off', m);
    b.title = m ? '효과음 꺼짐 — 눌러서 켜기' : '효과음 켜짐 — 눌러서 끄기';
  };
  UI.bindSound = function () {
    const b = $('#btnSound');
    if (b) b.onclick = () => { YJSfx.toggle(); UI.syncSound(); };
    UI.syncSound();
    const unlock = () => YJSfx.unlock();
    global.addEventListener('pointerdown', unlock, { once: true });
    global.addEventListener('keydown', unlock, { once: true });
  };

  /* ================= v2 · 적 행군 경보 ================= */
  UI.onAlarm = function (a) {
    UI.alarm = { x: a.x, y: a.y, aiId: a.aiId };
    YJSfx.play('alarm');
    UI.updateAlarm();
  };
  UI.updateAlarm = function () {
    const g = UI.game, el = $('#alarmBanner');
    if (!el || !g || !g.s) return;
    const wrap = $('#mapWrap');
    const marches = g.s.aiMarches || [];
    let best = null;
    marches.forEach(m => {
      const t = g.tile(m.to.x, m.to.y);
      if (!t || (t.owner !== 'p' && t.t !== 'ruin')) return;
      const left = Math.max(0, m.dur - m.t);
      if (!best || left < best.left) best = { m, left };
    });
    if (!best) {
      el.hidden = true;
      if (wrap) wrap.classList.remove('alarm-on');
      UI.alarm = null;
      return;
    }
    const ai = g.s.ai.find(a => a.id === best.m.ai) || {};
    const tn = g.tileName(best.m.to.x, best.m.to.y);
    $('#alarmText').textContent = `${ai.name || '적군'} 군세 → (${best.m.to.x},${best.m.to.y}) ${tn}`;
    $('#alarmTime').textContent = best.left.toFixed(1) + '초';
    el.hidden = false;
    if (wrap) wrap.classList.add('alarm-on');
  };

  /* ================= v2 · 돌발 이벤트 보상 ================= */
  UI.onEventDone = function (r) {
    const gains = r.gained || [];
    const txt = gains.map(x => x.text).join(' · ') || '보상 없음';
    YJSfx.play('event');
    UI.toast(`🎲 ${r.name || '돌발 이벤트'} 완료 — ${txt}`, false);
    if (gains.some(x => x.kind === 'treasure' || x.kind === 'hero')) UI.showRewardModal(r);
  };
  UI.showRewardModal = function (r) {
    const gains = r.gained || [];
    UI.modal(`<h2>🎲 ${esc(r.name || '돌발 이벤트')} 완료!</h2>
      <p>(${r.x},${r.y})의 이벤트를 해결했습니다.</p>
      <ul>${gains.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">확인</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  /* ================= 패널 ================= */
  UI.renderPanel = function () {
    const g = UI.game; if (!g || !g.s) return;
    const body = $('#tabBody');
    if (!body) return;
    const scroll = body.scrollTop;
    let html = '';
    if (UI.tab === 'domestic') html = UI.tplDomestic();
    else if (UI.tab === 'army') html = UI.tplArmy();
    else if (UI.tab === 'hero') html = UI.tplHero();
    else if (UI.tab === 'treasure') html = UI.tplTreasure();
    else if (UI.tab === 'smithy') html = UI.tplSmithy();
    body.innerHTML = html;
    body.scrollTop = scroll;
    UI.wirePanel();
  };

  UI.buildingRow = function (key) {
    const g = UI.game, b = g.s.buildings[key], def = YD.BUILDINGS[key];
    const can = g.canUpgrade(key);
    const nextLv = b.lv + 1;
    const cost = def.cost(nextLv);
    const max = key === 'capital' ? def.max : Math.min(def.max, g.s.buildings.capital.lv + (key === 'smithy' ? 1 : 0));
    const costHtml = Object.keys(cost).filter(k => cost[k] > 0).map(k => {
      const short = (g.s.res[k] || 0) < cost[k];
      return `<span class="${short ? 'lack' : ''}">${g.label(k)} ${cost[k]}</span>`;
    }).join('');
    return `<div class="card">
      <div class="card-head">${def.icon} <b>${def.name}</b><span class="lv">Lv.${b.lv}${b.lv >= max ? ' · MAX' : ''}</span></div>
      <div class="card-desc">${def.desc}</div>
      ${b.up ? `<div class="hint">증축 중… Lv.${b.up.to} (${Math.max(0, b.up.dur - b.up.t).toFixed(1)}초)</div>
        <div class="bar"><i style="width:${Math.min(100, b.up.t / b.up.dur * 100)}%"></i></div>`
        : `<div class="cost">${b.lv >= max ? '<span>최대 레벨</span>' : costHtml}</div>
           <button class="btn btn-primary btn-sm btn-block" id="btnUp-${key}" ${can.ok ? '' : 'disabled'}>${b.lv >= max ? '완성' : `⬆ Lv.${nextLv} 증축`}</button>`}
    </div>`;
  };

  UI.tplDomestic = function () {
    const g = UI.game;
    const forts = g.s.forts.length;
    const myTiles = g.countTiles('p'), ruins = g.s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin');
    const prod = g.production();
    return `
    ${UI.buildingRow('capital')}
    ${UI.buildingRow('barracks')}
    ${UI.buildingRow('smithy')}
    <div class="card">
      <div class="card-head">🚩 <b>요새</b><span class="lv">${forts} / 3</span></div>
      <div class="card-desc">맵당 최대 3개. 원거리 출진 거점 (행군 -50%).</div>
      <div class="cost"><span>목재 90</span><span>철 55</span></div>
      <div class="hint">점령한 땅을 탭하고 [요새] 버튼을 누르세요.</div>
    </div>
    <div class="card">
      <div class="card-head">📊 <b>세력 현황</b></div>
      <div class="cost"><span>영지 ${myTiles}칸</span><span>유적 ${ruins.length}개</span><span>${g.season().name}</span></div>
      <div class="hint">생산 🌾${prod.food.toFixed(1)} / 🪵${prod.wood.toFixed(1)} / ⛏${prod.iron.toFixed(1)} / 📜${prod.scroll.toFixed(2)} (초당)</div>
      <div class="hint">승리: 유적 Lv.10 · 유적 3개 · 적 본진 전멸 · 겨울 결산 1위</div>
    </div>`;
  };

  UI.tplArmy = function () {
    const g = UI.game, s = g.s;
    const max = g.squadMax();
    const slots = g.squadSlots();
    let html = `<div class="hint">부대 ${s.squads.length}/${slots} · 병사 상한 ${max}명 · 병영 Lv.${s.buildings.barracks.lv}</div>`;
    s.squads.forEach((sq, i) => {
      const U = YD.UNITS[sq.unit], H = sq.hero ? YD.HEROES.find(h => h.id === sq.hero) : null;
      const marchLeft = sq.march ? Math.max(0, sq.march.dur - sq.march.t) : 0;
      const img = H ? `<img src="${H.portrait}" alt="${esc(H.name)}">` : `<div class="ph">${U.icon}</div>`;
      const gears = Object.values(sq.gear || {}).map(gr => `<span class="gear-chip">${esc(g.equipText(gr))}</span>`).join('') || '<span class="gear-chip">장비 없음</span>';
      html += `<div class="sq-card ${UI.game.activeSquad() === sq ? 'sel' : ''}" id="sqcard-${i}">
        <div class="sq-top">
          <div class="sq-ava" id="sqsel-${i}" title="이 부대 선택">${img}</div>
          <div class="sq-info">
            <b>${U.icon} ${U.name} 부대 ${sq.count}명</b>
            <span>Lv.${sq.level} · ${H ? H.name : '영웅 없음'} · ${sq.march ? `행군 ${marchLeft.toFixed(1)}초` : (g.squadAt(sq.x, sq.y) === sq ? `주둔 (${sq.x},${sq.y})` : '대기')}</span>
          </div>
          <button class="btn btn-mini" data-act="selsq" data-i="${i}">${UI.game.activeSquad() === sq ? '선택됨' : '선택'}</button>
        </div>
        <div class="bar"><i style="width:${Math.min(100, (sq.hp != null ? sq.hp / (sq.count * g.hpPer(sq)) : 1) * 100)}%"></i></div>
        <div class="gear-line">${gears}</div>
        <div class="sq-btns">
          <button class="btn btn-mini" data-act="addsq" data-i="${i}">+5명 모집</button>
          <button class="btn btn-mini" data-act="upsq" data-i="${i}">병사 Lv.${sq.level + 1}</button>
          <button class="btn btn-mini" data-act="gearsq" data-i="${i}">🔨 대장간</button>
        </div>
      </div>`;
    });

    html += `<div class="hint" style="margin-top:7px">새 부대 모집 (병영 Lv.3/5/7에서 부대 수 +1)</div>`;
    g.unlockedUnits().forEach((U, i) => {
      const cost = Object.keys(U.cost).map(k => `${g.label(k)} ${Math.round(U.cost[k] * 10 * (g.season().recruitMult || 1))}`).join(' · ');
      html += `<div class="card">
        <div class="card-head">${U.icon} <b>${U.name}</b><span class="lv">${U.role}</span></div>
        <div class="card-desc">${U.desc}</div>
        <div class="cost"><span>10명</span><span>${cost}</span></div>
        <button class="btn btn-ghost btn-sm btn-block" data-act="recruit" data-unit="${U.id}" id="btnRecruit-${U.id}">⚔ ${U.name} 부대 모집</button>
      </div>`;
    });
    const locked = YD.unitList().filter(u => !YD.unitUnlocked(u, s.buildings.barracks.lv));
    locked.forEach(U => {
      html += `<div class="card" style="opacity:.55"><div class="card-head">${U.icon} <b>${U.name}</b><span class="lv">병영 Lv.${U.unlock.barracks}</span></div><div class="card-desc">${U.desc}</div></div>`;
    });
    return html;
  };

  UI.tplHero = function () {
    const g = UI.game, s = g.s;
    const cost = g.heroRecruitCost();
    let html = `<div class="card">
      <div class="card-head">🎖 <b>영웅 영입</b><span class="lv">보유 ${s.heroesOwned.length} / ${YD.HEROES.length}</span></div>
      <div class="card-desc">태그를 누르면 패시브·액티브 스킬을 볼 수 있습니다. 영입하면 부대에 빙의시켜 분노 스킬을 쓸 수 있습니다.</div>
      <div class="cost"><span class="${s.res.scroll < cost.scroll ? 'lack' : ''}">📜 ${cost.scroll}</span><span class="${s.res.food < cost.food ? 'lack' : ''}">🌾 ${cost.food}</span></div>
      <button class="btn btn-primary btn-sm btn-block" id="btnRecruitHero" ${s.heroPool.length ? '' : 'disabled'}>${s.heroPool.length ? '🌟 영웅 영입 (무작위)' : '모든 영웅 영입 완료'}</button>
    </div>`;

    if (UI.heroSel) {
      const h = YD.HEROES.find(x => x.id === UI.heroSel);
      if (h) {
        const U = YD.UNITS[h.unit];
        html += `<div class="hero-detail">
          <div class="hd-top">
            <img src="${h.portrait}" alt="${esc(h.name)}">
            <div class="hd-info">
              <b>${esc(h.name)}</b> <span class="tag rar-${h.rarity}">${h.rarity.toUpperCase()}</span>
              <p>${esc(h.title)} · 추천 ${U.icon} ${U.name}</p>
              <p>수동: ${esc(h.passive.desc)}</p>
              <p>분노: ${esc(h.active.name)} — ${esc(h.active.desc)}</p>
            </div>
          </div>
        </div>`;
      }
    }

    html += `<div class="hero-grid">`;
    YD.HEROES.forEach(h => {
      const owned = s.heroesOwned.includes(h.id);
      if (!owned) {
        html += `<div class="hero-tile empty" data-act="hero" data-id="${h.id}"><div><div style="font-size:15px">❔</div>${esc(h.name)}<br><span style="font-size:9px">미영입</span></div></div>`;
      } else {
        const U = YD.UNITS[h.unit];
        html += `<div class="hero-tile owned ${UI.heroSel === h.id ? 'sel' : ''}" data-act="hero" data-id="${h.id}">
          <span class="rar rar-${h.rarity}">${h.rarity[0].toUpperCase()}</span>
          <img src="${h.portrait}" alt="${esc(h.name)}">
          <div class="hn">${U.icon} ${esc(h.name)}</div>
        </div>`;
      }
    });
    html += `</div>`;

    if (UI.heroSel && s.heroesOwned.includes(UI.heroSel)) {
      const sqs = s.squads.map((sq, i) => `<option value="${i}">${YD.UNITS[sq.unit].name} 부대 ${i + 1}</option>`).join('');
      html += `<div class="card" style="margin-top:6px">
        <div class="card-head">빙의 대상</div>
        <div class="row"><select id="heroAssign" class="grow" style="background:#141b28;color:#f2e9d8;border:1px solid #465780;border-radius:4px;padding:4px">${sqs}</select>
        <button class="btn btn-primary btn-sm" id="btnAssignHero">빙의</button></div>
      </div>`;
    }
    return html;
  };

  UI.tplTreasure = function () {
    const g = UI.game, s = g.s;
    let html = `<div class="card">
      <div class="card-head">🏺 <b>세력 보물함</b><span class="lv">${s.treasuresActive.length} / ${YD.TREASURE_SLOTS}</span></div>
      <div class="card-desc">보물을 장착하면 세력 전체에 효과가 적용됩니다. (칸 ${YD.TREASURE_SLOTS}개)</div>
      <button class="btn btn-ghost btn-sm btn-block" id="btnExplore">🔍 유적 탐색 (📜 ${g.exploreCost().scroll})</button>
    </div>`;
    html += `<div class="tre-grid">`;
    YD.TREASURES.forEach(t => {
      const owned = s.treasuresOwned.includes(t.id);
      const on = s.treasuresActive.includes(t.id);
      html += `<div class="tre ${on ? 'on' : ''}" data-act="tre" data-id="${t.id}" title="${esc(t.desc)}">
        <span class="ti">${t.icon}</span>
        <div style="min-width:0"><div class="tn">${esc(t.name)}</div><div class="td">${owned ? esc(t.desc) : '미보유 · ' + (t.source === 'ruin' ? '유적 점령' : t.source === 'explore' ? '탐색' : '업적')}</div></div>
      </div>`;
    });
    html += `</div>`;
    return html;
  };

  UI.tplSmithy = function () {
    const g = UI.game, s = g.s;
    const sq = g.activeSquad();
    if (!sq) return '<div class="hint">부대가 없습니다. 병영에서 부대를 모집하세요.</div>';
    const idx = s.squads.indexOf(sq);
    const cost = g.craftCost(), rcost = g.rerollCost();
    let html = `<div class="card">
      <div class="card-head">🔨 <b>대장간</b><span class="lv">Lv.${s.buildings.smithy.lv}</span></div>
      <div class="card-desc">${YD.UNITS[sq.unit].name} 부대의 전용장비를 제련·리롤합니다. 대장간 Lv.4/7에서 칸이 늘어납니다.</div>
      <div class="cost"><span>제련 ⛏ ${cost.iron}</span><span>리롤 ⛏ ${rcost.iron}</span></div>
    </div>`;

    const slots = g.gearSlots();
    YD.EQUIP_SLOTS.forEach((slot, si) => {
      const unlocked = slots.some(x => x.id === slot.id);
      const gear = (sq.gear || {})[slot.id];
      if (!unlocked) {
        html += `<div class="card" style="opacity:.5"><div class="card-head">🔒 <b>${slot.name}</b><span class="lv">대장간 Lv.${si * 3 + 1}</span></div></div>`;
        return;
      }
      html += `<div class="card">
        <div class="card-head">${slot.name}<span class="lv">${gear ? '제련됨' : '비어 있음'}</span></div>
        <div class="card-desc">${gear ? esc(g.equipText(gear)) : '옵션을 뽑아 장비를 만드세요.'}</div>
        <div class="sq-btns">
          <button class="btn ${gear ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="craft" data-slot="${slot.id}" id="btnCraft-${slot.id}">${gear ? '다시 제련' : '제련'} (⛏${cost.iron})</button>
          ${gear ? `<button class="btn btn-ghost btn-sm" data-act="reroll" data-slot="${slot.id}" id="btnReroll-${slot.id}">리롤 (⛏${rcost.iron})</button>` : ''}
        </div>
      </div>`;
    });
    return html;
  };

  /* 패널 버튼 위임 */
  UI.wirePanel = function () {
    const body = $('#tabBody');
    body.querySelectorAll('[data-act]').forEach(el => {
      el.onclick = (e) => {
        const act = el.dataset.act;
        if (act === 'recruit') { UI.game.recruitSquad(el.dataset.unit); UI.dirty = true; }
        else if (act === 'selsq') { UI.game.selectedSquad = +el.dataset.i; UI.renderPanel(); UI.updateTileCard(); }
        else if (act === 'addsq') { UI.game.addSoldiers(+el.dataset.i); }
        else if (act === 'upsq') { UI.game.levelUpSquad(+el.dataset.i); }
        else if (act === 'gearsq') { UI.game.selectedSquad = +el.dataset.i; UI.tab = 'smithy'; $$('#tabs .tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'smithy')); UI.renderPanel(); }
        else if (act === 'hero') { UI.heroSel = el.dataset.id; UI.renderPanel(); }
        else if (act === 'tre') { UI.game.toggleTreasure(el.dataset.id); }
        else if (act === 'craft') { UI.game.craftGear(UI.game.s.squads.indexOf(UI.game.activeSquad()), el.dataset.slot); }
        else if (act === 'reroll') { UI.game.rerollGear(UI.game.s.squads.indexOf(UI.game.activeSquad()), el.dataset.slot); }
      };
    });
    const up = body.querySelector('#btnRecruitHero');
    if (up) up.onclick = () => {
      const h = UI.game.recruitHero();
      if (h) { UI.heroSel = h.id; UI.showHeroModal(h); }
    };
    const ex = body.querySelector('#btnExplore');
    if (ex) ex.onclick = () => { const r = UI.game.explore(); if (r && r.name) UI.toast(`${r.icon} ${r.name} 발견!`); };
    const as = body.querySelector('#btnAssignHero');
    if (as) as.onclick = () => {
      const i = +($('#heroAssign') || {}).value;
      if (UI.heroSel) { UI.game.assignHero(i, UI.heroSel); UI.toast('영웅을 부대에 빙의시켰습니다'); }
    };
    ['capital', 'barracks', 'smithy'].forEach(k => {
      const b = body.querySelector('#btnUp-' + k);
      if (b) b.onclick = () => { UI.game.upgradeBuilding(k); UI.renderPanel(); };
    });
  };

  /* ================= 모달 ================= */
  UI.modal = function (html) {
    $('#modal').innerHTML = html;
    $('#modalWrap').hidden = false;
    $('#modalWrap').onclick = (e) => { if (e.target.id === 'modalWrap') UI.closeModal(); };
  };
  UI.closeModal = function () { $('#modalWrap').hidden = true; };

  UI.showHeroModal = function (h) {
    const U = YD.UNITS[h.unit];
    UI.modal(`
      <h2>${esc(h.name)} <span class="tag rar-${h.rarity}">${h.rarity.toUpperCase()}</span></h2>
      <p>${esc(h.title)} · ${U.icon} ${U.name} 추천</p>
      <div class="modal-hero">
        <img src="${h.portrait}" alt="${esc(h.name)}">
        <div class="mi">
          <b>${esc(h.name)}</b>
          <p>패시브 — ${esc(h.passive.desc)}</p>
          <p>분노 스킬 — ${esc(h.active.name)}: ${esc(h.active.desc)}</p>
          <p style="color:#7f8ba3">${esc(h.lore || '')}</p>
        </div>
      </div>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">확인</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  UI.showHelp = function () {
    UI.modal(`
      <h2>삼국지 꼬마 영지전</h2>
      <p>한 판 60분 — 봄·여름·가을·겨울 각 15분. 신야에서 시작해 낙양을 차지하세요.</p>
      <h3>기본 조작</h3>
      <ul>
        <li>지도에서 <b>내 영지와 인접한 땅</b>을 탭한 뒤 [출진]을 누르면 행군 후 교전합니다.</li>
        <li>상단 ×1/×2/×3 배속과 ⏸ 일시정지. 진행 상황은 자동 저장됩니다.</li>
        <li>[＋]·[－]·두 손가락으로 지도를 확대·축소할 수 있습니다.</li>
      </ul>
      <h3>성장</h3>
      <ul>
        <li><b>병영</b>에서 병종·부대 수·병사 상한이 열립니다. (창병 Lv1 · 궁병 Lv2 · 기병 Lv3)</li>
        <li><b>대장간</b>에서 전용장비를 제련·리롤해 고정피해·피해감소·흡혈·분노가속 등을 뽑습니다.</li>
        <li><b>영웅</b>을 영입해 부대에 빙의시키면 분노 100에서 액티브 스킬이 터집니다.</li>
        <li><b>보물함</b>에 적토마·손자병법·전국옥새 등을 장착하면 세력 전체가 강해집니다.</li>
      </ul>
      <h3>승리 조건</h3>
      <ul>
        <li>유적 1개를 Lv.10까지 증축 · 유적 3개 동시 점령 · 적 본진 전멸 · 겨울 종료 시 포인트 1위</li>
        <li>가을이 되어야 유적을 공격할 수 있습니다. 겨울에는 식량 생산이 30% 줄어듭니다.</li>
      </ul>
      <h3>살아있는 전장</h3>
      <ul>
        <li>교전하면 왼쪽 위 <b>미니 전장</b>에서 도트 병사·영웅이 실제로 맞붙습니다. 분노 100에서 스킬 컷인이 터집니다.</li>
        <li>적 세력도 <b>행군 화살표</b>를 띄우고 4~8초 뒤에 칩니다. 경보가 울리면 내 영지를 탭해 [🛡 주둔]으로 부대를 옮겨 막으세요.</li>
        <li>맵에 뜨는 <b>돌발 이벤트</b>(황건적·상인·유적·보급 마차)를 공략하면 보물·영웅·자원을 얻습니다.</li>
        <li>한 판이 끝나면 <b>공적</b>이 쌓입니다. 타이틀의 [🏆 공적 상점]에서 영구 특전을, [📖 도감]에서 수집품을 확인하세요.</li>
      </ul>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">알겠습니다</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  UI.showMenu = function () {
    const g = UI.game;
    UI.modal(`
      <h2>메뉴</h2>
      <p>${g.factionName('p')} · ${g.season().name} · ${g.fmtTime(g.s.clock)} / 60:00</p>
      <div class="modal-btns" style="justify-content:flex-start">
        <button class="btn" id="mxHelp">❓ 게임 안내</button>
        <button class="btn" id="mxShop">🏆 공적 상점</button>
        <button class="btn" id="mxCodex">📖 도감</button>
        <button class="btn" id="mxSave">💾 저장하기</button>
        <button class="btn" id="mxNew">🔄 새 게임</button>
        <button class="btn" id="mxClose">닫기</button>
      </div>`);
    $('#mxClose').onclick = UI.closeModal;
    $('#mxHelp').onclick = () => { UI.closeModal(); UI.showHelp(); };
    $('#mxShop').onclick = () => UI.showShop();
    $('#mxCodex').onclick = () => UI.showCodex();
    $('#mxSave').onclick = () => { g.save(); UI.toast('저장했습니다'); UI.closeModal(); };
    $('#mxNew').onclick = () => {
      UI.confirm('새 게임을 시작할까요?', '현재 영지 저장이 지워집니다.', () => { g.wipeSave(); g.newGame(); UI.startGame(); });
    };
  };

  UI.confirm = function (title, msg, yes) {
    UI.modal(`<h2>${esc(title)}</h2><p>${esc(msg)}</p>
      <div class="modal-btns"><button class="btn btn-ghost" id="mxNo">취소</button><button class="btn btn-primary" id="mxYes">확인</button></div>`);
    $('#mxNo').onclick = UI.closeModal;
    $('#mxYes').onclick = () => { UI.closeModal(); yes(); };
  };

  UI.showResult = function (r) {
    const rank = r.rank || UI.game.ranking();
    const rows = rank.map((x, i) => `<div class="result-line ${x.me ? 'me' : ''}">
        <span class="rk">${i + 1}</span>
        <span class="nm" style="color:${x.color}">${esc(x.name)}${x.me ? ' (나)' : ''}</span>
        <span class="pt">${num(x.pts)}점</span></div>`).join('');
    const m = (UI.game.s.over || {}).merit;
    const merit = m ? `<h3>🏆 공적 정산</h3>
      <p style="font-size:11px">점수 ${num(m.breakdown.points)} · 승리 ${num(m.breakdown.win)} · 영지 ${num(m.breakdown.tiles)} · 유적 ${num(m.breakdown.ruins)}<br>
      보물 ${num(m.breakdown.treasures)} · 영웅 ${num(m.breakdown.heroes)} · 교전 ${num(m.breakdown.battles)} · 이벤트 ${num(m.breakdown.events)}</p>
      <p>획득 <b style="color:var(--gold);font-size:14px">+${num(m.total)}</b> 공적 · 누적 <b>${num(m.merits)}</b></p>` : '';
    UI.modal(`
      <h2>${r.win ? '🏆 천하 통일!' : '💀 패배'}</h2>
      <p>${esc(r.why || '')} · ${UI.game.fmtTime(UI.game.s.clock)} 진행</p>
      <h3>세력 순위</h3>${rows}
      ${merit}
      <div class="modal-btns">
        <button class="btn btn-ghost" id="mxShop">🏆 공적 상점</button>
        <button class="btn btn-ghost" id="mxCodex">📖 도감</button>
        <button class="btn btn-ghost" id="mxStay">기록 보기</button>
        <button class="btn btn-primary" id="mxRestart">새 게임</button>
      </div>`);
    $('#mxStay').onclick = UI.closeModal;
    $('#mxShop').onclick = () => UI.showShop();
    $('#mxCodex').onclick = () => UI.showCodex();
    $('#mxRestart').onclick = () => { UI.closeModal(); UI.game.wipeSave(); UI.game.newGame(); UI.startGame(); };
  };

  /* ================= 전투 카드 ================= */
  UI.onBattle = function (b) {
    $('#battleCard').hidden = false;
    UI.battleHideAt = 0;
    UI.battleDismissId = null;
    b._sfx = 0;
    if (b.kind !== 'ai') YJSfx.play('march');
  };
  UI.updateBattleCard = function () {
    const g = UI.game, b = g.s.activeBattle;
    const card = $('#battleCard');
    if (!b) {
      if (!card.hidden && UI.battleHideAt && performance.now() > UI.battleHideAt) card.hidden = true;
      return;
    }
    if (UI.battleDismissId === b.id) { card.hidden = true; return; }
    if (b.done) {
      if (!UI.battleHideAt) UI.battleHideAt = performance.now() + 1800;
      else if (performance.now() > UI.battleHideAt) { card.hidden = true; return; }
    }
    card.hidden = false;
    const tl = b.tl, t = Math.min(b.t || 0, tl.dur);
    const fr = tl.frames[Math.min(tl.frames.length - 1, Math.floor(t / 0.1))] || tl.frames[tl.frames.length - 1];
    const pSide = b.pSide || 'a';
    const mine = pSide === 'a'
      ? { name: tl.a.name, icon: tl.a.icon, hp: fr.ah, rage: fr.ar, max: tl.a.maxHp, hero: b.heroA }
      : { name: tl.b.name, icon: tl.b.icon, hp: fr.bh, rage: fr.br, max: tl.b.maxHp, hero: b.heroB };
    const foe = pSide === 'a'
      ? { name: tl.b.name, icon: tl.b.icon, hp: fr.bh, rage: fr.br, max: tl.b.maxHp }
      : { name: tl.a.name, icon: tl.a.icon, hp: fr.ah, rage: fr.ar, max: tl.a.maxHp };
    const ar = mine.hp / Math.max(1, mine.max), br = foe.hp / Math.max(1, foe.max);
    $('#bcAName').textContent = (mine.icon || '') + ' ' + mine.name;
    const hEl = $('#bcHero');
    if (hEl) {
      const h = mine.hero ? YD.HEROES.find(x => x.id === mine.hero) : null;
      if (h) { hEl.src = h.sprite || h.portrait; hEl.hidden = false; } else hEl.hidden = true;
    }
    $('#bcBName').textContent = (foe.icon || '') + ' ' + foe.name;
    $('#bcABar').style.width = Math.max(0, ar * 100).toFixed(1) + '%';
    $('#bcBBar').style.width = Math.max(0, br * 100).toFixed(1) + '%';
    $('#bcARage').style.width = Math.min(100, mine.rage) + '%';
    $('#bcBRage').style.width = Math.min(100, foe.rage) + '%';
    $('#bcAHp').textContent = Math.max(0, Math.round(mine.hp));
    $('#bcBHp').textContent = Math.max(0, Math.round(foe.hp));
    const winForMe = tl.winner === pSide;
    const kindWord = b.kind === 'ai' ? '방어전' : (b.kind === 'event' ? '토벌전' : '교전 중');
    $('#bcTitle').textContent = b.done ? (winForMe ? '승리!' : '패배…') : kindWord;
    $('#bcSub').textContent = b.kind === 'event' && b.event
      ? `${(YD.EVENTS.find(e => e.id === b.event.type) || {}).name || '이벤트'} (${b.x},${b.y})`
      : `(${b.x},${b.y})`;
    const lines = tl.log.filter(l => l.t <= t);
    const last = lines[lines.length - 1];
    $('#bcSkill').textContent = last ? last.text : '';
    // 분노 스킬 이펙트 (맵 위)
    const evs = tl.events.filter(e => e.type === 'skill' && e.t <= t);
    if (!b._fxN) b._fxN = 0;
    while (b._fxN < evs.length) {
      const e = evs[b._fxN++];
      if (e.side === pSide) {
        UI.fx.push({ k: 'text', x: b.x, y: b.y, t: 0, life: 1.5, text: '분노!', color: '#ffd166' });
        YJSfx.play('skill');
      }
    }
    if (b.done && !b._flashed) {
      b._flashed = true;
      UI.flashTile(b.x, b.y, winForMe);
    }
    if (b.done && !b._sfx) {
      b._sfx = 1;
      YJSfx.play(winForMe ? 'victory' : 'defeat');
    }
  };

  /* ================= 캔버스 렌더 ================= */
  UI.flashTile = function (x, y, good) {
    UI.fx.push({ k: 'ring', x, y, t: 0, life: 0.7, good });
    for (let i = 0; i < 6; i++) {
      UI.fx.push({ k: 'spark', x: x + 0.5, y: y + 0.5, t: 0, life: 0.5 + Math.random() * 0.3, vx: (Math.random() - 0.5) * 1.4, vy: -0.8 - Math.random(), good });
    }
  };

  function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  UI.draw = function () {
    const g = UI.game, ctx = UI.ctx;
    if (!g || !g.s) return;
    const dpr = UI.dpr;
    ctx.setTransform(UIImageSmoothing(), 0, 0, UIImageSmoothing(), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, UI.w, UI.h);

    const o = UI.origin(), tp = o.tp;
    const W = YJEngine.W, H = YJEngine.H;

    // 지도 프레임 + 바깥 배경
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fillRect(o.x - tp * 0.5, o.y - tp * 0.5, W * tp + tp, H * tp + tp);
    ctx.strokeStyle = '#2b3b58'; ctx.lineWidth = Math.max(1, tp * 0.06);
    ctx.strokeRect(o.x - tp * 0.5, o.y - tp * 0.5, W * tp + tp, H * tp + tp);
    ctx.fillStyle = '#c9a544';
    const ck = Math.max(3, tp * 0.35);
    [[o.x - tp * 0.5, o.y - tp * 0.5, 1, 1], [o.x + W * tp + tp * 0.5, o.y - tp * 0.5, -1, 1],
     [o.x - tp * 0.5, o.y + H * tp + tp * 0.5, 1, -1], [o.x + W * tp + tp * 0.5, o.y + H * tp + tp * 0.5, -1, -1]]
      .forEach(([cx, cy, sx, sy]) => { ctx.fillRect(cx, cy, ck * sx, Math.max(1, tp * 0.09) * sy); ctx.fillRect(cx, cy, Math.max(1, tp * 0.09) * sx, ck * sy); });

    // 배경 격자
    ctx.fillStyle = '#0a0e15';
    ctx.fillRect(o.x, o.y, W * tp, H * tp);

    const now = performance.now() / 1000;
    const sq = g.activeSquad();
    const selInfo = UI.sel ? g.tileSummary(UI.sel.x, UI.sel.y) : null;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        const px = o.x + x * tp, py = o.y + y * tp;
        drawTileGround(ctx, t, px, py, tp, x, y, now);
      }
    }
    // 영토 테두리 + 점령 표시
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        if (!t.owner) continue;
        const c = g.ownerColor(t.owner);
        const px = o.x + x * tp, py = o.y + y * tp;
        ctx.fillStyle = hexA(c, 0.13);
        ctx.fillRect(px, py, tp, tp);
        ctx.fillStyle = hexA(c, 0.85);
        const th = Math.max(1, Math.round(tp * 0.09));
        const nb = (dx, dy) => {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) return true;
          return g.s.tiles[ny * W + nx].owner !== t.owner;
        };
        if (nb(0, -1)) ctx.fillRect(px, py, tp, th);
        if (nb(0, 1)) ctx.fillRect(px, py + tp - th, tp, th);
        if (nb(-1, 0)) ctx.fillRect(px, py, th, tp);
        if (nb(1, 0)) ctx.fillRect(px + tp - th, py, th, tp);
      }
    }
    // 선택/출진 가능 표시
    if (selInfo) {
      const px = o.x + selInfo.x * tp, py = o.y + selInfo.y * tp;
      ctx.strokeStyle = '#ffe6a2'; ctx.lineWidth = Math.max(2, tp * 0.12);
      ctx.setLineDash([tp * 0.3, tp * 0.22]);
      ctx.strokeRect(px + 1, py + 1, tp - 2, tp - 2);
      ctx.setLineDash([]);
    }
    if (sq && sq.state === 'idle') {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (g.s.tiles[y * W + x].owner === 'p') continue;
        if (!g.canAttack(sq, x, y).ok) continue;
        const px = o.x + x * tp, py = o.y + y * tp;
        ctx.strokeStyle = hexA('#ffb457', 0.55 + 0.25 * Math.sin(now * 4 + (x + y)));
        ctx.lineWidth = Math.max(1, tp * 0.06);
        ctx.strokeRect(px + tp * 0.22, py + tp * 0.22, tp * 0.56, tp * 0.56);
      }
    }

    // 유적/본진 라벨 + 타일 디테일
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = g.s.tiles[y * W + x];
      const px = o.x + x * tp, py = o.y + y * tp;
      if (t.t === 'base' || t.t === 'ruin') drawStructure(ctx, t, px, py, tp, x, y, g, now);
      drawLevelPips(ctx, t, px, py, tp);
      if ((t.t === 'ruin' || t.t === 'base') && tp >= 14) {
        const nm = t.t === 'ruin' ? g.ruinName(x, y) : (g.factionOf(t.owner) || {}).place || '';
        if (nm) {
          ctx.font = `${Math.max(7, Math.round(tp * 0.30))}px 'Gowun Dodum',sans-serif`;
          ctx.fillStyle = 'rgba(0,0,0,.6)';
          ctx.fillRect(px, py + tp - Math.max(8, tp * 0.34), tp, Math.max(8, tp * 0.34));
          ctx.fillStyle = t.t === 'ruin' ? '#ffe3a8' : '#dfe8ff';
          ctx.fillText(nm, px + tp / 2, py + tp - Math.max(4.5, tp * 0.17));
        }
      }
    }

    // 요새 깃발
    g.s.forts.forEach(f => {
      const px = o.x + f.x * tp, py = o.y + f.y * tp;
      const cx = px + tp * 0.5, cy = py + tp * 0.5;
      ctx.strokeStyle = '#e8dcb8'; ctx.lineWidth = Math.max(1, tp * 0.05);
      ctx.beginPath(); ctx.moveTo(cx, cy + tp * 0.28); ctx.lineTo(cx, cy - tp * 0.36); ctx.stroke();
      const wave = Math.sin(now * 4 + f.x) * tp * 0.03;
      ctx.fillStyle = '#ff7a4d';
      ctx.beginPath(); ctx.moveTo(cx, cy - tp * 0.36); ctx.lineTo(cx + tp * 0.3 + wave, cy - tp * 0.27); ctx.lineTo(cx, cy - tp * 0.18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(cx, cy + tp * 0.3, tp * 0.24, tp * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    });

    // AI 행군 화살표 (진행률 · 도착 카운트다운)
    (g.s.aiMarches || []).forEach(m => {
      const ax = o.x + (m.from.x + 0.5) * tp, ay = o.y + (m.from.y + 0.5) * tp;
      const bx = o.x + (m.to.x + 0.5) * tp, by = o.y + (m.to.y + 0.5) * tp;
      const p = Math.max(0, Math.min(1, m.t / m.dur));
      const color = m.color || '#e8524a';
      const tgt = g.tile(m.to.x, m.to.y);
      const hostile = tgt && tgt.owner === 'p';
      ctx.strokeStyle = hexA(color, hostile ? 0.95 : 0.6);
      ctx.lineWidth = Math.max(1.5, tp * (hostile ? 0.11 : 0.08));
      ctx.setLineDash([tp * 0.22, tp * 0.16]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = Math.max(1, tp * 0.04);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * p, ay + (by - ay) * p); ctx.stroke();
      const ang = Math.atan2(by - ay, bx - ax);
      const hx = bx - Math.cos(ang) * tp * 0.34, hy = by - Math.sin(ang) * tp * 0.34;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.lineTo(hx + Math.cos(ang + 2.5) * tp * 0.28, hy + Math.sin(ang + 2.5) * tp * 0.28);
      ctx.lineTo(hx + Math.cos(ang - 2.5) * tp * 0.28, hy + Math.sin(ang - 2.5) * tp * 0.28);
      ctx.closePath(); ctx.fill();
      const mx = ax + (bx - ax) * p, my = ay + (by - ay) * p;
      ctx.fillStyle = 'rgba(10,14,20,.9)';
      ctx.beginPath(); ctx.arc(mx, my, tp * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, tp * 0.08); ctx.stroke();
      ctx.font = `${Math.max(8, Math.round(tp * 0.4))}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText('⚔', mx, my + 0.5);
      if (tp >= 14) {
        const left = Math.max(0, m.dur - m.t).toFixed(1);
        ctx.font = `700 ${Math.max(7, Math.round(tp * 0.26))}px 'Gowun Dodum',sans-serif`;
        ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 2;
        ctx.strokeText(left + '초', bx, by - tp * 0.38);
        ctx.fillStyle = hostile ? '#ffd9c0' : 'rgba(255,255,255,.7)';
        ctx.fillText(left + '초', bx, by - tp * 0.38);
      }
    });

    // 돌발 이벤트 타일
    (g.s.events || []).forEach(ev => {
      const E = YD.EVENTS.find(e => e.id === ev.type) || {};
      const cx = o.x + (ev.x + 0.5) * tp, cy = o.y + (ev.y + 0.5) * tp;
      const pulse = 0.55 + 0.35 * Math.sin(now * 4 + ev.id);
      ctx.strokeStyle = hexA(E.color || '#ffd166', pulse);
      ctx.lineWidth = Math.max(1.5, tp * 0.09);
      ctx.beginPath(); ctx.arc(cx, cy, tp * 0.43, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([tp * 0.12, tp * 0.12]);
      ctx.beginPath(); ctx.arc(cx, cy, tp * 0.56, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,14,28,.75)';
      ctx.fillRect(cx - tp * 0.29, cy - tp * 0.29, tp * 0.58, tp * 0.58);
      ctx.font = `${Math.max(10, Math.round(tp * 0.55))}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(E.icon || '🎲', cx, cy + tp * 0.02);
      if (tp >= 16) {
        const label = E.name || '돌발';
        ctx.font = `700 ${Math.max(7, Math.round(tp * 0.26))}px 'Gowun Dodum',sans-serif`;
        const w = Math.min(tp * 1.6, ctx.measureText(label).width + 6);
        const lx = Math.min(Math.max(cx, w / 2 + 2), UI.w - w / 2 - 2);
        const ly = cy + tp * 0.52;
        ctx.fillStyle = 'rgba(10,8,16,.78)';
        ctx.fillRect(lx - w / 2, ly - tp * 0.17, w, tp * 0.34);
        ctx.fillStyle = E.color || '#ffd166';
        ctx.fillText(label, lx, ly);
      }
    });

    // 부대 / 행군
    g.s.squads.forEach(s => {
      if (s.march) {
        const f = s.march.from, to = s.march.to, p = Math.min(1, s.march.t / s.march.dur);
        const ax = o.x + (f.x + 0.5) * tp, ay = o.y + (f.y + 0.5) * tp;
        const bx = o.x + (to.x + 0.5) * tp, by = o.y + (to.y + 0.5) * tp;
        ctx.strokeStyle = 'rgba(255,230,170,.5)'; ctx.lineWidth = Math.max(1, tp * 0.05);
        ctx.setLineDash([tp * 0.18, tp * 0.18]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
        const cx = ax + (bx - ax) * p, cy = ay + (by - ay) * p;
        drawSquadMark(ctx, s, cx, cy, tp, g, now);
      } else if (s.state === 'idle') {
        const cx = o.x + (s.x + 0.5) * tp, cy = o.y + (s.y + 0.5) * tp;
        drawSquadMark(ctx, s, cx, cy, tp, g, now);
      }
    });

    // 전투 이펙트
    if (g.s.activeBattle && !g.s.activeBattle.done) {
      const b = g.s.activeBattle;
      const px = o.x + (b.x + 0.5) * tp, py = o.y + (b.y + 0.5) * tp;
      const pulse = 0.4 + 0.35 * Math.sin(now * 14);
      ctx.strokeStyle = `rgba(255,180,90,${pulse})`; ctx.lineWidth = Math.max(1.5, tp * 0.1);
      ctx.beginPath(); ctx.arc(px, py, tp * (0.55 + 0.12 * Math.sin(now * 9)), 0, Math.PI * 2); ctx.stroke();
    }

    // fx
    for (let i = UI.fx.length - 1; i >= 0; i--) {
      const f = UI.fx[i];
      f.t += 1 / 60;
      if (f.t >= f.life) { UI.fx.splice(i, 1); continue; }
      const k = f.t / f.life;
      if (f.k === 'ring') {
        const px = o.x + (f.x + 0.5) * tp, py = o.y + (f.y + 0.5) * tp;
        ctx.strokeStyle = hexA(f.good ? '#8ef0bb' : '#ff8a7a', 1 - k);
        ctx.lineWidth = Math.max(1, tp * 0.1);
        ctx.beginPath(); ctx.arc(px, py, tp * (0.3 + k * 0.7), 0, Math.PI * 2); ctx.stroke();
      } else if (f.k === 'text') {
        const px = o.x + (f.x + 0.5) * tp, py = o.y + (f.y + 0.2) * tp - k * tp * 1.1;
        ctx.font = `700 ${Math.max(8, Math.round(tp * 0.5))}px 'Jua',sans-serif`;
        ctx.textAlign = 'center';
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 3;
        ctx.strokeText(f.text, px, py);
        ctx.fillStyle = f.color || '#ffd166';
        ctx.fillText(f.text, px, py);
        ctx.globalAlpha = 1;
      } else if (f.k === 'spark') {
        const px = o.x + (f.x + f.vx * k) * tp, py = o.y + (f.y + (f.vy * k + 0.35 * k * k)) * tp;
        ctx.fillStyle = hexA(f.good ? '#ffe6a2' : '#ff9a8a', 1 - k);
        const s = Math.max(1, tp * 0.12);
        ctx.fillRect(px - s / 2, py - s / 2, s, s);
      }
    }

    // 좌표 라벨 (확대 시)
    if (tp >= 26) {
      ctx.font = `${Math.round(tp * 0.22)}px monospace`;
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      for (let i = 0; i < W; i++) {
        ctx.fillText(String(i), o.x + (i + 0.5) * tp, o.y - tp * 0.28);
        ctx.fillText(String(i), o.x - tp * 0.3, o.y + (i + 0.5) * tp);
      }
    }
  };

  function UIImageSmoothing() { return UI.dpr; }
  function hexA(hex, a) {
    if (!hex) return `rgba(255,255,255,${a})`;
    const h = hex.replace('#', '');
    const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const r = parseInt(n.slice(0, 2), 16), gg = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
    return `rgba(${r},${gg},${b},${a})`;
  }

  function drawTileGround(ctx, t, px, py, tp, x, y, now) {
    const tt = YD.TILE_TYPES[t.t] || YD.TILE_TYPES.plain;
    const v = hash(x, y);
    ctx.fillStyle = v > 0.5 ? tt.ground : tt.ground2;
    ctx.fillRect(px, py, tp, tp);
    // 체커 디더
    ctx.fillStyle = 'rgba(0,0,0,.07)';
    const d = Math.max(1, Math.round(tp / 4));
    if (v > 0.72) { ctx.fillRect(px, py, d, d); ctx.fillRect(px + tp - d, py + tp - d, d, d); }
    if (t.t === 'plain') {
      ctx.fillStyle = 'rgba(180,220,140,.22)';
      const s = Math.max(1, tp * 0.08);
      ctx.fillRect(px + tp * 0.3, py + tp * 0.62, s, s * 2);
      ctx.fillRect(px + tp * 0.66, py + tp * 0.3, s, s * 2);
    } else if (t.t === 'farm') {
      ctx.fillStyle = 'rgba(255,240,170,.30)';
      for (let i = 1; i <= 3; i++) ctx.fillRect(px + tp * 0.12, py + tp * (0.18 + i * 0.2), tp * 0.76, Math.max(1, tp * 0.05));
      ctx.fillStyle = 'rgba(120,150,40,.5)';
      ctx.fillRect(px + tp * 0.08, py + tp * 0.1, Math.max(1, tp * 0.05), tp * 0.8);
    } else if (t.t === 'forest') {
      for (let i = 0; i < 3; i++) {
        const bx = px + tp * (0.22 + i * 0.26), by = py + tp * (0.55 + (i % 2) * 0.18);
        ctx.fillStyle = '#1d4b30';
        ctx.beginPath();
        ctx.moveTo(bx, by - tp * 0.34); ctx.lineTo(bx - tp * 0.16, by); ctx.lineTo(bx + tp * 0.16, by); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(120,220,150,.35)';
        ctx.fillRect(bx - tp * 0.02, by - tp * 0.1, Math.max(1, tp * 0.04), tp * 0.1);
      }
    } else if (t.t === 'mine') {
      ctx.fillStyle = '#4a463f';
      ctx.beginPath(); ctx.moveTo(px + tp * 0.2, py + tp * 0.7); ctx.lineTo(px + tp * 0.36, py + tp * 0.4); ctx.lineTo(px + tp * 0.52, py + tp * 0.7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d584e';
      ctx.beginPath(); ctx.moveTo(px + tp * 0.5, py + tp * 0.74); ctx.lineTo(px + tp * 0.64, py + tp * 0.52); ctx.lineTo(px + tp * 0.78, py + tp * 0.74); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(220,235,255,.55)';
      ctx.fillRect(px + tp * 0.3, py + tp * 0.62, Math.max(1, tp * 0.05), Math.max(1, tp * 0.05));
    } else if (t.t === 'ruin') {
      ctx.fillStyle = 'rgba(30,18,44,.35)';
      ctx.fillRect(px, py, tp, tp);
    }
  }

  function drawStructure(ctx, t, px, py, tp, x, y, g, now) {
    if (t.t === 'base') {
      const c = g.ownerColor(t.owner) || '#9aa6bd';
      ctx.fillStyle = '#2c2a26';
      ctx.fillRect(px + tp * 0.18, py + tp * 0.34, tp * 0.64, tp * 0.42);
      ctx.fillStyle = '#5c5140';
      ctx.fillRect(px + tp * 0.14, py + tp * 0.26, tp * 0.72, tp * 0.12);
      ctx.fillStyle = c;
      for (let i = 0; i < 4; i++) ctx.fillRect(px + tp * (0.16 + i * 0.19), py + tp * 0.18, tp * 0.1, tp * 0.1);
      ctx.fillStyle = '#1b1a18';
      ctx.fillRect(px + tp * 0.45, py + tp * 0.52, tp * 0.12, tp * 0.24);
      // 깃발
      ctx.strokeStyle = '#d8cba6'; ctx.lineWidth = Math.max(1, tp * 0.04);
      ctx.beginPath(); ctx.moveTo(px + tp * 0.82, py + tp * 0.14); ctx.lineTo(px + tp * 0.82, py + tp * 0.46); ctx.stroke();
      const wave = Math.sin(now * 3 + x) * tp * 0.03;
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(px + tp * 0.82, py + tp * 0.14); ctx.lineTo(px + tp * 0.99 + wave, py + tp * 0.22); ctx.lineTo(px + tp * 0.82, py + tp * 0.3); ctx.closePath(); ctx.fill();
    } else if (t.t === 'ruin') {
      const locked = !g.ruinsOpen();
      ctx.fillStyle = locked ? 'rgba(60,50,70,.65)' : 'rgba(120,90,180,.55)';
      ctx.fillRect(px + tp * 0.3, py + tp * 0.26, tp * 0.4, tp * 0.5);
      ctx.fillStyle = locked ? '#4a4258' : '#c9b2ff';
      for (let i = 0; i < 3; i++) ctx.fillRect(px + tp * (0.28 + i * 0.16), py + tp * 0.18, tp * 0.1, tp * 0.1);
      ctx.fillStyle = locked ? 'rgba(255,255,255,.16)' : 'rgba(255,235,180,.8)';
      ctx.fillRect(px + tp * 0.45, py + tp * 0.4, Math.max(1, tp * 0.1), tp * 0.22);
      if (locked) {
        ctx.font = `${Math.round(tp * 0.3)}px sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,.5)';
        ctx.fillText('🔒', px + tp / 2, py + tp * 0.2);
      }
    }
  }

  function drawLevelPips(ctx, t, px, py, tp) {
    if (t.lv <= 1 || tp < 10) return;
    const n = Math.min(5, t.lv);
    const s = Math.max(1, Math.round(tp * 0.07));
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = t.lv >= 5 ? '#ffd166' : 'rgba(255,255,255,.55)';
      ctx.fillRect(px + tp * 0.14 + i * s * 2, py + tp * 0.88, s, s);
    }
  }

  function drawSquadMark(ctx, s, cx, cy, tp, g, now) {
    const U = YD.UNITS[s.unit] || {};
    const r = tp * 0.34;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.9, r * 0.9, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2230';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3fc46a'; ctx.lineWidth = Math.max(1, tp * 0.06);
    ctx.stroke();
    // 병종 아이콘
    ctx.font = `${Math.round(r * 1.4)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(U.icon || '⚔', cx, cy + r * 0.05);
    // 인원수
    if (tp >= 18) {
      ctx.font = `700 ${Math.max(6, Math.round(tp * 0.26))}px 'Gowun Dodum',sans-serif`;
      ctx.fillStyle = '#ffe9b0';
      ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 2;
      const txt = String(s.count);
      ctx.strokeText(txt, cx, cy - r * 1.25);
      ctx.fillText(txt, cx, cy - r * 1.25);
    }
    ctx.restore();
  }

  /* ================= 루프 ================= */
  UI.startLoop = function () {
    if (UI.loopStarted) return;
    UI.loopStarted = true;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (UI.game && UI.game.s && $('#scrGame').classList.contains('active')) {
        UI.game.tick(dt);
        UI.draw();
        const b = UI.game.s.activeBattle;
        if (b && UI.battleCanvas) YJBattle.draw(b);
        UI.refreshHUD(false);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };

  UI.startGame = function () {
    $('#scrTitle').classList.remove('active');
    $('#scrGame').classList.add('active');
    UI.sel = null;
    UI.heroSel = UI.game.s.heroesOwned[0] || null;
    UI.resize();
    UI.renderPanel();
    UI.refreshHUD(true);
    UI.updateAlarm();
    // 뒤로가기 가드용 상태
    if (global.YJBack) global.YJBack.reset();
  };

  UI.renderTitleLords = function () {
    const el = $('#titleLords');
    if (!el || el.dataset.done) return;
    el.innerHTML = YD.FACTIONS.map(f => {
      const lord = YD.LORDS[f.lord];
      return `<div class="tl ${f.player ? 'me' : ''}">
        <img src="${lord.portrait}" alt="${esc(lord.name)}">
        <div class="tl-n"><b>${f.faction}</b>${esc(lord.name)} · ${f.place}</div></div>`;
    }).join('');
    el.dataset.done = '1';
  };

  UI.updateTitle = function () {
    UI.renderTitleLords();
    const g = UI.game;
    const info = g.saveInfo();
    const btn = $('#btnContinue');
    if (info) {
      btn.hidden = false;
      $('#titleSaveInfo').textContent = `저장된 영지 · ${info.season.name} · ${g.fmtTime(info.clock)} · 부대 ${info.squads}개`;
    } else { btn.hidden = true; $('#titleSaveInfo').textContent = ''; }
    const tm = $('#titleMerit');
    if (tm && global.YJMeta) {
      const meta = YJMeta.read();
      tm.innerHTML = `🏆 공적 <b>${num(meta.merits)}</b> · 최고 점수 <b>${num(meta.best ? meta.best.score : 0)}</b>${meta.best && meta.best.win ? ' · 👑' : ''}`;
    }
  };

  /* ================= v2 · 공적 상점 ================= */
  UI.showShop = function () {
    const meta = global.YJMeta ? YJMeta.read() : { merits: 0, earned: 0, perks: {}, starterHero: null };
    const rows = YD.PERKS.map(p => {
      const lv = meta.perks[p.id] || 0;
      const max = lv >= p.max;
      const cost = max ? null : p.cost[Math.min(lv, p.cost.length - 1)];
      const can = !max && meta.merits >= cost;
      return `<div class="shop-row ${max ? 'max' : ''}">
        <span class="si">${p.icon}</span>
        <div class="sn"><b>${esc(p.name)} <span class="tag">${lv}/${p.max}</span></b><p>${esc(p.desc)}</p></div>
        ${max ? '<span class="tag">완료</span>' : `<button class="btn btn-primary btn-sm" data-buy="${p.id}" ${can ? '' : 'disabled'}>🏆 ${cost}</button>`}
      </div>`;
    }).join('');
    const pick = (meta.perks.starter_hero || 0) > 0 ? UI.starterHeroPicker(meta) : '';
    UI.modal(`<h2>🏆 공적 상점</h2>
      <div class="hd-merit"><span class="merit-pill">🏆 ${num(meta.merits)} 공적</span><span style="font-size:11px;color:var(--ink3)">누적 ${num(meta.earned)}</span></div>
      <p>한 판을 마치면 점수에 따라 공적을 얻습니다. 특전은 모든 판에 영구 적용됩니다.</p>
      ${rows}${pick}
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
    document.querySelectorAll('[data-buy]').forEach(b => {
      b.onclick = () => {
        const r = YJMeta.buy(b.dataset.buy);
        if (r.ok) { YJSfx.play('upgrade'); UI.toast(`특전 구매! (공적 ${r.merits} 남음)`, false); }
        else UI.toast(r.why, true);
        UI.showShop();
      };
    });
    document.querySelectorAll('[data-pick]').forEach(el => {
      el.onclick = () => { YJMeta.setStarterHero(el.dataset.pick); YJSfx.play('click'); UI.showShop(); };
    });
  };
  UI.starterHeroPicker = function (meta) {
    const cur = meta.starterHero;
    return `<h3>지참 영웅 선택</h3>
      <p>새 게임을 시작할 때 이 영웅이 첫 부대에 빙의된 채로 출발합니다.</p>
      <div class="codex-grid">${YD.HEROES.map(h => `<div class="cx own ${cur === h.id ? 'sel' : ''}" data-pick="${h.id}" title="${esc(h.name)}">
        <img src="${h.portrait}" alt="${esc(h.name)}"><div class="cn">${esc(h.name)}</div></div>`).join('')}</div>`;
  };

  /* ================= v2 · 삼국지 도감 ================= */
  UI.codexTab = 'hero';
  UI.showCodex = function (tab) {
    const meta = global.YJMeta ? YJMeta.read() : { heroes: {}, treasures: {}, gear: {}, best: null, runs: [] };
    UI.codexTab = tab || UI.codexTab || 'hero';
    const tabs = [['hero', '🎖 영웅'], ['treasure', '🏺 보물'], ['gear', '🗡 명검'], ['record', '📜 기록']];
    const tabHtml = tabs.map(([id, label]) => `<button class="btn ${UI.codexTab === id ? 'on' : ''}" data-cx="${id}">${label}</button>`).join('');
    let body = '';
    if (UI.codexTab === 'hero') {
      const n = YD.HEROES.filter(h => meta.heroes[h.id]).length;
      body = `<p>영웅 ${n} / ${YD.HEROES.length} 수집</p><div class="codex-grid">${YD.HEROES.map(h => {
        const got = !!meta.heroes[h.id];
        return `<div class="cx ${got ? 'own' : ''}" title="${esc(h.name)}">
          <img src="${h.portrait}" alt="${esc(h.name)}"><div class="cn">${got ? esc(h.name) : '???'}</div>
          ${got ? '' : '<span class="lock">🔒</span>'}</div>`;
      }).join('')}</div>`;
    } else if (UI.codexTab === 'treasure') {
      const n = YD.TREASURES.filter(t => meta.treasures[t.id]).length;
      body = `<p>보물 ${n} / ${YD.TREASURES.length} 수집</p><div class="codex-grid">${YD.TREASURES.map(t => {
        const got = !!meta.treasures[t.id];
        return `<div class="cx tre ${got ? 'own' : ''}" title="${esc(t.desc)}">
          <span class="ti">${got ? t.icon : '❔'}</span><div class="cn">${got ? esc(t.name) : '???'}</div></div>`;
      }).join('')}</div>`;
    } else if (UI.codexTab === 'gear') {
      const keys = Object.keys(meta.gear || {});
      body = `<p>전용명검 ${keys.length}종 수집</p>` + (keys.length
        ? keys.map(k => `<div class="rec-line"><b>${esc(k)}</b><span style="color:#d9c9a0">${esc((meta.gear[k] || {}).affix || '')}</span></div>`).join('')
        : '<p style="color:var(--ink3)">대장간에서 장비를 제련하면 여기에 이름이 남습니다.</p>');
    } else {
      const best = meta.best;
      body = `<p>최고 점수 <b style="color:var(--gold)">${num(best ? best.score : 0)}</b>${best && best.win ? ' · 👑 승리' : ''}</p>` +
        (meta.runs && meta.runs.length
          ? meta.runs.map(r => `<div class="rec-line"><span class="${r.win ? 'win' : 'lose'}">${r.win ? '승' : '패'}</span>
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.why || '')}</span>
              <b>${num(r.score)}점</b><span style="color:var(--gold)">+${num(r.merits)}</span></div>`).join('')
          : '<p style="color:var(--ink3)">아직 기록이 없습니다. 한 판을 마치면 공적과 기록이 남습니다.</p>');
    }
    UI.modal(`<h2>📖 삼국지 도감</h2>
      <div class="codex-tabs">${tabHtml}</div>
      ${body}
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
    document.querySelectorAll('[data-cx]').forEach(b => { b.onclick = () => UI.showCodex(b.dataset.cx); });
  };

  global.YJUI = UI;
})(window);
