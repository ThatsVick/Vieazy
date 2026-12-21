from django.conf import settings
from django.shortcuts import render, redirect
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView
from django.views.decorators.clickjacking import xframe_options_sameorigin

from .api import nutzerdaten
from .demo import kalender_demo_daten, ordner_demo_daten
from .forms import RegistrierenForm
from .models import BUNDESLAENDER

def index(request):
    if request.user.is_authenticated:
        return redirect('dashboard')
    return render(request, 'index.html')

def tools(request):
    return render(request, 'tools.html')

# Echtes Noteboard im Demo-Modus (speichert nichts) – wird auf der Tools-Seite per iframe eingebettet
@xframe_options_sameorigin
def noteboard_demo_view(request):
    return render(request, 'noteboard.html', {'demo_noteboard': True})

# Echtes Infinity Board im Demo-Modus (speichert nichts) – Tools-Seite, eigener Reiter
@xframe_options_sameorigin
def infinity_demo_view(request):
    return render(request, 'noteboard.html', {'demo_noteboard': True, 'infinity': True})

# Echte Ordner-Seite im Demo-Modus mit Beispieldaten (core/demo.py) – speichert nichts, auch nicht für Angemeldete
@xframe_options_sameorigin
def ordner_demo_view(request):
    return render(request, 'ordner.html', {'demo_ordner': True, 'nutzerdaten': ordner_demo_daten()})

# Echter Kalender im Demo-Modus mit Beispielterminen (core/demo.py) – zeigt auch Feiertage und besondere Tage
@xframe_options_sameorigin
def kalender_demo_view(request):
    return render(request, 'kalender.html', {'demo_kalender': True, 'nutzerdaten': kalender_demo_daten()})

def preis(request):
    return render(request, 'preis.html')

def kontakt(request):
    return render(request, 'kontakt.html', {'anbieter': settings.ANBIETER})

# --- Rechtliches (Footer): Angaben zum Anbieter stehen in settings.ANBIETER ---

def impressum(request):
    return render(request, 'impressum.html', {'anbieter': settings.ANBIETER})

def haftungsausschluss(request):
    return render(request, 'haftungsausschluss.html', {'anbieter': settings.ANBIETER})

def agb(request):
    return render(request, 'agb.html', {'anbieter': settings.ANBIETER})

def datenschutz(request):
    return render(request, 'datenschutz.html', {'anbieter': settings.ANBIETER})

# --- Anmelden & Registrieren (Pop-up aus partials/anmelden_login.html) ---

class AnmeldenView(LoginView):
    template_name = 'login.html'
    redirect_authenticated_user = True

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context['auth_tab_login'] = 'login'     # Fenster direkt offen, Reiter "Anmelden"
        return context

def registrieren_view(request):
    if request.user.is_authenticated:
        return redirect('dashboard')
    if request.method == 'POST':
        form = RegistrierenForm(request.POST)
        if form.is_valid():
            user = form.save()
            login(request, user)
            return redirect('dashboard')
    else:
        form = RegistrierenForm()
    return render(request, 'login.html', {'register_form': form, 'auth_tab_login': 'register'})

# --- Geschützter VIP-Bereich ---
# Jede Seite bekommt alle Daten des Benutzers eingebettet (base.html -> JSON "nutzerdaten_base"),
# gespeichert wird über die API (api.py).

def _vip(request, template, **extra):
    return render(request, template, {'nutzerdaten': nutzerdaten(request.user), **extra})

@login_required
def dashboard_view(request):
    return _vip(request, 'dashboard.html')

@login_required
def noteboard_view(request):
    return _vip(request, 'noteboard.html')

# Infinity Board: dasselbe Template und Skript wie das Noteboard, nur ohne Dokument und mit unendlicher Fläche
@login_required
def infinity_view(request):
    return _vip(request, 'noteboard.html', infinity=True)

@login_required
def kanban_view(request):
    return _vip(request, 'kanban.html')

@login_required
def ordner_view(request):
    return _vip(request, 'ordner.html')

@login_required
def kalender_view(request):
    return _vip(request, 'kalender.html')

@login_required
def einstellungen_view(request):
    return _vip(request, 'einstellungen.html', bundeslaender=BUNDESLAENDER)
