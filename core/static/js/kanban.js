/* =======================================================================================================
                                    Kanban-Seite (kanban.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus base.js und VZ.tasks aus aufgaben_base.js (Spalten, Karten, Kalender-Verknüpfung).
   - Feste Spalten: Aufgaben, In Bearbeitung, Wichtig, Fertig (in "Fertig" wird nichts gelöscht)
   - Eigene Spalten: anlegen, umbenennen, löschen (Karten wandern dann nach "Aufgaben")
   - Löschen: Karte auf die Zone "Fertig – hier ablegen zum Löschen" außerhalb der Spalten ziehen
     (Karten aus dem Kalender werden dabei auch dort gelöscht)
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_kanban");
    if (!page || !window.VZ || !window.VZ.tasks) return; // Nur auf der Kanban-Seite ausführen

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm, formatDate } = window.VZ;
    const store = window.VZ.tasks;
    const { DONE } = store;

    const board = $("board_kanban");
    const trash = $("trash_kanban");

    store.loadEntries();                 // Legt beim ersten Besuch die Kalender-Beispiele (inkl. Karten) an
    let columns = store.loadColumns();
    let tasks = store.loadTasks();
    let draggedId = null;

    const COLUMN_ICONS = { todo: "fas fa-list-check", in_progress: "fas fa-spinner", important: "fas fa-circle-exclamation", done: "fas fa-circle-check" };

    function save() {
        store.saveColumns(columns);
        store.saveTasks(tasks);
    }

    const shortDate = (iso) => (formatDate ? formatDate(iso) : iso);

    // =====================================================================================================
    //                                      Darstellung
    // =====================================================================================================

    function render() {
        board.innerHTML = "";
        columns.forEach(column => board.appendChild(createColumn(column)));
    }

    function createColumn(column) {
        const col = el("section", `column_kanban column_${column.id}_kanban`);
        if (!column.fixed) col.classList.add("column_custom_kanban");
        col.dataset.column = column.id;

        const cards = tasks.filter(t => t.column === column.id);

        // Kopf: Icon, Titel, Anzahl, (bei eigenen Spalten) Umbenennen/Löschen
        const head = el("header", "column_head_kanban");
        const title = el("h2", "column_title_kanban");
        title.append(iconEl(COLUMN_ICONS[column.id] || "fas fa-layer-group"), document.createTextNode(" " + column.title));
        head.append(title, el("span", "column_count_kanban", String(cards.length)));

        if (!column.fixed) {
            const actions = el("div", "column_actions_kanban");
            [["fas fa-pen", "Spalte umbenennen", () => openColumnModal(column)],
             ["fas fa-trash", "Spalte löschen", () => confirmDeleteColumn(column), "icon_btn_danger_base"]]
                .forEach(([icon, label, handler, extra]) => {
                    const btn = el("button", "icon_btn_base icon_btn_small_base" + (extra ? " " + extra : ""));
                    btn.type = "button";
                    btn.title = label;
                    btn.setAttribute("aria-label", label);
                    btn.appendChild(iconEl(icon));
                    btn.addEventListener("click", handler);
                    actions.appendChild(btn);
                });
            head.appendChild(actions);
        }

        const list = el("div", "cards_kanban");
        cards.forEach(task => list.appendChild(createCard(task)));
        if (!cards.length) list.appendChild(el("p", "column_empty_kanban", "Karten hierher ziehen"));

        // Drag & Drop in die Spalte
        col.addEventListener("dragover", (e) => {
            if (!draggedId) return;
            e.preventDefault();
            col.classList.add("column_drop_kanban");
            showDropMarker(list, e.clientY);
        });
        col.addEventListener("dragleave", (e) => {
            if (!col.contains(e.relatedTarget)) {
                col.classList.remove("column_drop_kanban");
                removeDropMarker();
            }
        });
        col.addEventListener("drop", (e) => {
            e.preventDefault();
            col.classList.remove("column_drop_kanban");
            const beforeId = dropBeforeId(list, e.clientY);
            removeDropMarker();
            moveTask(draggedId, column.id, beforeId);
        });

        col.append(head, list);
        return col;
    }

    function createCard(task) {
        const card = el("article", "card_kanban");
        card.draggable = true;
        card.dataset.id = task.id;
        card.tabIndex = 0;
        card.appendChild(el("span", "card_text_kanban", task.text));

        if (task.entryId) {
            const meta = el("span", "card_meta_kanban");
            meta.title = "Aus dem Kalender";
            meta.append(iconEl("fas fa-calendar-day"), document.createTextNode(" " + (task.date ? shortDate(task.date) : "Kalender")));
            card.appendChild(meta);
        }

        card.addEventListener("dragstart", (e) => {
            draggedId = task.id;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", task.id);
            requestAnimationFrame(() => card.classList.add("card_dragging_kanban"));
            trash.classList.add("trash_ready_kanban");
        });
        card.addEventListener("dragend", () => {
            draggedId = null;
            card.classList.remove("card_dragging_kanban");
            trash.classList.remove("trash_ready_kanban", "trash_over_kanban");
            removeDropMarker();
            document.querySelectorAll(".column_drop_kanban").forEach(c => c.classList.remove("column_drop_kanban"));
        });
        card.addEventListener("dblclick", () => openTaskModal(task));
        card.addEventListener("keydown", (e) => { if (e.key === "Enter") openTaskModal(task); });
        return card;
    }

    // ---------------------------------------------------------------- Einfüge-Position
    let dropMarker = null;

    function dropBeforeId(list, y) {
        const cards = [...list.querySelectorAll(".card_kanban:not(.card_dragging_kanban)")];
        const next = cards.find(c => {
            const rect = c.getBoundingClientRect();
            return y < rect.top + rect.height / 2;
        });
        return next ? next.dataset.id : null;
    }

    function showDropMarker(list, y) {
        if (!dropMarker) dropMarker = el("div", "drop_marker_kanban");
        const beforeId = dropBeforeId(list, y);
        const before = beforeId ? list.querySelector(`[data-id="${CSS.escape(beforeId)}"]`) : null;
        list.insertBefore(dropMarker, before);
    }

    function removeDropMarker() {
        if (dropMarker) dropMarker.remove();
    }

    // =====================================================================================================
    //                                      Karten verschieben / anlegen / löschen
    // =====================================================================================================

    function moveTask(id, columnId, beforeId) {
        const index = tasks.findIndex(t => t.id === id);
        if (index < 0) return;
        const [task] = tasks.splice(index, 1);
        task.column = columnId;

        const beforeIndex = beforeId ? tasks.findIndex(t => t.id === beforeId) : -1;
        if (beforeIndex >= 0) tasks.splice(beforeIndex, 0, task);
        else tasks.push(task);

        // Verknüpfte Kalender-Aufgabe: erledigt / wichtig an die neue Spalte anpassen
        if (task.entryId) store.setEntryColumn(task.entryId, columnId);

        save();
        render();
    }

    function deleteTask(id) {
        const task = tasks.find(t => t.id === id);
        if (!task) return;
        tasks = tasks.filter(t => t !== task);
        if (task.entryId) store.deleteEntry(task.entryId); // Fertig -> auch aus dem Kalender löschen
        // Für die Statistik im Dashboard ("Aufgaben erledigt") mitzählen
        window.VZ.api(window.VZ.urls.profil, { method: "POST", body: { aufgaben_erledigt_dazu: 1 } }).catch(() => {});
        save();
        render();
        showToast(task.entryId ? `„${task.text}“ erledigt und gelöscht – auch im Kalender.` : `„${task.text}“ erledigt und gelöscht.`, "success");
    }

    // Ablage-Zone außerhalb der Spalten
    trash.addEventListener("dragover", (e) => {
        if (!draggedId) return;
        e.preventDefault();
        trash.classList.add("trash_over_kanban");
    });
    trash.addEventListener("dragleave", () => trash.classList.remove("trash_over_kanban"));
    trash.addEventListener("drop", (e) => {
        e.preventDefault();
        trash.classList.remove("trash_over_kanban");
        deleteTask(draggedId);
    });

    // ---------------------------------------------------------------- Modal: Aufgabe
    let editingTask = null;

    function fillColumnSelect(selected) {
        const select = $("task_column_kanban");
        select.innerHTML = "";
        columns.forEach(c => {
            const option = el("option", "", c.title);
            option.value = c.id;
            select.appendChild(option);
        });
        select.value = selected;
    }

    function openTaskModal(task) {
        editingTask = task || null;
        $("task_modal_title_kanban").textContent = task ? "Aufgabe bearbeiten" : "Aufgabe erstellen";
        $("task_input_kanban").value = task ? task.text : "";
        $("task_error_kanban").classList.add("hidden_base");
        $("task_linked_kanban").classList.toggle("hidden_base", !(task && task.entryId));
        fillColumnSelect(task ? task.column : "todo");
        openModal("task_modal_kanban");
    }

    function saveTaskModal() {
        const text = $("task_input_kanban").value.trim();
        const column = $("task_column_kanban").value;
        if (!text) {
            $("task_error_kanban").textContent = "Bitte gib einen Text ein.";
            $("task_error_kanban").classList.remove("hidden_base");
            return $("task_input_kanban").focus();
        }

        if (editingTask) {
            editingTask.text = text;
            if (editingTask.entryId) renameEntry(editingTask.entryId, text);
            closeModal("task_modal_kanban");
            if (editingTask.column !== column) return moveTask(editingTask.id, column, null);
            showToast("Aufgabe gespeichert.", "success");
        } else {
            tasks.push({ id: store.newId(), text, column });
            showToast("Aufgabe erstellt.", "success");
            closeModal("task_modal_kanban");
        }
        save();
        render();
    }

    function renameEntry(entryId, text) {
        const entries = store.loadEntries();
        const entry = entries.find(e => String(e.id) === String(entryId));
        if (!entry) return;
        entry.title = text;
        store.saveEntries(entries);
    }

    // ---------------------------------------------------------------- Modal: Spalte
    let editingColumn = null;

    function openColumnModal(column) {
        editingColumn = column || null;
        $("column_modal_title_kanban").textContent = column ? "Spalte umbenennen" : "Spalte hinzufügen";
        $("column_input_kanban").value = column ? column.title : "";
        $("column_error_kanban").classList.add("hidden_base");
        openModal("column_modal_kanban");
    }

    function saveColumnModal() {
        const input = $("column_input_kanban");
        const name = input.value.trim().replace(/\s+/g, " ");
        const error = $("column_error_kanban");
        const showError = (msg) => { error.textContent = msg; error.classList.remove("hidden_base"); input.focus(); };

        if (!name) return showError("Bitte gib einen Namen ein.");
        if (columns.some(c => c !== editingColumn && c.title.toLowerCase() === name.toLowerCase())) {
            return showError("Eine Spalte mit diesem Namen gibt es schon.");
        }

        if (editingColumn) {
            editingColumn.title = name;
            showToast(`Spalte in „${name}“ umbenannt.`, "success");
        } else {
            // Neue Spalten vor "Fertig" einfügen
            const doneIndex = columns.findIndex(c => c.id === DONE);
            columns.splice(doneIndex < 0 ? columns.length : doneIndex, 0, { id: "col_" + store.newId(), title: name, fixed: false });
            showToast(`Spalte „${name}“ erstellt.`, "success");
        }
        save();
        closeModal("column_modal_kanban");
        render();
    }

    function confirmDeleteColumn(column) {
        const count = tasks.filter(t => t.column === column.id).length;
        const text = count
            ? `Die Spalte „${column.title}“ enthält ${count} ${count === 1 ? "Karte" : "Karten"}. Sie werden nach „Aufgaben“ verschoben.`
            : `Die Spalte „${column.title}“ wird gelöscht.`;
        openConfirm("Spalte löschen?", text, "Löschen", () => {
            tasks.forEach(t => { if (t.column === column.id) t.column = "todo"; });
            columns = columns.filter(c => c !== column);
            save();
            render();
            showToast(`Spalte „${column.title}“ gelöscht.`, "success");
        });
    }

    // =====================================================================================================
    //                                      Events & Start
    // =====================================================================================================

    $("add_task_btn_kanban").addEventListener("click", () => openTaskModal());
    $("add_column_btn_kanban").addEventListener("click", () => openColumnModal());
    $("task_save_kanban").addEventListener("click", saveTaskModal);
    $("task_input_kanban").addEventListener("keydown", (e) => { if (e.key === "Enter") saveTaskModal(); });
    $("column_save_kanban").addEventListener("click", saveColumnModal);
    $("column_input_kanban").addEventListener("keydown", (e) => { if (e.key === "Enter") saveColumnModal(); });

    // Änderungen aus dem Kalender übernehmen (neue/geänderte Aufgaben, Wichtig/Erledigt)
    store.onExternalChange(() => {
        columns = store.loadColumns();
        tasks = store.loadTasks();
        render();
    });

    render();
})();
