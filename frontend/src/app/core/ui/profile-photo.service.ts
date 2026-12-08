import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';

/**
 * Descarga las fotos de perfil (privadas, con el token Bearer) y las guarda
 * como URL de objeto. La clave incluye la versión: una foto nueva se descarga
 * de nuevo y la anterior se libera.
 */
@Injectable({ providedIn: 'root' })
export class ProfilePhotoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/+$/, '');
  private readonly cache = new Map<number, { version: number; url: Promise<string | null> }>();

  load(userId: number, version: number): Promise<string | null> {
    const cached = this.cache.get(userId);
    if (cached && cached.version === version) {
      return cached.url;
    }
    if (cached) {
      void cached.url.then((url) => url && URL.revokeObjectURL(url));
    }
    const url = firstValueFrom(
      this.http.get(`${this.baseUrl}/fotos-perfil/${userId}/`, {
        params: { v: version },
        responseType: 'blob',
      }),
    ).then(
      (blob) => URL.createObjectURL(blob),
      () => null,
    );
    this.cache.set(userId, { version, url });
    return url;
  }

  /** Olvida la foto de un usuario (por ejemplo, al quitarla). */
  forget(userId: number): void {
    const cached = this.cache.get(userId);
    if (cached) {
      void cached.url.then((url) => url && URL.revokeObjectURL(url));
      this.cache.delete(userId);
    }
  }

  upload(path: string, file: File): Promise<{ foto_version: number | null }> {
    const body = new FormData();
    body.append('foto', file);
    return firstValueFrom(this.http.put<{ foto_version: number | null }>(`${this.baseUrl}/${path}`, body));
  }

  remove(path: string): Promise<{ foto_version: number | null }> {
    return firstValueFrom(this.http.delete<{ foto_version: number | null }>(`${this.baseUrl}/${path}`));
  }
}
