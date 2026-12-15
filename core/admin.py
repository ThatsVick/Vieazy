from django.contrib import admin

from .models import Schnellnotiz, SchnellnotizEntwurf


@admin.register(Schnellnotiz)
class SchnellnotizAdmin(admin.ModelAdmin):
    list_display = ('user', 'text', 'farbe', 'erstellt')
    list_filter = ('user',)


@admin.register(SchnellnotizEntwurf)
class SchnellnotizEntwurfAdmin(admin.ModelAdmin):
    list_display = ('user', 'geaendert')
