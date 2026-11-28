# Handoff para Claude — Destrava Fase 2

Data: 28/11/2026
Repositório: `luispauloresendesilva66-ship-it/destrava`
Branch de trabalho: `fase-2-comercial-admin`
PR: https://github.com/luispauloresendesilva66-ship-it/destrava/pull/1
Branch base do PR: `recuperacao`

## Instrução principal
Continue o trabalho nesta branch. Não faça merge, deploy nem altere `main`, `recuperacao` ou produção sem revisar e pedir confirmação operacional ao proprietário. A branch contém uma implementação parcial criada para ser revisada e completada; não assuma que o checkout está pronto para produção.

## O que já foi adicionado
- `supabase/migrations/0004_billing_admin.sql`: tabelas para subscriptions, payments, payment_webhook_events, refund_requests e admin_audit_logs, RLS e privilégios service-role.
- `supabase/migrations/0005_admin_atomic_plan_change.sql`: RPC administrativa para mudar plano e registrar auditoria na mesma transação.
- `supabase/migrations/0006_subscription_expiry.sql`: rotina pg_cron para expirar plano após período pago ou três dias de inadimplência.
- `supabase/functions/_shared/domain/billing-catalog.js`: catálogo server-side; Gold mensal ativo; Platinum, certificado e combo indisponíveis.
- `supabase/functions/_shared/domain/mercado-pago-webhook.js`: validação HMAC-SHA256 de x-signature.
- `supabase/functions/billing-checkout/index.ts`: cria assinatura recorrente via preapproval do Mercado Pago.
- `supabase/functions/mercado-pago-webhook/index.ts`: valida assinatura, busca recurso no Mercado Pago, persiste eventos idempotentes e tenta reprocessar falhas.
- `supabase/functions/billing-account/index.ts`: consulta assinatura/histórico do usuário autenticado.
- `supabase/functions/billing-cancel/index.ts`: cancela assinatura no provedor, preservando período de acesso registrado.
- `supabase/functions/refund-request/index.ts` e `admin-refund-queue/index.ts`: solicitação do aluno e fila protegida de análise no admin; reembolso real ainda não automatizado.
- `supabase/functions/admin-overview/index.ts` e `admin-set-plan/index.ts`: overview e alteração manual de plano com autorização no servidor.
- UI inicial em `web/src/features/admin` e `web/src/features/plans`; rotas /admin e /planos.
- CI em `.github/workflows/ci.yml`.
- `docs/FASE-2-3-PLANO.md`: status detalhado.

## Atenção: revisão obrigatória antes de continuar
1. Ler integralmente as duas migrações. Verificar grants, RLS, função `admin_set_profile_plan`, nomes de sequences e compatibilidade Supabase.
2. Verificar que o helper `mercado-pago-webhook.js` segue exatamente a versão atual do manifesto de assinatura oficial. Confirmar uso do parâmetro `data.id`, header `x-request-id`, `x-signature` e o formato do tópico.
3. Rever o ciclo de vida das assinaturas: notificações podem chegar fora de ordem; evento repetido; falha/retry; cancelamento; pagamento recusado; chargeback; renovação; expiração de acesso. Não permitir que notificação atrasada reative plano cancelado sem regra explícita.
4. A função de webhook atualmente mapeia preapproval e payment, mas ainda não trata de forma completa inadimplência, reembolso, chargeback nem expiração automática. Projetar sincronização transacional/atômica e testes de integração.
5. Revisar se o preço/currency do recurso retornado é suficiente para validar o plano e a conta correta.
6. Rever política de cancelamento: `billing-cancel` solicita status cancelled ao provedor e guarda o período; ainda não há rotina agendada para revogar o plano quando o período acabar.
7. A rotina pg_cron da migração 0006 precisa ser testada na instância Supabase alvo; confirmar se extensão pg_cron está disponível e se o job foi criado uma única vez.
8. A UI Platinum é propositalmente não contratável. Não ativar até que projetos guiados, IA e carreira existam e tenham testes.
9. Checkout avulso de certificado/combo ainda não está implementado. Solicitação de reembolso, fila admin e reembolso total de pagamentos avulsos estão no código; reembolso de assinatura é deliberadamente encaminhado para análise manual.
9. Admin UI ainda é inicial. Conferir se rotas e navegação correspondem às permissões; implementar pesquisa/gestão de alunos e aprovação/processamento de reembolso apenas após política e endpoints seguros.
10. Conferir a última execução do GitHub Actions para o HEAD atual, não confiar apenas em workflows de commits anteriores. Rodar testes, lint e build; corrigir falhas antes de marcar como pronto.

## Bloqueios do proprietário
- Secrets Supabase: `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `APP_BASE_URL`; nunca pedir para colar no chat ou commit.
- Aplicar migrações e publicar Edge Functions apenas em ambiente de teste primeiro.
- Homologar com credenciais de teste Mercado Pago.
- O usuário não tem acesso ao painel Cloudflare neste momento; não depender de Cloudflare para desenvolver, e não prometer publicação.
- Não mexer na versão do site que está no ar.

## Objetivo final
Entregar um PR revisado, com testes unitários e integração, migrações seguras, documentação operacional e lista curta das ações manuais restantes. Somente então o proprietário enviará o pacote ao Claude para revisão final/homologação, sem duplicar funcionalidades.
