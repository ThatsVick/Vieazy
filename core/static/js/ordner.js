/* =======================================================================================================
                                    Ordner-Seite (ordner.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notizen_base.js (Notiz-Speicher, Modals, Notiz-Zeilen).
   Eigene Ordner liegen pro Benutzer auf dem Server (VZ.data.ordner: [{ id, name }], core/api.py)
   Feste Ordner: "Archiv" (Noteboard-Notizen) und "Infinity Board" (Boards) – beide Jahr -> Monat -> Notizen –
   und "Schnellnotizen" (eine Ebene, Notizblätter, kommen pro Benutzer vom Server: api/schnellnotizen/)
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_ordner");
    if (!page || !window.VZ) return; // Nur auf der Ordner-Seite ausführen

    const { ARCHIVE, QUICK_FOLDER, INFINITY_FOLDER, MONTHS, store, el, iconEl, parseDate, formatDate, byDateDesc, bySavedDesc, plural,
            showToast, openModal, closeModal, openConfirm, createNoteRow, api } = window.VZ;

    const quickUrl = page.dataset.quickUrl;
    let quickNotes = null;           // null = noch nicht geladen
    let quickError = "";

    let folders = loadFolders();

    // Aktuelle Ansicht: { type: "home" | "years" | "months" | "notes" | "quick" | "search", folder, year, month }
    let view = { type: "home" };
    let viewBeforeSearch = null;

    const $ = (id) => document.getElementById(id);
    const folderGrid = $("folder_grid_ordner");
    const contentBody = $("content_body_ordner");
    const breadcrumb = $("breadcrumb_ordner");
    const backBtn = $("back_btn_ordner");
    const countBadge = $("count_badge_ordner");
    const searchInput = $("searchbar_ordner");
    const searchFilter = $("search_filter_ordner");

    // =====================================================================================================
    //                                      Ordner-Speicher
    // =====================================================================================================

    function loadFolders() { return ((window.VZ.data && window.VZ.data.ordner) || []).map(f => ({ ...f })); }

    // Eigene Liste und die Seitendaten gleich halten (z. B. für "Speichern unter")
    function syncFolders() { if (window.VZ.data) window.VZ.data.ordner = folders.map(f => ({ ...f })); }

    function notesInFolder(name) { return store.notes.filter(n => n.folder === name); }

    // Feste Ordner mit Jahr -> Monat -> Notizen
    const isDated = (folder) => folder === ARCHIVE || folder === INFINITY_FOLDER;
    // Bezeichnung für die Einträge: Boards im Ordner „Infinity Board“, sonst Notizen
    const countLabel = (n, folder = view.folder) => folder === INFINITY_FOLDER ? plural(n, "Board", "Boards") : plural(n, "Notiz", "Notizen");

    // Wird nach dem Löschen einer Notiz aufgerufen
    function afterNoteDeleted() {
        // Wenn ein Archiv-Monat leer wird, eine Ebene zurück
        if (view.type === "notes" && isDated(view.folder) && !currentNotes().length) {
            const yearLeft = notesInFolder(view.folder).some(n => parseDate(n.date).year === view.year);
            view = yearLeft ? { type: "months", folder: view.folder, year: view.year } : { type: "years", folder: view.folder };
        }
        render();
    }

    // =====================================================================================================
    //                                      Ordner-Sidebar (links)
    // =====================================================================================================

    function renderSidebar() {
        folderGrid.innerHTML = "";

        // Fester Archiv-Ordner
        folderGrid.appendChild(createFolderCard({
            name: ARCHIVE,
            icon: "fas fa-box-archive",
            count: notesInFolder(ARCHIVE).length,
            fixed: true,
            onOpen: () => openArchiveYears(),
        }));

        // Fester Infinity-Board-Ordner (aufgebaut wie das Archiv)
        folderGrid.appendChild(createFolderCard({
            name: INFINITY_FOLDER,
            icon: "fas fa-infinity",
            count: notesInFolder(INFINITY_FOLDER).length,
            fixed: true,
            onOpen: () => openArchiveYears(INFINITY_FOLDER),
        }));

        // Fester Schnellnotizen-Ordner
        folderGrid.appendChild(createFolderCard({
            name: QUICK_FOLDER,
            icon: "fas fa-note-sticky",
            count: quickNotes ? quickNotes.length : 0,
            fixed: true,
            onOpen: () => openQuick(),
        }));

        // Eigene Ordner
        folders.forEach(folder => {
            folderGrid.appendChild(createFolderCard({
                name: folder.name,
                icon: "fas fa-folder",
                count: notesInFolder(folder.name).length,
                onOpen: () => openFolder(folder.name),
                onRename: () => openFolderModal(folder),
                onDelete: () => confirmDeleteFolder(folder),
            }));
        });

        // "Neuer Ordner"-Kachel
        const addCard = el("button", "folder_card_ordner folder_card_add_ordner");
        addCard.type = "button";
        addCard.title = "Ordner hinzufügen";
        const addIcon = el("div", "folder_icon_ordner");
        addIcon.appendChild(iconEl("fas fa-plus"));
        addCard.append(addIcon, el("span", "folder_label_ordner", "Neuer Ordner"));
        addCard.addEventListener("click", () => openFolderModal());
        folderGrid.appendChild(addCard);
    }

    function createFolderCard({ name, icon, count, fixed, onOpen, onRename, onDelete }) {
        const card = el("div", "folder_card_ordner" + (fixed ? " folder_card_fixed_ordner" : ""));
        card.tabIndex = 0;
        card.title = name;
        if (view.folder === name && view.type !== "search") card.classList.add("active_ordner");

        const iconBox = el("div", "folder_icon_ordner");
        iconBox.appendChild(iconEl(icon));
        if (count > 0) iconBox.appendChild(el("span", "folder_count_ordner", String(count)));

        card.append(iconBox, el("span", "folder_label_ordner", name));

        if (!fixed) {
            const actions = el("div", "folder_actions_ordner");
            [["fas fa-pen", "Umbenennen", onRename, ""], ["fas fa-trash", "Löschen", onDelete, " folder_action_delete_ordner"]]
                .forEach(([icon, title, handler, extra]) => {
                    const btn = el("button", "folder_action_btn_ordner" + extra);
                    btn.type = "button";
                    btn.title = title;
                    btn.appendChild(iconEl(icon));
                    btn.addEventListener("click", (e) => { e.stopPropagation(); handler(); });
                    actions.appendChild(btn);
                });
            card.appendChild(actions);
        } else {
            const lock = el("span", "folder_lock_ordner");
            lock.title = "Fester Ordner";
            lock.appendChild(iconEl("fas fa-lock"));
            card.appendChild(lock);
        }

        card.addEventListener("click", onOpen);
        card.addEventListener("keydown", (e) => { if (e.key === "Enter") onOpen(); });
        return card;
    }

    // =====================================================================================================
    //                                      Anzeigefläche (rechts)
    // =====================================================================================================

    function render() {
        renderSidebar();
        renderHeader();
        contentBody.innerHTML = "";
        contentBody.classList.remove("fade_in_base");
        void contentBody.offsetWidth; // Animation neu starten
        contentBody.classList.add("fade_in_base");

        switch (view.type) {
            case "years": renderYears(); break;
            case "months": renderMonths(); break;
            case "notes": renderNotes(); break;
            case "quick": renderQuick(); break;
            case "search": renderSearch(); break;
            default: renderHome();
        }
    }

    function renderHeader() {
        breadcrumb.innerHTML = "";
        const crumbs = [{ label: "Ordner", go: () => setView({ type: "home" }) }];

        if (view.type === "search") {
            crumbs.push({ label: `Suche: „${searchInput.value.trim()}“` });
        } else if (isDated(view.folder)) {
            const folder = view.folder;
            crumbs.push({ label: folder, go: () => openArchiveYears(folder) });
            if (view.year) crumbs.push({ label: String(view.year), go: () => openArchiveMonths(view.year, folder) });
            if (view.month !== undefined) crumbs.push({ label: MONTHS[view.month] });
        } else if (view.folder === QUICK_FOLDER) {
            crumbs.push({ label: QUICK_FOLDER });
        } else if (view.folder) {
            crumbs.push({ label: view.folder });
        }

        crumbs.forEach((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            if (index > 0) breadcrumb.appendChild(iconEl("fas fa-chevron-right crumb_sep_ordner"));
            const node = el(isLast || !crumb.go ? "span" : "button", isLast ? "crumb_ordner crumb_current_ordner" : "crumb_ordner", crumb.label);
            if (!isLast && crumb.go) {
                node.type = "button";
                node.addEventListener("click", crumb.go);
            }
            breadcrumb.appendChild(node);
        });

        backBtn.classList.toggle("hidden_base", view.type === "home");
        countBadge.classList.add("hidden_base");
    }

    function setCount(text) {
        countBadge.textContent = text;
        countBadge.classList.remove("hidden_base");
    }

    function setView(newView) {
        view = newView;
        if (newView.type !== "search" && searchInput.value) {
            searchInput.value = "";
            viewBeforeSearch = null;
        }
        render();
    }

    // ---------------------------------------------------------------- Startansicht
    function renderHome() {
        const box = el("div", "empty_state_base");
        const icon = el("div", "empty_icon_base");
        icon.appendChild(iconEl("fas fa-folder-open"));
        box.append(icon,
            el("p", "empty_title_base", "Wähle einen Ordner aus"),
            el("p", "empty_text_base", "Im Archiv findest du alle gespeicherten Notizen sortiert nach Jahr und Monat, unter Infinity Board genauso deine Boards, unter Schnellnotizen alles, was du im Dashboard abgelegt hast. Eigene Ordner kannst du links anlegen, umbenennen und löschen."));
        contentBody.appendChild(box);

        const recent = [...store.notes].sort(bySavedDesc).slice(0, 3);
        if (recent.length) {
            contentBody.appendChild(el("p", "section_title_base", "Zuletzt gespeichert"));
            const list = el("div", "list_base");
            recent.forEach(note => list.appendChild(createNoteRow(note, { showFolder: true, showSize: true, onDeleted: afterNoteDeleted })));
            contentBody.appendChild(list);
        }
    }

    // ---------------------------------------------------------------- Archiv: Jahre
    function openArchiveYears(folder = ARCHIVE) { setView({ type: "years", folder }); }

    function renderYears() {
        const archiveNotes = notesInFolder(view.folder);
        const years = [...new Set(archiveNotes.map(n => parseDate(n.date).year))].filter(Boolean).sort((a, b) => b - a);
        setCount(plural(years.length, "Jahr", "Jahre"));

        if (!years.length) {
            return view.folder === INFINITY_FOLDER
                ? renderEmpty("Hier gibt es noch keine Infinity Boards.", "Gespeicherte Boards landen automatisch hier.", true)
                : renderEmpty("Das Archiv ist noch leer.", "Gespeicherte Notizen landen automatisch hier.");
        }

        const list = el("div", "list_base");
        years.forEach(year => {
            const count = archiveNotes.filter(n => parseDate(n.date).year === year).length;
            list.appendChild(createNavRow("fas fa-calendar", String(year), countLabel(count), () => openArchiveMonths(year, view.folder)));
        });
        contentBody.appendChild(list);
    }

    // ---------------------------------------------------------------- Archiv: Monate
    function openArchiveMonths(year, folder = ARCHIVE) { setView({ type: "months", folder, year }); }

    function renderMonths() {
        const yearNotes = notesInFolder(view.folder).filter(n => parseDate(n.date).year === view.year);
        const months = [...new Set(yearNotes.map(n => parseDate(n.date).month))].sort((a, b) => b - a);
        setCount(plural(months.length, "Monat", "Monate"));

        if (!months.length) return renderEmpty(view.folder === INFINITY_FOLDER ? "Keine Boards in diesem Jahr." : "Keine Notizen in diesem Jahr.");

        const list = el("div", "list_base");
        months.forEach(month => {
            const count = yearNotes.filter(n => parseDate(n.date).month === month).length;
            list.appendChild(createNavRow("fas fa-calendar-day", MONTHS[month], countLabel(count),
                () => setView({ type: "notes", folder: view.folder, year: view.year, month })));
        });
        contentBody.appendChild(list);
    }

    // ---------------------------------------------------------------- Notizen-Liste
    function openFolder(name) { setView({ type: "notes", folder: name }); }

    function currentNotes() {
        let list = notesInFolder(view.folder);
        if (isDated(view.folder)) {
            list = list.filter(n => {
                const d = parseDate(n.date);
                return d.year === view.year && d.month === view.month;
            });
        }
        return list.sort(byDateDesc);
    }

    function renderNotes() {
        const list = currentNotes();
        setCount(countLabel(list.length));

        if (!list.length) {
            return renderEmpty("Dieser Ordner enthält noch keine Notizen.",
                "Speichere im Noteboard eine Notiz und wähle diesen Ordner aus.", true);
        }
        renderNoteTable(list, false);
    }

    // afterRow(note): optional ein Element, das unter der Zeile steht (Suche: Fundstellen)
    function renderNoteTable(list, showFolder, afterRow) {
        const head = el("div", "note_head_base with_size_base" + (showFolder ? " with_folder_base" : ""));
        head.append(el("span", "", "Datum"), el("span", "", "Thema"));
        if (showFolder) head.appendChild(el("span", "", "Ordner"));
        head.append(el("span", "", "Tags"), el("span", "note_size_base", "Größe"), el("span", "note_head_actions_base", "Aktionen"));

        const wrap = el("div", "list_base");
        list.forEach(note => {
            wrap.appendChild(createNoteRow(note, { showFolder, showSize: true, onDeleted: afterNoteDeleted }));
            const extra = afterRow && afterRow(note);
            if (extra) wrap.appendChild(extra);
        });
        contentBody.append(head, wrap);
    }

    // ---------------------------------------------------------------- Schnellnotizen (eine Ebene, Notizblätter)
    function openQuick() { setView({ type: "quick", folder: QUICK_FOLDER }); }

    async function loadQuickNotes() {
        try {
            const data = await api(quickUrl);
            quickNotes = data.notizen || [];
            quickError = "";
        } catch (error) {
            quickNotes = quickNotes || [];
            quickError = error.message;
        }
        render();
    }

    const isHexColor = (c) => /^#[0-9a-f]{6}$/i.test(c || "");

    function formatStamp(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return "";
        return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + ", " +
               d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
    }

    function renderQuick() {
        if (quickNotes === null) return renderEmpty("Schnellnotizen werden geladen …");
        if (quickError) return renderEmpty("Schnellnotizen konnten nicht geladen werden.", quickError);
        setCount(plural(quickNotes.length, "Notiz", "Notizen"));
        if (!quickNotes.length) {
            return renderEmpty("Noch keine Schnellnotizen.",
                "Schreib im Dashboard im Widget „Schnellnotiz“ und klicke auf „Als Notiz speichern“ – dann landet sie hier.");
        }

        const wall = el("div", "quick_grid_ordner");
        quickNotes.forEach(note => {
            const card = el("article", "quick_card_ordner");
            card.style.background = isHexColor(note.farbe) ? note.farbe : "#fff59d";

            const head = el("header", "quick_head_ordner");
            head.appendChild(el("span", "quick_date_ordner", formatStamp(note.erstellt)));
            const actions = el("span", "quick_actions_ordner");
            [["fas fa-pen", "Schnellnotiz bearbeiten", () => openQuickEdit(note), "quick_edit_ordner"],
             ["fas fa-trash", "Schnellnotiz löschen", () => confirmDeleteQuick(note), "quick_delete_ordner"]]
                .forEach(([icon, label, handler, extra]) => {
                    const btn = el("button", "quick_btn_ordner " + extra);
                    btn.type = "button";
                    btn.title = label;
                    btn.setAttribute("aria-label", label);
                    btn.appendChild(iconEl(icon));
                    btn.addEventListener("click", handler);
                    actions.appendChild(btn);
                });
            head.appendChild(actions);

            card.append(head, el("p", "quick_text_ordner", note.text));
            wall.appendChild(card);
        });
        contentBody.appendChild(wall);
    }

    // Bearbeiten: Text im Modal ändern (Farbe und Datum bleiben)
    let editingQuick = null;

    function openQuickEdit(note) {
        editingQuick = note;
        $("quick_input_ordner").value = note.text;
        $("quick_error_ordner").classList.add("hidden_base");
        openModal("quick_modal_ordner");
        setTimeout(() => $("quick_input_ordner").focus(), 60);
    }

    async function saveQuickEdit() {
        const note = editingQuick;
        const text = $("quick_input_ordner").value.trim();
        const error = $("quick_error_ordner");
        if (!note) return;
        if (!text) {
            error.textContent = "Die Schnellnotiz darf nicht leer sein.";
            error.classList.remove("hidden_base");
            return;
        }
        if (text === note.text) return closeModal("quick_modal_ordner");
        try {
            const saved = await api(`${quickUrl}${note.id}/`, { method: "PUT", body: { text } });
            Object.assign(note, saved);
            closeModal("quick_modal_ordner");
            showToast("Schnellnotiz gespeichert.", "success");
            render();
        } catch (err) {
            error.textContent = "Nicht gespeichert: " + err.message;
            error.classList.remove("hidden_base");
        }
    }

    $("quick_save_ordner").addEventListener("click", saveQuickEdit);
    // Strg+Enter speichert (Enter allein macht eine neue Zeile)
    $("quick_input_ordner").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.ctrlKey) saveQuickEdit(); });

    function confirmDeleteQuick(note) {
        const preview = note.text.length > 60 ? note.text.slice(0, 60) + " …" : note.text;
        openConfirm("Schnellnotiz löschen?", `„${preview}“ wird endgültig gelöscht.`, "Löschen", async () => {
            try {
                await api(`${quickUrl}${note.id}/`, { method: "DELETE" });
                quickNotes = quickNotes.filter(n => n !== note);
                showToast("Schnellnotiz gelöscht.", "success");
                render();
            } catch (error) {
                showToast("Nicht gelöscht: " + error.message, "error");
            }
        });
    }

    // ---------------------------------------------------------------- Suche
    // Gesamter Text einer Notiz: Dokument + Notizblätter, Textfelder und Beschriftungen von Formen
    const textCache = new WeakMap();

    function noteText(note) {
        if (!textCache.has(note)) {
            const parts = [note.content || "", ...((note.board && note.board.elements) || []).map(e => e.html || "")];
            textCache.set(note, parts.map(html => window.VZ.plainText(html)).join(" ").toLowerCase());
        }
        return textCache.get(note);
    }

    // ---------------------------------------------------------------- Fundstellen (Suche im Inhalt)
    // Unter jedem Treffer: aufklappbar die Absätze mit dem Suchwort (Wort hervorgehoben). Klick öffnet die Notiz im
    // Noteboard an genau dieser Stelle (?finde=Wort&stelle=n bzw. &feld=k, siehe showFindFromUrl in noteboard.js).
    const SNIPPET_MAX = 220;          // längere Absätze: Ausschnitt um das Wort
    const SNIPPETS_STEP = 5;          // so viele Fundstellen auf einmal

    // Absätze eines HTML-Texts mit dem Suchwort: [{ text, offs (Positionen im Absatz), n (Nummer des ersten Treffers) }]
    function hitsIn(html, query) {
        if (!html) return [];
        const root = new DOMParser().parseFromString(window.VZ.sanitizeHtml(html), "text/html").body;
        const { full, parts } = window.VZ.textBlocks(root);
        const groups = [];
        window.VZ.findAll(full, query).forEach((pos, n) => {
            const part = parts.find(p => pos >= p.start && pos < p.end);
            if (!part) return;
            let group = groups[groups.length - 1];
            if (!group || group.part !== part) groups.push(group = { part, text: full.slice(part.start, part.end), offs: [], n });
            group.offs.push(pos - part.start);
        });
        return groups;
    }

    // Alle Fundstellen einer Notiz: erst der Text des Dokuments, dann Notizblätter, Textfelder und Formen
    function findingsOf(note, query) {
        const found = hitsIn(note.content, query).map(g => ({ ...g, stelle: g.n }));
        let feld = 0;
        ((note.board && note.board.elements) || []).forEach(element => {
            const groups = hitsIn(element.html, query);
            if (!groups.length) return;
            const where = element.type === "sticky" ? "Notizblatt" : element.type === "text" ? "Textfeld" : "Form";
            groups.forEach(g => found.push({ ...g, where, feld }));
            feld++;
        });
        return found;
    }

    function snippetEl(hit, length) {
        const text = hit.text;
        let from = 0;
        let to = text.length;
        if (text.length > SNIPPET_MAX) {
            from = Math.max(0, hit.offs[0] - 80);
            to = Math.min(text.length, from + SNIPPET_MAX);
        }
        const box = el("span", "hit_text_ordner");
        if (from > 0) box.append("… ");
        let pos = from;
        hit.offs.forEach(off => {
            if (off < pos || off >= to) return;
            box.append(text.slice(pos, off));
            pos = Math.min(off + length, to);
            box.appendChild(el("mark", "hit_mark_ordner", text.slice(off, pos)));
        });
        box.append(text.slice(pos, to));
        if (to < text.length) box.append(" …");
        return box;
    }

    function openHit(note, hit, query) {
        if (window.VZ.DEMO) return window.VZ.editNote(note);           // Demo: Hinweis statt Noteboard
        const where = hit.feld !== undefined ? `&feld=${hit.feld}` : `&stelle=${hit.stelle}`;
        window.location.href = `${window.VZ.noteUrl(note)}&finde=${encodeURIComponent(query)}${where}`;
    }

    function createHitList(note, query) {
        const found = findingsOf(note, query);
        if (!found.length) return null;

        const box = el("div", "hits_ordner");
        const toggle = el("button", "hits_toggle_ordner");
        toggle.type = "button";
        const list = el("div", "hits_list_ordner hidden_base");
        const more = el("button", "hits_more_ordner");
        more.type = "button";
        list.appendChild(more);

        let shown = 0;
        function showMore() {
            found.slice(shown, shown + SNIPPETS_STEP).forEach(hit => {
                const row = el("button", "hit_row_ordner");
                row.type = "button";
                row.title = "Notiz an dieser Stelle öffnen";
                if (hit.where) row.appendChild(el("span", "hit_where_ordner", hit.where));
                row.appendChild(snippetEl(hit, query.length));
                row.addEventListener("click", () => openHit(note, hit, query));
                list.insertBefore(row, more);
            });
            shown = Math.min(found.length, shown + SNIPPETS_STEP);
            more.textContent = `weitere anzeigen (${found.length - shown})`;
            more.classList.toggle("hidden_base", shown >= found.length);
        }

        function updateToggle() {
            const open = !list.classList.contains("hidden_base");
            toggle.replaceChildren(iconEl(open ? "fas fa-chevron-up" : "fas fa-chevron-down"),
                document.createTextNode(open ? " Fundstellen ausblenden" : ` ${plural(found.length, "Fundstelle", "Fundstellen")} anzeigen`));
        }

        toggle.addEventListener("click", () => {
            if (!shown) showMore();
            list.classList.toggle("hidden_base");
            updateToggle();
        });
        more.addEventListener("click", showMore);
        updateToggle();
        box.append(toggle, list);
        return box;
    }

    function renderSearch() {
        const query = searchInput.value.trim().toLowerCase();
        const filter = searchFilter.value;

        const results = store.notes.filter(note => {
            const theme = (note.theme || "").toLowerCase();
            const tags = note.tags.map(t => t.toLowerCase());
            const dates = [note.date || "", formatDate(note.date)];
            const matchTheme = theme.includes(query);
            const matchTag = tags.some(t => t.includes(query.replace(/^#/, "")));
            const matchDate = dates.some(d => d.includes(query));
            if (filter === "theme") return matchTheme;
            if (filter === "tag") return matchTag;
            if (filter === "date") return matchDate;
            if (filter === "text") return noteText(note).includes(query);
            return matchTheme || matchTag || matchDate || (note.folder || "").toLowerCase().includes(query) || noteText(note).includes(query);
        }).sort(byDateDesc);

        setCount(plural(results.length, "Treffer", "Treffer"));
        if (!results.length) return renderEmpty("Keine Notizen gefunden.", "Versuche einen anderen Suchbegriff oder Filter.");
        const withHits = filter === "text" || filter === "all";
        renderNoteTable(results, true, withHits ? (note => createHitList(note, query)) : null);
    }

    function handleSearch() {
        const query = searchInput.value.trim();
        if (query) {
            if (view.type !== "search") viewBeforeSearch = view;
            view = { type: "search" };
            render();
        } else if (view.type === "search") {
            view = viewBeforeSearch || { type: "home" };
            viewBeforeSearch = null;
            render();
        }
    }

    // ---------------------------------------------------------------- Bausteine
    function renderEmpty(title, text, withButton) {
        const box = el("div", "empty_state_base empty_small_base");
        const icon = el("div", "empty_icon_base");
        icon.appendChild(iconEl("far fa-folder-open"));
        box.append(icon, el("p", "empty_title_base", title));
        if (text) box.appendChild(el("p", "empty_text_base", text));
        if (withButton && !window.VZ.DEMO) {                // In der Demo gibt es kein echtes Noteboard zum Speichern
            const btn = el("a", "button_neon_base empty_btn_base");
            // Infinity-Board-Ordner: neues Board; aus einem eigenen Ordner heraus: neue Notiz direkt in diesem Ordner
            const board = view.folder === INFINITY_FOLDER;
            const inFolder = view.type === "notes" && view.folder && !isDated(view.folder);
            btn.href = (board ? window.VZ.INFINITY_URL : window.VZ.NOTEBOARD_URL) + (inFolder ? `?ordner=${encodeURIComponent(view.folder)}` : "");
            btn.append(iconEl(board ? "fas fa-infinity" : "fas fa-pen"), document.createTextNode(board ? "  Neues Board" : "  Neue Notiz"));
            box.appendChild(btn);
        }
        contentBody.appendChild(box);
    }

    function createNavRow(icon, title, meta, onClick) {
        const row = el("button", "row_base nav_row_base");
        row.type = "button";
        const left = el("span", "row_left_base");
        left.append(iconEl(icon + " row_icon_base"), el("span", "row_title_base", title));
        const right = el("span", "row_right_base");
        right.append(el("span", "row_meta_base", meta), iconEl("fas fa-chevron-right row_arrow_base"));
        row.append(left, right);
        row.addEventListener("click", onClick);
        return row;
    }

    function goBack() {
        if (view.type === "search") {
            searchInput.value = "";
            return handleSearch();
        }
        if (view.type === "notes" && isDated(view.folder)) return openArchiveMonths(view.year, view.folder);
        if (view.type === "months") return openArchiveYears(view.folder);
        setView({ type: "home" });
    }

    // =====================================================================================================
    //                                      Ordner anlegen / umbenennen / löschen
    // =====================================================================================================

    let folderBeingRenamed = null;

    function openFolderModal(folder) {
        folderBeingRenamed = folder || null;
        $("folder_modal_title_ordner").textContent = folder ? "Ordner umbenennen" : "Ordner hinzufügen";
        $("folder_modal_confirm_ordner").textContent = folder ? "Speichern" : "Erstellen";
        $("folder_name_input_ordner").value = folder ? folder.name : "";
        $("folder_modal_error_ordner").classList.add("hidden_base");
        openModal("folder_modal_ordner");
    }

    async function confirmFolderModal() {
        const input = $("folder_name_input_ordner");
        const name = input.value.trim().replace(/\s+/g, " ");
        const error = $("folder_modal_error_ordner");
        const showError = (msg) => { error.textContent = msg; error.classList.remove("hidden_base"); input.focus(); };

        if (!name) return showError("Bitte gib einen Namen ein.");
        const taken = [ARCHIVE, QUICK_FOLDER, INFINITY_FOLDER].some(fixed => fixed.toLowerCase() === name.toLowerCase()) ||
            folders.some(f => f.name.toLowerCase() === name.toLowerCase() && f !== folderBeingRenamed);
        if (taken) return showError("Ein Ordner mit diesem Namen existiert bereits.");

        const button = $("folder_modal_confirm_ordner");
        button.disabled = true;
        try {
            if (folderBeingRenamed) {
                const folder = folderBeingRenamed;
                const saved = await api(`${window.VZ.urls.ordner}${folder.id}/`, { method: "PUT", body: { name } });
                const oldName = folder.name;
                folder.name = saved.name;
                store.moveFolder(oldName, saved.name);
                if (view.folder === oldName) view.folder = saved.name;
                showToast(`Ordner in „${saved.name}“ umbenannt.`, "success");
            } else {
                const saved = await api(window.VZ.urls.ordner, { method: "POST", body: { name } });
                folders.push(saved);
                showToast(`Ordner „${saved.name}“ erstellt.`, "success");
            }
        } catch (err) {
            return showError(err.message);
        } finally {
            button.disabled = false;
        }

        syncFolders();
        closeModal("folder_modal_ordner");
        render();
    }

    function confirmDeleteFolder(folder) {
        const count = notesInFolder(folder.name).length;
        const text = count
            ? `Der Ordner „${folder.name}“ enthält ${plural(count, "Notiz", "Notizen")}. Sie werden ins Archiv verschoben.`
            : `Der Ordner „${folder.name}“ wird gelöscht.`;
        openConfirm("Ordner löschen?", text, "Löschen", async () => {
            try {
                await api(`${window.VZ.urls.ordner}${folder.id}/`, { method: "DELETE" });
            } catch (err) {
                return showToast("Nicht gelöscht: " + err.message, "error");
            }
            folders = folders.filter(f => f !== folder);
            // Der Server legt die Notizen ins Archiv bzw. Boards in „Infinity Board“
            store.notes.forEach(n => { if (n.folder === folder.name) n.folder = n.art === "infinity" ? INFINITY_FOLDER : ARCHIVE; });
            syncFolders();
            if (view.folder === folder.name) view = { type: "home" };
            showToast(`Ordner „${folder.name}“ gelöscht.`, "success");
            render();
        });
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("add_folder_btn_ordner").addEventListener("click", () => openFolderModal());
    backBtn.addEventListener("click", goBack);

    searchInput.addEventListener("input", handleSearch);
    searchFilter.addEventListener("change", () => { if (searchInput.value.trim()) handleSearch(); });

    $("folder_modal_confirm_ordner").addEventListener("click", confirmFolderModal);
    $("folder_name_input_ordner").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmFolderModal(); });

    // Direkt öffnen, z. B. aus dem Dashboard: ordner/?ordner=schnellnotizen
    if (new URLSearchParams(window.location.search).get("ordner") === "schnellnotizen") view = { type: "quick", folder: QUICK_FOLDER };

    render();
    loadQuickNotes();
})();
