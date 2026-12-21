import colorsys
import random
import uuid

from django.conf import settings
from django.db import models
from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver

SCHNELLNOTIZ_MAX = 5000          # Maximale Länge einer Schnellnotiz (Zeichen)
TEXT_DUNKEL = (0x1d, 0x1d, 0x24)  # Schriftfarbe auf den Notizblättern (wie im Noteboard)


# ---------------------------------------------------------------------------------------------------------
#   Zufällige Notizblatt-Farbe, auf der dunkle Schrift immer gut lesbar ist
# ---------------------------------------------------------------------------------------------------------

def _luminanz(rgb):
    """Relative Helligkeit nach WCAG (0 = schwarz, 1 = weiß)."""
    def kanal(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (kanal(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def kontrast(rgb_a, rgb_b):
    hell, dunkel = sorted((_luminanz(rgb_a), _luminanz(rgb_b)), reverse=True)
    return (hell + 0.05) / (dunkel + 0.05)


def zufaellige_farbe():
    """Pastellfarbe mit beliebigem Farbton. Kontrast zur Schrift mindestens 7:1 (WCAG AAA)."""
    while True:
        r, g, b = colorsys.hls_to_rgb(random.random(), random.uniform(0.72, 0.88), random.uniform(0.55, 0.95))
        rgb = tuple(round(c * 255) for c in (r, g, b))
        if kontrast(rgb, TEXT_DUNKEL) >= 7:
            return '#%02x%02x%02x' % rgb


# ---------------------------------------------------------------------------------------------------------
#   Schnellnotizen (Dashboard-Widget -> fester Ordner "Schnellnotizen")
# ---------------------------------------------------------------------------------------------------------

class Schnellnotiz(models.Model):
    """Abgelegte Schnellnotiz eines Benutzers – erscheint im Ordner "Schnellnotizen" als Notizblatt."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='schnellnotizen')
    text = models.TextField(max_length=SCHNELLNOTIZ_MAX)
    farbe = models.CharField(max_length=7, default=zufaellige_farbe)
    erstellt = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-erstellt']
        verbose_name = 'Schnellnotiz'
        verbose_name_plural = 'Schnellnotizen'

    def __str__(self):
        return f'{self.user} – {self.text[:40]}'


class SchnellnotizEntwurf(models.Model):
    """Aktueller (noch nicht abgelegter) Text im Schnellnotiz-Widget – genau einer pro Benutzer."""
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='schnellnotiz_entwurf')
    text = models.TextField(blank=True, max_length=SCHNELLNOTIZ_MAX)
    geaendert = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Schnellnotiz-Entwurf'
        verbose_name_plural = 'Schnellnotiz-Entwürfe'

    def __str__(self):
        return f'Entwurf von {self.user}'


# ---------------------------------------------------------------------------------------------------------
#   Profil (Einstellungen, die zum Benutzer gehören – nicht zum Gerät)
# ---------------------------------------------------------------------------------------------------------

# Bundesländer für die Feiertage im Kalender (Kürzel wie im Kalender-Skript, leer = nur bundesweite Feiertage)
BUNDESLAENDER = [
    ('BW', 'Baden-Württemberg'), ('BY', 'Bayern'), ('BE', 'Berlin'), ('BB', 'Brandenburg'), ('HB', 'Bremen'),
    ('HH', 'Hamburg'), ('HE', 'Hessen'), ('MV', 'Mecklenburg-Vorpommern'), ('NI', 'Niedersachsen'),
    ('NW', 'Nordrhein-Westfalen'), ('RP', 'Rheinland-Pfalz'), ('SL', 'Saarland'), ('SN', 'Sachsen'),
    ('ST', 'Sachsen-Anhalt'), ('SH', 'Schleswig-Holstein'), ('TH', 'Thüringen'),
]


class Profil(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='profil')
    stadt = models.CharField(max_length=80, default='Berlin')                 # Wetter im Dashboard
    avatar = models.FileField(upload_to='profilbilder/', blank=True)          # 256×256 JPEG
    abo_gekuendigt = models.BooleanField(default=False)
    dashboard_layout = models.JSONField(null=True, blank=True)                # [{ id, x, y, w, h }] – null = Standard
    importiert = models.BooleanField(default=False)                           # Browserdaten (localStorage) schon übernommen?
    aufgaben_erledigt = models.PositiveIntegerField(default=0)               # Über "Fertig – ablegen zum Löschen" gelöscht (Statistik)
    bundesland = models.CharField(max_length=2, blank=True, default='', choices=BUNDESLAENDER)   # Feiertage im Kalender

    class Meta:
        verbose_name = 'Profil'
        verbose_name_plural = 'Profile'

    def __str__(self):
        return f'Profil von {self.user}'


# ---------------------------------------------------------------------------------------------------------
#   Ordner, Notizen und Bilder aus dem Noteboard
# ---------------------------------------------------------------------------------------------------------

class Ordner(models.Model):
    """Eigener Ordner. Archiv und Schnellnotizen sind feste Ordner und keine Datensätze."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='ordner')
    name = models.CharField(max_length=30)
    erstellt = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['erstellt', 'id']
        verbose_name = 'Ordner'
        verbose_name_plural = 'Ordner'
        constraints = [models.UniqueConstraint(fields=['user', 'name'], name='ordner_name_pro_user')]

    def __str__(self):
        return f'{self.user} – {self.name}'


# Art einer Notiz: Noteboard (Dokument + Elemente) oder Infinity Board (nur Elemente auf unendlicher Fläche)
NOTIZ_ARTEN = [('noteboard', 'Noteboard'), ('infinity', 'Infinity Board')]


class Notiz(models.Model):
    """Notiz aus dem Noteboard bzw. Infinity Board. ordner = None bedeutet: liegt im Archiv."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notizen')
    art = models.CharField(max_length=10, choices=NOTIZ_ARTEN, default='noteboard')
    ordner = models.ForeignKey(Ordner, on_delete=models.SET_NULL, null=True, blank=True, related_name='notizen')
    datum = models.DateField()
    thema = models.CharField(max_length=80)
    tags = models.JSONField(default=list, blank=True)
    inhalt = models.TextField(blank=True)                 # HTML des Dokuments
    board = models.JSONField(default=dict, blank=True)    # { width, elements: [...] } – Whiteboard-Elemente
    erstellt = models.DateTimeField(auto_now_add=True)
    geaendert = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-datum', '-id']
        verbose_name = 'Notiz'
        verbose_name_plural = 'Notizen'

    def __str__(self):
        return f'{self.user} – {self.thema} ({self.datum})'


class NotizBild(models.Model):
    """Bild aus einer Notiz als eigene Datei. Ausgeliefert nur an den Besitzer (views.bild_view)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notizbilder')
    notiz = models.ForeignKey(Notiz, on_delete=models.CASCADE, null=True, blank=True, related_name='bilder')
    datei = models.FileField(upload_to='notizbilder/%Y/%m/')
    # Kopie für eine geteilte Notiz (gehört dem Empfänger, solange er sie nicht als eigene Notiz speichert)
    geteilt = models.ForeignKey('GeteilteNotiz', on_delete=models.SET_NULL, null=True, blank=True, related_name='bilder')
    typ = models.CharField(max_length=40)               # MIME-Typ, z. B. image/jpeg
    groesse = models.PositiveIntegerField(default=0)    # Bytes
    erstellt = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Notiz-Bild'
        verbose_name_plural = 'Notiz-Bilder'

    def __str__(self):
        return f'{self.user} – {self.id}'


# ---------------------------------------------------------------------------------------------------------
#   Kalender & Kanban (cid = ID aus dem Browser, damit Verknüpfungen und Reihenfolge erhalten bleiben)
# ---------------------------------------------------------------------------------------------------------

class KalenderEintrag(models.Model):
    TYPEN = [('task', 'Aufgabe'), ('event', 'Ereignis')]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='kalender_eintraege')
    cid = models.CharField(max_length=40)
    typ = models.CharField(max_length=5, choices=TYPEN)
    titel = models.CharField(max_length=200)
    datum = models.DateField()
    datum_ende = models.DateField()
    ganztags = models.BooleanField(default=True)
    start = models.CharField(max_length=5, blank=True)   # "HH:MM"
    ende = models.CharField(max_length=5, blank=True)
    wichtig = models.BooleanField(default=False)
    info = models.TextField(blank=True)
    erledigt = models.BooleanField(default=False)

    class Meta:
        ordering = ['datum', 'start', 'id']
        verbose_name = 'Kalender-Eintrag'
        verbose_name_plural = 'Kalender-Einträge'
        constraints = [models.UniqueConstraint(fields=['user', 'cid'], name='eintrag_cid_pro_user')]

    def __str__(self):
        return f'{self.user} – {self.titel} ({self.datum})'


class KanbanSpalte(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='kanban_spalten')
    cid = models.CharField(max_length=40)          # "todo", "in_progress", "important", "done" oder "col_…"
    titel = models.CharField(max_length=60)
    fest = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']
        verbose_name = 'Kanban-Spalte'
        verbose_name_plural = 'Kanban-Spalten'
        constraints = [models.UniqueConstraint(fields=['user', 'cid'], name='spalte_cid_pro_user')]

    def __str__(self):
        return f'{self.user} – {self.titel}'


class KanbanKarte(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='kanban_karten')
    cid = models.CharField(max_length=40)
    spalte = models.ForeignKey(KanbanSpalte, on_delete=models.CASCADE, related_name='karten')
    text = models.CharField(max_length=200)
    position = models.PositiveIntegerField(default=0)
    eintrag = models.OneToOneField(KalenderEintrag, on_delete=models.CASCADE, null=True, blank=True, related_name='karte')
    datum = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ['position', 'id']
        verbose_name = 'Kanban-Karte'
        verbose_name_plural = 'Kanban-Karten'
        constraints = [models.UniqueConstraint(fields=['user', 'cid'], name='karte_cid_pro_user')]

    def __str__(self):
        return f'{self.user} – {self.text}'


# ---------------------------------------------------------------------------------------------------------
#   Freunde (UserID = name#0007 → Benutzername + ID)
# ---------------------------------------------------------------------------------------------------------

class Freundschaft(models.Model):
    """Anfrage von -> an. angenommen = True: befreundet (gilt in beide Richtungen)."""
    von = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='anfragen_gesendet')
    an = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='anfragen_erhalten')
    angenommen = models.BooleanField(default=False)
    erstellt = models.DateTimeField(auto_now_add=True)
    seit = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = 'Freundschaft'
        verbose_name_plural = 'Freundschaften'
        constraints = [models.UniqueConstraint(fields=['von', 'an'], name='freundschaft_einmalig')]

    def __str__(self):
        return f'{self.von} → {self.an}' + (' (befreundet)' if self.angenommen else ' (offen)')


class GeteilteNotiz(models.Model):
    """Notiz, die ein Freund geschickt hat – eine Kopie vom Zeitpunkt des Teilens (spätere Änderungen
    am Original kommen nicht mit). Bilder werden für den Empfänger kopiert (NotizBild.geteilt)."""
    von = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notizen_gesendet')
    an = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notizen_erhalten')
    datum = models.DateField()                            # Datum der Original-Notiz
    art = models.CharField(max_length=10, choices=NOTIZ_ARTEN, default='noteboard')
    thema = models.CharField(max_length=80)
    tags = models.JSONField(default=list, blank=True)
    inhalt = models.TextField(blank=True)
    board = models.JSONField(default=dict, blank=True)
    erhalten = models.DateTimeField(auto_now_add=True)
    gesehen = models.BooleanField(default=False)          # False = "Neue geteilte Datei" im Dashboard

    class Meta:
        ordering = ['-erhalten', '-id']
        verbose_name = 'Geteilte Notiz'
        verbose_name_plural = 'Geteilte Notizen'

    def __str__(self):
        return f'{self.von} → {self.an}: {self.thema}'


# ---------------------------------------------------------------------------------------------------------
#   Dateien mitlöschen, wenn der Datensatz gelöscht wird
# ---------------------------------------------------------------------------------------------------------

@receiver(post_delete, sender=NotizBild)
def _bilddatei_loeschen(sender, instance, **kwargs):
    if instance.datei:
        instance.datei.delete(save=False)


@receiver(pre_delete, sender=GeteilteNotiz)
def _geteilte_bilder_loeschen(sender, instance, **kwargs):
    """Bild-Kopien, die noch zu keiner eigenen Notiz gehören, mitlöschen (die anderen bleiben bei ihrer Notiz)."""
    for bild in instance.bilder.filter(notiz__isnull=True):
        bild.delete()


@receiver(post_delete, sender=Profil)
def _avatardatei_loeschen(sender, instance, **kwargs):
    if instance.avatar:
        instance.avatar.delete(save=False)
