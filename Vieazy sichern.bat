@echo off
REM Vieazy-Daten sichern (Doppelklick). Ziel optional als Argument, z. B. ein OneDrive-Ordner.
cd /d "%~dp0"
venv\Scripts\python.exe backup_vieazy.py %*
pause
