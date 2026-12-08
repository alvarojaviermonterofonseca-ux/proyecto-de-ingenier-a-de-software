from django.core.management.base import BaseCommand

from gym.models import Alerta, Membresia
from gym.vencimientos import enviar_avisos_vencimiento


class Command(BaseCommand):
    help = (
        "Actualiza el estado de las membresías según su fecha de fin "
        "(activa, por vencer o vencida), crea las alertas que falten y avisa a los "
        "clientes (correo, WhatsApp y app) 7, 3 y 1 día antes del vencimiento y ese día. "
        "Conviene programarlo una vez al día."
    )

    def handle(self, *args, **options):
        cambios = Membresia.sincronizar_estados()
        alertas = Alerta.generar_de_membresias()
        avisos = enviar_avisos_vencimiento()
        self.stdout.write(
            self.style.SUCCESS(
                "Membresías actualizadas - "
                f"vencidas: {cambios['vencidas']}, "
                f"por vencer: {cambios['por_vencer']}, "
                f"activas: {cambios['activas']}. "
                f"Alertas nuevas: {alertas}. Avisos a clientes: {avisos}."
            )
        )
