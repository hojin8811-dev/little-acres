#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v2 — Playwright 검증 (로컬 빌드)

검증 항목
  A. 타이틀 · 공적 표시 · 신규 메뉴(공적 상점/도감) · 영웅 초상화
  B. 도트 미니 전장 (캔버스 렌더 · 애니메이션 · 데미지 숫자 · 분노 스킬 컷인)
  C. Web Audio 효과음 (컨텍스트 · 음소거 토글 · 저장)
  D. AI 행군 화살표 · 경보 배너 · 방어 주둔 · 실제 AI 교전 결산
  E. 돌발 이벤트 (생성 · 타일 카드 · 공략 → 보물/영웅/자원 보상)
  F. 회차 메타 (공적 지급/저장 · 공적 상점 · 특전 적용 새 게임 · 도감)
  G. v1 회귀 (저장/이어하기 · v1 세이브 호환 · 뒤로가기 가드 · PWA · 레이아웃 · 에러 0)
출력: preview/v2/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v2')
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

FIELD_PROBE = """() => {
  const c = document.querySelector('#bcField');
  if (!c || !c.width) return null;
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let nz = 0, h = 0;
  for (let i = 0; i < d.length; i += 16) { if (d[i + 3] > 0) nz++; h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1000003; }
  return { w: c.width, h: c.height, nz, hash: h };
}"""

MAP_PROBE = """(args) => {
  const c = document.querySelector('#map');
  const ctx = c.getContext('2d');
  const r = c.getBoundingClientRect();
  const dpr = c.width / r.width;
  const parse = h => { const n = h.replace('#',''); return [parseInt(n.slice(0,2),16), parseInt(n.slice(2,4),16), parseInt(n.slice(4,6),16)]; };
  const out = { hits: 0, sampled: 0 };
  if (args.line) {
    const [x1, y1, x2, y2, hex, tol] = args.line;
    const want = parse(hex);
    for (let i = 1; i < 32; i++) {
      const px = Math.round((x1 + (x2-x1) * i/32) * dpr);
      const py = Math.round((y1 + (y2-y1) * i/32) * dpr);
      const d = ctx.getImageData(px, py, 2, 2).data;
      out.sampled++;
      if (Math.abs(d[0]-want[0])<=tol && Math.abs(d[1]-want[1])<=tol && Math.abs(d[2]-want[2])<=tol) out.hits++;
    }
  }
  if (args.region) {
    const [cx, cy, w, h, hex, tol] = args.region;
    const want = parse(hex);
    for (let y = cy - h/2; y < cy + h/2; y += 2) {
      for (let x = cx - w/2; x < cx + w/2; x += 2) {
        const px = Math.round(x * dpr), py = Math.round(y * dpr);
        if (px < 0 || py < 0 || px >= c.width || py >= c.height) continue;
        const d = ctx.getImageData(px, py, 1, 1).data;
        out.sampled++;
        if (Math.abs(d[0]-want[0])<=tol && Math.abs(d[1]-want[1])<=tol && Math.abs(d[2]-want[2])<=tol) out.hits++;
      }
    }
  }
  return out;
}"""

async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        # ================= A. 타이틀 =================
        await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(600)
        await pg.evaluate("YJMeta.reset()")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=os.path.join(OUT, 'title-844x390.png'))
        check('A1 타이틀 + 새 게임', await pg.is_visible('#scrTitle') and await pg.is_visible('#btnNew'))
        check('A2 공적 상점/도감 버튼', await pg.is_visible('#btnShop') and await pg.is_visible('#btnCodex'))
        check('A3 공적 표시줄', '공적' in (await pg.inner_text('#titleMerit')))
        heroes_loaded = await pg.evaluate("""async () => {
          const out = [];
          for (const h of YD.HEROES) out.push(await new Promise(r => { const i = new Image(); i.onload = () => r([h.id, i.naturalWidth]); i.onerror = () => r([h.id, 0]); i.src = h.portrait; }));
          return out; }""")
        bad_port = [h for h in heroes_loaded if not h[1]]
        check('A4 영웅 초상화 로드', len(bad_port) == 0, f'{len(heroes_loaded)}종 · 실패 {bad_port}')

        # ================= B~C. 새 게임 · 미니 전장 =================
        await pg.click('#btnNew')
        await pg.wait_for_timeout(700)
        st = await pg.evaluate("({clock:YJ.state.clock, season:YJ.game.season().name, tiles:YJ.counts(), squads:YJ.state.squads.length})")
        check('B1 게임 진입/HUD', await pg.is_visible('#scrGame') and st['clock'] > 0.3 and st['season'] == '봄', st)
        check('B2 초기 영지 5칸', st['tiles'].get('p') == 5, st['tiles'])
        check('C1 효과음 버튼 기본 ON', await pg.inner_text('#btnSound') == '🔊')
        await pg.click('#btnSound')
        s1 = await pg.evaluate("({muted:YJSfx.isMuted(), txt:document.querySelector('#btnSound').textContent})")
        await pg.click('#btnSound')
        s2 = await pg.evaluate("({muted:YJSfx.isMuted(), ctx:YJSfx.hasContext(), names:YJSfx.names()})")
        check('C2 음소거 토글', s1['muted'] is True and s1['txt'] == '🔇' and s2['muted'] is False, s1)
        need = {'march', 'clash', 'skill', 'capture', 'victory', 'alarm'}
        check('C3 효과음 6종 준비', need.issubset(set(s2['names'])) and s2['ctx'], s2['names'])

        await pg.evaluate("YJ.give({food:2500,wood:2500,iron:2500,scroll:2500})")
        # 검증 중 AI 자동 행군이 끼어들지 않게 잠시 억제 (D10에서 복원)
        await pg.evaluate("()=>{YJ.state.ai.forEach(a=>{a.next=1e6}); YJ.state.aiMarches=[];}")
        await pg.evaluate("()=>{YJ.state.heroesOwned=['zhugeliang'];YJ.state.squads[0].hero='zhugeliang';YJ.state.heroPool=YJ.state.heroPool.filter(x=>x!=='zhugeliang');YJ.game.emit('change');}")
        await pg.click('.spd[data-speed="3"]')
        target = await pg.evaluate("""() => { const g = YJ.game, s = g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue; if(g.canAttack(s,x,y).ok) return {x,y}; } return null; }""")
        check('B3 출진 가능 타일', target is not None, target)
        pt = await pg.evaluate("""(t) => { const p = YJ.tileScreen(t.x, t.y); const r = document.querySelector('#map').getBoundingClientRect();
            return {x: r.left + p.x, y: r.top + p.y}; }""", target)
        await pg.mouse.click(pt['x'], pt['y'])
        await pg.wait_for_timeout(250)
        check('B4 타일 카드/출진', await pg.is_visible('#tileCard') and await pg.is_enabled('#btnSend'))
        await pg.click('#btnSend')
        battle = None
        for _ in range(140):
            await pg.wait_for_timeout(100)
            battle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,dur:b.tl.dur,t:b.t,done:b.done,ev:b.tl.events.length}:null})()")
            if battle and not battle['done']: break
        check('B5 교전 패널 표시', await pg.is_visible('#battleCard') and battle is not None, battle)
        f1 = await pg.evaluate(FIELD_PROBE)
        await pg.wait_for_timeout(320)
        f2 = await pg.evaluate(FIELD_PROBE)
        check('B6 미니 전장 캔버스 렌더', f1 and f1['nz'] > 500, f1)
        check('B7 미니 전장 애니메이션', f1 and f2 and f1['hash'] != f2['hash'], f'{f1 and f1["hash"]} → {f2 and f2["hash"]}')
        nums = await pg.evaluate("(()=>{const b=YJ.battle();return b&&b._bf?b._bf.nums.length:0})()")
        check('B8 데미지 플로팅 숫자', nums > 0, f'nums={nums}')
        hpTxt = await pg.inner_text('#bcAHp')
        check('B9 HP바/수치 연동', hpTxt.strip().isdigit() and await pg.inner_text('#bcTitle') in ('교전 중', '토벌전', '방어전'), hpTxt)
        await pg.screenshot(path=os.path.join(OUT, 'battle-844x390.png'))
        # 분노 스킬 컷인: 스킬 이벤트 시점으로 전진시켜 렌더 확인
        cut = None
        for _ in range(60):
            await pg.wait_for_timeout(120)
            info = await pg.evaluate("""()=>{const b=YJ.battle(); if(!b) return null;
              const e=b.tl.events.find(e=>e.type==='skill'); if(e) b.t=Math.max(b.t, e.t+0.08);
              return {ev:b.tl.events.length, at:e?e.t:null};}""")
            if info and info['at'] is not None:
                await pg.wait_for_timeout(180)
                cut = await pg.evaluate("(()=>{const b=YJ.battle();return b&&b._bf?b._bf.cutin:null})()")
                if cut:
                    await pg.screenshot(path=os.path.join(OUT, 'skill-cutin-844x390.png'))
                break
        check('B10 분노 스킬 컷인', cut is not None, cut)
        for _ in range(120):
            await pg.wait_for_timeout(150)
            owner = await pg.evaluate("(t)=>YJ.tileOwner(t.x,t.y)", target)
            if owner == 'p': break
        check('B11 점령 완료', owner == 'p', f'owner={owner}')

        # ================= D. AI 행군 · 경보 · 방어 =================
        await pg.evaluate("YJ.give({food:2000,wood:2000,iron:2000,scroll:2000})")
        # 방어 주둔: 본진으로 부대 이동
        home = await pg.evaluate("(()=>{const i=YJ.state.tiles.findIndex(t=>t.t==='base'&&t.owner==='p');return {x:i%21,y:Math.floor(i/21)}})()")
        await pg.evaluate("(t)=>YJ.select(t.x,t.y)", home)
        await pg.wait_for_timeout(300)
        defend_btn = await pg.is_visible('#btnDefend')
        if defend_btn and await pg.is_enabled('#btnDefend'):
            await pg.click('#btnDefend')
        await pg.wait_for_timeout(200)
        arrived = False
        for _ in range(80):
            await pg.wait_for_timeout(100)
            pos = await pg.evaluate("({x:YJ.state.squads[0].x,y:YJ.state.squads[0].y,march:!!YJ.state.squads[0].march})")
            if not pos['march'] and pos['x'] == home['x'] and pos['y'] == home['y']:
                arrived = True; break
        check('D1 방어 주둔(회군) 동작', defend_btn and arrived, pos)

        m = await pg.evaluate("(t)=>YJ.forceAiMarch(t.x,t.y)", home)
        await pg.wait_for_timeout(500)
        banner = await pg.is_visible('#alarmBanner')
        atext = await pg.inner_text('#alarmText') if banner else ''
        check('D2 AI 행군 시작', bool(m) and await pg.evaluate("YJ.aiMarches().length") == 1, m)
        check('D3 경보 배너', banner and '군세' in atext, atext)
        check('D4 행군 시간 4~8초', 4 <= (m['dur'] if m else 0) <= 8, m['dur'] if m else None)
        # 화살표 픽셀 확인 (세력색)
        line = await pg.evaluate("""(m)=>{const a=YJ.tileScreen(m.from.x,m.from.y), b=YJ.tileScreen(m.to.x,m.to.y);return [a.x,a.y,b.x,b.y]}""", m)
        arrow = await pg.evaluate(MAP_PROBE, {"line": [line[0], line[1], line[2], line[3], m['color'], 72]})
        check('D5 행군 화살표 렌더', arrow['hits'] >= 2, arrow)
        t0 = await pg.inner_text('#alarmTime')
        await pg.wait_for_timeout(700)
        t1 = await pg.inner_text('#alarmTime')
        check('D6 도착 카운트다운', t0 != t1, f'{t0} → {t1}')
        await pg.screenshot(path=os.path.join(OUT, 'alarm-844x390.png'))
        # AI 도착 → 방어전
        aiBattle = None
        for _ in range(100):
            await pg.wait_for_timeout(200)
            aiBattle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,pSide:b.pSide,title:document.querySelector('#bcTitle').textContent,done:b.done}:null})()")
            if aiBattle and aiBattle['kind'] == 'ai': break
        check('D7 AI 실제 교전(방어전)', aiBattle and aiBattle['kind'] == 'ai' and aiBattle['pSide'] == 'b', aiBattle)
        check('D8 방어전 표기', aiBattle and aiBattle['title'] in ('방어전', '승리!', '패배…'), aiBattle['title'] if aiBattle else None)
        if aiBattle and aiBattle['kind'] == 'ai':
            await pg.screenshot(path=os.path.join(OUT, 'defense-844x390.png'))
        resv = None
        for _ in range(120):
            await pg.wait_for_timeout(200)
            resv = await pg.evaluate("({marches:YJ.aiMarches().length, banner:!document.querySelector('#alarmBanner').hidden, owner:YJ.tileOwner(%d,%d), log:YJ.state.log.slice(-3).map(l=>l.text)})" % (home['x'], home['y']))
            if resv['marches'] == 0: break
        check('D9 행군 결산/경보 해제', resv and resv['marches'] == 0 and not resv['banner'], resv)

        # 빈집 역공: 그 세력이 행군 중이면 자기 영지 수비가 약해진다
        ai_tile = await pg.evaluate("""()=>{const busy=new Set(YJ.aiMarches().map(m=>m.ai));
          for(let i=0;i<YJ.state.tiles.length;i++){const t=YJ.state.tiles[i];
            if(t.owner && t.owner!=='p' && !busy.has(t.owner))
              return {x:i%21,y:Math.floor(i/21),owner:t.owner};}
          return null;}""")
        bp = await pg.evaluate("(t)=>YJ.game.tilePower(t.x,t.y)", ai_tile) if ai_tile else 0
        m2 = await pg.evaluate("(a)=>YJ.forceAiMarch(a.x,a.y,a.owner)", ai_tile) if ai_tile else None
        await pg.wait_for_timeout(350)
        ap = await pg.evaluate("(t)=>YJ.game.tilePower(t.x,t.y)", ai_tile) if ai_tile else 0
        if m2:
            await pg.evaluate("(id)=>{YJ.state.aiMarches=YJ.state.aiMarches.filter(m=>m.id!==id);}", m2['id'])
        check('D12 빈집 역공(행군 중 AI 수비 약화)', bool(m2) and ap < bp, f'{bp} → {ap}')

        # ================= E. 돌발 이벤트 =================
        ev = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad();
          for (let y=19;y>=2;y--) for (let x=19;x>=2;x--){ const t=g.tile(x,y);
            if(t.owner==='p' || g.eventAt(x,y) || !g.canAttack(s,x,y).ok) continue;
            return g.spawnEvent('relic', x, y); } return null; }""")
        check('E1 이벤트 생성', bool(ev) and await pg.evaluate("YJ.events().length") >= 1, ev)
        await pg.wait_for_timeout(300)
        ept = await pg.evaluate("""(e) => { const p = YJ.tileScreen(e.x, e.y); const r = document.querySelector('#map').getBoundingClientRect();
            return {x: r.left + p.x, y: r.top + p.y}; }""", ev)
        cpos = await pg.evaluate("""(t)=>{const c=document.querySelector('#map');const r=c.getBoundingClientRect();const p=YJ.tileScreen(t.x,t.y);return [p.x, p.y, YJ.ui.tilePx()*2.2, YJ.ui.tilePx()*2.2]}""", ev)
        ring = await pg.evaluate(MAP_PROBE, {"region": [cpos[0], cpos[1], cpos[2], cpos[3], '#c9a7ff', 70]})
        check('E2 이벤트 마커 렌더', ring['hits'] >= 3, ring)
        await pg.evaluate("(e)=>YJ.select(e.x,e.y)", ev)
        await pg.wait_for_timeout(300)
        etxt = await pg.inner_text('#tileEvent') if await pg.is_visible('#tileEvent') else ''
        check('E3 이벤트 타일 카드', '고대 유적' in etxt and await pg.is_enabled('#btnSend'), etxt[:40])
        await pg.screenshot(path=os.path.join(OUT, 'event-844x390.png'))
        before = await pg.evaluate("({t:YJ.state.treasuresOwned.length, h:YJ.state.heroesOwned.length, ev:YJ.events().length})")
        await pg.click('#btnSend')
        eBattle = None
        for _ in range(120):
            await pg.wait_for_timeout(150)
            eBattle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,done:b.done,x:b.x,y:b.y}:null})()")
            if eBattle and eBattle['kind'] == 'event': break
        check('E4 이벤트 토벌전', eBattle and eBattle['kind'] == 'event', eBattle)
        done = False
        for _ in range(140):
            await pg.wait_for_timeout(150)
            s = await pg.evaluate("(id)=>({done:(()=>{const b=YJ.battle();return b?b.done:true})(), t:YJ.state.treasuresOwned.length, gone:!YJ.events().some(e=>e.id===id)})", ev['id'])
            if s['done'] and s['gone']: done = True; break
        after = await pg.evaluate("(id)=>({t:YJ.state.treasuresOwned, gone:!YJ.events().some(e=>e.id===id), modal:!document.querySelector('#modalWrap').hidden})", ev['id'])
        check('E5 이벤트 클리어 → 보물 획득', done and len(after['t']) > before['t'], f"{before['t']} → {after['t']}")
        check('E6 이벤트 제거 + 보상 모달', after['gone'] and after['modal'], after)
        if after['modal']:
            await pg.screenshot(path=os.path.join(OUT, 'event-reward-844x390.png'))
            await pg.evaluate("YJUI.closeModal()")
        # 보급 마차 → 영웅 합류 (부대를 정비해 확실히 승리)
        await pg.evaluate("()=>{const sq=YJ.state.squads[0];sq.count=30;sq.level=3;sq.hp=null;sq.state='idle';sq.march=null;YJ.game.emit('change');}")
        ev2 = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y);
            if(t.owner==='p' || g.eventAt(x,y) || !g.canAttack(s,x,y).ok) continue;
            return g.spawnEvent('supply', x, y); } return null; }""")
        h0 = await pg.evaluate("YJ.state.heroesOwned.length")
        sent = await pg.evaluate("(e)=>YJ.send(0,e.x,e.y)", ev2)
        h1 = h0
        e7 = None
        for _ in range(180):
            await pg.wait_for_timeout(150)
            h1 = await pg.evaluate("YJ.state.heroesOwned.length")
            e7 = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,done:b.done,x:b.x,y:b.y}:null})()")
            if h1 > h0: break
        if await pg.is_visible('#modalWrap'): await pg.evaluate("YJUI.closeModal()")
        check('E7 보급 마차 → 영웅 합류', h1 > h0, f'{h0} → {h1} sent={sent} ev2={ev2} battle={e7}')

        # ================= D-2. AI 확장 =================
        counts0 = await pg.evaluate("YJ.counts()")
        await pg.evaluate("YJ.state.ai.forEach(a=>{a.next=0.5+Math.random()})")
        await pg.evaluate("YJ.skip(90)")
        counts1 = await pg.evaluate("YJ.counts()")
        ai0 = sum(v for k, v in counts0.items() if k not in ('p', 'neutral'))
        ai1 = sum(v for k, v in counts1.items() if k not in ('p', 'neutral'))
        check('D10 AI 행군으로 영지 확장', ai1 > ai0, f'{counts0} → {counts1}')
        spawns = (await pg.evaluate("YJ.state.log.map(l=>l.text).join(' | ')")).count('돌발 이벤트 —')
        check('D11 돌발 이벤트 자동 생성', spawns >= 2, f'spawn log {spawns}회')

        # ================= F. 회차 메타 =================
        snap = await pg.evaluate("({clock:YJ.state.clock, p:YJ.counts().p})")
        await pg.evaluate("YJ.save()")
        check('G1 자동 저장', await pg.evaluate("!!localStorage.getItem('yj_save_v1')"))
        await pg.evaluate("YJ.win('ruins3')")
        await pg.wait_for_timeout(600)
        over = await pg.evaluate("YJ.state.over")
        meta = await pg.evaluate("YJ.meta()")
        check('F1 승리 → 공적 지급', bool(over) and over['win'] and over['merit']['total'] > 0, over and over['merit'])
        check('F2 공적 localStorage 저장', meta['merits'] > 0 and meta['earned'] > 0, {'merits': meta['merits'], 'earned': meta['earned']})
        check('F3 최고 점수 기록', bool(meta['best']) and meta['best']['score'] > 0, meta['best'])
        check('F4 결과창 공적 표시', '공적' in (await pg.inner_text('#modal')))
        await pg.screenshot(path=os.path.join(OUT, 'result-844x390.png'))
        await pg.evaluate("YJUI.closeModal()")
        await pg.evaluate("YJMeta.addMerits(400)")
        buy1 = await pg.evaluate("YJ.buyPerk('start_res')")
        buy2 = await pg.evaluate("YJ.buyPerk('starter_hero')")
        await pg.evaluate("YJMeta.setStarterHero('guanyu')")
        check('F5 공적 상점 구매', buy1.get('ok') and buy2.get('ok'), [buy1, buy2])
        await pg.evaluate("YJ.newGame(24680)")
        ng = await pg.evaluate("({res:YJ.state.res, heroes:YJ.state.heroesOwned, sq:YJ.state.squads[0].hero, perks:YJ.state.perks})")
        check('F6 시작 자원 +20% 특전', ng['res']['food'] >= 240 and ng['perks'].get('start_res') == 1, ng['res'])
        check('F7 초기 영웅 지참', ng['sq'] == 'guanyu' and 'guanyu' in ng['heroes'], ng)
        # 도감
        await pg.evaluate("YJUI.showCodex()")
        await pg.wait_for_timeout(300)
        ctxt = await pg.inner_text('#modal')
        await pg.screenshot(path=os.path.join(OUT, 'codex-844x390.png'))
        hero_tab_ok = '관우' in ctxt or '제갈량' in ctxt
        await pg.click("[data-cx='treasure']")
        await pg.wait_for_timeout(250)
        ttxt = await pg.inner_text('#modal')
        owned_tr = await pg.evaluate("Object.keys(YJ.meta().treasures)")
        tr_names = await pg.evaluate("(ids)=>ids.map(id=>{const t=YD.TREASURES.find(x=>x.id===id);return t?t.name:''}).filter(Boolean)", owned_tr)
        tre_tab_ok = len(tr_names) > 0 and all(n in ttxt for n in tr_names)
        await pg.click("[data-cx='record']")
        await pg.wait_for_timeout(200)
        rtxt = await pg.inner_text('#modal')
        rec_ok = '최고 점수' in rtxt and '점' in rtxt
        await pg.evaluate("YJUI.closeModal()")
        check('F8 도감 영웅/보물/기록', hero_tab_ok and tre_tab_ok and rec_ok, {'hero': hero_tab_ok, 'treasure': tre_tab_ok, 'record': rec_ok})
        # 상점 UI
        await pg.evaluate("YJUI.showShop()")
        await pg.wait_for_timeout(250)
        shop_txt = await pg.inner_text('#modal')
        check('F9 공적 상점 UI', '공적 상점' in shop_txt and '원로의 비축' in shop_txt, shop_txt[:60].replace('\n', ' | '))
        await pg.screenshot(path=os.path.join(OUT, 'shop-844x390.png'))
        await pg.evaluate("YJUI.closeModal()")

        # ================= G. v1 회귀 =================
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(600)
        check('G2 공적 영구 저장(새로고침)', await pg.evaluate("YJ.meta().merits") > 0)
        await pg.click('#btnNew')
        await pg.wait_for_timeout(300)
        if await pg.is_visible('#modalWrap'):
            await pg.click('#mxYes')
        await pg.wait_for_timeout(600)
        snap2 = await pg.evaluate("({clock:YJ.state.clock, p:YJ.counts().p, hero:YJ.state.squads[0].hero})")
        await pg.evaluate("YJ.save()")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(700)
        cont = await pg.is_visible('#btnContinue')
        await pg.click('#btnContinue')
        await pg.wait_for_timeout(900)
        after2 = await pg.evaluate("({clock:YJ.state.clock, p:YJ.counts().p, hero:YJ.state.squads[0].hero})")
        check('G3 저장/이어하기 복원', cont and after2['p'] == snap2['p'] and after2['hero'] == snap2['hero'], f'{snap2} → {after2}')
        # v1 세이브 호환
        await pg.evaluate("""()=>{ const d=JSON.parse(localStorage.getItem('yj_save_v1'));
          delete d.events; delete d.nextEvent; delete d.eventSeq; delete d.aiMarches; delete d.marchSeq; delete d.perks;
          d.stats={cap:0,wins:0,losses:0,battles:0,ruins:0}; localStorage.setItem('yj_save_v1', JSON.stringify(d)); return true; }""")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(500)
        await pg.click('#btnContinue')
        await pg.wait_for_timeout(800)
        v1ok = await pg.evaluate("({inGame:document.querySelector('#scrGame').classList.contains('active'), clock:YJ.state.clock, pf:!!YJ.state.perks})")
        check('G4 v1 세이브 호환', v1ok['inGame'] and v1ok['clock'] > 0, v1ok)
        # 뒤로가기 가드
        before_url = pg.url
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(500)
        guard = await pg.evaluate("({state:history.state, url:location.href})")
        check('G5 뒤로가기 가드', guard['url'] == before_url and guard['state'] and guard['state'].get('yj') == 'guard', guard)
        # PWA
        pwa = await pg.evaluate("""async () => {
          const r = {};
          r.manifest = document.querySelector('link[rel=manifest]')?.href || '';
          r.theme = document.querySelector('meta[name=theme-color]')?.content || '';
          r.sw = !!(navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
          const mf = await fetch('manifest.webmanifest').then(x => x.json()).catch(() => null);
          r.icons = mf ? mf.icons.map(i => i.src) : [];
          const st = {}; for (const ic of r.icons) st[ic] = (await fetch(ic)).status;
          r.iconStatus = st; r.name = mf ? mf.name : '';
          return r; }""")
        check('G6 PWA manifest/아이콘', pwa['name'] == '삼국지-꼬마영지전' and all(v == 200 for v in pwa['iconStatus'].values()) and len(pwa['iconStatus']) >= 4, pwa['iconStatus'])
        check('G7 서비스워커 등록', pwa['sw'])

        # ================= H. 레이아웃 (전투+경보+타일카드 동시) =================
        await pg.evaluate("YJ.speed(3)")
        home2 = await pg.evaluate("(()=>{const i=YJ.state.tiles.findIndex(t=>t.t==='base'&&t.owner==='p');return {x:i%21,y:Math.floor(i/21)}})()")
        tgt = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner!=='p' && g.canAttack(s,x,y).ok) return {x,y}; } return null; }""")
        await pg.evaluate("(t)=>{const s=YJ.state.ai.find(a=>a.alive); YJ.game.startAiMarch(s, t.x, t.y, {dur: 8});}", home2)
        if tgt:
            await pg.evaluate("(t)=>YJ.send(0,t.x,t.y)", tgt)
        for _ in range(80):
            await pg.wait_for_timeout(150)
            if await pg.evaluate("(()=>{const b=YJ.battle();return !!(b&&!b.done)})()"): break
        await pg.evaluate("(t)=>YJ.select(t.x,t.y)", home2)
        await pg.wait_for_timeout(250)
        cardvis = await pg.is_visible('#tileCard')
        ov = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'game-844x390.png'))
        check('H1 844×390 넘침 없음(전투+경보+카드)', len(ov) == 0 and cardvis, json.dumps(ov[:4], ensure_ascii=False))
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(600)
        ov2 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'game-390x844.png'))
        check('H2 390×844 넘침 없음', len(ov2) == 0, json.dumps(ov2[:3], ensure_ascii=False))
        await pg.set_viewport_size({'width': 1280, 'height': 800})
        await pg.wait_for_timeout(600)
        ov3 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'game-1280x800.png'))
        check('H3 1280×800 넘침 없음', len(ov3) == 0, json.dumps(ov3[:3], ensure_ascii=False))

        # ================= I. 확장성·에러 =================
        ext = await pg.evaluate("""() => {
          YD.registerEvent({ id:'test_event', name:'시험 이벤트', icon:'🧪', weight:1, desc:'확장 테스트',
            defense:{unit:'spear',count:5,level:1}, rewards:[{type:'res',res:'food',amount:[10,20]}] });
          const ev = YJ.game.spawnEvent('test_event');
          return { n: YD.EVENTS.length, ev: !!ev, inList: YD.EVENTS.some(e=>e.id==='test_event') };
        }""")
        check('I1 이벤트 데이터 확장', ext['ev'] and ext['inList'], ext)
        errs = await pg.evaluate("window.__YJ_ERRS")
        check('I2 페이지 에러 0', len(errs) == 0, errs[:3])
        check('I3 콘솔 error 0', len([l for l in logs if l.startswith('error') or l.startswith('PAGEERROR')]) == 0, logs[:3])
        check('I4 HTTP 4xx/5xx 0', len(http_errs) == 0, http_errs[:3])

        await b.close()
    httpd.shutdown()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== {ok}/{len(results)} PASS ===')
    if ok != len(results):
        print('실패:', [n for n, o, _ in results if not o])
        return 1
    return 0

sys.exit(asyncio.run(main()))
