# Registro de cambios

Todos los cambios importantes del proyecto se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa
[Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Agregado

- **Dos tipos de cliente**, cada uno con su rol: `cliente_personalizado` (membresía + entrenador
  personalizado, con plan de alimentación, registro de comidas y terapia) y `cliente_regular` (solo
  la membresía del mes: plan general, ejercicios y asistencia; no registra comidas). Al crear un
  cliente se elige el tipo; en *Clientes* se ve y se filtra, y se puede cambiar sin perder datos.
- Plan general para los clientes regulares: el administrador lo arma una vez y cada cliente regular
  recibe su propia copia, que luego se edita por separado. «Crear para varios» crea el mismo plan
  personalizado para los clientes que se marquen (`POST /api/v1/planes-entrenamiento/crear-para-varios/`).
- `python backend\manage.py reiniciar_permisos [--gimnasio codigo]` vuelve a la matriz de permisos
  predeterminada (`gym/rbac_defaults.py`).
- **Panel de plataforma para el superusuario** (`/app/plataforma`): entra con su cuenta de Django
  en el login de siempre, crea gimnasios con su primer administrador, ve el **código aleatorio** del
  gimnasio (6 caracteres) para entregarlo a los clientes, marca la **ubicación GPS** en un mapa de
  OpenStreetMap, agrega administradores y activa o desactiva gimnasios. Los administradores de los
  gimnasios no ven esta sección. Pasos para crear el superusuario en el README.
- **Iniciar sesión con correo, nombre de usuario o teléfono** (campo «Correo, usuario o teléfono»).
- **¿Olvidaste tu contraseña?**: se escribe el correo, llega un código de 6 dígitos y con él se
  elige una contraseña nueva; al cambiarla se cierran todas las sesiones de la cuenta.
- Correo de bienvenida al crear una cuenta («Tu cuenta en … ha sido creada») y código por WhatsApp
  para verificar el teléfono desde *Mi perfil*. El correo funciona con Gmail (SMTP + contraseña de
  aplicación); WhatsApp queda listo para conectar un proveedor y, mientras tanto, se imprime en la
  consola del servidor.
- **Foto de perfil** para todos los usuarios: cada uno la cambia en *Mi perfil* y el administrador
  puede cambiar o quitar la de cualquier usuario de su gimnasio. Se ve en el menú, las listas y las
  fichas. Es privada, se recorta a 512×512 y se guarda sin metadatos.
- **Avisos de vencimiento de la membresía**: 7, 3 y 1 día antes y el día que vence, el cliente
  recibe una notificación, un correo y un WhatsApp (si verificó el teléfono) con los días que le
  quedan y la fecha. Al entrar a la app ve un aviso arriba y en *Mi perfil* aparece «Mi membresía».

### Cambiado

- El rol `cliente` pasa a llamarse `cliente_personalizado`. La migración `0024` mueve a
  `cliente_regular` a los clientes sin entrenador asignado y **reinicia los permisos** de los roles
  del sistema en todos los gimnasios (los roles personalizados no se tocan).
- El plan de entrenamiento de un cliente regular no lleva entrenador (`entrenador` admite vacío).
- El registro público crea la cuenta como `cliente_regular`.
- La migración `0026` agrega `latitud`/`longitud` a los gimnasios y la tabla `sesiones_plataforma`.
- La migración `0027` agrega la foto de perfil a los usuarios y la tabla `avisos_vencimiento`.
- Cada teléfono pertenece a una sola cuenta (se compara por sus dígitos). La migración `0025` deja
  el teléfono a la cuenta más antigua si había repetidos y vacía el campo normalizado de las demás.

- Planes de entrenamiento: el entrenador y el administrador arman cada día agregando **varios
  ejercicios a la vez** desde un selector múltiple. Cada ejercicio tiene sus series y repeticiones
  editables (más peso, descanso e indicaciones opcionales), se puede reordenar o quitar, y el día
  completo (nombre, músculos y ejercicios) se guarda con un solo botón «Guardar plan».
- `PUT /api/v1/planes-entrenamiento/{id}/dias/{dia}/`: guarda el día completo en una transacción,
  reemplazando sus ejercicios en el orden recibido.
- «Crear entrenamiento» incluye la rutina de la semana: en la misma ventana se nombra cada día
  (Push, Pull, Pierna…) y se le agregan varios ejercicios a la vez. «Guardar plan» crea el plan y
  todos sus días; si un día falla, el plan queda creado y el reintento guarda solo lo que faltó.
- «Armar semana» edita todos los días del plan sin salir del editor (pestañas por día) y guarda de
  una vez solo los días que cambiaron.

### Corregido (rutina)

- Al agregar ejercicios, solo se marcan en el día los músculos del catálogo: un código desconocido
  no se podía desmarcar y hacía que el servidor rechazara el día.

### Corregido

- Agregar ejercicios desde dos pestañas a la vez ya no choca con el orden duplicado (409): ahora el
  servidor asigna el orden.
- El entrenador ya puede quitar ejercicios de un día: antes el botón usaba `DELETE`, que su rol no
  tiene permitido.
- En pantallas medianas, el cuerpo 3D ya no tapa los botones del día.

## [1.1.0] - 2026-11-25

### Agregado

- Módulo financiero: pagos, gastos, membresías (renovar, congelar, activar), alertas y
  dashboard administrativo con gráficas.
- Multi-gimnasio: modelo `Gimnasio`, aislamiento de datos por gimnasio y comando
  `crear_gimnasio`. Las migraciones asignan los datos existentes al "Gimnasio principal".
- Reportes descargables en xlsx y pdf (`/api/v1/reportes/<tipo>/`).
- Registro de usuarios (`/api/v1/registro/`) con código de gimnasio.
- Músculos e imagen privada en ejercicios; rutina por día con modelo anatómico 3D.
- Integración continua con GitHub Actions: revisión de Django, migraciones, pruebas del
  backend y compilación del frontend en cada push y Pull Request a `main`.
- `CONTRIBUTING.md`, este `CHANGELOG.md` y `.gitattributes` para normalizar fines de línea.

### Corregido

- Quitar o reemplazar la imagen de un ejercicio ya no responde 500 cuando el archivo anterior
  está abierto por otro proceso (Windows); el aviso queda en el log.
- El listado, el detalle, las estadísticas y la exportación de membresías muestran el estado
  al día (vencida, por vencer) sin depender de `actualizar_membresias`.
- *Seguridad → Recursos*: los nombres de recursos se leen y guardan en el servidor en vez de
  `sessionStorage` (antes se perdían al cerrar la pestaña y el botón Guardar nunca se habilitaba).
  El menú lateral también los lee del servidor.
- `PUT /api/v1/resource-aliases/<recurso>/` con `nombre_actual` vacío elimina el alias en lugar
  de responder 400.
- Pruebas que dejaban abierta la imagen descargada y fallaban en Windows.

### Seguridad

- `sembrar_datos_demo` ya no asigna la contraseña pública `DemoGym2026!` fuera de
  `DJANGO_DEBUG=true`: si no se pasa `--contrasena`, genera una aleatoria.
- El mensaje de error por falta de `DB_NAME` usa una ruta de ejemplo genérica en lugar de una
  ruta personal.

### Cambiado

- README con resumen, tecnologías, requisitos, pasos completos de instalación y la cifra
  correcta de permisos (125).
- `AGENTS.md` corregido: el login solo recibe correo y contraseña; hay 155 pruebas.

### Eliminado

- `IMPLEMENTATION_SUMMARY.md` (obsoleto), `package.json`/`package-lock.json` vacíos de la raíz,
  `resource_aliases.json` de la raíz sin uso y `respaldo_gym.sql` vacío.
- Script `npm test` del frontend, que fallaba porque Karma nunca se instaló.

## [1.0.0] - 2026-11-04

### Agregado

- API REST con Django y Django REST Framework, versionada en `/api/v1/`, con autenticación
  Bearer y contraseñas Argon2id.
- RBAC por recurso con roles del sistema y roles personalizados.
- Clientes, entrenadores, terapeutas, recepcionistas y administradores; asignaciones,
  asistencia, planes de entrenamiento y alimentación, fotos privadas y notificaciones.
- SPA Angular servida por Django en `/app/`.

[Sin publicar]: https://github.com/alvarojaviermonterofonseca-ux/proyecto-de-ingenier-a-de-software/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/alvarojaviermonterofonseca-ux/proyecto-de-ingenier-a-de-software/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/alvarojaviermonterofonseca-ux/proyecto-de-ingenier-a-de-software/releases/tag/v1.0.0
