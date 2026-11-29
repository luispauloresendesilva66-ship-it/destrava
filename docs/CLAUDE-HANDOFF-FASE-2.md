# Handoff para Claude — Destrava Fase 2

Data: 28/11/2026
Repositório: luispauloresendesilva66-ship-it/destrava
Branch: fase-2-comercial-admin
PR: https://github.com/luispauloresendesilva66-ship-it/destrava/pull/1
Base do PR: recuperacao

## Estado atual
- Consulte o HEAD atual da branch antes de continuar.
- PR #1 permanece draft, aberto e não mesclado.
- CI do commit 7e77035237d5963226678928334ff89146506653 concluiu com sucesso: testes de domínio, Deno check, lint e build.
- Commits posteriores adicionaram migration 0008 e correção SQL; consulte Actions no HEAD mais recente antes de declarar CI validada.
- Nenhuma migration foi aplicada nesta revisão, nenhuma Edge Function foi publicada e nenhum deploy/merge foi realizado.
- O preview Cloudflare falhou em commit anterior; falta acesso aos logs para confirmar a causa.

## Migrations
- 0004_billing_admin.sql: assinaturas, pagamentos, eventos de webhook, reembolsos, auditoria, RLS e privilégios.
- 0005_admin_atomic_plan_change.sql: alteração administrativa de plano com auditoria transacional.
- 0006_subscription_expiry.sql: expiração do acesso e job pg_cron; validar disponibilidade e execução no Supabase de teste.
- 0007_financial_atomicity.sql: claims atômicos de webhook/reembolso, leases de cinco minutos, falha e finalização transacional de reembolso e sincronização transacional de assinatura/perfil.
- 0008_checkout_and_recurring_payment.sql: serializa criação de checkout por usuário, aplica evento de pagamento recorrente em transação e trata estorno/chargeback revogando acesso da assinatura afetada, preservando outra assinatura autorizada se existir.

## Edge Functions e UI
- Funções: billing-checkout, billing-account, billing-cancel, mercado-pago-webhook, refund-request, admin-overview, admin-refund-queue, admin-refund-process, admin-set-plan.
- Gold recorrente R$ 39,99/mês é o único produto habilitado.
- Platinum, certificado avulso e combo permanecem indisponíveis.
- UI inicial de planos e painel administrativo.
- Webhook usa HMAC, janela de timestamp de cinco minutos, busca server-side e claim atômico.
- Reembolsos avulsos usam claim, chave de idempotência estável e finalização atômica; reembolso de assinatura permanece bloqueado para análise manual.
- Checkout usa RPC com lock no perfil para evitar duas intenções simultâneas. O webhook de pagamento também recupera a assinatura pelo external_reference se a notificação de pagamento chegar antes da notificação de preapproval.

## Revisões obrigatórias
1. Revisar SQL das migrations 0004–0008 e aplicar em Supabase local/de teste. Confirmar funções, permissões, constraints e retorno JSONB.
2. Testar concorrência real: duas chamadas simultâneas de checkout, webhook e reembolso.
3. Revisar reconciliação de checkout quando request ao Mercado Pago expira ou quando a assinatura é criada no provedor mas falha a gravação local. Não criar nova assinatura sem verificar a anterior.
4. Rever política de chargeback e reembolso de pagamento recorrente com o proprietário; migration 0008 atualmente revoga o acesso da assinatura afetada quando pagamento é refunded ou charged_back.
5. Rever cancelamento concorrente e falha parcial Mercado Pago/banco.
6. Validar pg_cron, job sem duplicidade e política de três dias de tolerância.
7. Conferir schema real de profiles, relações e FKs no Supabase de teste.
8. Homologar com Mercado Pago de teste: checkout, aprovação, recusa, renovação, cancelamento, chargeback, webhooks duplicados/atrasados e reembolsos.
9. Testar reembolso com timeout depois do sucesso do provedor e retry com a mesma X-Idempotency-Key.
10. Testar autenticação, RLS, CORS, contas admin/aluno e Edge Functions publicadas.
11. Investigar preview Cloudflare; não publicar produção para testar.
12. Consultar Actions no HEAD mais recente e só declarar CI verde quando a execução desse SHA terminar com sucesso.

## Secrets de homologação
Configurar diretamente no Supabase de teste: MERCADOPAGO_ACCESS_TOKEN (token de teste), MERCADOPAGO_WEBHOOK_SECRET, APP_BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY.
Nunca colocar tokens em Git, logs ou chat. O proprietário precisa disponibilizar Supabase e Mercado Pago de teste. O painel Cloudflare ainda não está acessível ao proprietário.

## Regras
- Não fazer merge, deploy, aplicar migration em produção nem alterar dados reais sem autorização operacional explícita.
- Não alterar main, recuperacao ou a versão publicada.
- Não ativar Platinum, certificados ou combos antes dos recursos e fluxos estarem implementados.
- Não afirmar que pagamentos estão prontos para produção sem homologação real.

## Atualização de revisão — 28/11/2026
- Correção em `billing-cancel`: preserva a data de fim do período já conhecido; se ausente, usa a próxima data informada pelo Mercado Pago; como fallback, calcula um mês-calendário a partir do último pagamento aprovado; sem pagamento aprovado, encerra o acesso imediatamente.
- A resolução de período foi extraída para `_shared/domain/subscription-period.js` e coberta por testes para mês curto, ano bissexto, fallback e ausência de pagamento.
- Correção em `admin-refund-process`: valida a presença do token antes de reservar a solicitação para aprovação. Rejeição administrativa continua disponível sem token.
- Migration 0008 atualizada: um pagamento recorrente aprovado que chegue depois do cancelamento mantém o estado cancelado, mas preserva o mês efetivamente pago e registra auditoria.
- Painel admin agora exibe as 20 ações administrativas mais recentes.
- CI executou com sucesso no commit `39b35d91d983a738d2c9249ff4ef5c6222e59fce` (testes de domínio, Deno check, lint e build). A migration 0008 e as mudanças do painel posteriores precisam da execução correspondente no HEAD atual antes de serem declaradas validadas.
- Nenhuma migration foi aplicada; nenhuma Edge Function foi publicada; nenhum deploy ou merge foi realizado.
- Ajuste da integração com o Mercado Pago: o cancelamento envia `status: "canceled"` conforme a documentação oficial; a normalização aceita tanto `canceled` quanto `cancelled` nas respostas/webhooks e converte para o status interno `cancelled`. Teste de domínio cobre as duas variantes.
- Painel administrativo ampliado com as 20 ações mais recentes da trilha de auditoria.
- Webhook também trata cancelamento iniciado fora da Destrava: se o Mercado Pago omitir `next_payment_date`, calcula/preserva o período pago antes de sincronizar. O fluxo de recuperação de pagamento que chega antes do evento de assinatura também carrega o período local.
- Um pagamento aprovado que chega depois de um cancelamento mantém o status cancelado, mas prorroga o fim do período pago em migration 0008, com auditoria.
- Painel administrativo recebeu diretório paginado de alunos (20 por página), busca por nome/ID e alteração de plano via Edge Function protegida, com RPC e auditoria. Contas admin são excluídas da listagem/métricas de alunos.
- Painel admin agora lista também as 20 assinaturas recentes, além dos pagamentos, reembolsos e auditoria.
- Diretório de alunos com paginação, busca e alteração administrativa de plano. O endpoint lista somente perfis `student`; contas administrativas não entram nos indicadores.
- Platinum continua indisponível: bloqueado no formulário, na validação de domínio e na RPC SQL de alteração manual de plano.
- Atenção ao CI: run #137 falhou porque o teste ainda esperava que Platinum fosse aceito, embora a regra tenha sido restringida. O teste foi corrigido no commit `a3ce9d05ad7d910c26400a918de8cea4f9fb9557`; ainda falta observar uma execução verde no HEAD atual. Run #129, anterior à restrição de Platinum, passou com testes, Deno check, lint e build.
