#!/usr/bin/env python3
"""라이브 배포 검증 v10 — https://hojin8811-dev.github.io/little-acres/?v=10

자동 책략 · 완화된 적 난이도 · 4블록 규칙 카드 · 병력 표기 · 390×844/1280×800
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=10'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v10')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)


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
        await pg.wait_for_timeout(1600)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')

        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v='))
        })""")
        check('L2 라이브 캐시 yj-v10 · 스크립트 ?v=10',
              pwa['cache'] == 'yj-v10' and len(pwa['scripts']) >= 6 and all('?v=10' in x for x in pwa['scripts']), pwa)

        await pg.evaluate("try{localStorage.clear()}catch(e){}; YJMeta.reset()")
        await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(1200)
        await pg.evaluate("YJ.game.newGame(4242,'shu',{unit:'shield',hero:'yohwa'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg.wait_for_timeout(600)

        auto0 = await pg.evaluate("""() => {
          YJ.game.save(true);
          const sv = JSON.parse(localStorage.getItem('yj_save_v1'));
          const el = document.querySelector('#bcAuto');
          return { on: YJ.autoOn(), save: sv.autoStrategy, btn: !!el, lbl: el && el.textContent,
            goal: !!document.querySelector('#btnGoal'), hudGoal: !!document.querySelector('#hud #btnGoal') };
        }""")
        check('L3 자동 책략 기본 ON · [자동] 버튼(라벨 자동) · 상단 [규칙] 버튼',
              auto0['on'] is True and auto0['save'] is True and auto0['btn'] and auto0['lbl'] == '자동' and auto0['goal'] and auto0['hudGoal'], auto0)

        # 실제 전투 → 자동 발동
        fight = await pg.evaluate("""() => {
          const g = YJ.game;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              if (n.t === 'ruin' && !g.ruinsOpen()) return;
              if (g.eventAt(x + dx, y + dy)) return;
              const sq = g.s.squads.find(q => q.state === 'idle' && !q.march && q.count > 0);
              if (sq && g.canAttack(sq, x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return null;
          const idx = g.s.squads.findIndex(q => q.state === 'idle' && !q.march && q.count > 0);
          g.sendSquad(idx, pick.x, pick.y);
          for (let i = 0; i < 30 && !g.s.activeBattle; i++) g.tick(0.3);
          const b = g.s.activeBattle;
          if (!b) return null;
          for (let i = 0; i < 12 && (b.tl.strategies || []).length === 0; i++) g.tick(0.3);
          return { t: +(b.t || 0).toFixed(2), strats: (b.tl.strategies || []).map(s => s.id),
            logs: g.s.log.filter(l => /자동 책략/.test(l.text || '')).map(l => l.text).slice(-1),
            hp: [document.querySelector('#bcAHp'), document.querySelector('#bcBHp')] };
        }""")
        hp_txt = await pg.evaluate("() => [document.querySelector('#bcAHp').textContent, document.querySelector('#bcBHp').textContent]")
        check('L4 실제 전투에서 자동 책략 발동 · 로그', fight and len(fight['strats']) >= 1 and any('자동 책략' in x for x in fight['logs']), fight and {k: fight[k] for k in ('t', 'strats', 'logs')})
        check('L5 전투 카드 병력이 "n명"', all(x.endswith('명') for x in hp_txt), hp_txt)
        await pg.screenshot(path=os.path.join(OUT, 'live-v10-battle-390x844.png'))

        await pg.click('#bcAuto'); await pg.wait_for_timeout(250)
        off = await pg.evaluate("() => ({ on: YJ.autoOn(), lbl: document.querySelector('#bcAuto').textContent })")
        await pg.click('#bcAuto'); await pg.wait_for_timeout(200)
        on = await pg.evaluate("() => ({ on: YJ.autoOn(), lbl: document.querySelector('#bcAuto').textContent })")
        check('L6 [자동] 1탭 ON/OFF (수동↔자동)', off['on'] is False and off['lbl'] == '수동' and on['on'] is True and on['lbl'] == '자동', [off, on])

        # 난이도 수치
        nums = await pg.evaluate("""() => {
          const g = YJ.game, s = g.s;
          s.clock = 900; s.aiMarches = [];
          const ai = s.ai[0];
          const own = g.countTiles(ai.id), pw = ai.power;
          let tile = null;
          s.tiles.forEach((t, i) => {
            if (tile || t.owner !== ai.id || t.t === 'base' || t.t === 'ruin') return;
            const x = i % 21, y = Math.floor(i / 21);
            const d = g.tileDefenseForce(t, x, y);
            if (d.commander) return;
            tile = { count: d.count, level: d.level,
              exp: Math.round(4 + t.lv * 2.2 + Math.min(24, pw * 0.32) + Math.min(24, own * 0.42)),
              old: Math.round(6 + t.lv * 3.2 + Math.min(45, pw * 0.5) + Math.min(55, own * 0.8)) };
          });
          const ruins = [];
          s.tiles.forEach((t, i) => {
            if (t.t !== 'ruin' || t.owner) return;
            const x = i % 21, y = Math.floor(i / 21);
            const d = g.tileDefenseForce(t, x, y);
            const G = YD.RUIN_GUARD;
            ruins.push({ count: d.count, level: d.level, old: 30 + t.rl * 12 + 50,
              exp: Math.round((G.base + t.rl * G.perLevel + Math.min(G.timeCap, 900 / G.timeDiv)) * (t.gm || 1)) });
          });
          s.clock = 1200;
          const bp = g.baseTile(ai.id), bt = g.tile(bp.x, bp.y);
          const bd = g.tileDefenseForce(bt, bp.x, bp.y);
          return { tile, ruins, base: { count: bd.count, level: bd.level },
            aiNormal: g.aiMarchForce(ai, false).count, aiRelic: g.aiMarchForce(ai, true).count,
            cap: YD.AI.marchCountCap, relicCap: YD.AI.relicCap };
        }""")
        check('L7 적 일반 영지 수비 공식(4+lv×2.2+…)대로 · v9보다 얇음',
              nums['tile'] and nums['tile']['count'] == nums['tile']['exp'] and nums['tile']['count'] < nums['tile']['old'], nums['tile'])
        check('L8 중립 유적 수호군 16+rl×7+min(24,clock/75) · v9보다 얇음',
              len(nums['ruins']) >= 4 and all(r['count'] == r['exp'] and r['count'] < r['old'] for r in nums['ruins']), nums['ruins'][:3])
        check('L9 적 본진 수비 최소 52 수준 · 레벨 ≤ 4', nums['base']['count'] < 130 and nums['base']['level'] <= 4, nums['base'])
        check('L10 AI 행군 상한 34명 · 유적 원정 56명', nums['aiNormal'] <= 34 and nums['aiRelic'] <= 56 and nums['cap'] == 34 and nums['relicCap'] == 56,
              {k: nums[k] for k in ('aiNormal', 'aiRelic', 'cap', 'relicCap')})

        # 규칙 카드
        await pg.evaluate("YJ.ui.closeModal(true)")
        await pg.click('#btnGoal'); await pg.wait_for_timeout(450)
        rules = await pg.evaluate("""() => {
          const m = document.querySelector('#modal'); const r = m.getBoundingClientRect();
          return { cards: m.querySelectorAll('.rule-card').length,
            heads: Array.from(m.querySelectorAll('.rule-card .rc-head b')).map(x => x.textContent.trim()),
            win: (m.querySelector('.rules-win') || {}).textContent.replace(/\\s+/g, ' ').trim(),
            top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
            overflowX: m.scrollWidth - m.clientWidth };
        }""")
        check('L11 규칙 모달 4블록 카드', rules['cards'] == 4 and len(rules['heads']) == 4, rules['heads'])
        check('L12 맨 위 승리 조건("유적 3개" · "적 본진 전멸")',
              '유적 3개' in rules['win'] and '적 본진' in rules['win'] and rules['win'].index('유적 3개') < 12, rules['win'])
        check('L13 390×844 규칙 모달 화면 안 · 가로 넘침 0',
              rules['top'] >= 0 and rules['bottom'] <= rules['vh'] and rules['overflowX'] == 0, {k: rules[k] for k in ('top', 'bottom', 'vh', 'overflowX')})
        await pg.screenshot(path=os.path.join(OUT, 'live-v10-rules-390x844.png'))
        await pg.evaluate("YJ.ui.closeModal(true)")

        tut = await pg.evaluate("""() => {
          localStorage.removeItem('yj_tut_v1');
          YJ.ui.tutStart(true);
          const w = document.querySelector('#tutText .tut-win');
          return { win: w ? w.textContent : '', first: !!(w && w === document.querySelector('#tutText').firstElementChild) };
        }""")
        check('L14 튜토리얼 1단계 첫 줄에 승리 조건', '유적 3개' in tut['win'] and '적 본진' in tut['win'] and tut['first'], tut)
        await pg.screenshot(path=os.path.join(OUT, 'live-v10-tutorial-390x844.png'))
        await pg.evaluate("YJ.ui.tutDone(true)")

        # 타일 카드 병력 표기
        tile_txt = await pg.evaluate("""() => {
          const g = YJ.game;
          let pick = null;
          g.s.tiles.forEach((t, i) => {
            if (pick || t.owner !== 'p') return;
            const x = i % 21, y = Math.floor(i / 21);
            [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
              if (pick) return;
              const n = g.tile(x + dx, y + dy);
              if (!n || n.owner === 'p' || g.isBlocked(n)) return;
              pick = { x: x + dx, y: y + dy };
            });
          });
          if (!pick) return null;
          YJ.select(pick.x, pick.y); YJ.ui.updateTileCard();
          const txt = document.querySelector('#tilePower').textContent.replace(/\\s+/g, ' ').trim();
          const sq = g.s.squads[0];
          const foe = YJ.defenseAt(pick.x, pick.y).count;
          return { txt, mine: sq.count, foe, first: txt.indexOf('병력') < txt.indexOf('전투력') };
        }""")
        check('L15 타일 카드 "병력 n명 : m명" 먼저 · 전투력은 뒤',
              tile_txt and tile_txt['first'] and (str(tile_txt['mine']) + '명') in tile_txt['txt'] and '전투력' in tile_txt['txt'], tile_txt)
        await pg.screenshot(path=os.path.join(OUT, 'live-v10-tile-390x844.png'))

        # 저장/불러오기 · 5세력 시작
        facs = await pg.evaluate("""() => {
          const out = [];
          for (const f of YD.FACTIONS) {
            YJ.game.newGame(77, f.id);
            const g = YJ.game, base = g.baseTile('p');
            out.push({ id: f.id, owner: g.tile(base.x, base.y).owner, ai: g.s.ai.length, auto: g.s.autoStrategy });
          }
          return out;
        }""")
        check('L16 5세력 모두 시작 · AI 4세력 · 자동 책략 기본 ON',
              len(facs) == 5 and all(x['owner'] == 'p' and x['ai'] == 4 and x['auto'] is True for x in facs), facs)
        rt = await pg.evaluate("""() => { YJ.game.setAutoStrategy(false); YJ.game.save(true); YJ.game.load();
          const off = YJ.autoOn(); YJ.game.setAutoStrategy(true); YJ.game.save(true); return { off, back: YJ.autoOn() }; }""")
        check('L17 라이브 저장/불러오기 · 자동 책략 상태 유지', rt['off'] is False and rt['back'] is True, rt)

        check('L18 390×844 넘침 0', len(await pg.evaluate('YJ.overflow()')) == 0, await pg.evaluate('YJ.overflow()'))
        check('L19 콘솔 에러 0', len(logs) == 0, logs[:4])
        check('L20 HTTP 4xx/5xx 0', len(fails) == 0, fails[:4])

        # PC
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg2 = await ctx2.new_page()
        await pg2.goto(URL, wait_until='networkidle'); await pg2.wait_for_timeout(900)
        await pg2.evaluate("YJ.game.newGame(5,'wu',{unit:'bow',hero:'jeongbong'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg2.wait_for_timeout(600)
        check('L21 1280×800 게임 넘침 0', len(await pg2.evaluate('YJ.overflow()')) == 0, await pg2.evaluate('YJ.overflow()'))
        await pg2.click('#btnGoal'); await pg2.wait_for_timeout(400)
        wide = await pg2.evaluate("""() => {
          const g = document.querySelector('#modal .rules-grid');
          const el = document.querySelector('#modal'); const r = el.getBoundingClientRect();
          return { cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, cards: document.querySelectorAll('#modal .rule-card').length,
            top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, overflowX: el.scrollWidth - el.clientWidth };
        }""")
        check('L22 1280×800 규칙 2열 · 화면 안 · 넘침 0',
              wide['cols'] == 2 and wide['cards'] == 4 and wide['top'] >= 0 and wide['bottom'] <= wide['vh'] and wide['overflowX'] == 0, wide)
        await pg2.screenshot(path=os.path.join(OUT, 'live-v10-rules-1280x800.png'))
        await ctx2.close()

        await b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print('\n' + '=' * 60)
    print(f'v10 LIVE {passed}/{total} PASS')
    if passed < total:
        for n, ok, d in results:
            if not ok:
                print('FAILED:', n, '—', str(d)[:300])
        sys.exit(1)

if __name__ == '__main__':
    asyncio.run(main())
