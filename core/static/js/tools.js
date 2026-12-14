/* =======================================================================================================
                                    Tools-Seite (tools.html)
   -------------------------------------------------------------------------------------------------------
   Vier kleine Demos zum Ausprobieren (Noteboard, Kanban, Ordner, Kalender).
   Alles läuft nur im Arbeitsspeicher – es wird bewusst NICHTS gespeichert (kein localStorage).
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

    const NOTE_TEXT = "<h2>Meine erste Notiz ✍️</h2><p>Markiere Text und nutze die Leiste oben: <b>fett</b>, <i>kursiv</i>, <u>unterstrichen</u> oder farbig.</p>" +
        "<ul><li>Einfach drauflos schreiben</li><li>Notizblätter hinzufügen und verschieben</li></ul>";
    const NOTE_COLORS = ["#ffffff", "#40c9ff", "#2ee59d", "#fff59d", "#ffb347", "#ff4d6d", "#e6b3ff"];
    const STICKY_COLORS = ["#fff59d", "#f78fe0", "#8ab4f8", "#5ee08f"];
    let stickyCount = 0;

    function resetNoteboard() {
        $("note_paper_tools").innerHTML = NOTE_TEXT;
        $("note_board_tools").querySelectorAll(".sticky_tools").forEach(s => s.remove());
        stickyCount = 0;
    }

    function addSticky() {
        const board = $("note_board_tools");
        const sticky = el("div", "sticky_tools");
        sticky.contentEditable = "true";
        sticky.textContent = "Notiz …";
        sticky.style.background = STICKY_COLORS[stickyCount % STICKY_COLORS.length];
        sticky.style.left = `${Math.max(20, board.clientWidth - 240 - (stickyCount % 4) * 30)}px`;
        sticky.style.top = `${20 + (stickyCount % 4) * 30}px`;
        stickyCount++;
        makeDraggable(sticky, board);
        board.appendChild(sticky);
    }

    // Notizblatt am Rand verschieben (Klick in den Text bleibt Textbearbeitung)
    function makeDraggable(node, container) {
        node.addEventListener("pointerdown", (e) => {
            const rect = node.getBoundingClientRect();
            const nearEdge = e.clientY - rect.top < 18; // Obere Leiste = Griff
            if (!nearEdge) return;
            e.preventDefault();
            const box = container.getBoundingClientRect();
            const offX = e.clientX - rect.left, offY = e.clientY - rect.top;
            const move = (ev) => {
                node.style.left = `${Math.min(Math.max(0, ev.clientX - box.left - offX), container.clientWidth - node.offsetWidth)}px`;
                node.style.top = `${Math.min(Math.max(0, ev.clientY - box.top - offY), container.clientHeight - node.offsetHeight)}px`;
            };
            const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
        });
    }

    document.querySelectorAll("#demo_noteboard_tools [data-cmd]").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault()); // Textauswahl behalten
        btn.addEventListener("click", () => document.execCommand(btn.dataset.cmd));
    });
    NOTE_COLORS.forEach(color => {
        const sw = el("button", "swatch_tools");
        sw.type = "button";
        sw.title = "Textfarbe";
        sw.style.background = color;
        sw.addEventListener("mousedown", (e) => e.preventDefault());
        sw.addEventListener("click", () => document.execCommand("foreColor", false, color));
        $("note_colors_tools").appendChild(sw);
    });
    $("note_sticky_tools").addEventListener("click", addSticky);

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

    let folders = [];
    let demoNotes = [];
    let activeFolder = "Archiv";

    function resetOrdner() {
        folders = ["Archiv", "Schule", "Projekte"];
        demoNotes = [
            { date: "12.12.2026", theme: "Mathe – Integralrechnung", tags: ["Schule"], folder: "Schule" },
            { date: "08.12.2026", theme: "Vokabeln Englisch", tags: ["Schule", "Lernen"], folder: "Schule" },
            { date: "03.12.2026", theme: "Website-Relaunch", tags: ["Arbeit"], folder: "Projekte" },
            { date: "28.11.2026", theme: "Rezept Lasagne", tags: ["Kochen"], folder: "Archiv" },
            { date: "14.11.2026", theme: "Urlaubsplanung", tags: ["Reisen"], folder: "Archiv" },
        ];
        activeFolder = "Archiv";
        $("folder_search_tools").value = "";
        renderOrdner();
    }

    function renderOrdner() {
        const list = $("folder_list_tools");
        list.innerHTML = "";
        folders.forEach(name => {
            const btn = el("button", "folder_item_tools" + (name === activeFolder ? " folder_item_active_tools" : ""));
            btn.type = "button";
            const count = demoNotes.filter(n => n.folder === name).length;
            btn.append(iconEl(name === "Archiv" ? "fas fa-box-archive" : "fas fa-folder"), el("span", "", name), el("span", "badge_base", String(count)));
            btn.addEventListener("click", () => {
                activeFolder = name;
                $("folder_search_tools").value = "";
                renderOrdner();
            });
            list.appendChild(btn);
        });

        const query = $("folder_search_tools").value.trim().toLowerCase();
        const notes = query
            ? demoNotes.filter(n => n.theme.toLowerCase().includes(query) || n.tags.some(t => t.toLowerCase().includes(query)) || n.date.includes(query))
            : demoNotes.filter(n => n.folder === activeFolder);

        const box = $("folder_notes_tools");
        box.innerHTML = "";
        if (!notes.length) {
            box.appendChild(el("p", "empty_text_base", query ? "Keine Treffer." : "Dieser Ordner ist noch leer."));
            return;
        }
        notes.forEach(note => {
            const row = el("div", "row_base folder_row_tools");
            const tagBox = el("span", "folder_tags_tools");
            note.tags.forEach(t => tagBox.appendChild(el("span", "tag_base", "#" + t)));
            row.append(el("span", "folder_date_tools", note.date), el("span", "folder_theme_tools", note.theme), tagBox);
            if (query) row.appendChild(el("span", "folder_where_tools", note.folder));
            box.appendChild(row);
        });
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
