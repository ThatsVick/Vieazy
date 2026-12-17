/* =======================================================================================================
                        Gemeinsamer Aufgaben-Speicher (Kalender + Kanban + Dashboard)
   -------------------------------------------------------------------------------------------------------
   Ergänzt window.VZ (aus base.js) um VZ.tasks. Die Daten liegen pro Benutzer auf dem Server
   (core/api.py: aufgaben_api) und kommen beim Seitenaufruf mit (VZ.data). Format im Browser:

     Kalender-Einträge (VZ.data.eintraege):
       [{ id, type: "task" | "event", title, date: "YYYY-MM-DD", dateEnd: "YYYY-MM-DD", allDay: bool,
          start: "HH:MM", end: "HH:MM", important: bool, info: "", done: bool }]

     Kanban-Spalten (VZ.data.spalten):
       [{ id, title, fixed: bool }]       – feste Spalten können nicht gelöscht werden

     Kanban-Karten (VZ.data.karten):
       [{ id, text, column, entryId?, date? }]   – entryId = verknüpfte Kalender-Aufgabe

   Speichern: Jede Änderung schickt kurz danach den kompletten Stand (Einträge + Spalten + Karten) an den
   Server – sie sind verknüpft und klein. Anfragen laufen nacheinander, beim Verlassen der Seite per Beacon.

   Verknüpfung: Jede Kalender-Aufgabe hat genau eine Kanban-Karte. Wird die Karte in "Fertig"
   gezogen, ist die Aufgabe im Kalender erledigt (und umgekehrt). Rein in "Wichtig" = wichtig,
   raus aus "Wichtig" (außer nach "Fertig") = nicht mehr wichtig. Wird die Karte auf die Lösch-Zone
   gezogen, verschwindet die Aufgabe auch aus dem Kalender.

   Eintrag-Modal (partials/eintrag_modal_base.html): VZ.tasks.openEntryModal(entry, { date, onSaved, onDeleted })
   – genutzt vom Kalender und vom Dashboard-Widget "Nächste Termine".
======================================================================================================= */

(function () {
    "use strict";

    if (!window.VZ) return;
    const { $, api, beacon, showToast, openModal, closeModal, openConfirm, urls } = window.VZ;
    const data = window.VZ.data || { eintraege: [], spalten: [], karten: [] };

    const DONE = "done";
    const DEFAULT_COLUMNS = [
        { id: "todo", title: "Aufgaben", fixed: true },
        { id: "in_progress", title: "In Bearbeitung", fixed: true },
        { id: "important", title: "Wichtig", fixed: true },
        { id: DONE, title: "Fertig", fixed: true },
    ];

    const toIso = (date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

    // Jede Seite bekommt eigene Kopien – Änderungen gelten erst mit save…()
    const clone = (value) => JSON.parse(JSON.stringify(value));

    // =====================================================================================================
    //                                      Mit dem Server abgleichen
    // =====================================================================================================

    let pushTimer = null;
    let queue = Promise.resolve();
    const currentState = () => ({ eintraege: data.eintraege, spalten: data.spalten, karten: data.karten });

    function schedulePush() {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(pushNow, 400);
    }

    // Stand jetzt senden (nacheinander, damit nie ein älterer Stand einen neueren überholt)
    function pushNow() {
        clearTimeout(pushTimer);
        pushTimer = null;
        if (!urls.aufgaben) return queue;
        const state = clone(currentState());
        queue = queue.then(() => api(urls.aufgaben, { method: "PUT", body: state }))
            .catch(error => showToast("Kalender/Kanban nicht gespeichert: " + error.message, "error"));
        return queue;
    }

    window.addEventListener("pagehide", () => {
        if (pushTimer && urls.aufgaben) {
            clearTimeout(pushTimer);
            pushTimer = null;
            beacon(urls.aufgaben, currentState());
        }
    });

    // Frischen Stand vom Server holen (z. B. wenn in einem anderen Tab/Gerät etwas geändert wurde)
    async function refresh() {
        if (window.VZ.DEMO || !urls.aufgaben) return;   // Demo: es gibt keinen Server-Stand, alles bleibt im Speicher
        if (pushTimer) pushNow();
        await queue;
        const fresh = await api(urls.aufgaben);
        data.eintraege = fresh.eintraege;
        data.spalten = fresh.spalten;
        data.karten = fresh.karten;
    }

    // =====================================================================================================
    //                                      Kalender-Einträge
    // =====================================================================================================

    function loadEntries() {
        // Ältere Einträge ohne Enddatum: eintägig
        return clone(data.eintraege || []).map(e => ({ ...e, dateEnd: e.dateEnd && e.dateEnd >= e.date ? e.dateEnd : e.date }));
    }

    function saveEntries(entries) {
        data.eintraege = clone(entries);
        schedulePush();
    }

    // =====================================================================================================
    //                                      Kanban-Spalten & -Karten
    // =====================================================================================================

    function loadColumns() {
        const columns = clone(data.spalten && data.spalten.length ? data.spalten : DEFAULT_COLUMNS);
        // Feste Spalten müssen immer vorhanden sein
        DEFAULT_COLUMNS.forEach(def => { if (!columns.some(c => c.id === def.id)) columns.push({ ...def }); });
        return columns;
    }

    function saveColumns(columns) {
        data.spalten = clone(columns);
        schedulePush();
    }

    function loadTasks() { return clone(data.karten || []); }

    function saveTasks(tasks) {
        data.karten = clone(tasks);
        schedulePush();
    }

    const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // =====================================================================================================
    //                                      Verknüpfung Kalender <-> Kanban
    // =====================================================================================================

    // Legt die Kanban-Karte zu einer Kalender-Aufgabe an bzw. aktualisiert sie
    function syncEntry(entry) {
        const tasks = loadTasks();
        const index = tasks.findIndex(t => String(t.entryId) === String(entry.id));

        if (entry.type !== "task") {
            if (index >= 0) { tasks.splice(index, 1); saveTasks(tasks); }
            return;
        }

        const openColumn = entry.important ? "important" : "todo";
        if (index < 0) {
            tasks.push({ id: newId(), text: entry.title, column: entry.done ? DONE : openColumn, entryId: entry.id, date: entry.date });
        } else {
            const card = tasks[index];
            card.text = entry.title;
            card.date = entry.date;
            if (entry.done) card.column = DONE;
            else if (card.column === DONE) card.column = openColumn;
            else if (entry.important) card.column = "important";
            else if (card.column === "important") card.column = "todo";
        }
        saveTasks(tasks);
    }

    function removeEntry(entryId) {
        saveTasks(loadTasks().filter(t => String(t.entryId) !== String(entryId)));
    }

    // Wird vom Kanban aufgerufen, wenn eine verknüpfte Karte die Spalte wechselt:
    //   "Fertig"  -> erledigt (Wichtig-Markierung bleibt, damit sie beim Zurückholen wieder in "Wichtig" landet)
    //   "Wichtig" -> offen + wichtig
    //   sonst     -> offen + nicht mehr wichtig
    function setEntryColumn(entryId, column) {
        const entries = loadEntries();
        const entry = entries.find(e => String(e.id) === String(entryId));
        if (!entry) return;
        const done = column === DONE;
        const important = done ? entry.important : column === "important";
        if (entry.done === done && entry.important === important) return;
        entry.done = done;
        entry.important = important;
        saveEntries(entries);
    }

    // Wird vom Kanban aufgerufen, wenn eine verknüpfte Karte auf die Lösch-Zone gezogen wird:
    // Die Aufgabe ist fertig und wird auch aus dem Kalender gelöscht.
    function deleteEntry(entryId) {
        const entries = loadEntries();
        const rest = entries.filter(e => String(e.id) !== String(entryId));
        if (rest.length !== entries.length) saveEntries(rest);
    }

    // Ruft callback auf, wenn Kalender/Kanban-Daten woanders geändert worden sein könnten:
    // Seite per "Zurück" aus dem Browser-Cache oder Tab wieder sichtbar -> frischen Stand vom Server holen.
    // Nicht während ein Modal offen ist (dort wird gerade bearbeitet).
    function onExternalChange(callback) {
        const run = async () => {
            if (window.VZ.isModalOpen && window.VZ.isModalOpen()) return;
            try {
                await refresh();
                callback();
            } catch { /* offline – alter Stand bleibt sichtbar */ }
        };
        window.addEventListener("pageshow", (e) => { if (e.persisted) run(); });
        document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
    }

    // =====================================================================================================
    //                                      Modal: Eintrag erstellen / bearbeiten
    // =====================================================================================================

    const TYPE_LABEL = { task: "Aufgabe", event: "Ereignis" };
    let editingId = null;      // id des bearbeiteten Eintrags, null = neuer Eintrag
    let formType = "task";
    let modalOptions = {};

    function setFormType(type) {
        formType = type;
        $("entry_kanban_hint_base").classList.toggle("hidden_base", type !== "task");
        document.querySelectorAll(".entry_type_btn_base").forEach(btn => {
            btn.classList.toggle("entry_type_active_base", btn.dataset.type === type);
            btn.setAttribute("aria-selected", btn.dataset.type === type);
        });
    }

    function updateTimeInputs() {
        const allDay = $("entry_allday_input_base").checked;
        $("entry_start_input_base").disabled = allDay;
        $("entry_end_input_base").disabled = allDay;
        $("entry_time_row_base").classList.toggle("entry_range_disabled_base", allDay);
    }

    // entry: vorhandener Eintrag (oder null für neu); options.date = Vorgabe-Datum für neue Einträge,
    // options.onSaved(entry) / options.onDeleted(entry) = danach neu zeichnen usw.
    function openEntryModal(entry, options) {
        modalOptions = options || {};
        editingId = entry ? entry.id : null;
        const date = modalOptions.date || toIso(new Date());
        $("entry_modal_title_base").textContent = entry ? "Eintrag bearbeiten" : "Eintrag erstellen";
        $("entry_delete_btn_base").classList.toggle("hidden_base", !entry);
        $("entry_error_base").classList.add("hidden_base");

        setFormType(entry ? entry.type : (modalOptions.type || "task"));
        $("entry_title_input_base").value = entry ? entry.title : "";
        $("entry_date_input_base").value = entry ? entry.date : date;
        $("entry_date_end_input_base").value = entry ? (entry.dateEnd || entry.date) : date;
        $("entry_allday_input_base").checked = entry ? entry.allDay : false;
        $("entry_start_input_base").value = entry ? entry.start : "";
        $("entry_end_input_base").value = entry ? entry.end : "";
        $("entry_important_input_base").checked = entry ? entry.important : false;
        $("entry_info_input_base").value = entry ? entry.info : "";
        updateTimeInputs();

        openModal("entry_modal_base");
    }

    function saveEntryForm() {
        const error = $("entry_error_base");
        const showError = (msg, field) => {
            error.textContent = msg;
            error.classList.remove("hidden_base");
            if (field) field.focus();
        };

        const title = $("entry_title_input_base").value.trim();
        const date = $("entry_date_input_base").value;
        const dateEnd = $("entry_date_end_input_base").value || date;
        const start = $("entry_start_input_base").value;
        const end = $("entry_end_input_base").value;
        // Ohne Startzeit gilt der Eintrag automatisch als ganztägig
        const allDay = $("entry_allday_input_base").checked || !start;

        if (!title) return showError("Bitte gib einen Titel ein.", $("entry_title_input_base"));
        if (!date) return showError("Bitte wähle ein Datum.", $("entry_date_input_base"));
        if (dateEnd < date) return showError("Das End-Datum darf nicht vor dem Start-Datum liegen.", $("entry_date_end_input_base"));
        if (!allDay && end && dateEnd === date && end < start) return showError("Das Ende muss nach dem Beginn liegen.", $("entry_end_input_base"));

        const values = {
            type: formType,
            title,
            date,
            dateEnd,
            allDay,
            start: allDay ? "" : start,
            end: allDay ? "" : end,
            important: $("entry_important_input_base").checked,
            info: $("entry_info_input_base").value.trim(),
        };

        const entries = loadEntries();
        let saved = editingId !== null ? entries.find(e => String(e.id) === String(editingId)) : null;
        if (saved) {
            Object.assign(saved, values);
            showToast("Eintrag gespeichert.", "success");
        } else {
            // Neu – oder der Eintrag wurde inzwischen woanders gelöscht: dann neu anlegen
            saved = { id: newId(), done: false, ...values };
            entries.push(saved);
            showToast(formType === "task" ? "Aufgabe erstellt – auch im Kanban." : "Ereignis erstellt.", "success");
        }

        saveEntries(entries);
        syncEntry(saved); // Aufgabe -> Kanban-Karte anlegen/aktualisieren (Ereignis -> Karte entfernen)
        closeModal("entry_modal_base");
        if (modalOptions.onSaved) modalOptions.onSaved(clone(saved));
    }

    function deleteEditingEntry() {
        const entry = loadEntries().find(e => String(e.id) === String(editingId));
        const { onDeleted } = modalOptions;
        closeModal("entry_modal_base");
        if (!entry) return;
        const label = TYPE_LABEL[entry.type] || "Eintrag";
        openConfirm(`${label} löschen?`, `„${entry.title}“ wird endgültig gelöscht.`, "Löschen", () => {
            deleteEntry(entry.id);
            removeEntry(entry.id);
            showToast(`${label} gelöscht.`, "success");
            if (onDeleted) onDeleted(entry);
        });
    }

    // Nur auf Seiten, die das Modal einbinden
    if (document.getElementById("entry_modal_base")) {
        document.querySelectorAll(".entry_type_btn_base").forEach(btn => btn.addEventListener("click", () => setFormType(btn.dataset.type)));
        $("entry_allday_input_base").addEventListener("change", updateTimeInputs);
        $("entry_save_btn_base").addEventListener("click", saveEntryForm);
        $("entry_title_input_base").addEventListener("keydown", (e) => { if (e.key === "Enter") saveEntryForm(); });
        // End-Datum folgt dem Start-Datum, solange es davor liegen würde
        $("entry_date_input_base").addEventListener("change", () => {
            const startDate = $("entry_date_input_base").value;
            const endInput = $("entry_date_end_input_base");
            if (!endInput.value || endInput.value < startDate) endInput.value = startDate;
        });
        $("entry_delete_btn_base").addEventListener("click", deleteEditingEntry);
    }

    window.VZ.tasks = {
        DONE, toIso,
        loadEntries, saveEntries,
        loadColumns, saveColumns, loadTasks, saveTasks, newId,
        syncEntry, removeEntry, deleteEntry, setEntryColumn, onExternalChange,
        openEntryModal,
    };
})();
