from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User


class RegistrierenForm(UserCreationForm):
    """Registrierung: Name, Passwort, Passwort wiederholen, E-Mail (partials/anmelden_login.html)."""

    email = forms.EmailField(required=True, label='E-Mail')

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ('username', 'email')

    def clean_email(self):
        email = self.cleaned_data['email'].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError('Diese E-Mail-Adresse wird bereits verwendet.')
        return email
