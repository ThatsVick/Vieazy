/* =======================================================================================================
                                    Noteboard (noteboard.html)
   -------------------------------------------------------------------------------------------------------
   Dokument-Modus: Der Nutzer schreibt ganz normal von oben nach unten (#document_noteboard, contenteditable).
   Whiteboard-Elemente (Notizblatt, Textfeld, Form, Bild) liegen frei platzierbar darüber (#layer_noteboard),
   lassen sich verschieben, skalieren, drehen und einfärben.

   Speichern: "Speichern" schickt die Notiz an den Server (Archiv bzw. ihr Ordner), "Speichern unter" fragt nach
   dem Ordner (neue Ordner legt der Server an). Bilder werden dort zu Dateien, die Antwort enthält ihre URLs.
   Ungespeicherte Änderungen werden laufend als Entwurf im sessionStorage gesichert (STORAGE.noteDraft), einer pro
   Notiz ("neu" = noch nie gespeichert). Er gilt nur für die aktuelle Sitzung (diesen Tab): Wer kurz ins Kanban,
   den Kalender o. Ä. wechselt und zurückkommt, findet seine Notiz genau so wieder – auch über die Navbar, ohne
   Rückfrage. Tab/Browser schließen ohne Speichern = Entwurf weg (so gewollt).

   Zustand eines Elements (siehe snapshot()):
     { id, type: "sticky" | "text" | "shape" | "image", x, y, w, h, rot, z,
       color, shape, html, src, iw, ih,
       fill,     // nur geschlossene Formen: Innenfarbe, "none" = keine, fehlt = Standard (leicht durchsichtig)
       border,   // nur Textfelder: Randfarbe, fehlt = kein Rand
       attach,   // nur Linie/Pfeile: { id, u, v } – Spitze hängt an Element id, Punkt u/v (0–1) auf dessen Rand
       attachTail, // dasselbe für das andere Ende (Anfang)
       lh }      // nur Elemente mit Text: eigener Zeilenabstand (fehlt = Standard)
   Zum Dokument gehört board.lineHeight (Zeilenabstand). Notizen im Text sind <mark class="textnote_base" data-note="…">.

   NOTEBOARD (ab 21.12.2026): Neue Notizblätter sind klein mit fester Größe (mini: true, zeigen mittig „Notiz“;
   Inhalt erscheint beim Überfahren im Zettel-Fenster #notepop_noteboard, Klick hält es offen, „Bearbeiten“ schreibt
   darin). Neue Notizblätter und Bilder hängen an einer ZEILE im Text: <div class="row_anchor_base" data-row="r…">
   im Dokument reserviert die Höhe (Text darunter rückt nach unten), mehrere Elemente nebeneinander in einer Zeile
   (data.row). Alte Elemente (ohne row/mini) bleiben, wie sie sind. Mehrfachauswahl, Textfeld, Formen nur im
   Infinity Board.

   Fester Platz am Text (alte, freie Elemente): Jedes Element merkt sich den Absatz (bzw. Listenpunkt, Tabellenzeile), neben dem es liegt,
   und den Abstand dazu. Ändert sich der Text darüber, rutscht das Element mit seinem Absatz mit (siehe followText()).

   INFINITY BOARD (infinity/, views.infinity_view): dieselbe Seite und dieses Skript mit data-mode="infinity".
   Kein Dokument, nur Elemente auf einer unendlichen Fläche (auch negative Koordinaten). Das Board wird per
   CSS-transform verschoben und gezoomt (view = { x, y, zoom }, wird mit gespeichert). Bedienung wie bei Miro:
   Mausrad/Strg+Mausrad = Zoom, Touchpad = verschieben, Leertaste / mittlere / rechte Maustaste / Hand (H) = ziehen,
   Ziehen auf freier Fläche = Auswahlrahmen. Gespeichert wird als Notiz mit art = "infinity".

   Mehrfachauswahl: Shift/Strg+Klick oder Werkzeug "Mehrere auswählen" (Rahmen aufziehen) -> gemeinsam verschieben,
   duplizieren, löschen, einfärben und formatieren (Schrift, Farbe, Zeilenabstand gelten für den ganzen Text jedes
   ausgewählten Elements). Pfeile/Linien haben Griffe an beiden Enden; beide rasten an Elementen ein (Alt = nicht).
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_noteboard");
    if (!page || !window.VZ) return; // Nur auf dem Noteboard ausführen

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm, STORAGE, loadJson, saveJson } = window.VZ;

    // Demo-Modus (Tools-Seite, eingebettet): alles ausprobierbar, aber NICHTS wird gespeichert (kein localStorage)
    const DEMO = page.dataset.demo === "true";
    // Infinity Board: gleiche Seite ohne Dokument, unendliche Fläche mit Zoom (siehe oben)
    const INFINITY = page.dataset.mode === "infinity";
    const MODE = INFINITY ? "infinity" : "noteboard";
    const NOUN = INFINITY ? "Board" : "Notiz";
    const DEMO_HINT = "Demo: Hier wird nichts gespeichert – melde dich an, um Notizen zu speichern.";

    // =====================================================================================================
    //                                      Konstanten
    // =====================================================================================================

    const STICKY_COLORS = ["#f78fe0", "#ff9f9f", "#8ab4f8", "#ffd1f0", "#5ee08f", "#fff59d"];
    const ELEMENT_COLORS = ["#ffffff", "#40c9ff", "#0077b6", "#a100b8", "#e6b3ff", "#2ee59d", "#fff59d", "#ffb347", "#ff4d6d", "#1d1d24"];
    const TEXT_COLORS = ["#ffffff", "#000000", "#ff4d6d", "#ffb347", "#fff59d", "#2ee59d", "#40c9ff",
                         "#a100b8", "#aaaaaa", "#ff9f9f", "#ffcc80", "#a5d6a7", "#8ab4f8", "#e6b3ff"];
    // Hintergrundfarben: obere Reihe hell, untere dunkel. Die Schrift darauf wird automatisch lesbar gesetzt
    // (hell -> fast schwarz, dunkel -> weiß), siehe applyHighlight.
    const HIGHLIGHT_COLORS = ["#fff59d", "#ffcc80", "#ff9f9f", "#f78fe0", "#ce93d8", "#8ab4f8", "#a5d6a7",
                              "#8a6d00", "#b35900", "#b3261e", "#a0157a", "#6a1b9a", "#1a4fa0", "#2e7d32"];
    const UNDERLINE_COLORS = ["#ff4d6d", "#ffb347", "#fff59d", "#2ee59d", "#40c9ff", "#a100b8", "#ffffff"];

    const SHAPES = window.VZ.SHAPES;   // Formen und ihr SVG liegen in notizen_base.js (auch für die Vorschau)

    const DEFAULT_SIZE = { sticky: [200, 200], text: [260, 56] };
    const MIN_SIZE = 24;
    const END_PAD = 4;              // Abstand der gezeichneten Linien-Enden zum Rand (wie in shapeSvg)
    const SNAP_DISTANCE = 16;       // So nah muss die Pfeilspitze an ein Element, damit sie einrastet
    const LINE_HEIGHT = 1.7;        // Standard-Zeilenabstand des Dokuments
    const LINE_HEIGHT_EL = 1.45;    // Standard-Zeilenabstand in Notizblättern, Textfeldern und Formen (wie im CSS)

    // Bilder: Noteboard max. 1024×768, Infinity Board max. HD (1280×720), möglichst klein gespeichert
    const IMAGE_MAX_W = INFINITY ? 1280 : 1024;
    const IMAGE_MAX_H = INFINITY ? 720 : 768;
    const MINI_SIZE = { w: 100, h: 90 };   // Neue Notizblätter im Noteboard (feste Größe)
    const ROW_PAD = 16;                     // Abstand oben/unten in einer Zeile (Klebestreifen ragt 11px hinaus)
    const IMAGE_QUALITY = 0.8;
    const IMAGE_MAX_FILE = 25 * 1024 * 1024;

    // =====================================================================================================
    //                                      DOM & Zustand
    // =====================================================================================================

    const scroll = $("scroll_noteboard");
    const board = $("board_noteboard");
    const doc = $("document_noteboard");
    const layer = $("layer_noteboard");
    const toolbar = $("el_toolbar_noteboard");
    const statusBar = $("status_noteboard");

    let elements = [];               // Datenmodell aller Elemente
    const nodes = new Map();         // id -> DOM-Knoten
    let nextId = 1;
    let selectedId = null;           // Einzeln ausgewähltes Element (Griffe, Farben, Text)
    const selection = new Set();     // Alle ausgewählten Elemente (bei Mehrfachauswahl mehrere)
    let editingId = null;
    let tool = { name: "select" };   // { name: "select" | "sticky" | "text" | "shape", color, shape }
    let stickyColor = STICKY_COLORS[5];
    let tags = [];
    let dirty = false;
    let currentNoteId = null;        // ID der gespeicherten Notiz, die gerade bearbeitet wird
    let currentFolder = null;        // Ordner dieser Notiz
    let draftOk = true;              // false, wenn der Entwurf nicht gesichert werden konnte (Speicher voll)
    let draftTimer = null;
    let changeCount = 0;             // Zählt Änderungen – so merkt saveNote(), ob während des Speicherns weitergeschrieben wurde
    let saving = false;
    let savedRange = null;           // Letzte Textauswahl (für die Formatierungs-Buttons)

    // Infinity Board: Ausschnitt (Verschiebung in px am Bildschirm + Zoom)
    const view = { x: 0, y: 0, zoom: 1 };
    const ZOOM_MIN = 0.1;
    const ZOOM_MAX = 4;

    const byId = (id) => elements.find(e => e.id === id);
    const viewWidth = () => scroll.clientWidth;   // Sichtbare Breite (das Board selbst kann breiter werden)
    const isMini = (data) => data.type === "sticky" && !!data.mini;          // kleines Notizblatt (Inhalt im Zettel-Fenster)
    const inRow = (data) => !INFINITY && !!data.row;                          // hängt an einer Zeile im Text
    // Elemente, deren Text direkt im Element bearbeitet wird (kleine Notizblätter: im Zettel-Fenster)
    const hasText = (data) => (data.type === "sticky" && !data.mini) || data.type === "text" || (data.type === "shape" && SHAPES[data.shape].closed);
    const isConnector = (data) => data.type === "shape" && !SHAPES[data.shape].closed;   // Linie, Pfeil, gewinkelter Pfeil
    const isFillable = (data) => data.type === "shape" && SHAPES[data.shape].closed;
    const round1 = (v) => Math.round(v * 10) / 10;
    const isHexColor = (c) => /^#[0-9a-f]{3,8}$/i.test(c || "");
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

    function markDirty() {
        dirty = true;
        changeCount++;
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 600); // Entwurf kurz nach der letzten Änderung sichern
    }

    // =====================================================================================================
    //                                      Hilfsfunktionen
    // =====================================================================================================

    // Punkt (Maus/Touch) in Board-Koordinaten
    function boardPoint(e) {
        if (INFINITY) {
            const rect = scroll.getBoundingClientRect();
            return { x: (e.clientX - rect.left - view.x) / view.zoom, y: (e.clientY - rect.top - view.y) / view.zoom };
        }
        const rect = board.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    // Rechteck am Bildschirm (getBoundingClientRect) -> Board-Koordinaten
    function rectToBoard(rect) {
        if (INFINITY) {
            const origin = scroll.getBoundingClientRect();
            return { left: (rect.left - origin.left - view.x) / view.zoom, top: (rect.top - origin.top - view.y) / view.zoom,
                     width: rect.width / view.zoom, height: rect.height / view.zoom };
        }
        const origin = board.getBoundingClientRect();
        return { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height };
    }

    function renderSwatches(container, colors, onPick) {
        container.innerHTML = "";
        colors.forEach(color => {
            const sw = el("button", "swatch_noteboard");
            sw.type = "button";
            sw.style.background = color;
            sw.title = color;
            sw.dataset.color = color;
            sw.addEventListener("mousedown", (e) => e.preventDefault()); // Textauswahl behalten
            sw.addEventListener("click", () => onPick(color));
            container.appendChild(sw);
        });
    }

    function setStatus(text) {
        statusBar.textContent = text || "";
        statusBar.classList.toggle("hidden_base", !text);
    }

    // =====================================================================================================
    //                                      Elemente erzeugen & darstellen
    // =====================================================================================================

    function topZ() { return elements.reduce((max, e) => Math.max(max, e.z), 0) + 1; }

    // restore = true: gespeichertes Element (Notiz laden) -> bleibt genau dort, wo es war. Nur neue Elemente werden
    // in die sichtbare Breite geschoben (sonst rutschen Blätter beim Laden in einem schmaleren Fenster nach links).
    function addElement(partial, restore = false) {
        const { id: _ignored, ...rest } = partial; // Immer eine neue ID vergeben
        const data = Object.assign({ x: 0, y: 0, w: 100, h: 100, rot: 0, z: topZ(), color: "#ffffff", html: "" }, rest, { id: nextId++ });
        if (INFINITY) {
            data.x = Math.round(Number(data.x) || 0);    // Unendliche Fläche: keine Ränder
            data.y = Math.round(Number(data.y) || 0);
        } else if (restore) {
            data.x = Math.max(0, Number(data.x) || 0);
            data.y = Math.max(0, Number(data.y) || 0);
        } else {
            data.x = Math.round(clamp(data.x, 0, Math.max(0, viewWidth() - data.w)));
            data.y = Math.round(Math.max(0, data.y));
        }
        elements.push(data);
        buildNode(data);
        if (!inRow(data)) anchorElement(data);
        updateBoardSize();
        markDirty();
        return data;
    }

    function buildNode(data) {
        const node = el("div", `el_noteboard type_${data.type}_noteboard` + (isMini(data) ? " mini_noteboard" : ""));
        node.dataset.id = data.id;

        const body = el("div", "el_body_noteboard" + (data.type === "sticky" ? " paper_sticky_base" : ""));
        node.appendChild(body);

        if (data.type === "image") {
            const img = el("img");
            img.src = data.src;
            img.alt = "Bild";
            img.draggable = false;
            body.appendChild(img);
        } else if (isMini(data)) {
            body.appendChild(el("div", "mini_label_base", "Notiz"));
        } else {
            if (data.type === "shape") body.appendChild(el("div", "el_svg_noteboard"));
            if (hasText(data)) {
                const text = el("div", "el_text_noteboard" + (data.type === "shape" ? " el_label_noteboard" : ""));
                text.dataset.placeholder = data.type === "sticky" ? "Notiz …" : data.type === "text" ? "Text eingeben …" : "";
                text.innerHTML = window.VZ.sanitizeHtml ? window.VZ.sanitizeHtml(data.html) : "";
                text.addEventListener("input", () => {
                    data.html = text.innerHTML;
                    if (data.type === "text") autoGrow(data);
                    markDirty();
                });
                body.appendChild(text);
            }
        }

        if (isConnector(data)) {
            // Linien & Pfeile: je ein Griff am Anfang und an der Spitze (Länge, Richtung, Einrasten)
            [["tail", "Anfang ziehen – rastet an Notizen & Formen ein (Alt = frei)"], ["tip", "Spitze ziehen – rastet an Notizen & Formen ein (Alt = frei)"]].forEach(([end, title]) => {
                const handle = el("span", `handle_end_noteboard`);
                handle.dataset.handle = end;
                handle.title = title;
                node.appendChild(handle);
            });
            if (data.shape === "elbow") node.appendChild(rotateHandle());   // Richtung nur über Drehen änderbar
        } else if (isMini(data)) {
            // Feste Größe, nicht drehbar – keine Griffe
        } else if (inRow(data)) {
            // Bild in einer Zeile: nur kleiner/größer ziehen (Ecken), nicht drehen
            ["nw", "ne", "sw", "se"].forEach(pos => {
                const handle = el("span", `handle_noteboard handle_${pos}_noteboard`);
                handle.dataset.handle = pos;
                node.appendChild(handle);
            });
        } else {
            // Griffe: 4 Ecken zum Skalieren + 1 zum Drehen
            ["nw", "ne", "sw", "se"].forEach(pos => {
                const handle = el("span", `handle_noteboard handle_${pos}_noteboard`);
                handle.dataset.handle = pos;
                node.appendChild(handle);
            });
            node.appendChild(rotateHandle());
        }

        node.addEventListener("pointerdown", (e) => onElementPointerDown(e, data));
        node.addEventListener("dblclick", () => {
            if (hasText(data) || isMini(data)) startEdit(data.id);
            else if (data.type === "image") showBigImage(data);   // Doppelklick aufs Bild = Großansicht (wie die Lupe)
        });
        if (isMini(data)) {
            // Überfahren zeigt den Inhalt im Zettel-Fenster
            node.addEventListener("mouseenter", () => { if (!gesture && !popPinned) showStickyPop(data); });
            node.addEventListener("mouseleave", () => { if (!popPinned) schedulePopHide(); });
        }

        layer.appendChild(node);
        nodes.set(data.id, node);
        updateNode(data);
    }

    function rotateHandle() {
        const rotate = el("span", "handle_rotate_noteboard");
        rotate.dataset.handle = "rotate";
        rotate.title = "Drehen (Shift = 15°-Schritte)";
        rotate.appendChild(iconEl("fas fa-rotate-right"));
        return rotate;
    }

    function updateNode(data) {
        const node = nodes.get(data.id);
        if (!node) return;
        node.style.left = data.x + "px";
        node.style.top = data.y + "px";
        node.style.width = data.w + "px";
        node.style.height = data.h + "px";
        node.style.transform = data.rot ? `rotate(${data.rot}deg)` : "";
        node.style.zIndex = 10 + data.z;

        const color = isHexColor(data.color) ? data.color : "#ffffff";
        const body = node.querySelector(".el_body_noteboard");
        if (data.type === "sticky") body.style.backgroundColor = color;
        if (data.type === "text") {
            node.style.color = color;
            body.classList.toggle("frame_text_base", isHexColor(data.border));
            body.style.borderColor = isHexColor(data.border) ? data.border : "";
        }
        const text = node.querySelector(".el_text_noteboard");
        if (text) text.style.lineHeight = data.lh || "";
        if (data.type === "shape") {
            node.querySelector(".el_svg_noteboard").innerHTML = window.VZ.shapeSvg(data.shape, data.w, data.h, color, data.fill);
            // Eigene Füllung -> Beschriftung in gut lesbarer Farbe
            if (isFillable(data)) node.style.color = data.fill && data.fill !== "none" ? window.VZ.readableOn(data.fill) : "";
        }

        if (isConnector(data)) {
            // Griffe an die (lokalen) Enden setzen, die Spitze leuchtet, wenn sie eingerastet ist
            const ends = localEnds(data);
            node.querySelectorAll(".handle_end_noteboard").forEach(handle => {
                const p = ends[handle.dataset.handle];
                handle.style.left = (p.x + data.w / 2) + "px";
                handle.style.top = (p.y + data.h / 2) + "px";
                handle.classList.toggle("handle_attached_noteboard", !!data[END_KEY[handle.dataset.handle]]);
            });
        } else {
            followAttached(data);
        }
    }

    // =====================================================================================================
    //                          Linien & Pfeile: Enden, Einrasten an Elementen
    // =====================================================================================================
    // Die Form ist ein (gedrehtes) Rechteck. Anfang und Spitze liegen an festen Stellen darin (wie in shapeSvg);
    // setEnds() rechnet aus zwei Punkten Position, Größe und Drehung zurück.

    const rotatePoint = (x, y, deg) => {
        const rad = deg * Math.PI / 180;
        return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) };
    };
    const center = (data) => ({ x: data.x + data.w / 2, y: data.y + data.h / 2 });

    function elbowHead(w, h) { return Math.min(16, w / 3, h) * 0.6; }

    // Enden relativ zum Mittelpunkt, ungedreht
    function localEnds(data) {
        const { w, h } = data;
        if (data.shape === "elbow") {
            return {
                tail: { x: -w / 2 + END_PAD, y: -h / 2 + END_PAD + 6 },
                tip: { x: w / 2 - END_PAD, y: h / 2 - END_PAD - elbowHead(w, h) },
            };
        }
        return { tail: { x: -w / 2 + END_PAD, y: 0 }, tip: { x: w / 2 - END_PAD, y: 0 } };
    }

    function worldEnds(data) {
        const c = center(data);
        const ends = localEnds(data);
        const toWorld = (p) => { const r = rotatePoint(p.x, p.y, data.rot); return { x: c.x + r.x, y: c.y + r.y }; };
        return { tail: toWorld(ends.tail), tip: toWorld(ends.tip) };
    }

    function setEnds(data, tail, tip) {
        if (data.shape === "elbow") {
            // Gewinkelter Pfeil behält seine Drehung, Breite/Höhe folgen der Spitze
            const d = rotatePoint(tip.x - tail.x, tip.y - tail.y, -data.rot);
            const w = Math.max(MIN_SIZE, d.x + 2 * END_PAD);
            const h = Math.max(MIN_SIZE, d.y + 2 * END_PAD + 6 + elbowHead(w, MIN_SIZE * 4));
            const off = rotatePoint(-w / 2 + END_PAD, -h / 2 + END_PAD + 6, data.rot);
            data.w = round1(w);
            data.h = round1(h);
            data.x = round1(tail.x - off.x - w / 2);
            data.y = round1(tail.y - off.y - h / 2);
            return;
        }
        const dx = tip.x - tail.x, dy = tip.y - tail.y;
        const w = Math.max(MIN_SIZE, Math.hypot(dx, dy) + 2 * END_PAD);
        data.rot = round1(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360);
        data.w = round1(w);
        data.x = round1((tail.x + tip.x) / 2 - w / 2);
        data.y = round1((tail.y + tip.y) / 2 - data.h / 2);
    }

    // Punkt u/v (0–1) auf einem (gedrehten) Element in Board-Koordinaten
    function anchorPoint(target, u, v) {
        const c = center(target);
        const r = rotatePoint((u - 0.5) * target.w, (v - 0.5) * target.h, target.rot);
        return { x: c.x + r.x, y: c.y + r.y };
    }

    // Sucht das oberste Element in der Nähe von p und den nächsten Punkt auf seinem Rand
    function findSnap(p, connector) {
        let best = null;
        elements.forEach(target => {
            if (target === connector || isConnector(target)) return;
            const c = center(target);
            const q = rotatePoint(p.x - c.x, p.y - c.y, -target.rot);
            const hw = target.w / 2, hh = target.h / 2;
            if (Math.abs(q.x) > hw + SNAP_DISTANCE || Math.abs(q.y) > hh + SNAP_DISTANCE) return;
            // Auf den Rand legen: außen -> nächster Randpunkt, innen -> auf die nächste Kante schieben
            let x = clamp(q.x, -hw, hw), y = clamp(q.y, -hh, hh);
            if (Math.abs(q.x) < hw && Math.abs(q.y) < hh) {
                if (hw - Math.abs(q.x) < hh - Math.abs(q.y)) x = Math.sign(q.x || 1) * hw;
                else y = Math.sign(q.y || 1) * hh;
            }
            if (!best || target.z > best.target.z) best = { target, u: x / target.w + 0.5, v: y / target.h + 0.5 };
        });
        return best;
    }

    // Welches Feld zu welchem Ende gehört
    const END_KEY = { tip: "attach", tail: "attachTail" };
    const isAttachedTo = (data, id) => (data.attach && data.attach.id === id) || (data.attachTail && data.attachTail.id === id);

    // Enden eines Pfeils: angedockte Enden sitzen auf ihrem Element, freie bleiben, wo sie sind
    function snappedEnds(data) {
        const ends = worldEnds(data);
        Object.entries(END_KEY).forEach(([end, key]) => {
            const target = data[key] && byId(data[key].id);
            if (target) ends[end] = anchorPoint(target, data[key].u, data[key].v);
        });
        return ends;
    }

    // Element wurde verschoben/skaliert/gedreht -> angedockte Pfeil-Enden gehen mit (freie Enden bleiben)
    function followAttached(target) {
        elements.forEach(data => {
            if (!isAttachedTo(data, target.id)) return;
            const ends = snappedEnds(data);
            setEnds(data, ends.tail, ends.tip);
            updateNode(data);
        });
    }

    // Löst die Enden, die an einem Element hängen, das nicht in keep liegt (ohne keep: alle Enden)
    function detachEnds(data, keep) {
        Object.values(END_KEY).forEach(key => {
            if (data[key] && !(keep && keep.has(data[key].id))) delete data[key];
        });
    }

    function detach(data, id) {
        Object.values(END_KEY).forEach(key => { if (data[key] && data[key].id === id) delete data[key]; });
        updateNode(data);
    }

    // Textfelder wachsen mit ihrem Inhalt nach unten
    function autoGrow(data) {
        const text = nodes.get(data.id).querySelector(".el_text_noteboard");
        const needed = Math.ceil(text.scrollHeight) + 4;
        if (needed > data.h) {
            data.h = needed;
            updateNode(data);
            updateToolbar();
            updateBoardSize();
        }
    }

    // =====================================================================================================
    //                      Fester Platz am Text: Elemente rutschen mit ihrem Absatz mit
    // =====================================================================================================
    // anchors: Element-ID -> { node, dy } – node ist der Absatz (DOM-Knoten) im Dokument, dy der Abstand von
    // dessen Oberkante zum Element. Wird nicht gespeichert, sondern nach dem Laden aus den Positionen neu ermittelt.

    const ANCHOR_BLOCKS = "p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote, pre";
    const anchors = new Map();
    let textReady = true;      // false, solange eine geladene Notiz noch Bilder im Text lädt (Text springt noch)

    // Oberkante eines Absatzes (oder einer losen Textzeile direkt im Dokument) in Board-Koordinaten
    function topOf(node) {
        let rect;
        if (node.nodeType === 3) {
            const range = document.createRange();
            range.selectNodeContents(node);
            rect = range.getBoundingClientRect();
        } else {
            rect = node.getBoundingClientRect();
        }
        return rect.top - board.getBoundingClientRect().top;
    }

    // Alle möglichen Anker von oben nach unten
    function anchorCandidates() {
        const list = [...doc.querySelectorAll(ANCHOR_BLOCKS)];
        doc.childNodes.forEach(n => { if (n.nodeType === 3 && n.textContent.trim()) list.push(n); });
        return list.map(node => ({ node, top: topOf(node) })).sort((a, b) => a.top - b.top);
    }

    // Anker = letzter Absatz, der auf Höhe des Elements oder darüber beginnt
    function anchorElement(data, candidates = anchorCandidates()) {
        if (!candidates.length) return anchors.delete(data.id);
        let best = candidates[0];
        candidates.forEach(c => { if (c.top <= data.y + 1) best = c; });
        anchors.set(data.id, { node: best.node, dy: data.y - best.top });
    }

    function anchorAll() {
        if (!textReady) return;
        const candidates = anchorCandidates();
        elements.forEach(data => { if (!inRow(data)) anchorElement(data, candidates); });
    }

    // Text hat sich geändert -> Elemente zu ihren Absätzen nachziehen
    function followText() {
        if (!textReady) return;
        if (!INFINITY) syncRows();                   // Zeilen-Platzhalter aufräumen, Zettel/Bilder an ihre Zeilen
        if (!elements.length) return;
        let changed = false;
        // Erst alle neuen Positionen setzen, dann zeichnen (angedockte Pfeile rechnen mit den neuen Positionen)
        elements.forEach(data => {
            if (inRow(data)) return;                 // Zettel/Bilder in Zeilen: siehe syncRows()
            const anchor = anchors.get(data.id);
            if (!anchor || !doc.contains(anchor.node)) return;
            const y = Math.max(0, Math.round(topOf(anchor.node) + anchor.dy));
            if (y !== data.y) {
                data.y = y;
                changed = true;
            }
        });
        if (changed) {
            elements.forEach(updateNode);
            updateBoardSize();
            updateToolbar();
        }
        // Danach jedes Element an den Absatz hängen, der jetzt neben ihm steht (z. B. wenn darunter weitergeschrieben
        // wurde oder sein Absatz gelöscht ist) – die nächste Änderung darüber nimmt es dann richtig mit
        anchorAll();
    }

    // Jede Änderung im Dokument (Tippen, Formatieren, Tabellen, Word-Import, Notizen im Text …)
    new MutationObserver((records) => {
        // Stil-Änderungen am Dokument selbst (Höhe/Breite vom Board) verschieben keinen Text
        if (records.every(r => r.type === "attributes" && r.target === doc)) return;
        followText();
    }).observe(doc, { childList: true, characterData: true, subtree: true, attributes: true });
    // Bilder im Text verschieben ihn erst, wenn sie geladen sind
    doc.addEventListener("load", followText, true);

    // =====================================================================================================
    //          Zeilen im Text (Noteboard): Platz für neue Notizblätter und Bilder wird im Dokument reserviert
    // =====================================================================================================
    // <div class="row_anchor_base" data-row="r…" contenteditable="false" style="height: …px"> steht als Block im
    // Dokument. Alle Elemente mit data.row = dieser ID liegen darin nebeneinander (x frei, y = Oberkante + ROW_PAD).
    // Die Höhe = höchstes Element + 2 × ROW_PAD. Leere Zeilen verschwinden, fehlende werden neu eingefügt.

    const ROW_SELECTOR = ".row_anchor_base";
    const rowNode = (rowId) => doc.querySelector(`${ROW_SELECTOR}[data-row="${CSS.escape(rowId)}"]`);
    const rowItems = (rowId) => elements.filter(e => !INFINITY && e.row === rowId);

    // Ober- und Unterkante eines Knotens (Absatz, Textzeile, Zeile) in Board-Koordinaten
    function boxOf(node) {
        let rect;
        if (node.nodeType === 3) {
            const range = document.createRange();
            range.selectNodeContents(node);
            rect = range.getBoundingClientRect();
        } else {
            rect = node.getBoundingClientRect();
        }
        const top = rect.top - board.getBoundingClientRect().top;
        return { top, bottom: top + rect.height };
    }

    function newRowNode(rowId) {
        const node = el("div", "row_anchor_base");
        node.dataset.row = rowId || "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        node.contentEditable = "false";
        return node;
    }

    const isList = (n) => n.nodeType === 1 && (n.tagName === "UL" || n.tagName === "OL");
    const midOf = (n) => { const box = boxOf(n); return (box.top + box.bottom) / 2; };
    const covers = (n, y) => { const box = boxOf(n); return y >= box.top && y <= box.bottom; };

    // Blöcke, die selbst wieder Absätze enthalten können (z. B. ein <div> um den ganzen eingefügten Text)
    const WRAPPERS = ["DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "BLOCKQUOTE", "FIGURE"];
    const BLOCK_CHILD = ":scope > :is(p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, blockquote, pre, section, article, hr)";
    const isWrapper = (n) => WRAPPERS.includes(n.tagName) && !n.classList.contains("row_anchor_base") && !!n.querySelector(BLOCK_CHILD);

    // Lücke, die y am nächsten ist: zwischen zwei Absätzen – auch in umschließenden Blöcken (eingefügter Text steckt
    // oft komplett in einem <div>) und in Aufzählungen zwischen zwei Listenpunkten (auch verschachtelt). Zwischen zwei
    // Listenpunkten kommt die Zeile ans Ende des oberen Punkts, so bleibt die Liste eine Liste und die Nummerierung
    // zählt weiter. Tabellen bleiben ein Block. Ergebnis: { parent, before } für insertBefore.
    function gapAt(parent, y) {
        const blocks = [...parent.childNodes].filter(n => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim()));
        const hit = blocks.find(b => b.nodeType === 1 && covers(b, y));
        const list = hit && isList(hit) ? hit : null;
        if (!list) {
            if (parent.tagName === "LI") return { parent, before: null };   // im Listenpunkt: unter seinen Text
            if (hit && isWrapper(hit)) return gapAt(hit, y);                // in den umschließenden Block hinein
            return { parent, before: blocks.find(b => y < midOf(b)) || null };
        }
        const items = [...list.children].filter(n => n.tagName === "LI");
        const i = items.findIndex(li => y < midOf(li));
        if (i === 0) return { parent, before: list };                    // über dem ersten Punkt = vor der Liste
        if (i === -1) return { parent, before: list.nextSibling };       // unter dem letzten Punkt = nach der Liste
        return gapAt(items[i - 1], y);                                   // zwischen zwei Punkten
    }

    // Neue Zeile an der Lücke, die y am nächsten ist
    function insertRowAt(y, rowId) {
        const node = newRowNode(rowId);
        const { parent, before } = gapAt(doc, y);
        parent.insertBefore(node, before);
        // Steht die Zeile ganz am Ende des Dokuments (auch in einem umschließenden Block), muss man darunter
        // weiterschreiben können
        if (parent.tagName !== "LI") {
            let last = node;
            while (last !== doc && !last.nextSibling) last = last.parentNode;
            if (last === doc) {
                const p = document.createElement("p");
                p.appendChild(document.createElement("br"));
                parent.appendChild(p);
            }
        }
        return node;
    }

    // Zeile, in deren Bereich y liegt (oder null)
    function rowAt(y) {
        return [...doc.querySelectorAll(ROW_SELECTOR)].find(node => {
            const box = boxOf(node);
            return y >= box.top && y <= box.bottom;
        }) || null;
    }

    // Höhe der Zeile anpassen und ihre Elemente an die Oberkante setzen. Nur ändern, was sich ändert
    // (jede Änderung am Dokument löst followText() aus).
    function layoutRow(rowId) {
        const node = rowNode(rowId);
        if (!node) return;
        const items = rowItems(rowId);
        if (!items.length) return node.remove();
        const height = Math.ceil(Math.max(...items.map(e => e.h)) + 2 * ROW_PAD) + "px";
        if (node.style.height !== height) node.style.height = height;
        const top = Math.round(boxOf(node).top + ROW_PAD);
        items.forEach(data => {
            if (data.y === top || (gesture && gesture.data === data)) return;
            data.y = top;
            updateNode(data);
        });
    }

    // Nach jeder Textänderung: leere/doppelte Zeilen entfernen, fehlende neu einfügen, alles neu ausrichten
    function syncRows() {
        const used = new Set(elements.filter(inRow).map(e => e.row));
        const seen = new Set();
        doc.querySelectorAll(ROW_SELECTOR).forEach(node => {
            const id = node.dataset.row;
            if (!used.has(id) || seen.has(id)) node.remove();     // z. B. per Rückgängig zurückgekommen
            else seen.add(id);
        });
        used.forEach(id => {
            if (seen.has(id)) return;
            // Zeile wurde im Text gelöscht (z. B. mit Entf) -> Zettel/Bild bleibt, bekommt an seiner Stelle eine neue Zeile
            const first = rowItems(id)[0];
            insertRowAt(first.y, id);
        });
        used.forEach(layoutRow);
        if (selection.size) updateToolbar();
    }

    // Neues bzw. verschobenes Element in eine Zeile legen: in die Zeile unter y oder in eine neue Zeile an dieser Stelle
    function placeInRow(data, y) {
        const oldRow = data.row;
        const target = rowAt(y);
        const node = target || insertRowAt(y);
        data.row = node.dataset.row;
        // Zeile in einem Listenpunkt ist eingerückt -> Zettel nicht über den Aufzählungspunkt legen
        const left = node.closest("li") ? Math.max(0, node.getBoundingClientRect().left - board.getBoundingClientRect().left) : 0;
        data.x = Math.round(clamp(data.x, left, Math.max(left, viewWidth() - data.w)));
        if (oldRow && oldRow !== data.row) layoutRow(oldRow);   // alte Zeile schrumpft bzw. verschwindet
        layoutRow(data.row);
        updateNode(data);
    }

    function removeElement(id) {
        if (editingId === id) stopEdit();
        if (selection.has(id)) deselect();
        nodes.get(id)?.remove();
        nodes.delete(id);
        const removed = byId(id);
        elements = elements.filter(e => e.id !== id);
        elements.forEach(e => { if (isAttachedTo(e, id)) detach(e, id); });   // Pfeile lösen sich
        anchors.delete(id);
        if (popData && popData.id === id) hideStickyPop();
        if (removed && inRow(removed)) layoutRow(removed.row);   // leere Zeile verschwindet
        updateBoardSize();
        markDirty();
    }

    function duplicateElements(ids) {
        const copies = ids.map(byId).filter(Boolean).map(src => {
            const { attach: _attach, attachTail: _attachTail, ...rest } = src;   // Kopie hängt nirgends fest
            if (!inRow(src)) return addElement({ ...rest, x: src.x + 24, y: src.y + 24, z: topZ() });
            // In einer Zeile: Kopie daneben in dieselbe Zeile
            const copy = addElement({ ...rest, x: src.x + src.w + 16, y: src.y, z: topZ() });
            layoutRow(copy.row);
            return copy;
        });
        if (!copies.length) return;
        setSelection(copies.map(c => c.id));
        showToast(copies.length === 1 ? "Element dupliziert." : `${copies.length} Elemente dupliziert.`, "success");
    }

    // =====================================================================================================
    //                                      Auswahl & Bearbeiten
    // =====================================================================================================

    function select(id) {
        if (selectedId === id && selection.size === 1) return updateToolbar();
        setSelection([id]);
    }

    // Setzt die Auswahl neu. Ein Element: Griffe + Farben; mehrere: gemeinsam verschieben/duplizieren/löschen
    function setSelection(ids) {
        if (editingId && !(ids.length === 1 && ids[0] === editingId)) stopEdit();
        selection.forEach(id => nodes.get(id)?.classList.remove("selected_noteboard", "grouped_noteboard"));
        selection.clear();
        ids.forEach(id => { if (nodes.has(id)) selection.add(id); });
        selectedId = selection.size === 1 ? [...selection][0] : null;
        selection.forEach(id => nodes.get(id).classList.add(selection.size === 1 ? "selected_noteboard" : "grouped_noteboard"));
        closePopovers();
        if (!selection.size) return toolbar.classList.add("hidden_base");
        renderToolbarColors();
        updateToolbar();
    }

    // Shift/Strg+Klick: Element zur Auswahl hinzufügen bzw. herausnehmen
    function toggleSelect(id) {
        const ids = [...selection];
        setSelection(selection.has(id) ? ids.filter(i => i !== id) : [...ids, id]);
    }

    function deselect() {
        stopEdit();
        if (selection.size) setSelection([]);
        selectedId = null;
        toolbar.classList.add("hidden_base");
    }

    function startEdit(id) {
        const data = byId(id);
        if (data && isMini(data)) {                  // kleines Notizblatt: im Zettel-Fenster schreiben
            select(id);
            return showStickyPop(data, { pinned: true, edit: true });
        }
        if (!data || !hasText(data)) return;
        select(id);
        if (editingId === id) return;
        stopEdit();
        editingId = id;
        const node = nodes.get(id);
        const text = node.querySelector(".el_text_noteboard");
        node.classList.add("editing_noteboard");
        text.contentEditable = "true";
        text.focus({ preventScroll: true });
        // Cursor ans Ende setzen
        const range = document.createRange();
        range.selectNodeContents(text);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function stopEdit() {
        if (!editingId) return;
        const node = nodes.get(editingId);
        const data = byId(editingId);
        editingId = null;
        if (!node) return;
        const text = node.querySelector(".el_text_noteboard");
        node.classList.remove("editing_noteboard");
        text.contentEditable = "false";
        if (data) data.html = text.innerHTML;
        const sel = window.getSelection();
        if (sel.rangeCount && text.contains(sel.anchorNode)) sel.removeAllRanges();
    }

    // =====================================================================================================
    //   Zettel-Fenster: Inhalt eines kleinen Notizblatts ODER einer Notiz im Text ansehen und bearbeiten
    // =====================================================================================================
    // Ein Fenster für beides, damit Notizen im Text genauso aussehen und funktionieren wie Notizblätter.
    // popData = Notizblatt (Element), popMark = <mark class="textnote_base"> – immer nur eins von beiden.

    const notePop = $("notepop_noteboard");
    const popPaper = $("notepop_paper_noteboard");
    const popText = $("notepop_text_noteboard");
    const NOTE_COLOR = "#fff59d";             // Standardfarbe einer Notiz im Text (wie ein gelber Zettel)
    let popData = null;        // Notizblatt, das das Fenster zeigt
    let popMark = null;        // Notiz im Text, die das Fenster zeigt
    let popPinned = false;     // per Klick geöffnet / in Bearbeitung -> bleibt offen, bis man woanders klickt
    let popEditing = false;
    let popHideTimer = null;
    let noteColor = NOTE_COLOR; // zuletzt gewählte Farbe für neue Notizen im Text

    const markColor = (mark) => mark.style.getPropertyValue("--note_color").trim() || NOTE_COLOR;

    function schedulePopHide() {
        clearTimeout(popHideTimer);
        popHideTimer = setTimeout(() => { if (!popPinned) hidePop(); }, 250);
    }

    // Notizblatt: rechts daneben (sonst links), oben bündig. Notiz im Text: unter dem Wort. Board-Koordinaten.
    function placePop() {
        const host = notePop.parentElement;
        const hostRect = host.getBoundingClientRect();
        const w = notePop.offsetWidth;
        let left, top;
        if (popData) {
            const node = nodes.get(popData.id);
            if (!node) return;
            const r = node.getBoundingClientRect();
            left = r.right - hostRect.left + 14;
            if (left + w > host.clientWidth - 4) left = r.left - hostRect.left - w - 14;
            top = r.top - hostRect.top - 4;
        } else if (popMark) {
            const r = popMark.getBoundingClientRect();
            left = r.left - hostRect.left;
            top = r.bottom - hostRect.top + 16;                 // Platz für den Klebestreifen
        } else {
            return;
        }
        notePop.style.left = clamp(left, 4, Math.max(4, host.clientWidth - w - 4)) + "px";
        notePop.style.top = Math.max(4, top) + "px";
    }

    // Eigene Fenstergröße: Notizblatt -> data.pw/ph, Notiz im Text -> data-pw/data-ph am <mark>. Fehlt = Standard (CSS).
    const POP_MIN_W = 240, POP_MIN_H = 60;
    function popSize() {
        if (popData) return { w: popData.pw, h: popData.ph };
        if (popMark) return { w: Number(popMark.dataset.pw) || 0, h: Number(popMark.dataset.ph) || 0 };
        return {};
    }
    function applyPopSize({ w, h } = {}) {
        notePop.style.width = w ? w + "px" : "";
        popText.style.height = h ? h + "px" : "";
        popText.style.maxHeight = h ? "none" : "";
    }
    function storePopSize(w, h) {
        if (popData) {
            if (w) { popData.pw = w; popData.ph = h; } else { delete popData.pw; delete popData.ph; }
        } else if (popMark) {
            if (w) { popMark.dataset.pw = w; popMark.dataset.ph = h; } else { delete popMark.dataset.pw; delete popMark.dataset.ph; }
            syncNoteHost(popMark.parentElement.closest(".el_text_noteboard"));
        } else {
            return;
        }
        markDirty();
    }

    function openPop(html, color, isMark, pinned, edit) {
        popPinned = pinned || edit;
        applyPopSize(popSize());
        popPaper.style.backgroundColor = isHexColor(color) ? color : NOTE_COLOR;
        if (!popEditing) popText.innerHTML = html;
        notePop.classList.toggle("notepop_mark_noteboard", isMark);
        notePop.classList.remove("hidden_base");
        $("notepop_remove_noteboard").title = isMark ? "Notiz entfernen (Text bleibt)" : "Notizblatt löschen (Entf)";
        markPopColor(color);
        placePop();
        if (edit) startPopEdit();
        updateToolbar();                               // offenes Notizblatt: Werkzeuge sind unten im Fenster
    }

    function showStickyPop(data, { pinned = false, edit = false } = {}) {
        clearTimeout(popHideTimer);
        if (popMark || (popData && popData !== data)) hidePop();
        popData = data;
        popText.style.lineHeight = data.lh || "";
        openPop(window.VZ.sanitizeHtml(data.html || ""), data.color, false, pinned, edit);
    }

    function showMarkPop(mark, { pinned = false, edit = false } = {}) {
        clearTimeout(popHideTimer);
        if (popData || (popMark && popMark !== mark)) hidePop();
        popMark = mark;
        popText.style.lineHeight = "";
        openPop(window.VZ.noteHtml(mark), markColor(mark), true, pinned, edit);
    }

    function startPopEdit() {
        if (!popData && !popMark) return;
        popEditing = true;
        popPinned = true;
        notePop.classList.add("notepop_editing_noteboard");
        popText.contentEditable = "true";
        popText.focus({ preventScroll: true });
        const range = document.createRange();          // Cursor ans Ende
        range.selectNodeContents(popText);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        savedRange = range.cloneRange();
    }

    // Text aus dem Fenster in das Notizblatt bzw. die Notiz im Text übernehmen
    function writePop() {
        if (popData) popData.html = popText.innerHTML;
        if (popMark) {
            popMark.dataset.note = popText.innerHTML;
            popMark.dataset.html = "1";              // neue Notizen haben Formatierung (siehe VZ.noteHtml)
            syncNoteHost(popMark.parentElement.closest(".el_text_noteboard"));
        }
    }

    function stopPopEdit() {
        if (!popEditing) return;
        popEditing = false;
        notePop.classList.remove("notepop_editing_noteboard");
        popText.contentEditable = "false";
        writePop();
        const sel = window.getSelection();
        if (sel.rangeCount && popText.contains(sel.anchorNode)) sel.removeAllRanges();
    }

    // Notiz im Text entfernen: der markierte Text bleibt, nur die Notiz geht
    function unwrapMark(mark) {
        const host = mark.parentElement.closest("#document_noteboard, .el_text_noteboard");
        mark.replaceWith(...mark.childNodes);
        if (host) {
            host.normalize();
            if (host !== doc) syncNoteHost(host);
        }
        markDirty();
    }

    function hidePop() {
        clearTimeout(popHideTimer);
        stopPopEdit();
        // Leere Notiz im Text (z. B. angefangen und nichts geschrieben) wird wieder entfernt
        if (popMark && popMark.isConnected && !popText.textContent.trim() && !popText.querySelector("img")) unwrapMark(popMark);
        notePop.classList.add("hidden_base");
        popData = null;
        popMark = null;
        popPinned = false;
        updateToolbar();                               // Leiste über dem Notizblatt wieder zeigen
    }
    const hideStickyPop = hidePop;

    // Farbe der Notiz im Fenster: Notizblatt bzw. Rahmen am Wort + Papier im Fenster
    function markPopColor(color) {
        $("notepop_colors_noteboard").querySelectorAll(".swatch_noteboard").forEach(sw => {
            sw.classList.toggle("swatch_active_noteboard", sw.dataset.color.toLowerCase() === (color || "").toLowerCase());
        });
    }

    renderSwatches($("notepop_colors_noteboard"), STICKY_COLORS, (color) => {
        if (popData) {
            setElementColor([popData], color);       // färbt auch das Papier im Fenster
            return markPopColor(color);
        }
        if (!popMark) return;
        popMark.style.setProperty("--note_color", color);
        noteColor = color;
        popPaper.style.backgroundColor = color;
        markPopColor(color);
        syncNoteHost(popMark.parentElement.closest(".el_text_noteboard"));
        markDirty();
    });

    popText.addEventListener("input", () => {
        writePop();
        markDirty();
    });
    popText.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); stopPopEdit(); }   // Strg+Enter = Fertig
    });
    notePop.addEventListener("mouseenter", () => clearTimeout(popHideTimer));
    notePop.addEventListener("mouseleave", () => { if (!popPinned) schedulePopHide(); });
    notePop.addEventListener("pointerdown", (e) => { e.stopPropagation(); popPinned = true; updateToolbar(); });
    $("notepop_edit_noteboard").addEventListener("click", startPopEdit);
    $("notepop_done_noteboard").addEventListener("click", () => {
        const empty = popMark && !popText.textContent.trim();
        stopPopEdit();
        if (empty) return hidePop();                 // leere Notiz im Text -> wird entfernt
        showToast("Notiz übernommen – „Speichern“ sichert sie.", "success");
    });
    // Ziehgriff an der Ecke: Breite des Fensters und Höhe des Textbereichs ändern (links oben bleibt stehen)
    const popGrip = $("notepop_grip_noteboard");
    let popResize = null;
    popGrip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        popPinned = true;
        updateToolbar();
        popGrip.setPointerCapture(e.pointerId);
        popResize = { x: e.clientX, y: e.clientY, w: notePop.offsetWidth, h: popText.offsetHeight };
    });
    popGrip.addEventListener("pointermove", (e) => {
        if (!popResize) return;
        const host = notePop.parentElement;
        const maxW = Math.max(POP_MIN_W, host.clientWidth - notePop.offsetLeft - 4);
        const w = Math.round(clamp(popResize.w + e.clientX - popResize.x, POP_MIN_W, maxW));
        const h = Math.round(Math.max(POP_MIN_H, popResize.h + e.clientY - popResize.y));
        applyPopSize({ w, h });
    });
    const endPopResize = () => {
        if (!popResize) return;
        popResize = null;
        storePopSize(notePop.offsetWidth, popText.offsetHeight);
    };
    popGrip.addEventListener("pointerup", endPopResize);
    popGrip.addEventListener("pointercancel", endPopResize);
    popGrip.addEventListener("dblclick", () => {         // Doppelklick: wieder Standardgröße
        applyPopSize({});
        storePopSize(0, 0);
        placePop();
    });

    // =====================================================================================================
    //   Großansicht eines Bildes (Lupe in der Leiste oder Doppelklick): ans Fenster angepasst,
    //   Klick aufs Bild = doppelt so groß (scrollen)
    // =====================================================================================================

    const bigImg = $("bigimg_noteboard");
    const bigImgPic = $("bigimg_img_noteboard");
    const bigImgScroll = $("bigimg_scroll_noteboard");

    // Bildgröße setzen: eingepasst bzw. doppelt so groß wie eingepasst
    function sizeBigImage() {
        const nw = bigImgPic.naturalWidth, nh = bigImgPic.naturalHeight;
        if (!nw || !nh) return;
        const availW = bigImgScroll.clientWidth - 48, availH = bigImgScroll.clientHeight - 48;   // Innenabstand
        let scale = Math.min(availW / nw, availH / nh);   // ans Fenster angepasst (auch kleine Bilder)
        if (bigImg.classList.contains("bigimg_full_noteboard")) scale *= 2;
        bigImgPic.style.width = Math.round(nw * scale) + "px";
        bigImgPic.style.height = Math.round(nh * scale) + "px";
    }

    function showBigImage(data) {
        if (!data.src) return;
        bigImg.classList.remove("bigimg_full_noteboard");
        bigImgPic.style.width = bigImgPic.style.height = "";
        bigImg.classList.remove("hidden_base");
        bigImgPic.onload = sizeBigImage;
        bigImgPic.src = data.src;
        if (bigImgPic.complete) sizeBigImage();
        $("bigimg_hint_noteboard").textContent = "Klick aufs Bild = doppelt so groß · Esc oder Klick daneben = schließen";
    }

    function hideBigImage() {
        bigImg.classList.add("hidden_base");
        bigImgPic.removeAttribute("src");
    }
    const bigImgOpen = () => !bigImg.classList.contains("hidden_base");

    bigImg.addEventListener("pointerdown", (e) => e.stopPropagation());
    bigImg.addEventListener("click", (e) => {
        if (e.target !== bigImgPic) return hideBigImage();          // daneben (oder ×) = schließen
        // Eingepasst <-> doppelt so groß; beim Vergrößern die angeklickte Stelle in die Mitte holen
        const box = bigImgPic.getBoundingClientRect();
        const fx = (e.clientX - box.left) / box.width, fy = (e.clientY - box.top) / box.height;
        const full = bigImg.classList.toggle("bigimg_full_noteboard");
        sizeBigImage();
        $("bigimg_hint_noteboard").textContent = full
            ? "Scrollen zum Lesen · Klick aufs Bild = wieder ganz · Esc oder Klick daneben = schließen"
            : "Klick aufs Bild = doppelt so groß · Esc oder Klick daneben = schließen";
        if (full) {
            const img = bigImgPic.getBoundingClientRect(), view = bigImgScroll.getBoundingClientRect();
            bigImgScroll.scrollLeft += img.left + fx * img.width - (view.left + view.width / 2);
            bigImgScroll.scrollTop += img.top + fy * img.height - (view.top + view.height / 2);
        }
    });
    window.addEventListener("resize", () => { if (bigImgOpen()) sizeBigImage(); });
    // Solange die Großansicht offen ist, gehören die Tasten ihr (Entf soll z. B. nicht das Bild löschen)
    document.addEventListener("keydown", (e) => {
        if (!bigImgOpen()) return;
        e.stopImmediatePropagation();
        if (e.key === "Escape") { e.preventDefault(); hideBigImage(); }
    }, true);

    $("notepop_dup_noteboard").addEventListener("click", () => {
        if (!popData) return;
        const id = popData.id;
        hidePop();
        duplicateElements([id]);
    });
    $("notepop_remove_noteboard").addEventListener("click", () => {
        if (popData) {
            const id = popData.id;
            hidePop();
            removeElement(id);
            return showToast("Notizblatt gelöscht.", "success");
        }
        if (!popMark) return;
        const mark = popMark;
        popMark = null;                              // nicht noch einmal prüfen
        stopPopEdit();
        hidePop();
        unwrapMark(mark);
        showToast("Notiz entfernt.", "success");
    });

    // =====================================================================================================
    //                                      Verschieben / Skalieren / Drehen
    // =====================================================================================================

    let gesture = null; // { kind: "move" | "resize" | "rotate" | "end", ... }
    let snapNode = null; // Element, an dem die Pfeilspitze gerade einrasten würde (leuchtet)

    function onElementPointerDown(e, data) {
        // Infinity Board: Leertaste, Hand oder mittlere Maustaste verschieben die Fläche – auch über Elementen
        if (INFINITY && (spaceDown || tool.name === "hand" || e.button === 1)) return startPan(e);
        if (e.button !== 0) return;
        const handle = e.target.closest("[data-handle]");

        // Im Bearbeitungsmodus: Klicks in den Text normal durchlassen (Text markieren)
        if (!handle && editingId === data.id && e.target.closest(".el_text_noteboard")) return;

        e.preventDefault();
        e.stopPropagation();
        closePopovers();
        if (tool.name !== "select") setTool("select");

        // Shift/Strg+Klick: Mehrfachauswahl ändern (nur Infinity Board); Klick in eine bestehende Mehrfachauswahl: Gruppe ziehen
        if (INFINITY && (e.shiftKey || e.ctrlKey || e.metaKey)) {
            toggleSelect(data.id);
            if (!selection.has(data.id)) return;
        } else if (!(selection.size > 1 && selection.has(data.id))) {
            select(data.id);
        }

        const node = nodes.get(data.id);
        node.setPointerCapture(e.pointerId);
        const p = boardPoint(e);
        const start = { x: data.x, y: data.y, w: data.w, h: data.h, rot: data.rot, px: p.x, py: p.y };

        if (!handle) {
            // Alle ausgewählten Elemente ziehen mit (Startpositionen merken)
            const group = [...selection].map(byId).filter(Boolean).map(item => ({ item, x: item.x, y: item.y }));
            // Klick (ohne Ziehen) auf eine Notiz im Text öffnet sie – siehe onPointerUp
            const mark = e.shiftKey || e.ctrlKey || e.metaKey ? null : e.target.closest(".textnote_base");
            gesture = { kind: "move", data, start, group, moved: false, mark };
        } else if (handle.dataset.handle === "tail" || handle.dataset.handle === "tip") {
            const ends = worldEnds(data);
            gesture = { kind: "end", data, start, end: handle.dataset.handle, tail: ends.tail, tip: ends.tip };
        } else if (handle.dataset.handle === "rotate") {
            gesture = { kind: "rotate", data, start, cx: data.x + data.w / 2, cy: data.y + data.h / 2 };
        } else {
            const pos = handle.dataset.handle;
            gesture = { kind: "resize", data, start, sx: pos.includes("e") ? 1 : -1, sy: pos.includes("s") ? 1 : -1 };
        }
        node.classList.add("dragging_noteboard");
    }

    function onPointerMove(e) {
        if (!gesture) return;
        const { data, start } = gesture;
        const p = boardPoint(e);

        if (gesture.kind === "move") {
            if (!gesture.moved && Math.hypot(p.x - start.px, p.y - start.py) < 3) return;
            if (!gesture.moved && popData) hideStickyPop();
            gesture.moved = true;
            // Gruppe bleibt als Ganzes im Board (links/rechts/oben)
            const minX = Math.min(...gesture.group.map(g => g.x));
            const maxX = Math.max(...gesture.group.map(g => g.x + g.item.w));
            const minY = Math.min(...gesture.group.map(g => g.y));
            const lowX = -Math.max(0, minX);           // Schräge Pfeile dürfen etwas über den Rand ragen
            const dx = INFINITY ? p.x - start.px : clamp(p.x - start.px, lowX, Math.max(lowX, viewWidth() - maxX));
            const dy = INFINITY ? p.y - start.py : Math.max(-Math.max(0, minY), p.y - start.py);
            const moving = new Set(gesture.group.map(g => g.item.id));
            gesture.group.forEach(g => {
                g.item.x = Math.round(g.x + dx);
                g.item.y = Math.round(g.y + dy);
                // Pfeil allein verschoben -> Spitze löst sich; zieht sein Ziel mit, bleibt sie dran
                detachEnds(g.item, moving);
            });
            // Erst alle verschieben, dann zeichnen – sonst rechnen angedockte Pfeile mit alten Positionen
            gesture.group.forEach(g => { if (g.item !== data) updateNode(g.item); });
            autoScroll(e);
            if (gesture.group.length > 1) {
                updateNode(data);
                updateToolbar();
                return updateBoardSize();
            }
        }

        if (gesture.kind === "end") {
            // Ein Ende ziehen, das andere bleibt stehen. Beide Enden rasten an Elementen ein (Alt = frei).
            let point = p;
            const snap = !e.altKey ? findSnap(p, data) : null;
            if (snap) point = anchorPoint(snap.target, snap.u, snap.v);
            gesture.snap = snap;
            highlightSnap(snap && nodes.get(snap.target.id));
            if (gesture.end === "tip") gesture.tip = point;
            else gesture.tail = point;
            setEnds(data, gesture.tail, gesture.tip);
            delete data[END_KEY[gesture.end]];
            autoScroll(e);
        }

        if (gesture.kind === "rotate") {
            let angle = Math.atan2(p.y - gesture.cy, p.x - gesture.cx) * 180 / Math.PI + 90;
            if (e.shiftKey) angle = Math.round(angle / 15) * 15;
            else {
                // Leicht an 0/90/180/270 einrasten
                const snap = Math.round(angle / 90) * 90;
                if (Math.abs(angle - snap) < 4) angle = snap;
            }
            data.rot = Math.round(((angle % 360) + 360) % 360);
            detachEnds(data);
        }

        if (gesture.kind === "resize") {
            const rad = start.rot * Math.PI / 180;
            const cos = Math.cos(rad), sin = Math.sin(rad);
            const dx = p.x - start.px, dy = p.y - start.py;
            // Mausbewegung in die (gedrehten) Achsen des Elements umrechnen
            const lx = dx * cos + dy * sin;
            const ly = -dx * sin + dy * cos;
            let w = Math.max(MIN_SIZE, start.w + gesture.sx * lx);
            let h = Math.max(MIN_SIZE, start.h + gesture.sy * ly);

            // Bilder immer im Seitenverhältnis, andere Elemente mit gedrückter Shift-Taste
            if (data.type === "image" || e.shiftKey) {
                const scale = Math.max(w / start.w, h / start.h);
                w = Math.max(MIN_SIZE, start.w * scale);
                h = Math.max(MIN_SIZE, start.h * scale);
            }
            // Bild in einer Zeile: höchstens 1024×768 und nicht breiter als der Text
            if (inRow(data) && data.type === "image") {
                const limit = Math.min(1, IMAGE_MAX_W / w, IMAGE_MAX_H / h, Math.max(MIN_SIZE, viewWidth() - 8) / w);
                w *= limit;
                h *= limit;
            }

            // Gegenüberliegende Ecke bleibt fest: Mittelpunkt entsprechend verschieben
            const dw = w - start.w, dh = h - start.h;
            const mx = gesture.sx * dw / 2, my = gesture.sy * dh / 2;
            const cx = start.x + start.w / 2 + mx * cos - my * sin;
            const cy = start.y + start.h / 2 + mx * sin + my * cos;
            data.w = Math.round(w);
            data.h = Math.round(h);
            data.x = Math.round(cx - w / 2);
            data.y = Math.round(cy - h / 2);
            detachEnds(data);
        }

        updateNode(data);
        updateToolbar();
        updateBoardSize();
    }

    function onPointerUp() {
        if (!gesture) return;
        const { data, kind, moved, snap } = gesture;
        const markOf = gesture.mark;
        nodes.get(data.id)?.classList.remove("dragging_noteboard");
        if (kind === "end") {
            highlightSnap(null);
            if (snap) data[END_KEY[gesture.end]] = { id: snap.target.id, u: round1(snap.u * 100) / 100, v: round1(snap.v * 100) / 100 };
        } else if (!INFINITY) {
            if (data.x < 0) data.x = 0;
            if (data.y < 0) data.y = 0;
        }
        updateNode(data);
        const clickedMini = kind === "move" && !moved && isMini(data);
        gesture = null;
        if (inRow(data) && kind === "move" && moved) placeInRow(data, data.y + data.h / 2);   // in die Zeile darunter bzw. neue Zeile
        else if (inRow(data) && kind === "resize") layoutRow(data.row);
        if (kind !== "move" || moved) {
            markDirty();
            anchorAll();                     // neuer Platz -> neuer Absatz
        }
        if (clickedMini) showStickyPop(data, { pinned: true });   // Klick auf ein kleines Notizblatt hält die Vorschau offen
        const mark = kind === "move" && !moved && !clickedMini ? markOf : null;
        updateToolbar();
        updateBoardSize();
        if (mark && mark.isConnected) showTextNote(mark, true);
    }

    function highlightSnap(node) {
        if (snapNode === node) return;
        snapNode?.classList.remove("snap_target_noteboard");
        snapNode = node || null;
        snapNode?.classList.add("snap_target_noteboard");
    }

    // Beim Ziehen an den unteren/oberen Rand automatisch scrollen
    function autoScroll(e) {
        if (INFINITY) return;                        // Fläche verschiebt man dort selbst (Leertaste, Hand, Mausrad)
        const rect = scroll.getBoundingClientRect();
        if (e.clientY > rect.bottom - 40) scroll.scrollTop += 14;
        else if (e.clientY < rect.top + 40) scroll.scrollTop -= 14;
    }

    // Board wächst nach unten mit (unendliche Fläche). Ragt ein Element rechts hinaus (z. B. nach dem Skalieren),
    // wird das Board breiter -> unten erscheint eine Scrollleiste. Das Dokument behält die sichtbare Breite.
    function updateBoardSize() {
        if (INFINITY) return;                        // Unendliche Fläche – keine Größe
        const maxBottom = elements.reduce((max, e) => Math.max(max, e.y + Math.max(e.w, e.h)), 0);
        const maxRight = elements.reduce((max, e) => Math.max(max, e.x + Math.max(e.w, e.h)), 0);
        const height = Math.max(scroll.clientHeight, maxBottom + 240);
        board.style.minHeight = height + "px";
        doc.style.minHeight = height + "px";
        const wider = maxRight > viewWidth();
        board.style.minWidth = wider ? (maxRight + 40) + "px" : "";
        doc.style.width = wider ? viewWidth() + "px" : "";
    }

    // =====================================================================================================
    //                                      Element-Werkzeugleiste
    // =====================================================================================================

    // Ausgewählte Elemente (eins oder mehrere) – die Leiste wirkt immer auf alle, soweit es zum Element passt
    const selectedList = () => [...selection].map(byId).filter(Boolean);
    const colorTargets = () => selectedList().filter(d => d.type !== "image");
    const fillTargets = () => selectedList().filter(isFillable);
    const borderTargets = () => selectedList().filter(d => d.type === "text");

    function renderToolbarColors() {
        const colorable = colorTargets();
        const noColor = !colorable.length;
        $("el_colors_noteboard").classList.toggle("hidden_base", noColor);
        $("el_custom_color_noteboard").closest("label").classList.toggle("hidden_base", noColor);
        $("el_color_sep_noteboard").classList.toggle("hidden_base", noColor);
        $("el_fill_wrap_noteboard").classList.toggle("hidden_base", !fillTargets().length);
        $("el_border_wrap_noteboard").classList.toggle("hidden_base", !borderTargets().length);
        $("el_count_noteboard").classList.toggle("hidden_base", selection.size < 2);
        $("el_count_noteboard").textContent = `${selection.size} ausgewählt`;
        if (noColor) return;

        // Nur Notizblätter -> Papierfarben, sonst die allgemeinen Farben
        const colors = colorable.every(d => d.type === "sticky") ? STICKY_COLORS : ELEMENT_COLORS;
        renderSwatches($("el_colors_noteboard"), colors, (color) => setElementColor(colorTargets(), color));
        $("el_custom_color_noteboard").value = toSixDigitHex(colorable[0].color);
        const fillable = fillTargets();
        if (fillable.length) {
            renderSwatches($("el_fill_colors_noteboard"), ELEMENT_COLORS, (color) => setElementFill(fillTargets(), color));
            $("el_fill_custom_noteboard").value = toSixDigitHex(isHexColor(fillable[0].fill) ? fillable[0].fill : fillable[0].color);
        }
        const framable = borderTargets();
        if (framable.length) {
            renderSwatches($("el_border_colors_noteboard"), ELEMENT_COLORS, (color) => setElementBorder(borderTargets(), color));
            $("el_border_custom_noteboard").value = toSixDigitHex(isHexColor(framable[0].border) ? framable[0].border : framable[0].color);
        }
        markActiveSwatch();
    }

    // Gemeinsamer Wert aller Elemente (oder undefined, wenn sie sich unterscheiden)
    function sharedValue(list, key) {
        if (!list.length) return undefined;
        const first = (list[0][key] || "").toLowerCase();
        return list.every(d => (d[key] || "").toLowerCase() === first) ? first : undefined;
    }

    // Markiert die Farbe, die alle ausgewählten Elemente gemeinsam haben
    function markActiveSwatch() {
        const mark = (box, value) => box.querySelectorAll(".swatch_noteboard").forEach(sw => {
            sw.classList.toggle("swatch_active_noteboard", value !== undefined && sw.dataset.color.toLowerCase() === value);
        });
        const fill = sharedValue(fillTargets(), "fill");
        const border = sharedValue(borderTargets(), "border");
        mark($("el_colors_noteboard"), sharedValue(colorTargets(), "color"));
        mark($("el_fill_colors_noteboard"), fill);
        mark($("el_border_colors_noteboard"), border);
        document.querySelectorAll("[data-fill]").forEach(btn => {
            btn.classList.toggle("pop_btn_active_noteboard", btn.dataset.fill === "none" ? fill === "none" : fill === "");
        });
        $("el_border_none_noteboard").classList.toggle("pop_btn_active_noteboard", border === "");
    }

    // Innenfarbe von Formen: Farbe, "none" (keine Füllung) oder null (Standard: Randfarbe, leicht durchsichtig)
    function setElementFill(list, fill) {
        list.forEach(data => {
            if (fill) data.fill = fill;
            else delete data.fill;
            updateNode(data);
        });
        markActiveSwatch();
        markDirty();
    }

    // Rand von Textfeldern: Farbe oder null (kein Rand)
    function setElementBorder(list, border) {
        list.forEach(data => {
            if (border) data.border = border;
            else delete data.border;
            updateNode(data);
        });
        markActiveSwatch();
        markDirty();
    }

    function toSixDigitHex(color) {
        if (!isHexColor(color)) return "#ffffff";
        if (color.length === 4) return "#" + [...color.slice(1)].map(c => c + c).join("");
        return color.slice(0, 7);
    }

    function setElementColor(list, color) {
        list.forEach(data => {
            data.color = color;
            if (data.type === "sticky") stickyColor = color;
            updateNode(data);
            if (popData === data) popPaper.style.backgroundColor = color;
        });
        markActiveSwatch();
        markDirty();
    }

    function updateToolbar() {
        const selected = [...selection].map(id => nodes.get(id)).filter(Boolean);
        if (!selected.length) return toolbar.classList.add("hidden_base");
        // Fenster dieses Notizblatts ist offen -> Werkzeuge stehen unten im Fenster (wie bei Notizen im Text)
        if (popPinned && popData && selection.size === 1 && selection.has(popData.id)) return toolbar.classList.add("hidden_base");
        toolbar.classList.remove("hidden_base");
        // Lupe nur bei genau einem Bild
        $("el_zoom_noteboard").classList.toggle("hidden_base", !(selected.length === 1 && byId(selectedId)?.type === "image"));

        // Über dem Element bzw. über der ganzen Gruppe (Leiste liegt im Board bzw. im Infinity Board über der Fläche)
        const host = toolbar.parentElement;
        const boardRect = host.getBoundingClientRect();
        const rects = selected.map(n => n.getBoundingClientRect());
        const rect = {
            left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)),
            top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)),
        };
        rect.width = rect.right - rect.left;
        const tbW = toolbar.offsetWidth, tbH = toolbar.offsetHeight;

        let top = rect.top - boardRect.top - tbH - 40;                 // Platz für den Dreh-Griff
        if (top < 4) top = rect.bottom - boardRect.top + 14;           // Kein Platz oben -> unten anzeigen
        let left = rect.left - boardRect.left + rect.width / 2 - tbW / 2;
        left = clamp(left, 4, Math.max(4, host.clientWidth - tbW - 4));

        toolbar.style.top = top + "px";
        toolbar.style.left = left + "px";
    }

    toolbar.addEventListener("mousedown", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
    toolbar.addEventListener("pointerdown", (e) => e.stopPropagation());
    // Aktionen gelten für alle ausgewählten Elemente (Reihenfolge untereinander bleibt erhalten)
    toolbar.querySelectorAll("[data-action]").forEach(btn => {
        btn.addEventListener("click", () => {
            const list = [...selection].map(byId).filter(Boolean).sort((a, b) => a.z - b.z);
            if (!list.length) return;
            switch (btn.dataset.action) {
                case "front": list.forEach(data => { data.z = topZ(); }); break;
                case "back":
                    elements.forEach(e => { e.z += list.length; });
                    list.forEach((data, i) => { data.z = i + 1; });
                    break;
                case "duplicate": return duplicateElements(list.map(d => d.id));
                case "zoom": return showBigImage(list[0]);
                case "delete": return deleteSelection();
            }
            elements.forEach(updateNode);
            markDirty();
        });
    });
    $("el_custom_color_noteboard").addEventListener("input", (e) => setElementColor(colorTargets(), e.target.value));
    $("el_fill_custom_noteboard").addEventListener("input", (e) => setElementFill(fillTargets(), e.target.value));
    document.querySelectorAll("[data-fill]").forEach(btn => {
        btn.addEventListener("click", () => setElementFill(fillTargets(), btn.dataset.fill === "none" ? "none" : null));
    });
    $("el_border_custom_noteboard").addEventListener("input", (e) => setElementBorder(borderTargets(), e.target.value));
    $("el_border_none_noteboard").addEventListener("click", () => setElementBorder(borderTargets(), null));

    function deleteSelection() {
        const ids = [...selection];
        deselect();
        ids.forEach(removeElement);
        if (ids.length > 1) showToast(`${ids.length} Elemente gelöscht.`, "success");
    }

    // =====================================================================================================
    //                                      Werkzeuge (linke Leiste)
    // =====================================================================================================

    const STATUS_TEXT = {
        sticky: "Klicke auf das Board, um ein Notizblatt zu platzieren · Esc zum Abbrechen",
        text: "Klicke auf das Board, um ein Textfeld zu platzieren · Esc zum Abbrechen",
        shape: "Klicke auf das Board, um die Form zu platzieren · Esc zum Abbrechen",
        marquee: "Rahmen um die Elemente aufziehen · Shift/Strg+Klick wählt einzeln dazu · Esc zum Abbrechen",
        hand: "Fläche ziehen zum Verschieben · Esc beendet",
    };

    function setTool(name, options = {}) {
        tool = { name, ...options };
        if (name !== "select") deselect();
        const placing = name !== "select" && name !== "hand";
        if (INFINITY) {
            scroll.classList.toggle("placing_infinity", placing);
            scroll.classList.toggle("hand_infinity", name === "hand");
        } else {
            board.classList.toggle("placing_noteboard", placing);
        }
        document.querySelectorAll("[data-tool]").forEach(btn => btn.classList.toggle("tool_on_noteboard", btn.dataset.tool === name));
        setStatus(name === "shape" ? STATUS_TEXT.shape.replace("die Form", `„${SHAPES[options.shape].label}“`) : STATUS_TEXT[name]);
        $("sticky_swatch_noteboard").style.background = stickyColor;
    }

    // ---------------------------------------------------------------- Auswahlrahmen (mehrere Elemente)
    let marquee = null; // { start, box }

    function startMarquee(e) {
        const box = el("div", "marquee_noteboard");
        board.appendChild(box);
        marquee = { start: boardPoint(e), box };
        (INFINITY ? scroll : layer).setPointerCapture(e.pointerId);
        updateMarquee(e);
    }

    function marqueeRect(e) {
        const p = boardPoint(e), s = marquee.start;
        return { x: Math.min(p.x, s.x), y: Math.min(p.y, s.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) };
    }

    function updateMarquee(e) {
        const r = marqueeRect(e);
        Object.assign(marquee.box.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
        autoScroll(e);
    }

    // Alles, was den Rahmen berührt, wird ausgewählt
    function endMarquee(e) {
        const r = marqueeRect(e);
        marquee.box.remove();
        marquee = null;
        const hits = elements.filter(data => {
            const n = rectToBoard(nodes.get(data.id).getBoundingClientRect());
            return n.left < r.x + r.w && n.left + n.width > r.x && n.top < r.y + r.h && n.top + n.height > r.y;
        });
        setTool("select");
        setSelection(hits.map(d => d.id));
        if (hits.length > 1) showToast(`${hits.length} Elemente ausgewählt – zusammen verschieben, duplizieren oder löschen.`, "info");
    }

    window.addEventListener("pointermove", (e) => { if (marquee) updateMarquee(e); });
    window.addEventListener("pointerup", (e) => { if (marquee) endMarquee(e); });

    // Freie Fläche: im Noteboard die Element-Ebene (nur aktiv, solange ein Werkzeug gewählt ist),
    // im Infinity Board die ganze Fläche (dort gibt es kein Dokument darunter)
    const isEmptyCanvas = (target) => target === layer || (INFINITY && (target === scroll || target === board));

    // Klick auf das Board, während ein Werkzeug aktiv ist -> Element platzieren
    (INFINITY ? scroll : layer).addEventListener("pointerdown", (e) => {
        if (!isEmptyCanvas(e.target)) return;
        if (INFINITY && (e.button === 1 || e.button === 2 || spaceDown || tool.name === "hand")) return startPan(e);
        if (e.button !== 0) return;
        if (tool.name === "select") {
            // Infinity Board: Ziehen auf freier Fläche = Auswahlrahmen (wie bei Miro)
            if (!INFINITY) return;
            e.preventDefault();
            closePopovers();
            deselect();
            return startMarquee(e);
        }
        e.preventDefault();
        e.stopPropagation(); // Sonst hebt der globale Klick-Handler die neue Auswahl sofort wieder auf
        if (tool.name === "marquee") return startMarquee(e);
        const p = boardPoint(e);
        let data;

        if (tool.name === "sticky" && !INFINITY) {
            // Noteboard: kleines Notizblatt mit fester Größe in einer Zeile im Text, Inhalt im Zettel-Fenster
            data = addElement({
                type: "sticky", mini: true, x: p.x - MINI_SIZE.w / 2, y: p.y - MINI_SIZE.h / 2, w: MINI_SIZE.w, h: MINI_SIZE.h,
                color: tool.color || stickyColor, rot: round1(Math.random() * 3 - 1.5),
            });
            placeInRow(data, p.y);
            setTool("select");
            select(data.id);
            return showStickyPop(data, { pinned: true, edit: true });
        } else if (tool.name === "sticky" || tool.name === "text") {
            const [w, h] = DEFAULT_SIZE[tool.name];
            data = addElement({
                type: tool.name, x: p.x - w / 2, y: p.y - (tool.name === "text" ? h / 2 : 30), w, h,
                color: tool.name === "sticky" ? (tool.color || stickyColor) : "#ffffff",
                rot: tool.name === "sticky" ? round1(Math.random() * 2 - 1) : 0,   // Notizblätter ganz leicht schief wie echte Zettel
            });
        } else if (tool.name === "shape") {
            const def = SHAPES[tool.shape];
            data = addElement({ type: "shape", shape: tool.shape, x: p.x - def.w / 2, y: p.y - def.h / 2, w: def.w, h: def.h, color: "#40c9ff" });
        }

        setTool("select");
        if (data) {
            if (data.type === "sticky" || data.type === "text") startEdit(data.id);
            else select(data.id);
        }
    });

    // =====================================================================================================
    //                      Infinity Board: Fläche verschieben & zoomen (wie Miro)
    // =====================================================================================================

    let pan = null;          // { x, y, vx, vy } – Fläche wird gerade gezogen
    let spaceDown = false;   // Leertaste gehalten -> Ziehen verschiebt die Fläche

    function applyView() {
        if (!INFINITY) return;
        board.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
        const grid = 24 * view.zoom;                 // Punktraster zoomt und wandert mit
        scroll.style.backgroundSize = `${grid}px ${grid}px`;
        scroll.style.backgroundPosition = `${view.x}px ${view.y}px`;
        $("zoom_reset_infinity").textContent = Math.round(view.zoom * 100) + " %";
        updateToolbar();
        if (popData || popMark) hidePop();
    }

    // Zoomen um einen Punkt (px im sichtbaren Bereich) – der Punkt bleibt unter der Maus stehen
    function zoomAt(zoom, cx, cy) {
        zoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
        view.x = cx - (cx - view.x) * zoom / view.zoom;
        view.y = cy - (cy - view.y) * zoom / view.zoom;
        view.zoom = zoom;
        applyView();
    }

    const zoomCenter = (zoom) => zoomAt(zoom, scroll.clientWidth / 2, scroll.clientHeight / 2);

    // Alles anzeigen: alle Elemente passen in den sichtbaren Bereich (höchstens 100 %)
    function fitView() {
        if (!elements.length) {
            Object.assign(view, { x: 0, y: 0, zoom: 1 });
            return applyView();
        }
        const minX = Math.min(...elements.map(e => e.x)), minY = Math.min(...elements.map(e => e.y));
        const maxX = Math.max(...elements.map(e => e.x + Math.max(e.w, e.h)));
        const maxY = Math.max(...elements.map(e => e.y + Math.max(e.w, e.h)));
        const pad = 60;
        const zoom = clamp(Math.min((scroll.clientWidth - 2 * pad) / Math.max(1, maxX - minX),
                                    (scroll.clientHeight - 2 * pad) / Math.max(1, maxY - minY)), ZOOM_MIN, 1);
        view.zoom = zoom;
        view.x = scroll.clientWidth / 2 - (minX + maxX) / 2 * zoom;
        view.y = scroll.clientHeight / 2 - (minY + maxY) / 2 * zoom;
        applyView();
    }

    function startPan(e) {
        e.preventDefault();
        e.stopPropagation();
        closePopovers();
        pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
        scroll.setPointerCapture(e.pointerId);
        scroll.classList.add("panning_infinity");
    }

    if (INFINITY) {
        window.addEventListener("pointermove", (e) => {
            if (!pan) return;
            view.x = pan.vx + e.clientX - pan.x;
            view.y = pan.vy + e.clientY - pan.y;
            pan.moved = true;
            applyView();
        });
        const endPan = () => {
            if (!pan) return;
            pan = null;
            scroll.classList.remove("panning_infinity");
        };
        window.addEventListener("pointerup", endPan);
        window.addEventListener("pointercancel", endPan);
        // Rechte Maustaste verschiebt die Fläche – auf der freien Fläche kein Kontextmenü
        scroll.addEventListener("contextmenu", (e) => { if (isEmptyCanvas(e.target)) e.preventDefault(); });

        // Mausrad (Rasten) = Zoom wie bei Miro, Strg+Rad / Touchpad-Zwei-Finger-Zoom = Zoom,
        // Touchpad-Wischen = verschieben, Shift+Mausrad = seitlich verschieben
        scroll.addEventListener("wheel", (e) => {
            if (e.target.closest(".el_toolbar_noteboard, .notepop_noteboard")) return;
            e.preventDefault();
            const rect = scroll.getBoundingClientRect();
            const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? scroll.clientHeight : 1;
            const dx = e.deltaX * lines, dy = e.deltaY * lines;
            const notch = e.deltaMode !== 0 || (dx === 0 && Number.isInteger(dy) && Math.abs(dy) >= 50);
            if (e.shiftKey && !e.ctrlKey) {
                view.x -= dy || dx;
                return applyView();
            }
            if (e.ctrlKey || e.metaKey || notch) {
                return zoomAt(view.zoom * Math.exp(-dy * (notch ? 0.0015 : 0.01)), e.clientX - rect.left, e.clientY - rect.top);
            }
            view.x -= dx;
            view.y -= dy;
            applyView();
        }, { passive: false });

        $("zoom_in_infinity").addEventListener("click", () => zoomCenter(view.zoom * 1.25));
        $("zoom_out_infinity").addEventListener("click", () => zoomCenter(view.zoom / 1.25));
        $("zoom_reset_infinity").addEventListener("click", () => zoomCenter(1));
        $("zoom_fit_infinity").addEventListener("click", fitView);

        document.addEventListener("keydown", (e) => {
            const typing = e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName);
            if (typing || window.VZ.isModalOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === " ") {
                e.preventDefault();                  // Seite nicht scrollen
                if (!spaceDown) scroll.classList.add("hand_infinity");
                spaceDown = true;
            }
            if (e.key === "+" || e.key === "=") zoomCenter(view.zoom * 1.25);
            if (e.key === "-") zoomCenter(view.zoom / 1.25);
            if (e.key === "0") zoomCenter(1);
            if (e.key === "1") fitView();
            if (e.key.toLowerCase() === "h") setTool(tool.name === "hand" ? "select" : "hand");
        });
        document.addEventListener("keyup", (e) => {
            if (e.key !== " ") return;
            spaceDown = false;
            if (tool.name !== "hand") scroll.classList.remove("hand_infinity");
        });
        window.addEventListener("blur", () => {
            spaceDown = false;
            if (tool.name !== "hand") scroll.classList.remove("hand_infinity");
        });
        document.querySelector('[data-tool="hand"]').addEventListener("click", () => {
            closePopovers();
            setTool(tool.name === "hand" ? "select" : "hand");
        });
    }

    // Sticky-Farben & Formen-Liste aufbauen
    renderSwatches($("sticky_colors_noteboard"), STICKY_COLORS, (color) => {
        stickyColor = color;
        closePopovers();
        setTool("sticky", { color });
    });
    $("sticky_custom_noteboard").addEventListener("change", (e) => {
        stickyColor = e.target.value;
        closePopovers();
        setTool("sticky", { color: stickyColor });
    });

    Object.entries(SHAPES).forEach(([key, def]) => {
        const btn = el("button", "pop_btn_noteboard");
        btn.type = "button";
        btn.append(iconEl(def.icon), document.createTextNode(" " + def.label));
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
            closePopovers();
            setTool("shape", { shape: key });
        });
        $("shape_list_noteboard")?.appendChild(btn);       // Formen nur im Infinity Board
    });

    document.querySelector('[data-tool="select"]').addEventListener("click", () => setTool("select"));
    document.querySelector('[data-tool="marquee"]')?.addEventListener("click", () => {
        closePopovers();
        setTool(tool.name === "marquee" ? "select" : "marquee");
    });
    document.querySelector('[data-tool="text"]')?.addEventListener("click", () => {
        closePopovers();
        setTool(tool.name === "text" ? "select" : "text");
    });

    // =====================================================================================================
    //                                      Bilder (max. 1280×720, möglichst klein)
    // =====================================================================================================

    function loadImageFile(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load")); };
            img.src = url;
        });
    }

    function hasTransparency(ctx, w, h) {
        const pixels = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 255) return true;
        }
        return false;
    }

    // Verkleinert auf max. 1280×720 und wählt das kleinste Format (WebP, sonst JPEG/PNG)
    async function compressImage(file) {
        const img = await loadImageFile(file);
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) throw new Error("size");

        const scale = Math.min(1, IMAGE_MAX_W / iw, IMAGE_MAX_H / ih);
        const w = Math.max(1, Math.round(iw * scale));
        const h = Math.max(1, Math.round(ih * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);

        const transparent = hasTransparency(ctx, w, h);
        const candidates = [];
        const webp = canvas.toDataURL("image/webp", IMAGE_QUALITY);
        if (webp.startsWith("data:image/webp")) candidates.push(webp);
        if (transparent) {
            if (!candidates.length) candidates.push(canvas.toDataURL("image/png"));
        } else {
            candidates.push(canvas.toDataURL("image/jpeg", IMAGE_QUALITY));
        }
        const src = candidates.reduce((best, c) => (c.length < best.length ? c : best));
        const bytes = Math.round((src.length - src.indexOf(",") - 1) * 3 / 4);
        return { src, w, h, bytes, resized: scale < 1 };
    }

    async function insertImage(file, point) {
        if (!file || !file.type.startsWith("image/")) return showToast("Bitte wähle eine Bilddatei.", "error");
        if (file.size > IMAGE_MAX_FILE) return showToast("Das Bild ist zu groß (max. 25 MB).", "error");

        setStatus("Bild wird verkleinert …");
        try {
            const result = await compressImage(file);

            // Anzeigegröße: passt in den sichtbaren Bereich, später frei skalierbar
            let dispW = Math.min(result.w, 480, INFINITY ? 480 : viewWidth() * 0.6);
            let dispH = dispW * result.h / result.w;
            if (dispH > 360) { dispH = 360; dispW = dispH * result.w / result.h; }

            const center = point || (INFINITY ? {
                x: (scroll.clientWidth / 2 - view.x) / view.zoom,      // Mitte des sichtbaren Ausschnitts
                y: (scroll.clientHeight / 2 - view.y) / view.zoom,
            } : {
                x: scroll.scrollLeft + scroll.clientWidth / 2,
                y: scroll.scrollTop + scroll.clientHeight / 2,
            });
            const data = addElement({
                type: "image", src: result.src, iw: result.w, ih: result.h,
                x: center.x - dispW / 2, y: center.y - dispH / 2, w: Math.round(dispW), h: Math.round(dispH),
            });
            if (!INFINITY) {
                // Noteboard: Bild bekommt eine Zeile im Text – an der Stelle, an der es abgelegt wurde,
                // sonst unter dem Absatz mit dem Cursor bzw. am Ende des Dokuments
                let y = point ? point.y : Infinity;
                const caret = savedRange && editableHost(savedRange.startContainer) === doc ? savedRange.startContainer : null;
                if (!point && caret) {
                    let block = caret;
                    while (block.parentNode && block.parentNode !== doc) block = block.parentNode;
                    if (block.parentNode === doc) y = boxOf(block).bottom;
                }
                if (!point) data.x = 36;                // bündig mit dem Text
                placeInRow(data, y);
            }
            setTool("select");
            select(data.id);
            showToast(`Bild eingefügt – ${result.w}×${result.h} px, ${Math.max(1, Math.round(result.bytes / 1024))} KB`, "success");
        } catch {
            setStatus("");
            showToast("Das Bild konnte nicht gelesen werden.", "error");
        }
    }

    $("image_btn_noteboard").addEventListener("click", () => {
        closePopovers();
        $("image_input_noteboard").click();
    });
    $("image_input_noteboard").addEventListener("change", (e) => {
        insertImage(e.target.files[0]);
        e.target.value = "";
    });

    // =====================================================================================================
    //                    Word-Datei (.docx) einlesen – nur der Inhalt wird ins Dokument kopiert
    // =====================================================================================================

    // mammoth.js erst beim ersten Gebrauch laden (ca. 400 KB, liegt lokal im Projekt)
    let mammothLaden = null;
    function ladeMammoth() {
        if (window.mammoth) return Promise.resolve(window.mammoth);
        if (!mammothLaden) {
            mammothLaden = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = $("word_btn_noteboard").dataset.src;
                script.onload = () => resolve(window.mammoth);
                script.onerror = () => { mammothLaden = null; reject(new Error("mammoth")); };
                document.head.appendChild(script);
            });
        }
        return mammothLaden;
    }

    // Fügt HTML an der Cursor-Position im Dokument ein, sonst am Ende des Dokuments
    function insertIntoDocument(html) {
        const host = savedRange && editableHost(savedRange.startContainer);
        if (host === doc && savedRange.startContainer.isConnected) {
            doc.focus({ preventScroll: true });
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(savedRange);
            document.execCommand("insertHTML", false, html);
        } else {
            doc.insertAdjacentHTML("beforeend", html);
        }
        markDirty();
    }

    // Cursor an den Anfang eines Knotens setzen (z. B. in eine Tabellenzelle)
    function placeCaret(node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        savedRange = range.cloneRange();
    }

    // =====================================================================================================
    //                                      Tabellen (im Dokument)
    // =====================================================================================================

    const TABLE_MAX_COLS = 20;
    const TABLE_MAX_ROWS = 100;

    function newCell(tag) {
        const cell = document.createElement(tag);
        cell.innerHTML = "<br>";                       // damit der Cursor in leere Zellen gesetzt werden kann
        return cell;
    }

    // Zelle, in der der Cursor gerade steht (nur Tabellen im Dokument)
    function currentCell() {
        const node = savedRange && savedRange.startContainer;
        const elNode = node && (node.nodeType === 3 ? node.parentElement : node);
        const cell = elNode && elNode.closest("td, th");
        return cell && doc.contains(cell) ? cell : null;
    }

    function updateTableMenu() {
        const cell = currentCell();
        $("table_actions_noteboard").classList.toggle("table_disabled_noteboard", !cell);
        $("table_hint_noteboard").classList.toggle("hidden_base", !!cell);
    }

    function insertTable() {
        const cols = clamp(parseInt($("table_cols_noteboard").value, 10) || 3, 1, TABLE_MAX_COLS);
        const rows = clamp(parseInt($("table_rows_noteboard").value, 10) || 3, 1, TABLE_MAX_ROWS);
        const head = $("table_head_noteboard").checked;
        $("table_cols_noteboard").value = cols;
        $("table_rows_noteboard").value = rows;

        const table = document.createElement("table");
        table.dataset.neu = "1";
        for (let r = 0; r < rows; r++) {
            const tr = document.createElement("tr");
            for (let c = 0; c < cols; c++) tr.appendChild(newCell(head && r === 0 ? "th" : "td"));
            table.appendChild(tr);
        }
        if (currentCell()) savedRange = null;          // keine Tabelle in der Tabelle -> ans Ende
        insertIntoDocument(table.outerHTML + "<p><br></p>");

        const inserted = doc.querySelector('table[data-neu="1"]');
        if (inserted) {
            inserted.removeAttribute("data-neu");
            doc.focus({ preventScroll: true });
            placeCaret(inserted.querySelector("td, th"));
            inserted.scrollIntoView({ block: "nearest" });
        }
        closePopovers();
        showToast(`Tabelle mit ${cols} × ${rows} eingefügt. Erweitern über das Tabellen-Icon oder mit Tab in der letzten Zelle.`, "success");
    }

    function addRow(cell, below) {
        const tr = cell.parentElement;
        const table = tr.closest("table");
        if (table.rows.length >= TABLE_MAX_ROWS) return showToast(`Höchstens ${TABLE_MAX_ROWS} Zeilen.`, "info");
        const count = Math.max(...[...table.rows].map(r => r.cells.length));
        const row = document.createElement("tr");
        for (let i = 0; i < count; i++) row.appendChild(newCell("td"));
        tr.parentNode.insertBefore(row, below ? tr.nextSibling : tr);
        return row;
    }

    function addColumn(cell, right) {
        const table = cell.closest("table");
        if (Math.max(...[...table.rows].map(r => r.cells.length)) >= TABLE_MAX_COLS) {
            return showToast(`Höchstens ${TABLE_MAX_COLS} Spalten.`, "info");
        }
        const index = cell.cellIndex + (right ? 1 : 0);
        [...table.rows].forEach(row => {
            const tag = row.cells[0] && row.cells[0].tagName === "TH" ? "th" : "td";
            row.insertBefore(newCell(tag), row.cells[index] || null);
        });
    }

    function tableAction(action) {
        const cell = currentCell();
        if (!cell) return showToast("Klicke zuerst in eine Tabellenzelle.", "info");
        const tr = cell.parentElement;
        const table = cell.closest("table");
        const index = cell.cellIndex;
        let focus = cell;

        if (action === "row_above" || action === "row_below") {
            const row = addRow(cell, action === "row_below");
            if (row) focus = row.cells[Math.min(index, row.cells.length - 1)];
        } else if (action === "col_left" || action === "col_right") {
            addColumn(cell, action === "col_right");
            focus = tr.cells[action === "col_right" ? index + 1 : index] || cell;
        } else if (action === "row_delete") {
            if (table.rows.length === 1) return tableAction("table_delete");
            const next = tr.nextElementSibling || tr.previousElementSibling;
            tr.remove();
            focus = next && next.cells[Math.min(index, next.cells.length - 1)];
        } else if (action === "col_delete") {
            if (Math.max(...[...table.rows].map(r => r.cells.length)) === 1) return tableAction("table_delete");
            [...table.rows].forEach(row => row.cells[Math.min(index, row.cells.length - 1)]?.remove());
            [...table.rows].forEach(row => { if (!row.cells.length) row.remove(); });
            focus = tr.isConnected ? tr.cells[Math.min(index, tr.cells.length - 1)] : null;
        } else if (action === "table_delete") {
            const after = table.nextElementSibling;
            table.remove();
            focus = after && doc.contains(after) ? after : null;
        }

        markDirty();
        if (focus && focus.isConnected) {
            doc.focus({ preventScroll: true });
            placeCaret(focus);
        } else {
            savedRange = null;
        }
        updateTableMenu();
        if (action === "table_delete") closePopovers();
    }

    $("table_btn_noteboard").addEventListener("click", updateTableMenu);
    $("table_insert_noteboard").addEventListener("click", insertTable);
    [$("table_cols_noteboard"), $("table_rows_noteboard")].forEach(input => {
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); insertTable(); } });
    });
    document.querySelectorAll("[data-table]").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault());   // Cursor in der Zelle behalten
        btn.addEventListener("click", () => tableAction(btn.dataset.table));
    });

    // Tab / Umschalt+Tab springt zwischen den Zellen; Tab in der letzten Zelle hängt eine neue Zeile an
    doc.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        const sel = window.getSelection();
        if (!sel.rangeCount) return;
        savedRange = sel.getRangeAt(0).cloneRange();
        const cell = currentCell();
        if (!cell) return;
        e.preventDefault();
        const cells = [...cell.closest("table").querySelectorAll("td, th")];
        const i = cells.indexOf(cell);
        let target = cells[i + (e.shiftKey ? -1 : 1)];
        if (!target && !e.shiftKey) {
            const row = addRow(cells[cells.length - 1], true);
            target = row && row.cells[0];
            if (target) markDirty();
        }
        if (target) placeCaret(target);
    });

    async function importWord(file) {
        if (!file) return;
        if (!/\.docx$/i.test(file.name)) {
            return showToast("Bitte eine .docx-Datei wählen. Alte .doc-Dateien vorher in Word als .docx speichern.", "error");
        }
        setStatus("Word-Datei wird eingelesen …");
        let bilder = 0, bilderFehler = 0;
        try {
            const mammoth = await ladeMammoth();
            const ergebnis = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
                // Bilder wie beim Bild-Werkzeug verkleinern (max. 1280×720, kleinstes Format)
                convertImage: mammoth.images.imgElement(async (image) => {
                    try {
                        const blob = new Blob([await image.read()], { type: image.contentType });
                        const bild = await compressImage(blob);
                        bilder++;
                        return { src: bild.src };
                    } catch {
                        bilderFehler++;                    // z. B. EMF/WMF-Grafiken, die der Browser nicht kennt
                        return { src: "" };
                    }
                }),
            });

            const tmp = document.createElement("div");
            tmp.innerHTML = window.VZ.sanitizeHtml(ergebnis.value);
            tmp.querySelectorAll('img[src=""], img:not([src])').forEach(img => img.remove());
            if (!tmp.textContent.trim() && !tmp.querySelector("img")) {
                setStatus("");
                return showToast("Die Word-Datei enthält keinen Text.", "info");
            }
            insertIntoDocument(tmp.innerHTML);
            setStatus("");

            let meldung = `„${file.name}“ eingefügt`;
            if (bilder) meldung += ` – ${bilder} ${bilder === 1 ? "Bild" : "Bilder"}`;
            if (bilderFehler) meldung += `, ${bilderFehler} ${bilderFehler === 1 ? "Grafik" : "Grafiken"} nicht lesbar`;
            showToast(meldung, bilderFehler ? "info" : "success");
        } catch {
            setStatus("");
            showToast("Die Word-Datei konnte nicht gelesen werden.", "error");
        }
    }

    $("word_btn_noteboard").addEventListener("click", () => {
        closePopovers();
        $("word_input_noteboard").click();
    });
    $("word_input_noteboard").addEventListener("change", (e) => {
        importWord(e.target.files[0]);
        e.target.value = "";
    });

    // Bild per Drag & Drop auf das Board
    board.addEventListener("dragover", (e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
            e.preventDefault();
            board.classList.add("drop_target_noteboard");
        }
    });
    board.addEventListener("dragleave", (e) => {
        if (!board.contains(e.relatedTarget)) board.classList.remove("drop_target_noteboard");
    });
    board.addEventListener("drop", (e) => {
        board.classList.remove("drop_target_noteboard");
        const word = !INFINITY && [...e.dataTransfer.files].find(f => /\.docx?$/i.test(f.name));
        if (word) {
            e.preventDefault();
            // Cursor an die Stelle im Dokument setzen, an der losgelassen wurde
            const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY);
            const range = pos ? document.createRange() : document.caretRangeFromPoint?.(e.clientX, e.clientY);
            if (pos) range.setStart(pos.offsetNode, pos.offset);
            savedRange = range && editableHost(range.startContainer) === doc ? range : null;
            return importWord(word);
        }
        const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        insertImage(file, boardPoint(e));
    });

    // Bild aus der Zwischenablage (Strg+V) als Whiteboard-Element einfügen
    document.addEventListener("paste", (e) => {
        if (!page.contains(e.target) && e.target !== document.body) return;
        if (e.target.closest && e.target.closest(".header_noteboard")) return;
        const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        insertImage(file);
    });

    // ---------------------------------------------------------------- Text einfügen: fremde Formatierung entfernen
    // Kopierter Text (z. B. aus Webseiten oder Chats) bringt Schriftart, Zeilenabstand und Ränder an jedem Absatz mit.
    // Die würden den Zeilenabstand-Regler aushebeln -> entfernen. Ebenso die Hintergrundfarbe (Webseiten liefern oft
    // Weiß/Grau mit). Fett, kursiv, Listen und Größe bleiben. Die Schriftfarbe bleibt nur im Haupttext; in Notizen
    // (Notizblätter und Notizen im Text) wird sie entfernt, damit dort eingefügter Text die normale (schwarze) Farbe hat.
    const PASTE_DROP_STYLES = ["font-family", "line-height", "background", "background-color", "margin", "margin-top", "margin-bottom", "margin-left",
                               "margin-right", "padding", "padding-top", "padding-bottom", "padding-left", "padding-right"];

    function cleanPastedHtml(html, dropColor) {
        const parsed = new DOMParser().parseFromString(html, "text/html");
        parsed.body.querySelectorAll("*").forEach(node => {
            if (dropColor) node.removeAttribute("color");          // <font color="…">
            if (node.hasAttribute("style")) {
                PASTE_DROP_STYLES.forEach(prop => node.style.removeProperty(prop));
                if (dropColor) node.style.removeProperty("color");
                if (!node.getAttribute("style").trim()) node.removeAttribute("style");
            }
            node.removeAttribute("bgcolor");                       // alte Hintergrundangabe (z. B. Tabellen)
            // Zeilen-Platzhalter (kopierter Noteboard-Text) nicht mit einfügen – die Zettel kommen ja nicht mit
            if (node.classList && node.classList.contains("row_anchor_base")) return node.remove();
            // Fremde Klassen passen nicht zu Vieazy (eigene Notizen im Text bleiben erhalten)
            if (node.hasAttribute("class") && !node.classList.contains("textnote_base")) node.removeAttribute("class");
        });
        return window.VZ.sanitizeHtml(parsed.body.innerHTML);
    }

    // In Notizen bekommt eingefügter Text immer die Standardfarbe der Notiz (schwarz) – auch wenn der Cursor in
    // farbigem Text steht (sonst würde der Browser die Farbe der Umgebung übernehmen). Blöcke (Absätze, Listen …)
    // bekommen die Farbe direkt, Text dazwischen wird in ein <span> gepackt.
    const PASTE_BLOCKS = new Set(["P", "DIV", "UL", "OL", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TABLE"]);

    function withColor(html, color) {
        const parsed = new DOMParser().parseFromString(html, "text/html");
        const out = parsed.createElement("div");
        let run = null;
        [...parsed.body.childNodes].forEach(child => {
            if (child.nodeType === 1 && PASTE_BLOCKS.has(child.tagName)) {
                run = null;
                child.style.color = color;
                out.appendChild(child);
                return;
            }
            if (!run) {
                run = parsed.createElement("span");
                run.style.color = color;
                out.appendChild(run);
            }
            run.appendChild(child);
        });
        return out.innerHTML;
    }

    const escapeText = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");

    document.addEventListener("paste", (e) => {
        const host = editableHost(e.target);
        if (!host || !page.contains(host)) return;
        if ([...(e.clipboardData?.files || [])].some(f => f.type.startsWith("image/"))) return;   // Bild: siehe oben
        const html = e.clipboardData?.getData("text/html");
        // Notiz im Text / Notizblatt im Fenster (popText) oder direkt auf dem Notizblatt
        const isNote = host === popText || !!host.closest(".paper_sticky_base");
        if (isNote) {
            const text = e.clipboardData?.getData("text/plain") || "";
            const clean = html ? cleanPastedHtml(html, true) : escapeText(text);
            if (!clean) return;
            e.preventDefault();
            document.execCommand("insertHTML", false, withColor(clean, getComputedStyle(host).color));
            return;
        }
        if (!html) return;                                       // Reiner Text: Browser fügt normal ein
        e.preventDefault();
        document.execCommand("insertHTML", false, cleanPastedHtml(html, false));
    });

    // Mitgebrachten Zeilenabstand aus Absätzen entfernen, damit der Regler überall wirkt (auch in alten Notizen)
    function stripLineHeight(root) {
        root.querySelectorAll("[style]").forEach(node => {
            if (!node.style.lineHeight) return;
            node.style.removeProperty("line-height");
            if (!node.getAttribute("style").trim()) node.removeAttribute("style");
        });
    }

    // =====================================================================================================
    //                                      Text bearbeiten (rechte Leiste)
    // =====================================================================================================

    document.execCommand("styleWithCSS", false, true);

    // Bearbeitbarer Bereich, in dem ein Knoten liegt (Dokument oder Element-Text)
    function editableHost(node) {
        const elNode = node && (node.nodeType === 3 ? node.parentElement : node);
        return elNode ? elNode.closest("#document_noteboard, .el_text_noteboard[contenteditable='true'], .notepop_text_noteboard[contenteditable='true']") : null;
    }

    document.addEventListener("selectionchange", () => {
        const sel = window.getSelection();
        if (!sel.rangeCount || !editableHost(sel.anchorNode)) return;
        savedRange = sel.getRangeAt(0).cloneRange();
        updateFormatState();
    });

    // Stellt die letzte Textauswahl wieder her (Farbwähler & Pop-ups nehmen sonst den Fokus)
    function restoreSelection() {
        // Ausgewähltes Element ohne Textauswahl -> gesamten Text des Elements formatieren
        const data = byId(selectedId);
        const rangeHost = savedRange && editableHost(savedRange.startContainer);
        // Kleines Notizblatt ausgewählt, aber nicht im Zettel-Fenster markiert -> dort bearbeiten, ganzer Text
        if (data && isMini(data) && rangeHost !== popText) {
            showStickyPop(data, { pinned: true, edit: true });
            const range = document.createRange();
            range.selectNodeContents(popText);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            savedRange = range.cloneRange();
            return true;
        }
        if (data && hasText(data) && (!rangeHost || !nodes.get(data.id).contains(rangeHost))) {
            startEdit(data.id);
            const text = nodes.get(data.id).querySelector(".el_text_noteboard");
            const range = document.createRange();
            range.selectNodeContents(text);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            savedRange = range.cloneRange();
            return true;
        }

        if (!savedRange) return false;
        const host = editableHost(savedRange.startContainer);
        if (!host || !host.isConnected) return false;
        host.focus({ preventScroll: true });
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
        return true;
    }

    function afterFormat() {
        const sel = window.getSelection();
        const host = sel.rangeCount ? editableHost(sel.anchorNode) : null;
        const elNode = host && host.closest(".el_noteboard");
        if (elNode) {
            const data = byId(Number(elNode.dataset.id));
            if (data) {
                data.html = host.innerHTML;
                if (data.type === "text") autoGrow(data);
            }
        }
        if (host === popText) writePop();
        markDirty();
        updateFormatState();
    }

    // Mehrere Elemente ausgewählt -> deren Text wird formatiert (sonst leer: dann gilt die normale Textauswahl)
    const formatTargets = () => (selection.size > 1 ? selectedList().filter(hasText) : []);

    // Formatiert nacheinander den ganzen Text jedes Elements: kurz bearbeitbar machen, alles markieren, format(range, text)
    function formatEach(list, format) {
        stopEdit();
        const sel = window.getSelection();
        list.forEach(data => {
            const text = nodes.get(data.id).querySelector(".el_text_noteboard");
            text.contentEditable = "true";
            text.focus({ preventScroll: true });
            const range = document.createRange();
            range.selectNodeContents(text);
            sel.removeAllRanges();
            sel.addRange(range);
            if (text.textContent.trim()) format(range, text);
            text.contentEditable = "false";
            data.html = text.innerHTML;
            if (data.type === "text") autoGrow(data);
        });
        sel.removeAllRanges();
        savedRange = null;
        markDirty();
    }

    function exec(command, value = null) {
        const many = formatTargets();
        if (many.length) return formatEach(many, () => document.execCommand(command, false, value));
        if (!restoreSelection()) {
            return showToast("Klicke zuerst in den Text oder markiere einen Bereich.", "info");
        }
        document.execCommand(command, false, value);
        afterFormat();
    }

    // Farbig unterstreichen: Auswahl in <span> mit farbiger Unterstreichung packen
    function applyColoredUnderline(color) {
        const many = formatTargets();
        if (many.length) return formatEach(many, range => underlineRange(range, color));
        if (!restoreSelection()) return showToast("Markiere zuerst den Text, den du unterstreichen willst.", "info");
        const range = window.getSelection().getRangeAt(0);
        if (range.collapsed) return showToast("Markiere zuerst den Text, den du unterstreichen willst.", "info");
        underlineRange(range, color);
        afterFormat();
    }

    function underlineRange(range, color) {
        const sel = window.getSelection();
        const span = document.createElement("span");
        span.style.textDecoration = "underline";
        span.style.textDecorationColor = color;
        span.style.textDecorationThickness = "2px";
        span.style.textUnderlineOffset = "3px";
        span.appendChild(range.extractContents());
        range.insertNode(span);

        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
    }

    // =====================================================================================================
    //                      Hintergrundfarbe entfernen (auch mitkopierte aus anderen Seiten/Word)
    // =====================================================================================================
    // execCommand("hiliteColor", "transparent") legt nur eine durchsichtige Schicht darüber – liegt die Farbe auf
    // einem umgebenden Element (Absatz, Zelle, äußerer <span>), scheint sie weiter durch. Darum hier selbst:
    // Hintergrund an allen betroffenen Elementen entfernen; Text dieser Elemente, der NICHT markiert war,
    // bekommt seine Farbe in einem eigenen <span> zurück.

    const NO_BG = new Set(["", "transparent", "rgba(0, 0, 0, 0)"]);

    function hasOwnBackground(node) {
        if (node.classList.contains("textnote_base")) return false;          // Notizen im Text bleiben, wie sie sind
        return node.tagName === "MARK" || node.hasAttribute("bgcolor")
            || !!(node.style.backgroundColor || node.style.backgroundImage || node.style.background);
    }

    // Textknoten an den Rändern der Auswahl teilen -> danach liegt jeder Textknoten ganz drin oder ganz draußen
    function splitAtRange(range) {
        let sc = range.startContainer, so = range.startOffset;
        let ec = range.endContainer, eo = range.endOffset;
        if (ec.nodeType === 3 && eo < ec.length) ec.splitText(eo);
        if (sc.nodeType === 3 && so > 0) {
            const rest = sc.splitText(so);
            if (ec === sc) { ec = rest; eo -= so; }
            sc = rest;
            so = 0;
        }
        const result = document.createRange();
        result.setStart(sc, so);
        result.setEnd(ec, eo);
        return result;
    }

    function textNodesIn(root) {
        const list = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (walker.currentNode.length) list.push(walker.currentNode);
        return list;
    }

    function clearBackground(range, host) {
        const r = splitAtRange(range);
        const picked = new Set(textNodesIn(host).filter(t => r.intersectsNode(t)));
        if (!picked.size) return;

        // Elemente mit Hintergrund, die markierten Text enthalten (von außen nach innen)
        const affected = [...host.querySelectorAll("*")]
            .filter(node => hasOwnBackground(node) && textNodesIn(node).some(t => picked.has(t)));
        affected.forEach(node => {
            const color = getComputedStyle(node).backgroundColor;
            // Schriftfarbe, die applyHighlight passend zum Hintergrund gesetzt hat, geht mit weg
            const autoText = !NO_BG.has(color) && node.style.color && node.style.color === cssColor(window.VZ.readableOn(color))
                ? node.style.color : "";
            if (autoText) node.style.removeProperty("color");
            node.style.removeProperty("background");
            node.style.removeProperty("background-color");
            node.style.removeProperty("background-image");
            node.removeAttribute("bgcolor");
            if (!node.getAttribute("style")?.trim()) node.removeAttribute("style");
            if (node.tagName === "MARK") node.style.backgroundColor = "transparent";   // <mark> ist sonst gelb
            if (NO_BG.has(color)) return;
            // Nicht markierter Text behält die Farbe (außer ein inneres Element hat ohnehin eine eigene)
            textNodesIn(node).forEach(t => {
                if (picked.has(t)) return;
                for (let p = t.parentElement; p && p !== node; p = p.parentElement) if (hasOwnBackground(p)) return;
                const span = document.createElement("span");
                span.style.backgroundColor = color;
                if (autoText) span.style.color = autoText;
                t.replaceWith(span);
                span.appendChild(t);
            });
        });

        // Markierung wieder über den ganzen bearbeiteten Text legen
        const texts = [...picked];
        const sel = window.getSelection();
        const after = document.createRange();
        after.setStart(texts[0], 0);
        after.setEnd(texts[texts.length - 1], texts[texts.length - 1].length);
        sel.removeAllRanges();
        sel.addRange(after);
    }

    // Farbiger Hintergrund + passende Schrift: execCommand legt <span style="background-color"> an; genau diese
    // Spans (gleiche Farbe, in der Auswahl) bekommen die lesbare Schriftfarbe. clearBackground nimmt sie wieder weg.
    const cssColor = (color) => {
        const probe = document.createElement("span");
        probe.style.color = color;
        return probe.style.color;
    };

    function colorHighlighted(range, host, color) {
        const bg = cssColor(color);
        const text = cssColor(window.VZ.readableOn(color));
        host.querySelectorAll("[style]").forEach(node => {
            if (cssColor(node.style.backgroundColor) === bg && range.intersectsNode(node)) node.style.color = text;
        });
    }

    function applyHighlight(color) {
        const many = formatTargets();
        if (many.length) {
            return formatEach(many, (range, text) => {
                document.execCommand("hiliteColor", false, color);
                colorHighlighted(window.getSelection().getRangeAt(0), text, color);
            });
        }
        if (!restoreSelection()) return showToast("Klicke zuerst in den Text oder markiere einen Bereich.", "info");
        document.execCommand("hiliteColor", false, color);
        const range = window.getSelection().getRangeAt(0);
        const host = editableHost(range.startContainer);
        if (host) colorHighlighted(range, host, color);
        afterFormat();
    }

    function removeHighlight() {
        const many = formatTargets();
        if (many.length) {
            return formatEach(many, clearBackground);
        }
        if (!restoreSelection()) return showToast("Markiere zuerst den Text, dessen Hintergrund weg soll.", "info");
        const range = window.getSelection().getRangeAt(0);
        const host = editableHost(range.startContainer);
        if (range.collapsed || !host) return showToast("Markiere zuerst den Text, dessen Hintergrund weg soll.", "info");
        clearBackground(range, host);
        afterFormat();
    }

    function updateFormatState() {
        const query = (cmd) => { try { return document.queryCommandState(cmd); } catch { return false; } };
        document.querySelectorAll(".sidebar_right_noteboard .tool_noteboard[data-cmd]").forEach(btn => {
            btn.classList.toggle("tool_on_noteboard", query(btn.dataset.cmd));
        });
        document.querySelectorAll(".sidebar_right_noteboard .tool_noteboard[data-cmd-state]").forEach(btn => {
            btn.classList.toggle("tool_on_noteboard", query(btn.dataset.cmdState));
        });
        const alignIcon = $("align_btn_noteboard").querySelector("i");
        alignIcon.className = query("justifyCenter") ? "fas fa-align-center" : query("justifyRight") ? "fas fa-align-right" : "fas fa-align-left";
    }

    // Buttons der rechten Leiste dürfen den Fokus nicht aus dem Text nehmen
    document.querySelectorAll(".sidebar_right_noteboard button").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault());
    });

    document.querySelectorAll(".sidebar_right_noteboard [data-cmd]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec(btn.dataset.cmd);
            if (btn.closest(".pop_noteboard")) closePopovers();
        });
    });
    document.querySelectorAll("[data-size]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec("fontSize", btn.dataset.size);
            closePopovers();
        });
    });
    $("underline_toggle_noteboard").addEventListener("click", () => {
        exec("underline");
        closePopovers();
    });
    document.querySelector('[data-highlight="transparent"]').addEventListener("click", () => {
        removeHighlight();
        $("highlight_swatch_noteboard").style.background = "";
        closePopovers();
    });

    renderSwatches(document.querySelector('[data-color-target="underline"]'), UNDERLINE_COLORS, (color) => {
        applyColoredUnderline(color);
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="foreColor"]'), TEXT_COLORS, (color) => {
        exec("foreColor", color);
        $("textcolor_swatch_noteboard").style.background = color;
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="hiliteColor"]'), HIGHLIGHT_COLORS, (color) => {
        applyHighlight(color);
        $("highlight_swatch_noteboard").style.background = color;
        closePopovers();
    });

    // =====================================================================================================
    //                                      Zeilenabstand (ganzes Dokument)
    // =====================================================================================================

    // Ausgewähltes Element mit Text -> nur dessen Zeilenabstand, sonst der des Dokuments
    let lineHeight = LINE_HEIGHT;

    const roundLineHeight = (value, fallback) => clamp(Math.round((Number(value) || fallback) * 10) / 10, 0.5, 3);

    // Ausgewählte Elemente mit Text (eins oder mehrere); leer -> der Zeilenabstand gilt fürs Dokument
    function lineHeightTargets() {
        return selectedList().filter(hasText);
    }

    function setDocLineHeight(value) {
        lineHeight = roundLineHeight(value, LINE_HEIGHT);
        doc.style.lineHeight = lineHeight;
        followText();                        // Absätze verschieben sich -> Elemente mitnehmen
    }

    // Regler & Knöpfe zeigen den Wert des aktuellen Ziels
    function showLineHeight() {
        const list = lineHeightTargets();
        const data = list[0];
        const value = data ? (data.lh || LINE_HEIGHT_EL) : lineHeight;
        const label = list.length > 1 ? `${list.length} Elemente`
            : data ? { sticky: "Notizblatt", text: "Textfeld", shape: "Form" }[data.type] : INFINITY ? "kein Element" : "Dokument";
        $("lineheight_range_noteboard").value = value;
        $("lineheight_value_noteboard").textContent = value.toLocaleString("de-DE", { minimumFractionDigits: 1 });
        $("lineheight_title_noteboard").textContent = `Zeilenabstand – ${label}`;
        $("lineheight_hint_noteboard").textContent = list.length > 1 ? "Gilt für alle ausgewählten Elemente."
            : data ? `Gilt für das ausgewählte ${label === "Form" ? "Element" : label}.`
            : INFINITY ? "Wähle zuerst ein Notizblatt, Textfeld oder eine Form aus."
            : "Gilt für das ganze Dokument. Für ein Notizblatt: es vorher anklicken.";
        $("lineheight_default_noteboard").textContent = `Standard (${(data ? LINE_HEIGHT_EL : LINE_HEIGHT).toLocaleString("de-DE")})`;
        const isDefault = data ? list.every(d => !d.lh) : lineHeight === LINE_HEIGHT;
        document.querySelectorAll("[data-lineheight]").forEach(btn => {
            btn.classList.toggle("pop_btn_active_noteboard",
                btn.dataset.lineheight === "default" ? isDefault : Number(btn.dataset.lineheight) === value);
        });
    }

    function setLineHeight(value) {
        const list = lineHeightTargets();
        if (INFINITY && !list.length) {
            showLineHeight();
            return showToast("Wähle zuerst ein Element mit Text aus.", "info");
        }
        if (list.length) {
            list.forEach(data => {
                if (value === "default") delete data.lh;
                else data.lh = roundLineHeight(value, LINE_HEIGHT_EL);
                const text = nodes.get(data.id).querySelector(".el_text_noteboard");
                stripLineHeight(text);
                data.html = text.innerHTML;
                updateNode(data);
                if (data.type === "text") autoGrow(data);
            });
        } else {
            stripLineHeight(doc);
            setDocLineHeight(value === "default" ? LINE_HEIGHT : value);
        }
        showLineHeight();
        markDirty();
    }

    $("lineheight_btn_noteboard").addEventListener("click", showLineHeight);
    $("lineheight_range_noteboard").addEventListener("input", (e) => setLineHeight(e.target.value));
    document.querySelectorAll("[data-lineheight]").forEach(btn => {
        btn.addEventListener("click", () => setLineHeight(btn.dataset.lineheight));
    });

    // =====================================================================================================
    //          Notizen im Text: markierte Stelle umrahmt, Notiz erscheint im Zettel-Fenster (siehe oben)
    // =====================================================================================================
    // <mark class="textnote_base" data-note="HTML" data-html="1" style="--note_color: #…"> gehört zum Text und
    // wandert beim Umbruch mit. Alte Notizen haben nur reinen Text in data-note (VZ.noteHtml liest beides).

    const BLOCK_TAGS = "p, div, li, ul, ol, h1, h2, h3, h4, h5, h6, table, tr, td, th, blockquote, pre";

    // Alte Namen (Aufrufe an mehreren Stellen)
    const showTextNote = (mark, pinned) => showMarkPop(mark, { pinned });
    const hideTextNote = () => { if (popMark) hidePop(); };

    // Nach einer Änderung an einer Notiz im Notizblatt/Textfeld bzw. Zettel-Fenster: Text übernehmen (Dokument: nichts)
    function syncNoteHost(host) {
        if (host && host === popText && popData) { popData.html = popText.innerHTML; return; }
        const elNode = host && host.closest(".el_noteboard");
        const data = elNode && byId(Number(elNode.dataset.id));
        if (!data) return;
        data.html = host.innerHTML;
        if (data.type === "text") autoGrow(data);
    }

    // Rechte Leiste: markierten Text mit einer Notiz versehen (im Dokument, alten Notizblättern oder Textfeldern)
    function startTextNote() {
        const range = savedRange && savedRange.cloneRange();
        const host = range && editableHost(range.startContainer);
        if (host === popText) return showToast("In einer Notiz geht keine weitere Notiz – markiere Text im Dokument.", "info");
        if (!host || !host.isConnected || range.collapsed || !host.contains(range.endContainer)) {
            return showToast("Markiere zuerst den Text, an den die Notiz soll.", "info");
        }
        const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
        const existing = startEl.closest(".textnote_base");
        if (existing && host.contains(existing)) return showMarkPop(existing, { edit: true });
        const block = startEl.closest(BLOCK_TAGS);
        if (range.endOffset === 0 && block && block !== host && host.contains(block) && !block.contains(range.endContainer)) {
            range.setEnd(block, block.childNodes.length);      // Dreifachklick reicht bis an den nächsten Absatz
        }
        if (range.cloneContents().querySelector(BLOCK_TAGS + ", .textnote_base")) {
            return showToast("Eine Notiz passt nur an Text innerhalb eines Absatzes – bitte kürzer markieren.", "info");
        }
        // Gleich umrahmen und im Zettel-Fenster schreiben lassen (bleibt sie leer, wird sie wieder entfernt)
        const mark = document.createElement("mark");
        mark.className = "textnote_base";
        mark.dataset.note = "";
        mark.dataset.html = "1";
        mark.style.setProperty("--note_color", noteColor);
        mark.appendChild(range.extractContents());
        range.insertNode(mark);
        syncNoteHost(host);
        markDirty();
        showMarkPop(mark, { edit: true });
    }

    $("textnote_btn_noteboard").addEventListener("mousedown", (e) => e.preventDefault());   // Textauswahl behalten
    $("textnote_btn_noteboard").addEventListener("click", () => {
        closePopovers();
        startTextNote();
    });

    // Überfahren zeigt die Notiz, Klick hält sie offen (Dokument und Text von alten Notizblättern/Textfeldern).
    // Klick auf eine Notiz in einem Element, das nicht bearbeitet wird: siehe onElementPointerDown/onPointerUp.
    [doc, layer].forEach(area => {
        area.addEventListener("mouseover", (e) => {
            const mark = e.target.closest(".textnote_base");
            if (mark && !popPinned && !gesture) showMarkPop(mark);
        });
        area.addEventListener("mouseout", (e) => {
            if (popPinned || !e.target.closest(".textnote_base")) return;
            schedulePopHide();
        });
        area.addEventListener("click", (e) => {
            const mark = e.target.closest(".textnote_base");
            if (mark) showMarkPop(mark, { pinned: true });
        });
    });

    // =====================================================================================================
    //                                      Pop-ups
    // =====================================================================================================

    function closePopovers(except) {
        document.querySelectorAll(".pop_noteboard.pop_open_noteboard").forEach(p => {
            if (p !== except) p.classList.remove("pop_open_noteboard");
        });
        document.querySelectorAll("[data-pop].pop_trigger_open_noteboard").forEach(b => {
            if (!except || b.dataset.pop !== except.id) b.classList.remove("pop_trigger_open_noteboard");
        });
    }

    document.querySelectorAll("[data-pop]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const pop = $(btn.dataset.pop);
            closePopovers(pop);
            const open = pop.classList.toggle("pop_open_noteboard");
            btn.classList.toggle("pop_trigger_open_noteboard", open);
        });
    });

    // =====================================================================================================
    //                                      Rechtschreibprüfung (Deutsch / Englisch / Aus)
    // =====================================================================================================
    // Nutzt die Prüfung des Browsers: lang + spellcheck am Board gelten für Dokument UND alle Elemente.
    // Die Wahl wird gemerkt (nicht in der Demo).

    const SPELL_LANGS = { de: "DE", en: "EN", off: "AUS" };

    function applySpell(lang) {
        if (!SPELL_LANGS[lang]) lang = "de";
        board.lang = lang === "off" ? "de" : lang;
        board.spellcheck = lang !== "off";
        $("spell_lang_noteboard").textContent = SPELL_LANGS[lang];
        $("spell_btn_noteboard").classList.toggle("tool_off_noteboard", lang === "off");
        document.querySelectorAll("[data-spell]").forEach(btn => btn.classList.toggle("pop_btn_active_noteboard", btn.dataset.spell === lang));
        // Browser prüft neu, sobald der Text einmal den Fokus wechselt
        const active = document.activeElement;
        if (active && board.contains(active)) {
            const sel = window.getSelection();
            const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
            active.blur();
            active.focus({ preventScroll: true });
            if (range) { sel.removeAllRanges(); sel.addRange(range); }
        }
    }

    document.querySelectorAll("[data-spell]").forEach(btn => {
        btn.addEventListener("click", () => {
            applySpell(btn.dataset.spell);
            if (!DEMO) saveJson(STORAGE.spellLang, btn.dataset.spell);
            closePopovers();
        });
    });

    applySpell(DEMO ? "de" : loadJson(STORAGE.spellLang, "de"));

    // =====================================================================================================
    //                                      Kopfzeile: Datum, Thema, Tags
    // =====================================================================================================

    $("date_noteboard").value = window.VZ.toIso ? window.VZ.toIso(new Date()) : new Date().toISOString().slice(0, 10);
    ["date_noteboard", "theme_noteboard"].forEach(id => $(id).addEventListener("input", markDirty));

    function renderTags() {
        const box = $("tags_noteboard");
        box.querySelectorAll(".tag_chip_noteboard").forEach(c => c.remove());
        const input = $("tag_input_noteboard");
        tags.forEach((tag, i) => {
            const chip = el("span", "tag_base tag_chip_noteboard", "#" + tag);
            const remove = el("button", "tag_remove_noteboard");
            remove.type = "button";
            remove.title = "Tag entfernen";
            remove.appendChild(iconEl("fas fa-xmark"));
            remove.addEventListener("click", () => {
                tags.splice(i, 1);
                renderTags();
                markDirty();
            });
            chip.appendChild(remove);
            box.insertBefore(chip, input);
        });
        input.placeholder = tags.length ? "" : "Tags";
    }

    function addTagFromInput() {
        const input = $("tag_input_noteboard");
        const parts = input.value.split(",").map(t => t.trim().replace(/^#+/, "")).filter(Boolean);
        input.value = "";
        let added = false;
        parts.forEach(tag => {
            if (tags.length >= 10) return showToast("Maximal 10 Tags.", "info");
            if (!tags.some(t => t.toLowerCase() === tag.toLowerCase())) {
                tags.push(tag.slice(0, 24));
                added = true;
            }
        });
        if (added) {
            renderTags();
            markDirty();
        }
    }

    $("tag_input_noteboard").addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addTagFromInput();
        } else if (e.key === "Backspace" && !e.target.value && tags.length) {
            tags.pop();
            renderTags();
            markDirty();
        }
    });
    $("tag_input_noteboard").addEventListener("blur", addTagFromInput);
    $("tags_noteboard").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("tag_input_noteboard").focus(); });

    // =====================================================================================================
    //                                      Entwurf (automatisch) & Speichern
    // =====================================================================================================

    // Fester Standard-Ordner: Archiv (Noteboard) bzw. „Infinity Board“ (Boards) – eigene Ordner gehen bei beiden
    const ARCHIVE = INFINITY ? (window.VZ.INFINITY_FOLDER || "Infinity Board") : (window.VZ.ARCHIVE || "Archiv");
    const timeNow = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

    function setDraftStatus(text, warn = false) {
        $("draft_text_noteboard").textContent = text;
        $("draft_status_noteboard").classList.toggle("draft_warn_noteboard", warn);
    }

    // Aktueller Inhalt, ohne einen laufenden Textbearbeitungs-Modus zu beenden
    function snapshot() {
        return {
            date: $("date_noteboard").value,
            theme: $("theme_noteboard").value.trim(),
            tags: [...tags],
            content: INFINITY ? "" : doc.innerHTML,
            board: { width: viewWidth(), lineHeight, elements: elements.map(e => ({
                ...e, attach: e.attach && { ...e.attach }, attachTail: e.attachTail && { ...e.attachTail },
            })), ...(INFINITY ? { view: { ...view } } : {}) },
        };
    }

    // Sitzung: { last: Schlüssel der Notiz, die gerade im Fenster ist, drafts: { Schlüssel: Entwurf } }
    // Schlüssel = ID der Notiz oder "neu" (noch nie gespeichert). So überschreiben sich Entwürfe verschiedener
    // Notizen nicht. „last“ bleibt auch nach dem Speichern: über die Navbar kommt man zurück zu der Notiz, die im
    // Fenster war – bis man den Tab schließt oder eine andere Notiz lädt (ist die alte ungespeichert: Nachfrage).
    const draftKey = () => currentNoteId ? String(currentNoteId) : "neu";
    const DRAFT_KEY = INFINITY ? STORAGE.infinityDraft : STORAGE.noteDraft;   // Noteboard und Infinity Board getrennt

    function readDrafts() {
        try {
            const stored = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
            if (stored && typeof stored.drafts === "object" && stored.drafts) return stored;
        } catch { /* kaputt oder leer */ }
        return { last: null, drafts: {} };
    }

    function writeDrafts(store) {
        try {
            sessionStorage.setItem(DRAFT_KEY, JSON.stringify(store));
            return true;
        } catch {
            return false;                            // Speicher voll (z. B. viele neue Bilder)
        }
    }

    function saveDraft() {
        if (!dirty || DEMO) return;
        const store = readDrafts();
        const key = draftKey();
        store.drafts[key] = { state: snapshot(), noteId: currentNoteId, folder: currentFolder, savedAt: Date.now() };
        store.last = key;
        draftOk = writeDrafts(store);
        if (draftOk) setDraftStatus(`Entwurf gesichert ${timeNow()}`);
        else setDraftStatus("Entwurf zu groß – bitte speichern!", true);
    }

    // Entwurf verwerfen (nach dem Speichern oder „Neue Notiz“). key: Notiz, zu der er gehört.
    function clearDraft(key = draftKey()) {
        clearTimeout(draftTimer);
        if (DEMO) return;
        const store = readDrafts();
        delete store.drafts[key];
        writeDrafts(store);
        draftOk = true;
    }

    // Merkt sich, welche Notiz im Fenster ist (null = leeres Board)
    function setOpen(key) {
        if (DEMO) return;
        const store = readDrafts();
        store.last = key;
        writeDrafts(store);
    }

    // Leert das Board (Dokument, Elemente, Kopfzeile)
    function clearBoard() {
        stopEdit();
        deselect();
        hideTextNote();
        hideStickyPop();
        [...nodes.keys()].forEach(id => nodes.get(id).remove());
        nodes.clear();
        elements = [];
        anchors.clear();
        doc.innerHTML = "";
        setDocLineHeight(LINE_HEIGHT);
        $("theme_noteboard").value = "";
        $("date_noteboard").value = window.VZ.toIso(new Date());
        tags = [];
        renderTags();
        updateBoardSize();
        Object.assign(view, { x: 0, y: 0, zoom: 1 });
        applyView();
    }

    // Lädt einen gespeicherten Zustand (Notiz oder Entwurf) auf das Board
    function applyState(state) {
        clearBoard();
        if (state.date) $("date_noteboard").value = state.date;
        $("theme_noteboard").value = state.theme || "";
        tags = [...(state.tags || [])];
        renderTags();
        textReady = false;                   // Bis die Bilder im Text geladen sind, nichts verankern
        doc.innerHTML = window.VZ.sanitizeHtml(state.content || "");
        setDocLineHeight(state.board?.lineHeight || LINE_HEIGHT);
        // Elemente bekommen neue IDs -> angedockte Pfeile auf die neuen IDs umstellen
        const newIds = new Map();
        (state.board?.elements || []).forEach(saved => {
            if (saved.type === "image" && !window.VZ.IMAGE_SRC.test(saved.src || "")) return;
            if (saved.type === "shape" && !SHAPES[saved.shape]) return;
            const { attach, attachTail, ...rest } = saved;
            const data = addElement(rest, true);
            if (attach) data.attach = { ...attach };
            if (attachTail) data.attachTail = { ...attachTail };
            newIds.set(saved.id, data.id);
        });
        elements.forEach(data => {
            if (!data.attach && !data.attachTail) return;
            Object.values(END_KEY).forEach(key => {
                if (!data[key]) return;
                const target = byId(newIds.get(data[key].id));
                if (target && !isConnector(target)) data[key].id = target.id;
                else delete data[key];
            });
            const ends = snappedEnds(data);
            setEnds(data, ends.tail, ends.tip);
            updateNode(data);
        });
        deselect();

        // Infinity Board: gespeicherten Ausschnitt wiederherstellen, sonst alles anzeigen
        const saved = state.board && state.board.view;
        if (INFINITY && saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && saved.zoom > 0) {
            Object.assign(view, { x: saved.x, y: saved.y, zoom: clamp(saved.zoom, ZOOM_MIN, ZOOM_MAX) });
            applyView();
        } else if (INFINITY) {
            fitView();
        }

        anchorWhenTextReady();
    }

    // Erst wenn der Text fertig aufgebaut ist (Bilder geladen), die Elemente an ihre Absätze hängen
    let loadToken = 0;
    function anchorWhenTextReady() {
        textReady = false;
        const token = ++loadToken;
        const pending = [...doc.querySelectorAll("img")].filter(img => !img.complete)
            .map(img => new Promise(resolve => {
                img.addEventListener("load", resolve, { once: true });
                img.addEventListener("error", resolve, { once: true });
            }));
        Promise.all(pending).then(() => requestAnimationFrame(() => {
            if (token !== loadToken) return;
            textReady = true;
            if (!INFINITY) syncRows();
            anchorAll();
        }));
    }

    function setCurrentNote(id, folder) {
        currentNoteId = id;
        currentFolder = folder;
        const url = new URL(window.location.href);
        if (id) url.searchParams.set("note", id);
        else url.searchParams.delete("note");
        url.searchParams.delete("ordner");           // Ordner steht ab jetzt in currentFolder bzw. an der Notiz
        history.replaceState(null, "", url);
    }

    async function saveNote(folder) {
        if (DEMO) { showToast(DEMO_HINT, "info"); return false; }
        if (saving) return false;
        stopEdit();
        const state = snapshot();
        if (!state.theme) {
            showToast("Bitte gib ein Thema ein, bevor du speicherst.", "error");
            $("theme_noteboard").focus();
            return false;
        }
        if (!state.date) state.date = window.VZ.toIso(new Date());

        const body = { ...state, art: MODE, folder: folder || currentFolder || ARCHIVE };
        const changesAtStart = changeCount;
        const keyAtStart = draftKey();
        saving = true;
        setDraftStatus("Speichert …");
        try {
            let result;
            try {
                result = currentNoteId
                    ? await window.VZ.api(`${window.VZ.urls.notizen}${currentNoteId}/`, { method: "PUT", body })
                    : await window.VZ.api(window.VZ.urls.notizen, { method: "POST", body });
            } catch (error) {
                if (error.status !== 404 || !currentNoteId) throw error;
                // Notiz wurde inzwischen gelöscht (z. B. in einem anderen Tab) -> als neue Notiz speichern
                result = await window.VZ.api(window.VZ.urls.notizen, { method: "POST", body });
            }
            const note = window.VZ.store.upsert(result.notiz);
            window.VZ.data.ordner = result.ordner;
            applyServerImages(note);
            setCurrentNote(note.id, note.folder);
            if (changeCount === changesAtStart) {
                dirty = false;
                clearDraft(keyAtStart);
                setOpen(draftKey());                 // bleibt im Fenster (auch nach Wechsel in einen anderen Bereich)
                setDraftStatus(`Gespeichert ${timeNow()}`);
            } else {
                if (keyAtStart !== draftKey()) clearDraft(keyAtStart);   // Entwurf „neu“ gehört jetzt zur Notiz
                saveDraft();                         // Während des Speicherns weitergeschrieben -> bleibt Entwurf
            }
            showToast(`${NOUN} in „${note.folder}“ gespeichert.`, "success");
            return true;
        } catch (error) {
            setDraftStatus("Nicht gespeichert – Entwurf bleibt erhalten", true);
            showToast("Nicht gespeichert: " + error.message, "error");
            return false;
        } finally {
            saving = false;
        }
    }

    // Neue Bilder hat der Server als Dateien abgelegt: deren URLs übernehmen (statt der großen Data-URLs)
    function applyServerImages(note) {
        const serverImages = new Map(((note.board && note.board.elements) || [])
            .filter(e => e.type === "image").map(e => [e.id, e.src]));
        elements.forEach(data => {
            const src = serverImages.get(data.id);
            if (data.type !== "image" || !src || src === data.src) return;
            data.src = src;
            const img = nodes.get(data.id)?.querySelector("img");
            if (img) img.src = src;
        });
        if (doc.innerHTML.includes("data:image") && editingId === null && document.activeElement !== doc) {
            textReady = false;               // Text wird neu aufgebaut -> Elemente danach neu verankern
            doc.innerHTML = window.VZ.sanitizeHtml(note.content || "");
            anchorWhenTextReady();
        }
    }

    // ---------------------------------------------------------------- Speichern unter
    function openSaveAs() {
        if (DEMO) return showToast(DEMO_HINT, "info");
        const folders = ((window.VZ.data && window.VZ.data.ordner) || []).map(f => f.name);
        const select = $("folder_select_noteboard");
        select.innerHTML = "";
        [ARCHIVE, ...folders].forEach(name => {
            const option = el("option", "", name);
            option.value = name;
            select.appendChild(option);
        });
        select.value = currentFolder && [ARCHIVE, ...folders].includes(currentFolder) ? currentFolder : ARCHIVE;
        $("folder_new_noteboard").value = "";
        $("save_as_error_noteboard").classList.add("hidden_base");
        openModal("save_as_modal_noteboard");
    }

    function confirmSaveAs() {
        const error = $("save_as_error_noteboard");
        const newName = $("folder_new_noteboard").value.trim().replace(/\s+/g, " ");
        let folder = $("folder_select_noteboard").value;

        if (newName) {
            // Den neuen Ordner legt der Server beim Speichern an
            const folders = (window.VZ.data && window.VZ.data.ordner) || [];
            const fixedNames = [window.VZ.ARCHIVE || "Archiv", window.VZ.QUICK_FOLDER || "Schnellnotizen",
                                window.VZ.INFINITY_FOLDER || "Infinity Board"].map(n => n.toLowerCase());
            const exists = fixedNames.includes(newName.toLowerCase()) || folders.some(f => f.name.toLowerCase() === newName.toLowerCase());
            if (exists) {
                error.textContent = "Diesen Ordner gibt es schon – wähle ihn oben aus.";
                error.classList.remove("hidden_base");
                return;
            }
            folder = newName;
        }
        closeModal("save_as_modal_noteboard");
        saveNote(folder);
    }

    // ---------------------------------------------------------------- Neue Notiz
    // Leeres Board für eine neue Notiz (folder: Ordner, in dem sie gespeichert werden soll)
    function startEmpty(folder = null) {
        clearBoard();
        setCurrentNote(null, folder);
        dirty = false;
        clearDraft("neu");                           // auch eine früher angefangene neue Notiz
        setOpen(null);
        setDraftStatus("Kein Entwurf");
    }

    function newNote() {
        askUnsaved(() => {
            startEmpty();
            if (!INFINITY) doc.focus();
        });
    }

    // ---------------------------------------------------------------- Ungespeicherte Notiz im Fenster
    // Bevor eine andere Notiz ins Fenster kommt: Ist die aktuelle ungespeichert, fragen – Speichern, Verwerfen oder
    // weiter daran arbeiten (= nichts tun). next() lädt danach die andere Notiz.
    let unsavedNext = null;

    function askUnsaved(next) {
        if (!dirty || DEMO) return next();
        unsavedNext = next;
        const theme = $("theme_noteboard").value.trim();
        $("unsaved_text_noteboard").textContent = (theme ? `„${theme}“` : (INFINITY ? "Das Board" : "Die Notiz"))
            + (INFINITY ? " im Fenster ist noch nicht gespeichert." : " im Board ist noch nicht gespeichert.")
            + " Möchtest du sie speichern oder verwerfen?";
        openModal("unsaved_modal_noteboard");
    }

    $("unsaved_save_noteboard").addEventListener("click", async () => {
        closeModal("unsaved_modal_noteboard");
        const next = unsavedNext;
        unsavedNext = null;
        if (await saveNote() && next) next();        // klappt es nicht (z. B. kein Thema), bleibt sie im Fenster
    });
    $("unsaved_discard_noteboard").addEventListener("click", () => {
        closeModal("unsaved_modal_noteboard");
        const next = unsavedNext;
        unsavedNext = null;
        clearDraft();
        dirty = false;
        if (next) next();
    });

    $("save_btn_noteboard").addEventListener("click", () => saveNote());
    $("save_as_btn_noteboard").addEventListener("click", openSaveAs);
    $("save_as_confirm_noteboard").addEventListener("click", confirmSaveAs);
    $("folder_new_noteboard").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmSaveAs(); });
    $("new_btn_noteboard").addEventListener("click", newNote);

    // =====================================================================================================
    //                                      Globale Events
    // =====================================================================================================

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    // Klick außerhalb eines Elements -> Auswahl aufheben (Leisten & Pop-ups ausgenommen)
    document.addEventListener("pointerdown", (e) => {
        const t = e.target;
        if (!t.closest(".pop_wrap_noteboard")) closePopovers();
        // Zettel-Fenster bleibt offen bei Klicks auf sein Notizblatt bzw. sein Wort, die Leisten (Formatieren, Farbe)
        if ((popData || popMark) && !t.closest(".notepop_noteboard, .sidebar_noteboard, .el_toolbar_noteboard, .modal_overlay_base")
            && !(popData && nodes.get(popData.id)?.contains(t)) && !(popMark && popMark.contains(t))) hidePop();
        if (t.closest(".el_noteboard, .el_toolbar_noteboard, .sidebar_noteboard, .modal_overlay_base, .notepop_noteboard, .zoom_infinity")) return;
        deselect();
    });

    doc.addEventListener("input", markDirty);
    scroll.addEventListener("scroll", () => { if (selectedId) updateToolbar(); });
    window.addEventListener("resize", () => {
        updateBoardSize();
        followText();                        // Text bricht anders um -> Elemente bleiben bei ihren Absätzen
        updateToolbar();
    });

    document.addEventListener("keydown", (e) => {
        const target = e.target;
        const typing = target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

        // Strg+S = Speichern
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            saveNote();
            return;
        }

        if (window.VZ.isModalOpen()) return;

        if (e.key === "Escape") {
            if (popData || popMark) { hidePop(); return; }
            if (editingId) { stopEdit(); return; }
            if (tool.name !== "select") { setTool("select"); return; }
            deselect();
            closePopovers();
            return;
        }
        if (typing) return;

        const data = byId(selectedId);
        const list = [...selection].map(byId).filter(Boolean);
        if (list.length && (e.key === "Delete" || e.key === "Backspace")) {
            e.preventDefault();
            deleteSelection();
        } else if (list.length && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
            e.preventDefault();
            duplicateElements(list.map(d => d.id));
        } else if (list.length && e.key.startsWith("Arrow")) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
            const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
            if (!INFINITY && (Math.min(...list.map(d => d.x)) + dx < 0 || Math.min(...list.map(d => d.y)) + dy < 0)) return;
            list.forEach(d => {
                d.x += dx;
                if (!inRow(d)) d.y += dy;            // Zettel/Bilder in einer Zeile nur seitlich
                detachEnds(d, selection);
            });
            list.forEach(updateNode);
            anchorAll();
            updateToolbar();
            markDirty();
        } else if (data && e.key === "Enter" && (hasText(data) || isMini(data))) {
            e.preventDefault();
            startEdit(data.id);
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            const key = e.key.toLowerCase();
            if (key === "v") setTool("select");
            if (key === "m" && INFINITY) setTool("marquee");
            if (key === "n") setTool("sticky", { color: stickyColor });
            if (key === "t" && INFINITY) setTool("text");
        }
    });

    // Beim Verlassen (z. B. Wechsel ins Kanban): Entwurf sofort sichern. Nur wenn das nicht klappt (Speicher voll),
    // warnt der Browser.
    window.addEventListener("beforeunload", (e) => {
        if (!dirty || DEMO) return;
        clearTimeout(draftTimer);
        saveDraft();
        if (draftOk) return;
        e.preventDefault();
        e.returnValue = "";
    });

    // =====================================================================================================
    //                                      Notiz laden (?note=<id>) & Zustand
    // =====================================================================================================

    // Beispielinhalt der Demo: zeigt möglichst alle Möglichkeiten auf einmal
    const DEMO_IMAGE = "data:image/svg+xml," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x1="0" x2="1">' +
        '<stop offset="0" stop-color="#a100b8"/><stop offset="1" stop-color="#0077b6"/></linearGradient></defs>' +
        '<rect width="320" height="180" rx="10" fill="url(#g)"/><circle cx="250" cy="55" r="24" fill="#fff59d"/>' +
        '<path d="M0 180 L90 90 L150 140 L210 80 L320 180 Z" fill="#1d1d24" opacity="0.6"/>' +
        '<text x="20" y="40" font-family="sans-serif" font-size="20" font-weight="700" fill="#fff">Bild (max. 1280×720)</text></svg>');

    // Noteboard-Demo: Dokument mit Notizblättern und Bild in Zeilen, Notiz im Text mit Formatierung und Farbe
    const DEMO_NOTEBOARD = {
        date: window.VZ.toIso(new Date()),
        theme: "Noteboard ausprobieren",
        tags: ["Demo", "Ideen"],
        content:
            "<h2>Willkommen im Noteboard 👋</h2>" +
            "<p>Schreib hier wie in einem Dokument. Markiere Text und nutze die <b>rechte Leiste</b>:</p>" +
            "<ul><li><b>Fett</b>, <i>kursiv</i>, <s>durchgestrichen</s>, <u>unterstrichen</u> " +
            "und <span style=\"text-decoration: underline; text-decoration-color: #ff4d6d; text-decoration-thickness: 2px;\">farbig unterstrichen</span></li>" +
            "<li><span style=\"color: #40c9ff;\">Textfarbe</span> und <span style=\"background-color: #fff59d; color: #1d1d24;\">farbiger Hintergrund</span></li>" +
            "<li><font size=\"2\">klein</font>, normal, <font size=\"5\">groß</font> und <font size=\"6\">riesig</font></li></ul>" +
            "<p>Fahr mit der Maus über das <mark class=\"textnote_base\" data-html=\"1\" style=\"--note_color: #8ab4f8;\" " +
            "data-note=\"<b>Notiz im Text</b> – Text markieren und rechts auf die Sprechblase klicken.<ul><li>mit Formatierung</li><li>und eigener Farbe</li></ul>\">umrahmte Wort</mark>.</p>" +
            "<p><b>Notizblätter</b> hängen fest im Text – fahr mit der Maus darüber oder klick sie an:</p>" +
            "<div class=\"row_anchor_base\" data-row=\"rdemo1\" contenteditable=\"false\"></div>" +
            "<ol><li>Links „Notizblatt hinzufügen“ wählen und an eine Stelle im Text klicken</li>" +
            "<li>Zettel ziehen – sie rasten zwischen den Absätzen oder neben anderen Zetteln ein</li>" +
            "<li>Bilder (Knopf, Strg+V oder hineinziehen) hängen genauso im Text</li></ol>" +
            "<div class=\"row_anchor_base\" data-row=\"rdemo2\" contenteditable=\"false\"></div>" +
            "<p style=\"text-align: center;\">Ausrichtung: mittig …</p><p style=\"text-align: right;\">… oder rechts</p>",
        board: { elements: [
            { type: "sticky", mini: true, row: "rdemo1", x: 40, y: 0, w: 100, h: 90, rot: -1.2, z: 1, color: "#fff59d",
              html: "<b>Einkauf</b><ul><li>Milch</li><li>Brot</li><li>Kaffee ☕</li></ul>" },
            { type: "sticky", mini: true, row: "rdemo1", x: 170, y: 0, w: 100, h: 90, rot: 1, z: 2, color: "#f78fe0",
              html: "Eigene Farben über die Leiste, die beim Anklicken erscheint." },
            { type: "sticky", mini: true, row: "rdemo1", x: 300, y: 0, w: 100, h: 90, rot: -0.5, z: 3, color: "#8ab4f8",
              html: "<b>Fett</b>, <i>kursiv</i> und <span style=\"color: #a100b8;\">Farben</span> gehen auch hier – Klick auf „Bearbeiten“." },
            { type: "image", row: "rdemo2", x: 36, y: 0, w: 320, h: 180, rot: 0, z: 4, src: DEMO_IMAGE },
        ] },
    };

    // Infinity-Board-Demo: Zettel, Textfeld, Formen mit angedocktem Pfeil, Bild – auch links vom Start (unendlich)
    const DEMO_INFINITY = {
        date: window.VZ.toIso(new Date()),
        theme: "Infinity Board ausprobieren",
        tags: ["Demo", "Whiteboard"],
        content: "",
        board: { elements: [
            { id: 1, type: "sticky", x: 0, y: 0, w: 220, h: 190, rot: -2, z: 1, color: "#fff59d",
              html: "<b>Willkommen im Infinity Board ♾️</b><br>Mausrad = Zoom, Leertaste oder rechte Maustaste + Ziehen = verschieben" },
            { id: 2, type: "sticky", x: 260, y: 20, w: 200, h: 170, rot: 2, z: 2, color: "#f78fe0",
              html: "Auf freier Fläche ziehen wählt <b>mehrere</b> Elemente aus" },
            { id: 3, type: "sticky", x: 500, y: 0, w: 200, h: 170, rot: -1, z: 3, color: "#8ab4f8",
              html: "Doppelklick zum Schreiben – rechts <b>Fett</b>, Listen und Farben" },
            { id: 4, type: "text", x: 0, y: 240, w: 420, h: 60, rot: 0, z: 4, color: "#2ee59d", border: "#2ee59d",
              html: "Textfeld mit Rand – frei platzierbar" },
            { id: 5, type: "shape", shape: "rect", x: 0, y: 340, w: 200, h: 110, rot: 0, z: 5, color: "#40c9ff", html: "Idee" },
            { id: 6, type: "shape", shape: "oval", x: 380, y: 340, w: 180, h: 110, rot: 0, z: 6, color: "#a100b8", fill: "#e6b3ff", html: "Plan" },
            { id: 7, type: "shape", shape: "arrow", x: 210, y: 375, w: 160, h: 40, rot: 0, z: 7, color: "#ffffff", html: "",
              attachTail: { id: 5, u: 1, v: 0.5 }, attach: { id: 6, u: 0, v: 0.5 } },
            { id: 8, type: "shape", shape: "diamond", x: 620, y: 325, w: 150, h: 140, rot: 0, z: 8, color: "#ffb347", html: "Los?" },
            { id: 9, type: "image", x: 760, y: 0, w: 320, h: 180, rot: 0, z: 9, src: DEMO_IMAGE },
            { id: 10, type: "shape", shape: "blockarrow", x: -320, y: 120, w: 260, h: 100, rot: 180, z: 10, color: "#ff4d6d", html: "" },
            { id: 11, type: "text", x: -330, y: 240, w: 280, h: 60, rot: 0, z: 11, color: "#ffffff",
              html: "Die Fläche geht in alle Richtungen weiter …" },
        ] },
    };

    const DEMO_STATE = INFINITY ? DEMO_INFINITY : DEMO_NOTEBOARD;

    function restoreDraft(draft) {
        currentFolder = draft.folder || currentFolder;
        applyState(draft.state);
        dirty = true;
        setDraftStatus("Entwurf wiederhergestellt");
    }

    function loadInitialState() {
        if (DEMO) {
            applyState(DEMO_STATE);
            dirty = false;
            setDraftStatus("Demo – nichts wird gespeichert", true);
            return;
        }
        const params = new URLSearchParams(window.location.search);
        const notes = window.VZ.store.notes;
        const store = readDrafts();
        // Entwurf der alten Version (lag im localStorage) einmal in die Sitzung übernehmen
        const old = INFINITY ? null : loadJson(STORAGE.noteDraft, null);
        if (old && old.state) {
            const key = old.noteId ? String(old.noteId) : "neu";
            if (!store.drafts[key]) {
                store.drafts[key] = old;
                store.last = store.last || key;
                writeDrafts(store);
            }
        }
        if (!INFINITY) localStorage.removeItem(STORAGE.noteDraft);
        const findNote = (key) => notes.find(n => String(n.id) === key);

        // Was im Fenster war (Notiz-ID oder "neu"), samt ungespeicherten Änderungen
        let open = store.last;
        if (open === "neu" && !store.drafts.neu) open = null;
        if (open && open !== "neu" && !findNote(open)) open = null;          // inzwischen gelöscht
        const openDraft = open && store.drafts[open];

        // Was geladen werden soll: ?note=<id> bzw. ?ordner=<Name> (neue Notiz dort). Ohne Angabe (z. B. über die
        // Navbar): die Notiz, die im Fenster war.
        const id = params.get("note");
        const ordner = params.get("ordner");
        const target = id || (ordner ? "neu" : null);

        if (!target || target === open) {
            if (open) showOpen(open);
            // Angefangene neue Notiz + „Neue Notiz“ aus einem Ordner: dort speichern
            const vorhanden = ordner && ((window.VZ.data && window.VZ.data.ordner) || []).find(f => f.name === ordner);
            if (vorhanden) currentFolder = vorhanden.name;
            return;
        }

        // Andere Notiz laden, die bisherige ist aber noch ungespeichert: sie zeigen und fragen
        if (openDraft) {
            showOpen(open, true);
            return askUnsaved(() => loadTarget(id, ordner));
        }
        loadTarget(id, ordner);

        // Notiz (bzw. angefangene neue Notiz), die im Fenster war, wieder zeigen
        function showOpen(key, quiet) {
            const draft = readDrafts().drafts[key];
            if (key === "neu") {
                setCurrentNote(null, null);
                restoreDraft(draft);
                if (!quiet) showToast(INFINITY ? "Dein angefangenes Board ist wieder da." : "Deine angefangene Notiz ist wieder da.", "info");
                return;
            }
            const note = findNote(key);
            if ((note.art || "noteboard") !== MODE) return openOnOwnPage(note.art, "note", note.id);
            setCurrentNote(note.id, note.folder);
            if (draft && draft.state) {
                restoreDraft(draft);
                if (!quiet) showToast(`Deine ungespeicherten Änderungen an „${note.theme || "Ohne Thema"}“ sind wieder da.`, "info");
                return;
            }
            applyState(note);
            dirty = false;
            setDraftStatus("Gespeichert");
        }
    }

    // Notiz aus der Adresse laden (?note=<id>) oder neue Notiz beginnen (?ordner=<Name>)
    function loadTarget(id, ordner) {
        const notes = window.VZ.store.notes;
        const drafts = readDrafts().drafts;
        if (id) {
            const note = notes.find(n => String(n.id) === id);
            if (!note) {
                startEmpty();
                return showToast(`${INFINITY ? "Das Board" : "Die Notiz"} wurde nicht gefunden.`, "error");
            }
            // Notiz gehört auf die andere Seite (Noteboard <-> Infinity Board) -> dorthin
            if ((note.art || "noteboard") !== MODE) return openOnOwnPage(note.art, "note", note.id);
            setCurrentNote(note.id, note.folder);
            setOpen(String(note.id));
            const draft = drafts[String(note.id)];
            if (draft && draft.state) {
                restoreDraft(draft);
                return showToast(`Deine ungespeicherten Änderungen an „${note.theme || "Ohne Thema"}“ sind wieder da.`, "info");
            }
            applyState(note);
            dirty = false;
            setDraftStatus("Gespeichert");
            return showToast(`${NOUN} „${note.theme || "Ohne Thema"}“ geladen.`, "success");
        }
        // Neue Notiz aus einem Ordner heraus (ordner.html -> ?ordner=Name): dort speichern
        const vorhanden = ((window.VZ.data && window.VZ.data.ordner) || []).find(f => f.name === ordner);
        startEmpty(vorhanden ? vorhanden.name : null);
        if (vorhanden) showToast(`${INFINITY ? "Neues Board" : "Neue Notiz"} – wird im Ordner „${vorhanden.name}“ gespeichert.`, "info");
    }

    // Öffnet eine Notiz/geteilte Notiz auf der Seite, zu der sie gehört (param: "note" oder "geteilt")
    function openOnOwnPage(art, param, id) {
        const url = art === "infinity" ? page.dataset.infinityUrl : page.dataset.noteboardUrl;
        window.location.replace(`${url}?${param}=${encodeURIComponent(id)}`);
    }

    // Geteilte Notiz eines Freundes öffnen (Einstellungen -> "Im Noteboard öffnen", ?geteilt=<id>):
    // wird eine neue, noch nicht gespeicherte Notiz mit dem Datum, an dem sie angekommen ist.
    async function openSharedFromUrl() {
        const id = new URLSearchParams(window.location.search).get("geteilt");
        if (!id || DEMO) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("geteilt");
        history.replaceState(null, "", url);

        let shared;
        try {
            shared = (await window.VZ.api(`${window.VZ.urls.geteilt}${encodeURIComponent(id)}/`)).geteilt;
        } catch (error) {
            return showToast("Geteilte Notiz nicht gefunden: " + error.message, "error");
        }
        if ((shared.art || "noteboard") !== MODE) return openOnOwnPage(shared.art, "geteilt", id);
        const from = shared.von.split("#")[0];
        const apply = () => {
            setCurrentNote(null, null);
            clearDraft("neu");
            applyState({ ...shared, date: shared.erhalten.slice(0, 10) });
            dirty = true;
            saveDraft();
            showToast(`„${shared.theme}“ von ${from.charAt(0).toUpperCase() + from.slice(1)} geöffnet – mit „Speichern“ landet sie in deinen Notizen.`, "info");
        };
        askUnsaved(apply);
    }

    // Für andere Skripte / spätere Backend-Anbindung
    window.WB = { getState() { stopEdit(); return snapshot(); } };

    // =====================================================================================================
    //                                      Sprung aus der Ordner-Suche
    // =====================================================================================================
    // ordner.js öffnet ?note=<id>&finde=<Wort>&stelle=<n> (n-ter Treffer im Dokument) bzw. &feld=<k> (k-tes Element mit
    // dem Wort). Alle Treffer werden hervorgehoben (CSS Highlight API, ändert den Text nicht), der gesuchte stärker,
    // und die Stelle wird in die Mitte gescrollt. Die Markierung verschwindet beim Schreiben oder mit Esc.

    // Range über den Text von start bis end (Positionen in VZ.textBlocks(root).full)
    function rangeAt(textNodes, start, end) {
        const a = textNodes.findLast(t => t.start <= start);
        const b = textNodes.findLast(t => t.start < end);
        if (!a || !b) return null;
        const range = document.createRange();
        range.setStart(a.node, start - a.start);
        range.setEnd(b.node, end - b.start);
        return range;
    }

    function clearFind() {
        if (!window.CSS || !CSS.highlights) return;
        CSS.highlights.delete("find_noteboard");
        CSS.highlights.delete("find_active_noteboard");
    }

    function showFindFromUrl() {
        const params = new URLSearchParams(window.location.search);
        const query = (params.get("finde") || "").toLowerCase();
        if (!query) return;
        const url = new URL(window.location.href);
        ["finde", "stelle", "feld"].forEach(key => url.searchParams.delete(key));
        window.history.replaceState(window.history.state, "", url);
        if (String(currentNoteId) !== params.get("note")) return;          // andere Notiz offen (z. B. Rückfrage)
        if (!window.CSS || !CSS.highlights || typeof Highlight === "undefined") return;

        const wantedStelle = params.has("stelle") ? Number(params.get("stelle")) : -1;
        const wantedFeld = params.has("feld") ? Number(params.get("feld")) : -1;
        const ranges = [];
        let target = null;               // Range im Dokument oder Element-Knoten

        const collect = (root, wanted) => {
            const { full, nodes: textNodes } = window.VZ.textBlocks(root);
            window.VZ.findAll(full, query).forEach((pos, n) => {
                const range = rangeAt(textNodes, pos, pos + query.length);
                if (!range) return;
                ranges.push(range);
                if (n === wanted) target = range;
            });
        };

        collect(doc, wantedStelle);
        // Elemente in derselben Reihenfolge und mit derselben Zählung wie ordner.js (findingsOf)
        let feld = 0;
        elements.forEach(data => {
            if (!data.html) return;
            const parsed = new DOMParser().parseFromString(window.VZ.sanitizeHtml(data.html), "text/html").body;
            if (!window.VZ.findAll(window.VZ.textBlocks(parsed).full, query).length) return;
            const node = nodes.get(data.id);
            if (feld === wantedFeld) target = node;
            const text = node && node.querySelector(".el_text_noteboard");
            if (text) collect(text, -1);
            feld++;
        });

        if (!ranges.length && !target) return showToast(`„${query}“ kommt in dieser Notiz nicht mehr vor.`, "info");
        CSS.highlights.set("find_noteboard", new Highlight(...ranges));
        if (target instanceof Range) CSS.highlights.set("find_active_noteboard", new Highlight(target));
        if (!target) return showToast("Die Stelle wurde nicht mehr gefunden – die Treffer sind markiert.", "info");

        // Im Infinity Board nicht scrollen (die Fläche wird verschoben, nicht gescrollt)
        if (INFINITY) return;
        const scrollTarget = target instanceof Range ? target.startContainer.parentElement : target;
        const scroll = () => scrollTarget.isConnected && scrollTarget.scrollIntoView({ block: "center", behavior: "smooth" });
        scroll();
        setTimeout(scroll, 600);                          // Bilder im Text verschieben die Stelle beim Laden noch
        document.addEventListener("input", clearFind, { once: true });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape") clearFind(); });
    }

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    $("sticky_swatch_noteboard").style.background = stickyColor;
    setDocLineHeight(LINE_HEIGHT);
    setTool("select");
    renderTags();
    updateBoardSize();
    applyView();
    loadInitialState();
    showFindFromUrl();
    openSharedFromUrl();
})();
