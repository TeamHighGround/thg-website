import { Pipe, PipeTransform } from '@angular/core';

/** Internal link in the current language: `['/en', 'shop', 'cart']` or `['/shop', 'cart']`. */
export function shopLink(lang: string, ...segments: string[]): string[] {
  return lang === 'en' ? ['/en', 'shop', ...segments] : ['/shop', ...segments];
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Amount in cents → "45,00 €" (FR) or "€45.00" (EN). */
export function formatPrice(cents: number, lang: string): string {
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR';
  let formatter = formatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
    formatters.set(locale, formatter);
  }
  return formatter.format(cents / 100);
}

/** `{{ product.priceCents | price: lang() }}` */
@Pipe({ name: 'price' })
export class PricePipe implements PipeTransform {
  transform(cents: number | null | undefined, lang: string): string {
    return cents == null ? '' : formatPrice(cents, lang);
  }
}
