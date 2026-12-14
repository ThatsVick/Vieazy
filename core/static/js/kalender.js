/* =======================================================================================================
                                    Kalender-Seite (kalender.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notes_common.js (Notizen, Modals, Notiz-Zeilen).
   Termine/Aufgaben liegen vorerst im localStorage unter "ka_entries":
     [{ id, type: "task" | "event", title, date: "YYYY-MM-DD", allDay: bool,
        start: "HH:MM", end: "HH:MM", important: bool, info: "", done: bool }]
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("ka_page");
    if (!page || !window.VZ) return; // Nur auf der Kalender-Seite ausführen

    const { MONTHS, store, el, iconEl, parseDate, toIso, formatLongDate,
            showToast, openModal, closeModal, openConfirm, createNoteRow } = window.VZ;

    const TYPE_INFO = {
        note:  { label: "Notiz",    letter: "N", icon: "fas fa-note-sticky" },
        task:  { label: "Aufgabe",  letter: "A", icon: "fas fa-list-check" },
        event: { label: "Ereignis", letter: "E", icon: "fas fa-calendar-day" },
    };
    const MAX_MARKERS = 4; // Maximale Anzahl Buchstaben-Punkte pro Tag, danach "+n"

    const $ = (id) => document.getElementById(id);
    const grid = $("ka_grid");
    const dayBody = $("ka_day_body");

    const today = new Date();
    const todayIso = toIso(today);

    let shownYear = today.getFullYear();
    let shownMonth = today.getMonth();
    let selectedIso = todayIso;

    let entries = loadEntries();

    // =====================================================================================================
    //                                      Speicher
    // =====================================================================================================

    function loadEntries() {
        const stored = localStorage.getItem("ka_entries");
        if (stored) {
            try { return JSON.parse(stored); } catch { return []; }
        }
        return demoEntries();
    }

    function saveEntries() { localStorage.setItem("ka_entries", JSON.stringify(entries)); }

    // Beispiel-Einträge rund um den heutigen Tag (werden erst bei einer Änderung gespeichert)
    function demoEntries() {
        const day = (offset) => {
            const d = new Date(today);
            d.setDate(d.getDate() + offset);
            return toIso(d);
        };
        return [
            { id: 1, type: "event", title: "Team-Meeting", date: day(0), allDay: false, start: "10:00", end: "11:00", important: false, info: "Wochenplanung besprechen", done: false },
            { id: 2, type: "task", title: "Kalender-Frontend fertigstellen", date: day(0), allDay: true, start: "", end: "", important: true, info: "", done: false },
            { id: 3, type: "task", title: "Hausaufgaben Mathe", date: day(2), allDay: true, start: "", end: "", important: false, info: "Seite 42, Nr. 1–5", done: false },
            { id: 4, type: "event", title: "Abgabe Projekt", date: day(5), allDay: false, start: "09:00", end: "", important: true, info: "", done: false },
            { id: 5, type: "event", title: "Geburtstag Max", date: day(-3), allDay: true, start: "", end: "", important: false, info: "", done: false },
        ];
    }

    // =====================================================================================================
    //                                      Daten pro Tag
    // =====================================================================================================

    function notesOn(iso) { return store.notes.filter(n => n.date === iso); }

    function entriesOn(iso) {
        return entries.filter(e => e.date === iso).sort((a, b) => {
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
        if (entry.allDay || !entry.start) return "Ganztägig";
        return entry.end ? `${entry.start} – ${entry.end} Uhr` : `${entry.start} Uhr`;
    }

    // =====================================================================================================
    //                                      Monats-Raster
    // =====================================================================================================

    function renderCalendar() {
        $("ka_month_title").textContent = `${MONTHS[shownMonth]} ${shownYear}`;
        const isCurrentMonth = shownYear === today.getFullYear() && shownMonth === today.getMonth();
        $("ka_today_btn").classList.toggle("ka_today_btn_hidden", isCurrentMonth && selectedIso === todayIso);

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

        const cell = el("button", "ka_day");
        cell.type = "button";
        if (!inMonth) cell.classList.add("ka_day_outside");
        if (iso === todayIso) cell.classList.add("ka_day_today");
        if (iso === selectedIso) cell.classList.add("ka_day_selected");
        if (markers.some(m => m.important)) cell.classList.add("ka_day_has_important");
        if (date.getDay() === 0 || date.getDay() === 6) cell.classList.add("ka_day_weekend");

        cell.appendChild(el("span", "ka_day_number", String(date.getDate())));

        if (markers.length) {
            const markerBox = el("span", "ka_markers");
            markers.slice(0, MAX_MARKERS).forEach(m => {
                const dot = el("span", `ka_marker ka_marker_${m.type}` + (m.important ? " ka_marker_important" : "") + (m.done ? " ka_marker_done" : ""),
                               TYPE_INFO[m.type].letter);
                markerBox.appendChild(dot);
            });
            if (markers.length > MAX_MARKERS) markerBox.appendChild(el("span", "ka_marker_more", `+${markers.length - MAX_MARKERS}`));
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
        $("ka_day_title").textContent = formatLongDate(selectedIso);
        dayBody.innerHTML = "";
        dayBody.classList.remove("vz_fade_in");
        void dayBody.offsetWidth;
        dayBody.classList.add("vz_fade_in");

        const dayNotes = notesOn(selectedIso);
        const dayEntries = entriesOn(selectedIso);
        const events = dayEntries.filter(e => e.type === "event");
        const tasks = dayEntries.filter(e => e.type === "task");

        if (!dayNotes.length && !dayEntries.length) {
            const box = el("div", "vz_empty_state vz_empty_small");
            const icon = el("div", "vz_empty_icon");
            icon.appendChild(iconEl("far fa-calendar"));
            const btn = el("button", "button_nav_sub vz_empty_btn");
            btn.type = "button";
            btn.append(iconEl("fas fa-plus"), document.createTextNode("  Eintrag erstellen"));
            btn.addEventListener("click", () => openEntryModal(null, selectedIso));
            box.append(icon, el("p", "vz_empty_title", "Nichts geplant"), el("p", "vz_empty_text", "Für diesen Tag gibt es noch keine Einträge."), btn);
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
        const section = el("div", "ka_section");
        const head = el("div", "ka_section_head");
        const label = el("span", "ka_section_title");
        label.append(el("span", `ka_dot ka_dot_${type}`), document.createTextNode(" " + title));
        head.append(label, el("span", "ka_section_meta", meta || String(nodes.length)));
        const list = el("div", "vz_list");
        nodes.forEach(n => list.appendChild(n));
        section.append(head, list);
        dayBody.appendChild(section);
    }

    function createEntryCard(entry) {
        const card = el("div", `ka_entry ka_entry_${entry.type}` + (entry.important ? " ka_entry_important" : "") + (entry.done ? " ka_entry_done" : ""));
        card.tabIndex = 0;

        // Aufgaben bekommen eine Checkbox zum Abhaken
        if (entry.type === "task") {
            const check = el("button", "ka_entry_check");
            check.type = "button";
            check.title = entry.done ? "Als offen markieren" : "Als erledigt markieren";
            check.appendChild(iconEl(entry.done ? "fas fa-check" : ""));
            check.addEventListener("click", (e) => {
                e.stopPropagation();
                entry.done = !entry.done;
                saveEntries();
                render();
            });
            card.appendChild(check);
        } else {
            card.appendChild(iconEl(TYPE_INFO.event.icon + " ka_entry_icon"));
        }

        const main = el("div", "ka_entry_main");
        const titleRow = el("div", "ka_entry_title_row");
        titleRow.appendChild(el("span", "ka_entry_title", entry.title));
        if (entry.important) {
            const badge = el("span", "ka_badge_important");
            badge.append(iconEl("fas fa-circle-exclamation"), document.createTextNode(" Wichtig"));
            titleRow.appendChild(badge);
        }
        main.appendChild(titleRow);

        const time = el("span", "ka_entry_time");
        time.append(iconEl("far fa-clock"), document.createTextNode(" " + timeLabel(entry)));
        main.appendChild(time);
        if (entry.info) main.appendChild(el("span", "ka_entry_info", entry.info));
        card.appendChild(main);

        const editIcon = iconEl("fas fa-pen ka_entry_edit");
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
        document.querySelectorAll(".ka_type_btn").forEach(btn => {
            btn.classList.toggle("ka_type_active", btn.dataset.type === type);
            btn.setAttribute("aria-selected", btn.dataset.type === type);
        });
    }

    function updateTimeInputs() {
        const allDay = $("ka_allday_input").checked;
        $("ka_start_input").disabled = allDay;
        $("ka_end_input").disabled = allDay;
        $("ka_start_input").closest(".ka_time_row").classList.toggle("ka_time_disabled", allDay);
    }

    function openEntryModal(entry, iso) {
        editingEntry = entry || null;
        $("ka_modal_title").textContent = entry ? "Eintrag bearbeiten" : "Eintrag erstellen";
        $("ka_delete_btn").classList.toggle("vz_hidden", !entry);
        $("ka_form_error").classList.add("vz_hidden");

        setFormType(entry ? entry.type : "task");
        $("ka_title_input").value = entry ? entry.title : "";
        $("ka_date_input").value = entry ? entry.date : (iso || selectedIso);
        $("ka_allday_input").checked = entry ? entry.allDay : false;
        $("ka_start_input").value = entry ? entry.start : "";
        $("ka_end_input").value = entry ? entry.end : "";
        $("ka_important_input").checked = entry ? entry.important : false;
        $("ka_info_input").value = entry ? entry.info : "";
        updateTimeInputs();

        openModal("ka_entry_modal");
    }

    function saveEntryForm() {
        const error = $("ka_form_error");
        const showError = (msg, field) => {
            error.textContent = msg;
            error.classList.remove("vz_hidden");
            if (field) field.focus();
        };

        const title = $("ka_title_input").value.trim();
        const date = $("ka_date_input").value;
        const start = $("ka_start_input").value;
        const end = $("ka_end_input").value;
        // Ohne Startzeit gilt der Eintrag automatisch als ganztägig
        const allDay = $("ka_allday_input").checked || !start;

        if (!title) return showError("Bitte gib einen Titel ein.", $("ka_title_input"));
        if (!date) return showError("Bitte wähle ein Datum.", $("ka_date_input"));
        if (!allDay && end && end < start) return showError("Das Ende muss nach dem Beginn liegen.", $("ka_end_input"));

        const data = {
            type: formType,
            title,
            date,
            allDay,
            start: allDay ? "" : start,
            end: allDay ? "" : end,
            important: $("ka_important_input").checked,
            info: $("ka_info_input").value.trim(),
        };

        if (editingEntry) {
            Object.assign(editingEntry, data);
            showToast("Eintrag gespeichert.", "success");
        } else {
            entries.push({ id: Date.now(), done: false, ...data });
            showToast(`${TYPE_INFO[formType].label} erstellt.`, "success");
        }

        saveEntries();
        closeModal("ka_entry_modal");
        selectDay(date); // Zum Tag des Eintrags springen
    }

    function deleteEditingEntry() {
        const entry = editingEntry;
        if (!entry) return;
        closeModal("ka_entry_modal");
        openConfirm(`${TYPE_INFO[entry.type].label} löschen?`, `„${entry.title}“ wird endgültig gelöscht.`, "Löschen", () => {
            entries = entries.filter(e => e !== entry);
            saveEntries();
            showToast(`${TYPE_INFO[entry.type].label} gelöscht.`, "success");
            render();
        });
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("ka_prev_btn").addEventListener("click", () => changeMonth(-1));
    $("ka_next_btn").addEventListener("click", () => changeMonth(1));
    $("ka_today_btn").addEventListener("click", () => selectDay(todayIso));

    $("ka_add_btn").addEventListener("click", () => openEntryModal(null, selectedIso));
    $("ka_day_add_btn").addEventListener("click", () => openEntryModal(null, selectedIso));

    document.querySelectorAll(".ka_type_btn").forEach(btn => btn.addEventListener("click", () => setFormType(btn.dataset.type)));
    $("ka_allday_input").addEventListener("change", updateTimeInputs);
    $("ka_save_btn").addEventListener("click", saveEntryForm);
    $("ka_title_input").addEventListener("keydown", (e) => { if (e.key === "Enter") saveEntryForm(); });
    $("ka_delete_btn").addEventListener("click", deleteEditingEntry);

    // Pfeiltasten wechseln den Monat (nur wenn kein Modal offen ist und kein Feld fokussiert ist)
    document.addEventListener("keydown", (e) => {
        const modalOpen = document.querySelector(".modal_overlay:not(.vz_hidden):not(#logoutModal)");
        const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
        if (modalOpen || typing) return;
        if (e.key === "ArrowLeft") changeMonth(-1);
        if (e.key === "ArrowRight") changeMonth(1);
    });

    render();
})();
