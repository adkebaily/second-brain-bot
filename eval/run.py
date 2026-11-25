#!/usr/bin/env python3
"""Model comparison on eval/dataset.jsonl, through the bot's real prompts and code (SB · Test API, evalEngine).

  make eval                              # resume / run every model, then write eval/REPORT.md
  python3 eval/run.py --fresh            # forget earlier answers first
  python3 eval/run.py --report           # only rebuild the report
Per message: one router call, then one extraction call with the expected type (so routing errors do not hide extraction quality).
Nothing is saved to Notion or bot_log. Raw answers: eval/results/<model>.jsonl (a rerun only asks what is missing).
"""
import json, statistics, sys, threading, time
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'scripts'))
from harness import post  # noqa: E402

MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']  # the bot's text chain (free tier: 15 req/min per model)
GAP = 4.6  # seconds between two calls of one model: 13 req/min, leaves room for the live bot
OUT = HERE / 'results'
ROUTES = ['finance', 'task', 'note', 'braindump', 'chat']
FIELDS = {'finance': ['kind', 'amount', 'date', 'category', 'account', 'income_source', 'from_account', 'to_account'],
          'task': ['due_date', 'tag', 'priority'], 'note': ['category'], 'braindump': ['section']}


def counts(case, output):
    """{field: [tp, fp, fn]}. null = field absent: a correct null counts nowhere, an invented value is a FP."""
    res = defaultdict(lambda: [0, 0, 0])
    route = case['route']
    pairs = []
    if route == 'finance':
        want, got = case['expected']['transactions'], output or []
        pairs = [(want[k] if k < len(want) else {}, got[k] if k < len(got) else {}) for k in range(max(len(want), len(got)))]
    else:
        pairs = [(case['expected'], (output or [{}])[0])]
    for w, g in pairs:
        for f in FIELDS[route]:
            if w and f not in w and route != 'finance':
                continue  # not labelled on purpose (several answers are right)
            a, b = w.get(f), g.get(f)
            if f == 'tag':
                b = a if a in (g.get('tags') or []) else ((g.get('tags') or [None])[0])
            same = a is not None and b is not None and (abs(a - b) < .01 if f == 'amount' and isinstance(b, (int, float)) else a == b)
            if same:
                res[f][0] += 1
            else:
                res[f][1] += b is not None
                res[f][2] += a is not None
    return res


def f1(c):
    tp, fp, fn = c
    return 2 * tp / (2 * tp + fp + fn) if tp + fp + fn else None


def pct(xs, q):
    """Nearest-rank percentile."""
    xs = sorted(xs)
    return xs[max(0, -(-len(xs) * q // 100) - 1)] if xs else 0


def ask(case, stage, model):
    r = {}
    for attempt in range(5):
        t0 = time.time()
        r = post({'stage': stage, 'text': case['text'], 'today': case['today'], 'model': model})
        time.sleep(max(0, GAP - (time.time() - t0)))
        if 'output' in r:
            break
        time.sleep(65 if '429' in str(r.get('error')) else 8)
    return r


def collect(model, cases):
    path = OUT / f'{model}.jsonl'
    done = {json.loads(l)['key'] for l in path.read_text().splitlines()} if path.exists() else set()
    misses = 0
    for c in cases:
        for stage in ['router'] + ([] if c['route'] == 'chat' else [c['route']]):
            key = f"{c['id']}:{stage}"
            if key in done:
                continue
            r = ask(c, stage, model)
            if 'output' not in r:
                print(f'{model} {key}: {str(r.get("error") or r)[:200]}', flush=True)
                misses += 1
                if misses >= 3:  # quota of the day, or the service is down: keep what we have
                    print(f'{model}: stopped, run again later', flush=True)
                    return
                continue
            misses = 0
            with path.open('a') as f:
                f.write(json.dumps({'key': key, 'output': r['output'], 'latency_ms': r['latency_ms'], 'usage': r['usage'], 'models': r['models']}, ensure_ascii=False) + '\n')


def summarize(model, cases):
    path = OUT / f'{model}.jsonl'
    ans = {(a := json.loads(l))['key']: a for l in path.read_text().splitlines()} if path.exists() else {}
    full = [c for c in cases if f"{c['id']}:router" in ans and (c['route'] == 'chat' or f"{c['id']}:{c['route']}" in ans)]
    s = {'model': model, 'n': len(full), 'ok': 0, 'by_route': {r: [0, 0] for r in ROUTES}, 'by_lang': defaultdict(lambda: [0, 0]), 'by_style': defaultdict(lambda: [0, 0]),
         'fields': defaultdict(lambda: [0, 0, 0]), 'conf': Counter(), 'wrong': [], 'lat': [], 'cost': []}
    for c in full:
        a = ans[f"{c['id']}:router"]
        got = [i['type'] for i in a['output']['items']]
        ok = got == [c['route']]
        s['ok'] += ok
        for d, k in ((s['by_route'], c['route']), (s['by_lang'], c['lang']), (s['by_style'], c['style'])):
            d[k][0] += ok
            d[k][1] += 1
        if not ok:
            s['wrong'].append((c['id'], c['route'], '+'.join(got), c['text']))
        lat, cost = a['latency_ms'], a['usage']['cost_eur']
        if c['route'] != 'chat':
            x = ans[f"{c['id']}:{c['route']}"]
            lat += x['latency_ms']
            cost += x['usage']['cost_eur']
            for f, v in counts(c, x['output']).items():
                s['fields'][c['route'], f] = [p + q for p, q in zip(s['fields'][c['route'], f], v)]
        s['lat'].append(lat)
        s['cost'].append(cost)
    s['micro'] = f1([sum(v[k] for v in s['fields'].values()) for k in range(3)]) or 0
    return s


def report(cases):
    S = [s for s in (summarize(m, cases) for m in MODELS) if s['n']]
    if not S:
        print('no answers yet')
        return
    p = lambda ok, n: f'{ok}/{n} ({ok / n:.0%})' if n else '-'
    L = ['# Eval report', '', f'{time.strftime("%Y-%m-%d")}. {len(cases)} messages (`eval/dataset.jsonl`), real prompts and code, temperature 0. `make eval` reruns it.', '',
         '| Model | Messages | Routing accuracy | Extraction micro-F1 | € per 1000 messages | p50 latency | p95 latency |', '|---|---|---|---|---|---|---|']
    for s in S:
        L.append(f"| {s['model']} | {s['n']} | {p(s['ok'], s['n'])} | {s['micro']:.3f} | {statistics.mean(s['cost']) * 1000:.2f} | {pct(s['lat'], 50) / 1000:.2f} s | {pct(s['lat'], 95) / 1000:.2f} s |")
    L += ['', 'Cost: paid-tier list prices (the bot runs on the free tier, so 0 € in practice). Latency and cost: router call + one extraction call per message (chat messages: router only).', '']
    for title, k, keys in (('route', 'by_route', ROUTES), ('language', 'by_lang', ['fr', 'dz', 'en', 'mix']), ('style', 'by_style', ['plain', 'typo', 'voice'])):
        L += [f'## Routing by {title}', '', '| | ' + ' | '.join(s['model'] for s in S) + ' |', '|---' * (len(S) + 1) + '|']
        L += [f'| {x} | ' + ' | '.join(p(*s[k][x]) for s in S) + ' |' for x in keys] + ['']
    L += ['## Extraction F1 per field', '', '| Field | ' + ' | '.join(f"{s['model']} (tp/fp/fn)" for s in S) + ' |', '|---' * (len(S) + 1) + '|']
    for r, fs in FIELDS.items():
        for f in fs:
            L.append(f'| {r}.{f} | ' + ' | '.join(f"{f1(v):.3f} ({v[0]}/{v[1]}/{v[2]})" if f1(v := s['fields'][r, f]) is not None else '-' for s in S) + ' |')
    for s in S:
        L += ['', f"## Misrouted by {s['model']}", ''] + ([f'- {i} expected {w}, got {g}: "{t}"' for i, w, g, t in s['wrong']] or ['None.'])
    concl = HERE / 'CONCLUSION.md'  # written by hand after reading the numbers
    if concl.exists():
        L += ['', concl.read_text().strip()]
    (HERE / 'REPORT.md').write_text('\n'.join(L) + '\n')
    print('\n'.join(L[:9]))


def main():
    cases = [json.loads(l) for l in (HERE / 'dataset.jsonl').read_text().splitlines() if l]
    OUT.mkdir(exist_ok=True)
    if '--fresh' in sys.argv:
        for m in MODELS:
            (OUT / f'{m}.jsonl').write_text('')
    if '--report' not in sys.argv:
        ts = [threading.Thread(target=collect, args=(m, cases)) for m in MODELS]
        [t.start() for t in ts]
        [t.join() for t in ts]
    report(cases)


def selftest():
    fin = lambda **k: {'kind': 'expense', 'amount': 4, 'date': 'd', 'category': 'A', 'account': None, **k}
    c = {'route': 'finance', 'expected': {'transactions': [fin()]}}
    assert counts(c, [fin()])['amount'] == [1, 0, 0] and 'account' not in {k for k, v in counts(c, [fin()]).items() if any(v)}
    assert counts(c, [fin(account='BNP')])['account'] == [0, 1, 0]      # invented
    assert counts(c, [fin(category='B')])['category'] == [0, 1, 1]      # wrong
    assert counts(c, [])['kind'] == [0, 0, 1]                           # missing transaction
    assert counts(c, [fin(), fin()])['kind'] == [1, 1, 0]               # extra transaction
    t = {'route': 'task', 'expected': {'due_date': None, 'tag': 'Work'}}
    r = counts(t, [{'due_date': None, 'tags': ['Sport', 'Work'], 'priority': 'Low'}])
    assert r['tag'] == [1, 0, 0] and 'priority' not in r and not any(r['due_date'])
    assert f1([1, 1, 1]) == .5 and pct([1, 2, 3, 4], 50) == 2 and pct(range(1, 101), 95) == 95


if __name__ == '__main__':
    selftest()
    main()
