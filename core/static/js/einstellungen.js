/* =======================================================================================================
                                    Einstellungen (einstellungen.html)
   -------------------------------------------------------------------------------------------------------
   Nutzt window.VZ aus ui_common.js (Modals, Bestätigung, Toast).
   Vorerst im localStorage (bis das Backend steht):
     es_friends   : [{ id: "sarah#1024", status: "online" | "offline" }]
     es_requests  : { incoming: ["lena#4410"], outgoing: ["tom#0815"] }
     es_avatar    : DataURL des Profilbilds (verkleinert)
     es_abo_cancelled : "1", wenn das Abo gekündigt wurde
======================================================================================================= */

(function () {
    "use strict";

    const page = document.getElementById("es_page");
    if (!page || !window.VZ) return; // Nur auf der Einstellungsseite ausführen

    const { $, el, iconEl, showToast, openModal, closeModal, openConfirm } = window.VZ;

    const OWN_ID = (page.dataset.userId || "").toLowerCase();
    const USER_ID_PATTERN = /^[a-z0-9_.-]{2,20}#\d{1,6}$/i;
    const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,20}$/;
    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    // =====================================================================================================
    //                                      Speicher
    // =====================================================================================================

    function load(key, fallback) {
        const stored = localStorage.getItem(key);
        if (stored === null) return fallback;
        try { return JSON.parse(stored); } catch { return fallback; }
    }

    // Beispiel-Daten, solange noch nichts gespeichert wurde
    let friends = load("es_friends", [
        { id: "sarah#1024", status: "online" },
        { id: "alex#2193", status: "offline" },
        { id: "marc#3057", status: "online" },
    ]);
    let requests = load("es_requests", { incoming: ["lena#4410"], outgoing: [] });

    function saveFriends() {
        localStorage.setItem("es_friends", JSON.stringify(friends));
        localStorage.setItem("es_requests", JSON.stringify(requests));
    }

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
        const avatar = el("span", "es_avatar " + sizeClass, displayName(id).name.charAt(0));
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
        $("es_friend_count").textContent = friends.length === 1 ? "1 Freund" : `${friends.length} Freunde`;
        const badge = $("es_request_badge");
        badge.textContent = String(requests.incoming.length);
        badge.classList.toggle("vz_hidden", !requests.incoming.length);

        // Eingehende Anfragen
        const requestList = $("es_requests_list");
        requestList.innerHTML = "";
        $("es_requests_section").classList.toggle("vz_hidden", !requests.incoming.length);
        requests.incoming.forEach(id => {
            requestList.appendChild(createPersonRow(id, "Möchte mit dir befreundet sein", "es_status_request", [
                ["fas fa-check", "Annehmen", () => acceptRequest(id), "es_accept_btn"],
                ["fas fa-xmark", "Ablehnen", () => declineRequest(id), "vz_action_delete"],
            ], true));
        });

        // Freundesliste
        const friendList = $("es_friends_list");
        friendList.innerHTML = "";
        if (!friends.length) {
            friendList.appendChild(el("p", "es_empty", "Noch keine Freunde – füge jemanden über seine UserID hinzu."));
        }
        // Online zuerst, dann alphabetisch
        [...friends]
            .sort((a, b) => (a.status === b.status ? a.id.localeCompare(b.id) : a.status === "online" ? -1 : 1))
            .forEach(friend => {
                const online = friend.status === "online";
                friendList.appendChild(createPersonRow(friend.id, online ? "online" : "offline",
                    online ? "es_status_online" : "es_status_offline", [
                        ["fas fa-trash", "Löschen", () => confirmRemoveFriend(friend), "vz_action_delete", true],
                    ]));
            });

        // Gesendete Anfragen
        const outgoingList = $("es_outgoing_list");
        outgoingList.innerHTML = "";
        $("es_outgoing_section").classList.toggle("vz_hidden", !requests.outgoing.length);
        requests.outgoing.forEach(id => {
            outgoingList.appendChild(createPersonRow(id, "Anfrage gesendet – wartet auf Antwort", "es_status_pending", [
                ["fas fa-xmark", "Zurückziehen", () => cancelRequest(id), "vz_action_delete"],
            ]));
        });
    }

    // actions: [[icon, title, handler, extraClass, withLabel]]
    function createPersonRow(id, statusText, statusClass, actions, highlight) {
        const row = el("div", "es_person" + (highlight ? " es_person_request" : ""));
        const { name, number } = displayName(id);

        const info = el("div", "es_person_info");
        const nameEl = el("span", "es_person_name", name);
        nameEl.appendChild(el("span", "es_person_number", "#" + number));
        const status = el("span", "es_person_status " + statusClass);
        status.append(el("span", "es_status_dot"), document.createTextNode(statusText));
        info.append(nameEl, status);

        const actionBox = el("div", "es_person_actions");
        actions.forEach(([icon, title, handler, extra, withLabel]) => {
            const btn = el("button", (withLabel ? "es_text_btn " : "vz_icon_btn vz_action_btn ") + (extra || ""));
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

    function addFriend() {
        const input = $("es_friend_input");
        const error = $("es_friend_error");
        const id = input.value.trim().toLowerCase();
        const showError = (msg) => { error.textContent = msg; error.classList.remove("vz_hidden"); input.focus(); };
        error.classList.add("vz_hidden");

        if (!id) return showError("Bitte gib eine UserID ein.");
        if (!USER_ID_PATTERN.test(id)) return showError("Ungültige UserID. Format: name#1234");
        if (id === OWN_ID) return showError("Das ist deine eigene UserID 😉");
        if (friends.some(f => f.id === id)) return showError(`${displayName(id).name} ist bereits dein Freund.`);
        if (requests.outgoing.includes(id)) return showError("Du hast bereits eine Anfrage gesendet.");

        // Hat die Person uns schon eine Anfrage geschickt? -> direkt annehmen
        if (requests.incoming.includes(id)) {
            input.value = "";
            return acceptRequest(id);
        }

        // TODO Backend: UserID prüfen und Anfrage serverseitig senden
        requests.outgoing.push(id);
        saveFriends();
        input.value = "";
        renderFriends();
        showToast(`Freundschaftsanfrage an ${displayName(id).name} gesendet.`, "success");
    }

    function acceptRequest(id) {
        requests.incoming = requests.incoming.filter(r => r !== id);
        friends.push({ id, status: "offline" });
        saveFriends();
        renderFriends();
        showToast(`${displayName(id).name} ist jetzt dein Freund.`, "success");
    }

    function declineRequest(id) {
        requests.incoming = requests.incoming.filter(r => r !== id);
        saveFriends();
        renderFriends();
        showToast("Anfrage abgelehnt.", "info");
    }

    function cancelRequest(id) {
        requests.outgoing = requests.outgoing.filter(r => r !== id);
        saveFriends();
        renderFriends();
        showToast("Anfrage zurückgezogen.", "info");
    }

    function confirmRemoveFriend(friend) {
        const { name } = displayName(friend.id);
        openConfirm("Freund entfernen?", `${name} wird aus deiner Freundesliste entfernt. Geteilte Notizen sind dann nicht mehr sichtbar.`, "Entfernen", () => {
            friends = friends.filter(f => f !== friend);
            saveFriends();
            renderFriends();
            showToast(`${name} wurde entfernt.`, "success");
        });
    }

    function scrollToFriends() {
        const card = $("es_friends_card");
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        card.classList.remove("es_highlight");
        void card.offsetWidth;
        card.classList.add("es_highlight");
        setTimeout(() => $("es_friend_input").focus({ preventScroll: true }), 500);
    }

    // =====================================================================================================
    //                                      Profilbild
    // =====================================================================================================

    function renderAvatar() {
        const preview = $("es_avatar_preview");
        const stored = localStorage.getItem("es_avatar");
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
        $("es_avatar_remove_btn").classList.toggle("vz_hidden", !stored);
    }

    // Bild auf max. 256px verkleinern, damit es in den localStorage passt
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
                try {
                    localStorage.setItem("es_avatar", canvas.toDataURL("image/jpeg", 0.85));
                    renderAvatar();
                    showToast("Profilbild aktualisiert.", "success");
                } catch {
                    showToast("Profilbild konnte nicht gespeichert werden.", "error");
                }
            };
            img.onerror = () => showToast("Das Bild konnte nicht geladen werden.", "error");
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    }

    // =====================================================================================================
    //                                      Profil speichern
    // =====================================================================================================

    function saveProfile() {
        const error = $("es_profile_error");
        const username = $("es_username_input").value.trim();
        const email = $("es_email_input").value.trim();
        const showError = (msg, field) => { error.textContent = msg; error.classList.remove("vz_hidden"); field.focus(); };
        error.classList.add("vz_hidden");

        if (!USERNAME_PATTERN.test(username)) {
            return showError("Username: 3–20 Zeichen, nur Buchstaben, Zahlen, _ . -", $("es_username_input"));
        }
        if (email && !EMAIL_PATTERN.test(email)) {
            return showError("Bitte gib eine gültige E-Mail-Adresse ein.", $("es_email_input"));
        }
        // TODO Backend: Username & E-Mail speichern
        showToast("Änderungen werden gespeichert, sobald das Backend steht.", "info");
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
        const pw = $("es_pw_new").value;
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
        const bar = $("es_strength_bar");
        bar.style.width = pw ? `${Math.max(1, score) * 20}%` : "0";
        bar.style.background = color;
        $("es_strength_text").textContent = label;
        $("es_strength_text").style.color = color;
    }

    function openPasswordModal() {
        ["es_pw_old", "es_pw_new", "es_pw_repeat"].forEach(id => { $(id).value = ""; });
        $("es_pw_error").classList.add("vz_hidden");
        updateStrength();
        openModal("es_password_modal");
    }

    function savePassword() {
        const error = $("es_pw_error");
        const oldPw = $("es_pw_old").value;
        const newPw = $("es_pw_new").value;
        const repeat = $("es_pw_repeat").value;
        const showError = (msg, field) => { error.textContent = msg; error.classList.remove("vz_hidden"); field.focus(); };

        if (!oldPw) return showError("Bitte gib dein aktuelles Passwort ein.", $("es_pw_old"));
        if (newPw.length < 8) return showError("Das neue Passwort braucht mindestens 8 Zeichen.", $("es_pw_new"));
        if (newPw === oldPw) return showError("Das neue Passwort muss sich vom alten unterscheiden.", $("es_pw_new"));
        if (newPw !== repeat) return showError("Die Passwörter stimmen nicht überein.", $("es_pw_repeat"));

        // TODO Backend: Passwort über Django ändern (PasswordChangeView)
        closeModal("es_password_modal");
        showToast("Passwort-Änderung folgt, sobald das Backend steht.", "info");
    }

    // =====================================================================================================
    //                                      Abo
    // =====================================================================================================

    function renderAbo() {
        const cancelled = localStorage.getItem("es_abo_cancelled") === "1";
        $("es_abo_dot").classList.toggle("es_status_dot_off", cancelled);
        $("es_abo_title").textContent = cancelled ? "Mitgliedschaft gekündigt" : "Vieazy – aktuell kostenlos";
        const btn = $("es_abo_cancel_btn");
        btn.innerHTML = "";
        btn.append(iconEl(cancelled ? "fas fa-rotate-left" : "fas fa-ban"),
                   document.createTextNode(cancelled ? " Kündigung zurücknehmen" : " Abo kündigen"));
        btn.classList.toggle("es_restore_btn", cancelled);
    }

    function toggleAbo() {
        if (localStorage.getItem("es_abo_cancelled") === "1") {
            localStorage.removeItem("es_abo_cancelled");
            renderAbo();
            return showToast("Kündigung zurückgenommen – schön, dass du bleibst!", "success");
        }
        openConfirm("Abo wirklich kündigen?", "Deine Mitgliedschaft endet zum Ende des Abrechnungszeitraums. Deine Notizen bleiben bis dahin erhalten.", "Kündigen", () => {
            // TODO Backend: Kündigung speichern
            localStorage.setItem("es_abo_cancelled", "1");
            renderAbo();
            showToast("Abo gekündigt.", "success");
        });
    }

    // =====================================================================================================
    //                                      Events
    // =====================================================================================================

    $("es_copy_id_btn").addEventListener("click", () => copyText($("es_userid").textContent.trim(), "UserID kopiert."));

    $("es_friend_add_btn").addEventListener("click", addFriend);
    $("es_friend_input").addEventListener("keydown", (e) => { if (e.key === "Enter") addFriend(); });
    $("es_friend_input").addEventListener("input", () => $("es_friend_error").classList.add("vz_hidden"));
    $("es_manage_friends_btn").addEventListener("click", scrollToFriends);

    $("es_avatar_btn").addEventListener("click", () => $("es_avatar_input").click());
    $("es_avatar_input").addEventListener("change", (e) => {
        handleAvatarFile(e.target.files[0]);
        e.target.value = ""; // Gleiche Datei erneut wählbar machen
    });
    $("es_avatar_remove_btn").addEventListener("click", () => {
        localStorage.removeItem("es_avatar");
        renderAvatar();
        showToast("Profilbild entfernt.", "info");
    });

    $("es_profile_save_btn").addEventListener("click", saveProfile);

    $("es_password_btn").addEventListener("click", openPasswordModal);
    $("es_pw_new").addEventListener("input", updateStrength);
    $("es_pw_save_btn").addEventListener("click", savePassword);
    $("es_pw_repeat").addEventListener("keydown", (e) => { if (e.key === "Enter") savePassword(); });

    $("es_abo_cancel_btn").addEventListener("click", toggleAbo);

    renderFriends();
    renderAvatar();
    renderAbo();
})();
