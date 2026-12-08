import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { ApiClient } from '../../core/api/api-client.service';
import { ApiError } from '../../core/api/api-error';
import type { ClientProfile, ClientType, PaginatedResponse, Role } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import {
  contrasenaNoNumerica,
  erroresDelServidor,
  fechaNoFutura,
  mensajeValidacion,
  telefonoValido,
} from '../../core/forms/field-errors';
import { isClientRole, roleLabel } from '../../core/rbac/permissions';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ToastService } from '../../core/ui/toast.service';
import { dateInput, formatDate, humanize } from '../../core/utils/format';
import { AvatarComponent } from '../../shared/avatar.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PaginationComponent } from '../../shared/pagination.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-clients-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    IconComponent,
    AvatarComponent,
    PageHeaderComponent,
    PaginationComponent,
    EmptyStateComponent,
    StatusBadgeComponent,
    ModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clients.page.html',
  styleUrl: './clients.page.css',
})
export class ClientsPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly formBuilder = inject(FormBuilder);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  protected readonly auth = inject(AuthService);

  protected readonly clients = signal<ClientProfile[]>([]);
  protected readonly count = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = 25;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly editing = signal<ClientProfile | null>(null);
  protected readonly roles = signal<Role[]>([]);
  /** Errores que devolvió la API, por campo del formulario. */
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly roleLabel = roleLabel;

  protected readonly search = this.formBuilder.nonNullable.control('');
  protected readonly activeFilter = this.formBuilder.nonNullable.control('');
  protected readonly documentFilter = this.formBuilder.nonNullable.control('');
  protected readonly typeFilter = this.formBuilder.nonNullable.control<'' | ClientType>('');

  protected readonly form = this.formBuilder.nonNullable.group({
    rol: [0],
    nombre: ['', [Validators.required, Validators.maxLength(150)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    telefono: ['', [telefonoValido]],
    contrasena: [''],
    tipo_documento: [''],
    numero_documento: ['', [Validators.maxLength(30)]],
    fecha_nacimiento: ['', [fechaNoFutura]],
    objetivo: ['', [Validators.maxLength(255)]],
    peso_kg: ['', [Validators.min(1), Validators.max(400)]],
    estatura_cm: ['', [Validators.min(50), Validators.max(260)]],
    is_active: [true],
  });

  /** Valor reactivo del rol elegido, para mostrar u ocultar el perfil de cliente. */
  private readonly rolElegido = signal(0);
  protected readonly esCliente = computed(() => {
    const rol = this.roles().find((item) => item.id === this.rolElegido());
    return !rol || isClientRole(rol.nombre);
  });

  /** Rol de cada tipo de cliente, para las dos opciones del alta. */
  protected readonly clientTypeRoles = computed(() => {
    const roles = this.roles();
    return {
      personalizado: roles.find((role) => role.nombre === 'cliente_personalizado'),
      regular: roles.find((role) => role.nombre === 'cliente_regular'),
    };
  });
  /** Otros roles (personal del gimnasio) para cuentas que no son de cliente. */
  protected readonly otherRoles = computed(() => this.roles().filter((role) => !isClientRole(role.nombre)));
  protected readonly canChangeType = computed(() => this.auth.hasPermission('usuarios:edit'));
  /** Tipo con el que se abrió la edición (para saber si cambió). */
  private originalRol = 0;

  ngOnInit(): void {
    this.api.getAll<Role>('roles/', { is_active: true }).subscribe({
      next: (roles) => {
        this.roles.set(roles.filter((rol) => rol.is_active));
      },
      error: () => this.roles.set([]),
    });
    this.form.controls.rol.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rol) => this.rolElegido.set(Number(rol)));
    // Al corregir un campo desaparece el error que la API dio para él.
    for (const nombre of Object.keys(this.form.controls)) {
      const control = this.form.get(nombre);
      control?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (this.serverErrors()[nombre]) {
          const { [nombre]: _, ...resto } = this.serverErrors();
          this.serverErrors.set(resto);
        }
      });
    }
    this.form.controls.tipo_documento.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.form.controls.numero_documento.updateValueAndValidity({ emitEvent: false }));
    this.load();
    this.search.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.page.set(1);
        this.load();
      });
    for (const control of [this.activeFilter, this.documentFilter, this.typeFilter]) {
      control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.page.set(1);
        this.load();
      });
    }
    if (this.route.snapshot.queryParamMap.get('nuevo') === '1' && this.canCreate()) {
      this.openCreate();
    }
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .get<PaginatedResponse<ClientProfile>>('clientes/', {
        page: this.page(),
        search: this.search.value.trim(),
        is_active: this.activeFilter.value || null,
        tipo_documento: this.documentFilter.value || null,
        tipo: this.typeFilter.value || null,
      })
      .subscribe({
        next: (response) => {
          this.clients.set(response.results);
          this.count.set(response.count);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(error instanceof ApiError ? error.message : 'No se pudieron cargar los clientes.');
        },
      });
  }

  protected changePage(page: number): void {
    this.page.set(page);
    this.load();
  }

  protected canCreate(): boolean {
    return (
      this.auth.isAdmin() &&
      this.auth.hasPermission('clientes:create') &&
      this.auth.hasPermission('usuarios:create')
    );
  }

  /** Error a mostrar encima del campo: primero el de la API, luego el local. */
  protected fieldError(nombre: keyof typeof this.form.controls): string | null {
    const servidor = this.serverErrors()[nombre];
    if (servidor) return servidor;
    const control = this.form.controls[nombre];
    return control.touched && control.invalid ? mensajeValidacion(control) : null;
  }

  protected clientTypeLabel(type: ClientType): string {
    return type === 'personalizado' ? 'Personalizado' : 'Solo membresía';
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.formError.set(null);
    this.serverErrors.set({});
    // Sin tipo preseleccionado: el administrador elige personalizado o regular.
    const rolInicial = 0;
    this.form.reset({
      rol: rolInicial,
      nombre: '',
      correo: '',
      telefono: '',
      contrasena: '',
      tipo_documento: '',
      numero_documento: '',
      fecha_nacimiento: '',
      objetivo: '',
      peso_kg: '',
      estatura_cm: '',
      is_active: true,
    });
    this.form.controls.nombre.enable();
    this.form.controls.correo.enable();
    this.form.controls.telefono.enable();
    this.form.controls.contrasena.setValidators([
      Validators.required,
      Validators.minLength(8),
      contrasenaNoNumerica,
    ]);
    this.form.controls.contrasena.updateValueAndValidity();
    this.form.controls.rol.enable();
    this.rolElegido.set(rolInicial);
    this.modalOpen.set(true);
  }

  protected openEdit(client: ClientProfile): void {
    this.editing.set(client);
    this.formError.set(null);
    this.serverErrors.set({});
    this.originalRol = client.usuario_detalle.rol;
    this.form.reset({
      rol: client.usuario_detalle.rol,
      nombre: client.usuario_detalle.nombre,
      correo: client.usuario_detalle.correo,
      telefono: client.usuario_detalle.telefono ?? '',
      contrasena: '',
      tipo_documento: client.tipo_documento ?? '',
      numero_documento: client.numero_documento ?? '',
      fecha_nacimiento: dateInput(client.fecha_nacimiento),
      objetivo: client.objetivo ?? '',
      peso_kg: client.peso_kg ?? '',
      estatura_cm: client.estatura_cm ?? '',
      is_active: client.is_active,
    });
    this.form.controls.nombre.disable();
    this.form.controls.correo.disable();
    this.form.controls.telefono.disable();
    this.form.controls.contrasena.clearValidators();
    this.form.controls.contrasena.updateValueAndValidity();
    // Se puede pasar de regular a personalizado (o al revés) sin perder datos.
    if (this.canChangeType() && isClientRole(client.usuario_detalle.rol_nombre)) this.form.controls.rol.enable();
    else this.form.controls.rol.disable();
    this.rolElegido.set(client.usuario_detalle.rol);
    this.modalOpen.set(true);
  }

  protected closeModal(): void {
    if (!this.saving()) {
      this.modalOpen.set(false);
    }
  }

  protected save(): void {
    this.formError.set(null);
    this.serverErrors.set({});
    const identidad = ['rol', 'nombre', 'correo', 'telefono', 'contrasena'];
    // Con un rol distinto de cliente los datos de perfil no se envían.
    const invalido =
      this.editing() || this.esCliente()
        ? this.form.invalid
        : identidad.some((campo) => this.form.get(campo)?.invalid);
    if (invalido) {
      this.form.markAllAsTouched();
      this.formError.set('Revisa los campos marcados: cada uno indica qué hay que corregir.');
      return;
    }
    const raw = this.form.getRawValue();
    const profile = {
      tipo_documento: raw.tipo_documento || null,
      numero_documento: raw.numero_documento.trim() || null,
      fecha_nacimiento: raw.fecha_nacimiento || null,
      objetivo: raw.objetivo.trim() || null,
      peso_kg: raw.peso_kg || null,
      estatura_cm: raw.estatura_cm || null,
      is_active: raw.is_active,
    };
    this.saving.set(true);
    const editing = this.editing();

    if (editing) {
      const nuevoRol = Number(raw.rol);
      const cambiaTipo = this.canChangeType() && !!nuevoRol && nuevoRol !== this.originalRol;
      this.api.patch<ClientProfile>(`clientes/${editing.usuario}/`, profile).subscribe({
        next: () => {
          if (!cambiaTipo) {
            this.saved(editing);
            return;
          }
          this.api.patch(`usuarios/${editing.usuario}/`, { rol: nuevoRol }).subscribe({
            next: () => this.saved(editing),
            error: (error: unknown) => this.failed(error),
          });
        },
        error: (error: unknown) => this.failed(error),
      });
      return;
    }

    const rol = this.roles().find((role) => role.id === Number(raw.rol));
    if (!rol) {
      this.saving.set(false);
      this.serverErrors.set({ rol: 'Elige si el cliente es personalizado o solo paga la membresía del mes.' });
      this.formError.set('Revisa los campos marcados: cada uno indica qué hay que corregir.');
      return;
    }
    // Solo el rol cliente lleva este perfil; los demás roles se crean con
    // un perfil vacío y se completan en su propio módulo.
    const payload = {
      rol: rol.id,
      nombre: raw.nombre.trim(),
      correo: raw.correo.trim(),
      telefono: raw.telefono.trim() || null,
      contrasena: raw.contrasena,
      is_active: true,
      perfil: isClientRole(rol.nombre) ? profile : {},
    };
    this.api.post('usuarios/', payload).subscribe({
      next: () => this.saved(null),
      error: (error: unknown) => this.failed(error),
    });
  }

  protected async remove(client: ClientProfile): Promise<void> {
    const accepted = await this.confirm.confirm({
      title: 'Eliminar cliente',
      message: `Se desactivará el perfil de ${client.usuario_detalle.nombre}. La cuenta de usuario se conserva.`,
      confirmLabel: 'Eliminar',
    });
    if (!accepted) return;
    this.api.delete(`clientes/${client.usuario}/`).subscribe({
      next: () => {
        this.toast.success('Cliente eliminado');
        this.load();
      },
      error: (error: unknown) => {
        this.toast.error('No se pudo eliminar', error instanceof ApiError ? error.message : undefined);
      },
    });
  }

  protected formatDate = formatDate;
  protected humanize = humanize;

  private saved(editing: ClientProfile | null): void {
    this.saving.set(false);
    this.modalOpen.set(false);
    if (editing) {
      this.toast.success('Cliente actualizado');
    } else {
      const rol = this.roles().find((item) => item.id === Number(this.form.controls.rol.value));
      this.toast.success(
        rol && !isClientRole(rol.nombre) ? `Usuario creado con rol ${roleLabel(rol.nombre)}` : `${roleLabel(rol?.nombre)} creado`,
      );
    }
    this.load();
  }

  private failed(error: unknown): void {
    this.saving.set(false);
    const porCampo = erroresDelServidor(error);
    const campos = Object.keys(this.form.controls);
    const conocidos = Object.fromEntries(Object.entries(porCampo).filter(([campo]) => campos.includes(campo)));
    this.serverErrors.set(conocidos);
    for (const campo of Object.keys(conocidos)) {
      this.form.get(campo)?.markAsTouched();
    }
    const otros = Object.entries(porCampo)
      .filter(([campo]) => !campos.includes(campo))
      .map(([, mensaje]) => mensaje);
    if (Object.keys(conocidos).length && !otros.length) {
      this.formError.set('Revisa los campos marcados: cada uno indica qué hay que corregir.');
    } else if (otros.length) {
      this.formError.set(otros.join(' '));
    } else {
      this.formError.set(error instanceof ApiError ? error.message : 'No se pudo guardar el cliente.');
    }
  }
}
