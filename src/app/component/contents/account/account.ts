import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { AccountService } from '../../../core/account/account.service';
import { messageDErreur } from '../../../core/api/api-state';
import { Customer, ShopOrder } from '../../../core/api/models';
import { PricePipe, shopLink } from '../../../core/shop/shop-utils';
import { EMAIL_PATTERN, NAME_PATTERN } from '../../../core/validation';


interface ProfileForm {
  firstName: string;
  lastName: string;
  phone: string;
  line1: string;
  line2: string;
  zipCode: string;
  city: string;
}

/**
 * Shop "My account": `/account`.
 *
 * Not signed in: request of a sign-in link by e-mail. Signed in: order history,
 * details (prefilled at payment), sign-out and account deletion. Everything is
 * read in the browser, never on the server side.
 */
@Component({
  selector: 'app-account',
  imports: [TranslocoModule, RouterLink, FormsModule, PricePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './account.html'
})
export class AccountPage {
  readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });
  readonly link = (...segments: string[]) => shopLink(this.lang(), ...segments);

  // Sign-in
  readonly email = signal('');
  readonly sending = signal(false);
  readonly sentTo = signal<string | null>(null);
  readonly loginError = signal<string | null>(null);
  readonly emailInvalid = computed(() => !EMAIL_PATTERN.test(this.email().trim()));

  // Account
  readonly orders = signal<ShopOrder[] | null>(null);
  readonly profile = signal<ProfileForm>(this.emptyProfile());
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly profileError = signal<string | null>(null);
  readonly confirmDelete = signal(false);
  /** The sign-out request failed: the customer is still signed in. */
  readonly logoutFailed = signal(false);

  constructor() {
    afterNextRender(async () => {
      await this.account.load();
      const customer = this.account.customer();
      if (customer) {
        this.fillProfile(customer);
        void this.loadOrders();
      }
    });
  }

  private emptyProfile(): ProfileForm {
    return { firstName: '', lastName: '', phone: '', line1: '', line2: '', zipCode: '', city: '' };
  }

  private fillProfile(customer: Customer): void {
    this.profile.set({
      firstName: customer.firstName ?? '',
      lastName: customer.lastName ?? '',
      phone: customer.phone ?? '',
      line1: customer.address?.line1 ?? '',
      line2: customer.address?.line2 ?? '',
      zipCode: customer.address?.zipCode ?? '',
      city: customer.address?.city ?? ''
    });
  }

  private async loadOrders(): Promise<void> {
    try {
      this.orders.set(await this.account.orders(this.lang()));
    } catch (error) {
      this.account.handleError(error);
      this.orders.set([]);
    }
  }

  // ── Sign-in ───────────────────────────────────────────────────────────────

  async requestLink(): Promise<void> {
    this.loginError.set(null);
    if (this.emailInvalid() || this.sending()) {
      this.loginError.set('invalid');
      return;
    }
    this.sending.set(true);
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    try {
      await this.account.requestLink(this.email().trim(), this.lang(), returnTo);
      this.sentTo.set(this.email().trim());
    } catch (error) {
      this.loginError.set(messageDErreur(error));
    } finally {
      this.sending.set(false);
    }
  }

  // ── Details ───────────────────────────────────────────────────────────────

  setProfile(field: keyof ProfileForm, value: string): void {
    this.profile.set({ ...this.profile(), [field]: value });
    this.saved.set(false);
  }

  async saveProfile(): Promise<void> {
    const p = this.profile();
    const trim = (value: string) => value.trim() || null;
    this.profileError.set(null);

    if ((p.firstName.trim() && !NAME_PATTERN.test(p.firstName.trim())) || (p.lastName.trim() && !NAME_PATTERN.test(p.lastName.trim()))) {
      this.profileError.set('names');
      return;
    }
    const anyAddress = [p.line1, p.zipCode, p.city].some((v) => v.trim());
    const fullAddress = [p.line1, p.zipCode, p.city].every((v) => v.trim());
    if (anyAddress && !fullAddress) {
      this.profileError.set('address');
      return;
    }

    this.saving.set(true);
    try {
      const customer = await this.account.update({
        firstName: trim(p.firstName),
        lastName: trim(p.lastName),
        phone: trim(p.phone),
        address: fullAddress
          ? { line1: p.line1.trim(), line2: trim(p.line2), zipCode: p.zipCode.trim(), city: p.city.trim(), country: 'FRA' }
          : null
      });
      this.fillProfile(customer);
      this.saved.set(true);
    } catch (error) {
      this.account.handleError(error);
      this.profileError.set(messageDErreur(error));
    } finally {
      this.saving.set(false);
    }
  }

  // ── Session ───────────────────────────────────────────────────────────────

  async logout(): Promise<void> {
    this.logoutFailed.set(false);
    try {
      await this.account.logout();
    } catch {
      // The session is still open: stay on the page and say so.
      this.logoutFailed.set(true);
      return;
    }
    this.orders.set(null);
    this.profile.set(this.emptyProfile());
    void this.router.navigate(this.link());
  }

  async deleteAccount(): Promise<void> {
    try {
      await this.account.deleteAccount();
      this.orders.set(null);
      this.confirmDelete.set(false);
    } catch (error) {
      this.profileError.set(messageDErreur(error));
    }
  }

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat(this.lang() === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'long' }).format(new Date(iso));
  }

  articleCount(order: ShopOrder): number {
    return order.lines.reduce((sum, line) => sum + line.quantity, 0);
  }
}
