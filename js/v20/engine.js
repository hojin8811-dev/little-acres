/*!
 * 삼국지-꼬마영지전 v2.0 — 실시간 전장 엔진 (engine.js)
 * ---------------------------------------------------------------
 * 지도 한 장이 유일한 무대다. 별도 전투 팝업은 없다.
 *   · 부대 = 지도 위 도트 병사 대열 (전열 방패/창 · 후열 궁 · 측면 기병 · 선두 장수)
 *   · 도로를 따라 걷다가 적 부대와 마주치면 그 자리에서 야전
 *   · 성에 닿으면 성벽을 두드리는 공성전 → 함락되면 세력 색 영토가 번진다
 *   · 계절 4×5분 = 20분 한 판 · 거점/계절마다 3택1 카드로 빌드업
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';

  const E = {};
  const listeners = {};
  E.on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
  function emit(ev, data) {
    (listeners[ev] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });
    (listeners['*'] || []).forEach(fn => { try { fn(ev, data); } catch (e) { } });
  }
  E.emit = emit;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  E.clamp = clamp; E.dist = dist;

  /* ============================================================
   * 1. 상수 · 계절 · 카드
   * ============================================================ */
  const SEASON_SEC = 300;
  const TOTAL_SEC = SEASON_SEC * 4;
  const SEASONS = [
    { id: 'spring', name: '봄', hanja: '春', icon: 'spring', color: '#8ee06a',
      title: '영토 확장', desc: '중립 성을 달래어 차지하라 — 세력의 색이 번진다', ai: 0.78, prod: 1.0, speed: 1.08 },
    { id: 'summer', name: '여름', hanja: '夏', icon: 'summer', color: '#ffd75e',
      title: '거점 쟁탈', desc: '요충지가 눈에 들어온다 — 성벽을 두드려라', ai: 1.02, prod: 1.18, speed: 1.0 },
    { id: 'autumn', name: '가을', hanja: '秋', icon: 'autumn', color: '#ffa057',
      title: '총력전', desc: '모든 부대가 달린다 — 전선이 무너진다', ai: 1.28, prod: 1.1, speed: 1.12 },
    { id: 'winter', name: '겨울', hanja: '冬', icon: 'winter', color: '#9fdcff',
      title: '천하 결전', desc: '본진을 함락하거나 요충지 3곳을 지켜라', ai: 1.55, prod: 1.0, speed: 1.0 },
  ];
  E.SEASON_SEC = SEASON_SEC; E.TOTAL_SEC = TOTAL_SEC; E.SEASONS = SEASONS;

  /* ---- 3택1 카드 — 판마다 다른 빌드업 ---- */
  const CARDS = [
    { id: 'atk', kind: '전술', name: '맹훈련', icon: '⚔', desc: '모든 부대 공격력 +12%',
      apply: m => { m.atk += 0.12; } },
    { id: 'guard', kind: '전술', name: '철벽 진형', icon: '🛡', desc: '받는 피해 -10%',
      apply: m => { m.dmgRed = Math.min(0.45, m.dmgRed + 0.10); } },
    { id: 'speed', kind: '전술', name: '신속 행군', icon: '🐎', desc: '행군 속도 +18%',
      apply: m => { m.speed += 0.18; } },
    { id: 'bow', kind: '전술', name: '궁진', icon: '🏹', desc: '궁병 부대 공격력 +25%',
      apply: m => { m.bow += 0.25; } },
    { id: 'cav', kind: '전술', name: '철기 돌격', icon: '🐎', desc: '기병 부대 공격력 +30%',
      apply: m => { m.cav += 0.30; } },
    { id: 'spear', kind: '전술', name: '창벽', icon: '🔱', desc: '창병 상성 +30%',
      apply: m => { m.spear += 0.30; } },
    { id: 'rage', kind: '전술', name: '분노의 북', icon: '🥁', desc: '분노 충전 +40%',
      apply: m => { m.rage += 0.40; } },
    { id: 'horn', kind: '전술', name: '호령의 달인', icon: '📯', desc: '호령 쿨다운 -25% · 지속 +2초',
      apply: m => { m.hornCd = Math.min(0.5, m.hornCd + 0.25); m.hornDur += 2; } },
    { id: 'heal', kind: '전술', name: '전의 충전', icon: '💚', desc: '점령 시 병력 20% 회복',
      apply: m => { m.captureHeal += 0.20; } },
    { id: 'prod', kind: '전술', name: '둔전 개간', icon: '🌾', desc: '모든 자원 생산 +20%',
      apply: m => { m.prod += 0.20; } },
    { id: 'loot', kind: '전술', name: '노획', icon: '🎁', desc: '점령 보상 +50%',
      apply: m => { m.loot += 0.50; } },
    { id: 'score', kind: '전술', name: '명예', icon: '🏅', desc: '점수 획득 +25%',
      apply: m => { m.score += 0.25; } },
    { id: 'regen', kind: '전술', name: '군의', icon: '✚', desc: '모든 부대 초당 병력 회복',
      apply: m => { m.regen += 0.35; } },

    { id: 'chitu', kind: '보물', name: '적토마', icon: '🐎', desc: '행군 속도 +25%',
      apply: m => { m.speed += 0.25; } },
    { id: 'sunzi', kind: '보물', name: '손자병법', icon: '📜', desc: '분노 충전 +30%',
      apply: m => { m.rage += 0.30; } },
    { id: 'jade', kind: '보물', name: '전국옥새', icon: '🟨', desc: '점수 +50%',
      apply: m => { m.score += 0.50; } },
    { id: 'uicheon', kind: '보물', name: '의천검', icon: '🗡', desc: '공격력 +10%',
      apply: m => { m.atk += 0.10; } },
    { id: 'paljin', kind: '보물', name: '팔진도', icon: '🀄', desc: '받는 피해 -8%',
      apply: m => { m.dmgRed = Math.min(0.45, m.dmgRed + 0.08); } },
    { id: 'taepyeong', kind: '보물', name: '태평요술서', icon: '📖', desc: '모든 부대 초당 병력 회복 +',
      apply: m => { m.regen += 0.5; } },
    { id: 'plow', kind: '보물', name: '황금 쟁기', icon: '🌾', desc: '자원 생산 +25%',
      apply: m => { m.prod += 0.25; } },
    { id: 'lantern', kind: '보물', name: '서리 등불', icon: '🏮', desc: '겨울에도 생산 -없음 · 공격 +8%',
      apply: m => { m.winter = 1; m.atk += 0.08; } },
  ];
  E.CARDS = CARDS;

  const blankMods = () => ({ atk: 0, dmgRed: 0, speed: 0, bow: 0, cav: 0, spear: 0, rage: 0,
    hornCd: 0, hornDur: 0, captureHeal: 0, prod: 0, loot: 0, score: 0, regen: 0, winter: 0 });

  /* ============================================================
   * 2. 상태
   * ============================================================ */
  E.s = null;
  const sqById = id => E.s.squads.find(q => q.id === id && q.state !== 'dead') || null;
  E.sqById = sqById;

  E.unitOf = id => (global.YD && YD.UNITS[id]) || { atk: 10, hp: 60, def: 0.1, move: 1, range: 1, name: id, color: '#ccc' };
  E.heroOf = id => (global.YD && id ? YD.heroById(id) : null);
  E.heroName = id => { const h = E.heroOf(id); return h ? h.name : ''; };

  function facInfo(side) {
    if (!global.YW) return { color: '#ccc', faction: side };
    if (side === 'p') return YW.FAC[E.s.playerFac] || { color: '#ccc', faction: '아군' };
    return YW.FAC[side] || { color: '#aaa', faction: side };
  }
  E.facInfo = facInfo;
  E.sideColor = side => facInfo(side).color;
  E.sideName = side => (side === 'p' ? '아군' : facInfo(side).faction);
  E.sideFull = side => (side === 'p' ? '아군 ' + (facInfo('p').faction || '') : facInfo(side).faction);
  const sideColor = E.sideColor;
  const sideName = E.sideName;
  const heroName = E.heroName;
  const unitOf = E.unitOf;

  function castleState(id) { return E.s.castles.find(c => c.id === id); }
  E.castleState = castleState;
  function castleDef(id) { return YW.BY_ID[id]; }
  E.castleDef = castleDef;
  /* 천하 요충지 — 가을(10분)에 개방된다 */
  function keyLocked(c) { return !!c && !c.owner && castleDef(c.id).type === 'key' && E.s.season < 2; }
  E.keyLocked = keyLocked;

  /* ============================================================
   * 3. 새 게임
   * ============================================================ */
  E.newGame = function (opts) {
    opts = opts || {};
    const fac = opts.faction || 'shu';
    const unit = opts.unit || 'shield';
    const hero = opts.hero || (global.YD ? (YD.startHeroes(fac)[0] || {}).id : null);
    const s = {
      version: 20, seed: opts.seed || 20261206,
      playerFac: fac, startUnit: unit, startHero: hero,
      clock: 0, season: 0, paused: false, speed: 1, auto: true, over: null,
      res: { food: 330, wood: 300, iron: 170, scroll: 24 },
      mods: blankMods(), cards: [], ownedHeroes: hero ? [hero] : [],
      castles: [], squads: [], nextSq: 1,
      score: 0, kills: 0, captures: 0, lostCapital: false, growth: 0,
      hornCd: 0, hornT: 0, hornCount: 0,
      fx: [], cutin: null, duel: null, order: null,
      log: [], cardOffer: null, cardReason: '', seasonFx: null,
      stats: { battles: 0, sieges: 0, duels: 0, cards: 0 },
      lastAuto: 0, cardCount: 0, seasonCards: 0,
      squadSlot: 2, territoryDirty: 0, tutorial: 0,
    };
    E.s = s;

    /* 성 초기화 — 5대 본진은 세력 소유, 나머지는 중립 */
    YW.CASTLES.forEach(def => {
      const owner = def.type === 'capital' ? (def.fac === fac ? 'p' : def.fac) : null;
      const mineCap = def.type === 'capital' && def.fac === fac;
      const wall = def.wall + (mineCap ? 100 : 0);
      s.castles.push({
        id: def.id, owner, lv: def.lv, wall, maxWall: wall,
        gar: def.type === 'capital' ? def.gar + (mineCap ? 6 : 0) : def.gar, inflT: owner ? 1 : 0,
        gov: false, dmgT: 0,
      });
    });

    /* 내 부대 2개 — 첫 부대는 타이틀에서 고른 병종·장수 */
    const home = YW.CASTLES.find(c => c.fac === fac && c.type === 'capital');
    addSquad('p', fac, unit, hero, 24, home, 'p1');
    addSquad('p', fac, pickOtherUnit(unit), null, 22, home, 'p2');

    /* AI 세력은 각자 본진에서 1부대씩 */
    YD.FACTIONS.filter(f => (f.bonus && f.bonus.id) !== fac).forEach(f => {
      const key = f.bonus.id;
      const cap = YW.CASTLES.find(c => c.fac === key && c.type === 'capital');
      const h = (YD.heroesOf(key, 'legend')[0] || {}).id || null;
      addSquad(key, key, key === 'wu' ? 'bow' : key === 'wei' ? 'cavalry' : 'shield', h, 20, cap, 'a-' + key);
    });

    addLog(`⚔ ${facInfo('p').faction} · ${YW.FAC[fac].place}에서 출진 — 지도 위에서 직접 지휘하라`, 'big');
    addLog('봄 — 중립 성을 차지해 세력의 색을 넓혀라', 'season');
    s.territoryDirty = 1;
    emit('new', s);
    return s;
  };

  function pickOtherUnit(exclude) {
    const list = (YD.UNIT_ORDER || ['shield', 'spear', 'bow', 'cavalry']).filter(u => u !== exclude);
    return pick(list);
  }

  function addSquad(side, fac, unit, hero, count, at, id) {
    const s = E.s;
    const n = s.squads.filter(q => q.side === side && q.state !== 'dead').length;
    const off = side === 'p' ? (n === 0 ? -52 : 52) : 0;
    const maxCount = side === 'p' ? Math.min(36, Math.max(count, 24 + (s.growth || 0))) : count;
    const sq = {
      id: id || ('s' + (s.nextSq++)), side, fac, unit, hero: hero || null,
      count, max: maxCount, x: at.x + off + rnd(-4, 4), y: at.y + 50 + n * 22,
      home: at.id, path: [], dest: null, state: 'idle', face: -Math.PI / 2,
      atkCd: 0, rage: 0, foe: null, shieldT: 0, weakenT: 0, retreatT: 0,
      hitT: 0, born: s.clock, kills: 0, deadT: 0, gear: {},
    };
    s.squads.push(sq);
    return sq;
  }
  E.addSquad = addSquad;

  /* ============================================================
   * 4. 유틸 — 로그 · fx · 사운드
   * ============================================================ */
  function addLog(text, kind) {
    const s = E.s;
    s.log.push({ t: Math.round(s.clock), text, kind: kind || '' });
    if (s.log.length > 80) s.log.shift();
    emit('log', { text, kind });
  }
  E.addLog = addLog;

  function fx(o) { E.s.fx.push(Object.assign({ life: 0.7, max: 0.7 }, o)); }
  E.fx = fx;
  function sfx(n) { if (global.YJSfx) global.YJSfx.play(n); }

  /* ============================================================
   * 5. 시계 · 계절 · 자원
   * ============================================================ */
  E.tick = function (dt) {
    const s = E.s;
    if (!s || s.over) return;
    if (s.paused || s.cardOffer) { ageFx(dt * 0.2); return; }
    dt = Math.min(0.06, dt) * s.speed;
    s.clock += dt;

    /* 계절 전환 */
    const nextSeason = Math.min(3, Math.floor(s.clock / SEASON_SEC));
    if (nextSeason !== s.season) { s.season = nextSeason; onSeason(); }
    if (s.pendingCardAt) {
      if (s.clock >= s.pendingCardAt) {
        if (!s.cardOffer) { const r = s.pendingCardReason; s.pendingCardAt = 0; E.offerCards(r); }
        else s.pendingCardAt = s.clock + 2;
      }
    }

    /* 자원 */
    s.incomeT = (s.incomeT || 0) + dt;
    if (s.incomeT >= 0.5) { produce(s.incomeT); s.incomeT = 0; }

    /* 성 성장 · 태수 위임 */
    s.govT = (s.govT || 0) + dt;
    if (s.govT >= 3) { s.govT = 0; governorTick(); }

    /* 지도 위 부대 */
    for (const sq of s.squads) updateSquad(sq, dt);
    checkContacts();
    aiTick(dt);
    respawnTick(dt);

    /* 쿨다운/버프/영향권 애니메이션 */
    s.hornCd = Math.max(0, s.hornCd - dt);
    s.hornT = Math.max(0, s.hornT - dt);
    s.castles.forEach(c => { if (c.inflT < 1) c.inflT = Math.min(1, c.inflT + dt * 0.7); });

    /* 점수 · 승패 */
    refreshScore();
    checkOver();

    /* 3택1 카드 트리거(계절/거점) */
    ageFx(dt);
    s.territoryDirty = 1;
  };

  function produce(dt) {
    const s = E.s;
    const season = SEASONS[s.season];
    let prod = 0;
    s.castles.forEach(c => {
      if (c.owner !== 'p') return;
      const def = castleDef(c.id);
      const mul = (0.6 + (c.lv - 1) * 0.18) * (1 + s.mods.prod) * season.prod;
      s.res.food += def.prod.food * mul * dt;
      s.res.wood += def.prod.wood * mul * dt;
      s.res.iron += def.prod.iron * mul * dt;
      prod += def.prod.food;
    });
    s.res.scroll = Math.min(999, s.res.scroll + prod * 0.012 * dt);
  }

  /* 플레이어 부대 전멸 복구 — 본진에서 다시 일으킨다(식량 60) */
  function respawnTick(dt) {
    const s = E.s;
    s.respawnT = (s.respawnT || 0) + dt;
    if (s.respawnT < 1) return;
    s.respawnT = 0;
    const alive = s.squads.filter(q => q.side === 'p' && q.state !== 'dead');
    const cap = s.castles.find(c => c.owner === 'p' && castleDef(c.id).type === 'capital');
    if (!cap || alive.length >= s.squadSlot) return;
    if (s.res.food < 60) return;
    const dead = s.squads.filter(q => q.side === 'p' && q.state === 'dead');
    const last = dead.reduce((m, q) => Math.max(m, q.deadT || 0), 0);
    if (dead.length && s.clock - last < 15) return;
    s.res.food -= 60;
    const sq = addSquad('p', s.playerFac, pickOtherUnit('shield'), null, 14, castleDef(cap.id));
    addLog(`⚑ 본진에서 부대를 다시 일으켰다 — ${E.unitOf(sq.unit).name} 14명 (식량 60)`, 'big');
    emit('train', { squad: sq.id, respawn: true });
  }

  function governorTick() {
    const s = E.s;
    /* 성 수비병은 시간이 지나면 다시 모인다 — 공성 중인 성은 제외 */
    s.castles.forEach(c => {
      const under = s.squads.some(q => q.state === 'siege' && q.dest === c.id);
      if (under) return;
      const base = castleDef(c.id).gar + (c.owner === 'p' ? 6 : 0) + Math.floor(s.clock / 180) * 1.5 + s.season * 2;
      if (c.gar < base) c.gar = Math.min(base, c.gar + 0.9);
    });
    s.castles.forEach(c => {
      if (c.owner !== 'p' || !c.gov) return;
      const def = castleDef(c.id);
      if (c.lv < 6) {
        const cost = devCost(c);
        if (s.res.wood >= cost.wood && s.res.food >= cost.food && s.res.iron >= cost.iron) {
          s.res.wood -= cost.wood; s.res.food -= cost.food; s.res.iron -= cost.iron;
          c.lv++; c.maxWall += 20; c.wall = Math.min(c.maxWall, c.wall + 30);
        }
      } else if (c.wall < c.maxWall * 0.7 && s.res.wood >= 24) {
        s.res.wood -= 24; c.wall = Math.min(c.maxWall, c.wall + 28);
      }
    });
    /* 아군 부대 자동 보충 — 내 성 근처에서 쉬는 부대 */
    s.squads.forEach(sq => {
      if (sq.side !== 'p' || sq.state !== 'idle') return;
      const c = nearestOwnCastle(sq);
      if (!c || dist(sq.x, sq.y, c.x, c.y) > 100) return;
      if (sq.count >= sq.max) return;
      const need = Math.min(sq.max - sq.count, 3);
      const cost = Math.ceil(need * 4);
      if (s.res.food < cost + 10) return;
      s.res.food -= cost; sq.count += need;
    });
  }

  function devCost(c) { return { wood: 32 + c.lv * 18, food: 24 + c.lv * 14, iron: 6 + c.lv * 4 }; }
  E.devCost = devCost;

  function onSeason() {
    const s = E.s, sea = SEASONS[s.season];
    s.seasonFx = { name: sea.name, title: sea.title, desc: sea.desc, color: sea.color, life: 2.8, max: 2.8 };
    addLog(`${sea.icon ? '' : ''}${sea.name} — ${sea.title}. ${sea.desc}`, 'season');
    /* 계절마다 성벽을 보강하고 수비를 더한다 — 후반으로 갈수록 공성이 두꺼워진다 */
    s.castles.forEach(c => {
      const cap = castleDef(c.id).type === 'capital';
      c.maxWall = Math.round(c.maxWall * (cap ? 1.16 : 1.10));
      c.wall = Math.min(c.maxWall, c.wall + c.maxWall * (c.owner === 'p' ? 0.45 : 0.4));
      c.gar += cap ? 6 : 3;
    });
    if (s.season === 2) {
      addLog('⚑ 천하 요충지 개방 — 낙양 · 허창 · 성도 · 건업 · 적벽', 'big');
      emit('unlock', {});
    }
    emit('season', { season: s.season, sea });
    /* 배너 연출이 끝난 뒤에 카드를 띄운다 */
    s.pendingCardAt = s.clock + 2.4;
    s.pendingCardReason = '계절 전환 · ' + sea.name;
  }

  E.offerCards = function (reason) {
    const s = E.s;
    if (s.over) return false;
    const pool = CARDS.filter(c => !s.cards.includes(c.id));
    const three = [];
    while (three.length < 3 && pool.length) three.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    if (three.length < 3) return false;
    s.cardOffer = three.map(c => c.id);
    s.cardReason = reason || '전술 선택';
    s.paused = true;
    emit('card', { offer: s.cardOffer, reason: s.cardReason });
    return true;
  };

  E.chooseCard = function (id) {
    const s = E.s;
    if (!s || !s.cardOffer) return false;
    if (!s.cardOffer.includes(id)) return false;
    const card = CARDS.find(c => c.id === id);
    if (!card) return false;
    card.apply(s.mods);
    s.cards.push(id);
    s.stats.cards++;
    s.cardCount++;
    s.cardOffer = null; s.paused = false;
    addLog(`🎴 ${card.kind} 「${card.name}」 — ${card.desc}`, 'card');
    emit('cardPicked', { card });
    return true;
  };

  /* ============================================================
   * 6. 부대 이동 · 야전 · 공성
   * ============================================================ */
  const SPEED = 62;

  function squadSpeed(sq) {
    const u = E.unitOf(sq.unit);
    let v = SPEED * (u.move || 1) * (1 + (sq.side === 'p' ? E.s.mods.speed : 0.06));
    v *= SEASONS[E.s.season].speed;
    if (sq.state === 'retreat') v *= 1.5;
    if (sq.side === 'p' && E.s.hornT > 0) v *= 1.35;
    return v;
  }

  function nearestCastle(sq) {
    let best = null, bd = 1e9;
    for (const c of E.s.castles) {
      const d = dist(sq.x, sq.y, castleDef(c.id).x, castleDef(c.id).y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function nearestOwnCastle(sq) {
    let best = null, bd = 1e9;
    for (const c of E.s.castles) {
      if (c.owner !== sq.side) continue;
      const d = dist(sq.x, sq.y, castleDef(c.id).x, castleDef(c.id).y);
      if (d < bd) { bd = d; best = { id: c.id, x: castleDef(c.id).x, y: castleDef(c.id).y, c }; }
    }
    return best;
  }

  /* 목표 성으로 가는 경로 — 가까운 성에서 도로망 최단 경로 */
  function buildPath(sq, targetId) {
    const tgt = castleDef(targetId);
    if (!tgt || !sq) return null;
    const from = nearestCastle(sq);
    let ids = (from && from.id !== targetId) ? YW.path(from.id, targetId) : [targetId];
    if (!ids) ids = [targetId];
    const pts = ids.map(id => {
      const d = castleDef(id);
      return { x: d.x, y: d.y, castle: id };
    });
    return pts;
  }

  E.orderMove = function (sqId, target, opts) {
    const s = E.s;
    const sq = sqById(sqId);
    if (!sq || sq.side !== 'p') return { ok: false, why: '아군 부대가 아닙니다' };
    if (sq.state === 'fight' || sq.state === 'duel') return { ok: false, why: '교전 중입니다' };
    let path = null, castleId = null;
    if (typeof target === 'string') {
      castleId = target;
      path = buildPath(sq, target);
      const st = castleState(target);
      if (!path) return { ok: false, why: '길이 없습니다' };
      if (st.owner === sq.side) {
        /* 내 성 — 이동 후 주둔 */
        if (nearestCastle(sq).id === target && dist(sq.x, sq.y, castleDef(target).x, castleDef(target).y) < 60) {
          sq.state = 'idle'; sq.path = []; sq.dest = null;
          return { ok: true, same: true };
        }
      }
      if (keyLocked(st)) return { ok: false, why: '천하 요충지는 가을에 개방된다' };
    } else {
      path = [{ x: target.x, y: target.y, castle: null }];
      castleId = null;
      if (target.squadId) {
        const foe = sqById(target.squadId);
        if (foe && foe.side !== sq.side) {
          path = [{ x: foe.x, y: foe.y, castle: null, chase: foe.id }];
        }
      }
    }
    sq.path = path;
    sq.dest = castleId || (target.squadId ? null : null);
    sq.chase = target.squadId || null;
    sq.state = 'move';
    sq.foe = null;
    sq.retreatT = 0;
    const end = path[path.length - 1];
    s.order = { x: end.x, y: end.y, t: 0.7, color: sideColor(sq.side) };
    sfx('march');
    emit('order', { squad: sq.id, target: castleId, x: end.x, y: end.y });
    return { ok: true };
  };

  function moveStep(sq, dt) {
    if (!sq.path || !sq.path.length) { sq.state = 'idle'; return; }
    const wp = sq.path[0];
    /* 추격 대상이 움직이면 목표 갱신 */
    if (wp.chase) {
      const foe = sqById(wp.chase);
      if (!foe) { sq.path = []; sq.state = 'idle'; return; }
      wp.x = foe.x; wp.y = foe.y;
    }
    const dx = wp.x - sq.x, dy = wp.y - sq.y;
    const d = Math.hypot(dx, dy) || 1;
    sq.face = Math.atan2(dy, dx);
    const v = squadSpeed(sq) * dt;
    if (d <= v + 2) {
      sq.x = wp.x; sq.y = wp.y;
      sq.path.shift();
      if (!sq.path.length) arrive(sq, wp);
      return;
    }
    sq.x += dx / d * v;
    sq.y += dy / d * v;
    sq.walk = (sq.walk || 0) + v;
  }

  function arrive(sq, wp) {
    const s = E.s;
    if (wp.castle) {
      const c = castleState(wp.castle);
      if (!c) { sq.state = 'idle'; return; }
      if (c.owner === sq.side) {
        sq.state = 'idle'; sq.dest = null;
        sq.path = [];
        return;
      }
      if (keyLocked(c)) {
        sq.state = 'idle'; sq.dest = null; sq.path = [];
        addLog(`🔒 ${castleDef(wp.castle).name}은(는) 가을에 개방된다`, 'warn');
        return;
      }
      /* 성 근처에 적 부대가 있으면 먼저 야전 */
      const foe = nearestFoeSquad(sq, 95);
      if (foe) { beginFight(sq, foe); return; }
      sq.state = 'siege'; sq.dest = wp.castle; sq.siegeT = 0;
      s.stats.sieges++;
      addLog(`🏯 ${sideName(sq.side)} 부대가 ${castleDef(wp.castle).name} 성벽을 두드린다`, 'siege');
      emit('siegeStart', { squad: sq.id, castle: wp.castle });
      if (c.owner === 'p') emit('threat', { castle: wp.castle, squad: sq.id });
    } else {
      sq.state = 'idle';
      sq.path = [];
      sq.dest = null;
    }
  }

  function nearestFoeSquad(sq, range) {
    let best = null, bd = range;
    for (const o of E.s.squads) {
      if (o === sq || o.state === 'dead' || o.side === sq.side) continue;
      const d = dist(sq.x, sq.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function checkContacts() {
    const s = E.s;
    const list = s.squads.filter(q => q.state !== 'dead');
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.state !== 'move' && a.state !== 'idle' && a.state !== 'siege') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.state !== 'move' && b.state !== 'idle' && b.state !== 'siege') continue;
        if (a.side === b.side) continue;
        /* 교전 중인 상대가 따로 있으면 건너뛴다 */
        if (a.foe && a.foe !== b.id) continue;
        if (b.foe && b.foe !== a.id) continue;
        if (dist(a.x, a.y, b.x, b.y) < 42) beginFight(a, b);
      }
    }
  }

  function beginFight(a, b) {
    const s = E.s;
    if (a.state === 'duel' || b.state === 'duel') return;
    a.state = 'fight'; b.state = 'fight';
    a.foe = b.id; b.foe = a.id;
    a.path = []; b.path = [];
    a.atkCd = 0.25; b.atkCd = 0.25;
    s.stats.battles++;
    emit('battleStart', { a: a.id, b: b.id });
    /* 일기토 — 양측 장수가 있으면 가끔 */
    if (a.hero && b.hero && !a.dueled && !b.dueled && Math.random() < 0.42) {
      startDuel(a, b);
      return;
    }
    addLog(`⚔ ${sideName(a.side)} ${countText(a)} vs ${sideName(b.side)} ${countText(b)} — 지도 위 야전`, 'battle');
    if (a.side === 'p' || b.side === 'p') sfx('clash');
  }

  function countText(sq) { return Math.max(0, Math.round(sq.count)) + '명'; }

  function startDuel(a, b) {
    const s = E.s;
    a.state = 'duel'; b.state = 'duel';
    a.dueled = true; b.dueled = true;
    s.stats.duels++;
    s.duel = {
      t: 0, life: 2.4, done: false,
      a: { id: a.id, hero: a.hero, x: (a.x + b.x) / 2 - 14, y: (a.y + b.y) / 2, color: sideColor(a.side) },
      b: { id: b.id, hero: b.hero, x: (a.x + b.x) / 2 + 14, y: (a.y + b.y) / 2, color: sideColor(b.side) },
      winner: null,
    };
    addLog(`🗡 일기토! ${heroName(a.hero)} vs ${heroName(b.hero)}`, 'duel');
    sfx('skill');
    emit('duel', { a: a.id, b: b.id });
  }

  function resolveDuel() {
    const s = E.s, d = s.duel;
    if (!d) return;
    const a = sqById(d.a.id), b = sqById(d.b.id);
    d.t += 1;
    if (d.t < d.life) return;
    s.duel = null;
    if (!a || !b || a.state === 'dead' || b.state === 'dead') return;
    const ha = E.heroOf(a.hero), hb = E.heroOf(b.hero);
    const powerH = h => h ? (h.rarity === 'legend' ? 3 : h.rarity === 'sr' ? 2 : 1) : 0;
    const wa = powerH(ha) + Math.random() * 1.4, wb = powerH(hb) + Math.random() * 1.4;
    const win = wa >= wb ? a : b, lose = wa >= wb ? b : a;
    lose.count = Math.max(1, lose.count * 0.90);
    lose.rage = 0; win.rage = Math.min(100, win.rage + 25);
    d.winner = win.id;
    fx({ type: 'duelHit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, life: 0.9, color: '#ffe9a8' });
    addLog(`🗡 ${heroName(win.hero)} 승리 — ${heroName(lose.hero)} 부대 사기 ↓`, 'duel');
    a.state = 'fight'; b.state = 'fight';
  }

  /* ---- 피해 계산 ---- */
  function sideMods(side) {
    const s = E.s;
    if (side === 'p') return s.mods;
    const sea = SEASONS[s.season];
    return { atk: 0.06 + (sea.ai - 1) * 0.5 + (s.season === 3 ? 0.1 : 0), dmgRed: 0, speed: 0,
      bow: 0.1, cav: 0.1, spear: 0.1, rage: 0.05, regen: 0 };
  }

  function heroBonus(hero, which) {
    if (!hero) return 0;
    const p = hero.passive || {};
    let v = 0;
    if (which === 'atk') {
      if (p.type === 'atk') v += p.value;
      v += hero.rarity === 'legend' ? 0.18 : hero.rarity === 'sr' ? 0.10 : 0.05;
    }
    if (which === 'rage' && p.type === 'rageSpeed') v += p.value;
    if (which === 'dmgRed' && p.type === 'dmgReduce') v += p.value;
    if (which === 'regen' && p.type === 'regen') v += p.value * 0.08;
    return v;
  }
  E.heroBonus = heroBonus;

  function unitFactor(att, def) {
    const ua = E.unitOf(att.unit), ub = E.unitOf(def.unit);
    let f = 1;
    const bonus = (ua.bonus && ua.bonus[def.unit]) || 0;
    const weak = (ua.weak && ua.weak[def.unit]) || 0;
    f += bonus; f -= weak;
    if (att.side === 'p') {
      if (att.unit === 'bow') f += E.s.mods.bow;
      if (att.unit === 'cavalry') f += E.s.mods.cav;
      if (att.unit === 'spear') f += E.s.mods.spear;
    }
    const resist = (ub.resist && ub.resist[att.unit]) || 0;
    f -= resist;
    return f;
  }

  function squadPower(sq) {
    const u = E.unitOf(sq.unit);
    const m = sideMods(sq.side);
    const hero = E.heroOf(sq.hero);
    const flat = gearVal(sq, 'flat');
    return Math.max(1, (sq.count * u.atk + flat * 2) * (1 + heroBonus(hero, 'atk') + m.atk) * (sq.side === 'p' && E.s.hornT > 0 ? 1.4 : 1));
  }
  function gearVal(sq, id) {
    let v = 0;
    const g = sq.gear || {};
    Object.keys(g).forEach(k => { if (g[k] && g[k].affix === id) v += g[k].value || 0; });
    return v;
  }
  E.squadPower = squadPower;

  function fightStep(sq, dt) {
    const s = E.s;
    if (sq.state !== 'fight') return;
    const foe = sqById(sq.foe);
    if (!foe) { sq.state = 'idle'; sq.foe = null; resumeMarch(sq); return; }
    const d = dist(sq.x, sq.y, foe.x, foe.y);
    const want = 30;
    if (d > want + 4) {
      const v = squadSpeed(sq) * dt * 0.8;
      sq.x += (foe.x - sq.x) / d * v; sq.y += (foe.y - sq.y) / d * v;
    } else if (d < want - 10) {
      const v = squadSpeed(sq) * dt * 0.5;
      sq.x -= (foe.x - sq.x) / d * v; sq.y -= (foe.y - sq.y) / d * v;
    }
    sq.face = Math.atan2(foe.y - sq.y, foe.x - sq.x);

    sq.atkCd -= dt;
    if (sq.atkCd <= 0) {
      const u = E.unitOf(sq.unit);
      sq.atkCd = (u.atkInterval || 1) * 0.72 * (sq.side === 'p' && s.hornT > 0 ? 0.68 : 1);
      attack(sq, foe);
    }
    sq.rage += dt * 6.5 * (1 + heroBonus(E.heroOf(sq.hero), 'rage') + sideMods(sq.side).rage + gearVal(sq, 'rage'));
    if (sq.rage >= 100) { castSkill(sq, foe); sq.rage = 0; }

    if (sq.count < sq.max * 0.28 && sq.side === 'p' && sq.state === 'fight') retreat(sq);
  }

  function attack(sq, foe) {
    const s = E.s;
    const u = E.unitOf(sq.unit);
    const d = dist(sq.x, sq.y, foe.x, foe.y);
    const power = squadPower(sq);
    const m = sideMods(foe.side);
    let loss = power * 0.0019 * unitFactor(sq, foe) * (1 - Math.min(0.5, E.unitOf(foe.unit).def + m.dmgRed + gearVal(foe, 'guard')));
    loss *= 0.85 + Math.random() * 0.3;
    loss = Math.max(0.15, loss);
    foe.count -= loss;
    foe.hitT = 0.08;
    sq.kills += loss;
    if (sq.side === 'p') s.kills += loss;
    /* 사거리·병종별 연출 */
    if (u.range > 1) {
      fx({ type: 'arrow', x1: sq.x, y1: sq.y - 4, x2: foe.x, y2: foe.y, life: 0.42, color: sideColor(sq.side) });
    } else {
      fx({ type: 'slash', x: (sq.x + foe.x) / 2, y: (sq.y + foe.y) / 2, ang: sq.face, life: 0.22, color: '#fff2c6' });
    }
    fx({ type: 'dmg', x: foe.x + rnd(-6, 6), y: foe.y - 12, text: Math.max(1, Math.round(loss)), color: sq.side === 'p' ? '#ffe066' : '#ff8a7a', life: 0.7 });
    if (sq.side === 'p' || foe.side === 'p') sfx('clash');

    if (foe.count <= 0) killSquad(foe, sq);
  }

  function castSkill(sq, foe) {
    const s = E.s;
    const hero = E.heroOf(sq.hero);
    if (!hero) return;
    const act = hero.active || { type: 'burst', name: '필살', power: 2 };
    sq.rage = 0;
    s.cutin = { hero: hero, name: act.name, x: sq.x, y: sq.y, side: sq.side, t: 0, life: 1.5 };
    sfx('skill');
    let text = '';
    if (act.type === 'aoe') {
      const victims = s.squads.filter(o => o.state !== 'dead' && o.side !== sq.side && dist(o.x, o.y, sq.x, sq.y) < 150);
      victims.forEach(o => {
        const loss = Math.max(1.5, o.count * 0.10);
        o.count -= loss; o.hitT = 0.08;
        fx({ type: 'dmg', x: o.x, y: o.y - 10, text: Math.round(loss), color: '#ffb15e', life: 0.9 });
        if (o.count <= 0) killSquad(o, sq);
      });
      fx({ type: 'ring', x: sq.x, y: sq.y, r: 150, life: 0.9, color: '#ffb15e' });
      text = `광역 ${Math.round(victims.reduce((n, o) => n + Math.max(1.5, o.count * 0.1), 0))} 피해`;
    } else if (act.type === 'guard') {
      sq.shieldT = 5;
      text = '5초간 받는 피해 50% 감소';
    } else if (act.type === 'heal' || act.type === 'warcry') {
      const add = Math.min(sq.max - sq.count, Math.max(2, sq.count * (act.type === 'heal' ? 0.25 : 0.15)));
      sq.count += add;
      if (act.type === 'warcry') sq.rage = 35;
      text = `병력 +${Math.round(add)} 회복`;
    } else if (act.type === 'weaken') {
      foe.weakenT = 6;
      text = '적 공격력 -30%';
    } else {
      const loss = Math.max(3, foe.count * 0.22);
      foe.count -= loss; foe.hitT = 0.08;
      fx({ type: 'dmg', x: foe.x, y: foe.y - 10, text: Math.round(loss), color: '#ffd166', life: 1 });
      fx({ type: 'slash', x: foe.x, y: foe.y, ang: sq.face, life: 0.5, color: '#ffd166' });
      if (foe.count <= 0) killSquad(foe, sq);
      text = `${Math.round(loss)} 피해`;
    }
    addLog(`✨ ${hero.name}의 「${act.name}」 — ${text}`, 'skill');
    emit('skill', { squad: sq.id, hero: hero.id, skill: act.name });
  }
  E.castSkill = castSkill;

  function retreat(sq) {
    const own = nearestOwnCastle(sq);
    if (!own) { sq.state = 'fight'; return; }
    sq.state = 'retreat';
    sq.path = [{ x: own.x, y: own.y, castle: own.id }];
    sq.dest = null; sq.foe = null; sq.retreatT = 4;
    addLog(`🏳 ${sideName(sq.side)} 부대가 후퇴한다`, 'warn');
  }

  /* 야전이 끝나면 원래 목표로 다시 행군 */
  function resumeMarch(sq) {
    if (!sq.dest) return;
    const p = buildPath(sq, sq.dest);
    if (p && p.length) { sq.path = p; sq.state = 'move'; }
  }

  function killSquad(sq, killer) {
    const s = E.s;
    sq.state = 'dead'; sq.count = 0; sq.foe = null; sq.deadT = s.clock;
    fx({ type: 'burst', x: sq.x, y: sq.y, life: 0.9, color: sideColor(sq.side) });
    addLog(`💀 ${sideName(sq.side)} ${E.heroName(sq.hero) || E.unitOf(sq.unit).name} 부대 전멸`, 'warn');
    if (killer && killer.side === 'p') {
      s.score += 40;
      /* 승전 보상 — 이긴 부대가 병력을 추슬러 다시 일어난다 */
      const heal = Math.round(killer.max * 0.12);
      killer.count = Math.min(killer.max, killer.count + heal);
      killer.rage = Math.min(100, killer.rage + 15);
      if (heal > 0) fx({ type: 'dmg', x: killer.x, y: killer.y - 16, text: '+' + heal, color: '#9df08a', life: 0.9 });
    }
    if (sq.side === 'p') {
      addLog(`⚠ 부대 하나를 잃었다 — 성에서 다시 일으켜라`, 'warn');
      emit('squadLost', { squad: sq.id });
    }
    emit('squadDead', { squad: sq.id });
  }

  function siegeStep(sq, dt) {
    const s = E.s;
    const c = castleState(sq.dest);
    if (!c) { sq.state = 'idle'; return; }
    if (keyLocked(c)) { sq.state = 'idle'; sq.path = []; sq.dest = null; return; }
    const def = castleDef(sq.dest);
    if (c.owner === sq.side) { sq.state = 'idle'; sq.path = []; return; }
    /* 성벽 앞에 자리잡기 */
    const ang = Math.atan2(sq.y - def.y, sq.x - def.x);
    const stand = { x: def.x + Math.cos(ang) * 62, y: def.y + Math.sin(ang) * 62 };
    const d = dist(sq.x, sq.y, stand.x, stand.y);
    if (d > 3) {
      const v = squadSpeed(sq) * dt;
      sq.x += (stand.x - sq.x) / d * Math.min(d, v);
      sq.y += (stand.y - sq.y) / d * Math.min(d, v);
    }
    sq.face = Math.atan2(def.y - sq.y, def.x - sq.x);
    sq.siegeT = (sq.siegeT || 0) + dt;

    sq.atkCd -= dt;
    if (sq.atkCd <= 0) {
      sq.atkCd = 0.7;
      const u = E.unitOf(sq.unit);
      const wallDmg = sq.count * (u.range > 1 ? 0.2 : 0.28) * (1 + heroBonus(E.heroOf(sq.hero), 'atk') + sideMods(sq.side).atk)
        * (def.type === 'capital' ? 0.82 : 1);
      c.wall = Math.max(0, c.wall - wallDmg);
      c.dmgT = 0.18;
      if (u.range > 1) fx({ type: 'arrow', x1: sq.x, y1: sq.y - 4, x2: def.x + rnd(-18, 18), y2: def.y + rnd(-18, 18), life: 0.4, color: '#ffe7a0' });
      else fx({ type: 'smash', x: def.x + Math.cos(ang) * 34, y: def.y + Math.sin(ang) * 34, life: 0.4, color: '#e6c68a' });
      /* 성벽에서 반격 */
      const back = Math.max(0.05, (c.lv * 0.03 + c.gar * 0.008) * (1 + SEASONS[s.season].ai * 0.15));
      sq.count -= back;
      sq.hitT = 0.08;
      fx({ type: 'dmg', x: sq.x, y: sq.y - 10, text: Math.max(1, Math.round(back)), color: '#ff8a7a', life: 0.6 });
      if (sq.count <= 0) { killSquad(sq, null); return; }
      if (sq.count < sq.max * 0.24 && sq.side === 'p') { retreat(sq); return; }
      if (c.wall <= 0) capture(sq, c);
    }
  }

  function capture(sq, c) {
    const s = E.s;
    if (!c || keyLocked(c)) return;
    const def = castleDef(c.id);
    const old = c.owner;
    const wasCapital = def.type === 'capital';
    c.owner = sq.side;
    c.lv = Math.max(1, c.lv);
    c.wall = Math.max(40, c.maxWall * 0.34);
    c.gar = Math.max(5, Math.round(sq.count * 0.3));
    c.inflT = 0.04;
    c.gov = false;
    c.dmgT = 0;
    sq.count = Math.max(4, sq.count * 0.88);
    sq.state = 'idle'; sq.path = []; sq.dest = null; sq.foe = null;
    s.territoryDirty = 1;
    if (old === 'p' && wasCapital) { s.lostCapital = true; }
    if (sq.side === 'p') {
      s.captures++;
      s.growth = Math.min(12, (s.growth || 0) + 1);
      s.squads.forEach(q => { if (q.side === 'p' && q.state !== 'dead') q.max = Math.min(36, q.max + 1); });
      const loot = Math.round((80 + def.lv * 18) * (1 + s.mods.loot));
      s.res.food += loot; s.res.wood += Math.round(loot * 0.7); s.res.iron += Math.round(loot * 0.3);
      s.score += Math.round((def.type === 'capital' ? 260 : def.type === 'key' ? 180 : def.type === 'gate' ? 120 : 90) * (1 + s.mods.score));
      const heal = Math.round(sq.max * (0.10 + s.mods.captureHeal));
      sq.count = Math.min(sq.max, sq.count + heal);
      fx({ type: 'capture', x: def.x, y: def.y, life: 1.6, color: sideColor('p') });
      addLog(`🏳 ${def.name} 함락! ${old ? sideName(old) + '의 성을 빼앗았다' : '중립 성을 차지했다'} — +${loot} 식량 · +점수`, 'capture');
      sfx('capture');
      /* 장수 영입 · 카드 */
      maybeRecruitHero(def);
      if ((def.type === 'capital' || def.type === 'key' || def.type === 'gate') && s.cardCount < 9) {
        E.offerCards(def.name + ' 함락');
      }
      /* 세 번째 부대 해금 */
      if (s.squadSlot < 3 && s.castles.filter(x => x.owner === 'p').length >= 3) {
        s.squadSlot = 3;
        addLog('⚑ 세 번째 부대를 편성할 수 있다 — 부대 탭에서 출진', 'big');
      }
      emit('capture', { castle: def.id, name: def.name, oldOwner: old, loot });
    } else {
      if (old === 'p') {
        addLog(`⚠ ${def.name}을(를) ${sideName(sq.side)}에 빼앗겼다!`, 'warn');
        emit('lost', { castle: def.id });
        sfx('alarm');
      } else if (sq.side !== old) {
        /* AI끼리의 점령은 조용히 */
      }
    }
    if (wasCapital && old && old !== sq.side) {
      emit('capital', { castle: def.id, oldOwner: old, newOwner: sq.side });
    }
  }
  E.capture = capture;

  function maybeRecruitHero(def) {
    const s = E.s;
    const chance = def.type === 'capital' ? 1 : def.type === 'key' ? 0.55 : 0.3;
    if (Math.random() > chance) return;
    const pool = YD.gachaHeroes(s.playerFac).filter(h => !s.ownedHeroes.includes(h.id));
    if (!pool.length) return;
    /* SR 75% · LR 25% */
    const sr = pool.filter(h => h.rarity === 'sr'), lr = pool.filter(h => h.rarity === 'legend');
    const h = (lr.length && Math.random() < 0.25) ? pick(lr) : (sr.length ? pick(sr) : pick(pool));
    s.ownedHeroes.push(h.id);
    /* 빈 부대에 배치, 없으면 가장 약한 부대 장수 교체 */
    const mine = s.squads.filter(q => q.side === 'p' && q.state !== 'dead');
    let target = mine.find(q => !q.hero);
    if (!target && mine.length) {
      const rank = q => { const hh = E.heroOf(q.hero); return hh ? hh.rarity : ''; };
      target = mine.slice().sort((a, b) => rank(a).length - rank(b).length)[0];
    }
    if (target) target.hero = h.id;
    addLog(`🎖 ${h.name}(${YD.rarityLabel(h.rarity)}) 합류! ${target ? '부대에 배치' : '대기'}` , 'hero');
    emit('hero', { hero: h.id, name: h.name, rarity: h.rarity });
    sfx('event');
  }
  E.maybeRecruitHero = maybeRecruitHero;

  /* ============================================================
   * 7. AI
   * ============================================================ */
  function aiTick(dt) {
    const s = E.s;
    s.aiT = (s.aiT || 0) + dt;
    if (s.aiT < 1.2) return;
    s.aiT = 0;
    const sea = SEASONS[s.season];
    const facs = YD.FACTIONS.map(f => f.bonus.id).filter(k => k !== s.playerFac);
    facs.forEach(fac => {
      const cap = YW.CASTLES.find(c => c.fac === fac && c.type === 'capital');
      const capState = castleState(cap.id);
      const mine = s.squads.filter(q => q.side === fac && q.state !== 'dead');
      /* 부대 재건 · 계절마다 부대 수 확대 */
      const targetSquads = 1 + (s.season >= 1 ? 1 : 0) + (s.season >= 2 ? 1 : 0);
      if (capState.owner === fac && mine.length < targetSquads) {
        s.aiSpawn = s.aiSpawn || {};
        if (s.clock - (s.aiSpawn[fac] || 0) > 28) {
          const h = (YD.heroesOf(fac, 'sr')[0] || {}).id || null;
          const sq = addSquad(fac, fac, fac === 'wu' ? 'bow' : fac === 'dong' ? 'cavalry' : 'shield', h, 16 + s.season * 2, cap);
          s.aiSpawn[fac] = s.clock;
          addLog(`⚑ ${sideName(fac)}이 ${cap.name}에서 새 부대를 일으켰다`, 'ai');
          sq.think = 0;
          emit('aiSpawn', { side: fac });
        }
        if (!mine.length) return;
      }
      mine.forEach(sq => {
        if (sq.state !== 'idle' && sq.state !== 'siege') return;
        sq.think = (sq.think || 0) - 1.2;
        if (sq.think > 0) return;
        sq.think = rnd(3.5, 7.5) / (0.7 + sea.ai * 0.6);
        if (sq.state === 'siege') return;
        /* 내 성이 공성당하면 수비대를 보낸다 */
        const homeOwn = s.castles.filter(c => c.owner === fac);
        const threatened = homeOwn.find(c => s.squads.some(q => q.side !== fac && q.state === 'siege' && q.dest === c.id));
        if (threatened) {
          const cs = castleDef(threatened.id);
          const foe = s.squads.find(q => q.side !== fac && q.state === 'siege' && q.dest === threatened.id);
          const reach = cs.type === 'capital' ? 1700 : 760;
          if (foe && dist(sq.x, sq.y, foe.x, foe.y) < reach) {
            sq.path = [{ x: foe.x, y: foe.y, castle: null, chase: foe.id }];
            sq.state = 'move'; sq.foe = null; sq.aiMove = true;
            return;
          }
        }
        const target = aiPickTarget(sq, fac, sea);
        if (target) {
          sq.path = buildPath(sq, target.id);
          sq.dest = target.id; sq.state = 'move'; sq.foe = null;
          sq.aiMove = true;
          emit('aiMarch', { side: fac, castle: target.id });
        }
      });
      /* 가끔 성 발전 */
      const own = s.castles.filter(c => c.owner === fac && c.lv < 5);
      if (own.length && Math.random() < 0.35) {
        const c = pick(own);
        c.lv++; c.maxWall += 12;
      }
    });
  }

  function aiPickTarget(sq, fac, sea) {
    const s = E.s;
    const power = squadPower(sq);
    let best = null, bs = -1e9;
    for (const c of s.castles) {
      if (c.owner === fac) continue;
      if (keyLocked(c)) continue;
      const def = castleDef(c.id);
      const d = dist(sq.x, sq.y, def.x, def.y);
      if (d > 620) continue;
      /* 내 성 방어가 두꺼우면 뒤로 */
      const need = (c.gar * 9 + def.lv * 14) / Math.max(1, power);
      let score = 90 - d * 0.10 + (def.type === 'capital' ? 90 : def.type === 'key' ? 70 : def.type === 'gate' ? 35 : 20);
      if (c.owner === 'p') score += 25 * sea.ai;
      if (c.owner === null) score += 38;
      score -= need * 80;
      if (need > 1.35 + sea.ai * 0.2) score -= 220;
      if (c.owner && c.owner !== 'p' && c.owner !== fac) score -= 15;
      score += Math.random() * 25;
      if (score > bs) { bs = score; best = c; }
    }
    return best && bs > -60 ? best : null;
  }

  /* ============================================================
   * 8. 플레이어 명령
   * ============================================================ */
  E.selectableSquads = function () {
    return E.s.squads.filter(q => q.side === 'p');
  };

  E.trainSquad = function (unit) {
    const s = E.s;
    const alive = s.squads.filter(q => q.side === 'p' && q.state !== 'dead');
    if (alive.length >= s.squadSlot) return { ok: false, why: '부대 편성 한도' };
    const cap = s.castles.filter(c => c.owner === 'p' && castleDef(c.id).type === 'capital')[0] || s.castles.find(c => c.owner === 'p');
    if (!cap) return { ok: false, why: '본진이 없다' };
    if (s.res.food < 80) return { ok: false, why: '식량이 부족하다(80)' };
    s.res.food -= 80;
    const sq = addSquad('p', s.playerFac, unit || pickOtherUnit('shield'), null, 18, castleDef(cap.id));
    addLog(`⚑ 새 부대 편성 — ${E.unitOf(sq.unit).name} 18명`, 'big');
    emit('train', { squad: sq.id });
    return { ok: true, squad: sq.id };
  };

  E.develop = function (castleId) {
    const s = E.s;
    const c = castleState(castleId);
    if (!c || c.owner !== 'p') return { ok: false, why: '내 성이 아닙니다' };
    if (c.lv >= 6) return { ok: false, why: '이미 최대 수준' };
    const cost = devCost(c);
    if (s.res.wood < cost.wood || s.res.food < cost.food || s.res.iron < cost.iron) return { ok: false, why: '자원 부족' };
    s.res.wood -= cost.wood; s.res.food -= cost.food; s.res.iron -= cost.iron;
    c.lv++; c.maxWall += 22; c.wall = Math.min(c.maxWall, c.wall + 34);
    const def = castleDef(castleId);
    fx({ type: 'up', x: def.x, y: def.y, life: 1, color: '#ffe9a8' });
    addLog(`🏗 ${def.name} 발전 Lv.${c.lv} — 생산·성벽 강화`, 'build');
    sfx('upgrade');
    emit('develop', { castle: castleId, lv: c.lv });
    return { ok: true, lv: c.lv };
  };

  E.toggleGov = function (castleId) {
    const c = castleState(castleId);
    if (!c || c.owner !== 'p') return { ok: false, why: '내 성이 아닙니다' };
    c.gov = !c.gov;
    addLog(`${c.gov ? '🧑‍🌾 태수 위임 —' : '태수 위임 해제 —'} ${castleDef(castleId).name} 자동 성장`, 'build');
    emit('gov', { castle: castleId, on: c.gov });
    return { ok: true, gov: c.gov };
  };

  /* 대장간 — 내 성에서 철로 장비를 벼려 부대를 강하게 (장비 3칸) */
  E.forge = function (sqId) {
    const s = E.s;
    const sq = sqById(sqId);
    if (!sq || sq.side !== 'p') return { ok: false, why: '부대를 고르세요' };
    const slots = ['weapon', 'armor', 'trinket'];
    sq.gear = sq.gear || {};
    const slot = slots.find(k => !sq.gear[k]);
    if (!slot) return { ok: false, why: '장비 3칸이 가득 찼다' };
    const cost = 35;
    if (s.res.iron < cost) return { ok: false, why: `철 ${cost} 필요` };
    s.res.iron -= cost;
    const pool = (YD.EQUIP_AFFIXES || []).filter(a => a.id !== 'range');
    const affix = pick(pool);
    const maxTier = Math.min(3, 1 + Math.floor(s.season / 2));
    const tier = (Math.random() * (maxTier + 1)) | 0;
    const val = affix.tiers[Math.min(tier, affix.tiers.length - 1)];
    const names = (YD.GEAR_NAMES || {})[slot] || ['명검'];
    const name = pick(names);
    sq.gear[slot] = { slot, name, affix: affix.id, tier, value: val };
    const txt = affix.pct ? Math.round(val * 100) + '%' : val;
    addLog(`🔨 ${E.heroName(sq.hero) || E.unitOf(sq.unit).name} 부대 — ${name} 제련! ${affix.name} +${txt}`, 'build');
    sfx('upgrade');
    emit('forge', { squad: sq.id, gear: sq.gear[slot] });
    return { ok: true, gear: sq.gear[slot] };
  };
  E.gearText = function (sq) {
    const g = sq.gear || {};
    return Object.keys(g).map(k => {
      const it = g[k], a = (YD.EQUIP_AFFIXES || []).find(x => x.id === it.affix) || {};
      return `${it.name}(${a.name || it.affix} ${a.pct ? Math.round(it.value * 100) + '%' : it.value})`;
    }).join(' · ');
  };

  E.horn = function () {
    const s = E.s;
    if (s.over || s.paused) return { ok: false, why: '지금은 안 된다' };
    if (s.hornCd > 0) return { ok: false, why: `호령까지 ${Math.ceil(s.hornCd)}초` };
    s.hornCd = 45 * (1 - s.mods.hornCd);
    s.hornT = 8 + s.mods.hornDur;
    s.hornCount++;
    const me = s.squads.find(q => q.side === 'p' && q.state !== 'dead');
    if (me) fx({ type: 'horn', x: me.x, y: me.y, life: 1.3, color: '#ffd166' });
    /* 지도 전체에 금빛 파동 — 아군 부대마다 큰 물결 */
    s.squads.forEach(q => {
      if (q.side !== 'p' || q.state === 'dead') return;
      fx({ type: 'horn', x: q.x, y: q.y, life: 1.5, color: '#ffd166' });
    });
    addLog('🥁 군주 호령! 모든 부대 공격·행군·사기 상승', 'horn');
    sfx('victory');
    emit('horn', {});
    return { ok: true };
  };

  E.setAuto = function (on) { E.s.auto = !!on; emit('auto', { on: E.s.auto }); return E.s.auto; };  E.toggleAuto = function () { return E.setAuto(!E.s.auto); };
  E.setSpeed = function (v) { E.s.speed = v; return v; };
  E.togglePause = function () { if (!E.s.cardOffer && !E.s.over) E.s.paused = !E.s.paused; return E.s.paused; };

  /* 자동 진격 — 쉬는 부대가 가까운 약한 성을 스스로 친다 */
  E.autoTick = function () {
    const s = E.s;
    if (!s.auto || s.paused || s.over) return;
    const now = s.clock;
    if (now - (s.lastAuto || 0) < 2.5) return;
    s.lastAuto = now;
    /* 1) 내 성이 공성당하면 수비대를 보낸다 */
    const under = s.castles.filter(c => c.owner === 'p' && s.squads.some(q => q.side !== 'p' && q.state === 'siege' && q.dest === c.id));
    if (under.length) {
      const c = under[0], def = castleDef(c.id);
      s.squads.forEach(sq => {
        if (sq.side !== 'p' || sq.state !== 'idle') return;
        if (dist(sq.x, sq.y, def.x, def.y) > 950) return;
        E.orderMove(sq.id, c.id);
      });
      return;
    }
    s.squads.forEach(sq => {
      if (sq.side !== 'p' || sq.state !== 'idle') return;
      if (sq.count < sq.max * 0.55) return;
      let best = null, bs = 1e9;
      for (const c of s.castles) {
        if (c.owner === 'p') continue;
        if (keyLocked(c)) continue;
        const def = castleDef(c.id);
        const d = dist(sq.x, sq.y, def.x, def.y);
        const need = (c.gar * 8 + def.lv * 10) / Math.max(1, squadPower(sq));
        if (need > 0.78) continue;
        const score = d + need * 120 + (def.type === 'capital' ? 60 : 0);
        if (score < bs) { bs = score; best = c; }
      }
      if (best) {
        sq.autoMove = true;
        E.orderMove(sq.id, best.id);
        sq.autoMove = false;
      }
    });
  };

  /* ============================================================
   * 9. 점수 · 승패
   * ============================================================ */
  function refreshScore() {
    const s = E.s;
    let sc = 0;
    s.castles.forEach(c => {
      if (c.owner === 'p') sc += castleDef(c.id).type === 'capital' ? 260 : castleDef(c.id).type === 'key' ? 180 : 110;
    });
    s.score = Math.max(s.score, Math.round(sc + s.kills * 2 + s.captures * 15));
  }

  E.keyHeld = function (side) {
    const s = E.s;
    return YW.KEY_POINTS.filter(id => castleState(id).owner === (side || 'p')).length;
  };
  E.enemyCapitalsLeft = function () {
    return YD.FACTIONS.filter(f => f.bonus.id !== E.s.playerFac)
      .filter(f => castleState(YW.CASTLES.find(c => c.fac === f.bonus.id && c.type === 'capital').id).owner !== 'p').length;
  };

  function checkOver() {
    const s = E.s;
    if (s.over) return;
    /* 내 본진 함락 → 패배 */
    if (s.lostCapital) return end(false, '본진이 함락되었다');
    if (E.enemyCapitalsLeft() === 0) return end(true, '적 본진을 모두 함락했다');
    if (s.clock >= TOTAL_SEC) {
      if (E.keyHeld('p') >= 3) return end(true, `천하 요충지 ${E.keyHeld('p')}곳을 지켰다`);
      const mine = s.score;
      const bestAi = Math.max(...YD.FACTIONS.filter(f => f.bonus.id !== s.playerFac).map(f => {
        let sc = 0;
        s.castles.forEach(c => { if (c.owner === f.bonus.id) sc += castleDef(c.id).type === 'capital' ? 260 : castleDef(c.id).type === 'key' ? 180 : 110; });
        return sc + (f.aiKills || 0);
      }));
      return end(mine >= bestAi, mine >= bestAi ? '최고 세력이 되었다' : '천하를 다른 세력에 내주었다');
    }
  }
  E.checkOver = checkOver;

  function end(win, why) {
    const s = E.s;
    if (s.over) return;
    s.over = { win: !!win, why, clock: Math.round(s.clock), score: s.score };
    s.paused = true;
    addLog(`${win ? '🏆 천하통일!' : '💀 패배'} — ${why}`, 'big');
    emit('over', s.over);
    sfx(win ? 'victory' : 'defeat');
  }
  E.end = end;

  /* ============================================================
   * 10. fx 나이
   * ============================================================ */
  function ageFx(dt) {
    const s = E.s;
    for (let i = s.fx.length - 1; i >= 0; i--) {
      const f = s.fx[i];
      f.life -= dt;
      if (f.type === 'dmg') f.y -= dt * 14;
      if (f.type === 'ring' || f.type === 'horn') f.r = (f.r || 0) + dt * (f.type === 'horn' ? 760 : 220);
      if (f.life <= 0) s.fx.splice(i, 1);
    }
    if (s.cutin) { s.cutin.t += dt; if (s.cutin.t > s.cutin.life) s.cutin = null; }
    if (s.duel) resolveDuel();
    if (s.order) { s.order.t -= dt; if (s.order.t <= 0) s.order = null; }
    if (s.seasonFx) { s.seasonFx.life -= dt; if (s.seasonFx.life <= 0) s.seasonFx = null; }
    s.squads.forEach(q => {
      q.hitT = Math.max(0, (q.hitT || 0) - dt);
      q.shieldT = Math.max(0, (q.shieldT || 0) - dt);
      q.weakenT = Math.max(0, (q.weakenT || 0) - dt);
    });
  }

  function updateSquad(sq, dt) {
    const s = E.s;
    if (sq.state === 'dead') return;
    sq.hitT = Math.max(0, (sq.hitT || 0) - dt);
    sq.shieldT = Math.max(0, (sq.shieldT || 0) - dt);
    sq.weakenT = Math.max(0, (sq.weakenT || 0) - dt);
    /* 군의 */
    const regen = (sq.side === 'p' ? s.mods.regen : 0) + heroBonus(E.heroOf(sq.hero), 'regen') + gearVal(sq, 'regen') * 0.03;
    if (regen > 0 && sq.count < sq.max) sq.count = Math.min(sq.max, sq.count + regen * dt);
    /* 성 근처 재정비 */
    if (sq.state === 'idle' && sq.side === 'p') {
      const own = nearestOwnCastle(sq);
      if (own && dist(sq.x, sq.y, own.x, own.y) < 100 && sq.count < sq.max) {
        sq.restT = (sq.restT || 0) + dt;
        if (sq.restT > 2) {
          sq.restT = 0;
          const need = Math.min(sq.max - sq.count, 3);
          const cost = Math.ceil(need * 4);
          if (s.res.food >= cost + 10) { s.res.food -= cost; sq.count += need; }
        }
      }
    }
    if (sq.state === 'move') moveStep(sq, dt);
    else if (sq.state === 'fight') fightStep(sq, dt);
    else if (sq.state === 'siege') siegeStep(sq, dt);
    else if (sq.state === 'retreat') {
      moveStep(sq, dt);
      if (!sq.path || !sq.path.length) { sq.state = 'idle'; sq.foe = null; }
    }
    sq.count = Math.max(0, sq.count);
  }

  /* ============================================================
   * 11. 세이브 / 로드
   * ============================================================ */
  const SAVE_KEY = 'yj_save_v20';
  E.SAVE_KEY = SAVE_KEY;
  E.save = function () {
    const s = E.s;
    if (!s) return false;
    const snap = {
      v: 20, clock: s.clock, season: s.season, playerFac: s.playerFac,
      res: s.res, mods: s.mods, cards: s.cards, ownedHeroes: s.ownedHeroes,
      score: s.score, kills: s.kills, captures: s.captures, lostCapital: s.lostCapital,
      growth: s.growth, aiSpawn: s.aiSpawn || {},
      hornCd: s.hornCd, auto: s.auto, startUnit: s.startUnit, startHero: s.startHero,
      squadSlot: s.squadSlot, stats: s.stats, over: s.over, nextSq: s.nextSq,
      castles: s.castles.map(c => ({ id: c.id, owner: c.owner, lv: c.lv, wall: c.wall, maxWall: c.maxWall, gar: c.gar, gov: c.gov })),
      squads: s.squads.map(q => ({ id: q.id, side: q.side, fac: q.fac, unit: q.unit, hero: q.hero,
        count: q.count, max: q.max, x: q.x, y: q.y, home: q.home, path: q.path, dest: q.dest,
        state: q.state === 'duel' ? 'fight' : q.state, face: q.face, rage: q.rage, foe: q.foe,
        kills: q.kills, deadT: q.deadT, gear: q.gear || {} })),
      savedAt: Date.now(),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(snap)); return true; } catch (e) { return false; }
  };

  E.hasSave = function () {
    try { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); return !!(d && d.v === 20 && d.castles); } catch (e) { return false; }
  };

  E.load = function () {
    let snap;
    try { snap = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
    if (!snap || snap.v !== 20 || !snap.castles) return false;
    E.newGame({ faction: snap.playerFac, unit: snap.startUnit, hero: snap.startHero, seed: 1 });
    const s = E.s;
    s.clock = snap.clock || 0; s.season = Math.min(3, Math.floor(s.clock / SEASON_SEC));
    s.res = Object.assign(s.res, snap.res || {});
    s.mods = Object.assign(blankMods(), snap.mods || {});
    s.cards = snap.cards || []; s.ownedHeroes = snap.ownedHeroes || s.ownedHeroes;
    s.score = snap.score || 0; s.kills = snap.kills || 0; s.captures = snap.captures || 0;
    s.lostCapital = false;
    s.growth = snap.growth || 0;
    s.aiSpawn = snap.aiSpawn || {};
    s.hornCd = snap.hornCd || 0; s.auto = snap.auto !== false;
    s.squadSlot = snap.squadSlot || 2; s.stats = snap.stats || s.stats;
    s.nextSq = snap.nextSq || 8;
    s.over = snap.over || null;
    s.castles = snap.castles.map(c => {
      const def = castleDef(c.id);
      return { id: c.id, owner: c.owner, lv: c.lv, wall: c.wall, maxWall: c.maxWall || def.wall,
        gar: c.gar, inflT: c.owner ? 1 : 0, gov: !!c.gov, dmgT: 0 };
    });
    s.squads = (snap.squads || []).map(q => ({
      id: q.id, side: q.side, fac: q.fac, unit: q.unit, hero: q.hero, count: q.count, max: q.max,
      x: q.x, y: q.y, home: q.home, path: q.path || [], dest: q.dest, state: q.state || 'idle',
      face: q.face || 0, atkCd: 0, rage: q.rage || 0, foe: null, shieldT: 0, weakenT: 0,
      retreatT: 0, hitT: 0, kills: q.kills || 0, deadT: q.deadT || 0, gear: q.gear || {},
    }));
    s.fx = []; s.cutin = null; s.duel = null; s.fx = [];
    s.cardOffer = null; s.paused = false;
    s.territoryDirty = 1;
    addLog('💾 저장된 판을 이어받았다', 'big');
    emit('load', s);
    return true;
  };

  global.YE = E;
})(window);
