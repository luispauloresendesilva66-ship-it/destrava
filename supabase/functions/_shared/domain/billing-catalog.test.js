import { describe, expect, it } from 'vitest'
import { getCatalogItem } from './billing-catalog.js'

describe('billing catalogue', () => {
  it('returns immutable server-owned prices', () => {
    expect(getCatalogItem('gold_monthly')).toMatchObject({ plan: 'gold', amount: 39.99, currency: 'BRL' })
    expect(getCatalogItem('platinum_monthly')).toMatchObject({ plan: 'platinum', amount: 49.99 })
  })
  it('does not accept unknown products', () => {
    expect(getCatalogItem('admin_override')).toBeNull()
  })
})
