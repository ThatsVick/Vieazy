import colorsys
import random

from django.conf import settings
from django.db import models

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
