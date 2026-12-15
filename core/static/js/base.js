/* =======================================================================================================
                        Gemeinsame UI-Bausteine (Modals, Bestätigung, Toast, Speicher, DOM-Helfer)
   -------------------------------------------------------------------------------------------------------
   Wird in base.html auf jeder Seite geladen und stellt window.VZ bereit.
   Benötigt das Partial templates/partials/modals_base.html (ist in base.html eingebunden).
   Weitere Module (notizen_base.js, aufgaben_base.js) ergänzen window.VZ.
======================================================================================================= */

(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);

    // Alle localStorage-Schlüssel an einer Stelle (bis das Backend steht)
    const STORAGE = {
        notes: "fo_saved_notes",            // Notizen (Noteboard -> Ordner/Kalender)
        folders: "fo_custom_folders",       // Eigene Ordner
        entries: "ka_entries",              // Kalender-Einträge (Aufgaben & Ereignisse)
        kanbanTasks: "kanban_tasks",        // Kanban-Karten
        kanbanColumns: "kanban_columns",    // Kanban-Spalten (feste + eigene)
        noteDraft: "noteboard_draft",       // Automatisch gesicherter Noteboard-Entwurf
        spellLang: "noteboard_spell",       // Rechtschreibprüfung im Noteboard: "de" | "en" | "off"
        city: "user_city",                  // Stadt für das Wetter im Dashboard
        dashboardLayout: "dashboard_layout", // Widget-Anordnung im Dashboard: [{ id, x, y, w, h }]
        quickNote: "dashboard_quicknote",   // Nur noch zur Übernahme: Schnellnotiz liegt jetzt auf dem Server
        friends: "es_friends",
        requests: "es_requests",
        avatar: "es_avatar",
        aboCancelled: "es_abo_cancelled",
    };

    // JSON aus dem localStorage lesen (bei Fehlern den Standardwert)
    function loadJson(key, fallback) {
        const stored = localStorage.getItem(key);
        if (stored === null) return fallback;
        try { return JSON.parse(stored); } catch { return fallback; }
    }

    // JSON speichern; gibt false zurück, wenn der Speicher voll ist
    function saveJson(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            return false;
        }
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function iconEl(classes) {
        const i = document.createElement("i");
        i.className = classes;
        return i;
    }

    // ---------------------------------------------------------------- Toast
    let toastTimer = null;
    function showToast(message, type = "info") {
        const toast = $("toast_base");
        if (!toast) return;
        toast.textContent = message;
        toast.className = `toast_base toast_show_base toast_${type}_base`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.className = "toast_base"; }, 2800);
    }

    // ---------------------------------------------------------------- Modals
    function openModal(id) {
        const modal = $(id);
        modal.classList.remove("hidden_base");
        const focusTarget = modal.querySelector("input:not([readonly]):not([type=checkbox]):not([type=date]):not([type=time]):not([type=file])")
            || modal.querySelector("button:not(.modal_close_base)");
        if (focusTarget) setTimeout(() => focusTarget.focus(), 50);
    }

    function closeModal(modal) {
        (typeof modal === "string" ? $(modal) : modal).classList.add("hidden_base");
    }

    // Schließen: Buttons mit data-close-modal, Klick auf den Hintergrund, Escape-Taste
    document.addEventListener("click", (e) => {
        const closer = e.target.closest("[data-close-modal]");
        if (closer) return closeModal(closer.closest(".modal_overlay_base"));
        if (e.target.classList.contains("modal_overlay_base")) closeModal(e.target);
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") document.querySelectorAll(".modal_overlay_base").forEach(m => m.classList.add("hidden_base"));
    });

    const isModalOpen = () => !!document.querySelector(".modal_overlay_base:not(.hidden_base)");

    // ---------------------------------------------------------------- Bestätigen
    let confirmAction = null;

    function openConfirm(title, text, buttonLabel, action) {
        $("confirm_title_base").textContent = title;
        $("confirm_text_base").textContent = text;
        $("confirm_btn_base").textContent = buttonLabel;
        confirmAction = action;
        openModal("confirm_modal_base");
    }

    const confirmBtn = $("confirm_btn_base");
    if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
            closeModal("confirm_modal_base");
            const action = confirmAction;
            confirmAction = null;
            if (action) action();
        });
    }

    // ---------------------------------------------------------------- Abmelden (Navbar)
    const logoutBtn = $("logout_btn_base");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", () => openModal("logout_modal_base"));
        $("logout_confirm_base").addEventListener("click", () => $("logout_form_base").submit());
    }

    // ---------------------------------------------------------------- Server-API (JSON)
    // CSRF-Token aus dem Cookie (bzw. aus einem Formular der Seite), damit Django POST/DELETE annimmt
    function csrfToken() {
        const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
        if (match) return decodeURIComponent(match[1]);
        const input = document.querySelector("input[name=csrfmiddlewaretoken]");
        return input ? input.value : "";
    }

    // api(url, { method, body }) -> Antwort als Objekt; wirft einen Error mit Meldung, wenn etwas schiefgeht
    async function api(url, { method = "GET", body } = {}) {
        const headers = { "X-CSRFToken": csrfToken() };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        const res = await fetch(url, {
            method, headers, credentials: "same-origin",
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        let data = null;
        try { data = await res.json(); } catch { /* keine JSON-Antwort */ }
        if (!res.ok) throw new Error((data && data.fehler) || `Server-Fehler (${res.status})`);
        return data;
    }

    // ---------------------------------------------------------------- Anmelden / Registrieren (Navbar-Button öffnet das Pop-up, darin Reiter zum Wechseln)
    const loginBtn = $("login_btn_base");
    const authModal = $("auth_modal_login");
    if (loginBtn && authModal) {
        const showAuthTab = (name) => {
            authModal.querySelectorAll("[data-auth-tab]").forEach(tab => tab.classList.toggle("button_active_base", tab.dataset.authTab === name));
            authModal.querySelectorAll("[data-auth-panel]").forEach(panel => panel.classList.toggle("hidden_base", panel.dataset.authPanel !== name));
            const first = authModal.querySelector(`[data-auth-panel="${name}"] input:not([type=hidden])`);
            if (first) setTimeout(() => first.focus(), 50);
        };
        loginBtn.addEventListener("click", (e) => {
            e.preventDefault();
            openModal("auth_modal_login");
            showAuthTab("login");
        });
        authModal.querySelectorAll("[data-auth-tab]").forEach(tab => tab.addEventListener("click", () => showAuthTab(tab.dataset.authTab)));
    }

    window.VZ = Object.assign(window.VZ || {}, {
        STORAGE, loadJson, saveJson,
        $, el, iconEl, showToast, openModal, closeModal, isModalOpen, openConfirm, api, csrfToken,
    });
})();
