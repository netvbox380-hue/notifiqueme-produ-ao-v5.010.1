# Isolamento forte — v4

Esta versão reforça duas fronteiras de autorização:

1. **Tenant**: dados de um tenant não podem ser consultados ou alterados por outro tenant.
2. **Admin criador**: dentro do tenant, um admin só opera usuários, grupos, mensagens, agendamentos, arquivos, diagnósticos, métricas e presets que pertencem ao seu próprio escopo.

## Regra operacional

- Admin: `tenantId` + `createdByAdminId/createdBy/uploadedBy`.
- Usuário final: somente o próprio `userId` e deliveries destinados a ele.
- Revenda: somente tenants vinculados à própria revenda.
- Owner: escopo superior explícito, sem ampliar silenciosamente o escopo de admins.

## Pontos reforçados

- Usuários: listagem, edição, exclusão, senha, grupos e métricas.
- Grupos: CRUD, membros e estatísticas.
- Mensagens/conversas: criador, destinatários, mapa de entrega, feedback e respondedores.
- Agendamentos: criador e resolução de destinatários na criação, edição e execução.
- Fila/worker: IDs do payload são revalidados antes de criar delivery/push.
- Arquivos/uploads: tenant + uploader; vínculos com notificação são validados.
- Diagnósticos/logs: somente usuários e registros do admin solicitante.
- Marketing/reações: presets e modelos personalizados separados por admin.
- Indique e Ganhe: preserva `tenantId + adminId + inviterUserId`.
- Push: subscriptions permanecem por usuário/tenant; a fila só entrega após revalidar destinatários.
- Sessão: logout cancela queries, limpa cache autenticado e diagnósticos locais e faz hard redirect para impedir dados da conta anterior.
- Segurança de aparelhos: preservada para admin/revenda/owner.

## Centralização de destinatários

`server/_core/recipientScope.ts` é a fonte única para resolver/revalidar destinatários em:

- envio imediato;
- agendamentos;
- cron;
- fila/worker.

## Reações por segmento

O índice antigo de presets por tenant foi substituído por isolamento por admin. Dois admins do mesmo tenant podem usar a mesma chave de reação sem colidir.

## Compatibilidade

Nenhuma alteração foi feita no núcleo do Indique e Ganhe ou da segurança de dispositivos. O visual da v4 e o fluxo iOS/Android do convite foram preservados.

## Validação efetuada

Os arquivos TS/TSX alterados foram validados sintaticamente com TypeScript 5.8.3. A validação completa de tipos/build depende da instalação das dependências do projeto e deve ser confirmada no pipeline de produção (`npm ci`, check/test/build).
