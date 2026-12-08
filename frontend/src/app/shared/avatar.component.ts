import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ProfilePhotoService } from '../core/ui/profile-photo.service';
import { initials } from '../core/utils/format';

@Component({
  selector: 'app-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="avatar" [style.width.px]="size()" [style.height.px]="size()">
      @if (src(); as url) {
        <img [src]="url" [alt]="'Foto de ' + name()" />
      } @else {
        {{ text() }}
      }
    </span>
  `,
  styles: [
    `
      .avatar {
        display: inline-grid;
        place-items: center;
        flex: none;
        overflow: hidden;
        border-radius: 50%;
        color: #eaffd0;
        background: linear-gradient(145deg, #1b6b47, #0e3d29);
        font-size: 0.76rem;
        font-weight: 800;
        letter-spacing: 0.02em;
      }
      .avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    `,
  ],
})
export class AvatarComponent {
  private readonly photos = inject(ProfilePhotoService);

  readonly name = input('');
  readonly size = input(38);
  /** Id del usuario dueño de la foto. */
  readonly userId = input<number | null | undefined>(null);
  /** ``foto_version`` del usuario; sin ella se muestran las iniciales. */
  readonly photo = input<number | null | undefined>(null);

  readonly text = computed(() => initials(this.name()));
  protected readonly src = signal<string | null>(null);

  constructor() {
    effect(() => {
      const userId = this.userId();
      const version = this.photo();
      if (!userId || !version) {
        this.src.set(null);
        return;
      }
      void this.photos.load(userId, version).then((url) => {
        // Evita pintar una foto vieja si las entradas cambiaron mientras tanto.
        if (this.userId() === userId && this.photo() === version) this.src.set(url);
      });
    });
  }
}
