// Mercado Pago webhook receiver. It trusts only API resources fetched server-to-server.
import { createClient } from '@supabase/supabase-js'
import { resolveSubscriptionStatus, validateMercadoPagoSignature } from '../_shared/domain/mercado-pago-webhook.js'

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
  let event
  const { data: insertedEvent, error: eventError } = await db.from('payment_webhook_events').insert({
    provider: 'mercadopago',
    provider_event_id: eventId,
    event_type: String(topic),
    resource_id: String(dataId),
    payload: body ?? {},
    processing_status: 'processing',
    attempts: 1,
  }).select('id').maybeSingle()

  if (eventError?.code === '23505') {
    const { data: previous, error: previousError } = await db.from('payment_webhook_events')
      .select('id, processing_status, attempts')
      .eq('provider', 'mercadopago')
      .eq('provider_event_id', eventId)
      .maybeSingle()
    if (previousError || !previous) return fail('Could not retrieve existing webhook event')
    if (previous.processing_status === 'processed' || previous.processing_status === 'ignored') return respond(200)
    const { error: retryError } = await db.from('payment_webhook_events').update({
      processing_status: 'processing',
      attempts: (previous.attempts ?? 0) + 1,
      last_error: null,
    }).eq('id', previous.id)
    if (retryError) return fail('Could not restart failed webhook event')
    event = { id: previous.id }
  } else if (eventError || !insertedEvent) {
    return fail('Could not persist Mercado Pago webhook event')
  } else {
    event = insertedEvent
  }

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
      const { error: updateError } = await db.from('subscriptions').update({
        provider_subscription_id: String(dataId),
        status: mapped,
        current_period_start: resource.date_created ?? null,
        // Mercado Pago can omit next_payment_date after cancellation; preserve the paid-through date.
        current_period_end: resource.next_payment_date ?? subscription.current_period_end,
        next_payment_at: resource.next_payment_date ?? null,
        ...(mapped === 'cancelled' && !subscription.cancelled_at
          ? { cancelled_at: new Date().toISOString() }
          : {}),
        metadata: { status_detail: resource.status ?? null },
      }).eq('id', subscription.id)
      if (updateError) throw updateError
      // A delayed "authorized" notification must never undo a local cancellation/expiry.
      if (mapped === 'authorized') {
        const { error: planError } = await db.from('profiles').update({ plan: subscription.plan }).eq('id', subscription.user_id)
        if (planError) throw planError
      }
    } else if (topic === 'payment') {
      const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const payment = await response.json()
      if (!response.ok) throw new Error('Could not fetch payment from Mercado Pago')
      if (payment.preapproval_id) {
        const { data: subscription, error: subscriptionError } = await db.from('subscriptions')
          .select('id, user_id, plan, amount, currency, status, cancel_at_period_end')
          .eq('provider_subscription_id', String(payment.preapproval_id))
          .maybeSingle()
        if (subscriptionError) throw subscriptionError
        if (subscription) {
          if (Number(payment.transaction_amount) !== Number(subscription.amount) || (payment.currency_id ?? 'BRL') !== subscription.currency) {
            throw new Error('Payment amount or currency does not match the stored subscription')
          }
          const status = ['approved', 'rejected', 'cancelled', 'refunded', 'charged_back', 'in_process'].includes(payment.status)
            ? payment.status : 'pending'
          const { error: paymentError } = await db.from('payments').upsert({
            user_id: subscription.user_id,
            subscription_id: subscription.id,
            provider: 'mercadopago',
            provider_payment_id: String(payment.id),
            payment_type: 'subscription',
            plan_granted: subscription.plan,
            status,
            amount: Number(payment.transaction_amount),
            currency: payment.currency_id ?? 'BRL',
            approved_at: status === 'approved' ? payment.date_approved ?? new Date().toISOString() : null,
            raw_status_detail: payment.status_detail ?? null,
            metadata: { preapproval_id: String(payment.preapproval_id) },
          }, { onConflict: 'provider_payment_id' })
          if (paymentError) throw paymentError
          if (status === 'approved' && subscription.status === 'authorized' && !subscription.cancel_at_period_end) {
            const { error: planError } = await db.from('profiles').update({ plan: subscription.plan }).eq('id', subscription.user_id)
            if (planError) throw planError
          }
          if (status === 'rejected' && subscription.status === 'authorized') {
            const { error: overdueError } = await db.from('subscriptions').update({ status: 'past_due' }).eq('id', subscription.id)
            if (overdueError) throw overdueError
          }
          if (status === 'approved' && subscription.status === 'past_due') {
            const { error: restoreError } = await db.from('subscriptions').update({ status: 'authorized' }).eq('id', subscription.id)
            if (restoreError) throw restoreError
            if (!subscription.cancel_at_period_end) {
              const { error: planError } = await db.from('profiles').update({ plan: subscription.plan }).eq('id', subscription.user_id)
              if (planError) throw planError
            }
          }
        }
      }
    }

    const { error: doneError } = await db.from('payment_webhook_events').update({
      processing_status: 'processed',
      processed_at: new Date().toISOString(),
      last_error: null,
    }).eq('id', event.id)
    if (doneError) throw doneError
    return respond(200)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error ?? 'processing_error')
    await db.from('payment_webhook_events').update({
      processing_status: 'failed',
      last_error: message.slice(0, 500),
    }).eq('id', event.id)
    return fail(message || 'Webhook processing failed')
  }
})
