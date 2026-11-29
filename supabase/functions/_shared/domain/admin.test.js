import { describe, expect, it } from 'vitest'
import { isAdminProfile, normalizePlan, validateAdminPlanChange } from './admin.js'

describe('admin authorization helpers', () => {
  it('recognizes only the admin role', () => {
    expect(isAdminProfile({ role: 'admin' })).toBe(true)
    expect(isAdminProfile({ role: 'student' })).toBe(false)
    expect(isAdminProfile(null)).toBe(false)
  })
  it('allows only known plans', () => {
    expect(normalizePlan('gold')).toBe('gold')
    expect(normalizePlan('enterprise')).toBeNull()
  })
  it('validates target user and plan before a privileged change', () => {
    expect(validateAdminPlanChange({ userId: '00000000-0000-0000-0000-000000000001', plan: 'platinum' }).ok).toBe(true)
    expect(validateAdminPlanChange({ userId: 'not-a-uuid', plan: 'platinum' }).ok).toBe(false)
    expect(validateAdminPlanChange({ userId: '00000000-0000-0000-0000-000000000001', plan: 'root' }).ok).toBe(false)
    expect(validateAdminPlanChange({ userId: '00000000-0000-0000-0000-000000000001', plan: 'platinum' }).ok).toBe(false)
  })
})
