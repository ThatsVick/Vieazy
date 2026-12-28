/* =======================================================================================================
                        Gemeinsame Notiz-Funktionen (Ordner + Kalender)
   -------------------------------------------------------------------------------------------------------
   Ergänzt window.VZ (aus base.js) um: Notiz-Speicher, Datums-Helfer und die Notiz-Zeile mit den
   Aktionen Vorschau / Bearbeiten / Teilen / Download / Löschen.
   Benötigt base.js + die Partials ui_common.html und note_modals.html auf der Seite.

   Notizen liegen pro Benutzer auf dem Server (core/api.py) und kommen beim Seitenaufruf mit (VZ.data.notizen):
     [{ id, date: "YYYY-MM-DD", theme, tags: [], folder: "Archiv" | "Infinity Board" | Ordnername, groesse (Bytes),
        thumbnail: "", content: "" (HTML des Dokuments), board: { width, elements } }]
   Bilder in Notizen sind Dateien auf dem Server (/bilder/<id>/) – nur für den Besitzer abrufbar.
======================================================================================================= */

(function () {
    "use strict";

    if (!window.VZ) return; // base.js fehlt -> nichts tun
    const root = document.getElementById("note_modals_base"); // Partial mit den Notiz-Modals (optional)

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm } = window.VZ;

    const ARCHIVE = "Archiv";
    const QUICK_FOLDER = "Schnellnotizen";   // Fester Ordner für abgelegte Schnellnotizen (liegen auf dem Server)
    const INFINITY_FOLDER = "Infinity Board"; // Fester Ordner für Infinity Boards (wie das Archiv nach Jahr/Monat)
    const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni",
                    "Juli", "August", "September", "Oktober", "November", "Dezember"];
    const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    const NOTEBOARD_URL = (root && root.dataset.noteboardUrl) || "/notizen/";
    const INFINITY_URL = (root && root.dataset.infinityUrl) || "/infinity/";
    // Seite, auf der eine Notiz bearbeitet wird: Noteboard oder Infinity Board (note.art)
    const noteUrl = (note) => `${note.art === "infinity" ? INFINITY_URL : NOTEBOARD_URL}?note=${encodeURIComponent(note.id)}`;

    // =====================================================================================================
    //                                      Notiz-Speicher
    // =====================================================================================================

    const normalize = (n) => ({ ...n, folder: n.folder || (n.art === "infinity" ? INFINITY_FOLDER : ARCHIVE), tags: n.tags || [] });
    let notes = ((window.VZ.data && window.VZ.data.notizen) || []).map(normalize);

    const store = {
        get notes() { return notes; },
        // Nach dem Speichern im Noteboard: Notiz mit dem Stand vom Server ersetzen bzw. hinzufügen
        upsert(note) {
            const fresh = normalize(note);
            const index = notes.findIndex(n => String(n.id) === String(fresh.id));
            if (index >= 0) notes[index] = fresh;
            else notes.push(fresh);
            return fresh;
        },
        // Auf dem Server löschen (wirft bei Fehlern), danach aus der Liste nehmen
        async remove(id) {
            await window.VZ.api(`${window.VZ.urls.notizen}${id}/`, { method: "DELETE" });
            notes = notes.filter(n => n.id !== id);
        },
        // Ordner umbenannt/gelöscht: Notizen in der Liste anpassen (auf dem Server passiert das automatisch)
        moveFolder(oldName, newName) { notes.forEach(n => { if (n.folder === oldName) n.folder = newName; }); },
    };

    // Erlaubte Bildquellen in Notizen: neu eingefügt (Data-URL) oder schon auf dem Server gespeichert
    const IMAGE_SRC = /^(data:image\/|\/bilder\/[0-9a-f-]{36}\/$)/;

    // =====================================================================================================
    //                                      Helfer
    // =====================================================================================================

    function parseDate(iso) {
        const [y, m, d] = (iso || "").split("-").map(Number);
        return { year: y || 0, month: (m || 1) - 1, day: d || 1 };
    }

    function toIso(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    }

    function formatDate(iso) {
        const { year, month, day } = parseDate(iso);
        if (!year) return "–";
        return `${String(day).padStart(2, "0")}.${String(month + 1).padStart(2, "0")}.${year}`;
    }

    function formatLongDate(iso) {
        const { year, month, day } = parseDate(iso);
        const weekday = WEEKDAYS[new Date(year, month, day).getDay()];
        return `${weekday}, ${day}. ${MONTHS[month]} ${year}`;
    }

    function byDateDesc(a, b) { return (b.date || "").localeCompare(a.date || ""); }

    // Zuletzt gespeicherte zuerst (Feld „saved“ = Zeitpunkt des letzten Speicherns), sonst nach Datum
    function bySavedDesc(a, b) { return (b.saved || "").localeCompare(a.saved || "") || byDateDesc(a, b); }

    function plural(count, one, many) { return `${count} ${count === 1 ? one : many}`; }

    function noteLabel(note) { return `„${note.theme || "Ohne Thema"}“ vom ${formatDate(note.date)}`; }

    // Entfernt Skripte und Event-Attribute aus gespeichertem Notiz-HTML, bevor es angezeigt wird
    function sanitizeHtml(html) {
        const doc = new DOMParser().parseFromString(html || "", "text/html");
        doc.querySelectorAll("script, iframe, object, embed, style, link, meta").forEach(n => n.remove());
        doc.querySelectorAll("*").forEach(node => {
            [...node.attributes].forEach(attr => {
                const name = attr.name.toLowerCase();
                const value = attr.value.trim().toLowerCase();
                if (name.startsWith("on") || ((name === "href" || name === "src") && value.startsWith("javascript:"))) {
                    node.removeAttribute(attr.name);
                }
            });
        });
        return doc.body.innerHTML;
    }

    function plainText(html) {
        const doc = new DOMParser().parseFromString(html || "", "text/html");
        doc.querySelectorAll("p, div, li, h1, h2, h3, br").forEach(n => n.append("\n"));
        return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
    }

    // Text eines Bereichs der Reihe nach – für die Fundstellen der Ordner-Suche und den Sprung dorthin im Noteboard.
    // Beide Seiten zählen damit gleich: full = aller Text hintereinander, parts = Absätze (zusammenhängender Text
    // desselben Blocks) mit start/end in full, nodes = Textknoten mit ihrem Start in full.
    const TEXT_BLOCKS = "p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th";

    function textBlocks(root) {
        const walker = (root.ownerDocument || document).createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const parts = [];
        const nodes = [];
        let full = "";
        let node;
        while ((node = walker.nextNode())) {
            const block = node.parentElement ? node.parentElement.closest(TEXT_BLOCKS) : null;
            if (!parts.length || parts[parts.length - 1].block !== block) parts.push({ block, start: full.length, end: full.length });
            nodes.push({ node, start: full.length });
            full += node.data;
            parts[parts.length - 1].end = full.length;
        }
        return { full, parts, nodes };
    }

    // Alle Positionen von query (klein geschrieben) in text, ohne Groß/klein zu beachten
    function findAll(text, query) {
        const low = text.toLowerCase();
        const found = [];
        let i = query ? low.indexOf(query) : -1;
        while (i !== -1) {
            found.push(i);
            i = low.indexOf(query, i + query.length);
        }
        return found;
    }

    // Notiz im Text (<mark class="textnote_base" data-note="…">): neue Notizen haben Formatierung (data-html="1",
    // data-note = HTML), alte nur reinen Text. Farbe steht als style="--note_color: #…" am <mark>.
    function noteHtml(mark) {
        const raw = mark.dataset.note || "";
        if (mark.dataset.html) return sanitizeHtml(raw);
        const box = document.createElement("div");
        box.textContent = raw;
        return box.innerHTML.replace(/\n/g, "<br>");
    }

    const notePlain = (mark) => (mark.dataset.html ? plainText(mark.dataset.note) : (mark.dataset.note || "").trim());

    // Größe einer Notiz in Bytes (Text, Whiteboard-Elemente und Bilder) – vom Server berechnet
    function noteSize(note) {
        return typeof note.groesse === "number" ? note.groesse : new Blob([JSON.stringify(note)]).size;
    }

    function formatSize(bytes) {
        const mb = bytes / (1024 * 1024);
        if (mb > 0 && mb < 0.01) return "< 0,01 MB";
        return mb.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " MB";
    }

    // =====================================================================================================
    //                                      Formen (SVG) – Noteboard + Vorschau
    // =====================================================================================================

    const SHAPES = {
        line:       { label: "Linie",             icon: "fas fa-minus",             w: 220, h: 40,  closed: false },
        arrow:      { label: "Pfeil",             icon: "fas fa-arrow-right-long",  w: 220, h: 40,  closed: false },
        elbow:      { label: "Gewinkelter Pfeil", icon: "fas fa-arrow-turn-down",   w: 200, h: 120, closed: false },
        blockarrow: { label: "Blockpfeil",        icon: "fas fa-play",              w: 200, h: 100, closed: true },
        rect:       { label: "Rechteck",          icon: "far fa-square",            w: 200, h: 120, closed: true },
        oval:       { label: "Oval",              icon: "far fa-circle",            w: 180, h: 120, closed: true },
        diamond:    { label: "Raute",             icon: "fas fa-diamond",           w: 160, h: 140, closed: true },
        triangle:   { label: "Dreieck",           icon: "fas fa-caret-up",          w: 160, h: 140, closed: true },
    };


    // Zeichnet die Form in echten Pixel-Koordinaten, damit Pfeilspitzen beim Skalieren nicht verzerren.
    // fill: fehlt = Standard (Randfarbe, leicht durchsichtig), "none" = keine Füllung, sonst eigene Farbe
    function shapeSvg(shape, w, h, color, fill) {
        const sw = 3;                     // Strichstärke
        const p = sw + 1;                 // Innenabstand
        const a = Math.min(16, w / 3, h); // Größe der Pfeilspitze
        const head = (x, y) => `<polygon points="${x},${y} ${x - a},${y - a * 0.6} ${x - a},${y + a * 0.6}" fill="${color}" />`;
        const common = `stroke="${color}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;
        const filled = fill === "none" ? `${common} fill="none"`
            : /^#[0-9a-f]{3,8}$/i.test(fill || "") ? `${common} fill="${fill}"`
            : `${common} fill="${color}" fill-opacity="0.18"`;
        let inner = "";

        switch (shape) {
            case "line":
                inner = `<line x1="${p}" y1="${h / 2}" x2="${w - p}" y2="${h / 2}" ${common} />`;
                break;
            case "arrow":
                inner = `<line x1="${p}" y1="${h / 2}" x2="${w - p - a + 2}" y2="${h / 2}" ${common} />${head(w - p, h / 2)}`;
                break;
            case "elbow": {
                const y1 = p + 6, y2 = h - p - a * 0.6;
                inner = `<path d="M ${p} ${y1} H ${w / 2} V ${y2} H ${w - p - a + 2}" fill="none" ${common} />${head(w - p, y2)}`;
                break;
            }
            case "blockarrow": {
                const tip = w - Math.min(w * 0.4, h * 0.7);
                inner = `<polygon points="${p},${h * 0.3} ${tip},${h * 0.3} ${tip},${p} ${w - p},${h / 2} ${tip},${h - p} ${tip},${h * 0.7} ${p},${h * 0.7}" ${filled} />`;
                break;
            }
            case "rect":
                inner = `<rect x="${p}" y="${p}" width="${w - 2 * p}" height="${h - 2 * p}" rx="8" ${filled} />`;
                break;
            case "oval":
                inner = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - p}" ry="${h / 2 - p}" ${filled} />`;
                break;
            case "diamond":
                inner = `<polygon points="${w / 2},${p} ${w - p},${h / 2} ${w / 2},${h - p} ${p},${h / 2}" ${filled} />`;
                break;
            case "triangle":
                inner = `<polygon points="${w / 2},${p} ${w - p},${h - p} ${p},${h - p}" ${filled} />`;
                break;
        }
        return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
    }

    // Gut lesbare Schriftfarbe auf einer Füllfarbe (dunkel auf hellen, weiß auf dunklen Farben)
    // Nimmt "#rrggbb"/"#rgb" und (für berechnete Farben aus getComputedStyle) "rgb(r, g, b)"
    function readableOn(hex) {
        const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(hex || "");
        if (!rgb && !/^#[0-9a-f]{3,8}$/i.test(hex || "")) return "#ffffff";
        const full = rgb ? "" : hex.length < 7 ? [...hex.slice(1, 4)].map(c => c + c).join("") : hex.slice(1, 7);
        const [r, g, b] = rgb ? rgb.slice(1, 4).map(Number) : [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
        return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#1d1d24" : "#ffffff";
    }

    // Speicher & Helfer stehen immer zur Verfügung (z. B. für das Noteboard)
    Object.assign(window.VZ, {
        ARCHIVE, QUICK_FOLDER, INFINITY_FOLDER, MONTHS, WEEKDAYS, NOTEBOARD_URL, INFINITY_URL, noteUrl, IMAGE_SRC,
        store,
        parseDate, toIso, formatDate, formatLongDate, byDateDesc, bySavedDesc, plural, sanitizeHtml, plainText, textBlocks, findAll, noteHtml, notePlain, noteSize, formatSize,
        SHAPES, shapeSvg, readableOn,
    });

    // Ohne das Partial note_modals.html keine Notiz-Aktionen
    if (!root) return;

    // =====================================================================================================
    //                                      Notiz-Aktionen
    // =====================================================================================================

    // ---------------------------------------------------------------- Vorschau
    let previewNote = null;

    // options.buttons: [[icon, text, handler, extraClass]] statt "Bearbeiten" (z. B. für geteilte Notizen)
    function openPreview(note, options = {}) {
        previewNote = note;
        note = normalize(note);
        $("preview_title_base").textContent = note.theme || "Ohne Thema";

        const meta = $("preview_meta_base");
        meta.innerHTML = "";
        meta.append(el("span", "preview_date_base", formatDate(note.date)));
        note.tags.forEach(tag => meta.appendChild(el("span", "tag_base", "#" + tag)));

        const frame = $("preview_frame_base");
        frame.innerHTML = "";
        const elements = (note.board && note.board.elements) || [];
        let board = null;
        if (note.thumbnail) {
            const img = el("img", "preview_img_base");
            img.src = note.thumbnail;
            img.alt = "Vorschau: " + (note.theme || "Notiz");
            frame.appendChild(img);
        } else if (note.content || elements.length) {
            board = createBoardPreview(note);
            frame.appendChild(board);
        } else {
            frame.appendChild(el("p", "empty_text_base", "Für diese Notiz gibt es noch keine Vorschau."));
        }
        const buttons = $("preview_buttons_base");
        buttons.querySelectorAll(".preview_custom_base").forEach(b => b.remove());
        $("preview_edit_btn_base").classList.toggle("hidden_base", !!options.buttons);
        (options.buttons || []).forEach(([icon, label, handler, extra]) => {
            const btn = el("button", "button_neon_base preview_custom_base" + (extra ? " " + extra : ""));
            btn.type = "button";
            btn.append(iconEl(icon), document.createTextNode("  " + label));
            btn.addEventListener("click", handler);
            buttons.appendChild(btn);
        });

        openModal("preview_modal_base");
        if (board) fitBoardPreview(board);
    }

    // Baut das Noteboard (Dokument + Whiteboard-Elemente) in Originalgröße nach – nur zum Ansehen
    function createBoardPreview(note) {
        let elements = (note.board && note.board.elements) || [];
        if (note.art === "infinity" && elements.length) {
            // Infinity Board: Elemente können überall liegen (auch negativ) -> an die linke obere Ecke rücken
            const minX = Math.min(...elements.map(e => e.x)) - 20, minY = Math.min(...elements.map(e => e.y)) - 20;
            elements = elements.map(e => ({ ...e, x: e.x - minX, y: e.y - minY }));
            const right = Math.max(...elements.map(e => e.x + Math.max(e.w, e.h))) + 20;
            note = { ...note, content: "", board: { ...note.board, elements, width: right } };
        }
        const rightEdge = elements.reduce((max, e) => Math.max(max, e.x + e.w), 0);
        const width = (note.board && note.board.width) || Math.max(900, rightEdge + 40);
        const bottom = elements.reduce((max, e) => Math.max(max, e.y + Math.max(e.w, e.h)), 0);

        const wrap = el("div", "preview_board_base");
        const canvas = el("div", "preview_canvas_base");
        canvas.style.width = Math.max(width, rightEdge + 20) + "px";   // Elemente rechts außerhalb bleiben sichtbar
        canvas.style.minHeight = (bottom + 30) + "px";

        const doc = el("div", "preview_doc_base");
        doc.innerHTML = sanitizeHtml(note.content);
        doc.style.width = width + "px";
        if (note.board && note.board.lineHeight) doc.style.lineHeight = note.board.lineHeight;
        canvas.appendChild(doc);

        [...elements].sort((a, b) => a.z - b.z).forEach(data => {
            const node = createPreviewElement(data);
            if (node) canvas.appendChild(node);
        });
        // Notizen im Text (Dokument, Notizblätter, Textfelder): beim Überfahren anzeigen
        canvas.querySelectorAll(".textnote_base").forEach(mark => { mark.title = notePlain(mark); });

        wrap.appendChild(canvas);
        return wrap;
    }

    function createPreviewElement(data) {
        const color = /^#[0-9a-f]{3,8}$/i.test(data.color || "") ? data.color : "#ffffff";
        const node = el("div", `preview_el_base preview_${data.type}_base`);
        node.style.left = data.x + "px";
        node.style.top = data.y + "px";
        node.style.width = data.w + "px";
        node.style.height = data.h + "px";
        if (data.rot) node.style.transform = `rotate(${data.rot}deg)`;

        const addText = (className) => {
            const text = el("div", className);
            text.innerHTML = sanitizeHtml(data.html);
            if (data.lh) text.style.lineHeight = data.lh;
            node.appendChild(text);
        };

        switch (data.type) {
            case "sticky": {
                // Papier als eigene Ebene: die umgeknickte Ecke schneidet nur das Papier ab, nicht das Klebeband
                const paper = el("div", "paper_sticky_base");
                paper.style.backgroundColor = color;
                node.appendChild(paper);
                node.style.color = "#1d1d24";
                if (data.mini) {
                    // Kleines Notizblatt (Noteboard): nur „Notiz“, der Inhalt erscheint beim Überfahren
                    paper.appendChild(el("div", "mini_label_base", "Notiz"));
                    node.title = plainText(data.html) || "Leere Notiz";
                    break;
                }
                const text = el("div", "preview_text_inner_base");
                text.innerHTML = sanitizeHtml(data.html);
                if (data.lh) text.style.lineHeight = data.lh;
                paper.appendChild(text);
                break;
            }
            case "text":
                node.style.color = color;
                if (/^#[0-9a-f]{3,8}$/i.test(data.border || "")) {      // Rand (fehlt = kein Rand)
                    node.classList.add("frame_text_base");
                    node.style.borderColor = data.border;
                }
                addText("preview_text_inner_base");
                break;
            case "shape": {
                const def = SHAPES[data.shape];
                if (!def) return null;
                const svg = el("div", "preview_svg_base");
                svg.innerHTML = shapeSvg(data.shape, data.w, data.h, color, data.fill);
                node.appendChild(svg);
                if (def.closed) {
                    addText("preview_label_base");
                    if (data.fill && data.fill !== "none") node.style.color = readableOn(data.fill);
                }
                break;
            }
            case "image": {
                if (!IMAGE_SRC.test(data.src || "")) return null;
                const img = el("img");
                img.src = data.src;
                img.alt = "Bild";
                node.appendChild(img);
                break;
            }
            default:
                return null;
        }
        return node;
    }

    // Verkleinert das nachgebaute Board auf die Breite des Vorschau-Fensters
    function fitBoardPreview(wrap) {
        const canvas = wrap.firstElementChild;
        const scale = Math.min(1, wrap.clientWidth / canvas.offsetWidth);
        canvas.style.transform = `scale(${scale})`;
        wrap.style.height = Math.ceil(canvas.offsetHeight * scale) + "px";
    }

    $("preview_edit_btn_base").addEventListener("click", () => { if (previewNote) editNote(previewNote); });

    // ---------------------------------------------------------------- Bearbeiten
    function editNote(note) {
        if (window.VZ.DEMO) {
            return showToast("In der Demo kannst du Notizen ansehen – zum Bearbeiten im Noteboard bitte anmelden.", "info");
        }
        window.location.href = noteUrl(note);
    }

    // ---------------------------------------------------------------- Teilen
    // Nur an Freunde: Auswahl aus der Freundesliste. Der Freund bekommt eine Kopie (core/api.py: geteilt_api).
    let shareNote = null;
    const friendName = (id) => { const name = id.split("#")[0]; return name.charAt(0).toUpperCase() + name.slice(1); };

    function openShare(note) {
        shareNote = note;
        $("share_file_base").textContent = `${formatDate(note.date)} · ${note.theme || "Ohne Thema"}`;

        const friends = ((window.VZ.data && window.VZ.data.freunde && window.VZ.data.freunde.freunde) || [])
            .map(f => f.id).sort();
        const select = $("share_friend_select_base");
        select.innerHTML = "";
        friends.forEach(id => {
            const option = el("option", "", `${friendName(id)} (${id})`);
            option.value = id;
            select.appendChild(option);
        });
        select.classList.toggle("hidden_base", !friends.length);
        $("share_hint_base").classList.toggle("hidden_base", friends.length > 0);
        $("share_send_btn_base").disabled = !friends.length;
        openModal("share_modal_base");
    }

    async function sendShare() {
        const friend = $("share_friend_select_base").value;
        if (!shareNote || !friend) return;
        const button = $("share_send_btn_base");
        button.disabled = true;
        try {
            await window.VZ.api(window.VZ.urls.geteilt, { method: "POST", body: { notiz: shareNote.id, an: friend } });
            closeModal("share_modal_base");
            showToast(`${noteLabel(shareNote)} an ${friendName(friend)} geschickt.`, "success");
        } catch (error) {
            showToast("Nicht geteilt: " + error.message, "error");
        } finally {
            button.disabled = false;
        }
    }

    $("share_send_btn_base").addEventListener("click", sendShare);

    // ---------------------------------------------------------------- Download
    let downloadNote = null;

    function openDownload(note) {
        downloadNote = note;
        $("download_text_base").textContent = noteLabel(note);
        openModal("download_modal_base");
    }

    function fileName(note, ext) {
        const base = `${note.date || "notiz"}_${(note.theme || "notiz")}`.replace(/[^\wäöüÄÖÜß-]+/g, "_");
        return `${base}.${ext}`;
    }

    function downloadAsPdf(note) {
        // Öffnet eine Druckansicht – dort "Als PDF speichern" wählen
        const win = window.open("", "_blank");
        if (!win) return showToast("Pop-up blockiert – bitte Pop-ups erlauben.", "error");
        const doc = win.document;
        doc.title = fileName(note, "pdf");
        const style = doc.createElement("style");
        style.textContent = "body{font-family:system-ui,sans-serif;margin:40px;color:#111}" +
            "header{border-bottom:2px solid #a100b8;margin-bottom:20px;padding-bottom:10px}" +
            "h1{margin:0 0 6px}small{color:#555}" +
            ".textnote_base{background:#fffbe0;border:1.5px solid var(--note_color,#c9a800);border-radius:6px;padding:0 4px}" +
            "sup{color:#a100b8;font-weight:700}footer{margin-top:28px;border-top:1px solid #ccc;padding-top:10px}";
        doc.head.appendChild(style);
        const header = doc.createElement("header");
        const h1 = doc.createElement("h1");
        h1.textContent = note.theme || "Ohne Thema";
        const meta = doc.createElement("small");
        meta.textContent = `${formatDate(note.date)}  ·  ${note.tags.map(t => "#" + t).join(" ")}`;
        header.append(h1, meta);
        const body = doc.createElement("main");
        if (note.thumbnail) {
            const img = doc.createElement("img");
            img.src = note.thumbnail;
            img.style.maxWidth = "100%";
            body.appendChild(img);
        } else {
            body.innerHTML = sanitizeHtml(note.content);
        }
        doc.body.append(header, body);

        // Notizen im Text als Fußnoten unter dem Dokument
        const marks = note.thumbnail ? [] : [...body.querySelectorAll(".textnote_base")];
        if (marks.length) {
            const footer = doc.createElement("footer");
            const list = doc.createElement("ol");
            marks.forEach((mark, i) => {
                const sup = doc.createElement("sup");
                sup.textContent = i + 1;
                mark.after(sup);
                const item = doc.createElement("li");
                item.textContent = `„${mark.textContent}“: ${notePlain(mark)}`;
                list.appendChild(item);
            });
            const title = doc.createElement("h3");
            title.textContent = "Notizen im Text";
            footer.append(title, list);
            doc.body.appendChild(footer);
        }
        win.focus();
        setTimeout(() => win.print(), 300);
    }

    function downloadAsImage(note) {
        if (note.thumbnail) {
            const a = el("a");
            a.href = note.thumbnail;
            a.download = fileName(note, "png");
            a.click();
            return;
        }
        // Kein Thumbnail vorhanden: einfaches Bild aus dem Text erzeugen
        const width = 1200, padding = 60, lineHeight = 34;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        ctx.font = "24px system-ui, sans-serif";

        const lines = [];
        plainText(note.content).split("\n").forEach(paragraph => {
            let line = "";
            paragraph.split(" ").forEach(word => {
                const test = line ? line + " " + word : word;
                if (ctx.measureText(test).width > width - padding * 2) { lines.push(line); line = word; }
                else line = test;
            });
            lines.push(line);
        });

        canvas.width = width;
        canvas.height = Math.max(500, padding * 2 + 140 + lines.length * lineHeight);
        const gradient = ctx.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, "#a100b8");
        gradient.addColorStop(1, "#0077b6");

        ctx.fillStyle = "#0d0d12";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, 8);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 40px system-ui, sans-serif";
        ctx.fillText(note.theme || "Ohne Thema", padding, padding + 30);
        ctx.fillStyle = "#40c9ff";
        ctx.font = "22px system-ui, sans-serif";
        ctx.fillText(`${formatDate(note.date)}   ${note.tags.map(t => "#" + t).join("  ")}`, padding, padding + 70);

        ctx.fillStyle = "#e2e2e2";
        ctx.font = "24px system-ui, sans-serif";
        lines.forEach((line, i) => ctx.fillText(line, padding, padding + 140 + i * lineHeight));

        const a = el("a");
        a.href = canvas.toDataURL("image/png");
        a.download = fileName(note, "png");
        a.click();
    }

    document.querySelectorAll(".download_option_base").forEach(btn => {
        btn.addEventListener("click", () => {
            if (!downloadNote) return;
            closeModal("download_modal_base");
            if (btn.dataset.format === "pdf") downloadAsPdf(downloadNote);
            else downloadAsImage(downloadNote);
        });
    });

    // ---------------------------------------------------------------- Löschen
    function confirmDeleteNote(note, onDeleted) {
        openConfirm("Notiz löschen?", `${noteLabel(note)} wird endgültig gelöscht.`, "Löschen", async () => {
            try {
                await store.remove(note.id);
            } catch (error) {
                return showToast("Nicht gelöscht: " + error.message, "error");
            }
            closeModal("preview_modal_base");
            showToast("Notiz gelöscht.", "success");
            if (onDeleted) onDeleted(note);
        });
    }

    // =====================================================================================================
    //                                      Notiz-Zeile
    // =====================================================================================================

    // Erzeugt eine Zeile: Datum | Thema | (Ordner) | Tags | (Größe) | Aktionen
    // options: { showFolder: bool, showSize: bool, onDeleted: function(note) }
    function createNoteRow(note, options = {}) {
        const { showFolder = false, showSize = false, onDeleted } = options;
        const row = el("div", "row_base note_row_base" + (showFolder ? " with_folder_base" : "") + (showSize ? " with_size_base" : ""));

        row.appendChild(el("span", "note_date_base", formatDate(note.date)));
        const theme = el("span", "note_theme_base", note.theme || "Ohne Thema");
        if (note.art === "infinity") {                 // Infinity Board am Symbol erkennbar (auch in eigenen Ordnern)
            const icon = iconEl("fas fa-infinity note_art_base");
            icon.title = "Infinity Board";
            theme.prepend(icon, document.createTextNode(" "));
        }
        row.appendChild(theme);

        if (showFolder) {
            const folderCell = el("span", "note_folder_base");
            folderCell.append(iconEl(note.folder === ARCHIVE ? "fas fa-box-archive" : note.folder === INFINITY_FOLDER ? "fas fa-infinity" : "fas fa-folder"),
                              document.createTextNode(" " + note.folder));
            row.appendChild(folderCell);
        }

        const tagCell = el("span", "note_tags_base");
        note.tags.forEach(tag => tagCell.appendChild(el("span", "tag_base", "#" + tag)));
        row.appendChild(tagCell);

        if (showSize) {
            const size = el("span", "note_size_base", formatSize(noteSize(note)));
            size.title = "Speichergröße der Notiz";
            row.appendChild(size);
        }

        const actions = el("span", "note_actions_base");
        [
            ["fas fa-eye", "Vorschau", () => openPreview(note)],
            ["fas fa-pen", "Bearbeiten", () => editNote(note)],
            ["fas fa-share-nodes", "Teilen", () => openShare(note)],
            ["fas fa-download", "Herunterladen", () => openDownload(note)],
            ["fas fa-trash", "Löschen", () => confirmDeleteNote(note, onDeleted), "icon_btn_danger_base"],
        ].forEach(([icon, title, handler, extra]) => {
            const btn = el("button", "icon_btn_base action_btn_base" + (extra ? " " + extra : ""));
            btn.type = "button";
            btn.title = title;
            btn.setAttribute("aria-label", title);
            btn.appendChild(iconEl(icon));
            btn.addEventListener("click", (e) => { e.stopPropagation(); handler(); });
            actions.appendChild(btn);
        });
        row.appendChild(actions);

        // Doppelklick auf die Zeile öffnet die Vorschau
        row.addEventListener("dblclick", () => openPreview(note));
        return row;
    }

    // =====================================================================================================
    //                                      Export
    // =====================================================================================================

    Object.assign(window.VZ, {
        openPreview, editNote, openShare, openDownload, confirmDeleteNote, createNoteRow,
    });
})();
