#!/usr/bin/env python3
"""라이브 배포 검증 — https://hojin8811-dev.github.io/little-acres/
로드 · 에셋 200 · 콘솔 에러 0 · 실제 플레이(점령/배속) · PWA · 뒤로가기 가드 · 스크린샷
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v1')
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
        b = await p.chromium.launch(env=env, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2)
        pg = await ctx.new_page()
        logs, fails = [], []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1500)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')
        check('L2 타이틀 표시', await pg.is_visible('#scrTitle') and await pg.is_visible('#btnNew'))
        await pg.screenshot(path=os.path.join(OUT, 'live-title-844x390.png'))

        heroes = await pg.evaluate("""async () => { const out=[];
          for (const h of YD.HEROES) out.push(await new Promise(r=>{const i=new Image();i.onload=()=>r([h.id,i.naturalWidth]);i.onerror=()=>r([h.id,0]);i.src=h.portrait;}));
          return out; }""")
        bad = [h for h in heroes if not h[1]]
        check('L3 영웅 초상화 12종 로드', len(bad) == 0, f'{len(heroes)}종 실패 {bad}')

        # 플레이
        await pg.click('#btnNew')
        await pg.wait_for_timeout(900)
        await pg.click('.spd[data-speed="3"]')
        await pg.wait_for_timeout(300)
        t = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
          for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y);if(t.owner==='p')continue;if(g.canAttack(s,x,y).ok)return{x,y};}return null}""")
        pt = await pg.evaluate("""(t)=>{const p=YJ.tileScreen(t.x,t.y);const r=document.querySelector('#map').getBoundingClientRect();return {x:r.left+p.x,y:r.top+p.y}}""", t)
        await pg.mouse.click(pt['x'], pt['y'])
        await pg.wait_for_timeout(300)
        check('L4 타일 카드/출진 버튼', await pg.is_visible('#tileCard') and await pg.is_enabled('#btnSend'))
        await pg.click('#btnSend')
        battle = False
        for _ in range(140):
            await pg.wait_for_timeout(100)
            if not battle and await pg.is_visible('#battleCard'):
                battle = True
                await pg.screenshot(path=os.path.join(OUT, 'live-battle-844x390.png'))
            if await pg.evaluate("(t)=>YJ.tileOwner(t.x,t.y)", t) == 'p': break
        check('L5 교전 연출/점령', battle and await pg.evaluate("(t)=>YJ.tileOwner(t.x,t.y)", t) == 'p')

        # 패널 탭 순회
        tabs_ok = True
        for tab in ('domestic', 'army', 'hero', 'treasure', 'smithy'):
            await pg.click(f'.tab[data-tab="{tab}"]')
            await pg.wait_for_timeout(150)
            tabs_ok = tabs_ok and await pg.is_visible('#tabBody')
        check('L6 패널 5탭 동작', tabs_ok)
        await pg.click('.tab[data-tab="army"]')
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'live-game-844x390.png'))

        # PWA
        pwa = await pg.evaluate("""async () => {
          const m = await fetch('manifest.webmanifest').then(r=>r.json()).catch(()=>null);
          const st = {}; if (m) for (const i of m.icons) st[i.src] = (await fetch(i.src)).status;
          return {name: m && m.name, icons: st, theme: document.querySelector('meta[name=theme-color]')?.content,
                  apple: document.querySelector('link[rel=apple-touch-icon]')?.href, sw: (await navigator.serviceWorker.getRegistration()) ? 1 : 0};
        }""")
        check('L7 manifest 이름/아이콘 200', pwa['name'] == '삼국지-꼬마영지전' and all(v == 200 for v in pwa['icons'].values()) and len(pwa['icons']) >= 4, pwa['icons'])
        check('L8 서비스워커 등록', pwa['sw'] == 1)

        # 뒤로가기 가드
        before = pg.url
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(600)
        g = await pg.evaluate("({hits:(window.__YJ_GUARD||{}).hits, st:history.state, url:location.href})")
        check('L9 뒤로가기 이탈 방지', g['url'] == before and g['st'] and g['st'].get('yj') == 'guard', g)

        # 저장/이어하기 (라이브)
        await pg.evaluate("YJ.save()")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(900)
        check('L10 이어하기 버튼', await pg.is_visible('#btnContinue'))
        await pg.click('#btnContinue')
        await pg.wait_for_timeout(1000)
        check('L11 이어하기 진입', await pg.is_visible('#scrGame') and await pg.evaluate("YJ.state.clock") > 0)

        # 레이아웃/에러
        ov = await pg.evaluate("YJ.overflow()")
        check('L12 844×390 넘침 없음', len(ov) == 0, json.dumps(ov[:3], ensure_ascii=False))
        errs = await pg.evaluate("window.__YJ_ERRS")
        check('L13 페이지 에러 0', len(errs) == 0, errs[:3])
        check('L14 4xx/5xx 0', len(fails) == 0, fails[:4])
        check('L15 콘솔 에러 0', len([l for l in logs if l.startswith('error') or l.startswith('PAGEERROR')]) == 0, logs[:3])

        # 세로 화면
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(500)
        ov2 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'live-game-390x844.png'))
        check('L16 390×844 넘침 없음', len(ov2) == 0, json.dumps(ov2[:3], ensure_ascii=False))
        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== LIVE {ok}/{len(results)} PASS ===')
    return 0 if ok == len(results) else 1

sys.exit(asyncio.run(main()))
