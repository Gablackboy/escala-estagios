# Escala CFP — ChatGPT Sites

Código da versão 13. Esta pasta usa ChatGPT Sites e D1. O projeto Vercel está na raiz do repositório.

Use Node.js 22.13 ou superior. Execute `npm run dev` para uma prévia local com identidades de teste e banco em memória. Execute `npm run build` para gerar o Worker. A suíte em `node --test scripts/regression.test.mjs` também requer pdftotext e Python com openpyxl.

No ambiente de hospedagem, configure CFP_OWNER_EMAIL com o endereço do administrador. Para o vínculo legado opcional do Echo, configure CFP_CONFIRMED_ECHO_EMAIL e CFP_CONFIRMED_ECHO_PERSON no servidor. Os valores reais ficam fora do repositório.
