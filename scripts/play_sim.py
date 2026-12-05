#!/usr/bin/env python3
"""빠른 플레이 시뮬레이션 — 점령/병영/요새/유적 증축/겨울 페널티 확인 + 스크린샷."""
import asyncio, functools, http.server, os, socketserver, threading, sys
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = '/workspace/tmp-art'
async def main():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', 0), h); port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=2)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        await pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='networkidle')
        await pg.click('#btnNew'); await pg.wait_for_timeout(500)
        await pg.evaluate("YJ.give({food:4000,wood:4000,iron:3000,scroll:1500})")
        await pg.evaluate("YJ.speed(3)")

        async def cap(x, y):
            await pg.evaluate(f"YJ.send(0,{x},{y})")
            await pg.evaluate("YJ.skip(8)")

        # 인접 점령 6회
        for i in range(6):
            t = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
              for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.owner==='p')continue;
              if(g.canAttack(s,x,y).ok && t.lv<=2) return {x,y};} return null}""")
            if not t: break
            await cap(t['x'], t['y'])
        print('tiles', await pg.evaluate("YJ.counts()"))
        print('battleLog', await pg.evaluate("YJ.state.log.filter(l=>l.cls==='win').length"), 'wins')

        # 병영/대장간 업그레이드 + 부대
        await pg.evaluate("YJ.upgrade('barracks'); YJ.skip(20)")
        await pg.evaluate("YJ.upgrade('barracks'); YJ.skip(25)")
        await pg.evaluate("YJ.game.recruitSquad('bow')")
        await pg.evaluate("YJ.game.recruitHero()")
        await pg.evaluate("()=>{const h=YJ.state.heroesOwned[0]; YJ.assign(0,h);}")
        await pg.evaluate("YJ.craft('weapon'); YJ.craft('armor')")
        print('squads', await pg.evaluate("YJ.state.squads.map(s=>[s.unit,s.count,s.level,s.hero])"))
        print('gear', await pg.evaluate("JSON.stringify(YJ.state.squads[0].gear)"))
        await pg.screenshot(path=OUT + '/play1.png')

        # 요새 건설 (내 땅)
        fort = await pg.evaluate("""()=>{const g=YJ.game; for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y);
          if(t.owner==='p'&&t.t!=='base'&&t.t!=='ruin'){ const ok=g.buildFortress(x,y); if(ok) return {x,y}; }} return null}""")
        print('fort', fort, await pg.evaluate("YJ.state.forts"))

        # 가을로 이동 후 유적 점령
        await pg.evaluate("YJ.skip(1900)")
        print('season', await pg.evaluate("YJ.game.season().name"), await pg.evaluate("YJ.game.ruinsOpen()"), 'over', await pg.evaluate('YJ.state.over'))
        ruin = await pg.evaluate("""()=>{const g=YJ.game; for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y);
          if(t.t==='ruin'&&t.owner!=='p'&&g.canAttack(g.activeSquad(),x,y).ok) return {x,y};} return null}""")
        print('ruin attackable', ruin)
        if ruin:
            await pg.evaluate(f"YJ.send(0,{ruin['x']},{ruin['y']});")
        await pg.evaluate("YJ.skip(30)")
        print('ruins owned', await pg.evaluate("YJ.state.tiles.filter(t=>t.t==='ruin'&&t.owner==='p').map(t=>t.rl)"))
        await pg.screenshot(path=OUT + '/play2.png')

        # 겨울 페널티
        await pg.evaluate("YJ.skip(900)")
        print('season', await pg.evaluate("YJ.game.season().name"))
        print('prod', await pg.evaluate("JSON.stringify(YJ.game.production())"))
        print('treasures', await pg.evaluate("YJ.state.treasuresOwned"))
        print('error', errs[:5], await pg.evaluate("window.__YJ_ERRS"))
        await pg.screenshot(path=OUT + '/play3.png')
        await b.close()
    httpd.shutdown()
asyncio.run(main())
