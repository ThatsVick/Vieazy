import json

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from .models import TEXT_DUNKEL, Schnellnotiz, SchnellnotizEntwurf, kontrast, zufaellige_farbe


class FarbeTests(TestCase):
    def test_zufaellige_farbe_immer_gut_lesbar(self):
        for _ in range(500):
            farbe = zufaellige_farbe()
            rgb = tuple(int(farbe[i:i + 2], 16) for i in (1, 3, 5))
            self.assertGreaterEqual(kontrast(rgb, TEXT_DUNKEL), 7, farbe)


class SchnellnotizApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('anna', 'anna@example.com', 'Test-Passwort-123')
        self.other = User.objects.create_user('ben', 'ben@example.com', 'Test-Passwort-123')
        self.url = reverse('schnellnotizen_api')
        self.entwurf_url = reverse('schnellnotiz_entwurf_api')

    def post_json(self, url, daten):
        return self.client.post(url, json.dumps(daten), content_type='application/json')

    def test_ohne_anmeldung_401(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.post_json(self.url, {'text': 'x'}).status_code, 401)
        self.assertEqual(self.post_json(self.entwurf_url, {'text': 'x'}).status_code, 401)

    def test_entwurf_speichern_und_laden(self):
        self.client.force_login(self.user)
        self.assertEqual(self.post_json(self.entwurf_url, {'text': 'Milch kaufen'}).status_code, 200)
        self.assertEqual(self.client.get(self.url).json()['entwurf'], 'Milch kaufen')
        # Formulardaten (sendBeacon beim Verlassen der Seite) gehen auch
        self.client.post(self.entwurf_url, {'text': 'Brot'})
        self.assertEqual(SchnellnotizEntwurf.objects.get(user=self.user).text, 'Brot')

    def test_ablegen_leert_entwurf(self):
        self.client.force_login(self.user)
        self.post_json(self.entwurf_url, {'text': 'Idee'})
        antwort = self.post_json(self.url, {'text': '  Idee  '})
        self.assertEqual(antwort.status_code, 201)
        self.assertEqual(antwort.json()['text'], 'Idee')
        self.assertRegex(antwort.json()['farbe'], r'^#[0-9a-f]{6}$')
        daten = self.client.get(self.url).json()
        self.assertEqual(daten['entwurf'], '')
        self.assertEqual(len(daten['notizen']), 1)

    def test_leer_oder_zu_lang_abgelehnt(self):
        self.client.force_login(self.user)
        self.assertEqual(self.post_json(self.url, {'text': '   '}).status_code, 400)
        self.assertEqual(self.post_json(self.url, {'text': 'x' * 5001}).status_code, 400)
        self.assertEqual(Schnellnotiz.objects.count(), 0)

    def test_jeder_sieht_und_loescht_nur_eigene(self):
        notiz = Schnellnotiz.objects.create(user=self.other, text='Geheim')
        self.client.force_login(self.user)
        self.assertEqual(self.client.get(self.url).json()['notizen'], [])
        loeschen = reverse('schnellnotiz_api', args=[notiz.pk])
        self.assertEqual(self.client.delete(loeschen).status_code, 404)
        self.assertTrue(Schnellnotiz.objects.filter(pk=notiz.pk).exists())

        eigene = Schnellnotiz.objects.create(user=self.user, text='Meins')
        self.assertEqual(self.client.delete(reverse('schnellnotiz_api', args=[eigene.pk])).status_code, 200)
        self.assertFalse(Schnellnotiz.objects.filter(pk=eigene.pk).exists())

    def test_schnellnotiz_bearbeiten(self):
        eigene = Schnellnotiz.objects.create(user=self.user, text='Alt')
        fremde = Schnellnotiz.objects.create(user=self.other, text='Fremd')
        self.client.force_login(self.user)
        senden = lambda pk, daten: self.client.put(reverse('schnellnotiz_api', args=[pk]), json.dumps(daten), content_type='application/json')
        self.assertEqual(senden(fremde.pk, {'text': 'Hack'}).status_code, 404)
        self.assertEqual(senden(eigene.pk, {'text': '   '}).status_code, 400)
        self.assertEqual(senden(eigene.pk, {'text': ' Neu '}).json()['text'], 'Neu')
        fremde.refresh_from_db()
        self.assertEqual(fremde.text, 'Fremd')


# =========================================================================================================
#   Backend für Notizen, Ordner, Bilder, Kalender/Kanban, Profil, Freunde, Import
# =========================================================================================================

import base64
import shutil
import tempfile

from django.test import override_settings
from django.utils import timezone

from .models import Freundschaft, GeteilteNotiz, KalenderEintrag, KanbanKarte, Notiz, NotizBild, Ordner, Profil

# 1×1-PNG als Data-URL
PNG = 'data:image/png;base64,' + base64.b64encode(bytes.fromhex(
    '89504e470d0a1a0a0000000d4948445200000001000000010806000000'
    '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082')).decode()

MEDIA = tempfile.mkdtemp(prefix='vieazy_test_media_')


@override_settings(MEDIA_ROOT=MEDIA)
class BackendTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.anna = User.objects.create_user('anna', 'anna@example.com', 'Test-Passwort-123')
        self.ben = User.objects.create_user('ben', 'ben@example.com', 'Test-Passwort-123')
        self.client.force_login(self.anna)

    def send(self, methode, url, daten=None):
        return getattr(self.client, methode)(url, json.dumps(daten or {}), content_type='application/json')

    def notiz(self, **extra):
        daten = {'date': '2026-12-15', 'theme': 'Test', 'tags': ['#A', 'B'], 'folder': 'Archiv',
                 'content': '<p>Hallo</p>', 'board': {'width': 900, 'elements': []}}
        daten.update(extra)
        return self.send('post', reverse('notizen_api'), daten)

    # ---------------------------------------------------------------- Notizen & Bilder
    def test_notiz_anlegen_mit_bild_wird_datei(self):
        antwort = self.notiz(board={'width': 900, 'elements': [
            {'id': 1, 'type': 'image', 'x': 10, 'y': 10, 'w': 50, 'h': 50, 'src': PNG},
            {'id': 2, 'type': 'sticky', 'x': 0, 'y': 0, 'w': 100, 'h': 100, 'color': 'javascript:alert(1)', 'html': 'Hi'},
            {'id': 3, 'type': 'unbekannt'},
        ]})
        self.assertEqual(antwort.status_code, 201)
        notiz = antwort.json()['notiz']
        self.assertEqual(notiz['tags'], ['A', 'B'])
        elemente = notiz['board']['elements']
        self.assertEqual(len(elemente), 2)                         # unbekannter Typ fliegt raus
        self.assertRegex(elemente[0]['src'], r'^/bilder/[0-9a-f-]{36}/$')
        self.assertEqual(elemente[1]['color'], '#ffffff')          # ungültige Farbe wird ersetzt
        self.assertEqual(NotizBild.objects.count(), 1)
        self.assertEqual(self.client.get(elemente[0]['src']).status_code, 200)

    def test_form_fuellung_andocken_und_zeilenabstand(self):
        notiz = self.notiz(board={'width': 900, 'lineHeight': 9, 'elements': [
            {'id': 1, 'type': 'sticky', 'x': 0, 'y': 0, 'w': 100, 'h': 100, 'lh': 2.2},
            {'id': 2, 'type': 'shape', 'shape': 'arrow', 'fill': 'rot', 'attach': {'id': 1, 'u': 2, 'v': 0.5},
             'attachTail': {'id': 3, 'u': 0, 'v': -1}},
            {'id': 3, 'type': 'shape', 'shape': 'rect', 'fill': 'none'},
            {'id': 4, 'type': 'shape', 'shape': 'oval', 'fill': '#40c9ff'},
        ]}).json()['notiz']
        self.assertEqual(notiz['board']['lineHeight'], 3)               # auf 1–3 begrenzt
        self.assertEqual(notiz['board']['elements'][0]['lh'], 2.2)
        pfeil, rechteck, oval = notiz['board']['elements'][1:]
        self.assertNotIn('fill', pfeil)                                  # ungültige Füllung fliegt raus
        self.assertEqual(pfeil['attach'], {'id': 1, 'u': 1, 'v': 0.5})
        self.assertEqual(pfeil['attachTail'], {'id': 3, 'u': 0, 'v': 0})
        self.assertEqual(rechteck['fill'], 'none')
        self.assertEqual(oval['fill'], '#40c9ff')

    def test_infinity_board_speichern(self):
        """Art wird beim Anlegen festgelegt und bleibt; Ausschnitt + negative Koordinaten werden gespeichert."""
        antwort = self.notiz(art='infinity', content='<p>weg</p>', board={'width': 900, 'view': {'x': -120.55, 'y': 40, 'zoom': 9},
                             'elements': [{'id': 1, 'type': 'sticky', 'x': -500, 'y': -80, 'w': 200, 'h': 200}]})
        notiz = antwort.json()['notiz']
        self.assertEqual(notiz['art'], 'infinity')
        self.assertEqual(notiz['board']['view'], {'x': -120.5, 'y': 40.0, 'zoom': 4.0})   # Zoom höchstens 400 %
        self.assertEqual(notiz['board']['elements'][0]['x'], -500)
        # Nachträglich zur Noteboard-Notiz machen geht nicht
        antwort = self.send('put', reverse('notiz_api', args=[notiz['id']]), {'theme': 'X', 'art': 'noteboard', 'board': {}})
        self.assertEqual(antwort.json()['notiz']['art'], 'infinity')
        # Noteboard-Notizen haben keinen Ausschnitt
        normal = self.notiz(board={'width': 900, 'view': {'x': 1, 'y': 1, 'zoom': 1}, 'elements': []}).json()['notiz']
        self.assertEqual(normal['art'], 'noteboard')
        self.assertNotIn('view', normal['board'])

    def test_fester_ordner_infinity_board(self):
        """Infinity Boards ohne eigenen Ordner liegen im festen Ordner „Infinity Board“ (wie das Archiv)."""
        board = self.notiz(art='infinity', folder='Infinity Board').json()['notiz']
        self.assertEqual(board['folder'], 'Infinity Board')
        self.assertIsNone(Notiz.objects.get(pk=board['id']).ordner)
        # Auch „Archiv“ als Ziel landet bei einem Board im festen Infinity-Ordner
        self.assertEqual(self.notiz(art='infinity', folder='Archiv').json()['notiz']['folder'], 'Infinity Board')
        # Noteboard-Notizen bleiben im Archiv; eigene Ordner gehen für beide
        self.assertEqual(self.notiz(folder='Infinity Board').json()['notiz']['folder'], 'Archiv')
        self.assertEqual(self.notiz(art='infinity', folder='Projekte').json()['notiz']['folder'], 'Projekte')
        # Ein eigener Ordner mit dem Namen geht nicht
        antwort = self.send('post', reverse('ordner_api'), {'name': 'infinity board'})
        self.assertEqual(antwort.status_code, 400)
        # Demo auf der Tools-Seite
        self.assertContains(self.client.get(reverse('tools')), reverse('infinity_demo'))
        demo = self.client.get(reverse('infinity_demo'))
        self.assertContains(demo, 'data-mode="infinity"')
        self.assertContains(demo, 'data-demo="true"')

    def test_kleine_notizblaetter_und_zeilen(self):
        """Noteboard: mini (feste Größe) und row (Zeile im Text) bleiben erhalten, ungültige Werte fliegen raus."""
        antwort = self.notiz(content='<p>A</p><div class="row_anchor_base" data-row="rabc123" contenteditable="false" style="height: 122px;"></div>',
                             board={'width': 900, 'elements': [
            {'id': 1, 'type': 'sticky', 'mini': True, 'row': 'rabc123', 'x': 40, 'y': 60, 'w': 100, 'h': 90, 'html': '<b>Hi</b>',
             'pw': 520, 'ph': 9},
            {'id': 2, 'type': 'image', 'row': 'rabc123', 'x': 200, 'y': 60, 'w': 50, 'h': 50, 'src': PNG},
            {'id': 3, 'type': 'sticky', 'mini': 'ja', 'row': '"><script>', 'x': 0, 'y': 0, 'w': 200, 'h': 200},
            {'id': 4, 'type': 'text', 'mini': True, 'row': 'rabc123', 'x': 0, 'y': 0, 'w': 200, 'h': 50},
        ]})
        elemente = antwort.json()['notiz']['board']['elements']
        self.assertEqual((elemente[0]['mini'], elemente[0]['row']), (True, 'rabc123'))
        self.assertEqual((elemente[0]['pw'], elemente[0]['ph']), (520, 60))      # Fenstergröße, zu klein -> Minimum
        self.assertEqual(elemente[1]['row'], 'rabc123')
        self.assertNotIn('mini', elemente[2])
        self.assertNotIn('pw', elemente[2])
        self.assertNotIn('row', elemente[2])
        self.assertNotIn('mini', elemente[3])                     # nur Notizblätter sind klein
        self.assertNotIn('row', elemente[3])                      # nur Notizblätter und Bilder hängen in Zeilen
        self.assertIn('row_anchor_base', antwort.json()['notiz']['content'])

    def test_infinity_seite_und_teilen(self):
        seite = self.client.get(reverse('infinity'))
        self.assertContains(seite, 'data-mode="infinity"')
        self.assertContains(seite, 'zoom_infinity')
        self.assertContains(self.client.get(reverse('noteboard')), 'data-mode="noteboard"')
        Freundschaft.objects.create(von=self.anna, an=self.ben, angenommen=True)
        notiz = self.notiz(art='infinity').json()['notiz']
        self.send('post', reverse('geteilt_api'), {'notiz': notiz['id'], 'an': 'ben#%04d' % self.ben.pk})
        self.assertEqual(GeteilteNotiz.objects.get().art, 'infinity')

    def test_textfeld_rand(self):
        notiz = self.notiz(board={'width': 900, 'elements': [
            {'id': 1, 'type': 'text', 'border': '#ff4d6d'},
            {'id': 2, 'type': 'text', 'border': 'rot'},
            {'id': 3, 'type': 'sticky', 'border': '#ff4d6d'},
        ]}).json()['notiz']
        mit_rand, ungueltig, blatt = notiz['board']['elements']
        self.assertEqual(mit_rand['border'], '#ff4d6d')
        self.assertNotIn('border', ungueltig)                           # ungültige Farbe fliegt raus
        self.assertNotIn('border', blatt)                               # Rand gibt es nur bei Textfeldern

    def test_bild_im_dokumenttext_wird_datei(self):
        notiz = self.notiz(content=f'<p>Bild:</p><img src="{PNG}">').json()['notiz']
        self.assertNotIn('data:image', notiz['content'])
        self.assertIn('/bilder/', notiz['content'])

    def test_fremdes_bild_und_fremde_notiz_unsichtbar(self):
        url = self.notiz(board={'width': 900, 'elements': [{'id': 1, 'type': 'image', 'src': PNG}]}).json()['notiz']['board']['elements'][0]['src']
        notiz_id = Notiz.objects.get().id
        self.client.force_login(self.ben)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.send('put', reverse('notiz_api', args=[notiz_id]), {'theme': 'X'}).status_code, 404)
        self.assertEqual(self.client.delete(reverse('notiz_api', args=[notiz_id])).status_code, 404)
        # Fremde Bild-URL in eigener Notiz wird verworfen
        eigene = self.notiz(board={'width': 900, 'elements': [{'id': 1, 'type': 'image', 'src': url}]}).json()['notiz']
        self.assertEqual(eigene['board']['elements'], [])
        self.assertEqual(Notiz.objects.get(pk=notiz_id).user, self.anna)

    def test_bild_entfernt_und_notiz_geloescht_raeumt_auf(self):
        antwort = self.notiz(board={'width': 900, 'elements': [{'id': 1, 'type': 'image', 'src': PNG}]}).json()
        notiz_id, url = antwort['notiz']['id'], antwort['notiz']['board']['elements'][0]['src']
        # Gleiches Bild bleibt beim erneuten Speichern erhalten
        self.send('put', reverse('notiz_api', args=[notiz_id]), {**antwort['notiz']})
        self.assertEqual(NotizBild.objects.count(), 1)
        # Bild aus dem Board genommen -> gelöscht
        self.send('put', reverse('notiz_api', args=[notiz_id]), {**antwort['notiz'], 'board': {'elements': []}})
        self.assertEqual(NotizBild.objects.count(), 0)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.delete(reverse('notiz_api', args=[notiz_id])).status_code, 200)
        self.assertEqual(Notiz.objects.count(), 0)

    def test_notiz_in_neuen_ordner_und_feste_namen(self):
        antwort = self.notiz(folder='Schule').json()
        self.assertEqual(antwort['notiz']['folder'], 'Schule')
        self.assertEqual([o['name'] for o in antwort['ordner']], ['Schule'])
        self.assertEqual(self.notiz(folder='schnellnotizen').status_code, 400)
        self.assertEqual(self.notiz(theme='  ').status_code, 400)

    # ---------------------------------------------------------------- Ordner
    def test_ordner_anlegen_umbenennen_loeschen(self):
        ordner = self.send('post', reverse('ordner_api'), {'name': 'Projekte'}).json()
        self.assertEqual(self.send('post', reverse('ordner_api'), {'name': 'projekte'}).status_code, 400)
        self.assertEqual(self.send('post', reverse('ordner_api'), {'name': 'Archiv'}).status_code, 400)
        self.notiz(folder='Projekte')
        url = reverse('ordner_einzeln_api', args=[ordner['id']])
        self.assertEqual(self.send('put', url, {'name': 'Arbeit'}).json()['name'], 'Arbeit')
        self.assertEqual(Notiz.objects.get().ordner.name, 'Arbeit')
        self.client.force_login(self.ben)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.client.force_login(self.anna)
        self.assertEqual(self.client.delete(url).status_code, 200)
        self.assertIsNone(Notiz.objects.get().ordner)               # Notiz wandert ins Archiv

    # ---------------------------------------------------------------- Kalender & Kanban
    def test_aufgaben_speichern_und_verknuepfen(self):
        daten = {
            'eintraege': [
                {'id': 17, 'type': 'task', 'title': 'Mathe', 'date': '2026-12-15', 'important': True},
                {'id': 'e2', 'type': 'event', 'title': 'Urlaub', 'date': '2026-12-20', 'dateEnd': '2026-12-18'},
            ],
            'spalten': [{'id': 'todo', 'title': 'Aufgaben'}, {'id': 'col_x', 'title': 'Eigene'}],
            'karten': [
                {'id': 'k1', 'text': 'Mathe', 'column': 'important', 'entryId': 17, 'date': '2026-12-15'},
                {'id': 'k2', 'text': 'Frei', 'column': 'gibtsnicht'},
                {'id': 'k3', 'text': 'Doppelt', 'column': 'todo', 'entryId': 17},
            ],
        }
        antwort = self.send('put', reverse('aufgaben_api'), daten).json()
        spalten = [s['id'] for s in antwort['spalten']]
        self.assertEqual(spalten[:2], ['todo', 'col_x'])
        self.assertTrue({'in_progress', 'important', 'done'} <= set(spalten))   # feste Spalten ergänzt
        karten = {k['id']: k for k in antwort['karten']}
        self.assertEqual(karten['k1']['entryId'], '17')
        self.assertEqual(karten['k2']['column'], 'todo')                         # unbekannte Spalte -> todo
        self.assertNotIn('entryId', karten['k3'])                                 # nur eine Karte pro Aufgabe
        urlaub = [e for e in antwort['eintraege'] if e['id'] == 'e2'][0]
        self.assertEqual(urlaub['dateEnd'], '2026-12-20')                         # Ende nie vor Anfang
        # Ben sieht nichts davon
        self.client.force_login(self.ben)
        self.assertEqual(self.client.get(reverse('aufgaben_api')).json()['eintraege'], [])
        self.assertEqual(KalenderEintrag.objects.filter(user=self.anna).count(), 2)

    def test_aufgaben_ungueltig_aendert_nichts(self):
        self.send('put', reverse('aufgaben_api'), {'eintraege': [{'id': 1, 'title': 'A', 'date': '2026-12-15'}]})
        antwort = self.send('put', reverse('aufgaben_api'), {'eintraege': [{'id': 2, 'title': 'B', 'date': 'kaputt'}]})
        self.assertEqual(antwort.status_code, 400)
        self.assertEqual(list(KalenderEintrag.objects.values_list('titel', flat=True)), ['A'])

    # ---------------------------------------------------------------- Profil, Konto, Passwort
    def test_profil_und_avatar(self):
        self.assertEqual(self.send('post', reverse('profil_api'), {'stadt': 'Hamburg'}).json()['stadt'], 'Hamburg')
        layout = [{'id': 'clock', 'x': 0, 'y': 0, 'w': 3, 'h': 2}]
        self.assertEqual(self.send('post', reverse('profil_api'), {'dashboard_layout': layout}).json()['dashboard_layout'], layout)
        self.assertEqual(self.send('post', reverse('avatar_api'), {'bild': PNG}).status_code, 200)
        bild = self.client.get(reverse('profilbild'))
        self.assertEqual(bild.status_code, 200)
        bild.close()  # Datei freigeben – unter Windows sonst nicht löschbar
        self.client.delete(reverse('avatar_api'))
        self.assertEqual(self.client.get(reverse('profilbild')).status_code, 404)

    def test_konto_und_passwort(self):
        self.assertEqual(self.send('post', reverse('konto_api'), {'username': 'ben', 'email': 'a@b.de'}).status_code, 400)
        antwort = self.send('post', reverse('konto_api'), {'username': 'Anna_2', 'email': 'neu@example.com'})
        self.assertEqual(antwort.json()['user_id'], f'anna_2#{self.anna.pk:04d}')
        falsch = self.send('post', reverse('passwort_api'), {'alt': 'falsch', 'neu': 'Neues-Passwort-456', 'wiederholen': 'Neues-Passwort-456'})
        self.assertEqual(falsch.status_code, 400)
        ok = self.send('post', reverse('passwort_api'), {'alt': 'Test-Passwort-123', 'neu': 'Neues-Passwort-456', 'wiederholen': 'Neues-Passwort-456'})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(self.client.get(reverse('aufgaben_api')).status_code, 200)   # bleibt angemeldet

    # ---------------------------------------------------------------- Freunde
    def test_freunde_ablauf(self):
        ben_id = f'ben#{self.ben.pk:04d}'
        url = reverse('freunde_api')
        self.assertEqual(self.send('post', url, {'aktion': 'anfragen', 'user_id': 'ben#9999'}).status_code, 404)
        self.assertEqual(self.send('post', url, {'aktion': 'anfragen', 'user_id': f'anna#{self.anna.pk:04d}'}).status_code, 400)
        self.assertEqual(self.send('post', url, {'aktion': 'anfragen', 'user_id': ben_id}).json()['ausgehend'], [ben_id])
        self.client.force_login(self.ben)
        anna_id = f'anna#{self.anna.pk:04d}'
        self.assertEqual(self.client.get(reverse('dashboard')).status_code, 200)
        antwort = self.send('post', url, {'aktion': 'annehmen', 'user_id': anna_id}).json()
        self.assertEqual([f['id'] for f in antwort['freunde']], [anna_id])
        self.assertEqual(self.send('post', url, {'aktion': 'entfernen', 'user_id': anna_id}).json()['freunde'], [])
        self.assertEqual(Freundschaft.objects.count(), 0)

    def test_bild_im_text_bleibt_beim_zweiten_speichern(self):
        notiz = self.notiz(content=f'<p><img src="{PNG}"></p>').json()['notiz']
        self.assertRegex(notiz['content'], r'/bilder/[0-9a-f-]{36}/')
        wieder = self.send('put', reverse('notiz_api', args=[notiz['id']]), {**notiz, 'theme': 'Neu'}).json()['notiz']
        self.assertEqual(wieder['content'], notiz['content'])
        self.assertEqual(NotizBild.objects.filter(notiz_id=notiz['id']).count(), 1)

    def test_speichern_setzt_zeitpunkt_fuer_zuletzt_gespeichert(self):
        alt = self.notiz(theme='Alt').json()['notiz']
        neu = self.notiz(theme='Neu').json()['notiz']
        self.assertGreater(neu['saved'], alt['saved'])
        wieder = self.send('put', reverse('notiz_api', args=[alt['id']]), alt).json()['notiz']
        self.assertGreater(wieder['saved'], neu['saved'])          # erneut gespeichert -> wieder ganz oben

    # ---------------------------------------------------------------- Statistik (Dashboard "Deine Bilanz")
    def test_statistik_und_erledigt_zaehler(self):
        self.notiz(content=f'<img src="{PNG}">')
        daten = self.client.get(reverse('dashboard')).context['nutzerdaten']
        self.assertGreater(daten['statistik']['speicher'], NotizBild.objects.get().groesse)   # Bild + Text
        self.assertEqual(daten['profil']['aufgaben_erledigt'], 0)
        self.send('post', reverse('profil_api'), {'stadt': 'Hamburg'})
        antwort = self.send('post', reverse('profil_api'), {'aufgaben_erledigt_dazu': 1})
        self.send('post', reverse('profil_api'), {'aufgaben_erledigt_dazu': 1})
        self.assertEqual(antwort.json()['aufgaben_erledigt'], 1)
        profil = Profil.objects.get(user=self.anna)
        self.assertEqual((profil.aufgaben_erledigt, profil.stadt), (2, 'Hamburg'))

    # ---------------------------------------------------------------- Notizen teilen
    def befreunden(self):
        Freundschaft.objects.create(von=self.anna, an=self.ben, angenommen=True)

    def test_teilen_nur_an_freunde(self):
        notiz = self.notiz().json()['notiz']
        daten = {'notiz': notiz['id'], 'an': f'ben#{self.ben.pk:04d}'}
        self.assertEqual(self.send('post', reverse('geteilt_api'), daten).status_code, 403)
        self.befreunden()
        self.assertEqual(self.send('post', reverse('geteilt_api'), daten).status_code, 201)
        self.client.force_login(self.ben)                           # Ben kann Annas Notiz nicht weiterschicken
        self.assertEqual(self.send('post', reverse('geteilt_api'), {'notiz': notiz['id'], 'an': f'anna#{self.anna.pk:04d}'}).status_code, 404)

    def test_teilen_ablauf_mit_bildern(self):
        self.befreunden()
        notiz = self.notiz(content=f'<img src="{PNG}">', board={'width': 900, 'elements': [
            {'id': 1, 'type': 'image', 'x': 0, 'y': 0, 'w': 10, 'h': 10, 'src': PNG}]}).json()['notiz']
        self.send('post', reverse('geteilt_api'), {'notiz': notiz['id'], 'an': f'ben#{self.ben.pk:04d}'})
        fremd = reverse('geteilt_einzeln_api', args=[GeteilteNotiz.objects.get().pk])
        self.assertEqual(self.client.get(fremd).status_code, 404)  # nur der Empfänger sieht sie

        self.client.force_login(self.ben)
        liste = self.client.get(reverse('dashboard')).context['nutzerdaten']['geteilt']
        self.assertEqual([(g['von'], g['theme'], g['neu']) for g in liste], [(f'anna#{self.anna.pk:04d}', 'Test', True)])
        url = reverse('geteilt_einzeln_api', args=[liste[0]['id']])
        voll = self.client.get(url).json()['geteilt']
        self.assertTrue(GeteilteNotiz.objects.get().gesehen)
        # Bilder sind Kopien, die Ben gehören (Annas Bilder darf er nicht abrufen)
        bild_url = voll['board']['elements'][0]['src']
        self.assertNotIn(bild_url, notiz['board']['elements'][0]['src'])
        self.assertEqual(self.client.get(bild_url).status_code, 200)
        self.assertEqual(self.client.get(notiz['board']['elements'][0]['src']).status_code, 404)

        gespeichert = self.send('post', url, {'aktion': 'speichern'}).json()
        self.assertEqual(gespeichert['geteilt'], [])
        neu = Notiz.objects.get(user=self.ben)
        self.assertEqual(neu.datum, timezone.localdate())          # Tag, an dem sie angekommen ist
        self.assertEqual(neu.bilder.count(), 2)
        self.assertEqual(self.client.get(bild_url).status_code, 200)   # Bild gehört jetzt zur Notiz
        self.assertEqual(Notiz.objects.filter(user=self.anna).count(), 1)

    def test_geteilt_loeschen_und_freund_entfernen(self):
        self.befreunden()
        notiz = self.notiz(content=f'<img src="{PNG}">').json()['notiz']
        for _ in range(2):
            self.send('post', reverse('geteilt_api'), {'notiz': notiz['id'], 'an': f'ben#{self.ben.pk:04d}'})
        self.client.force_login(self.ben)
        erste = GeteilteNotiz.objects.first()
        self.assertEqual(len(self.send('delete', reverse('geteilt_einzeln_api', args=[erste.pk])).json()['geteilt']), 1)
        self.assertEqual(NotizBild.objects.filter(user=self.ben).count(), 1)    # Bild-Kopie ist mitgelöscht
        self.send('post', reverse('freunde_api'), {'aktion': 'entfernen', 'user_id': f'anna#{self.anna.pk:04d}'})
        self.assertEqual(GeteilteNotiz.objects.count(), 0)
        self.assertEqual(NotizBild.objects.filter(user=self.ben).count(), 0)

    # ---------------------------------------------------------------- Übernahme aus dem Browser
    def test_import_aus_zwei_browsern(self):
        daten = {
            'folders': [{'id': 1, 'name': 'Schule'}, 'Projekte', {'name': 'Archiv'}],
            'notes': [
                {'id': 5, 'date': '2026-12-10', 'theme': 'Alt', 'tags': ['x'], 'folder': 'Schule', 'content': '<p>a</p>',
                 'board': {'elements': [{'id': 1, 'type': 'image', 'src': PNG}]}},
                {'id': 6, 'theme': ''},                                     # kaputt -> übersprungen
            ],
            'entries': [{'id': 1, 'type': 'task', 'title': 'Alt', 'date': '2026-12-15'}],
            'kanbanTasks': [{'id': 'k', 'text': 'Alt', 'column': 'todo', 'entryId': 1}],
            'city': 'Köln', 'aboCancelled': '1', 'avatar': PNG,
        }
        antwort = self.send('post', reverse('import_api'), daten).json()
        self.assertEqual((antwort['notizen'], antwort['ordner'], antwort['uebersprungen']), (1, 2, 1))
        self.assertEqual(Notiz.objects.get().ordner.name, 'Schule')
        self.assertEqual(KanbanKarte.objects.get().eintrag.titel, 'Alt')
        profil = Profil.objects.get(user=self.anna)
        self.assertEqual((profil.stadt, profil.abo_gekuendigt, bool(profil.avatar), profil.importiert), ('Köln', True, True, True))
        # Zweiter Browser (z. B. Notebook): Aufgaben werden ergänzt, gleiche IDs nicht doppelt, Stadt bleibt
        zweiter = {'entries': [{'id': 1, 'type': 'task', 'title': 'Alt', 'date': '2026-12-15'},
                               {'id': 2, 'type': 'event', 'title': 'Neu', 'date': '2026-12-16'}], 'city': 'Bonn'}
        self.send('post', reverse('import_api'), zweiter)
        self.assertEqual(sorted(KalenderEintrag.objects.values_list('titel', flat=True)), ['Alt', 'Neu'])
        self.assertEqual(KanbanKarte.objects.count(), 1)
        self.assertEqual(Profil.objects.get(user=self.anna).stadt, 'Köln')

    # ---------------------------------------------------------------- Seiten & Schutz
    def test_seiten_und_api_ohne_anmeldung(self):
        for name in ('dashboard', 'noteboard', 'kanban', 'ordner', 'kalender', 'einstellungen'):
            antwort = self.client.get(reverse(name))
            self.assertEqual(antwort.status_code, 200, name)
            self.assertContains(antwort, 'id="nutzerdaten_base"')
        self.client.logout()
        for name in ('notizen_api', 'ordner_api', 'profil_api', 'freunde_api', 'import_api'):
            self.assertEqual(self.send('post', reverse(name), {}).status_code, 401, name)
        self.assertEqual(self.client.get(reverse('aufgaben_api')).status_code, 401)


class RechtlichesTests(TestCase):
    def test_seiten_erreichbar_und_im_footer(self):
        for name, titel in (('impressum', '§ 5 DDG'), ('haftungsausschluss', 'Haftung für Links'), ('agb', '§ 9 Laufzeit'),
                            ('datenschutz', 'Widerspruchsrecht')):
            antwort = self.client.get(reverse(name))
            self.assertContains(antwort, titel)
            self.assertContains(antwort, f'href="{reverse(name)}"')        # Link im Footer

    def test_fehlende_angaben_werden_markiert(self):
        leer = {'name': '', 'strasse': '', 'plz_ort': '', 'land': 'Deutschland', 'email': '', 'telefon': '', 'stand': '1.1.2027'}
        with self.settings(ANBIETER=leer):
            self.assertContains(self.client.get(reverse('impressum')), 'bitte eintragen', count=4)
        voll = {**leer, 'name': 'Erika Muster', 'strasse': 'Weg 1', 'plz_ort': '12345 Ort', 'email': 'a@b.de'}
        with self.settings(ANBIETER=voll):
            antwort = self.client.get(reverse('impressum'))
            self.assertNotContains(antwort, 'bitte eintragen')
            self.assertContains(antwort, 'Erika Muster')
            self.assertNotContains(antwort, 'Telefon')                    # leeres Telefon wird weggelassen

    def test_registrierung_weist_auf_agb_und_datenschutz_hin(self):
        antwort = self.client.get(reverse('registrieren'))
        self.assertContains(antwort, 'akzeptierst du die')
        self.assertContains(antwort, f'href="{reverse("datenschutz")}" target="_blank"')

    def test_keine_externen_einbindungen_ausser_wetter(self):
        antwort = self.client.get(reverse('datenschutz'))
        self.assertNotContains(antwort, 'cdnjs.cloudflare.com')        # Icons liegen lokal
        self.assertContains(antwort, 'vendor/fontawesome/css/all.min.css')


class StartseiteTests(TestCase):
    def test_hero_board_und_kacheln(self):
        antwort = self.client.get(reverse('index'))
        self.assertContains(antwort, 'id="board_index"')
        self.assertContains(antwort, 'class="tile_index', count=0)               # Kacheln tragen weitere Klassen
        self.assertContains(antwort, 'card_base tile_index', count=4)          # 2 x 2 inkl. Infinity Board
        self.assertContains(antwort, f'href="{reverse("registrieren")}"')
        self.assertContains(antwort, 'js/index.js')
        self.assertNotContains(antwort, 'carousel')                             # altes Karussell ist weg


class OrdnerDemoTests(TestCase):
    def test_demo_ohne_anmeldung_mit_beispieldaten(self):
        antwort = self.client.get(reverse('ordner_demo'))
        self.assertEqual(antwort.status_code, 200)
        self.assertEqual(antwort['X-Frame-Options'], 'SAMEORIGIN')           # nur im eigenen iframe
        self.assertContains(antwort, 'body_demo_base')
        self.assertContains(antwort, '"demo": true')
        self.assertContains(antwort, 'Integralrechnung')
        self.assertNotContains(antwort, 'nav_links_base')                    # ohne Navbar

    def test_demo_zeigt_nie_echte_daten(self):
        anna = User.objects.create_user('anna', 'anna@example.com', 'pw-12345678')
        anna.notizen.create(datum='2026-12-01', thema='Geheime Notiz von Anna')
        self.client.force_login(anna)
        antwort = self.client.get(reverse('ordner_demo'))
        self.assertNotContains(antwort, 'Geheime Notiz von Anna')
        self.assertContains(antwort, 'Integralrechnung')

    def test_tools_bettet_echte_ordner_seite_ein(self):
        antwort = self.client.get(reverse('tools'))
        self.assertContains(antwort, f'src="{reverse("ordner_demo")}"')


class FeiertageTests(TestCase):
    def setUp(self):
        self.anna = User.objects.create_user('anna', 'anna@example.com', 'pw-12345678')
        self.client.force_login(self.anna)

    def test_bundesland_speichern_und_pruefen(self):
        url = reverse('profil_api')
        antwort = self.client.post(url, json.dumps({'bundesland': 'NW'}), content_type='application/json')
        self.assertEqual(antwort.json()['bundesland'], 'NW')
        antwort = self.client.post(url, json.dumps({'bundesland': 'XX'}), content_type='application/json')
        self.assertEqual(antwort.status_code, 400)
        antwort = self.client.post(url, json.dumps({'bundesland': ''}), content_type='application/json')
        self.assertEqual(antwort.json()['bundesland'], '')                # leer = nur bundesweite Feiertage

    def test_einstellungen_zeigen_auswahl(self):
        antwort = self.client.get(reverse('einstellungen'))
        self.assertContains(antwort, 'id="state_select_einstellungen"')
        self.assertContains(antwort, '<option value="TH">Thüringen</option>')


class KalenderDemoTests(TestCase):
    def test_demo_ohne_anmeldung_mit_beispielterminen(self):
        antwort = self.client.get(reverse('kalender_demo'))
        self.assertEqual(antwort.status_code, 200)
        self.assertEqual(antwort['X-Frame-Options'], 'SAMEORIGIN')
        self.assertContains(antwort, 'body_demo_base')
        self.assertContains(antwort, '"demo": true')
        self.assertContains(antwort, 'Geburtstag Lena')
        self.assertNotContains(antwort, 'nav_links_base')
        self.assertNotContains(antwort, reverse('aufgaben_api'))              # ohne URL wird nichts gespeichert

    def test_demo_zeigt_nie_echte_daten(self):
        anna = User.objects.create_user('anna', 'anna@example.com', 'pw-12345678')
        anna.kalender_eintraege.create(cid='x1', typ='event', titel='Geheimer Termin', datum='2026-12-20',
                                       datum_ende='2026-12-20')
        self.client.force_login(anna)
        antwort = self.client.get(reverse('kalender_demo'))
        self.assertNotContains(antwort, 'Geheimer Termin')
        self.assertContains(antwort, 'Geburtstag Lena')

    def test_tools_bettet_echten_kalender_ein(self):
        antwort = self.client.get(reverse('tools'))
        self.assertContains(antwort, f'src="{reverse("kalender_demo")}"')
        self.assertNotContains(antwort, 'cal_grid_tools')                     # alter Nachbau ist weg


class PreisKontaktTests(TestCase):
    def test_preisseite(self):
        antwort = self.client.get(reverse('preis'))
        self.assertContains(antwort, 'amount_preis">0 €')
        self.assertContains(antwort, 'id="faq_preis"')
        self.assertContains(antwort, 'vieazy_logo_wolke.png')

    def test_kontaktseite(self):
        antwort = self.client.get(reverse('kontakt'))
        self.assertContains(antwort, 'class="layout_kontakt"')
        self.assertContains(antwort, 'name="thema" value="Fehler"')
        self.assertContains(antwort, 'js/kontakt.js')
        self.assertContains(antwort, f'{reverse("preis")}#faq_preis')
