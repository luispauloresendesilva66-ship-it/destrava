# Destrava — Fase 2 e 3: comercial, administração e Platinum

Status: em desenvolvimento na branch `fase-2-comercial-admin`. A branch publicada e a `main` não devem ser alteradas durante esta fase.

## Regras de segurança
- O navegador nunca recebe Access Token do Mercado Pago nem service-role key.
- Checkout, consulta de pagamento, cancelamento, reembolso e processamento de webhook acontecem em Edge Functions.
- O webhook valida a assinatura/autenticidade do provedor e consulta o recurso na API oficial antes de conceder acesso.
- Eventos são idempotentes por identificador do provedor; pagamentos aprovados não são inferidos pelo redirect do checkout.
- Alterações em `profiles.plan` são feitas somente pelo backend confiável, preservando progresso e certificados.
- Rotas administrativas exigem sessão e papel admin; cada Edge Function administrativa valida o papel no servidor.
- Nenhuma tabela financeira ou administrativa é diretamente legível/escrevível pelo cliente.

## Fases
1. **Base de cobrança (em andamento):** tabelas de assinaturas, pagamentos, eventos de webhook, reembolsos e trilha de auditoria, todas com RLS e acesso service-role.
2. **Mercado Pago:** checkout recorrente de cartão; cobranças avulsas para métodos sem recorrência; consulta server-side; webhook assinado e idempotente; cancelamento; pedido e aprovação de reembolso; sincronização de acesso e tolerância de inadimplência.
3. **Área do aluno:** página de planos/checkout, histórico de pagamentos, status e cancelamento.
4. **Admin:** visão geral, alunos, pagamentos, assinaturas, fila de reembolso, revogação de certificados, métricas e auditoria.
5. **Conteúdo:** CRUD de níveis, aulas, exercícios, banco de questões, projetos e importação JSON; upload de vídeo por fluxo assinado e sem expor chaves.
6. **Platinum:** projetos guiados, submissão de URL, limite mensal de correção com IA (10 por aluno) e trilha de carreira/quiz.
7. **Qualidade e lançamento:** testes unitários, integração, RLS, abuso, idempotência, build e revisão dos textos legais.

## Pontos comerciais a confirmar com o provedor antes de produção
- Métodos disponíveis e elegibilidade para recorrência no Brasil.
- Taxas, prazos de liquidação e regras de chargeback.
- Configuração de webhook e algoritmo/segredo de assinatura exigidos pela versão atual da API.
- Política de reembolso e cancelamento compatível com os termos revisados juridicamente.

## Bloqueios externos de lançamento
- Credenciais de produção do Mercado Pago configuradas diretamente nos secrets do Supabase.
- Configuração e deploy das Edge Functions/migrações no projeto Supabase.
- Publicação do frontend na plataforma de hosting (o acesso ao Cloudflare está com o proprietário).
- Revisão jurídica dos Termos, Privacidade e Cancelamento/Reembolso.
- Chave de IA e orçamento/limites de custo antes de ativar correção Platinum.

## Convenções
- Preços e catálogo devem ficar em configuração server-side, nunca confiados ao valor enviado pelo browser.
- Pix e débito não são tratados como assinatura automática se o provedor não oferecer recorrência para o método.
- Reembolso ou chargeback revoga somente o benefício associado, preservando o histórico acadêmico; certificados emitidos com benefício reembolsado seguem a política explícita de fraude/reembolso, com registro de auditoria.
