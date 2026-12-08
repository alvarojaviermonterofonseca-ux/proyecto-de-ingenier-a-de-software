"""Foto de perfil de los usuarios.

La imagen subida se valida como las fotos de comidas, se gira según su EXIF,
se recorta a un cuadrado de 512 px y se guarda como JPEG nuevo: así no
conserva metadatos (por ejemplo, la ubicación GPS de la cámara). Se guarda en
``PRIVATE_MEDIA_ROOT`` y solo se entrega por la API a usuarios autenticados del
mismo gimnasio.
"""

import logging
from io import BytesIO

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from django.http import FileResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from PIL import Image, ImageOps
from rest_framework import renderers, serializers
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import registrar_evento
from .models import Usuario, validar_foto_registro
from .permissions import es_administrador
from .tenancy import es_plataforma, gimnasio_id_de

logger = logging.getLogger(__name__)

TAMANO_FOTO = 512


class RendererImagen(renderers.BaseRenderer):
    """Deja pedir la foto con ``Accept: image/*``; los errores siguen en JSON."""

    media_type = "image/*"
    format = "img"
    charset = None

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data


def procesar_foto(archivo):
    """Valida la imagen y devuelve un JPEG cuadrado sin metadatos."""
    validar_foto_registro(archivo)
    archivo.seek(0)
    with Image.open(archivo) as original:
        imagen = ImageOps.exif_transpose(original)
        if imagen.mode in ("RGBA", "LA", "P"):
            imagen = imagen.convert("RGBA")
            fondo = Image.new("RGB", imagen.size, (255, 255, 255))
            fondo.paste(imagen, mask=imagen.getchannel("A"))
            imagen = fondo
        else:
            imagen = imagen.convert("RGB")
        imagen = ImageOps.fit(imagen, (TAMANO_FOTO, TAMANO_FOTO), Image.Resampling.LANCZOS)
        salida = BytesIO()
        imagen.save(salida, "JPEG", quality=85, optimize=True)
    return ContentFile(salida.getvalue(), name="perfil.jpg")


def _borrar_archivo(storage, nombre):
    try:
        storage.delete(nombre)
    except OSError:
        # En Windows el archivo puede seguir abierto; queda huérfano y no estorba.
        logger.warning("No se pudo borrar la foto de perfil anterior %s", nombre)


def guardar_foto(usuario, archivo):
    anterior = usuario.foto.name if usuario.foto else None
    try:
        contenido = procesar_foto(archivo)
    except DjangoValidationError as error:
        raise serializers.ValidationError({"foto": error.messages}) from error
    usuario.foto.save(contenido.name, contenido, save=False)
    usuario.foto_actualizada_at = timezone.now()
    usuario.save(update_fields=["foto", "foto_actualizada_at", "updated_at"])
    if anterior and anterior != usuario.foto.name:
        _borrar_archivo(usuario.foto.storage, anterior)
    return usuario


def quitar_foto(usuario):
    if not usuario.foto:
        return usuario
    storage, nombre = usuario.foto.storage, usuario.foto.name
    usuario.foto = None
    usuario.foto_actualizada_at = timezone.now()
    usuario.save(update_fields=["foto", "foto_actualizada_at", "updated_at"])
    _borrar_archivo(storage, nombre)
    return usuario


def version_foto(usuario):
    """Número que cambia con cada foto nueva; ``None`` si no tiene foto."""
    if not usuario.foto or usuario.foto_actualizada_at is None:
        return None
    return int(usuario.foto_actualizada_at.timestamp())


class FotoSerializer(serializers.Serializer):
    foto = serializers.ImageField()


def _respuesta_foto(usuario):
    return Response({"foto_version": version_foto(usuario)})


class FotoPerfilView(APIView):
    """Entrega la foto de un usuario del mismo gimnasio."""

    permission_classes = [IsAuthenticated]
    renderer_classes = [renderers.JSONRenderer, RendererImagen]

    @extend_schema(responses={(200, "image/jpeg"): OpenApiTypes.BINARY, 404: OpenApiResponse()})
    def get(self, request, pk):
        usuarios = Usuario.objects.filter(deleted_at__isnull=True)
        if not es_plataforma(request.user):
            usuarios = usuarios.filter(gimnasio_id=gimnasio_id_de(request.user))
        usuario = usuarios.filter(pk=pk).first()
        if usuario is None or not usuario.foto:
            raise NotFound("Este usuario no tiene foto de perfil.")
        try:
            archivo = usuario.foto.storage.open(usuario.foto.name, "rb")
        except (FileNotFoundError, OSError) as error:
            raise NotFound("La foto ya no está disponible.") from error
        respuesta = FileResponse(archivo, content_type="image/jpeg")
        respuesta["Content-Disposition"] = 'inline; filename="perfil.jpg"'
        # La URL lleva ?v=<versión>: puede guardarse en la caché del navegador.
        respuesta["Cache-Control"] = "private, max-age=86400"
        respuesta["X-Content-Type-Options"] = "nosniff"
        return respuesta


class MiFotoView(APIView):
    """El usuario cambia o quita su propia foto."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def _usuario(self, request):
        if not isinstance(request.user, Usuario):
            raise PermissionDenied("Solo las cuentas de un gimnasio tienen foto de perfil.")
        return request.user

    @extend_schema(request={"multipart/form-data": FotoSerializer}, responses={200: OpenApiResponse()})
    def put(self, request):
        usuario = self._usuario(request)
        entrada = FotoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        guardar_foto(usuario, entrada.validated_data["foto"])
        return _respuesta_foto(usuario)

    @extend_schema(request=None, responses={200: OpenApiResponse()})
    def delete(self, request):
        return _respuesta_foto(quitar_foto(self._usuario(request)))


class FotoDeUsuarioView(APIView):
    """El administrador cambia o quita la foto de un usuario de su gimnasio."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def _usuario(self, request, pk):
        if not es_administrador(request.user):
            raise PermissionDenied("Solo el administrador puede cambiar la foto de otra persona.")
        usuarios = Usuario.objects.filter(deleted_at__isnull=True)
        if not es_plataforma(request.user):
            usuarios = usuarios.filter(gimnasio_id=gimnasio_id_de(request.user))
        usuario = usuarios.filter(pk=pk).first()
        if usuario is None:
            raise NotFound("No existe ese usuario.")
        return usuario

    def _auditar(self, request, usuario, accion):
        if usuario.pk != getattr(request.user, "pk", None):
            registrar_evento(request, accion, "usuarios", objeto=usuario)

    @extend_schema(request={"multipart/form-data": FotoSerializer}, responses={200: OpenApiResponse()})
    def put(self, request, pk):
        usuario = self._usuario(request, pk)
        entrada = FotoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        guardar_foto(usuario, entrada.validated_data["foto"])
        self._auditar(request, usuario, "cambiar-foto")
        return _respuesta_foto(usuario)

    @extend_schema(request=None, responses={200: OpenApiResponse()})
    def delete(self, request, pk):
        usuario = quitar_foto(self._usuario(request, pk))
        self._auditar(request, usuario, "quitar-foto")
        return _respuesta_foto(usuario)
