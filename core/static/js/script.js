document.addEventListener("DOMContentLoaded", function() {

    // --- 1. LIVE UHRZEIT, DATUM & BEGRÜSSUNG ---
    function updateClockAndGreeting() {
        const now = new Date();
        
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');

        const options = { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' };
        const dateString = now.toLocaleDateString('de-DE', options).replace(',', '');

        const clockEl = document.getElementById('clock');
        const dateEl = document.getElementById('date');
        const greetingEl = document.getElementById('greeting_text');

        if (clockEl) clockEl.innerText = `${hours}:${minutes}`;
        if (dateEl) dateEl.innerText = dateString;

        if (greetingEl) {
            const currentHour = now.getHours();
            let greeting = "Guten Tag";
            
            if (currentHour >= 5 && currentHour < 12) {
                greeting = "Guten Morgen";
            } else if (currentHour >= 12 && currentHour < 18) {
                greeting = "Guten Tag";
            } else if (currentHour >= 18 && currentHour < 23) {
                greeting = "Guten Abend";
            } else {
                greeting = "Gute Nacht";
            }
            
            greetingEl.innerText = greeting;
        }
    }

    updateClockAndGreeting();
    setInterval(updateClockAndGreeting, 1000);


    // --- 2. WETTER WIDGET ---
    async function fetchWeather(city) {
        const tempEl = document.getElementById('weather_temp');
        const cityEl = document.getElementById('weather_city');
        const iconEl = document.getElementById('weather_icon');

        if (!tempEl || !cityEl || !iconEl) return;

        try {
            const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=de&format=json`);
            const geoData = await geoRes.json();

            if (!geoData.results || geoData.results.length === 0) return;

            const { latitude, longitude, name } = geoData.results[0];

            const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
            const weatherData = await weatherRes.json();

            const temp = Math.round(weatherData.current_weather.temperature);
            const weatherCode = weatherData.current_weather.weathercode;

            tempEl.innerText = `${temp} °C`;
            cityEl.innerText = name;
            iconEl.innerText = getWeatherIcon(weatherCode);

        } catch (error) {
            console.error("Wetter-Fehler:", error);
            tempEl.innerText = "-- °C";
        }
    }

    function getWeatherIcon(code) {
        if (code === 0) return "☀️";
        if (code >= 1 && code <= 3) return "⛅";
        if (code >= 45 && code <= 48) return "🌫️";
        if (code >= 51 && code <= 67) return "🌧️";
        if (code >= 71 && code <= 77) return "❄️";
        if (code >= 95) return "⛈️";
        return "🌡️";
    }

    const currentCity = localStorage.getItem('user_city') || "Berlin";
    fetchWeather(currentCity);


    // --- 3. POPOVER STEUERUNG (LINKE SIDEBAR) ---
    function setupPopover(btnId, popoverId) {
        const btn = document.getElementById(btnId);
        const popover = document.getElementById(popoverId);

        if (!btn || !popover) return;

        btn.addEventListener("click", function(e) {
            e.stopPropagation();
            
            document.querySelectorAll('.wb_popover').forEach(p => {
                if (p !== popover) p.classList.remove('active');
            });

            popover.classList.toggle('active');
        });
    }

    setupPopover("stickyNoteBtn", "stickyColorPopover");
    setupPopover("shapesBtn", "shapesPopover");

    document.addEventListener("click", function(e) {
        if (!e.target.closest('.wb_popover_wrapper')) {
            document.querySelectorAll('.wb_popover').forEach(p => {
                p.classList.remove('active');
            });
        }
    });


    // --- 4. POPUP & SIDEBAR EVENT LISTENER (RECHTE SIDEBAR) ---
    document.addEventListener('click', function(event) {
        if (!event.target.closest('.wb_sidebar_item')) {
            document.querySelectorAll('.wb_tool_popup').forEach(popup => {
                popup.classList.add('wb_hidden');
            });
        }
    });

    const focusPreventSelectors = '.wb_icon_btn, .wb_popup_btn, .wb_color_square, .wb_color_reset_btn';
    document.querySelectorAll(focusPreventSelectors).forEach(button => {
        button.addEventListener('mousedown', function(event) {
            event.preventDefault();
        });
    });

    const wbDoc = document.querySelector('.wb_document');
    if (wbDoc) {
        wbDoc.addEventListener('click', function() {
            this.focus();
        });
    }
});


// --- 5. GLOBALE EDITOR HELFER-FUNKTIONEN ---
function togglePopup(popupId) {
    document.querySelectorAll('.wb_tool_popup').forEach(popup => {
        if (popup.id !== popupId) {
            popup.classList.add('wb_hidden');
        }
    });
    
    const targetPopup = document.getElementById(popupId);
    if (targetPopup) {
        targetPopup.classList.toggle('wb_hidden');
    }
}

function formatText(command, value = null) {
    // Führt den Befehl aus (justifyLeft, justifyCenter, justifyRight, justifyFull)
    document.execCommand(command, false, value);

    // Spezialfall für Linksbündig: Falls der Browser das Block-Element blockiert
    if (command === 'justifyLeft') {
        const selection = window.getSelection();
        if (selection.rangeCount > 0) {
            let parentEl = selection.getRangeAt(0).commonAncestorContainer;
            if (parentEl.nodeType === 3) parentEl = parentEl.parentNode; // Falls es ein Textknoten ist

            // Sucht das übergeordnete Element innerhalb des Dokuments
            const blockEl = parentEl.closest('p, div, h1, h2, h3, li');
            if (blockEl && blockEl.closest('.wb_document')) {
                blockEl.style.textAlign = 'left';
            }
        }
    }

    // Schließt die Tool-Popups der Sidebar
    document.querySelectorAll('.wb_tool_popup').forEach(popup => {
        popup.classList.add('wb_hidden');
    });
}

function applyHighlight(color) {
    document.execCommand('hiliteColor', false, color);
    document.execCommand('backColor', false, color);
    document.querySelectorAll('.wb_tool_popup').forEach(popup => {
        popup.classList.add('wb_hidden');
    });
}

function applyTextColor(color) {
    const targetColor = (color === 'inherit') ? '#ffffff' : color;
    document.execCommand('foreColor', false, targetColor);
    document.querySelectorAll('.wb_tool_popup').forEach(popup => {
        popup.classList.add('wb_hidden');
    });
}

















// LocalStorage Daten laden
let kanbanTasks = JSON.parse(localStorage.getItem('wb_kanban_tasks')) || [
    { id: '1', text: 'Aufgabe', status: 'todo' },
    { id: '2', text: 'Aufgabe', status: 'in_progress' },
    { id: '3', text: 'Aufgabe', status: 'important' }
];

document.addEventListener("DOMContentLoaded", function() {
    renderKanbanBoard();
});

// Render-Funktion
function renderKanbanBoard() {
    const containers = {
        todo: document.getElementById('cards_todo'),
        in_progress: document.getElementById('cards_in_progress'),
        important: document.getElementById('cards_important'),
        done: document.getElementById('cards_done')
    };

    // Container leeren vor dem Neu-Rendern
    Object.values(containers).forEach(c => { if (c) c.innerHTML = ''; });

    kanbanTasks.forEach(task => {
        const card = document.createElement('div');
        card.className = 'kanban_card';
        card.id = `task_${task.id}`;
        card.draggable = true;
        card.innerText = task.text;

        card.ondragstart = (e) => {
            e.dataTransfer.setData("text/plain", task.id);
        };

        if (containers[task.status]) {
            containers[task.status].appendChild(card);
        }
    });

    saveKanbanData();
}

// Drag & Drop Funktionen
function allowDrop(ev) {
    ev.preventDefault();
}

function drop(ev) {
    ev.preventDefault();
    const taskId = ev.dataTransfer.getData("text/plain");
    const targetCol = ev.currentTarget.closest('.kanban_column');
    if (!targetCol) return;

    const statusMap = {
        'col_todo': 'todo',
        'col_in_progress': 'in_progress',
        'col_important': 'important',
        'col_done': 'done'
    };

    const newStatus = statusMap[targetCol.id];

    // Wenn in "Fertig" verschoben -> automatisch löschen
    if (newStatus === 'done') {
        kanbanTasks = kanbanTasks.filter(t => t.id !== taskId);
    } else {
        const task = kanbanTasks.find(t => t.id === taskId);
        if (task) {
            task.status = newStatus;
        }
    }

    renderKanbanBoard();
}

// Daten speichern (speichert auch Wichtige extra für das Dashboard)
function saveKanbanData() {
    localStorage.setItem('wb_kanban_tasks', JSON.stringify(kanbanTasks));

    const importantTasks = kanbanTasks.filter(t => t.status === 'important');
    localStorage.setItem('wb_dashboard_important_tasks', JSON.stringify(importantTasks));
}

// Modal-Steuerung
function openAddTaskModal(event) {
    // Stoppt die Weiterleitung des Klicks zum document, damit es nicht sofort wieder schließt
    if (event) event.stopPropagation();

    const modal = document.getElementById('kanban_add_modal');
    const input = document.getElementById('kanban_task_input');
    if (modal && input) {
        input.value = '';
        modal.classList.remove('kanban_hidden_layer');
        input.focus();
    }
}

function closeAddTaskModal() {
    const modal = document.getElementById('kanban_add_modal');
    if (modal) modal.classList.add('kanban_hidden_layer');
}

function confirmAddTask() {
    const input = document.getElementById('kanban_task_input');
    if (!input || !input.value.trim()) return;

    const newTask = {
        id: Date.now().toString(),
        text: input.value.trim(),
        status: 'todo'
    };

    kanbanTasks.push(newTask);
    renderKanbanBoard();
    closeAddTaskModal();
}

// Schließt das Modal zuverlässig beim Klick außerhalb
document.addEventListener('click', function(event) {
    const modal = document.getElementById('kanban_add_modal');
    
    // Prüfen, ob das Modal existiert und geöffnet ist
    if (modal && !modal.classList.contains('kanban_hidden_layer')) {
        // Falls der Klick außerhalb des Modal-Containers liegt
        if (!modal.contains(event.target)) {
            closeAddTaskModal();
        }
    }
});

















let customFoldersList = JSON.parse(localStorage.getItem('fo_custom_folders')) || [];
let savedNotesList = JSON.parse(localStorage.getItem('fo_saved_notes')) || [
    { id: 1, date: "2026-10-16", year: "2026", month: "Oktober", theme: "Projekt Whiteboard", tags: ["CSS", "JS"], folder: "Archiv", thumbnail: "" }
];

let folderNavigationPath = []; 

document.addEventListener("DOMContentLoaded", function() {
    renderSidebarFolders();
});

// Render der Ordner-Sidebar (Links)
function renderSidebarFolders() {
    const grid = document.getElementById('fo_main_folder_grid');
    if (!grid) return;

    grid.querySelectorAll('.fo_custom_type').forEach(el => el.remove());

    customFoldersList.forEach(folderName => {
        const card = document.createElement('div');
        card.className = 'fo_card_item fo_custom_type';
        card.innerHTML = `
            <div class="fo_card_icon"><i class="fas fa-folder"></i></div>
            <div class="fo_card_title">${folderName}</div>
            <button class="fo_folder_delete_btn" onclick="deleteCustomFolder(event, '${folderName}')"><i class="fas fa-times"></i></button>
        `;
        card.onclick = () => openCustomFolderNotes(folderName);
        grid.appendChild(card);
    });
}

// ARCHIV: Ebene 1 -> Jahre anzeigen
function openArchiveYears() {
    folderNavigationPath = ["Archiv"];
    updateFolderNavbarUI();
    showRightView('fo_archive_years_container');

    const yearsContainer = document.getElementById('fo_archive_years_container');
    if (!yearsContainer) return;

    yearsContainer.innerHTML = "";

    const archiveNotes = savedNotesList.filter(n => n.folder === "Archiv" || !n.folder);
    const years = [...new Set(archiveNotes.map(n => n.year))];

    if (years.length === 0) {
        yearsContainer.innerHTML = "<p style='color:#888;'>Keine Archiv-Einträge vorhanden.</p>";
        return;
    }

    years.forEach(year => {
        const row = document.createElement('div');
        createRowElement(row, `Jahr: ${year}`, () => openArchiveMonths(year));
        yearsContainer.appendChild(row);
    });
}

// ARCHIV: Ebene 2 -> Monate anzeigen
function openArchiveMonths(year) {
    folderNavigationPath = ["Archiv", year];
    updateFolderNavbarUI();
    showRightView('fo_archive_months_container');

    const monthsContainer = document.getElementById('fo_archive_months_container');
    if (!monthsContainer) return;

    monthsContainer.innerHTML = "";

    const yearNotes = savedNotesList.filter(n => (n.folder === "Archiv" || !n.folder) && n.year === year);
    const months = [...new Set(yearNotes.map(n => n.month))];

    months.forEach(month => {
        const row = document.createElement('div');
        createRowElement(row, `Monat: ${month}`, () => openArchiveNotes(year, month));
        monthsContainer.appendChild(row);
    });
}

// ARCHIV: Ebene 3 -> Notizen anzeigen
function openArchiveNotes(year, month) {
    folderNavigationPath = ["Archiv", year, month];
    updateFolderNavbarUI();
    showRightView('fo_notes_container');

    const notesContainer = document.getElementById('fo_notes_container');
    if (!notesContainer) return;

    const notes = savedNotesList.filter(n => (n.folder === "Archiv" || !n.folder) && n.year === year && n.month === month);
    renderNotesList(notes, notesContainer);
}

// EIGENER ORDNER -> Notizen direkt anzeigen
function openCustomFolderNotes(folderName) {
    folderNavigationPath = [folderName];
    updateFolderNavbarUI();
    showRightView('fo_notes_container');

    const notesContainer = document.getElementById('fo_notes_container');
    if (!notesContainer) return;

    const folderNotes = savedNotesList.filter(n => n.folder === folderName);
    renderNotesList(folderNotes, notesContainer);
}

// ZURÜCK-BUTTON LOGIK
function goOneFolderLevelUp(event) {
    if (event) event.stopPropagation();

    if (folderNavigationPath.length > 1) {
        folderNavigationPath.pop();
        const currentContext = folderNavigationPath[0];
        
        if (currentContext === "Archiv") {
            if (folderNavigationPath.length === 1) openArchiveYears();
            else if (folderNavigationPath.length === 2) openArchiveMonths(folderNavigationPath[1]);
        }
    } else {
        folderNavigationPath = [];
        updateFolderNavbarUI();
        showRightView('fo_default_message');
    }
}

// HELFER
function createRowElement(element, title, clickHandler) {
    element.className = 'fo_list_row';
    element.innerHTML = `<span><strong>${title}</strong></span><i class="fas fa-chevron-right"></i>`;
    element.onclick = clickHandler;
}

function renderNotesList(notesArray, container) {
    container.innerHTML = "";
    if (notesArray.length === 0) {
        container.innerHTML = "<p style='color:#888;'>Dieser Ordner enthält keine Notizen.</p>";
        return;
    }

    notesArray.forEach(note => {
        const row = document.createElement('div');
        row.className = 'fo_list_row';
        row.innerHTML = `
            <div>
                <strong>${note.date}</strong> | ${note.theme} <small style="color:#aaa;">(${note.tags ? note.tags.join(', ') : ''})</small>
            </div>
            <div class="fo_note_actions">
                <button class="fo_note_action_btn" onclick="openPreviewModal('${note.thumbnail}')" title="Thumbnail"><i class="fas fa-image"></i></button>
                <button class="fo_note_action_btn" onclick="editNoteAction(${note.id})" title="Bearbeiten"><i class="fas fa-edit"></i></button>
                <button class="fo_note_action_btn" onclick="shareNoteAction(${note.id})" title="Teilen"><i class="fas fa-share-alt"></i></button>
                <button class="fo_note_action_btn" onclick="downloadNoteAction(${note.id})" title="Download"><i class="fas fa-download"></i></button>
                <button class="fo_note_action_btn" onclick="deleteNoteAction(${note.id})" title="Löschen"><i class="fas fa-trash"></i></button>
            </div>
        `;
        container.appendChild(row);
    });
}

function showRightView(activeId) {
    const ids = ['fo_default_message', 'fo_archive_years_container', 'fo_archive_months_container', 'fo_notes_container'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (id === activeId) el.classList.remove('fo_hidden_layer');
            else el.classList.add('fo_hidden_layer');
        }
    });
}

function updateFolderNavbarUI() {
    const backBtn = document.getElementById('fo_global_back_btn');
    const titleEl = document.getElementById('fo_current_folder_title');

    if (folderNavigationPath.length === 0) {
        backBtn?.classList.add('fo_hidden_layer');
        titleEl?.classList.add('fo_hidden_layer');
    } else {
        backBtn?.classList.remove('fo_hidden_layer');
        titleEl?.classList.remove('fo_hidden_layer');
        if (titleEl) titleEl.innerText = folderNavigationPath.join(' / ');
    }
}

// MODALS & EVENT HANDLING
function openFolderModal(event) {
    if (event) event.stopPropagation();
    const modal = document.getElementById('fo_folder_input_modal');
    const input = document.getElementById('fo_new_folder_input');
    if (modal && input) {
        input.value = "";
        modal.classList.remove('fo_hidden_layer');
        input.focus();
    }
}

function closeFolderModal() {
    document.getElementById('fo_folder_input_modal')?.classList.add('fo_hidden_layer');
}

function confirmAddNewFolder() {
    const input = document.getElementById('fo_new_folder_input');
    if (!input || !input.value.trim()) return;

    const folderName = input.value.trim();
    if (customFoldersList.includes(folderName) || folderName.toLowerCase() === "archiv") {
        alert("Ein Ordner mit diesem Namen existiert bereits!");
        return;
    }

    customFoldersList.push(folderName);
    localStorage.setItem('fo_custom_folders', JSON.stringify(customFoldersList));
    renderSidebarFolders();
    closeFolderModal();
}

function deleteCustomFolder(event, folderName) {
    if (event) event.stopPropagation();
    if (confirm(`Ordner "${folderName}" wirklich löschen?`)) {
        customFoldersList = customFoldersList.filter(f => f !== folderName);
        localStorage.setItem('fo_custom_folders', JSON.stringify(customFoldersList));
        renderSidebarFolders();
        
        if (folderNavigationPath[0] === folderName) {
            folderNavigationPath = [];
            updateFolderNavbarUI();
            showRightView('fo_default_message');
        }
    }
}

// Klick außerhalb Schließen
document.addEventListener('click', function(event) {
    const folderModal = document.getElementById('fo_folder_input_modal');
    if (folderModal && !folderModal.classList.contains('fo_hidden_layer')) {
        if (!folderModal.contains(event.target)) {
            closeFolderModal();
        }
    }
});

// DUMMY ACTIONS
function openPreviewModal(imgUrl) { alert("Thumbnail Vorschau"); }
function closePreviewModal() { document.getElementById('fo_preview_modal')?.classList.add('fo_hidden_layer'); }
function editNoteAction(id) { window.location.href = "index.html"; }
function shareNoteAction(id) { alert("Notiz teilen"); }
function downloadNoteAction(id) { alert("Notiz herunterladen (PDF/Bild)"); }
function deleteNoteAction(id) {
    if (confirm("Notiz löschen?")) {
        savedNotesList = savedNotesList.filter(n => n.id !== id);
        localStorage.setItem('fo_saved_notes', JSON.stringify(savedNotesList));
        goOneFolderLevelUp();
    }
}
function handleFolderSearch() { /* Suchlogik */ }