import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './admin.css'

const money = (amount, currency = 'BRL') => new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(Number(amount ?? 0))
const date = (value) => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—'

export default function AdminPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionId, setActionId] = useState('')
  const [students, setStudents] = useState([])
  const [studentSearch, setStudentSearch] = useState('')
  const [studentPage, setStudentPage] = useState(0)
  const [studentTotal, setStudentTotal] = useState(0)
  const [studentLoading, setStudentLoading] = useState(false)
  const [studentError, setStudentError] = useState('')
  const [studentPlans, setStudentPlans] = useState({})

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const { data: result, error: invokeError } = await supabase.functions.invoke('admin-overview')
    if (invokeError) {
      setError('Não foi possível carregar a administração. Confirme se a função admin-overview foi publicada e se sua conta tem papel de administrador.')
      setData(null)
    } else setData(result)
    setLoading(false)
  }, [])

  const loadStudents = useCallback(async (page = 0, search = '') => {
    setStudentLoading(true)
    setStudentError('')
    const { data: result, error: invokeError } = await supabase.functions.invoke('admin-students', {
      body: { page, search },
    })
    if (invokeError) {
      setStudentError('Não foi possível carregar os alunos. Confirme se a função admin-students foi publicada.')
      setStudents([])
      setStudentTotal(0)
    } else {
      setStudents(result?.students ?? [])
      setStudentTotal(result?.total ?? 0)
      setStudentPage(result?.page ?? page)
    }
    setStudentLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { loadStudents(0, '') }, [loadStudents])

  async function reviewRefund(requestId, action) {
    const verb = action === 'approve' ? 'processar o reembolso no Mercado Pago' : 'rejeitar a solicitação'
    if (!window.confirm(`Confirma ${verb}?`)) return
    const note = window.prompt('Observação administrativa (opcional):') ?? ''
    setActionId(requestId)
    setError('')
    const { data: result, error: invokeError } = await supabase.functions.invoke('admin-refund-process', {
      body: { requestId, action, note },
    })
    if (invokeError || !result?.ok) setError(result?.error ?? 'Não foi possível concluir a análise do reembolso.')
    await load()
    setActionId('')
  }

  async function saveStudentPlan(student) {
    const plan = studentPlans[student.id] ?? student.plan
    if (plan === student.plan) return
    if (!window.confirm(`Confirma alterar o plano de ${student.full_name || student.id.slice(0, 8)} para ${plan.toUpperCase()}?`)) return
    setActionId(student.id)
    setStudentError('')
    const { data: result, error: invokeError } = await supabase.functions.invoke('admin-set-plan', {
      body: { userId: student.id, plan },
    })
    if (invokeError || !result?.ok) {
      setStudentError(result?.error ?? 'Não foi possível atualizar o plano do aluno.')
    } else {
      setStudentPlans((current) => ({ ...current, [student.id]: plan }))
      await load()
    }
    await loadStudents(studentPage, studentSearch)
    setActionId('')
  }

  const pageCount = Math.max(1, Math.ceil(studentTotal / 20))

  return <section className="admin-page">
    <span className="admin-page__eyebrow">Destrava • Gestão</span>
    <h1>Painel administrativo</h1>
    <p className="admin-page__intro">Indicadores da plataforma e acompanhamento financeiro.</p>
    <div className="admin-toolbar">
      <span className="admin-status">{loading ? 'Atualizando dados…' : 'Dados consultados em tempo real'}</span>
      <button type="button" onClick={load} disabled={loading}>Atualizar</button>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {data && <>
      <div className="admin-metrics">
        <article className="admin-metric"><span>Alunos cadastrados</span><strong>{data.metrics.totalStudents}</strong></article>
        <article className="admin-metric"><span>Alunos em planos pagos</span><strong>{data.metrics.paidStudents}</strong></article>
        <article className="admin-metric"><span>Assinaturas ativas / em atraso</span><strong>{data.metrics.activeSubscriptions}</strong></article>
        <article className="admin-metric"><span>Reembolsos pendentes</span><strong>{data.metrics.pendingRefunds}</strong></article>
      </div>

      <section className="admin-panel">
        <h2>Alunos</h2>
        <form className="admin-toolbar" onSubmit={(event) => { event.preventDefault(); loadStudents(0, studentSearch) }}>
          <input aria-label="Buscar aluno por nome ou ID" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Buscar por nome ou ID" maxLength={80} />
          <button type="submit" disabled={studentLoading}>Buscar</button>
        </form>
        {studentError && <p className="admin-error" role="alert">{studentError}</p>}
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Aluno</th><th>ID</th><th>Perfil</th><th>Plano</th><th>Cadastrado em</th><th>Ação</th></tr></thead>
            <tbody>{students.length ? students.map((student) => (
              <tr key={student.id}>
                <td>{student.full_name || 'Sem nome informado'}</td>
                <td>{student.id.slice(0, 8)}…</td>
                <td>{student.role}</td>
                <td>
                  <select aria-label={`Plano de ${student.full_name || student.id}`} value={studentPlans[student.id] ?? student.plan} onChange={(event) => setStudentPlans((current) => ({ ...current, [student.id]: event.target.value }))}>
                    <option value="free">Grátis</option><option value="gold">Gold</option><option value="platinum" disabled>Platinum (em preparação)</option>
                  </select>
                </td>
                <td>{date(student.created_at)}</td>
                <td><button type="button" disabled={Boolean(actionId) || (studentPlans[student.id] ?? student.plan) === student.plan} onClick={() => saveStudentPlan(student)}>{actionId === student.id ? 'Salvando…' : 'Salvar plano'}</button></td>
              </tr>
            )) : <tr><td colSpan="6" className="admin-empty">{studentLoading ? 'Carregando alunos…' : 'Nenhum aluno encontrado.'}</td></tr>}</tbody>
          </table>
        </div>
        <div className="admin-toolbar">
          <span className="admin-status">{studentTotal} aluno(s) • página {studentPage + 1} de {pageCount}</span>
          <div>
            <button type="button" disabled={studentLoading || studentPage <= 0} onClick={() => loadStudents(studentPage - 1, studentSearch)}>Anterior</button>
            <button type="button" disabled={studentLoading || studentPage + 1 >= pageCount} onClick={() => loadStudents(studentPage + 1, studentSearch)}>Próxima</button>
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <h2>Pagamentos recentes</h2>
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Data</th><th>Aluno (ID)</th><th>Tipo</th><th>Status</th><th>Valor</th></tr></thead>
          <tbody>{data.recentPayments.length ? data.recentPayments.map((p) => <tr key={p.id}><td>{date(p.created_at)}</td><td>{p.user_id.slice(0, 8)}…</td><td>{p.payment_type}</td><td>{p.status}</td><td>{money(p.amount, p.currency)}</td></tr>) : <tr><td colSpan="5" className="admin-empty">Nenhum pagamento registrado ainda.</td></tr>}</tbody>
        </table></div>
      </section>

      <section className="admin-panel">
        <h2>Assinaturas recentes</h2>
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Data</th><th>Aluno (ID)</th><th>Plano</th><th>Status</th><th>Valor</th><th>Acesso até</th></tr></thead>
          <tbody>{data.recentSubscriptions?.length ? data.recentSubscriptions.map((subscription) => <tr key={subscription.id}><td>{date(subscription.created_at)}</td><td>{subscription.user_id.slice(0, 8)}…</td><td>{subscription.plan}</td><td>{subscription.status}</td><td>{money(subscription.amount, subscription.currency)}</td><td>{date(subscription.current_period_end)}</td></tr>) : <tr><td colSpan="6" className="admin-empty">Nenhuma assinatura registrada ainda.</td></tr>}</tbody>
        </table></div>
      </section>

      <section className="admin-panel">
        <h2>Solicitações de reembolso</h2>
        {data.refundQueue?.length ? <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Data</th><th>Aluno</th><th>Pagamento</th><th>Status</th><th>Motivo</th><th>Ações</th></tr></thead>
          <tbody>{data.refundQueue.map((item) => <tr key={item.id}><td>{date(item.requested_at)}</td><td>{item.user_id.slice(0, 8)}…</td><td>{item.payment_id.slice(0, 8)}…</td><td>{item.status}</td><td>{item.reason}</td><td><button type="button" disabled={Boolean(actionId)} onClick={() => reviewRefund(item.id, 'approve')}>{actionId === item.id ? 'Processando…' : 'Reembolsar'}</button> <button type="button" disabled={Boolean(actionId)} onClick={() => reviewRefund(item.id, 'reject')}>Rejeitar</button></td></tr>)}</tbody>
        </table></div> : <p className="admin-empty">Nenhuma solicitação pendente.</p>}
      </section>

      <section className="admin-panel">
        <h2>Histórico administrativo</h2>
        {data.recentAudit?.length ? <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Data</th><th>Ação</th><th>Alvo</th><th>Responsável (ID)</th><th>Detalhes</th></tr></thead>
          <tbody>{data.recentAudit.map((item) => <tr key={item.id}><td>{date(item.created_at)}</td><td>{item.action}</td><td>{item.target_type} {item.target_id ? item.target_id.slice(0, 8) + '…' : ''}</td><td>{item.actor_user_id ? item.actor_user_id.slice(0, 8) + '…' : 'Sistema'}</td><td>{JSON.stringify(item.details ?? {})}</td></tr>)}</tbody>
        </table></div> : <p className="admin-empty">Nenhuma ação administrativa registrada.</p>}
      </section>
    </>}
  </section>
}
