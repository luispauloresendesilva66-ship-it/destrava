import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile } from '../_shared/domain/admin.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
Deno.serve(withAuth(async ({ userId }: { userId: string }) => {
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')
  const { data, error } = await db.from('refund_requests')
    .select('id, user_id, payment_id, reason, status, requested_at, payments(provider_payment_id, payment_type, amount, currency, status)')
    .in('status', ['requested', 'approved', 'processing', 'failed'])
    .order('requested_at', { ascending: true }).limit(100)
  if (error) throw new HttpError(500, 'Não foi possível carregar a fila de reembolsos.')
  return json({ requests: data ?? [] })
}, authClient))
