/* =======================================================================================================
                                    Ordner-Seite (ordner.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notes_common.js (Notiz-Speicher, Modals, Notiz-Zeilen).
   Eigene Ordner liegen vorerst im localStorage unter "fo_custom_folders": [{ id, name }]
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("fo_page");
    if (!page || !window.VZ) return; // Nur auf der Ordner-Seite ausführen

    const { ARCHIVE, MONTHS, store, el, iconEl, parseDate, formatDate, byDateDesc, plural,
            showToast, openModal, closeModal, openConfirm, createNoteRow } = window.VZ;

    let folders = loadFolders();

    // Aktuelle Ansicht: { type: "home" | "years" | "months" | "notes" | "search", folder, year, month }
    let view = { type: "home" };
    let viewBeforeSearch = null;

    const $ = (id) => document.getElementById(id);
    const folderGrid = $("fo_folder_grid");
    const contentBody = $("fo_content_body");
    const breadcrumb = $("fo_breadcrumb");
    const backBtn = $("fo_back_btn");
    const countBadge = $("fo_count_badge");
    const searchInput = $("fo_searchbar");
    const searchFilter = $("fo_search_filter");

    // =====================================================================================================
    //                                      Ordner-Speicher
    // =====================================================================================================

    function loadFolders() {
        let raw;
        try { raw = JSON.parse(localStorage.getItem("fo_custom_folders")) || []; } catch { raw = []; }
        // Altes Format (Array aus Strings) in Objekte umwandeln
        return raw.map((f, i) => (typeof f === "string" ? { id: Date.now() + i, name: f } : f));
    }

    function saveFolders() { localStorage.setItem("fo_custom_folders", JSON.stringify(folders)); }

    function notesInFolder(name) { return store.notes.filter(n => n.folder === name); }

    // Wird nach dem Löschen einer Notiz aufgerufen
    function afterNoteDeleted() {
        // Wenn ein Archiv-Monat leer wird, eine Ebene zurück
        if (view.type === "notes" && view.folder === ARCHIVE && !currentNotes().length) {
            const yearLeft = notesInFolder(ARCHIVE).some(n => parseDate(n.date).year === view.year);
            view = yearLeft ? { type: "months", folder: ARCHIVE, year: view.year } : { type: "years", folder: ARCHIVE };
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
            isArchive: true,
            onOpen: () => openArchiveYears(),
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
        const addCard = el("button", "fo_folder_card fo_folder_card_add");
        addCard.type = "button";
        addCard.title = "Ordner hinzufügen";
        const addIcon = el("div", "fo_folder_icon");
        addIcon.appendChild(iconEl("fas fa-plus"));
        addCard.append(addIcon, el("span", "fo_folder_label", "Neuer Ordner"));
        addCard.addEventListener("click", () => openFolderModal());
        folderGrid.appendChild(addCard);
    }

    function createFolderCard({ name, icon, count, isArchive, onOpen, onRename, onDelete }) {
        const card = el("div", "fo_folder_card" + (isArchive ? " fo_folder_card_archive" : ""));
        card.tabIndex = 0;
        card.title = name;
        if (view.folder === name && view.type !== "search") card.classList.add("fo_active");

        const iconBox = el("div", "fo_folder_icon");
        iconBox.appendChild(iconEl(icon));
        if (count > 0) iconBox.appendChild(el("span", "fo_folder_count", String(count)));

        card.append(iconBox, el("span", "fo_folder_label", name));

        if (!isArchive) {
            const actions = el("div", "fo_folder_actions");
            [["fas fa-pen", "Umbenennen", onRename, ""], ["fas fa-trash", "Löschen", onDelete, " fo_folder_action_delete"]]
                .forEach(([icon, title, handler, extra]) => {
                    const btn = el("button", "fo_folder_action_btn" + extra);
                    btn.type = "button";
                    btn.title = title;
                    btn.appendChild(iconEl(icon));
                    btn.addEventListener("click", (e) => { e.stopPropagation(); handler(); });
                    actions.appendChild(btn);
                });
            card.appendChild(actions);
        } else {
            const lock = el("span", "fo_folder_lock");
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
        contentBody.classList.remove("vz_fade_in");
        void contentBody.offsetWidth; // Animation neu starten
        contentBody.classList.add("vz_fade_in");

        switch (view.type) {
            case "years": renderYears(); break;
            case "months": renderMonths(); break;
            case "notes": renderNotes(); break;
            case "search": renderSearch(); break;
            default: renderHome();
        }
    }

    function renderHeader() {
        breadcrumb.innerHTML = "";
        const crumbs = [{ label: "Ordner", go: () => setView({ type: "home" }) }];

        if (view.type === "search") {
            crumbs.push({ label: `Suche: „${searchInput.value.trim()}“` });
        } else if (view.folder === ARCHIVE) {
            crumbs.push({ label: ARCHIVE, go: () => openArchiveYears() });
            if (view.year) crumbs.push({ label: String(view.year), go: () => openArchiveMonths(view.year) });
            if (view.month !== undefined) crumbs.push({ label: MONTHS[view.month] });
        } else if (view.folder) {
            crumbs.push({ label: view.folder });
        }

        crumbs.forEach((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            if (index > 0) breadcrumb.appendChild(iconEl("fas fa-chevron-right fo_crumb_sep"));
            const node = el(isLast || !crumb.go ? "span" : "button", isLast ? "fo_crumb fo_crumb_current" : "fo_crumb", crumb.label);
            if (!isLast && crumb.go) {
                node.type = "button";
                node.addEventListener("click", crumb.go);
            }
            breadcrumb.appendChild(node);
        });

        backBtn.classList.toggle("vz_hidden", view.type === "home");
        countBadge.classList.add("vz_hidden");
    }

    function setCount(text) {
        countBadge.textContent = text;
        countBadge.classList.remove("vz_hidden");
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
        const box = el("div", "vz_empty_state");
        const icon = el("div", "vz_empty_icon");
        icon.appendChild(iconEl("fas fa-folder-open"));
        box.append(icon,
            el("p", "vz_empty_title", "Wähle einen Ordner aus"),
            el("p", "vz_empty_text", "Im Archiv findest du alle gespeicherten Notizen sortiert nach Jahr und Monat. Eigene Ordner kannst du links anlegen, umbenennen und löschen."));
        contentBody.appendChild(box);

        const recent = [...store.notes].sort(byDateDesc).slice(0, 3);
        if (recent.length) {
            contentBody.appendChild(el("p", "vz_section_title", "Zuletzt gespeichert"));
            const list = el("div", "vz_list");
            recent.forEach(note => list.appendChild(createNoteRow(note, { showFolder: true, onDeleted: afterNoteDeleted })));
            contentBody.appendChild(list);
        }
    }

    // ---------------------------------------------------------------- Archiv: Jahre
    function openArchiveYears() { setView({ type: "years", folder: ARCHIVE }); }

    function renderYears() {
        const archiveNotes = notesInFolder(ARCHIVE);
        const years = [...new Set(archiveNotes.map(n => parseDate(n.date).year))].filter(Boolean).sort((a, b) => b - a);
        setCount(plural(years.length, "Jahr", "Jahre"));

        if (!years.length) return renderEmpty("Das Archiv ist noch leer.", "Gespeicherte Notizen landen automatisch hier.");

        const list = el("div", "vz_list");
        years.forEach(year => {
            const count = archiveNotes.filter(n => parseDate(n.date).year === year).length;
            list.appendChild(createNavRow("fas fa-calendar", String(year), plural(count, "Notiz", "Notizen"), () => openArchiveMonths(year)));
        });
        contentBody.appendChild(list);
    }

    // ---------------------------------------------------------------- Archiv: Monate
    function openArchiveMonths(year) { setView({ type: "months", folder: ARCHIVE, year }); }

    function renderMonths() {
        const yearNotes = notesInFolder(ARCHIVE).filter(n => parseDate(n.date).year === view.year);
        const months = [...new Set(yearNotes.map(n => parseDate(n.date).month))].sort((a, b) => b - a);
        setCount(plural(months.length, "Monat", "Monate"));

        if (!months.length) return renderEmpty("Keine Notizen in diesem Jahr.");

        const list = el("div", "vz_list");
        months.forEach(month => {
            const count = yearNotes.filter(n => parseDate(n.date).month === month).length;
            list.appendChild(createNavRow("fas fa-calendar-day", MONTHS[month], plural(count, "Notiz", "Notizen"),
                () => setView({ type: "notes", folder: ARCHIVE, year: view.year, month })));
        });
        contentBody.appendChild(list);
    }

    // ---------------------------------------------------------------- Notizen-Liste
    function openFolder(name) { setView({ type: "notes", folder: name }); }

    function currentNotes() {
        let list = notesInFolder(view.folder);
        if (view.folder === ARCHIVE) {
            list = list.filter(n => {
                const d = parseDate(n.date);
                return d.year === view.year && d.month === view.month;
            });
        }
        return list.sort(byDateDesc);
    }

    function renderNotes() {
        const list = currentNotes();
        setCount(plural(list.length, "Notiz", "Notizen"));

        if (!list.length) {
            return renderEmpty("Dieser Ordner enthält noch keine Notizen.",
                "Speichere im Noteboard eine Notiz und wähle diesen Ordner aus.", true);
        }
        renderNoteTable(list, false);
    }

    function renderNoteTable(list, showFolder) {
        const head = el("div", "vz_note_head" + (showFolder ? " vz_with_folder" : ""));
        head.append(el("span", "", "Datum"), el("span", "", "Thema"));
        if (showFolder) head.appendChild(el("span", "", "Ordner"));
        head.append(el("span", "", "Tags"), el("span", "vz_note_head_actions", "Aktionen"));

        const wrap = el("div", "vz_list");
        list.forEach(note => wrap.appendChild(createNoteRow(note, { showFolder, onDeleted: afterNoteDeleted })));
        contentBody.append(head, wrap);
    }

    // ---------------------------------------------------------------- Suche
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
            return matchTheme || matchTag || matchDate || (note.folder || "").toLowerCase().includes(query);
        }).sort(byDateDesc);

        setCount(plural(results.length, "Treffer", "Treffer"));
        if (!results.length) return renderEmpty("Keine Notizen gefunden.", "Versuche einen anderen Suchbegriff oder Filter.");
        renderNoteTable(results, true);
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
        const box = el("div", "vz_empty_state vz_empty_small");
        const icon = el("div", "vz_empty_icon");
        icon.appendChild(iconEl("far fa-folder-open"));
        box.append(icon, el("p", "vz_empty_title", title));
        if (text) box.appendChild(el("p", "vz_empty_text", text));
        if (withButton) {
            const btn = el("a", "button_nav_sub vz_empty_btn");
            btn.href = window.VZ.WHITEBOARD_URL;
            btn.append(iconEl("fas fa-pen"), document.createTextNode("  Neue Notiz"));
            box.appendChild(btn);
        }
        contentBody.appendChild(box);
    }

    function createNavRow(icon, title, meta, onClick) {
        const row = el("button", "vz_row vz_nav_row");
        row.type = "button";
        const left = el("span", "vz_row_left");
        left.append(iconEl(icon + " vz_row_icon"), el("span", "vz_row_title", title));
        const right = el("span", "vz_row_right");
        right.append(el("span", "vz_row_meta", meta), iconEl("fas fa-chevron-right vz_row_arrow"));
        row.append(left, right);
        row.addEventListener("click", onClick);
        return row;
    }

    function goBack() {
        if (view.type === "search") {
            searchInput.value = "";
            return handleSearch();
        }
        if (view.type === "notes" && view.folder === ARCHIVE) return openArchiveMonths(view.year);
        if (view.type === "months") return openArchiveYears();
        setView({ type: "home" });
    }

    // =====================================================================================================
    //                                      Ordner anlegen / umbenennen / löschen
    // =====================================================================================================

    let folderBeingRenamed = null;

    function openFolderModal(folder) {
        folderBeingRenamed = folder || null;
        $("fo_folder_modal_title").textContent = folder ? "Ordner umbenennen" : "Ordner hinzufügen";
        $("fo_folder_modal_confirm").textContent = folder ? "Speichern" : "Erstellen";
        $("fo_folder_name_input").value = folder ? folder.name : "";
        $("fo_folder_modal_error").classList.add("vz_hidden");
        openModal("fo_folder_modal");
    }

    function confirmFolderModal() {
        const input = $("fo_folder_name_input");
        const name = input.value.trim().replace(/\s+/g, " ");
        const error = $("fo_folder_modal_error");
        const showError = (msg) => { error.textContent = msg; error.classList.remove("vz_hidden"); input.focus(); };

        if (!name) return showError("Bitte gib einen Namen ein.");
        const taken = name.toLowerCase() === ARCHIVE.toLowerCase() ||
            folders.some(f => f.name.toLowerCase() === name.toLowerCase() && f !== folderBeingRenamed);
        if (taken) return showError("Ein Ordner mit diesem Namen existiert bereits.");

        if (folderBeingRenamed) {
            const oldName = folderBeingRenamed.name;
            folderBeingRenamed.name = name;
            store.notes.forEach(n => { if (n.folder === oldName) n.folder = name; });
            if (view.folder === oldName) view.folder = name;
            store.save();
            showToast(`Ordner in „${name}“ umbenannt.`, "success");
        } else {
            folders.push({ id: Date.now(), name });
            showToast(`Ordner „${name}“ erstellt.`, "success");
        }

        saveFolders();
        closeModal("fo_folder_modal");
        render();
    }

    function confirmDeleteFolder(folder) {
        const count = notesInFolder(folder.name).length;
        const text = count
            ? `Der Ordner „${folder.name}“ enthält ${plural(count, "Notiz", "Notizen")}. Sie werden ins Archiv verschoben.`
            : `Der Ordner „${folder.name}“ wird gelöscht.`;
        openConfirm("Ordner löschen?", text, "Löschen", () => {
            folders = folders.filter(f => f !== folder);
            store.notes.forEach(n => { if (n.folder === folder.name) n.folder = ARCHIVE; });
            saveFolders();
            store.save();
            if (view.folder === folder.name) view = { type: "home" };
            showToast(`Ordner „${folder.name}“ gelöscht.`, "success");
            render();
        });
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("fo_add_folder_btn").addEventListener("click", () => openFolderModal());
    backBtn.addEventListener("click", goBack);

    searchInput.addEventListener("input", handleSearch);
    searchFilter.addEventListener("change", () => { if (searchInput.value.trim()) handleSearch(); });

    $("fo_folder_modal_confirm").addEventListener("click", confirmFolderModal);
    $("fo_folder_name_input").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmFolderModal(); });

    render();
})();
