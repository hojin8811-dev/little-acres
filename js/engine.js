/*!
 * 꼬마 영지전 v1 — 게임 엔진 (engine.js)
 * 데이터(YD)만 읽어서 동작합니다. 병종·영웅·보물·옵션 추가 시 이 파일은 고치지 않습니다.
 */
(function (global) {
  'use strict';
  const YD = global.YD;
  const W = 21, H = 21;
  const SAVE_KEY = 'yj_save_v1';

  /* ---------- 유틸 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const fmtTime = s => {
    s = Math.max(0, Math.floor(s));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
  const idx = (x, y) => y * W + x;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

  /* ---------- 전투 시뮬레이션 (데이터 기반) ---------- */
  function derive(force, side) {
    const U = YD.UNITS[force.unit] || YD.UNITS.spear;
    const lvl = force.level || 1;
    const d = {
      unit: force.unit, name: force.name || U.name, count: force.count,
      hpPer: U.hp * (1 + 0.10 * (lvl - 1)),
      atkPer: U.atk * (1 + 0.14 * (lvl - 1)),
      def: U.def || 0, range: U.range || 1, atkInterval: U.atkInterval || 1,
      bonus: Object.assign({}, U.bonus), weak: Object.assign({}, U.weak),
      resist: Object.assign({}, U.resist || {}),
      firstStrike: U.firstStrike || 0, move: U.move || 1,
      dmgReduce: 0, flatDmg: 0, regen: 0, lifesteal: 0, rageSpeed: 1, bonusFlat: 0,
      hero: force.hero || null, icon: U.icon, color: U.color,
    };
    const h = force.hero ? YD.HEROES.find(x => x.id === force.hero) : null;
    if (h && h.passive && YD.PASSIVE_HOOKS[h.passive.type]) YD.PASSIVE_HOOKS[h.passive.type](d, h.passive, force);
    const gear = force.gear || {};
    Object.keys(gear).forEach(slot => {
      const g = gear[slot]; if (!g) return;
      const A = YD.affixById(g.affix); if (!A) return;
      const v = A.tiers[Math.min(g.tier || 0, A.tiers.length - 1)];
      if (YD.AFFIX_APPLY[g.affix]) YD.AFFIX_APPLY[g.affix](d, v);
      d.affixList = d.affixList || [];
      d.affixList.push({ affix: g.affix, name: A.name, value: v, pct: !!A.pct });
    });
    if (force.mods && force.mods.rageSpeed) d.rageSpeed *= 1 + force.mods.rageSpeed;
    if (force.mods && force.mods.dmgReduce) d.dmgReduce += force.mods.dmgReduce;
    if (force.mods && force.mods.atkMult) d.atkPer *= 1 + force.mods.atkMult;
    if (force.mods && force.mods.regen) d.regen += force.mods.regen;
    d.maxHp = Math.max(1, Math.round(d.count * d.hpPer));
    d.hp = force.hp != null ? clamp(force.hp, 1, d.maxHp) : d.maxHp;
    d.rage = 18; d.shield = null; d.weaken = null;
    d.baseAtk = d.atkPer;
    d.side = side;
    return d;
  }

  function simulateBattle(A, B, opts) {
    opts = opts || {};
    const a = derive(A, 'a'), b = derive(B, 'b');
    const dt = 0.1, MAXT = 18;
    const frames = [], log = [], events = [], skills = [];
    // 병종 상성 태그 (전투 시작 시 1회, 연출/요약용)
    const tagSide = (me, foe, side) => {
      const U = YD.UNITS[me.unit] || {}, F = YD.UNITS[foe.unit] || {};
      const nm = U.name || '아군', fnm = F.name || '적';
      if (U.bonus && U.bonus[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'bonus', side, text: `${nm} → ${fnm} 특효 +${Math.round(U.bonus[foe.unit] * 100)}%` });
      if (U.weak && U.weak[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'weak', side, text: `${nm} ← ${fnm} 취약 +${Math.round(U.weak[foe.unit] * 100)}%` });
      if (U.resist && U.resist[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'resist', side, text: `${nm} 방어 — ${fnm} 피해 -${Math.round(U.resist[foe.unit] * 100)}%` });
    };
    tagSide(a, b, 'a'); tagSide(b, a, 'b');
    const lines = [];
    let t = 0;
    const counter = (me, foe) => {
      let m = 1 + (me.bonus[foe.unit] || 0) + (me.bonusFlat || 0);
      if (me.weak[foe.unit]) m *= 1 - me.weak[foe.unit];
      return m;
    };
    const reduce = s => Math.min(0.8, s.dmgReduce + (s.shield && s.shield.until > t ? s.shield.value : 0));
    const dpsOf = s => {
      const live = Math.max(0, Math.ceil(s.hp / s.hpPer));
      let mul = 1;
      if (s.weaken && s.weaken.until > t) mul *= 1 - s.weaken.value;
      return (live * s.atkPer / s.atkInterval) * mul + s.flatDmg;
    };
    const applyDmg = (foe, dmg, atkUnit) => {
      const r = reduce(foe);
      const resist = Math.min(0.6, (foe.resist && atkUnit && foe.resist[atkUnit]) || 0);
      const final = dmg * (1 - r) * (1 - (foe.def || 0)) * (1 - resist);
      foe.hp = Math.max(0, foe.hp - final);
      return final;
    };
    const box = { a, b };
    const runSkill = (self, foe) => {
      const h = self.hero ? YD.HEROES.find(x => x.id === self.hero) : null;
      if (!h || !h.active) { self.rage = 0; return; }
      const fn = YD.ACTIVE_SKILLS[h.active.type];
      if (!fn) { self.rage = 0; return; }
      const text = [];
      self.dps = dpsOf(self);
      self.rage = 0;
      const foeHp0 = foe.hp, selfHp0 = self.hp;
      fn({
        self, foe, t, skill: h.active, hero: h,
        hit: (target, dmg) => { const f = applyDmg(target, dmg, self.unit); text.push(Math.round(f)); },
        line: (s) => { lines.push({ t, text: s, skill: true }); events.push({ t, type: 'skill', side: self.side, text: s }); },
      });
      skills.push({
        side: self.side, hero: self.hero, name: h.active.name, type: h.active.type, t,
        dmg: Math.max(0, Math.round(foeHp0 - foe.hp)), heal: Math.max(0, Math.round(self.hp - selfHp0)),
      });
      if (self.lifesteal && foe.hp < foe.maxHp) {
        // 흡혈은 일반 공격에서만
      }
    };

    // 초기 프레임
    frames.push({ t: 0, ah: a.hp, bh: b.hp, ar: 0, br: 0 });
    let lastLog = -9;
    while (t < MAXT && a.hp > 0 && b.hp > 0) {
      t += dt;
      const aReady = t >= (a.range >= 2 ? 0 : 1.0);
      const bReady = t >= (b.range >= 2 ? 0 : 1.0);
      const adps = dpsOf(a), bdps = dpsOf(b);
      let dmgA = 0, dmgB = 0;
      if (aReady) dmgA = adps * dt * counter(a, b) * (t <= a.firstStrike ? 1.15 : 1);
      if (bReady) dmgB = bdps * dt * counter(b, a) * (t <= b.firstStrike ? 1.15 : 1);
      const fA = dmgA ? applyDmg(b, dmgA, a.unit) : 0;
      const fB = dmgB ? applyDmg(a, dmgB, b.unit) : 0;
      if (a.lifesteal && fA) a.hp = Math.min(a.maxHp, a.hp + fA * a.lifesteal);
      if (b.lifesteal && fB) b.hp = Math.min(b.maxHp, b.hp + fB * b.lifesteal);
      if (a.regen) a.hp = Math.min(a.maxHp, a.hp + a.regen * dt);
      if (b.regen) b.hp = Math.min(b.maxHp, b.hp + b.regen * dt);
      // 분노
      if (aReady && b.hp > 0) a.rage = Math.min(100, a.rage + dt * (9 + (a.rageSpeed - 1) * 9));
      if (bReady && a.hp > 0) b.rage = Math.min(100, b.rage + dt * (9 + (b.rageSpeed - 1) * 9));
      if (fA) a.rage = Math.min(100, a.rage + dt * 6 * a.rageSpeed);
      if (fB) b.rage = Math.min(100, b.rage + dt * 6 * b.rageSpeed);
      if (a.rage >= 100) runSkill(a, b);
      if (b.rage >= 100 && b.hp > 0) runSkill(b, a);
      if (t - lastLog >= 1.6) {
        lastLog = t;
        lines.push({ t, text: `${a.name} ${Math.max(0, Math.ceil(a.hp))} / ${a.maxHp}  ·  ${b.name} ${Math.max(0, Math.ceil(b.hp))} / ${b.maxHp}` });
      }
      frames.push({ t: +t.toFixed(1), ah: Math.round(a.hp), bh: Math.round(b.hp), ar: Math.round(a.rage), br: Math.round(b.rage) });
    }
    const aRatio = a.hp / a.maxHp, bRatio = b.hp / b.maxHp;
    let winner;
    if (a.hp <= 0 && b.hp <= 0) winner = aRatio >= bRatio ? 'a' : 'b';
    else if (a.hp <= 0) winner = 'b';
    else if (b.hp <= 0) winner = 'a';
    else winner = aRatio >= bRatio ? 'a' : 'b';
    if (t >= MAXT) lines.push({ t, text: '시간 초과 — 잔존 병력이 많은 쪽 승리' });
    lines.push({ t, text: winner === 'a' ? `${a.name} 승리!` : `${b.name} 승리!` });
    return {
      dur: t, frames, log: lines, events,
      a: { hp: a.hp, maxHp: a.maxHp, ratio: aRatio, live: Math.ceil(a.hp / a.hpPer), unit: a.unit, name: a.name, icon: a.icon, color: a.color },
      b: { hp: b.hp, maxHp: b.maxHp, ratio: bRatio, live: Math.ceil(b.hp / b.hpPer), unit: b.unit, name: b.name, icon: b.icon, color: b.color },
      winner, skills,
      tags: events.filter(e => e.type === 'counter').map(e => ({ side: e.side, kind: e.kind, text: e.text })),
    };
  }

  /* ---------- Game ---------- */
  class Game {
    constructor() {
      this.listeners = {};
      this.s = null;
      this.tileCache = [];
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); return this; }
    emit(ev, data) { (this.listeners[ev] || []).forEach(f => { try { f(data); } catch (e) { console.error(e); } }); }

    /* --- 새 게임 --- */
    newGame(seed) {
      seed = seed || (Date.now() % 1000000);
      const rnd = mulberry32(seed);
      const tiles = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        tiles.push({ t: 'plain', lv: 1, owner: null, rl: 0 });
      }
      const bases = YD.FACTIONS.map(f => {
        const lord = YD.LORDS[f.lord] || {};
        return {
          id: f.id, faction: f.faction, lord: lord.name || '', emblem: f.emblem,
          name: `${f.faction} · ${f.place}`, place: f.place, color: f.color, x: f.x, y: f.y,
          aggression: f.aggression,
        };
      });
      // 유적 (낙양 · 허창 · 성도 · 건업 · 적벽)
      const ruins = YD.RUIN_SITES.map(r => [r.x, r.y]);
      YD.RUIN_SITES.forEach(r => { const tl = tiles[idx(r.x, r.y)]; tl.t = 'ruin'; tl.rl = r.rl || 1; tl.lv = 4; tl.spot = r.name; });
      // 지형 블롭
      const blobs = [
        { t: 'forest', n: 9 }, { t: 'mine', n: 7 }, { t: 'farm', n: 9 },
        { t: 'forest', n: 7 }, { t: 'farm', n: 7 }, { t: 'mine', n: 6 },
        { t: 'forest', n: 5 }, { t: 'farm', n: 6 }, { t: 'mine', n: 5 },
      ];
      blobs.forEach(bl => {
        let cx = 2 + Math.floor(rnd() * (W - 4)), cy = 2 + Math.floor(rnd() * (H - 4));
        for (let i = 0; i < bl.n * 6; i++) {
          const tl = tiles[idx(clamp(cx, 0, W - 1), clamp(cy, 0, H - 1))];
          if (tl.t === 'plain' && !ruins.some(r => r[0] === clamp(cx,0,W-1) && r[1] === clamp(cy,0,H-1))) tl.t = bl.t;
          cx += Math.round(rnd() * 2 - 1); cy += Math.round(rnd() * 2 - 1);
          cx = clamp(cx, 1, W - 2); cy = clamp(cy, 1, H - 2);
        }
      });
      // 레벨: 본진에서 멀수록 높게
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const tl = tiles[idx(x, y)];
        let dmin = 99;
        bases.forEach(b => { dmin = Math.min(dmin, Math.abs(b.x - x) + Math.abs(b.y - y)); });
        tl.lv = clamp(1 + Math.floor(dmin / 3.4) + (rnd() < 0.18 ? 1 : 0), 1, 5);
        if (tl.t === 'ruin') tl.lv = 5;
      }
      // 본진 배치 + 주변 5칸 소유
      bases.forEach(b => {
        const tl = tiles[idx(b.x, b.y)];
        tl.t = 'base'; tl.lv = 1; tl.owner = b.id;
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy]) => {
          const n = tiles[idx(b.x+dx, b.y+dy)];
          if (n.t !== 'ruin' && n.t !== 'base' && !n.owner) n.owner = b.id;
        });
      });
      const perks = this.perkLevels();
      const res0 = { food: 200, wood: 200, iron: 120, scroll: 16 };
      const rmul = 1 + 0.2 * (perks.start_res || 0);
      Object.keys(res0).forEach(k => { res0[k] = Math.round(res0[k] * rmul); });
      const metaNow = global.YJMeta ? global.YJMeta.read() : null;
      const starter = metaNow && (metaNow.perks.starter_hero || 0) > 0 && metaNow.starterHero && YD.HEROES.some(h => h.id === metaNow.starterHero) ? metaNow.starterHero : null;
      let heroPool0 = YD.HEROES.map(h => h.id);
      if (starter) { heroPool0 = heroPool0.filter(id => id !== starter); global.YJMeta.collect('heroes', starter); }
      this.s = {
        v: 1, seed, clock: 0, speed: 1, paused: false, started: true, over: null,
        res: res0,
        tiles,
        buildings: { capital: { lv: 1, up: null }, barracks: { lv: 1, up: null }, smithy: { lv: 1, up: null } },
        forts: [],
        squads: [{
          id: 'sq1', unit: 'shield', count: 12, level: 1, x: bases[0].x, y: bases[0].y,
          hp: null, hero: starter, gear: {}, march: null, state: 'idle',
        }],
        squadSeq: 2,
        heroPool: heroPool0,
        heroesOwned: starter ? [starter] : [],
        treasuresOwned: [], treasuresActive: [],
        ai: bases.slice(1).map((b, i) => ({
          id: b.id, faction: b.faction, lord: b.lord, emblem: b.emblem, place: b.place,
          name: b.name, color: b.color, x: b.x, y: b.y,
          power: 6, next: 6 + i * 1.5, alive: true, aggression: b.aggression || 0.4,
          unit: ['cavalry', 'bow', 'spear', 'cavalry'][i % 4],
        })),
        events: [], eventSeq: 1, nextEvent: 38,
        aiMarches: [], marchSeq: 1,
        perks,
        log: [], stats: { cap: 0, wins: 0, losses: 0, battles: 0, ruins: 0, defends: 0, events: 0 },
        achievements: [], activeBattle: null, battleSeq: 0,
        pointsTick: 0,
      };
      this.pushLog('춘(봄)이 시작되었습니다. 신야에서 인접한 땅부터 점령하세요.', 'sys');
      this.emit('new');
      this.save(true);
      return this.s;
    }

    /* --- 상태 접근 --- */
    tile(x, y) { return inMap(x, y) ? this.s.tiles[idx(x, y)] : null; }
    season() { return YD.SEASONS[Math.min(YD.SEASONS.length - 1, Math.floor(this.s.clock / YD.SEASON_SEC))]; }
    seasonIdx() { return Math.min(YD.SEASONS.length - 1, Math.floor(this.s.clock / YD.SEASON_SEC)); }
    seasonLeft() { return YD.SEASON_SEC - (this.s.clock % YD.SEASON_SEC); }
    ruinsOpen() { return !!this.season().ruinOpen; }
    fmtTime(s) { return fmtTime(s); }

    perkLevels() {
      if (!global.YJMeta) return {};
      try { return Object.assign({}, global.YJMeta.read().perks || {}); } catch (e) { return {}; }
    }
    perk(key) { return (this.s.perks && this.s.perks[key]) || 0; }

    ownerColor(owner) {
      if (!owner) return null;
      const fac = YD.FACTIONS.find(f => f.id === owner);
      if (fac) return fac.color;
      const ai = this.s.ai.find(a => a.id === owner);
      return ai ? ai.color : '#888';
    }
    factionOf(id) {
      const f = YD.FACTIONS.find(x => x.id === id);
      if (f) return f;
      return this.s.ai.find(a => a.id === id) || null;
    }
    factionName(id) {
      if (!id) return '중립';
      const f = YD.FACTIONS.find(x => x.id === id);
      if (f) return `${f.faction} · ${f.place}`;
      const ai = this.s.ai.find(a => a.id === id);
      return ai ? ai.name : id;
    }
    ruinName(x, y) {
      const t = this.tile(x, y);
      if (!t || t.t !== 'ruin') return '';
      const site = YD.RUIN_SITES.find(r => r.x === x && r.y === y);
      return site ? site.name : '유적';
    }
    tileName(x, y) {
      const t = this.tile(x, y);
      if (!t) return '';
      if (t.t === 'ruin') return this.ruinName(x, y);
      return (YD.TILE_TYPES[t.t] || {}).name || '';
    }
    combatMods() {
      return {
        rageSpeed: this.treasuryEffect('rageSpeed'),
        dmgReduce: this.treasuryEffect('dmgReduce'),
        atkMult: this.treasuryEffect('atkMult'),
        regen: this.treasuryEffect('regen'),
      };
    }
    isEnemy(tile) { return tile.owner && tile.owner !== 'p'; }

    ownedTiles(team) {
      return this.s.tiles.filter(t => t.owner === team);
    }
    countTiles(team) { return this.s.tiles.filter(t => t.owner === team).length; }

    treasuryEffect(type) {
      let v = 0;
      this.s.treasuresActive.forEach(id => {
        const tr = YD.TREASURES.find(x => x.id === id);
        if (tr && tr.effect.type === type) v += tr.effect.value;
      });
      return v;
    }
    hasTreasure(id) { return this.s.treasuresOwned.includes(id); }

    /* --- 자원 생산 --- */
    prodMultFor(res) {
      const season = this.season();
      let m = (season.prodMult && season.prodMult[res]) || 1;
      if (res === 'food' && season.id === 'winter' && !this.hasTreasure('frost_lantern')) m = Math.min(m, 0.7);
      this.s.treasuresActive.forEach(id => {
        const tr = YD.TREASURES.find(x => x.id === id);
        if (tr && tr.effect.type === 'prodMult' && (!tr.effect.resource || tr.effect.resource === res)) m *= 1 + tr.effect.value;
      });
      m *= 1 + 0.04 * (this.s.buildings.capital.lv - 1);
      return m;
    }
    production() {
      const out = { food: 0.25, wood: 0.1, iron: 0.05, scroll: 0.02 };
      this.s.tiles.forEach(t => {
        if (t.owner !== 'p') return;
        const tt = YD.TILE_TYPES[t.t];
        if (!tt) return;
        if (tt.resource) out[tt.resource] += tt.yield * (1 + 0.35 * (t.lv - 1));
        if (tt.extra) Object.keys(tt.extra).forEach(k => { out[k] += tt.extra[k] * (1 + 0.3 * (t.lv - 1)); });
        if (t.t === 'ruin') out.scroll += 0.03 * t.rl;
      });
      Object.keys(out).forEach(k => { out[k] *= this.prodMultFor(k); });
      return out;
    }

    points(team) {
      if (team === 'p') {
        let p = 0;
        this.s.tiles.forEach(t => {
          if (t.owner !== 'p') return;
          p += 10 * t.lv;
          if (t.t === 'ruin') p += t.rl * 120;
        });
        p += this.s.stats.wins * 25;
        p += this.s.treasuresActive.length * 40;
        p += this.s.buildings.capital.lv * 15;
        return Math.round(p * (1 + this.treasuryEffect('pointsMult')));
      }
      const ai = this.s.ai.find(a => a.id === team);
      if (!ai || !ai.alive) return 0;
      let p = 0;
      this.s.tiles.forEach(t => { if (t.owner === team) { p += 10 * t.lv; if (t.t === 'ruin') p += t.rl * 120; } });
      return Math.round(p + ai.power * 4);
    }
    ranking() {
      const rows = [{ id: 'p', name: this.factionName('p'), color: this.ownerColor('p'), pts: this.points('p'), me: true }];
      this.s.ai.forEach(a => rows.push({ id: a.id, name: a.name, color: a.color, pts: this.points(a.id), alive: a.alive }));
      return rows.sort((x, y) => y.pts - x.pts);
    }

    /* --- 건물 --- */
    buildingCap(key) {
      if (key === 'fortress') return 3;
      return this.s.buildings[key].lv; // 다른 건물은 본진 레벨까지
    }
    canUpgrade(key) {
      const b = this.s.buildings[key];
      if (!b || b.up) return { ok: false, why: '이미 증축 중' };
      const def = YD.BUILDINGS[key];
      const max = key === 'capital' ? def.max : Math.min(def.max, this.s.buildings.capital.lv + (key === 'smithy' ? 1 : 0));
      if (b.lv >= max) return { ok: false, why: key === 'capital' ? '최대 레벨' : `본진 Lv.${this.s.buildings.capital.lv}까지 가능` };
      const cost = def.cost(b.lv + 1);
      const lack = this.lackOf(cost);
      if (lack) return { ok: false, why: lack };
      return { ok: true, cost, time: def.time(b.lv + 1) };
    }
    lackOf(cost) {
      for (const k of Object.keys(cost)) {
        if ((this.s.res[k] || 0) < cost[k]) return `${this.label(k)} 부족`;
      }
      return null;
    }
    label(k) { return ({ food: '식량', wood: '목재', iron: '철', scroll: '두루마리' })[k] || k; }
    pay(cost) {
      for (const k of Object.keys(cost)) this.s.res[k] -= cost[k];
    }
    upgradeBuilding(key) {
      const c = this.canUpgrade(key);
      if (!c.ok) { this.emit('deny', c.why); return false; }
      this.pay(c.cost);
      this.s.buildings[key].up = { to: this.s.buildings[key].lv + 1, t: 0, dur: c.time };
      this.pushLog(`${YD.BUILDINGS[key].name} Lv.${this.s.buildings[key].lv + 1} 증축 시작 (${c.time.toFixed(1)}초)`, 'build');
      this.emit('change');
      return true;
    }
    buildFortress(x, y) {
      const t = this.tile(x, y);
      if (!t || t.owner !== 'p' || t.t === 'base' || t.t === 'ruin') { this.emit('deny', '본인 영지에만 지을 수 있습니다'); return false; }
      if (this.s.forts.length >= 3) { this.emit('deny', '요새는 최대 3개'); return false; }
      if (this.s.forts.some(f => f.x === x && f.y === y)) { this.emit('deny', '이미 요새가 있습니다'); return false; }
      if (this.lackOf(YD.BUILDINGS.fortress.cost())) { this.emit('deny', this.lackOf(YD.BUILDINGS.fortress.cost())); return false; }
      this.pay(YD.BUILDINGS.fortress.cost());
      this.s.forts.push({ x, y });
      this.pushLog(`요새 건설 (${x},${y}) — 원거리 출진 거점 확보`, 'build');
      this.emit('change');
      return true;
    }

    /* --- 병영/부대 --- */
    squadSlots() {
      let n = 1;
      YD.SQUAD_SLOTS.forEach(r => { if (this.s.buildings.barracks.lv >= r.barracks) n = r.slots; });
      return n;
    }
    squadMax() {
      let n = 12;
      YD.SQUAD_MAX_COUNT.forEach(r => { if (this.s.buildings.barracks.lv >= r.barracks) n = r.max; });
      return n + 5 * this.perk('squad_cap');
    }
    unlockedUnits() {
      return YD.UNIT_ORDER.map(id => YD.UNITS[id]).filter(u => YD.unitUnlocked(u, this.s.buildings.barracks.lv));
    }
    activeSquad() { return this.s.squads[this.selectedSquad || 0] || this.s.squads[0]; }
    recruitSquad(unitId) {
      const U = YD.UNITS[unitId];
      if (!U) return false;
      if (!YD.unitUnlocked(U, this.s.buildings.barracks.lv)) { this.emit('deny', `병영 Lv.${U.unlock.barracks} 필요`); return false; }
      if (this.s.squads.length >= this.squadSlots()) { this.emit('deny', `부대는 최대 ${this.squadSlots()}개 (병영 Lv.3/5/7에서 증가)`); return false; }
      const count = Math.min(10, this.squadMax());
      const mult = (this.season().recruitMult || 1);
      const cost = {};
      Object.keys(U.cost).forEach(k => cost[k] = Math.round(U.cost[k] * count * mult));
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      const sq = {
        id: 'sq' + (this.s.squadSeq++), unit: unitId, count, level: 1,
        x: this.baseTile('p').x, y: this.baseTile('p').y, hp: null, hero: null, gear: {}, march: null, state: 'idle',
      };
      this.s.squads.push(sq);
      this.pushLog(`${U.icon} ${U.name} 부대 ${count}명 모집`, 'army');
      this.emit('change');
      return true;
    }
    addSoldiers(sqIdx) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const U = YD.UNITS[sq.unit];
      const max = this.squadMax();
      if (sq.count >= max) { this.emit('deny', `병사 상한 ${max}명`); return false; }
      const add = Math.min(5, max - sq.count);
      const mult = (this.season().recruitMult || 1);
      const cost = {};
      Object.keys(U.cost).forEach(k => cost[k] = Math.round(U.cost[k] * add * mult));
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      sq.count += add;
      if (sq.hp != null) sq.hp = Math.min(sq.count * this.hpPer(sq), sq.hp + add * this.hpPer(sq));
      this.pushLog(`${U.name} ${add}명 추가 모집 (${sq.count}/${max})`, 'army');
      this.emit('change');
      return true;
    }
    hpPer(sq) { const U = YD.UNITS[sq.unit]; return U.hp * (1 + 0.1 * (sq.level - 1)); }
    levelUpSquad(sqIdx) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const maxLv = 1 + Math.floor(this.s.buildings.barracks.lv / 2);
      if (sq.level >= maxLv) { this.emit('deny', `병영 Lv.${(sq.level) * 2} 필요 (현재 상한 Lv.${maxLv})`); return false; }
      const cost = { scroll: YD.SOLDIER_LEVEL_STEP.scroll * sq.level, food: YD.SOLDIER_LEVEL_STEP.food * sq.level };
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      sq.level++;
      this.pushLog(`${YD.UNITS[sq.unit].name} 부대 Lv.${sq.level} 달성`, 'army');
      this.emit('change');
      return true;
    }
    baseTile(team) {
      const b = this.s.tiles.find(t => t.t === 'base' && t.owner === team);
      if (b) {
        const i = this.s.tiles.indexOf(b);
        return { x: i % W, y: Math.floor(i / W) };
      }
      if (team === 'p') return { x: 3, y: 10 };
      return { x: 0, y: 0 };
    }

    /* --- 영웅 --- */
    heroRecruitCost() {
      const n = this.s.heroesOwned.length;
      return { scroll: Math.round(YD.HERO_RECRUIT.scroll * Math.pow(YD.HERO_RECRUIT.growth, n)), food: Math.round(YD.HERO_RECRUIT.food * Math.pow(1.25, n)) };
    }
    recruitHero() {
      if (!this.s.heroPool.length) { this.emit('deny', '영입 가능한 영웅이 없습니다'); return false; }
      const cost = this.heroRecruitCost();
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      const id = this.s.heroPool.splice(Math.floor(Math.random() * this.s.heroPool.length), 1)[0];
      const h = YD.HEROES.find(x => x.id === id);
      this.s.heroesOwned.push(id);
      if (global.YJMeta) global.YJMeta.collect('heroes', id);
      const put = this.autoAssignHero(id);
      this.pushLog(`영웅 ${h.icon} ${h.name} 영입!${put ? ' → ' + put.text + ' 배치' : ''}`, 'hero');
      this.emit('change');
      return h;
    }
    assignHero(sqIdx, heroId) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      if (heroId && !this.s.heroesOwned.includes(heroId)) return false;
      if (heroId) {
        // 한 영웅은 한 부대에만
        this.s.squads.forEach(s => { if (s !== sq && s.hero === heroId) s.hero = null; });
      }
      sq.hero = heroId || null;
      this.emit('change');
      return true;
    }
    /* 영웅을 빈 부대로 자동 배치 (같은 병종 우선) */
    autoAssignHero(heroId) {
      const h = YD.HEROES.find(x => x.id === heroId);
      if (!h) return null;
      if (this.s.squads.some(sq => sq.hero === heroId)) return null;
      const free = this.s.squads.filter(sq => !sq.hero && sq.count > 0);
      if (!free.length) return null;
      const pick = free.find(sq => sq.unit === h.unit) || free[0];
      pick.hero = heroId;
      this.emit('change');
      return { index: this.s.squads.indexOf(pick), squad: pick, text: `${YD.UNITS[pick.unit].name} 부대 ${this.s.squads.indexOf(pick) + 1}` };
    }

    /* --- 대장간 --- */
    smithySlots() { return Math.min(3, 1 + Math.floor((this.s.buildings.smithy.lv - 1) / 3)); }
    gearSlots() { return YD.EQUIP_SLOTS.slice(0, this.smithySlots()); }
    craftedCount() {
      let n = 0;
      this.s.squads.forEach(sq => Object.values(sq.gear || {}).forEach(g => { if (g) n++; }));
      return n;
    }
    craftCost() {
      const d = 1 + this.craftedCount() * 0.15;
      const disc = 1 - this.treasuryEffect('craftDiscount');
      return { iron: Math.round(YD.CRAFT_COST.iron * d * disc) };
    }
    rerollCost() {
      const disc = 1 - this.treasuryEffect('craftDiscount');
      return { iron: Math.round(YD.REROLL_COST.iron * disc) };
    }
    rollAffix(slotId) {
      const slot = YD.EQUIP_SLOTS.find(s => s.id === slotId) || YD.EQUIP_SLOTS[0];
      const pool = slot.affixes.filter(id => YD.affixById(id));
      const affix = pool[Math.floor(Math.random() * pool.length)];
      const A = YD.affixById(affix);
      const maxT = A.tiers.length - 1;
      let tier = 0;
      const roll = Math.random() + this.s.buildings.smithy.lv * 0.02;
      if (roll > 0.86) tier = Math.min(maxT, 3); else if (roll > 0.62) tier = Math.min(maxT, 2); else if (roll > 0.3) tier = Math.min(maxT, 1);
      const names = (YD.GEAR_NAMES && YD.GEAR_NAMES[slotId]) || [];
      const gname = names.length ? names[Math.floor(Math.random() * names.length)] : slot.name;
      return { slot: slotId, name: gname, affix, tier };
    }
    craftGear(sqIdx, slotId) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      if (!this.gearSlots().some(s => s.id === slotId)) { this.emit('deny', `대장간 Lv.${(YD.EQUIP_SLOTS.findIndex(s=>s.id===slotId))*3+1} 필요`); return false; }
      const cost = this.craftCost();
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      sq.gear = sq.gear || {};
      sq.gear[slotId] = this.rollAffix(slotId);
      this.noteGear(sq.gear[slotId]);
      this.pushLog(`${YD.UNITS[sq.unit].name} 부대 ${this.equipText(sq.gear[slotId])} 제련!`, 'gear');
      this.emit('change');
      return sq.gear[slotId];
    }
    rerollGear(sqIdx, slotId) {
      const sq = this.s.squads[sqIdx]; if (!sq || !sq.gear || !sq.gear[slotId]) { this.emit('deny', '먼저 제련하세요'); return false; }
      const cost = this.rerollCost();
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      const before = this.equipText(sq.gear[slotId]);
      sq.gear[slotId] = this.rollAffix(slotId);
      this.noteGear(sq.gear[slotId]);
      this.pushLog(`리롤: ${before} → ${this.equipText(sq.gear[slotId])}`, 'gear');
      this.emit('change');
      return true;
    }
    equipText(g) {
      if (!g) return '—';
      const A = YD.affixById(g.affix);
      const v = A.tiers[Math.min(g.tier, A.tiers.length - 1)];
      const val = A.pct ? Math.round(v * 100) + '%' : v;
      return `${g.name ? g.name + ' · ' : ''}${A.icon} ${A.name} ${val}`;
    }
    noteGear(g) {
      if (!g || !global.YJMeta) return;
      global.YJMeta.collect('gear', g.name || '장비', { affix: this.equipText(g), tier: g.tier || 0, id: g.affix });
    }

    /* --- 보물 --- */
    treasureSlots() { return YD.TREASURE_SLOTS; }
    addTreasure(id) {
      if (!id || this.s.treasuresOwned.includes(id)) return false;
      const tr = YD.TREASURES.find(t => t.id === id);
      if (!tr) return false;
      this.s.treasuresOwned.push(id);
      if (this.s.treasuresActive.length < YD.TREASURE_SLOTS) this.s.treasuresActive.push(id);
      if (global.YJMeta) global.YJMeta.collect('treasures', tr.id);
      this.pushLog(`보물 ${tr.icon} ${tr.name} 획득! (${tr.desc})`, 'treasure');
      this.emit('treasure', tr);
      this.emit('change');
      return true;
    }
    toggleTreasure(id) {
      if (!this.s.treasuresOwned.includes(id)) return false;
      const i = this.s.treasuresActive.indexOf(id);
      if (i >= 0) { this.s.treasuresActive.splice(i, 1); }
      else {
        if (this.s.treasuresActive.length >= YD.TREASURE_SLOTS) { this.emit('deny', '보물함 칸이 가득 찼습니다'); return false; }
        this.s.treasuresActive.push(id);
      }
      this.emit('change');
      return true;
    }
    setTreasureSlot(i, id) {
      if (i < 0 || i >= YD.TREASURE_SLOTS) return false;
      if (id && !this.s.treasuresOwned.includes(id)) return false;
      const arr = (this.s.treasuresActive || []).filter(x => x !== id);
      while (arr.length <= i) arr.push(null);
      arr[i] = id || null;
      this.s.treasuresActive = arr.filter(Boolean).slice(0, YD.TREASURE_SLOTS);
      this.emit('change');
      return true;
    }
    exploreCost() { return { scroll: 24 }; }
    explore() {
      const cost = this.exploreCost();
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      const pool = YD.TREASURES.filter(t => t.source === 'explore' && !this.s.treasuresOwned.includes(t.id));
      if (pool.length && Math.random() < 0.55) {
        const t = pool[Math.floor(Math.random() * pool.length)];
        this.addTreasure(t.id);
        return { treasure: t };
      }
      const gain = { wood: 40 + Math.floor(Math.random() * 40), iron: 15 + Math.floor(Math.random() * 25) };
      Object.keys(gain).forEach(k => this.s.res[k] += gain[k]);
      this.pushLog(`탐색 성공 — 목재 ${gain.wood} · 철 ${gain.iron} 획득`, 'sys');
      this.emit('change');
      return gain;
    }
    checkAchievements() {
      YD.ACHIEVEMENTS.forEach(a => {
        if (this.s.achievements.includes(a.id)) return;
        let v = 0;
        if (a.cond.type === 'tiles') v = this.countTiles('p');
        else if (a.cond.type === 'wins') v = this.s.stats.wins;
        else if (a.cond.type === 'ruins') v = this.s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin').length;
        else if (a.cond.type === 'points') v = this.points('p');
        if (v >= a.cond.value) {
          this.s.achievements.push(a.id);
          this.pushLog(`업적 달성: ${a.icon} ${a.name}`, 'hero');
          if (a.reward && a.reward.treasure) this.addTreasure(a.reward.treasure);
        }
      });
    }

    /* --- 돌발 이벤트 --- */
    eventAt(x, y) {
      return (this.s.events || []).find(e => e.x === x && e.y === y && !e.gone) || null;
    }
    distToOwned(x, y) {
      let d = 99;
      this.s.tiles.forEach((t, i) => {
        if (t.owner !== 'p') return;
        d = Math.min(d, Math.abs(i % W - x) + Math.abs(Math.floor(i / W) - y));
      });
      return d;
    }
    pickEventType() {
      const bag = [];
      (YD.EVENTS || []).forEach(e => { for (let i = 0; i < (e.weight || 1); i++) bag.push(e); });
      return bag.length ? bag[Math.floor(Math.random() * bag.length)] : null;
    }
    spawnEvent(typeId, x, y) {
      if (!this.s) return null;
      if (!this.s.events) this.s.events = [];
      const E = typeId ? YD.EVENTS.find(e => e.id === typeId) : this.pickEventType();
      if (!E) return null;
      let tx = x, ty = y;
      if (tx == null || ty == null) {
        const cands = [];
        this.s.tiles.forEach((t, i) => {
          if (t.owner || t.t === 'base' || t.t === 'ruin') return;
          if (this.eventAt(i % W, Math.floor(i / W))) return;
          const px = i % W, py = Math.floor(i / W);
          const d = this.distToOwned(px, py);
          if (d < 2 || d > 7) return;
          cands.push({ x: px, y: py, score: Math.random() * 10 - d });
        });
        if (!cands.length) return null;
        cands.sort((a, b) => b.score - a.score);
        tx = cands[0].x; ty = cands[0].y;
      }
      const ev = { id: ++this.s.eventSeq, type: E.id, x: tx, y: ty, born: this.s.clock, life: YD.EVENT_LIFE };
      this.s.events.push(ev);
      this.pushLog(`${E.icon} 돌발 이벤트 — ${E.name} (${tx},${ty}) · ${E.desc}`, 'warn');
      this.emit('eventSpawn', ev);
      this.emit('change');
      return ev;
    }
    removeEvent(ev) {
      if (!ev || !this.s) return;
      this.s.events = (this.s.events || []).filter(e => e !== ev && e.id !== ev.id);
      this.emit('change');
    }
    eventTick(dt) {
      const s = this.s;
      if (!s) return;
      if (!s.events) s.events = [];
      if (s.nextEvent == null) s.nextEvent = 40;
      s.nextEvent -= dt;
      if (s.nextEvent <= 0) {
        const iv = YD.EVENT_INTERVAL || [75, 115];
        s.nextEvent = iv[0] + Math.random() * (iv[1] - iv[0]);
        if (s.events.length < (YD.EVENT_MAX || 3)) this.spawnEvent();
      }
      s.events.forEach(ev => {
        if (!ev.life) return;
        if (s.clock - ev.born <= ev.life) return;
        if (s.activeBattle && !s.activeBattle.done && s.activeBattle.event && s.activeBattle.event.id === ev.id) return;
        ev.gone = true;
        const E = YD.EVENTS.find(e => e.id === ev.type);
        this.pushLog(`${E ? E.icon + ' ' + E.name : '돌발 이벤트'}이(가) 사라졌습니다`, 'ai');
      });
      if (s.events.some(e => e.gone)) {
        s.events = s.events.filter(e => !e.gone);
        this.emit('change');
      }
    }
    rollRange(a) {
      const min = (a && a[0]) || 10, max = (a && a[1]) || min + 10;
      return Math.round(min + Math.random() * (max - min));
    }
    unlockRandomHero() {
      const pool = YD.HEROES.filter(h => !this.s.heroesOwned.includes(h.id));
      if (!pool.length) return null;
      const h = pool[Math.floor(Math.random() * pool.length)];
      this.s.heroPool = (this.s.heroPool || []).filter(id => id !== h.id);
      this.s.heroesOwned.push(h.id);
      if (global.YJMeta) global.YJMeta.collect('heroes', h.id);
      const put = this.autoAssignHero(h.id);
      this.pushLog(`영웅 ${h.icon} ${h.name}이(가) 합류했습니다!${put ? ' → ' + put.text + ' 배치' : ''}`, 'hero');
      this.emit('heroUnlock', h, put);
      this.emit('change');
      return h;
    }
    grantEventReward(ev) {
      const E = (ev && YD.EVENTS.find(e => e.id === ev.type)) || {};
      const gains = [];
      (E.rewards || []).forEach(r => {
        if (r.type === 'res') {
          const amount = this.rollRange(r.amount);
          this.s.res[r.res] = (this.s.res[r.res] || 0) + amount;
          gains.push({ kind: 'res', res: r.res, amount, text: `${this.label(r.res)} +${amount}` });
        } else if (r.type === 'resAll') {
          const amount = this.rollRange(r.amount);
          ['food', 'wood', 'iron'].forEach(k => { this.s.res[k] = (this.s.res[k] || 0) + amount; });
          gains.push({ kind: 'resAll', amount, text: `식량·목재·철 +${amount}` });
        } else if (r.type === 'treasure') {
          if (Math.random() > (r.chance == null ? 1 : r.chance)) return;
          const pool = YD.TREASURES.filter(t => !this.s.treasuresOwned.includes(t.id));
          if (!pool.length) return;
          const t = pool[Math.floor(Math.random() * pool.length)];
          this.addTreasure(t.id);
          gains.push({ kind: 'treasure', id: t.id, text: `${t.icon} ${t.name} 획득` });
        } else if (r.type === 'hero') {
          if (Math.random() > (r.chance == null ? 1 : r.chance)) return;
          const h = this.unlockRandomHero();
          if (h) gains.push({ kind: 'hero', id: h.id, text: `🎖 ${h.name} 합류` });
          else {
            const amount = this.rollRange([30, 60]);
            this.s.res.scroll += amount;
            gains.push({ kind: 'res', res: 'scroll', amount, text: `두루마리 +${amount}` });
          }
        }
      });
      this.emit('change');
      return gains;
    }

    /* --- 행군/전투 --- */
    tileDefenseForce(tile, x, y) {
      const ev = this.eventAt(x, y);
      if (ev) {
        const E = YD.EVENTS.find(e => e.id === ev.type) || YD.EVENTS[0] || {};
        const d = E.defense || { unit: 'spear', count: 12, level: 2 };
        const scale = 1 + Math.min(0.85, this.s.clock / 1400);
        return {
          unit: d.unit, count: Math.max(6, Math.round(d.count * scale)),
          level: d.level + Math.floor(this.s.clock / 900),
          name: E.name || '돌발 이벤트', event: ev, garrison: true,
        };
      }
      const stationed = this.s.squads.find(s => s.state === 'idle' && s.x === x && s.y === y && s.count > 0);
      if (tile.owner === 'p' && stationed) {
        return { unit: stationed.unit, count: stationed.count, level: stationed.level, hero: stationed.hero, gear: stationed.gear, hp: stationed.hp, name: `${YD.UNITS[stationed.unit].name} 주둔군`, stationSquad: stationed };
      }
      const tt = YD.TILE_TYPES[tile.t];
      let unit = 'shield';
      if (tile.t === 'farm') unit = 'spear';
      if (tile.t === 'forest') unit = 'bow';
      if (tile.t === 'mine') unit = 'shield';
      if (tile.t === 'plain') unit = 'spear';
      if (tile.t === 'ruin') unit = 'shield';
      if (tile.t === 'base') unit = tile.owner === 'p' ? 'shield' : 'cavalry';
      let count = 2 + tile.lv * 3;
      let level = Math.max(1, tile.lv - 1);
      if (tile.t === 'base') {
        if (tile.owner === 'p') { count = Math.round((12 + this.s.buildings.capital.lv * 8) * (1 + 0.4 * this.perk('home_guard'))); level = Math.max(2, this.s.buildings.capital.lv + 1); }
        else {
          const ai = this.s.ai.find(a => a.id === tile.owner);
          const pw = ai ? ai.power : 10;
          count = 14 + Math.round(Math.min(40, pw * 0.6)); level = Math.min(5, 1 + Math.floor(pw / 14));
          if (this.aiIsMarching(tile.owner)) count = Math.max(4, Math.round(count * 0.6));
        }
      } else if (tile.t === 'ruin') {
        count = 6 + tile.rl * 5; level = 1 + tile.rl;
      } else if (tile.owner && tile.owner !== 'p') {
        const ai = this.s.ai.find(a => a.id === tile.owner);
        const pw = ai ? ai.power : 4;
        count = Math.round(5 + tile.lv * 3 + Math.min(25, pw * 0.35));
        level = Math.max(1, Math.min(4, 1 + Math.floor(Math.min(30, pw) / 10)));
        if (this.aiIsMarching(tile.owner)) count = Math.max(2, Math.round(count * 0.6));
      }
      return { unit, count, level, name: `${tt.name} 수비대`, garrison: true };
    }

    squadPower(sq) {
      if (!sq) return 0;
      const U = YD.UNITS[sq.unit];
      let p = sq.count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (sq.level - 1) * 0.1);
      if (sq.hp != null) p *= Math.max(0.2, sq.hp / (sq.count * this.hpPer(sq)));
      const h = sq.hero ? YD.HEROES.find(x => x.id === sq.hero) : null;
      if (h && h.passive) p *= 1.15;
      return Math.round(p);
    }
    aiIsMarching(id) { return (this.s.aiMarches || []).some(m => m.ai === id); }
    tilePower(x, y) {
      const t = this.tile(x, y); if (!t) return 0;
      const d = this.tileDefenseForce(t, x, y);
      const U = YD.UNITS[d.unit];
      return Math.round(d.count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (d.level - 1) * 0.1));
    }

    canAttack(sq, x, y) {
      if (!sq || sq.state !== 'idle' || sq.march) return { ok: false, why: '출진 가능한 부대가 없습니다' };
      const t = this.tile(x, y);
      if (!t) return { ok: false, why: '맵 밖' };
      if (t.owner === 'p') return { ok: false, why: '이미 내 영지' };
      if (t.t === 'ruin' && !this.ruinsOpen()) return { ok: false, why: '유적은 가을에 개방됩니다' };
      const ev = this.eventAt(x, y);
      if (ev) {
        if (this.distToOwned(x, y) > 6) return { ok: false, why: '돌발 이벤트는 내 영지 6칸 이내에서만 공략할 수 있습니다' };
        return { ok: true, event: true };
      }
      const adjOwn = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => {
        const n = this.tile(x+dx, y+dy); return n && n.owner === 'p';
      });
      const nearFort = this.s.forts.some(f => Math.abs(f.x - x) + Math.abs(f.y - y) <= 2);
      const adjSquad = sq && (Math.abs(sq.x - x) + Math.abs(sq.y - y) === 1);
      if (!adjOwn && !nearFort && !adjSquad) return { ok: false, why: '내 영지와 인접한 땅만 점령할 수 있습니다' };
      return { ok: true };
    }

    marchTime(sq, x, y) {
      const d = Math.abs(sq.x - x) + Math.abs(sq.y - y);
      const U = YD.UNITS[sq.unit];
      let sec = 3.0 + 0.5 * Math.max(0, d - 1);
      sec *= 1 / (U.move || 1);
      if (this.s.forts.some(f => Math.abs(f.x - x) + Math.abs(f.y - y) <= 3)) sec *= 0.5;
      sec *= 1 - this.treasuryEffect('marchSpeed');
      sec *= 1 - 0.08 * this.perk('march');
      return Math.max(0.9, sec);
    }

    sendSquad(sqIdx, x, y) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const c = this.canAttack(sq, x, y);
      if (!c.ok) { this.emit('deny', c.why); return false; }
      const dur = this.marchTime(sq, x, y);
      sq.march = { from: { x: sq.x, y: sq.y }, to: { x, y }, t: 0, dur };
      sq.state = 'march';
      this.pushLog(`${YD.UNITS[sq.unit].icon} ${YD.UNITS[sq.unit].name} 부대 출진 → (${x},${y}) · ${dur.toFixed(1)}초`, 'army');
      this.emit('change');
      return true;
    }

    canDefend(sq, x, y) {
      if (!sq || sq.state !== 'idle' || sq.march) return { ok: false, why: '주둔시킬 수 있는 부대가 없습니다' };
      const t = this.tile(x, y);
      if (!t) return { ok: false, why: '맵 밖' };
      if (t.owner !== 'p') return { ok: false, why: '내 영지에만 주둔할 수 있습니다' };
      if (sq.x === x && sq.y === y) return { ok: false, why: '이미 주둔 중입니다' };
      return { ok: true };
    }
    defendSquad(sqIdx, x, y) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const c = this.canDefend(sq, x, y);
      if (!c.ok) { this.emit('deny', c.why); return false; }
      const dur = Math.max(0.8, this.marchTime(sq, x, y) * 0.75);
      sq.march = { from: { x: sq.x, y: sq.y }, to: { x, y }, t: 0, dur, defend: true };
      sq.state = 'march';
      this.pushLog(`${YD.UNITS[sq.unit].icon} ${YD.UNITS[sq.unit].name} 부대 방어 주둔 → (${x},${y}) · ${dur.toFixed(1)}초`, 'army');
      this.emit('change');
      return true;
    }

    /* --- 합동 출진 · 부대 합류 --- */
    counterText(atkUnit, defUnit) {
      const U = YD.UNITS[atkUnit] || {}, F = YD.UNITS[defUnit] || {};
      if (U.bonus && U.bonus[defUnit]) return { kind: 'bonus', text: `${U.name} → ${F.name} 특효 +${Math.round(U.bonus[defUnit] * 100)}%` };
      if (U.weak && U.weak[defUnit]) return { kind: 'weak', text: `${U.name} ← ${F.name} 취약 +${Math.round(U.weak[defUnit] * 100)}%` };
      if (U.resist && U.resist[defUnit]) return { kind: 'resist', text: `${U.name} 방어 — ${F.name} 피해 -${Math.round(U.resist[defUnit] * 100)}%` };
      return null;
    }
    squadsThatCanAttack(x, y) {
      return this.s.squads.filter(sq => sq.state === 'idle' && !sq.march && sq.count > 0 && this.canAttack(sq, x, y).ok);
    }
    sendJoint(x, y) {
      const list = this.squadsThatCanAttack(x, y);
      if (list.length < 2) return { ok: false, why: '합동 출진할 수 있는 부대가 2개 이상 필요합니다' };
      const prio = u => u === 'shield' ? 0 : u === 'spear' ? 1 : u === 'cavalry' ? 2 : 3;
      list.sort((a, b) => prio(a.unit) - prio(b.unit) || b.count - a.count);
      const main = list[0];
      const mix = list.map(sq => ({ unit: sq.unit, count: sq.count, hero: sq.hero || null }));
      let added = 0;
      list.slice(1).forEach(sq => {
        main.count += sq.count; added += sq.count;
        if (!main.hero && sq.hero) main.hero = sq.hero;
        main.gear = Object.assign({}, sq.gear || {}, main.gear || {});
        const i = this.s.squads.indexOf(sq);
        if (i >= 0) this.s.squads.splice(i, 1);
        this.pushLog(`🔗 ${YD.UNITS[sq.unit].name} 부대가 ${YD.UNITS[main.unit].name} 부대에 합류 (+${sq.count}명)`, 'army');
      });
      main.level = Math.max.apply(null, list.map(sq => sq.level || 1));
      main.hp = null;
      main.joint = mix;
      this.s.selectedSquad = this.s.squads.indexOf(main);
      const dur = this.marchTime(main, x, y);
      main.march = { from: { x: main.x, y: main.y }, to: { x, y }, t: 0, dur };
      main.state = 'march';
      this.pushLog(`⚔ 합동 출진 — ${mix.map(m => YD.UNITS[m.unit].name).join(' + ')} ${main.count}명 → (${x},${y}) · ${dur.toFixed(1)}초`, 'army');
      this.emit('change');
      return { ok: true, index: this.s.squads.indexOf(main), count: main.count, mix, added };
    }
    mergeSquads(i, j) {
      const a = this.s.squads[i], b = this.s.squads[j];
      if (!a || !b || a === b) return { ok: false, why: '합칠 부대를 찾을 수 없습니다' };
      if (a.unit !== b.unit) return { ok: false, why: '같은 병종 부대만 합칠 수 있습니다' };
      if (a.march || b.march || a.state !== 'idle' || b.state !== 'idle') return { ok: false, why: '대기 중인 부대만 합칠 수 있습니다' };
      const keep = i < j ? a : b, drop = i < j ? b : a;
      keep.count += drop.count;
      keep.level = Math.max(keep.level || 1, drop.level || 1);
      if (!keep.hero && drop.hero) keep.hero = drop.hero;
      keep.gear = Object.assign({}, drop.gear || {}, keep.gear || {});
      keep.hp = null;
      const di = this.s.squads.indexOf(drop);
      if (di >= 0) this.s.squads.splice(di, 1);
      this.s.selectedSquad = this.s.squads.indexOf(keep);
      this.pushLog(`🔗 ${YD.UNITS[keep.unit].name} 부대 합류 — ${keep.count}명`, 'army');
      this.emit('change');
      return { ok: true, index: this.s.squads.indexOf(keep), count: keep.count };
    }

    resolveArrival(sq) {
      const m = sq.march;
      const x = m.to.x, y = m.to.y;
      sq.x = x; sq.y = y; sq.march = null; sq.state = 'battle';
      const tile = this.tile(x, y);
      const ev = this.eventAt(x, y);
      const def = this.tileDefenseForce(tile, x, y);
      const atkForce = {
        unit: sq.unit, count: sq.count, level: sq.level, hero: sq.hero, gear: sq.gear,
        hp: sq.hp, name: `${YD.UNITS[sq.unit].name} 부대`,
        mods: this.combatMods(),
      };
      const defForce = {
        unit: def.unit, count: def.count, level: def.level, hero: def.hero || null, gear: def.gear || {},
        name: def.name, mods: this.combatMods(),
      };
      const tl = simulateBattle(atkForce, defForce);
      const E = ev ? (YD.EVENTS.find(e => e.id === ev.type) || {}) : null;
      const battle = {
        id: ++this.s.battleSeq, tl, t: 0, x, y,
        sq, tile, def, attacker: 'p', defender: tile.owner || 'neutral',
        kind: ev ? 'event' : 'player', event: ev || null,
        aName: atkForce.name, bName: defForce.name,
        aUnit: atkForce.unit, bUnit: defForce.unit,
        heroA: sq.hero || null, heroB: def.hero || null,
        colorA: '#3fc46a',
        colorB: ev ? (E.color || '#c9a7ff') : (this.ownerColor(tile.owner) || '#e8524a'),
        pSide: 'a', done: false, visible: true,
        mix: sq.joint || null,
      };
      if (sq.joint) sq.joint = null;
      this.s.activeBattle = battle;
      this.s.stats.battles++;
      this.emit('battle', battle);
      return battle;
    }

    finishBattle(battle) {
      if (battle.kind === 'ai') return this.finishAiBattle(battle);
      if (battle.kind === 'event') return this.finishEventBattle(battle);
      return this.finishPlayerBattle(battle);
    }

    finishPlayerBattle(battle) {
      const tl = battle.tl, sq = battle.sq, tile = battle.tile;
      const win = tl.winner === 'a';
      this.s.stats.wins += win ? 1 : 0;
      this.s.stats.losses += win ? 0 : 1;
      if (win) {
        const prevOwner = tile.owner;
        tile.owner = 'p';
        sq.hp = Math.max(this.hpPer(sq) * sq.count * 0.18, tl.a.hp);
        sq.x = battle.x; sq.y = battle.y;
        this.s.stats.cap++;
        this.pushLog(`점령 성공! ${this.ruinName(battle.x, battle.y) ? this.ruinName(battle.x, battle.y) + ' ' : ''}(${battle.x},${battle.y}) Lv.${tile.lv} · 잔존 ${sq.count}명`, 'win');
        if (tile.t === 'ruin' && prevOwner !== 'p') {
          this.s.stats.ruins++;
          const pool = YD.TREASURES.filter(t => t.source === 'ruin' && !this.s.treasuresOwned.includes(t.id));
          if (pool.length) this.addTreasure(pool[Math.floor(Math.random() * pool.length)].id);
        }
        if (tile.t === 'base' && prevOwner && prevOwner !== 'p') {
          const ai = this.s.ai.find(a => a.id === prevOwner);
          if (ai) {
            ai.alive = false;
            let n = 0;
            this.s.tiles.forEach((t, i) => { if (t.owner === ai.id) { t.owner = 'p'; n++; } });
            this.pushLog(`${ai.name} 본진 함락! 영지 ${n}칸을 흡수했습니다`, 'win');
          }
        }
      } else {
        sq.count = Math.max(1, Math.round(sq.count * 0.55));
        sq.hp = this.hpPer(sq) * sq.count * 0.45;
        const home = this.baseTile('p');
        sq.x = home.x; sq.y = home.y; sq.state = 'idle';
        this.pushLog(`공격 실패 — 병사 ${Math.round(sq.count / 0.55)}명 중 ${sq.count}명 생환, 본진 후퇴`, 'lose');
      }
      sq.state = 'idle';
      this.emit('capture', { win, x: battle.x, y: battle.y });
      this.emit('change');
      this.checkEnd();
    }

    /* --- 돌발 이벤트 공략 결과 --- */
    finishEventBattle(battle) {
      const tl = battle.tl, sq = battle.sq, ev = battle.event;
      const win = tl.winner === 'a';
      const E = ev ? (YD.EVENTS.find(e => e.id === ev.type) || {}) : {};
      this.s.stats.wins += win ? 1 : 0;
      this.s.stats.losses += win ? 0 : 1;
      if (win) {
        sq.hp = Math.max(this.hpPer(sq) * sq.count * 0.18, tl.a.hp);
        sq.x = battle.x; sq.y = battle.y;
        this.s.stats.events = (this.s.stats.events || 0) + 1;
        const gained = this.grantEventReward(ev);
        if (E.occupy) { battle.tile.owner = 'p'; this.s.stats.cap++; }
        this.pushLog(`🎲 ${E.name || '돌발 이벤트'} 클리어! (${battle.x},${battle.y})`, 'win');
        this.removeEvent(ev);
        this.emit('eventDone', { ev, type: ev && ev.type, gained, x: battle.x, y: battle.y, name: E.name });
      } else {
        sq.count = Math.max(1, Math.round(sq.count * 0.6));
        sq.hp = this.hpPer(sq) * sq.count * 0.5;
        const home = this.baseTile('p');
        sq.x = home.x; sq.y = home.y;
        this.pushLog(`🎲 ${E.name || '돌발 이벤트'} 공략 실패 — 본진 후퇴`, 'lose');
      }
      sq.state = 'idle';
      this.emit('change');
      this.checkEnd();
    }

    /* --- AI 행군 결산 --- */
    finishAiBattle(battle) {
      const tl = battle.tl, m = battle.march, tile = battle.tile;
      const ai = this.s.ai.find(a => a.id === m.ai);
      const win = tl.winner === 'a';
      const x = battle.x, y = battle.y;
      const prev = tile.owner;
      if (win) {
        if (!ai || !ai.alive) return;
        tile.owner = ai.id;
        if (tile.t === 'ruin') tile.rl = Math.max(tile.rl, 1);
        if (battle.sq) {
          battle.sq.count = Math.max(1, Math.round(battle.sq.count * 0.5));
          battle.sq.hp = this.hpPer(battle.sq) * battle.sq.count * 0.45;
          const home = this.baseTile('p');
          battle.sq.x = home.x; battle.sq.y = home.y; battle.sq.state = 'idle';
        }
        this.pushLog(`${ai.name}이(가) (${x},${y}) ${this.tileName(x, y)} 점령${prev === 'p' ? ' — 내 영지 상실!' : ''}`, prev === 'p' ? 'lose' : 'ai');
        if (tile.t === 'base' && prev && prev !== 'p') {
          const victim = this.s.ai.find(a => a.id === prev);
          if (victim) { victim.alive = false; this.pushLog(`${victim.name} 본진이 함락되었습니다`, 'ai'); }
        }
        ai.power = Math.max(6, ai.power * 0.92);
        this.emit('alarmClear', { x, y });
      } else {
        if (ai) ai.power = Math.max(6, ai.power * 0.70);
        if (battle.sq) {
          const maxHp = battle.sq.count * this.hpPer(battle.sq);
          battle.sq.hp = Math.max(1, Math.min(maxHp, tl.b.hp));
        }
        this.s.stats.defends = (this.s.stats.defends || 0) + 1;
        if (battle.defender === 'p') this.pushLog(`${ai ? ai.name : '적군'}의 행군을 격퇴했습니다! (${x},${y})`, 'win');
        else this.pushLog(`${ai ? ai.name : '적군'}의 행군이 (${x},${y})에서 막혔습니다`, 'ai');
        this.emit('defendWin', { x, y });
      }
      this.emit('change');
      this.checkEnd();
    }

    /* --- AI --- */
    aiOrigin(ai, x, y) {
      let best = { x: ai.x, y: ai.y }, bd = 999;
      this.s.tiles.forEach((t, i) => {
        if (t.owner !== ai.id) return;
        const tx = i % W, ty = Math.floor(i / W);
        const d = Math.abs(tx - x) + Math.abs(ty - y);
        if (d < bd) { bd = d; best = { x: tx, y: ty }; }
      });
      return best;
    }
    startAiMarch(ai, x, y, opts) {
      const s = this.s;
      if (!ai || !ai.alive) return null;
      opts = opts || {};
      const from = this.aiOrigin(ai, x, y);
      const dist = Math.abs(from.x - x) + Math.abs(from.y - y);
      const dur = opts.dur || clamp(4 + dist * 0.30 + Math.random() * 1.2, 4, 8);
      const m = {
        id: 'am' + (s.marchSeq++), ai: ai.id, from,
        to: { x, y }, t: 0, dur, color: ai.color, power: ai.power,
      };
      s.aiMarches.push(m);
      const tile = this.tile(x, y);
      const isPlayer = !!tile && tile.owner === 'p';
      const isRuin = !!tile && tile.t === 'ruin';
      if (isPlayer || isRuin) {
        this.pushLog(`⚠ ${ai.name} 군세가 (${x},${y}) ${this.tileName(x, y)} 방면으로 행군 중 — ${Math.round(dur)}초`, 'warn');
        this.emit('alarm', { aiId: ai.id, aiName: ai.name, color: ai.color, x, y, dur, march: m });
      } else {
        this.pushLog(`${ai.name} 군세가 (${x},${y})로 행군을 시작했습니다`, 'ai');
      }
      this.emit('change');
      return m;
    }
    resolveAiMarch(m) {
      const s = this.s;
      const ai = s.ai.find(a => a.id === m.ai);
      if (!ai || !ai.alive) return null;
      const tile = this.tile(m.to.x, m.to.y);
      if (!tile || tile.owner === ai.id) return null;
      const x = m.to.x, y = m.to.y;
      const stationed = this.s.squads.find(sq => sq.state === 'idle' && sq.x === x && sq.y === y && !sq.march && sq.count > 0);
      const unit = ai.unit || 'cavalry';
      const count = clamp(Math.round(5 + m.power * 0.35), 5, 36);
      const level = clamp(1 + Math.floor(m.power / 18), 1, 4);
      const atkForce = { unit, count, level, hero: null, gear: {}, name: `${ai.name} 군세`, mods: {} };
      const def = this.tileDefenseForce(tile, x, y);
      const defForce = {
        unit: def.unit, count: def.count, level: def.level, hero: def.hero || null,
        gear: def.gear || {}, hp: def.hp != null ? def.hp : null, name: def.name, mods: this.combatMods(),
      };
      const tl = simulateBattle(atkForce, defForce);
      const isPlayer = tile.owner === 'p';
      const battle = {
        id: ++s.battleSeq, tl, t: 0, x, y, tile, def,
        kind: 'ai', march: m, sq: stationed || null,
        attacker: ai.id, defender: tile.owner || 'neutral',
        aName: atkForce.name, bName: defForce.name,
        aUnit: atkForce.unit, bUnit: defForce.unit,
        heroA: null, heroB: def.hero || null,
        colorA: ai.color, colorB: '#3fc46a',
        pSide: isPlayer ? 'b' : 'a', event: null, done: false,
      };
      s.activeBattle = battle;
      s.stats.battles++;
      if (isPlayer) this.pushLog(`${ai.name} 군세가 (${x},${y}) ${this.tileName(x, y)} 공격!`, 'lose');
      this.emit('battle', battle);
      return battle;
    }

    aiTick(dt) {
      const s = this.s;
      if (!s.aiMarches) s.aiMarches = [];
      // 1) 진행 중인 행군 → 도착 시 실제 교전
      for (let i = s.aiMarches.length - 1; i >= 0; i--) {
        const m = s.aiMarches[i];
        if (s.activeBattle && !s.activeBattle.done) continue; // 전투 연출이 끝날 때까지 대기
        m.t += dt;
        if (m.t >= m.dur) { s.aiMarches.splice(i, 1); this.resolveAiMarch(m); }
      }

      // 2) 새 행군 결정
      s.ai.forEach(ai => {
        if (!ai.alive) return;
        ai.power += dt * 0.07;
        ai.next -= dt;
        if (ai.next > 0) return;
        const ownCount = s.tiles.filter(t => t.owner === ai.id).length;
        ai.next = Math.max(10, 15 + ownCount * 0.8 - ai.aggression * 5) + Math.random() * 5;
        if (s.aiMarches.some(m => m.ai === ai.id)) return; // 세력당 한 번에 하나
        const own = [];
        s.tiles.forEach((t, i) => { if (t.owner === ai.id) own.push(i); });
        if (!own.length) { ai.alive = false; return; }
        const cands = new Map();
        own.forEach(i => {
          const x = i % W, y = Math.floor(i / W);
          [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy]) => {
            const nx = x + dx, ny = y + dy;
            if (!inMap(nx, ny)) return;
            const j = idx(nx, ny), t = s.tiles[j];
            if (t.owner === ai.id) return;
            if (this.eventAt(nx, ny)) return;
            if (t.t === 'ruin' && !this.ruinsOpen()) return;
            const key = nx + ',' + ny;
            if (!cands.has(key)) cands.set(key, { x: nx, y: ny, t });
          });
        });
        const list = [...cands.values()];
        if (!list.length) return;
        list.sort((p, q) => {
          const sp = (p.t.t === 'ruin' ? 60 : 0) + p.t.lv * 4 + (p.t.owner === 'p' ? 8 + ai.aggression * 20 : 0) + Math.random() * 6;
          const sq2 = (q.t.t === 'ruin' ? 60 : 0) + q.t.lv * 4 + (q.t.owner === 'p' ? 8 + ai.aggression * 20 : 0) + Math.random() * 6;
          return sq2 - sp;
        });
        const pick = list[0];
        const def = this.tileDefenseForce(pick.t, pick.x, pick.y);
        const U = YD.UNITS[def.unit];
        const defPower = def.count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (def.level - 1) * 0.1);
        const myPower = ai.power * 22;
        const isPlayerTile = pick.t.owner === 'p';
        const isBase = pick.t.t === 'base';
        const need = isBase ? 3.4 : (isPlayerTile ? 1.25 : 1.1);
        if (myPower < defPower * need) {
          const raid = isPlayerTile && !isBase && myPower > defPower * 0.5 && Math.random() < 0.18;
          if (!raid) {
            if (isPlayerTile && myPower > defPower * 0.7) {
              this.pushLog(`${ai.name}이(가) (${pick.x},${pick.y})를 노리고 있습니다`, 'warn');
            }
            return;
          }
        }
        if (isPlayerTile && Math.random() > (isBase ? 0.35 : 0.7)) return;
        this.startAiMarch(ai, pick.x, pick.y);
        ai.power = Math.max(6, ai.power * 0.97);
      });

      // 3) AI 유적 증축
      if (Math.floor(this.s.clock * 10) % 40 === 0) {
        s.tiles.forEach(t => {
          if (t.t === 'ruin' && t.owner && t.owner !== 'p' && t.rl < 10) {
            const ai = s.ai.find(a => a.id === t.owner);
            if (ai && ai.alive && ai.power > 25) { t.rl++; }
          }
        });
      }
    }

    /* --- 종료 판정 --- */
    checkEnd() {
      if (this.s.over) return;
      const s = this.s;
      const myRuins = s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin');
      if (myRuins.some(t => t.rl >= YD.RUIN_MAX)) { this.endGame(true, '유적 Lv.10 달성 — 천하의 주인이 되었습니다'); return; }
      if (myRuins.length >= 3) { this.endGame(true, '유적 3개 동시 점령 — 천하 통일!'); return; }
      if (s.ai.every(a => !a.alive)) { this.endGame(true, '모든 적 본진을 함락했습니다!'); return; }
      const base = s.tiles.find(t => t.t === 'base' && t.owner === 'p');
      if (!base) { this.endGame(false, '신야 본진이 함락되었습니다'); return; }
      if (s.clock >= YD.SEASON_SEC * YD.SEASONS.length) {
        const r = this.ranking();
        const win = r[0].id === 'p';
        this.endGame(win, win ? '겨울 결산 — 세력 포인트 1위!' : `겨울 결산 — ${r[0].name} 1위`);
      }
    }
    endGame(win, why) {
      if (this.s.over) return;
      const rank = this.ranking();
      this.s.over = { win, why, rank, merit: null };
      this.s.paused = true;
      this.pushLog(win ? `승리! ${why}` : `패배 — ${why}`, win ? 'win' : 'lose');
      this.awardMerits();
      this.emit('over', this.s.over);
      this.save(true);
    }
    awardMerits() {
      if (!global.YJMeta || !this.s.over || this.s.over.merit) return null;
      const r = global.YJMeta.award(this);
      if (r) {
        this.s.over.merit = r;
        this.pushLog(`🏆 공적 +${r.total} 획득 (누적 ${r.merits})`, 'hero');
      }
      return r;
    }

    /* --- 유적 증축 --- */
    canUpgradeRuin(x, y) {
      const t = this.tile(x, y);
      if (!t || t.t !== 'ruin') return { ok: false, why: '유적이 아닙니다' };
      if (t.owner !== 'p') return { ok: false, why: '내 유적만 증축할 수 있습니다' };
      if (t.rl >= YD.RUIN_MAX) return { ok: false, why: '최대 레벨' };
      const cost = YD.RUIN_UP_COST(t.rl);
      const lack = this.lackOf(cost);
      if (lack) return { ok: false, why: lack };
      return { ok: true, cost, time: YD.RUIN_UP_TIME(t.rl) };
    }
    upgradeRuin(x, y) {
      const c = this.canUpgradeRuin(x, y);
      if (!c.ok) { this.emit('deny', c.why); return false; }
      const t = this.tile(x, y);
      if (t.ruinUp) { this.emit('deny', '증축 중입니다'); return false; }
      this.pay(c.cost);
      t.ruinUp = { t: 0, dur: c.time };
      this.pushLog(`유적 (${x},${y}) Lv.${t.rl + 1} 증축 시작`, 'build');
      this.emit('change');
      return true;
    }

    /* --- 로그 --- */
    pushLog(text, cls) {
      if (!this.s) return;
      this.s.log.push({ t: this.s.clock, text, cls: cls || 'sys' });
      if (this.s.log.length > 120) this.s.log.shift();
      this.emit('log', this.s.log[this.s.log.length - 1]);
    }

    /* --- 틱 --- */
    tick(realDt) {
      const s = this.s; if (!s || !s.started || s.over) return;
      if (s.paused) return;
      const dt = realDt * s.speed;
      s.clock += dt;

      // 자원
      const pr = this.production();
      Object.keys(pr).forEach(k => { s.res[k] = (s.res[k] || 0) + pr[k] * dt; });

      // 건물 증축
      Object.keys(s.buildings).forEach(k => {
        const b = s.buildings[k];
        if (b.up) {
          b.up.t += dt;
          if (b.up.t >= b.up.dur) { b.lv = b.up.to; b.up = null; this.pushLog(`${YD.BUILDINGS[k].name} Lv.${b.lv} 완성`, 'build'); this.emit('change'); }
        }
      });
      // 유적 증축
      s.tiles.forEach(t => {
        if (t.ruinUp) {
          t.ruinUp.t += dt;
          if (t.ruinUp.t >= t.ruinUp.dur) { t.rl++; t.ruinUp = null; this.pushLog(`유적 Lv.${t.rl} 증축 완료`, 'build'); this.checkEnd(); this.emit('change'); }
        }
      });

      // 대기 중 체력 회복
      s.squads.forEach(sq => {
        const maxHp = sq.count * this.hpPer(sq);
        if (sq.hp != null && sq.hp < maxHp && sq.state === 'idle' && !sq.march) {
          sq.hp = Math.min(maxHp, sq.hp + maxHp * 0.025 * dt);
          if (sq.hp >= maxHp - 0.5) sq.hp = null;
        }
      });

      // 행군 (공격 · 방어 주둔)
      s.squads.forEach(sq => {
        if (!sq.march) return;
        sq.march.t += dt;
        if (sq.march.t < sq.march.dur) return;
        if (sq.march.defend) {
          const m = sq.march;
          sq.march = null; sq.state = 'idle';
          const dtile = this.tile(m.to.x, m.to.y);
          if (!dtile || dtile.owner !== 'p') {
            const home0 = this.baseTile('p');
            sq.x = home0.x; sq.y = home0.y;
            this.pushLog(`${YD.UNITS[sq.unit].name} 부대가 도착 전에 땅을 잃어 본진으로 복귀했습니다`, 'lose');
          } else {
            sq.x = m.to.x; sq.y = m.to.y;
            this.pushLog(`${YD.UNITS[sq.unit].icon} ${YD.UNITS[sq.unit].name} 부대가 (${sq.x},${sq.y})에 방어 주둔했습니다`, 'army');
          }
          this.emit('change');
        } else this.resolveArrival(sq);
      });

      // 전투 재생
      if (s.activeBattle && !s.activeBattle.done) {
        const b = s.activeBattle;
        b.t += dt;
        if (b.t >= b.tl.dur) {
          b.done = true;
          b.t = b.tl.dur;
          this.finishBattle(b);
        }
      }

      // 계절 전환
      const si = this.seasonIdx();
      if (this._seasonIdx == null) this._seasonIdx = si;
      if (si !== this._seasonIdx) {
        this._seasonIdx = si;
        const sn = YD.SEASONS[si];
        this.pushLog(`${sn.icon} ${sn.name}이(가) 시작되었습니다 — ${sn.desc}`, 'warn');
        this.emit('season', sn);
      }

      // AI
      this.aiTick(dt);

      // 돌발 이벤트 (생성 · 소멸)
      this.eventTick(dt);

      // 업적 · 승리 판정 (1초 간격)
      if (!this._lastSec || s.clock - this._lastSec >= 1) {
        this._lastSec = s.clock;
        this.checkAchievements();
        this.checkEnd();
        this.emit('tick', { clock: s.clock });
      }

      // 자동 저장
      this._saveAcc = (this._saveAcc || 0) + realDt;
      if (this._saveAcc >= 2.5) { this._saveAcc = 0; this.save(); }
    }

    /* --- 저장/불러오기 --- */
    snapshot() {
      const s = this.s;
      return {
        v: s.v, seed: s.seed, clock: s.clock, speed: s.speed, started: s.started,
        over: s.over ? { win: s.over.win, why: s.over.why, merit: s.over.merit || null } : null,
        res: s.res,
        tiles: s.tiles.map(t => [t.t, t.lv, t.owner, t.rl || 0]),
        buildings: s.buildings, forts: s.forts,
        squads: s.squads.filter(sq => !sq.march || true).map(sq => ({
          id: sq.id, unit: sq.unit, count: sq.count, level: sq.level, x: sq.x, y: sq.y,
          hp: sq.hp, hero: sq.hero, gear: sq.gear, state: sq.state,
          march: sq.march ? { from: sq.march.from, to: sq.march.to, t: Math.min(sq.march.t, sq.march.dur), dur: sq.march.dur, defend: !!sq.march.defend } : null,
        })),
        squadSeq: s.squadSeq,
        heroPool: s.heroPool, heroesOwned: s.heroesOwned,
        treasuresOwned: s.treasuresOwned, treasuresActive: s.treasuresActive,
        ai: s.ai, log: s.log.slice(-40), stats: s.stats, achievements: s.achievements,
        events: (s.events || []).map(e => ({ id: e.id, type: e.type, x: e.x, y: e.y, born: e.born, life: e.life })),
        nextEvent: s.nextEvent, eventSeq: s.eventSeq,
        aiMarches: (s.aiMarches || []).map(m => ({ id: m.id, ai: m.ai, from: m.from, to: m.to, t: Math.min(m.t, m.dur), dur: m.dur, color: m.color, power: m.power })),
        marchSeq: s.marchSeq, perks: s.perks,
      };
    }
    save(silent) {
      if (!this.s || !this.s.started) return;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.snapshot()));
        if (!silent) this.emit('saved');
      } catch (e) { /* 저장 공간 부족 등 무시 */ }
    }
    hasSave() {
      try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
    }
    saveInfo() {
      try {
        const d = JSON.parse(localStorage.getItem(SAVE_KEY));
        if (!d) return null;
        const season = YD.SEASONS[Math.min(3, Math.floor(d.clock / YD.SEASON_SEC))];
        return { clock: d.clock, season, tiles: d.tiles.length, squads: d.squads.length };
      } catch (e) { return null; }
    }
    load() {
      let d;
      try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
      if (!d || d.v !== 1) return false;
      const tiles = d.tiles.map(a => ({ t: a[0], lv: a[1], owner: a[2], rl: a[3] || 0 }));
      this.s = {
        v: 1, seed: d.seed, clock: d.clock, speed: d.speed || 1, paused: false, started: true,
        over: d.over || null, res: d.res, tiles,
        buildings: d.buildings, forts: d.forts || [],
        squads: d.squads.map(sq => Object.assign({}, sq, { state: sq.march ? 'march' : 'idle' })),
        squadSeq: d.squadSeq, heroPool: d.heroPool, heroesOwned: d.heroesOwned,
        treasuresOwned: d.treasuresOwned || [], treasuresActive: d.treasuresActive || [],
        ai: d.ai, log: d.log || [], stats: d.stats || { cap: 0, wins: 0, losses: 0, battles: 0, ruins: 0, defends: 0, events: 0 },
        achievements: d.achievements || [], activeBattle: null, battleSeq: 0,
        events: (d.events || []).map(e => Object.assign({}, e)),
        nextEvent: d.nextEvent == null ? 40 : d.nextEvent, eventSeq: d.eventSeq || 1,
        aiMarches: (d.aiMarches || []).map(m => Object.assign({}, m)),
        marchSeq: d.marchSeq || 1, perks: d.perks || this.perkLevels(),
      };
      if (this.s.over) this.s.paused = true;
      this.emit('loaded');
      return true;
    }
    wipeSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

    /* --- UI 보조 --- */
    squadAt(x, y) {
      return this.s.squads.find(sq => sq.state === 'idle' && sq.x === x && sq.y === y && !sq.march);
    }
    tileSummary(x, y) {
      const t = this.tile(x, y);
      if (!t) return null;
      const tt = YD.TILE_TYPES[t.t];
      const ownerName = this.factionName(t.owner);
      const def = this.tileDefenseForce(t, x, y);
      return {
        x, y, tile: t, type: tt, ownerName, owner: t.owner,
        title: this.tileName(x, y),
        def: { unit: def.unit, unitName: YD.UNITS[def.unit].name, count: def.count, level: def.level, name: def.name },
        station: this.s.squads.find(sq => sq.x === x && sq.y === y && sq.state === 'idle' && !sq.march) || null,
      };
    }
  }

  Game.W = W; Game.H = H;
  Game.simulate = simulateBattle;
  Game.SAVE_KEY = SAVE_KEY;
  global.YJEngine = Game;
  global.YJUtils = { fmtTime, mulberry32, clamp };
})(window);
