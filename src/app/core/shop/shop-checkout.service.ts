import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../api/api-base-url';
import { ShopCheckoutRequest, ShopCheckoutResponse, ShopOrder, ShopPromo } from '../api/models';

/**
 * Id of the order just sent to HelloAsso, kept until its order page shows it paid:
 * it tells the checkout return apart from a plain visit to an order page (the
 * "Suivre ma commande" link of the e-mail), which must not empty the cart.
 */
const JUST_CHECKED_OUT_KEY = 'thg-shop-checkout-order';

/** Promo code applied in the cart, kept for the return from HelloAsso; erased once the order is paid. */
export const PROMO_CODE_KEY = 'thg-shop-promo';

/**
 * Shop calls specific to the buyer: checkout and tracking.
 *
 * Unlike `ApiService`, nothing is transferred from the server to the browser:
 * these calls only leave from the browser (the order token must not end up in the
 * rendered HTML) and can fail — the caller shows the error
 * with `messageDErreur()`.
 */
@Injectable({ providedIn: 'root' })
export class ShopCheckoutService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  async checkout(request: ShopCheckoutRequest): Promise<ShopCheckoutResponse> {
    const response = await firstValueFrom(
      this.http.post<ShopCheckoutResponse>(`${this.baseUrl}/api/shop/checkout`, request)
    );
    try {
      localStorage.setItem(JUST_CHECKED_OUT_KEY, response.orderId);
    } catch {
      // Storage blocked: the cart simply stays filled after the payment.
    }
    return response;
  }

  /** Checks a promo code typed in the cart: 404 if it is unknown or no longer valid. */
  checkPromo(code: string): Promise<ShopPromo> {
    return firstValueFrom(this.http.post<ShopPromo>(`${this.baseUrl}/api/shop/promo`, { code }));
  }

  savedPromoCode(): string | null {
    try {
      return localStorage.getItem(PROMO_CODE_KEY);
    } catch {
      return null;
    }
  }

  rememberPromoCode(code: string | null): void {
    try {
      if (code) localStorage.setItem(PROMO_CODE_KEY, code);
      else localStorage.removeItem(PROMO_CODE_KEY);
    } catch {
      // Storage blocked: the code is typed again after a return from HelloAsso.
    }
  }

  /**
   * `true` once, when this order is the one just sent to HelloAsso from this browser:
   * the caller then empties the cart. Any other order (or a second call) gives `false`.
   */
  takeJustCheckedOut(orderId: string): boolean {
    try {
      if (localStorage.getItem(JUST_CHECKED_OUT_KEY) !== orderId) return false;
      localStorage.removeItem(JUST_CHECKED_OUT_KEY);
      return true;
    } catch {
      return false;
    }
  }

  /** The buyer came back without paying: that order will not be paid, forget it. */
  forgetJustCheckedOut(orderId: string): void {
    try {
      if (localStorage.getItem(JUST_CHECKED_OUT_KEY) === orderId) localStorage.removeItem(JUST_CHECKED_OUT_KEY);
    } catch {
      // Storage blocked: nothing was stored.
    }
  }

  getOrder(id: string, token: string, lang: string): Promise<ShopOrder> {
    return firstValueFrom(
      this.http.get<ShopOrder>(`${this.baseUrl}/api/shop/orders/${encodeURIComponent(id)}`, {
        params: { token, lang },
        transferCache: false
      })
    );
  }

  cancelOrder(id: string, token: string): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${this.baseUrl}/api/shop/orders/${encodeURIComponent(id)}/cancel`, {
        token
      })
    );
  }
}
