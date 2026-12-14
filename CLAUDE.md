cat << 'EOF' > ~/Github\ stuff/Vieazy/CLAUDE.md
# Projekt: Vieazy (Django)
- Stack: Python / Django, SQLite (`db.sqlite3`), HTML/CSS/JS.
- Regeln:
  1. Nutze die bestehende App-Struktur unter `config/` und `core/`.
  2. Ändere keine bestehenden `models.py`-Felder ohne Rücksprache, damit keine Migrationskonflikte entstehen.
  3. Prüfe vorhandene CSS-Klassen und Templates, bevor du neue anlegst (keine doppelten Klassen).
  4. Gib Änderungen immer dateibezogen an und nenne nötige Befehle (z. B. `makemigrations`), falls nötig.
EOF