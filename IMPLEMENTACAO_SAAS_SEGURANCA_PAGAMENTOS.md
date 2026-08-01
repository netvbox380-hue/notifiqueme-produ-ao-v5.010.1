# Implementação SaaS, segurança e pagamentos

## Variáveis novas

```env
MERCADO_PAGO_ACCESS_TOKEN=
MERCADO_PAGO_WEBHOOK_SECRET=
MERCADO_PAGO_PUBLIC_KEY=
APP_URL=https://seu-dominio.com
```

O webhook deve ser cadastrado no Mercado Pago em:

`https://seu-dominio.com/api/webhooks/mercado-pago`

## Segurança administrativa

- Admin, revendedor e owner exigem aparelho confiável.
- Cada conta administrativa possui uma chave individual.
- Primeiro acesso de conta antiga gera e exibe a chave uma única vez.
- Novo aparelho exige usuário, senha e chave.
- Revogação é verificada no backend em cada chamada protegida.
- Cinco erros de chave bloqueiam novas tentativas por 30 minutos.

## Planos

- Starter: R$ 39,90; 1 administrador.
- Pro: R$ 79,90; até 5 administradores.
- Business: R$ 149,90; administradores ilimitados.

## Pagamentos e créditos

- Checkout avulso para plano e pacotes extras.
- Assinatura recorrente via preapproval do Mercado Pago.
- Webhook idempotente.
- Histórico financeiro.
- Carteira e extrato de créditos extras.
- Ao acabar o limite diário, o sistema usa automaticamente os créditos extras.
