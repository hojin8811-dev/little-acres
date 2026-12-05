#!/usr/bin/env python3
"""세력별로 나눠 돌린 v7 밸런스 결과를 합쳐 BALANCE.md를 만든다."""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim_v7_balance as sim

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'preview', 'v7')

class Args: seeds = 3; minutes = 60

runs, errs = [], []
for f in sorted(glob.glob(os.path.join(OUT, 'balance_*.json'))):
    d = json.load(open(f))
    runs += d['runs']
    errs += d.get('errors', [])
s = sim.summarize(runs)
s['errors'] = errs[:10]
json.dump({'summary': s, 'runs': runs, 'errors': errs}, open(os.path.join(OUT, 'balance.json'), 'w'), ensure_ascii=False, indent=1)
sim.write_md(s, Args())
print('merged', len(runs), 'runs')
print(f"spread30={s['spread']:.1%} late45={s['late_ratio']:.0%} minEnd={s['min_end']}s")
for r in s['rows']:
    print(f"  {r['name']}: p30 {r['pts30']} relics30 {r['relics_owned_at_30']} gain {r['relic_gain']} loss {r['relic_loss']} W/L/T {r['wins']}/{r['losses']}/{r['timeouts']} end {r['end_clock']}")
