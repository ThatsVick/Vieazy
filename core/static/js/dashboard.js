/* =======================================================================================================
                                    Dashboard (dashboard.html)
   -------------------------------------------------------------------------------------------------------
   Uhrzeit & Begrüßung, Wetter (Open-Meteo, Stadt aus den Einstellungen) und wichtige Aufgaben aus dem Kanban.
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_dashboard");
    if (!page || !window.VZ) return; // Nur auf dem Dashboard ausführen

    const { $, el, iconEl, STORAGE } = window.VZ;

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

    updateClock();
    setInterval(updateClock, 1000);
    loadWeather(localStorage.getItem(STORAGE.city) || "Berlin");
    renderImportantTasks();
})();
