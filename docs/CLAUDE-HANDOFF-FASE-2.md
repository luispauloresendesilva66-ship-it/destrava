# Handoff para Claude — Destrava Fase 2

Data: 28/11/2026
Repositório: `luispauloresendesilva66-ship-it/destrava`
Branch: `fase-2-comercial-admin`
PR: https://github.com/luispauloresendesilva66-ship-it/destrava/pull/1
Base do PR: `recuperacao`

## Estado do código confirmado nesta revisão
- HEAD desta revisão: `7e77035237d5963226678928334ff89146506653` (consulte a branch para confirmar se houve commits posteriores).
- A branch continua isolada de `main` e `recuperacao`; o PR permanece draft e não foi mesclado.
- O HEAD anterior `7f6636f7e7aad02a1850d376e551e9942de991c3` passou em testes de domínio, Deno check, lint e build.
- Para o HEAD `7e77035`, a execução de CI foi iniciada e os passos de testes de domínio, Deno check, lint e build foram observados como aprovados em uma das execuções; aguardar conclusão final da execução no GitHub antes de declarar o commit validado.
- O preview Cloudflare falhou em commit anterior; ainda não há log acessível para confirmar a causa.
- Nenhuma migration foi aplicada, nenhuma Edge Function foi publicada e nenhum deploy/merge foi realizado por esta revisão.

## Novas alterações nesta revisão
Migration nova: `0007_financial_atomicity.sql`.
- Adiciona lease `processing_started_at` para eventos de webhook e solicitações de reembolso.
- Cria `claim_payment_webhook_event`: registra e adquire evento atomicamente, bloqueia processamento concorrente e permite recuperar eventos abandonados após cinco minutos.
- Cria `claim_refund_request`: reserva aprovação/rejeição atomicamente, valida admin e elegibilidade do pagamento, e grava auditoria.
- Cria `fail_refund_request`: registra falha de provedor e libera a solicitação para reconciliação.
- Cria `finalize_refund_request`: atualiza pagamento, solicitação e auditoria na mesma transação; é idempotente quando o mesmo reembolso já foi finalizado.
- Cria `sync_subscription_from_provider`: sincroniza status da assinatura e perfil em transação, preservando cancelamento/expiração locais contra autorização atrasada.
- Webhook agora utiliza claim atômico e a sincronização transacional da assinatura.
- Endpoint administrativo de reembolso usa reserva transacional, chave de idempotência estável do Mercado Pago e finalização transacional.
- Validação HMAC passou a rejeitar timestamps fora de uma janela de cinco minutos; testes usam timestamps dinâmicos e cobrem assinatura expirada.

## O que ainda precisa ser revisado/corrigido
1. Fazer revisão SQL da migration 0007 e executar em banco local/Supabase de teste. Confirmar funções, permissões, tipos retornados e comportamento real de concorrência.
2. Revisar fluxo de cobrança em `billing-checkout`: concorrência de checkouts do mesmo usuário e reconciliação de assinaturas criadas no Mercado Pago quando o update local falha.
3. Revisar fluxo de pagamento de assinatura para eventos de chargeback/reembolso: definir política de revogação de acesso e implementar atualização transacional.
4. Revisar cancelamento concorrente e reconciliação quando Mercado Pago confirma, mas o banco falha.
5. Validar `0006_subscription_expiry.sql`: disponibilidade de `pg_cron`, schema `cron`, job sem duplicidade e política de três dias de tolerância.
6. Conferir o schema real de `profiles`, constraints e todas as FKs no ambiente de teste.
7. Homologar com credenciais de teste Mercado Pago: checkout, aprovação, recusa, renovação, cancelamento, webhook duplicado, atraso, falha, reembolso e chargeback.
8. Testar reembolso com timeout depois do sucesso do provedor e confirmar reconciliação pelo mesmo `X-Idempotency-Key`.
9. Testar autenticação, RLS, admin/aluno, CORS e funções publicadas.
10. Investigar falha do preview Cloudflare no log da execução do commit antigo; não publicar produção para testar.
11. Confirmar CI verde no HEAD final.

## Configuração necessária em ambiente de teste
Secrets configurados diretamente no Supabase de teste:
- `MERCADOPAGO_ACCESS_TOKEN` (token de teste)
- `MERCADOPAGO_WEBHOOK_SECRET`
- `APP_BASE_URL`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Nunca colocar tokens em Git, logs ou chat. O proprietário precisa disponibilizar Supabase e Mercado Pago de teste para homologação. O acesso ao painel Cloudflare ainda não está disponível ao proprietário.

## Regras operacionais
- Não fazer merge, deploy, aplicar migration em produção nem alterar dados reais sem autorização operacional explícita.
- Não alterar `main`, `recuperacao` ou a versão publicada.
- Não ativar Platinum, certificados ou combos enquanto os fluxos/benefícios não estiverem implementados.
- Não afirmar que pagamentos estão prontos para produção sem homologação real.
