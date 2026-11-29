// Mercado Pago webhook receiver. It trusts only API resources fetched server-to-server.
import { createClient } from '@supabase/supabase-js'
import { resolveSubscriptionStatus, validateMercadoPagoSignature } from '../_shared/domain/mercado-pago-webhook.js'
import { resolveCancellationAccessUntil } from '../_shared/domain/subscription-period.js'

const env = (name: string): string => Deno.env.get(name) ?? ''
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const token = env('MERCADOPAGO_ACCESS_TOKEN')
const secret = env('MERCADOPAGO_WEBHOOK_SECRET')

const respond = (status = 200) => new Response(null, { status })
const fail = (message: string, status = 500) => {
  console.error(message)
  return respond(status)
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (req.method !== 'POST') return respond(405)
  if (!token || !secret) return fail('Mercado Pago webhook secrets are missing', 503)

  const url = new URL(req.url)
  const body = await req.json().catch(() => null)
  const dataId = url.searchParams.get('data.id') ?? body?.data?.id
  const topic = url.searchParams.get('type') ?? body?.type ?? body?.topic
  const requestId = req.headers.get('x-request-id')
  const valid = await validateMercadoPagoSignature({
    xSignature: req.headers.get('x-signature'),
    xRequestId: requestId,
    dataId: dataId ? String(dataId) : '',
    secret,
  }).catch(() => false)
  if (!valid) return respond(401)
  if (!dataId || !topic) return respond(400)

  const eventId = body?.id !== undefined ? String(body.id) : `${topic}:${dataId}:${req.headers.get('x-signature')}`
  const { data: claim, error: claimError } = await db.rpc('claim_payment_webhook_event', {
    p_provider_event_id: eventId,
    p_event_type: String(topic),
    p_resource_id: String(dataId),
    p_payload: body ?? {},
  })
  if (claimError || !claim) return fail('Could not claim Mercado Pago webhook event')
  if (!claim.claimed) return respond(200)
  const event = { id: claim.event_id }

  try {
    if (topic === 'subscription_preapproval') {
      const response = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const resource = await response.json()
      if (!response.ok) throw new Error('Could not fetch subscription from Mercado Pago')
      const externalId = resource.external_reference
      const { data: subscription, error } = await db.from('subscriptions')
        .select('id, user_id, plan, status, amount, provider_subscription_id, current_period_end, cancel_at_period_end, cancelled_at')
        .eq('id', externalId)
        .maybeSingle()
      if (error) throw error
      if (!subscription) throw new Error('Subscription reference not found')
      const expectedAmount = Number(subscription.amount)
      const reportedAmount = Number(resource.auto_recurring?.transaction_amount ?? subscription.amount)
      const reportedCurrency = resource.auto_recurring?.currency_id ?? 'BRL'
      if (expectedAmount !== reportedAmount || reportedCurrency !== 'BRL') {
        throw new Error('Subscription amount or currency does not match the stored plan')
      }
      const mapped = resolveSubscriptionStatus(resource.status, subscription.status, subscription.cancel_at_period_end)
      let periodEnd = resource.next_payment_date ?? null
      if (mapped === 'cancelled') {
        let latestApprovedAt: string | null = null
        if (!subscription.current_period_end && !periodEnd) {
          const { data: latestPayment, error: paymentError } = await db.from('payments')
            .select('approved_at')
            .eq('subscription_id', subscription.id)
            .eq('status', 'approved')
            .not('approved_at', 'is', null)
            .order('approved_at', { ascending: false })
            .limit(1)
            .maybeSingle()
          if (paymentError) throw paymentError
          latestApprovedAt = latestPayment?.approved_at ?? null
        }
        periodEnd = resolveCancellationAccessUntil({
          currentPeriodEnd: subscription.current_period_end,
          providerNextPaymentDate: resource.next_payment_date,
          latestApprovedAt,
        })
      }
      const { error: syncError } = await db.rpc('sync_subscription_from_provider', {
        p_subscription_id: subscription.id,
        p_provider_subscription_id: String(dataId),
        p_status: mapped,
        p_period_start: resource.date_created ?? null,
        p_period_end: periodEnd,
        p_next_payment_at: resource.next_payment_date ?? null,
        p_status_detail: resource.status ?? null,
      })
      if (syncError) throw syncError
    } else if (topic === 'payment') {
      const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const payment = await response.json()
      if (!response.ok) throw new Error('Could not fetch payment from Mercado Pago')
      if (payment.preapproval_id) {
        const { data: matchedSubscription, error: subscriptionError } = await db.from('subscriptions')
          .select('id, user_id, plan, amount, currency, status, current_period_end, cancel_at_period_end')
          .eq('provider_subscription_id', String(payment.preapproval_id))
          .maybeSingle()
        if (subscriptionError) throw subscriptionError
        let subscription = matchedSubscription
        // Payment notifications can arrive before the preapproval notification. Resolve the
        // provider resource and its external_reference rather than silently dropping the payment.
        if (!subscription) {
          const preapprovalResponse = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(payment.preapproval_id)}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          const preapproval = await preapprovalResponse.json()
          if (!preapprovalResponse.ok || !preapproval.external_reference) {
            throw new Error('Could not resolve the local subscription for this payment')
          }
          const { data: recovered, error: recoveredError } = await db.from('subscriptions')
            .select('id, user_id, plan, amount, currency, status, current_period_end, cancel_at_period_end')
            .eq('id', String(preapproval.external_reference))
            .maybeSingle()
          if (recoveredError) throw recoveredError
          if (!recovered) throw new Error('Subscription reference not found for recurring payment')
          subscription = recovered
          const mapped = resolveSubscriptionStatus(preapproval.status, subscription.status, subscription.cancel_at_period_end)
          const periodEnd = mapped === 'cancelled'
            ? resolveCancellationAccessUntil({
              currentPeriodEnd: subscription.current_period_end,
              providerNextPaymentDate: preapproval.next_payment_date,
              latestApprovedAt: payment.date_approved ?? null,
            })
            : preapproval.next_payment_date ?? null
          const { error: syncError } = await db.rpc('sync_subscription_from_provider', {
            p_subscription_id: subscription.id,
            p_provider_subscription_id: String(payment.preapproval_id),
            p_status: mapped,
            p_period_start: preapproval.date_created ?? null,
            p_period_end: periodEnd,
            p_next_payment_at: preapproval.next_payment_date ?? null,
            p_status_detail: preapproval.status ?? null,
          })
          if (syncError) throw syncError
        }
        if (subscription) {
          if (Number(payment.transaction_amount) !== Number(subscription.amount) || (payment.currency_id ?? 'BRL') !== subscription.currency) {
            throw new Error('Payment amount or currency does not match the stored subscription')
          }
          const status = ['approved', 'rejected', 'cancelled', 'refunded', 'charged_back', 'in_process'].includes(payment.status)
            ? payment.status : 'pending'
          const { error: paymentError } = await db.rpc('apply_subscription_payment_event', {
            p_subscription_id: subscription.id,
            p_provider_payment_id: String(payment.id),
            p_status: status,
            p_amount: Number(payment.transaction_amount),
            p_currency: payment.currency_id ?? 'BRL',
            p_approved_at: status === 'approved' ? payment.date_approved ?? new Date().toISOString() : null,
            p_status_detail: payment.status_detail ?? null,
            p_metadata: { preapproval_id: String(payment.preapproval_id) },
          })
          if (paymentError) throw paymentError
        }
      }
    }

    const { error: doneError } = await db.from('payment_webhook_events').update({
      processing_status: 'processed',
      processed_at: new Date().toISOString(),
      processing_started_at: null,
      last_error: null,
    }).eq('id', event.id)
    if (doneError) throw doneError
    return respond(200)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error ?? 'processing_error')
    await db.from('payment_webhook_events').update({
      processing_status: 'failed',
      processing_started_at: null,
      last_error: message.slice(0, 500),
    }).eq('id', event.id)
    return fail(message || 'Webhook processing failed')
  }
})
