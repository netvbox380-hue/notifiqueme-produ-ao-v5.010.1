# Atualização cirúrgica — Mensagens e Conversas

Base: `notifiqueme-indique-ganhe-seguranca-dispositivos-v2.zip`.

## Alterações

- Menu lateral: `Notificações` passou a `Mensagens`.
- Novo item `Conversas`, ligado à mesma tela/dados de conversas já existentes.
- Nova rota `/messages` abre diretamente o compositor existente.
- Nova rota `/conversations` abre a central de conversas existente.
- Atalho do Dashboard `Nova Notificação` passou a `Enviar mensagem` e abre `/messages`.
- O compositor de envio recebeu somente uma reformulação visual inspirada em apps de conversa: cabeçalho compacto, destinatários no topo, título em cartão, mensagem na barra inferior, anexo por ícone e botão circular de envio.
- O `FileUploader` ganhou a opção visual `compact`, mantendo o comportamento padrão inalterado nas outras telas.

## Garantias de escopo

Nenhum arquivo de backend foi alterado. Não foram modificadas rotas tRPC, AWS/S3, banco, usuários, destinatários, limites, isolamento, push, autenticação, segurança de dispositivos ou Indique e Ganhe.

As funções `canSend()` e `handleSend()` permaneceram textualmente idênticas à base.

## Arquivos funcionais alterados

1. `client/src/App.tsx`
2. `client/src/components/DashboardLayout.tsx`
3. `client/src/components/FileUploader.tsx`
4. `client/src/pages/Notifications.tsx`
5. `client/src/pages/Dashboard.tsx`

## Validação

Os cinco arquivos TS/TSX alterados passaram por validação sintática via TypeScript 5.8.3 (`transpileModule`).
