/* =======================================================================================================
                                    Tools-Seite (tools.html)
   -------------------------------------------------------------------------------------------------------
   Fünf Demos zum Ausprobieren (Noteboard, Infinity Board, Kanban, Ordner, Kalender).
   Alles läuft nur im Arbeitsspeicher – es wird bewusst NICHTS gespeichert (kein localStorage).
   Noteboard-, Infinity-, Ordner- und Kalender-Demo sind die echten Seiten im Demo-Modus (iframes auf
   tools/noteboard-demo/, tools/infinity-demo/ usw., dort geht nichts an den Server – siehe DEMO in base.js).
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_tools");
    if (!page || !window.VZ) return; // Nur auf der Tools-Seite ausführen

    const { $, el } = window.VZ;

    const TITLES = {
        noteboard: "Noteboard ausprobieren",
        infinity: "Infinity Board ausprobieren",
        kanban: "Kanban & Aufgaben ausprobieren",
        ordner: "Ordner ausprobieren",
        kalender: "Kalender & Terminplanung ausprobieren",
    };

    let activeDemo = "noteboard";

    // =====================================================================================================
    //                                      Kacheln / Umschalten
    // =====================================================================================================

    function showDemo(name) {
        activeDemo = name;
        document.querySelectorAll(".tab_tools").forEach(tab => {
            const on = tab.dataset.demo === name;
            tab.classList.toggle("tab_active_tools", on);
            tab.setAttribute("aria-selected", on);
        });
        document.querySelectorAll(".demo_panel_tools").forEach(panel => {
            panel.classList.toggle("demo_panel_active_tools", panel.id === `demo_${name}_tools`);
        });
        $("demo_title_tools").textContent = TITLES[name];
    }

    document.querySelectorAll(".tab_tools").forEach(tab => tab.addEventListener("click", () => showDemo(tab.dataset.demo)));
    $("demo_reset_tools").addEventListener("click", () => RESET[activeDemo]());

    // =====================================================================================================
    //                                      Demo: Noteboard
    // =====================================================================================================

    // Eingebettetes echtes Noteboard im Demo-Modus (tools/noteboard-demo/) – Zurücksetzen = neu laden
    function resetNoteboard() {
        const frame = $("note_frame_tools");
        frame.src = frame.src;
    }

    // Eingebettetes echtes Infinity Board im Demo-Modus (tools/infinity-demo/) – Zurücksetzen = neu laden
    function resetInfinity() {
        const frame = $("infinity_frame_tools");
        frame.src = frame.src;
    }

    // =====================================================================================================
    //                                      Demo: Kanban
    // =====================================================================================================

    const KANBAN_COLUMNS = [["todo", "Aufgaben"], ["progress", "In Bearbeitung"], ["important", "Wichtig"], ["done", "Fertig"]];
    let kanbanCards = [];
    let draggedCard = null;

    function resetKanban() {
        kanbanCards = [
            { id: 1, text: "Einkaufsliste schreiben", column: "todo" },
            { id: 2, text: "Präsentation vorbereiten", column: "progress" },
            { id: 3, text: "Steuererklärung abgeben", column: "important" },
            { id: 4, text: "Vieazy ausprobieren", column: "done" },
        ];
        renderKanban();
    }

    function renderKanban() {
        const boardEl = $("kanban_board_tools");
        boardEl.innerHTML = "";
        KANBAN_COLUMNS.forEach(([id, title]) => {
            const col = el("div", `kanban_col_tools kanban_col_${id}_tools`);
            const cards = kanbanCards.filter(c => c.column === id);
            const head = el("div", "kanban_head_tools");
            head.append(el("span", "", title), el("span", "badge_base", String(cards.length)));
            col.appendChild(head);

            cards.forEach(card => {
                const node = el("div", "kanban_card_tools", card.text);
                node.draggable = true;
                node.addEventListener("dragstart", () => { draggedCard = card; node.classList.add("kanban_dragging_tools"); });
                node.addEventListener("dragend", () => { draggedCard = null; node.classList.remove("kanban_dragging_tools"); });
                col.appendChild(node);
            });

            col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("kanban_over_tools"); });
            col.addEventListener("dragleave", (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove("kanban_over_tools"); });
            col.addEventListener("drop", (e) => {
                e.preventDefault();
                if (draggedCard) draggedCard.column = id;
                renderKanban();
            });
            boardEl.appendChild(col);
        });
    }

    function addKanbanCard() {
        const input = $("kanban_input_tools");
        const text = input.value.trim();
        if (!text) return input.focus();
        kanbanCards.push({ id: Date.now(), text, column: "todo" });
        input.value = "";
        renderKanban();
    }

    $("kanban_add_tools").addEventListener("click", addKanbanCard);
    $("kanban_input_tools").addEventListener("keydown", (e) => { if (e.key === "Enter") addKanbanCard(); });

    // =====================================================================================================
    //                                      Demo: Ordner
    // =====================================================================================================

    // Eingebettete echte Ordner-Seite im Demo-Modus (tools/ordner-demo/) – Zurücksetzen = neu laden
    function resetOrdner() {
        const frame = $("ordner_frame_tools");
        frame.src = frame.src;
    }

    // =====================================================================================================
    //                                      Demo: Kalender
    // =====================================================================================================

    // Eingebettete echte Kalender-Seite im Demo-Modus (tools/kalender-demo/) – Zurücksetzen = neu laden
    function resetKalender() {
        const frame = $("kalender_frame_tools");
        frame.src = frame.src;
    }

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    const RESET = { noteboard: resetNoteboard, infinity: resetInfinity, kanban: resetKanban, ordner: resetOrdner, kalender: resetKalender };
    Object.values(RESET).forEach(fn => fn());
    showDemo("noteboard");
})();
