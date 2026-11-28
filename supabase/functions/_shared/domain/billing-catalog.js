// Server-side product catalogue. Prices and availability must never come from browser input.
export const BILLING_CATALOG = Object.freeze({
  gold_monthly: Object.freeze({ plan: 'gold', billingMode: 'recurring', amount: 39.99, currency: 'BRL', available: true }),
  platinum_monthly: Object.freeze({ plan: 'platinum', billingMode: 'recurring', amount: 49.99, currency: 'BRL', available: false }),
  certificate: Object.freeze({ plan: null, billingMode: 'one_time', amount: 39, currency: 'BRL', available: false }),
  gold_certificate_combo: Object.freeze({ plan: 'gold', billingMode: 'one_time', amount: 39.99, currency: 'BRL', durationDays: 30, available: false }),
})

export function getCatalogItem(productKey) {
  return BILLING_CATALOG[productKey] ?? null
}
