@echo off
REM Vieazy sichern: alle Aenderungen committen und zu GitHub hochladen.
cd /d "%~dp0"

set "MSG="
set /p MSG=Kurze Beschreibung (Enter = "Zwischenstand"):
if "%MSG%"=="" set "MSG=Zwischenstand %DATE% %TIME:~0,5%"

git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
) else (
    echo Keine neuen Aenderungen zum Committen.
)

echo.
echo Neuesten Stand von GitHub holen...
git pull --no-rebase
if errorlevel 1 (
    echo.
    echo FEHLER: Konflikt beim Zusammenfuehren. Bitte Claude oder manuell loesen.
    pause
    exit /b 1
)

echo.
echo Hochladen zu GitHub...
git push
if errorlevel 1 (
    echo FEHLER: Hochladen hat nicht geklappt.
    pause
    exit /b 1
)

echo.
echo Fertig - alles gesichert.
pause
