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
      startHero: 'gwanheung', officers: ['guanyu', 'jangbi', 'zhaoyun', 'zhugeliang', 'huangzhong', 'machao', 'gangyu', 'wiyeon'], strategy: 'oath',
      motto: '인의의 군주 · 유비와 함께 신야에서',
      bonus: { id: 'shu', captureChance: 0.25, recruitCost: 0.10, atk: 0.16,
        short: '등용 +25%', short2: '공격 +16%',
        desc: '포로 등용 확률 +25% · 모집 비용 -10% · 모든 부대 공격력 +16%' } },
    { id: 'wei', faction: '위', lord: 'caocao',   color: '#4b8bf5', emblem: '🐯', crest: 'tiger', place: '허도', x: 17, y: 4,  aggression: 0.42,
      startHero: 'akjin',     officers: ['caocao', 'hahoudun', 'hahouyeon', 'zhangliao', 'xuhuang', 'zhanghe', 'samaui', 'gwakga'], strategy: 'tiger',
      motto: '난세의 간웅 · 조조와 함께 허도에서',
      bonus: { id: 'wei', march: 0.94, craft: 0.30, short: '행군 +6%', short2: '제련 -30%',
        desc: '모든 행군 속도 +6% · 대장간 철 소모 -30% · 제련 비용 -30%' } },
    { id: 'wu',  faction: '오', lord: 'sunquan',  color: '#e8524a', emblem: '🐢', crest: 'turtle', place: '시상', x: 17, y: 16, aggression: 0.52,
      startHero: 'handang',   officers: ['sunquan', 'zhouyu', 'sunce', 'ganning', 'yeomong', 'yukson', 'taishici', 'hwanggae'], strategy: 'firestorm',
      motto: '강동의 호걸 · 손권과 함께 시상에서',
      bonus: { id: 'wu', bow: 0.12, defense: 0.14, short: '궁병 +12%', short2: '수비 +14%',
        desc: '궁병 피해 +12% · 요새·수비 병력 +14%' } },
    { id: 'dong', faction: '동탁군', lord: 'dongzhuo', color: '#a569d6', emblem: '🐺', crest: 'wolf', place: '장안', x: 8, y: 2, aggression: 0.58,
      startHero: 'jangje',    officers: ['dongzhuo', 'lvbu', 'huaxiong', 'jingung', 'igak', 'gwaksa', 'jangsu', 'gosun'], strategy: 'plunder',
      motto: '폭군의 횡포 · 동탁과 함께 장안에서',
      bonus: { id: 'dong', loot: 0.55, march: 0.80, replenish: 0.14, atk: 0.10,
        short: '전리품 +55%', short2: '약탈 보충 +14%',
        desc: '점령·전투 전리품 자원 +55% · 약탈 행군 +20% · 승리 후 병사 보충 14% · 공격력 +10%' } },
    { id: 'yuan', faction: '원소군', lord: 'yuanshao', color: '#e3b53f', emblem: '🦅', crest: 'eagle', place: '업', x: 8, y: 18, aggression: 0.46,
      startHero: 'goram',     officers: ['yuanshao', 'yanliang', 'wenchou', 'jeosu', 'jeonpung', 'sunugyeong', 'simbae', 'heoyu'], strategy: 'muster',
      motto: '명가의 대장군 · 원소와 함께 업에서',
      bonus: { id: 'yuan', startRes: 0.25, squadCap: 3, short: '자원 +25%', short2: '병사 +3',
        desc: '시작 자원 +25% · 모든 부대 병사 상한 +3' } },
  ];

  /* v9 — 시작 영웅은 각 세력의 레어 8명 중에서만 고른다. (UI.startHeroCandidates)
   *   아래 목록은 v8 세이브 호환용으로만 남긴다(새 코드는 쓰지 않음). */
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
  /* v12 — 유적 개방을 여름 중반(1,200초)으로 앞당기고 Lv.1 수호군을 25 → 15로 완화.
   *   base 11 + rl×4 + 개방 이후 경과 램프(min 8, clock-1200)/150
   *   → 개방 직후 Lv.1 = 15명, Lv.2(낙양) = 19명. 30분 뒤에는 23/27명으로 다시 두꺼워진다
   *     (초반 유적은 쉽게 열되, 후반 유적이 공짜가 되지 않게). */
  YD.RUIN_GUARD = { base: 11, perLevel: 4, timeDiv: 150, timeCap: 8, baseLevel: 2, levelCap: 4 };
  /* v12 — 유적 개방 시각(초). 계절(가을)이 아니라 시계로 연다: 1,200초 = 여름 중반. */
  YD.RUIN_OPEN_AT = 1200;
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
   * 4. 영웅 — 5세력 × 24명 = 120명 (v9)
   *    세력마다 레어 R 8 · 슈퍼레어 SR 10 · 레전드 LR 6.
   *    · 시작 영웅 = 그 세력의 레어 8명 중 1명 (타이틀에서 선택)
   *    · 영웅 모집 = 그 세력 SR/LR 16명 풀에서만, SR 75% / LR 25%
   *    · 에셋이 없는 영웅은 YD.heroBadge()가 세력 컬러·병종 문장·
   *      투구 실루엣·이니셜을 조합한 SVG 초상화 배지를 만들어 준다.
   * ============================================================ */
  YD.HEROES = HEROES;
  YD.RARITY = {
    rare:   { id: 'rare',   label: 'R',  name: '레어',     color: '#8fd0ff', order: 0 },
    sr:     { id: 'sr',     label: 'SR', name: '슈퍼레어', color: '#c9a7ff', order: 1 },
    legend: { id: 'legend', label: 'LR', name: '레전드',   color: '#ffd166', order: 2 },
  };
  YD.rarityLabel = id => (YD.RARITY[id] || YD.RARITY.rare).label;
  YD.rarityName = id => (YD.RARITY[id] || YD.RARITY.rare).name;
  YD.rarityColor = id => (YD.RARITY[id] || YD.RARITY.rare).color;

  /* 기존 아트가 있는 영웅은 그대로 쓰고, 나머지는 배지로 채운다. */
  const HERO_ART = {
    guanyu: 'assets/portraits/guanyu.webp', jangbi: 'assets/portraits/jangbi.webp',
    zhaoyun: 'assets/portraits/zhaoyun.webp', zhugeliang: 'assets/portraits/zhugeliang.webp',
    huangzhong: 'assets/portraits/huangzhong.webp', machao: 'assets/portraits/machao.webp',
    caocao: 'assets/portraits/caocao.webp', hahoudun: 'assets/portraits/hahoudun.webp',
    sunce: 'assets/portraits/sunce.webp', zhouyu: 'assets/portraits/zhouyu.webp',
    lvbu: 'assets/portraits/lvbu.webp', choseon: 'assets/portraits/choseon.webp',
    liubei: 'assets/portraits/liubei.webp', sunquan: 'assets/portraits/sunquan.webp',
    dongzhuo: 'assets/portraits/dongzhuo.webp', yuanshao: 'assets/portraits/yuanshao.webp',
    zhangliao: 'assets/officers/zhangliao.webp', xuhuang: 'assets/officers/xuhuang.webp',
    zhanghe: 'assets/officers/zhanghe.webp', ganning: 'assets/officers/ganning.webp',
    taishici: 'assets/officers/taishici.webp', yanliang: 'assets/officers/yanliang.webp',
    wenchou: 'assets/officers/wenchou.webp', huaxiong: 'assets/officers/huaxiong.webp',
  };
  const HERO_SPRITE = {
    guanyu: 'assets/sprites/guanyu.webp', jangbi: 'assets/sprites/jangbi.webp',
    zhaoyun: 'assets/sprites/zhaoyun.webp', zhugeliang: 'assets/sprites/zhugeliang.webp',
    huangzhong: 'assets/sprites/huangzhong.webp', machao: 'assets/sprites/machao.webp',
    caocao: 'assets/sprites/caocao.webp', hahoudun: 'assets/sprites/hahoudun.webp',
    sunce: 'assets/sprites/sunce.webp', zhouyu: 'assets/sprites/zhouyu.webp',
    lvbu: 'assets/sprites/lvbu.webp', choseon: 'assets/sprites/choseon.webp',
    liubei: 'assets/sprites/liubei.webp', sunquan: 'assets/sprites/sunquan.webp',
    dongzhuo: 'assets/sprites/dongzhuo.webp', yuanshao: 'assets/sprites/yuanshao.webp',
    zhangliao: 'assets/officers/zhangliao.webp', xuhuang: 'assets/officers/xuhuang.webp',
    zhanghe: 'assets/officers/zhanghe.webp', ganning: 'assets/officers/ganning.webp',
    taishici: 'assets/officers/taishici.webp', yanliang: 'assets/officers/yanliang.webp',
    wenchou: 'assets/officers/wenchou.webp', huaxiong: 'assets/officers/huaxiong.webp',
  };

  /* 패시브/액티브 프리셋 — 120명을 같은 규칙으로 채운다. */
  const pct = v => Math.round(v * 100) + '%';
  const PS = {
    atk: v => ({ type: 'atk', value: v, desc: `공격력 +${pct(v)}` }),
    hp: v => ({ type: 'hp', value: v, desc: `최대 체력 +${pct(v)}` }),
    dmgReduce: v => ({ type: 'dmgReduce', value: v, desc: `받는 피해 ${pct(v)} 감소` }),
    range: v => ({ type: 'range', value: v, desc: `사거리 +${v}` }),
    vsBonus: v => ({ type: 'vsBonus', value: v, desc: `상성 특효 +${pct(v)} 추가` }),
    rageSpeed: v => ({ type: 'rageSpeed', value: v, desc: `분노 충전 +${pct(v)}` }),
    regen: v => ({ type: 'regen', value: v, desc: `초당 체력 ${v} 회복` }),
    lifesteal: v => ({ type: 'lifesteal', value: v, desc: `가한 피해의 ${pct(v)} 회복` }),
  };
  const AS = {
    burst: (name, power) => ({ type: 'burst', name, power, desc: `즉시 공격력 ${Math.round(power * 100)}% 강타` }),
    volley: (name, power) => ({ type: 'volley', name, power, desc: `즉시 공격력 ${Math.round(power * 100)}% 사격` }),
    aoe: (name, power) => ({ type: 'aoe', name, power, desc: `적 전체에 ${Math.round(power * 100)}% 피해` }),
    guard: name => ({ type: 'guard', name, power: 0.5, duration: 4, desc: '4초간 받는 피해 50% 감소' }),
    weaken: name => ({ type: 'weaken', name, power: 0.3, duration: 5, desc: '5초간 적 공격력 -30%' }),
    warcry: name => ({ type: 'warcry', name, power: 45, desc: '체력 15% 회복 · 분노 즉시 충전' }),
    heal: name => ({ type: 'heal', name, power: 0.28, desc: '체력 28% 회복' }),
  };
  function H(faction, rarity, id, name, title, unit, icon, passive, active, lore) {
    const h = { id, name, title, icon, unit, faction, rarity, passive, active, lore };
    if (HERO_ART[id]) h.portrait = HERO_ART[id];
    if (HERO_SPRITE[id]) h.sprite = HERO_SPRITE[id];
    return h;
  }

  HEROES.push(
    /* ---------- 촉 (shu) · 24명 — 레어 8 / SR 10 / LR 6 ---------- */
    H('shu', 'rare', 'yohwa', '요화', '강개의 방패', 'shield', '🛡', PS.hp(0.12), AS.guard('철벽 방어'), '유비를 끝까지 따르며 전장을 지킨 촉의 노장.'),
    H('shu', 'rare', 'noedong', '뇌동', '산악의 창', 'shield', '⚔', PS.dmgReduce(0.07), AS.burst('산악 강타', 2.1), '험한 산길을 지키는 촉의 산악 수비수.'),
    H('shu', 'rare', 'wangping', '왕평', '무당의 수비수', 'spear', '🔱', PS.hp(0.14), AS.guard('무당 방어'), '한중을 지켜 낸 촉의 든든한 수비수.'),
    H('shu', 'rare', 'oui', '오의', '국경의 창', 'spear', '🔱', PS.atk(0.10), AS.burst('국경 찌르기', 2.2), '촉의 북쪽 국경을 굳게 지킨 창병장.'),
    H('shu', 'rare', 'masok', '마속', '참마의 모사', 'bow', '🪶', PS.rageSpeed(0.20), AS.volley('계략 사격', 2.2), '재주는 뛰어났으나 가정을 잃은 젊은 참모.'),
    H('shu', 'rare', 'jangik', '장억', '한중의 명궁', 'bow', '🏹', PS.range(1), AS.volley('한중 저격', 2.1), '한중 산길을 내려다보는 촉의 명궁.'),
    H('shu', 'rare', 'madae', '마대', '촉의 철기', 'cavalry', '🐎', PS.atk(0.11), AS.burst('철기 돌격', 2.2), '마초의 뒤를 이어 촉의 기병을 이끌었다.'),
    H('shu', 'rare', 'gwanheung', '관흥', '아버지의 창', 'cavalry', '🐎', PS.atk(0.12), AS.burst('청룡 계승', 2.3), '관우의 아들. 아버지의 창법을 이어받았다.'),

    H('shu', 'sr', 'huangzhong', '황충', '백발의 명궁', 'bow', '🦅', PS.range(1), AS.volley('백발 연사', 2.4), '백발이 되어도 화살은 더 정확해졌다.'),
    H('shu', 'sr', 'gangyu', '강유', '천수의 후계', 'spear', '🐉', PS.vsBonus(0.16), AS.burst('천수 창격', 2.5), '제갈량의 뒤를 이어 촉을 이끈 천수의 장수.'),
    H('shu', 'sr', 'wiyeon', '위연', '반골의 기병', 'cavalry', '🐎', PS.atk(0.18), AS.aoe('연환 돌격', 1.7), '한중을 지키며 적진을 가르는 촉의 맹장.'),
    H('shu', 'sr', 'bangtong', '방통', '봉추의 모사', 'bow', '🪶', PS.rageSpeed(0.30), AS.aoe('연환계', 1.8), '와룡과 이름을 나란히 한 봉추의 책사.'),
    H('shu', 'sr', 'beopjeong', '법정', '촉의 책사', 'bow', '📜', PS.rageSpeed(0.25), AS.weaken('이간계'), '한중 공략의 판을 짠 촉의 책사.'),
    H('shu', 'sr', 'gwanpyeong', '관평', '관씨의 후계', 'shield', '🛡', PS.hp(0.18), AS.guard('가문의 방패'), '관우의 아들. 가문의 명예를 걸고 전열을 지킨다.'),
    H('shu', 'sr', 'juchang', '주창', '촉의 투창', 'spear', '🔱', PS.atk(0.15), AS.burst('투창 일격', 2.4), '창을 던져 적장을 꿰뚫는 촉의 맹장.'),
    H('shu', 'sr', 'eoman', '엄안', '노장의 창', 'spear', '🔱', PS.hp(0.16), AS.burst('노익장', 2.4), '늙어서도 창을 놓지 않은 촉의 노장.'),
    H('shu', 'sr', 'maryang', '마량', '백미의 모사', 'bow', '📜', PS.rageSpeed(0.28), AS.heal('백미의 지략'), '눈썹이 흰 다섯 형제 중 가장 뛰어난 참모.'),
    H('shu', 'sr', 'jangwan', '장완', '촉의 재상', 'shield', '🛡', PS.regen(2.5), AS.heal('국정 안정'), '제갈량 사후 촉의 국정을 맡은 재상.'),

    H('shu', 'legend', 'guanyu', '관우', '청룡의 무신', 'spear', '🐉', PS.vsBonus(0.20), AS.burst('청룡언월도', 2.8), '의로움 하나로 군사를 모은다. 기병을 베는 창끝이 무섭다.'),
    H('shu', 'legend', 'jangbi', '장비', '분노의 호걸', 'shield', '🐗', PS.regen(3.5), AS.warcry('분노의 함성'), '목소리만으로 적의 진형이 무너진다. 장팔사모의 주인.'),
    H('shu', 'legend', 'zhaoyun', '조운', '칠진칠출', 'cavalry', '🐴', PS.atk(0.18), AS.aoe('칠진칠출', 1.7), '적진을 일곱 번 드나들어도 흠집 하나 없다.'),
    H('shu', 'legend', 'zhugeliang', '제갈량', '와룡의 모사', 'bow', '🪶', PS.rageSpeed(0.50), AS.aoe('팔진도', 1.9), '깃털 부채 하나로 천리를 내다본다.'),
    H('shu', 'legend', 'machao', '마초', '서량의 철기', 'cavalry', '🐎', PS.atk(0.22), AS.burst('서량 철기', 2.5), '서량의 철기가 지나간 자리엔 풀 한 포기 남지 않는다.'),
    H('shu', 'legend', 'liubei', '유비', '인덕의 군주', 'shield', '👑', PS.hp(0.20), AS.heal('인덕의 어울림'), '사람을 얻는 것이 천하를 얻는 것. 촉한의 군주.'),

    /* ---------- 위 (wei) · 24명 — 레어 8 / SR 10 / LR 6 ---------- */
    H('wei', 'rare', 'johong', '조홍', '조씨의 방패', 'shield', '🛡', PS.hp(0.13), AS.guard('친위 방어'), '조조의 사촌. 조씨 일가의 방패로 늘 앞장섰다.'),
    H('wei', 'rare', 'join', '조인', '번성의 수비수', 'shield', '🛡', PS.dmgReduce(0.08), AS.guard('번성 철벽'), '번성을 지켜 낸 위의 수비 명장.'),
    H('wei', 'rare', 'akjin', '악진', '선등의 용사', 'spear', '🔱', PS.atk(0.12), AS.burst('선등 돌격', 2.2), '성을 오르는 선봉을 늘 맡은 위의 용사.'),
    H('wei', 'rare', 'ijeon', '이전', '청주의 창', 'spear', '🔱', PS.hp(0.12), AS.burst('청주 창격', 2.1), '청주 출신으로 위의 창병을 이끈 장수.'),
    H('wei', 'rare', 'ugeum', '우금', '엄격한 군율', 'bow', '🏹', PS.dmgReduce(0.07), AS.volley('군율 사격', 2.1), '군율을 어긴 자는 누구도 용서하지 않았다.'),
    H('wei', 'rare', 'johyu', '조휴', '대장군의 후계', 'bow', '🏹', PS.range(1), AS.volley('진격 사격', 2.2), '조씨 일가의 젊은 대장군.'),
    H('wei', 'rare', 'bangdeok', '방덕', '백마의 장수', 'cavalry', '🐎', PS.atk(0.12), AS.burst('백마 돌격', 2.3), '백마를 타고 적진을 가르는 서량 출신 장수.'),
    H('wei', 'rare', 'jochang', '조창', '황수아의 아들', 'cavalry', '🐎', PS.hp(0.12), AS.burst('황수아 돌격', 2.2), '황수아를 이끌고 북방을 평정한 위의 왕자.'),

    H('wei', 'sr', 'hahouyeon', '하후연', '질풍의 장수', 'spear', '🔱', PS.atk(0.18), AS.burst('질풍 창격', 2.5), '삼 일에 오백 리를 달리는 위의 질풍 장수.'),
    H('wei', 'sr', 'xuhuang', '서황', '철벽의 방패', 'spear', '🛡', PS.dmgReduce(0.10), AS.aoe('장판파 진격', 1.7), '지키는 싸움이라면 그를 따를 자가 없다.'),
    H('wei', 'sr', 'zhanghe', '장합', '예측의 명수', 'bow', '🏹', PS.atk(0.16), AS.volley('변화무쌍', 2.5), '적의 허를 읽고 진형을 바꾸는 노련한 장수.'),
    H('wei', 'sr', 'jeonwi', '전위', '호위의 맹장', 'shield', '🛡', PS.hp(0.20), AS.aoe('쌍철극', 1.8), '조조의 곁을 지킨 위의 호위 맹장.'),
    H('wei', 'sr', 'sunuk', '순욱', '왕좌의 모사', 'bow', '📜', PS.rageSpeed(0.30), AS.heal('왕좌의 지략'), '조조의 왕좌를 세운 위의 참모.'),
    H('wei', 'sr', 'jeonguk', '정욱', '책략의 노장', 'shield', '📜', PS.dmgReduce(0.12), AS.weaken('계략 봉쇄'), '십면매복의 계를 세운 위의 노장.'),
    H('wei', 'sr', 'gahu', '가후', '독계의 모사', 'bow', '🪶', PS.rageSpeed(0.28), AS.weaken('독계'), '남의 칼로 싸우는 법을 아는 독계의 모사.'),
    H('wei', 'sr', 'jobi', '조비', '위의 세자', 'shield', '👑', PS.hp(0.18), AS.warcry('위왕의 함성'), '위왕의 자리에 오른 조조의 아들.'),
    H('wei', 'sr', 'jonghoe', '종회', '낙양의 책사', 'bow', '📜', PS.rageSpeed(0.25), AS.aoe('팔문금쇄진', 1.8), '촉을 멸하는 대군을 지휘한 젊은 책사.'),
    H('wei', 'sr', 'deungae', '등애', '음평의 기습', 'spear', '⛰', PS.atk(0.17), AS.burst('음평 기습', 2.5), '험한 음평길을 넘어 성도를 위협한 위의 명장.'),

    H('wei', 'legend', 'caocao', '조조', '난세의 간웅', 'shield', '🐯', PS.dmgReduce(0.12), AS.warcry('위무의 함성'), '나는 차라리 천하의 사람을 저지르겠다.'),
    H('wei', 'legend', 'hahoudun', '하후돈', '독안의 장수', 'shield', '🛡', PS.hp(0.18), AS.guard('철벽 방어진'), '눈 하나를 잃고도 적을 이끌고 싸웠다.'),
    H('wei', 'legend', 'zhangliao', '장료', '위의 두려움', 'cavalry', '🐺', PS.atk(0.20), AS.burst('소요진 돌격', 2.7), '소요진에서 손권의 군세를 무너뜨린 위의 기병장.'),
    H('wei', 'legend', 'heojeo', '허저', '호치의 맹장', 'cavalry', '🐯', PS.hp(0.22), AS.warcry('호치의 포효'), '맨몸으로 소를 끌던 힘을 지닌 위의 호위.'),
    H('wei', 'legend', 'samaui', '사마의', '산을 등진 승상', 'bow', '🪶', PS.rageSpeed(0.45), AS.aoe('수성지계', 1.9), '기다림으로 제갈량을 이긴 위의 대도독.'),
    H('wei', 'legend', 'gwakga', '곽가', '귀재의 모사', 'bow', '🪶', PS.rageSpeed(0.40), AS.volley('귀재의 일격', 2.8), '서른에 요절한 위의 귀재. 계략은 신들렸다.'),

    /* ---------- 오 (wu) · 24명 — 레어 8 / SR 10 / LR 6 ---------- */
    H('wu', 'rare', 'jeongbo', '정보', '강동의 방패', 'shield', '🛡', PS.hp(0.13), AS.guard('강동 방어'), '손씨 일가를 지킨 강동의 원로.'),
    H('wu', 'rare', 'juyeon', '주연', '여강의 수비수', 'shield', '🛡', PS.dmgReduce(0.08), AS.guard('여강 철벽'), '여강을 굳게 지킨 오의 수비수.'),
    H('wu', 'rare', 'handang', '한당', '강동의 노장', 'spear', '🔱', PS.atk(0.12), AS.burst('노장 창격', 2.2), '손견 때부터 삼대를 섬긴 강동의 노장.'),
    H('wu', 'rare', 'seoseong', '서성', '두루의 창', 'spear', '🔱', PS.hp(0.12), AS.burst('두루 돌파', 2.1), '적의 허를 찌르는 오의 창병장.'),
    H('wu', 'rare', 'jeongbong', '정봉', '숲의 명궁', 'bow', '🏹', PS.range(1), AS.volley('숲 사격', 2.1), '숲에서 적장을 노리는 오의 명궁.'),
    H('wu', 'rare', 'banjang', '반장', '외팔의 명궁', 'bow', '🎯', PS.atk(0.10), AS.volley('일수 사격', 2.2), '한 팔로도 백발백중을 자랑한 오의 명궁.'),
    H('wu', 'rare', 'neungtong', '능통', '강동의 기병', 'cavalry', '🐎', PS.atk(0.12), AS.burst('기병 돌격', 2.3), '젊은 나이에 강동 기병을 이끈 장수.'),
    H('wu', 'rare', 'jangheum', '장흠', '강동의 수군', 'cavalry', '🐎', PS.hp(0.12), AS.burst('수군 상륙', 2.2), '강을 건너 적진을 치는 오의 수군 장수.'),

    H('wu', 'sr', 'taishici', '태사자', '신사의 명궁', 'bow', '🎯', PS.range(1), AS.volley('천리안', 2.4), '백 걸음 밖 깃대를 맞히는 강동의 명궁.'),
    H('wu', 'sr', 'hwanggae', '황개', '고육의 노장', 'shield', '🛡', PS.hp(0.20), AS.aoe('고육지계', 1.7), '매를 맞고도 적을 속인 고육지계의 노장.'),
    H('wu', 'sr', 'juta', '주태', '몸으로 지키는 자', 'shield', '🛡', PS.regen(3.0), AS.guard('육신 방패'), '손권의 몸을 가린 오의 충신.'),
    H('wu', 'sr', 'nosuk', '노숙', '강동의 장자', 'bow', '📜', PS.rageSpeed(0.28), AS.heal('강동의 지략'), '유비와 손권의 동맹을 성사시킨 오의 참모.'),
    H('wu', 'sr', 'daegyo', '대교', '강동의 미인', 'bow', '🦋', PS.rageSpeed(0.30), AS.weaken('미혹의 선율'), '강동의 두 교 중 언니. 지혜와 미모를 갖췄다.'),
    H('wu', 'sr', 'songyeon', '손견', '호랑이의 아버지', 'cavalry', '🐯', PS.atk(0.18), AS.burst('호랑이 돌격', 2.5), '강동의 기틀을 세운 호랑이 같은 장수.'),
    H('wu', 'sr', 'gamtaek', '감택', '강동의 책사', 'bow', '📜', PS.rageSpeed(0.26), AS.weaken('설전'), '혀 하나로 적을 꺾는 오의 책사.'),
    H('wu', 'sr', 'yeobeom', '여범', '강동의 행정가', 'spear', '🔱', PS.hp(0.16), AS.heal('군량 수송'), '오의 군량과 행정을 맡은 충신.'),
    H('wu', 'sr', 'jegalgeun', '제갈근', '오의 사신', 'shield', '🪶', PS.dmgReduce(0.10), AS.weaken('동맹 설득'), '촉과 오의 동맹을 이어 준 사신.'),
    H('wu', 'sr', 'jangso', '장소', '강동의 재상', 'bow', '📜', PS.rageSpeed(0.25), AS.heal('오의 안정'), '손권을 제왕으로 세운 오의 재상.'),

    H('wu', 'legend', 'zhouyu', '주유', '적벽의 화공', 'bow', '🔥', PS.rageSpeed(0.35), AS.volley('적벽 화공', 2.9), '동남풍이 부는 날, 강물이 불타올랐다.'),
    H('wu', 'legend', 'sunquan', '손권', '호걸의 후계', 'shield', '👑', PS.hp(0.20), AS.warcry('강동의 함성'), '아버지와 형의 뜻을 이어 강동을 지킨 오의 군주.'),
    H('wu', 'legend', 'sunce', '손책', '소패왕', 'cavalry', '🔥', PS.atk(0.20), AS.aoe('소패왕의 돌격', 1.8), '강동의 작은 패왕, 천하를 반쯤 손에 쥐었다.'),
    H('wu', 'legend', 'ganning', '감녕', '백기습의 도적', 'cavalry', '🔔', PS.lifesteal(0.12), AS.burst('백기습', 2.8), '방울을 울리며 적진을 가르는 강동의 맹장.'),
    H('wu', 'legend', 'yeomong', '여몽', '오의 대도독', 'spear', '📚', PS.vsBonus(0.18), AS.aoe('백의의 습격', 1.9), '학문을 익혀 다시 태어난 오의 대도독.'),
    H('wu', 'legend', 'yukson', '육손', '청년 대도독', 'bow', '🔥', PS.rageSpeed(0.40), AS.aoe('화소연영', 1.9), '이릉에서 유비의 대군을 불태운 젊은 대도독.'),

    /* ---------- 동탁군 (dong) · 24명 — 레어 8 / SR 10 / LR 6 ---------- */
    H('dong', 'rare', 'jangje', '장제', '동탁의 심복', 'shield', '🛡', PS.hp(0.12), AS.guard('심복 방어'), '동탁의 곁을 지킨 서량의 심복.'),
    H('dong', 'rare', 'hayi', '하의', '서량의 방패', 'shield', '🛡', PS.dmgReduce(0.07), AS.guard('서량 철벽'), '서량 군의 전열을 지킨 방패병장.'),
    H('dong', 'rare', 'ubo', '우보', '서량의 창', 'spear', '🔱', PS.atk(0.11), AS.burst('서량 창격', 2.1), '서량의 거친 창병을 이끈 장수.'),
    H('dong', 'rare', 'isuk', '이숙', '동탁의 친위', 'spear', '🔱', PS.hp(0.12), AS.burst('친위 돌격', 2.1), '동탁을 호위한 친위대의 창.'),
    H('dong', 'rare', 'hojin', '호진', '서량의 궁수', 'bow', '🏹', PS.range(1), AS.volley('서량 사격', 2.1), '말 위에서 쏘는 서량의 궁수.'),
    H('dong', 'rare', 'songheon', '송헌', '서량의 명궁', 'bow', '🏹', PS.atk(0.10), AS.volley('말 위의 사격', 2.2), '달리는 말 위에서도 과녁을 놓치지 않는다.'),
    H('dong', 'rare', 'janghoeng', '장횡', '서량의 기병', 'cavalry', '🐎', PS.atk(0.12), AS.burst('서량 기습', 2.2), '서량의 빠른 기병을 이끈 장수.'),
    H('dong', 'rare', 'yangbong', '양봉', '서량의 창기병', 'cavalry', '🐎', PS.hp(0.12), AS.burst('창기병 돌격', 2.2), '창을 든 기병으로 적진을 뚫는다.'),

    H('dong', 'sr', 'iyu', '이유', '동탁의 모사', 'bow', '📜', PS.rageSpeed(0.32), AS.weaken('독계'), '동탁의 폭정을 설계한 서량의 책사.'),
    H('dong', 'sr', 'jangsu', '장수', '완성의 장수', 'spear', '🔱', PS.atk(0.17), AS.burst('완성 창격', 2.5), '완성에서 조조를 위협한 서량의 장수.'),
    H('dong', 'sr', 'hochaa', '호차아', '여포의 부장', 'cavalry', '🐎', PS.atk(0.15), AS.burst('철기 돌격', 2.4), '여포의 철기를 이끈 서량의 기병장.'),
    H('dong', 'sr', 'chaeong', '채옹', '한의 문인', 'bow', '📜', PS.rageSpeed(0.26), AS.heal('문인의 위로'), '한의 마지막 문인. 서예와 학문의 대가.'),
    H('dong', 'sr', 'wangyun', '왕윤', '연환계의 주모자', 'bow', '🦋', PS.rageSpeed(0.28), AS.weaken('연환계'), '초선을 이용해 동탁을 무너뜨린 사도.'),
    H('dong', 'sr', 'gosun', '고순', '함진영의 지휘', 'spear', '🛡', PS.dmgReduce(0.12), AS.aoe('함진영 돌파', 1.8), '함진영을 이끌고 적진을 무너뜨린 여포의 부장.'),
    H('dong', 'sr', 'seoyeong', '서영', '동탁의 장수', 'cavalry', '🐎', PS.atk(0.14), AS.burst('서량 돌격', 2.3), '동탁을 따르던 서량의 장수.'),
    H('dong', 'sr', 'choseon', '초선', '미혹의 춤', 'bow', '🦋', PS.rageSpeed(0.50), AS.weaken('유혹의 춤'), '칼보다 춤이 빠르다.'),
    H('dong', 'sr', 'beonjo', '번조', '동탁의 부장', 'shield', '🛡', PS.hp(0.18), AS.guard('장안 방어'), '장안성을 지킨 동탁의 부장.'),
    H('dong', 'sr', 'jangnyo_dong', '장료', '여포의 부장', 'cavalry', '🐺', PS.atk(0.16), AS.burst('소요진 습격', 2.4), '여포의 밑에서 싸우던 젊은 장료. 훗날 위의 명장이 된다.'),

    H('dong', 'legend', 'dongzhuo', '동탁', '폭군의 횡포', 'shield', '👑', PS.hp(0.24), AS.warcry('폭군의 함성'), '한의 조정을 손에 쥐고 천하를 흔든 서량의 폭군.'),
    H('dong', 'legend', 'lvbu', '여포', '무쌍의 장수', 'cavalry', '⚔', PS.atk(0.24), AS.aoe('무쌍난무', 2.0), '천하의 무장. 기병대를 이끌면 적진이 갈라진다.'),
    H('dong', 'legend', 'huaxiong', '화웅', '사수관의 관문', 'shield', '⚔', PS.hp(0.20), AS.guard('철문 수비'), '사수관을 막아선 동탁군의 거한.'),
    H('dong', 'legend', 'jingung', '진궁', '여포의 모사', 'bow', '🪶', PS.rageSpeed(0.38), AS.weaken('진궁의 계략'), '여포를 세 번이나 위기에서 구한 책사.'),
    H('dong', 'legend', 'igak', '이각', '서량의 폭장', 'cavalry', '🐎', PS.atk(0.20), AS.aoe('서량 학살', 1.8), '장안을 유린한 서량의 폭장.'),
    H('dong', 'legend', 'gwaksa', '곽사', '서량의 폭장', 'spear', '🔱', PS.hp(0.20), AS.burst('서량 창격', 2.6), '이각과 함께 장안을 차지한 서량의 폭장.'),

    /* ---------- 원소군 (yuan) · 24명 — 레어 8 / SR 10 / LR 6 ---------- */
    H('yuan', 'rare', 'gwakdo', '곽도', '원소의 참모', 'shield', '📜', PS.dmgReduce(0.07), AS.guard('참모의 방어'), '원소의 총애를 받은 하북의 참모.'),
    H('yuan', 'rare', 'wangchan', '왕찬', '문인의 방패', 'shield', '📜', PS.hp(0.12), AS.guard('문인의 수비'), '하북의 문인. 붓과 방패를 함께 들었다.'),
    H('yuan', 'rare', 'bonggi', '봉기', '하북의 창', 'spear', '🔱', PS.atk(0.11), AS.burst('하북 창격', 2.1), '하북의 창병을 이끈 장수.'),
    H('yuan', 'rare', 'hamu', '하무', '하북의 선봉', 'spear', '🔱', PS.hp(0.12), AS.burst('선봉 돌격', 2.1), '하북 군의 선봉을 맡은 장수.'),
    H('yuan', 'rare', 'choseok', '초촉', '하북의 궁수', 'bow', '🏹', PS.range(1), AS.volley('하북 사격', 2.1), '하북의 궁수대를 이끈 장수.'),
    H('yuan', 'rare', 'jinrim', '진림', '하북의 문인', 'bow', '📜', PS.rageSpeed(0.20), AS.weaken('격문'), '원소를 위해 격문을 쓴 하북의 문인.'),
    H('yuan', 'rare', 'jangnam', '장남', '하북의 기병', 'cavalry', '🐎', PS.atk(0.12), AS.burst('하북 기습', 2.2), '하북의 기병을 이끌고 적진을 찔렀다.'),
    H('yuan', 'rare', 'jeonhae', '전해', '하북의 창기병', 'cavalry', '🐎', PS.hp(0.12), AS.burst('창기병 돌격', 2.2), '창을 든 하북 기병의 선봉.'),

    H('yuan', 'sr', 'simbae', '심배', '업의 수비수', 'shield', '🛡', PS.dmgReduce(0.12), AS.guard('업성 철벽'), '업성을 끝까지 지킨 하북의 충신.'),
    H('yuan', 'sr', 'heoyu', '허유', '하북의 책사', 'bow', '📜', PS.rageSpeed(0.30), AS.weaken('허유의 계략'), '조조에게 달아나 관도전의 판을 뒤집은 책사.'),
    H('yuan', 'sr', 'simsim', '순심', '하북의 충신', 'bow', '📜', PS.rageSpeed(0.26), AS.heal('충언'), '원소에게 바른 말을 아끼지 않은 충신.'),
    H('yuan', 'sr', 'wonsang', '원상', '하북의 후계', 'cavalry', '🐎', PS.atk(0.16), AS.aoe('하북 돌격', 1.8), '원소의 뒤를 이으려 한 하북의 후계.'),
    H('yuan', 'sr', 'wondam', '원담', '하북의 장남', 'spear', '🔱', PS.atk(0.16), AS.burst('장남 창격', 2.4), '원소의 장남. 동생과 하북을 다퉜다.'),
    H('yuan', 'sr', 'wonhui', '원희', '하북의 막내', 'shield', '🛡', PS.hp(0.18), AS.guard('막내의 방패'), '원소의 막내아들. 하북의 뒤를 지켰다.'),
    H('yuan', 'sr', 'janghap_yuan', '장합', '하북의 기병장', 'spear', '🔱', PS.atk(0.17), AS.burst('변화무쌍', 2.5), '관도에서 조조에게 귀순한 하북의 기병장.'),
    H('yuan', 'sr', 'janghun', '장훈', '하북의 참모', 'shield', '📜', PS.dmgReduce(0.10), AS.weaken('계략 봉쇄'), '원소를 위해 계략을 세운 하북의 참모.'),
    H('yuan', 'sr', 'goram', '고람', '하북의 창', 'spear', '🔱', PS.atk(0.15), AS.burst('고람 창격', 2.4), '관도에서 순우경과 함께 조조를 막은 장수.'),
    H('yuan', 'sr', 'yeowihwang', '여위황', '하북의 궁수', 'bow', '🏹', PS.range(1), AS.volley('하북 저격', 2.4), '관도를 지킨 하북의 궁수장.'),

    H('yuan', 'legend', 'yuanshao', '원소', '명가의 대장군', 'bow', '👑', PS.rageSpeed(0.40), AS.aoe('명문 총공격', 1.9), '사세삼공의 명가. 하북을 손에 쥔 대장군.'),
    H('yuan', 'legend', 'yanliang', '안량', '하북의 선봉', 'spear', '🔱', PS.atk(0.22), AS.burst('선봉 참수', 2.7), '하북의 선봉. 창끝이 적장의 목을 먼저 찾는다.'),
    H('yuan', 'legend', 'wenchou', '문추', '하북의 철기', 'cavalry', '🐎', PS.hp(0.15), AS.aoe('하북 철기', 1.8), '안량과 함께 하북을 지킨 쌍벽의 기병장.'),
    H('yuan', 'legend', 'jeosu', '저수', '하북의 노장', 'bow', '📜', PS.rageSpeed(0.38), AS.weaken('노장의 계략'), '관도전의 패배를 미리 본 하북의 노장.'),
    H('yuan', 'legend', 'jeonpung', '전풍', '하북의 강직', 'bow', '📜', PS.vsBonus(0.20), AS.volley('전풍의 일격', 2.7), '바른 말을 하다 감옥에 갇힌 하북의 강직한 신하.'),
    H('yuan', 'legend', 'sunugyeong', '순우경', '하북의 맹장', 'shield', '🛡', PS.hp(0.22), AS.warcry('순우경의 함성'), '관도의 군량을 들고 조조와 맞선 하북의 맹장.')
  );

  /* 세력 컬러 · 병종 문장 · 투구 실루엣 · 이니셜 → SVG 초상화 배지 */
  const FAC_COLOR = {}, FAC_HANJA = { shu: '蜀', wei: '魏', wu: '吳', dong: '董', yuan: '袁' };
  YD.FACTIONS.forEach(f => { FAC_COLOR[(f.bonus && f.bonus.id) || f.id] = f.color; });
  const UNIT_GLYPH = {
    shield: '<path d="M-11 -12 L11 -12 L11 2 C11 10 5 15 0 18 C-5 15 -11 10 -11 2 Z"/>',
    spear: '<path d="M0 -17 L4 -7 L0 -2 L-4 -7 Z"/><rect x="-1.4" y="-3" width="2.8" height="20" rx="1.4"/>',
    bow: '<path d="M-9 -13 C10 -8 10 8 -9 13" fill="none" stroke-width="2.8"/><line x1="-9" y1="-13" x2="-9" y2="13" stroke-width="1.6"/>',
    cavalry: '<path d="M-12 7 L-6 -2 L0 3 L6 -3 L12 5 L12 10 L-12 10 Z"/>',
  };
  YD.heroBadge = function (h) {
    const color = FAC_COLOR[h.faction] || '#c8a24a';
    const rc = YD.rarityColor(h.rarity);
    const hanja = FAC_HANJA[h.faction] || '三';
    const initial = String(h.name || '?').slice(0, 1);
    const glyph = UNIT_GLYPH[h.unit] || UNIT_GLYPH.shield;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">`
      + `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="${color}"/><stop offset=".55" stop-color="${color}" stop-opacity=".38"/>`
      + `<stop offset="1" stop-color="#0d0804"/></linearGradient></defs>`
      + `<rect width="96" height="96" fill="url(#g)"/>`
      + `<circle cx="48" cy="46" r="34" fill="#000" opacity=".14"/>`
      /* 어깨 갑옷 */
      + `<path d="M12 96 C16 76 30 67 40 65 L56 65 C66 67 80 76 84 96 Z" fill="#1b1209"/>`
      + `<path d="M40 65 L48 76 L56 65" fill="none" stroke="${color}" stroke-width="2.2" opacity=".85"/>`
      /* 목 · 얼굴 */
      + `<rect x="42" y="55" width="12" height="13" rx="4" fill="#d9a878"/>`
      + `<ellipse cx="48" cy="46" rx="14" ry="16" fill="#f2c9a2"/>`
      /* 수염 */
      + `<path d="M36 52 C36 63 42 70 48 70 C54 70 60 63 60 52 L55.5 59 C51.5 62 44.5 62 40.5 59 Z" fill="#2a1a0c" opacity=".82"/>`
      /* 투구 — 챙 · 볼가리개 · 깃털 */
      + `<path d="M31 41 C31 26 38 16 48 16 C58 16 65 26 65 41 L58 41 L58 37 C58 31.5 54 28 48 28 C42 28 38 31.5 38 37 L38 41 Z" fill="#e8e2d2"/>`
      + `<path d="M32 36.5 L64 36.5 L64 40 L32 40 Z" fill="${color}"/>`
      + `<path d="M31 42 L26.5 55 L32 55 L35.5 46 Z" fill="#cfc8b8"/>`
      + `<path d="M65 42 L69.5 55 L64 55 L60.5 46 Z" fill="#cfc8b8"/>`
      + `<path d="M48 16 C45.5 9.5 47.5 5.5 52 3.5 C52 9 51 13 49.5 16.5 Z" fill="${rc}"/>`
      /* 눈 · 눈썹 */
      + `<ellipse cx="42.4" cy="47.4" rx="1.9" ry="2.3" fill="#231407"/>`
      + `<ellipse cx="53.6" cy="47.4" rx="1.9" ry="2.3" fill="#231407"/>`
      + `<path d="M38.5 43.4 L45.5 42.4 M50.5 42.4 L57.5 43.4" stroke="#3a2410" stroke-width="1.3" stroke-linecap="round"/>`
      /* 세력 한자 · 이니셜 · 병종 문장 */
      + `<text x="7" y="18" font-family="sans-serif" font-size="12" font-weight="700" fill="#fff" opacity=".72">${hanja}</text>`
      + `<circle cx="80" cy="82" r="11.5" fill="#0d0804" opacity=".8" stroke="${rc}" stroke-width="1.4"/>`
      + `<text x="80" y="86.2" font-family="sans-serif" font-size="11.5" font-weight="700" text-anchor="middle" fill="#fff">${initial}</text>`
      + `<g transform="translate(16 84) scale(.46)" fill="#fff" opacity=".82">${glyph}</g>`
      + `<rect x="1.5" y="1.5" width="93" height="93" fill="none" stroke="${rc}" stroke-width="2.4" opacity=".92"/>`
      + `</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };
  HEROES.forEach(h => { if (!h.portrait) h.portrait = YD.heroBadge(h); });

  /* 세력별 조회 — 시작 영웅은 레어 8명, 모집은 SR/LR 16명 */
  YD.heroesOf = (fid, rarity) => HEROES.filter(h => h.faction === fid && (!rarity || h.rarity === rarity));
  YD.startHeroes = fid => YD.heroesOf(fid, 'rare');
  YD.gachaHeroes = fid => HEROES.filter(h => h.faction === fid && (h.rarity === 'sr' || h.rarity === 'legend'));
  YD.heroById = id => HEROES.find(h => h.id === id) || null;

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
  /* v12 — 목재 병목 해소: 산림 목재 생산량 +50%(0.22 → 0.33). 식량 4,400 : 목재 108로
   *   벌어지던 중반 자원 곡선을 건물 목재 비용 -25%와 함께 당긴다. */
  tile({ id: 'forest', name: '산림', icon: '🌲', ground: '#2f6b46', ground2: '#285c3c',
    resource: 'wood', yield: 0.33, extra: { scroll: 0.012 }, desc: '목재와 두루마리를 생산한다. 목재 생산이 가장 많다.' });
  tile({ id: 'mine', name: '철광', icon: '⛏', ground: '#7a7469', ground2: '#6b665c',
    resource: 'iron', yield: 0.19, desc: '철을 생산한다. 요새·장비의 핵심.' });
  tile({ id: 'ruin', name: '유적', icon: '🏛', ground: '#6b4f8a', ground2: '#5c4278',
    resource: 'scroll', yield: 0.05, ruin: true, desc: '여름 중반(20분)에 개방. Lv.10 또는 3개 동시 점령이 승리 조건.' });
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
  /* v12 — 건물 목재 비용 -25%. 식량만 쌓이고 목재에서 막히던 증축 병목을 푼다. */
  const WOODCUT = 0.75;
  BUILDINGS.capital = { id: 'capital', name: '본진', icon: '🏯', max: 10,
    desc: '모든 건물의 최대 레벨. 본진 Lv.이 다른 건물 상한.',
    cost: lv => ({ wood: Math.round((40 + lv * 28) * WOODCUT), food: Math.round(60 + lv * 42) }),
    time: lv => 4 + lv * 1.2 };
  BUILDINGS.barracks = { id: 'barracks', name: '병영', icon: '⚔', max: 10,
    desc: '병종 해금 · 부대 수 증가 · 병사 상한.',
    cost: lv => ({ wood: Math.round((34 + lv * 24) * WOODCUT), food: Math.round(52 + lv * 34) }),
    time: lv => 4 + lv * 1.0 };
  BUILDINGS.smithy = { id: 'smithy', name: '대장간', icon: '🔨', max: 10,
    desc: '전용장비 제련/리롤 · 장비 칸 증가.',
    cost: lv => ({ wood: Math.round((28 + lv * 20) * WOODCUT), iron: Math.round(15 + lv * 18) }),
    time: lv => 4 + lv * 1.0 };
  BUILDINGS.fortress = { id: 'fortress', name: '요새', icon: '🚩', max: 3,
    desc: '맵당 최대 3개. 원거리 출진 거점(행군 -50%).',
    cost: () => ({ wood: Math.round(90 * WOODCUT), iron: 55 }), time: () => 5 };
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
  YD.HERO_RECRUIT = { scroll: 26, food: 55, growth: 1.28 };   // v9 — 16명 풀에 맞춰 상승폭 완화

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
  /* v10 · 군주 책략 자동 발동 — 전투 카드의 [자동] 토글이 켜져 있으면 엔진이 알아서 누른다.
   *   minTime: 개전 후 이만큼 지나야 발동(첫 연출을 가리지 않는다)
   *   foeFloor: 적 체력이 최대치의 이 비율 아래면 아껴 둔다(자폭 낭비 방지)
   *   needMine: 내 체력이 최대치의 이 비율 위일 때만(이미 전멸 직전이면 쓸모없다) */
  YD.AUTO_STRATEGY = { minTime: 0.8, foeFloor: 0.22, needMine: 0.06 };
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
    startPower: 6,        // v10 — 초반 러시 완화(8→6)
    startGap: 2,
    marchCountBase: 5,    // 행군 병력 = base + power × mul + 시간 램프 (v10 — 6→5)
    marchCountMul: 0.30,  // v10 — 0.42→0.30, 사람 부대 15~25명과 맞물리게
    marchCountCap: 34,    // v10 — 52→34, 적 행군이 수십 명 규모를 넘지 않게
    countClockDiv: 150,   // clock/이 값만큼 병력이 늘어난다 (v10 — 110→150, 후반 성장 완만)
    marchLevelDiv: 16,    // v10 — 14→16
    /* v6 · 견제 — 내 영지가 커질수록 나머지 세력이 힘을 합쳐 성장한다.
     * bandRef칸까지는 그대로, 그 뒤로는 칸당 bandRate만큼 성장이 빨라진다(bandMax 상한). */
    bandRef: 60,
    bandRate: 1 / 80,
    bandMax: 2.6,
    /* v7 · 유적 쟁탈전 — 가을 개방 직후부터 AI도 유적을 노리고,
     *   뺏긴 유적은 되찾으러 온다. 유적 행군은 병력이 두껍다. */
    relicScore: 170,        // 후보 점수 가산(중립 유적)
    relicEnemyScore: 240,   // 남의 유적(특히 내 유적)을 뺏을 때
    relicAt: 1200,          // 이 시각(초)부터 유적 행군을 적극적으로 결정 (v12 — 개방과 동시에)
    relicNeed: 1.05,        // 유적 공략에 필요한 전투력 배율(보통 타일 1.1보다 약간 낮게 — 시도는 하되 지면 손해)
    relicCountMul: 1.45,    // 유적 행군 병력 배율(일반 행군 대비)
    relicBase: 18,          // 유적 원정 병력 = relicBase + 세력력 × relicPowerMul + clock/relicClockDiv (v10 — 20→18)
    relicPowerMul: 0.55,    // v10 — 0.80→0.55, 완화된 수호군과 균형
    relicCap: 56,           // v10 — 104→56
    relicClockDiv: 55,
    relicPowerGate: 20,     // 세력력이 이 이상이어야 유적 원정
    relicBuffPower: 0.6,    // 유적 버프(자원) → AI 세력력 성장 가산
  };
  /* v9 · 부대 자동 진격 AI — auto=true 부대가 3.2초마다 이길 만한 인접 땅을 찾아 스스로 출진.
   *   need* = 예상 전투력 비(내 부대 / 타일 수비) 최소값. 본진·고레벨 유적은 자동 공격에서 제외. */
  YD.AUTO = {
    interval: 3.2, minCount: 4, minFood: 12, hpFloor: 0.45,
    needNeutral: 1.12, needEnemy: 1.25, needRuin: 1.45, ruinMaxLv: 3,
    /* v12 — 자동 진격 부대 자동 보충: 최대치의 60% 이하로 줄면 대기 중일 때 스스로 채운다 */
    refillAt: 0.60, refillReserve: 40, refillSpend: 0.5,
  };

  /* ============================================================
   * 9-0. v12 · 점령 보상 — 점령 순간 화면에 숫자로 터지는 보상
   *   주 자원: max(최소치, 타일 생산량 × 6초분) · 부 자원: 주 자원의 30%
   *   점수: 5~15점(타일 레벨) · 임무: 점령이 곧 진행(타일 수)
   * ============================================================ */
  YD.CAPTURE_REWARD = {
    base: 8, perLv: 4, prodSec: 6, otherRatio: 0.30, otherMin: 2,
    scoreBase: 5, scorePerLv: 3, scoreMin: 5, scoreMax: 15,
  };
  /* v12 — 큰 전투 카드를 열 "의미 있는 전투" 기준 (나머지는 미니 배지) */
  YD.IMPORTANT = { foeCount: 15, lossRatio: 0.25, minDur: 1.0 };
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
