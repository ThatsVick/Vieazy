/* =======================================================================================================
                        Gemeinsamer Aufgaben-Speicher (Kalender + Kanban + Dashboard)
   -------------------------------------------------------------------------------------------------------
   Ergänzt window.VZ (aus base.js) um VZ.tasks. Vorerst im localStorage (bis das Backend steht):

     Kalender-Einträge (STORAGE.entries):
       [{ id, type: "task" | "event", title, date: "YYYY-MM-DD", dateEnd: "YYYY-MM-DD", allDay: bool,
          start: "HH:MM", end: "HH:MM", important: bool, info: "", done: bool }]

     Kanban-Spalten (STORAGE.kanbanColumns):
       [{ id, title, fixed: bool }]       – feste Spalten können nicht gelöscht werden

     Kanban-Karten (STORAGE.kanbanTasks):
       [{ id, text, column, entryId?, date? }]   – entryId = verknüpfte Kalender-Aufgabe

   Verknüpfung: Jede Kalender-Aufgabe hat genau eine Kanban-Karte. Wird die Karte in "Fertig"
   gezogen, ist die Aufgabe im Kalender erledigt (und umgekehrt). Rein in "Wichtig" = wichtig,
   raus aus "Wichtig" (außer nach "Fertig") = nicht mehr wichtig.
======================================================================================================= */

(function () {
    "use strict";

    if (!window.VZ) return;
    const { STORAGE, loadJson, saveJson } = window.VZ;

    const DONE = "done";
    const DEFAULT_COLUMNS = [
        { id: "todo", title: "Aufgaben", fixed: true },
        { id: "in_progress", title: "In Bearbeitung", fixed: true },
        { id: "important", title: "Wichtig", fixed: true },
        { id: DONE, title: "Fertig", fixed: true },
    ];

    const toIso = (date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

    // =====================================================================================================
    //                                      Kalender-Einträge
    // =====================================================================================================

    // Beispiel-Einträge rund um den heutigen Tag (nur beim allerersten Besuch)
    function demoEntries() {
        const day = (offset) => {
            const d = new Date();
            d.setDate(d.getDate() + offset);
            return toIso(d);
        };
        const entry = (id, type, title, offset, extra = {}) => ({
            id, type, title, date: day(offset), dateEnd: day(offset), allDay: true, start: "", end: "",
            important: false, info: "", done: false, ...extra,
        });
        return [
            entry(1, "event", "Team-Meeting", 0, { allDay: false, start: "10:00", end: "11:00", info: "Wochenplanung besprechen" }),
            entry(2, "task", "Kalender-Frontend fertigstellen", 0, { important: true }),
            entry(3, "task", "Hausaufgaben Mathe", 2, { info: "Seite 42, Nr. 1–5" }),
            entry(4, "event", "Abgabe Projekt", 5, { allDay: false, start: "09:00", important: true }),
            entry(5, "event", "Urlaub", 8, { dateEnd: day(12) }),
        ];
    }

    function loadEntries() {
        const stored = loadJson(STORAGE.entries, null);
        if (Array.isArray(stored)) {
            // Ältere Einträge ohne Enddatum: eintägig
            return stored.map(e => ({ ...e, dateEnd: e.dateEnd && e.dateEnd >= e.date ? e.dateEnd : e.date }));
        }
        const demo = demoEntries();
        saveEntries(demo);
        demo.forEach(syncEntry);
        return demo;
    }

    function saveEntries(entries) { saveJson(STORAGE.entries, entries); }

    // =====================================================================================================
    //                                      Kanban-Spalten & -Karten
    // =====================================================================================================

    function loadColumns() {
        const stored = loadJson(STORAGE.kanbanColumns, null);
        if (!Array.isArray(stored) || !stored.length) return DEFAULT_COLUMNS.map(c => ({ ...c }));
        // Feste Spalten müssen immer vorhanden sein
        const columns = [...stored];
        DEFAULT_COLUMNS.forEach(def => { if (!columns.some(c => c.id === def.id)) columns.push({ ...def }); });
        return columns;
    }

    function saveColumns(columns) { saveJson(STORAGE.kanbanColumns, columns); }

    function loadTasks() {
        const stored = loadJson(STORAGE.kanbanTasks, null);
        if (Array.isArray(stored)) return stored;

        // Übernahme aus dem alten Format ("wb_kanban_tasks", Spalte hieß "status")
        const old = loadJson("wb_kanban_tasks", null);
        const tasks = Array.isArray(old)
            ? old.map(t => ({ id: String(t.id), text: t.text, column: t.status || "todo" }))
            : [
                { id: "demo_1", text: "Zieh mich in „In Bearbeitung“", column: "todo" },
                { id: "demo_2", text: "Erledigtes nach „Fertig“ ziehen", column: "in_progress" },
            ];
        saveTasks(tasks);
        localStorage.removeItem("wb_kanban_tasks");
        localStorage.removeItem("wb_dashboard_important_tasks");
        return tasks;
    }

    function saveTasks(tasks) { saveJson(STORAGE.kanbanTasks, tasks); }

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

    // Wird vom Kanban beim Löschen einer verknüpften Karte aufgerufen
    function setEntryDone(entryId, done) {
        const entries = loadEntries();
        const entry = entries.find(e => String(e.id) === String(entryId));
        if (!entry || entry.done === done) return;
        entry.done = done;
        saveEntries(entries);
    }

    // Ruft callback auf, wenn Kalender/Kanban-Daten woanders geändert worden sein könnten:
    // Seite per "Zurück" aus dem Browser-Cache, Tab wieder sichtbar, oder Änderung in einem anderen Tab.
    // Nicht während ein Modal offen ist (dort wird gerade bearbeitet).
    function onExternalChange(callback) {
        const run = () => { if (!window.VZ.isModalOpen || !window.VZ.isModalOpen()) callback(); };
        window.addEventListener("pageshow", (e) => { if (e.persisted) run(); });
        document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
        window.addEventListener("storage", (e) => {
            if ([STORAGE.entries, STORAGE.kanbanTasks, STORAGE.kanbanColumns].includes(e.key)) run();
        });
    }

    window.VZ.tasks = {
        DONE, toIso,
        loadEntries, saveEntries,
        loadColumns, saveColumns, loadTasks, saveTasks, newId,
        syncEntry, removeEntry, setEntryColumn, setEntryDone, onExternalChange,
    };
})();
