#!/usr/bin/env python3
"""삼국지-꼬마영지전 v2.0 — 실시간 전장 리뉴얼 검증 (로컬 빌드)

검증 축
  A. 버전 · PWA — ?v=20 · sw CACHE 'yj-v20' · manifest/icon 200 · 화면 v2.0
  B. 타이틀 — 5세력 · 4병종 · 8시작장수 · 선택 → 새 게임
  C. 지도 — 19개 성/관문/거점 · 5세력 본진 · 연속 전장(격자 없음)
  D. 전투 팝업 폐지 — #battleCard/`.bc-field` 0 · 야전·화살·데미지가 지도 위에서
  E. 부대 조작 — 부대 탭 → 성 탭 즉시 출진 · 자동 진격 토글 · 1~3부대
  F. 공성→함락→영토 — 성벽 0 → 소유 변경 · 세력 색 영토 세포 증가 · 3택1 카드
  G. 군주 호령 — 1탭 버프 · 쿨타임
  H. 사계절 — 계절 전환 배너 → 카드 · 20분 종료/요충지 승리 · 본진 함락 패배
  I. 스마트 내정 — 발전 1탭 · 태수 위임 · 제련
  J. 세이브/로드 — 새로고침 후 이어하기 복원
  K. 레이아웃 — 390×844 · 360×640 · 1280×800 넘침/겹침 0 · 콘솔/HTTP 에러 0
출력: preview/v20/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v20')
os.makedirs(OUT, exist_ok=True)
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')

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


async def new_page(browser, w, h, dpr=2, errors=None, http_errors=None):
    pg = await browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=dpr)
    if errors is not None:
        pg.on('console', lambda m: errors.append(('console', m.text)) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errors.append(('pageerror', str(e))))
    if http_errors is not None:
        pg.on('response', lambda r: http_errors.append((r.status, r.url)) if r.status >= 400 else None)
        pg.on('requestfailed', lambda r: http_errors.append(('failed', r.url)))
    return pg


async def start_game(pg, fac='shu', unit='shield', hero='gwanheung'):
    await pg.evaluate("try{localStorage.clear()}catch(e){}")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(600)
    await pg.evaluate(f"YJ20.U.startGame({{faction:'{fac}',unit:'{unit}',hero:'{hero}'}})")
    await pg.wait_for_timeout(400)
    await pg.evaluate("document.getElementById('stOk').click(); YJ20.E.setAuto(false); YJ20.E.s.speed=1")


async def main():
    httpd, port = serve()
    url = f'http://127.0.0.1:{port}/index.html?v=20'
    errors, http_errors = [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--no-sandbox'])
        pg = await new_page(browser, 390, 844, 2, errors, http_errors)
        await pg.goto(url, wait_until='networkidle')
        await pg.wait_for_timeout(1200)

        # ---------- A. 버전 · PWA ----------
        html = await pg.content()
        check('A1 index가 ?v=20 로드', 'css/style.css?v=20' in html and 'js/v20/engine.js?v=20' in html)
        check('A2 화면 표기 v2.0', 'v2.0' in html and '지도 위 실시간 전장' in html)
        sw = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
        check("A3 sw CACHE 'yj-v20'", "CACHE = 'yj-v20'" in sw and 'js/v20/ui.js?v=20' in sw)
        man = await pg.evaluate("fetch('./manifest.webmanifest').then(r=>r.json()).catch(()=>null)")
        check('A4 manifest 아이콘 v20', bool(man) and all('?v=20' in i['src'] for i in man['icons']))
        check('A5 화면 v2.0 표기', await pg.locator('.t-logo i').inner_text() == 'v2.0')
        await pg.wait_for_timeout(800)
        keys = await pg.evaluate("caches.keys().catch(()=>[])")
        check('A6 서비스워커 캐시 yj-v20', 'yj-v20' in keys, keys)

        # ---------- B. 타이틀 ----------
        await pg.screenshot(path=f'{OUT}/v20-390-title.png')
        check('B1 세력 5개', await pg.locator('.t-fac').count() == 5)
        check('B2 병종 4개', await pg.locator('.t-unit').count() == 4)
        check('B3 시작 장수 8명(레어)', await pg.locator('.t-hero').count() == 8)
        check('B4 세력 선택 → 시작 장수 교체', await pg.evaluate("""() => {
          document.querySelector('[data-fac="wei"]').click();
          return document.querySelector('.t-pick').textContent.includes('위');
        }"""))
        await pg.evaluate("document.querySelector('[data-fac=\"shu\"]').click()")
        await pg.evaluate("document.querySelector('[data-unit=\"bow\"]').click()")
        await pg.evaluate("document.querySelector('.t-hero[data-hero=\"jangik\"]').click()")
        pick = await pg.evaluate("document.querySelector('.t-pick').textContent")
        check('B5 병종·장수 선택 반영', '장억' in pick)

        # ---------- C/D. 새 게임 · 지도 ----------
        await start_game(pg, 'shu', 'bow', 'jangik')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=f'{OUT}/v20-390-start.png')
        st = await pg.evaluate("""() => { const s=YJ20.E.s; return {
          castles:s.castles.length, squads:s.squads.length, mine:s.squads.filter(q=>q.side==='p').length,
          unit:s.squads[0].unit, hero:s.squads[0].hero, fac:s.playerFac,
          caps:s.castles.filter(c=>c.owner==='p').length, neut:s.castles.filter(c=>!c.owner).length,
          popup:document.querySelectorAll('#battleCard,.bc-field').length,
          t:document.querySelector('.hud-season b').textContent
        } }""")
        check('C1 성·거점 19곳', st['castles'] == 19, st['castles'])
        check('C2 아군 부대 2개 · 전체 6부대', st['mine'] == 2 and st['squads'] == 6, st['squads'])
        check('C3 선택 병종·장수 반영', st['unit'] == 'bow' and st['hero'] == 'jangik')
        check('C4 본진 1 · 중립 14', st['caps'] == 1 and st['neut'] == 14, (st['caps'], st['neut']))
        check('C5 봄 시작', st['t'] == '봄')
        check('D1 전투 팝업 요소 0', st['popup'] == 0)
        check('D2 캔버스 지도 렌더', await pg.evaluate("""() => {
          const cv=document.getElementById('cv'); const c=cv.getContext('2d');
          const d=c.getImageData(cv.width*0.45, cv.height*0.45, 120, 120).data;
          let n=0; for(let i=0;i<d.length;i+=4){ if(d[i]+d[i+1]+d[i+2] > 90) n++; }
          return n > 200;
        }"""))
        lock = await pg.evaluate("""() => { const E=YJ20.E; return {
          locked:E.keyLocked(E.castleState('nakyang')),
          deny:E.orderMove(E.s.squads.find(q=>q.side==='p').id,'nakyang') } }""")
        check('C6 봄 — 천하 요충지 봉쇄', lock['locked'] is True and lock['deny']['ok'] is False, lock['deny'])
        await pg.screenshot(path=f'{OUT}/v20-390-locked.png')
        layout = await pg.evaluate("""() => {
          const r=[...document.querySelectorAll('#hud,#squadBar,.hud-row2')].map(e=>e.getBoundingClientRect());
          return {sw:document.documentElement.scrollWidth, iw:innerWidth, sh:document.documentElement.scrollHeight, ih:innerHeight,
                  right:Math.max(...r.map(x=>x.right)), bottom:Math.max(...r.map(x=>x.bottom))};
        }""")
        check('K1 390 넘침 0', layout['sw'] <= layout['iw'] and layout['sh'] <= layout['ih'] and layout['right'] <= 390.5 and layout['bottom'] <= 844.5, layout)

        # ---------- E. 부대 조작 ----------
        pos = await pg.evaluate("""() => { const E=YJ20.E,s=E.s; const q=s.squads.find(x=>x.side==='p');
          const p=YJ20.R.worldToScreen(q.x,q.y); const c=YW.BY_ID['yangyang']; const cp=YJ20.R.worldToScreen(c.x,c.y);
          return {q:{x:p.x,y:p.y}, c:{x:cp.x,y:cp.y}, x0:q.x} }""")
        await pg.mouse.click(pos['q']['x'], pos['q']['y']); await pg.wait_for_timeout(250)
        check('E1 부대 탭 → 선택·목표 안내', await pg.evaluate("YJ20.E.s.selected !== null") and await pg.is_visible('#cmdHint'))
        await pg.mouse.click(pos['c']['x'], pos['c']['y']); await pg.wait_for_timeout(400)
        mv = await pg.evaluate("""() => { const q=YJ20.E.s.squads.find(x=>x.side==='p'); return {st:q.state,dest:q.dest,x:q.x}; }""")
        check('E2 성 탭 → 즉시 출진', mv['st'] in ('move', 'fight', 'siege') and mv['dest'] == 'yangyang', mv)
        await pg.wait_for_timeout(900)
        moved = await pg.evaluate("Math.abs(YJ20.E.s.squads.find(x=>x.side==='p').x - %s) > 2" % pos['x0'])
        check('E3 지도 위 실제 행군', moved)
        await pg.evaluate("YJ20.E.setAuto(true)")
        await pg.wait_for_timeout(250)
        check('E4 자동 진격 토글', await pg.evaluate("YJ20.E.s.auto") is True and await pg.evaluate("document.getElementById('btnAuto').classList.contains('on')"))
        await pg.evaluate("YJ20.E.setAuto(false)")

        # ---------- F. 야전 · 장수 스킬 · 일기토 (지도 위) ----------
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s; const q=s.squads.find(x=>x.side==='p');
          const c=s.castles.find(c=>c.owner==='p'); const d=YW.BY_ID[c.id];
          q.x=d.x; q.y=d.y+60; q.state='idle'; q.path=[]; q.dest=null; q.count=q.max=30;
          YJ20.R.centerOn(q.x, q.y+20, 1.2);
          const old=Math.random; Math.random=()=>0.05;
          const en=E.addSquad('wei','wei','cavalry','zhangliao',22,{x:q.x+55,y:q.y});
          en.state='move'; en.path=[{x:q.x,y:q.y,castle:null}];
          setTimeout(()=>{Math.random=old;},300);
        }""")
        await pg.wait_for_timeout(900)
        bt = await pg.evaluate("""() => { const s=YJ20.E.s; return {
          fight:s.squads.some(q=>q.state==='fight'), fx:s.fx.map(f=>f.type),
          cutin:!!s.cutin, duel:!!s.duel, popup:document.querySelectorAll('#battleCard').length } }""")
        check('F1 지도 위 야전 개시', bt['fight'] and bt['popup'] == 0, bt['fight'])
        check('F2 지도 위 전투 연출(화살·칼·데미지)', any(t in bt['fx'] for t in ('arrow', 'slash', 'dmg')), bt['fx'][:6])
        await pg.evaluate("""() => { const s=YJ20.E.s; const q=s.squads.find(x=>x.side==='p'&&x.state==='fight'); if(q){q.rage=99.5;} }""")
        await pg.wait_for_timeout(700)
        sk = await pg.evaluate("""() => { const s=YJ20.E.s; return {cutin:!!s.cutin, log:s.log.slice(-6).map(l=>l.text).join(' | ')} }""")
        check('F3 장수 필살기 컷인', sk['cutin'] or '의 「' in sk['log'], sk['log'][-90:])
        await pg.screenshot(path=f'{OUT}/v20-390-battle.png')

        # 일기토 — 새 부대끼리 강제 접촉
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s;
          s.squads = s.squads.filter(q=>q.side==='p'); s.duel=null;
          const q=s.squads.find(x=>x.side==='p'); q.state='idle'; q.foe=null; q.path=[]; q.dest=null;
          const d=s.castles.find(c=>c.owner==='p'); const def=YW.BY_ID[d.id];
          q.x=def.x-80; q.y=def.y+70; q.count=q.max=26; q.hero=q.hero||'jangik'; q.dueled=false;
          const old=Math.random; Math.random=()=>0.02;
          const en=E.addSquad('yuan','yuan','spear','yanliang',20,{x:q.x+30,y:q.y});
          en.dueled=false;
          en.state='move'; en.path=[{x:q.x,y:q.y,castle:null}];
          setTimeout(()=>{Math.random=old;},450);
          YJ20.R.centerOn(q.x+20,q.y,1.4);
        }""")
        await pg.wait_for_timeout(1200)
        duel = await pg.evaluate("({duel:!!YJ20.E.s.duel, log:YJ20.E.s.log.slice(-5).map(l=>l.text).join(' | ')})")
        check('F4 일기토 연출', duel['duel'] or '일기토' in duel['log'], duel['log'][-80:])
        await pg.wait_for_timeout(2600)

        # ---------- G. 공성 → 함락 → 영토 → 카드 ----------
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s;
          s.season=2; s.clock=610; s.duel=null; s.squads = s.squads.filter(q=>q.side==='p');
          s.squads.forEach(q=>{ q.state='idle'; q.foe=null; q.path=[]; q.dest=null; q.count=q.max; });
          const c=E.castleState('heochang'); c.wall=9; c.gar=2; c.owner=null;
          const q=s.squads[0]; q.count=q.max=30; q.state='siege'; q.dest='heochang'; q.foe=null; q.path=[];
          q.x=YW.BY_ID['heochang'].x+70; q.y=YW.BY_ID['heochang'].y;
          YJ20.R.centerOn(q.x-20,q.y,1.25);
          window.__t0 = YJ20.R.field.counts.p || 0;
        }""")
        await pg.wait_for_timeout(2200)
        cap = await pg.evaluate("""() => { const s=YJ20.E.s; return {
          owner:YJ20.E.castleState('heochang').owner, cap:s.captures, t:YJ20.R.field.counts.p||0,
          card:!!s.cardOffer, modal:!document.getElementById('cardModal').hidden,
          n:document.querySelectorAll('.cm-card').length, score:s.score } }""")
        check('G1 성벽 0 → 함락', cap['owner'] == 'p' and cap['cap'] >= 1, (cap['owner'], cap['cap']))
        check('G2 세력 색 영토 확장', cap['t'] > await pg.evaluate("window.__t0"), (await pg.evaluate("window.__t0"), cap['t']))
        check('G3 거점 함락 3택1 카드', cap['card'] and cap['modal'] and cap['n'] == 3, (cap['card'], cap['n']))
        await pg.screenshot(path=f'{OUT}/v20-390-capture.png')
        mods0 = await pg.evaluate("JSON.stringify(YJ20.E.s.mods)")
        await pg.click('.cm-card'); await pg.wait_for_timeout(300)
        med = await pg.evaluate("""() => {
          const kind=document.querySelectorAll('.cm-kind'), name=document.querySelectorAll('.cm-name'), desc=document.querySelectorAll('.cm-desc');
          return {mods:JSON.stringify(YJ20.E.s.mods), cards:YJ20.E.s.cards.length};
        }""")
        check('G4 카드 선택 → 빌드 적용', med['mods'] != mods0 and med['cards'] >= 1, med['cards'])

        # ---------- H. 호령 ----------
        await pg.click('#btnHorn'); await pg.wait_for_timeout(200)
        horn = await pg.evaluate("({t:YJ20.E.s.hornT, cd:YJ20.E.s.hornCd, cls:document.getElementById('btnHorn').className, cdTxt:document.getElementById('hornCd').textContent})")
        check('H1 호령 1탭 버프·쿨타임', horn['t'] > 5 and horn['cd'] > 30 and 'cd' in horn['cls'], horn)
        await pg.screenshot(path=f'{OUT}/v20-390-horn.png')
        await pg.wait_for_timeout(200)
        horn2 = await pg.evaluate("YJ20.E.horn()")
        check('H2 호령 쿨타임 중 재발동 차단', horn2['ok'] is False, horn2)

        # ---------- I. 사계절 · 카드 · 승리 ----------
        await pg.evaluate("YJ20.E.s.clock=299.7; YJ20.E.s.season=0")
        await pg.wait_for_timeout(800)
        sea = await pg.evaluate("({s:YJ20.E.s.season, fx:!document.getElementById('seasonFx').hidden, card:!!YJ20.E.s.cardOffer})")
        check('I1 계절 전환 배너', sea['s'] == 1 and sea['fx'], sea)
        await pg.screenshot(path=f'{OUT}/v20-390-season.png')
        await pg.wait_for_timeout(2300)
        sea2 = await pg.evaluate("({card:!!YJ20.E.s.cardOffer, modal:!document.getElementById('cardModal').hidden})")
        check('I2 계절 전환 3택1 카드', sea2['card'] and sea2['modal'], sea2)
        await pg.screenshot(path=f'{OUT}/v20-390-card.png')
        if sea2['card']:
            await pg.click('.cm-card'); await pg.wait_for_timeout(250)

        # 영토 확장 연출용 — 3개 성을 실제 capture()로 차지
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s;
          ['yangyang','gangneung','hanjung','suchun'].forEach(id=>{
            const c=E.castleState(id); if(c.owner==='p'){ c.inflT=1; return; }
            const q={side:'p',fac:s.playerFac,unit:'shield',hero:'guanyu',count:20,max:24,x:YW.BY_ID[id].x,y:YW.BY_ID[id].y};
            E.capture(q,c);
          });
          s.cardOffer=null; s.paused=false;
        }""")
        await pg.wait_for_timeout(1800)
        await pg.click('#zoomFit'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/v20-390-territory.png')

        # ---------- J. 스마트 내정 ----------
        await pg.evaluate("YJ20.E.s.selected='p1'")
        cpos = await pg.evaluate("(()=>{const c=YW.BY_ID['sinya'],p=YJ20.R.worldToScreen(c.x,c.y);return {x:p.x,y:p.y}})()")
        await pg.mouse.click(cpos['x'], cpos['y']); await pg.wait_for_timeout(350)
        check('J1 성 시트 열림', await pg.is_visible('#sheet'))
        await pg.screenshot(path=f'{OUT}/v20-390-sheet.png')
        lv0 = await pg.evaluate("YJ20.E.castleState('sinya').lv")
        await pg.click('[data-act="dev"]'); await pg.wait_for_timeout(350)
        lv1 = await pg.evaluate("YJ20.E.castleState('sinya').lv")
        check('J2 발전 1탭', lv1 == lv0 + 1, (lv0, lv1))
        await pg.click('[data-act="gov"]'); await pg.wait_for_timeout(300)
        check('J3 태수 위임', await pg.evaluate("YJ20.E.castleState('sinya').gov") is True)
        iron0 = await pg.evaluate("Math.round(YJ20.E.s.res.iron)")
        await pg.click('[data-act="forge"]'); await pg.wait_for_timeout(350)
        gear = await pg.evaluate("Object.keys(YJ20.E.s.squads.find(q=>q.side==='p').gear||{}).length")
        check('J4 제련(대장간 계승)', gear >= 1, gear)
        await pg.click('.sh-close'); await pg.wait_for_timeout(200)

        # ---------- K. 세이브/로드 ----------
        await pg.evaluate("YJ20.E.save()")
        before = await pg.evaluate("""() => { const s=YJ20.E.s; return {clock:+s.clock.toFixed(0), own:s.castles.filter(c=>c.owner==='p').length,
          lv:YJ20.E.castleState('sinya').lv, cards:s.cards.length, terr:YJ20.R.field.counts.p||0}; }""")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(700)
        check('K2 이어하기 버튼', await pg.is_visible('#btnContinue'))
        await pg.click('#btnContinue'); await pg.wait_for_timeout(600)
        after = await pg.evaluate("""() => { const s=YJ20.E.s; return {clock:+s.clock.toFixed(0), own:s.castles.filter(c=>c.owner==='p').length,
          lv:YJ20.E.castleState('sinya').lv, cards:s.cards.length, terr:YJ20.R.field.counts.p||0}; }""")
        check('K3 세이브/로드 복원', before['own'] == after['own'] and before['lv'] == after['lv'] and before['cards'] == after['cards'] and abs(before['clock'] - after['clock']) < 4, (before, after))

        # ---------- L. 겨울 종료 · 요충지 승리 ----------
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s;
          ['nakyang','heochang','seongdo'].forEach(id=>{ E.castleState(id).owner='p'; });
          s.season=3; s.clock=1199.7; s.cardOffer=null; s.paused=false; }""")
        await pg.wait_for_timeout(600)
        over = await pg.evaluate("YJ20.E.s.over")
        check('L1 20분 종료 · 요충지 승리', bool(over and over['win'] and '요충지' in over['why']), over)
        check('L2 결과 모달', await pg.is_visible('#overModal'))
        await pg.screenshot(path=f'{OUT}/v20-390-over.png')

        # 본진 함락 패배 — 새 판
        await pg.evaluate("document.getElementById('omAgain').click()")
        await pg.wait_for_timeout(700)
        await pg.evaluate("""() => { const E=YJ20.E,s=E.s; const cap='sinya';
          const q={side:'wei',fac:'wei',unit:'cavalry',hero:'zhangliao',count:30,max:30,x:YW.BY_ID[cap].x,y:YW.BY_ID[cap].y};
          const c=E.castleState(cap); c.wall=0; E.capture(q,c); E.checkOver(); }""")
        await pg.wait_for_timeout(400)
        lose = await pg.evaluate("YJ20.E.s.over")
        check('L3 본진 함락 → 패배', bool(lose and not lose['win']), lose)
        await pg.screenshot(path=f'{OUT}/v20-390-defeat.png')

        # ---------- M. 1280×800 ----------
        errs2, http2 = [], []
        pg2 = await new_page(browser, 1280, 800, 1, errs2, http2)
        await pg2.goto(url, wait_until='networkidle'); await pg2.wait_for_timeout(700)
        check('M1 1280 타이틀 넘침 0', await pg2.evaluate("document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight"))
        await pg2.screenshot(path=f'{OUT}/v20-1280-title.png')
        await start_game(pg2, 'wei', 'cavalry', 'bangdeok')
        await pg2.wait_for_timeout(400)
        await pg2.screenshot(path=f'{OUT}/v20-1280-game.png')
        lay2 = await pg2.evaluate("""() => ({sw:document.documentElement.scrollWidth, iw:innerWidth, sh:document.documentElement.scrollHeight, ih:innerHeight,
          bar:document.getElementById('squadBar').getBoundingClientRect().toJSON(), hud:document.getElementById('hud').getBoundingClientRect().toJSON()})""")
        check('M2 1280 넘침 0 · 부대바 화면 안', lay2['sw'] <= 1280 and lay2['sh'] <= 800 and lay2['bar']['bottom'] <= 800.5 and lay2['hud']['right'] <= 1280.5, lay2)
        check('M3 1280 위 세력으로 시작', await pg2.evaluate("YJ20.E.s.playerFac") == 'wei')
        await pg2.close()

        # ---------- N. 360×640 ----------
        errs3 = []
        pg3 = await new_page(browser, 360, 640, 2, errs3, [])
        await pg3.goto(url, wait_until='networkidle'); await pg3.wait_for_timeout(600)
        check('N1 360 타이틀 넘침 0', await pg3.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        await pg3.evaluate("YJ20.U.startGame({faction:'wu',unit:'bow',hero:'handang'})")
        await pg3.wait_for_timeout(600)
        lay3 = await pg3.evaluate("""() => { const r=[...document.querySelectorAll('#hud,#squadBar,.hud-row2')].map(e=>e.getBoundingClientRect());
          return {sw:document.documentElement.scrollWidth, iw:innerWidth, right:Math.max(...r.map(x=>x.right)), bottom:Math.max(...r.map(x=>x.bottom))}; }""")
        check('N2 360 게임 넘침 0', lay3['sw'] <= 360 and lay3['right'] <= 360.5 and lay3['bottom'] <= 640.5, lay3)
        await pg3.screenshot(path=f'{OUT}/v20-360-game.png')
        await pg3.close()

        # ---------- O. 에러 ----------
        check('O1 콘솔/페이지 에러 0', len(errors) == 0, errors[:4])
        check('O2 HTTP 4xx/5xx·실패 0', len(http_errors) == 0, http_errors[:4])
        check('O3 1280 에러 0', len(errs2) == 0 and len(http2) == 0, (errs2[:3], http2[:3]))
        check('O4 360 에러 0', len(errs3) == 0, errs3[:3])

        await browser.close()
    httpd.shutdown()

    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print('\n===== v20_check: %d/%d PASS =====' % (passed, total))
    for name, ok, detail in results:
        if not ok:
            print('FAIL', name, detail)
    sys.exit(0 if passed == total else 1)


asyncio.run(main())
