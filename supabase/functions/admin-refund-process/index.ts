import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile } from '../_shared/domain/admin.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const token = env('MERCADOPAGO_ACCESS_TOKEN')
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')

  const body = await req.json().catch(() => null)
  const requestId = typeof body?.requestId === 'string' ? body.requestId : ''
  const action = body?.action
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 1000) : ''
  if (!UUID.test(requestId) || !['approve', 'reject'].includes(action)) throw new HttpError(400, 'Ação inválida.')

  // Rejecting a request is a local administrative action and needs no provider token.
  // For approvals, validate configuration before claiming the row so it cannot remain
  // in "processing" merely because the secret is missing.
  if (action === 'approve' && !token) {
    throw new HttpError(503, 'Reembolsos ainda não estão configurados.')
  }

  const { data: claim, error: claimError } = await db.rpc('claim_refund_request', {
    p_request_id: requestId,
    p_actor_id: userId,
    p_action: action,
    p_note: note,
  })
  if (claimError) {
    const message = claimError.message ?? ''
    if (message.includes('Acesso restrito')) throw new HttpError(403, 'Acesso restrito à administração.')
    if (message.includes('não encontrada')) throw new HttpError(404, 'Solicitação não encontrada.')
    if (message.includes('assinatura')) throw new HttpError(409, message)
    if (message.includes('elegível')) throw new HttpError(409, message)
    throw new HttpError(500, 'Não foi possível reservar a solicitação de reembolso.')
  }
  if (!claim?.claimed) throw new HttpError(409, 'Esta solicitação já está sendo processada ou foi analisada.')
  if (action === 'reject') return json({ ok: true, status: 'rejected' })

  const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(claim.provider_payment_id)}/refunds`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': requestId },
    body: JSON.stringify({}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.id) {
    const reason = result?.message ?? 'Falha no provedor.'
    await db.rpc('fail_refund_request', { p_request_id: requestId, p_actor_id: userId, p_reason: reason })
    console.error('Mercado Pago refund failed', response.status, result?.message)
    throw new HttpError(502, 'O Mercado Pago não confirmou o reembolso. A solicitação poderá ser reconciliada.')
  }

  const { data: finalized, error: finalizeError } = await db.rpc('finalize_refund_request', {
    p_request_id: requestId,
    p_actor_id: userId,
    p_provider_refund_id: String(result.id),
    p_note: note,
  })
  if (finalizeError || !finalized?.ok) {
    console.error('Refund provider confirmed but local finalization failed', finalizeError?.message)
    throw new HttpError(500, 'O provedor confirmou o reembolso, mas a atualização local precisa de reconciliação. Reexecute a mesma solicitação após alguns minutos.')
  }
  return json(finalized)
}, authClient))
