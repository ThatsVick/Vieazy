/* =======================================================================================================
                                    Kontakt-Seite (kontakt.html)
   -------------------------------------------------------------------------------------------------------
   Zeichenzähler und Papierflieger-Animation beim Absenden. Die Seite ist noch nicht öffentlich: Nachrichten
   werden (noch) nirgends hin geschickt – das Formular zeigt nach der Animation nur die Danke-Ansicht.
======================================================================================================= */

(function () {
    "use strict";

    const form = document.getElementById("form_kontakt");
    if (!form) return;

    const $ = (id) => document.getElementById(id);
    const message = $("message_kontakt");
    const counter = $("counter_kontakt");
    const send = $("send_kontakt");
    const done = $("done_kontakt");
    const max = Number(message.maxLength) || 2000;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function updateCounter() {
        const length = message.value.length;
        counter.textContent = `${length} / ${max}`;
        counter.classList.toggle("counter_full_kontakt", length >= max * 0.9);
    }

    message.addEventListener("input", updateCounter);
    updateCounter();

    form.addEventListener("submit", (event) => {
        event.preventDefault();                  // Pflichtfelder prüft der Browser schon vorher
        if (send.classList.contains("sending_kontakt")) return;
        send.classList.add("sending_kontakt");   // Flieger startet (CSS)
        setTimeout(() => {
            form.classList.add("hidden_base");
            done.classList.remove("hidden_base");
            send.classList.remove("sending_kontakt");
        }, reducedMotion ? 0 : 900);
    });

    $("again_kontakt").addEventListener("click", () => {
        form.reset();
        updateCounter();
        done.classList.add("hidden_base");
        form.classList.remove("hidden_base");
        $("name_kontakt").focus();
    });
})();
