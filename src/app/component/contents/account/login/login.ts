import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { AccountService } from '../../../../core/account/account.service';
import { SeoService } from '../../../../services/seo/seo.service';

/**
 * `/account/login?token=…[&returnTo=…]`: arrival from the link received by e-mail.
 *
 * The link is never used on its own: the page shows the e-mail it opens and signs in
 * only on a click. A link sent by someone else therefore cannot sign the visitor into
 * that person's account unknowingly, and mail scanners that open links do not use it
 * up. Then sends to `returnTo` (internal path only) or to "My account". The token
 * never leaves the browser for the server rendering.
 */
@Component({
  selector: 'app-account-login',
  imports: [TranslocoModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './login.html'
})
export class AccountLoginPage {
  readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });
  readonly failed = signal(false);
  /** E-mail the link opens, once checked; `null` while checking. */
  readonly email = signal<string | null>(null);
  readonly signingIn = signal(false);

  private token: string | null = null;

  readonly accountLink = () => (this.lang() === 'en' ? ['/en', 'account'] : ['/account']);

  constructor() {
    const seo = inject(SeoService);
    afterNextRender(async () => {
      seo.updateSeo(
        { title: this.lang() === 'en' ? 'Sign in | THG Shop' : 'Connexion | Boutique THG', description: '', keywords: [], noIndex: true },
        '/account/login'
      );
      this.token = this.route.snapshot.queryParamMap.get('token');
      if (!this.token) {
        this.failed.set(true);
        return;
      }
      try {
        // Current account, if any: the page says it will be replaced.
        const [email] = await Promise.all([this.account.previewLink(this.token), this.account.load()]);
        this.email.set(email);
      } catch {
        this.failed.set(true);
      }
    });
  }

  /** Another account is signed in on this device. */
  currentOther(): string | null {
    const current = this.account.customer()?.email ?? null;
    return current && current !== this.email() ? current : null;
  }

  async confirm(): Promise<void> {
    if (!this.token || this.signingIn()) return;
    this.signingIn.set(true);
    try {
      await this.account.verify(this.token);
    } catch {
      this.signingIn.set(false);
      this.failed.set(true);
      return;
    }
    // Internal path only: never a redirect to another site.
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    const prefix = this.lang() === 'en' ? '/en' : '';
    const target = returnTo && /^\/(?!\/)/.test(returnTo) ? `${prefix}${returnTo}` : this.accountLink().join('/');
    void this.router.navigateByUrl(target, { replaceUrl: true });
  }
}
