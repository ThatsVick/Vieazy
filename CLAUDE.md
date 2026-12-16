# Vieazy – Notizen für Claude

Django-Projekt (Django 6.1, Python 3.14), App `core`, SQLite. Sprache mit dem Nutzer: Deutsch.

**Zu Beginn jeder Sitzung `PROTOKOLL.md` lesen** (was gemacht wurde, was offen ist, Regeln). Am Ende jeder Sitzung
dort oben einen Eintrag ergänzen: Datum, was geändert wurde (mit Dateien), was offen bleibt.

## Arbeiten auf zwei Rechnern (Notebook = Windows, PC = Linux)
- Ausführliche Anleitung für den Nutzer: `ANLEITUNG.md`. Auf dem PC: `./start.sh` / `./sicher.sh`.
- Sync läuft über GitHub (`origin/main`). `db.sqlite3` wird **bewusst mitversioniert**, damit die Daten (Notizen usw.) mitkommen.
- `start.bat`: git pull → venv anlegen falls fehlt → `pip install -r requirements.txt` → `migrate` → Browser öffnen → `runserver`.
- `sicher.bat`: fragt nach Commit-Text → `git add -A` + commit → `git pull --no-rebase` → `git push`.
- Ablauf: vor dem Rechnerwechsel `sicher.bat`, auf dem anderen Rechner mit `start.bat` beginnen.
- Häufigster Fehler: `start` meldet „git pull hat nicht geklappt“, weil `db.sqlite3` lokal geändert ist (laufender Server schreibt Sessions). Dann vergleichen, was sich in der DB unterscheidet; sind es nur Sessions → DB sichern, `git checkout -- db.sqlite3`, `git pull`.
- Nie auf beiden Rechnern gleichzeitig ändern ohne zu sichern: `db.sqlite3` ist binär, Konflikte lassen sich nicht zusammenführen (eine Seite muss gewinnen).

## Hinweise
- `.gitignore` liegt im Hauptverzeichnis (lag früher fälschlich in `config/`); `__pycache__` ist nicht mehr in Git.
- Tests: `venv\Scripts\python.exe manage.py test core`
