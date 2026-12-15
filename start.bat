@echo off
REM Vieazy starten: holt den neuesten Stand, richtet alles ein und startet den Server.
cd /d "%~dp0"

echo [1/4] Neuesten Stand von GitHub holen...
git pull
if errorlevel 1 (
    echo.
    echo WARNUNG: git pull hat nicht geklappt. Es wird mit dem lokalen Stand weitergemacht.
    echo.
)

if not exist "venv\Scripts\python.exe" (
    echo [2/4] Virtuelle Umgebung fehlt - wird angelegt...
    python -m venv venv
    if errorlevel 1 (
        echo FEHLER: Python wurde nicht gefunden. Bitte Python installieren.
        pause
        exit /b 1
    )
) else (
    echo [2/4] Virtuelle Umgebung gefunden.
)

echo [3/4] Pakete und Datenbank aktualisieren...
venv\Scripts\python.exe -m pip install -q -r requirements.txt
venv\Scripts\python.exe manage.py migrate
if errorlevel 1 (
    echo FEHLER bei der Datenbank-Migration.
    pause
    exit /b 1
)

echo [4/4] Server startet auf http://127.0.0.1:8000/  (Beenden mit Strg+C)
start "" http://127.0.0.1:8000/
venv\Scripts\python.exe manage.py runserver
pause
