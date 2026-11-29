import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
Deno.serve(withAuth(async ({ userId }: { userId: string }) => {
  const [subscriptions, payments] = await Promise.all([
    db.from('subscriptions').select('id, plan, status, billing_mode, amount, currency, current_period_end, next_payment_at, cancel_at_period_end, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(5),
    db.from('payments').select('id, payment_type, status, amount, currency, approved_at, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
  ])
  if (subscriptions.error || payments.error) throw new HttpError(500, 'Não foi possível carregar seus dados de cobrança.')
  return json({ subscriptions: subscriptions.data ?? [], payments: payments.data ?? [] })
}, authClient))
