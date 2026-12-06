/*!
 * 삼국지 꼬마 영지전 v1 — 데이터 레지스트리 (data.js)
 * ---------------------------------------------------------------
 * 세력 · 군주 · 병종 · 영웅 · 보물 · 전용장비 · 타일 · 건물 · 계절을
 * 모두 "선언적 테이블"로 정의합니다. 엔진/UI/세이브는 여기 id와 속성만 읽습니다.
 *
 * 새 병종 추가   : YD.registerUnit({ id:'archer2', name:'…', hp:…, bonus:{…} })
 * 새 영웅 추가   : YD.registerHero({ id, name, unit, portrait, passive:{type}, active:{type} })
 * 새 보물 추가   : YD.registerTreasure({ id, name, effect:{type}, source:'ruin' })
 * 새 장비 옵션   : YD.EQUIP_AFFIXES 에 항목 추가 (+ 필요하면 YD.AFFIX_APPLY['id'])
 * 새 스킬 효과   : YD.PASSIVE_HOOKS['타입'] / YD.ACTIVE_SKILLS['타입'] 에 함수 추가
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';

  const YD = {};
  const UNITS = {}, UORDER = [], HEROES = [], TREASURES = [], EQUIP_AFFIXES = [];
  const TILE_TYPES = {}, BUILDINGS = {}, EVENTS = YD.EVENTS = [];

  /* ============================================================
   * 1. 계절 — 1판 60분 (계절당 15분)
   * ============================================================ */
  YD.SEASON_SEC = 900;
  YD.SEASON_COUNT = 4;
  YD.SEASONS = [
    { id: 'spring', name: '봄', hanja: '춘', icon: '🌱', color: '#8ee06a',
      desc: '개척 행군 속도 +10%', fx: '행군 +10%', fxIcon: '🐎',
      marchSpeed: 0.9, ruinOpen: false },
    { id: 'summer', name: '여름', hanja: '하', icon: '☀️', color: '#ffd75e',
      desc: '식량 생산 +15%', fx: '식량 +15%', fxIcon: '🌾',
      prodMult: { food: 1.15 }, ruinOpen: false },
    { id: 'autumn', name: '가을', hanja: '추', icon: '🍂', color: '#ffa057',
      desc: '강풍 — 화공·궁병 피해 +25% · 유적 개방', fx: '화공·궁병 +25%', fxIcon: '🌪',
      wind: 0.25, ruinOpen: true },
    { id: 'winter', name: '겨울', hanja: '동', icon: '❄️', color: '#9fdcff',
      desc: '식량 생산 -30% · 강이 얼어 빙판길 개방', fx: '식량 -30% · 빙판길', fxIcon: '🧊',
      prodMult: { food: 0.7 }, ice: true, ruinOpen: true },
  ];

  /* ============================================================
   * 2. 세력 · 군주 — 맵 배치까지 데이터
   *    (스프라이트·초상화는 samgukji-jojo1 저장소 아트)
   * ============================================================ */
  YD.LORDS = {
    liubei:   { id: 'liubei',   name: '유비', title: '인덕의 군주', portrait: 'assets/portraits/liubei.webp',   sprite: 'assets/sprites/liubei.webp' },
    caocao:   { id: 'caocao',   name: '조조', title: '난세의 간웅', portrait: 'assets/portraits/caocao.webp',   sprite: 'assets/sprites/caocao.webp' },
    sunquan:  { id: 'sunquan',  name: '손권', title: '호걸의 후계', portrait: 'assets/portraits/sunquan.webp',  sprite: 'assets/sprites/sunquan.webp' },
    dongzhuo: { id: 'dongzhuo', name: '동탁', title: '폭군의 횡포', portrait: 'assets/portraits/dongzhuo.webp', sprite: 'assets/sprites/dongzhuo.webp' },
    yuanshao: { id: 'yuanshao', name: '원소', title: '명가의 대장군', portrait: 'assets/portraits/yuanshao.webp', sprite: 'assets/sprites/yuanshao.webp' },
  };

  /* v7 · crest — UI가 쓰는 세력 문장(SVG). emblem(이모지)은 세이브 호환용으로만 남긴다. */
  YD.FACTIONS = [
    { id: 'p',  faction: '촉', lord: 'liubei',   color: '#3fc46a', emblem: '🐉', crest: 'dragon', place: '신야', x: 3,  y: 10, player: true, aiId: 'shu',
      startHero: 'guanyu',    officers: ['guanyu', 'jangbi', 'zhaoyun'], strategy: 'oath',
      motto: '인의의 군주 · 관우와 함께 신야에서',
      bonus: { id: 'shu', captureChance: 0.25, recruitCost: 0.10, atk: 0.16,
        short: '등용 +25%', short2: '공격 +16%',
        desc: '포로 등용 확률 +25% · 모집 비용 -10% · 모든 부대 공격력 +16%' } },
    { id: 'wei', faction: '위', lord: 'caocao',   color: '#4b8bf5', emblem: '🐯', crest: 'tiger', place: '허도', x: 17, y: 4,  aggression: 0.42,
      startHero: 'hahoudun',  officers: ['hahoudun', 'zhangliao', 'xuhuang', 'zhanghe'], strategy: 'tiger',
      motto: '난세의 간웅 · 하후돈과 함께 허도에서',
      bonus: { id: 'wei', march: 0.94, craft: 0.30, short: '행군 +6%', short2: '제련 -30%',
        desc: '모든 행군 속도 +6% · 대장간 철 소모 -30% · 제련 비용 -30%' } },
    { id: 'wu',  faction: '오', lord: 'sunquan',  color: '#e8524a', emblem: '🐢', crest: 'turtle', place: '시상', x: 17, y: 16, aggression: 0.52,
      startHero: 'zhouyu',    officers: ['zhouyu', 'ganning', 'taishici'], strategy: 'firestorm',
      motto: '강동의 호걸 · 주유와 함께 시상에서',
      bonus: { id: 'wu', bow: 0.12, defense: 0.14, short: '궁병 +12%', short2: '수비 +14%',
        desc: '궁병 피해 +12% · 요새·수비 병력 +14%' } },
    { id: 'dong', faction: '동탁군', lord: 'dongzhuo', color: '#a569d6', emblem: '🐺', crest: 'wolf', place: '장안', x: 8, y: 2, aggression: 0.58,
      startHero: 'lvbu',      officers: ['lvbu', 'huaxiong'], strategy: 'plunder',
      motto: '폭군의 횡포 · 여포와 함께 장안에서',
      bonus: { id: 'dong', loot: 0.55, march: 0.80, replenish: 0.14, atk: 0.10,
        short: '전리품 +55%', short2: '약탈 보충 +14%',
        desc: '점령·전투 전리품 자원 +55% · 약탈 행군 +20% · 승리 후 병사 보충 14% · 공격력 +10%' } },
    { id: 'yuan', faction: '원소군', lord: 'yuanshao', color: '#e3b53f', emblem: '🦅', crest: 'eagle', place: '업', x: 8, y: 18, aggression: 0.46,
      startHero: 'yanliang',  officers: ['yanliang', 'wenchou'], strategy: 'muster',
      motto: '명가의 대장군 · 안량과 함께 업에서',
      bonus: { id: 'yuan', startRes: 0.25, squadCap: 3, short: '자원 +25%', short2: '병사 +3',
        desc: '시작 자원 +25% · 모든 부대 병사 상한 +3' } },
  ];

  /* v8 · 출정 구성 — 세력 대표 장수(기본) 외에 고를 수 있는 공용 시작 영웅.
   *   세력 대표는 FACTIONS[].startHero, 자기 세력 장수는 officers 중 일반 영웅(officer 아님)이
   *   후보에 먼저 오고, 그 뒤에 이 목록이 붙는다. (UI.startHeroCandidates) */
  YD.START_HERO_COMMON = ['zhugeliang', 'huangzhong', 'machao', 'sunce', 'choseon'];

  /* ============================================================
   * 2-1. v7 · 유적 5곳 — 점령하면 세력 전체에 고유 버프
   *   buff.key 는 engine.relicBuff()가 모아 실제 계산에 넣는다.
   *     resAll   모든 자원 생산 +%      march   행군 속도 +% (시간 감소)
   *     replenish 승리 후 병력 보충 +%  bow     궁병 피해 +% · 화공 책략 +%
   *     rage     분노 충전 +%
   *   unit 은 중립 수호군 병종.
   * ============================================================ */
  YD.RUINS = [
    { id: 'luoyang', name: '낙양', hanja: '낙양', x: 10, y: 10, rl: 2, unit: 'shield', crest: 'palace',
      buff: { key: 'resAll', value: 0.25, name: '천하의 조정', short: '자원 +25%',
        desc: '점령한 세력의 모든 자원 생산 +25%' } },
    { id: 'hechang', name: '허창', hanja: '허창', x: 7, y: 10, rl: 1, unit: 'spear', crest: 'gate',
      buff: { key: 'march', value: 0.15, name: '군량의 길', short: '행군 +15%',
        desc: '점령한 세력의 모든 부대 행군 속도 +15%' } },
    { id: 'seongdo', name: '성도', hanja: '성도', x: 13, y: 10, rl: 1, unit: 'shield', crest: 'mountain',
      buff: { key: 'replenish', value: 0.20, name: '천부의 땅', short: '병력 회복 +20%',
        desc: '전투 승리 후 병력 보충 +20% — 연전에 강해진다' } },
    { id: 'geoneop', name: '건업', hanja: '건업', x: 10, y: 7, rl: 1, unit: 'bow', crest: 'tower',
      buff: { key: 'bow', value: 0.15, name: '강동의 궁진', short: '궁병·화공 +15%',
        desc: '궁병 피해 +15% · 화공 책략 피해 +15%' } },
    { id: 'jeokbyeok', name: '적벽', hanja: '적벽', x: 10, y: 13, rl: 1, unit: 'bow', crest: 'wave',
      buff: { key: 'rage', value: 0.25, name: '동남풍', short: '분노 +25%',
        desc: '점령한 세력의 모든 부대 분노 충전 +25%' } },
  ];
  /* 좌표만 쓰는 옛 코드 · 세이브 호환용 */
  YD.RUIN_SITES = YD.RUINS.map(r => ({ name: r.name, x: r.x, y: r.y, rl: r.rl }));
  YD.ruinAt = function (x, y) { return YD.RUINS.find(r => r.x === x && r.y === y) || null; };

  /* v7 · 유적 수호군 — 중립일 때의 정예 수비대. 한두 부대로 31분에 싹쓸이하지 못하게.
   *   count = base + rl×perLevel + min(timeCap, clock/timeDiv)
   *   레벨 = baseLevel + rl/2 (최대 levelCap) */
  YD.RUIN_GUARD = { base: 30, perLevel: 12, timeDiv: 60, timeCap: 50, baseLevel: 3, levelCap: 6 };
  /* 수호군 소모 — 공격에 실패할 때마다 수호군이 지쳐 다음 공격이 쉬워진다(0.22씩, 바닥 0.35).
   *   AI도 여러 번 두드려 유적을 가져가고, 나도 한 번 실패가 완전한 손실이 되지 않는다. */
  YD.RUIN_GRIND = { step: 0.22, floor: 0.35 };
  /* v7 · 유적 패권 — 3개를 동시에 점령해도 곧바로 끝나지 않는다. 이 시간을 지켜야 승리. */
  YD.RELIC_HOLD = { player: 240, ai: 300, top: 60, topAi: 90 };

  /* ============================================================
   * 3. 병종 — 상성은 bonus/weak 배율표만 읽는다
   * ============================================================ */
  function unit(u) { UNITS[u.id] = u; UORDER.push(u.id); return u; }

  unit({ id: 'shield', name: '방패병', icon: '🛡', role: '전열 탱킹', color: '#7fb4e8',
    hp: 80, atk: 8, def: 0.28, range: 1, atkInterval: 1.05, move: 1, frontline: true,
    bonus: {}, weak: {}, resist: { bow: 0.30 },
    unlock: { barracks: 1 }, cost: { food: 8 },
    pick: '원거리 피해 -30%',
    desc: '방패로 전열을 버틴다. 원거리 피해 30% 감소.' });

  unit({ id: 'spear', name: '창병', icon: '🔱', role: '기병 카운터', color: '#f2c14e',
    hp: 64, atk: 11, def: 0.14, range: 1, atkInterval: 1.0, move: 1,
    bonus: { cavalry: 0.40 }, weak: {}, resist: {},
    unlock: { barracks: 1 }, cost: { food: 7 },
    pick: '기병에 +40%',
    desc: '긴 창으로 기병에 +40% 특효 피해.' });

  unit({ id: 'bow', name: '궁병', icon: '🏹', role: '원거리 딜러', color: '#8ee06a',
    hp: 46, atk: 10, def: 0.06, range: 2, atkInterval: 0.95, move: 1, firstStrike: 2.4,
    bonus: { shield: 0.15 }, weak: {}, resist: {},
    unlock: { barracks: 2 }, cost: { food: 8 },
    pick: '사거리 2 · 선제',
    desc: '사거리 2칸. 교전 초반 2.4초 선제 사격.' });

  unit({ id: 'cavalry', name: '기병', icon: '🐎', role: '기동 습격', color: '#e8798a',
    hp: 58, atk: 13, def: 0.10, range: 1, atkInterval: 1.1, move: 2,
    bonus: { bow: 0.45 }, weak: { spear: 0.30 }, resist: {},
    unlock: { barracks: 3 }, cost: { food: 11, iron: 1 },
    pick: '궁병 특효 · 창병 약',
    desc: '행군 속도 2배. 궁병에 +45%, 창병에 취약.' });

  /* ============================================================
   * 4. 영웅 — 삼국지 무장 · 모사 12인
   *    passive(타입 훅) + active(분노 100)
   * ============================================================ */
  YD.HEROES = HEROES;
  /* ---------- v4 · 적 장수(생포 전용) ----------
   * officer: true → 재야 영웅 영입 풀에서 제외, 적 거점 격파로만 획득 */
  HEROES.push(
    { id: 'zhangliao', name: '장료', title: '위의 두려움', icon: '🐺', unit: 'cavalry', rarity: 'legend', officer: true,
      portrait: 'assets/officers/zhangliao.webp', sprite: 'assets/officers/zhangliao.webp',
      passive: { type: 'atk', value: 0.20, desc: '공격력 +20%' },
      active: { type: 'burst', name: '소요진 돌격', power: 2.7, desc: '즉시 공격력 270% 돌격' },
      lore: '소요진에서 손권의 군세를 무너뜨린 위의 기병장.' },

    { id: 'xuhuang', name: '서황', title: '철벽의 방패', icon: '🛡', unit: 'spear', rarity: 'epic', officer: true,
      portrait: 'assets/officers/xuhuang.webp', sprite: 'assets/officers/xuhuang.webp',
      passive: { type: 'dmgReduce', value: 0.10, desc: '받는 피해 10% 감소' },
      active: { type: 'aoe', name: '장판파 진격', power: 1.7, desc: '적 전체에 170% 피해' },
      lore: '지키는 싸움이라면 그를 따를 자가 없다.' },

    { id: 'zhanghe', name: '장합', title: '예측의 명수', icon: '🏹', unit: 'bow', rarity: 'epic', officer: true,
      portrait: 'assets/officers/zhanghe.webp', sprite: 'assets/officers/zhanghe.webp',
      passive: { type: 'atk', value: 0.16, desc: '공격력 +16%' },
      active: { type: 'volley', name: '변화무쌍', power: 2.5, desc: '즉시 공격력 250% 사격' },
      lore: '적의 허를 읽고 진형을 바꾸는 노련한 장수.' },

    { id: 'ganning', name: '감녕', title: '백기습의 도적', icon: '🔔', unit: 'cavalry', rarity: 'legend', officer: true,
      portrait: 'assets/officers/ganning.webp', sprite: 'assets/officers/ganning.webp',
      passive: { type: 'lifesteal', value: 0.12, desc: '가한 피해의 12% 회복' },
      active: { type: 'burst', name: '백기습', power: 2.8, desc: '즉시 공격력 280% 기습' },
      lore: '방울을 울리며 적진을 가르는 강동의 맹장.' },

    { id: 'taishici', name: '태사자', title: '신사의 명궁', icon: '🎯', unit: 'bow', rarity: 'epic', officer: true,
      portrait: 'assets/officers/taishici.webp', sprite: 'assets/officers/taishici.webp',
      passive: { type: 'range', value: 1, desc: '사거리 +1' },
      active: { type: 'volley', name: '천리안', power: 2.4, desc: '즉시 공격력 240% 저격' },
      lore: '백 걸음 밖 깃대를 맞히는 강동의 명궁.' },

    { id: 'yanliang', name: '안량', title: '하북의 선봉', icon: '🔱', unit: 'spear', rarity: 'epic', officer: true,
      portrait: 'assets/officers/yanliang.webp', sprite: 'assets/officers/yanliang.webp',
      passive: { type: 'atk', value: 0.22, desc: '공격력 +22%' },
      active: { type: 'burst', name: '선봉 참수', power: 2.7, desc: '즉시 공격력 270% 창격' },
      lore: '하북의 선봉. 창끝이 적장의 목을 먼저 찾는다.' },

    { id: 'wenchou', name: '문추', title: '하북의 철기', icon: '🐎', unit: 'cavalry', rarity: 'epic', officer: true,
      portrait: 'assets/officers/wenchou.webp', sprite: 'assets/officers/wenchou.webp',
      passive: { type: 'hp', value: 0.15, desc: '최대 체력 +15%' },
      active: { type: 'aoe', name: '하북 철기', power: 1.8, desc: '적 전체에 180% 피해' },
      lore: '안량과 함께 하북을 지킨 쌍벽의 기병장.' },

    { id: 'huaxiong', name: '화웅', title: '사수관의 관문', icon: '⚔', unit: 'shield', rarity: 'rare', officer: true,
      portrait: 'assets/officers/huaxiong.webp', sprite: 'assets/officers/huaxiong.webp',
      passive: { type: 'hp', value: 0.20, desc: '최대 체력 +20%' },
      active: { type: 'guard', name: '철문 수비', power: 0.5, duration: 4, desc: '4초간 받는 피해 50% 감소' },
      lore: '사수관을 막아선 동탁군의 거한.' },

    { id: 'guanyu', name: '관우', title: '청룡의 무신', icon: '🐉', unit: 'spear', rarity: 'legend',
      portrait: 'assets/portraits/guanyu.webp', sprite: 'assets/sprites/guanyu.webp',
      passive: { type: 'vsBonus', value: 0.20, desc: '상성 특효 +20% 추가' },
      active: { type: 'burst', name: '청룡언월도', power: 2.8, desc: '즉시 공격력 280% 일격' },
      lore: '의로움 하나로 군사를 모은다. 기병을 베는 창끝이 무섭다.' },

    { id: 'jangbi', name: '장비', title: '분노의 호걸', icon: '🐗', unit: 'shield', rarity: 'epic',
      portrait: 'assets/portraits/jangbi.webp', sprite: 'assets/sprites/jangbi.webp',
      passive: { type: 'regen', value: 3.5, desc: '초당 체력 3.5 회복' },
      active: { type: 'warcry', name: '분노의 함성', power: 45, desc: '체력 15% 회복 · 분노 즉시 충전' },
      lore: '목소리만으로 적의 진형이 무너진다. 장팔사모의 주인.' },

    { id: 'zhaoyun', name: '조운', title: '칠진칠출', icon: '🐴', unit: 'cavalry', rarity: 'epic',
      portrait: 'assets/portraits/zhaoyun.webp', sprite: 'assets/sprites/zhaoyun.webp',
      passive: { type: 'atk', value: 0.18, desc: '공격력 +18%' },
      active: { type: 'aoe', name: '칠진칠출', power: 1.7, desc: '적 전체에 170% 피해' },
      lore: '적진을 일곱 번 드나들어도 흠집 하나 없다.' },

    { id: 'zhugeliang', name: '제갈량', title: '와룡의 모사', icon: '🪶', unit: 'bow', rarity: 'legend',
      portrait: 'assets/portraits/zhugeliang.webp', sprite: 'assets/sprites/zhugeliang.webp',
      passive: { type: 'rageSpeed', value: 0.50, desc: '분노 충전 +50%' },
      active: { type: 'aoe', name: '팔진도', power: 1.9, desc: '적 전체에 190% 피해' },
      lore: '깃털 부채 하나로 천리를 내다본다.' },

    { id: 'huangzhong', name: '황충', title: '백발의 명궁', icon: '🦅', unit: 'bow', rarity: 'epic',
      portrait: 'assets/portraits/huangzhong.webp', sprite: 'assets/sprites/huangzhong.webp',
      passive: { type: 'range', value: 1, desc: '사거리 +1' },
      active: { type: 'volley', name: '백발 연사', power: 2.4, desc: '즉시 공격력 240% 피해' },
      lore: '백발이 되어도 화살은 더 정확해졌다.' },

    { id: 'machao', name: '마초', title: '서량의 철기', icon: '🐎', unit: 'cavalry', rarity: 'epic',
      portrait: 'assets/portraits/machao.webp', sprite: 'assets/sprites/machao.webp',
      passive: { type: 'atk', value: 0.22, desc: '공격력 +22%' },
      active: { type: 'burst', name: '서량 철기', power: 2.5, desc: '즉시 공격력 250% 돌격' },
      lore: '서량의 철기가 지나간 자리엔 풀 한 포기 남지 않는다.' },

    { id: 'caocao', name: '조조', title: '난세의 간웅', icon: '🐯', unit: 'shield', rarity: 'legend',
      portrait: 'assets/portraits/caocao.webp', sprite: 'assets/sprites/caocao.webp',
      passive: { type: 'dmgReduce', value: 0.12, desc: '받는 피해 12% 감소' },
      active: { type: 'warcry', name: '위무의 함성', power: 40, desc: '체력 15% 회복 · 분노 즉시 충전' },
      lore: '나는 차라리 천하의 사람을 저지르겠다.' },

    { id: 'hahoudun', name: '하후돈', title: '독안의 장수', icon: '🛡', unit: 'shield', rarity: 'rare',
      portrait: 'assets/portraits/hahoudun.webp', sprite: 'assets/sprites/hahoudun.webp',
      passive: { type: 'hp', value: 0.18, desc: '최대 체력 +18%' },
      active: { type: 'guard', name: '철벽 방어진', power: 0.5, duration: 4, desc: '4초간 받는 피해 50% 감소' },
      lore: '눈 하나를 잃고도 적을 이끌고 싸웠다.' },

    { id: 'sunce', name: '손책', title: '소패왕', icon: '🔥', unit: 'cavalry', rarity: 'epic',
      portrait: 'assets/portraits/sunce.webp', sprite: 'assets/sprites/sunce.webp',
      passive: { type: 'atk', value: 0.20, desc: '공격력 +20%' },
      active: { type: 'aoe', name: '소패왕의 돌격', power: 1.8, desc: '적 전체에 180% 피해' },
      lore: '강동의 작은 패왕, 천하를 반쯤 손에 쥐었다.' },

    { id: 'zhouyu', name: '주유', title: '적벽의 화공', icon: '🔥', unit: 'bow', rarity: 'legend',
      portrait: 'assets/portraits/zhouyu.webp', sprite: 'assets/sprites/zhouyu.webp',
      passive: { type: 'rageSpeed', value: 0.35, desc: '분노 충전 +35%' },
      active: { type: 'volley', name: '적벽 화공', power: 2.9, desc: '즉시 공격력 290% 화공' },
      lore: '동남풍이 부는 날, 강물이 불타올랐다.' },

    { id: 'lvbu', name: '여포', title: '무쌍의 장수', icon: '⚔', unit: 'cavalry', rarity: 'legend',
      portrait: 'assets/portraits/lvbu.webp', sprite: 'assets/sprites/lvbu.webp',
      passive: { type: 'atk', value: 0.24, desc: '공격력 +24%' },
      active: { type: 'aoe', name: '무쌍난무', power: 2.0, desc: '적 전체에 200% 피해' },
      lore: '천하의 무장. 기병대를 이끌면 적진이 갈라진다.' },

    { id: 'choseon', name: '초선', title: '미혹의 춤', icon: '🦋', unit: 'bow', rarity: 'rare',
      portrait: 'assets/portraits/choseon.webp', sprite: 'assets/sprites/choseon.webp',
      passive: { type: 'rageSpeed', value: 0.50, desc: '분노 충전 +50%' },
      active: { type: 'weaken', name: '유혹의 춤', power: 0.30, duration: 5, desc: '5초간 적 공격력 -30%' },
      lore: '칼보다 춤이 빠르다.' }
  );

  /* ============================================================
   * 5. 보물 — 세력 보물함 4칸, 장착 시 세력 전체 효과
   * ============================================================ */
  YD.TREASURE_SLOTS = 4;
  YD.TREASURES = TREASURES;
  TREASURES.push(
    { id: 'chitu', name: '적토마', icon: '🐎', rarity: 'legend', source: 'ruin',
      effect: { type: 'marchSpeed', value: 0.30 }, desc: '행군 시간 -30%' },
    { id: 'jade_seal', name: '전국옥새', icon: '🟨', rarity: 'legend', source: 'achievement',
      effect: { type: 'pointsMult', value: 0.5 }, desc: '세력 포인트 +50%' },
    { id: 'sunzi', name: '손자병법', icon: '📜', rarity: 'rare', source: 'ruin',
      effect: { type: 'rageSpeed', value: 0.30 }, desc: '모든 부대 분노 충전 +30%' },
    { id: 'taepyeong', name: '태평요술서', icon: '📖', rarity: 'rare', source: 'explore',
      effect: { type: 'regen', value: 2.5 }, desc: '모든 부대 초당 체력 +2.5 회복' },
    { id: 'paljin', name: '팔진도', icon: '🀄', rarity: 'epic', source: 'ruin',
      effect: { type: 'dmgReduce', value: 0.08 }, desc: '모든 부대 받는 피해 -8%' },
    { id: 'uicheon', name: '의천검', icon: '🗡', rarity: 'epic', source: 'explore',
      effect: { type: 'atkMult', value: 0.10 }, desc: '모든 부대 공격력 +10%' },
    { id: 'golden_plow', name: '황금 쟁기', icon: '🌾', rarity: 'common', source: 'ruin',
      effect: { type: 'prodMult', resource: 'food', value: 0.25 }, desc: '식량 생산 +25%' },
    { id: 'frost_lantern', name: '서리 등불', icon: '🏮', rarity: 'common', source: 'explore',
      effect: { type: 'winterFood', value: 0.7 }, desc: '겨울 식량 감소 무효' }
  );

  /* ============================================================
   * 6. 전용장비 — 슬롯 · 옵션 · 명검 이름
   * ============================================================ */
  YD.EQUIP_SLOTS = [
    { id: 'weapon', name: '무기', affixes: ['flat', 'lifesteal', 'range'] },
    { id: 'armor', name: '방어구', affixes: ['guard', 'regen'] },
    { id: 'trinket', name: '장신구', affixes: ['rage', 'flat', 'guard'] },
  ];
  /* v8 · 대장간 무기 이름 — 보물 '의천검'(YD.TREASURES uicheon)과 이름이 겹쳐
   *   "제련했는데 보물함에는 미보유"로 보이던 혼동을 없앴다. '현철검'으로 교체.
   *   세이브에 남은 옛 이름('의천검')은 문자열 그대로 표시되므로 호환에 문제없다. */
  YD.GEAR_NAMES = {
    weapon: ['청룡언월도', '방천화극', '현철검', '장팔사모', '쌍고검', '대부', '철퇴', '궁'],
    armor: ['명광개', '수은갑', '호사투구', '칠중갑', '금린갑', '백은갑'],
    trinket: ['호부', '병서', '깃털 부채', '옥패', '군령기', '인수'],
  };
  YD.EQUIP_AFFIXES = EQUIP_AFFIXES;
  EQUIP_AFFIXES.push(
    { id: 'flat', name: '고정피해', icon: '⚔', suffix: '', tiers: [3, 5, 8, 12], desc: '매 공격에 고정 피해를 더한다' },
    { id: 'guard', name: '피해감소', icon: '🛡', suffix: '%', pct: true, tiers: [0.06, 0.10, 0.15, 0.20], desc: '받는 피해를 줄인다' },
    { id: 'regen', name: '체력재생', icon: '💚', suffix: '/s', tiers: [2, 4, 6, 9], desc: '초당 체력을 회복한다' },
    { id: 'lifesteal', name: '흡혈', icon: '🩸', suffix: '%', pct: true, tiers: [0.06, 0.10, 0.15, 0.20], desc: '가한 피해의 일부를 회복한다' },
    { id: 'rage', name: '분노가속', icon: '⚡', suffix: '%', pct: true, tiers: [0.15, 0.25, 0.40, 0.55], desc: '분노 충전 속도를 높인다' },
    { id: 'range', name: '사거리+1', icon: '🎯', suffix: '', tiers: [1], desc: '공격 사거리를 1칸 늘린다' }
  );
  YD.CRAFT_COST = { iron: 40 };
  YD.REROLL_COST = { iron: 22 };

  /* ============================================================
   * 7. 타일 — 삼국지 지형
   * ============================================================ */
  function tile(t) { TILE_TYPES[t.id] = t; return t; }
  tile({ id: 'plain', name: '평지', icon: '🌿', ground: '#5c8a4a', ground2: '#527e42',
    resource: null, yield: 0, desc: '아무 자원도 없는 땅. 길을 뚫는 데 쓴다.' });
  tile({ id: 'farm', name: '둔전', icon: '🌾', ground: '#a8b34a', ground2: '#98a340',
    resource: 'food', yield: 0.26, desc: '군량을 생산한다. 병사 모집의 핵심.' });
  tile({ id: 'forest', name: '산림', icon: '🌲', ground: '#2f6b46', ground2: '#285c3c',
    resource: 'wood', yield: 0.22, extra: { scroll: 0.012 }, desc: '목재와 두루마리를 생산한다.' });
  tile({ id: 'mine', name: '철광', icon: '⛏', ground: '#7a7469', ground2: '#6b665c',
    resource: 'iron', yield: 0.19, desc: '철을 생산한다. 요새·장비의 핵심.' });
  tile({ id: 'ruin', name: '유적', icon: '🏛', ground: '#6b4f8a', ground2: '#5c4278',
    resource: 'scroll', yield: 0.05, ruin: true, desc: '가을에 개방. Lv.10 또는 3개 동시 점령이 승리 조건.' });
  tile({ id: 'base', name: '본진', icon: '🏯', ground: '#8a7a52', ground2: '#7a6c48',
    resource: 'food', yield: 0.30, base: true, desc: '세력의 본진. 함락되면 세력이 무너진다.' });
  /* v4 · 계절 지형 — 여름까지는 건널 수 없고, 겨울에 얼어 빙판길이 된다 */
  tile({ id: 'river', name: '하천', icon: '🌊', ground: '#2b5a74', ground2: '#24506a',
    resource: null, yield: 0, block: true, ice: true,
    desc: '건널 수 없는 강. 겨울에 얼면 빙판길이 열린다.' });
  tile({ id: 'gorge', name: '협곡', icon: '⛰', ground: '#5a5348', ground2: '#4c463d',
    resource: null, yield: 0, block: true, ice: true,
    desc: '험준한 협곡. 겨울에 얼어 우회 진격로가 열린다.' });
  /* v5 · 여울 — 사계절 건널 수 있는 얕은 나루 (북방 세력의 초반 진출로)
   * v6 · 나루를 5개로 — 하천이 북쪽 세력의 진출을 막아 땅이 모자라던 문제를 푼다. */
  tile({ id: 'ford', name: '여울', icon: '🪨', ground: '#3f748f', ground2: '#37677f',
    resource: null, yield: 0, block: false, ford: true,
    desc: '강을 건널 수 있는 얕은 여울. 사계절 통행할 수 있다.' });
  YD.FORDS = [[6, 7], [8, 8], [10, 8], [12, 8], [14, 7]];
  /* v6 · 고향 땅 — 모든 세력이 본진 주변에 똑같은 구성(둔전 4 · 산림 3 · 철광 3)을
   * 보장받는다. 시드마다 지형 블롭이 어디에 깔리든 시작 자원 수급이 같아진다. */
  YD.HOME_TERRAIN = ['farm', 'forest', 'mine', 'farm', 'forest', 'mine', 'farm', 'forest', 'farm', 'mine'];

  /* ============================================================
   * 8. 건물 — 비용/시간 함수도 데이터
   * ============================================================ */
  BUILDINGS.capital = { id: 'capital', name: '본진', icon: '🏯', max: 10,
    desc: '모든 건물의 최대 레벨. 본진 Lv.이 다른 건물 상한.',
    cost: lv => ({ wood: Math.round(40 + lv * 28), food: Math.round(60 + lv * 42) }),
    time: lv => 4 + lv * 1.2 };
  BUILDINGS.barracks = { id: 'barracks', name: '병영', icon: '⚔', max: 10,
    desc: '병종 해금 · 부대 수 증가 · 병사 상한.',
    cost: lv => ({ wood: Math.round(34 + lv * 24), food: Math.round(52 + lv * 34) }),
    time: lv => 4 + lv * 1.0 };
  BUILDINGS.smithy = { id: 'smithy', name: '대장간', icon: '🔨', max: 10,
    desc: '전용장비 제련/리롤 · 장비 칸 증가.',
    cost: lv => ({ wood: Math.round(28 + lv * 20), iron: Math.round(15 + lv * 18) }),
    time: lv => 4 + lv * 1.0 };
  BUILDINGS.fortress = { id: 'fortress', name: '요새', icon: '🚩', max: 3,
    desc: '맵당 최대 3개. 원거리 출진 거점(행군 -50%).',
    cost: () => ({ wood: 90, iron: 55 }), time: () => 5 };
  YD.BUILDING_ORDER = ['capital', 'barracks', 'smithy'];

  /* ============================================================
   * 9. 성장 수치 (데이터)
   * ============================================================ */
  YD.SQUAD_SLOTS = [{ barracks: 1, slots: 1 }, { barracks: 3, slots: 2 }, { barracks: 5, slots: 3 }, { barracks: 7, slots: 4 }];
  YD.SQUAD_MAX_COUNT = [{ barracks: 1, max: 12 }, { barracks: 3, max: 20 }, { barracks: 5, max: 30 }, { barracks: 7, max: 45 }, { barracks: 9, max: 60 }];
  YD.SOLDIER_LEVEL_STEP = { scroll: 35, food: 30 };
  YD.RUIN_MAX = 10;
  YD.RUIN_UP_COST = lv => ({ wood: Math.round(120 + lv * 55), iron: Math.round(45 + lv * 22), scroll: Math.round(10 + lv * 5) });
  YD.RUIN_UP_TIME = lv => 18 + lv * 5;
  YD.HERO_RECRUIT = { scroll: 28, food: 60, growth: 1.45 };

  /* ============================================================
   * 10. 업적 — 보물 획득 경로
   * ============================================================ */
  YD.ACHIEVEMENTS = [
    { id: 'land10', name: '영지 개간', icon: '🏞', cond: { type: 'tiles', value: 10 }, reward: { treasure: 'jade_seal' } },
    { id: 'ruin1', name: '낙양 입성', icon: '🏯', cond: { type: 'ruins', value: 1 }, reward: { treasure: 'uicheon' } },
  ];

  /* ============================================================
   * 10-0b. v6 · 세력별 임무 — 《9만 에이커》식 3단계 목표
   *   goal.type 은 engine.missionValue()가 읽는다.
   *     tiles 영지 · heroes 보유 영웅 · ruins 내 유적 · commanders 격파한 지휘관
   *     enemyCap 빼앗은 적 영지 · bases 함락한 적 본진 · defends 막아낸 행군
   *     gear 제련한 장비 · forts 요새 · soldiers 병사 합계 · res 식량+목재+철
   *     spot 지정 거점 점유(x,y) · building 건물 레벨(key)
   * ============================================================ */
  YD.MISSIONS = {
    shu: {
      title: '인의의 길', icon: '🐉', crest: 'dragon', color: '#3fc46a',
      motto: '백성을 품고 인재를 모아 유적에 깃든다',
      stages: [
        { name: '영지를 넓혀라', goal: { type: 'tiles', n: 12 },
          reward: { food: 160, wood: 140, scroll: 6 } },
        { name: '인재를 모아라', goal: { type: 'heroes', n: 3 },
          reward: { iron: 110, scroll: 10 } },
        { name: '유적을 차지하라', goal: { type: 'ruins', n: 1 },
          reward: { food: 300, wood: 300, iron: 220, scroll: 16, treasure: true } },
      ],
    },
    wei: {
      title: '중원의 주인', icon: '🐯', crest: 'tiger', color: '#4b8bf5',
      motto: '빠르게 뻗고, 벼리고, 낙양에 깃발을 꽂는다',
      stages: [
        { name: '빠르게 개척하라', goal: { type: 'tiles', n: 10 },
          reward: { food: 140, wood: 160, scroll: 6 } },
        { name: '무기를 벼려라', goal: { type: 'gear', n: 1 },
          reward: { iron: 140, scroll: 8 } },
        { name: '낙양을 차지하라', goal: { type: 'spot', x: 10, y: 10, name: '낙양' },
          reward: { food: 300, wood: 300, iron: 220, scroll: 16, treasure: true } },
      ],
    },
    wu: {
      title: '강동의 방패', icon: '🐢', crest: 'turtle', color: '#e8524a',
      motto: '성을 세우고 막아내고 적벽에서 불을 놓는다',
      stages: [
        { name: '요새를 세워라', goal: { type: 'forts', n: 1 },
          reward: { wood: 200, iron: 140, scroll: 6 } },
        { name: '행군을 막아내라', goal: { type: 'defends', n: 3 },
          reward: { food: 220, scroll: 10 } },
        { name: '적벽을 차지하라', goal: { type: 'spot', x: 10, y: 13, name: '적벽' },
          reward: { food: 300, wood: 300, iron: 220, scroll: 16, treasure: true } },
      ],
    },
    dong: {
      title: '폭군의 약탈', icon: '🐺', crest: 'wolf', color: '#a569d6',
      motto: '빼앗고 부수고, 천하의 패권을 쥔다',
      stages: [
        { name: '적지를 약탈하라', goal: { type: 'enemyCap', n: 6 },
          reward: { food: 220, iron: 120, scroll: 6 } },
        { name: '지휘관을 꺾어라', goal: { type: 'commanders', n: 2 },
          reward: { food: 240, iron: 180, scroll: 10 } },
        { name: '패권을 쥐어라', goal: { type: 'tiles', n: 24 },
          reward: { food: 300, wood: 300, iron: 220, scroll: 16, treasure: true } },
      ],
    },
    yuan: {
      title: '명문의 제패', icon: '🦅', crest: 'eagle', color: '#e3b53f',
      motto: '곳간을 채우고 군세를 키워 북방을 제패한다',
      stages: [
        { name: '곳간을 채워라', goal: { type: 'res', n: 900 },
          reward: { scroll: 8, food: 160 } },
        { name: '군세를 키워라', goal: { type: 'soldiers', n: 90 },
          reward: { food: 240, iron: 150, scroll: 10 } },
        { name: '북방을 제패하라', goal: { type: 'tiles', n: 22 },
          reward: { food: 300, wood: 300, iron: 220, scroll: 16, treasure: true } },
      ],
    },
  };
  YD.missionFor = function (facKey) { return YD.MISSIONS[facKey] || null; };

  /* ============================================================
   * 10-1. 돌발 이벤트 — 봄·여름·가을 사이 맵에 나타나는 미션
   *     이벤트 타일을 공략하면 보물·영웅·자원을 얻는다.
   * ============================================================ */
  YD.EVENT_INTERVAL = [75, 115];   // 생성 간격(초)
  YD.EVENT_MAX = 3;                // 동시에 떠 있는 최대 수
  YD.EVENT_LIFE = 170;             // 유지 시간(초)
  EVENTS.push(
    { id: 'turban', name: '황건적 잔당', icon: '🟡', color: '#e8c84a', weight: 3, rarity: 'common',
      desc: '각지를 떠도는 황건적 잔당. 소탕하면 군량과 노획물이 쏟아진다.',
      defense: { unit: 'spear', count: 9, level: 1 }, occupy: true,
      rewards: [
        { type: 'res', res: 'food', amount: [130, 230] },
        { type: 'res', res: 'scroll', amount: [5, 11] },
        { type: 'res', res: 'iron', amount: [15, 35] },
      ], hint: '식량 · 두루마리 · 철' },

    { id: 'merchant', name: '유랑 상인', icon: '🛒', color: '#8fd0ff', weight: 2, rarity: 'common',
      desc: '수레에 값진 물건을 싣고 떠도는 상인. 호위를 물리치면 값을 쳐준다.',
      defense: { unit: 'shield', count: 10, level: 1 }, occupy: false,
      rewards: [
        { type: 'res', res: 'wood', amount: [80, 150] },
        { type: 'res', res: 'iron', amount: [40, 80] },
        { type: 'treasure', chance: 0.35 },
      ], hint: '목재 · 철 · 보물(확률)' },

    { id: 'relic', name: '고대 유적 탐사', icon: '🗿', color: '#c9a7ff', weight: 2, rarity: 'epic',
      desc: '땅속에서 드러난 옛 제단. 지키는 수호병을 꺾으면 보물이 나온다.',
      defense: { unit: 'bow', count: 9, level: 2 }, occupy: false,
      rewards: [
        { type: 'treasure', chance: 1 },
        { type: 'res', res: 'scroll', amount: [10, 18] },
      ], hint: '보물 확정 · 두루마리' },

    { id: 'supply', name: '계절 보급 마차', icon: '🐂', color: '#8ee06a', weight: 1, rarity: 'legend',
      desc: '조정이 보낸 보급 마차. 길을 막은 산적을 몰아내면 원군이 합류한다.',
      defense: { unit: 'cavalry', count: 9, level: 2 }, occupy: false,
      rewards: [
        { type: 'resAll', amount: [60, 110] },
        { type: 'hero', chance: 1 },
      ], hint: '영웅 합류 · 자원' },
  );

  /* ============================================================
   * 10-2. 공적 상점 — 판과 판 사이에 남는 영구 특전
   * ============================================================ */
  YD.MERIT = { perPoint: 1 / 12, win: 120, lose: 30, tile: 2, ruin: 40, treasure: 15, hero: 10, battle: 1, event: 8, capture: 20 };

  /* ============================================================
   * 10-3. v4 군주 책략 — 전투 중 1버튼 실시간 개입
   *   전투 시간(초) 기준 쿨타임. duration 은 효과 지속(초).
   * ============================================================ */
  YD.STRATEGY_CD = 9;
  /* common: 모든 세력 공용 / fac: 세력 전용(촉 shu·위 wei·오 wu·동탁 dong·원소 yuan)
   * 효과 키 — damage/burn(피해·연소) atk/spd(아군 강화) armorBreak(적 방어 무시)
   *           heal/shield(회복·방어막) dmgReduce(받는 피해↓) weaken(적 공격↓) rage(분노 즉시)
   *           loot(승리 전리품 배율) duration */
  YD.STRATEGIES = [
    { id: 'fire', name: '화공', icon: '🔥', color: '#ff8a3d', common: true,
      desc: '적 전체에 최대 체력 15% 화염 피해 + 4초 연소',
      tip: '가을 강풍에는 피해 +25%',
      damage: 0.15, burn: 0.025, duration: 4 },
    { id: 'charge', name: '일제 돌격', icon: '⚔', color: '#ffd166', common: true,
      desc: '4초간 아군 공격력 +50% · 공격 속도 28% 증가',
      tip: '결정적인 순간에 눌러 전세를 뒤집는다',
      atk: 1.5, spd: 0.72, duration: 4 },
    { id: 'repair', name: '급속 정비', icon: '🛠', color: '#8ef0bb', common: true,
      desc: '전열 체력 22% 회복 + 4초간 받는 피해 35% 감소',
      heal: 0.22, shield: 0.35, duration: 4 },
    /* --- v5 세력 전용 책략 --- */
    { id: 'oath', name: '도원결의', icon: '🤝', color: '#7ddc9a', fac: 'shu',
      desc: '6초간 체력 18% 회복 · 공격력 +25% · 받는 피해 -20%',
      tip: '촉 — 오래 버티며 전세를 뒤집는다',
      heal: 0.18, atk: 1.25, dmgReduce: 0.20, duration: 6 },
    { id: 'tiger', name: '호표기 돌격', icon: '🐯', color: '#7fb0ff', fac: 'wei',
      desc: '4초간 아군 공격력 +80% · 공격 속도 30% 증가 · 적 방어 40% 무시',
      tip: '위 — 짧고 굵은 한 방으로 끝낸다',
      atk: 1.8, spd: 0.70, armorBreak: 0.40, duration: 4 },
    { id: 'firestorm', name: '적벽화공', icon: '🌊', color: '#ff6b5a', fac: 'wu',
      desc: '적 전체에 최대 체력 20% 화염 피해 + 6초 연소',
      tip: '오 — 가을 강풍에 +25%, 연소가 길게 남는다',
      damage: 0.20, burn: 0.035, duration: 6 },
    { id: 'plunder', name: '폭압약탈', icon: '🪓', color: '#b98cff', fac: 'dong',
      desc: '적 전체 10% 피해 · 5초 적 공격력 -25% · 승리 시 전리품 +50%',
      tip: '동탁 — 이기면 더 많이 뜯어간다',
      damage: 0.10, weaken: 0.25, loot: 0.50, duration: 5 },
    { id: 'muster', name: '명문총동원', icon: '📯', color: '#e8c95a', fac: 'yuan',
      desc: '아군 체력 30% 회복 + 분노 60 즉시 충전',
      tip: '원소 — 병력이 많을수록 크게 버틴다',
      heal: 0.30, rage: 60, duration: 0 },
  ];
  /* 세력 id로 사용 가능한 책략 목록 (공용 + 그 세력 전용) */
  YD.strategiesFor = function (facBonusId) {
    const own = facBonusId || (YD.FACTIONS.find(f => f.player) || {}).bonus?.id;
    return YD.STRATEGIES.filter(s => s.common || s.fac === own);
  };
  YD.strategyForFaction = function (facBonusId) {
    return YD.STRATEGIES.find(s => s.fac === facBonusId) || null;
  };
  YD.CAPTURE = { food: 150, iron: 80, eliteFood: 90, eliteIron: 45 };
  /* v5 · AI 수비 지휘관 — 적 본진은 지휘관 필수, 정예 타일(eliteLv 이상)은 일부만 */
  YD.COMMANDER = {
    eliteLv: 4,          // 이 레벨 이상의 적 영지 타일을 정예 타일로 본다
    eliteMax: 2,         // 세력당 지휘관이 붙는 정예 타일 수 (장수 1인당 1타일)
    elitePer: 10,        // v6 · 영지 10칸마다 지휘관 타일 +1 (영토가 커지면 지휘관도 늘어난다)
    eliteMaxCap: 7,      // 그 상한 — 장수가 모자라면 한 장수가 여러 전선을 지휘한다
    eliteLvBig: 3,       // v6 · 영지 24칸을 넘으면 Lv.3 타일도 정예로 본다
    eliteLvBigAt: 24,
    baseCount: 0.10,     // 지휘관 있는 본진 수비 병력 +10%
    eliteCount: 0.08,    // 지휘관 있는 정예 타일 수비 병력 +8%
    eliteCapture: 0.55,  // 정예 지휘관 격파 시 생포 확률(세력 특전 배율 적용)
  };
  /* v5 · AI도 자기 세력 전용 책략을 쓴다 — 방어전 개시 후 이 시각(초)에 발동 */
  YD.AI_STRATEGY_AT = 3.5;
  /* v5 · 밸런스 튜닝 노브 (엔진이 그대로 읽는다) */
  YD.START_RES = { food: 220, wood: 220, iron: 130, scroll: 18 };
  YD.AI = {
    powerRate: 0.14,      // 초당 세력력 성장
    nextBase: 13,         // 다음 행군까지 기본 대기(초)
    nextPerTile: 0.7,    // 영지 1칸당 추가 대기
    nextMin: 8,
    startPower: 8,
    startGap: 2,
    marchCountBase: 6,    // 행군 병력 = base + power × mul + 시간 램프
    marchCountMul: 0.42,
    marchCountCap: 52,
    countClockDiv: 110,   // clock/이 값만큼 병력이 늘어난다 (후반 행군이 두꺼워진다)
    marchLevelDiv: 14,
    /* v6 · 견제 — 내 영지가 커질수록 나머지 세력이 힘을 합쳐 성장한다.
     * bandRef칸까지는 그대로, 그 뒤로는 칸당 bandRate만큼 성장이 빨라진다(bandMax 상한). */
    bandRef: 60,
    bandRate: 1 / 80,
    bandMax: 2.6,
    /* v7 · 유적 쟁탈전 — 가을 개방 직후부터 AI도 유적을 노리고,
     *   뺏긴 유적은 되찾으러 온다. 유적 행군은 병력이 두껍다. */
    relicScore: 170,        // 후보 점수 가산(중립 유적)
    relicEnemyScore: 240,   // 남의 유적(특히 내 유적)을 뺏을 때
    relicAt: 900,           // 이 시각(초)부터 유적 행군을 적극적으로 결정
    relicNeed: 1.05,        // 유적 공략에 필요한 전투력 배율(보통 타일 1.1보다 약간 낮게 — 시도는 하되 지면 손해)
    relicCountMul: 1.45,    // 유적 행군 병력 배율(일반 행군 대비)
    relicBase: 20,          // 유적 원정 병력 = relicBase + 세력력 × relicPowerMul + clock/relicClockDiv
    relicPowerMul: 0.80,
    relicCap: 96,
    relicClockDiv: 55,
    relicPowerGate: 20,     // 세력력이 이 이상이어야 유적 원정
    relicBuffPower: 0.6,    // 유적 버프(자원) → AI 세력력 성장 가산
  };
  YD.PERKS = [
    { id: 'start_res', name: '원로의 비축', icon: '🌾', max: 3, cost: [70, 110, 160],
      desc: '새 게임 시작 자원 +20% (단계마다 누적)' },
    { id: 'starter_hero', name: '명장 지참', icon: '🎖', max: 1, cost: [150],
      desc: '시작할 때 영웅 1인을 무료로 지참 (상점에서 선택)' },
    { id: 'home_guard', name: '본진 수비 강화', icon: '🏯', max: 2, cost: [90, 150],
      desc: '본진 수비대 병력 +40% (단계마다 누적)' },
    { id: 'squad_cap', name: '병영 확장', icon: '⚔', max: 3, cost: [55, 85, 125],
      desc: '모든 부대 병사 상한 +5 (단계마다 누적)' },
    { id: 'march', name: '역참 정비', icon: '🐎', max: 2, cost: [80, 130],
      desc: '행군 시간 -8% (단계마다 누적)' },
  ];

  /* ============================================================
   * 11. 스킬 훅 레지스트리
   * ============================================================ */
  YD.PASSIVE_HOOKS = {
    atk: (d, p) => { d.atkPer *= 1 + p.value; },
    dmgReduce: (d, p) => { d.dmgReduce = Math.min(0.7, d.dmgReduce + p.value); },
    range: (d, p) => { d.range += p.value; },
    vsBonus: (d, p) => { d.bonusFlat = (d.bonusFlat || 0) + p.value; },
    rageSpeed: (d, p) => { d.rageSpeed *= 1 + p.value; },
    regen: (d, p) => { d.regen += p.value; },
    lifesteal: (d, p) => { d.lifesteal += p.value; },
    hp: (d, p) => { d.hpPer *= 1 + p.value; },
  };

  YD.ACTIVE_SKILLS = {
    guard: (c) => { c.self.shield = { value: c.skill.power, until: c.t + c.skill.duration }; c.line(`${c.self.name}의 ${c.skill.name}! 받는 피해 50% 감소`); },
    volley: (c) => { const dmg = c.self.dps * c.skill.power * 1.2; c.hit(c.foe, dmg); c.line(`${c.self.name}의 ${c.skill.name}! ${Math.round(dmg)} 피해`); },
    aoe: (c) => { const dmg = c.self.dps * c.skill.power; c.hit(c.foe, dmg); c.line(`${c.self.name}의 ${c.skill.name}! 적 전체 ${Math.round(dmg)} 피해`); },
    burst: (c) => { const dmg = c.self.dps * c.skill.power; c.hit(c.foe, dmg); c.line(`${c.self.name}의 ${c.skill.name}! ${Math.round(dmg)} 강타`); },
    weaken: (c) => { c.foe.weaken = { value: c.skill.power, until: c.t + c.skill.duration }; c.line(`${c.self.name}의 ${c.skill.name}! 적 공격력 -30%`); },
    warcry: (c) => { c.self.hp = Math.min(c.self.maxHp, c.self.hp + c.self.maxHp * 0.15); c.self.rage = 45; c.line(`${c.self.name}의 ${c.skill.name}! 체력 회복`); },
    heal: (c) => { c.self.hp = Math.min(c.self.maxHp, c.self.hp + c.self.maxHp * c.skill.power); c.line(`${c.self.name}의 ${c.skill.name}! 회복`); },
  };

  YD.AFFIX_APPLY = {
    flat: (d, v) => { d.flatDmg += v; },
    guard: (d, v) => { d.dmgReduce = Math.min(0.75, d.dmgReduce + v); },
    regen: (d, v) => { d.regen += v; },
    lifesteal: (d, v) => { d.lifesteal += v; },
    rage: (d, v) => { d.rageSpeed *= 1 + v; },
    range: (d, v) => { d.range += v; },
  };

  /* ============================================================
   * 12. 확장 API
   * ============================================================ */
  YD.UNITS = UNITS;
  YD.UNIT_ORDER = UORDER;
  YD.TILE_TYPES = TILE_TYPES;
  YD.BUILDINGS = BUILDINGS;

  YD.registerUnit = function (u) {
    if (!u || !u.id) throw new Error('unit.id required');
    if (!UNITS[u.id]) UORDER.push(u.id);
    UNITS[u.id] = Object.assign({ hp: 50, atk: 10, def: 0.1, range: 1, atkInterval: 1, move: 1, bonus: {}, weak: {}, resist: {}, unlock: {}, cost: { food: 8 } }, u);
    global.dispatchEvent(new CustomEvent('yj:data', { detail: { kind: 'unit', id: u.id } }));
    return UNITS[u.id];
  };
  YD.registerHero = function (h) {
    if (!h || !h.id) throw new Error('hero.id required');
    if (!HEROES.some(x => x.id === h.id)) HEROES.push(h);
    global.dispatchEvent(new CustomEvent('yj:data', { detail: { kind: 'hero', id: h.id } }));
    return h;
  };
  YD.registerEvent = function (e) {
    if (!e || !e.id) throw new Error('event.id required');
    if (!EVENTS.some(x => x.id === e.id)) EVENTS.push(e);
    global.dispatchEvent(new CustomEvent('yj:data', { detail: { kind: 'event', id: e.id } }));
    return e;
  };
  YD.registerTreasure = function (t) {
    if (!t || !t.id) throw new Error('treasure.id required');
    if (!TREASURES.some(x => x.id === t.id)) TREASURES.push(t);
    global.dispatchEvent(new CustomEvent('yj:data', { detail: { kind: 'treasure', id: t.id } }));
    return t;
  };
  YD.unitList = () => UORDER.map(id => UNITS[id]);
  YD.affixById = id => EQUIP_AFFIXES.find(a => a.id === id);
  YD.unitUnlocked = (u, barracksLv) => !u.unlock || !u.unlock.barracks || barracksLv >= u.unlock.barracks;

  global.YD = YD;
})(window);
