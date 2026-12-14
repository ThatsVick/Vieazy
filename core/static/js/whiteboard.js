/* =======================================================================================================
                                    Noteboard (notiz_whiteboard.html)
   -------------------------------------------------------------------------------------------------------
   Dokument-Modus: Der Nutzer schreibt ganz normal von oben nach unten (#wb_document, contenteditable).
   Whiteboard-Elemente (Notizblatt, Textfeld, Form, Bild) liegen frei platzierbar darüber (#wb_layer),
   lassen sich verschieben, skalieren, drehen und einfärben.

   Zustand eines Elements (für das spätere Speichern, siehe window.WB.getState()):
     { id, type: "sticky" | "text" | "shape" | "image", x, y, w, h, rot, z,
       color, shape, html, src, iw, ih }
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("wb_page");
    if (!page || !window.VZ) return; // Nur auf dem Noteboard ausführen

    const { $, el, iconEl, showToast } = window.VZ;

    // =====================================================================================================
    //                                      Konstanten
    // =====================================================================================================

    const STICKY_COLORS = ["#f78fe0", "#ff9f9f", "#8ab4f8", "#ffd1f0", "#5ee08f", "#fff59d"];
    const ELEMENT_COLORS = ["#ffffff", "#40c9ff", "#0077b6", "#a100b8", "#e6b3ff", "#2ee59d", "#fff59d", "#ffb347", "#ff4d6d", "#1d1d24"];
    const TEXT_COLORS = ["#ffffff", "#000000", "#ff4d6d", "#ffb347", "#fff59d", "#2ee59d", "#40c9ff",
                         "#a100b8", "#aaaaaa", "#ff9f9f", "#ffcc80", "#a5d6a7", "#8ab4f8", "#e6b3ff"];
    const HIGHLIGHT_COLORS = ["#fff59d", "#ffcc80", "#ff9f9f", "#f78fe0", "#ce93d8", "#8ab4f8", "#80deea",
                              "#a5d6a7", "#555555", "#990000", "#0044cc", "#006600", "#550099", "#996600"];
    const UNDERLINE_COLORS = ["#ff4d6d", "#ffb347", "#fff59d", "#2ee59d", "#40c9ff", "#a100b8", "#ffffff"];

    const SHAPES = {
        line:       { label: "Linie",             icon: "fas fa-minus",             w: 220, h: 40,  closed: false },
        arrow:      { label: "Pfeil",             icon: "fas fa-arrow-right-long",  w: 220, h: 40,  closed: false },
        elbow:      { label: "Gewinkelter Pfeil", icon: "fas fa-arrow-turn-down",   w: 200, h: 120, closed: false },
        blockarrow: { label: "Blockpfeil",        icon: "fas fa-play",              w: 200, h: 100, closed: true },
        rect:       { label: "Rechteck",          icon: "far fa-square",            w: 200, h: 120, closed: true },
        oval:       { label: "Oval",              icon: "far fa-circle",            w: 180, h: 120, closed: true },
        diamond:    { label: "Raute",             icon: "fas fa-diamond",           w: 160, h: 140, closed: true },
        triangle:   { label: "Dreieck",           icon: "fas fa-caret-up",          w: 160, h: 140, closed: true },
    };

    const DEFAULT_SIZE = { sticky: [200, 200], text: [260, 56] };
    const MIN_SIZE = 24;

    // Bilder: maximal HD (1280×720), möglichst klein gespeichert
    const IMAGE_MAX_W = 1280;
    const IMAGE_MAX_H = 720;
    const IMAGE_QUALITY = 0.8;
    const IMAGE_MAX_FILE = 25 * 1024 * 1024;

    // =====================================================================================================
    //                                      DOM & Zustand
    // =====================================================================================================

    const scroll = $("wb_scroll");
    const board = $("wb_board");
    const doc = $("wb_document");
    const layer = $("wb_layer");
    const toolbar = $("wb_el_toolbar");
    const statusBar = $("wb_status");

    let elements = [];               // Datenmodell aller Elemente
    const nodes = new Map();         // id -> DOM-Knoten
    let nextId = 1;
    let selectedId = null;
    let editingId = null;
    let tool = { name: "select" };   // { name: "select" | "sticky" | "text" | "shape", color, shape }
    let stickyColor = STICKY_COLORS[5];
    let tags = [];
    let dirty = false;
    let savedRange = null;           // Letzte Textauswahl (für die Formatierungs-Buttons)

    const byId = (id) => elements.find(e => e.id === id);
    const hasText = (data) => data.type === "sticky" || data.type === "text" || (data.type === "shape" && SHAPES[data.shape].closed);
    const isHexColor = (c) => /^#[0-9a-f]{3,8}$/i.test(c || "");
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

    function markDirty() { dirty = true; }

    // =====================================================================================================
    //                                      Hilfsfunktionen
    // =====================================================================================================

    // Punkt (Maus/Touch) in Board-Koordinaten
    function boardPoint(e) {
        const rect = board.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function renderSwatches(container, colors, onPick) {
        container.innerHTML = "";
        colors.forEach(color => {
            const sw = el("button", "wb_swatch");
            sw.type = "button";
            sw.style.background = color;
            sw.title = color;
            sw.dataset.color = color;
            sw.addEventListener("mousedown", (e) => e.preventDefault()); // Textauswahl behalten
            sw.addEventListener("click", () => onPick(color));
            container.appendChild(sw);
        });
    }

    function setStatus(text) {
        statusBar.textContent = text || "";
        statusBar.classList.toggle("vz_hidden", !text);
    }

    // =====================================================================================================
    //                                      Formen (SVG)
    // =====================================================================================================

    // Zeichnet die Form in echten Pixel-Koordinaten, damit Pfeilspitzen beim Skalieren nicht verzerren
    function shapeSvg(shape, w, h, color) {
        const sw = 3;                     // Strichstärke
        const p = sw + 1;                 // Innenabstand
        const a = Math.min(16, w / 3, h); // Größe der Pfeilspitze
        const head = (x, y) => `<polygon points="${x},${y} ${x - a},${y - a * 0.6} ${x - a},${y + a * 0.6}" fill="${color}" />`;
        const common = `stroke="${color}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;
        const filled = `${common} fill="${color}" fill-opacity="0.18"`;
        let inner = "";

        switch (shape) {
            case "line":
                inner = `<line x1="${p}" y1="${h / 2}" x2="${w - p}" y2="${h / 2}" ${common} />`;
                break;
            case "arrow":
                inner = `<line x1="${p}" y1="${h / 2}" x2="${w - p - a + 2}" y2="${h / 2}" ${common} />${head(w - p, h / 2)}`;
                break;
            case "elbow": {
                const y1 = p + 6, y2 = h - p - a * 0.6;
                inner = `<path d="M ${p} ${y1} H ${w / 2} V ${y2} H ${w - p - a + 2}" fill="none" ${common} />${head(w - p, y2)}`;
                break;
            }
            case "blockarrow": {
                const tip = w - Math.min(w * 0.4, h * 0.7);
                inner = `<polygon points="${p},${h * 0.3} ${tip},${h * 0.3} ${tip},${p} ${w - p},${h / 2} ${tip},${h - p} ${tip},${h * 0.7} ${p},${h * 0.7}" ${filled} />`;
                break;
            }
            case "rect":
                inner = `<rect x="${p}" y="${p}" width="${w - 2 * p}" height="${h - 2 * p}" rx="8" ${filled} />`;
                break;
            case "oval":
                inner = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - p}" ry="${h / 2 - p}" ${filled} />`;
                break;
            case "diamond":
                inner = `<polygon points="${w / 2},${p} ${w - p},${h / 2} ${w / 2},${h - p} ${p},${h / 2}" ${filled} />`;
                break;
            case "triangle":
                inner = `<polygon points="${w / 2},${p} ${w - p},${h - p} ${p},${h - p}" ${filled} />`;
                break;
        }
        return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
    }

    // =====================================================================================================
    //                                      Elemente erzeugen & darstellen
    // =====================================================================================================

    function topZ() { return elements.reduce((max, e) => Math.max(max, e.z), 0) + 1; }

    function addElement(partial) {
        const { id: _ignored, ...rest } = partial; // Immer eine neue ID vergeben
        const data = Object.assign({ x: 0, y: 0, w: 100, h: 100, rot: 0, z: topZ(), color: "#ffffff", html: "" }, rest, { id: nextId++ });
        data.x = Math.round(clamp(data.x, 0, Math.max(0, board.clientWidth - data.w)));
        data.y = Math.round(Math.max(0, data.y));
        elements.push(data);
        buildNode(data);
        updateBoardSize();
        markDirty();
        return data;
    }

    function buildNode(data) {
        const node = el("div", `wb_el wb_type_${data.type}`);
        node.dataset.id = data.id;

        const body = el("div", "wb_el_body");
        node.appendChild(body);

        if (data.type === "image") {
            const img = el("img");
            img.src = data.src;
            img.alt = "Bild";
            img.draggable = false;
            body.appendChild(img);
        } else {
            if (data.type === "shape") body.appendChild(el("div", "wb_el_svg"));
            if (hasText(data)) {
                const text = el("div", "wb_el_text" + (data.type === "shape" ? " wb_el_label" : ""));
                text.dataset.placeholder = data.type === "sticky" ? "Notiz …" : data.type === "text" ? "Text eingeben …" : "";
                text.innerHTML = window.VZ.sanitizeHtml ? window.VZ.sanitizeHtml(data.html) : "";
                text.addEventListener("input", () => {
                    data.html = text.innerHTML;
                    if (data.type === "text") autoGrow(data);
                    markDirty();
                });
                body.appendChild(text);
            }
        }

        // Griffe: 4 Ecken zum Skalieren + 1 zum Drehen
        ["nw", "ne", "sw", "se"].forEach(pos => {
            const handle = el("span", `wb_handle wb_handle_${pos}`);
            handle.dataset.handle = pos;
            node.appendChild(handle);
        });
        const rotate = el("span", "wb_handle_rotate");
        rotate.dataset.handle = "rotate";
        rotate.title = "Drehen (Shift = 15°-Schritte)";
        rotate.appendChild(iconEl("fas fa-rotate-right"));
        node.appendChild(rotate);

        node.addEventListener("pointerdown", (e) => onElementPointerDown(e, data));
        node.addEventListener("dblclick", () => { if (hasText(data)) startEdit(data.id); });

        layer.appendChild(node);
        nodes.set(data.id, node);
        updateNode(data);
    }

    function updateNode(data) {
        const node = nodes.get(data.id);
        if (!node) return;
        node.style.left = data.x + "px";
        node.style.top = data.y + "px";
        node.style.width = data.w + "px";
        node.style.height = data.h + "px";
        node.style.transform = data.rot ? `rotate(${data.rot}deg)` : "";
        node.style.zIndex = 10 + data.z;

        const color = isHexColor(data.color) ? data.color : "#ffffff";
        const body = node.querySelector(".wb_el_body");
        if (data.type === "sticky") body.style.background = color;
        if (data.type === "text") node.style.color = color;
        if (data.type === "shape") node.querySelector(".wb_el_svg").innerHTML = shapeSvg(data.shape, data.w, data.h, color);
    }

    // Textfelder wachsen mit ihrem Inhalt nach unten
    function autoGrow(data) {
        const text = nodes.get(data.id).querySelector(".wb_el_text");
        const needed = Math.ceil(text.scrollHeight) + 4;
        if (needed > data.h) {
            data.h = needed;
            updateNode(data);
            updateToolbar();
            updateBoardSize();
        }
    }

    function removeElement(id) {
        if (editingId === id) stopEdit();
        if (selectedId === id) deselect();
        nodes.get(id)?.remove();
        nodes.delete(id);
        elements = elements.filter(e => e.id !== id);
        updateBoardSize();
        markDirty();
    }

    function duplicateElement(id) {
        const src = byId(id);
        if (!src) return;
        const copy = addElement({ ...src, x: src.x + 24, y: src.y + 24, z: topZ() });
        select(copy.id);
        showToast("Element dupliziert.", "success");
    }

    // =====================================================================================================
    //                                      Auswahl & Bearbeiten
    // =====================================================================================================

    function select(id) {
        if (selectedId === id) return updateToolbar();
        if (editingId && editingId !== id) stopEdit();
        nodes.get(selectedId)?.classList.remove("wb_selected");
        selectedId = id;
        nodes.get(id)?.classList.add("wb_selected");
        renderToolbarColors();
        updateToolbar();
    }

    function deselect() {
        stopEdit();
        nodes.get(selectedId)?.classList.remove("wb_selected");
        selectedId = null;
        toolbar.classList.add("vz_hidden");
    }

    function startEdit(id) {
        const data = byId(id);
        if (!data || !hasText(data)) return;
        select(id);
        if (editingId === id) return;
        stopEdit();
        editingId = id;
        const node = nodes.get(id);
        const text = node.querySelector(".wb_el_text");
        node.classList.add("wb_editing");
        text.contentEditable = "true";
        text.focus({ preventScroll: true });
        // Cursor ans Ende setzen
        const range = document.createRange();
        range.selectNodeContents(text);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function stopEdit() {
        if (!editingId) return;
        const node = nodes.get(editingId);
        const data = byId(editingId);
        editingId = null;
        if (!node) return;
        const text = node.querySelector(".wb_el_text");
        node.classList.remove("wb_editing");
        text.contentEditable = "false";
        if (data) data.html = text.innerHTML;
        const sel = window.getSelection();
        if (sel.rangeCount && text.contains(sel.anchorNode)) sel.removeAllRanges();
    }

    // =====================================================================================================
    //                                      Verschieben / Skalieren / Drehen
    // =====================================================================================================

    let gesture = null; // { kind: "move" | "resize" | "rotate", ... }

    function onElementPointerDown(e, data) {
        if (e.button !== 0) return;
        const handle = e.target.closest("[data-handle]");

        // Im Bearbeitungsmodus: Klicks in den Text normal durchlassen (Text markieren)
        if (!handle && editingId === data.id && e.target.closest(".wb_el_text")) return;

        e.preventDefault();
        e.stopPropagation();
        closePopovers();
        if (tool.name !== "select") setTool("select");
        select(data.id);

        const node = nodes.get(data.id);
        node.setPointerCapture(e.pointerId);
        const p = boardPoint(e);
        const start = { x: data.x, y: data.y, w: data.w, h: data.h, rot: data.rot, px: p.x, py: p.y };

        if (!handle) {
            gesture = { kind: "move", data, start, offX: p.x - data.x, offY: p.y - data.y, moved: false };
        } else if (handle.dataset.handle === "rotate") {
            gesture = { kind: "rotate", data, start, cx: data.x + data.w / 2, cy: data.y + data.h / 2 };
        } else {
            const pos = handle.dataset.handle;
            gesture = { kind: "resize", data, start, sx: pos.includes("e") ? 1 : -1, sy: pos.includes("s") ? 1 : -1 };
        }
        node.classList.add("wb_dragging");
    }

    function onPointerMove(e) {
        if (!gesture) return;
        const { data, start } = gesture;
        const p = boardPoint(e);

        if (gesture.kind === "move") {
            if (!gesture.moved && Math.hypot(p.x - start.px, p.y - start.py) < 3) return;
            gesture.moved = true;
            data.x = Math.round(clamp(p.x - gesture.offX, 0, Math.max(0, board.clientWidth - data.w)));
            data.y = Math.round(Math.max(0, p.y - gesture.offY));
            autoScroll(e);
        }

        if (gesture.kind === "rotate") {
            let angle = Math.atan2(p.y - gesture.cy, p.x - gesture.cx) * 180 / Math.PI + 90;
            if (e.shiftKey) angle = Math.round(angle / 15) * 15;
            else {
                // Leicht an 0/90/180/270 einrasten
                const snap = Math.round(angle / 90) * 90;
                if (Math.abs(angle - snap) < 4) angle = snap;
            }
            data.rot = Math.round(((angle % 360) + 360) % 360);
        }

        if (gesture.kind === "resize") {
            const rad = start.rot * Math.PI / 180;
            const cos = Math.cos(rad), sin = Math.sin(rad);
            const dx = p.x - start.px, dy = p.y - start.py;
            // Mausbewegung in die (gedrehten) Achsen des Elements umrechnen
            const lx = dx * cos + dy * sin;
            const ly = -dx * sin + dy * cos;
            let w = Math.max(MIN_SIZE, start.w + gesture.sx * lx);
            let h = Math.max(MIN_SIZE, start.h + gesture.sy * ly);

            // Bilder immer im Seitenverhältnis, andere Elemente mit gedrückter Shift-Taste
            if (data.type === "image" || e.shiftKey) {
                const scale = Math.max(w / start.w, h / start.h);
                w = Math.max(MIN_SIZE, start.w * scale);
                h = Math.max(MIN_SIZE, start.h * scale);
            }

            // Gegenüberliegende Ecke bleibt fest: Mittelpunkt entsprechend verschieben
            const dw = w - start.w, dh = h - start.h;
            const mx = gesture.sx * dw / 2, my = gesture.sy * dh / 2;
            const cx = start.x + start.w / 2 + mx * cos - my * sin;
            const cy = start.y + start.h / 2 + mx * sin + my * cos;
            data.w = Math.round(w);
            data.h = Math.round(h);
            data.x = Math.round(cx - w / 2);
            data.y = Math.round(cy - h / 2);
        }

        updateNode(data);
        updateToolbar();
        updateBoardSize();
    }

    function onPointerUp() {
        if (!gesture) return;
        const { data, kind, moved } = gesture;
        nodes.get(data.id)?.classList.remove("wb_dragging");
        if (data.x < 0) data.x = 0;
        if (data.y < 0) data.y = 0;
        updateNode(data);
        if (kind !== "move" || moved) markDirty();
        gesture = null;
        updateToolbar();
    }

    // Beim Ziehen an den unteren/oberen Rand automatisch scrollen
    function autoScroll(e) {
        const rect = scroll.getBoundingClientRect();
        if (e.clientY > rect.bottom - 40) scroll.scrollTop += 14;
        else if (e.clientY < rect.top + 40) scroll.scrollTop -= 14;
    }

    // Board wächst nach unten mit (unendliche Fläche)
    function updateBoardSize() {
        const maxBottom = elements.reduce((max, e) => Math.max(max, e.y + Math.max(e.w, e.h)), 0);
        const height = Math.max(scroll.clientHeight, maxBottom + 240);
        board.style.minHeight = height + "px";
        doc.style.minHeight = height + "px";
    }

    // =====================================================================================================
    //                                      Element-Werkzeugleiste
    // =====================================================================================================

    function renderToolbarColors() {
        const data = byId(selectedId);
        if (!data) return;
        const isImage = data.type === "image";
        $("wb_el_colors").classList.toggle("vz_hidden", isImage);
        $("wb_el_custom_color").closest("label").classList.toggle("vz_hidden", isImage);
        $("wb_el_color_sep").classList.toggle("vz_hidden", isImage);
        if (isImage) return;

        const colors = data.type === "sticky" ? STICKY_COLORS : ELEMENT_COLORS;
        renderSwatches($("wb_el_colors"), colors, (color) => setElementColor(data, color));
        $("wb_el_custom_color").value = toSixDigitHex(data.color);
        markActiveSwatch();
    }

    function markActiveSwatch() {
        const data = byId(selectedId);
        if (!data) return;
        $("wb_el_colors").querySelectorAll(".wb_swatch").forEach(sw => {
            sw.classList.toggle("wb_swatch_active", sw.dataset.color.toLowerCase() === (data.color || "").toLowerCase());
        });
    }

    function toSixDigitHex(color) {
        if (!isHexColor(color)) return "#ffffff";
        if (color.length === 4) return "#" + [...color.slice(1)].map(c => c + c).join("");
        return color.slice(0, 7);
    }

    function setElementColor(data, color) {
        data.color = color;
        if (data.type === "sticky") stickyColor = color;
        updateNode(data);
        markActiveSwatch();
        markDirty();
    }

    function updateToolbar() {
        const node = nodes.get(selectedId);
        if (!node) return toolbar.classList.add("vz_hidden");
        toolbar.classList.remove("vz_hidden");

        const boardRect = board.getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        const tbW = toolbar.offsetWidth, tbH = toolbar.offsetHeight;

        let top = rect.top - boardRect.top - tbH - 40;                 // Platz für den Dreh-Griff
        if (top < 4) top = rect.bottom - boardRect.top + 14;           // Kein Platz oben -> unten anzeigen
        let left = rect.left - boardRect.left + rect.width / 2 - tbW / 2;
        left = clamp(left, 4, Math.max(4, board.clientWidth - tbW - 4));

        toolbar.style.top = top + "px";
        toolbar.style.left = left + "px";
    }

    toolbar.addEventListener("mousedown", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
    toolbar.addEventListener("pointerdown", (e) => e.stopPropagation());
    toolbar.querySelectorAll("[data-action]").forEach(btn => {
        btn.addEventListener("click", () => {
            const data = byId(selectedId);
            if (!data) return;
            switch (btn.dataset.action) {
                case "front": data.z = topZ(); break;
                case "back":
                    elements.forEach(e => { e.z += 1; updateNode(e); });
                    data.z = 1;
                    break;
                case "duplicate": return duplicateElement(data.id);
                case "delete": return removeElement(data.id);
            }
            updateNode(data);
            markDirty();
        });
    });
    $("wb_el_custom_color").addEventListener("input", (e) => {
        const data = byId(selectedId);
        if (data) setElementColor(data, e.target.value);
    });

    // =====================================================================================================
    //                                      Werkzeuge (linke Leiste)
    // =====================================================================================================

    const STATUS_TEXT = {
        sticky: "Klicke auf das Board, um ein Notizblatt zu platzieren · Esc zum Abbrechen",
        text: "Klicke auf das Board, um ein Textfeld zu platzieren · Esc zum Abbrechen",
        shape: "Klicke auf das Board, um die Form zu platzieren · Esc zum Abbrechen",
    };

    function setTool(name, options = {}) {
        tool = { name, ...options };
        if (name !== "select") deselect();
        board.classList.toggle("wb_placing", name !== "select");
        document.querySelectorAll("[data-tool]").forEach(btn => btn.classList.toggle("wb_tool_on", btn.dataset.tool === name));
        setStatus(name === "shape" ? STATUS_TEXT.shape.replace("die Form", `„${SHAPES[options.shape].label}“`) : STATUS_TEXT[name]);
        $("wb_sticky_swatch").style.background = stickyColor;
    }

    // Klick auf das Board, während ein Werkzeug aktiv ist -> Element platzieren
    layer.addEventListener("pointerdown", (e) => {
        if (tool.name === "select" || e.target !== layer) return;
        e.preventDefault();
        e.stopPropagation(); // Sonst hebt der globale Klick-Handler die neue Auswahl sofort wieder auf
        const p = boardPoint(e);
        let data;

        if (tool.name === "sticky" || tool.name === "text") {
            const [w, h] = DEFAULT_SIZE[tool.name];
            data = addElement({
                type: tool.name, x: p.x - w / 2, y: p.y - (tool.name === "text" ? h / 2 : 30), w, h,
                color: tool.name === "sticky" ? (tool.color || stickyColor) : "#ffffff",
            });
        } else if (tool.name === "shape") {
            const def = SHAPES[tool.shape];
            data = addElement({ type: "shape", shape: tool.shape, x: p.x - def.w / 2, y: p.y - def.h / 2, w: def.w, h: def.h, color: "#40c9ff" });
        }

        setTool("select");
        if (data) {
            if (data.type === "sticky" || data.type === "text") startEdit(data.id);
            else select(data.id);
        }
    });

    // Sticky-Farben & Formen-Liste aufbauen
    renderSwatches($("wb_sticky_colors"), STICKY_COLORS, (color) => {
        stickyColor = color;
        closePopovers();
        setTool("sticky", { color });
    });
    $("wb_sticky_custom").addEventListener("change", (e) => {
        stickyColor = e.target.value;
        closePopovers();
        setTool("sticky", { color: stickyColor });
    });

    Object.entries(SHAPES).forEach(([key, def]) => {
        const btn = el("button", "wb_pop_btn");
        btn.type = "button";
        btn.append(iconEl(def.icon), document.createTextNode(" " + def.label));
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
            closePopovers();
            setTool("shape", { shape: key });
        });
        $("wb_shape_list").appendChild(btn);
    });

    document.querySelector('[data-tool="select"]').addEventListener("click", () => setTool("select"));
    document.querySelector('[data-tool="text"]').addEventListener("click", () => {
        closePopovers();
        setTool(tool.name === "text" ? "select" : "text");
    });

    // =====================================================================================================
    //                                      Bilder (max. 1280×720, möglichst klein)
    // =====================================================================================================

    function loadImageFile(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load")); };
            img.src = url;
        });
    }

    function hasTransparency(ctx, w, h) {
        const pixels = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 255) return true;
        }
        return false;
    }

    // Verkleinert auf max. 1280×720 und wählt das kleinste Format (WebP, sonst JPEG/PNG)
    async function compressImage(file) {
        const img = await loadImageFile(file);
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) throw new Error("size");

        const scale = Math.min(1, IMAGE_MAX_W / iw, IMAGE_MAX_H / ih);
        const w = Math.max(1, Math.round(iw * scale));
        const h = Math.max(1, Math.round(ih * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);

        const transparent = hasTransparency(ctx, w, h);
        const candidates = [];
        const webp = canvas.toDataURL("image/webp", IMAGE_QUALITY);
        if (webp.startsWith("data:image/webp")) candidates.push(webp);
        if (transparent) {
            if (!candidates.length) candidates.push(canvas.toDataURL("image/png"));
        } else {
            candidates.push(canvas.toDataURL("image/jpeg", IMAGE_QUALITY));
        }
        const src = candidates.reduce((best, c) => (c.length < best.length ? c : best));
        const bytes = Math.round((src.length - src.indexOf(",") - 1) * 3 / 4);
        return { src, w, h, bytes, resized: scale < 1 };
    }

    async function insertImage(file, point) {
        if (!file || !file.type.startsWith("image/")) return showToast("Bitte wähle eine Bilddatei.", "error");
        if (file.size > IMAGE_MAX_FILE) return showToast("Das Bild ist zu groß (max. 25 MB).", "error");

        setStatus("Bild wird verkleinert …");
        try {
            const result = await compressImage(file);

            // Anzeigegröße: passt in den sichtbaren Bereich, später frei skalierbar
            let dispW = Math.min(result.w, 480, board.clientWidth * 0.6);
            let dispH = dispW * result.h / result.w;
            if (dispH > 360) { dispH = 360; dispW = dispH * result.w / result.h; }

            const center = point || {
                x: scroll.scrollLeft + scroll.clientWidth / 2,
                y: scroll.scrollTop + scroll.clientHeight / 2,
            };
            const data = addElement({
                type: "image", src: result.src, iw: result.w, ih: result.h,
                x: center.x - dispW / 2, y: center.y - dispH / 2, w: Math.round(dispW), h: Math.round(dispH),
            });
            setTool("select");
            select(data.id);
            showToast(`Bild eingefügt – ${result.w}×${result.h} px, ${Math.max(1, Math.round(result.bytes / 1024))} KB`, "success");
        } catch {
            setStatus("");
            showToast("Das Bild konnte nicht gelesen werden.", "error");
        }
    }

    $("wb_image_btn").addEventListener("click", () => {
        closePopovers();
        $("wb_image_input").click();
    });
    $("wb_image_input").addEventListener("change", (e) => {
        insertImage(e.target.files[0]);
        e.target.value = "";
    });

    // Bild per Drag & Drop auf das Board
    board.addEventListener("dragover", (e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
            e.preventDefault();
            board.classList.add("wb_drop_target");
        }
    });
    board.addEventListener("dragleave", (e) => {
        if (!board.contains(e.relatedTarget)) board.classList.remove("wb_drop_target");
    });
    board.addEventListener("drop", (e) => {
        board.classList.remove("wb_drop_target");
        const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        insertImage(file, boardPoint(e));
    });

    // Bild aus der Zwischenablage (Strg+V) als Whiteboard-Element einfügen
    document.addEventListener("paste", (e) => {
        if (!page.contains(e.target) && e.target !== document.body) return;
        if (e.target.closest && e.target.closest(".wb_header")) return;
        const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        insertImage(file);
    });

    // =====================================================================================================
    //                                      Text bearbeiten (rechte Leiste)
    // =====================================================================================================

    document.execCommand("styleWithCSS", false, true);

    // Bearbeitbarer Bereich, in dem ein Knoten liegt (Dokument oder Element-Text)
    function editableHost(node) {
        const elNode = node && (node.nodeType === 3 ? node.parentElement : node);
        return elNode ? elNode.closest("#wb_document, .wb_el_text[contenteditable='true']") : null;
    }

    document.addEventListener("selectionchange", () => {
        const sel = window.getSelection();
        if (!sel.rangeCount || !editableHost(sel.anchorNode)) return;
        savedRange = sel.getRangeAt(0).cloneRange();
        updateFormatState();
    });

    // Stellt die letzte Textauswahl wieder her (Farbwähler & Pop-ups nehmen sonst den Fokus)
    function restoreSelection() {
        // Ausgewähltes Element ohne Textauswahl -> gesamten Text des Elements formatieren
        const data = byId(selectedId);
        const rangeHost = savedRange && editableHost(savedRange.startContainer);
        if (data && hasText(data) && (!rangeHost || !nodes.get(data.id).contains(rangeHost))) {
            startEdit(data.id);
            const text = nodes.get(data.id).querySelector(".wb_el_text");
            const range = document.createRange();
            range.selectNodeContents(text);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            savedRange = range.cloneRange();
            return true;
        }

        if (!savedRange) return false;
        const host = editableHost(savedRange.startContainer);
        if (!host || !host.isConnected) return false;
        host.focus({ preventScroll: true });
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
        return true;
    }

    function afterFormat() {
        const sel = window.getSelection();
        const host = sel.rangeCount ? editableHost(sel.anchorNode) : null;
        const elNode = host && host.closest(".wb_el");
        if (elNode) {
            const data = byId(Number(elNode.dataset.id));
            if (data) {
                data.html = host.innerHTML;
                if (data.type === "text") autoGrow(data);
            }
        }
        markDirty();
        updateFormatState();
    }

    function exec(command, value = null) {
        if (!restoreSelection()) {
            return showToast("Klicke zuerst in den Text oder markiere einen Bereich.", "info");
        }
        document.execCommand(command, false, value);
        afterFormat();
    }

    // Farbig unterstreichen: Auswahl in <span> mit farbiger Unterstreichung packen
    function applyColoredUnderline(color) {
        if (!restoreSelection()) return showToast("Markiere zuerst den Text, den du unterstreichen willst.", "info");
        const sel = window.getSelection();
        const range = sel.getRangeAt(0);
        if (range.collapsed) return showToast("Markiere zuerst den Text, den du unterstreichen willst.", "info");

        const span = document.createElement("span");
        span.style.textDecoration = "underline";
        span.style.textDecorationColor = color;
        span.style.textDecorationThickness = "2px";
        span.style.textUnderlineOffset = "3px";
        span.appendChild(range.extractContents());
        range.insertNode(span);

        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
        afterFormat();
    }

    function updateFormatState() {
        const query = (cmd) => { try { return document.queryCommandState(cmd); } catch { return false; } };
        document.querySelectorAll(".wb_sidebar_right .wb_tool[data-cmd]").forEach(btn => {
            btn.classList.toggle("wb_tool_on", query(btn.dataset.cmd));
        });
        document.querySelectorAll(".wb_sidebar_right .wb_tool[data-cmd-state]").forEach(btn => {
            btn.classList.toggle("wb_tool_on", query(btn.dataset.cmdState));
        });
        const alignIcon = $("wb_align_btn").querySelector("i");
        alignIcon.className = query("justifyCenter") ? "fas fa-align-center" : query("justifyRight") ? "fas fa-align-right" : "fas fa-align-left";
    }

    // Buttons der rechten Leiste dürfen den Fokus nicht aus dem Text nehmen
    document.querySelectorAll(".wb_sidebar_right button").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault());
    });

    document.querySelectorAll(".wb_sidebar_right [data-cmd]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec(btn.dataset.cmd);
            if (btn.closest(".wb_pop")) closePopovers();
        });
    });
    document.querySelectorAll("[data-size]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec("fontSize", btn.dataset.size);
            closePopovers();
        });
    });
    $("wb_underline_toggle").addEventListener("click", () => {
        exec("underline");
        closePopovers();
    });
    document.querySelector('[data-highlight="transparent"]').addEventListener("click", () => {
        exec("hiliteColor", "transparent");
        $("wb_highlight_swatch").style.background = "";
        closePopovers();
    });

    renderSwatches(document.querySelector('[data-color-target="underline"]'), UNDERLINE_COLORS, (color) => {
        applyColoredUnderline(color);
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="foreColor"]'), TEXT_COLORS, (color) => {
        exec("foreColor", color);
        $("wb_textcolor_swatch").style.background = color;
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="hiliteColor"]'), HIGHLIGHT_COLORS, (color) => {
        exec("hiliteColor", color);
        $("wb_highlight_swatch").style.background = color;
        closePopovers();
    });

    // =====================================================================================================
    //                                      Pop-ups
    // =====================================================================================================

    function closePopovers(except) {
        document.querySelectorAll(".wb_pop.wb_pop_open").forEach(p => {
            if (p !== except) p.classList.remove("wb_pop_open");
        });
        document.querySelectorAll("[data-pop].wb_pop_trigger_open").forEach(b => {
            if (!except || b.dataset.pop !== except.id) b.classList.remove("wb_pop_trigger_open");
        });
    }

    document.querySelectorAll("[data-pop]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const pop = $(btn.dataset.pop);
            closePopovers(pop);
            const open = pop.classList.toggle("wb_pop_open");
            btn.classList.toggle("wb_pop_trigger_open", open);
        });
    });

    // =====================================================================================================
    //                                      Kopfzeile: Datum, Thema, Tags, Info
    // =====================================================================================================

    $("wb_date").value = window.VZ.toIso ? window.VZ.toIso(new Date()) : new Date().toISOString().slice(0, 10);
    ["wb_date", "wb_theme"].forEach(id => $(id).addEventListener("input", markDirty));

    function renderTags() {
        const box = $("wb_tags");
        box.querySelectorAll(".wb_tag_chip").forEach(c => c.remove());
        const input = $("wb_tag_input");
        tags.forEach((tag, i) => {
            const chip = el("span", "vz_tag wb_tag_chip", "#" + tag);
            const remove = el("button", "wb_tag_remove");
            remove.type = "button";
            remove.title = "Tag entfernen";
            remove.appendChild(iconEl("fas fa-xmark"));
            remove.addEventListener("click", () => {
                tags.splice(i, 1);
                renderTags();
                markDirty();
            });
            chip.appendChild(remove);
            box.insertBefore(chip, input);
        });
        input.placeholder = tags.length ? "" : "Tags";
    }

    function addTagFromInput() {
        const input = $("wb_tag_input");
        const parts = input.value.split(",").map(t => t.trim().replace(/^#+/, "")).filter(Boolean);
        input.value = "";
        let added = false;
        parts.forEach(tag => {
            if (tags.length >= 10) return showToast("Maximal 10 Tags.", "info");
            if (!tags.some(t => t.toLowerCase() === tag.toLowerCase())) {
                tags.push(tag.slice(0, 24));
                added = true;
            }
        });
        if (added) {
            renderTags();
            markDirty();
        }
    }

    $("wb_tag_input").addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addTagFromInput();
        } else if (e.key === "Backspace" && !e.target.value && tags.length) {
            tags.pop();
            renderTags();
            markDirty();
        }
    });
    $("wb_tag_input").addEventListener("blur", addTagFromInput);
    $("wb_tags").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("wb_tag_input").focus(); });

    // Info-Anzeige: alle Erklärungen auf einmal einblenden
    $("wb_info_btn").addEventListener("click", () => {
        const on = page.classList.toggle("wb_info_mode");
        $("wb_info_btn").classList.toggle("wb_tool_on", on);
        $("wb_info_btn").setAttribute("aria-pressed", on);
    });

    // Speichern folgt in einem späteren Schritt
    ["wb_save_btn", "wb_save_as_btn"].forEach(id => {
        $(id).addEventListener("click", () => showToast("Speichern wird im nächsten Schritt eingebaut.", "info"));
    });

    // =====================================================================================================
    //                                      Globale Events
    // =====================================================================================================

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    // Klick außerhalb eines Elements -> Auswahl aufheben (Leisten & Pop-ups ausgenommen)
    document.addEventListener("pointerdown", (e) => {
        const t = e.target;
        if (!t.closest(".wb_pop_wrap")) closePopovers();
        if (t.closest(".wb_el, .wb_el_toolbar, .wb_sidebar, .modal_overlay")) return;
        deselect();
    });

    doc.addEventListener("input", markDirty);
    scroll.addEventListener("scroll", () => { if (selectedId) updateToolbar(); });
    window.addEventListener("resize", () => {
        updateBoardSize();
        updateToolbar();
    });

    document.addEventListener("keydown", (e) => {
        const target = e.target;
        const typing = target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

        if (e.key === "Escape") {
            if (editingId) { stopEdit(); return; }
            if (tool.name !== "select") { setTool("select"); return; }
            deselect();
            closePopovers();
            return;
        }
        if (typing) return;

        const data = byId(selectedId);
        if (data && (e.key === "Delete" || e.key === "Backspace")) {
            e.preventDefault();
            removeElement(data.id);
        } else if (data && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
            e.preventDefault();
            duplicateElement(data.id);
        } else if (data && e.key.startsWith("Arrow")) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            if (e.key === "ArrowLeft") data.x = Math.max(0, data.x - step);
            if (e.key === "ArrowRight") data.x += step;
            if (e.key === "ArrowUp") data.y = Math.max(0, data.y - step);
            if (e.key === "ArrowDown") data.y += step;
            updateNode(data);
            updateToolbar();
            markDirty();
        } else if (data && e.key === "Enter" && hasText(data)) {
            e.preventDefault();
            startEdit(data.id);
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            const key = e.key.toLowerCase();
            if (key === "v") setTool("select");
            if (key === "n") setTool("sticky", { color: stickyColor });
            if (key === "t") setTool("text");
        }
    });

    // Warnung beim Verlassen, solange noch nicht gespeichert werden kann
    window.addEventListener("beforeunload", (e) => {
        if (!dirty) return;
        e.preventDefault();
        e.returnValue = "";
    });

    // =====================================================================================================
    //                                      Notiz laden (?note=<id>) & Zustand
    // =====================================================================================================

    function loadNoteFromUrl() {
        const id = new URLSearchParams(window.location.search).get("note");
        if (!id || !window.VZ.store) return;
        const note = window.VZ.store.notes.find(n => String(n.id) === id);
        if (!note) return showToast("Die Notiz wurde nicht gefunden.", "error");

        if (note.date) $("wb_date").value = note.date;
        $("wb_theme").value = note.theme || "";
        tags = [...(note.tags || [])];
        renderTags();
        doc.innerHTML = window.VZ.sanitizeHtml(note.content || "");
        (note.board?.elements || []).forEach(saved => {
            if (saved.type === "image" && !/^data:image\//.test(saved.src || "")) return;
            if (saved.type === "shape" && !SHAPES[saved.shape]) return;
            addElement(saved);
        });
        dirty = false;
        showToast(`Notiz „${note.theme || "Ohne Thema"}“ geladen.`, "success");
    }

    // Für das spätere Speichern
    window.WB = {
        getState() {
            stopEdit();
            return {
                date: $("wb_date").value,
                theme: $("wb_theme").value.trim(),
                tags: [...tags],
                content: doc.innerHTML,
                board: { elements: elements.map(e => ({ ...e })) },
            };
        },
    };

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    $("wb_sticky_swatch").style.background = stickyColor;
    setTool("select");
    renderTags();
    updateBoardSize();
    loadNoteFromUrl();
})();
