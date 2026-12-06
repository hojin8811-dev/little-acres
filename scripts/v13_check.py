#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v13 — Playwright 검증 (로컬 빌드)

검증 축
  A. 버전 — index.html css/script `?v=13` · manifest 아이콘 v13 · sw.js `CACHE='yj-v13'`
  B. 영웅 카드 (390×844) — 배지(미배치/N부대)가 초상화 우상단 · 이름·병과와 겹침 0
     · 병과 배지 = 아이콘+글자(방패/창병/궁병/기병) + 병종별 색 4종 · 이름/병과 잘림 0
     · 이름 위를 덮는 요소 0 · 3열 카드 높이 균일 · 미보유 카드도 병과 표시
  C. 영웅 카드 (360×800) — 같은 겹침/잘림/덮임 0
  D. 적 행군 로그 — `(${x},{y})` 오타 제거: 경보 로그에 실제 좌표, 600틱 로그 전체에
     `{x}`/`{y}`/`undefined`/`NaN` 0건, 화면 로그 박스에도 0건
  E. 회귀 — 390·1280 넘침 0 · 콘솔/HTTP 에러 0 · 카드 탭 → 상세 · 세이브/불러오기 · 부대 탭
출력: preview/v13/*.png + PASS/FAIL 요약
"""
import asyncio, functools, http.server, os, re, socketserver, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v13')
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


async def fresh(pg, seed=4242):
    await pg.evaluate("YJMeta.reset(); try{localStorage.clear()}catch(e){}")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(700)
    await pg.evaluate("YJ.game.newGame(%d,'shu',{unit:'shield',hero:'gwanheung'}); YJ.start(); YJ.ui.tutDone(true)" % seed)
    await pg.wait_for_timeout(350)


# 영웅 탭을 4병종이 섞인 보유/미배치/배치 중 + 미보유 카드가 보이게 세팅
SETUP_HEROES = """() => {
  const g = YJ.game, s = g.s;
  const pool = YD.heroesOf('shu').filter(h => !s.heroesOwned.includes(h.id));
  const pick = pool.slice(0, 8);
  pick.forEach(h => s.heroesOwned.push(h.id));
  const units = ['shield', 'spear', 'bow', 'cavalry', 'shield', 'spear', 'bow', 'cavalry'];
  pick.forEach((h, i) => { h.unit = units[i % 4]; });
  const base = s.squads[0];
  if (s.squads.length < 2 && base) s.squads.push(Object.assign({}, base, {
    id: 'sq' + (s.squadSeq++), unit: 'spear', hero: null, march: null, state: 'idle', gear: {},
  }));
  if (s.squads[0]) s.squads[0].hero = pick[0].id;
  if (s.squads[1]) s.squads[1].hero = pick[1].id;
  YJ.ui.heroSel = null;
  YJ.openTab('hero');
  return { owned: s.heroesOwned.length, squads: s.squads.map(q => q.hero) };
}"""

# 카드 지오메트리 감사 — 겹침/잘림/덮임/위치/문구/색
AUDIT = """() => {
  const bad = [], tiles = [...document.querySelectorAll('.hero-tile')];
  const R = el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const body = document.querySelector('#tabBody');
  const clip = body ? R(body) : { x: 0, y: 0, r: innerWidth, b: innerHeight };
  const inView = p => p.y >= clip.y && p.b <= clip.b && p.x >= clip.x && p.r <= clip.r;
  const hit = (a, b) => !(a.r <= b.x + 0.5 || b.r <= a.x + 0.5 || a.b <= b.y + 0.5 || b.b <= a.y + 0.5);
  const units = {}, labels = [], heights = [], badges = [];
  let viewed = 0;
  const shorts = { shield: '방패', spear: '창병', bow: '궁병', cavalry: '기병' };
  tiles.forEach((t, i) => {
    const tr = R(t);
    const part = { rar: t.querySelector('.rar'), assign: t.querySelector('.assign'), hn: t.querySelector('.hn'), hu: t.querySelector('.hu'), img: t.querySelector('img') };
    const pr = {};
    for (const k in part) if (part[k]) pr[k] = R(part[k]);
    for (const k in pr) {
      const p = pr[k];
      if (p.x < tr.x - 0.6 || p.r > tr.r + 0.6 || p.y < tr.y - 0.6 || p.b > tr.b + 0.6)
        bad.push({ i, why: 'outside-tile', k, p, tr });
    }
    const keys = ['rar', 'assign', 'hn', 'hu'];
    for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++)
      if (pr[keys[a]] && pr[keys[b]] && hit(pr[keys[a]], pr[keys[b]])) bad.push({ i, why: 'overlap', a: keys[a], b: keys[b] });
    if (!pr.hn || !pr.hu || !pr.assign) { bad.push({ i, why: 'missing-part', has: Object.keys(pr) }); return; }
    const hn = part.hn, hu = part.hu, span = hu.querySelector('span'), asg = part.assign;
    if (hn.scrollWidth > hn.clientWidth + 1) bad.push({ i, why: 'name-clipped', t: hn.textContent.trim(), sw: hn.scrollWidth, cw: hn.clientWidth });
    if (span && span.scrollWidth > span.clientWidth + 1) bad.push({ i, why: 'unit-clipped', t: span.textContent.trim() });
    if (asg.scrollWidth > asg.clientWidth + 1) bad.push({ i, why: 'badge-clipped', t: asg.textContent.trim() });
    // 이름 한가운데를 실제로 덮고 있는 요소 = 이름 자신이어야 한다 (화면에 보이는 카드만)
    const hb = hn.getBoundingClientRect();
    if (inView({ x: hb.x, y: hb.y, r: hb.right, b: hb.bottom })) {
      viewed++;
      const topEl = document.elementFromPoint(hb.x + hb.width / 2, hb.y + hb.height / 2);
      if (!(topEl === hn || hn.contains(topEl))) bad.push({ i, why: 'name-covered', by: topEl && (topEl.className || topEl.tagName) });
    }
    // 배지는 초상화 우상단(타일 상단 40% 안, 오른쪽 절반)
    if (pr.assign.y > tr.y + tr.h * 0.4 || pr.assign.x < tr.x + tr.w * 0.4) bad.push({ i, why: 'badge-not-top-right', a: pr.assign, tr, img: pr.img });
    // 이름·병과 줄은 초상화 아래 (초상화를 덮지 않는다)
    if (pr.img && pr.hn.y < pr.img.b - 0.5) bad.push({ i, why: 'name-over-portrait', hn: pr.hn, img: pr.img });
    const id = t.dataset.id, h = YD.heroById(id);
    const want = h ? shorts[h.unit] : '?';
    const got = span ? span.textContent.trim() : '';
    if (got !== want) bad.push({ i, why: 'unit-mismatch', id, got, want });
    labels.push(got);
    units[got] = getComputedStyle(hu).backgroundColor;
    heights.push(Math.round(tr.h));
    badges.push({ i, t: asg.textContent.trim(), cls: asg.className });
  });
  return { tiles: tiles.length, bad, labels: [...new Set(labels)], colors: units, heights: [...new Set(heights)], badges: badges.slice(0, 12), viewed };
}"""

LOG_AUDIT = """() => {
  const s = YJ.game.s, txt = (s.log || []).map(x => x.text);
  const box = document.querySelector('#logBox');
  const shown = box ? box.textContent : '';
  const bad = txt.filter(t => /\\{x\\}|\\{y\\}|undefined|NaN/.test(t));
  return {
    n: txt.length, bad,
    shownBad: /\\{x\\}|\\{y\\}|undefined/.test(shown),
    warn: txt.filter(t => /군세가/.test(t)).slice(-3),
  };
}"""


async def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}/index.html?v=13'
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    logs, http_errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])

        # ---------- 390×844 : 주 검증 ----------
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: http_errs.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        resp = await pg.goto(base, wait_until='networkidle')
        await pg.wait_for_timeout(900)
        check('A0 로컬 빌드 로드 200', resp.status == 200, resp.status)

        ver = await pg.evaluate("""() => ({
          css: [...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.getAttribute('href')),
          js: [...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')),
          sw: fetch('sw.js').then(r => r.text()),
          mf: fetch('manifest.webmanifest').then(r => r.text()),
        })""")
        sw_txt = await pg.evaluate("() => fetch('sw.js').then(r => r.text())")
        mf_txt = await pg.evaluate("() => fetch('manifest.webmanifest').then(r => r.text())")
        check('A1 index.html — 로컬 css·스크립트 모두 ?v=13',
              all('?v=13' in x for x in ver['css'] if 'style.css' in x) and len(ver['js']) >= 7 and all('?v=13' in x for x in ver['js']),
              {'css': ver['css'], 'js': ver['js'][:3]})
        check('A2 sw.js — CACHE=yj-v13 · ASSETS ?v=13',
              "CACHE = 'yj-v13'" in sw_txt and sw_txt.count('?v=13') >= 9 and '?v=12' not in sw_txt,
              {'cache13': "CACHE = 'yj-v13'" in sw_txt, 'n': sw_txt.count('?v=13')})
        check('A3 manifest — 아이콘 4개 ?v=13',
              mf_txt.count('?v=13') >= 4 and '?v=12' not in mf_txt, mf_txt.count('?v=13'))

        await fresh(pg)
        setup = await pg.evaluate(SETUP_HEROES)
        await pg.wait_for_timeout(450)
        await pg.screenshot(path=os.path.join(OUT, 'v13-390-hero-tab.png'))
        await pg.evaluate("() => document.querySelector('.hero-grid').scrollIntoView({block:'start'})")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=os.path.join(OUT, 'v13-390-hero-grid.png'))

        a390 = await pg.evaluate(AUDIT)
        print('  390 badges:', a390['badges'][:4], 'heights:', a390['heights'], 'labels:', a390['labels'])
        check('B1 영웅 카드 렌더 9장 이상', a390['tiles'] >= 9, a390['tiles'])
        check('B2 카드 안 겹침 0 (배지·등급·이름·병과)', len([x for x in a390['bad'] if x['why'] in ('overlap', 'outside-tile')]) == 0,
              [x for x in a390['bad'] if x['why'] in ('overlap', 'outside-tile')][:4])
        check('B3 이름·병과·배지 잘림 0', len([x for x in a390['bad'] if 'clipped' in x['why']]) == 0,
              [x for x in a390['bad'] if 'clipped' in x['why']][:4])
        check('B4 이름을 덮는 요소 0 · 초상화 위 이름 0',
              a390['viewed'] >= 4 and len([x for x in a390['bad'] if x['why'] in ('name-covered', 'name-over-portrait')]) == 0,
              {'viewed': a390['viewed'], 'bad': [x for x in a390['bad'] if x['why'] in ('name-covered', 'name-over-portrait')][:4]})
        check('B5 배지가 초상화 우상단', len([x for x in a390['bad'] if x['why'] == 'badge-not-top-right']) == 0,
              [x for x in a390['bad'] if x['why'] == 'badge-not-top-right'][:3])
        check('B6 병과 배지 글자 = 방패/창병/궁병/기병 (히어로 병과 일치)',
              set(a390['labels']) >= {'방패', '창병', '궁병', '기병'} and not [x for x in a390['bad'] if x['why'] == 'unit-mismatch'],
              {'labels': a390['labels'], 'bad': [x for x in a390['bad'] if x['why'] == 'unit-mismatch'][:3]})
        check('B7 병종별 색 4종 구분', len(set(v for v in a390['colors'].values() if v)) == 4, a390['colors'])
        check('B8 3열 카드 높이 균일', len(a390['heights']) == 1, a390['heights'])
        check('B9 배지 문구 = 미배치 / N부대',
              all(re.fullmatch(r'미배치|\d+부대|미보유', bd['t']) for bd in a390['badges']) and
              any(bd['t'] == '미배치' for bd in a390['badges']),
              [bd['t'] for bd in a390['badges']])
        check('B10 배치 중 카드 = 부대 번호(1부대·2부대), 빙의 영웅 수만큼',
              len([x for x in a390['badges'] if x['t'].endswith('부대')]) == len([h for h in setup['squads'] if h]) and
              all(any(bd['t'] == f'{i + 1}부대' for bd in a390['badges']) for i, h in enumerate(setup['squads']) if h),
              {'squads': setup['squads'], 'badges': [x['t'] for x in a390['badges']]})

        # 카드 탭 → 상세 카드에 병과·병종 노출
        await pg.evaluate("() => document.querySelector('.hero-tile.owned').click()")
        await pg.wait_for_timeout(350)
        detail = await pg.evaluate("""() => {
          const d = document.querySelector('.hero-detail');
          return d ? { text: d.textContent.replace(/\\s+/g, ' ').trim().slice(0, 160), n: document.querySelectorAll('.hero-tile.sel').length } : null;
        }""")
        check('B11 카드 탭 → 상세 카드(병과 문구 포함)', bool(detail) and '추천' in detail['text'], detail)
        await pg.screenshot(path=os.path.join(OUT, 'v13-390-hero-detail.png'))

        # ---------- D. 로그 `{y}` 오타 ----------
        await fresh(pg)
        logres = await pg.evaluate("""() => {
          const g = YJ.game;
          const ai = (g.s.ais || []).find(a => a.alive !== false);
          let target = null;
          g.s.tiles.forEach((t, i) => { if (!target && t.owner === 'p') target = { x: i % 21, y: Math.floor(i / 21) }; });
          g.pushLog('--- 로그 감사 시작 ---', 'sys');
          const m = g.startAiMarch(ai, target.x, target.y);
          for (let i = 0; i < 600; i++) g.tick(0.1);
          const warn = g.s.log.filter(l => /군세가/.test(l.text)).map(l => l.text);
          return { target, march: !!m, warn };
        }""")
        ok_warn = bool(logres['warn']) and all(re.search(r'\(\d+,\d+\)', w) for w in logres['warn']) and not any('{y}' in w or '{x}' in w for w in logres['warn'])
        check('D1 적 행군 경보 로그에 실제 좌표 ( {y} 오타 0 )', ok_warn, logres['warn'][:3])
        la = await pg.evaluate(LOG_AUDIT)
        check('D2 600틱 로그 전체에 {x}/{y}/undefined/NaN 0건', la['n'] >= 3 and not la['bad'], {'n': la['n'], 'bad': la['bad'][:3]})
        check('D3 화면 로그 박스에도 {y} 0건', not la['shownBad'], la['shownBad'])
        await pg.screenshot(path=os.path.join(OUT, 'v13-390-log.png'))

        # ---------- E. 회귀 ----------
        over390 = await pg.evaluate("() => YJ.overflow()")
        check('E1 390×844 넘침/잘림 0', len(over390) == 0, over390[:4])

        # 세이브 → 새로고침 → 이어하기 → 영웅 카드 재렌더
        await pg.evaluate("() => YJ.game.save(true)")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(800)
        cont = await pg.evaluate("""() => { const ok = YJ.continueGame(); YJ.ui.tutDone(true); YJ.openTab('hero'); return ok; }""")
        await pg.wait_for_timeout(500)
        a2 = await pg.evaluate(AUDIT)
        check('E2 세이브 → 이어하기 → 영웅 카드 겹침 0', cont and a2['tiles'] >= 9 and not a2['bad'],
              {'cont': cont, 'tiles': a2['tiles'], 'bad': a2['bad'][:3]})

        army = await pg.evaluate("""() => { YJ.openTab('army'); return 1; }""")
        await pg.wait_for_timeout(400)
        army_ok = await pg.evaluate("() => ({ cards: document.querySelectorAll('.sq-card').length, txt: document.querySelector('#drawerBody,#drawer').textContent.includes('부대') })")
        check('E3 부대 탭 정상 렌더 (변경 영향 없음)', army_ok['cards'] >= 1 and army_ok['txt'], army_ok)

        # ---------- C. 360×800 ----------
        ctx2 = await b.new_context(viewport={'width': 360, 'height': 800}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('console', lambda m: logs.append(f'360 {m.type}: {m.text}') if m.type == 'error' else None)
        pg2.on('pageerror', lambda e: logs.append(f'360 PAGEERROR: {e}'))
        await pg2.goto(base, wait_until='networkidle')
        await pg2.wait_for_timeout(800)
        await fresh(pg2)
        await pg2.evaluate(SETUP_HEROES)
        await pg2.wait_for_timeout(450)
        await pg2.evaluate("() => document.querySelector('.hero-grid').scrollIntoView({block:'start'})")
        await pg2.wait_for_timeout(300)
        await pg2.screenshot(path=os.path.join(OUT, 'v13-360-hero-grid.png'))
        a360 = await pg2.evaluate(AUDIT)
        check('C1 360×800 카드 겹침·잘림·덮임 0', a360['tiles'] >= 9 and not a360['bad'], {'tiles': a360['tiles'], 'bad': a360['bad'][:4]})
        check('C2 360×800 카드 높이 균일 · 병과 4색', len(a360['heights']) == 1 and len(set(v for v in a360['colors'].values() if v)) == 4,
              {'h': a360['heights'], 'c': a360['colors']})
        over360 = await pg2.evaluate("() => YJ.overflow()")
        check('C3 360×800 넘침/잘림 0', len(over360) == 0, over360[:4])
        await pg2.screenshot(path=os.path.join(OUT, 'v13-360-hero-tab.png'))

        # ---------- 1280×800 ----------
        ctx3 = await b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
        pg3 = await ctx3.new_page()
        await pg3.goto(base, wait_until='networkidle')
        await pg3.wait_for_timeout(800)
        await fresh(pg3)
        await pg3.evaluate(SETUP_HEROES)
        await pg3.wait_for_timeout(400)
        a1280 = await pg3.evaluate(AUDIT)
        over1280 = await pg3.evaluate("() => YJ.overflow()")
        await pg3.screenshot(path=os.path.join(OUT, 'v13-1280-hero.png'))
        check('E4 1280×800 넘침 0 · 카드 겹침 0', len(over1280) == 0 and a1280['tiles'] >= 9 and not a1280['bad'],
              {'over': over1280[:3], 'bad': a1280['bad'][:3]})

        errs = logs + http_errs
        check('E5 콘솔/페이지/HTTP 에러 0', len(errs) == 0, errs[:6])
        await b.close()
    httpd.shutdown()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== v13 CHECK {ok}/{len(results)} PASS ===')
    bad = [n for n, o, _ in results if not o]
    if bad:
        print('FAILED:', bad)
        sys.exit(1)


asyncio.run(main())
