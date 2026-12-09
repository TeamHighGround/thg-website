import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { AccountService } from '../../../../core/account/account.service';
import { ApiService } from '../../../../core/api/api.service';
import { API_LOADING, ApiState, messageDErreur } from '../../../../core/api/api-state';
import { ShopDeliveryMethod, ShopPromo, ShopResponse } from '../../../../core/api/models';
import { CUSTOMER_FORM_KEY, CartService, MAX_QUANTITY, lineDiscount } from '../../../../core/shop/cart.service';
import { ShopCheckoutService } from '../../../../core/shop/shop-checkout.service';
import { PricePipe, shopLink } from '../../../../core/shop/shop-utils';
import { EMAIL_PATTERN, NAME_PATTERN } from '../../../../core/validation';

/** Buyer details, kept so they are not typed again after a return from HelloAsso. */
interface CustomerForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  zipCode: string;
  city: string;
  note: string;
}

/** Form fields in page order: the first one in error gets the focus. */
const FIELD_IDS: [keyof CustomerForm, string][] = [
  ['line1', 'cart-line1'],
  ['zipCode', 'cart-zip'],
  ['city', 'cart-city'],
  ['firstName', 'cart-first-name'],
  ['lastName', 'cart-last-name'],
  ['email', 'cart-email'],
  ['phone', 'cart-phone']
];

const EMPTY_CUSTOMER: CustomerForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  line1: '',
  line2: '',
  zipCode: '',
  city: '',
  note: ''
};


/**
 * Cart and checkout.
 *
 * The cart lives in the browser: the page is rendered empty on the server side, then
 * filled after hydration. The "Pay" button creates the order on the API, which opens
 * a HelloAsso payment; the browser is redirected to it.
 *
 * Return from HelloAsso without paying (`?cancel=<id>&token=…`): the order is
 * cancelled to release the stock, the cart is kept.
 */
@Component({
  selector: 'app-shop-cart',
  imports: [TranslocoModule, RouterLink, FormsModule, NgClass, PricePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './cart.html',
  // The pickup tooltip closes on a touch elsewhere or with Escape.
  host: {
    '(document:click)': 'pickupHelpFor.set(null)',
    '(document:keydown.escape)': 'pickupHelpFor.set(null)'
  }
})
export class ShopCartPage {
  private readonly api = inject(ApiService);
  private readonly checkoutApi = inject(ShopCheckoutService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly cart = inject(CartService);
  readonly account = inject(AccountService);

  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });
  readonly maxQuantity = MAX_QUANTITY;

  readonly state = toSignal(this.api.getShop(), {
    initialValue: API_LOADING as ApiState<ShopResponse>
  });
  readonly open = computed(() => this.state().data?.open ?? false);
  readonly pickupDetails = computed(() => this.state().data?.pickupDetails ?? null);
  private readonly products = computed(() => this.state().data?.products ?? []);

  /** False during server rendering and hydration: the cart is not read yet. */
  readonly ready = signal(false);
  readonly removedItems = signal<string[]>([]);
  readonly cancelled = signal(false);

  readonly customer = signal<CustomerForm>({ ...EMPTY_CUSTOMER });
  /** Signed in: the account e-mail, not editable (the API enforces it too). Otherwise, the typed one. */
  readonly email = computed(() => this.account.customer()?.email ?? this.customer().email);
  readonly submitted = signal(false);
  readonly paying = signal(false);
  readonly error = signal<string | null>(null);
  /** The sign-out request failed: the customer is still signed in. */
  readonly signOutFailed = signal(false);

  /** Delivery methods of each cart item, from the up-to-date catalog. */
  readonly productDelivery = computed(() => new Map(this.products().map((p) => [p.id, p.delivery])));

  /** Cart line whose pickup "?" tooltip is open (on touch, on mobile). */
  readonly pickupHelpFor = signal<string | null>(null);

  togglePickupHelp(lineKey: string, event: Event): void {
    event.stopPropagation(); // otherwise the click on the document closes it right away
    this.pickupHelpFor.update((open) => (open === lineKey ? null : lineKey));
  }

  /** An order can mix shipped items and items handed over in person. */
  readonly hasShipping = computed(() => this.cart.lines().some((line) => line.delivery === 'shipping'));

  /** Shipping: the price of each different shipped item, once (same rule as the API). */
  readonly shippingCents = computed(() => {
    const shipped = new Set(
      this.cart.lines().filter((line) => line.delivery === 'shipping').map((line) => line.productId)
    );
    return [...shipped].reduce((sum, id) => sum + (this.productDelivery().get(id)?.shippingCents ?? 0), 0);
  });
  // ── Promo code ──────────────────────────────────────────────────────────────

  /** Text of the promo code field. */
  readonly promoInput = signal('');
  /** Code checked by the API; the discount is a preview, recomputed at checkout. */
  readonly promo = signal<ShopPromo | null>(null);
  readonly promoChecking = signal(false);
  readonly promoError = signal<string | null>(null);

  /** Discount of each cart line (by line key): only the items the code is given to. */
  readonly lineDiscounts = computed(() => {
    const promo = this.promo();
    const eligible = new Set(promo?.productIds ?? []);
    return new Map(
      this.cart
        .lines()
        .map((line) => [
          line.key,
          promo && eligible.has(line.productId) ? lineDiscount(line.priceCents * line.quantity, promo.percentOff) : 0
        ])
    );
  });
  readonly discountCents = computed(() => [...this.lineDiscounts().values()].reduce((sum, cents) => sum + cents, 0));
  /** The code is valid but none of the cart items is concerned (an item was removed). */
  readonly promoUnused = computed(() => !!this.promo() && this.cart.lines().length > 0 && this.discountCents() === 0);

  readonly totalCents = computed(() => this.cart.itemsCents() - this.discountCents() + this.shippingCents());

  /** Fields in error, shown after a payment attempt. */
  readonly invalid = computed(() => {
    const c = this.customer();
    const errors = new Set<string>();
    if (!NAME_PATTERN.test(c.firstName.trim())) errors.add('firstName');
    if (!NAME_PATTERN.test(c.lastName.trim())) errors.add('lastName');
    if (!EMAIL_PATTERN.test(this.email().trim())) errors.add('email');
    if (c.phone.trim() && !/^\+?[0-9 .-]{6,20}$/.test(c.phone.trim())) errors.add('phone');
    if (this.hasShipping()) {
      if (!c.line1.trim()) errors.add('line1');
      if (!c.zipCode.trim()) errors.add('zipCode');
      if (!c.city.trim()) errors.add('city');
    }
    return errors;
  });

  readonly link = (...segments: string[]) => shopLink(this.lang(), ...segments);

  constructor() {
    afterNextRender(() => {
      this.cart.restore();
      try {
        const saved = JSON.parse(localStorage.getItem(CUSTOMER_FORM_KEY) ?? 'null');
        if (saved && typeof saved === 'object') this.customer.set({ ...EMPTY_CUSTOMER, ...saved });
      } catch {
        // Rien d'enregistré ou stockage bloqué.
      }
      void this.handleReturnFromHelloAsso();
      this.ready.set(true);
      const savedPromo = this.checkoutApi.savedPromoCode();
      if (savedPromo) void this.applyPromo(savedPromo, true);
      void this.prefillFromAccount();
    });

    // Catalog loaded: prices, availability and delivery methods of the cart brought up to date.
    // Shop closed: the API sends no catalog, which says nothing about the items. The cart
    // is left as it is, to be found again when the shop reopens.
    effect(() => {
      const data = this.state().data;
      if (!data || !data.open || !this.ready()) return;
      // The cart is written here: do not subscribe to it.
      untracked(() => {
        const removed = this.cart.refresh(data.products);
        if (removed.length) this.removedItems.set(removed);
      });
    });

    // An error of the last payment attempt (stock, promo code…) no longer applies once
    // the cart or the code changed: it would contradict what the buyer just fixed.
    effect(() => {
      this.cart.lines();
      this.promo();
      untracked(() => this.error.set(null));
    });
  }

  /** Signed-in customer: their details fill the still empty fields (the e-mail is the account one). */
  private async prefillFromAccount(): Promise<void> {
    await this.account.load();
    const customer = this.account.customer();
    if (!customer) return;
    const current = this.customer();
    const fill = (value: string, fallback: string | null | undefined) => value.trim() || fallback || '';
    this.customer.set({
      ...current,
      firstName: fill(current.firstName, customer.firstName),
      lastName: fill(current.lastName, customer.lastName),
      email: customer.email,
      phone: fill(current.phone, customer.phone),
      line1: fill(current.line1, customer.address?.line1),
      line2: fill(current.line2, customer.address?.line2),
      zipCode: fill(current.zipCode, customer.address?.zipCode),
      city: fill(current.city, customer.address?.city)
    });
  }

  /** "Not you? Sign out": the cart and the account details leave the device. */
  async signOut(): Promise<void> {
    this.signOutFailed.set(false);
    try {
      await this.account.logout();
    } catch {
      // The session is still open: say so, and keep the form and the cart as they are.
      this.signOutFailed.set(true);
      return;
    }
    this.customer.set({ ...EMPTY_CUSTOMER });
    this.submitted.set(false);
  }

  /** "Sign in" from the cart: we come back to the cart after the e-mail link. */
  readonly loginLink = () => (this.lang() === 'en' ? ['/en', 'account'] : ['/account']);

  /** `?cancel=<id>&token=…`: the buyer left the payment page without paying. */
  private async handleReturnFromHelloAsso(): Promise<void> {
    const query = this.route.snapshot.queryParamMap;
    const id = query.get('cancel');
    const token = query.get('token');
    if (!id || !token) return;

    this.cancelled.set(true);
    this.checkoutApi.forgetJustCheckedOut(id);
    try {
      await this.checkoutApi.cancelOrder(id, token);
    } catch {
      // Déjà annulée ou expirée : le stock sera rendu de toute façon.
    }
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /**
   * Checks the typed code with the API. `quiet`: code restored from a previous visit,
   * silently dropped if it is no longer valid.
   */
  async applyPromo(raw = this.promoInput(), quiet = false): Promise<void> {
    const code = raw.trim();
    if (!code || this.promoChecking()) return;
    this.promoChecking.set(true);
    this.promoError.set(null);
    try {
      const promo = await this.checkoutApi.checkPromo(code);
      this.promo.set(promo);
      this.promoInput.set('');
      this.checkoutApi.rememberPromoCode(promo.code);
    } catch (error) {
      this.checkoutApi.rememberPromoCode(null);
      if (!quiet) this.promoError.set(messageDErreur(error));
    } finally {
      this.promoChecking.set(false);
    }
  }

  removePromo(): void {
    this.promo.set(null);
    this.promoError.set(null);
    this.checkoutApi.rememberPromoCode(null);
  }

  setCustomer(field: keyof CustomerForm, value: string): void {
    this.customer.set({ ...this.customer(), [field]: value });
  }

  hasError(field: string): boolean {
    return this.submitted() && this.invalid().has(field);
  }

  /** Methods offered for the item of a line (up-to-date catalog). */
  optionsFor(productId: string) {
    return this.productDelivery().get(productId) ?? { pickup: true, shipping: false, shippingCents: 0 };
  }

  setDelivery(key: string, delivery: ShopDeliveryMethod): void {
    this.cart.setDelivery(key, delivery);
  }

  /** Filled customizations of a line, with the extra price of each one (up-to-date catalog). */
  customizationEntries(
    productId: string,
    customization: Record<string, string>
  ): { key: string; label: string; value: string; priceCents: number }[] {
    const fields = this.products().find((p) => p.id === productId)?.fields ?? [];
    return Object.entries(customization)
      .filter(([, value]) => value.trim())
      .map(([key, value]) => {
        const field = fields.find((f) => f.key === key);
        // Catalog not loaded yet: a generic word until the field label is known.
        const label = field?.label ?? (this.lang() === 'en' ? 'Customization' : 'Personnalisation');
        return { key, label, value, priceCents: field?.priceCents ?? 0 };
      });
  }

  async pay(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.invalid().size) {
      this.focusFirstError();
      return;
    }
    if (!this.cart.lines().length || this.paying()) return;

    const c = this.customer();
    const shipping = this.hasShipping();
    try {
      localStorage.setItem(CUSTOMER_FORM_KEY, JSON.stringify(c));
    } catch {
      // Sans stockage, l'acheteur retapera ses coordonnées.
    }

    this.paying.set(true);
    try {
      const response = await this.checkoutApi.checkout({
        lang: this.lang(),
        lines: this.cart.lines().map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          quantity: line.quantity,
          customization: line.customization,
          delivery: line.delivery ?? 'pickup'
        })),
        customer: {
          firstName: c.firstName.trim(),
          lastName: c.lastName.trim(),
          email: this.email().trim(),
          phone: c.phone.trim() || null
        },
        address: shipping
          ? {
              line1: c.line1.trim(),
              line2: c.line2.trim() || null,
              zipCode: c.zipCode.trim(),
              city: c.city.trim(),
              country: 'FRA'
            }
          : null,
        note: c.note.trim() || null,
        // A valid code that concerns no item is not sent: the API would refuse the order.
        promoCode: this.promo() && !this.promoUnused() ? this.promo()!.code : null
      });
      // HelloAsso payment page: the link expires after 15 minutes.
      window.location.href = response.redirectUrl;
    } catch (error) {
      this.error.set(messageDErreur(error));
      this.paying.set(false);
    }
  }

  /**
   * The fields sit below the summary and its button on a computer: without this, a
   * click on "Pay" with a field in error seems to do nothing.
   */
  private focusFirstError(): void {
    const invalid = this.invalid();
    const id = FIELD_IDS.find(([field]) => invalid.has(field))?.[1];
    const input = id ? document.getElementById(id) : null;
    if (!input) return;
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  }
}
