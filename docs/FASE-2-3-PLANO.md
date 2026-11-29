# Destrava — Fase 2 e 3: comercial, administração e Platinum

Status: implementação parcial na branch fase-2-comercial-admin. PR #1 segue draft. Não mesclar nem publicar antes da revisão e homologação.

## Implementado
- Migrations 0004–0006: tabelas financeiras/admin, RLS, RPC de alteração de plano e rotina de expiração.
- Migration 0007 (ainda não aplicada): claim atômico de webhooks/reembolsos, leases de processamento, finalização transacional de reembolso e sincronização transacional de assinatura/perfil.
- Migration 0008 (ainda não aplicada): serialização do checkout por usuário e processamento transacional de pagamentos recorrentes, incluindo estorno/chargeback.
- Edge Functions para checkout, conta de cobrança, cancelamento, webhook, reembolso e administração.
- Gold recorrente R$ 39,99/mês no catálogo server-side.
- UI inicial de planos e painel administrativo.
- CI inclui testes de domínio, Deno check, lint e build.

## Proteções adicionadas
- Claim de webhook impede duas execuções simultâneas do mesmo evento; eventos abandonados podem ser retomados após cinco minutos.
- Reembolso é reservado atomicamente antes da chamada ao provedor e finalizado em transação local; retry usa o mesmo ID como chave de idempotência.
- Sincronização de assinatura e perfil ocorre em transação e protege cancelamento/expiração contra autorização atrasada.
- Checkout cria intenção por RPC que bloqueia o perfil, evitando duas assinaturas concorrentes do mesmo usuário.
- Pagamento recorrente é persistido junto com atualização de assinatura/perfil; chargeback ou reembolso expira a assinatura afetada e preserva outra assinatura autorizada, se houver.
- HMAC rejeita timestamps fora da janela de cinco minutos.

## Pendências conhecidas
- Migrations 0007 e 0008 não foram aplicadas/testadas em banco real nesta revisão.
- Checkout precisa de teste e procedimento de reconciliação quando a chamada ao provedor expira ou a criação no provedor é concluída, mas a gravação local falha.
- Política de chargeback/reembolso de assinatura precisa ser confirmada pelo proprietário.
- Cancelamento precisa de teste de concorrência e falha parcial.
- pg_cron precisa ser validado no Supabase de teste.
- Integração real Mercado Pago/Supabase ainda não foi homologada.
- Painel admin não tem CRUD completo de alunos, conteúdo, níveis, aulas, exercícios e provas.
- Platinum e recursos avançados não estão prontos.
- Preview Cloudflare teve falha em commit anterior; causa ainda não confirmada.

## Próximos passos
1. Revisar e aplicar migrations 0004–0008 em ambiente de teste.
2. Testar concorrência e reconciliação de checkout.
3. Confirmar política de chargeback/reembolso recorrente.
4. Homologar assinatura, renovação, cancelamento, webhooks e reembolsos.
5. Investigar preview Cloudflare.
6. Completar painel administrativo e produtos futuros em fase separada.
7. Confirmar CI verde no HEAD final e só então solicitar aprovação de merge/publicação.

## Catálogo
- Gold: R$ 39,99/mês, único plano habilitado.
- Platinum: R$ 49,99/mês, indisponível.
- Certificado e combo: indisponíveis.
