/* =======================================================================================================
                        Gemeinsame Notiz-Funktionen (Ordner + Kalender)
   -------------------------------------------------------------------------------------------------------
   Ergänzt window.VZ (aus ui_common.js) um: Notiz-Speicher, Datums-Helfer und die Notiz-Zeile mit den
   Aktionen Vorschau / Bearbeiten / Teilen / Download / Löschen.
   Benötigt ui_common.js + die Partials ui_common.html und note_modals.html auf der Seite.

   Notizen liegen vorerst im localStorage unter "fo_saved_notes" (bis das Backend steht):
     [{ id, date: "YYYY-MM-DD", theme, tags: [], folder: "Archiv" | Ordnername,
        thumbnail: "" (Bild-URL/DataURL), content: "" (HTML vom Whiteboard) }]
======================================================================================================= */

(function () {
    "use strict";

    if (!window.VZ) return; // ui_common.js fehlt -> nichts tun
    const root = document.getElementById("vz_note_modals"); // Partial mit den Notiz-Modals (optional)

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm } = window.VZ;

    const ARCHIVE = "Archiv";
    const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni",
                    "Juli", "August", "September", "Oktober", "November", "Dezember"];
    const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
    const WHITEBOARD_URL = (root && root.dataset.whiteboardUrl) || "/notizen/";

    // Beispiel-Notizen, solange noch nichts gespeichert wurde (werden erst bei einer Änderung gespeichert)
    const DEMO_NOTES = [
        { id: 1, date: "2026-12-10", theme: "Projekt Whiteboard", tags: ["CSS", "JS"], folder: ARCHIVE, thumbnail: "",
          content: "<h2>Whiteboard</h2><p>Sidebar-Icons fertig, Popover für Farben und Formen eingebaut.</p><ul><li>Formen zeichnen</li><li>Bilder einfügen</li></ul>" },
        { id: 2, date: "2026-12-02", theme: "Django Grundlagen", tags: ["Python", "Django"], folder: ARCHIVE, thumbnail: "",
          content: "<h2>Django</h2><p>Models, Views, URLs und Templates – wie hängt alles zusammen?</p>" },
        { id: 3, date: "2026-11-18", theme: "Kanban Planung", tags: ["Organisation"], folder: ARCHIVE, thumbnail: "",
          content: "<p>Spalten: Aufgaben, In Bearbeitung, Wichtig, Fertig.</p>" },
        { id: 4, date: "2025-06-03", theme: "Prüfungsvorbereitung", tags: ["Schule", "Lernen"], folder: ARCHIVE, thumbnail: "",
          content: "<p>Lernplan für die Abschlussprüfung.</p>" },
    ];

    // =====================================================================================================
    //                                      Notiz-Speicher
    // =====================================================================================================

    function loadNotes() {
        const stored = localStorage.getItem("fo_saved_notes");
        let list;
        try { list = stored ? JSON.parse(stored) : DEMO_NOTES.map(n => ({ ...n })); } catch { list = []; }
        return list.map(n => ({ ...n, folder: n.folder || ARCHIVE, tags: n.tags || [] }));
    }

    let notes = loadNotes();

    const store = {
        get notes() { return notes; },
        save() { localStorage.setItem("fo_saved_notes", JSON.stringify(notes)); },
        remove(id) { notes = notes.filter(n => n.id !== id); this.save(); },
    };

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

    // Speicher & Helfer stehen immer zur Verfügung (z. B. für das Noteboard)
    Object.assign(window.VZ, {
        ARCHIVE, MONTHS, WEEKDAYS, WHITEBOARD_URL,
        store,
        parseDate, toIso, formatDate, formatLongDate, byDateDesc, plural, sanitizeHtml,
    });

    // Ohne das Partial note_modals.html keine Notiz-Aktionen
    if (!root) return;

    // =====================================================================================================
    //                                      Notiz-Aktionen
    // =====================================================================================================

    // ---------------------------------------------------------------- Vorschau
    let previewNote = null;

    function openPreview(note) {
        previewNote = note;
        $("vz_preview_title").textContent = note.theme || "Ohne Thema";

        const meta = $("vz_preview_meta");
        meta.innerHTML = "";
        meta.append(el("span", "vz_preview_date", formatDate(note.date)));
        note.tags.forEach(tag => meta.appendChild(el("span", "vz_tag", "#" + tag)));

        const frame = $("vz_preview_frame");
        frame.innerHTML = "";
        if (note.thumbnail) {
            const img = el("img", "vz_preview_img");
            img.src = note.thumbnail;
            img.alt = "Vorschau: " + (note.theme || "Notiz");
            frame.appendChild(img);
        } else if (note.content) {
            const paper = el("div", "vz_preview_paper");
            paper.innerHTML = sanitizeHtml(note.content);
            frame.appendChild(paper);
        } else {
            frame.appendChild(el("p", "vz_empty_text", "Für diese Notiz gibt es noch keine Vorschau."));
        }
        openModal("vz_preview_modal");
    }

    $("vz_preview_edit_btn").addEventListener("click", () => { if (previewNote) editNote(previewNote); });

    // ---------------------------------------------------------------- Bearbeiten
    function editNote(note) {
        window.location.href = `${WHITEBOARD_URL}?note=${encodeURIComponent(note.id)}`;
    }

    // ---------------------------------------------------------------- Teilen
    function openShare(note) {
        $("vz_share_text").textContent = noteLabel(note);
        $("vz_share_link").value = `${window.location.origin}${WHITEBOARD_URL}?note=${encodeURIComponent(note.id)}`;
        $("vz_share_friend_input").value = "";
        openModal("vz_share_modal");
    }

    async function copyShareLink() {
        const input = $("vz_share_link");
        try {
            await navigator.clipboard.writeText(input.value);
        } catch {
            input.select();
            document.execCommand("copy");
        }
        showToast("Link in die Zwischenablage kopiert.", "success");
    }

    function sendShare() {
        const input = $("vz_share_friend_input");
        const friend = input.value.trim();
        if (!friend) {
            input.focus();
            return showToast("Bitte gib einen Benutzernamen ein.", "error");
        }
        closeModal("vz_share_modal");
        // TODO Backend: Notiz serverseitig für den Benutzer freigeben
        showToast(`Teilen mit „${friend}“ ist verfügbar, sobald das Backend steht.`, "info");
    }

    $("vz_share_copy_btn").addEventListener("click", copyShareLink);
    $("vz_share_send_btn").addEventListener("click", sendShare);
    $("vz_share_friend_input").addEventListener("keydown", (e) => { if (e.key === "Enter") sendShare(); });

    // ---------------------------------------------------------------- Download
    let downloadNote = null;

    function openDownload(note) {
        downloadNote = note;
        $("vz_download_text").textContent = noteLabel(note);
        openModal("vz_download_modal");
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
            "h1{margin:0 0 6px}small{color:#555}";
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

    document.querySelectorAll(".vz_download_option").forEach(btn => {
        btn.addEventListener("click", () => {
            if (!downloadNote) return;
            closeModal("vz_download_modal");
            if (btn.dataset.format === "pdf") downloadAsPdf(downloadNote);
            else downloadAsImage(downloadNote);
        });
    });

    // ---------------------------------------------------------------- Löschen
    function confirmDeleteNote(note, onDeleted) {
        openConfirm("Notiz löschen?", `${noteLabel(note)} wird endgültig gelöscht.`, "Löschen", () => {
            store.remove(note.id);
            closeModal("vz_preview_modal");
            showToast("Notiz gelöscht.", "success");
            if (onDeleted) onDeleted(note);
        });
    }

    // =====================================================================================================
    //                                      Notiz-Zeile
    // =====================================================================================================

    // Erzeugt eine Zeile: Datum | Thema | (Ordner) | Tags | Aktionen
    // options: { showFolder: bool, onDeleted: function(note) }
    function createNoteRow(note, options = {}) {
        const { showFolder = false, onDeleted } = options;
        const row = el("div", "vz_row vz_note_row" + (showFolder ? " vz_with_folder" : ""));

        row.appendChild(el("span", "vz_note_date", formatDate(note.date)));
        row.appendChild(el("span", "vz_note_theme", note.theme || "Ohne Thema"));

        if (showFolder) {
            const folderCell = el("span", "vz_note_folder");
            folderCell.append(iconEl(note.folder === ARCHIVE ? "fas fa-box-archive" : "fas fa-folder"),
                              document.createTextNode(" " + note.folder));
            row.appendChild(folderCell);
        }

        const tagCell = el("span", "vz_note_tags");
        note.tags.forEach(tag => tagCell.appendChild(el("span", "vz_tag", "#" + tag)));
        row.appendChild(tagCell);

        const actions = el("span", "vz_note_actions");
        [
            ["fas fa-eye", "Vorschau", () => openPreview(note)],
            ["fas fa-pen", "Bearbeiten", () => editNote(note)],
            ["fas fa-share-nodes", "Teilen", () => openShare(note)],
            ["fas fa-download", "Herunterladen", () => openDownload(note)],
            ["fas fa-trash", "Löschen", () => confirmDeleteNote(note, onDeleted), "vz_action_delete"],
        ].forEach(([icon, title, handler, extra]) => {
            const btn = el("button", "vz_icon_btn vz_action_btn" + (extra ? " " + extra : ""));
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
