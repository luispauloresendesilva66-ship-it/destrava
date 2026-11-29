export function isAdminProfile(profile) {
  return profile?.role === 'admin'
}

export function normalizePlan(value) {
  return ['free', 'gold', 'platinum'].includes(value) ? value : null
}

export function validateAdminPlanChange(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Dados inválidos.' }
  const userId = typeof input.userId === 'string' ? input.userId.trim() : ''
  const plan = normalizePlan(input.plan)
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuid.test(userId)) return { ok: false, error: 'Aluno inválido.' }
  if (!plan) return { ok: false, error: 'Plano inválido.' }
  if (plan === 'platinum') return { ok: false, error: 'O plano Platinum ainda não está disponível.' }
  return { ok: true, value: { userId, plan } }
}
