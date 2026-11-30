import { DestroyRef, Injectable, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../api/api-base-url';
import { Customer, CustomerUpdate, ShopOrder } from '../api/models';
import { CUSTOMER_FORM_KEY, CartLine, CartService } from '../shop/cart.service';

/** Delay before saving the cart on the server side after a change. */
const CART_SAVE_DELAY_MS = 800;

/**
 * "Signed in on this device" hint: the session cookie cannot be read from
 * JavaScript (`httpOnly`), so the API is not queried for every visitor.
 */
const SIGNED_IN_HINT_KEY = 'thg-shop-signed-in';

/**
 * Shop customer account (sign-in by e-mail link, no password).
 *
 * Only exists in the browser: `load()` is called after hydration, and no account
 * data is read during server rendering. Once signed in, the cart is merged with the
 * account one then saved on every change,
 * to find it on another device.
 */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly cart = inject(CartService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** `undefined`: not checked yet; `null`: not signed in. */
  private readonly state = signal<Customer | null | undefined>(undefined);
  readonly customer = computed(() => this.state() ?? null);
  readonly checked = computed(() => this.state() !== undefined);
  readonly loggedIn = computed(() => !!this.state());

  private loading: Promise<void> | null = null;
  /** True during the merge: its own writes must not go back to the server. */
  private syncing = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // Cart changed by a signed-in customer: saved (with a small delay).
    effect(() => {
      const lines = this.cart.lines();
      if (!this.loggedIn()) return;
      untracked(() => this.scheduleCartSave(lines));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
    });
  }

  private url(path = ''): string {
    return `${this.baseUrl}/api/account${path}`;
  }

  /** Checks the session only once per page load. Browser only. */
  load(): Promise<void> {
    if (!this.isBrowser) return Promise.resolve();
    this.loading ??= (async () => {
      try {
        await this.signedIn(await firstValueFrom(this.http.get<Customer>(this.url())));
      } catch {
        this.state.set(null);
        this.writeHint(false);
      }
    })();
    return this.loading;
  }

  /**
   * Like `load()`, but only if this browser has already signed in: called on all
   * pages (header) so that the cart follows the account everywhere.
   */
  loadIfRemembered(): Promise<void> {
    if (!this.isBrowser || !this.readHint()) return Promise.resolve();
    return this.load();
  }

  private readHint(): boolean {
    try {
      return localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  private writeHint(signedIn: boolean): void {
    try {
      if (signedIn) localStorage.setItem(SIGNED_IN_HINT_KEY, '1');
      else localStorage.removeItem(SIGNED_IN_HINT_KEY);
    } catch {
      // Stockage bloqué : la session sera vérifiée sur les pages compte et panier.
    }
  }

  /** Requests a sign-in link. The answer is the same whether the e-mail has an account or not. */
  async requestLink(email: string, lang: string, returnTo: string | null): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url('/login'), { email, lang, returnTo }));
  }

  /** E-mail of a sign-in link, without using it up: shown before the buyer confirms. */
  async previewLink(token: string): Promise<string> {
    const { email } = await firstValueFrom(this.http.post<{ email: string }>(this.url('/verify/preview'), { token }));
    return email;
  }

  /** Validates the link received by e-mail: opens the session and brings the cart over. */
  async verify(token: string): Promise<void> {
    const customer = await firstValueFrom(this.http.post<Customer>(this.url('/verify'), { token }));
    this.loading = Promise.resolve();
    await this.signedIn(customer);
  }

  /** Throws when the request fails: the session is then still open, callers must say so. */
  async logout(): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url('/logout'), {}));
    this.signedOut();
  }

  async update(changes: CustomerUpdate): Promise<Customer> {
    const customer = await firstValueFrom(this.http.patch<Customer>(this.url(), changes));
    this.state.set(customer);
    return customer;
  }

  async deleteAccount(): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url()));
    this.signedOut();
  }

  async orders(lang: string): Promise<ShopOrder[]> {
    const response = await firstValueFrom(
      this.http.get<{ items: ShopOrder[] }>(this.url('/orders'), { params: { lang } })
    );
    return response.items ?? [];
  }

  /** Session expired during the visit: back to "not signed in". */
  handleError(error: unknown): void {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      this.state.set(null);
      this.writeHint(false);
    }
  }

  // ── Cart ──────────────────────────────────────────────────────────────────

  private async signedIn(customer: Customer): Promise<void> {
    this.cart.restore();
    this.syncing = true;
    try {
      const saved = await firstValueFrom(this.http.get<{ lines: CartLine[] }>(this.url('/cart')));
      this.cart.replace(mergeCarts(saved.lines ?? [], this.cart.lines()));
    } catch {
      // Panier du compte illisible : on garde celui du navigateur.
    } finally {
      this.syncing = false;
    }
    this.state.set(customer);
    this.writeHint(true);
    this.scheduleCartSave(this.cart.lines());
  }

  /** Sign-out: neither the cart nor the details stay on a device that may be shared. */
  private signedOut(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.state.set(null);
    this.writeHint(false);
    this.cart.clear();
    try {
      localStorage.removeItem(CUSTOMER_FORM_KEY);
    } catch {
      // Stockage bloqué : rien n'y a été enregistré.
    }
  }

  private scheduleCartSave(lines: CartLine[]): void {
    if (this.syncing || !this.isBrowser) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.http.put(this.url('/cart'), { lines: lines.slice(0, 30) }).subscribe({
        error: (error) => this.handleError(error)
      });
    }, CART_SAVE_DELAY_MS);
  }
}

/** Account cart + browser cart; the same line keeps the greatest quantity. */
function mergeCarts(saved: CartLine[], local: CartLine[]): CartLine[] {
  const merged = new Map<string, CartLine>();
  for (const line of [...saved, ...local]) {
    const existing = merged.get(line.key);
    merged.set(line.key, existing ? { ...line, quantity: Math.max(existing.quantity, line.quantity) } : line);
  }
  return [...merged.values()];
}
