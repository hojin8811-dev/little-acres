/*!
 * 삼국지-꼬마영지전 v2.0 — 세계 지도 (world.js)
 * ---------------------------------------------------------------
 * 19개 성·관문·거점 + 도로망 + 강·산맥·숲 지형.
 * 좌표는 1500×1150 "세계 단위"이고, 화면은 카메라(줌·이동)로 본다.
 * 점령하면 성의 영향권(반경)이 지도에 세력 색으로 번진다.
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';

  const W = 1500, H = 1150;

  /* 성 유형: capital 본진 · gate 관문 · city 성 · key 천하 요충지 */
  const CASTLES = [
    /* --- 5대 세력 본진 --- */
    { id: 'sinya',  name: '신야',   hanja: '新野', fac: 'shu',  type: 'capital', x: 640, y: 760, lv: 3, wall: 380, gar: 28, infl: 190,
      prod: { food: 1.5, wood: .7, iron: .3 } },
    { id: 'heodo',  name: '허도',   hanja: '許都', fac: 'wei',  type: 'capital', x: 820, y: 340, lv: 3, wall: 380, gar: 28, infl: 190,
      prod: { food: 1.4, wood: .9, iron: .4 } },
    { id: 'sisang', name: '시상',   hanja: '柴桑', fac: 'wu',   type: 'capital', x: 1110, y: 790, lv: 3, wall: 360, gar: 28, infl: 190,
      prod: { food: 1.2, wood: 1.0, iron: .3 } },
    { id: 'jangan', name: '장안',   hanja: '長安', fac: 'dong', type: 'capital', x: 240, y: 250, lv: 3, wall: 380, gar: 28, infl: 190,
      prod: { food: 1.0, wood: .7, iron: .8 } },
    { id: 'eop',    name: '업',     hanja: '鄴',   fac: 'yuan', type: 'capital', x: 900, y: 170, lv: 3, wall: 380, gar: 28, infl: 190,
      prod: { food: 1.4, wood: .9, iron: .4 } },

    /* --- 중립 성 · 관문 · 요충지 --- */
    { id: 'nakyang', name: '낙양',  hanja: '洛陽', type: 'key',   x: 560, y: 370, lv: 4, wall: 340, gar: 32, infl: 210,
      prod: { food: 1.3, wood: .8, iron: .5 } },
    { id: 'heochang', name: '허창', hanja: '許昌', type: 'key',   x: 700, y: 460, lv: 3, wall: 300, gar: 24, infl: 180,
      prod: { food: 1.3, wood: .8, iron: .3 } },
    { id: 'seongdo', name: '성도',  hanja: '成都', type: 'key',   x: 320, y: 610, lv: 4, wall: 340, gar: 26, infl: 200,
      prod: { food: 1.5, wood: .7, iron: .3 } },
    { id: 'geoneop', name: '건업',  hanja: '建業', type: 'key',   x: 1170, y: 600, lv: 4, wall: 340, gar: 26, infl: 200,
      prod: { food: 1.2, wood: 1.1, iron: .3 } },
    { id: 'jeokbyeok', name: '적벽', hanja: '赤壁', type: 'key',  x: 850, y: 640, lv: 3, wall: 280, gar: 20, infl: 165,
      prod: { food: .9, wood: 1.0, iron: .2 } },

    { id: 'sasugwan', name: '사수관', hanja: '汜水關', type: 'gate', x: 390, y: 300, lv: 3, wall: 380, gar: 24, infl: 140,
      prod: { food: .5, wood: .3, iron: .5 } },
    { id: 'horoegwan', name: '호뢰관', hanja: '虎牢關', type: 'gate', x: 690, y: 240, lv: 3, wall: 360, gar: 22, infl: 140,
      prod: { food: .5, wood: .4, iron: .4 } },
    { id: 'hanjung', name: '한중',  hanja: '漢中', type: 'city',  x: 420, y: 450, lv: 2, wall: 260, gar: 20, infl: 150,
      prod: { food: .9, wood: .6, iron: .4 } },
    { id: 'yangyang', name: '양양', hanja: '襄陽', type: 'city',  x: 700, y: 610, lv: 2, wall: 260, gar: 18, infl: 150,
      prod: { food: 1.1, wood: .6, iron: .2 } },
    { id: 'gangneung', name: '강릉', hanja: '江陵', type: 'city', x: 890, y: 760, lv: 2, wall: 260, gar: 18, infl: 150,
      prod: { food: 1.0, wood: .8, iron: .2 } },
    { id: 'suchun', name: '수춘',  hanja: '壽春', type: 'city',  x: 900, y: 520, lv: 2, wall: 260, gar: 18, infl: 150,
      prod: { food: 1.2, wood: .6, iron: .2 } },
    { id: 'habi',   name: '하비',   hanja: '下邳', type: 'city',  x: 1050, y: 450, lv: 2, wall: 260, gar: 16, infl: 150,
      prod: { food: 1.1, wood: .7, iron: .2 } },
    { id: 'nampi',  name: '남피',   hanja: '南皮', type: 'city',  x: 1010, y: 300, lv: 2, wall: 260, gar: 16, infl: 145,
      prod: { food: 1.0, wood: .8, iron: .3 } },
    { id: 'bukpyeong', name: '북평', hanja: '北平', type: 'city', x: 1180, y: 140, lv: 2, wall: 260, gar: 18, infl: 150,
      prod: { food: .9, wood: .8, iron: .4 } },
  ];

  /* 도로망 (무향) — 부대는 이 길을 따라 성과 성 사이를 걷는다 */
  const ROADS = [
    ['jangan', 'sasugwan'], ['sasugwan', 'nakyang'], ['nakyang', 'horoegwan'], ['horoegwan', 'eop'],
    ['nakyang', 'heochang'], ['heochang', 'heodo'], ['heodo', 'eop'], ['heodo', 'nampi'], ['eop', 'nampi'],
    ['eop', 'bukpyeong'], ['nampi', 'bukpyeong'], ['nampi', 'habi'], ['habi', 'suchun'], ['suchun', 'heodo'],
    ['suchun', 'geoneop'], ['geoneop', 'sisang'], ['sisang', 'gangneung'], ['gangneung', 'jeokbyeok'],
    ['jeokbyeok', 'yangyang'], ['yangyang', 'sinya'], ['sinya', 'gangneung'], ['heochang', 'yangyang'],
    ['nakyang', 'hanjung'], ['hanjung', 'seongdo'], ['seongdo', 'gangneung'], ['hanjung', 'yangyang'],
    ['geoneop', 'habi'], ['sinya', 'heochang'],
  ];

  const BY_ID = {};
  CASTLES.forEach(c => { BY_ID[c.id] = c; });

  /* 이웃 · 최단 경로(BFS) — 성 19개라 매번 계산해도 가볍다 */
  const NB = {};
  CASTLES.forEach(c => { NB[c.id] = []; });
  ROADS.forEach(([a, b]) => { NB[a].push(b); NB[b].push(a); });

  function path(fromId, toId) {
    if (fromId === toId) return [toId];
    const prev = { [fromId]: null }, q = [fromId];
    while (q.length) {
      const cur = q.shift();
      for (const n of NB[cur] || []) {
        if (prev[n] !== undefined) continue;
        prev[n] = cur;
        if (n === toId) {
          const out = [toId];
          let p = cur;
          while (p) { out.unshift(p); p = prev[p]; }
          return out;
        }
        q.push(n);
      }
    }
    return null;
  }

  /* ---- 지형지물 (그리기용) ---- */
  /* 강은 굵은 곡선, 산맥은 봉우리 점, 숲은 나무 점 */
  const RIVERS = [
    { name: '황하', width: 26, pts: [[120, 420], [260, 360], [420, 330], [540, 300], [700, 310], [900, 300], [1080, 340], [1240, 400], [1400, 430]] },
    { name: '장강', width: 32, pts: [[120, 830], [300, 760], [480, 730], [640, 720], [820, 700], [1000, 660], [1180, 640], [1360, 690]] },
    { name: '한수', width: 14, pts: [[560, 690], [640, 700], [700, 660], [740, 640]] },
  ];
  const MOUNTAINS = [
    { x: 250, y: 430, r: 150, n: 16 }, { x: 320, y: 720, r: 130, n: 12 },
    { x: 120, y: 620, r: 120, n: 10 }, { x: 470, y: 210, r: 90, n: 7 },
    { x: 760, y: 800, r: 100, n: 8 },
  ];
  const FORESTS = [
    { x: 560, y: 560, r: 90, n: 14 }, { x: 980, y: 380, r: 100, n: 14 },
    { x: 1100, y: 700, r: 110, n: 16 }, { x: 430, y: 520, r: 80, n: 10 },
  ];
  const LAKES = [
    { x: 960, y: 700, r: 46 }, { x: 520, y: 800, r: 34 },
  ];

  /* ---- 세력 색 ---- */
  const FAC = {};
  (global.YD ? YD.FACTIONS : []).forEach(f => {
    FAC[f.bonus && f.bonus.id ? f.bonus.id : f.id] = {
      key: f.bonus && f.bonus.id ? f.bonus.id : f.id,
      faction: f.faction, color: f.color, crest: f.crest, lord: f.lord,
      place: f.place, motto: f.motto, officers: f.officers, startHero: f.startHero,
      def: f.bonus || {},
    };
  });

  const KEY_POINTS = ['nakyang', 'heochang', 'seongdo', 'geoneop', 'jeokbyeok'];

  const WORLD = {
    W, H, CASTLES, ROADS, BY_ID, NB, path, RIVERS, MOUNTAINS, FORESTS, LAKES, FAC, KEY_POINTS,
    /* 시드 난수 — 지형 디테일이 매번 같게 */
    seed: 20261206,
    dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); },
    castle(id) { return BY_ID[id] || null; },
  };

  global.YW = WORLD;
})(window);
