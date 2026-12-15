from pathlib import Path

STATIC_DIR = Path(__file__).resolve().parent / 'static'


def static_version(request):
    """Version für CSS/JS-Links (?v=...): Zeitpunkt der letzten Änderung in static/css und static/js.
    So lädt der Browser nach jeder Änderung automatisch die neuen Dateien statt alter aus dem Cache."""
    files = [f for folder in ('css', 'js') for f in (STATIC_DIR / folder).glob('*') if f.is_file()]
    newest = max((f.stat().st_mtime for f in files), default=0)
    return {'static_version': int(newest)}
