# HANDOFF — 삼국지-꼬마영지전

## 1. 현재 상태 (v2, 2026-12-05)

| 항목 | 내용 |
|---|---|
| 버전 | **v2** (대형 업데이트 — 미니 전장·효과음·AI 행군·돌발 이벤트·공적/도감) |
| 라이브 | https://hojin8811-dev.github.io/little-acres/?v=2 |
| 저장소 | https://github.com/hojin8811-dev/little-acres (public) |
| Pages | `gh-pages` 브랜치 루트에서 배포. `main`과 `gh-pages`를 함께 푸시한다. |
| 검증 | `scripts/v2_check.py` **60/60 PASS** (로컬), `scripts/v2_live.py` (라이브), 스크린샷 `preview/v2/` |
| 세이브 | localStorage 키 `yj_save_v1` (v1 세이브 그대로 호환 · 2.5초 자동 저장) |
| 메타 | localStorage 키 `yj_meta_v1` (공적·최고점수·도감·특전) |
| 캐시 | `sw.js` `CACHE = 'yj-v2'` + `?v=2` — **파일을 고치면 둘을 함께 올릴 것** |

### v2에 들어간 것
- **도트 미니 전장** (`js/battlefx.js`): 전투 카드 안 캔버스에 병사 대열·궁병 화살·기병 돌진·데미지 플로팅 숫자·분노 스킬 컷인. `simulateBattle`의 프레임을 그대로 그려 HP바와 어긋나지 않는다. 카드의 ✕로 잠시 치울 수 있다.
- **Web Audio 효과음** (`js/sfx.js`): 출진·칼부딪힘·스킬·점령·승전고·패배·경보·이벤트·업그레이드 9종 합성. 첫 제스처에서 컨텍스트 활성화, 기본 ON, 🔊 토글 상태 저장(`yj_sound`).
- **AI 행군** (`engine.aiTick` → `startAiMarch` → `resolveAiMarch`): AI도 세력색 화살표를 띄우고 4~8초 뒤 실제 교전. 플레이어 영지/유적이 대상이면 `alarm` 이벤트 → 경보 배너+경보음. `defendSquad`로 아군 부대를 주둔시켜 방어전(`kind:'ai'`, `pSide:'b'`)을 치른다. 행군 중인 세력의 영지는 수비 병력이 40% 줄어(`aiIsMarching`) 빈집 역공이 가능하다.
- **돌발 이벤트** (`YD.EVENTS` · `eventTick` · `grantEventReward`): 75~115초 간격, 최대 3개, 170초 유지. 황건적(영지 획득+자원) · 유랑 상인(자원/보물) · 고대 유적(보물 확정) · 보급 마차(영웅 확정). 내 영지 6칸 이내에서만 공략 가능.
- **회차 메타** (`js/meta.js` · `YD.PERKS`): 결산 시 공적 지급(점수/승리/영지/유적/보물/영웅/교전/이벤트), 최고 점수·최근 12판 기록, 영웅·보물·전용명검 도감. 공적 상점 5종(원로의 비축·명장 지참·본진 수비 강화·병영 확장·역참 정비)이 새 게임 시작에 적용된다.
- **전투 버그 수정**: v1에서 영웅 액티브 스킬이 `self.dps` 미정의로 `NaN` 피해를 내 오히려 패배하던 문제, 방패병의 궁병 피해 감소(`resist`)가 적용되지 않던 문제를 고쳤다.

### 알려진 한계
- AI는 부대를 여러 개 운용하지 않고, 세력당 행군 1개만 동시에 보낸다.
- 미니 전장은 전투 카드가 지도 왼쪽 위를 가리므로 카드가 떠 있는 동안 그 아래 타일은 탭할 수 없다(✕로 치우기 가능).
- 돌발 이벤트는 AI도 공략하지 않는다(플레이어 전용 PvE).
- 사운드는 합성음이라 기기별 음색 차이가 있다.

---

## 2. 병종·보물·영웅·이벤트 추가 가이드

> 원칙: **데이터(`js/data.js`)만 고친다.** 엔진(`engine.js`)·UI(`ui.js`)·세이브는 `id`와 속성만 읽는다.

### 2-1. 새 병종

```js
// js/data.js 의 UNITS 정의부 아무 곳
YD.registerUnit({
  id: 'archer2',             // 세이브에 저장되는 키 — 한 번 정하면 바꾸지 말 것
  name: '장궁병', icon: '🎯', role: '원거리 특화',
  portrait: 'assets/portraits/huangzhong.webp',   // (선택) 부대 카드용
  hp: 50, atk: 12, def: 0.05,
  range: 3,                  // 사거리(칸). 2 이상이면 선제 사격
  atkInterval: 0.9, move: 1, // move 2 = 행군 2배(기병)
  bonus: { shield: 0.25 },   // 상성: 방패병에 +25%
  weak: { cavalry: 0.30 },   // 피해 +30% 받음
  resist: {},                // 받는 피해 감소(예: shield의 bow:0.30)
  unlock: { barracks: 4 },   // 병영 레벨 해금
  cost: { food: 9, iron: 1 },// 1명당 모집 비용
  desc: '긴 활로 후열을 노린다.'
});
```

추가로 필요한 것: **없음**. 병영 목록·모집·전투·세이브에 자동 반영됩니다.
새 스킬/효과가 필요하면 `YD.PASSIVE_HOOKS['타입']`, `YD.ACTIVE_SKILLS['타입']`에 함수를 하나 더하면 됩니다.
액티브 스킬 함수에는 `self.dps`(현재 초당 피해), `self.maxHp`, `foe`가 넘어옵니다.

### 2-2. 새 영웅

```js
YD.registerHero({
  id: 'machao2', name: '방덕', title: '백마의 장수', icon: '🐎',
  unit: 'cavalry', rarity: 'epic',                       // rarity: rare | epic | legend
  portrait: 'assets/portraits/machao.webp',
  sprite:   'assets/sprites/machao.webp',
  passive: { type: 'atk', value: 0.2, desc: '공격력 +20%' },
  active:  { type: 'burst', name: '백마 돌격', power: 2.6, desc: '즉시 260% 피격' },
  lore: '관우와 백여 합을 겨룬 서량의 장수.'
});
```

- 패시브 타입: `atk` `dmgReduce` `range` `vsBonus` `rageSpeed` `regen` `lifesteal` `hp`
- 액티브 타입: `guard` `volley` `aoe` `burst` `weaken` `warcry` `heal`
- 초상화는 `assets/portraits/영문id.webp` 규칙으로 넣으면 됩니다(없으면 아이콘으로 대체).
- `sprite`가 있으면 미니 전장에 그 영웅이 서고, 없으면 색 블록으로 대체됩니다.

### 2-3. 새 보물

```js
YD.registerTreasure({
  id: 'tiger_seal', name: '호부', icon: '🐯', rarity: 'epic',
  source: 'ruin',                        // ruin | explore | achievement
  effect: { type: 'atkMult', value: 0.12 },  // 세력 전체 공격력 +12%
  desc: '군사를 부릴 수 있는 권한. 공격력 +12%'
});
```

- 효과 타입: `prodMult`(resource 지정) `pointsMult` `marchSpeed` `craftDiscount`
  `rageSpeed` `winterFood` `regen` `dmgReduce` `atkMult`
- 새 효과 타입은 `engine.js`의 `production()` / `combatMods()` / `points()` 중 해당 지점에 한 줄 추가.
- 이벤트 보상에서도 이 풀을 그대로 씁니다(미보유 보물 중 무작위).

### 2-4. 새 돌발 이벤트

```js
YD.registerEvent({
  id: 'bandit', name: '산적 소굴', icon: '🏴', color: '#e8a04a', weight: 2, rarity: 'common',
  desc: '산길을 막은 산적. 소탕하면 철과 군량을 노획한다.',
  defense: { unit: 'spear', count: 9, level: 1 },   // 시계에 따라 병력·레벨 자동 스케일
  occupy: false,                                    // true면 클리어 후 땅을 차지
  rewards: [
    { type: 'res', res: 'iron', amount: [30, 70] },
    { type: 'resAll', amount: [40, 80] },
    { type: 'treasure', chance: 0.35 },
    { type: 'hero', chance: 1 },                    // 영웅 남아있을 때만
  ],
  hint: '철 · 자원'
});
```

- `weight`가 클수록 자주 등장. `YD.EVENT_INTERVAL`·`EVENT_MAX`·`EVENT_LIFE`로 리듬 조절.

### 2-5. 새 공적 특전

```js
YD.PERKS.push({ id: 'scout', name: '척후대', icon: '🔭', max: 2, cost: [60, 100], desc: '시작 시 지도 3칸을 밝힌다' });
```

- `engine.js`에서 `this.perk('scout')`로 단계 수를 읽어 효과를 적용한다.
- 결산 공적 배율은 `YD.MERIT`에서 조절.

### 2-6. 새 전용장비 옵션 / 장비 이름

```js
YD.EQUIP_AFFIXES.push({ id: 'pierce', name: '방어관통', icon: '🗡', suffix: '%', pct: true,
  tiers: [0.05, 0.08, 0.12, 0.18], desc: '적 방어력을 무시한다' });

YD.AFFIX_APPLY['pierce'] = (d, v) => { d.def = Math.max(0, d.def - v); };  // 전투 스탯 반영
YD.GEAR_NAMES.weapon.push('월아검');                                       // 제련 시 이름 풀
```

### 2-7. 새 세력 / 맵 / 유적

```js
YD.FACTIONS.push({ id:'ma', faction:'마등군', lord:'machao2', color:'#c98a3a',
  emblem:'🐎', place:'서량', x:2, y:18, aggression:0.5 });
YD.RUIN_SITES.push({ name:'계교', x:6, y:6, rl:1 });
```
- `x,y`는 21×21 좌표. 유적은 `YD.RUIN_SITES`만 늘리면 지도·승리 조건·라벨에 반영됩니다.
- AI 세력 수가 늘면 `aiTick`이 그대로 처리합니다(승리 조건 "적 본진 전멸"도 자동).

### 2-8. 추가 후 체크리스트
1. `python3 scripts/v2_check.py` → 60/60 유지 확인
2. `sw.js`의 `CACHE`와 `index.html`·`sw.js`의 `?v=` 쿼리 갱신
3. 세이브 호환: 기존 세이브에 새 id가 없어도 로드됩니다. **id를 바꾸면** 옛 세이브의 해당 항목이 사라집니다.
4. 커밋 메시지 예: `feat(v2.1): 산적 소굴 이벤트 추가`
5. **배포(중요)**: Pages가 `gh-pages`에서 빌드되므로 두 브랜치를 함께 갱신합니다.
   ```bash
   git push origin main && git push origin main:gh-pages
   ```

---

## 3. 파일 지도

| 경로 | 역할 |
|---|---|
| `js/data.js` | 데이터 레지스트리 + 이벤트/특전 + 스킬 훅 + `register*` API |
| `js/meta.js` | `YJMeta` — 공적 지급·저장, 특전 구매, 도감 수집 |
| `js/engine.js` | `newGame` · `tick` · `production` · `sendSquad`/`defendSquad` · `simulateBattle` · `aiTick`/`startAiMarch`/`resolveAiMarch` · `eventTick` · `save/load` |
| `js/sfx.js` | `YJSfx` — Web Audio 효과음 9종 · 음소거 |
| `js/battlefx.js` | `YJBattle.draw` — 미니 전장 도트 렌더 |
| `js/ui.js` | `UI.draw`(캔버스) · `UI.renderPanel`(탭 5종) · 경보 배너 · 공적 상점/도감 |
| `js/main.js` | `YJ` 디버그 API(`YJ.state`, `YJ.skip`, `YJ.give`, `YJ.forceAiMarch`, `YJ.spawnEvent`, `YJ.meta`, `YJ.buyPerk`, `YJ.overflow`), 뒤로가기 가드 |
| `scripts/v2_check.py` | 로컬 검증 60항목 |
| `scripts/v2_live.py` | 라이브 URL 실동작 검증 |
| `scripts/play_sim.py` | 점령→성장→유적→겨울 자동 플레이 시뮬레이션 |

## 4. 다음 후보 (v3)

- AI 부대 여러 개 동시 운용 + 플레이어 요격(행군 중 교전)
- 이벤트 연쇄(황건적 토벌 후 낙양 유적 개방 등)와 전용 이벤트 영웅
- 공적 특전 확장(척후대·시작 병영 Lv2·전용 명검 계승)
- 시즌 랭킹 기록 저장 및 공유 이미지
