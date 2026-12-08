"""Envío de correos y mensajes de WhatsApp.

El correo usa la configuración de Django (``MAILERS``/``EMAIL_*``); en
desarrollo se imprime en la consola y con Gmail se envía de verdad.

WhatsApp necesita un proveedor (Twilio, Meta Cloud API...). Mientras no haya
uno, ``WhatsAppConsola`` escribe el mensaje en la terminal. Para conectar un
proveedor basta con una clase que tenga ``enviar(telefono, mensaje) -> bool`` y
nombrarla en la variable ``WHATSAPP_BACKEND``.

Un fallo de envío nunca rompe la operación que lo pidió (crear la cuenta,
pedir un código): se registra en el log y la función devuelve ``False``.
"""

import logging
import sys

from django.conf import settings
from django.core.mail import send_mail
from django.utils.module_loading import import_string

from .models import CodigoVerificacion, normalizar_telefono

logger = logging.getLogger(__name__)


# ----- Conectores de WhatsApp -----


class WhatsAppConsola:
    """Desarrollo: muestra el mensaje en la terminal de ``runserver``."""

    def enviar(self, telefono, mensaje):
        sys.stdout.write(
            "\n----- WhatsApp (consola, sin proveedor) -----\n"
            f"Para: +{telefono}\n{mensaje}\n"
            "---------------------------------------------\n"
        )
        sys.stdout.flush()
        return True


class WhatsAppDesactivado:
    """No envía nada (por ejemplo, en producción sin proveedor contratado)."""

    def enviar(self, telefono, mensaje):
        return False


class WhatsAppMemoria:
    """Pruebas: guarda los mensajes en ``bandeja`` como ``mail.outbox``."""

    bandeja = []

    def enviar(self, telefono, mensaje):
        self.bandeja.append({"telefono": telefono, "mensaje": mensaje})
        return True


def enviar_whatsapp(telefono, mensaje):
    numero = normalizar_telefono(telefono)
    if not numero:
        return False
    try:
        return bool(import_string(settings.WHATSAPP_BACKEND)().enviar(numero, mensaje))
    except Exception:  # El proveedor puede fallar; la operación sigue.
        logger.exception("No se pudo enviar el WhatsApp a %s", numero[-4:])
        return False


def enviar_correo(destinatario, asunto, texto):
    try:
        send_mail(asunto, texto, settings.DEFAULT_FROM_EMAIL, [destinatario])
        return True
    except Exception:  # SMTP caído, credenciales mal puestas...
        logger.exception("No se pudo enviar el correo '%s'", asunto)
        return False


# ----- Mensajes -----


def _nombre_gimnasio(usuario):
    return getattr(getattr(usuario, "gimnasio", None), "nombre", None) or "Gym Control Pro"


def _minutos_vigencia():
    return int(CodigoVerificacion.VIGENCIA.total_seconds() // 60)


def enviar_codigo_recuperacion(usuario):
    """Emite un código para restablecer la contraseña y lo envía al correo."""
    proposito = CodigoVerificacion.Proposito.RECUPERAR_CONTRASENA
    if not CodigoVerificacion.puede_reenviar(usuario, proposito):
        return False
    codigo = CodigoVerificacion.emitir(usuario, proposito, usuario.correo)
    gimnasio = _nombre_gimnasio(usuario)
    texto = (
        f"Hola {usuario.nombre}:\n\n"
        f"Recibimos una solicitud para restablecer la contraseña de tu cuenta en {gimnasio}.\n\n"
        f"Tu código es: {codigo}\n\n"
        f"Escríbelo en la pantalla «Recuperar contraseña» junto con tu nueva contraseña. "
        f"Vence en {_minutos_vigencia()} minutos y solo sirve una vez.\n\n"
        "Si no lo pediste, ignora este correo: tu contraseña no cambia.\n\n"
        f"{gimnasio} · Gym Control Pro"
    )
    return enviar_correo(usuario.correo, f"{codigo} es tu código para restablecer la contraseña", texto)


def enviar_codigo_telefono(usuario):
    """Emite un código para verificar el teléfono y lo envía por WhatsApp."""
    if not usuario.telefono_normalizado:
        return False
    proposito = CodigoVerificacion.Proposito.VERIFICAR_TELEFONO
    if not CodigoVerificacion.puede_reenviar(usuario, proposito):
        return False
    codigo = CodigoVerificacion.emitir(usuario, proposito, usuario.telefono_normalizado)
    mensaje = (
        f"{_nombre_gimnasio(usuario)}: tu código de verificación es {codigo}. "
        f"Escríbelo en tu perfil de Gym Control Pro. Vence en {_minutos_vigencia()} minutos."
    )
    return enviar_whatsapp(usuario.telefono_normalizado, mensaje)


def enviar_bienvenida(usuario):
    """Correo «tu cuenta ha sido creada» y, si hay teléfono, el código por WhatsApp."""
    gimnasio = _nombre_gimnasio(usuario)
    formas = [f"tu correo ({usuario.correo})"]
    if usuario.username:
        formas.append(f"tu usuario ({usuario.username})")
    if usuario.telefono_normalizado:
        formas.append(f"tu teléfono ({usuario.telefono})")
    texto = (
        f"Hola {usuario.nombre}:\n\n"
        f"Tu cuenta ha sido creada en {gimnasio}. ¡Te damos la bienvenida!\n\n"
        f"Puedes ingresar con {', '.join(formas[:-1]) + ' o ' + formas[-1] if len(formas) > 1 else formas[0]} "
        f"y tu contraseña en:\n{settings.FRONTEND_URL}\n\n"
        "Si olvidas tu contraseña, usa «¿Olvidaste tu contraseña?» en la pantalla de ingreso "
        "y te enviaremos un código a este correo.\n\n"
        f"{gimnasio} · Gym Control Pro"
    )
    enviar_correo(usuario.correo, f"Tu cuenta en {gimnasio} ha sido creada", texto)
    enviar_codigo_telefono(usuario)
