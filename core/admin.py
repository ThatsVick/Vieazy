from django.contrib import admin

from .models import (
    Freundschaft, GeteilteNotiz, KalenderEintrag, KanbanKarte, KanbanSpalte, Notiz, NotizBild, Ordner, Profil, Schnellnotiz,
    SchnellnotizEntwurf,
)


@admin.register(Schnellnotiz)
class SchnellnotizAdmin(admin.ModelAdmin):
    list_display = ('user', 'text', 'farbe', 'erstellt')
    list_filter = ('user',)


@admin.register(SchnellnotizEntwurf)
class SchnellnotizEntwurfAdmin(admin.ModelAdmin):
    list_display = ('user', 'geaendert')


@admin.register(Notiz)
class NotizAdmin(admin.ModelAdmin):
    list_display = ('user', 'thema', 'datum', 'ordner', 'geaendert')
    list_filter = ('user',)
    search_fields = ('thema',)


admin.site.register([Profil, Ordner, NotizBild, KalenderEintrag, KanbanSpalte, KanbanKarte, Freundschaft, GeteilteNotiz])
