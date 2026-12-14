# Escala CFP

Sistema de escala de estágios do Curso de Formação de Praças (CBMPR). **Versão 13 rodando na Vercel + Supabase** (Postgres e login Google).

## Como funciona
- `src/` — código da aplicação (regras, servidor, cliente). `npm run build` empacota o cliente (esbuild + supabase-js) e gera `lib/server.js`.
- `lib/handler.js` — função da Vercel: valida o token do Supabase (JWKS, emissor, audiência, login Google) e entrega ao servidor a identidade verificada. Cabeçalhos de identidade enviados pelo navegador são descartados.
- `lib/pgdb.js` — adaptador Postgres com a interface `prepare/bind/first/all/run/batch` que o servidor usa (cada `batch` é uma transação).
- `supabase/migrations/…_escala_v13.sql` — schema `escala` completo (tabelas, view e 30 triggers de regra de negócio).
- `legado-chatgpt-sites/` — arquivos antigos do ChatGPT Sites/D1, guardados só como referência.

## Publicar (uma vez)
1. **Supabase → SQL Editor**: cole e execute `supabase/migrations/20261214000000_escala_v13.sql`. Se aparecer erro dizendo que o schema já tem dados da versão anterior, exporte-os antes.
2. **Supabase → Authentication → Providers → Google**: ative com o Client ID/Secret do Google Cloud. Redirect URI do Google: `https://<projeto>.supabase.co/auth/v1/callback`.
3. **Supabase → Authentication → URL Configuration**: Site URL `https://escala-estagios-cfp.vercel.app`; Redirect URLs `https://escala-estagios-cfp.vercel.app/**`.
4. **Vercel → Settings → Environment Variables**: veja `.env.example` (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CFP_OWNER_EMAIL`). Depois, faça um novo deploy.

## Testes
Precisam de um Postgres 16+ acessível em `TEST_PG_ADMIN` (padrão `postgres://postgres@127.0.0.1:55432/postgres`, superusuário) e de `pdftotext` e `python3` com `openpyxl`.

```
npm test                       # regras e servidor (21 cenários)
node --test scripts/handler.test.mjs   # login, JWT e cookie
```
