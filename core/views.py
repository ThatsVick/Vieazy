from django.shortcuts import render, redirect
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView
from django.views.decorators.clickjacking import xframe_options_sameorigin

from .api import nutzerdaten
from .forms import RegistrierenForm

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

def preis(request):
    return render(request, 'preis.html')

def kontakt(request):
    return render(request, 'kontakt.html')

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

def _vip(request, template):
    return render(request, template, {'nutzerdaten': nutzerdaten(request.user)})

@login_required
def dashboard_view(request):
    return _vip(request, 'dashboard.html')

@login_required
def noteboard_view(request):
    return _vip(request, 'noteboard.html')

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
    return _vip(request, 'einstellungen.html')
