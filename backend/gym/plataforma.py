"""Panel de plataforma: el superusuario de Django crea y administra gimnasios.

Ningún ``Usuario`` (tampoco el administrador de un gimnasio) puede usar estas
rutas: responden 403. El superusuario entra a la app con su cuenta de
``/admin/`` (``SesionPlataforma``) o con la sesión web de ``/admin/``.
"""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .mensajeria import enviar_bienvenida
from .models import Administrador, Gimnasio, Rol, Usuario, UsuarioRol
from .serializers import validar_contrasena_django
from .tenancy import es_plataforma


class EsSuperusuarioPlataforma(BasePermission):
    message = "Solo el superusuario de la plataforma puede administrar gimnasios."

    def has_permission(self, request, view):
        return es_plataforma(request.user) and bool(getattr(request.user, "is_superuser", False))


def errores_de_modelo(error):
    if hasattr(error, "message_dict"):
        return error.message_dict
    return {"detalle": error.messages}


def crear_administrador_de_gimnasio(gimnasio, *, nombre, correo, contrasena, username=None, telefono=None):
    """Crea un ``Usuario`` con rol administrador y su perfil en ``gimnasio``."""
    rol = Rol.objects.filter(nombre=Rol.Nombre.ADMINISTRADOR, is_active=True).first()
    if rol is None:
        raise DjangoValidationError("No existe el rol administrador. Ejecute primero las migraciones.")
    usuario = Usuario(
        gimnasio=gimnasio,
        rol=rol,
        nombre=nombre,
        correo=correo,
        username=username or None,
        telefono=telefono or None,
    )
    usuario.set_password(contrasena)
    usuario.full_clean()
    usuario.save()
    UsuarioRol.objects.create(usuario=usuario, rol=rol, activo=True)
    Administrador.objects.create(usuario=usuario, nivel_permisos=Administrador.NivelPermisos.TOTAL)
    return usuario


def gimnasios_con_totales():
    return Gimnasio.objects.filter(deleted_at__isnull=True).annotate(
        total_usuarios=Count("usuarios", filter=Q(usuarios__deleted_at__isnull=True), distinct=True)
    )


class AdministradorResumenSerializer(serializers.ModelSerializer):
    class Meta:
        model = Usuario
        fields = ["id", "nombre", "correo", "username", "telefono", "is_active"]


class GimnasioPlataformaSerializer(serializers.ModelSerializer):
    total_usuarios = serializers.IntegerField(read_only=True, default=0)
    administradores = serializers.SerializerMethodField()

    class Meta:
        model = Gimnasio
        fields = [
            "id",
            "nombre",
            "codigo",
            "nit",
            "ciudad",
            "direccion",
            "telefono",
            "correo",
            "latitud",
            "longitud",
            "is_active",
            "total_usuarios",
            "administradores",
            "created_at",
        ]
        read_only_fields = ["codigo", "created_at"]
        extra_kwargs = {"nombre": {"required": True}}

    def get_administradores(self, gimnasio):
        administradores = Usuario.objects.filter(
            gimnasio=gimnasio,
            deleted_at__isnull=True,
            rol__nombre=Rol.Nombre.ADMINISTRADOR,
        ).order_by("nombre")
        return AdministradorResumenSerializer(administradores, many=True).data

    def validate(self, attrs):
        datos = {**attrs}
        instancia = self.instance or Gimnasio()
        for campo in ("latitud", "longitud"):
            datos.setdefault(campo, getattr(instancia, campo))
        if (datos["latitud"] is None) != (datos["longitud"] is None):
            raise serializers.ValidationError({"latitud": "Indica la latitud y la longitud, o ninguna."})
        return attrs

    def _guardar(self, gimnasio, attrs):
        for campo, valor in attrs.items():
            setattr(gimnasio, campo, valor)
        try:
            gimnasio.full_clean()
        except DjangoValidationError as error:
            raise serializers.ValidationError(errores_de_modelo(error)) from error
        gimnasio.save()
        return gimnasio

    def update(self, instance, validated_data):
        return self._guardar(instance, validated_data)


class AdministradorNuevoSerializer(serializers.Serializer):
    nombre = serializers.CharField(max_length=150)
    correo = serializers.EmailField(max_length=191)
    username = serializers.CharField(max_length=150, required=False, allow_blank=True, allow_null=True)
    telefono = serializers.CharField(max_length=30, required=False, allow_blank=True, allow_null=True)
    contrasena = serializers.CharField(min_length=8, write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        candidato = Usuario(nombre=attrs["nombre"], correo=attrs["correo"], username=attrs.get("username"))
        validar_contrasena_django(attrs["contrasena"], candidato)
        return attrs


class CrearGimnasioSerializer(serializers.Serializer):
    gimnasio = GimnasioPlataformaSerializer()
    administrador = AdministradorNuevoSerializer()


def _crear_admin_o_400(gimnasio, datos):
    try:
        return crear_administrador_de_gimnasio(gimnasio, **datos)
    except DjangoValidationError as error:
        raise serializers.ValidationError({"administrador": errores_de_modelo(error)}) from error


class GimnasiosPlataformaView(APIView):
    """Lista los gimnasios y crea uno nuevo con su primer administrador."""

    permission_classes = [EsSuperusuarioPlataforma]

    @extend_schema(responses=GimnasioPlataformaSerializer(many=True))
    def get(self, request):
        gimnasios = gimnasios_con_totales().order_by("nombre", "id")
        return Response(GimnasioPlataformaSerializer(gimnasios, many=True).data)

    @extend_schema(request=CrearGimnasioSerializer, responses={201: GimnasioPlataformaSerializer})
    def post(self, request):
        entrada = CrearGimnasioSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos_gimnasio = dict(entrada.validated_data["gimnasio"])
        datos_admin = dict(entrada.validated_data["administrador"])
        with transaction.atomic():
            gimnasio = Gimnasio(codigo=Gimnasio.generar_codigo())
            for campo, valor in datos_gimnasio.items():
                setattr(gimnasio, campo, valor)
            try:
                gimnasio.full_clean()
            except DjangoValidationError as error:
                raise serializers.ValidationError({"gimnasio": errores_de_modelo(error)}) from error
            gimnasio.save()
            administrador = _crear_admin_o_400(gimnasio, datos_admin)
            transaction.on_commit(lambda: enviar_bienvenida(administrador))
        gimnasio = gimnasios_con_totales().get(pk=gimnasio.pk)
        return Response(GimnasioPlataformaSerializer(gimnasio).data, status=status.HTTP_201_CREATED)


class GimnasioPlataformaDetalleView(APIView):
    """Consulta y edita un gimnasio (datos, ubicación y si está activo)."""

    permission_classes = [EsSuperusuarioPlataforma]

    @extend_schema(responses=GimnasioPlataformaSerializer)
    def get(self, request, pk):
        return Response(GimnasioPlataformaSerializer(get_object_or_404(gimnasios_con_totales(), pk=pk)).data)

    @extend_schema(request=GimnasioPlataformaSerializer, responses=GimnasioPlataformaSerializer)
    def patch(self, request, pk):
        gimnasio = get_object_or_404(gimnasios_con_totales(), pk=pk)
        serializer = GimnasioPlataformaSerializer(gimnasio, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        gimnasio = gimnasios_con_totales().get(pk=pk)
        return Response(GimnasioPlataformaSerializer(gimnasio).data)


class AdministradoresGimnasioView(APIView):
    """Agrega otro administrador a un gimnasio existente."""

    permission_classes = [EsSuperusuarioPlataforma]

    @extend_schema(request=AdministradorNuevoSerializer, responses={201: AdministradorResumenSerializer})
    def post(self, request, pk):
        gimnasio = get_object_or_404(Gimnasio.objects.filter(deleted_at__isnull=True), pk=pk)
        entrada = AdministradorNuevoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        with transaction.atomic():
            administrador = _crear_admin_o_400(gimnasio, dict(entrada.validated_data))
            transaction.on_commit(lambda: enviar_bienvenida(administrador))
        return Response(AdministradorResumenSerializer(administrador).data, status=status.HTTP_201_CREATED)
