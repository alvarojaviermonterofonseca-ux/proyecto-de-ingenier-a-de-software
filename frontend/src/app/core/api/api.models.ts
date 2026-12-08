export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ApiErrorPayload {
  error: {
    codigo: number;
    mensaje: string;
    detalles: unknown;
  };
}

export interface Permission {
  id: number;
  codigo: string;
  recurso: string;
  accion: string;
  descripcion: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: number;
  nombre: string;
  descripcion: string | null;
  is_active: boolean;
  /** Rol compartido por todos los gimnasios: solo se cambian sus permisos. */
  es_del_sistema?: boolean;
  created_at: string;
  updated_at: string;
  permisos: string[];
  permisos_detalle: Permission[];
  total_usuarios: number;
}

export interface RoleOption {
  id: number;
  nombre: string;
}

export interface ProfileSummary {
  usuario?: number;
  nombre?: string;
  correo?: string;
  objetivo?: string;
  especialidad?: string;
  turno_preferido?: string;
  cargo?: string;
}

export interface UserSummary {
  id: number;
  rol: number;
  rol_nombre: string;
  roles_efectivos: RoleOption[];
  nombre: string;
  username: string | null;
  correo: string;
  telefono: string | null;
  foto_version?: number | null;
  is_active: boolean;
  perfil_detalle: ProfileSummary | null;
}

export interface GymSummary {
  id: number;
  nombre: string;
  codigo: string;
  ciudad: string | null;
}

export interface UserDetail {
  id: number;
  /** Gimnasio al que pertenece la cuenta; lo asigna el servidor. */
  gimnasio: GymSummary | null;
  rol: number;
  rol_detalle: Role;
  roles_detalle: Role[];
  permisos: string[];
  nombre: string;
  username: string | null;
  correo: string;
  telefono: string | null;
  telefono_verificado?: boolean;
  /** Cambia con cada foto nueva; null si no tiene foto. */
  foto_version?: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  perfil_detalle: ProfileSummary | null;
}

export interface CurrentUser extends UserDetail {
  roles_efectivos: Role[];
  permisos_efectivos: string[];
  es_administrador: boolean;
  /** Superusuario de la plataforma: no tiene gimnasio, rol ni permisos. */
  es_plataforma?: boolean;
}

export interface PlatformAdmin {
  id: number;
  nombre: string;
  correo: string;
  username: string | null;
  telefono: string | null;
  is_active: boolean;
}

export interface PlatformGym {
  id: number;
  nombre: string;
  codigo: string;
  nit: string | null;
  ciudad: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  latitud: string | null;
  longitud: string | null;
  is_active: boolean;
  total_usuarios: number;
  administradores: PlatformAdmin[];
  created_at: string;
}

export interface PlatformGymPayload {
  nombre: string;
  nit: string | null;
  ciudad: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  latitud: string | null;
  longitud: string | null;
}

export interface PlatformAdminPayload {
  nombre: string;
  correo: string;
  username: string | null;
  telefono: string | null;
  contrasena: string;
}

export interface LoginResponse {
  mensaje: string;
  token: string;
  tipo_token: string;
  expira_at: string;
  usuario: UserDetail;
}

export interface RegisterPayload {
  nombre: string;
  correo: string;
  contrasena: string;
  telefono?: string | null;
  fecha_nacimiento?: string | null;
  objetivo?: string | null;
  /** Código del gimnasio; opcional cuando la plataforma tiene uno solo. */
  gimnasio?: string;
}

export interface UserPayload {
  rol: number;
  nombre: string;
  username?: string | null;
  correo: string;
  contrasena?: string;
  telefono?: string | null;
  is_active?: boolean;
  roles_asignados?: number[];
  perfil?: Record<string, unknown>;
}

export type ClientType = 'personalizado' | 'regular';

export interface ClientProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  /** Personalizado (membresía + entrenador) o regular (solo la membresía del mes). */
  tipo: ClientType;
  tipo_documento: string | null;
  numero_documento: string | null;
  fecha_nacimiento: string | null;
  objetivo: string | null;
  peso_kg: string | null;
  estatura_cm: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OperationalClientProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  tipo: ClientType;
  tipo_documento: string | null;
  numero_documento: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TrainerProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  especialidad: string | null;
  certificacion: string | null;
  fecha_ingreso: string | null;
  biografia: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TherapistProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  especialidad: string | null;
  licencia_profesional: string | null;
  fecha_ingreso: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReceptionistProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  fecha_ingreso: string | null;
  turno_preferido: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdministratorProfile {
  usuario: number;
  usuario_detalle: UserSummary;
  cargo: string | null;
  fecha_ingreso: string | null;
  nivel_permisos: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClientTrainerAssignment {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  entrenador: number;
  entrenador_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  };
  fecha_inicio: string;
  fecha_fin: string | null;
  activo: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClientTherapistAssignment {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  terapeuta: number;
  terapeuta_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  };
  fecha_inicio: string;
  fecha_fin: string | null;
  activo: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Attendance {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  entrada_at: string;
  salida_at: string | null;
  metodo_entrada: string;
  identificador_evento: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Workout {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  entrenador: number | null;
  entrenador_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  } | null;
  inicio_at: string;
  fin_at: string | null;
  duracion_minutos: number | null;
  observaciones: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Exercise {
  id: number;
  nombre: string;
  descripcion: string | null;
  grupo_muscular: string | null;
  /** Códigos del catálogo de músculos (core/training/muscles.ts). */
  musculos: string[];
  /** Ruta autenticada de la imagen de referencia, o ``null`` si no tiene. */
  imagen_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TrainingPlan {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  /** Vacío en los planes de clientes regulares (no tienen entrenador). */
  entrenador: number | null;
  entrenador_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  } | null;
  nombre: string;
  objetivo: string;
  fecha_inicio: string;
  fecha_fin: string | null;
  activo: boolean;
  observaciones: string | null;
  /** Rutina por día: título y músculos que se entrenan. */
  rutina: Partial<Record<WeekDay, TrainingDay>>;
  /** Copia del plan general que reciben todos los clientes regulares. */
  plan_general: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TrainingDay {
  titulo: string;
  musculos: string[];
}

export type WeekDay =
  | 'lunes'
  | 'martes'
  | 'miercoles'
  | 'jueves'
  | 'viernes'
  | 'sabado'
  | 'domingo';

/** Respuesta de ``PUT planes-entrenamiento/{id}/dias/{dia}/``. */
export interface TrainingDaySaveResponse {
  plan: TrainingPlan;
  /** Ejercicios del día guardado, en orden. */
  ejercicios: TrainingPlanExercise[];
}

/** Un ejercicio del día tal como se envía al guardarlo completo. */
export interface TrainingDayExerciseInput {
  ejercicio: number;
  series: number | null;
  repeticiones: number | null;
  peso_kg: string | null;
  descanso_segundos: number | null;
  observaciones: string | null;
}

export interface TrainingPlanExercise {
  id: number;
  plan: number;
  ejercicio: number;
  ejercicio_detalle: Exercise;
  dia_semana: WeekDay;
  orden: number;
  series: number | null;
  repeticiones: number | null;
  peso_kg: string | null;
  descanso_segundos: number | null;
  observaciones: string | null;
  created_at: string;
  updated_at: string;
}

export interface NutritionPlan {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  responsable: number;
  responsable_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  };
  nombre: string;
  objetivo: string;
  calorias_objetivo: string | null;
  fecha_inicio: string;
  fecha_fin: string | null;
  activo: boolean;
  observaciones: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Meal {
  id: number;
  plan_alimentacion: number;
  nombre: string;
  tipo: string;
  hora_sugerida: string | null;
  descripcion: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FoodRecord {
  id: number;
  cliente: number;
  cliente_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    foto_version?: number | null;
  };
  comida: number | null;
  comida_nombre: string | null;
  registrado_at: string;
  foto_url: string | null;
  verificado: boolean;
  calificacion: string | null;
  observaciones: string | null;
  revisado_por: number | null;
  revisado_por_detalle: {
    usuario: number;
    nombre: string;
    correo: string;
    especialidad: string | null;
  } | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: number;
  usuario: number;
  usuario_detalle: UserSummary;
  tipo: string;
  titulo: string;
  mensaje: string;
  programada_at: string | null;
  enviada_at: string | null;
  estado: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserRoleAssignment {
  id: number;
  usuario: number;
  rol: number;
  usuario_nombre: string;
  rol_nombre: string;
  activo: boolean;
  asignado_por: number | null;
  asignado_por_nombre: string | null;
  created_at: string;
  updated_at: string;
}

export interface RolePermissionAssignment {
  id: number;
  rol: number;
  rol_nombre: string;
  permiso: number;
  permiso_codigo: string;
  created_at: string;
}

export interface AuditEvent {
  id: number;
  actor: number | null;
  actor_nombre: string | null;
  accion: string;
  recurso: string;
  objeto_id: string | null;
  detalles: Record<string, unknown>;
  created_at: string;
}

export interface WeeklyVisitDay {
  fecha: string;
  etiqueta: string;
  total: number;
}

export interface OpenAttendance {
  id: number;
  entrada_at: string;
}

export interface SummaryMetrics {
  usuarios_activos: number;
  clientes_activos: number;
  entrenadores_activos: number;
  terapeutas_activos: number;
  asistencias_hoy: number;
  asistencias_abiertas: number;
  entrenamientos_hoy: number;
  planes_entrenamiento_activos: number;
  planes_alimentacion_activos: number;
  registros_comida_pendientes: number;
  notificaciones_pendientes: number;
  visitas_semana: number;
  visitas_semana_dias: WeeklyVisitDay[];
}

export interface Summary {
  rol_principal: string;
  es_cliente: boolean;
  metricas: SummaryMetrics;
  asistencia_abierta: OpenAttendance | null;
  asistencias_recientes: Attendance[];
  notificaciones_recientes: Notification[];
  actividad_reciente: AuditEvent[];
}

/** Total de registros por recurso (`GET /api/v1/conteos/`). */
export type ResourceCounts = Record<string, number>;

/** Nombre de visualización de un recurso (`GET /api/v1/resource-aliases/`). */
export interface ResourceAlias {
  nombre_original: string;
  nombre_actual: string;
  tiene_alias: boolean;
}

export interface MyMembership {
  membresia: {
    id: number;
    nombre: string;
    tipo: string;
    estado: string;
    fecha_inicio: string;
    fecha_fin: string;
    dias_restantes: number;
  } | null;
  aviso: boolean;
  nivel: 'vigente' | 'por_vencer' | 'vencida' | null;
  mensaje: string | null;
}
