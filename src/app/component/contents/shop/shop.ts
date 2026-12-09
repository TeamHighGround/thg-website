import { Component, computed, inject, ChangeDetectionStrategy, afterNextRender } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { AccountService } from '../../../core/account/account.service';
import { ApiService } from '../../../core/api/api.service';
import { API_LOADING, ApiState } from '../../../core/api/api-state';
import { ShopProduct, ShopResponse } from '../../../core/api/models';
import { CartService } from '../../../core/shop/cart.service';
import { PricePipe, shopLink } from '../../../core/shop/shop-utils';

/**
 * Boutique : catalogue des produits, géré dans le panel (« Boutique »).
 *
 * Le paiement passe par HelloAsso Checkout depuis le panier. Fermée, ou si
 * l'API est injoignable, la page affiche un message d'attente.
 */
@Component({
  selector: 'app-shop',
  standalone: true,
  imports: [TranslocoModule, RouterLink, PricePipe],
  templateUrl: './shop.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './shop.scss'
})
export class ShopComponent {
  private readonly api = inject(ApiService);
  readonly cart = inject(CartService);
  /** « Se connecter » ou « Mon compte » selon la session (vérifiée par le header). */
  readonly account = inject(AccountService);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });

  /** État de `GET /api/shop`. */
  readonly state = toSignal(this.api.getShop(), {
    initialValue: API_LOADING as ApiState<ShopResponse>
  });

  readonly open = computed(() => this.state().data?.open ?? false);
  readonly products = computed(() => this.state().data?.products ?? []);

  readonly link = (...segments: string[]) => shopLink(this.lang(), ...segments);
  readonly accountLink = () => (this.lang() === 'en' ? ['/en', 'account'] : ['/account']);

  sizes(product: ShopProduct): string {
    return product.variants.map((variant) => variant.label).join(' · ');
  }

  constructor() {
    afterNextRender(() => this.cart.restore());
  }
}
