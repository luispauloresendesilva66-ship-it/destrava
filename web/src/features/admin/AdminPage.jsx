import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './admin.css'
const money=(amount,currency='BRL')=>new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format(Number(amount??0))
const date=(value)=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'—'
export default function AdminPage(){
 const [data,setData]=useState(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [actionId,setActionId]=useState('')
 const load=useCallback(async()=>{
  setLoading(true);setError('')
  const {data:result,error:invokeError}=await supabase.functions.invoke('admin-overview')
  if(invokeError){setError('Não foi possível carregar a administração. Confirme se a função admin-overview foi publicada e se sua conta tem papel de administrador.');setData(null)}
  else setData(result)
  setLoading(false)
 },[])
 useEffect(()=>{load()},[load])
 async function reviewRefund(requestId,action){
  const verb=action==='approve'?'processar o reembolso no Mercado Pago':'rejeitar a solicitação'
  if(!window.confirm(`Confirma ${verb}?`))return
  const note=window.prompt('Observação administrativa (opcional):')??''
  setActionId(requestId);setError('')
  const {data:result,error:invokeError}=await supabase.functions.invoke('admin-refund-process',{body:{requestId,action,note}})
  if(invokeError||!result?.ok)setError(result?.error??'Não foi possível concluir a análise do reembolso.')
  await load();setActionId('')
 }
 return <section className="admin-page">
  <span className="admin-page__eyebrow">Destrava • Gestão</span><h1>Painel administrativo</h1>
  <p className="admin-page__intro">Indicadores da plataforma e acompanhamento financeiro.</p>
  <div className="admin-toolbar"><span className="admin-status">{loading?'Atualizando dados…':'Dados consultados em tempo real'}</span><button type="button" onClick={load} disabled={loading}>Atualizar</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}
  {data&&<>
   <div className="admin-metrics">
    <article className="admin-metric"><span>Alunos cadastrados</span><strong>{data.metrics.totalStudents}</strong></article>
    <article className="admin-metric"><span>Alunos em planos pagos</span><strong>{data.metrics.paidStudents}</strong></article>
    <article className="admin-metric"><span>Assinaturas ativas / em atraso</span><strong>{data.metrics.activeSubscriptions}</strong></article>
    <article className="admin-metric"><span>Reembolsos pendentes</span><strong>{data.metrics.pendingRefunds}</strong></article>
   </div>
   <section className="admin-panel"><h2>Pagamentos recentes</h2><div className="admin-table-wrap"><table className="admin-table">
    <thead><tr><th>Data</th><th>Aluno (ID)</th><th>Tipo</th><th>Status</th><th>Valor</th></tr></thead>
    <tbody>{data.recentPayments.length?data.recentPayments.map(p=><tr key={p.id}><td>{date(p.created_at)}</td><td>{p.user_id.slice(0,8)}…</td><td>{p.payment_type}</td><td>{p.status}</td><td>{money(p.amount,p.currency)}</td></tr>):<tr><td colSpan="5" className="admin-empty">Nenhum pagamento registrado ainda.</td></tr>}</tbody>
   </table></div></section>
   <section className="admin-panel"><h2>Solicitações de reembolso</h2>
    {data.refundQueue?.length?<div className="admin-table-wrap"><table className="admin-table">
     <thead><tr><th>Data</th><th>Aluno</th><th>Pagamento</th><th>Status</th><th>Motivo</th><th>Ações</th></tr></thead>
     <tbody>{data.refundQueue.map(item=><tr key={item.id}><td>{date(item.requested_at)}</td><td>{item.user_id.slice(0,8)}…</td><td>{item.payment_id.slice(0,8)}…</td><td>{item.status}</td><td>{item.reason}</td><td><button type="button" disabled={Boolean(actionId)} onClick={()=>reviewRefund(item.id,'approve')}>{actionId===item.id?'Processando…':'Reembolsar'}</button> <button type="button" disabled={Boolean(actionId)} onClick={()=>reviewRefund(item.id,'reject')}>Rejeitar</button></td></tr>)}</tbody>
    </table></div>:<p className="admin-empty">Nenhuma solicitação pendente.</p>}
   </section>
   <section className="admin-panel"><h2>Histórico administrativo</h2>
    {data.recentAudit?.length?<div className="admin-table-wrap"><table className="admin-table">
     <thead><tr><th>Data</th><th>Ação</th><th>Alvo</th><th>Responsável (ID)</th><th>Detalhes</th></tr></thead>
     <tbody>{data.recentAudit.map(item=><tr key={item.id}><td>{date(item.created_at)}</td><td>{item.action}</td><td>{item.target_type} {item.target_id?item.target_id.slice(0,8)+'…':''}</td><td>{item.actor_user_id?item.actor_user_id.slice(0,8)+'…':'Sistema'}</td><td>{JSON.stringify(item.details??{})}</td></tr>)}</tbody>
    </table></div>:<p className="admin-empty">Nenhuma ação administrativa registrada.</p>}
   </section>
  </>}
 </section>
}
