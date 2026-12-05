#!/usr/bin/env python3
"""미리보기용 장면 캡처 — 성장한 영지, 전투, 영웅/보물/대장간 패널, 확대 지도."""
import asyncio, functools, http.server, os, socketserver, threading
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v1')
async def main():
    os.makedirs(OUT, exist_ok=True)
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', 0), h); port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=2)
        await pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='networkidle')
        await pg.screenshot(path=OUT + '/title-844x390.png')
        await pg.click('#btnNew'); await pg.wait_for_timeout(600)
        await pg.evaluate("YJ.give({food:6000,wood:6000,iron:4000,scroll:2000})")
        await pg.evaluate("YJ.speed(3)")
        # 영지 확장 (동쪽으로 12칸)
        for i in range(18):
            t = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
              let best=null;
              for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.owner==='p')continue;
                if(!g.canAttack(s,x,y).ok) continue;
                if(t.t==='ruin'&&!g.ruinsOpen()) continue;
                if(g.tilePower(x,y) > g.squadPower(s)*0.85) continue;
                const sc = t.lv*3 + (t.t!=='plain'?3:0) - Math.abs(x-9)*0.3;
                if(!best||sc>best.sc) best={x,y,sc};}
              return best;}""")
            if not t: break
            await pg.evaluate(f"YJ.send(0,{t['x']},{t['y']});")
            await pg.evaluate("YJ.skip(6)")
            await pg.evaluate("()=>{const g=YJ.game, s=g.activeSquad(); if(s.count < g.squadMax()) g.addSoldiers(g.s.squads.indexOf(s));}")
        # 성장
        await pg.evaluate("YJ.upgrade('capital'); YJ.skip(15); YJ.upgrade('capital'); YJ.skip(20)")
        await pg.evaluate("YJ.upgrade('barracks'); YJ.skip(15); YJ.upgrade('barracks'); YJ.skip(20); YJ.upgrade('barracks'); YJ.skip(25); YJ.upgrade('barracks'); YJ.skip(30)")
        await pg.evaluate("YJ.game.recruitSquad('bow')")
        await pg.evaluate("YJ.game.recruitHero(); YJ.game.recruitHero(); YJ.game.recruitHero()")
        await pg.evaluate("()=>{const hs=YJ.state.heroesOwned; hs.forEach((h,i)=>YJ.assign(i,h));}")
        await pg.evaluate("YJ.game.selectedSquad=0; YJ.craft('weapon'); YJ.craft('armor')")
        await pg.evaluate("YJ.game.selectedSquad=0; YJ.explore(); YJ.explore(); YJ.explore()")
        await pg.evaluate("YJ.treasure('chitu')")
        # 요새 2개
        await pg.evaluate("""()=>{const g=YJ.game;let n=0;for(let y=0;y<21&&n<2;y++)for(let x=0;x<21&&n<2;x++){
          const t=g.tile(x,y); if(t.owner==='p'&&t.t!=='base'&&t.t!=='ruin'){ if(g.buildFortress(x,y)) n++; }}}""")
        # 가을로: 유적 점령
        await pg.evaluate("YJ.state.clock = 1850; YJ.game._seasonIdx = 1;")
        await pg.evaluate("YJ.skip(30)")
        for i in range(6):
            t = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
              for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.t!=='ruin'||t.owner==='p')continue;
                if(g.canAttack(s,x,y).ok) return {x,y};}
              // 유적 방향으로 한 칸
              let best=null;
              for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.owner==='p')continue;
                if(!g.canAttack(s,x,y).ok)continue;
                const sc=-(Math.abs(x-10)+Math.abs(y-10))+t.lv;
                if(!best||sc>best.sc)best={x,y,sc};}
              return best;}""")
            if not t: break
            await pg.evaluate(f"YJ.send(0,{t['x']},{t['y']});")
            await pg.evaluate("YJ.skip(6)")
            await pg.evaluate("()=>{const g=YJ.game, s=g.activeSquad(); if(s.count < g.squadMax()) g.addSoldiers(g.s.squads.indexOf(s));}")
        await pg.evaluate("""()=>{const g=YJ.game;const r=g.s.tiles.findIndex(t=>t.t==='ruin'&&t.owner==='p');
          if(r>=0){const x=r%21,y=Math.floor(r/21); g.upgradeRuin(x,y);} }""")
        await pg.evaluate("YJ.skip(20)")
        await pg.evaluate("YJUI.cam.zoom=1; YJUI.cam.cx=10.5; YJUI.cam.cy=10.5")
        # 깔끔한 전투 장면: 약한 타일 하나 공격
        await pg.evaluate("YJ.speed(1)")
        t2 = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
          for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.owner==='p')continue;
            if(!g.canAttack(s,x,y).ok) continue;
            if(g.tilePower(x,y) < g.squadPower(s)*0.5) return {x,y};}
          return null;}""")
        if t2:
            await pg.evaluate(f"YJ.send(0,{t2['x']},{t2['y']});")
            for _ in range(60):
                await pg.wait_for_timeout(150)
                if await pg.is_visible('#battleCard'): break
            await pg.wait_for_timeout(2200)
            await pg.screenshot(path=OUT + '/battle-844x390.png')
            for _ in range(80):
                await pg.wait_for_timeout(150)
                if '승리' in (await pg.inner_text('#bcTitle')): break
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + '/game-844x390.png')
        else:
            await pg.screenshot(path=OUT + '/game-844x390.png')
        await pg.evaluate("YJ.speed(3)")
        # 부대 탭
        await pg.click('.tab[data-tab="army"]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + '/panel-army-844x390.png')
        # 영웅 탭 + 상세
        await pg.click('.tab[data-tab="hero"]'); await pg.wait_for_timeout(200)
        await pg.evaluate("YJUI.heroSel = YJ.state.heroesOwned[0]; YJUI.renderPanel();")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT + '/panel-hero-844x390.png')
        # 보물 탭
        await pg.click('.tab[data-tab="treasure"]'); await pg.wait_for_timeout(250)
        await pg.screenshot(path=OUT + '/panel-treasure-844x390.png')
        # 대장간
        await pg.click('.tab[data-tab="smithy"]'); await pg.wait_for_timeout(250)
        await pg.screenshot(path=OUT + '/panel-smithy-844x390.png')
        # 확대 지도 + 전투 장면
        await pg.evaluate("YJUI.tab='domestic'; YJUI.renderPanel(); YJUI.cam.zoom=2; YJUI.cam.cx=10; YJUI.cam.cy=10;")
        await pg.wait_for_timeout(300)
        t = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();
          for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y); if(t.owner==='p')continue;
            if(g.canAttack(s,x,y).ok) return {x,y};} return null}""")
        if t:
            await pg.evaluate(f"YJ.send(0,{t['x']},{t['y']}); YJ.skip(4.2)")
            await pg.wait_for_timeout(400)
        await pg.screenshot(path=OUT + '/zoom-battle-844x390.png')
        await pg.evaluate("YJUI.cam.zoom=1; YJUI.cam.cx=10.5; YJUI.cam.cy=10.5")
        # 정지 화면
        await pg.evaluate("YJ.pause(true)"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + '/paused-844x390.png')
        await pg.evaluate("YJ.pause(false)")
        print('state', await pg.evaluate("({tiles:YJ.counts(), clock:Math.round(YJ.state.clock), squads:YJ.state.squads.length, heroes:YJ.state.heroesOwned.length, gear:Object.keys(YJ.state.squads[0].gear||{}), treasures:YJ.state.treasuresOwned, errs:window.__YJ_ERRS.length})"))
        await b.close()
    httpd.shutdown()
asyncio.run(main())
