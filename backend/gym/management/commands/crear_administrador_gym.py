"""Comando de arranque para crear la primera cuenta con acceso a la API."""

from getpass import getpass

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from gym.management.gimnasios import resolver_gimnasio
from django.core.exceptions import ValidationError

from gym.models import Usuario
from gym.plataforma import crear_administrador_de_gimnasio


class Command(BaseCommand):
    help = "Crea una cuenta de administrador inicial para Gym Control Pro."

    def add_arguments(self, parser):
        parser.add_argument("--nombre", required=True, help="Nombre visible de la persona administradora.")
        parser.add_argument("--correo", required=True, help="Correo para iniciar sesión.")
        parser.add_argument("--username", help="Nombre de usuario opcional.")
        parser.add_argument("--contrasena", help="Contraseña. Si se omite, se solicitará de forma oculta.")
        parser.add_argument(
            "--gimnasio",
            help="Código del gimnasio. Opcional si la plataforma tiene uno solo.",
        )

    def handle(self, *args, **options):
        gimnasio = resolver_gimnasio(options.get("gimnasio"))
        contrasena = options["contrasena"]
        if not contrasena:
            contrasena = getpass("Contraseña: ")
            confirmacion = getpass("Repita la contraseña: ")
            if contrasena != confirmacion:
                raise CommandError("Las contraseñas no coinciden.")

        if len(contrasena) < 8:
            raise CommandError("La contraseña debe tener al menos 8 caracteres.")

        if Usuario.objects.filter(correo__iexact=options["correo"]).exists():
            raise CommandError("Ya existe un usuario con ese correo.")
        if options["username"] and Usuario.objects.filter(username=options["username"]).exists():
            raise CommandError("Ya existe un usuario con ese username.")

        try:
            with transaction.atomic():
                usuario = crear_administrador_de_gimnasio(
                    gimnasio,
                    nombre=options["nombre"],
                    correo=options["correo"],
                    contrasena=contrasena,
                    username=options["username"],
                )
        except ValidationError as error:
            raise CommandError("; ".join(error.messages)) from error

        self.stdout.write(
            self.style.SUCCESS(f"Administrador creado para {usuario.correo} en {gimnasio.nombre}.")
        )
