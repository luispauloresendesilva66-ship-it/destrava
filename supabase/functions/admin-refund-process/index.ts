import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile } from '../_shared/domain/admin.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const token = env('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) throw new HttpError(503, 'Reembolsos ainda não estão configurados.')
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')
  const body = await req.json().catch(() => null)
  const requestId = typeof body?.requestId === 'string' ? body.requestId : ''
  const action = body?.action
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 1000) : ''
  if (!UUID.test(requestId) || !['approve', 'reject'].includes(action)) throw new HttpError(400, 'Ação inválida.')
  const { data: request, error } = await db.from('refund_requests')
    .select('id, user_id, payment_id, status, payments(provider_payment_id, payment_type, status)')
    .eq('id', requestId).maybeSingle()
  if (error) throw new HttpError(500, 'Não foi possível carregar a solicitação.')
  if (!request) throw new HttpError(404, 'Solicitação não encontrada.')
  if (request.status !== 'requested' && request.status !== 'failed') throw new HttpError(409, 'Esta solicitação já foi analisada.')
  const payment = Array.isArray(request.payments) ? request.payments[0] : request.payments
  if (!payment || payment.status !== 'approved') throw new HttpError(409, 'O pagamento não está elegível para reembolso.')
  if (action === 'reject') {
    const { error: updateError } = await db.from('refund_requests').update({
      status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: userId, admin_note: note || 'Solicitação rejeitada pela administração.',
    }).eq('id', request.id)
    if (updateError) throw new HttpError(500, 'Não foi possível registrar a decisão.')
    await db.from('admin_audit_logs').insert({ actor_user_id: userId, action: 'refund.rejected', target_type: 'refund_request', target_id: request.id, details: { paymentId: request.payment_id, note } })
    return json({ ok: true, status: 'rejected' })
  }
  if (payment.payment_type === 'subscription') throw new HttpError(409, 'Reembolso de assinatura exige análise manual da política de período e cancelamento.')
  const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(payment.provider_payment_id)}/refunds`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': request.id },
    body: JSON.stringify({}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.id) {
    console.error('Mercado Pago refund failed', response.status, result?.message)
    await db.from('refund_requests').update({ status: 'failed', reviewed_by: userId, admin_note: result?.message ?? 'Falha no provedor.' }).eq('id', request.id)
    throw new HttpError(502, 'O Mercado Pago não confirmou o reembolso.')
  }
  const now = new Date().toISOString()
  const { error: paymentUpdateError } = await db.from('payments').update({ status: 'refunded', refunded_at: now }).eq('id', request.payment_id)
  if (paymentUpdateError) throw new HttpError(500, 'Reembolso feito no provedor, mas o histórico local precisa de reconciliação.')
  const { error: requestUpdateError } = await db.from('refund_requests').update({
    status: 'refunded', reviewed_at: now, reviewed_by: userId, provider_refund_id: String(result.id), admin_note: note,
  }).eq('id', request.id)
  if (requestUpdateError) throw new HttpError(500, 'Reembolso feito no provedor, mas a solicitação precisa de reconciliação.')
  await db.from('admin_audit_logs').insert({ actor_user_id: userId, action: 'refund.processed', target_type: 'refund_request', target_id: request.id, details: { paymentId: request.payment_id, providerRefundId: String(result.id) } })
  return json({ ok: true, status: 'refunded', providerRefundId: String(result.id) })
}, authClient))
