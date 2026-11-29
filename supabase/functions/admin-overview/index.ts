// Admin-only overview. Authorization is checked against the database on every request.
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

  const [students, paid, subscriptions, pendingRefunds, recentPayments, recentSubscriptions, refundQueue, recentAudit] = await Promise.all([
    db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
    db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').in('plan', ['gold', 'platinum']),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).in('status', ['authorized', 'past_due']),
    db.from('refund_requests').select('id', { count: 'exact', head: true }).in('status', ['requested', 'processing']),
    db.from('payments').select('id, user_id, payment_type, status, amount, currency, created_at').order('created_at', { ascending: false }).limit(10),
    db.from('subscriptions').select('id, user_id, plan, status, amount, currency, current_period_end, created_at').order('created_at', { ascending: false }).limit(20),
    db.from('refund_requests').select('id, user_id, payment_id, reason, status, requested_at').in('status', ['requested', 'processing', 'failed']).order('requested_at', { ascending: true }).limit(50),
    db.from('admin_audit_logs').select('id, actor_user_id, action, target_type, target_id, details, created_at').order('created_at', { ascending: false }).limit(20),
  ])
  for (const result of [students, paid, subscriptions, pendingRefunds, recentPayments, recentSubscriptions, refundQueue, recentAudit]) {
    if (result.error) throw new HttpError(500, 'Falha ao carregar os indicadores administrativos.')
  }
  return json({
    metrics: {
      totalStudents: students.count ?? 0,
      paidStudents: paid.count ?? 0,
      activeSubscriptions: subscriptions.count ?? 0,
      pendingRefunds: pendingRefunds.count ?? 0,
    },
    recentPayments: recentPayments.data ?? [],
    recentSubscriptions: recentSubscriptions.data ?? [],
    refundQueue: refundQueue.data ?? [],
    recentAudit: recentAudit.data ?? [],
  })
}, authClient))
