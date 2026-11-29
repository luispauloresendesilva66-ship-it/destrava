# Handoff para Claude — Destrava Fase 2

Data: 28/11/2026
Repositório: `luispauloresendesilva66-ship-it/destrava`
Branch de trabalho: `fase-2-comercial-admin`
PR: https://github.com/luispauloresendesilva66-ship-it/destrava/pull/1
Branch base do PR: `recuperacao`

## Estado confirmado
- HEAD atualizado nesta revisão: o commit mais recente deve ser consultado na branch `fase-2-comercial-admin`; esta documentação acompanha a configuração de funções e o type-check.
- A branch de trabalho está 28 commits à frente de `recuperacao`, sem commits atrás, e o PR continua aberto em modo draft.
- No HEAD anterior, GitHub Actions concluiu testes de domínio, lint e build com sucesso.
- O preview automático do Cloudflare reportou falha de build para o commit `2ba49e9`. O log está no painel Cloudflare; não foi possível inspecionar o motivo neste ambiente. CI verde não significa preview/deploy Cloudflare funcional.
- Não foi feito merge, deploy, alteração da `main` nem alteração no Supabase de produção.

## O que existe no código
- Migrations `0004_billing_admin.sql`, `0005_admin_atomic_plan_change.sql`, `0006_subscription_expiry.sql`.
- Tabelas de assinaturas, pagamentos, eventos de webhook, solicitações de reembolso e auditoria, com RLS e acesso privilegiado via Edge Functions.
- RPC `admin_set_profile_plan` para mudança manual de plano e auditoria na mesma transação.
- Edge Functions: `billing-checkout`, `billing-account`, `billing-cancel`, `mercado-pago-webhook`, `refund-request`, `admin-overview`, `admin-refund-queue`, `admin-refund-process`, `admin-set-plan`.
- Checkout recorrente Gold (R$ 39,99/mês) pelo Mercado Pago. Platinum, certificado avulso e combo continuam indisponíveis.
- Interface inicial de planos e painel administrativo.
- Reembolso de pagamentos avulsos é enviado ao Mercado Pago pelo endpoint administrativo; reembolso de assinatura é deliberadamente bloqueado e encaminhado para análise manual.
- Rotina pg_cron proposta para expirar acesso no fim do período pago ou após três dias de inadimplência.

## Correções recentes
- Configuração explícita no `supabase/config.toml` para todas as Edge Functions da Fase 2; o webhook Mercado Pago está com `verify_jwt = false` para permitir chamadas externas, mantendo a validação HMAC obrigatória no próprio handler. Endpoints autenticados mantêm `verify_jwt = true`.
- CI ampliada para executar `deno check` nas Edge Functions, além de testes de domínio, lint e build.
- Webhook de preapproval não pode reativar assinatura local cancelada/expirada nem uma assinatura com cancelamento agendado, mesmo que chegue evento atrasado de `authorized`.
- Quando o provedor omite `next_payment_date` no cancelamento, o período final previamente salvo é preservado.
- Testes unitários cobrem a resolução de status contra eventos atrasados.
- Índice único parcial está sendo adicionado para impedir duas solicitações ativas de reembolso para o mesmo pagamento.
- Retorno do checkout usa a rota existente `/planos`; não apontar para uma rota sem componente.

## Revisões e homologações ainda obrigatórias
1. Inspecionar integralmente as migrations e validar compatibilidade no Supabase de teste. Confirmar a extensão `pg_cron`, o schema `cron`, a permissão para criar o job e a execução agendada.
2. Verificar o schema real de `profiles` e todas as relações/FKs usadas pelas Edge Functions.
3. Homologar com credenciais de teste Mercado Pago: criar assinatura, aprovar, recusar, cancelar, renovar, reentregar webhook e verificar duplicidade.
4. Rever concorrência/idempotência do webhook: duas entregas simultâneas do mesmo evento ainda precisam de proteção transacional/lock no banco; o upsert e o registro de eventos não substituem teste concorrente.
5. Implementar e homologar tratamento explícito de chargeback/reembolso de assinatura e cancelamento da recorrência no provedor quando necessário.
6. Rever atomicidade entre Mercado Pago e banco em reembolsos. Se o provedor confirmar e o update local falhar, reconciliar pelo ID do reembolso sem criar outro.
7. Validar que a política de expiração e tolerância de inadimplência corresponde aos Termos e ao comportamento real do Mercado Pago.
8. Testar RLS, CORS, autenticação, contas admin/aluno e erros de funções publicadas.
9. Investigar a falha de build do preview Cloudflare no log da tentativa do commit `2ba49e9`; não publicar produção para testar.
10. Conferir Actions novamente no HEAD final. O novo job `deno check` verifica tipos das Edge Functions, mas testes unitários/de domínio não substituem integração real de provedor.

## Secrets e bloqueios do proprietário
Configure diretamente no Supabase de teste, nunca por chat nem em arquivos versionados:
- `MERCADOPAGO_ACCESS_TOKEN` (token de teste)
- `MERCADOPAGO_WEBHOOK_SECRET`
- `APP_BASE_URL`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` conforme o ambiente Supabase

O proprietário precisa ter acesso ao Supabase de teste e ao Mercado Pago de teste para a homologação. O acesso ao painel Cloudflare não está disponível para o usuário neste momento; não depender dele para continuar revisão de código. Não pedir nem compartilhar service-role key ou tokens no chat.

## Regras
- Não fazer merge, deploy, aplicar migrations ou alterar dados reais sem autorização operacional explícita.
- Não alterar `main`, `recuperacao` ou o site publicado.
- Não ativar Platinum nem pagamentos avulsos enquanto os benefícios/fluxos não estiverem implementados.
- Não afirmar que cobrança está pronta para produção antes da homologação completa.
