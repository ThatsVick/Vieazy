/* =======================================================================================================
                                    Kalender-Seite (kalender.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notizen_base.js (Notizen, Notiz-Zeilen) und aufgaben_base.js (Einträge + Kanban).
   Aufgaben, die hier angelegt werden, erscheinen automatisch als Karte im Kanban.
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_kalender");
    if (!page || !window.VZ) return; // Nur auf der Kalender-Seite ausführen

    const { MONTHS, store, el, iconEl, parseDate, toIso, formatDate, formatLongDate,
            showToast, createNoteRow } = window.VZ;

    const TYPE_INFO = {
        note:  { label: "Notiz",    letter: "N", icon: "fas fa-note-sticky" },
        task:  { label: "Aufgabe",  letter: "A", icon: "fas fa-list-check" },
        event: { label: "Ereignis", letter: "E", icon: "fas fa-calendar-day" },
    };
    const MAX_MARKERS = 4; // Maximale Anzahl Buchstaben-Punkte pro Tag, danach "+n"
    const MAX_LANES = 3;   // Maximale Anzahl durchgehender Balken (mehrtägige Einträge) pro Tag

    const $ = (id) => document.getElementById(id);
    const grid = $("grid_kalender");
    const dayBody = $("day_body_kalender");

    const today = new Date();
    const todayIso = toIso(today);

    let shownYear = today.getFullYear();
    let shownMonth = today.getMonth();
    let selectedIso = todayIso;

    const tasks = window.VZ.tasks;
    let entries = tasks.loadEntries();

    function saveEntries() { tasks.saveEntries(entries); }

    // =====================================================================================================
    //                                      Daten pro Tag
    // =====================================================================================================

    function notesOn(iso) { return store.notes.filter(n => n.date === iso); }

    function entriesOn(iso) {
        // Mehrtägige Einträge erscheinen an jedem Tag von "date" bis "dateEnd"
        return entries.filter(e => e.date <= iso && iso <= (e.dateEnd || e.date)).sort((a, b) => {
            if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;   // Ganztägig zuerst
            return (a.start || "").localeCompare(b.start || "");
        });
    }

    // Alle Markierungen eines Tages in der Reihenfolge: Ereignisse, Aufgaben, Notizen
    function markersOn(iso) {
        const list = entriesOn(iso);
        return [
            ...list.filter(e => e.type === "event").map(e => ({ type: "event", important: e.important, title: e.title, id: e.id })),
            ...list.filter(e => e.type === "task").map(e => ({ type: "task", important: e.important, title: e.title, done: e.done, id: e.id })),
            ...notesOn(iso).map(n => ({ type: "note", important: false, title: n.theme || "Notiz" })),
        ];
    }

    function timeLabel(entry) {
        const time = (entry.allDay || !entry.start) ? "Ganztägig"
            : entry.end ? `${entry.start} – ${entry.end} Uhr` : `${entry.start} Uhr`;
        if (!entry.dateEnd || entry.dateEnd === entry.date) return time;
        return `${formatDate(entry.date)} – ${formatDate(entry.dateEnd)} · ${time}`;
    }

    // Mehrtägige Einträge bekommen im Raster einen durchgehenden Balken statt eines Punkts.
    // Jeder Eintrag erhält eine feste "Spur" (Zeile im Tag), damit der Balken über alle Tage auf gleicher Höhe läuft.
    let lanes = new Map(); // entry.id -> Spur (0, 1, 2, …)

    const isMultiDay = (e) => (e.dateEnd || e.date) > e.date;

    function assignLanes(firstIso, lastIso) {
        lanes = new Map();
        const laneEnds = []; // pro Spur: letztes belegtes Datum
        entries
            .filter(e => isMultiDay(e) && e.date <= lastIso && e.dateEnd >= firstIso)
            .sort((a, b) => a.date.localeCompare(b.date) || b.dateEnd.localeCompare(a.dateEnd))
            .forEach(e => {
                let lane = laneEnds.findIndex(end => end < e.date);
                if (lane < 0) lane = laneEnds.length;
                laneEnds[lane] = e.dateEnd;
                lanes.set(String(e.id), lane);
            });
    }

    // Balken eines Tages: ein Element pro Spur (leere Platzhalter halten die Höhe).
    // Spur 0 liegt ganz unten (column-reverse), so stehen die Balken in jeder Zelle einer Zeile auf gleicher Höhe.
    function createSpans(date, iso) {
        const onDay = entriesOn(iso).filter(e => lanes.has(String(e.id)) && lanes.get(String(e.id)) < MAX_LANES);
        if (!onDay.length) return null;
        const maxLane = Math.max(...onDay.map(e => lanes.get(String(e.id))));
        const box = el("span", "spans_kalender");
        const weekday = date.getDay(); // 1 = Montag, 0 = Sonntag
        for (let lane = 0; lane <= maxLane; lane++) {
            const entry = onDay.find(e => lanes.get(String(e.id)) === lane);
            if (!entry) { box.appendChild(el("span", "span_empty_kalender")); continue; }
            const fromLeft = iso !== entry.date && weekday !== 1;      // geht links weiter (nicht über den Zeilenrand)
            const toRight = iso !== entry.dateEnd && weekday !== 0;    // geht rechts weiter
            const bar = el("span", `span_kalender span_${entry.type}_kalender`
                + (fromLeft ? " span_from_left_kalender" : "")
                + (toRight ? " span_to_right_kalender" : "")
                + (entry.important ? " span_important_kalender" : "")
                + (entry.done ? " span_done_kalender" : ""));
            // Titel am ersten Tag und am Anfang jeder Kalenderzeile
            if (iso === entry.date || weekday === 1) bar.textContent = entry.title;
            box.appendChild(bar);
        }
        return box;
    }

    // =====================================================================================================
    //                                      Monats-Raster
    // =====================================================================================================

    function renderCalendar() {
        $("month_title_kalender").textContent = `${MONTHS[shownMonth]} ${shownYear}`;
        const isCurrentMonth = shownYear === today.getFullYear() && shownMonth === today.getMonth();
        $("today_btn_kalender").classList.toggle("today_btn_hidden_kalender", isCurrentMonth && selectedIso === todayIso);

        grid.innerHTML = "";

        const first = new Date(shownYear, shownMonth, 1);
        const offset = (first.getDay() + 6) % 7;                     // Montag = 0
        const daysInMonth = new Date(shownYear, shownMonth + 1, 0).getDate();
        const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
        assignLanes(toIso(new Date(shownYear, shownMonth, 1 - offset)),
                    toIso(new Date(shownYear, shownMonth, totalCells - offset)));

        for (let i = 0; i < totalCells; i++) {
            const date = new Date(shownYear, shownMonth, 1 - offset + i);
            grid.appendChild(createDayCell(date, date.getMonth() === shownMonth));
        }
    }

    function createDayCell(date, inMonth) {
        const iso = toIso(date);
        const markers = markersOn(iso);

        const cell = el("button", "day_kalender");
        cell.type = "button";
        if (!inMonth) cell.classList.add("day_outside_kalender");
        if (iso === todayIso) cell.classList.add("day_today_kalender");
        if (iso === selectedIso) cell.classList.add("day_selected_kalender");
        if (markers.some(m => m.important)) cell.classList.add("day_has_important_kalender");
        if (date.getDay() === 0 || date.getDay() === 6) cell.classList.add("day_weekend_kalender");

        cell.appendChild(el("span", "day_number_kalender", String(date.getDate())));

        // Punkte nur für Einträge ohne Balken
        const dots = markers.filter(m => !(m.id !== undefined && lanes.has(String(m.id)) && lanes.get(String(m.id)) < MAX_LANES));
        if (dots.length) {
            const markerBox = el("span", "markers_kalender");
            dots.slice(0, MAX_MARKERS).forEach(m => {
                const dot = el("span", `marker_kalender marker_${m.type}_kalender` + (m.important ? " marker_important_kalender" : "") + (m.done ? " marker_done_kalender" : ""),
                               TYPE_INFO[m.type].letter);
                markerBox.appendChild(dot);
            });
            if (dots.length > MAX_MARKERS) markerBox.appendChild(el("span", "marker_more_kalender", `+${dots.length - MAX_MARKERS}`));
            cell.appendChild(markerBox);
        }

        // Balken immer ganz unten, Punkte (Aufgaben, Notizen …) darüber
        const spans = createSpans(date, iso);
        if (spans) cell.appendChild(spans);

        // Tooltip mit allen Einträgen des Tages
        cell.title = markers.length
            ? markers.map(m => `${TYPE_INFO[m.type].label}: ${m.title}`).join("\n")
            : formatLongDate(iso);

        cell.addEventListener("click", () => selectDay(iso));
        cell.addEventListener("dblclick", () => openEntryModal(null, iso));
        return cell;
    }

    function selectDay(iso) {
        selectedIso = iso;
        const { year, month } = parseDate(iso);
        shownYear = year;
        shownMonth = month;
        render();
    }

    function changeMonth(delta) {
        const d = new Date(shownYear, shownMonth + delta, 1);
        shownYear = d.getFullYear();
        shownMonth = d.getMonth();
        // Ausgewählten Tag in den neuen Monat mitnehmen (gleicher Tag oder Monatsende)
        const day = Math.min(parseDate(selectedIso).day, new Date(shownYear, shownMonth + 1, 0).getDate());
        selectedIso = toIso(new Date(shownYear, shownMonth, day));
        render();
    }

    // =====================================================================================================
    //                                      Tagesübersicht (rechts)
    // =====================================================================================================

    function renderDayPanel() {
        $("day_title_kalender").textContent = formatLongDate(selectedIso);
        dayBody.innerHTML = "";
        dayBody.classList.remove("fade_in_base");
        void dayBody.offsetWidth;
        dayBody.classList.add("fade_in_base");

        const dayNotes = notesOn(selectedIso);
        const dayEntries = entriesOn(selectedIso);
        const events = dayEntries.filter(e => e.type === "event");
        const tasks = dayEntries.filter(e => e.type === "task");

        if (!dayNotes.length && !dayEntries.length) {
            const box = el("div", "empty_state_base empty_small_base");
            const icon = el("div", "empty_icon_base");
            icon.appendChild(iconEl("far fa-calendar"));
            const btn = el("button", "button_neon_base empty_btn_base");
            btn.type = "button";
            btn.append(iconEl("fas fa-plus"), document.createTextNode("  Eintrag erstellen"));
            btn.addEventListener("click", () => openEntryModal(null, selectedIso));
            box.append(icon, el("p", "empty_title_base", "Nichts geplant"), el("p", "empty_text_base", "Für diesen Tag gibt es noch keine Einträge."), btn);
            dayBody.appendChild(box);
            return;
        }

        if (events.length) addSection("Ereignisse", "event", events.map(createEntryCard));
        if (tasks.length) {
            const doneCount = tasks.filter(t => t.done).length;
            addSection("Aufgaben", "task", tasks.map(createEntryCard), `${doneCount}/${tasks.length} erledigt`);
        }
        if (dayNotes.length) {
            addSection("Notizen", "note", dayNotes.map(n => createNoteRow(n, { onDeleted: render })));
        }
    }

    function addSection(title, type, nodes, meta) {
        const section = el("div", "section_kalender");
        const head = el("div", "section_head_kalender");
        const label = el("span", "section_title_kalender");
        label.append(el("span", `dot_kalender dot_${type}_kalender`), document.createTextNode(" " + title));
        head.append(label, el("span", "section_meta_kalender", meta || String(nodes.length)));
        const list = el("div", "list_base");
        nodes.forEach(n => list.appendChild(n));
        section.append(head, list);
        dayBody.appendChild(section);
    }

    function createEntryCard(entry) {
        const card = el("div", `entry_kalender entry_${entry.type}_kalender` + (entry.important ? " entry_important_kalender" : "") + (entry.done ? " entry_done_kalender" : ""));
        card.tabIndex = 0;
        card.dataset.entryId = entry.id;

        // Aufgaben bekommen eine Checkbox zum Abhaken
        if (entry.type === "task") {
            const check = el("button", "entry_check_kalender");
            check.type = "button";
            check.title = entry.done ? "Als offen markieren" : "Als erledigt markieren";
            check.appendChild(iconEl(entry.done ? "fas fa-check" : ""));
            check.addEventListener("click", (e) => {
                e.stopPropagation();
                entry.done = !entry.done;
                saveEntries();
                tasks.syncEntry(entry);
                render();
            });
            card.appendChild(check);
        } else {
            card.appendChild(iconEl(TYPE_INFO.event.icon + " entry_icon_kalender"));
        }

        const main = el("div", "entry_main_kalender");
        const titleRow = el("div", "entry_title_row_kalender");
        titleRow.appendChild(el("span", "entry_title_kalender", entry.title));
        if (entry.important) {
            const badge = el("span", "badge_important_kalender");
            badge.append(iconEl("fas fa-circle-exclamation"), document.createTextNode(" Wichtig"));
            titleRow.appendChild(badge);
        }
        main.appendChild(titleRow);

        const time = el("span", "entry_time_kalender");
        time.append(iconEl("far fa-clock"), document.createTextNode(" " + timeLabel(entry)));
        main.appendChild(time);
        if (entry.info) main.appendChild(el("span", "entry_info_kalender", entry.info));
        card.appendChild(main);

        const editIcon = iconEl("fas fa-pen entry_edit_kalender");
        card.appendChild(editIcon);

        card.addEventListener("click", () => openEntryModal(entry));
        card.addEventListener("keydown", (e) => { if (e.key === "Enter") openEntryModal(entry); });
        return card;
    }

    function render() {
        renderCalendar();
        renderDayPanel();
    }

    // =====================================================================================================
    //                                      Modal: Eintrag erstellen / bearbeiten (aufgaben_base.js)
    // =====================================================================================================

    function openEntryModal(entry, iso) {
        tasks.openEntryModal(entry, {
            date: iso || selectedIso,
            onSaved: (saved) => {
                entries = tasks.loadEntries();
                selectDay(saved.date); // Zum Tag des Eintrags springen
            },
            onDeleted: () => {
                entries = tasks.loadEntries();
                render();
            },
        });
    }

    // Aufruf mit ?eintrag=<id> (z. B. aus dem Dashboard): Tag des Eintrags öffnen und Eintrag hervorheben
    function showEntryFromUrl() {
        const params = new URLSearchParams(location.search);
        const id = params.get("eintrag");
        if (!id) return;
        history.replaceState(null, "", location.pathname); // Beim Neuladen nicht erneut springen
        const entry = entries.find(e => String(e.id) === id);
        if (!entry) return showToast("Der Eintrag wurde nicht gefunden.", "error");
        selectDay(entry.date);
        const card = dayBody.querySelector(`[data-entry-id="${CSS.escape(id)}"]`);
        if (!card) return;
        card.classList.add("entry_highlight_kalender");
        card.scrollIntoView({ block: "nearest" });
        card.focus({ preventScroll: true });
        setTimeout(() => card.classList.remove("entry_highlight_kalender"), 2500);
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("prev_btn_kalender").addEventListener("click", () => changeMonth(-1));
    $("next_btn_kalender").addEventListener("click", () => changeMonth(1));
    $("today_btn_kalender").addEventListener("click", () => selectDay(todayIso));

    $("add_btn_kalender").addEventListener("click", () => openEntryModal(null, selectedIso));
    $("day_add_btn_kalender").addEventListener("click", () => openEntryModal(null, selectedIso));

    // Pfeiltasten wechseln den Monat (nur wenn kein Modal offen ist und kein Feld fokussiert ist)
    document.addEventListener("keydown", (e) => {
        const modalOpen = window.VZ.isModalOpen();
        const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
        if (modalOpen || typing) return;
        if (e.key === "ArrowLeft") changeMonth(-1);
        if (e.key === "ArrowRight") changeMonth(1);
    });

    // Änderungen aus dem Kanban (z. B. Wichtig/Erledigt) übernehmen, statt sie mit alten Daten zu überschreiben
    tasks.onExternalChange(() => {
        entries = tasks.loadEntries();
        render();
    });

    render();
    showEntryFromUrl();
})();
