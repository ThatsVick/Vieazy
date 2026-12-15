from django.urls import path
from django.contrib.auth import views as auth_views
from . import views

urlpatterns = [
    path('', views.index, name='index'),
    path('tools/', views.tools, name='tools'),
    path('tools/noteboard-demo/', views.noteboard_demo_view, name='noteboard_demo'),
    path('preis/', views.preis, name='preis'),
    path('kontakt/', views.kontakt, name='kontakt'),

    # Authentifizierung
    path('login/', views.AnmeldenView.as_view(), name='login'),
    path('registrieren/', views.registrieren_view, name='registrieren'),
    path('logout/', auth_views.LogoutView.as_view(), name='logout'),

    # Geschützter VIP-Bereich (Deutsche URLs & Namen)
    path('dashboard/', views.dashboard_view, name='dashboard'),
    path('notizen/', views.noteboard_view, name='noteboard'),
    path('kanban/', views.kanban_view, name='kanban'),
    path('ordner/', views.ordner_view, name='ordner'),
    path('kalender/', views.kalender_view, name='kalender'),
    path('einstellungen/', views.einstellungen_view, name='einstellungen'),

    # API (JSON) – Schnellnotizen pro Benutzer
    path('api/schnellnotizen/', views.schnellnotizen_api, name='schnellnotizen_api'),
    path('api/schnellnotizen/entwurf/', views.schnellnotiz_entwurf_api, name='schnellnotiz_entwurf_api'),
    path('api/schnellnotizen/<int:pk>/', views.schnellnotiz_loeschen_api, name='schnellnotiz_loeschen_api'),
]