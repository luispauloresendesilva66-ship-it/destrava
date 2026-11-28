# Destrava — Relatório de recuperação

*Gerado em 26/11/2026 a partir do repositório `destrava` (branch `fase-1-nucleo`, último commit 8ff6e20 de 04/11/2026). Trabalho feito na branch `recuperacao`; `main` e `fase-1-nucleo` não foram alteradas.*

## 1. Resumo

O código da Fase 1 está **íntegro**: instala, passa em todos os testes, passa no lint e compila. O que impede o Destrava de "voltar ao ar" não é o código, e sim:

1. **O projeto Supabase estava pausado** (`INACTIVE`, plano grátis, risco já previsto no spec). Foi **restaurado em 28/11/2026** e está `ACTIVE_HEALTHY` (ver seção 2a). Atenção: projetos grátis voltam a pausar após 7 dias sem uso.
2. **O código só existe na branch `fase-1-nucleo`.** A `main` (branch padrão) tem apenas 3 arquivos de documentação.
3. Fases 2 (pagamentos) e 3 (admin, Platinum, legais) **ainda não foram desenvolvidas** (é o planejado no roteiro do spec).

## 2. Evidências de teste (executadas nesta sessão)

| Verificação | Resultado |
|---|---|
| `npm ci` | OK |
| `npm test` (domínio, Edge Functions, scripts) | 13 arquivos, **155 testes passando** |
| `vitest` do front (`web/`) | 26 arquivos, **117 testes passando** |
| `npm --prefix web run lint` | sem erros |
| `npm --prefix web run build` | OK; PWA gerado (35 arquivos pré-cacheados, ~2 MB) |
| Validação de `content/*.json` | 0 erros: nível 1 (9 aulas, 42 exercícios, 21 perguntas), nível 2 (12 aulas, 60 exercícios, 52 perguntas) |
| Varredura de credenciais (código e histórico git) | nada exposto; só `.env.example` vazios |

**Não testado (dependia de infraestrutura indisponível):** login real, gravação no banco, Edge Functions publicadas, reprodução de vídeo, salvamento de progresso em produção, QR de certificado no celular, instalação do PWA. Nada disso foi declarado como funcionando.

## 2a. Estado da infraestrutura em 28/11/2026 (consultado após a restauração)

| Item | Estado |
|---|---|
| Projeto Supabase | `ACTIVE_HEALTHY` (Postgres 17, us-east-1) |
| Migrações 0001, 0002, 0003 | aplicadas |
| RLS | ligado nas 11 tabelas |
| Edge Functions | `video-url` (v5), `exam-start` (v4), `exam-submit` (v4): `ACTIVE`, `verify_jwt = true` |
| Conteúdo no banco | 5 níveis. **Níveis 1 e 2 importados** (28/11/2026): 21 aulas, 102 exercícios, 73 perguntas de prova com respostas; `exam_configs` com 10 perguntas por prova nos dois níveis |
| Nível 2 | Importado como "Primeira Demão" (12 aulas, 60 exercícios, 52 perguntas), conferido por hash contra `content/nivel-2.json`. **Os arquivos de vídeo/legenda `N2/*.mp4` e `.vtt` ainda não foram enviados** ao storage: as aulas aparecem, mas sem vídeo. O nível 2 só abre para quem passa na prova do nível 1 com plano Gold/Platinum |
| Dados de uso | 1 usuário (plano free, papel student), 12 tentativas de exercício, 1 de prova, 1 progresso de aula, 0 certificados |
| Bucket `lesson-videos` (Supabase Storage) | existe, vazio. Os 9 vídeos do nível 1 estão cadastrados com chaves `N1/a01.mp4` a `N1/a09.mp4`; se estiverem no Backblaze B2, as chaves `B2_*` precisam estar nos secrets (não dá para listar secrets por aqui) |
| Alertas de segurança do Supabase | `verify_certificate` e `update_my_name` executáveis por `anon`/`authenticated` e `exam_answers`/`exam_questions` sem policy: **intencionais** (ver migração 0001). Pendente: ativar "leaked password protection" no painel Auth |

## 3. Arquitetura (confirmada no código)

- **Front:** React 18 + Vite 5 + react-router 6, PWA (vite-plugin-pwa), CodeMirror para exercícios de código, jsPDF + qrcode para certificado. Lógica de negócio compartilhada via aliases `@domain` e `@grader`.
- **Back:** Supabase. Postgres com RLS em todas as tabelas, trigger de criação de perfil, funções `update_my_name` e `verify_certificate`. Edge Functions `video-url`, `exam-start`, `exam-submit` (todas com `verify_jwt = true`), regras puras em `supabase/functions/_shared`.
- **Vídeo:** URL assinada de 3 h. **Desvio do spec:** o spec previa Cloudflare R2; o código usa **Backblaze B2** (S3) com fallback para o bucket privado `lesson-videos` do Supabase Storage.
- **Correção de prova no servidor:** QuickJS (JS isolado, com timeout), linkedom e postcss (HTML/CSS).
- **Publicação:** Cloudflare Worker `destrava` (assets estáticos, `wrangler.jsonc`); existe e foi modificado por último em 04/11/2026.
- **Produção de conteúdo:** projeto Remotion em `video/` (vídeos das aulas dos níveis 1 e 2-parcial e 15 reels), roteiros em `aulas/` e `promo/`.

### Rotas do app
`/`, `/cadastro`, `/entrar`, `/esqueci-senha`, `/nova-senha`, `/termos`, `/privacidade`, `/painel`, `/niveis`, `/aula/:lessonId`, `/prova/:levelId`, `/prova/:levelId/resultado`, `/certificados`, `/certificado/:code` (pública).

### Variáveis de ambiente
- Front: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- Importação: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (só na sua máquina).
- Edge Function de vídeo: `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION` (opcional). `SUPABASE_URL/ANON_KEY/SERVICE_ROLE_KEY` são injetadas pelo Supabase.
- Upload de vídeo: `B2_UPLOAD_KEY_ID`, `B2_UPLOAD_APPLICATION_KEY` em `.env.upload`.

## 4. Funcionalidades

**Implementadas (código + testes automatizados):** cadastro/login/recuperação de senha, perfis e planos (`free/gold/platinum`, definidos à mão no banco), painel do aluno (próxima aula, vidas, sequência, XP), mapa de níveis com travas, aula com vídeo protegido, retomada e velocidade, exercícios (múltipla escolha, lacuna, ordenar, código com sandbox), vidas do plano grátis, prova com nota mínima de 90% corrigida no servidor, espera por plano, idempotência de envio, certificado em PDF com QR, verificação pública, PWA, responsividade (CSS), página inicial.

**Incompletas / provisórias:** Termos e Privacidade são texto provisório (exigem revisão de advogado antes de cobrar); nomes dos níveis 3 a 5 e todo o conteúdo dos níveis 3 a 5; vídeos finais (Remotion cobre n1 inteiro e n2 aulas 1 a 3, ver commits).

**Não iniciadas (Fases 2 e 3 do spec):** pagamentos Mercado Pago, webhooks, cancelamento/reembolso, painel admin e importação pelo painel, projetos Platinum, correção com IA, trilha de carreira, links do WhatsApp com consentimento, conquistas com medalhas.

**Quebradas:** nenhuma funcionalidade com defeito de código foi encontrada nos testes automatizados. A única quebra funcional encontrada foi o `upload-video.js` (abaixo).

## 5. Problemas encontrados e tratamento

| # | Gravidade | Problema | Situação |
|---|---|---|---|
| 1 | **Crítica** | Projeto Supabase pausado (`INACTIVE`) | **Pendente: ação sua** (seção 7) |
| 2 | **Alta** | Código só na branch `fase-1-nucleo`; `main` sem código | **Pendente: decisão sua** (mesclar `recuperacao` na `main`) |
| 3 | Média | `scripts/upload-video.js` quebrava em instalação limpa (`dotenv` ausente do `package.json`) | **Corrigido** (`dotenv` como devDependency) |
| 4 | Média | README só tinha 4 linhas e o comando de teste do front estava errado (rodava os testes do back) | **Corrigido** (README reescrito) |
| 5 | Média | `npm audit`: 12 avisos (2 críticos, 1 alto). Todos em ferramentas de desenvolvimento (vitest, vite/esbuild, workbox), exceto `react-router` (moderado, em produção). Todas as correções exigem salto de versão major (Vite 8, Vitest 5, Router 7) | **Não alterado** de propósito: troca de versões major é mudança estrutural. Recomendado tratar em tarefa própria, com os testes como rede de segurança |
| 6 | Baixa | `LessonPage` gera chunk de 652 kB (carregamento sob demanda, só nessa rota) | Aceitável; otimizar depois |
| 7 | Baixa | `supabase/config.toml` com `project_id` de scratch (só afeta o ambiente local) | Sem ação |
| 8 | Baixa | Divergência spec x código (R2 x B2/Supabase Storage) | Documentado; o código é a fonte de verdade |
| 10 | **Alta** | `content/nivel-2.json`: as 39 perguntas de múltipla escolha da prova tinham a resposta certa sempre na 1ª alternativa (`correctIndex: 0`) e o app não embaralha alternativas: quem marcasse sempre a 1ª passaria com 90% | **Corrigido**: alternativas embaralhadas de forma determinística e balanceada (10/10/10/9 por posição), só nas perguntas de prova; texto da resposta certa e conjunto de alternativas preservados (verificado por script). Banco e arquivo estão iguais. Os 24 exercícios de múltipla escolha do nível 2 (23 com resposta na 1ª alternativa) não foram alterados: baixo risco, pois a solução já é pública por desenho (spec) |
| 9 | Aviso | Limite conhecido nos testes: regex com backtracking pesado ignora o timeout do QuickJS | Já documentado nos testes; risco restrito a questões práticas de prova escritas pelo admin |

## 6. Como executar e publicar
Veja o `README.md`.

## 7. Pendências que dependem de você / recursos externos

1. ~~Restaurar o projeto Supabase~~ **Feito em 28/11/2026.** Para não pausar de novo, use o app pelo menos 1 vez por semana ou configure um ping.
2. Conferir/definir os secrets da Edge Function (`B2_*`) e republicar `video-url`, `exam-start`, `exam-submit` (`--use-api`).
3. Subir os vídeos (`scripts/upload-video.js`) e importar o conteúdo (`scripts/import-content.js`).
4. Em Supabase Auth, configurar Site URL e Redirect URLs com o endereço publicado do Worker.
5. Decidir sobre a `main` (mesclar `recuperacao`).
6. Revisão jurídica dos textos de Termos/Privacidade antes de qualquer cobrança.
7. Como boa prática: se a service role ou chaves B2 já foram coladas em algum chat ou arquivo fora do Git, rotacione-as. Nenhuma foi encontrada no repositório.
