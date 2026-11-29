import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const body = await req.json().catch(() => null)
  const paymentId = typeof body?.paymentId === 'string' ? body.paymentId : ''
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  if (!UUID.test(paymentId)) throw new HttpError(400, 'Pagamento inválido.')
  if (reason.length < 5 || reason.length > 2000) throw new HttpError(400, 'Informe um motivo entre 5 e 2.000 caracteres.')
  const { data: payment, error } = await db.from('payments').select('id, status, payment_type').eq('id', paymentId).eq('user_id', userId).maybeSingle()
  if (error) throw new HttpError(500, 'Não foi possível consultar o pagamento.')
  if (!payment) throw new HttpError(404, 'Pagamento não encontrado.')
  if (payment.status !== 'approved') throw new HttpError(409, 'Somente pagamentos aprovados podem receber solicitação de reembolso.')
  if (payment.payment_type === 'subscription') throw new HttpError(409, 'Reembolso de assinatura precisa de análise manual do suporte.')
  const { data: existing, error: existingError } = await db.from('refund_requests').select('id').eq('payment_id', paymentId).in('status', ['requested', 'approved', 'processing', 'refunded']).limit(1).maybeSingle()
  if (existingError) throw new HttpError(500, 'Não foi possível verificar solicitações anteriores.')
  if (existing) throw new HttpError(409, 'Já existe uma solicitação de reembolso para este pagamento.')
  const { data: request, error: insertError } = await db.from('refund_requests').insert({ user_id: userId, payment_id: paymentId, reason }).select('id, status, requested_at').single()
  if (insertError?.code === '23505') throw new HttpError(409, 'Já existe uma solicitação de reembolso para este pagamento.')
  if (insertError || !request) throw new HttpError(500, 'Não foi possível registrar sua solicitação.')
  return json({ ok: true, request })
}, authClient))
