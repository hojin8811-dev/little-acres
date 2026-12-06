#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v8 — Playwright 검증 (로컬 빌드)

검증 항목
  A. 타이틀 · 5세력 카드 실제 선택(특전 표시·기억) · 세력별 아트/문구
  B. 5세력 실제 플레이(군주·거점·초기 영웅·컬러·AI 4세력) + 세력 고유 특전
  C. 계절 지형/전장 변수(봄 행군·여름 식량·가을 강풍/유적·겨울 식량/빙판길)
  D. 군주 책략 1버튼(화공·일제 돌격·급속 정비, 쿨타임, 전세 역전)
  E. 적 장수 생포 → 등용/추방 모달, 도감, 자동 배치, 보상
  F. 저장/불러오기 · v3 세이브 호환
  G. v3 회귀(드로어·타일카드·미니전장·AI 행군·이벤트·PWA·사운드·튜토리얼)
  H. UI 아이콘(인라인 SVG) · 넘침 0 · 콘솔/HTTP 에러 0
  I. v5 AI 수비 지휘관 — 본진/정예 배치 · 분노 스킬 · 격파 시 그 장수 생포 · 생포 후 제거
  J. v5 세력 전용 책략 5종 — 목록/기본 선택 · 실제 효과 · AI 방어 책략 · 버튼/아이콘
  K. v5 폴리싱 — 적 전멸 후 책략 차단 · 겨울 빙판길 배너/하이라이트/안내 · 여울
  L. 밸런스 시뮬 결과(preview/v8/balance.json) 회귀 — 30분 편차 30% 이내 · 유적 승리는 겨울에만 · 45분 페이싱
  M. v6 세력별 임무 3단계 — 상단 임무 바 · 달성 즉시 보상 · 완수 모달 · 세이브 유지
  N. v6 AI 지휘관 확장 — 영지가 커지면 지휘관 타일 증가 · 생포 시 사라짐
  O. v6 UI 마감 — 겨울 개통 배너와 토스트 큐잉(겹침 0) · 임무 바 넘침 0
  P. v7 유적 고유 버프 5종 — 자원·행군·병력 회복·궁병/화공·분노 실제 계산 반영 · AI도 받는다
  Q. v7 유적 쟁탈 — 정예 수호군 · 소모(grind) · 주인별 수비 · AI 유적 원정 · 겨울 패권 카운트다운
  R. v7 UI — 유적 바/카드/현황 모달 · 점령 알림 · OS 이모지 0(문장부호·한자 제외)
  T. v8 출정 구성 — 타이틀 초기 병종 4종 · 시작 영웅 후보 · 선택값이 1부대/대장간에 반영
  U. v8 대장간 — 부대 선택 칩 · '{병종} 장착 중' 배지 · 무기/보물 이름 미중복 · 옛 세이브 호환
  V. v8 전투 연출 — 병사(28~34px)보다 장수(44~50px)가 큰 비율 · 발밑 정렬
출력: preview/v8/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, json, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v8')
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

async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html?v=8'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        # ================= A. 타이틀 · 5세력 선택 =================
        await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(900)
        await pg.evaluate("YJMeta.reset(); try{localStorage.removeItem('yj_faction_v1')}catch(e){}")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(900)
        await pg.evaluate("YJ.ui.tutDone(true)")
        await pg.screenshot(path=os.path.join(OUT, 'title-390x844.png'))
        check('A1 타이틀 · 새 게임 버튼', await pg.is_visible('#scrTitle') and await pg.is_visible('#btnNew'))
        cards = await pg.evaluate("Array.from(document.querySelectorAll('#titleLords [data-fac]')).map(x=>x.dataset.fac)")
        check('A2 5세력 카드', cards == ['p', 'wei', 'wu', 'dong', 'yuan'], cards)
        bonus_txt = await pg.inner_text('#titleLords')
        check('A3 카드마다 고유 특전 표시(v6 수치)', all(t in bonus_txt for t in ['등용 +25%', '행군 +6%', '궁병 +12%', '전리품 +55%', '자원 +25%']), bonus_txt.replace('\n', ' ')[:120])
        check('A4 세로 타이틀 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0)
        # 실제 탭으로 위 선택
        box = await pg.locator('[data-fac="wei"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await pg.wait_for_timeout(250)
        sel = await pg.evaluate("({sel:YJ.ui.factionSel,label:document.querySelector('#btnNewLabel').textContent,stored:localStorage.getItem('yj_faction_v1'),flag:document.querySelector('#artFlag').textContent,main:document.querySelector('#artMain').src.split('/').pop()})")
        check('A5 위 카드 탭 선택', sel['sel'] == 'wei' and '위' in sel['label'] and sel['stored'] == 'wei', sel)
        check('A6 선택 세력 아트/깃발 반영', sel['flag'] == '위' and sel['main'] == 'caocao.webp', sel)
        await pg.screenshot(path=os.path.join(OUT, 'title-weichoose-390x844.png'))
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(800)
        check('A7 선택 세력 기억(새로고침)', await pg.evaluate("YJ.ui.factionSel") == 'wei')
        check('A8 타이틀 공적/도감/규칙', await pg.is_visible('#btnShop') and await pg.is_visible('#btnCodex') and await pg.is_visible('#btnHelp'))

        # PC 타이틀
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg2 = await ctx2.new_page()
        await pg2.goto(base, wait_until='networkidle'); await pg2.wait_for_timeout(700)
        check('A9 PC(1280×800) 타이틀 넘침 0', len(await pg2.evaluate('YJ.overflow()')) == 0)
        await pg2.screenshot(path=os.path.join(OUT, 'title-1280x800.png'))
        await ctx2.close()

        # ================= B. 5세력 실제 플레이 =================
        facs = await pg.evaluate("""()=>{
          const out=[]; const g=YJ.game;
          for (const f of YD.FACTIONS){
            g.newGame(424242, f.id);
            const s=g.s, base=g.baseTile('p'), sq=s.squads[0];
            out.push({id:f.id, faction:s.player.faction, place:s.player.place, color:s.player.color,
              owner:g.tile(base.x,base.y).owner, bx:base.x, by:base.y, ex:f.x, ey:f.y,
              hero:sq.hero, ai:s.ai.length, aiNames:s.ai.map(a=>a.name), over:jj(s.over),
              res:{...s.res}, max:g.squadMax(), bonus:g.factionBonus()});
          }
          function jj(o){return o?1:0}
          return out;
        }""")
        check('B1 5세력 모두 시작 가능(본진 소유 p)', all(x['owner'] == 'p' and x['bx'] == x['ex'] and x['by'] == x['ey'] for x in facs), [(x['id'], x['owner']) for x in facs])
        check('B2 세력별 군주/거점/컬러', [x['faction'] for x in facs] == ['촉', '위', '오', '동탁군', '원소군'] and facs[1]['color'] == '#4b8bf5' and facs[3]['place'] == '장안', [(x['faction'], x['place']) for x in facs])
        check('B3 세력별 초기 영웅', [x['hero'] for x in facs] == ['guanyu', 'hahoudun', 'zhouyu', 'lvbu', 'yanliang'], [x['hero'] for x in facs])
        check('B4 나머지 4세력 AI 자동 배치', all(x['ai'] == 4 for x in facs), [x['ai'] for x in facs])
        check('B5 시작 즉시 패배 없음', all(x['over'] == 0 for x in facs))
        check('B6 촉 특전(등용+25%·모집-10%·공격+16%)', facs[0]['bonus'].get('captureChance') == 0.25 and facs[0]['bonus'].get('recruitCost') == 0.10 and facs[0]['bonus'].get('atk') == 0.16, facs[0]['bonus'])
        check('B7 위 특전(행군+6%·제련-30%)', facs[1]['bonus'].get('march') == 0.94 and facs[1]['bonus'].get('craft') == 0.30, facs[1]['bonus'])
        check('B8 오 특전(궁병+12%·수비+14%)', facs[2]['bonus'].get('bow') == 0.12 and facs[2]['bonus'].get('defense') == 0.14, facs[2]['bonus'])
        check('B9 동탁 특전(전리품+55%·약탈보충14%·공격10%)', facs[3]['bonus'].get('loot') == 0.55 and facs[3]['bonus'].get('replenish') == 0.14 and facs[3]['bonus'].get('atk') == 0.10, facs[3]['bonus'])
        check('B10 원소 특전(시작자원+25%·병사+3)', facs[4]['res']['food'] == 275 and facs[4]['max'] == 15, {'res': facs[4]['res'], 'max': facs[4]['max']})
        # 실제 비용/수비 반영
        bonus = await pg.evaluate("""()=>{
          const g=YJ.game, out={};
          g.newGame(1,'p'); g.s.paused=true; g.s.res.food=1000; g.s.buildings.barracks.lv=3; const before=g.s.res.food; g.recruitSquad('shield'); out.shuRecruit=Math.round(before-g.s.res.food);
          g.newGame(1,'wei'); out.weiCraft=g.craftCost().iron; out.weiMarch=g.factionBonus().march;
          g.newGame(1,'wu'); const b=g.baseTile('p'); out.wuDef=g.tileDefenseForce(g.tile(b.x,b.y),b.x,b.y).count; out.wuBow=g.combatMods().bowMult; out.wuDefMul=g.defMul('p');
          g.newGame(1,'dong'); out.dongLoot=g.captureLoot({lv:3});
          return out;
        }""")
        check('B11 촉 모집 비용 10% 감소', bonus['shuRecruit'] == 72, bonus)
        check('B12 위 제련 철 30% 감소', bonus['weiCraft'] == 28, bonus)
        check('B13 오 본진 수비 +14%', abs(bonus['wuDefMul'] - 1.14) < 1e-9 and abs(bonus['wuBow'] - 1.12) < 1e-9 and bonus['wuDef'] == 14, bonus)
        check('B14 동탁 전리품 +55%', bonus['dongLoot']['food'] == 31, bonus['dongLoot'])

        # ================= C. 계절 =================
        await pg.evaluate("YJ.newGame(77,'p'); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(300)
        season = await pg.evaluate("""()=>{
          const g=YJ.game,s=g.s,sq=s.squads[0],b=g.baseTile('p'),t={x:b.x,y:b.y+2};
          g.s.paused=true;
          g.s.clock=1; const mSpring=g.marchTime(sq,t.x,t.y); const fSpring=g.prodMultFor('food');
          g.s.clock=YD.SEASON_SEC+1; const mSummer=g.marchTime(sq,t.x,t.y); const fSummer=g.prodMultFor('food');
          g.s.clock=YD.SEASON_SEC*2+1; const autumn={ruin:g.ruinsOpen(),bow:g.combatMods().bowMult,wind:g.season().wind};
          g.s.clock=YD.SEASON_SEC*3+1; const winter={food:g.prodMultFor('food'),ice:g.season().ice};
          g.s.treasuresOwned=['frost_lantern']; g.s.treasuresActive=['frost_lantern']; const lantern=g.prodMultFor('food');
          g.s.treasuresOwned=[]; g.s.treasuresActive=[];
          const river=YJ.riverTiles().find(r=>r.t==='river');
          const blockedAutumn=(()=>{g.s.clock=YD.SEASON_SEC*2+1; return g.isBlocked(g.tile(river.x,river.y));})();
          const blockedWinter=(()=>{g.s.clock=YD.SEASON_SEC*3+1; return g.isBlocked(g.tile(river.x,river.y));})();
          // 빙판길 점령 후 반대편 진격 가능
          const rr=YJ.riverTiles().find(r=>r.t==='river'&&r.y>0&&g.tile(r.x,r.y-1)&&!g.tile(r.x,r.y-1).owner);
          let iceRoute=false;
          if(rr){ g.s.clock=YD.SEASON_SEC*3+1; const tl=g.tile(rr.x,rr.y); tl.t='river'; tl.owner='p'; const sq=s.squads[0]; sq.x=rr.x; sq.y=rr.y; iceRoute=g.canAttack(sq,rr.x,rr.y-1).ok; tl.owner=null; sq.x=b.x; sq.y=b.y; }
          return {mSpring:+mSpring.toFixed(3),mSummer:+mSummer.toFixed(3),fSpring,fSummer,autumn,winter,lantern,blockedAutumn,blockedWinter,iceRoute,rr};
        }""")
        check('C1 봄 행군 +10%', abs(season['mSpring'] - season['mSummer'] * 0.9) < 0.002, season)
        check('C2 여름 식량 +15%', abs(season['fSummer'] - 1.15) < 1e-9 and season['fSpring'] == 1, season)
        check('C3 가을 강풍 +25% · 유적 개방', season['autumn']['ruin'] and abs(season['autumn']['bow'] - 1.25) < 1e-9, season['autumn'])
        check('C4 겨울 식량 -30%', abs(season['winter']['food'] - 0.7) < 1e-9, season['winter'])
        check('C5 하천 가을 차단 · 겨울 개방', season['blockedAutumn'] and not season['blockedWinter'], {'a': season['blockedAutumn'], 'w': season['blockedWinter']})
        check('C6 겨울 빙판길 우회 진격로', season['iceRoute'], season['rr'])
        fx = {}
        for sid, label in [('spring', '행군 +10%'), ('summer', '식량 +15%'), ('autumn', '화공·궁병 +25%'), ('winter', '빙판길')]:
            await pg.evaluate("(s)=>YJ.season(s)", sid)
            await pg.wait_for_timeout(80)
            fx[sid] = await pg.inner_text('#seasonFx')
        check('C7 상단 계절 배지 효과 요약', all(label in fx[sid] for sid, label in [('spring', '행군 +10%'), ('summer', '식량 +15%'), ('autumn', '화공·궁병 +25%'), ('winter', '빙판길')]), fx)
        await pg.evaluate("YJ.season('winter')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=os.path.join(OUT, 'winter-ice-390x844.png'))
        # 계절별 지도 색/아이스 타일
        ice = await pg.evaluate("(()=>{const t=YJ.riverTiles()[0]; const tt=YJ.game.tile(t.x,t.y); const all=YJ.game.s.tiles; return {ice:YJ.game.isIceTile(tt), type:tt.t, count:YJ.riverTiles().length, river:all.filter(x=>x.t==='river').length, ford:all.filter(x=>x.t==='ford').length}})()")
        check('C8 겨울 얼음 타일 렌더 상태', ice['ice'] and ice['count'] >= 12 and ice['ford'] == 5, ice)
        check('C9 서리 등불 겨울 식량 감소 무효', abs(season['lantern'] - 1) < 1e-9, season['lantern'])

        # ================= D. 군주 책략 =================
        flip = await pg.evaluate("""()=>{
          const A={unit:'shield',count:13,level:1}, B={unit:'spear',count:14,level:2};
          const base=YJ.sim(A,B,{}), fire=YJ.sim(A,B,{strategy:{id:'fire',side:'a'}}), charge=YJ.sim(A,B,{strategy:{id:'charge',side:'a'}});
          const bigA={unit:'shield',count:100,level:1}, bigB={unit:'spear',count:100,level:1};
          const fW=YJ.sim(bigA,bigB,{strategy:{id:'fire',side:'a'},wind:true,until:0.1}), fN=YJ.sim(bigA,bigB,{strategy:{id:'fire',side:'a'},until:0.1});
          const b0={b:{hp:fN.b.maxHp,maxHp:fN.b.maxHp}};
          const repair=YJ.sim({unit:'shield',count:14,level:1},{unit:'spear',count:14,level:2},{strategy:{id:'repair',side:'a'}});
          const repairNo=YJ.sim({unit:'shield',count:14,level:1},{unit:'spear',count:14,level:2},{});
          return {base:base.winner,fire:fire.winner,charge:charge.winner,
            fireDmg:Math.round(b0.b.hp-fN.b.hp),windDmg:Math.round(b0.b.hp-fW.b.hp),
            repairHp:Math.round(repair.a.hp),repairNoHp:Math.round(repairNo.a.hp)};
        }""")
        check('D1 화공으로 전세 역전', flip['base'] == 'b' and flip['fire'] == 'a', flip)
        check('D2 일제 돌격으로 전세 역전', flip['charge'] == 'a', flip)
        check('D3 급속 정비로 전열 회복', flip['repairHp'] > flip['repairNoHp'], {'repair': flip['repairHp'], 'none': flip['repairNoHp']})
        check('D4 가을 강풍 화공 피해 +25%', abs(flip['windDmg'] / max(1, flip['fireDmg']) - 1.25) < 0.03, flip)
        await pg.evaluate("YJ.newGame(555,'p'); YJ.start(); YJ.ui.tutDone(true); YJ.give({food:3000,wood:3000,iron:3000,scroll:3000}); YJ.state.ai.forEach(a=>a.next=1e6);")
        await pg.wait_for_timeout(200)
        await pg.click('#btnMenu'); await pg.wait_for_timeout(250)
        nbtn = await pg.evaluate("document.querySelectorAll('[data-menu-strat]').length")
        await pg.click('[data-menu-strat="repair"]'); await pg.wait_for_timeout(200)
        msel = await pg.evaluate("({s:YJ.state.strategy,primary:document.querySelector('[data-menu-strat=\"repair\"]').classList.contains('btn-primary')})")
        check('D4b 전투 전 책략 선택(메뉴)', nbtn == 4 and msel['s'] == 'repair' and msel['primary'], msel)
        await pg.evaluate("YJ.strategy('fire')")
        await pg.click('#mxClose'); await pg.wait_for_timeout(200)
        await pg.evaluate("()=>{const s=YJ.state; const sq=s.squads[0]; sq.count=40; sq.level=2; sq.hp=null; s.ai.forEach(a=>{a.power=40});}")
        target = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y);if(t.owner==='p')continue;if(g.canAttack(s,x,y).ok)return{x,y};}return null;}""")
        await pg.evaluate("(t)=>{const tl=YJ.game.tile(t.x,t.y); tl.owner='wei'; tl.lv=5;}", target)
        await pg.evaluate("(t)=>YJ.send(0,t.x,t.y)", target)
        battle = None
        for _ in range(120):
            await pg.wait_for_timeout(100)
            battle = await pg.evaluate("(()=>{const b=YJ.battle();return b?{t:+b.t.toFixed(2),done:b.done,kind:b.kind}:null})()")
            if battle and battle['t'] > 1.1: break
        check('D5 전투 카드 · 책략 버튼 READY', await pg.is_visible('#bcStrat') and not (await pg.evaluate("document.querySelector('#bcStrat').disabled")) and (await pg.inner_text('#bcStratCd')) == 'READY', battle)
        await pg.evaluate("YJ.state.paused=true")
        hp_before = await pg.evaluate("(()=>{const b=YJ.battle();const f=b.tl.frames[Math.min(b.tl.frames.length-1,Math.floor(b.t/0.1))];return {bh:f.bh,ah:f.ah}})()")
        await pg.click('#bcStrat')
        await pg.wait_for_timeout(250)
        after = await pg.evaluate("""()=>{const b=YJ.battle();const f=b.tl.frames[Math.min(b.tl.frames.length-1,Math.floor(b.t/0.1))];return {strat:b.tl.strategies,ready:b.stratReadyAt,cd:document.querySelector('#bcStratCd').textContent,dis:document.querySelector('#bcStrat').disabled,
          log:b.tl.log.filter(l=>l.strategy).length,bh:f.bh,sev:b.tl.events.filter(e=>e.type==='strategy').map(e=>e.text),tlDur:b.tl.dur, t:b.t}}""")
        check('D6 책략 발동 · 쿨타임 표시', len([x for x in after['strat'] if x.get('side') == 'a']) == 1 and after['dis'] and 's' in after['cd'], after)
        check('D7 책략 로그 · 전장 반영', after['log'] >= 1 and any('화염' in t and '피해' in t for t in after['sev']), {'before': hp_before, 'events': after['sev'][:2]})
        check('D8 쿨타임 중 재발동 차단', await pg.evaluate("YJ.game.useStrategy('fire')") is False)
        await pg.evaluate("YJ.state.paused=false")
        await pg.click('#bcStratSwitch'); await pg.wait_for_timeout(150)
        sw = await pg.evaluate("({s:YJ.state.strategy,name:document.querySelector('#bcStratName').textContent,use:document.querySelector('#bcStratUse').getAttribute('href')})")
        check('D9 책략 전환(1버튼)', sw['s'] != 'fire' and sw['use'] == '#ic-' + sw['s'], sw)
        await pg.screenshot(path=os.path.join(OUT, 'strategy-390x844.png'))
        # 전투 종료까지
        for _ in range(120):
            await pg.wait_for_timeout(100)
            done = await pg.evaluate("(()=>{const b=YJ.battle();return b?b.done:true})()")
            if done: break
        check('D10 책략 후 전투 결산', await pg.evaluate("YJ.battle() && YJ.battle().done"), None)

        # ================= E. 생포 · 등용 =================
        chance = await pg.evaluate("""()=>{
          YJ.newGame(1,'p'); const shu={base:YJ.captureChance('base',1,10,'wei'),elite:YJ.captureChance('plain',3,15,'wei'),normal:YJ.captureChance('plain',1,5,'wei')};
          YJ.newGame(1,'wei'); const wei={base:YJ.captureChance('base',1,10,'shu'),elite:YJ.captureChance('plain',3,15,'shu'),normal:YJ.captureChance('plain',1,5,'shu')};
          YJ.newGame(8888,'p'); YJ.start();
          return {shu,wei};
        }""")
        check('E1 생포 확률(본진 확정·정예 45%·촉 +25%)', chance['shu']['base'] == 1 and abs(chance['shu']['elite'] - 0.5625) < 1e-9 and abs(chance['wei']['elite'] - 0.45) < 1e-9 and chance['shu']['normal'] == 0, chance)
        # 실제 적 본진 공격 → 생포 모달
        await pg.evaluate("YJ.newGame(8888,'p'); YJ.start(); YJ.ui.tutDone(true);")
        await pg.wait_for_timeout(250)
        await pg.evaluate("""()=>{const s=YJ.state; s.ai.forEach(a=>a.next=1e6); s.speed=1;
          const sq=s.squads[0]; sq.count=320; sq.level=5; sq.hp=null; sq.x=16; sq.y=4;
          YJ.give({food:5000,wood:5000,iron:5000,scroll:5000});}""")
        await pg.evaluate("YJ.send(0,17,4)")
        cap = None
        for _ in range(150):
            await pg.wait_for_timeout(100)
            st = await pg.evaluate("({cap:YJ.pendingCapture(),over:YJ.state.over,modal:!document.querySelector('#modalWrap').hidden})")
            if st['cap'] or st['over']:
                cap = st; break
        check('E2 적 본진 격파 → 생포 발생', cap and cap['cap'] and cap['cap']['faction'] == 'wei', cap)
        check('E3 생포 모달(등용/추방)', await pg.is_visible('#capRecruit') and await pg.is_visible('#capExile'))
        modal_txt = await pg.inner_text('#modal')
        check('E4 적 장수 정보 표시', bool(cap and cap['cap'] and '등용하기' in modal_txt and '추방' in modal_txt and '분노' in modal_txt), modal_txt[:80].replace('\n', ' '))
        await pg.screenshot(path=os.path.join(OUT, 'capture-390x844.png'))
        hero_id = cap['cap']['heroId']
        # 배경/뒤로가기로 닫히지 않음
        await pg.mouse.click(12, 12); await pg.wait_for_timeout(250)
        check('E5 생포 모달은 결정 전 닫히지 않음', await pg.is_visible('#capRecruit'))
        await pg.evaluate("YJ.ui.closeModal()"); await pg.wait_for_timeout(150)
        check('E6 closeModal도 생포 모달 유지', await pg.is_visible('#capRecruit'))
        await pg.click('#capRecruit'); await pg.wait_for_timeout(400)
        owned = await pg.evaluate("YJ.state.heroesOwned")
        check('E7 등용 → 영웅 합류', hero_id in owned, owned)
        check('E8 모달 종료·게임 재개', not (await pg.is_visible('#modalWrap')) and not (await pg.evaluate("YJ.state.paused")))
        # 추방 보상
        await pg.evaluate("YJ.forceCapture('yuan')"); await pg.wait_for_timeout(250)
        before_res = await pg.evaluate("({...YJ.state.res})")
        await pg.click('#capExile'); await pg.wait_for_timeout(300)
        after_res = await pg.evaluate("({...YJ.state.res})")
        gained = {k: round(after_res[k] - before_res[k]) for k in ['food', 'iron']}
        check('E9 추방 → 식량·철 보상', gained['food'] >= 140 and gained['iron'] >= 70, gained)
        # 영입 풀 제외
        pool = await pg.evaluate("YJ.state.heroPool.filter(id=>{const h=YD.HEROES.find(x=>x.id===id);return h&&h.officer;})")
        check('E10 적 장수는 재야 영입 풀 제외', len(pool) == 0, pool)
        # 도감
        await pg.evaluate("YJ.ui.showCodex('hero')"); await pg.wait_for_timeout(250)
        cx = await pg.evaluate("({n:document.querySelectorAll('#modal .cx').length,officers:YD.HEROES.filter(h=>h.officer).length})")
        check('E11 도감에 적 장수 8인 포함', cx['n'] == 20 and cx['officers'] == 8, cx)
        await pg.screenshot(path=os.path.join(OUT, 'codex-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")

        # ================= F. 저장/불러오기 =================
        await pg.evaluate("YJ.save()")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(700)
        check('F1 이어하기 버튼 표시', await pg.is_visible('#btnContinue'))
        await pg.click('#btnContinue'); await pg.wait_for_timeout(700)
        loaded = await pg.evaluate("({f:YJ.state.player.faction,place:YJ.state.player.place,color:YJ.state.player.color,face:document.querySelector('#lordFace').src.split('/').pop(),hud:document.querySelector('#hudFaction').textContent})")
        check('F2 세력·군주·컬러 복원', loaded['f'] == '촉' and loaded['place'] == '신야' and loaded['hud'] == '촉 · 신야' and loaded['face'] == 'liubei.webp', loaded)
        # v3 세이브 호환( player/factionId 없는 세이브 )
        compat = await pg.evaluate("""()=>{const g=YJ.game; g.save(true); const d=JSON.parse(localStorage.getItem('yj_save_v1')); delete d.player; delete d.factionId; delete d.strategy; localStorage.setItem('yj_save_v1',JSON.stringify(d)); return g.load(); }""")
        check('F3 v3 세이브 호환 로드', compat is True and await pg.evaluate("YJ.state.player.faction") == '촉', compat)
        await pg.evaluate("YJ.start()")

        # ================= G. v3 회귀 =================
        await pg.wait_for_timeout(500)
        await pg.evaluate("YJ.openTab('army')"); await pg.wait_for_timeout(250)
        check('G1 드로어 열기', await pg.evaluate("YJ.ui.drawerOpen") and await pg.is_visible('#drawer'))
        await pg.evaluate("YJ.ui.closeDrawer()"); await pg.wait_for_timeout(200)
        check('G2 드로어 닫기', not (await pg.evaluate("YJ.ui.drawerOpen")))
        # 타일 선택/출진
        await pg.evaluate("YJ.setClock(10)")
        target2 = await pg.evaluate("""()=>{const g=YJ.game,s=g.activeSquad();for(let y=0;y<21;y++)for(let x=0;x<21;x++){const t=g.tile(x,y);if(t.owner==='p')continue;if(g.canAttack(s,x,y).ok)return{x,y};}return null;}""")
        await pg.evaluate("(t)=>YJ.select(t.x,t.y)", target2)
        await pg.wait_for_timeout(250)
        check('G3 타일 카드/출진 버튼', await pg.is_visible('#tileCard') and await pg.is_enabled('#btnSend'))
        await pg.click('#btnSend')
        f1 = None
        for _ in range(120):
            await pg.wait_for_timeout(100)
            bstate = await pg.evaluate("(()=>{const b=YJ.battle();return b?{t:b.t,done:b.done}:null})()")
            if bstate and bstate['t'] > 0.5: break
        f1 = await pg.evaluate(FIELD_PROBE)
        await pg.wait_for_timeout(300)
        f2 = await pg.evaluate(FIELD_PROBE)
        check('G4 미니 전장 렌더/애니메이션', f1 and f1['nz'] > 500 and f1['hash'] != f2['hash'], {'nz': f1 and f1['nz']})
        check('G5 교전 패널 표시', await pg.is_visible('#battleCard'))
        for _ in range(140):
            await pg.wait_for_timeout(100)
            if await pg.evaluate("(()=>{const b=YJ.battle();return !b||b.done})()"): break
        owner2 = await pg.evaluate("(t)=>YJ.tileOwner(t.x,t.y)", target2)
        check('G6 점령 결산', owner2 == 'p', owner2)
        # AI 행군 경보
        await pg.evaluate("()=>{const g=YJ.game; const b=g.baseTile('p'); g.startAiMarch(g.s.ai.find(a=>a.alive), b.x, b.y);}")
        await pg.wait_for_timeout(400)
        check('G7 AI 행군 경보', await pg.is_visible('#alarmBanner'))
        # 이벤트
        ev = await pg.evaluate("(()=>{const g=YJ.game; const b=g.baseTile('p'); return g.spawnEvent('turban', b.x+2, b.y).id})()")
        check('G8 돌발 이벤트 생성', await pg.evaluate("YJ.events().length") >= 1, ev)
        # 사운드
        await pg.click('#btnSound'); await pg.wait_for_timeout(100)
        check('G9 효과음 토글', await pg.evaluate("YJSfx.isMuted()") is True)
        await pg.click('#btnSound'); await pg.wait_for_timeout(100)
        # 튜토리얼
        await pg.evaluate("YJ.ui.tutStart(true)"); await pg.wait_for_timeout(200)
        check('G10 튜토리얼 표시', await pg.is_visible('#tutBox'))
        await pg.evaluate("YJ.ui.tutDone(true)")
        # PWA · 버전
        pwa = await pg.evaluate("""async()=>{const m=await (await fetch('manifest.webmanifest')).json();
          return {id:m.id,start:m.start_url,scope:m.scope,display:m.display,orientation:m.orientation,icons:m.icons.length};}""")
        check('G11 PWA 설치 요건', pwa['start'] == './' and pwa['display'] == 'standalone' and pwa['orientation'] == 'portrait' and pwa['icons'] >= 4, pwa)
        sw = await pg.evaluate("fetch('sw.js').then(r=>r.text()).then(t=>t.match(/CACHE = '([^']+)'/)[1])")
        check('G12 캐시 버전 yj-v8', sw == 'yj-v8', sw)
        ver = await pg.evaluate("Array.from(document.querySelectorAll('script[src],link[rel=stylesheet]')).map(x=>x.getAttribute('src')||x.getAttribute('href')).filter(x=>x&&x.includes('?v='))")
        rel = [x for x in ver if x and '?v=8' not in x]
        check('G13 ?v=8 버전 일괄', len(ver) >= 6 and not rel, rel)
        # 넘침
        check('G14 게임 화면 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0)
        await pg.evaluate("YJ.openTab('domestic')"); await pg.wait_for_timeout(200)
        check('G15 드로어 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0)
        await pg.screenshot(path=os.path.join(OUT, 'game-390x844.png'))
        await pg.evaluate("YJ.ui.closeDrawer()")
        # 아이콘
        icons = await pg.evaluate("""()=>({symbols:document.querySelectorAll('.svg-sprite symbol').length,
          tabs:document.querySelectorAll('#tabs .tab svg use').length,
          res:document.querySelectorAll('.hud-res .res svg use').length,
          titleBtn:document.querySelectorAll('.title-btns .btn svg use').length,
          emojiInHud:/[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/u.test(document.querySelector('#hud').textContent)})""")
        check('H1 커스텀 SVG 아이콘 세트(20+)', icons['symbols'] >= 20, icons)
        check('H2 자원·탭·타이틀 아이콘 전부 SVG', icons['res'] == 4 and icons['tabs'] == 5 and icons['titleBtn'] >= 5, icons)

        # 에러
        errs = await pg.evaluate("YJ.errors()")
        real_logs = [l for l in logs if 'favicon' not in l.lower()]
        check('H3 콘솔/페이지 에러 0', len(errs) == 0 and len(real_logs) == 0, {'errs': errs[:3], 'logs': real_logs[:3]})
        import urllib.parse
        ext = [e for e in http_errs if 'fonts.g' not in e and '127.0.0.1' in e or 'github.io' in e]
        check('H4 HTTP 에러 0', len(ext) == 0, ext[:3])

        # ================= I. v5 AI 수비 지휘관 =================
        await pg.evaluate("YJ.newGame(31337,'p'); YJ.start(); YJ.ui.tutDone(true); YJ.state.ai.forEach(a=>a.next=1e6);")
        await pg.wait_for_timeout(300)
        cmd = await pg.evaluate("""()=>{
          const g=YJ.game, s=g.s;
          const list=g.commanderList();
          const alive=s.ai.filter(a=>a.alive);
          const bases=alive.map(a=>{const b=g.baseTile(a.id); return {id:a.id, hero:g.aiCommander(a.id,g.tile(b.x,b.y),b.x,b.y), x:b.x, y:b.y};});
          const bad=list.filter(c=>{const ai=s.ai.find(a=>a.id===c.owner); return !ai || !(ai.officers||[]).includes(c.hero);});
          const wb=bases[0];
          const dw=g.tileDefenseForce(g.tile(wb.x,wb.y),wb.x,wb.y);
          const before=dw.count;
          const aiW=s.ai.find(a=>a.id===wb.id); const kept=(aiW.officers||[]).slice(); aiW.officers=[]; g._cm=null;
          const dafter=g.tileDefenseForce(g.tile(wb.x,wb.y),wb.x,wb.y);
          aiW.officers=kept; g._cm=null;
          const sim=YJ.sim({unit:'shield',count:60,level:2,mods:{}}, {unit:'cavalry',count:40,level:3,hero:wb.hero,mods:{}}, {});
          return {count:list.length, uniq:new Set(list.map(c=>c.hero)).size, list, bases, bad:bad.map(c=>c.owner+':'+c.hero),
            baseCmdr:wb, defCmd:dw.commander, before, after:dafter.count, simDur:+sim.dur.toFixed(1),
            simSkills:(sim.skills||[]).filter(x=>x.side==='b').map(x=>x.hero+':'+x.name),
            simText:(sim.events||[]).filter(e=>e.type==='skill'&&e.side==='b').map(e=>e.text)};
        }""")
        check('I1 모든 AI 본진에 지휘관 배치', len(cmd['bases']) == 4 and all(b['hero'] for b in cmd['bases']), cmd['bases'])
        check('I2 지휘관은 그 세력 장수만(중복 없음)', not cmd['bad'] and cmd['uniq'] == cmd['count'], {'bad': cmd['bad'], 'n': cmd['count'], 'uniq': cmd['uniq']})
        check('I3 지휘관 있는 본진 수비 +10%', cmd['defCmd'] and cmd['before'] > cmd['after'], {'with': cmd['before'], 'without': cmd['after']})
        check('I4 지휘관이 분노 스킬을 쓴다', len(cmd['simSkills']) >= 1 and cmd['simDur'] > 4, {'skills': cmd['simSkills'], 'text': cmd['simText'][:2]})
        # 지도 표식 + 타일 카드
        wb = cmd['baseCmdr']
        await pg.evaluate("(t)=>YJ.select(t.x,t.y)", {'x': wb['x'], 'y': wb['y']})
        await pg.wait_for_timeout(250)
        card = await pg.evaluate("""()=>{const el=document.querySelector('#tileCmdr');return {vis:!el.hidden, txt:el.textContent.replace(/\\s+/g,' ').trim(),
          img:(el.querySelector('img')||{}).getAttribute?el.querySelector('img').getAttribute('src'):'',
          def:document.querySelector('#tileDef').textContent, power:document.querySelector('#tilePower').textContent};}""")
        check('I5 타일 카드에 지휘관 초상화·생포 안내', card['vis'] and '.webp' in (card['img'] or '') and '생포' in card['txt'] and '지휘관' in card['txt'], card)
        await pg.screenshot(path=os.path.join(OUT, 'commander-card-390x844.png'))
        # 실제 방어전 — 카드 배지·제목·AI 책략 예약
        await pg.evaluate("""()=>{const g=YJ.game,s=g.s; const sq=s.squads[0]; sq.count=200; sq.level=5; sq.hp=null; sq.x=17; sq.y=3;
          s.ai.forEach(a=>a.next=1e6); g.sendSquad(0,17,4);}""")
        bt = None
        for _ in range(160):
            await pg.wait_for_timeout(100)
            bt = await pg.evaluate("(()=>{const b=YJ.battle();return b?{t:+b.t.toFixed(2),done:b.done,kind:b.kind,heroB:b.heroB,strats:(b.tl.strategies||[]).map(x=>x.id+':'+x.side),badge:document.querySelector('#bcBCmdr').textContent,vis:!document.querySelector('#bcBCmdr').hidden,title:document.querySelector('#bcTitle').textContent}:null})()")
            if bt and bt['t'] > 0.6: break
        check('I6 방어전 카드에 적 지휘관 배지·지휘관 방어전', bt and bt['vis'] and bt['heroB'] and '장료' not in bt['badge'] and '지휘관' in bt['title'], bt)
        check('I7 지휘관 방어전에 AI 세력 책략 예약', bt and any(x == 'tiger:b' for x in bt['strats']), bt and bt['strats'])
        await pg.screenshot(path=os.path.join(OUT, 'commander-battle-390x844.png'))
        # 격파 → 그 장수 생포
        cap = None
        for _ in range(160):
            await pg.wait_for_timeout(100)
            st = await pg.evaluate("({cap:YJ.pendingCapture(),over:YJ.state.over})")
            if st['cap'] or st['over']:
                cap = st; break
        check('I8 격파 시 그 지휘관을 생포', cap and cap['cap'] and cap['cap']['heroId'] == wb['hero'], {'cap': cap and cap['cap'], 'expect': wb['hero']})
        if cap and cap['cap']:
            await pg.evaluate("YJ.resolveCapture(true)"); await pg.wait_for_timeout(300)
            gone = await pg.evaluate("(()=>{const g=YJ.game; return {at:g.aiCommander('wei',g.tile(17,4),17,4), owned:g.s.heroesOwned.includes('"+wb['hero']+"'), list:g.commanderList().filter(c=>c.hero==='"+wb['hero']+"').length};})()")
            check('I9 생포한 장수는 수비대에서 사라진다', gone['at'] is None and gone['owned'] and gone['list'] == 0, gone)
        else:
            check('I9 생포한 장수는 수비대에서 사라진다', False, 'no capture')

        # ================= J. v5 세력 전용 책략 =================
        lists = await pg.evaluate("""()=>{const out={}; for (const f of YD.FACTIONS){YJ.game.newGame(1,f.id); out[f.id]={def:YJ.game.s.strategy, list:YJ.game.strategyList().map(s=>s.id)};} return out;}""")
        own = {'p': 'oath', 'wei': 'tiger', 'wu': 'firestorm', 'dong': 'plunder', 'yuan': 'muster'}
        check('J1 세력마다 공용3+전용1 = 4개, 전용이 기본', all(lists[f]['list'] == ['fire', 'charge', 'repair', own[f]] and lists[f]['def'] == own[f] for f in own), lists)
        eff = await pg.evaluate("""()=>{
          const A={unit:'shield',count:24,level:2}, B={unit:'spear',count:26,level:2};
          const base=YJ.sim(A,B,{});
          const oath=YJ.sim(A,B,{strategy:{id:'oath',side:'a'}});
          const tiger=YJ.sim(A,B,{strategy:{id:'tiger',side:'a'}});
          const fs=YJ.sim({unit:'shield',count:100,level:1},{unit:'spear',count:100,level:1},{strategy:{id:'firestorm',side:'a'},until:0.12});
          const pl=YJ.sim(A,B,{strategy:{id:'plunder',side:'a'}});
          const mu=YJ.sim(A,B,{strategy:{id:'muster',side:'a'},until:0.15});
          return {base:{w:base.winner,hp:Math.round(base.a.hp)},
            oath:{w:oath.winner,hp:Math.round(oath.a.hp),guard:oath.state.a.guard,buff:oath.state.a.buff,text:oath.events.filter(e=>e.type==='strategy').map(e=>e.text)[0]},
            tiger:{w:tiger.winner,ab:tiger.state.b.armorBreak,buff:tiger.state.a.buff,text:tiger.events.filter(e=>e.type==='strategy').map(e=>e.text)[0]},
            fs:{hp:Math.round(fs.b.hp),max:fs.b.maxHp,burn:fs.state.b.burn,text:fs.events.filter(e=>e.type==='strategy').map(e=>e.text)[0]},
            pl:{weaken:pl.state.b.weaken,text:pl.events.filter(e=>e.type==='strategy').map(e=>e.text)[0]},
            mu:{rage:mu.state.a.rage,skills:(mu.skills||[]).map(x=>x.name),text:mu.events.filter(e=>e.type==='strategy').map(e=>e.text)[0]}};
        }""")
        check('J2 도원결의 — 회복·공격·방어 3중 효과', eff['oath']['w'] == 'a' and eff['oath']['hp'] > eff['base']['hp'] and eff['oath']['guard'] and abs(eff['oath']['guard']['value'] - 0.20) < 1e-9 and '받는 피해 -20%' in eff['oath']['text'], eff['oath'])
        check('J3 호표기 돌격 — 공격/공속 + 적 방어 40% 무시', eff['tiger']['buff'] and abs(eff['tiger']['buff']['atk'] - 1.8) < 1e-9 and eff['tiger']['ab'] and abs(eff['tiger']['ab']['value'] - 0.4) < 1e-9 and '방어 40% 무시' in eff['tiger']['text'], eff['tiger'])
        check('J4 적벽화공 — 20% 화염 + 6초 연소', abs((1 - eff['fs']['hp'] / eff['fs']['max']) - 0.20) < 0.03 and eff['fs']['burn'] and '화염' in (eff['fs'].get('text') or ''), eff['fs'])
        check('J5 폭압약탈 — 피해 + 적 공격 -25%', eff['pl']['weaken'] and abs(eff['pl']['weaken']['value'] - 0.25) < 1e-9 and '적 공격 -25%' in eff['pl']['text'], eff['pl'])
        check('J6 명문총동원 — 분노 +60 즉시(스킬로 이어짐)', '분노 +60' in eff['mu']['text'] and eff['mu']['rage'] >= 70, eff['mu'])
        loot = await pg.evaluate("()=>{YJ.newGame(1,'p'); const g=YJ.game; const a=g.captureLoot({lv:3}); const b=g.captureLoot({lv:3},1.5); return {a,b};}")
        check('J7 폭압약탈 — 승리 전리품 ×1.5', loot['b']['food'] == round(loot['a']['food'] * 1.5) and loot['b']['iron'] == round(loot['a']['iron'] * 1.5), loot)
        # 메뉴·버튼·아이콘
        await pg.evaluate("YJ.ui.closeModal(true); YJ.newGame(777,'dong'); YJ.start(); YJ.ui.tutDone(true); YJ.state.ai.forEach(a=>a.next=1e6); YJ.state.paused=true;")
        await pg.wait_for_timeout(200)
        await pg.evaluate("YJ.ui.closeModal(true)")
        await pg.wait_for_timeout(150)
        await pg.click('#btnMenu'); await pg.wait_for_timeout(250)
        nbtn = await pg.evaluate("document.querySelectorAll('[data-menu-strat]').length")
        await pg.click('[data-menu-strat="plunder"]'); await pg.wait_for_timeout(150)
        await pg.click('#mxClose'); await pg.wait_for_timeout(200)
        btn = await pg.evaluate("""()=>({n:document.querySelectorAll('#bcStratName').length, name:document.querySelector('#bcStratName').textContent,
          href:document.querySelector('#bcStratUse').getAttribute('href'), own:document.querySelector('#bcStrat').classList.contains('own'),
          tip:document.querySelector('#bcStrat').title, icons:['oath','tiger','firestorm','plunder','muster'].filter(i=>document.querySelector('#ic-'+i)).length})""")
        check('J8 메뉴·전투 버튼에 전용 책략 반영', nbtn == 4 and btn['name'] == '폭압약탈' and btn['href'] == '#ic-plunder' and btn['own'] and '전리품 +50%' in btn['tip'] and btn['icons'] == 5, {'n': nbtn, **btn})
        ai_strat = await pg.evaluate("""()=>{const A={unit:'shield',count:30,level:2,mods:{}}, B={unit:'cavalry',count:24,level:2,hero:'zhangliao',mods:{}};
          const c=[{id:'tiger',t:3.5,side:'b'}];
          const tl=YJ.sim(A,B,{commands:c,strategies:c,playerSide:'a'});
          return {dur:+tl.dur.toFixed(1), text:tl.events.filter(e=>e.type==='strategy').map(e=>e.text), winner:tl.winner};}""")
        check('J9 AI도 자기 세력 책략을 쓴다(적 장수 책략)', '적 장수 책략 · 호표기 돌격' in (ai_strat['text'][0] if ai_strat['text'] else ''), ai_strat)
        # 책략 4종 순환
        cyc = await pg.evaluate("""()=>{const out=[]; for(let i=0;i<4;i++){YJ.ui.cycleStrategy(); out.push(YJ.state.strategy+':'+document.querySelector('#bcStratUse').getAttribute('href'));} return out;}""")
        check('J10 ⇄ 전환 — 전용 포함 4종 순환', len(set(cyc)) == 4 and all(c == c.split(':')[0] + ':#ic-' + c.split(':')[0] for c in cyc), cyc)
        await pg.evaluate("YJ.state.paused=false")

        # ================= K. v5 폴리싱 =================
        polish = await pg.evaluate("""()=>{
          const g=YJ.game, s=g.s; s.paused=false;
          s.squads[0].count=80; s.squads[0].level=4; s.squads[0].hp=null;
          const b=g.baseTile('p'); const t={x:b.x+2,y:b.y};
          const tl=g.tile(t.x,t.y); tl.owner='wei'; tl.lv=1;
          g.sendSquad(0,t.x,t.y);
          for(let i=0;i<40;i++) g.tick(0.25);
          const bt=s.activeBattle;
          if(!bt) return {noBattle:true};
          bt.t = bt.tl.dur;
          const over = g.canUseStrategy('fire');
          const usedOver = g.useStrategy('fire');
          bt.done=false; bt.t=Math.min(bt.tl.dur, 2); bt.tl.frames.forEach(f=>{f.bh=0;});
          const dead = g.canUseStrategy('fire');
          const usedDead = g.useStrategy('fire');
          const nStrats = (bt.tl.strategies||[]).length;
          return {over, usedOver, dead, usedDead, nStrats};
        }""")
        check('K1 전투 종료 후 책략 차단', polish.get('over', {}).get('state') == 'over' and polish.get('usedOver') is False, polish.get('over'))
        check('K2 적 전멸 후 책략 차단(0피해 방지)', polish.get('dead', {}).get('state') in ('dead', 'over') and polish.get('usedDead') is False, polish.get('dead'))
        ui_dis = await pg.evaluate("""()=>{const g=YJ.game,s=g.s; s.paused=true; const b=g.baseTile('p'); const t={x:b.x+2,y:b.y+1};
          const tl=g.tile(t.x,t.y); tl.owner='wei'; tl.lv=1; g.sendSquad(0,t.x,t.y); for(let i=0;i<40;i++) g.tick(0.25);
          const bt=s.activeBattle; if(!bt){return {noBattle:1};}
          bt.done=false; bt.t=Math.min(bt.tl.dur * 0.5, 2); bt.tl.frames.forEach(f=>{f.bh=0;}); YJ.ui.updateStrategyBtn();
          const r={dis:document.querySelector('#bcStrat').disabled, cd:document.querySelector('#bcStratCd').textContent, cls:document.querySelector('#bcStrat').className};
          s.paused=true; return r;}""")
        check('K3 책략 버튼 비활성 + "적 전멸" 표시', ui_dis.get('dis') and '적 전멸' in (ui_dis.get('cd') or '') and 'usedup' in (ui_dis.get('cls') or ''), ui_dis)
        # 겨울 빙판길 배너 + 하이라이트
        await pg.evaluate("""()=>{const g=YJ.game; g.s.paused=false; g.s.over=null; g.s.clock=YD.SEASON_SEC*3-2; g._seasonIdx=2; g.s.activeBattle=null;}""")
        await pg.evaluate("YJ.skip(3)")
        await pg.wait_for_timeout(400)
        ice = await pg.evaluate("""()=>({vis:!document.querySelector('#iceBanner').hidden, txt:document.querySelector('#iceText').textContent,
          season:YJ.game.season().id, iceTiles:YJ.game.s.tiles.filter(t=>YJ.game.isIceTile(t)).length,
          fords:YJ.game.s.tiles.filter(t=>t.t==='ford').length})""")
        check('K4 겨울 진입 시 빙판길 배너·개통 칸수 안내', ice['vis'] and ice['season'] == 'winter' and '빙판길' in ice['txt'] and ice['iceTiles'] >= 12, ice)
        await pg.screenshot(path=os.path.join(OUT, 'winter-ice-banner-390x844.png'))
        await pg.click('#iceGo'); await pg.wait_for_timeout(300)
        cam = await pg.evaluate("()=>({cx:+YJ.ui.cam.cx.toFixed(1), cy:+YJ.ui.cam.cy.toFixed(1), vis:!document.querySelector('#iceBanner').hidden})")
        check('K5 "보기" — 강가로 카메라 이동', 8 <= cam['cx'] <= 13 and 6 <= cam['cy'] <= 13 and not cam['vis'], cam)
        pix = await pg.evaluate("""()=>{const probe=()=>{const c=document.querySelector('#map');const ctx=c.getContext('2d');const d=ctx.getImageData(0,0,c.width,c.height).data;let n=0;
            for(let i=0;i<d.length;i+=16){const r=d[i],g=d[i+1],b=d[i+2]; if(b>150&&g>150&&r<200)n++;} return n;};
          YJ.ui.focus(10.5,8.5); YJ.ui.draw();
          const winter=probe();
          YJ.game.s.clock=YD.SEASON_SEC*2+100; YJ.game._seasonIdx=2; YJ.ui.setSeasonSkin('autumn'); YJ.ui.draw();
          const autumn=probe();
          YJ.game.s.clock=YD.SEASON_SEC*3+100; YJ.game._seasonIdx=3; YJ.ui.setSeasonSkin('winter'); YJ.ui.draw();
          return {winter, autumn};}""")
        check('K6 얼음 타일 하이라이트(캔버스 픽셀)', pix['winter'] > pix['autumn'] * 1.15 and pix['winter'] > 150, pix)
        it = await pg.evaluate("()=>{const g=YJ.game; const t=g.s.tiles.findIndex(x=>g.isIceTile(x)); const x=t%21,y=Math.floor(t/21); YJ.select(x,y); return {x,y,txt:document.querySelector('#tileYield').textContent, def:document.querySelector('#tileDef').textContent};}")
        check('K7 얼음 타일 카드 — 통행 안내', '빙판길' in it['txt'] and ('얼음' in it['def'] or '통행' in it['txt']), it)
        await pg.screenshot(path=os.path.join(OUT, 'winter-tile-390x844.png'))
        ford = await pg.evaluate("""()=>{const g=YJ.game; const t=g.s.tiles.findIndex(x=>x.t==='ford'); const x=t%21,y=Math.floor(t/21);
          const blocks={}; [0,1,2,3].forEach(i=>{g.s.clock=YD.SEASON_SEC*i+50; blocks[i]=g.isBlocked(g.tile(x,y));});
          YJ.select(x,y);
          return {n:g.s.tiles.filter(x=>x.t==='ford').length, blocks, title:document.querySelector('#tileName').textContent, txt:document.querySelector('#tileYield').textContent};}""")
        check('K8 여울 — 사계절 통행 · 타일 안내', ford['n'] == 5 and not any(ford['blocks'].values()) and '여울' in ford['title'] and '사계절' in ford['txt'], ford)

        # ================= N. v6 AI 지휘관 확장 =================
        cm = await pg.evaluate("""()=>{const g=YJ.game; g.newGame(515,'p'); const s=g.s;
          const small=g.commanderList('wei').length;
          let k=0; s.tiles.forEach(t=>{ if(!t.owner&&k<26){ t.owner='wei'; t.lv=4; k++; } }); g._cm=null;
          const mid=g.commanderList('wei').length;
          let k2=0; s.tiles.forEach(t=>{ if(!t.owner&&k2<40){ t.owner='wei'; t.lv=4; k2++; } }); g._cm=null;
          const big=g.commanderList('wei').length;
          const owned=g.countTiles('wei');
          const base=g.commanderList('wei').filter(c=>c.base).length;
          return {small, mid, big, owned, base, heroes:[...new Set(g.commanderList('wei').map(c=>c.hero))]};}""")
        check('N1 영지가 커지면 지휘관 타일이 늘어난다', cm['big'] > cm['mid'] > cm['small'] and cm['big'] >= 6, cm)
        check('N2 본진 지휘관은 확정 배치', cm['base'] == 1, cm['base'])
        check('N3 장수가 모자라면 돌려 맡되 고유 장수만 사용', 1 <= len(cm['heroes']) <= 4, cm['heroes'])
        cmloss = await pg.evaluate("""()=>{const g=YJ.game; const s=g.s; const list=g.commanderList('wei'); const h=list[1].hero;
          s.heroesOwned.push(h); g._cm=null; const after=g.commanderList('wei');
          return {before:list.length, after:after.length, hero:h, still:after.filter(c=>c.hero===h).length};}""")
        check('N4 그 장수를 생포하면 그의 지휘 타일이 사라진다', cmloss['still'] == 0, cmloss)
        await pg.evaluate("YJ.newGame(77,'wei'); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(300)
        await pg.evaluate("""()=>{const g=YJ.game,s=g.s; let k=0; s.tiles.forEach(t=>{ if(!t.owner&&k<40){t.owner='shu';t.lv=4;k++;} }); g._cm=null;
          const c=g.commanderList('shu').find(x=>!x.base); if(c) YJ.select(c.x,c.y);}""")
        await pg.wait_for_timeout(350)
        # ================= L. 밸런스 시뮬 결과 회귀 =================
        bpath = os.path.join(OUT, 'balance.json')
        if os.path.exists(bpath):
            bd = json.load(open(bpath))
            bs = bd.get('summary', {})
            rows = bs.get('rows', [])
            check('L1 밸런스 시뮬 15판 이상 기록', bs.get('runs', 0) >= 15 and len(rows) == 5, {'runs': bs.get('runs'), 'rows': len(rows)})
            check('L2 5세력 모두 우승/30분 1위 경험', bool(bs.get('everyone_wins')), [(r['name'], r['wins'], r['rank1_30']) for r in rows])
            check('L3 초반 자원 고갈 없음(15분 최소자원 > 0)', bool(bs.get('no_early_crush')) and all(r['early_min_res_15m'] > 0 for r in rows), [(r['name'], r['early_min_res_15m']) for r in rows])
            check('L4 AI가 무기력하지 않음(30분 AI 영지 40칸 이상)', all(r['ai_tiles_30m'] >= 40 for r in rows), [(r['name'], r['ai_tiles_30m']) for r in rows])
            check('L5 지휘관 방어전이 실제로 발생', all(r['cmdr_battles'] >= 0 for r in rows) and sum(r['cmdr_battles'] for r in rows) > 0, [(r['name'], r['cmdr_battles']) for r in rows])
            check('L6 30분 세력 포인트 편차 30% 이내', bs.get('spread', 1) <= 0.30, {'spread': bs.get('spread'), 'pts30': [(r['name'], r['pts30']) for r in rows]})
            check('L7 5세력 모두 30분 1위 경험', all(r['rank1_30'] >= 1 for r in rows), [(r['name'], r['rank1_30'], r['runs']) for r in rows])
            relic_wins = [x for x in bd.get('runs', []) if x['final'].get('over') and ('유적' in x['final']['over'].get('why', ''))]
            check('L8 유적 승리는 겨울(45분) 이후에만', bool(relic_wins) and all(x['final']['clock'] >= 2700 for x in relic_wins),
                  [x['final']['clock'] for x in relic_wins])
            check('L9 유적 쟁탈이 실제로 일어남(획득·상실·AI 유적)', all(r['relic_gain'] > 0 for r in rows) and sum(r['relic_loss'] for r in rows) > 0 and sum(r['ai_relic_gain'] for r in rows) > 0,
                  [(r['name'], r['relic_gain'], r['relic_loss'], r['ai_relic_gain']) for r in rows])
            check('L10 후반 페이싱 — 45분 이후 종료 60% 이상', bs.get('late_ratio', 0) >= 0.6,
                  {'late': bs.get('late_ratio'), 'min_end': bs.get('min_end')})
        else:
            for nm in ['L1 밸런스 시뮬 15판 이상 기록', 'L2 5세력 모두 우승/30분 1위 경험', 'L3 초반 자원 고갈 없음(15분 최소자원 > 0)', 'L4 AI가 무기력하지 않음(30분 AI 영지 40칸 이상)', 'L5 지휘관 방어전이 실제로 발생', 'L6 30분 세력 포인트 편차 30% 이내', 'L7 5세력 모두 30분 1위 경험', 'L8 유적 승리는 겨울(45분) 이후에만', 'L9 유적 쟁탈이 실제로 일어남(획득·상실·AI 유적)', 'L10 후반 페이싱 — 45분 이후 종료 60% 이상']:
                check(nm, False, 'preview/v8/balance.json 없음 — python3 scripts/sim_v7_balance.py 실행')

        await pg.wait_for_timeout(350)
        check('N5 타일 카드에 지휘관 표시', await pg.evaluate("!document.querySelector('#tileCmdr').hidden"), await pg.evaluate("document.querySelector('#tileCmdr').textContent.replace(/\\s+/g,' ').trim().slice(0,40)"))
        await pg.screenshot(path=os.path.join(OUT, 'commander-scale-390x844.png'))

        # ================= O. v6 UI 마감 — 토스트 큐잉 =================
        await pg.evaluate("YJ.newGame(2024,'wu'); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(300)
        q = await pg.evaluate("""()=>{const g=YJ.game; g.s.clock=YD.SEASON_SEC*3-3; g._seasonIdx=2;
          g.s.paused=false; for(let i=0;i<8;i++) g.tick(0.5);
          YJ.ui.toast('큐 확인용 토스트', false);
          const ice=document.querySelector('#iceBanner'), t=document.querySelector('#toast');
          const ri=ice.getBoundingClientRect(), rt=t.getBoundingClientRect();
          return {iceVis:!ice.hidden, iceTxt:document.querySelector('#iceText').textContent, toastHidden:t.hidden,
                  queued:YJ.ui._toastQ.length, iceBottom:Math.round(ri.bottom), toastTop:Math.round(rt.top)};}""")
        check('O1 겨울 진입 — 개통 배너 표시(계절 토스트는 배너가 대신)', q['iceVis'] and q['toastHidden'] and q['queued'] >= 1, q)
        await pg.screenshot(path=os.path.join(OUT, 'v7-winter-banner-390x844.png'))
        q2 = await pg.evaluate("""()=>{ document.querySelector('#iceClose').click();
          return {iceVis:!document.querySelector('#iceBanner').hidden, toastHidden:document.querySelector('#toast').hidden,
                  txt:document.querySelector('#toast').textContent, queued:YJ.ui._toastQ.length};}""")
        check('O2 배너를 닫으면 대기하던 토스트가 이어서 표시', (not q2['iceVis']) and (not q2['toastHidden']) and '큐 확인용' in (q2['txt'] or ''), q2)
        ov = await pg.evaluate("YJ.overflow()")
        check('O3 임무 바 포함 세로 넘침 0', len(ov) == 0, ov)

        # ================= P. v7 유적 고유 버프 =================
        pv = await pg.evaluate("""()=>{
          const g=YJ.game, out={};
          out.defs = YD.RUINS.map(r=>({n:r.name, key:r.buff.key, v:r.buff.value, name:r.buff.name}));
          out.keys = Array.from(new Set(out.defs.map(d=>d.key))).sort();
          g.newGame(8801,'p'); g.s.paused=true;
          const base = g.baseTile('p');
          const sq = g.s.squads[0];
          const f0 = g.production().food;
          const m0 = g.marchTime(sq, 10, 10);
          const r0 = g.modsFor('p').rageSpeed;
          g.tile(10,10).owner='p';           // 낙양 — 자원 +25%
          const f1 = g.production().food;
          g.tile(7,10).owner='p';            // 허창 — 행군 +15%
          const m1 = g.marchTime(sq, 10, 10);
          g.tile(10,13).owner='p';           // 적벽 — 분노 +25%
          const r1 = g.modsFor('p').rageSpeed;
          g.tile(10,7).owner='p';            // 건업 — 궁병/화공 +15%
          const bow1 = g.modsFor('p').bowMult, bow0 = g.modsFor(null).bowMult;
          out.resRatio = f1/f0; out.marchSpeed = m0/m1; out.rage = r1-r0; out.bow = bow1/bow0;
          out.buffText = g.relicBuffText('p');
          // 성도 — 승리 후 병력 보충 +20% (같은 전투를 두 번, 성도 보유 전/후)
          const mk = () => ({ tl:{winner:'a', a:{hp:100,maxHp:200}}, sq:{id:'t',unit:'shield',count:100,level:1,x:0,y:0,hp:null,gear:{},hero:null,state:'battle'},
            tile:{t:'plain',lv:1,owner:null}, x:5, y:5, def:{}, defender:null, lootMult:1 });
          const a1 = mk(); g.s.squads.push(a1.sq); const before = a1.sq.count; g.finishPlayerBattle(a1);
          g.tile(13,10).owner='p';           // 성도 — 병력 회복 +20%
          const a2 = mk(); g.s.squads.push(a2.sq); g.finishPlayerBattle(a2);
          out.replenish = [before, a1.sq.count, a2.sq.count];
          // AI도 같은 버프 — 낙양을 위가 가져가면 위의 세력력 성장·전투 보정에 들어간다
          g.tile(10,10).owner='wei';
          out.aiBuff = g.relicBuff('wei');
          return out;}""")
        check('P1 유적 5곳 · 서로 다른 고유 버프 5종', len(pv['defs']) == 5 and pv['keys'] == ['bow','march','rage','replenish','resAll'],
              pv['defs'])
        check('P2 낙양 — 모든 자원 생산 +25%', abs(pv['resRatio'] - 1.25) < 0.01, pv['resRatio'])
        check('P3 허창 — 행군 속도 +15%', abs(pv['marchSpeed'] - 1.15) < 0.012, pv['marchSpeed'])
        check('P4 적벽 — 분노 충전 +25%', abs(pv['rage'] - 0.25) < 1e-9, pv['rage'])
        check('P5 건업 — 궁병·화공 +15%', abs(pv['bow'] - 1.15) < 1e-9, pv['bow'])
        check('P6 성도 — 승리 후 병력 보충 +20%', pv['replenish'][1] < pv['replenish'][2] and pv['replenish'][2] == 100, pv['replenish'])
        check('P7 AI가 유적을 차지하면 그 세력이 버프를 받는다', pv['aiBuff']['count'] == 1 and abs(pv['aiBuff']['resAll'] - 0.25) < 1e-9, pv['aiBuff'])

        # ================= Q. v7 유적 쟁탈 — 수호군 · 소모 · AI 원정 · 겨울 패권 =================
        qv = await pg.evaluate("""()=>{
          const g=YJ.game, out={};
          g.newGame(8802,'p'); g.s.paused=true;
          const d0 = g.tileDefenseForce(g.tile(10,10),10,10);
          out.neutral = {count:d0.count, level:d0.level, name:d0.name, power:g.tilePower(10,10)};
          g.s.clock=1800;
          const d1 = g.tileDefenseForce(g.tile(10,10),10,10);
          out.late = {count:d1.count, power:g.tilePower(10,10)};
          // 소모(grind) — 중립 유적 공격 실패 → 수호군이 지친다
          g.s.clock=900;
          const gm0 = g.tile(10,10).gm == null ? 1 : g.tile(10,10).gm;
          const fake = { tl:{winner:'b', a:{hp:10,maxHp:200}}, sq:{id:'t',unit:'shield',count:40,level:1,x:0,y:0,hp:null,gear:{},hero:null,state:'battle'},
            tile:g.tile(10,10), x:10, y:10, def:{}, defender:null, lootMult:1 };
          g.s.squads.push(fake.sq); g.finishPlayerBattle(fake);
          const gm1 = g.tile(10,10).gm;
          out.grind = {before:gm0, after:gm1, defBefore:d1.count, defAfter:g.tileDefenseForce(g.tile(10,10),10,10).count};
          // 주인별 수비 — 내 유적은 얇고(주둔 필요), 적 유적은 두껍다
          g.tile(7,10).owner='p'; g.tile(10,7).owner='wei';
          out.ownerDef = {mine:g.tileDefenseForce(g.tile(7,10),7,10).count, ai:g.tileDefenseForce(g.tile(10,7),10,7).count};
          // AI 유적 원정 — 가을, 세력력이 충분하면 유적 행군을 보낸다
          g.newGame(8803,'p'); g.s.paused=true; g.s.clock=1900; g._seasonIdx=2;
          g.s.ai.forEach(a=>{a.power=90;});
          // AI에게 유적 근처 영지를 준다
          [[9,10],[8,11],[11,7],[11,13],[9,9]].forEach(([x,y])=>{ const t=g.tile(x,y); if(t && !t.owner) t.owner='wei'; });
          for (let i=0;i<160;i++) g.aiRelicTick(0.5);
          out.relicMarches = (g.s.aiMarches||[]).filter(m=>m.relic).length;
          out.relicLog = g.s.log.filter(l=>l.text.indexOf('원정군')>=0).length;
          // 겨울 패권 — 3개 점령 + 240초 유지 → 승리, 하나를 빼앗기면 리셋
          g.newGame(8804,'p'); g.s.paused=true; g.s.clock=2600; g._seasonIdx=2;
          [[10,10],[7,10],[13,10]].forEach(([x,y])=>{g.tile(x,y).owner='p';});
          out.autumnHold = g.relicHoldState();
          g.s.clock=2700; g._seasonIdx=3;
          const h0 = g.relicHoldState();
          g.s.relicHold.t = 120; const h1 = g.relicHoldState();
          out.winter = {armed:h0.armed, team:h1.team, t:Math.round(h1.t), need:h1.need};
          g.s.relicHold.t = 240; g.checkEnd();
          out.win = g.s.over ? {win:g.s.over.win, why:g.s.over.why} : null;
          // 빼앗기면 리셋
          g.newGame(8805,'p'); g.s.paused=true; g.s.clock=2700; g._seasonIdx=3;
          [[10,10],[7,10],[13,10]].forEach(([x,y])=>{g.tile(x,y).owner='p';});
          g.relicHoldState(); g.s.relicHold.t = 200;
          const kept = g.relicHoldState().t;
          g.tile(13,10).owner='wei';
          const brk = g.relicHoldState();
          g.tile(13,10).owner='p';
          const again = g.relicHoldState();
          out.reset = {kept:Math.round(kept), brokenTeam:brk.team, brokenT:brk.t, againT:again.t};
          return out;}""")
        check('Q1 중립 유적 정예 수호군(50명+ · Lv.3+)', qv['neutral']['count'] >= 50 and qv['neutral']['level'] >= 3
              and '수호군' in (qv['neutral']['name'] or '') and qv['neutral']['power'] >= 2000, qv['neutral'])
        check('Q2 시간이 흐를수록 수호군이 두꺼워진다', qv['late']['power'] > qv['neutral']['power'] * 1.15, qv['late'])
        check('Q3 공격 실패 → 수호군 소모(다음 공격이 쉽다)', qv['grind']['after'] < qv['grind']['before']
              and qv['grind']['defAfter'] < qv['grind']['defBefore'], qv['grind'])
        check('Q4 내 유적은 주둔이 필요할 만큼 얇고, 적 유적은 두껍다', qv['ownerDef']['mine'] < qv['ownerDef']['ai'], qv['ownerDef'])
        check('Q5 AI도 유적 원정군을 보낸다(가을)', qv['relicMarches'] >= 1 and qv['relicLog'] >= 1, qv)
        check('Q6 유적 패권 — 가을에는 열리지 않는다', qv['autumnHold']['armed'] is False and qv['autumnHold']['team'] is None, qv['autumnHold'])
        check('Q7 겨울 — 3개 동시 점령 시 카운트다운', qv['winter']['armed'] and qv['winter']['team'] == 'p' and qv['winter']['t'] == 120 and qv['winter']['need'] == 240, qv['winter'])
        check('Q8 4분 유지 → 천하 통일 승리', bool(qv['win']) and qv['win']['win'] and '유적' in qv['win']['why'], qv['win'])
        check('Q9 하나를 빼앗기면 카운트다운 리셋', qv['reset']['kept'] == 200 and qv['reset']['brokenTeam'] is None
              and qv['reset']['brokenT'] == 0 and qv['reset']['againT'] == 0, qv['reset'])

        # ================= R. v7 UI — 유적 바/카드/모달 · 알림 · 이모지 0 =================
        await pg.evaluate("""()=>{ const g=YJ.game; g.newGame(8806,'p'); g.s.paused=true; YJ.ui.startGame();
          g.tile(10,10).owner='p'; g.tile(7,10).owner='p'; g.tile(10,7).owner='p'; g.s.clock=1800; g._seasonIdx=2;
          YJ.ui.refreshHUD(true); YJ.ui.selectTile(10,10); }""")
        await pg.wait_for_timeout(500)
        rb = await pg.evaluate("""()=>{ const el=document.querySelector('#relicBar'), c=document.querySelector('#tileCard');
          const rel=document.querySelector('#tileRelic');
          return {barVis:!el.hidden, barTxt:el.textContent.replace(/\\s+/g,' ').trim(), barH:Math.round(el.getBoundingClientRect().height),
            cardVis:!c.hidden, name:document.querySelector('#tileName').textContent, lv:document.querySelector('#tileLv').textContent,
            relicVis:rel&&!rel.hidden, relicTxt:rel?rel.textContent.replace(/\\s+/g,' ').trim():''};}""")
        check('R1 유적 바 — 보유 유적 수·버프 요약', rb['barVis'] and '유적 3/5' in rb['barTxt'] and '자원 +25%' in rb['barTxt'] and rb['barH'] <= 24, rb)
        check('R2 유적 타일 카드 — 고유 버프 설명', rb['cardVis'] and rb['relicVis'] and '천하의 조정' in rb['relicTxt']
              and '모든 자원 생산 +25%' in rb['relicTxt'] and '유적 Lv.' in (rb['lv'] or ''), rb)
        await pg.screenshot(path=os.path.join(OUT, 'v7-relic-card-390x844.png'))
        await pg.evaluate("()=>{ document.querySelector('#relicBar').click(); }")
        await pg.wait_for_timeout(400)
        rm = await pg.evaluate("""()=>{ const m=document.querySelector('#modal'); return {vis:!!m && m.offsetHeight>0,
          rows:document.querySelectorAll('.rl-row').length, txt:(m?m.textContent:'').replace(/\\s+/g,' ').trim()};}""")
        check('R3 유적 현황 모달 — 5곳 · 주인 · 겨울 규칙', rm['vis'] and rm['rows'] == 5 and all(n in rm['txt'] for n in ['낙양','허창','성도','건업','적벽'])
              and '겨울' in rm['txt'], {'rows': rm['rows']})
        await pg.screenshot(path=os.path.join(OUT, 'v7-relic-modal-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal()")
        await pg.evaluate("""()=>{ const s=YD.ruinAt(10,10); YJ.ui.onRelic({gain:true, x:10, y:10, site:s, buff:s.buff, prevOwner:null}); }""")
        await pg.wait_for_timeout(250)
        toast = await pg.evaluate("()=>{const t=document.querySelector('#toast'); return {vis:!t.hidden, txt:t.textContent};}")
        check('R4 유적 점령 알림 — 이름 + 고유 버프', toast['vis'] and '낙양' in toast['txt'] and '천하의 조정' in toast['txt'], toast)
        # 겨울 패권 카운트다운 표시
        wb = await pg.evaluate("""()=>{ const g=YJ.game; g.s.clock=2760; g._seasonIdx=3; g.relicHoldState(); g.s.relicHold.t=115;
          YJ.ui.refreshHUD(true); const el=document.querySelector('#relicBar');
          return {cls:el.className, txt:el.textContent.replace(/\\s+/g,' ').trim()};}""")
        check('R5 겨울 — 패권 카운트다운이 유적 바에 표시', 'holding' in wb['cls'] and '패권' in wb['txt'] and any(ch.isdigit() for ch in wb['txt']), wb)
        await pg.screenshot(path=os.path.join(OUT, 'v7-winter-hold-390x844.png'))
        emo = await pg.evaluate("""()=>{
          const ranges=/[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{FE0F}]/u;
          const zones=['#scrGame','#scrTitle','#modalWrap','#tabs','#hud','#missionBar','#relicBar','#tileCard','#logBox','#miniLog'];
          const hits=[];
          zones.forEach(sel=>{ const el=document.querySelector(sel); if(!el) return;
            const t=(el.innerText||'').replace(/\\s+/g,' ').trim();
            if(ranges.test(t)) hits.push(sel+': '+t.slice(0,80));
          });
          return hits;}""")
        check('R6 게임 화면 OS 이모지 0 (임무·유적·HUD·로그)', len(emo) == 0, emo[:3])

        # ================= S. v7 뒤로가기 가드 · 전투 요약 =================
        bg = await pg.evaluate("""()=>{
          const g=YJ.game; g.newGame(8810,'p'); g.s.paused=true; YJ.ui.startGame();
          g.tile(10,10).owner='p'; g.s.clock=1800; g._seasonIdx=2; YJ.ui.refreshHUD(true);
          YJ.ui.showRelics();
          const openBefore = !document.querySelector('#modalWrap').hidden;
          window.dispatchEvent(new PopStateEvent('popstate'));
          const closedByBack = document.querySelector('#modalWrap').hidden;
          // 열린 시트·타일 카드를 먼저 닫고 기본 화면에서 한 번 더
          YJ.ui.closeDrawer(); document.querySelector('#tileCard').hidden=true; YJ.ui.sel=null;
          document.querySelector('#toast').hidden=true;
          window.dispatchEvent(new PopStateEvent('popstate'));
          const t=document.querySelector('#toast');
          return {openBefore, closedByBack, armed:!!(window.__YJ_GUARD&&window.__YJ_GUARD.armed),
                  toast:!t.hidden?t.textContent:'', guardActive:!!(window.__YJ_GUARD&&window.__YJ_GUARD.active)};}""")
        check('S1 유적 모달은 뒤로가기로 닫힌다(가드 유지)', bg['openBefore'] and bg['closedByBack'] and bg['guardActive'], bg)
        check('S2 기본 화면 뒤로가기 1회 → 한 번 더 눌러야 종료', bg['armed'] and '한 번 더' in (bg['toast'] or ''), bg)
        bs = await pg.evaluate("""()=>{const g=YJ.game; g.s.paused=false; g.s.aiMarches=[]; g.s.pendingCapture=null;
          const s=g.s; const sq=s.squads.find(q=>q.state==='idle')||s.squads[0]; const si=s.squads.indexOf(sq);
          let tgt=null; s.tiles.forEach((t,i)=>{ if(tgt) return; const x=i%21,y=Math.floor(i/21);
            if(t.owner!=='p' && g.canAttack(sq,x,y).ok) tgt={x,y}; });
          if(!tgt) return null; if(!g.sendSquad(si,tgt.x,tgt.y)) return {denied:1,tgt:null};
          for(let i=0;i<120 && !s.activeBattle;i++) g.tick(0.25);
          const bt=s.activeBattle; if(!bt) return {noBattle:1};
          bt.done=true; bt.t=bt.tl.dur; g.finishBattle(bt);
          // 전과 표시 경로 — 전투 데이터에 특효 태그가 있으면 카드에 한 줄로 뜬다
          bt.tl.tags=[{side:'a',text:'창병 → 기병 특효 +40%'}];
          YJ.ui.updateBattleCard();
          const sum=document.querySelector('#bcSummary');
          return {fmt:YJ.ui.battleSummary({tl:{tags:[{side:'a',text:'창병 → 기병 특효 +40%'}],skills:[]},pSide:'a'}),
                  sum:sum.textContent, vis:!sum.hidden};}""")
        check('S3 전투 요약(전과) — 특효·스킬을 한 줄로', bool(bs) and '전과' in (bs.get('fmt') or '') and '특효' in (bs.get('fmt') or ''), bs and bs.get('fmt'))
        check('S4 전투 카드에 전과 표시', bool(bs) and bs.get('vis') and '전과' in (bs.get('sum') or ''), bs and bs.get('sum'))

        # ================= T. v8 출정 구성 (초기 병종 · 시작 영웅) =================
        ctx5 = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg5 = await ctx5.new_page()
        err5 = []
        pg5.on('console', lambda m: err5.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg5.on('pageerror', lambda e: err5.append(f'PAGEERROR: {e}'))
        await pg5.goto(base, wait_until='networkidle'); await pg5.wait_for_timeout(700)
        await pg5.evaluate("localStorage.clear()")
        await pg5.reload(wait_until='networkidle'); await pg5.wait_for_timeout(800)
        await pg5.screenshot(path=os.path.join(OUT, 'v8-title-390x844.png'))
        info = await pg5.evaluate("""()=>({
          units: Array.from(document.querySelectorAll('.unit-pick')).map(x=>x.dataset.unitPick),
          unitText: Array.from(document.querySelectorAll('.unit-pick')).map(x=>x.textContent.replace(/\\s+/g,' ').trim()),
          heroes: Array.from(document.querySelectorAll('.hero-pick')).map(x=>x.dataset.heroPick),
          def: YJ.ui.startLoadout(),
          selU: document.querySelectorAll('.unit-pick.sel').length,
          selH: document.querySelectorAll('.hero-pick.sel').length,
          summary: (document.getElementById('titleLoadSummary')||{}).textContent||'',
          overflow: YJ.overflow().length
        })""")
        check('T1 타이틀 초기 병종 4칩(방패·창·궁·기병) + 역할/상성 한 줄',
              info['units'] == ['shield', 'spear', 'bow', 'cavalry'] and all(('전열' in info['unitText'][0]) and ('기병' in info['unitText'][1]) and ('사거리' in info['unitText'][2]) and ('궁병' in info['unitText'][3]) for _ in [0]), info['unitText'])
        check('T2 시작 영웅 후보 5명 이상 · 기본 선택 1개씩', len(info['heroes']) >= 5 and info['selU'] == 1 and info['selH'] == 1, info['heroes'])
        check('T3 기본 출정 = 방패병 + 세력 대표(관우)', info['def']['unit'] == 'shield' and info['def']['hero'] == 'guanyu' and '방패병' in info['summary'], info)
        check('T4 390×844 타이틀 넘침 0', info['overflow'] == 0, info['overflow'])

        await pg5.click('[data-fac="wei"]'); await pg5.wait_for_timeout(250)
        await pg5.click('[data-unit-pick="bow"]'); await pg5.wait_for_timeout(200)
        await pg5.click('[data-hero-pick="zhugeliang"]'); await pg5.wait_for_timeout(200)
        picked = await pg5.evaluate("""()=>({lo:YJ.ui.startLoadout(),
          selU:(document.querySelector('.unit-pick.sel')||{}).dataset ? document.querySelector('.unit-pick.sel').dataset.unitPick : null,
          selH:(document.querySelector('.hero-pick.sel')||{}).dataset ? document.querySelector('.hero-pick.sel').dataset.heroPick : null,
          summary:(document.getElementById('titleLoadSummary')||{}).textContent||'',
          saved:JSON.parse(localStorage.getItem('yj_loadout_v1')||'null')})""")
        check('T5 위 세력 · 궁병 + 제갈량 선택(칩/요약/저장)', picked['lo']['unit'] == 'bow' and picked['lo']['hero'] == 'zhugeliang'
              and picked['selU'] == 'bow' and picked['selH'] == 'zhugeliang' and '궁병' in picked['summary'] and '제갈량' in picked['summary']
              and picked['saved'] and picked['saved']['unit'] == 'bow', picked)
        await pg5.screenshot(path=os.path.join(OUT, 'v8-title-pick-390x844.png'))

        await pg5.click('#btnNew'); await pg5.wait_for_timeout(1000)
        if await pg5.is_visible('#modalWrap'): await pg5.evaluate("YJ.ui.closeModal(true)")
        await pg5.evaluate("YJ.ui.tutDone(true)"); await pg5.wait_for_timeout(250)
        st = await pg5.evaluate("""()=>({f:YJ.state.factionId, unit:YJ.state.squads[0].unit, hero:YJ.state.squads[0].hero,
          pu:YJ.state.player.startUnit, ph:YJ.state.player.startHero, owned:YJ.state.heroesOwned,
          inPool:YJ.state.heroPool.includes('zhugeliang'), count:YJ.state.squads.length,
          heroUnit:(YD.HEROES.find(h=>h.id==='zhugeliang')||{}).unit})""")
        check('T6 선택한 궁병·제갈량이 1부대에 실제 생성', st['f'] == 'wei' and st['unit'] == 'bow' and st['hero'] == 'zhugeliang'
              and st['pu'] == 'bow' and st['ph'] == 'zhugeliang' and 'zhugeliang' in st['owned'], st)
        check('T7 시작 영웅은 모집 풀에서 제외(중복 없음)', st['inPool'] is False, st)
        check('T8 영웅 적성(궁병)과 부대 병종 일치 · 대장간 표시', st['heroUnit'] == 'bow', st['heroUnit'])
        await pg5.evaluate("YJ.openTab('smithy')"); await pg5.wait_for_timeout(500)
        sm = await pg5.evaluate("""()=>({txt:document.querySelector('#tabBody').textContent.replace(/\\s+/g,' ').trim(),
          chips:Array.from(document.querySelectorAll('.sq-chip')).map(x=>x.textContent.replace(/\\s+/g,' ').trim()),
          state:(document.querySelector('#gearState-weapon')||{}).textContent||''})""")
        check('T9 대장간 상단에 부대 선택 칩 · 1부대 궁병 표시', sm['chips'] and '1부대' in sm['chips'][0] and '궁병' in sm['chips'][0], sm['chips'])
        check('T10 설명에 "제련하면 그 부대에 바로 장착" 명시', '바로 장착' in sm['txt'], sm['txt'][:120])
        check('T11 제련 전 상태 = 비어 있음', sm['state'] == '비어 있음', sm['state'])

        crafted = await pg5.evaluate("""()=>{ YJ.state.res.iron=9999; YJ.game.emit('change'); const r=YJ.craft('weapon');
          const e=document.querySelector('#gearState-weapon');
          return {gear:r, state:e?e.textContent:'', cls:e?e.className:'', desc:document.querySelector('#tabBody').textContent.replace(/\\s+/g,' ')};}""")
        check('T12 제련 후 배지 "{병종} 장착 중" · 강조 스타일', crafted['state'] == '궁병 장착 중' and 'gear-on' in crafted['cls'], {'state': crafted['state'], 'cls': crafted['cls']})
        check('T13 장비 카드에 부대 번호·병종 착용 표시', '1부대 궁병' in crafted['desc'], crafted['desc'][:160])
        await pg5.screenshot(path=os.path.join(OUT, 'v8-smithy-390x844.png'))

        # 부대 전환 칩 — 2부대(창병)를 추가하고 칩으로 바꾼다
        await pg5.evaluate("""()=>{ const g=YJ.game,s=g.s,a=s.squads[0];
          s.squads.push({id:'sq2',unit:'spear',count:10,level:1,x:a.x,y:a.y,hp:null,hero:null,gear:{},march:null,state:'idle'});
          s.squadSeq=3; YJ.ui.renderPanel(); }""")
        await pg5.wait_for_timeout(250)
        chips2 = await pg5.evaluate("Array.from(document.querySelectorAll('.sq-chip')).map(x=>x.textContent.replace(/\\s+/g,' ').trim())")
        check('T14 보유 부대마다 칩(1부대·2부대)', len(chips2) == 2 and '창병' in chips2[1], chips2)
        await pg5.click('.sq-chip[data-i="1"]'); await pg5.wait_for_timeout(350)
        sw2 = await pg5.evaluate("""()=>({txt:document.querySelector('#tabBody').textContent.replace(/\\s+/g,' ').trim(),
          sel:(document.querySelector('.sq-chip.sel')||{}).textContent||'', state:(document.querySelector('#gearState-weapon')||{}).textContent||'',
          idx:YJ.game.selectedSquad})""")
        check('T15 칩으로 2부대 전환 → 대장간 기준 부대도 창병', '2부대 창병' in sw2['txt'] and sw2['idx'] == 1 and '창병' in sw2['sel'], sw2)
        check('T16 2부대는 아직 장비 없음(부대별 장착 분리)', sw2['state'] == '비어 있음', sw2['state'])

        # ================= U. v8 대장간 이름 · 옛 세이브 호환 =================
        names = await pg5.evaluate("""()=>({gear:YD.GEAR_NAMES.weapon.slice(), tre:YD.TREASURES.map(t=>t.name),
          overlap:YD.GEAR_NAMES.weapon.filter(n=>YD.TREASURES.some(t=>t.name===n)),
          old:YJ.game.equipText({slot:'weapon',name:'의천검',affix:'lifesteal',tier:0})})""")
        check('U1 무기 이름에 보물 "의천검" 없음 · 현철검 존재', '의천검' not in names['gear'] and '현철검' in names['gear'], names['gear'])
        check('U2 무기 이름 ↔ 보물 이름 중복 0', names['overlap'] == [], names['overlap'])
        check('U3 보물 "의천검"은 그대로 유지', '의천검' in names['tre'], names['tre'])
        check('U4 옛 세이브의 "의천검" 장비도 그대로 표시', '의천검' in names['old'] and '흡혈' in names['old'], names['old'])
        rolled = await pg5.evaluate("""()=>{const out=new Set(); for(let i=0;i<60;i++){ YJ.state.res.iron=99999; const r=YJ.craft('weapon'); if(r&&r.name) out.add(r.name);} return [...out];}""")
        check('U5 제련 60회 — 보물 이름이 무기로 나오지 않음', not any(n in rolled for n in names['tre']) and len(rolled) >= 3, rolled)

        # 영웅 적성과 다른 병종 · 재시작 이어가기
        mm = await pg5.evaluate("""()=>{const g=YJ.game; g.newGame(778,'wei',{unit:'shield',hero:'zhugeliang'}); g.s.paused=true;
          YJ.ui.renderPanel(); YJ.openTab('smithy');
          const b={unit:g.s.squads[0].unit,hero:g.s.squads[0].hero,owned:g.s.heroesOwned,pool:g.s.heroPool.includes('zhugeliang'),
            heroUnit:(YD.HEROES.find(h=>h.id==='zhugeliang')||{}).unit};
          b.txt=document.querySelector('#tabBody').textContent.replace(/\s+/g,' ');
          b.state=(document.querySelector('#gearState-weapon')||{}).textContent||'';
          return b;}""")
        check('T17 영웅 적성(궁병)과 다른 방패병 부대도 정상 · 대장간 표시',
              mm['unit'] == 'shield' and mm['hero'] == 'zhugeliang' and mm['heroUnit'] == 'bow'
              and '1부대 방패병' in mm['txt'] and mm['state'] == '비어 있음', mm)
        cont = await pg5.evaluate("""()=>{const g=YJ.game; const lo=YJ.ui.currentLoadout();
          g.newGame(779,'wei',lo); return {lo, unit:g.s.squads[0].unit, hero:g.s.squads[0].hero};}""")
        check('T18 재시작 — 직전 1부대 병종·영웅 유지', cont['lo']['unit'] == 'shield' and cont['unit'] == 'shield' and cont['hero'] == 'zhugeliang', cont)
        await pg5.evaluate("YJ.openTab('smithy')"); await pg5.wait_for_timeout(300)

        # ================= V. v8 전투 연출 — 병사 < 장수 =================
        await pg5.evaluate("YJ.closeDrawer()"); await pg5.wait_for_timeout(200)
        await pg5.evaluate("""()=>{ const tl=YJ.sim({unit:'shield',count:14,level:1,hero:'guanyu',mods:{}},
          {unit:'cavalry',count:12,level:2,hero:'lvbu',mods:{}},{});
          const b={id:901,kind:'player',pSide:'a',heroA:'guanyu',heroB:'lvbu',aUnit:'shield',bUnit:'cavalry',
            colorA:'#3fc46a',colorB:'#e8524a',t:1.55,tl,done:false};
          YJ.state.activeBattle=b; YJ.ui.onBattle(b); YJBattle.draw(b); }""")
        await pg5.wait_for_timeout(450)
        sizes = await pg5.evaluate("()=>{const b=YJ.state.activeBattle; return {s:b._sizes, fw:YJ.ui.battleCanvas.clientWidth, fh:YJ.ui.battleCanvas.clientHeight}}")
        sz = sizes['s'] or {}
        check('V1 병사 크기 28~34px (아기자기)', 28 <= sz.get('soldier', 0) <= 34, sz)
        check('V2 기병 ~40px (33~40)', 33 <= sz.get('cavalry', 0) <= 40, sz)
        check('V3 장수 44~50 × 51~55px', 44 <= sz.get('heroW', 0) <= 50 and 51 <= sz.get('heroH', 0) <= 55, sz)
        check('V4 장수가 병사보다 1.3배 이상 큼', sz.get('heroW', 0) >= sz.get('soldier', 99) * 1.3 and sz.get('heroH', 0) >= sz.get('soldier', 99) * 1.6, sz)
        await pg5.screenshot(path=os.path.join(OUT, 'v8-battle-390x844.png'))
        await pg5.evaluate("YJ.state.activeBattle=null"); await pg5.wait_for_timeout(100)
        check('V5 v8 화면 콘솔/페이지 에러 0', len(err5) == 0, err5[:3])
        await ctx5.close()

        # PC 게임 / 회전
        ctx3 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg3 = await ctx3.new_page()
        await pg3.goto(base + '&new=1&seed=4242', wait_until='networkidle'); await pg3.wait_for_timeout(1400)
        await pg3.evaluate("YJ.ui.tutDone(true)"); await pg3.wait_for_timeout(500)
        check('H5 PC(1280×800) 게임 넘침 0', len(await pg3.evaluate('YJ.overflow()')) == 0, await pg3.evaluate('YJ.overflow()'))
        await pg3.screenshot(path=os.path.join(OUT, 'pc-1280x800.png'))
        aside = await pg3.evaluate("()=>{const el=document.querySelector('#pcAside'); if(!el) return null; const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return {disp:cs.display,right:Math.round(r.right),left:Math.round(r.left),vw:innerWidth};}")
        check('H7 PC 조작 안내 패널(프레임 밖)', aside and aside['disp'] != 'none' and aside['right'] < 700, aside)
        await pg3.evaluate("YJ.state.paused=false; YJ.state.speed=1;")
        await pg3.keyboard.press('Space'); await pg3.wait_for_timeout(150)
        k1 = await pg3.evaluate("YJ.state.paused")
        await pg3.keyboard.press('Space'); await pg3.wait_for_timeout(120)
        await pg3.keyboard.press('2'); await pg3.wait_for_timeout(150)
        k2 = await pg3.evaluate("({paused:YJ.state.paused,speed:YJ.state.speed})")
        check('H8 PC 키보드 — Space 일시정지 · 2 배속', k1 is True and k2['paused'] is False and k2['speed'] == 2, {'paused': k1, **k2})
        await pg3.keyboard.press('3'); await pg3.wait_for_timeout(100)
        await ctx3.close()
        ctx4 = await b.new_context(viewport={'width': 844, 'height': 390})
        pg4 = await ctx4.new_page()
        await pg4.goto(base, wait_until='networkidle'); await pg4.wait_for_timeout(600)
        check('H6 가로(844×390) 타이틀 넘침 0', len(await pg4.evaluate('YJ.overflow()')) == 0, await pg4.evaluate('YJ.overflow()'))
        await ctx4.close()
        mob = await pg.evaluate("getComputedStyle(document.querySelector('#pcAside')).display")
        check('H9 모바일에서는 PC 패널 숨김', mob == 'none', mob)

        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    total = len(results)
    print(f'\n===== v8 CHECK {ok}/{total} PASS =====', flush=True)
    for name, o, d in results:
        if not o:
            print(f'FAIL {name} — {d}', flush=True)
    return 0 if ok == total else 1

if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
