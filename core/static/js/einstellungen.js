/* =======================================================================================================
                                    Einstellungen (einstellungen.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus base.js (Modals, Bestätigung, Toast, API).
   Alles liegt pro Benutzer auf dem Server (core/api.py) und kommt beim Seitenaufruf mit (VZ.data):
     freunde : { freunde: [{ id: "sarah#1024", seit: "YYYY-MM-DD" }], eingehend: [id], ausgehend: [id] }
     geteilt : [{ id, von: "sarah#1024", date, theme, tags, erhalten: "YYYY-MM-DDTHH:MM…", neu: bool }]
               – Notizen, die Freunde geschickt haben; stehen unter dem jeweiligen Freund (Vorschau über notizen_base.js)
     profil  : { stadt, bundesland ("" = nur bundesweit), avatar (URL oder ""), abo_gekuendigt, ... }
   Konto (Username/E-Mail) und Passwort werden über eigene Endpunkte geändert.
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("page_einstellungen");
    if (!page || !window.VZ) return; // Nur auf der Einstellungsseite ausführen

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm, api, urls } = window.VZ;
    const profil = (window.VZ.data && window.VZ.data.profil) || {};

    let OWN_ID = (page.dataset.userId || "").toLowerCase();
    const USER_ID_PATTERN = /^[a-z0-9_.-]{2,20}#\d{1,6}$/i;
    const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,20}$/;
    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    // =====================================================================================================
    //                                      Speicher
    // =====================================================================================================

    let friends = [];
    let requests = { incoming: [], outgoing: [] };
    let shared = (window.VZ.data && window.VZ.data.geteilt) || [];

    // Antwort des Servers ({ freunde, eingehend, ausgehend }) übernehmen
    function applyFriends(data) {
        friends = data.freunde || [];
        // Beim Entfernen eines Freundes löscht der Server die geteilten Notizen zwischen euch
        shared = shared.filter(s => friends.some(f => f.id === s.von));
        requests = { incoming: data.eingehend || [], outgoing: data.ausgehend || [] };
        renderFriends();
    }

    async function friendAction(aktion, id) {
        applyFriends(await api(urls.freunde, { method: "POST", body: { aktion, user_id: id } }));
    }

    const formatDate = (iso) => iso ? iso.split("-").reverse().join(".") : "";

    // =====================================================================================================
    //                                      Avatare
    // =====================================================================================================

    // Erzeugt aus einem Namen immer dieselbe Farbe
    function hueFor(text) {
        let hash = 0;
        for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
        return hash;
    }

    function displayName(id) {
        const [name, number] = id.split("#");
        return { name: name.charAt(0).toUpperCase() + name.slice(1), number };
    }

    function createAvatar(id, sizeClass = "") {
        const avatar = el("span", "avatar_einstellungen " + sizeClass, displayName(id).name.charAt(0));
        const hue = hueFor(id);
        avatar.style.background = `linear-gradient(-45deg, hsl(${hue}, 70%, 40%), hsl(${(hue + 60) % 360}, 75%, 50%))`;
        return avatar;
    }

    // =====================================================================================================
    //                                      UserID kopieren
    // =====================================================================================================

    async function copyText(text, message) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const tmp = el("textarea");
            tmp.value = text;
            document.body.appendChild(tmp);
            tmp.select();
            document.execCommand("copy");
            tmp.remove();
        }
        showToast(message, "success");
    }

    // =====================================================================================================
    //                                      Freunde
    // =====================================================================================================

    function renderFriends() {
        // Zähler & Badge
        $("friend_count_einstellungen").textContent = friends.length === 1 ? "1 Freund" : `${friends.length} Freunde`;
        const badge = $("request_badge_einstellungen");
        badge.textContent = String(requests.incoming.length);
        badge.classList.toggle("hidden_base", !requests.incoming.length);

        // Eingehende Anfragen
        const requestList = $("requests_list_einstellungen");
        requestList.innerHTML = "";
        $("requests_section_einstellungen").classList.toggle("hidden_base", !requests.incoming.length);
        requests.incoming.forEach(id => {
            requestList.appendChild(createPersonRow(id, "Möchte mit dir befreundet sein", "status_request_einstellungen", [
                ["fas fa-check", "Annehmen", () => acceptRequest(id), "accept_btn_einstellungen"],
                ["fas fa-xmark", "Ablehnen", () => declineRequest(id), "icon_btn_danger_base"],
            ], true));
        });

        // Freundesliste
        const friendList = $("friends_list_einstellungen");
        friendList.innerHTML = "";
        if (!friends.length) {
            friendList.appendChild(el("p", "empty_einstellungen", "Noch keine Freunde – füge jemanden über seine UserID hinzu."));
        }
        // Alphabetisch
        [...friends]
            .sort((a, b) => a.id.localeCompare(b.id))
            .forEach(friend => {
                const wrap = el("div", "friend_wrap_einstellungen");
                wrap.appendChild(createPersonRow(friend.id, `befreundet seit ${formatDate(friend.seit)}`,
                    "status_friend_einstellungen", [
                        ["fas fa-trash", "Löschen", () => confirmRemoveFriend(friend), "icon_btn_danger_base", true],
                    ], false, false));
                const fromFriend = shared.filter(s => s.von === friend.id);
                if (fromFriend.length) wrap.appendChild(createSharedList(fromFriend));
                friendList.appendChild(wrap);
            });

        // Gesendete Anfragen
        const outgoingList = $("outgoing_list_einstellungen");
        outgoingList.innerHTML = "";
        $("outgoing_section_einstellungen").classList.toggle("hidden_base", !requests.outgoing.length);
        requests.outgoing.forEach(id => {
            outgoingList.appendChild(createPersonRow(id, "Anfrage gesendet – wartet auf Antwort", "status_pending_einstellungen", [
                ["fas fa-xmark", "Zurückziehen", () => cancelRequest(id), "icon_btn_danger_base"],
            ]));
        });
    }

    // actions: [[icon, title, handler, extraClass, withLabel]]
    function createPersonRow(id, statusText, statusClass, actions, highlight, withDot = true) {
        const row = el("div", "person_einstellungen" + (highlight ? " person_request_einstellungen" : ""));
        const { name, number } = displayName(id);

        const info = el("div", "person_info_einstellungen");
        const nameEl = el("span", "person_name_einstellungen", name);
        nameEl.appendChild(el("span", "person_number_einstellungen", "#" + number));
        const status = el("span", "person_status_einstellungen " + statusClass);
        if (withDot) status.appendChild(el("span", "status_dot_einstellungen"));
        status.appendChild(document.createTextNode(statusText));
        info.append(nameEl, status);

        const actionBox = el("div", "person_actions_einstellungen");
        actions.forEach(([icon, title, handler, extra, withLabel]) => {
            const btn = el("button", (withLabel ? "text_btn_einstellungen " : "icon_btn_base action_btn_base ") + (extra || ""));
            btn.type = "button";
            btn.title = title;
            btn.setAttribute("aria-label", title);
            btn.appendChild(iconEl(icon));
            if (withLabel) btn.appendChild(document.createTextNode(" " + title));
            btn.addEventListener("click", handler);
            actionBox.appendChild(btn);
        });

        row.append(createAvatar(id), info, actionBox);
        return row;
    }

    async function addFriend() {
        const input = $("friend_input_einstellungen");
        const error = $("friend_error_einstellungen");
        const id = input.value.trim().toLowerCase();
        const showError = (msg) => { error.textContent = msg; error.classList.remove("hidden_base"); input.focus(); };
        error.classList.add("hidden_base");

        if (!id) return showError("Bitte gib eine UserID ein.");
        if (!USER_ID_PATTERN.test(id)) return showError("Ungültige UserID. Format: name#1234");
        if (id === OWN_ID) return showError("Das ist deine eigene UserID 😉");
        if (friends.some(f => f.id === id)) return showError(`${displayName(id).name} ist bereits dein Freund.`);
        if (requests.outgoing.includes(id)) return showError("Du hast bereits eine Anfrage gesendet.");

        const wasIncoming = requests.incoming.includes(id);   // Hat uns schon angefragt -> wird direkt Freund
        try {
            await friendAction("anfragen", id);
        } catch (err) {
            return showError(err.message);
        }
        input.value = "";
        showToast(wasIncoming ? `${displayName(id).name} ist jetzt dein Freund.` : `Freundschaftsanfrage an ${displayName(id).name} gesendet.`, "success");
    }

    // Aktion ausführen und Ergebnis melden
    async function runFriendAction(aktion, id, message, type = "success") {
        try {
            await friendAction(aktion, id);
            showToast(message, type);
        } catch (err) {
            showToast(err.message, "error");
        }
    }

    const acceptRequest = (id) => runFriendAction("annehmen", id, `${displayName(id).name} ist jetzt dein Freund.`);
    const declineRequest = (id) => runFriendAction("ablehnen", id, "Anfrage abgelehnt.", "info");
    const cancelRequest = (id) => runFriendAction("zurueckziehen", id, "Anfrage zurückgezogen.", "info");

    // =====================================================================================================
    //                                      Geteilte Notizen (von Freunden)
    // =====================================================================================================

    const receivedLabel = (iso) => `${formatDate(iso.slice(0, 10))}, ${iso.slice(11, 16)} Uhr`;

    function createSharedList(items) {
        const list = el("div", "shared_list_einstellungen");
        items.forEach(item => {
            const btn = el("button", "shared_item_einstellungen" + (item.neu ? " shared_new_einstellungen" : ""));
            btn.type = "button";
            btn.title = "Vorschau öffnen";
            btn.append(iconEl("fas fa-file-lines"),
                       el("span", "shared_name_einstellungen", `${formatDate(item.date)} · ${item.theme || "Ohne Thema"}`),
                       el("span", "shared_time_einstellungen", "erhalten " + receivedLabel(item.erhalten)));
            if (item.neu) btn.appendChild(el("span", "shared_badge_einstellungen", "Neu"));
            btn.addEventListener("click", () => openShared(item));
            list.appendChild(btn);
        });
        return list;
    }

    const sharedUrl = (item) => `${urls.geteilt}${item.id}/`;

    async function openShared(item) {
        let note;
        try {
            note = (await api(sharedUrl(item))).geteilt;   // Gilt danach als gesehen
        } catch (err) {
            return showToast("Konnte nicht geladen werden: " + err.message, "error");
        }
        if (item.neu) {
            item.neu = false;
            renderFriends();
        }
        window.VZ.openPreview(note, { buttons: [
            ["fas fa-pen-to-square", item.art === "infinity" ? "Im Infinity Board öffnen" : "Im Noteboard öffnen", () => {
                const url = item.art === "infinity" ? window.VZ.INFINITY_URL : window.VZ.NOTEBOARD_URL;
                window.location.href = `${url}?geteilt=${encodeURIComponent(item.id)}`;
            }],
            ["fas fa-floppy-disk", "Speichern", () => saveShared(item)],
            ["fas fa-trash", "Löschen", () => deleteShared(item), "button_danger_base"],
        ] });
    }

    async function saveShared(item) {
        try {
            const result = await api(sharedUrl(item), { method: "POST", body: { aktion: "speichern" } });
            shared = result.geteilt;
            if (window.VZ.store) window.VZ.store.upsert(result.notiz);
            closeModal("preview_modal_base");
            renderFriends();
            showToast(`„${result.notiz.theme}“ im Archiv gespeichert (${formatDate(result.notiz.date)}).`, "success");
        } catch (err) {
            showToast("Nicht gespeichert: " + err.message, "error");
        }
    }

    function deleteShared(item) {
        closeModal("preview_modal_base");
        openConfirm("Geteilte Notiz löschen?", `„${item.theme}“ von ${displayName(item.von).name} wird verworfen.`, "Löschen", async () => {
            try {
                shared = (await api(sharedUrl(item), { method: "DELETE" })).geteilt;
                renderFriends();
                showToast("Geteilte Notiz gelöscht.", "info");
            } catch (err) {
                showToast("Nicht gelöscht: " + err.message, "error");
            }
        });
    }

    function confirmRemoveFriend(friend) {
        const { name } = displayName(friend.id);
        openConfirm("Freund entfernen?", `${name} wird aus deiner Freundesliste entfernt. Geteilte Notizen sind dann nicht mehr sichtbar.`, "Entfernen",
            () => runFriendAction("entfernen", friend.id, `${name} wurde entfernt.`));
    }


    // =====================================================================================================
    //                                      Profilbild
    // =====================================================================================================

    function renderAvatar() {
        const preview = $("avatar_preview_einstellungen");
        const stored = profil.avatar;
        preview.innerHTML = "";
        preview.style.background = "";
        if (stored) {
            const img = el("img");
            img.src = stored;
            img.alt = "Profilbild";
            preview.appendChild(img);
        } else {
            const fallback = createAvatar(OWN_ID || "user#0");
            preview.textContent = fallback.textContent;
            preview.style.background = fallback.style.background;
        }
        $("avatar_remove_btn_einstellungen").classList.toggle("hidden_base", !stored);
    }

    // Bild auf 256px verkleinern (quadratisch) und hochladen
    function handleAvatarFile(file) {
        if (!file) return;
        if (!file.type.startsWith("image/")) return showToast("Bitte wähle eine Bilddatei.", "error");
        if (file.size > 10 * 1024 * 1024) return showToast("Das Bild ist zu groß (max. 10 MB).", "error");

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const size = 256;
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = size;
                const ctx = canvas.getContext("2d");
                // Quadratisch zuschneiden (Mitte)
                const side = Math.min(img.width, img.height);
                ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
                api(urls.avatar, { method: "POST", body: { bild: canvas.toDataURL("image/jpeg", 0.85) } })
                    .then(data => {
                        Object.assign(profil, data);
                        renderAvatar();
                        showToast("Profilbild aktualisiert.", "success");
                    })
                    .catch(err => showToast("Profilbild nicht gespeichert: " + err.message, "error"));
            };
            img.onerror = () => showToast("Das Bild konnte nicht geladen werden.", "error");
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    }

    // =====================================================================================================
    //                                      Profil speichern
    // =====================================================================================================

    async function saveProfile() {
        const error = $("profile_error_einstellungen");
        const username = $("username_input_einstellungen").value.trim();
        const email = $("email_input_einstellungen").value.trim();
        const showError = (msg, field) => { error.textContent = msg; error.classList.remove("hidden_base"); field.focus(); };
        error.classList.add("hidden_base");

        if (!USERNAME_PATTERN.test(username)) {
            return showError("Username: 3–20 Zeichen, nur Buchstaben, Zahlen, _ . -", $("username_input_einstellungen"));
        }
        if (!EMAIL_PATTERN.test(email)) {
            return showError("Bitte gib eine gültige E-Mail-Adresse ein.", $("email_input_einstellungen"));
        }
        const btn = $("profile_save_btn_einstellungen");
        btn.disabled = true;
        try {
            const data = await api(urls.konto, { method: "POST", body: { username, email } });
            OWN_ID = data.user_id;
            page.dataset.userId = data.user_id;
            $("userid_einstellungen").textContent = data.user_id;
            $("email_input_einstellungen").value = data.email;
            renderAvatar();
            showToast("Profil gespeichert.", "success");
        } catch (err) {
            showError(err.message, $("username_input_einstellungen"));
        } finally {
            btn.disabled = false;
        }
    }

    // =====================================================================================================
    //                                      Passwort ändern
    // =====================================================================================================

    function passwordStrength(pw) {
        let score = 0;
        if (pw.length >= 8) score++;
        if (pw.length >= 12) score++;
        if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
        if (/\d/.test(pw)) score++;
        if (/[^A-Za-z0-9]/.test(pw)) score++;
        return score; // 0 – 5
    }

    function updateStrength() {
        const pw = $("pw_new_einstellungen").value;
        const score = passwordStrength(pw);
        const levels = [
            ["Mindestens 8 Zeichen", "#5a5f70"],
            ["Schwach", "#ff4d6d"],
            ["Schwach", "#ff4d6d"],
            ["Mittel", "#ffb347"],
            ["Stark", "#2ee59d"],
            ["Sehr stark", "#40c9ff"],
        ];
        const [label, color] = pw ? levels[Math.max(1, score)] : levels[0];
        const bar = $("strength_bar_einstellungen");
        bar.style.width = pw ? `${Math.max(1, score) * 20}%` : "0";
        bar.style.background = color;
        $("strength_text_einstellungen").textContent = label;
        $("strength_text_einstellungen").style.color = color;
    }

    function openPasswordModal() {
        ["pw_old_einstellungen", "pw_new_einstellungen", "pw_repeat_einstellungen"].forEach(id => { $(id).value = ""; });
        $("pw_error_einstellungen").classList.add("hidden_base");
        updateStrength();
        openModal("password_modal_einstellungen");
    }

    async function savePassword() {
        const error = $("pw_error_einstellungen");
        const oldPw = $("pw_old_einstellungen").value;
        const newPw = $("pw_new_einstellungen").value;
        const repeat = $("pw_repeat_einstellungen").value;
        const showError = (msg, field) => { error.textContent = msg; error.classList.remove("hidden_base"); field.focus(); };

        if (!oldPw) return showError("Bitte gib dein aktuelles Passwort ein.", $("pw_old_einstellungen"));
        if (newPw.length < 8) return showError("Das neue Passwort braucht mindestens 8 Zeichen.", $("pw_new_einstellungen"));
        if (newPw === oldPw) return showError("Das neue Passwort muss sich vom alten unterscheiden.", $("pw_new_einstellungen"));
        if (newPw !== repeat) return showError("Die Passwörter stimmen nicht überein.", $("pw_repeat_einstellungen"));

        const btn = $("pw_save_btn_einstellungen");
        btn.disabled = true;
        try {
            await api(urls.passwort, { method: "POST", body: { alt: oldPw, neu: newPw, wiederholen: repeat } });
            closeModal("password_modal_einstellungen");
            showToast("Passwort geändert.", "success");
        } catch (err) {
            showError(err.message, $("pw_new_einstellungen"));
        } finally {
            btn.disabled = false;
        }
    }

    // =====================================================================================================
    //                                      Abo
    // =====================================================================================================

    function renderAbo() {
        const cancelled = !!profil.abo_gekuendigt;
        $("abo_dot_einstellungen").classList.toggle("status_dot_off_einstellungen", cancelled);
        $("abo_title_einstellungen").textContent = cancelled ? "Mitgliedschaft gekündigt" : "Vieazy – aktuell kostenlos";
        const btn = $("abo_cancel_btn_einstellungen");
        btn.innerHTML = "";
        btn.append(iconEl(cancelled ? "fas fa-rotate-left" : "fas fa-ban"),
                   document.createTextNode(cancelled ? " Kündigung zurücknehmen" : " Abo kündigen"));
        btn.classList.toggle("restore_btn_einstellungen", cancelled);
    }

    async function setAbo(cancelled, message) {
        try {
            Object.assign(profil, await api(urls.profil, { method: "POST", body: { abo_gekuendigt: cancelled } }));
            renderAbo();
            showToast(message, "success");
        } catch (err) {
            showToast(err.message, "error");
        }
    }

    function toggleAbo() {
        if (profil.abo_gekuendigt) return setAbo(false, "Kündigung zurückgenommen – schön, dass du bleibst!");
        openConfirm("Abo wirklich kündigen?", "Deine Mitgliedschaft endet zum Ende des Abrechnungszeitraums. Deine Notizen bleiben bis dahin erhalten.", "Kündigen",
            () => setAbo(true, "Abo gekündigt."));
    }

    // =====================================================================================================
    //                                      Wetter-Stadt (fürs Dashboard)
    // =====================================================================================================

    function renderCity() {
        const city = profil.stadt || "Berlin";
        $("city_input_einstellungen").value = city;
        $("city_current_einstellungen").textContent = city;
    }

    // Prüft die Stadt über die Open-Meteo-Geocoding-API und speichert den gefundenen Namen
    async function saveCity() {
        const input = $("city_input_einstellungen");
        const error = $("city_error_einstellungen");
        const btn = $("city_save_btn_einstellungen");
        const query = input.value.trim();
        const showError = (msg) => { error.textContent = msg; error.classList.remove("hidden_base"); input.focus(); };
        error.classList.add("hidden_base");

        if (query.length < 2) return showError("Bitte gib eine Stadt ein.");

        btn.disabled = true;
        try {
            const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=de&format=json`);
            const data = await res.json();
            if (!data.results || !data.results.length) return showError(`„${query}“ wurde nicht gefunden.`);
            const { name, country } = data.results[0];
            Object.assign(profil, await api(urls.profil, { method: "POST", body: { stadt: name } }));
            renderCity();
            showToast(`Wetter-Stadt: ${name}${country ? " (" + country + ")" : ""}`, "success");
        } catch {
            showError("Die Stadt konnte gerade nicht geprüft werden. Bitte später erneut versuchen.");
        } finally {
            btn.disabled = false;
        }
    }

    // =====================================================================================================
    //                                      Bundesland (Feiertage im Kalender)
    // =====================================================================================================

    function renderState() { $("state_select_einstellungen").value = profil.bundesland || ""; }

    // Wird sofort beim Auswählen gespeichert
    async function saveState() {
        const select = $("state_select_einstellungen");
        try {
            Object.assign(profil, await api(urls.profil, { method: "POST", body: { bundesland: select.value } }));
            const name = select.value ? select.options[select.selectedIndex].text : "";
            showToast(name ? `Feiertage im Kalender: ${name}` : "Feiertage im Kalender: nur bundesweite", "success");
        } catch (err) {
            renderState();
            showToast("Nicht gespeichert: " + err.message, "error");
        }
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("copy_id_btn_einstellungen").addEventListener("click", () => copyText($("userid_einstellungen").textContent.trim(), "UserID kopiert."));

    $("friend_add_btn_einstellungen").addEventListener("click", addFriend);
    $("friend_input_einstellungen").addEventListener("keydown", (e) => { if (e.key === "Enter") addFriend(); });
    $("friend_input_einstellungen").addEventListener("input", () => $("friend_error_einstellungen").classList.add("hidden_base"));

    $("avatar_btn_einstellungen").addEventListener("click", () => $("avatar_input_einstellungen").click());
    $("avatar_input_einstellungen").addEventListener("change", (e) => {
        handleAvatarFile(e.target.files[0]);
        e.target.value = ""; // Gleiche Datei erneut wählbar machen
    });
    $("avatar_remove_btn_einstellungen").addEventListener("click", async () => {
        try {
            Object.assign(profil, await api(urls.avatar, { method: "DELETE" }));
            renderAvatar();
            showToast("Profilbild entfernt.", "info");
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    $("profile_save_btn_einstellungen").addEventListener("click", saveProfile);

    $("password_btn_einstellungen").addEventListener("click", openPasswordModal);
    $("pw_new_einstellungen").addEventListener("input", updateStrength);
    $("pw_save_btn_einstellungen").addEventListener("click", savePassword);
    $("pw_repeat_einstellungen").addEventListener("keydown", (e) => { if (e.key === "Enter") savePassword(); });

    $("abo_cancel_btn_einstellungen").addEventListener("click", toggleAbo);

    $("city_save_btn_einstellungen").addEventListener("click", saveCity);
    $("city_input_einstellungen").addEventListener("keydown", (e) => { if (e.key === "Enter") saveCity(); });
    $("state_select_einstellungen").addEventListener("change", saveState);

    applyFriends((window.VZ.data && window.VZ.data.freunde) || {});
    renderAvatar();
    renderAbo();
    renderCity();
    renderState();

    // Direkt zur Wetter-Karte springen (Link aus dem Dashboard)
    if (window.location.hash === "#weather_card_einstellungen") {
        setTimeout(() => $("city_input_einstellungen").focus(), 300);
    }
})();
