// Manual plan override for support/admin, with mandatory audit trail.
import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile, validateAdminPlanChange } from '../_shared/domain/admin.js'

const env = (name) => Deno.env.get(name)
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

Deno.serve(withAuth(async ({ req, userId }) => {
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')

  const body = await req.json().catch(() => null)
  const parsed = validateAdminPlanChange(body)
  if (!parsed.ok) throw new HttpError(400, parsed.error)
  if (parsed.value.userId === userId) throw new HttpError(400, 'Não é permitido alterar o próprio plano por este recurso.')

  const { data: target, error: targetError } = await db.from('profiles').select('id, plan').eq('id', parsed.value.userId).maybeSingle()
  if (targetError) throw new HttpError(500, 'Não foi possível localizar o aluno.')
  if (!target) throw new HttpError(404, 'Aluno não encontrado.')

  const { error: updateError } = await db.from('profiles').update({ plan: parsed.value.plan }).eq('id', target.id)
  if (updateError) throw new HttpError(500, 'Não foi possível atualizar o plano.')
  const { error: auditError } = await db.from('admin_audit_logs').insert({
    actor_user_id: userId,
    action: 'profile.plan.changed',
    target_type: 'profile',
    target_id: target.id,
    details: { previousPlan: target.plan, newPlan: parsed.value.plan, source: 'admin-dashboard' },
  })
  if (auditError) {
    // Do not hide a missing audit trail: signal that the operation needs reconciliation.
    throw new HttpError(500, 'Plano atualizado, mas não foi possível registrar a auditoria. Verifique o histórico administrativo.')
  }
  return json({ ok: true, userId: target.id, plan: parsed.value.plan })
}, authClient))
