# Escala CFP — código-fonte exportado

Exportação sanitizada da versão atual recuperada da fonte remota do Site Escala CFP. O Site publicado não foi alterado.

## Estrutura

- `src/`: HTML, CSS, cliente, servidor e regras de escala.
- `drizzle/`: schema e migrations SQL do banco D1/SQLite.
- `build.mjs`: gera `dist/server/index.js` para o runtime atual.
- `scripts/preview.mjs`: prévia local do worker.
- `package.json`: scripts e tipo de módulo.
- `.env.example`: referência de configuração sem segredos.

Dependências são declaradas nos arquivos de configuração; `node_modules`, banco local, registros e dados de produção não fazem parte do ZIP.

## Execução local

Requer Node.js 18+.

```bash
npm install
npm run build
npm run dev -- --port 5173
```

A prévia local usa um banco em memória para a sessão. Para testar o banco completo, aplique as migrations SQL em um SQLite/D1 compatível e forneça o binding `DB` no runtime.

## Banco e migrations

Execute, na ordem, `drizzle/0000_schema.sql`, `drizzle/0001_requests.sql` e `drizzle/0002_slot_teams.sql` no banco vazio do ambiente escolhido. Não há dump nem registros reais neste pacote.

## Vercel

A versão atual foi estruturada para o runtime de Worker/Site com binding D1 (`env.DB`) e cabeçalhos de identidade do ambiente. Portanto, não existe um `vercel.json` inventado nesta exportação. Para hospedar na Vercel, mantenha o frontend estático e adapte `src/server.js` para uma Vercel Function/Route Handler, substituindo o binding D1 por um banco acessível pela Vercel e implementando a autenticação Google/OIDC do domínio `cbm.pr.gov.br`. Depois, defina as variáveis no painel da Vercel a partir de `.env.example` e gere o build conforme o framework escolhido.

## Sanitização

Para cumprir a solicitação de não expor dados pessoais ou credenciais, o ZIP não contém `.git`, `.openai/hosting.json`, tokens, chaves, banco, registros reais ou e-mail pessoal. Identificadores de identidade embutidos no código exportado foram substituídos por placeholders funcionais (`admin@cbm.pr.gov.br` e `echo@cbm.pr.gov.br`); isso não modifica o Site publicado.
