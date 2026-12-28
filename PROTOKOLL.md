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
- Cache-Busting läuft automatisch (Template-Variable `static_version` als `?v=`-Anhang, neue Templates müssen das auch nutzen).
- `db.sqlite3` und `media/` sind bewusst in Git (Sync PC ↔ Notebook), siehe `CLAUDE.md` und `ANLEITUNG.md`.
- Tests: `venv/bin/python manage.py test core` (PC) bzw. `venv\Scripts\python.exe manage.py test core` (Notebook).
- Browser-Tests: seit 22.12. geht Claude in Chrome (`/chrome`), Server unter `http://127.0.0.1:8000/notizen/?note=<id>`.
  Ohne die Erweiterung gibt es keinen Browser – dann muss der Nutzer optische Änderungen prüfen.
- Bei „nur fragen, nichts ausführen“ oder „eine frage“ wirklich nichts ändern, nur antworten und Umsetzung anbieten.
- In dieser Datei (und anderen .md) **keine Django-Template-Syntax** mit geschweiften Klammern schreiben
  (doppelte geschweifte Klammern oder Klammer+Prozent): GitHub Pages/Jekyll liest das als Liquid und bricht ab
  (z. B. ein `if` ohne `endif`). Stattdessen umschreiben, etwa „Template-Variable `static_version`“.

---

## 28.12.2026 – Hintergrundfarbe mit automatisch lesbarer Schrift
- `core/static/js/noteboard.js`: `HIGHLIGHT_COLORS` jetzt 7 helle (obere Reihe) + 7 dunkle (untere Reihe; vorher
  Grau/Dunkelrot/… ersetzt). Neu `applyHighlight` + `colorHighlighted`: nach `hiliteColor` bekommen genau die
  Spans mit dieser Hintergrundfarbe die lesbare Schrift (`VZ.readableOn`: hell -> #1d1d24, dunkel -> weiß).
  `clearBackground` nimmt diese Auto-Schriftfarbe beim Entfernen mit weg (nur wenn sie genau zur Farbe passt;
  selbst gewählte Textfarben bleiben).
- `core/static/js/notizen_base.js`: `readableOn` versteht jetzt auch `rgb(...)`.
- Schon markierter Text bleibt unverändert (Nutzer könnte ihn später einmalig anpassen lassen).
- Im Browser (Noteboard-Demo) geprüft: hell, dunkel, Entfernen. 47 Tests grün.

## 28.12.2026 – Fundstellen in der Ordner-Suche + Sprung zur Stelle
- `core/static/js/notizen_base.js`: neu `VZ.textBlocks(root)` (Text der Reihe nach, Absätze, Textknoten) und
  `VZ.findAll(text, query)` – beide Seiten zählen Treffer damit gleich.
- `core/static/js/ordner.js`: Bei Suche „Alles“ / „Text im Inhalt“ steht unter jedem Treffer „N Fundstellen
  anzeigen“ (aufklappbar, erst 5, dann „weitere anzeigen“). Jede Fundstelle = Absatz mit hervorgehobenem Wort
  (lange Absätze als Ausschnitt), Hinweis Notizblatt/Textfeld/Form bei Board-Elementen. Klick öffnet
  `?note=<id>&finde=<Wort>&stelle=<n>` (n-ter Treffer im Dokument) bzw. `&feld=<k>` (k-tes Element mit Wort).
  `renderNoteTable` hat dafür den optionalen Parameter `afterRow`.
- `core/static/js/noteboard.js`: `showFindFromUrl` (nach `loadInitialState`) markiert alle Treffer mit der CSS
  Highlight API (`find_noteboard`, gesuchter: `find_active_noteboard`), scrollt hin (nicht im Infinity Board),
  entfernt die Parameter aus der URL. Markierung weg beim Schreiben oder Esc.
- `core/static/css/style.css`: Klassen `hits_*_ordner` / `hit_*_ordner` und die beiden `::highlight`-Regeln.
- Suche bleibt wie bisher Teilwort-Suche ohne Groß/klein. Geprüft in Ordner-Demo und Noteboard-Demo; 47 Tests grün.
  Offen: Nutzer prüft mit echten Notizen (Sprung in echte Notiz nicht getestet, um nichts an der offenen Notiz
  zu verändern).

## 28.12.2026 – Einfügen in Notizen ohne fremde Schriftfarbe
- `core/static/js/noteboard.js` (`cleanPastedHtml` + Paste-Handler): Beim Einfügen in Notizen im Text und auf
  Notizblättern (Fenster `notepop_text_noteboard` oder Text in `.paper_sticky_base`) wird die mitgebrachte
  Schriftfarbe entfernt (`style color` und `<font color>`), der Text ist dann normal schwarz. Im Haupttext und
  in Text-/Formen-Elementen bleibt die Farbe wie bisher. Fett, kursiv, Größe und Listen bleiben überall.
- Nachbesserung (Nutzer: klappte mal, mal nicht – Text übernahm die Farbe an der Cursor-Stelle): In Notizen wird
  jetzt jedes Einfügen selbst gemacht, auch reiner Text. Der eingefügte Inhalt bekommt ausdrücklich die
  Standardfarbe der Notiz (berechnete Farbe des Eingabefelds, #1d1d24): Blöcke direkt, Text dazwischen in einem
  `span` (`withColor`, `PASTE_BLOCKS`, `escapeText`). Tippen nach farbigem Text färbt weiterhin wie gewohnt.
- Eigentliche Ursache beim Gemini-Text (im Browser nachgestellt): Gemini schickt keine Farbe, aber Absätze als
  `<p>`, und die globale Regel `p` in `style.css` setzt die helle Schrift des dunklen Designs. Neu in
  `core/static/css/style.css`: `.paper_sticky_base p` erbt die Farbe (schwarz). Wirkt auch auf schon
  gespeicherte Notizen.
- Idee besprochen, NICHT gemacht (Nutzer: „lassen wir das erstmal sein“): Knopf „Überall anhängen“ – Notiz im
  Text automatisch an jedes exakt gleiche Wort (ganzes Wort, Groß/klein genau) im Dokument hängen.
- 47 Tests grün, JS-Syntax geprüft. Offen: Nutzer prüft im Browser.

## 24.12.2026 – Jekyll-Fehler in PROTOKOLL.md
- `PROTOKOLL.md`: zwei Stellen mit Django-Template-Syntax umformuliert (Cache-Busting-Regel und Eintrag
  „Werkzeuge im Noteboard“). Das offene `if infinity`-Tag hat Jekyll/Liquid abbrechen lassen. Regel oben ergänzt.
- Offen: nichts.

## STAND ZUR ÜBERGABE (21.12.2026)

- Alles vom 21.12. (großer Plan Etappe 1–5 + die Einträge darüber) ist **noch nicht committet** → vor dem
  Rechnerwechsel `sicher.sh` / `sicher.bat`. Neue Dateien dabei: `core/migrations/0006_notiz_art.py` (auf dem anderen
  Rechner macht `start` das `migrate`), `core/templates/partials/board_toolbar_noteboard.html`.
- 47 Tests grün. Alles nur mit jsdom geprüft – der Nutzer prüft im Browser (bisher bestätigt: Etappe 1–4).
- Bewusst NICHT gemacht (Nutzer: „lassen wir das sein“): Text aus Bildern lesen (OCR) und Lupe für Bilder.

## 22.12.2026 – Großansicht für Bilder

Dateien: `core/static/js/noteboard.js`, `core/static/css/style.css`, `core/templates/noteboard.html`
(47 Tests grün, in Chrome auf der Demo-Seite geprüft, nicht committet).

- Problem (Nutzer, Bildschirmfoto): eingefügte Bildschirmfotos mit Text sind im Board nicht lesbar (werden auf
  max. 1024×768 bzw. Infinity 1280×720 verkleinert und als WebP gespeichert). Besprochen: 1) höhere Auflösung speichern,
  2) Großansicht, 3) knapper zuschneiden, 4) als echte Zettel. **Nutzer wollte nur 2) Großansicht.**
- `#bigimg_noteboard` (Ende von `noteboard.html`): Noteboard = Klick (ohne Ziehen) aufs Bild, Infinity Board =
  Doppelklick (dort wird viel verschoben). Bild so groß wie der Bildschirm erlaubt (auch hochskaliert, max. 4×),
  Klick aufs Bild = doppelt so groß zum Scrollen (angeklickte Stelle in die Mitte), Esc/Klick daneben/× = schließen.
  Tasten gehen in der Großansicht nicht ans Board (Entf löscht das Bild nicht). Auswahl bleibt danach.
- Funktionen `showBigImage`, `sizeBigImage`, `hideBigImage`. Infinity-Doppelklick nicht im Browser geprüft.
- Offen/Idee: höhere Auflösung beim Einfügen (Punkt 1) – alte Bilder bleiben unscharf, wenn man sie nicht neu einfügt.
- **Umgebaut (Nutzer):** Klick aufs Bild wählt es nur aus (Griffe für die Größe + Leiste wie bisher). In der Leiste neue
  Lupe `#el_zoom_noteboard` (`data-action="zoom"`, nur bei genau einem Bild) → Großansicht. Doppelklick aufs Bild öffnet
  sie auch (Noteboard + Infinity). Großansicht ohne 4×-Grenze, immer ans Fenster angepasst. Hinweis in der
  Datei `templates/partials/board_toolbar_noteboard.html`. Im Browser (Demo) geprüft: Klick = Auswahl, Lupe/Doppelklick = Großansicht.

## 22.12.2026 – Zettel-Fenster: Größe selbst ziehen

Dateien: `core/static/js/noteboard.js`, `core/static/css/style.css`, `core/templates/partials/board_toolbar_noteboard.html`,
`core/api.py`, `core/tests.py` (47 Tests grün, im Browser auf der Demo-Seite geprüft, nicht committet).

- Wunsch: das große (geöffnete) Fenster eines Notizblatts in der Größe anpassen; die kleinen Blätter bleiben fest.
- Griff `#notepop_grip_noteboard` auf der umgeknickten Ecke: Ziehen = Breite des Fensters + Höhe des Textbereichs
  (links oben bleibt stehen, min. 240×60, max. bis zum Board-Rand), Doppelklick = Standardgröße (400px, Höhe automatisch).
- Gespeichert pro Blatt: Notizblatt `pw`/`ph` im Element (Server `_element` lässt sie nur bei `mini` zu, 240–4000 / 60–6000),
  Notiz im Text `data-pw`/`data-ph` am `<mark>`. Funktionen `popSize`, `applyPopSize`, `storePopSize`.
- Knopfleiste darunter bricht bei schmalem Fenster um (`flex-wrap`).
- Nachbesserung (Nutzer: dezent zeigen, dass man dort ziehen kann): zwei feine Rillen auf der umgeknickten Ecke
  (Verlauf im Griff, `opacity` 0.45, beim Überfahren 0.9), Griff = 22px wie die Ecke.

## 22.12.2026 – Notizblatt: Werkzeuge unten im Zettel-Fenster (wie bei Notizen im Text)

Dateien: `core/static/js/noteboard.js`, `core/static/css/style.css`, `core/templates/partials/board_toolbar_noteboard.html`
(47 Tests grün, im Browser mit Claude in Chrome geprüft, nicht committet).

- Wunsch (Nutzer, mit Bildschirmfotos): beim offenen Notizblatt stand die Leiste oben, bei der Notiz im Text unten → einheitlich unten.
- Zettel-Fenster zeigt jetzt für beide: Farben, Entfernen, Bearbeiten/Fertig; beim Notizblatt zusätzlich Duplizieren
  (`#notepop_dup_noteboard`, bei Notiz im Text per CSS aus). Entfernen beim Notizblatt = löschen.
- `updateToolbar`: ist das Fenster des (einzeln ausgewählten) Notizblatts angeheftet (`popPinned`), bleibt
  `#el_toolbar_noteboard` aus; `openPop`/`hidePop`/Klick ins Fenster rufen `updateToolbar`. Fenster zu → Leiste wieder da.
- Bewusst weggelassen im Fenster: eigene Farbe (Pipette), Nach vorne/hinten (bei Blättern in einer Zeile unwichtig) –
  gibt es weiter über die Leiste, wenn das Fenster zu ist.
- Nachbesserung (Nutzer: Größe anpassen): Knopfleiste war mit Duplizieren breiter als der Zettel →
  `.notepop_noteboard` 360 → 400px (`max-width: calc(100vw - 16px)`), Zettel und Leiste jetzt gleich breit (im Browser gemessen).

## 22.12.2026 – Notizblätter auch zwischen Listenpunkten ablegen

Datei: `core/static/js/noteboard.js` (47 Tests grün, nicht committet).

- Problem (Nutzer, mit Bildschirmfoto): Zwischen zwei Punkten einer Aufzählung ließ sich kein Notizblatt ablegen.
  `insertRowAt` kannte nur Lücken auf oberster Ebene, eine ganze `<ul>/<ol>` war ein Block → das Blatt sprang je nach
  Mitte der Liste über oder unter die ganze Liste („landet ganz woanders“).
- Neu `gapAt(parent, y)` (rekursiv, auch verschachtelte Listen): über dem 1. Punkt = vor der Liste, unter dem letzten
  = nach der Liste, dazwischen = Zeile ans Ende des oberen `<li>` (Liste und Nummerierung bleiben). Leerer Absatz
  zum Weiterschreiben nur noch, wenn die Zeile auf oberster Ebene ganz unten steht.
- `placeInRow`: Zeile in einem `<li>` → x mindestens an deren linker Kante (nicht über dem Aufzählungspunkt).
- Tabellen bewusst nicht (Zeile in Tabellenzelle wäre unübersichtlich).
- **Nachbesserung (Nutzer: „klappt nicht“, Zettel landete ganz oben unter „Teil 1“):** Notiz 59 (LPIC-Text, eingefügt)
  steckt ab „Teil 1“ komplett in EINEM `<div>`, jeder Listenpunkt ist eine eigene `<ul>` mit `<div><br></div>`
  dazwischen. `gapAt` geht jetzt auch in umschließende Blöcke hinein (`isWrapper`: div/section/article/blockquote …
  mit Block-Kindern, nicht Zeilen-Platzhalter, Tabellen bleiben ein Block). Leerer Absatz zum Weiterschreiben, wenn
  die Zeile am Dokumentende steht – auch in einem Wrapper (dann im Wrapper).
- Geprüft mit jsdom + nachgebautem Layout (Skript nur im Scratchpad) am echten HTML von Notiz 59 und an
  einfachen/verschachtelten Listen und Wrapper-Ende. **Offen:** im Browser prüfen (Enter/Entf direkt vor der Zeile
  im Listenpunkt, verschachtelte Listen).

## 21.12.2026 – Notiz bleibt nach dem Speichern im Fenster, Nachfrage bei ungespeicherter Notiz

Dateien: `core/static/js/noteboard.js`, `core/templates/noteboard.html`, `core/templates/datenschutz.html` (47 Tests grün).

- Sitzungsspeicher `last` = Notiz, die im Fenster ist – bleibt jetzt auch nach dem Speichern (`setOpen(key)`,
  `clearDraft` löscht `last` nicht mehr). Navbar → Noteboard/Infinity Board zeigt sie wieder, bis der Tab zu ist,
  eine andere geladen oder „Neu“ gewählt wird (`startEmpty`).
- Neues Fenster `#unsaved_modal_noteboard` (Weiter bearbeiten / Verwerfen / Speichern), Funktion `askUnsaved(next)`:
  bei „Neue Notiz“, geteilter Notiz und beim Öffnen einer anderen Notiz (`?note=`/`?ordner=`), wenn die bisherige
  ungespeichert ist – die alte wird dabei im Board gezeigt. Speichern klappt nicht (z. B. kein Thema) → sie bleibt.
  `loadInitialState` neu aufgeteilt (`showOpen`, `loadTarget`).
- Datenschutz: Text zu noteboard_draft/infinity_draft ergänzt (merkt sich auch die geöffnete Notiz).
- Fenster war zu schmal für drei Knöpfe (Laufleiste) → `.unsaved_card_noteboard` max. 580 px.
- Mit jsdom geprüft (speichern → Navbar zurück, andere Notiz öffnen → verwerfen, Neu → speichern, ohne Thema).
- **Offen:** im Browser prüfen.

## 21.12.2026 – Etappe 5: Ordner „Infinity Board“, Demos, Preis- und Startseite (großer Plan fertig)

Dateien: `core/api.py`, `core/demo.py`, `core/views.py`, `core/urls.py`, `core/static/js/ordner.js`,
`core/static/js/notizen_base.js`, `core/static/js/noteboard.js`, `core/static/js/tools.js`, `core/templates/tools.html`,
`core/templates/preis.html`, `core/templates/index.html`, `core/templates/noteboard.html`, `core/static/css/style.css`,
`core/tests.py` (47 Tests grün, keine Migration).

- **Fester Ordner „Infinity Board“:** wie das Archiv (`ordner = None`), welcher feste Ordner gilt, entscheidet die Art
  (`api.fester_ordner(art)`, `INFINITY_ORDNER` in `FESTE_ORDNER` → kein eigener Ordner mit dem Namen). Speichern mit
  „Archiv“ oder „Infinity Board“ als Ziel landet je nach Art im richtigen festen Ordner; eigene Ordner gehen für beide.
  Ordner-Seite: dritte feste Kachel (Symbol ∞), Jahr → Monat → Boards (`isDated`, `countLabel`), „Neues Board“-Knopf,
  Ordner löschen verschiebt Boards zurück nach „Infinity Board“. `VZ.INFINITY_FOLDER`; Boards haben in jeder
  Notizliste ein ∞ vor dem Thema (`.note_art_base`). Im Board ist der Standard-Ordner „Infinity Board“.
- **Demos (Tools-Seite):** fünfter Reiter „Infinity Board“ (`tools/infinity-demo/`, `views.infinity_demo_view`,
  Raster `.tabs_tools` jetzt 5 Spalten). `DEMO_STATE` aufgeteilt: `DEMO_NOTEBOARD` (neue kleine Notizblätter + Bild in
  Zeilen, farbige formatierte Notiz im Text) und `DEMO_INFINITY` (Zettel, Textfeld, Formen mit Pfeil dazwischen,
  Bild, Elemente links vom Start). Ordner-Demo (`core/demo.py`) hat zwei Beispiel-Boards (NOTIZEN-Tupel mit Art).
- **Preis:** 7. Funktion „Infinity Board“ → 2 × 4, letztes Feld leer; Noteboard-Text angepasst.
- **Startseite:** Kacheln 2 × 2 (`.tiles_index`), neue Kachel „Infinity Board“ mit nachgezeichneter Vorschau
  (`shot_infinity_index`, `inf_*_index`); Noteboard-Vorschau zeigt jetzt Zettel + Bild in einer Reihe im Text und ein
  umrahmtes Wort (`row_*_index`, `bar_mark_index`). Vorschau-Höhe 170 px. Test erwartet 4 Kacheln.
- Datenschutz geprüft: nichts Neues (Boards in Abschnitt 4, Entwurf-Schlüssel in 6; Demos speichern nichts).
- Mit jsdom geprüft: beide Demos (keine Serveranfrage, kein Sitzungsspeicher), Ordner-Demo (Jahr/Monat/Boards).
- **Offen:** im Browser prüfen – v. a. Startseiten-Vorschauen, 5 Reiter auf der Tools-Seite (Textlänge), Demos.

## 21.12.2026 – Etappe 4: Notizen im Text im Zettel-Look

Dateien: `core/static/js/noteboard.js`, `core/static/js/notizen_base.js`, `core/templates/partials/board_toolbar_noteboard.html`,
`core/static/css/style.css` (46 Tests grün, Server unverändert).

- **Ein Fenster für beides:** `#notepop_noteboard` zeigt ein kleines Notizblatt (`popData`) ODER eine Notiz im Text
  (`popMark`). `showStickyPop` / `showMarkPop` / `hidePop` (alter Name `hideStickyPop` = `hidePop`), `writePop()`
  übernimmt den Text. Bei Notizen im Text zusätzlich Farbauswahl (STICKY_COLORS) und „Entfernen“ (Klasse
  `notepop_mark_noteboard`). Altes Fenster `textnote_panel_noteboard` samt CSS (71 Zeilen) entfernt.
- **Format:** `<mark class="textnote_base" data-note="HTML" data-html="1" style="--note_color: #…">`. Alte Notizen
  (nur Text, ohne data-html) gehen weiter: `VZ.noteHtml(mark)` (formatiert bzw. Text mit Zeilenumbrüchen) und
  `VZ.notePlain(mark)` (reiner Text für Vorschau-Tooltip und PDF-Fußnoten) in `notizen_base.js`.
  Rahmen/Hintergrund des Worts in der Notizfarbe (`.textnote_base` mit `var(--note_color)` + `color-mix`).
- Ablauf: Text markieren → Sprechblase → Wort wird sofort umrahmt, Fenster öffnet sich zum Schreiben (Farbe = zuletzt
  gewählte, Standard gelb). Bleibt die Notiz leer (Esc/Fertig/Klick daneben), wird sie wieder entfernt.
  Überfahren = Vorschau, Klick = offen halten, „Bearbeiten“, Strg+Enter/„Fertig“. Rechte Leiste formatiert darin.
  In einer Notiz (Zettel-Fenster) geht keine weitere Notiz im Text (Hinweis).
- Mit jsdom geprüft (anlegen, Formatierung, Farbe, alte Notiz, leere Notiz, Entfernen) – keine Fehler.
- **Offen:** im Browser prüfen (Fenster unter dem Wort, Farben). Etappe 5 (Ordner „Infinity Board“, Demo, Preis,
  Startseite).

## 21.12.2026 – Etappe 3: Noteboard umgebaut (kleine Notizblätter, Zeilen im Text)

Dateien: `core/static/js/noteboard.js`, `core/static/js/notizen_base.js` (Vorschau), `core/templates/noteboard.html`,
`core/templates/partials/board_toolbar_noteboard.html` (Zettel-Fenster), `core/static/css/style.css`, `core/api.py`,
`core/tests.py` (46 Tests grün, Server-Migration nicht nötig – alles im board-JSON).

- **Werkzeuge im Noteboard:** Mehrfachauswahl, Textfeld, Formen nur noch im Template-Zweig `if infinity`; Shift/Strg+Klick,
  Tasten M/T nur im Infinity Board. Alte Textfelder/Formen/große Zettel bleiben bearbeitbar (Doppelklick, Leiste).
- **Kleine Notizblätter** (`mini: true`, nur Noteboard, Infinity unverändert): 100×90 (`MINI_SIZE`), leicht schief,
  keine Griffe, mittig „Notiz“ (`.mini_label_base`, auch in der Ordner-Vorschau, dort Inhalt als Tooltip).
  `hasText()` gilt NICHT für mini (Text wird im Zettel-Fenster bearbeitet, nicht im Element).
- **Zettel-Fenster** `#notepop_noteboard` (Papier-Look, Klebestreifen, Farbe = Zettelfarbe): Überfahren = Vorschau
  (formatiert), Klick ohne Ziehen = auswählen + Fenster bleibt offen mit „Bearbeiten“, Doppelklick/Enter/neuer Zettel
  = gleich bearbeiten, „Fertig“/Esc/Klick daneben schließt. Rechte Leiste formatiert im Fenster (`editableHost`,
  `afterFormat`, `restoreSelection` öffnet das Fenster, wenn ein mini-Zettel ausgewählt ist). Notizen im Text gehen
  dort auch (`syncNoteHost`). Funktionen: `showStickyPop`, `startPopEdit`, `stopPopEdit`, `hideStickyPop`.
- **Zeilen im Text:** `<div class="row_anchor_base" data-row="r…" contenteditable="false" style="height">` im Dokument.
  Neue Zettel und Bilder bekommen `data.row`. `layoutRow()` = Höhe (höchstes Element + 2×`ROW_PAD` 16px) + y aller
  Elemente der Zeile; `syncRows()` (bei jeder Textänderung über followText + nach dem Laden): leere/doppelte Zeilen
  weg, im Text gelöschte Zeile → neu an der Stelle des Elements (Element geht nie verloren). `placeInRow(data, y)`:
  Ablegen über einer Zeile = in diese Zeile, sonst neue Zeile in der Lücke zwischen Absätzen (`insertRowAt`, darunter
  immer ein leerer Absatz zum Weiterschreiben). Ziehen geht frei, beim Loslassen rastet es ein. Kopieren = daneben in
  dieselbe Zeile. Pfeiltasten nur seitlich. Beim Einfügen von Text werden mitkopierte Zeilen entfernt.
- **Bilder im Noteboard:** max. 1024×768 (Infinity bleibt 1280×720), Zeile; Knopf/Strg+V = unter dem Absatz mit dem
  Cursor (sonst am Ende), Drag&Drop = an der Stelle. Nur Ecken (kein Drehen), kleiner ziehen frei, größer max.
  1024×768 und Textbreite.
- Server `_element`: behält `mini` (nur sticky, nur `True`) und `row` (sticky/image, `^r[0-9a-z]{1,24}$`).
- Mit jsdom geprüft (Zettel setzen, Zeile, Fenster, Vorschau, Kopieren, Löschen, Speichern) – keine Fehler.
- **Offen:** Im Browser prüfen (Lage der Zeilen, Ablegen zwischen Absätzen, Fenster-Position). Demo-Inhalt des
  Noteboards (DEMO_STATE) zeigt noch alte Elemente → Etappe 5. Notizen im Text im Zettel-Look → Etappe 4.

## 21.12.2026 – Etappe 2: Infinity Board

Dateien: `core/static/js/noteboard.js`, `core/templates/noteboard.html`, neu `core/templates/partials/board_toolbar_noteboard.html`,
`core/static/css/style.css` (neu Abschnitt „4g. Infinity Board“ + `.sidebar_group_noteboard`), `core/models.py`,
Migration `0006_notiz_art` (angewendet → db.sqlite3 geändert), `core/api.py`, `core/views.py`, `core/urls.py`,
`core/templates/base.html` (Navbar), `core/static/js/notizen_base.js`, `dashboard.js`, `einstellungen.js`, `base.js`,
`core/templates/partials/notiz_modals_base.html`, `datenschutz.html`, `core/tests.py` (45 Tests grün).

- **Kein eigenes Skript/Template:** `/infinity/` (`views.infinity_view`, Name `infinity`) rendert `noteboard.html` mit
  `infinity=True` → `data-mode="infinity"`. `noteboard.js` hat `INFINITY`/`MODE`/`NOUN`. So gibt es den Element-Code nur
  einmal. In Etappe 3 gelten Noteboard-Änderungen (feste Zettel, Verankerung) nur für `!INFINITY`.
- Template im Infinity-Modus: Hand-Werkzeug (`data-tool="hand"`), Zoom-Leiste unten rechts (`zoom_infinity`), Dokument
  `hidden_base` + nicht bearbeitbar, Notiz-im-Text-Knopf und Word/Tabelle (`sidebar_group_noteboard`, `display: contents`)
  ausgeblendet. Element-Leiste + Notizfenster als Partial: Noteboard im Board, Infinity über der Fläche (zoomt nicht mit).
- Fläche: `view = {x, y, zoom}` → `applyView()` setzt `transform` am Board + Punktraster auf `.canvas_infinity`.
  `boardPoint()`/`rectToBoard()` rechnen Zoom heraus; `updateToolbar`/`placeNotePanel` rechnen relativ zum Eltern-Element.
  Keine Ränder (negative x/y erlaubt), `updateBoardSize`/`autoScroll` tun nichts.
  Bedienung: Mausrad-Rasten = Zoom an der Maus, Strg+Rad/Touchpad-Zoom = Zoom, Touchpad-Wischen = verschieben,
  Shift+Rad = seitlich, Leertaste/mittlere/rechte Maustaste/Hand (H) = ziehen, Ziehen auf freier Fläche = Auswahlrahmen,
  Tasten + − 0 (100 %) 1 (alles anzeigen). Zoom 10–400 %.
- Speichern: `Notiz.art` / `GeteilteNotiz.art` ('noteboard' | 'infinity'), wird nur beim Anlegen gesetzt. Infinity speichert
  `board.view` (Ausschnitt). Laden ohne Ausschnitt → „alles anzeigen“. Entwurf eigener Sitzungsspeicher
  `STORAGE.infinityDraft` = `infinity_draft` (Datenschutz ergänzt).
- Öffnen: `VZ.noteUrl(note)` (notizen_base.js) wählt die Seite nach `art` (Ordner-Vorschau „Bearbeiten“, Dashboard).
  Falsche Seite (`?note=` / `?geteilt=`) leitet um (`openOnOwnPage`). Vorschau eines Boards rückt Elemente nach links oben.
- Mit jsdom (Scratchpad) durchgespielt: keine Fehler, Zettel bei negativen Koordinaten, Zoom, Verschieben, Rahmen, Speichern.
- **Offen / später:** Boards landen beim Speichern noch im Archiv (fester Ordner „Infinity Board“ = Etappe 5), Ordner
  zeigt noch kein eigenes Symbol, Demo + Preis + Startseite = Etappe 5. Noteboard hat noch Mehrfachauswahl/Textfeld/Formen
  (fällt in Etappe 3 weg). Optik und Bedienung im Browser prüfen (kein Browser hier).

## 21.12.2026 – GROSSER PLAN (vom Nutzer so entschieden, alle 5 Etappen erledigt) + Etappe 1: Entwürfe pro Notiz in der Sitzung

**Gesamtplan (Etappen, nach jeder prüft der Nutzer im Browser):**
1. ✅ Entwurf-Fehler (siehe unten).
2. ✅ Neue Seite **Infinity Board** (Navbar neben Noteboard, wie miro.com: unendliche Fläche, Verschieben, Zoomen,
   Punktraster). Werkzeuge dort: Mehrfachauswahl, Notizblatt, Textfeld, Formen (+ Pfeile), Bild. Aufbau/Stil wie
   Noteboard. (Umgesetzt OHNE eigene Datei: `noteboard.js`/`noteboard.html` bedienen beide Seiten über
   `data-mode="infinity"` bzw. `INFINITY`/`MODE` – siehe Eintrag Etappe 2.) Speichern: `Notiz` bekommt Feld
   „Art“ (noteboard/infinity); gleiche Regeln wie Noteboard (Datum, Thema, Tags, Ordner, Teilen, Entwurf pro Board).
3. ✅ **Noteboard umbauen:** Mehrfachauswahl, Textfeld, Formen fallen weg; Bild bleibt. NEUE Zettel: feste kleine Größe
   (wie Screenshot, ca. 100×90, mittig „Notiz“), leichte Schräglage bleibt. NEUE Zettel und Bilder werden im Text
   verankert: unsichtbarer Platzhalter-Block im Dokument reserviert die Höhe (Text rückt nach unten), mehrere
   nebeneinander in einer Zeile, Ablegen = neue Zeile zwischen Absätzen bzw. in vorhandene Zeile. Bilder max.
   1024×768, kleiner ziehen erlaubt. Hover = große Vorschau (formatiert), Klick = auswählen + Vorschau bleibt offen mit
   Knopf „Bearbeiten“ (Fenster im Zettel-Look). Farbe, Ebene, Löschen, Kopieren bleiben.
   **Alte Notizen/Elemente bleiben exakt wie sie sind** (alte Textfelder, Formen, große freie Zettel) – Nutzer baut
   sie selbst um. Neue Regeln nur für neue Elemente.
4. ✅ **Notizen im Text** sehen aus wie Notizblätter: Zettel-Look, Formatierung (fett, Listen …) und Farbauswahl.
   Markiertes Wort = Ankerstelle, Rahmen in Notizfarbe. PDF-Liste weiter „Wort: Notiz“ als reiner Text.
5. ✅ Dritter fester Ordner **„Infinity Board“** (gleiche Regeln wie Noteboard/Archiv), Demo auf der Tools-Seite
   (neues Noteboard + Infinity Board, als iframe wie Ordner/Kalender), Preis-Seite 2×4-Raster (7 Funktionen, letztes
   Feld leer), Startseite Kacheln 2×2 mit Infinity Board, Datenschutz anpassen.

**Etappe 1 erledigt – Entwürfe gingen verloren.** Ursache: nur EIN Entwurf-Platz im localStorage, an genau eine
Notiz gebunden. Entwurf einer neuen Notiz wurde überschrieben, sobald man eine andere Notiz öffnete und tippte;
Entwurf zu Notiz X wurde beim Öffnen über die Navbar ignoriert und beim ersten Tippen überschrieben.
- **Nutzerwunsch:** Entwurf soll nur während der Sitzung halten (kurz ins Kanban/Kalender wechseln und zurück),
  ohne Rückfrage. Tab/Browser schließen ohne Speichern = weg, das ist ok. (Erster Versuch mit Server-Entwürfen +
  Fenster „Wiederherstellen/Verwerfen“ war zu viel → komplett zurückgebaut, Migration 0006 rückgängig gemacht und
  gelöscht. NICHT wieder einbauen.)
- Jetzt in `core/static/js/noteboard.js`: `sessionStorage[STORAGE.noteDraft]` = `{ last, drafts: { "<id>"|"neu": … } }`
  (`readDrafts`/`writeDrafts`, `saveDraft`, `clearDraft(key)`). Ein Entwurf pro Notiz, überschreiben sich nicht.
  `loadInitialState()`: `?note=X` mit Entwurf → Entwurf still wiederhergestellt (Toast). Ohne Parameter (Navbar) →
  zurück zur zuletzt bearbeiteten Notiz (`last`, URL bekommt `?note=`) bzw. zur angefangenen neuen Notiz.
  Speichern löscht den Entwurf (auch „neu“, wenn daraus eine Notiz wurde). „Neue Notiz“ verwirft auch einen alten
  „neu“-Entwurf. Alter localStorage-Entwurf wird einmal übernommen und dort gelöscht.
- ~~Gespeicherte (unveränderte) Notiz + Navbar → leeres Board.~~ **Geändert** (siehe Eintrag „Notiz bleibt nach dem
  Speichern im Fenster“): die Notiz bleibt im Fenster, beim Laden einer anderen wird bei Ungespeichertem gefragt.
- Auch angepasst: Kommentar in `base.js`, Tooltip in `noteboard.html`, `datenschutz.html` (noteboard_draft jetzt
  Sitzungsspeicher). 43 Tests grün. Offen: im Browser prüfen.

## 21.12.2026 – Nur Frage, nichts geändert: Elemente verrutschen manchmal nach dem Neuladen

- Ursache: Elemente werden mit fester Pixel-Höhe (`y`) gespeichert, die Verankerung am Absatz (`anchors`) nicht.
  Beim Laden bricht der Text nach der **aktuellen** Fensterbreite um (`viewWidth()`); `board.width` wird zwar
  gespeichert, aber beim Laden nie benutzt. Anderes Fenster/Gerät/Zoom/Seitenleiste → Absätze stehen woanders,
  Elemente bleiben auf altem `y`. `anchorWhenTextReady()` → `anchorAll()` hängt sie dann an den falschen Absatz,
  beim nächsten Speichern ist die falsche Lage fest.
- Mögliche Lösungen (nicht umgesetzt, Nutzer fragen): a) Anker mitspeichern (Absatz-Nummer + Abstand) und beim Laden
  daran ausrichten, b) gespeicherte Breite beim Laden zum Umrechnen nutzen, c) Dokument feste Breite geben.
- Nachfrage „beste Lösung“: feste Seitenbreite je Notiz (gespeichertes `board.width`) + per CSS `zoom` aufs Fenster
  skalieren + eigene Schriftdatei (jetzt `system-ui` = Windows Segoe UI vs. Linux andere Schrift → anderer Umbruch!)
  + Absatz-Anker als Absicherung. Nicht umgesetzt, Nutzer entscheidet.
- Nachfrage „Ankerpunkt wie ein Wort“ (Klebestreifen sitzt an einem Wort): machbar über unsichtbaren Marker im Text
  (ähnlich `textnote_base`), Element-Höhe folgt der Zeile des Markers. Empfehlung: nur senkrecht folgen. Nicht umgesetzt.
- Nachfrage „Notiz als kleines Icon im Text“ (wie Notiz im Text, nur ohne markiertes Wort): machbar, verrutscht nie.
  Achtung: Notizen im Text sind bisher nur reiner Text (`data-note`, `textContent`, Textarea) – Zettel haben Formatierung
  (Fett, Listen, Code, Farbe). PDF-Liste (`notizen_base.js`) zeigt „Wort“: Notiz – für Icon anpassen. Nicht umgesetzt.

## 21.12.2026 – Beim Einfügen keine Hintergrundfarbe mehr

Datei: `core/static/js/noteboard.js` (43 Tests grün).

- `cleanPastedHtml()`: `PASTE_DROP_STYLES` enthält jetzt auch `background` und `background-color`, zusätzlich wird
  das Attribut `bgcolor` entfernt. Gilt für Dokument und Textfelder. Schriftfarbe, Fett usw. bleiben.
- Reiner Text (ohne HTML in der Zwischenablage) war ohnehin nicht betroffen.
- Offen: im Browser prüfen lassen (kein Browser hier).

## 19.12.2026 – Notiz im Text jetzt auch in Notizblatt und Textfeld

Dateien: `core/static/js/noteboard.js`, `core/static/js/notizen_base.js` (43 Tests grün, Server unverändert).

- Vorher ging „Notiz an markierten Text hängen“ nur im Dokument (`startTextNote()` prüfte `editableHost(...) === doc`).
- Jetzt: `startTextNote()` nimmt jeden bearbeitbaren Bereich (Dokument oder `.el_text_noteboard` im Bearbeiten-Modus).
  Neues `syncNoteHost(host)` übernimmt nach Anhängen/Ändern/Entfernen den Text ins Element (`data.html`, `autoGrow`).
- Anzeigen: Überfahren/Klick-Handler hängen an `doc` **und** `layer`. Element nicht im Bearbeiten-Modus: Klick ohne
  Ziehen auf die Notiz öffnet sie (`gesture.mark` in `onElementPointerDown`, Auswertung in `onPointerUp`).
- Vorschau (`notizen_base.js`): Tooltip-Titel jetzt für Notizen im ganzen Canvas, auch in Elementen.
- Offen: im Browser prüfen lassen (kein Browser hier). PDF-Druck zeigt Elemente generell nicht, also auch nicht deren Notizen.

## 18.12.2026 – Nur Frage, nichts geändert: Board wird beim Höherziehen von Zetteln breiter

- Ursache gefunden, aber **bewusst nicht behoben** (Nutzer: „erstmal so lassen“): `updateBoardSize()` in
  `core/static/js/noteboard.js` rechnet den rechten Rand mit `x + Math.max(w, h)`. Hohe Zettel zählen dadurch als breit,
  das Board bekommt `minWidth` und eine waagerechte Scrollleiste, obwohl rechts nichts liegt.
- Offen / mögliche Lösung: Ausdehnung über den Drehwinkel berechnen (w·|cos| + h·|sin| um den Mittelpunkt).
- Zweite Frage: Kopierte Tabellen (z. B. aus Google) verschieben/skalieren? Geht nicht frei: Es gibt keinen Paste-Handler,
  die Tabelle landet mit Google-Formatierung im Textfluss. Ausweg: in ein Textfeld einfügen (dort fehlt aber das
  Tabellen-CSS, das gilt nur für `.document_noteboard`). Ideen (vom Nutzer **vorerst zurückgestellt**):
  1) beim Einfügen Formatierung bereinigen, 2) Tabellen-CSS auch für Textfelder, 3) eigener Element-Typ „Tabelle“.

## 17.12.2026 – Noteboard: Verrutschen beim Laden, Rand für Textfelder, Mehrfach-Bearbeiten, Hintergrund entfernen

Dateien: `core/static/js/noteboard.js`, `core/static/js/notizen_base.js`, `core/static/css/style.css`,
`core/templates/noteboard.html`, `core/api.py`, `core/tests.py` (28 Tests grün).

- **Verrutschen beim Laden behoben:** `addElement(partial, restore)` – beim Laden (`applyState`) bleiben x/y genau wie
  gespeichert. Vorher wurde jedes Element in die aktuelle Fensterbreite geschoben → in schmaleren Fenstern
  (Notebook, Seitenleiste, Zoom) rutschten Blätter nach links. Neue Elemente werden weiterhin eingepasst.
- **Rand für Textfelder:** neues Feld `border` (Hex-Farbe, fehlt = kein Rand), nur `type: "text"`. Knopf „Rand“ in der
  Element-Leiste (`el_border_wrap_noteboard`, `pop_border_noteboard`), gemeinsame Klasse `frame_text_base`
  (3px, Radius 8px wie das Rechteck), Vorschau/PDF zeigt ihn auch. Server prüft das Feld, Test `test_textfeld_rand`.
- **Mehrere Elemente auf einmal bearbeiten:** Element-Leiste wirkt auf alle ausgewählten (`selectedList`,
  `colorTargets`, `fillTargets`, `borderTargets`; `setElementColor/Fill/Border(list, …)`). Aktive Farbe wird nur
  markiert, wenn alle sie teilen (`sharedValue`). Rechte Leiste (Fett, Schriftgröße, Schriftfarbe, Markieren,
  Unterstreichen, Listen, Ausrichtung) und Zeilenabstand gelten bei Mehrfachauswahl für den ganzen Text jedes
  Elements (`formatTargets`, `formatEach`).
- **Hintergrund entfernen (rechte Leiste → Markieren → Entfernen):** eigenes `removeHighlight`/`clearBackground`
  statt `hiliteColor transparent` (das legte nur eine durchsichtige Schicht darüber; Farbe an Absatz/äußerem span
  aus kopiertem Text schien durch → musste man 2× machen). Jetzt: Hintergrund an allen betroffenen Elementen weg,
  nicht markierter Text darin behält seine Farbe in eigenem span. Notizen im Text (`textnote_base`) bleiben.
  Mit jsdom (nur im Scratchpad) an Beispielen geprüft.
- Bewusst nicht gemacht (Nutzerwunsch): weitere Tastenkürzel; Entf-Taste bleibt wie sie ist.
- **Hinweis unten (Toast, alle Seiten):** `.toast_base` in `style.css` sieht jetzt aus wie `.button_neon_base`
  (schwarz, Farbverlauf-Rand, gleiche Schrift), nur etwas auffälliger (stärkerer Glow wie beim Hover, weiße Schrift).
  Statt des farbigen Balkens links zeigt ein leuchtender Punkt (`::before`, Variable `--toast_dot`) die Art an.
- Offen: alles vom Nutzer im Browser prüfen lassen.
- **Rechtliche Seiten (Footer):** `/impressum/`, `/haftungsausschluss/`, `/agb/` (`core/views.py`, `core/urls.py`,
  Templates `impressum.html`, `haftungsausschluss.html`, `agb.html`, Baustein `partials/anbieter_base.html`,
  CSS-Klassen `legal_*_base`, Footer-Links in `base.html`). Anbieter-Daten stehen EINMAL in
  `config/settings.py` → `ANBIETER` (Name, Straße, PLZ/Ort, E-Mail, Telefon optional, Stand). Leere Felder
  erscheinen orange als „[bitte eintragen …]“. Inhalt: Impressum nach § 5 DDG (ohne alten OS-Plattform-Link,
  die EU-Plattform ist seit 20.07.2025 abgeschaltet) + VSBG-Hinweis; Haftungsausschluss mit Nutzerinhalten nach
  DSA Art. 6/8; AGB passend zu vieazy (kostenlos, Konto, Teilen, Kündigung per Nachricht – es gibt noch keinen
  „Konto löschen“-Knopf). Tests: `RechtlichesTests` (30 Tests grün).
- **Datenschutzerklärung:** `/datenschutz/` (`datenschutz.html`, Footer-Link „Datenschutz“). Beschreibt genau, was
  vieazy tut: Server-Logs (Hoster + Löschfrist aus `ANBIETER['hosting']`/`['log_tage']`), Konto, Inhalte, Freunde/
  Teilen (Empfänger behält Kopie), nur technisch nötige Cookies/localStorage (sessionid, csrftoken, noteboard_draft,
  noteboard_spell → § 25 Abs. 2 Nr. 2 TDDDG, kein Banner), Wetter über Open-Meteo (Schweiz, Server EU + Nordamerika),
  Kontakt, Rechte, Widerspruch (Art. 21, abgesetzt). **Wenn neue Funktionen Daten an Dritte schicken oder neue
  Cookies/localStorage-Schlüssel dazukommen: diese Seite anpassen!**
- **Font Awesome lokal:** `core/static/vendor/fontawesome/` (6.5.1, css + webfonts + LICENSE) statt cdnjs/Cloudflare
  → keine IP-Weitergabe an Dritte beim Seitenaufruf. Einzige externe Verbindung ist jetzt Open-Meteo (Dashboard-Wetter,
  Städtesuche in den Einstellungen).
- **Registrierung:** Hinweis über „Konto erstellen“ auf AGB + Datenschutz (`legal_hint_login`) – nötig, damit die
  AGB überhaupt Vertragsbestandteil werden (§ 305 BGB).
- Tests: `RechtlichesTests` erweitert (32 Tests grün).
- **Offen / Fehler gefunden:** Das Kontaktformular (`views.kontakt`) verarbeitet POST nicht – Nachrichten gehen
  verloren, obwohl Impressum/AGB/Datenschutz darauf verweisen. Muss gebaut werden (Mailversand bzw. Speichern),
  bevor die Seite öffentlich geht. Ebenso: HTTPS beim Hosting, AV-Vertrag mit dem Hoster, `ANBIETER` ausfüllen.
  Optional: Wetter über den eigenen Server abrufen (dann sieht Open-Meteo keine Nutzer-IP mehr).
  Kein Ersatz für Rechtsberatung.
- **Neue Startseite** (`index.html`, neu `core/static/js/index.js`, CSS-Abschnitt „3a. Startseite“ komplett ersetzt):
  Karussell (4× Logo) entfernt. Jetzt: **Hero** links Überschrift + „Kostenlos starten“ (→ registrieren) +
  „Ohne Anmeldung ausprobieren“ (→ Tools) + „Kostenlos · Keine Werbung · Kein Tracking“; rechts ein kleines Board,
  das sich einmal selbst aufbaut (3 Zettel fallen herein → Pfeil zeichnet sich, Ziel leuchtet grün → Textstelle wird
  markiert → Hinweis „Zieh die Zettel“). Zettel lassen sich ziehen, Pfeil geht mit. Zettel-Look geteilt mit dem
  Noteboard (`.note_index` in den NOTIZBLATT-Selektoren + `paper_sticky_base`). Einziger Dauer-Effekt: Leuchten hinter
  dem Board pulsiert langsam. **3 Kacheln** mit nachgezeichneten Vorschauen aus HTML/CSS (Noteboard, Kanban &
  Kalender, Ordner & Teilen), blenden beim Scrollen ein. **Über Vieazy** (alter Text) unten.
  Ohne JS alles sichtbar (versteckt nur unter `.js_index`), `prefers-reduced-motion` → keine Animation.
  Mit jsdom (Scratchpad) durchgespielt, Randfall „Zettel genau übereinander“ (NaN im Pfeil) behoben.
  Test `StartseiteTests` (33 Tests grün). Offen: im Browser ansehen lassen (Abstände, Wirkung).
- **Ordner-Demo (Tools-Seite) = echte Ordner-Seite:** statt des eigenen Nachbaus (Liste, kein Archiv mit Jahr/Monat)
  läuft jetzt `ordner.html` im Demo-Modus in einem iframe (`/tools/ordner-demo/`, `views.ordner_demo_view`,
  `@xframe_options_sameorigin`). Beispieldaten in neuer Datei `core/demo.py` (`ordner_demo_daten()`, gleiche Form wie
  `api.nutzerdaten`, Datumsangaben relativ zu heute, eine Notiz im Vorjahr). **Demo-Modus in `base.js`:** Daten mit
  `demo: true` → `VZ.DEMO`, `VZ.api` = `demoApi` (nichts geht an den Server, GET-Antworten aus `demo_antworten`),
  keine Übernahme alter Browserdaten. Im Demo-Modus: „Bearbeiten“ zeigt nur einen Hinweis (`notizen_base.js`),
  „Neue Notiz“-Knopf ausgeblendet (`ordner.js`). `ordner.html` ohne Navbar/Footer, Body-Klasse `body_demo_base`
  (ohne Mindestbreite). Alter Nachbau aus `tools.js`, `tools.html` und CSS entfernt. Mit jsdom durchgespielt:
  0 Server-Aufrufe. Tests `OrdnerDemoTests` (u. a. zeigt nie echte Daten, auch angemeldet) – 36 Tests grün.
  Gleiches Muster ginge später auch für Kanban und Kalender.
- **Feiertage im Kalender:** `kalender.js` berechnet gesetzliche Feiertage (Deutschland) selbst – Osterformel,
  `HOLIDAYS`-Liste mit Bundesländern und „ab Jahr“ (`"BE:2019"`), `holidayOn(iso)` mit Cache pro Jahr. Nichts wird
  gespeichert, keine Einträge, kein Kanban. Anzeige: Zellen-Kopf `day_head_kalender` = Tageszahl + Name
  (`holiday_kalender`, klein, blass, mit „…“ gekürzt); Zahl im Kreis wie „heute“, aber im blassen Wochentags-Verlauf
  (`day_holiday_kalender`, steht vor der Heute-Regel → heute gewinnt). Tooltip: „Feiertag: …“ zuerst.
  Bundesland: neues Feld `Profil.bundesland` (Migration `0005_profil_bundesland`, schon angewendet → db.sqlite3
  geändert), `BUNDESLAENDER` in `models.py`, `profil_api` prüft das Kürzel, Einstellungen: Karte „Wetter & Feiertage“
  mit Auswahl (`state_select_einstellungen`, speichert sofort). Datenschutzerklärung Abschnitt 4 ergänzt.
  Berechnung gegen bekannte Daten geprüft (Ostern 2019–2038, Buß- und Bettag, Sonderfälle), Kalender mit jsdom
  durchgespielt. Tests `FeiertageTests` – 38 Tests grün. Nicht drin: Schulferien; Kalender-Demo auf der Tools-Seite
  (eigener Nachbau) zeigt keine Feiertage.
- **Besondere Tage im Kalender** (Nutzerwunsch): `SPECIAL_DAYS` in `kalender.js` – Valentinstag, Weiberfastnacht,
  Rosenmontag, Faschingsdienstag, Aschermittwoch, Frauentag, Palmsonntag, Gründonnerstag, Karsamstag, Ostersonntag,
  Muttertag, Pfingstsonntag, Erntedankfest, Halloween, St. Martin, Volkstrauertag, Totensonntag, 1.–4. Advent,
  Nikolaus, Heiligabend, Silvester, Zeitumstellung (März/Oktober, steht bei Zusammentreffen hinten). Nur Name an der
  Zahl, **kein Kreis** (Kreis = gesetzlicher Feiertag, also frei). `holidayOn` → `specialDayOn(iso)` liefert
  `{ name, holiday }`; mehrere am selben Tag mit „ · “ (Feiertage vorn), doppelte Namen nur einmal (Ostersonntag in
  BB ist Feiertag). Tooltip „Feiertag: …“ bzw. „Besonderer Tag: …“. Gegen bekannte Termine 2026–2028 geprüft.
- **Kalender-Demo = echte Kalender-Seite** (wie die Ordner-Demo, damit Feiertage dort auch zu sehen sind):
  `views.kalender_demo_view` (`tools/kalender-demo/`, Name `kalender_demo`, SAMEORIGIN) rendert `kalender.html` mit
  `demo_kalender` (ohne Navbar/Footer, `body_demo_base`) und `demo.kalender_demo_daten()`: 8 Termine relativ zu heute
  (u. a. mehrtägiger Kurzurlaub, erledigte/wichtige Aufgabe) + passende Kanban-Karten, Notizen/Freunde/URLs aus dem
  gemeinsamen `_basis()`, `profil.bundesland = ''`. Bewusst **ohne** `urls.aufgaben` → `aufgaben_base.js` speichert
  nichts; `refresh()` bricht in der Demo/ohne URL ab. Alter Nachbau (`cal_*_tools` in tools.html/tools.js/CSS)
  entfernt, `resetKalender()` lädt das iframe neu. jsdom: Feiertage + Termine da, Eintrag anlegen geht, 0
  Server-Aufrufe. Tests `KalenderDemoTests` – 41 Tests grün. Offen: Kanban-Demo ist noch der eigene Nachbau.
- **Preis- und Kontakt-Seite aufgehübscht** (nur Optik, Seite noch nicht öffentlich):
  `preis.html`: Badge „Early Access“, großes „0 €“ (heller Neon-Verlauf als Text), 2,99 € klein durchgestrichen,
  Wolken-Logo als blasses, langsam schwebendes Wasserzeichen hinter der Karte (`stage_preis`/`watermark_preis`),
  Funktionen mit `card_icon_base`: 6 Stück im 2×3-Raster (Dashboard, Noteboard, Kalender, Kanban, Ordner, Freunde), FAQ mit `<details>` (`faq_preis`, Pfeil per Font-Awesome-Zeichen).
  FAQ „Konto löschen“ verweist aufs Kontaktformular (es gibt **keinen** Löschen-Knopf in den Einstellungen – wie AGB § 9).
  `kontakt.html`: zwei Spalten – links Info (leuchtendes Wolken-Logo, Antwortzeit, E-Mail nur wenn
  `ANBIETER.email` gesetzt → `views.kontakt` übergibt `anbieter`, Links zu FAQ und Datenschutz), rechts Formular mit
  Themen-Chips (versteckte Radio-Buttons, `name="thema"`), Name/E-Mail nebeneinander, Zeichenzähler (max. 2000).
  Neu `static/js/kontakt.js`: Papierflieger fliegt aus dem Button, danach Danke-Ansicht + „Neue Nachricht“.
  **Es wird nichts gesendet** (JS verhindert das Absenden; ohne JS geht der POST wie bisher ins Leere).
  Bewegung aus bei `prefers-reduced-motion`. Tests `PreisKontaktTests` – 43 Tests grün. Kein Handy-Layout nötig
  (Seite hat Mindestbreite `--page_min`).
- **Light Mode: besprochen, vom Nutzer vorerst zurückgestellt.** Plan, falls es wieder aufkommt: 1) feste Farben
  (~500 im CSS, ~90 im JS) zu Variablen machen, 2) helle Palette (Neon nur als Akzent, Schatten statt Glow),
  3) Umschalter Hell/Dunkel/System im Konto speichern. Noteboard-Fläche anfangs dunkel lassen (gespeicherte weiße
  Texte/Pfeile wären sonst unsichtbar).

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
