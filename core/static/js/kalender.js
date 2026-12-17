/* =======================================================================================================
                                    Kalender-Seite (kalender.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus notizen_base.js (Notizen, Notiz-Zeilen) und aufgaben_base.js (Einträge + Kanban).
   Aufgaben, die hier angelegt werden, erscheinen automatisch als Karte im Kanban.
   Gesetzliche Feiertage (Deutschland, Bundesland aus den Einstellungen) und besondere Tage (Heiligabend, Silvester,
   Valentinstag …) stehen klein an der Tageszahl – nur Feiertage bekommen den Kreis. Sie werden nur berechnet und
   angezeigt, nicht gespeichert, und sind keine Einträge.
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
    //                                      Feiertage (Deutschland)
    // =====================================================================================================
    // Bundesland aus dem Profil (Einstellungen), leer = nur bundesweite Feiertage.
    // Bewegliche Feiertage hängen am Ostersonntag (Osterformel für den gregorianischen Kalender).

    const STATE = ((window.VZ.data && window.VZ.data.profil) || {}).bundesland || "";

    function easterSunday(year) {
        const a = year % 19, b = Math.floor(year / 100), c = year % 100;
        const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
        const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
        const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
        const n = h + l - 7 * m + 114;
        return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
    }

    const fromEaster = (year, days) => { const d = easterSunday(year); d.setDate(d.getDate() + days); return d; };

    // Buß- und Bettag: Mittwoch vor dem 23. November
    function repentanceDay(year) {
        const d = new Date(year, 10, 22);
        while (d.getDay() !== 3) d.setDate(d.getDate() - 1);
        return d;
    }

    // [Name, Datum im Jahr, Bundesländer (fehlt = bundesweit; "XX:JJJJ" = dort erst ab diesem Jahr)]
    const HOLIDAYS = [
        ["Neujahr", y => new Date(y, 0, 1)],
        ["Heilige Drei Könige", y => new Date(y, 0, 6), "BW BY ST"],
        ["Frauentag", y => new Date(y, 2, 8), "BE:2019 MV:2023"],
        ["Karfreitag", y => fromEaster(y, -2)],
        ["Ostersonntag", y => fromEaster(y, 0), "BB"],
        ["Ostermontag", y => fromEaster(y, 1)],
        ["Tag der Arbeit", y => new Date(y, 4, 1)],
        ["Christi Himmelfahrt", y => fromEaster(y, 39)],
        ["Pfingstsonntag", y => fromEaster(y, 49), "BB"],
        ["Pfingstmontag", y => fromEaster(y, 50)],
        ["Fronleichnam", y => fromEaster(y, 60), "BW BY HE NW RP SL"],
        ["Mariä Himmelfahrt", y => new Date(y, 7, 15), "SL"],
        ["Mariä Himmelfahrt (regional)", y => new Date(y, 7, 15), "BY"],
        ["Weltkindertag", y => new Date(y, 8, 20), "TH:2019"],
        ["Tag der Deutschen Einheit", y => new Date(y, 9, 3)],
        ["Reformationstag", y => new Date(y, 9, 31), "BB MV SN ST TH HB:2018 HH:2018 NI:2018 SH:2018"],
        ["Allerheiligen", y => new Date(y, 10, 1), "BW BY NW RP SL"],
        ["Buß- und Bettag", y => repentanceDay(y), "SN"],
        ["1. Weihnachtstag", y => new Date(y, 11, 25)],
        ["2. Weihnachtstag", y => new Date(y, 11, 26)],
    ];

    // n-ter Wochentag (0 = Sonntag) eines Monats; n = -1: der letzte
    function nthWeekday(year, month, weekday, n) {
        if (n > 0) {
            const d = new Date(year, month, 1);
            d.setDate(1 + (weekday - d.getDay() + 7) % 7 + (n - 1) * 7);
            return d;
        }
        const d = new Date(year, month + 1, 0);
        d.setDate(d.getDate() - (d.getDay() - weekday + 7) % 7);
        return d;
    }

    // 4. Advent: letzter Sonntag vor dem 25. Dezember – die anderen Advente und Totensonntag zählen von dort zurück
    function sundayOnOrBefore(d) { while (d.getDay() !== 0) d.setDate(d.getDate() - 1); return d; }
    const fourthAdvent = (year) => sundayOnOrBefore(new Date(year, 11, 24));
    const fromAdvent = (year, weeks) => { const d = fourthAdvent(year); d.setDate(d.getDate() - weeks * 7); return d; };

    // Besondere Tage: kein Feiertag (kein Kreis um die Zahl), nur der Name. Ist der Tag im eigenen Bundesland ein
    // gesetzlicher Feiertag mit demselben Namen (z. B. Ostersonntag in Brandenburg), erscheint er nur dort.
    const SPECIAL_DAYS = [
        ["Valentinstag", y => new Date(y, 1, 14)],
        ["Weiberfastnacht", y => fromEaster(y, -52)],
        ["Rosenmontag", y => fromEaster(y, -48)],
        ["Faschingsdienstag", y => fromEaster(y, -47)],
        ["Aschermittwoch", y => fromEaster(y, -46)],
        ["Frauentag", y => new Date(y, 2, 8)],
        ["Palmsonntag", y => fromEaster(y, -7)],
        ["Gründonnerstag", y => fromEaster(y, -3)],
        ["Karsamstag", y => fromEaster(y, -1)],
        ["Ostersonntag", y => fromEaster(y, 0)],
        ["Muttertag", y => nthWeekday(y, 4, 0, 2)],
        ["Pfingstsonntag", y => fromEaster(y, 49)],
        ["Erntedankfest", y => nthWeekday(y, 9, 0, 1)],
        ["Halloween", y => new Date(y, 9, 31)],
        ["St. Martin", y => new Date(y, 10, 11)],
        ["Volkstrauertag", y => fromAdvent(y, 5)],
        ["Totensonntag", y => fromAdvent(y, 4)],
        ["1. Advent", y => fromAdvent(y, 3)],
        ["2. Advent", y => fromAdvent(y, 2)],
        ["3. Advent", y => fromAdvent(y, 1)],
        ["4. Advent", y => fourthAdvent(y)],
        ["Nikolaus", y => new Date(y, 11, 6)],
        ["Heiligabend", y => new Date(y, 11, 24)],
        ["Silvester", y => new Date(y, 11, 31)],
        // Zuletzt: fällt sie mit einem Festtag zusammen (z. B. Palmsonntag), steht der Festtag vorn
        ["Zeitumstellung (Sommerzeit)", y => nthWeekday(y, 2, 0, -1)],
        ["Zeitumstellung (Winterzeit)", y => nthWeekday(y, 9, 0, -1)],
    ];

    const appliesHere = (states, year) => !states || states.split(" ").some(token => {
        const [state, since] = token.split(":");
        return state === STATE && (!since || year >= Number(since));
    });

    const dayCache = new Map();     // Jahr -> Map(ISO-Datum -> { names: [...], holiday: bool })

    // Feiertage und besondere Tage eines Datums: { name: "Heiligabend" | "Tag der Arbeit · Christi Himmelfahrt",
    // holiday: true = gesetzlicher Feiertag } – oder null
    function specialDayOn(iso) {
        const year = Number(iso.slice(0, 4));
        if (!dayCache.has(year)) {
            const map = new Map();
            const add = (name, date, holiday) => {
                const key = toIso(date);
                const day = map.get(key) || { names: [], holiday: false };
                if (day.names.includes(name)) return;                  // schon als Feiertag drin (z. B. Ostersonntag in BB)
                day.names.push(name);                                   // Feiertage kommen zuerst dran -> stehen vorn
                day.holiday = day.holiday || holiday;
                map.set(key, day);
            };
            HOLIDAYS.forEach(([name, dateOf, states]) => { if (appliesHere(states, year)) add(name, dateOf(year), true); });
            SPECIAL_DAYS.forEach(([name, dateOf]) => add(name, dateOf(year), false));
            dayCache.set(year, map);
        }
        const day = dayCache.get(year).get(iso);
        return day ? { name: day.names.join(" · "), holiday: day.holiday } : null;
    }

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
        const special = specialDayOn(iso);

        const cell = el("button", "day_kalender");
        cell.type = "button";
        if (!inMonth) cell.classList.add("day_outside_kalender");
        if (iso === todayIso) cell.classList.add("day_today_kalender");
        if (iso === selectedIso) cell.classList.add("day_selected_kalender");
        if (markers.some(m => m.important)) cell.classList.add("day_has_important_kalender");
        if (date.getDay() === 0 || date.getDay() === 6) cell.classList.add("day_weekend_kalender");
        if (special && special.holiday) cell.classList.add("day_holiday_kalender");

        // Tageszahl, bei Feiertagen/besonderen Tagen klein der Name daneben (gleiche Zeile -> Einträge bleiben, wo sie sind)
        const head = el("span", "day_head_kalender");
        head.appendChild(el("span", "day_number_kalender", String(date.getDate())));
        if (special) head.appendChild(el("span", "holiday_kalender", special.name));
        cell.appendChild(head);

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
        const tip = markers.map(m => `${TYPE_INFO[m.type].label}: ${m.title}`);
        if (special) tip.unshift(`${special.holiday ? "Feiertag" : "Besonderer Tag"}: ${special.name}`);
        cell.title = tip.length ? tip.join("\n") : formatLongDate(iso);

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
