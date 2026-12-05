# HANDOFF — 삼국지-꼬마영지전

## 1. 현재 상태 (v4, 2026-12-05)

| 항목 | 내용 |
|---|---|
| 버전 | **v4** (5세력 실제 플레이 · 적 장수 생포/등용 · 군주 책략 · 계절 지형 · SVG 아이콘 UI) |
| 라이브 | https://hojin8811-dev.github.io/little-acres/?v=4 |
| 저장소 | https://github.com/hojin8811-dev/little-acres (public) |
| Pages | `gh-pages` 브랜치 루트에서 배포. `main`과 `gh-pages`를 함께 푸시한다. |
| 검증 | `scripts/v4_check.py` **77/77 PASS** (390×844 주 뷰포트 + 1280×800 PC + 844×390 가로), `scripts/v4_live.py` **21/21 PASS** (라이브), 스크린샷 `preview/v4/` |
| 세이브 | localStorage 키 `yj_save_v1` — v3 이하 세이브 호환(구 세이브는 촉·신야로 복원). 2.5초 자동 저장 |
| 메타 | localStorage 키 `yj_meta_v1` (공적·최고점수·도감·특전), 세력 선택 `yj_faction_v1` |
| 캐시 | `sw.js` `CACHE = 'yj-v4'` + `?v=4` — **파일을 고치면 둘을 함께 올릴 것** |

### v4에 들어간 것
- **5세력 실제 선택**(`js/data.js` `YD.FACTIONS` · `engine.newGame(seed, factionId)`): 타이틀 카드를 탭하면 `UI.factionSel`이 저장(`yj_faction_v1`)되고, 군주·거점·컬러·시작 영웅으로 시작한다. 나머지 4세력이 AI로 들어가며, 촉이 AI일 때 내부 id는 `shu`(플레이어는 항상 `p`).
- **세력 고유 특전**: `factionBonus()`가 `bonus` 데이터를 읽어 실제 계산에 적용한다.
  - 촉 `captureChance:0.25`(생포 +25%) · `recruitCost:0.15`(모집 -15%)
  - 위 `march:0.82`(행군 +18%) · `craft:0.20`(대장간 -20%)
  - 오 `bow:0.15`(궁병 피해 +15%) · `defense:0.20`(본진/주둔 수비 +20%)
  - 동탁 `loot:0.35`(점령 전리품 +35%) — `captureLoot()`가 타일 레벨 기반 식량/목재/철 지급
  - 원소 `startRes:0.25`(시작 자원 +25%) · `squadCap:3`(병사 상한 +3)
- **적 장수 생포·등용**(`engine.tryCapture/offerCapture/resolveCapture`): 적 본진은 확정, 정예(수비 level≥3·count≥15)는 45% 확률. `s.pendingCapture` → UI 모달(`등용`/`추방`) → 등용 시 `heroesOwned` 추가·`autoAssignHero`·도감 기록, 추방 시 식량/철. 생포 결정 전에는 `checkEnd()`를 보류해 승리 결산과 모달이 겹치지 않는다.
- **생포 전용 장수 8인**(`officer:true`): 장료·서황·장합(위), 감녕·태사자(오), 안량·문추(원소군), 화웅(동탁군). `assets/officers/*.webp`(jojo1 v579 초상화). 재야 영입 풀·시작 영웅 특전에서 제외된다.
- **군주 책략**(`YD.STRATEGIES` · `engine.useStrategy`): 전투 카드 하단 1버튼 + `⇄` 전환. 화공/일제 돌격/급속 정비, 9초 쿨타임. 발동 시 `simulateBattle`을 `until`/`carry`/`commands`로 **현재 시점부터 재시뮬레이션**해 frames·events·skills를 병합한다. 따라서 HP바·승패가 실제로 바뀐다. `battle.tl.strategies`에 발동 이력이 남고 `battlefx`가 화염/돌격/회복 연출을 그린다.
- **계절 지형**(`YD.SEASONS` · `isBlocked/isIceTile`): 봄 행군 ×0.9, 여름 식량 ×1.15, 가을 `wind:0.25`(화공·궁병 ×1.25) + 유적 개방, 겨울 식량 ×0.7 + `ice:true`. 맵에 **하천 24칸·협곡 5칸**을 고정 배치하고, 겨울에는 통행·점령 가능한 빙판길이 된다. 상단 `#seasonFx`에 효과 요약.
- **UI 리디자인**: 인라인 SVG 스프라이트 41종(`index.html` `.svg-sprite`)으로 자원·탭·타이틀·전투·책략·계절 아이콘 교체. 라운드 세그먼트 탭, 이중 금테 카드(`::after`), 44px 프라이머리 버튼, 얼굴 중심 초상화 크롭(`object-position:50% 16%`), 리본/필 배지. `css/style.css` 하단 v4/v4.1 블록 참고.
- **버전**: `?v=4`, `CACHE='yj-v4'`, `manifest` 아이콘 v4, 검증 `scripts/v4_check.py`(76항목)·`v4_live.py`.

### v2에 들어간 것
- **도트 미니 전장** (`js/battlefx.js`): 전투 카드 안 캔버스에 병사 대열·궁병 화살·기병 돌진·데미지 플로팅 숫자·분노 스킬 컷인. `simulateBattle`의 프레임을 그대로 그려 HP바와 어긋나지 않는다. 카드의 ✕로 잠시 치울 수 있다.
- **Web Audio 효과음** (`js/sfx.js`): 출진·칼부딪힘·스킬·점령·승전고·패배·경보·이벤트·업그레이드 9종 합성. 첫 제스처에서 컨텍스트 활성화, 기본 ON, 🔊 토글 상태 저장(`yj_sound`).
- **AI 행군** (`engine.aiTick` → `startAiMarch` → `resolveAiMarch`): AI도 세력색 화살표를 띄우고 4~8초 뒤 실제 교전. 플레이어 영지/유적이 대상이면 `alarm` 이벤트 → 경보 배너+경보음. `defendSquad`로 아군 부대를 주둔시켜 방어전(`kind:'ai'`, `pSide:'b'`)을 치른다. 행군 중인 세력의 영지는 수비 병력이 40% 줄어(`aiIsMarching`) 빈집 역공이 가능하다.
- **돌발 이벤트** (`YD.EVENTS` · `eventTick` · `grantEventReward`): 75~115초 간격, 최대 3개, 170초 유지. 황건적(영지 획득+자원) · 유랑 상인(자원/보물) · 고대 유적(보물 확정) · 보급 마차(영웅 확정). 내 영지 6칸 이내에서만 공략 가능.
- **회차 메타** (`js/meta.js` · `YD.PERKS`): 결산 시 공적 지급(점수/승리/영지/유적/보물/영웅/교전/이벤트), 최고 점수·최근 12판 기록, 영웅·보물·전용명검 도감. 공적 상점 5종(원로의 비축·명장 지참·본진 수비 강화·병영 확장·역참 정비)이 새 게임 시작에 적용된다.
- **전투 버그 수정**: v1에서 영웅 액티브 스킬이 `self.dps` 미정의로 `NaN` 피해를 내 오히려 패배하던 문제, 방패병의 궁병 피해 감소(`resist`)가 적용되지 않던 문제를 고쳤다.

### 알려진 한계
- AI는 부대를 여러 개 운용하지 않고, 세력당 행군 1개만 동시에 보낸다. **AI 장수는 아직 수비대에 배치되지 않는다**(생포 대상 데이터만 존재).
- 계절 지형은 고정 배치다(하천 24칸·협곡 5칸). 겨울 빙판길은 열리지만 "새 길"을 강조하는 전용 연출은 없다.
- 미니 전장은 전투 카드가 지도 위쪽을 가리므로 카드가 떠 있는 동안 그 아래 타일은 탭할 수 없다(✕로 치우기 가능).
- 지형 픽셀 아트는 24×24 격자라 타일이 작은 배율(≈15px)에서는 세부가 뭉친다. 확대(＋/핀치)하면 디테일이 살아난다.
- 병종 스프라이트는 정지 2포즈(대기/공격)라 걷기 프레임 애니메이션 대신 코드로 바운스·기울기를 준다.
- 돌발 이벤트는 AI도 공략하지 않는다(플레이어 전용 PvE).
- 사운드는 합성음이라 기기별 음색 차이가 있다.
- 군주 책략은 전투 중 실시간 재시뮬레이션이라, 이미 시뮬레이션상 적이 죽은 뒤(화면상 아직 살아 있을 때) 누르면 피해가 0으로 보일 수 있다.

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
  emblem:'🐎', place:'서량', x:2, y:18, aggression:0.5,
  startHero:'machao', officers:['machao','machao2'],
  bonus:{ id:'ma', march:0.9, short:'행군 +10%', short2:'서량 기병', desc:'행군 +10%' } });
YD.RUIN_SITES.push({ name:'계교', x:6, y:6, rl:1 });
```
- `x,y`는 21×21 좌표. 유적은 `YD.RUIN_SITES`만 늘리면 지도·승리 조건·라벨에 반영됩니다.
- AI 세력 수가 늘면 `aiTick`이 그대로 처리합니다(승리 조건 "적 본진 전멸"도 자동).
- **플레이 가능 세력**은 `startHero`(시작 영웅)와 `bonus`(고유 특전)를 넣습니다. `officers`는 생포 후보입니다.
- `bonus` 키 규약: `captureChance`/`recruitCost`/`craft`/`loot`/`startRes`/`squadCap`은 **증감 비율**, `march`는 **행군 시간 배율**(0.82 = +18%), `bow`/`defense`는 **증가 비율**, `squadCap`은 **정수**입니다.
- 새 적 장수는 `YD.HEROES`에 `officer:true`로 추가하고 `assets/officers/`에 초상화를 넣습니다. `officer`는 재야 영입 풀에서 자동 제외됩니다.

### 2-7b. 새 군주 책략

```js
YD.STRATEGIES.push({ id:'ambush', name:'매복', icon:'🗡', color:'#c9a7ff',
  desc:'4초간 아군 첫 공격 치명타', tip:'숲에서 강하다', atk:1.8, spd:0.9, duration:4 });
```
- 엔진 `applyStrategy`는 `fire`/`charge`/`repair` 3종 분기를 사용합니다. 새 id는 `applyStrategy`에 효과 분기를 추가하고, `battlefx.js` `strategyFieldFx`에 연출을 추가하세요.
- `index.html` SVG에 `#ic-<id>`를 추가하면 책략 버튼 아이콘이 자동으로 바뀝니다(없으면 `#ic-fire`).

### 2-8. 추가 후 체크리스트
1. `python3 scripts/v4_check.py` → 77/77 유지 확인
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
| `js/engine.js` | `newGame(seed,faction)` · `tick` · `production` · `sendSquad`/`sendJoint`/`mergeSquads`/`defendSquad` · `useStrategy` · `tryCapture`/`resolveCapture` · `factionBonus` · `isBlocked`/`isIceTile` · `simulateBattle`(until/carry/commands) · `aiTick` · `save/load` |
| `js/sfx.js` | `YJSfx` — Web Audio 효과음 9종 · 음소거 |
| `js/battlefx.js` | `YJBattle.draw` — 미니 전장 스프라이트 전투·슬래시·화살·잔상·셰이크·컷인 |
| `js/ui.js` | `UI.draw`(지형 캐시·국경선·행군·빙판길) · 세력 선택/타이틀 스킨 · `renderPanel` · 책략 버튼 · 생포 모달 · 경보 · 컷인 · 상점/도감 |
| `assets/units/*.webp` | 병종 도트 스프라이트(대기/공격) — `samgukji-jojo1` `assets/units/job_*` |
| `assets/officers/*.webp` | 생포 전용 장수 8인 초상화 — `samgukji-jojo1` `assets/portraits/v579/*` |
| `js/main.js` | `YJ` 디버그 API(`YJ.state`, `YJ.skip`, `YJ.give`, `YJ.forceAiMarch`, `YJ.spawnEvent`, `YJ.meta`, `YJ.buyPerk`, `YJ.overflow`), 뒤로가기 가드 |
| `scripts/v4_check.py` | 로컬 검증 76항목 (5세력·특전·계절·책략·생포 + v3 회귀 + UI/넘침/PWA) |
| `scripts/v4_live.py` | 라이브 URL 실동작 검증 |
| `scripts/play_sim.py` | 점령→성장→유적→겨울 자동 플레이 시뮬레이션 |

## 4. 다음 후보 (v5)

- **AI 세력 장수 활용**: 지금은 생포 대상 데이터만 있고, AI 수비대에 장수를 배치해 실제로 강해지는 연출은 없다.
- **책략 2번째 슬롯/세력별 고유 책략**: 현재 3종 공용. 세력 특전과 연결한 전용 책략(예: 오 화공 강화, 위 기습)을 추가할 수 있다.
- **빙판길 길찾기**: 겨울에는 AI도 강을 건너지만, 플레이어에게 "새 우회로"를 시각적으로 강조하는 연출(깨진 얼음·이동 화살표)은 없다.
- **합동 출진 병종 비중**: 합동 시 전열 병종 기준으로 병력이 합산된다.
- **세력별 승리 목표/시나리오**: 5세력 선택은 됐지만 목표는 공통 4종이다.

## 5. v3 비주얼 작업 메모

- **지형 캐시 키**: `type|variant|season` — 지형 종류를 추가하면 `PAL`과 `paintTerrain`에 분기를 하나 더하면 캐시·확대·계절이 자동 적용된다.
- **병종 스프라이트 추가**: `ui.js`의 `UNIT_ART` 맵에 `{idle, atk}` 경로를 넣으면 지도 행군·대기 부대·미니 전장이 모두 그 스프라이트를 쓴다. 없으면 색 블록으로 폴백.
- **전투 연출 수치**: 공격 틱(검기·셰이크)은 `sfx`가 아니라 `atkInterval`에서 파생한다. 밸런스를 바꿔 공격 속도가 달라지면 연출도 자동으로 따라간다.
- **컷인**: 지도 위 오버레이는 `UI.cutin(heroId, skillName, color)`, 미니 전장 컷인은 `battlefx.skillCutin`이 각각 담당한다.
