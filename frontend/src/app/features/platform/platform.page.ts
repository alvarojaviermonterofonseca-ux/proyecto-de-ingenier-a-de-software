import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ApiClient } from '../../core/api/api-client.service';
import { ApiError } from '../../core/api/api-error';
import type {
  PlatformAdmin,
  PlatformAdminPayload,
  PlatformGym,
  PlatformGymPayload,
} from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ThemeService } from '../../core/ui/theme.service';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog.component';
import { GymMapComponent, MapPoint } from '../../shared/gym-map.component';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';

type GymModal = 'crear' | 'editar' | null;

const COORDENADA = /^-?\d{1,3}(\.\d{1,6})?$/;

/** Panel del superusuario: gimnasios de la plataforma, su código y su ubicación. */
@Component({
  selector: 'app-platform-page',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent, ModalComponent, ConfirmDialogComponent, GymMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './platform.page.html',
  styleUrl: './platform.page.css',
})
export class PlatformPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly formBuilder = inject(FormBuilder);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);

  protected readonly gyms = signal<PlatformGym[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly locating = signal(false);

  protected readonly gymModal = signal<GymModal>(null);
  protected readonly editing = signal<PlatformGym | null>(null);
  protected readonly created = signal<PlatformGym | null>(null);
  protected readonly adminFor = signal<PlatformGym | null>(null);
  /** Ubicación que se está eligiendo en el formulario del gimnasio. */
  protected readonly location = signal<{ lat: number; lng: number } | null>(null);

  protected readonly activeCount = computed(() => this.gyms().filter((gym) => gym.is_active).length);
  protected readonly userCount = computed(() =>
    this.gyms().reduce((total, gym) => total + gym.total_usuarios, 0),
  );
  protected readonly mapPoints = computed<MapPoint[]>(() =>
    this.gyms()
      .filter((gym) => gym.latitud !== null && gym.longitud !== null)
      .map((gym) => ({ lat: Number(gym.latitud), lng: Number(gym.longitud), label: gym.nombre })),
  );
  protected readonly formPoints = computed<MapPoint[]>(() => {
    const location = this.location();
    return location ? [location] : [];
  });

  private readonly passwordsMatch = (group: AbstractControl): ValidationErrors | null =>
    group.get('contrasena')?.value === group.get('confirmar')?.value ? null : { passwordsMismatch: true };

  protected readonly gymForm = this.formBuilder.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(150)]],
    nit: ['', [Validators.maxLength(30)]],
    ciudad: ['', [Validators.maxLength(100)]],
    direccion: ['', [Validators.maxLength(255)]],
    telefono: ['', [Validators.maxLength(30)]],
    correo: ['', [Validators.email, Validators.maxLength(191)]],
    latitud: ['', [Validators.pattern(COORDENADA)]],
    longitud: ['', [Validators.pattern(COORDENADA)]],
  });

  protected readonly adminForm = this.formBuilder.nonNullable.group(
    {
      nombre: ['', [Validators.required, Validators.maxLength(150)]],
      correo: ['', [Validators.required, Validators.email, Validators.maxLength(191)]],
      username: ['', [Validators.maxLength(150)]],
      telefono: ['', [Validators.maxLength(30)]],
      contrasena: ['', [Validators.required, Validators.minLength(8)]],
      confirmar: ['', [Validators.required]],
    },
    { validators: this.passwordsMatch },
  );

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.get<PlatformGym[]>('plataforma/gimnasios/').subscribe({
      next: (gyms) => {
        this.gyms.set(gyms);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.loadError.set(error instanceof ApiError ? error.message : 'No se pudieron cargar los gimnasios.');
      },
    });
  }

  protected displayCode(code: string): string {
    return code.toUpperCase();
  }

  protected place(gym: PlatformGym): string {
    return [gym.ciudad, gym.direccion].filter((part) => !!part).join(' · ') || 'Sin dirección';
  }

  protected mapLink(gym: PlatformGym): string {
    return `https://www.openstreetmap.org/?mlat=${gym.latitud}&mlon=${gym.longitud}#map=17/${gym.latitud}/${gym.longitud}`;
  }

  protected copyCode(gym: PlatformGym): void {
    const code = this.displayCode(gym.codigo);
    if (!navigator.clipboard) {
      this.toast.info(`Código: ${code}`);
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => this.toast.success(`Código ${code} copiado`),
      () => this.toast.info(`Código: ${code}`),
    );
  }

  protected openCreate(): void {
    this.formError.set(null);
    this.editing.set(null);
    this.gymForm.reset();
    this.adminForm.reset();
    this.location.set(null);
    this.gymModal.set('crear');
  }

  protected openEdit(gym: PlatformGym): void {
    this.formError.set(null);
    this.editing.set(gym);
    this.gymForm.reset({
      nombre: gym.nombre,
      nit: gym.nit ?? '',
      ciudad: gym.ciudad ?? '',
      direccion: gym.direccion ?? '',
      telefono: gym.telefono ?? '',
      correo: gym.correo ?? '',
      latitud: gym.latitud ?? '',
      longitud: gym.longitud ?? '',
    });
    this.syncLocationFromForm();
    this.gymModal.set('editar');
  }

  protected closeGymModal(): void {
    if (!this.saving()) this.gymModal.set(null);
  }

  protected onPicked(point: { lat: number; lng: number }): void {
    this.setLocation(point.lat, point.lng);
  }

  protected useMyLocation(): void {
    if (!navigator.geolocation) {
      this.toast.error('Este navegador no permite obtener la ubicación.');
      return;
    }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.locating.set(false);
        this.setLocation(position.coords.latitude, position.coords.longitude);
      },
      () => {
        this.locating.set(false);
        this.toast.error('No se pudo obtener tu ubicación. Revisa el permiso del navegador o marca el punto en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  protected clearLocation(): void {
    this.gymForm.patchValue({ latitud: '', longitud: '' });
    this.location.set(null);
  }

  protected syncLocationFromForm(): void {
    const { latitud, longitud } = this.gymForm.getRawValue();
    const lat = Number(latitud);
    const lng = Number(longitud);
    const valid =
      latitud.trim() !== '' &&
      longitud.trim() !== '' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180;
    this.location.set(valid ? { lat, lng } : null);
  }

  protected saveGym(): void {
    this.formError.set(null);
    const creating = this.gymModal() === 'crear';
    const coordinates = this.gymForm.getRawValue();
    if ((coordinates.latitud.trim() === '') !== (coordinates.longitud.trim() === '')) {
      this.formError.set('Indica la latitud y la longitud, o deja ambas vacías.');
      return;
    }
    if (this.gymForm.invalid || (creating && this.adminForm.invalid)) {
      this.gymForm.markAllAsTouched();
      this.adminForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const gym = this.gymPayload();
    if (creating) {
      this.api
        .post<PlatformGym>('plataforma/gimnasios/', { gimnasio: gym, administrador: this.adminPayload() })
        .subscribe({
          next: (createdGym) => {
            this.saving.set(false);
            this.gymModal.set(null);
            this.gyms.update((gyms) => [...gyms, createdGym].sort((a, b) => a.nombre.localeCompare(b.nombre)));
            this.created.set(createdGym);
          },
          error: (error: unknown) => this.fail(error, 'No se pudo crear el gimnasio.'),
        });
      return;
    }
    const current = this.editing();
    if (!current) return;
    this.api.patch<PlatformGym>(`plataforma/gimnasios/${current.id}/`, gym).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.gymModal.set(null);
        this.replace(updated);
        this.toast.success('Gimnasio actualizado');
      },
      error: (error: unknown) => this.fail(error, 'No se pudieron guardar los cambios.'),
    });
  }

  protected async toggleActive(gym: PlatformGym): Promise<void> {
    const activate = !gym.is_active;
    const ok = await this.confirm.confirm({
      title: activate ? 'Activar gimnasio' : 'Desactivar gimnasio',
      message: activate
        ? `Las cuentas de ${gym.nombre} podrán volver a iniciar sesión.`
        : `Nadie de ${gym.nombre} podrá iniciar sesión ni registrarse con su código hasta que lo actives de nuevo. Sus datos se conservan.`,
      confirmLabel: activate ? 'Activar' : 'Desactivar',
      tone: activate ? 'primary' : 'danger',
    });
    if (!ok) return;
    this.api.patch<PlatformGym>(`plataforma/gimnasios/${gym.id}/`, { is_active: activate }).subscribe({
      next: (updated) => {
        this.replace(updated);
        this.toast.success(activate ? 'Gimnasio activado' : 'Gimnasio desactivado');
      },
      error: (error: unknown) =>
        this.toast.error(error instanceof ApiError ? error.message : 'No se pudo cambiar el estado.'),
    });
  }

  protected openAddAdmin(gym: PlatformGym): void {
    this.formError.set(null);
    this.adminForm.reset();
    this.adminFor.set(gym);
  }

  protected closeAddAdmin(): void {
    if (!this.saving()) this.adminFor.set(null);
  }

  protected saveAdmin(): void {
    this.formError.set(null);
    const gym = this.adminFor();
    if (!gym) return;
    if (this.adminForm.invalid) {
      this.adminForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.api.post<PlatformAdmin>(`plataforma/gimnasios/${gym.id}/administradores/`, this.adminPayload()).subscribe({
      next: (admin) => {
        this.saving.set(false);
        this.adminFor.set(null);
        this.replace({ ...gym, administradores: [...gym.administradores, admin], total_usuarios: gym.total_usuarios + 1 });
        this.toast.success(`Administrador ${admin.nombre} creado`);
      },
      error: (error: unknown) => this.fail(error, 'No se pudo crear el administrador.'),
    });
  }

  protected logout(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/login'),
      error: () => {
        this.auth.clearSession();
        void this.router.navigateByUrl('/login');
      },
    });
  }

  private setLocation(lat: number, lng: number): void {
    const latitud = lat.toFixed(6);
    const longitud = lng.toFixed(6);
    this.gymForm.patchValue({ latitud, longitud });
    this.location.set({ lat: Number(latitud), lng: Number(longitud) });
  }

  private replace(updated: PlatformGym): void {
    this.gyms.update((gyms) => gyms.map((gym) => (gym.id === updated.id ? updated : gym)));
  }

  private fail(error: unknown, fallback: string): void {
    this.saving.set(false);
    if (!(error instanceof ApiError)) {
      this.formError.set(fallback);
      return;
    }
    const details = Object.values(error.fieldErrors()).filter(Boolean);
    this.formError.set(details.length ? details.join(' ') : error.message);
  }

  private gymPayload(): PlatformGymPayload {
    const raw = this.gymForm.getRawValue();
    const optional = (value: string) => value.trim() || null;
    return {
      nombre: raw.nombre.trim(),
      nit: optional(raw.nit),
      ciudad: optional(raw.ciudad),
      direccion: optional(raw.direccion),
      telefono: optional(raw.telefono),
      correo: optional(raw.correo)?.toLowerCase() ?? null,
      latitud: optional(raw.latitud) ? Number(raw.latitud).toFixed(6) : null,
      longitud: optional(raw.longitud) ? Number(raw.longitud).toFixed(6) : null,
    };
  }

  private adminPayload(): PlatformAdminPayload {
    const raw = this.adminForm.getRawValue();
    return {
      nombre: raw.nombre.trim(),
      correo: raw.correo.trim().toLowerCase(),
      username: raw.username.trim() || null,
      telefono: raw.telefono.trim() || null,
      contrasena: raw.contrasena,
    };
  }
}
