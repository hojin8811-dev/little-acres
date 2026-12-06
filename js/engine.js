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
    if (force.mods && force.mods.bowMult && force.unit === 'bow') { d.atkPer *= force.mods.bowMult; d.bowMult = force.mods.bowMult; }
    if (force.mods && force.mods.regen) d.regen += force.mods.regen;
    d.maxHp = Math.max(1, Math.round(d.count * d.hpPer));
    d.hp = force.hp != null ? clamp(force.hp, 1, d.maxHp) : d.maxHp;
    d.rage = 18; d.shield = null; d.weaken = null;
    d.baseAtk = d.atkPer;
    d.side = side;
    return d;
  }

  function stateOf(s) {
    return {
      hp: s.hp, rage: s.rage,
      shield: s.shield ? { value: s.shield.value, until: s.shield.until } : null,
      guard: s.guard ? { value: s.guard.value, until: s.guard.until } : null,
      weaken: s.weaken ? { value: s.weaken.value, until: s.weaken.until } : null,
      armorBreak: s.armorBreak ? { value: s.armorBreak.value, until: s.armorBreak.until } : null,
      buff: s.buff ? { type: s.buff.type, until: s.buff.until, atk: s.buff.atk, spd: s.buff.spd } : null,
      burn: s.burn ? { until: s.burn.until, dps: s.burn.dps } : null,
    };
  }
  function restoreState(s, st) {
    if (!st) return;
    if (st.hp != null) s.hp = st.hp;
    if (st.rage != null) s.rage = st.rage;
    s.shield = st.shield || null; s.guard = st.guard || null; s.weaken = st.weaken || null;
    s.armorBreak = st.armorBreak || null;
    s.buff = st.buff || null; s.burn = st.burn || null;
  }

  /* v4 — 전투 시뮬레이션
   * opts.until     : 이 시간까지만 진행(현재 상태 캡처용)
   * opts.t0/carry  : 중간부터 재개(군주 책략이 전세를 바꿀 때)
   * opts.commands  : [{id,t,side}] 시각별 책략 — 재시뮬레이션 재현용
   * opts.strategy  : {id,side} t0에서 발동
   * opts.frames/events/log/skills : 병합용 기존 조각
   */
  function simulateBattle(A, B, opts) {
    opts = opts || {};
    const a = derive(A, 'a'), b = derive(B, 'b');
    const dt = 0.1, MAXT = 18;
    const frames = (opts.frames || []).slice();
    const log = (opts.log || []).slice(), events = (opts.events || []).slice(), skills = (opts.skills || []).slice();
    let t = opts.t0 || 0;
    if (opts.carry) { restoreState(a, opts.carry.a); restoreState(b, opts.carry.b); }
    if (!frames.length) frames.push({ t: 0, ah: a.hp, bh: b.hp, ar: a.rage, br: b.rage });
    // 병종 상성 태그 (최초 시뮬레이션에서만)
    if (!opts.carry && !opts.noTags) {
      const tagSide = (me, foe, side) => {
        const U = YD.UNITS[me.unit] || {}, F = YD.UNITS[foe.unit] || {};
        const nm = U.name || '아군', fnm = F.name || '적';
        if (U.bonus && U.bonus[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'bonus', side, text: `${nm} → ${fnm} 특효 +${Math.round(U.bonus[foe.unit] * 100)}%` });
        if (U.weak && U.weak[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'weak', side, text: `${nm} ← ${fnm} 취약 +${Math.round(U.weak[foe.unit] * 100)}%` });
        if (U.resist && U.resist[foe.unit]) events.push({ t: 0.25, type: 'counter', kind: 'resist', side, text: `${nm} 방어 — ${fnm} 피해 -${Math.round(U.resist[foe.unit] * 100)}%` });
      };
      tagSide(a, b, 'a'); tagSide(b, a, 'b');
    }
    const lines = log;
    const counter = (me, foe) => {
      let m = 1 + (me.bonus[foe.unit] || 0) + (me.bonusFlat || 0);
      if (me.weak[foe.unit]) m *= 1 - me.weak[foe.unit];
      return m;
    };
    const reduce = s => Math.min(0.85, s.dmgReduce + (s.shield && s.shield.until > t ? s.shield.value : 0) + (s.guard && s.guard.until > t ? s.guard.value : 0));
    const dpsOf = s => {
      const live = Math.max(0, Math.ceil(s.hp / s.hpPer));
      let mul = 1;
      if (s.weaken && s.weaken.until > t) mul *= 1 - s.weaken.value;
      const bf = (s.buff && s.buff.until > t) ? s.buff : null;
      const atk = s.atkPer * (bf && bf.atk ? bf.atk : 1);
      const iv = s.atkInterval * (bf && bf.spd ? bf.spd : 1);
      return (live * atk / iv) * mul + s.flatDmg;
    };
    const applyDmg = (foe, dmg, atkUnit) => {
      const r = reduce(foe);
      const resist = Math.min(0.6, (foe.resist && atkUnit && foe.resist[atkUnit]) || 0);
      const ab = foe.armorBreak && foe.armorBreak.until > t ? (1 - foe.armorBreak.value) : 1;
      const final = dmg * (1 - r) * (1 - (foe.def || 0) * ab) * (1 - resist);
      foe.hp = Math.max(0, foe.hp - final);
      return final;
    };
    const sides = { a, b };
    const foeOf = side => sides[side === 'a' ? 'b' : 'a'];
    /* v5 — 책략 효과를 효과 키 단위로 조합한다 (공용 3종 + 세력 전용 5종) */
    const applyStrategy = (side, id, at) => {
      const S = YD.STRATEGIES.find(x => x.id === id) || YD.STRATEGIES[0];
      const me = sides[side], foe = foeOf(side);
      if (!me || !foe || me.hp <= 0) return;
      const wind = 1 + (opts.wind ? 0.25 : 0);
      /* v7 — 유적 '강동의 궁진'을 가진 쪽은 화공·연소 피해가 커진다 */
      const sBonus = 1 + ((opts.strategyBonus && opts.strategyBonus[side]) || 0);
      const who = side === (opts.playerSide || 'a') ? '군주 책략' : '적 장수 책략';
      const notes = [];
      const say = () => {
        const txt = `${who} · ${S.name}!${notes.length ? ' ' + notes.join(' · ') : ''}`;
        lines.push({ t: at, text: txt, strategy: true });
        events.push({ t: at, type: 'strategy', side, id: S.id, name: S.name, text: txt });
      };
      if (S.damage) {
        const dmg = foe.maxHp * S.damage * wind * (S.burn ? sBonus : 1);
        foe.hp = Math.max(0, foe.hp - dmg);
        notes.push(`적 전체 ${S.burn ? '화염 ' : ''}${Math.round(dmg)} 피해${opts.wind && S.burn ? ' (강풍 +25%)' : ''}${S.burn && sBonus > 1 ? ` (유적 +${Math.round((sBonus - 1) * 100)}%)` : ''}`);
      }
      if (S.burn) {
        foe.burn = { until: at + (S.duration || 4), dps: foe.maxHp * S.burn * wind * sBonus };
        notes.push(`${S.duration || 4}초 연소`);
      }
      if (S.atk || S.spd) {
        me.buff = { type: S.id, until: at + (S.duration || 4), atk: S.atk || 1, spd: S.spd || 1 };
        notes.push(`공격력 +${Math.round(((S.atk || 1) - 1) * 100)}%` + (S.spd && S.spd < 1 ? ` · 공속 +${Math.round((1 - S.spd) * 100)}%` : ''));
      }
      if (S.armorBreak) {
        foe.armorBreak = { value: S.armorBreak, until: at + (S.duration || 4) };
        notes.push(`적 방어 ${Math.round(S.armorBreak * 100)}% 무시`);
      }
      if (S.weaken) {
        foe.weaken = { value: S.weaken, until: at + (S.duration || 4) };
        notes.push(`적 공격 -${Math.round(S.weaken * 100)}%`);
      }
      if (S.heal) {
        const before = me.hp;
        me.hp = Math.min(me.maxHp, me.hp + me.maxHp * S.heal);
        const healed = Math.round(me.hp - before);
        if (healed >= 1) notes.push(`전열 체력 +${healed}`);
      }
      if (S.shield) {
        me.shield = { value: S.shield, until: at + (S.duration || 4) };
        notes.push(`받는 피해 -${Math.round(S.shield * 100)}%`);
      }
      if (S.dmgReduce) {
        me.guard = { value: S.dmgReduce, until: at + (S.duration || 4) };
        notes.push(`받는 피해 -${Math.round(S.dmgReduce * 100)}%`);
      }
      if (S.rage) {
        me.rage = Math.min(100, me.rage + S.rage);
        notes.push(`분노 +${S.rage}`);
      }
      say();
    };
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
    };

    // 예약된 책략(과거 발동분) 재현 + 이번 발동
    const cmds = (opts.commands || []).map(c => Object.assign({}, c, { done: false }));
    if (opts.strategy && opts.strategy.id) {
      applyStrategy(opts.strategy.side || 'a', opts.strategy.id, t);
    }
    const stopAt = opts.until != null ? Math.min(MAXT, opts.until) : MAXT;
    let lastLog = -(opts.carry ? 9 : 9);
    while (t < stopAt - 1e-9 && a.hp > 0 && b.hp > 0) {
      t += dt;
      for (const c of cmds) {
        if (!c.done && c.t <= t + 1e-9 && c.t >= (opts.t0 || 0) - 1e-9) { c.done = true; applyStrategy(c.side || 'a', c.id, c.t); }
      }
      if (a.burn && a.burn.until > t) a.hp = Math.max(0, a.hp - a.burn.dps * dt);
      if (b.burn && b.burn.until > t) b.hp = Math.max(0, b.hp - b.burn.dps * dt);
      if (a.hp <= 0 || b.hp <= 0) { frames.push({ t: +t.toFixed(1), ah: Math.round(a.hp), bh: Math.round(b.hp), ar: Math.round(a.rage), br: Math.round(b.rage) }); break; }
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
      if (aReady && b.hp > 0) a.rage = Math.min(100, a.rage + dt * (9 + (a.rageSpeed - 1) * 9));
      if (bReady && a.hp > 0) b.rage = Math.min(100, b.rage + dt * (9 + (b.rageSpeed - 1) * 9));
      if (fA) a.rage = Math.min(100, a.rage + dt * 6 * a.rageSpeed);
      if (fB) b.rage = Math.min(100, b.rage + dt * 6 * b.rageSpeed);
      if (a.rage >= 100 && b.hp > 0) runSkill(a, b);
      if (b.rage >= 100 && a.hp > 0) runSkill(b, a);
      if (t - lastLog >= 1.6) {
        lastLog = t;
        lines.push({ t, text: `${a.name} ${Math.max(0, Math.ceil(a.hp / a.hpPer))}명 · ${b.name} ${Math.max(0, Math.ceil(b.hp / b.hpPer))}명` });
      }
      frames.push({ t: +t.toFixed(1), ah: Math.round(a.hp), bh: Math.round(b.hp), ar: Math.round(a.rage), br: Math.round(b.rage) });
    }
    const aRatio = a.hp / a.maxHp, bRatio = b.hp / b.maxHp;
    let winner;
    if (a.hp <= 0 && b.hp <= 0) winner = aRatio >= bRatio ? 'a' : 'b';
    else if (a.hp <= 0) winner = 'b';
    else if (b.hp <= 0) winner = 'a';
    else winner = aRatio >= bRatio ? 'a' : 'b';
    const finished = a.hp <= 0 || b.hp <= 0 || t >= MAXT - 1e-6;
    if (finished) {
      if (t >= MAXT - 1e-6 && a.hp > 0 && b.hp > 0) lines.push({ t, text: '시간 초과 — 잔존 병력이 많은 쪽 승리' });
      lines.push({ t, text: winner === 'a' ? `${a.name} 승리!` : `${b.name} 승리!` });
    }
    return {
      dur: t, frames, log: lines, events,
      a: { hp: a.hp, maxHp: a.maxHp, ratio: aRatio, live: Math.ceil(a.hp / a.hpPer), count: a.count, hpPer: a.hpPer, unit: a.unit, name: a.name, icon: a.icon, color: a.color },
      b: { hp: b.hp, maxHp: b.maxHp, ratio: bRatio, live: Math.ceil(b.hp / b.hpPer), count: b.count, hpPer: b.hpPer, unit: b.unit, name: b.name, icon: b.icon, color: b.color },
      winner, skills, finished,
      strategies: (opts.strategies || []).slice(),
      state: { t, a: stateOf(a), b: stateOf(b) },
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
    /* v8 · opts { unit, hero } — 타이틀에서 고른 1부대 병종·시작 영웅. 생략하면 기존과 같다. */
    newGame(seed, factionId, opts) {
      opts = opts || {};
      seed = seed || (Date.now() % 1000000);
      // 새 판은 이전 판의 틱 상태를 물려받지 않는다 (계절 인덱스·판정 타이머·지휘관 캐시)
      this._cm = null; this._seasonIdx = null; this._lastSec = 0; this._saveAcc = 0;
      const rnd = mulberry32(seed);
      const pf = YD.FACTIONS.find(f => f.id === factionId) || YD.FACTIONS.find(f => f.player) || YD.FACTIONS[0];
      const tiles = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        tiles.push({ t: 'plain', lv: 1, owner: null, rl: 0 });
      }
      const bases = YD.FACTIONS.map(f => {
        const lord = YD.LORDS[f.lord] || {};
        return {
          id: f.id === pf.id ? 'p' : (f.id === 'p' ? 'shu' : f.id), key: f.id, factionId: f.id, faction: f.faction, lordId: f.lord, lord: lord.name || '', emblem: f.emblem,
          name: `${f.faction} · ${f.place}`, place: f.place, color: f.color, x: f.x, y: f.y,
          aggression: f.aggression, officers: (f.officers || []).slice(), startHero: f.startHero || null,
          player: f.id === pf.id,
        };
      });
      const myBase = bases.find(b => b.player) || bases[0];
      // 유적 (낙양 · 허창 · 성도 · 건업 · 적벽)
      const ruins = YD.RUIN_SITES.map(r => [r.x, r.y]);
      YD.RUIN_SITES.forEach(r => { const tl = tiles[idx(r.x, r.y)]; tl.t = 'ruin'; tl.rl = r.rl || 1; tl.lv = 4; tl.spot = r.name; });
      // v6 · 지형 블롭 — 지도를 3×3 구역으로 나누고 구역마다 둔전/산림/철광을 하나씩.
      //   예전처럼 중심을 무작위로 뿌리면 한 구역에 몰리고 다른 구역은 황무지가 되어,
      //   어느 세력이 어느 쪽으로 뻗느냐에 따라 자원 수급이 몇 배씩 갈렸다.
      const SECT = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]];
      const SECT_TYPES = ['farm', 'forest', 'mine', 'forest', 'farm', 'mine', 'mine', 'farm', 'forest'];
      for (let i = SECT_TYPES.length - 1; i > 0; i--) {   // 시드마다 배치는 달라도 구성은 같게
        const j = Math.floor(rnd() * (i + 1));
        const t0 = SECT_TYPES[i]; SECT_TYPES[i] = SECT_TYPES[j]; SECT_TYPES[j] = t0;
      }
      const S = Math.floor(W / 3);                        // 구역 크기(21 → 7)
      SECT.forEach(([sx, sy], si) => {
        const type = SECT_TYPES[si];
        const n = 8 + Math.floor(rnd() * 2);
        let cx = sx * S + 1 + Math.floor(rnd() * (S - 2));
        let cy = sy * S + 1 + Math.floor(rnd() * (S - 2));
        for (let i = 0; i < n * 7; i++) {
          const px = clamp(cx, 0, W - 1), py = clamp(cy, 0, H - 1);
          const tl = tiles[idx(px, py)];
          if (tl.t === 'plain' && !ruins.some(r => r[0] === px && r[1] === py)) tl.t = type;
          cx += Math.round(rnd() * 2 - 1); cy += Math.round(rnd() * 2 - 1);
          cx = clamp(cx, sx * S - 1, sx * S + S); cy = clamp(cy, sy * S - 1, sy * S + S);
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
      // v4 · 계절 지형 — 하천(가로)과 협곡(중앙 서쪽). 겨울에 얼어 빙판길이 된다.
      const riverTiles = [];
      for (let x = 5; x <= 17; x++) {
        const y = x <= 6 ? 7 : x <= 13 ? 8 : 7;
        riverTiles.push([x, y]);
      }
      riverTiles.forEach(([x, y]) => {
        const tl = tiles[idx(x, y)];
        if (!tl || tl.t === 'ruin' || tl.t === 'base' || tl.owner) return;
        tl.t = 'river'; tl.lv = 1; tl.rl = 0;
      });
      // v5 · 여울(나루) — 북방 세력도 초반에 강을 건널 수 있는 상시 통로
      (YD.FORDS || []).forEach(([x, y]) => {
        const tl = tiles[idx(x, y)];
        if (!tl || tl.t !== 'river') return;
        tl.t = 'ford'; tl.lv = 1; tl.rl = 0;
      });
      [[4, 7], [5, 7], [4, 8], [5, 8], [6, 8]].forEach(([x, y]) => {
        const tl = tiles[idx(x, y)];
        if (!tl || tl.t === 'ruin' || tl.t === 'base' || tl.owner) return;
        tl.t = 'gorge'; tl.lv = 1; tl.rl = 0;
      });
      // v6 · 고향 땅 — 본진 주변 2칸 링에 세력마다 같은 구성(HOME_TERRAIN)을 깔아
      //   시작 자원 수급을 맞춘다. 링의 시작점만 세력마다 돌려 지도가 도장 찍은 듯 보이지 않게.
      const HOME_RING = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
        [2, 0], [0, 2], [-2, 0], [0, -2], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]];
      bases.forEach((b, bi) => {
        const rot = (bi * 5) % HOME_RING.length;
        const ring = HOME_RING.slice(rot).concat(HOME_RING.slice(0, rot));
        const free = ring.filter(([dx, dy]) => {
          const x = b.x + dx, y = b.y + dy;
          if (!inMap(x, y)) return false;
          const tl = tiles[idx(x, y)];
          return tl.t === 'plain' && !tl.owner;
        });
        (YD.HOME_TERRAIN || ['farm', 'forest', 'mine']).forEach((type, i) => {
          const pos = free[i];
          if (!pos) return;
          tiles[idx(b.x + pos[0], b.y + pos[1])].t = type;
        });
      });
      // 본진 배치 + 주변 5칸 소유
      bases.forEach(b => {
        const tl = tiles[idx(b.x, b.y)];
        tl.t = 'base'; tl.lv = 1; tl.owner = b.id;
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy]) => {
          const n = tiles[idx(b.x+dx, b.y+dy)];
          if (!n || n.t === 'ruin' || n.t === 'base' || n.t === 'river' || n.t === 'gorge' || n.owner) return;
          n.owner = b.id;
        });
      });
      const perks = this.perkLevels();
      const res0 = Object.assign({}, YD.START_RES || { food: 200, wood: 200, iron: 120, scroll: 16 });
      const rmul = (1 + 0.2 * (perks.start_res || 0)) * (1 + ((pf.bonus && pf.bonus.startRes) || 0));
      Object.keys(res0).forEach(k => { res0[k] = Math.round(res0[k] * rmul); });
      const metaNow = global.YJMeta ? global.YJMeta.read() : null;
      const fkey0 = (pf.bonus && pf.bonus.id) || pf.id;
      /* v9 — 시작 영웅은 그 세력의 레어 8명 중 1명. (특전 '명장 지참'만 같은 세력이면 예외) */
      const rarePool = YD.startHeroes(fkey0).map(h => h.id);
      const perkStarter = metaNow && (metaNow.perks.starter_hero || 0) > 0 && metaNow.starterHero
        && YD.heroesOf(fkey0).some(h => h.id === metaNow.starterHero) ? metaNow.starterHero : null;
      const pickHero = opts.hero && rarePool.includes(opts.hero) ? opts.hero : null;
      const startHero = pickHero || perkStarter || (rarePool.includes(pf.startHero) ? pf.startHero : (rarePool[0] || null));
      /* v8 · 1부대 병종 — 방패병이 기본. 영웅 적성과 달라도 그대로 쓴다(대장간도 이 병종 기준). */
      const startUnit = opts.unit && YD.UNITS[opts.unit] ? opts.unit : 'shield';
      const strat0 = (YD.strategyForFaction((pf.bonus && pf.bonus.id) || pf.id) || YD.STRATEGIES[0]).id;
      /* v9 — 모집 풀은 같은 세력 SR/LR 16명. 다 모으면 다른 세력 SR/LR로 넓힌다. */
      let heroPool0 = YD.gachaHeroes(fkey0).map(h => h.id).filter(id => id !== startHero);
      if (startHero && global.YJMeta) global.YJMeta.collect('heroes', startHero);
      this.s = {
        v: 1, seed, factionId: pf.id, clock: 0, speed: 1, paused: false, started: true, over: null,
        player: {
          id: pf.id, faction: pf.faction, lordId: pf.lord, lord: (YD.LORDS[pf.lord] || {}).name || '',
          place: pf.place, color: pf.color, emblem: pf.emblem, motto: pf.motto || '',
          startHero, startUnit,
        },
        res: res0,
        tiles,
        buildings: { capital: { lv: 1, up: null }, barracks: { lv: 1, up: null }, smithy: { lv: 1, up: null } },
        forts: [],
        squads: [{
          id: 'sq1', unit: startUnit, count: 12, level: 1, x: myBase.x, y: myBase.y,
          hp: null, hero: startHero, gear: {}, march: null, state: 'idle', auto: false,
        }],
        squadSeq: 2,
        heroPool: heroPool0,
        heroesOwned: startHero ? [startHero] : [],
        treasuresOwned: [], treasuresActive: [],
        ai: bases.filter(b => !b.player).map((b, i) => ({
          id: b.id, factionId: b.factionId, faction: b.faction, lord: b.lord, emblem: b.emblem, place: b.place,
          name: b.name, color: b.color, x: b.x, y: b.y, officers: b.officers,
          power: ((YD.AI && YD.AI.startPower) || 6), next: ((YD.AI && YD.AI.startPower) || 6) + i * ((YD.AI && YD.AI.startGap) || 1.5), alive: true, aggression: b.aggression || 0.4,
          unit: ['cavalry', 'bow', 'spear', 'cavalry'][i % 4],
        })),
        events: [], eventSeq: 1, nextEvent: 38,
        aiMarches: [], marchSeq: 1,
        perks,
        log: [], stats: { cap: 0, wins: 0, losses: 0, battles: 0, ruins: 0, defends: 0, events: 0, captures: 0 },
        achievements: [], activeBattle: null, battleSeq: 0,
        strategy: strat0, autoStrategy: true, quietBattle: true, pendingCapture: null,
        autoRefill: true, captureBonus: 0,
        pointsTick: 0,
      };
      this.pushLog(`${pf.emblem || ''} ${pf.faction} · ${pf.place}에서 춘(봄)이 시작되었습니다. 인접한 땅부터 점령하세요.`, 'sys');
      this.emit('new');
      this.save(true);
      return this.s;
    }
    /* --- 상태 접근 --- */
    tile(x, y) { return inMap(x, y) ? this.s.tiles[idx(x, y)] : null; }
    season() { return YD.SEASONS[Math.min(YD.SEASONS.length - 1, Math.floor(this.s.clock / YD.SEASON_SEC))]; }
    seasonIdx() { return Math.min(YD.SEASONS.length - 1, Math.floor(this.s.clock / YD.SEASON_SEC)); }
    seasonLeft() { return YD.SEASON_SEC - (this.s.clock % YD.SEASON_SEC); }
    ruinsOpen() {
      /* v12 — 계절(가을)이 아니라 시계로 연다: 1,200초(여름 중반)부터 유적 쟁탈전. */
      const s = this.s;
      if (!s) return false;
      if ((s.clock || 0) >= (YD.RUIN_OPEN_AT || 1200)) return true;
      return !!this.season().ruinOpen;
    }
    fmtTime(s) { return fmtTime(s); }

    perkLevels() {
      if (!global.YJMeta) return {};
      try { return Object.assign({}, global.YJMeta.read().perks || {}); } catch (e) { return {}; }
    }
    perk(key) { return (this.s.perks && this.s.perks[key]) || 0; }

    player() {
      if (this.s && this.s.player) return this.s.player;
      const f = YD.FACTIONS.find(x => x.player) || YD.FACTIONS[0];
      return { id: f.id, faction: f.faction, place: f.place, color: f.color, emblem: f.emblem, lord: (YD.LORDS[f.lord] || {}).name || '' };
    }
    playerColor() { return this.player().color || '#3fc46a'; }
    factionBonus() {
      const p = this.player();
      const f = YD.FACTIONS.find(x => x.id === p.id);
      return (f && f.bonus) || {};
    }
    /* v5 — 세력 전용 책략이 기본 선택된다 (공용 3종 + 특전) */
    factionKey() {
      const f = YD.FACTIONS.find(x => x.id === (this.player().id || 'p')) || {};
      return (f.bonus && f.bonus.id) || f.id || 'shu';
    }
    strategyList() { return YD.strategiesFor(this.factionKey()); }
    defaultStrategy() {
      const f = YD.FACTIONS.find(x => x.id === ((this.player() || {}).id || 'p')) || {};
      const own = YD.strategyForFaction((f.bonus && f.bonus.id) || f.id);
      return (own || YD.STRATEGIES[0]).id;
    }
    aiStrategyFor(factionId) {
      const f = YD.FACTIONS.find(x => x.id === factionId || x.aiId === factionId) || {};
      return YD.strategyForFaction((f.bonus && f.bonus.id) || factionId);
    }
    isBlocked(t) {
      if (!t) return true;
      const tt = YD.TILE_TYPES[t.t];
      if (!tt || !tt.block) return false;
      return !(this.season() && this.season().ice);
    }
    isIceTile(t) { const tt = t && YD.TILE_TYPES[t.t]; return !!(tt && tt.block && tt.ice !== false && this.season() && this.season().ice); }
    isFord(t) { const tt = t && YD.TILE_TYPES[t.t]; return !!(tt && tt.ford); }
    ownerColor(owner) {
      if (!owner) return null;
      if (owner === 'p') return this.playerColor();
      const ai = this.s.ai.find(a => a.id === owner);
      if (ai) return ai.color;
      const fac = YD.FACTIONS.find(f => f.id === owner || f.aiId === owner);
      return fac ? fac.color : '#888';
    }
    factionOf(id) {
      if (id === 'p') return this.player();
      const ai = this.s.ai.find(a => a.id === id);
      if (ai) return ai;
      const f = YD.FACTIONS.find(x => x.id === id || x.aiId === id);
      if (!f) return null;
      return { id, faction: f.faction, lord: (YD.LORDS[f.lord] || {}).name || '', place: f.place, color: f.color };
    }
    factionName(id) {
      if (!id) return '중립';
      if (id === 'p') { const p = this.player(); return `${p.faction} · ${p.place}`; }
      const ai = this.s.ai.find(a => a.id === id);
      if (ai) return ai.name;
      const f = YD.FACTIONS.find(x => x.id === id || x.aiId === id);
      return f ? `${f.faction} · ${f.place}` : id;
    }
    ruinName(x, y) {
      const t = this.tile(x, y);
      if (!t || t.t !== 'ruin') return '';
      const site = (YD.ruinAt ? YD.ruinAt(x, y) : null) || (YD.RUIN_SITES || []).find(r => r.x === x && r.y === y);
      return site ? site.name : '유적';
    }
    ruinSite(x, y) { return (YD.ruinAt ? YD.ruinAt(x, y) : null) || (YD.RUIN_SITES || []).find(r => r.x === x && r.y === y) || null; }
    /* v7 — 유적 목록(좌표·소유·레벨·버프) */
    relicList() {
      if (!this.s) return [];
      return (YD.RUINS || []).map(site => {
        const i = idx(site.x, site.y), t = this.s.tiles[i];
        return { site, x: site.x, y: site.y, tile: t, owner: t ? t.owner : null, rl: t ? (t.rl || 1) : 1 };
      });
    }
    relicsOf(team) { return this.relicList().filter(r => r.owner === team); }
    /* v7 — 그 세력이 지금 누리는 유적 고유 버프 합계 */
    relicBuff(team) {
      const out = { resAll: 0, march: 0, replenish: 0, bow: 0, rage: 0, count: 0, names: [] };
      if (!this.s || !team) return out;
      this.relicList().forEach(r => {
        if (r.owner !== team) return;
        const b = (r.site && r.site.buff) || null;
        if (!b) return;
        out[b.key] = (out[b.key] || 0) + b.value;
        out.count++;
        out.names.push(r.site.name);
      });
      return out;
    }
    relicBuffText(team) {
      const rb = this.relicBuff(team);
      if (!rb.count) return '';
      return this.relicList().filter(r => r.owner === team)
        .map(r => r.site.buff.short).join(' · ');
    }
    /* v7 — 3개 동시 점령 유지 상태. s.relicHold 에 진행도를 남긴다. */
    /* v7 — 유적 패권전은 겨울에만 열린다. 가을에는 유적을 차지해 버프·점수를 쌓고,
     *   겨울(45분)에 3개를 지켜 4분을 버티는 쪽이 천하를 통일한다. */
    relicPhase() {
      const si = this.s ? this.seasonIdx() : 0;
      return si >= 3 ? 'decisive' : (si === 2 ? 'contest' : 'before');
    }
    relicHoldState() {
      if (!this.s) return { team: null, t: 0, need: 0, pct: 0 };
      const H = YD.RELIC_HOLD || { player: 240, ai: 300 };
      const armed = this.relicPhase() === 'decisive';
      const counts = {};
      this.relicList().forEach(r => { if (r.owner) counts[r.owner] = (counts[r.owner] || 0) + 1; });
      const pN = counts['p'] || 0;
      const aiTop = Object.keys(counts).filter(k => k !== 'p').sort((a, b) => counts[b] - counts[a])[0];
      const aiN = aiTop ? counts[aiTop] : 0;
      /* Lv.10 유적도 겨울에 1분을 지켜야 천하의 주인 — 빼앗기면 처음부터. */
      const topRl = teamId => this.relicList().reduce((a, r) => (r.owner === teamId ? Math.max(a, r.rl) : a), 0);
      const pTop = topRl('p');
      const aiTopRl = aiTop ? topRl(aiTop) : 0;
      let team = null, need = 0;
      if (armed && pN >= 3) { team = 'p'; need = H.player || 240; }
      else if (armed && aiN >= 3) { team = aiTop; need = H.ai || 300; }
      else if (armed && pTop >= YD.RUIN_MAX) { team = 'p'; need = H.top || 60; }
      else if (armed && aiTopRl >= YD.RUIN_MAX) { team = aiTop; need = H.topAi || 90; }
      if (!need) need = team === 'p' ? (H.player || 240) : (H.ai || 300);
      const hold = this.s.relicHold || { team: null, t: 0 };
      if (hold.team !== team) { hold.team = team; hold.t = 0; }
      this.s.relicHold = hold;
      return { team, t: hold.t, need, armed, pct: team ? Math.min(1, hold.t / need) : 0,
        left: team ? Math.max(0, Math.ceil(need - hold.t)) : 0, pCount: pN, aiCount: aiN, aiId: aiTop };
    }
    tileName(x, y) {
      const t = this.tile(x, y);
      if (!t) return '';
      if (t.t === 'ruin') return this.ruinName(x, y);
      return (YD.TILE_TYPES[t.t] || {}).name || '';
    }
    /* v7 — 세력별 전투 보정. 내 세력은 보물·특전·유적, 적은 유적 버프를 받는다. */
    modsFor(team) {
      const wind = this.season() && this.season().wind ? 1 + this.season().wind : 1;
      if (!team) return { bowMult: wind };   // 중립 수비대 — 유적·세력 버프 없음, 계절 강풍만
      if (team !== 'p') {
        const rb = this.relicBuff(team);
        return { bowMult: wind * (1 + (rb.bow || 0)), rageSpeed: (rb.rage || 0) };
      }
      const fb = this.factionBonus();
      const rb = this.relicBuff('p');
      return {
        rageSpeed: this.treasuryEffect('rageSpeed') + (rb.rage || 0),
        dmgReduce: this.treasuryEffect('dmgReduce'),
        // v6 · 세력 특전 '공격력' — 끼인 입지를 무력으로 뚫는 세력(촉·동탁)의 몫
        atkMult: this.treasuryEffect('atkMult') + (fb.atk || 0),
        regen: this.treasuryEffect('regen'),
        bowMult: wind * (1 + (fb.bow || 0) + (rb.bow || 0)),
      };
    }
    combatMods(forPlayer) { return this.modsFor(forPlayer === false ? null : 'p'); }
    /* v7 — 화공 책략 피해 배율(건업 계열 유적). simulateBattle 에 넘긴다. */
    strategyBonusFor(team) {
      if (!team || team === 'p') return this.relicBuff('p').bow || 0;
      return this.relicBuff(team).bow || 0;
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
      if (res === 'food' && season.id === 'winter') m = this.hasTreasure('frost_lantern') ? 1 : Math.min(m, 0.7);
      this.s.treasuresActive.forEach(id => {
        const tr = YD.TREASURES.find(x => x.id === id);
        if (tr && tr.effect.type === 'prodMult' && (!tr.effect.resource || tr.effect.resource === res)) m *= 1 + tr.effect.value;
      });
      m *= 1 + 0.04 * (this.s.buildings.capital.lv - 1);
      return m;
    }
    production() {
      const out = { food: 0.25, wood: 0.14, iron: 0.07, scroll: 0.02 };
      this.s.tiles.forEach(t => {
        if (t.owner !== 'p') return;
        const tt = YD.TILE_TYPES[t.t];
        if (!tt) return;
        if (tt.resource) out[tt.resource] += tt.yield * (1 + 0.35 * (t.lv - 1));
        if (tt.extra) Object.keys(tt.extra).forEach(k => { out[k] += tt.extra[k] * (1 + 0.3 * (t.lv - 1)); });
        if (t.t === 'ruin') out.scroll += 0.03 * t.rl;
      });
      const rb = this.relicBuff('p');
      const relicMul = 1 + (rb.resAll || 0);
      Object.keys(out).forEach(k => { out[k] *= this.prodMultFor(k) * relicMul; });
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
        p += this.s.captureBonus || 0;   // v12 — 점령 보상 점수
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
      return n + 5 * this.perk('squad_cap') + (this.factionBonus().squadCap || 0);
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
      const mult = (this.season().recruitMult || 1) * (1 - ((this.factionBonus().recruitCost) || 0));
      const cost = {};
      Object.keys(U.cost).forEach(k => cost[k] = Math.round(U.cost[k] * count * mult));
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      const sq = {
        id: 'sq' + (this.s.squadSeq++), unit: unitId, count, level: 1,
        x: this.baseTile('p').x, y: this.baseTile('p').y, hp: null, hero: null, gear: {}, march: null, state: 'idle',
        auto: true,   // v9 — 새로 모집한 부대는 자동 진격이 기본(1부대는 직접 조종)
      };
      this.s.squads.push(sq);
      this.pushLog(`${U.name} 부대 ${count}명 모집`, 'army');
      this.emit('change');
      return true;
    }
    addSoldiers(sqIdx) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const U = YD.UNITS[sq.unit];
      const max = this.squadMax();
      if (sq.count >= max) { this.emit('deny', `병사 상한 ${max}명`); return false; }
      const add = Math.min(5, max - sq.count);
      const mult = (this.season().recruitMult || 1) * (1 - ((this.factionBonus().recruitCost) || 0));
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
      if (team === 'p') { const f = YD.FACTIONS.find(x => x.id === this.player().id) || YD.FACTIONS[0]; return { x: f.x, y: f.y }; }
      return { x: 0, y: 0 };
    }

    /* --- 영웅 --- */
    heroRecruitCost() {
      const n = this.s.heroesOwned.length;
      return { scroll: Math.round(YD.HERO_RECRUIT.scroll * Math.pow(YD.HERO_RECRUIT.growth, n)), food: Math.round(YD.HERO_RECRUIT.food * Math.pow(1.25, n)) };
    }
    /* v9 — 모집 풀: 같은 세력 SR/LR 16명 우선, 다 모으면 다른 세력 SR/LR.
     *   레어는 모집에서 나오지 않는다(시작 영웅 전용). */
    gachaPool() {
      const owned = (this.s && this.s.heroesOwned) || [];
      const fkey = this.factionKey();
      const ids = fid => YD.gachaHeroes(fid).filter(h => !owned.includes(h.id)).map(h => h.id);
      let pool = ids(fkey);
      if (!pool.length) {
        YD.FACTIONS.forEach(f => {
          const k = (f.bonus && f.bonus.id) || f.id;
          if (k !== fkey) pool = pool.concat(ids(k));
        });
      }
      if (this.s) this.s.heroPool = pool;
      return pool;
    }
    heroPoolInfo() {
      const pool = this.gachaPool();
      const fkey = this.factionKey();
      const own = YD.gachaHeroes(fkey).filter(h => !(this.s.heroesOwned || []).includes(h.id)).length;
      const cnt = r => pool.filter(id => (YD.heroById(id) || {}).rarity === r).length;
      return { total: pool.length, own, cross: own === 0 && pool.length > 0, sr: cnt('sr'), lr: cnt('legend') };
    }
    recruitHero() {
      const pool = this.gachaPool();
      if (!pool.length) { this.emit('deny', '모든 영웅을 보유하고 있습니다'); return false; }
      const cost = this.heroRecruitCost();
      const lack = this.lackOf(cost);
      if (lack) { this.emit('deny', lack); return false; }
      this.pay(cost);
      /* SR 75% · LR 25% — 해당 등급이 풀에 없으면 남은 등급에서 뽑는다 */
      const want = Math.random() < 0.25 ? 'legend' : 'sr';
      let cands = pool.filter(id => (YD.heroById(id) || {}).rarity === want);
      if (!cands.length) cands = pool;
      const id = cands[Math.floor(Math.random() * cands.length)];
      const h = YD.heroById(id);
      this.s.heroesOwned.push(id);
      this.s.heroPool = pool.filter(x => x !== id);
      if (global.YJMeta) global.YJMeta.collect('heroes', id);
      const put = this.autoAssignHero(id);
      this.pushLog(`영웅 [${YD.rarityLabel(h.rarity)}] ${h.name} 영입!${put ? ' → ' + put.text + ' 배치' : ''}`, 'hero');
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
      const fb = 1 - ((this.factionBonus().craft) || 0);
      return { iron: Math.round(YD.CRAFT_COST.iron * d * disc * fb) };
    }
    rerollCost() {
      const disc = 1 - this.treasuryEffect('craftDiscount');
      const fb = 1 - ((this.factionBonus().craft) || 0);
      return { iron: Math.round(YD.REROLL_COST.iron * disc * fb) };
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
      return `${g.name ? g.name + ' · ' : ''}${A.name} ${val}`;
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
          if (t.t === 'river' || t.t === 'gorge' || t.t === 'ford') return;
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
      /* v9 — 돌발 이벤트 영웅도 모집과 같은 SR/LR 풀에서 (레어·타 세력 남발 방지) */
      const gp = this.gachaPool();
      const pool = gp.length ? gp.map(id => YD.heroById(id)).filter(Boolean)
        : YD.HEROES.filter(h => !this.s.heroesOwned.includes(h.id));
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
    defMul(owner) { return owner === 'p' ? 1 + (this.factionBonus().defense || 0) : 1; }
    /* v5 — 적 세력의 수비 지휘관(삼국지 장수). 본진은 필수, 정예 타일(eliteLv↑)은 일부.
     * 장수는 타일마다 겹치지 않게 배치되고, 생포되면 그 타일에서 사라진다. */
    commanderMap() {
      if (!this.s) return {};
      const tiles = this.s.tiles;
      const sig = (this.s.player && this.s.player.id) + '|' + (this.s.heroesOwned || []).join(',') + '|'
        + tiles.map(t => (t.owner ? (t.owner.charCodeAt(0) * 3 + t.owner.length) + '' + (t.lv || 0) : 0)).join('.');
      if (this._cm && this._cm.sig === sig) return this._cm.map;
      const map = {};
      const C = YD.COMMANDER || {};
      const owned = this.s.heroesOwned || [];
      (this.s.ai || []).forEach(ai => {
        if (!ai.alive) return;
        const avail = (ai.officers || []).filter(id => YD.HEROES.some(h => h.id === id) && !owned.includes(id));
        if (!avail.length) return;
        const bi = tiles.findIndex(t => t.t === 'base' && t.owner === ai.id);
        if (bi >= 0) map[(bi % W) + ',' + Math.floor(bi / W)] = avail[0];
        const rest = avail.slice(1);
        if (!rest.length) return;
        // v6 · 영지가 커질수록 지휘관이 붙는 타일이 늘어난다 (장수가 모자라면 돌려 맡는다)
        const own = tiles.reduce((a, t) => a + (t.owner === ai.id ? 1 : 0), 0);
        const grown = Math.min(C.eliteMaxCap || 7, (C.eliteMax || 2) + Math.floor(own / (C.elitePer || 10)));
        const lvNeed = own >= (C.eliteLvBigAt || 24) ? (C.eliteLvBig || 3) : (C.eliteLv || 4);
        const cands = [];
        tiles.forEach((t, i) => {
          if (t.owner !== ai.id || t.t === 'base') return;
          if ((t.lv || 1) < lvNeed) return;
          const x = i % W, y = Math.floor(i / W);
          cands.push({ x, y, key: (x * 31 + y * 17) % 97 });
        });
        cands.sort((a, b) => a.key - b.key || a.x - b.x || a.y - b.y);
        cands.slice(0, grown).forEach((c, k) => { map[c.x + ',' + c.y] = rest[k % rest.length]; });
      });
      this._cm = { sig, map };
      return map;
    }
    aiCommander(ownerId, tile, x, y) {
      if (!this.s || !tile || !tile.owner || tile.owner === 'p') return null;
      return this.commanderMap()[x + ',' + y] || null;
    }
    commanderList(ownerId) {
      const out = [];
      const map = this.commanderMap();
      Object.keys(map).forEach(k => {
        const [x, y] = k.split(',').map(Number);
        const t = this.tile(x, y);
        if (!t) return;
        if (ownerId && t.owner !== ownerId) return;
        out.push({ hero: map[k], x, y, owner: t.owner, base: t.t === 'base' });
      });
      return out;
    }
    tileDefenseForce(tile, x, y) {
      if (this.isBlocked(tile)) {
        return { unit: 'shield', count: 1, level: 1, name: (YD.TILE_TYPES[tile.t] || {}).name || '험지', garrison: true };
      }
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
        return { unit: stationed.unit, count: Math.round(stationed.count * this.defMul('p')), level: stationed.level, hero: stationed.hero, gear: stationed.gear, hp: stationed.hp, name: `${YD.UNITS[stationed.unit].name} 주둔군`, stationSquad: stationed };
      }
      const tt = YD.TILE_TYPES[tile.t];
      let unit = 'shield';
      if (this.isIceTile(tile)) return { unit: 'spear', count: 3 + tile.lv, level: 1, name: '빙판길 수비대', garrison: true };
      if (tile.t === 'farm') unit = 'spear';
      if (tile.t === 'forest') unit = 'bow';
      if (tile.t === 'mine') unit = 'shield';
      if (tile.t === 'plain') unit = 'spear';
      if (tile.t === 'ruin') unit = 'shield';
      if (tile.t === 'base') unit = tile.owner === 'p' ? 'shield' : 'cavalry';
      let count = 2 + tile.lv * 3;
      let level = Math.max(1, tile.lv - 1);
      let defName = null, guardian = false;
      if (tile.t === 'base') {
        if (tile.owner === 'p') { count = Math.round((18 + this.s.buildings.capital.lv * 10) * (1 + 0.4 * this.perk('home_guard')) * this.defMul('p')); level = Math.max(2, this.s.buildings.capital.lv + 1); }
        else {
          const ai = this.s.ai.find(a => a.id === tile.owner);
          const pw = ai ? ai.power : 10;
          // v6 · 본진 수비는 세력력 + 시간 — 영지를 잃었다고 본진이 감쪽같이 무너지던 연쇄를 막고,
          //   개막 직후 한 부대로 적 본진을 긁어가는 것을 막는다. 뚫으려면 합동 출진이 필요하다.
          /* v7 — 후반의 적 본진은 성 하나를 공성하는 규모. 한 부대로 긁어가던 것을 막는다. */
          /* 적 본진은 최후의 보루 — 공격해 오는 쪽 군세가 클수록 수비도 두껍다 */
          /* v10 — 공성 손맛: 2부대 합동/중반 정예 부대면 함락 가능한 두께로 낮춘다(최소 130→52). */
          const foeArmy = (this.s.squads || []).reduce((a, q) => a + (q.count || 0), 0);
          count = Math.max(52, 20 + Math.round(Math.min(38, pw * 0.55) + Math.min(45, this.s.clock / 40) + Math.min(30, foeArmy * 0.2)));
          level = Math.min(4, Math.max(2, 1 + Math.floor(pw / 14)));
          // 본진은 행군 중이라도 크게 비지 않는다 — 한 부대로 적 본진을 긁어가는 것을 막는다
          if (this.aiIsMarching(tile.owner)) count = Math.max(4, Math.round(count * 0.92));
        }
      } else if (tile.t === 'ruin') {
        /* v7 · 유적 수비 — 중립은 정예 수호군, 주인이 있으면 세력력·영지·유적 레벨을 반영.
         *   한두 부대로 31분에 세 개를 싹쓸이하지 못하게 하고, 뺏긴 유적은 되찾기 어렵게. */
        const site = this.ruinSite(x, y) || {};
        const G = YD.RUIN_GUARD || {};
        const rl = tile.rl || 1;
        if (site.unit) unit = site.unit;
        if (!tile.owner) {
          /* v12 — 개방(1,200초) 직후 Lv.1 15명, 이후 조금씩 두꺼워진다 */
          const ramp = Math.min(G.timeCap || 8, Math.max(0, (this.s.clock || 0) - (YD.RUIN_OPEN_AT || 1200)) / (G.timeDiv || 150));
          count = Math.round(((G.base || 11) + rl * (G.perLevel || 4) + ramp) * (tile.gm || 1));
          level = Math.min(G.levelCap || 6, (G.baseLevel || 3) + Math.floor(rl / 2));
          defName = '유적 수호군'; guardian = true;
        } else if (tile.owner === 'p') {
          /* v7 — 내 유적은 주둔 부대가 지킨다. 기본 수비는 얇아서, 세 개를 동시에 지키려면
           *   부대를 나눠 주둔시켜야 한다(적도 노린다). */
          count = Math.round(10 + rl * 4 + this.s.buildings.capital.lv * 2 + this.perk('home_guard') * 4);
          level = 2 + Math.floor(rl / 3);
          defName = '유적 수비대';
        } else {
          const ai = this.s.ai.find(a => a.id === tile.owner);
          const pw = ai ? ai.power : 10;
          const own = ai ? this.countTiles(ai.id) : 0;
          count = Math.round(14 + rl * 6 + Math.min(30, pw * 0.4) + Math.min(20, own * 0.35));
          level = Math.min(4, 2 + Math.floor(rl / 3));
          defName = '유적 수비대';
        }
      } else if (tile.owner && tile.owner !== 'p') {
        /* v10 — 적 일반 영지 수비 완화: 내 1부대 15~25명으로 정면 돌파 가능한 두께.
         *   v6/v7 봇 최적화 기준으로 두꺼워져 사람 손에서는 아무것도 못 먹던 문제를 고쳤다. */
        const ai = this.s.ai.find(a => a.id === tile.owner);
        const pw = ai ? ai.power : 4;
        const own = ai ? this.countTiles(ai.id) : 0;
        count = Math.round(4 + tile.lv * 2.2 + Math.min(24, pw * 0.32) + Math.min(24, own * 0.42));
        level = Math.max(1, Math.min(3, 1 + Math.floor(Math.min(28, pw) / 12)));
        if (this.aiIsMarching(tile.owner)) count = Math.max(2, Math.round(count * 0.6));
      }
      // v5 — 적 지휘관이 있으면 그 장수가 직접 지휘 (분노 스킬 사용 · 격파 시 생포)
      const cmd = (tile.owner && tile.owner !== 'p') ? this.aiCommander(tile.owner, tile, x, y) : null;
      if (cmd) {
        const C = YD.COMMANDER || {};
        const mul = tile.t === 'base' ? (C.baseCount || 0) : (C.eliteCount || 0);
        count = Math.round(count * (1 + mul));
      }
      return {
        unit, count: Math.round(count * this.defMul(tile.owner)), level,
        name: defName || `${tt.name} 수비대`, garrison: true, guardian,
        hero: cmd || null, commander: cmd || null,
        commanderName: cmd ? ((YD.HEROES.find(h => h.id === cmd) || {}).name || '') : '',
      };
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
      let p = d.count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (d.level - 1) * 0.1);
      if (d.commander) p *= 1.15;
      return Math.round(p);
    }

    canAttack(sq, x, y) {
      /* v12 — why(긴 설명)와 함께 code(짧은 사유)를 돌려준다. 모바일 버튼에는 code를 쓴다:
       *   '출진 불가 · 인접 영지 아님' 처럼 문구 자체가 이유를 말하게. */
      if (!sq || sq.state !== 'idle' || sq.march) return { ok: false, why: '출진 가능한 부대가 없습니다', code: 'busy' };
      const t = this.tile(x, y);
      if (!t) return { ok: false, why: '맵 밖', code: 'outside' };
      if (t.owner === 'p') return { ok: false, why: '이미 내 영지', code: 'mine' };
      if (this.isBlocked(t)) {
        const nm = (YD.TILE_TYPES[t.t] || {}).name || '험지';
        return { ok: false, why: `${nm}은(는) 겨울에 얼어야 건널 수 있습니다`, code: 'blocked' };
      }
      if (t.t === 'ruin' && !this.ruinsOpen()) return { ok: false, why: `유적은 여름 중반(${Math.round((YD.RUIN_OPEN_AT || 1200) / 60)}분)에 개방됩니다`, code: 'ruin' };
      const ev = this.eventAt(x, y);
      if (ev) {
        if (this.distToOwned(x, y) > 6) return { ok: false, why: '돌발 이벤트는 내 영지 6칸 이내에서만 공략할 수 있습니다', code: 'far' };
        return { ok: true, event: true };
      }
      const adjOwn = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => {
        const n = this.tile(x+dx, y+dy); return n && n.owner === 'p';
      });
      const nearFort = this.s.forts.some(f => Math.abs(f.x - x) + Math.abs(f.y - y) <= 2);
      const adjSquad = sq && (Math.abs(sq.x - x) + Math.abs(sq.y - y) === 1);
      if (!adjOwn && !nearFort && !adjSquad) return { ok: false, why: '내 영지와 인접한 땅만 점령할 수 있습니다', code: 'notAdj' };
      return { ok: true };
    }
    /* v12 — 출진 불가 사유의 짧은 말 (버튼 문구용) */
    attackReason(code) {
      return ({
        busy: '부대 행군 중', none: '부대 없음', outside: '맵 밖', mine: '내 영지',
        blocked: '험지 · 겨울 개방', ruin: '유적 여름 중반 개방', far: '이벤트 6칸 밖', notAdj: '인접 영지 아님',
      })[code] || '이유 없음';
    }

    marchTime(sq, x, y) {
      const d = Math.abs(sq.x - x) + Math.abs(sq.y - y);
      const U = YD.UNITS[sq.unit];
      let sec = 3.0 + 0.5 * Math.max(0, d - 1);
      sec *= 1 / (U.move || 1);
      if (this.s.forts.some(f => Math.abs(f.x - x) + Math.abs(f.y - y) <= 3)) sec *= 0.5;
      sec *= 1 - this.treasuryEffect('marchSpeed');
      sec *= 1 - 0.08 * this.perk('march');
      const sn = this.season();
      if (sn && sn.marchSpeed) sec *= sn.marchSpeed;   // v4 봄 — 개척 행군 +10%
      sec *= (this.factionBonus().march || 1);        // v4 위 — 행군 +18%
      sec *= 1 / (1 + (this.relicBuff('p').march || 0));   // v7 허창 — 행군 속도 +15%
      return Math.max(0.9, sec);
    }

    sendSquad(sqIdx, x, y, opts) {
      const sq = this.s.squads[sqIdx]; if (!sq) return false;
      const c = this.canAttack(sq, x, y);
      if (!c.ok) { this.emit('deny', c.why); return false; }
      const dur = this.marchTime(sq, x, y);
      sq.march = { from: { x: sq.x, y: sq.y }, to: { x, y }, t: 0, dur, auto: !!(opts && opts.auto) };
      sq.state = 'march';
      this.pushLog(`${YD.UNITS[sq.unit].name} 부대 출진 → (${x},${y}) · ${dur.toFixed(1)}초`, 'army');
      this.emit('change');
      return true;
    }

    /* ============================================================
     * v12 · 자동 보충 — 자동 진격 부대가 대기 중이고 병력이 최대치의 60% 이하면
     *   자원이 되는 만큼 스스로 병사를 다시 채운다. 부대 탭/칩에서 1탭 ON·OFF.
     * ============================================================ */
    squadMaxAt(lv) {
      let n = 12;
      YD.SQUAD_MAX_COUNT.forEach(r => { if (lv >= r.barracks) n = r.max; });
      return n + 5 * this.perk('squad_cap') + (this.factionBonus().squadCap || 0);
    }
    squadSlotsAt(lv) {
      let n = 1;
      YD.SQUAD_SLOTS.forEach(r => { if (lv >= r.barracks) n = r.slots; });
      return n;
    }
    refillOn(sq) {
      if (!sq) return false;
      if (this.s.autoRefill === false) return false;
      return sq.refill === undefined ? true : !!sq.refill;
    }
    setAutoRefill(on) {
      if (!this.s) return false;
      this.s.autoRefill = on === undefined ? this.s.autoRefill === false : !!on;
      this.pushLog(`자동 보충 — ${this.s.autoRefill ? '켜짐 (자동 부대가 스스로 병사를 재운다)' : '꺼짐'}`, 'army');
      this.emit('change');
      this.save(true);
      return this.s.autoRefill;
    }
    setSquadRefill(i, on) {
      const sq = this.s.squads[i];
      if (!sq) return false;
      sq.refill = on === undefined ? !this.refillOn(sq) : !!on;
      this.pushLog(`${i + 1}부대 자동 보충 — ${sq.refill ? '켜짐' : '꺼짐'}`, 'army');
      this.emit('change');
      return sq.refill;
    }
    /* 한 부대를 채운다 — 자원이 되는 만큼만, 식량 비축분(minFood)은 남긴다. */
    refillSquad(sqIdx, opts) {
      const sq = this.s.squads[sqIdx];
      if (!sq) return null;
      const silent = !!(opts && opts.silent);
      const max = this.squadMax();
      if (sq.count >= max) return null;
      const A = YD.AUTO || {};
      const U = YD.UNITS[sq.unit];
      const mult = (this.season().recruitMult || 1) * (1 - (this.factionBonus().recruitCost || 0));
      const fe = (U.cost && U.cost.food) || 8;
      const foodLeft = (this.s.res.food || 0) - (A.refillReserve || 40);
      if (foodLeft < fe * mult) return null;
      /* 건물·영웅에 쓸 식량을 다 먹지 않는다 — 남은 식량의 절반까지만 병사에 쓴다 */
      const budget = foodLeft * (A.refillSpend || 0.5);
      let add = Math.min(max - sq.count, Math.floor(budget / (fe * mult)));
      Object.keys(U.cost || {}).forEach(k => {
        const per = (U.cost[k] || 0) * mult;
        if (per <= 0) return;
        const avail = k === 'food' ? budget : (this.s.res[k] || 0);
        add = Math.min(add, Math.floor(avail / per));
      });
      if (add < 1) return null;
      const cost = {};
      Object.keys(U.cost || {}).forEach(k => cost[k] = Math.round((U.cost[k] || 0) * add * mult));
      if (this.lackOf(cost)) return null;
      this.pay(cost);
      sq.count += add;
      if (sq.hp != null) sq.hp = Math.min(sq.count * this.hpPer(sq), sq.hp + add * this.hpPer(sq));
      this.pushLog(`🛡 자동 보충 — ${sqIdx + 1}부대 ${U.name} +${add}명 (${sq.count}/${max})`, 'army');
      this.emit('refill', { i: sqIdx, added: add, count: sq.count, max, silent });
      this.emit('change');
      return { added: add, count: sq.count, max };
    }
    /* autoTick에서 호출 — 대기 중 자동 부대 중 60% 이하만 */
    autoRefillSquads() {
      const s = this.s;
      if (!s || s.autoRefill === false) return [];
      const A = YD.AUTO || {};
      const max = this.squadMax();
      const floor = Math.floor(max * (A.refillAt || 0.6));
      const done = [];
      for (let i = 0; i < s.squads.length; i++) {
        const sq = s.squads[i];
        if (!sq.auto || sq.march || sq.state !== 'idle') continue;
        if (!this.refillOn(sq)) continue;
        if (sq.count > floor) continue;
        const r = this.refillSquad(i, { silent: true });
        if (r) done.push(Object.assign({ i }, r));
      }
      return done;
    }

    /* --- v9 · 부대 자동 진격 (auto=true 부대 전용) --- */
    setAuto(idx, on) {
      const sq = this.s.squads[idx];
      if (!sq) return false;
      sq.auto = on === undefined ? !sq.auto : !!on;
      this.pushLog(`${idx + 1}부대 ${YD.UNITS[sq.unit].name} — ${sq.auto ? '자동 진격' : '수동 조작'}`, 'army');
      this.emit('change');
      return sq.auto;
    }
    autoCandidates(sq) {
      const A = YD.AUTO || {};
      const mine = this.squadPower(sq);
      if (mine <= 0) return [];
      const out = [];
      const claimed = {};
      (this.s.squads || []).forEach(o => {
        if (o !== sq && o.march && o.march.to) claimed[o.march.to.x + ',' + o.march.to.y] = 1;
      });
      this.s.tiles.forEach((t, i) => {
        const x = i % W, y = Math.floor(i / W);
        if (t.owner === 'p' || t.t === 'base') return;          // 적 본진은 자동 공격 제외(자살 방지)
        if (this.eventAt(x, y)) return;                          // 돌발 이벤트는 직접 공략
        if (claimed[x + ',' + y]) return;                        // 다른 부대가 이미 가는 땅
        if (Math.abs(sq.x - x) + Math.abs(sq.y - y) > 10) return;
        if (t.t === 'ruin' && (t.rl || 1) > (A.ruinMaxLv || 3)) return;
        if (!this.canAttack(sq, x, y).ok) return;
        const theirs = this.tilePower(x, y);
        const need = t.t === 'ruin' ? (A.needRuin || 1.45) : (t.owner ? (A.needEnemy || 1.25) : (A.needNeutral || 1.12));
        if (theirs > 0 && mine / theirs < need) return;
        const tt = YD.TILE_TYPES[t.t] || {};
        let score = (t.owner ? 60 : 20) + (tt.resource ? 14 : 0) + (t.t === 'ruin' ? 40 : 0) + (t.lv || 1) * 2;
        score -= (Math.abs(sq.x - x) + Math.abs(sq.y - y)) * 6;
        score -= theirs / Math.max(1, mine) * 20;
        out.push({ x, y, score, ratio: theirs ? mine / theirs : 9 });
      });
      out.sort((a, b) => b.score - a.score);
      return out;
    }
    autoTick(dt) {
      const s = this.s;
      const A = YD.AUTO || {};
      this._autoAcc = (this._autoAcc || 0) + dt;
      if (this._autoAcc < (A.interval || 3.2)) return;
      this._autoAcc = 0;
      if (s.activeBattle && !s.activeBattle.done) return;         // 연출 중엔 쉼
      if ((s.res.food || 0) < (A.minFood || 12)) return;          // 식량이 바닥이면 보충 대기
      /* v12 — 출진 전에 줄어든 자동 부대를 먼저 채운다(최대치 60% 이하·자원이 되는 만큼) */
      this.autoRefillSquads();
      for (let i = 0; i < s.squads.length; i++) {
        const sq = s.squads[i];
        if (!sq.auto || sq.state !== 'idle' || sq.march) continue;
        if (sq.count < (A.minCount || 4)) continue;               // 병력 4명 미만이면 보충 대기
        const maxHp = sq.count * this.hpPer(sq);
        if (sq.hp != null && sq.hp / maxHp < (A.hpFloor || 0.45)) continue;
        /* 1) 방어 위협 — 적 행군이 내 땅으로 오고 있으면 그 땅으로 우선 주둔 */
        const threat = (s.aiMarches || []).find(m => {
          const mt = this.tile(m.to.x, m.to.y);
          return mt && mt.owner === 'p';
        });
        if (threat && this.canDefend(sq, threat.to.x, threat.to.y).ok) {
          this.defendSquad(i, threat.to.x, threat.to.y);
          continue;
        }
        /* 2) 승산 있는 인접 중립·적 땅으로 자동 출진 */
        const cands = this.autoCandidates(sq);
        if (!cands.length) continue;
        this.sendSquad(i, cands[0].x, cands[0].y, { auto: true });
      }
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
      this.pushLog(`${YD.UNITS[sq.unit].name} 부대 방어 주둔 → (${x},${y}) · ${dur.toFixed(1)}초`, 'army');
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

    /* v5 — 적 지휘관이 있는 방어전에서 그 세력의 전용 책략을 예약한다 */
    aiDefCommands(tile, def) {
      if (!tile || !def || !def.commander) return [];
      const S = this.aiStrategyFor(tile.owner);
      if (!S) return [];
      return [{ id: S.id, t: YD.AI_STRATEGY_AT || 4.5, side: 'b' }];
    }
    resolveArrival(sq) {
      const m = sq.march;
      const x = m.to.x, y = m.to.y;      sq.x = x; sq.y = y; sq.march = null; sq.state = 'battle';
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
        name: def.commander ? `${(YD.HEROES.find(x => x.id === def.commander) || {}).name || '장수'} 부대` : def.name,
        mods: this.modsFor(tile.owner),
      };
      const aiCmds = this.aiDefCommands(tile, def);
      const tl = simulateBattle(atkForce, defForce, {
        wind: !!this.season().wind, playerSide: 'a',
        commands: aiCmds, strategies: aiCmds,
        strategyBonus: { a: this.strategyBonusFor('p'), b: this.strategyBonusFor(tile.owner) },
      });
      const E = ev ? (YD.EVENTS.find(e => e.id === ev.type) || {}) : null;
      const battle = {
        id: ++this.s.battleSeq, tl, t: 0, x, y,
        sq, tile, def, attacker: 'p', defender: tile.owner || 'neutral',
        kind: ev ? 'event' : 'player', event: ev || null,
        auto: !!(m && m.auto),   // v12 — 자동 진격 부대가 보낸 전투인지(수동 출진과 구분)
        aName: atkForce.name, bName: defForce.name,
        aUnit: atkForce.unit, bUnit: defForce.unit, teamA: 'p', teamB: tile.owner || null,
        heroA: sq.hero || null, heroB: def.hero || null,
        colorA: this.playerColor(),
        colorB: ev ? (E.color || '#c9a7ff') : (this.ownerColor(tile.owner) || '#e8524a'),
        pSide: 'a', done: false, visible: true,
        mix: sq.joint || null,
        aiStrategy: aiCmds.length ? { id: aiCmds[0].id, hero: def.commander } : null,
        forces: { a: atkForce, b: defForce },
        strategies: [], stratReadyAt: 0,
      };
      if (sq.joint) sq.joint = null;
      // v5 — 이전 전투가 아직 연출 중이면 먼저 결산해 결과가 유실되지 않게 한다
      if (this.s.activeBattle && !this.s.activeBattle.done) {
        const prev = this.s.activeBattle;
        prev.done = true; prev.t = prev.tl.dur;
        this.finishBattle(prev);
      }
      if (def.commander) {
        const h = YD.HEROES.find(x => x.id === def.commander) || {};
        this.pushLog(`🎖 적 지휘관 ${h.name}이(가) ${def.name}를 지휘합니다 — 격파하면 생포할 수 있습니다`, 'warn');
      }
      battle.quiet = this.isQuietBattle(battle);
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
      let capReward = null;
      this.s.stats.wins += win ? 1 : 0;
      this.s.stats.losses += win ? 0 : 1;
      if (win) {
        const prevOwner = tile.owner;
        tile.owner = 'p';
        // v5 — 승리해도 피해만큼 병사를 잃는다 (전투 소모). 무손실 연습 점령으로 지도가 순식간에 먹히던 문제
        const keep = Math.max(0.05, Math.min(1, tl.a.hp / Math.max(1, tl.a.maxHp)));
        // v6 · 동탁 '약탈' — 이긴 뒤 노획한 인력으로 병사를 조금 더 건진다
        const replenish = (this.factionBonus().replenish || 0) + (this.relicBuff('p').replenish || 0);
        sq.count = Math.max(1, Math.round(sq.count * Math.min(1, 0.62 + 0.38 * keep + replenish)));
        sq.hp = Math.min(sq.count * this.hpPer(sq), Math.max(this.hpPer(sq) * sq.count * 0.18, tl.a.hp));
        sq.x = battle.x; sq.y = battle.y;
        this.s.stats.cap++;
        capReward = this.grantCaptureReward(tile, battle);
        battle.capture = capReward;
        this.pushLog(`점령 성공! ${this.ruinName(battle.x, battle.y) ? this.ruinName(battle.x, battle.y) + ' ' : ''}(${battle.x},${battle.y}) Lv.${tile.lv} · 잔존 ${sq.count}명`, 'win');
        if (capReward) this.pushLog(`🎁 ${capReward.tileName} 점령 보상 — ${capReward.text}`, 'win');
        if (tile.t === 'ruin' && prevOwner !== 'p') {
          this.s.stats.ruins++;
          tile.gm = 1;
          const pool = YD.TREASURES.filter(t => t.source === 'ruin' && !this.s.treasuresOwned.includes(t.id));
          if (pool.length) this.addTreasure(pool[Math.floor(Math.random() * pool.length)].id);
          /* v7 — 유적 고유 버프 획득 알림 */
          const site = this.ruinSite(battle.x, battle.y);
          if (site && site.buff) {
            this.pushLog(`유적 ${site.name} ${prevOwner ? '탈환' : '점령'}! 세력 버프 — ${site.buff.name}: ${site.buff.short}`, 'hero');
            this.emit('relic', { gain: true, x: battle.x, y: battle.y, site, buff: site.buff, prevOwner });
          }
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
        if (prevOwner && prevOwner !== 'p') {
          this.s.stats.enemyCap = (this.s.stats.enemyCap || 0) + 1;
          if (battle.def && battle.def.commander) this.s.stats.commanders = (this.s.stats.commanders || 0) + 1;
          const loot = this.captureLoot(tile, battle.lootMult);
          Object.keys(loot).forEach(k => { this.s.res[k] = (this.s.res[k] || 0) + loot[k]; });
          this.pushLog(`💰 전리품 — 식량 +${loot.food} · 목재 +${loot.wood} · 철 +${loot.iron}`, 'win');
          this.tryCapture(battle);
        }
      } else {
        sq.count = Math.max(1, Math.round(sq.count * 0.55));
        sq.hp = this.hpPer(sq) * sq.count * 0.45;
        const home = this.baseTile('p');
        sq.x = home.x; sq.y = home.y; sq.state = 'idle';
        this.pushLog(`공격 실패 — 병사 ${Math.round(sq.count / 0.55)}명 중 ${sq.count}명 생환, 본진 후퇴`, 'lose');
        // v7 — 중립 유적 수호군은 한 번의 공격으로 지친다. 다음 공격이 쉬워진다.
        if (tile.t === 'ruin' && !tile.owner) {
          const GR = YD.RUIN_GRIND || { step: 0.22, floor: 0.35 };
          tile.gm = Math.max(GR.floor, +((tile.gm || 1) - GR.step).toFixed(2));
          this.pushLog(`유적 수호군이 지쳤습니다 — 다음 공격이 쉽습니다 (수호군 ${Math.round(tile.gm * 100)}%)`, 'warn');
        }
      }
      sq.state = 'idle';
      /* v12 — 점령 보상 이벤트: tx·ty·rewards·tileName을 실어 UI가 지도 위에 숫자를 띄운다. */
      this.emit('capture', capReward
        ? { win: true, x: battle.x, y: battle.y, tx: battle.x, ty: battle.y,
            tileName: capReward.tileName, rewards: capReward.res, score: capReward.score,
            primary: capReward.primary, mission: capReward.mission, text: capReward.text, battle }
        : { win, x: battle.x, y: battle.y });
      this.emit('change');
      this.checkEnd();
    }

    /* v12 · 점령 보상 — 점령 순간 자원·점수·임무를 실제로 지급하고 UI에 넘길 값을 만든다.
     *   주 자원 = max(최소치, 타일 생산량 6초분) · 부 자원 = 주 자원의 30% · 점수 5~15점. */
    captureRewardAmount(tile) {
      const R = YD.CAPTURE_REWARD || {};
      const tt = (tile && YD.TILE_TYPES[tile.t]) || {};
      const lv = (tile && tile.lv) || 1;
      const res = { food: 0, wood: 0, iron: 0, scroll: 0 };
      const primary = tt.resource || 'food';
      const prod6 = (tt.yield || 0.20) * (1 + 0.35 * (lv - 1)) * (R.prodSec || 6);
      const main = Math.max(Math.round((R.base || 6) + (R.perLv || 3) * lv), Math.round(prod6));
      res[primary] = Math.max(1, main);
      ['food', 'wood', 'iron'].forEach(k => {
        if (k === primary) return;
        res[k] = Math.max((R.otherMin || 2), Math.round(main * (R.otherRatio || 0.30)));
      });
      const score = clamp(Math.round((R.scoreBase || 4) + (R.scorePerLv || 3) * lv), R.scoreMin || 5, R.scoreMax || 15);
      return { primary, res, score, tileName: tt.name || '영지' };
    }
    grantCaptureReward(tile, battle) {
      if (!tile) return null;
      const base = this.captureRewardAmount(tile);
      const mult = (1 + (this.factionBonus().loot || 0)) * ((battle && battle.lootMult) || 1);
      const res = {};
      Object.keys(base.res).forEach(k => { res[k] = Math.round(base.res[k] * mult); });
      Object.keys(res).forEach(k => { if (res[k]) this.s.res[k] = (this.s.res[k] || 0) + res[k]; });
      const score = base.score;
      this.s.captureBonus = (this.s.captureBonus || 0) + score;
      const ms = this.missionState();
      const cur = ms && ms.current;
      const bits = [];
      ['wood', 'food', 'iron', 'scroll'].forEach(k => {
        if (!res[k]) return;
        const icon = k === 'wood' ? '🪵' : k === 'food' ? '🌾' : k === 'iron' ? '⛏' : '📜';
        bits.push(`${icon} ${this.label(k)} +${res[k]}`);
      });
      bits.push(`+${score}점`);
      if (cur) bits.push(`임무 ${Math.min(cur.raw, cur.need)}/${cur.need}`);
      return {
        tileName: base.tileName, res, score, primary: base.primary,
        mission: cur ? { name: cur.name, value: Math.min(cur.raw, cur.need), need: cur.need } : null,
        text: bits.join(' · '),
        short: [res[base.primary] ? `+${this.label(base.primary)} ${res[base.primary]}` : '', `+${score}점`].filter(Boolean).join(' '),
      };
    }

    /* --- 돌발 이벤트 공략 결과 --- */
    finishEventBattle(battle) {
      const tl = battle.tl, sq = battle.sq, ev = battle.event;
      const win = tl.winner === 'a';
      const E = ev ? (YD.EVENTS.find(e => e.id === ev.type) || {}) : {};
      this.s.stats.wins += win ? 1 : 0;
      this.s.stats.losses += win ? 0 : 1;
      if (win) {
        const keep = Math.max(0.05, Math.min(1, tl.a.hp / Math.max(1, tl.a.maxHp)));
        sq.count = Math.max(1, Math.round(sq.count * (0.72 + 0.28 * keep)));
        sq.hp = Math.min(sq.count * this.hpPer(sq), Math.max(this.hpPer(sq) * sq.count * 0.18, tl.a.hp));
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
        if (tile.t === 'ruin') { tile.rl = Math.max(tile.rl, 1); tile.gm = 1; }
        if (battle.sq) {
          battle.sq.count = Math.max(1, Math.round(battle.sq.count * 0.5));
          battle.sq.hp = this.hpPer(battle.sq) * battle.sq.count * 0.45;
          const home = this.baseTile('p');
          battle.sq.x = home.x; battle.sq.y = home.y; battle.sq.state = 'idle';
        }
        this.pushLog(`${ai.name}이(가) (${x},${y}) ${this.tileName(x, y)} 점령${prev === 'p' ? ' — 내 영지 상실!' : ''}`, prev === 'p' ? 'lose' : 'ai');
        if (tile.t === 'ruin') {
          const site = this.ruinSite(x, y);
          if (site && site.buff) {
            this.pushLog(`${ai.name}이(가) 유적 ${site.name}을(를) 차지했습니다 — ${site.buff.name}: ${site.buff.short}`, 'warn');
            this.emit('relic', { gain: false, x, y, site, buff: site.buff, owner: ai.id, prevOwner: prev });
          }
        }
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
        if (tile.t === 'ruin' && !tile.owner) {
          const GR = YD.RUIN_GRIND || { step: 0.22, floor: 0.35 };
          tile.gm = Math.max(GR.floor, +((tile.gm || 1) - GR.step).toFixed(2));
          this.pushLog(`유적 수호군이 지쳤습니다 — 수호군 ${Math.round(tile.gm * 100)}%`, 'ai');
        }
        this.emit('defendWin', { x, y });
      }
      this.emit('change');
      this.checkEnd();
    }

    /* --- v4 · 적 장수 생포 · 등용 --- */
    captureChance(battle) {
      const tile = battle && battle.tile;
      if (!tile) return 0;
      const owner = battle.defender;
      if (!owner || owner === 'p') return 0;
      let c = 0;
      const cmd = battle.def && battle.def.commander;
      if (tile.t === 'base') c = 1;
      else if (cmd) c = (YD.COMMANDER && YD.COMMANDER.eliteCapture) || 0.55;
      else {
        const d = battle.def || {};
        if ((d.level || 1) >= 3 && (d.count || 0) >= 15) c = 0.45;
      }
      return Math.min(1, c * (1 + (this.factionBonus().captureChance || 0)));
    }
    officerCandidates(ownerId) {
      const f = YD.FACTIONS.find(x => x.id === ownerId || x.aiId === ownerId) || {};
      const ai = this.s.ai.find(a => a.id === ownerId) || {};
      const list = (ai.officers && ai.officers.length ? ai.officers : (f.officers || []));
      return list.filter(id => YD.HEROES.some(h => h.id === id) && !this.s.heroesOwned.includes(id));
    }
    tryCapture(battle) {
      const chance = this.captureChance(battle);
      const cmd = battle && battle.def && battle.def.commander;
      if (chance <= 0 || Math.random() > chance) {
        if (cmd) {
          const h = YD.HEROES.find(x => x.id === cmd);
          if (h) this.pushLog(`⚔ 지휘관 ${h.name}이(가) 포위를 뚫고 달아났습니다`, 'ai');
        }
        return null;
      }
      return this.offerCapture(battle.defender, battle, cmd);
    }
    offerCapture(ownerId, battle, heroId) {
      const pool = this.officerCandidates(ownerId);
      if (!pool.length) return null;
      const pick = (heroId && pool.includes(heroId)) ? heroId : pool[Math.floor(Math.random() * pool.length)];
      const f = YD.FACTIONS.find(x => x.id === ownerId || x.aiId === ownerId) || {};
      const tile = battle && battle.tile;
      const elite = !!(tile && tile.t !== 'base');
      const h = YD.HEROES.find(x => x.id === pick);
      this.s.pendingCapture = {
        heroId: pick, faction: ownerId, factionName: f.faction || '적군', elite,
        x: battle ? battle.x : 0, y: battle ? battle.y : 0,
      };
      this.pushLog(`⚔ ${f.faction || '적군'}의 장수 ${h.name}을(를) 사로잡았습니다 — 등용 여부를 결정하세요`, 'hero');
      this.emit('captureOffer', this.s.pendingCapture);
      return this.s.pendingCapture;
    }
    resolveCapture(recruit) {
      const pc = this.s && this.s.pendingCapture;
      if (!pc) return null;
      this.s.pendingCapture = null;
      const h = YD.HEROES.find(x => x.id === pc.heroId);
      if (!h) return null;
      if (recruit) {
        if (!this.s.heroesOwned.includes(h.id)) {
          this.s.heroesOwned.push(h.id);
          this.s.heroPool = (this.s.heroPool || []).filter(id => id !== h.id);
          if (global.YJMeta) global.YJMeta.collect('heroes', h.id);
          const put = this.autoAssignHero(h.id);
          this.s.stats.captures = (this.s.stats.captures || 0) + 1;
          this.pushLog(`🎖 ${h.name} 등용!${put ? ' → ' + put.text + ' 배치' : ' (빈 부대 없음 — [부대] 탭에서 배치)'}`, 'hero');
          this.emit('heroUnlock', h, put);
        }
        this.emit('captureResolved', { recruit: true, hero: h });
        this.emit('change');
        this.checkEnd();
        return { recruit: true, hero: h };
      }
      const reward = pc.elite
        ? { food: YD.CAPTURE.eliteFood, iron: YD.CAPTURE.eliteIron }
        : { food: YD.CAPTURE.food, iron: YD.CAPTURE.iron };
      Object.keys(reward).forEach(k => { this.s.res[k] = (this.s.res[k] || 0) + reward[k]; });
      this.pushLog(`🚪 ${h.name}을(를) 추방 — 식량 +${reward.food} · 철 +${reward.iron}`, 'army');
      this.emit('captureResolved', { recruit: false, hero: h, reward });
      this.emit('change');
      this.checkEnd();
      return { recruit: false, hero: h, reward };
    }
    forceCapture(factionId) {
      const ai = this.s.ai.find(a => a.alive) || {};
      const id = factionId || ai.id || 'wei';
      return this.offerCapture(id, { x: 10, y: 10, tile: { t: 'base' } });
    }
    captureLoot(tile, mult) {
      if (!tile) return null;
      const lv = tile.lv || 1;
      const m = (1 + (this.factionBonus().loot || 0)) * (mult || 1);
      return {
        food: Math.round((8 + lv * 4) * m),
        wood: Math.round((6 + lv * 3) * m),
        iron: Math.round((4 + lv * 2) * m),
      };
    }

    /* --- v4 · 군주 책략 (전투 중 실시간 개입) --- */
    battleSides(b) { return b && b.pSide === 'b' ? { mine: 'b', foe: 'a' } : { mine: 'a', foe: 'b' }; }
    battleNow(b) {
      const t = Math.max(0, Math.min(b.t || 0, b.tl.dur));
      const i = Math.min(b.tl.frames.length - 1, Math.floor(t / 0.1));
      const f = b.tl.frames[i] || b.tl.frames[b.tl.frames.length - 1] || { ah: 0, bh: 0, ar: 0, br: 0 };
      return { t, a: f.ah, b: f.bh, ar: f.ar, br: f.br };
    }
    /* v5 — 전투 종료 직전(적 전멸 후) 책략을 누르면 0피해가 되던 타이밍 버그 방지 */
    canUseStrategy(id) {
      const b = this.s && this.s.activeBattle;
      if (!b) return { ok: false, why: '진행 중인 전투가 없습니다', state: 'none' };
      const sides = this.battleSides(b);
      const now = this.battleNow(b);
      const foeHp = sides.foe === 'a' ? now.a : now.b;
      const mineHp = sides.mine === 'a' ? now.a : now.b;
      if (b.done || now.t >= b.tl.dur - 1e-6) return { ok: false, why: '전투가 끝났습니다', state: 'over' };
      if (foeHp <= 0.5) return { ok: false, why: '적이 이미 전멸했습니다', state: 'dead' };
      if (mineHp <= 0.5) return { ok: false, why: '아군이 이미 전멸했습니다', state: 'dead' };
      const left = Math.max(0, (b.stratReadyAt || 0) - now.t);
      if (left > 0.05) return { ok: false, why: `책략 준비 중 (${left.toFixed(1)}초)`, state: 'cd', left };
      return { ok: true, left: 0, state: 'ready' };
    }
    useStrategy(id, opts) {
      opts = opts || {};
      const b = this.s && this.s.activeBattle;
      if (!b || b.done) { if (!opts.auto) this.emit('deny', '진행 중인 전투가 없습니다'); return false; }
      const chk = this.canUseStrategy(id);
      if (!chk.ok) { if (!opts.auto) this.emit('deny', chk.why); return false; }
      const now = chk.state === 'ready' ? Math.max(0, Math.min(b.t, b.tl.dur)) : 0;
      const list = this.strategyList();
      const S = list.find(x => x.id === id) || list.find(x => x.id === this.s.strategy) || list[0];
      const forces = b.forces;
      if (!forces) { this.emit('deny', '전투 정보가 없습니다'); return false; }
      this.s.strategy = S.id;
      const prev = (b.tl.strategies || []).slice();
      const cmds = prev.map(x => ({ id: x.id, t: x.t, side: x.side }));
      const pre = simulateBattle(forces.a, forces.b, { until: now, commands: cmds.slice(), wind: !!this.season().wind, playerSide: b.pSide || 'a' });
      const idx = Math.max(0, Math.min(b.tl.frames.length - 1, Math.floor(now / 0.1)));
      const frames = b.tl.frames.slice(0, idx + 1);
      const post = simulateBattle(forces.a, forces.b, {
        t0: now, carry: pre.state, frames,
        log: b.tl.log.filter(l => l.t <= now + 0.001),
        events: b.tl.events.slice(), skills: (b.tl.skills || []).slice(),
        strategy: { id: S.id, side: b.pSide || 'a' }, noTags: true, wind: !!this.season().wind,
        playerSide: b.pSide || 'a',
        strategyBonus: { a: this.strategyBonusFor(b.teamA || 'p'), b: this.strategyBonusFor(b.teamB) },
        strategies: prev.concat([{ id: S.id, t: now, side: b.pSide || 'a', name: S.name, icon: S.icon }]),
      });
      b.tl = post;
      b.stratReadyAt = now + (YD.STRATEGY_CD || 9);
      b._bf = null;
      if (S.loot) b.lootMult = Math.max(b.lootMult || 1, 1 + S.loot);
      this.pushLog(`👑 ${opts.auto ? '자동 책략' : '군주 책략'} · ${S.name} 발동!`, 'win');
      this.emit('strategy', { id: S.id, name: S.name, battle: b, auto: !!opts.auto });
      this.emit('change');
      return true;
    }
    /* v10 · 군주 책략 자동 발동 — s.autoStrategy가 켜져 있으면 전투 중 READY가 되는 순간 스스로 누른다.
     *   조건: 개전 0.8초 이후 · 아직 승패 미결(양쪽 생존) · 적 체력이 충분히 남아 있을 때(자폭 낭비 방지).
     *   사용자는 전투 카드의 [자동] 토글로 1탭에 끄고 직접 타이밍을 잡을 수 있다. */
    autoStrategyTick() {
      const s = this.s;
      if (!s || !s.autoStrategy) return;
      const b = s.activeBattle;
      if (!b || b.done || !b.tl) return;
      const A = YD.AUTO_STRATEGY || {};
      if ((b.t || 0) < (A.minTime || 0.8)) return;
      const chk = this.canUseStrategy(s.strategy);
      if (!chk.ok || chk.state !== 'ready') return;

      const sides = this.battleSides(b);
      const now = this.battleNow(b);
      const foeHp = sides.foe === 'a' ? now.a : now.b;
      const mineHp = sides.mine === 'a' ? now.a : now.b;
      const foeMax = (sides.foe === 'a' ? b.tl.a.maxHp : b.tl.b.maxHp) || 1;
      const mineMax = (sides.mine === 'a' ? b.tl.a.maxHp : b.tl.b.maxHp) || 1;
      if (foeHp / foeMax < (A.foeFloor || 0.22)) return;   // 거의 끝난 전투에는 아낀다
      if (mineHp / mineMax < (A.needMine || 0.06)) return;  // 내가 전멸 직전이면 의미 없다
      this.useStrategy(s.strategy, { auto: true });
    }
    setAutoStrategy(on) {
      if (!this.s) return false;
      this.s.autoStrategy = on === undefined ? !this.s.autoStrategy : !!on;
      this.emit('change');
      this.save(true);
      return this.s.autoStrategy;
    }
    /* v11 · 전투 팝업 간소화 — 기본 ON.
     *   일반 영지 교전(자동 부대 포함)은 큰 전투 카드를 자동으로 열지 않고 지도 위 미니 배지로 보여 준다.
     *   유적 · 본진 · 지휘관/생포 · 돌발 이벤트처럼 굵직한 전투만 자동으로 큰 카드를 연다.
     *   팝업이 닫혀 있어도 전투 재생·자동 책략·승패·전리품 처리는 엔진에서 그대로 돈다. */
    battleIsImportant(b) {
      if (!b) return false;
      const tile = b.tile || (b.x != null ? this.tile(b.x, b.y) : null) || {};
      if (b.kind === 'event') return true;                 // 황건적·보급 마차 등 돌발 이벤트
      if (tile.t === 'ruin') return true;                  // 유적 쟁탈
      if (tile.t === 'base') return true;                  // 적 본진 공성 · 내 본진 방어
      if (b.def && (b.def.commander || b.def.hero)) return true;  // 적 지휘관 · 생포 이벤트
      if (b.kind === 'ai') return true;                    // 내 영지 방어전
      if (b.auto === false) return true;                   // v12 — 내가 직접 수동 출진한 전투
      if (tile.owner && tile.owner !== 'p') return true;   // v12 — 적 영지 공성
      const I = YD.IMPORTANT || {};
      const foe = (b.def && b.def.count) || (b.tl && b.tl.b && b.tl.b.count) || 0;
      if (foe >= (I.foeCount || 15)) return true;          // v12 — 예상 접전(적 15명 이상)
      if (b.tl && b.tl.a) {
        const loss = Math.max(0, 1 - (b.tl.a.hp || 0) / Math.max(1, b.tl.a.maxHp || 1));
        if (loss >= (I.lossRatio || 0.25)) return true;    // v12 — 내 병력 25% 이상 손실
      }
      return false;
    }
    isQuietBattle(b) {
      if (!b) return false;
      if (!this.s || this.s.quietBattle === false) return false;
      return !this.battleIsImportant(b);
    }
    setQuietBattle(on) {
      if (!this.s) return false;
      this.s.quietBattle = on === undefined ? this.s.quietBattle === false : !!on;
      this.emit('change');
      this.save(true);
      return this.s.quietBattle;
    }

    /* v12 · 본진 위기 경보 — 적 군세가 본진 반경 2칸 이내로 접근하거나 본진에서 교전 중이면
     *   UI가 상단에 붉은 배너(⚠️ 본진 위협! + [본진 보기])를 띄운다. */
    baseThreat() {
      const s = this.s;
      if (!s) return null;
      const base = this.baseTile('p');
      const out = { x: base.x, y: base.y, threat: false, kind: null, dist: 99, aiName: '', left: 0, to: null, battle: false };
      const b = s.activeBattle;
      if (b && !b.done && b.tile && b.tile.t === 'base' && b.tile.owner === 'p') {
        out.threat = true; out.kind = 'battle'; out.dist = 0; out.battle = true;
        out.aiName = this.factionName(b.attacker) || '적군';
      }
      (s.aiMarches || []).forEach(m => {
        if (!m || !m.to) return;
        const d = Math.abs(m.to.x - base.x) + Math.abs(m.to.y - base.y);
        if (d > 2) return;
        if (out.battle) return;                       // 이미 본진 교전 중이면 그게 우선
        if (d < out.dist) {
          out.dist = d; out.threat = true; out.kind = 'march';
          out.left = Math.max(0, (m.dur || 0) - (m.t || 0));
          out.to = { x: m.to.x, y: m.to.y };
          const ai = (s.ai || []).find(a => a.id === m.ai) || {};
          out.aiName = ai.name || '적군';
        }
      });
      return out;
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
      let dur = opts.dur || clamp(4 + dist * 0.30 + Math.random() * 1.2, 4, 8);
      dur /= 1 + (this.relicBuff(ai.id).march || 0);   // v7 허창 — 그 세력의 행군 속도
      const m = {
        id: 'am' + (s.marchSeq++), ai: ai.id, from,
        to: { x, y }, t: 0, dur, color: ai.color, power: ai.power, relic: !!opts.relic,
      };
      s.aiMarches.push(m);
      const tile = this.tile(x, y);
      const isPlayer = !!tile && tile.owner === 'p';
      const isRuin = !!tile && tile.t === 'ruin';
      if (isRuin && opts.relic) {
        this.pushLog(`${ai.name}이(가) 유적 ${this.ruinName(x, y)} 원정군을 보냈습니다 — ${Math.round(dur)}초`, isPlayer ? 'warn' : 'ai');
        this.emit('alarm', { aiId: ai.id, aiName: ai.name, color: ai.color, x, y, dur, march: m, relic: true });
      } else if (isPlayer || isRuin) {
        this.pushLog(`⚠ ${ai.name} 군세가 (${x},${y}) ${this.tileName(x, y)} 방면으로 행군 중 — ${Math.round(dur)}초`, 'warn');
        this.emit('alarm', { aiId: ai.id, aiName: ai.name, color: ai.color, x, y, dur, march: m });
      } else {
        this.pushLog(`${ai.name} 군세가 (${x},${y})로 행군을 시작했습니다`, 'ai');
      }
      this.emit('change');
      return m;
    }
    /* v7 — AI가 실제로 보낼 군세(병력·레벨·전투력). 유적 원정은 별도로 두껍다. */
    aiMarchForce(ai, relic) {
      const AIn = YD.AI || {};
      /* v7 — 시간이 흐르면 AI 군세도 커진다(사람 병력이 커지는 만큼). 후반에도 행군이 위협이 되게. */
      const tRamp = (this.s.clock || 0) / (AIn.countClockDiv || 60);
      let count = clamp(Math.round((AIn.marchCountBase || 6) + (ai.power || 0) * (AIn.marchCountMul || 0.42) + tRamp), 5, AIn.marchCountCap || 52);
      if (relic) count = clamp(Math.round((AIn.relicBase || 26) + (ai.power || 0) * (AIn.relicPowerMul || 0.95) + (this.s.clock || 0) / (AIn.relicClockDiv || 55)), 12, AIn.relicCap || 104);
      const level = clamp(1 + Math.floor((ai.power || 0) / (AIn.marchLevelDiv || 18)), 1, 5);
      const U = YD.UNITS[ai.unit || 'cavalry'] || YD.UNITS.shield;
      const power = count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (level - 1) * 0.1);
      return { count, level, power };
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
      const mf = this.aiMarchForce(ai, !!m.relic);
      const atkForce = { unit, count: mf.count, level: mf.level, hero: null, gear: {}, name: `${ai.name} 군세`, mods: this.modsFor(ai.id) };
      const def = this.tileDefenseForce(tile, x, y);
      const defForce = {
        unit: def.unit, count: def.count, level: def.level, hero: def.hero || null,
        gear: def.gear || {}, hp: def.hp != null ? def.hp : null,
        name: def.commander ? `${(YD.HEROES.find(x => x.id === def.commander) || {}).name || '장수'} 부대` : def.name,
        mods: this.modsFor(tile.owner),
      };
      const aiCmds = this.aiDefCommands(tile, def);
      const isPlayer = tile.owner === 'p';
      const tl = simulateBattle(atkForce, defForce, {
        wind: !!this.season().wind, playerSide: isPlayer ? 'b' : 'a',
        commands: aiCmds, strategies: aiCmds,
        strategyBonus: { a: this.strategyBonusFor(ai.id), b: this.strategyBonusFor(tile.owner) },
      });
      const battle = {
        id: ++s.battleSeq, tl, t: 0, x, y, tile, def,
        kind: 'ai', march: m, sq: stationed || null,
        attacker: ai.id, defender: tile.owner || 'neutral',
        aName: atkForce.name, bName: defForce.name,
        aUnit: atkForce.unit, bUnit: defForce.unit, teamA: ai.id, teamB: tile.owner || null,
        heroA: null, heroB: def.hero || null,
        colorA: ai.color, colorB: this.playerColor(),
        pSide: isPlayer ? 'b' : 'a', event: null, done: false,
        forces: { a: atkForce, b: defForce },
        strategies: [], stratReadyAt: 0,
      };
      // v5 — 플레이어가 관여하지 않은 AI끼리의 교전은 연출 없이 즉시 결산한다.
      //   (전투 카드가 계속 떠 있어 플레이어가 명령을 못 내리던 문제 해결)
      if (!isPlayer && tile.t !== 'ruin') {
        battle.done = true; battle.t = tl.dur;
        this.finishAiBattle(battle);
        return null;
      }
      if (s.activeBattle && !s.activeBattle.done) {
        const prev = s.activeBattle;
        prev.done = true; prev.t = prev.tl.dur;
        this.finishBattle(prev);
      }
      battle.quiet = this.isQuietBattle(battle);
      s.activeBattle = battle;
      s.stats.battles++;
      if (isPlayer) this.pushLog(`${ai.name} 군세가 (${x},${y}) ${this.tileName(x, y)} 공격!`, 'lose');
      this.emit('battle', battle);
      return battle;
    }

    aiTick(dt) {
      const s = this.s;
      const AI = YD.AI || {};
      if (!s.aiMarches) s.aiMarches = [];
      // 1) 진행 중인 행군 → 도착 시 실제 교전
      for (let i = s.aiMarches.length - 1; i >= 0; i--) {
        const m = s.aiMarches[i];
        if (s.activeBattle && !s.activeBattle.done) continue; // 전투 연출이 끝날 때까지 대기
        m.t += dt;
        if (m.t >= m.dur) { s.aiMarches.splice(i, 1); this.resolveAiMarch(m); }
      }

      // 2) 새 행군 결정
      const myTiles = s.tiles.filter(t => t.owner === 'p').length;
      const band = Math.max(1, Math.min((AI.bandMax || 2), 1 + Math.max(0, myTiles - (AI.bandRef || 110)) * (AI.bandRate || 0)));
      // v6 · 견제 편향 — 땅을 많이 가진 자가 더 많은 표적이 되고, 옹립된 세력은 덜 조여진다
      const ownedTotal = s.tiles.filter(t => t.owner).length || 1;
      const myShare = myTiles / ownedTotal;
      const pBiasMul = Math.max(0.4, Math.min(1.9, 0.45 + myShare * 2.4));
      s.ai.forEach(ai => {
        if (!ai.alive) return;
        /* v7 — 유적을 가진 AI는 그 버프만큼 빨리 크고, 유적 패권이 걸리면 나머지 세력이 연합해 힘을 키운다 */
        const rb0 = this.relicBuff(ai.id);
        const relicGrow = 1 + (rb0.resAll || 0) * (AI.relicBuffPower || 0.6) + 0.05 * (rb0.count || 0);
        const coalition = (s.relicHold && s.relicHold.team) ? 1.55 : 1;
        ai.power += dt * (AI.powerRate || 0.07) * (ai.alive ? band : 1) * relicGrow * coalition;
        ai.next -= dt;
        if (ai.next > 0) return;
        const ownCount = s.tiles.filter(t => t.owner === ai.id).length;
        ai.next = Math.max(AI.nextMin || 10, (AI.nextBase || 15) + ownCount * (AI.nextPerTile || 0.8) - ai.aggression * 5) + Math.random() * 5;
        if (s.aiMarches.filter(m => m.ai === ai.id).length >= (ai.power > 90 ? 2 : 1)) return; // 고성장 세력은 2개 행군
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
            if (this.isBlocked(t)) return;   // v4 하천·협곡은 겨울에만 통행
            const key = nx + ',' + ny;
            if (!cands.has(key)) cands.set(key, { x: nx, y: ny, t });
          });
        });
        /* v7 — 유적 원정군은 두 칸 너머까지 간다. 유적만은 인접하지 않아도 공략 가능. */
        if (this.ruinsOpen() && this.s.clock >= (AI.relicAt || 900)) {
          s.tiles.forEach((t, i) => {
            if (t.t !== 'ruin' || t.owner === ai.id) return;
            const x = i % W, y = Math.floor(i / W);
            const near = own.some(j => Math.abs((j % W) - x) + Math.abs(Math.floor(j / W) - y) <= 2);
            if (!near) return;
            const key = x + ',' + y;
            if (!cands.has(key)) cands.set(key, { x, y, t });
          });
        }
        const list = [...cands.values()];
        if (!list.length) return;
        /* v7 — 유적 쟁탈전: 가을 개방 이후에는 유적이 최우선 표적이고,
         *   남의 유적은 더 높은 점수로 되찾으러 온다. */
        const relicWar = this.ruinsOpen() && this.s.clock >= (AI.relicAt || 900);
        const ruinScore = t => {
          if (t.t !== 'ruin') return 0;
          if (!relicWar) return 60;
          const p3 = !!(this.s.relicHold && this.s.relicHold.team === 'p');
          return t.owner ? ((AI.relicEnemyScore || 240) + (p3 && t.owner === 'p' ? 260 : 0)) : (AI.relicScore || 170);
        };
        list.sort((p, q) => {
          const pb = (p.t.owner === 'p' ? (8 + ai.aggression * 20) * pBiasMul : 0);
          const qb = (q.t.owner === 'p' ? (8 + ai.aggression * 20) * pBiasMul : 0);
          const sp = ruinScore(p.t) + p.t.lv * 4 + pb + Math.random() * 6;
          const sq2 = ruinScore(q.t) + q.t.lv * 4 + qb + Math.random() * 6;
          return sq2 - sp;
        });
        const pick = list[0];
        const def = this.tileDefenseForce(pick.t, pick.x, pick.y);
        const U = YD.UNITS[def.unit];
        const defPower = def.count * (U.hp * 0.30 + U.atk * 1.5) * (1 + (def.level - 1) * 0.1);
        const myPower = ai.power * 22;
        const isPlayerTile = pick.t.owner === 'p';
        const isBase = pick.t.t === 'base';
        const isRuin = pick.t.t === 'ruin';
        const need = isBase ? 3.4 : (isRuin ? (AI.relicNeed || 1.05) : (isPlayerTile ? 1.25 : 1.1));
        // 유적 원정군은 병력이 두꺼워 실제 전투력이 myPower보다 크다
        const myPowerR = isRuin ? this.aiMarchForce(ai, true).power : myPower;
        if (myPowerR < defPower * need) {
          const raid = isPlayerTile && !isBase && myPower > defPower * 0.5 && Math.random() < 0.18;
          if (!raid) {
            if (isPlayerTile && myPower > defPower * 0.7) {
              this.pushLog(`${ai.name}이(가) (${pick.x},${pick.y})를 노리고 있습니다`, 'warn');
            }
            return;
          }
        }
        if (isRuin && (this.s.clock < (AI.relicAt || 900) || ai.power < (AI.relicPowerGate || 20))) return;
        if (isPlayerTile && Math.random() > (isBase ? 0.35 : 0.7) && !isRuin) return;   // 유적은 이 확률 필터를 통과한다
        // v5 — 개막 유예: 첫 4분은 플레이어를 노리지 않고, 10분까지는 절반만 노린다
        if (isPlayerTile && this.s.clock < 240) return;
        if (isPlayerTile && this.s.clock < 600 && Math.random() < 0.5) return;
        this.startAiMarch(ai, pick.x, pick.y, { relic: isRuin });
        ai.power = Math.max(6, ai.power * (isRuin ? 0.99 : 0.97));
      });

      // 3) AI 유적 증축 — v7: 타이머로 한 단계씩, 최대 Lv.6까지만.
      //    (예전에는 매 틱마다 올라가 AI 유적이 순식간에 Lv.10이 되고, 빼앗으면 즉시 승리하는 구멍이 있었다)
      if (!this._aiRuinAt || this.s.clock - this._aiRuinAt >= 60) {
        this._aiRuinAt = this.s.clock;
        const cand = s.tiles.filter(t => t.t === 'ruin' && t.owner && t.owner !== 'p' && t.rl < 6);
        if (cand.length) {
          const t = cand[Math.floor(Math.random() * cand.length)];
          const ai = s.ai.find(a => a.id === t.owner);
          if (ai && ai.alive && ai.power > 25) { t.rl++; }
        }
      }
    }

    /* v7 — AI 유적 원정대. 일반 행군 결정과 별도로, 가을 이후 일정 주기마다
     *   가까운 유적(내 유적 우선)을 노려 원정군을 보낸다. 쟁탈전이 끊기지 않게 하는 장치. */
    aiRelicTick(dt) {
      const s = this.s, AI = YD.AI || {};
      if (!s || !this.ruinsOpen() || s.clock < (AI.relicAt || 900)) return;
      const relics = this.relicList();
      s.ai.forEach((ai, idx) => {
        if (!ai.alive || ai.power < (AI.relicPowerGate || 20)) return;
        if (ai.relicNext == null) ai.relicNext = 12 + idx * 6;
        ai.relicNext -= dt;
        if (ai.relicNext > 0) return;
        ai.relicNext = 24 + Math.random() * 18;
        if (this.aiIsMarching(ai.id) && ai.power < 90) return;
        // 원정군은 전국 어디든 유적을 노린다 (멀수록 행군이 길다)
        const reach = relics.filter(r => r.owner !== ai.id);
        if (!reach.length) return;
        const holdTeam = (s.relicHold && s.relicHold.team) || null;
        reach.sort((a, b) => {
          const sa = (a.owner === 'p' ? 40 : a.owner ? 20 : 10) + (holdTeam === 'p' && a.owner === 'p' ? 30 : 0);
          const sb = (b.owner === 'p' ? 40 : b.owner ? 20 : 10) + (holdTeam === 'p' && b.owner === 'p' ? 30 : 0);
          return sb - sa;
        });
        const force = this.aiMarchForce(ai, true).power;
        const target = reach.find(r => force >= this.tilePower(r.x, r.y) * (AI.relicNeed || 0.95));
        this._relTry = this._relTry || { sent: 0, weak: 0, none: 0 };
        if (!target) { this._relTry.weak++; return; }
        this._relTry.sent++;
        this.startAiMarch(ai, target.x, target.y, { relic: true });
        ai.power = Math.max(6, ai.power * 0.985);
      });
    }

    /* --- 종료 판정 --- */
    checkEnd() {
      if (this.s.over) return;
      if (this.s.pendingCapture) return;   // 생포 모달 결정 후 결산
      const s = this.s;
      const myRuins = s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin');
      const decisive = this.relicPhase() === 'decisive';
      /* v7 — 유적 3개를 점령해도 바로 끝나지 않는다. 2분(적은 3분)을 지켜야 패권.
       *   하나를 빼았기면 처음부터 다시 센다 — 후반 45분 이후까지 긴장이 이어진다. */
      const hold = this.relicHoldState();
      if (hold.team === 'p' && hold.t >= hold.need) {
        const lv10 = myRuins.some(t => t.rl >= YD.RUIN_MAX);
        this.endGame(true, lv10 ? `유적 Lv.${YD.RUIN_MAX}을 지켜 천하의 주인이 되었습니다!`
          : `유적 3개를 ${Math.round(hold.need / 60)}분간 지켜 천하를 통일했습니다!`);
        return;
      }
      if (hold.team && hold.team !== 'p' && hold.t >= hold.need) {
        const ai = s.ai.find(a => a.id === hold.team);
        this.endGame(false, `${ai ? ai.name : '적 세력'}이(가) 유적 3개를 지켜 패권을 차지했습니다`); return;
      }
      if (s.ai.every(a => !a.alive)) { this.endGame(true, '모든 적 본진을 함락했습니다!'); return; }
      const base = s.tiles.find(t => t.t === 'base' && t.owner === 'p');
      if (!base) { this.endGame(false, `${this.player().place} 본진이 함락되었습니다`); return; }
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

    /* --- v6 · 세력별 임무 --- */
    missionDef() { return (YD.MISSIONS && YD.MISSIONS[this.factionKey()]) || null; }
    missionValue(goal) {
      const g = goal || {};
      const st = this.s.stats || {};
      switch (g.type) {
        case 'tiles': return this.countTiles('p');
        case 'heroes': return (this.s.heroesOwned || []).length;
        case 'ruins': return this.s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin').length;
        case 'ruinlv': return this.s.tiles.reduce((a, t) => (t.owner === 'p' && t.t === 'ruin' ? Math.max(a, t.rl) : a), 0);
        case 'wins': return st.wins || 0;
        case 'enemyCap': return st.enemyCap || 0;
        case 'bases': return (this.s.ai || []).filter(a => !a.alive).length;
        case 'commanders': return st.commanders || 0;
        case 'defends': return st.defends || 0;
        case 'gear': return this.s.squads.filter(sq => sq.gear && Object.keys(sq.gear).length > 0).length;
        case 'forts': return (this.s.forts || []).length;
        case 'soldiers': return this.s.squads.reduce((a, sq) => a + (sq.count || 0), 0);
        case 'squads': return this.s.squads.length;
        case 'res': return Math.floor((this.s.res.food || 0) + (this.s.res.wood || 0) + (this.s.res.iron || 0));
        case 'spot': { const t = this.tile(g.x, g.y); return t && t.owner === 'p' ? 1 : 0; }
        case 'building': return ((this.s.buildings[g.key] || {}).lv) || 0;
      }
      return 0;
    }
    missionState() {
      const def = this.missionDef();
      if (!def) return null;
      const st = this.s.missions || (this.s.missions = { stage: 0 });
      const stages = def.stages.map((s, i) => {
        const need = s.goal.n || 1;
        const value = this.missionValue(s.goal);
        return { index: i, name: s.name, goal: s.goal, value: Math.min(value, need), raw: value, need,
          ok: i < st.stage || value >= need, done: i < st.stage };
      });
      const cur = st.stage < stages.length ? stages[st.stage] : null;
      return { title: def.title, icon: def.icon, crest: def.crest, color: def.color, motto: def.motto,
        stage: st.stage, total: stages.length, stages, current: cur, allDone: st.stage >= stages.length };
    }
    /* 1초마다 호출 — 달성하면 즉시 보상 지급 */
    missionTick() {
      const def = this.missionDef();
      if (!def) return;
      const st = this.s.missions || (this.s.missions = { stage: 0 });
      let guard = 0;
      while (st.stage < def.stages.length && guard++ < 4) {
        const s = def.stages[st.stage];
        if (this.missionValue(s.goal) < (s.goal.n || 1)) break;
        st.stage++;
        this.grantMission(s, st.stage);
      }
    }
    grantMission(stageDef, stageNo) {
      const r = stageDef.reward || {};
      const parts = [];
      ['food', 'wood', 'iron', 'scroll'].forEach(k => {
        const v = r[k] || 0;
        if (!v) return;
        this.s.res[k] = (this.s.res[k] || 0) + v;
        parts.push(`${this.label(k)} +${v}`);
      });
      let trId = null;
      if (r.treasure) {
        const pool = YD.TREASURES.filter(t => !this.s.treasuresOwned.includes(t.id));
        if (pool.length) {
          const tr = pool[Math.floor(Math.random() * pool.length)];
          this.addTreasure(tr.id);
          trId = tr.id;
          const T = YD.TREASURES.find(x => x.id === tr.id) || {};
          parts.push(`${T.icon || '🎁'} ${T.name}`);
        } else {
          this.s.res.scroll += 12;
          parts.push('두루마리 +12');
        }
      }
      const def = this.missionDef() || { stages: [] };
      const total = def.stages.length || 3;
      this.pushLog(`🎯 임무 ${stageNo}/${total} 달성 — ${stageDef.name}! ${parts.join(' · ')}`, 'hero');
      this.emit('mission', {
        stage: stageNo, total, name: stageDef.name, reward: parts, treasure: trId,
        allDone: stageNo >= total, color: (def.color || '#e8c86a'), icon: def.icon || '🎯',
      });
      this.emit('change');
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
            this.pushLog(`${YD.UNITS[sq.unit].name} 부대가 (${sq.x},${sq.y})에 방어 주둔했습니다`, 'army');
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

      // v10 · 군주 책략 자동 발동 (자동 토글 ON일 때)
      this.autoStrategyTick();

      // v7 · 유적 패권 카운트다운
      const holdBefore = (s.relicHold && s.relicHold.team) || null;
      const rh = this.relicHoldState();
      if (rh.team) s.relicHold.t += dt;
      if (rh.team !== holdBefore) this.emit('relicHold', this.relicHoldState());

      // 계절 전환
      const si = this.seasonIdx();
      if (this._seasonIdx == null) this._seasonIdx = si;
      if (si !== this._seasonIdx) {
        this._seasonIdx = si;
        const sn = YD.SEASONS[si];
        this.pushLog(`${sn.icon} ${sn.name}이(가) 시작되었습니다 — ${sn.desc}`, 'warn');
        this.emit('season', sn);
      }

      // v9 · 내 부대 자동 진격 (auto=true)
      this.autoTick(dt);

      // AI
      this.aiTick(dt);
      this.aiRelicTick(dt);

      // 돌발 이벤트 (생성 · 소멸)
      this.eventTick(dt);

      // 업적 · 승리 판정 (1초 간격)
      if (!this._lastSec || s.clock - this._lastSec >= 1) {
        this._lastSec = s.clock;
        this.checkAchievements();
        this.missionTick();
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
        tiles: s.tiles.map(t => [t.t, t.lv, t.owner, t.rl || 0, t.gm == null ? 1 : t.gm]),
        buildings: s.buildings, forts: s.forts,
        squads: s.squads.filter(sq => !sq.march || true).map(sq => ({
          id: sq.id, unit: sq.unit, count: sq.count, level: sq.level, x: sq.x, y: sq.y,
          hp: sq.hp, hero: sq.hero, gear: sq.gear, state: sq.state, auto: !!sq.auto,
          march: sq.march ? { from: sq.march.from, to: sq.march.to, t: Math.min(sq.march.t, sq.march.dur), dur: sq.march.dur, defend: !!sq.march.defend, auto: !!sq.march.auto } : null,
          refill: sq.refill,
        })),
        squadSeq: s.squadSeq,
        heroPool: s.heroPool, heroesOwned: s.heroesOwned,
        treasuresOwned: s.treasuresOwned, treasuresActive: s.treasuresActive,
        ai: s.ai, log: s.log.slice(-40), stats: s.stats, achievements: s.achievements,
        missions: s.missions || { stage: 0 },
        relicHold: s.relicHold ? { team: s.relicHold.team, t: s.relicHold.t } : null,
        events: (s.events || []).map(e => ({ id: e.id, type: e.type, x: e.x, y: e.y, born: e.born, life: e.life })),
        nextEvent: s.nextEvent, eventSeq: s.eventSeq,
        aiMarches: (s.aiMarches || []).map(m => ({ id: m.id, ai: m.ai, from: m.from, to: m.to, t: Math.min(m.t, m.dur), dur: m.dur, color: m.color, power: m.power })),
        marchSeq: s.marchSeq, perks: s.perks,
        player: s.player, factionId: s.factionId, strategy: s.strategy || 'fire',
        autoStrategy: s.autoStrategy !== false, quietBattle: s.quietBattle !== false,
        autoRefill: s.autoRefill !== false, captureBonus: s.captureBonus || 0,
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
      this._cm = null;
      const tiles = d.tiles.map(a => ({ t: a[0], lv: a[1], owner: a[2], rl: a[3] || 0, gm: a[4] == null ? 1 : a[4] }));
      this.s = {
        v: 1, seed: d.seed, clock: d.clock, speed: d.speed || 1, paused: false, started: true,
        over: d.over || null, res: d.res, tiles,
        buildings: d.buildings, forts: d.forts || [],
        squads: d.squads.map((sq, i) => Object.assign({}, sq, {
          state: sq.march ? 'march' : 'idle',
          auto: sq.auto != null ? !!sq.auto : i > 0,   // 옛 세이브: 1부대 수동 · 이후 자동
        })),
        squadSeq: d.squadSeq, heroPool: d.heroPool || [], heroesOwned: d.heroesOwned || [],
        treasuresOwned: d.treasuresOwned || [], treasuresActive: d.treasuresActive || [],
        ai: d.ai, log: d.log || [], stats: d.stats || { cap: 0, wins: 0, losses: 0, battles: 0, ruins: 0, defends: 0, events: 0 },
        achievements: d.achievements || [], missions: d.missions || { stage: 0 }, activeBattle: null, battleSeq: 0,
        relicHold: d.relicHold || null,
        events: (d.events || []).map(e => Object.assign({}, e)),
        nextEvent: d.nextEvent == null ? 40 : d.nextEvent, eventSeq: d.eventSeq || 1,
        aiMarches: (d.aiMarches || []).map(m => Object.assign({}, m)),
        marchSeq: d.marchSeq || 1, perks: d.perks || this.perkLevels(),
        player: d.player || (() => { const f = YD.FACTIONS.find(x => x.id === d.factionId) || YD.FACTIONS.find(x => x.player) || YD.FACTIONS[0]; return { id: f.id, faction: f.faction, lordId: f.lord, lord: (YD.LORDS[f.lord] || {}).name || '', place: f.place, color: f.color, emblem: f.emblem, motto: f.motto || '' }; })(),
        factionId: d.factionId || (d.player && d.player.id) || 'p',
        strategy: 'fire', autoStrategy: d.autoStrategy !== false, quietBattle: d.quietBattle !== false, pendingCapture: null,
        autoRefill: d.autoRefill !== false, captureBonus: d.captureBonus || 0,
      };
      // 세력이 확정된 뒤에 기본/저장 책략을 검증한다 (load 시점에는 이전 s가 없다)
      this.s.strategy = this.validStrategy(d.strategy);
      // v9 — 옛 세이브의 모집 풀도 새 규칙(같은 세력 SR/LR)으로 다시 채운다
      this.gachaPool();
      if (this.s.over) this.s.paused = true;
      this.emit('loaded');
      return true;
    }
    validStrategy(id) {
      const list = this.strategyList();
      return list.some(s => s.id === id) ? id : list[0].id;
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
      const site = t.t === 'ruin' ? this.ruinSite(x, y) : null;
      return {
        x, y, tile: t, type: tt, ownerName, owner: t.owner,
        title: this.tileName(x, y), relic: site, relicOwnerBuff: site ? this.relicBuff(t.owner) : null,
        def: { unit: def.unit, unitName: YD.UNITS[def.unit].name, count: def.count, level: def.level, name: def.name,
          commander: def.commander || null, commanderName: def.commanderName || '', guardian: !!def.guardian },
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
