/*!
 * 삼국지-꼬마영지전 v2.0 — 화면 UI (ui.js)
 * ---------------------------------------------------------------
 * 타이틀(세력·병종·장수 선택) · HUD · 부대 바 · 성 시트 · 3택1 카드
 * · 계절 전환 · 규칙/일시정지/결과 · 지도 탭/핀치 조작
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const U = {};
  const $ = id => document.getElementById(id);
  const fmt = n => Math.floor(n).toLocaleString('ko-KR');
  const mmss = sec => {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  };

  let selFac = 'shu', selUnit = 'shield', selHero = null;
  let started = false, lastHud = 0, lastLog = -1, logShown = [];
  let sheetCastle = null, tipSeen = false, sheetSig = '';

  const SEASON_ICON = { spring: 'ic-leaf', summer: 'ic-sun', autumn: 'ic-maple', winter: 'ic-snow' };
  const TYPE_NAME = { capital: '본진', key: '천하 요충지', gate: '관문', city: '성' };
  const UNIT_ICON = { shield: 'ic-shield', spear: 'ic-spear', bow: 'ic-bow', cavalry: 'ic-cavalry' };

  /* =====================================================================
   * 초기화
   * ===================================================================== */
  U.init = function () {
    buildTitle();
    bindTitle();
    bindGame();
    bindEngine();
    try { tipSeen = localStorage.getItem('yj_v20_tips') === '1'; } catch (e) { }
  };

  function buildTitle() {
    const facs = YD.FACTIONS;
    if (!facs.some(f => f.bonus.id === selFac)) selFac = facs[0].bonus.id;
    $('tFacs').innerHTML = facs.map(f => {
      const k = f.bonus.id;
      return `<button class="t-fac${k === selFac ? ' sel' : ''}" data-fac="${k}" style="--fc:${f.color}" aria-pressed="${k === selFac}">
        <span class="t-fc"><svg class="ic"><use href="#ic-crest-${f.crest}"/></svg></span>
        <span class="t-fn">${f.faction}</span><span class="t-fp">${f.place}</span>
      </button>`;
    }).join('');
    const units = YD.unitList();
    $('tUnits').innerHTML = units.map(u => `<button class="t-unit${u.id === selUnit ? ' sel' : ''}" data-unit="${u.id}" style="--uc:${u.color}" aria-pressed="${u.id === selUnit}">
      <svg class="ic"><use href="#${UNIT_ICON[u.id] || 'ic-sword'}"/></svg><span>${u.name}</span></button>`).join('');
    buildHeroes();
    updatePick();
  }

  function buildHeroes() {
    const heroes = YD.startHeroes(selFac);
    if (!heroes.some(h => h.id === selHero)) selHero = heroes[0] ? heroes[0].id : null;
    $('tHeroes').innerHTML = heroes.map(h => `<button class="t-hero${h.id === selHero ? ' sel' : ''}" data-hero="${h.id}" style="--rc:${YD.rarityColor(h.rarity)}" aria-pressed="${h.id === selHero}" title="${h.name} · ${h.title}">
      <span class="t-himg"><img src="${h.portrait}" alt="${h.name}" draggable="false"><i class="t-hr">${YD.rarityLabel(h.rarity)}</i><i class="t-hu" style="--uc:${(YD.UNITS[h.unit] || {}).color || '#cbb98f'}"><svg class="ic"><use href="#${UNIT_ICON[h.unit] || 'ic-sword'}"/></svg></i></span>
      <span class="t-hnm" style="--uc:${(YD.UNITS[h.unit] || {}).color || '#cbb98f'}"><svg class="ic"><use href="#${UNIT_ICON[h.unit] || 'ic-sword'}"/></svg>${h.name}</span></button>`).join('');
  }

  function updatePick() {
    const f = YD.FACTIONS.find(x => x.bonus.id === selFac);
    const h = YD.heroById(selHero);
    if (!f) return;
    $('tPick').textContent = `${f.faction} · ${YD.LORDS[f.lord].name}${h ? ' · ' + h.name : ''} — ${f.place}에서 시작`;
  }

  function bindTitle() {
    $('tFacs').addEventListener('click', e => {
      const b = e.target.closest('[data-fac]'); if (!b) return;
      selFac = b.dataset.fac;
      YJSfx.play('click');
      buildTitle();
    });
    $('tUnits').addEventListener('click', e => {
      const b = e.target.closest('[data-unit]'); if (!b) return;
      selUnit = b.dataset.unit;
      YJSfx.play('click');
      buildTitle();
    });
    $('tHeroes').addEventListener('click', e => {
      const b = e.target.closest('[data-hero]'); if (!b) return;
      selHero = b.dataset.hero;
      YJSfx.play('click');
      buildTitle();
    });
    $('btnStart').addEventListener('click', () => {
      YJSfx.unlock(); YJSfx.play('march');
      U.startGame({ faction: selFac, unit: selUnit, hero: selHero });
    });
    $('btnContinue').addEventListener('click', () => {
      if (!YE.load()) { toast('이어할 저장이 없습니다', 'warn'); return; }
      enterGame();
      toast('저장된 판을 이어받았다');
    });
    $('btnRules').addEventListener('click', () => openRules());
  }

  /* =====================================================================
   * 게임 시작
   * ===================================================================== */
  U.startGame = function (opts) {
    YE.newGame(opts);
    enterGame();
    YR.focusPlayer();
    showStartTips();
    saveSoon();
  };

  function enterGame() {
    $('scrTitle').classList.remove('active');
    $('scrGame').classList.add('active');
    started = true;
    YR.resize();
    if (!YE.s || !YE.s.over) YR.focusPlayer();
    lastLog = -1;
    updateHud(true);
    renderChips(true);
  }
  U.enterGame = enterGame;

  function showStartTips() {
    if (tipSeen) return;
    $('startTips').hidden = false;
  }

  function saveSoon() { try { YE.save(); } catch (e) { } }

  /* =====================================================================
   * HUD
   * ===================================================================== */
  function updateHud(force) {
    const s = YE.s;
    if (!s) return;
    const now = performance.now();
    if (!force && now - lastHud < 110) return;
    lastHud = now;

    const f = YD.FACTIONS.find(x => x.bonus.id === s.playerFac) || YD.FACTIONS[0];
    $('hudFac').textContent = f.faction;
    $('hudPlace').textContent = YW.FAC[s.playerFac].place;
    $('hudCrest').style.setProperty('--fc', f.color);
    const useEl = $('hudCrest').querySelector('use');
    if (useEl) useEl.setAttribute('href', '#ic-crest-' + f.crest);

    const sea = YE.SEASONS[s.season];
    const left = YE.SEASON_SEC - (s.clock % YE.SEASON_SEC);
    $('hudSeason').style.setProperty('--sc', sea.color);
    $('seaIcon').style.setProperty('--sc', sea.color);
    $('seaIcon').innerHTML = `<svg class="ic"><use href="#${SEASON_ICON[sea.id]}"/></svg>`;
    $('seaName').textContent = sea.name;
    $('seaTitle').textContent = sea.title;
    $('seaTime').textContent = mmss(left);
    $('seaFill').style.transform = `scaleX(${Math.max(0, Math.min(1, left / YE.SEASON_SEC))})`;
    $('hudClock').textContent = `${mmss(s.clock)} ×${s.speed}`;

    $('resFood').textContent = fmt(s.res.food);
    $('resWood').textContent = fmt(s.res.wood);
    $('resIron').textContent = fmt(s.res.iron);
    $('resScroll').textContent = fmt(s.res.scroll);
    $('hudScore').textContent = fmt(s.score);
    const owned = s.castles.filter(c => c.owner === 'p').length;
    $('hudCastles').textContent = `성${owned}`;

    /* 호령 */
    const horn = $('btnHorn'), cd = $('hornCd');
    if (s.hornCd > 0.1) {
      horn.classList.add('cd'); cd.hidden = false; cd.textContent = Math.ceil(s.hornCd);
    } else { horn.classList.remove('cd'); cd.hidden = true; }
    $('btnAuto').classList.toggle('on', s.auto);
    $('btnAuto').setAttribute('aria-pressed', String(s.auto));

    renderChips();
    renderLog();
    if (sheetCastle) refreshSheet();
  }

  /* 부대 칩 */
  let chipSig = '';
  function renderChips(force) {
    const s = YE.s; if (!s) return;
    const mine = s.squads.filter(q => q.side === 'p');
    const sig = mine.map(q => `${q.id}:${q.state}:${Math.round(q.count)}:${q.hero}:${s.selected === q.id}`).join('|') + '#' + s.squadSlot;
    if (!force && sig === chipSig) return;
    chipSig = sig;
    const box = $('squadChips');
    let html = '';
    mine.forEach(q => {
      const u = YE.unitOf(q.unit);
      const hero = YE.heroOf(q.hero);
      const col = hero ? YD.rarityColor(hero.rarity) : u.color;
      const dead = q.state === 'dead';
      const name = hero ? hero.name : u.name;
      const face = hero ? `<img src="${hero.portrait}" alt="">` : `<svg class="ic"><use href="#${UNIT_ICON[q.unit] || 'ic-sword'}"/></svg>`;
      const frac = Math.max(0, Math.min(1, q.count / (q.max || 1)));
      html += `<button class="sq-chip${s.selected === q.id ? ' sel' : ''}${dead ? ' dead' : ''}" data-sq="${q.id}" style="--cc:${col}" title="${name} · ${dead ? '전멸' : Math.round(q.count) + '명'}">
        <span class="sc-face">${face}</span>
        <span class="sc-body">
          <span class="sc-name">${name}</span>
          <span class="sc-count">${dead ? '전멸' : Math.round(q.count)}<i style="font-size:9px;font-style:normal;color:#a89673">/${q.max}</i></span>
          <span class="sc-bar"><i style="width:${frac * 100}%;background:${dead ? '#666' : col}"></i></span>
        </span></button>`;
    });
    for (let i = mine.length; i < s.squadSlot; i++) {
      html += `<button class="sq-chip empty" data-empty="1"><svg class="ic"><use href="#ic-plus"/></svg>편성</button>`;
    }
    box.innerHTML = html;
  }

  /* 로그 */
  function renderLog() {
    const s = YE.s; if (!s) return;
    if (s.log.length === lastLog) return;
    lastLog = s.log.length;
    const lines = s.log.slice(-3);
    $('logBox').innerHTML = lines.map(l => `<div class="log-line ${l.kind || ''}">${esc(l.text)}</div>`).join('');
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  /* =====================================================================
   * 부대 · 성 조작
   * ===================================================================== */
  function selectSquad(id, center) {
    const s = YE.s;
    const q = YE.sqById(id);
    if (!q || q.side !== 'p') return;
    s.selected = s.selected === id ? null : id;
    if (s.selected) {
      $('cmdHint').hidden = false;
      $('cmdHint').textContent = '목표 성을 탭하세요';
      if (center) YR.centerOn(q.x, q.y, Math.max(YR.cam.z, 0.7));
    } else {
      $('cmdHint').hidden = true;
    }
    renderChips(true);
    YJSfx.play('click');
  }
  U.selectSquad = selectSquad;

  function onCastleTap(cs) {
    const s = YE.s;
    const def = YW.BY_ID[cs.id];
    openSheet(cs.id);
    if (s.selected) {
      const q = YE.sqById(s.selected);
      if (q && cs.owner !== 'p') {
        const r = YE.orderMove(q.id, cs.id);
        if (r.ok) toast(`${def.name}로 출진!`);
        else toast(r.why || '출진할 수 없습니다', 'warn');
        s.selected = null;
        $('cmdHint').hidden = true;
        renderChips(true);
        closeSheet();
      }
    }
    YJSfx.play('click');
  }

  function openSheet(id) {
    sheetCastle = id;
    sheetSig = '';
    $('sheet').hidden = false;
    refreshSheet();
  }
  function closeSheet() {
    sheetCastle = null;
    sheetSig = '';
    $('sheet').hidden = true;
  }
  U.closeSheet = closeSheet;

  function refreshSheet() {
    const s = YE.s; if (!s || !sheetCastle) return;
    const cs = YE.castleState(sheetCastle);
    if (!cs) { closeSheet(); return; }
    const def = YW.BY_ID[cs.id];
    const ownerCol = cs.owner ? (YW.FAC[cs.owner === 'p' ? s.playerFac : cs.owner] || {}).color : '#b9b3a2';
    const ownerName = cs.owner ? (cs.owner === 'p' ? '아군' : YW.FAC[cs.owner].faction) : '중립';
    const p = def.prod;
    const cost = YE.devCost(cs);
    const mine = cs.owner === 'p';
    const locked = YE.keyLocked(cs);
    const selected = s.selected ? YE.sqById(s.selected) : null;
    const slotFree = s.squadSlot > s.squads.filter(q => q.side === 'p' && q.state !== 'dead').length;
    const sig = [cs.id, cs.owner, cs.lv, Math.round(cs.wall), Math.round(cs.gar), cs.gov, slotFree,
      s.selected || '', selected ? Math.round(selected.count) : '', selected ? Object.keys(selected.gear || {}).length : ''].join('|');
    if (sig === sheetSig) return;
    sheetSig = sig;
    let btns = '';
    if (!mine) {
      if (locked) {
        btns += `<button class="sh-btn" disabled><svg class="ic"><use href="#ic-lock"/></svg>봉쇄<small>가을에 개방</small></button>`;
      } else {
        btns += `<button class="sh-btn primary" data-act="attack"><svg class="ic"><use href="#ic-sword"/></svg>공격<small>${selected ? selected.hero && YE.heroName(selected.hero) || YE.unitOf(selected.unit).name : '가까운 부대'}</small></button>`;
      }
      btns += `<button class="sh-btn" data-act="look"><svg class="ic"><use href="#ic-fit"/></svg>보기<small>지도에서 확인</small></button>`;
    } else {
      btns += `<button class="sh-btn primary" data-act="dev" ${cs.lv >= 6 ? 'disabled' : ''}><svg class="ic"><use href="#ic-castle"/></svg>발전<small>${cs.lv >= 6 ? '최대' : `나무${cost.wood}·식량${cost.food}·철${cost.iron}`}</small></button>`;
      btns += `<button class="sh-btn ${cs.gov ? 'on' : ''}" data-act="gov"><svg class="ic"><use href="#ic-leaf"/></svg>태수 위임<small>${cs.gov ? '자동 성장 중' : '자동 발전'}</small></button>`;
      if (def.type === 'capital') {
        btns += `<button class="sh-btn" data-act="train" ${slotFree ? '' : 'disabled'}><svg class="ic"><use href="#ic-flag"/></svg>부대 편성<small>${slotFree ? '식량 80' : '한도 가득'}</small></button>`;
      }
      if (selected && selected.side === 'p') {
        const gfull = Object.keys(selected.gear || {}).length >= 3;
        btns += `<button class="sh-btn" data-act="forge" ${gfull ? 'disabled' : ''}><svg class="ic"><use href="#ic-iron"/></svg>제련<small>${gfull ? '장비 3칸 가득' : '철 35'}</small></button>`;
      }
    }
    const wallPct = Math.max(0, cs.wall / cs.maxWall);
    $('sheet').innerHTML = `
      <div class="sh-head">
        <span class="sh-dot" style="--oc:${ownerCol}"></span>
        <b>${def.name}</b><i class="sh-type">${TYPE_NAME[def.type] || '성'}</i>
        <span class="sh-owner" style="--oc:${ownerCol}">${ownerName}</span>
        <button class="sh-close" data-act="close"><svg class="ic"><use href="#ic-close"/></svg></button>
      </div>
      <div class="sh-stats">
        <span class="sh-stat">수비 <b>${Math.round(cs.gar)}</b></span>
        <span class="sh-stat">성벽 <b>${Math.round(cs.wall)}</b>/${cs.maxWall}</span>
        <span class="sh-stat">Lv <b>${cs.lv}</b></span>
        <span class="sh-stat"><svg class="ic" style="color:#b9d97a"><use href="#ic-food"/></svg><b>${p.food.toFixed(1)}</b>/s</span>
        <span class="sh-stat"><svg class="ic" style="color:#c79a5e"><use href="#ic-wood"/></svg><b>${p.wood.toFixed(1)}</b>/s</span>
        <span class="sh-stat"><svg class="ic" style="color:#a9b6c2"><use href="#ic-iron"/></svg><b>${p.iron.toFixed(1)}</b>/s</span>
      </div>
      <div class="sh-btns">${btns}</div>
      <p class="sh-tip">${locked ? '가을(10분)이 되면 천하 요충지가 개방된다' : (mine ? (selected ? YE.gearText(selected) || (cs.gov ? '태수가 자동으로 성을 키운다' : '발전 1탭 · 제련으로 부대를 강화') : (cs.gov ? '태수가 자동으로 성을 키우고 성벽을 고친다' : '발전 1탭으로 생산·성벽이 강화된다')) : `아군 ${selected ? Math.round(selected.count) + '명' : '부대를 선택하세요'} · 수비 ${Math.round(cs.gar)}명`)}</p>`;
  }

  function sheetAction(act) {
    const s = YE.s, cs = YE.castleState(sheetCastle);
    if (!cs) return;
    if (act === 'close') { closeSheet(); return; }
    if (act === 'dev') {
      const r = YE.develop(cs.id);
      if (!r.ok) toast(r.why, 'warn'); else { toast(`${YW.BY_ID[cs.id].name} 발전 Lv.${r.lv}`); YJSfx.play('upgrade'); }
      refreshSheet(); return;
    }
    if (act === 'gov') {
      const r = YE.toggleGov(cs.id);
      if (!r.ok) toast(r.why, 'warn'); else toast(r.gov ? '태수에게 위임했다' : '태수 위임을 해제했다');
      refreshSheet(); return;
    }
    if (act === 'train') {
      const r = YE.trainSquad(selUnit);
      if (!r.ok) toast(r.why, 'warn'); else { toast('새 부대를 편성했다'); renderChips(true); }
      refreshSheet(); return;
    }
    if (act === 'forge') {
      let q = s.selected ? YE.sqById(s.selected) : null;
      if (!q) q = s.squads.find(x => x.side === 'p' && x.state !== 'dead');
      const r = q ? YE.forge(q.id) : { ok: false, why: '부대를 고르세요' };
      if (!r.ok) toast(r.why, 'warn');
      else { toast(`🔨 ${r.gear.name} 제련!`); YJSfx.play('upgrade'); }
      refreshSheet(); return;
    }
    if (act === 'look') { YR.centerOn(YW.BY_ID[cs.id].x, YW.BY_ID[cs.id].y, Math.max(0.7, YR.cam.z)); return; }
    if (act === 'attack') {
      let q = s.selected ? YE.sqById(s.selected) : null;
      if (!q) {
        const mine = s.squads.filter(x => x.side === 'p' && x.state !== 'dead');
        const def = YW.BY_ID[cs.id];
        q = mine.sort((a, b) => YE.dist(a.x, a.y, def.x, def.y) - YE.dist(b.x, b.y, def.x, def.y))[0];
      }
      if (!q) { toast('출진할 부대가 없다', 'warn'); return; }
      const r = YE.orderMove(q.id, cs.id);
      if (!r.ok) toast(r.why, 'warn');
      else { toast(`${q.hero ? YE.heroName(q.hero) : YE.unitOf(q.unit).name} 부대 — ${YW.BY_ID[cs.id].name}로!`); s.selected = null; $('cmdHint').hidden = true; renderChips(true); closeSheet(); }
    }
  }

  /* =====================================================================
   * 지도 입력
   * ===================================================================== */
  function bindGame() {
    const cv = $('cv');
    const pts = new Map();
    let dragging = false, moved = false, pinch0 = 0, z0 = 1, mid0 = null, downSq = null;

    cv.addEventListener('pointerdown', e => {
      if (!started) return;
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        dragging = true; moved = false; downSq = { x: e.clientX, y: e.clientY };
      } else if (pts.size === 2) {
        const a = [...pts.values()];
        pinch0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        z0 = YR.cam.z;
        mid0 = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
        dragging = false;
      }
    });

    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const a = [...pts.values()];
        const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinch0 > 0) {
          const f = d / pinch0;
          const target = Math.max(YR.minZoom(), Math.min(YR.maxZoom(), z0 * f));
          YR.centerOn(null, null, target);
        }
        moved = true;
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (Math.abs(e.clientX - downSq.x) + Math.abs(e.clientY - downSq.y) > 7) moved = true;
      if (moved) {
        YR.cam.x -= dx / YR.cam.z;
        YR.cam.y -= dy / YR.cam.z;
        YR.cam.clamp();
      }
    });

    const end = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 0) {
        if (dragging && !moved && e.type === 'pointerup') tapAt(e.clientX, e.clientY);
        dragging = false; pinch0 = 0;
      } else if (pts.size === 1) {
        const a = [...pts.values()][0];
        downSq = { x: a.x, y: a.y };
        dragging = true; moved = false; pinch0 = 0;
      }
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);

    cv.addEventListener('wheel', e => {
      e.preventDefault();
      YR.zoomBy(e.deltaY < 0 ? 1.12 : 0.89, e.clientX, e.clientY);
    }, { passive: false });

    $('squadChips').addEventListener('click', e => {
      const b = e.target.closest('[data-sq]');
      if (b) {
        const q = YE.sqById(b.dataset.sq);
        if (!q) {
          const r = YE.trainSquad(selUnit);
          if (!r.ok) toast(r.why, 'warn'); else { toast('부대를 다시 편성했다'); renderChips(true); }
        } else selectSquad(b.dataset.sq, true);
        return;
      }
      const empty = e.target.closest('[data-empty]');
      if (empty) { const r = YE.trainSquad(selUnit); if (!r.ok) toast(r.why, 'warn'); else { toast('새 부대 편성!'); renderChips(true); } }
    });

    $('btnHorn').addEventListener('click', () => {
      const r = YE.horn();
      if (!r.ok) toast(r.why, 'warn');
      else {
        toast('🥁 군주 호령!');
        $('btnHorn').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260 });
      }
    });
    $('btnAuto').addEventListener('click', () => {
      YE.toggleAuto();
      toast(YE.s.auto ? '자동 진격 ON — 쉬는 부대가 알아서 출진' : '자동 진격 OFF', YE.s.auto ? '' : 'warn');
    });
    $('hudClock').addEventListener('click', () => {
      const s = YE.s; if (!s) return;
      s.speed = s.speed >= 3 ? 1 : s.speed + 1;
      toast(`배속 ×${s.speed}`);
    });
    $('zoomIn').addEventListener('click', () => YR.zoomBy(1.25));
    $('zoomOut').addEventListener('click', () => YR.zoomBy(0.8));
    $('zoomFit').addEventListener('click', () => { YR.fitAll(); toast('천하 전체 보기'); });
    $('btnSound').addEventListener('click', () => {
      const muted = YJSfx.toggle();
      $('btnSound').innerHTML = `<svg class="ic"><use href="#${muted ? 'ic-mute' : 'ic-sound'}"/></svg>`;
    });
    $('btnPause').addEventListener('click', () => openPause());
    $('sheet').addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (b) { sheetAction(b.dataset.act); return; }
    });

    $('cmCards').addEventListener('click', e => {
      const b = e.target.closest('[data-card]'); if (!b) return;
      const id = b.dataset.card;
      const ok = YE.chooseCard(id);
      $('cardModal').hidden = true;
      if (ok) {
        const c = YE.CARDS.find(x => x.id === id);
        toast(`🎴 ${c.name} — ${c.desc}`);
      }
    });
    $('pmResume').addEventListener('click', () => { $('pauseMenu').hidden = true; YE.s.paused = false; });
    $('pmRules').addEventListener('click', () => openRules());
    $('pmTitle').addEventListener('click', () => { saveSoon(); $('pauseMenu').hidden = true; backToTitle(); });
    $('rmClose').addEventListener('click', () => { $('rulesModal').hidden = true; });
    $('rmOk').addEventListener('click', () => { $('rulesModal').hidden = true; });
    $('btnRules').addEventListener('click', () => openRules());
    $('omAgain').addEventListener('click', () => {
      const s = YE.s;
      const fac = s ? s.playerFac : selFac, unit = s ? s.startUnit : selUnit, hero = s ? s.startHero : selHero;
      $('overModal').hidden = true;
      U.startGame({ faction: fac, unit, hero });
    });
    $('omTitleBtn').addEventListener('click', () => { $('overModal').hidden = true; backToTitle(); });
    $('stOk').addEventListener('click', () => {
      $('startTips').hidden = true;
      try { localStorage.setItem('yj_v20_tips', '1'); } catch (e) { }
    });

    global.addEventListener('keydown', e => {
      if (!started || !YE.s) return;
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
      else if (e.key === '1' || e.key === '2' || e.key === '3') { YE.s.speed = +e.key; toast(`배속 ×${YE.s.speed}`); }
      else if (e.key === '+' || e.key === '=') YR.zoomBy(1.2);
      else if (e.key === '-') YR.zoomBy(0.83);
      else if (e.key === 'f' || e.key === 'F') YR.focusPlayer();
      else if (e.key === 'm' || e.key === 'M') $('btnSound').click();
    });
  }

  function togglePause() {
    if (!YE.s || YE.s.over) return;
    if (YE.s.paused) $('pmResume').click(); else openPause();
  }
  function openPause() {
    if (!YE.s || YE.s.over) return;
    YE.s.paused = true;
    const s = YE.s;
    $('pmInfo').innerHTML = `${YE.SEASONS[s.season].name} · ${mmss(s.clock)} / 20:00<br>점수 ${fmt(s.score)} · 성 ${s.castles.filter(c => c.owner === 'p').length} · 카드 ${s.cards.length}장`;
    $('pauseMenu').hidden = false;
  }
  function openRules() { $('rulesModal').hidden = false; }
  U.openRules = openRules;

  function backToTitle() {
    $('scrGame').classList.remove('active');
    $('scrTitle').classList.add('active');
    started = false;
    closeSheet();
    $('btnContinue').hidden = !YE.hasSave();
    buildTitle();
  }
  U.backToTitle = backToTitle;

  function tapAt(sx, sy) {
    const s = YE.s; if (!s || s.paused || s.over) return;
    const rect = $('cv').getBoundingClientRect();
    sx -= rect.left; sy -= rect.top;
    const w = YR.screenToWorld(sx, sy);
    /* 부대 */
    let hit = null, hd = 24;
    s.squads.forEach(q => {
      if (q.state === 'dead') return;
      const p = YR.worldToScreen(q.x, q.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < hd) { hd = d; hit = q; }
    });
    /* 성 */
    let castle = null, cd = 42;
    s.castles.forEach(c => {
      const def = YW.BY_ID[c.id];
      const p = YR.worldToScreen(def.x, def.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < cd) { cd = d; castle = c; }
    });
    if (castle && (!hit || cd < 30 || cd < hd)) { onCastleTap(castle); return; }
    if (hit) {
      if (hit.side === 'p') { selectSquad(hit.id); closeSheet(); }
      else if (s.selected) {
        const q = YE.sqById(s.selected);
        if (q) { YE.orderMove(q.id, { x: hit.x, y: hit.y, squadId: hit.id }); toast('적 부대를 추격!'); s.selected = null; $('cmdHint').hidden = true; renderChips(true); }
      } else toast('먼저 우리 부대를 탭하세요', 'warn');
      return;
    }
    /* 땅 */
    if (s.selected) {
      const q = YE.sqById(s.selected);
      if (q) {
        YE.orderMove(q.id, { x: w.x, y: w.y });
        toast('이동');
        s.selected = null;
        $('cmdHint').hidden = true;
        renderChips(true);
        closeSheet();
      }
    } else closeSheet();
  }

  /* =====================================================================
   * 엔진 이벤트
   * ===================================================================== */
  function bindEngine() {
    YE.on('capture', d => {
      toast(`${d.name} 함락! +${d.loot} 식량`);
      YR.markDirty();
    });
    YE.on('lost', d => { toast(`⚠ ${YW.BY_ID[d.castle].name}을(를) 빼앗겼다!`, 'warn'); YR.markDirty(); });
    YE.on('threat', d => {
      const def = YW.BY_ID[d.castle];
      toast(`⚠ ${def.name}이 공성당하고 있다!`, 'warn');
      YJSfx.play('alarm');
    });
    YE.on('hero', d => toast(`🎖 ${d.name}(${d.rarity}) 합류!`, 'hero'));
    YE.on('train', () => toast('새 부대 편성!'));
    YE.on('squadLost', () => toast('부대 하나가 전멸했다 — 성에서 재편성하라', 'warn'));
    YE.on('card', d => showCards(d.offer, d.reason));
    YE.on('season', d => showSeason(d.sea));
    YE.on('over', d => showOver(d));
    YE.on('horn', () => { });
    YE.on('develop', () => YR.markDirty());
  }

  function showCards(offer, reason) {
    $('cmReason').textContent = reason || '전술 선택';
    $('cmSub') && 0;
    $('cmCards').innerHTML = offer.map(id => {
      const c = YE.CARDS.find(x => x.id === id);
      return `<button class="cm-card" data-card="${c.id}">
        <span class="cm-ic">${c.icon}</span>
        <span class="cm-cbody"><span class="cm-kind">${c.kind}</span><span class="cm-name">${c.name}</span><span class="cm-desc">${c.desc}</span></span>
      </button>`;
    }).join('');
    $('cardModal').hidden = false;
    closeSheet();
    YJSfx.play('event');
  }
  U.showCards = showCards;

  function showSeason(sea) {
    const box = $('seasonFx');
    box.style.setProperty('--sc', sea.color);
    box.innerHTML = `<div class="sf-inner" style="--sc:${sea.color}">
      <div class="sf-hanja">${sea.hanja}</div>
      <div class="sf-name">${sea.name} — ${sea.title}</div>
      <div class="sf-desc">${sea.desc}</div></div>`;
    box.hidden = false;
    clearTimeout(showSeason._t);
    showSeason._t = setTimeout(() => { box.hidden = true; }, 2800);
  }

  function showOver(d) {
    const s = YE.s;
    const win = d.win;
    $('overModal').classList.toggle('lose', !win);
    $('overModal').hidden = false;
    $('omCrest').textContent = win ? '🏆' : '💀';
    $('omTitle').textContent = win ? '천하통일' : '패배';
    $('omWhy').textContent = d.why;
    $('omStats').innerHTML = `
      <span class="om-stat"><b>${fmt(d.score)}</b>점수</span>
      <span class="om-stat"><b>${s.castles.filter(c => c.owner === 'p').length}</b>성</span>
      <span class="om-stat"><b>${s.captures}</b>함락</span>
      <span class="om-stat"><b>${s.cards.length}</b>카드</span>`;
    closeSheet();
    saveSoon();
  }

  /* =====================================================================
   * 토스트
   * ===================================================================== */
  function toast(text, kind) {
    const box = $('toastBox');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s, transform .3s'; el.style.opacity = '0'; el.style.transform = 'translateY(-6px)'; }, 1700);
    setTimeout(() => el.remove(), 2100);
    while (box.children.length > 3) box.firstChild.remove();
  }
  U.toast = toast;

  /* =====================================================================
   * 프레임
   * ===================================================================== */
  U.frame = function (t, dt) {
    const s = YE.s;
    if (!started || !s) return;
    updateHud(false);
    if (s.over && $('overModal').hidden) showOver(s.over);
    if (s.seasonFx && $('seasonFx').hidden) {
      /* 계절 배너는 이벤트로 이미 표시되지만, 로드 직후에도 맞춘다 */
    }
  };

  global.YUI = U;
})(window);
