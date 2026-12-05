/*!
 * 삼국지 꼬마 영지전 v2 — 회차 메타 (meta.js)
 * ---------------------------------------------------------------
 * 판이 끝나면 점수에 따라 공적을 지급하고 localStorage 에 영구 저장한다.
 * 공적 상점(영구 특전)과 삼국지 도감(영웅·보물·전용명검·최고 기록)의
 * 저장소 역할만 담당한다. 엔진은 시작 특전을 읽고, UI 는 목록을 그린다.
 *   YJMeta.read() · award(game) · buy(perkId) · collect(kind, id, extra)
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';
  const KEY = 'yj_meta_v1';

  function blank() {
    return {
      v: 1, merits: 0, earned: 0, spent: 0,
      best: null, runs: [],
      heroes: {}, treasures: {}, gear: {},
      perks: {}, starterHero: null, updated: 0,
    };
  }

  function read() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
    const base = blank();
    if (!d || typeof d !== 'object') return base;
    const out = Object.assign(base, d);
    out.runs = Array.isArray(d.runs) ? d.runs.slice(0, 12) : [];
    out.heroes = (d.heroes && typeof d.heroes === 'object') ? Object.assign({}, d.heroes) : {};
    out.treasures = (d.treasures && typeof d.treasures === 'object') ? Object.assign({}, d.treasures) : {};
    out.gear = (d.gear && typeof d.gear === 'object') ? Object.assign({}, d.gear) : {};
    out.perks = (d.perks && typeof d.perks === 'object') ? Object.assign({}, d.perks) : {};
    out.merits = Math.max(0, Math.floor(d.merits || 0));
    return out;
  }

  function write(d) {
    d.updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 저장 공간 부족 무시 */ }
    try { global.dispatchEvent(new CustomEvent('yj:meta', { detail: d })); } catch (e) { }
    return d;
  }

  function addTo(box, id, extra) {
    const now = Date.now();
    const cur = box[id];
    if (!cur) box[id] = Object.assign({ first: now, seen: 1 }, extra || {});
    else {
      cur.seen = (cur.seen || 1) + 1;
      if (extra) Object.keys(extra).forEach(k => { if (k !== 'first') cur[k] = extra[k]; });
    }
  }

  /* ---------- 수집 기록 ---------- */
  function collect(kind, id, extra) {
    if (!id || !['heroes', 'treasures', 'gear'].includes(kind)) return null;
    const d = read();
    addTo(d[kind], String(id), extra);
    return write(d);
  }

  /* ---------- 결산 → 공적 지급 ---------- */
  function award(game) {
    const s = game && game.s;
    if (!s || !s.over) return null;
    const m = (global.YD && YD.MERIT) || {};
    const d = read();
    const pts = game.points('p');
    const tiles = s.tiles.filter(t => t.owner === 'p').length;
    const ruins = s.tiles.filter(t => t.owner === 'p' && t.t === 'ruin').length;
    const bd = {
      points: Math.round(pts * (m.perPoint || 0.0833)),
      win: s.over.win ? (m.win || 120) : (m.lose || 30),
      tiles: tiles * (m.tile || 2),
      ruins: ruins * (m.ruin || 40),
      treasures: s.treasuresOwned.length * (m.treasure || 15),
      heroes: s.heroesOwned.length * (m.hero || 10),
      battles: (s.stats.battles || 0) * (m.battle || 1),
      events: (s.stats.events || 0) * (m.event || 8),
    };
    const total = Object.keys(bd).reduce((a, k) => a + bd[k], 0);
    d.merits += total; d.earned += total;
    const rec = {
      score: pts, win: !!s.over.win, why: s.over.why || '', clock: Math.round(s.clock || 0),
      date: new Date().toISOString(), merits: total, tiles, ruins,
    };
    if (!d.best || rec.score > d.best.score || (rec.win && !d.best.win)) d.best = rec;
    d.runs.unshift(rec);
    d.runs = d.runs.slice(0, 12);
    (s.heroesOwned || []).forEach(id => addTo(d.heroes, id, {}));
    (s.treasuresOwned || []).forEach(id => addTo(d.treasures, id, {}));
    s.squads.forEach(sq => Object.values(sq.gear || {}).forEach(g => {
      if (g && g.name) addTo(d.gear, g.name, { affix: game.equipText ? game.equipText(g) : '', tier: g.tier || 0, id: g.affix || '' });
    }));
    write(d);
    return { total, breakdown: bd, merits: d.merits, best: d.best };
  }

  /* ---------- 공적 상점 ---------- */
  function perkDef(id) {
    return (global.YD && YD.PERKS ? YD.PERKS : []).find(p => p.id === id);
  }
  function level(id) { return read().perks[id] || 0; }
  function nextCost(id) {
    const p = perkDef(id);
    if (!p) return null;
    const lv = level(id);
    if (lv >= p.max) return null;
    return p.cost[Math.min(lv, p.cost.length - 1)];
  }
  function buy(id) {
    const p = perkDef(id);
    if (!p) return { ok: false, why: '없는 특전입니다' };
    const d = read();
    const lv = d.perks[id] || 0;
    if (lv >= p.max) return { ok: false, why: '이미 최대 단계입니다' };
    const cost = p.cost[Math.min(lv, p.cost.length - 1)];
    if (d.merits < cost) return { ok: false, why: `공적 ${cost} 필요 (보유 ${d.merits})` };
    d.merits -= cost; d.spent += cost; d.perks[id] = lv + 1;
    write(d);
    return { ok: true, level: lv + 1, cost, merits: d.merits };
  }
  function setStarterHero(id) {
    const d = read();
    d.starterHero = id || null;
    write(d);
    return d;
  }

  function addMerits(n) {
    const d = read();
    d.merits = Math.max(0, d.merits + Math.round(n || 0));
    d.earned += Math.max(0, Math.round(n || 0));
    write(d);
    return d.merits;
  }
  function reset() { return write(blank()); }

  global.YJMeta = {
    KEY, read, write, collect, award, buy, level, nextCost, perkDef,
    setStarterHero, addMerits, reset,
  };
})(window);
