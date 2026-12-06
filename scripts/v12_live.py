#!/usr/bin/env python3
"""라이브 배포 검증 v12 — https://hojin8811-dev.github.io/little-acres/?v=12

점령 보상 연출 · 목재 곡선 · 자동 보충 · 출진 불가 사유 · 여름 중반 유적 개방 · 의미 있는 전투 · 본진 위기
390×844 + 1280×800
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=12'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v12')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)


async def start(pg, seed=4242, fac='shu', unit='shield', hero='gwanheung'):
    await pg.evaluate("try{localStorage.clear()}catch(e){}; YJMeta.reset()")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(1300)
    await pg.evaluate(f"YJ.game.newGame({seed},'{fac}',{{unit:'{unit}',hero:'{hero}'}}); YJ.start(); YJ.ui.tutDone(true)")
    await pg.wait_for_timeout(500)


async def main():
    os.makedirs(OUT, exist_ok=True)
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        logs, fails = [], []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(1700)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')

        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v=')),
          manifest: await fetch('manifest.webmanifest').then(r => r.text()).then(t => (t.match(/icon-192.png\\?v=(\\d+)/) || [])[1]),
        })""")
        check('L2 라이브 캐시 yj-v12 · 스크립트 ?v=12 · manifest v12',
              pwa['cache'] == 'yj-v12' and len(pwa['scripts']) >= 7 and all('?v=12' in x for x in pwa['scripts']) and pwa['manifest'] == '12', pwa)

        await start(pg)

        # ---- 점령 보상 ----
        cap = await pg.evaluate("""async () => {
          const g = YJ.game;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n) || n.t === 'ruin' || g.eventAt(x + dx, y + dy)) return;
              if (g.canAttack(g.s.squads[0], x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return { error: 'no target' };
          let evt = null;
          const h = c => { evt = { win: c.win, tileName: c.tileName, rewards: c.rewards, score: c.score, mission: c.mission, tx: c.tx, ty: c.ty }; };
          g.on('capture', h);
          const before = { bonus: YJ.captureBonus(), pts: g.points('p') };
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 100 && !evt; i++) g.tick(0.3);
          if (g.listeners && g.listeners.capture) g.listeners.capture = g.listeners.capture.filter(fn => fn !== h);
          const b = g.s.activeBattle;
          return { evt, before, after: { bonus: YJ.captureBonus(), pts: g.points('p') }, short: b && b.capture ? b.capture.short : null,
                   log: (g.s.log.filter(l => /점령 보상/.test(l.text))[0] || {}).text };
        }""")
        ev = cap.get('evt') or {}
        check('L3 점령 보상 이벤트(tx·ty·rewards·tileName·score·mission)', bool(ev.get('win') and ev.get('tileName') and ev.get('rewards') and ev.get('mission')), ev)
        check('L4 점수 보너스가 실제 점수에 반영', cap.get('after') and cap['after']['bonus'] > cap['before']['bonus'] and cap['after']['pts'] > cap['before']['pts'],
              {'bonus': [cap['before']['bonus'], cap['after']['bonus']], 'pts': [cap['before']['pts'], cap['after']['pts']]})
        check('L5 보상 short/로그 숫자', bool(cap.get('short') and '+' in cap['short']) and '점령 보상' in (cap.get('log') or ''), [cap.get('short'), cap.get('log')])
        await pg.wait_for_timeout(2400)
        fx = await pg.evaluate("() => ({ fx: YJ.fxKinds(), lives: YJ.ui.fx.filter(f => f.k === 'reward').map(f => f.life) })")
        check('L6 지도 위 보상 연출(reward 0.6~0.9초 + 자원 아이콘 fly)', 'reward' in fx['fx'] and 'fly' in fx['fx'] and all(0.6 <= x <= 0.9 for x in fx['lives']), fx)
        await pg.screenshot(path=os.path.join(OUT, 'live-v12-capture-reward-390x844.png'))

        # ---- 목재 곡선 ----
        wood = await pg.evaluate("""() => ({ forest: YD.TILE_TYPES.forest.yield, farm: YD.TILE_TYPES.farm.yield,
          capital: YD.BUILDINGS.capital.cost(2).wood, barracks: YD.BUILDINGS.barracks.cost(3).wood,
          prod: YJ.game.production() })""")
        check('L7 라이브에서도 산림 0.33 · 건물 목재 -25% · 생산에 반영',
              abs(wood['forest'] - 0.33) < 1e-9 and wood['capital'] == 72 and wood['barracks'] == 80 and wood['prod']['wood'] > 0, wood)

        # ---- 자동 보충 ----
        refill = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.buildings.barracks.lv = 3; g.s.buildings.capital.lv = 3;
          g.s.res.food = 2000; g.s.res.iron = 200; g.s.res.wood = 1500;
          while (g.s.squads.length < 2) g.recruitSquad('shield');
          const sq = g.s.squads[1];
          sq.auto = true; sq.state = 'idle'; sq.march = null; sq.hp = null; sq.count = 3;
          const max = g.squadMax();
          g.autoTick(3.4);
          const after = sq.count;
          YJ.refillAll(false);
          sq.state = 'idle'; sq.count = 3;
          g.autoTick(3.4);
          const off = sq.count;
          YJ.refillAll(true);
          return { on: YJ.refillOn(), max, after, off, log: g.s.log.filter(l => /자동 보충/.test(l.text)).slice(-1)[0] };
        }""")
        check('L8 자동 보충 — 기본 ON · 60% 이하 자동 지급 · OFF면 멈춤',
              refill['on'] is True and refill['after'] == refill['max'] and refill['off'] == 3 and refill['log'], refill)

        # ---- 출진 불가 사유 ----
        why = await pg.evaluate("""() => {
          const g = YJ.game;
          const sq = g.s.squads[0];
          sq.state = 'idle'; sq.march = null;
          let far = null;
          g.s.tiles.forEach((t, i) => {
            if (far) return;
            const x = i % 21, y = Math.floor(i / 21);
            if (t.owner || g.isBlocked(t) || t.t === 'ruin') return;
            if (g.canAttack(sq, x, y).code === 'notAdj') far = { x, y };
          });
          YJ.centerOn(far.x, far.y); YJ.select(far.x, far.y);
          const el = document.getElementById('btnSendLabel');
          return { code: g.canAttack(sq, far.x, far.y).code, text: el.textContent,
                   smallW: (() => { const s = el.querySelector('small'); return s ? Math.round(s.getBoundingClientRect().width) : null; })(),
                   w: Math.round(document.getElementById('btnSend').getBoundingClientRect().width) };
        }""")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=os.path.join(OUT, 'live-v12-send-reason-390x844.png'))
        check('L9 출진 불가 사유가 버튼 문구 안에 (잘림 없음)',
              '출진 불가' in why['text'] and '인접 영지 아님' in why['text'] and why['smallW'] <= why['w'] + 1, why)

        ruin = await pg.evaluate("""() => {
          const g = YJ.game;
          const o = {};
          [1199, 1200].forEach(t => { g.s.clock = t; o[t] = g.ruinsOpen(); });
          g.s.clock = 1200;
          let r = null;
          g.s.tiles.forEach((t, i) => { if (r) return; if (t.t === 'ruin' && !t.owner) r = { x: i % 21, y: Math.floor(i / 21), rl: t.rl }; });
          const d = g.tileDefenseForce(g.tile(r.x, r.y), r.x, r.y);
          return { open: o, guard: d.count, rl: r.rl, ai: YD.AI.relicAt };
        }""")
        check('L10 유적 1,200초 개방 · Lv.1 수호군 15명 · AI도 1,200초',
              ruin['open']['1199'] is False and ruin['open']['1200'] is True and ruin['guard'] == 15 and ruin['ai'] == 1200, ruin)

        # ---- 의미 있는 전투 ----
        imp = await pg.evaluate("""() => {
          const g = YJ.game;
          const mk = o => Object.assign({ auto: true, kind: 'player', x: 5, y: 5, def: { count: 5 },
            tile: { t: 'forest', owner: null, lv: 2 },
            tl: { a: { count: 12, maxHp: 960, hp: 940 }, b: { count: 5 }, dur: 0.8, frames: [], log: [], events: [], skills: [], tags: [], strategies: [] } }, o);
          return {
            autoSmall: g.battleIsImportant(mk({})),
            manual: g.battleIsImportant(mk({ auto: false })),
            enemy: g.battleIsImportant(mk({ tile: { t: 'farm', owner: 'wei', lv: 2 } })),
            big: g.battleIsImportant(mk({ def: { count: 20 } })),
            ruin: g.battleIsImportant(mk({ tile: { t: 'ruin', owner: null, lv: 4 } })),
            base: g.battleIsImportant(mk({ tile: { t: 'base', owner: 'wei', lv: 5 } })),
          };
        }""")
        check('L11 자동 소규모 중립만 조용히 · 수동/적 영지/대규모/유적/본진은 팝업',
              imp['autoSmall'] is False and all(imp[k] is True for k in ('manual', 'enemy', 'big', 'ruin', 'base')), imp)

        # ---- 본진 위기 ----
        crisis = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.aiMarches = []; g.s.activeBattle = null;
          const base = g.baseTile('p');
          const ai = g.s.ai.find(a => a.alive);
          g.startAiMarch(ai, base.x + 1, base.y, { dur: 7 });
          YJ.ui.updateBaseAlert(); YJ.ui.refreshHUD(true);
          const el = document.getElementById('baseAlert');
          const shown = { hidden: el.hidden, text: el.textContent.replace(/\\s+/g, ' ').trim() };
          document.getElementById('baseAlert').click();
          const scr = { zoom: YJ.ui.cam.zoom, cx: YJ.ui.cam.cx };
          g.s.aiMarches = []; YJ.ui.updateBaseAlert();
          return { shown, scr, gone: document.getElementById('baseAlert').hidden };
        }""")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'live-v12-base-alert-390x844.png'))
        check('L12 본진 위기 배너(접근 2칸 이내) · [본진 보기] 확대 이동 · 해소 시 숨김',
              crisis['shown']['hidden'] is False and '본진 위협' in crisis['shown']['text'] and crisis['scr']['zoom'] >= 1.8 and crisis['gone'] is True, crisis)

        # ---- 내정 수치 ----
        eff = await pg.evaluate("""() => {
          YJ.game.s.aiMarches = []; YJ.ui.updateBaseAlert();
          YJ.openTab('domestic');
          return Array.from(document.querySelectorAll('#tabBody .card .be')).slice(0, 3).map(e => e.textContent.replace(/\\s+/g, ' ').trim());
        }""")
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=os.path.join(OUT, 'live-v12-domestic-390x844.png'))
        check('L13 내정 카드에 다음 레벨 효과 수치', len(eff) >= 3 and any('→' in x for x in eff), eff)
        await pg.evaluate("() => YJ.ui.closeDrawer()")

        over = await pg.evaluate("() => YJ.overflow()")
        check('L14 390×844 넘침/잘림 0', len(over) == 0, over[:4])

        # ---- 1280×800 ----
        pg2 = await ctx.new_page()
        await pg2.set_viewport_size({'width': 1280, 'height': 800})
        await pg2.goto(URL, wait_until='networkidle')
        await pg2.wait_for_timeout(1500)
        await start(pg2)
        await pg2.evaluate("""() => {
          const g = YJ.game; g.s.clock = 200; g.s.res.food = 900; g.s.res.wood = 900;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n) || n.t === 'ruin' || g.eventAt(x + dx, y + dy)) return;
              if (g.canAttack(g.s.squads[0], x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy };
            });
          });
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 80 && !g.s.activeBattle; i++) g.tick(0.3);
          YJ.centerOn(pick.x, pick.y);
        }""")
        await pg2.wait_for_timeout(2300)
        await pg2.screenshot(path=os.path.join(OUT, 'live-v12-1280x800.png'))
        over2 = await pg2.evaluate("() => YJ.overflow()")
        check('L15 1280×800 넘침/잘림 0', len(over2) == 0, over2[:4])

        errs = logs + fails
        check('L16 콘솔/페이지/HTTP 에러 0', len(errs) == 0, errs[:6])
        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== v12 LIVE {ok}/{len(results)} PASS ===')
    bad = [n for n, o, _ in results if not o]
    if bad:
        print('FAILED:', bad)
        sys.exit(1)

asyncio.run(main())
