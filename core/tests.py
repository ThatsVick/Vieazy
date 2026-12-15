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
        loeschen = reverse('schnellnotiz_loeschen_api', args=[notiz.pk])
        self.assertEqual(self.client.delete(loeschen).status_code, 404)
        self.assertTrue(Schnellnotiz.objects.filter(pk=notiz.pk).exists())

        eigene = Schnellnotiz.objects.create(user=self.user, text='Meins')
        self.assertEqual(self.client.delete(reverse('schnellnotiz_loeschen_api', args=[eigene.pk])).status_code, 200)
        self.assertFalse(Schnellnotiz.objects.filter(pk=eigene.pk).exists())
