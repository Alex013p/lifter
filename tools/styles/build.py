#!/usr/bin/env python3
"""Збирає css/tailwind.css з класів, ужитих в index.html і js/*.js.

Запуск з кореня репозиторію після кожної зміни класів:
    python3 tools/styles/build.py
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache'
OUT = ROOT / 'css' / 'tailwind.css'
TAILWIND = '3.4.17'


def build():
    """Повертає зібрані стилі. Без доступу до npm кидає виняток."""
    if not (CACHE / 'node_modules/tailwindcss').exists():
        CACHE.mkdir(exist_ok=True)
        subprocess.run(['npm', 'install', '--no-save', '--silent', '--prefix', str(CACHE), f'tailwindcss@{TAILWIND}'],
                       check=True, timeout=180, capture_output=True)
    made = CACHE / 'tailwind.css'
    # Без автопрефіксів: результат не залежить від дати збирання
    subprocess.run([str(CACHE / 'node_modules/.bin/tailwindcss'), '--content', 'index.html,js/*.js',
                    '--no-autoprefixer', '-o', str(made)], cwd=ROOT, check=True, timeout=120, capture_output=True)
    return made.read_text()


if __name__ == '__main__':
    OUT.write_text(build())
    print(f'{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} КБ')
