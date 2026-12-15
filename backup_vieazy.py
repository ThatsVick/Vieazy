"""
Sicherung des Datenordners (Datenbank + Bilder) als ZIP mit Datum.

    python backup_vieazy.py [Zielordner]

Ziel: Argument, sonst VIEAZY_BACKUP_DIR, sonst <Datenordner>/../Vieazy-Sicherungen.
Der Zielordner darf in OneDrive liegen – die LIVE-Datenbank selbst nicht (Sync kann sie beschädigen).
Die Datenbank wird über SQLite-Backup kopiert, das ist auch bei laufendem Server sicher.
Es bleiben die letzten 30 Sicherungen.
"""

import os
import sqlite3
import sys
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

BEHALTEN = 30


def main():
    data_dir = Path(os.environ.get('VIEAZY_DATA_DIR') or Path.home() / 'Vieazy-Daten')
    ziel = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get('VIEAZY_BACKUP_DIR') or data_dir.parent / 'Vieazy-Sicherungen')
    ziel.mkdir(parents=True, exist_ok=True)
    db = data_dir / 'db.sqlite3'
    if not db.exists():
        sys.exit(f'Keine Datenbank gefunden: {db}')

    datei = ziel / f'vieazy_{datetime.now():%Y-%m-%d_%H-%M-%S}.zip'
    with tempfile.TemporaryDirectory() as tmp:
        kopie = Path(tmp) / 'db.sqlite3'
        quelle, ziel_db = sqlite3.connect(db), sqlite3.connect(kopie)
        with ziel_db:
            quelle.backup(ziel_db)
        quelle.close()
        ziel_db.close()
        with zipfile.ZipFile(datei, 'w', zipfile.ZIP_DEFLATED) as zipdatei:
            zipdatei.write(kopie, 'db.sqlite3')
            for pfad in (data_dir / 'media').rglob('*'):
                if pfad.is_file():
                    zipdatei.write(pfad, pfad.relative_to(data_dir))
            if (data_dir / 'secret_key.txt').exists():
                zipdatei.write(data_dir / 'secret_key.txt', 'secret_key.txt')

    alte = sorted(ziel.glob('vieazy_*.zip'))[:-BEHALTEN]
    for alt in alte:
        alt.unlink()
    print(f'Gesichert: {datei}')


if __name__ == '__main__':
    main()
