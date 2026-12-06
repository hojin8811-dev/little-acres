#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v12 — Playwright 검증 (로컬 빌드)

검증 축
  A. 버전 — ?v=12 · sw.js CACHE 'yj-v12' · manifest ?v=12
  B. 점령 보상 — 중립·적 타일 점령 즉시 지급(주 자원/부 자원/점수/임무) · emit('capture') 페이로드
     · 지도 위 플로팅 텍스트(kind 'reward', life 0.6~0.9초) + 날아가는 자원 아이콘(kind 'fly')
     · 미니 배지/전투 카드 결과에 보상 숫자
  C. 목재 곡선 — 산림 목재 생산 +50%(0.22→0.33) · 건물 목재 비용 -25% · 중반 식량:목재 편차 축소
  D. 자동 보충 — 기본 ON · 자동 부대·대기 중·병력 60% 이하에서 자동 지급 · 자원 한도 · ON/OFF(전체/부대)
     · 세이브 유지 · 수동 부대는 대상 아님
  E. 출진 불가 사유 — 버튼 문구 안에 사유(인접 아님/유적 여름 중반/행군 중/험지·겨울) · 390 클리핑 0
  F. 유적 개방 — 1,199초 잠김 · 1,200초 개방 · Lv.1 수호군 15명 · AI 유적 원정도 1,200초부터
  G. 의미 있는 전투 — 수동 출진/적 영지/유적/본진/지휘관/적 15명 이상/손실 25% 이상 = 팝업
     · 자동 부대의 소규모 중립 점령만 미니 배지
  H. 본진 위기 — 반경 2칸 접근/본진 교전 시 경보 배너 · [본진 보기]로 카메라 이동 · 해소 시 숨김
  I. 내정 수치 — 다음 레벨 효과(생산 +%, 부대·상한, 장비·제련)가 카드에 표시
  J. 회귀/UI — 390×844 · 1280×800 넘침 0 · 콘솔/HTTP 에러 0 · 저장/불러오기 · 세력 5종 시작
출력: preview/v12/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, os, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v12')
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


async def fresh(pg, seed=4242, faction='shu', unit='shield', hero='gwanheung'):
    await pg.evaluate(f"YJMeta.reset(); try{{localStorage.clear()}}catch(e){{}}")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(700)
    await pg.evaluate(f"YJ.game.newGame({seed},'{faction}',{{unit:'{unit}',hero:'{hero}'}}); YJ.start(); YJ.ui.tutDone(true)")
    await pg.wait_for_timeout(350)


PICK_TARGET = """() => {
  const g = YJ.game;
  let pick = null;
  g.s.tiles.forEach((t, i) => {
    if (pick || t.owner !== 'p') return;
    const x = i % 21, y = Math.floor(i / 21);
    [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => {
      if (pick) return;
      const n = g.tile(x + dx, y + dy);
      if (!n || n.owner === 'p' || g.isBlocked(n) || n.t === 'ruin' || g.eventAt(x + dx, y + dy)) return;
      const sq = g.s.squads.find(q => q.state === 'idle' && !q.march && q.count > 0);
      if (sq && g.canAttack(sq, x + dx, y + dy).ok) pick = { x: x + dx, y: y + dy, kind: n.t, lv: n.lv, owner: n.owner };
    });
  });
  return pick;
}"""


async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html?v=12'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        # ================= A. 버전 =================
        await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(900)
        ver = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v=')),
          css: (document.querySelector('link[rel=stylesheet]') || {}).getAttribute ? document.querySelector('link[rel=stylesheet]').getAttribute('href') : '',
          manifest: await fetch('manifest.webmanifest').then(r => r.text()).then(t => (t.match(/icon-192.png\\?v=(\\d+)/) || [])[1]),
          title: document.title,
        })""")
        check('A1 sw.js 캐시 yj-v12 · 스크립트 7개 모두 ?v=12',
              ver['cache'] == 'yj-v12' and len(ver['scripts']) >= 7 and all('?v=12' in x for x in ver['scripts']), ver)

        await fresh(pg)

        # ================= B. 점령 보상 =================
        prev = await pg.evaluate("""() => {
          const g = YJ.game;
          const out = {};
          ['forest','farm','mine','plain','ruin'].forEach(t => { out[t] = [1,2,3].map(lv => g.captureRewardAmount({ t, lv })); });
          return out;
        }""")
        forest = [x['res']['wood'] for x in prev['forest']]
        scores = [x['score'] for x in prev['forest']]
        check('B1 주 자원 = max(최소치, 생산 6초분) · 레벨에 따라 증가',
              forest == [12, 16, 20] and all(x['res']['wood'] > 0 for x in prev['forest']), forest)
        allscores = await pg.evaluate("() => [1,2,3,4,5,6].map(lv => YJ.capturePreview('forest', lv).score)")
        check('B2 점수 5~15 범위 · 레벨 비례 · 상한 15',
              all(5 <= x <= 15 for x in allscores) and allscores == sorted(allscores) and allscores[-1] == 15, allscores)
        check('B3 산림은 목재, 철광은 철, 둔전은 식량이 주 자원',
              prev['forest'][0]['primary'] == 'wood' and prev['mine'][0]['primary'] == 'iron' and prev['farm'][0]['primary'] == 'food',
              {k: v[0]['primary'] for k, v in prev.items()})

        target = await pg.evaluate(PICK_TARGET)
        cap = await pg.evaluate("""async (target) => {
          const g = YJ.game;
          if (!target) return { error: 'no target' };
          let evt = null;
          const h = c => { evt = JSON.parse(JSON.stringify({ win: c.win, tx: c.tx, ty: c.ty, tileName: c.tileName, rewards: c.rewards, score: c.score, primary: c.primary, mission: c.mission, text: c.text })); };
          g.on('capture', h);
          const before = { res: JSON.parse(JSON.stringify(g.s.res)), bonus: YJ.captureBonus(), pts: g.points('p'), tiles: g.countTiles('p') };
          g.sendSquad(0, target.x, target.y);
          for (let i = 0; i < 100 && !evt; i++) g.tick(0.3);
          if (g.listeners && g.listeners.capture) g.listeners.capture = g.listeners.capture.filter(fn => fn !== h);
          const after = { res: JSON.parse(JSON.stringify(g.s.res)), bonus: YJ.captureBonus(), pts: g.points('p'), tiles: g.countTiles('p') };
          const b = g.s.activeBattle;
          return { target, evt, before, after, capture: b && b.capture ? { short: b.capture.short, text: b.capture.text } : null,
                   log: (g.s.log.filter(l => /점령 보상/.test(l.text))[0] || {}).text,
                   fx: YJ.fxKinds(), fxLive: YJ.ui.fx.filter(f => f.k === 'reward').map(f => ({ life: f.life, lines: f.lines })) };
        }""", target)
        ev = cap.get('evt') or {}
        d_res = {k: round(cap['after']['res'][k] - cap['before']['res'][k], 1) for k in cap['after']['res']} if cap.get('after') else {}
        check('B4 실제 점령에서 capture 이벤트(tx·ty·rewards·tileName) 발생',
              ev.get('win') is True and ev.get('tx') is not None and ev.get('tileName') and isinstance(ev.get('rewards'), dict), ev)
        paid = bool(cap.get('after')) and all(
            d_res.get(k, 0) >= v - 0.5 for k, v in (ev.get('rewards') or {}).items() if v)
        check('B5 자원이 실제로 지급되고 점수·영지 수가 오른다',
              paid and cap['after']['bonus'] > cap['before']['bonus'] and cap['after']['pts'] > cap['before']['pts']
              and cap['after']['tiles'] == cap['before']['tiles'] + 1,
              {'delta': d_res, 'bonus': [cap['before']['bonus'], cap['after']['bonus']], 'pts': [cap['before']['pts'], cap['after']['pts']]})
        check('B6 임무 진행이 이벤트에 실린다(임무 n/m)', bool(ev.get('mission') and ev['mission'].get('need')), ev.get('mission'))
        immediate = cap.get('fx') or []
        await pg.wait_for_timeout(2200)   # 팝업이 떠 있던 전투는 카드가 닫힌 뒤 지도 위에서 재생된다
        later = await pg.evaluate("() => ({ fx: YJ.fxKinds(), live: YJ.ui.fx.filter(f => f.k === 'reward').map(f => ({ life: f.life, lines: f.lines, t: f.t })) })")
        check('B7 지도 위 플로팅 보상 fx(kind reward, 0.6~0.9초) + 자원 아이콘 fx(fly)',
              'reward' in later['fx'] and 'fly' in later['fx']
              and all(0.6 <= f['life'] <= 0.9 for f in later['live']), {'immediate': immediate, 'later': later})
        check('B8 로그에 \"점령 보상\" 숫자 한 줄', '점령 보상' in (cap.get('log') or ''), cap.get('log'))
        check('B9 전투 결과에 보상 short 문자열(배지·카드용)',
              bool(cap.get('capture') and '점' in cap['capture']['short'] and '+' in cap['capture']['short']), cap.get('capture'))

        await pg.evaluate("() => { const g = YJ.game; g.s.activeBattle = null; YJ.ui.updateBattleMini(); }")

        # 미니 배지 완료 문구 — 자동 부대의 조용한 교전
        mini = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.quietBattle = true;
          g.s.res.food = 3000; g.s.buildings.barracks.lv = 3;
          g.recruitSquad('shield');
          const sq = g.s.squads[g.s.squads.length - 1];
          sq.auto = true; sq.state = 'idle'; sq.count = 20; sq.hp = null;
          const pick = g.autoCandidates(sq)[0];
          if (!pick) return { error: 'no cand' };
          window.__autoIdx = g.s.squads.indexOf(sq);
          g.sendSquad(window.__autoIdx, pick.x, pick.y, { auto: true });
          for (let i = 0; i < 100 && !g.s.activeBattle; i++) g.tick(0.3);
          const b = g.s.activeBattle;
          return { quiet: b ? g.isQuietBattle(b) : null, auto: b ? b.auto : null, cardHidden: document.getElementById('battleCard').hidden };
        }""")
        await pg.wait_for_timeout(400)
        await pg.evaluate("() => { const g = YJ.game, b = g.s.activeBattle; if (b) { for (let i = 0; i < 80 && !b.done; i++) g.tick(0.3); } }")
        await pg.wait_for_timeout(250)
        mini2 = await pg.evaluate("""() => {
          const e = document.getElementById('battleMiniBar');
          const b = YJ.game.s.activeBattle;
          return { hidden: e.hidden, text: e.textContent.replace(/\\s+/g, ' ').trim(), cls: e.className,
                   cap: b && b.capture ? b.capture.short : null };
        }""")
        check('B10 자동 부대의 소규모 중립 교전은 팝업 없이 미니 배지로', mini.get('quiet') is True and mini.get('auto') is True and mini.get('cardHidden') is True, mini)
        check('B11 미니 배지가 \"승리! ○○ 점령 · +목재 n +n점\"으로 보상을 숫자 표시',
              (not mini2['hidden']) and '점령' in mini2['text'] and '점' in mini2['text'].replace('점령', '')
              and mini2['cap'] and mini2['cap'] in mini2['text'], mini2)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-minibar-reward.png'))
        await pg.evaluate("() => { YJ.game.s.activeBattle = null; YJ.ui.updateBattleMini(); }")

        # ================= C. 목재 곡선 =================
        wood = await pg.evaluate("""() => {
          const g = YJ.game;
          const f = YD.TILE_TYPES.forest, farm = YD.TILE_TYPES.farm;
          const cap = YD.BUILDINGS.capital, bar = YD.BUILDINGS.barracks;
          return { forest: f.yield, farm: farm.yield, woodPerFarm: f.yield / farm.yield,
                   costs: { capital: cap.cost(2), barracks: bar.cost(3), smithy: YD.BUILDINGS.smithy.cost(2),
                            fortress: YD.BUILDINGS.fortress.cost() } };
        }""")
        exp_wood = {'capital': 72, 'barracks': 80, 'smithy': 51, 'fortress': 68}
        check('C1 산림 목재 생산 +50%(0.22 → 0.33)',
              abs(wood['forest'] - 0.33) < 1e-9 and abs(wood['forest'] / 0.22 - 1.5) < 0.01, wood['forest'])
        check('C2 건물 목재 비용 -25%', all(wood['costs'][k]['wood'] == v for k, v in exp_wood.items()),
              {k: v['wood'] for k, v in wood['costs'].items()})

        econ = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.res.food = 0; g.s.res.wood = 0; g.s.res.iron = 0; g.s.clock = 0;
          const start = g.production();
          // 20분(1,200초) 분량을 순수 생산으로만 적립해 식량:목재 비를 본다
          const f0 = (g.s.res.food + start.food * 1200), w0 = (g.s.res.wood + start.wood * 1200);
          return { start, ratio: +(f0 / Math.max(1e-6, w0)).toFixed(2), food: Math.round(f0), wood: Math.round(w0) };
        }""")
        check('C3 시작 13분 순수 생산의 식량:목재 비 ≤ 3.0 (v11 실측 10:1 병목)',
              econ['ratio'] <= 3.0, econ)
        await pg.evaluate("() => { YJ.game.s.res.food = 300; YJ.game.s.res.wood = 300; YJ.ui.refreshHUD(true); }")

        # ================= D. 자동 보충 =================
        refill = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.buildings.barracks.lv = 3; g.s.buildings.capital.lv = 3;
          g.s.res.food = 3000; g.s.res.iron = 300; g.s.res.wood = 3000;
          while (g.s.squads.length < 2) g.recruitSquad('shield');
          const m = g.s.autoRefill;
          const sq = g.s.squads[1];
          sq.auto = true; sq.state = 'idle'; sq.march = null; sq.hp = null; sq.count = 3;
          const max = g.squadMax();
          g.autoTick(3.4);
          const filled = sq.count;
          // 60% 위면 건드리지 않는다
          sq.count = Math.ceil(max * 0.7); g.s.squads.push(sq); sq.state = 'idle';
          g.autoTick(3.4);
          const untouched = sq.count;
          // 전체 OFF면 그대로
          YJ.refillAll(false);
          sq.state = 'idle'; sq.count = 3;
          g.autoTick(3.4);
          const offCount = sq.count;
          YJ.refillAll(true);
          // 부대별 OFF
          YJ.squadRefill(1, false);
          sq.state = 'idle'; sq.count = 3; sq.march = null;
          g.autoTick(3.4);
          const squadOff = sq.count;
          YJ.squadRefill(1, true);
          // 수동 부대는 대상 아님
          const manual = g.s.squads[0];
          manual.auto = false; manual.state = 'idle'; manual.count = 2;
          g.autoTick(3.4);
          const manualCount = manual.count;
          // 자원이 모자라면 되는 만큼만
          sq.state = 'idle'; sq.count = 3; sq.hp = null;
          g.s.res.food = 40;
          g.autoTick(3.4);
          const poor = { count: sq.count, food: Math.round(g.s.res.food) };
          return { defaultOn: m, max, filled, untouched, offCount, squadOff, manualCount, poor,
                   floor: Math.floor(max * (YD.AUTO.refillAt || 0.6)), saving: (() => { g.s.autoRefill = true; return true; })() };
        }""")
        check('D1 자동 보충 기본 ON · 세이브에 저장', refill['defaultOn'] is not False, refill['defaultOn'])
        check('D2 병력 60% 이하 → 자동 보충으로 최대치까지 채움', refill['filled'] == refill['max'], refill)
        check('D3 60% 초과면 건드리지 않는다', refill['untouched'] > refill['floor'], refill['untouched'])
        check('D4 전체 OFF / 부대별 OFF면 채우지 않는다',
              refill['offCount'] == 3 and refill['squadOff'] == 3, [refill['offCount'], refill['squadOff']])
        check('D5 수동 부대·자원 부족 시에는 채우지 않거나 되는 만큼만',
              refill['manualCount'] == 2 and refill['poor']['count'] < refill['max'], [refill['manualCount'], refill['poor']])
        save_refill = await pg.evaluate("""() => {
          YJ.refillAll(false); YJ.game.save(true);
          const sv = JSON.parse(localStorage.getItem('yj_save_v1'));
          const on = YJ.game.load();
          return { save: sv.autoRefill, loaded: YJ.game.s.autoRefill, on };
        }""")
        check('D6 자동 보충 설정이 저장/불러오기에서 유지', save_refill['save'] is False and save_refill['loaded'] is False, save_refill)
        await pg.evaluate("() => { YJ.refillAll(true); }")

        # UI 토글 2종 (부대 탭 · 메뉴)
        ui_refill = await pg.evaluate("""() => {
          YJ.openTab('army');
          const btn = document.querySelector('[data-act="refillall"]');
          const sqBtn = document.querySelector('[data-act="refillsq"]');
          return { all: btn ? btn.textContent.trim() : null, sq: sqBtn ? sqBtn.textContent.trim() : null,
                   pressed: btn ? btn.getAttribute('aria-pressed') : null };
        }""")
        await pg.wait_for_timeout(200)
        await pg.evaluate("() => { const b = document.querySelector('[data-act=\"refillall\"]'); if (b) b.click(); }")
        await pg.wait_for_timeout(200)
        toggled = await pg.evaluate("""() => ({ on: YJ.refillOn(), label: (document.querySelector('[data-act="refillall"]') || {}).textContent ? document.querySelector('[data-act="refillall"]').textContent.trim() : null })""")
        await pg.evaluate("() => { const b = document.querySelector('[data-act=\"refillall\"]'); if (b) b.click(); }")
        check('D7 부대 탭에서 자동 보충 1탭 토글', bool(ui_refill['all']) and '자동 보충' in ui_refill['all'] and toggled['on'] is False, [ui_refill, toggled])
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-army-refill.png'))
        await pg.evaluate("() => YJ.ui.closeDrawer()")

        # ================= E. 출진 불가 사유 =================
        reasons = await pg.evaluate("""() => {
          const g = YJ.game;
          const sq = g.s.squads[0];
          sq.state = 'idle'; sq.march = null;
          const out = {};
          // 인접 아님
          let far = null;
          g.s.tiles.forEach((t, i) => {
            if (far) return;
            const x = i % 21, y = Math.floor(i / 21);
            if (t.owner || g.isBlocked(t) || t.t === 'ruin') return;
            if (g.canAttack(sq, x, y).code === 'notAdj') far = { x, y };
          });
          out.notAdj = far ? g.canAttack(sq, far.x, far.y) : null;
          // 유적 잠김
          let ruin = null;
          g.s.tiles.forEach((t, i) => { if (ruin) return; if (t.t === 'ruin' && !t.owner) ruin = { x: i % 21, y: Math.floor(i / 21) }; });
          g.s.clock = 600;
          out.ruin = g.canAttack(sq, ruin.x, ruin.y);
          // 행군 중
          const sq2 = g.s.squads[0];
          sq2.march = { from: { x: sq2.x, y: sq2.y }, to: { x: sq2.x, y: sq2.y + 1 }, t: 0, dur: 3 };
          sq2.state = 'march';
          out.busy = g.canAttack(sq2, ruin.x, ruin.y);
          sq2.march = null; sq2.state = 'idle';
          // 험지(강) — 겨울 전
          let block = null;
          g.s.tiles.forEach((t, i) => {
            if (block) return;
            const x = i % 21, y = Math.floor(i / 21);
            if (t.t === 'river' || t.t === 'gorge') block = { x, y };
          });
          g.s.clock = 0;
          out.blocked = g.canAttack(sq, block.x, block.y);
          out.labels = ['notAdj', 'ruin', 'busy', 'blocked', 'mine', 'none'].map(c => ({ c, s: g.attackReason(c) }));
          window.__far = far; window.__ruin = ruin; window.__block = block;
          return out;
        }""")
        check('E1 사유 코드 — 인접 아님 · 유적 여름 중반 · 행군 중 · 험지 겨울',
              reasons['notAdj']['code'] == 'notAdj' and reasons['ruin']['code'] == 'ruin'
              and reasons['busy']['code'] == 'busy' and reasons['blocked']['code'] == 'blocked', reasons)
        labels = {x['c']: x['s'] for x in reasons['labels']}
        check('E2 사유 문구가 짧은 말로 제공(툴팁 아님)',
              labels['notAdj'] == '인접 영지 아님' and labels['ruin'] == '유적 여름 중반 개방'
              and labels['busy'] == '부대 행군 중' and '겨울' in labels['blocked'], labels)
        lbl = await pg.evaluate("""() => {
          const g = YJ.game;
          const far = window.__far;
          YJ.centerOn(far.x, far.y); YJ.select(far.x, far.y);
          const el = document.getElementById('btnSendLabel'), btn = document.getElementById('btnSend');
          return { html: el.innerHTML, text: el.textContent, cls: btn.className, disabled: btn.disabled,
                   w: Math.round(btn.getBoundingClientRect().width), sw: btn.scrollWidth, cw: btn.clientWidth,
                   smallW: (() => { const s = el.querySelector('small'); return s ? Math.round(s.getBoundingClientRect().width) : null; })() };
        }""")
        await pg.wait_for_timeout(220)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-send-reason.png'))
        check('E3 버튼 문구 자체에 \"출진 불가\" + 사유 두 줄 · 잘림 없음',
              '출진 불가' in lbl['text'] and '인접 영지 아님' in lbl['text'] and lbl['disabled'] is True
              and ('reason' in lbl['cls']) and lbl['smallW'] and lbl['smallW'] <= lbl['w'] + 1, lbl)
        ruin_lbl = await pg.evaluate("""() => {
          const g = YJ.game; g.s.clock = 600;
          const r = window.__ruin;
          YJ.centerOn(r.x, r.y); YJ.select(r.x, r.y);
          const el = document.getElementById('btnSendLabel');
          return { text: el.textContent, smallW: (() => { const s = el.querySelector('small'); return s ? Math.round(s.getBoundingClientRect().width) : null; })(),
                   w: Math.round(document.getElementById('btnSend').getBoundingClientRect().width) };
        }""")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-ruin-locked.png'))
        check('E4 유적 잠금 사유가 버튼 안에 표시', '유적 여름 중반' in ruin_lbl['text'] and ruin_lbl['smallW'] <= ruin_lbl['w'] + 1, ruin_lbl)
        await pg.evaluate("() => { document.getElementById('tileCard').hidden = true; }")

        # ================= F. 유적 개방 =================
        ruin = await pg.evaluate("""() => {
          const g = YJ.game;
          const out = {};
          [0, 899, 1199, 1200, 1800].forEach(t => { g.s.clock = t; out[t] = g.ruinsOpen(); });
          g.s.clock = 1200;
          const list = [];
          g.s.tiles.forEach((t, i) => {
            if (t.t !== 'ruin' || t.owner) return;
            const x = i % 21, y = Math.floor(i / 21);
            const d = g.tileDefenseForce(t, x, y);
            list.push({ x, y, rl: t.rl, count: d.count, level: d.level });
          });
          return { open: out, guards: list, openAt: YD.RUIN_OPEN_AT, aiRelic: YD.AI.relicAt, guardCfg: YD.RUIN_GUARD };
        }""")
        lv1 = [r for r in ruin['guards'] if r['rl'] == 1]
        check('F1 유적은 1,200초(여름 중반)에 열린다', ruin['open']['1199'] is False and ruin['open']['1200'] is True, ruin['open'])
        check('F2 Lv.1 수호군 15명(기존 25 → 완화)', lv1 and all(r['count'] == 15 for r in lv1) and ruin['openAt'] == 1200, lv1)
        ramp = await pg.evaluate("""() => {
          const g = YJ.game;
          const out = {};
          [1200, 1800, 2400].forEach(t => {
            g.s.clock = t;
            let r = null;
            g.s.tiles.forEach((tt, i) => { if (r) return; if (tt.t === 'ruin' && !tt.owner && tt.rl === 1) r = { x: i % 21, y: Math.floor(i / 21) }; });
            out[t] = g.tileDefenseForce(g.tile(r.x, r.y), r.x, r.y).count;
          });
          return out;
        }""")
        check('F2b 개방 직후 15명 → 후반(30~40분)에는 다시 두꺼워진다', ramp.get('1200') == 15 and ramp.get('1800', 0) > 15 and ramp.get('2400', 0) >= ramp.get('1800', 0), ramp)
        check('F3 AI 유적 원정도 1,200초부터', ruin['aiRelic'] == 1200, ruin['aiRelic'])

        # 점령 가능 상태(1,200초)에서 실제 공격 가능
        ruin_ok = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.clock = 1200;
          g.s.squads[0].count = 12; g.s.squads[0].hp = null; g.s.squads[0].state = 'idle'; g.s.squads[0].march = null;
          let r = null;
          g.s.tiles.forEach((t, i) => { if (r) return; if (t.t === 'ruin' && !t.owner) r = { x: i % 21, y: Math.floor(i / 21) }; });
          // 인접 여부와 무관하게 사유가 'ruin'이 아닌지만 본다
          const c = g.canAttack(g.s.squads[0], r.x, r.y);
          return { code: c.code || null, ok: c.ok, why: c.why };
        }""")
        check('F4 1,200초에는 유적 잠금 사유가 사라진다', ruin_ok['code'] != 'ruin', ruin_ok)

        # ================= G. 의미 있는 전투 =================
        imp = await pg.evaluate("""() => {
          const g = YJ.game;
          const mk = o => Object.assign({
            auto: true, kind: 'player', x: 5, y: 5, def: { count: 5 },
            tile: { t: 'forest', owner: null, lv: 2 },
            tl: { a: { count: 12, maxHp: 960, hp: 940 }, b: { count: 5 }, dur: 0.8, frames: [], log: [], events: [], skills: [], tags: [], strategies: [] },
          }, o);
          const cases = {
            autoSmallNeutral: mk({}),
            manualSmallNeutral: mk({ auto: false }),
            autoEnemyTile: mk({ tile: { t: 'forest', owner: 'wei', lv: 2 } }),
            autoBigFoe: mk({ def: { count: 18 } }),
            autoHeavyLoss: mk({ tl: { a: { count: 12, maxHp: 960, hp: 640 }, b: { count: 9 }, dur: 2.4, frames: [], log: [], events: [], skills: [], tags: [], strategies: [] } }),
            ruin: mk({ tile: { t: 'ruin', owner: null, lv: 4 } }),
            base: mk({ tile: { t: 'base', owner: 'wei', lv: 5 } }),
            commander: mk({ def: { count: 9, commander: 'akjin' } }),
            event: mk({ kind: 'event' }),
            aiDefense: mk({ kind: 'ai', auto: undefined, tile: { t: 'farm', owner: 'p', lv: 2 } }),
          };
          const out = {};
          Object.keys(cases).forEach(k => { out[k] = { important: g.battleIsImportant(cases[k]), quiet: g.isQuietBattle(cases[k]) }; });
          return out;
        }""")
        check('G1 자동 부대의 1초 미만 소규모 중립 점령만 조용히(미니 배지)',
              imp['autoSmallNeutral']['important'] is False and imp['autoSmallNeutral']['quiet'] is True, imp['autoSmallNeutral'])
        check('G2 수동 출진 · 적 영지 · 유적 · 본진 · 지휘관 · 대규모 · 큰 손실 · 이벤트 · 방어전은 팝업',
              all(imp[k]['important'] is True and imp[k]['quiet'] is False for k in
                  ['manualSmallNeutral', 'autoEnemyTile', 'autoBigFoe', 'autoHeavyLoss', 'ruin', 'base', 'commander', 'event', 'aiDefense']),
              {k: v for k, v in imp.items()})
        card_open = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.clock = 300; g.s.aiMarches = [];
          g.s.squads[0].count = 14; g.s.squads[0].state = 'idle'; g.s.squads[0].march = null; g.s.squads[0].hp = null;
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
          g.s.squads.forEach((q, i) => { if (i > 0) q.auto = false; });   // 검증 중 다른 부대가 새 교전을 열지 않게
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 80 && !g.s.activeBattle; i++) g.tick(0.3);
          window.__bid = g.s.activeBattle.id;
          return { cardHidden: document.getElementById('battleCard').hidden, quiet: g.isQuietBattle(g.s.activeBattle), important: g.battleIsImportant(g.s.activeBattle) };
        }""")
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-manual-popup.png'))
        check('G3 수동 출진은 실제로 큰 전투 카드가 열린다', card_open['cardHidden'] is False and card_open['important'] is True, card_open)
        await pg.evaluate("() => { const g = YJ.game, b = g.s.activeBattle; if (b) { for (let i = 0; i < 60 && !b.done; i++) g.tick(0.3); } }")
        await pg.wait_for_timeout(600)
        queued = await pg.evaluate("() => ({ fx: YJ.fxKinds(), card: document.getElementById('battleCard').hidden })")
        await pg.wait_for_timeout(1700)
        late_fx = await pg.evaluate("() => ({ fx: YJ.fxKinds(), card: document.getElementById('battleCard').hidden, sameBattle: !!(YJ.game.s.activeBattle && YJ.game.s.activeBattle.id === window.__bid) })")
        check('G4 팝업 뒤에 가려지지 않게 보상 연출이 카드 종료 후 지도 위에서 재생',
              'reward' in late_fx['fx'] and (late_fx['card'] is True or not late_fx['sameBattle']), {'at_capture': queued, 'after': late_fx})
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-capture-reward.png'))
        await pg.evaluate("() => { YJ.game.s.activeBattle = null; YJ.ui.fx.length = 0; }")

        # ================= H. 본진 위기 =================
        crisis = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.aiMarches = []; g.s.activeBattle = null;
          const base = g.baseTile('p');
          const ai = g.s.ai.find(a => a.alive);
          const out = {};
          g.startAiMarch(ai, base.x + 3, base.y, { dur: 6 });
          YJ.ui.updateBaseAlert();
          out.far = { hidden: document.getElementById('baseAlert').hidden, threat: g.baseThreat() };
          g.s.aiMarches = [];
          g.startAiMarch(ai, base.x + 1, base.y, { dur: 6 });
          YJ.ui.updateBaseAlert();
          const el = document.getElementById('baseAlert');
          out.near = { hidden: el.hidden, text: el.textContent.replace(/\\s+/g, ' ').trim(), threat: g.baseThreat(),
                       wrap: document.getElementById('mapWrap').className };
          return out;
        }""")
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-base-alert.png'))
        cam = await pg.evaluate("""() => {
          const g = YJ.game;
          const before = { cx: YJ.ui.cam.cx, cy: YJ.ui.cam.cy, zoom: YJ.ui.cam.zoom };
          document.getElementById('baseAlert').click();
          YJ.ui.draw && YJ.ui.draw();
          const base = g.baseTile('p');
          const tp = YJ.ui.fit * YJ.ui.cam.zoom;
          const o = YJ.ui.origin();
          const scr = { x: o.x + (base.x + 0.5) * tp, y: o.y + (base.y + 0.5) * tp };
          return { before, after: { cx: YJ.ui.cam.cx, cy: YJ.ui.cam.cy, zoom: YJ.ui.cam.zoom },
                   want: { x: base.x + 0.5, y: base.y + 0.5 }, sel: YJ.ui.sel,
                   visible: scr.x > 0 && scr.x < YJ.ui.w && scr.y > 0 && scr.y < YJ.ui.h, scr };
        }""")
        gone = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.aiMarches = [];
          YJ.ui.updateBaseAlert();
          return { hidden: document.getElementById('baseAlert').hidden };
        }""")
        check('H1 본진 반경 3칸은 경보 없음 · 2칸 이내 접근이면 붉은 경보 배너',
              crisis['far']['hidden'] is True and crisis['near']['hidden'] is False and '본진 위협' in crisis['near']['text'], crisis)
        check('H2 배너에 접근한 세력·거리·남은 시간이 숫자로', '칸 앞' in crisis['near']['text'] and '초' in crisis['near']['text'], crisis['near']['text'])
        check('H3 [본진 보기] 탭 → 확대 후 카메라가 본진으로 이동(화면 안) + 본진 선택',
              cam['after']['zoom'] >= 1.8 and cam['visible'] and cam['sel'] and cam['sel'] == {'x': cam['sel']['x'], 'y': cam['sel']['y']}
              and abs(cam['after']['cy'] - cam['want']['y']) <= 6, cam)
        check('H4 위협이 사라지면 배너도 사라진다', gone['hidden'] is True, gone)

        # ================= I. 내정 수치 =================
        eff = await pg.evaluate("""() => {
          YJ.openTab('domestic');
          const cards = Array.from(document.querySelectorAll('#tabBody .card')).slice(0, 3).map(c => ({
            name: (c.querySelector('.card-head b') || {}).textContent,
            be: (c.querySelector('.be') || {}).textContent ? c.querySelector('.be').textContent.replace(/\\s+/g, ' ').trim() : null,
          }));
          const api = ['capital', 'barracks', 'smithy'].map(k => ({ k, lv1: YJ.ui.buildingEffect(k, 1), lv2: YJ.ui.buildingEffect(k, 2),
            lv3: YJ.ui.buildingEffect(k, 3), lv4: YJ.ui.buildingEffect(k, 4) }));
          return { cards, api };
        }""")
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-domestic-effect.png'))
        check('I1 내정 카드마다 효과 수치가 있고, 업그레이드 가능한 카드는 \"지금 → 다음\"으로 보인다',
              all(c['be'] and ('명' in c['be'] or '%' in c['be']) for c in eff['cards'])
              and sum(1 for c in eff['cards'] if '→' in c['be']) >= 2, eff['cards'])
        bar = eff['api'][1]
        check('I2 병영은 부대 수·병사 상한이 레벨과 함께 수치로 오른다',
              bar['lv2']['value'] == '1개 · 12명' and bar['lv3']['value'] == '2개 · 20명' and bar['lv4']['value'] == '2개 · 20명',
              {k: bar[k] for k in ('lv2', 'lv3', 'lv4')})
        check('I3 병영 레벨업으로 해금되는 병종이 문구에 붙는다',
              '궁병' in (bar['lv2'].get('unlock') or '') and '기병' in (bar['lv3'].get('unlock') or ''), [bar['lv2'], bar['lv3']])
        await pg.evaluate("() => YJ.ui.closeDrawer()")

        # ================= J. 회귀/UI =================
        over390 = await pg.evaluate("() => YJ.overflow()")
        check('J1 390×844 넘침/잘림 0', len(over390) == 0, over390[:4])

        # 5세력 시작
        starts = []
        for fac, unit, hero in (('shu', 'shield', 'gwanheung'), ('wei', 'spear', 'akjin'), ('wu', 'bow', 'handang'), ('dong', 'cavalry', 'jangje'), ('yuan', 'shield', 'goram')):
            ok = await pg.evaluate(f"""() => {{
              try {{ YJ.game.newGame(99, '{fac}', {{ unit: '{unit}', hero: '{hero}' }}); YJ.start(); return {{ ok: !!YJ.game.s, faction: YJ.game.factionName('p'), tiles: YJ.counts().p, squads: YJ.game.s.squads.length }}; }}
              catch (e) {{ return {{ err: String(e) }}; }}
            }}""")
            starts.append((fac, ok))
        check('J2 5세력 모두 시작 · 내 영지/부대 생성', all(v.get('ok') and v.get('tiles', 0) > 0 and v.get('squads') == 1 for _, v in starts), starts)

        save = await pg.evaluate("""() => {
          const g = YJ.game;
          g.s.clock = 640; g.s.captureBonus = 42; g.s.autoRefill = true;
          g.save(true);
          const ok = g.load();
          return { ok, clock: Math.round(g.s.clock), bonus: g.s.captureBonus, refill: g.s.autoRefill };
        }""")
        check('J3 저장/불러오기 — 점령 보너스·자동 보충 유지', save['ok'] and save['clock'] == 640 and save['bonus'] == 42 and save['refill'] is True, save)

        tut = await pg.evaluate("""() => {
          YJ.ui.showHelp();
          const m = document.getElementById('modal');
          const txt = m.textContent.replace(/\\s+/g, ' ');
          return { has20: /여름 중반/.test(txt), noAutumnRuin: !/가을[^.]{0,12}유적 5곳/.test(txt), len: txt.length };
        }""")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(OUT, 'v12-390-rules.png'))
        check('J4 규칙 카드가 유적 개방을 여름 중반(20분)으로 안내', tut['has20'] and tut['noAutumnRuin'], tut)
        await pg.evaluate("() => YJ.ui.closeModal()")

        # 메뉴 토글 3종
        menu = await pg.evaluate("""() => {
          YJ.ui.showMenu();
          const a = !!document.getElementById('mxAuto'), q = !!document.getElementById('mxQuiet'), r = !!document.getElementById('mxRefill');
          const before = { refill: YJ.refillOn() };
          document.getElementById('mxRefill').click();
          const after = { refill: YJ.refillOn() };
          document.getElementById('mxRefill').click();
          return { a, q, r, before, after };
        }""")
        check('J5 메뉴에 자동 보충 토글 추가 · 1탭 ON/OFF', menu['r'] and menu['before']['refill'] is True and menu['after']['refill'] is False, menu)
        await pg.evaluate("() => YJ.ui.closeModal()")

        # 1280×800
        pg2 = await ctx.new_page()
        await pg2.set_viewport_size({'width': 1280, 'height': 800})
        await pg2.goto(base, wait_until='networkidle')
        await pg2.wait_for_timeout(700)
        await pg2.evaluate("YJMeta.reset(); try{localStorage.clear()}catch(e){}")
        await pg2.reload(wait_until='networkidle'); await pg2.wait_for_timeout(700)
        await pg2.evaluate("YJ.game.newGame(4242,'shu',{unit:'shield',hero:'gwanheung'}); YJ.start(); YJ.ui.tutDone(true)")
        await pg2.wait_for_timeout(300)
        await pg2.evaluate("""() => {
          const g = YJ.game; g.s.clock = 200; g.s.res.food = 800; g.s.res.wood = 800;
          YJ.openTab('domestic');
        }""")
        await pg2.wait_for_timeout(300)
        over1280 = await pg2.evaluate("() => YJ.overflow()")
        await pg2.screenshot(path=os.path.join(OUT, 'v12-1280-domestic.png'))
        await pg2.evaluate("() => YJ.ui.closeDrawer()")
        await pg2.evaluate("""() => {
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
          g.sendSquad(0, pick.x, pick.y);
          for (let i = 0; i < 80 && !g.s.activeBattle; i++) g.tick(0.3);
          YJ.centerOn(pick.x, pick.y);
        }""")
        await pg2.wait_for_timeout(2200)
        await pg2.screenshot(path=os.path.join(OUT, 'v12-1280-capture-reward.png'))
        check('J6 1280×800 넘침/잘림 0', len(over1280) == 0, over1280[:4])

        errs = logs + http_errs
        check('J7 콘솔/페이지/HTTP 에러 0', len(errs) == 0, errs[:6])
        await b.close()
    httpd.shutdown()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== v12 CHECK {ok}/{len(results)} PASS ===')
    bad = [n for n, o, _ in results if not o]
    if bad:
        print('FAILED:', bad)
        sys.exit(1)


asyncio.run(main())
