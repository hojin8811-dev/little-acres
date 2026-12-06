#!/usr/bin/env python3
"""라이브 배포 검증 v2.0 — https://hojin8811-dev.github.io/little-acres/?v=20

지도 위 실시간 전장 · 전투 팝업 0 · 영토 확장 · 3택1 카드 · 20분 사계절
390×844 + 1280×800
"""
import asyncio, os, sys, time
from playwright.async_api import async_playwright

BASE = 'https://hojin8811-dev.github.io/little-acres/'
URL = BASE + '?v=20&b=' + str(int(time.time()))
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v20')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.makedirs(OUT, exist_ok=True)

results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)


async def make(browser, w, h, dpr, errors, http):
    pg = await browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=dpr)
    pg.on('console', lambda m: errors.append(('console', m.text)) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(('pageerror', str(e))))
    pg.on('response', lambda r: http.append((r.status, r.url)) if r.status >= 400 else None)
    pg.on('requestfailed', lambda r: http.append(('failed', r.url)))
    return pg


async def start(pg):
    await pg.evaluate("try{localStorage.clear()}catch(e){}")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(1400)
    await pg.evaluate("YJ20.U.startGame({faction:'shu',unit:'shield',hero:'gwanheung'})")
    await pg.wait_for_timeout(500)
    await pg.evaluate("document.getElementById('stOk').click(); YJ20.E.setAuto(false); YJ20.E.s.speed=1")


async def main():
    errors, http = [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--no-sandbox'])
        pg = await make(browser, 390, 844, 2, errors, http)
        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1800)
        check('L1 라이브 200 · v2.0 로드', bool(resp and resp.status == 200) and 'v2.0' in await pg.content())
        check('L2 타이틀 세력 5 · 병종 4 · 장수 8',
              await pg.locator('.t-fac').count() == 5 and await pg.locator('.t-unit').count() == 4 and await pg.locator('.t-hero').count() == 8)
        await pg.screenshot(path=f'{OUT}/live-v20-390-title.png')
        keys = await pg.evaluate("caches.keys().catch(()=>[])")
        check('L3 SW 캐시 yj-v20', 'yj-v20' in keys, keys)

        await start(pg)
        base = await pg.evaluate("""() => { const s=YJ20.E.s; return {
          castles:s.castles.length, mine:s.squads.filter(q=>q.side==='p').length, total:s.squads.length,
          popup:document.querySelectorAll('#battleCard,.bc-field').length } }""")
        check('L4 19성 · 아군 2부대 · 팝업 0', base['castles'] == 19 and base['mine'] == 2 and base['popup'] == 0, base)
        await pg.screenshot(path=f'{OUT}/live-v20-390-start.png')

        # 부대 탭 → 성 탭
        pos = await pg.evaluate("""() => { const s=YJ20.E.s; const q=s.squads.find(x=>x.side==='p');
          const p=YJ20.R.worldToScreen(q.x,q.y); const c=YW.BY_ID['yangyang']; const cp=YJ20.R.worldToScreen(c.x,c.y);
          return {q:{x:p.x,y:p.y}, c:{x:cp.x,y:cp.y}, x0:q.x} }""")
        await pg.mouse.click(pos['q']['x'], pos['q']['y']); await pg.wait_for_timeout(250)
        sel = await pg.evaluate("YJ20.E.s.selected")
        await pg.mouse.click(pos['c']['x'], pos['c']['y']); await pg.wait_for_timeout(600)
        mv = await pg.evaluate("(()=>{const q=YJ20.E.s.squads.find(x=>x.side==='p');return {st:q.state,dest:q.dest}})()")
        check('L5 부대 탭 → 성 탭 즉시 출진', sel is not None and mv['st'] in ('move', 'fight', 'siege'), mv)

        # 야전
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s; const q=s.squads.find(x=>x.side==='p');
          const d=s.castles.find(c=>c.owner==='p'); const def=YW.BY_ID[d.id];
          q.x=def.x; q.y=def.y+70; q.state='idle'; q.path=[]; q.dest=null; q.count=q.max=30;
          const en=E.addSquad('wei','wei','cavalry','zhangliao',22,{x:q.x+55,y:q.y});
          en.state='move'; en.path=[{x:q.x,y:q.y,castle:null}];
          YJ20.R.centerOn(q.x,q.y,1.3); }""")
        await pg.wait_for_timeout(1200)
        bt = await pg.evaluate("""() => { const s=YJ20.E.s; return {fight:s.squads.some(q=>q.state==='fight'),
          fx:s.fx.map(f=>f.type), popup:document.querySelectorAll('#battleCard').length} }""")
        check('L6 지도 위 실시간 야전', bt['fight'] and bt['popup'] == 0, bt['fight'])
        check('L7 지도 위 전투 연출', any(t in bt['fx'] for t in ('arrow', 'slash', 'dmg', 'duelHit')), bt['fx'][:5])
        await pg.screenshot(path=f'{OUT}/live-v20-390-battle.png')

        # 호령
        await pg.click('#btnHorn'); await pg.wait_for_timeout(250)
        horn = await pg.evaluate("({t:YJ20.E.s.hornT, cd:YJ20.E.s.hornCd})")
        check('L8 군주 호령·쿨타임', horn['t'] > 4 and horn['cd'] > 30, horn)
        await pg.screenshot(path=f'{OUT}/live-v20-390-horn.png')

        # 공성 → 함락 → 영토 → 카드
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s;
          s.season=2; s.clock=610; s.duel=null; s.squads = s.squads.filter(q=>q.side==='p');
          s.squads.forEach(q=>{q.state='idle';q.foe=null;q.path=[];q.dest=null;q.count=q.max;});
          const c=E.castleState('heochang'); c.wall=9; c.gar=2; c.owner=null;
          const q=s.squads[0]; q.state='siege'; q.dest='heochang'; q.foe=null; q.path=[];
          q.x=YW.BY_ID['heochang'].x+70; q.y=YW.BY_ID['heochang'].y;
          YJ20.R.centerOn(q.x-20,q.y,1.25); window.__t0=YJ20.R.field.counts.p||0; }""")
        await pg.wait_for_timeout(2300)
        cap = await pg.evaluate("""() => { const s=YJ20.E.s; return {
          owner:YJ20.E.castleState('heochang').owner, terr:YJ20.R.field.counts.p||0,
          card:!!s.cardOffer, modal:!document.getElementById('cardModal').hidden,
          n:document.querySelectorAll('.cm-card').length } }""")
        check('L9 공성→함락', cap['owner'] == 'p')
        check('L10 세력 색 영토 확장', cap['terr'] > await pg.evaluate("window.__t0"), (await pg.evaluate("window.__t0"), cap['terr']))
        check('L11 거점 함락 3택1 카드', cap['modal'] and cap['n'] == 3, (cap['card'], cap['n']))
        await pg.screenshot(path=f'{OUT}/live-v20-390-capture.png')
        if cap['modal']:
            await pg.click('.cm-card'); await pg.wait_for_timeout(300)

        # 계절 전환
        await pg.evaluate("YJ20.E.s.clock=299.7; YJ20.E.s.season=0")
        await pg.wait_for_timeout(800)
        sea = await pg.evaluate("({s:YJ20.E.s.season, fx:!document.getElementById('seasonFx').hidden})")
        check('L12 계절 전환 배너', sea['s'] == 1 and sea['fx'], sea)
        await pg.screenshot(path=f'{OUT}/live-v20-390-season.png')
        await pg.wait_for_timeout(2200)
        card = await pg.evaluate("({card:!!YJ20.E.s.cardOffer, modal:!document.getElementById('cardModal').hidden})")
        check('L13 계절 전환 카드', card['card'] and card['modal'], card)
        if card['modal']:
            await pg.screenshot(path=f'{OUT}/live-v20-390-card.png')
            await pg.click('.cm-card'); await pg.wait_for_timeout(300)

        # 세이브/로드
        await pg.evaluate("YJ20.E.save()")
        before = await pg.evaluate("""() => { const s=YJ20.E.s; return {own:s.castles.filter(c=>c.owner==='p').length, cards:s.cards.length,
          terr:YJ20.R.field.counts.p||0} }""")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(1200)
        has = await pg.is_visible('#btnContinue')
        await pg.click('#btnContinue'); await pg.wait_for_timeout(700)
        after = await pg.evaluate("""() => { const s=YJ20.E.s; return {own:s.castles.filter(c=>c.owner==='p').length, cards:s.cards.length,
          terr:YJ20.R.field.counts.p||0} }""")
        check('L14 세이브/로드 복원', has and before['own'] == after['own'] and before['cards'] == after['cards'], (before, after))

        # 1280
        errs2, http2 = [], []
        pg2 = await make(browser, 1280, 800, 1, errs2, http2)
        await pg2.goto(URL, wait_until='networkidle'); await pg2.wait_for_timeout(1000)
        await start(pg2)
        await pg2.wait_for_timeout(500)
        lay = await pg2.evaluate("""() => ({sw:document.documentElement.scrollWidth, iw:innerWidth, sh:document.documentElement.scrollHeight, ih:innerHeight,
          bar:document.getElementById('squadBar').getBoundingClientRect().toJSON()})""")
        check('L15 1280 넘침 0', lay['sw'] <= 1280 and lay['sh'] <= 800 and lay['bar']['bottom'] <= 800.5, lay)
        await pg2.screenshot(path=f'{OUT}/live-v20-1280-game.png')
        await pg2.close()

        check('L16 콘솔/HTTP 에러 0', len(errors) == 0 and len(http) == 0 and len(errs2) == 0 and len(http2) == 0,
              (errors[:3], http[:3], errs2[:3], http2[:3]))
        await browser.close()

    total = len(results); passed = sum(1 for _, ok, _ in results if ok)
    print('\n===== v20_live: %d/%d PASS =====' % (passed, total))
    for name, ok, detail in results:
        if not ok:
            print('FAIL', name, detail)
    sys.exit(0 if passed == total else 1)


asyncio.run(main())
