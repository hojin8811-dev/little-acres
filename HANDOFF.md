# HANDOFF — 삼국지-꼬마영지전

## 1. 현재 상태 (v1, 2026-12-05)

| 항목 | 내용 |
|---|---|
| 버전 | **v1** (최초 공개 빌드) |
| 라이브 | https://hojin8811-dev.github.io/little-acres/ |
| 저장소 | https://github.com/hojin8811-dev/little-acres (public) |
| Pages | `gh-pages` 브랜치 루트에서 배포 (Pickle GitHub 앱에 Pages 관리 권한이 없어 `main`으로 변경하는 API가 403). 사이트 설정에서 Branch를 `main`으로 바꾸면 이후엔 main만 푸시해도 됩니다. |
| 검증 | `scripts/v1_check.py` **41/41 PASS** (로컬), 라이브 스크린샷 `preview/v1/live-*.png` |
| 세이브 | localStorage 키 `yj_save_v1` (2.5초 자동 저장 · 탭 숨김/종료 시 저장) |
| 캐시 | `sw.js` `yj-v1` — **파일을 고치면 `CACHE` 이름과 `?v=` 쿼리를 함께 올릴 것** |

### 이번 v1에 들어간 것
- 21×21 그리드, 5세력(촉·위·오·동탁군·원소군), 유적 5곳(낙양·허창·성도·건업·적벽)
- 1판 60분(계절 15분) · ×1/×2/×3 배속 · 일시정지 · 자동 저장/이어하기
- 병종 4(방패·창·궁·기병) 상성 + 영웅 12인(패시브/분노 액티브) + 대장간 전용장비 3슬롯
- 보물 8종 · 세력 보물함 4칸 · 업적 2종 · 요새 3개
- 실시간 교전 연출(HP바·분노 스킬 로그·타격 이펙트), 전투 로그
- PWA(manifest·아이콘 4종·서비스워커) · 뒤로가기 이탈 가드
- 삼국지 캐릭터 아트: `assets/portraits/*.webp`(256²), `assets/sprites/*.webp`(256²)

### 알려진 한계
- AI는 타일 단위 확장만 하고, 부대를 여러 개 운용하지 않습니다.
- 유적은 인접 영토를 뚫고 가야 닿습니다(요새로 거점 확장 가능).
- 모바일 세로 모드에서는 패널이 지도 아래로 내려갑니다(설계).
- 사운드 없음.

---

## 2. 병종·보물·영웅 추가 가이드

> 원칙: **데이터(`js/data.js`)만 고친다.** 엔진(`engine.js`)·UI(`ui.js`)·세이브는 `id`와 속성만 읽습니다.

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

### 2-3. 새 보물

```js
YD.registerTreasure({
  id: 'tiger_seal', name: '호부', icon: '🐯', rarity: 'epic',
  source: 'ruin',                        // ruin | explore | achievement
  effect: { type: 'atkMult', value: 0.12 },  // 세력 전체 공격력 +12%
  desc: '군사를 부릴 수 있는 권위. 공격력 +12%'
});
```

- 효과 타입: `prodMult`(resource 지정) `pointsMult` `marchSpeed` `craftDiscount`
  `rageSpeed` `winterFood` `regen` `dmgReduce` `atkMult`
- 새 효과 타입은 `engine.js`의 `production()` / `combatMods()` / `points()` 중 해당 지점에 한 줄 추가.

### 2-4. 새 전용장비 옵션 / 장비 이름

```js
YD.EQUIP_AFFIXES.push({ id: 'pierce', name: '방어관통', icon: '🗡', suffix: '%', pct: true,
  tiers: [0.05, 0.08, 0.12, 0.18], desc: '적 방어력을 무시한다' });

YD.AFFIX_APPLY['pierce'] = (d, v) => { d.def = Math.max(0, d.def - v); };  // 전투 스탯 반영
YD.GEAR_NAMES.weapon.push('월아검');                                       // 제련 시 이름 풀
```

### 2-5. 새 세력 / 맵 / 유적

```js
YD.FACTIONS.push({ id:'ma', faction:'마등군', lord:'machao2', color:'#c98a3a',
  emblem:'🐎', place:'서량', x:2, y:18, aggression:0.5 });
YD.RUIN_SITES.push({ name:'계교', x:6, y:6, rl:1 });
```
- `x,y`는 21×21 좌표. 유적은 `YD.RUIN_SITES`만 늘리면 지도·승리 조건·라벨에 반영됩니다.
- AI 세력 수가 늘면 `aiTick`이 그대로 처리합니다(승리 조건 "적 본진 전멸"도 자동).

### 2-6. 추가 후 체크리스트
1. `python3 scripts/v1_check.py` → 41/41 유지 확인
2. `sw.js`의 `CACHE = 'yj-v2'`, `index.html`·`sw.js`의 `?v=` 쿼리 갱신
3. 세이브 호환: 기존 세이브에 새 id가 없어도 로드됩니다. **id를 바꾸면** 옛 세이브의 해당 항목이 사라집니다.
4. 커밋 메시지 예: `feat(v2): 장궁병 병종 + 방덕 영웅 추가`
5. **배포(중요)**: Pages가 `gh-pages`에서 빌드되므로 두 브랜치를 함께 갱신합니다.
   ```bash
   git push origin main && git push origin main:gh-pages
   ```

---

## 3. 파일 지도

| 경로 | 역할 |
|---|---|
| `js/data.js` | 데이터 레지스트리 + 스킬 훅 + `register*` API |
| `js/engine.js` | `newGame` · `tick` · `production` · `sendSquad` · `simulateBattle` · `aiTick` · `save/load` |
| `js/ui.js` | `UI.draw`(캔버스) · `UI.renderPanel`(탭 5종) · `UI.updateBattleCard` |
| `js/main.js` | `YJ` 디버그 API(`YJ.state`, `YJ.skip`, `YJ.give`, `YJ.overflow`), 뒤로가기 가드 |
| `scripts/v1_check.py` | 로컬 검증 41항목 |
| `scripts/play_sim.py` | 점령→성장→유적→겨울 자동 플레이 시뮬레이션 |

## 4. 다음 후보 (v2)

- AI가 부대를 만들어 실제 행군·교전하도록(현재는 타일 점령 확률 모델)
- 연맹/동맹, 유적 3개 점령 시 결산 연출
- 전투 배치(전열/후열) 수동 조정, 병종 조합 프리셋
- 시즌 랭킹 기록 저장 및 공유 이미지
