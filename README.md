# Destrava

PWA de curso de programação em português (HTML, CSS e JavaScript). React + Vite no front end, Supabase (Auth, Postgres com RLS, Edge Functions) no back end, vídeos em Backblaze B2 (ou Supabase Storage) por URL assinada, publicação em Cloudflare Workers (assets estáticos).

> Estado do projeto, diagnóstico e pendências: veja [`docs/RECUPERACAO.md`](docs/RECUPERACAO.md).

## Requisitos

- Node.js 20+ (testado com 22) e npm 10+
- Um projeto Supabase (plano grátis serve). **Projetos grátis pausam após 7 dias sem uso**: se o app não conectar, restaure o projeto no painel do Supabase.

## Rodar localmente

```bash
npm install                      # instala a raiz e o workspace "web"
cp web/.env.example web/.env.local   # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm --prefix web run dev         # http://localhost:5173
```

Use apenas a chave **anon** (pública) no front end. A `service_role` nunca vai para o app nem para o Git.

## Testes e qualidade

```bash
npm test                         # domínio e Edge Functions (supabase/functions/_shared) + scripts
cd web && npx vitest run         # testes do front end (precisa rodar de dentro de web/)
npm --prefix web run lint
npm --prefix web run build
```

> Atenção: `npm --prefix web exec vitest run` usa a configuração da raiz e roda os testes do back end de novo, não os do front.

## Banco de dados

Migrações em `supabase/migrations/` (0001 núcleo + RLS, 0002 bucket `lesson-videos`, 0003 verificação de certificado).

```bash
npx supabase link --project-ref <ref>
npx supabase db push
```

Verificações manuais de RLS: `supabase/tests/rls-check.sql`.

## Edge Functions

`video-url`, `exam-start` e `exam-submit` (JavaScript em arquivos `.ts`, lógica em `supabase/functions/_shared`).

```bash
# Vídeos no Backblaze B2 (se omitir, usa o bucket privado lesson-videos do Supabase Storage)
npx supabase secrets set B2_KEY_ID=... B2_APPLICATION_KEY=... B2_BUCKET=... B2_ENDPOINT=... B2_REGION=...

npx supabase functions deploy video-url --use-api
npx supabase functions deploy exam-start --use-api
npx supabase functions deploy exam-submit --use-api
```

## Importar conteúdo

Formato documentado em `content/README.md`.

```bash
cp .env.example .env             # SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
node scripts/import-content.js content/primeiro-commit.json
node scripts/import-content.js content/nivel-2.json
node scripts/upload-video.js <arquivo.mp4> N1/a02.mp4   # precisa de .env.upload (chave B2 com escrita)
```

## Publicar (Cloudflare)

```bash
npm --prefix web run build       # gera web/dist
npx wrangler deploy              # usa wrangler.jsonc (assets + fallback de SPA)
```

Variáveis de build: `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. No Supabase Auth, coloque a URL pública em **Site URL** e **Redirect URLs** (necessário para confirmação de e-mail e recuperação de senha).

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `web/` | App React (páginas em `src/features/*`) |
| `supabase/` | Migrações, Edge Functions e regras de negócio puras (`functions/_shared`) |
| `content/` | JSON dos níveis 1 e 2 e currículos |
| `aulas/` | Roteiros das aulas |
| `video/` | Projeto Remotion que gera as videoaulas e reels |
| `promo/` | Roteiros dos reels de divulgação |
| `scripts/` | Importação de conteúdo, upload de vídeo, ícones |
| `docs/` | Spec de design e planos de fase |
