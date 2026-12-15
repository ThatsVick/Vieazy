import json

from django.http import JsonResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.views.decorators.http import require_http_methods
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView
from django.views.decorators.clickjacking import xframe_options_sameorigin

from .forms import RegistrierenForm
from .models import SCHNELLNOTIZ_MAX, Schnellnotiz, SchnellnotizEntwurf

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

@login_required
def dashboard_view(request):
    return render(request, 'dashboard.html')

@login_required
def noteboard_view(request):
    return render(request, 'noteboard.html')

@login_required
def kanban_view(request):
    return render(request, 'kanban.html')

@login_required
def ordner_view(request):
    return render(request, 'ordner.html')

@login_required
def kalender_view(request):
    return render(request, 'kalender.html')

@login_required
def einstellungen_view(request):
    return render(request, 'einstellungen.html')


# --- API: Schnellnotizen (JSON, nur für angemeldete Benutzer, jeder sieht nur seine eigenen) ---

def _nicht_angemeldet():
    return JsonResponse({'fehler': 'Bitte melde dich an.'}, status=401)


def _text_aus_anfrage(request):
    """Text aus JSON ({"text": ...}) oder aus Formulardaten (sendBeacon beim Verlassen der Seite)."""
    if request.content_type == 'application/json':
        try:
            daten = json.loads(request.body or b'{}')
        except ValueError:
            return None
        text = daten.get('text', '') if isinstance(daten, dict) else None
    else:
        text = request.POST.get('text', '')
    return text if isinstance(text, str) else None


def _notiz_dict(notiz):
    return {'id': notiz.id, 'text': notiz.text, 'farbe': notiz.farbe, 'erstellt': notiz.erstellt.isoformat()}


@require_http_methods(['GET', 'POST'])
def schnellnotizen_api(request):
    """GET: Entwurf + alle abgelegten Schnellnotizen.  POST {text}: als Schnellnotiz ablegen, Entwurf leeren."""
    if not request.user.is_authenticated:
        return _nicht_angemeldet()

    if request.method == 'GET':
        entwurf = SchnellnotizEntwurf.objects.filter(user=request.user).first()
        return JsonResponse({
            'entwurf': entwurf.text if entwurf else '',
            'notizen': [_notiz_dict(n) for n in request.user.schnellnotizen.all()],
        })

    text = _text_aus_anfrage(request)
    if text is None:
        return JsonResponse({'fehler': 'Ungültige Anfrage.'}, status=400)
    text = text.strip()
    if not text:
        return JsonResponse({'fehler': 'Die Schnellnotiz ist leer.'}, status=400)
    if len(text) > SCHNELLNOTIZ_MAX:
        return JsonResponse({'fehler': f'Höchstens {SCHNELLNOTIZ_MAX} Zeichen.'}, status=400)

    notiz = Schnellnotiz.objects.create(user=request.user, text=text)
    SchnellnotizEntwurf.objects.filter(user=request.user).update(text='')
    return JsonResponse(_notiz_dict(notiz), status=201)


@require_http_methods(['POST'])
def schnellnotiz_entwurf_api(request):
    """POST {text}: aktuellen Text im Dashboard-Widget sichern (automatisch beim Tippen)."""
    if not request.user.is_authenticated:
        return _nicht_angemeldet()
    text = _text_aus_anfrage(request)
    if text is None:
        return JsonResponse({'fehler': 'Ungültige Anfrage.'}, status=400)
    if len(text) > SCHNELLNOTIZ_MAX:
        return JsonResponse({'fehler': f'Höchstens {SCHNELLNOTIZ_MAX} Zeichen.'}, status=400)
    SchnellnotizEntwurf.objects.update_or_create(user=request.user, defaults={'text': text})
    return JsonResponse({'ok': True})


@require_http_methods(['DELETE'])
def schnellnotiz_loeschen_api(request, pk):
    """DELETE: eigene Schnellnotiz löschen (fremde gibt es für den Benutzer nicht -> 404)."""
    if not request.user.is_authenticated:
        return _nicht_angemeldet()
    get_object_or_404(Schnellnotiz, pk=pk, user=request.user).delete()
    return JsonResponse({'ok': True})
