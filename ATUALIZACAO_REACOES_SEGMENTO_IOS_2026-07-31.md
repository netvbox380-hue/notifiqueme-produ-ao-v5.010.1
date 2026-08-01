# Atualização — reações por segmento + convite iOS

Base: versão v3 (Indique e Ganhe + Segurança de dispositivos + Mensagens estilo WhatsApp).

## Reações por segmento

- Adicionada tabela `feedback_presets`.
- `notifications` e `schedules` salvam `feedbackSegment` e um snapshot `feedbackOptions`.
- `deliveries.feedback` aceita chaves personalizadas em texto.
- O snapshot garante que alterações futuras no preset não alterem mensagens já enviadas.
- O backend valida a reação enviada pelo usuário contra o snapshot da própria mensagem.
- Envios imediatos e agendados preservam o segmento e suas opções.
- A Central de Marketing permite configurar até 8 reações por segmento.
- O usuário final vê as reações do segmento daquela mensagem.
- Conversas/interações e estatísticas de grupo aceitam chaves dinâmicas.
- Mensagens antigas sem snapshot continuam com fallback compatível.

## Convite Indique e Ganhe em iOS

O link de convite é universal e funciona em Android e iOS. Não é possível saber o aparelho do destinatário antes de ele abrir o link, portanto o texto compartilhado informa as duas opções.

Quando o convidado abre `/convite/:token`, a página detecta o aparelho:

- Android: exibe botão para a Play Store.
- iPhone/iPad: não mostra Play Store e orienta abrir no Safari e usar Compartilhar → Adicionar à Tela de Início.
- Desktop/outros: explica os dois caminhos.

A lógica de criação do convite e o vínculo `tenantId + adminId + inviterUserId` não foram alterados.
