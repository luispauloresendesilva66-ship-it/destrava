import { describe, expect, it } from 'vitest'
import { addOneCalendarMonth, resolveCancellationAccessUntil } from './subscription-period.js'

describe('subscription cancellation paid-through date', () => {
  it('adds one calendar month without overflowing the month', () => {
    expect(addOneCalendarMonth('2026-01-31T12:00:00.000Z')).toBe('2026-02-28T12:00:00.000Z')
    expect(addOneCalendarMonth('2024-01-31T12:00:00.000Z')).toBe('2024-02-29T12:00:00.000Z')
  })

  it('preserves the locally recorded paid-through date', () => {
    expect(resolveCancellationAccessUntil({
      currentPeriodEnd: '2026-12-10T00:00:00.000Z',
      providerNextPaymentDate: '2026-12-15T00:00:00.000Z',
      now: new Date('2026-11-28T00:00:00.000Z'),
    })).toBe('2026-12-10T00:00:00.000Z')
  })

  it('uses the provider next payment date when no local date exists', () => {
    expect(resolveCancellationAccessUntil({
      providerNextPaymentDate: '2026-12-15T00:00:00.000Z',
      now: new Date('2026-11-28T00:00:00.000Z'),
    })).toBe('2026-12-15T00:00:00.000Z')
  })

  it('derives one monthly period from the latest approved charge as a fallback', () => {
    expect(resolveCancellationAccessUntil({
      latestApprovedAt: '2026-01-31T12:00:00.000Z',
      now: new Date('2026-02-01T00:00:00.000Z'),
    })).toBe('2026-02-28T12:00:00.000Z')
  })

  it('expires immediately when there is no paid period to preserve', () => {
    expect(resolveCancellationAccessUntil({
      now: new Date('2026-11-28T12:00:00.000Z'),
    })).toBe('2026-11-28T12:00:00.000Z')
  })

  it('ignores invalid provider dates and safely falls back', () => {
    expect(resolveCancellationAccessUntil({
      providerNextPaymentDate: 'not-a-date',
      latestApprovedAt: '2026-01-10T00:00:00.000Z',
    })).toBe('2026-02-10T00:00:00.000Z')
    expect(addOneCalendarMonth('invalid')).toBeNull()
  })
})
