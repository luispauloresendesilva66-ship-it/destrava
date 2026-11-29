# Destrava — Fase 2 e 3: comercial, administração e Platinum

**Status:** implementação parcial na branch `fase-2-comercial-admin`. PR #1 segue draft. Não mesclar nem publicar antes da revisão e homologação.

## Implementado no código
- Migrations 0004–0006: tabelas financeiras/admin, RLS, RPC de mudança de plano e rotina de expiração.
- Migration 0007 (ainda não aplicada): claims atômicos para webhooks e reembolsos, finalização transacional de reembolso, sincronização transacional de assinatura/perfil e timestamps de lease.
- Edge Functions para checkout, conta de cobrança, cancelamento, webhook, reembolso e administração.
- Gold recorrente R$ 39,99/mês no catálogo server-side.
- Platinum, certificado avulso e combo permanecem indisponíveis.
- UI inicial de planos e painel administrativo.
- CI com testes de domínio, Deno check, lint e build.

## Proteções adicionadas na migration 0007
- Um evento de webhook não pode ser adquirido simultaneamente por duas execuções; processamento abandonado pode ser recuperado após cinco minutos.
- Solicitação de reembolso é reservada atomicamente antes de chamar o Mercado Pago.
- A chave de idempotência do reembolso é o ID estável da solicitação.
- Pagamento, solicitação e auditoria são finalizados na mesma transação.
- Sincronização de assinatura e perfil é transacional e protege contra autorização atrasada.
- HMAC rejeita assinatura com timestamp fora da janela de cinco minutos.

## Pendências conhecidas
- Migration 0007 ainda precisa ser executada e validada em ambiente de teste.
- Checkout ainda precisa de proteção de concorrência e reconciliação para falhas entre criação no Mercado Pago e persistência local.
- Chargeback/reembolso de cobrança recorrente precisa de política e atualização transacional de acesso.
- Cancelamento precisa de teste de falha parcial e reconciliação.
- pg_cron precisa ser validado no Supabase de teste.
- Integração real Mercado Pago/Supabase ainda não foi homologada.
- O painel admin não tem CRUD completo de alunos, conteúdo, níveis, aulas, exercícios e provas.
- Platinum e recursos avançados não estão prontos.
- Preview Cloudflare teve falha em commit anterior; causa ainda não confirmada.

## Homologação e segurança
- Usar somente Supabase e Mercado Pago de teste.
- Configurar secrets diretamente no Supabase, nunca em Git ou chat.
- Não liberar plano por redirect do checkout; somente confirmação server-side.
- Não mesclar PR, aplicar migrations em produção ou publicar Cloudflare sem autorização explícita.
- Não alterar `main`, `recuperacao` ou versão publicada.

## Próximos passos
1. Revisar SQL e executar migrations em ambiente de teste.
2. Implementar proteção/reconciliação de checkout concorrente.
3. Implementar política e tratamento transacional de chargeback/reembolso de assinatura.
4. Homologar checkout, renovação, cancelamento, webhooks e reembolsos.
5. Investigar preview Cloudflare.
6. Completar painel administrativo e produtos futuros em fase separada.
7. Confirmar CI verde no HEAD final e só então solicitar aprovação de merge/publicação.

## Catálogo
- Gold: R$ 39,99/mês, único plano habilitado.
- Platinum: R$ 49,99/mês, indisponível.
- Certificado e combo: indisponíveis.
