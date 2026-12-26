"""Спільне для знімків: сервер з коренем репозиторію й браузер."""
import contextlib
import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
READY_BROWSER = '/opt/pw-browsers/chromium'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def open_site():
    """Дає браузер і адресу, за якою відкривається гра."""
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception:
            browser = p.chromium.launch(executable_path=READY_BROWSER)
        try:
            yield browser, f'http://127.0.0.1:{server.server_address[1]}'
        finally:
            browser.close()
            server.shutdown()
