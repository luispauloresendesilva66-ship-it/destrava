export function addOneCalendarMonth(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + 1)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date.toISOString()
}

export function resolveCancellationAccessUntil({
  currentPeriodEnd,
  providerNextPaymentDate,
  latestApprovedAt,
  now = new Date(),
}) {
  for (const candidate of [currentPeriodEnd, providerNextPaymentDate]) {
    if (typeof candidate === 'string' && !Number.isNaN(Date.parse(candidate))) {
      return new Date(candidate).toISOString()
    }
  }
  if (typeof latestApprovedAt === 'string') {
    const derived = addOneCalendarMonth(latestApprovedAt)
    if (derived) return derived
  }
  return new Date(now).toISOString()
}
