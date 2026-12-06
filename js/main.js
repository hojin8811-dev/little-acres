/*! 삼국지 꼬마 영지전 v1 — 부트스트랩 · 뒤로가기 가드 · PWA · 디버그 API */
(function (global) {
  'use strict';
  const YD = global.YD, UI = global.YJUI;
  const errs = [];
  global.__YJ_ERRS = errs;

  global.addEventListener('error', e => errs.push(String(e.message || e.error)));
  global.addEventListener('unhandledrejection', e => errs.push('promise: ' + String(e.reason)));
  const origErr = console.error.bind(console);
  console.error = function (...a) { errs.push(a.map(String).join(' ')); origErr(...a); };

  const game = new YJEngine();
  global.__YJ_GAME = game;

  /* ================= 뒤로가기 가드 ================= */
  const Back = {
    active: false, armed: false, hits: 0, timer: null,
    reset() {
      if (!this.active) {
        try { history.pushState({ yj: 'guard' }, '', location.href); this.active = true; } catch (e) { }
      }
      this.armed = false;
      global.__YJ_GUARD = this;
    },
    push() { try { history.pushState({ yj: 'guard' }, '', location.href); } catch (e) { } },
    onPop() {
      if (!this.active) return;
      this.hits++;
      // 1) 열린 모달 닫기
      const mw = document.getElementById('modalWrap');
      if (mw && !mw.hidden) { UI.closeModal(); this.push(); return; }
      // 1-1) 열린 바텀 시트 먼저 닫기
      if (UI.drawerOpen) { UI.closeDrawer(); this.push(); return; }
      // 2) 열린 타일 카드/선택 닫기
      const tc = document.getElementById('tileCard');
      if (tc && !tc.hidden) { tc.hidden = true; UI.sel = null; this.push(); return; }
      // 3) 기본 화면: 한 번 더 눌러야 종료
      if (this.armed) {
        this.armed = false; this.active = false;
        history.back();
        return;
      }
      this.armed = true;
      this.push();
      UI.toast('한 번 더 누르면 나갑니다', false);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.armed = false; }, 2200);
    },
  };
  global.YJBack = Back;
  global.addEventListener('popstate', () => Back.onPop());

  /* ================= 디버그/검증 API ================= */
  const YJ = {
    get game() { return game; },
    get state() { return game.s; },
    get ui() { return UI; },
    errors: () => errs.slice(),
    newGame(seed, faction, opts) { game.newGame(seed, faction, opts); UI.updateTitle(); },
    faction(id) { UI.factionSel = id || UI.factionSel; UI.applyFactionSkin(); UI.renderTitleLords(); UI.renderTitleLoadout(); return UI.factionSel; },
    loadout(opts) { return UI.setLoadout(opts); },
    season(id) {
      const i = YD.SEASONS.findIndex(s => s.id === id);
      if (i < 0) return null;
      game.s.clock = i * YD.SEASON_SEC + 1;
      game.emit('change'); UI.refreshHUD(true); UI.setSeasonSkin(YD.SEASONS[i].id);
      return game.season();
    },
    setClock(t) { game.s.clock = t; game.emit('change'); UI.refreshHUD(true); return game.season(); },
    bonus() { return game.factionBonus(); },
    officers(owner) { return game.officerCandidates(owner); },
    captureChance(tileType, level, count, owner) {
      return game.captureChance({ tile: { t: tileType || 'base' }, defender: owner || 'wei', def: { level: level || 1, count: count || 0 } });
    },
    pendingCapture() { return game.s ? game.s.pendingCapture : null; },
    resolveCapture(r) { return game.resolveCapture(r); },
    forceCapture(f) { return game.forceCapture(f); },
    strategy(id) { if (id) game.s.strategy = id; UI.updateStrategyBtn(); return game.s.strategy; },
    autoStrategy(on) { return game.setAutoStrategy(on); },
    autoOn() { return !!(game.s && game.s.autoStrategy); },
    /* v11 · 전투 팝업 간소화 */
    quiet(on) { const r = game.setQuietBattle(on); UI.updateBattleMini(); return r; },
    quietOn() { return !!(game.s && game.s.quietBattle !== false); },
    quietFor(b) { return b ? game.isQuietBattle(b) : null; },
    important(b) { return b ? game.battleIsImportant(b) : null; },
    battleQuiet() { const b = game.s && game.s.activeBattle; return b ? game.isQuietBattle(b) : null; },
    /* v12 · 자동 보충 · 본진 위기 · 출진 사유 · 점령 보상 */
    refillAll(on) { const r = game.setAutoRefill(on); UI.renderPanel(); return r; },
    refillOn() { return !!(game.s && game.s.autoRefill !== false); },
    squadRefill(i, on) { const r = game.setSquadRefill(i, on); UI.renderPanel(); return r; },
    refillSquad(i) { return game.refillSquad(i, { silent: true }); },
    baseThreat() { return game.baseThreat ? game.baseThreat() : null; },
    baseAlert() {
      const el = document.getElementById('baseAlert');
      return el ? { hidden: el.hidden, text: el.textContent.replace(/\s+/g, ' ').trim(), cls: el.className } : null;
    },
    attackReason(code) { return game.attackReason(code); },
    capturePreview(type, lv) { return game.captureRewardAmount({ t: type || 'forest', lv: lv || 1 }); },
    captureBonus() { return (game.s && game.s.captureBonus) || 0; },
    ruinsOpenAt() { return YD.RUIN_OPEN_AT || 1200; },
    fxKinds() { return Array.from(new Set((UI.fx || []).map(f => f.k))); },
    aiForce(id, relic) {
      const ai = game.s.ai.find(a => a.alive && (!id || a.id === id)) || game.s.ai.find(a => a.alive);
      return ai ? Object.assign({ id: ai.id, name: ai.name }, game.aiMarchForce(ai, !!relic)) : null;
    },
    defenseAt(x, y) {
      const t = game.tile(x, y); if (!t) return null;
      const d = game.tileDefenseForce(t, x, y);
      return { tile: t.t, owner: t.owner, rl: t.rl || 0, count: d.count, level: d.level, unit: d.unit, name: d.name, power: game.tilePower(x, y) };
    },
    helpStats() {
      const m = document.getElementById('modal');
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return {
        cards: m.querySelectorAll('.rule-card').length,
        grid: m.querySelectorAll('.rules-grid').length,
        win: (m.querySelector('.rules-win') || {}).textContent ? m.querySelector('.rules-win').textContent.replace(/\s+/g, ' ').trim() : '',
        h: Math.round(r.height), w: Math.round(r.width), scrollH: m.scrollHeight, clientH: m.clientHeight,
      };
    },
    missions() { return game.missionState(); },
    missionDef() { return game.missionDef(); },
    missionValue(type) { return game.missionValue({ type }); },
    missionAdvance() { game.missionTick(); return game.missionState(); },
    missionBar() {
      const el = document.getElementById('missionBar');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { hidden: el.hidden, text: el.textContent.replace(/\s+/g, ' ').trim(), cls: el.className,
        w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) };
    },
    strategies() { return game.strategyList(); },
    canStrategy(id) { return game.canUseStrategy(id); },
    commanders(owner) { return game.commanderList(owner).filter(o => !owner || game.tile(o.x, o.y).owner === owner); },
    cmdrAt(x, y) { const t = game.tile(x, y); return game.aiCommander(t && t.owner, t, x, y); },
    useStrategy(id) { return game.useStrategy(id || game.s.strategy); },
    riverTiles() { return game.s.tiles.map((t, i) => ({ t: t.t, x: i % 21, y: Math.floor(i / 21) })).filter(t => t.t === 'river' || t.t === 'gorge'); },
    blocked(x, y) { return game.isBlocked(game.tile(x, y)); },
    sim(a, b, opts) { return YJEngine.simulate(a, b, opts); },
    start() { UI.startGame(); },
    continueGame() { return game.load() && (UI.startGame(), true); },
    tileScreen(x, y) { return UI.tileScreen(x, y); },
    centerOn(x, y) { UI.focus(x + 0.5, y + 0.5); return UI.tileScreen(x, y); },
    openTab(tab) { UI.openDrawer(tab); return UI.tab; },
    closeDrawer() { UI.closeDrawer(); },
    select(x, y) { UI.selectTile(x, y); return UI.sel; },
    tileInfo(x, y) { return game.tileSummary(x, y); },
    send(i, x, y) { return game.sendSquad(i, x, y); },
    upgrade(key) { return game.upgradeBuilding(key); },
    craft(slot) { return game.craftGear(game.s.squads.indexOf(game.activeSquad()), slot); },
    reroll(slot) { return game.rerollGear(game.s.squads.indexOf(game.activeSquad()), slot); },
    recruitHero() { return game.recruitHero(); },
    heroPool() { return game.heroPoolInfo(); },
    heroes() { return YD.HEROES.map(h => ({ id: h.id, name: h.name, faction: h.faction, rarity: h.rarity, unit: h.unit })); },
    auto(i, on) { return game.setAuto(i, on); },
    autoInfo() { return game.s.squads.map((sq, i) => ({ i, auto: !!sq.auto, state: sq.state, count: sq.count, unit: sq.unit, hero: sq.hero })); },
    autoCands(i) { return game.autoCandidates(game.s.squads[i || 0]).slice(0, 6); },
    assign(i, heroId) { return game.assignHero(i, heroId); },
    explore() { return game.explore(); },
    treasure(id) { return game.toggleTreasure(id); },
    defend(i, x, y) { return game.defendSquad(i, x, y); },
    events() { return game.s ? (game.s.events || []) : []; },
    eventAt(x, y) { return game.eventAt(x, y); },
    spawnEvent(type, x, y) { return game.spawnEvent(type, x, y); },
    aiMarches() { return game.s ? (game.s.aiMarches || []) : []; },
    forceAiMarch(x, y, aiId) {
      const s = game.s;
      const ai = s.ai.find(a => a.alive && (!aiId || a.id === aiId)) || s.ai.find(a => a.alive);
      if (!ai) return null;
      return game.startAiMarch(ai, x, y, { dur: 4 });
    },
    battle() { return game.s ? game.s.activeBattle : null; },
    meta() { return global.YJMeta ? YJMeta.read() : null; },
    buyPerk(id) { return global.YJMeta ? YJMeta.buy(id) : null; },
    setMuted(b) { if (global.YJSfx) YJSfx.setMuted(b); UI.syncSound(); return global.YJSfx ? YJSfx.isMuted() : null; },
    speed(n) { game.s.speed = n; game.emit('change'); UI.refreshHUD(true); },
    pause(b) { game.s.paused = b === undefined ? !game.s.paused : !!b; game.emit('change'); UI.refreshHUD(true); },
    save() { game.save(); },
    skip(seconds) {
      const step = 0.25;
      let left = seconds;
      while (left > 0) { game.tick(Math.min(step, left)); left -= step; }
      UI.refreshHUD(true); UI.renderPanel(); return game.s.clock;
    },
    give(res) { Object.keys(res).forEach(k => game.s.res[k] = (game.s.res[k] || 0) + res[k]); game.emit('change'); },
    tileOwner(x, y) { const t = game.tile(x, y); return t ? t.owner : null; },
    counts() {
      const c = { p: 0, neutral: 0 };
      game.s.tiles.forEach(t => { if (t.owner === 'p') c.p++; else if (!t.owner) c.neutral++; else c[t.owner] = (c[t.owner] || 0) + 1; });
      return c;
    },
    win(kind) {
      if (kind === 'ruin10') { const t = game.s.tiles.find(t => t.t === 'ruin'); t.owner = 'p'; t.rl = 10; }
      else if (kind === 'ruins3') { game.s.tiles.filter(t => t.t === 'ruin').slice(0, 3).forEach(t => { t.owner = 'p'; }); }
      game.checkEnd(); return game.s.over;
    },
    overflow() {
      const vw = innerWidth, vh = innerHeight, bad = [];
      const inScroll = el => {
        let p = el.parentElement;
        while (p) {
          const cs = getComputedStyle(p);
          if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) return true;
          p = p.parentElement;
        }
        return false;
      };
      const nodes = document.querySelectorAll('#scrGame *, #scrTitle *, #modal *');
      nodes.forEach(el => {
        if (el.closest && el.closest('#skillCutin')) return;   // 연출 오버레이는 화면 밖으로 뻗는 것이 정상
        if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return;
        if (inScroll(el)) return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        if (r.right > vw + 1 || r.bottom > vh + 1 || r.left < -1 || r.top < -1) {
          bad.push({ why: 'outside', tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), r: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] });
        }
        const cs = getComputedStyle(el);
        if (el.children.length === 0 && el.textContent.trim() && (cs.overflow === 'hidden' || cs.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis') {
          bad.push({ why: 'clipped', tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth, text: el.textContent.trim().slice(0, 30) });
        }
      });
      return bad;
    },
    dataCheck() {
      return {
        units: YD.unitList().length,
        heroes: YD.HEROES.length,
        treasures: YD.TREASURES.length,
        affixes: YD.EQUIP_AFFIXES.length,
        affixCount: YJ.game ? YD.EQUIP_AFFIXES.length : 0,
      };
    },
  };
  global.YJ = YJ;

  global.addEventListener('beforeunload', () => { try { game.save(true); } catch (e) { } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { try { game.save(true); } catch (e) { } } });

  /* ================= v5 · PC 키보드 조작 ================= */
  global.addEventListener('keydown', e => {
    if (!game.s || game.s.over) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (document.getElementById('modalWrap') && !document.getElementById('modalWrap').hidden) return;
    if (e.code === 'Space') { e.preventDefault(); game.s.paused = !game.s.paused; game.emit('change'); UI.refreshHUD(true); }
    else if (e.key === '1' || e.key === '2' || e.key === '3') { game.s.speed = +e.key; game.emit('change'); UI.refreshHUD(true); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); UI.setZoom(UI.cam.zoom * 1.18); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); UI.setZoom(UI.cam.zoom / 1.18); }
    else if (e.key === 'f' || e.key === 'F') UI.focusPlayer();
    else if (e.key === 'm' || e.key === 'M') { if (global.YJSfx) { YJSfx.toggle(); UI.syncSound(); } }
  });

  /* ================= PWA ================= */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    global.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { });
    });
  }

  /* ================= 시작 ================= */
  UI.init(game);
  UI.updateTitle();
  Back.reset();   // 타이틀에서도 실수로 뒤로가기 해도 바로 나가지 않게

  // ?new=1 로 바로 시작 (검증/공유용)
  const q = new URLSearchParams(location.search);
  if (q.get('new') === '1') { game.newGame(+q.get('seed') || 12345); UI.startGame(); }
  else if (q.get('load') === '1' && game.hasSave()) { game.load(); UI.startGame(); }
})(window);
