"""Separa a los clientes en dos roles y reinicia la matriz de permisos.

1. El rol ``cliente`` pasa a llamarse ``cliente_personalizado`` (conserva su
   id, así que sus usuarios no cambian) y se crea ``cliente_regular``.
2. Los clientes que hoy no tienen un entrenador asignado y activo pasan a
   ``cliente_regular``; los que lo tienen quedan como personalizados.
3. Se reinicia la matriz de permisos de los roles del sistema en la plantilla
   y en cada gimnasio con ``gym.rbac_defaults``. Los roles personalizados de
   cada gimnasio no se tocan.

No borra datos de clientes, planes ni pagos: solo cambia roles y permisos.
"""

from django.db import migrations

from gym.rbac_defaults import DESCRIPCIONES_ROLES, aplicar_matriz

PERSONALIZADO = "cliente_personalizado"
REGULAR = "cliente_regular"


def separar_clientes_y_reiniciar(apps, schema_editor):
    Gimnasio = apps.get_model("gym", "Gimnasio")
    Rol = apps.get_model("gym", "Rol")
    Permiso = apps.get_model("gym", "Permiso")
    RolPermiso = apps.get_model("gym", "RolPermiso")
    RolRecurso = apps.get_model("gym", "RolRecurso")
    Usuario = apps.get_model("gym", "Usuario")
    UsuarioRol = apps.get_model("gym", "UsuarioRol")
    ClienteEntrenador = apps.get_model("gym", "ClienteEntrenador")

    personalizado = Rol.objects.filter(nombre=PERSONALIZADO).first()
    if personalizado is None:
        personalizado = Rol.objects.filter(nombre="cliente", gimnasio__isnull=True).first()
        if personalizado is None:
            personalizado = Rol(nombre=PERSONALIZADO, is_active=True)
        personalizado.nombre = PERSONALIZADO
    personalizado.descripcion = DESCRIPCIONES_ROLES[PERSONALIZADO]
    personalizado.gimnasio = None
    personalizado.save()

    regular, _ = Rol.objects.get_or_create(
        nombre=REGULAR,
        defaults={"descripcion": DESCRIPCIONES_ROLES[REGULAR], "is_active": True},
    )
    if regular.gimnasio_id is not None or regular.descripcion != DESCRIPCIONES_ROLES[REGULAR]:
        regular.gimnasio = None
        regular.descripcion = DESCRIPCIONES_ROLES[REGULAR]
        regular.save()

    con_entrenador = ClienteEntrenador.objects.filter(
        activo=True,
        is_active=True,
        deleted_at__isnull=True,
        entrenador__is_active=True,
        entrenador__deleted_at__isnull=True,
    ).values("cliente_id")
    sin_entrenador = Usuario.objects.filter(rol=personalizado).exclude(pk__in=con_entrenador)
    ids = list(sin_entrenador.values_list("pk", flat=True))
    if ids:
        Usuario.objects.filter(pk__in=ids).update(rol=regular)
        # La fila adicional del rol anterior se mueve al rol nuevo, sin duplicar.
        ya_regulares = set(
            UsuarioRol.objects.filter(usuario_id__in=ids, rol=regular).values_list("usuario_id", flat=True)
        )
        UsuarioRol.objects.filter(usuario_id__in=ya_regulares, rol=personalizado).delete()
        UsuarioRol.objects.filter(usuario_id__in=ids, rol=personalizado).update(rol=regular)

    gimnasios = [None, *Gimnasio.objects.values_list("pk", flat=True)]
    aplicar_matriz(Rol, Permiso, RolPermiso, RolRecurso, gimnasios)


class Migration(migrations.Migration):
    dependencies = [
        ("gym", "0023_plan_entrenamiento_sin_entrenador"),
    ]

    operations = [
        migrations.RunPython(separar_clientes_y_reiniciar, migrations.RunPython.noop),
    ]
