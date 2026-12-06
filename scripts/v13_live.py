#!/usr/bin/env python3
"""라이브 배포 검증 v13 — https://hojin8811-dev.github.io/little-acres/?v=13

영웅 카드 병과·이름 겹침 수정 · 병과 색 배지 · 적 행군 로그 `{y}` 오타
390×844 + 360×800 + 1280×800
"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright

URL = 'https://hojin8811-dev.github.io/little-acres/?v=13'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'v13')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS  ' if ok else 'FAIL  ') + name + (('  — ' + str(detail)) if detail else ''), flush=True)


async def start(pg, seed=4242):
    await pg.evaluate("try{localStorage.clear()}catch(e){}; YJMeta.reset()")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(1400)
    await pg.evaluate(f"YJ.game.newGame({seed},'shu',{{unit:'shield',hero:'gwanheung'}}); YJ.start(); YJ.ui.tutDone(true)")
    await pg.wait_for_timeout(500)


SETUP = """() => {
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
  return s.squads.map(q => q.hero);
}"""

AUDIT = """() => {
  const bad = [], tiles = [...document.querySelectorAll('.hero-tile')];
  const R = el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const hit = (a, b) => !(a.r <= b.x + 0.5 || b.r <= a.x + 0.5 || a.b <= b.y + 0.5 || b.b <= a.y + 0.5);
  const body = document.querySelector('#tabBody');
  const clip = body ? R(body) : { x: 0, y: 0, r: innerWidth, b: innerHeight };
  const inView = p => p.y >= clip.y && p.b <= clip.b && p.x >= clip.x && p.r <= clip.r;
  const units = {}, labels = [], heights = [], badges = [];
  const shorts = { shield: '방패', spear: '창병', bow: '궁병', cavalry: '기병' };
  let viewed = 0;
  tiles.forEach((t, i) => {
    const tr = R(t);
    const part = { rar: t.querySelector('.rar'), assign: t.querySelector('.assign'), hn: t.querySelector('.hn'), hu: t.querySelector('.hu'), img: t.querySelector('img') };
    const pr = {};
    for (const k in part) if (part[k]) pr[k] = R(part[k]);
    for (const k in pr) {
      const p = pr[k];
      if (p.x < tr.x - 0.6 || p.r > tr.r + 0.6 || p.y < tr.y - 0.6 || p.b > tr.b + 0.6) bad.push({ i, why: 'outside-tile', k });
    }
    const keys = ['rar', 'assign', 'hn', 'hu'];
    for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++)
      if (pr[keys[a]] && pr[keys[b]] && hit(pr[keys[a]], pr[keys[b]])) bad.push({ i, why: 'overlap', a: keys[a], b: keys[b] });
    if (!pr.hn || !pr.hu || !pr.assign) { bad.push({ i, why: 'missing-part', has: Object.keys(pr) }); return; }
    const hn = part.hn, hu = part.hu, span = hu.querySelector('span'), asg = part.assign;
    if (hn.scrollWidth > hn.clientWidth + 1) bad.push({ i, why: 'name-clipped' });
    if (span && span.scrollWidth > span.clientWidth + 1) bad.push({ i, why: 'unit-clipped', t: span.textContent.trim() });
    if (asg.scrollWidth > asg.clientWidth + 1) bad.push({ i, why: 'badge-clipped', t: asg.textContent.trim() });
    const hb = hn.getBoundingClientRect();
    if (inView({ x: hb.x, y: hb.y, r: hb.right, b: hb.bottom })) {
      viewed++;
      const topEl = document.elementFromPoint(hb.x + hb.width / 2, hb.y + hb.height / 2);
      if (!(topEl === hn || hn.contains(topEl))) bad.push({ i, why: 'name-covered', by: topEl && (topEl.className || topEl.tagName) });
    }
    if (pr.assign.y > tr.y + tr.h * 0.4 || pr.assign.x < tr.x + tr.w * 0.4) bad.push({ i, why: 'badge-not-top-right' });
    if (pr.img && pr.hn.y < pr.img.b - 0.5) bad.push({ i, why: 'name-over-portrait' });
    const h = YD.heroById(t.dataset.id), want = h ? shorts[h.unit] : '?';
    const got = span ? span.textContent.trim() : '';
    if (got !== want) bad.push({ i, why: 'unit-mismatch', got, want });
    labels.push(got);
    units[got] = getComputedStyle(hu).backgroundColor;
    heights.push(Math.round(tr.h));
    badges.push(asg.textContent.trim());
  });
  return { tiles: tiles.length, bad, labels: [...new Set(labels)], colors: units, heights: [...new Set(heights)], badges, viewed };
}"""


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
        await pg.wait_for_timeout(1800)
        check('L1 라이브 로드 200', resp.status == 200, f'{resp.status} {pg.url}')

        pwa = await pg.evaluate("""async () => ({
          cache: await fetch('sw.js').then(r => r.text()).then(t => t.match(/CACHE = '([^']+)'/)[1]),
          scripts: Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src')).filter(x => x.includes('?v=')),
          manifest: await fetch('manifest.webmanifest').then(r => r.text()).then(t => (t.match(/icon-192.png\\?v=(\\d+)/) || [])[1]),
          css: Array.from(document.querySelectorAll('link[rel=stylesheet]')).map(l => l.getAttribute('href')).filter(x => x.includes('style.css')),
        })""")
        check('L2 라이브 캐시 yj-v13 · 스크립트 ?v=13 · manifest v13',
              pwa['cache'] == 'yj-v13' and len(pwa['scripts']) >= 7 and all('?v=13' in x for x in pwa['scripts'])
              and pwa['manifest'] == '13' and all('?v=13' in x for x in pwa['css']), pwa)

        await start(pg)
        squads = await pg.evaluate(SETUP)
        await pg.wait_for_timeout(450)
        await pg.evaluate("() => document.querySelector('.hero-grid').scrollIntoView({block:'start'})")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=os.path.join(OUT, 'live-v13-390-hero-grid.png'))
        a = await pg.evaluate(AUDIT)
        print('  390 badges:', a['badges'][:6], 'heights:', a['heights'], 'labels:', a['labels'])
        check('L3 라이브 390 — 영웅 카드 겹침·잘림·덮임 0', a['tiles'] >= 9 and a['viewed'] >= 4 and not a['bad'],
              {'tiles': a['tiles'], 'viewed': a['viewed'], 'bad': a['bad'][:4]})
        check('L4 라이브 390 — 병과 4색 + 배지 문구(미배치/N부대)',
              set(a['labels']) >= {'방패', '창병', '궁병', '기병'} and len(set(v for v in a['colors'].values() if v)) == 4
              and any(x == '미배치' for x in a['badges']) and any(re.fullmatch(r'\d+부대', x) for x in a['badges'])
              and len(a['heights']) == 1,
              {'labels': a['labels'], 'colors': a['colors'], 'badges': a['badges'][:6], 'h': a['heights']})

        # 로그 {y} 오타
        logres = await pg.evaluate("""() => {
          const g = YJ.game;
          const ai = (g.s.ais || []).find(x => x.alive !== false);
          let target = null;
          g.s.tiles.forEach((t, i) => { if (!target && t.owner === 'p') target = { x: i % 21, y: Math.floor(i / 21) }; });
          g.startAiMarch(ai, target.x, target.y);
          for (let i = 0; i < 600; i++) g.tick(0.1);
          const txt = g.s.log.map(l => l.text);
          const box = document.querySelector('#logBox');
          return {
            warn: txt.filter(t => /군세가/.test(t)).slice(-3),
            bad: txt.filter(t => /\\{x\\}|\\{y\\}|undefined|NaN/.test(t)),
            shown: box ? /\\{x\\}|\\{y\\}|undefined/.test(box.textContent) : false,
            n: txt.length,
          };
        }""")
        ok_log = bool(logres['warn']) and all(re.search(r'\(\d+,\d+\)', w) for w in logres['warn'])
        check('L5 라이브 — 적 행군 로그 실제 좌표 · {y}/undefined 0건',
              ok_log and not logres['bad'] and not logres['shown'],
              {'warn': logres['warn'][:2], 'bad': logres['bad'][:2], 'shown': logres['shown']})
        await pg.screenshot(path=os.path.join(OUT, 'live-v13-390-log.png'))

        over390 = await pg.evaluate("() => YJ.overflow()")
        check('L6 라이브 390×844 넘침/잘림 0', len(over390) == 0, over390[:4])

        # 360×800
        ctx2 = await b.new_context(viewport={'width': 360, 'height': 800}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('console', lambda m: logs.append(f'360 {m.type}: {m.text}') if m.type == 'error' else None)
        pg2.on('pageerror', lambda e: logs.append(f'360 PAGEERROR: {e}'))
        await pg2.goto(URL, wait_until='networkidle')
        await pg2.wait_for_timeout(1500)
        await start(pg2)
        await pg2.evaluate(SETUP)
        await pg2.wait_for_timeout(450)
        await pg2.evaluate("() => document.querySelector('.hero-grid').scrollIntoView({block:'start'})")
        await pg2.wait_for_timeout(300)
        await pg2.screenshot(path=os.path.join(OUT, 'live-v13-360-hero-grid.png'))
        a2 = await pg2.evaluate(AUDIT)
        over360 = await pg2.evaluate("() => YJ.overflow()")
        check('L7 라이브 360×800 — 카드 겹침·잘림·덮임 0 · 넘침 0',
              a2['tiles'] >= 9 and not a2['bad'] and len(over360) == 0, {'bad': a2['bad'][:4], 'over': over360[:3]})

        # 1280×800
        ctx3 = await b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
        pg3 = await ctx3.new_page()
        await pg3.goto(URL, wait_until='networkidle')
        await pg3.wait_for_timeout(1500)
        await start(pg3)
        await pg3.evaluate(SETUP)
        await pg3.wait_for_timeout(400)
        a3 = await pg3.evaluate(AUDIT)
        over1280 = await pg3.evaluate("() => YJ.overflow()")
        await pg3.screenshot(path=os.path.join(OUT, 'live-v13-1280-hero.png'))
        check('L8 라이브 1280×800 넘침 0 · 카드 겹침 0', len(over1280) == 0 and not a3['bad'],
              {'over': over1280[:3], 'bad': a3['bad'][:3]})

        errs = logs + fails
        check('L9 라이브 콘솔/페이지/HTTP 에러 0', len(errs) == 0, errs[:6])
        await b.close()

    ok = sum(1 for _, o, _ in results if o)
    print(f'\n=== v13 LIVE {ok}/{len(results)} PASS ===')
    bad = [n for n, o, _ in results if not o]
    if bad:
        print('FAILED:', bad)
        sys.exit(1)


asyncio.run(main())
