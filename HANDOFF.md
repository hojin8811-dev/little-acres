# HANDOFF — 삼국지-꼬마영지전

## 1. 현재 상태 (v13, 2026-12-06)

| 항목 | 내용 |
|---|---|
| 버전 | **v13** (영웅 카드 병과·이름 겹침 수정 · 병과 색 배지 · 적 행군 로그 `{y}` 오타) |
| 라이브 | https://hojin8811-dev.github.io/little-acres/?v=13 |
| 저장소 | https://github.com/hojin8811-dev/little-acres (public) |
| Pages | `gh-pages` 브랜치 루트에서 배포. `main`과 `gh-pages`를 함께 푸시한다. |
| 검증 | `scripts/v13_check.py` **26/26 PASS** (390×844·360×800·1280×800) · `scripts/v13_live.py` **9/9 PASS** (라이브) · 스크린샷 `preview/v13/` |
| 밸런스 | v10 완화 수치 유지 + v12 경제 보정(산림 목재 +50%, 건물 목재 -25%). 30분 5세력 편차는 v10 측정값(32.5~51.6%)을 참고하되, v12에서 경제가 바뀌었으니 `scripts/sim_v10_balance.py`를 다시 돌려 확인할 것 |
| 세이브 | localStorage 키 `yj_save_v1` — v8 이하 세이브 호환. `quietBattle`/`autoRefill`이 없는 옛 세이브는 `true`(ON)로 보고, `captureBonus`는 0부터 센다 |
| 메타 | localStorage 키 `yj_meta_v1` (공적·최고점수·도감·특전 — 영웅 120명), 세력 선택 `yj_faction_v1`, 출정 구성 `yj_loadout_v1` |
| 캐시 | `sw.js` `CACHE = 'yj-v13'` + `?v=13` — **파일을 고치면 둘을 함께 올릴 것** |

### v13에 들어간 것
- **영웅 카드 배지 위치** (`js/ui.js` `UI.tplHero`, `css/style.css` v13 블록)
  - `.hero-tile .assign`을 `bottom:16px`(이름 줄을 덮던 자리)에서 **초상화 우상단**(`right:3px;top:3px;z-index:3`)으로 옮겼다. `max-width:calc(100% - 34px)`로 등급 배지와 겹치지 않고, 넘치면 말줄임.
  - 문구: 미배치 → **`미배치`**(금색 그라데이션), 배치 중 → **`N부대`**(초록). 툴팁(`title`)에 `방패병 부대 1 · 빙의 중` 전체 문구 유지.
- **병과 행 분리** (`UI.unitBadgeHTML` · `UI.unitShort`)
  - 카드 맨 아래 `.hu` 행: `UI.unitIcon()` + 짧은 병과명(`방패`·`창병`·`궁병`·`기병`), 배경은 `YD.UNITS[].color`(파랑·금색·초록·분홍) 그라데이션. 이름(`.hn`)은 병과 아이콘 없이 한 줄 전체 폭.
  - 미보유 카드도 `.hu.off`(흐림·무채도)로 같은 행을 그려 모집 전에 병과를 알 수 있다. `미보유`는 우상단 회색 배지.
  - 카드 높이 390×844 **151px** · 360×800 **141px**로 3열 전부 균일.
- **적 행군 로그 `{y}` 오타** (`js/engine.js` `startAiMarch`)
  - `(${x},{y})` → `(${x},${y})`. 이제 `⚠ 위 군세가 (16,3) 방패병 영지 방면으로 행군 중 — 6.4초`.
- **검증** `scripts/v13_check.py` — 카드 지오메트리(겹침·잘림·덮임·배지 위치·병과-데이터 일치·4색·높이 균일)를 390/360/1280 3뷰포트에서 자동 감사하고, `s.log` 600틱 + 화면 로그에서 `{x}`/`{y}`/`undefined`/`NaN` 0건을 확인한다.

### v12에 들어간 것
- **점령 보상** (`js/engine.js` `captureRewardAmount` · `grantCaptureReward` · `finishPlayerBattle`)
  - 중립·적 타일 점령 성공 시 즉시 지급: 주 자원 `max(base 8 + lv×4, 타일 생산량 6초분)`, 나머지 자원 `30%`(최소 2), **점수 `clamp(5 + lv×3, 5, 15)`**(`s.captureBonus` 누적 → `points('p')`), **임무 진행은 타일 수 +1**.
  - `emit('capture', { win, tx, ty, tileName, rewards, score, primary, mission, text, battle })`. `battle.capture`에도 같은 값(`short` = `+목재 12 +8점`).
  - 로그 `🎁 ○○ 점령 보상 — 🪵 목재 +12 · 🌾 식량 +4 · ⛏ 철 +4 · +8점 · 임무 7/12`.
- **지도 위 보상 연출** (`js/ui.js` `UI.onCapture` · `UI.playCaptureFx` · 캔버스 fx `reward`/`fly`)
  - `reward`: `+목재 12 · +8점` + `임무 7/12` 두 줄이 타일 위에서 솟아오르며 0.9초, 화면 폭을 넘으면 글자를 자동 축소. `fly`: 자원 아이콘(🪵🌾⛏📜)이 위로 흩어지며 0.7~0.85초. `YJSfx.play('capture')`.
  - **큰 전투 카드가 떠 있으면 1.85초 미뤄** 카드가 닫힌 뒤 지도 위에서 재생한다(카드에 가려지지 않게).
  - 미니 배지(`#battleMiniBar.done`)는 `승리! 산림 점령 · +목재 12 +8점` (HP 바 자리를 비우고 `.bmb-who` 폭 제한 해제), 전투 카드 전과 줄에도 `🎁 …`가 붙는다.
- **목재 병목 해소** (`js/data.js`)
  - `TILE_TYPES.forest.yield 0.22 → 0.33`(+50%). `BUILDINGS.*.cost()` 목재 ×0.75 — 본진 Lv.2 목재 68→51, 병영 Lv.3 106→80, 대장간 Lv.2 68→51, 요새 90→68.
- **자동 보충** (`js/engine.js` `squadMaxAt/squadSlotsAt/refillOn/setAutoRefill/setSquadRefill/refillSquad/autoRefillSquads`, `YD.AUTO.refillAt 0.60 · refillReserve 40 · refillSpend 0.5`)
  - `autoTick`이 출진 판단 전에 호출. `sq.auto && idle && !march`이고 `sq.count ≤ floor(max×0.6)`이면 자동으로 채운다. 남은 식량의 절반까지만 병사에 쓰고 비축 40은 건물·영웅 몫으로 남긴다.
  - 토글 3곳: [부대] 탭 상단 `data-act="refillall"`(전체) · 부대 카드 `data-act="refillsq"`(부대별 `sq.refill`) · 메뉴 `#mxRefill`. `s.autoRefill`/`sq.refill` 모두 세이브에 저장.
  - `emit('refill', { i, added, count, max, silent })` — 자동은 `silent`.
- **출진 불가 사유** (`js/engine.js` `canAttack` code + `attackReason`, `js/ui.js` `#btnSendLabel`, `css` `#btnSend.reason`)
  - `canAttack`이 `code`(`notAdj`·`ruin`·`busy`·`blocked`·`far`·`mine`·`outside`·`none`)를 함께 준다. 버튼은 `출진 불가` + 작은 줄 `인접 영지 아님` 두 줄(아이콘 숨김·opacity .86·flex 2 1 54%). 툴팁은 보조로만 남긴다.
- **내정 다음 레벨 수치** (`js/ui.js` `UI.buildingEffect`, `UI.buildingRow`)
  - `{label, value, unlock}` — 본진 `생산 +8% → +12%`, 병영 `부대·상한 2개 · 20명 → 3개 · 30명 · 기병 해금`, 대장간 `장비·제련 1개 · +2% → 1개 · +4%`. MAX 카드는 현재 값만.
- **유적 조기 개방** (`YD.RUIN_OPEN_AT = 1200`, `engine.ruinsOpen`, `YD.RUIN_GUARD = { base 7, perLevel 4, timeDiv 200, timeCap 4, baseLevel 2, levelCap 4 }`, `YD.AI.relicAt 1200`)
  - 1,200초(여름 중반)부터 개방 — 계절 플래그가 아니라 시계로 판정한다(가을·겨울의 `ruinOpen`은 그대로). 중립 Lv.1 수호군 15명, Lv.2(낙양) 19명. 규칙 카드·유적 모달·튜토리얼 ④·타일 설명 문구도 `여름 중반(20분)`으로 교체.
- **의미 있는 전투 기준** (`engine.battleIsImportant` + `YD.IMPORTANT { foeCount 15, lossRatio 0.25 }`)
  - 팝업: `kind==='event'` · 유적 · 본진 · 지휘관/영웅 · `kind==='ai'`(내 영지 방어) · `b.auto === false`(수동 출진) · 적 영지 · 적 15명 이상 · 예상 손실 25% 이상.
  - 미니 배지: 자동 진격 부대의 소규모 중립 점령뿐. `resolveArrival`이 `battle.auto = !!m.auto`를 기록하고 `sendSquad(i,x,y,{auto:true})`가 `march.auto`를 남긴다(세이브에도 포함).
- **본진 위기 경보** (`engine.baseThreat`, `UI.updateBaseAlert`, `#baseAlert`)
  - 적 행군의 목적지가 본진 반경 2칸 이내이거나 본진에서 교전 중이면 `⚠️ 본진 위협! {세력} 군세 본진 {n}칸 앞 · {초}초 [본진 보기]`. 누르면 `zoom 2.0`으로 당긴 뒤 본진으로 `focus` + 선택 + 플래시. 경보 중에는 `#alarmBanner`/`#battleMiniBar`가 아래로 내려간다.
- **검증** — `scripts/v12_check.py`(48항목 A~J) · `scripts/v12_live.py`(16항목) · 스크린샷 `preview/v12/`(`v12-390-capture-reward`, `-minibar-reward`, `-send-reason`, `-ruin-locked`, `-base-alert`, `-domestic-effect`, `-army-refill`, `-manual-popup`, `v12-1280-domestic`, `-capture-reward`).


### v11에 들어간 것
- **전투 팝업 간소화** (`s.quietBattle`, 기본 `true`)
  - `js/engine.js` — `battleIsImportant(b)` · `isQuietBattle(b)` · `setQuietBattle(on)`. `resolveArrival`/`resolveAiMarch`가 전투를 만들 때 `battle.quiet`을 기록하고, 세이브 `snapshot/load`에 `quietBattle` 포함(옛 세이브는 `true`).
  - **중요 전투(자동 팝업)**: `tile.t === 'ruin'` · `tile.t === 'base'`(적 본진 공성·내 본진 방어) · `kind === 'event'`(돌발 이벤트) · `def.commander || def.hero`(지휘관·생포). 그 외 일반 영지 교전은 간소화 대상.
  - **팝업이 닫혀 있어도 엔진은 그대로 돈다** — `tick`의 전투 재생, `autoStrategyTick()`, 영웅 분노 스킬, 전리품·승패·생포 처리는 UI와 무관하다. `v11_check.py` M7·M8b가 실제로 확인한다.
- **지도 위 미니 교전 배지** (`index.html` `#battleMiniBar` · `js/ui.js` `UI.updateBattleMini`)
  - `교전 중 1부대 vs 철광 [보기]` + 양쪽 HP 미니 바 2줄. 적 방어전이면 `방어전 {세력} → 둔전`. 끝나면 `승리! 둔전 점령`을 2.4초 보여 주고 사라진다.
  - `UI.onBattle`이 `UI.isQuietBattle(b)`로 팝업 여부를 정한다. `UI.openBattleCard()`(배지 탭)가 `UI.battleOpenId`를 잡고 카드를 연다. 카드 ✕로 치우면 다시 배지가 뜬다.
  - CSS `#battleMiniBar` — 맵 상단 중앙, 경보(`alarm-on`) 시 38px·튜토리얼 시 그 아래로 내려간다. 390×844에서 넘침 0.
- **지도 위 미니 연출** (`js/ui.js` `drawBattleMiniFx`)
  - 교전 타일 위에 **칼 교차**(타격 틱에 흔들림·섬광) + **HP 바 두 줄**(내 쪽 초록·적 빨강) + **병력 손실 숫자**(-3)를 `UI.fx` 텍스트로 띄운다(팝업이 닫혀 있을 때만).
- **UI 토글** — 메뉴(`☰`)에 `#mxQuiet` 스위치(`menu-auto` 스타일). ON: `켜짐 — 일반 교전은 지도 위 미니 배지로만` / OFF: `꺼짐 — 모든 전투를 큰 화면으로 엽니다`. `UI.toggleQuietBattle()`이 세이브까지 한다.
- **규칙 카드 ③**에 "일반 교전은 지도 위 미니 배지 — 누르면 전투 창 (유적·본진·지휘관은 자동으로 열림)" 한 줄 추가.
- **검증** — `scripts/v11_check.py`(103항목 A~M: v10 회귀 84 + M 19) · `scripts/v11_live.py`(27항목) · 스크린샷 `preview/v11/`(`v11-quiet-battle`, `v11-battle-mini-open`, `v11-ruin-popup`, `v11-menu-quiet`).

### v10에 들어간 것
- **군주 책략 자동 발동** (`s.autoStrategy`, 기본 `true`)
  - `js/engine.js` `autoStrategyTick()` — tick에서 전투 재생 직후 호출. `YD.AUTO_STRATEGY = { minTime: 0.8, foeFloor: 0.22, needMine: 0.06 }` 조건(개전 0.8초 이후 · `canUseStrategy().state === 'ready'` · 적 체력 22% 이상 · 내 체력 6% 이상)을 만족하면 `useStrategy(s.strategy, { auto: true })`.
  - `useStrategy(id, opts)` — `opts.auto`면 `deny` 토스트를 띄우지 않고 로그를 `👑 자동 책략 · X 발동!`으로 남기며 `emit('strategy', {..., auto:true})`.
  - UI: `#bcAuto` 버튼(`.strat-auto`, ON이면 `자동`, OFF면 `수동`), `UI.toggleAutoStrategy/updateAutoStrategyBtn`, `UI.onStrategy`가 자동일 때 지도 문구+효과음+토스트. 메뉴 `☰`에도 `#mxAuto` 스위치.
  - 세이브: `snapshot().autoStrategy`, `load()`는 값이 없는 옛 세이브를 `true`로 본다. `game.setAutoStrategy(on)`이 저장까지 한다.
- **적 난이도 완화** (`js/engine.js` `tileDefenseForce`, `js/data.js` `YD.RUIN_GUARD`·`YD.AI`)
  - 적 일반 영지: `4 + lv×2.2 + min(24, pw×0.32) + min(24, 영지×0.42)`, 레벨 ≤ 3.
  - 중립 유적 수호군: `base 16 · perLevel 7 · timeDiv 75 · timeCap 24 · baseLevel 2 · levelCap 4` → `16 + rl×7 + min(24, clock/75)`.
  - 적 본진: `max(52, 20 + min(38,pw×0.55) + min(45,clock/40) + min(30,내 병력×0.2))`, 레벨 2~4.
  - AI 유적 수비: `14 + rl×6 + min(30,pw×0.4) + min(20,영지×0.35)`, 레벨 ≤ 4.
  - AI 세팅: `startPower 6`, `marchCountBase 5`, `marchCountMul 0.30`, `marchCountCap 34`, `countClockDiv 150`, `marchLevelDiv 16`, `relicBase 18`, `relicPowerMul 0.55`, `relicCap 56`.
  - `scripts/sim_v10_balance.py` — v7 시뮬레이터의 v10판(출력 `preview/v10/`). 자동 45판(5세력×9시드, 30분) 배치 4회: 편차 **32.5~51.6%**(v9 78%, 최신 32.5%) · 5세력 모두 30분 1위 · 17/45 정복 승리. 남은 편차는 동탁(≈10k)이 낮고 위(≈17k)가 높아서 생긴다 — 지형·세력 보너스 기인, v9부터 있던 차이(봇 60분 10판은 전부 정복 승리로 끝났다).
- **규칙 카드 4블록** (`js/ui.js` `UI.showHelp`)
  - `.rules-win`(승리 조건 굵게) + `.rules-grid`의 `.rule-card` 4개(① 사계절 60분 ② 전투 상성 ③ 알아서 하는 것 ④ 영웅·대장간·보물) + `.rules-more`(세력 특전·계절·조작 접기).
  - 상단 HUD `#btnGoal`(`규칙`, `☰` 바로 옆) · 타이틀 `#btnHelp`에서 열린다. 튜토리얼 1단계 `TUT_STEPS[0]`은 `.tut-win`으로 승리 조건을 첫 줄에 둔다.
- **숫자 직관화**
  - 타일 카드 `#tilePower`: `병력 12명 : 24명 우세` + 작게 `전투력 497 : 1,240`(`.tc-pw`), `#tileDef`도 `수비 24명`.
  - 전투 카드 `#bcAHp/#bcBHp`: 남은 **병사 수**(`34명`). `simulateBattle` 반환 `tl.a/tl.b`에 `count`·`hpPer`를 추가해 계산한다.
  - 전투 주기 로그도 `방패병 40명 · 방패병 34명` (HP `/` 표기 제거).
- **검증** — `scripts/v10_check.py`(84항목 A~K: 기존 v9 회귀 + G 자동 책략 + H 난이도/밸런스 + I 규칙 카드 + J 병력 표기) · `scripts/v10_live.py`(22항목) · 스크린샷 `preview/v10/`.

### v9에 들어간 것
- **세력별 영웅 24명 × 5 = 120명** (`js/data.js` `YD.HEROES` · `YD.heroesOf/startHeroes/gachaHeroes/heroById`): 세력마다 레어 R 8 · 슈퍼레어 SR 10 · 레전드 LR 6. 레어 8명은 병종 2/2/2/2로 균형. 영웅 id는 전부 고유하며 `faction`, `rarity`를 가진다. 기존 24명(관우·조조·여포 등)은 원래 아트/스킬 유지, 신규 96명은 `YD.heroBadge()`가 **세력 컬러·한자·투구+얼굴 실루엣·이니셜·병종 문장**을 조합한 96×96 SVG 배지를 data URI로 생성한다(120/120 로드 확인).
- **시작 영웅 = 레어 8명** (`UI.startHeroCandidates` · `engine.newGame`): 타이틀에서 세력을 고르면 그 세력 레어 8명이 후보. `opts.hero`는 레어 8명일 때만 채택하고, 없으면 세력 대표(`f.startHero`) → 첫 레어. 특전 '명장 지참'은 같은 세력 영웅이면 등급 예외로 허용.
- **모집 가챠** (`engine.gachaPool/heroPoolInfo/recruitHero`): 내 세력 SR/LR 16명 풀에서만. **SR 75% / LR 25%**(해당 등급이 소진되면 남은 등급). 16명을 다 모으면 다른 4세력 SR/LR 64명으로 확장. 중복 없음. 비용은 `YD.HERO_RECRUIT = {scroll 26, food 55, growth 1.28}`로 16명 풀에 맞게 완화.
- **등급 UI**: `YD.RARITY`(R/SR/LR · 이름 · 색) · `YD.rarityLabel/rarityName/rarityColor`. 영웅 탭(세력 필터 5칩, 보유/24), 도감(전체+5세력, 120명), 모집 연출(등급 색 공개 카드), 전투 카드(`#bcRar`, 적 지휘관 배지), 타이틀 시작 칩에 등급 표시.
- **부대 자동 진격 AI** (`engine.setAuto/autoCandidates/autoTick` · `YD.AUTO`): 부대별 `auto` 상태. 1부대 `false`, `recruitSquad`로 만든 새 부대 `true`. 3.2초마다 `auto && idle && !march`인 부대가 인접(내 영지 기준) 중립·적 타일을 평가해 출진. 전투력 비 ≥ **중립 1.12 / 적 1.25 / 유적 1.45**, **적 본진 제외**, **유적 Lv.4+ 제외**, 병력 4명 미만·식량 12 미만이면 대기, HP 45% 미만이면 회복 대기. 적 행군이 내 땅으로 오면 `defendSquad`로 우선 주둔. 다른 부대가 이미 가는 타일은 제외, 거리 10칸 제한.
- **자동 UI**: [부대] 카드의 `자동 진격/수동` 버튼(`data-act="autosq"`), 맵 위 `#squadBar` 칩(1탭 토글, `UI.updateSquadBar`). 세이브 `snapshot/load`에 `auto` 포함.
- **방어**: 전투 카드 좌표가 없으면 빈 문자열 (`(undefined,undefined)` 0).
- **검증 도구**: `scripts/v9_check.py`(48항목 A~F) · `scripts/v9_live.py`(라이브 390×844·1280×800, 데이터·가챠·자동·에러·넘침).

### v8에 들어간 것
- **출정 구성(타이틀)** — `index.html` `#titleLoadout` · `js/ui.js` `UI.startHeroCandidates/startLoadout/renderTitleLoadout`. 세력을 고른 뒤 **초기 병종 4칩**(방패병·창병·궁병·기병, 역할+상성 한 줄)과 **시작 영웅 칩**(세력 대표가 기본, 세력 일반 장수 + 공용 장수 `YD.START_HERO_COMMON`, 초상화·병종·특기 표시)을 고른다. 선택은 `yj_loadout_v1`에 저장되고, 390×844에서 두 줄 그리드로 넘침 0(타이틀 아트 18~24vh로 축소).
- **엔진 반영** — `engine.newGame(seed, factionId, opts)`가 `opts.unit`/`opts.hero`를 받는다(생략 시 기존과 동일). 1부대 `unit`·`hero`, `player.startUnit/startHero`, `heroesOwned`에 반영하고, `heroPool`에서 시작 영웅을 제외해 중복 등장을 막는다. `YJMeta.collect('heroes', startHero)` 유지. 메뉴의 새 게임·재시작은 `UI.currentLoadout()`으로 직전 1부대 구성을 이어 간다.
- **대장간 부대 선택 칩** — `UI.tplSmithy()` 상단에 `1부대 방패병 [장비 n]` 칩(`data-act="selsq"`). 칩을 누르면 그 부대 기준으로 제련/장착 대상을 바꾼다.
- **장착 상태 배지** — `제련됨` → **`{병종} 장착 중`**(`gear-on` 금색 강조). 장비 카드에 `{n}부대 {병종} 착용`, 설명에 "부대 전용장비는 제련하면 그 부대에 바로 장착됩니다"를 명시.
- **무기 이름 중복 제거** — `YD.GEAR_NAMES.weapon`의 `의천검` → `현철검`. 보물 `의천검`(`YD.TREASURES uicheon`)은 그대로. 옛 세이브의 `의천검` 장비명은 문자열이라 그대로 표시된다.
- **전투 연출 비율** — `js/battlefx.js` 병사 `US = clamp(28~34, H×0.26)`(기병 ×1.18 ≈ 33~40), 장수 `heroBox()` = 가로 44~50 × 세로 51~55(병사의 약 1.4배). 대열 간격 0.50으로 촘촘하게, 장수 발밑은 `baseY - HH×0.66` 기준으로 병사 지평선에 맞춤. 그림자·오라·기 모으기/내려치기 이펙트도 새 크기로 정렬. 검증용 `battle._sizes`({fieldH, soldier, cavalry, heroW, heroH})를 매 프레임 기록.
- **검증 도구** — `scripts/v8_check.py`(178항목, T=출정 구성 16 · U=대장간/이름 5 · V=전투 비율 5 추가) · `scripts/v8_live.py`(39항목, L32~L39 추가).

### v7에 들어간 것
- **유적 5곳 고유 버프**(`js/data.js` `YD.RUINS` · `engine.relicBuff(team)`): 낙양 `resAll +25%` · 허창 `march +15%` · 성도 `replenish +20%` · 건업 `bow +15%`(궁병 피해 + 화공 책략) · 적벽 `rage +25%`. 실제 계산에 들어가는 곳: `production()`(모든 자원), `marchTime()`, `finishPlayerBattle()`(승리 보충), `modsFor(team).bowMult/rageSpeed`, `simulateBattle(opts.strategyBonus)`. **AI도 같은 계산 경로를 쓴다** — `modsFor(aiId)`, `aiTick`의 세력력 성장(`relicBuff(ai.id)`)에 반영.
- **정예 수호군**(`YD.RUIN_GUARD`): 중립 유적 수비 = `30 + rl×12 + min(50, clock/60)`, 레벨 `3 + rl/2`. **소모**(`YD.RUIN_GRIND`): 공격 실패마다 `tile.gm -= 0.22`(바닥 0.35), 수비 병력에 곱해진다. 세이브 타일에 `gm` 포함.
- **주인별 유적 수비**(`tileDefenseForce`의 ruin 분기): 내 유적은 얇고(주둔 부대가 핵심), AI 유적은 세력력·영지·유적 레벨을 반영해 두껍다.
- **AI 유적 원정대**(`engine.aiRelicTick` · `YD.AI.relic*`): 가을(900초)부터 AI마다 24~42초 간격으로 유적 원정군을 결정. 전국 어디든 유적을 노리고(멀면 행군이 길다), 병력은 `aiMarchForce(ai, true)` = `20 + 세력력×0.8 + clock/55`(최대 96). 일반 행군도 `clock/110` 램프로 후반에 두꺼워진다. 유적 패권(3개)이 걸리면 나머지 AI 세력력 성장 ×1.55(연합).
- **겨울 패권전**(`engine.relicHoldState/relicPhase` · `YD.RELIC_HOLD`): 유적 기반 승리는 **겨울(45분)에만** 판정한다. 3개 동시 점령 → 4분 유지(적은 5분) → 천하 통일, 하나라도 빼앗기면 리셋. Lv.10 유적은 겨울에 1분 유지. `s.relicHold`에 진행도 저장.
- **유적 증축 상향**: `RUIN_UP_COST` = 목재 120+55lv · 철 45+22lv · 두루마리 10+5lv, `RUIN_UP_TIME` = 18+5lv초. Lv.10은 후반 프로젝트.
- **적 본진 강화**: 수비 = `max(130, 34 + min(80, 세력력×0.95) + min(120, clock/24) + min(80, 내 병사 총합×0.35))`, 레벨 최대 6. 행군 중에도 92%만 감소.
- **UI**: `#relicBar`(보유 수·버프 요약·패권 카운트다운, 탭 → `UI.showRelics`), 타일 카드 `#tileRelic`(버프 이름·설명·수호군 잔량), 점령/상실 토스트(`UI.onRelic`), 겨울 개막 시 패권전 안내. **OS 이모지 제거**: `index.html` SVG 스프라이트에 세력 문장 5종(`ic-crest-*`)·유적 문장 5종·지형/상태 아이콘 추가, `UI.tileIcon/treasureIcon/eventIcon/affixIcon/perkIcon/factionCrest`와 로그 변환(`UI.logParts`)로 대체. 캔버스 마커(사건·지휘관·자물쇠·눈송이)는 직접 그린다.
- **검증 도구**: `scripts/v7_check.py`(152항목, P=버프 7 · Q=쟁탈 9 · R=UI 6 · S=뒤로가기·전과 4) · `scripts/v7_live.py`(31항목, L28~L31 유적) · `scripts/sim_v7_balance.py`(`--tag`로 세력별 분할 실행) · `scripts/merge_v7_balance.py`(분할 결과 병합 → BALANCE.md).

### v6에 들어간 것
- **세력별 임무 3단계**(`YD.MISSIONS` · `engine.missionState/missionValue/missionTick/grantMission`): 세력마다 목표 3단계(촉 영지12→영웅3→유적, 위 영지10→제련→낙양, 오 요새→방어3→적벽, 동탁 적지6→지휘관2→영지24, 원소 자원900→병사90→영지22). 상단 HUD 아래 **임무 바**(`#missionBar`)에 지금 단계·진행도가 한 줄로 뜨고, 탭하면 3단계 모달. 달성 즉시 자원·두루마리(+3단계 보물) 지급, `s.missions.stage`로 저장. 새 목표 타입은 `missionValue()`의 switch에 한 줄 추가하고 `YD.MISSIONS`에 쓰면 된다.
- **AI 지휘관 영지 확장**(`YD.COMMANDER.elitePer/eliteMaxCap/eliteLvBig`): 영지 10칸마다 지휘관 타일 +1(최대 7). 영지 24칸을 넘으면 Lv.3도 정예. 장수가 모자라면 `rest[k % rest.length]`로 돌려 맡고, 생포하면 그 장수의 타일이 모두 사라진다.
- **밸런스**: 고향 땅(본진 주변 둔전4·산림3·철광3 고정 구성, `YD.HOME_TERRAIN`), 지형을 3×3 구역마다 하나씩 배치, 여울 5곳(`YD.FORDS`), 적 본진 수비 = `22 + min(56, pw*0.8) + min(36, clock/50)`·최소 112·Lv.4(행군 중에도 ×0.85), `bonus.atk`(공격력)·`bonus.replenish`(승리 후 병사 보충) 추가, 세력 특전 재조정(README 표 참고), AI 견제 편향(`pBiasMul`)·성장 밴드(`YD.AI.band*`).
- **UI 마감**: 겨울 개통 배너가 뜨면 떠 있던 토스트를 접어 큐에 넣고, 배너가 닫히면 이어서 표시(`UI.toast/flushToasts/bannerBusy`). 경보 중에는 배너가 `top:42px`로 내려간다. 임무 바 23px·모달 추가, 넘침 0.
- **검증 도구**: `scripts/v6_check.py`(132항목, L7 = 30분 편차 30% 이내) · `scripts/v6_live.py` · `scripts/sim_v6_balance.py`. 시뮬 봇은 페이지 난수를 시드로 고정하고(`Math.random = mulberry(seed)`) 여울을 건널 가치를 준다.

### v5에 들어간 것
- **AI 수비 지휘관**(`engine.commanderMap/aiCommander` · `YD.COMMANDER`): 적 본진은 `officers[0]`이 확정 배치, 정예 타일(레벨 4+)은 장수 1인당 1타일(세력당 최대 2타일)로 중복 없이 배치된다. `tileDefenseForce`가 그 장수를 `hero/commander`로 넘겨 `simulateBattle`의 패시브·분노 스킬이 그대로 발동하고, 병력이 +8~10% 늘어난다. 생포되면 `heroesOwned` 필터로 그 타일에서 사라진다(캐시 시그니처에 포함).
- **격파 → 그 장수 생포**(`tryCapture` → `offerCapture(..., heroId)`): 본진 확정 · 지휘관 정예 55%(`YD.COMMANDER.eliteCapture`) · 지휘관 없는 정예는 기존 45% 규칙. 포위를 뚫으면 "달아났습니다" 로그.
- **세력 전용 책략 5종**(`YD.STRATEGIES` + `YD.strategiesFor` · `YD.strategyForFaction`): 촉 `oath`(도원결의) · 위 `tiger`(호표기 돌격) · 오 `firestorm`(적벽화공) · 동탁 `plunder`(폭압약탈) · 원소 `muster`(명문총동원). `applyStrategy`를 효과 키(`damage/burn/atk/spd/armorBreak/weaken/heal/shield/dmgReduce/rage/loot`) 조합으로 재작성해 하이브리드 책략이 가능하다. `me.guard`·`foe.armorBreak`는 `stateOf/restoreState`에 포함되어 재시뮬레이션에도 유지된다.
- **AI도 자기 세력 책략**(`aiDefCommands` · `YD.AI_STRATEGY_AT=3.5`): 지휘관 방어전에서 `strategies:[{id,t,side:'b'}]`로 예약되어, 전투 중 "적 장수 책략 · …" 로그·연출과 함께 발동한다. 플레이어 책략 재시뮬 때도 `prev` 목록으로 재현된다.
- **책략 타이밍 버그 수정**(`canUseStrategy` · `battleNow`): 전투 종료·적 전멸·아군 전멸 상태에서는 버튼이 비활성(`적 전멸`/`종료`)되고 `useStrategy`가 false를 돌려준다.
- **겨울 빙판길 안내**: `UI.onSeason` → `#iceBanner`(개통 칸수) + `[보기]` 카메라 이동, 얼음 타일 점선 테두리·흐르는 화살표·눈송이(`drawTileOverlays`, `UI.iceOpenAt` 기준 45초 강조), 타일 카드 "얼음 위 수비".
- **여울(나루)**: `YD.FORDS=[[6,7],[10,8],[14,7]]` → 지도에 `ford` 타일 3칸. 사계절 통행 가능(북방 세력 초반 진출로), `PAL.ford`·전용 오버레이·타일 카드 문구.
- **전투 소모**: 승리해도 잔존 HP 비율만큼 병사가 줄어든다(`finishPlayerBattle`, 이벤트전은 더 가볍게). 무손실 연쇄 점령 방지.
- **AI 교전 정리**: 플레이어가 관여하지 않은 AI vs 중립 교전은 `activeBattle` 없이 즉시 결산(전투 카드가 조작을 막던 문제 해결). 이전 전투가 연출 중이면 새 전투 전에 먼저 결산한다.
- **AI 튜닝**(`YD.AI`): powerRate 0.14 · nextBase 13 · nextPerTile 0.7 · 행군 병력 6+power×0.38(최대 44) · power>90이면 2개 행군. 타일 수비는 `min(45,pw*0.5)+min(55,영지수*0.8)`, 본진은 `18+min(50,pw*0.7)+min(48,영지*1.0)`. 개막 4분은 플레이어를 노리지 않고 10분까지는 절반만 노린다.
- **경제/맵 튜닝**: `YD.START_RES`(220/220/130/18), 본진 주변 기본 생산 기반(`YD.HOME_TERRAIN`), 건물 목재 비용↓·식량↑, 유적 증축 비용↑, 하천을 x=5~17로 줄이고 y=7/8로 내려 북방 영역 확장.
- **PC 조작**: `#pcAside`(1000px 이상) + 키보드 `Space/1/2/3/+/-/F/M`(`main.js`).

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

### 알려진 한계 (v7)
- 봇(1초마다 최적 결정) 기준으로도 유적 첫 점령은 30분 전후다. 수호군이 두꺼워 사람은 보통 늦가을~겨울에 첫 유적을 가져간다. 자동 플레이 15판 중 13판이 45분 이후에 끝났고, 1판은 29분에 적 본진 전멸(정복 승리)로 끝났다.
- 유적 패권전은 겨울에만 열린다. 가을에 3개를 먼저 잡아도 이득은 버프·점수뿐이다(의도된 규칙).
- AI 유적 원정대는 맵 어디든 출발할 수 있다(거리만큼 행군이 길다). 실제 플레이에서는 "먼 원정군"으로 보인다.
- 상단 유적 바는 보유 유적이 없고 적 패권도 없으면 숨는다.

### 알려진 한계 (v5)
- AI는 세력당 행군 1~2개만 동시에 보낸다(power>90이면 2개). 플레이어처럼 여러 방향 동시 공격은 하지 않는다.
- ~~지휘관은 세력당 본진 1 + 정예 최대 2타일~~ → v6에서 영지 10칸마다 +1(최대 7)로 확장.
- 겨울 빙판길·여울은 고정 좌표다(하천 13칸·협곡 5칸·여울 3칸). 시드별로 달라지지 않는다.
- 60분 자동 플레이에서 봇은 **15판 전승**(전부 가을 개방 직후 유적 3개 동시 점령). 30분 포인트 편차는 v5 69.5% → v6 **29.7%**. 봇은 1초마다 모든 결정을 내리는 극단적 최적화라, 실제 플레이보다 훨씬 빠르게 판이 끝난다.
- 미니 전장은 전투 카드가 지도 위쪽을 가리므로 카드가 떠 있는 동안 그 아래 타일은 탭할 수 없다(✕로 치우기 가능).
- 지형 픽셀 아트는 24×24 격자라 타일이 작은 배율(≈15px)에서는 세부가 뭉친다. 확대(＋/핀치)하면 디테일이 살아난다.
- 병종 스프라이트는 정지 2포즈(대기/공격)라 걷기 프레임 애니메이션 대신 코드로 바운스·기울기를 준다.
- 돌발 이벤트는 AI도 공략하지 않는다(플레이어 전용 PvE).
- 사운드는 합성음이라 기기별 음색 차이가 있다.
- 군주 책략은 전투 중 실시간 재시뮬레이션이라, 이미 시뮬레이션상 적이 죽은 뒤(화면상 아직 살아 있을 때) 누르면 피해가 0으로 보일 수 있다 → v5에서 `canUseStrategy`로 차단했다.
- AI끼리의 교전은 연출 없이 즉시 결산되므로, 다른 세력이 땅을 먹는 과정은 지도 변화와 로그로만 보인다.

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

### 2-7c. AI 지휘관 · 세력 전용 책략 · AI 밸런스

```js
// js/data.js
YD.COMMANDER = { eliteLv: 4, eliteMax: 2, baseCount: 0.10, eliteCount: 0.08, eliteCapture: 0.55 };
YD.AI_STRATEGY_AT = 3.5;                 // 지휘관 방어전에서 AI 책략 발동 시각(초)
YD.AI = { powerRate: 0.14, nextBase: 13, nextPerTile: 0.7, nextMin: 8,
          marchCountBase: 6, marchCountMul: 0.38, marchCountCap: 44, marchLevelDiv: 14 };
YD.FACTIONS[0].strategy = 'oath';        // 세력 기본 책략 id
```

- 지휘관은 `ai.officers`(세력 데이터)에서 자동 배치된다. 새 적 장수를 넣으려면 `YD.HEROES`에 `officer:true`로 추가하고 그 세력 `officers`에 넣으면 끝.
- 세력 전용 책략은 `YD.STRATEGIES`에 `fac:'shu'|'wei'|'wu'|'dong'|'yuan'`으로 추가한다. 효과는 `damage/burn/atk/spd/armorBreak/weaken/heal/shield/dmgReduce/rage/loot` 키 조합으로 자동 적용되고, `duration`이 지속 시간이다. 새 효과 키가 필요하면 `simulateBattle`의 `applyStrategy`와 `stateOf/restoreState`에 한 줄씩 추가한다.
- 아이콘은 `index.html`에 `#ic-<책략 id>` 심볼을 추가하면 버튼이 자동으로 바뀐다.
- 밸런스를 바꾼 뒤에는 `python3 scripts/sim_v5_balance.py --minutes 60`으로 15판을 돌려 `preview/v5/BALANCE.md`를 확인한다(1판 30~60초).

### 2-8. 추가 후 체크리스트
1. `python3 scripts/v4_check.py` → 78/78 유지 확인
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
| `js/engine.js` | `newGame(seed,faction,opts={unit,hero})` · `tick` · `production` · `sendSquad`/`sendJoint`/`mergeSquads`/`defendSquad` · `useStrategy` · `tryCapture`/`resolveCapture` · `factionBonus` · `isBlocked`/`isIceTile` · `simulateBattle`(until/carry/commands) · `aiTick` · `save/load` |
| `js/sfx.js` | `YJSfx` — Web Audio 효과음 9종 · 음소거 |
| `js/battlefx.js` | `YJBattle.draw` — 미니 전장 스프라이트 전투·슬래시·화살·잔상·셰이크·컷인 |
| `js/ui.js` | `UI.draw`(지형 캐시·국경선·행군·빙판길) · 세력 선택/타이틀 스킨 · `renderPanel` · 책략 버튼 · 생포 모달 · 경보 · 컷인 · 상점/도감 |
| `assets/units/*.webp` | 병종 도트 스프라이트(대기/공격) — `samgukji-jojo1` `assets/units/job_*` |
| `assets/officers/*.webp` | 생포 전용 장수 8인 초상화 — `samgukji-jojo1` `assets/portraits/v579/*` |
| `js/main.js` | `YJ` 디버그 API(`YJ.state`, `YJ.skip`, `YJ.give`, `YJ.forceAiMarch`, `YJ.spawnEvent`, `YJ.meta`, `YJ.buyPerk`, `YJ.overflow`), 뒤로가기 가드 |
| `scripts/v4_check.py` / `v4_live.py` | v4 시점 검증 스냅숏(역사 기록) |
| `scripts/v5_check.py` / `v5_live.py` | v5 시점 검증 스냅숏(역사 기록) |
| `scripts/v6_check.py` | 로컬 검증 **132항목** (v5 회귀 + 임무·지휘관 확장·토스트 큐잉·30분 편차 30%) |
| `scripts/v6_live.py` | 라이브 URL 실동작 검증 |
| `scripts/v7_check.py` / `v7_live.py` | v7 시점 검증 스냅숏(역사 기록) |
| `scripts/v8_check.py` | 로컬 검증 **178항목** (v7 회귀 + 출정 구성·대장간 칩·이름 중복·전투 비율) |
| `scripts/v8_live.py` | 라이브 검증 **39항목** (v8 기능 포함) |
| `scripts/sim_v6_balance.py` | 5세력 × 시드 × 60분 자동 플레이 밸런스 시뮬레이션 |
| `scripts/play_sim.py` | 점령→성장→유적→겨울 자동 플레이 시뮬레이션 |

## 4. 다음 후보 (v8 이후)

- **출정 구성 확장**: 세력별 고유 시작 병종(예: 오=궁병)이나 난이도 선택.
- **대장간 장비 비교**: 같은 슬롯의 리롤 전/후 옵션을 나란히 보여 주기.
- **임무 확장**: 세력별 임무를 판마다 3개 중 랜덤으로 뽑거나, 달성할수록 다음 임무가 더 어려워지는 사다리 구조.
- **지휘관 전용 부대**: 장료=기병 등 장수별 병종을 붙여 지휘 타일의 성격을 다르게.
- **다중 전투 큐**: 지금은 새 전투가 시작되면 이전 전투를 즉시 결산한다.


## 5. v3 비주얼 작업 메모

- **지형 캐시 키**: `type|variant|season` — 지형 종류를 추가하면 `PAL`과 `paintTerrain`에 분기를 하나 더하면 캐시·확대·계절이 자동 적용된다.
- **병종 스프라이트 추가**: `ui.js`의 `UNIT_ART` 맵에 `{idle, atk}` 경로를 넣으면 지도 행군·대기 부대·미니 전장이 모두 그 스프라이트를 쓴다. 없으면 색 블록으로 폴백.
- **전투 연출 수치**: 공격 틱(검기·셰이크)은 `sfx`가 아니라 `atkInterval`에서 파생한다. 밸런스를 바꿔 공격 속도가 달라지면 연출도 자동으로 따라간다.
- **컷인**: 지도 위 오버레이는 `UI.cutin(heroId, skillName, color)`, 미니 전장 컷인은 `battlefx.skillCutin`이 각각 담당한다.
