# Indique e Ganhe — integração na base compatibilidade iOS

Funcionalidade importada de forma cirúrgica da base anterior.

## Fluxo
- Usuário final toca em **INDIQUE E GANHE**.
- Backend cria token aleatório e salva somente o hash no banco.
- Convite fica vinculado a `tenantId`, `adminId` e `inviterUserId` da sessão.
- Compartilhamento usa Web Share API quando disponível e clipboard como fallback.
- Convidado abre `/convite/:token`, vê a marca da empresa e cria um acesso de usuário comum.
- A nova conta recebe o mesmo `tenantId` e `createdByAdminId` do convite, preservando o isolamento.
- E-mail continua opcional.
- Convites expiram em 7 dias e possuem rate limit.

## Escopo desta integração
Foi importado o núcleo usuário → convite → aceite. Não foram importadas telas administrativas/Analytics da base anterior para evitar alterações fora do pedido.

> Observação: o nome “Indique e Ganhe” é a chamada da interface. A regra de premiação/crédito não é criada automaticamente por este módulo; ele registra a indicação aceita para que a política comercial possa ser aplicada separadamente.
