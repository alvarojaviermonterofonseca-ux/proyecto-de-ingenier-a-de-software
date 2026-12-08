"""Avisos al cliente cuando su membresía está por vencer.

Se avisa 7, 3 y 1 día antes de ``fecha_fin`` y el día del vencimiento
(``AvisoVencimiento.DIAS_ANTES``), por notificación en la app, correo y, si el
teléfono está verificado, WhatsApp. Cada aviso queda registrado en
``AvisoVencimiento``: aunque la revisión corra muchas veces, no se repite. Si
un día no corrió, el siguiente envía el umbral pendiente con los días reales.

La revisión la hacen el comando diario ``actualizar_membresias`` (y
``generar_alertas``) y, por si no está programado, la app: cuando el cliente
consulta su membresía y cuando el administrador abre el dashboard.
"""

import logging
import threading
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef
from django.utils import timezone
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mensajeria import enviar_correo, enviar_whatsapp
from .models import AvisoVencimiento, Cliente, Membresia, Notificacion, Usuario

logger = logging.getLogger(__name__)

# El aviso del día del vencimiento todavía sale si la revisión se atrasa
# hasta este número de días.
DIAS_DE_GRACIA = 3
SIN_AVISO = (Membresia.Estado.CANCELADA, Membresia.Estado.CONGELADA)


def umbral_para(dias):
    """Umbral de ``DIAS_ANTES`` que corresponde a los días que faltan."""
    if dias < -DIAS_DE_GRACIA:
        return None
    if dias <= 0:
        return 0
    candidatos = [umbral for umbral in AvisoVencimiento.DIAS_ANTES if umbral >= dias]
    return min(candidatos) if candidatos else None


def describir_vencimiento(membresia, dias):
    fecha = f"{membresia.fecha_fin:%d/%m/%Y}"
    if dias > 1:
        return f"vence en {dias} días, el {fecha}"
    if dias == 1:
        return f"vence mañana, {fecha}"
    if dias == 0:
        return f"vence hoy, {fecha}"
    return f"venció el {fecha}"


def textos_aviso(membresia, dias):
    usuario = membresia.cliente.usuario
    cuando = describir_vencimiento(membresia, dias)
    titulo = "Tu membresía venció" if dias < 0 else f"Tu membresía {cuando.split(',')[0]}"
    mensaje = (
        f"Hola {usuario.nombre.split(' ')[0]}, tu membresía «{membresia.nombre}» en "
        f"{membresia.gimnasio.nombre} {cuando}. Renuévala en la recepción para seguir entrenando."
    )
    return titulo[:200], mensaje


def membresias_a_revisar(hoy, gimnasio_id=None, cliente_id=None):
    """Membresías que vencen en la ventana de aviso y no tienen otra posterior."""
    posterior = Membresia.objects.filter(
        cliente=OuterRef("cliente"),
        fecha_fin__gt=OuterRef("fecha_fin"),
        deleted_at__isnull=True,
    ).exclude(estado=Membresia.Estado.CANCELADA)
    membresias = (
        Membresia.objects.filter(
            deleted_at__isnull=True,
            fecha_fin__gte=hoy - timedelta(days=DIAS_DE_GRACIA),
            fecha_fin__lte=hoy + timedelta(days=max(AvisoVencimiento.DIAS_ANTES)),
            cliente__deleted_at__isnull=True,
            cliente__is_active=True,
            cliente__usuario__is_active=True,
            cliente__usuario__deleted_at__isnull=True,
            gimnasio__is_active=True,
        )
        .exclude(estado__in=SIN_AVISO)
        .exclude(Exists(posterior))
        .select_related("cliente__usuario", "gimnasio")
    )
    if gimnasio_id:
        membresias = membresias.filter(gimnasio_id=gimnasio_id)
    if cliente_id:
        membresias = membresias.filter(cliente_id=cliente_id)
    return membresias


def _despachar(envios):
    for correo, telefono, titulo, mensaje in envios:
        enviar_correo(correo, titulo, f"{mensaje}\n\nGym Control Pro\n{settings.FRONTEND_URL}")
        if telefono:
            enviar_whatsapp(telefono, mensaje)


def _ejecutar(envios, en_segundo_plano):
    if not envios:
        return
    if en_segundo_plano and settings.MENSAJERIA_EN_SEGUNDO_PLANO:
        threading.Thread(target=_despachar, args=(envios,), daemon=True).start()
    else:
        _despachar(envios)


def enviar_avisos_vencimiento(hoy=None, gimnasio_id=None, cliente_id=None, en_segundo_plano=False):
    """Envía los avisos pendientes. Devuelve cuántos envió."""
    hoy = hoy or timezone.localdate()
    membresias = list(membresias_a_revisar(hoy, gimnasio_id, cliente_id))
    if not membresias:
        return 0
    enviados = set(
        AvisoVencimiento.objects.filter(membresia__in=membresias).values_list(
            "membresia_id", "fecha_fin", "dias_antes"
        )
    )
    envios = []
    ahora = timezone.now()
    with transaction.atomic():
        for membresia in membresias:
            dias = (membresia.fecha_fin - hoy).days
            umbral = umbral_para(dias)
            if umbral is None or (membresia.pk, membresia.fecha_fin, umbral) in enviados:
                continue
            usuario = membresia.cliente.usuario
            telefono = usuario.telefono_normalizado if usuario.telefono_verificado_at else None
            canales = ["app", "correo"] + (["whatsapp"] if telefono else [])
            try:
                # La restricción única reserva el aviso: dos revisiones a la vez
                # no lo envían dos veces.
                with transaction.atomic():
                    AvisoVencimiento.objects.create(
                        membresia=membresia,
                        fecha_fin=membresia.fecha_fin,
                        dias_antes=umbral,
                        canales=canales,
                    )
            except IntegrityError:
                continue
            titulo, mensaje = textos_aviso(membresia, dias)
            Notificacion.objects.create(
                usuario=usuario,
                tipo=Notificacion.Tipo.ALERTA,
                titulo=titulo,
                mensaje=mensaje,
                estado=Notificacion.Estado.ENVIADA,
                enviada_at=ahora,
            )
            envios.append((usuario.correo, telefono, titulo, mensaje))
        transaction.on_commit(lambda: _ejecutar(envios, en_segundo_plano))
    return len(envios)


def membresia_actual(cliente, hoy):
    """La membresía vigente hoy o, si no hay, la que vence más tarde."""
    membresias = Membresia.objects.filter(cliente=cliente, deleted_at__isnull=True).exclude(
        estado=Membresia.Estado.CANCELADA
    )
    vigente = (
        membresias.filter(fecha_inicio__lte=hoy, fecha_fin__gte=hoy).order_by("-fecha_fin").first()
    )
    return vigente or membresias.order_by("-fecha_fin", "-id").first()


class MiMembresiaView(APIView):
    """Membresía del cliente autenticado, con los días que le faltan.

    No requiere el permiso ``membresias:view`` (que solo tiene el
    administrador): cada cliente ve únicamente la suya. Al consultarla también
    se envían los avisos pendientes de ese cliente.
    """

    permission_classes = [IsAuthenticated]

    @extend_schema(responses={200: OpenApiResponse(description="Membresía actual y aviso.")})
    def get(self, request):
        vacio = {"membresia": None, "aviso": False, "nivel": None, "mensaje": None}
        if not isinstance(request.user, Usuario):
            return Response(vacio)
        cliente = Cliente.objects.filter(usuario=request.user, deleted_at__isnull=True).first()
        if cliente is None:
            return Response(vacio)
        hoy = timezone.localdate()
        try:
            enviar_avisos_vencimiento(hoy=hoy, cliente_id=cliente.pk, en_segundo_plano=True)
        except Exception:  # Un fallo al avisar no debe impedir ver la membresía.
            logger.exception("No se pudieron revisar los avisos del cliente %s", cliente.pk)
        membresia = membresia_actual(cliente, hoy)
        if membresia is None:
            return Response(vacio)
        dias = (membresia.fecha_fin - hoy).days
        congelada = membresia.estado == Membresia.Estado.CONGELADA
        nivel = "vencida" if dias < 0 else "por_vencer" if dias <= max(AvisoVencimiento.DIAS_ANTES) else "vigente"
        aviso = not congelada and nivel != "vigente"
        mensaje = None
        if aviso:
            mensaje = f"Tu membresía «{membresia.nombre}» {describir_vencimiento(membresia, dias)}."
        return Response(
            {
                "membresia": {
                    "id": membresia.pk,
                    "nombre": membresia.nombre,
                    "tipo": membresia.tipo,
                    "estado": membresia.estado,
                    "fecha_inicio": membresia.fecha_inicio,
                    "fecha_fin": membresia.fecha_fin,
                    "dias_restantes": dias,
                },
                "aviso": aviso,
                "nivel": nivel,
                "mensaje": mensaje,
            }
        )
