# Escala CFP

Sistema de escala de estágios do CFP (Corpo de Bombeiros Militar do Paraná). Roda como uma Função da Vercel, com banco e login no Supabase.

## Estrutura

- `src/`: HTML, CSS, cliente, servidor e regras de escala.
- `build.mjs`: gera `src/page.generated.js` (a página, com o cliente empacotado; fica versionado). `api/index.js` só reexporta `src/server.js`, a função da Vercel.
- `supabase/migrations/`: SQL do banco (schema `escala` + funções `public.escala_*`).
- `scripts/dev.mjs`: servidor local.

## Configuração

1. **Banco:** rode `supabase/migrations/20261211000000_escala.sql` no SQL Editor do projeto Supabase. As tabelas ficam no schema `escala`, fora da API REST; só a chave secreta do servidor chama as funções.
2. **Login:** em Authentication > Providers, ative o Google. Em Authentication > URL Configuration, cadastre o domínio da Vercel em Site URL / Redirect URLs.
3. **Vercel:** em Settings > Environment Variables, defina `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (e, opcional, `SUPABASE_JWKS_URL`). Veja `.env.example`. A chave secreta nunca deve ir para o repositório.

## Acesso

O servidor valida o token do Supabase (assinatura via JWKS, emissor e audiência) e exige login Google. Só contas `@cbm.pr.gov.br` entram, exceto o administrador. Escalantes novos ficam como pedido pendente até o administrador liberar o pelotão.

## Execução local

Requer Node.js 20+. Copie `.env.example` para `.env`, preencha e rode:

```bash
npm install
npm run dev
```
