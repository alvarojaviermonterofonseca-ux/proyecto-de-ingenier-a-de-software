import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/ui/theme.service';
import { ToastService } from '../../core/ui/toast.service';
import { IconComponent } from '../../shared/icon.component';

type AuthMode = 'login' | 'registro' | 'recuperar';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrl: './login.page.css',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly theme = inject(ThemeService);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showPassword = signal(false);
  protected readonly expired = signal(this.route.snapshot.queryParamMap.get('expired') === '1');

  protected readonly mode = signal<AuthMode>('login');
  protected readonly registering = signal(false);
  protected readonly registerError = signal<string | null>(null);
  protected readonly showRegisterPassword = signal(false);

  protected readonly form = this.formBuilder.nonNullable.group({
    identificador: ['', [Validators.required, Validators.maxLength(254)]],
    contrasena: ['', [Validators.required]],
  });

  /** Recuperación: paso 1 pide el correo; paso 2, el código y la nueva contraseña. */
  protected readonly recoverStep = signal<1 | 2>(1);
  protected readonly recovering = signal(false);
  protected readonly recoverError = signal<string | null>(null);
  protected readonly recoverInfo = signal<string | null>(null);

  private readonly passwordsMatch = (group: AbstractControl): ValidationErrors | null => {
    const contrasena = group.get('contrasena')?.value;
    const confirmar = group.get('confirmar')?.value;
    return contrasena === confirmar ? null : { passwordsMismatch: true };
  };

  protected readonly recoverForm = this.formBuilder.nonNullable.group({
    correo: ['', [Validators.required, Validators.email]],
  });

  protected readonly resetForm = this.formBuilder.nonNullable.group(
    {
      codigo: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
      contrasena: ['', [Validators.required, Validators.minLength(8)]],
      confirmar: ['', [Validators.required]],
    },
    { validators: this.passwordsMatch },
  );

  protected readonly registerForm = this.formBuilder.nonNullable.group(
    {
      nombre: ['', [Validators.required, Validators.minLength(2)]],
      correo: ['', [Validators.required, Validators.email]],
      telefono: [''],
      gimnasio: ['', [Validators.maxLength(50)]],
      contrasena: ['', [Validators.required, Validators.minLength(8)]],
      confirmar: ['', [Validators.required]],
    },
    { validators: this.passwordsMatch },
  );

  protected submit(): void {
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    const { identificador, contrasena } = this.form.getRawValue();
    this.auth.login(identificador.trim(), contrasena).subscribe({
      next: (user) => {
        this.loading.set(false);
        this.toast.success(`Bienvenido, ${user.nombre.split(' ')[0]}`);
        void this.router.navigateByUrl(this.auth.isPlatform() ? '/plataforma' : this.returnUrl());
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(
          error instanceof ApiError
            ? error.message
            : 'No se pudo iniciar sesión. Verifica tu conexión.',
        );
      },
    });
  }

  protected submitRegister(): void {
    this.registerError.set(null);
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    this.registering.set(true);
    const { nombre, correo, telefono, gimnasio, contrasena } = this.registerForm.getRawValue();
    const codigoGimnasio = gimnasio.trim().toLowerCase();
    this.auth.register({
      nombre: nombre.trim(),
      correo: correo.trim(),
      contrasena,
      telefono: telefono.trim() || null,
      ...(codigoGimnasio ? { gimnasio: codigoGimnasio } : {}),
    }).subscribe({
      next: (user) => {
        this.registering.set(false);
        this.toast.success(`Cuenta creada. Bienvenido, ${user.nombre.split(' ')[0]}`);
        void this.router.navigateByUrl('/inicio');
      },
      error: (error: unknown) => {
        this.registering.set(false);
        this.registerError.set(this.registrationMessage(error));
      },
    });
  }

  protected openRegister(): void {
    this.error.set(null);
    this.registerError.set(null);
    this.mode.set('registro');
  }

  protected openRecover(): void {
    this.error.set(null);
    this.recoverError.set(null);
    this.recoverInfo.set(null);
    this.recoverStep.set(1);
    const typed = this.form.controls.identificador.value.trim();
    this.recoverForm.reset({ correo: typed.includes('@') ? typed : '' });
    this.resetForm.reset();
    this.mode.set('recuperar');
  }

  protected requestCode(): void {
    this.recoverError.set(null);
    if (this.recoverForm.invalid) {
      this.recoverForm.markAllAsTouched();
      return;
    }
    this.recovering.set(true);
    this.auth.requestPasswordReset(this.recoverForm.controls.correo.value.trim()).subscribe({
      next: (response) => {
        this.recovering.set(false);
        this.recoverInfo.set(response.mensaje);
        this.recoverStep.set(2);
      },
      error: (error: unknown) => {
        this.recovering.set(false);
        this.recoverError.set(this.registrationMessage(error));
      },
    });
  }

  protected confirmReset(): void {
    this.recoverError.set(null);
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }
    const correo = this.recoverForm.controls.correo.value.trim();
    const { codigo, contrasena } = this.resetForm.getRawValue();
    this.recovering.set(true);
    this.auth.confirmPasswordReset(correo, codigo.trim(), contrasena).subscribe({
      next: () => {
        this.recovering.set(false);
        this.toast.success('Contraseña actualizada. Ya puedes iniciar sesión.');
        this.form.reset({ identificador: correo, contrasena: '' });
        this.mode.set('login');
      },
      error: (error: unknown) => {
        this.recovering.set(false);
        this.recoverError.set(this.registrationMessage(error));
      },
    });
  }

  protected openLogin(): void {
    this.registerError.set(null);
    this.recoverError.set(null);
    this.showRegisterPassword.set(false);
    this.registerForm.reset();
    this.mode.set('login');
  }

  protected togglePassword(): void {
    this.showPassword.update((visible) => !visible);
  }

  protected toggleRegisterPassword(): void {
    this.showRegisterPassword.update((visible) => !visible);
  }

  private registrationMessage(error: unknown): string {
    if (!(error instanceof ApiError)) {
      return 'No se pudo crear la cuenta. Verifica tu conexión.';
    }
    const details = Object.values(error.fieldErrors()).filter(Boolean);
    return details.length ? details.join(' ') : error.message;
  }

  private returnUrl(): string {
    const value = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/inicio';
    return value.startsWith('/') && !value.startsWith('//') ? value : '/inicio';
  }
}
