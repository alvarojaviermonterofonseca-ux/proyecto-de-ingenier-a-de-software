"""Vuelve a la matriz de permisos predeterminada de los roles del sistema."""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from gym.models import Gimnasio, Permiso, Rol, RolPermiso, RolRecurso
from gym.rbac_defaults import aplicar_matriz


class Command(BaseCommand):
    help = (
        "Reinicia los permisos de los roles del sistema (administrador, clientes, "
        "entrenador, terapeuta y recepcionista) a los valores de gym/rbac_defaults.py. "
        "Los roles personalizados de cada gimnasio no se modifican."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--gimnasio",
            help="Código del gimnasio. Si se omite, se reinician todos y la plantilla.",
        )

    def handle(self, *args, **options):
        if options["gimnasio"]:
            gimnasio = Gimnasio.objects.filter(codigo=options["gimnasio"].strip().lower()).first()
            if gimnasio is None:
                raise CommandError(f"No existe el gimnasio '{options['gimnasio']}'.")
            gimnasios = [gimnasio.pk]
        else:
            gimnasios = [None, *Gimnasio.objects.values_list("pk", flat=True)]
        with transaction.atomic():
            creados = aplicar_matriz(Rol, Permiso, RolPermiso, RolRecurso, gimnasios)
        self.stdout.write(
            self.style.SUCCESS(
                f"Permisos reiniciados en {len(gimnasios)} matriz(es): {creados} permisos asignados."
            )
        )
