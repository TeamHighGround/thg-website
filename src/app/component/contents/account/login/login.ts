import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { AccountService } from '../../../../core/account/account.service';
import { SeoService } from '../../../../services/seo/seo.service';

/**
 * `/account/login?token=…[&returnTo=…]`: arrival from the link received by e-mail.
 *
 * Validates the link (only once), then sends to `returnTo` (internal path only)
 * or to "My account". The token never leaves the browser for the server
 * rendering.
 */
@Component({
  selector: 'app-account-login',
  imports: [TranslocoModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './login.html'
})
export class AccountLoginPage {
  private readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });
  readonly failed = signal(false);

  readonly accountLink = () => (this.lang() === 'en' ? ['/en', 'account'] : ['/account']);

  constructor() {
    const seo = inject(SeoService);
    afterNextRender(async () => {
      seo.updateSeo(
        { title: this.lang() === 'en' ? 'Sign in | THG Shop' : 'Connexion | Boutique THG', description: '', keywords: [], noIndex: true },
        '/account/login'
      );
      const query = this.route.snapshot.queryParamMap;
      const token = query.get('token');
      if (!token) {
        this.failed.set(true);
        return;
      }
      try {
        await this.account.verify(token);
      } catch {
        this.failed.set(true);
        return;
      }
      // Internal path only: never a redirect to another site.
      const returnTo = query.get('returnTo');
      const prefix = this.lang() === 'en' ? '/en' : '';
      const target = returnTo && /^\/(?!\/)/.test(returnTo) ? `${prefix}${returnTo}` : this.accountLink().join('/');
      void this.router.navigateByUrl(target, { replaceUrl: true });
    });
  }
}
