import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { ShopDeliveryMethod, ShopProduct } from '../api/models';

/** Cart line. Name, price and image are a preview: the server recomputes everything. */
export interface CartLine {
  /** Product + variant + customization: two identical adds are combined. */
  key: string;
  productId: string;
  slug: string;
  name: string;
  variantId: string | null;
  variantLabel: string | null;
  priceCents: number;
  imageUrl: string | null;
  quantity: number;
  customization: Record<string, string>;
  /** Delivery method chosen for this line, among those of the item. */
  delivery?: ShopDeliveryMethod;
}

const STORAGE_KEY = 'thg-shop-cart';
export const MAX_QUANTITY = 10;

/** Details typed in the cart, kept for the return from HelloAsso; erased at sign-out. */
export const CUSTOMER_FORM_KEY = 'thg-shop-customer';

/**
 * Order paid: its message to the team is dropped from the saved details, so it is not
 * sent again with the next order. Name, e-mail and address stay for next time.
 */
export function forgetOrderNote(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOMER_FORM_KEY) ?? 'null');
    if (saved && typeof saved === 'object' && 'note' in saved) {
      localStorage.setItem(CUSTOMER_FORM_KEY, JSON.stringify({ ...saved, note: '' }));
    }
  } catch {
    // Nothing saved, or storage blocked.
  }
}

/** Method kept for a line: the choice made if it is offered, otherwise the first one offered. */
export function deliveryFor(product: ShopProduct, wanted?: ShopDeliveryMethod): ShopDeliveryMethod {
  if (wanted && product.delivery[wanted]) return wanted;
  return product.delivery.pickup ? 'pickup' : 'shipping';
}

/** Unit price of a line: the item plus each paid customization filled in (same rule as the API). */
export function unitPriceFor(product: ShopProduct, customization: Record<string, string>): number {
  return product.fields.reduce(
    (sum, field) => sum + ((customization[field.key] ?? '').trim() ? (field.priceCents ?? 0) : 0),
    product.priceCents
  );
}

/** Discount of a line for a promo percentage, rounded to the nearest cent (same rule as the API). */
export function lineDiscount(lineCents: number, percentOff: number): number {
  return Math.round((lineCents * percentOff) / 100);
}

function lineKey(productId: string, variantId: string | null, customization: Record<string, string>) {
  const custom = Object.keys(customization)
    .sort()
    .map((key) => `${key}=${customization[key]}`)
    .join('&');
  return `${productId}|${variantId ?? ''}|${custom}`;
}

/**
 * Shop cart, kept in the browser `localStorage`.
 *
 * The cart does not exist on the server side: it is restored **after** hydration
 * (`restore()`, called in an `afterNextRender`), otherwise the server HTML (empty
 * cart) and the browser one would diverge and hydration would fail.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private restored = false;

  private readonly state = signal<CartLine[]>([]);
  readonly lines = this.state.asReadonly();

  /** Number of items (quantities added up). */
  readonly count = computed(() => this.state().reduce((sum, line) => sum + line.quantity, 0));
  readonly itemsCents = computed(() =>
    this.state().reduce((sum, line) => sum + line.priceCents * line.quantity, 0)
  );

  /** Rereads the saved cart. No effect on the server side and after the first call. */
  restore(): void {
    if (!this.isBrowser || this.restored) return;
    this.restored = true;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      if (Array.isArray(saved)) this.state.set(saved.filter((line) => line && line.key));
    } catch {
      // Stockage illisible ou bloqué : on repart d'un panier vide.
    }
  }

  add(product: ShopProduct, variantId: string | null, quantity: number, customization: Record<string, string>): void {
    this.restore();
    const key = lineKey(product.id, variantId, customization);
    const existing = this.state().find((line) => line.key === key);
    if (existing) {
      this.setQuantity(key, existing.quantity + quantity);
      return;
    }
    this.update([
      ...this.state(),
      {
        key,
        productId: product.id,
        slug: product.slug,
        name: product.name,
        variantId,
        variantLabel: product.variants.find((v) => v.id === variantId)?.label ?? null,
        priceCents: unitPriceFor(product, customization),
        imageUrl: product.images[0]?.url ?? null,
        quantity: Math.min(MAX_QUANTITY, quantity),
        customization,
        delivery: deliveryFor(product)
      }
    ]);
  }

  setQuantity(key: string, quantity: number): void {
    const clamped = Math.max(1, Math.min(MAX_QUANTITY, Math.round(quantity)));
    this.update(this.state().map((line) => (line.key === key ? { ...line, quantity: clamped } : line)));
  }

  setDelivery(key: string, delivery: ShopDeliveryMethod): void {
    this.update(this.state().map((line) => (line.key === key ? { ...line, delivery } : line)));
  }

  remove(key: string): void {
    this.update(this.state().filter((line) => line.key !== key));
  }

  clear(): void {
    this.update([]);
  }

  /** Replaces the whole cart (cart merged with the one of the customer account). */
  replace(lines: CartLine[]): void {
    this.restore();
    this.update(lines);
  }

  /**
   * Aligns the cart on the up-to-date catalog: prices, names and images refreshed,
   * lines removed if the product or the size is no longer on sale.
   * Returns the names of the removed items.
   */
  refresh(products: ShopProduct[]): string[] {
    const removed: string[] = [];
    const next = this.state().flatMap((line) => {
      const product = products.find((p) => p.id === line.productId);
      const variant = product?.variants.find((v) => v.id === line.variantId) ?? null;
      const variantOk = product && (product.variants.length === 0 ? !line.variantId : !!variant);
      if (!product || !variantOk) {
        removed.push(line.name);
        return [];
      }
      // Customization removed from the product in the meantime: the value is dropped.
      const customization = Object.fromEntries(
        Object.entries(line.customization).filter(([key]) => product.fields.some((f) => f.key === key))
      );
      return [
        {
          ...line,
          customization,
          // Delivery method removed from the item in the meantime: switch to the other one.
          delivery: deliveryFor(product, line.delivery),
          slug: product.slug,
          name: product.name,
          variantLabel: variant?.label ?? null,
          priceCents: unitPriceFor(product, customization),
          imageUrl: product.images[0]?.url ?? null
        }
      ];
    });
    this.update(next);
    return removed;
  }

  private update(lines: CartLine[]): void {
    this.state.set(lines);
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // Navigation privée ou quota plein : le panier vit le temps de la page.
    }
  }
}
