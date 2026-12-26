#!/usr/bin/env python3
"""Усі частини брендбуку на одній картинці, зі справжніми стилями гри.

Запуск: python3 tools/brand/board.py brendbuk.png
"""
import sys

from browser import open_site

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'brendbuk.png'
    with open_site() as (browser, origin):
        page = browser.new_page(viewport={'width': 780, 'height': 900}, device_scale_factor=2)
        page.goto(f'{origin}/tools/brand/board.html', wait_until='networkidle')
        page.evaluate('document.fonts.ready')
        page.screenshot(path=out, full_page=True)
    print(out)
