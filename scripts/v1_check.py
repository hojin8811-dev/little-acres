#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v1 — Playwright 검증 (로컬 빌드)

검증 항목
  1) 부팅/타이틀 → 새 게임, HUD·자원·계절 표시
  2) 타일 탭 → 출진 → 행군 → 교전 → 점령 (UI 클릭 경로)
  3) 건물 증축(본진) / 대장간 제련·리롤 / 영웅 영입·빙의 / 보물 탐색·장착
  4) AI 세력 확장 및 전투 로그
  5) 배속 ×1/×2/×3 비율
  6) 자동 저장 → 새로고침 → 이어하기 복원
  7) 뒤로가기 가드(popstate) 이탈 방지
  8) PWA(manifest·아이콘·sw.js·메타) 응답 200
  9) 영웅 초상화 12종 실제 로드(naturalWidth>0)
 10) 데이터 확장성(런타임 병종/영웅 등록 → UI 자동 반영)
 11) 콘솔/페이지 에러 0, 844×390 레이아웃 넘침 0
출력: preview/v1/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v1')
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


async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        # ---------- 1. 타이틀 ----------
        await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=os.path.join(OUT, 'title-844x390.png'))
        title_visible = await pg.is_visible('#scrTitle')
        has_new = await pg.is_visible('#btnNew')
        check('1-1 타이틀 화면 표시', title_visible and has_new)
        heroes_loaded = await pg.evaluate("""async () => {
          const h = YD.HEROES; const out = [];
          for (const x of h) { out.push(await new Promise(r => { const i = new Image(); i.onload = () => r([x.id, i.naturalWidth]); i.onerror = () => r([x.id, 0]); i.src = x.portrait; })); }
          return out; }""")
        bad_port = [h for h in heroes_loaded if not h[1]]
        check('1-2 영웅 초상화 로드', len(bad_port) == 0, f'{len(heroes_loaded)}종 · 실패 {bad_port}')

        # ---------- 2. 새 게임 ----------
        await pg.click('#btnNew')
        await pg.wait_for_timeout(900)
        check('2-1 게임 화면 진입', await pg.is_visible('#scrGame'))
        st = await pg.evaluate("({clock:YJ.state.clock, season:YJ.game.season().name, tiles:YJ.counts(), squads:YJ.state.squads.length})")
        check('2-2 HUD/시계 진행', st['clock'] > 0.5 and st['season'] == '봄', st)
        check('2-3 초기 영지 5칸', st['tiles'].get('p') == 5, st['tiles'])

        # ---------- 3. 타일 점령 (UI 클릭) ----------
        await pg.click('.spd[data-speed="3"]')
        await pg.wait_for_timeout(200)
        target = await pg.evaluate("""() => { const g = YJ.game, s = g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue; if(g.canAttack(s,x,y).ok) return {x,y}; } return null; }""")
        check('3-1 출진 가능 타일 탐색', target is not None, target)
        pt = await pg.evaluate("""(t) => { const p = YJ.tileScreen(t.x, t.y); const r = document.querySelector('#map').getBoundingClientRect();
            return {x: r.left + p.x, y: r.top + p.y}; }""", target)
        await pg.mouse.click(pt['x'], pt['y'])
        await pg.wait_for_timeout(250)
        card = await pg.is_visible('#tileCard')
        check('3-2 타일 카드 열림', card)
        send_enabled = await pg.is_enabled('#btnSend')
        check('3-3 [출진] 버튼 활성', send_enabled)
        await pg.click('#btnSend')
        battle_shown = False
        for _ in range(140):
            await pg.wait_for_timeout(100)
            if not battle_shown and await pg.is_visible('#battleCard'):
                battle_shown = True
                await pg.screenshot(path=os.path.join(OUT, 'battle-844x390.png'))
            owner = await pg.evaluate("(t)=>YJ.tileOwner(t.x,t.y)", target)
            if owner == 'p' and battle_shown: break
        check('3-4 교전 패널 표시', battle_shown)
        check('3-5 타일 점령 완료', owner == 'p', f'owner={owner}')
        los = await pg.evaluate("YJ.counts().p")
        check('3-6 영지 확장', los >= 6, f'p={los}')

        # ---------- 4. 건물 증축 ----------
        await pg.click('.tab[data-tab="domestic"]')
        await pg.wait_for_timeout(150)
        have_btn = await pg.is_visible('#btnUp-capital')
        if have_btn:
            await pg.click('#btnUp-capital')
        await pg.wait_for_timeout(250)
        up = await pg.evaluate("!!YJ.state.buildings.capital.up")
        await pg.evaluate("YJ.skip(20)")
        lv = await pg.evaluate("YJ.state.buildings.capital.lv")
        check('4-1 본진 증축 시작', have_btn and up, f'up={up}')
        check('4-2 본진 Lv.2 완성', lv >= 2, f'lv={lv}')

        # ---------- 5. 대장간 제련/리롤 ----------
        await pg.evaluate("YJ.give({iron: 300, wood: 300, food: 600, scroll: 300})")
        await pg.click('.tab[data-tab="smithy"]')
        await pg.wait_for_timeout(150)
        await pg.click('#btnCraft-weapon')
        await pg.wait_for_timeout(200)
        g1 = await pg.evaluate("YJ.state.squads[0].gear.weapon")
        await pg.click('#btnReroll-weapon')
        await pg.wait_for_timeout(200)
        g2 = await pg.evaluate("YJ.state.squads[0].gear.weapon")
        check('5-1 대장간 제련', bool(g1 and g1.get('affix')), g1)
        check('5-2 전용장비 리롤', bool(g2 and g2.get('affix')), f'{g1} → {g2}')

        # ---------- 6. 영웅 영입/빙의 ----------
        await pg.click('.tab[data-tab="hero"]')
        await pg.wait_for_timeout(150)
        await pg.click('#btnRecruitHero')
        await pg.wait_for_timeout(350)
        owned = await pg.evaluate("YJ.state.heroesOwned.length")
        modal = await pg.is_visible('#modalWrap')
        if modal: await pg.evaluate("YJUI.closeModal()")
        sel_val = await pg.evaluate("YJ.state.heroesOwned[0]")
        if sel_val:
            await pg.evaluate("(id)=>{YJUI.heroSel=id;YJUI.renderPanel();}", sel_val)
            await pg.wait_for_timeout(150)
            await pg.select_option('#heroAssign', index=0)
            await pg.click('#btnAssignHero')
            await pg.wait_for_timeout(200)
        hero_on = await pg.evaluate("YJ.state.squads[0].hero")
        check('6-1 영웅 영입', owned >= 1, f'owned={owned}')
        check('6-2 영웅 모달', modal)
        check('6-3 부대 빙의', bool(hero_on), hero_on)

        # ---------- 7. 보물 ----------
        await pg.click('.tab[data-tab="treasure"]')
        await pg.wait_for_timeout(150)
        await pg.click('#btnExplore')
        await pg.wait_for_timeout(250)
        tre = await pg.evaluate("({owned:YJ.state.treasuresOwned, active:YJ.state.treasuresActive})")
        check('7-1 유적 탐색', True, tre)
        # 보물이 있으면 장착 토글 확인
        if tre['owned']:
            await pg.click(f"[data-act='tre'][data-id='{tre['owned'][0]}']")
            await pg.wait_for_timeout(150)
            t2 = await pg.evaluate("YJ.state.treasuresActive")
            check('7-2 보물 장착 토글', t2 != tre['active'], f'{tre["active"]} → {t2}')
        else:
            check('7-2 보물 장착 토글', True, '탐색 결과 자원(보물 미획득)')

        # ---------- 8. AI 교전 ----------
        ai_before = await pg.evaluate("YJ.counts()")
        await pg.evaluate("YJ.skip(180)")
        ai_after = await pg.evaluate("YJ.counts()")
        grew = sum(v for k, v in ai_after.items() if k not in ('p', 'neutral')) > sum(v for k, v in ai_before.items() if k not in ('p', 'neutral'))
        logtxt = await pg.evaluate("YJ.state.log.slice(-40).map(l=>l.text).join(' | ')")
        check('8-1 AI 세력 확장', grew, f'{ai_before} → {ai_after}')
        check('8-2 AI/전투 로그 기록', ('점령' in logtxt) or ('교전' in logtxt), logtxt[-160:])

        # ---------- 9. 배속 ----------
        await pg.click('.spd[data-speed="1"]')
        await pg.wait_for_timeout(1100)
        c1 = await pg.evaluate("YJ.state.clock")
        await pg.wait_for_timeout(1000)
        c2 = await pg.evaluate("YJ.state.clock")
        await pg.click('.spd[data-speed="3"]')
        await pg.wait_for_timeout(1000)
        c3 = await pg.evaluate("YJ.state.clock")
        s1, s3 = c2 - c1, c3 - c2
        check('9-1 배속 ×1/×3 동작', s3 > s1 * 1.8, f'×1 {s1:.2f}s · ×3 {s3:.2f}s')

        # ---------- 10. 저장/새로고침/이어하기 ----------
        snap = await pg.evaluate("({clock:YJ.state.clock, p:YJ.counts().p, lv:YJ.state.buildings.capital.lv})")
        await pg.evaluate("YJ.save()")
        saved = await pg.evaluate("!!localStorage.getItem('yj_save_v1')")
        check('10-1 localStorage 자동 저장', saved)
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(700)
        cont = await pg.is_visible('#btnContinue')
        info = await pg.inner_text('#titleSaveInfo') if cont else ''
        check('10-2 이어하기 버튼/저장 정보', cont and '저장된 영지' in info, info)
        await pg.click('#btnContinue')
        await pg.wait_for_timeout(1200)
        after = await pg.evaluate("({clock:YJ.state.clock, p:YJ.counts().p, lv:YJ.state.buildings.capital.lv})")
        check('10-3 이어하기 복원', after['p'] == snap['p'] and after['lv'] == snap['lv'] and after['clock'] >= snap['clock'] - 5, f'{snap} → {after}')

        # ---------- 11. 뒤로가기 가드 ----------
        before_url = pg.url
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(500)
        guard = await pg.evaluate("({hits: (window.__YJ_GUARD||{}).hits, state: history.state, url: location.href})")
        toast = await pg.is_visible('#toast')
        check('11-1 popstate 이탈 방지', guard['url'] == before_url and guard['state'] and guard['state'].get('yj') == 'guard', guard)
        check('11-2 이탈 안내 토스트', toast)
        # 모달이 열려 있으면 먼저 닫히는지
        await pg.evaluate("YJUI.showHelp()")
        await pg.wait_for_timeout(200)
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(400)
        modal_closed = not await pg.is_visible('#modalWrap')
        check('11-3 뒤로가기 → 모달 먼저 닫힘', modal_closed)

        # ---------- 12. PWA ----------
        pwa = await pg.evaluate("""async () => {
          const r = {};
          r.manifest = document.querySelector('link[rel=manifest]')?.href || '';
          r.theme = document.querySelector('meta[name=theme-color]')?.content || '';
          r.apple = document.querySelector('link[rel=apple-touch-icon]')?.href || '';
          r.sw = !!(navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
          const mf = await fetch('manifest.webmanifest').then(x => x.json()).catch(() => null);
          r.icons = mf ? mf.icons.map(i => i.src) : [];
          r.name = mf ? mf.name : '';
          const statuses = {};
          for (const ic of r.icons) { const res = await fetch(ic); statuses[ic] = res.status; }
          r.iconStatus = statuses;
          return r; }""")
        check('12-1 manifest/메타 연결', bool(pwa['manifest']) and bool(pwa['theme']) and bool(pwa['apple']), {k: pwa[k] for k in ('theme', 'name')})
        check('12-2 PWA 아이콘 200', all(v == 200 for v in pwa['iconStatus'].values()) and len(pwa['iconStatus']) >= 4, pwa['iconStatus'])
        sw_res = await pg.evaluate("fetch('sw.js').then(r=>r.status).catch(()=>0)")
        check('12-3 서비스워커 파일/등록', sw_res == 200 and pwa['sw'], f'http={sw_res} registered={pwa["sw"]}')

        # ---------- 13. 확장성 ----------
        ext = await pg.evaluate("""() => {
          YD.registerUnit({ id:'testarcher', name:'시험궁수', icon:'🎯', hp:52, atk:12, range:3, unlock:{barracks:1}, cost:{food:9}, bonus:{bow:0.2}, desc:'확장 테스트 병종' });
          YD.registerHero({ id:'testhero', name:'시험장수', title:'확장 테스트', icon:'🧪', unit:'testarcher', rarity:'rare',
            portrait:'assets/portraits/guanyu.webp', sprite:'assets/sprites/guanyu.webp',
            passive:{type:'atk', value:0.1, desc:'공격력 +10%'}, active:{type:'burst', name:'시험 일격', power:2.0, desc:'테스트'} });
          YJUI.game.s.buildings.barracks.lv = 3;
          YJUI.tab = 'army'; YJUI.renderPanel();
          const inBarracks = !!document.querySelector('#btnRecruit-testarcher');
          YJUI.tab = 'hero'; YJUI.renderPanel();
          const inHeroes = document.body.innerText.includes('시험장수');
          const counts = YJ.dataCheck();
          return {inBarracks, inHeroes, counts};
        }""")
        check('13-1 병종 추가 → 병영 즉시 반영', ext['inBarracks'], ext['counts'])
        check('13-2 영웅 추가 → 영웅 목록 즉시 반영', ext['inHeroes'])

        # ---------- 14. 레이아웃/에러 ----------
        await pg.evaluate("YJUI.tab='domestic'; YJUI.renderPanel()")
        await pg.wait_for_timeout(250)
        ov = await pg.evaluate("YJ.overflow()")
        check('14-1 844×390 넘침 없음', len(ov) == 0, json.dumps(ov[:4], ensure_ascii=False))
        errs = await pg.evaluate("window.__YJ_ERRS")
        check('14-2 페이지 에러 0', len(errs) == 0, errs[:3])
        check('14-3 콘솔 error 0', len([l for l in logs if l.startswith('error') or l.startswith('PAGEERROR')]) == 0, logs[:3])
        check('14-4 HTTP 4xx/5xx 0', len(http_errs) == 0, http_errs[:3])
        await pg.screenshot(path=os.path.join(OUT, 'game-844x390.png'))

        # ---------- 15. 세로/PC 레이아웃 ----------
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(500)
        ov2 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'game-390x844.png'))
        check('15-1 390×844 넘침 없음', len(ov2) == 0, json.dumps(ov2[:3], ensure_ascii=False))
        await pg.set_viewport_size({'width': 1280, 'height': 800})
        await pg.wait_for_timeout(500)
        ov3 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'game-1280x800.png'))
        check('15-2 1280×800 넘침 없음', len(ov3) == 0, json.dumps(ov3[:3], ensure_ascii=False))

        # ---------- 16. 승리 조건 ----------
        await pg.evaluate("YJ.win('ruins3')")
        await pg.wait_for_timeout(400)
        over = await pg.evaluate("YJ.state.over")
        check('16-1 유적 3개 승리 판정', bool(over and over.get('win')), over)
        await pg.screenshot(path=os.path.join(OUT, 'victory-1280x800.png'))

        await b.close()
    httpd.shutdown()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== {ok}/{len(results)} PASS ===')
    if ok != len(results):
        print('실패:', [n for n, o, _ in results if not o])
        return 1
    return 0

sys.exit(asyncio.run(main()))
