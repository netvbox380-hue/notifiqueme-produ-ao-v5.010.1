# Revisão final pré-Bubblewrap — 25/07/2026

## Validações executadas

- Integridade do ZIP e estrutura do projeto.
- Presença e consistência básica de `package.json` e `package-lock.json`.
- Leitura sintática de 190 arquivos TypeScript/TSX com o compilador TypeScript 5.8.3: nenhum erro de sintaxe.
- Validação dos manifests PWA e remoção da orientação fixa antes da geração do wrapper Android.
- Revisão dos módulos novos de segurança, planos, créditos, cobrança e Mercado Pago.

## Correções adicionais aplicadas nesta revisão

1. Apenas administradores da empresa podem abrir checkout, consultar histórico financeiro e comprar créditos.
2. Em produção, o webhook do Mercado Pago deixa de aceitar notificações sem `MERCADO_PAGO_WEBHOOK_SECRET`.
3. A integração só aparece como configurada quando Access Token, Webhook Secret e APP_URL estão presentes.
4. Pagamentos recebidos via webhook agora validam moeda e valor contra o registro criado pelo servidor.
5. A mudança de status do pagamento passou a usar atualização condicional, reduzindo risco de crédito ou ativação duplicada em webhooks concorrentes.

## Limitação do ambiente de revisão

O `npm ci` iniciou, mas não concluiu no ambiente de auditoria por indisponibilidade/lentidão de acesso ao registro npm. Por isso, `npm run check`, `npm test` e `npm run build` ainda devem ser executados em máquina com acesso normal ao npm antes do deploy definitivo.
