@echo off
REM Vieazy starten (Doppelklick). Daten: %USERPROFILE%\Vieazy-Daten
cd /d "%~dp0"
title Vieazy
venv\Scripts\python.exe start_vieazy.py
pause
