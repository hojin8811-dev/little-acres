#!/usr/bin/env python3
"""로컬/라이브 스크린샷 도우미.

사용법:
  python3 scripts/shot.py <url|local> <out.png> [W] [H] [wait_ms] [setup_js]
    local  → 저장소 루트를 임시 HTTP 서버로 서빙 (index.html)
"""
import asyncio, os, sys, threading, functools, http.server, socketserver
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIBS = os.environ.get('YJ_LIBS', '/workspace/sysroot/usr/lib/x86_64-linux-gnu')
BROWSERS = os.environ.get('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.pw-browsers')


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, httpd.server_address[1]


async def main():
    a = sys.argv[1:]
    url = a[0]
    out = a[1] if len(a) > 1 else 'shot.png'
    W = int(a[2]) if len(a) > 2 else 844
    H = int(a[3]) if len(a) > 3 else 390
    wait = int(a[4]) if len(a) > 4 else 1200
    setup = a[5] if len(a) > 5 else ''
    os.environ['PLAYWRIGHT_BROWSERS_PATH'] = BROWSERS
    httpd = None
    if url in ('local', 'localt'):
        httpd, port = serve()
        url = f'http://127.0.0.1:{port}/index.html' + ('' if url == 'localt' else '?new=1')
    env = dict(os.environ); env['LD_LIBRARY_PATH'] = LIBS + ':' + env.get('LD_LIBRARY_PATH', '')
    async with async_playwright() as p:
        b = await p.chromium.launch(env=env, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=2)
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('response', lambda r: logs.append(f'HTTP {r.status}: {r.url}') if r.status >= 400 else None)
        await pg.goto(url, wait_until='networkidle')
        await pg.wait_for_timeout(wait)
        if setup:
            print('SETUP:', await pg.evaluate(setup))
            await pg.wait_for_timeout(400)
        await pg.screenshot(path=out)
        for l in logs[:20]:
            print(l)
        await b.close()
    if httpd:
        httpd.shutdown()

asyncio.run(main())
