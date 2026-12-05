#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v3 — Playwright 검증 (로컬 빌드)

검증 항목
  A. 타이틀 · 공적 표시 · 신규 메뉴(공적 상점/도감) · 영웅 초상화
  B. 도트 미니 전장 (캔버스 렌더 · 애니메이션 · 데미지 숫자 · 분노 스킬 컷인)
  C. Web Audio 효과음 (컨텍스트 · 음소거 토글 · 저장)
  D. AI 행군 화살표 · 경보 배너 · 방어 주둔 · 실제 AI 교전 결산
  E. 돌발 이벤트 (생성 · 타일 카드 · 공략 → 보물/영웅/자원 보상)
  F. 회차 메타 (공적 지급/저장 · 공적 상점 · 특전 적용 새 게임 · 도감)
  G. v1 회귀 (저장/이어하기 · v1 세이브 호환 · 뒤로가기 가드 · PWA · 레이아웃 · 에러 0)
  V. v3 비주얼 (도트 지형 캐시·국경선·행군 모션·병종 스프라이트·미니 전장 색·셰이크·컷인·UI 프레임·계절 스킨·버전)
출력: preview/v3/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v3')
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
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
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
        await pg.screenshot(path=os.path.join(OUT, 'title-390x844.png'))
        check('A1 타이틀 + 새 게임', await pg.is_visible('#scrTitle') and await pg.is_visible('#btnNew'))
        check('A2 공적 상점/도감 버튼', await pg.is_visible('#btnShop') and await pg.is_visible('#btnCodex'))
        ov_title = await pg.evaluate("YJ.overflow()")
        check('A2b 세로 첫 화면 넘침 0', len(ov_title) == 0, json.dumps(ov_title[:3], ensure_ascii=False))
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
        await pg.screenshot(path=os.path.join(OUT, 'battle-390x844.png'))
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
                    await pg.screenshot(path=os.path.join(OUT, 'skill-cutin-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'alarm-390x844.png'))
        # AI 도착 → 방어전
        aiBattle = None
        for _ in range(100):
            await pg.wait_for_timeout(200)
            aiBattle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{kind:b.kind,pSide:b.pSide,title:document.querySelector('#bcTitle').textContent,done:b.done}:null})()")
            if aiBattle and aiBattle['kind'] == 'ai': break
        check('D7 AI 실제 교전(방어전)', aiBattle and aiBattle['kind'] == 'ai' and aiBattle['pSide'] == 'b', aiBattle)
        check('D8 방어전 표기', aiBattle and aiBattle['title'] in ('방어전', '승리!', '패배…'), aiBattle['title'] if aiBattle else None)
        if aiBattle and aiBattle['kind'] == 'ai':
            await pg.screenshot(path=os.path.join(OUT, 'defense-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'event-390x844.png'))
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
            await pg.screenshot(path=os.path.join(OUT, 'event-reward-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'result-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'codex-390x844.png'))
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
        await pg.screenshot(path=os.path.join(OUT, 'shop-390x844.png'))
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
        check('G6 PWA manifest/아이콘', (pwa['name'] or '').startswith('삼국지-꼬마영지전') and all(v == 200 for v in pwa['iconStatus'].values()) and len(pwa['iconStatus']) >= 4, pwa['iconStatus'])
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
        await pg.screenshot(path=os.path.join(OUT, 'game-390x844.png'))
        check('H1 390×844 세로 넘침 없음(전투+경보+카드)', len(ov) == 0 and cardvis, json.dumps(ov[:4], ensure_ascii=False))
        await pg.set_viewport_size({'width': 1280, 'height': 800})
        await pg.wait_for_timeout(700)
        ov2 = await pg.evaluate("YJ.overflow()")
        pc = await pg.evaluate("() => { const r=document.querySelector('#app').getBoundingClientRect(); return { w: Math.round(r.width), x: Math.round(r.x), vw: innerWidth }; }")
        await pg.screenshot(path=os.path.join(OUT, 'game-1280x800.png'))
        check('H2 PC 1280×800 세로 프레임(중앙·최대 460px)', len(ov2) == 0 and pc['w'] <= 460 and abs((pc['x'] + pc['w'] / 2) - pc['vw'] / 2) < 3, {'ov': ov2[:3], 'pc': pc})
        await pg.set_viewport_size({'width': 844, 'height': 390})
        await pg.wait_for_timeout(600)
        ov3 = await pg.evaluate("YJ.overflow()")
        await pg.screenshot(path=os.path.join(OUT, 'rotated-844x390.png'))
        check('H3 가로 회전(844×390) 넘침 없음', len(ov3) == 0, json.dumps(ov3[:3], ensure_ascii=False))


        # ================= V. v3 비주얼 =================
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.evaluate("YJ.newGame(777); YJUI.startGame();")
        await pg.wait_for_timeout(800)
        await pg.evaluate("()=>{YJ.state.ai.forEach(a=>{a.next=1e6});YJ.state.aiMarches=[];}")
        art_ready = await pg.evaluate("YJUI.unitArtReady()")
        check('V1 병종 스프라이트 8종 로드(256px)', len(art_ready) == 4 and all(x[1] and x[2] == 256 for x in art_ready), art_ready)
        tc = await pg.evaluate("YJUI.terrainCount()")
        check('V2 도트 지형 타일 캐시 생성', tc >= 18, f'{tc}종')

        # 지도 캔버스 색 다양성 (단색 네모 → 픽셀 아트)
        div = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const d=x.getImageData(0,0,c.width,c.height).data; const set=new Set();
          for(let i=0;i<d.length;i+=4*7){ if(d[i+3]<20) continue; set.add((d[i]>>3)+','+(d[i+1]>>3)+','+(d[i+2]>>3)); }
          return set.size; }""")
        check('V3 지도 색상 다양성(픽셀 아트)', div >= 120, f'{div}색')

        # 영토 국경선: 세력색 픽셀이 지도에 존재
        borders = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const d=x.getImageData(0,0,c.width,c.height).data; let hits=0;
          const want=[63,196,106];
          for(let i=0;i<d.length;i+=4){ if(d[i+3]<100) continue;
            if(Math.abs(d[i]-want[0])<46 && Math.abs(d[i+1]-want[1])<46 && Math.abs(d[i+2]-want[2])<46) hits++; }
          return hits; }""")
        check('V4 영토 국경선 렌더(세력색)', borders > 250, f'{borders}px')

        # 지도 청동 프레임
        frame = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const d=x.getImageData(0,0,c.width,c.height).data; let hits=0;
          for(let i=0;i<d.length;i+=4){ if(d[i+3]<100) continue;
            if(Math.abs(d[i]-169)<26 && Math.abs(d[i+1]-131)<26 && Math.abs(d[i+2]-74)<26) hits++; }
          return hits; }""")
        check('V5 청동 지도 프레임', frame > 400, f'{frame}px')

        # 행군 모션: 출진 중 부대 주변 픽셀이 프레임마다 변한다 (보행 바운스 + 흙먼지)
        await pg.evaluate("YJ.give({food:2000,wood:2000,iron:2000,scroll:2000});YJ.speed(2)")
        far = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad(); let best=null;
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue;
            if(!g.canAttack(s,x,y).ok) continue; const d=Math.abs(s.x-x)+Math.abs(s.y-y); if(!best||d>best.d) best={x,y,d}; }
          return best; }""")
        await pg.evaluate("(t)=>YJ.send(0,t.x,t.y)", far)
        await pg.wait_for_timeout(260)
        mhash = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const r=c.getBoundingClientRect(); const sq=YJ.state.squads[0];
          if(!sq.march) return null;
          const m=sq.march, k=Math.min(1, m.t/m.dur);
          const p=YJ.tileScreen(m.from.x + (m.to.x-m.from.x)*k, m.from.y + (m.to.y-m.from.y)*k);
          const dpr=c.width/r.width; const w=Math.round(72*dpr), h=Math.round(72*dpr);
          const d=x.getImageData(Math.max(0,Math.round((p.x)*dpr-w/2)),Math.max(0,Math.round((p.y)*dpr-h/2)),w,h).data;
          let hsh=0, col=new Set();
          for(let i=0;i<d.length;i+=4){ if(d[i+3]<40) continue; col.add((d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4)); hsh=(hsh*31+d[i]+d[i+1]*3+d[i+2]*7)%1000003; }
          return {hash:hsh, colors:col.size, march:true}; }""")
        await pg.wait_for_timeout(320)
        mhash2 = await pg.evaluate("""() => { const c=document.querySelector('#map'); const x=c.getContext('2d');
          const r=c.getBoundingClientRect(); const sq=YJ.state.squads[0];
          if(!sq.march) return null;
          const m=sq.march, k=Math.min(1, m.t/m.dur);
          const p=YJ.tileScreen(m.from.x + (m.to.x-m.from.x)*k, m.from.y + (m.to.y-m.from.y)*k);
          const dpr=c.width/r.width; const w=Math.round(72*dpr), h=Math.round(72*dpr);
          const d=x.getImageData(Math.max(0,Math.round((p.x)*dpr-w/2)),Math.max(0,Math.round((p.y)*dpr-h/2)),w,h).data;
          let hsh=0, col=new Set();
          for(let i=0;i<d.length;i+=4){ if(d[i+3]<40) continue; col.add((d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4)); hsh=(hsh*31+d[i]+d[i+1]*3+d[i+2]*7)%1000003; }
          return {hash:hsh, colors:col.size, march:true}; }""")
        check('V6 행군 부대 모션(프레임 변화)', mhash and mhash2 and mhash['hash'] != mhash2['hash'], f"{mhash and mhash['hash']} → {mhash2 and mhash2['hash']}")
        await pg.screenshot(path=os.path.join(OUT, 'march-390x844.png'))

        # 전투: 병종 스프라이트 색 · 셰이크 · 컷인
        await pg.evaluate("""()=>{ const sq=YJ.state.squads[0]; sq.count=6; sq.level=1; sq.hp=null; sq.march=null; sq.state='idle';
          YJ.state.heroesOwned=['zhugeliang']; sq.hero='zhugeliang'; YJ.state.activeBattle=null; YJ.game.emit('change'); }""")
        await pg.wait_for_timeout(300)
        longt = await pg.evaluate("""() => { const g=YJ.game, s=g.activeSquad(); let best=null;
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue;
            if(!g.canAttack(s,x,y).ok) continue; const p=g.tilePower(x,y); if(!best||p>best.p) best={x,y,p}; }
          return best; }""")
        await pg.evaluate("(t)=>YJ.send(0,t.x,t.y)", longt)
        battle3 = None
        for _ in range(160):
            await pg.wait_for_timeout(100)
            battle3 = await pg.evaluate("(()=>{const b=YJ.battle();return b?{t:b.t,done:b.done,dur:b.tl.dur,sk:b.tl.events.filter(e=>e.type==='skill').map(e=>e.t)}:null})()")
            if battle3 and battle3['t'] > 0.5 and not battle3['done']:
                break
        check('V7 v3 전투 진입(스킬 이벤트 포함)', battle3 and len(battle3['sk']) > 0, battle3)
        fcol = await pg.evaluate("""() => { const c=document.querySelector('#bcField'); const x=c.getContext('2d');
          const d=x.getImageData(0,0,c.width,c.height).data; const set=new Set();
          for(let i=0;i<d.length;i+=4){ if(d[i+3]<40) continue; set.add((d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4)); }
          return set.size; }""")
        check('V8 미니 전장 스프라이트 컬러', fcol >= 18, f'{fcol}색')
        fh = await pg.evaluate("document.querySelector('#bcField').clientHeight")
        check('V9 미니 전장 확대(>=120px)', fh >= 120, fh)
        shake = None
        for _ in range(40):
            shake = await pg.evaluate("(()=>{const b=YJ.battle(); return b&&b._bf?{shake:b._bf.shake, hitA:b._bf.hitA, hitB:b._bf.hitB, nums:b._bf.nums.length, t:b.t}:null})()")
            if shake and (shake['hitA'] >= 0 or shake['hitB'] >= 0) and shake['nums'] > 0:
                break
            await pg.wait_for_timeout(120)
        check('V10 피격 셰이크/플래시 상태', shake and (shake['hitA'] >= 0 or shake['hitB'] >= 0) and shake['nums'] > 0, shake)
        if battle3 and battle3['sk']:
            await pg.evaluate("(tt)=>{const b=YJ.battle(); b.t=Math.max(b.t, tt+0.06);}", battle3['sk'][0])
            await pg.wait_for_timeout(260)
            cut3 = await pg.evaluate("""() => { const el=document.querySelector('#skillCutin');
              const b=YJ.battle();
              return { shown: !el.hidden, src: document.querySelector('#scPortrait').getAttribute('src'),
                       sk: document.querySelector('#scSkill').textContent, bf: !!(b && b._bf && b._bf.cutin) }; }""")
            check('V11 영웅 스킬 컷인(지도 위 배너)', cut3['shown'] and '/portraits/' in cut3['src'] and len(cut3['sk']) > 0, cut3)
            check('V12 미니 전장 컷인 동시 재생', cut3['bf'], cut3['bf'])
            motion = await pg.evaluate("""() => { const b = YJ.battle(); if (!b) return null;
              const skT = (b.tl.events.filter(e => e.type === 'skill')[0] || {}).t || 4;
              b.t = 0; b._bf = null; YJBattle.draw(b);
              for (let tt = 0; tt <= Math.min(b.tl.dur, skT + 1.2); tt += 0.1) { b.t = +tt.toFixed(1); YJBattle.draw(b); }
              const m = b._bf.motion;
              return { motion: m, fieldH: document.querySelector('#bcField').clientHeight }; }""")
            check('V12b 동작 모션 4종(이동·공격·방어·기술)',
                  bool(motion) and motion['motion']['move'] > 0 and motion['motion']['attack'] > 0 and motion['motion']['guard'] > 0 and motion['motion']['skill'] > 0 and motion['motion']['hit'] > 0,
                  motion['motion'] if motion else None)
            await pg.screenshot(path=os.path.join(OUT, 'skill-cutin-390x844.png'))
            await pg.evaluate("()=>{const el=document.querySelector('#skillCutin'); el.hidden=true; el.classList.remove('show');}")
        await pg.wait_for_timeout(120)
        await pg.screenshot(path=os.path.join(OUT, 'battle-390x844.png'))

        # UI 프레임 · 계절 스킨 · 버전
        ui3 = await pg.evaluate("""() => {
          const cs = el => getComputedStyle(el);
          return {
            season: document.body.dataset.season || '',
            hudBg: cs(document.querySelector('#hud')).backgroundImage,
            panelBg: cs(document.querySelector('#drawer')).backgroundImage || cs(document.querySelector('#tabs')).backgroundImage,
            btnBg: cs(document.querySelector('.btn-primary')).backgroundImage,
            btnShadow: cs(document.querySelector('.btn-primary')).boxShadow,
            cardBorder: cs(document.querySelector('.card')).borderTopColor,
            gold: getComputedStyle(document.documentElement).getPropertyValue('--gold').trim(),
            modal: !!document.querySelector('#modal'),
          }; }""")
        check('V13 삼국지 프레임 UI(그라데이션·금테·입체 버튼)',
              'gradient' in ui3['panelBg'] and 'gradient' in ui3['btnBg'] and ui3['btnShadow'] != 'none' and ui3['gold'] == '#e8c86a',
              {'gold': ui3['gold'], 'border': ui3['cardBorder']})
        check('V14 계절 스킨(봄)', ui3['season'] == 'spring', ui3['season'])
        spring_hud = ui3['hudBg']
        await pg.evaluate("()=>{ YJ.state.clock = 910; YJ.game.emit('change'); YJUI.refreshHUD(true); }")
        await pg.wait_for_timeout(400)
        summer = await pg.evaluate("({season:document.body.dataset.season, name:YJ.game.season().name, bg:getComputedStyle(document.querySelector('#hud')).backgroundImage})")
        check('V15 계절별 HUD 색 전환(여름)', summer['season'] == 'summer' and summer['bg'] != spring_hud, {'season': summer['season'], 'name': summer['name']})
        ver = await pg.evaluate("""async () => {
          const srcs = Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src'));
          const css = Array.from(document.querySelectorAll('link[rel=stylesheet]')).map(l => l.getAttribute('href')).find(h => /style\.css/.test(h)) || '';
          const sw = await fetch('sw.js').then(r => r.text());
          const rd = await fetch('README.md').then(r => r.text()).catch(() => '');
          return { v3scripts: srcs.every(s => /\\?v=3$/.test(s)), css3: /\\?v=3$/.test(css), cache3: /yj-v3/.test(sw), readme: /v3/.test(rd) }; }""")
        check('V16 버전 v3 · 캐시 yj-v3 · 문서 갱신', ver['v3scripts'] and ver['css3'] and ver['cache3'], ver)
        await pg.screenshot(path=os.path.join(OUT, 'summer-390x844.png'))
        await pg.wait_for_timeout(300)


        # ================= W. v3.1 세로 타이틀 · 튜토리얼 · 장착/합류 =================
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.evaluate("localStorage.removeItem('yj_tut_v1')")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(900)
        title = await pg.evaluate("""() => {
          const box = el => { const r = el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; };
          const art = box(document.querySelector('.title-art'));
          const btns = box(document.querySelector('.title-btns'));
          const lords = box(document.querySelector('.title-lords'));
          const hit = (a,b) => !(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y);
          const sub = document.querySelector('.title-sub');
          const logo = document.querySelector('.title-logo');
          const newBtn = document.querySelector('#btnNew').getBoundingClientRect();
          return {
            overlapArtBtns: hit(art,btns), overlapArtLords: hit(art,lords),
            subLines: sub.getClientRects().length, subH: sub.getBoundingClientRect().height,
            logoW: logo.getBoundingClientRect().width, logoScroll: logo.scrollWidth,
            lordsCount: document.querySelectorAll('.title-lords .tl').length,
            lordsW: Array.from(document.querySelectorAll('.title-lords .tl')).map(e => Math.round(e.getBoundingClientRect().width)),
            newVisible: newBtn.width > 40 && newBtn.bottom <= innerHeight && newBtn.top >= 0,
            btnShopVisible: document.querySelector('#btnShop').getBoundingClientRect().width > 30,
            overflow: YJ.overflow().slice(0,5),
            vw: innerWidth, vh: innerHeight,
          }; }""")
        await pg.screenshot(path=os.path.join(OUT, 'title-390x844.png'))
        check('W1 세로 타이틀 겹침/넘침 0', len(title['overflow']) == 0 and not title['overlapArtBtns'] and not title['overlapArtLords'],
              json.dumps(title['overflow'][:3], ensure_ascii=False))
        check('W2 세로 타이틀 텍스트 줄바꿈/버튼 정상', title['subLines'] == 1 and title['subH'] < 26 and title['newVisible'] and title['btnShopVisible']
              and title['lordsCount'] == 5 and min(title['lordsW']) > 50,
              {'subLines': title['subLines'], 'lordsW': title['lordsW']})

        # 새 게임 → 튜토리얼
        await pg.click('#btnNew')
        await pg.wait_for_timeout(400)
        if await pg.is_visible('#modalWrap'):
            await pg.click('#mxYes')
        await pg.wait_for_timeout(900)
        t1 = await pg.evaluate("({vis:!document.querySelector('#tutBox').hidden, step:document.querySelector('#tutStep').textContent, ov:YJ.overflow().length})")
        await pg.screenshot(path=os.path.join(OUT, 'tutorial-390x844.png'))
        steps = []
        for i in range(3):
            await pg.click('#tutNext')
            await pg.wait_for_timeout(220)
            steps.append(await pg.evaluate("document.querySelector('#tutStep').textContent"))
        await pg.click('#tutNext')
        await pg.wait_for_timeout(300)
        t2 = await pg.evaluate("({vis:!document.querySelector('#tutBox').hidden, done:localStorage.getItem('yj_tut_v1'), btn:document.querySelector('#tutNext').textContent})")
        check('W3 4단계 튜토리얼 진행/종료', t1['vis'] and t1['step'] == '1 / 4' and steps == ['2 / 4', '3 / 4', '4 / 4'] and not t2['vis'] and t2['done'] == 'done', {'t1': t1, 'steps': steps, 't2': t2})
        check('W4 세로 게임 화면 넘침 0(튜토리얼 포함)', t1['ov'] == 0, t1['ov'])
        await pg.evaluate("YJUI.tutStart(true)")
        await pg.wait_for_timeout(200)
        tut = await pg.evaluate("document.querySelector('#tutSkip') ? !document.querySelector('#tutBox').hidden : false")
        await pg.click('#tutSkip')
        await pg.wait_for_timeout(200)
        tut2 = await pg.evaluate("({vis:!document.querySelector('#tutBox').hidden, done:localStorage.getItem('yj_tut_v1')})")
        check('W5 튜토리얼 건너뛰기', tut and not tut2['vis'] and tut2['done'] == 'done', tut2)

        # 영웅 자동 배치 + 표시
        heroes = await pg.evaluate("""()=>{ const s=YJ.state; s.heroPool=s.heroPool.filter(x=>x!=='guanyu');
          s.heroesOwned=s.heroesOwned.filter(x=>x!=='guanyu');
          const before=s.squads.map(q=>q.hero); const h=YJ.game.unlockRandomHero();
          return { hero:h&&h.id, before, squads:s.squads.map(q=>({u:q.unit,hero:q.hero})) }; }""")
        await pg.evaluate("YJUI.openDrawer('army')")
        await pg.wait_for_timeout(400)
        army = await pg.evaluate("({chips:document.querySelectorAll('.sq-hero').length, txt:document.querySelector('.sq-hero') ? document.querySelector('.sq-hero').textContent.trim() : '', open:YJUI.drawerOpen})")
        await pg.screenshot(path=os.path.join(OUT, 'army-390x844.png'))
        hero_ok = bool(heroes['hero']) and any(q['hero'] for q in heroes['squads']) and army['chips'] >= 1 and '빙의' in army['txt']
        check('W6 영웅 자동 배치 + 부대 표시', hero_ok, {'hero': heroes['hero'], 'army': army})

        # 보물 슬롯/버프
        await pg.evaluate("()=>{ YJ.game.addTreasure('chitu'); YJ.game.addTreasure('sunzi'); }")
        await pg.evaluate("YJUI.openDrawer('treasure')")
        await pg.wait_for_timeout(400)
        tre = await pg.evaluate("({act:YJ.state.treasuresActive.length, slots:document.querySelectorAll('.tre-slot').length, buff:document.querySelector('.buff-sum').textContent.trim(), open:YJUI.drawerOpen})")
        await pg.screenshot(path=os.path.join(OUT, 'treasure-390x844.png'))
        await pg.click('.tre-slot')
        await pg.wait_for_timeout(250)
        modal = await pg.evaluate("!document.querySelector('#modalWrap').hidden && document.querySelector('#modal').textContent.includes('보물')")
        await pg.evaluate("YJUI.closeModal()")
        check('W7 보물 4칸 슬롯 + 버프 요약 + 교체', tre['slots'] == 4 and tre['act'] >= 2 and '적용 중' in tre['buff'] and tre['open'] and modal, tre)

        # 같은 병종 합류
        await pg.wait_for_timeout(200)
        await pg.evaluate("""()=>{ YJ.state.buildings.barracks.lv=5; YJ.give({food:9000,wood:9000,iron:9000,scroll:9000});
          YJ.state.ai.forEach(a=>a.next=1e6); YJ.game.emit('change'); }""")
        rec = await pg.evaluate("()=>{ const a=YJ.game.recruitSquad('shield'); const b=YJ.game.recruitSquad('shield'); return {a,b,n:YJ.state.squads.length, counts:YJ.state.squads.map(s=>s.count)}; }")
        merge = await pg.evaluate("()=>{ const i=YJ.state.squads.findIndex(s=>s.unit==='shield'); const j=YJ.state.squads.findIndex((s,k)=>k!==i&&s.unit==='shield'); return {i,j,r:YJ.game.mergeSquads(i,j)}; }")
        check('W8 같은 병종 부대 합류', rec['a'] and rec['b'] and merge['r'] and merge['r']['ok'] and merge['r']['count'] >= 18, {'rec': rec['counts'], 'merge': merge['r']})

        # 합동 출진
        await pg.evaluate("()=>{ YJ.game.recruitSquad('shield'); YJ.game.recruitSquad('shield'); YJ.game.emit('change'); }")
        await pg.wait_for_timeout(250)
        cand = await pg.evaluate("""() => { const g=YJ.game;
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue;
            if(g.squadsThatCanAttack(x,y).length>=2) return {x,y,n:g.squadsThatCanAttack(x,y).length}; } return null; }""")
        joint = None
        if cand:
            await pg.evaluate("YJUI.tab='domestic'; YJUI.renderPanel(); (t)=>YJ.select(t.x,t.y)", cand)
            await pg.wait_for_timeout(300)
            btn = await pg.evaluate("({vis:!document.querySelector('#btnJoint').hidden, txt:document.querySelector('#btnJoint').textContent})")
            joint = await pg.evaluate("(t)=>YJ.game.sendJoint(t.x,t.y)", cand)
            await pg.evaluate("YJ.speed(3)")
            for _ in range(100):
                await pg.wait_for_timeout(100)
                jb = await pg.evaluate("(()=>{const b=YJ.battle();return b?{mix:b.mix&&b.mix.length, t:b.t, count:b.sq&&b.sq.count, title:document.querySelector('#bcTitle').textContent}:null})()")
                if jb and jb['t'] > 0.5:
                    break
            await pg.wait_for_timeout(200)
            await pg.screenshot(path=os.path.join(OUT, 'joint-390x844.png'))
            check('W9 합동 출진(2부대 병력 합산)', bool(joint) and joint.get('ok') and joint.get('count') >= 20 and btn['vis'] and '합동' in btn['txt'],
                  {'btn': btn, 'joint': joint and {k: v for k, v in joint.items() if k != 'mix'}})
            check('W10 합동전 연출(혼성 부대)', jb and jb.get('mix') and jb.get('mix') >= 2 and jb.get('title') in ('합동전', '승리!', '패배…'), jb)
        else:
            check('W9 합동 출진(2부대 병력 합산)', False, 'no candidate tile')
            check('W10 합동전 연출(혼성 부대)', False, 'no battle')

        # ================= M. 지도 중심(Map-first) · 바텀 시트 · 뒤로가기 · PWA 설치 요건 =================
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.evaluate("localStorage.setItem('yj_tut_v1','done')")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(800)
        await pg.click('#btnNew')
        await pg.wait_for_timeout(400)
        if await pg.is_visible('#modalWrap'):
            await pg.click('#mxYes')
        await pg.wait_for_timeout(800)
        lay = await pg.evaluate("""() => {
          const rect = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { y: Math.round(r.y), h: Math.round(r.height), b: Math.round(r.bottom) }; };
          return { hud: rect('#hud'), map: rect('#mapWrap'), tabs: rect('#tabs'), log: rect('#logBox'),
                   drawer: rect('#drawer'), open: YJUI.drawerOpen, vh: innerHeight,
                   zoom: YJUI.cam.zoom, fit: Math.round(YJUI.fit * 10) / 10, minZoom: Math.round(YJUI.minZoom * 100) / 100,
                   ov: YJ.overflow().slice(0, 3) }; }""")
        await pg.screenshot(path=os.path.join(OUT, 'mapfirst-390x844.png'))
        check('M1 지도 중심 세로(맵 70% 이상)', lay['map']['h'] / lay['vh'] >= 0.70 and lay['hud']['h'] <= 60 and lay['log']['h'] <= 26 and not lay['open'] and len(lay['ov']) == 0,
              {'mapPct': round(lay['map']['h'] / lay['vh'] * 100), 'hud': lay['hud']['h']})
        check('M2 탭 바 하단 고정 + 지도 확대(커버 핏)', lay['tabs']['b'] >= lay['vh'] - 2 and lay['zoom'] >= 1 and lay['fit'] > 20, {'tabsBottom': lay['tabs']['b'], 'fit': lay['fit']})
        # 바텀 시트 열기/닫기
        await pg.click('[data-tab="army"]')
        await pg.wait_for_timeout(420)
        d1 = await pg.evaluate("({open:YJUI.drawerOpen, h:Math.round(document.querySelector('#drawer').getBoundingClientRect().height), title:document.querySelector('#drawerTitle').textContent, ov:YJ.overflow().length})")
        await pg.screenshot(path=os.path.join(OUT, 'drawer-army-390x844.png'))
        await pg.click('[data-tab="army"]')
        await pg.wait_for_timeout(380)
        d2 = await pg.evaluate("({open:YJUI.drawerOpen, h:Math.round(document.querySelector('#drawer').getBoundingClientRect().height)})")
        check('M3 탭으로 바텀 시트 열기/같은 탭으로 닫기', d1['open'] and d1['h'] > 220 and d1['title'] == '부대' and d1['ov'] == 0 and not d2['open'] and d2['h'] < 10, {'open': d1, 'closed': d2})
        await pg.click('[data-tab="treasure"]')
        await pg.wait_for_timeout(380)
        await pg.click('#drawerClose')
        await pg.wait_for_timeout(350)
        d3 = await pg.evaluate("YJUI.drawerOpen")
        check('M4 닫기 버튼으로 시트 내리기', d3 is False, d3)
        # 뒤로가기: 시트 → 기본 화면 가드 순서
        await pg.evaluate("YJUI.openDrawer('hero')")
        await pg.wait_for_timeout(250)
        url0 = pg.url
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(450)
        b1 = await pg.evaluate("({drawer:YJUI.drawerOpen, url:location.href, guard:history.state && history.state.yj})")
        await pg.evaluate("history.back()")
        await pg.wait_for_timeout(450)
        b2 = await pg.evaluate("({toast:!document.querySelector('#toast').hidden, txt:document.querySelector('#toast').textContent, url:location.href, err:!!window.__YJ_ERRS.length})")
        check('M5 뒤로가기: 바텀 시트 먼저 닫기', (not b1['drawer']) and b1['url'] == url0 and b1['guard'] == 'guard', b1)
        check('M6 뒤로가기: 기본 화면 한 번 더 가드', b2['toast'] and '한 번 더' in b2['txt'] and b2['url'] == url0, b2)

        # PWA 설치 요건 (Chrome Android WebAPK)
        pwa = await pg.evaluate("""async () => {
          const mf = await fetch('manifest.webmanifest').then(r => r.json());
          const size = src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight, 1]); i.onerror = () => res([0, 0, 0]); i.src = src; });
          const icons = [];
          for (const ic of (mf.icons || [])) {
            const s = await size(ic.src);
            icons.push({ src: ic.src, purpose: ic.purpose, sizes: ic.sizes, actual: s });
          }
          const start = await fetch(mf.start_url || './').then(r => r.status).catch(() => 0);
          const swTxt = await fetch('sw.js').then(r => r.text());
          const reg = await navigator.serviceWorker.getRegistration();
          return { mf, icons, start, hasFetch: /addEventListener\(['"]fetch['"]/.test(swTxt), swActive: !!(reg && (reg.active || reg.installing || reg.waiting)) };
        }""")
        mf = pwa['mf']
        any_ok = any(i['purpose'] in ('any', None) and i['actual'][0] == 192 for i in pwa['icons']) and \
                 any(i['purpose'] in ('any', None) and i['actual'][0] == 512 for i in pwa['icons'])
        mask_ok = any(i['purpose'] == 'maskable' and i['actual'][0] >= 512 for i in pwa['icons'])
        apple_ok = any(i['actual'][0] == 180 for i in pwa['icons'])
        check('M7 manifest 설치 요건(id/start_url/scope/standalone/portrait)',
              mf.get('id') and mf.get('start_url') in ('./', '.') and mf.get('scope') in ('./', '.') and mf.get('display') == 'standalone' and mf.get('orientation') == 'portrait' and mf.get('name') and mf.get('short_name'),
              {k: mf.get(k) for k in ('id', 'start_url', 'scope', 'display', 'orientation')})
        check('M8 아이콘 any 192/512 + maskable 512 + 180 (실제 크기)', any_ok and mask_ok and apple_ok and all(i['actual'][2] for i in pwa['icons']),
              [(i['purpose'], i['actual'][:2]) for i in pwa['icons']])
        check('M9 start_url 200 + SW fetch 핸들러/등록', pwa['start'] == 200 and pwa['hasFetch'] and pwa['swActive'], {'start': pwa['start'], 'fetch': pwa['hasFetch'], 'sw': pwa['swActive']})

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
