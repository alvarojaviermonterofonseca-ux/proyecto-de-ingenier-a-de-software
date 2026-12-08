import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (await auth.restore()) {
    // El superusuario no pertenece a ningún gimnasio: solo usa /plataforma.
    return auth.isPlatform() ? router.createUrlTree(['/plataforma']) : true;
  }
  return router.createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url },
  });
};

export const platformGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!(await auth.restore())) {
    return router.createUrlTree(['/login']);
  }
  return auth.isPlatform() ? true : router.createUrlTree(['/inicio']);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (await auth.restore()) {
    return router.createUrlTree([auth.isPlatform() ? '/plataforma' : '/inicio']);
  }
  return true;
};
