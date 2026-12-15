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
            showToast, openModal, closeModal, openConfirm, createNoteRow } = window.VZ;

    const TYPE_INFO = {
        note:  { label: "Notiz",    letter: "N", icon: "fas fa-note-sticky" },
        task:  { label: "Aufgabe",  letter: "A", icon: "fas fa-list-check" },
        event: { label: "Ereignis", letter: "E", icon: "fas fa-calendar-day" },
    };
    const MAX_MARKERS = 4; // Maximale Anzahl Buchstaben-Punkte pro Tag, danach "+n"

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
            ...list.filter(e => e.type === "event").map(e => ({ type: "event", important: e.important, title: e.title })),
            ...list.filter(e => e.type === "task").map(e => ({ type: "task", important: e.important, title: e.title, done: e.done })),
            ...notesOn(iso).map(n => ({ type: "note", important: false, title: n.theme || "Notiz" })),
        ];
    }

    function timeLabel(entry) {
        const time = (entry.allDay || !entry.start) ? "Ganztägig"
            : entry.end ? `${entry.start} – ${entry.end} Uhr` : `${entry.start} Uhr`;
        if (!entry.dateEnd || entry.dateEnd === entry.date) return time;
        return `${formatDate(entry.date)} – ${formatDate(entry.dateEnd)} · ${time}`;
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

        if (markers.length) {
            const markerBox = el("span", "markers_kalender");
            markers.slice(0, MAX_MARKERS).forEach(m => {
                const dot = el("span", `marker_kalender marker_${m.type}_kalender` + (m.important ? " marker_important_kalender" : "") + (m.done ? " marker_done_kalender" : ""),
                               TYPE_INFO[m.type].letter);
                markerBox.appendChild(dot);
            });
            if (markers.length > MAX_MARKERS) markerBox.appendChild(el("span", "marker_more_kalender", `+${markers.length - MAX_MARKERS}`));
            cell.appendChild(markerBox);
        }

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
    //                                      Modal: Eintrag erstellen / bearbeiten
    // =====================================================================================================

    let editingEntry = null;
    let formType = "task";

    function setFormType(type) {
        formType = type;
        $("kanban_hint_kalender").classList.toggle("hidden_base", type !== "task");
        document.querySelectorAll(".type_btn_kalender").forEach(btn => {
            btn.classList.toggle("type_active_kalender", btn.dataset.type === type);
            btn.setAttribute("aria-selected", btn.dataset.type === type);
        });
    }

    function updateTimeInputs() {
        const allDay = $("allday_input_kalender").checked;
        $("start_input_kalender").disabled = allDay;
        $("end_input_kalender").disabled = allDay;
        $("time_row_kalender").classList.toggle("range_disabled_kalender", allDay);
    }

    function openEntryModal(entry, iso) {
        editingEntry = entry || null;
        $("modal_title_kalender").textContent = entry ? "Eintrag bearbeiten" : "Eintrag erstellen";
        $("delete_btn_kalender").classList.toggle("hidden_base", !entry);
        $("form_error_kalender").classList.add("hidden_base");

        setFormType(entry ? entry.type : "task");
        $("title_input_kalender").value = entry ? entry.title : "";
        $("date_input_kalender").value = entry ? entry.date : (iso || selectedIso);
        $("date_end_input_kalender").value = entry ? (entry.dateEnd || entry.date) : (iso || selectedIso);
        $("allday_input_kalender").checked = entry ? entry.allDay : false;
        $("start_input_kalender").value = entry ? entry.start : "";
        $("end_input_kalender").value = entry ? entry.end : "";
        $("important_input_kalender").checked = entry ? entry.important : false;
        $("info_input_kalender").value = entry ? entry.info : "";
        updateTimeInputs();

        openModal("entry_modal_kalender");
    }

    function saveEntryForm() {
        const error = $("form_error_kalender");
        const showError = (msg, field) => {
            error.textContent = msg;
            error.classList.remove("hidden_base");
            if (field) field.focus();
        };

        const title = $("title_input_kalender").value.trim();
        const date = $("date_input_kalender").value;
        const dateEnd = $("date_end_input_kalender").value || date;
        const start = $("start_input_kalender").value;
        const end = $("end_input_kalender").value;
        // Ohne Startzeit gilt der Eintrag automatisch als ganztägig
        const allDay = $("allday_input_kalender").checked || !start;

        if (!title) return showError("Bitte gib einen Titel ein.", $("title_input_kalender"));
        if (!date) return showError("Bitte wähle ein Datum.", $("date_input_kalender"));
        if (dateEnd < date) return showError("Das End-Datum darf nicht vor dem Start-Datum liegen.", $("date_end_input_kalender"));
        if (!allDay && end && dateEnd === date && end < start) return showError("Das Ende muss nach dem Beginn liegen.", $("end_input_kalender"));

        const data = {
            type: formType,
            title,
            date,
            dateEnd,
            allDay,
            start: allDay ? "" : start,
            end: allDay ? "" : end,
            important: $("important_input_kalender").checked,
            info: $("info_input_kalender").value.trim(),
        };

        let saved;
        if (editingEntry) {
            saved = Object.assign(editingEntry, data);
            showToast("Eintrag gespeichert.", "success");
        } else {
            saved = { id: tasks.newId(), done: false, ...data };
            entries.push(saved);
            showToast(formType === "task" ? "Aufgabe erstellt – auch im Kanban." : "Ereignis erstellt.", "success");
        }

        saveEntries();
        tasks.syncEntry(saved); // Aufgabe -> Kanban-Karte anlegen/aktualisieren (Ereignis -> Karte entfernen)
        closeModal("entry_modal_kalender");
        selectDay(date); // Zum Tag des Eintrags springen
    }

    function deleteEditingEntry() {
        const entry = editingEntry;
        if (!entry) return;
        closeModal("entry_modal_kalender");
        openConfirm(`${TYPE_INFO[entry.type].label} löschen?`, `„${entry.title}“ wird endgültig gelöscht.`, "Löschen", () => {
            entries = entries.filter(e => e !== entry);
            saveEntries();
            tasks.removeEntry(entry.id);
            showToast(`${TYPE_INFO[entry.type].label} gelöscht.`, "success");
            render();
        });
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("prev_btn_kalender").addEventListener("click", () => changeMonth(-1));
    $("next_btn_kalender").addEventListener("click", () => changeMonth(1));
    $("today_btn_kalender").addEventListener("click", () => selectDay(todayIso));

    $("add_btn_kalender").addEventListener("click", () => openEntryModal(null, selectedIso));
    $("day_add_btn_kalender").addEventListener("click", () => openEntryModal(null, selectedIso));

    document.querySelectorAll(".type_btn_kalender").forEach(btn => btn.addEventListener("click", () => setFormType(btn.dataset.type)));
    $("allday_input_kalender").addEventListener("change", updateTimeInputs);
    $("save_btn_kalender").addEventListener("click", saveEntryForm);
    $("title_input_kalender").addEventListener("keydown", (e) => { if (e.key === "Enter") saveEntryForm(); });
    // End-Datum folgt dem Start-Datum, solange es davor liegen würde
    $("date_input_kalender").addEventListener("change", () => {
        const startDate = $("date_input_kalender").value;
        if (!$("date_end_input_kalender").value || $("date_end_input_kalender").value < startDate) {
            $("date_end_input_kalender").value = startDate;
        }
    });
    $("delete_btn_kalender").addEventListener("click", deleteEditingEntry);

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
})();
