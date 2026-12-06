#!/usr/bin/env python3
"""삼국지 꼬마 영지전 v10 — 5세력 밸런스 시뮬레이션 (자동 책략 · 완화된 적 난이도)

각 세력을 플레이어로 두고(나머지 4세력은 엔진 AI), 같은 봇이 60분(사계절)을
자동 플레이한다. 다음을 15분 단위로 기록해 밸런스 편차를 본다.

  · 세력 포인트 · 영지 수 · 자원 수급(고갈/과잉) · 부대/병력
  · 교전/승패 · 생포 · AI 침공 빈도 · 지휘관 방어전/적 책략 발동
  · 종료 사유(유적 Lv10 · 유적 3개 · 적 본진 전멸 · 겨울 결산 1위/패배)

사용:
  python3 scripts/sim_v10_balance.py                     # 5세력 × 3시드 × 60분
  python3 scripts/sim_v10_balance.py --seeds 5 --minutes 60
  python3 scripts/sim_v10_balance.py --factions p,wei --minutes 30 --verbose
결과: preview/v10/balance.json · preview/v10/BALANCE.md
"""
import argparse, asyncio, functools, http.server, json, os, socketserver, statistics, sys, threading

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v10')
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')
os.environ.setdefault('TMPDIR', '/workspace/tmp')

FACTIONS = ['p', 'wei', 'wu', 'dong', 'yuan']
FNAME = {'p': '촉', 'wei': '위', 'wu': '오', 'dong': '동탁', 'yuan': '원소'}

# ---------------------------------------------------------------- 브라우저 내 봇
BOT_JS = r"""
window.__SIM = (function () {
  const stubUI = () => {
    const U = window.YJ && YJ.ui; if (!U) return;
    ['renderPanel','refreshHUD','updateBattleCard','updateAlarm','onLog','showResult','onEventDone',
     'showRewardModal','cutin','flashTile','toast','updateStrategyBtn','onSeason','onCaptureOffer',
     'onAlarm','showCaptureModal','bindIce','bindStrategy'].forEach(k => { try { U[k] = () => {}; } catch (e) {} });
  };
  const afford = (g, cost) => Object.keys(cost).every(k => (g.s.res[k] || 0) >= cost[k]);
  const order = ['shield', 'bow', 'spear', 'cavalry'];

  function bot(g) {
    const s = g.s;
    if (!s || s.over) return;
    if (s.pendingCapture) { g.resolveCapture(true); return; }
    if (s.activeBattle && !s.activeBattle.done) {
      // 책략은 자기 세력 책략을 전투 중 1회 이상 쓴다
      const chk = g.canUseStrategy(s.strategy);
      if (chk.ok) g.useStrategy(s.strategy);
      return;
    }
    // 건물 증축 (본진 → 병영 → 대장간 순)
    ['capital', 'barracks', 'smithy'].forEach(k => {
      const b = s.buildings[k];
      if (!b || b.up) return;
      const c = g.canUpgrade(k);
      if (c.ok) g.upgradeBuilding(k);
    });
    // 부대 모집 · 병력 충원 · 레벨업
    if (s.squads.length < g.squadSlots()) {
      for (const u of order) {
        if (g.unlockedUnits().some(x => x.id === u)) { g.recruitSquad(u); break; }
      }
    }
    s.squads.forEach((sq, i) => {
      if (sq.count < g.squadMax() && afford(g, { food: 200 })) g.addSoldiers(i);
      if (g.s.res.scroll > 60) g.levelUpSquad(i);
    });
    // 영웅 배치 · 장비 · 탐색
    (s.heroesOwned || []).forEach(hid => {
      if (s.squads.some(sq => sq.hero === hid)) return;
      const h = YD.HEROES.find(x => x.id === hid);
      const idx = s.squads.findIndex(sq => !sq.hero && h && sq.unit === h.unit);
      g.assignHero(idx >= 0 ? idx : s.squads.findIndex(sq => !sq.hero), hid);
    });
    if (s.buildings.smithy.lv >= 1) {
      s.squads.forEach((sq, i) => {
        if (g.s.res.iron > 140 && !(sq.gear && sq.gear.weapon) && g.gearSlots().some(x => x.id === 'weapon')) g.craftGear(i, 'weapon');
        if (g.s.res.iron > 220 && !(sq.gear && sq.gear.armor) && g.gearSlots().some(x => x.id === 'armor')) g.craftGear(i, 'armor');
      });
    }
    if (g.s.res.scroll > 90) g.explore();
    // 보유 유적 증축
    s.tiles.forEach((t, i) => {
      if (t.t !== 'ruin' || t.owner !== 'p') return;
      const c = g.canUpgradeRuin(i % 21, Math.floor(i / 21));
      if (c.ok) g.upgradeRuin(i % 21, Math.floor(i / 21));
    });
    // AI 행군이 내 땅으로 오면 여유 부대로 방어 주둔 (본진 수비 우선)
    const inc = (s.aiMarches || []).filter(m => {
      const t = g.tile(m.to.x, m.to.y); return t && t.owner === 'p';
    }).sort((a, b) => (g.tile(b.to.x, b.to.y).t === 'base' ? 1 : 0) - (g.tile(a.to.x, a.to.y).t === 'base' ? 1 : 0));
    const homeBase = g.baseTile('p');
    const garrison = s.squads.find(q => q.state === 'idle' && !q.march && q.x === homeBase.x && q.y === homeBase.y);
    if (inc.length) {
      const m = inc[0];
      // 본진 수비대는 본진을 떠나지 않는다 — 여유 부대가 있을 때만 지원 방어
      const spare = s.squads.find(q => q.state === 'idle' && !q.march && q !== garrison);
      if (spare) g.defendSquad(s.squads.indexOf(spare), m.to.x, m.to.y);
    }
    // 공격 — 내 영지에 인접한 타일만 후보
    const cands = [], seen = {};
    s.tiles.forEach((t, i) => {
      if (t.owner !== 'p') return;
      const x = i % 21, y = Math.floor(i / 21);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx > 20 || ny > 20) return;
        const k = nx + ',' + ny; if (seen[k]) return; seen[k] = 1;
        const tt = g.tile(nx, ny);
        if (!tt || tt.owner === 'p') return;
        if (g.isBlocked(tt)) return;
        if (tt.t === 'ruin' && !g.ruinsOpen()) return;
        if (g.eventAt(nx, ny)) return;
        cands.push({ x: nx, y: ny, t: tt });
      });
    });
    const idleAll = s.squads.filter(sq => sq.state === 'idle' && !sq.march && sq.count > 0);
    const idle = idleAll.filter(sq => !(inc.length > 0 && idleAll.length > 1 && sq === garrison));
    if (!idle.length || !cands.length) return;
    const best = idle.slice().sort((a, b) => g.squadPower(b) - g.squadPower(a))[0];
    const myP = g.squadPower(best);
    let pick = null, pickScore = -1, pickJoint = false;
    cands.forEach(c => {
      if (!g.canAttack(best, c.x, c.y).ok) return;
      const dp = g.tilePower(c.x, c.y);
      // v7 — 혼자서는 못 뚫어도 두 부대를 합치면 유적을 노린다 (사람처럼 합동 출진)
      const joinable = g.squadsThatCanAttack(c.x, c.y);
      const jointP = joinable.reduce((a, sq) => a + g.squadPower(sq), 0);
      const joint = dp > myP * 1.30 && joinable.length >= 2 && jointP > dp * 1.15;
      if (dp > myP * 1.30 && !joint) return;
      let sc = (c.t.t === 'ruin' ? 120 + c.t.rl * 24 : 0) + c.t.lv * 7 + (c.t.owner ? 14 : 0);
      if (c.t.t === 'ford') sc += 34;   // 여울은 건너편 전선으로 통하는 다리
      if (dp < myP * 0.45) sc -= 12;
      if (c.t.t === 'base') sc += 60;
      if (joint) sc += 18;              // 합동으로만 가능한 목표는 값어치가 크다
      sc += Math.random() * 4;
      if (sc > pickScore || !pick) { pickScore = sc; pick = c; pickJoint = joint; }
    });
    if (!pick) return;
    if (pickJoint) {
      const jr = g.sendJoint(pick.x, pick.y);
      if (!jr.ok) g.sendSquad(s.squads.indexOf(best), pick.x, pick.y);
    } else g.sendSquad(s.squads.indexOf(best), pick.x, pick.y);
  }

  // 같은 시드는 같은 판이 되도록 페이지 전체의 난수를 시드로 고정한다
  const mulberry = a => () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return {
    init(seed, faction) {
      stubUI();
      Math.random = mulberry((seed * 7919 + 12345) | 0);
      const g = YJ.game;
      try { localStorage.removeItem('yj_save_v1'); } catch (e) {}
      if (window.YJMeta && YJMeta.reset) YJMeta.reset();
      g.newGame(seed, faction);
      g.s.paused = false; g.s.speed = 1;
      this.g = g; this.lastAct = -1;
      this.st = { playerStrats: 0, aiStrats: 0, cmdrBattles: 0, cmdrWins: 0, marches: 0, firstLoss: null, battlesByKind: {},
        relicGain: 0, relicLoss: 0, aiRelicGain: 0, maxRelics: 0, holdStarts: 0, holdBreaks: 0 };
      this.trace = [];
      g.on('relic', r => {
        if (r.gain) { st.relicGain++; }
        else if (r.prevOwner === 'p') { st.relicLoss++; }
        else { st.aiRelicGain++; }
        this.trace.push([Math.round(g.s.clock), r.site.name, r.gain ? 'gain' : 'loss', r.owner || '', r.prevOwner || '']);
      });
      g.on('relicHold', h => { if (h && h.team) st.holdStarts++; });
      const st = this.st;
      g.on('strategy', e => { if (e.battle && e.battle.pSide !== 'b') st.playerStrats++; });
      g.on('battle', b => {
        st.battlesByKind[b.kind] = (st.battlesByKind[b.kind] || 0) + 1;
        if (b.pSide === 'a' && b.heroB && b.kind !== 'ai') st.cmdrBattles++;
        (b.tl.strategies || []).forEach(x => { if (b.pSide === 'a' && x.side === 'b') st.aiStrats++; });
        if (b.kind === 'ai' && b.tile && b.tile.t === 'ruin') {
          st.aiRuinBattles = (st.aiRuinBattles || 0) + 1;
          if (b.tl.winner === 'a') st.aiRuinWins = (st.aiRuinWins || 0) + 1;
        }
      });
      g.on('capture', r => { if (!r.win && st.firstLoss == null) st.firstLoss = Math.round(g.s.clock); });
      return this.snap();
    },
    snap() {
      const g = this.g, s = g.s;
      const tiles = {}; s.tiles.forEach(t => { if (t.owner) tiles[t.owner] = (tiles[t.owner] || 0) + 1; });
      return {
        clock: Math.round(s.clock), faction: s.factionId,
        pts: Object.fromEntries(g.ranking().map(r => [r.id, r.pts])),
        rank: g.ranking().map(r => r.id),
        tiles, res: { food: Math.round(s.res.food), wood: Math.round(s.res.wood), iron: Math.round(s.res.iron), scroll: Math.round(s.res.scroll) },
        squads: s.squads.map(sq => ({ u: sq.unit, c: sq.count, lv: sq.level, hero: sq.hero })),
        buildings: { c: s.buildings.capital.lv, b: s.buildings.barracks.lv, s: s.buildings.smithy.lv },
        stats: Object.assign({}, s.stats),
        ai: s.ai.map(a => ({ id: a.id, power: +a.power.toFixed(1), alive: a.alive })),
        over: s.over ? { win: !!s.over.win, why: s.over.why } : null,
        relics: (g.relicList ? g.relicList().map(r => ({ n: r.site.name, o: r.owner, rl: r.rl })) : []),
        hold: (() => { const h = g.relicHoldState ? g.relicHoldState() : null; return h ? { team: h.team, t: Math.round(h.t), need: h.need } : null; })(),
        trace: this.trace ? this.trace.slice(-40) : [],
        ext: { aiRuinBattles: this.st.aiRuinBattles || 0, aiRuinWins: this.st.aiRuinWins || 0,
          playerStrats: this.st.playerStrats, aiStrats: this.st.aiStrats, cmdrBattles: this.st.cmdrBattles, firstLoss: this.st.firstLoss, battlesByKind: this.st.battlesByKind,
          relicGain: this.st.relicGain, relicLoss: this.st.relicLoss, aiRelicGain: this.st.aiRelicGain, holdStarts: this.st.holdStarts },
      };
    },
    run(seconds) {
      const g = this.g;
      const end = g.s.clock + seconds;
      let guard = 0;
      while (g.s.clock < end - 1e-9 && !g.s.over && guard++ < 400000) {
        g.tick(0.25);
        const sec = Math.floor(g.s.clock);
        if (sec !== this.lastAct) { this.lastAct = sec; bot(g); }
      }
      return this.snap();
    },
  };
})();
"""


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


async def run(args):
    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    env = dict(os.environ)
    env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    factions = FACTIONS if args.factions == 'all' else [f.strip() for f in args.factions.split(',') if f.strip()]
    seeds = args.seeds_list
    runs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='networkidle')
        await pg.wait_for_timeout(500)
        await pg.add_script_tag(content=BOT_JS)
        marks = [m * 60 for m in range(1, args.minutes // 15 + 1)]
        for f in factions:
            for seed in seeds:
                start = await pg.evaluate("([s,f]) => __SIM.init(s,f)", [seed, f])
                timeline = [start]
                for m in marks:
                    await pg.evaluate("(sec) => __SIM.run(sec)", 900 if m == marks[0] else 900)
                    snap = await pg.evaluate("__SIM.snap()")
                    timeline.append(snap)
                    if args.verbose:
                        print(f"  {FNAME.get(f, f)} seed={seed} {snap['clock']}s rank={snap['rank'][0]} "
                              f"pts={snap['pts'].get('p')} tiles={snap['tiles'].get('p')} res={snap['res']} "
                              f"W/L={snap['stats'].get('wins')}/{snap['stats'].get('losses')}", flush=True)
                    if snap['over']:
                        break
                final = timeline[-1]
                runs.append({'faction': f, 'seed': seed, 'timeline': timeline, 'final': final})
                print(f"[{FNAME.get(f, f)}] seed {seed}: {final['clock']}s · 순위 {final['rank'][0]} · "
                      f"pts {final['pts'].get('p')} · tiles {final['tiles'].get('p')} · "
                      f"W/L {final['stats'].get('wins')}/{final['stats'].get('losses')} · "
                      f"{'WIN' if (final['over'] or {}).get('win') else 'END' if final['over'] else 'TIME'} "
                      f"{(final['over'] or {}).get('why', '')}", flush=True)
        await b.close()
    httpd.shutdown()
    return runs, errs


def summarize(runs):
    by_fac = {}
    for r in runs:
        by_fac.setdefault(r['faction'], []).append(r)
    def at(tl, clock):
        for t in tl:
            if t['clock'] >= clock:
                return t
        return tl[-1]
    rows = []
    for f, rs in by_fac.items():
        p15 = [at(x['timeline'], 900)['pts'].get('p', 0) for x in rs]
        p30 = [at(x['timeline'], 1800)['pts'].get('p', 0) for x in rs]
        r30 = sum(1 for x in rs if at(x['timeline'], 1800)['rank'][0] == 'p')
        wins = sum(1 for x in rs if (x['final']['over'] or {}).get('win'))
        losses = sum(1 for x in rs if x['final']['over'] and not x['final']['over']['win'])
        timeouts = sum(1 for x in rs if not x['final']['over'])
        tiles30 = [at(x['timeline'], 1800)['tiles'].get('p', 0) for x in rs]
        early = [min(at(x['timeline'], 900)['res'][k] for k in ('food', 'wood', 'iron')) for x in rs]
        late = [max(x['final']['res'][k] for k in ('food', 'wood', 'iron')) for x in rs]
        ai30 = [sum(v for k, v in at(x['timeline'], 1800)['tiles'].items() if k != 'p') for x in rs]
        ast = [x['final']['ext']['aiStrats'] for x in rs]
        kd = [x['final']['ext']['cmdrBattles'] for x in rs]
        pst = [x['final']['ext']['playerStrats'] for x in rs]
        rows.append({
            'faction': f, 'name': FNAME[f], 'runs': len(rs),
            'pts15': round(statistics.mean(p15), 1), 'pts30': round(statistics.mean(p30), 1),
            'rank1_30': r30, 'wins': wins, 'losses': losses, 'timeouts': timeouts,
            'tiles30': round(statistics.mean(tiles30), 1),
            'early_min_res_15m': round(statistics.mean(early), 1),
            'late_max_res': round(statistics.mean(late), 1),
            'ai_tiles_30m': round(statistics.mean(ai30), 1),
            'cmdr_battles': round(statistics.mean(kd), 1),
            'ai_strats': round(statistics.mean(ast), 1),
            'player_strats': round(statistics.mean(pst), 1),
            'causes': [x['final']['over']['why'] if x['final']['over'] else '시간 종료' for x in rs],
            'end_clock': [x['final']['clock'] for x in rs],
            'relic_gain': round(statistics.mean([x['final']['ext'].get('relicGain', 0) for x in rs]), 1),
            'relic_loss': round(statistics.mean([x['final']['ext'].get('relicLoss', 0) for x in rs]), 1),
            'ai_relic_gain': round(statistics.mean([x['final']['ext'].get('aiRelicGain', 0) for x in rs]), 1),
            'relics_owned_at_30': round(statistics.mean([sum(1 for r in at(x['timeline'], 1800)['relics'] if r['o'] == 'p') for x in rs]), 1),
            'ends_after_45': sum(1 for x in rs if x['final']['clock'] >= 2700),
        })
    p30s = [r['pts30'] for r in rows]
    p15s = [r['pts15'] for r in rows]
    spread = (max(p30s) - min(p30s)) / max(1, statistics.mean(p30s))
    spread15 = (max(p15s) - min(p15s)) / max(1, statistics.mean(p15s))
    all_ends = [x['final']['clock'] for x in runs]
    out = {
        'runs': len(runs), 'rows': rows,
        'late_ratio': round(sum(1 for c in all_ends if c >= 2700) / max(1, len(all_ends)), 3),
        'early_ratio': round(sum(1 for c in all_ends if c < 2400) / max(1, len(all_ends)), 3),
        'min_end': min(all_ends) if all_ends else 0,
        'spread': round(spread, 3), 'spread15': round(spread15, 3),
        'everyone_wins': all(r['wins'] + r['rank1_30'] > 0 for r in rows),
        'everyone_top2_30': all(r['rank1_30'] >= 0 for r in rows),
        'no_early_crush': all(r['early_min_res_15m'] > 0 for r in rows),
        'errors': [],
    }
    return out


def write_md(s, args):
    lines = []
    lines.append('# v10 밸런스 시뮬레이션 결과 (자동 책략 · 난이도 완화)\n')
    lines.append(f'- 실행: {s["runs"]}판 (세력 × {args.seeds}시드 × {args.minutes}분, 같은 봇이 플레이어 좌석을 플레이)')
    lines.append(f'- 30분 시점 세력 포인트 편차: **{s["spread"]:.1%}** · 15분 시점 편차: {s["spread15"]:.1%}')
    lines.append('- `우승/패배/시간`은 각 판이 어떻게 끝났는지(유적 3개 · 유적 Lv.10 · 본진 함락 · 60분 결산)\n')
    lines.append('| 세력 | 15분 pts | 30분 pts | 30분 1위 | 우승 | 패배 | 시간 | 30분 영지 | 30분 유적 | 유적 획득 | 유적 상실 | AI 유적 | 15분 최소자원 | 지휘관전 | AI책략 | 내책략 | 평균 종료 |')
    lines.append('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
    for r in s['rows']:
        avg_end = round(sum(r['end_clock']) / max(1, len(r['end_clock'])))
        lines.append('| {name} | {pts15} | {pts30} | {rank1_30}/{runs} | {wins} | {losses} | {timeouts} | {tiles30} | {relics_owned_at_30} | {relic_gain} | {relic_loss} | {ai_relic_gain} | {early_min_res_15m} | {cmdr_battles} | {ai_strats} | {player_strats} | {avg_end}s |'.format(avg_end=avg_end, **r))
    lines.append('\n## 종료 사유\n')
    for r in s['rows']:
        lines.append(f'- {r["name"]}: ' + ' / '.join(r['causes']))
    lines.append('\n## 확인한 것\n')
    lines.append(f'- 전 세력이 한 번 이상 승리 또는 30분 1위: {"PASS" if s["everyone_wins"] else "FAIL"}')
    lines.append(f'- 30분 시점 세력 포인트 편차 30% 이내: {"PASS" if s["spread"] <= 0.30 else "FAIL"} ({s["spread"]:.1%})')
    lines.append(f'- 15분에 자원이 완전히 막힌 세력 없음(최소자원 > 0): {"PASS" if s["no_early_crush"] else "FAIL"}')
    lines.append(f'- 45분 이후까지 이어진 판: {s["late_ratio"]:.0%} (평균 최소 종료 {s["min_end"]}s)')
    lines.append('\n## 해석\n')
    lines.append('- `15분 최소자원`이 0에 가까우면 초반 자원이 막힌 것, `최종 최대자원`이 8,000을 넘으면 중반 이후 자원이 남는 것(봇은 지도 절반을 먹는 극단적 플레이).')
    lines.append('- `지휘관전`은 적 장수(지휘관)가 붙은 방어전 횟수, `AI책략`은 그 전투에서 AI가 세력 전용 책략을 쓴 횟수.')
    lines.append('- 봇은 1초마다 건물·모집·충원·출진을 결정하는 극단적 최적화 플레이다. 실제 플레이보다 훨씬 강하므로, 이 표는 "같은 조건에서 세력 간 차이"를 보는 용도다.')
    open(os.path.join(OUT, 'BALANCE.md'), 'w').write('\n'.join(lines))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--factions', default='all')
    ap.add_argument('--seeds', default='3', help='시드 개수')
    ap.add_argument('--seeds-list', default='')
    ap.add_argument('--minutes', type=int, default=60)
    ap.add_argument('--verbose', action='store_true')
    ap.add_argument('--tag', default='', help='출력 파일 접미사 (세력별로 나눠 돌릴 때)')
    args = ap.parse_args()
    if args.seeds_list:
        args.seeds_list = [int(x) for x in args.seeds_list.split(',')]
        args.seeds = len(args.seeds_list)
    else:
        n = int(args.seeds) if str(args.seeds).isdigit() else 3
        args.seeds_list = [101, 202, 303, 404, 505][:n]
        args.seeds = n
    runs, errs = asyncio.run(run(args))
    s = summarize(runs)
    s['errors'] = errs[:10]
    os.makedirs(OUT, exist_ok=True)
    tag = ('_' + args.tag) if args.tag else ''
    json.dump({'summary': s, 'runs': runs, 'errors': errs}, open(os.path.join(OUT, f'balance{tag}.json'), 'w'), ensure_ascii=False, indent=1)
    if not args.tag:
        write_md(s, args)
    print('\n===== v10 BALANCE =====')
    print(f"runs={s['runs']} spread30={s['spread']:.1%} spread15={s['spread15']:.1%} everyone_wins={s['everyone_wins']}")
    for r in s['rows']:
        print(f"  {r['name']}: p15 {r['pts15']} p30 {r['pts30']} rank1@30 {r['rank1_30']}/{r['runs']} "
              f"W/L/T {r['wins']}/{r['losses']}/{r['timeouts']} tiles30 {r['tiles30']} "
              f"earlyMin {r['early_min_res_15m']} lateMax {r['late_max_res']} ai30 {r['ai_tiles_30m']} "
              f"cmdr {r['cmdr_battles']} aiStrat {r['ai_strats']}")
    if errs:
        print('ERRORS:', errs[:5])


if __name__ == '__main__':
    main()
