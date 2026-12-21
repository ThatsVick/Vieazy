from django.urls import path
from django.contrib.auth import views as auth_views
from . import api, views

urlpatterns = [
    path('', views.index, name='index'),
    path('tools/', views.tools, name='tools'),
    path('tools/noteboard-demo/', views.noteboard_demo_view, name='noteboard_demo'),
    path('tools/infinity-demo/', views.infinity_demo_view, name='infinity_demo'),
    path('tools/ordner-demo/', views.ordner_demo_view, name='ordner_demo'),
    path('tools/kalender-demo/', views.kalender_demo_view, name='kalender_demo'),
    path('preis/', views.preis, name='preis'),
    path('kontakt/', views.kontakt, name='kontakt'),
    path('impressum/', views.impressum, name='impressum'),
    path('haftungsausschluss/', views.haftungsausschluss, name='haftungsausschluss'),
    path('agb/', views.agb, name='agb'),
    path('datenschutz/', views.datenschutz, name='datenschutz'),

    # Authentifizierung
    path('login/', views.AnmeldenView.as_view(), name='login'),
    path('registrieren/', views.registrieren_view, name='registrieren'),
    path('logout/', auth_views.LogoutView.as_view(), name='logout'),

    # Geschützter VIP-Bereich (Deutsche URLs & Namen)
    path('dashboard/', views.dashboard_view, name='dashboard'),
    path('notizen/', views.noteboard_view, name='noteboard'),
    path('infinity/', views.infinity_view, name='infinity'),
    path('kanban/', views.kanban_view, name='kanban'),
    path('ordner/', views.ordner_view, name='ordner'),
    path('kalender/', views.kalender_view, name='kalender'),
    path('einstellungen/', views.einstellungen_view, name='einstellungen'),

    # Bilder (nur für den Besitzer)
    path('bilder/<uuid:pk>/', api.bild_view, name='notiz_bild'),
    path('profilbild/', api.avatar_view, name='profilbild'),

    # API (JSON) – alles pro Benutzer, siehe core/api.py
    path('api/notizen/', api.notizen_api, name='notizen_api'),
    path('api/notizen/<int:pk>/', api.notiz_api, name='notiz_api'),
    path('api/ordner/', api.ordner_api, name='ordner_api'),
    path('api/ordner/<int:pk>/', api.ordner_einzeln_api, name='ordner_einzeln_api'),
    path('api/aufgaben/', api.aufgaben_api, name='aufgaben_api'),
    path('api/profil/', api.profil_api, name='profil_api'),
    path('api/profil/avatar/', api.avatar_api, name='avatar_api'),
    path('api/konto/', api.konto_api, name='konto_api'),
    path('api/passwort/', api.passwort_api, name='passwort_api'),
    path('api/freunde/', api.freunde_api, name='freunde_api'),
    path('api/geteilt/', api.geteilt_api, name='geteilt_api'),
    path('api/geteilt/<int:pk>/', api.geteilt_einzeln_api, name='geteilt_einzeln_api'),
    path('api/import/', api.import_api, name='import_api'),
    path('api/schnellnotizen/', api.schnellnotizen_api, name='schnellnotizen_api'),
    path('api/schnellnotizen/entwurf/', api.schnellnotiz_entwurf_api, name='schnellnotiz_entwurf_api'),
    path('api/schnellnotizen/<int:pk>/', api.schnellnotiz_api, name='schnellnotiz_api'),
]