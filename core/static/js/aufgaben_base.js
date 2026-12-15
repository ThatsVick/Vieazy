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
   raus aus "Wichtig" (außer nach "Fertig") = nicht mehr wichtig.
======================================================================================================= */

(function () {
    "use strict";

    if (!window.VZ) return;
    const { api, beacon, showToast, urls } = window.VZ;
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

    // Wird vom Kanban beim Löschen einer verknüpften Karte aufgerufen
    function setEntryDone(entryId, done) {
        const entries = loadEntries();
        const entry = entries.find(e => String(e.id) === String(entryId));
        if (!entry || entry.done === done) return;
        entry.done = done;
        saveEntries(entries);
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

    window.VZ.tasks = {
        DONE, toIso,
        loadEntries, saveEntries,
        loadColumns, saveColumns, loadTasks, saveTasks, newId,
        syncEntry, removeEntry, setEntryColumn, setEntryDone, onExternalChange,
    };
})();
