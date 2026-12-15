/* =======================================================================================================
                                    Noteboard (noteboard.html)
   -------------------------------------------------------------------------------------------------------
   Dokument-Modus: Der Nutzer schreibt ganz normal von oben nach unten (#document_noteboard, contenteditable).
   Whiteboard-Elemente (Notizblatt, Textfeld, Form, Bild) liegen frei platzierbar darüber (#layer_noteboard),
   lassen sich verschieben, skalieren, drehen und einfärben.

   Speichern: "Speichern" schickt die Notiz an den Server (Archiv bzw. ihr Ordner), "Speichern unter" fragt nach
   dem Ordner (neue Ordner legt der Server an). Bilder werden dort zu Dateien, die Antwort enthält ihre URLs.
   Ungespeicherte Änderungen werden laufend als Entwurf im localStorage dieses Geräts gesichert
   (STORAGE.noteDraft) und beim nächsten Öffnen wiederhergestellt – beim Verlassen geht also nichts verloren.

   Zustand eines Elements (siehe snapshot()):
     { id, type: "sticky" | "text" | "shape" | "image", x, y, w, h, rot, z,
       color, shape, html, src, iw, ih }
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_noteboard");
    if (!page || !window.VZ) return; // Nur auf dem Noteboard ausführen

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm, STORAGE, loadJson, saveJson } = window.VZ;

    // Demo-Modus (Tools-Seite, eingebettet): alles ausprobierbar, aber NICHTS wird gespeichert (kein localStorage)
    const DEMO = page.dataset.demo === "true";
    const DEMO_HINT = "Demo: Hier wird nichts gespeichert – melde dich an, um Notizen zu speichern.";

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

    const SHAPES = window.VZ.SHAPES;   // Formen und ihr SVG liegen in notizen_base.js (auch für die Vorschau)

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

    const scroll = $("scroll_noteboard");
    const board = $("board_noteboard");
    const doc = $("document_noteboard");
    const layer = $("layer_noteboard");
    const toolbar = $("el_toolbar_noteboard");
    const statusBar = $("status_noteboard");

    let elements = [];               // Datenmodell aller Elemente
    const nodes = new Map();         // id -> DOM-Knoten
    let nextId = 1;
    let selectedId = null;
    let editingId = null;
    let tool = { name: "select" };   // { name: "select" | "sticky" | "text" | "shape", color, shape }
    let stickyColor = STICKY_COLORS[5];
    let tags = [];
    let dirty = false;
    let currentNoteId = null;        // ID der gespeicherten Notiz, die gerade bearbeitet wird
    let currentFolder = null;        // Ordner dieser Notiz
    let draftOk = true;              // false, wenn der Entwurf nicht gesichert werden konnte (Speicher voll)
    let draftTimer = null;
    let changeCount = 0;             // Zählt Änderungen – so merkt saveNote(), ob während des Speicherns weitergeschrieben wurde
    let saving = false;
    let savedRange = null;           // Letzte Textauswahl (für die Formatierungs-Buttons)

    const byId = (id) => elements.find(e => e.id === id);
    const hasText = (data) => data.type === "sticky" || data.type === "text" || (data.type === "shape" && SHAPES[data.shape].closed);
    const isHexColor = (c) => /^#[0-9a-f]{3,8}$/i.test(c || "");
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

    function markDirty() {
        dirty = true;
        changeCount++;
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 600); // Entwurf kurz nach der letzten Änderung sichern
    }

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
            const sw = el("button", "swatch_noteboard");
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
        statusBar.classList.toggle("hidden_base", !text);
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
        const node = el("div", `el_noteboard type_${data.type}_noteboard`);
        node.dataset.id = data.id;

        const body = el("div", "el_body_noteboard");
        node.appendChild(body);

        if (data.type === "image") {
            const img = el("img");
            img.src = data.src;
            img.alt = "Bild";
            img.draggable = false;
            body.appendChild(img);
        } else {
            if (data.type === "shape") body.appendChild(el("div", "el_svg_noteboard"));
            if (hasText(data)) {
                const text = el("div", "el_text_noteboard" + (data.type === "shape" ? " el_label_noteboard" : ""));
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
            const handle = el("span", `handle_noteboard handle_${pos}_noteboard`);
            handle.dataset.handle = pos;
            node.appendChild(handle);
        });
        const rotate = el("span", "handle_rotate_noteboard");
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
        const body = node.querySelector(".el_body_noteboard");
        if (data.type === "sticky") body.style.background = color;
        if (data.type === "text") node.style.color = color;
        if (data.type === "shape") node.querySelector(".el_svg_noteboard").innerHTML = window.VZ.shapeSvg(data.shape, data.w, data.h, color);
    }

    // Textfelder wachsen mit ihrem Inhalt nach unten
    function autoGrow(data) {
        const text = nodes.get(data.id).querySelector(".el_text_noteboard");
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
        nodes.get(selectedId)?.classList.remove("selected_noteboard");
        selectedId = id;
        nodes.get(id)?.classList.add("selected_noteboard");
        renderToolbarColors();
        updateToolbar();
    }

    function deselect() {
        stopEdit();
        nodes.get(selectedId)?.classList.remove("selected_noteboard");
        selectedId = null;
        toolbar.classList.add("hidden_base");
    }

    function startEdit(id) {
        const data = byId(id);
        if (!data || !hasText(data)) return;
        select(id);
        if (editingId === id) return;
        stopEdit();
        editingId = id;
        const node = nodes.get(id);
        const text = node.querySelector(".el_text_noteboard");
        node.classList.add("editing_noteboard");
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
        const text = node.querySelector(".el_text_noteboard");
        node.classList.remove("editing_noteboard");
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
        if (!handle && editingId === data.id && e.target.closest(".el_text_noteboard")) return;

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
        node.classList.add("dragging_noteboard");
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
        nodes.get(data.id)?.classList.remove("dragging_noteboard");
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
        $("el_colors_noteboard").classList.toggle("hidden_base", isImage);
        $("el_custom_color_noteboard").closest("label").classList.toggle("hidden_base", isImage);
        $("el_color_sep_noteboard").classList.toggle("hidden_base", isImage);
        if (isImage) return;

        const colors = data.type === "sticky" ? STICKY_COLORS : ELEMENT_COLORS;
        renderSwatches($("el_colors_noteboard"), colors, (color) => setElementColor(data, color));
        $("el_custom_color_noteboard").value = toSixDigitHex(data.color);
        markActiveSwatch();
    }

    function markActiveSwatch() {
        const data = byId(selectedId);
        if (!data) return;
        $("el_colors_noteboard").querySelectorAll(".swatch_noteboard").forEach(sw => {
            sw.classList.toggle("swatch_active_noteboard", sw.dataset.color.toLowerCase() === (data.color || "").toLowerCase());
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
        if (!node) return toolbar.classList.add("hidden_base");
        toolbar.classList.remove("hidden_base");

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
    $("el_custom_color_noteboard").addEventListener("input", (e) => {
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
        board.classList.toggle("placing_noteboard", name !== "select");
        document.querySelectorAll("[data-tool]").forEach(btn => btn.classList.toggle("tool_on_noteboard", btn.dataset.tool === name));
        setStatus(name === "shape" ? STATUS_TEXT.shape.replace("die Form", `„${SHAPES[options.shape].label}“`) : STATUS_TEXT[name]);
        $("sticky_swatch_noteboard").style.background = stickyColor;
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
    renderSwatches($("sticky_colors_noteboard"), STICKY_COLORS, (color) => {
        stickyColor = color;
        closePopovers();
        setTool("sticky", { color });
    });
    $("sticky_custom_noteboard").addEventListener("change", (e) => {
        stickyColor = e.target.value;
        closePopovers();
        setTool("sticky", { color: stickyColor });
    });

    Object.entries(SHAPES).forEach(([key, def]) => {
        const btn = el("button", "pop_btn_noteboard");
        btn.type = "button";
        btn.append(iconEl(def.icon), document.createTextNode(" " + def.label));
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
            closePopovers();
            setTool("shape", { shape: key });
        });
        $("shape_list_noteboard").appendChild(btn);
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

    $("image_btn_noteboard").addEventListener("click", () => {
        closePopovers();
        $("image_input_noteboard").click();
    });
    $("image_input_noteboard").addEventListener("change", (e) => {
        insertImage(e.target.files[0]);
        e.target.value = "";
    });

    // =====================================================================================================
    //                    Word-Datei (.docx) einlesen – nur der Inhalt wird ins Dokument kopiert
    // =====================================================================================================

    // mammoth.js erst beim ersten Gebrauch laden (ca. 400 KB, liegt lokal im Projekt)
    let mammothLaden = null;
    function ladeMammoth() {
        if (window.mammoth) return Promise.resolve(window.mammoth);
        if (!mammothLaden) {
            mammothLaden = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = $("word_btn_noteboard").dataset.src;
                script.onload = () => resolve(window.mammoth);
                script.onerror = () => { mammothLaden = null; reject(new Error("mammoth")); };
                document.head.appendChild(script);
            });
        }
        return mammothLaden;
    }

    // Fügt HTML an der Cursor-Position im Dokument ein, sonst am Ende des Dokuments
    function insertIntoDocument(html) {
        const host = savedRange && editableHost(savedRange.startContainer);
        if (host === doc && savedRange.startContainer.isConnected) {
            doc.focus({ preventScroll: true });
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(savedRange);
            document.execCommand("insertHTML", false, html);
        } else {
            doc.insertAdjacentHTML("beforeend", html);
        }
        markDirty();
    }

    // Cursor an den Anfang eines Knotens setzen (z. B. in eine Tabellenzelle)
    function placeCaret(node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        savedRange = range.cloneRange();
    }

    // =====================================================================================================
    //                                      Tabellen (im Dokument)
    // =====================================================================================================

    const TABLE_MAX_COLS = 20;
    const TABLE_MAX_ROWS = 100;

    function newCell(tag) {
        const cell = document.createElement(tag);
        cell.innerHTML = "<br>";                       // damit der Cursor in leere Zellen gesetzt werden kann
        return cell;
    }

    // Zelle, in der der Cursor gerade steht (nur Tabellen im Dokument)
    function currentCell() {
        const node = savedRange && savedRange.startContainer;
        const elNode = node && (node.nodeType === 3 ? node.parentElement : node);
        const cell = elNode && elNode.closest("td, th");
        return cell && doc.contains(cell) ? cell : null;
    }

    function updateTableMenu() {
        const cell = currentCell();
        $("table_actions_noteboard").classList.toggle("table_disabled_noteboard", !cell);
        $("table_hint_noteboard").classList.toggle("hidden_base", !!cell);
    }

    function insertTable() {
        const cols = clamp(parseInt($("table_cols_noteboard").value, 10) || 3, 1, TABLE_MAX_COLS);
        const rows = clamp(parseInt($("table_rows_noteboard").value, 10) || 3, 1, TABLE_MAX_ROWS);
        const head = $("table_head_noteboard").checked;
        $("table_cols_noteboard").value = cols;
        $("table_rows_noteboard").value = rows;

        const table = document.createElement("table");
        table.dataset.neu = "1";
        for (let r = 0; r < rows; r++) {
            const tr = document.createElement("tr");
            for (let c = 0; c < cols; c++) tr.appendChild(newCell(head && r === 0 ? "th" : "td"));
            table.appendChild(tr);
        }
        if (currentCell()) savedRange = null;          // keine Tabelle in der Tabelle -> ans Ende
        insertIntoDocument(table.outerHTML + "<p><br></p>");

        const inserted = doc.querySelector('table[data-neu="1"]');
        if (inserted) {
            inserted.removeAttribute("data-neu");
            doc.focus({ preventScroll: true });
            placeCaret(inserted.querySelector("td, th"));
            inserted.scrollIntoView({ block: "nearest" });
        }
        closePopovers();
        showToast(`Tabelle mit ${cols} × ${rows} eingefügt. Erweitern über das Tabellen-Icon oder mit Tab in der letzten Zelle.`, "success");
    }

    function addRow(cell, below) {
        const tr = cell.parentElement;
        const table = tr.closest("table");
        if (table.rows.length >= TABLE_MAX_ROWS) return showToast(`Höchstens ${TABLE_MAX_ROWS} Zeilen.`, "info");
        const count = Math.max(...[...table.rows].map(r => r.cells.length));
        const row = document.createElement("tr");
        for (let i = 0; i < count; i++) row.appendChild(newCell("td"));
        tr.parentNode.insertBefore(row, below ? tr.nextSibling : tr);
        return row;
    }

    function addColumn(cell, right) {
        const table = cell.closest("table");
        if (Math.max(...[...table.rows].map(r => r.cells.length)) >= TABLE_MAX_COLS) {
            return showToast(`Höchstens ${TABLE_MAX_COLS} Spalten.`, "info");
        }
        const index = cell.cellIndex + (right ? 1 : 0);
        [...table.rows].forEach(row => {
            const tag = row.cells[0] && row.cells[0].tagName === "TH" ? "th" : "td";
            row.insertBefore(newCell(tag), row.cells[index] || null);
        });
    }

    function tableAction(action) {
        const cell = currentCell();
        if (!cell) return showToast("Klicke zuerst in eine Tabellenzelle.", "info");
        const tr = cell.parentElement;
        const table = cell.closest("table");
        const index = cell.cellIndex;
        let focus = cell;

        if (action === "row_above" || action === "row_below") {
            const row = addRow(cell, action === "row_below");
            if (row) focus = row.cells[Math.min(index, row.cells.length - 1)];
        } else if (action === "col_left" || action === "col_right") {
            addColumn(cell, action === "col_right");
            focus = tr.cells[action === "col_right" ? index + 1 : index] || cell;
        } else if (action === "row_delete") {
            if (table.rows.length === 1) return tableAction("table_delete");
            const next = tr.nextElementSibling || tr.previousElementSibling;
            tr.remove();
            focus = next && next.cells[Math.min(index, next.cells.length - 1)];
        } else if (action === "col_delete") {
            if (Math.max(...[...table.rows].map(r => r.cells.length)) === 1) return tableAction("table_delete");
            [...table.rows].forEach(row => row.cells[Math.min(index, row.cells.length - 1)]?.remove());
            [...table.rows].forEach(row => { if (!row.cells.length) row.remove(); });
            focus = tr.isConnected ? tr.cells[Math.min(index, tr.cells.length - 1)] : null;
        } else if (action === "table_delete") {
            const after = table.nextElementSibling;
            table.remove();
            focus = after && doc.contains(after) ? after : null;
        }

        markDirty();
        if (focus && focus.isConnected) {
            doc.focus({ preventScroll: true });
            placeCaret(focus);
        } else {
            savedRange = null;
        }
        updateTableMenu();
        if (action === "table_delete") closePopovers();
    }

    $("table_btn_noteboard").addEventListener("click", updateTableMenu);
    $("table_insert_noteboard").addEventListener("click", insertTable);
    [$("table_cols_noteboard"), $("table_rows_noteboard")].forEach(input => {
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); insertTable(); } });
    });
    document.querySelectorAll("[data-table]").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault());   // Cursor in der Zelle behalten
        btn.addEventListener("click", () => tableAction(btn.dataset.table));
    });

    // Tab / Umschalt+Tab springt zwischen den Zellen; Tab in der letzten Zelle hängt eine neue Zeile an
    doc.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        const sel = window.getSelection();
        if (!sel.rangeCount) return;
        savedRange = sel.getRangeAt(0).cloneRange();
        const cell = currentCell();
        if (!cell) return;
        e.preventDefault();
        const cells = [...cell.closest("table").querySelectorAll("td, th")];
        const i = cells.indexOf(cell);
        let target = cells[i + (e.shiftKey ? -1 : 1)];
        if (!target && !e.shiftKey) {
            const row = addRow(cells[cells.length - 1], true);
            target = row && row.cells[0];
            if (target) markDirty();
        }
        if (target) placeCaret(target);
    });

    async function importWord(file) {
        if (!file) return;
        if (!/\.docx$/i.test(file.name)) {
            return showToast("Bitte eine .docx-Datei wählen. Alte .doc-Dateien vorher in Word als .docx speichern.", "error");
        }
        setStatus("Word-Datei wird eingelesen …");
        let bilder = 0, bilderFehler = 0;
        try {
            const mammoth = await ladeMammoth();
            const ergebnis = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
                // Bilder wie beim Bild-Werkzeug verkleinern (max. 1280×720, kleinstes Format)
                convertImage: mammoth.images.imgElement(async (image) => {
                    try {
                        const blob = new Blob([await image.read()], { type: image.contentType });
                        const bild = await compressImage(blob);
                        bilder++;
                        return { src: bild.src };
                    } catch {
                        bilderFehler++;                    // z. B. EMF/WMF-Grafiken, die der Browser nicht kennt
                        return { src: "" };
                    }
                }),
            });

            const tmp = document.createElement("div");
            tmp.innerHTML = window.VZ.sanitizeHtml(ergebnis.value);
            tmp.querySelectorAll('img[src=""], img:not([src])').forEach(img => img.remove());
            if (!tmp.textContent.trim() && !tmp.querySelector("img")) {
                setStatus("");
                return showToast("Die Word-Datei enthält keinen Text.", "info");
            }
            insertIntoDocument(tmp.innerHTML);
            setStatus("");

            let meldung = `„${file.name}“ eingefügt`;
            if (bilder) meldung += ` – ${bilder} ${bilder === 1 ? "Bild" : "Bilder"}`;
            if (bilderFehler) meldung += `, ${bilderFehler} ${bilderFehler === 1 ? "Grafik" : "Grafiken"} nicht lesbar`;
            showToast(meldung, bilderFehler ? "info" : "success");
        } catch {
            setStatus("");
            showToast("Die Word-Datei konnte nicht gelesen werden.", "error");
        }
    }

    $("word_btn_noteboard").addEventListener("click", () => {
        closePopovers();
        $("word_input_noteboard").click();
    });
    $("word_input_noteboard").addEventListener("change", (e) => {
        importWord(e.target.files[0]);
        e.target.value = "";
    });

    // Bild per Drag & Drop auf das Board
    board.addEventListener("dragover", (e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
            e.preventDefault();
            board.classList.add("drop_target_noteboard");
        }
    });
    board.addEventListener("dragleave", (e) => {
        if (!board.contains(e.relatedTarget)) board.classList.remove("drop_target_noteboard");
    });
    board.addEventListener("drop", (e) => {
        board.classList.remove("drop_target_noteboard");
        const word = [...e.dataTransfer.files].find(f => /\.docx?$/i.test(f.name));
        if (word) {
            e.preventDefault();
            // Cursor an die Stelle im Dokument setzen, an der losgelassen wurde
            const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY);
            const range = pos ? document.createRange() : document.caretRangeFromPoint?.(e.clientX, e.clientY);
            if (pos) range.setStart(pos.offsetNode, pos.offset);
            savedRange = range && editableHost(range.startContainer) === doc ? range : null;
            return importWord(word);
        }
        const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        insertImage(file, boardPoint(e));
    });

    // Bild aus der Zwischenablage (Strg+V) als Whiteboard-Element einfügen
    document.addEventListener("paste", (e) => {
        if (!page.contains(e.target) && e.target !== document.body) return;
        if (e.target.closest && e.target.closest(".header_noteboard")) return;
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
        return elNode ? elNode.closest("#document_noteboard, .el_text_noteboard[contenteditable='true']") : null;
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
            const text = nodes.get(data.id).querySelector(".el_text_noteboard");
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
        const elNode = host && host.closest(".el_noteboard");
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
        document.querySelectorAll(".sidebar_right_noteboard .tool_noteboard[data-cmd]").forEach(btn => {
            btn.classList.toggle("tool_on_noteboard", query(btn.dataset.cmd));
        });
        document.querySelectorAll(".sidebar_right_noteboard .tool_noteboard[data-cmd-state]").forEach(btn => {
            btn.classList.toggle("tool_on_noteboard", query(btn.dataset.cmdState));
        });
        const alignIcon = $("align_btn_noteboard").querySelector("i");
        alignIcon.className = query("justifyCenter") ? "fas fa-align-center" : query("justifyRight") ? "fas fa-align-right" : "fas fa-align-left";
    }

    // Buttons der rechten Leiste dürfen den Fokus nicht aus dem Text nehmen
    document.querySelectorAll(".sidebar_right_noteboard button").forEach(btn => {
        btn.addEventListener("mousedown", (e) => e.preventDefault());
    });

    document.querySelectorAll(".sidebar_right_noteboard [data-cmd]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec(btn.dataset.cmd);
            if (btn.closest(".pop_noteboard")) closePopovers();
        });
    });
    document.querySelectorAll("[data-size]").forEach(btn => {
        btn.addEventListener("click", () => {
            exec("fontSize", btn.dataset.size);
            closePopovers();
        });
    });
    $("underline_toggle_noteboard").addEventListener("click", () => {
        exec("underline");
        closePopovers();
    });
    document.querySelector('[data-highlight="transparent"]').addEventListener("click", () => {
        exec("hiliteColor", "transparent");
        $("highlight_swatch_noteboard").style.background = "";
        closePopovers();
    });

    renderSwatches(document.querySelector('[data-color-target="underline"]'), UNDERLINE_COLORS, (color) => {
        applyColoredUnderline(color);
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="foreColor"]'), TEXT_COLORS, (color) => {
        exec("foreColor", color);
        $("textcolor_swatch_noteboard").style.background = color;
        closePopovers();
    });
    renderSwatches(document.querySelector('[data-color-target="hiliteColor"]'), HIGHLIGHT_COLORS, (color) => {
        exec("hiliteColor", color);
        $("highlight_swatch_noteboard").style.background = color;
        closePopovers();
    });

    // =====================================================================================================
    //                                      Pop-ups
    // =====================================================================================================

    function closePopovers(except) {
        document.querySelectorAll(".pop_noteboard.pop_open_noteboard").forEach(p => {
            if (p !== except) p.classList.remove("pop_open_noteboard");
        });
        document.querySelectorAll("[data-pop].pop_trigger_open_noteboard").forEach(b => {
            if (!except || b.dataset.pop !== except.id) b.classList.remove("pop_trigger_open_noteboard");
        });
    }

    document.querySelectorAll("[data-pop]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const pop = $(btn.dataset.pop);
            closePopovers(pop);
            const open = pop.classList.toggle("pop_open_noteboard");
            btn.classList.toggle("pop_trigger_open_noteboard", open);
        });
    });

    // =====================================================================================================
    //                                      Rechtschreibprüfung (Deutsch / Englisch / Aus)
    // =====================================================================================================
    // Nutzt die Prüfung des Browsers: lang + spellcheck am Board gelten für Dokument UND alle Elemente.
    // Die Wahl wird gemerkt (nicht in der Demo).

    const SPELL_LANGS = { de: "DE", en: "EN", off: "AUS" };

    function applySpell(lang) {
        if (!SPELL_LANGS[lang]) lang = "de";
        board.lang = lang === "off" ? "de" : lang;
        board.spellcheck = lang !== "off";
        $("spell_lang_noteboard").textContent = SPELL_LANGS[lang];
        $("spell_btn_noteboard").classList.toggle("tool_off_noteboard", lang === "off");
        document.querySelectorAll("[data-spell]").forEach(btn => btn.classList.toggle("pop_btn_active_noteboard", btn.dataset.spell === lang));
        // Browser prüft neu, sobald der Text einmal den Fokus wechselt
        const active = document.activeElement;
        if (active && board.contains(active)) {
            const sel = window.getSelection();
            const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
            active.blur();
            active.focus({ preventScroll: true });
            if (range) { sel.removeAllRanges(); sel.addRange(range); }
        }
    }

    document.querySelectorAll("[data-spell]").forEach(btn => {
        btn.addEventListener("click", () => {
            applySpell(btn.dataset.spell);
            if (!DEMO) saveJson(STORAGE.spellLang, btn.dataset.spell);
            closePopovers();
        });
    });

    applySpell(DEMO ? "de" : loadJson(STORAGE.spellLang, "de"));

    // =====================================================================================================
    //                                      Kopfzeile: Datum, Thema, Tags
    // =====================================================================================================

    $("date_noteboard").value = window.VZ.toIso ? window.VZ.toIso(new Date()) : new Date().toISOString().slice(0, 10);
    ["date_noteboard", "theme_noteboard"].forEach(id => $(id).addEventListener("input", markDirty));

    function renderTags() {
        const box = $("tags_noteboard");
        box.querySelectorAll(".tag_chip_noteboard").forEach(c => c.remove());
        const input = $("tag_input_noteboard");
        tags.forEach((tag, i) => {
            const chip = el("span", "tag_base tag_chip_noteboard", "#" + tag);
            const remove = el("button", "tag_remove_noteboard");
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
        const input = $("tag_input_noteboard");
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

    $("tag_input_noteboard").addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addTagFromInput();
        } else if (e.key === "Backspace" && !e.target.value && tags.length) {
            tags.pop();
            renderTags();
            markDirty();
        }
    });
    $("tag_input_noteboard").addEventListener("blur", addTagFromInput);
    $("tags_noteboard").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("tag_input_noteboard").focus(); });

    // =====================================================================================================
    //                                      Entwurf (automatisch) & Speichern
    // =====================================================================================================

    const ARCHIVE = window.VZ.ARCHIVE || "Archiv";
    const timeNow = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

    function setDraftStatus(text, warn = false) {
        $("draft_text_noteboard").textContent = text;
        $("draft_status_noteboard").classList.toggle("draft_warn_noteboard", warn);
    }

    // Aktueller Inhalt, ohne einen laufenden Textbearbeitungs-Modus zu beenden
    function snapshot() {
        return {
            date: $("date_noteboard").value,
            theme: $("theme_noteboard").value.trim(),
            tags: [...tags],
            content: doc.innerHTML,
            board: { width: board.clientWidth, elements: elements.map(e => ({ ...e })) },
        };
    }

    function saveDraft() {
        if (!dirty || DEMO) return;
        draftOk = saveJson(STORAGE.noteDraft, { state: snapshot(), noteId: currentNoteId, folder: currentFolder, savedAt: Date.now() });
        if (draftOk) setDraftStatus(`Entwurf gesichert ${timeNow()}`);
        else setDraftStatus("Entwurf zu groß – bitte speichern!", true);
    }

    function clearDraft() {
        clearTimeout(draftTimer);
        if (DEMO) return;
        localStorage.removeItem(STORAGE.noteDraft);
        draftOk = true;
    }

    // Leert das Board (Dokument, Elemente, Kopfzeile)
    function clearBoard() {
        stopEdit();
        deselect();
        [...nodes.keys()].forEach(id => nodes.get(id).remove());
        nodes.clear();
        elements = [];
        doc.innerHTML = "";
        $("theme_noteboard").value = "";
        $("date_noteboard").value = window.VZ.toIso(new Date());
        tags = [];
        renderTags();
        updateBoardSize();
    }

    // Lädt einen gespeicherten Zustand (Notiz oder Entwurf) auf das Board
    function applyState(state) {
        clearBoard();
        if (state.date) $("date_noteboard").value = state.date;
        $("theme_noteboard").value = state.theme || "";
        tags = [...(state.tags || [])];
        renderTags();
        doc.innerHTML = window.VZ.sanitizeHtml(state.content || "");
        (state.board?.elements || []).forEach(saved => {
            if (saved.type === "image" && !window.VZ.IMAGE_SRC.test(saved.src || "")) return;
            if (saved.type === "shape" && !SHAPES[saved.shape]) return;
            addElement(saved);
        });
        deselect();
    }

    function setCurrentNote(id, folder) {
        currentNoteId = id;
        currentFolder = folder;
        const url = new URL(window.location.href);
        if (id) url.searchParams.set("note", id);
        else url.searchParams.delete("note");
        url.searchParams.delete("ordner");           // Ordner steht ab jetzt in currentFolder bzw. an der Notiz
        history.replaceState(null, "", url);
    }

    async function saveNote(folder) {
        if (DEMO) { showToast(DEMO_HINT, "info"); return false; }
        if (saving) return false;
        stopEdit();
        const state = snapshot();
        if (!state.theme) {
            showToast("Bitte gib ein Thema ein, bevor du speicherst.", "error");
            $("theme_noteboard").focus();
            return false;
        }
        if (!state.date) state.date = window.VZ.toIso(new Date());

        const body = { ...state, folder: folder || currentFolder || ARCHIVE };
        const changesAtStart = changeCount;
        saving = true;
        setDraftStatus("Speichert …");
        try {
            let result;
            try {
                result = currentNoteId
                    ? await window.VZ.api(`${window.VZ.urls.notizen}${currentNoteId}/`, { method: "PUT", body })
                    : await window.VZ.api(window.VZ.urls.notizen, { method: "POST", body });
            } catch (error) {
                if (error.status !== 404 || !currentNoteId) throw error;
                // Notiz wurde inzwischen gelöscht (z. B. in einem anderen Tab) -> als neue Notiz speichern
                result = await window.VZ.api(window.VZ.urls.notizen, { method: "POST", body });
            }
            const note = window.VZ.store.upsert(result.notiz);
            window.VZ.data.ordner = result.ordner;
            applyServerImages(note);
            setCurrentNote(note.id, note.folder);
            if (changeCount === changesAtStart) {
                dirty = false;
                clearDraft();
                setDraftStatus(`Gespeichert ${timeNow()}`);
            } else {
                saveDraft();                         // Während des Speicherns weitergeschrieben -> bleibt Entwurf
            }
            showToast(`Notiz in „${note.folder}“ gespeichert.`, "success");
            return true;
        } catch (error) {
            setDraftStatus("Nicht gespeichert – Entwurf bleibt erhalten", true);
            showToast("Nicht gespeichert: " + error.message, "error");
            return false;
        } finally {
            saving = false;
        }
    }

    // Neue Bilder hat der Server als Dateien abgelegt: deren URLs übernehmen (statt der großen Data-URLs)
    function applyServerImages(note) {
        const serverImages = new Map(((note.board && note.board.elements) || [])
            .filter(e => e.type === "image").map(e => [e.id, e.src]));
        elements.forEach(data => {
            const src = serverImages.get(data.id);
            if (data.type !== "image" || !src || src === data.src) return;
            data.src = src;
            const img = nodes.get(data.id)?.querySelector("img");
            if (img) img.src = src;
        });
        if (doc.innerHTML.includes("data:image") && editingId === null && document.activeElement !== doc) {
            doc.innerHTML = window.VZ.sanitizeHtml(note.content || "");
        }
    }

    // ---------------------------------------------------------------- Speichern unter
    function openSaveAs() {
        if (DEMO) return showToast(DEMO_HINT, "info");
        const folders = ((window.VZ.data && window.VZ.data.ordner) || []).map(f => f.name);
        const select = $("folder_select_noteboard");
        select.innerHTML = "";
        [ARCHIVE, ...folders].forEach(name => {
            const option = el("option", "", name);
            option.value = name;
            select.appendChild(option);
        });
        select.value = currentFolder && [ARCHIVE, ...folders].includes(currentFolder) ? currentFolder : ARCHIVE;
        $("folder_new_noteboard").value = "";
        $("save_as_error_noteboard").classList.add("hidden_base");
        openModal("save_as_modal_noteboard");
    }

    function confirmSaveAs() {
        const error = $("save_as_error_noteboard");
        const newName = $("folder_new_noteboard").value.trim().replace(/\s+/g, " ");
        let folder = $("folder_select_noteboard").value;

        if (newName) {
            // Den neuen Ordner legt der Server beim Speichern an
            const folders = (window.VZ.data && window.VZ.data.ordner) || [];
            const fixedNames = [ARCHIVE, window.VZ.QUICK_FOLDER || "Schnellnotizen"].map(n => n.toLowerCase());
            const exists = fixedNames.includes(newName.toLowerCase()) || folders.some(f => f.name.toLowerCase() === newName.toLowerCase());
            if (exists) {
                error.textContent = "Diesen Ordner gibt es schon – wähle ihn oben aus.";
                error.classList.remove("hidden_base");
                return;
            }
            folder = newName;
        }
        closeModal("save_as_modal_noteboard");
        saveNote(folder);
    }

    // ---------------------------------------------------------------- Neue Notiz
    function newNote() {
        const start = () => {
            clearBoard();
            setCurrentNote(null, null);
            dirty = false;
            clearDraft();
            setDraftStatus("Kein Entwurf");
            doc.focus();
        };
        if (!dirty) return start();
        openConfirm("Neue Notiz beginnen?", "Die aktuellen, nicht gespeicherten Änderungen werden verworfen.", "Verwerfen", start);
    }

    $("save_btn_noteboard").addEventListener("click", () => saveNote());
    $("save_as_btn_noteboard").addEventListener("click", openSaveAs);
    $("save_as_confirm_noteboard").addEventListener("click", confirmSaveAs);
    $("folder_new_noteboard").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmSaveAs(); });
    $("new_btn_noteboard").addEventListener("click", newNote);

    // =====================================================================================================
    //                                      Globale Events
    // =====================================================================================================

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    // Klick außerhalb eines Elements -> Auswahl aufheben (Leisten & Pop-ups ausgenommen)
    document.addEventListener("pointerdown", (e) => {
        const t = e.target;
        if (!t.closest(".pop_wrap_noteboard")) closePopovers();
        if (t.closest(".el_noteboard, .el_toolbar_noteboard, .sidebar_noteboard, .modal_overlay_base")) return;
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

        // Strg+S = Speichern
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            saveNote();
            return;
        }

        if (window.VZ.isModalOpen()) return;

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

    // Beim Verlassen: Entwurf sofort sichern. Nur wenn das nicht klappt (Speicher voll), warnt der Browser.
    window.addEventListener("beforeunload", (e) => {
        if (!dirty || DEMO) return;
        saveDraft();
        if (draftOk) return;
        e.preventDefault();
        e.returnValue = "";
    });

    // =====================================================================================================
    //                                      Notiz laden (?note=<id>) & Zustand
    // =====================================================================================================

    // Beispielinhalt der Demo: zeigt möglichst alle Möglichkeiten auf einmal
    const DEMO_IMAGE = "data:image/svg+xml," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x1="0" x2="1">' +
        '<stop offset="0" stop-color="#a100b8"/><stop offset="1" stop-color="#0077b6"/></linearGradient></defs>' +
        '<rect width="320" height="180" rx="10" fill="url(#g)"/><circle cx="250" cy="55" r="24" fill="#fff59d"/>' +
        '<path d="M0 180 L90 90 L150 140 L210 80 L320 180 Z" fill="#1d1d24" opacity="0.6"/>' +
        '<text x="20" y="40" font-family="sans-serif" font-size="20" font-weight="700" fill="#fff">Bild (max. 1280×720)</text></svg>');

    const DEMO_STATE = {
        date: window.VZ.toIso(new Date()),
        theme: "Noteboard ausprobieren",
        tags: ["Demo", "Ideen"],
        content:
            "<h2>Willkommen im Noteboard 👋</h2>" +
            "<p>Schreib hier wie in einem Dokument. Markiere Text und nutze die <b>rechte Leiste</b>:</p>" +
            "<ul><li><b>Fett</b>, <i>kursiv</i>, <s>durchgestrichen</s>, <u>unterstrichen</u> " +
            "und <span style=\"text-decoration: underline; text-decoration-color: #ff4d6d; text-decoration-thickness: 2px;\">farbig unterstrichen</span></li>" +
            "<li><span style=\"color: #40c9ff;\">Textfarbe</span> und <span style=\"background-color: #fff59d; color: #1d1d24;\">farbiger Hintergrund</span></li>" +
            "<li><font size=\"2\">klein</font>, normal, <font size=\"5\">groß</font> und <font size=\"6\">riesig</font></li></ul>" +
            "<ol><li>Links: Notizblätter, Textfelder, Formen und Bilder hinzufügen</li>" +
            "<li>Elemente anklicken: verschieben, an den Ecken skalieren, oben drehen, einfärben</li>" +
            "<li>Maus kurz über ein Werkzeug halten – zeigt, was es macht</li></ol>" +
            "<p style=\"text-align: center;\">Ausrichtung: mittig …</p><p style=\"text-align: right;\">… oder rechts</p>",
        board: { elements: [
            { type: "sticky", x: 40,  y: 470, w: 200, h: 170, rot: -3, z: 1, color: "#fff59d", html: "Notizblatt 📌<br>Doppelklick zum Schreiben" },
            { type: "sticky", x: 270, y: 490, w: 190, h: 160, rot: 2,  z: 2, color: "#f78fe0", html: "Eigene Farben über die Farbauswahl" },
            { type: "sticky", x: 490, y: 470, w: 190, h: 160, rot: -1, z: 3, color: "#8ab4f8", html: "<b>Fett</b> und <i>kursiv</i> geht auch hier" },
            { type: "text",   x: 720, y: 470, w: 260, h: 60,  rot: 0,  z: 4, color: "#2ee59d", html: "Freies Textfeld – frei platzierbar" },
            { type: "shape",  shape: "rect",       x: 40,  y: 690, w: 200, h: 110, rot: 0, z: 5, color: "#40c9ff", html: "Rechteck mit Text" },
            { type: "shape",  shape: "arrow",      x: 250, y: 725, w: 120, h: 40,  rot: 0, z: 6, color: "#ffffff", html: "" },
            { type: "shape",  shape: "oval",       x: 380, y: 690, w: 180, h: 110, rot: 0, z: 7, color: "#a100b8", html: "Oval" },
            { type: "shape",  shape: "diamond",    x: 590, y: 680, w: 150, h: 130, rot: 0, z: 8, color: "#ffb347", html: "Raute" },
            { type: "shape",  shape: "triangle",   x: 770, y: 680, w: 140, h: 130, rot: 0, z: 9, color: "#2ee59d", html: "" },
            { type: "shape",  shape: "blockarrow", x: 40,  y: 840, w: 180, h: 90,  rot: 0, z: 10, color: "#ff4d6d", html: "Blockpfeil" },
            { type: "shape",  shape: "elbow",      x: 250, y: 830, w: 160, h: 100, rot: 0, z: 11, color: "#e6b3ff", html: "" },
            { type: "shape",  shape: "line",       x: 430, y: 860, w: 160, h: 40,  rot: -12, z: 12, color: "#fff59d", html: "" },
            { type: "image",  x: 620, y: 830, w: 320, h: 180, rot: 0, z: 13, src: DEMO_IMAGE },
        ] },
    };

    function loadInitialState() {
        if (DEMO) {
            applyState(DEMO_STATE);
            dirty = false;
            setDraftStatus("Demo – nichts wird gespeichert", true);
            return;
        }
        const id = new URLSearchParams(window.location.search).get("note");
        const draft = loadJson(STORAGE.noteDraft, null);
        const draftMatches = draft && draft.state && String(draft.noteId || "") === String(id || "");

        if (id) {
            const note = window.VZ.store.notes.find(n => String(n.id) === id);
            if (!note) {
                setCurrentNote(null, null);
                return showToast("Die Notiz wurde nicht gefunden.", "error");
            }
            currentNoteId = note.id;
            currentFolder = note.folder;
            if (draftMatches) {
                applyState(draft.state);
                dirty = true;
                setDraftStatus("Entwurf wiederhergestellt");
                return showToast(`Ungespeicherte Änderungen an „${note.theme || "Ohne Thema"}“ wiederhergestellt.`, "info");
            }
            applyState(note);
            dirty = false;
            setDraftStatus("Gespeichert");
            return showToast(`Notiz „${note.theme || "Ohne Thema"}“ geladen.`, "success");
        }

        if (draftMatches) {
            currentFolder = draft.folder || null;
            applyState(draft.state);
            dirty = true;
            setDraftStatus("Entwurf wiederhergestellt");
            showToast("Dein letzter Entwurf wurde wiederhergestellt.", "info");
        }

        // Neue Notiz aus einem Ordner heraus (ordner.html -> ?ordner=Name): dort speichern
        const ordner = new URLSearchParams(window.location.search).get("ordner");
        const vorhanden = ((window.VZ.data && window.VZ.data.ordner) || []).find(f => f.name === ordner);
        if (vorhanden) {
            currentFolder = vorhanden.name;
            if (!draftMatches) showToast(`Neue Notiz – wird im Ordner „${vorhanden.name}“ gespeichert.`, "info");
        }
    }

    // Geteilte Notiz eines Freundes öffnen (Einstellungen -> "Im Noteboard öffnen", ?geteilt=<id>):
    // wird eine neue, noch nicht gespeicherte Notiz mit dem Datum, an dem sie angekommen ist.
    async function openSharedFromUrl() {
        const id = new URLSearchParams(window.location.search).get("geteilt");
        if (!id || DEMO) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("geteilt");
        history.replaceState(null, "", url);

        let shared;
        try {
            shared = (await window.VZ.api(`${window.VZ.urls.geteilt}${encodeURIComponent(id)}/`)).geteilt;
        } catch (error) {
            return showToast("Geteilte Notiz nicht gefunden: " + error.message, "error");
        }
        const from = shared.von.split("#")[0];
        const apply = () => {
            setCurrentNote(null, null);
            applyState({ ...shared, date: shared.erhalten.slice(0, 10) });
            dirty = true;
            saveDraft();
            showToast(`„${shared.theme}“ von ${from.charAt(0).toUpperCase() + from.slice(1)} geöffnet – mit „Speichern“ landet sie in deinen Notizen.`, "info");
        };
        if (!dirty) return apply();
        openConfirm("Entwurf ersetzen?", "Du hast noch ungespeicherte Änderungen. Sie werden durch die geteilte Notiz ersetzt.", "Ersetzen", apply);
    }

    // Für andere Skripte / spätere Backend-Anbindung
    window.WB = { getState() { stopEdit(); return snapshot(); } };

    // =====================================================================================================
    //                                      Start
    // =====================================================================================================

    $("sticky_swatch_noteboard").style.background = stickyColor;
    setTool("select");
    renderTags();
    updateBoardSize();
    loadInitialState();
    openSharedFromUrl();
})();
