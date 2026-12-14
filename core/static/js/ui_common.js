/* =======================================================================================================
                        Gemeinsame UI-Bausteine (Modals, Bestätigung, Toast, DOM-Helfer)
   -------------------------------------------------------------------------------------------------------
   Stellt window.VZ bereit. Benötigt das Partial templates/partials/ui_common.html auf der Seite.
   Weitere Module (z. B. notes_common.js) ergänzen window.VZ.
======================================================================================================= */

(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);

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
        const toast = $("vz_toast");
        if (!toast) return;
        toast.textContent = message;
        toast.className = `vz_toast vz_toast_show vz_toast_${type}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.className = "vz_toast"; }, 2800);
    }

    // ---------------------------------------------------------------- Modals
    function openModal(id) {
        const modal = $(id);
        modal.classList.remove("vz_hidden");
        const focusTarget = modal.querySelector("input:not([readonly]):not([type=checkbox]):not([type=date]):not([type=time]):not([type=file])")
            || modal.querySelector("button:not(.vz_modal_close)");
        if (focusTarget) setTimeout(() => focusTarget.focus(), 50);
    }

    function closeModal(modal) {
        (typeof modal === "string" ? $(modal) : modal).classList.add("vz_hidden");
    }

    // Alle Modals der Seite (außer dem Logout-Modal aus base.html, das sich selbst steuert)
    const pageModals = () => document.querySelectorAll(".modal_overlay:not(#logoutModal)");

    // Schließen: Buttons mit data-vz-close, Klick auf den Hintergrund, Escape-Taste
    document.addEventListener("click", (e) => {
        const closer = e.target.closest("[data-vz-close]");
        if (closer) return closeModal(closer.closest(".modal_overlay"));
        if (e.target.classList.contains("modal_overlay") && e.target.id !== "logoutModal") closeModal(e.target);
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") pageModals().forEach(m => m.classList.add("vz_hidden"));
    });

    // ---------------------------------------------------------------- Bestätigen
    let confirmAction = null;

    function openConfirm(title, text, buttonLabel, action) {
        $("vz_confirm_title").textContent = title;
        $("vz_confirm_text").textContent = text;
        $("vz_confirm_btn").textContent = buttonLabel;
        confirmAction = action;
        openModal("vz_confirm_modal");
    }

    const confirmBtn = $("vz_confirm_btn");
    if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
            closeModal("vz_confirm_modal");
            const action = confirmAction;
            confirmAction = null;
            if (action) action();
        });
    }

    window.VZ = Object.assign(window.VZ || {}, { $, el, iconEl, showToast, openModal, closeModal, openConfirm });
})();
