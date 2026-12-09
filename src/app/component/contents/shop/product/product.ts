import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { map, switchMap } from 'rxjs';

import { ApiService } from '../../../../core/api/api.service';
import { API_LOADING, ApiState } from '../../../../core/api/api-state';
import { ShopProduct } from '../../../../core/api/models';
import { CartService, MAX_QUANTITY, unitPriceFor } from '../../../../core/shop/cart.service';
import { PricePipe, formatPrice, shopLink } from '../../../../core/shop/shop-utils';
import { SITE_URL } from '../../../../services/seo/routes-seo.config';
import { SeoService } from '../../../../services/seo/seo.service';

/**
 * Product page: gallery, size choice, customization, add to cart. Rendered on the
 * server side: the name, price and description are in the served HTML (SEO, link
 * previews).
 */
@Component({
  selector: 'app-shop-product',
  imports: [TranslocoModule, RouterLink, FormsModule, NgClass, PricePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './product.html'
})
export class ShopProductPage {
  private readonly api = inject(ApiService);
  private readonly seo = inject(SeoService);
  readonly cart = inject(CartService);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });
  readonly maxQuantity = MAX_QUANTITY;

  readonly state = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) => params.get('slug') ?? ''),
      switchMap((slug) => this.api.getShopProduct(slug))
    ),
    { initialValue: API_LOADING as ApiState<ShopProduct> }
  );
  readonly product = computed(() => this.state().data);

  readonly imageIndex = signal(0);
  readonly image = computed(() => this.product()?.images[this.imageIndex()] ?? null);

  readonly variantId = signal<string | null>(null);
  readonly quantity = signal(1);
  readonly customization = signal<Record<string, string>>({});
  /** Price of one item with the paid customizations typed so far. */
  readonly unitPriceCents = computed(() => {
    const product = this.product();
    return product ? unitPriceFor(product, this.customization()) : 0;
  });
  /** True right after an add: shows the confirmation. */
  readonly added = signal(false);
  /** True after an incomplete add attempt: shows the errors. */
  readonly submitted = signal(false);

  readonly needsVariant = computed(() => (this.product()?.variants.length ?? 0) > 0);
  readonly missingVariant = computed(() => this.needsVariant() && !this.variantId());
  readonly missingFields = computed(() =>
    (this.product()?.fields ?? []).filter((f) => f.required && !(this.customization()[f.key] ?? '').trim())
  );
  readonly canAdd = computed(
    () => !!this.product()?.available && !this.missingVariant() && !this.missingFields().length
  );

  readonly link = (...segments: string[]) => shopLink(this.lang(), ...segments);

  /** Product whose selection is currently shown (not a signal: the effect must not track it). */
  private shownProductId: string | null = null;

  constructor() {
    afterNextRender(() => this.cart.restore());

    // New product (navigation from one page to another): start from scratch, and the
    // page takes the product title. A language change reloads the same product: the
    // selection (size, quantity, customization) is kept, only the title is refreshed.
    effect(() => {
      const product = this.product();
      if (!product) return;
      if (product.id !== this.shownProductId) {
        this.shownProductId = product.id;
        this.imageIndex.set(0);
        this.variantId.set(null);
        this.quantity.set(1);
        this.customization.set({});
        this.added.set(false);
        this.submitted.set(false);
      }

      const lang = this.lang();
      const price = formatPrice(product.priceCents, lang);
      this.seo.updateSeo(
        {
          title: `${product.name} — ${price} | ${lang === 'en' ? 'THG Shop' : 'Boutique THG'}`,
          description: (product.description ?? product.name).slice(0, 160),
          keywords: [],
          type: 'website',
          image: product.images[0]?.url ? `${SITE_URL}${product.images[0].url}` : undefined,
          imageAlt: product.name
        },
        `/shop/${product.slug}`
      );
    });
  }

  setField(key: string, value: string): void {
    this.customization.set({ ...this.customization(), [key]: value });
    this.added.set(false);
  }

  changeQuantity(delta: number): void {
    this.quantity.set(Math.max(1, Math.min(MAX_QUANTITY, this.quantity() + delta)));
  }

  addToCart(): void {
    const product = this.product();
    this.submitted.set(true);
    if (!product || !this.canAdd()) return;

    const values: Record<string, string> = {};
    for (const field of product.fields) {
      const value = (this.customization()[field.key] ?? '').trim();
      if (value) values[field.key] = value;
    }
    this.cart.add(product, this.variantId(), this.quantity(), values);
    this.added.set(true);
    this.submitted.set(false);
  }
}
