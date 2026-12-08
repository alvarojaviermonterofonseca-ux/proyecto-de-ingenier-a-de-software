"""Matriz de permisos predeterminada de los roles del sistema.

Es la única fuente de la asignación inicial: la usan la migración que reinicia
los permisos y el comando ``reiniciar_permisos``. Recibe las clases de modelo
como parámetro para funcionar igual con los modelos históricos de una
migración y con los modelos reales.

Un permiso solo cuenta con dos filas: ``RolPermiso`` y el ``RolRecurso`` del
mismo recurso. Por eso ``aplicar_matriz`` siembra ambas.
"""

TODOS = "*"

# Lo básico de cualquier cliente: su perfil, su asistencia, los ejercicios del
# gimnasio, sus planes y sesiones de entrenamiento y sus notificaciones.
_CLIENTE_BASE = (
    "clientes:view",
    "asistencias:view",
    "ejercicios:view",
    "entrenamientos:view",
    "planes-entrenamiento:view",
    "planes-entrenamiento-ejercicios:view",
    "notificaciones:view",
)

MATRIZ_PREDETERMINADA = {
    "administrador": TODOS,
    # Solo membresía del mes: entrenamientos, ejercicios y asistencia.
    "cliente_regular": _CLIENTE_BASE,
    # Membresía + entrenador: además alimentación, registro de comidas,
    # su entrenador y su terapeuta.
    "cliente_personalizado": _CLIENTE_BASE
    + (
        "asignaciones-cliente-entrenador:view",
        "clientes-terapeutas:view",
        "terapeutas:view",
        "planes-alimentacion:view",
        "comidas:view",
        "registros-comida:view",
        "registros-comida:create",
    ),
    "entrenador": (
        "clientes:view",
        "asistencias:view",
        "asignaciones-cliente-entrenador:view",
        "entrenadores:view",
        "ejercicios:view",
        "ejercicios:create",
        "ejercicios:edit",
        "entrenamientos:view",
        "entrenamientos:create",
        "entrenamientos:edit",
        "planes-entrenamiento:view",
        "planes-entrenamiento:create",
        "planes-entrenamiento:edit",
        "planes-entrenamiento-ejercicios:view",
        "planes-entrenamiento-ejercicios:create",
        "planes-entrenamiento-ejercicios:edit",
        "notificaciones:view",
    ),
    "terapeuta": (
        "clientes:view",
        "clientes-terapeutas:view",
        "terapeutas:view",
        "planes-alimentacion:view",
        "planes-alimentacion:create",
        "planes-alimentacion:edit",
        "comidas:view",
        "comidas:create",
        "comidas:edit",
        "registros-comida:view",
        "registros-comida:edit",
        "notificaciones:view",
    ),
    "recepcionista": (
        "usuarios:view",
        "recepcionistas:view",
        "clientes:view",
        "clientes:create",
        "clientes:edit",
        "asistencias:view",
        "asistencias:create",
        "asistencias:edit",
        "notificaciones:view",
    ),
}

DESCRIPCIONES_ROLES = {
    "cliente_personalizado": (
        "Cliente con membresía y entrenador personalizado: entrenamiento, "
        "alimentación, registro de comidas y terapia"
    ),
    "cliente_regular": (
        "Cliente con solo la membresía del mes: plan general de entrenamiento, "
        "ejercicios y asistencia"
    ),
}


def aplicar_matriz(Rol, Permiso, RolPermiso, RolRecurso, gimnasio_ids, matriz=None):
    """Reemplaza las filas de los roles del sistema en cada gimnasio indicado.

    ``gimnasio_ids`` puede incluir ``None`` para la plantilla que se copia a
    los gimnasios nuevos. Los roles personalizados de cada gimnasio no se
    tocan. Devuelve cuántas filas de ``RolPermiso`` se crearon.
    """
    matriz = matriz or MATRIZ_PREDETERMINADA
    roles = {
        rol.nombre: rol
        for rol in Rol.objects.filter(gimnasio__isnull=True, nombre__in=list(matriz))
    }
    permisos = list(
        Permiso.objects.filter(is_active=True).exclude(recurso_catalogo__isnull=True)
    )
    por_codigo = {permiso.codigo: permiso for permiso in permisos}

    creados = 0
    for gimnasio_id in gimnasio_ids:
        RolPermiso.objects.filter(gimnasio_id=gimnasio_id, rol__in=roles.values()).delete()
        RolRecurso.objects.filter(gimnasio_id=gimnasio_id, rol__in=roles.values()).delete()
        filas_permiso = []
        filas_recurso = {}
        for nombre, codigos in matriz.items():
            rol = roles.get(nombre)
            if rol is None:
                continue
            elegidos = permisos if codigos == TODOS else [
                por_codigo[codigo] for codigo in codigos if codigo in por_codigo
            ]
            for permiso in elegidos:
                filas_permiso.append(
                    RolPermiso(rol=rol, permiso=permiso, gimnasio_id=gimnasio_id)
                )
                filas_recurso[(rol.pk, permiso.recurso_catalogo_id)] = RolRecurso(
                    rol=rol, recurso_id=permiso.recurso_catalogo_id, gimnasio_id=gimnasio_id
                )
        RolPermiso.objects.bulk_create(filas_permiso, ignore_conflicts=True)
        RolRecurso.objects.bulk_create(list(filas_recurso.values()), ignore_conflicts=True)
        creados += len(filas_permiso)
    return creados
