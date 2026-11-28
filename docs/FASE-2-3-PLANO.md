# Destrava — Fase 2 e 3: comercial, administração e Platinum

Status: implementação parcial na branch `fase-2-comercial-admin`. Não mesclar na `main` nem publicar até concluir homologação. Nenhuma migração ou Edge Function nova foi aplicada ao projeto Supabase de produção.

## Entregue no código
- Migrações de base para assinaturas, pagamentos, eventos de webhook, solicitações de reembolso e auditoria.
- RLS habilitada nas tabelas financeiras e administrativas; acesso direto do navegador revogado.
- RPC administrativa para alterar plano e gravar auditoria na mesma transação.
- Painel administrativo inicial: indicadores e pagamentos recentes; endpoint confere `profiles.role` no servidor.
- Endpoint de alteração manual de plano com autorização server-side e auditoria.
- Catálogo de preços no backend. Checkout não confia em valores enviados pelo navegador.
- Checkout recorrente Gold via API de preapproval do Mercado Pago.
- Webhook valida HMAC, consulta o recurso na API do Mercado Pago, grava eventos idempotentes e permite retentar eventos que falharam.
- Página de planos, consulta privada da conta de cobrança, histórico de pagamentos e endpoint de cancelamento.
- Platinum, certificado avulso e combo permanecem indisponíveis para venda até que os benefícios/fluxos estejam concluídos.

## Ainda não implementado ou não homologado
- Checkout de pagamentos avulsos (certificado/combo) e emissão/associação de certificado comprado.
- Reembolso: pedido do aluno, análise administrativa e chamada de refund API.
- Expiração programada do acesso após cancelamento/fim do período e política completa de inadimplência/tolerância.
- Painel administrativo completo: pesquisa de alunos, edição de conteúdo, assinaturas detalhadas, fila de reembolso e métricas.
- CRUD de níveis/aulas/exercícios/perguntas e importação de conteúdo pela interface.
- Recursos Platinum: projetos guiados, submissão de URL, correção por IA limitada a 10/mês, carreira/quiz.
- Testes de integração contra sandbox Mercado Pago, testes RLS em Supabase e validação das Edge Functions publicadas.
- Testes CI no head atual devem ser confirmados após a última alteração.

## Segurança
- O navegador nunca recebe Access Token do Mercado Pago nem service-role key.
- A confirmação do checkout não libera acesso; o backend consulta a API oficial e só então atualiza o plano.
- Webhooks verificam a assinatura HMAC e consultam o recurso por ID antes de confiar em status/valor.
- Eventos são idempotentes; falhas persistidas podem ser reprocessadas em novas entregas.
- Alterações administrativas de plano conferem o papel no servidor e registram trilha de auditoria.
- Não enviar segredos por chat, GitHub, commits ou arquivos versionados.

## Secrets necessários (configurar diretamente no Supabase)
- `MERCADOPAGO_ACCESS_TOKEN`: token de teste durante homologação; produção só após aceite.
- `MERCADOPAGO_WEBHOOK_SECRET`: assinatura secreta da aplicação Mercado Pago.
- `APP_BASE_URL`: origem pública do frontend.
- As funções existentes também precisam de `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` conforme configuração atual.

## Etapas para concluir
1. Revisar migrations 0004/0005 e aplicar primeiro em ambiente Supabase de teste.
2. Publicar somente as Edge Functions novas no ambiente de teste e configurar secrets de teste.
3. Criar conta/aplicação de teste Mercado Pago; validar assinatura, aprovação, recusa, cancelamento, reentrega e duplicidade de webhooks.
4. Validar período de acesso, expiração e recuperação de falhas; implementar rotina agendada de expiração.
5. Concluir reembolsos, administração e recursos Platinum.
6. Rodar CI no commit final, testes de integração e RLS.
7. Revisar Termos, Privacidade, cobrança, cancelamento e reembolso.
8. Só então pedir aprovação para merge e publicação.

## Convenções comerciais
- Preços atuais no catálogo: Gold R$ 39,99/mês e Platinum R$ 49,99/mês. Platinum ainda não pode ser contratado.
- Pix/débito não são anunciados como recorrência automática sem confirmação de suporte do provedor.
- Não liberar acesso por redirect ou parâmetro de URL.
- Reembolso/chargeback deve preservar histórico acadêmico e seguir política formal, com trilha de auditoria.
