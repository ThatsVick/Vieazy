#!/usr/bin/env bash
# Vieazy sichern (Linux-Desktop) – Gegenstück zu sicher.bat: alles committen und zu GitHub hochladen
cd "$(dirname "$0")"

read -rp 'Kurze Beschreibung (Enter = "Zwischenstand"): ' msg
[ -z "$msg" ] && msg="Zwischenstand $(date '+%d.%m.%Y %H:%M')"

git add -A
if git diff --cached --quiet; then
    echo "Keine neuen Aenderungen zum Committen."
else
    git commit -m "$msg"
fi

echo
echo "Neuesten Stand von GitHub holen..."
git pull --no-rebase || { echo; echo "FEHLER: Konflikt beim Zusammenfuehren. Bitte Claude oder manuell loesen."; exit 1; }

echo
echo "Hochladen zu GitHub..."
git push || { echo "FEHLER: Hochladen hat nicht geklappt."; exit 1; }

echo
echo "Fertig - alles gesichert und hochgeladen."
