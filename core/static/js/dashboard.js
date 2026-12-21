/* =======================================================================================================
                                    Dashboard (dashboard.html)
   -------------------------------------------------------------------------------------------------------
   Frei anpassbares Widget-Raster: "Dashboard anpassen" -> Widgets verschieben, skalieren, entfernen, hinzufügen.
   Raster: 12 Spalten, feste Zeilenhöhe. Layout im Profil auf dem Server (VZ.data.profil.dashboard_layout):
   [{ id, x, y, w, h }] – null bedeutet Standard-Anordnung. Wetter-Stadt ebenfalls aus dem Profil.
   Widgets: Uhrzeit, Begrüßung, Wetter (Open-Meteo), wichtige Aufgaben, Updates, nächste Termine,
            letzte Notizen, Schnellnotiz, Kanban-Überblick, Deine Bilanz (Statistik).
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_dashboard");
    if (!page || !window.VZ) return; // Nur auf dem Dashboard ausführen

    const { $, el, iconEl, STORAGE, openModal, closeModal, openConfirm, showToast } = window.VZ;

    // =====================================================================================================
    //                                      Uhrzeit, Datum & Begrüßung
    // =====================================================================================================

    function greetingFor(hour) {
        if (hour >= 5 && hour < 12) return "Guten Morgen";
        if (hour >= 12 && hour < 18) return "Guten Tag";
        if (hour >= 18 && hour < 23) return "Guten Abend";
        return "Gute Nacht";
    }

    function updateClock() {
        const now = new Date();
        $("clock_dashboard").textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        $("date_dashboard").textContent = now
            .toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })
            .replace(",", "");
        $("greeting_dashboard").textContent = greetingFor(now.getHours());
    }

    // =====================================================================================================
    //                                      Wetter
    // =====================================================================================================

    function weatherIcon(code) {
        if (code === 0) return "☀️";
        if (code >= 1 && code <= 3) return "⛅";
        if (code >= 45 && code <= 48) return "🌫️";
        if (code >= 51 && code <= 67) return "🌧️";
        if (code >= 71 && code <= 77) return "❄️";
        if (code >= 80 && code <= 82) return "🌦️";
        if (code >= 95) return "⛈️";
        return "🌡️";
    }

    async function loadWeather(city) {
        $("weather_city_dashboard").textContent = city;
        try {
            const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=de&format=json`);
            const geo = await geoRes.json();
            if (!geo.results || !geo.results.length) {
                $("weather_temp_dashboard").textContent = "-- °C";
                return;
            }
            const { latitude, longitude, name } = geo.results[0];
            const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
            const data = await res.json();
            $("weather_temp_dashboard").textContent = `${Math.round(data.current_weather.temperature)} °C`;
            $("weather_city_dashboard").textContent = name;
            $("weather_icon_dashboard").textContent = weatherIcon(data.current_weather.weathercode);
        } catch (error) {
            console.error("Wetter-Fehler:", error);
            $("weather_temp_dashboard").textContent = "-- °C";
        }
    }

    // =====================================================================================================
    //                                      Wichtige Aufgaben
    // =====================================================================================================

    function renderImportantTasks() {
        const list = $("tasks_dashboard");
        list.innerHTML = "";
        const important = window.VZ.tasks ? window.VZ.tasks.loadTasks().filter(t => t.column === "important") : [];

        if (!important.length) {
            list.appendChild(el("li", "tasks_empty_dashboard", "Keine wichtigen Aufgaben – alles im Griff."));
            return;
        }
        important.forEach(task => {
            const item = el("li", "task_dashboard");
            item.append(iconEl("fas fa-circle-exclamation"), el("span", "", task.text));
            list.appendChild(item);
        });
    }

    // =====================================================================================================
    //                                      Nächste Termine / Letzte Notizen / Kanban / Schnellnotiz
    // =====================================================================================================

    const shortDate = (iso) => iso.split("-").reverse().slice(0, 2).join(".") + ".";

    function emptyItem(list, text) {
        list.appendChild(el("li", "tasks_empty_dashboard", text));
    }

    // Nur Ereignisse (Aufgaben stehen im Kanban). Klick -> Kalender am Tag des Ereignisses, Stift -> bearbeiten.
    function renderEvents() {
        const list = $("events_dashboard");
        list.innerHTML = "";
        if (!window.VZ.tasks) return;
        const today = window.VZ.tasks.toIso(new Date());
        const upcoming = window.VZ.tasks.loadEntries()
            .filter(e => e.type === "event" && (e.dateEnd || e.date) >= today)
            .sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")))
            .slice(0, 6);
        if (!upcoming.length) return emptyItem(list, "Keine Ereignisse geplant.");
        upcoming.forEach(entry => {
            const item = el("li", "item_dashboard item_edit_row_dashboard" + (entry.important ? " item_important_dashboard" : ""));
            const link = el("a", "item_link_dashboard");
            link.href = `${page.dataset.kalenderUrl}?eintrag=${encodeURIComponent(entry.id)}`;
            link.title = "Im Kalender öffnen";
            // Mehrtägig: "15.12. – 18.12." (bzw. "bis 18.12.", wenn es schon läuft)
            const multiDay = entry.dateEnd && entry.dateEnd !== entry.date;
            let when = entry.date < today ? (multiDay ? "bis " + shortDate(entry.dateEnd) : "läuft") : shortDate(entry.date);
            if (multiDay && entry.date >= today) when += " – " + shortDate(entry.dateEnd);
            const time = entry.allDay || !entry.start || multiDay ? "" : " " + entry.start;
            link.append(
                iconEl("fas fa-calendar-day"),
                el("span", "item_date_dashboard", when + time),
                el("span", "item_text_dashboard", entry.title));
            if (entry.important) link.appendChild(iconEl("fas fa-circle-exclamation item_flag_dashboard"));

            const edit = el("button", "icon_btn_base icon_btn_small_base");
            edit.type = "button";
            edit.title = "Ereignis bearbeiten";
            edit.setAttribute("aria-label", "Ereignis bearbeiten");
            edit.appendChild(iconEl("fas fa-pen"));
            edit.addEventListener("click", () => window.VZ.tasks.openEntryModal(entry, { onSaved: renderData, onDeleted: renderData }));

            item.append(link, edit);
            list.appendChild(item);
        });
    }

    function renderNotes() {
        const list = $("notes_dashboard");
        list.innerHTML = "";
        const notes = window.VZ.store ? [...window.VZ.store.notes].sort(window.VZ.bySavedDesc).slice(0, 5) : [];
        if (!notes.length) return emptyItem(list, "Noch keine Notizen gespeichert.");
        notes.forEach(note => {
            const item = el("li", "item_dashboard");
            const link = el("a", "item_link_dashboard");
            link.href = window.VZ.noteUrl(note);
            link.append(iconEl(note.art === "infinity" ? "fas fa-infinity" : "fas fa-file-lines"), el("span", "item_date_dashboard", window.VZ.formatDate(note.date)),
                        el("span", "item_text_dashboard", note.theme || "Ohne Thema"));
            item.appendChild(link);
            list.appendChild(item);
        });
    }

    function renderKanban() {
        const box = $("kanban_dashboard");
        box.innerHTML = "";
        if (!window.VZ.tasks) return;
        const cards = window.VZ.tasks.loadTasks();
        window.VZ.tasks.loadColumns().forEach(column => {
            const stat = el("div", `stat_dashboard stat_${column.id}_dashboard`);
            stat.append(el("span", "stat_count_dashboard", String(cards.filter(c => c.column === column.id).length)),
                        el("span", "stat_label_dashboard", column.title));
            box.appendChild(stat);
        });
    }

    // Deine Bilanz: Notizen, Schnellnotizen, erledigte Aufgaben, Ereignisse, belegter Speicher.
    // Erledigt = Karten in "Fertig" + Aufgaben, die schon über "Fertig – ablegen zum Löschen" gelöscht wurden
    // (Zähler im Profil, siehe kanban.js). Speicher + Schnellnotizen rechnet der Server beim Seitenaufruf aus.
    function renderStats() {
        const box = $("stats_dashboard");
        box.innerHTML = "";
        const data = window.VZ.data || {};
        const stats = data.statistik || { speicher: 0, schnellnotizen: 0 };
        const tasks = window.VZ.tasks;
        const doneCards = tasks ? tasks.loadTasks().filter(c => c.column === tasks.DONE).length : 0;
        const events = tasks ? tasks.loadEntries().filter(e => e.type === "event").length : 0;
        const mb = (stats.speicher / (1024 * 1024)).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        [
            ["fas fa-file-lines",   window.VZ.store ? window.VZ.store.notes.length : 0, "Notizen gespeichert", ""],
            ["fas fa-note-sticky",  stats.schnellnotizen, "Schnellnotizen", ""],
            ["fas fa-circle-check", doneCards + ((data.profil && data.profil.aufgaben_erledigt) || 0), "Aufgaben erledigt", "stat_done_dashboard"],
            ["fas fa-calendar-day", events, "Ereignisse", ""],
            ["fas fa-hard-drive",   mb + " MB", "Speicher belegt", "stat_storage_dashboard"],
        ].forEach(([icon, value, label, extra]) => {
            const stat = el("div", "stat_dashboard" + (extra ? " " + extra : ""));
            stat.append(iconEl(icon + " stat_icon_dashboard"), el("span", "stat_count_dashboard", String(value)),
                        el("span", "stat_label_dashboard", label));
            box.appendChild(stat);
        });
    }

    // Schnellnotiz: Text liegt pro Benutzer auf dem Server (Entwurf), "Als Notiz speichern" legt ihn
    // im festen Ordner "Schnellnotizen" ab. Gespeichert wird automatisch kurz nach dem Tippen.
    const quickNote = $("quicknote_dashboard");
    const quickSave = $("quick_save_dashboard");
    const quickUrl = page.dataset.quickUrl;
    const draftUrl = quickUrl + "entwurf/";
    let quickTimer = null;

    function setQuickStatus(text, warn = false) {
        $("quick_status_dashboard").textContent = text;
        $("quick_status_dashboard").classList.toggle("quick_warn_dashboard", warn);
    }

    function updateQuickButton() { quickSave.disabled = quickNote.disabled || !quickNote.value.trim(); }

    async function loadQuickNote() {
        try {
            const data = await window.VZ.api(quickUrl);
            let text = data.entwurf || "";
            // Einmalige Übernahme aus der Zeit, als die Schnellnotiz nur im Browser lag
            const local = localStorage.getItem(STORAGE.quickNote);
            if (!text && local) {
                await window.VZ.api(draftUrl, { method: "POST", body: { text: local } });
                text = local;
            }
            localStorage.removeItem(STORAGE.quickNote);
            quickNote.value = text;
            quickNote.disabled = false;
            setQuickStatus("Wird automatisch gespeichert");
        } catch (error) {
            setQuickStatus("Server nicht erreichbar – bitte Seite neu laden", true);
        }
        updateQuickButton();
    }

    async function saveQuickDraft() {
        clearTimeout(quickTimer);
        quickTimer = null;
        try {
            await window.VZ.api(draftUrl, { method: "POST", body: { text: quickNote.value } });
            setQuickStatus("Gespeichert");
        } catch (error) {
            setQuickStatus("Nicht gespeichert – " + error.message, true);
        }
    }

    async function storeQuickNote() {
        const text = quickNote.value.trim();
        if (!text) return;
        clearTimeout(quickTimer);
        quickTimer = null;
        quickSave.disabled = true;
        try {
            await window.VZ.api(quickUrl, { method: "POST", body: { text } });
            quickNote.value = "";
            setQuickStatus("Abgelegt im Ordner „Schnellnotizen“");
            showToast("Schnellnotiz im Ordner „Schnellnotizen“ abgelegt.", "success");
        } catch (error) {
            showToast("Nicht gespeichert: " + error.message, "error");
        }
        updateQuickButton();
    }

    quickNote.addEventListener("input", () => {
        setQuickStatus("Speichert …");
        updateQuickButton();
        clearTimeout(quickTimer);
        quickTimer = setTimeout(saveQuickDraft, 700);
    });
    quickSave.addEventListener("click", storeQuickNote);

    // Beim Verlassen der Seite noch nicht gesicherten Text sofort schicken
    window.addEventListener("pagehide", () => {
        if (!quickTimer) return;
        const form = new FormData();
        form.append("text", quickNote.value);
        form.append("csrfmiddlewaretoken", window.VZ.csrfToken());
        navigator.sendBeacon(draftUrl, form);
    });

    // Knopf "Neue geteilte Datei" neben "Dashboard anpassen" (Freunde haben Notizen geschickt, noch nicht angesehen)
    function renderShared() {
        const count = ((window.VZ.data && window.VZ.data.geteilt) || []).filter(g => g.neu).length;
        $("shared_btn_dashboard").classList.toggle("hidden_base", !count);
        $("shared_text_dashboard").textContent = count === 1 ? "Neue geteilte Datei" : `${count} neue geteilte Dateien`;
    }

    function renderData() {
        renderShared();
        renderImportantTasks();
        renderEvents();
        renderNotes();
        renderKanban();
        renderStats();
    }

    // =====================================================================================================
    //                                      Widget-Raster: Layout
    // =====================================================================================================

    const COLS = 12;
    const grid = $("grid_dashboard");

    // Verfügbare Widgets: Titel/Icon für "Hinzufügen", Mindestgröße und Standardgröße (in Rasterzellen)
    const WIDGETS = {
        clock:     { title: "Uhrzeit & Datum",       icon: "fas fa-clock",              min: [2, 2], size: [3, 2] },
        greeting:  { title: "Begrüßung",             icon: "fas fa-hand",               min: [3, 2], size: [6, 2] },
        weather:   { title: "Wetter",                icon: "fas fa-cloud-sun",          min: [2, 2], size: [3, 2] },
        tasks:     { title: "Wichtige Aufgaben",     icon: "fas fa-circle-exclamation", min: [3, 3], size: [6, 5] },
        updates:   { title: "Updates & Neuigkeiten", icon: "fas fa-bullhorn",           min: [3, 3], size: [6, 5] },
        events:    { title: "Nächste Termine",       icon: "fas fa-calendar-days",      min: [3, 3], size: [4, 5] },
        notes:     { title: "Letzte Notizen",        icon: "fas fa-note-sticky",        min: [3, 3], size: [4, 5] },
        quicknote: { title: "Schnellnotiz",          icon: "fas fa-pen",                min: [3, 4], size: [4, 5] },
        kanban:    { title: "Kanban-Überblick",      icon: "fas fa-table-columns",      min: [3, 3], size: [4, 3] },
        stats:     { title: "Deine Bilanz",          icon: "fas fa-chart-simple",       min: [3, 3], size: [6, 3] },
    };

    const DEFAULT_LAYOUT = [
        { id: "clock",    x: 0, y: 0, w: 3, h: 2 },
        { id: "greeting", x: 3, y: 0, w: 6, h: 2 },
        { id: "weather",  x: 9, y: 0, w: 3, h: 2 },
        { id: "tasks",    x: 0, y: 2, w: 6, h: 5 },
        { id: "updates",  x: 6, y: 2, w: 6, h: 5 },
    ];

    const nodes = {};
    grid.querySelectorAll("[data-widget]").forEach(node => { nodes[node.dataset.widget] = node; });

    const copy = (list) => list.map(item => ({ ...item }));

    // Gespeichertes Layout prüfen: unbekannte/doppelte Widgets raus, Größen in gültige Grenzen bringen
    function sanitize(list) {
        const seen = new Set();
        const result = [];
        (Array.isArray(list) ? list : []).forEach(raw => {
            const def = WIDGETS[raw && raw.id];
            if (!def || seen.has(raw.id) || !nodes[raw.id]) return;
            seen.add(raw.id);
            const w = Math.min(COLS, Math.max(def.min[0], Math.round(raw.w) || def.size[0]));
            const h = Math.max(def.min[1], Math.round(raw.h) || def.size[1]);
            const x = Math.min(COLS - w, Math.max(0, Math.round(raw.x) || 0));
            const y = Math.max(0, Math.round(raw.y) || 0);
            result.push({ id: raw.id, x, y, w, h });
        });
        return result;
    }

    const profil = (window.VZ.data && window.VZ.data.profil) || {};
    const savedLayout = profil.dashboard_layout;
    let layout = Array.isArray(savedLayout) ? sanitize(savedLayout) : copy(DEFAULT_LAYOUT);

    const collides = (a, b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

    // Überlappende Widgets nach unten schieben (rekursiv), ausgehend vom gerade bewegten Widget
    function pushDown(list, item) {
        list.forEach(other => {
            if (collides(item, other)) {
                other.y = item.y + item.h;
                pushDown(list, other);
            }
        });
    }

    // Alles so weit wie möglich nach oben rücken – keine Lücken im Raster
    function compact(list, moved) {
        const order = [...list].sort((a, b) => a.y - b.y || (a === moved ? -1 : b === moved ? 1 : a.x - b.x));
        const placed = [];
        order.forEach(item => {
            while (item.y > 0 && !placed.some(p => collides({ ...item, y: item.y - 1 }, p))) item.y--;
            while (placed.some(p => collides(item, p))) item.y++;
            placed.push(item);
        });
    }

    function settle(list, moved) {
        if (moved) pushDown(list, moved);
        compact(list, moved);
    }

    function applyLayout() {
        Object.entries(nodes).forEach(([id, node]) => {
            const item = layout.find(l => l.id === id);
            node.classList.toggle("hidden_base", !item);
            if (!item) return;
            node.style.gridColumn = `${item.x + 1} / span ${item.w}`;
            node.style.gridRow = `${item.y + 1} / span ${item.h}`;
        });
        const rows = layout.reduce((max, l) => Math.max(max, l.y + l.h), 0);
        grid.classList.toggle("grid_empty_dashboard", !rows);
    }

    // Kurz nach der letzten Änderung ans Profil schicken (beim Verlassen der Seite sofort per Beacon)
    let layoutTimer = null;

    function sendLayout() {
        clearTimeout(layoutTimer);
        layoutTimer = null;
        window.VZ.api(window.VZ.urls.profil, { method: "POST", body: { dashboard_layout: layout } })
            .catch(error => showToast("Anordnung nicht gespeichert: " + error.message, "error"));
    }

    function saveLayout() {
        clearTimeout(layoutTimer);
        layoutTimer = setTimeout(sendLayout, 500);
    }

    window.addEventListener("pagehide", () => {
        if (!layoutTimer) return;
        clearTimeout(layoutTimer);
        layoutTimer = null;
        window.VZ.beacon(window.VZ.urls.profil, { dashboard_layout: layout });
    });

    // =====================================================================================================
    //                                      Bearbeiten: verschieben, skalieren, entfernen
    // =====================================================================================================

    let editing = false;

    // Rasterzelle unter dem Mauszeiger
    function cellAt(e) {
        const rect = grid.getBoundingClientRect();
        const style = getComputedStyle(grid);
        const gap = parseFloat(style.columnGap) || 0;
        const rowH = parseFloat(style.gridAutoRows) || 60;
        const colW = (rect.width - gap * (COLS - 1)) / COLS;
        return {
            x: Math.floor((e.clientX - rect.left + gap / 2) / (colW + gap)),
            y: Math.floor((e.clientY - rect.top + gap / 2) / (rowH + gap)),
        };
    }

    function startInteraction(e, id, mode) {
        if (!editing || e.button !== 0) return;
        e.preventDefault();
        const startLayout = copy(layout);
        const start = startLayout.find(l => l.id === id);
        const startCell = cellAt(e);
        const def = WIDGETS[id];
        let lastKey = "";
        nodes[id].classList.add("widget_active_dashboard");

        const move = (ev) => {
            const cell = cellAt(ev);
            const next = copy(startLayout);
            const item = next.find(l => l.id === id);
            if (mode === "move") {
                item.x = Math.min(COLS - item.w, Math.max(0, start.x + cell.x - startCell.x));
                item.y = Math.max(0, start.y + cell.y - startCell.y);
            } else {
                item.w = Math.min(COLS - item.x, Math.max(def.min[0], start.w + cell.x - startCell.x));
                item.h = Math.max(def.min[1], start.h + cell.y - startCell.y);
            }
            const key = `${item.x},${item.y},${item.w},${item.h}`;
            if (key === lastKey) return;
            lastKey = key;
            settle(next, item);
            layout = next;
            applyLayout();
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            nodes[id].classList.remove("widget_active_dashboard");
            saveLayout();
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }

    function removeWidget(id) {
        layout = layout.filter(l => l.id !== id);
        settle(layout);
        applyLayout();
        saveLayout();
        showToast(`„${WIDGETS[id].title}“ entfernt – über „Widget hinzufügen“ wieder holbar.`, "info");
    }

    // Steuerelemente in jedes Widget (nur im Bearbeiten-Modus sichtbar)
    Object.entries(nodes).forEach(([id, node]) => {
        const remove = el("button", "remove_dashboard");
        remove.type = "button";
        remove.title = "Widget entfernen";
        remove.setAttribute("aria-label", "Widget entfernen");
        remove.appendChild(iconEl("fas fa-xmark"));
        remove.addEventListener("pointerdown", (e) => e.stopPropagation());
        remove.addEventListener("click", () => removeWidget(id));

        const resize = el("span", "resize_dashboard");
        resize.title = "Größe ändern";
        resize.appendChild(iconEl("fas fa-up-right-and-down-left-from-center"));
        resize.addEventListener("pointerdown", (e) => { e.stopPropagation(); startInteraction(e, id, "resize"); });

        node.append(remove, resize);
        node.addEventListener("pointerdown", (e) => startInteraction(e, id, "move"));
    });

    function setEditing(on) {
        editing = on;
        page.classList.toggle("edit_mode_dashboard", on);
        ["add_btn_dashboard", "reset_btn_dashboard", "edit_hint_dashboard"].forEach(id => $(id).classList.toggle("hidden_base", !on));
        $("edit_btn_dashboard").classList.toggle("button_active_base", on);
        $("edit_btn_dashboard").innerHTML = "";
        $("edit_btn_dashboard").append(iconEl(on ? "fas fa-check" : "fas fa-table-cells-large"),
                                       document.createTextNode(on ? "  Fertig" : "  Dashboard anpassen"));
    }

    // ---------------------------------------------------------------- Widget hinzufügen
    function openAddModal() {
        const list = $("add_list_dashboard");
        list.innerHTML = "";
        const free = Object.entries(WIDGETS).filter(([id]) => !layout.some(l => l.id === id));
        if (!free.length) list.appendChild(el("p", "modal_text_base", "Alle Widgets sind schon auf dem Dashboard."));
        free.forEach(([id, def]) => {
            const btn = el("button", "add_item_dashboard");
            btn.type = "button";
            btn.append(iconEl(def.icon), el("span", "", def.title));
            btn.addEventListener("click", () => addWidget(id));
            list.appendChild(btn);
        });
        openModal("add_modal_dashboard");
    }

    function addWidget(id) {
        const def = WIDGETS[id];
        const bottom = layout.reduce((max, l) => Math.max(max, l.y + l.h), 0);
        layout.push({ id, x: 0, y: bottom, w: def.size[0], h: def.size[1] });
        settle(layout);
        applyLayout();
        saveLayout();
        closeModal("add_modal_dashboard");
        nodes[id].scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    $("edit_btn_dashboard").addEventListener("click", () => setEditing(!editing));
    $("add_btn_dashboard").addEventListener("click", openAddModal);
    $("reset_btn_dashboard").addEventListener("click", () => {
        openConfirm("Dashboard zurücksetzen?", "Alle Widgets kommen wieder an ihren ursprünglichen Platz.", "Zurücksetzen", () => {
            layout = copy(DEFAULT_LAYOUT);
            applyLayout();
            saveLayout();
        });
    });

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    settle(layout);
    applyLayout();
    updateClock();
    setInterval(updateClock, 1000);
    loadWeather(profil.stadt || "Berlin");
    renderData();
    loadQuickNote();
    if (window.VZ.tasks) window.VZ.tasks.onExternalChange(renderData);
})();
