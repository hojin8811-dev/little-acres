#!/usr/bin/env python3
"""라이브 배포 검증 v9 — https://hojin8811-dev.github.io/little-acres/?v=9

세력별 영웅 24명(120명) · R8 시작 · SR/LR 모집 · 부대 자동 진격 AI · 전투 좌표 방어 · 390×844/1280×800
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=9'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v9')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)


async def main():
    os.makedirs(OUT, exist_ok=True)
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        logs, fails = [], []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1600)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')

        data = await pg.evaluate("""() => {
          const facs = YD.FACTIONS.map(f => (f.bonus && f.bonus.id) || f.id);
          const per = {};
          facs.forEach(k => { per[k] = [YD.heroesOf(k).length, YD.heroesOf(k, 'rare').length, YD.heroesOf(k, 'sr').length, YD.heroesOf(k, 'legend').length]; });
          return { total: YD.HEROES.length, per, noPortrait: YD.HEROES.filter(h => !h.portrait).length,
            badges: YD.HEROES.filter(h => String(h.portrait).startsWith('data:')).length,
            labels: [YD.rarityLabel('rare'), YD.rarityLabel('sr'), YD.rarityLabel('legend')] };
        }""")
        check('L2 라이브 영웅 120명 · 5세력×24 · R8/SR10/LR6',
              data['total'] == 120 and all(v == [24, 8, 10, 6] for v in data['per'].values()),
              data['per'])
        check('L3 초상화 120/120 (빈 값 0) · SVG 배지 96', data['noPortrait'] == 0 and data['badges'] == 96, data)
        check('L4 등급 라벨 R/SR/LR', data['labels'] == ['R', 'SR', 'LR'], data['labels'])

        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v='))
        })""")
        check('L5 라이브 캐시 yj-v9 · 스크립트 ?v=9',
              pwa['cache'] == 'yj-v9' and len(pwa['scripts']) >= 6 and all('?v=9' in x for x in pwa['scripts']), pwa)

        cards = await pg.evaluate("Array.from(document.querySelectorAll('#titleLords [data-fac]')).map(x=>x.dataset.fac)")
        cands = await pg.evaluate("YJ.ui.startHeroCandidates('p').map(h=>h.name+':'+h.rarity)")
        check('L6 타이틀 5세력 · 촉 시작 후보 레어 8명',
              cards == ['p', 'wei', 'wu', 'dong', 'yuan'] and len(cands) == 8 and all(c.endswith(':rare') for c in cands), cands)
        check('L7 타이틀 넘침 0 · 레어 8인 문구',
              len(await pg.evaluate('YJ.overflow()')) == 0 and '레어 8인 중 1인' in await pg.inner_text('#titleLoadSummary'))
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-title-390x844.png'))

        # 실제 탭으로 위 세력 → 두 번째 레어 선택 → 시작
        box = await pg.locator('[data-fac="wei"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await pg.wait_for_timeout(300)
        wc = await pg.evaluate("YJ.ui.startHeroCandidates('wei').map(h=>h.id)")
        hbox = await pg.locator(f'#titleHeroes [data-hero-pick="{wc[1]}"]').bounding_box()
        await pg.mouse.click(hbox['x'] + hbox['width'] / 2, hbox['y'] + hbox['height'] / 2)
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-title-pick-390x844.png'))
        await pg.click('#btnNew'); await pg.wait_for_timeout(900)
        if await pg.is_visible('#modalWrap'):
            await pg.evaluate("YJ.ui.closeModal(true)")
        await pg.evaluate("YJ.start(); YJ.ui.tutDone(true)"); await pg.wait_for_timeout(500)
        st = await pg.evaluate("({fac:YJ.state.player.faction, hero:YJ.state.squads[0].hero, rar:YD.heroById(YJ.state.squads[0].hero).rarity, hfac:YD.heroById(YJ.state.squads[0].hero).faction, pool:YJ.state.heroPool.length, auto:YJ.state.squads[0].auto})")
        check('L8 고른 위 레어 영웅으로 시작 · 1부대 수동 · 풀 16',
              st['fac'] == '위' and st['rar'] == 'rare' and st['hfac'] == 'wei' and st['pool'] == 16 and st['auto'] is False, st)
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-game-390x844.png'))

        # 영웅 탭 · 24명 · 세력 칩
        await pg.evaluate("YJ.openTab('hero')"); await pg.wait_for_timeout(500)
        tab = await pg.evaluate("({tiles:document.querySelectorAll('#tabBody .hero-tile').length, chips:document.querySelectorAll('#tabBody .hf').length, rar:Array.from(document.querySelectorAll('#tabBody .hero-tile .rar')).map(x=>x.textContent).filter((v,i,a)=>a.indexOf(v)===i)})")
        check('L9 영웅 탭 24명 · 세력 칩 5 · R/SR/LR 배지', tab['tiles'] == 24 and tab['chips'] == 5 and len([r for r in tab['rar'] if r in ('R', 'SR', 'LR')]) >= 2, tab)
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-hero-390x844.png'))

        # 모집 4회 (라이브) + 연출
        pulls = await pg.evaluate("""() => {
          YJ.state.res.scroll = 9999; YJ.state.res.food = 99999;
          const out = [];
          for (let i = 0; i < 4; i++) { const h = YJ.recruitHero(); out.push(h ? [h.name, h.rarity, h.faction] : null); }
          return out;
        }""")
        check('L10 모집 4회 모두 SR/LR · 위 세력', all(x and x[1] in ('sr', 'legend') and x[2] == 'wei' for x in pulls), pulls)
        await pg.evaluate("YJ.openTab('hero')"); await pg.wait_for_timeout(300)
        await pg.click('#btnRecruitHero'); await pg.wait_for_timeout(600)
        grade = await pg.evaluate("document.querySelector('.hero-reveal .hr-grade') ? document.querySelector('.hero-reveal .hr-grade').textContent : ''")
        check('L11 모집 연출 모달(등급 표시)', ('SR' in grade or 'LR' in grade), grade)
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-gacha-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")

        # 자동 진격: 2부대 모집 → 자동 · 출진
        auto = await pg.evaluate("""() => {
          YJ.state.buildings.barracks.lv = 3;
          YJ.state.res.food = 99999; YJ.state.res.wood = 99999;
          YJ.game.recruitSquad('spear');
          const before = YJ.autoInfo();
          YJ.game.s.activeBattle = null;
          YJ.state.squads[1].state = 'idle'; YJ.state.squads[1].march = null;
          YJ.game.tick(3.4);
          return { before, after: YJ.autoInfo(), chips: document.querySelectorAll('#squadBar .sq-auto').length };
        }""")
        await pg.wait_for_timeout(500)
        chips = await pg.evaluate("document.querySelectorAll('#squadBar .sq-auto').length")
        check('L12 새 2부대 자동 기본 · 3.2초 안에 출진',
              auto['before'][1]['auto'] is True and auto['after'][1]['state'] == 'march' and chips == 2, {**auto, 'chips_after_hud': chips})
        await pg.screenshot(path=os.path.join(OUT, 'live-v9-auto-390x844.png'))

        # 자동 부대가 도착해 전투가 열릴 때까지
        for _ in range(12):
            if await pg.evaluate("!!YJ.state.activeBattle"):
                break
            await pg.evaluate("YJ.game.tick(1)")
            await pg.wait_for_timeout(300)
        # 전투 좌표 방어
        guard = await pg.evaluate("""() => {
          const b = YJ.state.activeBattle;
          if (!b) return 'nobattle';
          b.x = undefined; b.y = undefined;
          YJ.ui.updateBattleCard();
          return document.querySelector('#bcSub').textContent;
        }""")
        check('L13 좌표 없는 전투에서 (undefined,undefined) 0', guard != 'nobattle' and 'undefined' not in guard, guard)

        check('L14 390×844 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        check('L15 콘솔 에러 0', len(logs) == 0, logs[:4])
        check('L16 HTTP 4xx/5xx 0', len(fails) == 0, fails[:4])

        # PC 1280×800
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg2 = await ctx2.new_page()
        await pg2.goto(URL, wait_until='networkidle'); await pg2.wait_for_timeout(800)
        await pg2.evaluate("YJ.game.newGame(5,'wu',{unit:'bow',hero:'jeongbong'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg2.wait_for_timeout(600)
        check('L17 1280×800 게임 넘침 0', len(await pg2.evaluate('YJ.overflow()')) == 0, await pg2.evaluate('YJ.overflow()'))
        await pg2.screenshot(path=os.path.join(OUT, 'live-v9-game-1280x800.png'))
        await ctx2.close()

        await b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print('\n' + '=' * 60)
    print(f'v9 LIVE {passed}/{total} PASS')
    if passed < total:
        for n, ok, d in results:
            if not ok:
                print('FAILED:', n, '—', str(d)[:300])
        sys.exit(1)

if __name__ == '__main__':
    asyncio.run(main())
