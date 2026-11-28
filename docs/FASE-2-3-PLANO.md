# Destrava — Fase 2 e 3: comercial, administração e Platinum

**Status:** implementação parcial na branch `fase-2-comercial-admin`. O PR #1 permanece draft. Não mesclar nem publicar até concluir revisão e homologação.

## Implementado no código
- Migrations `0004` a `0006`: tabelas financeiras/admin, RPC de alteração de plano e rotina de expiração.
- RLS habilitada nas tabelas financeiras e acesso direto revogado para anon/authenticated.
- Edge Functions com autorização server-side para checkout, conta de cobrança, cancelamento, webhook, reembolsos e administração.
- Catálogo server-side com Gold recorrente a R$ 39,99/mês. Platinum, certificado avulso e combo indisponíveis.
- Webhook HMAC e consulta server-to-server do recurso Mercado Pago; persistência de eventos e tentativa de retry.
- Proteção de assinatura contra evento atrasado que tente reativar estado cancelado/expirado.
- Solicitação de reembolso pelo aluno e processamento de pagamentos avulsos pela administração, com chave de idempotência do provedor.
- Interface inicial `/planos` e `/admin`.

## Limites conhecidos
- Não há checkout avulso de certificado/combo nem emissão/associação de certificado comprado.
- O painel admin não tem CRUD de alunos, conteúdo, níveis, aulas, exercícios ou provas.
- Recursos Platinum (projetos guiados, IA, carreira) não estão prontos e permanecem indisponíveis.
- Reembolso de assinatura é encaminhado para análise manual.
- O processamento de reembolso tem etapas no provedor e no banco que ainda exigem reconciliação em caso de falha parcial.
- Webhook ainda precisa de proteção concorrente/transacional e homologação para chargeback, eventos fora de ordem e falhas de rede.
- pg_cron ainda precisa ser validado no Supabase de teste.
- CI valida testes de domínio, lint e build; não valida integração real com Supabase/Mercado Pago.
- Preview automático Cloudflare reportou build failure em commit anterior; investigar logs no painel antes de qualquer publicação.

## Segurança e operação
- Não colocar tokens em Git ou chat.
- Usar somente credenciais e projeto Supabase de teste durante homologação.
- Nunca liberar plano pelo redirect do checkout; só confirmação server-side.
- Não mesclar PR, aplicar migrations em produção ou publicar Cloudflare sem autorização explícita.
- Não alterar `main`, `recuperacao` nem a versão atualmente publicada.

## Próximos passos
1. Revisar schema, migrations, permissões e funções no ambiente de teste.
2. Configurar secrets de teste diretamente no Supabase.
3. Homologar assinatura Gold, cancelamento, renovação, inadimplência, chargeback, reembolso e webhooks duplicados/atrasados.
4. Resolver atomicidade/reconciliação e concorrência.
5. Completar painel administrativo e os produtos que ainda estão bloqueados.
6. Resolver a falha de build do preview Cloudflare.
7. Confirmar CI verde no HEAD final, fazer revisão de segurança e só então pedir aprovação para merge/publicação.

## Preços no catálogo
- Gold: R$ 39,99/mês (único plano habilitado no checkout).
- Platinum: R$ 49,99/mês (indisponível).
- Certificado e combo: indisponíveis.
