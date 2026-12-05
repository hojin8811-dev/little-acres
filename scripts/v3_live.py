#!/usr/bin/env python3
"""라이브 배포 검증 v3 — https://hojin8811-dev.github.io/little-acres/?v=3
로드 · v3 자산(병종 스프라이트) · 도트 지형/국경/행군 · 미니 전장 · 컷인 · UI 프레임 · PWA · 스크린샷
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=3'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v3')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)

FIELD_PROBE = """() => {
  const c = document.querySelector('#bcField');
  if (!c || !c.width) return null;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let nz = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 0) nz++;
  return { w: c.width, h: c.height, nz };
}"""

async def main():
    os.makedirs(OUT, exist_ok=True)
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        logs, fails = [], []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1500)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')
        check('L2 v3 스크립트 로드', await pg.evaluate("!!(window.YJMeta && window.YJSfx && window.YJBattle && YD.EVENTS.length >= 4)"))
        check('L3 타이틀 + 공적 상점/도감', await pg.is_visible('#scrTitle') and await pg.is_visible('#btnShop') and await pg.is_visible('#btnCodex'))
        await pg.screenshot(path=os.path.join(OUT, 'live-title-390x844.png'))

        await pg.click('#btnNew')
        await pg.wait_for_timeout(800)
        await pg.evaluate("YJ.give({food:3000,wood:3000,iron:3000,scroll:3000})")
        await pg.evaluate("()=>{YJ.state.heroesOwned=['zhugeliang'];YJ.state.squads[0].hero='zhugeliang';YJ.game.emit('change');}")
        await pg.click('.spd[data-speed="3"]')
        t = await pg.evaluate("""() => { const g = YJ.game, s = g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue; if(g.canAttack(s,x,y).ok) return {x,y}; } return null; }""")
        pt = await pg.evaluate("""(t) => { const p = YJ.tileScreen(t.x, t.y); const r = document.querySelector('#map').getBoundingClientRect();
            return {x: r.left + p.x, y: r.top + p.y}; }""", t)
        await pg.mouse.click(pt['x'], pt['y'])
        await pg.wait_for_timeout(300)
        check('L4 타일 카드/출진', await pg.is_visible('#tileCard') and await pg.is_enabled('#btnSend'))
        await pg.click('#btnSend')
        battle = None
        for _ in range(120):
            await pg.wait_for_timeout(120)
            battle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,done:b.done,t:b.t}:null})()")
            if battle and not battle['done']: break
        fld = await pg.evaluate(FIELD_PROBE)
        check('L5 도트 미니 전장 렌더', bool(fld) and fld['nz'] > 400, fld)
        await pg.screenshot(path=os.path.join(OUT, 'live-battle-390x844.png'))
        muted = await pg.inner_text('#btnSound')
        await pg.click('#btnSound')
        muted2 = await pg.evaluate("YJSfx.isMuted()")
        await pg.click('#btnSound')
        check('L6 효과음 토글', muted == '🔊' and muted2 is True, f'{muted} → muted={muted2}')

        # AI 경보
        home = await pg.evaluate("(()=>{const i=YJ.state.tiles.findIndex(t=>t.t==='base'&&t.owner==='p');return {x:i%21,y:Math.floor(i/21)}})()")
        m = await pg.evaluate("(t)=>YJ.forceAiMarch(t.x,t.y)", home)
        await pg.wait_for_timeout(500)
        check('L7 AI 행군 + 경보 배너', bool(m) and await pg.is_visible('#alarmBanner') and '군세' in (await pg.inner_text('#alarmText')))
        await pg.screenshot(path=os.path.join(OUT, 'live-alarm-390x844.png'))
        res = None
        for _ in range(120):
            await pg.wait_for_timeout(200)
            res = await pg.evaluate("({m:YJ.aiMarches().length, owner:YJ.tileOwner(%d,%d), log:YJ.state.log.slice(-2).map(l=>l.text)})" % (home['x'], home['y']))
            if res['m'] == 0: break
        check('L8 AI 행군 결산', res and res['m'] == 0, res)

        # 돌발 이벤트
        ev = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y);
            if(t.owner==='p' || g.eventAt(x,y) || !g.canAttack(s,x,y).ok) continue; return g.spawnEvent('relic', x, y); } return null; }""")
        check('L9 돌발 이벤트 생성', bool(ev) and await pg.evaluate("YJ.events().length") >= 1, ev)
        await pg.evaluate("(e)=>YJ.select(e.x,e.y)", ev)
        await pg.wait_for_timeout(250)
        check('L10 이벤트 타일 카드', await pg.is_visible('#tileEvent') and '고대 유적' in (await pg.inner_text('#tileEvent')))
        await pg.screenshot(path=os.path.join(OUT, 'live-event-390x844.png'))

        # 공적/도감 (디버그 지급 후 상점/도감 열기)
        await pg.evaluate("YJ.win('ruins3')")
        await pg.wait_for_timeout(600)
        over = await pg.evaluate("YJ.state.over")
        check('L11 승리 → 공적 지급', bool(over) and over['win'] and over['merit']['total'] > 0, over and over['merit']['total'])
        check('L12 공적 저장', await pg.evaluate("YJ.meta().merits") > 0)
        await pg.evaluate("YJUI.closeModal(); YJUI.showShop()")
        await pg.wait_for_timeout(300)
        check('L13 공적 상점', '공적 상점' in (await pg.inner_text('#modal')))
        await pg.screenshot(path=os.path.join(OUT, 'live-shop-390x844.png'))
        await pg.evaluate("YJUI.showCodex()")
        await pg.wait_for_timeout(300)
        check('L14 삼국지 도감', '삼국지 도감' in (await pg.inner_text('#modal')))
        await pg.screenshot(path=os.path.join(OUT, 'live-codex-390x844.png'))
        await pg.evaluate("YJUI.closeModal()")

        # ===== v3 비주얼 =====
        art = await pg.evaluate("YJUI.unitArtReady ? YJUI.unitArtReady() : []")
        check('L20 병종 스프라이트 8종 200', len(art) == 4 and all(a[1] and a[2] == 256 for a in art), art)
        await pg.evaluate("YJ.newGame(4242); YJUI.startGame();")
        await pg.wait_for_timeout(900)
        tc = await pg.evaluate("YJUI.terrainCount()")
        cols = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const d=x.getImageData(0,0,c.width,c.height).data; const s=new Set();
          for(let i=0;i<d.length;i+=28){ if(d[i+3]<20) continue; s.add((d[i]>>3)+','+(d[i+1]>>3)+','+(d[i+2]>>3)); } return s.size; }""")
        check('L21 도트 지형 캐시 + 색 다양성', tc >= 18 and cols >= 120, f'{tc}종 · {cols}색')
        await pg.screenshot(path=os.path.join(OUT, 'live-map-390x844.png'))
        season = await pg.evaluate("({s:document.body.dataset.season, gold:getComputedStyle(document.documentElement).getPropertyValue('--gold').trim(), bg:getComputedStyle(document.querySelector('#panel')).backgroundImage})")
        check('L22 v3 UI 프레임/계절 스킨', season['s'] in ('spring','summer','autumn','winter') and season['gold'] == '#e8c86a' and 'gradient' in season['bg'], season['s'])
        cut = await pg.evaluate("""() => { YJUI.cutin('guanyu', '청룡언월도', '#ffe6a2');
          const el = document.querySelector('#skillCutin');
          return { shown: !el.hidden, src: document.querySelector('#scPortrait').getAttribute('src') }; }""")
        await pg.wait_for_timeout(240)
        await pg.screenshot(path=os.path.join(OUT, 'live-cutin-390x844.png'))
        check('L23 영웅 스킬 컷인', cut['shown'] and 'portraits/guanyu' in cut['src'], cut)
        await pg.evaluate("()=>{const el=document.querySelector('#skillCutin'); el.hidden=true; el.classList.remove('show');}")
        ver = await pg.evaluate("""async () => { const sw = await fetch('sw.js').then(r=>r.text());
          const srcs = Array.from(document.querySelectorAll('script[src]')).map(s=>s.getAttribute('src'));
          return { cache: /yj-v3/.test(sw), v3: srcs.every(s=>/\\?v=3$/.test(s)) }; }""")
        check('L24 라이브 v3 캐시/버전', ver['cache'] and ver['v3'], ver)

        # ===== v4 세로 타이틀 · 튜토리얼 · PC 세로 프레임 =====
        await pg.evaluate("localStorage.removeItem('yj_tut_v1')")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(1200)
        ttl = await pg.evaluate("""() => {
          const box = el => { const r = el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; };
          const art = box(document.querySelector('.title-art'));
          const btns = box(document.querySelector('.title-btns'));
          const lords = box(document.querySelector('.title-lords'));
          const hit = (a,b) => !(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y);
          const sub = document.querySelector('.title-sub');
          const nb = document.querySelector('#btnNew').getBoundingClientRect();
          return { overlap: hit(art,btns) || hit(art,lords), subLines: sub.getClientRects().length,
                   lords: document.querySelectorAll('.title-lords .tl').length,
                   newOk: nb.width > 40 && nb.bottom <= innerHeight,
                   overflow: YJ.overflow().slice(0,4) }; }""")
        await pg.screenshot(path=os.path.join(OUT, 'live-title-390x844.png'))
        check('L25 세로 타이틀 겹침/줄바꿈/넘침 0', not ttl['overlap'] and ttl['subLines'] == 1 and ttl['lords'] == 5 and ttl['newOk'] and len(ttl['overflow']) == 0, ttl)
        await pg.click('#btnNew')
        await pg.wait_for_timeout(500)
        if await pg.is_visible('#modalWrap'):
            await pg.click('#mxYes')
        await pg.wait_for_timeout(900)
        tut = await pg.evaluate("({vis:!document.querySelector('#tutBox').hidden, step:document.querySelector('#tutStep').textContent, ov:YJ.overflow().length})")
        await pg.screenshot(path=os.path.join(OUT, 'live-tutorial-390x844.png'))
        check('L26 4단계 튜토리얼 표시(세로)', tut['vis'] and tut['step'] == '1 / 4' and tut['ov'] == 0, tut)
        await pg.click('#tutSkip')
        await pg.wait_for_timeout(300)
        check('L27 튜토리얼 건너뛰기 저장', await pg.evaluate("localStorage.getItem('yj_tut_v1')") == 'done')
        # PC 1280×800 — 가운데 세로 폰 프레임
        await pg.set_viewport_size({'width': 1280, 'height': 800})
        await pg.wait_for_timeout(600)
        pc = await pg.evaluate("() => { const r=document.querySelector('#app').getBoundingClientRect(); return { w: Math.round(r.width), x: Math.round(r.x), vw: innerWidth, ov: YJ.overflow().slice(0,3) }; }")
        await pg.screenshot(path=os.path.join(OUT, 'live-pc-1280x800.png'))
        check('L28 PC 세로 프레임(중앙·최대 460px)', pc['w'] <= 460 and abs((pc['x'] + pc['w'] / 2) - pc['vw'] / 2) < 3 and len(pc['ov']) == 0, pc)
        mf = await pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json()).then(m=>({o:m.orientation, n:m.name}))")
        check('L29 manifest 세로 고정(portrait)', mf.get('o') == 'portrait', mf)
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(500)
        mf = await pg.evaluate("""() => {
          const r = s => Math.round(document.querySelector(s).getBoundingClientRect().height);
          return { map: r('#mapWrap'), vh: innerHeight, tabsBottom: Math.round(document.querySelector('#tabs').getBoundingClientRect().bottom), open: YJUI.drawerOpen };
        }""")
        await pg.evaluate("YJUI.openDrawer('army')")
        await pg.wait_for_timeout(400)
        dr = await pg.evaluate("({open:YJUI.drawerOpen, h:Math.round(document.querySelector('#drawer').getBoundingClientRect().height)})")
        await pg.screenshot(path=os.path.join(OUT, 'live-drawer-390x844.png'))
        await pg.evaluate("YJUI.closeDrawer()")
        check('L30 지도 중심 세로 + 바텀 시트', mf['map'] / mf['vh'] >= 0.70 and mf['tabsBottom'] >= mf['vh'] - 2 and dr['open'] and dr['h'] > 200, {'mapPct': round(mf['map'] / mf['vh'] * 100), 'drawer': dr})

        # PWA · 레이아웃 · 에러
        pwa = await pg.evaluate("""async () => {
          const m = await fetch('manifest.webmanifest').then(r => r.json()).catch(() => null);
          const size = src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = src; });
          const icons = []; for (const ic of (m ? m.icons : [])) icons.push({ purpose: ic.purpose, actual: await size(ic.src), status: (await fetch(ic.src)).status });
          const st = await fetch(m && m.start_url || './').then(r => r.status).catch(() => 0);
          const swTxt = await fetch('sw.js').then(r => r.text());
          const reg = await navigator.serviceWorker.getRegistration();
          return { m, icons, start: st, hasFetch: /addEventListener\(['"]fetch['"]/.test(swTxt), sw: !!(reg && (reg.active || reg.installing || reg.waiting)) };
        }""")
        mi = pwa['icons']
        any_ok = any(i['purpose'] in ('any', None) and i['actual'][0] == 192 for i in mi) and any(i['purpose'] in ('any', None) and i['actual'][0] == 512 for i in mi)
        mask_ok = any(i['purpose'] == 'maskable' and i['actual'][0] >= 512 for i in mi)
        check('L15 PWA 아이콘 any/maskable 실제 크기', any_ok and mask_ok and all(i['status'] == 200 for i in mi), [(i['purpose'], i['actual']) for i in mi])
        check('L15b manifest 설치 요건(standalone/portrait/id/scope)', bool(pwa['m']) and pwa['m'].get('display') == 'standalone' and pwa['m'].get('orientation') == 'portrait' and bool(pwa['m'].get('id')) and pwa['m'].get('scope') in ('./', '.'), {k: (pwa['m'] or {}).get(k) for k in ('id','start_url','scope','display','orientation')})
        check('L15c start_url 200 + SW fetch 핸들러', pwa['start'] == 200 and pwa['hasFetch'], {'start': pwa['start'], 'fetch': pwa['hasFetch']})
        check('L16 서비스워커 등록', pwa['sw'])
        ov = await pg.evaluate("YJ.overflow()")
        check('L17 390×844 세로 넘침 없음', len(ov) == 0, json.dumps(ov[:3], ensure_ascii=False))
        check('L18 페이지/콘솔 에러 0', len(await pg.evaluate("window.__YJ_ERRS")) == 0 and
              len([l for l in logs if l.startswith('error') or l.startswith('PAGEERROR')]) == 0,
              (await pg.evaluate("window.__YJ_ERRS"))[:2])
        check('L19 4xx/5xx 0', len(fails) == 0, fails[:4])
        await pg.screenshot(path=os.path.join(OUT, 'live-game-390x844.png'))
        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== LIVE {ok}/{len(results)} PASS ===')
    return 0 if ok == len(results) else 1

sys.exit(asyncio.run(main()))
