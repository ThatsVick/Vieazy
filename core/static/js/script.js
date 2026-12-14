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


});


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
