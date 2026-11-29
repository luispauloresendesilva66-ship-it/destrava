import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './plans.css'

const PLANS = [
  { key: 'gold_monthly', name: 'Gold', price: 'R$ 39,99', description: 'Acesso aos conteúdos Gold já publicados', features: ['Conteúdos pagos já publicados', 'Provas e certificados conforme as regras do curso', 'Acompanhamento do progresso'] },
  { key: 'platinum_monthly', name: 'Platinum', price: 'R$ 49,99', description: 'Recursos avançados em desenvolvimento', features: ['Projetos guiados', 'Correção assistida por IA', 'Trilha de carreira'], unavailable: true },
]
const money = (value, currency = 'BRL') => new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(Number(value ?? 0))
const date = (value) => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(value)) : '—'

export default function PlansPage() {
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const [account, setAccount] = useState({ subscriptions: [], payments: [] })
  const [cancelling, setCancelling] = useState('')
  const [refundBusy, setRefundBusy] = useState('')

  const loadAccount = useCallback(async () => {
    const { data, error: invokeError } = await supabase.functions.invoke('billing-account')
    if (!invokeError && data) setAccount(data)
  }, [])
  useEffect(() => { loadAccount() }, [loadAccount])

  async function subscribe(productKey) {
    setLoading(productKey)
    setError('')
    const { data, error: invokeError } = await supabase.functions.invoke('billing-checkout', { body: { productKey } })
    if (invokeError || !data?.checkoutUrl) {
      setError(data?.error ?? 'Não foi possível iniciar o pagamento. Tente novamente.')
      setLoading('')
      return
    }
    window.location.assign(data.checkoutUrl)
  }

  async function cancelSubscription(subscriptionId) {
    if (!window.confirm('Deseja cancelar a renovação desta assinatura?')) return
    setCancelling(subscriptionId)
    setError('')
    const { data, error: cancelError } = await supabase.functions.invoke('billing-cancel', { body: { subscriptionId } })
    if (cancelError || !data?.ok) setError(data?.error ?? 'Não foi possível cancelar a assinatura.')
    await loadAccount()
    setCancelling('')
  }

  async function requestRefund(paymentId) {
    const reason = window.prompt('Explique o motivo da solicitação de reembolso (mínimo 5 caracteres):')
    if (reason === null) return
    setRefundBusy(paymentId)
    setError('')
    const { data, error: refundError } = await supabase.functions.invoke('refund-request', { body: { paymentId, reason } })
    if (refundError || !data?.ok) setError(data?.error ?? 'Não foi possível registrar a solicitação.')
    else setError('Solicitação registrada. A equipe analisará o pedido.')
    await loadAccount()
    setRefundBusy('')
  }

  const current = account.subscriptions.find((item) => ['pending', 'authorized', 'past_due', 'cancelled'].includes(item.status))

  return (
    <section className="plans-page">
      <span className="plans-page__eyebrow">Planos Destrava</span>
      <h1>Escolha como quer evoluir</h1>
      <p className="plans-page__intro">Assinatura mensal Gold. Platinum ficará disponível quando os recursos correspondentes estiverem prontos.</p>
      {current && <section className="plans-account">
        <h2>Sua assinatura</h2>
        <p>Plano {current.plan.toUpperCase()} · Status: {current.status}</p>
        {current.current_period_end && <p>Acesso previsto até: {date(current.current_period_end)}</p>}
        {['authorized', 'pending', 'past_due'].includes(current.status) && <button type="button" onClick={() => cancelSubscription(current.id)} disabled={Boolean(cancelling)}>{cancelling === current.id ? 'Cancelando…' : 'Cancelar renovação'}</button>}
      </section>}
      <div className="plans-grid">
        {PLANS.map((plan) => (
          <article className="plans-card" key={plan.key}>
            <h2>{plan.name}</h2><p>{plan.description}</p>
            <div className="plans-price">{plan.price}<span>/mês</span></div>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <button type="button" onClick={() => subscribe(plan.key)} disabled={Boolean(loading) || plan.unavailable}>
              {plan.unavailable ? 'Em desenvolvimento' : loading === plan.key ? 'Preparando checkout…' : `Assinar ${plan.name}`}
            </button>
          </article>
        ))}
      </div>
      {account.payments.length > 0 && <section className="plans-account">
        <h2>Histórico de pagamentos</h2>
        <ul>{account.payments.map((payment) => (
          <li key={payment.id}>
            {date(payment.created_at)} · {payment.payment_type} · {payment.status} · {money(payment.amount, payment.currency)}
            {payment.status === 'approved' && payment.payment_type !== 'subscription' && <button type="button" disabled={Boolean(refundBusy)} onClick={() => requestRefund(payment.id)}>{refundBusy === payment.id ? 'Enviando…' : 'Solicitar reembolso'}</button>}
          </li>
        ))}</ul>
      </section>}
      {error && <p className="plans-error" role="status">{error}</p>}
      <p className="plans-note">O plano só é liberado após confirmação do Mercado Pago pelo servidor. Solicitações de reembolso passam por análise; consulte os termos de cobrança e cancelamento.</p>
    </section>
  )
}
