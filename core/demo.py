"""Beispieldaten für die Demos auf der Tools-Seite (nichts davon liegt in der Datenbank).

ordner_demo_daten() und kalender_demo_daten() haben dieselbe Form wie api.nutzerdaten(), damit die echten Seiten
unverändert damit laufen. Alle Daten liegen relativ zu heute, damit die Demo immer aktuell aussieht.
'demo': True schaltet in base.js den Demo-Modus ein: VZ.api schickt dann nichts an den Server, sondern antwortet
aus dem Speicher (GET-Antworten stehen unter 'demo_antworten', nach URL).
"""
import json
from datetime import datetime, time, timedelta

from django.urls import reverse
from django.utils import timezone

from .api import FESTE_SPALTEN, INFINITY_ORDNER


def _sticky(nr, x, y, farbe, html, rot=0):
    return {'id': nr, 'type': 'sticky', 'x': x, 'y': y, 'w': 210, 'h': 170, 'rot': rot, 'z': nr,
            'color': farbe, 'html': html}


# (Tage zurück, Thema, Tags, Ordner, Dokument-HTML, Whiteboard-Elemente[, Art]) – Art fehlt = Noteboard
NOTIZEN = [
    (4, 'Brainstorming Sommerfest', ['Ideen'], INFINITY_ORDNER, '',
     [_sticky(1, 0, 0, '#fff59d', '<p><b>Essen</b><br>Grillen, Salate</p>', -2),
      _sticky(2, 260, 30, '#f78fe0', '<p><b>Musik</b><br>Playlist von Tom</p>', 2),
      _sticky(3, 520, 0, '#8ab4f8', '<p><b>Spiele</b><br>Wikinger-Schach</p>', -1)], 'infinity'),
    (30, 'Projektplan Website', ['Arbeit'], INFINITY_ORDNER, '',
     [_sticky(1, -300, 0, '#5ee08f', '<p>Start</p>'), _sticky(2, 0, 40, '#fff59d', '<p>Entwürfe</p>', 1),
      _sticky(3, 300, 0, '#ffb347', '<p>Livegang</p>', -1)], 'infinity'),
    (2, 'Mathe – Integralrechnung', ['Schule', 'Mathe'], 'Schule',
     '<h2>Integralrechnung</h2><p>Das Integral beschreibt die <b>Fläche unter einer Kurve</b>.</p>'
     '<ul><li>Stammfunktion bilden</li><li>Grenzen einsetzen</li><li>Obere minus untere Grenze</li></ul>',
     [_sticky(1, 560, 30, '#fff59d', '<p><b>Merke:</b><br>∫ x² dx = x³/3 + C</p>', 2)]),
    (6, 'Vokabeln Englisch', ['Schule', 'Lernen'], 'Schule',
     '<h2>Unit 4 – Travel</h2><p>departure – Abfahrt<br>luggage – Gepäck<br>destination – Reiseziel</p>',
     [_sticky(1, 540, 40, '#8ab4f8', '<p>Bis Freitag<br>alle Vokabeln<br>wiederholen!</p>', -2)]),
    (9, 'Website-Relaunch', ['Arbeit'], 'Projekte',
     '<h2>Website-Relaunch</h2><p>Ziel: schneller, moderner, besser auf dem Handy.</p>'
     '<ol><li>Entwürfe abstimmen</li><li>Texte überarbeiten</li><li>Livegang planen</li></ol>',
     [_sticky(1, 560, 30, '#f78fe0', '<p><b>Deadline</b><br>Ende des Monats</p>', 1)]),
    (14, 'Rezept Lasagne', ['Kochen'], 'Archiv',
     '<h2>Lasagne</h2><p>Für 4 Personen: 500 g Hackfleisch, 1 Dose Tomaten, 250 g Lasagneplatten, Béchamel, Käse.</p>',
     []),
    (40, 'Urlaubsplanung', ['Reisen'], 'Archiv',
     '<h2>Urlaub</h2><p>Unterkunft buchen, Zugtickets früh kaufen, Packliste schreiben.</p>',
     [_sticky(1, 540, 20, '#5ee08f', '<p>Budget:<br>ca. 900 €</p>', -1)]),
    (75, 'Geburtstag Mama', ['Privat'], 'Archiv',
     '<h2>Geburtstag</h2><p>Geschenkidee: Fotobuch mit Bildern vom letzten Jahr.</p>', []),
    (400, 'Prüfungsvorbereitung', ['Lernen'], 'Archiv',
     '<h2>Lernplan</h2><p>Jeden Tag 45 Minuten, am Wochenende Probeklausur.</p>', []),
]

SCHNELLNOTIZEN = [
    (0, 'Milch, Brot und Kaffee kaufen', '#fff59d'),
    (1, 'Idee: Lernkarten für Bio als Kanban-Board anlegen', '#8ab4f8'),
    (3, 'Tom fragen, ob er Samstag beim Aufbau hilft', '#f78fe0'),
]


# Kalender: (Tage ab heute, Typ, Titel, ganztägig, Start, Ende, wichtig, erledigt, Tage Dauer, Info)
EINTRAEGE = [
    (-2, 'task', 'Bericht abgeben', True, '', '', False, True, 0, ''),
    (0, 'task', 'Mathe-Hausaufgaben', True, '', '', False, False, 0, 'Seite 84, Nr. 3–7'),
    (1, 'event', 'Teammeeting', False, '10:00', '11:00', False, False, 0, 'Raum 2.14'),
    (2, 'task', 'Wohnung putzen', True, '', '', False, False, 0, ''),
    (4, 'task', 'Geschenke besorgen', True, '', '', True, False, 0, 'Liste im Noteboard'),
    (6, 'event', 'Geburtstag Lena', True, '', '', True, False, 0, ''),
    (8, 'event', 'Kurzurlaub', True, '', '', False, False, 3, 'Zug um 8:12 Uhr'),
    (13, 'event', 'Zahnarzt', False, '15:30', '16:00', False, False, 0, ''),
]


def _basis(heute):
    """Was beide Demos brauchen: Notizen, Freunde (zum Teilen) und die URLs."""
    def zeitpunkt(tage, stunde=10):
        return timezone.make_aware(datetime.combine(heute - timedelta(days=tage), time(stunde, 30))).isoformat()

    notizen = []
    for nr, (tage, thema, tags, ordner, inhalt, elemente, *art) in enumerate(NOTIZEN, start=1):
        art = art[0] if art else 'noteboard'
        board = {'width': 900, 'elements': elemente}
        if art == 'infinity':
            board['view'] = {'x': 40, 'y': 40, 'zoom': 1}
        notiz = {'id': nr, 'date': (heute - timedelta(days=tage)).isoformat(), 'theme': thema, 'tags': tags,
                 'folder': ordner, 'thumbnail': '', 'content': inhalt, 'art': art,
                 'board': board, 'saved': zeitpunkt(tage)}
        notiz['groesse'] = len(json.dumps(notiz))
        notizen.append(notiz)

    return {
        'demo': True,
        'notizen': notizen,
        'freunde': {'freunde': [{'id': 'lena#0042', 'seit': (heute - timedelta(days=30)).isoformat()},
                                {'id': 'tom#0017', 'seit': (heute - timedelta(days=90)).isoformat()}],
                    'eingehend': [], 'ausgehend': []},
        'urls': {
            'notizen': reverse('notizen_api'),
            'ordner': reverse('ordner_api'),
            'geteilt': reverse('geteilt_api'),
            'schnellnotizen': reverse('schnellnotizen_api'),
        },
    }, zeitpunkt


def ordner_demo_daten():
    heute = timezone.localdate()
    daten, zeitpunkt = _basis(heute)
    schnell = [{'id': nr, 'text': text, 'farbe': farbe, 'erstellt': zeitpunkt(tage, 8 + nr)}
               for nr, (tage, text, farbe) in enumerate(SCHNELLNOTIZEN, start=1)]
    daten.update({
        'ordner': [{'id': 1, 'name': 'Schule'}, {'id': 2, 'name': 'Projekte'}],
        'demo_antworten': {reverse('schnellnotizen_api'): {'notizen': schnell}},
    })
    return daten


def kalender_demo_daten():
    """Ohne urls['aufgaben']: Änderungen bleiben im Speicher, nichts wird gesendet (aufgaben_base.js)."""
    heute = timezone.localdate()
    daten, _ = _basis(heute)
    eintraege, karten = [], []
    for nr, (tage, typ, titel, ganztags, start, ende, wichtig, erledigt, dauer, info) in enumerate(EINTRAEGE, start=1):
        tag = heute + timedelta(days=tage)
        eintrag = {'id': f'demo_{nr}', 'type': typ, 'title': titel, 'date': tag.isoformat(),
                   'dateEnd': (tag + timedelta(days=dauer)).isoformat(), 'allDay': ganztags, 'start': start,
                   'end': ende, 'important': wichtig, 'info': info, 'done': erledigt}
        eintraege.append(eintrag)
        if typ == 'task':      # Jede Kalender-Aufgabe hat ihre Kanban-Karte (wie auf dem Server)
            spalte = 'done' if erledigt else 'important' if wichtig else 'todo'
            karten.append({'id': f'karte_{nr}', 'text': titel, 'column': spalte, 'entryId': eintrag['id'],
                           'date': eintrag['date']})
    daten.update({
        'eintraege': eintraege,
        'spalten': [{'id': cid, 'title': titel, 'fixed': True} for cid, titel in FESTE_SPALTEN],
        'karten': karten,
        'profil': {'bundesland': ''},           # bundesweite Feiertage + besondere Tage
    })
    return daten
