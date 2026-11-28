// Server-side product catalogue. Never accept amount/plan from browser payloads.
export const BILLING_CATALOG = Object.freeze({
  gold_monthly: Object.freeze({ plan: 'gold', billingMode: 'recurring', amount: 39.99, currency: 'BRL' }),
  platinum_monthly: Object.freeze({ plan: 'platinum', billingMode: 'recurring', amount: 49.99, currency: 'BRL' }),
  certificate: Object.freeze({ plan: null, billingMode: 'one_time', amount: 39, currency: 'BRL' }),
  gold_certificate_combo: Object.freeze({ plan: 'gold', billingMode: 'one_time', amount: 39.99, currency: 'BRL', durationDays: 30 }),
})

export function getCatalogItem(productKey) {
  return BILLING_CATALOG[productKey] ?? null
}
