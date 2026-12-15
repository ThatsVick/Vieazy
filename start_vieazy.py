"""
Vieazy auf dem eigenen Rechner starten (ohne runserver) – gedacht fürs Notebook.

    python start_vieazy.py            -> http://127.0.0.1:8000 (nur dieser Rechner)

Datenordner: Umgebungsvariable VIEAZY_DATA_DIR, sonst  <Benutzerordner>/Vieazy-Daten
Dort liegen db.sqlite3, media/ (Bilder) und secret_key.txt (wird beim ersten Start erzeugt).
Bei jedem Start: neue Migrationen anwenden, CSS/JS einsammeln, Browser öffnen, Waitress starten.
"""

import os
import secrets
import sys
import threading
import webbrowser
from pathlib import Path

HOST = os.environ.get('VIEAZY_HOST', '127.0.0.1')   # 0.0.0.0 nur, wenn andere Geräte (z. B. per Tailscale) zugreifen sollen
PORT = int(os.environ.get('VIEAZY_PORT', '8000'))


def main():
    data_dir = Path(os.environ.get('VIEAZY_DATA_DIR') or Path.home() / 'Vieazy-Daten')
    data_dir.mkdir(parents=True, exist_ok=True)
    key_file = data_dir / 'secret_key.txt'
    if not key_file.exists():
        key_file.write_text(secrets.token_urlsafe(50))

    os.environ['VIEAZY_DATA_DIR'] = str(data_dir)
    os.environ.setdefault('VIEAZY_DEBUG', '0')
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    sys.path.insert(0, str(Path(__file__).resolve().parent))

    import django
    from django.core.management import call_command
    django.setup()
    call_command('migrate', interactive=False, verbosity=0)
    call_command('collectstatic', interactive=False, verbosity=0)

    from waitress import serve
    from config.wsgi import application

    url = f'http://127.0.0.1:{PORT}/'
    print(f'Vieazy läuft: {url}   (Daten: {data_dir})')
    print('Beenden: dieses Fenster schließen oder Strg+C')
    threading.Timer(1.5, webbrowser.open, args=[url]).start()
    serve(application, host=HOST, port=PORT, threads=4)


if __name__ == '__main__':
    main()
