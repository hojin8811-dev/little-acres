#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v9 — Playwright 검증 (로컬 빌드)

검증 항목
  A. 데이터 — 5세력 × 24명 = 120명 · 세력마다 R8/SR10/LR6 · 초상화 120/120 · id 중복 0
  B. 타이틀 — 세력 선택 시 그 세력 레어 8명이 시작 후보 · 선택이 1부대에 반영 · 넘침 0
  C. 모집(가챠) — SR/LR만 등장 · SR 75%/LR 25% · 같은 세력 16명 풀 우선 · 중복 0
     · 16명을 다 모으면 다른 세력 풀 · 등급 배지(R/SR/LR) · 모집 연출
  D. 부대 자동 진격 — 1부대 수동/2부대 이후 자동 · [부대] 카드·맵 칩 1탭 토글 · 세이브 유지
     · 이길 만한 인접 땅만 · 본진/고레벨 유적 제외 · 병력 4명 미만·식량 부족 시 대기
     · 적 행군이 오면 우선 수비 주둔
  E. 회귀 — 전투 카드 좌표 undefined 0 · 5세력 시작 · 저장/불러오기 · 도감 120
  F. UI — 390×844 · 1280×800 · 넘침 0 · 콘솔/HTTP 에러 0 · PWA yj-v9 · ?v=9
출력: preview/v9/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v9')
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
    base = f'http://127.0.0.1:{port}/index.html?v=9'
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-title-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-title-pick-390x844.png'))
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
        await pg2.screenshot(path=os.path.join(OUT, 'v9-title-1280x800.png'))
        await ctx2.close()

        # ================= C. 모집(가챠) =================
        await pg.evaluate("YJ.openTab('hero')"); await pg.wait_for_timeout(400)
        tabs = await pg.evaluate("({tiles:document.querySelectorAll('#tabBody .hero-tile').length, chips:document.querySelectorAll('#tabBody .hf').length, rar:[...new Set(Array.from(document.querySelectorAll('#tabBody .hero-tile .rar')).map(x=>x.textContent))], head:document.querySelector('#tabBody .card-desc').textContent})")
        check('C1 영웅 탭 = 내 세력 24명 · 세력 칩 5', tabs['tiles'] == 24 and tabs['chips'] == 5, tabs['tiles'])
        check('C2 R 배지 · SR/LR 확률 문구', 'R' in tabs['rar'] and 'SR' in tabs['head'] and 'LR' in tabs['head'], tabs['rar'])
        await pg.screenshot(path=os.path.join(OUT, 'v9-hero-tab-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-gacha-reveal-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-codex-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-auto-chip-390x844.png'))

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
        await pg.evaluate("YJ.game.newGame(4321,'wei',{unit:'cavalry',hero:'bangdeok'}); YJ.start(); YJ.ui.tutDone(true)")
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
        await pg.screenshot(path=os.path.join(OUT, 'v9-battle-390x844.png'))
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
        await pg3.screenshot(path=os.path.join(OUT, 'v9-game-1280x800.png'))
        await ctx3.close()

        # ================= F. UI / PWA =================
        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v=')),
          rarityCss: ['rar-rare', 'rar-sr', 'rar-legend'].every(c => Array.from(document.styleSheets).some(ss => { try { return Array.from(ss.cssRules).some(r => (r.selectorText || '').includes('.' + c)); } catch (e) { return false; } }))
        })""")
        check('F1 PWA 캐시 yj-v9 · 스크립트 ?v=9', pwa['cache'] == 'yj-v9' and len(pwa['scripts']) >= 6 and all('?v=9' in x for x in pwa['scripts']), pwa)
        check('F2 R/SR/LR 배지 CSS 로드', pwa['rarityCss'], pwa['rarityCss'])
        of = await pg.evaluate('YJ.overflow()')
        check('F3 390×844 게임 넘침 0', len(of) == 0, of)
        check('F4 콘솔 에러 0', len(logs) == 0, logs[:4])
        check('F5 HTTP 4xx/5xx 0', len(http_errs) == 0, http_errs[:4])

        await b.close()
    httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print('\n' + '=' * 60)
    print(f'v9 CHECK {passed}/{total} PASS')
    with open(os.path.join(OUT, 'check.json'), 'w', encoding='utf-8') as f:
        json.dump([{'name': n, 'ok': ok, 'detail': str(d)[:400]} for n, ok, d in results], f, ensure_ascii=False, indent=1)
    if passed < total:
        for n, ok, d in results:
            if not ok:
                print('FAILED:', n, '—', str(d)[:300])
        sys.exit(1)

if __name__ == '__main__':
    asyncio.run(main())
