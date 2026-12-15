#!/usr/bin/env bash
# Vieazy starten (Linux-Desktop) – Gegenstück zu start.bat
cd "$(dirname "$0")"

# Läuft Vieazy schon (z. B. in einem anderen Terminal)? Dann nicht doppelt starten.
if (exec 3<>/dev/tcp/127.0.0.1/8000) 2>/dev/null; then
    echo "Vieazy läuft schon (Port 8000 ist belegt) – öffne nur den Browser."
    echo "Neu starten: im anderen Terminal Strg+C drücken (oder: pkill -f 'manage.py runserver'), dann ./start.sh"
    xdg-open http://127.0.0.1:8000/ >/dev/null 2>&1
    exit 0
fi

echo "[1/4] Neuesten Stand von GitHub holen..."
if ! git pull; then
    echo
    echo "WARNUNG: git pull hat nicht geklappt. Bitte NICHT arbeiten, sondern erst klären (siehe ANLEITUNG.md)."
    read -rp "Trotzdem starten? (j/N) " antwort
    [ "$antwort" = "j" ] || exit 1
fi

if [ ! -x venv/bin/python ]; then
    echo "[2/4] Virtuelle Umgebung fehlt - wird angelegt..."
    python3 -m venv venv || { echo "FEHLER: Python wurde nicht gefunden."; exit 1; }
else
    echo "[2/4] Virtuelle Umgebung gefunden."
fi

echo "[3/4] Pakete und Datenbank aktualisieren..."
venv/bin/python -m pip install -q -r requirements.txt
venv/bin/python manage.py migrate || { echo "FEHLER bei der Datenbank-Migration."; exit 1; }

echo "[4/4] Server startet auf http://127.0.0.1:8000/  (Beenden mit Strg+C)"
(sleep 2 && xdg-open http://127.0.0.1:8000/ >/dev/null 2>&1) &
venv/bin/python manage.py runserver
