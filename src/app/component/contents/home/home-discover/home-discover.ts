import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { HomeContentService } from '../../../../core/api/home-content.service';

/**
 * Short presentation of the club, reached from the "Nous découvrir" link of the hero.
 * Title, text and photo are edited from the panel ("Accueil du site"). Without a photo the
 * text stands alone; without a text the section is left out, and the link leads to the
 * timeline that follows.
 */
@Component({
  selector: 'app-home-discover',
  imports: [RouterLink, TranslocoModule],
  templateUrl: './home-discover.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home-discover.scss'
})
export class HomeDiscover {
  readonly presentation = inject(HomeContentService).presentation;

  private readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });

  readonly link = (...segments: string[]) => [this.lang() === 'en' ? '/en' : '/', ...segments];
}
