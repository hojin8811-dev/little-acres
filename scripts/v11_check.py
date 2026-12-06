#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v11 — Playwright 검증 (로컬 빌드)

검증 항목
  A. 데이터 — 5세력 × 24명 = 120명 · 세력마다 R8/SR10/LR6 · 초상화 120/120 · id 중복 0
  B. 타이틀 — 세력 선택 시 그 세력 레어 8명이 시작 후보 · 선택이 1부대에 반영 · 넘침 0
  C. 모집(가챠) — SR/LR만 등장 · SR 75%/LR 25% · 같은 세력 16명 풀 우선 · 중복 0
     · 16명을 다 모으면 다른 세력 풀 · 등급 배지(R/SR/LR) · 모집 연출
  D. 부대 자동 진격 — 1부대 수동/2부대 이후 자동 · [부대] 카드·맵 칩 1탭 토글 · 세이브 유지
     · 이길 만한 인접 땅만 · 본진/고레벨 유적 제외 · 병력 4명 미만·식량 부족 시 대기
     · 적 행군이 오면 우선 수비 주둔
  E. 회귀 — 전투 카드 좌표 undefined 0 · 5세력 시작 · 저장/불러오기 · 도감 120
  G. 자동 책략 — 기본 ON · READY 시 자동 발동(0.8초 이후) · 쿨타임/자폭 방지 가드 · 1탭 토글 · 세이브 유지
  H. 난이도 완화 — 적 일반 영지·중립 유적·적 본진 수비 공식 · AI 행군 상한 34/유적 56 · 30분 5세력 편차
  I. 규칙 카드 — 상단 [규칙] · 4블록 · 승리 조건 맨 위 · 390×844/1280×800 넘침 0 · 튜토리얼 1단계
  J. 병력 표기 — 타일 카드 '병력 n명 : m명' · 전투 카드 'n명' · 전투 로그 HP 표기 제거
  K. UI — 390×844 · 1280×800 · 넘침 0 · 콘솔/HTTP 에러 0 · PWA yj-v11 · ?v=11
  M. 전투 팝업 간소화 — 기본 ON · 일반 교전 팝업 미노출 + 미니 배지 · 배지 탭으로 카드 열기
     · 유적/적 본진/내 본진 방어/지휘관은 자동 팝업 · 간소화 OFF면 항상 팝업 · 세이브/메뉴 토글
     · 팝업 없이도 승패·점령·자동 책략 처리
출력: preview/v11/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v11')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]

IMG_PROBE = """async () => {
  const out = [];
  for (const h of YD.HEROES) {
    const im = new Image();
    im.src = h.portrait;
    try { await im.decode(); } catch (e) { }
    out.push({ id: h.id, w: im.naturalWidth, h: im.naturalHeight, badge: String(h.portrait).startsWith('data:') });
  }
  return out;
}"""

async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html?v=11'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        # ================= A. 데이터 =================
        await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(900)
        await pg.evaluate("YJMeta.reset(); try{localStorage.clear()}catch(e){}")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(900)
        await pg.evaluate("YJ.ui.tutDone(true)")
        data = await pg.evaluate("""() => {
          const facs = YD.FACTIONS.map(f => (f.bonus && f.bonus.id) || f.id);
          const per = {};
          facs.forEach(k => { per[k] = { all: YD.heroesOf(k).length,
            rare: YD.heroesOf(k, 'rare').length, sr: YD.heroesOf(k, 'sr').length, legend: YD.heroesOf(k, 'legend').length }; });
          const ids = YD.HEROES.map(h => h.id);
          const badFac = YD.HEROES.filter(h => !facs.includes(h.faction)).length;
          const badRar = YD.HEROES.filter(h => !['rare', 'sr', 'legend'].includes(h.rarity)).length;
          const units = YD.startHeroes('shu').map(h => h.unit).sort();
          return { total: YD.HEROES.length, per, dup: ids.length - new Set(ids).size, badFac, badRar,
            portraits: YD.HEROES.filter(h => !h.portrait).length, units,
            labels: Object.keys(YD.RARITY).map(k => YD.rarityLabel(k)) };
        }""")
        check('A1 5세력 × 24명 = 120명', data['total'] == 120 and all(v['all'] == 24 for v in data['per'].values()), data['per'])
        check('A2 세력마다 R8 · SR10 · LR6', all(v['rare'] == 8 and v['sr'] == 10 and v['legend'] == 6 for v in data['per'].values()), data['per'])
        check('A3 영웅 id 중복 0 · 세력/등급 값 정상', data['dup'] == 0 and data['badFac'] == 0 and data['badRar'] == 0, data)
        check('A4 시작 영웅 8명 병종 균형(방패2·창2·궁2·기2)', data['units'] == ['bow', 'bow', 'cavalry', 'cavalry', 'shield', 'shield', 'spear', 'spear'], data['units'])
        check('A5 초상화 120/120 (빈 값 0)', data['portraits'] == 0, data['portraits'])
        imgs = await pg.evaluate(IMG_PROBE)
        bad_imgs = [x for x in imgs if not (x['w'] > 0 and x['h'] > 0)]
        check('A6 초상화 120장 실제 로드(깨짐 0)', len(bad_imgs) == 0, bad_imgs[:3])
        badges = [x for x in imgs if x['badge']]
        check('A7 신규 영웅 SVG 배지 자동 생성', len(badges) >= 90, f'{len(badges)} badges')
        check('A8 등급 라벨 R/SR/LR', data['labels'] == ['R', 'SR', 'LR'], data['labels'])

        # ================= B. 타이틀 =================
        await pg.screenshot(path=os.path.join(OUT, 'v11-title-390x844.png'))
        cands = await pg.evaluate("YJ.ui.startHeroCandidates('p').map(h => h.id + ':' + h.rarity)")
        check('B1 촉 시작 후보 = 레어 8명', len(cands) == 8 and all(c.endswith(':rare') for c in cands), cands)
        f_cands = await pg.evaluate("""() => Object.fromEntries(YD.FACTIONS.map(f => {
          const k = (f.bonus && f.bonus.id) || f.id;
          return [k, YJ.ui.startHeroCandidates(f.id).map(h => h.name + ':' + h.rarity)];
        }))""")
        check('B2 5세력 모두 레어 8명 후보', all(len(v) == 8 and all(x.endswith(':rare') for x in v) for v in f_cands.values()), f_cands)
        check('B3 타이틀 출정 구성 요약에 레어 8인 표시', '레어 8인 중 1인' in await pg.inner_text('#titleLoadSummary'), await pg.inner_text('#titleLoadSummary'))
        check('B4 390×844 타이틀 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        # 두 번째 레어(요화)를 실제 탭으로 선택
        await pg.evaluate("document.querySelector('[data-fac=\"p\"]').click()")
        await pg.wait_for_timeout(200)
        box = await pg.locator('#titleHeroes [data-hero-pick="yohwa"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await pg.wait_for_timeout(250)
        check('B5 시작 영웅 탭 선택(요화)', await pg.evaluate("YJ.ui.startHero") == 'yohwa')
        await pg.screenshot(path=os.path.join(OUT, 'v11-title-pick-390x844.png'))
        await pg.click('#btnNew'); await pg.wait_for_timeout(900)
        if await pg.is_visible('#modalWrap'):
            await pg.evaluate("YJ.ui.closeModal(true)")
        await pg.evaluate("YJ.start(); YJ.ui.tutDone(true)"); await pg.wait_for_timeout(400)
        st = await pg.evaluate("({hero:YJ.state.squads[0].hero,auto:YJ.state.squads[0].auto,unit:YJ.state.squads[0].unit,rar:YD.heroById(YJ.state.squads[0].hero).rarity,pool:YJ.state.heroPool.length})")
        check('B6 고른 레어 영웅으로 시작 · 1부대 자동 OFF', st['hero'] == 'yohwa' and st['rar'] == 'rare' and st['auto'] is False, st)
        check('B7 시작 모집 풀 = 같은 세력 SR/LR 16', st['pool'] == 16, st['pool'])
        # PC 타이틀
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg2 = await ctx2.new_page()
        await pg2.goto(base, wait_until='networkidle'); await pg2.wait_for_timeout(700)
        check('B8 1280×800 타이틀 넘침 0', len(await pg2.evaluate('YJ.overflow()')) == 0, await pg2.evaluate('YJ.overflow()'))
        await pg2.screenshot(path=os.path.join(OUT, 'v11-title-1280x800.png'))
        await ctx2.close()

        # ================= C. 모집(가챠) =================
        await pg.evaluate("YJ.openTab('hero')"); await pg.wait_for_timeout(400)
        tabs = await pg.evaluate("({tiles:document.querySelectorAll('#tabBody .hero-tile').length, chips:document.querySelectorAll('#tabBody .hf').length, rar:[...new Set(Array.from(document.querySelectorAll('#tabBody .hero-tile .rar')).map(x=>x.textContent))], head:document.querySelector('#tabBody .card-desc').textContent})")
        check('C1 영웅 탭 = 내 세력 24명 · 세력 칩 5', tabs['tiles'] == 24 and tabs['chips'] == 5, tabs['tiles'])
        check('C2 R 배지 · SR/LR 확률 문구', 'R' in tabs['rar'] and 'SR' in tabs['head'] and 'LR' in tabs['head'], tabs['rar'])
        await pg.screenshot(path=os.path.join(OUT, 'v11-hero-tab-390x844.png'))
        check('C3 영웅 탭 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        # 모집 6회 — SR/LR만, 같은 세력, 중복 없음
        pulls = await pg.evaluate("""() => {
          YJ.state.res.scroll = 99999; YJ.state.res.food = 999999;
          const own0 = YJ.state.heroesOwned.slice();
          const out = [];
          for (let i = 0; i < 6; i++) {
            const h = YJ.recruitHero();
            if (!h) { out.push(null); continue; }
            out.push({ id: h.id, rar: h.rarity, fac: h.faction, dup: own0.includes(h.id) });
          }
          return { out, owned: YJ.state.heroesOwned.length, pool: YJ.heroPool() };
        }""")
        check('C4 모집 6회 모두 SR/LR · 내 세력 · 중복 0',
              all(x and x['rar'] in ('sr', 'legend') and x['fac'] == 'shu' and not x['dup'] for x in pulls['out']), pulls['out'])
        check('C5 모집할수록 풀이 줄고 보유가 는다', pulls['pool']['own'] == 10 and pulls['owned'] == 7, pulls['pool'])
        # 실제 버튼 → 모집 연출 모달
        await pg.evaluate("YJ.openTab('hero')"); await pg.wait_for_timeout(300)
        await pg.click('#btnRecruitHero'); await pg.wait_for_timeout(500)
        modal = await pg.evaluate("({open:!document.querySelector('#modalWrap').hidden, txt:document.querySelector('#modalWrap').textContent.replace(/\\s+/g,' ').slice(0,180), grade:document.querySelector('.hero-reveal .hr-grade') ? document.querySelector('.hero-reveal .hr-grade').textContent : ''})")
        check('C6 모집 버튼 → 등급 연출 모달', modal['open'] and ('SR' in modal['grade'] or 'LR' in modal['grade']), modal)
        await pg.screenshot(path=os.path.join(OUT, 'v11-gacha-reveal-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")
        # 같은 세력 16명을 다 모으면 다른 세력 풀로
        cross = await pg.evaluate("""() => {
          YD.gachaHeroes('shu').forEach(h => { if (!YJ.state.heroesOwned.includes(h.id)) YJ.state.heroesOwned.push(h.id); });
          const info = YJ.heroPool();
          return { info, pool: YJ.state.heroPool.slice(0, 3), owned: YJ.state.heroesOwned.length };
        }""")
        check('C7 세력 16명 완성 → 타 세력 SR/LR 풀로 확장', cross['info']['cross'] is True and cross['info']['total'] == 64, cross['info'])
        # 도감 120
        await pg.evaluate("YJ.ui.showCodex('hero')"); await pg.wait_for_timeout(500)
        codex = await pg.evaluate("({tiles:document.querySelectorAll('#modal .codex-grid .cx').length, facs:document.querySelectorAll('#modal .hf').length})")
        check('C8 도감 전체 120명 · 세력 필터', codex['tiles'] == 120 and codex['facs'] == 6, codex)
        await pg.evaluate("document.querySelectorAll('#modal [data-cxfac=\"wei\"]')[0].click()"); await pg.wait_for_timeout(300)
        check('C9 도감 위 세력 24명 필터', await pg.evaluate("document.querySelectorAll('#modal .codex-grid .cx').length") == 24)
        check('C10 도감 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        await pg.screenshot(path=os.path.join(OUT, 'v11-codex-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")

        # ================= D. 자동 진격 =================
        await pg.evaluate("YJ.game.newGame(777,'p',{unit:'shield',hero:'gwanheung'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(300)
        await pg.evaluate("YJ.openTab('army')"); await pg.wait_for_timeout(250)
        base_pack = await pg.evaluate("({squads:YJ.autoInfo(), chips:document.querySelectorAll('#squadBar .sq-auto').length, army:document.querySelectorAll('#tabBody .auto-btn').length})")
        check('D1 1부대 수동 · 맵 칩/부대 카드 버튼 존재', base_pack['squads'][0]['auto'] is False and base_pack['chips'] == 1 and base_pack['army'] == 1, base_pack)
        # 2부대 모집 → 자동 기본
        await pg.evaluate("YJ.state.buildings.barracks.lv=3; YJ.state.res.food=9999; YJ.state.res.wood=9999; YJ.game.recruitSquad('spear')")
        await pg.wait_for_timeout(150)
        sq2 = await pg.evaluate("YJ.autoInfo()")
        check('D2 새 2부대는 자동 기본', sq2[1]['auto'] is True, sq2)
        # 자동 부대가 스스로 출진
        await pg.evaluate("YJ.game.s.activeBattle=null; YJ.state.res.food=9999; YJ.state.squads[1].state='idle'; YJ.state.squads[1].march=null")
        await pg.evaluate("YJ.game.tick(3.4)"); await pg.wait_for_timeout(200)
        auto_state = await pg.evaluate("YJ.autoInfo()")
        check('D3 자동 부대가 3~4초 안에 인접 땅으로 출진', auto_state[1]['state'] == 'march', auto_state)
        check('D4 수동 1부대는 가만히 있음', auto_state[0]['state'] == 'idle' and not auto_state[0].get('march'), auto_state[0])
        # 자동 후보: 본진 제외 · 승산 필터
        cands2 = await pg.evaluate("YJ.autoCands(0)")
        cand_ok = await pg.evaluate("""() => YJ.autoCands(0).every(c => { const t = YJ.game.tile(c.x,c.y); return t.t !== 'base' && t.owner !== 'p'; })""")
        check('D5 자동 후보에 본진·내 땅 없음', cand_ok, cands2[:2])
        # 병력 4명 미만 → 대기
        weak = await pg.evaluate("""() => {
          const sq = YJ.state.squads[1];
          sq.march = null; sq.state = 'idle'; sq.count = 3; sq.auto = true;
          const before = { x: sq.x, y: sq.y };
          YJ.game.tick(3.4);
          return { count: sq.count, state: sq.state, march: !!sq.march, x: sq.x, y: sq.y, before };
        }""")
        check('D6 병력 4명 미만이면 출진하지 않음', weak['state'] == 'idle' and not weak['march'], weak)
        # 식량 부족 → 대기
        lowfood = await pg.evaluate("""() => {
          const sq = YJ.state.squads[1];
          sq.count = 12; sq.march = null; sq.state = 'idle'; sq.auto = true;
          YJ.state.res.food = 0;
          YJ.game.tick(3.4);
          const r = { state: sq.state, march: !!sq.march };
          YJ.state.res.food = 9999;
          return r;
        }""")
        check('D7 식량이 부족하면 출진하지 않음', lowfood['state'] == 'idle' and not lowfood['march'], lowfood)
        # 적 행군 방어
        defend = await pg.evaluate("""() => {
          const sq = YJ.state.squads[1];
          sq.march = null; sq.state = 'idle'; sq.count = 12; sq.auto = true;
          YJ.game.s.activeBattle = null;
          const base = YJ.game.baseTile('p');
          const target = { x: base.x + 1, y: base.y };
          if (YJ.game.tile(target.x, target.y).owner !== 'p') YJ.game.tile(target.x, target.y).owner = 'p';
          YJ.forceAiMarch(target.x, target.y);
          YJ.game._autoAcc = 99;
          YJ.game.autoTick(0);
          return { march: sq.march, state: sq.state, target };
        }""")
        check('D8 적 행군이 오면 그 땅으로 우선 수비 주둔', bool(defend['march'] and defend['march'].get('defend')), defend)
        # 칩 1탭 토글
        await pg.wait_for_timeout(200)
        chip = await pg.evaluate("""() => {
          const el = document.querySelector('#squadBar .sq-auto[data-auto-i="1"]');
          const before = YJ.state.squads[1].auto;
          el.click();
          return { before, after: YJ.state.squads[1].auto };
        }""")
        check('D9 맵 부대 칩 1탭으로 자동/수동 전환', chip['before'] != chip['after'], chip)
        # 세이브/로드 유지
        await pg.evaluate("YJ.state.squads[0].auto=true; YJ.state.squads[1].auto=false; YJ.game.save(true)")
        await pg.evaluate("YJ.game.load()")
        saved = await pg.evaluate("YJ.autoInfo()")
        check('D10 세이브/로드에 자동 상태 유지', saved[0]['auto'] is True and saved[1]['auto'] is False, saved)
        await pg.evaluate("YJ.start()"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=os.path.join(OUT, 'v11-auto-chip-390x844.png'))

        # ================= E. 회귀 =================
        await pg.evaluate("YJ.game.newGame(4321,'wei',{unit:'cavalry',hero:'bangdeok'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(250)
        facs = await pg.evaluate("""() => {
          const out = [];
          for (const f of YD.FACTIONS) {
            YJ.game.newGame(99, f.id);
            const g = YJ.game, base = g.baseTile('p'), h = YD.heroById(g.s.squads[0].hero);
            out.push({ id: f.id, fac: g.s.player.faction, owner: g.tile(base.x, base.y).owner, ai: g.s.ai.length,
              hero: h.id, hfac: h.faction, hrar: h.rarity, auto: g.s.squads[0].auto });
          }
          return out;
        }""")
        check('E1 5세력 모두 레어 영웅으로 시작 · AI 4세력',
              all(x['owner'] == 'p' and x['ai'] == 4 and x['hrar'] == 'rare' for x in facs) and len(facs) == 5, facs)
        check('E2 세력과 시작 영웅 세력 일치', all((x['id'] == 'p' and x['hfac'] == 'shu') or x['id'] == x['hfac'] for x in facs), [(x['id'], x['hfac']) for x in facs])
        # 실제 전투 → 전투 카드 좌표/등급
        await pg.evaluate("YJ.game.newGame(4321,'wei',{unit:'cavalry',hero:'bangdeok'}); YJ.start(); YJ.ui.tutDone(true); YJ.quiet(false)")
        await pg.wait_for_timeout(300)
        battle = await pg.evaluate("""() => {
          const g = YJ.game;
          let near = null;
          g.s.tiles.forEach((t, i) => {
            if (near || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy]) => {
              if (near) return;
              const n = g.tile(x+dx, y+dy);
              if (!n || n.owner === 'p') return;
              if (n.t === 'river' || n.t === 'gorge' || n.t === 'base') return;
              if (g.canAttack(g.s.squads[0], x+dx, y+dy).ok) near = { x: x+dx, y: y+dy };
            });
          });
          if (!near) return null;
          const ok = g.sendSquad(0, near.x, near.y);
          for (let i = 0; i < 30 && !(g.s.activeBattle); i++) g.tick(0.5);
          return { ok, near, battle: !!g.s.activeBattle, x: g.s.activeBattle && g.s.activeBattle.x, y: g.s.activeBattle && g.s.activeBattle.y };
        }""")
        await pg.wait_for_timeout(300)
        btxt = await pg.inner_text('#bcSub')
        check('E3 실제 전투 카드 좌표 정상', battle and battle['battle'] and btxt == f"({battle['x']},{battle['y']})", [battle, btxt])
        # 좌표가 없는 전투에서도 undefined를 찍지 않는다
        guard = await pg.evaluate("""() => {
          const b = YJ.state.activeBattle;
          if (!b) return null;
          b.x = undefined; b.y = undefined;
          YJ.ui.updateBattleCard();
          return document.querySelector('#bcSub').textContent;
        }""")
        check('E4 좌표 없는 전투에서 (undefined,undefined) 0', guard is not None and 'undefined' not in guard, guard)
        hero_rar = await pg.evaluate("({sh:document.querySelector('#bcRar').hidden, tx:document.querySelector('#bcRar').textContent})")
        check('E5 전투 카드에 내 영웅 등급 배지', hero_rar['sh'] is False and 'R' in hero_rar['tx'], hero_rar)
        await pg.screenshot(path=os.path.join(OUT, 'v11-battle-390x844.png'))
        # 저장/불러오기 기본
        await pg.evaluate("YJ.game.save(true); YJ.game.load(); YJ.start()"); await pg.wait_for_timeout(200)
        check('E6 저장/불러오기', await pg.evaluate("!!YJ.state && YJ.state.started"))
        # PC 게임 화면
        ctx3 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg3 = await ctx3.new_page()
        await pg3.goto(base, wait_until='networkidle'); await pg3.wait_for_timeout(700)
        await pg3.evaluate("YJ.ui.tutDone(true); YJ.game.newGame(5,'wu',{unit:'bow',hero:'jeongbong'}); YJ.start()")
        await pg3.wait_for_timeout(500)
        check('E7 1280×800 게임 화면 넘침 0', len(await pg3.evaluate('YJ.overflow()')) == 0, await pg3.evaluate('YJ.overflow()'))
        await pg3.screenshot(path=os.path.join(OUT, 'v11-game-1280x800.png'))
        await ctx3.close()

        # ================= G. v10 자동 책략 =================
        await pg.evaluate("YJ.game.newGame(9101,'shu',{unit:'shield',hero:'yohwa'}); YJ.start(); YJ.ui.tutDone(true); YJ.quiet(false)")
        await pg.wait_for_timeout(250)
        g0 = await pg.evaluate("""() => {
          YJ.game.save(true);
          const sv = JSON.parse(localStorage.getItem('yj_save_v1'));
          const el = document.querySelector('#bcAuto');
          return { on: YJ.autoOn(), save: sv.autoStrategy, btn: !!el, lbl: el ? el.textContent : '', pressed: el ? el.getAttribute('aria-pressed') : null };
        }""")
        check('G1 자동 책략 기본 ON · 전투 카드 [자동] 버튼(라벨 자동) · 세이브 포함',
              g0['on'] is True and g0['save'] is True and g0['btn'] and g0['lbl'] == '자동' and g0['pressed'] == 'true', g0)

        fight = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.activeBattle = null;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              if (n.t === 'ruin' && !g.ruinsOpen()) return;
              if (g.eventAt(x + dx, y + dy)) return;
              const sq = g.s.squads.find(q => q.state === 'idle' && !q.march && q.count > 0);
              if (sq && g.canAttack(sq, x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return null;
          const idx = g.s.squads.findIndex(q => q.state === 'idle' && !q.march && q.count > 0);
          g.sendSquad(idx, pick.x, pick.y);
          for (let i = 0; i < 30 && !g.s.activeBattle; i++) g.tick(0.3);
          const b = g.s.activeBattle;
          if (!b) return null;
          b.t = 0.5; b.stratReadyAt = 0;
          const n0 = (b.tl.strategies || []).length;
          g.autoStrategyTick();
          const n1 = (b.tl.strategies || []).length;
          return { x: b.x, y: b.y, t0: 0.5, before: n0, after: n1 };
        }""")
        check('G2 개전 0.8초 이전에는 자동 발동하지 않음', fight and fight['after'] == fight['before'], fight)

        autofire = await pg.evaluate("""() => {
          const g = YJ.game, b = g.s.activeBattle;
          b.t = 1.2; b.stratReadyAt = 0;
          const n0 = (b.tl.strategies || []).length;
          g.autoStrategyTick();
          const st = b.tl.strategies || [];
          return { before: n0, after: st.length, id: st.length ? st[st.length - 1].id : null,
            mine: g.s.strategy, ready: g.canUseStrategy().state,
            log: g.s.log.filter(l => /자동 책략/.test(l.text || '')) .map(l => l.text).slice(-2),
            tlLog: (b.tl.log || []).filter(l => l.strategy).map(l => l.text).slice(-1) };
        }""")
        check('G3 READY가 되면 자동으로 책략 발동 · 로그 남김',
              autofire['after'] == autofire['before'] + 1 and autofire['id'] == autofire['mine'] and any('자동 책략' in x for x in autofire['log']), autofire)
        check('G4 발동 직후엔 쿨타임(READY 아님)', autofire['ready'] in ('cd', 'dead', 'over'), autofire['ready'])

        MK = """() => {
          const g = YJ.game;
          g.s.activeBattle = { id: 'syn', x: 1, y: 1, pSide: 'a', done: false, t: 0, stratReadyAt: 0,
            forces: { a: { unit: 'shield', count: 40, level: 1 }, b: { unit: 'shield', count: 40, level: 1 } },
            tl: { dur: 60, frames: [{ t: 0, ah: 3200, bh: 3200, ar: 0, br: 0 }],
              a: { maxHp: 3200, count: 40, hpPer: 80 }, b: { maxHp: 3200, count: 40, hpPer: 80 },
              log: [], events: [], skills: [], strategies: [] } };
          return g.s.activeBattle;
        }"""

        cooldown = await pg.evaluate("""() => {
          const g = YJ.game;
          const mk = %s; const b = mk();
          b.t = 1.2; b.stratReadyAt = 0;
          g.autoStrategyTick();
          const n1 = (b.tl.strategies || []).length;
          b.tl.frames = [{ t: 0, ah: 3200, bh: 3200, ar: 0, br: 0 }]; b.tl.dur = 60;
          b.t = 5;
          g.autoStrategyTick();
          const mid = (b.tl.strategies || []).length;
          b.t = 12;
          g.autoStrategyTick();
          const after = (b.tl.strategies || []).length;
          return { n1, mid, after, cd: YD.STRATEGY_CD, readyAt: b.stratReadyAt };
        }""" % MK)
        check('G5 쿨타임 중엔 자동 발동 없음 · 끝나면 다시 발동',
              cooldown['n1'] == 1 and cooldown['mid'] == 1 and cooldown['after'] == 2, cooldown)

        waste = await pg.evaluate("""() => {
          const g = YJ.game;
          const mk = %s; const b = mk();
          b.tl.frames = [{ t: 0, ah: 3200, bh: 100, ar: 0, br: 0 }];  // 적 체력 3%% — 거의 끝남
          b.t = 2; b.stratReadyAt = 0;
          const n0 = (b.tl.strategies || []).length;
          g.autoStrategyTick();
          return { n0, after: (b.tl.strategies || []).length, floor: YD.AUTO_STRATEGY.foeFloor };
        }""" % MK)
        check('G6 적이 거의 끝났으면 자동 발동을 아낀다(자폭 방지)', waste['after'] == waste['n0'], waste)

        off = await pg.evaluate("""() => {
          const g = YJ.game;
          g.setAutoStrategy(false);
          const mk = %s; const b = mk();
          b.t = 3; b.stratReadyAt = 0;
          const n0 = (b.tl.strategies || []).length;
          g.autoStrategyTick();
          const n1 = (b.tl.strategies || []).length;
          return { on: YJ.autoOn(), n0, n1, ready: g.canUseStrategy().state };
        }""" % MK)
        check('G7 자동 OFF면 발동하지 않음 (직접 누를 수는 있음)', off['on'] is False and off['n1'] == off['n0'] and off['ready'] == 'ready', off)

        await pg.evaluate("YJ.ui.updateStrategyBtn()")
        await pg.wait_for_timeout(150)
        lbl_off = await pg.evaluate("({txt:document.querySelector('#bcAuto').textContent, cls:document.querySelector('#bcAuto').className})")
        await pg.click('#bcAuto'); await pg.wait_for_timeout(200)
        lbl_on = await pg.evaluate("({txt:document.querySelector('#bcAuto').textContent, cls:document.querySelector('#bcAuto').className, on:YJ.autoOn()})")
        await pg.click('#bcAuto'); await pg.wait_for_timeout(200)
        lbl_off2 = await pg.evaluate("({txt:document.querySelector('#bcAuto').textContent, on:YJ.autoOn()})")
        check('G8 [자동] 버튼 1탭으로 ON/OFF (라벨 자동↔수동)',
              lbl_off['txt'] == '수동' and lbl_on['txt'] == '자동' and lbl_on['on'] is True and lbl_off2['txt'] == '수동' and lbl_off2['on'] is False,
              [lbl_off, lbl_on, lbl_off2])
        await pg.screenshot(path=os.path.join(OUT, 'v11-auto-strategy-390x844.png'))

        persist = await pg.evaluate("""() => {
          const g = YJ.game;
          g.setAutoStrategy(false); g.save(true);
          g.load();
          const off = YJ.autoOn();
          const d = JSON.parse(localStorage.getItem('yj_save_v1'));
          delete d.autoStrategy; localStorage.setItem('yj_save_v1', JSON.stringify(d));
          g.load();
          const legacy = YJ.autoOn();
          g.setAutoStrategy(true); g.save(true);
          return { off, legacy, back: YJ.autoOn() };
        }""")
        check('G9 세이브/로드 유지 · 옛 세이브는 기본 ON', persist['off'] is False and persist['legacy'] is True and persist['back'] is True, persist)

        # ================= H. v10 난이도 완화 =================
        await pg.evaluate("YJ.game.newGame(5150,'wei',{unit:'shield',hero:'janghap'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(250)
        tile_def = await pg.evaluate("""() => {
          const g = YJ.game, s = g.s;
          s.clock = 600; s.aiMarches = [];
          const ai = s.ai[0];
          const own = g.countTiles(ai.id), pw = ai.power;
          let found = null;
          s.tiles.forEach((t, i) => {
            if (found || t.owner !== ai.id || t.t === 'base' || t.t === 'ruin') return;
            const x = i % 21, y = Math.floor(i / 21);
            const d = g.tileDefenseForce(t, x, y);
            if (d.commander) return;
            found = { x, y, lv: t.lv, pw: +pw.toFixed(1), own, count: d.count, level: d.level,
              exp: Math.round(4 + t.lv * 2.2 + Math.min(24, pw * 0.32) + Math.min(24, own * 0.42)),
              old: Math.round(6 + t.lv * 3.2 + Math.min(45, pw * 0.5) + Math.min(55, own * 0.8)),
              expLevel: Math.max(1, Math.min(3, 1 + Math.floor(Math.min(28, pw) / 12))) };
          });
          return found;
        }""")
        check('H1 적 일반 영지 수비 = 4 + lv×2.2 + min(24,pw×0.32) + min(24,영지×0.42)',
              tile_def and tile_def['count'] == tile_def['exp'] and tile_def['level'] == tile_def['expLevel'] and tile_def['level'] <= 3,
              tile_def)
        check('H2 같은 상태의 v9 수비(6+lv×3.2+45+55)보다 얇다', tile_def and tile_def['count'] < tile_def['old'], tile_def)

        ruins = await pg.evaluate("""() => {
          const g = YJ.game, s = g.s;
          s.clock = 900;
          const out = [];
          s.tiles.forEach((t, i) => {
            if (t.t !== 'ruin' || t.owner) return;
            const x = i % 21, y = Math.floor(i / 21);
            const d = g.tileDefenseForce(t, x, y);
            const G = YD.RUIN_GUARD;
            out.push({ x, y, rl: t.rl, count: d.count, level: d.level,
              exp: Math.round((G.base + t.rl * G.perLevel + Math.min(G.timeCap, 900 / G.timeDiv)) * (t.gm || 1)),
              expLevel: Math.min(G.levelCap, G.baseLevel + Math.floor(t.rl / 2)), guardian: !!d.guardian });
          });
          return out;
        }""")
        check('H3 중립 유적 수호군 = 16 + rl×7 + min(24, clock/75) · 레벨 ≤ 4',
              len(ruins) >= 4 and all(r['count'] == r['exp'] and r['level'] == r['expLevel'] and r['guardian'] for r in ruins),
              ruins[:3])
        check('H4 중립 유적 수호군이 v9(30+rl×12+50)보다 얇다', all(r['count'] < 30 + r['rl'] * 12 + 50 for r in ruins), [r['count'] for r in ruins])

        base_def = await pg.evaluate("""() => {
          const g = YJ.game, s = g.s;
          s.clock = 1200; s.aiMarches = [];
          const ai = s.ai.find(a => a.alive);
          const bp = g.baseTile(ai.id);
          const bt = g.tile(bp.x, bp.y);
          const pw = ai.power;
          const foeArmy = s.squads.reduce((a, q) => a + (q.count || 0), 0);
          const d = g.tileDefenseForce(bt, bt.x, bt.y);
          const C = YD.COMMANDER || {};
          const raw = Math.max(52, 20 + Math.min(38, pw * 0.55) + Math.min(45, 1200 / 40) + Math.min(30, foeArmy * 0.2));
          return { pw: +pw.toFixed(1), foeArmy, count: d.count, level: d.level, raw: Math.round(raw),
            expCount: Math.round(raw * (d.commander ? (1 + (C.baseCount || 0)) : 1)),
            expLevel: Math.min(4, Math.max(2, 1 + Math.floor(pw / 14))), commander: !!d.commander };
        }""")
        check('H5 적 본진 수비 = max(52, 20 + min(38,pw×0.55) + min(45,clock/40) + min(30,병력×0.2)) · 레벨 2~4',
              base_def['count'] == base_def['expCount'] and base_def['level'] == base_def['expLevel'] and base_def['level'] <= 4,
              base_def)
        check('H6 적 본진이 v9 최소 130보다 훨씬 얇다(2부대 공성 가능)', base_def['raw'] < 130, base_def)

        ai_forces = await pg.evaluate("""() => {
          const g = YJ.game, s = g.s;
          s.clock = 3600;
          const ai = s.ai.find(a => a.alive);
          ai.power = 240;
          const n = g.aiMarchForce(ai, false), r = g.aiMarchForce(ai, true);
          const low = (() => { s.clock = 0; ai.power = 0; return g.aiMarchForce(ai, false); })();
          return { normal: n.count, relic: r.count, low: low.count,
            cap: YD.AI.marchCountCap, relicCap: YD.AI.relicCap, startPower: YD.AI.startPower,
            base: YD.AI.marchCountBase, mul: YD.AI.marchCountMul };
        }""")
        check('H7 AI 일반 행군 상한 34 · 유적 원정 상한 56',
              ai_forces['normal'] == 34 and ai_forces['relic'] == 56 and ai_forces['cap'] == 34 and ai_forces['relicCap'] == 56, ai_forces)
        check('H8 AI 초반 세팅(시작 세력력 6 · 병력 base 5 · mul 0.30)',
              ai_forces['startPower'] == 6 and ai_forces['base'] == 5 and abs(ai_forces['mul'] - 0.30) < 1e-9, ai_forces)
        check('H9 AI 행군이 3천 명 규모가 아니다(최대 56명)', max(ai_forces['normal'], ai_forces['relic']) <= 56, ai_forces)

        # 30분 5세력 밸런스 (v11은 밸런스 수치를 바꾸지 않았다 — v10 측정값 preview/v10/balance.json을 그대로 본다)
        bal_path = os.path.join(ROOT, 'preview', 'v10', 'balance.json')
        if os.path.exists(bal_path):
            with open(bal_path, encoding='utf-8') as f:
                bal = json.load(f)
            bal = bal.get('summary', bal)
            check('H10 5세력 30분 편차 55% 이내 (v9 78% → v10 32.5~51.6%)', bal.get('spread', 9) <= 0.55 and bal.get('runs', 0) >= 40, {'spread': bal.get('spread'), 'runs': bal.get('runs')})
            rows = bal.get('rows', [])
            check('H11 5세력 모두 30분 1위 경험(플레이 가능)', all(r['rank1_30'] > 0 for r in rows), [(r['name'], r['rank1_30']) for r in rows])
            if rows:
                top = max(r['pts30'] for r in rows); low = min(r['pts30'] for r in rows)
                rest = sorted([r['pts30'] for r in rows])[1:]
                mid_spread = (rest[-1] - rest[0]) / (sum(rest) / len(rest))
                check('H12 최하위 1세력을 뺀 4세력 편차 30% 이내', mid_spread <= 0.30, {'rest_spread': round(mid_spread, 3), 'top': top, 'low': low})
        else:
            check('H10 5세력 30분 편차 30%대(≤40%) · 15판', False, 'balance.json 없음 — scripts/sim_v10_balance.py 먼저 실행')
            check('H11 5세력 모두 30분 1위 경험(플레이 가능)', False, 'balance.json 없음')

        # ================= I. v10 규칙 카드 =================
        await pg.evaluate("YJ.ui.closeModal(true)")
        goal_btn = await pg.evaluate("""() => {
          const b = document.querySelector('#btnGoal');
          const hud = document.querySelector('#hud');
          const menu = document.querySelector('#btnMenu');
          if (!b) return null;
          const rb = b.getBoundingClientRect(), rm = menu.getBoundingClientRect();
          return { txt: b.textContent.trim(), vis: rb.width > 0 && rb.height > 0,
            next: b.previousElementSibling === menu, sameRow: Math.abs(rb.top - rm.top) < 6,
            gap: Math.round(rb.left - rm.right), inHud: hud.contains(b) };
        }""")
        check('I1 상단 HUD 메뉴 바로 옆 [규칙] 버튼(같은 줄)', goal_btn and goal_btn['vis'] and goal_btn['next'] and goal_btn['sameRow'] and goal_btn['inHud'], goal_btn)
        await pg.click('#btnGoal'); await pg.wait_for_timeout(350)
        rules = await pg.evaluate("() => YJ.helpStats()")
        check('I2 규칙 모달 = 4블록 카드', rules and rules['cards'] == 4 and rules['grid'] == 1, rules)
        check('I3 맨 위 승리 조건에 "유적 3개" · "적 본진 전멸"',
              rules and '유적 3개' in rules['win'] and '적 본진' in rules['win'] and rules['win'].index('유적 3개') < 12, rules['win'] if rules else None)
        heads = await pg.evaluate("() => Array.from(document.querySelectorAll('#modal .rule-card .rc-head b')).map(x => x.textContent.trim())")
        check('I4 블록 제목 = 사계절 · 전투 상성 · 알아서 · 영웅/대장간/보물',
              heads == ['사계절 60분', '전투 상성', '알아서 하는 것', '영웅 · 대장간 · 보물'], heads)
        rule_view = await pg.evaluate("""() => {
          const el = document.querySelector('#modal');
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
            overflowX: el.scrollWidth - el.clientWidth, w: Math.round(r.width),
            strict: Array.from(el.querySelectorAll('.rule-card, .rules-win, .rules-grid')).filter(c => c.scrollWidth > c.clientWidth + 1).length };
        }""")
        check('I5 390×844 규칙 모달 화면 안 · 가로 넘침 0',
              rule_view['top'] >= 0 and rule_view['bottom'] <= rule_view['vh'] and rule_view['overflowX'] == 0 and rule_view['strict'] == 0, rule_view)
        check('I6 규칙 모달 열어도 게임 화면 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        await pg.screenshot(path=os.path.join(OUT, 'v11-rules-390x844.png'))
        await pg.evaluate("document.querySelector('#modal .rules-more summary').click()")
        await pg.wait_for_timeout(250)
        more = await pg.evaluate("""() => { const el = document.querySelector('#modal');
          return { li: el.querySelectorAll('.rules-more li').length, overflowX: el.scrollWidth - el.clientWidth }; }""")
        check('I7 접힌 상세(세력 특전·계절·조작) 펼침 · 넘침 0', more['li'] >= 8 and more['overflowX'] == 0, more)
        await pg.screenshot(path=os.path.join(OUT, 'v11-rules-more-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")

        # 튜토리얼 1단계 = 승리 조건
        tut = await pg.evaluate("""() => {
          localStorage.removeItem('yj_tut_v1');
          YJ.ui.tutStart(true);
          const t = document.querySelector('#tutTitle').textContent;
          const w = document.querySelector('#tutText .tut-win');
          const box = document.querySelector('#tutBox').getBoundingClientRect();
          return { title: t, win: w ? w.textContent : '', first: !!(w && w === document.querySelector('#tutText').firstElementChild),
            visible: box.height > 0, txt: document.querySelector('#tutText').textContent };
        }""")
        check('I8 튜토리얼 1단계 첫 줄에 승리 조건(굵게)',
              tut['visible'] and '유적 3개' in tut['win'] and '적 본진' in tut['win'] and tut['first'], tut['win'])
        check('I9 튜토리얼이 규칙 모달에서 다시 열림', '유적' in tut['txt'], tut['txt'][:60])
        await pg.screenshot(path=os.path.join(OUT, 'v11-tutorial-390x844.png'))
        await pg.evaluate("YJ.ui.tutDone(true)")

        # 메뉴의 자동 발동 스위치
        await pg.evaluate("YJ.ui.showMenu()"); await pg.wait_for_timeout(250)
        ma = await pg.evaluate("""() => {
          const b = document.querySelector('#mxAuto');
          const before = YJ.autoOn();
          b.click();
          return { before, after: YJ.autoOn(), label: document.querySelector('#mxAuto') ? true : false };
        }""")
        check('I10 메뉴에서도 자동 발동 1탭 전환', ma['before'] != ma['after'], ma)
        await pg.evaluate("if (YJ.autoOn() !== true) YJ.autoStrategy(true); YJ.ui.closeModal(true)")

        # 1280×800 규칙 모달 2열
        ctx4 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg4 = await ctx4.new_page()
        await pg4.goto(base, wait_until='networkidle'); await pg4.wait_for_timeout(700)
        await pg4.evaluate("YJ.game.newGame(31,'wu',{unit:'bow',hero:'jeongbong'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg4.wait_for_timeout(300)
        await pg4.click('#btnGoal'); await pg4.wait_for_timeout(350)
        wide = await pg4.evaluate("""() => {
          const g = document.querySelector('#modal .rules-grid');
          const cs = getComputedStyle(g);
          const el = document.querySelector('#modal'); const r = el.getBoundingClientRect();
          return { cols: cs.gridTemplateColumns.split(' ').length, w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom),
            vh: innerHeight, overflowX: el.scrollWidth - el.clientWidth, cards: document.querySelectorAll('#modal .rule-card').length };
        }""")
        check('I11 1280×800 규칙 카드 2열 · 화면 안 · 넘침 0',
              wide['cols'] == 2 and wide['cards'] == 4 and wide['top'] >= 0 and wide['bottom'] <= wide['vh'] and wide['overflowX'] == 0, wide)
        await pg4.screenshot(path=os.path.join(OUT, 'v11-rules-1280x800.png'))
        await ctx4.close()

        # ================= J. v10 병력 표기 =================
        await pg.evaluate("YJ.game.newGame(8080,'dong',{unit:'spear',hero:'hwaxiong2'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(300)
        tile_txt = await pg.evaluate("""() => {
          const g = YJ.game;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return null;
          YJ.select(pick.x, pick.y);
          YJ.ui.updateTileCard();
          const pw = document.querySelector('#tilePower');
          const df = document.querySelector('#tileDef');
          return { txt: pw.textContent.replace(/\\s+/g, ' ').trim(), def: df.textContent.replace(/\\s+/g, ' ').trim(),
            mine: g.s.squads[0].count, foe: YJ.defenseAt(pick.x, pick.y).count };
        }""")
        check('J1 타일 카드에 "병력 n명 : m명"이 전투력보다 먼저',
              tile_txt and '병력' in tile_txt['txt'] and '명' in tile_txt['txt'] and '전투력' in tile_txt['txt']
              and tile_txt['txt'].find('병력') < tile_txt['txt'].find('전투력')
              and (str(tile_txt['mine']) + '명') in tile_txt['txt'] and (str(tile_txt['foe']) + '명') in tile_txt['txt'], tile_txt)
        check('J2 타일 수비 표기에도 명 단위', tile_txt and '명' in tile_txt['def'], tile_txt['def'] if tile_txt else None)
        await pg.screenshot(path=os.path.join(OUT, 'v11-tile-card-390x844.png'))

        battle_hp = await pg.evaluate("""() => {
          const g = YJ.game;
          const sq = g.s.squads[0];
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              if (n.t === 'ruin' && !g.ruinsOpen()) return;
              if (g.canAttack(sq, x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return null;
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 30 && !g.s.activeBattle; i++) g.tick(0.3);
          const b = g.s.activeBattle;
          if (!b) return null;
          b.t = Math.min(1.5, b.tl.dur);
          YJ.ui.openBattleCard();
          YJ.ui.updateBattleCard();
          const a = document.querySelector('#bcAHp').textContent, bb = document.querySelector('#bcBHp').textContent;
          const slash = (b.tl.log || []).filter(l => / \\/ /.test(l.text)).length;
          const soldierLog = (b.tl.log || []).filter(l => /명/.test(l.text)).length;
          return { a, b: bb, slash, soldierLog, countA: b.tl.a.count, countB: b.tl.b.count };
        }""")
        check('J3 전투 카드 병력이 "n명" (HP 합계 숫자 아님)',
              battle_hp and battle_hp['a'].endswith('명') and battle_hp['b'].endswith('명')
              and int(battle_hp['a'].replace('명', '')) <= battle_hp['countA'] and int(battle_hp['b'].replace('명', '')) <= battle_hp['countB'], battle_hp)
        check('J4 전투 로그에 HP "/" 표기 없이 병력 명 표기', battle_hp and battle_hp['slash'] == 0 and battle_hp['soldierLog'] > 0, battle_hp)
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'v11-battle-390x844.png'))

        # ================= M. v11 전투 팝업 간소화 =================
        await pg.evaluate("YJ.game.newGame(7707,'shu',{unit:'shield',hero:'yohwa'}); YJ.start(); YJ.ui.tutDone(true); YJ.quiet(true); YJ.state.squads[0].count=220; YJ.state.squads[0].hp=null")
        await pg.wait_for_timeout(300)
        # 검증용 헬퍼 — 매번 같은 조건에서 전투를 시작한다
        await pg.evaluate("""() => {
          window.__V11 = {
            reset() {
              const g = YJ.game;
              g.s.paused = false;
              g.s.activeBattle = null;
              g.s.clock = 100;
              const sq = g.s.squads[0];
              sq.state = 'idle'; sq.march = null; sq.count = 220; sq.hp = null; sq.auto = false;
              document.querySelector('#battleCard').hidden = true;
              document.querySelector('#battleMiniBar').hidden = true;
              YJ.ui.battleOpenId = null; YJ.ui.battleDismissId = null;
              YJ.ui.sel = null;
              const tc = document.querySelector('#tileCard'); if (tc) tc.hidden = true;
            },
            to(x, y) {
              const g = YJ.game, sq = g.s.squads[0];
              sq.x = x; sq.y = y; sq.state = 'idle'; sq.march = null;
            },
            adjacent(x, y) {
              const g = YJ.game;
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const n = g.tile(x+dx, y+dy);
                if (n && !g.isBlocked(n)) return { x: x+dx, y: y+dy };
              }
              return null;
            },
            neutralNearBase() {
              const g = YJ.game, base = g.baseTile('p');
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
                const n = g.tile(base.x+dx, base.y+dy);
                if (!n || g.isBlocked(n)) continue;
                if (n.owner === 'p' || n.owner) continue;
                if (n.t === 'ruin' || n.t === 'base') continue;
                if (g.eventAt(base.x+dx, base.y+dy)) continue;
                return { x: base.x+dx, y: base.y+dy, from: { x: base.x, y: base.y } };
              }
              return null;
            },
            step(max) {
              const g = YJ.game;
              for (let i = 0; i < (max || 90) && !g.s.activeBattle; i++) g.tick(0.25);
              YJ.ui.updateBattleCard();
              const b = g.s.activeBattle;
              if (!b) return null;
              return { id: b.id, kind: b.kind, tile: b.tile.t, quiet: g.isQuietBattle(b),
                important: g.battleIsImportant(b),
                card: !document.querySelector('#battleCard').hidden,
                mini: !document.querySelector('#battleMiniBar').hidden,
                miniTxt: document.querySelector('#battleMiniBar').textContent.replace(/\\s+/g, ' ').trim() };
            }
          };
        }""")

        m1 = await pg.evaluate("""() => {
          YJ.game.save(true);
          const sv = JSON.parse(localStorage.getItem('yj_save_v1'));
          YJ.ui.showMenu();
          const el = document.querySelector('#mxQuiet');
          const out = { on: YJ.quietOn(), save: sv.quietBattle, menu: !!el,
            menuOn: el ? el.classList.contains('on') : null,
            menuTxt: el ? el.textContent.replace(/\\s+/g, ' ').trim() : '' };
          YJ.ui.closeModal(true);
          return out;
        }""")
        check('M1 간소화 기본 ON · 세이브 포함 · ☰ 메뉴에 스위치 ON',
              m1['on'] is True and m1['save'] is True and m1['menu'] and m1['menuOn'] is True and '간소화' in m1['menuTxt'], m1)

        # 다른 탭(부대)을 연 채로 일반 영지 교전 → 팝업 없이 미니 배지
        await pg.evaluate("YJ.openTab('army')")
        await pg.wait_for_timeout(200)
        m2 = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          const t = window.__V11.neutralNearBase();
          if (!t) return null;
          window.__V11.to(t.from.x, t.from.y);
          g.sendSquad(0, t.x, t.y);
          return Object.assign(window.__V11.step(), { tab: YJ.ui.tab });
        }""")
        check('M2 일반 영지 교전 — 큰 전투 카드 자동 노출 0 · 미니 배지 노출 · 다른 탭에서도 동작',
              m2 and m2['quiet'] is True and m2['card'] is False and m2['mini'] is True
              and '교전' in m2['miniTxt'] and '부대' in m2['miniTxt'] and '보기' in m2['miniTxt'] and m2['tab'] == 'army', m2)
        await pg.evaluate("YJ.closeDrawer()")
        await pg.wait_for_timeout(420)

        geom = await pg.evaluate("""() => {
          const el = document.querySelector('#battleMiniBar');
          const r = el.getBoundingClientRect();
          return { hidden: el.hidden, x: Math.round(r.x), right: Math.round(r.right), y: Math.round(r.y), w: Math.round(r.width),
            vw: innerWidth, vh: innerHeight,
            hp: [document.querySelector('#bmbMine').style.width, document.querySelector('#bmbFoe').style.width],
            overflow: YJ.overflow().length };
        }""")
        check('M3 미니 배지가 390×844 화면 안 · HP 바 2줄 · 넘침 0',
              geom['hidden'] is False and geom['x'] >= 0 and geom['right'] <= geom['vw'] and geom['y'] >= 0
              and geom['w'] > 90 and len(geom['hp']) == 2 and all(str(x).endswith('%') for x in geom['hp']) and geom['overflow'] == 0, geom)
        await pg.screenshot(path=os.path.join(OUT, 'v11-quiet-battle-390x844.png'))

        # 지도 위 미니 연출(칼 교차·HP 바·데미지 숫자) — 새 교전을 열고 바로 그린다
        fx = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              if (n.t === 'ruin' || n.t === 'base') return;
              if (g.eventAt(x + dx, y + dy)) return;
              pick = { x: x + dx, y: y + dy, from: { x, y } };
            });
          });
          if (!pick) return null;
          window.__V11.to(pick.from.x, pick.from.y);
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 60 && !g.s.activeBattle; i++) g.tick(0.2);
          const b = g.s.activeBattle;
          if (!b) return null;
          const t0 = b.t;
          for (let i = 0; i < 24 && !b.done && b.t < b.tl.dur - 0.2; i++) { b.t += 0.2; YJ.ui.draw(); }
          const nums = YJ.ui.fx.filter(f => f.k === 'text' && /^-\\d+$/.test(f.text));
          return { moved: +(b.t - t0).toFixed(2), nums: nums.length, sample: nums.length ? nums[0].text : '',
            card: !document.querySelector('#battleCard').hidden, mini: !document.querySelector('#battleMiniBar').hidden };
        }""")
        check('M4 지도 위 교전 타일에 데미지 숫자 연출(팝업 없이)',
              fx and fx['moved'] > 0 and fx['nums'] >= 1 and fx['sample'].startswith('-')
              and fx['card'] is False and fx['mini'] is True, fx)

        # 미니 배지 탭 → 큰 전투 카드
        m5 = await pg.evaluate("""() => {
          const b = YJ.state.activeBattle;
          document.querySelector('#battleMiniBar').click();
          return { card: !document.querySelector('#battleCard').hidden,
            mini: !document.querySelector('#battleMiniBar').hidden,
            opened: YJ.ui.battleOpenId === b.id,
            title: document.querySelector('#bcTitle').textContent };
        }""")
        check('M5 미니 배지 탭 → 전투 카드가 열린다', m5['card'] is True and m5['mini'] is False and m5['opened'] is True, m5)

        m6 = await pg.evaluate("""() => {
          document.querySelector('#bcClose').click();
          YJ.ui.updateBattleCard();
          return { card: !document.querySelector('#battleCard').hidden, mini: !document.querySelector('#battleMiniBar').hidden };
        }""")
        check('M6 전투 카드 ✕로 치우면 미니 배지가 다시 뜬다', m6['card'] is False and m6['mini'] is True, m6)

        # 팝업 없이 끝난 전투도 점령·자동 책략이 정상 처리
        m7 = await pg.evaluate("""() => {
          const g = YJ.game, b = g.s.activeBattle;
          const x = b.x, y = b.y;
          for (let i = 0; i < 160 && !b.done; i++) g.tick(0.2);
          YJ.ui.updateBattleCard();
          return { done: b.done, owner: g.tile(x, y).owner,
            strats: (b.tl.strategies || []).length,
            autoLog: g.s.log.some(l => /자동 책략/.test(l.text || '')),
            mini: !document.querySelector('#battleMiniBar').hidden,
            txt: document.querySelector('#battleMiniBar').textContent.replace(/\\s+/g, ' ').trim() };
        }""")
        check('M7 팝업 없이도 승패·점령 처리 (승리 시 그 타일이 내 영지)', m7['done'] is True and m7['owner'] == 'p', m7)
        check('M8 끝난 교전은 미니 배지에 승리 결과를 잠깐 보여 준다', m7['mini'] is True and '승리' in m7['txt'], m7['txt'])

        # 팝업이 닫힌 채로도 자동 책략이 발동하는지 — 적 영지와 오래 싸우는 전투
        m7b = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          const sq = g.s.squads[0]; sq.count = 26; sq.hp = null;
          let foe = null;
          g.s.tiles.forEach((t, i) => {
            if (foe || !t.owner || t.owner === 'p') return;
            if (t.t === 'base' || t.t === 'ruin') return;
            const x = i % 21, y = Math.floor(i / 21);
            const pos = window.__V11.adjacent(x, y);
            if (pos && !g.eventAt(pos.x, pos.y)) foe = { x, y };
          });
          if (!foe) return null;
          const pos = window.__V11.adjacent(foe.x, foe.y);
          window.__V11.to(pos.x, pos.y);
          const ok = g.sendSquad(0, foe.x, foe.y);
          for (let i = 0; i < 90 && !g.s.activeBattle; i++) g.tick(0.2);
          const b = g.s.activeBattle;
          if (!b) return { send: ok, none: 1 };
          for (let i = 0; i < 80 && (b.tl.strategies || []).length === 0 && !b.done; i++) g.tick(0.2);
          YJ.ui.updateBattleCard();
          return { send: ok, quiet: g.isQuietBattle(b), strats: (b.tl.strategies || []).length,
            autoLog: g.s.log.some(l => /자동 책략/.test(l.text || '')),
            card: !document.querySelector('#battleCard').hidden,
            mini: !document.querySelector('#battleMiniBar').hidden, t: +(b.t || 0).toFixed(1) };
        }""")
        check('M8b 팝업이 닫힌 채로도 자동 책략·전투 재생이 정상 (미니 배지만)',
              m7b and m7b.get('quiet') is True and m7b['strats'] >= 1 and m7b['autoLog'] is True
              and m7b['card'] is False and m7b['mini'] is True, m7b)
        # 진행 중인 교전을 배지로 열어 구경 → 다시 배지로
        m8c = await pg.evaluate("""() => {
          const b = YJ.state.activeBattle;
          if (!b) return null;
          document.querySelector('#battleMiniBar').click();
          return { id: b.id, done: !!b.done, t: +(b.t || 0).toFixed(1), dur: +b.tl.dur.toFixed(1),
            card: !document.querySelector('#battleCard').hidden, mini: !document.querySelector('#battleMiniBar').hidden,
            title: document.querySelector('#bcTitle').textContent };
        }""")
        check('M8c 진행 중 교전을 배지로 열어 구경(카드 표시 · 배지 숨김)', m8c and m8c['card'] is True and m8c['mini'] is False, m8c)
        await pg.wait_for_timeout(150)
        await pg.screenshot(path=os.path.join(OUT, 'v11-battle-mini-open-390x844.png'))
        m8d = await pg.evaluate("""() => {
          document.querySelector('#bcClose').click();
          YJ.ui.updateBattleCard();
          return { card: !document.querySelector('#battleCard').hidden, mini: !document.querySelector('#battleMiniBar').hidden };
        }""")
        check('M8d 카드를 ✕로 닫으면 배지가 다시 뜬다', m8d['card'] is False and m8d['mini'] is True, m8d)

        # 유적 · 적 본진 · 내 본진 방어는 자동 팝업
        m9 = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          g.s.clock = 1900;                      // 가을 — 유적 개방
          let ru = null;
          g.s.tiles.forEach((t, i) => { if (!ru && t.t === 'ruin') ru = { x: i % 21, y: Math.floor(i / 21) }; });
          const pos = window.__V11.adjacent(ru.x, ru.y);
          window.__V11.to(pos.x, pos.y);
          const ok = g.sendSquad(0, ru.x, ru.y);
          const r = ok ? window.__V11.step() : null;
          return r ? Object.assign(r, { send: ok }) : { send: ok, none: 1 };
        }""")
        check('M9 유적 교전은 자동으로 큰 전투 카드', m9 and m9.get('tile') == 'ruin' and m9['important'] is True and m9['quiet'] is False
              and m9['card'] is True and m9['mini'] is False, m9)
        await pg.screenshot(path=os.path.join(OUT, 'v11-ruin-popup-390x844.png'))

        m10 = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          const ai = g.s.ai.find(a => a.alive);
          const bp = g.baseTile(ai.id);
          const pos = window.__V11.adjacent(bp.x, bp.y);
          window.__V11.to(pos.x, pos.y);
          const ok = g.sendSquad(0, bp.x, bp.y);
          const r = ok ? window.__V11.step() : null;
          return r ? Object.assign(r, { send: ok }) : { send: ok, none: 1 };
        }""")
        check('M10 적 본진 공성전은 자동으로 큰 전투 카드', m10 and m10.get('tile') == 'base' and m10['quiet'] is False and m10['card'] is True and m10['mini'] is False, m10)

        m11 = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          const base = g.baseTile('p');
          YJ.forceAiMarch(base.x, base.y);
          g.s.aiMarches = g.s.aiMarches.filter(m => m.to.x === base.x && m.to.y === base.y);
          for (let i = 0; i < 120 && !g.s.activeBattle; i++) g.tick(0.25);
          YJ.ui.updateBattleCard();
          const b = g.s.activeBattle;
          return b ? { kind: b.kind, tile: b.tile.t, pSide: b.pSide, quiet: g.isQuietBattle(b),
            card: !document.querySelector('#battleCard').hidden, mini: !document.querySelector('#battleMiniBar').hidden } : { none: 1 };
        }""")
        check('M11 내 본진 방어전도 자동으로 큰 전투 카드', m11 and m11.get('kind') == 'ai' and m11['tile'] == 'base'
              and m11['quiet'] is False and m11['card'] is True and m11['mini'] is False, m11)

        m12 = await pg.evaluate("""() => {
          const g = YJ.game;
          const cases = {
            plain: { kind: 'player', tile: { t: 'plain' }, def: {} },
            ruin: { kind: 'player', tile: { t: 'ruin' }, def: {} },
            base: { kind: 'player', tile: { t: 'base' }, def: {} },
            event: { kind: 'event', tile: { t: 'plain' }, def: {} },
            commander: { kind: 'player', tile: { t: 'plain' }, def: { commander: 'zhangliao' } },
          };
          const imp = {}, quiet = {};
          Object.keys(cases).forEach(k => { imp[k] = g.battleIsImportant(cases[k]); quiet[k] = g.isQuietBattle(cases[k]); });
          return { imp, quiet, on: YJ.quietOn() };
        }""")
        check('M12 중요 전투 분류 — 일반=간소화 / 유적·본진·이벤트·지휘관=자동 팝업',
              m12['imp'] == {'plain': False, 'ruin': True, 'base': True, 'event': True, 'commander': True}
              and m12['quiet']['plain'] is True and all(m12['quiet'][k] is False for k in ('ruin', 'base', 'event', 'commander')), m12)

        # 간소화 OFF → 항상 큰 팝업 · 메뉴 1탭 · 세이브/로드
        m13 = await pg.evaluate("""() => {
          const g = YJ.game; YJ.quiet(false); window.__V11.reset();
          const t = window.__V11.neutralNearBase();
          if (!t) return null;
          window.__V11.to(t.from.x, t.from.y);
          g.sendSquad(0, t.x, t.y);
          return window.__V11.step();
        }""")
        check('M13 간소화 OFF면 일반 교전도 큰 전투 카드로', m13 and m13['quiet'] is False and m13['card'] is True and m13['mini'] is False, m13)

        await pg.evaluate("YJ.ui.showMenu()")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'v11-menu-quiet-390x844.png'))
        await pg.click('#mxQuiet'); await pg.wait_for_timeout(250)
        m14 = await pg.evaluate("""() => {
          const el = document.querySelector('#mxQuiet');
          YJ.game.save(true);
          return { on: YJ.quietOn(), menuOn: el ? el.classList.contains('on') : null,
            save: JSON.parse(localStorage.getItem('yj_save_v1')).quietBattle };
        }""")
        check('M14 ☰ 메뉴 스위치 1탭으로 간소화 ON/OFF · 세이브 반영', m14['on'] is True and m14['menuOn'] is True and m14['save'] is True, m14)
        await pg.evaluate("YJ.ui.closeModal(true)")

        m15 = await pg.evaluate("""() => {
          const g = YJ.game;
          YJ.quiet(false); g.save(true); g.load(); const off = YJ.quietOn();
          YJ.quiet(true); g.save(true); g.load(); const on = YJ.quietOn();
          const fresh = (g.newGame(12,'wu'), YJ.start(), g.s.quietBattle);
          return { off, on, fresh };
        }""")
        check('M15 세이브/로드에 간소화 상태 유지 · 새 게임은 기본 ON', m15['off'] is False and m15['on'] is True and m15['fresh'] is True, m15)

        # 자동 진격 부대가 일으킨 교전도 팝업 없음
        m16 = await pg.evaluate("""() => {
          const g = YJ.game; window.__V11.reset();
          const sq = g.s.squads[0];
          sq.auto = true;
          for (let i = 0; i < 80 && !g.s.activeBattle; i++) { g.autoTick(4); g.tick(0.25); }
          YJ.ui.updateBattleCard();
          const b = g.s.activeBattle;
          return b ? { auto: !!sq.auto, quiet: g.isQuietBattle(b), card: !document.querySelector('#battleCard').hidden,
            mini: !document.querySelector('#battleMiniBar').hidden } : { auto: !!sq.auto, none: 1 };
        }""")
        check('M16 자동 진격 부대가 일으킨 일반 교전도 팝업 없이 미니 배지', m16 and m16.get('quiet') is True
              and m16['card'] is False and m16['mini'] is True, m16)

        # ================= K. UI / PWA =================
        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v=')),
          rarityCss: ['rar-rare', 'rar-sr', 'rar-legend'].every(c => Array.from(document.styleSheets).some(ss => { try { return Array.from(ss.cssRules).some(r => (r.selectorText || '').includes('.' + c)); } catch (e) { return false; } }))
        })""")
        check('K1 PWA 캐시 yj-v11 · 스크립트 ?v=11', pwa['cache'] == 'yj-v11' and len(pwa['scripts']) >= 6 and all('?v=11' in x for x in pwa['scripts']), pwa)
        check('K2 R/SR/LR 배지 CSS 로드', pwa['rarityCss'], pwa['rarityCss'])
        of = await pg.evaluate('YJ.overflow()')
        check('K3 390×844 게임 넘침 0', len(of) == 0, of)
        check('K4 콘솔 에러 0', len(logs) == 0, logs[:4])
        check('K5 HTTP 4xx/5xx 0', len(http_errs) == 0, http_errs[:4])

        await b.close()
    httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print('\n' + '=' * 60)
    print(f'v11 CHECK {passed}/{total} PASS')
    with open(os.path.join(OUT, 'check.json'), 'w', encoding='utf-8') as f:
        json.dump([{'name': n, 'ok': ok, 'detail': str(d)[:400]} for n, ok, d in results], f, ensure_ascii=False, indent=1)
    if passed < total:
        for n, ok, d in results:
            if not ok:
                print('FAILED:', n, '—', str(d)[:300])
        sys.exit(1)

if __name__ == '__main__':
    asyncio.run(main())
