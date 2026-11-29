// Manual plan override for support/admin, with atomic audit trail.
import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile, validateAdminPlanChange } from '../_shared/domain/admin.js'

const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')

  const body = await req.json().catch(() => null)
  const parsed = validateAdminPlanChange(body)
  if (!parsed.ok || !parsed.value) throw new HttpError(400, parsed.error)

  const { error } = await db.rpc('admin_set_profile_plan', {
    p_actor_id: userId,
    p_target_user_id: parsed.value.userId,
    p_plan: parsed.value.plan,
  })
  if (error) {
    const message = error.message ?? ''
    if (message.includes('Aluno não encontrado')) throw new HttpError(404, 'Aluno não encontrado.')
    if (message.includes('Não é permitido alterar o próprio plano')) throw new HttpError(400, message)
    if (message.includes('Acesso restrito')) throw new HttpError(403, 'Acesso restrito à administração.')
    if (message.includes('Plano inválido')) throw new HttpError(400, 'Plano inválido.')
    throw new HttpError(500, 'Não foi possível atualizar o plano.')
  }
  return json({ ok: true, userId: parsed.value.userId, plan: parsed.value.plan })
}, authClient))
