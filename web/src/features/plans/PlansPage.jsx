import { useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './plans.css'

const PLANS = [
  { key: 'gold_monthly', name: 'Gold', price: 'R$ 39,99', description: 'Acesso aos níveis e recursos Gold', features: ['Trilha de aprendizagem completa disponível no plano', 'Provas e certificados conforme regras do curso', 'Evolução do seu progresso'] },
  { key: 'platinum_monthly', name: 'Platinum', price: 'R$ 49,99', description: 'Tudo do Gold e recursos avançados', features: ['Todos os benefícios Gold', 'Projetos guiados e trilha de carreira', 'Recursos de correção avançada quando liberados'] },
]

export default function PlansPage() {
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')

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

  return (
    <section className="plans-page">
      <span className="plans-page__eyebrow">Planos Destrava</span>
      <h1>Escolha como quer evoluir</h1>
      <p className="plans-page__intro">Assinaturas mensais processadas com segurança pelo Mercado Pago.</p>
      <div className="plans-grid">
        {PLANS.map((plan) => (
          <article className="plans-card" key={plan.key}>
            <h2>{plan.name}</h2>
            <p>{plan.description}</p>
            <div className="plans-price">{plan.price}<span>/mês</span></div>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <button type="button" onClick={() => subscribe(plan.key)} disabled={Boolean(loading)}>
              {loading === plan.key ? 'Preparando checkout…' : `Assinar ${plan.name}`}
            </button>
          </article>
        ))}
      </div>
      {error && <p className="plans-error" role="alert">{error}</p>}
      <p className="plans-note">A assinatura só libera o plano após confirmação do Mercado Pago pelo servidor. Consulte os termos de cobrança e cancelamento antes de contratar.</p>
    </section>
  )
}
