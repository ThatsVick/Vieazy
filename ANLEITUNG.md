# Vieazy – Anleitung: Starten, Arbeiten, Sichern

Vieazy läuft auf deinem eigenen Rechner. Deine Daten (Notizen, Ordner, Aufgaben, Bilder) liegen im Vieazy-Ordner und werden über **GitHub** zwischen Notebook und PC abgeglichen.

---

## ⭐ Die 3 goldenen Regeln

1. **Immer nur auf EINEM Gerät arbeiten.** Nie gleichzeitig auf PC und Notebook.
2. **Zum Anfangen: `start`.** Damit holst du dir den neuesten Stand.
3. **Zum Aufhören: `sicher`.** Damit lädst du deinen Stand hoch. **Ohne Sichern sieht das andere Gerät deine Arbeit nicht.**

> Merksatz: **Start → Arbeiten → Server aus → Sichern.** Jedes Mal.

---

## 💻 Welche Datei auf welchem Gerät?

| | Notebook (Windows) | PC (Linux) |
|---|---|---|
| Starten | Doppelklick auf **`start.bat`** | Im Terminal im Vieazy-Ordner: **`./start.sh`** |
| Sichern | Doppelklick auf **`sicher.bat`** | Im Terminal im Vieazy-Ordner: **`./sicher.sh`** |

---

## ▶️ So fängst du an

1. **`start.bat`** doppelklicken (PC: `./start.sh`).
2. Ein schwarzes Fenster geht auf und zeigt nacheinander:
   - `[1/4] Neuesten Stand von GitHub holen...`
   - `[2/4] ...`
   - `[3/4] Pakete und Datenbank aktualisieren...`
   - `[4/4] Server startet auf http://127.0.0.1:8000/`
3. Der Browser öffnet sich mit Vieazy. Falls nicht, tippe **http://127.0.0.1:8000** in die Adresszeile.
4. **Das schwarze Fenster offen lassen!** Solange es offen ist, läuft Vieazy. Du kannst es einfach minimieren.

⚠️ Steht in Schritt 1 **„WARNUNG: git pull hat nicht geklappt“**, arbeite **nicht** weiter. Schau unten bei den Problemen nach.

---

## ⏹️ So hörst du auf

1. Im Browser fertig arbeiten. Gespeichert wird automatisch, beim Noteboard mit „Speichern“.
2. **Server ausschalten:** Ins schwarze Fenster klicken, **Strg + C** drücken und das Fenster schließen.
3. **`sicher.bat`** doppelklicken (PC: `./sicher.sh`).
4. Es fragt: *„Kurze Beschreibung“*. Du kannst etwas eintippen, z. B. `Mathe-Notizen`, oder einfach **Enter** drücken.
5. Warten, bis da steht: **„Fertig - alles gesichert.“** ✅
6. Fenster schließen. Fertig.

> Warum den Server vorher ausschalten? Damit die Datenbank nicht gerade beschrieben wird, während sie hochgeladen wird.

---

## 🔁 Gerät wechseln (z. B. Notebook → PC)

| Auf dem Gerät, das du verlässt | Auf dem Gerät, an dem du weitermachst |
|---|---|
| 1. Server aus (Strg + C) | 3. `start` ausführen |
| 2. `sicher` ausführen und auf „Fertig“ warten | 4. Weiterarbeiten |

Das ist alles. Wichtig ist nur die Reihenfolge: **erst sichern, dann drüben starten.**

---

## 🆘 Wenn etwas schiefgeht

**„WARNUNG: git pull hat nicht geklappt“ beim Starten**
- Kein Internet? Internet prüfen, Fenster schließen, `start` nochmal ausführen.
- Meldung mit *„lokale Änderungen würden überschrieben“*: Du hast auf diesem Gerät zuletzt **nicht gesichert**.
  - Hast du auf dem **anderen** Gerät seitdem **nichts** gemacht? Dann zuerst `sicher` ausführen und danach `start`.
  - Hast du auf **beiden** Geräten gearbeitet? **Nichts mehr ausführen** und Claude fragen. Dann müssen wir entscheiden, welcher Stand gewinnt.

**„FEHLER: Konflikt beim Zusammenfuehren“ beim Sichern**
- Das passiert, wenn auf beiden Geräten gearbeitet wurde, ohne zwischendurch zu sichern.
- **Nichts weiter ausführen.** Claude fragen. Es geht nichts verloren, beide Stände sind noch da.

**„FEHLER: Hochladen hat nicht geklappt“**
- Meistens fehlt Internet, oder GitHub will eine Anmeldung. Einfach `sicher` nochmal ausführen. Fragt es nach einem Login, im Browser bei GitHub anmelden.

**Das schwarze Fenster geht sofort wieder zu / „Python wurde nicht gefunden“**
- Python ist nicht installiert oder nicht im PATH. Siehe „Einmalig einrichten“ unten.

**„Error: That port is already in use“ / „Vieazy läuft schon“**
- Vieazy läuft bereits, irgendwo ist noch ein altes Fenster offen. Du kannst einfach im Browser weiterarbeiten.
- Zum Sichern trotzdem erst dieses alte Fenster suchen und dort **Strg + C** drücken.
- PC, wenn du das Fenster nicht findest: im Terminal `pkill -f 'manage.py runserver'` eingeben.

**Browser zeigt „Seite nicht erreichbar“**
- Läuft das schwarze Fenster noch? Wenn nicht: `start` ausführen.

**Seite sieht komisch / alt aus**
- Im Browser **Strg + Umschalt + R** drücken (lädt die Seite komplett neu).

**Ich habe vergessen, auf dem anderen Gerät zu sichern**
- Zurück zum anderen Gerät, dort `sicher` ausführen, dann hier `start`.
- Hast du hier schon gearbeitet? Claude fragen, **bevor** du `sicher` ausführst.

**Ich will einen alten Stand zurück**
- Jede Sicherung ist bei GitHub gespeichert. Claude fragen, z. B. *„Hol mir den Stand von gestern Abend zurück.“*

---

## 🛠️ Einmalig einrichten (nur bei einem neuen Gerät)

**Windows-Notebook:**
1. **Python 3.14** von python.org installieren. Beim Installieren den Haken bei **„Add python.exe to PATH“** setzen!
2. **Git** von git-scm.com installieren (alles auf Standard lassen).
3. Eingabeaufforderung öffnen und eingeben:
   ```
   cd %USERPROFILE%\Documents
   git clone https://github.com/ThatsVick/Vieazy.git
   ```
4. Im Ordner `Dokumente\Vieazy` die Datei **`start.bat`** doppelklicken. Beim ersten Mal dauert es etwas länger, weil alles eingerichtet wird.
5. Tipp: Rechtsklick auf `start.bat` → *Senden an* → *Desktop (Verknüpfung erstellen)*. Dasselbe mit `sicher.bat`.

**Linux-PC:** Repo klonen, dann im Ordner `./start.sh` ausführen.

---

## 📁 Wo liegen meine Daten?

Im Vieazy-Ordner:
- **`db.sqlite3`**: alle Notizen, Ordner, Aufgaben, Freunde, Einstellungen
- **`media/`**: Bilder aus Notizen und Profilbilder

**Diese beiden nie von Hand löschen oder verschieben.** Durch `sicher` liegt immer auch eine Kopie bei GitHub.
