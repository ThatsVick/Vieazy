/* =======================================================================================================
                                    Tools-Seite (tools.html)
   -------------------------------------------------------------------------------------------------------
   Vier Demos zum Ausprobieren (Noteboard, Kanban, Ordner, Kalender).
   Alles läuft nur im Arbeitsspeicher – es wird bewusst NICHTS gespeichert (kein localStorage).
   Die Noteboard-Demo ist das echte Noteboard im Demo-Modus (iframe auf tools/noteboard-demo/).
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_tools");
    if (!page || !window.VZ) return; // Nur auf der Tools-Seite ausführen

    const { $, el, iconEl } = window.VZ;

    const TITLES = {
        noteboard: "Noteboard ausprobieren",
        kanban: "Kanban & Aufgaben ausprobieren",
        ordner: "Ordner ausprobieren",
        kalender: "Kalender & Terminplanung ausprobieren",
    };

    let activeDemo = "noteboard";

    // =====================================================================================================
    //                                      Kacheln / Umschalten
    // =====================================================================================================

    function showDemo(name) {
        activeDemo = name;
        document.querySelectorAll(".tab_tools").forEach(tab => {
            const on = tab.dataset.demo === name;
            tab.classList.toggle("tab_active_tools", on);
            tab.setAttribute("aria-selected", on);
        });
        document.querySelectorAll(".demo_panel_tools").forEach(panel => {
            panel.classList.toggle("demo_panel_active_tools", panel.id === `demo_${name}_tools`);
        });
        $("demo_title_tools").textContent = TITLES[name];
    }

    document.querySelectorAll(".tab_tools").forEach(tab => tab.addEventListener("click", () => showDemo(tab.dataset.demo)));
    $("demo_reset_tools").addEventListener("click", () => RESET[activeDemo]());

    // =====================================================================================================
    //                                      Demo: Noteboard
    // =====================================================================================================

    // Eingebettetes echtes Noteboard im Demo-Modus (tools/noteboard-demo/) – Zurücksetzen = neu laden
    function resetNoteboard() {
        const frame = $("note_frame_tools");
        frame.src = frame.src;
    }

    // =====================================================================================================
    //                                      Demo: Kanban
    // =====================================================================================================

    const KANBAN_COLUMNS = [["todo", "Aufgaben"], ["progress", "In Bearbeitung"], ["important", "Wichtig"], ["done", "Fertig"]];
    let kanbanCards = [];
    let draggedCard = null;

    function resetKanban() {
        kanbanCards = [
            { id: 1, text: "Einkaufsliste schreiben", column: "todo" },
            { id: 2, text: "Präsentation vorbereiten", column: "progress" },
            { id: 3, text: "Steuererklärung abgeben", column: "important" },
            { id: 4, text: "Vieazy ausprobieren", column: "done" },
        ];
        renderKanban();
    }

    function renderKanban() {
        const boardEl = $("kanban_board_tools");
        boardEl.innerHTML = "";
        KANBAN_COLUMNS.forEach(([id, title]) => {
            const col = el("div", `kanban_col_tools kanban_col_${id}_tools`);
            const cards = kanbanCards.filter(c => c.column === id);
            const head = el("div", "kanban_head_tools");
            head.append(el("span", "", title), el("span", "badge_base", String(cards.length)));
            col.appendChild(head);

            cards.forEach(card => {
                const node = el("div", "kanban_card_tools", card.text);
                node.draggable = true;
                node.addEventListener("dragstart", () => { draggedCard = card; node.classList.add("kanban_dragging_tools"); });
                node.addEventListener("dragend", () => { draggedCard = null; node.classList.remove("kanban_dragging_tools"); });
                col.appendChild(node);
            });

            col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("kanban_over_tools"); });
            col.addEventListener("dragleave", (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove("kanban_over_tools"); });
            col.addEventListener("drop", (e) => {
                e.preventDefault();
                if (draggedCard) draggedCard.column = id;
                renderKanban();
            });
            boardEl.appendChild(col);
        });
    }

    function addKanbanCard() {
        const input = $("kanban_input_tools");
        const text = input.value.trim();
        if (!text) return input.focus();
        kanbanCards.push({ id: Date.now(), text, column: "todo" });
        input.value = "";
        renderKanban();
    }

    $("kanban_add_tools").addEventListener("click", addKanbanCard);
    $("kanban_input_tools").addEventListener("keydown", (e) => { if (e.key === "Enter") addKanbanCard(); });

    // =====================================================================================================
    //                                      Demo: Ordner
    // =====================================================================================================

    // Archiv: Jede gespeicherte Notiz wird automatisch nach ihrem Datum einsortiert (Jahr -> Monat)
    const ARCHIVE = "Archiv";
    const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    let folders = [];
    let demoNotes = [];
    let activeFolder = ARCHIVE;
    let lastAddedId = null;

    const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const showDate = (isoDate) => isoDate.split("-").reverse().join(".");

    function resetOrdner() {
        folders = [ARCHIVE, "Schule", "Projekte"];
        demoNotes = [
            { id: 1, date: "2026-12-12", theme: "Mathe – Integralrechnung", tags: ["Schule"], folder: "Schule" },
            { id: 2, date: "2026-12-08", theme: "Vokabeln Englisch", tags: ["Schule", "Lernen"], folder: "Schule" },
            { id: 3, date: "2026-12-03", theme: "Website-Relaunch", tags: ["Arbeit"], folder: "Projekte" },
            { id: 4, date: "2026-11-28", theme: "Rezept Lasagne", tags: ["Kochen"], folder: ARCHIVE },
            { id: 5, date: "2026-11-14", theme: "Urlaubsplanung", tags: ["Reisen"], folder: ARCHIVE },
            { id: 6, date: "2025-06-03", theme: "Prüfungsvorbereitung", tags: ["Lernen"], folder: ARCHIVE },
        ];
        activeFolder = ARCHIVE;
        lastAddedId = null;
        $("folder_search_tools").value = "";
        $("archive_date_tools").value = isoToday();
        $("archive_theme_tools").value = "";
        renderOrdner();
    }

    function createNoteRowDemo(note, showFolder) {
        const row = el("div", "row_base folder_row_tools" + (note.id === lastAddedId ? " folder_row_new_tools" : ""));
        const tagBox = el("span", "folder_tags_tools");
        note.tags.forEach(t => tagBox.appendChild(el("span", "tag_base", "#" + t)));
        row.append(el("span", "folder_date_tools", showDate(note.date)), el("span", "folder_theme_tools", note.theme), tagBox);
        if (showFolder) row.appendChild(el("span", "folder_where_tools", note.folder));
        return row;
    }

    function renderOrdner() {
        const list = $("folder_list_tools");
        list.innerHTML = "";
        folders.forEach(name => {
            const btn = el("button", "folder_item_tools" + (name === activeFolder ? " folder_item_active_tools" : ""));
            btn.type = "button";
            const count = demoNotes.filter(n => n.folder === name).length;
            btn.append(iconEl(name === ARCHIVE ? "fas fa-box-archive" : "fas fa-folder"), el("span", "", name), el("span", "badge_base", String(count)));
            btn.addEventListener("click", () => {
                activeFolder = name;
                lastAddedId = null;
                $("folder_search_tools").value = "";
                renderOrdner();
            });
            list.appendChild(btn);
        });

        const query = $("folder_search_tools").value.trim().toLowerCase();
        $("archive_box_tools").classList.toggle("hidden_base", activeFolder !== ARCHIVE || !!query);

        const box = $("folder_notes_tools");
        box.innerHTML = "";

        if (query) {
            const hits = demoNotes.filter(n => n.theme.toLowerCase().includes(query) || n.tags.some(t => t.toLowerCase().includes(query)) || showDate(n.date).includes(query));
            if (!hits.length) return box.appendChild(el("p", "empty_text_base", "Keine Treffer."));
            return hits.forEach(note => box.appendChild(createNoteRowDemo(note, true)));
        }

        const notes = demoNotes.filter(n => n.folder === activeFolder).sort((a, b) => b.date.localeCompare(a.date));
        if (!notes.length) return box.appendChild(el("p", "empty_text_base", "Dieser Ordner ist noch leer."));
        if (activeFolder !== ARCHIVE) return notes.forEach(note => box.appendChild(createNoteRowDemo(note, false)));

        // Archiv: gruppiert nach Jahr und Monat – genau so sortiert es das echte Archiv automatisch
        let group = "";
        notes.forEach(note => {
            const [year, month] = note.date.split("-").map(Number);
            const key = `${year}-${month}`;
            if (key !== group) {
                group = key;
                const head = el("p", "archive_group_tools");
                head.append(iconEl("fas fa-calendar"), document.createTextNode(` ${year}`),
                            iconEl("fas fa-chevron-right archive_sep_tools"), document.createTextNode(MONTH_NAMES[month - 1]));
                box.appendChild(head);
            }
            box.appendChild(createNoteRowDemo(note, false));
        });
    }

    function saveToArchive() {
        const theme = $("archive_theme_tools").value.trim();
        const date = $("archive_date_tools").value || isoToday();
        if (!theme) return $("archive_theme_tools").focus();
        const note = { id: Date.now(), date, theme, tags: ["Neu"], folder: ARCHIVE };
        demoNotes.push(note);
        lastAddedId = note.id;
        $("archive_theme_tools").value = "";
        renderOrdner();
        const [year, month] = date.split("-").map(Number);
        $("archive_result_tools").textContent = `Automatisch einsortiert unter Archiv › ${year} › ${MONTH_NAMES[month - 1]}.`;
    }

    function addFolder() {
        const input = $("folder_input_tools");
        const name = input.value.trim();
        if (!name || folders.some(f => f.toLowerCase() === name.toLowerCase())) return input.focus();
        folders.push(name);
        activeFolder = name;
        input.value = "";
        renderOrdner();
    }

    $("folder_add_tools").addEventListener("click", addFolder);
    $("folder_input_tools").addEventListener("keydown", (e) => { if (e.key === "Enter") addFolder(); });
    $("folder_search_tools").addEventListener("input", renderOrdner);
    $("archive_save_tools").addEventListener("click", saveToArchive);
    $("archive_theme_tools").addEventListener("keydown", (e) => { if (e.key === "Enter") saveToArchive(); });

    // =====================================================================================================
    //                                      Demo: Kalender
    // =====================================================================================================

    const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    const today = new Date();
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let calYear, calMonth, calSelected, calEntries;

    function resetKalender() {
        calYear = today.getFullYear();
        calMonth = today.getMonth();
        calSelected = iso(today);
        const day = (offset) => { const d = new Date(today); d.setDate(d.getDate() + offset); return iso(d); };
        calEntries = [
            { date: day(0), title: "Zahnarzt 14:00", type: "event" },
            { date: day(0), title: "Wäsche waschen", type: "task" },
            { date: day(3), title: "Geburtstag Lisa", type: "event" },
            { date: day(6), title: "Bericht abgeben", type: "task" },
        ];
        renderKalender();
    }

    function renderKalender() {
        $("cal_month_tools").textContent = `${MONTHS[calMonth]} ${calYear}`;
        const grid = $("cal_grid_tools");
        grid.innerHTML = "";
        const first = new Date(calYear, calMonth, 1);
        const offset = (first.getDay() + 6) % 7;
        const days = new Date(calYear, calMonth + 1, 0).getDate();
        const cells = Math.ceil((offset + days) / 7) * 7;

        for (let i = 0; i < cells; i++) {
            const date = new Date(calYear, calMonth, 1 - offset + i);
            const key = iso(date);
            const cell = el("button", "cal_cell_tools");
            cell.type = "button";
            if (date.getMonth() !== calMonth) cell.classList.add("cal_outside_tools");
            if (key === iso(today)) cell.classList.add("cal_today_tools");
            if (key === calSelected) cell.classList.add("cal_selected_tools");
            cell.appendChild(el("span", "cal_number_tools", String(date.getDate())));
            const dots = el("span", "cal_dots_tools");
            calEntries.filter(e => e.date === key).forEach(e => dots.appendChild(el("span", `cal_dot_tools cal_dot_${e.type}_tools`)));
            cell.appendChild(dots);
            cell.addEventListener("click", () => {
                calSelected = key;
                if (date.getMonth() !== calMonth) { calYear = date.getFullYear(); calMonth = date.getMonth(); }
                renderKalender();
            });
            grid.appendChild(cell);
        }
        renderCalDay();
    }

    function renderCalDay() {
        const [y, m, d] = calSelected.split("-").map(Number);
        $("cal_day_title_tools").textContent = new Date(y, m - 1, d).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
        const list = $("cal_day_list_tools");
        list.innerHTML = "";
        const items = calEntries.filter(e => e.date === calSelected);
        if (!items.length) list.appendChild(el("p", "empty_text_base", "Nichts geplant."));
        items.forEach(entry => {
            const row = el("div", `row_base cal_entry_tools cal_entry_${entry.type}_tools`);
            row.append(iconEl(entry.type === "task" ? "fas fa-list-check" : "fas fa-calendar-day"), el("span", "", entry.title));
            list.appendChild(row);
        });
    }

    function addCalEntry() {
        const input = $("cal_input_tools");
        const title = input.value.trim();
        if (!title) return input.focus();
        calEntries.push({ date: calSelected, title, type: $("cal_type_tools").value });
        input.value = "";
        renderKalender();
    }

    $("cal_prev_tools").addEventListener("click", () => {
        const d = new Date(calYear, calMonth - 1, 1);
        calYear = d.getFullYear(); calMonth = d.getMonth();
        renderKalender();
    });
    $("cal_next_tools").addEventListener("click", () => {
        const d = new Date(calYear, calMonth + 1, 1);
        calYear = d.getFullYear(); calMonth = d.getMonth();
        renderKalender();
    });
    $("cal_add_tools").addEventListener("click", addCalEntry);
    $("cal_input_tools").addEventListener("keydown", (e) => { if (e.key === "Enter") addCalEntry(); });

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    const RESET = { noteboard: resetNoteboard, kanban: resetKanban, ordner: resetOrdner, kalender: resetKalender };
    Object.values(RESET).forEach(fn => fn());
    showDemo("noteboard");
})();
