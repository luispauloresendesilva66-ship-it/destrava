// Creates a Mercado Pago recurring subscription. Product and amount are server-owned.
import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { getCatalogItem } from '../_shared/domain/billing-catalog.js'

const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const token = env('MERCADOPAGO_ACCESS_TOKEN')
  const baseUrl = env('APP_BASE_URL')
  if (!token || !baseUrl) throw new HttpError(503, 'Pagamentos ainda não estão configurados.')
  const body = await req.json().catch(() => null)
  const productKey = body?.productKey
  const item = getCatalogItem(productKey)
  if (!item || item.billingMode !== 'recurring' || item.available === false) {
    throw new HttpError(400, 'Plano inválido ou modalidade ainda indisponível.')
  }

  const { data: profile, error: profileError } = await db.from('profiles').select('plan').eq('id', userId).maybeSingle()
  if (profileError || !profile) throw new HttpError(500, 'Não foi possível carregar seu perfil.')
  if (profile.plan === item.plan) throw new HttpError(409, 'Você já possui este plano.')
  if (profile.plan === 'platinum' && item.plan === 'gold') throw new HttpError(409, 'Seu plano atual já inclui esses benefícios.')

  const { data: authData, error: userError } = await db.auth.admin.getUserById(userId)
  const email = authData?.user?.email
  if (userError || !email) throw new HttpError(400, 'Sua conta precisa ter um e-mail válido para assinar.')

  const { data: existing, error: existingError } = await db.from('subscriptions')
    .select('id, plan, status')
    .eq('user_id', userId)
    .in('status', ['pending', 'authorized', 'past_due'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (existingError) throw new HttpError(500, 'Não foi possível verificar sua assinatura atual.')
  if (existing?.status === 'pending') throw new HttpError(409, 'Você já tem uma assinatura em processamento. Aguarde a confirmação ou fale com o suporte.')
  if (existing?.status === 'authorized' || existing?.status === 'past_due') {
    throw new HttpError(409, 'Você já possui uma assinatura ativa. Para trocar de plano, solicite ajuda ao suporte.')
  }

  const { data: intent, error: intentError } = await db.rpc('create_checkout_intent', {
    p_user_id: userId,
    p_plan: item.plan,
    p_amount: item.amount,
    p_currency: item.currency,
  })
  if (intentError) throw new HttpError(500, 'Não foi possível iniciar sua assinatura.')
  if (!intent?.created) throw new HttpError(409, 'Você já possui uma assinatura em andamento ou um período pago ativo. Consulte sua conta de cobrança.')
  const row = { id: intent.subscription_id }

  const callback = new URL('/planos', baseUrl).toString()
  const notification = `${env('SUPABASE_URL')}/functions/v1/mercado-pago-webhook`
  const response = await fetch('https://api.mercadopago.com/preapproval', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reason: `Destrava ${item.plan === 'gold' ? 'Gold' : 'Platinum'}`,
      external_reference: row.id,
      payer_email: email,
      back_url: callback,
      notification_url: notification,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: item.amount,
        currency_id: item.currency,
      },
    }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.id || !result?.init_point) {
    await db.from('subscriptions').update({
      status: 'expired',
      metadata: { checkout_error: result?.message ?? 'Mercado Pago indisponível', checkout_failed_at: new Date().toISOString() },
    }).eq('id', row.id)
    console.error('Mercado Pago subscription creation failed', response.status, result?.message)
    throw new HttpError(502, 'O Mercado Pago não conseguiu iniciar a assinatura. Tente novamente mais tarde.')
  }

  const { error: updateError } = await db.from('subscriptions').update({
    provider_subscription_id: String(result.id),
    metadata: { init_point: result.init_point, sandbox_init_point: result.sandbox_init_point ?? null },
  }).eq('id', row.id)
  if (updateError) throw new HttpError(500, 'Assinatura criada, mas não foi possível salvar a referência. Entre em contato com o suporte.')
  return json({ checkoutUrl: result.init_point })
}, authClient))
