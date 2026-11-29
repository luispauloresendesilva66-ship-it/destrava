import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

function addOneCalendarMonth(value: string): string | null {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + 1)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date.toISOString()
}

Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const token = env('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) throw new HttpError(503, 'Cancelamento ainda não está configurado.')
  const body = await req.json().catch(() => null)
  const subscriptionId = typeof body?.subscriptionId === 'string' ? body.subscriptionId : ''
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuid.test(subscriptionId)) throw new HttpError(400, 'Assinatura inválida.')
  const { data: subscription, error } = await db.from('subscriptions')
    .select('id, user_id, provider_subscription_id, status, current_period_end')
    .eq('id', subscriptionId).eq('user_id', userId).maybeSingle()
  if (error) throw new HttpError(500, 'Não foi possível localizar sua assinatura.')
  if (!subscription) throw new HttpError(404, 'Assinatura não encontrada.')
  if (!subscription.provider_subscription_id) throw new HttpError(409, 'A assinatura ainda não foi confirmada pelo Mercado Pago.')
  if (subscription.status === 'cancelled' || subscription.status === 'expired') {
    return json({ ok: true, alreadyCancelled: true, accessUntil: subscription.current_period_end })
  }

  // Preserve the last known paid-through date. If it is absent, use the provider's
  // next payment date; as a final fallback, derive one monthly cycle from the latest
  // approved charge. A subscription with no approved charge expires immediately.
  let fallbackPeriodEnd: string | null = null
  if (!subscription.current_period_end) {
    const { data: latestPayment, error: paymentError } = await db.from('payments')
      .select('approved_at')
      .eq('subscription_id', subscription.id)
      .eq('status', 'approved')
      .not('approved_at', 'is', null)
      .order('approved_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (paymentError) throw new HttpError(500, 'Não foi possível confirmar o último pagamento da assinatura.')
    if (latestPayment?.approved_at) fallbackPeriodEnd = addOneCalendarMonth(latestPayment.approved_at)
  }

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

  const providerPeriodEnd = typeof result.next_payment_date === 'string' && !Number.isNaN(Date.parse(result.next_payment_date))
    ? result.next_payment_date : null
  const accessUntil = subscription.current_period_end
    ?? providerPeriodEnd
    ?? fallbackPeriodEnd
    ?? new Date().toISOString()

  const { error: updateError } = await db.from('subscriptions').update({
    status: 'cancelled',
    cancel_at_period_end: true,
    cancelled_at: new Date().toISOString(),
    current_period_end: accessUntil,
    next_payment_at: null,
  }).eq('id', subscription.id)
  if (updateError) {
    // The provider is already cancelled. Retrying this endpoint is safe: the provider
    // cancellation is idempotent and the local row remains eligible for reconciliation.
    console.error('Provider cancellation succeeded but local sync failed', updateError.message)
    throw new HttpError(500, 'O Mercado Pago confirmou o cancelamento, mas a sincronização local falhou. Tente novamente ou fale com o suporte.')
  }
  return json({ ok: true, accessUntil })
}, authClient))
