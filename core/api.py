"""
API (JSON) für den VIP-Bereich.

Grundregeln – gelten für jeden Endpunkt:
  * Nur angemeldete Benutzer (sonst 401).
  * Jede Abfrage ist auf request.user beschränkt. Fremde Datensätze "gibt es nicht" (404).
  * POST/PUT/DELETE brauchen das CSRF-Token (Header X-CSRFToken, beim Verlassen der Seite als Formularfeld).
  * Fehler kommen als {"fehler": "Text"} mit passendem Status zurück.

Beim Seitenaufruf bettet views.py alle Daten des Benutzers ein (nutzerdaten()), damit das JavaScript
synchron lesen kann. Geschrieben wird über die Endpunkte hier.
"""

import base64
import binascii
import json
import re
import uuid
from datetime import date
from functools import wraps

from django.contrib.auth import get_user_model, update_session_auth_hash
from django.contrib.auth.forms import PasswordChangeForm
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import F, Q, Sum
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone

from .models import (
    BUNDESLAENDER, SCHNELLNOTIZ_MAX, Freundschaft, GeteilteNotiz, KalenderEintrag, KanbanKarte, KanbanSpalte, Notiz, NotizBild, Ordner,
    Profil, Schnellnotiz, SchnellnotizEntwurf,
)

User = get_user_model()

ARCHIV = 'Archiv'
SCHNELLNOTIZEN = 'Schnellnotizen'
INFINITY_ORDNER = 'Infinity Board'      # fester Ordner für Infinity Boards (wie das Archiv: ordner = None)
FESTE_ORDNER = {ARCHIV.lower(), SCHNELLNOTIZEN.lower(), INFINITY_ORDNER.lower()}


def fester_ordner(art):
    """Fester Ordner einer Notiz ohne eigenen Ordner: Archiv (Noteboard) bzw. Infinity Board."""
    return INFINITY_ORDNER if art == 'infinity' else ARCHIV

FESTE_SPALTEN = [('todo', 'Aufgaben'), ('in_progress', 'In Bearbeitung'), ('important', 'Wichtig'), ('done', 'Fertig')]

BILD_TYPEN = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif'}
BILD_MAX = 8 * 1024 * 1024            # pro Bild
AVATAR_MAX = 2 * 1024 * 1024
DATA_URL_RE = re.compile(r'^data:(image/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$', re.I)
BILD_URL_RE = re.compile(r'^/bilder/([0-9a-f-]{36})/$')
# Bilder im Dokumenttext: neu eingefügt (Data-URL) oder schon als Datei gespeichert (/bilder/<id>/)
INHALT_BILD_RE = re.compile(r'''src=(["'])(data:image/[a-z+.-]+;base64,[A-Za-z0-9+/=\s]+|/bilder/[0-9a-f-]{36}/)\1''', re.I)
BILD_ID_RE = re.compile(r'/bilder/([0-9a-f-]{36})/')
HEX_FARBE_RE = re.compile(r'^#[0-9a-f]{3,8}$', re.I)
ZEILE_RE = re.compile(r'^r[0-9a-z]{1,24}$')        # Zeile im Noteboard-Text, an der ein Zettel/Bild hängt
ZEIT_RE = re.compile(r'^\d{2}:\d{2}$')
USER_ID_RE = re.compile(r'^([^#\s]{2,150})#(\d{1,7})$')
USERNAME_RE = re.compile(r'^[A-Za-z0-9_.-]{3,20}$')


# =========================================================================================================
#   Grundgerüst
# =========================================================================================================

class Fehler(Exception):
    """Wird in einem Endpunkt geworfen und als {"fehler": ...} mit Status beantwortet."""

    def __init__(self, text, status=400):
        super().__init__(text)
        self.text = text
        self.status = status


def api_view(methoden):
    """Anmeldung + erlaubte Methoden prüfen, Fehler einheitlich beantworten."""
    def deko(funktion):
        @wraps(funktion)
        def wrapper(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return JsonResponse({'fehler': 'Bitte melde dich an.'}, status=401)
            if request.method not in methoden:
                return JsonResponse({'fehler': 'Methode nicht erlaubt.'}, status=405)
            try:
                return funktion(request, *args, **kwargs)
            except Fehler as fehler:
                return JsonResponse({'fehler': fehler.text}, status=fehler.status)
        return wrapper
    return deko


def lese_daten(request):
    """JSON-Body – oder beim Verlassen der Seite (sendBeacon) das Formularfeld "daten" bzw. die Formularfelder."""
    if request.content_type == 'application/json':
        try:
            daten = json.loads(request.body or b'{}')
        except ValueError:
            raise Fehler('Ungültige Anfrage.')
    elif 'daten' in request.POST:
        try:
            daten = json.loads(request.POST['daten'])
        except ValueError:
            raise Fehler('Ungültige Anfrage.')
    else:
        daten = request.POST.dict()
    if not isinstance(daten, dict):
        raise Fehler('Ungültige Anfrage.')
    return daten


def text(wert, max_laenge, pflicht=False, name='Text'):
    if wert is None:
        wert = ''
    if not isinstance(wert, str):
        raise Fehler(f'{name}: ungültiger Wert.')
    wert = wert.strip()
    if pflicht and not wert:
        raise Fehler(f'{name} fehlt.')
    if len(wert) > max_laenge:
        raise Fehler(f'{name}: höchstens {max_laenge} Zeichen.')
    return wert


def datum(wert, pflicht=True, name='Datum'):
    if not wert and not pflicht:
        return None
    try:
        return date.fromisoformat(str(wert)[:10])
    except ValueError:
        raise Fehler(f'{name}: ungültiges Datum.')


def zahl(wert, standard=0.0, minimum=-1e6, maximum=1e6):
    try:
        wert = float(wert)
    except (TypeError, ValueError):
        return standard
    if wert != wert:  # NaN
        return standard
    return min(max(wert, minimum), maximum)


def profil_von(user):
    profil, _ = Profil.objects.get_or_create(user=user)
    return profil


def user_id(user):
    """Öffentliche UserID zum Teilen: name#0007."""
    return f'{user.username.lower()}#{user.pk:04d}'


# =========================================================================================================
#   Bilder (Noteboard + Profilbild) – nur für den Besitzer
# =========================================================================================================

def bild_url(bild):
    return reverse('notiz_bild', args=[bild.id])


def _decode_data_url(src, max_bytes):
    """data:image/...;base64,... -> (mime, bytes). None, wenn kein gültiges Bild."""
    treffer = DATA_URL_RE.match(src or '')
    if not treffer:
        return None
    mime = treffer.group(1).lower()
    if mime not in BILD_TYPEN:
        return None
    try:
        roh = base64.b64decode(re.sub(r'\s', '', treffer.group(2)), validate=True)
    except (binascii.Error, ValueError):
        return None
    if not roh or len(roh) > max_bytes:
        raise Fehler(f'Ein Bild ist zu groß (max. {max_bytes // (1024 * 1024)} MB).')
    return mime, roh


def _neues_bild(user, notiz, mime, roh):
    bild = NotizBild(user=user, notiz=notiz, typ=mime, groesse=len(roh))
    bild.datei.save(f'{bild.id}.{BILD_TYPEN[mime]}', ContentFile(roh), save=False)
    bild.save()
    return bild


def bild_uebernehmen(user, notiz, src, behalten):
    """Liefert die URL für ein Bild der Notiz: neue Bilder (Data-URL) werden Dateien, vorhandene bleiben.
    Bilder einer anderen eigenen Notiz werden kopiert (sonst wären sie mit der anderen Notiz weg).
    Fremde oder ungültige Bilder -> None."""
    daten = _decode_data_url(src, BILD_MAX)
    if daten:
        bild = _neues_bild(user, notiz, *daten)
        behalten.add(bild.id)
        return bild_url(bild)

    treffer = BILD_URL_RE.match(src or '')
    if not treffer:
        return None
    bild = NotizBild.objects.filter(id=treffer.group(1), user=user).first()
    if not bild:
        return None
    if bild.notiz_id not in (None, notiz.id):
        with bild.datei.open('rb') as datei:
            bild = _neues_bild(user, notiz, bild.typ, datei.read())
    elif bild.notiz_id is None:
        bild.notiz = notiz
        bild.save(update_fields=['notiz'])
    behalten.add(bild.id)
    return bild_url(bild)


def bild_view(request, pk):
    """Notiz-Bild ausliefern – nur an den Besitzer."""
    if not request.user.is_authenticated:
        raise Http404
    bild = get_object_or_404(NotizBild, pk=pk, user=request.user)
    antwort = FileResponse(bild.datei.open('rb'), content_type=bild.typ)
    antwort['Cache-Control'] = 'private, max-age=31536000, immutable'   # Datei ändert sich nie (neue ID je Bild)
    return antwort


def avatar_view(request):
    """Eigenes Profilbild ausliefern."""
    if not request.user.is_authenticated:
        raise Http404
    profil = profil_von(request.user)
    if not profil.avatar:
        raise Http404
    antwort = FileResponse(profil.avatar.open('rb'), content_type='image/jpeg')
    antwort['Cache-Control'] = 'private, max-age=86400'
    return antwort


# =========================================================================================================
#   Daten für den Seitenaufruf (eingebettet als JSON, siehe base.html)
# =========================================================================================================

def notiz_dict(notiz):
    bilder = sum(b.groesse for b in notiz.bilder.all())
    groesse = len(notiz.inhalt.encode()) + len(json.dumps(notiz.board).encode()) + bilder
    return {
        'id': notiz.id,
        'art': notiz.art,                              # 'noteboard' | 'infinity' (welche Seite die Notiz öffnet)
        'date': notiz.datum.isoformat(),
        'saved': notiz.geaendert.isoformat(),          # wann zuletzt gespeichert (für „Zuletzt gespeichert“)
        'theme': notiz.thema,
        'tags': notiz.tags,
        'folder': notiz.ordner.name if notiz.ordner else fester_ordner(notiz.art),
        'content': notiz.inhalt,
        'board': notiz.board,
        'groesse': groesse,
        'thumbnail': '',
    }


def ordner_liste(user):
    return [{'id': o.id, 'name': o.name} for o in user.ordner.all()]


def eintrag_dict(e):
    return {
        'id': e.cid, 'type': e.typ, 'title': e.titel, 'date': e.datum.isoformat(), 'dateEnd': e.datum_ende.isoformat(),
        'allDay': e.ganztags, 'start': e.start, 'end': e.ende, 'important': e.wichtig, 'info': e.info, 'done': e.erledigt,
    }


def spalten_sicherstellen(user):
    """Die vier festen Kanban-Spalten gibt es immer."""
    vorhanden = set(user.kanban_spalten.values_list('cid', flat=True))
    letzte = user.kanban_spalten.count()
    for i, (cid, titel) in enumerate(FESTE_SPALTEN):
        if cid not in vorhanden:
            KanbanSpalte.objects.create(user=user, cid=cid, titel=titel, fest=True, position=letzte + i)


def aufgaben_dict(user):
    spalten_sicherstellen(user)
    karten = []
    for k in user.kanban_karten.select_related('spalte', 'eintrag'):
        karte = {'id': k.cid, 'text': k.text, 'column': k.spalte.cid}
        if k.eintrag:
            karte['entryId'] = k.eintrag.cid
        if k.datum:
            karte['date'] = k.datum.isoformat()
        karten.append(karte)
    return {
        'eintraege': [eintrag_dict(e) for e in user.kalender_eintraege.all()],
        'spalten': [{'id': s.cid, 'title': s.titel, 'fixed': s.fest} for s in user.kanban_spalten.all()],
        'karten': karten,
    }


def profil_dict(profil):
    avatar = ''
    if profil.avatar:   # Dateiname enthält eine Zufallskennung -> neues Bild = neue URL (kein altes Bild aus dem Cache)
        avatar = f"{reverse('profilbild')}?v={profil.avatar.name.rsplit('/', 1)[-1]}"
    return {
        'stadt': profil.stadt,
        'avatar': avatar,
        'abo_gekuendigt': profil.abo_gekuendigt,
        'dashboard_layout': profil.dashboard_layout,
        'importiert': profil.importiert,
        'aufgaben_erledigt': profil.aufgaben_erledigt,
        'bundesland': profil.bundesland,
    }


def freunde_dict(user):
    beziehungen = Freundschaft.objects.filter(Q(von=user) | Q(an=user)).select_related('von', 'an')
    freunde, eingehend, ausgehend = [], [], []
    for b in beziehungen:
        anderer = b.an if b.von_id == user.pk else b.von
        if b.angenommen:
            freunde.append({'id': user_id(anderer), 'seit': (b.seit or b.erstellt).date().isoformat()})
        elif b.an_id == user.pk:
            eingehend.append(user_id(anderer))
        else:
            ausgehend.append(user_id(anderer))
    return {'freunde': freunde, 'eingehend': eingehend, 'ausgehend': ausgehend}


def geteilt_dict(g, voll=False):
    """Geteilte Notiz für den Empfänger. voll=True: mit Inhalt (für Vorschau / Noteboard)."""
    daten = {
        'id': g.id, 'von': user_id(g.von), 'art': g.art, 'date': g.datum.isoformat(), 'theme': g.thema, 'tags': g.tags,
        'erhalten': timezone.localtime(g.erhalten).isoformat(timespec='minutes'), 'neu': not g.gesehen,
    }
    if voll:
        daten.update({'content': g.inhalt, 'board': g.board, 'folder': fester_ordner(g.art), 'thumbnail': ''})
    return daten


def geteilt_liste(user):
    return [geteilt_dict(g) for g in user.notizen_erhalten.select_related('von')]


def statistik(user):
    """Für das Dashboard-Widget "Deine Bilanz": belegter Speicher (Bytes) und Anzahl Schnellnotizen."""
    groesse = lambda text: len((text or '').encode())
    speicher = NotizBild.objects.filter(user=user).aggregate(s=Sum('groesse'))['s'] or 0
    speicher += sum(groesse(n.inhalt) + groesse(json.dumps(n.board)) for n in user.notizen.only('inhalt', 'board'))
    speicher += sum(groesse(g.inhalt) + groesse(json.dumps(g.board)) for g in user.notizen_erhalten.only('inhalt', 'board'))
    speicher += sum(groesse(t) for t in user.schnellnotizen.values_list('text', flat=True))
    speicher += sum(groesse(t) + groesse(i) for t, i in user.kalender_eintraege.values_list('titel', 'info'))
    entwurf = SchnellnotizEntwurf.objects.filter(user=user).first()
    speicher += groesse(entwurf.text) if entwurf else 0
    profil = profil_von(user)
    if profil.avatar:
        try:
            speicher += profil.avatar.size
        except OSError:                                   # Datei fehlt (z. B. anderer Rechner ohne media/)
            pass
    return {'speicher': speicher, 'schnellnotizen': user.schnellnotizen.count()}


def nutzerdaten(user):
    """Alles, was die Seiten im VIP-Bereich zum Start brauchen."""
    notizen = user.notizen.select_related('ordner').prefetch_related('bilder')
    return {
        'notizen': [notiz_dict(n) for n in notizen],
        'ordner': ordner_liste(user),
        **aufgaben_dict(user),
        'profil': profil_dict(profil_von(user)),
        'freunde': freunde_dict(user),
        'geteilt': geteilt_liste(user),
        'statistik': statistik(user),
        'urls': {
            'notizen': reverse('notizen_api'),
            'ordner': reverse('ordner_api'),
            'aufgaben': reverse('aufgaben_api'),
            'profil': reverse('profil_api'),
            'avatar': reverse('avatar_api'),
            'konto': reverse('konto_api'),
            'passwort': reverse('passwort_api'),
            'freunde': reverse('freunde_api'),
            'geteilt': reverse('geteilt_api'),
            'import': reverse('import_api'),
            'schnellnotizen': reverse('schnellnotizen_api'),
        },
    }


# =========================================================================================================
#   Ordner
# =========================================================================================================

def ordnername(user, wert, ausser=None):
    name = re.sub(r'\s+', ' ', text(wert, 30, pflicht=True, name='Ordnername'))
    if name.lower() in FESTE_ORDNER:
        raise Fehler(f'„{name}“ ist ein fester Ordner.')
    doppelt = user.ordner.filter(name__iexact=name)
    if ausser:
        doppelt = doppelt.exclude(pk=ausser.pk)
    if doppelt.exists():
        raise Fehler('Ein Ordner mit diesem Namen existiert bereits.')
    return name


def ordner_finden(user, name):
    """Ordner zum Speichern einer Notiz: Archiv / Infinity Board -> None (fester Ordner je nach Art),
    unbekannter Name -> wird angelegt."""
    name = re.sub(r'\s+', ' ', (name or '').strip()) if isinstance(name, str) else ''
    if not name or name.lower() in (ARCHIV.lower(), INFINITY_ORDNER.lower()):
        return None
    if name.lower() == SCHNELLNOTIZEN.lower():
        raise Fehler('In „Schnellnotizen“ landen nur Schnellnotizen aus dem Dashboard.')
    vorhanden = user.ordner.filter(name__iexact=name).first()
    return vorhanden or Ordner.objects.create(user=user, name=ordnername(user, name))


@api_view(['POST'])
def ordner_api(request):
    """POST {name}: Ordner anlegen."""
    daten = lese_daten(request)
    ordner = Ordner.objects.create(user=request.user, name=ordnername(request.user, daten.get('name')))
    return JsonResponse({'id': ordner.id, 'name': ordner.name}, status=201)


@api_view(['PUT', 'DELETE'])
def ordner_einzeln_api(request, pk):
    """PUT {name}: umbenennen.  DELETE: löschen – enthaltene Notizen wandern ins Archiv."""
    ordner = get_object_or_404(Ordner, pk=pk, user=request.user)
    if request.method == 'DELETE':
        ordner.delete()
        return JsonResponse({'ok': True})
    ordner.name = ordnername(request.user, lese_daten(request).get('name'), ausser=ordner)
    ordner.save(update_fields=['name'])
    return JsonResponse({'id': ordner.id, 'name': ordner.name})


# =========================================================================================================
#   Notizen
# =========================================================================================================

ELEMENT_TYPEN = {'sticky', 'text', 'shape', 'image'}


def _element(roh):
    """Whiteboard-Element auf bekannte Felder und gültige Werte reduzieren (Bild-src kommt später)."""
    if not isinstance(roh, dict) or roh.get('type') not in ELEMENT_TYPEN:
        return None
    farbe = roh.get('color')
    element = {
        'id': int(zahl(roh.get('id'), 0, 0, 1e9)),
        'type': roh['type'],
        'x': zahl(roh.get('x')), 'y': zahl(roh.get('y')),
        'w': zahl(roh.get('w'), 100, 1, 20000), 'h': zahl(roh.get('h'), 100, 1, 20000),
        'rot': zahl(roh.get('rot'), 0, -3600, 3600), 'z': int(zahl(roh.get('z'), 1, 0, 1e6)),
        'color': farbe if isinstance(farbe, str) and HEX_FARBE_RE.match(farbe) else '#ffffff',
        'html': roh.get('html') if isinstance(roh.get('html'), str) else '',
    }
    if roh.get('lh') is not None and roh['type'] != 'image':
        element['lh'] = round(zahl(roh.get('lh'), 1.45, 0.5, 3), 2)      # eigener Zeilenabstand im Element
    rand = roh.get('border')
    if roh['type'] == 'text' and isinstance(rand, str) and HEX_FARBE_RE.match(rand):
        element['border'] = rand                       # Randfarbe eines Textfelds (fehlt = kein Rand)
    if len(element['html']) > 100_000:
        raise Fehler('Ein Element enthält zu viel Text.')
    if roh['type'] == 'shape':
        element['shape'] = str(roh.get('shape', ''))[:20]
        fuellung = roh.get('fill')                     # Innenfarbe: Farbe, 'none' = keine, fehlt = Standard
        if fuellung == 'none' or (isinstance(fuellung, str) and HEX_FARBE_RE.match(fuellung)):
            element['fill'] = fuellung
        # Pfeil-Enden hängen an einem Element: { id, u, v } – attach = Spitze, attachTail = Anfang
        for feld in ('attach', 'attachTail'):
            andock = roh.get(feld)
            if isinstance(andock, dict):
                element[feld] = {'id': int(zahl(andock.get('id'), 0, 0, 1e9)),
                                 'u': zahl(andock.get('u'), 0, 0, 1), 'v': zahl(andock.get('v'), 0, 0, 1)}
    # Noteboard: neue Notizblätter sind klein mit fester Größe (mini), neue Zettel und Bilder hängen an einer Zeile
    # im Text (row = data-row des Platzhalters <div class="row_anchor_base"> im Dokument)
    if roh['type'] == 'sticky' and roh.get('mini') is True:
        element['mini'] = True
        # Eigene Größe des Zettel-Fensters (Breite, Höhe des Textbereichs) – fehlt = Standard
        if roh.get('pw') is not None:
            element['pw'] = int(zahl(roh.get('pw'), 400, 240, 4000))
        if roh.get('ph') is not None:
            element['ph'] = int(zahl(roh.get('ph'), 200, 60, 6000))
    zeile = roh.get('row')
    if roh['type'] in ('sticky', 'image') and isinstance(zeile, str) and ZEILE_RE.match(zeile):
        element['row'] = zeile
    if roh['type'] == 'image':
        element['iw'] = zahl(roh.get('iw'), 0, 0, 20000)
        element['ih'] = zahl(roh.get('ih'), 0, 0, 20000)
    return element


def notiz_speichern(user, notiz, daten):
    """Legt eine Notiz an (notiz=None) oder aktualisiert sie. Bilder werden zu Dateien."""
    thema = text(daten.get('theme'), 80, pflicht=True, name='Thema')
    tag_liste = daten.get('tags') if isinstance(daten.get('tags'), list) else []
    tags = []
    for tag in tag_liste[:30]:
        if isinstance(tag, str) and tag.strip().lstrip('#'):
            tags.append(tag.strip().lstrip('#')[:30])
    inhalt = daten.get('content') if isinstance(daten.get('content'), str) else ''
    board = daten.get('board') if isinstance(daten.get('board'), dict) else {}
    elemente_roh = board.get('elements') if isinstance(board.get('elements'), list) else []
    if len(elemente_roh) > 1000:
        raise Fehler('Zu viele Elemente auf dem Board.')

    with transaction.atomic():
        if notiz is None:
            # Die Art wird nur beim Anlegen festgelegt (ein Board wird nie zur Noteboard-Notiz und umgekehrt)
            notiz = Notiz(user=user, art='infinity' if daten.get('art') == 'infinity' else 'noteboard')
        notiz.datum = datum(daten.get('date')) if daten.get('date') else date.today()
        notiz.thema = thema
        notiz.tags = tags
        notiz.ordner = ordner_finden(user, daten.get('folder'))
        notiz.inhalt = ''
        notiz.save()                                   # ID wird für die Bilder gebraucht

        behalten = set()
        elemente = []
        for roh in elemente_roh:
            element = _element(roh)
            if not element:
                continue
            if element['type'] == 'image':
                element['src'] = bild_uebernehmen(user, notiz, roh.get('src'), behalten)
                if not element['src']:
                    continue
            elemente.append(element)

        # Bilder im Dokumenttext ebenfalls als Dateien ablegen – und vorhandene behalten
        # (sonst würden sie beim nächsten Speichern als "nicht mehr benutzt" gelöscht)
        def ersetzen(treffer):
            url = bild_uebernehmen(user, notiz, treffer.group(2), behalten)
            return f'src="{url}"' if url else 'src=""'
        inhalt = INHALT_BILD_RE.sub(ersetzen, inhalt)
        if len(inhalt) > 5_000_000:
            raise Fehler('Der Text der Notiz ist zu lang.')

        notiz.inhalt = inhalt
        notiz.board = {'width': int(zahl(board.get('width'), 0, 0, 20000)),
                       'lineHeight': round(zahl(board.get('lineHeight'), 1.7, 0.5, 3), 2),
                       'elements': elemente}
        ansicht = board.get('view')
        if notiz.art == 'infinity' and isinstance(ansicht, dict):
            # Infinity Board: Ausschnitt (Verschiebung + Zoom) beim Speichern, damit es genauso wieder aufgeht
            notiz.board['view'] = {'x': round(zahl(ansicht.get('x')), 1), 'y': round(zahl(ansicht.get('y')), 1),
                                   'zoom': round(zahl(ansicht.get('zoom'), 1, 0.1, 4), 3)}
        notiz.save()

        # Bilder, die nicht mehr in der Notiz vorkommen, löschen (Dateien gehen per Signal mit)
        for bild in notiz.bilder.exclude(id__in=behalten):
            bild.delete()
    return notiz


def _notiz_antwort(user, notiz, status=200):
    notiz = Notiz.objects.select_related('ordner').prefetch_related('bilder').get(pk=notiz.pk)
    return JsonResponse({'notiz': notiz_dict(notiz), 'ordner': ordner_liste(user)}, status=status)


@api_view(['POST'])
def notizen_api(request):
    """POST {date, theme, tags, folder, content, board}: neue Notiz."""
    notiz = notiz_speichern(request.user, None, lese_daten(request))
    return _notiz_antwort(request.user, notiz, status=201)


@api_view(['PUT', 'DELETE'])
def notiz_api(request, pk):
    """PUT: Notiz aktualisieren.  DELETE: Notiz samt Bildern löschen."""
    notiz = get_object_or_404(Notiz, pk=pk, user=request.user)
    if request.method == 'DELETE':
        notiz.delete()
        return JsonResponse({'ok': True})
    notiz = notiz_speichern(request.user, notiz, lese_daten(request))
    return _notiz_antwort(request.user, notiz)


# =========================================================================================================
#   Kalender + Kanban (werden zusammen gespeichert, weil Aufgaben und Karten verknüpft sind)
# =========================================================================================================

def _cid(wert):
    cid = str(wert if wert is not None else '').strip()[:40]
    if not cid:
        raise Fehler('Eintrag ohne ID.')
    return cid


def _datum_oder_none(wert):
    try:
        return datum(wert, pflicht=False)
    except Fehler:
        return None


def aufgaben_speichern(user, daten):
    """Ersetzt Kalender-Einträge, Kanban-Spalten und -Karten des Benutzers durch den gesendeten Stand."""
    eintraege_roh = daten.get('eintraege', [])
    spalten_roh = daten.get('spalten', [])
    karten_roh = daten.get('karten', [])
    if not all(isinstance(liste, list) for liste in (eintraege_roh, spalten_roh, karten_roh)):
        raise Fehler('Ungültige Anfrage.')
    if len(eintraege_roh) > 10000 or len(karten_roh) > 10000 or len(spalten_roh) > 100:
        raise Fehler('Zu viele Einträge.')

    eintraege, gesehen = [], set()
    for roh in eintraege_roh:
        if not isinstance(roh, dict):
            raise Fehler('Ungültiger Kalender-Eintrag.')
        cid = _cid(roh.get('id'))
        if cid in gesehen:
            continue
        gesehen.add(cid)
        anfang = datum(roh.get('date'))
        ende = datum(roh.get('dateEnd'), pflicht=False) or anfang
        start = roh.get('start') if isinstance(roh.get('start'), str) and ZEIT_RE.match(roh.get('start')) else ''
        schluss = roh.get('end') if isinstance(roh.get('end'), str) and ZEIT_RE.match(roh.get('end')) else ''
        eintraege.append(KalenderEintrag(
            user=user, cid=cid, typ='event' if roh.get('type') == 'event' else 'task',
            titel=text(roh.get('title'), 200, pflicht=True, name='Titel'),
            datum=anfang, datum_ende=max(ende, anfang), ganztags=bool(roh.get('allDay', True)),
            start=start, ende=schluss, wichtig=bool(roh.get('important')),
            info=text(roh.get('info'), 5000, name='Info'), erledigt=bool(roh.get('done')),
        ))

    spalten, gesehen = [], set()
    for roh in spalten_roh:
        if not isinstance(roh, dict):
            raise Fehler('Ungültige Kanban-Spalte.')
        cid = _cid(roh.get('id'))
        if cid in gesehen:
            continue
        gesehen.add(cid)
        fest = cid in dict(FESTE_SPALTEN)
        spalten.append(KanbanSpalte(user=user, cid=cid, titel=text(roh.get('title'), 60, pflicht=True, name='Spaltenname'),
                                    fest=fest, position=len(spalten)))
    for cid, titel in FESTE_SPALTEN:                       # Feste Spalten dürfen nicht verloren gehen
        if cid not in gesehen:
            spalten.append(KanbanSpalte(user=user, cid=cid, titel=titel, fest=True, position=len(spalten)))

    with transaction.atomic():
        user.kanban_karten.all().delete()
        user.kalender_eintraege.all().delete()
        user.kanban_spalten.all().delete()
        spalten_map = {s.cid: s for s in KanbanSpalte.objects.bulk_create(spalten)}
        eintrag_map = {e.cid: e for e in KalenderEintrag.objects.bulk_create(eintraege)}

        karten, gesehen, verknuepft = [], set(), set()
        for roh in karten_roh:
            if not isinstance(roh, dict):
                raise Fehler('Ungültige Kanban-Karte.')
            cid = _cid(roh.get('id'))
            if cid in gesehen:
                continue
            gesehen.add(cid)
            eintrag = eintrag_map.get(str(roh.get('entryId'))) if roh.get('entryId') is not None else None
            if eintrag and (eintrag.typ != 'task' or eintrag.cid in verknuepft):
                eintrag = None                              # Jede Aufgabe hat höchstens eine Karte
            if eintrag:
                verknuepft.add(eintrag.cid)
            karten.append(KanbanKarte(
                user=user, cid=cid, spalte=spalten_map.get(str(roh.get('column'))) or spalten_map['todo'],
                text=text(roh.get('text'), 200, pflicht=True, name='Kartentext'), position=len(karten),
                eintrag=eintrag, datum=_datum_oder_none(roh.get('date')),
            ))
        KanbanKarte.objects.bulk_create(karten)


@api_view(['GET', 'PUT', 'POST'])
def aufgaben_api(request):
    """GET: aktueller Stand.  PUT (bzw. POST beim Verlassen der Seite): kompletten Stand speichern."""
    if request.method != 'GET':
        aufgaben_speichern(request.user, lese_daten(request))
    return JsonResponse(aufgaben_dict(request.user))


# =========================================================================================================
#   Profil, Konto, Passwort
# =========================================================================================================

def _layout(wert):
    if wert is None:
        return None
    if not isinstance(wert, list) or len(wert) > 30:
        raise Fehler('Ungültiges Dashboard-Layout.')
    layout = []
    for item in wert:
        if not isinstance(item, dict) or not isinstance(item.get('id'), str):
            raise Fehler('Ungültiges Dashboard-Layout.')
        layout.append({'id': item['id'][:30], **{k: int(zahl(item.get(k), 0, 0, 500)) for k in ('x', 'y', 'w', 'h')}})
    return layout


@api_view(['POST'])
def profil_api(request):
    """POST {stadt?, bundesland?, abo_gekuendigt?, dashboard_layout?, aufgaben_erledigt_dazu?}: nur die gesendeten Felder werden geändert.
    aufgaben_erledigt_dazu = n: Zähler für die Statistik um n erhöhen (Kanban: Karte auf "Fertig – ablegen zum Löschen")."""
    daten = lese_daten(request)
    profil = profil_von(request.user)
    felder = []
    if 'stadt' in daten:
        profil.stadt = text(daten['stadt'], 80, pflicht=True, name='Stadt')
        felder.append('stadt')
    if 'bundesland' in daten:
        kuerzel = str(daten['bundesland'] or '')
        if kuerzel and kuerzel not in dict(BUNDESLAENDER):
            raise Fehler('Unbekanntes Bundesland.')
        profil.bundesland = kuerzel
        felder.append('bundesland')
    if 'abo_gekuendigt' in daten:
        profil.abo_gekuendigt = bool(daten['abo_gekuendigt'])
        felder.append('abo_gekuendigt')
    if 'dashboard_layout' in daten:
        profil.dashboard_layout = _layout(daten['dashboard_layout'])
        felder.append('dashboard_layout')
    if felder:
        profil.save(update_fields=felder)
    if 'aufgaben_erledigt_dazu' in daten:
        # Direkt in der Datenbank hochzählen – so geht nichts verloren, wenn zwei Anfragen gleichzeitig kommen
        Profil.objects.filter(pk=profil.pk).update(aufgaben_erledigt=F('aufgaben_erledigt') + int(zahl(daten['aufgaben_erledigt_dazu'], 0, 0, 1000)))
        profil.refresh_from_db()
    return JsonResponse(profil_dict(profil))


def avatar_speichern(profil, src):
    daten = _decode_data_url(src, AVATAR_MAX)
    if not daten:
        raise Fehler('Ungültiges Bild.')
    if profil.avatar:
        profil.avatar.delete(save=False)
    profil.avatar.save(f'{profil.user_id}_{uuid.uuid4().hex[:8]}.{BILD_TYPEN[daten[0]]}', ContentFile(daten[1]), save=True)


@api_view(['POST', 'DELETE'])
def avatar_api(request):
    """POST {bild: Data-URL}: Profilbild setzen.  DELETE: entfernen."""
    profil = profil_von(request.user)
    if request.method == 'DELETE':
        if profil.avatar:
            profil.avatar.delete(save=True)
    else:
        avatar_speichern(profil, lese_daten(request).get('bild'))
    return JsonResponse(profil_dict(profil))


@api_view(['POST'])
def konto_api(request):
    """POST {username, email}: Benutzername und E-Mail ändern."""
    daten = lese_daten(request)
    username = text(daten.get('username'), 20, pflicht=True, name='Benutzername')
    email = text(daten.get('email'), 254, pflicht=True, name='E-Mail')
    if not USERNAME_RE.match(username):
        raise Fehler('Benutzername: 3–20 Zeichen, nur Buchstaben, Zahlen, _ . -')
    try:
        validate_email(email)
    except ValidationError:
        raise Fehler('Bitte gib eine gültige E-Mail-Adresse ein.')
    andere = User.objects.exclude(pk=request.user.pk)
    if andere.filter(username__iexact=username).exists():
        raise Fehler('Dieser Benutzername ist schon vergeben.')
    if andere.filter(email__iexact=email).exists():
        raise Fehler('Diese E-Mail-Adresse wird bereits verwendet.')
    request.user.username = username
    request.user.email = email.lower()
    request.user.save(update_fields=['username', 'email'])
    return JsonResponse({'username': request.user.username, 'email': request.user.email, 'user_id': user_id(request.user)})


@api_view(['POST'])
def passwort_api(request):
    """POST {alt, neu, wiederholen}: Passwort ändern (mit Djangos Passwort-Regeln). Angemeldet bleiben."""
    daten = lese_daten(request)
    form = PasswordChangeForm(request.user, data={
        'old_password': daten.get('alt', ''), 'new_password1': daten.get('neu', ''), 'new_password2': daten.get('wiederholen', ''),
    })
    if not form.is_valid():
        meldungen = [m for fehler in form.errors.values() for m in fehler]
        raise Fehler(' '.join(meldungen) or 'Passwort konnte nicht geändert werden.')
    form.save()
    update_session_auth_hash(request, form.user)
    return JsonResponse({'ok': True})


# =========================================================================================================
#   Freunde
# =========================================================================================================

def finde_user(wert):
    treffer = USER_ID_RE.match((wert or '').strip()) if isinstance(wert, str) else None
    if not treffer:
        raise Fehler('Ungültige UserID. Format: name#1234')
    anderer = User.objects.filter(pk=int(treffer.group(2)), username__iexact=treffer.group(1)).first()
    if not anderer:
        raise Fehler('Diese UserID gibt es nicht.', status=404)
    return anderer


@api_view(['POST'])
def freunde_api(request):
    """POST {aktion, user_id}: anfragen | annehmen | ablehnen | zurueckziehen | entfernen."""
    daten = lese_daten(request)
    ich = request.user
    anderer = finde_user(daten.get('user_id'))
    if anderer == ich:
        raise Fehler('Das ist deine eigene UserID 😉')
    aktion = daten.get('aktion')
    von_mir = Freundschaft.objects.filter(von=ich, an=anderer).first()
    an_mich = Freundschaft.objects.filter(von=anderer, an=ich).first()

    if aktion == 'anfragen':
        if (von_mir and von_mir.angenommen) or (an_mich and an_mich.angenommen):
            raise Fehler('Ihr seid bereits befreundet.')
        if von_mir:
            raise Fehler('Du hast bereits eine Anfrage gesendet.')
        if an_mich:                                       # Gegenseitig angefragt -> befreundet
            an_mich.angenommen, an_mich.seit = True, timezone.now()
            an_mich.save()
        else:
            Freundschaft.objects.create(von=ich, an=anderer)
    elif aktion == 'annehmen':
        if not an_mich or an_mich.angenommen:
            raise Fehler('Keine offene Anfrage gefunden.', status=404)
        an_mich.angenommen, an_mich.seit = True, timezone.now()
        an_mich.save()
    elif aktion == 'ablehnen':
        if not an_mich or an_mich.angenommen:
            raise Fehler('Keine offene Anfrage gefunden.', status=404)
        an_mich.delete()
    elif aktion == 'zurueckziehen':
        if not von_mir or von_mir.angenommen:
            raise Fehler('Keine offene Anfrage gefunden.', status=404)
        von_mir.delete()
    elif aktion == 'entfernen':
        beziehung = von_mir if von_mir and von_mir.angenommen else an_mich if an_mich and an_mich.angenommen else None
        if not beziehung:
            raise Fehler('Ihr seid nicht befreundet.', status=404)
        beziehung.delete()
        # Noch nicht gespeicherte geteilte Notizen zwischen beiden verschwinden mit
        GeteilteNotiz.objects.filter(Q(von=ich, an=anderer) | Q(von=anderer, an=ich)).delete()
    else:
        raise Fehler('Unbekannte Aktion.')
    return JsonResponse(freunde_dict(ich))


# =========================================================================================================
#   Notizen mit Freunden teilen
# =========================================================================================================

def sind_befreundet(a, b):
    return Freundschaft.objects.filter(Q(von=a, an=b) | Q(von=b, an=a), angenommen=True).exists()


def _bild_ids(inhalt, board):
    """Alle Bild-IDs, auf die Dokumenttext und Board-Elemente verweisen."""
    quellen = [inhalt] + [e.get('src') or '' for e in (board or {}).get('elements', []) if isinstance(e, dict)]
    return {i for q in quellen for i in BILD_ID_RE.findall(q)}


def _bild_kopie(bild, user, notiz=None, geteilt=None):
    neu = NotizBild(user=user, notiz=notiz, geteilt=geteilt, typ=bild.typ, groesse=bild.groesse)
    with bild.datei.open('rb') as datei:
        neu.datei.save(f'{neu.id}.{BILD_TYPEN.get(bild.typ, "png")}', ContentFile(datei.read()), save=False)
    neu.save()
    return neu


def _urls_ersetzen(inhalt, board, neue_urls):
    """Bild-URLs in Text und Board austauschen ({alte URL: neue URL})."""
    for alt, neu in neue_urls.items():
        inhalt = inhalt.replace(alt, neu)
    board = dict(board or {})
    board['elements'] = [
        {**e, 'src': neue_urls.get(e.get('src'), e.get('src'))} if isinstance(e, dict) and e.get('type') == 'image' else e
        for e in board.get('elements', [])
    ]
    return inhalt, board


@api_view(['POST'])
def geteilt_api(request):
    """POST {notiz, an}: eigene Notiz (id) an einen Freund (UserID) schicken – als Kopie inkl. Bilder."""
    daten = lese_daten(request)
    notiz = get_object_or_404(Notiz, pk=int(zahl(daten.get('notiz'), 0, 0, 1e12)), user=request.user)
    an = finde_user(daten.get('an'))
    if an == request.user:
        raise Fehler('Das bist du selbst 😉')
    if not sind_befreundet(request.user, an):
        raise Fehler('Ihr seid nicht befreundet.', status=403)

    with transaction.atomic():
        geteilt = GeteilteNotiz.objects.create(von=request.user, an=an, datum=notiz.datum, art=notiz.art, thema=notiz.thema,
                                               tags=notiz.tags, inhalt=notiz.inhalt, board=notiz.board)
        neue_urls = {}
        for bild in NotizBild.objects.filter(user=request.user, id__in=_bild_ids(notiz.inhalt, notiz.board)):
            neue_urls[bild_url(bild)] = bild_url(_bild_kopie(bild, an, geteilt=geteilt))
        geteilt.inhalt, geteilt.board = _urls_ersetzen(notiz.inhalt, notiz.board, neue_urls)
        geteilt.save(update_fields=['inhalt', 'board'])
    return JsonResponse({'ok': True}, status=201)


@api_view(['GET', 'POST', 'DELETE'])
def geteilt_einzeln_api(request, pk):
    """Nur für den Empfänger.
    GET: mit Inhalt (Vorschau / im Noteboard öffnen) – gilt danach als gesehen.
    POST {aktion: "speichern"}: als eigene Notiz ins Archiv, Datum = Tag, an dem sie angekommen ist.
    DELETE: geteilte Notiz verwerfen."""
    geteilt = get_object_or_404(GeteilteNotiz.objects.select_related('von'), pk=pk, an=request.user)

    if request.method == 'GET':
        if not geteilt.gesehen:
            geteilt.gesehen = True
            geteilt.save(update_fields=['gesehen'])
        return JsonResponse({'geteilt': geteilt_dict(geteilt, voll=True)})

    if request.method == 'DELETE':
        geteilt.delete()
        return JsonResponse({'geteilt': geteilt_liste(request.user)})

    if lese_daten(request).get('aktion') != 'speichern':
        raise Fehler('Unbekannte Aktion.')
    with transaction.atomic():
        notiz = Notiz.objects.create(user=request.user, ordner=None, datum=timezone.localtime(geteilt.erhalten).date(), thema=geteilt.thema,
                                     tags=geteilt.tags, inhalt='', board={})
        neue_urls = {}
        for bild in NotizBild.objects.filter(user=request.user, id__in=_bild_ids(geteilt.inhalt, geteilt.board)):
            if bild.notiz_id is None:                     # Kopie aus dem Teilen -> gehört jetzt zur Notiz
                bild.notiz, bild.geteilt = notiz, None
                bild.save(update_fields=['notiz', 'geteilt'])
            else:                                         # schon in einer anderen Notiz (z. B. über das Noteboard gespeichert)
                neue_urls[bild_url(bild)] = bild_url(_bild_kopie(bild, request.user, notiz=notiz))
        notiz.inhalt, notiz.board = _urls_ersetzen(geteilt.inhalt, geteilt.board, neue_urls)
        notiz.save(update_fields=['inhalt', 'board'])
        geteilt.delete()
    notiz = Notiz.objects.select_related('ordner').prefetch_related('bilder').get(pk=notiz.pk)
    return JsonResponse({'notiz': notiz_dict(notiz), 'geteilt': geteilt_liste(request.user)}, status=201)


# =========================================================================================================
#   Einmalige Übernahme der alten Browserdaten (localStorage)
# =========================================================================================================

@api_view(['POST'])
def import_api(request):
    """POST {notes, folders, entries, kanbanColumns, kanbanTasks, city, avatar, aboCancelled, dashboardLayout}.
    Läuft einmal pro Browser (danach löscht base.js die alten Schlüssel) – also auch auf PC UND Notebook.
    Notizen kommen dazu, Kalender/Kanban werden über die IDs zusammengeführt, Profilwerte nur, wenn noch Standard.
    Einzelne fehlerhafte Notizen werden übersprungen, nicht der ganze Import."""
    user = request.user
    profil = profil_von(user)
    daten = lese_daten(request)
    ergebnis = {'notizen': 0, 'ordner': 0, 'uebersprungen': 0}

    with transaction.atomic():
        for ordner in daten.get('folders') or []:
            name = ordner.get('name') if isinstance(ordner, dict) else ordner
            try:
                with transaction.atomic():
                    if isinstance(name, str) and not user.ordner.filter(name__iexact=name.strip()).exists():
                        Ordner.objects.create(user=user, name=ordnername(user, name))
                        ergebnis['ordner'] += 1
            except Fehler:
                pass

        for notiz in daten.get('notes') or []:
            try:
                with transaction.atomic():
                    notiz_speichern(user, None, notiz if isinstance(notiz, dict) else {})
                    ergebnis['notizen'] += 1
            except Fehler:
                ergebnis['uebersprungen'] += 1

        if daten.get('entries') or daten.get('kanbanTasks') or daten.get('kanbanColumns'):
            # Vorhandenes behalten, aus dem Browser nur ergänzen, was es noch nicht gibt (gleiche ID = gleicher Eintrag)
            stand = aufgaben_dict(user)
            for ziel, quelle in (('eintraege', 'entries'), ('spalten', 'kanbanColumns'), ('karten', 'kanbanTasks')):
                vorhanden = {str(x['id']) for x in stand[ziel]}
                neu = daten.get(quelle) if isinstance(daten.get(quelle), list) else []
                stand[ziel] += [x for x in neu if isinstance(x, dict) and str(x.get('id')) not in vorhanden]
            aufgaben_speichern(user, stand)

        if isinstance(daten.get('city'), str) and daten['city'].strip() and profil.stadt == 'Berlin':
            profil.stadt = daten['city'].strip()[:80]
        if daten.get('aboCancelled') in ('1', True):
            profil.abo_gekuendigt = True
        if daten.get('dashboardLayout') is not None and profil.dashboard_layout is None:
            try:
                profil.dashboard_layout = _layout(daten['dashboardLayout'])
            except Fehler:
                pass
        if isinstance(daten.get('avatar'), str) and daten['avatar'] and not profil.avatar:
            try:
                avatar_speichern(profil, daten['avatar'])
            except Fehler:
                pass
        profil.importiert = True
        profil.save()

    return JsonResponse({'importiert': True, **ergebnis})


# =========================================================================================================
#   Schnellnotizen (Dashboard-Widget -> fester Ordner "Schnellnotizen")
# =========================================================================================================

def _schnellnotiz_dict(notiz):
    return {'id': notiz.id, 'text': notiz.text, 'farbe': notiz.farbe, 'erstellt': notiz.erstellt.isoformat()}


@api_view(['GET', 'POST'])
def schnellnotizen_api(request):
    """GET: Entwurf + alle abgelegten Schnellnotizen.  POST {text}: als Schnellnotiz ablegen, Entwurf leeren."""
    if request.method == 'GET':
        entwurf = SchnellnotizEntwurf.objects.filter(user=request.user).first()
        return JsonResponse({
            'entwurf': entwurf.text if entwurf else '',
            'notizen': [_schnellnotiz_dict(n) for n in request.user.schnellnotizen.all()],
        })
    inhalt = text(lese_daten(request).get('text'), SCHNELLNOTIZ_MAX, name='Schnellnotiz')
    if not inhalt:
        raise Fehler('Die Schnellnotiz ist leer.')
    notiz = Schnellnotiz.objects.create(user=request.user, text=inhalt)
    SchnellnotizEntwurf.objects.filter(user=request.user).update(text='')
    return JsonResponse(_schnellnotiz_dict(notiz), status=201)


@api_view(['POST'])
def schnellnotiz_entwurf_api(request):
    """POST {text}: aktuellen Text im Dashboard-Widget sichern (automatisch beim Tippen)."""
    inhalt = lese_daten(request).get('text', '')
    if not isinstance(inhalt, str):
        raise Fehler('Ungültige Anfrage.')
    if len(inhalt) > SCHNELLNOTIZ_MAX:
        raise Fehler(f'Höchstens {SCHNELLNOTIZ_MAX} Zeichen.')
    SchnellnotizEntwurf.objects.update_or_create(user=request.user, defaults={'text': inhalt})
    return JsonResponse({'ok': True})


@api_view(['PUT', 'DELETE'])
def schnellnotiz_api(request, pk):
    """PUT {text}: eigene Schnellnotiz bearbeiten.  DELETE: löschen.  (Fremde gibt es für den Benutzer nicht -> 404.)"""
    notiz = get_object_or_404(Schnellnotiz, pk=pk, user=request.user)
    if request.method == 'DELETE':
        notiz.delete()
        return JsonResponse({'ok': True})
    inhalt = text(lese_daten(request).get('text'), SCHNELLNOTIZ_MAX, name='Schnellnotiz')
    if not inhalt:
        raise Fehler('Die Schnellnotiz ist leer.')
    notiz.text = inhalt
    notiz.save(update_fields=['text'])
    return JsonResponse(_schnellnotiz_dict(notiz))
