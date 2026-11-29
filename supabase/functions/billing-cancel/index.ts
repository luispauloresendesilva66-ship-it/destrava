import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const token = env('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) throw new HttpError(503, 'Cancelamento ainda não está configurado.')
  const body = await req.json().catch(() => null)
  const subscriptionId = typeof body?.subscriptionId === 'string' ? body.subscriptionId : ''
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuid.test(subscriptionId)) throw new HttpError(400, 'Assinatura inválida.')
  const { data: subscription, error } = await db.from('subscriptions').select('id, user_id, provider_subscription_id, status, current_period_end').eq('id', subscriptionId).eq('user_id', userId).maybeSingle()
  if (error) throw new HttpError(500, 'Não foi possível localizar sua assinatura.')
  if (!subscription) throw new HttpError(404, 'Assinatura não encontrada.')
  if (!subscription.provider_subscription_id) throw new HttpError(409, 'A assinatura ainda não foi confirmada pelo Mercado Pago.')
  if (subscription.status === 'cancelled' || subscription.status === 'expired') return json({ ok: true, alreadyCancelled: true, accessUntil: subscription.current_period_end })
  const response = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(subscription.provider_subscription_id)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'cancelled' }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.status !== 'cancelled') {
    console.error('Mercado Pago cancellation failed', response.status, result?.message)
    throw new HttpError(502, 'O Mercado Pago não confirmou o cancelamento.')
  }
  const { error: updateError } = await db.from('subscriptions').update({
    status: 'cancelled', cancel_at_period_end: true, cancelled_at: new Date().toISOString(),
    current_period_end: result.next_payment_date ?? subscription.current_period_end, next_payment_at: null,
  }).eq('id', subscription.id)
  if (updateError) throw new HttpError(500, 'Cancelamento confirmado, mas não foi possível atualizar o histórico. Fale com o suporte.')
  return json({ ok: true, accessUntil: result.next_payment_date ?? subscription.current_period_end })
}, authClient))
