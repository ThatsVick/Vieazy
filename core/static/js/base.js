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
        city: "user_city",                  // Stadt für das Wetter im Dashboard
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

    window.VZ = Object.assign(window.VZ || {}, {
        STORAGE, loadJson, saveJson,
        $, el, iconEl, showToast, openModal, closeModal, isModalOpen, openConfirm,
    });
})();
