# Vieazy – Arbeitsprotokoll (für Claude)

Hier steht, was an Vieazy gemacht wurde und was noch offen ist. Neueste Einträge oben.
Die Datei liegt im Repo und kommt deshalb über Git auf PC **und** Notebook mit.
Nach jeder Sitzung ergänzen: Datum, was gemacht wurde, was offen bleibt.

## Regeln, die immer gelten
- Sprache mit dem Nutzer: Deutsch.
- Klassen und IDs heißen `<funktion>_<seite>` (z. B. `toolbar_ordner`), Gemeinsames endet auf `_base`.
  Jede Klasse nur einmal definieren, kein `!important` (Ausnahme `hidden_base`), keine Inline-Styles im Template.
  Positionen/Farben, die das Skript setzt (`node.style…`), sind erlaubt.
- Quelle für CSS/JS ist `core/static/` (nicht `staticfiles/`, das ist nur die Ausgabe von collectstatic).
- Cache-Busting läuft automatisch (`?v={{ static_version }}`, neue Templates müssen das auch nutzen).
- `db.sqlite3` und `media/` sind bewusst in Git (Sync PC ↔ Notebook), siehe `CLAUDE.md` und `ANLEITUNG.md`.
- Tests: `venv/bin/python manage.py test core` (PC) bzw. `venv\Scripts\python.exe manage.py test core` (Notebook).
- Hier ist kein Browser zum automatischen Testen installiert. Optische Änderungen muss der Nutzer prüfen.
- Bei „nur fragen, nichts ausführen“ wirklich nichts ändern, nur antworten.

---

## 16.12.2026 – „Zuletzt gespeichert“ nach Speicherzeit sortiert

- `core/api.py` (`notiz_dict`): neues Feld `saved` = `Notiz.geaendert` (wird bei jedem Speichern gesetzt).
- `core/static/js/notizen_base.js`: neue Sortierung `bySavedDesc` (zuletzt gespeichert zuerst, sonst nach Datum).
- `core/static/js/ordner.js` (Startansicht, 3 Einträge) und `core/static/js/dashboard.js` (5 Einträge) nutzen sie.
  Archiv/Monate/Ordnerinhalt bleiben nach Notiz-Datum sortiert.
- `core/tests.py`: Test `test_speichern_setzt_zeitpunkt_fuer_zuletzt_gespeichert` (27 Tests grün).
- Offen: vom Nutzer im Browser prüfen lassen.

## 16.12.2026 – Notiz im Text: Fenstergröße beim Bearbeiten

- `core/static/js/noteboard.js`: Klick auf „Bearbeiten“ bei einer offenen Textnotiz behält Breite und Höhe des
  Fensters (vorher wurde die Höhe zurückgesetzt und das Fenster schrumpfte auf das kleine Eingabefeld).
  Nach „Speichern“ bleibt die Größe ebenfalls. Neue Notizen bekommen weiterhin die automatische Größe.
- Offen: vom Nutzer im Browser prüfen lassen.

## 16.12.2026 – Noteboard-Ausbau (noch nicht committet, Stand: im Browser vom Nutzer angesehen, „sieht gut aus“)

Dateien: `core/static/js/noteboard.js`, `core/static/js/notizen_base.js`, `core/static/css/style.css`,
`core/templates/noteboard.html`, `core/api.py`, `core/tests.py` (26 Tests grün).

**Notizblätter**
- Aussehen wie echte Zettel: gemeinsame Klasse `paper_sticky_base` (Noteboard + Vorschau), Klebestreifen oben
  (`::before` am Rahmen), umgeknickte Ecke unten rechts (`clip-path` + `::after`), Schatten per `drop-shadow`.
- Linien im Papier wurden auf Wunsch wieder entfernt. Neue Blätter sind zufällig höchstens ±1° schief.

**Mehrfachauswahl**
- `selection` (Set) + `selectedId` (nur gesetzt, wenn genau ein Element gewählt ist).
- Shift/Strg+Klick, Werkzeug „Mehrere auswählen“ links (Taste M, Auswahlrahmen `marquee_noteboard`).
- Gruppe: zusammen verschieben (Maus, Pfeiltasten), duplizieren, löschen, vor/zurück. Leiste zeigt „N ausgewählt“.

**Linien & Pfeile**
- Griffe an beiden Enden (`handle_end_noteboard`), keine Eck-/Drehgriffe mehr (gewinkelter Pfeil behält den Drehgriff).
- Die Spitze rastet an Notizen/Formen ein (`attach: { id, u, v }`, Alt = nicht einrasten), Ziel leuchtet grün.
  Bewegt man das Ziel, geht nur die Spitze mit (`followAttached` in `updateNode`).
  Pfeil allein verschoben → löst sich; zusammen mit dem Ziel verschoben → bleibt dran.
- Geometrie: `localEnds`, `worldEnds`, `setEnds`, `findSnap`, `anchorPoint` in `noteboard.js`.
- Auch der Anfang rastet ein (`attachTail`, gleiche Form wie `attach`). Hängen beide Enden, geht der Pfeil mit beiden
  Elementen mit. Helfer: `END_KEY`, `snappedEnds`, `detachEnds(data, keep)`, `isAttachedTo`. Server + Test ergänzt.

**Formen**
- Füllung: `fill` = Farbe / `"none"` / fehlt = Standard (Randfarbe, leicht durchsichtig). Farbeimer-Knopf in der
  Element-Leiste. `shapeSvg(shape, w, h, color, fill)`, Schriftfarbe per `VZ.readableOn`.

**Zeilenabstand**
- Knopf rechts unter der Schriftgröße. Ist ein Element mit Text ausgewählt → nur dessen Abstand (`lh`),
  sonst das ganze Dokument (`board.lineHeight`, 1–3). Standard: 1,45 in Elementen, 1,7 im Dokument.

**Notiz im Text**
- Text markieren → Sprechblase links (über dem Notizblatt) → `<mark class="textnote_base" data-note="…">`,
  umrahmt wie ein Rahmen (Screenshot des Nutzers). Überfahren zeigt die Notiz, Klick hält das Fenster offen.
- Fenster `textnote_panel_noteboard` lässt sich unten rechts größer ziehen (`resize: both`).
  Startgröße passt sich der Länge an (`sizeNotePanel`: Breite ≈ Wurzel aus Zeichenzahl, 280–640 px) → eher quadratisch.
- Vorschau: Notiz als Tooltip; PDF: Notizen als Fußnoten.

**Fester Platz am Text** (Wunsch: Zettel sollen beim Ändern des Textes darüber mitrutschen)
- `anchors`: Element-ID → `{ node, dy }` (Absatz/Listenpunkt/Tabellenzeile + Abstand). MutationObserver auf dem
  Dokument ruft `followText()` auf; danach `anchorAll()` (an den jetzt nächsten Absatz hängen).
- Wird nicht gespeichert, sondern beim Laden aus den Positionen ermittelt, erst wenn Bilder im Text geladen sind
  (`anchorWhenTextReady`).
- Grenze: Enter mitten im Absatz des Zettels kann ihn um eine Zeile verrutschen lassen.

**Breite**
- Ragt ein Element rechts hinaus, wird das Board breiter → waagerechte Scrollleiste. Das Dokument behält die
  sichtbare Breite (`viewWidth()`). Beim Ziehen werden Elemente in den sichtbaren Bereich zurückgeholt.

**Eingefügter Text / Zeilenabstand** (Nutzer: „in Notizzetteln mit Aufzählung lässt sich der Zeilenabstand nicht
ändern“): Ursache war aus Google-Chat kopierter Text mit `style="line-height: 1.15; font-family…; margin…"` an jedem
Absatz. Jetzt: `cleanPastedHtml` entfernt beim Einfügen Schriftart, Zeilenabstand, Ränder/Innenabstände und fremde
Klassen (Fett, kursiv, Listen, Farben, Größe bleiben). `stripLineHeight` entfernt beim Ändern des Zeilenabstands
mitgebrachte Werte im Zettel bzw. Dokument (wirkt auch für alte Notizen).

**Nachtrag:** Innenabstand der Notizblätter kleiner (`paper_sticky_base`: 12px 10px 10px). Zeilenabstand-Regler geht
jetzt von 0,5 bis 3 (JS `roundLineHeight`, Template `min`, Server `lh` und `board.lineHeight`).
Danach oberer Rand halbiert: `padding-top: 6px`, Klebestreifen höher/schmaler (top -11px, 16px hoch, reicht nur 5px
ins Papier), erster Absatz im Zettel ohne `margin-top`.

**Server** (`core/api.py` → `_element`, `notiz_speichern`): lässt `fill`, `attach`, `lh` und `board.lineHeight` durch.

**Bewusst weggelassen:** Mitskalieren des ganzen Boards mit der Fenstergröße (Idee „feste Seitenbreite + Zoom“).

**Offen / beim nächsten Mal prüfen**
- Rückmeldung des Nutzers zu Einrasten, Mehrfachauswahl und festem Platz am Text abwarten.
- Änderungen sind noch nicht committet (Nutzer committet selbst mit `sicher.sh` / `sicher.bat`).

---

## 14.–15.12.2026 – Große Überarbeitung + Backend (Commits 21ae3e1 bis a0353d0)
- Namensschema `<funktion>_<seite>` / `_base` überall eingeführt.
- Layout ab 1366×768, Inhalt 90 % Breite (max. 1920 px), Noteboard füllt das ganze Fenster.
- Kalender (Datum von–bis), Kanban (feste Spalten + eigene, Lösch-Zone), Dashboard als anpassbares Widget-Raster,
  Tools-Seite mit Demos (Noteboard-Demo = echtes Noteboard im iframe, speichert nichts).
- Noteboard: Entwurf im localStorage, Speichern / Speichern unter / Neue Notiz, Rechtschreibprüfung, Tabellen,
  Word-Import (mammoth.js lokal).
- Backend: alle Daten pro Benutzer auf dem Server (`core/models.py`, `core/api.py`), Bilder als Dateien
  (`/bilder/<uuid>/`), Schnellnotizen, Freunde & Teilen, Anmelden/Registrieren als Pop-up.
- Sync zwischen PC (Linux) und Notebook (Windows) über Git inkl. `db.sqlite3` und `media/`.
