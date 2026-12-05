#!/usr/bin/env python3
"""라이브 배포 검증 v7 — https://hojin8811-dev.github.io/little-acres/?v=7
유적 쟁탈전 · 유적 고유 버프 5종 · 정예 수호군/소모 · AI 유적 원정 · 겨울 패권전 · UI/PWA/PC · 스크린샷
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=7'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v7')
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
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1600)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')
        on = await pg.evaluate("""async()=>({
          v7: !!(YD.RUINS && YD.RELIC_HOLD && YD.RUIN_GUARD && YD.AI.relicScore && YD.RUINS.every(r=>r.buff && r.buff.key)),
          ruins: (YD.RUINS||[]).length,
          buffs: (YD.RUINS||[]).map(r=>r.buff.key).sort(),
          missions: Object.keys(YD.MISSIONS).length,
          stages: Object.values(YD.MISSIONS).map(m=>m.stages.length),
          fords: YD.FORDS.length,
          officers: YD.HEROES.filter(h=>h.officer).length,
          facs: YD.FACTIONS.map(f=>f.strategy),
          cache: await fetch('sw.js').then(r=>r.text()).then(t=>t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s=>s.getAttribute('src')).filter(x=>x.includes('?v='))
        })""")
        check('L2 v7 데이터 로드(유적 5·버프 5종·임무 5세력×3단계·여울 5)', on['v7'] and on['ruins'] == 5 and on['buffs'] == ['bow', 'march', 'rage', 'replenish', 'resAll']
              and on['missions'] == 5 and on['stages'] == [3, 3, 3, 3, 3] and on['fords'] == 5 and on['officers'] == 8, on)
        check('L3 라이브 캐시 yj-v7', on['cache'] == 'yj-v7', on['cache'])
        check('L4 라이브 스크립트 ?v=7', len(on['scripts']) >= 6 and all('?v=7' in x for x in on['scripts']), on['scripts'])

        cards = await pg.evaluate("Array.from(document.querySelectorAll('#titleLords [data-fac]')).map(x=>x.dataset.fac)")
        btxt = await pg.inner_text('#titleLords')
        check('L5 타이틀 5세력 + 특전', cards == ['p', 'wei', 'wu', 'dong', 'yuan'] and '전리품 +55%' in btxt and '공격 +16%' in btxt, cards)
        check('L6 커스텀 SVG 아이콘(전용 책략 포함)', await pg.evaluate("document.querySelectorAll('#tabs .tab svg use').length") == 5 and await pg.evaluate("['oath','tiger','firestorm','plunder','muster'].filter(i=>document.querySelector('#ic-'+i)).length") == 5)
        await pg.screenshot(path=os.path.join(OUT, 'live-title-390x844.png'))

        # 위 선택 → 시작
        box = await pg.locator('[data-fac="wei"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await pg.wait_for_timeout(300)
        await pg.click('#btnNew')
        await pg.wait_for_timeout(900)
        if await pg.is_visible('#modalWrap'):
            await pg.evaluate("YJ.ui.closeModal(true)")
        await pg.evaluate("YJ.start()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("YJ.ui.tutDone(true)")
        st = await pg.evaluate("({f:YJ.state.player.faction,place:YJ.state.player.place,color:YJ.state.player.color,hero:YJ.state.squads[0].hero,ai:YJ.state.ai.length,hud:document.querySelector('#hudFaction').textContent,bonus:YJ.game.factionBonus(),strat:YJ.state.strategy,list:YJ.game.strategyList().map(s=>s.id)})")
        check('L7 위 세력으로 실제 시작', st['f'] == '위' and st['place'] == '허도' and st['color'] == '#4b8bf5' and st['hero'] == 'hahoudun' and st['ai'] == 4, st)
        check('L8 위 특전 + 기본 책략 호표기', st['bonus'].get('march') == 0.94 and st['bonus'].get('craft') == 0.3 and st['strat'] == 'tiger' and st['list'] == ['fire', 'charge', 'repair', 'tiger'], {'bonus': st['bonus'], 'strat': st['strat'], 'list': st['list']})
        await pg.screenshot(path=os.path.join(OUT, 'live-game-390x844.png'))

        # AI 지휘관 — 본진 카드
        cm = await pg.evaluate("""()=>{const g=YJ.game; const list=g.commanderList(); const b=list.find(c=>c.base) || list[0];
          if(!b) return null; YJ.select(b.x,b.y);
          return {n:list.length, hero:b.hero, vis:!document.querySelector('#tileCmdr').hidden,
            txt:document.querySelector('#tileCmdr').textContent.replace(/\\s+/g,' ').trim(),
            img:(document.querySelector('#tileCmdr img')||{}).getAttribute?document.querySelector('#tileCmdr img').getAttribute('src'):''};}""")
        check('L9 라이브 — 적 본진 지휘관 카드', cm and cm['n'] >= 4 and cm['vis'] and '.webp' in (cm['img'] or '') and '생포' in cm['txt'], cm)
        await pg.screenshot(path=os.path.join(OUT, 'live-commander-390x844.png'))

        # 계절
        await pg.evaluate("YJ.season('autumn')"); await pg.wait_for_timeout(200)
        au = await pg.evaluate("({open:YJ.game.ruinsOpen(),bow:YJ.game.combatMods().bowMult,fx:document.querySelector('#seasonFx').textContent,blocked:YJ.blocked(YJ.riverTiles()[0].x,YJ.riverTiles()[0].y)})")
        check('L10 가을 강풍·유적 개방', au['open'] and abs(au['bow'] - 1.25) < 1e-9 and '화공' in au['fx'] and au['blocked'], au)
        await pg.evaluate("()=>{const g=YJ.game; g.s.clock=YD.SEASON_SEC*3-2; g._seasonIdx=2; g.s.paused=false; YJ.skip(3);}")
        await pg.wait_for_timeout(400)
        wi = await pg.evaluate("""()=>({fx:document.querySelector('#seasonFx').textContent,blocked:YJ.blocked(YJ.riverTiles()[0].x,YJ.riverTiles()[0].y),
          ice:YJ.game.isIceTile(YJ.game.tile(YJ.riverTiles()[0].x,YJ.riverTiles()[0].y)),food:YJ.game.prodMultFor('food'),
          banner:!document.querySelector('#iceBanner').hidden, btxt:document.querySelector('#iceText').textContent,
          fords:YJ.game.s.tiles.filter(t=>t.t==='ford').length})""")
        check('L11 겨울 빙판길 개방 + 개통 배너', not wi['blocked'] and wi['ice'] and '빙판길' in wi['fx'] and abs(wi['food'] - 0.7) < 1e-9 and wi['banner'] and '빙판길' in wi['btxt'] and wi['fords'] == 5, wi)
        await pg.screenshot(path=os.path.join(OUT, 'live-winter-390x844.png'))


        # ---- v6 세력 임무 (라이브) ----
        mb = await pg.evaluate("YJ.missionBar()")
        mi = await pg.evaluate("YJ.missions()")
        check('L23 라이브 — 상단 임무 바 + 3단계', mb and not mb['hidden'] and mi and mi['total'] == 3 and mi['title'] == '중원의 주인', {'bar': mb, 'title': mi and mi['title']})
        await pg.screenshot(path=os.path.join(OUT, 'live-mission-390x844.png'))
        await pg.click('#missionBar'); await pg.wait_for_timeout(350)
        check('L24 라이브 — 임무 모달 3단계·보상', await pg.evaluate("!document.querySelector('#modalWrap').hidden && document.querySelectorAll('#modal .ms-row').length === 3"))
        await pg.screenshot(path=os.path.join(OUT, 'live-mission-modal-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")
        mdone = await pg.evaluate("""()=>{const g=YJ.game,s=g.s; const b={...s.res};
          let n=10-g.countTiles('p'); for(const t of s.tiles){ if(n<=0) break; if(!t.owner){t.owner='p';n--;} }
          g.missionTick(); const m=g.missionState();
          return {stage:m.stage, food:Math.round(s.res.food-b.food), bar:YJ.missionBar().text};}""")
        check('L25 라이브 — 임무 달성 즉시 보상', mdone['stage'] == 1 and mdone['food'] >= 138, mdone)
        await pg.screenshot(path=os.path.join(OUT, 'live-mission-done-390x844.png'))

        # ---- v6 지휘관 확장 (라이브) ----
        cmg = await pg.evaluate("""()=>{const g=YJ.game; g._cm=null; const s=g.s;
          const small=g.commanderList().length;
          let k=0; s.tiles.forEach(t=>{ if(!t.owner&&k<36){t.owner='dong';t.lv=4;k++;} }); g._cm=null;
          const big=g.commanderList('dong').length;
          return {small, big};}""")
        check('L26 라이브 — 영지가 커지면 지휘관 타일 증가', cmg['big'] > 2, cmg)

        # ---- v6 토스트 큐잉 (라이브) ----
        q = await pg.evaluate("""()=>{const g=YJ.game; g.s.clock=YD.SEASON_SEC*3-2; g._seasonIdx=2; g.s.paused=false;
          for(let i=0;i<8;i++) g.tick(0.5);
          YJ.ui.toast('큐 확인', false);
          const ice=document.querySelector('#iceBanner'), t=document.querySelector('#toast');
          return {ice:!ice.hidden, toast:t.hidden, q:YJ.ui._toastQ.length};}""")
        check('L27 라이브 — 겨울 배너 중 토스트 큐잉(겹침 0)', q['ice'] and q['toast'] and q['q'] >= 1, q)
        await pg.screenshot(path=os.path.join(OUT, 'live-winter-banner-390x844.png'))

        # 전투 · 세력 전용 책략
        await pg.evaluate("YJ.season('spring'); YJ.give({food:4000,wood:4000,iron:4000,scroll:4000}); YJ.state.ai.forEach(a=>a.next=1e6);")
        t = await pg.evaluate("""() => { const g = YJ.game, s = g.activeSquad();
          for (let y=0;y<21;y++) for (let x=0;x<21;x++){ const t=g.tile(x,y); if(t.owner==='p') continue; if(g.canAttack(s,x,y).ok) return {x,y}; } return null; }""")
        await pg.evaluate("(t)=>YJ.send(0,t.x,t.y)", t)
        battle = None
        for _ in range(120):
            await pg.wait_for_timeout(100)
            battle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{done:b.done,t:b.t}:null})()")
            if battle and not battle['done']: break
        fld = await pg.evaluate(FIELD_PROBE)
        check('L12 미니 전장 렌더', bool(fld) and fld['nz'] > 500, fld)
        check('L13 책략 버튼 READY · 전용 책략 표시', await pg.is_visible('#bcStrat') and not (await pg.evaluate("document.querySelector('#bcStrat').disabled")) and (await pg.inner_text('#bcStratName')) == '호표기 돌격')
        await pg.evaluate("YJ.state.paused=true")
        await pg.click('#bcStrat')
        await pg.wait_for_timeout(250)
        su = await pg.evaluate("({n:YJ.battle().tl.strategies.filter(x=>x.side==='a').length,cd:document.querySelector('#bcStratCd').textContent,text:YJ.battle().tl.events.filter(e=>e.type==='strategy'&&e.side==='a').map(e=>e.text)[0],badge:document.querySelector('#bcStratName').textContent})")
        check('L14 호표기 돌격 발동·쿨타임', su['n'] == 1 and '호표기' in (su['text'] or '') and 's' in su['cd'], su)
        await pg.screenshot(path=os.path.join(OUT, 'live-strategy-390x844.png'))
        await pg.evaluate("YJ.state.paused=false")

        # 생포 · 등용
        cap = await pg.evaluate("YJ.game.forceCapture('yuan')")
        await pg.wait_for_timeout(400)
        check('L15 생포 모달', bool(cap) and await pg.is_visible('#capRecruit') and await pg.is_visible('#capExile'), cap)
        hid = cap['heroId'] if cap else None
        if await pg.is_visible('#capRecruit'):
            await pg.click('#capRecruit'); await pg.wait_for_timeout(350)
        check('L16 등용 → 영웅 합류', hid in (await pg.evaluate("YJ.state.heroesOwned")), hid)
        await pg.screenshot(path=os.path.join(OUT, 'live-capture-390x844.png'))

        # 세이브/이어하기 · 넘침 · 에러
        await pg.evaluate("YJ.save()")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(900)
        check('L17 이어하기', await pg.is_visible('#btnContinue'))
        await pg.click('#btnContinue'); await pg.wait_for_timeout(700)
        check('L18 불러온 세력·책략 유지', await pg.evaluate("YJ.state.player.faction") == '위' and await pg.evaluate("YJ.state.strategy") == 'tiger')
        check('L19 세로 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        errs = await pg.evaluate("YJ.errors()")
        real_logs = [l for l in logs if 'favicon' not in l.lower()]
        check('L20 콘솔 에러 0', len(errs) == 0 and len(real_logs) == 0, {'errs': errs[:2], 'logs': real_logs[:2]})
        ext = [x for x in fails if '127.0.0.1' in x or 'github.io' in x]
        check('L21 HTTP 에러 0', len(ext) == 0, ext[:2])

        # ---- v7 유적 쟁탈전 (라이브) ----
        await pg.evaluate("YJ.season('autumn'); YJ.give({food:4000,wood:4000,iron:4000,scroll:4000});")
        await pg.evaluate("""()=>{const g=YJ.game; g.s.clock=YD.SEASON_SEC*2+300; g._seasonIdx=2;
          g.tile(10,10).owner='p'; g.tile(7,10).owner='p'; g.tile(10,7).owner='p'; YJ.ui.refreshHUD(true); YJ.select(10,10);}""")
        await pg.wait_for_timeout(450)
        rl = await pg.evaluate("""()=>{const el=document.querySelector('#relicBar'), rel=document.querySelector('#tileRelic');
          return {bar:!el.hidden, txt:el.textContent.replace(/\\s+/g,' ').trim(), h:Math.round(el.getBoundingClientRect().height),
            relic:rel&&!rel.hidden, rtxt:rel?rel.textContent.replace(/\\s+/g,' ').trim():'',
            lv:document.querySelector('#tileLv').textContent,
            buff:YJ.game.relicBuff('p')};}""")
        check('L28 라이브 — 유적 바(보유 수·버프) + 타일 카드 고유 버프', rl['bar'] and '유적 3/5' in rl['txt'] and '자원 +25%' in rl['txt']
              and rl['relic'] and '천하의 조정' in rl['rtxt'] and rl['buff']['count'] == 3, rl)
        await pg.screenshot(path=os.path.join(OUT, 'live-relic-390x844.png'))
        await pg.evaluate("document.querySelector('#relicBar').click()")
        await pg.wait_for_timeout(350)
        check('L29 라이브 — 유적 현황 모달(5곳·겨울 규칙)', await pg.evaluate("document.querySelectorAll('#modal .rl-row').length") == 5
              and '겨울' in await pg.inner_text('#modal'))
        await pg.screenshot(path=os.path.join(OUT, 'live-relic-modal-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")
        gd = await pg.evaluate("""()=>{const g=YJ.game; g.newGame(9901,'p'); g.s.paused=true;
          const a=g.tileDefenseForce(g.tile(10,10),10,10); g.s.clock=1800; const b=g.tileDefenseForce(g.tile(10,10),10,10);
          const ai={}; g.s.ai.forEach(x=>{x.power=90;}); g.s.clock=1900; g.aiRelicTick(30);
          return {a:{c:a.count,l:a.level}, b:{c:b.count}, marches:(g.s.aiMarches||[]).filter(m=>m.relic).length};}""")
        check('L30 라이브 — 정예 수호군이 시간에 따라 강해지고 AI가 유적 원정군을 보낸다', gd['a']['c'] >= 50 and gd['a']['l'] >= 3 and gd['b']['c'] > gd['a']['c'] and gd['marches'] >= 1, gd)
        wh = await pg.evaluate("""()=>{const g=YJ.game; g.newGame(9902,'p'); g.s.paused=true; g.s.clock=2760; g._seasonIdx=3;
          [[10,10],[7,10],[13,10]].forEach(([x,y])=>{g.tile(x,y).owner='p';});
          g.relicHoldState(); g.s.relicHold.t=100; YJ.ui.refreshHUD(true);
          const h=g.relicHoldState(); return {team:h.team, need:h.need, cls:document.querySelector('#relicBar').className,
            txt:document.querySelector('#relicBar').textContent.replace(/\\s+/g,' ').trim()};}""")
        check('L31 라이브 — 겨울 패권 카운트다운(3개·4분)', wh['team'] == 'p' and wh['need'] == 240 and 'holding' in (wh['cls'] or '') and '패권' in wh['txt'], wh)
        await pg.screenshot(path=os.path.join(OUT, 'live-relic-hold-390x844.png'))

        # PC
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg2 = await ctx2.new_page()
        await pg2.goto(URL + '&new=1&seed=4242', wait_until='networkidle'); await pg2.wait_for_timeout(1400)
        await pg2.evaluate("YJ.ui.tutDone(true)")
        await pg2.wait_for_timeout(300)
        aside = await pg2.evaluate("getComputedStyle(document.querySelector('#pcAside')).display")
        check('L22 PC 1280×800 넘침 0 · 조작 패널', len(await pg2.evaluate('YJ.overflow()')) == 0 and aside != 'none')
        await pg2.screenshot(path=os.path.join(OUT, 'live-pc-1280x800.png'))
        await ctx2.close()
        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    total = len(results)
    print(f'\n===== v7 LIVE {ok}/{total} PASS =====', flush=True)
    for name, o, d in results:
        if not o: print(f'FAIL {name} — {d}', flush=True)
    return 0 if ok == total else 1

if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
