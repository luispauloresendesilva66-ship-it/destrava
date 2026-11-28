import { describe, expect, it } from 'vitest'
import { getCatalogItem } from './billing-catalog.js'

describe('billing catalogue', () => {
  it('returns server-owned Gold pricing', () => {
    expect(getCatalogItem('gold_monthly')).toMatchObject({ plan: 'gold', amount: 39.99, currency: 'BRL', available: true })
  })
  it('does not sell products whose benefits or flow are not ready', () => {
    expect(getCatalogItem('platinum_monthly').available).toBe(false)
    expect(getCatalogItem('certificate').available).toBe(false)
    expect(getCatalogItem('gold_certificate_combo').available).toBe(false)
  })
  it('does not accept unknown products', () => {
    expect(getCatalogItem('admin_override')).toBeNull()
  })
})
