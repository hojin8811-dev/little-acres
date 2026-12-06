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
  const ICON = name => `<svg class="ic"><use href="#ic-${name}"/></svg>`;
  const shade = (hex, k) => {
    const h = String(hex || '#3fc46a').replace('#', '');
    const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const rgb = [0, 2, 4].map(i => Math.max(0, Math.min(255, Math.round(parseInt(n.slice(i, i + 2), 16) * (1 + k)))));
    return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
  };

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
    battleOpenId: null,   // v11 · 미니 배지 [보기]로 직접 연 전투
    _miniSig: '',
    dirty: true,
    lastHud: 0,
    drag: null,
    loopStarted: false,
    factionSel: 'p',
    startUnit: 'shield',   // v8 · 타이틀에서 고른 1부대 병종
    startHero: null,       // v8 · 타이틀에서 고른 시작 영웅 (null = 세력 대표)
    _captureOpen: false,
  };
  UI.ic = ICON;
  UI.unitIcon = id => ICON(['shield', 'spear', 'bow', 'cavalry'].includes(id) ? id : 'swords');

  /* ================= v7 · 아이콘 (OS 이모지 대체) ================= */
  const TILE_IC = { plain: 'plain', farm: 'food', forest: 'forest', mine: 'iron', ruin: 'crest-temple', base: 'castle', river: 'river', gorge: 'gorge', ford: 'ford' };
  const TREASURE_IC = { chitu: 'cavalry', jade_seal: 'seal', sunzi: 'book', taepyeong: 'book', paljin: 'temple', uicheon: 'sword', golden_plow: 'plow', frost_lantern: 'lantern' };
  const EVENT_IC = { turban: 'flag', merchant: 'chest', relic: 'temple', supply: 'cavalry' };
  const AFFIX_IC = { flat: 'swords', guard: 'shield', regen: 'heart', lifesteal: 'drop', rage: 'bolt', range: 'bow' };
  const PERK_IC = { start_res: 'food', starter_hero: 'helm', home_guard: 'castle', squad_cap: 'swords', march: 'cavalry' };
  const SEASON_IC = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter' };
  UI.crest = id => ICON('crest-' + (id || 'palace'));
  UI.tileIcon = (t, x, y) => {
    if (!t) return ICON('plain');
    if (t.t === 'ruin') {
      const site = (YD.ruinAt && x != null) ? YD.ruinAt(x, y) : null;
      return ICON('crest-' + ((site && site.crest) || 'temple'));
    }
    return ICON(TILE_IC[t.t] || 'plain');
  };
  UI.treasureIcon = t => ICON((t && TREASURE_IC[t.id]) || 'chest');
  UI.eventIcon = e => ICON((e && EVENT_IC[e.id]) || 'star');
  UI.affixIcon = a => ICON((a && AFFIX_IC[a.id]) || 'swords');
  UI.perkIcon = p => ICON((p && PERK_IC[p.id]) || 'star');
  UI.factionCrest = teamId => {
    const f = YD.FACTIONS.find(x => x.id === teamId || x.aiId === teamId) || null;
    return ICON('crest-' + ((f && f.crest) || 'palace'));
  };
  /* 로그 앞머리 이모지 → SVG (로그는 텍스트라 아이콘을 따로 붙인다) */
  const LOG_IC = { '💰': 'chest', '⚔': 'swords', '🎲': 'star', '🎯': 'flag', '🎖': 'helm', '👑': 'crown',
    '🚪': 'chevron', '🎁': 'chest', '🏆': 'trophy', '⚠': 'warn', '🔗': 'link', '🌱': 'spring', '☀': 'summer',
    '🍂': 'autumn', '❄': 'winter', '🧊': 'winter', '🏛': 'temple', '📜': 'scroll', '🌾': 'food', '🛡': 'shield', '🏯': 'castle' };
  const LOG_IC_KEYS = Object.keys(LOG_IC).join('');
  UI.logParts = function (text) {
    const s = String(text || '');
    let icon = null, out = '';
    for (const ch of s) {
      if (!out && LOG_IC[ch]) { icon = LOG_IC[ch]; continue; }
      out += ch;
    }
    // 앞쪽 띄어쓰기와 남은 이모지(문장 중간의 영우·보물 아이콘 포함) 제거
    out = out.replace(/^\s+/, '');
    try { out = out.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, ''); }
    catch (e) { out = out.replace(new RegExp('[' + LOG_IC_KEYS + ']', 'g'), ''); }
    return { icon, text: out.replace(/\s{2,}/g, ' ').trim() };
  };

  /* ================= 초기화 ================= */
  UI.init = function (game) {
    UI.game = game;
    try {
      const v = localStorage.getItem('yj_faction_v1');
      if (YD.FACTIONS.some(f => f.id === v)) UI.factionSel = v;
    } catch (e) { }
    try {
      const l = JSON.parse(localStorage.getItem('yj_loadout_v1') || 'null');
      if (l && YD.UNITS[l.unit]) UI.startUnit = l.unit;
      if (l && l.hero) UI.startHero = l.hero;
    } catch (e) { }
    UI.canvas = $('#map');
    UI.ctx = UI.canvas.getContext('2d');
    UI.battleCanvas = $('#bcField');
    UI.alarm = null;
    UI.preload();
    UI.setSeasonSkin();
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
    game.on('treasure', tr => UI.toast(`${tr.name} 획득! (${tr.desc})`, false));
    game.on('saved', () => { });
    game.on('season', sn => {
      if (sn.id !== 'winter') UI.toast(`${sn.name} — ${sn.desc}`, false);   // 겨울은 개통 배너가 알린다
      UI.onSeason(sn);
    });
    game.on('alarm', a => UI.onAlarm(a));
    game.on('alarmClear', () => UI.updateAlarm());
    game.on('defendWin', () => { YJSfx.play('capture'); UI.toast('적 행군을 격퇴했습니다!', false); });
    game.on('eventSpawn', () => { YJSfx.play('event'); UI.toast('돌발 이벤트가 나타났습니다', false); });
    game.on('eventDone', r => UI.onEventDone(r));
    game.on('captureOffer', pc => UI.onCaptureOffer(pc));
    game.on('capture', c => UI.onCapture(c));
    game.on('refill', r => {
      if (r && !r.silent) UI.toast(`자동 보충 — ${r.i + 1}부대 +${r.added}명 (${r.count}/${r.max})`, false);
    });
    game.on('strategy', s => UI.onStrategy(s));
    game.on('mission', m => UI.onMission(m));
    game.on('relic', r => UI.onRelic(r));
    game.on('relicHold', h => UI.onRelicHold(h));
    game.on('heroUnlock', (h, put) => {
      YJSfx.play('capture');
      UI.toast(put ? `${h.name} → ${put.text} 배치 완료!` : `${h.name} 합류! (부대 없음 — [부대] 탭에서 영웅 배치)`, false);
      if (UI.tab === 'army' || UI.tab === 'hero') UI.renderPanel();
    });
    global.addEventListener('yj:data', () => { UI.renderPanel(); });

    UI.bindSound();
    UI.bind();
    UI.bindStrategy();
    UI.bindIce();
    UI.bindMission();
    UI.bindRelic();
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
    const W0 = YJEngine.W + 1, H0 = YJEngine.H + 1;   // +1 = 지도 액자 여백
    UI.fitAll = Math.max(6, Math.min(UI.w / W0, UI.h / H0));    // 전체 보기
    UI.fitCover = Math.max(9, Math.max(UI.w / W0, UI.h / H0));  // 지도 풀필(기본)
    UI.fit = UI.fitCover;
    UI.minZoom = Math.max(0.4, UI.fitAll / UI.fitCover);
    UI.clampCam();
  };

  /* ================= 이벤트 바인딩 ================= */
  UI.bind = function () {
    $('#btnNew').onclick = () => {
      const f = YD.FACTIONS.find(x => x.id === UI.factionSel) || YD.FACTIONS[0];
      const lord = YD.LORDS[f.lord] || {};
      const go = () => { UI.game.newGame(undefined, UI.factionSel, UI.startLoadout()); UI.startGame(); UI.tutStart(); };
      if (UI.game.hasSave()) {
        UI.confirm('새로 시작할까요?', `${f.faction} · ${lord.name} (${f.place})로 시작합니다. 저장된 영지가 지워집니다.`, () => {
          UI.game.wipeSave(); go();
        });
      } else go();
    };
    $('#btnContinue').onclick = () => {
      if (UI.game.load()) UI.startGame();
      else { UI.toast('저장된 게임을 불러오지 못했습니다', true); UI.game.newGame(undefined, UI.factionSel); UI.startGame(); }
    };
    $('#btnHelp').onclick = () => UI.showHelp();
    if ($('#btnGoal')) $('#btnGoal').onclick = () => UI.showHelp();
    if ($('#btnShop')) $('#btnShop').onclick = () => UI.showShop();
    if ($('#btnCodex')) $('#btnCodex').onclick = () => UI.showCodex();
    $('#btnMenu').onclick = () => UI.showMenu();
    $('#btnPause').onclick = () => { UI.game.s.paused = !UI.game.s.paused; UI.game.emit('change'); UI.refreshHUD(true); };
    $$('.spd').forEach(b => b.onclick = () => { UI.game.s.speed = +b.dataset.speed; UI.game.emit('change'); UI.refreshHUD(true); });

    $$('#tabs .tab').forEach(b => b.onclick = () => UI.toggleTab(b.dataset.tab));
    const dc = $('#drawerClose');
    if (dc) dc.onclick = () => UI.closeDrawer();
    const dg = $('#drawerHead');
    if (dg) dg.onclick = (e) => { if (e.target === dg || e.target.classList.contains('dh-grip')) UI.closeDrawer(); };

    $('#tileClose').onclick = () => { UI.sel = null; $('#tileCard').hidden = true; };
    const bcx = $('#bcClose');
    if (bcx) bcx.onclick = () => {
      const b = UI.game.s && UI.game.s.activeBattle;
      UI.battleDismissId = b ? b.id : null;
      UI.battleOpenId = null;
      $('#battleCard').hidden = true;
      UI.updateBattleMini();
    };
    /* v11 · 지도 위 미니 교전 배지 → 큰 전투 카드 열기 */
    const bmb = $('#battleMiniBar');
    if (bmb) bmb.onclick = () => UI.openBattleCard();
    /* v12 · 본진 위기 경보 → 본진으로 카메라 이동 */
    const ba = $('#baseAlert');
    if (ba) ba.onclick = () => {
      const g = UI.game;
      if (!g || !g.s) return;
      const b = g.baseTile('p');
      /* 지도 전체가 보이는 상태에서는 카메라가 움직일 수 없다 — 한 단계 당긴 뒤 본진으로 */
      if (UI.cam.zoom < 1.8) UI.setZoom(2.0);
      UI.focus(b.x + 0.5, b.y + 0.5);
      UI.flashTile(b.x, b.y, false);
      UI.selectTile(b.x, b.y);
      YJSfx.play('click');
    };
    $('#btnSend').onclick = () => {
      if (!UI.sel) return;
      const sq = UI.game.activeSquad();
      const idx = UI.game.s.squads.indexOf(sq);
      const ok = UI.game.sendSquad(idx, UI.sel.x, UI.sel.y);
      if (ok) $('#tileCard').hidden = true;
      UI.dirty = true;
    };
    const bj = $('#btnJoint');
    if (bj) bj.onclick = () => {
      if (!UI.sel) return;
      const r = UI.game.sendJoint(UI.sel.x, UI.sel.y);
      if (r.ok) { UI.toast(`합동 출진 — ${r.count}명`, false); $('#tileCard').hidden = true; UI.dirty = true; }
      else UI.toast(r.why || '합동 출진 불가', true);
    };
    UI.tutBind();
    $('#btnDefend').onclick = () => {
      if (!UI.sel) return;
      const sq = UI.game.activeSquad();
      const i = UI.game.s.squads.indexOf(sq);
      if (UI.game.defendSquad(i, UI.sel.x, UI.sel.y)) {
        UI.toast('방어 주둔을 시작합니다', false);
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
    $('#zoomFit').onclick = () => {
      if (UI.cam.zoom > (UI.minZoom || 1) * 1.05) {
        UI.cam.zoom = UI.minZoom || 1;
        UI.cam.cx = YJEngine.W / 2; UI.cam.cy = YJEngine.H / 2;
        UI.clampCam();
        UI.toast('전체 보기', false);
      } else { UI.focusPlayer(); }
    };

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
    UI.cam.zoom = Math.max(UI.minZoom || 1, Math.min(3, z));
    UI.clampCam();
  };
  UI.clampCam = function () {
    const tp = Math.max(1, UI.fit * UI.cam.zoom);
    const W = YJEngine.W, H = YJEngine.H;
    const halfX = UI.w / (2 * tp), halfY = UI.h / (2 * tp);
    UI.cam.cx = (W <= halfX * 2) ? W / 2 : Math.max(halfX, Math.min(W - halfX, UI.cam.cx));
    UI.cam.cy = (H <= halfY * 2) ? H / 2 : Math.max(halfY, Math.min(H - halfY, UI.cam.cy));
  };
  UI.focus = function (x, y) {
    UI.cam.zoom = Math.max(1, Math.min(3, UI.cam.zoom));
    UI.cam.cx = x; UI.cam.cy = y;
    UI.clampCam();
  };
  UI.focusPlayer = function () {
    const g = UI.game;
    const t = g && g.s ? g.baseTile('p') : null;
    UI.focus(t ? t.x + 0.5 : YJEngine.W / 2, t ? t.y + 0.5 : YJEngine.H / 2);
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
    $('#tileIcon').innerHTML = E ? UI.eventIcon(YD.EVENTS.find(e => e.id === ev.type)) : UI.tileIcon(sum.tile, x, y);
    $('#tileName').textContent = E ? E.name : (sum.title + (sum.tile.t === 'ruin' ? ` · Lv.${sum.tile.rl}` : ''));
    const lvEl = $('#tileLv');
    if (lvEl) lvEl.textContent = E ? '돌발' : (sum.tile.t === 'ruin' ? `유적 Lv.${sum.tile.rl}` : `Lv.${sum.tile.lv}`);
    $('#tileOwner').textContent = E ? '돌발 이벤트' : sum.ownerName;
    $('#tileOwner').style.color = E ? (E.color || '#ffd166') : (g.ownerColor(sum.owner) || '#7f8ba3');
    const evEl = $('#tileEvent');
    if (evEl) {
      if (E) { evEl.hidden = false; evEl.innerHTML = `<b>${UI.eventIcon(E)} ${esc(E.name)}</b> · ${esc(E.hint || '')} · ${esc(E.desc || '')}`; }
      else evEl.hidden = true;
    }

    const tt = sum.type;
    const RIC = { food: 'food', wood: 'wood', iron: 'iron', scroll: 'scroll' };
    let yieldTxt = '생산 없음';
    if (tt.resource) {
      const n = (tt.yield * (1 + 0.35 * (sum.tile.lv - 1))).toFixed(2);
      yieldTxt = `${ICON(RIC[tt.resource] || 'food')} +${n}/s`;
    }
    if (tt.block) {
      yieldTxt = g.isIceTile(sum.tile) ? `${ICON('winter')} 빙판길 · 통행 가능` : `${ICON('winter')} 겨울에 개방`;
    }
    if (tt.ford) yieldTxt = `${ICON('ford')} 여울 · 사계절 통행`;
    $('#tileYield').innerHTML = yieldTxt;
    const isIce = tt.block && g.isIceTile(sum.tile);
    $('#tileDef').innerHTML = tt.block && !isIce ? '건널 수 없음'
      : (isIce ? `${ICON('winter')} 얼음 위 수비 <b>${sum.def.count}명</b> · ${esc(sum.def.unitName)}`
        : `${sum.def.guardian ? '수호군' : '수비'} <b>${sum.def.count}명</b> · ${esc(sum.def.unitName)}${sum.station ? ' · 주둔' : ''}`);

    // v5 — 적 수비 지휘관(삼국지 장수) 표시
    const cmdEl = $('#tileCmdr');
    if (cmdEl) {
      const cid = sum.def && sum.def.commander;
      const h = cid ? YD.HEROES.find(x => x.id === cid) : null;
      if (h) {
        cmdEl.hidden = false;
        cmdEl.style.setProperty('--fc', g.ownerColor(sum.owner) || '#e8c86a');
        cmdEl.innerHTML = `<img src="${h.portrait || ''}" alt="${esc(h.name)}"><div class="tcm-t"><b>지휘관 ${esc(h.name)}</b><span>${esc((h.passive && h.passive.desc) || '')} · ${esc(h.active ? '분노 ' + h.active.name : '')} · 격파 시 생포</span></div>`;
      } else cmdEl.hidden = true;
    }

    /* v7 — 유적 고유 버프 카드 */
    const relicEl = $('#tileRelic');
    if (relicEl) {
      const site = sum.tile.t === 'ruin' ? g.ruinSite(x, y) : null;
      if (site && site.buff) {
        relicEl.hidden = false;
        relicEl.innerHTML = `<span class="tr-ic">${UI.crest(site.crest)}</span><div class="tr-t">
          <b>${esc(site.buff.name)} · ${esc(site.buff.short)}</b>
          <span>${esc(site.buff.desc)}</span>
          <em>${sum.owner ? esc(g.factionName(sum.owner)) + ' 점령 중' : `중립 수호군 ${Math.round((sum.tile.gm == null ? 1 : sum.tile.gm) * 100)}% — 점령하면 내 세력 전체 버프`}</em></div>`;
      } else relicEl.hidden = true;
    }

    const sq = g.activeSquad();
    const can = sq ? g.canAttack(sq, x, y) : { ok: false, why: '부대 없음' };
    const isMine = sum.owner === 'p';
    // 전투력 비교
    const pw = $('#tilePower');
    if (pw) {
      if (isMine) { pw.innerHTML = '<span class="good">내 영지</span>'; }
      else {
        const mine = g.squadPower(sq), theirs = g.tilePower(x, y);
        const mineN = sq ? sq.count : 0, foeN = sum.def.count;
        const ratio = theirs ? mine / theirs : 9;
        const cls = ratio >= 1.35 ? 'good' : ratio >= 0.85 ? 'even' : 'bad';
        const word = ratio >= 1.35 ? '우세' : ratio >= 0.85 ? '박빙' : '열세';
        const ci = g.counterText ? g.counterText(sq.unit, sum.def.unit) : null;
        const jointN = g.squadsThatCanAttack ? g.squadsThatCanAttack(x, y).length : 0;
        /* v10 — 병력(명)을 먼저, 전투력은 작게 옆에. 큰 전투력 숫자를 "병력 6천"으로 오해하지 않게. */
        pw.innerHTML = `병력 <b class="tc-mine">${num(mineN)}명</b> <span class="tc-vs">:</span> <b class="tc-foe">${num(foeN)}명</b> <span class="${cls}">${word}</span>`
          + `<span class="tc-pw" title="전투력 = 병력 × 병종·레벨·영웅·장비를 합친 수치입니다">전투력 ${num(mine)} : ${num(theirs)}</span>`
          + (ci ? `<span class="tc-counter ${ci.kind}">${esc(ci.text)}</span>` : '')
          + (jointN >= 2 ? `<span class="tc-joint">${ICON('link')} 합동 ${jointN}부대</span>` : '');
      }
    }
    const btn = $('#btnSend');

    btn.hidden = isMine;
    btn.disabled = !can.ok;
    const sendLbl = $('#btnSendLabel');
    /* v12 — 모바일에는 툴팁이 없다. 사유를 버튼 문구 안에 두 줄로 쓴다. */
    if (sendLbl) {
      if (!sq) {
        sendLbl.textContent = '부대 없음';
        btn.classList.remove('reason');
        btn.title = '부대 탭에서 부대를 모집하세요';
      } else if (can.ok) {
        sendLbl.textContent = `출진 (${YD.UNITS[sq.unit].name})`;
        btn.classList.remove('reason');
        btn.title = '';
      } else {
        const reason = (g.attackReason && can.code) ? g.attackReason(can.code) : (can.why || '지금은 불가');
        sendLbl.innerHTML = `출진 불가<small>${esc(reason)}</small>`;
        btn.classList.add('reason');
        btn.title = can.why || reason;
      }
    }
    $('#btnFort').hidden = !(isMine && sum.tile.t !== 'base' && sum.tile.t !== 'ruin');
    $('#btnFort').disabled = g.s.forts.length >= 3;
    const db = $('#btnDefend');
    if (db) {
      const df = sq ? g.canDefend(sq, x, y) : { ok: false, why: '부대 없음' };
      db.hidden = !isMine;
      db.disabled = !df.ok;
      db.title = df.why || '이 타일로 부대를 옮겨 주둔시킵니다';
      const dl = $('#btnDefendLabel');
      if (dl) dl.textContent = sum.station ? '주둔 중' : '주둔';
    }
    const bjoint = $('#btnJoint');
    if (bjoint) {
      const list = (!isMine && g.squadsThatCanAttack) ? g.squadsThatCanAttack(x, y) : [];
      bjoint.hidden = list.length < 2;
      bjoint.disabled = list.length < 2;
      if (list.length >= 2) {
        const jl = $('#btnJointLabel');
        if (jl) jl.textContent = `합동 ${list.length}부대`;
        bjoint.title = list.map(sq => YD.UNITS[sq.unit].name + ' ' + sq.count).join(' + ') + ' — 병력을 합쳐 한 번에 출진';
      }
    }
    $('#btnRuinUp').hidden = !(sum.tile.t === 'ruin');
    if (sum.tile.t === 'ruin') {
      const c = g.canUpgradeRuin(x, y);
      $('#btnRuinUp').disabled = !c.ok;
      $('#btnRuinUp').title = c.why || '';
      const rl = $('#btnRuinUpLabel');
      if (rl) rl.textContent = sum.tile.ruinUp ? '증축 중…' : `유적 증축 Lv.${sum.tile.rl + 1}`;
    }
  };

  /* ================= HUD ================= */
  UI.refreshHUD = function (force) {
    const g = UI.game; if (!g || !g.s) return;
    const s = g.s, now = performance.now();
    if (!force && now - UI.lastHud < 120) return;
    UI.lastHud = now;
    const season = g.season();
    const SICON = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter' };
    const iconWrap = $('#seasonIcon');
    if (iconWrap && iconWrap.dataset.season !== season.id) {
      iconWrap.dataset.season = season.id;
      iconWrap.innerHTML = ICON(SICON[season.id] || 'spring');
    }
    $('#seasonName').textContent = season.name;
    $('#seasonName').style.color = season.color;
    $('#seasonLeft').textContent = '남은 ' + g.fmtTime(g.seasonLeft());
    $('#hudClock').textContent = g.fmtTime(s.clock);
    $('#seasonFill').style.width = Math.min(100, (s.clock % YD.SEASON_SEC) / YD.SEASON_SEC * 100) + '%';
    const fx = $('#seasonFx');
    if (fx) { fx.textContent = season.fx || ''; fx.style.color = season.color; fx.title = season.desc || ''; }
    $('#resFood').textContent = num(s.res.food);
    $('#resWood').textContent = num(s.res.wood);
    $('#resIron').textContent = num(s.res.iron);
    $('#resScroll').textContent = num(s.res.scroll);
    $('#hudPoints').textContent = num(g.points('p')) + '점';
    $('#hudFaction').textContent = g.factionName('p');
    $('#hudFaction').style.color = g.playerColor();
    UI.setSeasonSkin(season.id);
    UI.updateMissionBar();
    UI.updateRelicBar();
    UI.updateSquadBar();
    $$('.spd').forEach(b => b.classList.toggle('on', +b.dataset.speed === s.speed));
    $('#btnPause').classList.toggle('on', !!s.paused);
    $('#btnPause').innerHTML = ICON(s.paused ? 'play' : 'pause');
    $('#btnPause').title = s.paused ? '재개' : '일시정지';
    const pt = $('#pauseTag');
    if (pt) pt.hidden = !s.paused;
    if (UI.sel) UI.updateTileCard();
    UI.updateBattleCard();
    UI.updateAlarm();
    UI.updateBaseAlert();
    // 전투 중에는 튜토리얼 배너를 잠시 접어 전투 카드를 가리지 않는다
    if (UI.tut.open) {
      const box = $('#tutBox');
      const fighting = !!(s.activeBattle && !s.activeBattle.done);
      if (box && box.hidden !== fighting) {
        box.hidden = fighting;
        $('#mapWrap').classList.toggle('tut-on', !fighting);
      }
    }
    if (!UI._fbAt || now - UI._fbAt > 600) { UI._fbAt = now; UI.renderFactions(); }
  };

  /* ================= v6 · 세력 임무 ================= */
  UI.onMission = function (m) {
    if (!m) return;
    YJSfx.play('upgrade');
    UI.toast(`임무 달성 — ${m.name}${m.allDone ? ' · 세력 임무 완수!' : ''}`, false);
    const el = $('#missionBar');
    if (el) {
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
      clearTimeout(UI._mbPulse);
      UI._mbPulse = setTimeout(() => el.classList.remove('pulse'), 1600);
    }
    UI.updateMissionBar();
    if (m.allDone) {
      UI.modal(`
        <h2>${ICON('trophy')} ${esc(m.title)} — 세력 임무 완수!</h2>
        <p class="ms-motto">세 단계 목표를 모두 달성했습니다.</p>
        <p class="ms-tip">보상: ${esc((m.reward || []).join(' · '))}</p>
        <div class="modal-btns"><button class="btn btn-primary" id="mxClose">계속</button></div>`);
      $('#mxClose').onclick = UI.closeModal;
    }
  };

  /* ================= v7 · 유적 쟁탈전 ================= */
  UI.bindRelic = function () {
    const b = $('#relicBar');
    if (b) b.onclick = () => UI.showRelics();
    UI.updateRelicBar();
  };

  UI.updateRelicBar = function () {
    const g = UI.game, el = $('#relicBar');
    if (!el || !g || !g.s) return;
    const hold = g.relicHoldState();
    const mine = g.relicsOf('p');
    const aiHold = hold.team && hold.team !== 'p';
    if (!mine.length && !aiHold) { el.hidden = true; el.classList.remove('holding'); return; }
    el.hidden = false;
    el.classList.toggle('holding', !!hold.team);
    const ic = $('#rbIcon');
    if (ic) ic.innerHTML = mine.length ? UI.crest(mine[0].site.crest) : ICON('crest-palace');
    const title = $('#rbTitle');
    if (title) title.textContent = `유적 ${mine.length}/5`;
    const buffs = $('#rbBuffs');
    if (buffs) buffs.textContent = mine.length ? mine.map(r => r.site.buff.short).join(' · ') : '적 세력이 유적 패권을 노립니다';
    const holdEl = $('#rbHold');
    if (holdEl) {
      if (hold.team === 'p') holdEl.textContent = `패권 ${Math.ceil(hold.left)}초`;
      else if (hold.team) holdEl.textContent = `적 패권 ${Math.ceil(hold.left)}초`;
      else if (!hold.armed && mine.length >= 3) holdEl.textContent = '겨울에 패권전';
      else if (hold.armed && mine.length >= 3) holdEl.textContent = '패권 시작';
      else holdEl.textContent = '';
    }
  };

  /* v9 · 맵 위 부대 칩 — 1탭으로 자동/수동 전환 */
  UI.updateSquadBar = function () {
    const g = UI.game, el = $('#squadBar');
    if (!el || !g || !g.s) return;
    const s = g.s;
    const sel = g.selectedSquad || 0;
    const sig = s.squads.map(sq => `${sq.id}:${sq.auto ? 1 : 0}:${sq.state}:${sq.count}`).join('|') + '#' + sel;
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    el.hidden = !s.squads.length;
    el.innerHTML = s.squads.map((sq, i) => {
      const U = YD.UNITS[sq.unit] || {};
      return `<button class="sq-auto ${sq.auto ? 'on' : ''} ${i === sel ? 'sel' : ''}" data-auto-i="${i}"
        aria-pressed="${!!sq.auto}" title="${i + 1}부대 ${U.name} ${sq.count}명 — 눌러서 자동/수동"><b>${i + 1}부대</b> ${esc(U.name || '')}</button>`;
    }).join('');
    el.querySelectorAll('[data-auto-i]').forEach(b => {
      b.onclick = () => {
        const i = +b.dataset.autoI;
        UI.game.selectedSquad = i;
        const on = UI.game.setAuto(i);
        YJSfx.play('click');
        UI.toast(`${i + 1}부대 — ${on ? '자동 진격' : '수동 조작'}`, false);
        UI.updateSquadBar();
        UI.updateTileCard();
      };
    });
  };

  UI.onRelic = function (r) {
    if (!r || !r.site) return;
    UI.updateRelicBar();
    if (r.gain) {
      YJSfx.play('upgrade');
      UI.toast(`유적 ${r.site.name} ${r.prevOwner ? '탈환' : '점령'}! ${r.buff.name} — ${r.buff.short}`, false);
      UI.flashTile(r.x, r.y, true);
    } else {
      YJSfx.play('alarm');
      UI.toast(`유적 ${r.site.name}을(를) 빼앗겼습니다 — ${r.buff.short} 상실`, true);
    }
  };

  UI.onRelicHold = function (h) {
    if (!h || !h.team) return;
    if (h.team === 'p') {
      YJSfx.play('victory');
      UI.toast(`유적 3개 패권 — ${Math.round(h.need / 60)}분을 지키면 천하 통일!`, false);
    } else {
      YJSfx.play('alarm');
      const nm = UI.game.factionName(h.team);
      UI.toast(`${nm}이(가) 유적 3개를 지켰습니다 — ${Math.round(h.need / 60)}분 안에 하나를 빼앗으세요!`, true);
    }
  };

  UI.showRelics = function () {
    const g = UI.game;
    if (!g || !g.s) return;
    const hold = g.relicHoldState();
    const rows = g.relicList().map(r => {
      const own = r.owner ? g.factionName(r.owner) : '중립';
      const mine = r.owner === 'p';
      return `<div class="rl-row ${mine ? 'mine' : ''}">
        <span class="rl-ic">${UI.crest(r.site.crest)}</span>
        <div class="rl-b"><b>${esc(r.site.name)} <i>Lv.${r.rl}</i></b>
          <span>${esc(r.site.buff.name)} — ${esc(r.site.buff.short)}</span>
          <em>${esc(r.site.buff.desc)}</em></div>
        <span class="rl-own" style="color:${r.owner ? (g.ownerColor(r.owner) || '#c9b58e') : '#9d8a6a'}">${esc(own)}</span>
      </div>`;
    }).join('');
    const holdTip = hold.team ? `<p class="rl-hold-tip">${esc(hold.team === 'p' ? '내가' : g.factionName(hold.team) + '이(가)')} 유적 3개를 지키는 중 — ${Math.ceil(hold.left)}초 남았습니다. 하나라도 빼앗기면 처음부터 다시 셉니다.</p>` : '';
    UI.modal(`
      <h2>${ICON('crest-palace')} 유적 쟁탈전</h2>
      <p class="ms-motto">유적은 여름 중반(20분)에 열립니다. 점령하면 그 세력 전체가 고유 버프를 받고, 빠앗기면 버프도 넘어갑니다.</p>
      ${rows}
      <p class="ms-tip"><b>여름 중반(20분)</b>부터 유적을 차지해 버프와 점수를 쌓고, <b>겨울(45분)</b>에 패권전이 열립니다. 유적 3개를 동시에 점령하고 <b>${Math.round((YD.RELIC_HOLD || { player: 240 }).player / 60)}분</b>을 지키면 천하 통일 — 하나라도 빼앗기면 처음부터 다시 셉니다. 적도 같은 조건을 노리므로, 겨울에는 빼앗고 지키는 싸움이 이어집니다. 유적 1개를 <b>Lv.10</b>까지 증축해도 겨울에 승리합니다.</p>
      ${holdTip}
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  UI.updateMissionBar = function () {
    const g = UI.game, el = $('#missionBar');
    if (!el || !g || !g.s) return;
    const m = g.missionState();
    if (!m) { el.hidden = true; return; }
    el.hidden = false;
    el.classList.toggle('done', !!m.allDone);
    const ic = $('#mbIcon');
    if (ic) ic.innerHTML = m.allDone ? ICON('trophy') : ICON('crest-' + (m.crest || 'palace'));
    const title = $('#mbTitle');
    if (title) title.textContent = m.allDone ? `${m.title} 완수` : (m.current ? m.current.name : m.title);
    const goal = $('#mbGoal'), step = $('#mbStep'), fill = $('#mbFill');
    if (m.allDone) {
      if (goal) goal.textContent = '모든 임무 달성';
      if (step) step.textContent = '완수';
      if (fill) fill.style.width = '100%';
    } else if (m.current) {
      const c = m.current;
      if (goal) goal.textContent = `${num(c.value)}/${num(c.need)}`;
      if (step) step.textContent = `${m.stage + 1}단계`;
      if (fill) fill.style.width = Math.max(4, Math.min(100, (c.raw / c.need) * 100)) + '%';
    }
    el.style.setProperty('--mc', m.allDone ? '#8ef0bb' : (m.color || '#e8c86a'));
  };

  UI.bindMission = function () {
    const b = $('#missionBar');
    if (b) b.onclick = () => UI.showMissions();
    UI.updateMissionBar();
  };

  UI.showMissions = function () {
    const g = UI.game;
    const m = g && g.s ? g.missionState() : null;
    if (!m) return;
    const rows = m.stages.map((s, i) => {
      const done = s.done, cur = i === m.stage && !m.allDone;
      const pct = Math.max(0, Math.min(100, (s.raw / s.need) * 100));
      const r = (g.missionDef().stages[i] || {}).reward || {};
      const rw = [];
      if (r.food) rw.push(`식량 ${r.food}`);
      if (r.wood) rw.push(`목재 ${r.wood}`);
      if (r.iron) rw.push(`철 ${r.iron}`);
      if (r.scroll) rw.push(`두루마리 ${r.scroll}`);
      if (r.treasure) rw.push('보물');
      return `<div class="ms-row ${done ? 'done' : ''} ${cur ? 'cur' : ''}">
        <div class="ms-no">${done ? '✓' : i + 1}</div>
        <div class="ms-body">
          <div class="ms-top"><b>${esc(s.name)}</b><span class="ms-val">${num(s.value)}/${num(s.need)}</span></div>
          <div class="ms-bar"><i style="width:${done ? 100 : pct}%"></i></div>
          <div class="ms-rw"><svg class="ic" style="width:11px;height:11px;vertical-align:-1px"><use href="#ic-chest"/></svg> ${esc(rw.join(' · ') || '보상')}</div>
        </div></div>`;
    }).join('');
    UI.modal(`
      <h2>${ICON('crest-' + (m.crest || 'palace'))} ${esc(m.title)}</h2>
      <p class="ms-motto">${esc(m.motto || '')}</p>
      <div class="ms-list">${rows}</div>
      <p class="ms-tip">임무는 달성하는 순간 보상이 바로 들어옵니다. 세 단계를 모두 마치면 한 판의 목표를 완수한 것입니다.</p>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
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
    const p = UI.logParts(entry.text);
    const ic = p.icon ? `<svg class="ic ml-ic"><use href="#ic-${p.icon}"/></svg>` : '';
    const box = $('#logBox');
    if (box) {
      box.innerHTML = '';
      const d = document.createElement('div');
      d.className = entry.cls || 'sys';
      d.innerHTML = `<span class="lg-t">[${UI.game.fmtTime(entry.t)}]</span> ${ic}${esc(p.text)}`;
      box.appendChild(d);
    }

    const mini = $('#miniLog');
    const m = document.createElement('div');
    m.className = 'ml ' + (entry.cls || '');
    m.innerHTML = ic + esc(p.text);
    mini.appendChild(m);
    while (mini.children.length > 2) mini.removeChild(mini.firstChild);
    setTimeout(() => { if (m.parentNode) m.remove(); }, 5200);
  };

  /* v6 — 배너가 떠 있는 동안 토스트는 줄을 서서 기다린다 (겨울 개통 배너와 겹치던 문제) */
  UI._toastQ = [];
  UI.bannerBusy = function () {
    const ice = $('#iceBanner');
    return !!(ice && !ice.hidden);
  };
  UI.toast = function (text, bad) {
    const t = $('#toast');
    if (!t) return;
    if (UI.bannerBusy()) { UI._toastQ.push([text, bad]); if (UI._toastQ.length > 4) UI._toastQ.shift(); return; }
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(UI._toastTimer);
    UI._toastTimer = setTimeout(() => { t.hidden = true; }, 1700);
  };
  UI.flushToasts = function () {
    if (UI.bannerBusy() || !UI._toastQ.length) return;
    const q = UI._toastQ;
    UI._toastQ = [];
    UI.toast(q[q.length - 1][0], q[q.length - 1][1]);
  };

  /* ================= v2 · 효과음 토글 ================= */
  UI.syncSound = function () {
    const b = $('#btnSound');
    if (!b) return;
    const m = YJSfx.isMuted();
    b.innerHTML = ICON(m ? 'mute' : 'sound');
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

  /* ================= v3 · 계절 스킨 · 영웅 스킬 컷인 ================= */
  UI.setSeasonSkin = function (id) {
    const sid = id || (UI.game && UI.game.s ? UI.game.season().id : 'spring');
    if (document.body.dataset.season !== sid) document.body.dataset.season = sid;
  };
  UI.cutin = function (heroId, skillName, color) {
    const el = $('#skillCutin');
    if (!el) return;
    const H = heroId ? YD.HEROES.find(h => h.id === heroId) : null;
    const p = $('#scPortrait'), nm = $('#scName'), sk = $('#scSkill');
    if (p) { p.src = H ? H.portrait : 'assets/portraits/liubei.webp'; p.alt = H ? H.name : '영웅'; }
    if (nm) nm.textContent = H ? H.name : '아군 영웅';
    if (sk) sk.textContent = skillName || (H ? H.active.name : '필살');
    el.style.setProperty('--cut', color || '#e8c86a');
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    YJSfx.play('skill');
    clearTimeout(UI._cutT);
    UI._cutT = setTimeout(() => { el.hidden = true; el.classList.remove('show'); }, 1400);
  };

  /* ================= v5 · 겨울 빙판길 개통 안내 ================= */
  UI.onSeason = function (sn) {
    const el = $('#iceBanner');
    if (!el) return;
    if (!sn || sn.id !== 'winter') { el.hidden = true; UI.flushToasts(); return; }
    UI.iceOpenAt = UI.game && UI.game.s ? UI.game.s.clock : 0;
    const ice = UI.game.s.tiles.map((t, i) => ({ t, x: i % 21, y: Math.floor(i / 21) })).filter(o => UI.game.isIceTile(o.t));
    const txt = $('#iceText');
    if (txt) txt.textContent = `강과 협곡이 얼었습니다 — 빙판길 ${ice.length}칸 개통 · 유적 패권전 개막`;
    el.hidden = false;
    // 배너가 뜨는 순간 떠 있던 토스트는 접어 두었다가 배너가 닫힐 때 다시 보여준다
    const cur = $('#toast');
    if (cur && !cur.hidden) {
      UI._toastQ.push([cur.textContent, cur.classList.contains('bad')]);
      cur.hidden = true;
      clearTimeout(UI._toastTimer);
    }
    clearTimeout(UI._iceT);
    UI._iceT = setTimeout(() => { el.hidden = true; UI.flushToasts(); }, 8200);
    // v7 — 겨울 = 유적 패권전. 승리 조건이 지금 열렸음을 알린다
    UI._toastQ.push(['유적 패권전 개막 — 3개를 4분 지키면 천하 통일!', false]);
    if (ice.length) {
      const mx = ice.reduce((a, o) => a + o.x, 0) / ice.length;
      const my = ice.reduce((a, o) => a + o.y, 0) / ice.length;
      UI.focus(mx + 0.5, my + 0.5);
    }
    YJSfx.play('event');
  };
  UI.bindIce = function () {
    const go = $('#iceGo');
    if (go) go.onclick = () => {
      const ice = UI.game.s.tiles.map((t, i) => ({ t, x: i % 21, y: Math.floor(i / 21) })).filter(o => UI.game.isIceTile(o.t));
      if (ice.length) {
        const mx = ice.reduce((a, o) => a + o.x, 0) / ice.length;
        const my = ice.reduce((a, o) => a + o.y, 0) / ice.length;
        UI.focus(mx + 0.5, my + 0.5);
        UI.toast('빙판길 위의 타일을 탭해 건너편으로 진격하세요', false);
      }
      $('#iceBanner').hidden = true;
      YJSfx.play('click');
      UI.flushToasts();
    };
    const cl = $('#iceClose');
    if (cl) cl.onclick = () => { $('#iceBanner').hidden = true; UI.flushToasts(); };
  };

  /* ================= v4 · 군주 책략 ================= */
  UI.bindStrategy = function () {
    const b = $('#bcStrat');
    if (b) b.onclick = () => UI.useStrategy();
    const sw = $('#bcStratSwitch');
    if (sw) sw.onclick = () => UI.cycleStrategy();
    const au = $('#bcAuto');
    if (au) au.onclick = () => UI.toggleAutoStrategy();
    UI.updateStrategyBtn();
  };
  /* v10 · 군주 책략 자동/수동 1탭 토글 (세이브 유지) */
  UI.toggleAutoStrategy = function () {
    if (!UI.game || !UI.game.s) return;
    const on = UI.game.setAutoStrategy();
    UI.updateAutoStrategyBtn();
    YJSfx.play('click');
    UI.toast(on ? '군주 책략 자동 발동 — 켜짐' : '군주 책략 자동 꺼짐 — 직접 누르세요', false);
  };
  /* v11 · 전투 팝업 간소화 1탭 토글 (세이브 유지) */
  UI.toggleQuietBattle = function () {
    if (!UI.game || !UI.game.s) return;
    const on = UI.game.setQuietBattle();
    YJSfx.play('click');
    UI.toast(on ? '전투 팝업 간소화 — 일반 교전은 지도에서만' : '간소화 꺼짐 — 모든 전투를 크게 엽니다', false);
    UI.updateBattleMini();
  };
  UI.updateAutoStrategyBtn = function () {
    const el = $('#bcAuto');
    if (!el) return;
    const on = !!(UI.game && UI.game.s && UI.game.s.autoStrategy);
    if (el.dataset.on === (on ? '1' : '0')) return;
    el.dataset.on = on ? '1' : '0';
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.textContent = on ? '자동' : '수동';
    el.title = on ? '군주 책략 자동 발동 중 — 누르면 직접 조절(수동)' : '군주 책략 수동 — 누르면 자동 발동';
  };
  UI.currentStrategy = function () {
    const list = UI.strategies();
    const id = UI.game && UI.game.s ? (UI.game.s.strategy || list[0].id) : list[0].id;
    return list.find(s => s.id === id) || UI.game.strategyList()[0] || YD.STRATEGIES[0];
  };
  UI.strategies = function () {
    if (UI.game && UI.game.s && UI.game.strategyList) return UI.game.strategyList();
    return YD.STRATEGIES.filter(s => s.common);
  };
  UI.cycleStrategy = function () {
    if (!UI.game || !UI.game.s) return;
    const list = UI.strategies();
    const cur = list.findIndex(s => s.id === (UI.game.s.strategy || list[0].id));
    const next = list[(cur + 1) % list.length];
    UI.game.s.strategy = next.id;
    YJSfx.play('click');
    UI.toast(`${next.name} — ${next.desc}`, false);
    UI.updateStrategyBtn();
  };
  UI.useStrategy = function () {
    if (!UI.game || !UI.game.s) return;
    const S = UI.currentStrategy();
    const ok = UI.game.useStrategy(S.id);
    if (ok) {
      YJSfx.play('skill');
      const b = UI.game.s.activeBattle;
      if (b) UI.fx.push({ k: 'text', x: b.x, y: b.y, t: 0, life: 1.5, text: `군주 책략 · ${S.name}!`, color: S.color || '#ffd166' });
    }
    UI.updateStrategyBtn();
  };
  UI.updateStrategyBtn = function () {
    const btn = $('#bcStrat');
    if (!btn) return;
    const S = UI.currentStrategy();
    const use = $('#bcStratUse');
    if (use) use.setAttribute('href', '#ic-' + S.id);
    const nm = $('#bcStratName');
    if (nm) nm.textContent = S.name;
    btn.style.setProperty('--strat', S.color || '#ffd166');
    btn.classList.toggle('own', !!(S.fac && UI.game && UI.game.s && S.fac === (UI.game.factionBonus().id || '')));
    btn.title = `${S.name} — ${S.desc}${S.tip ? ' · ' + S.tip : ''} (${YD.STRATEGY_CD}초 쿨타임)`;
    const b = UI.game && UI.game.s ? UI.game.s.activeBattle : null;
    UI.updateAutoStrategyBtn();
    const cd = $('#bcStratCd'), bar = $('#bcStratBar');
    if (!b) {
      btn.disabled = true; btn.classList.remove('ready');
      if (cd) cd.textContent = '';
      if (bar) bar.style.width = '0%';
      return;
    }
    const chk = UI.game.canUseStrategy ? UI.game.canUseStrategy(S.id) : { ok: !b.done, state: 'ready', left: 0 };
    // v5 — 적이 이미 전멸한 순간/전투 종료 후에는 누를 수 없게 막아 0피해 누수를 없앤다
    btn.disabled = !chk.ok;
    btn.classList.toggle('ready', chk.state === 'ready');
    btn.classList.toggle('usedup', chk.state === 'dead' || chk.state === 'over');
    if (cd) cd.textContent = chk.state === 'dead' ? '적 전멸' : chk.state === 'over' ? '종료' : (chk.left && chk.left > 0.05 ? chk.left.toFixed(1) + 's' : 'READY');
    if (bar) bar.style.width = chk.state === 'ready' ? '100%' : chk.state === 'cd' ? Math.min(100, (1 - (chk.left || 0) / (YD.STRATEGY_CD || 9)) * 100) + '%' : '0%';
  };
  UI.onStrategy = function (s) {
    /* v10 — 자동 발동도 화면에서 자연스럽게 보이도록: 지도 위 문구 + 효과음 (수동은 버튼 쪽에서 이미 안내) */
    if (s && s.auto) {
      YJSfx.play('skill');
      const b = UI.game && UI.game.s ? UI.game.s.activeBattle : null;
      if (b && b.x != null) UI.fx.push({ k: 'text', x: b.x, y: b.y, t: 0, life: 1.5, text: `자동 책략 · ${s.name}!`, color: s.color || '#ffd166' });
      UI.toast(`자동 책략 · ${s.name} 발동`, false);
    } else {
      UI.toast(`군주 책략 · ${s.name} 발동!`, false);
    }
    UI.updateStrategyBtn();
  };

  /* ================= v4 · 적 장수 생포 · 등용 ================= */
  UI.onCaptureOffer = function (pc) {
    if (!pc) return;
    UI._capPause = UI.game.s.paused;
    UI.game.s.paused = true;
    UI.showCaptureModal(pc);
    YJSfx.play('event');
  };
  UI.showCaptureModal = function (pc) {
    const h = YD.HEROES.find(x => x.id === pc.heroId);
    if (!h) return;
    UI._captureOpen = true;
    const U = YD.UNITS[h.unit] || {};
    const reward = pc.elite ? { food: YD.CAPTURE.eliteFood, iron: YD.CAPTURE.eliteIron } : { food: YD.CAPTURE.food, iron: YD.CAPTURE.iron };
    UI.modal(`<div class="cap-kicker">${ICON('swords')} 적 장수 생포</div>
      <h2 class="cap-title">${esc(h.name)} <span class="tag rar-${h.rarity}">${YD.rarityName(h.rarity)} ${YD.rarityLabel(h.rarity)}</span></h2>
      <div class="cap-hero">
        <img src="${h.portrait}" alt="${esc(h.name)}">
        <div class="cap-info">
          <p class="cap-title2">${esc(h.title)} · ${esc(pc.factionName)}</p>
          <p>추천 ${esc(U.name || '')} · ${esc(h.passive.desc)}</p>
          <p class="cap-active">분노 — ${esc(h.active.name)}: ${esc(h.active.desc)}</p>
          <p class="cap-lore">${esc(h.lore || '')}</p>
        </div>
      </div>
      <p class="cap-desc">항복한 장수를 어떻게 하시겠습니까? <b>등용</b>하면 내 영웅으로 합류해 빈 부대에 자동 배치됩니다.</p>
      <div class="modal-btns cap-btns">
        <button class="btn btn-ghost" id="capExile">추방 (+식량 ${reward.food} · 철 ${reward.iron})</button>
        <button class="btn btn-primary" id="capRecruit">등용하기</button>
      </div>`);
    const r = $('#capRecruit'), e = $('#capExile');
    if (r) r.onclick = () => UI.resolveCapture(true);
    if (e) e.onclick = () => UI.resolveCapture(false);
  };
  UI.resolveCapture = function (recruit) {
    UI._captureOpen = false;
    UI.closeModal(true);
    const res = UI.game.resolveCapture(recruit);
    if (UI.game.s && !UI.game.s.over) UI.game.s.paused = !!UI._capPause;
    if (res) {
      if (recruit) {
        YJSfx.play('victory');
        UI.toast(`${res.hero.name} 등용 완료!`, false);
      } else {
        YJSfx.play('upgrade');
        UI.toast(`${res.hero.name} 추방 — 식량 +${res.reward.food} · 철 +${res.reward.iron}`, false);
      }
      if (UI.tab === 'hero' || UI.tab === 'army') UI.renderPanel();
    }
    UI.refreshHUD(true);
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

  /* ================= v12 · 본진 위기 경보 ================= */
  UI.updateBaseAlert = function () {
    const g = UI.game, el = $('#baseAlert');
    if (!el || !g || !g.s) return;
    const t = g.baseThreat ? g.baseThreat() : null;
    const wrap = $('#mapWrap');
    if (!t || !t.threat) {
      if (!el.hidden) el.hidden = true;
      el.classList.remove('on');
      if (wrap) wrap.classList.remove('crisis-on');
      el.dataset.txt = '';
      return;
    }
    const txt = t.battle
      ? `${t.aiName} 본진 교전 중`
      : `${t.aiName} 군세 본진 ${t.dist}칸 앞 · ${(t.left || 0).toFixed(1)}초`;
    if (el.dataset.txt !== txt) {
      el.dataset.txt = txt;
      const te = $('#baText');
      if (te) te.textContent = txt;
    }
    el.hidden = false;
    el.classList.add('on');
    if (wrap) wrap.classList.add('crisis-on');
    if (!UI._baseSfxAt || performance.now() - UI._baseSfxAt > 6500) {
      UI._baseSfxAt = performance.now();
      YJSfx.play('alarm');
    }
  };

  /* ================= v2 · 돌발 이벤트 보상 ================= */
  UI.onEventDone = function (r) {
    const gains = r.gained || [];
    const txt = gains.map(x => x.text).join(' · ') || '보상 없음';
    YJSfx.play('event');
    UI.toast(`${r.name || '돌발 이벤트'} 완료 — ${txt}`, false);
    if (gains.some(x => x.kind === 'treasure' || x.kind === 'hero')) UI.showRewardModal(r);
  };
  UI.showRewardModal = function (r) {
    const gains = r.gained || [];
    UI.modal(`<h2>${ICON('star')} ${esc(r.name || '돌발 이벤트')} 완료!</h2>
      <p>(${r.x},${r.y})의 이벤트를 해결했습니다.</p>
      <ul>${gains.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">확인</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  /* ================= v5 · 바텀 시트 ================= */
  const TAB_NAMES = { domestic: '내정', army: '부대', hero: '영웅', treasure: '보물', smithy: '대장간' };
  UI.drawerOpen = false;
  UI.openDrawer = function (tab) {
    if (tab) UI.tab = tab;
    $$('#tabs .tab').forEach(x => x.classList.toggle('active', x.dataset.tab === UI.tab));
    const t = $('#drawerTitle');
    if (t) t.textContent = TAB_NAMES[UI.tab] || '';
    UI.drawerOpen = true;
    const p = $('#panel'); if (p) p.classList.add('open');
    UI.renderPanel();
  };
  UI.closeDrawer = function () {
    UI.drawerOpen = false;
    const p = $('#panel'); if (p) p.classList.remove('open');
  };
  UI.toggleTab = function (tab) {
    if (UI.drawerOpen && UI.tab === tab) { UI.closeDrawer(); return; }
    UI.openDrawer(tab);
    YJSfx.play('click');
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
    const BICON = { capital: 'castle', barracks: 'swords', smithy: 'hammer' };
    const can = g.canUpgrade(key);
    const nextLv = b.lv + 1;
    const cost = def.cost(nextLv);
    const max = key === 'capital' ? def.max : Math.min(def.max, g.s.buildings.capital.lv + (key === 'smithy' ? 1 : 0));
    const costHtml = Object.keys(cost).filter(k => cost[k] > 0).map(k => {
      const short = (g.s.res[k] || 0) < cost[k];
      return `<span class="${short ? 'lack' : ''}">${g.label(k)} ${cost[k]}</span>`;
    }).join('');
    /* v12 — 다음 레벨이 뭘 해주는지 수치로: "생산 +0% → +4%" / "부대·상한 1개·12명 → 2개·20명" */
    const nowE = UI.buildingEffect(key, b.lv), nextE = UI.buildingEffect(key, nextLv);
    const effHtml = b.lv >= max
      ? `<div class="be">${nowE.label} <b>${nowE.value}</b>${nowE.unlock ? ` · <b class="nx">${nowE.unlock}</b>` : ''}</div>`
      : `<div class="be">Lv.${nextLv} 효과 — ${nextE.label} <b>${nowE.value}</b> <i>→</i> <b class="nx">${nextE.value}</b>${nextE.unlock ? ` · <b class="nx">${nextE.unlock}</b>` : ''}</div>`;
    return `<div class="card">
      <div class="card-head">${BICON[key] ? ICON(BICON[key]) : ICON('castle')} <b>${def.name}</b><span class="lv">Lv.${b.lv}${b.lv >= max ? ' · MAX' : ''}</span></div>
      <div class="card-desc">${def.desc}</div>
      ${effHtml}
      ${b.up ? `<div class="hint">증축 중… Lv.${b.up.to} (${Math.max(0, b.up.dur - b.up.t).toFixed(1)}초)</div>
        <div class="bar"><i style="width:${Math.min(100, b.up.t / b.up.dur * 100)}%"></i></div>`
        : `<div class="cost">${b.lv >= max ? '<span>최대 레벨</span>' : costHtml}</div>
           <button class="btn btn-primary btn-sm btn-block" id="btnUp-${key}" ${can.ok ? '' : 'disabled'}>${b.lv >= max ? '완성' : `${ICON('plus')} Lv.${nextLv} 증축`}</button>`}
    </div>`;
  };

  /* v12 — 건물 레벨별 효과 수치 {label, value, unlock} */
  UI.buildingEffect = function (key, lv) {
    const g = UI.game;
    lv = Math.max(1, lv | 0);
    if (key === 'capital') return { label: '생산', value: `+${4 * (lv - 1)}%`, unlock: '' };
    if (key === 'barracks') {
      const slots = g.squadSlotsAt ? g.squadSlotsAt(lv) : 1;
      const mx = g.squadMaxAt ? g.squadMaxAt(lv) : 12;
      const units = YD.UNIT_ORDER.map(id => YD.UNITS[id]).filter(u => u.unlock && u.unlock.barracks === lv).map(u => u.name);
      const prev = g.squadMaxAt ? g.squadMaxAt(lv - 1) : mx;
      const unlock = units.length ? `${units.join('/')} 해금` : '';
      return { label: '부대·상한', value: `${slots}개 · ${mx}명`, unlock, delta: mx - prev };
    }
    if (key === 'smithy') return { label: '장비·제련', value: `${Math.min(3, 1 + Math.floor((lv - 1) / 3))}개 · +${lv * 2}%`, unlock: '' };
    return { label: '', value: '', unlock: '' };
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
      <div class="card-head">${ICON('flag')} <b>요새</b><span class="lv">${forts} / 3</span></div>
      <div class="card-desc">맵당 최대 3개. 원거리 출진 거점 (행군 -50%).</div>
      <div class="cost"><span>목재 90</span><span>철 55</span></div>
      <div class="hint">점령한 땅을 탭하고 [요새] 버튼을 누르세요.</div>
    </div>
    <div class="card">
      <div class="card-head">${ICON('star')} <b>세력 현황</b></div>
      <div class="cost"><span>영지 ${myTiles}칸</span><span>유적 ${ruins.length}개</span><span>${g.season().name}</span></div>
      <div class="hint">생산 ${ICON('food')}${prod.food.toFixed(1)} / ${ICON('wood')}${prod.wood.toFixed(1)} / ${ICON('iron')}${prod.iron.toFixed(1)} / ${ICON('scroll')}${prod.scroll.toFixed(2)} (초당)</div>
      <div class="hint">승리: 유적 Lv.10 · 유적 3개 · 적 본진 전멸 · 겨울 결산 1위</div>
    </div>`;
  };

  UI.tplArmy = function () {
    const g = UI.game, s = g.s;
    const max = g.squadMax();
    const slots = g.squadSlots();
    const refillAll = s.autoRefill !== false;
    let html = `<div class="hint">부대 ${s.squads.length}/${slots} · 병사 상한 ${max}명 · 병영 Lv.${s.buildings.barracks.lv}</div>`;
    /* v12 — 자동 보충 전체 토글 + 규칙 한 줄 */
    html += `<div class="refill-all ${refillAll ? 'on' : ''}">
      <button class="btn btn-mini ${refillAll ? 'on' : ''}" data-act="refillall" aria-pressed="${refillAll}" title="자동 진격 부대가 병력 60% 이하로 줄면 스스로 보충합니다">${refillAll ? ICON('shield') + ' 자동 보충 ON' : ICON('shield') + ' 자동 보충 OFF'}</button>
      <span>자동 진격 부대가 대기 중에 병력 ${Math.round((YD.AUTO && YD.AUTO.refillAt || 0.6) * 100)}% 이하로 줄면 스스로 다시 채웁니다.</span>
    </div>`;
    s.squads.forEach((sq, i) => {
      const U = YD.UNITS[sq.unit], H = sq.hero ? YD.HEROES.find(h => h.id === sq.hero) : null;
      const marchLeft = sq.march ? Math.max(0, sq.march.dur - sq.march.t) : 0;
      const img = H ? `<img src="${H.portrait}" alt="${esc(H.name)}">` : `<div class="ph">${UI.unitIcon(sq.unit)}</div>`;
      const gears = Object.values(sq.gear || {}).map(gr => `<span class="gear-chip">${UI.affixIcon(YD.affixById(gr.affix))} ${esc(g.equipText(gr))}</span>`).join('') || '<span class="gear-chip">장비 없음</span>';
      const heroChip = H
        ? `<div class="sq-hero"><img src="${H.portrait}" alt="${esc(H.name)}"> ${esc(H.name)} 빙의 중 · ${esc(H.active.name)}<span class="deploy" data-act="unhero" data-i="${i}" title="영웅 빼기">해제</span></div>`
        : `<div class="sq-hero empty">영웅 미배치<span class="deploy" data-act="pickhero" data-i="${i}" title="영웅 배치">영웅 배치</span></div>`;
      const friends = s.squads.filter((o, j) => j !== i && o.unit === sq.unit && o.state === 'idle' && !o.march && sq.state === 'idle' && !sq.march);
      const mergeBtn = friends.length
        ? `<button class="btn btn-mini" data-act="merge" data-i="${i}" title="같은 병종 부대를 하나로 합칩니다">${ICON('link')} 합류 ${friends[0].count}명</button>` : '';
      html += `<div class="sq-card ${UI.game.activeSquad() === sq ? 'sel' : ''}" id="sqcard-${i}">
        <div class="sq-top">
          <div class="sq-ava" id="sqsel-${i}" title="이 부대 선택">${img}</div>
          <div class="sq-info">
            <b>${UI.unitIcon(U.id)} ${U.name} 부대 ${sq.count}명</b>
            <span>Lv.${sq.level} · ${H ? H.name : '영웅 없음'} · ${sq.march ? `행군 ${marchLeft.toFixed(1)}초` : (g.squadAt(sq.x, sq.y) === sq ? `주둔 (${sq.x},${sq.y})` : '대기')}</span>
          </div>
          <button class="btn btn-mini" data-act="selsq" data-i="${i}">${UI.game.activeSquad() === sq ? '선택됨' : '선택'}</button>
        </div>
        <div class="bar"><i style="width:${Math.min(100, (sq.hp != null ? sq.hp / (sq.count * g.hpPer(sq)) : 1) * 100)}%"></i></div>
        ${heroChip}
        <div class="gear-line">${gears}</div>
        <div class="sq-btns">
          <button class="btn btn-mini auto-btn ${sq.auto ? 'on' : ''}" data-act="autosq" data-i="${i}" title="자동 진격: 이길 만한 인접 땅을 스스로 칩니다">${sq.auto ? ICON('bolt') + ' 자동 진격' : ICON('pause') + ' 수동'}</button>
          <button class="btn btn-mini refill-btn ${g.refillOn(sq) ? 'on' : ''}" data-act="refillsq" data-i="${i}" aria-pressed="${g.refillOn(sq)}" title="자동 보충: 이 부대가 병력 60% 이하로 줄면 스스로 병사를 채웁니다">${g.refillOn(sq) ? ICON('shield') + ' 자동 보충' : ICON('shield') + ' 보충 끔'}</button>
          <button class="btn btn-mini" data-act="addsq" data-i="${i}">+5명 모집</button>
          <button class="btn btn-mini" data-act="upsq" data-i="${i}">병사 Lv.${sq.level + 1}</button>
          <button class="btn btn-mini" data-act="gearsq" data-i="${i}">${ICON('hammer')} 대장간</button>
          ${mergeBtn}
        </div>
      </div>`;
    });

    html += `<div class="hint" style="margin-top:7px">새 부대 모집 (병영 Lv.3/5/7에서 부대 수 +1)</div>`;
    g.unlockedUnits().forEach((U, i) => {
      const cost = Object.keys(U.cost).map(k => `${g.label(k)} ${Math.round(U.cost[k] * 10 * (g.season().recruitMult || 1))}`).join(' · ');
      html += `<div class="card">
        <div class="card-head">${UI.unitIcon(U.id)} <b>${U.name}</b><span class="lv">${U.role}</span></div>
        <div class="card-desc">${U.desc}</div>
        <div class="cost"><span>10명</span><span>${cost}</span></div>
        <button class="btn btn-ghost btn-sm btn-block" data-act="recruit" data-unit="${U.id}" id="btnRecruit-${U.id}">${UI.unitIcon(U.id)} ${U.name} 부대 모집</button>
      </div>`;
    });
    const locked = YD.unitList().filter(u => !YD.unitUnlocked(u, s.buildings.barracks.lv));
    locked.forEach(U => {
      html += `<div class="card" style="opacity:.55"><div class="card-head">${UI.unitIcon(U.id)} <b>${U.name}</b><span class="lv">병영 Lv.${U.unlock.barracks}</span></div><div class="card-desc">${U.desc}</div></div>`;
    });
    return html;
  };

  /* ================= v9 · 영웅 탭 (세력 × 24명 · R/SR/LR) ================= */
  UI.heroFac = null;   // 세력 필터 (null = 내 세력)
  UI.heroFacList = () => YD.FACTIONS.map(f => ({
    key: (f.bonus && f.bonus.id) || f.id, name: f.faction, color: f.color, crest: f.crest, player: !!f.player,
  }));
  UI.facKeyOf = fid => {
    const f = YD.FACTIONS.find(x => x.id === fid || (x.bonus && x.bonus.id) === fid || x.aiId === fid);
    return (f && f.bonus && f.bonus.id) || fid || 'shu';
  };
  UI.rarityTag = h => `<span class="tag rar-${h.rarity}">${YD.rarityName(h.rarity)} ${YD.rarityLabel(h.rarity)}</span>`;
  /* v13 · 카드에서 한눈에 읽히는 병과 이름 (방패병 → 방패) */
  const UNIT_SHORT = { shield: '방패', spear: '창병', bow: '궁병', cavalry: '기병' };
  UI.unitShort = id => UNIT_SHORT[id] || ((YD.UNITS[id] || {}).name || '');
  /* v13 · 병과 색 배지 — 아이콘 + 글자 (카드 하단 별도 행) */
  UI.unitBadgeHTML = (id, cls) => {
    const U = YD.UNITS[id]; if (!U) return '';
    return `<div class="hu${cls ? ' ' + cls : ''}" style="--uc:${U.color || '#8d8d8d'}" title="${esc(U.name)} · ${esc(U.role || '')}">${UI.unitIcon(U.id)}<span>${esc(UI.unitShort(U.id))}</span></div>`;
  };
  UI.heroPortraitHTML = (h, cls) => h
    ? `<img class="${cls || ''}" src="${h.portrait}" alt="${esc(h.name)}" loading="lazy">` : '';

  UI.tplHero = function () {
    const g = UI.game, s = g.s;
    const cost = g.heroRecruitCost();
    const info = g.heroPoolInfo();
    const myKey = g.factionKey();
    const curKey = UI.heroFac || myKey;
    const facs = UI.heroFacList();
    const curFac = facs.find(f => f.key === curKey) || facs[0];
    const ownedN = s.heroesOwned.filter(id => YD.heroById(id)).length;
    let html = `<div class="card">
      <div class="card-head">${ICON('helm')} <b>영웅 모집</b><span class="lv">보유 ${ownedN} / ${YD.HEROES.length}</span></div>
      <div class="card-desc">시작 영웅은 세력 <b>레어 R 8인</b> 중 1인. 모집에는 <b class="rar-sr">슈퍼레어 SR</b> 75% · <b class="rar-legend">레전드 LR</b> 25%로만 나옵니다.</div>
      <div class="hint">${info.cross ? '내 세력 SR/LR을 모두 모았습니다 — 다른 세력에서 모집합니다.' : `이번 풀 · ${esc(curFac.name)} SR/LR <b>${info.own}명</b> 남음`} · SR ${info.sr} · LR ${info.lr}</div>
      <div class="cost"><span class="${s.res.scroll < cost.scroll ? 'lack' : ''}">${ICON('scroll')} ${cost.scroll}</span><span class="${s.res.food < cost.food ? 'lack' : ''}">${ICON('food')} ${cost.food}</span></div>
      <button class="btn btn-primary btn-sm btn-block" id="btnRecruitHero" ${info.total ? '' : 'disabled'}>${info.total ? ICON('star') + ' 영웅 모집 (SR · LR)' : '120명 전원 보유'}</button>
    </div>`;

    /* 세력 필터 — 내 세력이 기본 */
    html += `<div class="hero-facs">` + facs.map(f => {
      const own = YD.heroesOf(f.key).filter(h => s.heroesOwned.includes(h.id)).length;
      const n = YD.heroesOf(f.key).length;
      return `<button class="hf ${f.key === curKey ? 'sel' : ''}" data-act="herofac" data-fac="${f.key}" style="--fc:${f.color}">
        <b>${esc(f.name)}</b><span>${own}/${n}</span></button>`;
    }).join('') + `</div>`;

    if (UI.heroSel) {
      const h = YD.heroById(UI.heroSel);
      if (h) {
        const U = YD.UNITS[h.unit];
        const owned = s.heroesOwned.includes(h.id);
        const at = s.squads.findIndex(sq => sq.hero === h.id);
        html += `<div class="hero-detail rar-b-${h.rarity}">
          <div class="hd-top">
            ${UI.heroPortraitHTML(h)}
            <div class="hd-info">
              <b>${esc(h.name)}</b> ${UI.rarityTag(h)} ${owned ? '' : '<span class="tag off">미보유</span>'}
              <p>${esc(h.title)} · ${esc((facs.find(f => f.key === h.faction) || {}).name || '')} · 추천 ${UI.unitIcon(U.id)} ${U.name}</p>
              <p>수동: ${esc(h.passive.desc)}</p>
              <p>분노: ${esc(h.active.name)} — ${esc(h.active.desc)}</p>
              ${owned && at >= 0 ? `<p style="color:var(--gold)">${esc(YD.UNITS[s.squads[at].unit].name)} 부대 ${at + 1} 빙의 중</p>` : ''}
            </div>
          </div>
        </div>`;
      }
    }

    const list = YD.heroesOf(curKey);
    html += `<div class="hero-grid">`;
    list.forEach(h => {
      const owned = s.heroesOwned.includes(h.id);
      const U = YD.UNITS[h.unit];
      const at = s.squads.findIndex(sq => sq.hero === h.id);
      if (!owned) {
        html += `<div class="hero-tile empty ${UI.heroSel === h.id ? 'sel' : ''}" data-act="hero" data-id="${h.id}">
          <span class="rar rar-${h.rarity}">${YD.rarityLabel(h.rarity)}</span>
          ${UI.heroPortraitHTML(h)}
          <span class="assign off">미보유</span>
          <div class="hn">${esc(h.name)}</div>
          ${UI.unitBadgeHTML(U.id, 'off')}
        </div>`;
      } else {
        /* v13 — 배지는 초상화 우상단, 병과는 이름 아래 별도 행 (이름·병과를 덮지 않는다) */
        const sq = at >= 0 ? s.squads[at] : null;
        const badge = sq
          ? `<span class="assign" title="${esc(YD.UNITS[sq.unit].name)} 부대 ${at + 1} · 빙의 중">${at + 1}부대</span>`
          : `<span class="assign no" title="부대에 배치되지 않음">미배치</span>`;
        html += `<div class="hero-tile owned ${UI.heroSel === h.id ? 'sel' : ''}" data-act="hero" data-id="${h.id}">
          <span class="rar rar-${h.rarity}">${YD.rarityLabel(h.rarity)}</span>
          ${UI.heroPortraitHTML(h)}
          ${badge}
          <div class="hn">${esc(h.name)}</div>
          ${UI.unitBadgeHTML(U.id)}
        </div>`;
      }
    });
    html += `</div>`;

    if (UI.heroSel && s.heroesOwned.includes(UI.heroSel)) {
      const sqs = s.squads.map((sq, i) => `<option value="${i}">${YD.UNITS[sq.unit].name} 부대 ${i + 1} (${sq.count}명)</option>`).join('');
      const quick = s.squads.map((sq, i) => `<button class="btn btn-mini" data-act="heroTo" data-id="${UI.heroSel}" data-i="${i}">${UI.unitIcon(sq.unit)} 부대 ${i + 1}에 배치</button>`).join('');
      html += `<div class="card" style="margin-top:6px">
        <div class="card-head">${ICON('helm')} 어느 부대에 배치할까요?</div>
        <div class="hero-quick">${quick}</div>
        <div class="row" style="margin-top:4px"><select id="heroAssign" class="grow" style="background:#1a1208;color:#f2e9d8;border:1px solid #6d5228;border-radius:4px;padding:4px">${sqs}</select>
        <button class="btn btn-primary btn-sm" id="btnAssignHero">빙의</button></div>
      </div>`;
    }
    return html;
  };

  UI.treasureBuffs = function (g) {
    const s = g.s;
    const sum = {};
    s.treasuresActive.forEach(id => {
      const t = YD.TREASURES.find(x => x.id === id);
      if (!t || !t.effect) return;
      const k = t.effect.type + (t.effect.resource ? ':' + t.effect.resource : '');
      sum[k] = (sum[k] || 0) + (t.effect.value || 0);
    });
    const LBL = {
      prodMult: '생산 +', pointsMult: '점수 +', marchSpeed: '행군 속도 +', craftDiscount: '제련 비용 -',
      rageSpeed: '분노 충전 +', winterFood: '겨울 식량 -', regen: '체력 재생 +', dmgReduce: '받는 피해 -',
      atkMult: '공격력 +',
    };
    const RES = { food: 'food', wood: 'wood', iron: 'iron', scroll: 'scroll' };
    return Object.keys(sum).map(k => {
      const [type, res] = k.split(':');
      const pct = Math.round(sum[k] * 100);
      const label = LBL[type] || type;
      return `${RES[res] || ''}${label}${pct}%`;
    });
  };
  UI.tplTreasure = function () {
    const g = UI.game, s = g.s;
    const slots = [];
    for (let i = 0; i < YD.TREASURE_SLOTS; i++) {
      const id = s.treasuresActive[i];
      const t = id ? YD.TREASURES.find(x => x.id === id) : null;
      slots.push(`<div class="tre-slot ${t ? 'on' : 'empty'}" data-act="slot" data-slot="${i}" title="${t ? esc(t.name + ' — ' + t.desc) : '빈 슬롯 — 보유 보물을 장착'}">
        <span class="tsi">${t ? UI.treasureIcon(t) : '＋'}</span><span class="tsn">${t ? esc(t.name) : '빈 슬롯'}</span></div>`);
    }
    const buffs = UI.treasureBuffs(g);
    let html = `<div class="card">
      <div class="card-head">${ICON('chest')} <b>세력 보물함</b><span class="lv">${s.treasuresActive.length} / ${YD.TREASURE_SLOTS}</span></div>
      <div class="tre-slots">${slots.join('')}</div>
      <div class="buff-sum">${buffs.length ? '적용 중 · <b>' + esc(buffs.join(' · ')) + '</b>' : '장착된 보물이 없습니다 — 아래 보유 보물을 탭하세요.'}</div>
      <button class="btn btn-ghost btn-sm btn-block" id="btnExplore" style="margin-top:5px">${ICON('search')} 유적 탐색 (${ICON('scroll')} ${g.exploreCost().scroll})</button>
    </div>`;
    html += `<div class="tre-grid">`;
    YD.TREASURES.forEach(t => {
      const owned = s.treasuresOwned.includes(t.id);
      const on = s.treasuresActive.includes(t.id);
      html += `<div class="tre ${on ? 'on' : ''} ${owned ? '' : 'off'}" data-act="tre" data-id="${t.id}" title="${esc(t.desc)}">
        <span class="ti">${UI.treasureIcon(t)}</span>
        <div style="min-width:0"><div class="tn">${esc(t.name)} ${on ? '<span class="eq">장착</span>' : ''}</div><div class="td">${owned ? esc(t.desc) : '미보유 · ' + (t.source === 'ruin' ? '유적 점령' : t.source === 'explore' ? '탐색' : '업적')}</div></div>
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
    const U = YD.UNITS[sq.unit];
    const cost = g.craftCost(), rcost = g.rerollCost();
    // v8 · 부대 선택 칩 — 대장간 안에서 어느 부대 장비를 제련하는지 바로 바꾼다.
    const chips = s.squads.map((x, i) => {
      const xu = YD.UNITS[x.unit];
      const n = Object.values(x.gear || {}).filter(Boolean).length;
      return `<button class="sq-chip ${x === sq ? 'sel' : ''}" data-act="selsq" data-i="${i}" aria-pressed="${x === sq}">
        <b>${i + 1}부대</b> ${xu.name}${n ? `<i>장비 ${n}</i>` : ''}</button>`;
    }).join('');
    let html = `<div class="card">
      <div class="card-head">${ICON('hammer')} <b>대장간</b><span class="lv">Lv.${s.buildings.smithy.lv}</span></div>
      <div class="card-desc">${idx + 1}부대 ${U.name}의 전용장비를 제련·리롤합니다. <b>부대 전용장비는 제련하면 그 부대에 바로 장착됩니다.</b> 대장간 Lv.4/7에서 칸이 늘어납니다.</div>
      <div class="sq-chips">${chips}</div>
      <div class="cost"><span>제련 ${ICON('iron')} ${cost.iron}</span><span>리롤 ${ICON('iron')} ${rcost.iron}</span></div>
    </div>`;

    const slots = g.gearSlots();
    YD.EQUIP_SLOTS.forEach((slot, si) => {
      const unlocked = slots.some(x => x.id === slot.id);
      const gear = (sq.gear || {})[slot.id];
      if (!unlocked) {
        html += `<div class="card" style="opacity:.5"><div class="card-head">${ICON('lock')} <b>${slot.name}</b><span class="lv">대장간 Lv.${si * 3 + 1}</span></div></div>`;
        return;
      }
      html += `<div class="card">
        <div class="card-head">${slot.name}<span class="lv ${gear ? 'gear-on' : ''}" id="gearState-${slot.id}">${gear ? `${U.name} 장착 중` : '비어 있음'}</span></div>
        <div class="card-desc">${gear ? UI.affixIcon(YD.affixById(gear.affix)) + ' ' + esc(g.equipText(gear)) + ` <span class="gl-note">${idx + 1}부대 ${U.name} 착용</span>` : `옵션을 뽑아 장비를 만드세요. 제련하면 ${idx + 1}부대 ${U.name}에 바로 장착됩니다.`}</div>
        <div class="sq-btns">
          <button class="btn ${gear ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="craft" data-slot="${slot.id}" id="btnCraft-${slot.id}">${gear ? '다시 제련' : '제련'} (${ICON('iron')}${cost.iron})</button>
          ${gear ? `<button class="btn btn-ghost btn-sm" data-act="reroll" data-slot="${slot.id}" id="btnReroll-${slot.id}">리롤 (${ICON('iron')}${rcost.iron})</button>` : ''}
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
        else if (act === 'autosq') {
          const on = UI.game.setAuto(+el.dataset.i);
          YJSfx.play('click'); UI.toast(`${(+el.dataset.i) + 1}부대 — ${on ? '자동 진격' : '수동 조작'}`, false);
          UI.renderPanel();
        }
        else if (act === 'herofac') { UI.heroFac = el.dataset.fac; UI.renderPanel(); }
        else if (act === 'selsq') { UI.game.selectedSquad = +el.dataset.i; UI.renderPanel(); UI.updateTileCard(); }
        else if (act === 'addsq') { UI.game.addSoldiers(+el.dataset.i); }
        else if (act === 'refillsq') {
          const on = UI.game.setSquadRefill(+el.dataset.i);
          YJSfx.play('click');
          UI.toast(`${(+el.dataset.i) + 1}부대 — 자동 보충 ${on ? '켜짐' : '꺼짐'}`, false);
          UI.renderPanel();
        }
        else if (act === 'refillall') {
          const on = UI.game.setAutoRefill();
          YJSfx.play('click');
          UI.toast(`자동 보충 — ${on ? '켜짐' : '꺼짐'}`, false);
          UI.renderPanel();
        }
        else if (act === 'upsq') { UI.game.levelUpSquad(+el.dataset.i); }
        else if (act === 'gearsq') { UI.game.selectedSquad = +el.dataset.i; UI.tab = 'smithy'; $$('#tabs .tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'smithy')); UI.renderPanel(); }
        else if (act === 'hero') { UI.heroSel = el.dataset.id; UI.renderPanel(); }
        else if (act === 'tre') { UI.game.toggleTreasure(el.dataset.id); }
        else if (act === 'slot') { UI.pickTreasureSlot(+el.dataset.slot); }
        else if (act === 'merge') {
          const i = +el.dataset.i, sq = UI.game.s.squads[i];
          const j = UI.game.s.squads.findIndex((o, k) => k !== i && o.unit === sq.unit && o.state === 'idle' && !o.march);
          if (j < 0) { UI.toast('합칠 수 있는 같은 병종 부대가 없습니다', true); return; }
          const r = UI.game.mergeSquads(i, j);
          if (r.ok) { YJSfx.play('upgrade'); UI.toast(`부대 합류 — ${r.count}명`, false); UI.renderPanel(); }
          else UI.toast(r.why, true);
        }
        else if (act === 'pickhero') { UI.pickHero(+el.dataset.i); }
        else if (act === 'unhero') { UI.game.assignHero(+el.dataset.i, null); UI.toast('영웅을 부대에서 뺐습니다', false); UI.renderPanel(); }
        else if (act === 'heroTo') {
          if (UI.game.assignHero(+el.dataset.i, el.dataset.id)) {
            YJSfx.play('capture');
            UI.toast(`${YD.HEROES.find(h => h.id === el.dataset.id).name} → 부대 ${(+el.dataset.i) + 1} 배치!`, false);
            UI.renderPanel();
          }
        }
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
    if (ex) ex.onclick = () => { const r = UI.game.explore(); if (r && r.name) UI.toast(`${r.name} 발견! — ${r.desc || ''}`); };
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

  /* ------- v3.1 · 영웅 배치 / 보물 슬롯 선택 ------- */
  UI.pickHero = function (sqIdx) {
    const s = UI.game.s, sq = s.squads[sqIdx];
    if (!sq) return;
    const owned = s.heroesOwned.map(id => YD.HEROES.find(h => h.id === id)).filter(Boolean);
    const rows = owned.map(h => {
      const at = s.squads.findIndex(x => x.hero === h.id);
      const where = at >= 0 ? `${YD.UNITS[s.squads[at].unit].name} 부대 ${at + 1}` : '미배치';
      const rec = (h.unit === sq.unit) ? ' <span class="tag">추천 병종</span>' : '';
      return `<div class="shop-row" data-hero-pick="${h.id}" style="cursor:pointer">
        <img src="${h.portrait}" alt="${esc(h.name)}" style="width:34px;height:34px;border-radius:3px;border:1px solid #6d5228;object-fit:cover">
        <div class="sn"><b>${esc(h.name)}${rec}</b><p>${esc(h.active.name)} · 현재 ${where}</p></div>
        <span class="tag">배치</span></div>`;
    }).join('') || '<p>보유한 영웅이 없습니다. [영웅] 탭에서 영입하세요.</p>';
    UI.modal(`<h2>${ICON('helm')} 영웅 배치</h2>
      <p>${UI.unitIcon(sq.unit)} ${YD.UNITS[sq.unit].name} 부대 ${sqIdx + 1} (${sq.count}명)에 빙의시킬 영웅을 고르세요.</p>
      ${rows}
      <div class="modal-btns"><button class="btn btn-ghost" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
    document.querySelectorAll('[data-hero-pick]').forEach(el => {
      el.onclick = () => {
        const id = el.dataset.heroPick;
        if (UI.game.assignHero(sqIdx, id)) {
          YJSfx.play('capture');
          UI.toast(`${YD.HEROES.find(h => h.id === id).name} 배치 완료`, false);
          UI.closeModal(); UI.renderPanel();
        }
      };
    });
  };
  UI.pickTreasureSlot = function (slot) {
    const s = UI.game.s;
    const owned = s.treasuresOwned.map(id => YD.TREASURES.find(t => t.id === id)).filter(Boolean);
    const rows = owned.map(t => {
      const on = s.treasuresActive.includes(t.id);
      return `<div class="shop-row" data-tre-pick="${t.id}" style="cursor:pointer;${on ? 'border-color:#e8c86a' : ''}">
        <span class="si">${UI.treasureIcon(t)}</span>
        <div class="sn"><b>${esc(t.name)} ${on ? '<span class="tag">장착 중</span>' : ''}</b><p>${esc(t.desc)}</p></div>
        <span class="tag">${on ? '해제' : '장착'}</span></div>`;
    }).join('') || '<p>보유한 보물이 없습니다. 유적을 점령하거나 탐색하세요.</p>';
    UI.modal(`<h2>${ICON('chest')} 보물 ${slot + 1}번 칸</h2>
      <p>장착할 보물을 고르세요. 같은 보물은 한 칸에만 들어갑니다.</p>
      ${rows}
      <div class="modal-btns"><button class="btn btn-ghost" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
    document.querySelectorAll('[data-tre-pick]').forEach(el => {
      el.onclick = () => {
        const id = el.dataset.trePick;
        if (s.treasuresActive.includes(id)) UI.game.setTreasureSlot(slot, null);
        else UI.game.setTreasureSlot(slot, id);
        YJSfx.play('click');
        UI.closeModal(); UI.renderPanel();
      };
    });
  };

  /* ================= 모달 ================= */
  UI.modal = function (html) {
    $('#modal').innerHTML = html;
    $('#modalWrap').hidden = false;
    $('#modalWrap').onclick = (e) => { if (e.target.id === 'modalWrap') UI.closeModal(); };
  };
  UI.closeModal = function (force) {
    if (!force && UI._captureOpen && UI.game && UI.game.s && UI.game.s.pendingCapture) {
      UI.showCaptureModal(UI.game.s.pendingCapture);
      return;
    }
    UI._captureOpen = false;
    $('#modalWrap').hidden = true;
  };

  /* v9 · 모집 연출 — 등급 색으로 빛나는 영웅 공개 카드 */
  UI.showHeroModal = function (h) {
    const U = YD.UNITS[h.unit];
    const fac = UI.heroFacList().find(f => f.key === h.faction) || {};
    const at = UI.game.s.squads.findIndex(sq => sq.hero === h.id);
    YJSfx.play(h.rarity === 'legend' ? 'victory' : 'capture');
    UI.modal(`
      <div class="hero-reveal rar-b-${h.rarity}">
        <div class="hr-burst"></div>
        <span class="hr-grade rar-${h.rarity}">${YD.rarityName(h.rarity)} ${YD.rarityLabel(h.rarity)}</span>
        <img src="${h.portrait}" alt="${esc(h.name)}">
        <h2>${esc(h.name)}</h2>
        <p class="hr-sub">${esc(fac.name || '')} · ${esc(h.title)} · ${UI.unitIcon(U.id)} ${U.name}</p>
      </div>
      <div class="modal-hero" style="margin-top:6px">
        <div class="mi">
          <p>패시브 — ${esc(h.passive.desc)}</p>
          <p>분노 스킬 — ${esc(h.active.name)}: ${esc(h.active.desc)}</p>
          <p style="color:#7f8ba3">${esc(h.lore || '')}</p>
          <p style="color:var(--gold)">${at >= 0 ? `${YD.UNITS[UI.game.s.squads[at].unit].name} 부대 ${at + 1}에 자동 배치되었습니다.` : '빈 부대가 없어 대기 중 — [부대] 탭에서 배치하세요.'}</p>
        </div>
      </div>
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">확인</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
  };

  /* v10 · 규칙 — 긴 줄글 대신 4블록 카드. 맨 위에 승리 조건을 굵고 짧게. */
  UI.showHelp = function () {
    const facRows = YD.FACTIONS.map(f => {
      const b = f.bonus || {};
      const bits = [];
      if (b.captureChance) bits.push(`생포 +${Math.round(b.captureChance * 100)}%`);
      if (b.recruitCost) bits.push(`모집 -${Math.round(b.recruitCost * 100)}%`);
      if (b.march) bits.push(`행군 +${Math.round((1 - b.march) * 100)}%`);
      if (b.craft) bits.push(`대장간 -${Math.round(b.craft * 100)}%`);
      if (b.bow) bits.push(`궁병 +${Math.round(b.bow * 100)}%`);
      if (b.defense) bits.push(`수비 +${Math.round(b.defense * 100)}%`);
      if (b.loot) bits.push(`전리품 +${Math.round(b.loot * 100)}%`);
      if (b.startRes) bits.push(`시작 자원 +${Math.round(b.startRes * 100)}%`);
      if (b.squadCap) bits.push(`병사 상한 +${b.squadCap}`);
      if (b.atk) bits.push(`공격력 +${Math.round(b.atk * 100)}%`);
      if (b.replenish) bits.push(`승리 보충 +${Math.round(b.replenish * 100)}%`);
      return `<li><b style="color:${f.color}">${esc(f.faction)}</b> · ${esc(bits.join(' · ') || '균형')}</li>`;
    }).join('');
    UI.modal(`
      <div class="rules-win">
        <span class="rw-tag">${ICON('flag')} 승리 조건</span>
        <p class="rw-line"><b>겨울에 유적 3개를 4분 지키기</b><span class="rw-or">또는</span><b>적 본진 전멸</b></p>
        <em>그 밖에 — 유적 1개를 Lv.10까지 · 겨울 결산 1위</em>
      </div>
      <div class="rules-grid">
        <div class="rule-card">
          <div class="rc-head"><span class="rc-n">1</span><b>사계절 60분</b><span class="rc-sub">봄·여름·가을·겨울 각 15분</span></div>
          <ul class="rc-steps">
            <li><em class="s-spring">봄·여름</em> <b>맞닿은 땅</b>을 먹어 영지를 넓힌다</li>
            <li><em class="s-summer">여름 중반(20분)</em> <b>유적 5곳 개방</b> — 수호군 격파</li>
            <li><em class="s-winter">겨울</em> 유적 <b>3개 · 4분</b> 유지 = 천하 통일</li>
            <li>점령하면 <b>자원·점수·임무</b>가 지도 위에 숫자로 터진다</li>
          </ul>
        </div>
        <div class="rule-card">
          <div class="rc-head"><span class="rc-n">2</span><b>전투 상성</b><span class="rc-sub">창 → 기병 → 궁병 → 방패</span></div>
          <ul>
            <li><b>창병</b> 기병 +40% · <b>기병</b> 궁병 +45%(창병에 약함) · <b>궁병</b> 방패 +15%</li>
            <li><b>방패병</b>은 원거리 피해 -30%로 전열을 버틴다</li>
            <li>타일 카드의 <b>내 병력 : 적 병력</b>이 우세해야 이긴다</li>
          </ul>
        </div>
        <div class="rule-card">
          <div class="rc-head"><span class="rc-n">3</span><b>알아서 하는 것</b><span class="rc-sub">2부대 · 자동 책략</span></div>
          <ul>
            <li>2부대부터 <b>자동 진격</b> — 이길 만한 인접 땅을 스스로 (칩 1탭 전환)</li>
            <li>자동 진격 부대는 병력 <b>60% 이하</b>로 줄면 <b>자동 보충</b> (부대 탭·메뉴에서 ON/OFF)</li>
            <li>전투 카드 <b>[자동]</b>이 켜져 있으면 군주 책략이 READY마다 자동 발동</li>
            <li>일반 교전은 <b>지도 위 미니 배지</b>로 — 누르면 전투 창 (유적·본진·지휘관은 자동으로 열림)</li>
            <li>영웅 <b>분노 100</b>에서 액티브 스킬 자동 발동</li>
          </ul>
        </div>
        <div class="rule-card">
          <div class="rc-head"><span class="rc-n">4</span><b>영웅 · 대장간 · 보물</b><span class="rc-sub">셋은 역할이 다르다</span></div>
          <ul>
            <li><b>영웅</b> — 같은 병종 부대에 붙어 분노 스킬 (R·SR·LR)</li>
            <li><b>대장간</b> — 부대 전용장비 제련 (고정피해·피해감소·흡혈)</li>
            <li><b>보물</b> — 세력 <b>전체</b> 버프 · 4칸 자동 장착</li>
          </ul>
        </div>
      </div>
      <details class="rules-more">
        <summary>세력 특전 · 계절 효과 · 조작 자세히</summary>
        <h3>세력 고유 특전</h3>
        <ul>${facRows}</ul>
        <h3>계절이 바꾸는 전장</h3>
        <ul>
          <li><b>봄</b> 행군 +10% · <b>여름</b> 식량 +15% · <b>가을</b> 강풍(화공·궁병 +25%) · <b>겨울</b> 식량 -30%</li>
          <li>강·협곡은 <b>겨울에 얼어 빙판길</b>로 열린다 — 여울은 사계절 통행</li>
        </ul>
        <h3>조작</h3>
        <ul>
          <li>땅을 탭 → <b>[출진]</b>. 두 부대 이상이면 <b>합동 출진</b>으로 한 번에</li>
          <li>상단 ×1/×2/×3 배속 · 일시정지 · [+]/[-] 확대, 진행은 자동 저장</li>
          <li>적 행군 경보가 울리면 내 영지를 탭해 <b>[주둔]</b>으로 막는다</li>
        </ul>
      </details>
      <div class="modal-btns">
        <button class="btn btn-ghost" id="mxTut">${ICON('tutorial')} 튜토리얼</button>
        <button class="btn btn-primary" id="mxClose">알겠습니다</button>
      </div>`);
    $('#mxClose').onclick = UI.closeModal;
    const t = $('#mxTut');
    if (t) t.onclick = () => { UI.closeModal(); UI.tutStart(true); };
  };

  UI.showMenu = function () {
    const g = UI.game;
    const cur = g.s.strategy || 'fire';
    const stratList = UI.strategies();
    const stratBtns = stratList.map(x => `<button class="btn ${cur === x.id ? 'btn-primary' : 'btn-ghost'} btn-sm" data-menu-strat="${x.id}" title="${esc(x.desc)}">${ICON(x.id)} ${x.name}</button>`).join('');
    UI.modal(`
      <h2>메뉴</h2>
      <p>${g.factionName('p')} · ${g.season().name} · ${g.fmtTime(g.s.clock)} / 60:00</p>
      <h3>군주 책략</h3>
      <p>전투 전에 미리 고르거나, 전투 카드의 ⇄로 바꿀 수 있습니다. 전투 중 버튼을 누르면 ${YD.STRATEGY_CD}초 쿨타임으로 발동합니다.</p>
      <div class="hero-quick">${stratBtns}</div>
      <button class="menu-auto ${g.s.autoStrategy ? 'on' : ''}" id="mxAuto">
        <span class="ma-t">${ICON('bolt')} 자동 발동</span>
        <span class="ma-sw"><i></i></span>
        <em>${g.s.autoStrategy ? '켜짐 — READY가 되면 알아서 터집니다' : '꺼짐 — 전투 카드에서 직접 누르세요'}</em>
      </button>
      <button class="menu-auto menu-quiet ${g.s.quietBattle !== false ? 'on' : ''}" id="mxQuiet">
        <span class="ma-t">${ICON('swords')} 전투 팝업 간소화</span>
        <span class="ma-sw"><i></i></span>
        <em>${g.s.quietBattle !== false ? '켜짐 — 자동 진격의 소규모 중립 점령만 미니 배지 (직접 출진·적 영지·유적·본진은 큰 창)' : '꺼짐 — 모든 전투를 큰 화면으로 엽니다'}</em>
      </button>
      <button class="menu-auto menu-refill ${g.s.autoRefill !== false ? 'on' : ''}" id="mxRefill">
        <span class="ma-t">${ICON('shield')} 자동 보충</span>
        <span class="ma-sw"><i></i></span>
        <em>${g.s.autoRefill !== false ? '켜짐 — 자동 진격 부대가 병력 60% 이하로 줄면 스스로 다시 채웁니다' : '꺼짐 — 병사는 부대 탭에서 직접 모집합니다'}</em>
      </button>
      <div class="modal-btns" style="justify-content:flex-start;margin-top:10px">
        <button class="btn" id="mxTut">${ICON('tutorial')} 튜토리얼 다시 보기</button>
        <button class="btn" id="mxHelp">${ICON('question')} 게임 안내</button>
        <button class="btn" id="mxShop">${ICON('trophy')} 공적 상점</button>
        <button class="btn" id="mxCodex">${ICON('book')} 도감</button>
        <button class="btn" id="mxSave">${ICON('save')} 저장하기</button>
        <button class="btn" id="mxNew">${ICON('refresh')} 새 게임</button>
        <button class="btn" id="mxClose">닫기</button>
      </div>`);
    document.querySelectorAll('[data-menu-strat]').forEach(b => {
      b.onclick = () => {
        g.s.strategy = b.dataset.menuStrat;
        UI.updateStrategyBtn();
        YJSfx.play('click');
        UI.showMenu();
      };
    });
    $('#mxClose').onclick = UI.closeModal;
    $('#mxAuto').onclick = () => { UI.toggleAutoStrategy(); UI.showMenu(); };
    $('#mxQuiet').onclick = () => { UI.toggleQuietBattle(); UI.showMenu(); };
    const mrf = $('#mxRefill');
    if (mrf) mrf.onclick = () => { UI.game.setAutoRefill(); UI.showMenu(); };
    $('#mxTut').onclick = () => { UI.closeModal(); UI.tutStart(true); };
    $('#mxHelp').onclick = () => { UI.closeModal(); UI.showHelp(); };
    $('#mxShop').onclick = () => UI.showShop();
    $('#mxCodex').onclick = () => UI.showCodex();
    $('#mxSave').onclick = () => { g.save(); UI.toast('저장했습니다'); UI.closeModal(); };
    $('#mxNew').onclick = () => {
      UI.confirm('새 게임을 시작할까요?', '현재 영지 저장이 지워집니다.', () => { const fid = g.s ? g.s.factionId : UI.factionSel; const lo = UI.currentLoadout(); g.wipeSave(); g.newGame(undefined, fid, lo); UI.startGame(); });
    };
  };

  /* ================= v3.1 · 4단계 튜토리얼 ================= */
  const TUT_KEY = 'yj_tut_v1';
  const TUT_STEPS = [
    {
      title: '① 목표는 유적 3개 · 적 본진',
      text: '<b class="tut-win">겨울에 유적 3개를 4분 지키거나, 적 본진을 부수면 이깁니다.</b> 먼저 <b>내 영지와 맞닿은 타일</b>을 탭 → <b>[출진]</b>. 봄·여름엔 땅을 넓히고, <b>여름 중반(20분)</b>에 유적이 열립니다.',
      hint: '지도에서 내 영지 옆 땅을 눌러 보세요',
      sel: null,
    },
    {
      title: '② 병영 · 대장간 · 부대 합류',
      text: '<b>[내정]</b>에서 병영·대장간을 증축하고, <b>[부대]</b> 탭에서 부대를 모집합니다. 같은 병종 부대는 <b>합류</b>로 병력을 합치고, 타일 카드의 <b>합동 출진</b>으로 2부대를 한 번에 보낼 수 있습니다.',
      hint: '부대 탭에서 합류 · 합동 출진을 확인하세요',
      sel: '#tabs [data-tab="army"]',
    },
    {
      title: '③ 영웅 · 보물 장착',
      text: '영웅을 얻으면 <b>같은 병종 부대에 자동 배치</b>되고, [영웅] 탭에서 배치를 바꿀 수 있습니다. 보물은 <b>4칸 보물함에 자동 장착</b>되며 [보물] 탭 위쪽 슬롯을 탭해 교체합니다.',
      hint: '영웅은 부대에, 보물은 4칸 슬롯에',
      sel: '#tabs [data-tab="hero"]',
    },
    {
      title: '④ 여름 중반 유적 · 사계절 길',
      text: '<b>여름 중반(20분)</b>이 되면 유적 5곳이 열립니다. 승리는 ① 유적 1개 <b>Lv.10</b> ② 유적 <b>3개</b> 동시 점령 ③ <b>적 본진 전멸</b> ④ 겨울 결산 <b>1위</b> — 네 가지입니다. 강의 <b>여울</b>은 사계절, 나머지 강과 협곡은 <b>겨울 빙판길</b>로 건널 수 있습니다.',
      hint: '유적은 여름 중반(20분)부터 공격할 수 있습니다',
      sel: '#tabs [data-tab="treasure"]',
    },
    {
      title: '⑤ 세력 전용 책략 · 수비 지휘관',
      text: '전투 카드의 <b>책략</b> 버튼에는 내 세력의 <b>전용 책략</b>이 기본으로 들어 있습니다(예: 촉 <b>도원결의</b>, 위 <b>호표기 돌격</b>, 오 <b>적벽화공</b>). ⇄ 로 공용 책략과 바꿔 쓸 수 있습니다. 적 <b>본진·정예 타일</b>에는 삼국지 장수가 <b>지휘관</b>으로 앉아 분노 스킬을 쓰며, 격파하면 그 장수를 <b>생포</b>합니다.',
      hint: '지휘관 표식(장수 아이콘)이 있는 타일을 노르세요',
      sel: '#tabs [data-tab="army"]',
    },
  ];
  UI.tut = { step: 0, open: false };
  UI.tutStart = function (force) {
    if (!force && localStorage.getItem(TUT_KEY) === 'done') return;
    UI.tut.open = true;
    UI.tut.step = 0;
    UI.tutShow();
    YJSfx.play('event');
  };
  UI.tutShow = function () {
    const box = $('#tutBox');
    if (!box) return;
    const st = TUT_STEPS[UI.tut.step];
    $('#tutStep').textContent = `${UI.tut.step + 1} / ${TUT_STEPS.length}`;
    $('#tutTitle').textContent = st.title;
    $('#tutText').innerHTML = st.text;
    $('#tutHint').textContent = st.hint || '';
    $('#tutNext').textContent = UI.tut.step >= TUT_STEPS.length - 1 ? '시작!' : '다음 →';
    $$('.tut-hl').forEach(el => el.classList.remove('tut-hl'));
    if (st.sel) { const t = $(st.sel); if (t) t.classList.add('tut-hl'); }
    box.hidden = false;
    const wrap = $('#mapWrap');
    if (wrap) {
      wrap.classList.add('tut-on');
      wrap.style.setProperty('--tutH', box.offsetHeight + 'px');
    }
  };
  UI.tutNext = function () {
    if (UI.tut.step >= TUT_STEPS.length - 1) return UI.tutDone(false);
    UI.tut.step++;
    UI.tutShow();
    YJSfx.play('click');
  };
  UI.tutDone = function (skipped) {
    try { localStorage.setItem(TUT_KEY, 'done'); } catch (e) { }
    UI.tut.open = false;
    const box = $('#tutBox');
    if (box) box.hidden = true;
    $$('.tut-hl').forEach(el => el.classList.remove('tut-hl'));
    const wrap = $('#mapWrap');
    if (wrap) wrap.classList.remove('tut-on');
    if (!skipped) UI.toast('행운을 빕니다, 군주님!', false);
  };
  UI.tutBind = function () {
    const n = $('#tutNext'), sk = $('#tutSkip');
    if (n) n.onclick = () => UI.tutNext();
    if (sk) sk.onclick = () => UI.tutDone(true);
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
    const merit = m ? `<h3>${ICON('trophy')} 공적 정산</h3>
      <p style="font-size:11px">점수 ${num(m.breakdown.points)} · 승리 ${num(m.breakdown.win)} · 영지 ${num(m.breakdown.tiles)} · 유적 ${num(m.breakdown.ruins)}<br>
      보물 ${num(m.breakdown.treasures)} · 영웅 ${num(m.breakdown.heroes)} · 교전 ${num(m.breakdown.battles)} · 이벤트 ${num(m.breakdown.events)}</p>
      <p>획득 <b style="color:var(--gold);font-size:14px">+${num(m.total)}</b> 공적 · 누적 <b>${num(m.merits)}</b></p>` : '';
    UI.modal(`
      <h2>${r.win ? ICON('trophy') + ' 천하 통일!' : ICON('warn') + ' 패배'}</h2>
      <p>${esc(r.why || '')} · ${UI.game.fmtTime(UI.game.s.clock)} 진행</p>
      <h3>세력 순위</h3>${rows}
      ${merit}
      <div class="modal-btns">
        <button class="btn btn-ghost" id="mxShop">${ICON('trophy')} 공적 상점</button>
        <button class="btn btn-ghost" id="mxCodex">${ICON('book')} 도감</button>
        <button class="btn btn-ghost" id="mxStay">기록 보기</button>
        <button class="btn btn-primary" id="mxRestart">새 게임</button>
      </div>`);
    $('#mxStay').onclick = UI.closeModal;
    $('#mxShop').onclick = () => UI.showShop();
    $('#mxCodex').onclick = () => UI.showCodex();
    $('#mxRestart').onclick = () => { const fid = UI.game.s ? UI.game.s.factionId : UI.factionSel; const lo = UI.currentLoadout(); UI.closeModal(); UI.game.wipeSave(); UI.game.newGame(undefined, fid, lo); UI.startGame(); };
  };

  /* ================= 전투 카드 ================= */
  UI.battleSummary = function (b) {
    const tl = b.tl; if (!tl) return '';
    const my = b.pSide || 'a';
    const tags = (tl.tags || []).filter(t => t.side === my);
    const sk = (tl.skills || []).filter(x => x.side === my);
    const parts = [];
    tags.slice(0, 2).forEach(t => parts.push(t.text));
    sk.slice(0, 2).forEach(x => {
      const H = x.hero ? YD.HEROES.find(h => h.id === x.hero) : null;
      parts.push(`${H ? H.name + ' ' : ''}${x.name} ${x.dmg ? num(x.dmg) + ' 피해' : ''}${x.heal ? ' · 회복 ' + num(x.heal) : ''}`);
    });
    if (b.mix && b.mix.length > 1) parts.push(`합동 ${b.mix.length}부대 ${num(b.sq ? b.sq.count : 0)}명`);
    if (b.capture) parts.push(`🎁 ${b.capture.text}`);   // v12 — 점령 보상도 결과에 숫자로
    return parts.length ? '전과 · ' + parts.join(' · ') : '';
  };
  /* v11 · 전투 팝업 간소화 — 이 전투를 큰 카드 없이 지도에서만 처리할지 판단 */
  UI.isQuietBattle = function (b) {
    if (!b) return false;
    if (UI.battleOpenId === b.id) return false;      // 사용자가 [보기]로 연 전투
    const g = UI.game;
    if (g && g.isQuietBattle) return !!g.isQuietBattle(b);
    const s = g && g.s;
    return !!(s && s.quietBattle !== false) && !(g && g.battleIsImportant && g.battleIsImportant(b));
  };
  UI.onBattle = function (b) {
    UI.battleHideAt = 0;
    UI.battleDismissId = null;
    UI.battleOpenId = null;
    b._sfx = 0;
    if (UI.isQuietBattle(b)) {
      /* 일반 교전 — 팝업 없이 지도 위 연출 + 미니 배지로만 알린다 */
      $('#battleCard').hidden = true;
      YJSfx.play('clash');
    } else {
      $('#battleCard').hidden = false;
      if (b.kind !== 'ai') YJSfx.play('march');
    }
    UI.updateStrategyBtn();
    UI.updateBattleMini();
  };
  /* v11 · 미니 배지에서 큰 전투 카드 열기 */
  UI.openBattleCard = function () {
    const b = UI.game && UI.game.s ? UI.game.s.activeBattle : null;
    if (!b) return;
    UI.battleOpenId = b.id;
    UI.battleDismissId = null;
    UI.battleHideAt = 0;
    $('#battleCard').hidden = false;
    YJSfx.play('click');
    UI.updateBattleCard();
    UI.updateBattleMini();
  };
  UI.updateBattleCard = function () {
    const g = UI.game, b = g.s.activeBattle;
    const card = $('#battleCard');
    if (!b) {
      if (!card.hidden && UI.battleHideAt && performance.now() > UI.battleHideAt) card.hidden = true;
      UI.updateBattleMini();
      return;
    }
    /* v11 — 간소화 대상 전투는 카드가 닫힌 채로 엔진만 돌아간다(미니 배지가 대신) */
    if (UI.isQuietBattle(b)) {
      card.hidden = true;
      UI.updateBattleMini();
      return;
    }
    if (UI.battleDismissId === b.id) { card.hidden = true; UI.updateBattleMini(); return; }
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
    $('#bcAName').textContent = mine.name;
    const hEl = $('#bcHero');
    if (hEl) {
      const h = mine.hero ? YD.HEROES.find(x => x.id === mine.hero) : null;
      if (h) { hEl.src = h.sprite || h.portrait; hEl.hidden = false; } else hEl.hidden = true;
    }
    $('#bcBName').textContent = foe.name;
    const bcCmd = $('#bcBCmdr');
    if (bcCmd) {
      const h = b.heroB ? YD.HEROES.find(x => x.id === b.heroB) : null;
      bcCmd.hidden = !h;
      bcCmd.innerHTML = h ? `${ICON('helm')} ${esc(h.name)} <span class="rar ${'rar-' + h.rarity}">${YD.rarityLabel(h.rarity)}</span>` : '';
      bcCmd.title = h ? `적 지휘관 ${h.name} — ${(h.passive && h.passive.desc) || ''}` : '';
    }
    /* v9 — 내 영웅 등급 배지 */
    const rarEl = $('#bcRar');
    if (rarEl) {
      const myHeroId = pSide === 'a' ? b.heroA : b.heroB;
      const mh = myHeroId ? YD.heroById(myHeroId) : null;
      rarEl.hidden = !mh;
      rarEl.textContent = mh ? `${YD.rarityName(mh.rarity)} ${YD.rarityLabel(mh.rarity)}` : '';
      rarEl.className = 'bc-rar' + (mh ? ' rar-' + mh.rarity : '');
    }
    $('#bcABar').style.width = Math.max(0, ar * 100).toFixed(1) + '%';
    $('#bcBBar').style.width = Math.max(0, br * 100).toFixed(1) + '%';
    $('#bcARage').style.width = Math.min(100, mine.rage) + '%';
    $('#bcBRage').style.width = Math.min(100, foe.rage) + '%';
    /* v10 — HP 합계(3,000+)를 "병력 3천"으로 오해하지 않도록 실제 병사 수를 보여 준다 */
    const sideA = tl.a, sideB = tl.b;
    const soldierOf = (side, hp) => {
      const per = (side && side.hpPer) || (side && side.count ? side.maxHp / side.count : 1) || 1;
      if (hp <= 0) return 0;
      return Math.max(1, Math.ceil(hp / per));
    };
    const liveA = soldierOf(sideA, mine.hp), liveB = soldierOf(sideB, foe.hp);
    $('#bcAHp').textContent = liveA + '명';
    $('#bcBHp').textContent = liveB + '명';
    $('#bcAHp').title = `남은 병력 ${liveA}명 / ${sideA.count || liveA}명`;
    $('#bcBHp').title = `남은 병력 ${liveB}명 / ${sideB.count || liveB}명`;
    const winForMe = tl.winner === pSide;
    const kindWord = b.kind === 'ai' ? '방어전' : (b.kind === 'event' ? '토벌전' : (b.mix && b.mix.length > 1 ? '합동전' : '교전 중'));
    $('#bcTitle').textContent = b.done ? (winForMe ? '승리!' : '패배…') : (b.heroB && b.kind !== 'ai' ? '지휘관 방어전' : kindWord);
    /* 좌표가 없는 전투(대기·연출 전)는 (undefined,undefined)를 찍지 않는다 */
    const coord = (b.x != null && b.y != null) ? `(${b.x},${b.y})` : '';
    $('#bcSub').textContent = b.kind === 'event' && b.event
      ? `${(YD.EVENTS.find(e => e.id === b.event.type) || {}).name || '이벤트'} ${coord}`.trim()
      : coord;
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
        const hero = mine.hero ? YD.HEROES.find(h => h.id === mine.hero) : null;
        UI.cutin(mine.hero, hero ? hero.active.name : '필살의 일격', hero ? '#ffe6a2' : '#ffd166');
      } else {
        YJSfx.play('clash');
        // v5 — 적 지휘관의 분노 스킬도 컷인으로 보여준다 (전투당 1회)
        if (b.heroB && !b._foeCutin) {
          b._foeCutin = true;
          const fh = YD.HEROES.find(x => x.id === b.heroB);
          UI.cutin(b.heroB, fh && fh.active ? fh.active.name : '필살', '#ff9a8a');
        }
      }
    }
    if (b.done && !b._flashed) {
      b._flashed = true;
      UI.flashTile(b.x, b.y, winForMe);
    }
    if (b.done && !b._sfx) {
      b._sfx = 1;
      YJSfx.play(winForMe ? 'victory' : 'defeat');
      const sum = UI.battleSummary(b);
      const el = $('#bcSummary');
      if (el) { el.hidden = !sum; el.textContent = sum || ''; }
      if (sum) UI.game.pushLog(sum, winForMe ? 'win' : 'lose');
    }
    if (!b.done) { const el = $('#bcSummary'); if (el) el.hidden = true; }
    UI.updateStrategyBtn();
    UI.updateBattleMini();
  };

  /* ================= v11 · 지도 위 미니 교전 배지 ================= */
  UI.updateBattleMini = function () {
    const el = $('#battleMiniBar');
    if (!el) return;
    const g = UI.game, s = g && g.s;
    const b = s && s.activeBattle;
    const card = $('#battleCard');
    if (!b || (card && !card.hidden) || !UI.isQuietBattle(b)) {
      if (!el.hidden) el.hidden = true;
      el.classList.remove('done');
      UI._miniSig = '';
      return;
    }
    const pSide = b.pSide || 'a';
    const tl = b.tl || {};
    const mineSide = pSide === 'a' ? tl.a : tl.b;
    const foeSide = pSide === 'a' ? tl.b : tl.a;
    const t = Math.max(0, Math.min(b.t || 0, tl.dur || 0));
    const fi = tl.frames ? Math.min(tl.frames.length - 1, Math.floor(t / 0.1)) : 0;
    const fr = (tl.frames && tl.frames[fi]) || { ah: 1, bh: 1, ar: 0, br: 0 };
    const mineHp = pSide === 'a' ? fr.ah : fr.bh;
    const foeHp = pSide === 'a' ? fr.bh : fr.ah;
    const mineMax = (mineSide && mineSide.maxHp) || 1;
    const foeMax = (foeSide && foeSide.maxHp) || 1;
    const win = tl.winner === pSide;
    const tileName = (YD.TILE_TYPES[(b.tile && b.tile.t) || 'plain'] || {}).name || '땅';
    let title, who;
    if (b.done) {
      title = win ? '승리!' : '패배…';
      who = win
        ? (b.capture ? `${tileName} 점령 · ${b.capture.short}` : `${tileName} 점령`)
        : `${tileName} 교전`;
    } else if (b.kind === 'ai') {
      const ai = (s.ai || []).find(a => a.id === b.attacker) || {};
      title = '방어전';
      who = `${ai.name || '적군'} → ${tileName}`;
    } else {
      const i = b.sq ? s.squads.indexOf(b.sq) : -1;
      title = '교전 중';
      who = `${i >= 0 ? (i + 1) + '부대' : '내 부대'} vs ${tileName}`;
    }
    const sig = `${b.id}|${title}|${who}|${b.done ? 1 : 0}`;
    if (UI._miniSig !== sig) {
      UI._miniSig = sig;
      const tEl = $('#bmbTitle'), wEl = $('#bmbWho');
      if (tEl) tEl.textContent = title;
      if (wEl) wEl.textContent = who;
      el.title = b.done ? `${who} — ${win ? '승리' : '패배'}` : `${who} — 눌러서 전투 창 열기`;
    }
    el.classList.toggle('done', !!b.done);
    const mEl = $('#bmbMine'), fEl = $('#bmbFoe');
    if (mEl) mEl.style.width = Math.max(0, Math.min(100, mineHp / mineMax * 100)).toFixed(0) + '%';
    if (fEl) fEl.style.width = Math.max(0, Math.min(100, foeHp / foeMax * 100)).toFixed(0) + '%';
    el.hidden = false;
    /* 팝업 없이 끝난 전투도 승패를 지도에서 알린다 */
    if (b.done && !b._miniDone) {
      b._miniDone = true;
      UI.flashTile(b.x, b.y, win);
      YJSfx.play(win ? 'victory' : 'defeat');
    }
    if (b.done && !b._miniHideAt) b._miniHideAt = performance.now() + 2400;
    if (b.done && b._miniHideAt && performance.now() > b._miniHideAt) {
      el.hidden = true;
      UI._miniSig = '';
    }
  };

  /* ================= 캔버스 렌더 ================= */
  /* v12 · 점령 보상 연출 — 점령한 타일 위에 "+목재 12 · +15점"과 자원 아이콘이 0.6~0.9초 솟아오른다. */
  UI.onCapture = function (c) {
    if (!c || !c.win || !c.rewards) return;
    /* 큰 전투 카드가 떠 있으면 카드가 지도 위를 가린다 — 카드가 사라진 뒤에 지도 위 연출을 겁다. */
    const card = $('#battleCard');
    const b = UI.game && UI.game.s ? UI.game.s.activeBattle : null;
    const covered = card && !card.hidden && b && !UI.isQuietBattle(b);
    if (covered) { setTimeout(() => UI.playCaptureFx(c), 1850); return; }
    UI.playCaptureFx(c);
  };
  UI.playCaptureFx = function (c) {
    if (!c || !c.rewards) return;
    const g = UI.game;
    const pk = c.primary || Object.keys(c.rewards).find(k => c.rewards[k]) || 'food';
    const head = [c.rewards[pk] ? `+${g ? g.label(pk) : pk} ${c.rewards[pk]}` : '', `+${c.score}점`].filter(Boolean).join(' · ');
    const icons = [];
    [['wood', '🪵'], ['food', '🌾'], ['iron', '⛏'], ['scroll', '📜']].forEach(([k, ic]) => {
      if (c.rewards[k]) icons.push(ic);
    });
    UI.fx.push({
      k: 'reward', x: c.tx, y: c.ty, t: 0, life: 0.9,
      lines: [head, c.mission ? `임무 ${c.mission.value}/${c.mission.need}` : ''].filter(Boolean),
    });
    icons.forEach((ic, i) => UI.fx.push({
      k: 'fly', x: c.tx, y: c.ty, t: 0, life: 0.7 + i * 0.05, icon: ic,
      vx: (i - (icons.length - 1) / 2) * 0.55, up: 1.5 + i * 0.18,
    }));
    YJSfx.play('capture');
    UI.capturePing = { x: c.tx, y: c.ty, tileName: c.tileName, text: c.text, at: performance.now() };
  };
  UI.flashTile = function (x, y, good) {
    UI.fx.push({ k: 'ring', x, y, t: 0, life: 0.7, good });
    for (let i = 0; i < 8; i++) {
      UI.fx.push({ k: 'spark', x: x + 0.5, y: y + 0.5, t: 0, life: 0.5 + Math.random() * 0.35, vx: (Math.random() - 0.5) * 1.6, vy: -0.7 - Math.random(), good });
    }
  };

  function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  /* ============================================================
   * v3 아트 — 병종 스프라이트 로더 (samgukji-jojo1 의 job_* 도트)
   * ============================================================ */
  const IMG = {};
  function img(src) {
    if (!src) return null;
    let i = IMG[src];
    if (!i) { i = new Image(); i.src = src; IMG[src] = i; }
    return i;
  }
  const UNIT_ART = {
    shield: { idle: 'assets/units/shield.webp', atk: 'assets/units/shield_atk.webp' },
    spear: { idle: 'assets/units/spear.webp', atk: 'assets/units/spear_atk.webp' },
    bow: { idle: 'assets/units/bow.webp', atk: 'assets/units/bow_atk.webp' },
    cavalry: { idle: 'assets/units/cavalry.webp', atk: 'assets/units/cavalry_atk.webp' },
  };
  UI.unitArt = id => UNIT_ART[id] || UNIT_ART.spear;
  UI.img = img;
  UI.preload = function () {
    Object.keys(UNIT_ART).forEach(k => { img(UNIT_ART[k].idle); img(UNIT_ART[k].atk); });
    YD.HEROES.forEach(h => { if (h.sprite) img(h.sprite); });
  };
  /* 검증용 */
  UI.terrainCount = () => Object.keys(TC).length;
  UI.unitArtReady = () => Object.keys(UNIT_ART).map(k => {
    const a = img(UNIT_ART[k].idle), b = img(UNIT_ART[k].atk);
    return [k, !!(a && a.complete && a.naturalWidth && b && b.complete && b.naturalWidth), a ? a.naturalWidth : 0];
  });

  const _tint = {};
  function tinted(src, color, alpha) {
    const key = src + '|' + color + '|' + alpha;
    if (_tint[key]) return _tint[key];
    const im = img(src);
    if (!im || !im.complete || !im.naturalWidth) return null;
    const cv = document.createElement('canvas');
    cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.drawImage(im, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = alpha; c.fillStyle = color;
    c.fillRect(0, 0, cv.width, cv.height);
    _tint[key] = cv;
    return cv;
  }
  const _white = {};
  function whiteSprite(src) {
    if (_white[src]) return _white[src];
    const im = img(src);
    if (!im || !im.complete || !im.naturalWidth) return null;
    const cv = document.createElement('canvas');
    cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const c = cv.getContext('2d');
    c.drawImage(im, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, cv.width, cv.height);
    _white[src] = cv;
    return cv;
  }
  global.YJArt = { img, tinted, whiteSprite, units: UNIT_ART, soldier: drawSoldier, banner: drawBanner, dust: dustPuff };

  /* 도트 병사 한 명 (스프라이트가 아직 안 왔으면 색 블록으로 대체) */
  function drawSoldier(ctx, unitId, cx, cy, size, phase, opts) {
    opts = opts || {};
    const A = UI.unitArt(unitId);
    const bob = opts.atk ? -size * 0.03 : Math.sin(phase) * size * 0.035;
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.34)';
    ctx.beginPath(); ctx.ellipse(cx, cy + size * 0.45, size * 0.28, size * 0.10, 0, 0, Math.PI * 2); ctx.fill();
    const src = opts.atk ? A.atk : A.idle;
    let im = opts.color ? tinted(src, opts.color, opts.tint == null ? 0.22 : opts.tint) : img(src);
    if (!im || !im.complete || !im.naturalWidth) im = img(src);
    ctx.save();
    ctx.translate(cx, cy + bob);
    if (opts.lean) ctx.rotate(opts.lean);
    if (im && im.complete && im.naturalWidth) {
      ctx.drawImage(im, -size / 2, -size * 0.5, size, size);
      if (opts.flash > 0) {
        const w = whiteSprite(src);
        if (w) { ctx.globalAlpha = Math.min(0.9, opts.flash * 0.9); ctx.drawImage(w, -size / 2, -size * 0.5, size, size); ctx.globalAlpha = 1; }
      }
    } else {
      const c = opts.fallback || '#9fb0c6';
      ctx.fillStyle = c;
      ctx.fillRect(-size * 0.16, -size * 0.2, size * 0.32, size * 0.4);
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(-size * 0.12, -size * 0.38, size * 0.24, size * 0.2);
    }
    ctx.restore();
  }

  /* 깃발 — 페넌트가 물결친다 */
  function drawBanner(ctx, x, baseY, h, color, now, opt) {
    opt = opt || {};
    const lw = Math.max(1, h * 0.055);
    ctx.strokeStyle = opt.pole || '#d9c9a0'; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(x, baseY); ctx.lineTo(x, baseY - h); ctx.stroke();
    ctx.fillStyle = opt.tip || '#e8c86a';
    ctx.fillRect(x - Math.max(1, h * 0.05), baseY - h - Math.max(1, h * 0.05), Math.max(2, h * 0.1), Math.max(2, h * 0.1));
    const segs = 3, wave = Math.sin(now * 5.5 + x * 0.06);
    for (let i = 0; i < segs; i++) {
      const yy = baseY - h + i * (h * 0.19);
      const w = h * 0.62 - i * h * 0.05;
      const wv = wave * h * 0.10 * (i + 1) / segs;
      ctx.fillStyle = i === 0 ? color : hexA(color, 0.82);
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy + wv);
      ctx.lineTo(x, yy + h * 0.19);
      ctx.closePath(); ctx.fill();
    }
  }

  function dustPuff(ctx, x, y, tp, k, a) {
    const s = Math.max(1, tp * 0.085 * (1 + k * 1.2));
    ctx.fillStyle = `rgba(208,192,156,${Math.max(0, a).toFixed(3)})`;
    ctx.fillRect(x - s / 2 + Math.sin(k * 6) * tp * 0.03, y - k * tp * 0.16, s, s);
  }

  /* ============================================================
   * v3 지형 — 24×24 픽셀 아트 타일 캐시
   * ============================================================ */
  const GRID = 24;
  const TC = {};
  const GRASS = {
    spring: { a: '#537d43', b: '#4a703a', c: '#5e8a4b', d: '#79a457' },
    summer: { a: '#456f38', b: '#3b622f', c: '#528143', d: '#649647' },
    autumn: { a: '#867741', b: '#776a37', c: '#9a874a', d: '#b0913d' },
    winter: { a: '#7d8b90', b: '#6d7b80', c: '#8f9da1', d: '#a9b7ba' },
  };
  const PAL = {
    plain: s => GRASS[s] || GRASS.spring,
    farm: s => s === 'winter' ? { a: '#8d8570', b: '#7d7662', c: '#9b9380', d: '#c9d3d6' } : { a: '#8a7a3c', b: '#7c6c34', c: '#96853f', d: '#c8a94e' },
    forest: s => s === 'winter' ? { a: '#4d5f5c', b: '#455654', c: '#576b66', d: '#7e928c' } : { a: '#2f5c3c', b: '#285034', c: '#356644', d: '#4b7d52' },
    mine: s => s === 'winter' ? { a: '#7b7f80', b: '#6d7172', c: '#878b8b', d: '#a9b0b0' } : { a: '#6f6a60', b: '#615c53', c: '#7b766b', d: '#8f8a7e' },
    ruin: s => s === 'winter' ? { a: '#6a5c7c', b: '#5e5170', c: '#75688a', d: '#a9a2bb' } : { a: '#5a4272', b: '#4e3963', c: '#654b7e', d: '#8b6fa8' },
    base: s => s === 'winter' ? { a: '#8b8168', b: '#7c7359', c: '#9a9077', d: '#b8b099' } : { a: '#7a6a48', b: '#6b5c3e', c: '#87764f', d: '#a89a6c' },
    river: s => s === 'winter' ? { a: '#9fc6da', b: '#8db6cc', c: '#bfdfef', d: '#eafaff' } : { a: '#295a76', b: '#214d66', c: '#34708c', d: '#69a8c2' },
    gorge: s => s === 'winter' ? { a: '#93b3c4', b: '#82a2b4', c: '#aed0df', d: '#e2f4ff' } : { a: '#5b5348', b: '#4c453b', c: '#6a6154', d: '#8a7f6d' },
    ford: s => s === 'winter' ? { a: '#7fa9bd', b: '#6d97ab', c: '#9cc3d6', d: '#dff2fb' } : { a: '#356a86', b: '#2d5d76', c: '#4a8aa8', d: '#8fc4d8' },
  };

  function P(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0)); }

  function terrainTile(type, variant, seasonId) {
    const key = type + '|' + variant + '|' + seasonId;
    let cv = TC[key];
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = GRID; cv.height = GRID;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    paintTerrain(c, type, variant, seasonId);
    TC[key] = cv;
    return cv;
  }

  function paintTerrain(c, type, v, sid) {
    const pal = (PAL[type] || PAL.plain)(sid);
    // 바탕 — 타일 경계가 보이지 않게 단색 + 은은한 반점만
    P(c, 0, 0, GRID, GRID, pal.a);
    for (let i = 0; i < 8; i++) {
      const bx = (hash(v * 17 + i * 3, i * 11 + 2) * 20) | 0;
      const by = (hash(i * 7 + 5, v * 13 + i) * 20) | 0;
      const bw = 2 + ((hash(i, v + i) * 4) | 0), bh = 1 + ((hash(v + i, i) * 3) | 0);
      P(c, bx, by, bw, bh, i % 2 ? 'rgba(0,0,0,.055)' : 'rgba(255,255,255,.035)');
    }
    for (let i = 0; i < 8; i++) {
      const bx = (hash(v * 5 + i * 13, i * 17 + 3) * 23) | 0;
      const by = (hash(i * 19 + 7, v * 3 + i) * 23) | 0;
      P(c, bx, by, 1, 1, i % 3 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.04)');
    }
    if (type === 'plain') {
      for (let i = 0; i < 6; i++) {
        const hx = (hash(v * 13 + i * 5, i * 7 + 1) * 20 + 2) | 0;
        const hy = (hash(i * 5 + 3, v * 11 + i * 3) * 16 + 6) | 0;
        P(c, hx, hy + 2, 1, 1, 'rgba(0,0,0,.14)');
        P(c, hx, hy, 1, 2, pal.d);
        P(c, hx + 1, hy - 1, 1, 1, pal.d);
      }
      if (v % 4 === 0) {
        const col = sid === 'winter' ? '#f4fbff' : (v % 8 === 0 ? '#ffd166' : '#f0a4c6');
        const fx = 4 + (v * 7) % 15, fy = 5 + (v * 5) % 13;
        P(c, fx, fy, 1, 2, '#4f7a3e'); P(c, fx, fy, 1, 1, col);
        P(c, fx + 3, fy + 1, 1, 2, '#4f7a3e'); P(c, fx + 3, fy + 1, 1, 1, col);
      }
      if (v % 5 === 0) { P(c, 16, 16, 4, 2, '#8f9188'); P(c, 16, 16, 3, 1, '#b8bab0'); P(c, 15, 18, 5, 1, 'rgba(0,0,0,.16)'); }
      if (v % 7 === 0) { P(c, 6, 18, 3, 1, 'rgba(0,0,0,.14)'); P(c, 7, 17, 2, 1, pal.d); }
    } else if (type === 'farm') {
      if (sid === 'winter') {
        for (let r = 0; r < 3; r++) { P(c, 2, 6 + r * 6, 20, 3, 'rgba(120,118,104,.45)'); P(c, 2, 6 + r * 6, 20, 1, 'rgba(240,248,250,.30)'); }
      } else {
        // 이랑(흙) + 벼 줄기
        for (let r = 0; r < 4; r++) {
          const y = 3 + r * 5;
          P(c, 1, y + 3, 22, 2, 'rgba(70,52,22,.42)');
          P(c, 1, y + 2, 22, 1, 'rgba(150,128,60,.35)');
          for (let x = 3; x < 21; x += 3) {
            P(c, x, y, 1, 3, '#8f7a33');
            P(c, x - 1, y - 1, 2, 1, '#c2a44b');
            P(c, x, y - 1, 1, 1, '#dcc06a');
          }
        }
        // 물결 하이라이트
        P(c, 4, 12, 7, 1, 'rgba(120,170,190,.18)');
        P(c, 13, 22, 6, 1, 'rgba(120,170,190,.14)');
      }
      P(c, 0, 0, 2, GRID, 'rgba(46,60,28,.26)');
      P(c, 22, 0, 2, GRID, 'rgba(46,60,28,.18)');
    } else if (type === 'forest') {
      const spots = [[5, 7], [13, 4], [18, 11], [7, 15], [15, 17], [21, 19]];
      spots.forEach(([px, py], i) => {
        if ((v + i * 3) % 6 === 0) return;
        pine(c, px, py, 6 + ((v + i) % 2), sid === 'winter');
      });
      P(c, 0, 22, GRID, 2, 'rgba(0,0,0,.16)');
    } else if (type === 'mine') {
      boulder(c, 3, 9, 8, 7);
      boulder(c, 13, 14, 9, 8);
      P(c, 2, 17, 6, 2, 'rgba(0,0,0,.22)');
      P(c, 0, 19, GRID, 1, 'rgba(0,0,0,.18)');
      for (let i = 0; i < 4; i++) {
        const gx = 4 + ((hash(v * 7 + i, i) * 16) | 0), gy = 6 + ((hash(i, v * 5 + i) * 12) | 0);
        P(c, gx, gy, 1, 1, '#ffd166');
      }
    } else if (type === 'river') {
      if (sid === 'winter') {
        // 빙판 — 이음매 없이 이어지는 두꺼운 얼음
        P(c, 0, 0, GRID, GRID, '#b9dcec');
        P(c, 0, 0, GRID, GRID, 'rgba(246,253,255,.22)');
        for (let i = 0; i < 4; i++) {
          const gx = 2 + ((hash(v * 11 + i, i * 7) * 17) | 0), gy = 3 + ((hash(i * 5, v * 9 + i) * 17) | 0);
          P(c, gx, gy, 5, 1, 'rgba(70,115,140,.30)');
          P(c, gx + 5, gy + 1, 2, 1, 'rgba(70,115,140,.22)');
          P(c, gx + 2, gy - 1, 1, 3, 'rgba(255,255,255,.55)');
        }
        P(c, 6, 19, 10, 1, 'rgba(255,255,255,.28)');
        P(c, 0, 0, GRID, 1, 'rgba(235,250,255,.35)');
      } else {
        P(c, 0, 0, GRID, GRID, '#265a76');
        for (let r = 0; r < 4; r++) {
          const y = 3 + r * 6 + ((v + r) % 2);
          P(c, 0, y, GRID, 3, 'rgba(58,124,152,.55)');
          P(c, 0, y + 1, GRID, 1, 'rgba(120,190,215,.45)');
          for (let x = 2 + ((v + r) % 3); x < 22; x += 7) P(c, x, y - 1, 2, 1, 'rgba(190,235,250,.55)');
        }
        P(c, 0, 0, GRID, 1, 'rgba(10,30,45,.5)');
        P(c, 0, GRID - 1, GRID, 1, 'rgba(10,30,45,.35)');
      }
    } else if (type === 'gorge') {
      if (sid === 'winter') {
        P(c, 0, 0, GRID, GRID, '#c2e1ee');
        P(c, 0, 0, GRID, GRID, 'rgba(248,254,255,.26)');
        P(c, 2, 2, 9, 20, 'rgba(176,205,219,.45)');
        P(c, 12, 4, 10, 18, 'rgba(170,201,216,.38)');
        for (let i = 0; i < 4; i++) {
          const gx = 2 + ((hash(v * 7 + i, i * 11) * 17) | 0), gy = 2 + ((hash(i * 9, v * 5 + i) * 17) | 0);
          P(c, gx, gy, 5, 1, 'rgba(70,115,140,.28)'); P(c, gx + 2, gy + 1, 1, 3, 'rgba(70,115,140,.2)');
        }
        P(c, 3, 8, 3, 1, 'rgba(255,255,255,.5)');
      } else {
        P(c, 0, 0, GRID, GRID, '#5b5348');
        // 절벽 면과 틈
        P(c, 1, 2, 9, 20, '#6c6355'); P(c, 1, 2, 2, 20, '#8a7f6d'); P(c, 8, 2, 2, 20, '#453f36');
        P(c, 12, 6, 10, 16, '#655c4e'); P(c, 12, 6, 2, 16, '#877c69'); P(c, 20, 6, 2, 16, '#443e35');
        P(c, 10, 0, 2, GRID, 'rgba(20,16,12,.5)');
        for (let i = 0; i < 5; i++) {
          const gx = 3 + ((hash(v + i, i * 3) * 16) | 0), gy = 4 + ((hash(i * 7, v + i) * 14) | 0);
          P(c, gx, gy, 1, 3, 'rgba(30,25,20,.35)');
        }
        P(c, 0, 20, GRID, 4, 'rgba(20,16,12,.28)');
      }
    } else if (type === 'ruin') {
      // 바닥 cracks
      for (let i = 0; i < 5; i++) {
        const gx = (hash(v + i, i * 3) * 18 + 2) | 0, gy = (hash(i * 3, v + i) * 12 + 2) | 0;
        P(c, gx, gy, 3, 1, 'rgba(30,18,44,.45)'); P(c, gx + 3, gy + 1, 2, 1, 'rgba(30,18,44,.35)');
      }
      // 석조 단
      P(c, 2, 14, 20, 3, '#8b83a0'); P(c, 2, 14, 20, 1, '#b3acc4'); P(c, 2, 16, 20, 1, '#5d5674');
      P(c, 4, 17, 16, 3, '#7a7291'); P(c, 4, 17, 16, 1, '#9d95b0'); P(c, 4, 19, 16, 1, '#4f4866');
      P(c, 6, 20, 12, 2, '#6b6382'); P(c, 6, 20, 12, 1, '#8b83a0');
      // 부러진 기둥
      column(c, 4, 5, 3); column(c, 17, 7, 3);
      // 중앙 룬
      P(c, 10, 13, 4, 1, 'rgba(200,170,255,.35)');
      P(c, 11, 12, 2, 3, 'rgba(220,200,255,.45)');
    } else if (type === 'base') {
      // 성벽 그림자 · 진입로
      P(c, 1, 18, 22, 3, 'rgba(0,0,0,.26)');
      P(c, 10, 17, 4, 7, '#a08a58'); P(c, 10, 17, 4, 1, '#bda772');
      P(c, 11, 19, 2, 1, 'rgba(90,70,40,.45)');
      // 성벽 몸체 + 직사각 벽돌
      P(c, 3, 12, 18, 6, '#8b8371'); P(c, 3, 12, 18, 1, '#b3ab95'); P(c, 3, 17, 18, 1, '#615948');
      for (let y = 13; y < 17; y += 2) for (let x = 3 + (y % 4 === 1 ? 1 : 0); x < 21; x += 3) P(c, x, y, 1, 1, 'rgba(56,48,36,.32)');
      // 여장
      for (let x = 2; x < 21; x += 3) { P(c, x, 10, 2, 2, '#958c78'); P(c, x, 10, 2, 1, '#bcb49d'); }
      // 성루(중앙 누각) — 팔작지붕
      P(c, 6, 6, 12, 1, '#7a2c20'); P(c, 7, 5, 10, 1, '#8d3728'); P(c, 8, 4, 8, 1, '#9c4230');
      P(c, 5, 7, 14, 1, '#5f2218'); P(c, 6, 8, 12, 1, '#6d2a1e');
      P(c, 9, 8, 1, 1, '#e8c86a'); P(c, 12, 8, 1, 1, '#e8c86a'); P(c, 14, 8, 1, 1, '#e8c86a');
      P(c, 7, 8, 10, 4, '#9a9180'); P(c, 7, 8, 10, 1, '#c0b8a4');
      P(c, 8, 9, 2, 2, '#2a241c'); P(c, 11, 9, 2, 2, '#2a241c'); P(c, 14, 9, 2, 2, '#2a241c');
      // 좌우 망루
      P(c, 1, 7, 5, 11, '#968d79'); P(c, 1, 7, 5, 1, '#bcb49d'); P(c, 1, 17, 5, 1, '#6b6353');
      P(c, 18, 7, 5, 11, '#968d79'); P(c, 18, 7, 5, 1, '#bcb49d'); P(c, 18, 17, 5, 1, '#6b6353');
      P(c, 0, 5, 7, 2, '#7a2c20'); P(c, 1, 4, 5, 1, '#8d3728');
      P(c, 17, 5, 7, 2, '#7a2c20'); P(c, 18, 4, 5, 1, '#8d3728');
      P(c, 3, 10, 1, 3, '#2a241c'); P(c, 20, 10, 1, 3, '#2a241c');
      P(c, 2, 9, 3, 1, '#6b6353'); P(c, 19, 9, 3, 1, '#6b6353');
      // 성문
      P(c, 9, 13, 6, 5, '#3a2f22'); P(c, 10, 13, 4, 5, '#241b12');
      P(c, 10, 12, 4, 1, '#40352a'); P(c, 9, 14, 1, 1, '#241b12'); P(c, 14, 14, 1, 1, '#241b12');
      P(c, 10, 15, 1, 1, '#c9a544'); P(c, 13, 15, 1, 1, '#c9a544'); P(c, 11, 16, 2, 1, '#3a2f22');
    }
    if (sid === 'winter') {
      for (let i = 0; i < 12; i++) {
        const hx = (hash(i * 3 + v, v * 5 + i) * 23) | 0, hy = (hash(v * 9 + i, i * 7) * 23) | 0;
        P(c, hx, hy, 2, 1, 'rgba(238,247,252,.55)');
      }
      P(c, 0, 0, GRID, GRID, 'rgba(226,240,246,.10)');
    }
  }

  function pine(c, x, y, h, snow) {
    P(c, x - 2, y + 1, 5, 2, 'rgba(0,0,0,.28)');
    P(c, x, y, 1, 3, '#4a3320');
    for (let i = 0; i < 3; i++) {
      const w = (3 - i) * 2 + 1, yy = y - 2 - i * 2;
      P(c, x - (w >> 1), yy, w, 2, i === 0 ? '#1d4b30' : i === 1 ? '#24593a' : '#2c6642');
      P(c, x - (w >> 1), yy, 1, 2, 'rgba(160,225,170,.24)');
    }
    if (snow) P(c, x - 1, y - 7, 3, 1, 'rgba(240,250,255,.85)');
    P(c, x, y - 6, 1, 1, 'rgba(210,240,220,.35)');
  }

  function boulder(c, x, y, w, h) {
    P(c, x + 1, y + h - 1, w - 1, 1, 'rgba(0,0,0,.28)');
    P(c, x, y + 1, w, h - 2, '#726d63');
    P(c, x + 1, y, w - 3, 2, '#8a857a');
    P(c, x, y + 1, 2, 1, '#8a857a');
    P(c, x + 1, y + 1, w - 4, 1, '#a09b8f');
    P(c, x + w - 3, y + 2, 2, 2, '#5d584f');
    P(c, x + 2, y + h - 3, 3, 1, '#857f74');
  }

  function column(c, x, y, w) {
    P(c, x + w, y + w - 1, 2, 1, 'rgba(0,0,0,.25)');
    P(c, x, y, w, 11, '#9b93ad'); P(c, x, y, 1, 11, '#c0b9d2'); P(c, x + w - 1, y, 1, 11, '#6e6684');
    P(c, x, y - 1, w, 1, '#b3acc4');
    P(c, x, y + 2, w, 1, 'rgba(90,80,110,.35)');
    P(c, x - 1, y + 11, w + 2, 2, '#8b83a0'); P(c, x - 1, y + 11, w + 2, 1, '#b3acc4');
  }

  /* ============================================================
   * 지도 그리기
   * ============================================================ */
  /* v11 · 지도 위 미니 교전 연출 — 타일 위 HP 바 두 줄 + 칼 교차 + 병력 손실 숫자 */
  function battleMiniSides(b) {
    const tl = b.tl;
    if (!tl || !tl.frames || !tl.frames.length) return null;
    const t = Math.max(0, Math.min(b.t || 0, tl.dur || 0));
    const fi = Math.min(tl.frames.length - 1, Math.floor(t / 0.1));
    const fr = tl.frames[fi] || tl.frames[tl.frames.length - 1];
    const p = b.pSide || 'a';
    return {
      fr,
      mineHp: p === 'a' ? fr.ah : fr.bh,
      foeHp: p === 'a' ? fr.bh : fr.ah,
      mineMax: (p === 'a' ? tl.a.maxHp : tl.b.maxHp) || 1,
      foeMax: (p === 'a' ? tl.b.maxHp : tl.a.maxHp) || 1,
      minePer: (p === 'a' ? tl.a.hpPer : tl.b.hpPer) || 50,
      foePer: (p === 'a' ? tl.b.hpPer : tl.a.hpPer) || 50,
    };
  }
  function drawBattleMiniFx(ctx, b, o, tp, now) {
    const st = battleMiniSides(b);
    if (!st) return;
    const tileX = o.x + b.x * tp, tileY = o.y + b.y * tp;
    const px = tileX + tp * 0.5, py = tileY + tp * 0.5;
    /* HP 바 두 줄 — 타일 위쪽에 겹쳐 그린다 */
    const bw = tp * 0.84, bh = Math.max(2, tp * 0.07);
    const bx = px - bw / 2, by = tileY + tp * 0.05;
    const bar = (ratio, color, y0) => {
      const w = Math.max(0, Math.min(1, ratio)) * bw;
      ctx.fillStyle = 'rgba(5,7,5,.82)';
      ctx.fillRect(bx - 1, y0 - 1, bw + 2, bh + 2);
      ctx.fillStyle = color;
      ctx.fillRect(bx, y0, w, bh);
      ctx.strokeStyle = 'rgba(255,232,170,.32)';
      ctx.lineWidth = Math.max(0.6, tp * 0.012);
      ctx.strokeRect(bx - 1, y0 - 1, bw + 2, bh + 2);
    };
    bar(st.mineHp / st.mineMax, '#5fd07a', by);
    bar(st.foeHp / st.foeMax, '#ff6a5a', by + bh + Math.max(1, tp * 0.035));
    /* 칼 교차 — 공격 틱에 맞춰 흔들린다 */
    const beat = Math.sin(now * 5.6);
    const arm = tp * 0.21 * (0.86 + 0.14 * Math.abs(beat));
    const cy = py - tp * 0.16;
    const drawBlades = (color, lw) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(px - arm, cy - arm); ctx.lineTo(px + arm, cy + arm);
      ctx.moveTo(px + arm, cy - arm); ctx.lineTo(px - arm, cy + arm);
      ctx.stroke();
      /* 손잡이 */
      ctx.beginPath();
      ctx.moveTo(px - arm * 0.82, cy - arm * 0.52); ctx.lineTo(px - arm * 0.52, cy - arm * 0.82);
      ctx.moveTo(px + arm * 0.82, cy - arm * 0.52); ctx.lineTo(px + arm * 0.52, cy - arm * 0.82);
      ctx.stroke();
    };
    ctx.save();
    ctx.translate(px, cy);
    ctx.rotate(beat * 0.11);
    ctx.translate(-px, -cy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawBlades('rgba(0,0,0,.62)', Math.max(2.4, tp * 0.1));
    drawBlades('rgba(255,240,205,.95)', Math.max(1.1, tp * 0.05));
    ctx.restore();
    /* 중앙 타격 섬광 */
    const flash = Math.max(0, 1 - ((now * 2.4) % 1) * 1.6);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,236,180,${0.55 * flash})`;
      ctx.beginPath(); ctx.arc(px, cy, Math.max(1.2, tp * 0.09 * flash), 0, Math.PI * 2); ctx.fill();
    }
    /* 병력 손실 숫자 — 간소화(팝업 없음)일 때만 지도에 띄운다 */
    if (!UI.isQuietBattle(b) || b.done) return;
    if (!b._mini) b._mini = { ah: st.fr.ah, bh: st.fr.bh, at: 0 };
    const lostMine = Math.max(0, b._mini.ah - st.fr.ah);
    const lostFoe = Math.max(0, b._mini.bh - st.fr.bh);
    if ((lostMine > 0 || lostFoe > 0) && now - b._mini.at > 0.42) {
      b._mini.at = now;
      const p = b.pSide || 'a';
      const dm = Math.ceil(lostMine / st.minePer), df = Math.ceil(lostFoe / st.foePer);
      const mineCol = p === 'a' ? '#9be86a' : '#ff9a8a';
      const foeCol = p === 'a' ? '#ff9a8a' : '#9be86a';
      if (dm > 0) UI.fx.push({ k: 'text', x: b.x - 0.22, y: b.y - 0.1, t: 0, life: 0.85, text: '-' + dm, color: mineCol });
      if (df > 0) UI.fx.push({ k: 'text', x: b.x + 0.30, y: b.y - 0.1, t: 0, life: 0.85, text: '-' + df, color: foeCol });
    }
    b._mini.ah = st.fr.ah; b._mini.bh = st.fr.bh;
  }

  UI.draw = function () {
    const g = UI.game, ctx = UI.ctx;
    if (!g || !g.s) return;
    const dpr = UI.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, UI.w, UI.h);

    const o = UI.origin(), tp = o.tp;
    const W = YJEngine.W, H = YJEngine.H;
    const now = performance.now() / 1000;
    const season = g.season();

    drawMapFrame(ctx, o, tp, W, H, now);

    // ---- 지형 타일 (캐시 blit) ----
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        if (!t) continue;
        const px = o.x + x * tp, py = o.y + y * tp;
        const tile = terrainTile(t.t, (x * 7 + y * 13) % 8, season.id);
        ctx.drawImage(tile, px, py, tp + 0.5, tp + 0.5);
      }
    }

    // ---- 영토: 은은한 세력색 + 외곽 국경선 ----
    drawTerritory(ctx, g, o, tp, W, H);

    // ---- 선택 / 출진 가능 ----
    const sq = g.activeSquad();
    if (UI.sel) {
      const px = o.x + UI.sel.x * tp, py = o.y + UI.sel.y * tp;
      const pulse = 0.6 + 0.4 * Math.sin(now * 5);
      ctx.fillStyle = hexA('#ffe6a2', 0.10 + 0.06 * pulse);
      ctx.fillRect(px, py, tp, tp);
      ctx.strokeStyle = hexA('#ffe6a2', 0.55 + 0.4 * pulse);
      ctx.lineWidth = Math.max(1.5, tp * 0.07);
      const c = tp * 0.3;
      [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]].forEach(([ax, ay, sx, sy]) => {
        const cx = px + ax * tp, cy = py + ay * tp;
        ctx.beginPath();
        ctx.moveTo(cx + sx * c, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * c);
        ctx.stroke();
      });
    }
    let atkSet = null;
    if (sq && sq.state === 'idle') {
      const tn = performance.now();
      if (!UI._atk || tn - UI._atkAt > 400 || UI._atkKey !== sq.x + ':' + sq.y + ':' + sq.count) {
        const set = new Set();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (g.s.tiles[y * W + x].owner === 'p') continue;
          if (g.canAttack(sq, x, y).ok) set.add(y * W + x);
        }
        UI._atk = set; UI._atkAt = tn; UI._atkKey = sq.x + ':' + sq.y + ':' + sq.count;
      }
      atkSet = UI._atk;
    }
    if (atkSet) {
      atkSet.forEach(idx => {
        const x = idx % W, y = Math.floor(idx / W);
        const px = o.x + x * tp, py = o.y + y * tp;
        const a = 0.34 + 0.24 * Math.sin(now * 3.6 + (x + y) * 0.7);
        const s = tp * 0.11;
        ctx.fillStyle = hexA('#ffcf7a', a);
        [[0.16, 0.16], [0.84, 0.16], [0.16, 0.84], [0.84, 0.84]].forEach(([fx, fy]) => {
          ctx.fillRect(px + fx * tp - s / 2, py + fy * tp - s / 2, s, s);
        });
      });
    }

    // ---- 구조물 위 장식 (깃발 · 오라 · 봉화 · 벼 물결) ----
    drawTileOverlays(ctx, g, o, tp, W, H, now, season);

    // ---- 유적/본진 이름표 ----
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (tp >= 13) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        if (t.t !== 'ruin' && t.t !== 'base') continue;
        const px = o.x + x * tp, py = o.y + y * tp;
        const nm = t.t === 'ruin' ? g.ruinName(x, y) : (g.factionOf(t.owner) || {}).place || '';
        if (!nm) continue;
        const fh = Math.max(9, tp * 0.3);
        const tw = Math.min(tp * 1.5, ctx.measureText(nm).width + 8);
        ctx.font = `700 ${Math.max(7, Math.round(tp * 0.24))}px 'Gowun Dodum',sans-serif`;
        ctx.fillStyle = 'rgba(12,8,6,.72)';
        ctx.fillRect(px + tp / 2 - tw / 2, py + tp - fh, tw, fh);
        ctx.fillStyle = 'rgba(232,200,106,.35)';
        ctx.fillRect(px + tp / 2 - tw / 2, py + tp - fh, tw, 1);
        ctx.fillStyle = t.t === 'ruin' ? '#ffe3a8' : '#dfe8ff';
        ctx.fillText(nm, px + tp / 2, py + tp - fh / 2 + 0.5);
      }
    }
    drawLevelPips(ctx, g, o, tp, W, H);

    // ---- 돌발 이벤트 ----
    (g.s.events || []).forEach(ev => {
      const E = YD.EVENTS.find(e => e.id === ev.type) || {};
      const cx = o.x + (ev.x + 0.5) * tp, cy = o.y + (ev.y + 0.5) * tp;
      const col = E.color || '#c9a7ff';
      const pulse = 0.55 + 0.35 * Math.sin(now * 4 + ev.id);
      const bob = Math.sin(now * 2.4 + ev.id) * tp * 0.05;
      const R = tp * 0.44;
      ctx.fillStyle = 'rgba(10,6,16,.55)';
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = hexA(col, pulse);
      ctx.lineWidth = Math.max(1.5, tp * 0.085);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([tp * 0.13, tp * 0.13]);
      ctx.strokeStyle = hexA(col, pulse * 0.6);
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.28, now * 1.2, now * 1.2 + Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.max(10, Math.round(tp * 0.4))}px 'Jua',sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((E.name || '돌발').slice(0, 1), cx, cy + bob);
      if (tp >= 15) {
        const label = E.name || '돌발';
        ctx.font = `700 ${Math.max(7, Math.round(tp * 0.24))}px 'Gowun Dodum',sans-serif`;
        const w = Math.min(tp * 1.7, ctx.measureText(label).width + 8);
        const lx = Math.min(Math.max(cx, w / 2 + 2), UI.w - w / 2 - 2);
        const ly = cy + tp * 0.62;
        ctx.fillStyle = 'rgba(10,8,16,.80)';
        ctx.fillRect(lx - w / 2, ly - tp * 0.15, w, tp * 0.3);
        ctx.fillStyle = col;
        ctx.fillText(label, lx, ly);
      }
    });

    // ---- 적 행군 (경로 + 행군 대열) ----
    (g.s.aiMarches || []).forEach(m => {
      const ax = o.x + (m.from.x + 0.5) * tp, ay = o.y + (m.from.y + 0.5) * tp;
      const bx = o.x + (m.to.x + 0.5) * tp, by = o.y + (m.to.y + 0.5) * tp;
      const p = Math.max(0, Math.min(1, m.t / m.dur));
      const color = m.color || '#e8524a';
      const tgt = g.tile(m.to.x, m.to.y);
      const hostile = tgt && (tgt.owner === 'p' || tgt.t === 'ruin');
      // 경로
      ctx.strokeStyle = hexA(color, 0.55);
      ctx.lineWidth = Math.max(2, tp * 0.10);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = hexA(color, 0.95);
      ctx.lineWidth = Math.max(1.2, tp * 0.055);
      ctx.setLineDash([tp * 0.2, tp * 0.16]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.setLineDash([]);
      // 목표 지점 표식
      const ang = Math.atan2(by - ay, bx - ax);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(ang) * tp * 0.18, by + Math.sin(ang) * tp * 0.18);
      ctx.lineTo(bx + Math.cos(ang + 2.5) * tp * 0.3, by + Math.sin(ang + 2.5) * tp * 0.3);
      ctx.lineTo(bx + Math.cos(ang - 2.5) * tp * 0.3, by + Math.sin(ang - 2.5) * tp * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = hexA(color, hostile ? 0.9 : 0.5);
      ctx.lineWidth = Math.max(1, tp * 0.06);
      ctx.beginPath(); ctx.arc(bx, by, tp * (0.34 + 0.1 * Math.sin(now * 6)), 0, Math.PI * 2); ctx.stroke();
      // 행군 대열
      const mx = ax + (bx - ax) * p, my = ay + (by - ay) * p;
      const ai = g.s.ai.find(a => a.id === m.ai) || {};
      drawColumn(ctx, mx, my, ang, tp, ai.unit || 'cavalry', ai.color || color, now, { tint: 0.26 });
      if (tp >= 14) {
        const left = Math.max(0, m.dur - m.t).toFixed(1);
        ctx.font = `700 ${Math.max(8, Math.round(tp * 0.26))}px 'Gowun Dodum',sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 3;
        ctx.strokeText(left + '초', mx, my - tp * 0.72);
        ctx.fillStyle = hostile ? '#ffd9c0' : 'rgba(255,255,255,.78)';
        ctx.fillText(left + '초', mx, my - tp * 0.72);
      }
    });

    // ---- 아군 부대 ----
    g.s.squads.forEach(s2 => {
      if (s2.march) {
        const f = s2.march.from, to = s2.march.to, p = Math.min(1, s2.march.t / s2.march.dur);
        const ax = o.x + (f.x + 0.5) * tp, ay = o.y + (f.y + 0.5) * tp;
        const bx = o.x + (to.x + 0.5) * tp, by = o.y + (to.y + 0.5) * tp;
        ctx.strokeStyle = 'rgba(255,230,170,.30)';
        ctx.lineWidth = Math.max(1.5, tp * 0.09);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,240,200,.66)';
        ctx.lineWidth = Math.max(1, tp * 0.045);
        ctx.setLineDash([tp * 0.16, tp * 0.2]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.setLineDash([]);
        const cx = ax + (bx - ax) * p, cy = ay + (by - ay) * p;
        const ang = Math.atan2(by - ay, bx - ax);
        drawColumn(ctx, cx, cy, ang, tp, s2.unit, s2.march.defend ? '#7fd0ff' : UI.game.playerColor(), now, {});
      } else if (s2.state === 'idle') {
        const cx = o.x + (s2.x + 0.5) * tp, cy = o.y + (s2.y + 0.5) * tp;
        drawSquadToken(ctx, s2, cx, cy, tp, now);
      }
    });

    // ---- 교전 중 타일 표시 (v11 — 칼 교차 · HP 바 · 데미지 숫자) ----
    if (g.s.activeBattle && !g.s.activeBattle.done) {
      const b = g.s.activeBattle;
      const px = o.x + (b.x + 0.5) * tp, py = o.y + (b.y + 0.5) * tp;
      const pulse = 0.4 + 0.35 * Math.sin(now * 14);
      ctx.strokeStyle = `rgba(255,180,90,${pulse})`; ctx.lineWidth = Math.max(1.5, tp * 0.1);
      ctx.beginPath(); ctx.arc(px, py, tp * (0.55 + 0.12 * Math.sin(now * 9)), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255,120,60,${0.10 + 0.06 * Math.sin(now * 9)})`;
      ctx.beginPath(); ctx.arc(px, py, tp * 0.7, 0, Math.PI * 2); ctx.fill();
      drawBattleMiniFx(ctx, b, o, tp, now);
    }

    // ---- 겨울 눈 ----
    if (season.id === 'winter') {
      for (let i = 0; i < 26; i++) {
        const sx = (hash(i, 3) * UI.w + Math.sin(now * 0.7 + i) * 12) % UI.w;
        const sy = (hash(5, i) * UI.h + now * (6 + (i % 5) * 2)) % UI.h;
        ctx.fillStyle = 'rgba(240,250,255,.45)';
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }
      ctx.fillStyle = 'rgba(190,225,245,.05)';
      ctx.fillRect(o.x, o.y, W * tp, H * tp);
    }

    // ---- fx ----
    for (let i = UI.fx.length - 1; i >= 0; i--) {
      const f = UI.fx[i];
      f.t += 1 / 60;
      if (f.t >= f.life) { UI.fx.splice(i, 1); continue; }
      const k = f.t / f.life;
      if (f.k === 'ring') {
        const px = o.x + (f.x + 0.5) * tp, py = o.y + (f.y + 0.5) * tp;
        ctx.strokeStyle = hexA(f.good ? '#8ef0bb' : '#ff8a7a', 1 - k);
        ctx.lineWidth = Math.max(1, tp * 0.11);
        ctx.beginPath(); ctx.arc(px, py, tp * (0.3 + k * 0.8), 0, Math.PI * 2); ctx.stroke();
      } else if (f.k === 'text') {
        const px = o.x + (f.x + 0.5) * tp, py = o.y + (f.y + 0.2) * tp - k * tp * 1.1;
        ctx.font = `700 ${Math.max(9, Math.round(tp * 0.5))}px 'Jua',sans-serif`;
        ctx.textAlign = 'center';
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 3;
        ctx.strokeText(f.text, px, py);
        ctx.fillStyle = f.color || '#ffd166';
        ctx.fillText(f.text, px, py);
        ctx.globalAlpha = 1;
      } else if (f.k === 'reward') {
        /* v12 — 점령 보상: 숫자가 툭 튀어나와 위로 솟는다 (0.9초), 화면 폭보다 길으면 글자를 줄인다 */
        const px = o.x + (f.x + 0.5) * tp;
        const rise = k * tp * 1.9;
        const scale = k < 0.16 ? 0.55 + (k / 0.16) * 0.65 : 1.18 - Math.min(0.14, (k - 0.16) * 0.5);
        const baseFs = Math.max(9, Math.round(tp * 0.40 * scale));
        const alpha = k < 0.70 ? 1 : Math.max(0, 1 - (k - 0.70) / 0.30);
        const maxW = Math.max(90, UI.w * 0.92);
        ctx.textAlign = 'center';
        (f.lines || []).forEach((ln, i) => {
          let fs = i === 0 ? baseFs : Math.max(8, Math.round(baseFs * 0.72));
          const py = o.y + (f.y + 0.30) * tp - rise - i * baseFs * 1.20;
          ctx.font = `800 ${fs}px 'Jua',sans-serif`;
          const w = ctx.measureText(ln).width;
          if (w > maxW && w > 0) {
            fs = Math.max(8, Math.floor(fs * maxW / w));
            ctx.font = `800 ${fs}px 'Jua',sans-serif`;
          }
          ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(2, fs * 0.30);
          ctx.strokeStyle = 'rgba(0,0,0,.82)';
          ctx.strokeText(ln, px, py);
          ctx.fillStyle = i === 0 ? '#ffe08a' : '#ffd166';
          ctx.fillText(ln, px, py);
        });
        ctx.globalAlpha = 1;
      } else if (f.k === 'fly') {
        /* v12 — 자원 아이콘이 타일에서 위로 솟아 흩어지며 사라진다 */
        const px = o.x + (f.x + 0.5 + (f.vx || 0) * k) * tp;
        const py = o.y + (f.y + 0.42) * tp - k * tp * (f.up || 1.6);
        ctx.globalAlpha = Math.max(0, 1 - k * k);
        ctx.textAlign = 'center';
        ctx.font = `${Math.max(9, Math.round(tp * 0.46))}px sans-serif`;
        ctx.fillText(f.icon || '★', px, py);
        ctx.globalAlpha = 1;
      } else if (f.k === 'spark') {
        const px = o.x + (f.x + f.vx * k) * tp, py = o.y + (f.y + (f.vy * k + 0.35 * k * k)) * tp;
        ctx.fillStyle = hexA(f.good ? '#ffe6a2' : '#ff9a8a', 1 - k);
        const s = Math.max(1, tp * 0.12);
        ctx.fillRect(px - s / 2, py - s / 2, s, s);
      }
    }

    // ---- 좌표 (확대 시) ----
    if (tp >= 30) {
      ctx.font = `${Math.round(tp * 0.2)}px monospace`;
      ctx.fillStyle = 'rgba(255,236,190,.25)';
      ctx.textAlign = 'center';
      for (let i = 0; i < W; i++) {
        ctx.fillText(String(i), o.x + (i + 0.5) * tp, o.y - tp * 0.28);
        ctx.fillText(String(i), o.x - tp * 0.32, o.y + (i + 0.5) * tp);
      }
    }
  };

  /* 지도 바깥 틀 — 흑목 + 청동 + 금테 */
  function drawMapFrame(ctx, o, tp, W, H, now) {
    ctx.fillStyle = '#0b0806';
    ctx.fillRect(0, 0, UI.w, UI.h);
    const vg = ctx.createRadialGradient(UI.w / 2, UI.h / 2, Math.min(UI.w, UI.h) * 0.16, UI.w / 2, UI.h / 2, Math.max(UI.w, UI.h) * 0.78);
    vg.addColorStop(0, 'rgba(74,48,24,.22)');
    vg.addColorStop(1, 'rgba(0,0,0,.70)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, UI.w, UI.h);

    const x0 = o.x - tp * 0.5, y0 = o.y - tp * 0.5, w = W * tp + tp, h = H * tp + tp;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(x0 + tp * 0.07, y0 + tp * 0.09, w, h);
    ctx.fillStyle = '#0a0d0a';
    ctx.fillRect(x0, y0, w, h);
    // 청동 3중 테
    ctx.strokeStyle = '#4d3818'; ctx.lineWidth = Math.max(4, tp * 0.36);
    ctx.strokeRect(x0, y0, w, h);
    ctx.strokeStyle = '#a9834a'; ctx.lineWidth = Math.max(1.5, tp * 0.11);
    ctx.strokeRect(x0, y0, w, h);
    ctx.strokeStyle = 'rgba(255,226,160,.45)'; ctx.lineWidth = Math.max(1, tp * 0.035);
    ctx.strokeRect(x0 + tp * 0.13, y0 + tp * 0.13, w - tp * 0.26, h - tp * 0.26);
    // 모서리 금장식
    const cs = Math.max(5, tp * 0.55);
    [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]].forEach(([cx, cy, sx, sy]) => {
      ctx.fillStyle = '#b08a4a';
      ctx.fillRect(sx > 0 ? cx - cs * 0.2 : cx - cs * 0.8, sy > 0 ? cy - cs * 0.2 : cy - cs * 0.8, cs, cs * 0.22);
      ctx.fillRect(sx > 0 ? cx - cs * 0.2 : cx - cs * 0.8, sy > 0 ? cy - cs * 0.2 : cy - cs * 0.8, cs * 0.22, cs);
      ctx.fillStyle = '#e8c86a';
      ctx.fillRect(sx > 0 ? cx + cs * 0.1 : cx - cs * 0.35, sy > 0 ? cy + cs * 0.1 : cy - cs * 0.35, cs * 0.25, cs * 0.25);
      ctx.fillStyle = 'rgba(255,240,200,.35)';
      ctx.fillRect(sx > 0 ? cx + cs * 0.1 : cx - cs * 0.35, sy > 0 ? cy + cs * 0.1 : cy - cs * 0.35, cs * 0.25, cs * 0.08);
    });
  }

  /* 영토 — 같은 세력 타일끼리 이어지는 국경선 */
  function drawTerritory(ctx, g, o, tp, W, H) {
    const segs = {};
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        if (!t.owner) continue;
        const col = g.ownerColor(t.owner);
        if (!col) continue;
        const px = o.x + x * tp, py = o.y + y * tp;
        ctx.fillStyle = hexA(col, 0.075);
        ctx.fillRect(px, py, tp, tp);
        const same = (dx, dy) => {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false;
          return g.s.tiles[ny * W + nx].owner === t.owner;
        };
        const s = segs[col] || (segs[col] = []);
        if (!same(0, -1)) s.push([px, py, px + tp, py]);
        if (!same(0, 1)) s.push([px, py + tp, px + tp, py + tp]);
        if (!same(-1, 0)) s.push([px, py, px, py + tp]);
        if (!same(1, 0)) s.push([px + tp, py, px + tp, py + tp]);
      }
    }
    Object.keys(segs).forEach(col => {
      const arr = segs[col];
      if (!arr.length) return;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      arr.forEach(([x1, y1, x2, y2]) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); });
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = Math.max(5, tp * 0.30);
      ctx.stroke();
      ctx.strokeStyle = hexA(col, 0.20);
      ctx.lineWidth = Math.max(3, tp * 0.18);
      ctx.stroke();
      ctx.strokeStyle = hexA(col, 0.82);
      ctx.lineWidth = Math.max(1.2, tp * 0.06);
      ctx.stroke();
      ctx.lineCap = 'butt';
    });
  }

  /* 구조물 위 애니메이션 */
  function drawTileOverlays(ctx, g, o, tp, W, H, now, season) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = g.s.tiles[y * W + x];
        const px = o.x + x * tp, py = o.y + y * tp;
        if (t.t === 'base') {
          const col = g.ownerColor(t.owner) || '#9aa6bd';
          drawBanner(ctx, px + tp * 0.26, py + tp * 0.52, tp * 0.72, col, now + x * 0.3);
          // 성문 앞 횃불
          const fl = 0.6 + 0.4 * Math.sin(now * 9 + x);
          ctx.fillStyle = `rgba(255,170,70,${0.5 + fl * 0.4})`;
          ctx.fillRect(px + tp * 0.42, py + tp * 0.62, Math.max(1, tp * 0.05), Math.max(1, tp * 0.05));
          ctx.fillRect(px + tp * 0.58, py + tp * 0.62, Math.max(1, tp * 0.05), Math.max(1, tp * 0.05));
        } else if (t.t === 'ruin') {
          const locked = !g.ruinsOpen();
          const cx = px + tp * 0.5, cy = py + tp * 0.58;
          const pulse = 0.5 + 0.5 * Math.sin(now * 2.2 + x * 0.7 + y);
          const rad = ctx.createRadialGradient(cx, cy, tp * 0.05, cx, cy, tp * 0.62);
          const base = locked ? '120,110,150' : '200,170,255';
          rad.addColorStop(0, `rgba(${base},${0.34 + 0.18 * pulse})`);
          rad.addColorStop(1, `rgba(${base},0)`);
          ctx.fillStyle = rad;
          ctx.beginPath(); ctx.arc(cx, cy, tp * 0.62, 0, Math.PI * 2); ctx.fill();
          // 떠오르는 룬 입자
          for (let i = 0; i < 3; i++) {
            const k = ((now * 0.34 + i * 0.33 + (x + y) * 0.11) % 1);
            ctx.fillStyle = `rgba(${base},${(1 - k) * 0.7})`;
            const s = Math.max(1, tp * 0.05);
            ctx.fillRect(cx + Math.sin((i + 1) * 2 + now) * tp * 0.22, cy - k * tp * 0.62, s, s);
          }
          if (locked) {
            // v7 · 잠금 표시(자물쇠) — OS 이모지 대신 직접 그린다
            const lw = tp * 0.18, lh = tp * 0.14, lx = px + tp * 0.5, ly = py + tp * 0.24;
            ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, tp * 0.03);
            ctx.beginPath(); ctx.arc(lx, ly - lh * 0.55, lw * 0.34, Math.PI, 0); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.55)';
            ctx.fillRect(lx - lw * 0.5, ly - lh * 0.55, lw, lh);
          }
        } else if (t.t === 'ford') {
          if (tp < 10) continue;
          // v5 · 여울 — 잔잔한 물 + 징검다리 (사계절 건널 수 있다)
          const fsh = Math.sin(now * 1.8 + x * 0.9 + y * 0.5);
          ctx.fillStyle = `rgba(220,242,255,${0.10 + 0.06 * fsh})`;
          ctx.fillRect(px, py, tp, tp);
          const rr = Math.max(1, tp * 0.13);
          [[0.28, 0.32], [0.62, 0.5], [0.38, 0.72]].forEach(([fx, fy], i) => {
            ctx.fillStyle = i % 2 ? 'rgba(214,204,184,.88)' : 'rgba(178,168,148,.88)';
            ctx.beginPath(); ctx.ellipse(px + tp * fx, py + tp * fy, rr, rr * 0.68, 0, 0, Math.PI * 2); ctx.fill();
          });
          if (tp >= 16) {
            ctx.font = `${Math.max(7, Math.round(tp * 0.22))}px 'Gowun Dodum',sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.globalAlpha = 0.8; ctx.fillStyle = '#e8f7ff';
            ctx.fillText('여울', px + tp * 0.5, py + tp * 0.12);
            ctx.globalAlpha = 1;
          }
        } else if (t.t === 'river' || t.t === 'gorge') {
          if (tp < 10) continue;
          if (g.isIceTile(t)) {
            // v5 — 겨울 빙판길 하이라이트: 개통 직후 45초는 강하게, 이후엔 은은하게
            const fresh = (g.s.clock - (UI.iceOpenAt == null ? -999 : UI.iceOpenAt)) < 45;
            const pulse = 0.5 + 0.5 * Math.sin(now * 2.2 + (x + y) * 0.5);
            ctx.fillStyle = `rgba(150,225,255,${(fresh ? 0.20 : 0.09) + 0.07 * pulse})`;
            ctx.fillRect(px, py, tp, tp);
            ctx.save();
            ctx.strokeStyle = `rgba(215,247,255,${(fresh ? 0.55 : 0.28) + 0.28 * pulse})`;
            ctx.lineWidth = Math.max(1, tp * 0.05);
            if (ctx.setLineDash) ctx.setLineDash([Math.max(2, tp * 0.22), Math.max(2, tp * 0.15)]);
            ctx.strokeRect(px + tp * 0.07, py + tp * 0.07, tp * 0.86, tp * 0.86);
            ctx.restore();
            const sh = (now * 0.5 + x * 0.7 + y * 0.3) % 3;
            if (sh < 1) {
              ctx.fillStyle = `rgba(255,255,255,${0.28 * (1 - sh)})`;
              ctx.fillRect(px + tp * 0.1, py + tp * 0.1, tp * 0.8, Math.max(1, tp * 0.05));
            }
            if (tp >= 13) {
              // 건널 수 있다는 신호 — 얼음 위로 흐르는 화살표
              const k = (now * 0.6 + (x * 0.13 + y * 0.21)) % 1;
              ctx.globalAlpha = (fresh ? 0.62 : 0.34) * (1 - k);
              ctx.fillStyle = '#eafaff';
              const cx = px + tp * 0.5, cy = py + tp * (0.24 + k * 0.52);
              ctx.beginPath();
              ctx.moveTo(cx, cy - tp * 0.11);
              ctx.lineTo(cx + tp * 0.075, cy + tp * 0.03);
              ctx.lineTo(cx - tp * 0.075, cy + tp * 0.03);
              ctx.closePath(); ctx.fill();
              ctx.globalAlpha = 1;
            }
            if (tp >= 16) {
              // v7 · 눈송이(직접 그린 6선) — OS 이모지 대신
              const sx0 = px + tp * 0.5, sy0 = py + tp * 0.5, sr = tp * 0.15;
              ctx.strokeStyle = 'rgba(234,250,255,.8)'; ctx.lineWidth = Math.max(1, tp * 0.025);
              ctx.globalAlpha = 0.8;
              for (let k = 0; k < 3; k++) {
                const a = (Math.PI / 3) * k;
                ctx.beginPath();
                ctx.moveTo(sx0 - Math.cos(a) * sr, sy0 - Math.sin(a) * sr);
                ctx.lineTo(sx0 + Math.cos(a) * sr, sy0 + Math.sin(a) * sr);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
            }
          } else {
            const sh = Math.sin(now * 1.7 + x * 0.8 + y * 0.4);
            if (sh > 0.4) {
              ctx.fillStyle = `rgba(190,235,250,${(sh - 0.4) * 0.35})`;
              ctx.fillRect(px + tp * 0.08, py + tp * 0.22, tp * 0.7, Math.max(1, tp * 0.04));
            }
          }
        } else if (t.t === 'farm') {
          if (tp < 10) continue;
          const sheen = Math.sin(now * 1.4 + x * 0.9 + y * 0.4);
          if (sheen > 0.25) {
            ctx.fillStyle = `rgba(255,236,160,${(sheen - 0.25) * 0.30})`;
            ctx.fillRect(px + tp * 0.06, py + tp * 0.18, tp * 0.88, tp * 0.12);
            ctx.fillRect(px + tp * 0.06, py + tp * 0.5, tp * 0.88, tp * 0.1);
          }
        } else if (t.t === 'mine') {
          if (tp < 10) continue;
          const gk = (now * 1.8 + x * 1.3 + y * 2.1) % 3;
          if (gk < 0.9) {
            ctx.fillStyle = `rgba(255,240,190,${0.8 * (1 - gk / 0.9)})`;
            const s = Math.max(1, tp * 0.05);
            ctx.fillRect(px + tp * 0.32, py + tp * 0.36, s, s);
            ctx.fillRect(px + tp * 0.62, py + tp * 0.64, s, s);
          }
        }
      }
    }
    // v5 — 적 수비 지휘관 표식 (세력색 금테 + 장수 아이콘)
    if (tp >= 11 && g.aiCommander) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = g.s.tiles[y * W + x];
          if (!t.owner || t.owner === 'p' || t.t === 'river' || t.t === 'gorge') continue;
          const cid = g.aiCommander(t.owner, t, x, y);
          if (!cid) continue;
          const h = YD.HEROES.find(v => v.id === cid) || {};
          const cx = o.x + x * tp + tp * 0.82, cy = o.y + y * tp + tp * 0.18;
          const r = Math.max(4, tp * 0.19);
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(12,10,6,.85)'; ctx.fill();
          ctx.strokeStyle = hexA(g.ownerColor(t.owner) || '#e8c86a', 0.95);
          ctx.lineWidth = Math.max(1, tp * 0.045); ctx.stroke();
          ctx.font = `700 ${Math.max(7, Math.round(tp * 0.28))}px 'Jua',sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffe9b0';
          ctx.fillText((h.name || '장').slice(0, 1), cx, cy + tp * 0.01);
        }
      }
    }
    // 요새 봉화 연기
    g.s.forts.forEach((f, fi) => {
      const px = o.x + (f.x + 0.5) * tp, py = o.y + (f.y + 0.5) * tp;
      // 망루
      ctx.fillStyle = '#5d4a2c';
      ctx.fillRect(px - tp * 0.11, py - tp * 0.02, tp * 0.22, tp * 0.34);
      ctx.fillStyle = '#8a6b3a';
      ctx.fillRect(px - tp * 0.16, py - tp * 0.10, tp * 0.32, tp * 0.10);
      ctx.fillStyle = '#e8c86a';
      ctx.fillRect(px - tp * 0.02, py - tp * 0.26, tp * 0.04, tp * 0.18);
      ctx.fillStyle = '#ff7a4d';
      ctx.beginPath();
      const wave = Math.sin(now * 4 + f.x) * tp * 0.03;
      ctx.moveTo(px + tp * 0.02, py - tp * 0.26);
      ctx.lineTo(px + tp * 0.30 + wave, py - tp * 0.20);
      ctx.lineTo(px + tp * 0.02, py - tp * 0.12);
      ctx.closePath(); ctx.fill();
      // 봉화 연기
      for (let i = 0; i < 4; i++) {
        const k = ((now * 0.42 + i * 0.25 + fi * 0.4) % 1);
        const a = (1 - k) * 0.34;
        const s = Math.max(1, tp * (0.06 + k * 0.14));
        ctx.fillStyle = `rgba(210,205,195,${a})`;
        ctx.fillRect(px - s / 2 + Math.sin(k * 5 + i) * tp * 0.08, py - tp * 0.34 - k * tp * 0.7, s, s);
      }
    });
  }

  /* 레벨 핍 */
  function drawLevelPips(ctx, g, o, tp, W, H) {
    if (tp < 10) return;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = g.s.tiles[y * W + x];
      if (!t || t.lv <= 1) continue;
      const px = o.x + x * tp, py = o.y + y * tp;
      const n = Math.min(6, t.lv), s = Math.max(1, Math.round(tp * 0.07));
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = t.lv >= 5 ? '#ffd166' : 'rgba(255,236,200,.62)';
        ctx.fillRect(px + tp * 0.16 + i * s * 2, py + tp * 0.82, s, s);
      }
    }
  }

  function hexA(hex, a) {
    if (!hex) return `rgba(255,255,255,${a})`;
    const h = hex.replace('#', '');
    const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const r = parseInt(n.slice(0, 2), 16), gg = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
    return `rgba(${r},${gg},${b},${a})`;
  }

  /* 행군 대열 — 깃발 + 병사 3인 + 흙먼지 */
  function drawColumn(ctx, x, y, ang, tp, unit, color, now, opts) {
    opts = opts || {};
    const size = tp * 0.70;
    for (let i = 0; i < 5; i++) {
      const k = ((now * 2.4 + i * 0.2) % 1);
      const back = (i * 0.15 + k * 0.32) * tp;
      const dx = x - Math.cos(ang) * back, dy = y - Math.sin(ang) * back + tp * 0.26;
      dustPuff(ctx, dx, dy, tp, k, 0.55 * (1 - k));
    }
    for (let i = 2; i >= 0; i--) {
      const back = i * 0.25 * tp;
      const sway = (i % 2 ? 1 : -1) * tp * 0.055;
      const bob = Math.sin(now * 9 - i * 1.3) * tp * 0.03;
      const sx = x - Math.cos(ang) * back + Math.sin(ang) * sway;
      const sy = y - Math.sin(ang) * back + bob;
      drawSoldier(ctx, unit, sx, sy, size * (i === 0 ? 1.05 : 0.92), now * 8 - i * 1.2, {
        color: opts.color === false ? null : (opts.tint ? color : null),
        tint: opts.tint, lean: Math.sin(now * 9 - i * 1.3) * 0.05,
      });
    }
    // 선두 깃발
    drawBanner(ctx, x + Math.cos(ang) * tp * 0.06, y + tp * 0.16, tp * 0.86, color, now);
  }

  /* 대기 부대 — 깃발 + 두 병사 + 인원수 */
  function drawSquadToken(ctx, sq, cx, cyIn, tp, now) {
    const color = UI.game.playerColor();
    const cy = cyIn - tp * 0.20;
    ctx.fillStyle = hexA(color, 0.12);
    ctx.beginPath(); ctx.ellipse(cx, cy + tp * 0.24, tp * 0.44, tp * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    drawBanner(ctx, cx + tp * 0.30, cy + tp * 0.16, tp * 0.74, color, now);
    drawSoldier(ctx, sq.unit, cx - tp * 0.16, cy + tp * 0.04, tp * 0.58, now * 2.6, { lean: Math.sin(now * 2) * 0.02 });
    drawSoldier(ctx, sq.unit, cx + tp * 0.06, cy + tp * 0.10, tp * 0.52, now * 2.6 + 2.2, {});
    if (tp >= 15) {
      const txt = String(sq.count);
      ctx.font = `700 ${Math.max(7, Math.round(tp * 0.25))}px 'Gowun Dodum',sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = Math.max(tp * 0.36, ctx.measureText(txt).width + 5);
      ctx.fillStyle = 'rgba(8,12,8,.78)';
      ctx.fillRect(cx - w / 2, cy - tp * 0.74, w, Math.max(7, tp * 0.24));
      ctx.fillStyle = 'rgba(63,196,106,.55)';
      ctx.fillRect(cx - w / 2, cy - tp * 0.74, w, 1);
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(txt, cx, cy - tp * 0.62);
    }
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
    UI.closeDrawer();
    UI.sel = null;
    UI.heroFac = UI.game.factionKey();
    UI.heroSel = UI.game.s.heroesOwned[0] || null;
    const p = UI.game.s.player || {};
    const lord = YD.LORDS[p.lordId] || {};
    const lf = $('#lordFace');
    if (lf && lord.portrait) { lf.src = lord.portrait; lf.alt = lord.name || ''; }
    UI.resize();
    UI.renderPanel();
    UI.refreshHUD(true);
    /* v10 — 게임을 열 때 [자동] 토글 라벨을 저장된 상태와 맞춘다 */
    UI.updateAutoStrategyBtn();
    UI.updateAlarm();
    UI.focusPlayer();
    // 뒤로가기 가드용 상태
    if (global.YJBack) global.YJBack.reset();
  };

  UI.renderTitleLords = function () {
    const el = $('#titleLords');
    if (!el) return;
    el.innerHTML = YD.FACTIONS.map(f => {
      const lord = YD.LORDS[f.lord] || {};
      const b = f.bonus || {};
      return `<div class="tl ${f.id === UI.factionSel ? 'me' : ''}" data-fac="${f.id}" role="button" tabindex="0" title="${esc(f.faction + ' · ' + lord.name + ' — ' + (b.desc || ''))}">
        <img src="${lord.portrait}" alt="${esc(lord.name)}">
        <div class="tl-n"><b>${esc(f.faction)}</b><span>${esc(lord.name)}</span><i>${esc(f.place)}</i></div>
        <div class="tl-bonus"><em>${esc(b.short || '')}</em><em>${esc(b.short2 || '')}</em></div></div>`;
    }).join('');
    el.querySelectorAll('[data-fac]').forEach(x => {
      x.onclick = () => UI.pickFaction(x.dataset.fac);
      x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); UI.pickFaction(x.dataset.fac); } };
    });
  };

  /* ================= v8 · 출정 구성 (초기 병종 · 시작 영웅) ================= */
  /* v9 — 시작 영웅 후보 = 그 세력의 레어 8명 (세력 대표가 맨 앞·기본 선택) */
  UI.startHeroCandidates = function (fid) {
    const f = YD.FACTIONS.find(x => x.id === (fid || UI.factionSel)) || YD.FACTIONS[0];
    const key = (f.bonus && f.bonus.id) || f.id;
    const list = YD.startHeroes(key).slice();
    list.sort((a, b) => (b.id === f.startHero ? 1 : 0) - (a.id === f.startHero ? 1 : 0));
    return list;
  };
  UI.startLoadout = function () {
    const f = YD.FACTIONS.find(x => x.id === UI.factionSel) || YD.FACTIONS[0];
    const cands = UI.startHeroCandidates(f.id);
    const hero = cands.some(h => h.id === UI.startHero) ? UI.startHero : (f.startHero || (cands[0] || {}).id || null);
    const unit = YD.UNITS[UI.startUnit] ? UI.startUnit : 'shield';
    return { unit, hero };
  };
  /* 게임 중 새 게임/재시작 — 지금 1부대의 병종·영웅을 그대로 이어 간다 */
  UI.currentLoadout = function () {
    const sq = UI.game && UI.game.s && UI.game.s.squads && UI.game.s.squads[0];
    if (!sq) return UI.startLoadout();
    return { unit: sq.unit, hero: sq.hero || UI.startLoadout().hero };
  };
  UI.setLoadout = function (opts) {
    if (opts && YD.UNITS[opts.unit]) UI.startUnit = opts.unit;
    if (opts && opts.hero !== undefined) UI.startHero = opts.hero;
    if (opts && opts.faction) UI.pickFaction(opts.faction);
    UI.saveLoadout();
    UI.renderTitleLoadout();
    return UI.startLoadout();
  };
  UI.saveLoadout = function () {
    try { localStorage.setItem('yj_loadout_v1', JSON.stringify({ unit: UI.startUnit, hero: UI.startHero })); } catch (e) { }
  };
  UI.renderTitleLoadout = function () {
    const uEl = $('#titleUnits'), hEl = $('#titleHeroes');
    if (!uEl || !hEl) return;
    const cur = UI.startLoadout();
    uEl.innerHTML = YD.unitList().map(U => `<button type="button" class="unit-pick ${cur.unit === U.id ? 'sel' : ''}"
        data-unit-pick="${U.id}" aria-pressed="${cur.unit === U.id}" title="${esc(U.name + ' — ' + U.desc)}">
        <span class="up-ic">${UI.unitIcon(U.id)}</span><span class="up-n">${esc(U.name)}</span>
        <span class="up-r">${esc(U.role)}</span><span class="up-x">${esc(U.pick || '')}</span></button>`).join('');
    hEl.innerHTML = UI.startHeroCandidates().map(h => {
      const U = YD.UNITS[h.unit] || {};
      const sk = h.active ? h.active.name : '';
      const tip = [h.name, U.name, sk, h.active && h.active.desc].filter(Boolean).join(' · ');
      return `<button type="button" class="hero-pick ${cur.hero === h.id ? 'sel' : ''}" data-hero-pick="${h.id}"
        aria-pressed="${cur.hero === h.id}" title="${esc(tip)}">
        ${UI.heroPortraitHTML(h)}
        <span class="hp-r rar-${h.rarity}">${YD.rarityLabel(h.rarity)}</span>
        <span class="hp-n">${esc(h.name)}</span><span class="hp-u">${esc(U.name || '')}</span><span class="hp-a">${esc(sk)}</span></button>`;
    }).join('');
    const sum = $('#titleLoadSummary');
    if (sum) {
      const U = YD.UNITS[cur.unit] || {};
      const H = YD.HEROES.find(h => h.id === cur.hero);
      sum.textContent = `레어 8인 중 1인 · 1부대 ${U.name || '방패병'}${H ? ' · ' + H.name : ''}`;
    }
    uEl.querySelectorAll('[data-unit-pick]').forEach(x => { x.onclick = () => UI.pickStartUnit(x.dataset.unitPick); });
    hEl.querySelectorAll('[data-hero-pick]').forEach(x => { x.onclick = () => UI.pickStartHero(x.dataset.heroPick); });
  };
  UI.pickStartUnit = function (id) {
    if (!YD.UNITS[id]) return;
    UI.startUnit = id;
    UI.saveLoadout();
    YJSfx.play('click');
    UI.renderTitleLoadout();
  };
  UI.pickStartHero = function (id) {
    if (!UI.startHeroCandidates().some(h => h.id === id)) return;
    UI.startHero = id;
    UI.saveLoadout();
    YJSfx.play('click');
    UI.renderTitleLoadout();
    UI.applyFactionSkin();
  };

  UI.pickFaction = function (id) {
    if (!YD.FACTIONS.some(f => f.id === id)) return;
    if (UI.factionSel === id) return;
    UI.factionSel = id;
    try { localStorage.setItem('yj_faction_v1', id); } catch (e) { }
    YJSfx.play('click');
    if (!UI.startHeroCandidates(id).some(h => h.id === UI.startHero)) UI.startHero = null;
    UI.applyFactionSkin();
    UI.renderTitleLords();
    UI.renderTitleLoadout();
  };

  UI.applyFactionSkin = function () {
    const f = YD.FACTIONS.find(x => x.id === UI.factionSel) || YD.FACTIONS[0];
    const lord = YD.LORDS[f.lord] || {};
    const fkey = (f.bonus && f.bonus.id) || f.id;
    const hero = (UI.startLoadout ? YD.HEROES.find(h => h.id === UI.startLoadout().hero) : null)
      || YD.HEROES.find(h => h.id === f.startHero) || YD.HEROES[0];
    const offs = (f.officers || []).map(id => YD.HEROES.find(h => h.id === id)).filter(Boolean);
    /* v9 — 타이틀 큰 아트는 스프라이트가 있는 영웅만. 배지 초상화를 크게 늘리지 않는다. */
    const spriteHero = (h) => h && h.sprite ? h : null;
    const artHero = spriteHero(hero) || offs.find(h => h.sprite) || YD.HEROES.find(h => h.faction === fkey && h.sprite) || null;
    const main = $('#artMain');
    if (main) { main.src = lord.sprite || lord.portrait; main.alt = lord.name; }
    const s1 = $('#artSide1');
    if (s1) { if (artHero) { s1.src = artHero.sprite; s1.alt = artHero.name; s1.hidden = false; } else s1.hidden = true; }
    const s2 = $('#artSide2');
    if (s2) {
      const o = offs.find(h => h.sprite && (!artHero || h.id !== artHero.id));
      if (o) { s2.src = o.sprite; s2.alt = o.name; s2.hidden = false; } else s2.hidden = true;
    }
    const flag = $('#artFlag');
    if (flag) {
      flag.textContent = f.faction.replace('군', '');
      flag.style.background = `linear-gradient(${f.color},${shade(f.color, -0.42)})`;
      flag.style.borderColor = '#f2d98a';
    }
    const nb = $('#btnNewLabel');
    if (nb) nb.textContent = `${f.faction} · ${lord.name}로 시작`;
    const pick = $('#titlePick');
    if (pick) pick.innerHTML = `${ICON('crown')} 선택 · <b>${esc(f.faction)} ${esc(lord.name)}</b> — ${esc((f.bonus || {}).desc || '')}`;
    document.documentElement.style.setProperty('--fac', f.color);
  };

  UI.updateTitle = function () {
    UI.renderTitleLords();
    UI.renderTitleLoadout();
    UI.applyFactionSkin();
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
      tm.innerHTML = `${ICON('trophy')} 공적 <b>${num(meta.merits)}</b> · 최고 점수 <b>${num(meta.best ? meta.best.score : 0)}</b>${meta.best && meta.best.win ? ' · ' + ICON('crown') : ''}`;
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
        <span class="si">${UI.perkIcon(p)}</span>
        <div class="sn"><b>${esc(p.name)} <span class="tag">${lv}/${p.max}</span></b><p>${esc(p.desc)}</p></div>
        ${max ? '<span class="tag">완료</span>' : `<button class="btn btn-primary btn-sm" data-buy="${p.id}" ${can ? '' : 'disabled'}>${ICON('trophy')} ${cost}</button>`}
      </div>`;
    }).join('');
    const pick = (meta.perks.starter_hero || 0) > 0 ? UI.starterHeroPicker(meta) : '';
    UI.modal(`<h2>${ICON('trophy')} 공적 상점</h2>
      <div class="hd-merit"><span class="merit-pill">${ICON('trophy')} ${num(meta.merits)} 공적</span><span style="font-size:11px;color:var(--ink3)">누적 ${num(meta.earned)}</span></div>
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
      <p>새 게임을 시작할 때 이 영웅이 첫 부대에 빙의된 채로 출발합니다. <b>고른 세력과 같은 세력의 영웅</b>에게만 적용됩니다.</p>
      <div class="codex-grid">${YD.HEROES.map(h => `<div class="cx own rar-b-${h.rarity} ${cur === h.id ? 'sel' : ''}" data-pick="${h.id}" title="${esc(h.name + ' · ' + YD.rarityName(h.rarity) + ' ' + YD.rarityLabel(h.rarity))}">
        <span class="rar rar-${h.rarity}">${YD.rarityLabel(h.rarity)}</span>
        <img src="${h.portrait}" alt="${esc(h.name)}"><div class="cn">${esc(h.name)}</div></div>`).join('')}</div>`;
  };

  /* ================= v2 · 삼국지 도감 ================= */
  UI.codexTab = 'hero';
  UI.codexFac = 'all';
  UI.showCodex = function (tab) {
    const meta = global.YJMeta ? YJMeta.read() : { heroes: {}, treasures: {}, gear: {}, best: null, runs: [] };
    UI.codexTab = tab || UI.codexTab || 'hero';
    const tabs = [['hero', ICON('helm') + ' 영웅'], ['treasure', ICON('chest') + ' 보물'], ['gear', ICON('sword') + ' 명검'], ['record', ICON('scroll') + ' 기록']];
    const tabHtml = tabs.map(([id, label]) => `<button class="btn ${UI.codexTab === id ? 'on' : ''}" data-cx="${id}">${label}</button>`).join('');
    let body = '';
    if (UI.codexTab === 'hero') {
      const n = YD.HEROES.filter(h => meta.heroes[h.id]).length;
      const facs = UI.heroFacList();
      const cur = UI.codexFac || 'all';
      const shown = cur === 'all' ? YD.HEROES : YD.heroesOf(cur);
      const chips = `<button class="hf ${cur === 'all' ? 'sel' : ''}" data-cxfac="all"><b>전체</b><span>${n}/${YD.HEROES.length}</span></button>`
        + facs.map(f => {
          const own = YD.heroesOf(f.key).filter(h => meta.heroes[h.id]).length;
          return `<button class="hf ${cur === f.key ? 'sel' : ''}" data-cxfac="${f.key}" style="--fc:${f.color}"><b>${esc(f.name)}</b><span>${own}/${YD.heroesOf(f.key).length}</span></button>`;
        }).join('');
      body = `<p>영웅 ${n} / ${YD.HEROES.length} 수집 · <span class="rar-rare">R</span> <span class="rar-sr">SR</span> <span class="rar-legend">LR</span></p>
        <div class="hero-facs">${chips}</div>
        <div class="codex-grid">${shown.map(h => {
        const got = !!meta.heroes[h.id];
        return `<div class="cx ${got ? 'own' : ''} rar-b-${h.rarity}" title="${esc(h.name + ' · ' + YD.rarityName(h.rarity) + ' ' + YD.rarityLabel(h.rarity))}">
          <span class="rar rar-${h.rarity}">${YD.rarityLabel(h.rarity)}</span>
          <img src="${h.portrait}" alt="${esc(h.name)}"><div class="cn">${got ? esc(h.name) : '???'}</div>
          ${got ? '' : '<span class="lock">' + ICON('lock') + '</span>'}</div>`;
      }).join('')}</div>`;
    } else if (UI.codexTab === 'treasure') {
      const n = YD.TREASURES.filter(t => meta.treasures[t.id]).length;
      body = `<p>보물 ${n} / ${YD.TREASURES.length} 수집</p><div class="codex-grid">${YD.TREASURES.map(t => {
        const got = !!meta.treasures[t.id];
        return `<div class="cx tre ${got ? 'own' : ''}" title="${esc(t.desc)}">
          <span class="ti">${got ? UI.treasureIcon(t) : '???'}</span><div class="cn">${got ? esc(t.name) : '???'}</div></div>`;
      }).join('')}</div>`;
    } else if (UI.codexTab === 'gear') {
      const keys = Object.keys(meta.gear || {});
      body = `<p>전용명검 ${keys.length}종 수집</p>` + (keys.length
        ? keys.map(k => `<div class="rec-line"><b>${esc(k)}</b><span style="color:#d9c9a0">${esc((meta.gear[k] || {}).affix || '')}</span></div>`).join('')
        : '<p style="color:var(--ink3)">대장간에서 장비를 제련하면 여기에 이름이 남습니다.</p>');
    } else {
      const best = meta.best;
      body = `<p>최고 점수 <b style="color:var(--gold)">${num(best ? best.score : 0)}</b>${best && best.win ? ' · ' + ICON('crown') + ' 승리' : ''}</p>` +
        (meta.runs && meta.runs.length
          ? meta.runs.map(r => `<div class="rec-line"><span class="${r.win ? 'win' : 'lose'}">${r.win ? '승' : '패'}</span>
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.why || '')}</span>
              <b>${num(r.score)}점</b><span style="color:var(--gold)">+${num(r.merits)}</span></div>`).join('')
          : '<p style="color:var(--ink3)">아직 기록이 없습니다. 한 판을 마치면 공적과 기록이 남습니다.</p>');
    }
    UI.modal(`<h2>${ICON('book')} 삼국지 도감</h2>
      <div class="codex-tabs">${tabHtml}</div>
      ${body}
      <div class="modal-btns"><button class="btn btn-primary" id="mxClose">닫기</button></div>`);
    $('#mxClose').onclick = UI.closeModal;
    document.querySelectorAll('[data-cx]').forEach(b => { b.onclick = () => UI.showCodex(b.dataset.cx); });
    document.querySelectorAll('[data-cxfac]').forEach(b => { b.onclick = () => { UI.codexFac = b.dataset.cxfac; UI.showCodex('hero'); }; });
  };

  global.YJUI = UI;
})(window);
