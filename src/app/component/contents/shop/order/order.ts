import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  NgZone,
  afterNextRender,
  inject,
  signal
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { ShopOrder } from '../../../../core/api/models';
import { CartService, forgetOrderNote } from '../../../../core/shop/cart.service';
import { ShopCheckoutService } from '../../../../core/shop/shop-checkout.service';
import { PricePipe, shopLink } from '../../../../core/shop/shop-utils';
import { SeoService } from '../../../../services/seo/seo.service';

/** Spaced checks while HelloAsso has not confirmed the payment. */
const POLL_DELAY_MS = 3000;
const POLL_ATTEMPTS = 10;

/**
 * Return page after HelloAsso: `/shop/order/:id?token=…`.
 *
 * The `code=succeeded` added by HelloAsso is never trusted: the page queries the
 * API, which rechecks the payment with HelloAsso. While the order is pending, it
 * retries a few times (the HelloAsso notification
 * may arrive after the buyer).
 *
 * The token is secret: the order is only read in the browser, never during
 * server rendering.
 */
@Component({
  selector: 'app-shop-order',
  imports: [TranslocoModule, RouterLink, PricePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './order.html'
})
export class ShopOrderPage {
  private readonly checkoutApi = inject(ShopCheckoutService);
  private readonly cart = inject(CartService);
  private readonly zone = inject(NgZone);
  private readonly route = inject(ActivatedRoute);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });

  readonly order = signal<ShopOrder | null>(null);
  readonly notFound = signal(false);
  /** HelloAsso sent the buyer back to `errorUrl`. */
  readonly paymentError = this.route.snapshot.queryParamMap.has('error');
  /** No more automatic checks: the buyer can retry by hand. */
  readonly gaveUp = signal(false);

  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly link = (...segments: string[]) => shopLink(this.lang(), ...segments);

  constructor() {
    const seo = inject(SeoService);
    afterNextRender(() => {
      seo.updateSeo(
        { title: this.lang() === 'en' ? 'Your order | THG Shop' : 'Votre commande | Boutique THG', description: '', keywords: [], noIndex: true },
        '/shop/order'
      );
      this.cart.restore();
      void this.load(POLL_ATTEMPTS);
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
    });
  }

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat(this.lang() === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'long' }).format(
      new Date(iso)
    );
  }

  /** Manual retry after the automatic checks were given up. */
  retry(): void {
    this.gaveUp.set(false);
    void this.load(POLL_ATTEMPTS);
  }

  private async load(attemptsLeft: number): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!id || !token) {
      this.notFound.set(true);
      return;
    }

    try {
      const order = await this.checkoutApi.getOrder(id, token, this.lang());
      this.order.set(order);
      // Only the return from HelloAsso empties the cart: opening an order from the
      // e-mail link must leave a cart being filled (and the account cart) alone.
      if ((order.status === 'paid' || order.status === 'fulfilled') && this.checkoutApi.takeJustCheckedOut(order.id)) {
        this.cart.clear();
        this.checkoutApi.rememberPromoCode(null);
        forgetOrderNote();
      }
      if (order.status !== 'pending') return;
    } catch {
      if (!this.order()) {
        this.notFound.set(true);
        return;
      }
    }

    if (attemptsLeft <= 1) {
      this.gaveUp.set(true);
      return;
    }
    // Outside the Angular zone: a pending timer does not prevent the application
    // from declaring itself stable.
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(() => this.zone.run(() => void this.load(attemptsLeft - 1)), POLL_DELAY_MS);
    });
  }
}
