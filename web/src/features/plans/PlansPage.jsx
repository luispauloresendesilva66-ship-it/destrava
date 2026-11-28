import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './plans.css'
const PLANS = [
 { key:'gold_monthly',name:'Gold',price:'R$ 39,99',description:'Acesso aos conteúdos Gold já publicados',features:['Conteúdos pagos já publicados','Provas e certificados conforme as regras do curso','Acompanhamento do progresso'] },
 { key:'platinum_monthly',name:'Platinum',price:'R$ 49,99',description:'Recursos avançados em desenvolvimento',features:['Projetos guiados','Correção assistida por IA','Trilha de carreira'],unavailable:true },
]
const money=(v,c='BRL')=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:c}).format(Number(v??0))
const date=(v)=>v?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(v)):'—'
export default function PlansPage(){
 const [loading,setLoading]=useState('')
 const [error,setError]=useState('')
 const [account,setAccount]=useState({subscriptions:[],payments:[]})
 const [cancelling,setCancelling]=useState('')
 const loadAccount=useCallback(async()=>{const {data,error:err}=await supabase.functions.invoke('billing-account');if(!err&&data)setAccount(data)},[])
 useEffect(()=>{loadAccount()},[loadAccount])
 async function subscribe(productKey){
  setLoading(productKey);setError('')
  const {data,error:err}=await supabase.functions.invoke('billing-checkout',{body:{productKey}})
  if(err||!data?.checkoutUrl){setError(data?.error??'Não foi possível iniciar o pagamento. Tente novamente.');setLoading('');return}
  window.location.assign(data.checkoutUrl)
 }
 async function cancelSubscription(subscriptionId){
  if(!window.confirm('Deseja cancelar a renovação desta assinatura?'))return
  setCancelling(subscriptionId);setError('')
  const {data,error:err}=await supabase.functions.invoke('billing-cancel',{body:{subscriptionId}})
  if(err||!data?.ok)setError(data?.error??'Não foi possível cancelar a assinatura.')
  await loadAccount();setCancelling('')
 }
 const current=account.subscriptions.find(x=>['pending','authorized','past_due','cancelled'].includes(x.status))
 return <section className="plans-page">
  <span className="plans-page__eyebrow">Planos Destrava</span><h1>Escolha como quer evoluir</h1>
  <p className="plans-page__intro">Assinatura mensal Gold. Platinum ficará disponível quando os recursos correspondentes estiverem prontos.</p>
  {current&&<section className="plans-account"><h2>Sua assinatura</h2><p>Plano {current.plan.toUpperCase()} · Status: {current.status}</p>{current.current_period_end&&<p>Acesso previsto até: {date(current.current_period_end)}</p>}{['authorized','pending','past_due'].includes(current.status)&&<button type="button" onClick={()=>cancelSubscription(current.id)} disabled={Boolean(cancelling)}>{cancelling===current.id?'Cancelando…':'Cancelar renovação'}</button>}</section>}
  <div className="plans-grid">{PLANS.map(plan=><article className="plans-card" key={plan.key}><h2>{plan.name}</h2><p>{plan.description}</p><div className="plans-price">{plan.price}<span>/mês</span></div><ul>{plan.features.map(f=><li key={f}>{f}</li>)}</ul><button type="button" onClick={()=>subscribe(plan.key)} disabled={Boolean(loading)||plan.unavailable}>{plan.unavailable?'Em desenvolvimento':loading===plan.key?'Preparando checkout…':`Assinar ${plan.name}`}</button></article>)}</div>
  {account.payments.length>0&&<section className="plans-account"><h2>Histórico de pagamentos</h2><ul>{account.payments.map(p=><li key={p.id}>{date(p.created_at)} · {p.payment_type} · {p.status} · {money(p.amount,p.currency)}</li>)}</ul></section>}
  {error&&<p className="plans-error" role="alert">{error}</p>}
  <p className="plans-note">O plano só é liberado após confirmação do Mercado Pago pelo servidor. Consulte os termos de cobrança, cancelamento e reembolso antes de contratar.</p>
 </section>
}
