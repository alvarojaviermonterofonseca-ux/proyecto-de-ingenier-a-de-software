import { Injectable, inject, signal } from '@angular/core';

import { ApiClient } from '../api/api-client.service';
import type { MyMembership } from '../api/api.models';

/**
 * Membresía del cliente autenticado (``GET /me/membresia/``). Al consultarla
 * el servidor también envía los avisos de vencimiento pendientes.
 */
@Injectable({ providedIn: 'root' })
export class MembershipService {
  private readonly api = inject(ApiClient);

  readonly current = signal<MyMembership | null>(null);
  /** El cliente cerró el aviso en esta sesión. */
  readonly dismissed = signal(false);

  load(): void {
    this.api.get<MyMembership>('me/membresia/').subscribe({
      next: (data) => this.current.set(data),
      error: () => this.current.set(null),
    });
  }

  clear(): void {
    this.current.set(null);
    this.dismissed.set(false);
  }
}
