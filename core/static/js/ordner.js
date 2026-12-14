/* =======================================================================================================
                                    Ordner-Seite (ordner.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notizen_base.js (Notiz-Speicher, Modals, Notiz-Zeilen).
   Eigene Ordner liegen vorerst im localStorage unter "fo_custom_folders": [{ id, name }]
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_ordner");
    if (!page || !window.VZ) return; // Nur auf der Ordner-Seite ausführen

    const { ARCHIVE, MONTHS, store, el, iconEl, parseDate, formatDate, byDateDesc, plural,
            showToast, openModal, closeModal, openConfirm, createNoteRow } = window.VZ;

    let folders = loadFolders();

    // Aktuelle Ansicht: { type: "home" | "years" | "months" | "notes" | "search", folder, year, month }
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

    function loadFolders() {
        let raw;
        try { raw = JSON.parse(localStorage.getItem(window.VZ.STORAGE.folders)) || []; } catch { raw = []; }
        // Altes Format (Array aus Strings) in Objekte umwandeln
        return raw.map((f, i) => (typeof f === "string" ? { id: Date.now() + i, name: f } : f));
    }

    function saveFolders() { window.VZ.saveJson(window.VZ.STORAGE.folders, folders); }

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
        const addCard = el("button", "folder_card_ordner folder_card_add_ordner");
        addCard.type = "button";
        addCard.title = "Ordner hinzufügen";
        const addIcon = el("div", "folder_icon_ordner");
        addIcon.appendChild(iconEl("fas fa-plus"));
        addCard.append(addIcon, el("span", "folder_label_ordner", "Neuer Ordner"));
        addCard.addEventListener("click", () => openFolderModal());
        folderGrid.appendChild(addCard);
    }

    function createFolderCard({ name, icon, count, isArchive, onOpen, onRename, onDelete }) {
        const card = el("div", "folder_card_ordner" + (isArchive ? " folder_card_archive_ordner" : ""));
        card.tabIndex = 0;
        card.title = name;
        if (view.folder === name && view.type !== "search") card.classList.add("active_ordner");

        const iconBox = el("div", "folder_icon_ordner");
        iconBox.appendChild(iconEl(icon));
        if (count > 0) iconBox.appendChild(el("span", "folder_count_ordner", String(count)));

        card.append(iconBox, el("span", "folder_label_ordner", name));

        if (!isArchive) {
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
            el("p", "empty_text_base", "Im Archiv findest du alle gespeicherten Notizen sortiert nach Jahr und Monat. Eigene Ordner kannst du links anlegen, umbenennen und löschen."));
        contentBody.appendChild(box);

        const recent = [...store.notes].sort(byDateDesc).slice(0, 3);
        if (recent.length) {
            contentBody.appendChild(el("p", "section_title_base", "Zuletzt gespeichert"));
            const list = el("div", "list_base");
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

        const list = el("div", "list_base");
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

        const list = el("div", "list_base");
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
        const head = el("div", "note_head_base" + (showFolder ? " with_folder_base" : ""));
        head.append(el("span", "", "Datum"), el("span", "", "Thema"));
        if (showFolder) head.appendChild(el("span", "", "Ordner"));
        head.append(el("span", "", "Tags"), el("span", "note_head_actions_base", "Aktionen"));

        const wrap = el("div", "list_base");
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
        const box = el("div", "empty_state_base empty_small_base");
        const icon = el("div", "empty_icon_base");
        icon.appendChild(iconEl("far fa-folder-open"));
        box.append(icon, el("p", "empty_title_base", title));
        if (text) box.appendChild(el("p", "empty_text_base", text));
        if (withButton) {
            const btn = el("a", "button_neon_base empty_btn_base");
            btn.href = window.VZ.NOTEBOARD_URL;
            btn.append(iconEl("fas fa-pen"), document.createTextNode("  Neue Notiz"));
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
        $("folder_modal_title_ordner").textContent = folder ? "Ordner umbenennen" : "Ordner hinzufügen";
        $("folder_modal_confirm_ordner").textContent = folder ? "Speichern" : "Erstellen";
        $("folder_name_input_ordner").value = folder ? folder.name : "";
        $("folder_modal_error_ordner").classList.add("hidden_base");
        openModal("folder_modal_ordner");
    }

    function confirmFolderModal() {
        const input = $("folder_name_input_ordner");
        const name = input.value.trim().replace(/\s+/g, " ");
        const error = $("folder_modal_error_ordner");
        const showError = (msg) => { error.textContent = msg; error.classList.remove("hidden_base"); input.focus(); };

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
        closeModal("folder_modal_ordner");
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

    $("add_folder_btn_ordner").addEventListener("click", () => openFolderModal());
    backBtn.addEventListener("click", goBack);

    searchInput.addEventListener("input", handleSearch);
    searchFilter.addEventListener("change", () => { if (searchInput.value.trim()) handleSearch(); });

    $("folder_modal_confirm_ordner").addEventListener("click", confirmFolderModal);
    $("folder_name_input_ordner").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmFolderModal(); });

    render();
})();
