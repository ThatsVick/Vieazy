/* =======================================================================================================
                                    Startseite (index.html)
   -------------------------------------------------------------------------------------------------------
   Hero-Board baut sich einmal selbst auf: Zettel fallen herein -> Pfeil zeichnet sich und rastet ein (Ziel leuchtet
   kurz grün, wie im echten Noteboard) -> Textstelle wird markiert -> Hinweis „Zieh die Zettel“. Danach lassen sich die
   Zettel verschieben, der Pfeil geht mit. Kacheln darunter blenden beim Scrollen ein.
   Ohne JavaScript ist alles sofort sichtbar (versteckt wird nur unter .js_index).
   „Weniger Bewegung“ im System (prefers-reduced-motion) -> Endzustand ohne Animation.
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_index");
    if (!page) return;
    page.classList.add("js_index");

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

    // =====================================================================================================
    //                                      Hero-Board
    // =====================================================================================================

    const board = document.getElementById("board_index");
    const notes = [...board.querySelectorAll(".note_index")];
    const tail = document.getElementById("note_ideas_index");    // Pfeil von hier …
    const tip = document.getElementById("note_shop_index");      // … nach hier
    const arrow = document.getElementById("arrow_index");
    const mark = document.getElementById("mark_index");
    const hint = document.getElementById("hint_index");
    let arrowProgress = 0;                                        // 0–1: wie weit der Pfeil schon gezeichnet ist

    const box = (node) => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight });

    // Punkt auf dem Rand eines Zettels in Richtung (dx, dy) vom Mittelpunkt aus, plus etwas Abstand
    function edgePoint(b, dx, dy, gap) {
        const len = Math.hypot(dx, dy);
        if (!len) return { x: b.x + b.w / 2, y: b.y + b.h / 2 };   // Zettel genau übereinander
        const ux = dx / len, uy = dy / len;
        const t = Math.min(ux ? b.w / 2 / Math.abs(ux) : Infinity, uy ? b.h / 2 / Math.abs(uy) : Infinity) + gap;
        return { x: b.x + b.w / 2 + ux * t, y: b.y + b.h / 2 + uy * t };
    }

    function drawArrow() {
        const a = box(tail), b = box(tip);
        const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
        const dy = (b.y + b.h / 2) - (a.y + a.h / 2);
        const start = edgePoint(a, dx, dy, 6);
        const end = edgePoint(b, -dx, -dy, 10);
        const x = start.x + (end.x - start.x) * arrowProgress;
        const y = start.y + (end.y - start.y) * arrowProgress;
        arrow.setAttribute("d", `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    // Pfeil in ~0,6 s zeichnen (am Ende abbremsen)
    function growArrow() {
        return new Promise(resolve => {
            const t0 = performance.now();
            const step = (now) => {
                const t = Math.min(1, (now - t0) / 600);
                arrowProgress = 1 - Math.pow(1 - t, 3);
                drawArrow();
                if (t < 1) requestAnimationFrame(step);
                else resolve();
            };
            requestAnimationFrame(step);
        });
    }

    function showFinal() {
        notes.forEach(n => n.classList.add("note_shown_index"));
        arrowProgress = 1;
        arrow.classList.add("arrow_shown_index");
        drawArrow();
        mark.classList.add("mark_shown_index");
        hint.classList.add("hint_shown_index");
    }

    async function play() {
        await wait(350);
        for (const note of notes) {
            note.classList.add("note_shown_index");
            await wait(260);
        }
        await wait(400);
        arrow.classList.add("arrow_shown_index");
        await growArrow();
        // Einrasten wie im Noteboard: Ziel leuchtet kurz grün
        tip.classList.add("note_snap_index");
        setTimeout(() => tip.classList.remove("note_snap_index"), 700);
        await wait(300);
        mark.classList.add("mark_shown_index");
        await wait(900);
        if (!dragged) hint.classList.add("hint_shown_index");
    }

    // Zettel verschieben (Maus & Touch), der Pfeil geht mit
    let dragged = false;
    const order = [...notes];                                     // Stapel-Reihenfolge, zuletzt gezogener oben
    function bringToFront(note) {
        order.splice(order.indexOf(note), 1);
        order.push(note);
        order.forEach((n, i) => { n.style.zIndex = 2 + i; });     // bleibt immer unter Pfeil (50) und Hinweis
    }
    notes.forEach(note => {
        note.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            note.setPointerCapture(e.pointerId);
            const start = { x: e.clientX, y: e.clientY, left: note.offsetLeft, top: note.offsetTop };
            note.classList.add("note_drag_index");
            bringToFront(note);

            const move = (ev) => {
                note.style.left = clamp(start.left + ev.clientX - start.x, 0, board.clientWidth - note.offsetWidth) + "px";
                note.style.top = clamp(start.top + ev.clientY - start.y, 12, board.clientHeight - note.offsetHeight) + "px";
                if (note === tail || note === tip) drawArrow();
                if (!dragged) {
                    dragged = true;
                    hint.classList.remove("hint_shown_index");
                }
            };
            const up = () => {
                note.classList.remove("note_drag_index");
                note.removeEventListener("pointermove", move);
                note.removeEventListener("pointerup", up);
                note.removeEventListener("pointercancel", up);
            };
            note.addEventListener("pointermove", move);
            note.addEventListener("pointerup", up);
            note.addEventListener("pointercancel", up);
        });
    });

    if (calm) showFinal();
    else play();

    // =====================================================================================================
    //                                      Einblenden beim Scrollen
    // =====================================================================================================

    const reveals = [...page.querySelectorAll(".reveal_index")];
    if (calm || !("IntersectionObserver" in window)) {
        reveals.forEach(node => node.classList.add("reveal_shown_index"));
    } else {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("reveal_shown_index");
                observer.unobserve(entry.target);
            });
        }, { threshold: 0.15 });
        // Kacheln nebeneinander leicht versetzt nacheinander
        reveals.forEach((node, i) => {
            node.style.transitionDelay = (i % 3) * 120 + "ms";
            observer.observe(node);
        });
    }
})();
