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
