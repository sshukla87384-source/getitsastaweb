#!/usr/bin/env python3
"""models.js ke 3D models ki WebP artwork public/assets/art/ mein banata hai.

Chalane ke liye:  ./build.sh  &&  python3 render.py  [naam ...]
Zarurat: Python "playwright" + "pillow", aur Google Chrome / Chromium.
"""
import base64, functools, http.server, io, os, shutil, sys, tempfile, threading, urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'assets' / 'art'
NAMES = ['chat', 'code', 'gem', 'search', 'clapper', 'reel', 'palette', 'layers', 'writing', 'docs',
         'headphones', 'tv', 'chip', 'saving', 'bolt', 'shield', 'coins', 'bag', 'phone', 'gift']
FONTS = os.environ.get('FONTS_DIR')          # folder jisme fonts.css + woff2 hon (server ka data/fonts)


def chrome():
    for p in (os.environ.get('CHROME'), shutil.which('google-chrome'), shutil.which('chromium')):
        if p:
            return p
    return None


def main():
    names = sys.argv[1:] or NAMES + ['og']
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        shutil.copy(HERE / 'dist' / 'studio.js', tmp / 'studio.js')
        css = ''
        if FONTS:
            shutil.copytree(FONTS, tmp / 'fonts')
            css = '<link rel="stylesheet" href="/fonts/fonts.css">'
        else:
            css = ('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?'
                   'family=Unbounded:wght@700;800&family=Hind:wght@600;700&display=swap">')
        (tmp / 'index.html').write_text(f'<!doctype html><meta charset="utf-8">{css}<body><script src="/studio.js"></script>')
        handler = functools.partial(Quiet, directory=str(tmp))
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        OUT.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=chrome(), args=[
                '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            page = browser.new_page()
            page.on('pageerror', lambda e: print('pageerror:', e))
            page.goto(f'http://127.0.0.1:{srv.server_port}/')
            page.evaluate('window.studioReady')
            for name in names:
                if name == 'og':
                    logo = (HERE.parent / 'public' / 'favicon.svg').read_text(encoding='utf-8')
                    data = page.evaluate('s => window.renderOg(2400, 1260, s)', logo)
                    img = decode(data).convert('RGB').resize((1200, 630), Image.LANCZOS)
                    img.save(OUT / 'og.jpg', quality=86, optimize=True)
                    print('og.jpg', (OUT / 'og.jpg').stat().st_size // 1024, 'KB')
                    continue
                data = page.evaluate('n => window.renderArt(n, 1440, 1080)', name)
                img = decode(data).resize((720, 540), Image.LANCZOS)
                img.save(OUT / f'{name}.webp', quality=84, method=6)
                print(name, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')
            browser.close()
        srv.shutdown()


def decode(data_url):
    return Image.open(io.BytesIO(base64.b64decode(data_url.split(',', 1)[1]))).convert('RGBA')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


if __name__ == '__main__':
    main()
