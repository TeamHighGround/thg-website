/**
 * Form rules shared by the cart and the account page. They are the API's rules, copied
 * exactly: a value accepted here is never refused by the API afterwards.
 */

/** Same rule as the API and HelloAsso for first and last names. */
export const NAME_PATTERN = /^[\p{L}][\p{L}' .-]*$/u;

/** zod's `z.email()`, used by the API (`thg-api/src/schemas/shop.ts`, `account.ts`). */
export const EMAIL_PATTERN =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
